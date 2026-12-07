/**
 * Einheitlicher Rahmen für jede vom Browser aufrufbare Server-Funktion.
 *
 * Zweck:      Jede öffentliche Funktion (google.script.run) läuft durch Api.ausfuehren. Dort passiert
 *             immer dasselbe: Zeitmessung starten, Rolle prüfen (Sicherheitsregel A2), Fachfunktion
 *             ausführen, Fehler in eine generische Antwort übersetzen (A9), Messung beenden.
 * Datenquelle: keine eigene; nutzt Zugriff (Tab Benutzer), Messung, DB-Zähler.
 * Wer darf was: entscheidet Zugriff.pruefe(aktion) anhand der Rechtematrix (lib/rechte.js).
 * Besonderheiten:
 *   - Antwortformat: { ok: true, daten, messung } oder { ok: false, fehler: { art, meldung, nr, felder?, detail? }, messung }.
 *     detail (Meldung + Code-Stellen) nur bei internen Fehlern und nur für Rollen mit messung_lesen.
 *   - Interne Fehler bekommen eine kurze Fehler-Nr.; Details (Stacktrace) stehen nur im Server-Log
 *     (console.error → Ausführungsprotokoll), nie in der Antwort.
 *   - Messwerk: Prüfkette, Handler und Ansicht (JSON) sind Abschnitte der Messung. Hat der Aufruf den Bericht angefordert
 *     (apiMessen, doGet?messen=1) und die Rolle messung_lesen, hängt _mess an der Antwort (docs/LEISTUNG.md).
 *   - Die Antwort wird JSON-sauber gemacht (google.script.run verträgt keine Date-Objekte und kein undefined
 *     in Arrays).
 */
var Api = (function () {
  var INTERN = 'Es ist ein Fehler aufgetreten. Bitte erneut versuchen oder die Verwaltung informieren (Fehler-Nr. ';

  function fehlerNr() {
    return Math.random().toString(36).slice(2, 8).toUpperCase();
  }

  /** Macht beliebige Daten für google.script.run übertragbar. */
  function sauber(x) {
    return x === undefined ? null : JSON.parse(JSON.stringify(x));
  }

  /**
   * Interner Fehler zusätzlich ins _Protokoll (aktion „fehler“): Fehler-Nr., Meldung und die ersten Code-Stellen.
   * Grund: Das Apps-Script-Ausführungsprotokoll zeigt bei Web-App-Aufrufen oft keine Details – so lässt sich eine
   * gemeldete Fehler-Nr. in der Tabelle nachschlagen. Darf selbst nie scheitern.
   */
  /** Meldung und die ersten Code-Stellen eines internen Fehlers als eine Zeile. */
  function fehlerText(e) {
    var stellen = String((e && e.stack) || '').split('\n')
      .filter(function (z) { return /^\s*at /.test(z); }).slice(0, 4)
      .map(function (z) { return z.trim().replace(/^at /, ''); }).join(' < ');
    return String((e && e.message) || e) + (stellen ? ' | ' + stellen : '');
  }

  function fehlerProtokollieren(ktx, name, nr, e) {
    try {
      if (typeof Protokoll === 'undefined' || !Protokoll.schreibe) return;
      Protokoll.schreibe(ktx || { email: '' }, [{ aktion: 'fehler', tabelle: name, datensatz_id: nr, kommentar: fehlerText(e) }]);
    } catch (e2) { /* Protokollieren darf die Fehlerantwort nicht verhindern */ }
  }

  /**
   * Technische Details nur für Rollen mit messung_lesen (Administration, wie der Messbericht _mess) – alle anderen
   * bekommen nur die generische Meldung (A9).
   */
  function darfDetails(ktx) {
    try { return !!(ktx && typeof Rechte !== 'undefined' && Rechte.darf(ktx, 'messung_lesen')); } catch (e) { return false; }
  }

  function ausfuehren(name, aktion, fn, optionen) {
    var h = null, ktx = null, antwort, ok = false, diagnose = false;
    var ohneKopie = !!(optionen && optionen.ohneKopie);
    try { diagnose = Messung.diagnoseUebernehmen ? Messung.diagnoseUebernehmen() : false; } catch (e) { diagnose = false; }
    try { h = Messung.start(name); } catch (e) { h = null; }
    var abschnitt = (Messung.abschnitt || function (n, f) { return f(); });
    try {
      if (typeof DB !== 'undefined' && DB.zaehlerZuruecksetzen) DB.zaehlerZuruecksetzen();
      if (typeof DB !== 'undefined' && DB.vorratLeeren) DB.vorratLeeren();
      // benutzer, konfig und Snapshot-Kopf in EINEM CacheService.getAll() vorladen (spart 2 sequenzielle Cache-RPCs)
      if (typeof Cache !== 'undefined' && Cache.vorladen) Cache.vorladen(['benutzer:v1', 'konfig:v1', 'snapshot:basis:kopf']);
      ktx = abschnitt('pruefkette', function () { return Zugriff.pruefe(aktion); });
      var roh = abschnitt('handler', function () { return fn(ktx); });
      antwort = { ok: true, daten: ohneKopie ? roh : abschnitt('ansicht', function () { return sauber(roh); }) };
      ok = true;
    } catch (e) {
      var art = Fehler.artVon(e);
      if (art) {
        antwort = { ok: false, fehler: { art: art, meldung: e.meldung } };
        // Rollenprüfung bestanden (ktx gesetzt), aber im Zeilenschnitt abgewiesen (z. B. fremde Abteilung): ebenfalls
        // protokollieren (A10, Befund F-1305). Abweisungen der Rollenprüfung schreibt Zugriff.pruefe selbst (ktx dort null).
        if (art === 'zugriff' && ktx) {
          try {
            Protokoll.schreibe(ktx, [{ aktion: 'abgewiesen', tabelle: 'Benutzer', datensatz_id: '-',
              kommentar: aktion + ' – ' + name + ' (außerhalb des eigenen Bereichs)' }]);
          } catch (e4) { /* Protokollfehler darf die Abweisung nicht verhindern */ }
        }
        // Bei Versionskonflikt KEINEN Datensatz mitschicken: er wäre nicht nach Rolle geschnitten (bei Beitragskonto
        // stünde die IBAN im Klartext darin – Befund H2). Der Browser lädt den Snapshot ohnehin neu (App.ladeNeu).
        if (e.felder) antwort.fehler.felder = sauber(e.felder);
      } else {
        var nr = fehlerNr();
        console.error('Fehler-Nr. ' + nr + ' in ' + name + ': ' + (e && e.message) + '\n' + (e && e.stack));
        antwort = { ok: false, fehler: { art: 'intern', meldung: INTERN + nr + ').', nr: nr } };
        if (darfDetails(ktx)) antwort.fehler.detail = fehlerText(e).slice(0, 1000);
        fehlerProtokollieren(ktx, name, nr, e);
      }
    } finally {
      var messung = null;
      try {
        var cache = (typeof Snapshot !== 'undefined' && Snapshot.letzterCache) ? Snapshot.letzterCache() : null;
        messung = Messung.ende(h, { ok: ok, rollen: ktx ? ktx.rollen : null, cache: cache });
      } catch (e2) { messung = null; }
      if (antwort) antwort.messung = messung;
      // Protokolleinträge warten → der Browser stößt apiNachlauf an (Übertragung ins Blatt, ohne dass jemand wartet)
      try { if (antwort && typeof Protokoll !== 'undefined' && Protokoll.wartet && Protokoll.wartet()) antwort.nachlauf = true; } catch (e3) { /* egal */ }
      // Messwerk-Bericht nur auf ausdrückliche Anforderung UND nur für Rollen mit messung_lesen (Admin-Bereich).
      // Abgewiesene oder nicht identifizierte Aufrufer (ktx null) bekommen ihn nie.
      try {
        if (antwort && diagnose && ktx && Rechte.darf(ktx, 'messung_lesen') && Messung.bericht) antwort._mess = Messung.bericht();
      } catch (e3) { /* Messen darf nichts stören */ }
    }
    return antwort;
  }

  return { ausfuehren: ausfuehren };
})();

