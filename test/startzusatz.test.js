/**
 * Tests für apiStartZusatz (src/api/Start.js): die Zusatzzahlen der Startseite in einem Aufruf.
 * Gleiche Werte wie die Einzelaufrufe, je Teil dasselbe Recht, ein scheiternder Teil reißt die anderen nicht mit.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { ladeProjekt, rein } = require('./hilfe/projekt');
const { erzeugeFakes } = require('./hilfe/gas-fakes');
const { erzeugeVerein } = require('./daten/generator');

const verein = erzeugeVerein({ seed: 5, mitglieder: 200 });
function als(rolle) {
  const k = verein.tabs.Benutzer[0];
  const z = verein.tabs.Benutzer.slice(1).find(r => r[k.indexOf('rolle')] === rolle);
  const f = erzeugeFakes({ tabs: verein.tabs, email: z[k.indexOf('email')] });
  return { f, g: ladeProjekt(f.globale) };
}
const ok = (a) => { assert.strictEqual(a.ok, true, JSON.stringify(a.fehler)); return rein(a.daten); };
const ohneStand = (q) => { const o = Object.assign({}, q); delete o.stand; return o; };

test('Mitgliederverwalter: alle Teile, gleiche Werte wie die Einzelaufrufe', () => {
  const { g } = als('Mitgliederverwalter');
  const z = ok(g.apiStartZusatz());
  assert.deepStrictEqual(Object.keys(z).sort(), ['dsgvo', 'eingang', 'hinweise', 'post', 'qualitaet']);
  assert.deepStrictEqual(z.post, ok(g.apiMailVorschlaegeAnzahl()));
  assert.deepStrictEqual(z.eingang, ok(g.apiBeitrittEingangAnzahl()));
  assert.deepStrictEqual(ohneStand(z.qualitaet), ohneStand(ok(g.apiVerwaltungPruefregelnZusammenfassung())));
  assert.deepStrictEqual(z.dsgvo, ok(g.apiDatenschutzUebersicht()));
  assert.deepStrictEqual(z.hinweise, ok(g.apiVerwaltungHinweise()));
});

test('Kassier bekommt nur den Postausgang, Abteilungsleiter nichts', () => {
  assert.deepStrictEqual(Object.keys(ok(als('Kassier').g.apiStartZusatz())), ['post']);
  assert.deepStrictEqual(ok(als('Abteilungsleiter').g.apiStartZusatz()), {});
  assert.deepStrictEqual(ok(als('Jugendleiter').g.apiStartZusatz()), {});
});

test('Ein scheiternder Teil fehlt, die übrigen kommen; keine Details in der Antwort', () => {
  const { g } = als('Mitgliederverwalter');
  const fehler = console.error; const log = [];
  console.error = (m) => log.push(String(m));
  try {
    g.Mail.vorschlaegeAnzahl = () => { throw new Error('geheimes Detail'); };
    const a = g.apiStartZusatz();
    const z = ok(a);
    assert.ok(!('post' in z));
    assert.ok(z.qualitaet && z.hinweise && z.dsgvo);
    assert.ok(!JSON.stringify(a).includes('geheimes Detail'));
    assert.ok(log.some(m => /apiStartZusatz\/post/.test(m)));
  } finally { console.error = fehler; }
});

test('Nicht angemeldete bzw. unbekannte Benutzer werden abgewiesen', () => {
  const f = erzeugeFakes({ tabs: verein.tabs, email: 'fremd@example.org' });
  const a = rein(ladeProjekt(f.globale).apiStartZusatz());
  assert.strictEqual(a.ok, false);
  assert.strictEqual(a.fehler.art, 'zugriff');
});
