# Architektur – Mitgliederverwaltung TSV Ergoldsbach e. V.

Dieses Dokument hält die Gesamtarchitektur, die Schichten- und Sicherheitsgrenzen sowie das **fortlaufende Protokoll der Architektur-Verbesserungen** fest. Neue Prüfungen sollen zuerst hier nachsehen, welche Maßnahmen bereits umgesetzt oder bewusst offen sind, statt Befunde mehrfach zu erfassen.

---

## 1. Architekturdiagramm

```mermaid
flowchart TB
    subgraph External["Externe Systeme"]
        WP["WordPress Homepage<br/>(inc/eingang-sender.php)"]
        Browser["Browser (Mobile / Desktop)<br/>SPA: kern.html + ansicht_*.html<br/>Lokaler State (App.daten)"]
        Email["E-Mail-Empfänger<br/>(Mitglieder / Zahler)"]
    end

    subgraph GAS_Eingang["GAS-Projekt 2: Eingang (öffentlich, isoliert)"]
        EinScript["eingang/Eingang.js<br/>doPost · Schlüssel · Rate-Limit<br/>Scopes: spreadsheets, drive.file"]
    end

    subgraph GAS_Main["GAS-Projekt 1: Haupt-WebApp (Domain-geschützt, 4 minimale Scopes)"]
        Einstieg["Einstieg.js<br/>doGet · setup · Zeit-Trigger"]
        Gateway["Api.js + Zugriff.js<br/>Rollen-/Rechteprüfung · ApiEingabe · Fehler · Messung"]

        subgraph API["API-Schicht (src/api/*.js – dünne Endpunkte)"]
            ApiEnd["apiMitglied* · apiFinanzen* · apiFamilie*<br/>apiKorrespondenz* · apiMail* · apiDatenschutz*<br/>apiBerichte* · apiVerwaltung* · ..."]
        end

        subgraph Modul["Modul-Schicht (src/modul/*.js – Orchestrierung & Transaktionen)"]
            ModLogik["Mitglieder · Finanzen · Familie · Beitritt<br/>Korrespondenz · Mail · Datenschutz · Ehrungen<br/>Berichte · Auswertung · Nachweise · Notizen<br/>Dashboard · Verwaltung · Wartung · Bereichsdaten"]
        end

        subgraph Lib["Reine Fachlogik (src/lib/*.js – ohne GAS-Dienste, Node-testbar)"]
            LibKern["schema (aus CSV) · rechte · werte · snapshot<br/>mitgliedschaft · beitrag · sollstellung · sepa · iban<br/>familie · ehrung · blsv · fristen · loeschung · mail · vorlagen"]
        end

        subgraph Infra["Querschnitt & Datenzugriff"]
            DB["Datenzugriff.js (DB)<br/>Sheets v4 batchGet · LockService · Versionierung · DB.heute()"]
            Snap["Snapshot.js + Cache.js<br/>Mehrteiliger Gzip-Cache · Write-Through"]
            Proto["Protokoll.js + Messung.js + Konfig.js<br/>Audit-Queue (Script Properties) · Telemetrie"]
        end
    end

    subgraph GAS_Backup["GAS-Projekt 3: Backup (kein WebApp, nur Trigger)"]
        BakScript["backup/Backup.js<br/>Tägliche/wöchentliche Kopie · Aufbewahrung<br/>Scopes: drive, spreadsheets.readonly, send_mail"]
    end

    subgraph Google["Google Workspace Datenhaltung"]
        SheetDB[("Google Sheet: Datenbank<br/>(DB_ID)<br/>Stammdaten · Mitglieder · Finanzen<br/>_Konfig · _Protokoll · _Messung")]
        SheetEin[("Google Sheet: Eingang<br/>(EINGANG_ID)")]
        DriveEin[("Google Drive:<br/>Beitritte Eingang (PDF/JSON)")]
        DriveBak[("Google Drive:<br/>Backup-Ordner (eingeschränkt)")]
        CacheSvc[("CacheService<br/>(Snapshot, Benutzer, Konfig, Messung)")]
        PropSvc[("PropertiesService<br/>(DB_ID, Protokoll-Queue, Wartung)")]
        MailSvc["MailApp / Gmail"]
    end

    %% Verbindungen
    WP -- "HTTPS POST (JSON + PDF Base64)" --> EinScript
    EinScript --> SheetEin
    EinScript --> DriveEin

    Browser -- "doGet (Initial HTML + Kern-Snapshot)" --> Einstieg
    Browser -- "google.script.run (api*)" --> Gateway
    Einstieg --> Gateway
    Gateway --> API
    API --> Modul
    Modul --> Lib
    Modul --> DB
    Modul --> Snap
    Modul --> Proto

    DB -- "Sheets API / SpreadsheetApp" --> SheetDB
    ModLogik -- "Beitritt liest offene Anträge" --> SheetEin
    Snap --> CacheSvc
    Proto --> PropSvc
    Proto -- "apiNachlauf / 5-Min-Trigger" --> SheetDB
    ModLogik -- "Mail.senden" --> MailSvc
    MailSvc --> Email

    BakScript -- "readonly" --> SheetDB
    BakScript -- "makeCopy / Aufräumen" --> DriveBak
```

