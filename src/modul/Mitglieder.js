/**
 * Mitglieder – Servermodul für Personen, Mitgliedschaft, Abteilungszugehörigkeiten und Funktionen.
 *
 * Zweck:      Fachliche Abläufe, die mehrere Tabs auf einmal betreffen und deshalb unter EINER Sperre laufen:
 *             Mitglied anlegen (Person + erster Zeitraum + Abteilungen + optional Zahlung/Beitragsverhältnis),
 *             Neuaufnahme einer Person oder Familie samt Zahler und Beitragsverhältnis/-zuordnung (aufnehmen),
 *             bearbeiten, Austritt mit Konto-Guard, Wiedereintritt, Sterbefall, Abteilungszugehörigkeit,
 *             Funktionen (Ämter), Exaktsuche des Abteilungsleiters, Protokollierung von Exporten.
 * Datenquelle: Lesen aus der Snapshot-Basis (Snapshot.basis().tabs – aktuell dank write-through, kein
 *             Tabellenzugriff), Schreiben über DB (einfuegen/aktualisieren unter DB.mitSperre). Jede Änderung
 *             wird protokolliert und über Snapshot.schreibe an den Browser zurückgegeben.
 * Wer darf was: Die Aktion prüft Api.ausfuehren (src/api/Mitglieder.js). Hier zusätzlich der ZEILENSCHUTZ:
 *   - Snapshot.pruefeMitglied: nur Personen, die die Rolle sieht (Abteilungsleiter: eigene Abteilung).
 *   - pruefeAbteilung_: Wer nicht „alle“ sieht (Abteilungsleiter), darf nur in den eigenen Abteilungen
 *     Zugehörigkeiten und Abteilungsämter pflegen – Vereinsämter nie.
 *   - Schreibbare Felder: Rechte.erlaubteSchreibfelder (nur sichtbare Sichtklassen, nie ID/version/auto).
 * Besonderheiten:
 *   - Mitglied.status ist ein Cache (Datenmodell). Er wird hier nach jeder Änderung an Zeiträumen/Sterbedatum
 *     aus Mitgliedschaft.status neu gesetzt. Austritte mit Datum in der Zukunft bleiben bis dahin „aktiv“ –
 *     den Umschwung am Stichtag zieht die nächtliche Wartung nach (Wartung.statusNachziehen).
 *   - Mitgliedsnummer: aus _Konfig.mitgliedsnummer_naechste, belegte Nummern werden übersprungen, Nummern
 *     Ausgetretener werden nie neu vergeben (mitgliedsnummer_wiederverwendung = nein).
 *   - Austritt: „Guard statt Cascade“ (Übergabe §4). Ist die Person Inhaber eines Kontos, über das noch andere
 *     zahlen, muss eine Option gewählt werden (Beitrag.waisenBeiAustritt). Konten selbst ändert der
 *     Finanzbereich; hier gibt es nur Merker (Bemerkung) und Protokoll.
 *   - Exaktsuche: höchstens EIN Treffer, nur bei exakter Übereinstimmung, begrenzt auf 30 Suchen je Stunde und
 *     Benutzer – sonst ließe sich der Mitgliederbestand über Suchtreffer abfragen (AL-Mockup).
 *     Das Zuordnen wiederholt die Suche serverseitig, statt eine ID vom Browser anzunehmen.
 */
