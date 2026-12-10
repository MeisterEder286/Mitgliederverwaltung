/**
 * Oberflächentest zu den UX-Befunden U-02 bis U-18 aus dem Google-Testlauf vom 29.11.2026
 * (docs/testplan/ergebnisse/GOOGLE_2026-11-29.md). Läuft mit npm run test:ui.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { starteOberflaeche } = require('./harness');
const { erzeugeVerein } = require('../daten/generator');
const { ladeProjekt } = require('../hilfe/projekt');

/** Generator-Verein samt Standard-Briefvorlagen. */
function verein() {
  const tabs = erzeugeVerein({ seed: 1, mitglieder: 300 }).tabs;
  const sb = ladeProjekt({}).Startbelegung.Vorlage;
  const kopf = tabs.Vorlage[0];
  sb.zeilen.forEach(z => tabs.Vorlage.push(kopf.map(k => { const i = sb.kopf.indexOf(k); return i < 0 ? (k === 'version' ? 1 : '') : z[i]; })));
  return tabs;
}

test('Desktop: Reiter umbrechen, Navigation bleibt oben, Datenfehler-Kachel filtert, Zähler erst ab 20 Zeilen', async () => {
  const ui = await starteOberflaeche({ rolle: 'Mitgliederverwalter', breite: 1000 });
  const p = ui.page;
  try {
    await ui.oeffne('finanzen');
    await ui.ruhig();
    const leiste = await p.locator('.reiter').first().evaluate(e => ({ ueber: e.scrollWidth - e.clientWidth, zeilen: new Set(Array.from(e.children, b => b.offsetTop)).size }));
    assert.ok(leiste.ueber <= 0, 'kein abgeschnittener Reiter');
    assert.ok(leiste.zeilen > 1, 'zweite Zeile');

    await ui.oeffne('mitglieder');
    await ui.ruhig();
    await p.evaluate(() => window.scrollTo(0, 900));
    assert.strictEqual(await p.locator('#navigation').evaluate(n => Math.round(n.getBoundingClientRect().top)), 0);

    await ui.oeffne('start');
    await ui.ruhig();
    assert.strictEqual(await p.locator('.start-laedt').count(), 0, 'alle Platzhalter ersetzt');
    await p.locator('.aufgabe', { hasText: 'Datenfehler' }).click();
    await ui.ruhig();
    assert.strictEqual(await p.getByLabel('Schwere').inputValue(), 'fehler');
    const stufen = await p.$$eval('#inhalt tbody tr td:first-child', l => l.map(x => x.textContent));
    assert.ok(stufen.every(s => /fehler/.test(s)), JSON.stringify(stufen.slice(0, 3)));

    const zaehler = await p.evaluate(() => [1, 19, 20].map(n =>
      App.tabelle([{ feld: 'a', titel: 'A' }], Array.from({ length: n }, (_, i) => ({ a: i }))).querySelector('.tabelle-info').textContent));
    assert.deepStrictEqual(zaehler, ['', '', '20 von 20 angezeigt']);
    assert.deepStrictEqual(ui.fehler, []);
  } finally { await ui.schliessen(); }
});

test('Mobil: gewählter Reiter wird ins Bild geschoben', async () => {
  const ui = await starteOberflaeche({ rolle: 'Mitgliederverwalter' });
  const p = ui.page;
  try {
    await ui.oeffne('finanzen', { reiter: 'beitragsaenderung' });
    await ui.ruhig();
    const sichtbar = await p.locator('.reiter [aria-selected="true"]').evaluate(b => {
      const l = b.parentNode.getBoundingClientRect(), k = b.getBoundingClientRect();
      return k.left >= l.left - 1 && k.right <= l.right + 1;
    });
    assert.ok(sichtbar);
    assert.deepStrictEqual(ui.fehler, []);
  } finally { await ui.schliessen(); }
});

test('Mitglied-Detail: Führungszeugnis konkret und anklickbar, abgelaufene Zeile markiert, Einwilligungs-Status', async () => {
  const ui = await starteOberflaeche({ rolle: 'Mitgliederverwalter', breite: 1280 });
  const p = ui.page;
  try {
    const id = await p.evaluate(() => App.daten.liste('mitglieder').filter(m => m.fz_ampel === 'rot' &&
      App.daten.liste('qualifikationen').some(q => q.mitglied_id === m.mitglied_id && (q.gueltig_bis || q.wiedervorlage_am) < App.startdaten.heute))
      .map(m => m.mitglied_id)[0] || App.daten.liste('mitglieder').filter(m => m.fz_ampel === 'rot')[0].mitglied_id);
    await ui.oeffne('mitglied', { id });
    await ui.ruhig();
    const ampel = p.locator('.mv-ampel');
    assert.match(await ampel.innerText(), /Führungszeugnis (abgelaufen|fehlt)/);
    const abgelaufen = /abgelaufen/.test(await ampel.innerText());
    await ampel.click();
    await ui.ruhig();
    assert.strictEqual(await p.getByRole('tab', { selected: true }).textContent(), 'Nachweise & Ehrungen');
    if (abgelaufen) assert.ok(await p.locator('tr.abgelaufen', { hasText: '– abgelaufen' }).count() >= 1);
    await p.getByRole('tab', { name: 'Einwilligungen' }).click();
    await ui.ruhig();
    assert.strictEqual(await p.locator('#inhalt th', { hasText: 'widerrufen' }).count(), 0);
    assert.deepStrictEqual(ui.fehler, []);
  } finally { await ui.schliessen(); }
});

