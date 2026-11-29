# Block 13 – Verwaltung: Benutzer, Einstellungen, Stammdaten, Datenqualität, System, Messwerte, Testdaten

**Rolle:** MV (Gegenprobe VS; KA/AL/JL: kein Zugang) · **Code:** `src/client/ansicht_verwaltung.html`, `ansicht_messwerte.html`, `src/api/Verwaltung.js`, `src/modul/Verwaltung.js`, `src/modul/Testdaten.js`, `src/lib/pruefregeln.js`
Reiter: Benutzer · Einstellungen · Stammdaten · Datenqualität · System

## Benutzer

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T13-01 | Benutzerliste, „Rechte je Rolle“ | Matrix wie `src/lib/rechte.js` | ✓ lokal | Tabelle identisch mit `Rechte.MATRIX` (5 Rollen, Sichtklassen, Aktionen); 360 px ohne waagrechtes Scrollen |
| T13-02 | „Zugang anlegen“ (E-Mail, Rolle, Abteilung bei AL, aktiv) | angelegt; Person kann sich sofort (nach Cache) anmelden | ✓ lokal | angelegt, neue Person startet sofort mit Kassier-Ansichten; fremde Domain → Hinweis. Cache-Verhalten (5 min) nur in Google prüfbar |
| T13-03 | AL ohne Abteilung | Prüfung/Hinweis | ✓ lokal | Feldfehler „Für Abteilungsleiter bitte die Abteilung wählen.“ |
| T13-04 | Zweite Rolle für dieselbe E-Mail | zweite Zeile, Rechte vereinigt | ✓ lokal | zweite Zeile, Rechte vereinigt (Kassier+AL), Mehrfachrollen-Warnung angezeigt; gleiche Rolle doppelt (auch GROSS geschrieben) abgewiesen |
| T13-05 | Deaktivieren | Zugang weg (Block 01, T01-02) | ✓ lokal | danach apiStart „Kein Zugriff.“; Cache-Wartezeit nur in Google |
| T13-06 | Eigene Rolle entziehen | Warnung/Schutz, man sperrt sich nicht aus | ✓ lokal | deaktivieren und Rolle wechseln abgewiesen: „Sie können sich nicht selbst die letzte Verwaltungsrolle entziehen …“ |

## Einstellungen

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T13-10 | Gruppen (Mitgliedsnummer, Jugendalter, Familie, Tarifwechsel, Löschfristen, Mail, Impressum …) | Werte angezeigt mit Erklärung | ✓ lokal | 11 Bereiche (Verein … Betrieb & Technik, Systemzähler), jede Einstellung mit Erklärung, Marken „offen“/„prüfen“ |
| T13-11 | Wert ändern → „Speichern“ | gespeichert; wirkt (z. B. `jugend_bis_alter` → JL-Sicht) | ✓ lokal | `jugend_bis_alter` 18 → 14: JL sieht 42 statt 56 Jugendliche |
| T13-12 | Ungültiger Wert (Text in Zahl, ja/nein falsch, URL ohne https) | abgewiesen | ✗ lokal | F-1302: Zahl/URL/Betrag/Gläubiger-ID werden geprüft, aber `sepa_vier_augen`, `mail_aktiv`, `mail_test_an`, `mail_logo_url`, `familie_*`, `mail_max_je_lauf`, `verein_iban` u. a. nehmen jeden Text an |

## Stammdaten

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T13-20 | Tabellen Abteilung, Funktionsart, Beitragsart, Qualifikationsart (Nachweisarten), Ehrungsregel (Ehrungsstufen), Aufbewahrungsfrist; Vorlagen unter Schreiben → Vorlagen | anzeigbar | ✓ lokal | 6 Arten: Abteilungen, Funktionsarten, Beitragsarten, Nachweisarten, Ehrungsstufen, Aufbewahrungsfristen. **Testplan korrigiert:** Vorlagen liegen unter Schreiben → Vorlagen, nicht unter Stammdaten |
| T13-21 | „Neu“ / bearbeiten / aktiv=nein | gespeichert, in Auswahllisten (in)aktiv | ~ lokal | aktiv=nein gespeichert, Filter „nur aktive/ruhende“, Mitglied-Formulare bieten Ruhendes nicht an, Zugang-Dialog zeigt „(ruht)“. Aber: Erfolgsmeldung „Gespeichert.“ verschwindet sofort (F-1306) |
| T13-22 | Beitragsart Familienbeitrag: max_erwachsene, max_kinder, kinder_bis_alter, ausbildung_bis_alter, Gemeinschaft | wirkt in Block 04/07 | ~ lokal | Felder im Dialog nur bei „Als Gemeinschaft“, Speichern geht; Wirkung in Block 04/07 hier nicht geprüft |
| T13-23 | Alter von/bis, gültig ab, Betrag vorher | korrekt | ✗ lokal | F-1303: gültig ab / Betrag vorher korrekt gespeichert, aber Alter von 30 bis 20 und Betrag −5 werden angenommen |
| T13-24 | „Schlüssel im Online-Formular“ | gespeichert (Block 05) | ✓ lokal | `online_schluessel` gespeichert; Wirkung im Import siehe Block 05 |
| T13-25 | Abteilung: BLSV-Sportart, meldepflichtig | wirkt in BLSV-Bericht | ✓ lokal | Fußball meldepflichtig=nein → fehlt im BLSV-Bestand (144 Personen weniger in den Sportarten) |
| T13-26 | Funktionsart: FZ-pflichtig, ehrungsfähig | wirkt in Nachweise/Ehrungen | ✓ lokal | Funktionsart FZ-pflichtig=ja → Nachweis-Übersicht 28 → 29 Personen; „ehrungsfähig“ nicht einzeln geprüft |
| T13-27 | CSV je Stammdaten-Tabelle | ja | ✗ lokal | F-1310: in keiner Stammdaten-Art ein CSV-Knopf |

