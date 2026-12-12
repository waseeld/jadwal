// Pages, clicks and time on each page, sent by public/track.js in small batches. Kept per random
// browser id and visit; no name, student number, IP address or device details.
import { ensureTables, dayOf, ANON_RE } from '../../lib/db.js';

const MAX_BODY = 64 * 1024;
const MAX_EVENTS = 100;
const TYPES = new Set(['view', 'time', 'click', 'import', 'search']);
const MODES = new Set(['real', 'demo', 'sample']);
const ID_RE = /^[0-9a-z|-]{1,60}$/i;
const PAGE_RE = /^\/[a-z/-]{0,30}$/;

const str = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const int = (v, max) => (Number.isInteger(v) && v >= 0 && v <= max ? v : null);

// Keeps only known, checked fields. Times come from the browser's clock and are moved onto the
// server's clock (the browser says what its clock read when it sent them).
export function cleanEvents(body, serverNow) {
  if (!body || typeof body !== 'object' || !ANON_RE.test(String(body.anon)) || !MODES.has(body.mode)
    || !Array.isArray(body.events) || body.events.length > MAX_EVENTS || !Number.isFinite(body.now)) return null;
  const shift = serverNow - body.now;
  const out = [];
  for (const e of body.events) {
    if (!e || !TYPES.has(e.type) || !Number.isFinite(e.at)) continue;
    const visit = String(e.visit || '').split('|')[0];
    const page = str(e.page, 30) || '/';
    if (!ID_RE.test(visit) || !PAGE_RE.test(page)) continue;
    const ts = Math.round(Math.min(serverNow, Math.max(serverNow - 7 * 864e5, e.at + shift)));
    out.push({ visit, ts, type: e.type, page, target: str(e.target, 60), n: int(e.n, 1e6), ms: int(e.ms, 864e5) });
  }
  return { anon: body.anon, mode: body.mode, events: out };
}

export async function onRequestPost({ request, env }) {
  const nothing = new Response(null, { status: 204 });
  if (!env.DB) return nothing;
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return new Response(null, { status: 403 });
  const text = await request.text();
  if (text.length > MAX_BODY) return new Response(null, { status: 413 });
  let body;
  try { body = JSON.parse(text); } catch { return new Response(null, { status: 400 }); }
  const clean = cleanEvents(body, Date.now());
  if (!clean) return new Response(null, { status: 400 });
  if (!clean.events.length) return nothing;
  await ensureTables(env.DB);
  const ins = env.DB.prepare(`INSERT INTO events (anon, visit, mode, ts, day, type, page, target, n, ms)
    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)`);
  await env.DB.batch(clean.events.map((e) => ins.bind(clean.anon, e.visit, clean.mode, e.ts, dayOf(e.ts), e.type, e.page, e.target, e.n, e.ms)));
  return nothing;
}
