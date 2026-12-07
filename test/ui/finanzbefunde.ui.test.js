/**
 * Oberflächentests zu den Befunden aus dem Testplan, Blöcke 07–09 (docs/testplan/ergebnisse/FEHLER_07_08_09.md):
 * Inhaberwechsel nur mit neuem Mandat (F-0701), Teilzahlung/Überzahlung (F-0702), Anschreiben nach der Umstellung
 * (F-0703), Mahnungen nur fällige Posten mit Stufe (F-0704/F-0705), Vier-Augen-Hinweis (F-0706), Mandatsreferenz-
 * Vorschlag beim Anlegen (F-0708), Sprung zum Tarifwechsel (F-0710), Kacheln mobil ohne waagrechtes Scrollen (F-0711),
 * Beitragsverhältnis anlegen mit Tarifwahl und optionalem Sonderbetrag (F-0712). Läuft mit npm run test:ui.
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { starteOberflaeche } = require('./harness');
const { erzeugeVerein } = require('../daten/generator');
const { ladeProjekt } = require('../hilfe/projekt');
const { isoZuSerial } = require('../hilfe/gas-fakes');

/** Synthetischer Verein mit Vorlagen (Startbelegung) und gültigen Vereinsbankdaten. */
function verein(zusatz) {
  const tabs = erzeugeVerein({ seed: 1, mitglieder: 300 }).tabs;
  const sb = ladeProjekt({}).Startbelegung.Vorlage;
  const kopf = tabs.Vorlage[0];
  sb.zeilen.forEach(z => tabs.Vorlage.push(kopf.map(k => { const i = sb.kopf.indexOf(k); return i < 0 ? (k === 'version' ? 1 : '') : z[i]; })));
  const k = tabs._Konfig, iS = k[0].indexOf('schluessel'), iW = k[0].indexOf('wert');
  const neu = Object.assign({ next_id_Vorlage: String(sb.zeilen.length + 1), verein_iban: 'DE89370400440532013000', verein_glaeubiger_id: 'DE98ZZZ09999999999',
    verein_strasse: 'Sportplatzweg', verein_hausnummer: '1', verein_plz: '84061', verein_ort: 'Ergoldsbach' }, zusatz || {});
  Object.keys(neu).forEach(s => { const z = k.find(r => r[iS] === s); if (z) z[iW] = neu[s]; else k.push(k[0].map(h => (h === 'schluessel' ? s : h === 'wert' ? neu[s] : ''))); });
  return tabs;
}
const meldung = async p => (await p.locator('.meldung').allInnerTexts()).join(' ');

test('F-0701/F-0708: neuer Kontoinhaber nur mit neuem Mandat; Mandatsreferenz-Vorschlag beim Anlegen', async () => {
  const ui = await starteOberflaeche({ rolle: 'Mitgliederverwalter', breite: 1280, tabs: verein() });
  const p = ui.page, dlg = p.locator('dialog');
  try {
    await ui.oeffne('konto', { id: 117 });
    await ui.ruhig();
    await p.getByRole('button', { name: 'Bearbeiten' }).click();
    await dlg.getByLabel(/Kontoinhaber/).fill('Neu, Nina');
    await dlg.getByLabel(/Mitgliedsnr/).fill('');
    await dlg.getByRole('button', { name: 'Speichern' }).click();
    await dlg.getByText(/bisherige Mandat gilt nicht weiter/).first().waitFor();
    assert.notStrictEqual(ui.objekte('Beitragskonto').find(k => k.beitragskonto_id === 117).kontoinhaber_name, 'Neu, Nina');
    await dlg.getByLabel('Mandatsreferenz').fill('TSV-2026-NEU1');
    await dlg.getByLabel('Mandatsdatum (Unterschrift)').fill('20.11.2026');
    await dlg.getByRole('button', { name: 'Speichern' }).click();
    await p.getByRole('heading', { level: 1, name: /Neu, Nina/ }).waitFor();
    const k = ui.objekte('Beitragskonto').find(x => x.beitragskonto_id === 117);
    assert.strictEqual(k.mandatsreferenz, 'TSV-2026-NEU1');
    // Neues Konto: Vorschlag aus der Mitgliedsnummer
    await ui.oeffne('finanzen', { reiter: 'konten' });
    await ui.ruhig();
    await p.getByRole('button', { name: 'Konto anlegen' }).click();
    await dlg.getByLabel(/Mitgliedsnr/).fill('0112');
    await dlg.getByRole('button', { name: 'Mandatsreferenz-Vorschlag übernehmen' }).click();
    assert.match(await dlg.getByLabel('Mandatsreferenz').inputValue(), /^TSV-\d{4}-0112(-\d+)?$/);
    assert.deepStrictEqual(ui.fehler, []);
  } finally { await ui.schliessen(); }
});

