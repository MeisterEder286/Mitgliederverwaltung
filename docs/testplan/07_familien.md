# Block 07 – Familien

**Rolle:** MV · **Code:** `src/client/ansicht_familien.html`, `src/api/Familie.js`, `src/modul/Familie.js`, `src/lib/familie.js`
**Vorbedingung:** Beitragsarten Familien-/Ehegattenbeitrag mit Regeln (Block 13, Stammdaten).

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T07-01 | Reiter „Übersicht“ | alle Familien mit Personen, Rolle, Alter, Betrag, Konto | ✓ lokal | Karten je Gemeinschaft: Personen, Rolle, Alter, Betrag (je Gemeinschaft), Konto-Link; aufgelöste Gemeinschaften grau „aufgelöst/inaktiv“. |
| T07-02 | „Regeln einstellen“ | führt zu Verwaltung → Stammdaten → Beitragsarten | ✓ lokal | → Verwaltung → Stammdaten → Beitragsart. |
| T07-03 | Reiter „Fallen heraus“, Jahr (Stichtag) wählen | Personen über Altersgrenze bzw. Ausbildungsende, mit Grund und prognostiziertem Datum | ✓ lokal | Stichtag 2027: Kinder 18 J. mit Grund „Altersgrenze erreicht (Alter 18 > 17)“, Datum = Stichtag im Satz darüber; prognostiziertes Ende im Reiter Prognose. |
| T07-04 | „Schule/Studium/Ausbildung erfassen“ → „Ausbildung speichern“ (Nachweis vom, voraussichtl. bis) | Person bleibt im Familienbeitrag bis dahin, verschwindet aus „Fallen heraus“ | ✓ lokal | Ende 30.09.2028 + Nachweis → verschwindet aus „Fallen heraus“, Stand „verlängert bis“. **Plan korrigiert:** bei Gemeinschaftsmitgliedern steht das Formular direkt im Mitglied-Reiter „Beitrag & Zahlungen“; der Knopf „… erfassen“ nur bei Personen ohne Gemeinschaft. |
| T07-05 | „Nachweise anfordern (Anschreiben)“ | Schreiben mit Vorlage Ausbildungsnachweis vorbelegt | ✓ lokal | Schreiben mit Vorlage „Ausbildungsnachweis anfordern“, nur Person mit fälligem Nachweis ausgewählt. |
| T07-06 | Auswählen → „Auf Einzelbeitrag umstellen“ (Beitragsart je Person) | umgestellt, aus Gemeinschaft entfernt | ✓ lokal | Beitragsart je Person wählbar, Gemeinschaft geleert, Konto bleibt, protokolliert. |
| T07-07 | Danach „Anschreiben erstellen“ | Vorlage „Umstellung Einzelbeitrag“; Rückfrage Zahler im Postausgang | ✗ lokal | F-0703: Anschreiben geht an die NICHT umgestellten Personen (bzw. Knopf verschwindet, wenn alle umgestellt); Brief nennt „ab 2026“ statt Stichtag 2027. Rückfrage Zahler im Postausgang ✓. → **behoben 445cb56** |
| T07-08 | „Abbrechen“ der Umstellung | nichts geändert | ✓ lokal | Abbrechen → Tabelle Mitglied unverändert. |
| T07-09 | Reiter „Ausbildung/Studium“ | Liste mit Nachweis und Ende | ✓ lokal |  |
| T07-10 | Reiter „Prognose“ | nächste Jahre plausibel | ✓ lokal | 2027–2031 mit Personen und Einzelbeitrag je Jahr; Balken = Tabelle. |
| T07-11 | Reiter „Abweichungen“ | zu viele Erw./Kinder, Kind über Altersgrenze, Ausbildung ohne Ende, Festbetrag ≠ Regel, Gemeinschaft mit 1 Person, Beitragsart passt nicht zum Alter | ~ lokal | Alle Arten erscheinen (auch „Mehr Erwachsene“, sobald eine Regel zugeordnet ist). Mobil 383 px → F-0711. → **behoben 445cb56** |
| T07-12 | „Regeln zuordnen …“ | Vorschlag je Gemeinschaft ohne Regel; Vorschau künftiger Abweichungen | ✓ lokal | Vorschlag nach Bezeichnung, „Danach gemeldet: 3 Erwachsene …“. |
| T07-13 | Haken/Tarif ändern → „Ausgewählte zuordnen“ | Regel gesetzt, Festbetrag unverändert | ✓ lokal | Ehepaar auf Familienbeitrag umgestellt: Regel gesetzt, Festbetrag 150 unverändert. |
| T07-14 | „← Zurück zu den Abweichungen“ | zurück | ✓ lokal |  |
| T07-15 | Dieselben Punkte in Verwaltung → Datenqualität („Beitragsregel: …“) | übereinstimmend | ✓ lokal | Dieselben 6 Meldungen in Datenqualität („Beitragsregel: …“). |
| T07-16 | CSV/Drucken je Reiter | korrekt | ✓ lokal | CSV (BOM, ;) und Druck in allen Reitern mit Daten, Protokoll „exportiert“. Klein: Spalte „Ergebnis“ zeigt interne Schlüssel (nachweis_anfordern) → F-0713. |

## Ergebnis

| Datum | Tester | Rolle(n) | Gerät/Browser | ✓ | ✗ | ~ | – | Fehler-IDs |
|---|---|---|---|---|---|---|---|---|
| 29.11.2026 | Claude (lokal, Harness) | MV, KA, AL | Chromium 1280/360 px | 14 | 1 | 1 | 0 | F-0703, F-0711, F-0713 |

Bei ✗ den Befund in `FEHLERLISTE.md` eintragen (lokaler Lauf 29.11.2026: `ergebnisse/FEHLER_07_08_09.md`). Allgemeine Prüfpunkte: siehe `00_UEBERSICHT.md`.
