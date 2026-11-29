# Block 10 – Schreiben, E-Mail-Versand, Vorlagen, Serienbrief, Notizen

**Rollen:** MV, KA (Notizen-Sichtkreise auch AL, JL) · **Code:** `src/client/ansicht_korrespondenz.html`, `ansicht_notizen.html`, `src/api/Korrespondenz.js`, `src/api/Mail.js`, `src/api/Notizen.js`, `src/lib/vorlagen.js`, `src/lib/mail.js`, `src/lib/notizen.js`
**Vorbedingung E-Mail:** `mail_aktiv = ja` **und** `mail_test_an = <eigene Adresse>` (Testmodus).

## Postausgang

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T10-01 | Reiter „Postausgang“, Zahl am Reiter | offene Vorgänge: Austritts-/Aufnahmebestätigung, Rückfrage Zahler, SEPA-Vorabinfo, Rücklastschrift, Bankverbindung, Ausbildungsnachweis | ✓ lokal | 6 der 7 Gruppen nachgestellt (Austritt, Aufnahme, Rückfrage Zahler, SEPA-Vorabinfo, Rücklastschrift, Bankverbindung); Ausbildungsnachweis nicht nachgestellt. Zahl am Reiter stimmt |
| T10-02 | „Vorbereiten“ | passendes Schreiben vorbelegt, **nichts automatisch gesendet** | ✓ lokal | je Gruppe passende Vorlage + Empfänger (Personen bzw. Konten/Sollstellungen), Rückfrage mit „Wirksam ab“; keine Mail, kein Anschreiben angelegt |
| T10-03 | Nach Erstellen verschwindet der Vorgang | ja | ✓ lokal | Aufnahme (Brief) und Austritt (Mail) verschwinden nach Erstellen/Senden |

## Neues Schreiben

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T10-10 | Vorlage wählen, Empfänger suchen/auswählen, „Alle angezeigten auswählen“, „Auswahl leeren“ | funktioniert | ✓ lokal | Suche, Häkchen, „Alle angezeigten“ (4 bzw. 268), „Auswahl leeren“ → 0; Vorschau ohne Empfänger → Meldung |
| T10-11 | Schnellknöpfe Rechnung / Mahnung / SEPA-Vorabinformation | Vorlage + Empfänger vorbelegt | ✓ lokal | Konto-Detail: Rechnung/Mahnung/SEPA-Vorabinfo → passende Vorlage, „1 Konto aus der vorherigen Ansicht“ |
| T10-12 | „Vorschau“ | Platzhalter gefüllt, DIN 5008, keine `{{…}}` übrig | ✓ lokal | alle 15 Startvorlagen: keine {{…}}, kein undefined; Hinweis bei leeren Angaben (z. B. glaeubiger_id bei Platzhalter-ID). Druck-CSS A4, Anschriftfeld 45/51 mm; echtes Druckbild nur im Browserdruck |
| T10-13 | Tabelle „Kanal je Empfänger“ | Brief/E-Mail nach Versandart + vorhandener Adresse, änderbar | ✓ lokal | E-Mail nur bei Versandart E-Mail + Adresse; ohne Adresse E-Mail-Option gesperrt; Umstellen ändert Zähler |
| T10-14 | Minderjähriger | Mail an gesetzliche Vertretung | ✓ lokal | Mail an E-Mail des Vertretungs-Mitglieds (email_an), Brief „An die Erziehungsberechtigten von …“ |
| T10-15 | Rechnung/Mahnung an Nicht-Mitglied-Kontoinhaber | Brief statt Mail | ✓ lokal | externer Kontoinhaber: Kanal Brief, Hinweis „Externer Zahler ohne E-Mail-Adresse“, E-Mails senden (0) |
| T10-16 | „Erstellen & drucken (n)“ | nur Briefe, Druckdialog, Seitenumbruch je Brief | ✓ lokal | druckt nur Briefe (1 von 3), page-break je .seite; Druckdialog abgefangen – echter Druck nicht geprüft |
| T10-17 | „E-Mails senden (n)“ | Rückfrage; Ergebnis je Empfänger; Betreff „[TEST]“, alle an `mail_test_an`, Status „testmodus“ | ✓ lokal | Rückfrage „TESTMODUS: Alle gehen an …“, Bericht je Empfänger, Betreff [TEST], alle an mail_test_an, Status testmodus; Knopf danach (0) |
| T10-18 | Aufnahme-/Austrittsbestätigung per Mail | PDF-Anhang (`mail_pdf_anhang`) | ✓ lokal | Austrittsbestätigung mit PDF-Anhang (Fake), Geburtstag ohne, mail_pdf_anhang=nein ohne. PDF-Aussehen nur in Google prüfbar |
| T10-19 | Briefkopf, Fußzeile, Logo, Antwort-an (Finanzen-Adresse bei Rechnung) | korrekt in Mail | ✓ lokal | HTML-Mail mit Briefkopf, Fußzeile, Logo-URL, Absendername; replyTo Rechnung = mail_antwort_an_finanzen, sonst mail_antwort_an. Darstellung im echten Postfach: – Google |
| T10-20 | Mehr Mails als `mail_max_je_lauf` / Kontingent | verständliche Meldung, nichts teilweise gesendet | ✓ lokal | max_je_lauf=2 bzw. Kontingent 2 bei 3 Mails: klare Meldung, 0 Mails, 0 Anschreiben |
| T10-21 | `mail_aktiv = nein` **und** `mail_test_an` leer | Senden-Knopf nicht verfügbar / Hinweis (mit `mail_test_an` geht der Testmodus auch bei `mail_aktiv = nein` – gewollt) | ✓ lokal | aus + ohne Testadresse: kein Senden-Knopf, Hinweis; API abgewiesen. mail_aktiv=ja ohne Test: echte Adressen. **Erwartung präzisiert** (Testmodus geht auch bei mail_aktiv=nein, gewollt) |

