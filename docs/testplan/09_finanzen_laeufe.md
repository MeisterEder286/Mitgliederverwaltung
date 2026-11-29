# Block 09 – Finanzen: Beitragsänderung, Sollstellungen, SEPA, Rücklastschriften, Rechnungen, Mahnungen

**Rollen:** KA, MV (Vier-Augen: zwei Konten) · **Code:** `src/client/ansicht_finanzen.html`, `src/modul/Finanzen.js`, `src/lib/sollstellung.js`, `src/lib/sepa.js`, `src/lib/beitrag.js`
**Achtung:** Verändert Finanzdaten stark. Reihenfolge einhalten; danach ggf. Testdaten neu einspielen.

## Beitragsänderung (vor Sollstellungen des Jahres)

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T09-01 | Reiter „Beitragsänderung“, Jahr wählen | nur möglich, solange keine Sollstellungen des Jahres existieren | ✓ lokal | Auswahl nur künftige Jahre (2027/2028). |
| T09-02 | Neue Beträge je Beitragsart und Pauschale → „Vorschau berechnen“ | alt/neu je Konto | ✓ lokal | 153 Konten; Konto 6 100→110, Familie 180→190, unveränderte Konten fehlen. |
| T09-03 | „Beitragsänderung übernehmen“ | gespeichert, Vorjahre rechnen mit altem Betrag | ~ lokal | Gespeichert, 2026 rechnet weiter mit 100/180. F-0707: die Regel „Familienbeitrag“ bleibt bei 180 → 24 Abweichungen „Festbetrag weicht ab“. → **behoben 445cb56** |
| T09-04 | „Vorabinformation erstellen“ | Vorlage „Beitragsänderung“ mit `{{beitrag_bisher}}`/`{{beitrag_neu}}` korrekt gefüllt | ✓ lokal | Vorlage „Beitragsänderung“, Jahr 2027, „110,00 € (bisher 100,00 €)“. Bei Eintritt im 2. Halbjahr steht „bisher 50,00 €“ (rechnerisch richtig, im Brief missverständlich). |
| T09-05 | „Weitere Änderung“ | weiterer Durchgang möglich | ✓ lokal |  |
| T09-06 | Jahr mit vorhandenen Sollstellungen | gesperrt mit Hinweis | ✓ lokal | „Für 2027 gibt es bereits 180 Sollstellung(en) …“, kein Übernehmen-Knopf. |

## Sollstellungen

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T09-10 | „Jahreslauf planen …“ → „Probelauf“ | Liste je Konto/Person, Summe, Ausschlüsse mit Grund | ✓ lokal | 180 / 22.150 € = Summe der Einzelberechnung; 29 übersprungen mit Grund. |
| T09-11 | Anlegen | Sollstellungen angelegt; zweiter Lauf legt nichts doppelt an | ✓ lokal | Zweiter Lauf: 0 neu, 180 vorhanden, Anlegen gesperrt. |
| T09-12 | Halbjahresbeitrag (falls Option an) | zwei Sollstellungen | ✓ lokal | **Plan korrigiert:** „halbjahr“ = halber Beitrag bei Eintritt ab 01.07./Austritt bis 30.06. (eine Sollstellung); geprüft: Eintritt 01.10.2026 → 50 €. |
| T09-13 | Neues Mitglied nach Jahreslauf → „Nachzügler anlegen“ | nur Nachzügler, korrekt anteilig/voll laut Regel | ✓ lokal | Erneuter „Jahreslauf planen …“ 2026 legt nur Nachzügler an (1 × 50 €, halbjahr). **Plan:** Knopf heißt „Jahreslauf planen …“, nicht „Nachzügler anlegen“. |
| T09-14 | Umfang des Laufs (gesamt / Nachzügler) | wie gewählt | ✓ lokal | SEPA-Umfang „Nur neue Posten“ 0 / „Auch übermittelte erneut“ 159 nach der Datei. |

