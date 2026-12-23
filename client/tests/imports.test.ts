import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * A missing import is invisible to `vite build` (it only strips types) and to the
 * Node tests (they never load the React screens), so it ships and crashes the page
 * the moment that line renders. One such crash was found in a browser: the live
 * guidance bar called `formatDuration` without importing it, and the whole app went
 * blank on Start.
 *
 * This check collects every function the app's own modules export, then fails when
 * a source file calls one of those names without importing it or declaring it in
 * that file. Names outside the app's own API (props, methods, built-ins, JSX words)
 * are ignored, so the check does not need a full parser.
 */

const srcDir = fileURLToPath(new URL('../src', import.meta.url));
const testsDir = fileURLToPath(new URL('.', import.meta.url));
const modulesDir = fileURLToPath(new URL('../src', import.meta.url));

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) sourceFiles(full, out);
    else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.d.ts') && !entry.name.endsWith('.test.ts')) out.push(full);
  }
  return out;
}

/** Removes comments and string/template bodies, keeping the code between template `${ }`. */
function stripNoise(code: string): string {
  let out = '';
  let i = 0;
  let mode: 'code' | 'line' | 'block' | 'quote' | 'template' | 'regex' = 'code';
  let quote = '';
  let prev = '';
  const templateDepth: number[] = [];
  let inClass = false;
  while (i < code.length) {
    const c = code[i];
    const next = code[i + 1];
    if (mode === 'line') {
      if (c === '\n') { mode = 'code'; out += c; }
      i++;
      continue;
    }
    if (mode === 'block') {
      if (c === '*' && next === '/') { mode = 'code'; i += 2; } else i++;
      continue;
    }
    if (mode === 'quote') {
      if (c === '\\') { i += 2; continue; }
      if (c === quote) { mode = 'code'; out += '"'; prev = '"'; }
      i++;
      continue;
    }
    if (mode === 'regex') {
      if (c === '\\') { i += 2; continue; }
      if (c === '[') inClass = true;
      else if (c === ']') inClass = false;
      else if (c === '/' && !inClass) { mode = 'code'; out += ' '; prev = '/'; }
      i++;
      continue;
    }
    if (mode === 'template') {
      if (c === '\\') { i += 2; continue; }
      if (c === '`') { mode = 'code'; out += '`'; prev = '`'; i++; continue; }
      if (c === '$' && next === '{') {
        templateDepth.push(1);
        mode = 'code';
        out += ' ';
        i += 2;
        continue;
      }
      i++;
      continue;
    }
    // code
    if (c === '/' && next === '/') { mode = 'line'; i += 2; continue; }
    if (c === '/' && next === '*') { mode = 'block'; i += 2; continue; }
    // A quote right after a letter or digit is a JSX apostrophe (don't, it's), not a string.
    const afterWord = /[A-Za-z0-9)\]]/.test(prev);
    if ((c === "'" || c === '"') && !afterWord) {
      mode = 'quote';
      quote = c;
      i++;
      continue;
    }
    if (c === '`') { mode = 'template'; i++; continue; }
    // `<` and `>` are left out: JSX tags (`</svg>`) are not regex literals.
    if (c === '/' && '(,=:[!&|?{};+-*%~^'.includes(prev)) {
      mode = 'regex';
      inClass = false;
      i++;
      continue;
    }
    if (templateDepth.length > 0) {
      if (c === '{') templateDepth[templateDepth.length - 1]++;
      else if (c === '}') {
        templateDepth[templateDepth.length - 1]--;
        if (templateDepth[templateDepth.length - 1] === 0) {
          templateDepth.pop();
          mode = 'template';
          i++;
          continue;
        }
      }
    }
    out += c;
    if (!/\s/.test(c)) prev = c;
    i++;
  }
  return out;
}

/** Every function-like name the app's own modules export: what another file must import. */
function exportedNames(): Set<string> {
  const names = new Set<string>();
  for (const file of sourceFiles(modulesDir)) {
    // Only the modules' own API matters; React components are not called by name from other modules' code.
    if (file.endsWith('.tsx')) continue;
    const code = stripNoise(readFileSync(file, 'utf8'));
    for (const m of code.matchAll(/\bexport\s+(?:async\s+)?(?:function|const|let|var|class|enum)\s+([A-Za-z_$][\w$]*)/g)) {
      names.add(m[1]);
    }
    // export { a, b as c }
    for (const m of code.matchAll(/\bexport\s*\{([^}]*)\}/g)) {
      for (const part of m[1].split(',')) {
        const bits = part.trim().split(/\s+as\s+/);
        const name = (bits[1] ?? bits[0] ?? '').trim();
        if (/^[A-Za-z_$][\w$]*$/.test(name)) names.add(name);
      }
    }
  }
  return names;
}

