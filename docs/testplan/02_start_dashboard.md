# Block 02 – Startseite und Dashboard

**Rollen:** MV, KA, AL, VS · **Code:** `src/client/ansicht_start.html`, `ansicht_dashboard.html`, `src/api/Start.js`, `src/api/Dashboard.js`, `src/lib/dashboard.js`

## Startseite

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T02-01 | Startseite mit **MV** | Kacheln in Gruppen „Mitglieder“, „Zu erledigen“, „Finanzen“ | | |
| T02-02 | Kachel mit 0 in „Zu erledigen“ | grau gestrichelt, „nichts zu tun“ | | |
| T02-03 | Jede Kachel anklicken | führt zur passenden, vorgefilterten Liste; Zahl stimmt mit Listenlänge überein | | |
| T02-04 | Schnellsuche: Nachname, Mitgliedsnummer, Ort | Vorschläge erscheinen | | |
| T02-05 | Suche „Mueller“ findet „Müller“ (und umgekehrt) | Umlaute egal | | |
| T02-06 | Pfeiltasten / Enter / Escape in den Vorschlägen | wählen / öffnen / schließen | | |
| T02-07 | „Suchen“-Knopf bzw. „alle anzeigen“ | Mitgliederliste mit Suchbegriff | | |
| T02-08 | Geburtstage der Woche | nur Personen mit Einwilligung; Alter stimmt | | |
| T02-09 | Wiedervorlagen | bis zu 5 fällige Einträge, Klick öffnet Notiz/Person | | |
| T02-10 | Kachel „neue Online-Aufnahmeanträge“ (falls Eingang eingerichtet) | Zahl stimmt, führt zum Import | | |
| T02-11 | Startseite mit **KA** | Finanz-Kacheln, keine Nachweis-/Datenschutz-Kacheln | | |
| T02-12 | Startseite mit **AL** | Kennzahlen nur der eigenen Abteilung | | |
| T02-13 | Startseite mit **JL** | nur Jugend-/Nachweisbezug | | |

## Dashboard (VS, MV, KA)

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T02-20 | Dashboard öffnen | Kacheln: aktuell, Veränderung, Eintritte, Austritte, Beiträge, Ehrungen | | |
| T02-21 | Jahr umschalten (aktuell, Vorjahr, älteres Jahr) | alle Diagramme/Kacheln passen sich an | | |
| T02-22 | Mitgliederverlauf | Monatsendbestand, Vorjahr gestrichelt, Ein-/Austritte je Monat | | |
| T02-23 | Einnahmen (nur mit Finanzsicht) | je Monat nach Buchungsdatum; Soll/Ist/offen/Quote je Beitragsjahr | | |
| T02-24 | Ehrungs-Vorschau 6 Jahre | Anzahl je Jahr, Tabelle je Ehrung; „Ehrungen öffnen“ führt hin | | |
| T02-25 | Altersstruktur, Abteilungen, Austrittsgründe | plausibel zum Datenbestand | | |
| T02-26 | Zu jedem Diagramm „Zahlen“-Tabelle aufklappen | Werte = Diagramm | | |
| T02-27 | Keine Namen im Dashboard | nur Zahlen | | |
| T02-28 | Gegenprobe: „Mitglieder aktuell“ = Mitgliederliste Status aktiv | gleich | | |
| T02-29 | Dashboard mit **KA** (Einnahmen sichtbar), **AL** (kein Dashboard) | wie Rechte | | |
| T02-30 | Hell/Dunkel-Modus des Systems, Handy | Diagramme lesbar | | |

## Ergebnis

| Datum | Tester | Rolle(n) | Gerät/Browser | ✓ | ✗ | ~ | – | Fehler-IDs |
|---|---|---|---|---|---|---|---|---|
| | | | | | | | | |

Bei ✗ den Befund in `FEHLERLISTE.md` eintragen. Allgemeine Prüfpunkte: siehe `00_UEBERSICHT.md`.
