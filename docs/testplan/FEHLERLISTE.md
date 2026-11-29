# Fehlerliste aus dem Oberflächentest

Jeder Chat trägt hier seine offenen Befunde ein. Erledigte Einträge nicht löschen, sondern Status setzen.

| ID | Block / Testfall | Schwere (A/B/C) | Rolle | Beschreibung (Schritte → Ist → Soll) | Fehler-Nr. | Status | Fix (Commit) |
|---|---|---|---|---|---|---|---|
| F-001 | 03 / T03-35 (auch Datenqualität) | B | MV | Minderjährige können als ihre eigene gesetzliche Vertretung eingetragen sein (`vertreter_mitglied_id` = eigene ID). Folge: E-Mail-Verteiler und Mails gehen an die eigene Adresse des Kindes statt an die Eltern; „Verwaltung → Datenqualität“ meldet nichts, weil nur „ohne Vertretung“ geprüft wird. Im synthetischen Verein 8 Fälle (Generator setzt 17-Jährige, die Zahler ihres Haushalts sind, als eigene Vertretung). Vorschlag: Prüfregel „Vertretung ist die Person selbst / ist minderjährig“ in `src/lib/pruefregeln.js`, Server-Prüfung beim Speichern in `src/modul/Mitglieder.js`, Generator `test/daten/generator.js` korrigieren. | – | behoben | Prüfregel `vertretung_ungueltig`, Speichern weist Selbst-Vertretung ab, Verteiler/Mail nur an andere volljährige Vertretung, Generator korrigiert |
| F-002 | 04 / T04-10 | C | MV | Familie mit 3 Erwachsenen (36, 54, 56) und Familienbeitrag: Vorschau im Formular meldet richtig „3 Erwachsene – Familienbeitrag erlaubt 2“, die Meldung nach dem Speichern aber „Ehetest, Erna: Altersgrenze erreicht (Alter 36 > 17) – gehört nicht mehr in den Familienbeitrag“. Server (`src/lib/familie.js`, bewerte) zählt Personen außer Zahler/Partner als Kinder, der Client (`ansicht_mitglieder.html` zeigeRegelpruefung) nach Alter. Soll: gleiche Zählweise und Formulierung. | – | behoben | Formular zählt wie der Server (Generationenabstand 15 Jahre) |

## Befunde der Teil-Chats (lokaler Durchlauf 29.11.2026)

Details, Ursache und Fix je Befund in `docs/testplan/ergebnisse/`. Alle zusammengeführt auf `claude/pensive-rubin-9clzft`.

| Datei | Blöcke | Befunde | davon A | Status |
|---|---|---|---|---|
| `ergebnisse/FEHLER_02_05_06.md` | 02, 05, 06 | 12 | 1 (F-0205 FZ-Ampel fremder Abteilungen) | alle behoben bzw. weitergegeben (F-0211 → F-1304) |
| `ergebnisse/FEHLER_07_08_09.md` | 07, 08, 09 | 13 | 2 (F-0701 Mandat bei Inhaberwechsel, F-0702 Teilzahlung) | alle behoben |
| `ergebnisse/FEHLER_10_11_12.md` | 10, 11, 12 | 12 | 0 | alle behoben (F-1006 = F-0710) |
| `ergebnisse/FEHLER_13_14.md` | 13, 14 | 10 | 1 (F-1301 stiller Datenverlust bei fehlender Spalte) | alle behoben |
| `ergebnisse/FEHLER_GOOGLE_01_10.md` | 01, 10 (Google-Testumgebung) | 5 | 1 (F-G02 Beitragskonto geht beim Speichern aus direkt geöffnetem Bearbeiten-Link verloren) + F-G01 kritisch (Anlegen scheitert in Google) | F-G01, F-G02 behoben (noch nicht deployt); F-G03…F-G05 offen |
| `ergebnisse/GOOGLE_2026-11-29.md` | Punkte A–G (Google-Testumgebung) | 3 neu (F-G06…F-G08) | 0 | F-G06 behoben (noch nicht deployt); F-G07, F-G08 offen |

**Noch offen: Prüfung in der echten Google-Testumgebung** (alle mit „– Google“/„– Browser“ markierten Fälle sowie eine Stichprobe je Block), außerdem Druck, CSV in Excel, Handy.
