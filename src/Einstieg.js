/**
 * Einstieg – alle öffentlich erreichbaren Funktionen der WebApp an einer Stelle.
 *
 * Zweck:      doGet liefert die Oberfläche aus; die api…-Funktionen sind die einzigen Ziele für
 *             google.script.run aus dem Browser. Dazu Funktionen für den Eigentümer im Editor (setup,
 *             triggerEinrichten) und der Zeit-Trigger messungSchreiben.
 * Datenquelle: über DB, Konfig, Messung – nie direkt.
 * Wer darf was:
 *   - Jede api…-Funktion läuft durch Api.ausfuehren(name, aktion, fn). Das prüft die Rolle des Aufrufers
 *     gegen den Tab Benutzer (Sicherheitsregel A2) – auch wenn jemand die Funktion aus der Browser-Konsole
 *     direkt aufruft. Welche Rolle welche Aktion darf, steht in src/lib/rechte.js.
 *   - setup, triggerEinrichten und messungSchreiben dürfen nur im Kontext des Funktionskontos laufen
 *     (Zugriff.nurFunktionskonto) – also im Editor oder als Trigger, nicht aus dem Browser eines Nutzers.
 * Besonderheiten:
 *   - Neue öffentliche Funktionen IMMER hier anlegen und IMMER über Api.ausfuehren. Alles, was nicht
 *     öffentlich sein soll, endet auf „_“ (Apps Script blendet solche Funktionen für google.script.run aus).
 *   - Startdaten werden je nach _Konfig.snapshot_einbetten direkt in die Seite eingebettet (spart einen
 *     Server-Aufruf) oder vom Browser über apiStart nachgeladen – schaltbar, damit beides messbar ist.
 *   - Startdaten NIE über ein Scriptlet ausgeben: template.evaluate() braucht dafür bei rund 1 MB etwa 8 s. doGet setzt
 *     sie deshalb erst in die fertige Seite ein (gemessen 12/2026, docs/LEISTUNG.md).
 *   - Kein setXFrameOptionsMode(ALLOWALL): Die Homepage leitet per Redirect weiter, kein iFrame (B3).
 *   - Fehlerseiten sind bewusst nichtssagend (A9); Details stehen nur im Ausführungsprotokoll.
 */

/** Globales Objekt (Top-Level-this) – für apiMessen, um eine api…-Funktion über ihren Namen zu finden. */
var GLOBAL_ = this;

/**
 * Ansichten der Oberfläche und die jeweils nötige Berechtigung (null = für alle aktiven Benutzer).
 * doGet() bindet nur die Ansichten ein, die der Aufrufer laut seiner Rolle nutzen darf – reduziert die
 * Initial-Payload (z. B. für Abteilungs- und Jugendleitung um > 300 KB).
 */
var ANSICHTEN_ = [
  ['client/ansicht_start', null],
  ['client/ansicht_dashboard', 'dashboard_lesen'],
  ['client/ansicht_mitglieder', 'mitglied_lesen'],
  ['client/ansicht_mitglied_neu', 'mitglied_anlegen'],
  ['client/ansicht_beitritt', 'mitglied_anlegen'],
  ['client/ansicht_funktionen', 'mitglied_lesen'],
  ['client/ansicht_finanzen', 'konto_lesen'],
  ['client/ansicht_nachweise', 'qualifikation_lesen'],
  ['client/ansicht_ehrungen', 'ehrung_bearbeiten'],
  ['client/ansicht_berichte', 'export'],
  ['client/ansicht_datenschutz', 'protokoll_lesen'],
  ['client/ansicht_verwaltung', 'stammdaten_bearbeiten'],
  ['client/ansicht_familien', 'konto_lesen'],
  ['client/ansicht_korrespondenz', 'anschreiben_erstellen'],
  ['client/ansicht_auswertungen', 'export'],
  ['client/ansicht_notizen', 'notiz_lesen'],
  ['client/ansicht_messwerte', 'messung_lesen']
];