/**
 * Zentrale Eingabe-Bereinigung für API-Endpunkte (src/api/*.js).
 * Verhindert doppelte Validierungslogik und implizite Abhängigkeiten zwischen einzelnen API-Dateien.
 */
var ApiEingabe = (function () {
  function positiveGanzzahl(v) {
    var n = Number(v);
    return n > 0 && Math.floor(n) === n && isFinite(n) ? n : 0;
  }

  /** ID-Liste säubern: nur positive Ganzzahlen, ohne Duplikate; optionales Limit mit fachlichem Fehler. */
  function ids(liste, max) {
    if (liste === null || liste === undefined) return [];
    var roh = Array.isArray(liste) ? liste : [liste];
    if (max && roh.length > max) {
      throw Fehler.fachlich('Höchstens ' + max + ' Einträge je Aufruf. Bitte die Auswahl aufteilen.');
    }
    var gesehen = {}, aus = [];
    roh.forEach(function (x) {
      var n = positiveGanzzahl(x);
      if (n > 0 && !gesehen[n]) { gesehen[n] = true; aus.push(n); }
    });
    return aus;
  }

  /** Empfänger-Auswahl für Korrespondenz/Mail säubern (nur positive Ganzzahlen, ohne Duplikate). */
  function auswahl(a) {
    a = a || {};
    var o = {};
    ['mitglied_ids', 'beitragskonto_ids', 'sollstellung_ids'].forEach(function (k) {
      if (Array.isArray(a[k])) o[k] = ids(a[k]);
    });
    return o;
  }

  /** Zusatzangaben für Korrespondenz/Mail säubern. */
  function zusatz(z) {
    z = z || {};
    var o = {};
    if (z.jahr !== undefined && z.jahr !== null && z.jahr !== '') o.jahr = Number(z.jahr);
    if (z.faellig_am) o.faellig_am = String(z.faellig_am).slice(0, 10);
    if (z.mahnstufe) o.mahnstufe = Number(z.mahnstufe) || null;
    if (z.anlass) o.anlass = String(z.anlass).slice(0, 60);
    if (z.wirksam) o.wirksam = String(z.wirksam).slice(0, 10);
    if (z.antwort_bis) o.antwort_bis = String(z.antwort_bis).slice(0, 10);
    if (z.kanal === 'Brief' || z.kanal === 'E-Mail') o.kanal = z.kanal;
    return o;
  }

  return { id: positiveGanzzahl, ids: ids, auswahl: auswahl, zusatz: zusatz };
})();
