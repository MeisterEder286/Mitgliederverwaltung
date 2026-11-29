# Block 02 – Startseite und Dashboard

**Rollen:** MV, KA, AL, VS · **Code:** `src/client/ansicht_start.html`, `ansicht_dashboard.html`, `src/api/Start.js`, `src/api/Dashboard.js`, `src/lib/dashboard.js`

## Startseite

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T02-01 | Startseite mit **MV** | Kacheln in Gruppen „Mitglieder“, „Zu erledigen“, „Finanzen“ | ✓ lokal | Gruppen Mitglieder / Zu erledigen / Finanzen (MV, VS); 1280 und 360 px ohne Querscrollen |
| T02-02 | Kachel mit 0 in „Zu erledigen“ | grau gestrichelt mit „0“ (bedeutet „nichts zu tun“; kein eigener Text) | ✓ lokal | DSGVO-Anfragen und Wiedervorlagen mit 0: grau gestrichelt. Testplan präzisiert: „nichts zu tun“ ist die Bedeutung, kein angezeigter Text (BEDIENUNG „Start“) |
| T02-03 | Jede Kachel anklicken | führt zur passenden, vorgefilterten Liste; Zahl stimmt mit Listenlänge überein | ✗ lokal | F-0201: „Neuaufnahmen 2026“ (8) öffnet ungefilterte Liste (268). F-0203: „offene Ehrungen“ bei KA/AL/JL → „Kein Zugriff“. F-0205: FZ-Kacheln AL ≠ Nachweise. Übrige stimmen (aktiv 268=268, gekündigt 3, Jugend 53, Ehrungen 11, Datenfehler 4, offene Beiträge 16); FZ-, Datenqualitäts-, Rücklastschrift-Kachel öffnen die Ansicht ohne Vorfilter → behoben in 7da6c66, UI-Test ergänzt. |
| T02-04 | Schnellsuche: Nachname, Mitgliedsnummer, Ort | Vorschläge erscheinen | ✗ lokal | F-0202: Nachname ✓, Nummer (exakt) ✓, **Ort: keine Vorschläge** (Enter/„Suchen“ findet über die Liste trotzdem 15 Treffer). Teil-Nummer liefert nichts → behoben in 7da6c66, UI-Test ergänzt. |
| T02-05 | Suche „Mueller“ findet „Müller“ (und umgekehrt) | Umlaute egal | ✓ lokal | „Poeschl“ ↔ „Pöschl“ beide Richtungen |
| T02-06 | Pfeiltasten / Enter / Escape in den Vorschlägen | wählen / öffnen / schließen | ✓ lokal | Pfeil runter/hoch, Enter öffnet Mitglied, Escape schließt; Mausklick auf Vorschlag ✓ |
| T02-07 | „Suchen“-Knopf bzw. „alle anzeigen“ | Mitgliederliste mit Suchbegriff | ✓ lokal | „Suchen“ mit mehreren Treffern → Mitgliederliste mit Suchbegriff, Status „alle“ |
| T02-08 | Geburtstage der Woche | aktive Personen (nur mit Sichtklasse „Kontakt“, interne Liste – Einwilligung gilt erst für Berichte → Gemeindeblatt); Alter stimmt | ✓ lokal | Alter („wird“) stimmt für 5 Personen. **Testplan korrigiert:** die Startseiten-Liste ist intern und prüft keine Einwilligung (gewollt laut Code: nur Sichtklasse „kontakt“); die Einwilligung gilt für Berichte → Gemeindeblatt |
| T02-09 | Wiedervorlagen | bis zu 5 fällige Einträge, Klick öffnet Notiz/Person | ✓ lokal | 7 fällige angelegt → Kachel 7, Liste zeigt 5 + „alle anzeigen“; Klick öffnet Mitglied, Reiter Notizen |
| T02-10 | Kachel „neue Online-Aufnahmeanträge“ (falls Eingang eingerichtet) | Zahl stimmt, führt zum Import | ✓ lokal | Eingangstabelle simuliert: Kachel 4 → Beitritte importieren, Liste 4 offen. Echte Eingangstabelle: in Google prüfen |
| T02-11 | Startseite mit **KA** | Finanz-Kacheln, keine Nachweis-/Datenschutz-Kacheln | ✗ lokal | Finanz-Kacheln ✓, keine FZ-/DSGVO-Kacheln ✓; aber F-0203: Kachel „offene Ehrungen“ sichtbar, Klick → „Kein Zugriff“ → behoben in 7da6c66, UI-Test ergänzt. |
| T02-12 | Startseite mit **AL** | Kennzahlen nur der eigenen Abteilung | ✗ lokal | „158 aktiv in meiner Abteilung“, keine Finanzen ✓; F-0205: FZ-Kacheln 3 rot/1 gelb, Nachweise zeigt 2/0 (Funktionen anderer Abteilungen mitgezählt); F-0203 Ehrungen-Kachel → behoben in 7da6c66, UI-Test ergänzt. |
| T02-13 | Startseite mit **JL** | nur Jugend-/Nachweisbezug | ✗ lokal | Reiner JL (eigene Testdaten): Jugend + FZ ✓, aber F-0203 Ehrungen-Kachel. Testkonto AL+JL: F-0204 Kachel „aktiv in meiner Abteilung“ zählt Jugend anderer Abteilungen mit → behoben in 7da6c66, UI-Test ergänzt. |

