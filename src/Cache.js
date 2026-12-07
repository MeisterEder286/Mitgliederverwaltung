/**
 * Cache – große Objekte im CacheService ablegen (gzip, Base64, in Teilstücken).
 *
 * Zweck:      Der Snapshot ist größer als die 100 KB, die der CacheService je Eintrag erlaubt. Er wird deshalb
 *             als JSON gepackt (gzip), Base64-kodiert und in Teilstücke ≤ 90 KB zerlegt.
 * Datenquelle: CacheService.getScriptCache() – gemeinsam für alle Ausführungen dieses Skripts.
 * Wer darf was: nur Server-Code; der Inhalt verlässt den Server nie direkt.
 * Besonderheiten:
 *   - Generation: Jede Speicherung bekommt eine neue Generation; die Teile heißen <schluessel>:g<gen>:<i>,
 *     der Kopf <schluessel>:kopf = { generation, teile }. Der Kopf wird ZULETZT geschrieben. Ein Leser folgt
 *     immer dem Kopf und bekommt so nie eine Mischung aus alten und neuen Teilen. Fehlt ein Teil (der Cache
 *     darf Einträge jederzeit verwerfen), ist das Ergebnis null → der Aufrufer baut neu.
 *   - Höchstdauer im CacheService: 6 Stunden (21600 s).
 *   - [A]/[?] Annahmen zum Apps-Script-Verhalten: Utilities.gzip(blob) liefert einen Blob mit gzip-Daten,
 *     Utilities.ungzip(blob) kehrt das um (der Blob braucht dazu den Inhaltstyp application/x-gzip);
 *     Utilities.base64Encode(bytes)/base64Decode(text) arbeiten mit Byte-Arrays. putAll/getAll sind je
 *     ein Cache-Aufruf. Falls gzip in Produktion Probleme macht, kann PACKEN auf false gesetzt werden.
 *   - Cache-Fehler sind nie fatal: speichere() schluckt sie (Cache ist nur Beschleunigung), lade() liefert null.
 *   - speichereMehrteilig/ladeMehrteilig: mehrere benannte Einträge unter einem Kopf, nur geänderte werden neu
 *     gepackt (Snapshot: je Tabellenblatt – eine Speicherung packt nicht mehr den ganzen Bestand).
 */
