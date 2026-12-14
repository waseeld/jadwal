// POST /api/feedback: the «ملاحظة» form on every page (see lib/feedback.js for what is kept).
//   { do: 'send', anon, section, reason, text, page, lang, mode, kind, token }  sends one feedback
//   { do: 'inbox', anon }                                                       the owner's new replies to this browser
//   { do: 'seen', anon, ids }                                                   the student read them
// Every request: same-site only (Origin), JSON only, small bodies, rate limits per browser id and
// per IP address (lib/guard.js), and for sending: a fresh Cloudflare Turnstile token (one per
// feedback, checked with Cloudflare) plus per-browser limits kept in the database.
import { allowed, clientIp, turnstileOn, verifyTurnstile } from '../../lib/guard.js';
import { ANON_RE } from '../../lib/db.js';
import { MAX_BODY, checkFeedback, saveFeedback, inbox, markSeen } from '../../lib/feedback.js';

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
const no = (error, status) => json({ ok: false, error }, status);
// Per minute. Sending is rare (a person writes one note), reading replies happens once a visit.
const SEND_LIMITS = { device: 3, ip: 30 };
const READ_LIMITS = { device: 6, ip: 300 };

// The body, read only up to max bytes (a body without a length header could be any size).
async function readCapped(request, max) {
  if (!request.body) return '';
  const reader = request.body.getReader();
  const parts = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.byteLength;
    if (n > max) { try { await reader.cancel(); } catch { /* gone */ } return null; }
    parts.push(value);
  }
  const all = new Uint8Array(n);
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.byteLength; }
  return new TextDecoder().decode(all);
}

export async function onRequest({ request, env }) {
  if (request.method !== 'POST') return no('method', 405);
  // Only the site itself: a browser always sends Origin with a POST from a page.
  const origin = request.headers.get('origin');
  if (!origin || origin !== new URL(request.url).origin) return no('origin', 403);
  if (!/^application\/json\b/i.test(request.headers.get('content-type') || '')) return no('type', 415);
  const size = Number(request.headers.get('content-length') || 0);
  if (size > MAX_BODY) return no('size', 413);
  const text = await readCapped(request, MAX_BODY);
  if (text === null) return no('size', 413);
  let body;
  try { body = JSON.parse(text); } catch { return no('json', 400); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return no('body', 400);
  if (!env.DB) return no('unavailable', 503);

  try {
    if (body.do === 'inbox' || body.do === 'seen') {
      const anon = typeof body.anon === 'string' && ANON_RE.test(body.anon) ? body.anon : '';
      if (!anon) return no('anon', 400);
      if (!allowed('fb-read', request, anon, Date.now(), READ_LIMITS)) return no('limit', 429);
      if (body.do === 'inbox') return json({ ok: true, replies: await inbox(env.DB, anon) });
      await markSeen(env.DB, anon, body.ids);
      return json({ ok: true });
    }
    if (body.do !== 'send') return no('do', 400);
    const c = checkFeedback(body);
    if (!c.ok) return no(c.error, 400);
    if (!allowed('fb-send', request, c.value.anon, Date.now(), SEND_LIMITS)) return no('limit', 429);
    if (turnstileOn(env) && !(await verifyTurnstile(env.TURNSTILE_SECRET, body.token, clientIp(request)))) return no('check', 403);
    const out = await saveFeedback(env.DB, c.value);
    if (out === 'limit') return no('limit', 429);
    return json({ ok: true });
  } catch (e) {
    console.error('POST /api/feedback', e); // details to the logs only
    return no('unavailable', 500);
  }
}
