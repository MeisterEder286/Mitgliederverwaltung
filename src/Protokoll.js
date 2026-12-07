/**
 * Änderungs- und Zugriffsprotokoll (Tab „_Protokoll“, append-only).
 *
 * Zweck:      Hält fest, wer wann welchen Datensatz angelegt, geändert, eingesehen oder exportiert hat und
 *             welche Zugriffe abgewiesen wurden (Sicherheitsregel A10, Nachweis bei DSGVO-Anfragen).
 * Datenquelle: Tab „_Protokoll“; Spalten werden über die Kopfzeile (Namen) gefunden.
 * Wer darf was: Schreiben tun nur Server-Funktionen. Lesen ist eine eigene Aktion (protokoll_lesen) und
 *             wird in Phase 3 rollengefiltert angezeigt – das Protokoll enthält alte IBANs im Klartext.
 * Besonderheiten:
 *   - Im Normalbetrieb append-only; bei der Jahresarchivierung (A-10) können bereinigte Altdaten entfernt werden.
 *     Deshalb stammt die nächste protokoll_id aus dem persistenten Zähler _Konfig.protokoll_id_naechste (analog zu
 *     DB.neueId, mit einmaligem Abgleich gegen die höchste vorhandene protokoll_id im Blatt je Sperre).
 *   - Alle Einträge eines Aufrufs gehen in EINEM Schreibzugriff in die Tabelle.
 *   - Nachgelagert (Standard, _Konfig.protokoll_nachgelagert ≠ nein): schreibe() legt die fertigen Einträge in die
 *     Script Properties (dauerhaft) und kostet keine Sperre und keinen Tabellenzugriff. Übertragen werden sie unter der
 *     Sperre durch apiNachlauf (stößt der Browser nach der Antwort still an), den Trigger protokollNachtragen (alle
 *     5 Minuten) und vor jedem DB.lese von _Protokoll. Zeitpunkt = Zeitpunkt der Änderung, die protokoll_id wird erst
 *     beim Übertragen vergeben. Abbruch zwischen Schreiben und Löschen → schlimmstenfalls doppelt, nie verloren.
 *   - Texte werden auf 500 Zeichen gekürzt. Texte, die mit = + - @ beginnen, bekommen ein ' vorangestellt,
 *     damit die Tabelle sie nicht als Formel ausführt (Formel-Injektion).
 *   - Die Bereinigung alter Werte (bereinigt_am, Aufbewahrungsfrist) folgt in Phase 5.
 */
