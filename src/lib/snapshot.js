/**
 * SnapshotKern – reine Logik des Daten-Snapshots: Basis bauen, rollenbeschnittene Client-Sicht ableiten,
 * Änderungen einspielen (write-through). Keine Apps-Script-Dienste, vollständig in Node getestet.
 *
 * Zweck:      Architektur „einmal laden, lokal arbeiten“ (docs/PHASE0_Konzept.md Abschnitt 6, Vertrag in
 *             docs/ENTWICKLUNG.md §6). Der Server hält EINE Basis (alle Rohzeilen, ohne IBAN-Klartext) im Cache
 *             und schneidet daraus bei jeder Anfrage die Sicht der aufrufenden Rolle.
 * Datenquelle: Rohzeilen aus DB.lese (Datum 'JJJJ-MM-TT', ja/nein als true/false) und _Konfig-Werte.
 * Wer darf was:
 *   - Feldschnitt: Rechte.schneide (Sichtklassen aus dem Feldkatalog).
 *   - Zeilenschnitt je Rolle (Rechte.zeilenSicht, Mehrfachrollen = Vereinigung):
 *       alle      – alle Personen.
 *       abteilung – Personen mit laufender Zugehörigkeit oder laufender Funktion in einer eigenen Abteilung
 *                   (ktx.abteilungen). Von ihnen sind nur Zugehörigkeiten/Funktionen DIESER Abteilungen sichtbar –
 *                   wer auch im Turnen ist, erscheint beim Fußball-AL nur mit „Fußball“ (AL-Mockup).
 *                   Qualifikationen nur von Personen mit laufender Funktion in einer eigenen Abteilung.
 *       jugend    – Personen bis _Konfig.jugend_bis_alter (am heutigen Tag) und alle mit laufender
 *                   FZ-pflichtiger Funktion (die Nachweise betreut die Jugendleitung).
 *   - Gesperrte (verarbeitung_eingeschraenkt) und anonymisierte Personen nur mit Sichtklasse „verwaltung“.
 *   - Finanzlisten (konten, gemeinschaften, sollstellungen) nur mit Sichtklasse „finanz“,
 *     qualifikationen nur mit „hochsensibel“, Ampel fz_ampel nur mit „hochsensibel“.
 * Besonderheiten:
 *   - IBAN/BIC (auch iban_vorher) stehen NIE in der Basis und damit nie im Cache oder beim Client. Ersatz: iban_maskiert, iban_ok.
 *     Den Klartext lädt nur die Funktion „IBAN aufdecken“ einzeln und protokolliert (Phase 4).
 *   - Abgeleitete Felder an mitglieder: status_abgeleitet, mitglied_seit, alter, jugend, gekuendigt_zum,
 *     abteilungen (laufende, sichtbare abteilung_ids), funktionen_laufend (funktionsart_ids), fz_ampel.
 *   - Verkleinerung: Felder ohne Wert (null/'') werden im Client-Snapshot weggelassen (im Browser undefined).
 *     Sollstellungen nur der letzten _Konfig.snapshot_sollstellung_jahre Beitragsjahre (Standard 3);
 *     ältere Jahre lädt der Finanzbereich bei Bedarf einzeln.
 *   - Alle Funktionen sind rein: Eingaben werden nicht verändert (aenderungAnwenden liefert eine neue Basis).
 */
