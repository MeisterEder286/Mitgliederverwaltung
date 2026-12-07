/**
 * Archiv – reine Auswahl-, Prüf-, Quittungs- und Kapazitätslogik für die Jahresarchivierung (A-10).
 *
 * Zweck:      Ermittelt deterministisch und Dry-Run-fähig, welche Zeilen eines abgeschlossenen Kalenderjahres
 *             aus _Protokoll, Anschreiben und Sollstellung archiviert und danach aus der Produktiv-DB entfernt
 *             werden dürfen; erzeugt eine deterministische Quittung (Jahr, Anzahl je Tab, min/max IDs) für den
 *             Abgleich zwischen Schritt A (backup/Archiv.js) und Schritt B (src/modul/Datenschutz.js);
 *             berechnet die Kapazitäts- und Wachstumsübersicht für Verwaltung → System.
 * Datenquelle: Reine Objekte/Zeilenlisten (keine GAS-Dienste, 100 % in Node testbar).
 * Wer darf was: Keine Rechteprüfung hier; aufgerufen aus Verwaltung (konfig_aendern) bzw. Datenschutz
 *             (datenschutz_bearbeiten).
 * Besonderheiten:
 *   - _Protokoll: nur Zeilen aus dem Zieljahr mit gesetztem bereinigt_am und geleerten alt_wert/neu_wert.
 *   - Anschreiben: nur Zeilen aus dem Zieljahr nach Ablauf der Aufbewahrungsfrist (Standard 72 Monate ab
 *     Ende Geschäftsjahr) mit geleertem inhalt und empfaenger.
 *   - Sollstellung: nur abgeschlossene Jahre älter als 10 Jahre (mind. 120 Monate ab Ende Geschäftsjahr)
 *     ohne offene/gemahnte/strittige Posten (nur bezahlt oder storniert).
 *   - Selbstständig ohne Abhängigkeit von anderen src/lib-Modulen, damit backup/Archiv.js dieselbe Logik
 *     1:1 abbilden kann.
 */
