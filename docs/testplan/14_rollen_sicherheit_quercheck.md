# Block 14 – Rollen-Quercheck, Sicherheit, Druck/CSV, Mehrbenutzer

**Rollen:** alle · **Code:** `src/lib/rechte.js`, `src/Zugriff.js`, `src/Api.js`, `docs/Sicherheitsregeln.md`, `docs/SICHERHEITSPRUEFUNG.md`
Zum Schluss, nachdem alle Blöcke einmal durch sind.

## Rollenmatrix (✓ = sichtbar/erlaubt, – = nicht)

Je Zelle prüfen und ✓/✗ eintragen, ob das **tatsächliche** Verhalten dem Soll entspricht.

| Bereich / Aktion | VS | MV | KA | AL | JL | Ergebnis |
|---|---|---|---|---|---|---|
| Start | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ lokal – alle 5 Rollen: Ansicht + apiStart/apiSnapshot |
| Dashboard | ✓ | ✓ | ✓ | – | – | ✓ lokal – AL/JL: nicht in Navigation, apiDashboard abgewiesen + Protokoll |
| Mitglieder lesen | alle | alle | alle | eigene Abt. | Jugend | ✓ lokal – VS/MV/KA 302, AL 158 (Abt. Fußball + dortige Funktionsträger), JL 84 (Jugend + 28 Nachweispflichtige) |
| Mitglied anlegen/bearbeiten | ✓ | ✓ | – | – | – | ✓ lokal – KA/AL/JL: apiMitgliedAnlegen/Speichern/DublettenPruefen abgewiesen + Protokoll |
| Austritt erfassen | ✓ | ✓ | – | – | – | ✓ lokal |
| Exaktsuche/Zuordnen | ✓ | ✓ | – | ✓ | – | ✓ lokal – AL erlaubt, KA/JL abgewiesen |
| Abteilungszugehörigkeit | ✓ | ✓ | – | ✓ | – | ✓ lokal |
| Funktionen bearbeiten | ✓ | ✓ | – | ✓ (eigene) | – | ✓ lokal – AL: fremde Abteilung/Vereinsamt abgewiesen (ohne Protokolleintrag, F-1305) |
| Nachweise lesen/erfassen | ✓ | ✓ | – | ✓ | ✓ | ✓ lokal – KA: Ansicht fehlt, Server weist ab |
| Konto lesen / IBAN aufdecken | ✓ | ✓ | ✓ | – | – | ✓ lokal |
| Konto bearbeiten | ✓ | ✓ | – | – | – | ✓ lokal – KA abgewiesen (konto_bearbeiten) |
| Sollstellung / SEPA | ✓ | ✓ | ✓ | – | – | ✓ lokal |
| Ehrungen bearbeiten | ✓ | ✓ | – | – | – | ✓ lokal |
| Export (CSV/Druck) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ lokal |
| Protokoll lesen | ✓ | ✓ | ✓ | – | – | ✓ lokal – KA sieht „Änderungsprotokoll“, AL/JL abgewiesen |
| Datenschutz bearbeiten | ✓ | ✓ | – | – | – | ✓ lokal |
| Schreiben / Mail senden | ✓ | ✓ | ✓ | – | – | ✓ lokal |
| Notizen lesen/schreiben | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ lokal |
| Benutzer / Einstellungen / Stammdaten | ✓ | ✓ | – | – | – | ✓ lokal – KA/AL/JL: 7 Verwaltungs-Aufrufe abgewiesen + Protokoll |
| Messwerte | ✓ | ✓ | – | – | – | ✓ lokal |
| Sichtklasse finanz (IBAN, Beiträge) | ✓ | ✓ | ✓ | – | – | ✓ lokal – AL/JL: keine Beitrags-/Kontofelder, keine Listen konten/sollstellungen/gemeinschaften (Snapshot + 11 weitere Antworten durchsucht) |
| Sichtklasse hochsensibel (FZ, Qualifikation) | ✓ | ✓ | – | ✓ | ✓ | ✓ lokal – KA: keine Liste qualifikationen, kein fz_ampel |