var SnapshotKern = (function () {

  /** Tabs der Basis und ihr Listenname beim Client. */
  var LISTEN = {
    Mitglied: 'mitglieder',
    Mitgliedschaftszeitraum: 'zeitraeume',
    Abteilung: 'abteilungen',
    Abteilungszugehoerigkeit: 'zugehoerigkeiten',
    Funktionsart: 'funktionsarten',
    Funktion: 'funktionen',
    Beitragsart: 'beitragsarten',
    Beitragsverhaeltnis: 'verhaeltnisse',
    Beitragszuordnung: 'zuordnungen',
    Beitragskonto: 'konten',
    Sollstellung: 'sollstellungen',
    Qualifikationsart: 'qualifikationsarten',
    Qualifikation: 'qualifikationen',
    Ehrungsregel: 'ehrungsregeln',
    Ehrung: 'ehrungen',
    Einwilligung: 'einwilligungen',
    Vorlage: 'vorlagen',
    Dokument: 'dokumente',
    Anschreiben: 'anschreiben',
    Notiz: 'notizen'
  };
  var TABS = Object.keys(LISTEN);
  var STAMMDATEN = ['Abteilung', 'Funktionsart', 'Beitragsart', 'Qualifikationsart', 'Ehrungsregel', 'Vorlage'];
  // Schriftverkehr: nur mit Sichtklasse „finanz“; Zeilen nur zu sichtbaren Personen/Konten.
  var KORRESPONDENZ = ['Dokument', 'Anschreiben'];
  // Große Textfelder bleiben aus Basis und Snapshot heraus; sie werden bei Bedarf einzeln geladen.
  var OHNE_FELDER = { Anschreiben: ['inhalt'], Vorlage: ['text'] };
  var FINANZ = ['Beitragsverhaeltnis', 'Beitragszuordnung', 'Beitragskonto', 'Sollstellung'];

  /**
   * Bereiche des Client-Snapshots. Beim Start wird nur „kern“ geschickt; die übrigen Bereiche lädt der Browser
   * beim ersten Öffnen einer Ansicht, die sie braucht (App.daten.lade), und arbeitet danach ebenfalls lokal.
   * Grund: Mit ~1.200 Mitgliedern wäre der vollständige Snapshot ~2,8 MB (gemessen), der Kern ist ein Bruchteil.
   */
  var BEREICHE = {
    finanzen: ['verhaeltnisse', 'zuordnungen', 'konten', 'sollstellungen'],
    historie: ['zeitraeume', 'einwilligungen'],
    korrespondenz: ['dokumente', 'anschreiben']
  };
  function bereichVon(liste) {
    for (var b in BEREICHE) if (BEREICHE[b].indexOf(liste) >= 0) return b;
    return 'kern';
  }

  /** Nur die Listen der gewünschten Bereiche behalten (Standard: ['kern']). */
  function nurBereiche(aus, bereiche) {
    bereiche = bereiche && bereiche.length ? bereiche : ['kern'];
    var o = {};
    Object.keys(aus).forEach(function (liste) { if (bereiche.indexOf(bereichVon(liste)) >= 0) o[liste] = aus[liste]; });
    return o;
  }

  /**
   * Spaltenform für die Übertragung: { liste: { k: [schluessel], z: [[werte]] } } statt Objekten mit wiederholten
   * Schlüsseln – etwa halbe Größe, schnelleres JSON. Der Browser (client/kern, App.daten) packt wieder aus.
   * Fehlende Werte werden als null übertragen.
   */
  function packe(aus) {
    var o = {};
    Object.keys(aus).forEach(function (liste) {
      var zeilen = aus[liste] || [];
      var k = [], pos = {};
      zeilen.forEach(function (z) { Object.keys(z).forEach(function (f) { if (pos[f] === undefined) { pos[f] = k.length; k.push(f); } }); });
      o[liste] = { k: k, z: zeilen.map(function (z) { return k.map(function (f) { return z[f] === undefined ? null : z[f]; }); }) };
    });
    return o;
  }

  function idSpalte(tab) { return Schema.TABELLEN[tab].idSpalte; }

  // ------------------------------------------------------------------ IBAN (zentral aus src/lib/iban.js)

  function ibanOk(iban) {
    return Iban.pruefe(iban).ok;
  }

  function ibanMaskiert(iban) {
    var m = Iban.maskiere(iban);
    return m || null;
  }

  // ------------------------------------------------------------------ Basis

  /**
   * Baut die Basis aus Rohzeilen. tabs: { Tab: [zeilen] } (fehlende Tabs = leer), konfig: { schluessel: wert }.
   * Ergebnis: { tabs: {…}, konfig: {…} } – Beitragskonto ohne iban/bic, dafür iban_maskiert/iban_ok.
   */
  function basisAusTabs(tabs, konfig) {
    var basis = { tabs: {}, konfig: konfig || {} };
    TABS.forEach(function (tab) {
      var zeilen = (tabs && tabs[tab]) || [];
      basis.tabs[tab] = tab === 'Beitragskonto' ? zeilen.map(kontoOhneIban) : OHNE_FELDER[tab] ? zeilen.map(ohneGrosseFelder(tab)) : zeilen.slice();
    });
    return basis;
  }

  function ohneGrosseFelder(tab) {
    return function (z) {
      var o = {};
      Object.keys(z).forEach(function (f) { if (OHNE_FELDER[tab].indexOf(f) < 0) o[f] = z[f]; });
      return o;
    };
  }

  function kontoOhneIban(k) {
    var o = {};
    Object.keys(k).forEach(function (f) { if (f !== 'iban' && f !== 'bic' && f !== 'iban_vorher') o[f] = k[f]; });
    o.iban_maskiert = k.iban ? ibanMaskiert(k.iban) : null;
    o.iban_ok = k.iban ? ibanOk(k.iban) : null;
    return o;
  }

  // ------------------------------------------------------------------ Hilfen

  function nachFeld(liste, feld) {
    var m = {};
    liste.forEach(function (z) { var k = z[feld]; (m[k] = m[k] || []).push(z); });
    return m;
  }
  function nachId(liste, feld) {
    var m = {};
    liste.forEach(function (z) { m[z[feld]] = z; });
    return m;
  }
  function hat(liste, x) { return liste.indexOf(x) >= 0; }

  /** Feldschnitt plus Verkleinerung: leere Felder (null/'') entfallen – im Browser sind sie dann undefined. */
  function schnitt(ktx, tab, z) {
    var o = Rechte.schneide(ktx, tab, z);
    Object.keys(o).forEach(function (k) { if (o[k] === null || o[k] === '') delete o[k]; });
    return o;
  }

  /** Ältestes Beitragsjahr, dessen Sollstellungen im Snapshot stehen (ältere lädt der Finanzbereich bei Bedarf). */
  function abJahr(konfig, heute) {
    var jahr = Number(konfig.beitragsjahr) || Number(String(heute).slice(0, 4));
    var n = Number(konfig.snapshot_sollstellung_jahre) || 3;
    return jahr - n + 1;
  }

  /** Ampel Führungszeugnis einer Person (null = keine laufende FZ-pflichtige Funktion). */
  // sichtbar (optional): nur diese Funktionen zählen – die Abteilungsleitung bekommt keine Ampel für Ämter in
  // fremden Abteilungen (gleiche Grundlage wie „Nachweise“, F-0205).
  function fzAmpel(mitgliedId, ix, heute, sichtbar) {
    var pflicht = (ix.funktionenJe[mitgliedId] || []).some(function (f) {
      var art = ix.funktionsart[f.funktionsart_id];
      return art && art.fz_pflichtig === true && Mitgliedschaft.aktuell(f.von, f.bis, heute) && (!sichtbar || sichtbar(f));
    });
    if (!pflicht) return null;
    var beste = null;
    (ix.qualifikationenJe[mitgliedId] || []).forEach(function (q) {
      var art = ix.qualifikationsart[q.qualifikationsart_id];
      if (!art || art.kategorie !== 'Führungszeugnis' || q.geloescht_am || !q.eingesehen_am) return;
      var monate = Number(art.wiedervorlage_monate) || Number(ix.konfig.fz_wiedervorlage_monate) || 60;
      var wv = q.wiedervorlage_am || Mitgliedschaft.plusMonate(q.eingesehen_am, monate);
      if (!beste || wv > beste) beste = wv;
    });
    if (!beste || beste < heute) return 'rot';
    return beste <= Mitgliedschaft.plusMonate(heute, 3) ? 'gelb' : 'gruen';
  }

  // Merker je Ausführung: Index und Personenkreis hängen nur von der (unveränderlichen) Basis ab – aenderungAnwenden
  // liefert eine NEUE Basis, damit verfällt der Merker von selbst. Spart bei pruefeMitglied/mitgliedSichtbar in
  // Schleifen das wiederholte Indizieren des ganzen Bestands.
  var ixMerker = { basis: null, ix: null };
  var kreisMerker = { basis: null, ktx: null, heute: null, kreis: null };

  function indexiere(basis) {
    if (ixMerker.basis === basis) return ixMerker.ix;
    var t = basis.tabs;
    var ix = {
      konfig: basis.konfig || {},
      zeitraeumeJe: nachFeld(t.Mitgliedschaftszeitraum, 'mitglied_id'),
      zugehJe: nachFeld(t.Abteilungszugehoerigkeit, 'mitglied_id'),
      funktionenJe: nachFeld(t.Funktion, 'mitglied_id'),
      qualifikationenJe: nachFeld(t.Qualifikation, 'mitglied_id'),
      zuordnungenJe: nachFeld(t.Beitragszuordnung, 'mitglied_id'),
      verhaeltnis: nachId(t.Beitragsverhaeltnis, 'verhaeltnis_id'),
      funktionsart: nachId(t.Funktionsart, 'funktionsart_id'),
      qualifikationsart: nachId(t.Qualifikationsart, 'qualifikationsart_id')
    };
    ixMerker = { basis: basis, ix: ix };
    return ix;
  }

  function personenkreisGemerkt(basis, ix, ktx, heute) {
    var m = kreisMerker;
    if (m.basis === basis && m.ktx === ktx && m.heute === heute) return m.kreis;
    var kreis = personenkreis(basis, ix, ktx, heute);
    kreisMerker = { basis: basis, ktx: ktx, heute: heute, kreis: kreis };
    return kreis;
  }

  /**
   * Personenkreis eines Kontexts: { ids: {id: true}, eigeneAbteilung: {id: true} (Personen mit Bezug zu einer
   * eigenen Abteilung), funktionEigeneAbt: {id: true}, jugend: {id: true} } – je nach Zeilensicht.
   */
  function personenkreis(basis, ix, ktx, heute) {
    var z = Rechte.zeilenSicht(ktx);
    var verwaltung = hat(ktx.sicht || [], 'verwaltung');
    var abt = (ktx.abteilungen || []).map(Number);
    var bisAlter = Number(ix.konfig.jugend_bis_alter);
    if (!isFinite(bisAlter) || ix.konfig.jugend_bis_alter === undefined || ix.konfig.jugend_bis_alter === '') bisAlter = 17;
    var kreis = { ids: {}, eigeneAbteilung: {}, funktionEigeneAbt: {}, jugend: {}, sicht: z };
    basis.tabs.Mitglied.forEach(function (m) {
      var id = m.mitglied_id;
      if ((m.verarbeitung_eingeschraenkt === true || m.anonymisiert === true) && !verwaltung) return;
      if (z.alle) kreis.ids[id] = true;
      // Auch bei z.alle die Abteilungs-/Jugendkreise berechnen, wenn Mehrfachrollen vorliegen (A-08 / H3)
      if (z.abteilung && abt.length) {
        var zug = (ix.zugehJe[id] || []).some(function (a) {
          return hat(abt, Number(a.abteilung_id)) && Mitgliedschaft.laeuft(a.eintrittsdatum || '0000-01-01', a.austrittsdatum, heute);
        });
        var fkt = (ix.funktionenJe[id] || []).some(function (f) {
          return f.abteilung_id !== null && hat(abt, Number(f.abteilung_id)) && Mitgliedschaft.laeuft(f.von, f.bis, heute);
        });
        if (zug || fkt) { kreis.ids[id] = true; kreis.eigeneAbteilung[id] = true; }
        if (fkt) kreis.funktionEigeneAbt[id] = true;
      }
      if (z.jugend) {
        var jung = Mitgliedschaft.istJugend(m.geburtsdatum, heute, bisAlter);
        var fzPflicht = (ix.funktionenJe[id] || []).some(function (f) {
          var art = ix.funktionsart[f.funktionsart_id];
          return art && art.fz_pflichtig === true && Mitgliedschaft.laeuft(f.von, f.bis, heute);
        });
        if (jung || fzPflicht) { kreis.ids[id] = true; kreis.jugend[id] = true; }
      }
    });
    return kreis;
  }

  /** Darf ktx hochsensible Daten (Qualifikation, fz_ampel) dieser Person sehen? Strikt pro Rolle (A-08 / H3). */
  function hochsensibelSichtbar(mid, kreis, ktx) {
    var zh = Rechte.zeilenSichtFuerSicht(ktx, 'hochsensibel');
    if (zh.alle) return true;
    if (zh.jugend && kreis.jugend[mid]) return true;
    if (zh.abteilung && kreis.funktionEigeneAbt[mid]) return true;
    return false;
  }

  /** Darf diese Zeile einer personenbezogenen Liste gesehen werden? */
  function zeileSichtbar(tab, zeile, kreis, ktx) {
    var mid = zeile.mitglied_id;
    if (!kreis.ids[mid]) return false;
    if (tab === 'Qualifikation') return hochsensibelSichtbar(mid, kreis, ktx);
    if (kreis.sicht.alle) return true;
    var abt = (ktx.abteilungen || []).map(Number);
    if (kreis.jugend[mid]) return true;   // Jugendleitung sieht die Person vollständig
    if (tab === 'Abteilungszugehoerigkeit') return hat(abt, Number(zeile.abteilung_id));
    if (tab === 'Funktion') return zeile.abteilung_id !== null && hat(abt, Number(zeile.abteilung_id));
    return true;
  }

  // ------------------------------------------------------------------ Client-Sicht

  /**
   * Rollenbeschnittener Client-Snapshot (siehe Kopfkommentar).
   * nur (optional): { Tab: { id: true } } – nur diese Zeilen ableiten (Tabs ohne Eintrag bleiben leer, sichtbare
   * Listen existieren aber weiterhin). Für die Schreibantwort: gleiche Regeln, ohne den ganzen Bestand abzuleiten.
   */
  function fuer(basis, ktx, heute, nur) {
    var ix = indexiere(basis);
    var kreis = personenkreisGemerkt(basis, ix, ktx, heute);
    var sicht = ktx.sicht || [];
    var aus = {};
    function gefiltert(tab, zeilen) {
      if (!nur) return zeilen || [];
      var ids = nur[tab];
      if (!ids) return [];
      var feld = idSpalte(tab);
      return (zeilen || []).filter(function (z) { return ids[String(z[feld])]; });
    }

    TABS.forEach(function (tab) {
      var liste = LISTEN[tab];
      if (hat(FINANZ, tab) && !hat(sicht, 'finanz')) return;
      if (tab === 'Qualifikation' && !hat(sicht, 'hochsensibel')) return;
      var zeilen = gefiltert(tab, basis.tabs[tab]);
      if (hat(STAMMDATEN, tab)) {
        aus[liste] = zeilen.map(function (z) { return schnitt(ktx, tab, z); });
        return;
      }
      if (tab === 'Mitglied') return;   // unten mit abgeleiteten Feldern
      if (tab === 'Notiz') {
        // Interne Notizen: Zeilenregel nach Leserkreis (NotizRegeln.sichtbar) UND Personen-/Konto-Sichtkreis.
        var kontenSicht = {};
        if (!kreis.sicht.alle) finanzZeilen(basis, 'Beitragskonto', kreis).forEach(function (k) { kontenSicht[k.beitragskonto_id] = true; });
        aus[liste] = (zeilen || []).filter(function (z) {
          if (!NotizRegeln.sichtbar(ktx, z)) return false;
          if (z.mitglied_id !== null && z.mitglied_id !== undefined) return !!kreis.ids[z.mitglied_id];
          if (z.beitragskonto_id !== null && z.beitragskonto_id !== undefined) return kreis.sicht.alle || !!kontenSicht[z.beitragskonto_id];
          return true;
        }).map(function (z) { return schnitt(ktx, tab, z); });
        return;
      }
      if (hat(KORRESPONDENZ, tab)) {
        if (!hat(sicht, 'finanz')) return;
        var kontenSichtbar = {};
        if (!kreis.sicht.alle) finanzZeilen(basis, 'Beitragskonto', kreis).forEach(function (k) { kontenSichtbar[k.beitragskonto_id] = true; });
        aus[liste] = (zeilen || []).filter(function (z) {
          if (kreis.sicht.alle) return true;
          if (z.mitglied_id !== null && z.mitglied_id !== undefined) return !!kreis.ids[z.mitglied_id];
          return !!kontenSichtbar[z.beitragskonto_id];
        }).map(function (z) { return schnitt(ktx, tab, z); });
        return;
      }
      if (tab === 'Beitragskonto' || tab === 'Beitragsverhaeltnis' || tab === 'Beitragszuordnung' || tab === 'Sollstellung') {
        var ab = abJahr(ix.konfig, heute);
        aus[liste] = gefiltert(tab, finanzZeilen(basis, tab, kreis)).filter(function (z) {
          return tab !== 'Sollstellung' || Number(z.jahr) >= ab;
        }).map(function (z) {
          var o = schnitt(ktx, tab, z);
          if (tab === 'Beitragskonto') { o.iban_maskiert = z.iban_maskiert; o.iban_ok = z.iban_ok; }
          return o;
        });
        return;
      }
      aus[liste] = zeilen.filter(function (z) { return zeileSichtbar(tab, z, kreis, ktx); })
        .map(function (z) { return schnitt(ktx, tab, z); });
    });

    aus.mitglieder = gefiltert('Mitglied', basis.tabs.Mitglied).filter(function (m) { return kreis.ids[m.mitglied_id]; })
      .map(function (m) { return mitgliedFuer(m, ix, kreis, ktx, heute); });
    return aus;
  }

  /** Finanzzeilen: bei Zeilensicht „alle“ alles, sonst nur Verhältnisse/Zuordnungen/Konten sichtbarer Personen. */
  function finanzZeilen(basis, tab, kreis) {
    var zeilen = basis.tabs[tab];
    if (kreis.sicht.alle) return zeilen;
    var verhaeltnisse = {}, konten = {};
    (basis.tabs.Beitragszuordnung || []).forEach(function (z) {
      if (kreis.ids[z.mitglied_id]) verhaeltnisse[z.verhaeltnis_id] = true;
    });
    (basis.tabs.Beitragsverhaeltnis || []).forEach(function (v) {
      if (verhaeltnisse[v.verhaeltnis_id] && v.beitragskonto_id) konten[v.beitragskonto_id] = true;
    });
    if (tab === 'Beitragszuordnung') return zeilen.filter(function (z) { return verhaeltnisse[z.verhaeltnis_id]; });
    if (tab === 'Beitragsverhaeltnis') return zeilen.filter(function (v) { return verhaeltnisse[v.verhaeltnis_id]; });
    return zeilen.filter(function (z) { return konten[z.beitragskonto_id]; });
  }

  function aktivGueltig(z, tag) {
    return (!z.gueltig_von || z.gueltig_von <= tag) && (!z.gueltig_bis || z.gueltig_bis >= tag);
  }

  function mitgliedFuer(m, ix, kreis, ktx, heute) {
    var sicht = ktx.sicht || [];
    var o = schnitt(ktx, 'Mitglied', m);
    var id = m.mitglied_id;
    var zeitraeume = (ix.zeitraeumeJe[id] || []).slice().sort(function (a, b) {
      return String(a.eintrittsdatum).localeCompare(String(b.eintrittsdatum));
    });
    o.status_abgeleitet = Mitgliedschaft.statusAktuell(m, zeitraeume, heute);
    o.mitglied_seit = Mitgliedschaft.mitgliedSeit(zeitraeume, heute);
    var gek = Mitgliedschaft.gekuendigt(zeitraeume, heute);
    o.gekuendigt_zum = gek ? gek.austritt : null;
    if (hat(sicht, 'kontakt')) {
      o.alter = Mitgliedschaft.alter(m.geburtsdatum, heute);
      var bisAlter = Number(ix.konfig.jugend_bis_alter);
      o.jugend = Mitgliedschaft.istJugend(m.geburtsdatum, heute, isFinite(bisAlter) && ix.konfig.jugend_bis_alter !== '' && ix.konfig.jugend_bis_alter !== undefined ? bisAlter : 17);
    }
    if (hat(sicht, 'finanz')) {
      var laufend = (ix.zuordnungenJe[id] || []).filter(function (z) {
        var v = ix.verhaeltnis[z.verhaeltnis_id];
        return v && aktivGueltig(z, heute) && aktivGueltig(v, heute);
      }).sort(function (a, b) { return String(b.gueltig_von || '').localeCompare(String(a.gueltig_von || '')); })[0];
      if (laufend) {
        var v = ix.verhaeltnis[laufend.verhaeltnis_id];
        o.verhaeltnis_id = v.verhaeltnis_id;
        o.beitragsart_id = v.beitragsart_id;
        if (v.beitragskonto_id !== null && v.beitragskonto_id !== undefined) o.beitragskonto_id = v.beitragskonto_id;
        o.beitragsrolle = laufend.rolle;
      }
    }
    o.abteilungen = (ix.zugehJe[id] || []).filter(function (a) {
      return Mitgliedschaft.aktuell(a.eintrittsdatum || '0000-01-01', a.austrittsdatum, heute) && zeileSichtbar('Abteilungszugehoerigkeit', a, kreis, ktx);
    }).map(function (a) { return a.abteilung_id; });
    o.funktionen_laufend = (ix.funktionenJe[id] || []).filter(function (f) {
      return Mitgliedschaft.aktuell(f.von, f.bis, heute) && zeileSichtbar('Funktion', f, kreis, ktx);
    }).map(function (f) { return f.funktionsart_id; });
    if (hat(sicht, 'hochsensibel') && hochsensibelSichtbar(id, kreis, ktx)) {
      o.fz_ampel = fzAmpel(id, ix, heute, function (f) { return zeileSichtbar('Funktion', f, kreis, ktx); });
    }
    return o;
  }

  /** Ist die Person für den Kontext sichtbar (Zeilenschutz bei Schreibzugriffen)? */
  function mitgliedSichtbar(basis, ktx, heute, id) {
    var ix = indexiere(basis);
    return !!personenkreisGemerkt(basis, ix, ktx, heute).ids[Number(id)];
  }

  /**
   * Darf der Kontext genau diese Zeile sehen (und damit ändern)? Gleiche Regel wie im Client-Snapshot –
   * z. B. Qualifikationen für Abteilungsleiter nur bei laufender Funktion in der eigenen Abteilung.
   */
  function zeileSichtbarFuer(basis, ktx, heute, tab, zeile) {
    var ix = indexiere(basis);
    return !!zeile && zeileSichtbar(tab, zeile, personenkreisGemerkt(basis, ix, ktx, heute), ktx);
  }

  // ------------------------------------------------------------------ Write-through

  /**
   * Spielt Änderungen in eine Kopie der Basis ein.
   * aenderungen: [{ tab, neu: zeile } | { tab, entfernt: id }]; Tabs außerhalb der Basis werden ignoriert.
   */
  function aenderungAnwenden(basis, aenderungen) {
    var neu = { tabs: {}, konfig: basis.konfig };
    TABS.forEach(function (t) { neu.tabs[t] = basis.tabs[t]; });
    (aenderungen || []).forEach(function (a) {
      if (!LISTEN[a.tab]) return;
      var feld = idSpalte(a.tab);
      var liste = neu.tabs[a.tab] = neu.tabs[a.tab].slice();
      if (a.neu) {
        var zeile = a.tab === 'Beitragskonto' ? kontoOhneIban(a.neu) : OHNE_FELDER[a.tab] ? ohneGrosseFelder(a.tab)(a.neu) : a.neu;
        var i = -1;
        for (var j = 0; j < liste.length; j++) if (String(liste[j][feld]) === String(zeile[feld])) { i = j; break; }
        if (i >= 0) liste[i] = zeile; else liste.push(zeile);
      } else if (a.entfernt !== undefined) {
        neu.tabs[a.tab] = liste.filter(function (z) { return String(z[feld]) !== String(a.entfernt); });
      }
    });
    return neu;
  }

  /**
   * Antwort an den Browser nach einem Schreibzugriff: { aktualisiert: { liste: [..] }, entfernt: { liste: [ids] } }.
   * Enthält die geänderten Zeilen (soweit sichtbar) und alle betroffenen Mitglieder neu abgeleitet. Zeilen, die
   * durch die Änderung unsichtbar wurden, stehen unter entfernt.
   */
  function antwortFuer(basisNeu, ktx, heute, aenderungen) {
    var aktualisiert = {}, entfernt = {};
    var betroffen = {};
    var nur = {};
    function merke(liste, z) { (aktualisiert[liste] = aktualisiert[liste] || []).push(z); }
    function weg(liste, id) { (entfernt[liste] = entfernt[liste] || []).push(id); }
    function vormerken(tab, id) { (nur[tab] = nur[tab] || {})[String(id)] = true; }

    // 1. Was ist betroffen? Nur diese Zeilen werden abgeleitet (statt des ganzen Bestands).
    var relevant = (aenderungen || []).filter(function (a) { return LISTEN[a.tab]; });
    relevant.forEach(function (a) {
      if (a.tab === 'Mitglied') {
        betroffen[a.neu ? a.neu.mitglied_id : a.entfernt] = true;
        return;
      }
      vormerken(a.tab, a.neu ? a.neu[idSpalte(a.tab)] : a.entfernt);
      if (a.neu && a.neu.mitglied_id !== undefined && a.neu.mitglied_id !== null) betroffen[a.neu.mitglied_id] = true;
      if (a.tab === 'Beitragsverhaeltnis' && a.neu) {
        (basisNeu.tabs.Beitragszuordnung || []).forEach(function (z) {
          if (z.verhaeltnis_id === a.neu.verhaeltnis_id) betroffen[z.mitglied_id] = true;
        });
      }
      if (a.tab === 'Beitragskonto' && a.neu) {
        var vids = {};
        (basisNeu.tabs.Beitragsverhaeltnis || []).forEach(function (v) { if (v.beitragskonto_id === a.neu.beitragskonto_id) vids[v.verhaeltnis_id] = true; });
        (basisNeu.tabs.Beitragszuordnung || []).forEach(function (z) { if (vids[z.verhaeltnis_id]) betroffen[z.mitglied_id] = true; });
      }
    });
    Object.keys(betroffen).forEach(function (id) { vormerken('Mitglied', id); });
    var sicht = fuer(basisNeu, ktx, heute, nur);

    // 2. Antwort zusammenstellen
    relevant.forEach(function (a) {
      if (a.tab === 'Mitglied') return;
      var liste = LISTEN[a.tab];
      var feld = idSpalte(a.tab);
      if (!sicht[liste]) return;   // Liste für diese Rolle nicht sichtbar
      var id = a.neu ? a.neu[feld] : a.entfernt;
      var gefunden = sicht[liste].filter(function (z) { return String(z[feld]) === String(id); })[0];
      if (gefunden) merke(liste, gefunden); else weg(liste, id);
    });
    Object.keys(betroffen).forEach(function (id) {
      var m = sicht.mitglieder.filter(function (x) { return String(x.mitglied_id) === String(id); })[0];
      if (m) merke('mitglieder', m); else weg('mitglieder', Number(id));
    });
    return { aktualisiert: aktualisiert, entfernt: entfernt };
  }

  return {
    LISTEN: LISTEN, TABS: TABS, BEREICHE: BEREICHE, bereichVon: bereichVon, nurBereiche: nurBereiche, packe: packe,
    ibanOk: ibanOk, ibanMaskiert: ibanMaskiert,
    basisAusTabs: basisAusTabs, fuer: fuer, mitgliedSichtbar: mitgliedSichtbar, zeileSichtbarFuer: zeileSichtbarFuer,
    aenderungAnwenden: aenderungAnwenden, antwortFuer: antwortFuer, fzAmpel: function (basis, id, heute) {
      return fzAmpel(id, indexiere(basis), heute);
    }
  };
})();
