# Block 14 – Rollen-Quercheck, Sicherheit, Druck/CSV, Mehrbenutzer

**Rollen:** alle · **Code:** `src/lib/rechte.js`, `src/Zugriff.js`, `src/Api.js`, `docs/Sicherheitsregeln.md`, `docs/SICHERHEITSPRUEFUNG.md`
Zum Schluss, nachdem alle Blöcke einmal durch sind.

## Rollenmatrix (✓ = sichtbar/erlaubt, – = nicht)

Je Zelle prüfen und ✓/✗ eintragen, ob das **tatsächliche** Verhalten dem Soll entspricht.

| Bereich / Aktion | VS | MV | KA | AL | JL | Ergebnis |
|---|---|---|---|---|---|---|
| Start | ✓ | ✓ | ✓ | ✓ | ✓ | |
| Dashboard | ✓ | ✓ | ✓ | – | – | |
| Mitglieder lesen | alle | alle | alle | eigene Abt. | Jugend | |
| Mitglied anlegen/bearbeiten | ✓ | ✓ | – | – | – | |
| Austritt erfassen | ✓ | ✓ | – | – | – | |
| Exaktsuche/Zuordnen | ✓ | ✓ | – | ✓ | – | |
| Abteilungszugehörigkeit | ✓ | ✓ | – | ✓ | – | |
| Funktionen bearbeiten | ✓ | ✓ | – | ✓ (eigene) | – | |
| Nachweise lesen/erfassen | ✓ | ✓ | – | ✓ | ✓ | |
| Konto lesen / IBAN aufdecken | ✓ | ✓ | ✓ | – | – | |
| Konto bearbeiten | ✓ | ✓ | – | – | – | |
| Sollstellung / SEPA | ✓ | ✓ | ✓ | – | – | |
| Ehrungen bearbeiten | ✓ | ✓ | – | – | – | |
| Export (CSV/Druck) | ✓ | ✓ | ✓ | ✓ | ✓ | |
| Protokoll lesen | ✓ | ✓ | ✓ | – | – | |
| Datenschutz bearbeiten | ✓ | ✓ | – | – | – | |
| Schreiben / Mail senden | ✓ | ✓ | ✓ | – | – | |
| Notizen lesen/schreiben | ✓ | ✓ | ✓ | ✓ | ✓ | |
| Benutzer / Einstellungen / Stammdaten | ✓ | ✓ | – | – | – | |
| Messwerte | ✓ | ✓ | – | – | – | |
| Sichtklasse finanz (IBAN, Beiträge) | ✓ | ✓ | ✓ | – | – | |
| Sichtklasse hochsensibel (FZ, Qualifikation) | ✓ | ✓ | – | ✓ | ✓ | |

## Negativ- und Sicherheitstests

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T14-01 | Als **AL**: in DevTools-Konsole `google.script.run` mit fremder Aktion (z. B. `apiKontoLesen`) aufrufen | Server weist ab, Protokoll „abgewiesen“ | | |
| T14-02 | Als **KA**: Mitglied bearbeiten über Konsole | abgewiesen | | |
| T14-03 | Netzwerk-Antworten (DevTools) prüfen: AL bekommt **keine** IBAN-/Finanzfelder, KA keine hochsensiblen | Feldschnitt serverseitig | | |
| T14-04 | Eingaben mit `<script>alert(1)</script>`, `"><img src=x onerror=alert(1)>` in Name, Notiz, Vorlage | wird als Text angezeigt, nie ausgeführt (auch in Druck und Mail-Vorschau) | | |
| T14-05 | CSV-Injection: Name `=HYPERLINK("http://x")` → CSV in Excel öffnen | als Text, keine Formel | | |
| T14-06 | Sehr lange Eingaben, Sonderzeichen, Emojis | kein Absturz, Layout hält | | |
| T14-07 | Deep-Link auf Detail ohne Recht | keine Daten, Hinweis | | |
| T14-08 | Keine externen Ressourcen (DevTools → Netzwerk: nur Google-Domains) | ja | | |
| T14-09 | Zwei Benutzer gleichzeitig: Sollstellungslauf / SEPA-Lauf doppelt starten | Sperre/Hinweis, keine Doppelbuchung | | |
| T14-10 | Fehler provozieren (z. B. Sheet-Spalte umbenennen in Testumgebung) | Fehler-Nr., Eintrag im `_Protokoll` mit Ursache | | |

## Druck und CSV (Stichprobe je Bereich)

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T14-20 | Drucken aus Mitglieder, Finanzen, Ehrungen, Schreiben, Berichte | Navigation/Knöpfe ausgeblendet, Tabellen vollständig, Seitenumbrüche sinnvoll | | |
| T14-21 | CSV aus denselben Bereichen in Excel öffnen | Umlaute, Trennzeichen, Datums-/Betragsformat korrekt | | |
| T14-22 | Jeder Export im Protokoll mit Name, Zeit, Liste | ja | | |

## Ergebnis

| Datum | Tester | Rolle(n) | Gerät/Browser | ✓ | ✗ | ~ | – | Fehler-IDs |
|---|---|---|---|---|---|---|---|---|
| | | | | | | | | |

Bei ✗ den Befund in `FEHLERLISTE.md` eintragen. Allgemeine Prüfpunkte: siehe `00_UEBERSICHT.md`.
