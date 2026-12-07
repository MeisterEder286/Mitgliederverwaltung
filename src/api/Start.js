/**
 * API Start – Snapshot nachladen und Cache warmhalten.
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
 * Gebündelte Zusatzdaten für die Startseite in EINEM Aufruf (statt bis zu 6 paralleler google.script.run-Aufrufe).
 * Jeder Teilbereich prüft serverseitig dieselben Rechte wie der zugehörige Einzel-Endpunkt und ist einzeln gegen
 * Fehler isoliert, sodass ein Teilfehler die übrigen Kacheln nicht blockiert.
 */
function apiStartZusatz(mitFinanzen) {
  return Api.ausfuehren('apiStartZusatz', 'start', function (ktx) {
    var aus = {};
    function teil(name, fn) {
      try { aus[name] = fn(); } catch (e) { aus[name] = { __fehler: true }; }
    }
    if (mitFinanzen && (ktx.sicht || []).indexOf('finanz') >= 0) {
      teil('finanzen', function () { return Snapshot.fuerClient(ktx, ['finanzen']); });
    }
    if (Rechte.darf(ktx, 'anschreiben_erstellen')) {
      teil('postausgang', function () { return Mail.vorschlaegeAnzahl(ktx); });
    }
    if (Rechte.darf(ktx, 'mitglied_anlegen') && Rechte.darf(ktx, 'konto_bearbeiten')) {
      teil('antraege', function () { return BeitrittModul.eingangAnzahl(ktx); });
    }
    if (Rechte.darf(ktx, 'stammdaten_bearbeiten')) {
      teil('qualitaet', function () { return Verwaltung.pruefungZusammenfassung(); });
    }
    if (Rechte.darf(ktx, 'datenschutz_bearbeiten')) {
      teil('dsgvo', function () { return Datenschutz.uebersicht(ktx); });
    }
    if (Rechte.darf(ktx, 'konfig_aendern')) {
      teil('hinweise', function () { return Verwaltung.hinweise(ktx); });
    }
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
