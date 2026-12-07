/**
 * Finanzen – Servermodul für Beitragskonten, Beitragsverhältnisse, Sollstellungen und den SEPA-Lauf.
 *
 * Zweck:      Fachabläufe des Bereichs „Finanzen“ (MV-Mockup: Beitragskonten, Einzugsstand, SEPA-Lauf):
 *             Kennzahlen und Kontoinformationen berechnen, Konten/Beitragsverhältnisse/Zuordnungen pflegen,
 *             Jahres-Sollstellungen anlegen, Zahlungsstatus buchen, SEPA-Datei pain.008.001.08 erzeugen,
 *             Klärliste und Tarifwechsel. Die Rechenregeln stehen in src/lib/beitrag.js, sollstellung.js, sepa.js.
 * Datenquelle: Rechnen auf der Snapshot-Basis (Snapshot.basis(), ohne Klartext-IBAN). Klartext-IBANs werden NUR in
 *             den Funktionen gelesen, die sie brauchen (IBAN aufdecken, SEPA-Datei) – gezielt per DB.lese.
 * Wer darf was (geprüft in src/api/Finanzen.js über Api.ausfuehren):
 *   - konto_lesen: Übersicht, Kontodetails, Klärliste, Tarifwechsel-Vorschläge (Vorstand, MV, Kassier)
 *   - iban_aufdecken: IBAN eines Kontos im Klartext (wird protokolliert: „eingesehen“)
 *   - konto_bearbeiten: Konten, Beitragsverhältnisse, Zuordnungen (Vorstand, MV – der Kassier bewusst NICHT)
 *   - sollstellung_bearbeiten: Jahreslauf anlegen, Zahlungsstatus buchen
 *   - sepa_lauf: Probelauf, Freigabe, XML-Datei
 *   - mitglied_bearbeiten: Tarifwechsel übernehmen (aktualisiert Beitragsverhältnis/Zuordnung)
 *   - stammdaten_bearbeiten: Beitragsänderung übernehmen (neue Tarife ab 01.01.; Vorschau mit konto_lesen)
 * Besonderheiten:
 *   - Massenschreiben (Sollstellungslauf ~850 Zeilen, SEPA-Vermerke, Sammelbuchungen) läuft NICHT zeilenweise über
 *     DB.einfuegen/DB.aktualisieren (das wären tausende Tabellenzugriffe), sondern über massenEinfuegen /
 *     massenAktualisieren (Hüllen um DB.einfuegenViele/aktualisiereViele): feste Zahl an Tabellenzugriffen,
 *     IDs als Block aus _Konfig. Immer unter Sperre.
 *   - Protokoll: Einzeländerungen feldgenau (bei IBAN/Mandat inkl. alt/neu – so verlangt es das Datenmodell),
 *     Massenvorgänge als EIN Sammeleintrag (Anzahl, Summe). Die SEPA-Datei selbst wird nicht gespeichert.
 *   - Vereinskonto für die SEPA-Datei: _Konfig verein_iban (Pflicht), verein_bic, verein_strasse, verein_hausnummer,
 *     verein_plz, verein_ort (optional). Fehlen sie, entsteht keine Datei, sondern eine klare Meldung.
 *   - Vier-Augen-Prinzip (optional): _Konfig.sepa_vier_augen = ja → vor dem Erzeugen muss eine ANDERE Person den
 *     Probelauf des Jahres freigegeben haben (Vermerk in _Protokoll, Tabelle „SEPA-Freigabe“).
 */