function AnsichtenHtml_(aktionen) {
  var erlaubt = ANSICHTEN_.filter(function (a) { return !a[1] || !aktionen || aktionen.indexOf(a[1]) >= 0; });
  // Build-Artefakt (tools/build.js): alle Ansichten in einer Datei spart 15 HtmlService-Aufrufe bei Vorstand/MV.
  if (erlaubt.length === ANSICHTEN_.length) {
    try { return include_('client/ansichten_alle'); } catch (e) { /* ungebündelter src/-Stand → einzeln laden */ }
  }
  return erlaubt.map(function (a) { return include_(a[0]); }).join('\n');
}

/** Platzhalter im Block #startdaten; doGet ersetzt ihn nach dem Auswerten der Vorlage durch das JSON. */
var STARTDATEN_MARKE_ = '@@STARTDATEN@@';

/**
 * Liefert die Oberfläche aus. Mit ?messen=1 hängt das Messwerk einen Bericht an – nur für Rollen mit messung_lesen
 * (Api.ausfuehren prüft das); er steht dann als <script type="application/json" id="mess-start"> in der Seite.
 */
function doGet(e) {
  var messen = !!(e && e.parameter && e.parameter.messen === '1');
  if (messen) Messung.diagnoseAnfordern();
  var benutzerAktionen = null;
  var antwort = Api.ausfuehren('doGet', 'start', function (ktx) {
    benutzerAktionen = ktx.aktionen;
    return Konfig.wert('snapshot_einbetten') === 'ja' ? Startdaten_(ktx) : null;
  }, { ohneKopie: true });
  if (!antwort || !antwort.ok) {
    return KeinZugang_(antwort && antwort.fehler && antwort.fehler.art);
  }
  var t0 = Date.now();
  var t = HtmlService.createTemplateFromFile('client/index');
  t.startdatenJson = antwort.daten ? STARTDATEN_MARKE_ : '';   // Daten nie durch die Vorlage (siehe Kopfkommentar)
  t.ansichtenHtml = AnsichtenHtml_(benutzerAktionen);
  var ausgabe = t.evaluate();
  if (antwort.daten) {
    var json = JsonEinbetten_(antwort.daten);
    // Ersetzung als Funktion: „$&“ o. Ä. in den Daten bleibt wörtlich. Die Marke steht vor allen Skripten, also trifft die erste.
    ausgabe = HtmlService.createHtmlOutput(ausgabe.getContent().replace(STARTDATEN_MARKE_, function () { return json; }));
  }
  var seite = Seite_(ausgabe);
  if (antwort._mess) {
    antwort._mess.seite_ms = Date.now() - t0;   // Vorlage auswerten (alle client/*.html einbinden) und Startdaten einsetzen
    seite.append('<script type="application/json" id="mess-start">' + JsonEinbetten_(antwort._mess) + '</script>');
  }
  return seite;
}

