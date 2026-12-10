// Source-level promises, held by tests rather than by a sentence in a README.
//
// The app claims: no network, no HTML injection, no eval, no secrets, and only
// display settings stored. Each of those is checked here by reading the files.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...walk(path));
    else out.push(path);
  }
  return out;
}

const sources = walk(join(ROOT, 'app')).filter((f) => extname(f) === '.js');
const all = sources.map((path) => ({ path, text: readFileSync(path, 'utf8') }));

test('the app ships JavaScript we can scan', () => {
  assert.ok(all.length >= 10, `only ${all.length} modules`);
});

test('no network calls anywhere in the app', () => {
  const banned = [/\bfetch\s*\(/, /XMLHttpRequest/, /\bWebSocket\b/, /sendBeacon/, /EventSource/, /import\s*\(/];
  for (const { path, text } of all) {
    for (const pattern of banned) {
      assert.equal(pattern.test(text), false, `${path} matches ${pattern}`);
    }
  }
});

test('no HTML injection', () => {
  for (const { path, text } of all) {
    assert.equal(/innerHTML|outerHTML|insertAdjacentHTML|document\.write/.test(text), false, path);
  }
});

test('no eval and no dynamic code', () => {
  for (const { path, text } of all) {
    assert.equal(/\beval\s*\(|new\s+Function\s*\(|setTimeout\s*\(\s*['"]/.test(text), false, path);
  }
});

test('no absolute URLs are fetched or embedded', () => {
  for (const { path, text } of all) {
    const matches = text.match(/https?:\/\/[^\s'"`)]+/g) || [];
    const allowed = matches.filter((url) => !url.startsWith('http://www.w3.org/')
      && !url.startsWith('http://localhost'));
    assert.deepEqual(allowed, [], `${path} mentions ${allowed.join(', ')}`);
  }
});

test('the only thing stored is the display settings', () => {
  const calls = all.flatMap(({ path, text }) => (text.match(/localStorage\.[a-zA-Z]+\(/g) || [])
    .map((call) => `${path.replace(ROOT + '/', '')} ${call}`));
  assert.deepEqual([...new Set(calls.map((c) => c.split(' ')[0]))], ['app/main.js'],
    'only main.js may touch storage');
  const main = all.find(({ path }) => path.endsWith('main.js')).text;
  const keys = main.match(/localStorage\.(get|set)Item\(([^)]*)\)/g) || [];
  for (const call of keys) assert.match(call, /sundial\.settings/);
});

test('the page declares a policy that forbids connections', () => {
  const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
  assert.match(html, /Content-Security-Policy/);
  assert.match(html, /connect-src 'none'/);
  assert.match(html, /default-src 'none'/);
});

test('no secrets or keys are committed', () => {
  const suspicious = [/\bsk-[A-Za-z0-9]{16,}/, /AIza[0-9A-Za-z_-]{20,}/, /BEGIN [A-Z ]*PRIVATE KEY/,
    /(password|passwd|secret|api[_-]?key)\s*[:=]\s*['"][^'"]{8,}/i];
  for (const { path, text } of all) {
    for (const pattern of suspicious) {
      assert.equal(pattern.test(text), false, `${path} matches ${pattern}`);
    }
  }
});

test('the engine never touches the DOM', () => {
  for (const { path, text } of all) {
    if (!path.includes('/engine/')) continue;
    assert.equal(/document\.|window\./.test(text), false, path);
  }
});
