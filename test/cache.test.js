/**
 * Tests für src/Cache.js: gzip + Base64 in Teilstücken ≤ 90 KB, fehlender Teil → null, Generationen.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { ladeProjekt, rein } = require('./hilfe/projekt');
const { erzeugeFakes } = require('./hilfe/gas-fakes');

function aufbau() {
  const f = erzeugeFakes({ tabs: {} });
  return { f, g: ladeProjekt(f.globale) };
}
/** Schwer komprimierbare Daten, damit mehrere Teilstücke entstehen. */
function gross(n) {
  let x = 12345;
  return { liste: Array.from({ length: n }, (_, i) => ({ i, z: (x = (x * 1103515245 + 12345) % 2147483648).toString(36) + i.toString(16) })) };
}

test('kleines Objekt: speichern und laden (ohne gzip unter 4 KB, mit gzip ab 4 KB)', () => {
  const { f, g } = aufbau();
  const c = f.globale.CacheService.getScriptCache();
  assert.strictEqual(g.Cache.speichere('t', { a: 1, ü: 'ß' }, 600), 1);
  const kKlein = JSON.parse(c.get('t:kopf'));
  assert.strictEqual(c.get('t:g' + kKlein.generation + ':0')[0], 'J', 'kleiner Eintrag ohne gzip');
  assert.deepStrictEqual(rein(g.Cache.lade('t')), { a: 1, ü: 'ß' });
  assert.strictEqual(g.Cache.vorhanden('t'), true);

  const mittel = { text: 'x'.repeat(5000) };
  assert.strictEqual(g.Cache.speichere('m4k', mittel, 600), 1);
  const kGross = JSON.parse(c.get('m4k:kopf'));
  assert.strictEqual(c.get('m4k:g' + kGross.generation + ':0')[0], 'Z', 'großer Eintrag mit gzip');
  assert.deepStrictEqual(rein(g.Cache.lade('m4k')), mittel);
});

test('großes Objekt wird in mehrere Teilstücke ≤ 90 KB zerlegt', () => {
  const { f, g } = aufbau();
  const o = gross(40000);
  const n = g.Cache.speichere('gross', o, 600);
  assert.ok(n >= 2, 'Teilstücke: ' + n);
  assert.deepStrictEqual(rein(g.Cache.lade('gross')), o);
  // der Fake wirft bei > 100 KB je Wert – also sind alle Teile klein genug
  assert.ok(f.globale.CacheService.getScriptCache().get('gross:kopf'));
});

test('fehlt ein Teil, liefert lade() null; verwerfe() macht ungültig', () => {
  const { f, g } = aufbau();
  g.Cache.speichere('x', gross(40000), 600);
  const c = f.globale.CacheService.getScriptCache();
  const kopf = JSON.parse(c.get('x:kopf'));
  c.remove('x:g' + kopf.generation + ':1');
  assert.strictEqual(g.Cache.lade('x'), null);
  g.Cache.speichere('y', { a: 1 }, 600);
  g.Cache.verwerfe('y');
  assert.strictEqual(g.Cache.lade('y'), null);
});

test('neue Generation ersetzt die alte vollständig', () => {
  const { f, g } = aufbau();
  g.Cache.speichere('z', { v: 1 }, 600);
  const k1 = JSON.parse(f.globale.CacheService.getScriptCache().get('z:kopf')).generation;
  g.Cache.speichere('z', { v: 2 }, 600);
  const k2 = JSON.parse(f.globale.CacheService.getScriptCache().get('z:kopf')).generation;
  assert.notStrictEqual(k1, k2);
  assert.deepStrictEqual(rein(g.Cache.lade('z')), { v: 2 });
});

