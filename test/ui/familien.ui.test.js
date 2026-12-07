/**
 * Oberflächentest Familien & Zahlungen: Familien-Ansicht (alle Reiter), Umstellung eines Ausscheiders auf
 * Einzelbeitrag, Reiter „Zahlungen“ im Mitglied-Detail, Zahlungshistorie im Konto-Detail, Finanzen-Reiter
 * „Rechnungen“/„Jahresübersicht“; 360 px ohne waagrechtes Scrollen, keine JS-Fehler. Läuft mit npm run test:ui.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { starteOberflaeche } = require('./harness');
const { erzeugeVerein } = require('../daten/generator');
const { isoZuSerial } = require('../hilfe/gas-fakes');

async function breiteOk(ui) {
  const b = await ui.page.evaluate(() => document.documentElement.scrollWidth);
  assert.ok(b <= 360, 'waagrechtes Scrollen: ' + b);
}

/** Synthetischer Verein, in dem ein Kind sicher 2027 aus der Familie fällt (Geburtsdatum auf 2008-05-10 gesetzt). */
function vereinMitAusscheider() {
  const tabs = erzeugeVerein({ seed: 1, mitglieder: 300 }).tabs;
  const m = tabs.Mitglied, km = m[0];
  const ba = tabs.Beitragsart, kba = ba[0];
  const bv = tabs.Beitragsverhaeltnis, kbv = bv[0];
  const bz = tabs.Beitragszuordnung, kbz = bz[0];
  const famArten = new Set(ba.slice(1).filter(z => z[kba.indexOf('typ')] === 'familie').map(z => z[kba.indexOf('beitragsart_id')]));
  const aktivFamV = new Set(bv.slice(1).filter(z => famArten.has(z[kbv.indexOf('beitragsart_id')]) && !z[kbv.indexOf('gueltig_bis')]).map(z => z[kbv.indexOf('verhaeltnis_id')]));
  const mById = new Map(m.slice(1).map(z => [z[km.indexOf('mitglied_id')], z]));
  const jeV = {};
  bz.slice(1).forEach(z => {
    const vid = z[kbz.indexOf('verhaeltnis_id')];
    if (!aktivFamV.has(vid) || z[kbz.indexOf('gueltig_bis')]) return;
    const pers = mById.get(z[kbz.indexOf('mitglied_id')]);
    if (pers && pers[km.indexOf('status')] === 'aktiv') (jeV[vid] = jeV[vid] || []).push(pers);
  });
  const familie = Object.values(jeV).find(l => l.length >= 3);
  const kind = familie.slice().sort((a, b) => b[km.indexOf('geburtsdatum')] - a[km.indexOf('geburtsdatum')])[0];
  kind[km.indexOf('geburtsdatum')] = isoZuSerial('2008-05-10');
  return { tabs, kindId: kind[km.indexOf('mitglied_id')] };
}

test('Familien: Übersicht, Ausscheider umstellen, Ausbildung, Prognose (Mitgliederverwalter, 360 px)', async () => {
  const { tabs, kindId } = vereinMitAusscheider();
  const ui = await starteOberflaeche({ rolle: 'Mitgliederverwalter', tabs });
  try {
    await ui.oeffne('familien');
    await ui.page.waitForSelector('.fam-karte');
    await breiteOk(ui);
    await ui.page.getByRole('tab', { name: 'Fallen heraus' }).click();
    await ui.page.waitForSelector('text=Auf Einzelbeitrag umstellen');
    await breiteOk(ui);
    const vorherZ = ui.objekte('Beitragszuordnung').find(z => z.mitglied_id === kindId && !z.gueltig_bis);
    const vorherV = vorherZ && ui.objekte('Beitragsverhaeltnis').find(v => v.verhaeltnis_id === vorherZ.verhaeltnis_id);
    assert.ok(vorherZ && vorherV, 'Kind ist in einem aktiven Familien-Beitragsverhältnis');
    await ui.page.locator('button', { hasText: 'Auf Einzelbeitrag umstellen' }).click();
    await ui.page.locator('dialog button', { hasText: 'Umstellen' }).click();
    await ui.page.waitForSelector('.meldung:not([hidden])');
    const altZ = ui.objekte('Beitragszuordnung').find(z => z.zuordnung_id === vorherZ.zuordnung_id);
    assert.ok(altZ && altZ.gueltig_bis, 'alte Familienzuordnung beendet');
    const neuZ = ui.objekte('Beitragszuordnung').find(z => z.mitglied_id === kindId && z.zuordnung_id !== vorherZ.zuordnung_id && !z.gueltig_bis);
    assert.ok(neuZ && neuZ.rolle === 'einzel', 'neue Einzelzuordnung angelegt');
    const nachherV = ui.objekte('Beitragsverhaeltnis').find(v => v.verhaeltnis_id === neuZ.verhaeltnis_id);
    assert.ok(nachherV && nachherV.beitragsart_id, 'Einzelbeitrag gesetzt');
    assert.strictEqual(nachherV.beitragskonto_id, vorherV.beitragskonto_id, 'gleiches Konto');
    await ui.page.getByRole('tab', { name: 'Ausbildung/Studium' }).click();
    await ui.page.waitForSelector('text=mit Ausbildung/Studium');
    await ui.page.getByRole('tab', { name: 'Prognose' }).click();
    await ui.page.waitForSelector('.fam-balken svg');
    await breiteOk(ui);
    assert.deepStrictEqual(ui.fehler, []);
  } finally { await ui.schliessen(); }
});

