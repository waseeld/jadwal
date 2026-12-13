// How Jadwal is used: pages seen and the time on each, clicks, and visits. Nothing personal:
// a random id made on this browser (not tied to the student's name or number), a visit id, the
// page, what was clicked (the button's own words or link), and times. Kept here and sent as one
// batch when the page is hidden or closed, or every 5 minutes, whichever comes first (one database
// write per batch). Every batch carries this browser's random id, so all its visits stay together.
// If sending fails, nothing changes for the student. Batches carry the Turnstile pass (pass.js);
// without one the batch waits for the next send, and is dropped if the page closes first.
import { getPass, readyPass } from './pass.js';

const ANON = 'jadwal.anon', VISIT = 'jadwal.visit', GAP = 30 * 60 * 1000, BATCH = 200;
const rnd = () => (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now());
const store = (s, k, make) => { try { let v = s.getItem(k); if (!v) { v = make(); s.setItem(k, v); } return v; } catch { return make(); } };

export const anonId = () => store(localStorage, ANON, rnd);

// A visit ends after 30 minutes with nothing done.
function visitId() {
  try {
    const now = Date.now();
    const [id, last] = (sessionStorage.getItem(VISIT) || '').split('|');
    const v = id && now - Number(last) < GAP ? id : rnd();
    sessionStorage.setItem(VISIT, v + '|' + now);
    return v;
  } catch { return 'x'; }
}

let mode = 'real', queue = [], page = null, shownAt = 0, shownMs = 0;
const pageNow = () => (location.hash.slice(1) || '/').split('?')[0] || '/';
const clip = (s, n = 60) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

export function track(type, target = '', n = null, ms = null) {
  queue.push({ at: Date.now(), visit: visitId(), type, page: page || pageNow(), target: clip(target), n, ms });
  if (queue.length >= BATCH) flush();
}

function flush(leaving = false) {
  if (!queue.length) return;
  const anon = anonId();
  const send = (pass) => {
    if (pass === null || !queue.length) return;
    const body = JSON.stringify({ anon, mode, now: Date.now(), pass, events: queue.splice(0, BATCH) });
    try {
      if (leaving && navigator.sendBeacon) navigator.sendBeacon('/api/events', new Blob([body], { type: 'application/json' }));
      else fetch('/api/events', { method: 'POST', headers: { 'content-type': 'application/json' }, keepalive: true, body }).catch(() => {});
    } catch { /* never in the student's way */ }
  };
  // Closing: only a pass already in hand can go (there is no time to make one).
  if (leaving) return send(readyPass(anon));
  getPass(anon).then(send, () => {});
}

// Time on a page counts only while the page is on screen.
const pause = () => { if (shownAt) { shownMs += Date.now() - shownAt; shownAt = 0; } };
const resume = () => { if (!shownAt && document.visibilityState === 'visible') shownAt = Date.now(); };
// The time so far on this page is sent as a 'time' event (a page left and come back to adds more).
function leavePage() {
  if (!page) return;
  pause();
  if (shownMs > 0) track('time', '', null, Math.min(shownMs, 6 * 60 * 60 * 1000));
  shownMs = 0;
}
function onPage() {
  const p = pageNow();
  if (p === page) return;
  leavePage();
  page = p; shownMs = 0; shownAt = 0; resume();
  track('view');
}

// What a click was on, in words a person can read later.
function label(el) {
  if (el.dataset.track) return el.dataset.track;
  const href = el.getAttribute('href');
  if (href && href.startsWith('#')) return 'link ' + href.split('?')[0];
  if (href) { try { return 'out ' + new URL(href, location.href).hostname; } catch { return 'out'; } }
  return clip(el.getAttribute('aria-label') || el.textContent || el.getAttribute('title') || el.className, 40) || el.tagName.toLowerCase();
}

export function startTracking(m) {
  mode = m;
  try { if (navigator.webdriver) return; } catch { /* fine */ }
  onPage();
  window.addEventListener('hashchange', onPage);
  document.addEventListener('click', (e) => {
    const el = e.target.closest?.('a, button, summary, select, [role="button"], input[type="checkbox"], input[type="radio"]');
    if (el && !el.closest('[data-no-track]')) track('click', label(el));
  }, true);
  const away = () => { leavePage(); flush(true); };
  document.addEventListener('visibilitychange', () => (document.visibilityState === 'hidden' ? away() : resume()));
  window.addEventListener('pagehide', away);
  setInterval(() => flush(), 5 * 60 * 1000);
}
