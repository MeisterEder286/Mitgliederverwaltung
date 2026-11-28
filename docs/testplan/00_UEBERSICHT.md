# Testplan Oberfläche – Übersicht

Manueller Abnahmetest der WebApp in der **Testumgebung** (eigenes Test-Sheet „… TEST“, `TESTUMGEBUNG = ja`,
synthetischer Verein aus `npm run testdaten`, siehe `docs/BETRIEB.md` Abschnitt 3). **Nie mit Echtdaten testen.**

Der Plan ist in **Blöcke** geteilt. Jeder Block ist eine eigene Datei und passt in **einen eigenen Chat**, damit der
Kontext klein bleibt. Ein Block braucht nur seine eigene Datei (und ggf. die dort genannten Quellcode-Dateien).

## Blöcke

| Nr. | Datei | Inhalt | Rolle(n) | Dauer ca. |
|---|---|---|---|---|
| 01 | `01_zugang_navigation.md` | Anmeldung, kein Zugang, Navigation, Grundbedienung, Handy | alle | 45 min |
| 02 | `02_start_dashboard.md` | Startseite, Schnellsuche, Kacheln, Dashboard | MV, Kassier, AL | 30 min |
| 03 | `03_mitglieder_liste_detail.md` | Liste, Suche/Filter, Detail-Reiter, Listen, E-Mail-Verteiler | MV | 45 min |
| 04 | `04_mitglieder_aufnahme_aenderung.md` | Neuaufnahme einzeln/Familie, Zahler, Bearbeiten, Austritt, Wiedereintritt, Sterbefall | MV | 60 min |
| 05 | `05_beitritte_import.md` | XML-Import, Online-Anträge von der Homepage | MV | 30 min |
| 06 | `06_abteilung_funktionen_nachweise.md` | Meine Abteilung, Zuordnen, Funktionen, Nachweise (FZ, Lizenzen) | AL, JL, MV | 45 min |
| 07 | `07_familien.md` | Familien: Übersicht, Fallen heraus, Ausbildung, Prognose, Abweichungen | MV | 40 min |
| 08 | `08_finanzen_konten.md` | Einzugsstand, Konten, Gemeinschaften, Jahresübersicht, Klärliste, Tarifwechsel | Kassier, MV | 45 min |
| 09 | `09_finanzen_laeufe.md` | Beitragsänderung, Sollstellungen, SEPA-Lauf, Rücklastschriften, Rechnungen, Mahnungen | Kassier, MV | 60 min |
| 10 | `10_schreiben_mail_notizen.md` | Postausgang, Schreiben, E-Mail-Versand, Vorlagen, Serienbrief, Notizen | MV, Kassier | 60 min |
| 11 | `11_ehrungen_berichte_auswertungen.md` | Ehrungen, Berichte (BLSV …), Auswertungen | MV, Vorstand | 45 min |
| 12 | `12_datenschutz.md` | Einwilligungen, Anfragen, Löschliste, Protokoll | MV | 40 min |
| 13 | `13_verwaltung.md` | Benutzer, Einstellungen, Stammdaten, Datenqualität, System, Messwerte, Testdaten | MV | 45 min |
| 14 | `14_rollen_sicherheit_quercheck.md` | Rollenmatrix gegenprüfen, Negativtests, Druck/CSV, Mehrbenutzer | alle | 45 min |

**Empfohlene Reihenfolge:** 13 (Testdaten einspielen, Benutzer anlegen) → 01 → 02 … 12 → 14.
Block 09 verändert Finanzdaten stark (Sollstellungen, SEPA) – danach ggf. Testdaten neu einspielen.

## Vorbereitung (einmalig)