var Finanzen = (function () {

  // ================================================================== Hilfen

  function heute() { return DB.heute(); }

  function basis() { return Snapshot.basis(); }

  /** Rechen-Daten aus der Basis (Tab-Listen wie DB.lese) + Konfiguration. */
  function daten(b) {
    b = b || basis();
    var d = {};
    Object.keys(b.tabs).forEach(function (t) { d[t] = b.tabs[t]; });
    return { daten: d, konfig: b.konfig || {} };
  }

  function konfigWert(k, schluessel) {
    var v = k[schluessel];
    return v === undefined || v === null ? '' : String(v);
  }
  /** Vier-Augen-Schalter tolerant lesen („Ja“, „ ja “): ein Schreibfehler darf die Sicherung nicht still abschalten (F-1302). */
  function vierAugenAn(k) { return konfigWert(k, 'sepa_vier_augen').trim().toLowerCase() === 'ja'; }

  function beitragsjahr(k) {
    var j = Number(konfigWert(k, 'beitragsjahr'));
    return j > 2000 ? j : Number(heute().slice(0, 4));
  }

  function jahrPruefen(jahr, k) {
    var j = Number(jahr || beitragsjahr(k));
    if (!(j >= 2000 && j <= 2100) || Math.floor(j) !== j) throw Fehler.fachlich('Bitte ein gültiges Beitragsjahr angeben.');
    return j;
  }

  function nachId(liste, feld) {
    var m = {};
    (liste || []).forEach(function (z) { m[z[feld]] = z; });
    return m;
  }

  function name(m) { return Beitrag.name(m); }

  function datumPruefen(iso, feld, titel) {
    if (iso === null || iso === undefined || iso === '') return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso))) throw Fehler.fachlich('Bitte Eingaben prüfen.', [{ feld: feld, meldung: titel + ': bitte als TT.MM.JJJJ angeben.' }]);
    return String(iso);
  }

  function euro(n) { return Beitrag.euro(Number(n || 0)) + ' €'; }

  // ================================================================== Massenschreiben (Hüllen um DB)

  /**
   * Legt viele Datensätze mit EINEM Schreibzugriff an (DB.einfuegenViele: prüft Felder und Eindeutigkeiten).
   * Liefert die gespeicherten Objekte.
   */
  function massenEinfuegen(tab, objekte, ktx) {
    return DB.einfuegenViele(tab, objekte, ktx);
  }

  /**
   * Ändert viele Datensätze: aenderungen = { id: { feld: wert } }, versionen (optional) = { id: erwartete Version }.
   * DB.aktualisiereViele: ein Lesezugriff, wenige Schreibzugriffe, Formelschutz für mitgeschriebene Zeilen.
   * Liefert [{ alt, neu, diff }].
   */
  function massenAktualisieren(tab, aenderungen, ktx, versionen) {
    return DB.aktualisiereViele(tab, Object.keys(aenderungen).map(function (id) {
      return { id: id, aenderungen: aenderungen[id], version: versionen && versionen[id] !== undefined ? versionen[id] : null };
    }), ktx);
  }

  // ================================================================== Lesen: Übersicht und Konto

  function mandatKurz(konto, d, k, h) {
    if (konto.zahlweg !== 'Lastschrift') return { status: 'kein', text: 'kein Einzug' };
    if (!konto.mandatsreferenz || !konto.mandatsdatum) return { status: 'fehlt', text: 'Mandat fehlt' };
    var ms = Beitrag.mandatStatus(konto, d, h, { konfig: k });
    var nie = !Beitrag.letzteMandatsnutzung(konto, d) || Beitrag.letzteMandatsnutzung(konto, d) === konto.mandatsdatum;
    if (ms.verfallen) return { status: 'verfallen', text: 'verfallen', letzte: ms.letzteNutzung, verfaelltAm: ms.verfaelltAm };
    return { status: nie ? 'ungenutzt' : 'gueltig', text: nie ? 'noch nicht genutzt' : 'gültig', letzte: ms.letzteNutzung, verfaelltAm: ms.verfaelltAm };
  }

  /** Alle im Beitragsjahr relevanten Beitragsverhältnisse eines Kontos inkl. Tarif, Betrag und Mitgliedern mit Rolle. */
  function verhaeltnisseFuerKonto(kontoId, d, jahr, stichtag) {
    var ix = Beitrag.index(d);
    return (ix.verhaeltnisseJeKonto[kontoId] || []).filter(function (v) {
      return Beitrag.ueberschneidetJahr(v, jahr);
    }).map(function (v) {
      var art = v.beitragsart_id ? Beitrag.artFuerJahr(v.beitragsart_id, d, stichtag) : null;
      var zuordnungen = (ix.zuordnungenJeVerhaeltnis[v.verhaeltnis_id] || []).filter(function (z) {
        return Beitrag.ueberschneidetJahr(z, jahr);
      }).map(function (z) {
        var m = ix.mitglied[z.mitglied_id];
        return {
          zuordnung_id: z.zuordnung_id, version: z.version || 0,
          mitglied_id: z.mitglied_id, name: name(m), rolle: z.rolle,
          gueltig_von: z.gueltig_von || null, gueltig_bis: z.gueltig_bis || null
        };
      });
      return {
        verhaeltnis_id: v.verhaeltnis_id, version: v.version || 0,
        beitragsart_id: v.beitragsart_id, tarif_name: art ? art.bezeichnung : null, typ: art ? art.typ : null,
        bezeichnung: v.bezeichnung || (art ? art.bezeichnung : null),
        betrag: Beitrag.verhaeltnisBetrag(v, art, stichtag),
        sonderbetrag: v.sonderbetrag === null || v.sonderbetrag === undefined || v.sonderbetrag === '' ? null : Number(v.sonderbetrag),
        gueltig_von: v.gueltig_von || null, gueltig_bis: v.gueltig_bis || null,
        mitglieder: zuordnungen
      };
    }).sort(function (a, b) {
      return (a.gueltig_bis ? 1 : 0) - (b.gueltig_bis ? 1 : 0) || a.verhaeltnis_id - b.verhaeltnis_id;
    });
  }

  /** Kennzahlen + Kurzinfo je Konto (Soll lfd. Jahr, Mandatsstatus, Personen, Verhältnisse, Probleme) in EINEM Aufruf. */
  function uebersicht(ktx, jahr) {
    var x = daten();
    var d = x.daten, k = x.konfig, h = heute();
    jahr = jahrPruefen(jahr, k);
    var stichtag = Beitrag.faelligkeit(d, { konfig: k }, jahr);
    return Beitrag.mitIndex(d, function () {
      var ix = Beitrag.index(d);
      var stand = Sollstellungslauf.einzugsstand(d, jahr, h, k);
      var klaer = Beitrag.klaerliste(d, jahr, h, { konfig: k });
      var problemeJe = {};
      klaer.forEach(function (e) { if (e.konto_id) problemeJe[e.konto_id] = (problemeJe[e.konto_id] || 0) + 1; });
      var konten = {};
      (d.Beitragskonto || []).forEach(function (konto) {
        var id = konto.beitragskonto_id;
        var personen = (ix.mitgliederJeKonto[id] || []).filter(function (m) { return Beitrag.pflicht(m, d, jahr, { konfig: k }).pflichtig; }).length;
        var soll = konto.aktiv === false ? { betrag: 0 } : Beitrag.sollJeKonto(id, d, jahr, { konfig: k });
        var m = mandatKurz(konto, d, k, h);
        konten[id] = {
          soll: soll.betrag, mandat: m.status, mandat_text: m.text, personen: personen, probleme: problemeJe[id] || 0,
          verhaeltnisse: verhaeltnisseFuerKonto(id, d, jahr, stichtag)
        };
      });
      var jahre = {};
      (d.Sollstellung || []).forEach(function (s) { jahre[s.jahr] = true; });
      jahre[beitragsjahr(k)] = true;
      return {
        jahr: jahr, beitragsjahr: beitragsjahr(k),
        jahre: Object.keys(jahre).map(Number).sort(function (a, b) { return b - a; }),
        einzugsstand: stand, konten: konten,
        klaerliste: { fehler: klaer.filter(function (e) { return e.schwere === 'fehler'; }).length, warnungen: klaer.filter(function (e) { return e.schwere !== 'fehler'; }).length },
        vier_augen: vierAugenAn(k)
      };
    });
  }

  /** Details eines Kontos: Zusammensetzung des Solls, Beitragsverhältnisse, Mandatsstatus, Zahleranschrift, Prüfungen. */
  function konto(ktx, id, jahr) {
    var x = daten();
    var d = x.daten, k = x.konfig, h = heute();
    jahr = jahrPruefen(jahr, k);
    var kt = nachId(d.Beitragskonto, 'beitragskonto_id')[id];
    if (!kt) throw Fehler.fachlich('Das Konto wurde nicht gefunden. Bitte die Ansicht neu laden.');
    var stichtag = Beitrag.faelligkeit(d, { konfig: k }, jahr);
    return Beitrag.mitIndex(d, function () {
      var soll = Beitrag.sollJeKonto(id, d, jahr, { konfig: k });
      var m = mandatKurz(kt, d, k, h);
      return {
        konto_id: id, jahr: jahr, soll: soll, zusammensetzung: Beitrag.zusammensetzung(soll),
        verhaeltnisse: verhaeltnisseFuerKonto(id, d, jahr, stichtag),
        mandat: m, adresse: Beitrag.zahleradresse(kt, d),
        pruefung: Beitrag.pruefeKonto(id, d, jahr, h, { konfig: k }),
        mandatsvorschlag: mandatsvorschlag(d, kt.kontoinhaber_mitglied_id, h)
      };
    });
  }

  /** Klartext-IBAN eines Kontos (gezielt gelesen, protokolliert). */
  function ibanAufdecken(ktx, id) {
    var kt = (DB.lese(['Beitragskonto']).Beitragskonto || []).filter(function (z) { return String(z.beitragskonto_id) === String(id); })[0];
    if (!kt) throw Fehler.fachlich('Das Konto wurde nicht gefunden.');
    DB.mitSperre(function () {
      Protokoll.schreibe(ktx, [{ aktion: 'eingesehen', tabelle: 'Beitragskonto', datensatz_id: id, feld: 'iban', kommentar: 'IBAN im Klartext angezeigt' }]);
    });
    return { konto_id: id, iban: kt.iban ? Iban.formatiere(kt.iban) : null, bic: kt.bic || null };
  }

  /**
   * Konten mit dieser IBAN (Neuaufnahme: „Gibt es das Konto schon?“). Vergleich im Klartext nur hier auf dem Server,
   * an den Browser geht die IBAN nur maskiert. Liefert { gueltig, fehler?, iban_maskiert, treffer: [...] }.
   */
  function ibanSuchen(ktx, iban) {
    var pr = Iban.pruefe(String(iban || ''));
    if (!pr.ok) return { gueltig: false, fehler: Iban.fehlertext(pr.fehler), treffer: [] };
    var konten = DB.lese(['Beitragskonto']).Beitragskonto || [];
    var b = basis().tabs, h = heute();
    var treffer = Beitrag.mitIndex(b, function () {
      var ix = Beitrag.index(b);
      return konten.filter(function (k) { return k.iban && Iban.normalisiere(k.iban) === pr.iban; }).map(function (k) {
        var verhaeltnisse = (ix.verhaeltnisseJeKonto[k.beitragskonto_id] || []).filter(function (v) { return Beitrag.giltAm(v, h); });
        var zahler = [], gesehen = {};
        verhaeltnisse.forEach(function (v) {
          (ix.zuordnungenJeVerhaeltnis[v.verhaeltnis_id] || []).forEach(function (z) {
            if (!Beitrag.giltAm(z, h) || gesehen[z.mitglied_id]) return;
            var m = ix.mitglied[z.mitglied_id];
            if (!m || m.anonymisiert === true || m.status === 'ausgetreten' || m.status === 'verstorben') return;
            gesehen[z.mitglied_id] = true;
            zahler.push({ mitglied_id: m.mitglied_id, name: name(m) });
          });
        });
        return {
          beitragskonto_id: k.beitragskonto_id, kontoinhaber_name: k.kontoinhaber_name, zahlweg: k.zahlweg, aktiv: k.aktiv !== false,
          iban_maskiert: Iban.maskiere(k.iban),
          zahler: zahler,
          verhaeltnisse: verhaeltnisse.map(function (v) {
            var art = v.beitragsart_id ? ix.art[v.beitragsart_id] : null;
            return {
              verhaeltnis_id: v.verhaeltnis_id, bezeichnung: v.bezeichnung || (art ? art.bezeichnung : null),
              beitragsart_id: v.beitragsart_id, tarif_name: art ? art.bezeichnung : null, typ: art ? art.typ : null
            };
          })
        };
      }).sort(function (a, c) { return (c.aktiv ? 1 : 0) - (a.aktiv ? 1 : 0); });
    });
    return { gueltig: true, iban_maskiert: Iban.maskiere(pr.iban), treffer: treffer };
  }

  /** Vorschlag TSV-<Jahr>-<Mitgliedsnr>, eindeutig gegen vorhandene Referenzen. */
  function mandatsvorschlag(d, inhaberId, h) {
    var m = inhaberId ? nachId(d.Mitglied, 'mitglied_id')[inhaberId] : null;
    var basisText = 'TSV-' + String(h).slice(0, 4) + '-' + (m && m.mitgliedsnummer ? m.mitgliedsnummer : 'E' + Date.now().toString().slice(-6));
    var vorhanden = {};
    (d.Beitragskonto || []).forEach(function (z) { if (z.mandatsreferenz) vorhanden[z.mandatsreferenz] = true; });
    if (!vorhanden[basisText]) return basisText;
    for (var i = 2; i < 100; i++) if (!vorhanden[basisText + '-' + i]) return basisText + '-' + i;
    return basisText + '-' + Date.now();
  }

  // ================================================================== Konto anlegen / bearbeiten

  var KONTO_FELDER = ['kontoinhaber_name', 'kontoinhaber_mitglied_id', 'zahlweg', 'iban', 'bic', 'mandatsreferenz', 'mandatsdatum',
    'abw_strasse', 'abw_hausnummer', 'abw_plz', 'abw_ort', 'abw_land', 'aktiv', 'bemerkung'];

  /** Prüft und normalisiert Kontoangaben. Wirft Feldfehler. */
  function kontoPruefen(werte, bestehend, alleKonten) {
    var w = {};
    KONTO_FELDER.forEach(function (f) { if (Object.prototype.hasOwnProperty.call(werte, f)) w[f] = werte[f] === '' ? null : werte[f]; });
    if (w.kontoinhaber_mitglied_id !== undefined && w.kontoinhaber_mitglied_id !== null) w.kontoinhaber_mitglied_id = Number(w.kontoinhaber_mitglied_id);
    if (w.iban) w.iban = Iban.normalisiere(w.iban);
    if (w.bic) w.bic = String(w.bic).replace(/\s+/g, '').toUpperCase();
    ['abw_land'].forEach(function (f) { if (w[f]) w[f] = String(w[f]).trim().toUpperCase(); });
    var ziel = {};
    Object.keys(bestehend || {}).forEach(function (f) { ziel[f] = bestehend[f]; });
    Object.keys(w).forEach(function (f) { ziel[f] = w[f]; });
    var fehler = [];
    if (w.abw_land && !/^[A-Z]{2}$/.test(w.abw_land)) fehler.push({ feld: 'abw_land', meldung: 'Bitte den zweistelligen ISO-Ländercode angeben (z. B. DE, AT, CH).' });
    if (!ziel.kontoinhaber_name) fehler.push({ feld: 'kontoinhaber_name', meldung: 'Kontoinhaber: Angabe fehlt.' });
    if (!ziel.zahlweg) fehler.push({ feld: 'zahlweg', meldung: 'Zahlweg: Angabe fehlt.' });
    if (ziel.iban) {
      var pr = Iban.pruefe(ziel.iban);
      if (!pr.ok) fehler.push({ feld: 'iban', meldung: Iban.fehlertext(pr.fehler) });
      else if (Object.prototype.hasOwnProperty.call(w, 'iban')) w.iban = pr.iban;
    }
    if (ziel.bic) {
      var bic = Iban.pruefeBic(ziel.bic);
      if (!bic.ok) fehler.push({ feld: 'bic', meldung: 'Der BIC ist ungültig.' });
      else if (Object.prototype.hasOwnProperty.call(w, 'bic')) w.bic = bic.bic;
    }
    if (ziel.zahlweg === 'Lastschrift') {
      if (!ziel.iban) fehler.push({ feld: 'iban', meldung: 'Bei Lastschrift ist die IBAN Pflicht.' });
      if (!ziel.mandatsreferenz) fehler.push({ feld: 'mandatsreferenz', meldung: 'Bei Lastschrift ist die Mandatsreferenz Pflicht.' });
      if (!ziel.mandatsdatum) fehler.push({ feld: 'mandatsdatum', meldung: 'Bei Lastschrift ist das Mandatsdatum (Unterschrift) Pflicht.' });
      else if (ziel.mandatsdatum > heute()) fehler.push({ feld: 'mandatsdatum', meldung: 'Das Mandatsdatum liegt in der Zukunft.' });
      if (ziel.mandatsreferenz && !/^[A-Za-z0-9+?\/\-:().,' ]{1,35}$/.test(ziel.mandatsreferenz)) {
        fehler.push({ feld: 'mandatsreferenz', meldung: 'Mandatsreferenz: höchstens 35 Zeichen, nur Buchstaben, Ziffern und - / ? : ( ) . , \' +' });
      }
    }
    if (ziel.mandatsreferenz) {
      var doppelt = (alleKonten || []).some(function (k) {
        return k.mandatsreferenz === ziel.mandatsreferenz && (!bestehend || k.beitragskonto_id !== bestehend.beitragskonto_id);
      });
      if (doppelt) fehler.push({ feld: 'mandatsreferenz', meldung: 'Diese Mandatsreferenz ist bereits vergeben – sie darf nie wiederverwendet werden.' });
    }
    // Neuer Kontoinhaber bei Lastschrift: Das alte Mandat gilt nicht für den neuen Inhaber – neue Referenz und neues Datum Pflicht
    if (bestehend && ziel.zahlweg === 'Lastschrift') {
      var norm = function (v) { return v === undefined || v === null || v === '' ? null : String(v).trim(); };
      var neuerInhaber = norm(ziel.kontoinhaber_name) !== norm(bestehend.kontoinhaber_name) ||
        (norm(ziel.kontoinhaber_mitglied_id) !== null && norm(bestehend.kontoinhaber_mitglied_id) !== null &&
          norm(ziel.kontoinhaber_mitglied_id) !== norm(bestehend.kontoinhaber_mitglied_id));
      if (neuerInhaber) {
        var text = 'Neuer Kontoinhaber: Das bisherige Mandat gilt nicht weiter – bitte die Daten des neuen, unterschriebenen Mandats eintragen.';
        if (norm(ziel.mandatsreferenz) === norm(bestehend.mandatsreferenz) && !fehler.some(function (f) { return f.feld === 'mandatsreferenz'; })) fehler.push({ feld: 'mandatsreferenz', meldung: text });
        if (norm(ziel.mandatsdatum) === norm(bestehend.mandatsdatum) && !fehler.some(function (f) { return f.feld === 'mandatsdatum'; })) fehler.push({ feld: 'mandatsdatum', meldung: text });
      }
    }
    var typ = Werte.pruefe('Beitragskonto', w, { teilweise: true });
    typ.forEach(function (f) { if (!fehler.some(function (x) { return x.feld === f.feld; })) fehler.push(f); });
    if (fehler.length) throw Fehler.fachlich('Bitte Eingaben prüfen.', fehler);
    return w;
  }

  function kontoSpeichern(ktx, id, version, werte) {
    werte = werte || {};
    return DB.mitSperre(function () {
      var gelesen = DB.lese(['Beitragskonto', 'Sollstellung']);   // mit Klartext – nur hier, nur zum Prüfen/Schreiben
      var konten = gelesen.Beitragskonto;
      var hinweise = [];
      if (id === null || id === undefined || id === '') {
        var w = kontoPruefen(werte, null, konten);
        if (w.aktiv === undefined || w.aktiv === null) w.aktiv = true;
        var neu = DB.einfuegen('Beitragskonto', w, ktx);
        var prot = [{ aktion: 'angelegt', tabelle: 'Beitragskonto', datensatz_id: neu.beitragskonto_id, kommentar: neu.kontoinhaber_name + ' · ' + neu.zahlweg }];
        if (neu.iban) prot.push({ aktion: 'geändert', tabelle: 'Beitragskonto', datensatz_id: neu.beitragskonto_id, feld: 'iban', alt_wert: '', neu_wert: neu.iban });
        if (neu.mandatsreferenz) prot.push({ aktion: 'geändert', tabelle: 'Beitragskonto', datensatz_id: neu.beitragskonto_id, feld: 'mandatsreferenz', alt_wert: '', neu_wert: neu.mandatsreferenz });
        Protokoll.schreibe(ktx, prot);
        var a = Snapshot.schreibe(ktx, [{ tab: 'Beitragskonto', neu: neu }]);
        a.konto_id = neu.beitragskonto_id;
        if (neu.zahlweg === 'Lastschrift') hinweise.push('Neues Mandat: Der erste Einzug läuft als Erstlastschrift (FRST).');
        a.hinweise = hinweise;
        return a;
      }
      var alt = nachId(konten, 'beitragskonto_id')[id];
      if (!alt) throw Fehler.fachlich('Das Konto wurde nicht gefunden. Bitte die Ansicht neu laden.');
      var w2 = kontoPruefen(werte, alt, konten);
      if (w2.iban !== undefined && Iban.normalisiere(w2.iban || '') === Iban.normalisiere(alt.iban || '')) delete w2.iban;
      if (w2.aktiv === false) pruefeStilllegen(id);
      kontowechselVermerken(alt, w2, gelesen.Sollstellung);
      var r = DB.aktualisieren('Beitragskonto', id, w2, version, ktx);
      // iban_vorher/iban_geaendert_am sind Ableitungen aus der IBAN-Änderung, die schon protokolliert wird
      Protokoll.schreibe(ktx, Protokoll.ausDiff('Beitragskonto', id, r.diff.filter(function (x) { return x.feld !== 'iban_vorher' && x.feld !== 'iban_geaendert_am'; })));
      var felder = r.diff.map(function (x) { return x.feld; });
      if (felder.indexOf('kontoinhaber_name') >= 0 || felder.indexOf('kontoinhaber_mitglied_id') >= 0) {
        hinweise.push('Neuer Kontoinhaber: Dafür ist ein neues, unterschriebenes Mandat nötig (neue Mandatsreferenz und -datum, erster Einzug als FRST).');
      } else if (felder.indexOf('iban') >= 0) {
        hinweise.push('IBAN geändert: Bei gleichem Kontoinhaber gilt das Mandat weiter. Der nächste Einzug meldet der Bank die Mandatsänderung (Konto- bzw. Bankwechsel).');
      }
      var antwort = Snapshot.schreibe(ktx, [{ tab: 'Beitragskonto', neu: r.neu }]);
      antwort.hinweise = hinweise;
      antwort.konto_id = id;
      return antwort;
    });
  }

  /**
   * Merkt sich bei einem Kontowechsel unter demselben Mandat die zuletzt eingezogene IBAN (iban_vorher), damit der
   * nächste SEPA-Lauf die Mandatsänderung meldet. Neues Mandat oder neuer Inhaber: nichts zu melden. Eine noch nicht
   * übermittelte Änderung behält die ursprüngliche IBAN; zurück auf diese IBAN hebt die Änderung auf.
   */
  function kontowechselVermerken(alt, w, sollstellungen) {
    function geaendert(f) { return w[f] !== undefined && (w[f] || null) !== (alt[f] || null); }
    var neuesMandat = geaendert('mandatsreferenz') || geaendert('mandatsdatum') || geaendert('kontoinhaber_name') || geaendert('kontoinhaber_mitglied_id');
    if (w.iban === undefined && !neuesMandat) return;
    var neueIban = w.iban !== undefined ? w.iban : alt.iban;
    if (neuesMandat || !neueIban) { w.iban_vorher = null; w.iban_geaendert_am = null; return; }
    if (!alt.iban) return;
    var offen = Sepa.mandatsaenderung(alt, sollstellungen);
    if (!offen) { w.iban_vorher = alt.iban; w.iban_geaendert_am = heute(); return; }
    if (Iban.normalisiere(neueIban) === Iban.normalisiere(alt.iban_vorher)) { w.iban_vorher = null; w.iban_geaendert_am = null; }
  }

  function aktivePersonenAufKonto(kontoId) {
    var b = basis().tabs, h = heute();
    return Beitrag.mitIndex(b, function () {
      var ix = Beitrag.index(b);
      var aktive = [], gesehen = {};
      (ix.verhaeltnisseJeKonto[kontoId] || []).forEach(function (v) {
        if (!Beitrag.giltAm(v, h)) return;
        (ix.zuordnungenJeVerhaeltnis[v.verhaeltnis_id] || []).forEach(function (z) {
          if (!Beitrag.giltAm(z, h) || gesehen[z.mitglied_id]) return;
          var m = ix.mitglied[z.mitglied_id];
          if (!m || Mitgliedschaft.status(m, ix.zeitraeume[m.mitglied_id] || [], h) !== 'aktiv') return;
          gesehen[z.mitglied_id] = true;
          aktive.push(m);
        });
      });
      return aktive;
    });
  }

  function pruefeStilllegen(kontoId) {
    var aktive = aktivePersonenAufKonto(Number(kontoId));
    if (aktive.length) {
      throw Fehler.fachlich('Das Konto kann nicht stillgelegt werden: ' + aktive.length + ' aktive Person(en) zahlen darüber (' +
        aktive.slice(0, 3).map(name).join('; ') + (aktive.length > 3 ? ' …' : '') + '). Bitte zuerst neu zuordnen.');
    }
  }

  function kontoStilllegen(ktx, id, version) {
    return kontoSpeichern(ktx, id, version, { aktiv: false });
  }

  // ================================================================== Beitragsverhältnisse & Zuordnungen

  function mitgliedLesen(id) {
    var m = nachId(basis().tabs.Mitglied, 'mitglied_id')[id];
    if (!m) throw Fehler.fachlich('Die Person wurde nicht gefunden. Bitte die Ansicht neu laden.');
    return m;
  }

  function rollePasstZuTarif(rolle, art) {
    if ((Schema.LISTEN.beitragsrolle || []).indexOf(rolle) < 0) return 'Beitragsrolle: bitte einzel, erwachsener oder kind wählen.';
    if (!art) return null;
    if (Beitrag.istKombi(art) && rolle === 'einzel') return 'Im Kombibeitrag „' + art.bezeichnung + '“ bitte die Rolle „erwachsener“ oder „kind“ wählen.';
    if (!Beitrag.istKombi(art) && rolle !== 'einzel') return 'Im Einzelbeitrag „' + art.bezeichnung + '“ ist nur die Rolle „einzel“ zulässig.';
    return null;
  }

  /**
   * Hängt ein bestehendes Beitragsverhältnis auf ein anderes Beitragskonto um (kontoId = null → Zahlweg offen).
   */
  function kontoZuordnen(ktx, verhaeltnisId, version, kontoId) {
    return DB.mitSperre(function () {
      var b = basis().tabs;
      var v = nachId(b.Beitragsverhaeltnis, 'verhaeltnis_id')[verhaeltnisId];
      if (!v) throw Fehler.fachlich('Das Beitragsverhältnis wurde nicht gefunden. Bitte die Ansicht neu laden.');
      var ziel = kontoId === null || kontoId === undefined || kontoId === '' ? null : Number(kontoId);
      if (ziel !== null) {
        var kt = nachId(b.Beitragskonto, 'beitragskonto_id')[ziel];
        if (!kt) throw Fehler.fachlich('Das Zielkonto wurde nicht gefunden.');
        if (kt.aktiv === false) throw Fehler.fachlich('Das Zielkonto ist stillgelegt.');
      }
      var r = DB.aktualisieren('Beitragsverhaeltnis', verhaeltnisId, { beitragskonto_id: ziel }, version, ktx);
      Protokoll.schreibe(ktx, Protokoll.ausDiff('Beitragsverhaeltnis', verhaeltnisId, r.diff));
      var a = Snapshot.schreibe(ktx, [{ tab: 'Beitragsverhaeltnis', neu: r.neu }]);
      a.verhaeltnis_id = verhaeltnisId;
      return a;
    });
  }

  /**
   * Ordnet das aktive Beitragsverhältnis einer Person einem Beitragskonto zu (oder legt bei Bedarf ein
   * Einzel-Beitragsverhältnis + Zuordnung an, falls noch keins existiert).
   */
  function personZuordnen(ktx, mitgliedId, kontoId, beitragsartId) {
    return DB.mitSperre(function () {
      Snapshot.pruefeMitglied(ktx, mitgliedId);
      var b = basis().tabs, h = heute();
      var m = mitgliedLesen(mitgliedId);
      var ziel = kontoId === null || kontoId === undefined || kontoId === '' ? null : Number(kontoId);
      if (ziel !== null) {
        var kt = nachId(b.Beitragskonto, 'beitragskonto_id')[ziel];
        if (!kt) throw Fehler.fachlich('Das Zielkonto wurde nicht gefunden.');
        if (kt.aktiv === false) throw Fehler.fachlich('Das Zielkonto ist stillgelegt.');
      }
      var aktiv = Beitrag.aktivFuerMitglied(mitgliedId, b, h);
      var hinweise = [];
      if (aktiv) {
        var v = aktiv.verhaeltnis;
        var andere = (b.Beitragszuordnung || []).filter(function (z) {
          return z.verhaeltnis_id === v.verhaeltnis_id && z.mitglied_id !== mitgliedId && Beitrag.giltAm(z, h);
        });
        if (andere.length) hinweise.push('Das Beitragsverhältnis gilt für insgesamt ' + (andere.length + 1) + ' Personen – alle wurden mit umgehängt.');
        var r = DB.aktualisieren('Beitragsverhaeltnis', v.verhaeltnis_id, { beitragskonto_id: ziel }, v.version || 0, ktx);
        Protokoll.schreibe(ktx, Protokoll.ausDiff('Beitragsverhaeltnis', v.verhaeltnis_id, r.diff));
        var a = Snapshot.schreibe(ktx, [{ tab: 'Beitragsverhaeltnis', neu: r.neu }]);
        a.verhaeltnis_id = v.verhaeltnis_id;
        a.hinweise = hinweise;
        return a;
      }
      // Kein aktives Verhältnis: neues Einzel-Beitragsverhältnis + Zuordnung anlegen
      var artId = beitragsartId !== null && beitragsartId !== undefined && beitragsartId !== '' ? Number(beitragsartId) : null;
      if (!artId) {
        var vorschlag = Familie.vorschlagArt(b, Mitgliedschaft.alter(m.geburtsdatum, h), h);
        artId = vorschlag ? vorschlag.beitragsart_id : null;
      }
      var art = artId ? nachId(b.Beitragsart, 'beitragsart_id')[artId] : null;
      if (!art || art.aktiv === false || Beitrag.istKombi(art)) {
        throw Fehler.fachlich('Die Person hat noch kein Beitragsverhältnis – bitte eine gültige Einzel-Beitragsart angeben.');
      }
      var neuV = DB.einfuegen('Beitragsverhaeltnis', { beitragsart_id: art.beitragsart_id, beitragskonto_id: ziel, gueltig_von: h }, ktx);
      var neuZ = DB.einfuegen('Beitragszuordnung', { verhaeltnis_id: neuV.verhaeltnis_id, mitglied_id: mitgliedId, rolle: 'einzel', gueltig_von: h }, ktx);
      Protokoll.schreibe(ktx, [
        { aktion: 'angelegt', tabelle: 'Beitragsverhaeltnis', datensatz_id: neuV.verhaeltnis_id, kommentar: art.bezeichnung + (ziel ? ' · Konto ' + ziel : '') },
        { aktion: 'angelegt', tabelle: 'Beitragszuordnung', datensatz_id: neuZ.zuordnung_id, kommentar: name(m) + ' (einzel)' }
      ]);
      var ans = Snapshot.schreibe(ktx, [{ tab: 'Beitragsverhaeltnis', neu: neuV }, { tab: 'Beitragszuordnung', neu: neuZ }]);
      ans.verhaeltnis_id = neuV.verhaeltnis_id;
      ans.zuordnung_id = neuZ.zuordnung_id;
      ans.hinweise = ['Neues Einzel-Beitragsverhältnis „' + art.bezeichnung + '“ angelegt.'];
      return ans;
    });
  }

  /**
   * Beitragsverhältnis anlegen (id leer) oder ändern.
   * werte: { beitragsart_id, beitragskonto_id?, bezeichnung?, sonderbetrag?, gueltig_von?, gueltig_bis?, bemerkung? }
   */
  function verhaeltnisSpeichern(ktx, id, version, werte) {
    werte = werte || {};
    var neuAnlegen = id === null || id === undefined || id === '';
    return DB.mitSperre(function () {
      var b = basis().tabs, h = heute();
      var alt = neuAnlegen ? null : nachId(b.Beitragsverhaeltnis, 'verhaeltnis_id')[id];
      if (!neuAnlegen && !alt) throw Fehler.fachlich('Das Beitragsverhältnis wurde nicht gefunden. Bitte die Ansicht neu laden.');
      var w = {};
      ['beitragsart_id', 'beitragskonto_id', 'bezeichnung', 'sonderbetrag', 'gueltig_von', 'gueltig_bis', 'bemerkung'].forEach(function (f) {
        if (Object.prototype.hasOwnProperty.call(werte, f)) w[f] = werte[f] === '' ? null : werte[f];
      });
      if (w.beitragsart_id !== undefined && w.beitragsart_id !== null) w.beitragsart_id = Number(w.beitragsart_id);
      if (w.beitragskonto_id !== undefined && w.beitragskonto_id !== null) w.beitragskonto_id = Number(w.beitragskonto_id);
      if (w.sonderbetrag !== undefined && w.sonderbetrag !== null) w.sonderbetrag = Number(String(w.sonderbetrag).replace(',', '.'));
      if (neuAnlegen && !w.gueltig_von) w.gueltig_von = h;

      var ziel = {};
      Object.keys(alt || {}).forEach(function (f) { ziel[f] = alt[f]; });
      Object.keys(w).forEach(function (f) { ziel[f] = w[f]; });

      var fehler = [];
      if (!ziel.beitragsart_id) fehler.push({ feld: 'beitragsart_id', meldung: 'Beitragsart: Angabe fehlt.' });
      else {
        var art = nachId(b.Beitragsart, 'beitragsart_id')[ziel.beitragsart_id];
        if (!art || ((neuAnlegen || w.beitragsart_id !== undefined) && art.aktiv === false)) {
          fehler.push({ feld: 'beitragsart_id', meldung: 'Die gewählte Beitragsart gibt es nicht (mehr).' });
        }
      }
      if (ziel.beitragskonto_id !== null && ziel.beitragskonto_id !== undefined) {
        var kt = nachId(b.Beitragskonto, 'beitragskonto_id')[ziel.beitragskonto_id];
        if (!kt) fehler.push({ feld: 'beitragskonto_id', meldung: 'Das Beitragskonto wurde nicht gefunden.' });
        else if ((neuAnlegen || (w.beitragskonto_id !== undefined && w.beitragskonto_id !== (alt && alt.beitragskonto_id))) && kt.aktiv === false) {
          fehler.push({ feld: 'beitragskonto_id', meldung: 'Das gewählte Beitragskonto ist stillgelegt.' });
        }
      }
      if (w.sonderbetrag !== undefined && w.sonderbetrag !== null && (!isFinite(w.sonderbetrag) || w.sonderbetrag < 0 || w.sonderbetrag >= 100000)) {
        fehler.push({ feld: 'sonderbetrag', meldung: 'Sonderbetrag: bitte einen Betrag ≥ 0 angeben.' });
      }
      if (!ziel.gueltig_von || !/^\d{4}-\d{2}-\d{2}$/.test(String(ziel.gueltig_von))) {
        fehler.push({ feld: 'gueltig_von', meldung: 'Gültig ab: bitte als TT.MM.JJJJ angeben.' });
      }
      if (ziel.gueltig_bis && !/^\d{4}-\d{2}-\d{2}$/.test(String(ziel.gueltig_bis))) {
        fehler.push({ feld: 'gueltig_bis', meldung: 'Gültig bis: bitte als TT.MM.JJJJ angeben.' });
      }
      if (ziel.gueltig_von && ziel.gueltig_bis && ziel.gueltig_bis < ziel.gueltig_von) {
        fehler.push({ feld: 'gueltig_bis', meldung: 'Gültig bis liegt vor Gültig ab.' });
      }
      Werte.pruefe('Beitragsverhaeltnis', w, { teilweise: true }).forEach(function (f) {
        if (!fehler.some(function (x) { return x.feld === f.feld; })) fehler.push(f);
      });
      if (fehler.length) throw Fehler.fachlich('Bitte Eingaben prüfen.', fehler);

      if (neuAnlegen) {
        var neu = DB.einfuegen('Beitragsverhaeltnis', w, ktx);
        var artNeu = nachId(b.Beitragsart, 'beitragsart_id')[neu.beitragsart_id];
        Protokoll.schreibe(ktx, [{
          aktion: 'angelegt', tabelle: 'Beitragsverhaeltnis', datensatz_id: neu.verhaeltnis_id,
          kommentar: (neu.bezeichnung || (artNeu ? artNeu.bezeichnung : 'Tarif ' + neu.beitragsart_id)) +
            (neu.sonderbetrag !== null && neu.sonderbetrag !== undefined ? ' · Sonderbetrag ' + euro(neu.sonderbetrag) : '')
        }]);
        var a = Snapshot.schreibe(ktx, [{ tab: 'Beitragsverhaeltnis', neu: neu }]);
        a.verhaeltnis_id = neu.verhaeltnis_id;
        return a;
      }
      var r = DB.aktualisieren('Beitragsverhaeltnis', id, w, version, ktx);
      Protokoll.schreibe(ktx, Protokoll.ausDiff('Beitragsverhaeltnis', id, r.diff));
      var ans = Snapshot.schreibe(ktx, [{ tab: 'Beitragsverhaeltnis', neu: r.neu }]);
      ans.verhaeltnis_id = id;
      return ans;
    });
  }

  /**
   * Mitglied einem Beitragsverhältnis zuordnen ('hinzu'), herausnehmen ('entfernen') oder seine Rolle ändern ('rolle').
   * optionen: { rolle?: 'einzel'|'erwachsener'|'kind', gueltig_von?, gueltig_bis?, bemerkung?, zuordnung_id?, version? }
   */
  function verhaeltnisZuordnung(ktx, verhaeltnisId, mitgliedId, aktion, optionen) {
    optionen = optionen || {};
    if (['hinzu', 'entfernen', 'rolle'].indexOf(aktion) < 0) throw Fehler.fachlich('Unbekannte Aktion (erwartet: hinzu, entfernen, rolle).');
    return DB.mitSperre(function () {
      Snapshot.pruefeMitglied(ktx, mitgliedId);
      var b = basis().tabs, h = heute();
      var v = nachId(b.Beitragsverhaeltnis, 'verhaeltnis_id')[verhaeltnisId];
      if (!v) throw Fehler.fachlich('Das Beitragsverhältnis wurde nicht gefunden.');
      var art = v.beitragsart_id ? nachId(b.Beitragsart, 'beitragsart_id')[v.beitragsart_id] : null;
      var m = mitgliedLesen(mitgliedId);
      var hinweise = [];

      if (aktion === 'hinzu') {
        var von = datumPruefen(optionen.gueltig_von, 'gueltig_von', 'Gültig ab') || h;
        var bis = datumPruefen(optionen.gueltig_bis, 'gueltig_bis', 'Gültig bis');
        if (v.gueltig_bis && v.gueltig_bis < von) throw Fehler.fachlich('Das Beitragsverhältnis ist zum ' + v.gueltig_bis + ' bereits beendet.');
        if (bis && bis < von) throw Fehler.fachlich('Bitte Eingaben prüfen.', [{ feld: 'gueltig_bis', meldung: 'Gültig bis liegt vor Gültig ab.' }]);
        var rolle = optionen.rolle ? String(optionen.rolle) : (Beitrag.istKombi(art) ? 'erwachsener' : 'einzel');
        var rf = rollePasstZuTarif(rolle, art);
        if (rf) throw Fehler.fachlich('Bitte Eingaben prüfen.', [{ feld: 'rolle', meldung: rf }]);
        var doppelt = (b.Beitragszuordnung || []).some(function (z) {
          return z.verhaeltnis_id === verhaeltnisId && z.mitglied_id === mitgliedId && (!z.gueltig_bis || z.gueltig_bis >= von) && (!bis || !z.gueltig_von || z.gueltig_von <= bis);
        });
        if (doppelt) throw Fehler.fachlich(name(m) + ' ist diesem Beitragsverhältnis in diesem Zeitraum bereits zugeordnet.');
        // Punkt 8: Ein Einzel-Beitragsverhältnis darf im selben Zeitraum höchstens einer Person zugeordnet sein
        if (art && !Beitrag.istKombi(art)) {
          var belegt = (b.Beitragszuordnung || []).some(function (z) {
            return z.verhaeltnis_id === verhaeltnisId && (!z.gueltig_bis || z.gueltig_bis >= von) && (!bis || !z.gueltig_von || z.gueltig_von <= bis);
          });
          if (belegt) {
            throw Fehler.fachlich('Ein Einzel-Beitragsverhältnis („' + art.bezeichnung + '“) darf im selben Zeitraum nur einer Person zugeordnet sein.');
          }
        }
        var andereAktiv = Beitrag.alleAktivFuerMitglied(mitgliedId, b, von);
        if (andereAktiv.length) hinweise.push(name(m) + ' ist am ' + von + ' bereits in einem anderen Beitragsverhältnis – ggf. dort beenden.');
        var neu = DB.einfuegen('Beitragszuordnung', {
          verhaeltnis_id: verhaeltnisId, mitglied_id: mitgliedId, rolle: rolle,
          gueltig_von: von, gueltig_bis: bis,
          bemerkung: optionen.bemerkung ? String(optionen.bemerkung).slice(0, 500) : null
        }, ktx);
        Protokoll.schreibe(ktx, [{ aktion: 'angelegt', tabelle: 'Beitragszuordnung', datensatz_id: neu.zuordnung_id,
          kommentar: name(m) + ' (' + rolle + ') → Verhältnis ' + verhaeltnisId }]);
        var a = Snapshot.schreibe(ktx, [{ tab: 'Beitragszuordnung', neu: neu }]);
        a.zuordnung_id = neu.zuordnung_id;
        a.hinweise = hinweise;
        return a;
      }

      // 'entfernen' oder 'rolle': offene bzw. explizit benannte Zuordnung suchen
      var z = optionen.zuordnung_id ? nachId(b.Beitragszuordnung, 'zuordnung_id')[Number(optionen.zuordnung_id)]
        : (b.Beitragszuordnung || []).filter(function (x) { return x.verhaeltnis_id === verhaeltnisId && x.mitglied_id === mitgliedId && !x.gueltig_bis; })[0];
      if (!z || z.verhaeltnis_id !== verhaeltnisId || z.mitglied_id !== mitgliedId) {
        throw Fehler.fachlich('Keine offene Zuordnung dieser Person zu diesem Beitragsverhältnis gefunden.');
      }
      var ver = optionen.version !== undefined && optionen.version !== null ? Number(optionen.version) : (z.version || 0);

      if (aktion === 'entfernen') {
        var ende = datumPruefen(optionen.gueltig_bis, 'gueltig_bis', 'Gültig bis');
        if (ende && z.gueltig_von && ende < z.gueltig_von) {
          throw Fehler.fachlich('Bitte Eingaben prüfen.', [{ feld: 'gueltig_bis', meldung: 'Das Enddatum liegt vor dem Beginn (' + z.gueltig_von + ').' }]);
        }
        if (!ende) ende = z.gueltig_von && z.gueltig_von > h ? z.gueltig_von : h;
        var r = DB.aktualisieren('Beitragszuordnung', z.zuordnung_id, { gueltig_bis: ende }, ver, ktx);
        Protokoll.schreibe(ktx, [{ aktion: 'beendet', tabelle: 'Beitragszuordnung', datensatz_id: z.zuordnung_id,
          kommentar: name(m) + ' aus Verhältnis ' + verhaeltnisId + ' zum ' + ende }]);
        var nochAndere = (b.Beitragszuordnung || []).some(function (x) {
          return x.mitglied_id === mitgliedId && x.zuordnung_id !== z.zuordnung_id && Beitrag.giltAm(x, ende);
        });
        if (!nochAndere) hinweise.push(name(m) + ' hat danach kein aktives Beitragsverhältnis (Klärliste „ohne Beitrag“).');
        var ae = Snapshot.schreibe(ktx, [{ tab: 'Beitragszuordnung', neu: r.neu }]);
        ae.hinweise = hinweise;
        return ae;
      }

      // aktion === 'rolle'
      var neueRolle = String(optionen.rolle || '');
      var rf2 = rollePasstZuTarif(neueRolle, art);
      if (rf2) throw Fehler.fachlich('Bitte Eingaben prüfen.', [{ feld: 'rolle', meldung: rf2 }]);
      var rr = DB.aktualisieren('Beitragszuordnung', z.zuordnung_id, { rolle: neueRolle }, ver, ktx);
      Protokoll.schreibe(ktx, Protokoll.ausDiff('Beitragszuordnung', z.zuordnung_id, rr.diff));
      return Snapshot.schreibe(ktx, [{ tab: 'Beitragszuordnung', neu: rr.neu }]);
    });
  }

  /**
   * Beitragsverhältnis beenden: setzt gueltig_bis am Verhältnis und an allen noch offenen Zuordnungen.
   */
  function verhaeltnisBeenden(ktx, id, version, datum) {
    var bis = datumPruefen(datum, 'gueltig_bis', 'Gültig bis') || heute();
    return DB.mitSperre(function () {
      var b = basis().tabs;
      var v = nachId(b.Beitragsverhaeltnis, 'verhaeltnis_id')[id];
      if (!v) throw Fehler.fachlich('Das Beitragsverhältnis wurde nicht gefunden. Bitte die Ansicht neu laden.');
      if (v.gueltig_von && bis < v.gueltig_von) {
        throw Fehler.fachlich('Bitte Eingaben prüfen.', [{ feld: 'gueltig_bis', meldung: 'Das Enddatum liegt vor dem Beginn (' + v.gueltig_von + ').' }]);
      }
      var r = DB.aktualisieren('Beitragsverhaeltnis', id, { gueltig_bis: bis }, version, ktx);
      var aend = {}, betroffeneMitglieder = [];
      (b.Beitragszuordnung || []).forEach(function (z) {
        if (z.verhaeltnis_id === id && (!z.gueltig_bis || z.gueltig_bis > bis)) {
          aend[z.zuordnung_id] = { gueltig_bis: z.gueltig_von && z.gueltig_von > bis ? z.gueltig_von : bis };
          betroffeneMitglieder.push(z.mitglied_id);
        }
      });
      var erg = Object.keys(aend).length ? massenAktualisieren('Beitragszuordnung', aend, ktx) : [];
      Protokoll.schreibe(ktx, [{ aktion: 'beendet', tabelle: 'Beitragsverhaeltnis', datensatz_id: id,
        kommentar: 'beendet zum ' + bis + ', ' + erg.length + ' Zuordnung(en) geschlossen' }]);
      var ohne = 0;
      betroffeneMitglieder.forEach(function (mid) {
        var hatAndere = (b.Beitragszuordnung || []).some(function (x) {
          return x.mitglied_id === mid && x.verhaeltnis_id !== id && Beitrag.giltAm(x, bis);
        });
        if (!hatAndere) ohne++;
      });
      var a = Snapshot.schreibe(ktx, [{ tab: 'Beitragsverhaeltnis', neu: r.neu }].concat(erg.map(function (e) { return { tab: 'Beitragszuordnung', neu: e.neu }; })));
      a.hinweise = ohne ? [ohne + ' Person(en) ohne weiteres aktives Beitragsverhältnis – ggf. neu zuordnen (Klärliste).'] : [];
      return a;
    });
  }

  return {
    uebersicht: uebersicht, konto: konto, ibanAufdecken: ibanAufdecken,
    kontoSpeichern: kontoSpeichern, kontoPruefen: kontoPruefen, ibanSuchen: ibanSuchen, kontoStilllegen: kontoStilllegen,
    kontoZuordnen: kontoZuordnen, personZuordnen: personZuordnen,
    verhaeltnisSpeichern: verhaeltnisSpeichern, verhaeltnisZuordnung: verhaeltnisZuordnung, verhaeltnisBeenden: verhaeltnisBeenden,
    sollstellungPlanen: function (ktx, jahr) { return FinanzenLaeufe.sollstellungPlanen(ktx, jahr); },
    sollstellungAnlegen: function (ktx, jahr, erwarteteAnzahl) { return FinanzenLaeufe.sollstellungAnlegen(ktx, jahr, erwarteteAnzahl); },
    sollstellungStatus: function (ktx, id, version, ereignis) { return FinanzenLaeufe.sollstellungStatus(ktx, id, version, ereignis); },
    sammelBezahlt: function (ktx, jahr, ids, datum) { return FinanzenLaeufe.sammelBezahlt(ktx, jahr, ids, datum); },
    sepaProbelauf: function (ktx, jahr, einzugsdatum, modus) { return FinanzenLaeufe.sepaProbelauf(ktx, jahr, einzugsdatum, modus); },
    sepaFreigeben: function (ktx, jahr, einzugsdatum, modus) { return FinanzenLaeufe.sepaFreigeben(ktx, jahr, einzugsdatum, modus); },
    sepaXml: function (ktx, jahr, einzugsdatum, modus) { return FinanzenLaeufe.sepaXml(ktx, jahr, einzugsdatum, modus); },
    klaerliste: function (ktx, jahr) { return FinanzenLaeufe.klaerliste(ktx, jahr); },
    tarifwechsel: function (ktx, jahr) { return FinanzenLaeufe.tarifwechsel(ktx, jahr); },
    tarifwechselUebernehmen: function (ktx, jahr, mitgliedIds) { return FinanzenLaeufe.tarifwechselUebernehmen(ktx, jahr, mitgliedIds); },
    beitragsaenderungVorschau: function (ktx, jahr, eingabe) { return FinanzenLaeufe.beitragsaenderungVorschau(ktx, jahr, eingabe); },
    beitragsaenderungUebernehmen: function (ktx, jahr, eingabe) { return FinanzenLaeufe.beitragsaenderungUebernehmen(ktx, jahr, eingabe); },
    buchhaltung: function (ktx, jahr) { return FinanzenLaeufe.buchhaltung(ktx, jahr); },
    exportVermerken: function (ktx, liste, anzahl) { return FinanzenLaeufe.exportVermerken(ktx, liste, anzahl); },
    rechnungen: function (ktx, jahr) { return FinanzenLaeufe.rechnungen(ktx, jahr); },
    jahresuebersicht: function (ktx) { return FinanzenLaeufe.jahresuebersicht(ktx); },
    // für Tests & Teilmodul FinanzenLaeufe
    massenEinfuegen: massenEinfuegen, massenAktualisieren: massenAktualisieren,
    _kern: {
      daten: daten, konfigWert: konfigWert, vierAugenAn: vierAugenAn, jahrPruefen: jahrPruefen,
      nachId: nachId, name: name, datumPruefen: datumPruefen, euro: euro,
      massenEinfuegen: massenEinfuegen, massenAktualisieren: massenAktualisieren
    }
  };
})();