function importedNames(raw: string): Set<string> {
  const names = new Set<string>();
  for (const m of raw.matchAll(/\bimport\s+(?:type\s+)?([\s\S]*?)\s+from\s+['"][^'"]+['"]/g)) {
    let clause = m[1].trim();
    const braces = /\{([\s\S]*?)\}/.exec(clause);
    if (braces) {
      for (const part of braces[1].split(',')) {
        const bits = part.trim().replace(/^type\s+/, '').split(/\s+as\s+/);
        const name = (bits[1] ?? bits[0] ?? '').trim();
        if (/^[A-Za-z_$][\w$]*$/.test(name)) names.add(name);
      }
      clause = clause.replace(/\{[\s\S]*?\}/, '');
    }
    for (const part of clause.split(',')) {
      const piece = part.trim();
      const ns = /^\*\s+as\s+([A-Za-z_$][\w$]*)$/.exec(piece);
      if (ns) names.add(ns[1]);
      else if (/^[A-Za-z_$][\w$]*$/.test(piece)) names.add(piece);
    }
  }
  return names;
}

function declaredNames(code: string): Set<string> {
  const names = new Set<string>();
  for (const m of code.matchAll(/\b(?:function|class|const|let|var|type|interface|enum)\s+([A-Za-z_$][\w$]*)/g)) {
    names.add(m[1]);
  }
  // Anything destructured or passed as a parameter counts as declared: props, state setters.
  for (const m of code.matchAll(/[{(,]\s*([A-Za-z_$][\w$]*)\s*(?=[,}:=])/g)) {
    names.add(m[1]);
  }
  // Arrow and function parameters: (name: Type, make: () => X) =>, function f(a, b) {
  for (const m of code.matchAll(/\(([^()]*)\)\s*(?::\s*[^=>{]+?)?\s*=>/g)) {
    for (const part of m[1].split(',')) {
      const name = part.trim().replace(/^\.+\s*/, '').replace(/\s*[:=?].*$/, '').trim();
      if (/^[A-Za-z_$][\w$]*$/.test(name)) names.add(name);
    }
  }
  for (const m of code.matchAll(/\bfunction\s+[A-Za-z_$][\w$]*\s*\(([^()]*)\)/g)) {
    for (const part of m[1].split(',')) {
      const name = part.trim().replace(/^\.+\s*/, '').replace(/\s*[:=?].*$/, '').trim();
      if (/^[A-Za-z_$][\w$]*$/.test(name)) names.add(name);
    }
  }
  return names;
}

function missingImports(file: string, api: Set<string>): string[] {
  const raw = readFileSync(file, 'utf8');
  const code = stripNoise(raw);
  const imported = importedNames(raw);
  const declared = declaredNames(code);
  const missing = new Set<string>();
  for (const m of code.matchAll(/(^|[^\w$.])([A-Za-z_$][\w$]*)[ \t]*\(/g)) {
    const name = m[2];
    if (!api.has(name)) continue;
    if (imported.has(name) || declared.has(name)) continue;
    missing.add(name);
  }
  return [...missing].sort();
}

test('every app function called in a source file is imported or declared there', () => {
  const api = exportedNames();
  for (const expected of ['formatDuration', 'formatDistance', 'routeVia', 'metresBetween']) {
    assert.ok(api.has(expected), `the export scan sees ${expected}`);
  }
  const files = sourceFiles(srcDir);
  assert.ok(files.length > 10, 'the scan sees the app source');
  const problems: string[] = [];
  for (const file of files) {
    const missing = missingImports(file, api);
    if (missing.length > 0) problems.push(`${relative(testsDir, file).split(sep).join('/')}: ${missing.join(', ')}`);
  }
  assert.deepEqual(problems, [], 'a called name that is not in scope crashes the page when that code runs');
});
