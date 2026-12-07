/**
 * Tests für Api.ausfuehren, Zugriff, Protokoll und Messung mit kleinen Stubs
 * (unabhängig von den Fakes in test/hilfe/gas-fakes.js).
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { ladeProjekt, rein } = require('./hilfe/projekt');

/** Minimaler Script-Cache. */
function fakeCache() {
  const m = new Map();
  return { get: k => (m.has(k) ? m.get(k) : null), put: (k, v) => m.set(k, v), remove: k => m.delete(k), _m: m };
}

/** Minimales Blatt mit Kopfzeile. */
function fakeBlatt(kopf) {
  const daten = [kopf.slice()];
  return {
    daten,
    getLastRow: () => daten.length,
    getLastColumn: () => kopf.length,
    getRange: (r, c, nr, nc) => ({
      getValues: () => daten.slice(r - 1, r - 1 + nr).map(z => z.slice(c - 1, c - 1 + nc)),
      setValues: (werte) => { werte.forEach((z, i) => { daten[r - 1 + i] = z.slice(); }); }
    })
  };
}

const PROTOKOLL_KOPF = ['protokoll_id', 'zeitpunkt', 'benutzer_email', 'aktion', 'tabelle', 'datensatz_id',
  'feld', 'alt_wert', 'neu_wert', 'kommentar', 'bereinigt_am'];

function umgebung({ email = 'al@tsv.de', effektiv = 'owner@tsv.de', benutzer } = {}) {
  const cache = fakeCache();
  const protokoll = fakeBlatt(PROTOKOLL_KOPF);
  const messungBlatt = fakeBlatt(['zeitpunkt', 'funktion', 'rolle', 'dauer_ms', 'sheets_aufrufe', 'cache', 'client_ms', 'ok']);
  let sheets = 0, leseAufrufe = 0;
  const g = ladeProjekt({
    Session: { getActiveUser: () => ({ getEmail: () => email }), getEffectiveUser: () => ({ getEmail: () => effektiv }) },
    CacheService: { getScriptCache: () => cache }
  });
  g.DB = {
    lese: (tabs) => {
      leseAufrufe++; sheets++;
      if (!tabs.includes('Benutzer')) return { _Messung: [] };
      const bListe = benutzer || [{ benutzer_id: 1, email: 'al@tsv.de', rolle: 'Abteilungsleiter', abteilung_id: 1, aktiv: true }];
      const bOut = bListe.map((b, i) => ({ benutzer_id: b.benutzer_id || (i + 1), email: b.email, name: b.name || null, aktiv: b.aktiv }));
      const rOut = bListe.map((b, i) => ({ benutzerrolle_id: i + 1, benutzer_id: b.benutzer_id || (i + 1), rolle: b.rolle, abteilung_id: b.abteilung_id || null, aktiv: b.aktiv }));
      return { Benutzer: bOut, Benutzerrolle: rOut };
    },
    blatt: (tab) => (tab === '_Protokoll' ? protokoll : messungBlatt),
    kopf: (b) => { sheets += 2; return b.getRange(1, 1, 1, b.getLastColumn()).getValues()[0].map(String); },
    jetzt: () => '2026-10-25T12:00:00',
    zaehler: () => ({ sheets }),
    zaehlerZuruecksetzen: () => { sheets = 0; },
    zaehle: (n) => { sheets += n || 1; },
    mitSperre: (fn) => fn(),
    anhaengen: (b, zeilen, letzte) => {
      if (letzte === undefined) letzte = b.getLastRow();
      b.getRange(letzte + 1, 1, zeilen.length, zeilen[0].length).setValues(zeilen); sheets++;
    }
  };
  g.Werte = g.Werte && g.Werte.zuSerial ? g.Werte : { zuSerial: () => 46320.5 };
  g.Konfig = { wert: () => null };
  return { g, cache, protokoll, messungBlatt, leseAufrufe: () => leseAufrufe };
}

test('erfolgreicher Aufruf liefert ok, Daten und Messung', () => {
  const { g } = umgebung();
  const a = g.Api.ausfuehren('apiTest', 'start', (ktx) => ({ rollen: ktx.rollen, wann: new Date(0) }));
  assert.equal(a.ok, true);
  assert.deepEqual(rein(a.daten.rollen), ['Abteilungsleiter']);
  assert.equal(typeof a.daten.wann, 'string', 'Date wird serialisiert');
  assert.equal(typeof a.messung.server_ms, 'number');
  assert.equal(a.messung.sheets, 1);
});