## Negativ- und Sicherheitstests

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T14-01 | Als **AL**: in DevTools-Konsole `google.script.run` mit fremder Aktion (z. B. `apiKontoLesen`) aufrufen | Server weist ab, Protokoll „abgewiesen“ | ✓ lokal | AL: apiFinanzenKonto, apiFinanzenIbanAufdecken, apiVerwaltung* … → „Kein Zugriff.“, `_Protokoll` aktion „abgewiesen“ mit E-Mail und Aktion. Abweisungen im Zeilenschnitt (fremde Abteilung) ohne Eintrag: F-1305 |
| T14-02 | Als **KA**: Mitglied bearbeiten über Konsole | abgewiesen | ✓ lokal | KA: apiMitgliedSpeichern abgewiesen + Protokoll; Bearbeiten-Formular per Link → „Kein Zugriff.“, Tabelle unverändert |
| T14-03 | Netzwerk-Antworten (DevTools) prüfen: AL bekommt **keine** IBAN-/Finanzfelder, KA keine hochsensiblen | Feldschnitt serverseitig | ✓ lokal | Feldschnitt serverseitig (Rechte.schneide) bestätigt: AL/JL ohne beitragsart_id/beitragskonto_id/IBAN, KA ohne qualifikationen/fz_ampel |
| T14-04 | Eingaben mit `<script>alert(1)</script>`, `"><img src=x onerror=alert(1)>` in Name, Notiz, Vorlage | wird als Text angezeigt, nie ausgeführt (auch in Druck und Mail-Vorschau) | ✓ lokal | `<img onerror>`, `<script>`, `"><svg onload>` in Vor-/Nachname, Bemerkung, Straße, Notiz, Vorlage: in Liste, Detail, Notizen, Brief- und Mail-Vorschau, Druckfenster nur als Text, kein Skript, kein Dialog (1280 + 360 px). Client ohne innerHTML; Mail-HTML escaped (src/lib/mail.js) |
| T14-05 | CSV-Injection: Name `=HYPERLINK("http://x")` → CSV in Excel öffnen | als Text, keine Formel | ✓ lokal | CSV: `=HYPERLINK(…)`, `@SUM`, `+cmd`, Tab+`=` bekommen `'` vorangestellt (App.csv, BLSV-CSV). Öffnen in Excel selbst nicht lokal prüfbar |
| T14-06 | Sehr lange Eingaben, Sonderzeichen, Emojis | kein Absturz, Layout hält | ~ lokal | 200 Zeichen Ort, 4000 Zeichen Bemerkung, Emojis, RTL-Zeichen: kein Absturz, Liste hält. Detail-Überschrift mit 150 Zeichen ohne Leerzeichen → waagrechtes Scrollen (F-1308) |
| T14-07 | Deep-Link auf Detail ohne Recht | keine Daten, Hinweis | ~ lokal | fremdes Mitglied: „Diese Person ist nicht (mehr) sichtbar“; Konto: „nicht vorhanden“; keine Daten. Aber Verwaltung/Änderungsprotokoll/Messwerte zeigen leere Ansicht ohne Hinweis, Bearbeiten-Formular erscheint (F-1304) |
| T14-08 | Keine externen Ressourcen (DevTools → Netzwerk: nur Google-Domains) | ja | ✓ lokal | beim Durchklicken aller 15 Ansichten keine einzige Netzwerk-Anfrage; kein `<img>/<link>/<script src>`, kein `url()`/`@font-face`. Google-Hosting (iframe) nur in Google prüfbar |
| T14-09 | Zwei Benutzer gleichzeitig: Sollstellungslauf / SEPA-Lauf doppelt starten | Sperre/Hinweis, keine Doppelbuchung | ✓ lokal | Sollstellungslauf und SEPA-Datei je zweimal gleichzeitig gestartet: zweiter Aufruf „keine neuen Sollstellungen“ bzw. „keine Posten“, keine Doppelbuchung, eine SEPA-Datei im Protokoll. Echte Parallelität (LockService) nur in Google |
| T14-10 | Fehler provozieren (z. B. Sheet-Spalte umbenennen in Testumgebung) | Fehler-Nr., Eintrag im `_Protokoll` mit Ursache | ✗ lokal | F-1301 (A): Spalte umbenannt → nur console.warn; keine Fehler-Nr., kein „fehler“ im Protokoll; Speichern meldet Erfolg, Änderung geht verloren, Protokoll behauptet sie |

## Druck und CSV (Stichprobe je Bereich)

| ID | Schritt | Erwartet | Erg. | Bemerkung |
|---|---|---|---|---|
| T14-20 | Drucken aus Mitglieder, Finanzen, Ehrungen, Schreiben, Berichte | Navigation/Knöpfe ausgeblendet, Tabellen vollständig, Seitenumbrüche sinnvoll | ✓ lokal | Listen-Druck aus Mitglieder, Finanzen (Mahnliste), Berichte, Auswertungen, Familien, Nachweise, Schreiben: eigenes Fenster ohne Navigation/Knöpfe, alle Zeilen. Seitenumbrüche/Druckdialog nur im echten Browser |
| T14-21 | CSV aus denselben Bereichen in Excel öffnen | Umlaute, Trennzeichen, Datums-/Betragsformat korrekt | ~ lokal | 17 CSV: BOM, `;`, Datum TT.MM.JJJJ, Beträge mit Komma. Aber Anteil „47.4 %“ (F-1307), Dateiname mit Umlaut wird als „download“ gespeichert (F-1309) |
| T14-22 | Jeder Export im Protokoll mit Name, Zeit, Liste | ja | ✓ lokal | 27 Einträge „exportiert“ mit E-Mail, Zeitpunkt, Liste und Zeilenzahl. Mitglieder-Listen: Druck und CSV gleich bezeichnet (Auswertungen unterscheiden „(Druck)“) |

## Ergebnis

| Datum | Tester | Rolle(n) | Gerät/Browser | ✓ | ✗ | ~ | – | Fehler-IDs |
|---|---|---|---|---|---|---|---|---|
| 2026-11-29 | Claude (lokal, test/ui/harness.js) | VS, MV, KA, AL, JL, AL+JL | Chromium headless (Playwright), 1280 px + 360 px | 31 (davon 22 Matrix) | 1 | 3 | 0 | F-1301, F-1304, F-1305, F-1307, F-1308, F-1309 |

Bei ✗ den Befund in `FEHLERLISTE.md` eintragen. Lokaler Lauf 11/2026: Befunde in `ergebnisse/FEHLER_13_14.md`. Allgemeine Prüfpunkte: siehe `00_UEBERSICHT.md`.