var Cache = (function () {
  var TEIL_ZEICHEN = 90 * 1024;
  var MAX_SEKUNDEN = 21600;
  var NEU_PACKEN_AB_MS = 3 * 3600 * 1000;   // mehrteilig: ältere Einträge mit neu schreiben (Cache hält höchstens 6 h)
  var PACKEN = true;
  var PACKEN_AB_ZEICHEN = 4096;             // darunter spart unkomprimiertes JSON gzip/ungzip- und Base64-Aufrufe
  var vorrat = {};                          // Ausführungs-Vorrat aus vorladen() – spart get()-RPCs für benutzer/konfig/kopf

  function cache() { return CacheService.getScriptCache(); }

  /** Cache-Zugriff fürs Messwerk zählen und zeitlich erfassen (Abschnitt „cache“). */
  function miss(methode, fn) {
    return (typeof Messung !== 'undefined' && Messung.miss ? Messung.miss : function (a, i, f) { return f(); })('cache', { methode: methode }, fn);
  }

  /**
   * Lädt mehrere kleine Cache-Schlüssel mit EINEM getAll()-Aufruf vor (z. B. benutzer:v1, konfig:v1,
   * snapshot:basis:kopf zu Beginn von Api.ausfuehren). Leert vorher den Vorrat.
   */
  function vorladen(schluesselListe) {
    vorrat = {};
    if (!schluesselListe || !schluesselListe.length) return;
    try {
      var c = cache();
      var res = miss('getAll vorladen', function () { return c.getAll(schluesselListe); }) || {};
      schluesselListe.forEach(function (k) { vorrat[k] = typeof res[k] === 'string' ? res[k] : null; });
    } catch (e) { vorrat = {}; }
  }

  /** Liest einen Rohwert aus dem Vorrat oder direkt aus dem ScriptCache. */
  function rohGet(schluessel, methode) {
    if (Object.prototype.hasOwnProperty.call(vorrat, schluessel)) return vorrat[schluessel];
    var c = cache();
    var v = miss(methode || 'get', function () { return c.get(schluessel); });
    vorrat[schluessel] = typeof v === 'string' ? v : null;
    return vorrat[schluessel];
  }

  function rohMerke(schluessel, wert) {
    if (wert === undefined || wert === null) delete vorrat[schluessel];
    else vorrat[schluessel] = String(wert);
  }

  function vorratLeeren() { vorrat = {}; }

  function packe(objekt) {
    var json = JSON.stringify(objekt);
    if (!PACKEN || json.length < PACKEN_AB_ZEICHEN) return 'J' + json;
    var gz = Utilities.gzip(Utilities.newBlob(json, 'application/json'));
    return 'Z' + Utilities.base64Encode(gz.getBytes());
  }

  function entpacke(text) {
    if (text.charAt(0) === 'J') return JSON.parse(text.slice(1));
    var bytes = Utilities.base64Decode(text.slice(1));
    var json = Utilities.ungzip(Utilities.newBlob(bytes, 'application/x-gzip')).getDataAsString();
    return JSON.parse(json);
  }

  /** Legt ein Objekt ab. Liefert die Zahl der Teilstücke (0 bei Fehler). */
  function speichere(schluessel, objekt, sekunden) {
    try {
      var text = packe(objekt);
      var generation = Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
      var teile = {};
      var n = 0;
      for (var i = 0; i < text.length; i += TEIL_ZEICHEN) {
        teile[schluessel + ':g' + generation + ':' + n] = text.slice(i, i + TEIL_ZEICHEN);
        n++;
      }
      var dauer = Math.min(sekunden || MAX_SEKUNDEN, MAX_SEKUNDEN);
      var c = cache();
      miss('putAll', function () { c.putAll(teile, dauer); });
      var kopfJson = JSON.stringify({ generation: generation, teile: n });
      miss('put', function () { c.put(schluessel + ':kopf', kopfJson, dauer); });
      rohMerke(schluessel + ':kopf', kopfJson);
      return n;
    } catch (e) {
      console.warn('Cache.speichere(' + schluessel + ') fehlgeschlagen: ' + (e && e.message));
      // Den bisherigen Stand nicht weiter ausliefern – sonst sähen alle Leser bis zu 6 h die Fassung VOR der Änderung
      verwerfe(schluessel);
      return 0;
    }
  }

  /** Kopf vorhanden? (ein Cache-Aufruf, ohne die Teile zu laden) */
  function vorhanden(schluessel) {
    try { return !!rohGet(schluessel + ':kopf', 'get'); } catch (e) { return false; }
  }

  /** Lädt ein Objekt oder null (nicht vorhanden, Teil fehlt, defekt). */
  function lade(schluessel) {
    try {
      var c = cache();
      var kopfText = rohGet(schluessel + ':kopf', 'get');
      if (!kopfText) return null;
      var kopf = JSON.parse(kopfText);
      var namen = [];
      for (var i = 0; i < kopf.teile; i++) namen.push(schluessel + ':g' + kopf.generation + ':' + i);
      var teile = miss('getAll', function () { return c.getAll(namen); });
      var text = '';
      for (var j = 0; j < namen.length; j++) {
        if (typeof teile[namen[j]] !== 'string') return null;
        text += teile[namen[j]];
      }
      return entpacke(text);
    } catch (e) {
      console.warn('Cache.lade(' + schluessel + ') fehlgeschlagen: ' + (e && e.message));
      return null;
    }
  }

  /** Macht den Eintrag ungültig (Kopf entfernen genügt; die Teile verfallen von selbst). */
  function verwerfe(schluessel) {
    rohMerke(schluessel + ':kopf', null);
    try { cache().remove(schluessel + ':kopf'); } catch (e) { /* nichts zu tun */ }
  }

  function neueGeneration() { return Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36); }

  /**
   * Mehrteilig: mehrere benannte Objekte (z. B. je Tabellenblatt) unter EINEM Kopf. Nur geänderte Einträge werden neu
   * gepackt; unveränderte verweisen auf die Teile des bisherigen Kopfs (vorher). Einträge, deren Teile älter als
   * NEU_PACKEN_AB_MS sind, werden trotzdem neu geschrieben, damit sie nicht vor dem Kopf aus dem Cache verfallen.
   *   daten:     kleines Objekt, steht direkt im Kopf
   *   eintraege: { name: objekt }
   *   vorher:    Kopf aus ladeMehrteilig (oder null)
   *   geaendert: [namen] – null = alle neu packen
   * Liefert den neuen Kopf oder null bei Fehler (dann bleibt der alte Kopf – der Aufrufer sollte verwerfen).
   */
  function speichereMehrteilig(schluessel, daten, eintraege, vorher, geaendert, sekunden) {
    try {
      var jetzt = Date.now();
      var dauer = Math.min(sekunden || MAX_SEKUNDEN, MAX_SEKUNDEN);
      var verweise = {}, schreiben = {}, n = 0;
      Object.keys(eintraege).forEach(function (name) {
        var alt = vorher && vorher.eintraege && vorher.eintraege[name];
        if (alt && geaendert && geaendert.indexOf(name) < 0 && jetzt - (alt.am || 0) < NEU_PACKEN_AB_MS) {
          verweise[name] = alt;
          return;
        }
        var text = packe(eintraege[name]);
        var gen = neueGeneration(), teile = 0;
        for (var i = 0; i < text.length; i += TEIL_ZEICHEN) {
          schreiben[schluessel + ':' + name + ':g' + gen + ':' + teile] = text.slice(i, i + TEIL_ZEICHEN);
          teile++;
          n++;
        }
        verweise[name] = { generation: gen, teile: teile, am: jetzt };
      });
      var c = cache();
      if (n) miss('putAll', function () { c.putAll(schreiben, dauer); });
      var kopf = { mehrteilig: true, daten: daten, eintraege: verweise };
      var kopfJson = JSON.stringify(kopf);
      miss('put', function () { c.put(schluessel + ':kopf', kopfJson, dauer); });
      rohMerke(schluessel + ':kopf', kopfJson);
      return kopf;
    } catch (e) {
      console.warn('Cache.speichereMehrteilig(' + schluessel + ') fehlgeschlagen: ' + (e && e.message));
      return null;
    }
  }

  /**
   * Lädt { daten, eintraege: { name: objekt }, kopf } oder null (fehlt, Teil fehlt, altes Format, defekt).
   * nurEintraege (optional): [namen] – lädt und entpackt nur diese Einträge statt aller.
   */
  function ladeMehrteilig(schluessel, nurEintraege) {
    try {
      var c = cache();
      var kopfText = rohGet(schluessel + ':kopf', 'get');
      if (!kopfText) return null;
      var kopf = JSON.parse(kopfText);
      if (!kopf.mehrteilig) return null;
      var namenListe = nurEintraege
        ? nurEintraege.filter(function (name) { return Object.prototype.hasOwnProperty.call(kopf.eintraege, name); })
        : Object.keys(kopf.eintraege);
      var namen = [];
      namenListe.forEach(function (name) {
        var e = kopf.eintraege[name];
        for (var i = 0; i < e.teile; i++) namen.push(schluessel + ':' + name + ':g' + e.generation + ':' + i);
      });
      var teile = namen.length ? miss('getAll', function () { return c.getAll(namen); }) : {};
      var eintraege = {};
      for (var j = 0; j < namenListe.length; j++) {
        var name = namenListe[j], e2 = kopf.eintraege[name], text = '';
        for (var k = 0; k < e2.teile; k++) {
          var t = teile[schluessel + ':' + name + ':g' + e2.generation + ':' + k];
          if (typeof t !== 'string') return null;
          text += t;
        }
        eintraege[name] = entpacke(text);
      }
      return { daten: kopf.daten, eintraege: eintraege, kopf: kopf };
    } catch (e) {
      console.warn('Cache.ladeMehrteilig(' + schluessel + ') fehlgeschlagen: ' + (e && e.message));
      return null;
    }
  }

  return {
    speichere: speichere, lade: lade, vorhanden: vorhanden, verwerfe: verwerfe,
    speichereMehrteilig: speichereMehrteilig, ladeMehrteilig: ladeMehrteilig,
    vorladen: vorladen, rohGet: rohGet, rohMerke: rohMerke, vorratLeeren: vorratLeeren
  };
})();
