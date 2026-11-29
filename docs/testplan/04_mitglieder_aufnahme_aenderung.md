# Block 04 – Neuaufnahme, Bearbeiten, Zahlerwechsel, Austritt, Wiedereintritt, Sterbefall

**Rolle:** MV (Gegenprobe KA/AL: kein Zugriff) · **Code:** `src/client/ansicht_mitglieder.html`, `src/modul/Mitglieder.js`, `src/lib/mitgliedschaft.js`, `src/lib/familie.js`, `src/lib/iban.js`
**Tipp:** Neu angelegte Testpersonen notieren (Nummern) – werden in Block 07–10 weiterverwendet.

## Neuaufnahme

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T04-01 | „Neues Mitglied“, eine erwachsene Person, Zahler „Neues Konto“ mit gültiger IBAN | gespeichert, Nummer automatisch (höchste+1), Mandatsreferenz vom System | ✓ lokal | Nummer fortlaufend, Mandatsreferenz TSV-2026-…, FRST-Hinweis (auch vorhandener UI-Test) |
| T04-02 | Pflichtfelder leer lassen | Meldung am Feld, nichts gespeichert | ✓ lokal | „Bitte Eingaben prüfen“, Fehler an Vorname/Nachname/Kontoinhaber |
| T04-03 | Ungültige IBAN (Prüfziffer falsch) | Fehlermeldung, nicht speicherbar | ✓ lokal | „Prüfziffer der IBAN stimmt nicht“, nichts gespeichert |
| T04-04 | IBAN eines vorhandenen Kontos | Hinweis mit Inhaber und Zahlern; „Dieses Konto verwenden“ / „Trotzdem neues Konto“ | ✓ lokal | vorhandener UI-Test |
| T04-05 | Gleicher Name + Geburtsdatum wie Bestand | Dublettenhinweis; bei Ausgetretenem „Wiedereintritt“ angeboten | ✓ lokal | „bereits eine Person mit diesem Namen und Geburtsdatum“ + „Wiedereintritt erfassen“ |
| T04-06 | Kind (< 18) | gesetzliche Vertretung abgefragt; Vorschlag Erwachsener aus Antrag / Bestand / freier Name | ✓ lokal | vorhandener UI-Test (Mutter aus Antrag / freier Name) |
| T04-07 | Erwachsener | kein Abschnitt gesetzliche Vertretung | ✓ lokal |  |
| T04-08 | „+ Weitere Person (Familie)“ ×3 (2 Erw., 2 Kinder) | Nachname/Anschrift/Kontakt übernommen; Familienbeitrag vorgeschlagen | ✓ lokal | Familienbeitrag vorgeschlagen, „Familie …“ |
| T04-09 | Zwei Erwachsene ohne Kinder | Ehegattenbeitrag vorgeschlagen | ✓ lokal | Ehegattenbeitrag vorgeschlagen, „Ehepaar …“, „Passt zur Regel“ |
| T04-10 | 3 Erwachsene mit Familienbeitrag | Hinweis „3 Erwachsene – erlaubt 2“; Speichern geht, Abweichung gemeldet | ✓ lokal (nach Fix) | F-002 behoben. Vorher: Meldung nach dem Speichern nennt die 3. Erwachsene „Altersgrenze erreicht (36 > 17)“ statt „3 Erwachsene“ – F-002 |
| T04-11 | Person > 17: „Ausbildung / Schule“ + „voraussichtlich abgeschlossen am“ | Felder da, zählt bis Altersgrenze als Kind | ✓ lokal | Felder ab 18; Pauschale: Beitragsart der Personen leer |
| T04-12 | Eine Person zahlt über Konto der Mutter | „Familienbeitrag zusammen mit …“ angeboten; bisherige Zahler kommen mit | ✓ lokal | vorhandener UI-Test |
| T04-13 | Konto gehört schon zu Familie | „In die bestehende Gemeinschaft aufnehmen“ vorgeschlagen | ✓ lokal | vorhandener UI-Test |
| T04-14 | Zahler „Noch offen“ | gespeichert ohne Konto; taucht in Klärliste auf | ✓ lokal | ohne Konto gespeichert |
| T04-15 | Zahlweg Überweisung | kein IBAN-Pflichtfeld | ✓ lokal | Konto Überweisung ohne IBAN/Mandat. Hinweis: falsche IBAN im Feld blockiert auch bei Überweisung |
| T04-16 | Fehler beim Speichern einer Familie (z. B. Verbindung trennen) | alles oder nichts – keine halbe Familie | – Google | Verbindungsabbruch lokal nicht nachstellbar |
| T04-17 | Doppelklick auf „Mitglied anlegen“ | nur einmal angelegt | ✓ lokal | Doppelklick legt 1 Person an |
| T04-18 | Abbrechen mitten im Ablauf | Rückfrage, nichts gespeichert | ✓ lokal | Rückfrage „Ungespeicherte Änderungen … Abbrechen / Verlassen“, nichts gespeichert |