test('F-0702: Teilzahlung lässt den Rest offen, Überzahlung zeigt Guthaben', async () => {
  const ui = await starteOberflaeche({ rolle: 'Kassier', breite: 1280, tabs: verein() });
  const p = ui.page, dlg = p.locator('dialog');
  try {
    const s = ui.objekte('Sollstellung').find(x => x.jahr === 2026 && x.status === 'offen' && x.soll_betrag === 100);
    const zweite = ui.objekte('Sollstellung').find(x => x.jahr === 2026 && x.status === 'offen' && x.soll_betrag === 100 && x !== s && x.beitragskonto_id !== s.beitragskonto_id);
    async function buche(soll, betrag) {
      await ui.oeffne('finanzen', { reiter: 'sollstellungen' });
      await ui.ruhig();
      await p.getByRole('searchbox').fill(String(soll.beitragskonto_id));
      await p.locator('table tbody tr').filter({ has: p.locator('td:first-child', { hasText: new RegExp('^' + soll.beitragskonto_id + '$') }) }).first().click();
      await dlg.getByLabel(/^Neuer Status/).selectOption('bezahlt');
      await dlg.getByLabel(/^Eingegangener Betrag/).fill(betrag);
      await dlg.getByRole('button', { name: 'Buchen' }).click();
      await ui.ruhig();
    }
    await buche(s, '60');
    assert.match(await meldung(p), /Teilzahlung gebucht – noch offen: 40,00\s€/);
    let neu = ui.objekte('Sollstellung').find(x => x.sollstellung_id === s.sollstellung_id);
    assert.deepStrictEqual([neu.status, neu.ist_betrag], ['offen', 60]);
    // Einzugsstand: der Rest steht weiter in „Offen und streitig“
    await ui.oeffne('finanzen', { reiter: 'uebersicht' });
    await ui.ruhig();
    await p.locator('table tbody tr').filter({ has: p.locator('td:first-child', { hasText: new RegExp('^' + s.beitragskonto_id + '$') }) }).first().waitFor();
    await buche(zweite, '110');
    assert.match(await meldung(p), /Überzahlung, Guthaben: 10,00\s€/);
    await ui.oeffne('finanzen', { reiter: 'jahre' });
    await ui.ruhig();
    await p.locator('th', { hasText: 'Guthaben' }).waitFor();
    neu = ui.objekte('Sollstellung').find(x => x.sollstellung_id === zweite.sollstellung_id);
    assert.deepStrictEqual([neu.status, neu.ist_betrag], ['bezahlt', 110]);
    assert.deepStrictEqual(ui.fehler, []);
  } finally { await ui.schliessen(); }
});

