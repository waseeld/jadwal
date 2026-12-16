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

test('multi-day busy-time labels exist in both Arabic and English', () => {
  for (const lang of ['ar', 'en']) {
    const t = STR[lang];
    assert.equal(typeof t.busyMulti, 'string');
    assert.ok(t.busyMulti.length > 0);
    assert.equal(typeof t.busyAll, 'string');
    assert.ok(t.busyAll.length > 0);
    assert.equal(typeof t.busySep, 'string');
    assert.ok(t.busySep.length > 0);
    assert.ok(t.busyRead(t.busyAll, '8:00', '12:00').includes(t.busyAll));
    const multi = [1, 3, 5].map((d) => t.days[d]).join(t.busySep);
    assert.ok(t.busyRead(multi, '8:00', '12:00').includes(t.days[3]));
  }
});

test('day-off labels, tips, and diagnose messages exist in both Arabic and English', () => {
  for (const lang of ['ar', 'en']) {
    const t = STR[lang];
    for (const k of ['offDaysTitle', 'offDaysHint', 'offDaysWhich', 'offDaysStrict', 'offDaysPrefer', 'offDaysPreferSub', 'offDaysMust', 'offDaysMustSub']) {
      assert.equal(typeof t[k], 'string', `${lang}.${k}`);
      assert.ok(t[k].length > 0, `${lang}.${k}`);
    }
    assert.ok(t.tips.offDays.length > 0);
    assert.ok(t.reason.noSection({ code: 'X', name: 'X', why: { offDay: 2 } }).includes('2'));
    assert.ok(t.reason.blockingRule({ rule: 'offDays' }).length > 0);
  }
});
