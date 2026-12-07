/**
 * Tests für die Neuaufnahme (apiMitgliedAufnehmen, apiFinanzenIbanSuchen): Person oder Familie mit Zahlung in einem
 * Schritt – neues Konto mit IBAN, vorhandene IBAN erkennen, Konto einer anderen Person mitnutzen, Beitragsgemeinschaft,
 * gesetzliche Vertretung nur bei Minderjährigen, Feldfehler je Person, Rechte.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { ladeProjekt, rein } = require('./hilfe/projekt');
const { erzeugeFakes } = require('./hilfe/gas-fakes');
const { erzeugeVerein, alsObjekte } = require('./daten/generator');

const MV = 'verwaltung@tsv-ergoldsbach.de';
const KASSIER = 'kassier@tsv-ergoldsbach.de';
const verein = erzeugeVerein({ seed: 5, mitglieder: 200 });
const IBAN = 'DE89370400440532013000';

function als(email) {
  const f = erzeugeFakes({ tabs: verein.tabs, email, eigentuemer: MV });
  const g = ladeProjekt(f.globale);
  return { f, g, obj: tab => alsObjekte({ [tab]: f.daten(tab) })[tab] };
}
function ok(a) { a = rein(a); assert.strictEqual(a.ok, true, JSON.stringify(a.fehler)); return a.daten; }
function fehler(a, art) { a = rein(a); assert.strictEqual(a.ok, false, 'Fehler erwartet'); assert.strictEqual(a.fehler.art, art, JSON.stringify(a.fehler)); return a.fehler; }

function familie(zahlung, verhaeltnis) {
  return {
    eintrittsdatum: '2026-11-01',
    personen: [
      { mitglied: { vorname: 'Anna', nachname: 'Aufnahmetest', geburtsdatum: '1985-02-03', strasse: 'Ringstraße', hausnummer: '4', plz: '84061', ort: 'Ergoldsbach' },
        beitragsart_id: 1,
        abteilungen: [{ abteilung_id: 2, status: 'aktiv' }],
        vertretung: { art: 'frei', name: 'Soll ignoriert werden' } },
      { mitglied: { vorname: 'Ben', nachname: 'Aufnahmetest', geburtsdatum: '2015-06-07', strasse: 'Ringstraße', hausnummer: '4', plz: '84061', ort: 'Ergoldsbach' },
        beitragsart_id: 2,
        abteilungen: [{ abteilung_id: 1, status: 'aktiv' }],
        vertretung: { art: 'antrag', index: 0 } }
    ],
    zahlung, verhaeltnis
  };
}

test('Familie mit neuem Lastschrift-Konto und Beitragsverhältnis: alles in einem Aufruf, Vertretung nur beim Kind', () => {
  const u = als(MV);
  const d = ok(u.g.apiMitgliedAufnehmen(familie(
    { art: 'neu', inhaber: { art: 'antrag', index: 0 }, konto: { zahlweg: 'Lastschrift', iban: 'DE89 3704 0044 0532 0130 00', mandatsdatum: '2026-10-20' } },
    { art: 'neu', beitragsart_id: 4, bezeichnung: 'Familie Aufnahmetest', sonderbetrag: '150,00' })));
  assert.strictEqual(d.mitglieder.length, 2);
  const ms = u.obj('Mitglied').filter(m => m.nachname === 'Aufnahmetest');
  const anna = ms.find(m => m.vorname === 'Anna'), ben = ms.find(m => m.vorname === 'Ben');
  const konto = u.obj('Beitragskonto').find(k => k.beitragskonto_id === d.konto_id);
  assert.strictEqual(konto.iban, IBAN);
  assert.strictEqual(konto.kontoinhaber_name, 'Anna Aufnahmetest');
  assert.strictEqual(konto.kontoinhaber_mitglied_id, anna.mitglied_id);
  assert.strictEqual(konto.mandatsreferenz, 'TSV-2026-' + anna.mitgliedsnummer);
  const verh = u.obj('Beitragsverhaeltnis').find(v => v.verhaeltnis_id === d.verhaeltnis_id);
  assert.strictEqual(verh.beitragskonto_id, d.konto_id);
  assert.strictEqual(verh.beitragsart_id, 4);
  assert.strictEqual(verh.sonderbetrag, 150);
  const zuords = u.obj('Beitragszuordnung').filter(z => z.verhaeltnis_id === verh.verhaeltnis_id);
  assert.strictEqual(zuords.find(z => z.mitglied_id === anna.mitglied_id).rolle, 'erwachsener');
  assert.strictEqual(zuords.find(z => z.mitglied_id === ben.mitglied_id).rolle, 'kind');
  assert.strictEqual(ben.vertreter_mitglied_id, anna.mitglied_id);
  assert.ok(!anna.vertreter_name, 'Volljährige bekommen keine gesetzliche Vertretung');
  assert.notStrictEqual(anna.mitgliedsnummer, ben.mitgliedsnummer);
  assert.ok(u.obj('Abteilungszugehoerigkeit').some(z => z.mitglied_id === ben.mitglied_id && z.abteilung_id === 1));
  assert.ok(!JSON.stringify(d).includes(IBAN), 'keine Klartext-IBAN an den Browser');
});

test('IBAN schon vorhanden: Suche findet das Konto, Neuanlage wird ohne Bestätigung abgelehnt, Mitnutzen klappt', () => {
  const u = als(MV);
  const vorhanden = u.obj('Beitragskonto').find(k => k.iban && k.aktiv !== false);
  const s = ok(u.g.apiFinanzenIbanSuchen(vorhanden.iban.replace(/(.{4})/g, '$1 ')));
  assert.strictEqual(s.gueltig, true);
  assert.ok(s.treffer.some(t => t.beitragskonto_id === vorhanden.beitragskonto_id));
  assert.ok(!JSON.stringify(s).includes(vorhanden.iban));
  assert.strictEqual(ok(u.g.apiFinanzenIbanSuchen('DE00 1234')).gueltig, false);

  const eingabe = { eintrittsdatum: '2026-11-01', personen: [{ mitglied: { vorname: 'Carl', nachname: 'Ibantest', geburtsdatum: '1990-01-01' }, beitragsart_id: 1 }],
    zahlung: { art: 'neu', konto: { zahlweg: 'Lastschrift', iban: vorhanden.iban, mandatsdatum: '2026-10-01', kontoinhaber_name: 'Carl Ibantest' } } };
  const f = fehler(u.g.apiMitgliedAufnehmen(eingabe), 'fachlich');
  assert.ok(f.felder.some(x => x.bereich === 'zahlung' && x.feld === 'iban'));
  assert.ok(!u.obj('Mitglied').some(m => m.nachname === 'Ibantest'), 'nichts geschrieben');

  const d = ok(u.g.apiMitgliedAufnehmen(Object.assign({}, eingabe, { zahlung: { art: 'konto', beitragskonto_id: vorhanden.beitragskonto_id } })));
  const carl = u.obj('Mitglied').find(m => m.mitglied_id === d.mitglieder[0].mitglied_id);
  const zuord = u.obj('Beitragszuordnung').find(z => z.mitglied_id === carl.mitglied_id);
  const verh = u.obj('Beitragsverhaeltnis').find(v => v.verhaeltnis_id === zuord.verhaeltnis_id);
  assert.strictEqual(verh.beitragskonto_id, vorhanden.beitragskonto_id);
});

test('Feldfehler je Person, Minderjährige ohne Vertretung nur als Hinweis, Kassier darf nicht aufnehmen', () => {
  const u = als(MV);
  const f = fehler(u.g.apiMitgliedAufnehmen({ eintrittsdatum: '2026-11-01', personen: [
    { mitglied: { vorname: 'Ok', nachname: 'Gut' } }, { mitglied: { vorname: 'Ohne', plz: '12' } }] }), 'fachlich');
  assert.ok(f.felder.some(x => x.person === 1 && x.feld === 'nachname'));
  assert.ok(f.felder.some(x => x.person === 1 && x.feld === 'plz'));
  assert.ok(!f.felder.some(x => x.person === 0));

  const d = ok(u.g.apiMitgliedAufnehmen({ eintrittsdatum: '2026-11-01', personen: [{ mitglied: { vorname: 'Klein', nachname: 'Kindtest', geburtsdatum: '2018-01-01' } }], zahlung: { art: 'spaeter' } }));
  assert.ok(d.hinweise.some(h => /minderjährig/.test(h)));
  assert.ok(d.hinweise.some(h => /kein Beitragskonto/.test(h)));

  const k = als(KASSIER);
  fehler(k.g.apiMitgliedAufnehmen({ eintrittsdatum: '2026-11-01', personen: [{ mitglied: { vorname: 'X', nachname: 'Y' } }] }), 'zugriff');
});

test('Bestehendes Beitragsverhältnis nur mit dessen Konto', () => {
  const u = als(MV);
  const kombiArtIds = new Set(u.obj('Beitragsart').filter(a => a.typ === 'familie' || a.typ === 'ehegatten').map(a => a.beitragsart_id));
  const v = u.obj('Beitragsverhaeltnis').find(x => kombiArtIds.has(x.beitragsart_id) && x.beitragskonto_id && !x.gueltig_bis);
  assert.ok(v, 'Testdaten: kein aktives Kombi-Verhältnis mit Konto');
  const andere = u.obj('Beitragskonto').find(k => k.beitragskonto_id !== v.beitragskonto_id && k.aktiv !== false);
  const basis = { eintrittsdatum: '2026-11-01', personen: [{ mitglied: { vorname: 'Gem', nachname: 'Gemtest', geburtsdatum: '2016-03-03' } }],
    verhaeltnis: { art: 'bestehend', verhaeltnis_id: v.verhaeltnis_id } };
  const f = fehler(u.g.apiMitgliedAufnehmen(Object.assign({ zahlung: { art: 'konto', beitragskonto_id: andere.beitragskonto_id } }, basis)), 'fachlich');
  assert.ok(f.felder.some(x => x.bereich === 'verhaeltnis'));
  const d = ok(u.g.apiMitgliedAufnehmen(Object.assign({ zahlung: { art: 'konto', beitragskonto_id: v.beitragskonto_id } }, basis)));
  const neu = u.obj('Mitglied').find(x => x.mitglied_id === d.mitglieder[0].mitglied_id);
  assert.ok(u.obj('Beitragszuordnung').some(z => z.mitglied_id === neu.mitglied_id && z.verhaeltnis_id === v.verhaeltnis_id));
});

// ---------------------------------------------------------------- Bearbeiten: „Wer zahlt?“

function aktivMitVerhaeltnis(u) {
  const ms = u.obj('Mitglied'), zr = u.obj('Mitgliedschaftszeitraum');
  const artNachId = Object.fromEntries(u.obj('Beitragsart').map(a => [a.beitragsart_id, a]));
  const verhNachId = Object.fromEntries(u.obj('Beitragsverhaeltnis').map(v => [v.verhaeltnis_id, v]));
  const zuordnungen = u.obj('Beitragszuordnung').filter(z => !z.gueltig_bis);
  const aktiv = m => !m.sterbedatum && zr.some(z => z.mitglied_id === m.mitglied_id && !z.austrittsdatum && !z.austritt_wirksam);
  const je = {};
  const einzel = [];
  ms.filter(aktiv).forEach(m => {
    const z = zuordnungen.find(x => x.mitglied_id === m.mitglied_id);
    const v = z ? verhNachId[z.verhaeltnis_id] : null;
    if (!v || v.gueltig_bis || !v.beitragskonto_id) return;
    const art = artNachId[v.beitragsart_id];
    if (art && (art.typ === 'familie' || art.typ === 'ehegatten')) {
      (je[v.verhaeltnis_id] = je[v.verhaeltnis_id] || { verhaeltnis: v, mitglieder: [] }).mitglieder.push(m);
    } else {
      einzel.push({ mitglied: m, verhaeltnis: v });
    }
  });
  return { ms, aktiv, einzel, familie: Object.values(je).find(g => g.mitglieder.length >= 3) };
}

test('Bearbeiten: neues Konto per IBAN für eine Einzelperson, Stammdaten in derselben Sperre', () => {
  const u = als(MV);
  const { einzel } = aktivMitVerhaeltnis(u);
  const { mitglied: m, verhaeltnis: altV } = einzel[0];
  const d = ok(u.g.apiMitgliedSpeichern(m.mitglied_id, m.version, { ort: 'Neufahrn' },
    { zahlung: { art: 'neu', inhaber: { art: 'selbst' }, konto: { zahlweg: 'Lastschrift', iban: 'DE02120300000000202051', mandatsdatum: '2026-11-01' } }, verhaeltnis: { art: 'unveraendert' } }));
  const neu = u.obj('Mitglied').find(x => x.mitglied_id === m.mitglied_id);
  assert.strictEqual(neu.ort, 'Neufahrn');
  const neuV = u.obj('Beitragsverhaeltnis').find(v => v.verhaeltnis_id === altV.verhaeltnis_id);
  assert.notStrictEqual(neuV.beitragskonto_id, altV.beitragskonto_id);
  const k = u.obj('Beitragskonto').find(x => x.beitragskonto_id === neuV.beitragskonto_id);
  assert.strictEqual(k.kontoinhaber_mitglied_id, m.mitglied_id);
  assert.strictEqual(k.mandatsreferenz.startsWith('TSV-2026-'), true);
  assert.ok(d.hinweise.some(h => /Erstlastschrift/.test(h)));
});

test('Bearbeiten: Familienmitglied wechselt das Konto – nur mit „mitVerhaeltnis“ oder Austritt aus dem Verhältnis', () => {
  const u = als(MV);
  const { familie } = aktivMitVerhaeltnis(u);
  const [a] = familie.mitglieder;
  const altV = familie.verhaeltnis;
  const anderes = u.obj('Beitragskonto').find(k => k.aktiv === true && k.beitragskonto_id !== altV.beitragskonto_id);
  const f = fehler(u.g.apiMitgliedSpeichern(a.mitglied_id, a.version, {}, { zahlung: { art: 'konto', beitragskonto_id: anderes.beitragskonto_id }, verhaeltnis: { art: 'unveraendert' } }), 'fachlich');
  assert.ok(f.felder.some(x => x.bereich === 'verhaeltnis'));
  // gesamtes Verhältnis wechselt mit
  ok(u.g.apiMitgliedSpeichern(a.mitglied_id, a.version, {}, { zahlung: { art: 'konto', beitragskonto_id: anderes.beitragskonto_id }, mitVerhaeltnis: true, verhaeltnis: { art: 'unveraendert' } }));
  const neuV = u.obj('Beitragsverhaeltnis').find(v => v.verhaeltnis_id === altV.verhaeltnis_id);
  assert.strictEqual(neuV.beitragskonto_id, anderes.beitragskonto_id);
  const offene = u.obj('Beitragszuordnung').filter(z => z.verhaeltnis_id === altV.verhaeltnis_id && !z.gueltig_bis);
  assert.ok(familie.mitglieder.every(x => offene.some(z => z.mitglied_id === x.mitglied_id)));
});

test('Bearbeiten: Person zahlt über eine andere Person, neue Familie mit deren Zahlern; ohne Kontorecht kein Zahlerwechsel', () => {
  const u = als(MV);
  const { einzel } = aktivMitVerhaeltnis(u);
  const zahler = einzel[0], kind = einzel.find(x => x.verhaeltnis.beitragskonto_id !== zahler.verhaeltnis.beitragskonto_id);
  const d = ok(u.g.apiMitgliedSpeichern(kind.mitglied.mitglied_id, kind.mitglied.version, {}, {
    zahlung: { art: 'konto', beitragskonto_id: zahler.verhaeltnis.beitragskonto_id },
    verhaeltnis: { art: 'neu', beitragsart_id: 4, bezeichnung: 'Familie Test', mit: [zahler.mitglied.mitglied_id] }
  }));
  const zuords = u.obj('Beitragszuordnung').filter(z => !z.gueltig_bis);
  const kz = zuords.find(z => z.mitglied_id === kind.mitglied.mitglied_id);
  const zz = zuords.find(z => z.mitglied_id === zahler.mitglied.mitglied_id);
  assert.ok(kz && zz && kz.verhaeltnis_id === zz.verhaeltnis_id);
  const v = u.obj('Beitragsverhaeltnis').find(x => x.verhaeltnis_id === kz.verhaeltnis_id);
  assert.strictEqual(v.beitragskonto_id, zahler.verhaeltnis.beitragskonto_id);
  assert.strictEqual(v.beitragsart_id, 4);
  assert.strictEqual(u.obj('Beitragsart').find(a => a.beitragsart_id === v.beitragsart_id).betrag, 180);
  assert.ok(Array.isArray(d.hinweise));
  const z2 = u.obj('Mitglied').find(x => x.mitglied_id === zahler.mitglied.mitglied_id);
  const k = als(KASSIER);
  fehler(k.g.apiMitgliedSpeichern(zahler.mitglied.mitglied_id, z2.version, {}, { zahlung: { art: 'keine' } }), 'zugriff');
});