var Protokoll = (function () {
  var TAB = '_Protokoll';
  var MAX_LAENGE = 500;

  function blatt() { return DB.blatt(TAB); }

  function zaehle(n) {
    if (typeof DB !== 'undefined' && DB.zaehle) DB.zaehle(n);
  }

  /** Wert für eine Textzelle: gekürzt und gegen Formel-Injektion geschützt. */
  function text(v) {
    if (v === null || v === undefined) return '';
    var s = typeof v === 'object' ? JSON.stringify(v) : String(v);
    if (s.length > MAX_LAENGE) s = s.slice(0, MAX_LAENGE - 1) + '…';
    if (/^[=+\-@]/.test(s)) s = "'" + s;
    return s;
  }

  function jetztSerial() {
    return Werte.zuSerial(DB.jetzt());
  }

  /**
   * Schreibt Einträge ins Protokoll.
   * @param ktx  Kontext mit email (bei Abweisungen die abgewiesene Adresse)
   * @param eintraege [{ aktion, tabelle, datensatz_id, feld?, alt_wert?, neu_wert?, kommentar? }]
   */
  /**
   * Listenname aus dem Browser für Export-Vermerke: nur Buchstaben, Ziffern und einfache Satzzeichen, max. 60
   * Zeichen – der Browser soll keinen beliebigen Text ins Audit-Log schreiben können (Befund N1).
   */
  function listenname(x) {
    var s = String(x === null || x === undefined ? '' : x).replace(/[^0-9A-Za-zÄÖÜäöüß .,()\/–-]/g, '').trim().slice(0, 60);
    return s || 'Liste';
  }

  /**
   * Schreibt Einträge ins Protokoll. Standard (_Konfig.protokoll_nachgelagert ≠ nein): Die fertigen Einträge
   * (Zeitpunkt = jetzt) kommen als EIN Wert in die Script Properties (dauerhaft, anders als der Cache) und werden
   * danach unter der Sperre ins Blatt übertragen – durch apiNachlauf (stößt der Browser nach der Antwort an), den
   * Trigger protokollNachtragen und vor jedem Lesen von _Protokoll (DB.lese). Sonst – oder wenn der Wert zu groß
   * ist / die Properties voll sind – sofort, nachdem wartende Einträge übertragen wurden (Reihenfolge der IDs).
   */
  function schreibe(ktx, eintraege) {
    if (!eintraege || !eintraege.length) return 0;
    var messen = typeof Messung !== 'undefined' && Messung.abschnitt ? Messung.abschnitt : function (n, f) { return f(); };
    return messen('log', function () {
      var objekte = alsObjekte(ktx, eintraege);
      if (nachgelagert() && laufNr < MAX_WARTE_KEYS) {
        var json = JSON.stringify(objekte);
        if (utf8Laenge(json) <= MAX_WARTEWERT) {
          try {
            PropertiesService.getScriptProperties().setProperty(neuerWarteSchluessel(), json);
            gewartet = true;
            return objekte.length;
          } catch (e) {
            console.warn('Protokoll: Warteschlange nicht beschrieben, schreibe sofort – ' + (e && e.message));
          }
        }
      }
      // Zähler + Anhängen nur unter der Sperre konsistent (Befund M2; DB.mitSperre ist wiedereintrittsfähig).
      return DB.mitSperre(function () { nachtragenGesperrt(); return anhaengenGesperrt(objekte); });
    });
  }

  var WARTE = 'protwarte:';
  var ZAEHLER = 'protokoll_id_naechste';
  var MAX_WARTEWERT = 8000;            // Script Properties: höchstens 9 KB je Wert
  var MAX_WARTE_KEYS = 40;             // Schutz vor dem 500-KB-Gesamtlimit der Script Properties bei Massenläufen
  var gewartet = false;                // diese Ausführung hat Einträge in die Warteschlange gelegt
  var laufNr = 0;
  var abgeglichenSperre = -1;
  var fallbackNaechste = 1;

  function nachgelagert() {
    try { return Konfig.wert('protokoll_nachgelagert') !== 'nein'; } catch (e) { return false; }
  }

  function utf8Laenge(s) { return encodeURIComponent(s).replace(/%[0-9A-F]{2}/g, 'x').length; }

  /** Sortierbar nach Zeit; Zufall + Zähler gegen Kollisionen gleichzeitiger Ausführungen. */
  function neuerWarteSchluessel() {
    var t = String(Date.now());
    while (t.length < 15) t = '0' + t;
    laufNr++;
    return WARTE + t + ':' + Math.random().toString(36).slice(2, 8) + ':' + laufNr;
  }

  /** Hochsensible Bankfelder nie im Klartext ins _Protokoll schreiben (A-09 / Befund H5). */
  var MASKIERTE_FELDER = { iban: true, iban_vorher: true, bic: true };
  function wertFuerProtokoll(feld, wert) {
    if (!feld || !MASKIERTE_FELDER[feld] || wert === null || wert === undefined || wert === '') return wert;
    if (feld === 'bic') return '••••';
    return (typeof Iban !== 'undefined' && Iban.maskiere) ? Iban.maskiere(wert) : '••••';
  }

  function alsObjekte(ktx, eintraege) {
    var zeit = jetztSerial();
    var email = text(ktx && ktx.email);
    return eintraege.map(function (e) {
      var feld = e.feld;
      return {
        zeitpunkt: zeit,
        benutzer_email: email,
        aktion: text(e.aktion),
        tabelle: text(e.tabelle),
        datensatz_id: text(e.datensatz_id),
        feld: text(feld),
        alt_wert: text(wertFuerProtokoll(feld, e.alt_wert)),
        neu_wert: text(wertFuerProtokoll(feld, e.neu_wert)),
        kommentar: text(e.kommentar),
        bereinigt_am: ''
      };
    });
  }

  function hoechsteId_(sh, kopf, letzte) {
    if (letzte < 2) return 0;
    var s = kopf.indexOf('protokoll_id');
    if (s < 0) return letzte - 1;
    var werte = sh.getRange(2, s + 1, letzte - 1, 1).getValues();
    zaehle(1);
    var max = 0;
    for (var i = 0; i < werte.length; i++) {
      var v = Number(werte[i][0]);
      if (v > max) max = v;
    }
    return max;
  }

  /**
   * Reserviert `anzahl` streng monoton steigende protokoll_id-Werte aus _Konfig.protokoll_id_naechste.
   * Einmal je Sperre (oder bei fehlendem Zähler) wird gegen die höchste vorhandene protokoll_id im Blatt abgeglichen.
   */
  function naechsteIdsGesperrt_(sh, kopf, letzte, anzahl) {
    if (typeof DB !== 'undefined' && DB.zaehlerWert && DB.zaehlerSetzen) {
      var sperre = DB.sperre ? DB.sperre() : 0;
      var roh = DB.zaehlerWert(ZAEHLER);
      var start = (roh !== null && roh !== undefined && roh !== '' && Number(roh) > 0 && Math.floor(Number(roh)) === Number(roh))
        ? Number(roh) : 0;
      if (!start || abgeglichenSperre !== sperre) {
        var max = hoechsteId_(sh, kopf, letzte);
        start = Math.max(start, max + 1);
        abgeglichenSperre = sperre;
      }
      DB.zaehlerSetzen(ZAEHLER, start + anzahl, 'Protokoll-ID-Zähler — nur vom Skript erhöhen');
      return start;
    }
    var maxF = hoechsteId_(sh, kopf, letzte);
    var startF = Math.max(fallbackNaechste, maxF + 1);
    fallbackNaechste = startF + anzahl;
    return startF;
  }

  /** Sichert _Konfig.protokoll_id_naechste gegen die höchste vorhandene protokoll_id (vor Zeilen-Entfernung). Nur in DB.mitSperre. */
  function zaehlerSichern() {
    var sh = blatt();
    var letzte = sh.getLastRow();
    zaehle(1);
    var kopf = DB.kopf(sh);
    return naechsteIdsGesperrt_(sh, kopf, letzte, 0);
  }

  function anhaengenGesperrt(objekte) {
    if (!objekte.length) return 0;
    var sh = blatt();
    var letzte = sh.getLastRow();
    zaehle(1);
    var kopf = DB.kopf(sh);   // je Ausführung gemerkt, zählt selbst
    var startId = naechsteIdsGesperrt_(sh, kopf, letzte, objekte.length);
    var zeilen = objekte.map(function (o, i) {
      var werte = Object.assign({}, o, { protokoll_id: startId + i });
      return kopf.map(function (k) { return Object.prototype.hasOwnProperty.call(werte, k) ? werte[k] : ''; });
    });
    // ohne Datenprüfung: die Auswahlliste „aktion“ aus setup kann älter sein als der Code (z. B. „fehler“) – sonst
    // lehnt die Tabelle den Eintrag ab, er bleibt in der Warteschlange und blockiert alle folgenden.
    DB.anhaengen(sh, zeilen, letzte, { ohneDatenpruefung: true });   // vergrößert das Raster bei Bedarf, zählt selbst
    return zeilen.length;
  }

  function warteSchluessel(alle) {
    return Object.keys(alle).filter(function (k) { return k.indexOf(WARTE) === 0; }).sort();
  }

  function warteschlange() {
    try { var p = PropertiesService.getScriptProperties(); return { p: p, alle: p.getProperties() }; } catch (e) { return null; }
  }

  /**
   * Überträgt wartende Einträge ins Blatt (nur unter der Sperre). Erst nach flush werden sie aus der Warteschlange
   * gelöscht – bricht die Ausführung dazwischen ab, wird ein Eintrag schlimmstenfalls doppelt geschrieben, nie verloren.
   */
  function nachtragenGesperrt() {
    var w = warteschlange();
    if (!w) return 0;
    var schluessel = warteSchluessel(w.alle);
    if (!schluessel.length) return 0;
    var objekte = [];
    schluessel.forEach(function (k) {
      try { objekte = objekte.concat(JSON.parse(w.alle[k])); } catch (e) { console.error('Protokoll: defekter Warteeintrag ' + k); }
    });
    var n = anhaengenGesperrt(objekte);
    SpreadsheetApp.flush();
    zaehle(1);
    schluessel.forEach(function (k) { w.p.deleteProperty(k); });
    return n;
  }

  /** Wartende Einträge übertragen (holt sich die Sperre nur, wenn etwas wartet). wartezeitMs optional. Liefert die Anzahl. */
  function nachtragen(wartezeitMs) {
    var w = warteschlange();
    if (!w || !warteSchluessel(w.alle).length) return 0;
    return DB.mitSperre(nachtragenGesperrt, wartezeitMs);
  }

  /** Hat diese Ausführung Einträge in die Warteschlange gelegt? (Api setzt dann nachlauf: true in der Antwort) */
  function wartet() { return gewartet; }

  /** Einheitlicher Export-Vermerk (CSV/Druck aus dem Browser) mit einheitlicher Mengen-Begrenzung. */
  function exportVermerken(ktx, tabelle, liste, anzahl) {
    var n = Math.max(0, Math.min(100000, Number(anzahl) || 0));
    schreibe(ktx, [{
      aktion: 'exportiert', tabelle: String(tabelle || 'Export'), datensatz_id: '-',
      kommentar: listenname(liste) + ': ' + n + ' Zeilen'
    }]);
    return true;
  }

  /** Macht aus einem Werte.diff-Ergebnis Protokolleinträge (ein Eintrag je geändertem Feld). */
  function ausDiff(tab, id, diff) {
    return (diff || []).map(function (d) {
      return { aktion: 'geändert', tabelle: tab, datensatz_id: id, feld: d.feld, alt_wert: d.alt, neu_wert: d.neu };
    });
  }

  return { schreibe: schreibe, nachtragen: nachtragen, wartet: wartet, ausDiff: ausDiff, text: text, listenname: listenname, exportVermerken: exportVermerken, zaehlerSichern: zaehlerSichern };
})();
