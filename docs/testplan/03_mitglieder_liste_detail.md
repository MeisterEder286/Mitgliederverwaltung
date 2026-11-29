# Block 03 – Mitglieder: Liste, Suche, Detail, Listen, E-Mail-Verteiler

**Rolle:** MV (Gegenprobe KA, AL) · **Code:** `src/client/ansicht_mitglieder.html`, `src/api/Mitglieder.js`, `src/modul/Mitglieder.js`, `src/client/kern.html` (Tabellen)

## Liste

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T03-01 | Mitglieder öffnen | Grundzustand Status „aktiv“, Anzahl angezeigt | ✓ lokal | 1.042 aktiv angezeigt, Kacheln angezeigt/unter 18/mit Funktion |
| T03-02 | Suche nach Name, Nummer, Ort, mit Umlaut/ohne | korrekte Treffer, sofort (lokal) | ✓ lokal | Müller=Mueller, Pöschl=Poeschl, Nummer, Ort |
| T03-03 | Filter: Status (aktiv/passiv/ausgetreten/verstorben), Abteilung, Beitragsart, Alter … | Ergebnis stimmt, Filter kombinierbar | ✓ lokal | Status, Abteilung, Funktion, Abt. aktiv/passiv, Alter, Merkmal; Zähler „Filter (n aktiv)“ |
| T03-04 | Sortieren per Spaltenkopf auf/ab | richtig sortiert, Umlaute/Zahlen korrekt | ✓ lokal | Nr., Name, Geb., Ort, seit, Status auf/ab |
| T03-05 | „Filter zurücksetzen“ | Suche leer, Status aktiv | ✓ lokal | Knopf nur bei Abweichung sichtbar |
| T03-06 | Mitglied-Link einer nicht sichtbaren Person → „Daten neu laden“ | Hinweis „nicht (mehr) sichtbar“, Neuladen vom Server | ~ lokal | „Daten neu laden“ gibt es nur, wenn ein Mitglied nicht (mehr) sichtbar ist – Testplan angepasst |
| T03-07 | Große Datenmenge (~1.200): Scrollen, Filtern | flüssig, keine Hänger | ✓ lokal | 1.200 Mitglieder, 50 Zeilen + „Mehr anzeigen“; Laufzeit in Google offen |
| T03-08 | CSV und Drucken der Liste | entspricht gefilterter Liste; Export im Protokoll | ✓ lokal | CSV mit BOM, „;“; Export protokolliert. Drucken: im Browser prüfen |

## Detail (Reiter)

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T03-10 | Mitglied öffnen | Reiter Stammdaten · Mitgliedschaft & Abteilungen · Beitrag & Zahlungen · Nachweise & Ehrungen · Einwilligungen · Dokumente & Notizen | ✓ lokal |  |
| T03-11 | Stammdaten | alle Felder korrekt; Briefanrede | ✓ lokal |  |
| T03-12 | Mitgliedschaft & Abteilungen | Zeiträume, Wiedereintritte, Abteilungen mit von/bis | ✓ lokal |  |
| T03-13 | Abteilung hinzufügen / „beenden“ | gespeichert, Historie bleibt | ✓ lokal | hinzufügen und beenden (Datum), Zeile bleibt |
| T03-14 | Beitrag & Zahlungen | Konto (IBAN maskiert), Gemeinschaft, Zahlungen aller Jahre auch über frühere Konten | ✓ lokal | IBAN „DE42 •••• 8318“ |
| T03-15 | Nachweise & Ehrungen | FZ-Stand, Lizenzen, Ehrungen; „Zu den Nachweisen“ | ✓ lokal |  |
| T03-16 | Einwilligungen; „Einwilligungen pflegen“ | Verlauf sichtbar, führt zum Pflegen | ✓ lokal |  |
| T03-17 | Dokumente & Notizen; Knopf „Notizen (n)“ | n = offene; Schreiben nachdruckbar | ✓ lokal |  |
| T03-18 | Funktion eintragen aus dem Detail | gespeichert, erscheint in Funktionen | ✓ lokal | Person vorbelegt |
| T03-19 | Minderjähriges Mitglied | gesetzliche Vertretung sichtbar | ✓ lokal |  |
| T03-20 | Mitglied mit **KA** | keine hochsensiblen Felder (Nachweise), kein „Bearbeiten“ | ✓ lokal | kein Bearbeiten, kein Nachweise-Reiter |
| T03-21 | Mitglied mit **AL** | nur eigene Abteilung; keine Finanzfelder | ✓ lokal | Snapshot ohne Beitragsfelder, kein Beitrag-Reiter |

## Listen und E-Mail-Verteiler

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T03-30 | Listen Kontakt, Jahrgang, Geburtstage, Passive – je CSV + Drucken | vollständig, korrekt; protokolliert | ✓ lokal | CSV aller Listen ok; Drucken im Browser prüfen |
| T03-31 | E-Mail-Verteiler „Alle aktiven Mitglieder“ | Adressen zum Kopieren, **nichts gesendet** | ✓ lokal | 471 Adressen, nichts gesendet |
| T03-32 | „Abteilung“ (Auswahl), „Aktuelle Auswahl“ (gefilterte Liste) | passende Adressen | ✓ lokal |  |
| T03-33 | Trennzeichen Semikolon / Komma | richtig formatiert | ✓ lokal |  |
| T03-34 | > 50 Adressen | Blöcke zu 50 | ✓ lokal | 10 Blöcke à 50 |
| T03-35 | Minderjährige | Adresse der gesetzlichen Vertretung; doppelte nur einmal | ✓ lokal (nach Fix) | F-001 behoben: Minderjährige, die als ihre eigene Vertretung eingetragen sind, stehen mit eigener Adresse drin |
| T03-36 | „Ohne E-Mail-Adresse“ | Liste der Personen ohne Adresse | ✓ lokal |  |
| T03-37 | Haken „nur mit Einwilligung Newsletter“ | nur Einwilligte | ✓ lokal | 137 Adressen |
| T03-38 | „Kopieren“ / „Im Mailprogramm öffnen“ | Zwischenablage / mailto (BCC-Hinweis) | – Browser | Zwischenablage/mailto nur im echten Browser |
| T03-39 | „Stattdessen über Schreiben senden“ | Schreiben mit denselben Empfängern, Anlass „Allgemein“ | ✓ lokal |  |
| T03-40 | Mit **AL**: „Meine Abteilung …“ | nur eigene Abteilung | ✓ lokal | „Meine Abteilung Fußball“, kein Schreiben-Knopf |
| T03-41 | Abruf erscheint im Protokoll wie ein Export | ja | ✓ lokal | „mailverteiler: 471 Zeilen“ |

## Ergebnis

| Datum | Tester | Rolle(n) | Gerät/Browser | ✓ | ✗ | ~ | – | Fehler-IDs |
|---|---|---|---|---|---|---|---|---|
| 29.11.2026 | Claude (lokal, Harness) | MV, KA, AL, JL | Chromium 1280 px | 29 | 1 | 1 | 1 | F-001 |

Bei ✗ den Befund in `FEHLERLISTE.md` eintragen. Allgemeine Prüfpunkte: siehe `00_UEBERSICHT.md`.
