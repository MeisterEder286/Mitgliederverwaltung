# Block 12 – Datenschutz

**Rolle:** MV (Gegenprobe KA: Protokoll nach Rolle gefiltert) · **Code:** `src/client/ansicht_datenschutz.html`, `src/api/Datenschutz.js`, `src/modul/Datenschutz.js`, `src/lib/loeschung.js`
**Achtung:** Anonymisieren/Löschen ist endgültig – nur an eigens angelegten Testpersonen.

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T12-01 | Reiter „Einwilligungen“: Übersicht je Art, Person suchen | Zahlen gültig/widerrufen je Art; je Person erteilt/widerrufen mit Datum | ✓ lokal | Übersicht je Art (gültig/widerrufen) und Einwilligungen je Person mit Datum/Status. **Plan präzisiert:** keine Gesamtliste mit Artfilter, sondern Übersicht + Personensuche |
| T12-02 | „Einwilligung erfassen“ | gespeichert, im Mitglied sichtbar | ✓ lokal | gespeichert, im Mitglied (Reiter Einwilligungen) sichtbar |
| T12-03 | „Widerrufen“ | Verlauf bleibt, Status widerrufen, wirkt sofort (Geburtstagsliste, Newsletter-Verteiler) | ✓ lokal | Zeile bleibt mit Widerrufsdatum; Geburtstagsliste und Newsletter-Verteiler sofort ohne Person |
| T12-04 | „Fotoliste (CSV)“ | nur Einwilligte | ✗ lokal | nur gültige Foto-Einwilligungen aktiver Mitglieder (148), aber Export wird nicht protokolliert → F-1008 (B) |
| T12-05 | Reiter „Anfragen“ → „Neue Anfrage“ (Auskunft, Berichtigung, Löschung, Einschränkung) | Frist 1 Monat berechnet; Startseiten-Kachel zählt | ✓ lokal | Frist = Eingang + 1 Monat, Ampel überfällig; Startseite „4 offene DSGVO-Anfragen (1 überfällig)“; Umfang Pflicht |
| T12-06 | Auskunft Art. 15 | vollständig: Stammdaten, Mitgliedschaft, Konten (IBAN im Klartext – für Art. 15 richtig, Abruf protokolliert), Einwilligungen, Notizen, Schreiben | ✗ lokal | Stammdaten, Zeiträume, Abteilungen, Ämter, Konto (IBAN im Klartext – für Art. 15 richtig), Buchungen, Einwilligungen, Notizen, Anfragen; **Schreiben/E-Mails und Dokument-Links fehlen** → F-1009 (B) |
| T12-07 | Anfrage abschließen | Status, Frist-Ampel | ~ lokal | Status + Rückmeldung → „beantwortet“; Feldbeschriftungen ohne Umlaute („Rueckmeldung am“, „Geprueft von“ …) → F-1012 |
| T12-08 | Reiter „Löschliste“: Stufen Sperren · Anonymisieren · Endgültig löschen | ausgetretene Personen nach Ablauf der Fristen | ✓ lokal | Stufen Sperren/Anonymisieren/IBAN leeren/FZ; nur Ausgetretene/Verstorbene nach Frist |
| T12-09 | „Sperren (Art. 18)“ | Person gesperrt, keine Bearbeitung/Schreiben | ✗ lokal | Sperre gesetzt und für andere Rollen ausgeblendet, aber MV kann weiter bearbeiten und anschreiben, kein Hinweis im Detail → F-1010 (B) |
| T12-10 | „IBAN/Mandat leeren“ → „Leeren“ | IBAN weg, Konto bleibt für Historie | ✓ lokal | IBAN/BIC leer, Mandatsreferenz GELOESCHT-…, Konto inaktiv, bleibt erhalten |
| T12-11 | „Vorschau …“ Anonymisieren | zeigt, was ersetzt wird; dann ausführen | ✓ lokal | Vorschau listet Felder/Zeilen; falsches Bestätigungswort abgewiesen (Testperson Kirchberger, Anton 0128) |
| T12-12 | Nach Anonymisieren: Mitglied, Statistik, Notizen | Platzhalter (`anonym_platzhalter`), eingefrorene Jahresstatistik bleibt (Live-Auswertungen früherer Stichtage ändern sich, da Zeiträume entfernt werden), Notizen entfernt | ✓ lokal | Name = anonym_platzhalter, Kontakt leer, Notizen/Einwilligungen/Zeiträume entfernt, Snapshot ohne Namen. **Plan präzisiert:** gleich bleibt die eingefrorene Jahresstatistik; Live-Auswertungen für frühere Stichtage ändern sich (Zeiträume werden entfernt) |
| T12-13 | „Löschen …“ endgültig | Rückfrage mit Eingabe, gelöscht | ~ lokal | Dialog mit Bestätigungswort LÖSCHEN, 8 Zeilen entfernt (nachgestellter Altfall). Nach Anonymisieren in der App startet die Frist neu → Kandidat erst nach 3 Jahren → F-1011 |
| T12-14 | „Führungszeugnis-Vermerke“ → „Zu Nachweise“ | Sprung, löschfällige Vermerke | ✓ lokal | Sprung zu Nachweise, „Zu löschen (1)“ |
| T12-15 | Reiter „Protokoll“: Filter Tabelle/Person/Aktion, „‹ neuer“/„älter ›“ | blättert korrekt, alt/neu je Feld | ✓ lokal | 132 Einträge, 50 je Seite, ‹ neuer/älter › korrekt; Filter Tabelle/Datensatz/Aktion, alt/neu je Feld |
| T12-16 | Protokoll enthält: Exporte, IBAN aufdecken, Abweisungen, Fehler | ja | ✓ lokal | exportiert, eingesehen (IBAN im Klartext), abgewiesen (KA), fehler mit Fehler-Nr. vorhanden |
| T12-17 | „Jetzt bereinigen“ | alte Einträge laut Frist entfernt, Meldung | ✓ lokal | 20 alte Einträge: alt/neu geleert, bereinigt_am gesetzt, junge unverändert, Meldung |
| T12-18 | **KA**: Protokoll | nur rollengefiltert, kein Datenschutz-Bearbeiten | ✓ lokal | nur Protokoll (Beitragskonto), Mitglied nicht wählbar/leer; Einwilligung/Anonymisieren → zugriff + „abgewiesen“; 360 px ok |

## Ergebnis

| Datum | Tester | Rolle(n) | Gerät/Browser | ✓ | ✗ | ~ | – | Fehler-IDs |
|---|---|---|---|---|---|---|---|---|
| 29.11.2026 | Claude (automatisiert, test/ui/harness) | MV, KA, AL | Chromium 1280 px + 360 px | 13 | 3 | 2 | 0 | F-1008 … F-1012 |

Befunde dieses Laufs: `ergebnisse/FEHLER_10_11_12.md`. Bei ✗ den Befund in `FEHLERLISTE.md` eintragen. Allgemeine Prüfpunkte: siehe `00_UEBERSICHT.md`.
