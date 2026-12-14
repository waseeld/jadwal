// Protection for the endpoints that write to the database (/api/sections, /api/events).
// Everything here only decides whether a request is SAVED. A refused request never gets in the
// student's way: the site sends in the background and ignores the answer.
//
// 1. Rate limits, kept in the function's memory (no database writes, so they cost nothing on the
//    free plan): 5 requests a minute per browser id and 500 a minute per IP address (a university
//    network can put 1000+ students behind one address, so the IP limit is only for floods).
//    Memory is per Cloudflare worker copy, so this is a brake, not an exact count.
// 2. Cloudflare Turnstile: once in a while the browser solves an invisible Turnstile check and
//    /api/pass gives it a signed pass for its browser id, good for 12 hours. Writes without a valid
//    pass are not saved. Off until the TURNSTILE_SECRET secret is set on the Pages project.

const MINUTE = 60 * 1000;
export const LIMITS = { device: 5, ip: 500 };
export const PASS_HOURS = 12;

// ---------- rate limits ----------
const hits = new Map(); // key -> { start, n }
export function resetLimits() { hits.clear(); }

// true when this key is still under max requests in the current minute.
export function underLimit(key, max, now = Date.now()) {
  if (hits.size > 20000) for (const [k, v] of hits) if (now - v.start >= MINUTE) hits.delete(k);
  const h = hits.get(key);
  if (!h || now - h.start >= MINUTE) { hits.set(key, { start: now, n: 1 }); return true; }
  h.n += 1;
  return h.n <= max;
}

export const clientIp = (request) => request.headers.get('cf-connecting-ip') || 'unknown';

// One endpoint's limits for one request: the browser id and the IP address.
// limits: { device, ip } per minute, LIMITS unless the endpoint has its own (the feedback form).
export function allowed(endpoint, request, anon, now = Date.now(), limits = LIMITS) {
  const ipOk = underLimit(`${endpoint}|ip|${clientIp(request)}`, limits.ip, now);
  const devOk = !anon || underLimit(`${endpoint}|dev|${anon}`, limits.device, now);
  return ipOk && devOk;
}

// ---------- the signed pass ----------
const enc = new TextEncoder();
const hex = (buf) => Array.from(new Uint8Array(buf), (x) => x.toString(16).padStart(2, '0')).join('');
async function sign(secret, text) {
  const key = await crypto.subtle.importKey('raw', enc.encode('jadwal-pass-v1|' + secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(text)));
}

export const turnstileOn = (env) => typeof env?.TURNSTILE_SECRET === 'string' && env.TURNSTILE_SECRET.length > 0;

export async function makePass(secret, anon, now = Date.now()) {
  const exp = now + PASS_HOURS * 60 * MINUTE;
  return { pass: `${exp}.${await sign(secret, `${anon}|${exp}`)}`, exp };
}

// Constant-time compare of two hex strings.
function same(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export async function checkPass(secret, anon, pass, now = Date.now()) {
  const m = /^(\d{13})\.([0-9a-f]{64})$/.exec(typeof pass === 'string' ? pass : '');
  if (!m || !anon || Number(m[1]) < now || Number(m[1]) > now + PASS_HOURS * 60 * MINUTE + MINUTE) return false;
  return same(m[2], await sign(secret, `${anon}|${m[1]}`));
}

// The write may be saved: Turnstile is off, or the pass is good for this browser id.
export async function passOk(env, anon, pass) {
  if (!turnstileOn(env)) return true;
  try { return await checkPass(env.TURNSTILE_SECRET, anon, pass); } catch { return false; }
}

// ---------- Turnstile ----------
export const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
export async function verifyTurnstile(secret, token, ip) {
  if (typeof token !== 'string' || !token || token.length > 2048) return false;
  const form = new FormData();
  form.append('secret', secret);
  form.append('response', token);
  if (ip && ip !== 'unknown') form.append('remoteip', ip);
  try {
    const r = await fetch(SITEVERIFY, { method: 'POST', body: form });
    const out = await r.json();
    return out?.success === true;
  } catch (e) {
    console.error('turnstile siteverify failed', e);
    return false;
  }
}

// The same answer for every refused write (the site ignores it anyway).
export const refused = (status = 204) => new Response(null, { status });