var Archiv = (function () {
  var TABS = ['_Protokoll', 'Anschreiben', 'Sollstellung'];
  var ID_SPALTE = {
    _Protokoll: 'protokoll_id',
    Anschreiben: 'anschreiben_id',
    Sollstellung: 'sollstellung_id'
  };
  var ABGESCHLOSSENE_SOLLSTELLUNG = { bezahlt: true, storniert: true };
  var SHEETS_ZELLEN_LIMIT = 10000000;
  var SCHWELLEN = {
    _Protokoll: 30000,
    Anschreiben: 20000,
    Sollstellung: 30000,
    zellen_hinweis_prozent: 50,
    zellen_warnung_prozent: 70
  };

  function istLeer(v) {
    return v === null || v === undefined || String(v).trim() === '';
  }

  function zwei(n) { return ('0' + n).slice(-2); }

  /** Wandelt ISO-Text, deutsches Datum, Date-Objekt oder Sheets-Seriennummer in 'JJJJ-MM-TT' (oder null). */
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

  /** Addiert `monate` zu einem ISO-Datum 'JJJJ-MM-TT' (Monatsende wird sauber gekappt). */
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

  /** Deterministische 32-Bit FNV-1a Prüfsumme als 8-stellige Großbuchstaben-Hexzahl (identisch in GAS & Node). */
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

  /** Erzeugt eine deterministische Quittung aus Jahr, Anzahl je Tab und min/max IDs. */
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

  /** Prüft, ob die eingegebene Quittung exakt zum erwarteten Archiv-Plan passt. */
  function quittungPruefen(erwartet, eingabe) {
    if (!erwartet || !erwartet.code || !(erwartet.gesamt > 0)) return false;
    return String(eingabe || '').trim().toUpperCase() === String(erwartet.code).toUpperCase();
  }

  /**
   * Erstellt den Dry-Run-Plan für ein abzuschließendes Kalenderjahr.
   * @param daten   { _Protokoll: [...], Anschreiben: [...], Sollstellung: [...] }
   * @param jahr    4-stellige Jahreszahl
   * @param heute   'JJJJ-MM-TT'
   * @param fristen Zeilen aus Aufbewahrungsfrist (optional)
   */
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

    // 1. _Protokoll: nur Zeilen aus dem Zieljahr, bereits nach Frist bereinigt (bereinigt_am gesetzt, alt_wert/neu_wert leer)
    (daten._Protokoll || []).forEach(function (r) {
      if (!r || jahrAusDatum(r.zeitpunkt) !== j) return;
      var id = positiveId(r.protokoll_id);
      if (!id) return;
      if (!istLeer(r.bereinigt_am) && istLeer(r.alt_wert) && istLeer(r.neu_wert)) {
        ids._Protokoll.push(id);
      } else {
        uebersprungen._Protokoll++;
      }
    });
    if (uebersprungen._Protokoll > 0) {
      hinweise.push('_Protokoll ' + j + ': ' + uebersprungen._Protokoll + ' Zeile(n) sind noch nicht bereinigt und werden übersprungen.');
    }

    // 2. Anschreiben: nur Zeilen aus dem Zieljahr nach Ablauf der Aufbewahrungsfrist mit geleertem inhalt & empfaenger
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
        if (abgelaufen && istLeer(r.inhalt) && istLeer(r.empfaenger)) {
          ids.Anschreiben.push(positiveId(r.anschreiben_id));
        } else {
          uebersprungen.Anschreiben++;
        }
      });
      if (uebersprungen.Anschreiben > 0) {
        hinweise.push('Anschreiben ' + j + ': ' + uebersprungen.Anschreiben + ' Zeile(n) sind noch nicht geleert oder noch in der Frist und werden übersprungen.');
      }
    }

    // 3. Sollstellung: nur abgeschlossene Jahre älter als 10 Jahre ohne offene/gemahnte Posten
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

  /**
   * Kapazitäts- & Wachstums-Übersicht für Verwaltung → System.
   * @param zeilen         { Tabname: Zeilenzahl }
   * @param schemaTabellen Schema.TABELLEN (für Spaltenzahlen je Tab)
   */
  function kapazitaet(zeilen, schemaTabellen) {
    zeilen = zeilen || {};
    var zellenGesamt = 0;
    Object.keys(zeilen).forEach(function (t) {
      var n = Number(zeilen[t]);
      if (!(n >= 0)) return;
      var sp = schemaTabellen && schemaTabellen[t] && schemaTabellen[t].spalten ? schemaTabellen[t].spalten.length : 10;
      zellenGesamt += (n + 1) * sp;
    });
    var prozent = Math.round((zellenGesamt / SHEETS_ZELLEN_LIMIT) * 10000) / 100;
    var kern = {
      _Protokoll: Number(zeilen._Protokoll) || 0,
      Anschreiben: Number(zeilen.Anschreiben) || 0,
      Sollstellung: Number(zeilen.Sollstellung) || 0,
      Mitglied: Number(zeilen.Mitglied) || 0
    };
    var hinweise = [];
    if (kern._Protokoll > SCHWELLEN._Protokoll) {
      hinweise.push({ art: 'warnung', text: 'Das Änderungsprotokoll (_Protokoll) hat ' + kern._Protokoll + ' Zeilen (Schwelle: ' + SCHWELLEN._Protokoll + ') – bitte Jahresarchivierung vorbereiten (docs/BETRIEB.md).' });
    }
    if (kern.Anschreiben > SCHWELLEN.Anschreiben) {
      hinweise.push({ art: 'hinweis', text: 'Der Tab Anschreiben hat ' + kern.Anschreiben + ' Zeilen (Schwelle: ' + SCHWELLEN.Anschreiben + ') – geleerte Altjahrgänge können archiviert werden.' });
    }
    if (kern.Sollstellung > SCHWELLEN.Sollstellung) {
      hinweise.push({ art: 'hinweis', text: 'Der Tab Sollstellung hat ' + kern.Sollstellung + ' Zeilen (Schwelle: ' + SCHWELLEN.Sollstellung + ') – abgeschlossene Jahre älter als 10 Jahre können archiviert werden.' });
    }
    if (prozent >= SCHWELLEN.zellen_warnung_prozent) {
      hinweise.push({ art: 'warnung', text: 'Geschätzte Gesamtzellenzahl erreicht ' + prozent + ' % des Google-Sheets-Limits (10 Mio. Zellen) – Jahresarchivierung dringend empfohlen.' });
    } else if (prozent >= SCHWELLEN.zellen_hinweis_prozent) {
      hinweise.push({ art: 'hinweis', text: 'Geschätzte Gesamtzellenzahl liegt bei ' + prozent + ' % des Google-Sheets-Limits (10 Mio. Zellen) – Jahresarchivierung einplanen.' });
    }
    return {
      kern: kern,
      zellen_gesamt: zellenGesamt,
      zellen_limit: SHEETS_ZELLEN_LIMIT,
      zellen_prozent: prozent,
      schwellen: SCHWELLEN,
      hinweise: hinweise
    };
  }

  return {
    TABS: TABS,
    ID_SPALTE: ID_SPALTE,
    SHEETS_ZELLEN_LIMIT: SHEETS_ZELLEN_LIMIT,
    SCHWELLEN: SCHWELLEN,
    datumIso: datumIso,
    jahrAusDatum: jahrAusDatum,
    plusMonate: plusMonate,
    plan: plan,
    baueQuittung: baueQuittung,
    quittungPruefen: quittungPruefen,
    kapazitaet: kapazitaet
  };
})();
