# Mitgliederverwaltung TSV Ergoldsbach e. V.

Google-Apps-Script-WebApp mit Google Sheets als Datenspeicher. Keine weitere Infrastruktur, keine externen Dienste,
keine externen Schriften oder Bibliotheken. Mobil bedienbar, Rollen- und Feldrechte serverseitig erzwungen.

## Was das System kann

| Bereich | Funktionen |
|---|---|
| **Dashboard** | Vereinsüberblick für Vorstand, Mitgliederverwaltung, Kasse: Kennzahlen, Mitgliederverlauf je Monat mit Vorjahreslinie, Ein-/Austritte, Einnahmen je Monat und Soll/Ist je Beitragsjahr, Ehrungs-Vorschau der nächsten 6 Jahre, Altersstruktur, Abteilungen, Austrittsgründe |
| **Start** | Kennzahlen je Rolle, Schnellsuche, „Zu erledigen“, Geburtstage der Woche |
| **Mitglieder** | Liste mit Suche/Filter/Sortierung (lokal im Browser), Detail mit Reitern, Bearbeiten mit Versionsprüfung, Neuaufnahme einzeln oder als Familie in einem Schritt (mit Zahler: neues Konto per IBAN mit Erkennung vorhandener Konten oder Konto einer anderen Person, Familienbeitrag, gesetzliche Vertretung nur unter 18), Dublettenprüfung und automatischer Nummer, Austritt mit Konto-Guard (Waisen), Wiedereintritt, Sterbefall, Listen (Kontakt, Jahrgang, Geburtstage, Passive) als CSV/Druck |
| **Abteilungsleitung** | „Meine Abteilung“, Zuordnen per Exaktsuche (zwei Merkmale, Einmal-Token), Funktionen der eigenen Abteilung, FZ-Ampel und Einsicht erfassen |
| **Funktionen** | Ämterhistorie mit von/bis, nie gelöscht; Nachweispflicht aus der Funktionsart |
| **Familien** | Einstellbare Beitragsregeln (Familienbeitrag, Ehegattenbeitrag: Betrag, Anzahl Erwachsene/Kinder, Altersgrenzen, Verlängerung bei Ausbildung) mit Bericht der Abweichungen, Familienübersicht, wer aus dem Familienbeitrag herausfällt (Altersgrenze, Ende von Schule/Studium/Ausbildung mit prognostiziertem Datum), Verlängerung mit Nachweis, Umstellung auf Einzelbeitrag als Sammelaktion, Prognose der nächsten Jahre |
| **Finanzen** | Beitragskonten (IBAN maskiert, Aufdecken protokolliert), Gemeinschaften (Familie/Ehepaar), Beitragsberechnung je Konto, Sollstellungslauf, Rücklastschriften/Mahnstufen, SEPA pain.008.001.08 (XSD-geprüft, FRST/RCUR, Mandatsverfall, optional Vier-Augen), Klärliste, Tarifwechsel, Buchhaltungs-Export; Nachlauf für Nachzügler („Laufender Einzug“), Halbjahresbeitrag (Option), Rechnungen für Überweiser, Jahresübersicht aller Beitragsjahre; **Beitragsänderung** zum 01.01. mit Vorschau je Konto und Vorabinformation; Mandatsänderung bei Kontowechsel in der SEPA-Datei (AmdmntInd); **Bezahlhistorie** je Person und Konto über alle Jahre |
| **Schreiben** | Links zu unterschriebenem Mitgliedsantrag und SEPA-Mandat (Drive), Vorlagen mit Platzhaltern (Aufnahme-/Austrittsbestätigung, Rechnung, Mahnung, SEPA-Vorabinformation, Umstellung Einzelbeitrag, Ausbildungsnachweis …), Einzel- und Serienbriefe mit Druck nach DIN 5008, **alle Schreiben je Person** mit Nachdruck, Word-Seriendruck-Export |
| **Auswertungen** | Altersgruppen (frei einstellbar), Mitgliederentwicklung, Gesamtzahlen, Abteilungs-Kreuztabelle, Beitragsstruktur, Altersübergänge 18/19/65, Mitgliedsdauer, Wohnorte, Funktionsträger/Schiedsrichter, Mitgliederlisten kurz/lang; Formularhilfen und XML-Import aus dem Access-Formular (`docs/VBA_ABGLEICH.md`) |
| **Nachweise** | Führungszeugnis nach § 72a (nur Datum/Vermerk), Lizenzen, Wiedervorlage, Löschfrist ab Ende der letzten pflichtigen Funktion |
| **Ehrungen** | Jahresliste (ab letztem Eintritt, umschaltbar), Nachholung, keine Doppelehrung, JHV-Liste, Urkunden-Export |
| **Berichte** | BLSV-Bestandserhebung und -Nachmeldung + CSV, Jahresstatistik einfrieren, Jahresvergleich, Geburtstage/Jubiläen (nur mit Einwilligung), Abteilungsübersicht, Ein-/Austritte |
| **Datenschutz** | Einwilligungen mit Verlauf, Betroffenenanfragen mit Frist, Auskunft Art. 15, Löschkonzept in 3 Stufen (sperren, anonymisieren, löschen), Protokoll mit Rollenfilter und Bereinigung |
| **Verwaltung** | Benutzer und Rollen, Einstellungen, Stammdaten, Datenqualität (24 Prüfregeln), System/Cache, Messwerte |
| **Betrieb** | nächtliche Wartung (Status, Fristen, Löschdaten, Protokoll-Bereinigung), Messung je Aufruf, Backup als eigenes Projekt, Migration aus Access (`Daten16`) mit Prüfbericht |

