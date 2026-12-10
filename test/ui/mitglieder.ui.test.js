/**
 * Oberflächentests Mitglieder & Funktionen (Chromium gegen echten Servercode, test/ui/harness.js):
 * Liste/Suche → Detail → Bearbeiten → Speichern; Neues Mitglied; Austritt mit Konto-Guard; Abteilungsleiter
 * (Meine Abteilung, Exaktsuche + Zuordnen, Funktion eintragen) inkl. Negativfällen; mobil 360 px.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { starteOberflaeche } = require('./harness');

async function navigiere(ui, text) {
  // Gruppe der Hauptnavigation, sonst Unterreiter, sonst die Ansicht mit diesem Titel direkt (z. B. aus einem Detail)
  const knopf = ui.page.locator('#navigation button:visible, .unterreiter button', { hasText: text });
  if (await knopf.count()) { await knopf.first().click(); return; }
  const k = await ui.page.evaluate(t => App.sichtbareAnsichten().find(s => App.titelVon(s) === t), text);
  assert.ok(k, 'Ansicht „' + text + '“ für diese Rolle nicht erreichbar');
  await ui.oeffne(k);
}
async function keinUeberlauf(ui) {
  const breite = await ui.page.evaluate(() => document.documentElement.scrollWidth);
  assert.ok(breite <= 360, 'waagrechtes Scrollen: ' + breite);
}
function aktiveZuordnung(ui, mitgliedId) {
  return ui.objekte('Beitragszuordnung').find(z => z.mitglied_id === mitgliedId && !z.gueltig_bis) || null;
}
function verhaeltnisVon(ui, mitgliedId) {
  const z = aktiveZuordnung(ui, mitgliedId);
  return z ? ui.objekte('Beitragsverhaeltnis').find(v => v.verhaeltnis_id === z.verhaeltnis_id) || null : null;
}
function kombiArtIds(ui) {
  return new Set(ui.objekte('Beitragsart').filter(a => a.typ === 'familie' || a.typ === 'ehegatten').map(a => a.beitragsart_id));
}

test('Mitgliederverwalter: suchen, Detail, bearbeiten und speichern', async () => {
  const ui = await starteOberflaeche({ rolle: 'Mitgliederverwalter' });
  try {
    const ziel = ui.objekte('Mitglied').find(m => m.nachname && !m.sterbedatum && m.status === 'aktiv');
    await navigiere(ui, 'Mitglieder');
    await ui.page.fill('.filterleiste input[type=search]', String(ziel.mitgliedsnummer));
    await ui.page.waitForTimeout(250);
    await ui.page.locator('tr.klickbar', { hasText: String(ziel.mitgliedsnummer) }).first().click();
    await ui.page.waitForSelector('.mv-kopf');
    assert.match(await ui.page.textContent('.mv-kopf h1'), new RegExp(ziel.nachname));
    await keinUeberlauf(ui);
    // Reiter durchklicken (lädt historie/finanzen nach)
    for (const r of ['Mitgliedschaft & Abteilungen', 'Beitrag & Zahlungen', 'Nachweise & Ehrungen', 'Einwilligungen', 'Dokumente, Schreiben & Notizen', 'Stammdaten']) {
      await ui.page.getByRole('tab', { name: r, exact: true }).click();
      await ui.page.waitForTimeout(150);
    }
    await ui.page.locator('button', { hasText: 'Bearbeiten' }).first().click();
    await ui.page.getByLabel('Ort', { exact: true }).fill('Mallersdorf');
    await ui.page.locator('.knopfleiste button', { hasText: 'Speichern' }).click();
    await ui.page.waitForSelector('.mv-kopf');
    const neu = ui.objekte('Mitglied').find(m => m.mitglied_id === ziel.mitglied_id);
    assert.strictEqual(neu.ort, 'Mallersdorf');
    assert.strictEqual(neu.version, (ziel.version || 0) + 1);
    // Feldfehler am Feld: ungültige PLZ
    await ui.page.locator('button', { hasText: 'Bearbeiten' }).first().click();
    await ui.page.getByLabel('PLZ', { exact: true }).fill('123');
    await ui.page.locator('.knopfleiste button', { hasText: 'Speichern' }).click();
    await ui.page.waitForSelector('[aria-invalid="true"]');
    assert.deepStrictEqual(ui.fehler, []);
  } finally { await ui.schliessen(); }
});

test('Mitgliederverwalter: neues Mitglied mit Abteilung anlegen', async () => {
  const ui = await starteOberflaeche({ rolle: 'Mitgliederverwalter' });
  try {
    await navigiere(ui, 'Mitglieder');
    await ui.page.locator('button', { hasText: 'Mitglied anlegen' }).click();
    await ui.page.waitForSelector('text=Mitglied anlegen');
    await ui.page.getByLabel('Vorname *').fill('Theresa');
    await ui.page.getByLabel('Nachname *').fill('Zollner');
    await ui.page.getByLabel('Geburtsdatum', { exact: true }).fill('12.03.2012');
    await ui.page.getByLabel('Geburtsdatum', { exact: true }).dispatchEvent('change');
    await ui.page.locator('.mv-mitgliedschaft .mv-abteilungswahl label', { hasText: 'Turnen' }).locator('input').check();
    // minderjährig → gesetzliche Vertretung wird abgefragt (hier: jemand außerhalb des Antrags)
    await ui.page.getByLabel('Wer vertritt?').selectOption('frei');
    await ui.page.locator('.mv-vertretung').getByLabel('Name', { exact: true }).fill('Petra Zollner');
    // Wer zahlt: neues Konto; einzige Person ist minderjährig → Kontoinhaber „jemand anderes“ mit Namen
    assert.strictEqual(await ui.page.getByLabel('Kontoinhaber *').inputValue(), 'frei');
    await ui.page.getByLabel('Name des Kontoinhabers').fill('Petra Zollner');
    await ui.page.getByLabel('IBAN', { exact: true }).fill('DE89 3704 0044 0532 0130 00');
    await ui.page.getByLabel('IBAN', { exact: true }).dispatchEvent('change');
    await ui.page.waitForSelector('text=noch kein Konto damit vorhanden');
    await ui.page.locator('button', { hasText: 'Mitglied anlegen' }).click();
    await ui.page.waitForSelector('.mv-kopf');
    const m = ui.objekte('Mitglied').find(x => x.nachname === 'Zollner');
    assert.ok(m, 'angelegt');
    assert.strictEqual(m.status, 'aktiv');
    assert.match(m.briefanrede || '', /Liebe Theresa/);
    assert.strictEqual(m.vertreter_name, 'Petra Zollner');
    assert.ok(ui.objekte('Abteilungszugehoerigkeit').some(z => z.mitglied_id === m.mitglied_id && z.abteilung_id === 2));
    const z = aktiveZuordnung(ui, m.mitglied_id);
    const v = verhaeltnisVon(ui, m.mitglied_id);
    assert.ok(z && v && v.beitragsart_id, 'Beitragsverhältnis mit Beitragsart nach Alter vorgeschlagen');
    const k = ui.objekte('Beitragskonto').find(x => x.beitragskonto_id === v.beitragskonto_id);
    assert.ok(k, 'Konto angelegt und zugeordnet');
    assert.strictEqual(k.kontoinhaber_name, 'Petra Zollner');
    assert.strictEqual(k.zahlweg, 'Lastschrift');
    assert.match(String(k.mandatsreferenz), /^TSV-\d{4}-/);
    assert.deepStrictEqual(ui.fehler, []);
  } finally { await ui.schliessen(); }
});

test('Mitgliederverwalter: Familie aufnehmen, vorhandene IBAN erkennen und Konto mitnutzen', async () => {
  const ui = await starteOberflaeche({ rolle: 'Mitgliederverwalter' });
  const p = ui.page;
  try {
    await navigiere(ui, 'Mitglieder');
    await p.locator('button', { hasText: 'Mitglied anlegen' }).click();
    await p.waitForSelector('text=Wer zahlt den Beitrag?');
    // Reihenfolge wie im Online-Antrag: zuerst Beitragsart, dann Mitgliedschaft, Personen, Bankverbindung
    const schritte = await p.locator('h2.mv-schritt').allInnerTexts();
    assert.deepStrictEqual(schritte.map(t => t.replace(/^\d+\.\s*/, '').split(' ')[0]), ['Beitragsart', 'Mitgliedschaft', 'Personen', 'Bankverbindung']);
    await p.locator('input[name=mv-beitrag][value=r4]').check();
    await p.locator('.mv-mitgliedschaft .mv-abteilungswahl label', { hasText: 'Turnen' }).locator('input').check();
    await p.getByLabel('Vorname *').fill('Maria');
    await p.getByLabel('Nachname *').fill('Familienprobe');
    await p.getByLabel('Geburtsdatum', { exact: true }).fill('12.03.1984');
    await p.getByLabel('Geburtsdatum', { exact: true }).dispatchEvent('change');
    await p.getByLabel('Ort', { exact: true }).fill('Ergoldsbach');
    // Volljährige: keine gesetzliche Vertretung
    assert.strictEqual(await p.locator('.mv-person').first().locator('.mv-vertretung').isVisible(), false);
    await p.locator('button', { hasText: 'Weitere Person' }).click();
    const kind = p.locator('.mv-person').nth(1);
    assert.strictEqual(await kind.getByLabel('Nachname *').inputValue(), 'Familienprobe', 'Nachname übernommen');
    assert.strictEqual(await kind.getByLabel('Ort', { exact: true }).inputValue(), 'Ergoldsbach', 'Anschrift übernommen');
    await kind.getByLabel('Vorname *').fill('Lena');
    await kind.getByLabel('Geburtsdatum', { exact: true }).fill('01.05.2016');
    await kind.getByLabel('Geburtsdatum', { exact: true }).dispatchEvent('change');
    await kind.locator('.mv-vertretung').waitFor();
    assert.strictEqual(await kind.getByLabel('Wer vertritt?').inputValue(), 'p0', 'Mutter aus dem Antrag vorgeschlagen');
    // IBAN eines vorhandenen Kontos → Hinweis, Konto verwenden
    const konto = ui.objekte('Beitragskonto').find(k => k.iban && (k.aktiv === true || k.aktiv === 'ja'));
    await p.getByLabel('IBAN', { exact: true }).fill(konto.iban);
    await p.getByLabel('IBAN', { exact: true }).dispatchEvent('change');
    await p.waitForSelector('.mv-ibantreffer');
    await p.locator('.mv-ibantreffer button', { hasText: 'Dieses Konto verwenden' }).click();
    assert.strictEqual(await p.locator('#mv-kontowahl').inputValue(), String(konto.beitragskonto_id));
    await keinUeberlauf(ui);
    // Gehört das Konto schon zu einem Kombi-Beitragsverhältnis, wird die Aufnahme dort per Knopf angeboten (nie still umgeschaltet)
    const aufnehmen = p.locator('.mv-zahlung button', { hasText: 'In dieses Beitragsverhältnis aufnehmen' });
    const bestehend = (await aufnehmen.count()) > 0;
    assert.strictEqual(await p.locator('input[name=mv-beitrag]:checked').inputValue(), 'r4', 'Schritt 1 bleibt, wie gewählt');
    if (bestehend) {
      await aufnehmen.click();
      assert.strictEqual(await p.locator('input[name=mv-beitrag]:checked').inputValue(), 'bestehend');
    } else {
      assert.strictEqual(await p.getByLabel('Bezeichnung (optional)').inputValue(), 'Familie Familienprobe');
      assert.strictEqual(await p.getByLabel(/^Sonderbetrag/).inputValue(), '');
      assert.match(await p.locator('.mv-regelpruefung').innerText(), /passt zur Regel: \d Erwachsene?r?, 1 Kind/);
    }
    await p.locator('button', { hasText: '2 Mitglieder anlegen' }).click();
    await p.waitForSelector('.mv-kopf');
    const neu = ui.objekte('Mitglied').filter(x => x.nachname === 'Familienprobe');
    assert.strictEqual(neu.length, 2);
    const maria = neu.find(x => x.vorname === 'Maria'), lena = neu.find(x => x.vorname === 'Lena');
    const zMaria = aktiveZuordnung(ui, maria.mitglied_id), zLena = aktiveZuordnung(ui, lena.mitglied_id);
    assert.ok(zMaria && zLena && zLena.verhaeltnis_id === zMaria.verhaeltnis_id, 'Familie im gemeinsamen Beitragsverhältnis');
    const vFam = ui.objekte('Beitragsverhaeltnis').find(v => v.verhaeltnis_id === zLena.verhaeltnis_id);
    assert.strictEqual(vFam.beitragskonto_id, konto.beitragskonto_id);
    assert.strictEqual(lena.vertreter_mitglied_id, maria.mitglied_id);
    assert.ok(!maria.vertreter_mitglied_id && !maria.vertreter_name);
    if (!bestehend) assert.strictEqual(vFam.beitragsart_id, 4);
    // Abteilungen aus Schritt „Mitgliedschaft“ gelten für alle Personen des Antrags
    for (const x of [maria, lena]) assert.ok(ui.objekte('Abteilungszugehoerigkeit').some(z => z.mitglied_id === x.mitglied_id && z.abteilung_id === 2));
    assert.deepStrictEqual(ui.fehler, []);
  } finally { await ui.schliessen(); }
});