## Datenqualität, System, Messwerte, Testdaten

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T13-30 | Datenqualität: 27 Prüfregeln + Beitragsregeln, je Regel Anzahl (Filter „Regel“) | Klick öffnet betroffene Datensätze | ✓ lokal | **Testplan korrigiert:** 27 feste Regeln + Beitragsregeln; Filter „Regel“ zeigt je Regel die Anzahl; Klick öffnet Mitglied bzw. Konto |
| T13-31 | Fehler beheben → Reiter Datenqualität erneut öffnen (prüft neu) | Zahl sinkt | ✓ lokal | Funktion beendet → „Gleiche Funktion …“ 3 → 2. Es gibt keinen Knopf „neu prüfen“ – Reiter erneut öffnen prüft neu |
| T13-32 | System: „Zeilen je Tabelle“ | plausibel | ✓ lokal | Zeilenzahlen stimmen mit den Tabellen überein |
| T13-33 | „Snapshot neu aufbauen“ (leert zugleich die Caches) | Meldung, danach Daten aktuell | ✓ lokal | „Snapshot neu aufgebaut und geladen.“ **Testplan korrigiert:** kein eigener Knopf „Cache leeren“ – der Neuaufbau leert Benutzer-, Konfig- und Prüf-Cache mit |
| T13-34 | „Messwerte“ → Ansicht Messwerte: Ansicht, Anzahl, Browser ms, Cache; „Leeren“ | Werte da, leeren geht | ✓ lokal | Ansicht mit Start-bis-bedienbar, Tabelle je Funktion (Anzahl, Client/Server ms, Sheets); Messmodus + „Leeren“ gehen; echte Server-ms nur in Google aussagekräftig |
| T13-40 | „Testdaten einspielen (Test-Umgebung)“: Datei wählen → „Einspielen“ | Rückfrage (löscht Bewegungsdaten!), Fortschritt, Meldung je Tab | ✓ lokal | Rückfrage „… werden gelöscht … nicht rückgängig“, Fortschritt „Tab … (n %)“, Meldung je Tab; 1280 und 360 px |
| T13-41 | In Produktion bzw. ohne `TESTUMGEBUNG = ja` | Abschnitt **nicht** sichtbar | ✓ lokal | ohne `TESTUMGEBUNG` kein Abschnitt; mit `ja`, aber Dateiname ohne „TEST“ → Grund angezeigt, Server weist ab |
| T13-42 | **KA/AL/JL**: Verwaltung per Link | kein Zugriff | ~ lokal | Navigation ohne Verwaltung, alle Aufrufe serverseitig abgewiesen (+ Protokoll). Per Link: leere Ansicht „Verwaltung“ ohne Hinweis (F-1304) |

## Ergebnis

| Datum | Tester | Rolle(n) | Gerät/Browser | ✓ | ✗ | ~ | – | Fehler-IDs |
|---|---|---|---|---|---|---|---|---|
| 2026-11-29 | Claude (lokal, test/ui/harness.js) | MV, VS, KA, AL, JL | Chromium headless (Playwright), 1280 px + 360 px | 19 | 3 | 3 | 0 | F-1302, F-1303, F-1304, F-1306, F-1310 |

Bei ✗ den Befund in `FEHLERLISTE.md` eintragen. Lokaler Lauf 11/2026: Befunde in `ergebnisse/FEHLER_13_14.md`. Allgemeine Prüfpunkte: siehe `00_UEBERSICHT.md`.
