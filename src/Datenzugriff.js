/**
 * DB – die einzige Stelle, die die Datenbank-Tabelle liest und schreibt (Datenzugriffs-Schicht).
 *
 * Zweck:       Lesen aller Tabs mit EINEM Aufruf, Einfügen und Ändern einzelner Datensätze, ID-Vergabe,
 *              Sperre gegen gleichzeitiges Schreiben, Zählen der Tabellenzugriffe (für die Zeitmessung).
 * Datenquelle: die Datenbank-Datei, deren ID in der Script Property DB_ID steht (nie vom Client, A3).
 *              Spalten werden immer über die Kopfzeile (Zeile 1) gefunden, nie über ihre Position.
 * Wer darf:    DB prüft KEINE Rollen. Jede öffentliche Funktion prüft vorher über Api/Zugriff, ob der
 *              Nutzer die Aktion darf (A2). DB verlässt sich darauf.
 * Besonderheiten:
 *  - Lesen über die Sheets-API (Advanced Service "Sheets", gleicher Scope wie SpreadsheetApp):
 *    Werte unformatiert, Datumswerte als Seriennummer → zeitzonenfest (siehe Werte).
 *  - Schreiben über SpreadsheetApp. einfuegen/aktualisieren/neueId funktionieren NUR innerhalb von
 *    DB.mitSperre(...) – sonst würden zwei Nutzer gleichzeitig dieselbe Zeile oder ID erwischen (A7).
 *  - Vor dem Freigeben der Sperre wird SpreadsheetApp.flush() aufgerufen, damit der nächste Schreiber
 *    den neuen Stand sieht.
 *  - Optimistische Sperre: Jede bearbeitbare Zeile hat eine Spalte "version". Wer ändert, schickt die
 *    Version mit, die er gesehen hat. Passt sie nicht mehr, gibt es Fehler.konflikt mit dem aktuellen Stand.
 *  - Massenschreiben (einfuegenViele, aktualisiereViele) mit fester Zahl an Tabellenzugriffen, unabhängig von
 *    der Zahl der Datensätze; entfernen nur für Löschkonzept und technische Bereinigung.
 *  - Eindeutigkeitsprüfung beim Einzelschreiben liest nur die Schlüsselspalten (ein batchGet) und ergänzt die in
 *    derselben Sperre geschriebenen Datensätze – bewusst nie aus einem Cache.
 *  - Der Zähler sheets zählt jeden Aufruf an SpreadsheetApp bzw. die Sheets-API (Messung, Auftragspunkt 8).
 */