test('Detail: Familienleiste zeigt die weiteren Personen des Beitragsverhältnisses – Sprung hin und zurück', async () => {
  const ui = await starteOberflaeche({ rolle: 'Mitgliederverwalter' });
  const p = ui.page;
  try {
    const kombi = kombiArtIds(ui);
    const vMap = new Map(ui.objekte('Beitragsverhaeltnis').filter(v => !v.gueltig_bis && kombi.has(v.beitragsart_id)).map(v => [v.verhaeltnis_id, v]));
    const mMap = new Map(ui.objekte('Mitglied').filter(m => !m.sterbedatum).map(m => [m.mitglied_id, m]));
    const je = {};
    ui.objekte('Beitragszuordnung').filter(z => !z.gueltig_bis && vMap.has(z.verhaeltnis_id) && mMap.has(z.mitglied_id))
      .forEach(z => (je[z.verhaeltnis_id] = je[z.verhaeltnis_id] || []).push(mMap.get(z.mitglied_id)));
    const eintrag = Object.entries(je).find(([, l]) => l.length >= 2);
    assert.ok(eintrag, 'Testdaten ohne Familie');
    const [vid, fam] = eintrag;
    const [a, b] = fam;
    const verh = vMap.get(Number(vid));
    await p.evaluate(id => App.zeige('mitglied', { id, reiter: 'nachweise' }), a.mitglied_id);
    const leiste = p.locator('.mv-familie');
    await leiste.waitFor();
    if (verh && verh.bezeichnung) await leiste.getByText(verh.bezeichnung).waitFor();
    const nameB = await p.evaluate(id => App.name(App.daten.hole('mitglieder', id)), b.mitglied_id);
    const nameA = await p.evaluate(id => App.name(App.daten.hole('mitglieder', id)), a.mitglied_id);
    await leiste.getByRole('button', { name: nameB, exact: true }).click();
    await p.waitForFunction(id => App.aktuell().param && App.aktuell().param.id === id, b.mitglied_id);
    assert.match(await p.textContent('.mv-kopf h1'), new RegExp(b.nachname));
    // Rückweg: über die Leiste von B ist A verlinkt, und „Zurück“ nennt A
    assert.strictEqual(await p.locator('.mv-familie').getByRole('button', { name: nameA, exact: true }).count(), 1);
    await p.getByRole('button', { name: '← Zurück zu ' + nameA, exact: true }).click();
    await p.waitForFunction(id => App.aktuell().param && App.aktuell().param.id === id, a.mitglied_id);
    await keinUeberlauf(ui);
    assert.deepStrictEqual(ui.fehler, []);
  } finally { await ui.schliessen(); }
});

