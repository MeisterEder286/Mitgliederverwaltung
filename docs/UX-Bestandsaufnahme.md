# UX-Bestandsaufnahme Mitgliederverwaltung

Stand: 10.12.2026 · geprüft in der Google-Testumgebung (Rolle Mitgliederverwalter), Desktop 1280 px und Handy 375 px.

## Gesamteindruck

Die Grundlage ist gut: einheitliche Vereinsfarben, klare Kopfleiste, Statusmarken („● aktiv“), Kennzahl-Kacheln, eine untere Navigationsleiste auf dem Handy, sichtbarer Tastaturfokus. Die App wirkt nicht billig, aber **voll und gleichförmig**. Fast alles hat das gleiche Gewicht, und für dieselben Aufgaben gibt es je nach Ansicht andere Muster. Das Hauptproblem ist die **Struktur**, nicht die Optik.

## Die wichtigsten Befunde (nach Wirkung sortiert)

### 1. Drei Navigationsebenen mit zwei verschiedenen Mustern
- Hauptnavigation (Start, Mitglieder, Finanzen …) → darunter **Pillen** (Mitglieder | Familien | Funktionen …) → darunter teils noch **Reiter** (Postausgang | Neues Schreiben …).
- Bei Mitglieder gibt es nur Pillen, bei Finanzen nur Reiter (10 Stück), bei Schreiben, Berichte und Verwaltung beides übereinander.
- Man sieht nicht auf einen Blick, wo man ist. „Dashboard“ unter Berichte konkurriert mit „Start“, das selbst schon ein Dashboard ist.

**Vorschlag:** Höchstens zwei Ebenen. Unterbereiche einheitlich als Reiter. Pillen nur noch als Filter. Die Bereiche neu schneiden, siehe Abschnitt „Struktur“.

### 2. Alles hat gleiches Gewicht
- Mitglied-Detail: Bearbeiten, Austritt erfassen, **Sterbefall**, Post kam zurück, Schreiben …, Notizen stehen gleichrangig nebeneinander. Auf dem Handy belegen sie drei Zeilen. Seltene, folgenschwere Aktionen wie Sterbefall gehören nicht neben „Bearbeiten“.
- Start: 13 Kacheln in drei Gruppen, alle gleich groß. Rot, gelb und weiß unterscheiden sich, aber das Auge findet keinen Einstieg.

**Vorschlag:** Pro Seite eine Hauptaktion. Seltene Aktionen kommen in ein Menü „Weitere Aktionen …“. Start zeigt oben „Zu erledigen“ als priorisierte Liste und darunter die Kennzahlen kompakter.

### 3. Erklär-Symbole (i) überall
- Fast jede Überschrift, jede Spaltenüberschrift und jede Kachel hat ein (i). Zusätzlich hat jeder Reiter einen grünen Infokasten.
- Das macht die Oberfläche unruhig. Wichtige Hinweise gehen in der Menge unter.

**Vorschlag:** (i) nur, wo ein Begriff wirklich unklar ist (z. B. „Seq.“, „Klärliste“). Infokästen nur beim ersten Besuch oder als einklappbare Hilfe. Die Option „Erklärungen ausblenden“ gibt es schon, sie sollte für erfahrene Nutzer der Standard sein.

### 4. Mitgliederliste auf dem Handy
- Bis zum ersten Mitglied muss man über 1,5 Bildschirme scrollen: Pillen, Titel, zwei Knöpfe, Suche, „Zuletzt“, „Filter“-Überschrift, drei Kacheln, Sortierung.
- Jede Mitgliedskarte ist ca. 200 px hoch, mit 8 beschrifteten Zeilen. Pro Bildschirm passen 2 von 1.011 Mitgliedern.
- Die Überschrift „Filter“ steht da, aber die Filter selbst sind nicht zu sehen.

**Vorschlag:** Suche ganz oben und fest stehend. Filter hinter einem Knopf „Filter (2)“. Kacheln auf eine Zeile verdichten. Karten zweizeilig: Name, Nr. und Status in der ersten Zeile, Abteilungen und Ort in der zweiten. Das ergibt 6 bis 8 Mitglieder pro Bildschirm.

