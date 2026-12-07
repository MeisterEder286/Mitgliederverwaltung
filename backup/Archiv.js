/**
 * Archiv – Schritt A der Jahresarchivierung (A-10) im getrennten Backup-Projekt.
 *
 * Zweck:      Legt manuell im geschützten Backup-Ordner einen Unterordner „Mitgliederverwaltung Archiv <Jahr>“
 *             an, kopiert die archivierbaren Zeilen aus DB_ID (readonly!) als CSV-Dateien je Tab, verifiziert
 *             die geschriebenen Zeilenzahlen gegen die Auswahl und gibt eine deterministische Quittung aus.
 * Datenquelle: Script Properties dieses Projekts (DB_ID, BACKUP_ORDNER_ID über backupEinstellungen_() aus Backup.js).
 * Wer darf was: Nur manuell im Apps-Script-Editor unter dem Funktionskonto ausführbar (keine WebApp, kein
 *             automatisches Löschen). Das Backup-Projekt behält zwingend spreadsheets.readonly auf DB_ID.
 * Besonderheiten:
 *   - Bewusst getrennt von Schritt B (src/modul/Datenschutz.js): Schritt A schreibt NUR in den Drive-Backup-Ordner
 *     und ändert DB_ID nie. Erst nach geprüfter Quittung darf ein Admin in Schritt B die Zeilen aus DB_ID entfernen.
 *   - Auswahl- und Quittungsregeln in BackupArchiv sind 1:1 identisch zu src/lib/archiv.js (in test/archiv.test.js
 *     gegen identische Testdaten verifiziert).
 *   - Bestehende Archivordner werden nie überschrieben.
 */