test('Benutzer werden gecacht: zweiter Aufruf liest die Tabelle nicht erneut', () => {
  const u = umgebung();
  u.g.Api.ausfuehren('a', 'start', () => 1);
  u.g.Api.ausfuehren('a', 'start', () => 1);
  assert.equal(u.leseAufrufe(), 1);
  u.g.Zugriff.vergessen();
  u.g.Api.ausfuehren('a', 'start', () => 1);
  assert.equal(u.leseAufrufe(), 2);
});

test('fehlende Berechtigung → art zugriff, generische Meldung, Protokolleintrag abgewiesen', () => {
  const u = umgebung();
  let ausgefuehrt = false;
  const a = u.g.Api.ausfuehren('apiKonto', 'konto_lesen', () => { ausgefuehrt = true; });
  assert.equal(ausgefuehrt, false);
  assert.deepEqual(rein(a.fehler), { art: 'zugriff', meldung: 'Kein Zugriff.' });
  assert.ok(a.messung);
  const z = u.protokoll.daten[1];
  assert.equal(z[0], 1);
  assert.equal(z[2], 'al@tsv.de');
  assert.equal(z[3], 'abgewiesen');
  assert.equal(z[9], 'konto_lesen');
});

test('leere E-Mail wird abgewiesen', () => {
  const u = umgebung({ email: '' });
  const a = u.g.Api.ausfuehren('apiStart', 'start', () => 1);
  assert.equal(a.fehler.art, 'zugriff');
  assert.equal(u.protokoll.daten[1][2], '(unbekannt)');
});

test('Abweisung bleibt bestehen, auch wenn das Protokoll nicht schreibbar ist', () => {
  const u = umgebung({ email: 'fremd@tsv.de' });
  u.g.DB.blatt = () => { throw new Error('Tabelle weg'); };
  const orig = console.error; console.error = () => {};
  try {
    const a = u.g.Api.ausfuehren('apiStart', 'start', () => 1);
    assert.equal(a.fehler.art, 'zugriff');
  } finally { console.error = orig; }
});

test('fachliche Fehler und Konflikte werden mit ihrer Meldung durchgereicht', () => {
  const { g } = umgebung();
  const f = g.Api.ausfuehren('x', 'start', () => { throw g.Fehler.fachlich('Mitgliedsnummer ist schon vergeben.'); });
  assert.deepEqual(rein(f.fehler), { art: 'fachlich', meldung: 'Mitgliedsnummer ist schon vergeben.' });
  const k = g.Api.ausfuehren('x', 'start', () => { throw g.Fehler.konflikt({ mitglied_id: 1, version: 4 }); });
  assert.equal(k.fehler.art, 'konflikt');
  assert.strictEqual(k.fehler.aktuell, undefined, 'kein ungeschnittener Datensatz an den Browser (Befund H2)');
});

test('interne Fehler: generische Meldung mit Nr., keine Interna; Details nur im Log', () => {
  const { g } = umgebung();
  const log = [];
  const orig = console.error; console.error = (m) => log.push(m);
  let a;
  try {
    a = g.Api.ausfuehren('apiGeheim', 'start', () => { throw new TypeError("Cannot read 'iban' of Beitragskonto"); });
  } finally { console.error = orig; }
  assert.equal(a.fehler.art, 'intern');
  assert.match(a.fehler.meldung, /^Es ist ein Fehler aufgetreten\. .*Fehler-Nr\. [A-Z0-9]+\)\.$/);
  const text = JSON.stringify(a);
  assert.ok(!/iban|Beitragskonto|TypeError|at /.test(text), 'keine Interna in der Antwort: ' + text);
  assert.ok(log[0].includes(a.fehler.nr) && log[0].includes('Beitragskonto'));
});

test('interne Fehler landen mit Nr., Meldung und Code-Stelle im _Protokoll (aktion „fehler“)', () => {
  const { g, protokoll } = umgebung();
  const orig = console.error; console.error = () => {};
  let a;
  try {
    a = g.Api.ausfuehren('apiNachweiseErfassen', 'start', function kaputt() { throw new TypeError('x ist undefined'); });
  } finally { console.error = orig; }
  const zeile = Object.fromEntries(PROTOKOLL_KOPF.map((k, i) => [k, protokoll.daten.at(-1)[i]]));
  assert.equal(zeile.aktion, 'fehler');
  assert.equal(zeile.tabelle, 'apiNachweiseErfassen');
  assert.equal(zeile.datensatz_id, a.fehler.nr);
  assert.equal(zeile.benutzer_email, 'al@tsv.de');
  assert.match(zeile.kommentar, /^x ist undefined \| kaputt /);
  assert.ok(g.Schema.LISTEN.protokoll_aktion.includes('fehler'));
});

