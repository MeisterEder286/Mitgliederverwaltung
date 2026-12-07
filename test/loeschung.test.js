/**
 * Tests für src/lib/loeschung.js – Fristen, Löschliste, Anonymisierungsplan, Betroffenenfrist, Auskunft.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { ladeFachdaten, kopie } = require('./hilfe/fachdaten');

test('loeschbarAb: anonymisierter Anker (Beispiel Mitglied 14) → Buchungen bis 31.12.2035, löschbar ab 01.01.2036', () => {
  const { g, daten } = ladeFachdaten();
  const f = kopie(g.Loeschung.loeschbarAb(14, daten, daten.Aufbewahrungsfrist, '2026-10-25'));
  assert.strictEqual(f.loeschbar_ab, '2036-01-01');
  assert.match(f.sperre_grund, /§ 147 AO.*31\.12\.2035/);
  assert.strictEqual(kopie(g.Loeschung.loeschbarAb(1, daten, daten.Aufbewahrungsfrist, '2026-10-25')).laeuft_noch, true);
});

test('loeschbarAb: Verstorbener – Stammdaten 36 Monate, Buchungen 10 Jahre', () => {
  const { g, daten } = ladeFachdaten();
  const f = kopie(g.Loeschung.loeschbarAb(9, daten, daten.Aufbewahrungsfrist, '2026-10-25'));
  assert.strictEqual(f.mitgliedschaft_endete, '2026-02-14');
  assert.strictEqual(f.anonymisieren_ab, '2029-02-15');
  assert.strictEqual(f.loeschbar_ab, '2037-01-01');
});

test('Löschliste: sperren empfohlen, später anonymisieren, Konto leeren', () => {
  const { g, daten, konfig } = ladeFachdaten();
  const jetzt = kopie(g.Loeschung.loeschliste(daten, daten.Aufbewahrungsfrist, '2026-10-25', konfig));
  assert.ok(jetzt.some(k => k.stufe === 'sperren' && k.mitglied_id === 9));
  const spaeter = kopie(g.Loeschung.loeschliste(daten, daten.Aufbewahrungsfrist, '2029-03-01', konfig));
  assert.ok(spaeter.some(k => k.stufe === 'anonymisieren' && k.mitglied_id === 9));
  assert.ok(spaeter.some(k => k.stufe === 'konto_leeren' && k.id === 6));
  assert.ok(!spaeter.some(k => k.mitglied_id === 1 && k.tab === 'Mitglied'), 'aktives Mitglied auf der Löschliste');
});

test('Anonymisierungsplan: Restmerkmale weg, Zeiträume/Zugehörigkeiten/Einwilligungen entfernt, gemeinsames Konto bleibt', () => {
  const { g, daten, konfig } = ladeFachdaten();
  const p = kopie(g.Loeschung.anonymisierePlan(daten.Mitglied.find(m => m.mitglied_id === 5), daten, konfig, '2026-10-25'));
  const m = p.aenderungen.Mitglied[0].felder;
  assert.strictEqual(m.nachname, '(anonymisiert)');
  assert.strictEqual(m.geburtsdatum, null);
  assert.strictEqual(m.geschlecht, null);
  assert.strictEqual(m.anonymisiert, true);
  assert.deepStrictEqual(p.entfernen.Mitgliedschaftszeitraum.sort(), [5, 6]);
  assert.ok(p.entfernen.Einwilligung.includes(8));
  assert.ok(p.aenderungen.Beitragskonto[0].felder.iban === null);
  // Sabine Wagner (2) zahlt über Konto 1 von Michael → Konto bleibt, Hinweis
  const w = kopie(g.Loeschung.anonymisierePlan(daten.Mitglied.find(x => x.mitglied_id === 1), daten, konfig, '2026-10-25'));
  assert.ok(!w.aenderungen.Beitragskonto);
  assert.ok(w.hinweise.some(h => /Konto 1/.test(h)));
  // Chronik: entfernen
  const e = kopie(g.Loeschung.anonymisierePlan(daten.Mitglied.find(x => x.mitglied_id === 8), daten, Object.assign({}, konfig, { chronik_bei_anonymisierung: 'entfernen' }), '2026-10-25'));
  assert.strictEqual(e.entfernen.Funktion.length, 3);
});

test('Protokollbereinigung, Betroffenenfrist, Auskunft', () => {
  const { g, daten } = ladeFachdaten();
  const frist = daten.Aufbewahrungsfrist.find(f => f.datenkategorie === 'Änderungsprotokoll');
  assert.deepStrictEqual(kopie(g.Loeschung.protokollBereinigung(daten._Protokoll, frist, '2029-09-01')), [1, 2]);
  assert.deepStrictEqual(kopie(g.Loeschung.protokollBereinigung(daten._Protokoll, frist, '2026-10-25')), []);
  const f = kopie(g.Loeschung.betroffenenFrist({ eingang_am: '2026-10-01' }, '2026-11-05'));
  assert.deepStrictEqual(f, { frist: '2026-11-01', status: 'überfällig', tage_rest: -4 });
  const a = kopie(g.Loeschung.auskunft(1, daten));
  const titel = a.abschnitte.map(x => x.titel);
  assert.ok(titel.includes('Stammdaten und Kontakt') && titel.includes('Beitragskonto und Bankverbindung') && titel.includes('Einwilligungen'));
  assert.strictEqual(a.abschnitte[0].eintraege[0].Geburtsdatum, '14.03.1978');
});

test('Anonymisierung leert Anschreiben-Inhalte und entfernt Dokument-Links (Mandat bleibt ohne Personenbezug)', () => {
  const { ladeFachdaten, kopie } = require('./hilfe/fachdaten');
  const { g, daten, konfig } = ladeFachdaten();
  const d = kopie(daten);
  d.Anschreiben = [{ anschreiben_id: 1, mitglied_id: 14, inhalt: 'Sehr geehrter …', empfaenger: 'X', betreff: 'Austritt' }];
  d.Dokument = [{ dokument_id: 1, mitglied_id: 14, art: 'Aufnahmeantrag', link: 'https://drive.google.com/x' },
    { dokument_id: 2, mitglied_id: 14, art: 'SEPA-Mandat', beitragskonto_id: 11, link: 'https://drive.google.com/y' }];
  const m = d.Mitglied.find(x => x.mitglied_id === 14);
  const plan = kopie(g.Loeschung.anonymisierePlan(m, d, konfig || {}));
  const a = (plan.aenderungen.Anschreiben || [])[0];
  assert.ok(a, 'Anschreiben wird geändert');
  const felder = a.felder;
  assert.strictEqual(felder.inhalt, null);
  assert.deepStrictEqual(plan.entfernen.Dokument, [1]);
  assert.ok((plan.aenderungen.Dokument || []).length === 1);
});

test('Interne Notizen: Teil der Auskunft, beim Anonymisieren entfernt (fremde Notizen bleiben)', () => {
  const { g, daten, konfig } = ladeFachdaten();
  daten.Notiz = [
    { notiz_id: 1, mitglied_id: 5, art: 'Telefonat', text: 'Rückruf wegen Beitrag', sichtbar_fuer: 'Finanzen' },
    { notiz_id: 2, mitglied_id: 1, art: 'Notiz', text: 'andere Person', sichtbar_fuer: 'Verwaltung' }
  ];
  const a = kopie(g.Loeschung.auskunft(5, daten));
  const abschnitt = (a.abschnitte || a).find(x => x.titel === 'Interne Notizen');
  assert.ok(abschnitt && JSON.stringify(abschnitt).includes('Rückruf wegen Beitrag') && !JSON.stringify(abschnitt).includes('andere Person'));
  const p = kopie(g.Loeschung.anonymisierePlan(daten.Mitglied.find(m => m.mitglied_id === 5), daten, konfig, '2026-10-25'));
  assert.deepStrictEqual(p.entfernen.Notiz, [1]);
});

test('F-1009: Auskunft nach Art. 15 enthält Schreiben/E-Mails und Dokument-Links (auch zum eigenen Konto)', () => {
  const { ladeFachdaten, kopie } = require('./hilfe/fachdaten');
  const { g, daten } = ladeFachdaten();
  const d = kopie(daten);
  const verhIds = new Set(d.Beitragszuordnung.filter(z => z.mitglied_id === 1).map(z => z.verhaeltnis_id));
  const kontoId = (d.Beitragsverhaeltnis.find(v => verhIds.has(v.verhaeltnis_id) && v.beitragskonto_id) || {}).beitragskonto_id
    || (d.Beitragskonto.find(k => k.kontoinhaber_mitglied_id === 1) || {}).beitragskonto_id;
  d.Anschreiben = [{ anschreiben_id: 1, mitglied_id: 1, anlass: 'Geburtstag', betreff: 'Glückwunsch', inhalt: 'Text', datum: '2026-05-01' },
    { anschreiben_id: 2, mitglied_id: null, beitragskonto_id: kontoId, anlass: 'Rechnung', betreff: 'Rechnung 2026' },
    { anschreiben_id: 3, mitglied_id: 2, anlass: 'Geburtstag', betreff: 'Fremd' }];
  d.Dokument = [{ dokument_id: 1, mitglied_id: 1, art: 'Aufnahmeantrag', titel: 'Antrag', link: 'https://drive.google.com/x' }];
  const a = kopie(g.Loeschung.auskunft(1, d));
  const ab = t => (a.abschnitte.find(x => x.titel === t) || { eintraege: [] }).eintraege;
  const schreiben = JSON.stringify(ab('Schreiben und E-Mails'));
  assert.match(schreiben, /Glückwunsch/);
  assert.match(schreiben, /Rechnung 2026/);
  assert.doesNotMatch(schreiben, /Fremd/);
  assert.match(JSON.stringify(ab('Dokumente (Ablage-Links)')), /Antrag/);
});

test('F-1011: anonymisierter Anker ohne Zeiträume – Löschfrist aus gespeichertem loeschbar_ab, kein Neustart', () => {
  const { ladeFachdaten, kopie } = require('./hilfe/fachdaten');
  const { g, daten } = ladeFachdaten();
  const d = kopie(daten);
  const m = d.Mitglied[0];
  Object.assign(m, { anonymisiert: true, anonymisiert_am: '2026-11-29', loeschbar_ab: '2019-01-01', sterbedatum: null });
  d.Mitgliedschaftszeitraum = d.Mitgliedschaftszeitraum.filter(z => z.mitglied_id !== m.mitglied_id);
  const konten = d.Beitragskonto.filter(k => k.kontoinhaber_mitglied_id === m.mitglied_id || k.beitragskonto_id === m.beitragskonto_id).map(k => k.beitragskonto_id);
  d.Sollstellung = d.Sollstellung.filter(s => konten.indexOf(s.beitragskonto_id) < 0);
  const f = kopie(g.Loeschung.loeschbarAb(m.mitglied_id, d, d.Aufbewahrungsfrist, '2026-11-30'));
  assert.strictEqual(f.loeschbar_ab, '2019-01-01');
  const k = kopie(g.Loeschung.loeschliste(d, d.Aufbewahrungsfrist, '2026-11-30', {})).filter(x => x.mitglied_id === m.mitglied_id);
  assert.deepStrictEqual(k.map(x => x.stufe), ['loeschen']);
});