test('mehrteilig: nur geänderte Einträge neu gepackt, fehlender Teil oder altes Format → null', () => {
  const { f, g } = aufbau();
  const c = f.globale.CacheService.getScriptCache();
  const k1 = g.Cache.speichereMehrteilig('m', { v: 1 }, { a: { x: 1 }, b: gross(40000) }, null, null, 600);
  assert.ok(k1.eintraege.b.teile >= 2);
  const k2 = g.Cache.speichereMehrteilig('m', { v: 2 }, { a: { x: 2 }, b: gross(40000) }, k1, ['a'], 600);
  assert.notStrictEqual(k2.eintraege.a.generation, k1.eintraege.a.generation);
  assert.deepStrictEqual(k2.eintraege.b, k1.eintraege.b, 'b weiterverwendet');
  const r = rein(g.Cache.ladeMehrteilig('m'));
  assert.deepStrictEqual(r.daten, { v: 2 });
  assert.deepStrictEqual(r.eintraege.a, { x: 2 });
  assert.deepStrictEqual(r.eintraege.b, gross(40000));
  // alte Einträge (älter als 3 h) werden trotzdem neu geschrieben, damit sie nicht vor dem Kopf verfallen
  const alt = JSON.parse(JSON.stringify(k2)); alt.eintraege.b.am = 0;
  const k3 = g.Cache.speichereMehrteilig('m', { v: 3 }, { a: { x: 3 }, b: { y: 1 } }, alt, ['a'], 600);
  assert.notStrictEqual(k3.eintraege.b.generation, k2.eintraege.b.generation);
  c.remove('m:a:g' + k3.eintraege.a.generation + ':0');
  assert.strictEqual(g.Cache.ladeMehrteilig('m'), null);
  g.Cache.speichere('alt', { a: 1 }, 600);
  assert.strictEqual(g.Cache.ladeMehrteilig('alt'), null, 'altes Einteil-Format → neu bauen');
});

test('mehrteilig: selektives Laden (nurEintraege) lädt nur angeforderte Einträge', () => {
  const { g } = aufbau();
  g.Cache.speichereMehrteilig('sel', { v: 1 }, { a: { x: 1 }, b: { y: 2 }, c: { z: 3 } }, null, null, 600);
  const r = rein(g.Cache.ladeMehrteilig('sel', ['a', 'c']));
  assert.deepStrictEqual(Object.keys(r.eintraege).sort(), ['a', 'c']);
  assert.deepStrictEqual(r.eintraege.a, { x: 1 });
  assert.deepStrictEqual(r.eintraege.c, { z: 3 });
});

test('vorladen: lädt mehrere Schlüssel in einem getAll und bedient rohGet aus dem Vorrat', () => {
  const { f, g } = aufbau();
  const c = f.globale.CacheService.getScriptCache();
  c.put('benutzer:v1', '[{"email":"a@b.de"}]', 600);
  c.put('konfig:v1', '{"jahr":"2026"}', 600);
  let gets = 0, getAlls = 0;
  const origGet = c.get.bind(c), origGetAll = c.getAll.bind(c);
  const spion = Object.assign({}, c, {
    get: k => { gets++; return origGet(k); },
    getAll: ks => { getAlls++; return origGetAll(ks); }
  });
  f.globale.CacheService.getScriptCache = () => spion;
  g.Cache.vorladen(['benutzer:v1', 'konfig:v1', 'fehlt']);
  assert.strictEqual(getAlls, 1);
  assert.strictEqual(g.Cache.rohGet('benutzer:v1'), '[{"email":"a@b.de"}]');
  assert.strictEqual(g.Cache.rohGet('konfig:v1'), '{"jahr":"2026"}');
  assert.strictEqual(g.Cache.rohGet('fehlt'), null);
  assert.strictEqual(gets, 0, 'kein zusätzlicher get()-RPC nach vorladen');
  g.Cache.rohMerke('konfig:v1', null);
  assert.strictEqual(g.Cache.rohGet('konfig:v1'), '{"jahr":"2026"}');
  assert.strictEqual(gets, 1, 'nach Invalidierung wieder frisch gelesen');
});

test('build: minimiereJs erhält Strings, Template-Literale und Regex-Literale mit // und /*', () => {
  const { minimiereJs } = require('../tools/build');
  const code = [
    '// Kommentar',
    'var u = "https://example.de/*nicht*/"; // Endkommentar',
    'var r = /^https:\\/\\//i;',
    '/* Block\n   Kommentar */',
    'function f(x) { return /a\\/b/.test(x) && x / 2 > 0; }'
  ].join('\n');
  const min = minimiereJs(code);
  assert.ok(!min.includes('Endkommentar'));
  assert.ok(!min.includes('Block'));
  assert.ok(min.includes('"https://example.de/*nicht*/"'));
  assert.ok(min.includes('/^https:\\/\\//i'));
  assert.ok(min.includes('return /a\\/b/.test(x) && x / 2 > 0;'));
});