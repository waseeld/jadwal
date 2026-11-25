// The iPhone path: Safari saves the portal page as a .webarchive (Apple binary plist).
// These tests build a real binary plist in the same layout Safari uses and read it back.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseHTML } from 'linkedom';
import { isWebArchive, readBplist, webArchiveHtml } from '../public/import/webarchive.js';
import { parsePortal } from '../public/import/parse.js';

// Small bplist00 writer (test only): dictionaries, arrays, ASCII/UTF-16 strings, data, ints.
function bplist(root) {
  const objs = [];
  const add = (v) => { const i = objs.length; objs.push(null); objs[i] = enc(v); return i; };
  const lenHdr = (type, l) => (l < 15 ? [(type << 4) | l] : [(type << 4) | 15, 0x12, (l >>> 24) & 255, (l >>> 16) & 255, (l >>> 8) & 255, l & 255]);
  const ref = (i) => [(i >> 8) & 255, i & 255];
  function enc(v) {
    if (v instanceof Uint8Array) return [...lenHdr(4, v.length), ...v];
    if (typeof v === 'number') return [0x13, 0, 0, 0, 0, (v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255].slice(0, 1).concat([0, 0, 0, 0, (v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]);
    if (typeof v === 'string') {
      if (/^[\x00-\x7f]*$/.test(v)) return [...lenHdr(5, v.length), ...[...v].map((c) => c.charCodeAt(0))];
      const out = [...lenHdr(6, v.length)]; for (const c of v) { const u = c.charCodeAt(0); out.push(u >> 8, u & 255); } return out;
    }
    if (Array.isArray(v)) { const refs = v.map(add); return [...lenHdr(10, refs.length), ...refs.flatMap(ref)]; }
    const keys = Object.keys(v), kr = keys.map(add), vr = keys.map((k) => add(v[k]));
    return [...lenHdr(13, keys.length), ...kr.flatMap(ref), ...vr.flatMap(ref)];
  }
  const top = add(root);
  const head = [...'bplist00'].map((c) => c.charCodeAt(0));
  const body = []; const offs = [];
  for (const o of objs) { offs.push(head.length + body.length); body.push(...o); }
  const tableAt = head.length + body.length;
  const table = offs.flatMap((o) => [(o >>> 24) & 255, (o >>> 16) & 255, (o >>> 8) & 255, o & 255]);
  const u64 = (x) => [0, 0, 0, 0, (x >>> 24) & 255, (x >>> 16) & 255, (x >>> 8) & 255, x & 255];
  const trailer = [0, 0, 0, 0, 0, 0, 4, 2, ...u64(objs.length), ...u64(top), ...u64(tableAt)];
  return new Uint8Array([...head, ...body, ...table, ...trailer]);
}

const html = readFileSync(new URL('./fixtures/fake-portal.html', import.meta.url), 'utf8');
const archive = bplist({
  WebMainResource: {
    WebResourceData: new TextEncoder().encode(html),
    WebResourceMIMEType: 'text/html',
    WebResourceTextEncodingName: 'UTF-8',
    WebResourceURL: 'https://portal.example/offeredCourses.faces',
    WebResourceFrameName: '',
  },
  WebSubresources: [],
});

test('webarchive: recognises a binary plist and nothing else', () => {
  assert.equal(isWebArchive(archive), true);
  assert.equal(isWebArchive(new TextEncoder().encode('<!DOCTYPE html><html>')), false);
});

test('webarchive: reads strings, data, arrays and dictionaries', () => {
  const v = readBplist(bplist({ a: 'نص عربي', b: [1, 'x'], c: new Uint8Array([1, 2, 3]) }));
  assert.equal(v.a, 'نص عربي');
  assert.deepEqual(v.b, [1, 'x']);
  assert.deepEqual([...v.c], [1, 2, 3]);
});

test('webarchive: the portal page inside a Safari archive imports like the .mhtml', () => {
  const page = webArchiveHtml(archive);
  assert.equal(page, html);
  const { document } = parseHTML(page);
  const r = parsePortal(document);
  assert.equal(r.ok, true);
  assert.equal(r.courses.length, 8);
  assert.equal(r.counts.sections, 60);
});

test('webarchive: an archive without a main page returns empty text', () => {
  assert.equal(webArchiveHtml(bplist({ Other: 'x' })), '');
});
