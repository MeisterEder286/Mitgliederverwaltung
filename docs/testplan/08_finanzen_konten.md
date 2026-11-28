# Block 08 – Finanzen: Einzugsstand, Konten, Gemeinschaften, Jahresübersicht, Klärliste, Tarifwechsel

**Rollen:** KA, MV · **Code:** `src/client/ansicht_finanzen.html`, `src/api/Finanzen.js`, `src/modul/Finanzen.js`, `src/lib/beitrag.js`, `src/lib/iban.js`
Reiter: Einzugsstand · Konten · Gemeinschaften · Sollstellungen · SEPA-Lauf · Rechnungen · Jahresübersicht · Klärliste · Tarifwechsel · Beitragsänderung (die Läufe: Block 09)

## Einzugsstand

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T08-01 | Reiter „Einzugsstand“, Beitragsjahr wählen | Soll, eingezogen, offen, Rücklastschriften | | |
| T08-02 | Kachel „ohne gültiges Mandat“ | springt zu Konten mit Filter Mandat-Problem | | |
| T08-03 | Kachel „Klärliste: Fehler“ | springt zur Klärliste | | |
| T08-04 | „Mahnliste CSV“, Drucken | korrekt | | |

## Konten

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T08-10 | Kontenliste, Suche, Filter | IBAN **maskiert** | | |
| T08-11 | „aufdecken“ | volle IBAN, Eintrag im Protokoll | | |
| T08-12 | „Konto anlegen“ (Inhaber, IBAN, BIC, Mandatsdatum) | „Mandatsreferenz-Vorschlag“ übernehmbar, gespeichert | | |
| T08-13 | Ungültige IBAN, ausländische IBAN (Land ISO) | Prüfung korrekt | | |
| T08-14 | „Bearbeiten“: neue IBAN, gleicher Inhaber | Mandat bleibt; nächster SEPA-Lauf zeigt „Änderung“ | | |
| T08-15 | Neuer Kontoinhaber | Hinweis neues Mandat nötig | | |
| T08-16 | Abweichende Rechnungsanschrift | gespeichert, auf Rechnung verwendet | | |
| T08-17 | Zahler „herausnehmen“ / „umhängen“ (mit „Ganze Beitragsgemeinschaft mit umhängen“) | korrekt | | |
| T08-18 | „Stilllegen“ eines ungenutzten Kontos | stillgelegt, nicht mehr im SEPA | | |
| T08-19 | Notizen zum Konto | anlegen/sehen | | |
| T08-20 | „Kontenliste CSV“ | maskiert bzw. nach Rechten | | |
| T08-21 | Beitragsberechnung je Konto | Summe = Einzelbeiträge bzw. Pauschale | | |
| T08-22 | **KA**: Konto bearbeiten | nicht möglich (laut Rechtematrix kein `konto_bearbeiten`) | | |

## Gemeinschaften, Jahresübersicht, Klärliste, Tarifwechsel

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T08-30 | „Gemeinschaft anlegen“ (Familie/Ehepaar, Regel, Festbetrag) | angelegt | | |
| T08-31 | Regel einer Gemeinschaft ändern | Betrag folgt Regel bzw. Festbetrag | | |
| T08-32 | Jahresübersicht | alle Beitragsjahre Soll/Ist/offen | | |
| T08-33 | Bezahlhistorie einer Person (Mitglied → Beitrag & Zahlungen) passt zur Jahresübersicht | ja | | |
| T08-34 | Klärliste | Mitglieder ohne Konto, ungültige Mandate, Waisen; Klick öffnet Fall | | |
| T08-35 | Klärfall beheben → Liste aktualisiert | verschwindet | | |
| T08-36 | Tarifwechsel: Stichtagsjahr wählen | Personen mit Altersübergang (z. B. Kinder→Erwachsene) | | |
| T08-37 | „Ausgewählte übernehmen“ | Beitragsart gewechselt, gültig ab Stichtag | | |
| T08-38 | Aus Auswertungen „Tarifwechsel in Finanzen öffnen“ | landet hier | | |
| T08-39 | „Buchhaltungs-Export (CSV)“ | Inhalt plausibel, protokolliert | | |

## Ergebnis

| Datum | Tester | Rolle(n) | Gerät/Browser | ✓ | ✗ | ~ | – | Fehler-IDs |
|---|---|---|---|---|---|---|---|---|
| | | | | | | | | |

Bei ✗ den Befund in `FEHLERLISTE.md` eintragen. Allgemeine Prüfpunkte: siehe `00_UEBERSICHT.md`.
