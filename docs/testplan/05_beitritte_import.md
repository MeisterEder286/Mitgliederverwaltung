# Block 05 – Beitritte importieren (XML) und Online-Anträge

**Rolle:** MV (braucht auch Konto-Bearbeiten) · **Code:** `src/client/ansicht_beitritt.html`, `src/api/Beitritt.js`, `src/modul/Beitritt.js`, `src/lib/beitritt.js`, `src/lib/antrag2.js`, `src/lib/eingang.js`
**Testdateien:** `test/daten/beitritt/einzel.xml`, `familie.xml`, `homepage*.xml`; Online: `online-familie.json`, `online-kind.json` (Eingang siehe `docs/EINGANG.md`)

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T05-01 | Mitglieder → „Beitritte aus XML importieren“ | Seite „Beitritte aus XML importieren“ | ✓ lokal | Überschrift heißt „Beitritte aus XML importieren“ (Testplan angepasst) |
| T05-02 | `einzel.xml` wählen | Vorschau: Person mit vorläufiger Nummer, Konto (IBAN maskiert), Warnungen | ✓ lokal | Nr. 0698 (vorläufig), Konto „DE02 •••• •••• 2051“, Mandatsdatum, Warnungen; keine Klartext-IBAN im HTML. F-0208: Datum in der Warnung als 2026-11-01 → behoben in 7da6c66. |
| T05-03 | Mehrere Dateien zugleich (`einzel`, `familie`, `homepage-3personen`) | je Antrag eine Vorschau | ✓ lokal | 6 Dateien zugleich → 6 Vorschau-Karten |
| T05-04 | Familie: Person 1 zahlt, weitere über Person 1 | so in der Vorschau; Familienbeitrag | ✓ lokal | Person 1 „zahlt selbst“, weitere „Zahler: Person 1“, „Als Familie Beispielhuber (180,00 € gemeinsam)“ |
| T05-05 | Antrag mit ungültiger IBAN | Konto „Überweisung“ mit Hinweis | ✓ lokal | Konto „Überweisung“ + Warnung „IBAN … ungültig“, im Bericht wiederholt |
| T05-06 | Person existiert schon | Wahl je Person „Trotzdem neu“ / „Wiedereintritt“ (nur bei Ausgetretenen) | ✗ lokal | Ausgetretene: Auswahl + Wiedereintritt (alte Nr. 0106 bleibt) ✓. F-0207: „Wiedereintritt bei Nr. …“ wird auch bei **aktiven** Dubletten angeboten; Server lehnt dann den ganzen Antrag ab → behoben in 7da6c66. |
| T05-07 | Einzelnen Antrag abwählen | wird nicht importiert | ✓ lokal | abgewählter Antrag: „NICHT importiert: … – übersprungen“, keine Person angelegt |
| T05-08 | „Importieren“ | Bericht je Datei mit vergebenen Nummern und Nicht-Importiertem; je Antrag ganz oder gar nicht | ✓ lokal | Bericht je Datei mit Nummern, Links, Konto öffnen; Antrag mit Fehler komplett nicht importiert (ganz oder gar nicht) |
| T05-09 | Mandatsdatum = Eintrittsdatum | ja | ✓ lokal | Mandatsdatum im Konto = Eintritt (01.11.2026 bzw. 01.10.2026), Warnung weist darauf hin |
| T05-10 | „Aufnahmebestätigungen erstellen“ | führt zu Schreiben mit diesen Empfängern | ✓ lokal | → Schreiben, Vorlage „Aufnahmebestätigung“ gewählt, 4 Empfänger vorausgewählt (mit Vorlagen aus Startbelegung; ohne Vorlagen nur Hinweis „keine Vorlagen“) |
| T05-11 | Dieselbe Datei erneut importieren | Dublettenhinweise | ✓ lokal | „Bereits vorhanden als Nr. 0698 (aktiv)“ je Person; ohne Entscheidung: verständliche Ablehnung je Datei. Keine Prüfung auf vorhandene IBAN (F-0210, Vorschlag) → behoben in 7da6c66. |
| T05-12 | Kaputte/fremde XML-Datei | verständliche Fehlermeldung | ✓ lokal | „NICHT lesbar: kaputt.xml – Keine gültige XML-Datei“, fremd: „Keine Datensätze (<Daten16>)“, leer ✓; fremde JSON nur als Meldung oben (bleibt bei neuer Dateiwahl stehen) |
| T05-13 | „← Zurück“ | zurück ohne Import | ✓ lokal | zurück zur Mitgliederliste, nichts angelegt |
| T05-20 | Online-Anträge: oben „Online-Anträge von der Homepage“ | Liste offener Anträge, PDF-Link öffnet | ✓ lokal | Liste offener Anträge mit Namen/Datum, „PDF mit Unterschrift“ (target _blank, Drive-Link). Öffnen des echten PDFs: – Google |
| T05-21 | Anträge ankreuzen → „Ausgewählte prüfen“ | Vorschau wie XML | ✓ lokal | Ankreuzen/abwählen, „Ausgewählte prüfen“ → Vorschau wie XML inkl. Tarif und Einwilligungen |
| T05-22 | Übernehmen | PDF als Dokument verknüpft (Antrag je Person, Mandat am Konto); Einwilligungen angelegt; Tarif aus Stammdaten | ✓ lokal | Dokumente: Aufnahmeantrag je Person + SEPA-Mandat am Konto (Link aus pdf_link); Einwilligungen angelegt (Kind: erteilt_durch Vertretung); Familienbeitrag 180 € aus Stammdaten. Echter Drive-Ordner: – Google |
| T05-23 | Fehlender „Schlüssel im Online-Formular“ (Beitragsart/Abteilung) | Warnung in der Vorschau | ✓ lokal | Tarif „luxustarif“ und Abteilung „schach“: Warnungen mit Hinweis auf Stammdaten; „Beitragsart offen“ |
| T05-24 | „Nicht übernehmen“ mit Grund | Antrag abgeschlossen, verschwindet aus offener Liste | ✓ lokal | leerer Grund → Feldfehler; mit Grund → „nicht übernommen“ unter Erledigt, offene Liste 1 weniger |
| T05-25 | Online-Antrag eines Kindes | gesetzliche Vertretung übernommen | ✓ lokal | Kind: vertreter_name „Petra Onlinekind“; Kind in Familie: Vertretung = Person 1 |
| T05-26 | Kachel Startseite zählt danach weniger | ja | ✓ lokal | Kachel 4 → nach 2 Übernahmen + 1 Ablehnung 1 |

## Ergebnis

| Datum | Tester | Rolle(n) | Gerät/Browser | ✓ | ✗ | ~ | – | Fehler-IDs |
|---|---|---|---|---|---|---|---|---|
| 29.11.2026 | Claude (lokal, test/ui/harness.js) | MV | Chromium 1280 px / 360 px | 19 | 1 | 0 | 0 | F-0207, F-0208, F-0210 (`ergebnisse/FEHLER_02_05_06.md`) |

Bei ✗ den Befund in `FEHLERLISTE.md` eintragen (lokaler Lauf 29.11.2026: `ergebnisse/FEHLER_02_05_06.md`; Testplan-Korrekturen sind in der Bemerkung vermerkt; „– Google“-Anteile – echte Eingangstabelle, Drive-PDF – stehen in der Bemerkung). Allgemeine Prüfpunkte: siehe `00_UEBERSICHT.md`.
