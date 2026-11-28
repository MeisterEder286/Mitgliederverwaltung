/**
 * API Start – Snapshot nachladen, Zusatzzahlen der Startseite, Cache warmhalten.
 *
 * Zweck:      apiSnapshot liefert den rollenbeschnittenen Datenbestand erneut (z. B. nach einem Versionskonflikt
 *             oder „Neu laden“ im Browser). apiStart (Startdaten inkl. Snapshot) steht in src/Einstieg.js.
 * Datenquelle: Snapshot (Cache, sonst Tabelle).
 * Wer darf was: jeder aktive Benutzer (Aktion 'start'); was er sieht, schneidet Snapshot.fuer nach Rolle.
 * Besonderheiten: snapshotWarmhalten ist eine Trigger-Funktion (nur Funktionskonto) und tut nur etwas,
 *             wenn _Konfig.cache_warmhalten = ja. Eingerichtet wird der Trigger über triggerEinrichten().
 */

/** Rollenbeschnittener Snapshot neu vom Server. */
function apiSnapshot(bereiche) {
  return Api.ausfuehren('apiSnapshot', 'start', function (ktx) {
    return Snapshot.fuerClient(ktx, Array.isArray(bereiche) ? bereiche.map(String) : ['kern']);
  });
}

/**
 * Zusatzzahlen der Startseite in EINEM Aufruf (statt fünf): Postausgang, Online-Anträge, Datenqualität, DSGVO-Fristen,
 * Einrichtungshinweise. Jeder Teil nur mit demselben Recht wie sein Einzelaufruf (apiMailVorschlaegeAnzahl,
 * apiBeitrittEingangAnzahl, apiVerwaltungPruefregelnZusammenfassung, apiDatenschutzUebersicht, apiVerwaltungHinweise);
 * ohne Recht fehlt der Schlüssel. Scheitert ein Teil, fehlt nur er (Fehler-Nr. im Server-Log) – die übrigen kommen.
 * Grund (Live-Messung 11/2026): jeder Einzelaufruf kostete ~1,5 s Ausführungshülle und lud den Snapshot erneut.
 */
function apiStartZusatz() {
  return Api.ausfuehren('apiStartZusatz', 'start', function (ktx) {
    var teile = [
      // Hinweise vor DSGVO: beide lesen Betroffenenanfrage, so reicht der Vorrat aus der ersten Lesung.
      ['hinweise', ['konfig_aendern'], function () { return Verwaltung.hinweise(ktx); }],
      ['dsgvo', ['datenschutz_bearbeiten'], function () { return Datenschutz.uebersicht(ktx); }],
      ['qualitaet', ['stammdaten_bearbeiten'], function () { return Verwaltung.pruefungZusammenfassung(); }],
      ['post', ['anschreiben_erstellen'], function () { return Mail.vorschlaegeAnzahl(ktx); }],
      ['eingang', ['mitglied_anlegen', 'konto_bearbeiten'], function () { return BeitrittModul.eingangAnzahl(ktx); }]
    ];
    var aus = {};
    teile.forEach(function (t) {
      if (!t[1].every(function (a) { return Rechte.darf(ktx, a); })) return;
      try {
        aus[t[0]] = t[2]();
      } catch (e) {
        var nr = Math.random().toString(36).slice(2, 8).toUpperCase();
        console.error('Fehler-Nr. ' + nr + ' in apiStartZusatz/' + t[0] + ': ' + (e && (e.meldung || e.message)) + '\n' + (e && e.stack));
      }
    });
    return aus;
  });
}

/** Zeit-Trigger (stündlich): Konfig auffrischen, Snapshot-Basis neu bauen, wenn sie fehlt oder altert. */
function snapshotWarmhalten() {
  try {
    Zugriff.nurFunktionskonto();
    Snapshot.warmhalten();
  } catch (err) {
    console.error('snapshotWarmhalten fehlgeschlagen', err);
  }
}