## Dokumentation

| Wofür | Wo |
|---|---|
| Kurzanleitung für Benutzer | `docs/BEDIENUNG.md` |
| Manueller Oberflächen-Testplan (Blöcke je Chat, Fehlerliste) | `docs/testplan/00_UEBERSICHT.md` |
| Einrichtung, Deployment, Trigger, Updates | `docs/BETRIEB.md` |
| Migration aus Access | `docs/MIGRATION.md` |
| Abgleich mit dem Access-VBA | `docs/VBA_ABGLEICH.md` |
| Backup | `backup/LIESMICH.md` |
| Testumgebung mit erfundenem Verein füllen (`npm run testdaten`, Verwaltung → System) | `docs/BETRIEB.md` Abschnitt 3 |
| Online-Aufnahmeanträge (Eingang von der Homepage) | `docs/EINGANG.md`, `eingang/LIESMICH.md`, `wordpress/LIESMICH.md` |
| Code-Aufbau, Schnittstellen, Konventionen | `docs/ENTWICKLUNG.md` |
| Architektur, Diagramm & Verbesserungsprotokoll | `docs/ARCHITEKTUR.md` |
| Konzept, Entscheidungen | `docs/PHASE0_Konzept.md`, `docs/ENTSCHEIDUNGEN.md` |
| Datenmodell (maßgeblich) | `docs/daten/*.csv` (Ausgangspunkt `docs/Mitgliederverwaltung_TSV_Ergoldsbach.xlsx`) |
| Sicherheit | `docs/Sicherheitsregeln.md`, `docs/SICHERHEITSPRUEFUNG.md`, `docs/GOLIVE.md` |
| Register (C6), Verarbeitungsverzeichnis (D2) | `docs/REGISTER.md`, `docs/VERARBEITUNGSVERZEICHNIS.md` |
| Code-Prüfung 10/2026 (Ist/Soll, Befunde, Datenmodell-Vorschlag, offene Entscheidungen) | `docs/PRUEFUNG_2026-10.md` |

## Entwicklung

```
npm run check     # Syntax, gemeinsamer Namensraum, Kopfkommentare, Scopes, externe Ressourcen
npm test          # Server- und Fachlogik-Tests (Node ≥ 20, keine Abhängigkeiten)
npm run test:ui   # Oberflächentests in Chromium gegen den echten Servercode (Playwright)
                  # einmalig vorher: npm install; npx playwright install chromium
npm run vorschau  # Oberfläche lokal ansehen (--gross: 1.200 synthetische Mitglieder)
npm run testdaten # synthetischen Verein als TSV je Tab für die Test-Tabelle in Google (docs/BETRIEB.md, 3)
npm run push      # check + test + test:ui + clasp push
npm run schema    # Datenmodell-CSV → src/lib/schema.js
npm run push:eingang  # Eingangs-Skript (eigenes Projekt, eingang/.clasp.json)
```

Im Repo liegen ausschließlich erfundene Testdaten. Echtdaten nie einchecken (`migration/` ist ausgeschlossen).
