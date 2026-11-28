# Block 04 – Neuaufnahme, Bearbeiten, Zahlerwechsel, Austritt, Wiedereintritt, Sterbefall

**Rolle:** MV (Gegenprobe KA/AL: kein Zugriff) · **Code:** `src/client/ansicht_mitglieder.html`, `src/modul/Mitglieder.js`, `src/lib/mitgliedschaft.js`, `src/lib/familie.js`, `src/lib/iban.js`
**Tipp:** Neu angelegte Testpersonen notieren (Nummern) – werden in Block 07–10 weiterverwendet.

## Neuaufnahme

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T04-01 | „Neues Mitglied“, eine erwachsene Person, Zahler „Neues Konto“ mit gültiger IBAN | gespeichert, Nummer automatisch (höchste+1), Mandatsreferenz vom System | | |
| T04-02 | Pflichtfelder leer lassen | Meldung am Feld, nichts gespeichert | | |
| T04-03 | Ungültige IBAN (Prüfziffer falsch) | Fehlermeldung, nicht speicherbar | | |
| T04-04 | IBAN eines vorhandenen Kontos | Hinweis mit Inhaber und Zahlern; „Dieses Konto verwenden“ / „Trotzdem neues Konto“ | | |
| T04-05 | Gleicher Name + Geburtsdatum wie Bestand | Dublettenhinweis; bei Ausgetretenem „Wiedereintritt“ angeboten | | |
| T04-06 | Kind (< 18) | gesetzliche Vertretung abgefragt; Vorschlag Erwachsener aus Antrag / Bestand / freier Name | | |
| T04-07 | Erwachsener | kein Abschnitt gesetzliche Vertretung | | |
| T04-08 | „+ Weitere Person (Familie)“ ×3 (2 Erw., 2 Kinder) | Nachname/Anschrift/Kontakt übernommen; Familienbeitrag vorgeschlagen | | |
| T04-09 | Zwei Erwachsene ohne Kinder | Ehegattenbeitrag vorgeschlagen | | |
| T04-10 | 3 Erwachsene mit Familienbeitrag | Hinweis „3 Erwachsene – erlaubt 2“; Speichern geht, Abweichung gemeldet | | |
| T04-11 | Person > 17: „Ausbildung / Schule“ + „voraussichtlich abgeschlossen am“ | Felder da, zählt bis Altersgrenze als Kind | | |
| T04-12 | Eine Person zahlt über Konto der Mutter | „Familienbeitrag zusammen mit …“ angeboten; bisherige Zahler kommen mit | | |
| T04-13 | Konto gehört schon zu Familie | „In die bestehende Gemeinschaft aufnehmen“ vorgeschlagen | | |
| T04-14 | Zahler „Noch offen“ | gespeichert ohne Konto; taucht in Klärliste auf | | |
| T04-15 | Zahlweg Überweisung | kein IBAN-Pflichtfeld | | |
| T04-16 | Fehler beim Speichern einer Familie (z. B. Verbindung trennen) | alles oder nichts – keine halbe Familie | | |
| T04-17 | Doppelklick auf „Mitglied anlegen“ | nur einmal angelegt | | |
| T04-18 | Abbrechen mitten im Ablauf | Rückfrage, nichts gespeichert | | |

## Bearbeiten und Zahler ändern

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T04-20 | „Bearbeiten“, Stammdaten ändern, Speichern | übernommen, Protokoll alt/neu | | |
| T04-21 | „Briefanrede vorschlagen“ | sinnvoller Vorschlag | | |
| T04-22 | Volljähriger ohne Vertretung | Abschnitt gesetzliche Vertretung ausgeblendet | | |
| T04-23 | „Wer zahlt?“ → „Unverändert“ | nichts an Konto geändert | | |
| T04-24 | → „Neues Konto anlegen“ (vorhandene IBAN) | wird erkannt | | |
| T04-25 | → „Zahlt über andere Person / vorhandenes Konto“ | Suche/Auswahl funktioniert | | |
| T04-26 | Familienmitglied wechselt: „Ganze Familie wechselt mit“ vs. „verlässt Gemeinschaft“ | beide Varianten korrekt | | |
| T04-27 | Altes Konto wird von niemandem mehr genutzt | Hinweis zum Stilllegen | | |
| T04-28 | → „Kein Konto“ | Konto entfernt, Klärliste | | |

## Austritt, Wiedereintritt, Sterbefall

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T04-30 | „Austritt erfassen“ mit Datum und Grund | Status ausgetreten (zum Datum), Abteilungen/Funktionen beendet | | |
| T04-31 | Austritt einer Person, die Zahler für andere ist | Rückfrage zum Konto (Waisen-Guard) | | |
| T04-32 | Austrittsdatum in der Vergangenheit / Zukunft | korrekt behandelt | | |
| T04-33 | Austrittsbestätigung erscheint im Postausgang | ja (Block 10) | | |
| T04-34 | „Wiedereintritt“ bei Ausgetretenem | neuer Zeitraum, alte Nummer bleibt | | |
| T04-35 | „Sterbefall“ | Status verstorben, keine Schreiben/Geburtstage mehr, Konto-Hinweis | | |
| T04-36 | **KA** / **AL**: Knöpfe Neues Mitglied, Bearbeiten, Austritt | nicht vorhanden | | |

## Ergebnis

| Datum | Tester | Rolle(n) | Gerät/Browser | ✓ | ✗ | ~ | – | Fehler-IDs |
|---|---|---|---|---|---|---|---|---|
| | | | | | | | | |

Bei ✗ den Befund in `FEHLERLISTE.md` eintragen. Allgemeine Prüfpunkte: siehe `00_UEBERSICHT.md`.
