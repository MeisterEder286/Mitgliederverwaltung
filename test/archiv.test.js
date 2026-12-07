/**
 * Tests für Maßnahme A-10 (Langzeit-Archivierung & Kapazitätsschutz):
 *   - src/lib/archiv.js (Auswahlregeln, Quittung, Kapazität)
 *   - backup/Archiv.js (Schritt A: CSV-Archiv, Verifikation, 1:1-Parität mit src/lib/archiv.js)
 *   - src/modul/Datenschutz.js + src/api/Datenschutz.js (Schritt B: Vorschau, Quittungsabgleich,
 *     Bereinigung unter Sperre, Sammeleintrag mit streng steigender protokoll_id, Snapshot-Verwurf)
 *   - src/modul/Verwaltung.js (system().kapazitaet)
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { ladeProjekt, rein } = require('./hilfe/projekt');
const { erzeugeFakes } = require('./hilfe/gas-fakes');
const { erzeugeVerein } = require('./daten/generator');

const MV = 'verwaltung@tsv-ergoldsbach.de';
const KASSIER = 'kassier@tsv-ergoldsbach.de';
const AL = 'fussball@tsv-ergoldsbach.de';

function ladeBackup(globale) {
  const ctx = vm.createContext(Object.assign({ console: { log() {}, error() {} } }, globale || {}));
  ['Backup.js', 'Archiv.js'].forEach(f => {
    const p = path.join(__dirname, '..', 'backup', f);
    new vm.Script(fs.readFileSync(p, 'utf8'), { filename: f }).runInContext(ctx);
  });
  return ctx;
}

const FRISTEN = [
  { aufbewahrungsfrist_id: 1, betrifft_tab: 'Sollstellung, Beitragskonto', dauer_monate: 120, bezugspunkt: 'Ende Geschäftsjahr', aktiv: true },
  { aufbewahrungsfrist_id: 5, betrifft_tab: '_Protokoll', dauer_monate: 36, bezugspunkt: 'Eintrag im Protokoll', aktiv: true },
  { aufbewahrungsfrist_id: 10, betrifft_tab: 'Anschreiben', dauer_monate: 72, bezugspunkt: 'Ende Geschäftsjahr', aktiv: true }
];

const TESTDATEN = {
  _Protokoll: [
    // 2015 bereinigt → archivierbar
    { protokoll_id: 10, zeitpunkt: '2015-03-10T10:00:00', aktion: 'geändert', tabelle: 'Mitglied', datensatz_id: '1', alt_wert: '', neu_wert: '', bereinigt_am: '2019-01-05' },
    { protokoll_id: 14, zeitpunkt: '2015-11-20T09:15:00', aktion: 'geändert', tabelle: 'Mitglied', datensatz_id: '2', alt_wert: null, neu_wert: null, bereinigt_am: '2019-01-05' },
    // 2015 NICHT bereinigt (alt_wert vorhanden / bereinigt_am leer) → übersprungen
    { protokoll_id: 12, zeitpunkt: '2015-06-01T08:00:00', aktion: 'geändert', tabelle: 'Mitglied', datensatz_id: '3', alt_wert: 'Alt', neu_wert: '', bereinigt_am: '2019-01-05' },
    { protokoll_id: 13, zeitpunkt: '2015-07-01T08:00:00', aktion: 'geändert', tabelle: 'Mitglied', datensatz_id: '4', alt_wert: '', neu_wert: '', bereinigt_am: '' },
    // anderes Jahr (2016) → nicht berührt
    { protokoll_id: 20, zeitpunkt: '2016-02-01T08:00:00', aktion: 'geändert', tabelle: 'Mitglied', datensatz_id: '5', alt_wert: '', neu_wert: '', bereinigt_am: '2020-01-05' }
  ],
  Anschreiben: [
    // 2015 geleert & Frist abgelaufen → archivierbar
    { anschreiben_id: 101, datum: '2015-04-12', betreff: 'Schreiben (anonymisiert)', inhalt: '', empfaenger: '' },
    { anschreiben_id: 105, datum: '2015-09-01', betreff: 'Schreiben (anonymisiert)', inhalt: null, empfaenger: null },
    // 2015 noch mit Inhalt oder Empfänger → übersprungen
    { anschreiben_id: 102, datum: '2015-05-01', betreff: 'Mahnung', inhalt: 'Text', empfaenger: '' },
    { anschreiben_id: 103, datum: '2015-05-02', betreff: 'Mahnung', inhalt: '', empfaenger: 'Max Mustermann' },
    // 2022 geleert, aber Frist (72 Monate ab 2022-12-31 = 2028-12-31) läuft noch
    { anschreiben_id: 201, datum: '2022-03-01', betreff: 'Schreiben', inhalt: '', empfaenger: '' }
  ],
  Sollstellung: [
    // 2015 (> 10 Jahre vor 2026-12-07), alle bezahlt/storniert → archivierbar
    { sollstellung_id: 301, beitragskonto_id: 1, jahr: 2015, soll_betrag: 100, status: 'bezahlt' },
    { sollstellung_id: 305, beitragskonto_id: 2, jahr: 2015, soll_betrag: 50, status: 'storniert' },
    // 2014 (> 10 Jahre), aber ein gemahnter Posten → ganzes Jahr gesperrt
    { sollstellung_id: 250, beitragskonto_id: 1, jahr: 2014, soll_betrag: 100, status: 'bezahlt' },
    { sollstellung_id: 251, beitragskonto_id: 2, jahr: 2014, soll_betrag: 100, status: 'gemahnt' },
    // 2016 (2016-12-31 + 120 Monate = 2026-12-31, noch nicht abgelaufen am 2026-12-07)
    { sollstellung_id: 401, beitragskonto_id: 1, jahr: 2016, soll_betrag: 100, status: 'bezahlt' }
  ]
};

test('Archiv.plan: wählt exakt die berechtigten Zeilen für 2015 und bildet deterministische Quittung', () => {
  const g = ladeProjekt();
  const p = rein(g.Archiv.plan(TESTDATEN, 2015, '2026-12-07', FRISTEN));
  assert.equal(p.fehler, null);
  assert.deepEqual(p.ids._Protokoll, [10, 14]);
  assert.deepEqual(p.ids.Anschreiben, [101, 105]);
  assert.deepEqual(p.ids.Sollstellung, [301, 305]);
  assert.equal(p.gesamt, 6);
  assert.deepEqual(p.uebersprungen, { _Protokoll: 2, Anschreiben: 2, Sollstellung: 0 });
  assert.deepEqual(p.tabs._Protokoll, { anzahl: 2, min_id: 10, max_id: 14 });
  assert.deepEqual(p.tabs.Anschreiben, { anzahl: 2, min_id: 101, max_id: 105 });
  assert.deepEqual(p.tabs.Sollstellung, { anzahl: 2, min_id: 301, max_id: 305 });
  assert.match(p.quittung.code, /^ARCHIV-2015-[0-9A-F]{8}$/);

  // Determinismus & Quittungsprüfung
  const p2 = rein(g.Archiv.plan(TESTDATEN, 2015, '2026-12-07', FRISTEN));
  assert.equal(p2.quittung.code, p.quittung.code);
  assert.equal(g.Archiv.quittungPruefen(p.quittung, p.quittung.code.toLowerCase()), true);
  assert.equal(g.Archiv.quittungPruefen(p.quittung, 'ARCHIV-2015-00000000'), false);
  assert.equal(g.Archiv.quittungPruefen(p.quittung, ''), false);
});

test('Archiv.plan: sperrt Sollstellung bei offenen/gemahnten Posten oder unter 10 Jahren; sperrt Anschreiben in der Frist', () => {
  const g = ladeProjekt();
  // 2014: gemahnter Posten blockiert gesamte Sollstellung 2014
  const p2014 = rein(g.Archiv.plan(TESTDATEN, 2014, '2026-12-07', FRISTEN));
  assert.deepEqual(p2014.ids.Sollstellung, []);
  assert.equal(p2014.uebersprungen.Sollstellung, 2);
  assert.ok(p2014.hinweise.some(h => /offene\/gemahnte/.test(h)));

  // 2016: Sollstellung noch nicht älter als 10 Jahre am 2026-12-07
  const p2016 = rein(g.Archiv.plan(TESTDATEN, 2016, '2026-12-07', FRISTEN));
  assert.deepEqual(p2016.ids.Sollstellung, []);
  assert.deepEqual(p2016.ids._Protokoll, [20]);
  assert.ok(p2016.hinweise.some(h => /älter als 10 Jahre/.test(h)));

  // 2022: Anschreiben noch innerhalb 72 Monate
  const p2022 = rein(g.Archiv.plan(TESTDATEN, 2022, '2026-12-07', FRISTEN));
  assert.deepEqual(p2022.ids.Anschreiben, []);
  assert.equal(p2022.uebersprungen.Anschreiben, 1);

  // Laufendes/zukünftiges Jahr und ungültiges Jahr abgelehnt
  assert.ok(g.Archiv.plan(TESTDATEN, 2026, '2026-12-07', FRISTEN).fehler);
  assert.ok(g.Archiv.plan(TESTDATEN, 'abc', '2026-12-07', FRISTEN).fehler);
});

test('Archiv.kapazitaet: berechnet Gesamtzellen und löst Schwellwert-Hinweise aus', () => {
  const g = ladeProjekt();
  const klein = rein(g.Archiv.kapazitaet({ Mitglied: 500, Sollstellung: 1500, Anschreiben: 200, _Protokoll: 3000 }, g.Schema.TABELLEN));
  assert.equal(klein.zellen_limit, 10000000);
  assert.equal(klein.kern._Protokoll, 3000);
  assert.ok(klein.zellen_gesamt > 0 && klein.zellen_prozent < 5);
  assert.equal(klein.hinweise.length, 0);

  const gross = rein(g.Archiv.kapazitaet({ Mitglied: 3000, Sollstellung: 35000, Anschreiben: 25000, _Protokoll: 35000 }, g.Schema.TABELLEN));
  assert.ok(gross.hinweise.some(h => h.art === 'warnung' && /_Protokoll/.test(h.text)));
  assert.ok(gross.hinweise.some(h => /Anschreiben/.test(h.text)));
  assert.ok(gross.hinweise.some(h => /Sollstellung/.test(h.text)));
});

test('Schritt A (backup/Archiv.js): 1:1-Parität mit src/lib/archiv.js, CSV-Verifikation und Schutzregeln', () => {
  const g = ladeProjekt();
  const pSrc = rein(g.Archiv.plan(TESTDATEN, 2015, '2026-12-07', FRISTEN));

  // Fakes für backup/Archiv.js
  const ordnerInhalt = new Map(); // ordnerName -> Map(dateiName -> text)
  function fakeOrdner(access) {
    return {
      getSharingAccess: () => access,
      getFoldersByName: (name) => ({ hasNext: () => ordnerInhalt.has(name) }),
      createFolder: (name) => {
        const dateien = new Map();
        ordnerInhalt.set(name, dateien);
        return {
          getId: () => 'ord-' + name,
          createFile: (dateiName, inhalt) => {
            dateien.set(dateiName, inhalt);
            return { getBlob: () => ({ getDataAsString: () => dateien.get(dateiName) }) };
          }
        };
      }
    };
  }
  function tabZuMatrix(zeilen) {
    const kopf = Object.keys(zeilen[0]);
    return [kopf].concat(zeilen.map(z => kopf.map(k => z[k] === null || z[k] === undefined ? '' : z[k])));
  }
  const sheetDaten = {
    _Protokoll: tabZuMatrix(TESTDATEN._Protokoll),
    Anschreiben: tabZuMatrix(TESTDATEN.Anschreiben),
    Sollstellung: tabZuMatrix(TESTDATEN.Sollstellung),
    Aufbewahrungsfrist: tabZuMatrix(FRISTEN)
  };
  function fakeSheet(matrix) {
    return {
      getLastRow: () => matrix.length,
      getLastColumn: () => matrix[0].length,
      getRange: (r, c, nr, nc) => ({ getValues: () => matrix.slice(r - 1, r - 1 + nr).map(z => z.slice(c - 1, c - 1 + nc)) })
    };
  }

  function baueBackupUmgebung(access = 'PRIVATE') {
    return ladeBackup({
      PropertiesService: { getScriptProperties: () => ({ getProperty: k => ({ DB_ID: 'db', BACKUP_ORDNER_ID: 'ord' })[k] || null }) },
      DriveApp: { getFolderById: () => fakeOrdner(access) },
      SpreadsheetApp: { openById: () => ({ getSheetByName: (n) => sheetDaten[n] ? fakeSheet(sheetDaten[n]) : null }) },
      Session: { getScriptTimeZone: () => 'Europe/Berlin', getEffectiveUser: () => ({ getEmail: () => MV }) },
      Utilities: { formatDate: (d, tz, m) => ({ yyyy: '2026', MM: '12', dd: '07', HH: '11', mm: '30' })[m] }
    });
  }

  // 1:1-Parität der Auswahl & Quittung
  const b = baueBackupUmgebung('PRIVATE');
  const pBak = rein(b.BackupArchiv.plan(TESTDATEN, 2015, '2026-12-07', FRISTEN));
  assert.deepEqual(pBak.ids, pSrc.ids);
  assert.equal(pBak.quittung.code, pSrc.quittung.code);

  // CSV mit Sonderzeichen und Zeilenumbrüchen korrekt gezählt
  const csv = b.BackupArchiv.zuCsv(['a', 'b'], [{ a: '1', b: 'Zeile 1\nZeile 2, "Test"' }, { a: '2', b: 'ok' }]);
  assert.equal(b.BackupArchiv.csvDatenZeilen(csv), 2);

  // Zu offen freigegebener Ordner → Abbruch
  assert.throws(() => baueBackupUmgebung('ANYONE_WITH_LINK').jahresArchivErstellen(2015), /zu offen/);

  // Erfolgreicher Lauf Schritt A
  const erg = rein(b.jahresArchivErstellen(2015));
  assert.equal(erg.erstellt, true);
  assert.equal(erg.ordnerName, 'Mitgliederverwaltung Archiv 2015');
  assert.equal(erg.quittung.code, pSrc.quittung.code);
  assert.deepEqual(erg.verifiziert, { _Protokoll: 2, Anschreiben: 2, Sollstellung: 2 });
  assert.ok(ordnerInhalt.get('Mitgliederverwaltung Archiv 2015').has('_Protokoll.csv'));
  assert.ok(ordnerInhalt.get('Mitgliederverwaltung Archiv 2015').has('Anschreiben.csv'));
  assert.ok(ordnerInhalt.get('Mitgliederverwaltung Archiv 2015').has('Sollstellung.csv'));
  assert.ok(ordnerInhalt.get('Mitgliederverwaltung Archiv 2015').has('quittung.json'));

  // Zweiter Lauf für dasselbe Jahr darf bestehenden Archivordner nicht überschreiben
  assert.throws(() => b.jahresArchivErstellen(2015), /existiert im Backup-Ordner bereits/);
});

test('Schritt B (Datenschutz.archivVorschau & archivBereinigen) + Verwaltung.system().kapazitaet', () => {
  const tabs = erzeugeVerein({ mitglieder: 40 }).tabs;
  // Gezielte 2015-Altdaten einspeisen (Serial für 2015-03-10 ≈ 42073)
  const pKopf = tabs._Protokoll[0];
  const aKopf = tabs.Anschreiben[0];
  const sKopf = tabs.Sollstellung[0];
  const macheZeile = (kopf, obj) => kopf.map(k => (Object.prototype.hasOwnProperty.call(obj, k) ? obj[k] : ''));

  tabs._Protokoll.push(
    macheZeile(pKopf, { protokoll_id: 901, zeitpunkt: 42073.5, benutzer_email: MV, aktion: 'geändert', tabelle: 'Mitglied', datensatz_id: '1', alt_wert: '', neu_wert: '', bereinigt_am: 43470 }),
    macheZeile(pKopf, { protokoll_id: 902, zeitpunkt: 42100.5, benutzer_email: MV, aktion: 'geändert', tabelle: 'Mitglied', datensatz_id: '2', alt_wert: 'NochDa', neu_wert: '', bereinigt_am: '' })
  );
  tabs.Anschreiben.push(
    macheZeile(aKopf, { anschreiben_id: 801, datum: 42073, anlass: 'Rechnung', betreff: 'Schreiben (anonymisiert)', inhalt: '', empfaenger: '', version: 1 }),
    macheZeile(aKopf, { anschreiben_id: 802, datum: 42074, anlass: 'Rechnung', betreff: 'Mit Inhalt', inhalt: 'Hallo', empfaenger: '', version: 1 })
  );
  tabs.Sollstellung.push(
    macheZeile(sKopf, { sollstellung_id: 701, beitragskonto_id: 1, jahr: 2015, soll_betrag: 100, status: 'bezahlt', mahnstufe: 0, version: 1 }),
    macheZeile(sKopf, { sollstellung_id: 702, beitragskonto_id: 2, jahr: 2015, soll_betrag: 50, status: 'storniert', mahnstufe: 0, version: 1 })
  );

  const f = erzeugeFakes({ tabs, email: MV, eigentuemer: MV });
  const g = ladeProjekt(f.globale);

  // Verwaltung → System liefert Kapazität
  const sys = rein(g.apiVerwaltungSystem());
  assert.equal(sys.ok, true);
  assert.equal(sys.daten.kapazitaet.zellen_limit, 10000000);
  assert.ok(sys.daten.kapazitaet.kern.Mitglied >= 40);
  assert.ok(sys.daten.kapazitaet.zellen_gesamt > 0);

  // Rechteprüfung: Kassier und Abteilungsleiter abgewiesen
  for (const email of [KASSIER, AL]) {
    const fx = erzeugeFakes({ tabs: Object.fromEntries(Object.keys(tabs).map(k => [k, tabs[k].map(z => z.slice())])), email, eigentuemer: MV });
    const gx = ladeProjekt(fx.globale);
    assert.equal(rein(gx.apiDatenschutzArchivVorschau(2015)).fehler.art, 'zugriff');
    assert.equal(rein(gx.apiDatenschutzArchivBereinigen(2015, 'ARCHIV-2015-00000000')).fehler.art, 'zugriff');
  }

  // Dry-Run-Vorschau
  const v = rein(g.apiDatenschutzArchivVorschau(2015));
  assert.equal(v.ok, true, JSON.stringify(v.fehler));
  assert.equal(v.daten.gesamt, 4);
  assert.equal(v.daten.tabs._Protokoll.anzahl, 1);
  assert.equal(v.daten.tabs.Anschreiben.anzahl, 1);
  assert.equal(v.daten.tabs.Sollstellung.anzahl, 2);

  // Falsche Quittung → abgelehnt, nichts gelöscht
  const falsch = rein(g.apiDatenschutzArchivBereinigen(2015, 'ARCHIV-2015-DEADBEEF'));
  assert.equal(falsch.ok, false);
  assert.equal(falsch.fehler.art, 'fachlich');
  assert.ok(f.daten('_Protokoll').some(z => z[0] === 901), 'bei falscher Quittung nichts gelöscht');

  // Korrekte Quittung → exakt die 4 Zeilen entfernt, unbereinigte bleiben, Sammeleintrag mit höherer protokoll_id
  const ok = rein(g.apiDatenschutzArchivBereinigen(2015, v.daten.quittung.code));
  assert.equal(ok.ok, true, JSON.stringify(ok.fehler));
  assert.deepEqual(ok.daten.entfernt, { _Protokoll: 1, Anschreiben: 1, Sollstellung: 2 });
  assert.equal(ok.daten.gesamt, 4);

  const protNach = f.daten('_Protokoll').slice(1);
  assert.ok(!protNach.some(z => z[0] === 901), 'bereinigte 2015-Zeile entfernt');
  assert.ok(protNach.some(z => z[0] === 902), 'unbereinigte 2015-Zeile bleibt');
  const sammel = protNach.find(z => z[pKopf.indexOf('tabelle')] === 'Archiv' && String(z[pKopf.indexOf('datensatz_id')]) === '2015');
  assert.ok(sammel, 'Sammeleintrag im _Protokoll geschrieben');
  assert.ok(Number(sammel[0]) > 902, 'protokoll_id streng monoton steigend (> 902), war: ' + sammel[0]);

  const anNach = f.daten('Anschreiben').slice(1);
  assert.ok(!anNach.some(z => z[0] === 801), 'geleertes 2015-Anschreiben entfernt');
  assert.ok(anNach.some(z => z[0] === 802), 'Anschreiben mit Inhalt bleibt');

  const sollNach = f.daten('Sollstellung').slice(1);
  assert.ok(!sollNach.some(z => z[0] === 701 || z[0] === 702), 'abgeschlossene 2015-Sollstellungen entfernt');
});
