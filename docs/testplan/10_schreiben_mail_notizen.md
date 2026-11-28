# Block 10 – Schreiben, E-Mail-Versand, Vorlagen, Serienbrief, Notizen

**Rollen:** MV, KA (Notizen-Sichtkreise auch AL, JL) · **Code:** `src/client/ansicht_korrespondenz.html`, `ansicht_notizen.html`, `src/api/Korrespondenz.js`, `src/api/Mail.js`, `src/api/Notizen.js`, `src/lib/vorlagen.js`, `src/lib/mail.js`, `src/lib/notizen.js`
**Vorbedingung E-Mail:** `mail_aktiv = ja` **und** `mail_test_an = <eigene Adresse>` (Testmodus).

## Postausgang

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T10-01 | Reiter „Postausgang“, Zahl am Reiter | offene Vorgänge: Austritts-/Aufnahmebestätigung, Rückfrage Zahler, SEPA-Vorabinfo, Rücklastschrift, Bankverbindung, Ausbildungsnachweis | | |
| T10-02 | „Vorbereiten“ | passendes Schreiben vorbelegt, **nichts automatisch gesendet** | | |
| T10-03 | Nach Erstellen verschwindet der Vorgang | ja | | |

## Neues Schreiben

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T10-10 | Vorlage wählen, Empfänger suchen/auswählen, „Alle angezeigten auswählen“, „Auswahl leeren“ | funktioniert | | |
| T10-11 | Schnellknöpfe Rechnung / Mahnung / SEPA-Vorabinformation | Vorlage + Empfänger vorbelegt | | |
| T10-12 | „Vorschau“ | Platzhalter gefüllt, DIN 5008, keine `{{…}}` übrig | | |
| T10-13 | Tabelle „Kanal je Empfänger“ | Brief/E-Mail nach Versandart + vorhandener Adresse, änderbar | | |
| T10-14 | Minderjähriger | Mail an gesetzliche Vertretung | | |
| T10-15 | Rechnung/Mahnung an Nicht-Mitglied-Kontoinhaber | Brief statt Mail | | |
| T10-16 | „Erstellen & drucken (n)“ | nur Briefe, Druckdialog, Seitenumbruch je Brief | | |
| T10-17 | „E-Mails senden (n)“ | Rückfrage; Ergebnis je Empfänger; Betreff „[TEST]“, alle an `mail_test_an`, Status „testmodus“ | | |
| T10-18 | Aufnahme-/Austrittsbestätigung per Mail | PDF-Anhang (`mail_pdf_anhang`) | | |
| T10-19 | Briefkopf, Fußzeile, Logo, Antwort-an (Finanzen-Adresse bei Rechnung) | korrekt in Mail | | |
| T10-20 | Mehr Mails als `mail_max_je_lauf` / Kontingent | verständliche Meldung, nichts teilweise gesendet | | |
| T10-21 | `mail_aktiv = nein` | Senden-Knopf nicht verfügbar / Hinweis | | |

## Erstellte Schreiben, Vorlagen, Dokumente, Serienbrief

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T10-30 | „Erstellte Schreiben“: Filter, Status gesendet/testmodus/fehlgeschlagen | korrekt | | |
| T10-31 | „Erneut drucken“ | identischer Text wie beim Erstellen | | |
| T10-32 | „Fehlgeschlagene E-Mails erneut senden (n)“ | schickt gespeicherten Text erneut | | |
| T10-33 | Schreiben erscheint im Mitglied unter „Dokumente & Notizen“ | ja, nachdruckbar | | |
| T10-34 | „Vorlagen“: „Neue Vorlage“, bearbeiten, Platzhalter, aktiv/inaktiv, „Wirksam ab“ | gespeichert, in Auswahl sichtbar | | |
| T10-35 | Vorlage mit unbekanntem Platzhalter | Warnung | | |
| T10-36 | „Dokument verknüpfen“ (Drive-Link Antrag/SEPA-Mandat), „entfernen“ | Link gespeichert und öffnet | | |
| T10-37 | „Serienbrief-Export“ → „CSV für Word herunterladen“ | Spalten = Platzhalter, Umlaute ok | | |

## Notizen

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T10-40 | Mitglied → „Notiz hinzufügen“ (Art Notiz/Telefonat/Rückfrage/Wiedervorlage) | gespeichert | | |
| T10-41 | „Wiedervorlage am“ heute | erscheint in Notizen → „Zu erledigen“ und auf Startseite | | |
| T10-42 | Sichtkreis wählen | nur eigene Kreise wählbar (Verwaltung/Finanzen/Abteilung/Jugend) | | |
| T10-43 | Notiz Kreis „Finanzen“ mit **AL** ansehen | nicht sichtbar | | |
| T10-44 | **AL**: Notizen nur der eigenen Abteilung und nur zu sichtbaren Personen | ja | | |
| T10-45 | „Bearbeiten“/„Erledigen“ durch Verfasser bzw. Verwaltung; fremde Notiz durch KA | nur Berechtigte | | |
| T10-46 | „Löschen“ nur Verwaltung, nicht bei offener Rückfrage/Wiedervorlage | ja | | |
| T10-47 | Rückfrage Zahler → „Antwort erfassen“ (Bisheriges/Eigenes Konto/Überweisung) | kein Konto geändert; Konto/Finanzen öffnet; Wiedervorlage für Kasse | | |
| T10-48 | „Alle Notizen“ + CSV | korrekt | | |
| T10-49 | Konto → „Notizen zum Konto“ | ja | | |

## Ergebnis

| Datum | Tester | Rolle(n) | Gerät/Browser | ✓ | ✗ | ~ | – | Fehler-IDs |
|---|---|---|---|---|---|---|---|---|
| | | | | | | | | |

Bei ✗ den Befund in `FEHLERLISTE.md` eintragen. Allgemeine Prüfpunkte: siehe `00_UEBERSICHT.md`.
