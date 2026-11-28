# Block 12 – Datenschutz

**Rolle:** MV (Gegenprobe KA: Protokoll nach Rolle gefiltert) · **Code:** `src/client/ansicht_datenschutz.html`, `src/api/Datenschutz.js`, `src/modul/Datenschutz.js`, `src/lib/loeschung.js`
**Achtung:** Anonymisieren/Löschen ist endgültig – nur an eigens angelegten Testpersonen.

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T12-01 | Reiter „Einwilligungen“: Filter je Art | Liste erteilt/widerrufen mit Datum | | |
| T12-02 | „Einwilligung erfassen“ | gespeichert, im Mitglied sichtbar | | |
| T12-03 | „Widerrufen“ | Verlauf bleibt, Status widerrufen, wirkt sofort (Geburtstagsliste, Newsletter-Verteiler) | | |
| T12-04 | „Fotoliste (CSV)“ | nur Einwilligte | | |
| T12-05 | Reiter „Anfragen“ → „Neue Anfrage“ (Auskunft, Berichtigung, Löschung, Einschränkung) | Frist 1 Monat berechnet; Startseiten-Kachel zählt | | |
| T12-06 | Auskunft Art. 15 | vollständig: Stammdaten, Mitgliedschaft, Konten (maskiert?), Einwilligungen, Notizen, Schreiben | | |
| T12-07 | Anfrage abschließen | Status, Frist-Ampel | | |
| T12-08 | Reiter „Löschliste“: Stufen Sperren · Anonymisieren · Endgültig löschen | ausgetretene Personen nach Ablauf der Fristen | | |
| T12-09 | „Sperren (Art. 18)“ | Person gesperrt, keine Bearbeitung/Schreiben | | |
| T12-10 | „IBAN/Mandat leeren“ → „Leeren“ | IBAN weg, Konto bleibt für Historie | | |
| T12-11 | „Vorschau …“ Anonymisieren | zeigt, was ersetzt wird; dann ausführen | | |
| T12-12 | Nach Anonymisieren: Mitglied, Statistik, Notizen | Platzhalter (`anonym_platzhalter`), Zahlen bleiben, Notizen entfernt | | |
| T12-13 | „Löschen …“ endgültig | Rückfrage mit Eingabe, gelöscht | | |
| T12-14 | „Führungszeugnis-Vermerke“ → „Zu Nachweise“ | Sprung, löschfällige Vermerke | | |
| T12-15 | Reiter „Protokoll“: Filter Tabelle/Person/Aktion, „‹ neuer“/„älter ›“ | blättert korrekt, alt/neu je Feld | | |
| T12-16 | Protokoll enthält: Exporte, IBAN aufdecken, Abweisungen, Fehler | ja | | |
| T12-17 | „Jetzt bereinigen“ | alte Einträge laut Frist entfernt, Meldung | | |
| T12-18 | **KA**: Protokoll | nur rollengefiltert, kein Datenschutz-Bearbeiten | | |

## Ergebnis

| Datum | Tester | Rolle(n) | Gerät/Browser | ✓ | ✗ | ~ | – | Fehler-IDs |
|---|---|---|---|---|---|---|---|---|
| | | | | | | | | |

Bei ✗ den Befund in `FEHLERLISTE.md` eintragen. Allgemeine Prüfpunkte: siehe `00_UEBERSICHT.md`.
