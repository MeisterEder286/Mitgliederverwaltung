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
  const m = tabs.Mitglied, k = m[0];
  const gemeinschaft = {};
  m.slice(1).forEach(z => { const g = z[k.indexOf('beitragsgemeinschaft_id')]; if (g) (gemeinschaft[g] = gemeinschaft[g] || []).push(z); });
  const familie = Object.values(gemeinschaft).find(l => l.length >= 3);
  const kind = familie.slice().sort((a, b) => b[k.indexOf('geburtsdatum')] - a[k.indexOf('geburtsdatum')])[0];
  kind[k.indexOf('geburtsdatum')] = isoZuSerial('2008-05-10');
  return { tabs, kindId: kind[k.indexOf('mitglied_id')] };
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
    const vorher = ui.objekte('Mitglied').find(m => m.mitglied_id === kindId);
    assert.ok(vorher.beitragsgemeinschaft_id, 'Kind ist in der Familie');
    await ui.page.locator('button', { hasText: 'Auf Einzelbeitrag umstellen' }).click();
    await ui.page.locator('dialog button', { hasText: 'Umstellen' }).click();
    await ui.page.waitForSelector('.meldung:not([hidden])');
    const nachher = ui.objekte('Mitglied').find(m => m.mitglied_id === kindId);
    assert.strictEqual(nachher.beitragsgemeinschaft_id, '', 'aus der Gemeinschaft genommen');
    assert.ok(nachher.beitragsart_id, 'Einzelbeitrag gesetzt');
    assert.strictEqual(nachher.beitragskonto_id, vorher.beitragskonto_id, 'gleiches Konto');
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

test('Familien → Abweichungen → Regeln zuordnen: Vorschläge prüfen und als Sammelaktion speichern', async () => {
  const tabs = erzeugeVerein({ seed: 1, mitglieder: 300 }).tabs;
  const sp = tabs.Beitragsgemeinschaft[0].indexOf('beitragsart_id');
  tabs.Beitragsgemeinschaft.slice(1).forEach(z => { z[sp] = ''; });   // Bestand vor der Einführung der Regeln
  const ui = await starteOberflaeche({ rolle: 'Mitgliederverwalter', tabs });
  const p = ui.page;
  try {
    await ui.oeffne('familien');
    await p.getByRole('tab', { name: 'Abweichungen' }).click();
    await p.waitForSelector('text=noch keine Regel');
    await p.locator('button', { hasText: 'Regeln zuordnen' }).click();
    await p.waitForSelector('.fam-zuordnung');
    const anzahl = await p.locator('.fam-zuordnung').count();
    assert.ok(anzahl > 0);
    await breiteOk(ui);
    await p.locator('#fam-alle').check();
    await p.locator('button', { hasText: 'Ausgewählte zuordnen' }).click();
    await p.waitForSelector('text=Eingestellte Regeln');
    const ohne = ui.objekte('Beitragsgemeinschaft').filter(g => g.aktiv === true && !g.beitragsart_id);
    const aktiveGem = new Set(ui.objekte('Mitglied').filter(m => m.status === 'aktiv' && m.beitragsgemeinschaft_id).map(m => m.beitragsgemeinschaft_id));
    assert.strictEqual(ohne.filter(g => aktiveGem.has(g.beitragsgemeinschaft_id)).length, 0, 'alle aktiven Gemeinschaften haben eine Regel');
    assert.strictEqual(await p.locator('text=noch keine Regel').count(), 0);
    assert.deepStrictEqual(ui.fehler, []);
  } finally { await ui.schliessen(); }
});

test('Mitglied-Detail: Reiter „Zahlungen“ mit Historie und Ausbildung erfassen; Konto-Detail mit Zahlungshistorie', async () => {
  const { tabs } = vereinMitAusscheider();
  const ui = await starteOberflaeche({ rolle: 'Mitgliederverwalter', tabs });
  try {
    const m = ui.objekte('Mitglied').find(x => x.beitragsgemeinschaft_id && x.beitragskonto_id);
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
    await ui.page.evaluate(id => App.daten.lade('finanzen').then(() => App.zeige('konto', { id: id })), m.beitragskonto_id);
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
