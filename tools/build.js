#!/usr/bin/env node
/**
 * npm run build – erzeugt ein gebündeltes, minifiziertes Apps-Script-Zielverzeichnis dist/.
 *
 * Zweck:
 *   1. Server-JS: Alle 74 Dateien unter src/ werden (mit 0_Messbeginn.js zuerst) auf 2 Dateien
 *      (dist/0_Messbeginn.js + dist/Code.js) ohne Kommentare/Leerzeilen reduziert → kürzere V8-Ladezeit
 *      (laden_ms) bei jeder Apps-Script-Ausführung.
 *   2. Client-HTML (doGet): stil, wappen, kern, hilfe und start werden direkt in dist/client/index.html
 *      eingebettet (spart 5 HtmlService-Aufrufe); alle 16 Ansichten werden zusätzlich als eine Datei
 *      dist/client/ansichten_alle.html gebündelt (spart weitere 15 HtmlService-Aufrufe bei Vorstand/MV),
 *      während jede Einzelansicht minifiziert für eingeschränkte Rollen erhalten bleibt.
 *   3. Selbstprüfung: Jedes erzeugte JS-Bündel und jeder <script>-Block wird mit Node vm.Script auf
 *      gültige Syntax und im gemeinsamen Kontext geprüft.
 *
 * Einsatz mit clasp: in .clasp.json "rootDir": "dist" setzen und vor clasp push `npm run build` ausführen.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'src');
const DIST = path.join(ROOT, 'dist');

const ANSICHTEN = [
  'client/ansicht_start',
  'client/ansicht_dashboard',
  'client/ansicht_mitglieder',
  'client/ansicht_beitritt',
  'client/ansicht_funktionen',
  'client/ansicht_finanzen',
  'client/ansicht_nachweise',
  'client/ansicht_ehrungen',
  'client/ansicht_berichte',
  'client/ansicht_datenschutz',
  'client/ansicht_verwaltung',
  'client/ansicht_familien',
  'client/ansicht_korrespondenz',
  'client/ansicht_auswertungen',
  'client/ansicht_notizen',
  'client/ansicht_messwerte'
];

const REGEX_WORTE = new Set([
  'return', 'case', 'throw', 'in', 'of', 'typeof', 'void', 'delete', 'new', 'else', 'do', 'yield', 'await'
]);
const REGEX_ZEICHEN = new Set('=([{,:;!&|?+-*%^~<>'.split(''));

/**
 * Entfernt JS-Kommentare (// und /* *\/) unter Berücksichtigung von Strings, Template-Literalen und Regex-Literalen
 * und entfernt unnötige Einrückungen und Leerzeilen. Zeilenumbrüche bleiben erhalten (ASI-sicher).
 */
function minimiereJs(code) {
  let out = '';
  const n = code.length;
  let i = 0;
  let letztesZeichen = '';
  let letztesWort = '';

  function kannRegexSein() {
    if (!letztesZeichen) return true;
    if (REGEX_ZEICHEN.has(letztesZeichen)) return true;
    if (REGEX_WORTE.has(letztesWort)) return true;
    return false;
  }

  while (i < n) {
    const ch = code[i];
    const next = code[i + 1];

    // String-Literale ('...' oder "...")
    if (ch === "'" || ch === '"') {
      const quote = ch;
      let s = ch;
      i++;
      while (i < n) {
        const c = code[i++];
        s += c;
        if (c === '\\' && i < n) { s += code[i++]; continue; }
        if (c === quote) break;
      }
      out += s;
      letztesZeichen = quote;
      letztesWort = '';
      continue;
    }

    // Template-Literal (`...`)
    if (ch === '`') {
      let s = ch;
      i++;
      while (i < n) {
        const c = code[i++];
        s += c;
        if (c === '\\' && i < n) { s += code[i++]; continue; }
        if (c === '`') break;
      }
      out += s;
      letztesZeichen = '`';
      letztesWort = '';
      continue;
    }

    // Zeilenkommentar
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < n && code[i] !== '\n') i++;
      continue;
    }

    // Blockkommentar
    if (ch === '/' && next === '*') {
      i += 2;
      let hatUmbruch = false;
      while (i < n && !(code[i] === '*' && code[i + 1] === '/')) {
        if (code[i] === '\n') hatUmbruch = true;
        i++;
      }
      i += 2;
      out += hatUmbruch ? '\n' : ' ';
      continue;
    }

    // Regex-Literal
    if (ch === '/' && kannRegexSein()) {
      let s = ch;
      i++;
      let inKlasse = false;
      while (i < n) {
        const c = code[i++];
        s += c;
        if (c === '\\' && i < n) { s += code[i++]; continue; }
        if (c === '[') inKlasse = true;
        else if (c === ']') inKlasse = false;
        else if (c === '/' && !inKlasse) break;
      }
      while (i < n && /[a-z]/i.test(code[i])) s += code[i++];
      out += s;
      letztesZeichen = '/';
      letztesWort = '';
      continue;
    }

    // Bezeichner / Schlüsselwort tracken (für Regex-Erkennung nach return/case/...)
    if (/[A-Za-z_$]/.test(ch)) {
      let w = ch;
      i++;
      while (i < n && /[A-Za-z0-9_$]/.test(code[i])) w += code[i++];
      out += w;
      letztesWort = w;
      letztesZeichen = w[w.length - 1];
      continue;
    }

    out += ch;
    if (!/\s/.test(ch)) {
      letztesZeichen = ch;
      letztesWort = '';
    }
    i++;
  }

  return out
    .split(/\r?\n/)
    .map(z => z.trim())
    .filter(Boolean)
    .join('\n');
}