## Erstellte Schreiben, Vorlagen, Dokumente, Serienbrief

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T10-30 | „Erstellte Schreiben“: Filter, Status gesendet/testmodus/fehlgeschlagen | korrekt | ✓ lokal | fehlgeschlagen (Fake) im Bericht und unter „Erstellte Schreiben“ (E-Mail · fehlgeschlagen/testmodus, Post); Filter Anlass/Jahr |
| T10-31 | „Erneut drucken“ | identischer Text wie beim Erstellen | ~ lokal | Text gleich, aber Ort/Datum rutscht beim Nachdruck unter den Betreff, Gruß ohne Abstand → F-1001 |
| T10-32 | „Fehlgeschlagene E-Mails erneut senden (n)“ | schickt gespeicherten Text erneut | ✓ lokal | Knopf (2), schickt gespeicherten Inhalt, Status → testmodus, Knopf verschwindet |
| T10-33 | Schreiben erscheint im Mitglied unter „Dokumente & Notizen“ | ja, nachdruckbar | ✓ lokal | Reiter „Dokumente & Notizen“, Klick → Nachdruck-Dialog |
| T10-34 | „Vorlagen“: „Neue Vorlage“, bearbeiten, Platzhalter, aktiv/inaktiv; „Wirksam ab“ (Eingabe im Neuen Schreiben für `{{wirksam}}`) | gespeichert, in Auswahl sichtbar | ✓ lokal | neu/bearbeiten/inaktiv, Platzhalter-Knöpfe, lokale Vorschau; inaktiv verschwindet aus Auswahl. **Plan korrigiert:** „Wirksam ab“ ist Eingabe im Neuen Schreiben ({{wirksam}}), kein Vorlagenfeld – geprüft ok |
| T10-35 | Vorlage mit unbekanntem Platzhalter | Warnung | ✓ lokal | Feldfehler „Unbekannte Platzhalter: falsch_feld“, nicht gespeichert; lokale Vorschau zeigt {{falsch_feld}} |
| T10-36 | „Dokument verknüpfen“ (Drive-Link Antrag/SEPA-Mandat), „entfernen“ | Link gespeichert und öffnet | ✓ lokal | nur https://drive.google.com, javascript: abgewiesen, target=_blank/noopener; entfernen ok. Öffnen des echten Drive-Links: – Google |
| T10-37 | „Serienbrief-Export“ → „CSV für Word herunterladen“ | Spalten = Platzhalter, Umlaute ok | ✓ lokal | CSV mit BOM, Spalten = Serienfelder, Umlaute ok, Export protokolliert |

