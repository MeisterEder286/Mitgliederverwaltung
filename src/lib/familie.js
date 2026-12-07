/**
 * Familie – wer fällt aus dem Familien-/Ehegattenbeitrag heraus, wer bleibt wegen Schule/Studium/Ausbildung,
 * was wäre der Einzelbeitrag, Regelprüfungen für alle Beitragsverhältnisse (rein, ohne Apps-Script-Dienste).
 *
 * Zweck:      Kombi-Beitragsverhältnisse (typ = 'familie' | 'ehegatten') decken Kinder nur bis zu einer
 *             Altersgrenze ab. Danach – oder nach dem Ende von Schule/Studium/Ausbildung – wechselt die Person
 *             in ein eigenes Einzel-Beitragsverhältnis. Die Rollen ('einzel' | 'erwachsener' | 'kind') sind
 *             explizit in Beitragszuordnung.rolle hinterlegt (keine Alters-Heuristik mehr).
 * Datenquelle: `daten` wie in src/lib/beitrag.js (Mitglied, Mitgliedschaftszeitraum, Beitragsart,
 *             Beitragsverhaeltnis, Beitragszuordnung, Beitragskonto, Sollstellung), `konfig` = _Konfig.
 */
var Familie = (function () {

  var NACHWEIS_GUELTIG_MONATE = 12;

  function zahl(v, standard) { var n = Number(v); return v === null || v === undefined || v === '' || !isFinite(n) ? standard : n; }

  function einstellungen(konfig) {
    konfig = konfig || {};
    return {
      kinderBis: zahl(konfig.familie_kinder_bis_alter, 17),
      ausbildungBis: zahl(konfig.familie_ausbildung_bis_alter, 25),
      stichtagTtmm: String(konfig.familie_umstellung_stichtag || '01.01.'),
      vorlauf: zahl(konfig.ausbildungsnachweis_vorlauf_monate, 2)
    };
  }

  /** 'TT.MM.' + Jahr → 'JJJJ-MM-TT'. */
  function stichtag(konfig, jahr) {
    var m = /^(\d{1,2})\.(\d{1,2})\.?$/.exec(einstellungen(konfig).stichtagTtmm.trim());
    if (!m) return jahr + '-01-01';
    return jahr + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
  }

  /** 'JJJJ-MM-TT' → 'TT.MM.JJJJ' für Texte, die im Browser angezeigt werden. */
  function de(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? m[3] + '.' + m[2] + '.' + m[1] : String(iso || ''); }

  function name(m) { return m ? [m.nachname, m.vorname].filter(Boolean).join(', ') : '?'; }
  function hat(v) { return v !== null && v !== undefined && v !== ''; }

  /** Tag, an dem jemand ein Alter überschreitet (Geburtstag zum Alter+1) → 'JJJJ-MM-TT'. */
  function tagNachAlter(geburtsdatum, alter) {
    return geburtsdatum ? Mitgliedschaft.plusMonate(geburtsdatum, (alter + 1) * 12) : null;
  }

  function index(daten) {
    var ix = { mitglied: {}, zeitraeume: {}, art: {}, verhaeltnis: {}, konto: {}, zuordnungenJeVerhaeltnis: {} };
    (daten.Mitglied || []).forEach(function (m) { ix.mitglied[m.mitglied_id] = m; });
    (daten.Mitgliedschaftszeitraum || []).forEach(function (z) { (ix.zeitraeume[z.mitglied_id] = ix.zeitraeume[z.mitglied_id] || []).push(z); });
    (daten.Beitragsart || []).forEach(function (a) { ix.art[a.beitragsart_id] = a; });
    (daten.Beitragsverhaeltnis || []).forEach(function (v) { ix.verhaeltnis[v.verhaeltnis_id] = v; });
    (daten.Beitragskonto || []).forEach(function (k) { ix.konto[k.beitragskonto_id] = k; });
    (daten.Beitragszuordnung || []).forEach(function (z) {
      (ix.zuordnungenJeVerhaeltnis[z.verhaeltnis_id] = ix.zuordnungenJeVerhaeltnis[z.verhaeltnis_id] || []).push(z);
    });
    return ix;
  }

  function aktivAm(m, ix, tag) {
    var zr = (ix.zeitraeume[m.mitglied_id] || []).slice().sort(function (a, b) { return String(a.eintrittsdatum).localeCompare(String(b.eintrittsdatum)); });
    return Mitgliedschaft.status(m, zr, tag) === 'aktiv';
  }

  /** Passende Einzel-Beitragsart nach Alter (aktive Einzel-Arten mit Altersgrenze bevorzugt). */
  function vorschlagArt(daten, alter, tag) {
    var aktive = (daten.Beitragsart || []).filter(function (a) { return Beitrag.artVerfuegbar(a, tag) && !Beitrag.istKombi(a); });
    var mitGrenze = function (a) { return hat(a.alter_von) || hat(a.alter_bis); };
    var passt = aktive.filter(function (a) { return Beitrag.altersbereichPasst(a, alter); });
    var art = passt.filter(mitGrenze)[0] || passt[0] || null;
    return art ? { beitragsart_id: art.beitragsart_id, bezeichnung: art.bezeichnung, betrag: Beitrag.betragAm(art, tag) } : null;
  }

  /** Bewertung eines Kindes zum Stichtag. */
  function bewerte(m, tag, heute, e) {
    var alter = Mitgliedschaft.alter(m.geburtsdatum, tag);
    var aus = { alter: alter, ergebnis: 'bleibt', datum: null, grund: null, verlaengert_bis: null, nachweis_faellig: false };
    if (alter === null) { aus.grund = 'Geburtsdatum fehlt – Altersgrenze nicht prüfbar'; return aus; }
    if (alter <= e.kinderBis) {
      aus.bleibt_bis = tagNachAlter(m.geburtsdatum, e.kinderBis);
      return aus;
    }
    var bis = m.ausbildung_bis || null;
    if (bis && bis >= tag && e.ausbildungBis !== null && alter <= e.ausbildungBis) {
      var grenzeTag = tagNachAlter(m.geburtsdatum, e.ausbildungBis);
      aus.verlaengert_bis = grenzeTag && grenzeTag <= bis ? grenzeTag : bis;
      var nachweisAlt = !m.ausbildung_nachweis_am || Mitgliedschaft.plusMonate(m.ausbildung_nachweis_am, NACHWEIS_GUELTIG_MONATE) < heute;
      var endeNah = Mitgliedschaft.plusMonate(bis, -e.vorlauf) <= heute;
      aus.nachweis_faellig = !!(nachweisAlt || endeNah);
      aus.ergebnis = aus.nachweis_faellig ? 'nachweis_anfordern' : 'verlaengert_bis';
      aus.grund = (m.ausbildung_art || 'Ausbildung') + ' bis ' + de(bis) + (aus.verlaengert_bis !== bis ? ' (Altersgrenze ' + e.ausbildungBis + ' früher erreicht)' : '') +
        (aus.nachweis_faellig ? (nachweisAlt ? ' · Nachweis fehlt oder älter als 12 Monate' : ' · Ende naht – neuen Nachweis anfordern') : '');
      return aus;
    }
    aus.ergebnis = 'faellt_raus';
    aus.datum = tag;
    if (bis && bis < tag) aus.grund = 'Ausbildung endet (prognostiziert ' + de(bis) + ')';
    else if (bis && e.ausbildungBis !== null && alter > e.ausbildungBis) aus.grund = 'Ausbildungsgrenze erreicht (Alter ' + alter + ' > ' + e.ausbildungBis + ')';
    else aus.grund = 'Altersgrenze erreicht (Alter ' + alter + ' > ' + e.kinderBis + ')';
    return aus;
  }

  /**
   * Alle Personen in Kombi-Beitragsverhältnissen (Familie / Ehegatten), bewertet zum Umstellungs-Stichtag des Jahres.
   * Liefert { jahr, stichtag, eintraege: [...], verhaeltnisse: [{ id, bezeichnung, tarif_name, typ, betrag, konto_id, kontoinhaber, mitglieder, hinweis }] }.
   */
  function ausscheider(daten, jahr, konfig, heute) {
    var tag = stichtag(konfig, jahr);
    heute = heute || tag;
    var ix = index(daten);
    var eintraege = [], verhaeltnisse = [];
    (daten.Beitragsverhaeltnis || []).forEach(function (v) {
      if (!Beitrag.giltAm(v, tag)) return;
      var art = v.beitragsart_id ? ix.art[v.beitragsart_id] : null;
      if (!art || !Beitrag.istKombi(art)) return;
      var zuordnungen = (ix.zuordnungenJeVerhaeltnis[v.verhaeltnis_id] || []).filter(function (z) {
        if (!Beitrag.giltAm(z, tag)) return false;
        var m = ix.mitglied[z.mitglied_id];
        return m && m.anonymisiert !== true && aktivAm(m, ix, tag);
      });
      if (!zuordnungen.length) return;
      var konto = v.beitragskonto_id ? ix.konto[v.beitragskonto_id] || null : null;
      var e = einstellungenFuer(konfig, art);
      var betrag = Beitrag.verhaeltnisBetrag(v, art, tag);
      var bez = v.bezeichnung || art.bezeichnung;
      var bleibende = 0, liste = [];
      zuordnungen.forEach(function (z) {
        var m = ix.mitglied[z.mitglied_id];
        var rolle = z.rolle || 'erwachsener';
        var b = rolle === 'kind' ? bewerte(m, tag, heute, e)
          : { alter: Mitgliedschaft.alter(m.geburtsdatum, tag), ergebnis: 'bleibt', datum: null, grund: null };
        if (b.ergebnis !== 'faellt_raus') bleibende++;
        var hinweise = [];
        var vorschlag = null;
        if (b.ergebnis === 'faellt_raus') {
          vorschlag = vorschlagArt(daten, b.alter, tag);
          if (!vorschlag) hinweise.push('Keine passende Beitragsart für Alter ' + b.alter + ' – bitte von Hand wählen.');
          if (b.alter !== null && b.alter >= 18) hinweise.push('Volljährig – zahlt weiter über Konto ' + (v.beitragskonto_id || '?') + '; ggf. eigenes Konto/Mandat vereinbaren.');
        }
        var eintrag = {
          mitglied_id: m.mitglied_id, name: name(m), mitgliedsnummer: m.mitgliedsnummer || null, geburtsdatum: m.geburtsdatum || null,
          version: m.version || 0, zuordnung_id: z.zuordnung_id, zuordnung_version: z.version || 0,
          verhaeltnis_id: v.verhaeltnis_id, bezeichnung: bez, tarif_name: art.bezeichnung, typ: art.typ, betrag: betrag,
          konto_id: v.beitragskonto_id || null, rolle: rolle, alter: b.alter, ergebnis: b.ergebnis, datum: b.datum,
          grund: b.grund, verlaengert_bis: b.verlaengert_bis || null, bleibt_bis: b.bleibt_bis || null, nachweis_faellig: !!b.nachweis_faellig,
          ausbildung_art: m.ausbildung_art || null, ausbildung_bis: m.ausbildung_bis || null, ausbildung_nachweis_am: m.ausbildung_nachweis_am || null,
          vorschlag: vorschlag, hinweise: hinweise
        };
        liste.push(eintrag);
        eintraege.push(eintrag);
      });
      var hinweis = null;
      if (liste.some(function (x) { return x.ergebnis === 'faellt_raus'; }) && bleibende <= 1) {
        hinweis = 'Danach nur noch ' + bleibende + ' Person im Beitragsverhältnis – auflösen bzw. auf Einzelbeitrag umstellen.';
        liste.forEach(function (x) { if (x.ergebnis !== 'faellt_raus') x.hinweise.push(hinweis); });
      }
      verhaeltnisse.push({
        id: v.verhaeltnis_id, bezeichnung: bez, tarif_name: art.bezeichnung, typ: art.typ,
        betrag: betrag, sonderbetrag: hat(v.sonderbetrag) ? Number(v.sonderbetrag) : null,
        konto_id: konto ? konto.beitragskonto_id : null, kontoinhaber: konto ? konto.kontoinhaber_name : null,
        mitglieder: liste.map(function (x) { return x.mitglied_id; }), hinweis: hinweis
      });
    });
    eintraege.sort(function (a, b) { return String(a.bezeichnung).localeCompare(String(b.bezeichnung)) || String(a.name).localeCompare(String(b.name)); });
    return { jahr: jahr, stichtag: tag, eintraege: eintraege, verhaeltnisse: verhaeltnisse };
  }

  /**
   * Prognose für die Jahre abJahr … abJahr+jahre−1: wer fällt in welchem Jahr ERSTMALS heraus, mit Grund
   * und Beitragswirkung (Einzelbeitrag kommt hinzu).
   */
  function prognose(daten, abJahr, jahre, konfig, heute) {
    var schonRaus = {};
    var vorher = ausscheider(daten, abJahr - 1, konfig, heute);
    vorher.eintraege.forEach(function (x) { if (x.ergebnis === 'faellt_raus') schonRaus[x.mitglied_id] = true; });
    var aus = [];
    for (var j = abJahr; j < abJahr + jahre; j++) {
      var r = ausscheider(daten, j, konfig, heute);
      var personen = r.eintraege.filter(function (x) { return x.ergebnis === 'faellt_raus' && !schonRaus[x.mitglied_id]; });
      personen.forEach(function (x) { schonRaus[x.mitglied_id] = true; });
      aus.push({
        jahr: j, anzahl: personen.length,
        mehreinnahmen: Beitrag.runde(personen.reduce(function (s, x) { return s + (x.vorschlag ? x.vorschlag.betrag : 0); }, 0)),
        personen: personen.map(function (x) {
          return { mitglied_id: x.mitglied_id, name: x.name, bezeichnung: x.bezeichnung, grund: x.grund, ausbildung_bis: x.ausbildung_bis, vorschlag: x.vorschlag };
        })
      });
    }
    return aus;
  }

  /**
   * Plant die Umstellung auf Einzelbeitrag zum Stichtag (z. B. 01.01.JJJJ):
   * - alte Beitragszuordnung im Kombi-Verhältnis wird zum Vortag beendet (gueltig_bis = vortag)
   * - neues Einzel-Beitragsverhältnis (auf demselben Konto) + neue Beitragszuordnung (rolle = 'einzel') ab tag.
   * auswahl: [{ mitglied_id, beitragsart_id? }].
   */
  function umstellungPlan(daten, auswahl, jahr, konfig) {
    var tag = stichtag(konfig, jahr);
    var vortag = Mitgliedschaft.plusTage(tag, -1);
    var ix = index(daten);
    var beenden = [], neu = [], hinweise = [], fehler = [];
    var beendetJeVerh = {};
    (auswahl || []).forEach(function (w) {
      var m = ix.mitglied[w.mitglied_id];
      if (!m) { fehler.push({ feld: 'mitglied_id', meldung: 'Mitglied ' + w.mitglied_id + ' unbekannt.' }); return; }
      var aktiv = Beitrag.alleAktivFuerMitglied(m.mitglied_id, daten, tag).filter(function (e) { return e.art && Beitrag.istKombi(e.art); })[0];
      if (!aktiv) { fehler.push({ feld: 'mitglied_id', meldung: name(m) + ' ist in keinem Familien- oder Ehegattenbeitrag.' }); return; }
      var artId = hat(w.beitragsart_id) ? Number(w.beitragsart_id) : null;
      if (!artId) {
        var v = vorschlagArt(daten, Mitgliedschaft.alter(m.geburtsdatum, tag), tag);
        artId = v ? v.beitragsart_id : null;
      }
      var zielArt = artId ? ix.art[artId] : null;
      if (!zielArt || zielArt.aktiv === false || Beitrag.istKombi(zielArt)) {
        fehler.push({ feld: 'beitragsart_id', meldung: name(m) + ': bitte einen gültigen Einzelbeitrag wählen.' });
        return;
      }
      var verh = aktiv.verhaeltnis;
      beenden.push({ zuordnung_id: aktiv.zuordnung.zuordnung_id, version: aktiv.zuordnung.version || 0, gueltig_bis: vortag, mitglied_id: m.mitglied_id });
      neu.push({ mitglied_id: m.mitglied_id, beitragsart_id: artId, beitragskonto_id: verh.beitragskonto_id || null, gueltig_von: tag });
      (beendetJeVerh[verh.verhaeltnis_id] = beendetJeVerh[verh.verhaeltnis_id] || {})[m.mitglied_id] = true;

      var gestellt = verh.beitragskonto_id && (daten.Sollstellung || []).some(function (s) {
        return s.beitragskonto_id === verh.beitragskonto_id && s.jahr === jahr && s.status !== 'storniert';
      });
      if (gestellt) hinweise.push(name(m) + ': Für ' + jahr + ' ist die Sollstellung von Konto ' + verh.beitragskonto_id + ' schon angelegt – sie bleibt unverändert, die Umstellung wirkt ab dem nächsten Lauf (ggf. Nachforderung über Finanzen).');
    });
    Object.keys(beendetJeVerh).forEach(function (vid) {
      var v = ix.verhaeltnis[vid];
      var rest = (ix.zuordnungenJeVerhaeltnis[vid] || []).filter(function (z) {
        if (!Beitrag.giltAm(z, tag) || beendetJeVerh[vid][z.mitglied_id]) return false;
        var m = ix.mitglied[z.mitglied_id];
        return m && aktivAm(m, ix, tag);
      });
      if (rest.length <= 1) {
        hinweise.push('Beitragsverhältnis „' + (v.bezeichnung || 'Nr. ' + vid) + '“ hat danach nur noch ' + rest.length + ' Person – bitte prüfen (auflösen/Einzelbeitrag).');
      }
    });
    return {
      beenden: beenden, neu: neu, stichtag: tag, vortag: vortag,
      hinweise: hinweise.filter(function (h, i, a) { return a.indexOf(h) === i; }),
      fehler: fehler
    };
  }

  // ================================================================== Regeln & Abweichungen

  var ABWEICHUNGEN = {
    zu_viele_erwachsene: { schwere: 'warnung', titel: 'Mehr Erwachsene als die Regel erlaubt' },
    zu_viele_kinder: { schwere: 'warnung', titel: 'Mehr Kinder als die Regel erlaubt' },
    kind_zu_alt: { schwere: 'warnung', titel: 'Kind über der Altersgrenze (ohne gültige Ausbildung)' },
    ausbildung_ende_fehlt: { schwere: 'warnung', titel: 'In Ausbildung, aber voraussichtliches Ende fehlt' },
    nachweis_faellig: { schwere: 'hinweis', titel: 'Ausbildungsnachweis fehlt oder ist älter als 12 Monate' },
    sonderbetrag_aktiv: { schwere: 'hinweis', titel: 'Individueller Sonderbetrag weicht vom Tarif ab' },
    nur_eine_person: { schwere: 'warnung', titel: 'Kombi-Beitragsverhältnis mit nur einer aktiven Person' },
    regel_inaktiv: { schwere: 'warnung', titel: 'Zugeordnete Beitragsart ist nicht mehr aktiv' },
    beitragsart_alter: { schwere: 'warnung', titel: 'Beitragsart passt nicht zum Alter (z. B. Jugendbeitrag über 18)' },
    rolle_unpassend: { schwere: 'warnung', titel: 'Beitragsrolle passt nicht zum Tariftyp' }
  };

  function einstellungenFuer(konfig, art) {
    var e = einstellungen(konfig);
    if (!art) return e;
    if (hat(art.kinder_bis_alter)) e.kinderBis = Number(art.kinder_bis_alter);
    e.ausbildungBis = hat(art.ausbildung_bis_alter) ? Number(art.ausbildung_bis_alter) : null;
    e.maxErwachsene = hat(art.max_erwachsene) ? Number(art.max_erwachsene) : null;
    e.maxKinder = hat(art.max_kinder) ? Number(art.max_kinder) : null;
    return e;
  }

  /** Kurzbeschreibung einer Kombi-Regel für Anzeigen: „2 Erwachsene, beliebig viele Kinder bis 18, mit Ausbildung bis 25“. */
  function regelText(art, konfig) {
    if (!art || !Beitrag.istKombi(art)) return '';
    var e = einstellungenFuer(konfig, art);
    var t = [];
    t.push(e.maxErwachsene === null ? 'beliebig viele Erwachsene' : e.maxErwachsene + (e.maxErwachsene === 1 ? ' Erwachsener' : ' Erwachsene'));
    if (e.maxKinder === 0) t.push('keine Kinder');
    else t.push((e.maxKinder === null ? 'beliebig viele' : e.maxKinder) + ' Kinder bis ' + (e.kinderBis + 1) +
      (e.ausbildungBis !== null ? ', in Ausbildung bis ' + e.ausbildungBis : ''));
    return t.join(', ');
  }

  /**
   * Prüft ein einzelnes Beitragsverhältnis gegen seine Beitragsart zum Stichtag tag.
   * personen: [{ mitglied, rolle }].
   * Liefert { erwachsene, kinder, abweichungen: [...] }.
   */
  function pruefeVerhaeltnis(v, art, personen, tag, heute, konfig) {
    var e = einstellungenFuer(konfig, art);
    var ab = [];
    var bez = v.bezeichnung || (art ? art.bezeichnung : 'Verhältnis ' + v.verhaeltnis_id);
    function melde(regel, meldung, m) {
      ab.push({ regel: regel, schwere: ABWEICHUNGEN[regel].schwere, titel: ABWEICHUNGEN[regel].titel, meldung: meldung, mitglied_id: m ? m.mitglied_id : null, name: m ? name(m) : null });
    }
    if (!art) return { erwachsene: 0, kinder: 0, abweichungen: ab };
    if (art.aktiv === false) melde('regel_inaktiv', '„' + bez + '“: Tarif „' + art.bezeichnung + '“ ist nicht mehr aktiv.');
    if (hat(v.sonderbetrag) && hat(art.betrag) && Math.abs(Number(v.sonderbetrag) - Number(art.betrag)) > 0.004) {
      melde('sonderbetrag_aktiv', '„' + bez + '“: Sonderbetrag ' + Number(v.sonderbetrag).toFixed(2).replace('.', ',') + ' €, Tarif „' + art.bezeichnung + '“ sieht ' + Number(art.betrag).toFixed(2).replace('.', ',') + ' € vor.');
    }

    if (!Beitrag.istKombi(art)) {
      personen.forEach(function (p) {
        var m = p.mitglied;
        if (p.rolle && p.rolle !== 'einzel') {
          melde('rolle_unpassend', name(m) + ': Rolle „' + p.rolle + '“ im Einzelbeitrag „' + art.bezeichnung + '“.', m);
        }
        var alter = Mitgliedschaft.alter(m.geburtsdatum, tag);
        if (alter !== null && !Beitrag.altersbereichPasst(art, alter) && !Beitrag.altersbereichPasst(art, Mitgliedschaft.alter(m.geburtsdatum, heute))) {
          melde('beitragsart_alter', name(m) + ': „' + art.bezeichnung + '“, aber ' + alter + ' Jahre (zum ' + de(tag) + ').', m);
        }
      });
      return { erwachsene: personen.length, kinder: 0, abweichungen: ab };
    }

    var erwachsene = 0, kinder = 0;
    personen.forEach(function (p) {
      var m = p.mitglied;
      var rolle = p.rolle;
      if (rolle === 'einzel') {
        melde('rolle_unpassend', name(m) + ': Rolle „einzel“ im Kombibeitrag „' + art.bezeichnung + '“ – bitte als Erwachsener oder Kind festlegen.', m);
        erwachsene++;
        return;
      }
      if (rolle !== 'kind') { erwachsene++; return; }
      var b = bewerte(m, tag, heute, e);
      if (b.ergebnis === 'faellt_raus' && hat(m.ausbildung_art) && !hat(m.ausbildung_bis) && e.ausbildungBis !== null && b.alter !== null && b.alter <= e.ausbildungBis) {
        melde('ausbildung_ende_fehlt', name(m) + ': ' + m.ausbildung_art + ' angegeben, aber „Ausbildung voraussichtliches Ende“ fehlt – ohne Datum zählt die Person nicht mehr zum ' + art.bezeichnung + '.', m);
        return;
      }
      if (b.ergebnis === 'faellt_raus') {
        melde('kind_zu_alt', name(m) + ': ' + b.grund + ' – gehört nicht mehr in den ' + art.bezeichnung + '.', m);
        return;
      }
      kinder++;
      if (b.ergebnis === 'nachweis_anfordern') melde('nachweis_faellig', name(m) + ': ' + b.grund, m);
    });
    if (e.maxErwachsene !== null && erwachsene > e.maxErwachsene) melde('zu_viele_erwachsene', '„' + bez + '“: ' + erwachsene + ' Erwachsene, ' + art.bezeichnung + ' erlaubt ' + e.maxErwachsene + '.');
    if (e.maxKinder !== null && kinder > e.maxKinder) melde('zu_viele_kinder', '„' + bez + '“: ' + kinder + (kinder === 1 ? ' Kind' : ' Kinder') + ', ' + art.bezeichnung + ' erlaubt ' + (e.maxKinder === 0 ? 'keine' : e.maxKinder) + '.');
    if (personen.length === 1) melde('nur_eine_person', '„' + bez + '“ hat nur noch eine aktive Person (' + name(personen[0].mitglied) + ') – auflösen bzw. Einzelbeitrag.', personen[0].mitglied);
    return { erwachsene: erwachsene, kinder: kinder, abweichungen: ab };
  }

  /**
   * Alle Abweichungen im Bestand zum Stichtag des Jahres stichJahr (Standard: laufendes Jahr).
   */
  function abweichungen(daten, konfig, heute, stichJahr) {
    var tag = stichtag(konfig, stichJahr || Number(String(heute).slice(0, 4)));
    var ix = index(daten);
    var aus = [];
    (daten.Beitragsverhaeltnis || []).forEach(function (v) {
      if (!Beitrag.giltAm(v, heute)) return;
      var art = v.beitragsart_id ? ix.art[v.beitragsart_id] || null : null;
      var personen = (ix.zuordnungenJeVerhaeltnis[v.verhaeltnis_id] || []).filter(function (z) {
        if (!Beitrag.giltAm(z, heute)) return false;
        var m = ix.mitglied[z.mitglied_id];
        return m && m.anonymisiert !== true && aktivAm(m, ix, heute);
      }).map(function (z) { return { mitglied: ix.mitglied[z.mitglied_id], rolle: z.rolle }; });
      if (!personen.length) return;
      pruefeVerhaeltnis(v, art, personen, tag, heute, konfig).abweichungen.forEach(function (a) {
        a.verhaeltnis_id = v.verhaeltnis_id;
        a.bezeichnung = v.bezeichnung || (art ? art.bezeichnung : null);
        a.regel_name = art ? art.bezeichnung : null;
        aus.push(a);
      });
    });
    var rang = { fehler: 0, warnung: 1, hinweis: 2 };
    aus.sort(function (a, b) { return rang[a.schwere] - rang[b.schwere] || String(a.bezeichnung || a.name).localeCompare(String(b.bezeichnung || b.name)); });
    return aus;
  }

  /**
   * Zahlungshistorie für Sollstellungen (alle Jahre): Summen je Jahr { jahr, soll, ist, gebuehr, offen, anzahl }.
   */
  function jahressummen(sollstellungen) {
    var je = {};
    (sollstellungen || []).forEach(function (s) {
      var j = je[s.jahr] = je[s.jahr] || { jahr: s.jahr, anzahl: 0, soll: 0, ist: 0, gebuehr: 0, offen: 0, guthaben: 0, ruecklastschriften: 0, storniert: 0 };
      j.anzahl++;
      if (s.status === 'storniert') { j.storniert++; return; }
      j.soll += Number(s.soll_betrag || 0);
      j.ist += Number(s.ist_betrag || 0);
      j.gebuehr += Number(s.gebuehr || 0);
      if (s.status === 'ruecklastschrift' || s.ruecklastschrift_grund) j.ruecklastschriften++;
      var rest = Number(s.soll_betrag || 0) + Number(s.gebuehr || 0) - Number(s.ist_betrag || 0);
      if (s.status !== 'bezahlt') j.offen += Math.max(0, rest);
      j.guthaben += Math.max(0, -rest);
    });
    return Object.keys(je).map(function (k) {
      var j = je[k];
      ['soll', 'ist', 'gebuehr', 'offen', 'guthaben'].forEach(function (f) { j[f] = Beitrag.runde(j[f]); });
      return j;
    }).sort(function (a, b) { return b.jahr - a.jahr; });
  }

  return {
    einstellungen: einstellungen, stichtag: stichtag, vorschlagArt: vorschlagArt,
    ausscheider: ausscheider, prognose: prognose, umstellungPlan: umstellungPlan, jahressummen: jahressummen,
    ABWEICHUNGEN: ABWEICHUNGEN, einstellungenFuer: einstellungenFuer, regelText: regelText,
    pruefeVerhaeltnis: pruefeVerhaeltnis, abweichungen: abweichungen
  };
})();
