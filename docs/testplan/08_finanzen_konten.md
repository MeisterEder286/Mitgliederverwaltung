# Block 08 – Finanzen: Einzugsstand, Konten, Gemeinschaften, Jahresübersicht, Klärliste, Tarifwechsel

**Rollen:** KA, MV · **Code:** `src/client/ansicht_finanzen.html`, `src/api/Finanzen.js`, `src/modul/Finanzen.js`, `src/lib/beitrag.js`, `src/lib/iban.js`
Reiter: Einzugsstand · Konten · Gemeinschaften · Sollstellungen · SEPA-Lauf · Rechnungen · Jahresübersicht · Klärliste · Tarifwechsel · Beitragsänderung (die Läufe: Block 09)

## Einzugsstand

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T08-01 | Reiter „Einzugsstand“, Beitragsjahr wählen | Soll, eingezogen, offen, Rücklastschriften | ✓ lokal | 2025: 178 / 20.215 € / 19.620 € / offen 605 € = Tabelle (Storno 100 € korrekt ausgenommen). |
| T08-02 | Kachel „ohne gültiges Mandat“ | springt zu Konten mit Filter Mandat-Problem | ✓ lokal | Konten mit Filter „fehlt oder verfallen“ (Konto 4, 5). |
| T08-03 | Kachel „Klärliste: Fehler“ | springt zur Klärliste | ✓ lokal |  |
| T08-04 | „Mahnliste CSV“, Drucken | korrekt | ✓ lokal | 16 Zeilen = Liste, protokolliert. Beträge in CSV als „100,00 €“ (Text) – Buchhaltungs-CSV hat Zahlen. |

## Konten

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T08-10 | Kontenliste, Suche, Filter | IBAN **maskiert** | ✓ lokal | Keine Klartext-IBAN in der Seite (0 von 186); Suche/Filter korrekt. |
| T08-11 | „aufdecken“ | volle IBAN, Eintrag im Protokoll | ✓ lokal | Klartext + BIC, Protokoll „eingesehen“ Beitragskonto/iban. |
| T08-12 | „Konto anlegen“ (Inhaber, IBAN, BIC, Mandatsdatum) | „Mandatsreferenz-Vorschlag“ übernehmbar, gespeichert | ✗ lokal | F-0708: Beim Anlegen kein „Mandatsreferenz-Vorschlag“ (nur beim Bearbeiten); Speichern sonst ✓. → **behoben 445cb56** |
| T08-13 | Ungültige IBAN, ausländische IBAN (Land ISO) | Prüfung korrekt | ✗ lokal | IBAN-Prüfung ✓ (DE falsch, AT/CH richtig). F-0709: Land „Österreich“ wird als „ÖSTERREICH“ gespeichert – keine ISO-Prüfung. → **behoben 445cb56** |
| T08-14 | „Bearbeiten“: neue IBAN, gleicher Inhaber | Mandat bleibt; nächster SEPA-Lauf zeigt „Änderung“ | ✓ lokal | Hinweis „Mandat gilt weiter“, iban_vorher gesetzt; SEPA-Probelauf „RCUR · Änderung“, XML AmdmntInd/SMNDA. |
| T08-15 | Neuer Kontoinhaber | Hinweis neues Mandat nötig | ✗ lokal | Hinweis erscheint, aber F-0701 (A): altes Mandat bleibt „gültig“, nächster SEPA-Lauf zieht mit altem Mandat vom neuen Inhaber ein. → **behoben 445cb56** |
| T08-16 | Abweichende Rechnungsanschrift | gespeichert, auf Rechnung verwendet | ✓ lokal | Gespeichert, Detail zeigt sie; Rechnung adressiert an „Postfach 7, 84030 Landshut“. |
| T08-17 | Zahler „herausnehmen“ / „umhängen“ (mit „Ganze Beitragsgemeinschaft mit umhängen“) | korrekt | ✓ lokal | Herausnehmen mit Hinweis „keine eigene Beitragsart“; Umhängen mit ganzer Gemeinschaft ✓; Einzelperson ohne „ganze Gemeinschaft“ sauber abgelehnt. |
| T08-18 | „Stilllegen“ eines ungenutzten Kontos | stillgelegt, nicht mehr im SEPA | ✓ lokal | Leeres Konto stillgelegt; mit Personen abgelehnt; stillgelegte nicht im Jahreslauf/SEPA. |
| T08-19 | Notizen zum Konto | anlegen/sehen | ✓ lokal |  |
| T08-20 | „Kontenliste CSV“ | maskiert bzw. nach Rechten | ✓ lokal | Nur maskierte IBAN, protokolliert. |
| T08-21 | Beitragsberechnung je Konto | Summe = Einzelbeiträge bzw. Pauschale | ✓ lokal | Pauschale einmal je Gemeinschaft, Einzelbeiträge summiert; Jahreslauf = Summe der Kontoberechnung. |
| T08-22 | **KA**: Konto bearbeiten | nicht möglich (laut Rechtematrix kein `konto_bearbeiten`) | ✓ lokal | Kein Bearbeiten/Stilllegen/Anlegen; Server antwortet „zugriff“. |