## SEPA-Lauf

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T09-20 | „Probelauf“ | Ausschlüsse mit Grund (kein Mandat, Mandat verfallen, Überweiser …), FRST/RCUR je Konto, „Änderung“ bei Mandatsänderung | ✓ lokal | Ausschlüsse mit Grund (Überweisung, bar, Mandat verfallen), FRST 2 / RCUR 157, „RCUR · Änderung“, Warnungen zur Anschrift. |
| T09-21 | Vier-Augen an: „Probelauf freigeben“ mit **anderem** Konto | Freigabe nur durch zweite Person | ~ lokal | Zwei Benutzer (Kassier, MV) nacheinander mit übergebenen Tabellen: ohne Freigabe/mit eigener Freigabe abgelehnt, nach MV-Freigabe erzeugt. F-0706: Freigabe nicht an den Inhalt gebunden. → **behoben 445cb56** |
| T09-22 | „SEPA-Datei erzeugen“ | XML pain.008.001.08 lädt herunter; Summe/Anzahl = Probelauf | ✓ lokal | pain.008.001.08; Grp 159 / 19.675,00 = Probelauf; FRST/RCUR je PmtInf; AmdmntInd + SMNDA beim Bankwechsel. |
| T09-23 | XML in Banking-Testtool/Validator prüfen (optional) | gültig | ✓ lokal | xmllint gegen test/xsd/pain.008.001.08.xsd: validates (Banktest nur bei Google/Hausbank). |
| T09-24 | „Kontrollliste CSV“ | stimmt mit XML überein | ✓ lokal | 159 Zeilen, Summe 19.675, Mandate = XML, IBAN maskiert, Änderung ausgewiesen. |
| T09-25 | Zweiter Lauf direkt danach | nimmt nur, was noch nie eingezogen wurde | ✓ lokal | 0 Posten. |
| T09-26 | „Eingezogene als bezahlt buchen“ | Ist gebucht, Einzugsstand aktualisiert | ✓ lokal | 159 bezahlt, ist = 19.675 €, Einzugsstand aktualisiert. |
| T09-27 | Rücklastschrift einzeln mit Grund erfassen | Gebühr automatisch, Mahnstufe, offen erhöht | ✓ lokal | Gebühr 5 € automatisch, offen/streitig +115 €. **Plan korrigiert:** Mahnstufe bleibt 0; sie steigt erst mit „gemahnt“. |
| T09-28 | Rücklastschrift erscheint im Postausgang | ja | ✓ lokal | „Rücklastschrift – Zahler informieren“ 10 → 11. |

## Rechnungen und Mahnungen

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T09-30 | Reiter „Rechnungen“: Überweiser auswählen → „Rechnungen erstellen“ | Schreiben-Ansicht mit Vorlage Rechnung, Zahlungsziel, Anschrift (abweichende Rechnungsanschrift) | ✓ lokal | Vorlage Rechnung, Jahr 2027, Zahlungsziel +14 Tage, abweichende Anschrift verwendet. |
| T09-31 | Eingang einer Überweisung buchen (Betrag, Buchungsdatum) | Differenz korrekt, offen sinkt | ✓ lokal | Voller Eingang → bezahlt, offen sinkt. |
| T09-32 | Teilzahlung / Überzahlung | Differenz sichtbar | ✗ lokal | F-0702 (A): Teilzahlung 100 von 110 → Status „bezahlt“, offen 0,00 €, Rest verschwindet aus Offen-/Mahnliste; Überzahlung 120 nicht sichtbar. → **behoben 445cb56** |
| T09-33 | Einzugsstand → „Mahnungen erstellen“ | Vorlage Mahnung je Stufe, Gebühren | ✗ lokal | F-0704: auch noch nicht fällige 2027-Posten werden gemahnt; F-0705: Betreff „. Mahnung“ (Mahnstufe leer). → **behoben 445cb56** |
| T09-34 | **AL/JL**: Finanzen | nicht sichtbar | ✓ lokal | AL/JL: weder Finanzen noch Familien; Server „zugriff“. |

## Ergebnis

| Datum | Tester | Rolle(n) | Gerät/Browser | ✓ | ✗ | ~ | – | Fehler-IDs |
|---|---|---|---|---|---|---|---|---|
| 29.11.2026 | Claude (lokal, Harness) | MV, KA, AL, JL | Chromium 1280/360 px | 21 | 2 | 2 | 0 | F-0702, F-0704, F-0705, F-0706, F-0707 |

Bei ✗ den Befund in `FEHLERLISTE.md` eintragen (lokaler Lauf 29.11.2026: `ergebnisse/FEHLER_07_08_09.md`). Allgemeine Prüfpunkte: siehe `00_UEBERSICHT.md`.
