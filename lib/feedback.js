// Feedback from students (the «ملاحظة» button on every page) and the owner's replies.
// Shared by functions/api/feedback.js (students) and functions/api/stats/[[path]].js (the owner).
//
// What is kept: the section and reason picked from fixed lists, the optional text, the page it was
// sent from, the language, the kind of device (phone, tablet or computer) and the browser's random
// id (`anon`, the same one track.js makes), so the owner's reply reaches that browser on its next
// visit. No name, student number, IP address or browser details.
//
// Every field is checked here, on the server: lists are matched exactly, text is cleaned and has a
// hard length limit, and anything else in the request is ignored. Text is only ever shown with
// textContent (never as HTML), on the student's side and in the dashboard.
import { withTables, ANON_RE } from './db.js';

export const SECTIONS = ['site', 'home', 'import', 'plan', 'results', 'data', 'donate', 'other'];
export const REASONS = ['bug', 'import', 'wrong', 'slow', 'design', 'idea', 'thanks', 'other'];
export const KINDS = ['phone', 'tablet', 'computer', ''];
export const MAX_TEXT = 1000;
export const MAX_REPLY = 1000;
export const MAX_BODY = 8 * 1024;
// Kept on the server (in D1), so they hold across Cloudflare's copies of the function.
export const PER_HOUR = 5, PER_DAY = 15, ALL_PER_DAY = 2000;

const H = 3600e3;
const PAGE_RE = /^\/[a-z/-]{0,30}$/;

export const FEEDBACK_TABLE = `CREATE TABLE IF NOT EXISTS feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT, anon TEXT NOT NULL, section TEXT NOT NULL, reason TEXT NOT NULL,
  text TEXT NOT NULL DEFAULT '', page TEXT NOT NULL DEFAULT '/', lang TEXT NOT NULL DEFAULT 'ar',
  mode TEXT NOT NULL DEFAULT 'real', kind TEXT NOT NULL DEFAULT '', ts INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'new', reply TEXT NOT NULL DEFAULT '', reply_ts INTEGER, seen_ts INTEGER)`;
const INDEXES = [
  'CREATE INDEX IF NOT EXISTS feedback_anon ON feedback (anon, ts)',
  'CREATE INDEX IF NOT EXISTS feedback_ts ON feedback (ts)',
];

const ready = new WeakMap();
export function ensureFeedback(DB) {
  if (!ready.has(DB)) {
    ready.set(DB, DB.batch([FEEDBACK_TABLE, ...INDEXES].map((s) => DB.prepare(s))).catch((e) => { ready.delete(DB); throw e; }));
  }
  return ready.get(DB);
}
// The devices table (college and major in the dashboard) comes from lib/db.js.
export async function withFeedback(DB, fn) {
  await ensureFeedback(DB);
  try { return await fn(); } catch (e) {
    if (!/no such table/i.test(String(e?.message || e))) throw e;
    ready.delete(DB);
    await ensureFeedback(DB);
    return withTables(DB, fn);
  }
}

// Control characters, invisible characters and direction-override characters (they can make text read
// differently from what it is) are removed; line ends are kept, at most one empty line in a row.
const STRIP = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u00AD\u061C\u180E\u200B\u202A-\u202E\u2060-\u206F\uFEFF\uFFF9-\uFFFB]/g;
export function cleanText(v, max) {
  if (v == null) return '';
  if (typeof v !== 'string') return null;
  if (v.length > max * 4) return null;
  const s = v.normalize('NFC').replace(/\r\n?/g, '\n').replace(/\t/g, ' ').replace(STRIP, '')
    .replace(/[   - 　]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return [...s].length > max ? null : s;
}

// A student's feedback, checked. Returns { ok: true, value } or { ok: false, error }.
export function checkFeedback(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false, error: 'body' };
  const anon = typeof body.anon === 'string' && ANON_RE.test(body.anon) ? body.anon : '';
  if (!anon) return { ok: false, error: 'anon' };
  if (!SECTIONS.includes(body.section)) return { ok: false, error: 'section' };
  if (!REASONS.includes(body.reason)) return { ok: false, error: 'reason' };
  const text = cleanText(body.text, MAX_TEXT);
  if (text === null) return { ok: false, error: 'text' };
  // «Other» says nothing by itself: it needs a few words.
  if ((body.reason === 'other' || body.section === 'other') && [...text].length < 3) return { ok: false, error: 'text-needed' };
  const page = typeof body.page === 'string' && PAGE_RE.test(body.page) ? body.page : '/';
  const lang = body.lang === 'en' ? 'en' : 'ar';
  const mode = ['real', 'sample', 'demo'].includes(body.mode) ? body.mode : 'real';
  const kind = KINDS.includes(body.kind) ? body.kind : '';
  return { ok: true, value: { anon, section: body.section, reason: body.reason, text, page, lang, mode, kind } };
}