test('F-0703: Anschreiben nach der Umstellung geht an die Umgestellten, mit Jahr des Stichtags', async () => {
  const tabs = verein();
  const m = tabs.Mitglied, k = m[0];
  const ba = tabs.Beitragsart, kba = ba[0];
  const bv = tabs.Beitragsverhaeltnis, kbv = bv[0];
  const bz = tabs.Beitragszuordnung, kbz = bz[0];
  const famArten = new Set(ba.slice(1).filter(z => z[kba.indexOf('typ')] === 'familie').map(z => z[kba.indexOf('beitragsart_id')]));
  const aktivFamV = new Set(bv.slice(1).filter(z => famArten.has(z[kbv.indexOf('beitragsart_id')]) && !z[kbv.indexOf('gueltig_bis')]).map(z => z[kbv.indexOf('verhaeltnis_id')]));
  const mById = new Map(m.slice(1).map(z => [z[k.indexOf('mitglied_id')], z]));
  const jeV = {};
  bz.slice(1).forEach(z => {
    const vid = z[kbz.indexOf('verhaeltnis_id')];
    if (!aktivFamV.has(vid) || z[kbz.indexOf('gueltig_bis')]) return;
    const pers = mById.get(z[kbz.indexOf('mitglied_id')]);
    if (pers && pers[k.indexOf('status')] === 'aktiv') (jeV[vid] = jeV[vid] || []).push(pers);
  });
  const kinder = Object.values(jeV).filter(l => l.length >= 3).slice(0, 2).map(f => {
    const kind = f.slice().sort((a, b) => b[k.indexOf('geburtsdatum')] - a[k.indexOf('geburtsdatum')])[0];
    kind[k.indexOf('geburtsdatum')] = isoZuSerial('2008-05-10');
    return { id: kind[k.indexOf('mitglied_id')], name: kind[k.indexOf('nachname')] + ', ' + kind[k.indexOf('vorname')] };
  });
  const ui = await starteOberflaeche({ rolle: 'Mitgliederverwalter', breite: 1280, tabs });
  const p = ui.page;
  try {
    await ui.oeffne('familien');
    await ui.ruhig();
    // F-0713: CSV mit lesbarem Ergebnis statt internem Schlüssel
    await p.locator('#inhalt button', { hasText: /^CSV$/ }).first().click();
    await ui.ruhig();
    await ui.downloadsFertig();
    const csv = require('fs').readFileSync(ui.downloads[0].pfad, 'utf8');
    assert.ok(csv.includes(';fällt heraus;') && !csv.includes('faellt_raus'), csv.slice(0, 300));
    await p.getByRole('tab', { name: 'Fallen heraus' }).click();
    await ui.ruhig();
    await p.getByLabel('Auswählen: ' + kinder[1].name).uncheck();
    await p.locator('button', { hasText: 'Auf Einzelbeitrag umstellen' }).click();
    await p.locator('dialog button', { hasText: 'Umstellen' }).click();
    await ui.ruhig();
    await p.locator('button', { hasText: 'Anschreiben an die Umgestellten (1)' }).click();
    await p.getByRole('heading', { level: 1, name: 'Schreiben' }).waitFor();
    await ui.ruhig();
    assert.strictEqual(await p.getByLabel(/^Beitragsjahr/).inputValue(), '2027');
    const text = await p.locator('#inhalt').innerText();
    assert.ok(text.includes(kinder[0].name) && !text.includes(kinder[1].name), 'Empfänger = der Umgestellte');
    await p.locator('button', { hasText: /^Vorschau$/ }).click();
    await ui.ruhig();
    assert.match(await p.locator('#inhalt').innerText(), /Ihr Mitgliedsbeitrag ab 2027/);
    assert.deepStrictEqual(ui.fehler, []);
  } finally { await ui.schliessen(); }
});

test('F-0704/F-0705: Mahnungen nur für fällige Posten, erste Mahnung mit Stufe „1.“', async () => {
  const ui = await starteOberflaeche({ rolle: 'Kassier', breite: 1280, tabs: verein() });
  const p = ui.page, dlg = p.locator('dialog');
  try {
    await ui.oeffne('finanzen', { reiter: 'sollstellungen' });
    await p.getByLabel('Beitragsjahr').selectOption('2027');
    await p.getByRole('button', { name: 'Jahreslauf planen …' }).click();
    await dlg.getByText('neue Sollstellungen', { exact: true }).waitFor();
    await dlg.getByRole('button', { name: 'Sollstellungen anlegen' }).click();
    await ui.ruhig();
    // 2027: alles noch nicht fällig → kein Mahnknopf
    await ui.oeffne('finanzen', { reiter: 'uebersicht' });
    await p.getByLabel(/Beitragsjahr/).first().selectOption('2027');
    await ui.ruhig();
    assert.strictEqual(await p.locator('button', { hasText: 'Mahnungen erstellen' }).count(), 0);
    // 2026: fällige Posten; Betreff „1. Mahnung“
    await p.getByLabel(/Beitragsjahr/).first().selectOption('2026');
    await ui.ruhig();
    await p.locator('button', { hasText: 'Mahnungen erstellen' }).click();
    await p.getByRole('heading', { level: 1, name: 'Schreiben' }).waitFor();
    await ui.ruhig();
    await p.locator('button', { hasText: /^Vorschau$/ }).click();
    await ui.ruhig();
    const text = await p.locator('#inhalt').innerText();
    assert.match(text, /\d\. Mahnung – Mitgliedsbeitrag 2026/);
    assert.ok(!/(^|\n)\. Mahnung/.test(text), 'Mahnstufe fehlt im Betreff');
    assert.deepStrictEqual(ui.fehler, []);
  } finally { await ui.schliessen(); }
});