test('interne Fehler: Details nur für Rollen mit messung_lesen (Verwaltung), sonst nicht', () => {
  const orig = console.error; console.error = () => {};
  try {
    const mv = umgebung({ email: 'mv@tsv.de', benutzer: [{ email: 'mv@tsv.de', rolle: 'Mitgliederverwalter', aktiv: true }] });
    const a = mv.g.Api.ausfuehren('apiX', 'start', function kaputt() { throw new TypeError('Qualifikation fehlt'); });
    assert.match(a.fehler.detail, /^Qualifikation fehlt \| kaputt /);
    const al = umgebung();
    const b = al.g.Api.ausfuehren('apiX', 'start', () => { throw new TypeError('Qualifikation fehlt'); });
    assert.strictEqual(b.fehler.detail, undefined);
  } finally { console.error = orig; }
});

test('Messung wird auch bei Fehlern beendet und gepuffert', () => {
  const u = umgebung();
  const orig = console.error; console.error = () => {};
  try { u.g.Api.ausfuehren('apiKaputt', 'start', () => { throw new Error('x'); }); } finally { console.error = orig; }
  const puffer = JSON.parse(u.cache.get('messung:puffer'));
  assert.equal(puffer.length, 1);
  assert.equal(puffer[0].funktion, 'apiKaputt');
  assert.equal(puffer[0].ok, false);
  assert.equal(puffer[0].rolle, 'Abteilungsleiter');
  assert.ok(!JSON.stringify(puffer).includes('@'), 'keine E-Mail im Messwert');
});

test('Messung: Puffer wird begrenzt, Client-Werte geprüft, Puffer wird nach _Messung geschrieben', () => {
  const u = umgebung();
  u.g.Konfig = { wert: () => '3' };
  for (let i = 0; i < 5; i++) u.g.Messung.ende(u.g.Messung.start('f' + i), { ok: true });
  let puffer = JSON.parse(u.cache.get('messung:puffer'));
  assert.deepEqual(puffer.map(p => p.funktion), ['f2', 'f3', 'f4']);
  u.g.Konfig = { wert: () => null };
  const n = u.g.Messung.clientWerte([{ name: 'apiStart', client_ms: 812.4 }, { name: '<script>', client_ms: 1 },
    { name: 'apiPing', client_ms: 'x' }, null]);
  assert.equal(n, 1);
  assert.equal(u.g.Messung.schreibePuffer(), 4);
  assert.equal(u.messungBlatt.daten.length, 5);
  const letzte = u.messungBlatt.daten[4];
  assert.equal(letzte[1], 'apiStart');
  assert.equal(letzte[6], 812);
  assert.equal(letzte[7], 'ja');
  assert.deepEqual(JSON.parse(u.cache.get('messung:puffer')), []);
});

test('Messung: Cache-Fehler lassen den Aufruf nicht scheitern', () => {
  const u = umgebung();
  u.g.Zugriff.pruefe('start'); // füllt nichts Kritisches
  const kaputt = { get: () => { throw new Error('Cache'); }, put: () => { throw new Error('Cache'); }, remove() {} };
  u.g.CacheService = { getScriptCache: () => kaputt };
  const a = u.g.Api.ausfuehren('apiStart', 'start', () => 42);
  assert.equal(a.ok, true);
  assert.equal(a.daten, 42);
});

test('Protokoll: fortlaufende IDs, ein Schreibzugriff, Kürzung und Formelschutz', () => {
  const u = umgebung();
  const ktx = { email: 'mv@tsv.de' };
  u.g.Protokoll.schreibe(ktx, [{ aktion: 'angelegt', tabelle: 'Mitglied', datensatz_id: 5 }]);
  u.g.Protokoll.schreibe(ktx, u.g.Protokoll.ausDiff('Mitglied', 5, [
    { feld: 'bemerkung', alt: '=HYPERLINK("x")', neu: 'a'.repeat(800) },
    { feld: 'ort', alt: null, neu: 'Ergoldsbach' }
  ]));
  const d = u.protokoll.daten;
  assert.deepEqual(d.slice(1).map(z => z[0]), [1, 2, 3]);
  assert.equal(d[2][3], 'geändert');
  assert.equal(d[2][6], 'bemerkung');
  assert.equal(d[2][7], '\'=HYPERLINK("x")');
  assert.equal(d[2][8].length, 500);
  assert.equal(d[3][7], '');
  assert.equal(u.g.Protokoll.schreibe(ktx, []), 0);
});

