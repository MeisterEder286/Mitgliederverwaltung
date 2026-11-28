# Block 03 – Mitglieder: Liste, Suche, Detail, Listen, E-Mail-Verteiler

**Rolle:** MV (Gegenprobe KA, AL) · **Code:** `src/client/ansicht_mitglieder.html`, `src/api/Mitglieder.js`, `src/modul/Mitglieder.js`, `src/client/kern.html` (Tabellen)

## Liste

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T03-01 | Mitglieder öffnen | Grundzustand Status „aktiv“, Anzahl angezeigt | | |
| T03-02 | Suche nach Name, Nummer, Ort, mit Umlaut/ohne | korrekte Treffer, sofort (lokal) | | |
| T03-03 | Filter: Status (aktiv/passiv/ausgetreten/verstorben), Abteilung, Beitragsart, Alter … | Ergebnis stimmt, Filter kombinierbar | | |
| T03-04 | Sortieren per Spaltenkopf auf/ab | richtig sortiert, Umlaute/Zahlen korrekt | | |
| T03-05 | „Filter zurücksetzen“ | Suche leer, Status aktiv | | |
| T03-06 | „Daten neu laden“ | neuer Stand vom Server | | |
| T03-07 | Große Datenmenge (~1.200): Scrollen, Filtern | flüssig, keine Hänger | | |
| T03-08 | CSV und Drucken der Liste | entspricht gefilterter Liste; Export im Protokoll | | |

## Detail (Reiter)

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T03-10 | Mitglied öffnen | Reiter Stammdaten · Mitgliedschaft & Abteilungen · Beitrag & Zahlungen · Nachweise & Ehrungen · Einwilligungen · Dokumente & Notizen | | |
| T03-11 | Stammdaten | alle Felder korrekt; Briefanrede | | |
| T03-12 | Mitgliedschaft & Abteilungen | Zeiträume, Wiedereintritte, Abteilungen mit von/bis | | |
| T03-13 | Abteilung hinzufügen / „beenden“ | gespeichert, Historie bleibt | | |
| T03-14 | Beitrag & Zahlungen | Konto (IBAN maskiert), Gemeinschaft, Zahlungen aller Jahre auch über frühere Konten | | |
| T03-15 | Nachweise & Ehrungen | FZ-Stand, Lizenzen, Ehrungen; „Zu den Nachweisen“ | | |
| T03-16 | Einwilligungen; „Einwilligungen pflegen“ | Verlauf sichtbar, führt zum Pflegen | | |
| T03-17 | Dokumente & Notizen; Knopf „Notizen (n)“ | n = offene; Schreiben nachdruckbar | | |
| T03-18 | Funktion eintragen aus dem Detail | gespeichert, erscheint in Funktionen | | |
| T03-19 | Minderjähriges Mitglied | gesetzliche Vertretung sichtbar | | |
| T03-20 | Mitglied mit **KA** | keine hochsensiblen Felder (Nachweise), kein „Bearbeiten“ | | |
| T03-21 | Mitglied mit **AL** | nur eigene Abteilung; keine Finanzfelder | | |

## Listen und E-Mail-Verteiler

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T03-30 | Listen Kontakt, Jahrgang, Geburtstage, Passive – je CSV + Drucken | vollständig, korrekt; protokolliert | | |
| T03-31 | E-Mail-Verteiler „Alle aktiven Mitglieder“ | Adressen zum Kopieren, **nichts gesendet** | | |
| T03-32 | „Abteilung“ (Auswahl), „Aktuelle Auswahl“ (gefilterte Liste) | passende Adressen | | |
| T03-33 | Trennzeichen Semikolon / Komma | richtig formatiert | | |
| T03-34 | > 50 Adressen | Blöcke zu 50 | | |
| T03-35 | Minderjährige | Adresse der gesetzlichen Vertretung; doppelte nur einmal | | |
| T03-36 | „Ohne E-Mail-Adresse“ | Liste der Personen ohne Adresse | | |
| T03-37 | Haken „nur mit Einwilligung Newsletter“ | nur Einwilligte | | |
| T03-38 | „Kopieren“ / „Im Mailprogramm öffnen“ | Zwischenablage / mailto (BCC-Hinweis) | | |
| T03-39 | „Stattdessen über Schreiben senden“ | Schreiben mit denselben Empfängern, Anlass „Allgemein“ | | |
| T03-40 | Mit **AL**: „Meine Abteilung …“ | nur eigene Abteilung | | |
| T03-41 | Abruf erscheint im Protokoll wie ein Export | ja | | |

## Ergebnis

| Datum | Tester | Rolle(n) | Gerät/Browser | ✓ | ✗ | ~ | – | Fehler-IDs |
|---|---|---|---|---|---|---|---|---|
| | | | | | | | | |

Bei ✗ den Befund in `FEHLERLISTE.md` eintragen. Allgemeine Prüfpunkte: siehe `00_UEBERSICHT.md`.
