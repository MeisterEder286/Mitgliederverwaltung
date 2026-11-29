# Block 01 – Zugang, Navigation, Grundbedienung

**Rollen:** XX, MV, KA, AL, JL, MR · **Code:** `src/client/index.html`, `kern.html`, `kein_zugang.html`, `hilfe.html`, `stil.html`, `src/Zugriff.js`, `src/lib/rechte.js`
**Vorbedingung:** Testdaten eingespielt, Testkonten angelegt (siehe Übersicht).

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T01-01 | Mit **XX** (kein Benutzereintrag) die WebApp öffnen | Seite „Kein Zugang“, keine Daten, kein Menü; Eintrag „abgewiesen“ im Protokoll | | |
| T01-02 | Benutzer auf `aktiv = nein` setzen, Cache leeren, neu öffnen | Kein Zugang | | |
| T01-03 | Mit **MV** öffnen | Startseite, Gruppen Start · Mitglieder · Finanzen · Schreiben · Berichte · Verwaltung | | |
| T01-04 | Mit **KA** öffnen | Start · Mitglieder (mit Familien, Funktionen; ohne Nachweise/Ehrungen) · Finanzen · Schreiben (mit Notizen) · Berichte (mit Auswertungen, Dashboard) · Datenschutz (nur Änderungsprotokoll); keine Verwaltung | ✓ lokal | Rundgang 29.11. |
| T01-05 | Mit **AL** öffnen | Start · Meine Abteilung (mit Funktionen, Nachweise) · Berichte (mit Auswertungen; ohne BLSV/Jahresvergleich) · Notizen; kein Finanzen/Dashboard/Verwaltung | ✓ lokal | Rundgang 29.11. |
| T01-06 | Mit **JL** öffnen | Nur Jugendmitglieder + Funktionsträger mit Nachweispflicht sichtbar | | |
| T01-07 | Mit **MR** (zwei Rollen) öffnen | Vereinigung der Rechte beider Rollen | | |
| T01-08 | Name oben rechts überfahren | Tooltip mit angemeldeter E-Mail | | |
| T01-09 | Gruppe mit mehreren Bereichen (Mitglieder) öffnen | Unterreiter-Knöpfe über der Liste, aktiver Reiter markiert | | |
| T01-10 | Unterreiter nur über Listen, nicht über Detail (Mitglied öffnen) | Im Mitglied-Detail keine Unterreiter | | |
| T01-11 | Browser-Zurück nach Liste → Detail | Zurück zur Liste an derselben Stelle (Scroll, Filter) | | |
| T01-12 | Adresse eines Mitglieds (`#…`) kopieren, in neuem Tab öffnen | Gleiches Mitglied öffnet sich | | |
| T01-13 | Diesen Link mit **AL** einer fremden Abteilung öffnen | Kein Zugriff / Hinweis, keine Daten | | |
| T01-14 | „i“ überfahren und anklicken | Kurztext als Tooltip; Klick öffnet Erklärung; × und Escape schließen | | |
| T01-15 | Fußzeile „Erklärungen ausblenden“ → neu laden → „einblenden“ | Bleibt je Browser gespeichert, wieder einblendbar | | |
| T01-16 | Mitglied bearbeiten, etwas ändern, auf andere Gruppe klicken | Rückfrage „nicht gespeicherte Eingaben“; Abbrechen bleibt, OK verwirft | | |
| T01-17 | Wie T01-16, aber Tab/Browser schließen | Browser-Warnung beim Verlassen | | |
| T01-18 | Hilfe öffnen (falls verlinkt) | Hilfe-Seite lesbar, passt zur Rolle | | |
| T01-19 | Handy (< 600 px): Navigation | Leiste unten; überzählige Gruppen unter „Mehr“; Mehr öffnet/schließt, Escape schließt | | |
| T01-20 | Handy: Tabelle (z. B. Mitglieder) | Kartenansicht mit Feldbeschriftungen | | |
| T01-21 | Tastatur: Tab-Reihenfolge, Fokusrahmen sichtbar, Enter löst Knöpfe aus | bedienbar ohne Maus | | |
| T01-22 | Zwei Fenster mit **MV**: dasselbe Mitglied bearbeiten, in beiden speichern | Zweites: „Der Datensatz wurde inzwischen geändert“, aktuelle Fassung wird geladen | | |
| T01-23 | Sitzung lange offen lassen (≥ 1 h), dann Aktion | Sinnvolle Meldung bzw. Neuladen nötig, kein stiller Datenverlust | | |
| T01-24 | Langsame Verbindung (DevTools „Slow 3G“) | Ladeanzeige, keine doppelten Speicherungen bei Doppelklick | | |

## Ergebnis

| Datum | Tester | Rolle(n) | Gerät/Browser | ✓ | ✗ | ~ | – | Fehler-IDs |
|---|---|---|---|---|---|---|---|---|
| | | | | | | | | |

Bei ✗ den Befund in `FEHLERLISTE.md` eintragen. Allgemeine Prüfpunkte: siehe `00_UEBERSICHT.md`.