test('A-09 (H5): Protokoll maskiert IBAN, iban_vorher und BIC automatisch', () => {
  const u = umgebung();
  const ktx = { email: 'mv@tsv.de' };
  u.g.Protokoll.schreibe(ktx, u.g.Protokoll.ausDiff('Beitragskonto', 7, [
    { feld: 'iban', alt: 'DE89370400440532013000', neu: 'DE22740500000012345678' },
    { feld: 'iban_vorher', alt: null, neu: 'DE89370400440532013000' },
    { feld: 'bic', alt: 'COBADEFFXXX', neu: 'BYLADEM1ERG' }
  ]));
  const d = u.protokoll.daten.slice(1);
  assert.equal(d[0][7], 'DE89 •••• •••• 3000');
  assert.equal(d[0][8], 'DE22 •••• •••• 5678');
  assert.equal(d[1][8], 'DE89 •••• •••• 3000');
  assert.equal(d[2][7], '••••');
  assert.equal(d[2][8], '••••');
  assert.ok(!JSON.stringify(d).includes('37040044053201'), 'keine Klartext-IBAN im Protokoll');
  assert.ok(!JSON.stringify(d).includes('COBADEFFXXX'), 'kein Klartext-BIC im Protokoll');
});

test('A-10: protokoll_id bleibt nach Entfernen alter Zeilen über _Konfig.protokoll_id_naechste streng monoton steigend', () => {
  const { erzeugeFakes } = require('./hilfe/gas-fakes');
  const { erzeugeVerein } = require('./daten/generator');
  const f = erzeugeFakes({ tabs: erzeugeVerein({ mitglieder: 10 }).tabs, email: 'verwaltung@tsv-ergoldsbach.de', eigentuemer: 'verwaltung@tsv-ergoldsbach.de' });
  const g = ladeProjekt(Object.assign({}, f.globale, { __protokollNachgelagert: true }));
  const ktx = { email: 'verwaltung@tsv-ergoldsbach.de' };

  // 3 Einträge nachgelagert schreiben und übertragen
  g.Protokoll.schreibe(ktx, [
    { aktion: 'angelegt', tabelle: 'Mitglied', datensatz_id: 1 },
    { aktion: 'geändert', tabelle: 'Mitglied', datensatz_id: 1, feld: 'ort', alt_wert: 'A', neu_wert: 'B' },
    { aktion: 'geändert', tabelle: 'Mitglied', datensatz_id: 1, feld: 'ort', alt_wert: 'B', neu_wert: 'C' }
  ]);
  g.Protokoll.nachtragen();
  const idsVorher = f.daten('_Protokoll').slice(1).map(z => Number(z[0]));
  const maxVorher = Math.max(...idsVorher);
  assert.ok(idsVorher.length >= 3);

  // Alle bisherigen Protokollzeilen entfernen (Blatt ist danach leer)
  g.DB.mitSperre(() => {
    const b = g.DB.blatt('_Protokoll');
    const letzte = b.getLastRow();
    const zeilen = [];
    for (let r = 2; r <= letzte; r++) zeilen.push(r);
    g.DB.zeilenEntfernen(b, zeilen);
  });
  assert.equal(f.daten('_Protokoll').length, 1, 'nur noch Kopfzeile im Blatt');

  // Neue Einträge (auch nachgelagert in einer frischen Instanz) müssen streng > maxVorher sein
  const g2 = ladeProjekt(Object.assign({}, f.globale, { __protokollNachgelagert: true }));
  g2.Protokoll.schreibe(ktx, [
    { aktion: 'angelegt', tabelle: 'Mitglied', datensatz_id: 2 },
    { aktion: 'geändert', tabelle: 'Mitglied', datensatz_id: 2, feld: 'ort', alt_wert: 'X', neu_wert: 'Y' }
  ]);
  g2.Protokoll.nachtragen();
  const idsNachher = f.daten('_Protokoll').slice(1).map(z => Number(z[0]));
  assert.deepEqual(idsNachher, [maxVorher + 1, maxVorher + 2]);
});

test('nurFunktionskonto: nur wenn aktiver = effektiver Nutzer', () => {
  const ok = umgebung({ email: 'Owner@tsv.de', effektiv: 'owner@tsv.de' });
  assert.equal(ok.g.Zugriff.nurFunktionskonto().email, 'owner@tsv.de');
  const nein = umgebung({ email: 'al@tsv.de', effektiv: 'owner@tsv.de' });
  assert.throws(() => nein.g.Zugriff.nurFunktionskonto(), (e) => e.art === 'zugriff');
  const leer = umgebung({ email: '', effektiv: 'owner@tsv.de' });
  assert.throws(() => leer.g.Zugriff.nurFunktionskonto(), (e) => e.art === 'zugriff');
});