---

## 2. Schichten & verbindliche Architekturregeln

| Schicht | Verzeichnis / Dateien | Verantwortung | Regel |
|---|---|---|---|
| **Einstieg & Gateway** | `src/Einstieg.js`, `src/Api.js`, `src/Zugriff.js` | `doGet`, Trigger, `Api.ausfuehren`, `ApiEingabe`, Authentifizierung & Rechteprüfung | Jeder Browser-Aufruf läuft zwingend über `Api.ausfuehren`. |
| **API-Schicht** | `src/api/*.js` | Dünne `api*`-Wrapper, Eingabesäuberung über `ApiEingabe` | Keine Fachlogik, keine direkten Abhängigkeiten zwischen `src/api/*.js`-Dateien. |
| **Modul-Schicht** | `src/modul/*.js` | Orchestrierung, `DB.mitSperre`, `Snapshot.schreibe`, `Protokoll.schreibe` | Nutzt `DB.heute()`, `Protokoll.exportVermerken()`, `Bereichsdaten`. Keine kopierten Mikro-Helfer. |
| **Reine Fachlogik** | `src/lib/*.js` | Berechnungen, Validierung, Rechte-Matrix, Schema, Snapshot-Schnitt | Keine GAS-Dienste (`SpreadsheetApp`, `CacheService`, …), 100 % in Node testbar. |
| **Querschnitt** | `src/Datenzugriff.js`, `src/Cache.js`, `src/Snapshot.js`, `src/Protokoll.js`, `src/Messung.js`, `src/Konfig.js` | Persistenz, Caching, Audit-Log, Telemetrie, Konfiguration | Alle Sheet-/Cache-Zugriffe über Messwerk instrumentiert. |
| **Client (SPA)** | `src/client/*.html` | Lokale Suche/Filterung auf `App.daten`, Rendering via `textContent` | Keine externen Ressourcen; Ansichten werden in `doGet` rollenabhängig eingebunden. |
| **Isolierte GAS-Projekte** | `backup/`, `eingang/` | Drive-Backup bzw. öffentlicher Online-Antragsempfang | Eigene Manifeste/Scopes; `eingang/` darf `DB_ID` nie kennen (`npm run check` erzwingt das). |

---

## 3. Architektur-Verbesserungsprotokoll

Status-Legende: ✅ umgesetzt · 🟡 geplant / offen (mit Begründung)