test('Bearbeiten: „Wer zahlt?“ statt Auswahlliste – neues Konto per IBAN; Familienmitglied braucht „gesamtes Beitragsverhältnis“', async () => {
  const ui = await starteOberflaeche({ rolle: 'Mitgliederverwalter' });
  const p = ui.page;
  try {
    const ms = ui.objekte('Mitglied'), zr = ui.objekte('Mitgliedschaftszeitraum');
    const aktiv = m => !m.sterbedatum && zr.some(z => z.mitglied_id === m.mitglied_id && !z.austrittsdatum && !z.austritt_wirksam);
    const kombi = kombiArtIds(ui);
    const vMap = new Map(ui.objekte('Beitragsverhaeltnis').filter(v => !v.gueltig_bis).map(v => [v.verhaeltnis_id, v]));
    const einzel = ms.find(m => {
      if (!aktiv(m) || !m.geburtsdatum) return false;
      const z = aktiveZuordnung(ui, m.mitglied_id);
      const v = z && vMap.get(z.verhaeltnis_id);
      return v && v.beitragskonto_id && !kombi.has(v.beitragsart_id);
    });
    const einzelV = verhaeltnisVon(ui, einzel.mitglied_id);
    await p.evaluate(id => App.zeige('mitglied', { id }), einzel.mitglied_id);
    await p.locator('button', { hasText: 'Bearbeiten' }).first().click();
    await p.waitForSelector('text=Wer zahlt den Beitrag?');
    assert.strictEqual(await p.getByLabel('Beitragskonto', { exact: true }).count(), 0, 'keine Auswahlliste Beitragskonto mehr');
    await p.locator('.mv-zahlung label', { hasText: 'Neues Konto anlegen' }).locator('input').check();
    await p.locator('.mv-zahlung').getByLabel('IBAN', { exact: true }).fill('DE02 1203 0000 0000 2020 51');
    await p.locator('.mv-zahlung').getByLabel('IBAN', { exact: true }).dispatchEvent('change');
    await p.waitForSelector('text=noch kein Konto damit vorhanden');
    await keinUeberlauf(ui);
    await p.locator('.knopfleiste button', { hasText: 'Speichern' }).click();
    await p.waitForSelector('.mv-kopf');
    const neuV = verhaeltnisVon(ui, einzel.mitglied_id);
    assert.ok(neuV && neuV.beitragskonto_id);
    assert.notStrictEqual(neuV.beitragskonto_id, einzelV.beitragskonto_id);
    const k = ui.objekte('Beitragskonto').find(x => x.beitragskonto_id === neuV.beitragskonto_id);
    assert.strictEqual(k.kontoinhaber_mitglied_id, einzel.mitglied_id);

    // Familienmitglied: anderes Konto → „Gesamtes Beitragsverhältnis wechselt mit“ wird angeboten
    const mMap = new Map(ms.filter(aktiv).map(m => [m.mitglied_id, m]));
    const je = {};
    ui.objekte('Beitragszuordnung').filter(z => !z.gueltig_bis && mMap.has(z.mitglied_id) && vMap.has(z.verhaeltnis_id) && kombi.has(vMap.get(z.verhaeltnis_id).beitragsart_id))
      .forEach(z => (je[z.verhaeltnis_id] = je[z.verhaeltnis_id] || []).push(mMap.get(z.mitglied_id)));
    const [famVid, famListe] = Object.entries(je).find(([, l]) => l.length >= 2);
    const fam = famListe[0];
    const famV = vMap.get(Number(famVid));
    await p.evaluate(id => App.zeige('mitglied', { id }), fam.mitglied_id);
    await p.locator('button', { hasText: 'Bearbeiten' }).first().click();
    await p.waitForSelector('text=Wer zahlt den Beitrag?');
    await p.locator('.mv-zahlung label', { hasText: 'Zahlt über eine andere Person' }).locator('input').check();
    await p.locator('#mv-bz-kontowahl').selectOption({ index: 1 });
    await p.locator('#mv-bz-kontowahl').dispatchEvent('change');
    if (await p.locator('#mv-bz-kontowahl').inputValue() !== String(famV.beitragskonto_id)) {
      await p.waitForSelector('text=Gesamtes Beitragsverhältnis wechselt mit');
      assert.strictEqual(await p.locator('input[name=mv-bz-gemart]:checked').inputValue() !== 'unveraendert', true, 'ohne Familie: Beitragsverhältnis verlassen');
    }
    assert.deepStrictEqual(ui.fehler, []);
  } finally { await ui.schliessen(); }
});

