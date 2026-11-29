# Block 06 – Abteilungsleitung, Jugendleitung, Funktionen, Nachweise

**Rollen:** AL, JL, MV · **Code:** `src/client/ansicht_mitglieder.html` (Meine Abteilung, Zuordnen), `ansicht_funktionen.html`, `ansicht_nachweise.html`, `src/api/Nachweise.js`, `src/modul/Nachweise.js`, `src/lib/fristen.js`

## Abteilungsleitung (AL)

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T06-01 | „Meine Abteilung“ | nur Mitglieder der eigenen Abteilung mit Kontakt, Geburtsdatum | ✓ lokal | 158 Personen, alle in Fußball außer 2 Funktionsträgern der Abteilung; Spalten Geb., Ort, Kontakt im Detail |
| T06-02 | Filter aktiv/passiv, Alter, Funktion | korrekt | ✓ lokal | Abteilung passiv 19, aktiv 137, Alter bis 14: 23, Funktion Trainer: 8 – jeweils = Erwartung aus Daten |
| T06-03 | Zuordnen: Nachname + Mitgliedsnummer (genau 1 Treffer) | „Zuordnen“ möglich, danach in Abteilung | ✓ lokal | genau 1 Treffer (Name, Nr., Jahrgang) → Zuordnen → Detail, in Abteilung |
| T06-04 | Zuordnen: Nachname + Geburtsdatum | ebenso | ✓ lokal | Nachname + Geburtsdatum → 1 Treffer |
| T06-05 | Nur Nachname / falsche Kombination | **keine Trefferliste**, nur „nicht gefunden“ | ✗ lokal | keine Trefferliste ✓, falsche Kombination/Namensteil → „Kein eindeutiger Treffer“ ✓. F-0209: nur Nachname → nur „Bitte Eingaben prüfen.“, Feldhinweis des Servers wird nicht angezeigt → behoben in 7da6c66. |
| T06-06 | Gleiche Suche zweimal absenden / alte Seite erneut absenden | Einmal-Token: zweiter Versuch abgewiesen | ✓ lokal | zweites Zuordnen mit demselben Token abgewiesen (fachlich) |
| T06-07 | Mitglied → Abteilungen → „beenden“ | aus Abteilung genommen, Vereinsmitgliedschaft bleibt | ✓ lokal | Dialog „Beendet nur die Zugehörigkeit …“, austrittsdatum gesetzt, Mitgliedschaftszeitraum unverändert |
| T06-08 | AL hat **keinen** Austritt-Knopf | ja | ✓ lokal | kein Austritt-Knopf; Server weist Austritt ab (bestehender UI-Test) |
| T06-09 | Funktion eintragen nur mit Ämtern der eigenen Abteilung | andere Abteilungen nicht wählbar | ✓ lokal | nur Abteilungsämter, Abteilung nur Fußball; Vereinsamt/fremde Abteilung per API → „Kein Zugriff“ |
| T06-10 | Mitglied fremder Abteilung per Link | kein Zugriff | ✓ lokal | „Diese Person ist nicht (mehr) sichtbar“ (auch per Adresse/Hash); zeigt interne ID und Anzahl geladener Personen (Kleinigkeit) |

## Funktionen (MV, AL)

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T06-20 | Funktionen-Liste | Ämterhistorie mit von/bis, Filter aktiv | ✓ lokal | Laufend/Beendet mit seit/von/bis/Dauer; Filter Ebene/Funktion/Suche wirken |
| T06-21 | „Funktion eintragen“ (Art, Abteilung, Zusatz, gewählt am) | gespeichert | ✓ lokal | Art, Abteilung, Zusatz, gewählt am gespeichert; Hinweis „Führungszeugnis nötig“ |
| T06-22 | „beenden“ mit Datum/Grund | bis-Datum gesetzt, **nicht gelöscht** | ✓ lokal | bis + Grund gesetzt, Zeile bleibt unter „Beendete Funktionen“ (+1) |
| T06-23 | Funktionsart mit Nachweispflicht | Person erscheint in Nachweise-Ampel | ✓ lokal | neu eingetragener Abteilungsleiter sofort in der FZ-Liste „fehlt / abgelaufen“ |

