/**
 * API Finanzen – öffentliche Server-Funktionen für den Bereich „Finanzen“ (Beitragskonten, Beitragsverhältnisse,
 * Sollstellungen, SEPA). Die eigentliche Arbeit steckt in src/modul/Finanzen.js.
 *
 * Zweck:      Einzige Einstiegspunkte für google.script.run aus client/ansicht_finanzen.
 * Datenquelle: über Finanzen (Snapshot-Basis, gezielte DB-Lesungen für Klartext-IBAN).
 * Wer darf was: jede Funktion prüft über Api.ausfuehren die Aktion (src/lib/rechte.js):
 *   konto_lesen · iban_aufdecken · konto_bearbeiten · sollstellung_bearbeiten · sepa_lauf · mitglied_bearbeiten · export ·
 *   stammdaten_bearbeiten (Beitragsänderung, zusätzlich konto_lesen)
 * Besonderheiten: Argumente kommen aus dem Browser und sind nicht vertrauenswürdig – IDs werden als Zahl
 *             gelesen, alles Weitere prüft das Modul. Keine Datei-/Tab-IDs vom Client (A3).
 */

function finanzenZahl_(v) { var n = Number(v); return isFinite(n) ? n : null; }

/** Kennzahlen und Kurzinfo je Konto für ein Beitragsjahr. */
function apiFinanzenUebersicht(jahr) {
  return Api.ausfuehren('apiFinanzenUebersicht', 'konto_lesen', function (ktx) { return Finanzen.uebersicht(ktx, finanzenZahl_(jahr)); });
}

/** Details eines Kontos (Zusammensetzung, Mandat, Prüfungen). */
function apiFinanzenKonto(kontoId, jahr) {
  return Api.ausfuehren('apiFinanzenKonto', 'konto_lesen', function (ktx) { return Finanzen.konto(ktx, finanzenZahl_(kontoId), finanzenZahl_(jahr)); });
}

/** IBAN eines Kontos im Klartext (protokolliert). */
function apiFinanzenIbanAufdecken(kontoId) {
  return Api.ausfuehren('apiFinanzenIbanAufdecken', 'iban_aufdecken', function (ktx) { return Finanzen.ibanAufdecken(ktx, finanzenZahl_(kontoId)); });
}

/** Konto anlegen (kontoId leer) oder ändern. */
function apiFinanzenKontoSpeichern(kontoId, version, werte) {
  return Api.ausfuehren('apiFinanzenKontoSpeichern', 'konto_bearbeiten', function (ktx) {
    return Finanzen.kontoSpeichern(ktx, kontoId === null || kontoId === undefined || kontoId === '' ? null : finanzenZahl_(kontoId), finanzenZahl_(version), werte || {});
  });
}

/** Neuaufnahme: Gibt es diese IBAN schon? Treffer nur maskiert (Kontoinhaber, Zahler, Verhältnisse). */
function apiFinanzenIbanSuchen(iban) {
  return Api.ausfuehren('apiFinanzenIbanSuchen', 'konto_bearbeiten', function (ktx) { return Finanzen.ibanSuchen(ktx, String(iban || '').slice(0, 64)); });
}

/** Konto stilllegen (nur ohne aktive Personen). */
function apiFinanzenKontoStilllegen(kontoId, version) {
  return Api.ausfuehren('apiFinanzenKontoStilllegen', 'konto_bearbeiten', function (ktx) { return Finanzen.kontoStilllegen(ktx, finanzenZahl_(kontoId), finanzenZahl_(version)); });
}

/** Beitragsverhältnis einem Beitragskonto zuordnen (kontoId leer = Zahlweg offen). */
function apiFinanzenKontoZuordnen(verhaeltnisId, version, kontoId) {
  return Api.ausfuehren('apiFinanzenKontoZuordnen', 'konto_bearbeiten', function (ktx) {
    return Finanzen.kontoZuordnen(ktx, finanzenZahl_(verhaeltnisId), finanzenZahl_(version),
      kontoId === null || kontoId === undefined || kontoId === '' ? null : finanzenZahl_(kontoId));
  });
}

/** Person (bzw. ihr aktives Beitragsverhältnis) einem Konto zuordnen; legt bei Bedarf ein Einzel-Verhältnis an. */
function apiFinanzenPersonZuordnen(mitgliedId, kontoId, beitragsartId) {
  return Api.ausfuehren('apiFinanzenPersonZuordnen', 'konto_bearbeiten', function (ktx) {
    return Finanzen.personZuordnen(ktx, finanzenZahl_(mitgliedId),
      kontoId === null || kontoId === undefined || kontoId === '' ? null : finanzenZahl_(kontoId),
      beitragsartId === null || beitragsartId === undefined || beitragsartId === '' ? null : finanzenZahl_(beitragsartId));
  });
}