test('Mitgliederverwalter: Austritt eines Kontoinhabers verlangt eine Entscheidung', async () => {
  const ui = await starteOberflaeche({ rolle: 'Mitgliederverwalter' });
  try {
    // Kontoinhaber mit weiteren aktiven Zahlern über die Server-Funktion finden
    const kandidat = await ui.page.evaluate(async () => {
      const ms = App.daten.liste('mitglieder').filter(m => m.status_abgeleitet === 'aktiv' && !m.gekuendigt_zum);
      for (const m of ms) {
        const r = await App.rufe('apiMitgliedAustrittVorbereiten', m.mitglied_id, '2026-12-31', App.still);
        if (r.waisen && r.waisen.betroffen) return m.mitglied_id;
      }
      return null;
    });
    assert.ok(kandidat);
    await ui.page.evaluate(id => App.zeige('mitglied', { id }), kandidat);
    await ui.page.locator('details.aktionsmenue summary').click();
    await ui.page.locator('button', { hasText: 'Austritt erfassen' }).click();
    await ui.page.waitForSelector('dialog .mv-optionen input[type=radio]');
    await ui.page.locator('dialog button', { hasText: 'Austritt speichern' }).click();
    await ui.page.waitForSelector('dialog .feldfehler:has-text("Möglichkeit")');
    await ui.page.locator('dialog .mv-optionen label', { hasText: 'Zahlweg offen' }).locator('input').check();
    await ui.page.locator('dialog button', { hasText: 'Austritt speichern' }).click();
    await ui.page.waitForSelector('dialog', { state: 'detached' });
    const z = ui.objekte('Mitgliedschaftszeitraum').filter(x => x.mitglied_id === kandidat);
    assert.ok(z.some(x => x.austritt_wirksam), 'Austritt gespeichert');
    assert.ok(ui.objekte('Notiz').some(n => /Zahlweg offen/.test(n.text || '') && n.sichtbar_fuer === 'Finanzen'));
    assert.deepStrictEqual(ui.fehler, []);
  } finally { await ui.schliessen(); }
});

test('Abteilungsleiter: Meine Abteilung, Exaktsuche + Zuordnen, Funktion eintragen, Negativfälle', async () => {
  const ui = await starteOberflaeche({ rolle: 'Abteilungsleiter' });   // erster AL = Fußball
  try {
    await ui.page.waitForSelector('#navigation button:has-text("Meine Abteilung")');
    await navigiere(ui, 'Meine Abteilung');
    assert.strictEqual(await ui.page.locator('button', { hasText: 'Mitglied anlegen' }).count(), 0, 'kein Anlegen für AL');
    await keinUeberlauf(ui);
    // Person ohne Fußball-Bezug suchen und zuordnen
    const sichtbar = await ui.page.evaluate(() => App.daten.liste('mitglieder').map(m => m.mitglied_id));
    const zr = ui.objekte('Mitgliedschaftszeitraum');
    const fremd = ui.objekte('Mitglied').find(m => !sichtbar.includes(m.mitglied_id) && !m.sterbedatum && m.nur_funktionstraeger !== 'ja' &&
      zr.some(z => z.mitglied_id === m.mitglied_id && !z.austrittsdatum && !z.austritt_wirksam));
    await ui.page.getByLabel('Nachname *', { exact: true }).fill(String(fremd.nachname));
    await ui.page.getByLabel('Mitgliedsnummer', { exact: true }).fill(String(fremd.mitgliedsnummer));
    await ui.page.locator('button', { hasText: 'Suchen' }).click();
    await ui.page.waitForSelector('button:has-text("Zuordnen")');
    await ui.page.locator('button', { hasText: 'Zuordnen' }).click();
    await ui.page.waitForSelector('.mv-kopf');
    assert.ok(ui.objekte('Abteilungszugehoerigkeit').some(z => z.mitglied_id === fremd.mitglied_id && z.abteilung_id === 1));
    // Kein Austritt-Knopf, Server weist Austritt und Anlegen ab
    assert.strictEqual(await ui.page.locator('button', { hasText: 'Austritt erfassen' }).count(), 0);
    const arten = await ui.page.evaluate(async (id) => {
      const a = await App.rufe('apiMitgliedAustritt', id, { austritt_wirksam: '2026-12-31' }, App.still).catch(e => e.art);
      const b = await App.rufe('apiMitgliedAnlegen', { mitglied: { vorname: 'X', nachname: 'Y' }, eintrittsdatum: '2026-10-01' }, App.still).catch(e => e.art);
      return [a, b];
    }, fremd.mitglied_id);
    assert.deepStrictEqual(arten, ['zugriff', 'zugriff']);
    // Funktion eintragen über die Funktionen-Ansicht
    await navigiere(ui, 'Funktionen');
    await ui.page.locator('button', { hasText: 'Funktion anlegen' }).first().click();
    await ui.page.waitForSelector('dialog');
    await ui.page.locator('dialog').getByLabel('Person *').selectOption(String(fremd.mitglied_id));
    const trainer = ui.objekte('Funktionsart').find(a => a.ebene === 'Abteilung' && a.aktiv !== 'nein');
    await ui.page.locator('dialog').getByLabel('Funktion *').selectOption(String(trainer.funktionsart_id));
    await ui.page.locator('dialog').getByLabel('Zusatz (Mannschaft/Gruppe)').fill('F-Jugend');
    await ui.page.locator('dialog button', { hasText: 'Eintragen' }).click();
    await ui.page.waitForSelector('dialog', { state: 'detached' });
    assert.ok(ui.objekte('Funktion').some(f => f.mitglied_id === fremd.mitglied_id && f.zusatz === 'F-Jugend' && f.abteilung_id === 1));
    // Beenden mit dem vorgeschlagenen Datum (heute): Zeile verschwindet aus „Laufende Funktionen“
    const beendetText = () => ui.page.locator('h2', { hasText: 'Beendete Funktionen' }).textContent();
    const vorher = await beendetText();
    const zeile = ui.page.locator('tr', { hasText: 'F-Jugend' });
    await zeile.locator('button', { hasText: 'beenden' }).click();
    await ui.page.waitForSelector('dialog');
    await ui.page.locator('dialog button', { hasText: 'Beenden' }).click();
    await ui.page.waitForSelector('dialog', { state: 'detached' });
    assert.ok(ui.objekte('Funktion').some(f => f.zusatz === 'F-Jugend' && f.bis));
    await ui.page.waitForFunction(() => ![...document.querySelectorAll('tr')].some(tr => tr.textContent.includes('F-Jugend')));
    const n = t => Number(/\((\d+)\)/.exec(t)[1]);
    assert.strictEqual(n(await beendetText()), n(vorher) + 1);
    assert.deepStrictEqual(ui.fehler, []);
  } finally { await ui.schliessen(); }
});

test('Mitglied-Detail: sechs zusammengefasste Reiter, Abschnitte, alte Reiter-Schlüssel', async () => {
  const ui = await starteOberflaeche({ rolle: 'Mitgliederverwalter', breite: 1000 });
  try {
    const p = ui.page;
    const m = ui.objekte('Mitglied').find(x => x.status === 'aktiv' && (verhaeltnisVon(ui, x.mitglied_id) || {}).beitragskonto_id);
    await p.evaluate(id => App.zeige('mitglied', { id }), m.mitglied_id);
    await p.waitForSelector('.mv-kopf');
    const reiter = await p.$$eval('[role=tab]', b => b.map(x => x.textContent));
    assert.deepStrictEqual(reiter, ['Stammdaten', 'Mitgliedschaft & Abteilungen', 'Beitrag & Zahlungen', 'Nachweise & Ehrungen', 'Einwilligungen', 'Dokumente, Schreiben & Notizen']);
    await p.getByRole('tab', { name: 'Mitgliedschaft & Abteilungen' }).click();
    assert.strictEqual(await p.getByRole('tab', { name: 'Mitgliedschaft & Abteilungen' }).getAttribute('aria-selected'), 'true');
    const abschnitte = await p.$$eval('[role=tabpanel] .mv-teil > h2', h => h.map(x => x.textContent));
    assert.deepStrictEqual(abschnitte, ['Mitgliedschaft', 'Abteilungen', 'Funktionen']);
    await p.waitForFunction(() => !document.querySelector('[role=tabpanel] .laedt'));
    // alter Schlüssel 'zahlungen' → „Beitrag & Zahlungen“, Abschnitt vorhanden
    await p.evaluate(id => App.zeige('mitglied', { id, reiter: 'zahlungen' }), m.mitglied_id);
    await p.waitForSelector('#mitglied-teil-zahlungen');
    assert.strictEqual(await p.getByRole('tab', { name: 'Beitrag & Zahlungen' }).getAttribute('aria-selected'), 'true');
    assert.deepStrictEqual(await p.$$eval('[role=tabpanel] .mv-teil > h2', h => h.map(x => x.textContent)), ['Beitrag', 'Zahlungen']);
    assert.deepStrictEqual(ui.fehler, []);
  } finally { await ui.schliessen(); }
});

