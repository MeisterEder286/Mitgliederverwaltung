# Block 11 – Ehrungen, Berichte, Auswertungen

**Rollen:** MV, VS (Gegenprobe AL bei Berichten) · **Code:** `src/client/ansicht_ehrungen.html`, `ansicht_berichte.html`, `ansicht_auswertungen.html`, `src/lib/ehrung.js`, `src/lib/blsv.js`, `src/lib/statistik.js`, `src/lib/auswertung.js`

## Ehrungen

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T11-01 | Jahresliste des Jahres | fällige Ehrungen ab letztem Eintritt; umschaltbar auf Gesamtzeit | | |
| T11-02 | Nachholung früher verpasster Ehrungen | erscheinen mit Hinweis | | |
| T11-03 | Schon verliehene Stufe | keine Doppelehrung | | |
| T11-04 | „Liste übernehmen (n)“ | Ehrungen angelegt (Status vorgesehen) | | |
| T11-05 | Verschieben/Ablehnen mit Bemerkung | gespeichert | | |
| T11-06 | „Markierte verleihen …“ (Datum, Veranstaltung) | Status verliehen | | |
| T11-07 | „JHV-Liste drucken“, CSV, „Urkunden-Daten (CSV)“ | korrekt, Briefanrede | | |
| T11-08 | Veröffentlichung nur mit Einwilligung | Spalte korrekt | | |

## Berichte

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T11-20 | Reiter „BLSV-Bestand“ (nur Vereinssicht) | Altersklassen bis 14 / 15–18 / 19–26 / ab 27, m/w/d, je Sportart | | |
| T11-21 | Prüfliste vor dem Export | fehlende Angaben (Geschlecht, Sportart …) | | |
| T11-22 | Art der Meldung Bestand / Nachmeldung | Nachmeldung nur Neumitglieder/neue Sportart | | |
| T11-23 | „CSV für verein360“ | Format passt | | |
| T11-24 | „Jahresstatistik einfrieren …“ | Rückfrage; danach Jahr fixiert, erneutes Einfrieren abgefangen | | |
| T11-25 | „An den BLSV gemeldet am“ eintragen | gespeichert | | |
| T11-26 | Reiter „Jahresvergleich“ | eingefrorene Jahre, Mitglieder/passiv/Ein-/Austritte/Beitragssoll | | |
| T11-27 | „Geburtstage“, „Jubiläen“ | nur mit Einwilligung; runde markiert | | |
| T11-28 | „Abteilungen“ | Mitglieder, passiv, Leitung aus Funktionen, meldepflichtig | | |
| T11-29 | „Ein- & Austritte“ Zeitraum | Liste mit Grund | | |
| T11-30 | **AL**: Berichte | ohne BLSV/Jahresvergleich, nur eigene Abteilung | | |

## Auswertungen

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T11-40 | Altersgrenzen einstellen („Vorgabe Altersgrenzen“), Stichtag → „Berechnen“ | Ergebnisreiter erscheinen | | |
| T11-41 | Reiter Altersgruppen, Entwicklung, Gesamtzahlen, Abteilungen (Kreuztabelle) | Summen stimmen mit Mitgliederliste | | |
| T11-42 | Beiträge (Beitragsstruktur) – nur mit Finanzsicht | ja | | |
| T11-43 | Altersübergänge 18/19/65 | Link „Tarifwechsel in Finanzen öffnen“ | | |
| T11-44 | Mitgliedsdauer, Wohnorte, Funktionen | plausibel | | |
| T11-45 | Mitgliederlisten kurz/lang | CSV, Drucken | | |
| T11-46 | Zwei Stichtage vergleichen (Vorjahr) | Werte ändern sich plausibel | | |

## Ergebnis

| Datum | Tester | Rolle(n) | Gerät/Browser | ✓ | ✗ | ~ | – | Fehler-IDs |
|---|---|---|---|---|---|---|---|---|
| | | | | | | | | |

Bei ✗ den Befund in `FEHLERLISTE.md` eintragen. Allgemeine Prüfpunkte: siehe `00_UEBERSICHT.md`.