// Saves it unless this browser sent too many, or the very same words in the last day.
// Returns 'saved', 'same' (already have it: the student still sees «thank you») or 'limit'.
export async function saveFeedback(DB, f, now = Date.now()) {
  return withFeedback(DB, async () => {
    const r = await DB.prepare(`SELECT
        SUM(CASE WHEN anon = ?1 AND ts > ?2 THEN 1 ELSE 0 END) AS hour,
        SUM(CASE WHEN anon = ?1 THEN 1 ELSE 0 END) AS day,
        COUNT(*) AS everyone,
        SUM(CASE WHEN anon = ?1 AND section = ?4 AND reason = ?5 AND text = ?6 THEN 1 ELSE 0 END) AS same
      FROM feedback WHERE ts > ?3`).bind(f.anon, now - H, now - 24 * H, f.section, f.reason, f.text).first();
    if ((r?.same || 0) > 0) return 'same';
    if ((r?.hour || 0) >= PER_HOUR || (r?.day || 0) >= PER_DAY || (r?.everyone || 0) >= ALL_PER_DAY) return 'limit';
    await DB.prepare('INSERT INTO feedback (anon, section, reason, text, page, lang, mode, kind, ts) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)')
      .bind(f.anon, f.section, f.reason, f.text, f.page, f.lang, f.mode, f.kind, now).run();
    return 'saved';
  });
}

// The owner's replies this browser has not seen yet (at most 5, newest first).
export async function inbox(DB, anon) {
  return withFeedback(DB, async () => {
    const { results = [] } = await DB.prepare(`SELECT id, section, reason, text, reply, reply_ts FROM feedback
      WHERE anon = ?1 AND reply != '' AND (seen_ts IS NULL OR seen_ts < reply_ts) ORDER BY reply_ts DESC LIMIT 5`).bind(anon).all();
    return results.map((x) => ({ id: x.id, section: x.section, reason: x.reason, text: x.text, reply: x.reply, at: x.reply_ts }));
  });
}

// The student closed the reply: only their own rows can be marked.
export async function markSeen(DB, anon, ids, now = Date.now()) {
  const list = (Array.isArray(ids) ? ids : []).filter((x) => Number.isSafeInteger(x) && x > 0).slice(0, 5);
  if (!list.length) return 0;
  return withFeedback(DB, async () => {
    const r = await DB.prepare(`UPDATE feedback SET seen_ts = ?2 WHERE anon = ?1 AND id IN (${list.map((_, i) => '?' + (i + 3)).join(', ')})`)
      .bind(anon, now, ...list).run();
    return r?.meta?.changes ?? list.length;
  });
}

// ---------- the owner's side (dashboard) ----------
export const STATUSES = ['new', 'done'];
const LIST_MAX = 300;

// The latest feedback, with the sender's college and major when known. The browser id never
// leaves the server: the dashboard sees the row's number, and a short label to tell browsers apart.
export async function listFeedback(DB, { status = '' } = {}) {
  return withFeedback(DB, async () => {
    const where = STATUSES.includes(status) ? 'WHERE f.status = ?1' : (status === 'replied' ? "WHERE f.reply != ''" : '');
    const sql = `SELECT f.id, f.anon, f.section, f.reason, f.text, f.page, f.lang, f.mode, f.kind, f.ts, f.status, f.reply, f.reply_ts, f.seen_ts,
        d.college, d.major, d.campus
      FROM feedback f LEFT JOIN devices d ON d.anon = f.anon ${where} ORDER BY f.ts DESC LIMIT ${LIST_MAX}`;
    const stmt = DB.prepare(sql);
    let rows;
    try {
      ({ results: rows = [] } = await (where.includes('?1') ? stmt.bind(status) : stmt).all());
    } catch (e) {
      if (!/no such table: devices/i.test(String(e?.message || e))) throw e;
      const plain = DB.prepare(sql.replace(/,\s*d\.college, d\.major, d\.campus/, '').replace(/LEFT JOIN devices d ON d\.anon = f\.anon /, ''));
      ({ results: rows = [] } = await (where.includes('?1') ? plain.bind(status) : plain).all());
    }
    const counts = await DB.prepare(`SELECT COUNT(*) AS total, SUM(status = 'new') AS fresh, SUM(reply != '') AS replied FROM feedback`).first();
    const labels = new Map();
    const items = rows.map((r) => {
      if (!labels.has(r.anon)) labels.set(r.anon, labels.size + 1);
      const { anon, ...rest } = r;
      return { ...rest, sender: labels.get(anon), college: r.college ?? null, major: r.major ?? null, campus: r.campus ?? null };
    });
    const sent = new Map();
    for (const r of rows) sent.set(r.anon, (sent.get(r.anon) || 0) + 1);
    for (const [i, r] of rows.entries()) items[i].fromSender = sent.get(r.anon);
    return { items, counts: { total: counts?.total || 0, fresh: counts?.fresh || 0, replied: counts?.replied || 0 } };
  });
}

// One change from the dashboard: { id, reply } and/or { id, status }. Checked like the students' input.
export function checkUpdate(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const id = body.id;
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const out = { id };
  if ('reply' in body) {
    const reply = cleanText(body.reply, MAX_REPLY);
    if (reply === null) return null;
    out.reply = reply;
  }
  if ('status' in body) {
    if (!STATUSES.includes(body.status)) return null;
    out.status = body.status;
  }
  return 'reply' in out || 'status' in out ? out : null;
}

export async function updateFeedback(DB, u, now = Date.now()) {
  return withFeedback(DB, async () => {
    const sets = [], args = [u.id];
    // A new or changed reply shows again to the student; an empty reply takes it back.
    if ('reply' in u) { args.push(u.reply, u.reply ? now : null); sets.push(`reply = ?${args.length - 1}`, `reply_ts = ?${args.length}`, 'seen_ts = NULL'); }
    if ('status' in u) { args.push(u.status); sets.push(`status = ?${args.length}`); }
    else if (u.reply) sets.push("status = 'done'");
    const r = await DB.prepare(`UPDATE feedback SET ${sets.join(', ')} WHERE id = ?1`).bind(...args).run();
    return (r?.meta?.changes ?? 1) > 0;
  });
}