test('Mitglied-Detail als Abteilungsleiter: weniger Reiter, alle ohne Fehler', async () => {
  const ui = await starteOberflaeche({ rolle: 'Abteilungsleiter', breite: 1000 });
  try {
    const p = ui.page;
    await p.waitForSelector('#navigation button');
    const id = await p.evaluate(() => App.daten.liste('mitglieder')[0].mitglied_id);
    await p.evaluate(x => App.zeige('mitglied', { id: x, reiter: 'zahlungen' }), id);
    await p.waitForSelector('.mv-kopf');
    const reiter = await p.$$eval('[role=tab]', b => b.map(x => x.textContent));
    assert.ok(reiter.length < 6 && reiter.includes('Stammdaten') && reiter.includes('Mitgliedschaft & Abteilungen'), reiter.join(', '));
    assert.ok(!reiter.includes('Beitrag & Zahlungen'));
    assert.strictEqual(await p.locator('[role=tab][aria-selected=true]').textContent(), 'Stammdaten', 'unsichtbarer Teil → erster Reiter');
    for (const r of reiter) {
      await p.getByRole('tab', { name: r, exact: true }).click();
      await p.waitForFunction(() => !document.querySelector('[role=tabpanel] .laedt'));
    }
    assert.strictEqual(await p.locator('text=Konnte nicht angezeigt werden.').count(), 0);
    assert.deepStrictEqual(ui.fehler, []);
  } finally { await ui.schliessen(); }
});

test('Kassier: Liste lesen ja, Bearbeiten nein (Knopf fehlt, Server weist ab)', async () => {
  const ui = await starteOberflaeche({ rolle: 'Kassier' });
  try {
    await navigiere(ui, 'Mitglieder');
    await ui.page.locator('tr.klickbar').first().click();
    await ui.page.waitForSelector('.mv-kopf');
    assert.strictEqual(await ui.page.locator('.knopfleiste button', { hasText: 'Bearbeiten' }).count(), 0);
    const art = await ui.page.evaluate(async () => {
      const m = App.daten.liste('mitglieder')[0];
      return App.rufe('apiMitgliedSpeichern', m.mitglied_id, m.version, { ort: 'X' }, App.still).then(() => 'ok', e => e.art);
    });
    assert.strictEqual(art, 'zugriff');
    assert.deepStrictEqual(ui.fehler, []);
  } finally { await ui.schliessen(); }
});

test('Alter Reiter-Schlüssel „notizen“: springt zum Abschnitt, auch wenn Abschnitte darüber nachladen', async () => {
  const ui = await starteOberflaeche({ breite: 1000, verzoegerungMs: 300 });
  try {
    const p = ui.page;
    const id = await p.evaluate(() => App.daten.liste('mitglieder').filter(function (m) { return m.status_abgeleitet === 'aktiv'; })[0].mitglied_id);
    await p.evaluate(i => App.zeige('mitglied', { id: i, reiter: 'notizen' }), id);
    await p.waitForTimeout(1800);   // Dokumente darüber laden verzögert nach
    assert.strictEqual(await p.getByRole('tab', { selected: true }).textContent(), 'Dokumente, Schreiben & Notizen');
    const [oben, y, max] = await p.evaluate(() => [document.getElementById('mitglied-teil-notizen').getBoundingClientRect().top, scrollY, document.documentElement.scrollHeight - innerHeight]);
    // ganz oben – oder so weit unten wie möglich, wenn die Seite dafür zu kurz ist
    assert.ok(Math.abs(oben) < 40 || (max > 0 && y >= max - 2), 'Abschnitt Notizen nicht angesprungen: top ' + oben + ', scrollY ' + y + '/' + max);
    assert.deepStrictEqual(ui.fehler, []);
  } finally { await ui.schliessen(); }
});

test('Mitgliederliste: Filter zurücksetzen, Status als Marke mit Symbol', async () => {
  const ui = await starteOberflaeche({ rolle: 'Mitgliederverwalter' });
  try {
    const p = ui.page;
    await navigiere(ui, 'Mitglieder');
    const reset = p.getByRole('button', { name: 'Filter zurücksetzen' });
    assert.strictEqual(await reset.isVisible(), false, 'im Grundzustand kein Zurücksetzen');
    // Status „aktiv“: „davon aktiv“ wäre gleich „angezeigt“ und entfällt
    assert.strictEqual(await p.getByText('davon aktiv').count(), 0);
    await p.locator('.marke.status-aktiv', { hasText: '● aktiv' }).first().waitFor();
    if (!(await p.locator('details.mv-filter').evaluate(d => d.open))) await p.locator('details.mv-filter summary').click();
    await p.selectOption('select[aria-label="Status"]', '');
    await p.fill('.filterleiste input[type=search]', 'zzz-gibt-es-nicht');
    await p.getByText('Keine Mitglieder für diese Auswahl.').waitFor();
    await reset.click();
    assert.strictEqual(await p.inputValue('.filterleiste input[type=search]'), '');
    assert.strictEqual(await p.inputValue('select[aria-label="Status"]'), 'aktiv');
    assert.strictEqual(await reset.isVisible(), false);
    assert.strictEqual(await p.getByText('Keine Mitglieder für diese Auswahl.').count(), 0);
    assert.deepStrictEqual(ui.fehler, []);
  } finally { await ui.schliessen(); }
});
test('Mitgliederliste: Mehrfachauswahl → CSV der Auswahl (protokolliert) und Schreiben an die Auswahl', async () => {
  const ui = await starteOberflaeche({ rolle: 'Mitgliederverwalter' });
  try {
    const p = ui.page;
    await navigiere(ui, 'Mitglieder');
    const boxen = p.locator('table tbody input.auswahlfeld');
    await boxen.first().waitFor();
    const ids = await p.locator('table tbody tr[data-auswahl]').evaluateAll(trs => trs.slice(0, 3).map(t => Number(t.dataset.auswahl)));
    await boxen.nth(0).click();
    await boxen.nth(2).click({ modifiers: ['Shift'] });
    const leiste = p.locator('.auswahlleiste');
    await leiste.getByText('3 ausgewählt').waitFor();
    assert.ok(await p.locator('.mv-kopf').count() === 0, 'Klick ins Kästchen öffnet kein Mitglied');
    await leiste.getByRole('button', { name: 'CSV', exact: true }).click();
    await p.waitForTimeout(400);
    assert.ok(ui.downloads.some(d => /Mitglieder_Auswahl/.test(d.name)));
    assert.ok(ui.aufrufe.includes('apiMitgliederExport'), 'Export protokolliert');
    await leiste.getByRole('button', { name: 'Schreiben erstellen' }).click();
    await p.waitForFunction(() => App.aktuell() && App.aktuell().schluessel === 'korrespondenz');
    const gewaehlt = await p.evaluate(() => (App.aktuell().param || {}).mitglied_ids);
    assert.deepStrictEqual(gewaehlt.slice().sort(), ids.slice().sort());
    assert.deepStrictEqual(ui.fehler, []);
  } finally { await ui.schliessen(); }
});

