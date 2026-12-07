/**
 * Familie (Servermodul) – Familienübersicht, Ausscheider aus dem Familienbeitrag, Umstellung auf Einzelbeitrag,
 * Ausbildungsangaben, Zahlungshistorie je Person/Konto.
 *
 * Zweck:      Johanns Wunsch: „Bezahlhistorie, Umstellung auf Einzelbeitrag, wenn nicht mehr zugehörig zur Familie,
 *             Übersicht wer rausfällt bzw. Verlängerung wegen Studium mit prognostiziertem Studiumende.“
 *             Ersetzt die Access-Abfrage „FamilienF“. Rechenlogik in src/lib/familie.js (rein, getestet).
 * Datenquelle: Snapshot-Basis (Beitragsverhaeltnis, Beitragszuordnung, Beitragskonto, Sollstellung …).
 * Wer darf was: Lesen mit konto_lesen (Vorstand, Mitgliederverwaltung, Kasse – Zeilensicht „alle“);
 *             Umstellen und Ausbildung erfassen mit mitglied_bearbeiten. Zeilenschutz über Snapshot.pruefeMitglied.
 * Besonderheiten:
 *   - Umstellung als EINE Sammelaktion unter einer Sperre (alte Beitragszuordnung zum Vortag beenden, neues
 *     Einzel-Beitragsverhältnis + Zuordnung ab Stichtag anlegen).
 *   - Zahlungshistorie ermittelt frühere und aktuelle Konten & Verhältnisse direkt aus Beitragszuordnung +
 *     Beitragsverhaeltnis (zeitraumgenau, ohne Protokollsuche).
 */
