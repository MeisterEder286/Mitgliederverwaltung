/**
 * Oberflächentests Hilfe („i“ und Erklärungszeilen aus client/hilfe): Erklärung unter dem gewählten Reiter,
 * Infoblase per Klick und Escape, zugängliche Namen von Überschriften/Feldern bleiben unverändert,
 * Ein-/Ausblenden über die Fußzeile.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { starteOberflaeche } = require('./harness');

test('Hilfe: Reiterzeile, Infoblase, Ausblenden', async () => {
  const ui = await starteOberflaeche({ rolle: 'Mitgliederverwalter', breite: 1000 });
  const { page } = ui;
  try {
    await ui.oeffne('finanzen');
    await page.getByRole('tab', { name: 'Sollstellungen' }).click();
    const zeile = page.locator('.hilfe-zeile');
    await zeile.waitFor();
    assert.match(await zeile.textContent(), /Beitragsrechnung des Jahres/);
    // Reiterwechsel tauscht die Erklärung
    await page.getByRole('tab', { name: 'Klärliste' }).click();
    await page.waitForFunction(() => /geklärt/.test(document.querySelector('.hilfe-zeile').textContent));

    // Überschrift behält ihren Namen, das „i“ öffnet die Blase
    const h1 = page.getByRole('heading', { name: 'Finanzen', exact: true });
    await h1.waitFor();
    await h1.locator('.hilfe-i').click();
    const blase = page.locator('.hilfe-blase');
    await blase.waitFor();
    assert.match(await blase.textContent(), /Sollstellungen anlegen/);
    await page.keyboard.press('Escape');
    assert.strictEqual(await blase.count(), 0);

    // Erklärung als Tooltip am Reiter
    assert.match(await page.getByRole('tab', { name: 'SEPA-Lauf' }).getAttribute('title'), /Lastschrift-Datei/);

    // Ausblenden über die Fußzeile
    await page.getByRole('button', { name: 'Erklärungen ausblenden' }).click();
    assert.strictEqual(await zeile.isVisible(), false);
    await page.getByRole('button', { name: 'Erklärungen einblenden' }).click();
    assert.strictEqual(await zeile.isVisible(), true);
    assert.deepStrictEqual(ui.fehler, []);
  } finally { await ui.schliessen(); }
});