test('Mitgliederliste mobil (360 px): Kästchen in der Karte anklickbar, „Alle auswählen“ statt Tabellenkopf', async () => {
  const ui = await starteOberflaeche({ rolle: 'Mitgliederverwalter', breite: 360 });
  try {
    const p = ui.page;
    await navigiere(ui, 'Mitglieder');
    const box = p.locator('table.karten tbody input.auswahlfeld').first();
    await box.click();   // schlägt fehl, wenn eine andere Zelle das Kästchen überdeckt
    await p.locator('.auswahlleiste', { hasText: '1 ausgewählt' }).waitFor();
    assert.strictEqual(await p.locator('.mv-kopf').count(), 0);
    assert.ok(await p.locator('.auswahl-alle-schmal').isVisible());
    await keinUeberlauf(ui);
    assert.deepStrictEqual(ui.fehler, []);
  } finally { await ui.schliessen(); }
});

test('Neues Mitglied (Kind): Familienbeitrag gewählt, zahlt über die Mutter – Familie zusammen mit ihr, Einzel-Beitragsart entfällt', async () => {
  const ui = await starteOberflaeche({ rolle: 'Mitgliederverwalter' });
  const p = ui.page;
  try {
    const ms = ui.objekte('Mitglied'), zr = ui.objekte('Mitgliedschaftszeitraum');
    const aktiv = m => !m.sterbedatum && zr.some(z => z.mitglied_id === m.mitglied_id && !z.austrittsdatum && !z.austritt_wirksam);
    const kombi = kombiArtIds(ui);
    const verhaeltnisse = ui.objekte('Beitragsverhaeltnis').filter(v => !v.gueltig_bis);
    const kontenMitKombi = new Set(verhaeltnisse.filter(v => kombi.has(v.beitragsart_id) && v.beitragskonto_id).map(v => v.beitragskonto_id));
    const mutter = ms.find(m => {
      if (!aktiv(m) || !m.nachname) return false;
      const v = verhaeltnisVon(ui, m.mitglied_id);
      return v && v.beitragskonto_id && !kombi.has(v.beitragsart_id) && !kontenMitKombi.has(v.beitragskonto_id);
    });
    const mutterV = verhaeltnisVon(ui, mutter.mitglied_id);
    await p.evaluate(() => App.zeige('mitglied_neu'));
    await p.waitForSelector('text=Wer zahlt den Beitrag?');
    const familie = ui.objekte('Beitragsart').find(a => a.typ === 'familie' && a.aktiv !== false);
    await p.locator('input[name=mv-beitrag][value=r' + familie.beitragsart_id + ']').check();
    await p.getByLabel('Vorname *').fill('Paul');
    await p.getByLabel('Nachname *').fill(mutter.nachname);
    await p.getByLabel('Geburtsdatum', { exact: true }).fill('01.02.2017');
    await p.getByLabel('Geburtsdatum', { exact: true }).dispatchEvent('change');
    await p.locator('.mv-zahlung label', { hasText: 'Zahlt über eine andere Person' }).locator('input').check();
    await p.locator('#mv-kontowahl').selectOption(String(mutterV.beitragskonto_id));
    await p.locator('#mv-kontowahl').dispatchEvent('change');
    await p.waitForSelector('text=Zusammen mit:');
    assert.strictEqual(await p.locator('input[name=mv-beitrag]:checked').inputValue(), 'r' + familie.beitragsart_id);
    assert.strictEqual(await p.getByLabel('Einzel-Beitragsart', { exact: true }).isVisible(), false, 'Einzel-Beitragsart entfällt');
    await p.locator('button', { hasText: 'Mitglied anlegen' }).click();
    await p.waitForSelector('.mv-kopf');
    const paul = ui.objekte('Mitglied').find(x => x.vorname === 'Paul' && x.nachname === mutter.nachname);
    const zPaul = aktiveZuordnung(ui, paul.mitglied_id);
    const zMutter = aktiveZuordnung(ui, mutter.mitglied_id);
    assert.ok(zPaul && zMutter && zPaul.verhaeltnis_id === zMutter.verhaeltnis_id, 'Familie mit der Mutter gebildet');
    const vFam = ui.objekte('Beitragsverhaeltnis').find(v => v.verhaeltnis_id === zPaul.verhaeltnis_id);
    const artFam = ui.objekte('Beitragsart').find(a => a.beitragsart_id === vFam.beitragsart_id);
    assert.strictEqual(artFam.typ, 'familie');
    assert.strictEqual(zPaul.rolle, 'kind');
    assert.deepStrictEqual(ui.fehler, []);
  } finally { await ui.schliessen(); }
});

