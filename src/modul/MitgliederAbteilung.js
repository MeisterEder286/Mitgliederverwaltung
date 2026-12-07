/**
 * MitgliederAbteilung – Teilmodul von Mitglieder für Abteilungszugehörigkeiten, Exaktsuche und Funktionen.
 *
 * Zweck:      Entlastet src/modul/Mitglieder.js (Architektur-Maßnahme A-07) und kapselt die abteilungsbezogenen
 *             Schreib- und Suchfunktionen (Zugehörigkeit, Exaktsuche per Einmal-Token, Funktionshistorie).
 * Datenquelle: über Mitglieder._kern (Snapshot, DB, Protokoll).
 * Wer darf was: wird über Mitglieder bzw. Api.ausfuehren (zugehoerigkeit_bearbeiten, mitglied_suchen_exakt,
 *             funktion_bearbeiten) geprüft; pruefeAbteilung erzwingt die Abteilungsgrenze je Rolle (A-08).
 */
var MitgliederAbteilung = (function () {
  var EXAKTSUCHE_MAX = 15;
  var EXAKTSUCHE_MAX_TAG = 60;
  var TOKEN_DAUER_S = 300;

  function K() { return Mitglieder._kern; }
  function heute() { return DB.heute(); }
  function daten() { return K().daten(); }
  function leer(v) { return K().leer(v); }
  function name(m) { return K().name(m); }
  function falte(s) { return K().falte(s); }
  function istDatum(s) { return K().istDatum(s); }
  function finde(tab, feld, id) { return K().finde(tab, feld, id); }
  function mitglied(id) { return K().mitglied(id); }
  function zeitraeume(id, zusatz) { return K().zeitraeume(id, zusatz); }
  function typisiere(tab, obj) { return K().typisiere(tab, obj); }
  function feldfehler(liste) { return K().feldfehler(liste); }
  function pruefeSchema(tab, obj, teil) { return K().pruefeSchema(tab, obj, teil); }
  function pruefeAbteilung(ktx, abteilungId, aktion) { return K().pruefeAbteilung(ktx, abteilungId, aktion); }
  function antwort(ktx, aenderungen, protokoll, zusatz) { return K().antwort(ktx, aenderungen, protokoll, zusatz); }

  // ================================================================== Abteilungszugehörigkeit

  /** Prüft, ob eine Zuordnung ab `ab` möglich ist (wirft sonst). Liefert die vorhandene, beendete Zeile oder null. */
  function zugehoerigkeitPruefen(mitgliedId, abteilungId, ab) {
    var abt = finde('Abteilung', 'abteilung_id', abteilungId);
    if (!abt) feldfehler([{ feld: 'abteilung_id', meldung: 'Abteilung unbekannt.' }]);
    if (abt.aktiv === false) feldfehler([{ feld: 'abteilung_id', meldung: 'Die Abteilung ' + abt.bezeichnung + ' ruht.' }]);
    var vorhanden = (daten().Abteilungszugehoerigkeit || []).filter(function (a) {
      return a.mitglied_id === mitgliedId && a.abteilung_id === abteilungId;
    })[0];
    if (vorhanden && (!vorhanden.austrittsdatum || vorhanden.austrittsdatum > ab)) {
      throw Fehler.fachlich('Die Person ist der Abteilung ' + abt.bezeichnung + ' bereits zugeordnet.', [{ feld: 'abteilung_id', meldung: 'Bereits zugeordnet.' }]);
    }
    return vorhanden || null;
  }

  function zugehoerigkeitAnlegenOderReaktivieren(ktx, mitgliedId, abteilungId, status, ab, aenderungen, protokoll) {
    var vorhanden = zugehoerigkeitPruefen(mitgliedId, abteilungId, ab);
    if (vorhanden) {
      var r = DB.aktualisieren('Abteilungszugehoerigkeit', vorhanden.zugehoerigkeit_id,
        { austrittsdatum: null, status: status, eintrittsdatum: ab }, vorhanden.version || 0, ktx);
      aenderungen.push({ tab: 'Abteilungszugehoerigkeit', neu: r.neu });
      protokoll.push({ aktion: 'geändert', tabelle: 'Abteilungszugehoerigkeit', datensatz_id: vorhanden.zugehoerigkeit_id, kommentar: 'erneut zugeordnet ab ' + ab });
      return r.neu;
    }
    var z = DB.einfuegen('Abteilungszugehoerigkeit', { mitglied_id: mitgliedId, abteilung_id: abteilungId, status: status, eintrittsdatum: ab }, ktx);
    aenderungen.push({ tab: 'Abteilungszugehoerigkeit', neu: z });
    protokoll.push({ aktion: 'angelegt', tabelle: 'Abteilungszugehoerigkeit', datensatz_id: z.zugehoerigkeit_id });
    return z;
  }

  /** Zugehörigkeit neu (zugId leer) oder ändern (Status, Passnummer, Eintritt, Bemerkung). */
  function zugehoerigkeitSpeichern(ktx, zugId, version, werte) {
    werte = werte || {};
    return DB.mitSperre(function () {
      var aenderungen = [], protokoll = [];
      var felder = typisiere('Abteilungszugehoerigkeit', Rechte.erlaubteSchreibfelder(ktx, 'Abteilungszugehoerigkeit', werte));
      if (leer(zugId)) {
        var mid = Number(felder.mitglied_id), aid = Number(felder.abteilung_id);
        if (!mid || !aid) feldfehler([{ feld: 'abteilung_id', meldung: 'Abteilung: Angabe fehlt.' }]);
        Snapshot.pruefeMitglied(ktx, mid);
        pruefeAbteilung(ktx, aid);
        if (!Mitgliedschaft.laufenderZeitraum(zeitraeume(mid), heute()) && mitglied(mid).nur_funktionstraeger !== true) {
          throw Fehler.fachlich('Die Person ist kein Mitglied (keine laufende Mitgliedschaft).');
        }
        var status = felder.status || 'aktiv';
        if ((Schema.LISTEN.zugehoerigkeit || []).indexOf(status) < 0) feldfehler([{ feld: 'status', meldung: 'Status: aktiv oder passiv.' }]);
        var ab = istDatum(felder.eintrittsdatum) ? felder.eintrittsdatum : heute();
        var z = zugehoerigkeitAnlegenOderReaktivieren(ktx, mid, aid, status, ab, aenderungen, protokoll);
        if (!leer(felder.passnummer) || !leer(felder.bemerkung)) {
          var r0 = DB.aktualisieren('Abteilungszugehoerigkeit', z.zugehoerigkeit_id, { passnummer: felder.passnummer || null, bemerkung: felder.bemerkung || null }, z.version, ktx);
          aenderungen.push({ tab: 'Abteilungszugehoerigkeit', neu: r0.neu });
        }
        return antwort(ktx, aenderungen, protokoll);
      }
      var alt = finde('Abteilungszugehoerigkeit', 'zugehoerigkeit_id', zugId);
      if (!alt) throw Fehler.fachlich('Die Zugehörigkeit wurde nicht gefunden.');
      Snapshot.pruefeMitglied(ktx, alt.mitglied_id);
      pruefeAbteilung(ktx, alt.abteilung_id);
      delete felder.mitglied_id; delete felder.abteilung_id;   // Wechsel = beenden + neu
      pruefeSchema('Abteilungszugehoerigkeit', felder, true);
      var r = DB.aktualisieren('Abteilungszugehoerigkeit', zugId, felder, version, ktx);
      return antwort(ktx, [{ tab: 'Abteilungszugehoerigkeit', neu: r.neu }], Protokoll.ausDiff('Abteilungszugehoerigkeit', zugId, r.diff));
    });
  }

  function zugehoerigkeitBeenden(ktx, zugId, version, datum) {
    return DB.mitSperre(function () {
      var alt = finde('Abteilungszugehoerigkeit', 'zugehoerigkeit_id', zugId);
      if (!alt) throw Fehler.fachlich('Die Zugehörigkeit wurde nicht gefunden.');
      Snapshot.pruefeMitglied(ktx, alt.mitglied_id);
      pruefeAbteilung(ktx, alt.abteilung_id);
      var d = istDatum(datum) ? datum : heute();
      if (alt.eintrittsdatum && d < alt.eintrittsdatum) feldfehler([{ feld: 'austrittsdatum', meldung: 'Das Ende liegt vor dem Eintritt in die Abteilung.' }]);
      var r = DB.aktualisieren('Abteilungszugehoerigkeit', zugId, { austrittsdatum: d }, version, ktx);
      var protokoll = [{ aktion: 'beendet', tabelle: 'Abteilungszugehoerigkeit', datensatz_id: zugId, kommentar: 'zum ' + d }];
      var hinweise = ['Nur die Abteilung wurde beendet – die Vereinsmitgliedschaft bleibt bestehen.'];
      return antwort(ktx, [{ tab: 'Abteilungszugehoerigkeit', neu: r.neu }], protokoll, { hinweise: hinweise });
    });
  }

  // ================================================================== Exaktsuche (Abteilungsleiter)

  /**
   * Ratenbegrenzung je Benutzer (Stunde + Tag). Zählt UNTER der Sperre, damit parallele Aufrufe den Zähler nicht
   * umgehen können (Befund M3 der Sicherheitsprüfung).
   */
  function begrenze(ktx) {
    DB.mitSperre(function () {
      var c = CacheService.getScriptCache();
      var stunde = 'exaktsuche:h:' + String(ktx.email), tag = 'exaktsuche:t:' + String(ktx.email) + ':' + heute();
      var nh = Number(c.get(stunde) || 0), nt = Number(c.get(tag) || 0);
      if (nh >= EXAKTSUCHE_MAX || nt >= EXAKTSUCHE_MAX_TAG) throw Fehler.fachlich('Zu viele Suchen in kurzer Zeit. Bitte später erneut versuchen.');
      c.put(stunde, String(nh + 1), 3600);
      c.put(tag, String(nt + 1), 21600);
    });
  }

  /** Höchstens EIN Treffer, nur bei exakter Übereinstimmung, nur laufende Mitglieder. */
  function exaktTreffer(kriterien) {
    kriterien = kriterien || {};
    var nummer = leer(kriterien.mitgliedsnummer) ? null : String(kriterien.mitgliedsnummer).trim();
    var nachname = leer(kriterien.nachname) ? null : falte(kriterien.nachname);
    var geb = istDatum(kriterien.geburtsdatum) ? kriterien.geburtsdatum : null;
    // Immer ZWEI Merkmale (Befund H1/M3): Nummer + Nachname oder Nachname + Geburtsdatum. Die Nummer allein
    // ließe sich durchzählen und würde fremde Mitglieder nacheinander offenlegen.
    if (!nachname || !(nummer || geb)) {
      feldfehler([{ feld: 'nachname', meldung: 'Nachname und dazu Mitgliedsnummer oder Geburtsdatum angeben.' }]);
    }
    var h = heute();
    var kandidaten = (daten().Mitglied || []).filter(function (m) {
      if (m.anonymisiert === true || m.verarbeitung_eingeschraenkt === true || m.sterbedatum) return false;
      if (falte(m.nachname) !== nachname) return false;
      if (nummer && String(m.mitgliedsnummer) !== nummer) return false;
      return !geb || m.geburtsdatum === geb;
    }).filter(function (m) { return Mitgliedschaft.status(m, zeitraeume(m.mitglied_id), h) === 'aktiv'; });
    return kandidaten.length === 1 ? kandidaten[0] : null;
  }

  function sucheExakt(ktx, kriterien) {
    begrenze(ktx);
    var m = exaktTreffer(kriterien);
    Protokoll.schreibe(ktx, [{ aktion: 'eingesehen', tabelle: 'Mitglied', datensatz_id: m ? m.mitglied_id : '-', kommentar: 'Exaktsuche' + (m ? '' : ' ohne Treffer') }]);
    if (!m) return { treffer: null };
    // Einmal-Token statt ID: „Zuordnen“ ist nur für genau diesen Treffer, nur für diesen Benutzer und nur
    // kurze Zeit möglich (Befund H1 – vorher genügte die Nummer allein, ohne vorherige Suche).
    var token = Utilities.getUuid();
    CacheService.getScriptCache().put('exakttoken:' + String(ktx.email) + ':' + token, String(m.mitglied_id), TOKEN_DAUER_S);
    var eigene = (daten().Abteilungszugehoerigkeit || []).filter(function (a) {
      return a.mitglied_id === m.mitglied_id && (!a.austrittsdatum || a.austrittsdatum >= heute()) &&
        (Rechte.zeilenSicht(ktx).alle || (ktx.abteilungen || []).indexOf(a.abteilung_id) >= 0);
    }).map(function (a) { return a.abteilung_id; });
    return {
      treffer: {
        name: name(m), mitgliedsnummer: m.mitgliedsnummer,
        geburtsjahr: m.geburtsdatum ? Number(String(m.geburtsdatum).slice(0, 4)) : null,
        bereits_in: eigene,
        token: token
      }
    };
  }

  /** Zuordnen nur mit dem Einmal-Token aus einer vorangegangenen Exaktsuche desselben Benutzers. */
  function zuordnen(ktx, token, abteilungId, status) {
    return DB.mitSperre(function () {
      pruefeAbteilung(ktx, abteilungId);
      var c = CacheService.getScriptCache();
      var schluessel = 'exakttoken:' + String(ktx.email) + ':' + String(token || '');
      var id = typeof token === 'string' && token ? Number(c.get(schluessel)) : 0;
      if (!id) throw Fehler.fachlich('Bitte zuerst erneut suchen – der Treffer ist nicht mehr gültig.');
      c.remove(schluessel);
      var m = (daten().Mitglied || []).filter(function (x) { return x.mitglied_id === id; })[0];
      if (!m || Mitgliedschaft.status(m, zeitraeume(m.mitglied_id), heute()) !== 'aktiv') {
        throw Fehler.fachlich('Kein eindeutiger Treffer – bitte Angaben prüfen.');
      }
      var aenderungen = [], protokoll = [];
      zugehoerigkeitAnlegenOderReaktivieren(ktx, m.mitglied_id, Number(abteilungId), status === 'passiv' ? 'passiv' : 'aktiv', heute(), aenderungen, protokoll);
      return antwort(ktx, aenderungen, protokoll, { mitglied_id: m.mitglied_id });
    });
  }

  // ================================================================== Funktionen

  function funktionEintragen(ktx, werte) {
    werte = werte || {};
    return DB.mitSperre(function () {
      var felder = typisiere('Funktion', Rechte.erlaubteSchreibfelder(ktx, 'Funktion', werte));
      delete felder.bis; delete felder.beendigungsgrund;
      var mid = Number(felder.mitglied_id);
      if (!mid) feldfehler([{ feld: 'mitglied_id', meldung: 'Person: Angabe fehlt.' }]);
      Snapshot.pruefeMitglied(ktx, mid);
      var art = finde('Funktionsart', 'funktionsart_id', felder.funktionsart_id);
      var f = [];
      if (!art) f.push({ feld: 'funktionsart_id', meldung: 'Funktion: Angabe fehlt.' });
      else if (art.aktiv === false) f.push({ feld: 'funktionsart_id', meldung: 'Diese Funktionsart wird nicht mehr vergeben.' });
      if (!istDatum(felder.von)) f.push({ feld: 'von', meldung: 'Seit: Angabe fehlt.' });
      if (art && art.ebene === 'Verein' && !leer(felder.abteilung_id)) f.push({ feld: 'abteilung_id', meldung: 'Vereinsämter haben keine Abteilung.' });
      if (art && art.ebene === 'Abteilung' && leer(felder.abteilung_id)) f.push({ feld: 'abteilung_id', meldung: 'Abteilungsämter brauchen eine Abteilung.' });
      feldfehler(f);
      if (!Rechte.zeilenSichtFuerAktion(ktx, 'funktion_bearbeiten').alle) {
        if (art.ebene !== 'Abteilung') throw Fehler.keinZugriff();     // Vereinsämter nur Vorstand/Verwaltung
        pruefeAbteilung(ktx, felder.abteilung_id, 'funktion_bearbeiten');
      }
      if (leer(felder.abteilung_id)) felder.abteilung_id = null; else felder.abteilung_id = Number(felder.abteilung_id);
      felder.funktionsart_id = Number(felder.funktionsart_id);
      felder.mitglied_id = mid;
      pruefeSchema('Funktion', felder);
      // Gleiche Funktion (Art, Abteilung, Zusatz) läuft schon → keine zweite Zeile (z. B. Doppelklick); sonst
      // entstünden doppelte Funktionsehrungen (Ehrung eindeutig je funktion_id). Prüfregel funktion_doppelt.
      var zusatz = String(felder.zusatz || '').trim().toLowerCase();
      var doppelt = (daten().Funktion || []).filter(function (x) {
        return x.mitglied_id === mid && x.funktionsart_id === felder.funktionsart_id && (x.abteilung_id || null) === felder.abteilung_id &&
          String(x.zusatz || '').trim().toLowerCase() === zusatz && (!x.bis || x.bis >= felder.von);
      })[0];
      if (doppelt) {
        throw Fehler.fachlich('Diese Funktion ist für die Person bereits eingetragen (seit ' + doppelt.von + ').',
          [{ feld: 'funktionsart_id', meldung: 'Läuft bereits – ggf. die bestehende Funktion beenden oder einen Zusatz (Mannschaft) angeben.' }]);
      }
      var neu = DB.einfuegen('Funktion', felder, ktx);
      var a = antwort(ktx, [{ tab: 'Funktion', neu: neu }],
        [{ aktion: 'angelegt', tabelle: 'Funktion', datensatz_id: neu.funktion_id, kommentar: art.bezeichnung + (felder.zusatz ? ' ' + felder.zusatz : '') }]);
      a.hinweise = [];
      if (art.fz_pflichtig === true) {
        var ampel = SnapshotKern.fzAmpel(Snapshot.basis(), mid, heute());
        if (ampel !== 'gruen') a.hinweise.push('Für diese Funktion ist ein erweitertes Führungszeugnis nötig – ' + (ampel === 'gelb' ? 'die Wiedervorlage steht bald an.' : 'es liegt noch kein gültiges vor.') + ' Bitte im Bereich Nachweise erfassen.');
      }
      return a;
    });
  }

  function funktionBeenden(ktx, funktionId, version, werte) {
    werte = werte || {};
    return DB.mitSperre(function () {
      var alt = finde('Funktion', 'funktion_id', funktionId);
      if (!alt) throw Fehler.fachlich('Die Funktion wurde nicht gefunden.');
      Snapshot.pruefeMitglied(ktx, alt.mitglied_id);
      if (!Rechte.zeilenSichtFuerAktion(ktx, 'funktion_bearbeiten').alle) {
        if (leer(alt.abteilung_id)) throw Fehler.keinZugriff();
        pruefeAbteilung(ktx, alt.abteilung_id, 'funktion_bearbeiten');
      }
      var f = [];
      if (!istDatum(werte.bis)) f.push({ feld: 'bis', meldung: 'Bis: Angabe fehlt.' });
      else if (alt.von && werte.bis < alt.von) f.push({ feld: 'bis', meldung: 'Das Ende liegt vor dem Beginn (' + alt.von + ').' });
      feldfehler(f);
      var r = DB.aktualisieren('Funktion', funktionId, { bis: werte.bis, beendigungsgrund: leer(werte.beendigungsgrund) ? null : String(werte.beendigungsgrund) }, version, ktx);
      return antwort(ktx, [{ tab: 'Funktion', neu: r.neu }],
        [{ aktion: 'beendet', tabelle: 'Funktion', datensatz_id: funktionId, kommentar: 'bis ' + werte.bis + (werte.beendigungsgrund ? ', ' + werte.beendigungsgrund : '') }]);
    });
  }

  /** Funktionsdaten (Zusatz, bestellt am, Bemerkung) korrigieren – Art, Person und Abteilung bleiben. */
  function funktionAendern(ktx, funktionId, version, werte) {
    return DB.mitSperre(function () {
      var alt = finde('Funktion', 'funktion_id', funktionId);
      if (!alt) throw Fehler.fachlich('Die Funktion wurde nicht gefunden.');
      Snapshot.pruefeMitglied(ktx, alt.mitglied_id);
      if (!Rechte.zeilenSichtFuerAktion(ktx, 'funktion_bearbeiten').alle) {
        if (leer(alt.abteilung_id)) throw Fehler.keinZugriff();
        pruefeAbteilung(ktx, alt.abteilung_id, 'funktion_bearbeiten');
      }
      var felder = typisiere('Funktion', Rechte.erlaubteSchreibfelder(ktx, 'Funktion', werte || {}));
      ['mitglied_id', 'funktionsart_id', 'abteilung_id', 'bis', 'beendigungsgrund'].forEach(function (k) { delete felder[k]; });
      pruefeSchema('Funktion', felder, true);
      if (istDatum(felder.von) && alt.bis && felder.von > alt.bis) feldfehler([{ feld: 'von', meldung: 'Der Beginn liegt nach dem Ende.' }]);
      var r = DB.aktualisieren('Funktion', funktionId, felder, version, ktx);
      return antwort(ktx, [{ tab: 'Funktion', neu: r.neu }], Protokoll.ausDiff('Funktion', funktionId, r.diff));
    });
  }


  return {
    zugehoerigkeitPruefen: zugehoerigkeitPruefen,
    zugehoerigkeitAnlegenOderReaktivieren: zugehoerigkeitAnlegenOderReaktivieren,
    zugehoerigkeitSpeichern: zugehoerigkeitSpeichern,
    zugehoerigkeitBeenden: zugehoerigkeitBeenden,
    sucheExakt: sucheExakt,
    zuordnen: zuordnen,
    funktionEintragen: funktionEintragen,
    funktionBeenden: funktionBeenden,
    funktionAendern: funktionAendern
  };
})();
