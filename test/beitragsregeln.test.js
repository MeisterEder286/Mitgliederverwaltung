/**
 * Tests für die Beitragsregeln (Kombi-Beitragsarten typ = 'familie' | 'ehegatten', explizite Rollen,
 * Altersgrenzen) in src/lib/familie.js:
 * Einstellungen je Regel, Prüfung eines Beitragsverhältnisses (Familie.pruefeVerhaeltnis),
 * Bericht der Abweichungen, Datenqualität (Pruefregeln), Übernahme bei der Neuaufnahme und im Finanzbereich.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { ladeProjekt, rein } = require('./hilfe/projekt');
const { erzeugeFakes } = require('./hilfe/gas-fakes');
const { erzeugeVerein, alsObjekte } = require('./daten/generator');

const HEUTE = '2026-10-25';
const g0 = ladeProjekt({});
const KONFIG = { familie_kinder_bis_alter: '17', familie_ausbildung_bis_alter: '25', familie_umstellung_stichtag: '01.01.' };
const FAMILIE = { beitragsart_id: 4, typ: 'familie', bezeichnung: 'Familienbeitrag', betrag: 180, max_erwachsene: 2, max_kinder: null, kinder_bis_alter: 17, ausbildung_bis_alter: 25, aktiv: true };
const EHE = { beitragsart_id: 5, typ: 'ehegatten', bezeichnung: 'Ehegattenbeitrag', betrag: 150, max_erwachsene: 2, max_kinder: 0, kinder_bis_alter: null, ausbildung_bis_alter: null, aktiv: true };

function bestand(verhaeltnis, personen) {
  const d = {
    Beitragsart: [
      { beitragsart_id: 1, typ: 'einzel', bezeichnung: 'Erwachsene', betrag: 100, alter_von: 18, alter_bis: null, aktiv: true },
      { beitragsart_id: 2, typ: 'einzel', bezeichnung: 'Kinderbeitrag (bis 18)', betrag: 45, alter_von: 0, alter_bis: 17, aktiv: true },
      FAMILIE, EHE
    ],
    Beitragsverhaeltnis: [Object.assign({ verhaeltnis_id: 1, bezeichnung: 'Familie Huber', beitragskonto_id: 1, gueltig_von: '2010-01-01', version: 1 }, verhaeltnis)],
    Beitragszuordnung: [],
    Beitragskonto: [{ beitragskonto_id: 1, kontoinhaber_name: 'Huber, Max', kontoinhaber_mitglied_id: 1, zahlweg: 'Lastschrift', aktiv: true }],
    Mitglied: [], Mitgliedschaftszeitraum: []
  };
  personen.forEach((p, i) => {
    const id = i + 1;
    const { rolle, ...mitgliedFelder } = p;
    d.Mitglied.push(Object.assign({ mitglied_id: id, vorname: 'P' + i, nachname: 'Huber', version: 1 }, mitgliedFelder));
    d.Mitgliedschaftszeitraum.push({ zeitraum_id: id, mitglied_id: id, eintrittsdatum: '2010-01-01' });
    d.Beitragszuordnung.push({ zuordnung_id: id, verhaeltnis_id: 1, mitglied_id: id, rolle: rolle || 'erwachsener', gueltig_von: '2010-01-01', version: 1 });
  });
  return d;
}
const regeln = l => rein(l).map(a => a.regel).sort();

test('Familienbeitrag nach Regel: 2 Erwachsene + Kinder passen, Kind in Ausbildung zählt mit', () => {
  const d = bestand({ beitragsart_id: 4 }, [
    { geburtsdatum: '1975-03-01', rolle: 'erwachsener' }, { geburtsdatum: '1977-06-01', rolle: 'erwachsener' },
    { geburtsdatum: '2012-01-01', rolle: 'kind' }, { geburtsdatum: '2014-01-01', rolle: 'kind' },
    { geburtsdatum: '2004-05-01', rolle: 'kind', ausbildung_art: 'Studium', ausbildung_bis: '2028-09-30', ausbildung_nachweis_am: '2026-09-01' }
  ]);
  assert.deepStrictEqual(regeln(g0.Familie.abweichungen(d, KONFIG, HEUTE)), []);
  assert.strictEqual(g0.Familie.regelText(FAMILIE, KONFIG), '2 Erwachsene, beliebig viele Kinder bis 18, in Ausbildung bis 25');
});

test('Explizite Rolle (Option A): Ehepaar mit >15 Jahren Altersunterschied wird ohne Heuristik als 2 Erwachsene geprüft', () => {
  const d = bestand({ beitragsart_id: 5, bezeichnung: 'Ehepaar Groß-Jung' }, [
    { geburtsdatum: '1965-03-01', rolle: 'erwachsener' },
    { geburtsdatum: '1988-07-15', rolle: 'erwachsener' }   // 23 Jahre Altersunterschied
  ]);
  const res = rein(g0.Familie.pruefeVerhaeltnis(
    d.Beitragsverhaeltnis[0], EHE,
    [{ mitglied: d.Mitglied[0], rolle: 'erwachsener' }, { mitglied: d.Mitglied[1], rolle: 'erwachsener' }],
    '2026-01-01', HEUTE, KONFIG
  ));
  assert.strictEqual(res.erwachsene, 2);
  assert.strictEqual(res.kinder, 0);
  assert.deepStrictEqual(res.abweichungen, []);
  assert.deepStrictEqual(regeln(g0.Familie.abweichungen(d, KONFIG, HEUTE)), []);
});

test('Abweichungen: Kind zu alt ohne Ausbildung, Ausbildungsende fehlt, Sonderbetrag aktiv, Kinderbeitrag über 18, Rolle unpassend', () => {
  const d = bestand({ beitragsart_id: 4, sonderbetrag: 170 }, [
    { geburtsdatum: '1975-03-01', rolle: 'erwachsener' }, { geburtsdatum: '1977-06-01', rolle: 'erwachsener' },
    { geburtsdatum: '2005-02-01', rolle: 'kind' },                                     // 20, keine Ausbildung → fällt raus
    { geburtsdatum: '2006-02-01', rolle: 'kind', ausbildung_art: 'Ausbildung' }        // 19, Art ohne Ende
  ]);
  d.Mitglied.push({ mitglied_id: 9, vorname: 'Einzel', nachname: 'Groß', geburtsdatum: '2007-01-15', version: 1 });
  d.Mitgliedschaftszeitraum.push({ zeitraum_id: 9, mitglied_id: 9, eintrittsdatum: '2015-01-01' });
  d.Beitragsverhaeltnis.push({ verhaeltnis_id: 2, beitragsart_id: 2, beitragskonto_id: 1, gueltig_von: '2015-01-01', version: 1 });
  d.Beitragszuordnung.push({ zuordnung_id: 9, verhaeltnis_id: 2, mitglied_id: 9, rolle: 'einzel', gueltig_von: '2015-01-01', version: 1 });
  const l = g0.Familie.abweichungen(d, KONFIG, HEUTE);
  const r = regeln(l);
  assert.ok(r.includes('kind_zu_alt'), r);
  assert.ok(r.includes('ausbildung_ende_fehlt'), r);
  assert.ok(r.includes('sonderbetrag_aktiv'), r);
  assert.ok(r.includes('beitragsart_alter'), r);
  assert.ok(l.find(a => a.regel === 'beitragsart_alter').meldung.includes('Kinderbeitrag'));
  assert.ok(l.every(a => a.titel && a.schwere));

  // Unpassende Rolle: 'einzel' im Kombi-Verhältnis bzw. 'kind' im Einzel-Verhältnis
  const d2 = bestand({ beitragsart_id: 4 }, [
    { geburtsdatum: '1975-03-01', rolle: 'erwachsener' },
    { geburtsdatum: '1977-06-01', rolle: 'einzel' }
  ]);
  assert.ok(regeln(g0.Familie.abweichungen(d2, KONFIG, HEUTE)).includes('rolle_unpassend'));
});

test('Ehegattenbeitrag: Kind und dritter Erwachsener sind Abweichungen, keine Verlängerung durch Ausbildung', () => {
  const d = bestand({ beitragsart_id: 5, bezeichnung: 'Ehepaar Huber' }, [
    { geburtsdatum: '1975-03-01', rolle: 'erwachsener' },
    { geburtsdatum: '1977-06-01', rolle: 'erwachsener' },
    { geburtsdatum: '1976-01-01', rolle: 'erwachsener' },
    { geburtsdatum: '2015-01-01', rolle: 'kind' }
  ]);
  const r = regeln(g0.Familie.abweichungen(d, KONFIG, HEUTE));
  assert.ok(r.includes('zu_viele_erwachsene'), r);
  assert.ok(r.includes('zu_viele_kinder'), r);
  const e = g0.Familie.einstellungenFuer(KONFIG, EHE);
  assert.strictEqual(e.ausbildungBis, null);
});

test('Kombi-Verhältnis mit nur einer Person und inaktiver Beitragsart wird gemeldet; Datenqualität enthält die Beitragsregeln', () => {
  const d = bestand({ beitragsart_id: 4 }, [{ geburtsdatum: '1975-03-01', rolle: 'erwachsener' }]);
  d.Beitragsart = d.Beitragsart.map(a => a.beitragsart_id === 4 ? Object.assign({}, a, { aktiv: false }) : a);
  const r = regeln(g0.Familie.abweichungen(d, KONFIG, HEUTE));
  assert.ok(r.includes('regel_inaktiv') && r.includes('nur_eine_person'), r);
  const befunde = rein(g0.Pruefregeln.pruefe(d, HEUTE, KONFIG));
  assert.ok(befunde.some(b => b.regel === 'beitrag_nur_eine_person'));
  assert.ok(befunde.some(b => b.regel === 'beitrag_regel_inaktiv'));
  assert.ok(g0.Pruefregeln.REGELN.beitrag_nur_eine_person.titel.startsWith('Beitragsregel'));
});

const MV = 'verwaltung@tsv-ergoldsbach.de';
function als(email) {
  const verein = erzeugeVerein({ seed: 9, mitglieder: 150 });
  const f = erzeugeFakes({ tabs: verein.tabs, email, eigentuemer: MV });
  return { f, g: ladeProjekt(f.globale), obj: tab => alsObjekte({ [tab]: f.daten(tab) })[tab] };
}
function ok(a) { a = rein(a); assert.strictEqual(a.ok, true, JSON.stringify(a.fehler)); return a.daten; }

test('Neuaufnahme mit Kombi-Verhältnis: Tarif aus Beitragsart, Abweichungen als Hinweis; Bericht über die API', () => {
  const u = als(MV);
  const d = ok(u.g.apiMitgliedAufnehmen({
    eintrittsdatum: '2026-11-01',
    personen: [
      { mitglied: { vorname: 'Ada', nachname: 'Regelprobe', geburtsdatum: '1980-01-01' }, rolle: 'erwachsener' },
      { mitglied: { vorname: 'Bo', nachname: 'Regelprobe', geburtsdatum: '1981-01-01' }, rolle: 'erwachsener' },
      { mitglied: { vorname: 'Cy', nachname: 'Regelprobe', geburtsdatum: '1979-01-01' }, rolle: 'erwachsener' }
    ],
    zahlung: { art: 'neu', inhaber: { art: 'antrag', index: 0 }, konto: { zahlweg: 'Überweisung' } },
    verhaeltnis: { art: 'neu', beitragsart_id: 5, bezeichnung: 'Ehepaar Regelprobe' }
  }));
  const verh = u.obj('Beitragsverhaeltnis').find(x => x.verhaeltnis_id === d.verhaeltnis_id);
  assert.strictEqual(verh.beitragsart_id, 5);
  assert.ok(verh.sonderbetrag === null || verh.sonderbetrag === '');
  assert.ok(d.hinweise.some(h => /^Abweichung: .*3 Erwachsene/.test(h)), JSON.stringify(d.hinweise));
  const b = ok(u.g.apiFamilieAbweichungen());
  assert.ok(b.regeln.some(r => r.bezeichnung === 'Ehegattenbeitrag' && /keine Kinder/.test(r.text)));
  assert.ok(b.abweichungen.some(a => a.verhaeltnis_id === d.verhaeltnis_id && a.regel === 'zu_viele_erwachsene'));
});

test('Finanzen: Beitragsverhältnis anlegen mit Tarif (ohne Sonderbetrag), Sonderbetrag setzen und wieder leeren', () => {
  const u = als(MV);
  const kontoId = u.obj('Beitragskonto')[0].beitragskonto_id;
  const r = ok(u.g.apiFinanzenVerhaeltnisSpeichern(null, null, { bezeichnung: 'Familie Test', beitragsart_id: 4, beitragskonto_id: kontoId }));
  let v = u.obj('Beitragsverhaeltnis').find(x => x.verhaeltnis_id === r.verhaeltnis_id);
  assert.strictEqual(v.beitragsart_id, 4);
  assert.ok(v.sonderbetrag === null || v.sonderbetrag === '');
  ok(u.g.apiFinanzenVerhaeltnisSpeichern(v.verhaeltnis_id, v.version, { sonderbetrag: 200 }));
  v = u.obj('Beitragsverhaeltnis').find(x => x.verhaeltnis_id === r.verhaeltnis_id);
  assert.strictEqual(v.sonderbetrag, 200);
  ok(u.g.apiFinanzenVerhaeltnisSpeichern(v.verhaeltnis_id, v.version, { beitragsart_id: 5, sonderbetrag: null }));
  v = u.obj('Beitragsverhaeltnis').find(x => x.verhaeltnis_id === r.verhaeltnis_id);
  assert.strictEqual(v.beitragsart_id, 5);
  assert.ok(v.sonderbetrag === null || v.sonderbetrag === '');
  const f = rein(u.g.apiFinanzenVerhaeltnisSpeichern(null, null, { bezeichnung: 'X', beitragsart_id: 999 }));
  assert.strictEqual(f.ok, false);
});