/** Reine Auswahl-, CSV- und Quittungslogik (in Node testbar, 1:1 identisch zu src/lib/archiv.js). */
var BackupArchiv = (function () {
  var TABS = ['_Protokoll', 'Anschreiben', 'Sollstellung'];
  var ID_SPALTE = {
    _Protokoll: 'protokoll_id',
    Anschreiben: 'anschreiben_id',
    Sollstellung: 'sollstellung_id'
  };
  var ABGESCHLOSSENE_SOLLSTELLUNG = { bezahlt: true, storniert: true };
  var ORDNER_PRAEFIX = 'Mitgliederverwaltung Archiv ';

  function istLeer(v) {
    return v === null || v === undefined || String(v).trim() === '';
  }

  function zwei(n) { return ('0' + n).slice(-2); }

  function datumIso(v) {
    if (v === null || v === undefined || v === '') return null;
    if (typeof v === 'number' && isFinite(v) && v > 20000) {
      var d = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86400000);
      return d.getUTCFullYear() + '-' + zwei(d.getUTCMonth() + 1) + '-' + zwei(d.getUTCDate());
    }
    if (typeof v === 'object' && typeof v.getFullYear === 'function' && !isNaN(v.getTime())) {
      return v.getFullYear() + '-' + zwei(v.getMonth() + 1) + '-' + zwei(v.getDate());
    }
    var s = String(v).trim();
    var mIso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
    if (mIso) return mIso[1] + '-' + mIso[2] + '-' + mIso[3];
    var mDe = /^(\d{2})\.(\d{2})\.(\d{4})/.exec(s);
    if (mDe) return mDe[3] + '-' + mDe[2] + '-' + mDe[1];
    return null;
  }

  function jahrAusDatum(v) {
    var iso = datumIso(v);
    return iso ? Number(iso.slice(0, 4)) : null;
  }

  function plusMonate(iso, monate) {
    if (!iso) return null;
    var j = Number(iso.slice(0, 4)), m = Number(iso.slice(5, 7)) - 1 + Number(monate || 0), t = Number(iso.slice(8, 10));
    var zielJ = j + Math.floor(m / 12);
    var zielM = ((m % 12) + 12) % 12;
    var letzter = new Date(Date.UTC(zielJ, zielM + 1, 0)).getUTCDate();
    return zielJ + '-' + zwei(zielM + 1) + '-' + zwei(Math.min(t, letzter));
  }

  function positiveId(v) {
    var n = Number(v);
    return isFinite(n) && n > 0 && Math.floor(n) === n ? n : null;
  }

  function aktiveFristFuer(fristen, tab, standardMonate) {
    var gefunden = null;
    (fristen || []).forEach(function (f) {
      if (gefunden || !f) return;
      if (f.aktiv === false || String(f.aktiv || '').trim().toLowerCase() === 'nein') return;
      var tabs = String(f.betrifft_tab || '').split(/\s*,\s*/);
      if (tabs.indexOf(tab) >= 0) gefunden = f;
    });
    if (!gefunden) return { dauer_monate: standardMonate, bezugspunkt: 'Ende Geschäftsjahr' };
    var monate = Number(gefunden.dauer_monate);
    return {
      dauer_monate: monate > 0 ? monate : standardMonate,
      bezugspunkt: String(gefunden.bezugspunkt || 'Ende Geschäftsjahr').trim()
    };
  }

  function fnv1aHex(text) {
    var h = 0x811c9dc5;
    for (var i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return ('00000000' + h.toString(16).toUpperCase()).slice(-8);
  }

  function tabStatistik(ids) {
    if (!ids.length) return { anzahl: 0, min_id: null, max_id: null };
    var min = ids[0], max = ids[0];
    for (var i = 1; i < ids.length; i++) {
      if (ids[i] < min) min = ids[i];
      if (ids[i] > max) max = ids[i];
    }
    return { anzahl: ids.length, min_id: min, max_id: max };
  }

  function baueQuittung(jahr, tabsStat) {
    var teile = ['v1', 'jahr=' + jahr];
    var gesamt = 0;
    TABS.forEach(function (t) {
      var s = tabsStat[t] || { anzahl: 0, min_id: null, max_id: null };
      gesamt += s.anzahl;
      teile.push(t + '=' + s.anzahl + ':' + (s.min_id === null ? '-' : s.min_id) + ':' + (s.max_id === null ? '-' : s.max_id));
    });
    var kanonisch = teile.join('|');
    return {
      code: 'ARCHIV-' + jahr + '-' + fnv1aHex(kanonisch),
      jahr: jahr,
      gesamt: gesamt,
      tabs: tabsStat,
      kanonisch: kanonisch
    };
  }

  function plan(daten, jahr, heute, fristen) {
    daten = daten || {};
    var j = Number(jahr);
    var heuteIso = datumIso(heute);
    var heuteJahr = heuteIso ? Number(heuteIso.slice(0, 4)) : null;
    var leereIds = { _Protokoll: [], Anschreiben: [], Sollstellung: [] };
    var leereStats = {
      _Protokoll: { anzahl: 0, min_id: null, max_id: null },
      Anschreiben: { anzahl: 0, min_id: null, max_id: null },
      Sollstellung: { anzahl: 0, min_id: null, max_id: null }
    };
    var uebersprungen = { _Protokoll: 0, Anschreiben: 0, Sollstellung: 0 };
    var hinweise = [];

    if (!isFinite(j) || Math.floor(j) !== j || j < 2000 || j > 2100) {
      return { jahr: jahr, heute: heuteIso, fehler: 'Bitte ein gültiges vierstelliges Jahr angeben.', gesamt: 0,
        ids: leereIds, tabs: leereStats, uebersprungen: uebersprungen, hinweise: hinweise, quittung: baueQuittung(0, leereStats) };
    }
    if (!heuteIso) {
      return { jahr: j, heute: null, fehler: 'Stichtag (heute) fehlt oder ist ungültig.', gesamt: 0,
        ids: leereIds, tabs: leereStats, uebersprungen: uebersprungen, hinweise: hinweise, quittung: baueQuittung(j, leereStats) };
    }
    if (j >= heuteJahr) {
      return { jahr: j, heute: heuteIso, fehler: 'Nur abgeschlossene Kalenderjahre vor ' + heuteJahr + ' können archiviert werden.', gesamt: 0,
        ids: leereIds, tabs: leereStats, uebersprungen: uebersprungen, hinweise: hinweise, quittung: baueQuittung(j, leereStats) };
    }

    var ids = { _Protokoll: [], Anschreiben: [], Sollstellung: [] };

    (daten._Protokoll || []).forEach(function (r) {
      if (!r || jahrAusDatum(r.zeitpunkt) !== j) return;
      var id = positiveId(r.protokoll_id);
      if (!id) return;
      if (!istLeer(r.bereinigt_am) && istLeer(r.alt_wert) && istLeer(r.neu_wert)) ids._Protokoll.push(id);
      else uebersprungen._Protokoll++;
    });
    if (uebersprungen._Protokoll > 0) {
      hinweise.push('_Protokoll ' + j + ': ' + uebersprungen._Protokoll + ' Zeile(n) sind noch nicht bereinigt und werden übersprungen.');
    }

    var anFrist = aktiveFristFuer(fristen, 'Anschreiben', 72);
    var anJahrAbgelaufen = plusMonate(j + '-12-31', anFrist.dauer_monate) < heuteIso;
    var anImJahr = (daten.Anschreiben || []).filter(function (r) { return r && jahrAusDatum(r.datum) === j && positiveId(r.anschreiben_id); });
    if (anFrist.bezugspunkt === 'Ende Geschäftsjahr' && !anJahrAbgelaufen) {
      if (anImJahr.length > 0) {
        uebersprungen.Anschreiben = anImJahr.length;
        hinweise.push('Anschreiben ' + j + ': Aufbewahrungsfrist (' + anFrist.dauer_monate + ' Monate ab Jahresende) läuft noch – ' + anImJahr.length + ' Zeile(n) übersprungen.');
      }
    } else {
      anImJahr.forEach(function (r) {
        var abgelaufen = anFrist.bezugspunkt === 'Ende Geschäftsjahr'
          ? anJahrAbgelaufen
          : (plusMonate(datumIso(r.datum), anFrist.dauer_monate) < heuteIso);
        if (abgelaufen && istLeer(r.inhalt) && istLeer(r.empfaenger)) ids.Anschreiben.push(positiveId(r.anschreiben_id));
        else uebersprungen.Anschreiben++;
      });
      if (uebersprungen.Anschreiben > 0) {
        hinweise.push('Anschreiben ' + j + ': ' + uebersprungen.Anschreiben + ' Zeile(n) sind noch nicht geleert oder noch in der Frist und werden übersprungen.');
      }
    }

    var sollFrist = aktiveFristFuer(fristen, 'Sollstellung', 120);
    var sollMonate = Math.max(120, sollFrist.dauer_monate);
    var sollAbgelaufen = plusMonate(j + '-12-31', sollMonate) < heuteIso;
    var sollImJahr = (daten.Sollstellung || []).filter(function (r) { return r && Number(r.jahr) === j && positiveId(r.sollstellung_id); });
    if (sollImJahr.length > 0) {
      if (!sollAbgelaufen) {
        uebersprungen.Sollstellung = sollImJahr.length;
        hinweise.push('Sollstellung ' + j + ': Jahr ist noch nicht älter als 10 Jahre (' + sollMonate + ' Monate ab Jahresende) – ' + sollImJahr.length + ' Zeile(n) übersprungen.');
      } else {
        var nichtAbgeschlossen = sollImJahr.filter(function (r) {
          return !ABGESCHLOSSENE_SOLLSTELLUNG[String(r.status || '').trim().toLowerCase()];
        });
        if (nichtAbgeschlossen.length > 0) {
          uebersprungen.Sollstellung = sollImJahr.length;
          hinweise.push('Sollstellung ' + j + ': ' + nichtAbgeschlossen.length + ' offene/gemahnte/strittige Posten – das Jahr wird nicht archiviert.');
        } else {
          sollImJahr.forEach(function (r) { ids.Sollstellung.push(positiveId(r.sollstellung_id)); });
        }
      }
    }

    TABS.forEach(function (t) { ids[t].sort(function (a, b) { return a - b; }); });
    var stats = {
      _Protokoll: tabStatistik(ids._Protokoll),
      Anschreiben: tabStatistik(ids.Anschreiben),
      Sollstellung: tabStatistik(ids.Sollstellung)
    };
    var quittung = baueQuittung(j, stats);
    return {
      jahr: j,
      heute: heuteIso,
      fehler: null,
      gesamt: quittung.gesamt,
      ids: ids,
      tabs: stats,
      uebersprungen: uebersprungen,
      hinweise: hinweise,
      quittung: quittung
    };
  }

  function csvFeld(v) {
    if (v === null || v === undefined) return '';
    var s;
    if (typeof v === 'object' && typeof v.toISOString === 'function' && !isNaN(v.getTime())) s = v.toISOString();
    else s = String(v);
    if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  /** Serialisiert Kopfzeile + Datenzeilen als RFC-4180 CSV. */
  function zuCsv(kopf, zeilen) {
    var aus = [kopf.map(csvFeld).join(',')];
    (zeilen || []).forEach(function (z) {
      aus.push(kopf.map(function (k, i) { return csvFeld(Array.isArray(z) ? z[i] : z[k]); }).join(','));
    });
    return aus.join('\r\n') + '\r\n';
  }

  /** Zählt die Datenzeilen (ohne Kopfzeile) in einer RFC-4180 CSV-Datei – auch bei Zeilenumbrüchen in Feldern. */
  function csvDatenZeilen(csvText) {
    var s = String(csvText || '');
    if (!s.trim()) return 0;
    var zeilen = 0, inAnf = false, hatZeichen = false;
    for (var i = 0; i < s.length; i++) {
      var c = s[i];
      if (inAnf) {
        if (c === '"') {
          if (s[i + 1] === '"') i++;
          else inAnf = false;
        }
      } else if (c === '"') {
        inAnf = true;
        hatZeichen = true;
      } else if (c === '\n') {
        if (hatZeichen) { zeilen++; hatZeichen = false; }
      } else if (c !== '\r') {
        hatZeichen = true;
      }
    }
    if (hatZeichen) zeilen++;
    return Math.max(0, zeilen - 1);
  }

  return {
    TABS: TABS,
    ID_SPALTE: ID_SPALTE,
    ORDNER_PRAEFIX: ORDNER_PRAEFIX,
    plan: plan,
    zuCsv: zuCsv,
    csvDatenZeilen: csvDatenZeilen
  };
})();

/** Liest einen Tab (readonly) als { kopf, objekte }. */
function archivTabLesen_(ss, tabName) {
  var sh = ss.getSheetByName(tabName);
  if (!sh) return { kopf: [], objekte: [] };
  var letzte = sh.getLastRow(), spalten = sh.getLastColumn();
  if (letzte < 1 || spalten < 1) return { kopf: [], objekte: [] };
  var werte = sh.getRange(1, 1, letzte, spalten).getValues();
  var kopf = werte[0].map(function (k) { return String(k).trim(); });
  var objekte = [];
  for (var i = 1; i < werte.length; i++) {
    var z = werte[i];
    if (z.every(function (v) { return v === '' || v === null || v === undefined; })) continue;
    var o = {};
    for (var c = 0; c < kopf.length; c++) o[kopf[c]] = z[c];
    objekte.push(o);
  }
  return { kopf: kopf, objekte: objekte };
}

/**
 * Schritt A der Jahresarchivierung (manuell im Apps-Script-Editor ausführen, z. B. jahresArchivErstellen(2019)).
 * Legt im geschützten Backup-Ordner „Mitgliederverwaltung Archiv <Jahr>“ an, kopiert die archivierbaren Zeilen
 * aus DB_ID (readonly), verifiziert die Zeilenzahlen und gibt die Quittung für Schritt B aus. Löscht NICHTS.
 */
function jahresArchivErstellen(jahr) {
  var e = backupEinstellungen_();
  var ordner = DriveApp.getFolderById(e.ordnerId);
  var access = String(ordner.getSharingAccess());
  if (BackupPlan.freigabeZuOffen(access)) {
    throw new Error('Der Backup-Ordner ist zu offen freigegeben (' + access + '). Archivierung abgebrochen – ' +
      'Freigabe auf „Eingeschränkt“ setzen (Sicherheitsregel A4/C3).');
  }
  var j = Number(jahr);
  if (!isFinite(j) || Math.floor(j) !== j || j < 2000 || j > 2100) {
    throw new Error('Bitte ein gültiges vierstelliges Jahr übergeben, z. B. jahresArchivErstellen(2019).');
  }
  var ordnerName = BackupArchiv.ORDNER_PRAEFIX + j;
  if (ordner.getFoldersByName(ordnerName).hasNext()) {
    throw new Error('Ein Archivordner „' + ordnerName + '“ existiert im Backup-Ordner bereits. Bitte prüfen und nicht überschreiben.');
  }

  var jetzt = backupJetzt_();
  var zwei = function (n) { return ('0' + n).slice(-2); };
  var heuteIso = jetzt.jahr + '-' + zwei(jetzt.monat) + '-' + zwei(jetzt.tag);

  var ss = SpreadsheetApp.openById(e.dbId);
  var gelesen = {};
  BackupArchiv.TABS.forEach(function (t) { gelesen[t] = archivTabLesen_(ss, t); });
  var fristen = archivTabLesen_(ss, 'Aufbewahrungsfrist').objekte;

  var daten = {};
  BackupArchiv.TABS.forEach(function (t) { daten[t] = gelesen[t].objekte; });
  var plan = BackupArchiv.plan(daten, j, heuteIso, fristen);
  if (plan.fehler) throw new Error(plan.fehler);

  if (plan.gesamt === 0) {
    console.log('Jahresarchiv ' + j + ': Keine archivierbaren Zeilen gefunden.\n' + (plan.hinweise.join('\n') || ''));
    return { erstellt: false, jahr: j, quittung: plan.quittung, hinweise: plan.hinweise };
  }

  var archivOrdner = ordner.createFolder(ordnerName);
  var verifiziert = {};
  BackupArchiv.TABS.forEach(function (t) {
    var zielIds = plan.ids[t];
    if (!zielIds.length) { verifiziert[t] = 0; return; }
    var gesucht = {};
    zielIds.forEach(function (id) { gesucht[String(id)] = true; });
    var idFeld = BackupArchiv.ID_SPALTE[t];
    var ausgewaehlt = gelesen[t].objekte.filter(function (o) { return gesucht[String(o[idFeld])]; });
    var csv = BackupArchiv.zuCsv(gelesen[t].kopf, ausgewaehlt);
    var datei = archivOrdner.createFile(t + '.csv', csv, 'text/csv');
    var geprueft = BackupArchiv.csvDatenZeilen(datei.getBlob().getDataAsString('UTF-8'));
    if (geprueft !== zielIds.length) {
      throw new Error('Verifikation fehlgeschlagen für ' + t + ': erwartet ' + zielIds.length + ' Zeilen, geschrieben ' + geprueft + '.');
    }
    verifiziert[t] = geprueft;
  });

  var meta = {
    jahr: j,
    erstellt_am: heuteIso + 'T' + zwei(jetzt.stunde) + ':' + zwei(jetzt.minute) + ':00',
    quittung: plan.quittung,
    verifiziert: verifiziert,
    uebersprungen: plan.uebersprungen,
    hinweise: plan.hinweise
  };
  archivOrdner.createFile('quittung.json', JSON.stringify(meta, null, 2), 'application/json');

  console.log(
    'Jahresarchiv „' + ordnerName + '“ erfolgreich erstellt und verifiziert (' + archivOrdner.getId() + ').\n' +
    'Quittung für Schritt B: ' + plan.quittung.code + '\n' +
    'Zeilen: _Protokoll=' + verifiziert._Protokoll + ', Anschreiben=' + verifiziert.Anschreiben + ', Sollstellung=' + verifiziert.Sollstellung +
    (plan.hinweise.length ? '\nHinweise:\n- ' + plan.hinweise.join('\n- ') : '')
  );
  return {
    erstellt: true,
    jahr: j,
    ordnerId: archivOrdner.getId(),
    ordnerName: ordnerName,
    quittung: plan.quittung,
    verifiziert: verifiziert,
    hinweise: plan.hinweise
  };
}
