# Block 06 – Abteilungsleitung, Jugendleitung, Funktionen, Nachweise

**Rollen:** AL, JL, MV · **Code:** `src/client/ansicht_mitglieder.html` (Meine Abteilung, Zuordnen), `ansicht_funktionen.html`, `ansicht_nachweise.html`, `src/api/Nachweise.js`, `src/modul/Nachweise.js`, `src/lib/fristen.js`

## Abteilungsleitung (AL)

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T06-01 | „Meine Abteilung“ | nur Mitglieder der eigenen Abteilung mit Kontakt, Geburtsdatum | | |
| T06-02 | Filter aktiv/passiv, Alter, Funktion | korrekt | | |
| T06-03 | Zuordnen: Nachname + Mitgliedsnummer (genau 1 Treffer) | „Zuordnen“ möglich, danach in Abteilung | | |
| T06-04 | Zuordnen: Nachname + Geburtsdatum | ebenso | | |
| T06-05 | Nur Nachname / falsche Kombination | **keine Trefferliste**, nur „nicht gefunden“ | | |
| T06-06 | Gleiche Suche zweimal absenden / alte Seite erneut absenden | Einmal-Token: zweiter Versuch abgewiesen | | |
| T06-07 | Mitglied → Abteilungen → „beenden“ | aus Abteilung genommen, Vereinsmitgliedschaft bleibt | | |
| T06-08 | AL hat **keinen** Austritt-Knopf | ja | | |
| T06-09 | Funktion eintragen nur mit Ämtern der eigenen Abteilung | andere Abteilungen nicht wählbar | | |
| T06-10 | Mitglied fremder Abteilung per Link | kein Zugriff | | |

## Funktionen (MV, AL)

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T06-20 | Funktionen-Liste | Ämterhistorie mit von/bis, Filter aktiv | | |
| T06-21 | „Funktion eintragen“ (Art, Abteilung, Zusatz, gewählt am) | gespeichert | | |
| T06-22 | „beenden“ mit Datum/Grund | bis-Datum gesetzt, **nicht gelöscht** | | |
| T06-23 | Funktionsart mit Nachweispflicht | Person erscheint in Nachweise-Ampel | | |

## Nachweise (MV, AL, JL)

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T06-30 | Reiter „Führungszeugnisse“ | Ampel je Trainer/Betreuer (fehlt/fällig/ok) | | |
| T06-31 | „Einsichtnahme erfassen“ | **nur** Datum + „ohne einschlägigen Eintrag“, kein Upload, kein Freitext zu Inhalten | | |
| T06-32 | Wiedervorlage/Frist | korrekt berechnet, Ampel wird grün | | |
| T06-33 | „Fälligkeitsliste drucken“, CSV | korrekt | | |
| T06-34 | „Fristen aller Vermerke neu berechnen“ (MV) | läuft, Meldung | | |
| T06-35 | Reiter „Lizenzen & Kurse“ → „Lizenz / Kurs erfassen“ | gespeichert, Ablauf sichtbar | | |
| T06-36 | „Markierte Vermerke löschen“ (MV) | Rückfrage, gelöscht, protokolliert | | |
| T06-37 | Löschfrist ab Ende der letzten pflichtigen Funktion | stimmt (Funktion beenden und prüfen) | | |
| T06-38 | **JL**: Sicht | Jugendmitglieder (bis `jugend_bis_alter`) + alle Funktionsträger mit Nachweispflicht | | |
| T06-39 | **KA**: Nachweise | nicht sichtbar | | |

## Ergebnis

| Datum | Tester | Rolle(n) | Gerät/Browser | ✓ | ✗ | ~ | – | Fehler-IDs |
|---|---|---|---|---|---|---|---|---|
| | | | | | | | | |

Bei ✗ den Befund in `FEHLERLISTE.md` eintragen. Allgemeine Prüfpunkte: siehe `00_UEBERSICHT.md`.