## Bearbeiten und Zahler ändern

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T04-20 | „Bearbeiten“, Stammdaten ändern, Speichern | übernommen, Protokoll alt/neu | ✓ lokal | Protokoll telefon alt/neu |
| T04-21 | „Briefanrede vorschlagen“ | sinnvoller Vorschlag | ✓ lokal | „Sehr geehrter Herr Mittermeier“ |
| T04-22 | Volljähriger ohne Vertretung | Abschnitt gesetzliche Vertretung ausgeblendet | ✓ lokal |  |
| T04-23 | „Wer zahlt?“ → „Unverändert“ | nichts an Konto geändert | ✓ lokal | „Unverändert“ vorbelegt, Konto bleibt |
| T04-24 | → „Neues Konto anlegen“ (vorhandene IBAN) | wird erkannt | ✓ lokal | vorhandener UI-Test |
| T04-25 | → „Zahlt über andere Person / vorhandenes Konto“ | Suche/Auswahl funktioniert | ✓ lokal | vorhandener UI-Test |
| T04-26 | Familienmitglied wechselt: „Ganze Familie wechselt mit“ vs. „verlässt Gemeinschaft“ | beide Varianten korrekt | ✓ lokal | vorhandener UI-Test („ganze Familie“) |
| T04-27 | Altes Konto wird von niemandem mehr genutzt | Hinweis zum Stilllegen | ✓ lokal | Meldung „Über Konto 1 zahlt jetzt niemand mehr – in Finanzen stilllegen“ |
| T04-28 | → „Kein Konto“ | Konto entfernt, Klärliste | ✓ lokal | „Kein Beitragskonto – Zahlweg offen (Klärliste)“ |

## Austritt, Wiedereintritt, Sterbefall

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T04-30 | „Austritt erfassen“ mit Datum und Grund | Status ausgetreten (zum Datum), Abteilungen/Funktionen beendet | ✓ lokal | wirksam 31.12., Grund, Status „gekündigt zum 31.12.2026“, Abteilungen beendet |
| T04-31 | Austritt einer Person, die Zahler für andere ist | Rückfrage zum Konto (Waisen-Guard) | ✓ lokal | vorhandener UI-Test (Entscheidung Pflicht, Notiz an Finanzen) |
| T04-32 | Austrittsdatum in der Vergangenheit / Zukunft | korrekt behandelt | ~ lokal | nur Zukunftsdatum (31.12.) geprüft |
| T04-33 | Austrittsbestätigung erscheint im Postausgang | ja (Block 10) | – Block 10 |  |
| T04-34 | „Wiedereintritt“ bei Ausgetretenem | neuer Zeitraum, alte Nummer bleibt | ✓ lokal | gleiche Nummer, 2. Zeitraum, Abteilungen wählbar |
| T04-35 | „Sterbefall“ | Status verstorben, keine Schreiben/Geburtstage mehr, Konto-Hinweis | ✓ lokal | Status verstorben, Hinweis an Kasse |
| T04-36 | **KA** / **AL**: Knöpfe Neues Mitglied, Bearbeiten, Austritt | nicht vorhanden | ✓ lokal | KA/AL/JL ohne diese Knöpfe (Block 03) |

## Ergebnis

| Datum | Tester | Rolle(n) | Gerät/Browser | ✓ | ✗ | ~ | – | Fehler-IDs |
|---|---|---|---|---|---|---|---|---|
| 29.11.2026 | Claude (lokal, Harness) | MV | Chromium 1280 px | 30 | 0 | 2 | 2 | F-002 |

Bei ✗ den Befund in `FEHLERLISTE.md` eintragen. Allgemeine Prüfpunkte: siehe `00_UEBERSICHT.md`.
