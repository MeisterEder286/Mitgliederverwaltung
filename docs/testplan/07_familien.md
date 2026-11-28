# Block 07 – Familien

**Rolle:** MV · **Code:** `src/client/ansicht_familien.html`, `src/api/Familie.js`, `src/modul/Familie.js`, `src/lib/familie.js`
**Vorbedingung:** Beitragsarten Familien-/Ehegattenbeitrag mit Regeln (Block 13, Stammdaten).

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T07-01 | Reiter „Übersicht“ | alle Familien mit Personen, Rolle, Alter, Betrag, Konto | | |
| T07-02 | „Regeln einstellen“ | führt zu Verwaltung → Stammdaten → Beitragsarten | | |
| T07-03 | Reiter „Fallen heraus“, Jahr (Stichtag) wählen | Personen über Altersgrenze bzw. Ausbildungsende, mit Grund und prognostiziertem Datum | | |
| T07-04 | „Schule/Studium/Ausbildung erfassen“ → „Ausbildung speichern“ (Nachweis vom, voraussichtl. bis) | Person bleibt im Familienbeitrag bis dahin, verschwindet aus „Fallen heraus“ | | |
| T07-05 | „Nachweise anfordern (Anschreiben)“ | Schreiben mit Vorlage Ausbildungsnachweis vorbelegt | | |
| T07-06 | Auswählen → „Auf Einzelbeitrag umstellen“ (Beitragsart je Person) | umgestellt, aus Gemeinschaft entfernt | | |
| T07-07 | Danach „Anschreiben erstellen“ | Vorlage „Umstellung Einzelbeitrag“; Rückfrage Zahler im Postausgang | | |
| T07-08 | „Abbrechen“ der Umstellung | nichts geändert | | |
| T07-09 | Reiter „Ausbildung/Studium“ | Liste mit Nachweis und Ende | | |
| T07-10 | Reiter „Prognose“ | nächste Jahre plausibel | | |
| T07-11 | Reiter „Abweichungen“ | zu viele Erw./Kinder, Kind über Altersgrenze, Ausbildung ohne Ende, Festbetrag ≠ Regel, Gemeinschaft mit 1 Person, Beitragsart passt nicht zum Alter | | |
| T07-12 | „Regeln zuordnen …“ | Vorschlag je Gemeinschaft ohne Regel; Vorschau künftiger Abweichungen | | |
| T07-13 | Haken/Tarif ändern → „Ausgewählte zuordnen“ | Regel gesetzt, Festbetrag unverändert | | |
| T07-14 | „← Zurück zu den Abweichungen“ | zurück | | |
| T07-15 | Dieselben Punkte in Verwaltung → Datenqualität („Beitragsregel: …“) | übereinstimmend | | |
| T07-16 | CSV/Drucken je Reiter | korrekt | | |

## Ergebnis

| Datum | Tester | Rolle(n) | Gerät/Browser | ✓ | ✗ | ~ | – | Fehler-IDs |
|---|---|---|---|---|---|---|---|---|
| | | | | | | | | |

Bei ✗ den Befund in `FEHLERLISTE.md` eintragen. Allgemeine Prüfpunkte: siehe `00_UEBERSICHT.md`.
