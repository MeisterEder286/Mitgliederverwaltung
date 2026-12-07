/**
 * Messwerk (docs/LEISTUNG.md): Abschnitte, Zählung, Bericht _mess nur für Rollen mit messung_lesen.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { ladeProjekt, rein } = require('./hilfe/projekt');
const { erzeugeFakes } = require('./hilfe/gas-fakes');
const { erzeugeVerein } = require('./daten/generator');

const verein = erzeugeVerein({ seed: 5, mitglieder: 150 });
function als(rolle) {
  const { emailFuerRolle } = require('./hilfe/projekt');
  const em = emailFuerRolle(verein.tabs, rolle);
  const f = erzeugeFakes({ tabs: verein.tabs, email: em });
  return { f, g: ladeProjekt(f.globale), email: em };
}
function erstesMitglied(f) {
  const d = f.daten('Mitglied');
  const k = d[0];
  const z = d.slice(1).find(r => r[k.indexOf('anonymisiert')] !== 'ja' && r[k.indexOf('verarbeitung_eingeschraenkt')] !== 'ja');
  return { id: z[k.indexOf('mitglied_id')], version: Number(z[k.indexOf('version')] || 0), nachname: z[k.indexOf('nachname')] };
}

test('Abschnitte: exklusive Zeiten + rest = gesamt, inklusive Zeiten enthalten Verschachteltes', () => {
  const { g } = als('Mitgliederverwalter');
  const M = g.Messung;
  let jetzt = 1000;
  const D = require('vm').runInContext('Date', g);   // Date des vm-Kontexts steuern
  const echt = D.now;
  D.now = () => jetzt;
  try {
    const h = M.start('probe');
    jetzt += 5;                                    // rest
    M.abschnitt('handler', () => {
      jetzt += 10;
      M.abschnitt('log', () => { jetzt += 7; M.miss('schreiben', { methode: 'setValues', tab: 'X', zellen: 3 }, () => { jetzt += 20; }); });
      jetzt += 3;
    });
    M.ende(h, { ok: true });
    const b = rein(M.bericht());
    assert.strictEqual(b.gesamt_ms, 45);
    assert.strictEqual(b.abschnitte.handler.ms, 13);
    assert.strictEqual(b.abschnitte.handler.inkl, 40);
    assert.strictEqual(b.abschnitte.log.ms, 7);
    assert.strictEqual(b.abschnitte.schreiben.ms, 20);
    assert.strictEqual(b.rest_ms, 5);
    assert.strictEqual(b.schreibungen, 1);
    assert.strictEqual(b.zellen_geschrieben, 3);
    assert.strictEqual(b.spur[0].in, 'log');
  } finally { D.now = echt; }
});

test('apiMessen: Schreibaktion als Mitgliederverwalter liefert _mess mit Sperre, Zugriffen und Tabellen', () => {
  const { f, g, email } = als('Mitgliederverwalter');
  const m = erstesMitglied(f);
  const a = rein(g.apiMessen('apiMitgliedSpeichern', [m.id, m.version, { ort: 'Neufahrn' }]));
  assert.strictEqual(a.ok, true, JSON.stringify(a.fehler));
  const b = a._mess;
  assert.ok(b, '_mess fehlt');
  assert.strictEqual(b.funktion, 'apiMitgliedSpeichern');
  for (const n of ['pruefkette', 'handler', 'ansicht', 'sperre', 'schreiben', 'flush']) assert.ok(b.abschnitte[n], 'Abschnitt ' + n);
  assert.ok(b.abschnitte.log, 'Protokoll-Abschnitt');
  assert.ok(b.lesungen >= 1 && b.schreibungen >= 2 && b.flushes >= 1, JSON.stringify(b));
  assert.ok(b.tabellen.includes('Mitglied'));
  assert.ok(b.zellen_geschrieben > 0);
  const summe = Object.values(b.abschnitte).reduce((s, x) => s + x.ms, 0) + b.rest_ms;
  assert.ok(Math.abs(summe - b.gesamt_ms) <= 1, summe + ' vs ' + b.gesamt_ms);
  const text = JSON.stringify(b);
  assert.ok(!text.includes(email) && !text.includes('@'), 'keine E-Mail im Bericht');
  assert.ok(!text.includes(m.nachname), 'keine Zellinhalte im Bericht');
});

test('_mess nur auf Anforderung und nur mit messung_lesen; Anforderung gilt für genau einen Aufruf', () => {
  const mv = als('Mitgliederverwalter');
  assert.strictEqual(rein(mv.g.apiPing())._mess, undefined, 'ohne apiMessen kein Bericht');
  assert.ok(rein(mv.g.apiMessen('apiPing', []))._mess);
  assert.strictEqual(rein(mv.g.apiPing())._mess, undefined, 'Anforderung darf nicht nachwirken');

  const al = als('Abteilungsleiter');
  const a = rein(al.g.apiMessen('apiPing', []));
  assert.strictEqual(a.ok, true);
  assert.strictEqual(a._mess, undefined, 'Abteilungsleiter hat kein messung_lesen');

  const fremd = erzeugeFakes({ tabs: verein.tabs, email: 'fremd@example.org' });
  const r = rein(ladeProjekt(fremd.globale).apiMessen('apiPing', []));
  assert.strictEqual(r.fehler.art, 'zugriff');
  assert.strictEqual(r._mess, undefined);
});

test('apiMessen ruft nur öffentliche api…-Funktionen', () => {
  const { g } = als('Mitgliederverwalter');
  for (const n of ['doGet', 'setup', 'apiMessen', 'Api', 'api', 'apiGibtEsNicht', 'Messung.bericht', null]) {
    const a = rein(g.apiMessen(n, []));
    assert.strictEqual(a.ok, false, String(n));
    assert.strictEqual(a.fehler.art, 'fachlich');
  }
  assert.strictEqual(rein(g.apiPing())._mess, undefined);
  const fremd = erzeugeFakes({ tabs: verein.tabs, email: 'fremd@example.org' });
  assert.strictEqual(rein(ladeProjekt(fremd.globale).apiMessen('apiGibtEsNicht', [])).fehler.art, 'zugriff');
});

test('doGet?messen=1 bettet den Bericht nur für Rollen mit messung_lesen ein', () => {
  const mv = als('Mitgliederverwalter');
  const seite = mv.g.doGet({ parameter: { messen: '1' } });
  assert.match(seite.getContent(), /id="mess-start"/);
  const json = /id="mess-start">(.*)<\/script>/.exec(seite.getContent())[1];
  const b = JSON.parse(json);
  assert.strictEqual(b.funktion, 'doGet');
  assert.strictEqual(typeof b.seite_ms, 'number');
  assert.doesNotMatch(mv.g.doGet({ parameter: {} }).getContent(), /mess-start/);
  const al = als('Abteilungsleiter');
  assert.doesNotMatch(al.g.doGet({ parameter: { messen: '1' } }).getContent(), /mess-start/);
});

test('Messhülle verändert das Verhalten der Datenschicht nicht (Zähler der Fakes gleich)', () => {
  const { f, g } = als('Mitgliederverwalter');
  const m = erstesMitglied(f);
  f.zaehler.sheets = 0;
  const a = rein(g.apiMitgliedSpeichern(m.id, m.version, { ort: 'Bachhausen' }));
  assert.strictEqual(a.ok, true);
  const b = als('Mitgliederverwalter');
  b.f.zaehler.sheets = 0;
  const c = rein(b.g.apiMessen('apiMitgliedSpeichern', [m.id, m.version, { ort: 'Bachhausen' }]));
  assert.strictEqual(c.ok, true);
  assert.strictEqual(b.f.zaehler.sheets, f.zaehler.sheets, 'apiMessen darf keine zusätzlichen Blattzugriffe auslösen');
});

test('Messpuffer: messung_puffer_max = 0 überspringt Cache-Schreiben', () => {
  const { f, g } = als('Mitgliederverwalter');
  const c = f.globale.CacheService.getScriptCache();
  // Konfig im Cache mit messung_puffer_max = 0 vorbelegen
  g.Konfig.alle();
  const k = JSON.parse(c.get('konfig:v1'));
  k.messung_puffer_max = '0';
  c.put('konfig:v1', JSON.stringify(k), 600);
  g.Konfig.vergessen();
  c.put('konfig:v1', JSON.stringify(k), 600);
  c.remove('messung:puffer');
  const r = rein(g.apiPing());
  assert.strictEqual(r.ok, true);
  assert.strictEqual(c.get('messung:puffer'), null, 'bei messung_puffer_max=0 kein Puffer-Eintrag');
});

test('apiStartZusatz: bündelt Startseiten-Kacheln rollenabhängig in einem Aufruf', () => {
  const mv = rein(als('Mitgliederverwalter').g.apiStartZusatz(true));
  assert.strictEqual(mv.ok, true);
  assert.ok(mv.daten.finanzen && mv.daten.finanzen.listen, 'MV bekommt Finanzen-Snapshot');
  assert.strictEqual(typeof mv.daten.postausgang.anzahl, 'number');
  assert.strictEqual(typeof mv.daten.qualitaet.fehler, 'number');
  assert.strictEqual(typeof mv.daten.dsgvo.anfragen_offen, 'number');
  assert.ok(Array.isArray(mv.daten.hinweise));

  const ka = rein(als('Kassier').g.apiStartZusatz(true));
  assert.strictEqual(ka.ok, true);
  assert.ok(ka.daten.finanzen && ka.daten.finanzen.listen, 'Kassier bekommt Finanzen-Snapshot');
  assert.strictEqual(typeof ka.daten.postausgang.anzahl, 'number');
  assert.strictEqual(ka.daten.qualitaet, undefined, 'Kassier bekommt keine Prüfregeln');
  assert.strictEqual(ka.daten.hinweise, undefined, 'Kassier bekommt keine Hinweise');

  const al = rein(als('Abteilungsleiter').g.apiStartZusatz(true));
  assert.strictEqual(al.ok, true);
  assert.deepStrictEqual(al.daten, {}, 'Abteilungsleiter bekommt keine Finanz-/Verwaltungsdaten');
});

test('schreiben_api = ja: apiMitgliedSpeichern und apiMitgliedAnlegen laufen über values.batchUpdate ohne SpreadsheetApp', () => {
  const { f, g } = als('Mitgliederverwalter');
  // _Konfig.schreiben_api = ja dauerhaft im Blatt setzen (überlebt Konfig.vergessen bei naechsteMitgliedsnummer)
  g.DB.mitSperre(() => { g.Konfig.setze('schreiben_api', 'ja', 'Schreibpfad über Sheets API v4'); });

  // 1. Aktualisieren (apiMitgliedSpeichern)
  const m = erstesMitglied(f);
  f.zaehler.valuesBatchUpdate = 0;
  const r1 = rein(g.apiMessen('apiMitgliedSpeichern', [m.id, m.version, { ort: 'ApiStadt' }]));
  assert.strictEqual(r1.ok, true);
  assert.strictEqual(f.zaehler.valuesBatchUpdate, 1, 'genau ein values.batchUpdate beim Speichern');
  assert.strictEqual(r1._mess.spur.filter(s => s.tab === 'Mitglied' && s.art !== 'vorladen').length, 0, 'keine SpreadsheetApp-Zugriffe auf Mitglied');
  const danach = g.DB.lese(['Mitglied']).Mitglied.find(x => x.mitglied_id === m.id);
  assert.strictEqual(danach.ort, 'ApiStadt');
  assert.strictEqual(danach.version, m.version + 1);

  // 2. Anlegen (apiMitgliedAnlegen)
  f.zaehler.valuesBatchUpdate = 0;
  const r2 = rein(g.apiMessen('apiMitgliedAnlegen', [{
    mitglied: { vorname: 'Api', nachname: 'Testperson', geburtsdatum: '1992-05-10' },
    eintrittsdatum: '2026-10-01'
  }]));
  assert.strictEqual(r2.ok, true);
  assert.ok(f.zaehler.valuesBatchUpdate >= 1 && f.zaehler.valuesBatchUpdate <= 2, 'values.batchUpdate beim Anlegen: ' + f.zaehler.valuesBatchUpdate);
  assert.strictEqual(r2._mess.spur.filter(s => ['Mitglied', 'Mitgliedschaftszeitraum', '_Konfig'].includes(s.tab) && s.art !== 'vorladen').length, 0, 'keine SpreadsheetApp-Zugriffe auf Fachtabellen beim Anlegen');

  // 3. Atomarität: Fehler unter der Sperre verwirft den API-Schreibpuffer
  const vorherAnzahl = g.DB.lese(['Mitglied']).Mitglied.length;
  f.zaehler.valuesBatchUpdate = 0;
  assert.throws(() => {
    g.DB.mitSperre(() => {
      g.DB.einfuegen('Mitglied', { mitgliedsnummer: '99999', vorname: 'Abbruch', nachname: 'Test', status: 'aktiv' }, { email: 'mv@tsv-ergoldsbach.de' });
      throw new Error('bewusster Abbruch');
    });
  }, /bewusster Abbruch/);
  assert.strictEqual(f.zaehler.valuesBatchUpdate, 0, 'bei Abbruch wird nichts ins Sheet geschrieben');
  assert.strictEqual(g.DB.lese(['Mitglied']).Mitglied.length, vorherAnzahl);
});

test('mitSperre ohne SpreadsheetApp-Schreibung spart leeres SpreadsheetApp.flush()', () => {
  const { f, g } = als('Mitgliederverwalter');
  f.zaehler.flush = 0;
  g.DB.mitSperre(() => {
    // keine Änderung → kein flush nötig
    return 42;
  });
  assert.strictEqual(f.zaehler.flush, 0, 'kein flush ohne SpreadsheetApp-Schreibung');
});
