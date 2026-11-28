# Block 09 – Finanzen: Beitragsänderung, Sollstellungen, SEPA, Rücklastschriften, Rechnungen, Mahnungen

**Rollen:** KA, MV (Vier-Augen: zwei Konten) · **Code:** `src/client/ansicht_finanzen.html`, `src/modul/Finanzen.js`, `src/lib/sollstellung.js`, `src/lib/sepa.js`, `src/lib/beitrag.js`
**Achtung:** Verändert Finanzdaten stark. Reihenfolge einhalten; danach ggf. Testdaten neu einspielen.

## Beitragsänderung (vor Sollstellungen des Jahres)

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T09-01 | Reiter „Beitragsänderung“, Jahr wählen | nur möglich, solange keine Sollstellungen des Jahres existieren | | |
| T09-02 | Neue Beträge je Beitragsart und Pauschale → „Vorschau berechnen“ | alt/neu je Konto | | |
| T09-03 | „Beitragsänderung übernehmen“ | gespeichert, Vorjahre rechnen mit altem Betrag | | |
| T09-04 | „Vorabinformation erstellen“ | Vorlage „Beitragsänderung“ mit `{{beitrag_bisher}}`/`{{beitrag_neu}}` korrekt gefüllt | | |
| T09-05 | „Weitere Änderung“ | weiterer Durchgang möglich | | |
| T09-06 | Jahr mit vorhandenen Sollstellungen | gesperrt mit Hinweis | | |

## Sollstellungen

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T09-10 | „Jahreslauf planen …“ → „Probelauf“ | Liste je Konto/Person, Summe, Ausschlüsse mit Grund | | |
| T09-11 | Anlegen | Sollstellungen angelegt; zweiter Lauf legt nichts doppelt an | | |
| T09-12 | Halbjahresbeitrag (falls Option an) | zwei Sollstellungen | | |
| T09-13 | Neues Mitglied nach Jahreslauf → „Nachzügler anlegen“ | nur Nachzügler, korrekt anteilig/voll laut Regel | | |
| T09-14 | Umfang des Laufs (gesamt / Nachzügler) | wie gewählt | | |

## SEPA-Lauf

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T09-20 | „Probelauf“ | Ausschlüsse mit Grund (kein Mandat, Mandat verfallen, Überweiser …), FRST/RCUR je Konto, „Änderung“ bei Mandatsänderung | | |
| T09-21 | Vier-Augen an: „Probelauf freigeben“ mit **anderem** Konto | Freigabe nur durch zweite Person | | |
| T09-22 | „SEPA-Datei erzeugen“ | XML pain.008.001.08 lädt herunter; Summe/Anzahl = Probelauf | | |
| T09-23 | XML in Banking-Testtool/Validator prüfen (optional) | gültig | | |
| T09-24 | „Kontrollliste CSV“ | stimmt mit XML überein | | |
| T09-25 | Zweiter Lauf direkt danach | nimmt nur, was noch nie eingezogen wurde | | |
| T09-26 | „Eingezogene als bezahlt buchen“ | Ist gebucht, Einzugsstand aktualisiert | | |
| T09-27 | Rücklastschrift einzeln mit Grund erfassen | Gebühr automatisch, Mahnstufe, offen erhöht | | |
| T09-28 | Rücklastschrift erscheint im Postausgang | ja | | |

## Rechnungen und Mahnungen

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T09-30 | Reiter „Rechnungen“: Überweiser auswählen → „Rechnungen erstellen“ | Schreiben-Ansicht mit Vorlage Rechnung, Zahlungsziel, Anschrift (abweichende Rechnungsanschrift) | | |
| T09-31 | Eingang einer Überweisung buchen (Betrag, Buchungsdatum) | Differenz korrekt, offen sinkt | | |
| T09-32 | Teilzahlung / Überzahlung | Differenz sichtbar | | |
| T09-33 | Einzugsstand → „Mahnungen erstellen“ | Vorlage Mahnung je Stufe, Gebühren | | |
| T09-34 | **AL/JL**: Finanzen | nicht sichtbar | | |

## Ergebnis

| Datum | Tester | Rolle(n) | Gerät/Browser | ✓ | ✗ | ~ | – | Fehler-IDs |
|---|---|---|---|---|---|---|---|---|
| | | | | | | | | |

Bei ✗ den Befund in `FEHLERLISTE.md` eintragen. Allgemeine Prüfpunkte: siehe `00_UEBERSICHT.md`.