test('F-0706: Vier-Augen – nach einer Änderung passt die Freigabe nicht mehr', async () => {
  const tabs = verein({ sepa_vier_augen: 'ja' });
  const ka = await starteOberflaeche({ rolle: 'Kassier', breite: 1280, tabs });
  let weiter;
  try {
    const p = ka.page, dlg = p.locator('dialog');
    await ka.oeffne('finanzen', { reiter: 'sollstellungen' });
    await p.getByLabel('Beitragsjahr').selectOption('2027');
    await p.getByRole('button', { name: 'Jahreslauf planen …' }).click();
    await dlg.getByText('neue Sollstellungen', { exact: true }).waitFor();
    await dlg.getByRole('button', { name: 'Sollstellungen anlegen' }).click();
    await ka.ruhig();
    await ka.oeffne('finanzen', { reiter: 'sepa' });
    await p.getByLabel('Beitragsjahr').selectOption('2027');
    await p.getByRole('button', { name: 'Probelauf' }).click();
    await ka.ruhig();
    await p.getByRole('button', { name: 'Probelauf freigeben' }).click();
    await p.getByText(/genau dieser Lauf ist freigegeben/).waitFor();
    weiter = {};
    Object.keys(tabs).forEach(t => { weiter[t] = ka.daten(t).map(z => z.slice()); });
    assert.deepStrictEqual(ka.fehler, []);
  } finally { await ka.schliessen(); }
  // MV ändert eine IBAN eines Postens → Freigabe passt nicht mehr
  const mv = await starteOberflaeche({ rolle: 'Mitgliederverwalter', breite: 1280, tabs: weiter });
  try {
    const p = mv.page, dlg = p.locator('dialog');
    await mv.oeffne('konto', { id: 6 });
    await mv.ruhig();
    await p.getByRole('button', { name: 'Bearbeiten' }).click();
    await dlg.getByLabel(/^Neue IBAN/).fill('DE02120300000000202051');
    await dlg.getByRole('button', { name: 'Speichern' }).click();
    await mv.ruhig();
    await mv.oeffne('finanzen', { reiter: 'sepa' });
    await p.getByLabel('Beitragsjahr').selectOption('2027');
    await p.getByRole('button', { name: 'Probelauf' }).click();
    await p.getByText(/seit der Freigabe durch .* geändert/).waitFor();
    await p.getByRole('button', { name: 'SEPA-Datei erzeugen' }).click();
    await dlg.getByRole('button', { name: 'Datei erzeugen' }).click();
    await mv.ruhig();
    assert.match(await meldung(p), /seit der Freigabe geändert/);
    assert.strictEqual(mv.downloads.length, 0);
  } finally { await mv.schliessen(); }
});

test('F-0710/F-0711/F-0712: Sprung zum Tarifwechsel, Kacheln mobil, Beitragsverhältnis mit Tarif und optionalem Sonderbetrag', async () => {
  const tabs = verein();
  const ui = await starteOberflaeche({ rolle: 'Mitgliederverwalter', breite: 360, tabs });
  const p = ui.page, dlg = p.locator('dialog');
  try {
    // F-0711: lange Kachel-Texte brechen um
    await ui.oeffne('familien');
    await p.getByRole('tab', { name: 'Abweichungen' }).click();
    await ui.ruhig();
    await p.getByText('Eingestellte Regeln').waitFor();
    const breite = await p.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(breite <= 360, 'waagrechtes Scrollen: ' + breite);
    // F-0710
    await ui.oeffne('finanzen', { reiter: 'konten' });
    await ui.ruhig();
    await ui.oeffne('auswertungen');
    await ui.ruhig();
    await p.getByRole('tab', { name: 'Altersübergänge' }).click();
    await p.locator('button', { hasText: 'Tarifwechsel in Finanzen öffnen' }).click();
    await ui.ruhig();
    assert.strictEqual(await p.locator('[role=tab][aria-selected=true]').innerText(), 'Tarifwechsel');
    // F-0712: Tarif wählen – regulärer Betrag kommt direkt vom Tarif, Sonderbetrag bleibt optional leer
    await ui.oeffne('finanzen', { reiter: 'verhaeltnisse' });
    await ui.ruhig();
    await p.getByRole('button', { name: 'Beitragsverhältnis anlegen' }).click();
    await dlg.getByLabel(/^Beitragsart \(Tarif\)/).selectOption('4');
    assert.strictEqual(await dlg.getByLabel(/^Sonderbetrag/).inputValue(), '');
    await dlg.getByLabel(/^Beitragsart \(Tarif\)/).selectOption('5');
    assert.strictEqual(await dlg.getByLabel(/^Sonderbetrag/).inputValue(), '');
    await dlg.getByRole('button', { name: 'Abbrechen' }).click();
    assert.deepStrictEqual(ui.fehler, []);
  } finally { await ui.schliessen(); }
});