test('Neues Mitglied: Einzeltarif in Schritt 1 gilt für alle Personen – kein Feld je Person, Hinweis und Alterswarnung', async () => {
  const ui = await starteOberflaeche({ rolle: 'Mitgliederverwalter' });
  const p = ui.page;
  try {
    const kombi = kombiArtIds(ui);
    const erw = ui.objekte('Beitragsart').find(a => a.aktiv !== false && !kombi.has(a.beitragsart_id) && Number(a.alter_von) === 18);
    assert.ok(erw, 'Einzeltarif ab 18 in den Testdaten');
    await p.evaluate(() => App.zeige('mitglied_neu'));
    await p.waitForSelector('text=Wer zahlt den Beitrag?');
    await p.locator('input[name=mv-beitrag][value=e' + erw.beitragsart_id + ']').check();
    await p.locator('.mv-mitgliedschaft .mv-abteilungswahl label', { hasText: 'Turnen' }).locator('input').check();
    await p.getByLabel('Vorname *').fill('Anton');
    await p.getByLabel('Nachname *').fill('Einzeltarifprobe');
    await p.getByLabel('Geburtsdatum', { exact: true }).fill('01.01.1980');
    await p.getByLabel('Geburtsdatum', { exact: true }).dispatchEvent('change');
    const hinweis = p.locator('.mv-einzelhinweis');
    assert.strictEqual(await hinweis.isVisible(), false, 'eine passende Person: kein Hinweis');
    await p.locator('button', { hasText: 'Weitere Person' }).click();
    const zweite = p.locator('.mv-person').nth(1);
    await zweite.getByLabel('Vorname *').fill('Berta');
    const geb2 = zweite.getByLabel('Geburtsdatum', { exact: true });
    await geb2.fill('01.05.2016');
    await geb2.dispatchEvent('change');
    // kein doppeltes Feld je Person
    assert.strictEqual(await p.getByLabel('Einzel-Beitragsart', { exact: true }).first().isVisible(), false);
    await hinweis.waitFor();
    const text = await hinweis.innerText();
    assert.match(text, /gilt für alle 2 Personen/);
    assert.match(text, /Passt nicht zum Alter: .*Berta/);
    assert.ok(await hinweis.evaluate(e => e.classList.contains('mv-warnung')), 'Warnung bei unpassendem Alter');
    await geb2.fill('01.05.1982');
    await geb2.dispatchEvent('change');
    assert.doesNotMatch(await hinweis.innerText(), /Passt nicht/);
    await p.locator('.mv-zahlung label', { hasText: 'Noch offen' }).locator('input').check();
    await p.locator('button', { hasText: '2 Mitglieder anlegen' }).click();
    await p.waitForSelector('.mv-kopf');
    const neu = ui.objekte('Mitglied').filter(x => x.nachname === 'Einzeltarifprobe');
    assert.strictEqual(neu.length, 2);
    neu.forEach(m => {
      const v = verhaeltnisVon(ui, m.mitglied_id);
      assert.ok(v, 'Beitragsverhältnis für ' + m.vorname);
      assert.strictEqual(v.beitragsart_id, erw.beitragsart_id, 'Tarif aus Schritt 1 für ' + m.vorname);
    });
    assert.deepStrictEqual(ui.fehler, []);
  } finally { await ui.schliessen(); }
});
test('E-Mail-Verteiler: alle aktiven / Abteilung als Adressliste (BCC), Minderjährige über die Vertretung, protokolliert', async () => {
  const ui = await starteOberflaeche({ rolle: 'Mitgliederverwalter' });
  try {
    await navigiere(ui, 'Mitglieder');
    await ui.page.locator('button', { hasText: 'Alle aktiven Mitglieder' }).click();
    await ui.page.waitForSelector('dialog textarea');
    const text = (await ui.page.$$eval('dialog textarea', t => t.map(x => x.value))).join('; ');
    const adressen = text.split(/;\s*/).filter(Boolean);
    assert.ok(adressen.length > 0, 'Adressen vorhanden');
    assert.ok(adressen.length <= 50 || (await ui.page.locator('dialog textarea').count()) > 1, 'Blöcke zu 50');
    assert.strictEqual(new Set(adressen.map(a => a.toLowerCase())).size, adressen.length, 'keine doppelten Adressen');
    // Erwartung aus dem Snapshot: Erwachsene mit eigener Adresse, Minderjährige nur über die Vertretung
    const erwartet = await ui.page.evaluate(() => {
      const ok = a => /^[^@\s,;<>()\[\]\\"]+@[^@\s,;<>()\[\]\\"]+\.[A-Za-z]{2,}$/.test(String(a || '').trim());
      const ms = App.daten.liste('mitglieder').filter(m => m.status_abgeleitet === 'aktiv');
      const minder = ms.filter(m => m.alter < 18 && ok(m.email) && !ok(m.vertreter_kontakt) && m.email !== (App.daten.hole('mitglieder', m.vertreter_mitglied_id) || {}).email);
      return { minderEigene: minder.map(m => m.email.trim().toLowerCase()) };
    });
    const klein = new Set(adressen.map(a => a.toLowerCase()));
    // eigene Adresse eines Minderjährigen taucht nur auf, wenn sie zugleich die eines anderen (erwachsenen) Empfängers ist
    const erwachsene = await ui.page.evaluate(() => App.daten.liste('mitglieder').filter(m => !(m.alter < 18)).map(m => String(m.email || '').trim().toLowerCase()));
    erwartet.minderEigene.filter(a => !erwachsene.includes(a)).forEach(a => assert.ok(!klein.has(a), 'Minderjährigen-Adresse nicht direkt: ' + a));
    const bis = Date.now() + 2000;
    while (!ui.aufrufe.includes('apiNachlauf') && Date.now() < bis) await new Promise(r => setTimeout(r, 50));
    await ui.ruhig();
    assert.ok(ui.objekte('_Protokoll').some(x => x.aktion === 'exportiert' && /^mailverteiler: \d+/.test(x.kommentar || '')), 'protokolliert');
    // Trennzeichen umschalten
    await ui.page.locator('dialog').getByLabel('Trennzeichen').selectOption(', ');
    assert.match(await ui.page.locator('dialog textarea').first().inputValue(), /@[^,;]+, /);
    // Weiter zu „Schreiben“ mit Vorauswahl
    await ui.page.locator('dialog button', { hasText: 'Stattdessen über „Schreiben“ senden' }).click();
    await ui.page.waitForSelector('.reiter button[aria-selected="true"]:has-text("Neues Schreiben")');
    // Abteilung
    await navigiere(ui, 'Mitglieder');
    await ui.page.getByLabel('Abteilung für den Verteiler').selectOption({ label: 'Turnen' });
    await ui.page.locator('.knopfleiste button', { hasText: /^Abteilung$/ }).click();
    await ui.page.waitForSelector('dialog h2:has-text("Abteilung Turnen")');
    await keinUeberlauf(ui);
    assert.deepStrictEqual(ui.fehler, []);
  } finally { await ui.schliessen(); }
});

test('E-Mail-Verteiler Abteilungsleiter: nur „Meine Abteilung“, nur Adressen aus der eigenen Sicht', async () => {
  const ui = await starteOberflaeche({ rolle: 'Abteilungsleiter' });   // erster AL = Fußball
  try {
    await navigiere(ui, 'Meine Abteilung');
    assert.strictEqual(await ui.page.locator('button', { hasText: 'Alle aktiven Mitglieder' }).count(), 0);
    await ui.page.locator('button', { hasText: 'Meine Abteilung Fußball' }).click();
    await ui.page.waitForSelector('dialog textarea');
    const adressen = (await ui.page.$$eval('dialog textarea', t => t.map(x => x.value))).join('; ').split(/;\s*/).filter(Boolean).map(a => a.toLowerCase());
    const sichtbar = await ui.page.evaluate(() => App.daten.liste('mitglieder').flatMap(m => [m.email, m.vertreter_kontakt]).filter(Boolean).map(a => String(a).trim().toLowerCase()));
    adressen.forEach(a => assert.ok(sichtbar.includes(a), 'nur sichtbare Adressen: ' + a));
    assert.strictEqual(await ui.page.locator('dialog button', { hasText: 'Schreiben' }).count(), 0, 'AL hat kein „Schreiben“');
    assert.deepStrictEqual(ui.fehler, []);
  } finally { await ui.schliessen(); }
});

