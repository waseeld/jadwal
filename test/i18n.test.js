// Texts: no key is written twice in a language (a second one silently replaces the first, and a
// function in place of a word shows its source code on the page), and both languages agree on
// which keys are functions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as acorn from 'acorn';
import { STR } from '../public/i18n.js';

const src = readFileSync(new URL('../public/i18n.js', import.meta.url), 'utf8');
const ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'module' });

function dupes(obj, path, out) {
  const seen = new Set();
  for (const p of obj.properties) {
    const k = p.key?.name ?? p.key?.value;
    if (seen.has(k)) out.push(`${path}.${k}`);
    seen.add(k);
    if (p.value?.type === 'ObjectExpression') dupes(p.value, `${path}.${k}`, out);
  }
}

test('no text key is written twice', () => {
  const out = [];
  for (const node of ast.body) {
    const decl = node.declaration?.declarations?.[0];
    if (decl?.init?.type === 'ObjectExpression') dupes(decl.init, decl.id.name, out);
  }
  assert.deepEqual(out, []);
});

test('Arabic and English agree on which texts are functions', () => {
  const bad = [];
  const walk = (a, b, path) => {
    for (const k of Object.keys(a)) {
      if (!(k in b)) continue;
      const ta = typeof a[k], tb = typeof b[k];
      if (ta !== tb) bad.push(`${path}.${k}: ${ta} / ${tb}`);
      else if (ta === 'object' && a[k] && !Array.isArray(a[k])) walk(a[k], b[k], `${path}.${k}`);
    }
  };
  walk(STR.ar, STR.en, 'STR');
  assert.deepEqual(bad, []);
});
