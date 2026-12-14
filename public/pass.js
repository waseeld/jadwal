// The pass that lets this browser's imports and usage numbers be saved (see lib/guard.js).
// Once every 12 hours the browser solves Cloudflare Turnstile, invisibly (no puzzle for the student
// in nearly every case), and /api/pass gives back a signed pass. If any of this fails, the data is
// simply not sent: nothing here ever blocks the student's import or schedule.

const STORE = 'jadwal.pass';
const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let siteKey = '';
let known = false; // config.json read (until then there is no pass, not even "off")
let markKnown;
const keyKnown = new Promise((r) => { markKnown = r; });
let pending = null;
let script = null;

// The Turnstile site key from config.json ('' = Turnstile is off: writes go without a pass).
export function setPassKey(k) {
  siteKey = typeof k === 'string' && /^[\w-]{10,100}$/.test(k) ? k : '';
  known = true;
  markKnown();
}

const load = () => { try { return JSON.parse(localStorage.getItem(STORE) || 'null'); } catch { return null; } };
const keep = (v) => { try { localStorage.setItem(STORE, JSON.stringify(v)); } catch { /* private mode */ } };

// A pass good for at least another minute, right now (for the page closing): a string, '' when
// Turnstile is off, or null when there is none yet.
export function readyPass(anon) {
  if (!known) return null;
  if (!siteKey) return '';
  const p = load();
  return p && p.anon === anon && typeof p.pass === 'string' && p.exp - Date.now() > 60 * 1000 ? p.pass : null;
}

// A pass, made if needed: a string ('' when Turnstile is off), or null when it could not be made.
export async function getPass(anon) {
  await keyKnown;
  const now = readyPass(anon);
  if (now !== null) return now;
  pending ||= makePass(anon).catch(() => null).finally(() => { pending = null; });
  return pending;
}

function loadScript() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  script ||= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = SCRIPT; s.async = true; s.defer = true;
    s.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error('no turnstile')));
    s.onerror = () => { script = null; reject(new Error('turnstile did not load')); };
    document.head.append(s);
  });
  return script;
}

// Turnstile's token: invisible; a small box shows only in the rare case Cloudflare wants a click.
async function token(action = 'write') {
  const ts = await loadScript();
  const box = document.createElement('div');
  box.className = 'ts-box';
  box.setAttribute('data-no-track', '');
  document.body.append(box);
  let id;
  try {
    return await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('turnstile timeout')), 60 * 1000);
      const done = (fn) => (v) => { clearTimeout(timer); fn(v); };
      id = ts.render(box, { sitekey: siteKey, action, appearance: 'interaction-only', callback: done(resolve),
        'error-callback': done(() => reject(new Error('turnstile error'))), 'expired-callback': done(() => reject(new Error('turnstile expired'))) });
    });
  } finally {
    try { if (id !== undefined) ts.remove(id); } catch { /* gone */ }
    box.remove();
  }
}

// A fresh Turnstile token for one action (the feedback form sends one with every note):
// '' while Turnstile is off. Throws when the check could not be done.
export async function freshToken(action) {
  await keyKnown;
  if (!siteKey) return '';
  return token(action);
}

async function makePass(anon) {
  if (!siteKey) return '';
  const t = await token();
  const r = await fetch('/api/pass', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ anon, token: t }) });
  if (!r.ok) return null;
  const out = await r.json();
  if (out.off) { keep({ anon, pass: '', exp: Date.now() + 60 * 60 * 1000 }); return ''; }
  if (typeof out.pass !== 'string' || !Number.isFinite(out.exp)) return null;
  keep({ anon, pass: out.pass, exp: out.exp });
  return out.pass;
}