## Gemeinschaften, Jahresübersicht, Klärliste, Tarifwechsel

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T08-30 | „Gemeinschaft anlegen“ (Familie/Ehepaar, Regel, Festbetrag) | angelegt | ✓ lokal | Ohne Festbetrag wird der Regelbetrag (180) als Festbetrag gespeichert. |
| T08-31 | Regel einer Gemeinschaft ändern | Betrag folgt Regel bzw. Festbetrag | ~ lokal | F-0712: Regelwechsel Familie→Ehegatten lässt den alten Festbetrag (180) stehen, ohne Hinweis im Dialog; neuer Festbetrag wirkt sofort. → **behoben 445cb56** |
| T08-32 | Jahresübersicht | alle Beitragsjahre Soll/Ist/offen | ✓ lokal |  |
| T08-33 | Bezahlhistorie einer Person (Mitglied → Beitrag & Zahlungen) passt zur Jahresübersicht | ja | ✓ lokal | Konto 146: Jahre/Soll/Ist/Gebühr/offen passen zur Jahresübersicht. |
| T08-34 | Klärliste | Mitglieder ohne Konto, ungültige Mandate, Waisen; Klick öffnet Fall | ✓ lokal | Mandat verfallen, Anschrift, Tarif/Alter; Klick auf Konto bzw. Person öffnet Fall. (Waisen im Datensatz nicht vorhanden.) |
| T08-35 | Klärfall beheben → Liste aktualisiert | verschwindet | ✓ lokal | Neues Mandat für Konto 4 → verschwindet. |
| T08-36 | Tarifwechsel: Stichtagsjahr wählen | Personen mit Altersübergang (z. B. Kinder→Erwachsene) | ✓ lokal | Stichtag 2027 vorgewählt: Jugend→Erwachsene. |
| T08-37 | „Ausgewählte übernehmen“ | Beitragsart gewechselt, gültig ab Stichtag | ✓ lokal | Übernommen und protokolliert. **Plan korrigiert:** die Beitragsart wechselt sofort (es gibt kein „gültig ab“); deshalb erst nach den Sollstellungen des laufenden Jahres übernehmen. |
| T08-38 | Aus Auswertungen „Tarifwechsel in Finanzen öffnen“ | landet hier | ✗ lokal | F-0710: landet im zuletzt genutzten Finanzen-Reiter (z. B. Konten), nicht in Tarifwechsel. → **behoben 445cb56** |
| T08-39 | „Buchhaltungs-Export (CSV)“ | Inhalt plausibel, protokolliert | ✓ lokal | 182 Zeilen, Summe Soll/Ist = Jahresübersicht, protokolliert. |

## Ergebnis

| Datum | Tester | Rolle(n) | Gerät/Browser | ✓ | ✗ | ~ | – | Fehler-IDs |
|---|---|---|---|---|---|---|---|---|
| 29.11.2026 | Claude (lokal, Harness) | MV, KA | Chromium 1280/360 px | 22 | 4 | 1 | 0 | F-0701, F-0708, F-0709, F-0710, F-0712 |

Bei ✗ den Befund in `FEHLERLISTE.md` eintragen (lokaler Lauf 29.11.2026: `ergebnisse/FEHLER_07_08_09.md`). Allgemeine Prüfpunkte: siehe `00_UEBERSICHT.md`.