### 5. Tabellen auf dem Desktop
- In der Mitgliederliste sind die Spalten „Funktion“ und „Nachweise“ fast immer „–“. (Die Liste lädt bereits in 50er-Blöcken mit „Mehr anzeigen“ nach.)
- Bei Berichte → BLSV-Bestand ist die letzte Spalte („passiv“) abgeschnitten, der Knopf „Jahresstatistik einfrieren …“ läuft über den Rand.
- In Finanzen sind Zahlen teils rechtsbündig, teils linksbündig. Die Spaltenüberschriften haben fast alle ein (i).

**Vorschlag:** Einheitliche Tabellenregeln: Zahlen und Beträge rechtsbündig, leere Spalten ausblenden, eine feste erste Spalte.

### 6. Fachbegriffe aus dem Code in der Oberfläche
- Verwaltung → Rechte je Rolle zeigt interne Schlüssel wie `mitglied_lesen, qualifikation_erfassen, notiz_schreiben`.
- „Seq.“, „RCUR“ und „Klärliste“ ohne Erklärung im Klartext.

**Vorschlag:** Für Rechte Klartext in Gruppen, z. B. „Mitglieder: ansehen, bearbeiten“. Für Fachbegriffe ein Glossar oder einen Tooltip mit verständlichem Text.

### 7. Kleinigkeiten, die den Gesamteindruck drücken
- Start: Vier Kacheln zeigen beim Laden nur „… lädt …“ ohne Titel, und die Kachelreihe bricht in eine zweite Zeile um.
- Berichte: Beim Feld „Stichtag“ steht das (i) unter der Beschriftung statt daneben.
- Handy-Detail: E-Mail-Adressen brechen mitten im Wort um, die Reiterleiste zeigt einen sichtbaren Scrollbalken.
- Kopfleiste auf dem Handy: „Mitgliederverwaltung · Beitragsjahr 2026“ bricht um, der Vereinsname fehlt.

## Befund im Code

- `stil.html` hat ein ordentliches Variablen-Set, aber nur ca. 40 Bausteine. Dazu kommen rund **270 Zeilen eigenes CSS in 14 Ansichten** (am meisten in Mitglieder mit 60 und Verwaltung mit 43) und **etwa 40 fest eingetragene Farben** außerhalb von `stil.html`.
- Folge: Abstände, Tabellen und Knopfgruppen sehen je Ansicht leicht anders aus.

## Struktur: Vorschlag für die Hauptnavigation

| Heute | Vorschlag |
|---|---|
| Start | **Start**: Zu erledigen und Kennzahlen (übernimmt Berichte → Dashboard) |
| Mitglieder (Mitglieder, Familien, Funktionen, Nachweise, Ehrungen) | **Mitglieder**: unverändert, aber als Reiter |
| Finanzen (10 Reiter) | **Finanzen**: Reiter nach Ablauf gruppiert: Übersicht · Sollstellung & SEPA · Klärung & Mahnung · Einstellungen |
| Schreiben (Schreiben, Notizen + 5 Reiter) | **Schreiben**: Postausgang · Neues Schreiben · Archiv · Vorlagen (Notizen gehören ins Mitglied) |
| Berichte (Berichte, Auswertungen, Dashboard + Reiter) | **Berichte**: eine Liste aller Berichte statt verschachtelter Reiter |
| Verwaltung (Verwaltung, Datenschutz, Messwerte + Reiter) | **Verwaltung**: unverändert, Messwerte nur für Admins |

Das ist ein Vorschlag zur Diskussion. Welche Bereiche wer täglich braucht, weißt du besser.

## Vorgehen

1. **Bausteine festlegen** in `stil.html`: Seitenkopf mit einer Hauptaktion, Reiter, Filterleiste, Tabelle, Mitgliedskarte (kompakt), Aktionsmenü, Leer- und Ladezustand. Die eigenen CSS-Blöcke in den Ansichten werden auf diese Bausteine umgestellt.
2. **Mitglieder** zuerst (Liste und Detail, Handy und Desktop): Dort ist der Gewinn am größten.
3. **Start** neu ordnen.
4. **Navigation** auf zwei Ebenen umbauen.
5. Danach Finanzen, Schreiben, Berichte, Verwaltung.

Jeder Schritt bekommt einen eigenen Commit, mit `npm test` und `npm run test:ui` und einem Vorher-Nachher-Screenshot aus `npm run vorschau -- Mitgliederverwalter --gross`.

## Umgesetzt (Schritt 1: Bausteine + Mitglieder)

