# Fehlerliste aus dem Oberflächentest

Jeder Chat trägt hier seine offenen Befunde ein. Erledigte Einträge nicht löschen, sondern Status setzen.

| ID | Block / Testfall | Schwere (A/B/C) | Rolle | Beschreibung (Schritte → Ist → Soll) | Fehler-Nr. | Status | Fix (Commit) |
|---|---|---|---|---|---|---|---|
| F-001 | 03 / T03-35 (auch Datenqualität) | B | MV | Minderjährige können als ihre eigene gesetzliche Vertretung eingetragen sein (`vertreter_mitglied_id` = eigene ID). Folge: E-Mail-Verteiler und Mails gehen an die eigene Adresse des Kindes statt an die Eltern; „Verwaltung → Datenqualität“ meldet nichts, weil nur „ohne Vertretung“ geprüft wird. Im synthetischen Verein 8 Fälle (Generator setzt 17-Jährige, die Zahler ihres Haushalts sind, als eigene Vertretung). Vorschlag: Prüfregel „Vertretung ist die Person selbst / ist minderjährig“ in `src/lib/pruefregeln.js`, Server-Prüfung beim Speichern in `src/modul/Mitglieder.js`, Generator `test/daten/generator.js` korrigieren. | – | offen | |