## Dashboard (VS, MV, KA)

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T02-20 | Dashboard öffnen | Kacheln: aktuell, Veränderung, Eintritte, Austritte, Beiträge, Ehrungen | ✓ lokal | 6 Kacheln: 268 / +8 / 8 / 0 / 19.145,00 € / 11 |
| T02-21 | Jahr umschalten (aktuell, Vorjahr, älteres Jahr) | alle Diagramme/Kacheln passen sich an | ✓ lokal | 2026, 2025, 2020: Kacheln („zum 31.12.“), Verlauf, Einnahmen, Altersstruktur-Stichtag, Austrittsgründe passen sich an; Ehrungs-Vorschau bleibt bewusst ab heute |
| T02-22 | Mitgliederverlauf | Monatsendbestand, Vorjahr gestrichelt, Ein-/Austritte je Monat | ✓ lokal | Monatsende-Bestand, Vorjahr gestrichelt, Dezember (Zukunft) „–“; Ein-/Austritte als Balken |
| T02-23 | Einnahmen (nur mit Finanzsicht) | je Monat nach Buchungsdatum; Soll/Ist/offen/Quote je Beitragsjahr | ✓ lokal | Monate nach Buchungsdatum; Soll/Ist/Offen/Quote/Rücklastschriften je Beitragsjahr; KA sieht Einnahmen |
| T02-24 | Ehrungs-Vorschau 6 Jahre | Anzahl je Jahr, Tabelle je Ehrung; „Ehrungen öffnen“ führt hin | ~ lokal | Säulen 10/25/19/18/18/14, Hinweis „1 aus Vorjahren“, „Ehrungen öffnen“ ✓. F-0206: Tabelle zeigt fünfmal „Geburtstagsgruß“ ohne Stufe – Zeilen nicht unterscheidbar → behoben in 7da6c66, UI-Test ergänzt. |
| T02-25 | Altersstruktur, Abteilungen, Austrittsgründe | plausibel zum Datenbestand | ✓ lokal | Altersgruppen summieren auf 268; Austrittsgründe zählen eingegangene Kündigungen mit (Hinweis steht in der Karte) |
| T02-26 | Zu jedem Diagramm „Zahlen“-Tabelle aufklappen | Werte = Diagramm | ✓ lokal | 3 aufklappbare Tabellen (Verlauf 12 Monate, Einnahmen, Ehrungen) = Diagrammwerte |
| T02-27 | Keine Namen im Dashboard | nur Zahlen | ✓ lokal | kein Nachname aus dem Bestand im Dashboard-Text |
| T02-28 | Gegenprobe: „Mitglieder aktuell“ = Mitgliederliste Status aktiv | gleich | ✓ lokal | 268 = Mitgliederliste Status aktiv (268 angezeigt) |
| T02-29 | Dashboard mit **KA** (Einnahmen sichtbar), **AL** (kein Dashboard) | wie Rechte | ✓ lokal | KA: Einnahmen ja, Ehrungen nein; AL/JL: kein Navigationspunkt. Direkt aufgerufen zeigt die Oberfläche einen leeren Rahmen + „Kein Zugriff.“ (Server liefert nichts) – siehe F-0211 |
| T02-30 | Hell/Dunkel-Modus des Systems, Handy | Diagramme lesbar | ✓ lokal | App hat keinen Dunkelmodus (bleibt hell, lesbar bei Dark-Mode-Emulation); 360 px ohne Querscrollen, Soll/Ist-Tabelle scrollt in sich |

## Ergebnis

| Datum | Tester | Rolle(n) | Gerät/Browser | ✓ | ✗ | ~ | – | Fehler-IDs |
|---|---|---|---|---|---|---|---|---|
| 29.11.2026 | Claude (lokal, test/ui/harness.js) | MV, KA, AL, JL, AL+JL, VS | Chromium 1280 px / 360 px | 18 | 5 | 1 | 0 | F-0201 … F-0206, F-0211 (`ergebnisse/FEHLER_02_05_06.md`) |

Bei ✗ den Befund in `FEHLERLISTE.md` eintragen (lokaler Lauf 29.11.2026: `ergebnisse/FEHLER_02_05_06.md`; Testplan-Korrekturen sind in der Bemerkung vermerkt; „– Google“-Anteile – echte Eingangstabelle, Drive-PDF – stehen in der Bemerkung). Allgemeine Prüfpunkte: siehe `00_UEBERSICHT.md`.
