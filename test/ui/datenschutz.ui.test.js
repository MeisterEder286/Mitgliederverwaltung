/**
 * Oberflächentest Datenschutz (src/client/ansicht_datenschutz.html): Einwilligung erfassen, Betroffenenanfrage mit
 * Auskunft, Anonymisieren über die Löschliste (mit Bestätigungswort), Protokoll; Kassier sieht nur das Protokoll.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { starteOberflaeche } = require('./harness');

test('Einwilligung erfassen und Anfrage mit Auskunft', async () => {
  const ui = await starteOberflaeche({ rolle: 'Mitgliederverwalter' });
  try {
    const p = ui.page;
    await ui.oeffne('datenschutz');
    await p.getByText('Übersicht je Art').waitFor();
    const m = await p.evaluate(() => App.daten.liste('mitglieder').find(x => x.status_abgeleitet === 'aktiv' && x.nachname));
    const vorher = ui.objekte('Einwilligung').length;
    await p.getByRole('searchbox', { name: 'Person suchen' }).fill(m.mitgliedsnummer);
    await p.locator('.ds-person li button').first().click();
    await p.getByRole('button', { name: 'Einwilligung erfassen' }).click();
    const dlg = p.locator('dialog');
    await dlg.getByLabel('Art *').selectOption('Fotos und Videos');
    await dlg.getByRole('button', { name: 'Speichern' }).click();
    await p.getByText('Einwilligung gespeichert.').waitFor();
    assert.strictEqual(ui.objekte('Einwilligung').length, vorher + 1);

    await p.getByRole('tab', { name: 'Anfragen' }).click();
    await p.getByRole('button', { name: 'Anfrage anlegen' }).click();
    const d2 = p.locator('dialog');
    await d2.getByRole('searchbox').fill(m.mitgliedsnummer);
    await d2.locator('.ds-person li button').first().click();
    await d2.getByLabel('Art').selectOption('Auskunft (Art. 15)');
    await d2.getByLabel('Umfang').fill('Alle Daten');
    await d2.getByRole('button', { name: 'Speichern' }).click();
    await p.getByText('Anfrage gespeichert.').waitFor();
    assert.strictEqual(ui.objekte('Betroffenenanfrage').length, 1);
    await p.locator('table tbody tr').first().click();
    await p.locator('dialog').getByRole('button', { name: 'Auskunft erstellen' }).click();
    await p.getByText(/Auskunft nach Art. 15 DSGVO –/).waitFor();
    assert.ok(ui.objekte('_Protokoll').some(x => x.aktion === 'exportiert'));
    assert.deepStrictEqual(ui.fehler, []);
  } finally { await ui.schliessen(); }
});

test('Löschliste: anonymisieren nur mit Bestätigungswort; Protokoll zeigt den Vorgang', async () => {
  const ui = await starteOberflaeche({ rolle: 'Mitgliederverwalter' });
  try {
    const p = ui.page;
    await p.evaluate(() => App.zeige('datenschutz', { reiter: 'loeschliste' }));
    await p.getByRole('heading', { name: /^Anonymisieren/ }).waitFor();
    await p.getByRole('button', { name: 'Vorschau …' }).first().click();
    const dlg = p.locator('dialog');
    await dlg.getByText(/wird anonymisiert/).waitFor();
    await dlg.getByLabel('Bestätigungswort ANONYMISIEREN').fill('falsch');
    await dlg.getByRole('button', { name: 'Anonymisieren' }).click();
    await p.getByText('Bitte genau ANONYMISIEREN eingeben.').waitFor();
    assert.ok(!ui.objekte('Mitglied').some(m => m.anonymisiert === 'ja' && m.version > 1));
    await dlg.getByLabel('Bestätigungswort ANONYMISIEREN').fill('ANONYMISIEREN');
    await dlg.getByRole('button', { name: 'Anonymisieren' }).click();
    await p.getByText(/^Anonymisiert:/).waitFor();
    assert.ok(ui.objekte('Mitglied').some(m => m.anonymisiert === 'ja'));
    await p.getByRole('tab', { name: 'Protokoll' }).click();
    await p.getByRole('cell', { name: 'anonymisiert', exact: true }).first().waitFor();
    assert.deepStrictEqual(ui.fehler, []);
  } finally { await ui.schliessen(); }
});

test('Kassier sieht nur das (gefilterte) Protokoll, Abteilungsleiter gar nichts', async () => {
  const ui = await starteOberflaeche({ rolle: 'Kassier' });
  try {
    const p = ui.page;
    assert.ok((await ui.navAnsichten()).includes('Datenschutz'), 'Datenschutz fehlt in der Navigation des Kassiers');
    await ui.oeffne('datenschutz');
    await p.getByRole('heading', { name: 'Änderungsprotokoll' }).waitFor();
    assert.strictEqual(await p.getByRole('tab', { name: 'Einwilligungen' }).count(), 0);
    await p.getByText(/Seite 1 von/).waitFor();
    assert.deepStrictEqual(ui.fehler, []);
  } finally { await ui.schliessen(); }
  const al = await starteOberflaeche({ rolle: 'Abteilungsleiter' });
  try {
    assert.ok(!(await al.navAnsichten()).includes('Datenschutz'));
    const r = await al.page.evaluate(() => App.rufe('apiDatenschutzLoeschliste', App.still).then(() => 'ok', e => e.art));
    assert.strictEqual(r, 'zugriff');
  } finally { await al.schliessen(); }
});

test('F-1010: gesperrte Person (Art. 18) – Hinweis im Detail, kein Bearbeiten/Schreiben, Sperre aufheben', async () => {
  const ui = await starteOberflaeche({ rolle: 'Mitgliederverwalter', breite: 1280 });
  try {
    const p = ui.page;
    await p.evaluate(() => App.zeige('datenschutz', { reiter: 'loeschliste' }));
    const zeile = p.locator('table tr', { has: p.getByRole('button', { name: 'Sperren', exact: true }) }).first();
    await zeile.waitFor();
    const k = (await p.evaluate(() => App.rufe('apiDatenschutzLoeschliste'))).kandidaten.find(x => x.stufe === 'sperren');
    await p.locator('table tr', { hasText: k.person }).getByRole('button', { name: 'Sperren', exact: true }).click();
    await p.locator('dialog[open] button').last().click().catch(() => {});
    await p.waitForFunction(id => (App.daten.hole('mitglieder', id) || {}).verarbeitung_eingeschraenkt === true, k.mitglied_id);
    await p.evaluate(id => App.zeige('mitglied', { id }), k.mitglied_id);
    await p.getByText(/gesperrt \(Art\. 18\)/).waitFor();
    assert.strictEqual(await p.locator('.knopfleiste button', { hasText: /^Bearbeiten$/ }).count(), 0);
    assert.strictEqual(await p.locator('.knopfleiste button', { hasText: /schreiben|Schreiben …/ }).count(), 0);
    const m = await p.evaluate(id => App.daten.hole('mitglieder', id), k.mitglied_id);
    const r = await p.evaluate(([id, v]) => Promise.all([
      App.rufe('apiMitgliedSpeichern', id, v, { bemerkung: 'x' }, null, App.still).then(() => 'ok', e => e.message),
      App.rufe('apiKorrespondenzSerienExport', { mitglied_ids: [id] }, {}, App.still).then(() => 'ok', e => e.message)
    ]), [k.mitglied_id, m.version]);
    assert.match(r[0], /Art\. 18/);
    assert.match(r[1], /Art\. 18/);
    await p.getByRole('button', { name: 'Sperre aufheben' }).click();
    await p.locator('dialog[open] button', { hasText: 'Sperre aufheben' }).click();
    await p.locator('.knopfleiste button', { hasText: /^Bearbeiten$/ }).waitFor();
    assert.strictEqual(ui.objekte('Mitglied').find(x => x.mitglied_id === k.mitglied_id).verarbeitung_eingeschraenkt, 'nein');
    assert.deepStrictEqual(ui.fehler, []);
  } finally { await ui.schliessen(); }
});

test('F-1008: „Fotoliste (CSV)“ wird im Protokoll als Export vermerkt', async () => {
  const ui = await starteOberflaeche({ rolle: 'Mitgliederverwalter', breite: 1280 });
  try {
    const p = ui.page;
    await ui.oeffne('datenschutz');
    await p.getByRole('button', { name: 'Fotoliste (CSV)' }).click();
    await ui.ruhig();
    assert.ok(ui.downloads.some(d => /^Fotoeinwilligungen_/.test(d.name)));
    assert.ok(ui.objekte('_Protokoll').some(x => x.aktion === 'exportiert' && /Fotoeinwilligungen/.test(x.kommentar)));
    assert.deepStrictEqual(ui.fehler, []);
  } finally { await ui.schliessen(); }
});

test('F-1012: Feldbeschriftungen in Anfrage- und Einwilligungsdialog mit Umlauten', async () => {
  const ui = await starteOberflaeche({ rolle: 'Mitgliederverwalter', breite: 1280 });
  try {
    const p = ui.page;
    await ui.oeffne('datenschutz', { reiter: 'anfragen' });
    await p.getByRole('button', { name: 'Anfrage anlegen' }).click();
    const labels = (await p.locator('dialog[open] label').allTextContents()).join(' | ');
    assert.match(labels, /Eingangskanal/);
    assert.doesNotMatch(labels, /Rueck|Geprue|Eingang kanal/);
    await p.locator('dialog[open] button', { hasText: 'Abbrechen' }).click();
    const m = await p.evaluate(() => App.daten.liste('mitglieder').find(x => x.status_abgeleitet === 'aktiv'));
    await ui.oeffne('datenschutz');
    await p.getByRole('searchbox', { name: 'Person suchen' }).fill(m.mitgliedsnummer);
    await p.locator('.ds-person li button').first().click();
    await p.getByRole('button', { name: 'Einwilligung erfassen' }).click();
    const l2 = (await p.locator('dialog[open] label').allTextContents()).join(' | ');
    assert.match(l2, /Form der Erteilung/);
    assert.match(l2, /Ablage des Nachweises/);
    assert.deepStrictEqual(ui.fehler, []);
  } finally { await ui.schliessen(); }
});