var Mitglieder = (function () {
  var EXAKTSUCHE_MAX = 30;          // Suchen je Benutzer und Stunde
  var EXAKTSUCHE_MAX_TAG = 60;      // Suchen je Benutzer und Tag (Befund M3: Durchzählen erschweren)
  var TOKEN_DAUER_S = 600;          // so lange gilt ein Treffer-Token für „Zuordnen“
  var EXPORTARTEN = ['liste', 'kontaktliste', 'jahrgangsliste', 'geburtstage', 'passive', 'mailverteiler'];

  // ================================================================== Hilfen

  function heute() { return DB.heute(); }
  function daten() { return Snapshot.basis().tabs; }
  function leer(v) { return v === null || v === undefined || v === ''; }
  function kopie(o) { var x = {}; Object.keys(o || {}).forEach(function (k) { x[k] = o[k]; }); return x; }
  function name(m) { return m ? [m.nachname, m.vorname].filter(Boolean).join(', ') : ''; }
  function falte(s) {
    // NFC zuerst: „ü“ kann zerlegt (u + Trema) ankommen und würde sonst nicht zu „ue“; übrige Akzente entfernen
    return String(s || '').normalize('NFC').trim().toLowerCase()
      .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }
  function istDatum(s) { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s); }

  function finde(tab, feld, id) {
    var l = daten()[tab] || [];
    for (var i = 0; i < l.length; i++) if (String(l[i][feld]) === String(id)) return l[i];
    return null;
  }
  function mitglied(id) {
    var m = finde('Mitglied', 'mitglied_id', id);
    if (!m) throw Fehler.fachlich('Das Mitglied wurde nicht gefunden. Bitte die Ansicht neu laden.');
    return m;
  }
  function zeitraeume(id, zusatz) {
    var l = (daten().Mitgliedschaftszeitraum || []).filter(function (z) { return z.mitglied_id === Number(id); });
    (zusatz || []).forEach(function (z) {
      l = l.filter(function (x) { return x.zeitraum_id !== z.zeitraum_id; }).concat([z]);
    });
    return l.sort(function (a, b) { return String(a.eintrittsdatum).localeCompare(String(b.eintrittsdatum)); });
  }

  /** Formulareingaben typgerecht wandeln (gemeinsame Hilfe Werte.ausFormular). */
  function typisiere(tab, obj) { return Werte.ausFormular(tab, obj); }

  /** Feldfehler gesammelt werfen (der Browser zeigt sie am Feld). */
  function feldfehler(liste) {
    if (liste.length) throw Fehler.fachlich('Bitte Eingaben prüfen.', liste);
  }
  function pruefeSchema(tab, werte, teilweise) {
    feldfehler(Werte.pruefe(tab, werte, { teilweise: !!teilweise }));
  }

  /** Plausibilitäten am Mitglied, die über das Schema hinausgehen. Liefert [Fehler], [Warnungen]. */
  function plausibel(werte, alt) {
    var f = [], w = [];
    var neu = kopie(alt); Object.keys(werte).forEach(function (k) { neu[k] = werte[k]; });
    var land = neu.land || 'DE';
    if (!leer(werte.plz) && land === 'DE' && !/^\d{5}$/.test(String(werte.plz))) f.push({ feld: 'plz', meldung: 'Postleitzahl: in Deutschland 5 Ziffern.' });
    if (!leer(werte.email) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(werte.email))) f.push({ feld: 'email', meldung: 'E-Mail: ungültiges Format.' });
    if (!leer(werte.geburtsdatum) && istDatum(werte.geburtsdatum) && werte.geburtsdatum > heute()) f.push({ feld: 'geburtsdatum', meldung: 'Geburtsdatum liegt in der Zukunft.' });
    if (!leer(werte.sterbedatum) && istDatum(werte.sterbedatum) && werte.sterbedatum > heute()) f.push({ feld: 'sterbedatum', meldung: 'Sterbedatum liegt in der Zukunft.' });
    if (!leer(werte.vertreter_mitglied_id) && alt && !leer(alt.mitglied_id) && String(werte.vertreter_mitglied_id) === String(alt.mitglied_id)) {
      f.push({ feld: 'vertreter_mitglied_id', meldung: 'Gesetzliche Vertretung: Die Person kann sich nicht selbst vertreten.' });
    }
    if (!leer(werte.strasse) && /\d/.test(String(werte.strasse)) && leer(neu.hausnummer)) {
      w.push('Die Straße enthält eine Zahl – gehört die Hausnummer ins eigene Feld? (wichtig für strukturierte SEPA-Adressen)');
    }
    return { fehler: f, warnungen: w };
  }

  /** Wer für diese Schreibaktion nicht „alle“ sieht (auch bei Mehrfachrollen, A-08), darf nur in eigenen Abteilungen arbeiten. */
  function pruefeAbteilung(ktx, abteilungId, aktion) {
    if (Rechte.zeilenSichtFuerAktion(ktx, aktion || 'zugehoerigkeit_bearbeiten').alle) return;
    if ((ktx.abteilungen || []).indexOf(Number(abteilungId)) < 0) throw Fehler.keinZugriff();
  }

  /** Status-Cache am Mitglied neu setzen, falls er sich ändert. Liefert die geänderte Zeile oder null. */
  function statusNachziehen(ktx, m, zusatzZeitraeume, aenderungen, protokoll) {
    var s = Mitgliedschaft.statusAktuell(m, zeitraeume(m.mitglied_id, zusatzZeitraeume), heute());
    if (s === (m.status || null)) return m;
    var r = DB.aktualisieren('Mitglied', m.mitglied_id, { status: s }, m.version || 0, ktx);
    protokoll.push.apply(protokoll, Protokoll.ausDiff('Mitglied', m.mitglied_id, r.diff));
    aenderungen.push({ tab: 'Mitglied', neu: r.neu });
    return r.neu;
  }

  /** Bemerkung ergänzen (Merker), ohne Vorhandenes zu überschreiben. */
  function bemerkungAnhaengen(alt, text) {
    var a = leer(alt) ? '' : String(alt) + ' | ';
    return (a + text).slice(0, 2000);
  }

  function antwort(ktx, aenderungen, protokoll, zusatz) {
    if (protokoll.length) Protokoll.schreibe(ktx, protokoll);
    var a = Snapshot.schreibe(ktx, aenderungen);
    Object.keys(zusatz || {}).forEach(function (k) { a[k] = zusatz[k]; });
    return a;
  }

  // ================================================================== _Konfig-Zähler Mitgliedsnummer

  /** Nächste freie Mitgliedsnummer (Text, mind. 4-stellig wie der Bestand) und Zähler erhöhen. Nur in der Sperre. */
  function naechsteMitgliedsnummer() {
    var roh = DB.zaehlerWert('mitgliedsnummer_naechste');   // _Konfig je Sperre nur einmal gelesen
    var start = roh === null ? 1 : Number(String(roh).replace(/\D/g, '')) || 1;
    var belegt = {};
    var laenge = 4;
    (daten().Mitglied || []).forEach(function (m) {
      if (leer(m.mitgliedsnummer)) return;
      belegt[Number(String(m.mitgliedsnummer).replace(/\D/g, ''))] = true;
      laenge = Math.max(laenge, String(m.mitgliedsnummer).length);
    });
    var n = start;
    while (belegt[n]) n++;
    var text = String(n);
    while (text.length < laenge) text = '0' + text;
    var naechste = String(n + 1);
    while (naechste.length < laenge) naechste = '0' + naechste;
    DB.zaehlerSetzen('mitgliedsnummer_naechste', naechste, 'Nächste freie Mitgliedsnummer');
    try { Konfig.vergessen(); } catch (e) { /* Cache-Fehler sind unkritisch */ }
    return text;
  }

  // ================================================================== Bearbeiten

  function hatFinanzSicht(ktx) {
    return Rechte.sichtbareSpalten(ktx, 'Beitragsverhaeltnis').length > 0;
  }

  /** Rolle gegen Schema und Tariftyp prüfen; liefert die geprüfte Rolle (oder ergänzt fehler). */
  function rollePruefen(rolle, art, standard, bereich, fehler, personIndex) {
    var r = !leer(rolle) ? String(rolle) : standard;
    var meldung = null;
    if ((Schema.LISTEN.beitragsrolle || []).indexOf(r) < 0) meldung = 'Beitragsrolle: bitte einzel, erwachsener oder kind wählen.';
    else if (art && Beitrag.istKombi(art) && r === 'einzel') meldung = 'Im Kombibeitrag „' + art.bezeichnung + '“ bitte „erwachsener“ oder „kind“ wählen.';
    else if (art && !Beitrag.istKombi(art) && r !== 'einzel') meldung = 'Im Einzelbeitrag „' + art.bezeichnung + '“ ist nur die Rolle „einzel“ zulässig.';
    if (meldung) {
      var err = { feld: 'rolle', meldung: meldung };
      if (bereich) err.bereich = bereich;
      if (personIndex !== undefined && personIndex !== null) err.person = personIndex;
      fehler.push(err);
    }
    return r;
  }

  /**
   * Beendet offene Beitragszuordnungen einer Person zum Datum. Handelt es sich um ein Einzelverhältnis ohne
   * weitere offene Zuordnungen, wird auch das Beitragsverhältnis zum selben Datum beendet.
   */
  function beendeOffeneBeitraege(ktx, mitgliedId, datum, grund, aenderungen, protokoll, ohneVerhaeltnisId) {
    var d = daten();
    var beendeteZ = {};
    (d.Beitragszuordnung || []).filter(function (z) {
      return z.mitglied_id === Number(mitgliedId) && (!z.gueltig_bis || z.gueltig_bis > datum) &&
        (ohneVerhaeltnisId === undefined || z.verhaeltnis_id !== ohneVerhaeltnisId);
    }).forEach(function (z) {
      var ende = z.gueltig_von && z.gueltig_von > datum ? z.gueltig_von : datum;
      var rz = DB.aktualisieren('Beitragszuordnung', z.zuordnung_id, { gueltig_bis: ende }, z.version || 0, ktx);
      beendeteZ[z.zuordnung_id] = true;
      aenderungen.push({ tab: 'Beitragszuordnung', neu: rz.neu });
      protokoll.push({ aktion: 'beendet', tabelle: 'Beitragszuordnung', datensatz_id: z.zuordnung_id, kommentar: grund });

      var v = finde('Beitragsverhaeltnis', 'verhaeltnis_id', z.verhaeltnis_id);
      if (!v || (v.gueltig_bis && v.gueltig_bis <= datum)) return;
      var art = v.beitragsart_id ? finde('Beitragsart', 'beitragsart_id', v.beitragsart_id) : null;
      if (!art || Beitrag.istKombi(art)) return;
      var nochAndere = (d.Beitragszuordnung || []).some(function (x) {
        return x.verhaeltnis_id === v.verhaeltnis_id && !beendeteZ[x.zuordnung_id] && (!x.gueltig_bis || x.gueltig_bis > datum);
      });
      if (!nochAndere) {
        var endeV = v.gueltig_von && v.gueltig_von > datum ? v.gueltig_von : datum;
        var rv = DB.aktualisieren('Beitragsverhaeltnis', v.verhaeltnis_id, { gueltig_bis: endeV }, v.version || 0, ktx);
        aenderungen.push({ tab: 'Beitragsverhaeltnis', neu: rv.neu });
        protokoll.push({ aktion: 'beendet', tabelle: 'Beitragsverhaeltnis', datensatz_id: v.verhaeltnis_id, kommentar: grund });
      }
    });
  }

  // Datenschutz-Status nur über den Datenschutz-Ablauf (Sperren/Anonymisieren mit Protokoll), nicht per
  // normalem Bearbeiten oder Anlegen (Befund N2 der Sicherheitsprüfung).
  var DATENSCHUTZ_FELDER = ['anonymisiert', 'anonymisiert_am', 'verarbeitung_eingeschraenkt', 'sperre_grund', 'loeschbar_ab'];

  /**
   * Stammdaten speichern; optional in derselben Sperre auch Zahlung / Beitragsverhältnis ändern
   * (zahlungEingabe, siehe zahlungPlanen).
   */
  function speichern(ktx, id, version, werte, zahlungEingabe) {
    var zahlungGeaendert = zahlungEingabe &&
      (((zahlungEingabe.zahlung || {}).art || 'unveraendert') !== 'unveraendert' ||
       ((zahlungEingabe.verhaeltnis || {}).art || 'unveraendert') !== 'unveraendert');
    if (zahlungGeaendert && !Rechte.darf(ktx, 'konto_bearbeiten')) throw Fehler.keinZugriff();
    return DB.mitSperre(function () {
      Snapshot.pruefeMitglied(ktx, id);
      var alt = mitglied(id);
      if (alt && alt.verarbeitung_eingeschraenkt === true) {
        throw Fehler.fachlich('Die Verarbeitung dieser Person ist eingeschränkt (Art. 18 DSGVO) – erst unter Datenschutz die Sperre aufheben.');
      }
      var felder = typisiere('Mitglied', Rechte.erlaubteSchreibfelder(ktx, 'Mitglied', werte || {}));
      delete felder.status;          // Cache, nur vom Skript
      delete felder.mitgliedsnummer; // bleibt lebenslang gleich
      DATENSCHUTZ_FELDER.forEach(function (f) { delete felder[f]; });
      pruefeSchema('Mitglied', felder, true);
      var p = plausibel(felder, alt);
      feldfehler(p.fehler);
      var hinweise = p.warnungen.slice();
      var plan = zahlungGeaendert ? zahlungPlanen(ktx, alt, zahlungEingabe) : null;   // prüft alles VOR dem ersten Schreiben
      var r = DB.aktualisieren('Mitglied', id, felder, version, ktx);
      var aenderungen = [{ tab: 'Mitglied', neu: r.neu }];
      var protokoll = Protokoll.ausDiff('Mitglied', id, r.diff);
      if (Object.prototype.hasOwnProperty.call(felder, 'sterbedatum')) statusNachziehen(ktx, r.neu, null, aenderungen, protokoll);
      if (plan) zahlungSchreiben(ktx, plan, aenderungen[aenderungen.length - 1].neu, aenderungen, protokoll, hinweise);
      return antwort(ktx, aenderungen, protokoll, { hinweise: hinweise });
    });
  }

  /**
   * Zahlung und Beitragsverhältnis für ein bestehendes Mitglied prüfen.
   * eingabe: {
   *   zahlung: { art: 'unveraendert' }
   *          | { art: 'neu', konto: {…}, inhaber: { art: 'selbst' } | { art: 'mitglied', mitglied_id } | null, trotzIban }
   *          | { art: 'konto', beitragskonto_id } | { art: 'keine' },
   *   mitVerhaeltnis: true → bei Konto-Wechsel an einem Kombi-Verhältnis das gesamte Verhältnis umhängen,
   *   verhaeltnis: { art: 'unveraendert' | 'keines' }
   *              | { art: 'bestehend', verhaeltnis_id, rolle?: 'einzel'|'erwachsener'|'kind' }
   *              | { art: 'neu', beitragsart_id, bezeichnung?, sonderbetrag?, rolle?, gueltig_von?,
   *                  mit?: [{ mitglied_id, rolle? } | mitglied_id] }
   * }
   */
  function zahlungPlanen(ktx, m, eingabe) {
    var h = heute(), fehler = [], d = daten();
    var z = eingabe.zahlung || { art: 'unveraendert' };
    var vw = eingabe.verhaeltnis || { art: 'unveraendert' };
    if (['unveraendert', 'neu', 'konto', 'keine'].indexOf(z.art) < 0) throw Fehler.fachlich('Bitte angeben, wer den Beitrag zahlt.');
    if (['unveraendert', 'keines', 'bestehend', 'neu'].indexOf(vw.art) < 0) throw Fehler.fachlich('Unbekannte Auswahl beim Beitragsverhältnis.');
    function aktiv(x) { return x.anonymisiert !== true && Mitgliedschaft.status(x, zeitraeume(x.mitglied_id), h) === 'aktiv'; }

    var altAktiv = Beitrag.aktivFuerMitglied(m.mitglied_id, d, h);
    var altV = altAktiv ? altAktiv.verhaeltnis : null;
    var altKonto = altV ? (altV.beitragskonto_id || null) : null;
    var plan = {
      altAktiv: altAktiv, altV: altV, altKonto: altKonto,
      zielKonto: altKonto, kontoNeu: null,
      verhAktion: vw.art, verhNeu: null, verhZiel: null, rolle: null,
      aufnehmen: []
    };

    if (z.art === 'keine') plan.zielKonto = null;
    else if (z.art === 'konto') {
      var k = finde('Beitragskonto', 'beitragskonto_id', z.beitragskonto_id);
      if (!k) fehler.push({ bereich: 'zahlung', feld: 'beitragskonto_id', meldung: 'Das gewählte Konto wurde nicht gefunden.' });
      else if (k.aktiv === false) fehler.push({ bereich: 'zahlung', feld: 'beitragskonto_id', meldung: 'Das gewählte Konto ist stillgelegt.' });
      else plan.zielKonto = k.beitragskonto_id;
    } else if (z.art === 'neu') {
      var zz = {};
      Object.keys(z).forEach(function (f) { zz[f] = z[f]; });
      if (zz.inhaber && zz.inhaber.art === 'selbst') zz.inhaber = { art: 'mitglied', mitglied_id: m.mitglied_id };
      plan.kontoNeu = pruefeKontoNeu(zz, null, fehler);
      plan.bezugNr = m.mitgliedsnummer;
      if (zz.inhaber && zz.inhaber.art === 'mitglied') { var im = finde('Mitglied', 'mitglied_id', zz.inhaber.mitglied_id); if (im) plan.bezugNr = im.mitgliedsnummer; }
      plan.zielKonto = 'neu';
    }
    var kontoWechsel = plan.zielKonto !== altKonto;

    var andereAlt = altV ? (d.Beitragszuordnung || []).filter(function (x) {
      return x.verhaeltnis_id === altV.verhaeltnis_id && x.mitglied_id !== m.mitglied_id && Beitrag.giltAm(x, h);
    }).map(function (x) { return finde('Mitglied', 'mitglied_id', x.mitglied_id); }).filter(function (x) { return x && aktiv(x); }) : [];

    if (vw.art === 'unveraendert') {
      if (kontoWechsel && !altV) {
        fehler.push({ bereich: 'verhaeltnis', feld: 'beitragsart_id', meldung: 'Die Person hat noch kein Beitragsverhältnis – bitte eine Beitragsart bzw. ein Beitragsverhältnis wählen.' });
      } else if (kontoWechsel && altV && andereAlt.length && eingabe.mitVerhaeltnis !== true) {
        fehler.push({ bereich: 'verhaeltnis', feld: 'verhaeltnis_id', meldung: 'Das Beitragsverhältnis umfasst noch ' + andereAlt.length +
          ' weitere aktive Person(en). Bitte „gesamtes Verhältnis umhängen“ bestätigen oder ein eigenes Beitragsverhältnis wählen.' });
      }
    } else if (vw.art === 'bestehend') {
      var v = finde('Beitragsverhaeltnis', 'verhaeltnis_id', vw.verhaeltnis_id);
      if (!v || (v.gueltig_bis && v.gueltig_bis < h)) {
        fehler.push({ bereich: 'verhaeltnis', feld: 'verhaeltnis_id', meldung: 'Das Beitragsverhältnis wurde nicht gefunden oder ist bereits beendet.' });
      } else {
        var vArt = finde('Beitragsart', 'beitragsart_id', v.beitragsart_id);
        var stdRolle = vArt && Beitrag.istKombi(vArt) ? (alterAm(m.geburtsdatum, h) !== null && alterAm(m.geburtsdatum, h) < 18 ? 'kind' : 'erwachsener') : 'einzel';
        plan.rolle = rollePruefen(vw.rolle, vArt, stdRolle, 'verhaeltnis', fehler);
        if (z.art !== 'unveraendert' && v.beitragskonto_id && v.beitragskonto_id !== plan.zielKonto) {
          fehler.push({ bereich: 'zahlung', feld: 'beitragskonto_id', meldung: 'Das gewählte Beitragsverhältnis zahlt über Konto ' + v.beitragskonto_id + ' – bitte dieses Konto belassen oder das Verhältnis in Finanzen umhängen.' });
        }
        plan.verhZiel = v;
        plan.verhArt = vArt;
        if (z.art === 'unveraendert') plan.zielKonto = v.beitragskonto_id || null;
      }
    } else if (vw.art === 'neu') {
      var np = pruefeVerhaeltnisNeu(vw, h, fehler);
      plan.verhNeu = np.werte;
      plan.verhArt = np.art;
      var stdRolleNeu = np.art && Beitrag.istKombi(np.art) ? (alterAm(m.geburtsdatum, h) !== null && alterAm(m.geburtsdatum, h) < 18 ? 'kind' : 'erwachsener') : 'einzel';
      plan.rolle = rollePruefen(vw.rolle, np.art, stdRolleNeu, 'verhaeltnis', fehler);
      (Array.isArray(vw.mit) ? vw.mit : []).forEach(function (eintrag) {
        var mid = typeof eintrag === 'object' && eintrag !== null ? Number(eintrag.mitglied_id) : Number(eintrag);
        var rMit = typeof eintrag === 'object' && eintrag !== null ? eintrag.rolle : null;
        var x = finde('Mitglied', 'mitglied_id', mid);
        if (!x || x.mitglied_id === m.mitglied_id || !aktiv(x)) return;
        var stdR = np.art && Beitrag.istKombi(np.art) ? (alterAm(x.geburtsdatum, h) !== null && alterAm(x.geburtsdatum, h) < 18 ? 'kind' : 'erwachsener') : 'einzel';
        var geprRolle = rollePruefen(rMit, np.art, stdR, 'verhaeltnis', fehler);
        plan.aufnehmen.push({ mitglied: x, rolle: geprRolle });
      });
    }
    feldfehler(fehler);
    plan.andereAlt = andereAlt;
    plan.kontoWechsel = kontoWechsel;
    return plan;
  }

  /** Plan aus zahlungPlanen schreiben (in derselben Sperre); m = aktuelle Zeile des Mitglieds nach dem Speichern der Stammdaten. */
  function zahlungSchreiben(ktx, plan, m, aenderungen, protokoll, hinweise) {
    var h = heute(), vortag = Mitgliedschaft.plusTage(h, -1);
    var konto = null;
    if (plan.kontoNeu) {
      konto = schreibeKontoNeu(ktx, plan.kontoNeu, plan.bezugNr, h, 'Zahlerwechsel ' + h, protokoll, function (tab, o) { return DB.einfuegen(tab, o, ktx); });
      aenderungen.push({ tab: 'Beitragskonto', neu: konto });
      if (konto.zahlweg === 'Lastschrift') hinweise.push('Neues Mandat ' + konto.mandatsreferenz + ': Der erste Einzug läuft als Erstlastschrift (FRST).');
    }
    var kontoId = plan.zielKonto === 'neu' ? konto.beitragskonto_id : plan.zielKonto;

    if (plan.verhAktion === 'unveraendert') {
      if (plan.altV && plan.kontoWechsel) {
        var rv = DB.aktualisieren('Beitragsverhaeltnis', plan.altV.verhaeltnis_id, { beitragskonto_id: kontoId }, plan.altV.version || 0, ktx);
        aenderungen.push({ tab: 'Beitragsverhaeltnis', neu: rv.neu });
        Protokoll.ausDiff('Beitragsverhaeltnis', plan.altV.verhaeltnis_id, rv.diff).forEach(function (pr) { pr.kommentar = 'Zahler geändert'; protokoll.push(pr); });
      }
    } else if (plan.verhAktion === 'keines') {
      beendeOffeneBeitraege(ktx, m.mitglied_id, h, 'Beitragsverhältnis beendet', aenderungen, protokoll);
    } else if (plan.verhAktion === 'bestehend') {
      var vZiel = plan.verhZiel;
      if (plan.altAktiv && plan.altAktiv.verhaeltnis.verhaeltnis_id === vZiel.verhaeltnis_id) {
        if (plan.altAktiv.zuordnung.rolle !== plan.rolle) {
          var rr = DB.aktualisieren('Beitragszuordnung', plan.altAktiv.zuordnung.zuordnung_id, { rolle: plan.rolle }, plan.altAktiv.zuordnung.version || 0, ktx);
          aenderungen.push({ tab: 'Beitragszuordnung', neu: rr.neu });
          protokoll.push.apply(protokoll, Protokoll.ausDiff('Beitragszuordnung', rr.neu.zuordnung_id, rr.diff));
        }
      } else {
        beendeOffeneBeitraege(ktx, m.mitglied_id, vortag, 'Wechsel Beitragsverhältnis', aenderungen, protokoll, vZiel.verhaeltnis_id);
        var nz = DB.einfuegen('Beitragszuordnung', {
          verhaeltnis_id: vZiel.verhaeltnis_id, mitglied_id: m.mitglied_id, rolle: plan.rolle, gueltig_von: h
        }, ktx);
        aenderungen.push({ tab: 'Beitragszuordnung', neu: nz });
        protokoll.push({ aktion: 'angelegt', tabelle: 'Beitragszuordnung', datensatz_id: nz.zuordnung_id, kommentar: name(m) + ' (' + plan.rolle + ') → Verhältnis ' + vZiel.verhaeltnis_id });
      }
      var personenV = (daten().Beitragszuordnung || []).filter(function (x) {
        return x.verhaeltnis_id === vZiel.verhaeltnis_id && x.mitglied_id !== m.mitglied_id && Beitrag.giltAm(x, h);
      }).map(function (x) { return { mitglied: finde('Mitglied', 'mitglied_id', x.mitglied_id), rolle: x.rolle }; })
        .filter(function (x) { return x.mitglied && x.mitglied.anonymisiert !== true && Mitgliedschaft.status(x.mitglied, zeitraeume(x.mitglied.mitglied_id), h) === 'aktiv'; });
      personenV.push({ mitglied: m, rolle: plan.rolle });
      regelHinweiseVerhaeltnis(vZiel, plan.verhArt, personenV, h, hinweise);
    } else if (plan.verhAktion === 'neu') {
      var ab = plan.verhNeu.gueltig_von || h;
      var endeAlt = Mitgliedschaft.plusTage(ab, -1);
      beendeOffeneBeitraege(ktx, m.mitglied_id, endeAlt, 'Wechsel Beitragsverhältnis', aenderungen, protokoll);
      var nv = DB.einfuegen('Beitragsverhaeltnis', {
        beitragsart_id: plan.verhNeu.beitragsart_id, beitragskonto_id: kontoId,
        bezeichnung: plan.verhNeu.bezeichnung, sonderbetrag: plan.verhNeu.sonderbetrag, gueltig_von: ab
      }, ktx);
      aenderungen.push({ tab: 'Beitragsverhaeltnis', neu: nv });
      protokoll.push({ aktion: 'angelegt', tabelle: 'Beitragsverhaeltnis', datensatz_id: nv.verhaeltnis_id,
        kommentar: nv.bezeichnung || (plan.verhArt ? plan.verhArt.bezeichnung : 'Tarif ' + nv.beitragsart_id) });
      var nz0 = DB.einfuegen('Beitragszuordnung', {
        verhaeltnis_id: nv.verhaeltnis_id, mitglied_id: m.mitglied_id, rolle: plan.rolle, gueltig_von: ab
      }, ktx);
      aenderungen.push({ tab: 'Beitragszuordnung', neu: nz0 });
      protokoll.push({ aktion: 'angelegt', tabelle: 'Beitragszuordnung', datensatz_id: nz0.zuordnung_id, kommentar: name(m) + ' (' + plan.rolle + ')' });
      var personenNeu = [{ mitglied: m, rolle: plan.rolle }];
      plan.aufnehmen.forEach(function (x) {
        beendeOffeneBeitraege(ktx, x.mitglied.mitglied_id, endeAlt, 'Wechsel Beitragsverhältnis', aenderungen, protokoll);
        var nzx = DB.einfuegen('Beitragszuordnung', {
          verhaeltnis_id: nv.verhaeltnis_id, mitglied_id: x.mitglied.mitglied_id, rolle: x.rolle, gueltig_von: ab
        }, ktx);
        aenderungen.push({ tab: 'Beitragszuordnung', neu: nzx });
        protokoll.push({ aktion: 'angelegt', tabelle: 'Beitragszuordnung', datensatz_id: nzx.zuordnung_id, kommentar: name(x.mitglied) + ' (' + x.rolle + ')' });
        personenNeu.push({ mitglied: x.mitglied, rolle: x.rolle });
      });
      regelHinweiseVerhaeltnis(nv, plan.verhArt, personenNeu, h, hinweise);
    }

    if (plan.altV && plan.verhAktion !== 'unveraendert' && plan.andereAlt.length === 1) {
      hinweise.push('Im bisherigen Beitragsverhältnis bleibt nur noch ' + name(plan.andereAlt[0]) + ' – ggf. in Finanzen prüfen.');
    }
    if (!kontoId && plan.verhAktion !== 'keines' && hatFinanzSicht(ktx)) {
      hinweise.push('Kein Beitragskonto – Zahlweg offen (Klärliste).');
    }
  }

  function adresseUngueltig(ktx, id, version, ungueltig) {
    return DB.mitSperre(function () {
      Snapshot.pruefeMitglied(ktx, id);
      var r = DB.aktualisieren('Mitglied', id, {
        adresse_ungueltig: !!ungueltig, adresse_ungueltig_am: ungueltig ? heute() : null
      }, version, ktx);
      return antwort(ktx, [{ tab: 'Mitglied', neu: r.neu }], Protokoll.ausDiff('Mitglied', id, r.diff));
    });
  }

  // ================================================================== Anlegen / Dubletten

  /** Mögliche Dubletten: gleicher Nachname (gefaltet) und gleiches Geburtsdatum. */
  function dubletten(nachname, geburtsdatum) {
    if (leer(nachname) || leer(geburtsdatum)) return [];
    var n = falte(nachname);
    return (daten().Mitglied || []).filter(function (m) {
      return m.anonymisiert !== true && falte(m.nachname) === n && m.geburtsdatum === geburtsdatum;
    }).map(function (m) {
      return { mitglied_id: m.mitglied_id, name: name(m), mitgliedsnummer: m.mitgliedsnummer, status: m.status || null };
    });
  }

  /**
   * Neues Mitglied mit erstem Zeitraum, Abteilungen und optional Zahlung/Beitragsverhältnis in EINER Sperre.
   * eingabe: { mitglied: {…}, eintrittsdatum, abteilungen: [{ abteilung_id, status }], trotzDublette,
   *            zahlung?: { art: 'neu'|'konto'|'spaeter', ... },
   *            verhaeltnis?: { art: 'neu'|'bestehend'|'keines', beitragsart_id?, verhaeltnis_id?, rolle?, bezeichnung?, sonderbetrag? } }
   */
  function anlegen(ktx, eingabe) {
    eingabe = eingabe || {};
    var zWahl = eingabe.zahlung || { art: 'spaeter' };
    var vWahl = eingabe.verhaeltnis || { art: 'keines' };
    if ((zWahl.art !== 'spaeter' || vWahl.art !== 'keines') && !Rechte.darf(ktx, 'konto_bearbeiten')) throw Fehler.keinZugriff();
    return DB.mitSperre(function () {
      var h = heute();
      var felder = typisiere('Mitglied', Rechte.erlaubteSchreibfelder(ktx, 'Mitglied', eingabe.mitglied || {}));
      delete felder.status; delete felder.mitgliedsnummer; delete felder.sterbedatum;
      DATENSCHUTZ_FELDER.forEach(function (f) { delete felder[f]; });
      var fehler = [];
      if (!istDatum(eingabe.eintrittsdatum)) fehler.push({ feld: 'eintrittsdatum', meldung: 'Eintrittsdatum: Angabe fehlt (TT.MM.JJJJ).' });
      var p = plausibel(felder, {});
      fehler = fehler.concat(p.fehler);
      felder.mitgliedsnummer = '0';   // Platzhalter für die Schema-Prüfung, echte Nummer unten
      fehler = fehler.concat(Werte.pruefe('Mitglied', felder).filter(function (f) { return f.feld !== 'mitgliedsnummer'; }));
      var kontoBestehend = null, kontoNeuPlan = null;
      if (zWahl.art === 'konto') {
        kontoBestehend = finde('Beitragskonto', 'beitragskonto_id', zWahl.beitragskonto_id);
        if (!kontoBestehend || kontoBestehend.aktiv === false) fehler.push({ bereich: 'zahlung', feld: 'beitragskonto_id', meldung: 'Das gewählte Konto wurde nicht gefunden oder ist stillgelegt.' });
      } else if (zWahl.art === 'neu') {
        var zz = kopie(zWahl);
        if (zz.inhaber && zz.inhaber.art === 'selbst') zz.inhaber = { art: 'antrag', index: 0 };
        kontoNeuPlan = pruefeKontoNeu(zz, function () { return [felder.vorname, felder.nachname].filter(Boolean).join(' '); }, fehler);
      }
      var verhNeu = null, verhArt = null, verhZiel = null, rolle = null;
      if (vWahl.art === 'neu') {
        var np = pruefeVerhaeltnisNeu(vWahl, eingabe.eintrittsdatum || h, fehler);
        verhNeu = np.werte; verhArt = np.art;
        var stdR = verhArt && Beitrag.istKombi(verhArt) ? (alterAm(felder.geburtsdatum, h) !== null && alterAm(felder.geburtsdatum, h) < 18 ? 'kind' : 'erwachsener') : 'einzel';
        rolle = rollePruefen(vWahl.rolle, verhArt, stdR, 'verhaeltnis', fehler);
      } else if (vWahl.art === 'bestehend') {
        verhZiel = finde('Beitragsverhaeltnis', 'verhaeltnis_id', vWahl.verhaeltnis_id);
        if (!verhZiel || (verhZiel.gueltig_bis && verhZiel.gueltig_bis < (eingabe.eintrittsdatum || h))) {
          fehler.push({ bereich: 'verhaeltnis', feld: 'verhaeltnis_id', meldung: 'Das Beitragsverhältnis wurde nicht gefunden oder ist bereits beendet.' });
        } else {
          verhArt = finde('Beitragsart', 'beitragsart_id', verhZiel.beitragsart_id);
          var stdR2 = verhArt && Beitrag.istKombi(verhArt) ? (alterAm(felder.geburtsdatum, h) !== null && alterAm(felder.geburtsdatum, h) < 18 ? 'kind' : 'erwachsener') : 'einzel';
          rolle = rollePruefen(vWahl.rolle, verhArt, stdR2, 'verhaeltnis', fehler);
        }
      }
      feldfehler(fehler);
      var d = dubletten(felder.nachname, felder.geburtsdatum);
      if (d.length && !eingabe.trotzDublette) {
        throw Fehler.fachlich('Mögliche Dublette: ' + d.map(function (x) { return x.name + ' (Nr. ' + x.mitgliedsnummer + ')'; }).join('; ') +
          '. Bitte prüfen – bei einem Wiedereintritt das bestehende Mitglied verwenden.', [{ feld: 'nachname', meldung: 'Gleicher Name und Geburtsdatum vorhanden.' }]);
      }
      (eingabe.abteilungen || []).forEach(function (a) { pruefeAbteilung(ktx, a.abteilung_id); });

      felder.mitgliedsnummer = naechsteMitgliedsnummer();
      // Status gleich richtig schreiben (statt Einfügen + zweitem Änderungslauf an derselben Zeile)
      felder.status = Mitgliedschaft.statusAktuell(felder, [{ eintrittsdatum: eingabe.eintrittsdatum, austrittsdatum: null }], h);
      if (leer(felder.land)) felder.land = 'DE';
      var m = DB.einfuegen('Mitglied', felder, ktx);
      var z = DB.einfuegen('Mitgliedschaftszeitraum', { mitglied_id: m.mitglied_id, eintrittsdatum: eingabe.eintrittsdatum, antrag_am: eingabe.antrag_am || null, aufnahme_beschluss_am: eingabe.aufnahme_beschluss_am || null }, ktx);
      var aenderungen = [{ tab: 'Mitglied', neu: m }, { tab: 'Mitgliedschaftszeitraum', neu: z }];
      var protokoll = [
        { aktion: 'angelegt', tabelle: 'Mitglied', datensatz_id: m.mitglied_id, kommentar: 'Nr. ' + m.mitgliedsnummer },
        { aktion: 'angelegt', tabelle: 'Mitgliedschaftszeitraum', datensatz_id: z.zeitraum_id, kommentar: 'Eintritt ' + z.eintrittsdatum }
      ];
      (eingabe.abteilungen || []).forEach(function (a) {
        var zug = DB.einfuegen('Abteilungszugehoerigkeit', {
          mitglied_id: m.mitglied_id, abteilung_id: Number(a.abteilung_id), status: a.status || 'aktiv', eintrittsdatum: eingabe.eintrittsdatum
        }, ktx);
        aenderungen.push({ tab: 'Abteilungszugehoerigkeit', neu: zug });
        protokoll.push({ aktion: 'angelegt', tabelle: 'Abteilungszugehoerigkeit', datensatz_id: zug.zugehoerigkeit_id });
      });
      var hinweise = p.warnungen.slice();
      var konto = kontoBestehend;
      if (kontoNeuPlan && kontoNeuPlan.werte) {
        if (kontoNeuPlan.inhaberIndex === 0) kontoNeuPlan.werte.kontoinhaber_mitglied_id = m.mitglied_id;
        konto = schreibeKontoNeu(ktx, kontoNeuPlan, m.mitgliedsnummer, h, 'Neuaufnahme ' + h, protokoll, function (tab, o) { return DB.einfuegen(tab, o, ktx); });
        aenderungen.push({ tab: 'Beitragskonto', neu: konto });
        if (konto.zahlweg === 'Lastschrift') hinweise.push('Neues Mandat ' + konto.mandatsreferenz + ': Der erste Einzug läuft als Erstlastschrift (FRST).');
      }
      var verhaeltnisId = null;
      if (verhNeu) {
        var nv = DB.einfuegen('Beitragsverhaeltnis', {
          beitragsart_id: verhNeu.beitragsart_id, beitragskonto_id: konto ? konto.beitragskonto_id : null,
          bezeichnung: verhNeu.bezeichnung, sonderbetrag: verhNeu.sonderbetrag, gueltig_von: verhNeu.gueltig_von
        }, ktx);
        var nz = DB.einfuegen('Beitragszuordnung', {
          verhaeltnis_id: nv.verhaeltnis_id, mitglied_id: m.mitglied_id, rolle: rolle, gueltig_von: verhNeu.gueltig_von
        }, ktx);
        verhaeltnisId = nv.verhaeltnis_id;
        aenderungen.push({ tab: 'Beitragsverhaeltnis', neu: nv }, { tab: 'Beitragszuordnung', neu: nz });
        protokoll.push(
          { aktion: 'angelegt', tabelle: 'Beitragsverhaeltnis', datensatz_id: nv.verhaeltnis_id, kommentar: verhArt ? verhArt.bezeichnung : '' },
          { aktion: 'angelegt', tabelle: 'Beitragszuordnung', datensatz_id: nz.zuordnung_id, kommentar: name(m) + ' (' + rolle + ')' }
        );
      } else if (verhZiel) {
        var nz2 = DB.einfuegen('Beitragszuordnung', {
          verhaeltnis_id: verhZiel.verhaeltnis_id, mitglied_id: m.mitglied_id, rolle: rolle, gueltig_von: eingabe.eintrittsdatum
        }, ktx);
        verhaeltnisId = verhZiel.verhaeltnis_id;
        aenderungen.push({ tab: 'Beitragszuordnung', neu: nz2 });
        protokoll.push({ aktion: 'angelegt', tabelle: 'Beitragszuordnung', datensatz_id: nz2.zuordnung_id, kommentar: name(m) + ' (' + rolle + ')' });
      } else if (hatFinanzSicht(ktx)) {
        hinweise.push('Noch kein Beitragsverhältnis zugeordnet – bitte im Bereich Finanzen ergänzen (sonst Klärliste).');
      }
      if (!konto && !(verhZiel && verhZiel.beitragskonto_id) && hatFinanzSicht(ktx)) {
        hinweise.push('Noch kein Beitragskonto zugeordnet – Konto im Bereich Finanzen anlegen bzw. zuordnen.');
      }
      return antwort(ktx, aenderungen, protokoll, {
        mitglied_id: m.mitglied_id, mitgliedsnummer: m.mitgliedsnummer,
        konto_id: konto ? konto.beitragskonto_id : (verhZiel ? verhZiel.beitragskonto_id || null : null),
        verhaeltnis_id: verhaeltnisId, hinweise: hinweise
      });
    });
  }

  // ================================================================== Aufnahme (eine oder mehrere Personen + Zahlung)

  var VERTRETUNG_FELDER = ['vertreter_mitglied_id', 'vertreter_name', 'vertreter_kontakt'];

  /** Alter in vollen Jahren am Stichtag (beides 'JJJJ-MM-TT'); null ohne Geburtsdatum. */
  function alterAm(geb, tag) {
    if (!istDatum(geb) || !istDatum(tag)) return null;
    return Number(tag.slice(0, 4)) - Number(geb.slice(0, 4)) - (tag.slice(5) < geb.slice(5) ? 1 : 0);
  }

  /**
   * Neues Beitragskonto prüfen (gemeinsam für Neuaufnahme und Bearbeiten). inhaberName(index) liefert den Namen
   * einer Person aus dem Antrag (nur Neuaufnahme). Feldfehler landen mit bereich 'zahlung' in fehler.
   * Liefert { werte, inhaberIndex, kontenKlar } – werte null, wenn die Prüfung scheiterte.
   */
  function pruefeKontoNeu(zahlung, inhaberName, fehler) {
    var k = {};
    Object.keys(zahlung.konto || {}).forEach(function (f) { k[f] = zahlung.konto[f]; });
    delete k.mandatsreferenz; delete k.kontoinhaber_mitglied_id; delete k.aktiv;
    var inh = zahlung.inhaber || null, inhaberIndex = null;
    if (inh && inh.art === 'antrag' && inhaberName) {
      inhaberIndex = Number(inh.index);
      var n = inhaberName(inhaberIndex);
      if (n === null) fehler.push({ bereich: 'zahlung', feld: 'kontoinhaber_name', meldung: 'Kontoinhaber: Person nicht im Antrag.' });
      else if (!k.kontoinhaber_name) k.kontoinhaber_name = n;
    } else if (inh && inh.art === 'mitglied') {
      var im = finde('Mitglied', 'mitglied_id', inh.mitglied_id);
      if (!im) fehler.push({ bereich: 'zahlung', feld: 'kontoinhaber_name', meldung: 'Kontoinhaber: Mitglied nicht gefunden.' });
      else { k.kontoinhaber_mitglied_id = im.mitglied_id; if (!k.kontoinhaber_name) k.kontoinhaber_name = [im.vorname, im.nachname].filter(Boolean).join(' '); }
    }
    if (k.zahlweg === 'Lastschrift') k.mandatsreferenz = 'TSV-PRUEFUNG';   // echte Referenz erst beim Schreiben
    var kontenKlar = DB.lese(['Beitragskonto']).Beitragskonto || [];
    var werte = null;
    try { werte = Finanzen.kontoPruefen(k, null, kontenKlar); } catch (e) {
      if (Fehler.artVon(e) !== 'fachlich') throw e;
      (e.felder || [{ feld: 'iban', meldung: e.meldung }]).forEach(function (f) { f.bereich = 'zahlung'; fehler.push(f); });
    }
    if (werte && werte.iban && zahlung.trotzIban !== true) {
      var gleich = kontenKlar.filter(function (x) { return x.iban && x.aktiv !== false && Iban.normalisiere(x.iban) === werte.iban; });
      if (gleich.length) fehler.push({ bereich: 'zahlung', feld: 'iban', meldung: 'Diese IBAN gehört bereits zu Konto ' +
        gleich.map(function (x) { return x.beitragskonto_id + ' (' + x.kontoinhaber_name + ')'; }).join(', ') + ' – bitte dieses Konto verwenden oder bestätigen, dass ein eigenes Konto nötig ist.' });
    }
    return { werte: werte, inhaberIndex: inhaberIndex, kontenKlar: kontenKlar };
  }

  /** Neues Konto schreiben: Mandatsreferenz TSV-<Jahr>-<Mitgliedsnr> vergeben, einfügen, Protokoll vormerken. */
  function schreibeKontoNeu(ktx, plan, bezugNr, h, bemerkung, protokoll, einfuegen) {
    var w = plan.werte;
    if (w.zahlweg === 'Lastschrift') {
      var vergeben = {};
      plan.kontenKlar.forEach(function (x) { if (x.mandatsreferenz) vergeben[x.mandatsreferenz] = true; });
      w.mandatsreferenz = Beitritt.mandatsreferenz(String(w.mandatsdatum || h).slice(0, 4), bezugNr, vergeben);
    } else w.mandatsreferenz = null;
    w.aktiv = true;
    if (!w.bemerkung) w.bemerkung = bemerkung;
    var konto = einfuegen('Beitragskonto', w);
    protokoll.push({ aktion: 'angelegt', tabelle: 'Beitragskonto', datensatz_id: konto.beitragskonto_id,
      kommentar: bemerkung + ': ' + konto.kontoinhaber_name + ' · ' + konto.zahlweg + (konto.iban ? ', IBAN ' + Iban.maskiere(konto.iban) : '') });
    if (konto.mandatsreferenz) protokoll.push({ aktion: 'geändert', tabelle: 'Beitragskonto', datensatz_id: konto.beitragskonto_id, feld: 'mandatsreferenz', alt_wert: '', neu_wert: konto.mandatsreferenz });
    return konto;
  }

  /** Neues Beitragsverhältnis prüfen. Liefert { werte, art }. */
  function pruefeVerhaeltnisNeu(wahl, gueltigVon, fehler) {
    var artId = !leer(wahl.beitragsart_id) ? Number(wahl.beitragsart_id) : null;
    var art = artId ? finde('Beitragsart', 'beitragsart_id', artId) : null;
    if (!art || art.aktiv === false) {
      fehler.push({ bereich: 'verhaeltnis', feld: 'beitragsart_id', meldung: 'Bitte eine gültige, aktive Beitragsart wählen.' });
    }
    var sonder = wahl.sonderbetrag === '' || wahl.sonderbetrag === undefined || wahl.sonderbetrag === null
      ? null : Number(String(wahl.sonderbetrag).replace(',', '.'));
    if (sonder !== null && (!isFinite(sonder) || sonder < 0 || sonder >= 100000)) {
      fehler.push({ bereich: 'verhaeltnis', feld: 'sonderbetrag', meldung: 'Sonderbetrag: bitte einen Betrag ≥ 0 angeben.' });
    }
    var von = istDatum(wahl.gueltig_von) ? wahl.gueltig_von : gueltigVon;
    if (!istDatum(von)) fehler.push({ bereich: 'verhaeltnis', feld: 'gueltig_von', meldung: 'Gültig ab: bitte ein gültiges Datum angeben.' });
    var bez = String(wahl.bezeichnung || '').trim() || null;
    return {
      werte: { beitragsart_id: art ? art.beitragsart_id : null, bezeichnung: bez, sonderbetrag: sonder, gueltig_von: von },
      art: art || null
    };
  }

  /** Regel eines Beitragsverhältnisses prüfen und Abweichungen als Hinweise anhängen. */
  function regelHinweiseVerhaeltnis(v, art, personenMitRolle, h, hinweise) {
    if (!v || !art || !personenMitRolle.length) return;
    var konfig = Konfig.alle();
    Familie.pruefeVerhaeltnis(v, art, personenMitRolle, Familie.stichtag(konfig, Number(h.slice(0, 4))), h, konfig)
      .abweichungen.forEach(function (a) { if (a.regel !== 'nachweis_faellig') hinweise.push('Abweichung: ' + a.meldung); });
  }

  /**
   * Neuaufnahme in EINER Sperre: eine Person oder eine ganze Familie, dazu Beitragskonto und Beitragsverhältnis/-zuordnung.
   * eingabe: {
   *   eintrittsdatum, antrag_am?,
   *   personen: [{ mitglied: {…}, abteilungen: [{ abteilung_id, status }], trotzDublette,
   *                beitragsart_id?: number (für Einzelverhältnis), rolle?: 'einzel'|'erwachsener'|'kind',
   *                vertretung: null | { art: 'antrag', index } | { art: 'mitglied', mitglied_id } | { art: 'frei', name, kontakt } }],
   *   zahlung: { art: 'neu', konto: { zahlweg, iban, bic, mandatsdatum, kontoinhaber_name, abw_… }, inhaber: { art: 'antrag', index } | { art: 'mitglied', mitglied_id } | null, trotzIban }
   *          | { art: 'konto', beitragskonto_id } | { art: 'spaeter' },
   *   verhaeltnis: { art: 'einzel' } (Standard: je Person ein Einzelverhältnis mit p.beitragsart_id)
   *              | { art: 'neu', beitragsart_id, bezeichnung?, sonderbetrag?, mit?: [{ mitglied_id, rolle? } | mitglied_id] }
   *              | { art: 'bestehend', verhaeltnis_id }
   *              | { art: 'keines' }
   * }
   * Feldfehler tragen { person: i } bzw. { bereich: 'zahlung' | 'verhaeltnis' }.
   * Gesetzliche Vertretung wird nur bei Minderjährigen übernommen. Scheitert ein Schreibschritt, werden die bereits
   * geschriebenen Zeilen wieder entfernt (alles oder nichts).
   */
  function aufnehmen(ktx, eingabe) {
    eingabe = eingabe || {};
    var personenRoh = Array.isArray(eingabe.personen) ? eingabe.personen : [];
    if (!personenRoh.length) throw Fehler.fachlich('Bitte mindestens eine Person erfassen.');
    if (personenRoh.length > 20) throw Fehler.fachlich('Höchstens 20 Personen in einem Antrag.');
    var zahlung = eingabe.zahlung || { art: 'spaeter' };
    var verhWahl = eingabe.verhaeltnis || { art: 'einzel' };
    if (['neu', 'konto', 'spaeter'].indexOf(zahlung.art) < 0) throw Fehler.fachlich('Bitte angeben, wer den Beitrag zahlt.');
    if (['einzel', 'neu', 'bestehend', 'keines'].indexOf(verhWahl.art) < 0) throw Fehler.fachlich('Unbekannte Auswahl beim Beitragsverhältnis.');
    var brauchtFinanz = zahlung.art !== 'spaeter' || verhWahl.art === 'neu' || verhWahl.art === 'bestehend' ||
      (verhWahl.art === 'einzel' && personenRoh.some(function (p) { return p && !leer(p.beitragsart_id); }));
    if (brauchtFinanz && !Rechte.darf(ktx, 'konto_bearbeiten')) throw Fehler.keinZugriff();

    return DB.mitSperre(function () {
      var h = heute();
      var fehler = [], hinweise = [];
      var eintritt = eingabe.eintrittsdatum;
      if (!istDatum(eintritt)) fehler.push({ feld: 'eintrittsdatum', meldung: 'Eintrittsdatum: Angabe fehlt (TT.MM.JJJJ).' });

      // 1. Personen prüfen
      var personen = personenRoh.map(function (p, i) {
        p = p || {};
        var felder = typisiere('Mitglied', Rechte.erlaubteSchreibfelder(ktx, 'Mitglied', p.mitglied || {}));
        ['status', 'mitgliedsnummer', 'sterbedatum'].concat(VERTRETUNG_FELDER, DATENSCHUTZ_FELDER).forEach(function (f) { delete felder[f]; });
        var pr = plausibel(felder, {});
        var fl = pr.fehler.slice();
        felder.mitgliedsnummer = '0';
        fl = fl.concat(Werte.pruefe('Mitglied', felder).filter(function (f) { return f.feld !== 'mitgliedsnummer'; }));
        delete felder.mitgliedsnummer;
        fl.forEach(function (f) { f.person = i; fehler.push(f); });
        pr.warnungen.forEach(function (w) { hinweise.push((personenRoh.length > 1 ? (felder.vorname || 'Person ' + (i + 1)) + ': ' : '') + w); });
        var d = dubletten(felder.nachname, felder.geburtsdatum);
        if (d.length && p.trotzDublette !== true) {
          fehler.push({ person: i, feld: 'nachname', meldung: 'Gleicher Name und Geburtsdatum vorhanden: ' +
            d.map(function (x) { return x.name + ' (Nr. ' + x.mitgliedsnummer + ')'; }).join('; ') + '.' });
        }
        (p.abteilungen || []).forEach(function (a) { pruefeAbteilung(ktx, a.abteilung_id); });
        var alter = alterAm(felder.geburtsdatum, h);
        var einzelArt = null;
        if (verhWahl.art === 'einzel' && !leer(p.beitragsart_id)) {
          einzelArt = finde('Beitragsart', 'beitragsart_id', p.beitragsart_id);
          if (!einzelArt || einzelArt.aktiv === false || Beitrag.istKombi(einzelArt)) {
            fehler.push({ person: i, feld: 'beitragsart_id', meldung: 'Bitte eine gültige Einzel-Beitragsart wählen.' });
          }
        }
        return {
          felder: felder, abteilungen: p.abteilungen || [], alter: alter, minderjaehrig: alter !== null && alter < 18,
          vertretung: p.vertretung || null, einzelArt: einzelArt, rolle: p.rolle || null
        };
      });

      // 2. Gesetzliche Vertretung (nur Minderjährige)
      personen.forEach(function (p, i) {
        var v = p.vertretung;
        if (!p.minderjaehrig) { p.vertretung = null; return; }   // Volljährige: keine gesetzliche Vertretung
        if (!v) { hinweise.push((p.felder.vorname || 'Person ' + (i + 1)) + ' ist minderjährig – gesetzliche Vertretung noch nicht erfasst.'); return; }
        if (v.art === 'antrag') {
          var j = Number(v.index);
          var ziel = personen[j];
          if (!ziel || j === i) fehler.push({ person: i, feld: 'vertretung', meldung: 'Gesetzliche Vertretung: Bitte eine andere Person aus diesem Antrag wählen.' });
          else if (ziel.minderjaehrig) fehler.push({ person: i, feld: 'vertretung', meldung: 'Gesetzliche Vertretung: Die gewählte Person ist selbst minderjährig.' });
          p.vertretung = { art: 'antrag', index: j };
        } else if (v.art === 'mitglied') {
          var vm = finde('Mitglied', 'mitglied_id', v.mitglied_id);
          if (!vm || vm.anonymisiert === true) fehler.push({ person: i, feld: 'vertretung', meldung: 'Gesetzliche Vertretung: Das Mitglied wurde nicht gefunden.' });
          p.vertretung = { art: 'mitglied', mitglied_id: vm ? vm.mitglied_id : null };
        } else if (v.art === 'frei') {
          var vn = String(v.name || '').trim().slice(0, 200);
          if (!vn) fehler.push({ person: i, feld: 'vertretung', meldung: 'Gesetzliche Vertretung: Name fehlt.' });
          p.vertretung = { art: 'frei', name: vn, kontakt: String(v.kontakt || '').trim().slice(0, 200) || null };
        } else {
          p.vertretung = null;
          hinweise.push((p.felder.vorname || 'Person ' + (i + 1)) + ' ist minderjährig – gesetzliche Vertretung noch nicht erfasst.');
        }
      });

      // 3. Zahlung
      var kontoBestehend = null, kontoNeuWerte = null, inhaberIndex = null;
      var kontenKlar = null;
      if (zahlung.art === 'konto') {
        kontoBestehend = finde('Beitragskonto', 'beitragskonto_id', zahlung.beitragskonto_id);
        if (!kontoBestehend) fehler.push({ bereich: 'zahlung', feld: 'beitragskonto_id', meldung: 'Das gewählte Konto wurde nicht gefunden.' });
        else if (kontoBestehend.aktiv === false) fehler.push({ bereich: 'zahlung', feld: 'beitragskonto_id', meldung: 'Das gewählte Konto ist stillgelegt.' });
      } else if (zahlung.art === 'neu') {
        var kp = pruefeKontoNeu(zahlung, function (i) { var ip = personen[i]; return ip ? [ip.felder.vorname, ip.felder.nachname].filter(Boolean).join(' ') : null; }, fehler);
        kontoNeuWerte = kp.werte; inhaberIndex = kp.inhaberIndex; kontenKlar = kp.kontenKlar;
      }

      // 4. Beitragsverhältnis prüfen
      var verhBestehend = null, verhNeuWerte = null, verhArt = null, verhMit = [];
      if (verhWahl.art === 'bestehend') {
        verhBestehend = finde('Beitragsverhaeltnis', 'verhaeltnis_id', verhWahl.verhaeltnis_id);
        if (!verhBestehend || (verhBestehend.gueltig_bis && verhBestehend.gueltig_bis < eintritt)) {
          fehler.push({ bereich: 'verhaeltnis', feld: 'verhaeltnis_id', meldung: 'Das Beitragsverhältnis wurde nicht gefunden oder ist bereits beendet.' });
        } else {
          verhArt = finde('Beitragsart', 'beitragsart_id', verhBestehend.beitragsart_id);
          if (kontoBestehend && verhBestehend.beitragskonto_id && verhBestehend.beitragskonto_id !== kontoBestehend.beitragskonto_id) {
            fehler.push({ bereich: 'verhaeltnis', feld: 'verhaeltnis_id', meldung: 'Das gewählte Beitragsverhältnis zahlt über Konto ' + verhBestehend.beitragskonto_id + ' – bitte dieses Konto als Zahler wählen.' });
          }
          personen.forEach(function (p, i) {
            var stdR = verhArt && Beitrag.istKombi(verhArt) ? (p.minderjaehrig ? 'kind' : 'erwachsener') : 'einzel';
            p.rolle = rollePruefen(p.rolle, verhArt, stdR, 'verhaeltnis', fehler, i);
          });
        }
      } else if (verhWahl.art === 'neu') {
        var np = pruefeVerhaeltnisNeu(verhWahl, eintritt, fehler);
        verhNeuWerte = np.werte; verhArt = np.art;
        personen.forEach(function (p, i) {
          var stdR = verhArt && Beitrag.istKombi(verhArt) ? (p.minderjaehrig ? 'kind' : 'erwachsener') : 'einzel';
          p.rolle = rollePruefen(p.rolle, verhArt, stdR, 'verhaeltnis', fehler, i);
        });
        (Array.isArray(verhWahl.mit) ? verhWahl.mit : []).forEach(function (eintrag) {
          var mid = typeof eintrag === 'object' && eintrag !== null ? Number(eintrag.mitglied_id) : Number(eintrag);
          var rMit = typeof eintrag === 'object' && eintrag !== null ? eintrag.rolle : null;
          var x = finde('Mitglied', 'mitglied_id', mid);
          if (!x || x.anonymisiert === true || Mitgliedschaft.status(x, zeitraeume(x.mitglied_id), h) !== 'aktiv') return;
          var stdR = verhArt && Beitrag.istKombi(verhArt) ? (alterAm(x.geburtsdatum, h) !== null && alterAm(x.geburtsdatum, h) < 18 ? 'kind' : 'erwachsener') : 'einzel';
          var geprR = rollePruefen(rMit, verhArt, stdR, 'verhaeltnis', fehler);
          verhMit.push({ mitglied: x, rolle: geprR });
        });
      }
      feldfehler(fehler);

      // 5. Schreiben – alles oder nichts
      var geschrieben = [];
      function rein(tab, obj) {
        var neu = DB.einfuegen(tab, obj, ktx);
        geschrieben.push({ tab: tab, id: neu[Schema.TABELLEN[tab].idSpalte] });
        return neu;
      }
      try {
        var aenderungen = [], protokoll = [];
        var nummern = personen.map(function () { return naechsteMitgliedsnummer(); });
        var konto = kontoBestehend;
        if (kontoNeuWerte) {
          konto = schreibeKontoNeu(ktx, { werte: kontoNeuWerte, kontenKlar: kontenKlar }, inhaberIndex !== null ? nummern[inhaberIndex] : nummern[0], h,
            'Neuaufnahme ' + h, protokoll, rein);
        }
        var neue = personen.map(function (p, i) {
          var f = kopie(p.felder);
          f.mitgliedsnummer = nummern[i];
          f.status = Mitgliedschaft.statusAktuell(f, [{ eintrittsdatum: eintritt, austrittsdatum: null }], h);
          if (leer(f.land)) f.land = 'DE';
          if (p.vertretung && p.vertretung.art === 'mitglied') f.vertreter_mitglied_id = p.vertretung.mitglied_id;
          if (p.vertretung && p.vertretung.art === 'frei') { f.vertreter_name = p.vertretung.name; f.vertreter_kontakt = p.vertretung.kontakt; }
          var m = rein('Mitglied', f);
          var z = rein('Mitgliedschaftszeitraum', { mitglied_id: m.mitglied_id, eintrittsdatum: eintritt, antrag_am: istDatum(eingabe.antrag_am) ? eingabe.antrag_am : null });
          aenderungen.push({ tab: 'Mitgliedschaftszeitraum', neu: z });
          protokoll.push({ aktion: 'angelegt', tabelle: 'Mitglied', datensatz_id: m.mitglied_id, kommentar: 'Nr. ' + m.mitgliedsnummer + (personen.length > 1 ? ' (Aufnahme mit ' + personen.length + ' Personen)' : '') });
          protokoll.push({ aktion: 'angelegt', tabelle: 'Mitgliedschaftszeitraum', datensatz_id: z.zeitraum_id, kommentar: 'Eintritt ' + z.eintrittsdatum });
          p.abteilungen.forEach(function (a) {
            var zug = rein('Abteilungszugehoerigkeit', { mitglied_id: m.mitglied_id, abteilung_id: Number(a.abteilung_id), status: a.status || 'aktiv', eintrittsdatum: eintritt });
            aenderungen.push({ tab: 'Abteilungszugehoerigkeit', neu: zug });
            protokoll.push({ aktion: 'angelegt', tabelle: 'Abteilungszugehoerigkeit', datensatz_id: zug.zugehoerigkeit_id });
          });
          return m;
        });
        // Nachträge, die die neuen IDs brauchen: Vertretung innerhalb des Antrags, Kontoinhaber aus dem Antrag
        neue = neue.map(function (m, i) {
          var v = personen[i].vertretung;
          if (!v || v.art !== 'antrag') return m;
          var r = DB.aktualisieren('Mitglied', m.mitglied_id, { vertreter_mitglied_id: neue[v.index].mitglied_id }, m.version, ktx);
          return r.neu;
        });
        neue.forEach(function (m) { aenderungen.push({ tab: 'Mitglied', neu: m }); });
        if (kontoNeuWerte && inhaberIndex !== null) {
          konto = DB.aktualisieren('Beitragskonto', konto.beitragskonto_id, { kontoinhaber_mitglied_id: neue[inhaberIndex].mitglied_id }, konto.version, ktx).neu;
        }
        if (kontoNeuWerte) {
          aenderungen.push({ tab: 'Beitragskonto', neu: konto });
          if (konto.zahlweg === 'Lastschrift') hinweise.push('Neues Mandat ' + konto.mandatsreferenz + ': Der erste Einzug läuft als Erstlastschrift (FRST).');
        }
        var kontoId = konto ? konto.beitragskonto_id : (verhBestehend ? verhBestehend.beitragskonto_id || null : null);
        if (!kontoId && hatFinanzSicht(ktx)) {
          hinweise.push('Noch kein Beitragskonto zugeordnet – bitte im Bereich Finanzen nachtragen.');
        }

        // Beitragsverhältnis(se) & Beitragszuordnungen schreiben
        var verhaeltnisIds = [];
        if (verhWahl.art === 'neu' || verhWahl.art === 'bestehend') {
          var verh = verhBestehend;
          if (verhNeuWerte) {
            verh = rein('Beitragsverhaeltnis', {
              beitragsart_id: verhNeuWerte.beitragsart_id, beitragskonto_id: kontoId,
              bezeichnung: verhNeuWerte.bezeichnung, sonderbetrag: verhNeuWerte.sonderbetrag, gueltig_von: verhNeuWerte.gueltig_von
            });
            aenderungen.push({ tab: 'Beitragsverhaeltnis', neu: verh });
            protokoll.push({ aktion: 'angelegt', tabelle: 'Beitragsverhaeltnis', datensatz_id: verh.verhaeltnis_id,
              kommentar: verh.bezeichnung || (verhArt ? verhArt.bezeichnung : '') });
          }
          verhaeltnisIds.push(verh.verhaeltnis_id);
          var personenImVerh = [];
          if (verhBestehend) {
            (daten().Beitragszuordnung || []).filter(function (x) {
              return x.verhaeltnis_id === verh.verhaeltnis_id && Beitrag.giltAm(x, h);
            }).forEach(function (x) {
              var xm = finde('Mitglied', 'mitglied_id', x.mitglied_id);
              if (xm && xm.anonymisiert !== true && Mitgliedschaft.status(xm, zeitraeume(xm.mitglied_id), h) === 'aktiv') {
                personenImVerh.push({ mitglied: xm, rolle: x.rolle });
              }
            });
          }
          neue.forEach(function (m, i) {
            var rRolle = personen[i].rolle;
            var nz = rein('Beitragszuordnung', { verhaeltnis_id: verh.verhaeltnis_id, mitglied_id: m.mitglied_id, rolle: rRolle, gueltig_von: eintritt });
            aenderungen.push({ tab: 'Beitragszuordnung', neu: nz });
            protokoll.push({ aktion: 'angelegt', tabelle: 'Beitragszuordnung', datensatz_id: nz.zuordnung_id, kommentar: name(m) + ' (' + rRolle + ')' });
            personenImVerh.push({ mitglied: m, rolle: rRolle });
          });
          var vortag = Mitgliedschaft.plusTage(eintritt, -1);
          verhMit.forEach(function (x) {
            beendeOffeneBeitraege(ktx, x.mitglied.mitglied_id, vortag, 'Beitragsverhältnis bei Neuaufnahme gebildet', aenderungen, protokoll, verh.verhaeltnis_id);
            var nzx = rein('Beitragszuordnung', { verhaeltnis_id: verh.verhaeltnis_id, mitglied_id: x.mitglied.mitglied_id, rolle: x.rolle, gueltig_von: eintritt });
            aenderungen.push({ tab: 'Beitragszuordnung', neu: nzx });
            protokoll.push({ aktion: 'angelegt', tabelle: 'Beitragszuordnung', datensatz_id: nzx.zuordnung_id, kommentar: name(x.mitglied) + ' (' + x.rolle + ')' });
            personenImVerh.push({ mitglied: x.mitglied, rolle: x.rolle });
          });
          regelHinweiseVerhaeltnis(verh, verhArt, personenImVerh, h, hinweise);
        } else if (verhWahl.art === 'einzel') {
          neue.forEach(function (m, i) {
            var ea = personen[i].einzelArt;
            if (!ea) {
              if (hatFinanzSicht(ktx)) hinweise.push(name(m) + ': noch kein Beitragsverhältnis – bitte im Bereich Finanzen ergänzen (sonst Klärliste).');
              return;
            }
            var nv = rein('Beitragsverhaeltnis', { beitragsart_id: ea.beitragsart_id, beitragskonto_id: kontoId, gueltig_von: eintritt });
            var nz = rein('Beitragszuordnung', { verhaeltnis_id: nv.verhaeltnis_id, mitglied_id: m.mitglied_id, rolle: 'einzel', gueltig_von: eintritt });
            verhaeltnisIds.push(nv.verhaeltnis_id);
            aenderungen.push({ tab: 'Beitragsverhaeltnis', neu: nv }, { tab: 'Beitragszuordnung', neu: nz });
            protokoll.push(
              { aktion: 'angelegt', tabelle: 'Beitragsverhaeltnis', datensatz_id: nv.verhaeltnis_id, kommentar: ea.bezeichnung },
              { aktion: 'angelegt', tabelle: 'Beitragszuordnung', datensatz_id: nz.zuordnung_id, kommentar: name(m) + ' (einzel)' }
            );
          });
        }

        return antwort(ktx, aenderungen, protokoll, {
          mitglieder: neue.map(function (m) { return { mitglied_id: m.mitglied_id, mitgliedsnummer: m.mitgliedsnummer, name: name(m) }; }),
          konto_id: kontoId,
          verhaeltnis_id: verhaeltnisIds.length ? verhaeltnisIds[0] : null,
          verhaeltnis_ids: verhaeltnisIds,
          hinweise: hinweise
        });
      } catch (e) {
        for (var i = geschrieben.length - 1; i >= 0; i--) {
          try { DB.entfernen(geschrieben[i].tab, [geschrieben[i].id]); } catch (e2) { console.error('Aufnahme: Zurückrollen ' + geschrieben[i].tab + ' fehlgeschlagen: ' + (e2 && e2.message)); }
        }
        throw e;
      }
    });
  }

  /** Wiedereintritt: neuer Zeitraum für eine bestehende Person (gleiche Nummer). */
  function wiedereintritt(ktx, id, eingabe) {
    eingabe = eingabe || {};
    return DB.mitSperre(function () {
      Snapshot.pruefeMitglied(ktx, id);
      var m = mitglied(id);
      if (!istDatum(eingabe.eintrittsdatum)) feldfehler([{ feld: 'eintrittsdatum', meldung: 'Eintrittsdatum: Angabe fehlt.' }]);
      if (m.sterbedatum) throw Fehler.fachlich('Für eine verstorbene Person ist kein Wiedereintritt möglich.');
      var zr = zeitraeume(id);
      if (Mitgliedschaft.laufenderZeitraum(zr, eingabe.eintrittsdatum) || Mitgliedschaft.laufenderZeitraum(zr, heute())) {
        throw Fehler.fachlich('Die Person ist noch Mitglied – ein Wiedereintritt ist erst nach dem Austritt möglich.');
      }
      var ende = zr.length ? Mitgliedschaft.endeVon(zr[zr.length - 1]) : null;
      if (ende && eingabe.eintrittsdatum <= ende) feldfehler([{ feld: 'eintrittsdatum', meldung: 'Der Eintritt muss nach dem letzten Austritt (' + ende + ') liegen.' }]);
      (eingabe.abteilungen || []).forEach(function (a) {
        pruefeAbteilung(ktx, a.abteilung_id);
        // Vorab prüfen, damit kein Zeitraum ohne Abteilungen geschrieben wird (Abbruch nach dem ersten Schreiben)
        MitgliederAbteilung.zugehoerigkeitPruefen(Number(id), Number(a.abteilung_id), eingabe.eintrittsdatum);
      });
      var z = DB.einfuegen('Mitgliedschaftszeitraum', { mitglied_id: Number(id), eintrittsdatum: eingabe.eintrittsdatum, bemerkung: 'Wiedereintritt' }, ktx);
      var aenderungen = [{ tab: 'Mitgliedschaftszeitraum', neu: z }];
      var protokoll = [{ aktion: 'angelegt', tabelle: 'Mitgliedschaftszeitraum', datensatz_id: z.zeitraum_id, kommentar: 'Wiedereintritt ' + z.eintrittsdatum }];
      (eingabe.abteilungen || []).forEach(function (a) {
        MitgliederAbteilung.zugehoerigkeitAnlegenOderReaktivieren(ktx, Number(id), Number(a.abteilung_id), a.status || 'aktiv', eingabe.eintrittsdatum, aenderungen, protokoll);
      });
      statusNachziehen(ktx, m, [z], aenderungen, protokoll);
      return antwort(ktx, aenderungen, protokoll);
    });
  }

  // ================================================================== Austritt / Sterbefall

  function austrittVorbereiten(ktx, id, datum) {
    Snapshot.pruefeMitglied(ktx, id);
    var d = istDatum(datum) ? datum : String(heute()).slice(0, 4) + '-12-31';
    var w = Beitrag.waisenBeiAustritt(Number(id), daten(), d);
    var laufend = Mitgliedschaft.laufenderZeitraum(zeitraeume(id), heute());
    return { waisen: w, laufend: laufend ? { zeitraum_id: laufend.zeitraum_id, eintrittsdatum: laufend.eintrittsdatum } : null, vorschlag_wirksam: d };
  }

  /**
   * Beendet laufende Zugehörigkeiten, Funktionen und offene Beitragszuordnungen (bei Einzelverhältnis auch das
   * Beitragsverhältnis) einer Person zum Datum (nie löschen, nur abschließen).
   * Begann ein Zeitraum erst NACH dem (rückwirkenden) Datum, endet er an seinem Beginn (Prüfregel datum_reihenfolge).
   */
  function beendeLaufendes(ktx, id, datum, grund, aenderungen, protokoll) {
    (daten().Abteilungszugehoerigkeit || []).filter(function (a) {
      return a.mitglied_id === Number(id) && (!a.austrittsdatum || a.austrittsdatum > datum);
    }).forEach(function (a) {
      var ende = a.eintrittsdatum && a.eintrittsdatum > datum ? a.eintrittsdatum : datum;
      var r = DB.aktualisieren('Abteilungszugehoerigkeit', a.zugehoerigkeit_id, { austrittsdatum: ende }, a.version || 0, ktx);
      aenderungen.push({ tab: 'Abteilungszugehoerigkeit', neu: r.neu });
      protokoll.push({ aktion: 'beendet', tabelle: 'Abteilungszugehoerigkeit', datensatz_id: a.zugehoerigkeit_id, kommentar: grund });
    });
    (daten().Funktion || []).filter(function (f) {
      return f.mitglied_id === Number(id) && (!f.bis || f.bis > datum);
    }).forEach(function (f) {
      var ende = f.von && f.von > datum ? f.von : datum;
      var r = DB.aktualisieren('Funktion', f.funktion_id, { bis: ende, beendigungsgrund: f.beendigungsgrund || grund }, f.version || 0, ktx);
      aenderungen.push({ tab: 'Funktion', neu: r.neu });
      protokoll.push({ aktion: 'beendet', tabelle: 'Funktion', datensatz_id: f.funktion_id, kommentar: grund });
    });
    beendeOffeneBeitraege(ktx, id, datum, grund, aenderungen, protokoll);
  }

  /** Austritt einer Person ohne Konto-Guard (intern; auch für „alle treten aus“). */
  function austrittEinzeln(ktx, id, e, aenderungen, protokoll) {
    var m = mitglied(id);
    var laufend = Mitgliedschaft.laufenderZeitraum(zeitraeume(id), heute());
    if (!laufend) throw Fehler.fachlich(name(m) + ' hat keine laufende Mitgliedschaft.');
    var r = DB.aktualisieren('Mitgliedschaftszeitraum', laufend.zeitraum_id, {
      kuendigung_eingang: e.kuendigung_eingang || null,
      austritt_wirksam: e.austritt_wirksam,
      austrittsdatum: e.austritt_wirksam,
      austrittsgrund: e.austrittsgrund || null
    }, laufend.version || 0, ktx);
    aenderungen.push({ tab: 'Mitgliedschaftszeitraum', neu: r.neu });
    protokoll.push({ aktion: 'beendet', tabelle: 'Mitgliedschaftszeitraum', datensatz_id: laufend.zeitraum_id,
      kommentar: 'Austritt zum ' + e.austritt_wirksam + (e.austrittsgrund ? ' (' + e.austrittsgrund + ')' : '') });
    beendeLaufendes(ktx, id, e.austritt_wirksam, 'Vereinsaustritt', aenderungen, protokoll);
    statusNachziehen(ktx, m, [r.neu], aenderungen, protokoll);
  }

  /**
   * Austritt erfassen. eingabe: { kuendigung_eingang, austritt_wirksam, austrittsgrund,
   *   option: { code: 'uebernahme'|'konto_bleibt'|'zahlweg_offen'|'alle_austreten', konto_id, mitglied_id } }
   */
  function austritt(ktx, id, eingabe) {
    eingabe = eingabe || {};
    return DB.mitSperre(function () {
      Snapshot.pruefeMitglied(ktx, id);
      var f = [];
      if (!istDatum(eingabe.austritt_wirksam)) f.push({ feld: 'austritt_wirksam', meldung: 'Wirksam zum: Angabe fehlt.' });
      if (!leer(eingabe.kuendigung_eingang) && !istDatum(eingabe.kuendigung_eingang)) f.push({ feld: 'kuendigung_eingang', meldung: 'Eingang: ungültiges Datum.' });
      if (istDatum(eingabe.kuendigung_eingang) && istDatum(eingabe.austritt_wirksam) && eingabe.austritt_wirksam < eingabe.kuendigung_eingang) {
        f.push({ feld: 'austritt_wirksam', meldung: 'Der Austritt kann nicht vor dem Eingang der Kündigung liegen.' });
      }
      if (!leer(eingabe.austrittsgrund) && (Schema.LISTEN.austrittsgrund || []).indexOf(eingabe.austrittsgrund) < 0) f.push({ feld: 'austrittsgrund', meldung: 'Grund: kein zulässiger Wert.' });
      feldfehler(f);
      var laufend = Mitgliedschaft.laufenderZeitraum(zeitraeume(id), heute());
      if (laufend && eingabe.austritt_wirksam < laufend.eintrittsdatum) feldfehler([{ feld: 'austritt_wirksam', meldung: 'Der Austritt liegt vor dem Eintritt (' + laufend.eintrittsdatum + ').' }]);

      var w = Beitrag.waisenBeiAustritt(Number(id), daten(), eingabe.austritt_wirksam);
      var opt = eingabe.option || null;
      if (w.betroffen && (!opt || !opt.code)) {
        throw Fehler.fachlich('Über das Konto dieser Person zahlen noch ' + w.betroffen + ' weitere Mitglieder. Bitte festlegen, wie es weitergeht.',
          [{ feld: 'option', meldung: 'Bitte eine Möglichkeit wählen.' }]);
      }
      var aenderungen = [], protokoll = [], hinweise = [];
      austrittEinzeln(ktx, id, eingabe, aenderungen, protokoll);

      if (w.betroffen) {
        var abhaengige = [];
        w.konten.forEach(function (k) { k.abhaengige.forEach(function (a) { abhaengige.push({ konto: k, a: a }); }); });
        var text = 'Kontoinhaber ' + name(mitglied(id)) + ' tritt zum ' + eingabe.austritt_wirksam + ' aus';
        if (opt.code === 'alle_austreten') {
          abhaengige.forEach(function (x) {
            Snapshot.pruefeMitglied(ktx, x.a.mitglied_id);
            austrittEinzeln(ktx, x.a.mitglied_id, eingabe, aenderungen, protokoll);
          });
          hinweise.push(abhaengige.length + ' weitere Person(en) treten mit aus.');
        } else if (opt.code === 'zahlweg_offen') {
          // Beitragsverhaeltnis.beitragskonto_id = null setzen (→ Klärliste „waise“, fällt aus SEPA-Lauf)
          // und zusätzlich Merker als interne Notiz mit Leserkreis Finanzen (nicht in Mitglied.bemerkung; Prüfbefund M6).
          var geloesteV = {};
          abhaengige.forEach(function (x) {
            var vid = x.a.verhaeltnis_id;
            if (vid && !geloesteV[vid]) {
              var v = finde('Beitragsverhaeltnis', 'verhaeltnis_id', vid);
              if (v && v.beitragskonto_id !== null) {
                var rv = DB.aktualisieren('Beitragsverhaeltnis', vid, { beitragskonto_id: null }, v.version || 0, ktx);
                aenderungen.push({ tab: 'Beitragsverhaeltnis', neu: rv.neu });
                Protokoll.ausDiff('Beitragsverhaeltnis', vid, rv.diff).forEach(function (p) { p.kommentar = 'Zahlweg offen: ' + text; protokoll.push(p); });
              }
              geloesteV[vid] = true;
            }
            var m = finde('Mitglied', 'mitglied_id', x.a.mitglied_id);
            if (!m) return;
            var n = DB.einfuegen('Notiz', {
              mitglied_id: m.mitglied_id, beitragskonto_id: x.konto.konto_id, art: 'Notiz', text: 'Zahlweg offen: ' + text + '.',
              sichtbar_fuer: 'Finanzen', erstellt_von: ktx.email
            }, ktx);
            aenderungen.push({ tab: 'Notiz', neu: n });
            protokoll.push({ aktion: 'angelegt', tabelle: 'Notiz', datensatz_id: n.notiz_id, kommentar: 'Zahlweg offen · Mitglied ' + m.mitglied_id });
          });
          hinweise.push('Die Abhängigen stehen in der Klärliste des Finanzbereichs und fallen aus dem nächsten SEPA-Lauf.');
        } else if (opt.code === 'uebernahme') {
          var neuerInhaber = finde('Mitglied', 'mitglied_id', opt.mitglied_id);
          var konto = finde('Beitragskonto', 'beitragskonto_id', opt.konto_id);
          if (!neuerInhaber || !konto) feldfehler([{ feld: 'option', meldung: 'Übernahme: Person oder Konto unbekannt.' }]);
          var merker = 'Übernahme durch ' + name(neuerInhaber) + ' vorgesehen (' + text + ') – neues Mandat nötig, Erstlastschrift beim nächsten Lauf.';
          if (Rechte.sichtbareSpalten(ktx, 'Beitragskonto').indexOf('bemerkung') >= 0) {
            var rk = DB.aktualisieren('Beitragskonto', konto.beitragskonto_id, { bemerkung: bemerkungAnhaengen(konto.bemerkung, merker) }, konto.version || 0, ktx);
            aenderungen.push({ tab: 'Beitragskonto', neu: rk.neu });
          }
          protokoll.push({ aktion: 'geändert', tabelle: 'Beitragskonto', datensatz_id: konto.beitragskonto_id, kommentar: merker });
          hinweise.push('Bitte im Bereich Finanzen Kontoinhaber, IBAN und Mandat für ' + name(neuerInhaber) + ' erfassen.');
        } else {
          protokoll.push({ aktion: 'geändert', tabelle: 'Beitragskonto', datensatz_id: w.konten.map(function (k) { return k.konto_id; }).join(','),
            kommentar: 'Konto bleibt, Inhaber zahlt weiter (' + text + ')' });
        }
      }
      return antwort(ktx, aenderungen, protokoll, { hinweise: hinweise });
    });
  }

  /** Sterbefall: Sterbedatum, Zeitraum/Zugehörigkeiten/Funktionen enden, Status „verstorben“. */
  function sterbefall(ktx, id, version, sterbedatum) {
    return DB.mitSperre(function () {
      Snapshot.pruefeMitglied(ktx, id);
      if (!istDatum(sterbedatum)) feldfehler([{ feld: 'sterbedatum', meldung: 'Sterbedatum: Angabe fehlt.' }]);
      if (sterbedatum > heute()) feldfehler([{ feld: 'sterbedatum', meldung: 'Sterbedatum liegt in der Zukunft.' }]);
      var aenderungen = [], protokoll = [];
      var r = DB.aktualisieren('Mitglied', id, { sterbedatum: sterbedatum }, version, ktx);
      aenderungen.push({ tab: 'Mitglied', neu: r.neu });
      protokoll = protokoll.concat(Protokoll.ausDiff('Mitglied', id, r.diff));
      var laufend = Mitgliedschaft.laufenderZeitraum(zeitraeume(id), sterbedatum) ||
        zeitraeume(id).filter(function (z) { var e = Mitgliedschaft.endeVon(z); return !e || e > sterbedatum; }).pop();
      var zusatz = null;
      if (laufend) {
        var rz = DB.aktualisieren('Mitgliedschaftszeitraum', laufend.zeitraum_id, {
          austrittsdatum: sterbedatum, austritt_wirksam: sterbedatum, austrittsgrund: 'verstorben'
        }, laufend.version || 0, ktx);
        aenderungen.push({ tab: 'Mitgliedschaftszeitraum', neu: rz.neu });
        protokoll.push({ aktion: 'beendet', tabelle: 'Mitgliedschaftszeitraum', datensatz_id: laufend.zeitraum_id, kommentar: 'verstorben' });
        zusatz = [rz.neu];
      }
      beendeLaufendes(ktx, id, sterbedatum, 'verstorben', aenderungen, protokoll);
      statusNachziehen(ktx, r.neu, zusatz, aenderungen, protokoll);
      var hinweise = ['Bitte die Kasse informieren: offene Sollstellungen prüfen und ggf. stornieren.'];
      var w = Beitrag.waisenBeiAustritt(Number(id), daten(), sterbedatum);
      if (w.betroffen) hinweise.push('Über das Konto der verstorbenen Person zahlen noch ' + w.betroffen + ' weitere Mitglieder – Konto im Bereich Finanzen klären.');
      return antwort(ktx, aenderungen, protokoll, { hinweise: hinweise });
    });
  }

  // ================================================================== Export-Protokoll

  function exportProtokollieren(ktx, art, anzahl) {
    if (EXPORTARTEN.indexOf(String(art)) < 0) throw Fehler.fachlich('Unbekannte Liste.');
    Protokoll.exportVermerken(ktx, 'Mitglied', art, anzahl);
    return { ok: true };
  }

  return {
    EXPORTARTEN: EXPORTARTEN,
    speichern: speichern, adresseUngueltig: adresseUngueltig, dubletten: dubletten, anlegen: anlegen, aufnehmen: aufnehmen,
    wiedereintritt: wiedereintritt, austrittVorbereiten: austrittVorbereiten, austritt: austritt, sterbefall: sterbefall,
    zugehoerigkeitSpeichern: function (ktx, zugId, version, werte) { return MitgliederAbteilung.zugehoerigkeitSpeichern(ktx, zugId, version, werte); },
    zugehoerigkeitBeenden: function (ktx, zugId, version, datum) { return MitgliederAbteilung.zugehoerigkeitBeenden(ktx, zugId, version, datum); },
    sucheExakt: function (ktx, kriterien) { return MitgliederAbteilung.sucheExakt(ktx, kriterien); },
    zuordnen: function (ktx, token, abteilungId, status) { return MitgliederAbteilung.zuordnen(ktx, token, abteilungId, status); },
    funktionEintragen: function (ktx, werte) { return MitgliederAbteilung.funktionEintragen(ktx, werte); },
    funktionBeenden: function (ktx, funktionId, version, werte) { return MitgliederAbteilung.funktionBeenden(ktx, funktionId, version, werte); },
    funktionAendern: function (ktx, funktionId, version, werte) { return MitgliederAbteilung.funktionAendern(ktx, funktionId, version, werte); },
    _kern: {
      daten: daten, leer: leer, name: name, falte: falte, istDatum: istDatum, finde: finde, mitglied: mitglied,
      zeitraeume: zeitraeume, typisiere: typisiere, feldfehler: feldfehler, pruefeSchema: pruefeSchema,
      pruefeAbteilung: pruefeAbteilung, antwort: antwort
    },
    exportProtokollieren: exportProtokollieren
  };
})();
