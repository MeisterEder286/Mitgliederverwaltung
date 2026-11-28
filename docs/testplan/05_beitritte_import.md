# Block 05 – Beitritte importieren (XML) und Online-Anträge

**Rolle:** MV (braucht auch Konto-Bearbeiten) · **Code:** `src/client/ansicht_beitritt.html`, `src/api/Beitritt.js`, `src/modul/Beitritt.js`, `src/lib/beitritt.js`, `src/lib/antrag2.js`, `src/lib/eingang.js`
**Testdateien:** `test/daten/beitritt/einzel.xml`, `familie.xml`, `homepage*.xml`; Online: `online-familie.json`, `online-kind.json` (Eingang siehe `docs/EINGANG.md`)

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T05-01 | Mitglieder → „Beitritte aus XML importieren“ | Seite „Beitritte importieren“ | | |
| T05-02 | `einzel.xml` wählen | Vorschau: Person mit vorläufiger Nummer, Konto (IBAN maskiert), Warnungen | | |
| T05-03 | Mehrere Dateien zugleich (`einzel`, `familie`, `homepage-3personen`) | je Antrag eine Vorschau | | |
| T05-04 | Familie: Person 1 zahlt, weitere über Person 1 | so in der Vorschau; Familienbeitrag | | |
| T05-05 | Antrag mit ungültiger IBAN | Konto „Überweisung“ mit Hinweis | | |
| T05-06 | Person existiert schon | Wahl je Person „Trotzdem neu“ / „Wiedereintritt“ (nur bei Ausgetretenen) | | |
| T05-07 | Einzelnen Antrag abwählen | wird nicht importiert | | |
| T05-08 | „Importieren“ | Bericht je Datei mit vergebenen Nummern und Nicht-Importiertem; je Antrag ganz oder gar nicht | | |
| T05-09 | Mandatsdatum = Eintrittsdatum | ja | | |
| T05-10 | „Aufnahmebestätigungen erstellen“ | führt zu Schreiben mit diesen Empfängern | | |
| T05-11 | Dieselbe Datei erneut importieren | Dublettenhinweise | | |
| T05-12 | Kaputte/fremde XML-Datei | verständliche Fehlermeldung | | |
| T05-13 | „← Zurück“ | zurück ohne Import | | |
| T05-20 | Online-Anträge: oben „Online-Anträge von der Homepage“ | Liste offener Anträge, PDF-Link öffnet | | |
| T05-21 | Anträge ankreuzen → „Ausgewählte prüfen“ | Vorschau wie XML | | |
| T05-22 | Übernehmen | PDF als Dokument verknüpft (Antrag je Person, Mandat am Konto); Einwilligungen angelegt; Tarif aus Stammdaten | | |
| T05-23 | Fehlender „Schlüssel im Online-Formular“ (Beitragsart/Abteilung) | Warnung in der Vorschau | | |
| T05-24 | „Nicht übernehmen“ mit Grund | Antrag abgeschlossen, verschwindet aus offener Liste | | |
| T05-25 | Online-Antrag eines Kindes | gesetzliche Vertretung übernommen | | |
| T05-26 | Kachel Startseite zählt danach weniger | ja | | |

## Ergebnis

| Datum | Tester | Rolle(n) | Gerät/Browser | ✓ | ✗ | ~ | – | Fehler-IDs |
|---|---|---|---|---|---|---|---|---|
| | | | | | | | | |

Bei ✗ den Befund in `FEHLERLISTE.md` eintragen. Allgemeine Prüfpunkte: siehe `00_UEBERSICHT.md`.