- **Neue Bausteine** in `stil.html` / `kern.html`: `App.aktionsmenue` („Weitere Aktionen ▾“), `.klappe` (Aufklapper, der wie ein Knopf aussieht), `.kacheln.kompakt` (auf dem Handy kleine Chips statt großer Kacheln), kompakte Tabellenkarten über `spalte.karte` (`'marke'`, `'neben'`, `'aus'`), `spalte.ohneLeere`, Status-Marken und Warn-/Info-Farben als gemeinsame Variablen.
- **Ruhigere Erklärungen:** Das (i) ist grau statt grün. In Spaltenköpfen, Kacheln und Detaillisten erscheint es mit der Maus erst beim Darüberfahren. Die Zeile unter den Reitern hat keinen Kasten mehr.
- **Mitgliederliste:** Filter als Knopf „Filter ▾“, Kennzahlen als kleine Chips, Karten auf dem Handy zweizeilig (Name + Status, darunter Nr. · Ort · Abteilungen). Spalten „Funktion“ und „Nachweise“ entfallen, wenn sie in der Auswahl leer sind.
- **Mitglied-Detail:** Bearbeiten ist die Hauptaktion, daneben Schreiben und Notizen. Austritt, Wiedereintritt, Post kam zurück und Sterbefall (rot, abgesetzt) liegen unter „Weitere Aktionen“. Auf dem Handy steht die Beschriftung über dem Wert.
- **Kopfleiste Handy:** „Beitragsjahr 2026“ in eigener Zeile statt Umbruch.

## Umgesetzt (Schritt 2: Startseite)

- **Zu erledigen** ist jetzt eine Aufgabenliste (neuer Baustein `App.aufgabenliste`): offene Punkte oben mit farbiger Zahl (Fehler vor Warnungen), Punkte mit 0 gedämpft unter „Nichts offen“, Ladefehler gedämpft am Ende. Ohne offene Punkte: „Alles erledigt“.
- **Überblick** fasst die Kennzahlen (Mitglieder und Summe offener Beiträge) zusammen; offene Beiträge und Rücklastschriften sind Aufgaben.
- Ab 960 px zwei Spalten: links Aufgaben und Wiedervorlagen, rechts Überblick und Geburtstage (10 je Block, auf dem Handy als kompakte Karten).

## Umgesetzt (Schritt 3: Navigation)

- **Zwei Muster statt drei:** Die Unterbereiche einer Gruppe (z. B. Mitglieder · Familien · Funktionen) sind jetzt ein grauer Streifen direkt unter der Hauptnavigation, mit Unterstreichung statt grüner Pillen. Sie gehören damit optisch zur Navigation. Reiter innerhalb einer Seite (z. B. Postausgang · Neues Schreiben) stehen weiß auf der Seite.
- Auf dem Handy ist der Streifen eine wischbare Zeile (Ausblendung am rechten Rand, aktiver Bereich wird ins Bild geschoben) statt zwei umbrechender Pillenzeilen.
- „Dashboard“ unter Berichte heißt jetzt **„Vereinsentwicklung“** und konkurriert nicht mehr mit der Startseite.
- Nicht umgesetzt (braucht eine fachliche Entscheidung): Bereiche zusammenlegen oder verschieben, z. B. Notizen ins Mitglied, die zehn Finanz-Reiter gruppieren, Messwerte nur für Admins.

## Umgesetzt (Schritt 4: Finanzen)

- **Reiter nach Ablauf gruppiert**, mit kleinen Gruppenüberschriften: *Laufendes Jahr* (Einzugsstand, Sollstellungen, Klärliste, SEPA-Lauf, Rechnungen) · *Stammdaten* (Konten, Beitragsverhältnisse) · *Jahr & Tarife* (Jahresübersicht, Tarifwechsel, Beitragsänderung). Jede Gruppe bricht nur als Ganzes um.
- **Einzugsstand:** links „Stand“ (Sollstellungen, Soll, eingegangen, Fortschrittsbalken in %), rechts „Zu klären“ als Aufgabenliste (Rücklastschriften, ohne gültiges Mandat, Klärliste-Fehler, gemahnt, offen), die zur Tabelle, zu den Konten oder zur Klärliste springt. Statt acht gleich großer Kacheln.
- Warn-/OK-Farben der Finanzen über die gemeinsamen Variablen.