## Notizen

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T10-40 | Mitglied → „Notiz hinzufügen“ (Art Notiz/Telefonat/Rückfrage/Wiedervorlage) | gespeichert | ✓ lokal | alle 4 Arten gespeichert, Art.-9-Hinweis, Knopf „Notizen (n)“ |
| T10-41 | „Wiedervorlage am“ heute | erscheint in Notizen → „Zu erledigen“ und auf Startseite | ✓ lokal | Wiedervorlage heute unter „Zu erledigen“ und Startseite; in 3 Tagen nicht |
| T10-42 | Sichtkreis wählen | nur eigene Kreise wählbar (Verwaltung/Finanzen/Abteilung/Jugend) | ~ lokal | Kreise je Rolle richtig (MV/VS alle, KA Finanzen, AL eigene Abteilung, JL+AL Turnen Abteilung+Jugend). Abteilung immer mit „Fußball“ vorbelegt statt der Abteilung der Person → F-1003 |
| T10-43 | Notiz Kreis „Finanzen“ mit **AL** ansehen | nicht sichtbar | ✓ lokal | Finanzen-Notiz für AL unsichtbar, API erledigen → zugriff |
| T10-44 | **AL**: Notizen nur der eigenen Abteilung und nur zu sichtbaren Personen | ja | ✓ lokal | AL Fußball sieht nur Abteilung-1-Notizen zu sichtbaren Personen (Abt.-1-Notiz an Turnen-Person unsichtbar) |
| T10-45 | „Bearbeiten“/„Erledigen“ durch Verfasser bzw. Verwaltung; fremde Notiz durch KA | nur Berechtigte | ✓ lokal | Knöpfe nur für Verfasser/Verwaltung; KA bei MV-Notiz keine Knöpfe, API → zugriff; Bearbeiten durch MV gespeichert |
| T10-46 | „Löschen“ nur Verwaltung, nicht bei offener Rückfrage/Wiedervorlage | ja | ✓ lokal | Löschen nur Verwaltung; offene Wiedervorlage/Rückfrage ohne Knopf, API mit Meldung abgewiesen |
| T10-47 | Rückfrage Zahler → „Antwort erfassen“ (Bisheriges/Eigenes Konto/Überweisung) | kein Konto geändert; Konto/Finanzen öffnet; Wiedervorlage für Kasse | ✗ lokal | Ablauf richtig (kein Konto geändert, Sprung ins Konto, Folge-Wiedervorlage Finanzen), aber Ergebnis endet ohne Bemerkung auf „ null“ → F-1002 (C) |
| T10-48 | „Alle Notizen“ + CSV | korrekt | ✓ lokal | Filter Art/Kreis/Status; CSV (BOM) = Karten, Export protokolliert |
| T10-49 | Konto → „Notizen zum Konto“ | ja | ✓ lokal | Abschnitt „Notizen zum Konto“ mit Konto-Notizen |

## Ergebnis

| Datum | Tester | Rolle(n) | Gerät/Browser | ✓ | ✗ | ~ | – | Fehler-IDs |
|---|---|---|---|---|---|---|---|---|
| 29.11.2026 | Claude (automatisiert, test/ui/harness) | MV, KA, AL, JL, VS | Chromium 1280 px + 360 px | 30 | 1 | 2 | 0 | F-1001, F-1002, F-1003 |

Befunde dieses Laufs: `ergebnisse/FEHLER_10_11_12.md`. Bei ✗ den Befund in `FEHLERLISTE.md` eintragen. Allgemeine Prüfpunkte: siehe `00_UEBERSICHT.md`.
