# Block 11 – Ehrungen, Berichte, Auswertungen

**Rollen:** MV, VS (Gegenprobe AL bei Berichten) · **Code:** `src/client/ansicht_ehrungen.html`, `ansicht_berichte.html`, `ansicht_auswertungen.html`, `src/lib/ehrung.js`, `src/lib/blsv.js`, `src/lib/statistik.js`, `src/lib/auswertung.js`

## Ehrungen

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T11-01 | Jahresliste des Jahres | fällige Ehrungen ab letztem Eintritt; Gesamtzeit über Einstellung `ehrung_zaehlweise = gesamt` (bei Wiedereintritt zeigt die Liste beide Zählweisen) | ✓ lokal | Liste je Jahr, Kacheln, Zählweise-Zeile; bei Wiedereintritt Vergleich beider Zählweisen. **Plan korrigiert:** Umschalten über Einstellung ehrung_zaehlweise, nicht in der Ansicht – beide Werte geprüft |
| T11-02 | Nachholung: offene (fällige/verschobene) Ehrungen aus Vorjahren | erscheinen mit Hinweis (nie angelegte Altstufen erscheinen nicht – gewollt) | ~ lokal | offene Vorjahres-Ehrungen erscheinen (Kachel „offen aus Vorjahren“, Spalte fällig), verschobene mit „nachholen“; fällige aus Vorjahr ohne Hinweis → F-1007. Nie angelegte Altstufen erscheinen nicht (gewollt) |
| T11-03 | Schon verliehene Stufe | keine Doppelehrung | ✓ lokal | verliehene Stufe verschwindet, im Folgejahr nicht erneut |
| T11-04 | „Liste übernehmen (n)“ | Ehrungen angelegt (Status vorgesehen) | ✓ lokal | 24 übernommen, Status fällig |
| T11-05 | Verschieben/Ablehnen mit Bemerkung | gespeichert | ✓ lokal | Bemerkung gespeichert; verschobene bleibt (auch Folgejahr), abgelehnte verschwindet |
| T11-06 | „Markierte verleihen …“ (Datum, Veranstaltung) | Status verliehen | ✓ lokal | Datum Pflicht (Meldung), 2 markierte verliehen |
| T11-07 | „JHV-Liste drucken“, CSV, „Urkunden-Daten (CSV)“ | korrekt, Briefanrede | ✓ lokal | Druck (abgefangen), CSV und Urkunden-CSV mit Briefanrede, BOM; Exporte protokolliert |
| T11-08 | Veröffentlichung nur mit Einwilligung | Spalte korrekt | ✓ lokal | Spalte „Veröffentlichung erlaubt“ stimmt mit Einwilligung „Ehrungen und Geburtstage …“ (32/32) |