test('Familien → Abweichungen: Regeln, Kind über der Altersgrenze gemeldet; Regeln in den Stammdaten einstellbar', async () => {
  const { tabs, kindId } = vereinMitAusscheider();
  // Kind ist heute (Stichtag 01.01.2026) 17 – auf 2005 setzen, damit es schon jetzt über der Grenze liegt
  const k = tabs.Mitglied[0];
  tabs.Mitglied.find(z => z[k.indexOf('mitglied_id')] === kindId)[k.indexOf('geburtsdatum')] = isoZuSerial('2005-05-10');
  const ui = await starteOberflaeche({ rolle: 'Mitgliederverwalter', tabs });
  try {
    await ui.oeffne('familien');
    await ui.page.getByRole('tab', { name: 'Abweichungen' }).click();
    await ui.page.waitForSelector('text=Eingestellte Regeln');
    assert.ok(await ui.page.locator('.fam-regeln li', { hasText: 'Familienbeitrag' }).count());
    await ui.page.waitForSelector('td:has-text("Altersgrenze erreicht")');
    await breiteOk(ui);
    await ui.page.locator('button', { hasText: 'Regeln einstellen' }).click();
    await ui.page.waitForFunction(() => App.aktuell().schluessel === 'verwaltung');
    await ui.page.waitForSelector('td:has-text("Ehegattenbeitrag")');
    assert.deepStrictEqual(ui.fehler, []);
  } finally { await ui.schliessen(); }
});