/** Beitragsverhältnis anlegen (id leer) oder ändern. */
function apiFinanzenVerhaeltnisSpeichern(id, version, werte) {
  return Api.ausfuehren('apiFinanzenVerhaeltnisSpeichern', 'konto_bearbeiten', function (ktx) {
    return Finanzen.verhaeltnisSpeichern(ktx, id === null || id === undefined || id === '' ? null : finanzenZahl_(id), finanzenZahl_(version), werte || {});
  });
}

/** Mitglied einem Beitragsverhältnis zuordnen ('hinzu'), entfernen ('entfernen') oder Rolle ändern ('rolle'). */
function apiFinanzenVerhaeltnisZuordnung(verhaeltnisId, mitgliedId, aktion, optionen) {
  return Api.ausfuehren('apiFinanzenVerhaeltnisZuordnung', 'konto_bearbeiten', function (ktx) {
    return Finanzen.verhaeltnisZuordnung(ktx, finanzenZahl_(verhaeltnisId), finanzenZahl_(mitgliedId), String(aktion || ''), optionen && typeof optionen === 'object' ? optionen : {});
  });
}

/** Beitragsverhältnis (und alle offenen Zuordnungen) zum Datum beenden. */
function apiFinanzenVerhaeltnisBeenden(id, version, datum) {
  return Api.ausfuehren('apiFinanzenVerhaeltnisBeenden', 'konto_bearbeiten', function (ktx) {
    return Finanzen.verhaeltnisBeenden(ktx, finanzenZahl_(id), finanzenZahl_(version), datum ? String(datum) : null);
  });
}

/** Probelauf Sollstellungen eines Jahres (schreibt nichts). */
function apiFinanzenSollstellungPlanen(jahr) {
  return Api.ausfuehren('apiFinanzenSollstellungPlanen', 'sollstellung_bearbeiten', function (ktx) { return Finanzen.sollstellungPlanen(ktx, finanzenZahl_(jahr)); });
}

/** Sollstellungen eines Jahres anlegen (erwarteteAnzahl aus dem Probelauf als Schutz gegen veraltete Vorschau). */
function apiFinanzenSollstellungAnlegen(jahr, erwarteteAnzahl) {
  return Api.ausfuehren('apiFinanzenSollstellungAnlegen', 'sollstellung_bearbeiten', function (ktx) {
    return Finanzen.sollstellungAnlegen(ktx, finanzenZahl_(jahr), erwarteteAnzahl === undefined ? null : finanzenZahl_(erwarteteAnzahl));
  });
}

/** Zahlungsstatus einer Sollstellung buchen: ereignis = { art, datum, grund, betrag, gebuehr }. */
function apiFinanzenSollstellungStatus(id, version, ereignis) {
  return Api.ausfuehren('apiFinanzenSollstellungStatus', 'sollstellung_bearbeiten', function (ktx) {
    return Finanzen.sollstellungStatus(ktx, finanzenZahl_(id), finanzenZahl_(version), ereignis || {});
  });
}

/** Sammelbuchung „bezahlt“ nach dem Einzug. ids leer = alle offenen eingezogenen des Jahres. */
function apiFinanzenSammelBezahlt(jahr, ids, datum) {
  return Api.ausfuehren('apiFinanzenSammelBezahlt', 'sollstellung_bearbeiten', function (ktx) {
    return Finanzen.sammelBezahlt(ktx, finanzenZahl_(jahr), Array.isArray(ids) ? ids.map(finanzenZahl_) : null, datum || null);
  });
}

/** SEPA-Probelauf (ohne Klartext-IBAN). */
/** modus: 'neu' (Standard: nur noch nicht übermittelte Posten – Jahreslauf/Nachlauf) oder 'erneut'. */
function apiFinanzenSepaProbelauf(jahr, einzugsdatum, modus) {
  return Api.ausfuehren('apiFinanzenSepaProbelauf', 'sepa_lauf', function (ktx) {
    return Finanzen.sepaProbelauf(ktx, finanzenZahl_(jahr), einzugsdatum || null, modus === 'erneut' ? 'erneut' : 'neu');
  });
}

/** Vier-Augen-Freigabe des Probelaufs. */
function apiFinanzenSepaFreigeben(jahr, einzugsdatum, modus) {
  return Api.ausfuehren('apiFinanzenSepaFreigeben', 'sepa_lauf', function (ktx) {
    return Finanzen.sepaFreigeben(ktx, finanzenZahl_(jahr), einzugsdatum || null, modus === 'erneut' ? 'erneut' : 'neu');
  });
}

