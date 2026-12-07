/**
 * FinanzenLaeufe – Teilmodul von Finanzen für Sollstellungen, SEPA-Läufe, Klärliste, Tarifwechsel & Auswertungen.
 *
 * Zweck:      Entlastet src/modul/Finanzen.js (Architektur-Maßnahme A-07) und bündelt die periodischen Läufe
 *             (Sollstellung, SEPA pain.008, Tarifwechsel, Beitragsänderung, Buchhaltung, Rechnungen, Jahresübersicht).
 * Datenquelle: über Finanzen._kern (Snapshot, DB, Protokoll, Beitrag, Sollstellung, Sepa, Familie).
 * Wer darf was: wird über Finanzen bzw. Api.ausfuehren geprüft (sollstellung_bearbeiten, sepa_lauf, konto_lesen,
 *             stammdaten_bearbeiten, export).
 */
var FinanzenLaeufe = (function () {
  function K() { return Finanzen._kern; }
  function heute() { return DB.heute(); }
  function daten(b) { return K().daten(b); }
  function konfigWert(k, schluessel) { return K().konfigWert(k, schluessel); }
  function vierAugenAn(k) { return K().vierAugenAn(k); }
  function jahrPruefen(jahr, k) { return K().jahrPruefen(jahr, k); }
  function nachId(liste, feld) { return K().nachId(liste, feld); }
  function name(m) { return K().name(m); }
  function datumPruefen(iso, feld, titel) { return K().datumPruefen(iso, feld, titel); }
  function euro(n) { return K().euro(n); }
  function massenEinfuegen(tab, objekte, ktx) { return K().massenEinfuegen(tab, objekte, ktx); }
  function massenAktualisieren(tab, aenderungen, ktx) { return K().massenAktualisieren(tab, aenderungen, ktx); }
  function konto(ktx, kontoId, jahr) { return Finanzen.konto(ktx, kontoId, jahr); }

  // ================================================================== Sollstellungen

  function sollstellungPlanen(ktx, jahr) {
    var x = daten();
    jahr = jahrPruefen(jahr, x.konfig);
    var p = Sollstellungslauf.plane(x.daten, jahr, heute(), x.konfig);
    var konten = nachId(x.daten.Beitragskonto, 'beitragskonto_id');
    return {
      jahr: jahr, anzahl: p.neu.length, summe: p.summe, einzugsdatum: p.einzugsdatum, vorhanden: p.vorhanden.length,
      uebersprungen: p.uebersprungen,
      neu: p.neu.map(function (s) {
        var kt = konten[s.beitragskonto_id] || {};
        return { konto_id: s.beitragskonto_id, name: kt.kontoinhaber_name || '?', zahlweg: kt.zahlweg || null, betrag: s.soll_betrag, zusammensetzung: s.bemerkung };
      })
    };
  }

  function sollstellungAnlegen(ktx, jahr, erwarteteAnzahl) {
    return DB.mitSperre(function () {
      var x = daten();
      jahr = jahrPruefen(jahr, x.konfig);
      var p = Sollstellungslauf.plane(x.daten, jahr, heute(), x.konfig);
      if (erwarteteAnzahl !== null && erwarteteAnzahl !== undefined && p.neu.length !== Number(erwarteteAnzahl)) {
        throw Fehler.fachlich('Die Vorschau ist veraltet (' + erwarteteAnzahl + ' erwartet, jetzt ' + p.neu.length + ') – bitte Probelauf neu starten.');
      }
      if (!p.neu.length) throw Fehler.fachlich('Für ' + jahr + ' gibt es keine neuen Sollstellungen anzulegen.');
      var angelegt = massenEinfuegen('Sollstellung', p.neu, ktx);
      Protokoll.schreibe(ktx, [{
        aktion: 'angelegt', tabelle: 'Sollstellung', datensatz_id: String(jahr),
        kommentar: 'Jahreslauf ' + jahr + ': ' + angelegt.length + ' Sollstellungen, Summe ' + euro(p.summe)
      }]);
      var a = Snapshot.schreibe(ktx, angelegt.map(function (s) { return { tab: 'Sollstellung', neu: s }; }));
      a.anzahl = angelegt.length;
      a.summe = p.summe;
      return a;
    });
  }

  function sollstellungStatus(ktx, id, version, ereignis) {
    ereignis = ereignis || {};
    var felder = [];
    if ((ereignis.art === 'ruecklastschrift' || ereignis.art === 'storniert') && !String(ereignis.grund || '').trim()) {
      felder.push({ feld: 'grund', meldung: 'Bitte einen Grund angeben.' });
    }
    if (ereignis.datum !== undefined && ereignis.datum !== null && ereignis.datum !== '') {
      datumPruefen(ereignis.datum, 'datum', 'Datum');
    }
    if (felder.length) throw Fehler.fachlich('Bitte Eingaben prüfen.', felder);
    return DB.mitSperre(function () {
      var x = daten();
      var s = nachId(x.daten.Sollstellung, 'sollstellung_id')[id];
      if (!s) throw Fehler.fachlich('Die Sollstellung wurde nicht gefunden.');
      var aend = Sollstellungslauf.naechsterStatus(s, ereignis, x.konfig);
      var r = DB.aktualisieren('Sollstellung', id, aend, version, ktx);
      Protokoll.schreibe(ktx, Protokoll.ausDiff('Sollstellung', id, r.diff));
      return Snapshot.schreibe(ktx, [{ tab: 'Sollstellung', neu: r.neu }]);
    });
  }

  function sammelBezahlt(ktx, jahr, ids, datum) {
    var buchDatum = datumPruefen(datum, 'datum', 'Buchungsdatum') || heute();
    return DB.mitSperre(function () {
      var x = daten();
      jahr = jahrPruefen(jahr, x.konfig);
      var wahl = ids && ids.length ? {} : null;
      if (wahl) ids.forEach(function (i) { wahl[Number(i)] = true; });
      var aend = {}, summe = 0;
      (x.daten.Sollstellung || []).forEach(function (s) {
        if (s.jahr !== jahr || s.status !== 'offen') return;
        if (wahl ? !wahl[s.sollstellung_id] : !s.sepa_sequenz) return;
        var diff = Sollstellungslauf.naechsterStatus(s, { art: 'bezahlt', datum: buchDatum }, x.konfig);
        aend[s.sollstellung_id] = diff;
        summe += Number(diff.ist_betrag || 0);
      });
      var anzahl = Object.keys(aend).length;
      if (!anzahl) throw Fehler.fachlich('Keine offenen Sollstellungen für die Sammelbuchung gefunden.');
      var erg = massenAktualisieren('Sollstellung', aend, ktx);
      Protokoll.schreibe(ktx, [{
        aktion: 'geaendert', tabelle: 'Sollstellung', datensatz_id: String(jahr),
        kommentar: 'Sammelbuchung bezahlt ' + jahr + ': ' + anzahl + ' Posten, Summe ' + euro(summe)
      }]);
      var a = Snapshot.schreibe(ktx, erg.map(function (e) { return { tab: 'Sollstellung', neu: e.neu }; }));
      a.anzahl = anzahl;
      a.summe = Beitrag.runde(summe);
      return a;
    });
  }

  // ================================================================== SEPA

  function glaeubigerAusKonfig(k) {
    var adr = (konfigWert(k, 'verein_strasse') && konfigWert(k, 'verein_plz') && konfigWert(k, 'verein_ort')) ? {
      strasse: konfigWert(k, 'verein_strasse'),
      hausnummer: konfigWert(k, 'verein_hausnummer') || null,
      plz: konfigWert(k, 'verein_plz'),
      ort: konfigWert(k, 'verein_ort'),
      land: konfigWert(k, 'verein_land') || 'DE'
    } : null;
    return {
      name: konfigWert(k, 'verein_name'),
      iban: konfigWert(k, 'verein_iban'),
      bic: konfigWert(k, 'verein_bic') || null,
      glaeubigerId: konfigWert(k, 'verein_glaeubiger_id'),
      adresse: adr
    };
  }

  function hashText(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16);
  }

  function laufKennung(l) {
    var sig = l.posten.map(function (p) {
      return [p.sollstellung_id, p.konto, p.betrag, p.sequenz, p.iban, p.mandatsreferenz, p.mandatsdatum, p.einzugsdatum].join('|');
    }).join('\n');
    return l.anzahl + ' Posten · ' + euro(l.summe) + ' · #' + hashText(sig);
  }

  function sepaDaten(x, jahr, einzugsdatum, modus) {
    var k = x.konfig, h = heute();
    var kontenEcht = DB.lese(['Beitragskonto']).Beitragskonto || [];
    var dEcht = Object.assign({}, x.daten, { Beitragskonto: kontenEcht });
    var bereits = [];
    if (modus !== 'erneut') {
      var kontenMap = nachId(kontenEcht, 'beitragskonto_id');
      dEcht.Sollstellung = (x.daten.Sollstellung || []).map(function (s) {
        if (s.jahr === jahr && s.status === 'offen' && s.sepa_sequenz) {
          var kt = kontenMap[s.beitragskonto_id] || {};
          bereits.push({ sollstellung_id: s.sollstellung_id, konto_id: s.beitragskonto_id, name: kt.kontoinhaber_name || '?', grund: 'bereits in einer SEPA-Datei übermittelt', art: 'info' });
          return Object.assign({}, s, { status: '_uebersprungen' });
        }
        return s;
      });
    }
    var l = Sepa.lauf(dEcht, jahr, {
      heute: h, einzugsdatum: einzugsdatum || null, konfig: k,
      zweck: konfigWert(k, 'sepa_verwendungszweck') || undefined
    });
    l.ausgeschlossen = bereits.concat(l.ausgeschlossen);
    return { lauf: l, glaeubiger: glaeubigerAusKonfig(k), dEcht: dEcht };
  }

  function letzteFreigabe(jahr, kennung) {
    var prot = DB.lese(['_Protokoll'])._Protokoll || [];
    var freigabe = null;
    for (var i = prot.length - 1; i >= 0; i--) {
      var p = prot[i];
      if (p.tabelle === 'Sollstellung' && p.aktion === 'exportiert' && String(p.datensatz_id) === String(jahr) && /SEPA-Datei/.test(String(p.kommentar || ''))) {
        break;   // ältere Freigaben sind durch den Export verbraucht
      }
      if (p.tabelle === 'SEPA-Freigabe' && p.aktion === 'freigegeben' && String(p.datensatz_id) === String(jahr)) {
        freigabe = p;
        break;
      }
    }
    if (!freigabe) return { freigegeben: false, passt: false, von: null, am: null, kennung: null };
    return {
      freigegeben: true,
      passt: String(freigabe.kommentar || '') === String(kennung),
      von: freigabe.benutzer_email || null,
      am: freigabe.zeitpunkt || null,
      kennung: freigabe.kommentar || null
    };
  }

  function sepaProbelauf(ktx, jahr, einzugsdatum, modus) {
    var x = daten();
    jahr = jahrPruefen(jahr, x.konfig);
    einzugsdatum = datumPruefen(einzugsdatum, 'einzugsdatum', 'Einzugsdatum');
    var s = sepaDaten(x, jahr, einzugsdatum, modus);
    var l = s.lauf;
    var kennung = laufKennung(l);
    var jeSeq = {};
    l.posten.forEach(function (p) {
      var sq = jeSeq[p.sequenz] = jeSeq[p.sequenz] || { anzahl: 0, summe: 0 };
      sq.anzahl++; sq.summe = Beitrag.runde(sq.summe + p.betrag);
    });
    var warnungen = [];
    var ohneAdresse = l.posten.filter(function (p) { return !Sepa.adresseVollstaendig(p.adresse); }).length;
    if (ohneAdresse) warnungen.push(ohneAdresse + ' Zahler ohne vollständige Anschrift – die Adresse wird in der Datei weggelassen (mit der Hausbank klären, ob das zulässig ist).');
    var h = heute();
    var vergangen = l.posten.filter(function (p) { return p.einzugsdatum && p.einzugsdatum < h; }).length;
    if (vergangen) warnungen.push(vergangen + ' Lastschrift(en) mit Einzugsdatum in der Vergangenheit – für die Datei bitte ein neues Einzugsdatum angeben.');
    var mitAenderung = l.posten.filter(function (p) { return p.aenderung; }).length;
    if (mitAenderung) warnungen.push(mitAenderung + ' Lastschrift(en) mit Mandatsänderung (Konto- oder Bankwechsel seit dem letzten Einzug) – wird in der Datei gemeldet.');
    var glFehler = Sepa.pruefeFuerDatei(l.posten.length ? l : { posten: [{ betrag: 1, einzugsdatum: '2000-01-01', mandatsreferenz: 'X', konto: 0 }] }, s.glaeubiger)
      .filter(function (t) { return !/^Konto /.test(t); });
    var nachzuegler = Sollstellungslauf.plane(x.daten, jahr, h, x.konfig).neu.length;
    var va = vierAugenAn(x.konfig);
    var fr = va ? letzteFreigabe(jahr, kennung) : { freigegeben: false, passt: false, von: null, am: null, kennung: null };
    fr.erforderlich = va;
    return {
      jahr: jahr, anzahl: l.anzahl, summe: l.summe, kennung: kennung,
      je_sequenz: jeSeq,
      warnungen: warnungen,
      vier_augen: va,
      glaeubiger_fehler: glFehler,
      nachzuegler_ohne_sollstellung: nachzuegler,
      modus: modus === 'erneut' ? 'erneut' : 'neu',
      ausgeschlossen: l.ausgeschlossen,
      freigabe: fr,
      posten: Sepa.kontrollliste(l)
    };
  }

  function sepaFreigeben(ktx, jahr, einzugsdatum, modus) {
    return DB.mitSperre(function () {
      var x = daten();
      jahr = jahrPruefen(jahr, x.konfig);
      einzugsdatum = datumPruefen(einzugsdatum, 'einzugsdatum', 'Einzugsdatum');
      var s = sepaDaten(x, jahr, einzugsdatum, modus);
      var glFehler = Sepa.pruefeFuerDatei(s.lauf, s.glaeubiger, heute());
      if (glFehler.length) throw Fehler.fachlich(glFehler.join(' '));
      var kennung = laufKennung(s.lauf);
      Protokoll.schreibe(ktx, [{
        aktion: 'freigegeben', tabelle: 'SEPA-Freigabe', datensatz_id: String(jahr), kommentar: kennung
      }]);
      return { jahr: jahr, kennung: kennung, von: ktx.email };
    });
  }

  function sepaXml(ktx, jahr, einzugsdatum, modus) {
    return DB.mitSperre(function () {
      var x = daten();
      jahr = jahrPruefen(jahr, x.konfig);
      einzugsdatum = datumPruefen(einzugsdatum, 'einzugsdatum', 'Einzugsdatum');
      var s = sepaDaten(x, jahr, einzugsdatum, modus);
      var l = s.lauf;
      var kennung = laufKennung(l);
      var erg = Sepa.xml(l, s.glaeubiger, { heute: heute() });
      if (!erg.ok) throw Fehler.fachlich(erg.fehler.join(' '));
      if (vierAugenAn(x.konfig)) {
        var fr = letzteFreigabe(jahr, kennung);
        if (!fr.freigegeben) throw Fehler.fachlich('Vier-Augen-Prinzip: Der Probelauf muss zuerst von einer zweiten Person freigegeben werden.');
        if (!fr.passt) throw Fehler.fachlich('Der SEPA-Lauf hat sich seit der Freigabe geändert – bitte erneut prüfen und freigeben.');
        if (String(fr.von || '').toLowerCase() === String(ktx.email || '').toLowerCase()) {
          throw Fehler.fachlich('Vier-Augen-Prinzip: Die Freigabe muss von einer ANDEREN Person erfolgen.');
        }
      }
      var aend = {};
      l.posten.forEach(function (p) {
        aend[p.sollstellung_id] = { sepa_sequenz: p.sequenz, einzugsdatum: p.einzugsdatum };
      });
      var akt = massenAktualisieren('Sollstellung', aend, ktx);
      Protokoll.schreibe(ktx, [{
        aktion: 'exportiert', tabelle: 'Sollstellung', datensatz_id: String(jahr),
        kommentar: 'SEPA-Datei ' + erg.dateiname + ': ' + erg.anzahl + ' Lastschriften, Summe ' + euro(erg.summe)
      }]);
      var a = Snapshot.schreibe(ktx, akt.map(function (e) { return { tab: 'Sollstellung', neu: e.neu }; }));
      a.xml = erg.xml;
      a.dateiname = erg.dateiname;
      a.anzahl = erg.anzahl;
      a.summe = erg.summe;
      a.msgId = erg.msgId;
      return a;
    });
  }

  // ================================================================== Klärliste, Tarifwechsel, Beitragsänderung

  function klaerliste(ktx, jahr) {
    var x = daten();
    jahr = jahrPruefen(jahr, x.konfig);
    return Beitrag.mitIndex(x.daten, function () {
      return Beitrag.klaerliste(x.daten, jahr, heute(), { konfig: x.konfig });
    });
  }

  function tarifwechsel(ktx, jahr) {
    var x = daten();
    jahr = jahrPruefen(jahr, x.konfig);
    return Beitrag.mitIndex(x.daten, function () {
      return Beitrag.tarifwechsel(x.daten, jahr, { konfig: x.konfig });
    });
  }

  function tarifwechselUebernehmen(ktx, jahr, mitgliedIds) {
    if (!Array.isArray(mitgliedIds) || !mitgliedIds.length) throw Fehler.fachlich('Bitte mindestens einen Tarifwechsel auswählen.');
    return DB.mitSperre(function () {
      var x = daten();
      jahr = jahrPruefen(jahr, x.konfig);
      var wahl = {};
      mitgliedIds.forEach(function (id) { wahl[Number(id)] = true; });
      var vorschlaege = Beitrag.mitIndex(x.daten, function () {
        return Beitrag.tarifwechsel(x.daten, jahr, { konfig: x.konfig });
      }).filter(function (v) { return wahl[v.mitglied_id] && v.nach; });
      if (!vorschlaege.length) throw Fehler.fachlich('Keine gültigen Tarifwechsel ausgewählt.');
      var aend = {}, prot = [];
      vorschlaege.forEach(function (v) {
        aend[v.verhaeltnis_id] = { beitragsart_id: v.nach };
        prot.push({
          aktion: 'geaendert', tabelle: 'Beitragsverhaeltnis', datensatz_id: v.verhaeltnis_id,
          feld: 'beitragsart_id', alt_wert: String(v.von), neu_wert: String(v.nach),
          kommentar: 'Tarifwechsel ' + jahr + ': ' + v.name + ' (' + v.von_bezeichnung + ' → ' + v.nach_bezeichnung + ')'
        });
      });
      var erg = massenAktualisieren('Beitragsverhaeltnis', aend, ktx);
      Protokoll.schreibe(ktx, prot);
      var a = Snapshot.schreibe(ktx, erg.map(function (e) { return { tab: 'Beitragsverhaeltnis', neu: e.neu }; }));
      a.anzahl = erg.length;
      return a;
    });
  }

  function beitragsaenderungVorschau(ktx, jahr, eingabe) {
    var x = daten();
    jahr = jahrPruefen(jahr, x.konfig);
    var r = Beitrag.beitragsaenderung(x.daten, jahr, eingabe, { konfig: x.konfig });
    delete r.aenderungen;
    return r;
  }

  function beitragsaenderungUebernehmen(ktx, jahr, eingabe) {
    return DB.mitSperre(function () {
      var x = daten();
      jahr = jahrPruefen(jahr, x.konfig);
      var r = Beitrag.beitragsaenderung(x.daten, jahr, eingabe, { konfig: x.konfig });
      if (r.fehler.length) throw Fehler.fachlich(r.fehler.join(' '));
      var artAend = r.aenderungen.Beitragsart || {};
      var ids = Object.keys(artAend);
      if (!ids.length) throw Fehler.fachlich('Es wurden keine Beträge geändert.');
      var erg = massenAktualisieren('Beitragsart', artAend, ktx);
      var prot = [];
      erg.forEach(function (e) {
        prot = prot.concat(Protokoll.ausDiff('Beitragsart', e.neu.beitragsart_id, e.diff).map(function (p) {
          p.kommentar = 'Beitragsänderung ab ' + jahr;
          return p;
        }));
      });
      Protokoll.schreibe(ktx, prot);
      var a = Snapshot.schreibe(ktx, erg.map(function (e) { return { tab: 'Beitragsart', neu: e.neu }; }));
      a.jahr = jahr;
      a.anzahl = erg.length;
      a.arten = r.arten;
      a.konten = r.konten;
      a.summe_alt = r.summe_alt;
      a.summe_neu = r.summe_neu;
      return a;
    });
  }

  // ================================================================== Auswertungen & Exporte

  function buchhaltung(ktx, jahr) {
    var x = daten();
    jahr = jahrPruefen(jahr, x.konfig);
    var konten = nachId(x.daten.Beitragskonto, 'beitragskonto_id');
    var zeilen = (x.daten.Sollstellung || []).filter(function (s) { return s.jahr === jahr; }).map(function (s) {
      var kt = konten[s.beitragskonto_id] || {};
      return {
        sollstellung_id: s.sollstellung_id, konto: s.beitragskonto_id,
        inhaber: kt.kontoinhaber_name || '?', zahlweg: kt.zahlweg || null,
        jahr: s.jahr, soll_betrag: s.soll_betrag, ist_betrag: s.ist_betrag, gebuehr: s.gebuehr,
        status: s.status, sepa_sequenz: s.sepa_sequenz, einzugsdatum: s.einzugsdatum,
        buchungsdatum: s.buchungsdatum, mahnstufe: s.mahnstufe,
        ruecklastschrift_grund: s.ruecklastschrift_grund, bemerkung: s.bemerkung
      };
    }).sort(function (a, b) { return a.konto - b.konto; });
    Protokoll.schreibe(ktx, [{
      aktion: 'exportiert', tabelle: 'Sollstellung', datensatz_id: String(jahr),
      kommentar: 'Buchhaltungsexport ' + jahr + ': ' + zeilen.length + ' Zeilen'
    }]);
    return { jahr: jahr, zeilen: zeilen };
  }

  function exportVermerken(ktx, liste, anzahl) {
    return Protokoll.exportVermerken(ktx, 'Finanzen', liste, anzahl);
  }

  function rechnungen(ktx, jahr) {
    var x = daten();
    jahr = jahrPruefen(jahr, x.konfig);
    var konten = nachId(x.daten.Beitragskonto, 'beitragskonto_id');
    return Beitrag.mitIndex(x.daten, function () {
      return (x.daten.Sollstellung || []).filter(function (s) {
        if (s.jahr !== jahr || s.status === 'bezahlt' || s.status === 'storniert') return false;
        var kt = konten[s.beitragskonto_id];
        return kt && kt.zahlweg !== 'Lastschrift';
      }).map(function (s) {
        var kt = konten[s.beitragskonto_id] || {};
        var offen = Beitrag.runde(Math.max(0, Number(s.soll_betrag || 0) + Number(s.gebuehr || 0) - Number(s.ist_betrag || 0)));
        return {
          sollstellung_id: s.sollstellung_id, beitragskonto_id: s.beitragskonto_id,
          kontoinhaber: kt.kontoinhaber_name || '?', zahlweg: kt.zahlweg || null,
          adresse: Beitrag.zahleradresse(kt, x.daten),
          soll_betrag: s.soll_betrag, ist_betrag: s.ist_betrag, gebuehr: s.gebuehr, offen: offen,
          status: s.status, einzugsdatum: s.einzugsdatum, bemerkung: s.bemerkung
        };
      }).sort(function (a, b) { return a.beitragskonto_id - b.beitragskonto_id; });
    });
  }

  function jahresuebersicht(ktx) {
    var soll = DB.lese(['Sollstellung']).Sollstellung || [];
    return { jahre: Familie.jahressummen(soll) };
  }

  return {
    sollstellungPlanen: sollstellungPlanen,
    sollstellungAnlegen: sollstellungAnlegen,
    sollstellungStatus: sollstellungStatus,
    sammelBezahlt: sammelBezahlt,
    sepaProbelauf: sepaProbelauf,
    sepaFreigeben: sepaFreigeben,
    sepaXml: sepaXml,
    klaerliste: klaerliste,
    tarifwechsel: tarifwechsel,
    tarifwechselUebernehmen: tarifwechselUebernehmen,
    beitragsaenderungVorschau: beitragsaenderungVorschau,
    beitragsaenderungUebernehmen: beitragsaenderungUebernehmen,
    buchhaltung: buchhaltung,
    exportVermerken: exportVermerken,
    rechnungen: rechnungen,
    jahresuebersicht: jahresuebersicht
  };
})();