function minimiereCss(css) {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split(/\r?\n/)
    .map(z => z.trim())
    .filter(Boolean)
    .join('\n')
    .replace(/\s*([{};,])\s*/g, '$1')
    .replace(/;}/g, '}');
}

function minimiereHtml(html, dateiname) {
  // HTML-Kommentare entfernen
  let s = html.replace(/<!--[\s\S]*?-->/g, '');
  // <style>...</style> minifizieren
  s = s.replace(/<style(\s[^>]*)?>([\s\S]*?)<\/style>/gi, (_, attr, inhalt) =>
    '<style' + (attr || '') + '>' + minimiereCss(inhalt) + '</style>'
  );
  // <script>...</script> (nur ausführbares JS) minifizieren & prüfen
  let nr = 0;
  s = s.replace(/<script(\s[^>]*)?>([\s\S]*?)<\/script>/gi, (ganz, attr, inhalt) => {
    const a = attr || '';
    if (/type=["'](?!text\/javascript|module)/i.test(a)) return ganz;
    nr++;
    const min = minimiereJs(inhalt);
    try { new vm.Script(min, { filename: dateiname + '#script' + nr }); }
    catch (e) { throw new Error('Syntaxfehler nach Minifizierung in ' + dateiname + '#script' + nr + ': ' + e.message); }
    return '<script' + a + '>' + min + '</script>';
  });
  return s
    .split(/\r?\n/)
    .map(z => z.trim())
    .filter(Boolean)
    .join('\n');
}

function jsDateienIn(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter(e => !e.isDirectory() && e.name.endsWith('.js'))
    .map(e => path.join(dir, e.name))
    .sort();
}

function baue() {
  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(path.join(DIST, 'client'), { recursive: true });

  // 1. appsscript.json
  fs.copyFileSync(path.join(SRC, 'appsscript.json'), path.join(DIST, 'appsscript.json'));

  // 2. Server-JS: 0_Messbeginn.js bleibt erste Datei, Rest in Code.js
  const messbeginn = path.join(SRC, '0_Messbeginn.js');
  const gruppen = [
    jsDateienIn(path.join(SRC, 'lib')),
    jsDateienIn(SRC).filter(p => p !== messbeginn),
    jsDateienIn(path.join(SRC, 'modul')),
    jsDateienIn(path.join(SRC, 'api'))
  ];
  const alleJs = gruppen.flat();
  let jsVorher = fs.statSync(messbeginn).size;

  const minMessbeginn = minimiereJs(fs.readFileSync(messbeginn, 'utf8'));
  new vm.Script(minMessbeginn, { filename: 'dist/0_Messbeginn.js' });
  fs.writeFileSync(path.join(DIST, '0_Messbeginn.js'), minMessbeginn + '\n', 'utf8');

  const teile = alleJs.map(p => {
    const roh = fs.readFileSync(p, 'utf8');
    jsVorher += Buffer.byteLength(roh, 'utf8');
    const rel = path.relative(SRC, p).replace(/\\/g, '/');
    const min = minimiereJs(roh);
    new vm.Script(min, { filename: rel });
    return min;
  });
  const codeGesamt = teile.join('\n;\n') + '\n';
  new vm.Script(codeGesamt, { filename: 'dist/Code.js' });
  // Gemeinsamer Kontext wie in Apps Script prüfen
  const ctx = vm.createContext({ console });
  new vm.Script(minMessbeginn, { filename: 'dist/0_Messbeginn.js' }).runInContext(ctx);
  new vm.Script(codeGesamt, { filename: 'dist/Code.js' }).runInContext(ctx);
  fs.writeFileSync(path.join(DIST, 'Code.js'), codeGesamt, 'utf8');

  const jsNachher = Buffer.byteLength(minMessbeginn, 'utf8') + Buffer.byteLength(codeGesamt, 'utf8');

  // 3. Client-HTML: statische Bausteine direkt in index.html einbetten, Ansichten minifizieren + bündeln
  const liesHtml = name => fs.readFileSync(path.join(SRC, name + '.html'), 'utf8');
  let htmlVorher = 0, htmlNachher = 0;

  const clientDir = path.join(SRC, 'client');
  fs.readdirSync(clientDir).filter(f => f.endsWith('.html')).forEach(f => {
    htmlVorher += fs.statSync(path.join(clientDir, f)).size;
  });

  // Einzelne Ansichten minifizieren + Gesamtbündel ansichten_alle.html erzeugen
  const alleAnsichten = [];
  ANSICHTEN.forEach(name => {
    const min = minimiereHtml(liesHtml(name), name + '.html');
    fs.writeFileSync(path.join(DIST, name + '.html'), min + '\n', 'utf8');
    alleAnsichten.push(min);
  });
  const ansichtenAlle = alleAnsichten.join('\n') + '\n';
  fs.writeFileSync(path.join(DIST, 'client', 'ansichten_alle.html'), ansichtenAlle, 'utf8');

  // Statische includes direkt in index.html einbetten (spart 5 HtmlService-RPCs in doGet)
  const statisch = ['client/stil', 'client/wappen', 'client/kern', 'client/hilfe', 'client/start'];
  const statischMin = {};
  statisch.forEach(n => { statischMin[n] = minimiereHtml(liesHtml(n), n + '.html'); });

  let index = minimiereHtml(liesHtml('client/index'), 'client/index.html');
  index = index.replace(/<\?!=\s*include_\('([^']+)'\)\s*\?>/g, (ganz, name) =>
    statischMin[name] !== undefined ? statischMin[name] : ganz
  );
  fs.writeFileSync(path.join(DIST, 'client', 'index.html'), index + '\n', 'utf8');

  // kein_zugang.html minifizieren
  const keinZugang = minimiereHtml(liesHtml('client/kein_zugang'), 'client/kein_zugang.html');
  fs.writeFileSync(path.join(DIST, 'client', 'kein_zugang.html'), keinZugang + '\n', 'utf8');

  // Effektive doGet-Größe (index.html + ansichten_alle.html für Vollzugriff)
  htmlNachher = Buffer.byteLength(index, 'utf8') + Buffer.byteLength(ansichtenAlle, 'utf8');

  const kb = b => (b / 1024).toFixed(1) + ' KB';
  const pct = (a, b) => Math.round((1 - b / a) * 100) + ' %';
  console.log('Build erfolgreich -> dist/');
  console.log('  Server-JS:  ' + (alleJs.length + 1) + ' Dateien (' + kb(jsVorher) + ') -> 2 Dateien (' + kb(jsNachher) + ', -' + pct(jsVorher, jsNachher) + ')');
  console.log('  Client-HTML (doGet Vollzugriff): 22 Dateien (' + kb(htmlVorher) + ') -> 2 HtmlService-Aufrufe (' + kb(htmlNachher) + ', -' + pct(htmlVorher, htmlNachher) + ')');
}

if (require.main === module) {
  baue();
}

module.exports = { baue, minimiereJs, minimiereCss, minimiereHtml };