/** Titel und Viewport für jede ausgelieferte Seite (mobile-first, B7). */
function Seite_(ausgabe) {
  return ausgabe
    .setTitle('Mitgliederverwaltung TSV Ergoldsbach')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/**
 * Startdaten für den Browser – nur, was die Rolle sehen darf: Benutzer, Rechte, unkritische Einstellungen und
 * der rollenbeschnittene Snapshot (Bereich Kern, Spaltenform – Snapshot.fuerClient). Abteilungen kommen aus dem Snapshot (kein eigener Lesezugriff).
 */
function Startdaten_(ktx) {
  var snapshot = Snapshot.fuerClient(ktx, ['kern']);   // nur Kern; weitere Bereiche lädt der Browser bei Bedarf
  var abt = snapshot.listen.abteilungen || { k: [], z: [] };
  var k = Konfig.alle();
  var konfig = {};
  ['beitragsjahr', 'jugend_bis_alter', 'ehrung_zaehlweise', 'ehrung_stichtag', 'funktionsjubilaeum_zaehlweise',
    'mandat_verfall_monate', 'sepa_faelligkeit'].forEach(function (s) { konfig[s] = k[s] === undefined ? null : k[s]; });
  return {
    benutzer: {
      name: ktx.name || ktx.email,
      email: ktx.email,
      rollen: ktx.rollen,
      abteilungen: ktx.abteilungen
    },
    aktionen: ktx.aktionen,
    sicht: ktx.sicht,
    heute: DB.heute(),
    konfig: konfig,
    beitragsjahr: konfig.beitragsjahr,
    impressum_url: k.impressum_url || null,
    datenschutz_url: k.datenschutz_url || null,
    abteilungen: abt.z.map(function (z) {
      return { id: z[abt.k.indexOf('abteilung_id')], bezeichnung: z[abt.k.indexOf('bezeichnung')], aktiv: z[abt.k.indexOf('aktiv')] };
    }),
    snapshot: snapshot,
    felder: FelderFuerClient_(ktx),
    listen: Schema.LISTEN,
    erzeugt: DB.jetzt()
  };
}

/**
 * Feldkatalog für Formulare im Browser: je Tab nur die Spalten, deren Sichtklasse die Rolle sieht
 * ({ name, typ, pflicht, liste, sicht }). Tabs ohne sichtbare Fachspalte fehlen ganz.
 */
function FelderFuerClient_(ktx) {
  var aus = {};
  Object.keys(Schema.TABELLEN).forEach(function (tab) {
    var sichtbar = Rechte.sichtbareSpalten(ktx, tab);
    if (!sichtbar.length) return;
    aus[tab] = Schema.TABELLEN[tab].spalten.filter(function (s) { return sichtbar.indexOf(s.name) >= 0; });
  });
  return aus;
}

/** JSON so aufbereiten, dass es gefahrlos in <script type="application/json"> steht. */
function JsonEinbetten_(daten) {
  return JSON.stringify(daten)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/** Generische Seite ohne Details – bei fehlender Berechtigung und bei internen Fehlern. */
function KeinZugang_(art) {
  var t = HtmlService.createTemplateFromFile('client/kein_zugang');
  t.zugriff = art === 'zugriff';
  t.impressumUrl = '';
  t.datenschutzUrl = '';
  try {
    t.impressumUrl = Konfig.wert('impressum_url') || '';
    t.datenschutzUrl = Konfig.wert('datenschutz_url') || '';
  } catch (err) {
    console.error('KeinZugang_: Konfig nicht lesbar', err);
  }
  return Seite_(t.evaluate());
}

/** Bindet eine HTML-Datei (z. B. client/stil) in ein Template ein. */
function include_(name) {
  return HtmlService.createHtmlOutputFromFile(name).getContent();
}

// ---------------------------------------------------------------------------------------------
// Aufrufe aus dem Browser (google.script.run)
// ---------------------------------------------------------------------------------------------

/** Startdaten nachladen (wenn nicht eingebettet). */
function apiStart() {
  return Api.ausfuehren('apiStart', 'start', function (ktx) { return Startdaten_(ktx); });
}

/** Leerer Aufruf zum Messen des reinen Round-Trip-Overheads. */
function apiPing() {
  return Api.ausfuehren('apiPing', 'start', function () { return { pong: true }; });
}

/** Nachlauf nach einem Schreibaufruf (vom Browser still angestoßen): wartende Protokolleinträge ins Blatt übertragen. */
function apiNachlauf() {
  return Api.ausfuehren('apiNachlauf', 'start', function () { return { eintraege: Protokoll.nachtragen() }; });
}

/**
 * Messwerk: ruft die öffentliche Funktion `name` mit `args` auf und fordert dabei den Messbericht (_mess) an.
 * Keine neue Angriffsfläche: Es lassen sich nur api…-Funktionen aufrufen, die ohnehin öffentlich sind; jede prüft
 * ihre eigene Aktion. Den Bericht hängt Api.ausfuehren nur für Rollen mit messung_lesen an – alle anderen bekommen
 * die gewöhnliche Antwort.
 */
function apiMessen(name, args) {
  var n = String(name || '');
  if (!/^api[A-Z][A-Za-z0-9]*$/.test(n) || n === 'apiMessen' || typeof GLOBAL_[n] !== 'function') {
    return Api.ausfuehren('apiMessen', 'start', function () {
      throw Fehler.fachlich('Unbekannte Funktion.');
    });
  }
  Messung.diagnoseAnfordern();
  try {
    return GLOBAL_[n].apply(null, Array.isArray(args) ? args : []);
  } finally {
    Messung.diagnoseUebernehmen();   // nie über diesen Aufruf hinaus gelten lassen
  }
}

/** Auswertung der Server-Messwerte für die Admin-Ansicht. */
function apiMessungen() {
  return Api.ausfuehren('apiMessungen', 'messung_lesen', function () { return Messung.auswertung(); });
}

/** Nimmt die im Browser gemessenen Zeiten gebündelt entgegen (höchstens 200 je Aufruf). */
function apiClientMessungen(liste) {
  return Api.ausfuehren('apiClientMessungen', 'start', function () {
    Messung.clientWerte(Array.isArray(liste) ? liste.slice(0, 200) : []);
    return true;
  });
}

// ---------------------------------------------------------------------------------------------
// Nur für das Funktionskonto: im Apps-Script-Editor ausführen bzw. als Trigger
// ---------------------------------------------------------------------------------------------

/** Richtet die Datenbank-Tabelle ein bzw. bringt sie auf den Stand des Datenmodells. */
function setup() {
  Zugriff.nurFunktionskonto();
  return Setup.ausfuehren();
}

/** Legt in der Eingangstabelle (Script Property EINGANG_ID) den Tab „Eingang“ an bzw. ergänzt fehlende Spalten. */
function eingangEinrichten() {
  Zugriff.nurFunktionskonto();
  return BeitrittModul.eingangEinrichten();
}

/** Legt den stündlichen Trigger zum Wegschreiben der Messwerte an (vorhandene werden ersetzt). */
function triggerEinrichten() {
  Zugriff.nurFunktionskonto();
  // Vorhandene Trigger dieser Funktionen erst entfernen – so entstehen bei wiederholtem Aufruf keine Doppelten.
  var verwaltet = ['messungSchreiben', 'wartungNachts', 'wartungFortsetzen', 'snapshotWarmhalten', 'protokollBereinigenTrigger', 'protokollNachtragen'];
  ScriptApp.getProjectTriggers().forEach(function (tr) {
    if (verwaltet.indexOf(tr.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(tr);
  });
  ScriptApp.newTrigger('messungSchreiben').timeBased().everyHours(1).create();
  // Nächtliche Pflege (Status-Cache, Fristen, Löschbarkeit, Protokoll-Bereinigung am Monatsersten, Messwerte, Snapshot)
  ScriptApp.newTrigger('wartungNachts').timeBased().everyDays(1).atHour(2).inTimezone('Europe/Berlin').create();
  // Immer anlegen: snapshotWarmhalten prüft _Konfig.cache_warmhalten selbst – Umschalten braucht so kein neues triggerEinrichten.
  ScriptApp.newTrigger('snapshotWarmhalten').timeBased().everyHours(1).create();
  // Sicherheitsnetz für nachgelagerte Protokolleinträge (normalerweise überträgt sie apiNachlauf sofort)
  ScriptApp.newTrigger('protokollNachtragen').timeBased().everyMinutes(5).create();
  var text = 'Trigger eingerichtet: messungSchreiben (stündlich), wartungNachts (täglich gegen 02:00), ' +
    'snapshotWarmhalten (stündlich, wirkt nur bei cache_warmhalten = ja), protokollNachtragen (alle 5 Minuten).';
  console.log(text);
  return text;
}

/** Zeit-Trigger: gepufferte Messwerte nach _Messung schreiben. */
function messungSchreiben() {
  try {
    Zugriff.nurFunktionskonto();
    Messung.schreibePuffer();
  } catch (err) {
    console.error('messungSchreiben fehlgeschlagen', err);
  }
}

/** Zeit-Trigger (alle 5 Minuten): wartende Protokolleinträge ins Blatt übertragen, falls kein Browser-Nachlauf kam. */
function protokollNachtragen() {
  try {
    Zugriff.nurFunktionskonto();
    Protokoll.nachtragen();
  } catch (err) {
    console.error('protokollNachtragen fehlgeschlagen', err);
  }
}