test('Abteilung heute beenden: Person sofort ohne diese Abteilung (Detail, Liste, Filter)', async () => {
  const ui = await starteOberflaeche({ rolle: 'Mitgliederverwalter', breite: 1000 });
  try {
    const p = ui.page;
    const zug = ui.objekte('Abteilungszugehoerigkeit');
    const m = ui.objekte('Mitglied').find(x => x.status === 'aktiv' && zug.filter(z => z.mitglied_id === x.mitglied_id && !z.austrittsdatum).length === 1);
    const z = zug.find(x => x.mitglied_id === m.mitglied_id && !x.austrittsdatum);
    await p.evaluate(id => App.zeige('mitglied', { id }), m.mitglied_id);
    await p.waitForSelector('.mv-kopf');
    await p.getByRole('tab', { name: 'Mitgliedschaft & Abteilungen' }).click();
    const beenden = p.locator('[role=tabpanel] button', { hasText: 'beenden' });
    await beenden.first().waitFor();
    assert.strictEqual(await beenden.count(), 1);
    await beenden.click();
    await p.waitForSelector('dialog');
    await p.locator('dialog button', { hasText: 'Beenden' }).click();
    await p.waitForSelector('dialog', { state: 'detached' });
    assert.ok(ui.objekte('Abteilungszugehoerigkeit').some(x => x.zugehoerigkeit_id === z.zugehoerigkeit_id && x.austrittsdatum));
    await p.waitForFunction(() => !document.querySelector('[role=tabpanel] button.klein') || ![...document.querySelectorAll('[role=tabpanel] button')].some(b => b.textContent === 'beenden'));
    const abt = await p.evaluate(id => App.daten.liste('mitglieder').find(x => x.mitglied_id === id).abteilungen, m.mitglied_id);
    assert.ok(!abt.includes(z.abteilung_id), 'abgeleitete Abteilungen ohne die beendete');
    assert.deepStrictEqual(ui.fehler, []);
  } finally { await ui.schliessen(); }
});

test('F-1308: sehr langer Name ohne Leerzeichen bricht in der Detail-Überschrift um (360 px)', async () => {
  const ui = await starteOberflaeche({ rolle: 'Mitgliederverwalter' });
  try {
    const p = ui.page;
    const m = ui.objekte('Mitglied').find(x => x.status === 'aktiv');
    const r = await p.evaluate(([id, v]) => new Promise(res => google.script.run.withSuccessHandler(res).apiMitgliedSpeichern(id, v, { nachname: 'B'.repeat(150) })), [m.mitglied_id, m.version]);
    assert.ok(r.ok, JSON.stringify(r.fehler));
    await p.evaluate(x => App.daten.uebernehme(x.daten), r);
    await ui.oeffne('mitglied', { id: m.mitglied_id });
    await p.locator('#inhalt h1', { hasText: 'BBBB' }).waitFor();
    const breite = await p.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(breite <= 360, 'waagrechtes Scrollen: ' + breite);
    assert.deepStrictEqual(ui.fehler, []);
  } finally { await ui.schliessen(); }
});

test('Zuordnen (Abteilungsleitung) nur mit Nachname: Feldhinweis statt Trefferliste (F-0209)', async () => {
  const ui = await starteOberflaeche({ rolle: 'Abteilungsleiter', breite: 1280 });
  const p = ui.page;
  try {
    await ui.oeffne('mitglieder');
    await p.getByLabel('Nachname *', { exact: true }).fill('Weiß');
    await p.locator('button', { hasText: /^Suchen$/ }).last().click();
    await p.locator('.feldfehler', { hasText: 'Mitgliedsnummer oder Geburtsdatum' }).waitFor();
    assert.strictEqual(await p.locator('button', { hasText: 'Zuordnen' }).count(), 0);
    assert.deepStrictEqual(ui.fehler, []);
  } finally { await ui.schliessen(); }
});

test('F-G02: Bearbeiten direkt aufgerufen (Konten noch nicht geladen) – Speichern lässt Beitragskonto und Beitragsverhältnis unverändert', async () => {
  const ui = await starteOberflaeche({ rolle: 'Mitgliederverwalter', breite: 1280 });
  try {
    const p = ui.page;
    const kombi = kombiArtIds(ui);
    const m = ui.objekte('Mitglied').find(x => {
      if (x.status !== 'aktiv') return false;
      const v = verhaeltnisVon(ui, x.mitglied_id);
      return v && v.beitragskonto_id && kombi.has(v.beitragsart_id);
    });
    assert.ok(m, 'Testperson mit Konto und Kombi-Beitragsverhältnis');
    const vorZ = aktiveZuordnung(ui, m.mitglied_id);
    const vorV = verhaeltnisVon(ui, m.mitglied_id);
    await ui.ruhig();
    // Zustand wie nach Link/Neuladen: Bereich „finanzen“ (Konten, Verhältnisse, Zuordnungen) noch nicht im Browser
    await p.evaluate(() => {
      App.daten.bereiche = App.daten.bereiche.filter(b => b !== 'finanzen');
      ['konten', 'verhaeltnisse', 'zuordnungen', 'sollstellungen'].forEach(k => { delete App.daten.snapshot[k]; });
      App.daten.indexiere();
    });
    await ui.oeffne('mitglied_bearbeiten', { id: m.mitglied_id });
    await p.locator('#inhalt', { hasText: 'Wer zahlt den Beitrag?' }).waitFor();   // erst nach dem Laden der Konten
    assert.strictEqual(await p.getByLabel('Beitragskonto', { exact: true }).count(), 0, 'keine leere Konto-Auswahl');
    await p.getByLabel('Titel', { exact: true }).fill('Dr.');
    await p.locator('#inhalt .knopfleiste button', { hasText: 'Speichern' }).click();
    await ui.ruhig();
    const nach = ui.objekte('Mitglied').find(x => x.mitglied_id === m.mitglied_id);
    const nachZ = aktiveZuordnung(ui, m.mitglied_id);
    const nachV = verhaeltnisVon(ui, m.mitglied_id);
    assert.strictEqual(nach.titel, 'Dr.');
    assert.strictEqual(nachZ.verhaeltnis_id, vorZ.verhaeltnis_id, 'Beitragsverhältnis unverändert');
    assert.strictEqual(nachV.beitragskonto_id, vorV.beitragskonto_id, 'Beitragskonto unverändert');
    assert.deepStrictEqual(ui.fehler, []);
  } finally { await ui.schliessen(); }
});

test('CSV „Aktuelle Auswahl“: sprechender Name, Status ohne Symbol, Reihenfolge wie am Bildschirm (F-G07, F-G09)', async () => {
  const ui = await starteOberflaeche({ rolle: 'Mitgliederverwalter', breite: 1100 });
  const p = ui.page;
  try {
    await p.getByRole('button', { name: 'Mitglieder', exact: true }).click();
    await p.waitForSelector('tbody tr');
    await p.locator('th button', { hasText: /^Name/ }).click();     // absteigend
    const erster = (await p.locator('tbody tr').first().locator('td').nth(2).textContent()).trim();   // 0 = Auswahlkästchen
    await p.locator('.karte', { hasText: 'Aktuelle Auswahl' }).getByRole('button', { name: 'CSV' }).click();
    await p.waitForTimeout(400);
    const d = ui.downloads[ui.downloads.length - 1];
    assert.match(d.name, /^Mitglieder_Auswahl_\d{4}-\d{2}-\d{2}\.csv$/);
    await ui.downloadsFertig();
    const text = require('fs').readFileSync(d.pfad, 'utf8');
    assert.ok(!/[●◐○■▲]/.test(text), 'Symbol in der CSV');
    assert.strictEqual(text.split('\r\n')[1].split(';')[1].replace(/^"|"$/g, ''), erster);
    assert.deepStrictEqual(ui.fehler, []);
  } finally { await ui.schliessen(); }
});