1. Testumgebung wie in `docs/BETRIEB.md` Abschnitt 3 einrichten, Testdaten einspielen (Block 13, T13-40).
2. Testkonten (Google-Konten der Vereinsdomain) – im Tab `Benutzer` bzw. Verwaltung → Benutzer anlegen:

   | Kürzel | Rolle | Hinweis |
   |---|---|---|
   | **VS** | Vorstand | sieht alles |
   | **MV** | Mitgliederverwalter | Administrator |
   | **KA** | Kassier | keine hochsensiblen Daten, kein Bearbeiten von Mitgliedern |
   | **AL** | Abteilungsleiter mit `abteilung_id` (z. B. Fußball) | nur eigene Abteilung |
   | **JL** | Jugendleiter | nur Jugend + Funktionsträger mit Nachweispflicht |
   | **XX** | Konto **ohne** Eintrag in Benutzer | Negativtest |
   | **MR** | ein Konto mit zwei Rollen (z. B. Kassier + Abteilungsleiter) | Vereinigung der Rechte |

   Tipp: Rollen in getrennten Browser-Profilen oder Inkognito-Fenstern öffnen. Nach Rollenänderungen bis zu
   5 Minuten Cache – oder Verwaltung → System → Cache leeren.
3. `mail_aktiv = ja` **nur** zusammen mit `mail_test_an = <eigene Adresse>` (Block 10).
4. Geräte: Desktop (Chrome/Firefox), Handy (schmaler als 600 px), optional Tablet.

## So benutzt du einen Block in einem neuen Chat

Neuen Chat öffnen und diesen Text einfügen (Nummer anpassen):

```
Ich teste die Oberfläche der Mitgliederverwaltung manuell nach docs/testplan/NN_xxx.md.
Lies bitte nur diese Datei (und Quellcode nur, wenn ich einen Fehler melde).
Ich melde dir je Testfall die ID und ✓ oder ✗ mit Beschreibung.
Bei ✗: Ursache im Code suchen (src/client/…, src/api/…, src/modul/…, src/lib/…), Fix vorschlagen,
erst nach meiner Zustimmung ändern, Test ergänzen (test/ bzw. test/ui/), npm test und npm run test:ui ausführen.
Am Ende trägst du die Ergebnisse in die Ergebnis-Tabelle der Datei ein und schreibst offene Fehler nach
docs/testplan/FEHLERLISTE.md.
```

## Bewertung je Testfall

- **✓** wie erwartet · **✗** Fehler (in `FEHLERLISTE.md` eintragen) · **~** geht, aber unschön/unklar (Verbesserung) ·
  **–** nicht getestet (Grund angeben)
- Schwere bei ✗: **A** Datenverlust/falsche Daten/Rechteverletzung · **B** Funktion geht nicht · **C** Kosmetik/Text

## Prüfpunkte, die in jedem Block mitlaufen

Nicht einzeln aufgeführt, aber bei jeder Ansicht im Blick behalten:

- Lädt ohne Fehlermeldung; Ladeanzeige verschwindet; keine „undefined“/„NaN“/„[object Object]“ in Texten.
- „i“-Erklärungen vorhanden und verständlich; graue Erklärzeile unter Reiterleisten.
- Datumsformat `TT.MM.JJJJ`, Beträge `1.234,56 €`, Umlaute korrekt.
- Leere Listen zeigen einen Hinweis statt einer leeren Tabelle.
- Pflichtfelder werden geprüft, Fehlermeldung steht beim Feld.
- Speichern → Erfolgsmeldung → Liste/Detail zeigt neuen Stand (ggf. nach „Daten neu laden“).
- Bei unerwarteten Fehlern erscheint eine **Fehler-Nr.** – notieren und im Tab `_Protokoll` (Aktion „fehler“) nachsehen.
- Handy (< 600 px): Tabellen als Karten, nichts abgeschnitten, kein waagrechtes Scrollen der Seite.
- Druckansicht (Strg+P) und CSV-Export, wo angeboten: Inhalt vollständig, CSV öffnet in Excel mit Umlauten.
- Exporte und sensible Aktionen erscheinen im Protokoll (Datenschutz → Protokoll).