var FamilieModul = (function () {

  function heute() { return DB.heute(); }

  function daten() {
    var b = Snapshot.basis();
    var d = {};
    Object.keys(b.tabs).forEach(function (t) { d[t] = b.tabs[t]; });
    return { daten: d, konfig: b.konfig || {} };
  }

  function jahrPruefen(jahr, k) {
    var j = Number(jahr || k.beitragsjahr || heute().slice(0, 4));
    if (!(j >= 2000 && j <= 2100) || Math.floor(j) !== j) throw Fehler.fachlich('Bitte ein gültiges Jahr angeben.');
    return j;
  }

  function name(m) { return Beitrag.name(m); }

  function nachId(liste, feld) {
    var m = {};
    (liste || []).forEach(function (z) { m[z[feld]] = z; });
    return m;
  }

  /** Liste „Anschreiben vorbereiten“ für die Übergabe an die Korrespondenz-Ansicht. */
  function anschreibenListe(eintraege) {
    var umstellen = eintraege.filter(function (x) { return x.ergebnis === 'faellt_raus'; }).map(function (x) { return x.mitglied_id; });
    var nachweis = eintraege.filter(function (x) { return x.nachweis_faellig; }).map(function (x) { return x.mitglied_id; });
    var aus = [];
    if (umstellen.length) aus.push({ anlass: 'Umstellung Einzelbeitrag', mitglied_ids: umstellen });
    if (nachweis.length) aus.push({ anlass: 'Ausbildungsnachweis anfordern', mitglied_ids: nachweis });
    return aus;
  }

  // ================================================================== Lesen

  /** Alle Kombi-Beitragsverhältnisse (Familie / Ehegatten) mit Personen, expliziten Rollen, Alter und Bewertung. */
  function uebersicht(ktx, jahr) {
    var x = daten();
    jahr = jahrPruefen(jahr, x.konfig);
    var r = Familie.ausscheider(x.daten, jahr, x.konfig, heute());
    var je = {};
    r.eintraege.forEach(function (e) { (je[e.verhaeltnis_id] = je[e.verhaeltnis_id] || []).push(e); });
    var vMap = nachId(x.daten.Beitragsverhaeltnis, 'verhaeltnis_id');
    var artMap = nachId(x.daten.Beitragsart, 'beitragsart_id');
    var kontoMap = nachId(x.daten.Beitragskonto, 'beitragskonto_id');
    var bekannt = {};
    r.verhaeltnisse.forEach(function (v) {
      bekannt[v.id] = true;
      var roh = vMap[v.id] || {};
      v.personen = je[v.id] || [];
      v.aktiv = true;
      v.gueltig_von = roh.gueltig_von || null;
      v.gueltig_bis = roh.gueltig_bis || null;
      v.version = roh.version || 0;
    });
    // auch Kombi-Verhältnisse ohne aktive Mitglieder am Stichtag (zur Kontrolle)
    (x.daten.Beitragsverhaeltnis || []).forEach(function (v) {
      if (bekannt[v.verhaeltnis_id]) return;
      var art = v.beitragsart_id ? artMap[v.beitragsart_id] : null;
      if (!art || !Beitrag.istKombi(art)) return;
      var konto = v.beitragskonto_id ? kontoMap[v.beitragskonto_id] || null : null;
      var aktiv = Beitrag.giltAm(v, r.stichtag);
      r.verhaeltnisse.push({
        id: v.verhaeltnis_id, bezeichnung: v.bezeichnung || art.bezeichnung, tarif_name: art.bezeichnung, typ: art.typ,
        betrag: Beitrag.verhaeltnisBetrag(v, art, r.stichtag),
        sonderbetrag: v.sonderbetrag === null || v.sonderbetrag === undefined || v.sonderbetrag === '' ? null : Number(v.sonderbetrag),
        konto_id: konto ? konto.beitragskonto_id : null, kontoinhaber: konto ? konto.kontoinhaber_name : null,
        gueltig_von: v.gueltig_von || null, gueltig_bis: v.gueltig_bis || null, version: v.version || 0,
        mitglieder: [], personen: [], aktiv: aktiv,
        hinweis: aktiv ? 'keine aktiven Mitglieder am Stichtag' : 'beendet / nicht gültig am Stichtag'
      });
    });
    r.verhaeltnisse.sort(function (a, b) { return (b.aktiv ? 1 : 0) - (a.aktiv ? 1 : 0) || String(a.bezeichnung).localeCompare(String(b.bezeichnung)); });
    return { jahr: jahr, stichtag: r.stichtag, verhaeltnisse: r.verhaeltnisse, einstellungen: Familie.einstellungen(x.konfig) };
  }

  /** Ausscheider des Jahres + Prognose für die Folgejahre + Anschreiben-Liste. */
  function ausscheider(ktx, jahr, jahreVoraus) {
    var x = daten();
    jahr = jahrPruefen(jahr, x.konfig);
    var n = Math.max(1, Math.min(10, Number(jahreVoraus) || 5));
    var h = heute();
    var r = Familie.ausscheider(x.daten, jahr, x.konfig, h);
    var relevant = r.eintraege.filter(function (e) { return e.rolle === 'kind' || e.ergebnis !== 'bleibt'; });
    return {
      jahr: jahr, stichtag: r.stichtag, einstellungen: Familie.einstellungen(x.konfig),
      eintraege: relevant,
      prognose: Familie.prognose(x.daten, jahr, n, x.konfig, h),
      anschreiben: anschreibenListe(relevant),
      beitragsarten: (x.daten.Beitragsart || []).filter(function (a) { return a.aktiv !== false && !Beitrag.istKombi(a); })
        .map(function (a) { return { beitragsart_id: a.beitragsart_id, bezeichnung: a.bezeichnung, betrag: a.betrag }; })
    };
  }

  /**
   * Abweichungen von den Beitragsregeln (Kombi-Tarife Familie/Ehegatten; Altersgrenzen der Einzel-Beitragsarten)
   * für die heutigen Mitglieder, Alter zum Stichtag des Jahres (ohne Angabe: laufendes Jahr), dazu die Regeln selbst.
   */
  function abweichungen(ktx, jahr) {
    var x = daten();
    var h = heute();
    var j = jahr ? jahrPruefen(jahr, x.konfig) : Number(h.slice(0, 4));
    return {
      stand: h, stichtag: Familie.stichtag(x.konfig, j),
      regeln: (x.daten.Beitragsart || []).filter(function (a) { return a.aktiv !== false && Beitrag.istKombi(a); }).map(function (a) {
        return { beitragsart_id: a.beitragsart_id, bezeichnung: a.bezeichnung, typ: a.typ, betrag: a.betrag, text: Familie.regelText(a, x.konfig) };
      }),
      abweichungen: Familie.abweichungen(x.daten, x.konfig, h, j)
    };
  }

  // ================================================================== Schreiben

  /**
   * Sammel-Umstellung auf Einzelbeitrag (Familie.umstellungPlan):
   * beendet alte Beitragszuordnung zum Vortag, legt neues Einzel-Beitragsverhältnis + Beitragszuordnung (rolle: 'einzel')
   * ab Stichtag an. liste: [{ mitglied_id, beitragsart_id? }], wirksam: 'JJJJ-MM-TT'.
   */
  function umstellen(ktx, liste, wirksam) {
    if (!Array.isArray(liste) || !liste.length) throw Fehler.fachlich('Bitte mindestens eine Person auswählen.');
    if (liste.length > 500) throw Fehler.fachlich('Zu viele Personen auf einmal (höchstens 500).');
    wirksam = wirksam ? String(wirksam).slice(0, 10) : null;
    if (wirksam && !/^\d{4}-\d{2}-\d{2}$/.test(wirksam)) throw Fehler.fachlich('Bitte Eingaben prüfen.', [{ feld: 'wirksam', meldung: 'Datum ungültig.' }]);
    return DB.mitSperre(function () {
      var x = daten();
      var jahr = wirksam ? Number(wirksam.slice(0, 4)) : jahrPruefen(null, x.konfig);
      var auswahl = liste.map(function (w) {
        var id = Number(w && w.mitglied_id);
        Snapshot.pruefeMitglied(ktx, id);
        return { mitglied_id: id, beitragsart_id: w && w.beitragsart_id ? Number(w.beitragsart_id) : null };
      });
      var plan = Familie.umstellungPlan(x.daten, auswahl, jahr, x.konfig);
      if (plan.fehler.length) throw Fehler.fachlich(plan.fehler.map(function (f) { return f.meldung; }).join(' '), plan.fehler);

      var zMap = nachId(x.daten.Beitragszuordnung, 'zuordnung_id');
      var beendet = DB.aktualisiereViele('Beitragszuordnung', plan.beenden.map(function (b) {
        var altZ = zMap[b.zuordnung_id];
        var ende = altZ && altZ.gueltig_von && altZ.gueltig_von > b.gueltig_bis ? altZ.gueltig_von : b.gueltig_bis;
        return { id: b.zuordnung_id, aenderungen: { gueltig_bis: ende }, version: b.version };
      }), ktx);

      var neueV = DB.einfuegenViele('Beitragsverhaeltnis', plan.neu.map(function (n) {
        return { beitragsart_id: n.beitragsart_id, beitragskonto_id: n.beitragskonto_id, gueltig_von: n.gueltig_von };
      }), ktx);
      var neueZ = DB.einfuegenViele('Beitragszuordnung', neueV.map(function (v, i) {
        return { verhaeltnis_id: v.verhaeltnis_id, mitglied_id: plan.neu[i].mitglied_id, rolle: 'einzel', gueltig_von: plan.neu[i].gueltig_von };
      }), ktx);

      var snap = [], prot = [];
      beendet.forEach(function (e) {
        snap.push({ tab: 'Beitragszuordnung', neu: e.neu });
        prot.push({ aktion: 'beendet', tabelle: 'Beitragszuordnung', datensatz_id: e.neu.zuordnung_id,
          kommentar: 'Umstellung auf Einzelbeitrag zum ' + plan.stichtag });
      });
      neueV.forEach(function (v) {
        snap.push({ tab: 'Beitragsverhaeltnis', neu: v });
        prot.push({ aktion: 'angelegt', tabelle: 'Beitragsverhaeltnis', datensatz_id: v.verhaeltnis_id,
          kommentar: 'Umstellung auf Einzelbeitrag zum ' + plan.stichtag });
      });
      neueZ.forEach(function (z) {
        snap.push({ tab: 'Beitragszuordnung', neu: z });
        prot.push({ aktion: 'angelegt', tabelle: 'Beitragszuordnung', datensatz_id: z.zuordnung_id,
          kommentar: 'Einzelbeitrag ab ' + z.gueltig_von });
      });
      Protokoll.schreibe(ktx, prot);
      var a = Snapshot.schreibe(ktx, snap);
      a.hinweise = plan.hinweise;
      a.anzahl = neueV.length;
      a.anschreiben = [{ anlass: 'Umstellung Einzelbeitrag', mitglied_ids: plan.neu.map(function (n) { return n.mitglied_id; }) }];
      return a;
    });
  }

  /** Ausbildung/Studium erfassen: { ausbildung_art, ausbildung_bis, ausbildung_nachweis_am }. */
  function ausbildungSpeichern(ktx, id, version, werte) {
    var w = Werte.ausFormular('Mitglied', {
      ausbildung_art: werte && werte.ausbildung_art, ausbildung_bis: werte && werte.ausbildung_bis,
      ausbildung_nachweis_am: werte && werte.ausbildung_nachweis_am
    });
    var h = heute();
    var fehler = [];
    if (w.ausbildung_bis) {
      if (w.ausbildung_bis < h) fehler.push({ feld: 'ausbildung_bis', meldung: 'Das voraussichtliche Ende liegt in der Vergangenheit – bei beendeter Ausbildung bitte das Feld leeren.' });
      else if (w.ausbildung_bis > Mitgliedschaft.plusMonate(h, 96)) fehler.push({ feld: 'ausbildung_bis', meldung: 'Mehr als 8 Jahre voraus – bitte prüfen.' });
      if (!w.ausbildung_art) fehler.push({ feld: 'ausbildung_art', meldung: 'Bitte die Art angeben (Schule, Studium …).' });
    }
    if (w.ausbildung_nachweis_am && w.ausbildung_nachweis_am > h) fehler.push({ feld: 'ausbildung_nachweis_am', meldung: 'Der Nachweis kann nicht in der Zukunft liegen.' });
    Werte.pruefe('Mitglied', w, { teilweise: true }).forEach(function (f) { if (!fehler.some(function (x) { return x.feld === f.feld; })) fehler.push(f); });
    if (fehler.length) throw Fehler.fachlich('Bitte Eingaben prüfen.', fehler);
    return DB.mitSperre(function () {
      Snapshot.pruefeMitglied(ktx, Number(id));
      var felder = Rechte.erlaubteSchreibfelder(ktx, 'Mitglied', w);
      var r = DB.aktualisieren('Mitglied', Number(id), felder, Number(version || 0), ktx);
      Protokoll.schreibe(ktx, Protokoll.ausDiff('Mitglied', Number(id), r.diff));
      return Snapshot.schreibe(ktx, [{ tab: 'Mitglied', neu: r.neu }]);
    });
  }

  // ================================================================== Zahlungshistorie

  /** Konten & Verhältnisse einer Person direkt aus Beitragszuordnung + Beitragsverhaeltnis. */
  function historieDerPerson(mitgliedId, d, h) {
    var vMap = nachId(d.Beitragsverhaeltnis, 'verhaeltnis_id');
    var artMap = nachId(d.Beitragsart, 'beitragsart_id');
    var konten = {};
    var verhaeltnisse = [];
    (d.Beitragszuordnung || []).filter(function (z) { return z.mitglied_id === mitgliedId; }).forEach(function (z) {
      var v = vMap[z.verhaeltnis_id];
      if (!v) return;
      var art = v.beitragsart_id ? artMap[v.beitragsart_id] : null;
      var aktiv = Beitrag.giltAm(z, h) && Beitrag.giltAm(v, h);
      if (v.beitragskonto_id) {
        if (aktiv) konten[v.beitragskonto_id] = 'aktuell';
        else if (!konten[v.beitragskonto_id]) konten[v.beitragskonto_id] = 'früher';
      }
      verhaeltnisse.push({
        zuordnung_id: z.zuordnung_id, verhaeltnis_id: v.verhaeltnis_id,
        beitragsart_id: v.beitragsart_id, tarif_name: art ? art.bezeichnung : null, typ: art ? art.typ : null,
        bezeichnung: v.bezeichnung || (art ? art.bezeichnung : null),
        beitragskonto_id: v.beitragskonto_id || null, rolle: z.rolle,
        gueltig_von: z.gueltig_von || v.gueltig_von || null,
        gueltig_bis: z.gueltig_bis || v.gueltig_bis || null,
        aktiv: aktiv
      });
    });
    verhaeltnisse.sort(function (a, b) {
      return (b.aktiv ? 1 : 0) - (a.aktiv ? 1 : 0) || String(b.gueltig_von || '').localeCompare(String(a.gueltig_von || ''));
    });
    return { konten: konten, verhaeltnisse: verhaeltnisse };
  }

  function zeilenFuer(sollstellungen, konten, d, k, mitgliedId) {
    var kontoName = {};
    (d.Beitragskonto || []).forEach(function (x) { kontoName[x.beitragskonto_id] = x; });
    var anteilCache = {};
    return Beitrag.mitIndex(d, function () {
      return sollstellungen.map(function (s) {
        var anteil = null;
        if (mitgliedId) {
          var key = s.beitragskonto_id + ':' + s.jahr;
          if (!anteilCache[key]) anteilCache[key] = Beitrag.sollJeKonto(s.beitragskonto_id, d, s.jahr, { konfig: k });
          var pos = anteilCache[key].positionen.filter(function (p) { return p.mitglied_ids.indexOf(mitgliedId) >= 0; })[0];
          anteil = pos ? { art: pos.art, bezeichnung: pos.bezeichnung, betrag: pos.betrag } : null;
        }
        var kt = kontoName[s.beitragskonto_id] || {};
        return {
          sollstellung_id: s.sollstellung_id, jahr: s.jahr, beitragskonto_id: s.beitragskonto_id, kontoinhaber: kt.kontoinhaber_name || null,
          konto_bezug: konten ? konten[s.beitragskonto_id] || null : null,
          soll_betrag: s.soll_betrag, ist_betrag: s.ist_betrag, gebuehr: s.gebuehr, status: s.status, sepa_sequenz: s.sepa_sequenz,
          einzugsdatum: s.einzugsdatum, buchungsdatum: s.buchungsdatum, mahnstufe: s.mahnstufe,
          ruecklastschrift_grund: s.ruecklastschrift_grund, bemerkung: s.bemerkung, anteil: anteil
        };
      }).sort(function (a, b) { return b.jahr - a.jahr || a.beitragskonto_id - b.beitragskonto_id; });
    });
  }

  function bezahlhistorie(ktx, mitgliedId) {
    var id = Number(mitgliedId);
    Snapshot.pruefeMitglied(ktx, id);
    var x = daten(), h = heute();
    var m = (x.daten.Mitglied || []).filter(function (z) { return z.mitglied_id === id; })[0];
    if (!m) throw Fehler.fachlich('Das Mitglied wurde nicht gefunden.');
    var hist = historieDerPerson(id, x.daten, h);
    var konten = hist.konten;
    var soll = (x.daten.Sollstellung || []).filter(function (s) { return konten[s.beitragskonto_id]; });
    return {
      mitglied_id: id, name: name(m),
      konten: Object.keys(konten).map(function (k) { return { beitragskonto_id: Number(k), bezug: konten[k] }; }),
      verhaeltnisse: hist.verhaeltnisse,
      zeilen: zeilenFuer(soll, konten, x.daten, x.konfig, id),
      jahre: Familie.jahressummen(soll),
      hinweis: 'Gestellte Beträge sind Schnappschüsse; Konten und Beitragsverhältnisse stammen direkt aus den historischen Zuordnungen.'
    };
  }

  function kontohistorie(ktx, kontoId) {
    var id = Number(kontoId);
    var x = daten(), h = heute();
    var k = (x.daten.Beitragskonto || []).filter(function (z) { return z.beitragskonto_id === id; })[0];
    if (!k) throw Fehler.fachlich('Das Konto wurde nicht gefunden.');
    var soll = (x.daten.Sollstellung || []).filter(function (s) { return s.beitragskonto_id === id; });
    var artMap = nachId(x.daten.Beitragsart, 'beitragsart_id');
    var mMap = nachId(x.daten.Mitglied, 'mitglied_id');
    var verhaeltnisse = (x.daten.Beitragsverhaeltnis || []).filter(function (v) { return v.beitragskonto_id === id; }).map(function (v) {
      var art = v.beitragsart_id ? artMap[v.beitragsart_id] : null;
      var mitglieder = (x.daten.Beitragszuordnung || []).filter(function (z) { return z.verhaeltnis_id === v.verhaeltnis_id; }).map(function (z) {
        return {
          zuordnung_id: z.zuordnung_id, mitglied_id: z.mitglied_id, name: name(mMap[z.mitglied_id]),
          rolle: z.rolle, gueltig_von: z.gueltig_von || null, gueltig_bis: z.gueltig_bis || null
        };
      });
      return {
        verhaeltnis_id: v.verhaeltnis_id, beitragsart_id: v.beitragsart_id,
        tarif_name: art ? art.bezeichnung : null, typ: art ? art.typ : null,
        bezeichnung: v.bezeichnung || (art ? art.bezeichnung : null),
        gueltig_von: v.gueltig_von || null, gueltig_bis: v.gueltig_bis || null,
        aktiv: Beitrag.giltAm(v, h), mitglieder: mitglieder
      };
    }).sort(function (a, b) {
      return (b.aktiv ? 1 : 0) - (a.aktiv ? 1 : 0) || String(b.gueltig_von || '').localeCompare(String(a.gueltig_von || ''));
    });
    return {
      beitragskonto_id: id, kontoinhaber: k.kontoinhaber_name,
      verhaeltnisse: verhaeltnisse,
      zeilen: zeilenFuer(soll, null, x.daten, x.konfig, null),
      jahre: Familie.jahressummen(soll)
    };
  }

  /** Export-Vermerk (Listenname bereinigt, keine Personendaten im Protokoll). */
  function exportVermerken(ktx, liste, anzahl) {
    return Protokoll.exportVermerken(ktx, 'Familie', liste, anzahl);
  }

  return {
    uebersicht: uebersicht, abweichungen: abweichungen, ausscheider: ausscheider, umstellen: umstellen, ausbildungSpeichern: ausbildungSpeichern,
    bezahlhistorie: bezahlhistorie, kontohistorie: kontohistorie, exportVermerken: exportVermerken
  };
})();
