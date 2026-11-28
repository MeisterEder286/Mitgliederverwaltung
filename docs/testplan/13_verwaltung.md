# Block 13 – Verwaltung: Benutzer, Einstellungen, Stammdaten, Datenqualität, System, Messwerte, Testdaten

**Rolle:** MV (Gegenprobe VS; KA/AL/JL: kein Zugang) · **Code:** `src/client/ansicht_verwaltung.html`, `ansicht_messwerte.html`, `src/api/Verwaltung.js`, `src/modul/Verwaltung.js`, `src/modul/Testdaten.js`, `src/lib/pruefregeln.js`
Reiter: Benutzer · Einstellungen · Stammdaten · Datenqualität · System

## Benutzer

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T13-01 | Benutzerliste, „Rechte je Rolle“ | Matrix wie `src/lib/rechte.js` | | |
| T13-02 | „Zugang anlegen“ (E-Mail, Rolle, Abteilung bei AL, aktiv) | angelegt; Person kann sich sofort (nach Cache) anmelden | | |
| T13-03 | AL ohne Abteilung | Prüfung/Hinweis | | |
| T13-04 | Zweite Rolle für dieselbe E-Mail | zweite Zeile, Rechte vereinigt | | |
| T13-05 | Deaktivieren | Zugang weg (Block 01, T01-02) | | |
| T13-06 | Eigene Rolle entziehen | Warnung/Schutz, man sperrt sich nicht aus | | |

## Einstellungen

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T13-10 | Gruppen (Mitgliedsnummer, Jugendalter, Familie, Tarifwechsel, Löschfristen, Mail, Impressum …) | Werte angezeigt mit Erklärung | | |
| T13-11 | Wert ändern → „Speichern“ | gespeichert; wirkt (z. B. `jugend_bis_alter` → JL-Sicht) | | |
| T13-12 | Ungültiger Wert (Text in Zahl, ja/nein falsch, URL ohne https) | abgewiesen | | |

## Stammdaten

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T13-20 | Tabellen Abteilung, Beitragsart, Funktionsart, Qualifikationsart, Ehrungsregel, Aufbewahrungsfrist, Vorlage | anzeigbar | | |
| T13-21 | „Neu“ / bearbeiten / aktiv=nein | gespeichert, in Auswahllisten (in)aktiv | | |
| T13-22 | Beitragsart Familienbeitrag: max_erwachsene, max_kinder, kinder_bis_alter, ausbildung_bis_alter, Gemeinschaft | wirkt in Block 04/07 | | |
| T13-23 | Alter von/bis, gültig ab, Betrag vorher | korrekt | | |
| T13-24 | „Schlüssel im Online-Formular“ | gespeichert (Block 05) | | |
| T13-25 | Abteilung: BLSV-Sportart, meldepflichtig | wirkt in BLSV-Bericht | | |
| T13-26 | Funktionsart: FZ-pflichtig, ehrungsfähig | wirkt in Nachweise/Ehrungen | | |
| T13-27 | CSV je Stammdaten-Tabelle | ja | | |

## Datenqualität, System, Messwerte, Testdaten

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T13-30 | Datenqualität: 24 Prüfregeln, je Treffer Anzahl | Klick öffnet betroffene Datensätze | | |
| T13-31 | Fehler beheben → neu prüfen | Zahl sinkt | | |
| T13-32 | System: „Zeilen je Tabelle“ | plausibel | | |
| T13-33 | „Snapshot neu aufbauen“, Cache leeren | Meldung, danach Daten aktuell | | |
| T13-34 | „Messwerte“ → Ansicht Messwerte: Ansicht, Anzahl, Browser ms, Cache; „Leeren“ | Werte da, leeren geht | | |
| T13-40 | „Testdaten einspielen (Test-Umgebung)“: Datei wählen → „Einspielen“ | Rückfrage (löscht Bewegungsdaten!), Fortschritt, Meldung je Tab | | |
| T13-41 | In Produktion bzw. ohne `TESTUMGEBUNG = ja` | Abschnitt **nicht** sichtbar | | |
| T13-42 | **KA/AL/JL**: Verwaltung per Link | kein Zugriff | | |

## Ergebnis

| Datum | Tester | Rolle(n) | Gerät/Browser | ✓ | ✗ | ~ | – | Fehler-IDs |
|---|---|---|---|---|---|---|---|---|
| | | | | | | | | |

Bei ✗ den Befund in `FEHLERLISTE.md` eintragen. Allgemeine Prüfpunkte: siehe `00_UEBERSICHT.md`.