/** SEPA-Datei pain.008.001.08 erzeugen (vermerkt Sequenz/Einzugsdatum in den Sollstellungen). */
function apiFinanzenSepaXml(jahr, einzugsdatum, modus) {
  return Api.ausfuehren('apiFinanzenSepaXml', 'sepa_lauf', function (ktx) {
    return Finanzen.sepaXml(ktx, finanzenZahl_(jahr), einzugsdatum || null, modus === 'erneut' ? 'erneut' : 'neu');
  });
}

/** Klärliste (Waisen, Mandate, Beitragsverhältnisse …). */
function apiFinanzenKlaerliste(jahr) {
  return Api.ausfuehren('apiFinanzenKlaerliste', 'konto_lesen', function (ktx) { return Finanzen.klaerliste(ktx, finanzenZahl_(jahr)); });
}

/** Tarifwechsel-Vorschläge (Altersgrenzen der Beitragsarten). */
function apiFinanzenTarifwechsel(jahr) {
  return Api.ausfuehren('apiFinanzenTarifwechsel', 'konto_lesen', function (ktx) { return Finanzen.tarifwechsel(ktx, finanzenZahl_(jahr)); });
}

/** Ausgewählte Tarifwechsel übernehmen (aktualisiert Beitragsverhältnis/Zuordnung). */
function apiFinanzenTarifwechselUebernehmen(jahr, mitgliedIds) {
  return Api.ausfuehren('apiFinanzenTarifwechselUebernehmen', 'mitglied_bearbeiten', function (ktx) {
    return Finanzen.tarifwechselUebernehmen(ktx, finanzenZahl_(jahr), Array.isArray(mitgliedIds) ? mitgliedIds.map(finanzenZahl_) : []);
  });
}

/** Vorschau einer Beitragsänderung ab 01.01. des Jahres (Tarife, Wirkung je Konto). */
function apiFinanzenBeitragsaenderungVorschau(jahr, eingabe) {
  return Api.ausfuehren('apiFinanzenBeitragsaenderungVorschau', 'konto_lesen', function (ktx) {
    return Finanzen.beitragsaenderungVorschau(ktx, finanzenZahl_(jahr), eingabe || {});
  });
}

/** Beitragsänderung übernehmen (ändert Beitragsarten mit Stichtag; braucht zusätzlich die Finanzsicht). */
function apiFinanzenBeitragsaenderungUebernehmen(jahr, eingabe) {
  return Api.ausfuehren('apiFinanzenBeitragsaenderungUebernehmen', 'stammdaten_bearbeiten', function (ktx) {
    if (!Rechte.darf(ktx, 'konto_lesen')) throw Fehler.keinZugriff();
    return Finanzen.beitragsaenderungUebernehmen(ktx, finanzenZahl_(jahr), eingabe || {});
  });
}

/**
 * Buchhaltungs-Export eines Jahres (ohne IBAN). Braucht Finanzsicht (konto_lesen) UND export –
 * „export“ allein haben auch Abteilungs- und Jugendleiter (Befund K1 der Sicherheitsprüfung).
 */
function apiFinanzenBuchhaltung(jahr) {
  return Api.ausfuehren('apiFinanzenBuchhaltung', 'konto_lesen', function (ktx) {
    if (!Rechte.darf(ktx, 'export')) throw Fehler.keinZugriff();
    return Finanzen.buchhaltung(ktx, finanzenZahl_(jahr));
  });
}

/** Im Browser erzeugten Export protokollieren (Liste, Anzahl). */
function apiFinanzenExportVermerken(liste, anzahl) {
  return Api.ausfuehren('apiFinanzenExportVermerken', 'export', function (ktx) { return Finanzen.exportVermerken(ktx, String(liste || ''), finanzenZahl_(anzahl)); });
}

/** Offene Sollstellungen von Überweisern/Barzahlern (Grundlage für Rechnungen). */
function apiFinanzenRechnungen(jahr) {
  return Api.ausfuehren('apiFinanzenRechnungen', 'konto_lesen', function (ktx) { return Finanzen.rechnungen(ktx, finanzenZahl_(jahr)); });
}

/** Summen aller Beitragsjahre (alle Sollstellungen). */
function apiFinanzenJahresuebersicht() {
  return Api.ausfuehren('apiFinanzenJahresuebersicht', 'konto_lesen', function (ktx) { return Finanzen.jahresuebersicht(ktx); });
}