## Berichte

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T11-20 | Reiter „BLSV-Bestand“ (nur Vereinssicht) | Altersklassen bis 14 / 15–18 / 19–26 / ab 27, m/w/d, je Sportart | ✓ lokal | je Sportart + Verein, m/w/d, bis 14/15–18/19–26/ab 27, passiv; Hinweis Mehrfachzählung |
| T11-21 | Prüfliste vor dem Export | fehlende Angaben (Geschlecht, Sportart …) | ✓ lokal | fehlendes Geschlecht, Geburtsdatum, BLSV-Sportart einer meldepflichtigen Abteilung erscheinen |
| T11-22 | Art der Meldung Bestand / Nachmeldung | Nachmeldung nur Neumitglieder/neue Sportart | ✓ lokal | Nachmeldung: Neumitglieder + neue Sportart je Sportart, Liste mit Art |
| T11-23 | „CSV für verein360“ | Format passt | ✓ lokal | CSV BLSV_Bestand_…csv mit BOM, Spalten Sportart/gesamt/m/w/d/Altersklassen. Abgleich mit aktueller verein360-Vorlage nur real möglich |
| T11-24 | „Jahresstatistik einfrieren …“ | Rückfrage; danach Jahr fixiert, erneutes Einfrieren abgefangen | ✓ lokal | Rückfrage, 5 Zeilen; zweites Einfrieren mit klarer Meldung abgefangen |
| T11-25 | „An den BLSV gemeldet am“ eintragen | gespeichert | ✓ lokal | blsv_gemeldet_am gespeichert – nur im Einfrieren-Dialog, nachträglich nicht änderbar |
| T11-26 | Reiter „Jahresvergleich“ | eingefrorene Jahre, Mitglieder/passiv/Ein-/Austritte/Beitragssoll | ✓ lokal | eingefrorenes Jahr + aktueller Stand, Beitragssoll, Diagramm |
| T11-27 | „Geburtstage“, „Jubiläen“ | nur mit Einwilligung; runde markiert | ✓ lokal | Geburtstage mit Spalte Veröffentlichung, Haken „nur mit Einwilligung“ filtert, runde markiert; Jubiläen mit Veröffentlichung |
| T11-28 | „Abteilungen“ | Mitglieder, passiv, Leitung aus Funktionen, meldepflichtig | ✓ lokal | Mitglieder/passiv (Fußball 156 = Auswertung), Leitung aus Funktionen, meldepflichtig, ruht |
| T11-29 | „Ein- & Austritte“ Zeitraum | Liste mit Grund | ✓ lokal | Zeitraum wählbar, Austritte mit Grund, Kacheln Ein-/Austritte/Saldo |
| T11-30 | **AL**: Berichte | ohne BLSV/Jahresvergleich, nur eigene Abteilung | ✗ lokal | ohne BLSV/Jahresvergleich (API abgewiesen), Geburtstage eingeschränkt; Reiter „Abteilungen“ zeigt aber alle Abteilungen mit 0 Mitgliedern → F-1004 (C) |

## Auswertungen

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T11-40 | Altersgrenzen einstellen („Vorgabe Altersgrenzen“), Stichtag → „Berechnen“ | Ergebnisreiter erscheinen | ✓ lokal | Vorgabe setzt Grenzen, Berechnen → 10 Reiter |
| T11-41 | Reiter Altersgruppen, Entwicklung, Gesamtzahlen, Abteilungen (Kreuztabelle) | Summen stimmen mit Mitgliederliste | ✓ lokal | Altersgruppen-Summe 268 = aktive der Mitgliederliste; Kreuztabelle Diagonale = Berichte/Abteilungen |
| T11-42 | Beiträge (Beitragsstruktur) – nur mit Finanzsicht | ja | ✓ lokal | Beiträge für MV, VS, KA; nicht für AL |
| T11-43 | Altersübergänge 18/19/65 | Link „Tarifwechsel in Finanzen öffnen“ | ~ lokal | Liste 18/19/65 mit Wechsel; Link öffnet Finanzen, aber nicht den Reiter Tarifwechsel → F-1006 |
| T11-44 | Mitgliedsdauer, Wohnorte, Funktionen | plausibel | ✓ lokal | plausibel, keine leeren/NaN-Werte |
| T11-45 | Mitgliederlisten kurz/lang | CSV, Drucken | ✓ lokal | CSV kurz/lang (268 Zeilen), Druck abgefangen |
| T11-46 | Zwei Stichtage vergleichen (Vorjahr) | Werte ändern sich plausibel | ✗ lokal | Stichtag 01.01.2025: 46 „ausgetreten“ statt ~27 – später Eingetretene zählen als ausgetreten → F-1005 (B) |

## Ergebnis

| Datum | Tester | Rolle(n) | Gerät/Browser | ✓ | ✗ | ~ | – | Fehler-IDs |
|---|---|---|---|---|---|---|---|---|
| 29.11.2026 | Claude (automatisiert, test/ui/harness) | MV, VS, KA, AL | Chromium 1280 px + 360 px | 22 | 2 | 2 | 0 | F-1004, F-1005, F-1006, F-1007 |

Befunde dieses Laufs: `ergebnisse/FEHLER_10_11_12.md`. Bei ✗ den Befund in `FEHLERLISTE.md` eintragen. Allgemeine Prüfpunkte: siehe `00_UEBERSICHT.md`.