## Nachweise (MV, AL, JL)

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T06-30 | Reiter „Führungszeugnisse“ | Ampel je Trainer/Betreuer (fehlt/fällig/ok) | ✓ lokal | Ampel je Funktionsträger, Kacheln gültig/Wiedervorlage/fehlt/zu löschen/Lizenzen |
| T06-31 | „Einsichtnahme erfassen“ | **nur** Datum + „ohne einschlägigen Eintrag“, kein Upload, **kein Freitextfeld** (auch keine „Bemerkung“) | ~ lokal | nur Datum, „ohne einschlägigen Eintrag“ (einzige Auswahl), kein Upload ✓; es gab ein freies Feld „Bemerkung“ (nur mit Warnhinweis) – F-0212: Feld entfernt in 7da6c66, Server speichert beim FZ-Vermerk keinen Freitext; Testplan-Erwartung angepasst |
| T06-32 | Wiedervorlage/Frist | korrekt berechnet, Ampel wird grün | ✓ lokal | Wiedervorlage = Einsicht + 60 Monate (29.11.2031), Ampel grün, eingesehen_durch automatisch |
| T06-33 | „Fälligkeitsliste drucken“, CSV | korrekt | ✓ lokal | Druck vollständig (vertraulich, Stand), CSV mit BOM und „;“, beide protokolliert |
| T06-34 | „Fristen aller Vermerke neu berechnen“ (MV) | läuft, Meldung | ✓ lokal | „1 Vermerk(e) aktualisiert.“ + Protokoll; Knopf nur für MV (AL nicht) |
| T06-35 | Reiter „Lizenzen & Kurse“ → „Lizenz / Kurs erfassen“ | gespeichert, Ablauf sichtbar | ✓ lokal | Trainer-C-Lizenz gespeichert, „gültig bis 31.12.2026 – läuft ab“ |
| T06-36 | „Markierte Vermerke löschen“ (MV) | Rückfrage, gelöscht, protokolliert | ✓ lokal | Rückfrage „unwiderruflich geleert“, Vermerk geleert mit geloescht_am, Protokoll „gelöscht“ mit § 72a |
| T06-37 | Löschfrist ab Ende der letzten pflichtigen Funktion | stimmt (Funktion beenden und prüfen) | ✓ lokal | alle pflichtigen Funktionen beendet (bis 29.11.2026) → zu_loeschen_ab 28.02.2027 (+3 Monate laut Qualifikationsart) |
| T06-38 | **JL**: Sicht | Jugendmitglieder (bis `jugend_bis_alter`) + alle Funktionsträger mit Nachweispflicht | ✓ lokal | reiner JL (eigene Testdaten): 84 Personen = 53 Jugend (≤ 17) + 28 Nachweispflichtige (+3 ausgetretene Jugendliche), niemand sonst |
| T06-39 | **KA**: Nachweise | nicht sichtbar | ✓ lokal | kein Menüpunkt, kein fz_ampel im Snapshot; direkt aufgerufen → „Kein Zugriff.“ |

## Ergebnis

| Datum | Tester | Rolle(n) | Gerät/Browser | ✓ | ✗ | ~ | – | Fehler-IDs |
|---|---|---|---|---|---|---|---|---|
| 29.11.2026 | Claude (lokal, test/ui/harness.js) | AL, JL, MV, KA | Chromium 1280 px / 360 px | 22 | 1 | 1 | 0 | F-0205, F-0209, F-0212 (`ergebnisse/FEHLER_02_05_06.md`) |

Bei ✗ den Befund in `FEHLERLISTE.md` eintragen (lokaler Lauf 29.11.2026: `ergebnisse/FEHLER_02_05_06.md`; Testplan-Korrekturen sind in der Bemerkung vermerkt; „– Google“-Anteile – echte Eingangstabelle, Drive-PDF – stehen in der Bemerkung). Allgemeine Prüfpunkte: siehe `00_UEBERSICHT.md`.