test('Mitglied-Detail: Reiter „Zahlungen“ mit Historie und Ausbildung erfassen; Konto-Detail mit Zahlungshistorie', async () => {
  const { tabs } = vereinMitAusscheider();
  const ui = await starteOberflaeche({ rolle: 'Mitgliederverwalter', tabs });
  try {
    const kombiArten = new Set(ui.objekte('Beitragsart').filter(a => a.typ === 'familie' || a.typ === 'ehegatten').map(a => a.beitragsart_id));
    const vMap = new Map(ui.objekte('Beitragsverhaeltnis').map(v => [v.verhaeltnis_id, v]));
    const z = ui.objekte('Beitragszuordnung').find(x => {
      if (x.gueltig_bis) return false;
      const v = vMap.get(x.verhaeltnis_id);
      return v && !v.gueltig_bis && v.beitragskonto_id && kombiArten.has(v.beitragsart_id);
    });
    const m = ui.objekte('Mitglied').find(x => x.mitglied_id === z.mitglied_id);
    const kontoId = vMap.get(z.verhaeltnis_id).beitragskonto_id;
    await ui.page.evaluate(id => App.zeige('mitglied', { id: id, reiter: 'zahlungen' }), m.mitglied_id);
    await ui.page.waitForSelector('text=Ein Klick auf ein Jahr');
    // eine Jahrestabelle, Einzelposten je Jahr aufklappbar
    const jahr = ui.page.locator('#mitglied-teil-zahlungen .aufklappknopf').first();
    await jahr.click();
    assert.strictEqual(await jahr.getAttribute('aria-expanded'), 'true');
    await ui.page.waitForSelector('#mitglied-teil-zahlungen tr.aufgeklappt th:has-text("Mahnst.")');
    assert.strictEqual(await ui.page.locator('text=Sollstellungen des Kontos').count(), 0, 'keine zweite Tabelle');
    assert.strictEqual(await ui.page.locator('#mitglied-teil-beitrag', { hasText: 'Familienbeitrag und Ausbildung' }).count(), 1);
    await breiteOk(ui);
    await jahr.click();
    assert.strictEqual(await ui.page.locator('tr.aufgeklappt').count(), 0);
    // Ausbildung erfassen
    await ui.page.getByLabel('Schule/Studium/Ausbildung').selectOption('Studium');
    await ui.page.getByLabel('voraussichtlich bis (prognostiziert)').fill('30.09.2028');
    await ui.page.locator('button', { hasText: 'Ausbildung speichern' }).click();
    for (let i = 0; i < 50 && ui.objekte('Mitglied').find(x => x.mitglied_id === m.mitglied_id).ausbildung_art !== 'Studium'; i++) await ui.page.waitForTimeout(100);
    const neu = ui.objekte('Mitglied').find(x => x.mitglied_id === m.mitglied_id);
    assert.strictEqual(neu.ausbildung_art, 'Studium');
    // Konto-Detail
    await ui.page.evaluate(id => App.daten.lade('finanzen').then(() => App.zeige('konto', { id: id })), kontoId);
    await ui.page.waitForSelector('text=Zahlungshistorie (alle Jahre)');
    await ui.page.locator('button', { hasText: /^Anzeigen$/ }).click();
    await ui.page.waitForFunction(() => Array.from(document.querySelectorAll('th')).some(t => /Gebühren/.test(t.textContent)));
    await breiteOk(ui);
    assert.deepStrictEqual(ui.fehler, []);
  } finally { await ui.schliessen(); }
});

test('Finanzen: Rechnungen und Jahresübersicht (Kasse); Abteilungsleiter sieht weder Familien noch Zahlungen', async () => {
  const ui = await starteOberflaeche({ rolle: 'Kassier' });
  try {
    await ui.page.locator('#navigation button', { hasText: 'Finanzen' }).click();
    await ui.page.getByRole('tab', { name: 'Rechnungen' }).click();
    await ui.page.waitForSelector('text=offene Rechnungen');
    await ui.page.getByRole('tab', { name: 'Jahresübersicht' }).click();
    await ui.page.waitForSelector('text=Summen aller Beitragsjahre');
    await breiteOk(ui);
    // Kasse darf nicht umstellen: Knopf fehlt
    await ui.oeffne('familien');
    await ui.page.getByRole('tab', { name: 'Fallen heraus' }).click();
    await ui.page.waitForSelector('text=aus dem Familienbeitrag heraus');
    assert.strictEqual(await ui.page.locator('button', { hasText: 'Auf Einzelbeitrag umstellen' }).count(), 0);
    assert.deepStrictEqual(ui.fehler, []);
  } finally { await ui.schliessen(); }
  const al = await starteOberflaeche({ rolle: 'Abteilungsleiter' });
  try {
    const nav = await al.navAnsichten();
    assert.ok(!nav.includes('Familien'));
    const a = await al.page.evaluate(() => new Promise(r => google.script.run.withSuccessHandler(r).apiFamilieBezahlhistorie(1)));
    assert.strictEqual(a.ok, false);
    assert.strictEqual(a.fehler.art, 'zugriff');
  } finally { await al.schliessen(); }
});

test('F-1309: CSV „Familienübersicht“ wird mit ASCII-Dateinamen und Endung gespeichert', async () => {
  const ui = await starteOberflaeche({ rolle: 'Mitgliederverwalter', breite: 1280 });
  try {
    const p = ui.page;
    await ui.oeffne('familien');
    await ui.ruhig();
    await p.locator('#inhalt button', { hasText: /^CSV$/ }).first().click();
    await ui.ruhig();
    await ui.downloadsFertig();
    assert.ok(ui.downloads.some(d => /^Familienuebersicht_\d{4}\.csv$/.test(d.name)), JSON.stringify(ui.downloads.map(d => d.name)));
    assert.deepStrictEqual(ui.fehler, []);
  } finally { await ui.schliessen(); }
});