test('Finanzen: Rechnungen und Tarifwechsel beginnen ohne Haken, Knopf zeigt die Anzahl', async () => {
  const ui = await starteOberflaeche({ rolle: 'Mitgliederverwalter', breite: 1280 });
  const p = ui.page;
  try {
    await ui.oeffne('finanzen', { reiter: 'rechnungen' });
    await ui.ruhig();
    const knopf = p.getByRole('button', { name: /^Rechnungen erstellen/ });
    assert.strictEqual(await knopf.innerText(), 'Rechnungen erstellen (0)');
    assert.ok(await knopf.isDisabled());
    assert.strictEqual(await p.locator('#inhalt tbody input:checked').count(), 0);
    await p.locator('#inhalt tbody input[type=checkbox]').first().check();
    assert.strictEqual(await knopf.innerText(), 'Rechnungen erstellen (1)');
    const alle = p.getByLabel(/alle auswählen/);
    await alle.check();
    const n = Number(/\((\d+)\)/.exec(await alle.locator('..').innerText())[1]);
    assert.strictEqual(await knopf.innerText(), 'Rechnungen erstellen (' + n + ')');
    await alle.uncheck();
    assert.ok(await knopf.isDisabled());
    assert.deepStrictEqual(ui.fehler, []);
  } finally { await ui.schliessen(); }
});

test('Finanzen: Klärliste steht im Ablauf vor dem SEPA-Lauf', async () => {
  const ui = await starteOberflaeche({ rolle: 'Mitgliederverwalter', breite: 1280 });
  const p = ui.page;
  try {
    await ui.oeffne('finanzen');
    const reiter = await p.locator('#inhalt .reiter button').allTextContents();
    assert.ok(reiter.indexOf('Sollstellungen') < reiter.indexOf('Klärliste'));
    assert.ok(reiter.indexOf('Klärliste') < reiter.indexOf('SEPA-Lauf'));
    assert.deepStrictEqual(ui.fehler, []);
  } finally { await ui.schliessen(); }
});

test('Schreiben: Felder je nach Vorlage, Aktionsleiste über der Empfängerliste, Jahrgang', async () => {
  const ui = await starteOberflaeche({ rolle: 'Mitgliederverwalter', breite: 1280, tabs: verein() });
  const p = ui.page;
  try {
    await ui.oeffne('korrespondenz', { anlass: 'Aufnahmebestätigung' });
    await p.getByLabel(/^Vorlage/).waitFor();
    await ui.ruhig();
    assert.ok(await p.getByLabel('Zahlungsziel').isHidden());
    assert.ok(await p.getByLabel('Wirksam ab').isHidden());
    const rechnung = await p.getByLabel(/^Vorlage/).evaluate(s => Array.from(s.options).filter(o => /\(Rechnung\)/.test(o.text))[0].value);
    await p.getByLabel(/^Vorlage/).selectOption(rechnung);
    assert.ok(await p.getByLabel('Zahlungsziel').isVisible());
    assert.ok(await p.getByLabel('Beitragsjahr').last().isVisible());
    const vorDerListe = () => p.evaluate(() => {
      const leiste = document.querySelector('.ko-aktionen'), tabelle = document.querySelector('.ko-auswahl table');
      return !!(leiste.compareDocumentPosition(tabelle) & Node.DOCUMENT_POSITION_FOLLOWING);
    });
    assert.ok(await vorDerListe());
    assert.strictEqual(await p.locator('.ko-aktionen', { hasText: 'Vorschau' }).count(), 1);
    assert.strictEqual(await p.locator('.ko-auswahl th', { hasText: 'Jg.' }).count(), 1);
    await p.getByRole('tab', { name: 'Serienbrief-Export' }).click();
    await ui.ruhig();
    assert.strictEqual(await p.locator('.ko-aktionen', { hasText: 'CSV für Word herunterladen' }).count(), 1);
    assert.ok(await vorDerListe());
    assert.deepStrictEqual(ui.fehler, []);
  } finally { await ui.schliessen(); }
});

test('Familien: Stichtag in Übersicht und Abweichungen wählbar; Hinweis wenn keine Kombi-Regeln eingestellt', async () => {
  const tabs = verein();
  const iTyp = tabs.Beitragsart[0].indexOf('typ');
  tabs.Beitragsart.slice(1).forEach(z => { z[iTyp] = 'einzel'; });
  const ui = await starteOberflaeche({ rolle: 'Mitgliederverwalter', breite: 1280, tabs });
  const p = ui.page;
  try {
    await ui.oeffne('familien', { reiter: 'abweichungen' });
    await ui.ruhig();
    await p.getByText('Noch keine Regeln eingestellt.').waitFor();
    await p.getByLabel('Jahr (Stichtag der Prüfung)').selectOption('2027');
    await p.getByText(/Alter gerechnet zum 01\.01\.2027/).waitFor();
    await p.getByRole('tab', { name: 'Übersicht' }).click();
    await p.getByText(/Planung der Umstellung zum 01\.01\./).waitFor();
    assert.deepStrictEqual(ui.fehler, []);
  } finally { await ui.schliessen(); }
});