| ID | Thema | Maßnahme / Ort | Stand | Datum |
|---|---|---|---|---|
| A-01 | Messwerk im mehrteiligen Cache | `miss(...)`-Instrumentierung in `Cache.speichereMehrteilig` und `Cache.ladeMehrteilig` (`src/Cache.js`) | ✅ umgesetzt | 2026-12-07 |
| A-02 | Doppelte IBAN-Logik | `SnapshotKern` (`src/lib/snapshot.js`) delegiert an `Iban.pruefe` / `Iban.maskiere` (`src/lib/iban.js`); einheitliche Maskierung `DE89 •••• •••• 3000` (`test/snapshot.test.js` angepasst) | ✅ umgesetzt | 2026-12-07 |
| A-03 | Kopierte `heute()`-Helfer (15 Stellen) | Zentrales `DB.heute()` in `src/Datenzugriff.js`, alle Aufrufer in `src/Einstieg.js`, `src/Snapshot.js` & `src/modul/*.js` umgestellt | ✅ umgesetzt | 2026-12-07 |
| A-04 | Protokoll-Härtung & Export-Vereinheitlichung | `unescape` durch standardkonforme UTF-8-Bytezählung ersetzt, Script-Properties-Queue-Cap (`MAX_WARTE_KEYS = 40`), zentrales `Protokoll.exportVermerken()` (ersetzt 5× Duplikate in `Auswertung`, `Familie`, `Finanzen`, `Mitglieder`, `Notizen` inkl. unnötigem Lock in `Finanzen.js`) | ✅ umgesetzt | 2026-12-07 |
| A-05 | Cross-API-Kopplung (`Mail.js` → `Korrespondenz.js`) | Zentrale `ApiEingabe`-Helfer in `src/Api.js`; `src/api/Mail.js` und `src/api/Korrespondenz.js` nutzen `ApiEingabe` ohne Querabhängigkeit | ✅ umgesetzt | 2026-12-07 |
| A-06 | Initial-Payload `index.html` | Rollenbasiertes Einbinden der `ansicht_*.html`-Dateien in `doGet()` (`src/Einstieg.js`, `src/client/index.html`, `tools/seite.js`); spart z. B. für Abteilungsleitung ~313 KB (−43 %) je Seitenaufruf | ✅ umgesetzt | 2026-12-07 |
| A-07 | Große Monolithen aufteilen | `src/modul/Mitglieder.js` → `MitgliederAbteilung.js` (Zugehörigkeiten, Exaktsuche, Funktionen); `src/modul/Finanzen.js` → `FinanzenLaeufe.js` (Sollstellung, SEPA, Klärliste, Tarifwechsel, Beitragsänderung, Rechnungen, Jahresübersicht); `src/client/ansicht_mitglieder.html` → `ansicht_mitglied_neu.html` (nur geladen mit `mitglied_anlegen`) | ✅ umgesetzt | 2026-12-07 |
| A-08 | Mehrfachrollen-Rechtemodell (`H3`) | Rollenbezogene Auswertung (`Rechte.zeilenSichtFuerSicht` / `zeilenSichtFuerAktion`) in `src/lib/rechte.js`, `src/lib/snapshot.js`, `src/modul/Bereichsdaten.js`, `src/modul/Nachweise.js`, `src/modul/Mitglieder.js`; Test in `test/rechte.test.js` | ✅ umgesetzt | 2026-12-07 |
| A-09 | Klartext-IBAN im `_Protokoll` (`H5`) | Automatische Maskierung von `iban`, `iban_vorher`, `bic` in `src/Protokoll.js` + Bereinigung von `Beitragskonto`-Protokollzeilen bei Anonymisierung (`src/lib/loeschung.js`) und `kontoLeeren` (`src/modul/Datenschutz.js`); Test in `test/api.test.js` | ✅ umgesetzt | 2026-12-07 |
| A-10 | Langzeit-Archivierung & Kapazitätsschutz | Persistenter `protokoll_id`-Zähler (`_Konfig.protokoll_id_naechste`) in `src/Protokoll.js`; Kapazitäts- & Wachstums-Anzeige in `Verwaltung → System` (`src/modul/Verwaltung.js`, `src/client/ansicht_verwaltung.html`); reine Auswahl- & Quittungslogik (`src/lib/archiv.js`, `test/archiv.test.js`); Zwei-Schritt-Archivierung (`backup/Archiv.js` readonly → `Datenschutz.archivVorschau` / `archivBereinigen` mit Quittungsabgleich) | ✅ umgesetzt | 2026-12-07 |