var DB = (function () {
  var datei_ = null;
  var dbId_ = null;
  var sheetsAufrufe = 0;
  var gesperrt = false;
  var sperrNr = 0;   // zählt jedes Betreten von mitSperre; erkennt „unter DIESER Sperre gelesen“ (Snapshot)
  var ssaGeschrieben = false;   // wurde unter der laufenden Sperre über SpreadsheetApp geschrieben? (spart leere flushes)
  var apiPuffer = null;         // Schreibpuffer für Sheets API v4 (aktiv bei _Konfig.schreiben_api = ja)

  function intern(meldung) { return new Error('DB: ' + meldung); }

  function dbId() {
    if (dbId_) return dbId_;
    var id = PropertiesService.getScriptProperties().getProperty('DB_ID');
    if (!id) throw intern('Script Property DB_ID fehlt – siehe docs/BETRIEB.md');
    dbId_ = id;
    return id;
  }

  function datei() {
    if (!datei_) {
      var id = dbId();
      datei_ = mess('oeffnen', { methode: 'openById' }, function () { return SpreadsheetApp.openById(id); });
      sheetsAufrufe++;
    }
    return datei_;
  }

  // ------------------------------------------------------------------ Messhülle (docs/LEISTUNG.md)
  // Jeder Zugriff auf ein Blatt/einen Bereich läuft durch eine dünne Hülle, die Zeit, Art und Zellen an das Messwerk
  // meldet. Die Hülle kennt nur die Methoden, die der Code tatsächlich benutzt; eine neue Methode hier ergänzen.

  function mess(art, info, fn) {
    return (typeof Messung !== 'undefined' && Messung.miss) ? Messung.miss(art, info, fn) : fn();
  }
  function zellenVon(werte) {
    return Array.isArray(werte) ? werte.reduce(function (n, z) { return n + (Array.isArray(z) ? z.length : 1); }, 0) : 1;
  }

  function messBereich(r, tab) {
    function lies(methode) {
      return function () { return mess('lesen', { methode: methode, tab: tab, zellen: zellenVon }, function () { return r[methode](); }); };
    }
    var h = {
      getValues: lies('getValues'),
      getDisplayValues: lies('getDisplayValues'),
      getValue: function () { return mess('lesen', { methode: 'getValue', tab: tab, zellen: 1 }, function () { return r.getValue(); }); },
      setValues: function (w) { ssaGeschrieben = true; mess('schreiben', { methode: 'setValues', tab: tab, zellen: zellenVon(w) }, function () { return r.setValues(w); }); return h; },
      setValue: function (v) { ssaGeschrieben = true; mess('schreiben', { methode: 'setValue', tab: tab, zellen: 1 }, function () { return r.setValue(v); }); return h; },
      clearContent: function () { ssaGeschrieben = true; mess('schreiben', { methode: 'clearContent', tab: tab, zellen: r.getNumRows() * r.getNumColumns() }, function () { return r.clearContent(); }); return h; },
      clearDataValidations: function () { ssaGeschrieben = true; mess('schreiben', { methode: 'clearDataValidations', tab: tab }, function () { return r.clearDataValidations(); }); return h; },
      getRow: function () { return r.getRow(); },
      getColumn: function () { return r.getColumn(); },
      getNumRows: function () { return r.getNumRows(); },
      getNumColumns: function () { return r.getNumColumns(); }
    };
    return h;
  }

  function messBlatt(b, tab) {
    function meta(methode) {
      return function () { return mess('meta', { methode: methode, tab: tab }, function () { return b[methode](); }); };
    }
    var h = {
      getName: function () { return b.getName(); },
      getLastRow: meta('getLastRow'),
      getLastColumn: meta('getLastColumn'),
      getMaxRows: meta('getMaxRows'),
      getMaxColumns: meta('getMaxColumns'),
      // Argumente unverändert weiterreichen: getRange(z, s, undefined, undefined) lehnt Apps Script ab (F-G01)
      getRange: function () { return messBereich(b.getRange.apply(b, arguments), tab); },
      getDataRange: function () { return messBereich(mess('meta', { methode: 'getDataRange', tab: tab }, function () { return b.getDataRange(); }), tab); },
      appendRow: function (z) { ssaGeschrieben = true; mess('schreiben', { methode: 'appendRow', tab: tab, zellen: z.length }, function () { return b.appendRow(z); }); return h; },
      insertRowsAfter: function (n, a) { ssaGeschrieben = true; mess('schreiben', { methode: 'insertRowsAfter', tab: tab }, function () { return b.insertRowsAfter(n, a); }); return h; },
      deleteRow: function (n) { ssaGeschrieben = true; mess('schreiben', { methode: 'deleteRow', tab: tab }, function () { return b.deleteRow(n); }); return h; },
      deleteRows: function (n, a) { ssaGeschrieben = true; mess('schreiben', { methode: 'deleteRows', tab: tab }, function () { return b.deleteRows(n, a); }); return h; }
    };
    return h;
  }

  function flush() {
    ssaGeschrieben = false;
    mess('flush', { methode: 'flush' }, function () { SpreadsheetApp.flush(); });
  }

  // ------------------------------------------------------------------ Gepufferter Sheets-API-Schreibpfad (_Konfig.schreiben_api = ja)
  // Liest benötigte Tabs einmal per batchGet ins Memo, sammelt alle Änderungen unter der Sperre und schreibt am
  // Ende mit EINEM values.batchUpdate (USER_ENTERED). Bei Fehler wird der Puffer verworfen (nichts geschrieben).

  function schreibenApiAktiv() {
    try { return typeof Konfig !== 'undefined' && Konfig.wert && Konfig.wert('schreiben_api') === 'ja'; } catch (e) { return false; }
  }
  function apiAktiv() { return !!(apiPuffer && apiPuffer.aktiv); }
  function a1(tab, bereich) { return "'" + tab.replace(/'/g, "''") + "'" + (bereich ? '!' + bereich : ''); }

  function apiTabLaden(tabs) {
    var fehlend = tabs.filter(function (t) { return !apiPuffer.tabs[t]; });
    if (fehlend.length) {
      if (ssaGeschrieben) { flush(); sheetsAufrufe++; }
      var id = dbId();
      var antwort = mess('vorladen', {
        methode: 'batchGet', tabs: fehlend,
        zellen: function (a) { return ((a && a.valueRanges) || []).reduce(function (n, vr) { return n + zellenVon(vr.values || []); }, 0); }
      }, function () {
        return Sheets.Spreadsheets.Values.batchGet(id, {
          ranges: fehlend.map(function (t) { return a1(t); }),
          valueRenderOption: 'UNFORMATTED_VALUE',
          dateTimeRenderOption: 'SERIAL_NUMBER'
        });
      });
      sheetsAufrufe++;
      var bereiche = (antwort && antwort.valueRanges) || [];
      fehlend.forEach(function (tab, i) {
        var werte = (bereiche[i] && bereiche[i].values) || [];
        if (!werte.length) throw intern('Kopfzeile fehlt in ' + tab);
        var kopf = werte[0].map(function (k) { return String(k).trim(); });
        var zeilen = werte.slice(1).map(function (z) {
          var r = z.slice();
          while (r.length < kopf.length) r.push('');
          return r;
        });
        apiPuffer.tabs[tab] = { kopf: kopf, zeilen: zeilen, naechsteZeile: zeilen.length + 2 };
      });
    }
    return apiPuffer.tabs[tabs[0]];
  }

  function apiMerke(tab, range, values, bisZeile) {
    var l = apiPuffer.aenderungen;
    for (var i = 0; i < l.length; i++) {
      if (l[i].range === range) { l[i].values = values; l[i].bisZeile = bisZeile || l[i].bisZeile; return; }
    }
    l.push({ tab: tab, range: range, values: values, bisZeile: bisZeile || 0 });
  }

  function apiFlush() {
    if (!apiPuffer || !apiPuffer.aenderungen.length) return;
    var posten = apiPuffer.aenderungen;
    apiPuffer.aenderungen = [];
    var data = posten.map(function (p) { return { range: p.range, values: p.values }; });
    var zellen = posten.reduce(function (n, p) { return n + zellenVon(p.values); }, 0);
    var id = dbId();
    function sende() {
      mess('schreiben', { methode: 'values.batchUpdate', zellen: zellen }, function () {
        return Sheets.Spreadsheets.Values.batchUpdate({ valueInputOption: 'USER_ENTERED', data: data }, id);
      });
      sheetsAufrufe++;
    }
    try {
      sende();
    } catch (e) {
      if (!/exceeds grid limits/i.test(String(e && e.message))) throw e;
      // Rastergröße im Sheet erreicht → benötigte Tabs einmalig erweitern und erneut schreiben
      var erweitert = {};
      posten.forEach(function (p) {
        if (!p.bisZeile || erweitert[p.tab]) return;
        var b = blatt(p.tab);
        var max = b.getMaxRows();
        sheetsAufrufe++;
        if (p.bisZeile > max) { b.insertRowsAfter(max, Math.max(p.bisZeile - max, 200)); sheetsAufrufe++; erweitert[p.tab] = true; }
      });
      if (ssaGeschrieben) { flush(); sheetsAufrufe++; }
      sende();
    }
  }

  function tabSchema(tab) {
    var t = Schema.TABELLEN[tab];
    if (!t) throw intern('Unbekannter Tab ' + tab);
    return t;
  }

  // Blätter und Kopfzeilen werden je Ausführung gemerkt (nicht über Ausführungen hinweg: wer im Sheet Spalten
  // verschiebt, muss beim nächsten Aufruf sofort wirken, sonst landeten Werte in falschen Spalten).
  var blattMerker = {};
  var kopfMerker = [];   // [{ blatt, kopf }] – Zuordnung über die Objektidentität des Blatts

  function blatt(tab) {
    tabSchema(tab);
    if (blattMerker[tab]) return blattMerker[tab];
    var d = datei();
    var b = mess('oeffnen', { methode: 'getSheetByName', tab: tab }, function () { return d.getSheetByName(tab); });
    sheetsAufrufe++;
    if (!b) throw intern('Tab fehlt in der Datenbank: ' + tab + ' (setup() ausführen)');
    blattMerker[tab] = messBlatt(b, tab);
    return blattMerker[tab];
  }

  /** Kopfzeile (getrimmte Spaltennamen) – je Ausführung einmal gelesen. Liefert eine Kopie. */
  function kopfLesen(b) {
    for (var i = 0; i < kopfMerker.length; i++) if (kopfMerker[i].blatt === b) return kopfMerker[i].kopf.slice();
    var spalten = b.getLastColumn();
    sheetsAufrufe++;
    if (spalten < 1) throw intern('Kopfzeile fehlt in ' + b.getName());
    var kopf = b.getRange(1, 1, 1, spalten).getValues()[0].map(function (k) { return String(k).trim(); });
    sheetsAufrufe++;
    kopfMerker.push({ blatt: b, kopf: kopf });
    return kopf.slice();
  }

  function nurInSperre(wer) {
    if (!gesperrt) throw intern(wer + ' nur innerhalb von DB.mitSperre aufrufen');
  }

  function zeileLeer(zeile) {
    return !zeile || zeile.every(function (z) { return z === '' || z === null || z === undefined; });
  }

  // Vorrat: Was in dieser Ausführung schon gelesen wurde, wird nicht erneut gelesen. So kann z. B. die
  // Zugriffsprüfung beim Kaltstart Benutzer UND alle Snapshot-Tabs in EINEM batchGet holen, und Konfig/Snapshot
  // bedienen sich danach daraus. Der Vorrat wird bei jedem Schreibzugriff und beim Betreten von mitSperre
  // geleert (unter der Sperre wird immer frisch gelesen). Die gelieferten Objekte nicht verändern.
  var vorrat = {};
  function vorratLeeren() { vorrat = {}; }

  /** Liest mehrere Tabs mit höchstens EINEM Aufruf (bereits gelesene Tabs aus dem Vorrat). Ergebnis: { Tab: [Objekt, …] } */
  function lese(tabs) {
    tabs.forEach(tabSchema);
    if (!tabs.length) return {};
    // Wartende Protokolleinträge (Protokoll.schreibe, nachgelagert) erst übertragen – Leser sehen das vollständige Protokoll.
    // Nur kurz auf die Sperre warten: Ein reines Lesen darf nicht an einer langen fremden Speicherung scheitern; dann
    // wird der aktuelle Blattstand gelesen (die wartenden Einträge bleiben erhalten und folgen später).
    if (tabs.indexOf('_Protokoll') >= 0 && !Object.prototype.hasOwnProperty.call(vorrat, '_Protokoll') &&
      typeof Protokoll !== 'undefined' && Protokoll.nachtragen) {
      try { Protokoll.nachtragen(2000); } catch (e) { console.warn('DB.lese: Protokoll-Nachtrag übersprungen – ' + (e && (e.meldung || e.message))); }
    }
    var fehlend = tabs.filter(function (t) { return !Object.prototype.hasOwnProperty.call(vorrat, t); });
    if (fehlend.length) {
      var neu = leseVomSheet(fehlend);
      fehlend.forEach(function (t) { vorrat[t] = neu[t]; });
    }
    var ergebnis = {};
    tabs.forEach(function (t) { ergebnis[t] = vorrat[t]; });
    return ergebnis;
  }

  function leseVomSheet(tabs) {
    // Gepufferte API-Schreibungen bzw. SpreadsheetApp-Schreibungen vorher übertragen, damit batchGet den aktuellen Stand sieht.
    if (apiAktiv() && apiPuffer.aenderungen.length) apiFlush();
    if (gesperrt && ssaGeschrieben) { flush(); sheetsAufrufe++; }
    var id = dbId();
    var antwort = mess('vorladen', {
      methode: 'batchGet', tabs: tabs,
      zellen: function (a) { return ((a && a.valueRanges) || []).reduce(function (n, vr) { return n + zellenVon(vr.values || []); }, 0); }
    }, function () {
      return Sheets.Spreadsheets.Values.batchGet(id, {
        ranges: tabs.map(function (t) { return "'" + t.replace(/'/g, "''") + "'"; }),
        valueRenderOption: 'UNFORMATTED_VALUE',
        dateTimeRenderOption: 'SERIAL_NUMBER'
      });
    });
    sheetsAufrufe++;
    var bereiche = (antwort && antwort.valueRanges) || [];
    var ergebnis = {};
    tabs.forEach(function (tab, i) {
      var werte = (bereiche[i] && bereiche[i].values) || [];
      if (!werte.length) { ergebnis[tab] = []; return; }
      var kopf = werte[0].map(function (k) { return String(k).trim(); });
      var fehlend = tabSchema(tab).spalten.filter(function (sp) { return kopf.indexOf(sp.name) < 0; });
      if (fehlend.length) {
        // ID- und Pflichtspalten fehlen (z. B. Kopfzeile im Sheet umbenannt): nicht still mit leeren Werten weiterarbeiten,
        // sondern abbrechen → Fehler-Nr. und Eintrag „fehler“ im _Protokoll (Befund F-1301). Optionale Spalten nur warnen;
        // geschrieben wird in eine fehlende Spalte nie (pruefeSpalten).
        var pflicht = fehlend.filter(function (s) { return s.name === tabSchema(tab).idSpalte || s.pflicht === 'PK' || s.pflicht === 'ja'; });
        if (pflicht.length) throw intern('In ' + tab + ' fehlen Spalten: ' + pflicht.map(function (s) { return s.name; }).join(', ') + ' – Kopfzeile prüfen (Setup).');
        console.warn('DB.lese: In ' + tab + ' fehlen Spalten: ' + fehlend.map(function (s) { return s.name; }).join(', '));
      }
      ergebnis[tab] = werte.slice(1).filter(function (z) { return !zeileLeer(z); })
        .map(function (z) { return Werte.zeileZuObjekt(kopf, z, tab); });
    });
    return ergebnis;
  }

  /** Zeilennummer (1-basiert) des Datensatzes mit dieser ID oder -1. Liest nur die ID-Spalte und merkt alle Positionen. */
  function findeZeile(b, kopf, idSpalte, id, tab) {
    var spalte = kopf.indexOf(idSpalte);
    if (spalte < 0) throw intern('ID-Spalte ' + idSpalte + ' fehlt in ' + b.getName());
    var letzte = b.getLastRow();
    sheetsAufrufe++;
    if (letzte < 2) return -1;
    var ids = b.getRange(2, spalte + 1, letzte - 1, 1).getValues();
    sheetsAufrufe++;
    var karte = {}, gefunden = -1;
    for (var i = 0; i < ids.length; i++) {
      if (ids[i][0] === '') continue;
      karte[String(ids[i][0])] = i + 2;
      if (gefunden < 0 && String(ids[i][0]) === String(id)) gefunden = i + 2;
    }
    if (tab) zeilenKarteSpeichern(tab, karte);
    return gefunden;
  }

  // Zeilenpositionen je Tab (id → Zeilennummer) im Script-Cache. Nur ein Hinweis: Vor dem Schreiben wird die ID in
  // der gelesenen Zeile geprüft; passt sie nicht (Zeilen gelöscht, sortiert, verschoben), wird neu gesucht.
  var ZEILEN_CACHE_S = 21600;
  var zeilenMerker = {};
  function zeilenKarte(tab) {
    if (zeilenMerker[tab]) return zeilenMerker[tab];
    var m = null;
    try {
      var roh = mess('cache', { methode: 'get zeilen', tab: tab }, function () { return CacheService.getScriptCache().get('zeilen:' + tab); });
      m = roh ? JSON.parse(roh) : null;
    } catch (e) { m = null; }
    zeilenMerker[tab] = m || {};
    return zeilenMerker[tab];
  }
  function zeilenKarteSpeichern(tab, karte) {
    zeilenMerker[tab] = karte;
    try { mess('cache', { methode: 'put zeilen', tab: tab }, function () { CacheService.getScriptCache().put('zeilen:' + tab, JSON.stringify(karte), ZEILEN_CACHE_S); }); } catch (e) { /* nur Beschleunigung */ }
  }
  function zeilenKarteVerwerfen(tab) {
    delete zeilenMerker[tab];
    try { CacheService.getScriptCache().remove('zeilen:' + tab); } catch (e) { /* nur Beschleunigung */ }
  }

  /** Liest die Zeile mit dieser ID: { nr, werte } oder null. Mit gültigem Positionshinweis EIN Lesezugriff statt drei. */
  function zeileMitId(tab, b, kopf, idSpalte, id) {
    var sp = kopf.indexOf(idSpalte);
    if (sp < 0) throw intern('ID-Spalte ' + idSpalte + ' fehlt in ' + b.getName());
    var vermutet = zeilenKarte(tab)[String(id)];
    if (vermutet >= 2) {
      try {
        var z = b.getRange(vermutet, 1, 1, kopf.length).getValues()[0];
        sheetsAufrufe++;
        if (z[sp] !== '' && String(z[sp]) === String(id)) return { nr: vermutet, werte: z };
      } catch (e) { /* Zeile gibt es nicht mehr → suchen */ }
    }
    var nr = findeZeile(b, kopf, idSpalte, id, tab);
    if (nr < 0) return null;
    var werte = b.getRange(nr, 1, 1, kopf.length).getValues()[0];
    sheetsAufrufe++;
    return { nr: nr, werte: werte };
  }

  /**
   * Bestand für die Eindeutigkeitsprüfung: nur die Schlüsselspalten (und die ID) des Tabs mit EINEM batchGet –
   * immer aus der Tabelle, nie aus einem Cache (Dubletten z. B. bei Mandatsreferenzen dürfen nicht durchrutschen).
   * Dazu die in DIESER Sperre geschriebenen Datensätze: Die Sheets-API sieht noch nicht übertragene Schreibvorgänge
   * von SpreadsheetApp nicht zuverlässig.
   */
  function bestandFuerPruefung(tab, gruppen) {
    var t = tabSchema(tab);
    var felder = t.idSpalte ? [t.idSpalte] : [];
    gruppen.forEach(function (g) { g.forEach(function (f) { if (felder.indexOf(f) < 0) felder.push(f); }); });
    if (apiAktiv()) {
      var td = apiTabLaden([tab]);
      var idx = felder.map(function (f) { return td.kopf.indexOf(f); });
      var aus = [];
      for (var r = 0; r < td.zeilen.length; r++) {
        var row = td.zeilen[r];
        if (zeileLeer(row)) continue;
        var teil = idx.map(function (c) { return c < 0 || row[c] === undefined ? '' : row[c]; });
        if (!zeileLeer(teil)) aus.push(Werte.zeileZuObjekt(felder, teil, tab));
      }
      return aus;
    }
    var kopf = kopfLesen(blatt(tab));
    var bestand;
    if (felder.some(function (f) { return kopf.indexOf(f) < 0; })) {
      bestand = lese([tab])[tab];
    } else {
      var name = "'" + tab.replace(/'/g, "''") + "'!";
      var antwort = Sheets.Spreadsheets.Values.batchGet(dbId(), {
        ranges: felder.map(function (f) { var s = spaltenBuchstabe(kopf.indexOf(f) + 1); return name + s + ':' + s; }),
        majorDimension: 'COLUMNS',
        valueRenderOption: 'UNFORMATTED_VALUE',
        dateTimeRenderOption: 'SERIAL_NUMBER'
      });
      sheetsAufrufe++;
      var spalten = ((antwort && antwort.valueRanges) || []).map(function (r) { return ((r.values || [])[0] || []).slice(1); });
      var n = spalten.reduce(function (m, s) { return Math.max(m, s.length); }, 0);
      bestand = [];
      for (var i = 0; i < n; i++) {
        var zeile = spalten.map(function (s) { return s[i] === undefined ? '' : s[i]; });
        if (!zeileLeer(zeile)) bestand.push(Werte.zeileZuObjekt(felder, zeile, tab));
      }
    }
    var eig = t.idSpalte && gesperrt && eigene.sperre === sperrNr ? (eigene.tabs[tab] || {}) : {};
    var ids = Object.keys(eig);
    if (!ids.length) return bestand;
    return bestand.filter(function (z) { return !Object.prototype.hasOwnProperty.call(eig, String(z[t.idSpalte])); })
      .concat(ids.map(function (k) { return eig[k]; }).filter(Boolean));
  }

  function spaltenBuchstabe(n) {
    var s = '';
    while (n > 0) { var r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); }
    return s;
  }

  // In der laufenden Sperre geschriebene Datensätze je Tab: { id: objekt } bzw. { id: null } für entfernte.
  var eigene = { sperre: 0, tabs: {} };
  function merkeEigene(tab, objekte, entfernteIds) {
    var idSpalte = tabSchema(tab).idSpalte;
    if (!idSpalte || !gesperrt) return;
    if (eigene.sperre !== sperrNr) eigene = { sperre: sperrNr, tabs: {} };
    var m = eigene.tabs[tab] = eigene.tabs[tab] || {};
    (objekte || []).forEach(function (o) { m[String(o[idSpalte])] = o; });
    (entfernteIds || []).forEach(function (id) { m[String(id)] = null; });
  }

  /** Wirft einen fachlichen Fehler, wenn obj eine Eindeutigkeitsregel des Tabs verletzt. */
  function pruefeEindeutig(tab, obj, nurGruppenMit) {
    var t = tabSchema(tab);
    var gruppen = t.eindeutig.filter(function (g) {
      return !nurGruppenMit || g.some(function (f) { return nurGruppenMit.indexOf(f) >= 0; });
    });
    if (!gruppen.length) return;
    var bestand = bestandFuerPruefung(tab, gruppen);
    gruppen.forEach(function (g) {
      // Sind ALLE Schlüsselfelder des neuen Datensatzes leer (z. B. Überweisungskonto ohne Mandatsreferenz),
      // gibt es nichts zu vergleichen. Bei teilweise leeren Gruppen (Benutzer ohne abteilung_id) gilt leer = leer.
      if (g.every(function (f) { return istLeer(obj[f]); })) return;
      var doppelt = bestand.some(function (z) {
        if (t.idSpalte && obj[t.idSpalte] !== undefined && String(z[t.idSpalte]) === String(obj[t.idSpalte])) return false;
        return g.every(function (f) {
          var a = z[f], b = obj[f];
          var aLeer = a === null || a === undefined || a === '';
          var bLeer = b === null || b === undefined || b === '';
          return (aLeer && bLeer) || schluesselWert(f, a) === schluesselWert(f, b);
        });
      });
      if (doppelt) {
        throw Fehler.fachlich('Diesen Eintrag gibt es bereits (gleiche Angaben bei: ' + g.map(Werte.feldname).join(', ') + ').',
          g.map(function (f) { return { feld: f, meldung: 'Bereits vergeben.' }; }));
      }
    });
  }

  function istLeer(v) { return v === null || v === undefined || v === ''; }

  /**
   * Vergleichswert für Eindeutigkeiten: E-Mail-Adressen ohne Groß-/Kleinschreibung und Randleerzeichen – so wie die
   * Rechteprüfung sie vergleicht (Rechte.kontext); sonst gälten „A@x.de“ und „a@x.de“ als zwei Zugänge.
   */
  function schluesselWert(feld, v) {
    return feld === 'email' ? String(v).trim().toLowerCase() : String(v);
  }

  function fachlichAusPruefung(fehler) {
    // Feldliste mitgeben: der Browser zeigt die Meldungen direkt am jeweiligen Eingabefeld (App.formular).
    if (fehler.length) throw Fehler.fachlich(fehler.map(function (f) { return f.meldung; }).join(' '), fehler);
  }

  /** Entfernt Felder, die nur das Skript setzt (ID, version, geaendert_*). */
  function bereinigt(tab, obj) {
    var t = tabSchema(tab);
    var sauber = {};
    Object.keys(obj || {}).forEach(function (k) {
      if (k === t.idSpalte || Werte.TECHNISCHE_FELDER.indexOf(k) >= 0) return;
      sauber[k] = obj[k];
    });
    return sauber;
  }

  function hatSpalte(tab, name) {
    return tabSchema(tab).spalten.some(function (sp) { return sp.name === name; });
  }

  /**
   * Vor jedem Schreiben: Jedes Feld des Datensatzes, das laut Schema existiert, muss eine Spalte im Blatt haben – sonst
   * ginge der Wert still verloren und das Protokoll behauptete eine Änderung (Befund F-1301). Wirft einen internen
   * Fehler (Fehler-Nr., Protokoll „fehler“); geschrieben wird nichts.
   */
  function pruefeSpalten(tab, kopf, obj) {
    var fehlend = Object.keys(obj || {}).filter(function (k) { return hatSpalte(tab, k) && kopf.indexOf(k) < 0; });
    if (fehlend.length) throw intern('In ' + tab + ' fehlen Spalten: ' + fehlend.join(', ') + ' – nichts gespeichert, Kopfzeile prüfen (Setup).');
  }

  // _Konfig-Zeilen, gelesen unter der laufenden Sperre: Weitere Zähler derselben Sperre (z. B. Mitglied, Zeitraum,
  // Zugehörigkeit beim Anlegen) kommen ohne erneutes Lesen aus. Wer _Konfig an diesen Hilfen vorbei schreibt
  // (Konfig.setze, Einstellungen), ruft konfigVergessen().
  var konfigStand = null;   // { sperre, b, kopf, iS, iW, zeilen }

  function konfigUnterSperre() {
    if (konfigStand && gesperrt && konfigStand.sperre === sperrNr) return konfigStand;
    var k = blatt('_Konfig');
    var kopf = kopfLesen(k);
    var letzte = k.getLastRow();
    sheetsAufrufe++;
    var zeilen = [];
    if (letzte >= 2) { zeilen = k.getRange(2, 1, letzte - 1, kopf.length).getValues(); sheetsAufrufe++; }
    konfigStand = { sperre: sperrNr, b: k, kopf: kopf, iS: kopf.indexOf('schluessel'), iW: kopf.indexOf('wert'), zeilen: zeilen };
    return konfigStand;
  }

  function konfigVergessen() {
    konfigStand = null;
    if (apiAktiv()) {
      if (apiPuffer.aenderungen.length) apiFlush();
      delete apiPuffer.tabs._Konfig;
    }
  }

  /** Wert eines skriptverwalteten Zählers in _Konfig (Rohwert) oder null. Nur in mitSperre. */
  function zaehlerWert(schluessel) {
    nurInSperre('zaehlerWert');
    if (apiAktiv()) {
      var kt = apiTabLaden(['_Konfig']);
      var iS = kt.kopf.indexOf('schluessel'), iW = kt.kopf.indexOf('wert');
      for (var j = 0; j < kt.zeilen.length; j++) {
        if (String(kt.zeilen[j][iS]).trim() === schluessel) return kt.zeilen[j][iW];
      }
      return null;
    }
    var k = konfigUnterSperre();
    for (var i = 0; i < k.zeilen.length; i++) {
      if (String(k.zeilen[i][k.iS]).trim() === schluessel) return k.zeilen[i][k.iW];
    }
    return null;
  }

  /** Setzt (bzw. legt an) einen skriptverwalteten Zähler in _Konfig – ein Schreibzugriff, kein Lesen. Nur in mitSperre. */
  function zaehlerSetzen(schluessel, wert, beschreibung) {
    nurInSperre('zaehlerSetzen');
    if (apiAktiv()) {
      var kt = apiTabLaden(['_Konfig']);
      var iS = kt.kopf.indexOf('schluessel'), iW = kt.kopf.indexOf('wert');
      for (var j = 0; j < kt.zeilen.length; j++) {
        if (String(kt.zeilen[j][iS]).trim() === schluessel) {
          kt.zeilen[j][iW] = String(wert);
          var sp = spaltenBuchstabe(iW + 1);
          apiMerke('_Konfig', a1('_Konfig', sp + (j + 2)), [[String(wert)]], j + 2);
          return;
        }
      }
      var neuZ = kt.kopf.map(function (h) {
        return h === 'schluessel' ? schluessel : h === 'wert' ? String(wert) : h === 'beschreibung' ? (beschreibung || '') : '';
      });
      var nr = kt.naechsteZeile++;
      kt.zeilen.push(neuZ);
      apiMerke('_Konfig', a1('_Konfig', 'A' + nr + ':' + spaltenBuchstabe(kt.kopf.length) + nr), [neuZ], nr);
      return;
    }
    var k = konfigUnterSperre();
    for (var i = 0; i < k.zeilen.length; i++) {
      if (String(k.zeilen[i][k.iS]).trim() === schluessel) {
        k.b.getRange(i + 2, k.iW + 1).setValue(String(wert));
        sheetsAufrufe++;
        k.zeilen[i][k.iW] = String(wert);
        return;
      }
    }
    var neu = k.kopf.map(function (h) {
      return h === 'schluessel' ? schluessel : h === 'wert' ? String(wert) : h === 'beschreibung' ? (beschreibung || '') : '';
    });
    k.b.appendRow(neu);
    sheetsAufrufe++;
    k.zeilen.push(neu);
  }

  // Höchste vorhandene ID je Tab – einmal je Sperre gelesen, danach mit den eigenen neuen IDs fortgeschrieben.
  var hoechsteStand = { sperre: -1, je: {} };

  /**
   * Höchste ID im Tab, direkt über SpreadsheetApp gelesen (sieht auch eigene, noch nicht geflushte Schreibvorgänge
   * innerhalb der Sperre). 0 bei leerem Tab. Je Sperre und Tab nur ein Lesezugriff.
   */
  function hoechsteId(tab, idSpalte) {
    if (hoechsteStand.sperre !== sperrNr) hoechsteStand = { sperre: sperrNr, je: {} };
    if (Object.prototype.hasOwnProperty.call(hoechsteStand.je, tab)) return hoechsteStand.je[tab];
    if (apiAktiv()) {
      var td = apiTabLaden([tab]);
      var sp = td.kopf.indexOf(idSpalte), mx = 0;
      if (sp >= 0) td.zeilen.forEach(function (z) { var v = Number(z[sp]); if (v > mx) mx = v; });
      hoechsteStand.je[tab] = mx;
      return mx;
    }
    var b = blatt(tab);
    var letzte = b.getLastRow();
    sheetsAufrufe++;
    var max = 0;
    if (letzte >= 2) {
      var kopf = kopfLesen(b);
      var s = kopf.indexOf(idSpalte);
      if (s >= 0) {
        b.getRange(2, s + 1, letzte - 1, 1).getValues().forEach(function (z) { var v = Number(z[0]); if (v > max) max = v; });
        sheetsAufrufe++;
      }
    }
    hoechsteStand.je[tab] = max;
    return max;
  }

  /**
   * Nächste freie ID eines Tabs aus _Konfig (next_id_<Tab>). Nur in mitSperre.
   * Wie reserviereIds nie unter höchster vorhandener ID + 1: Zeilen, die von Hand (oder per Wiederherstellung)
   * eingefügt wurden, ohne den Zähler zu erhöhen, führen so nicht zu doppelten IDs (Prüfbefund 10/2026).
   */
  function neueId(tab) {
    vorratLeeren();
    nurInSperre('neueId');
    var t = tabSchema(tab);
    if (!t.idSpalte) throw intern('Tab ' + tab + ' hat keine ID-Spalte');
    var name = 'next_id_' + tab;
    var roh = zaehlerWert(name);
    if (roh !== null) {
      var id = Number(roh);
      if (!(id > 0) || Math.floor(id) !== id) throw intern('Zähler ' + name + ' ist keine ganze Zahl');
      id = Math.max(id, hoechsteId(tab, t.idSpalte) + 1);
      zaehlerSetzen(name, id + 1);
      hoechsteStand.je[tab] = id;
      return id;
    }
    // Zähler fehlt: aus dem Bestand ableiten und anlegen
    var max = 0;
    lese([tab])[tab].forEach(function (z) {
      var v = Number(z[t.idSpalte]);
      if (v > max) max = v;
    });
    zaehlerSetzen(name, max + 2, 'ID-Zähler — nur vom Skript erhöhen');
    return max + 1;
  }

  /** Legt einen Datensatz an. Liefert den gespeicherten Stand (mit ID, version = 1). Nur in mitSperre. */
  function einfuegen(tab, obj, ktx) {
    vorratLeeren();
    nurInSperre('einfuegen');
    var t = tabSchema(tab);
    var sauber = bereinigt(tab, obj);
    fachlichAusPruefung(Werte.pruefe(tab, sauber));
    if (apiAktiv()) apiTabLaden(t.idSpalte && tab !== '_Konfig' ? [tab, '_Konfig'] : [tab]);
    pruefeEindeutig(tab, sauber);
    var neu = {};
    Object.keys(sauber).forEach(function (k) { neu[k] = sauber[k]; });
    if (t.idSpalte) neu[t.idSpalte] = neueId(tab);
    if (hatSpalte(tab, 'version')) neu.version = 1;
    if (hatSpalte(tab, 'geaendert_am')) neu.geaendert_am = jetzt();
    if (hatSpalte(tab, 'geaendert_von')) neu.geaendert_von = (ktx && ktx.email) || null;
    if (apiAktiv()) {
      var td = apiTabLaden([tab]);
      pruefeSpalten(tab, td.kopf, neu);
      var zApi = Werte.objektZuZeile(td.kopf, neu, tab);
      var nrApi = td.naechsteZeile++;
      td.zeilen.push(zApi);
      apiMerke(tab, a1(tab, 'A' + nrApi + ':' + spaltenBuchstabe(td.kopf.length) + nrApi), [zApi], nrApi);
      return Werte.zeileZuObjekt(td.kopf, zApi, tab);
    }
    var b = blatt(tab);
    var kopf = kopfLesen(b);
    pruefeSpalten(tab, kopf, neu);
    var zeile = Werte.objektZuZeile(kopf, neu, tab);
    b.appendRow(zeile);
    sheetsAufrufe++;
    return Werte.zeileZuObjekt(kopf, zeile, tab);
  }

  /**
   * Ändert einen Datensatz. Liefert { alt, neu, diff }. Nur in mitSperre.
   * erwarteteVersion: die Version, die der Nutzer gesehen hat. Passt sie nicht → Fehler.konflikt(aktuell).
   * Ohne inhaltliche Änderung wird nichts geschrieben und die Version bleibt.
   */
  function aktualisieren(tab, id, aenderungen, erwarteteVersion, ktx) {
    vorratLeeren();
    nurInSperre('aktualisieren');
    var t = tabSchema(tab);
    if (!t.idSpalte) throw intern('Tab ' + tab + ' hat keine ID-Spalte');
    var sauber = bereinigt(tab, aenderungen);
    fachlichAusPruefung(Werte.pruefe(tab, sauber, { teilweise: true }));
    if (apiAktiv()) {
      var td = apiTabLaden([tab]);
      var kopfApi = td.kopf;
      var sId = kopfApi.indexOf(t.idSpalte);
      if (sId < 0) throw intern('ID-Spalte ' + t.idSpalte + ' fehlt in ' + tab);
      var idxApi = -1;
      for (var i = 0; i < td.zeilen.length; i++) {
        if (td.zeilen[i][sId] !== '' && String(td.zeilen[i][sId]) === String(id)) { idxApi = i; break; }
      }
      if (idxApi < 0) throw Fehler.fachlich('Der Datensatz wurde nicht gefunden. Bitte die Ansicht neu laden.');
      var nrApi = idxApi + 2, alteZeileApi = td.zeilen[idxApi];
      var altApi = Werte.zeileZuObjekt(kopfApi, alteZeileApi, tab);
      if (hatSpalte(tab, 'version') && Number(altApi.version || 0) !== Number(erwarteteVersion)) {
        throw Fehler.konflikt(altApi);
      }
      var diffApi = Werte.diff(tab, altApi, sauber);
      if (!diffApi.length) return { alt: altApi, neu: altApi, diff: [] };
      var neuApi = {};
      Object.keys(altApi).forEach(function (k) { neuApi[k] = altApi[k]; });
      Object.keys(sauber).forEach(function (k) { neuApi[k] = sauber[k]; });
      pruefeEindeutig(tab, neuApi, diffApi.map(function (d) { return d.feld; }));
      if (hatSpalte(tab, 'version')) neuApi.version = Number(altApi.version || 0) + 1;
      if (hatSpalte(tab, 'geaendert_am')) neuApi.geaendert_am = jetzt();
      if (hatSpalte(tab, 'geaendert_von')) neuApi.geaendert_von = (ktx && ktx.email) || null;
      pruefeSpalten(tab, kopfApi, neuApi);
      var zApi = Werte.objektZuZeile(kopfApi, neuApi, tab, alteZeileApi);
      td.zeilen[idxApi] = zApi;
      apiMerke(tab, a1(tab, 'A' + nrApi + ':' + spaltenBuchstabe(kopfApi.length) + nrApi), [zApi], nrApi);
      return { alt: altApi, neu: Werte.zeileZuObjekt(kopfApi, zApi, tab), diff: diffApi };
    }
    var b = blatt(tab);
    var kopf = kopfLesen(b);
    var gelesen = zeileMitId(tab, b, kopf, t.idSpalte, id);
    if (!gelesen) throw Fehler.fachlich('Der Datensatz wurde nicht gefunden. Bitte die Ansicht neu laden.');
    var nr = gelesen.nr, alteZeile = gelesen.werte;
    var alt = Werte.zeileZuObjekt(kopf, alteZeile, tab);
    if (hatSpalte(tab, 'version') && Number(alt.version || 0) !== Number(erwarteteVersion)) {
      throw Fehler.konflikt(alt);
    }
    var aenderung = Werte.diff(tab, alt, sauber);
    if (!aenderung.length) return { alt: alt, neu: alt, diff: [] };
    var neu = {};
    Object.keys(alt).forEach(function (k) { neu[k] = alt[k]; });
    Object.keys(sauber).forEach(function (k) { neu[k] = sauber[k]; });
    pruefeEindeutig(tab, neu, aenderung.map(function (d) { return d.feld; }));
    if (hatSpalte(tab, 'version')) neu.version = Number(alt.version || 0) + 1;
    if (hatSpalte(tab, 'geaendert_am')) neu.geaendert_am = jetzt();
    if (hatSpalte(tab, 'geaendert_von')) neu.geaendert_von = (ktx && ktx.email) || null;
    pruefeSpalten(tab, kopf, neu);
    var zeile = Werte.objektZuZeile(kopf, neu, tab, alteZeile);
    b.getRange(nr, 1, 1, kopf.length).setValues([zeile]);
    sheetsAufrufe++;
    return { alt: alt, neu: Werte.zeileZuObjekt(kopf, zeile, tab), diff: aenderung };
  }

  /** Führt fn unter der Skriptsperre aus (wiedereintrittsfähig). Liefert das Ergebnis von fn. wartezeitMs optional (sonst _Konfig). */
  function mitSperre(fn, wartezeitMs) {
    if (gesperrt) return fn();
    vorratLeeren();
    var wartezeit = 10000;
    try { wartezeit = Number(wartezeitMs) || Number(Konfig.wert('sperre_wartezeit_ms')) || 10000; } catch (e) { /* Standardwert */ }
    var sperre = LockService.getScriptLock();
    try {
      mess('sperre', { methode: 'waitLock' }, function () { sperre.waitLock(wartezeit); });
    } catch (e) {
      throw Fehler.fachlich('Gerade speichert jemand anderes. Bitte in einigen Sekunden erneut versuchen.');
    }
    gesperrt = true;
    sperrNr++;
    ssaGeschrieben = false;
    apiPuffer = { aktiv: schreibenApiAktiv(), tabs: {}, aenderungen: [] };
    var seit = Date.now();
    try {
      var erg = fn();
      if (apiPuffer.aktiv && apiPuffer.aenderungen.length) apiFlush();
      return erg;
    } finally {
      apiPuffer = null;
      gesperrt = false;
      try { if (ssaGeschrieben) { flush(); sheetsAufrufe++; } } finally {
        mess('sperre', { methode: 'releaseLock' }, function () { sperre.releaseLock(); });
        if (typeof Messung !== 'undefined' && Messung.sperreGehalten) Messung.sperreGehalten(Date.now() - seit);
      }
    }
  }

  /** Aktuelle Ortszeit des Skripts als "JJJJ-MM-TTThh:mm:ss". */
  function jetzt() {
    return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd'T'HH:mm:ss");
  }

  function zaehler() { return { sheets: sheetsAufrufe }; }
  function zaehlerZuruecksetzen() { sheetsAufrufe = 0; }
  /**
   * Hängt Zeilen mit EINEM setValues unter die letzte belegte Zeile. Ein Tab hat in Google Sheets eine
   * feste Rastergröße (neu: 1000 Zeilen); ein Bereich darüber hinaus wirft einen Fehler. Deshalb wird
   * das Raster bei Bedarf vorher vergrößert. `letzte` kann mitgegeben werden, wenn der Aufrufer sie schon kennt.
   */
  /**
   * optionen.ohneDatenpruefung: Datenprüfung (Auswahlliste aus setup) im Zielbereich vorher entfernen. Für Tabs, die nur
   * das Skript beschreibt (_Protokoll): Eine veraltete Liste würde sonst jeden neuen Wert ablehnen (setValues wirft).
   */
  function anhaengen(b, zeilen, letzte, optionen) {
    if (!zeilen.length) return;
    if (letzte === undefined || letzte === null) { letzte = b.getLastRow(); sheetsAufrufe++; }
    var max = b.getMaxRows();
    sheetsAufrufe++;
    var bis = letzte + zeilen.length;
    if (bis > max) { b.insertRowsAfter(max, Math.max(bis - max, 100)); sheetsAufrufe++; }
    var bereich = b.getRange(letzte + 1, 1, zeilen.length, zeilen[0].length);
    if (optionen && optionen.ohneDatenpruefung) { bereich.clearDataValidations(); sheetsAufrufe++; }
    bereich.setValues(zeilen);
    sheetsAufrufe++;
  }


  // ================================================================== Massenschreiben
  // Für Sammelvorgänge (Sollstellungslauf, Ehrungen übernehmen, nächtliche Wartung). DB.einfuegen/aktualisieren
  // brauchen je Datensatz rund zehn Tabellenzugriffe; die folgenden Funktionen eine feste Zahl – unabhängig davon,
  // ob 5 oder 500 Datensätze geschrieben werden. Nur innerhalb von DB.mitSperre.

  /** Liest den Wert-Block eines Tabs: { kopf, werte (ohne Kopfzeile, Rohwerte), spalten }. */
  function leseBlock(b) {
    var letzte = b.getLastRow(), spalten = b.getLastColumn();
    sheetsAufrufe += 2;
    if (spalten < 1) throw intern('Kopfzeile fehlt in ' + b.getName());
    var alle = b.getRange(1, 1, Math.max(letzte, 1), spalten).getValues();
    sheetsAufrufe++;
    return { kopf: alle[0].map(function (k) { return String(k).trim(); }), werte: alle.slice(1), spalten: spalten, letzte: letzte };
  }

  /** Reserviert `anzahl` fortlaufende IDs aus _Konfig.next_id_<Tab> (nie kleiner als größte vorhandene ID + 1). */
  function reserviereIds(tab, anzahl, bestand) {
    konfigVergessen();   // liest und schreibt _Konfig selbst
    var idSpalte = tabSchema(tab).idSpalte;
    var maxBestand = 0;
    (bestand || []).forEach(function (z) { var v = Number(z[idSpalte]); if (v > maxBestand) maxBestand = v; });
    var k = blatt('_Konfig');
    var blk = leseBlock(k);
    var sS = blk.kopf.indexOf('schluessel'), sW = blk.kopf.indexOf('wert');
    var name = 'next_id_' + tab;
    for (var i = 0; i < blk.werte.length; i++) {
      if (String(blk.werte[i][sS]).trim() !== name) continue;
      var start = Math.max(Number(blk.werte[i][sW]) || 1, maxBestand + 1);
      k.getRange(i + 2, sW + 1).setValue(String(start + anzahl));
      sheetsAufrufe++;
      return start;
    }
    var erste = maxBestand + 1;
    anhaengen(k, [blk.kopf.map(function (h) {
      return h === 'schluessel' ? name : h === 'wert' ? String(erste + anzahl) : h === 'beschreibung' ? 'ID-Zähler — nur vom Skript erhöhen' : '';
    })], blk.letzte);
    return erste;
  }

  /** Schlüssel einer Eindeutigkeitsgruppe; null, wenn alle Felder leer sind (dann keine Prüfung). */
  function gruppenSchluessel(gruppe, z) {
    var w = gruppe.map(function (f) { return istLeer(z[f]) ? '' : schluesselWert(f, z[f]); });
    return w.every(function (x) { return x === ''; }) ? null : w.join('\u0001');
  }

  /**
   * Legt viele Datensätze an: ein Lesen (Eindeutigkeit), ein ID-Block aus _Konfig, EIN Schreibzugriff.
   * Feldfehler kommen als Fehler.fachlich mit Feldliste; die Meldung nennt die Nummer des Eintrags (1-basiert).
   * Liefert die gespeicherten Objekte (mit ID, version = 1).
   */
  function einfuegenViele(tab, objekte, ktx) {
    nurInSperre('einfuegenViele');
    if (!objekte || !objekte.length) return [];
    vorratLeeren();
    var t = tabSchema(tab);
    var sauber = objekte.map(function (o) { return bereinigt(tab, o); });
    var fehler = [];
    sauber.forEach(function (o, i) {
      Werte.pruefe(tab, o).forEach(function (f) {
        fehler.push({ feld: f.feld, meldung: (sauber.length > 1 ? 'Eintrag ' + (i + 1) + ': ' : '') + f.meldung });
      });
    });
    fachlichAusPruefung(fehler);
    if (apiAktiv()) {
      var td = apiTabLaden(t.idSpalte && tab !== '_Konfig' ? [tab, '_Konfig'] : [tab]);
      var bestandApi = td.zeilen.filter(function (z) { return !zeileLeer(z); })
        .map(function (z) { return Werte.zeileZuObjekt(td.kopf, z, tab); });
      (t.eindeutig || []).forEach(function (gruppe) {
        var gesehen = {};
        bestandApi.forEach(function (z) { var k = gruppenSchluessel(gruppe, z); if (k) gesehen[k] = true; });
        sauber.forEach(function (o) {
          var k = gruppenSchluessel(gruppe, o);
          if (!k) return;
          if (gesehen[k]) {
            throw Fehler.fachlich('Diesen Eintrag gibt es bereits (gleiche Angaben bei: ' + gruppe.map(Werte.feldname).join(', ') + ').',
              gruppe.map(function (f) { return { feld: f, meldung: 'Bereits vergeben.' }; }));
          }
          gesehen[k] = true;
        });
      });
      var startApi = null;
      if (t.idSpalte) {
        var maxB = 0;
        bestandApi.forEach(function (z) { var v = Number(z[t.idSpalte]); if (v > maxB) maxB = v; });
        var rohZ = zaehlerWert('next_id_' + tab);
        startApi = Math.max(Number(rohZ) || 1, maxB + 1);
        zaehlerSetzen('next_id_' + tab, startApi + sauber.length, 'ID-Zähler — nur vom Skript erhöhen');
      }
      var zeitApi = jetzt();
      var zeilenApi = sauber.map(function (o, i) {
        var neu = {};
        Object.keys(o).forEach(function (k) { neu[k] = o[k]; });
        if (t.idSpalte) neu[t.idSpalte] = startApi + i;
        if (hatSpalte(tab, 'version')) neu.version = 1;
        if (hatSpalte(tab, 'geaendert_am')) neu.geaendert_am = zeitApi;
        if (hatSpalte(tab, 'geaendert_von')) neu.geaendert_von = (ktx && ktx.email) || null;
        pruefeSpalten(tab, td.kopf, neu);
        return Werte.objektZuZeile(td.kopf, neu, tab);
      });
      var abNr = td.naechsteZeile;
      td.naechsteZeile += zeilenApi.length;
      zeilenApi.forEach(function (z) { td.zeilen.push(z); });
      var bisNr = abNr + zeilenApi.length - 1;
      apiMerke(tab, a1(tab, 'A' + abNr + ':' + spaltenBuchstabe(td.kopf.length) + bisNr), zeilenApi, bisNr);
      return zeilenApi.map(function (z) { return Werte.zeileZuObjekt(td.kopf, z, tab); });
    }
    var bestand = lese([tab])[tab] || [];
    (t.eindeutig || []).forEach(function (gruppe) {
      var gesehen = {};
      bestand.forEach(function (z) { var k = gruppenSchluessel(gruppe, z); if (k) gesehen[k] = true; });
      sauber.forEach(function (o) {
        var k = gruppenSchluessel(gruppe, o);
        if (!k) return;
        if (gesehen[k]) {
          throw Fehler.fachlich('Diesen Eintrag gibt es bereits (gleiche Angaben bei: ' + gruppe.map(Werte.feldname).join(', ') + ').',
            gruppe.map(function (f) { return { feld: f, meldung: 'Bereits vergeben.' }; }));
        }
        gesehen[k] = true;
      });
    });
    var start = t.idSpalte ? reserviereIds(tab, sauber.length, bestand) : null;
    var zeit = jetzt();
    var b = blatt(tab);
    var kopf = kopfLesen(b);
    var zeilen = sauber.map(function (o, i) {
      var neu = {};
      Object.keys(o).forEach(function (k) { neu[k] = o[k]; });
      if (t.idSpalte) neu[t.idSpalte] = start + i;
      if (hatSpalte(tab, 'version')) neu.version = 1;
      if (hatSpalte(tab, 'geaendert_am')) neu.geaendert_am = zeit;
      if (hatSpalte(tab, 'geaendert_von')) neu.geaendert_von = (ktx && ktx.email) || null;
      pruefeSpalten(tab, kopf, neu);
      return Werte.objektZuZeile(kopf, neu, tab);
    });
    anhaengen(b, zeilen);
    return zeilen.map(function (z) { return Werte.zeileZuObjekt(kopf, z, tab); });
  }

  /** Texte in unveränderten, aber mitgeschriebenen Zeilen gegen Formel-Ausführung schützen. */
  function formelschutzRoh(zeile) {
    return zeile.map(function (v) { return typeof v === 'string' && /^[=+\-@]/.test(v) ? "'" + v : v; });
  }

  /**
   * Ändert viele Datensätze eines Tabs: liste = [{ id, aenderungen, version }].
   *   version null/undefined → keine Versionsprüfung (nur für Läufe des Systems, z. B. nächtliche Wartung).
   * Ein Lesezugriff auf den Tab; geschrieben werden zusammenhängende Läufe geänderter Zeilen (bei sehr vielen
   * verstreuten Zeilen ein einziger Block von der ersten bis zur letzten, unveränderte Zeilen darin unverändert).
   * Erster Versionskonflikt → Fehler.konflikt(aktuell); nichts wird geschrieben.
   * Liefert [{ alt, neu, diff }] nur für tatsächlich geänderte Datensätze.
   */
  function aktualisiereViele(tab, liste, ktx) {
    nurInSperre('aktualisiereViele');
    if (!liste || !liste.length) return [];
    vorratLeeren();
    var t = tabSchema(tab);
    if (!t.idSpalte) throw intern('Tab ' + tab + ' hat keine ID-Spalte');
    var viaApi = apiAktiv();
    var b = viaApi ? null : blatt(tab);
    var blk = viaApi ? (function () {
      var td = apiTabLaden([tab]);
      return { kopf: td.kopf, werte: td.zeilen, spalten: td.kopf.length };
    })() : leseBlock(b);
    var kopf = blk.kopf, werte = blk.werte;
    var sId = kopf.indexOf(t.idSpalte);
    if (sId < 0) throw intern('ID-Spalte ' + t.idSpalte + ' fehlt in ' + tab);
    var nachId = {};
    werte.forEach(function (z, i) { if (z[sId] !== '') nachId[String(z[sId])] = i; });
    var fehlend = liste.filter(function (a) { return nachId[String(a.id)] === undefined; }).map(function (a) { return a.id; });
    if (fehlend.length) {
      throw Fehler.fachlich('Einige Datensätze wurden nicht gefunden (' + fehlend.slice(0, 5).join(', ') + '). Bitte die Ansicht neu laden.');
    }
    var zeit = jetzt();
    var ergebnis = [], geaendert = {}, neueZeilen = {};
    liste.forEach(function (a) {
      var i = nachId[String(a.id)];
      var basisZeile = neueZeilen[i] || werte[i];
      var alt = Werte.zeileZuObjekt(kopf, basisZeile, tab);
      if (a.version !== null && a.version !== undefined && hatSpalte(tab, 'version') && Number(alt.version || 0) !== Number(a.version)) {
        throw Fehler.konflikt(alt);
      }
      var sauber = bereinigt(tab, a.aenderungen);
      fachlichAusPruefung(Werte.pruefe(tab, sauber, { teilweise: true }));
      var d = Werte.diff(tab, alt, sauber);
      if (!d.length) return;
      var neu = {};
      Object.keys(alt).forEach(function (k) { neu[k] = alt[k]; });
      Object.keys(sauber).forEach(function (k) { neu[k] = sauber[k]; });
      if (hatSpalte(tab, 'version')) neu.version = Number(alt.version || 0) + 1;
      if (hatSpalte(tab, 'geaendert_am')) neu.geaendert_am = zeit;
      if (hatSpalte(tab, 'geaendert_von')) neu.geaendert_von = (ktx && ktx.email) || null;
      pruefeSpalten(tab, kopf, neu);
      neueZeilen[i] = Werte.objektZuZeile(kopf, neu, tab, basisZeile);
      geaendert[i] = true;
      ergebnis.push({ alt: alt, neu: Werte.zeileZuObjekt(kopf, neueZeilen[i], tab), diff: d });
    });
    // Eindeutigkeit der geänderten Datensätze gegen den Bestand (im Speicher)
    (t.eindeutig || []).forEach(function (gruppe) {
      if (!ergebnis.some(function (e) { return e.diff.some(function (d) { return gruppe.indexOf(d.feld) >= 0; }); })) return;
      var gesehen = {};
      werte.forEach(function (z, i) {
        var o = Werte.zeileZuObjekt(kopf, neueZeilen[i] || z, tab);
        var k = gruppenSchluessel(gruppe, o);
        if (!k) return;
        if (gesehen[k]) {
          throw Fehler.fachlich('Diesen Eintrag gibt es bereits (gleiche Angaben bei: ' + gruppe.map(Werte.feldname).join(', ') + ').',
            gruppe.map(function (f) { return { feld: f, meldung: 'Bereits vergeben.' }; }));
        }
        gesehen[k] = true;
      });
    });
    var idx = Object.keys(geaendert).map(Number).sort(function (x, y) { return x - y; });
    if (!idx.length) return ergebnis;
    var laeufe = [];
    idx.forEach(function (i) {
      var l = laeufe[laeufe.length - 1];
      if (l && l.bis === i - 1) l.bis = i; else laeufe.push({ von: i, bis: i });
    });
    function zeileFuer(i) { return geaendert[i] ? neueZeilen[i] : formelschutzRoh(werte[i]); }
    if (viaApi) {
      var spEnde = spaltenBuchstabe(blk.spalten);
      idx.forEach(function (i) { werte[i] = neueZeilen[i]; });
      laeufe.forEach(function (l) {
        var blockA = [];
        for (var rA = l.von; rA <= l.bis; rA++) blockA.push(neueZeilen[rA]);
        apiMerke(tab, a1(tab, 'A' + (l.von + 2) + ':' + spEnde + (l.bis + 2)), blockA, l.bis + 2);
      });
      return ergebnis;
    }
    if (laeufe.length > 10) {
      var von = idx[0], bis = idx[idx.length - 1], block = [];
      for (var r = von; r <= bis; r++) block.push(zeileFuer(r));
      b.getRange(von + 2, 1, block.length, blk.spalten).setValues(block);
      sheetsAufrufe++;
    } else {
      laeufe.forEach(function (l) {
        var blockL = [];
        for (var r2 = l.von; r2 <= l.bis; r2++) blockL.push(zeileFuer(r2));
        b.getRange(l.von + 2, 1, blockL.length, blk.spalten).setValues(blockL);
        sheetsAufrufe++;
      });
    }
    return ergebnis;
  }

  /**
   * Entfernt Datensätze (Zeilen) über ihre ID – nur für das Löschkonzept (Stufe 3) und technische Bereinigung.
   * ids: eine ID oder eine Liste. Nur innerhalb von DB.mitSperre. Liefert die Anzahl entfernter Zeilen.
   * Zusammenhängende Zeilen werden mit einem deleteRows-Aufruf entfernt, von unten nach oben.
   */
  function entfernen(tab, ids) {
    nurInSperre('entfernen');
    var liste = Array.isArray(ids) ? ids : [ids];
    if (!liste.length) return 0;
    if (apiAktiv()) {
      if (apiPuffer.aenderungen.length) apiFlush();
      delete apiPuffer.tabs[tab];
    }
    vorratLeeren();
    var t = tabSchema(tab);
    if (!t.idSpalte) throw intern('Tab ' + tab + ' hat keine ID-Spalte');
    var b = blatt(tab);
    var kopf = kopfLesen(b);
    var sp = kopf.indexOf(t.idSpalte);
    var letzte = b.getLastRow();
    sheetsAufrufe++;
    if (sp < 0 || letzte < 2) return 0;
    var werte = b.getRange(2, sp + 1, letzte - 1, 1).getValues();
    sheetsAufrufe++;
    var gesucht = {};
    liste.forEach(function (i) { gesucht[String(i)] = true; });
    var zeilen = [];
    werte.forEach(function (w, i) { if (w[0] !== '' && gesucht[String(w[0])]) zeilen.push(i + 2); });
    var geloescht = zeilenEntfernen(b, zeilen);
    if (geloescht > 0) zeilenKarteVerwerfen(tab);
    return geloescht;
  }

  /** Entfernt Zeilen (1-basierte Nummern) – zusammenhängende Läufe je mit einem deleteRows, von unten nach oben. */
  function zeilenEntfernen(b, zeilen) {
    if (!zeilen.length) return 0;
    zeilen = zeilen.slice().sort(function (x, y) { return y - x; });
    // Sheets erlaubt nicht, alle nicht fixierten Zeilen zu löschen [A]: dann vorher eine leere Zeile anhängen.
    var max = b.getMaxRows();
    sheetsAufrufe++;
    if (zeilen.length >= max - 1) { b.insertRowsAfter(max, 1); sheetsAufrufe++; }
    var i = 0;
    while (i < zeilen.length) {
      var unten = zeilen[i], oben = unten;
      while (i + 1 < zeilen.length && zeilen[i + 1] === oben - 1) { i++; oben = zeilen[i]; }
      if (unten === oben) b.deleteRow(oben); else b.deleteRows(oben, unten - oben + 1);
      sheetsAufrufe++;
      i++;
    }
    vorratLeeren();
    return zeilen.length;
  }

  /** Für andere Module (Protokoll, Messung), die selbst auf ein Blatt zugreifen. */
  function zaehle(n) { sheetsAufrufe += (n || 1); }

  return {
    lese: lese,
    vorratLeeren: vorratLeeren,
    mitSperre: mitSperre,
    /** Nummer der gerade gehaltenen Sperre oder 0 (außerhalb von mitSperre). */
    sperre: function () { return gesperrt ? sperrNr : 0; },
    // Nach jedem Schreibzugriff ist der Vorrat veraltet → leeren (auch im Fehlerfall). Geschriebenes merken (Eindeutigkeit).
    einfuegen: function (tab, obj, ktx) {
      try { var neu = einfuegen(tab, obj, ktx); merkeEigene(tab, [neu]); return neu; } finally { vorratLeeren(); }
    },
    aktualisieren: function (tab, id, a, v, ktx) {
      try { var r = aktualisieren(tab, id, a, v, ktx); merkeEigene(tab, [r.neu]); return r; } finally { vorratLeeren(); }
    },
    neueId: function (tab) { try { return neueId(tab); } finally { vorratLeeren(); } },
    zaehlerWert: zaehlerWert,
    zaehlerSetzen: function (s, w, b) { try { return zaehlerSetzen(s, w, b); } finally { vorratLeeren(); } },
    konfigVergessen: konfigVergessen,
    einfuegenViele: function (tab, o, ktx) {
      try { var neu = einfuegenViele(tab, o, ktx); merkeEigene(tab, neu); return neu; } finally { vorratLeeren(); }
    },
    aktualisiereViele: function (tab, l, ktx) {
      try { var r = aktualisiereViele(tab, l, ktx); merkeEigene(tab, r.map(function (x) { return x.neu; })); return r; } finally { vorratLeeren(); }
    },
    entfernen: function (tab, ids) {
      try { var n = entfernen(tab, ids); merkeEigene(tab, [], Array.isArray(ids) ? ids : [ids]); return n; } finally { vorratLeeren(); }
    },
    zeilenEntfernen: function (b, zeilen) { nurInSperre('zeilenEntfernen'); try { return zeilenEntfernen(b, zeilen); } finally { vorratLeeren(); } },
    zaehler: zaehler,
    zaehlerZuruecksetzen: zaehlerZuruecksetzen,
    zaehle: zaehle,
    blatt: blatt,
    kopf: kopfLesen,
    anhaengen: anhaengen,
    /** Name der Datenbank-Datei (Testdaten: Schutz „TEST im Namen“). */
    dateiName: function () { sheetsAufrufe++; return datei().getName(); },
    jetzt: jetzt,
    /** Heutiges Datum als 'JJJJ-MM-TT' (Skript-Zeitzone). */
    heute: function () { return jetzt().slice(0, 10); }
  };
})();
