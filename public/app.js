// Jadwal web app. Plain JavaScript, no framework.
// Untrusted text (from the portal) is only ever set with textContent.
import { STR } from './i18n.js';
import { LUNCH_WINDOWS, busyDays, expandBusy } from './engine/time.js';
import { solveOnDevice } from './engine/run.js';
import { readPage } from './import/read.js';
import { exportPng, exportPdf, exportIcs } from './export.js';
import { translateCourse } from './glossary.js';
import { logo, drawLogo } from './logo.js';
import { GUIDE_STEPS, GUIDE_SPEED } from './guide-steps.js';
import { startTracking, track, anonId } from './track.js';
import { setPassKey, getPass } from './pass.js';
import { checkReplies, openFeedback } from './feedback.js';
import { handshakeCanvas } from './handshake.js';
import { IS_DEMO, DEMO_STR, loadIndex, loadMajor, toImport, IS_SAMPLE, SAMPLE_PATH, REAL_IMPORT, loadSample } from './demo-mode.js';

// The demo site (example data) uses its own words for a few lines.
if (IS_DEMO) for (const l of Object.keys(DEMO_STR)) Object.assign(STR[l], DEMO_STR[l]);

// ---------- state ----------
// The sample-data demo (/demo) keeps its own copy, so it never touches the visitor's real courses.
const KEY = IS_DEMO ? 'jadwal.demo.v1' : IS_SAMPLE ? 'jadwal.sample.v1' : 'jadwal.v1';
// The logo goes to the home page: in the sample demo, the real site's home page.
const HOME = IS_SAMPLE ? '/' : '#/';
const blankPrefs = () => ({
  modes: {}, minHours: 12, maxHours: 20, includeClosed: false, unlink: false,
  lockedSections: {}, lockedTeachers: {}, blockedTeachers: [], excludedSections: {}, busy: [],
  offDays: [], preferOffDays: [],
  lunch: { on: false, slot: 'before', minutes: 30 },
  // Ismail's order (2026-11-25), the same on the main site and the demo.
  order: ['daysOff', 'gaps', 'hours', 'finishEarly', 'startLate'],
});
const state = Object.assign({ lang: 'ar', imported: null, prefs: blankPrefs(), result: null, donateOff: false, demo: { major: null, loaded: null } },
  JSON.parse(localStorage.getItem(KEY) || '{}'));
state.prefs = Object.assign(blankPrefs(), state.prefs);
if (!Array.isArray(state.prefs.offDays)) state.prefs.offDays = [];
if (!Array.isArray(state.prefs.preferOffDays)) state.prefs.preferOffDays = [];
// Wishes saved before the hours range: one exact number becomes the range's top, and the new goal
// "more hours" goes third, like the default.
if (Number.isInteger(state.prefs.targetHours) && !state.prefs.rangeSet) { state.prefs.maxHours = state.prefs.targetHours; state.prefs.minHours = Math.min(state.prefs.minHours, state.prefs.targetHours); }
delete state.prefs.targetHours;
state.prefs.rangeSet = true;
if (!state.prefs.order.includes('hours')) state.prefs.order.splice(2, 0, 'hours');
// The first default (more hours first) was changed by Ismail on 2026-11-25: an untouched old default
// becomes the new one; an order the student moved by hand is kept.
if (state.prefs.order.join() === 'hours,daysOff,gaps,finishEarly,startLate') state.prefs.order = blankPrefs().order;
// Left over from the paid version (codes, devices, waiting transfers): Jadwal is free now.
for (const k of ['code', 'device', 'importId', 'info', 'pending', 'codeExpires', 'teaser']) delete state[k];
// The student key is no longer kept in the browser (it only goes out with the import that read it).
if (state.imported) delete state.imported.sk;
const save = () => localStorage.setItem(KEY, JSON.stringify(state));
save();

let siteConfig = { portalOrigins: ['https://eduportal.iu.edu.sa'], accounts: [], community: '', whatsapp: '', registration: 'soon' };
// Where students reach us: the WhatsApp community when there is one, else a WhatsApp number, else nothing.
const contactHref = () => siteConfig.community || (siteConfig.whatsapp ? `https://wa.me/${siteConfig.whatsapp}` : '');
// Site settings (term, donation accounts, WhatsApp): a static file made by the build from
// site.config.json. The demo site has none.
const configReady = IS_DEMO ? Promise.resolve() : fetch('/config.json').then((r) => r.json()).then((c) => { siteConfig = { ...siteConfig, ...c }; }).catch(() => {});
// The Turnstile site key, for the pass that lets imports and usage numbers be saved (pass.js).
configReady.then(() => setPassKey(siteConfig.turnstileSiteKey || ''));

const T = () => STR[state.lang];
// Course title in the current language: English when every word is known, else the portal's Arabic title.
const cname = (c) => (state.lang === 'en' ? translateCourse(c.name) || c.name : c.name);

// ---------- tiny DOM helper ----------
// Handlers live on el._on and run through one listener per event type on the
// document. That lets morph() keep the old (live) element and just take the
// newest handlers, so CSS transitions can play between states.
const delegated = new Set();
function delegate(type) {
  if (delegated.has(type)) return;
  delegated.add(type);
  document.addEventListener(type, (e) => {
    for (let n = e.target; n && n !== document; n = n.parentNode) {
      const fn = n._on && n._on[type];
      if (fn) { fn.call(n, e, n); if (e.cancelBubble) return; }
    }
  });
}
// Ismail's rule: the site shows only 0-9, never Arabic-Indic digits (٠-٩ or ۰-۹), even in text
// that comes from the portal (course names, rooms, teachers). Every text node goes through here.
const latinDigits = (s) => s.replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) % 16));
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) { (el._on ||= {})[k.slice(2)] = v; delegate(k.slice(2)); }
    else if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) {
    if (kid === null || kid === undefined || kid === false) continue;
    if (typeof kid === 'function') { console.error('h(): a text was a function, not shown', kid); continue; }
    el.append(kid instanceof Node ? kid : document.createTextNode(latinDigits(String(kid))));
  }
  return el;
}
const fmt = (min) => {
  let hh = Math.floor(min / 60); const mm = String(min % 60).padStart(2, '0');
  const pm = hh >= 12; if (hh > 12) hh -= 12; if (hh === 0) hh = 12;
  return state.lang === 'ar' ? `${hh}:${mm} ${pm ? 'م' : 'ص'}` : `${hh}:${mm} ${pm ? 'PM' : 'AM'}`;
};
function fmtRange(a, b) {
  const one = (min) => { let hh = Math.floor(min / 60); const mm = String(min % 60).padStart(2, '0'); if (hh > 12) hh -= 12; if (hh === 0) hh = 12; return `${hh}:${mm}`; };
  const mark = (min) => (min >= 720 ? (state.lang === 'ar' ? 'م' : 'PM') : (state.lang === 'ar' ? 'ص' : 'AM'));
  // LRI … PDI (⁦ … ⁩) keeps "8:00–9:50" in reading order inside Arabic text.
  return mark(a) === mark(b) ? `⁦${one(a)}–${one(b)}⁩ ${mark(b)}` : `⁦${one(a)} ${mark(a)} – ${one(b)} ${mark(b)}⁩`;
}
function toast(text) {
  const t = h('div', { class: 'toast', role: 'status' }, text);
  document.body.append(t);
  setTimeout(() => { t.classList.add('is-hiding'); setTimeout(() => t.remove(), 360); }, 2600);
}

// ---------- icons (one stroke set) ----------
const ICONS = {
  import: 'M12 4v11m0 0-4-4m4 4 4-4M5 19h14',
  plan: 'M5 7h14M5 12h9M5 17h6',
  results: 'M5 20V9a7 7 0 0 1 14 0v11M5 20h14M12 20v-6',
  data: 'M4 5h16v14H4zM4 10h16M10 10v9',
  heart: 'M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z',
  pin: 'M9 4h6M10 4v5l-3 4h10l-3-4V4M12 13v7',
  teacher: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20c0-3.3 2.7-6 6-6 1.6 0 3 .6 4.1 1.6M15 17.5l2 2 4-4.5',
  ban: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM5.6 5.6l12.8 12.8',
  grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
  up: 'm6 15 6-6 6 6', down: 'm6 9 6 6 6-6', check: 'm5 12 5 5 9-10', close: 'M6 6l12 12M18 6 6 18',
  pause: 'M9 6v12M15 6v12', play: 'M8 5.5v13l11-6.5z',
  back: 'M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
  prev: 'm9 6 6 6-6 6', next: 'm15 6-6 6 6 6', lock: 'M7 11V8a5 5 0 0 1 10 0v3M6 11h12v9H6z',
  book: 'M5 5.5A2.5 2.5 0 0 1 7.5 3H19v15H7.5A2.5 2.5 0 0 0 5 20.5zM5 20.5A2.5 2.5 0 0 1 7.5 18H19v3H7.5',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3.5 2',
  sort: 'M7 4v16M4 17l3 3 3-3M13 6h7M13 12h5M13 18h3',
  cup: 'M5 9h11v4a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5zM16 10h1.5a2.5 2.5 0 0 1 0 5H16M8 3.5v2.5M11 3.5v2.5',
  cal: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  staff: 'M12 3 4 7l8 4 8-4zM7 9v5c0 1.7 2.2 3 5 3s5-1.3 5-3V9',
  copy: 'M9 9h10v11H9zM5 15V4h10',
  sum: 'M4 18h16M7 18V11M12 18V6M17 18v-4',
  chat: 'M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-7l-4.5 3.5V16H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM8.5 9.5h7M8.5 12.5h4',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3.5 9h17M3.5 15h17M12 3c-2.6 2.5-3.9 5.5-3.9 9s1.3 6.5 3.9 9M12 3c2.6 2.5 3.9 5.5 3.9 9s-1.3 6.5-3.9 9',
};
const SVGNS = 'http://www.w3.org/2000/svg';
// The language button: on hover a globe rolls in from the right and settles over the word.
const langButton = (onclick) => h('button', { class: 'lang', onclick, lang: state.lang === 'ar' ? 'en' : 'ar' },
  h('span', { class: 'lang-txt' }, T().langSwitch), h('span', { class: 'lang-globe', 'aria-hidden': 'true' }, icon('globe')));
function icon(name, cls = 'ic') {
  const s = document.createElementNS(SVGNS, 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', cls); s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(SVGNS, 'path'); p.setAttribute('d', ICONS[name]); s.append(p);
  return s;
}
// The arcade: the week as five arches; a day off is an open, filled arch.
function arcade(offDays, cls = 'arcade') {
  const t = T();
  return h('div', { class: cls, 'aria-hidden': 'true' }, [1, 2, 3, 4, 5].map((d) =>
    h('div', { class: 'arch' + (offDays.includes(d) ? ' off' : '') },
      offDays.includes(d) ? h('b', {}, t.offShort) : null, h('span', {}, t.daysShort[d]))));
}

// ---------- layout ----------
const app = document.getElementById('app');
let lastPage = null, lastPageRendered = null;
function layout(active, ...content) {
  const t = T();
  document.documentElement.lang = state.lang;
  document.documentElement.dir = state.lang === 'ar' ? 'rtl' : 'ltr';
  document.title = t.brand;
  // Until the student has opened the Data page once, a small brass dot on its tab says there is more there.
  const newDot = (key) => (key === 'data' && state.imported && !state.dataSeen && active !== 'data' ? h('span', { class: 'new-dot', 'aria-label': t.newHere }) : null);
  const tab = (href, label, key) => h('a', { href, 'aria-current': active === key ? 'page' : null }, icon(key), h('span', {}, label), newDot(key));
  const switchLang = () => { state.lang = state.lang === 'ar' ? 'en' : 'ar'; save(); route(); };
  // Wide screens: a side rail with the steps and what each one holds right now.
  const sideItem = (href, key, label, note) => h('a', { href, class: 'side-item', 'aria-current': active === key ? 'page' : null },
    h('span', { class: 'side-ic' }, icon(key)), h('span', { class: 'side-txt' }, h('b', {}, label), note ? h('small', {}, note) : null), newDot(key));
  const imp = state.imported, res = state.result;
  const side = active ? h('aside', { class: 'side', 'aria-label': t.brand },
    h('a', { class: 'side-brand', href: HOME }, logo(t.brand)),
    arcade(res?.results?.length ? offDaysOf(res.results[shownResult] || res.results[0]) : [], 'arcade side-arcade'),
    h('nav', { class: 'side-nav' },
      sideItem('#/import', 'import', IS_SAMPLE ? t.sampleImportTitle : t.navImport, imp ? (IS_SAMPLE ? t.sampleImported : t.sideImported)(imp.courses.length) : t.sideNotYet),
      sideItem('#/plan', 'plan', t.navPlan, imp ? t.sideHours(state.prefs.minHours, state.prefs.maxHours) : null),
      sideItem('#/results', 'results', t.navResults, res?.results?.length ? t.sideResults(res.results.length) : null),
      sideItem('#/data', 'data', t.navData, imp ? t.sectionsN(imp.counts.sections) : null)),
    h('div', { class: 'side-foot' },
      // The community QR, always in the side bar on computers: scan it with the phone to join.
      // On hover the code opens large beside the side bar, easy for a phone camera.
      !IS_DEMO && siteConfig.community && siteConfig.communityQr ? h('a', { class: 'side-qr', href: siteConfig.community, target: '_blank', rel: 'noopener',
        onpointerover: (e, el) => { const r = el.getBoundingClientRect(); el.style.setProperty('--qr-mid', `${Math.round(r.top + r.height / 2)}px`); } },
        h('img', { src: siteConfig.communityQr, alt: '', width: 204, height: 204 }),
        h('span', {}, h('b', {}, t.communityShort), h('small', {}, t.scanToJoinShort)),
        h('span', { class: 'qr-pop', 'aria-hidden': 'true' }, h('img', { src: siteConfig.communityQr, alt: '', width: 300, height: 300 }), h('b', {}, t.communityShort), h('small', {}, t.scanToJoinShort))) : null,
      donateButton('side-donate'),
      feedbackButton('side-fb'),
      langButton(switchLang),
      footer())) : null;
  const next = [
    IS_DEMO ? h('div', { class: 'demo-ribbon', role: 'note' }, h('b', {}, t.demoBadge)) : null,
    h('a', { class: 'skip', href: '#main', onclick: (e) => { e.preventDefault(); const m = document.getElementById('main'); m.setAttribute('tabindex', '-1'); m.focus(); } }, t.skip),
    h('header', { class: 'top' },
      h('a', { class: 'brand', href: HOME }, logo(t.brand)),
      h('div', { class: 'top-actions' }, donateButton(), feedbackButton(), langButton(switchLang))),
    side,
    h('main', { id: 'main', class: active ? 'with-tabs' : null }, IS_SAMPLE && active ? sampleBar() : null, ...content, active ? communityCard() : null),
    active ? h('nav', { class: 'tabs', 'aria-label': t.brand },
      tab('#/import', t.navImport, 'import'), tab('#/plan', t.navPlan, 'plan'),
      tab('#/results', t.navResults, 'results'), tab('#/data', t.navData, 'data')) : null].filter(Boolean);
  document.body.classList.toggle('has-tabs', !!active);
  document.body.dataset.page = active || 'home';
  const page = (location.hash.split('?')[0] || '#/') + '|' + state.lang;
  if (page !== lastPage) {
    // A new page: build it fresh, go to the top, and let it enter.
    lastPage = page;
    app.replaceChildren(...next);
    window.scrollTo(0, 0);
    const main = document.getElementById('main');
    main.classList.add('t-enter');
    setTimeout(() => main.classList.remove('t-enter'), 700);
  } else {
    // Same page re-drawn after a click: patch it in place (keeps scroll, focus, and lets transitions play).
    const rects = flipRects();
    const calm = calmRects();
    morphChildren(app, next);
    flipPlay(rects);
    calmPlay(calm);
  }
  afterRender(page !== lastPageRendered);
  lastPageRendered = page;
}

// ---------- after every render: motion that needs the live layout ----------
let stepRoll = null;
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function afterRender(fresh) {
  syncPills(fresh);
  slideMarker('.tabs', 'a', 'tabs');
  slideMarker('.side-nav', '.side-item', 'side');
  if (stepRoll) { rollNumber(document.getElementById(stepRoll.id), stepRoll); stepRoll = null; }
}
// Segmented controls: one pill slides (and stretches) to the pressed option.
function syncPills(fresh) {
  for (const seg of app.querySelectorAll('.seg, .ways')) {
    let pill = seg.querySelector(':scope > .seg-pill');
    if (seg.classList.contains('is-multi')) { if (pill) pill.style.opacity = '0'; continue; }
    const isNew = !pill;
    if (isNew) { pill = document.createElement('span'); pill.className = 'seg-pill'; pill.setAttribute('aria-hidden', 'true'); pill.dataset.persist = ''; seg.prepend(pill); }
    const wasHidden = pill.style.opacity === '0';
    const on = seg.querySelector(':scope > button[aria-pressed="true"]');
    seg.dataset.mode = on ? (on.classList.contains('req') ? 'req' : on.classList.contains('avo') ? 'avo' : on.classList.contains('opt') ? 'opt' : 'on') : 'none';
    if (!on) { pill.style.opacity = '0'; continue; }
    const S = seg.getBoundingClientRect(), B = on.getBoundingClientRect();
    const left = B.left - S.left, right = S.right - B.right, top = B.top - S.top;
    const oldLeft = parseFloat(pill.style.left);
    if (isNew || fresh || wasHidden || reduceMotion() || isNaN(oldLeft)) pill.style.transition = 'none';
    else {
      // The leading edge runs ahead, the trailing edge follows: the pill stretches, then settles.
      const toRight = left > oldLeft;
      pill.style.transition = `left ${toRight ? 420 : 260}ms var(--ease-smooth-out), right ${toRight ? 260 : 420}ms var(--ease-smooth-out), top 300ms var(--ease-smooth-out), height 300ms var(--ease-smooth-out), background-color 250ms ease`;
    }
    Object.assign(pill.style, { left: left + 'px', right: right + 'px', top: top + 'px', height: B.height + 'px', opacity: '1' });
    if (pill.style.transition === 'none') { void pill.offsetWidth; pill.style.transition = ''; }
  }
}
// Navigation marker: a soft pill sits behind the current page. When the page changes it slides
// from the old tab to the new one (stretching on the way), and the new icon gives a small hop.
const markerFrom = {};
function slideMarker(navSel, itemSel, key) {
  const nav = app.querySelector(navSel);
  if (!nav) return;
  const items = [...nav.querySelectorAll(itemSel)];
  const idx = items.findIndex((a) => a.getAttribute('aria-current') === 'page');
  let m = nav.querySelector(':scope > .nav-marker');
  if (!m) { m = document.createElement('span'); m.className = 'nav-marker'; m.setAttribute('aria-hidden', 'true'); m.dataset.persist = ''; nav.prepend(m); }
  if (idx < 0) { m.style.opacity = '0'; markerFrom[key] = -1; return; }
  const N = nav.getBoundingClientRect();
  const box = (el) => { const r = el.getBoundingClientRect(); return { x: r.left - N.left, y: r.top - N.top, w: r.width, h: r.height }; };
  const to = box(items[idx]);
  const place = (b) => Object.assign(m.style, { transform: `translate(${b.x}px, ${b.y}px)`, width: b.w + 'px', height: b.h + 'px', opacity: '1' });
  const prev = markerFrom[key];
  markerFrom[key] = idx;
  if (prev == null || prev < 0 || prev === idx || reduceMotion()) { m.style.transition = 'none'; place(to); void m.offsetWidth; m.style.transition = ''; return; }
  m.style.transition = 'none'; place(box(items[prev])); void m.offsetWidth; m.style.transition = '';
  requestAnimationFrame(() => {
    // Stretch over both tabs first, then settle on the new one.
    const from = box(items[prev]);
    const x0 = Math.min(from.x, to.x), x1 = Math.max(from.x + from.w, to.x + to.w);
    const y0 = Math.min(from.y, to.y), y1 = Math.max(from.y + from.h, to.y + to.h);
    m.animate([
      { transform: `translate(${from.x}px, ${from.y}px)`, width: from.w + 'px', height: from.h + 'px' },
      { transform: `translate(${x0}px, ${y0}px)`, width: (x1 - x0) + 'px', height: (y1 - y0) + 'px', offset: .45 },
      { transform: `translate(${to.x}px, ${to.y}px)`, width: to.w + 'px', height: to.h + 'px' },
    ], { duration: 520, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
    place(to);
    const ic = items[idx].querySelector('.ic');
    ic?.animate([{ transform: 'translateY(0) scale(1)' }, { transform: 'translateY(-5px) scale(1.12)' }, { transform: 'translateY(0) scale(1)' }], { duration: 480, delay: 160, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)' });
  });
}

// Keep pills in place when the window or the layout changes size (no animation then).
let pillTimer = 0;
new ResizeObserver(() => { clearTimeout(pillTimer); pillTimer = setTimeout(() => { syncPills(true); markerFrom.tabs = markerFrom.side = null; slideMarker('.tabs', 'a', 'tabs'); slideMarker('.side-nav', '.side-item', 'side'); }, 60); }).observe(document.documentElement);
// Press ripple on every segmented button, drawn above the page so a re-draw cannot cut it.
document.addEventListener('pointerdown', (e) => {
  const b = e.target.closest && e.target.closest('.seg > button, .ways > button, .stepper > button, .dots > button');
  if (!b || reduceMotion()) return;
  const r = b.getBoundingClientRect();
  const clip = document.createElement('span');
  clip.className = 'ripple-clip';
  Object.assign(clip.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', borderRadius: getComputedStyle(b).borderRadius });
  const dot = document.createElement('span');
  dot.className = 'ripple';
  const size = Math.max(r.width, r.height) * 2.2;
  Object.assign(dot.style, { width: size + 'px', height: size + 'px', left: (e.clientX - r.left - size / 2) + 'px', top: (e.clientY - r.top - size / 2) + 'px' });
  clip.append(dot); document.body.append(clip);
  setTimeout(() => clip.remove(), 650);
});
// Rolling number: the old value leaves up (or down) while the new one comes in from the other side.
function rollNumber(out, { dir, from }) {
  if (!out) return;
  const host = out.querySelector('span');
  rollDigits(host, from, host.textContent, dir);
  if (!reduceMotion()) out.parentElement.querySelectorAll('button')[dir > 0 ? 1 : 0].animate([{ transform: 'scale(1)' }, { transform: 'scale(.86)' }, { transform: 'scale(1.06)' }, { transform: 'scale(1)' }], { duration: 420, easing: 'ease-out' });
}
// Odometer: only the digits that changed roll (14 → 15 moves one digit; 19 → 20 moves both),
// the ones digit first, the tens a beat later.
function rollDigits(host, from, to, dir) {
  if (!host || reduceMotion()) return;
  const a = String(from), b = String(to), n = Math.max(a.length, b.length);
  const A = a.padStart(n, ' '), B = b.padStart(n, ' ');
  const d = dir > 0 ? -1 : 1; // up: numbers move up; down: they move down
  host.replaceChildren();
  host.classList.add('odo');
  [...B].forEach((ch, i) => {
    const cell = document.createElement('span'); cell.className = 'dg';
    const now = document.createElement('span'); now.textContent = ch.trim();
    cell.append(now); host.append(cell);
    if (A[i] === ch) return;
    const old = document.createElement('span'); old.className = 'dg-old'; old.textContent = A[i].trim(); old.setAttribute('aria-hidden', 'true');
    cell.append(old);
    const delay = (n - 1 - i) * 70;
    old.animate([{ transform: 'translateY(0)', opacity: 1, filter: 'blur(0)' }, { transform: `translateY(${d * 100}%)`, opacity: 0, filter: 'blur(2px)' }],
      { duration: 340, delay, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'both' }).finished.then(() => old.remove(), () => old.remove());
    setTimeout(() => old.remove(), delay + 600); // safety: never leave an old digit behind
    now.animate([{ transform: `translateY(${-d * 100}%)`, opacity: 0, filter: 'blur(2px)' }, { transform: 'translateY(0)', opacity: 1, filter: 'blur(0)' }],
      { duration: 520, delay, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)', fill: 'backwards' });
  });
}

// ---------- morph: patch live DOM to match a new tree ----------
function morphChildren(live, nextKids) {
  // Elements marked data-persist (like the sliding pill) are owned by afterRender, not by the tree.
  const old = [...live.childNodes].filter((n) => !(n.nodeType === 1 && n.hasAttribute('data-persist')));
  nextKids.forEach((n, i) => {
    const o = old[i];
    if (!o) live.append(n);
    else if (o.nodeType !== n.nodeType || o.nodeName !== n.nodeName) o.replaceWith(n);
    else if (n.nodeType === 3) { if (o.data !== n.data) o.data = n.data; }
    else morph(o, n);
  });
  for (let i = nextKids.length; i < old.length; i++) old[i].remove();
}
function morph(o, n) {
  if (o._keep) { o._on = n._on; return; } // owned by its own script (e.g. the guide canvas)
  if (n.nodeType !== 1) return;
  for (const a of [...o.attributes]) {
    if (!n.hasAttribute(a.name) && !(a.name === 'open' && o.tagName === 'DETAILS')) o.removeAttribute(a.name);
  }
  for (const a of [...n.attributes]) if (o.getAttribute(a.name) !== a.value) o.setAttribute(a.name, a.value);
  o._on = n._on;
  if (o.tagName === 'INPUT' || o.tagName === 'TEXTAREA' || o.tagName === 'SELECT') {
    if (o.type === 'checkbox') o.checked = n.hasAttribute('checked');
    else if (o !== document.activeElement && n.getAttribute('value') !== null && o.value !== n.getAttribute('value')) o.value = n.getAttribute('value');
    if (o.tagName !== 'SELECT') return;
  }
  const before = o.hasAttribute('data-swap') ? o.textContent : null;
  morphChildren(o, [...n.childNodes]);
  if (before !== null && before !== o.textContent) replay(o, 't-swap');
}
function replay(el, cls) { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
// FLIP: anything with data-flip glides from where it was to where it is now.
function flipRects() {
  const m = new Map();
  for (const el of app.querySelectorAll('[data-flip]')) m.set(el.dataset.flip, el.getBoundingClientRect());
  return m;
}
function flipPlay(rects) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (const el of app.querySelectorAll('[data-flip]')) {
    const a = rects.get(el.dataset.flip); if (!a) { replay(el, 't-pop'); continue; }
    const b = el.getBoundingClientRect();
    const dx = a.left - b.left, dy = a.top - b.top, sy = b.height ? a.height / b.height : 1;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(sy - 1) < .01) continue;
    el.animate([{ transform: `translate(${dx}px, ${dy}px) scaleY(${sy})`, transformOrigin: 'top' }, { transform: 'none', transformOrigin: 'top' }],
      { duration: 400, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
  }
}
// Calm reflow (Ismail, 2026-12-08): when something on the page grows, shrinks or moves, the things
// around it follow smoothly instead of jumping. Before a redraw the boxes of the cards (and the big
// blocks) are measured; after it, each card that changed height eases from its old height to the
// new one, and each block that moved glides from its old place. Inner blocks of a moving block are
// left alone, so nothing moves twice.
const CALM_SEL = 'main > *, .plan-wide > *, .plan-conds > *, .card';
const CALM_EASE = 'cubic-bezier(0.22, 1, 0.36, 1)', CALM_MS = 450;
function calmRects() {
  const m = new Map();
  if (reduceMotion()) return m;
  for (const el of app.querySelectorAll(CALM_SEL)) if (!el.dataset.flip) m.set(el, el.getBoundingClientRect());
  return m;
}
function calmPlay(before) {
  if (!before.size) return;
  const opts = { duration: CALM_MS, easing: CALM_EASE };
  // 1. Cards that changed height ease from the old height. Height takes part in the layout, so
  //    everything under or beside them (and the courses column) follows on its own, smoothly.
  for (const [el, a] of before) {
    if (!el.isConnected || !el.classList.contains('card')) continue;
    const h = el.getBoundingClientRect().height;
    if (Math.abs(a.height - h) < 1) continue;
    el.style.overflow = 'clip';
    el.animate([{ height: a.height + 'px' }, { height: h + 'px' }], opts).finished.then(() => { el.style.overflow = ''; }, () => {});
  }
  // 2. Measured again at the first frame of those: whatever still stands away from its old place
  //    (it moved for another reason) glides there. Inner blocks of a gliding block are left alone.
  const moved = new Set();
  for (const [el, a] of before) {
    if (!el.isConnected) continue;
    const dy = a.top - el.getBoundingClientRect().top;
    if (Math.abs(dy) < 1) continue;
    let inside = false;
    for (let n = el.parentElement; n && n !== app; n = n.parentElement) if (moved.has(n)) { inside = true; break; }
    if (inside) continue;
    moved.add(el);
    el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], opts);
  }
}
// Every 3 minutes of use (counted only while the page is on screen and no other window is open),
// a window invites the student to the WhatsApp community: its QR to scan and a button that opens it.
// Opening the link or «I joined» stops it on this device; «Later» waits another 3 minutes.
const INVITE_MS = 3 * 60 * 1000;
let inviteUsed = 0;
function startCommunityInvite() {
  if (IS_DEMO) return;
  setInterval(() => {
    if (document.hidden || state.communityJoined || !siteConfig.community || searching) return;
    if (document.querySelector('.sheet-bg, dialog[open]')) return;
    inviteUsed += 1000;
    if (inviteUsed < INVITE_MS) return;
    inviteUsed = 0;
    communityInvite();
  }, 1000);
}
// WhatsApp's logo (Simple Icons, CC0), filled, for the invitation's button.
function whatsappLogo() {
  const s = document.createElementNS(SVGNS, 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'wa-logo'); s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(SVGNS, 'path');
  p.setAttribute('d', 'M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z');
  s.append(p);
  return s;
}
function communityInvite() {
  const t = T();
  const joined = () => { state.communityJoined = true; save(); };
  // It appears on its own, so for its first 2 seconds a click or tap outside it does nothing
  // (a click already on its way to the page must not close it or land behind it).
  const until = Date.now() + 2000;
  const guard = (e) => {
    if (Date.now() > until) { for (const k of ['click', 'pointerdown', 'pointerup']) document.removeEventListener(k, guard, true); return; }
    if (!e.target.closest?.('.sheet-invite')) { e.preventDefault(); e.stopImmediatePropagation(); }
  };
  for (const k of ['click', 'pointerdown', 'pointerup']) document.addEventListener(k, guard, true);
  track('popup', 'community'); // the owner's numbers: how often it was shown, against the joins
  openSheet(t.inviteTitle, ({ show, close }) => show(
    h('div', { class: 'd-head' }, h('h2', {}, t.inviteTitle), h('p', {}, t.communityWhy)),
    siteConfig.communityQr ? h('figure', { class: 'invite-qr' },
      h('img', { src: siteConfig.communityQr, alt: t.joinCommunity, width: 280, height: 280 }),
      h('figcaption', {}, t.scanToJoinShort)) : null,
    h('a', { class: 'btn primary big', href: siteConfig.community, target: '_blank', rel: 'noopener', 'data-track': 'invite:join', onclick: () => { joined(); close(); } }, whatsappLogo(), h('span', {}, t.inviteJoin)),
    h('div', { class: 'invite-actions' },
      h('button', { class: 'link', 'data-track': 'invite:later', onclick: close }, t.inviteLater),
      h('button', { class: 'link', 'data-track': 'invite:joined', onclick: () => { joined(); close(); } }, t.inviteJoined))), 'sheet-invite');
}

// Phones and tablets (no side bar): a join-the-community card at the bottom of every page; it opens WhatsApp.
function communityCard() {
  const t = T();
  if (IS_DEMO || !siteConfig.community) return null;
  return h('a', { class: 'm-community', href: siteConfig.community, target: '_blank', rel: 'noopener' },
    h('span', { class: 'm-community-ic', 'aria-hidden': 'true' }, '💬'),
    h('span', { class: 'm-community-txt' }, h('b', {}, t.joinCommunity), h('small', {}, t.communityWhy)),
    h('span', { class: 'm-community-go', 'aria-hidden': 'true' }, state.lang === 'ar' ? '←' : '→'));
}

function footer() {
  const t = T();
  // The demo has no terms: it takes no data. The «Support» link is always here
  // (when the settings have donation accounts), even after "don't show again".
  return h('p', { class: 'foot' }, ...(IS_DEMO ? [] : [h('a', { href: '#/terms' }, t.terms), h('a', { href: '#/privacy' }, t.privacy), h('a', { href: '#/refund' }, t.refund)]),
    h('button', { class: 'link foot-del', onclick: () => { if (confirm(t.deleteConfirm)) { try { localStorage.removeItem(KEY); } catch { /* blocked */ } location.hash = '#/'; location.reload(); } } }, t.deleteData));
}

// ---------- home ----------
function home() {
  const t = T();
  const term = h('div', { class: 'term' });
  const fillTerm = () => {
    const m = /^(\d{4})-(\d)$/.exec(siteConfig.term || '');
    const start = siteConfig.termStart ? new Date(siteConfig.termStart + 'T12:00:00') : null;
    term.replaceChildren(...[
      m ? h('span', {}, t.termName(m[1], Number(m[2]))) : null,
      start && !isNaN(start) ? h('span', { class: 'muted' }, t.termStarts(start.toLocaleDateString(state.lang === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-GB', { day: 'numeric', month: 'long' }))) : null].filter(Boolean));
    term.hidden = !term.childElementCount;
  };
  fillTerm(); configReady.then(fillTerm);
  // "Registration opens soon": no date and no countdown.
  const banner = h('div', { class: 'l-banner', hidden: true });
  const fillBanner = () => {
    const k = siteConfig.registration;
    banner.hidden = IS_DEMO || !(k === 'soon' || k === 'open');
    banner.replaceChildren(h('i', { 'aria-hidden': 'true' }), k === 'open' ? t.regOpen : t.regSoon);
  };
  fillBanner(); configReady.then(fillBanner);
  // Schedules made this term: shown only from 100 up, so a small number never shows.
  const whats = h('div', { class: 'l-about-contact' });
  // The community button, and on computers its QR code to scan with the phone.
  const fillWhats = () => whats.replaceChildren(...(contactHref() ? [
    h('a', { class: 'btn big l-whats', href: contactHref(), target: '_blank', rel: 'noopener' }, siteConfig.community ? t.joinCommunity : t.contactWhats),
    siteConfig.communityQr ? h('figure', { class: 'l-qr' }, h('img', { src: siteConfig.communityQr, alt: t.joinCommunity, width: 132, height: 132, loading: 'lazy' }), h('figcaption', {}, t.scanToJoin)) : null,
  ] : []));
  fillWhats(); configReady.then(fillWhats);
  const go = state.imported ? '#/plan' : '#/import';
  const jump = (id) => (e) => { e.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth' }); };
  const reveal = (el) => {
    el.classList.add('l-reveal');
    // Section titles rise word by word.
    if (el.tagName === 'H2' && el.childNodes.length === 1 && el.firstChild.nodeType === 3) { el.replaceChildren(...words(el.textContent)); el.classList.add('l-words'); }
    return el;
  };
  layout(null,
    h('div', { class: 'landing' },
      banner,
      h('nav', { class: 'l-nav' },
        h('a', { class: 'l-brand', href: '#/' }, logo(t.brand)),
        h('div', { class: 'l-links' },
          h('a', { href: '#how', onclick: jump('how') }, t.landHow),
          h('a', { href: '#features', onclick: jump('features') }, t.landFeatures)),
        h('div', { class: 'l-actions' },
          h('div', { class: 'pair' }, donateButton('l-donate'), feedbackButton('l-fb'), langButton(() => { state.lang = state.lang === 'ar' ? 'en' : 'ar'; save(); route(); })),
          h('a', { class: 'btn primary', href: go }, state.imported ? t.landOpenApp : t.navImport))),
      // Hero: the promise on one side, a live week that keeps finding better schedules on the other.
      h('header', { class: 'l-hero', onpointermove: heroParallax },
        heroArcs(),
        h('div', { class: 'l-copy' },
          h('h1', { class: 'l-words' }, words(t.tagline)),
          h('p', { class: 'l-lead' }, t.heroText),
          h('div', { class: 'l-cta' },
            h('a', { class: 'btn primary big l-magnet', href: go, onpointermove: magnet, onpointerleave: unmagnet }, h('span', {}, state.imported ? t.continue : t.start), icon('next', 'ic l-arrow')),
            h('a', { class: 'btn ghost big l-sample-cta', href: SAMPLE_PATH + '/' }, icon('play'), h('span', {}, t.sampleTry))),
          term),
        h('div', { class: 'l-hero-visual' }, demoWeek(), heroTags()),
        h('div', { class: 'l-spot', 'aria-hidden': 'true' })),
      storySection(reveal),
      stepsSection(reveal),
      bentoSection(reveal),
      h('section', { class: 'l-trust' },
        reveal(h('div', { class: 'l-trust-card' }, h('h2', {}, t.landPrivacyTitle), h('p', {}, t.landPrivacy), h('p', { class: 'fine' }, t.notAffiliated)))),
      h('section', { class: 'l-about', id: 'about' },
        reveal(h('div', { class: 'l-about-card' },
          h('h2', {}, t.aboutTitle),
          h('div', { class: 'l-about-text' }, t.about.map((x) => h('p', {}, x))),
          whats))),
      faqSection(reveal),
      h('section', { class: 'l-band' },
        reveal(h('div', {}, h('h2', {}, t.landCtaTitle), h('p', { class: 'l-price' }, t.priceLine()), h('p', {}, t.priceNote()),
          h('a', { class: 'btn big l-band-btn', href: go }, state.imported ? t.continue : t.start)))),
      communityCard(),
      footer()));
  startLanding();
  startStory();
  startSpotlights();
  startSpace();
}

// The hero's live week: three example schedules; classes glide between them and days off open up.
let demoLast = 0, demoPaused = false;
function toggleDemo(btn) {
  demoPaused = !demoPaused;
  btn.setAttribute('aria-pressed', String(demoPaused));
  btn.replaceChildren(icon(demoPaused ? 'play' : 'pause'));
  btn.setAttribute('aria-label', demoPaused ? T().landPlay : T().landPause);
  document.querySelector('.l-hero')?.classList.toggle('is-paused', demoPaused);
}
// Days off are computed from the classes, so a class can never sit on a day marked "off".
const DEMO = [
  { m:[[[1, 450, 550], [3, 450, 500]], [[1, 560, 660], [3, 620, 670]], [[2, 450, 550]], [[1, 670, 720], [3, 510, 610]], [[2, 560, 660]], [[3, 680, 780]]] },
  { m: [[[1, 480, 580], [4, 450, 500]], [[2, 450, 550], [4, 560, 610]], [[3, 600, 700]], [[1, 600, 650], [3, 450, 550]], [[2, 600, 700]], [[4, 620, 720]]] },
  { m: [[[3, 450, 550], [5, 450, 500]], [[3, 560, 660], [5, 510, 560]], [[1, 450, 550]], [[1, 560, 610], [5, 570, 670]], [[1, 620, 720]], [[3, 680, 780]]] },
];
for (const s of DEMO) { const used = new Set(s.m.flat().map(([d]) => d)); s.off = [1, 2, 3, 4, 5].filter((d) => !used.has(d)); }
const DEMO_T0 = 450, DEMO_T1 = 800;
function demoWeek() {
  const t = T();
  return h('div', { class: 'l-demo' },
    h('div', { class: 'l-demo-top' }, h('b', { class: 'l-demo-title', 'data-swap': '', 'aria-hidden': 'true' }, t.ofN(1, 3)),
      h('span', { class: 'l-demo-actions' }, h('span', { class: 'l-demo-tag' }, t.landSample),
        h('button', { class: 'icon-btn round l-demo-pause', 'aria-label': t.landPause, 'aria-pressed': 'false', onclick: (e, el) => toggleDemo(el) }, icon('pause')))),
    h('div', { class: 'l-demo-stats', 'aria-hidden': 'true' },
      h('div', {}, h('b', {}, h('span', { id: 'demo-off' }, '2')), h('span', {}, t.landDaysOffLabel)),
      h('div', {}, h('b', {}, h('span', { id: 'demo-last' }, '1:00'), ' ', h('small', { id: 'demo-ampm' }, '')), h('span', {}, t.lastClass))),
    h('div', { class: 'l-demo-week', 'aria-hidden': 'true' },
      [1, 2, 3, 4, 5].map((d) => h('div', { class: 'l-day', 'data-day': d }, h('span', { class: 'l-day-head' }, t.daysShort[d]), h('b', { class: 'l-day-off' }, t.offShort))),
      h('div', { class: 'l-blocks' }, DEMO[0].m.flatMap((ms, ci) => ms.map((_, k) => h('i', { class: 'l-blk', 'data-c': ci, 'data-k': k }, h('span', {}, t.demoCourses[ci])))))));
}
let landingTimer = 0;
function startLanding() {
  clearInterval(landingTimer);
  const root = document.querySelector('.l-demo');
  if (!root) return;
  let n = 0;
  const show = (i) => {
    const t = T(), s = DEMO[i];
    root.querySelector('.l-demo-title').textContent = t.ofN(i + 1, DEMO.length);
    replay(root.querySelector('.l-demo-title'), 't-swap');
    // Classes never slide through each other: they lift out, the week changes (days off included),
    // then they drop into their new places one after another.
    const place = () => {
      for (const day of root.querySelectorAll('.l-day')) day.classList.toggle('off', s.off.includes(Number(day.dataset.day)));
      for (const b of root.querySelectorAll('.l-blk')) {
        const [d, a, z] = s.m[b.dataset.c][b.dataset.k];
        b.style.setProperty('--x', d - 1);
        b.style.setProperty('--y', ((a - DEMO_T0) / (DEMO_T1 - DEMO_T0)).toFixed(4));
        b.style.setProperty('--h', ((z - a) / (DEMO_T1 - DEMO_T0)).toFixed(4));
        b.style.setProperty('--o', (d - 1) * 5 + (a - DEMO_T0) / 60); // drop order: day by day, top to bottom
      }
    };
    const last = Math.max(...s.m.flat().map(([, , z]) => z));
    if (!root.classList.contains('is-live') || reduceMotion()) place();
    else {
      root.classList.add('is-leaving');
      setTimeout(() => { place(); root.classList.remove('is-leaving'); }, 260);
    }
    // Numbers roll like an odometer; only the digits that change move.
    const off = root.querySelector('#demo-off'), lastEl = root.querySelector('#demo-last');
    const hh = Math.floor(last / 60) > 12 ? Math.floor(last / 60) - 12 : Math.floor(last / 60);
    const time = `${hh}:${String(last % 60).padStart(2, '0')}`;
    // Previous values come from data attributes: mid-roll, the text also holds the old digits.
    const prevOff = off.dataset.v || off.textContent.replace(/\s/g, ''), prevTime = lastEl.dataset.v || lastEl.textContent.replace(/\s/g, '');
    off.textContent = String(s.off.length); lastEl.textContent = time;
    off.dataset.v = off.textContent; lastEl.dataset.v = time;
    root.querySelector('#demo-ampm').textContent = last >= 720 ? (state.lang === 'ar' ? 'م' : 'PM') : (state.lang === 'ar' ? 'ص' : 'AM');
    if (prevOff && prevOff !== off.textContent) rollDigits(off, prevOff, off.textContent, Number(off.textContent) > Number(prevOff) ? 1 : -1);
    if (prevTime && prevTime !== time) rollDigits(lastEl, prevTime.padStart(time.length, ' '), time, last > demoLast ? 1 : -1);
    demoLast = last;
    // The "best" glow travels once around the card each time a new schedule lands.
    replay(root, 'is-swapping');
  };
  show(0);
  requestAnimationFrame(() => root.classList.add('is-live'));
  // The loop pauses when the visitor presses pause, scrolls away, or leaves the tab.
  let onScreen = true;
  new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; }).observe(root);
  // It also rests after three rounds and wakes again when the pointer comes over it.
  let rounds = 0;
  root.addEventListener('pointerenter', () => { rounds = 0; });
  if (!reduceMotion()) landingTimer = setInterval(() => {
    if (!root.isConnected) return clearInterval(landingTimer);
    if (demoPaused || !onScreen || document.hidden || rounds >= DEMO.length * 3) return;
    n = (n + 1) % DEMO.length; rounds++; show(n);
  }, 4000);
  else root.querySelector('.l-demo-pause')?.remove();
  // Sections rise in as they scroll into view.
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); } }), { threshold: 0.15 });
  document.querySelectorAll('.l-reveal').forEach((el) => io.observe(el));
}

// ---------- import ----------
let importWay = /Android/i.test(navigator.userAgent) ? 'android' : 'bookmark';
let bookmarkCode = '';
function acceptImport(result) {
  const t = T();
  if (!result.ok) return { error: t.errNoTable };
  if (result.empty) return { error: t.errEmpty };
  state.imported = { courses: result.courses, counts: result.counts, warnings: result.warnings, at: Date.now(), ...(result.ctx ? { ctx: result.ctx } : {}) };
  // Keep modes only for courses that still exist.
  const codes = new Set(result.courses.map((c) => c.code));
  for (const k of Object.keys(state.prefs.modes)) if (!codes.has(k)) delete state.prefs.modes[k];
  state.result = null;
  save();
  return { ok: true };
}

// The page (the table the bookmark copied) is read here on this device. Only the course table is
// kept, in this browser; the offered sections alone (never the student) also go to shareSections.
let bookmarkListening = false;
async function uploadPage(body, status, ctx = null, sk = null) {
  const t = T();
  const where = () => document.getElementById('import-status') || status;
  const fail = (text) => where().replaceChildren(h('div', { class: 'card bad t-shake' }, text));
  if (!body) return;
  where().replaceChildren(h('p', { class: 'hint t-shimmer', 'data-text': t.importReading }, t.importReading));
  try {
    // Let the «reading» line show before the (short) work on the page.
    await new Promise((r) => setTimeout(r, 30));
    const r = readPage(new Uint8Array(await body.arrayBuffer()));
    if (!r.ok) return fail(t.impErr[r.reason] || t.errFile);
    acceptImport({ ok: true, ...r.imported, ctx: cleanCtx(ctx) });
    // The student key goes out with this import only; it is never kept in the browser.
    shareSections(r.imported.courses, typeof sk === 'string' && /^[0-9a-f]{64}$/.test(sk) ? sk : null);
    track('import', '', r.imported.courses.length);
    // Stay on the import page: it now shows what came in, with the next step (wishes) and the
    // way to the details (Data). Never straight to the results.
    if (location.hash !== '#/import') history.replaceState(null, '', '#/import');
    route();
    window.scrollTo({ top: 0, behavior: reduceMotion() ? 'auto' : 'smooth' });
  } catch (e) { fail(e.message); }
}

// College, major and campus from the bookmark (pagegrab.js grabContext): plain short words only.
const cleanCtx = (c) => {
  if (!c || typeof c !== 'object') return null;
  const out = {};
  for (const k of ['college', 'major', 'campus']) if (typeof c[k] === 'string' && c[k].trim() && c[k].length <= 80 && !/\d{3,}/.test(c[k])) out[k] = c[k].trim();
  return Object.keys(out).length ? out : null;
};

// The offered sections (not the student: no name, no student number) go to Jadwal's list of the
// term's sections. Sent in the background; if it fails nothing changes for the student.
async function shareSections(courses, sk = null) {
  if (IS_DEMO || IS_SAMPLE) return;
  await configReady;
  if (!/^\d{4}-\d$/.test(siteConfig.term || '')) return;
  // The Turnstile pass (pass.js); without one nothing is sent, and nothing changes for the student.
  const anon = anonId();
  const pass = await getPass(anon);
  if (pass === null) return;
  // At most 300 sections a request (the server refuses more); each course stands on its own, so the
  // courses past that are simply not sent.
  let total = 0;
  const list = courses.filter((c) => (total += c.sections.length) <= 300).slice(0, 80).map((c) => ({ code: c.code, name: c.name, hours: c.hours,
    sections: c.sections.map((s) => ({ number: s.number, type: s.type, status: s.status, instructor: s.instructor, linkedTo: s.linkedTo, meetings: s.meetings })) }));
  if (!list.length) return;
  // Counted once per term on this browser, in the usage numbers (college and major only).
  const COUNTED = 'jadwal.counted';
  const count = localStorage.getItem(COUNTED) !== siteConfig.term;
  fetch('/api/sections', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ term: siteConfig.term, count, anon, pass, who: state.imported?.ctx || null, sk, courses: list }) })
    .then((r) => { if (count && r.ok) localStorage.setItem(COUNTED, siteConfig.term); }).catch(() => {});
}

// A student who imported before gets the newest sections we hold for their courses (another student
// may have imported them since: a new time, room, instructor, or open/closed). Only courses that
// differ are changed; the course list stays the student's own. Real site only, once per page load.
const secKey = (s) => JSON.stringify([s.type, s.number, s.status, s.instructor || '', s.linkedTo ?? null,
  (s.meetings || []).map((m) => [m.day, m.start, m.end, m.room || ''])]);
const courseKey = (c) => c.sections.map(secKey).sort().join('\n');
async function refreshSections() {
  if (IS_DEMO || IS_SAMPLE || !state.imported?.courses?.length) return;
  await configReady;
  if (!/^\d{4}-\d$/.test(siteConfig.term || '')) return;
  const mine = state.imported.courses;
  const codes = mine.map((c) => c.code).join(',');
  let latest;
  try {
    const r = await fetch('/api/latest?term=' + encodeURIComponent(siteConfig.term) + '&codes=' + encodeURIComponent(codes));
    if (!r.ok) return;
    latest = new Map(((await r.json()).courses || []).map((c) => [c.code, c]));
  } catch { return; }
  let changed = 0;
  const courses = mine.map((c) => {
    const n = latest.get(c.code);
    if (!n || !n.sections.length || courseKey(n) === courseKey(c)) return c;
    changed++;
    return { ...c, name: n.name || c.name, hours: n.hours ?? c.hours, sections: n.sections };
  });
  if (!changed || state.imported.courses !== mine) return; // nothing new, or a new import came in meanwhile
  const all = courses.flatMap((c) => c.sections);
  acceptImport({ ok: true, empty: false, courses, warnings: state.imported.warnings || [], ctx: state.imported.ctx,
    counts: { courses: courses.length, sections: all.length, unknownTime: all.filter((s) => s.unknownTime).length, closed: all.filter((s) => s.status === 'closed').length } });
  route();
  toast(T().sectionsRefreshed(changed));
}

let importAgainOpen = false;
function importPage(params) {
  const t = T();
  const status = h('div', { id: 'import-status', 'aria-live': 'polite' });
  // Look the live element up: after a re-draw the one made here may not be on the page.
  const showStatus = (r) => {
    if (r.error) { (document.getElementById('import-status') || status).replaceChildren(h('div', { class: 'card bad t-shake' }, r.error)); return; }
    route();
  };
  // Arrived from the import bookmark on the portal page: wait for the course table.
  if (params.get('from') === 'bookmark' && !bookmarkListening) { importAgainOpen = true; listenForBookmark(status); }

  // Layout: what came in (if anything), then the import bookmark and the three guides (to import again).
  layout('import',
    h('h1', {}, state.imported ? t.importedTitle : t.importTitle),
    status,
    state.imported ? importDone() : null,
    // With courses already in, the bookmark and the videos fold away under one clear button.
    state.imported ? h('button', { class: 'again-toggle', 'aria-expanded': String(importAgainOpen), onclick: () => { importAgainOpen = !importAgainOpen; route(); } },
      h('span', { class: 'again-ic', 'aria-hidden': 'true' }, icon('import')),
      h('span', {}, h('b', {}, t.importAgain), h('small', {}, t.importAgainSub)),
      icon('down', 'ic again-chev')) : null,
    !state.imported || importAgainOpen ? bookmarkCard() : null,
    !state.imported || importAgainOpen ? importGuides() : null,
    // Sample data is a side door, not the way in: a quiet line at the very end.
    state.imported ? null : sampleFirstCard());
  startGuide();
}

// The import bookmark: it copies the live course table (with the class times) from the portal page.
let bookmarkHref = '';
function bookmarkCard() {
  const t = T();
  // The build leaves this site's address out of the bookmark; it is filled in here, so the same files
  // work on any address (jadwal.pages.dev, a preview, a domain added later, localhost).
  if (!bookmarkHref) fetch('/bookmarklet.txt').then((r) => r.text()).then((x) => { bookmarkHref = x.trim().replace('__JADWAL_ORIGIN__', encodeURIComponent(location.origin)); route(); }).catch(() => {});
  return h('div', { class: 'card bm-card' },
    h('h2', {}, t.bmTitle), h('p', { class: 'hint' }, t.bmWhy),
    h('div', { class: 'bm-actions' },
      h('button', { class: 'btn primary', disabled: !bookmarkHref, onclick: async (e, el) => {
        try { await navigator.clipboard.writeText(bookmarkHref); el.textContent = t.copied; setTimeout(() => { el.textContent = t.copyBookmark; }, 1600); } catch { toast(t.netError); }
      } }, t.copyBookmark),
      canDrawBusy() && bookmarkHref ? h('a', { class: 'btn bm-drag', href: bookmarkHref, title: t.dragBookmark, onclick: (e) => { e.preventDefault(); toast(t.dragBookmark); } }, t.brand) : null),
    canDrawBusy() ? h('p', { class: 'hint', style: 'margin:8px 0 0' }, t.dragBookmark) : null);
}

// Three guide videos under the import: how to add the import bookmark and use it, on a computer
// (Chrome), on iPhone (Safari) and on Android (Chrome). They are recordings of the drawings in
// guide-bookmark.js (tools/record-guide.mjs), shown in a normal player with a time bar. The steps
// are buttons: pressing one jumps the video to that step.
const guideSrc = (key) => `/guide-bm-${key}-${state.lang === 'ar' ? 'ar' : 'en'}.mp4`;
const stepStart = (key, i) => GUIDE_STEPS[key][i] / GUIDE_SPEED / 1000; // seconds into the video
function importGuides() {
  const t = T(), G = t.bmGuide;
  const card = (key) => {
    const [name] = t.guides[key], caps = G[key].captions;
    return h('article', { class: 'card guide guide-' + key },
      h('header', { class: 'guide-head' }, h('span', { class: 'guide-ic', 'aria-hidden': 'true' }, deviceIcon(key)), h('div', {}, h('h2', {}, name), h('span', { class: 'hint', style: 'margin:0' }, key === 'iphone' ? 'Safari' : 'Chrome'))),
      h('div', { class: 'guide-anim guide-anim-' + key },
        h('video', { id: 'guide-video-' + key, src: guideSrc(key), controls: '', muted: '', loop: '', playsinline: '', preload: 'metadata', 'aria-label': caps.join('. ') }),
        h('div', { class: 'guide-tools gs-bar' },
          h('button', { class: 'icon-btn round', 'aria-label': t.guidePrev, onclick: () => guideJump(key, -1) }, icon(state.lang === 'ar' ? 'prev' : 'next')),
          h('span', { class: 'gs-of', id: 'gs-of-' + key, 'aria-live': 'polite' }, t.guideStepOf(1, caps.length)),
          h('button', { class: 'icon-btn round', 'aria-label': t.guideNext, onclick: () => guideJump(key, 1) }, icon(state.lang === 'ar' ? 'next' : 'prev')),
          h('button', { class: 'btn small gs-big', onclick: () => openGuideBig(key) }, t.guideBig))),
      h('ol', { class: 'guide-steps gs-list', id: 'gs-list-' + key }, caps.map((x, i) => h('li', { style: '--i:' + i },
        h('button', { class: 'gs-step', 'data-i': i, onclick: () => guideGoto(key, i) }, h('b', {}, i + 1), h('span', {}, x))))));
  };
  const order = /iPhone|iPad/i.test(navigator.userAgent) ? ['iphone', 'android', 'pc'] : /Android/i.test(navigator.userAgent) ? ['android', 'iphone', 'pc'] : ['pc', 'android', 'iphone'];
  return h('section', { class: 'guides' },
    h('h2', { class: 'guides-title' }, t.bmGuidesTitle),
    // The computer takes a wide row; the two phones sit side by side under it.
    h('div', { class: 'guides-grid' }, order.map(card)));
}
// Which step a moment of the video belongs to.
function stepAtTime(key, sec) {
  const st = GUIDE_STEPS[key];
  for (let i = st.length - 2; i >= 0; i--) if (sec >= stepStart(key, i) - .05) return i;
  return 0;
}
function guideGoto(key, i, video = document.getElementById('guide-video-' + key)) {
  if (!video) return;
  const n = GUIDE_STEPS[key].length - 1;
  video.currentTime = stepStart(key, Math.max(0, Math.min(n - 1, i)));
  video.play().catch(() => {});
}
function guideJump(key, d, video) {
  const v = video || document.getElementById('guide-video-' + key);
  if (v) guideGoto(key, stepAtTime(key, v.currentTime) + d, v);
}
// The step on screen is marked in the list and in the "step 2 of 6" label.
function markGuideStep(key, i) {
  const t = T(), n = t.bmGuide[key].captions.length;
  const of = document.getElementById('gs-of-' + key);
  if (of && of.dataset.i !== String(i)) { of.dataset.i = String(i); of.textContent = t.guideStepOf(i + 1, n); }
  for (const b of document.querySelectorAll('#gs-list-' + key + ' .gs-step')) b.setAttribute('aria-current', String(Number(b.dataset.i) === i));
}
// The same video, large, in a window over the page (with previous / next).
function openGuideBig(key) {
  const t = T();
  const close = () => dlg.close();
  const small = document.getElementById('guide-video-' + key);
  const video = h('video', { src: guideSrc(key), controls: '', muted: '', loop: '', playsinline: '', autoplay: '', 'aria-label': t.bmGuide[key].captions.join('. ') });
  const dlg = h('dialog', { class: 'guide-dialog' + (key === 'pc' ? '' : ' is-tall'), 'aria-label': t.guides[key][0], onclick: (e, el) => { if (e.target === el) close(); } },
    video,
    h('div', { class: 'gs-big-bar' },
      h('button', { class: 'icon-btn round', 'aria-label': t.guidePrev, onclick: () => guideJump(key, -1, video) }, icon(state.lang === 'ar' ? 'prev' : 'next')),
      h('button', { class: 'icon-btn round', 'aria-label': t.guideNext, onclick: () => guideJump(key, 1, video) }, icon(state.lang === 'ar' ? 'next' : 'prev'))),
    h('button', { class: 'icon-btn round guide-close', 'aria-label': state.lang === 'ar' ? 'إغلاق' : 'Close', onclick: close }, '×'));
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  video.muted = true;
  if (small) { small.pause(); video.currentTime = small.currentTime; }
  dlg.showModal();
}
// Videos play (muted) while they can be seen, and pause when scrolled away.
function startGuide() {
  for (const key of ['pc', 'iphone', 'android']) {
    const v = document.getElementById('guide-video-' + key);
    if (!v || v._keep) continue;
    v._keep = true; // a re-draw of the page must not restart the video
    v.muted = true;
    v.addEventListener('timeupdate', () => markGuideStep(key, stepAtTime(key, v.currentTime)));
    if (!reduceMotion()) new IntersectionObserver(([e]) => { if (e.isIntersecting) v.play().catch(() => {}); else v.pause(); }, { threshold: .4 }).observe(v);
  }
}
// Simple device drawings for the guide cards (one stroke style, like the other icons).
function deviceIcon(key) {
  // Simple outline marks in the site's icon stroke: the Windows window, the Android head, the Apple.
  const d = {
    pc: 'M4 5.6l7-1v7H4zM13 4.3l7-1.1v8.4h-7zM4 13.4h7v7l-7-1zM13 13.4h7v8.4l-7-1.1z',
    android: 'M5 17a7 7 0 0 1 14 0zM8.2 10.6L6.6 8M15.8 10.6L17.4 8M9.5 14h.01M14.5 14h.01',
    iphone: 'M16.4 12.7c0-2.3 1.9-3.4 2-3.5-1.1-1.6-2.8-1.8-3.4-1.8-1.4-.1-2.8.9-3.5.9-.7 0-1.8-.9-3-.8-1.5 0-3 .9-3.8 2.3-1.6 2.8-.4 7 1.2 9.3.8 1.1 1.7 2.4 2.9 2.3 1.2 0 1.6-.7 3-.7s1.8.7 3 .7c1.3 0 2.1-1.1 2.8-2.3.9-1.3 1.3-2.6 1.3-2.7-.1 0-2.5-1-2.5-3.7zM14.2 5.6c.6-.8 1.1-1.8 1-2.9-.9 0-2.1.6-2.7 1.4-.6.7-1.1 1.8-1 2.8 1 .1 2.1-.5 2.7-1.3z',
  }[key];
  const s = document.createElementNS(SVGNS, 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ic');
  const p = document.createElementNS(SVGNS, 'path'); p.setAttribute('d', d); s.append(p); return s;
}

function warningsList(warnings) {
  const t = T();
  const shown = (warnings || []).slice(0, 8);
  if (!shown.length) return null;
  const say = (w) => `${w.code || ''} ${w.number || ''}: ${(t.warn && t.warn[w.kind]) || w.kind}${w.text ? ' (' + w.text + ')' : ''}`;
  return h('details', { class: 'more' }, h('summary', {}, t.warnTitle, ` (${warnings.length})`),
    h('ul', { class: 'warns' }, shown.map((w) => h('li', {}, say(w)))));
}

async function listenForBookmark(status) {
  const t = T();
  await configReady;
  (document.getElementById('import-status') || status).replaceChildren(h('p', { class: 'hint t-shimmer', 'data-text': t.waitingBookmark }, t.waitingBookmark));
  const origins = siteConfig.portalOrigins || ['https://eduportal.iu.edu.sa'];
  bookmarkListening = true;
  const onMsg = (e) => {
    if (!origins.includes(e.origin) || !e.data || e.data.type !== 'jadwal-page' || typeof e.data.html !== 'string') return;
    window.removeEventListener('message', onMsg);
    bookmarkListening = false;
    history.replaceState(null, '', '#/import');
    uploadPage(new Blob([e.data.html], { type: 'text/html' }), status, e.data.ctx, e.data.sk);
  };
  window.addEventListener('message', onMsg);
  if (window.opener) for (const o of origins) { try { window.opener.postMessage({ type: 'jadwal-ready' }, o); } catch { /* other origin */ } }

}

// ---------- wish controls ----------
// A «?» beside a title, with a short plain explanation. With a mouse it shows on hover; on a phone a
// tap opens it and a tap anywhere else (or Esc) closes it. Keyboard: Tab to it, Enter opens it.
function closeTips(except) {
  for (const w of document.querySelectorAll('.tip.open')) {
    if (w === except) continue;
    w.classList.remove('open'); w.querySelector('.tip-btn')?.setAttribute('aria-expanded', 'false');
  }
}
document.addEventListener('click', (e) => { if (!e.target.closest?.('.tip')) closeTips(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeTips(); });
function tip(key, title, text) {
  const id = 'tip-' + key;
  return h('span', { class: 'tip' },
    h('button', { type: 'button', class: 'tip-btn', 'aria-label': T().tipLabel(title), 'aria-expanded': 'false', 'aria-controls': id, 'aria-describedby': id,
      onclick: (e, el) => {
        const w = el.parentNode, open = !w.classList.contains('open');
        closeTips(w); w.classList.toggle('open', open); el.setAttribute('aria-expanded', String(open));
      } }, '?'),
    h('span', { class: 'tip-pop', role: 'tooltip', id }, ...[].concat(text).filter(Boolean).map((x, i) => (i ? h('span', { class: 'tip-more' }, x) : x))));
}
// Every card opens with the same strong head: an icon, the title, and «?» that holds the explanation.
// The words live in the «?», so the card itself shows only what the student works with.
function cardHead(key, ic, title, tipText, side) {
  return h('div', { class: 'wish-head' },
    h('div', { class: 'wish-title' }, h('span', { class: 'head-ic', 'aria-hidden': 'true' }, icon(ic)), h('h2', {}, title), tipText ? tip(key, title, tipText) : null),
    side || null);
}

// One bar with two handles («from» and «to»). It is two native range inputs on top of each other,
// so arrow keys, screen readers and touch all work; only their round handles take the pointer.
// Tapping the bar itself moves the nearer handle there. The two ends never cross (gap apart).
function dualRange({ id, min, max, step, lo, hi, gap = 0, labelLo, labelHi, text, ticks = [], tickText = String, onInput, onChange }) {
  const pct = (v) => ((v - min) / (max - min)) * 100;
  // Handlers always work on the live bar (root), never on the copy built here: the page keeps its
  // old elements when it redraws and only takes the new handlers.
  const paint = (root, a, b) => {
    root.style.setProperty('--a', pct(a) + '%'); root.style.setProperty('--b', pct(b) + '%');
    // When both handles meet at the top end, the «from» one must be the one on top, or it could not move.
    root.classList.toggle('lo-top', a === b && a > (min + max) / 2);
  };
  const read = (root) => [Number(root.querySelector('.lo').value), Number(root.querySelector('.hi').value)];
  const update = (el) => {
    const root = el.closest('.dual');
    let [a, b] = read(root);
    if (el.classList.contains('lo') && a > b - gap) { a = Math.max(min, b - gap); el.value = a; }
    if (el.classList.contains('hi') && b < a + gap) { b = Math.min(max, a + gap); el.value = b; }
    root.querySelector('.lo').setAttribute('aria-valuetext', text(a));
    root.querySelector('.hi').setAttribute('aria-valuetext', text(b));
    paint(root, a, b); onInput(a, b);
  };
  const input = (cls, v, label) => h('input', { type: 'range', class: cls, min, max, step, value: v, 'aria-label': label, 'aria-valuetext': text(v),
    oninput: (e, el) => update(el), onchange: () => onChange() });
  const wrap = h('div', { class: 'dual', id: 'dual-' + id, style: `--a:${pct(lo)}%;--b:${pct(hi)}%`,
    onpointerdown: (e, root) => {
      if (!e.target.classList.contains('dual-track') && !e.target.classList.contains('dual-fill')) return;
      const r = root.querySelector('.dual-track').getBoundingClientRect();
      const rtl = getComputedStyle(root).direction === 'rtl';
      const f = Math.max(0, Math.min(1, rtl ? (r.right - e.clientX) / r.width : (e.clientX - r.left) / r.width));
      const v = Math.round((min + f * (max - min)) / step) * step;
      const [a, b] = read(root);
      const pick = root.querySelector(v <= a || (v < b && v - a <= b - v) ? '.lo' : '.hi');
      pick.value = v; update(pick); pick.focus(); onChange();
    } },
    h('div', { class: 'dual-track' }, h('div', { class: 'dual-fill' })),
    input('lo', lo, labelLo), input('hi', hi, labelHi),
    ticks.length ? h('div', { class: 'dual-ticks', 'aria-hidden': 'true' },
      ticks.map((v) => h('span', { style: `inset-inline-start:${pct(v)}%` }, tickText(v)))) : null);
  paint(wrap, lo, hi);
  return wrap;
}

// Priorities: drag a row by its handle (mouse or finger). The row lifts and follows the pointer;
// when it passes the middle of a neighbour, that neighbour glides into the freed place. On release
// the row settles into its slot, then the new order is saved and the page redrawn.
function dragGoal(e, li, done) {
  if (e.button > 0 || li.classList.contains('settling')) return;
  e.preventDefault();
  const list = li.parentNode;
  const calm = reduceMotion();
  const startY = e.clientY;
  const base = li.getBoundingClientRect().top;
  let dy = 0;
  li.classList.add('dragging');
  list.classList.add('is-sorting');
  const ranks = () => [...list.children].forEach((x, i) => { const r = x.querySelector('.rank'); if (r && r.textContent !== String(i + 1)) { r.textContent = i + 1; replay(r, 't-swap'); } });
  // The neighbour that moved: from where it was to where it is now.
  const glide = (x, before) => {
    if (calm) return;
    const after = x.getBoundingClientRect().top;
    x.animate([{ transform: `translateY(${before - after}px)` }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
  };
  const follow = (y) => {
    li.style.transform = '';
    const nat = li.getBoundingClientRect().top;
    dy = y - startY + base - nat;
    li.style.transform = `translateY(${dy}px) scale(1.02)`;
  };
  const onMove = (ev) => {
    follow(ev.clientY);
    const prev = li.previousElementSibling, next = li.nextElementSibling;
    const mid = (x) => { const r = x.getBoundingClientRect(); return r.top + r.height / 2; };
    let moved = null;
    if (prev && ev.clientY < mid(prev)) { const t0 = prev.getBoundingClientRect().top; list.insertBefore(li, prev); moved = [prev, t0]; }
    else if (next && ev.clientY > mid(next)) { const t0 = next.getBoundingClientRect().top; list.insertBefore(next, li); moved = [next, t0]; }
    if (moved) { follow(ev.clientY); glide(...moved); ranks(); navigator.vibrate?.(6); }
  };
  const onUp = () => {
    document.removeEventListener('pointermove', onMove);
    document.removeEventListener('pointerup', onUp);
    document.removeEventListener('pointercancel', onUp);
    const finish = () => {
      li.classList.remove('dragging', 'settling'); li.style.transform = ''; list.classList.remove('is-sorting');
      const order = [...list.children].map((x) => x.dataset.key).filter(Boolean);
      if (order.join() !== state.prefs.order.join()) { state.prefs.order = order; done(); }
    };
    if (calm || Math.abs(dy) < 1) return finish();
    // Settle: from where the finger let go into the row's place, with a small overshoot.
    li.classList.add('settling');
    li.style.transform = '';
    li.animate([{ transform: `translateY(${dy}px) scale(1.02)` }, { transform: 'translateY(0) scale(1)' }],
      { duration: 280, easing: 'cubic-bezier(0.34, 1.4, 0.64, 1)' }).finished.then(finish, finish);
  };
  document.addEventListener('pointermove', onMove);
  document.addEventListener('pointerup', onUp);
  document.addEventListener('pointercancel', onUp);
}

// Busy-time helpers: single-day entries keep { day, start, end }; multi-day entries use { days, start, end }.
const multiBusy = new WeakSet();
const prevBusyDay = new WeakMap();
function setBusyDays(b, days) {
  const clean = [...new Set(days)].filter((d) => d >= 1 && d <= 5).sort((a, x) => a - x);
  if (!clean.length) return;
  if (clean.length === 1) { b.day = clean[0]; delete b.days; }
  else { b.days = clean; delete b.day; }
}
const busyLabel = (days, t) => (days.length === 5 ? t.busyAll : days.map((d) => t.days[d]).join(t.busySep));

// Specific day off UI state: keeps the card open while picking days, and remembers the last choice if toggled off.
let offDaysOpen = false, offDaysStrict = false, lastOffChoice = null;

// ---------- plan ----------
function plan() {
  const t = T();
  const p = state.prefs;
  if (!state.imported) return layout('plan', h('h1', {}, t.planTitle), h('div', { class: 'card' }, t.noCourses, ' ', h('a', { href: '#/import' }, t.navImport)));
  const rerender = () => { save(); route(); };

  // Every wish has the same head: its title, a «?» with a short plain explanation, and one hint line.
  const HEAD_IC = { courses: 'book', hours: 'clock', goals: 'sort', offDays: 'cal', lunch: 'cup', busy: 'ban', staff: 'staff' };
  const head = (key, title, hint, side) => cardHead(key, HEAD_IC[key] || 'plan', title, [t.tips[key], hint], side);

  // Courses: three plain choices for each course, and a quick way to set them all at once.
  const setAll = (m) => { for (const c of state.imported.courses) p.modes[c.code] = m; rerender(); };
  const courses = h('div', { class: 'card course-card' },
    head('courses', t.coursesTitle, t.coursesHint),
    h('div', { class: 'set-all' }, h('span', {}, t.setAll),
      h('button', { class: 'chip', onclick: () => setAll('required') }, t.required),
      h('button', { class: 'chip', onclick: () => setAll('optional') }, t.optional)),
    h('div', { class: 'course-list' }, state.imported.courses.map((c) => {
      const mode = p.modes[c.code] || 'optional';
      const btn = (m, label, cls) => h('button', { class: cls, 'aria-pressed': String(mode === m), onclick: () => { p.modes[c.code] = m; rerender(); } }, label);
      return h('div', { class: 'course' },
        h('div', {}, h('div', { class: 't' }, cname(c)), h('div', { class: 's' }, c.code, ' · ', t.hoursUnit(c.hours), ' · ', t.sectionsN(c.sections.length))),
        h('div', { class: 'seg', role: 'group', 'aria-label': cname(c) },
          btn('required', t.required, 'req'), btn('optional', t.optional, 'opt'), btn('avoid', t.avoid, 'avo')));
    })));

  // Hours: one bar with two handles, «from» and «to». Dragging only redraws the bar and the
  // number; letting go saves and updates the rest of the page (summary, side rail).
  const H_MIN = 1, H_MAX = 30;
  p.minHours = Math.max(H_MIN, Math.min(H_MAX, p.minHours));
  p.maxHours = Math.max(p.minHours, Math.min(H_MAX, p.maxHours));
  const hoursText = () => (p.minHours === p.maxHours ? t.hoursExact(p.minHours) : t.hoursBetween(p.minHours, p.maxHours));
  const target = h('div', { class: 'card' },
    head('hours', t.targetTitle, t.targetHint),
    h('p', { class: 'range-read', id: 'hours-read', 'aria-hidden': 'true' }, hoursText()),
    dualRange({
      id: 'hours', min: H_MIN, max: H_MAX, step: 1, lo: p.minHours, hi: p.maxHours,
      labelLo: t.hoursMinLabel, labelHi: t.hoursMaxLabel, text: (v) => t.hoursN(v), ticks: [1, 6, 12, 18, 24, 30],
      onInput: (lo, hi) => { p.minHours = lo; p.maxHours = hi; const r = document.getElementById('hours-read'); if (r) r.textContent = hoursText(); },
      onChange: rerender,
    }));

  // Priorities: drag a row by its handle (mouse or finger), or use the arrows (keyboard).
  const move = (i, d) => { const o = p.order; const j = i + d; if (j < 0 || j >= o.length) return; [o[i], o[j]] = [o[j], o[i]]; rerender(); };
  const goals = h('div', { class: 'card' },
    head('goals', t.goalsTitle, t.goalsHint),
    h('ol', { class: 'goals' }, p.order.map((k, i) => h('li', { 'data-flip': 'goal-' + k, 'data-key': k },
      h('span', { class: 'grip', 'aria-hidden': 'true', onpointerdown: (e, el) => dragGoal(e, el.closest('li'), rerender) }, icon('grip')),
      h('span', { class: 'rank', 'aria-hidden': 'true' }, (i + 1)),
      h('span', { class: 'g' }, h('b', {}, t.goals[k]), h('small', {}, t.goalsDesc[k])),
      h('span', { class: 'arrows' },
        h('button', { class: 'arrow', 'aria-label': `${t.up}: ${t.goals[k]}`, disabled: i === 0, onclick: () => move(i, -1) }, icon('up')),
        h('button', { class: 'arrow', 'aria-label': `${t.down}: ${t.goals[k]}`, disabled: i === p.order.length - 1, onclick: () => move(i, 1) }, icon('down')))))));

  // Specific day off: on/off in the head (same as lunch); when on, two short questions: which day(s), and must it be off.
  const activeOff = [...new Set([...p.offDays, ...p.preferOffDays])].filter((d) => d >= 1 && d <= 5).sort((a, b) => a - b);
  const offOn = activeOff.length > 0 || offDaysOpen;
  const offStrict = activeOff.length > 0 ? p.offDays.length > 0 : offDaysStrict;
  const applyOff = (days, strict) => {
    offDaysStrict = strict;
    if (strict) { p.offDays = days; p.preferOffDays = []; }
    else { p.preferOffDays = days; p.offDays = []; }
  };
  const toggleOffCard = (checked) => {
    if (checked) {
      offDaysOpen = true;
      if (lastOffChoice && lastOffChoice.days.length) applyOff([...lastOffChoice.days], lastOffChoice.strict);
    } else {
      if (activeOff.length) lastOffChoice = { days: [...activeOff], strict: offStrict };
      offDaysOpen = false;
      applyOff([], false);
    }
    rerender();
  };
  const toggleOffDay = (d) => {
    const next = activeOff.includes(d) ? activeOff.filter((x) => x !== d) : [...activeOff, d].sort((a, b) => a - b);
    offDaysOpen = true;
    applyOff(next, offStrict);
    rerender();
  };
  const offDays = h('div', { class: 'card' },
    head('offDays', t.offDaysTitle, t.offDaysHint,
      h('label', { class: 'switch only' }, h('span', { class: 'sr-only' }, t.offDaysTitle),
        h('input', { type: 'checkbox', checked: offOn, onchange: (e) => toggleOffCard(e.target.checked) }))),
    offOn ? h('div', { class: 'stack t-reveal', style: 'margin-top:4px' },
      h('div', { class: 'ask' }, h('span', { class: 'ask-q' }, t.offDaysWhich),
        h('div', { class: 'seg days is-multi', role: 'group', 'aria-label': t.offDaysWhich }, [1, 2, 3, 4, 5].map((d) =>
          h('button', { type: 'button', 'aria-pressed': String(activeOff.includes(d)), 'aria-label': t.days[d], onclick: () => toggleOffDay(d) }, t.daysShort[d])))),
      h('div', { class: 'ask' }, h('span', { class: 'ask-q' }, t.offDaysStrict),
        h('div', { class: 'seg', role: 'group', 'aria-label': t.offDaysStrict },
          [[false, t.offDaysPrefer, t.offDaysPreferSub], [true, t.offDaysMust, t.offDaysMustSub]].map(([hard, name, sub]) =>
            h('button', { type: 'button', class: 'two-line', 'aria-pressed': String(offStrict === hard), onclick: () => { applyOff([...activeOff], hard); rerender(); } },
              h('span', {}, name), h('small', {}, sub)))))) : null);

  // Lunch: on/off in the head; when on, two short questions: when, and how long.
  const lunch = h('div', { class: 'card' },
    head('lunch', t.lunchTitle, t.lunchHint,
      h('label', { class: 'switch only' }, h('span', { class: 'sr-only' }, t.lunchTitle),
        h('input', { type: 'checkbox', checked: p.lunch.on, onchange: (e) => { p.lunch.on = e.target.checked; rerender(); } }))),
    p.lunch.on ? h('div', { class: 'stack t-reveal', style: 'margin-top:4px' },
      h('div', { class: 'ask' }, h('span', { class: 'ask-q' }, t.lunchWhen),
        h('div', { class: 'seg', role: 'group', 'aria-label': t.lunchWhen },
          [['before', t.lunchBefore], ['after', t.lunchAfter]].map(([k, label]) => {
            const [name, when] = label.split(' (');
            return h('button', { class: 'two-line', 'aria-pressed': String(p.lunch.slot === k), onclick: () => { p.lunch.slot = k; rerender(); } },
              h('span', {}, name), when ? h('small', {}, '⁦' + when.replace(')', '') + '⁩') : null);
          }))),
      h('div', { class: 'ask' }, h('span', { class: 'ask-q' }, t.lunchHowLong),
        h('div', { class: 'seg', role: 'group', 'aria-label': t.lunchHowLong }, [30, 40, 60].map((m) =>
          h('button', { 'aria-pressed': String(p.lunch.minutes === m), onclick: () => { p.lunch.minutes = m; rerender(); } }, t.minutes(m)))))) : null);

  // Busy times: single day by default (one tap switches days, as before), with quick toggles for
  // multiple days or every day, then drag the two ends of the time bar (half-hour steps).
  const B_MIN = 7 * 60, B_MAX = 22 * 60;
  const addBusy = () => {
    if (p.busy.length >= 40) return toast(t.busyFull);
    const used = new Set(p.busy.flatMap(busyDays));
    const day = [1, 2, 3, 4, 5].find((d) => !used.has(d)) || 1;
    p.busy.push({ day, start: 8 * 60, end: 12 * 60 }); rerender();
  };
  const busy = h('div', { class: 'card' },
    head('busy', t.busyTitle, t.busyHint),
    p.busy.map((b, i) => {
      const days = busyDays(b);
      if (!days.length) { setBusyDays(b, [1]); days.push(1); }
      const isAll = days.length === 5;
      const isMulti = days.length > 1 || multiBusy.has(b);
      const label = busyLabel(days, t);
      const onDay = (d) => {
        if (!isMulti) {
          setBusyDays(b, [d]);
        } else {
          const next = days.includes(d) ? days.filter((x) => x !== d) : [...days, d];
          if (!next.length) return;
          setBusyDays(b, next);
          if (next.length === 1) multiBusy.add(b);
          else if (next.length === 5) multiBusy.delete(b);
        }
        rerender();
      };
      const toggleMulti = () => {
        if (isMulti && !isAll) { multiBusy.delete(b); setBusyDays(b, [days[0]]); }
        else if (isAll) { setBusyDays(b, [prevBusyDay.get(b) || 1]); multiBusy.add(b); }
        else { multiBusy.add(b); }
        rerender();
      };
      const toggleAll = () => {
        if (isAll) { multiBusy.delete(b); setBusyDays(b, [prevBusyDay.get(b) || 1]); }
        else { prevBusyDay.set(b, days[0]); multiBusy.delete(b); setBusyDays(b, [1, 2, 3, 4, 5]); }
        rerender();
      };
      return h('div', { class: 'busy-item t-reveal' },
        h('div', { class: 'busy-top' },
          h('div', { class: 'seg days' + (isMulti ? ' is-multi' : ''), role: 'group', 'aria-label': t.busyDay }, [1, 2, 3, 4, 5].map((d) =>
            h('button', { type: 'button', 'aria-pressed': String(days.includes(d)), 'aria-label': t.days[d], onclick: () => onDay(d) }, t.daysShort[d]))),
          h('button', { type: 'button', class: 'icon-btn', 'aria-label': `${t.remove}: ${label}`, onclick: () => { p.busy.splice(i, 1); rerender(); } }, icon('close'))),
        h('div', { class: 'busy-meta' },
          h('p', { class: 'range-read small', id: 'busy-read-' + i, 'aria-hidden': 'true' }, t.busyRead(label, fmt(b.start), fmt(b.end))),
          h('div', { class: 'busy-opts' },
            h('button', { type: 'button', class: 'chip', 'aria-pressed': String(isMulti && !isAll), onclick: toggleMulti }, t.busyMulti),
            h('button', { type: 'button', class: 'chip', 'aria-pressed': String(isAll), onclick: toggleAll }, t.busyAll))),
        dualRange({
          id: 'busy-' + i, min: B_MIN, max: B_MAX, step: 30, lo: Math.max(B_MIN, Math.min(B_MAX - 30, b.start)), hi: Math.max(B_MIN + 30, Math.min(B_MAX, b.end)), gap: 30,
          labelLo: t.from, labelHi: t.to, text: fmt, ticks: [7 * 60, 10 * 60, 13 * 60, 16 * 60, 19 * 60, 22 * 60], tickText: (m) => fmt(m).replace(':00', ''),
          onInput: (lo, hi) => { b.start = lo; b.end = hi; const r = document.getElementById('busy-read-' + i); if (r) r.textContent = t.busyRead(busyLabel(busyDays(b), t), fmt(lo), fmt(hi)); },
          onChange: rerender,
        }));
    }),
    p.busy.length ? null : h('p', { class: 'empty-note' }, t.busyEmpty),
    h('button', { class: 'btn small', style: 'margin-top:10px', onclick: addBusy }, '+ ', t.addBusy));

  // Options only a staff member can register: each says in plain words what it means.
  const option = (key, label, sub) => h('label', { class: 'switch opt-row' },
    h('span', {}, h('b', {}, label), h('small', {}, sub)),
    h('input', { type: 'checkbox', checked: p[key], onchange: (e) => { p[key] = e.target.checked; save(); } }));
  const staff = h('div', { class: 'card' },
    head('staff', t.moreTitle, t.staffHint),
    option('includeClosed', t.includeClosed, t.includeClosedSub),
    option('unlink', t.unlink, t.unlinkSub));

  layout('plan',
    h('h1', {}, t.planTitle),
    // Ismail's layout (2026-12-08). Wide screens: the courses on the right, the conditions the student
    // controls on the left, the courses column exactly as tall as the conditions (its list scrolls
    // inside); the summary under both, full width. Phone: the same order in one column.
    h('div', { class: 'plan-wide' },
      h('div', { class: 'plan-courses' }, courses),
      h('div', { class: 'plan-conds' }, target, goals, offDays, lunch, busy, staff, dataNudge('plan'))),
    planSummary(),
    // One big search button under all the wishes, as wide as them.
    h('div', { class: 'dock plan-dock' }, h('div', { class: 'inner' },
      h('button', { class: 'btn primary big find-btn', onclick: () => findSchedules() }, icon('results'), h('span', {}, t.find)))));
}

// ---------- sheets ----------
// A bottom sheet (a centered window on wide screens). Scales up on open, softer down on close.
function openSheet(label, build, cls = '') {
  const bg = h('div', { class: 'sheet-bg', onclick: (e) => { if (e.target === bg) close(); }, onkeydown: (e) => { if (e.key === 'Escape') close(); } });
  const sheet = h('div', { class: 'sheet ' + cls, role: 'dialog', 'aria-modal': 'true', 'aria-label': label });
  const close = () => { bg.classList.add('is-closing'); setTimeout(() => bg.remove(), 220); };
  const show = (...kids) => { sheet.replaceChildren(...kids.flat().filter(Boolean)); sheet.querySelector('input:not([type=file]), button')?.focus(); };
  bg.append(sheet); document.body.append(bg);
  build({ show, close, sheet });
  return close;
}
const copyBtn = (text) => h('button', { class: 'btn small', onclick: async (e, el) => {
  try { await navigator.clipboard.writeText(text); el.textContent = T().copied; setTimeout(() => { el.textContent = T().copy; }, 1600); }
  catch { toast(text); }
} }, T().copy);

// ---------- donations ----------
// Jadwal is free for everyone, with every feature. A student who wants to can support it with any
// amount by bank transfer: the accounts are shown with copy buttons, and nothing is sent to us or
// checked. Shown only when site.config.json has accounts.
// When it appears (never before the student has their courses in, never pushy):
//  - a «Support» button on every page (top bar, side rail, landing), and in every footer;
//  - a short, kind note while the schedules are being found, which is when the student waits anyway;
//  - a card under the results, after a search that found schedules;
//  - a small bar after a schedule is saved as an image or to the calendar, once a visit, and not
//    while the card is already on screen.
// "Later" rests the note, the card and the bar for 7 days; opening the donation window rests them
// for 30 days (the student has seen the accounts, maybe donated); "Don't show again" rests them for
// good. All of it is kept on this device only. The buttons and the footer link stay in every case.
// Donations are on the main site only (Ismail): the demo shows nothing about them.
const canDonate = () => !IS_DEMO && (siteConfig.accounts || []).length > 0;
const DAY_MS = 24 * 60 * 60 * 1000;
let donateNudged = false, donateNoted = false;
const donateShown = () => canDonate() && !state.donateOff && Date.now() > (state.donateRest || 0);
const donateRest = (days) => { state.donateRest = Math.max(state.donateRest || 0, Date.now() + days * DAY_MS); save(); };
const donateNever = () => { state.donateOff = true; save(); toast(T().donateHidden); route(); };
const donateLater = () => { donateRest(7); route(); };

// The «Support» button and link: always there; they show once the settings say there are accounts.
function whenDonate(el) {
  el.hidden = !canDonate();
  configReady.then(() => { el.hidden = !canDonate(); });
  return el;
}
const donateButton = (cls = '') => IS_DEMO ? null : whenDonate(h('button', { class: 'donate-btn ' + cls, onclick: () => donateSheet() }, h('span', { class: 'lang-txt' }, T().donateShort), h('span', { class: 'lang-globe', 'aria-hidden': 'true' }, icon('heart'))));
// «ملاحظة»: the feedback form (feedback.js), styled like «ادعم» and the language button, beside them.
const feedbackButton = (cls = '') => IS_DEMO ? null : h('button', { class: 'donate-btn fb-btn ' + cls, 'data-track': 'feedback:button', 'aria-label': T().feedbackLink,
  onclick: () => openFeedback({ mode: IS_SAMPLE ? 'sample' : 'real' }) },
  h('span', { class: 'lang-txt' }, T().feedbackShort), h('span', { class: 'lang-globe', 'aria-hidden': 'true' }, icon('chat')));

function donateCard() {
  const t = T();
  if (!donateShown()) return null;
  return h('aside', { class: 'donate-card t-reveal', 'aria-label': t.donateTitle },
    h('span', { class: 'donate-ic', 'aria-hidden': 'true' }, icon('heart')),
    h('div', {}, h('h2', {}, t.donateCardTitle), h('p', {}, t.donateCardText)),
    h('div', { class: 'donate-actions' },
      h('button', { class: 'btn primary', onclick: () => donateSheet() }, t.donateBtn),
      h('button', { class: 'link', onclick: donateLater }, t.donateLater),
      h('button', { class: 'link', onclick: donateNever }, t.donateNever)));
}

// While the schedules are found: a kind word, and a gentle invitation.
function donateWaitCard() {
  const t = T();
  return h('aside', { class: 'donate-wait t-reveal', 'aria-label': t.donateTitle, style: `--wait:${NOTE_MS}ms` },
    h('div', { class: 'wait-load', role: 'status' }, h('span', { class: 'wait-spin', 'aria-hidden': 'true' }), h('span', {}, t.searching)),
    h('div', { class: 'wait-bar', 'aria-hidden': 'true' }, h('i')),
    h('span', { class: 'donate-ic', 'aria-hidden': 'true' }, icon('heart')),
    h('h2', {}, t.waitTitle),
    t.waitText.map((x) => h('p', {}, x)),
    h('div', { class: 'donate-actions' },
      h('button', { class: 'btn primary', onclick: () => donateSheet() }, t.donateBtn),
      h('button', { class: 'link', onclick: () => { searchingNote = false; donateLater(); } }, t.donateLater),
      h('button', { class: 'link', onclick: () => { searchingNote = false; donateNever(); } }, t.donateNever)));
}

// After a schedule is saved as an image or calendar: a small bar, once a visit, unless the card is on screen.
function donateNudge() {
  const t = T();
  const card = app.querySelector('.donate-card');
  if (donateNudged || !donateShown() || (card && card.getBoundingClientRect().top < innerHeight)) return;
  donateNudged = true;
  const bar = h('div', { class: 'donate-nudge', role: 'status' },
    h('span', {}, t.donateNudge),
    h('button', { class: 'btn small primary', onclick: () => { bar.remove(); donateSheet(); } }, t.donateBtn),
    h('button', { class: 'link', onclick: () => { bar.remove(); donateNever(); } }, t.donateNever),
    h('button', { class: 'icon-btn', 'aria-label': t.donateLater, onclick: () => { bar.remove(); donateLater(); } }, icon('close')));
  document.body.append(bar);
}

// The donation window: a warm word, then the accounts as tabs (any amount, no field to fill); each shows its IBAN, its phone number if it has one, and its QR.
function donateSheet() {
  const t = T();
  donateRest(30);
  const accounts = siteConfig.accounts || [];
  let shown = 0;
  openSheet(t.donateTitle, ({ show, close, sheet }) => {
    const grouped = (v) => v.replace(/(.{4})(?=.)/g, '$1 ');
    const nameOf = (a) => a.name || t.banks[a.id] || a.id;
    const row = (label, value, shownValue) => h('div', { class: 'd-row' },
      h('span', { class: 'd-label' }, label), h('b', { class: 'd-value', dir: 'ltr' }, shownValue || value), copyBtn(value));
    const panel = h('div', { class: 'd-panel', role: 'tabpanel' });
    const fill = () => {
      const a = accounts[shown];
      if (!a) return;
      const name = nameOf(a);
      panel.replaceChildren(
        h('div', { class: 'd-acct' + (a.qr ? ' has-qr' : '') },
          h('div', { class: 'd-lines' },
            a.iban ? row(t.donateIban, a.iban, grouped(a.iban)) : null,
            a.number ? row(a.iban ? t.donateNumber : t.donateStc, a.number) : null,
            a.number && a.iban ? h('p', { class: 'd-hint' }, t.donateNumberSame(name)) : null,
            a.holder ? h('p', { class: 'd-holder' }, t.donateHolder, ': ', h('span', { dir: 'auto' }, a.holder)) : null),
          a.qr ? h('figure', { class: 'd-qr' }, h('img', { src: a.qr, alt: t.donateQr(name), width: 150, height: 150 }), h('figcaption', {}, t.donateQrHint)) : null));
      for (const b of tabs) b.setAttribute('aria-selected', String(Number(b.dataset.i) === shown));
    };
    const tabs = accounts.map((a, i) => h('button', { class: 'd-tab', role: 'tab', 'data-i': i, 'aria-selected': String(i === shown), onclick: () => { shown = i; fill(); } }, nameOf(a)));
    show(
      h('div', { class: 'd-head' },
        h('span', { class: 'donate-ic big', 'aria-hidden': 'true' }, icon('heart')),
        h('h2', {}, t.donateTitle), h('p', {}, t.donateText)),
      accounts.length ? [h('p', { class: 'd-step' }, t.donatePick), accounts.length > 1 ? h('div', { class: 'd-tabs', role: 'tablist' }, tabs) : null, panel]
        : h('p', { class: 'msg err' }, t.donateMissing),
      h('p', { class: 'donate-note' }, t.donateNote),
      h('button', { class: 'btn big', onclick: close }, t.donateClose));
    fill();
  }, 'sheet-donate');
}

// ---------- agreeing to the terms (before the first search) ----------
// Shown like the community invitation: the handshake (handshake.js), a few plain words, and a
// checkbox that must be ticked before the search starts. Kept on this device; asked again only
// when TERMS_VERSION changes (when the terms or the privacy page change in a way that matters).
const TERMS_VERSION = '2026-12-14';
function termsSheet(then) {
  const t = T();
  let art = null;
  const box = h('input', { type: 'checkbox', id: 'terms-ok', class: 'terms-check', 'data-track': 'terms:tick' });
  const err = h('p', { class: 'terms-err', role: 'alert', hidden: true }, t.termsNeeded);
  const close = openSheet(t.termsTitle, ({ show, close: shut }) => {
    art = handshakeCanvas(t.termsArt);
    const go = () => {
      if (!box.checked) { err.hidden = false; box.focus(); return; }
      state.termsOk = TERMS_VERSION; save();
      track('click', 'terms:agree');
      art.stop(); shut(); then();
    };
    show(
      h('figure', { class: 'terms-art' }, art.el),
      h('div', { class: 'd-head' }, h('h2', {}, t.termsTitle), h('p', {}, t.termsText)),
      h('label', { class: 'terms-agree', for: 'terms-ok' }, box, h('span', { class: 'terms-tick', 'aria-hidden': 'true' }, icon('check')),
        h('span', {}, t.termsAgree, ' ', h('a', { href: '#/terms', target: '_blank', rel: 'noopener' }, t.termsTerms), t.termsAnd,
          h('a', { href: '#/privacy', target: '_blank', rel: 'noopener' }, t.termsPrivacy))),
      err,
      h('button', { class: 'btn primary big terms-go', 'data-track': 'terms:go', onclick: go }, t.termsGo),
      h('div', { class: 'invite-actions' }, h('button', { class: 'link', 'data-track': 'terms:later', onclick: () => { art.stop(); shut(); } }, t.termsLater)));
  }, 'sheet-invite sheet-terms');
  box.addEventListener('change', () => { err.hidden = true; });
  // Closed by a tap outside or Escape: the animation stops with it.
  const bg = document.querySelector('.sheet-terms')?.parentElement;
  if (bg) new MutationObserver((_, o) => { if (!bg.isConnected) { art?.stop(); o.disconnect(); } }).observe(document.body, { childList: true });
  return close;
}

// ---------- many courses (before a long search) ----------
// With many courses the search can take a minute or two: said first, with the way to make it
// faster (leave out the courses not wanted). Going on starts the long search.
function manySheet(n, then) {
  const t = T();
  return openSheet(t.manyTitle, ({ show, close }) => show(
    h('div', { class: 'd-head' }, h('h2', {}, t.manyTitle), h('p', {}, t.manyText(n))),
    h('p', { class: 'hint' }, t.manyTip),
    h('button', { class: 'btn primary big', 'data-track': 'many:go', onclick: () => { close(); then(); } }, t.manyGo),
    h('div', { class: 'invite-actions' }, h('a', { class: 'link', href: '#/plan', 'data-track': 'many:edit', onclick: close }, t.manyEdit))), 'sheet-invite');
}

// ---------- results ----------
// The course list lives on this device, and the search runs here too, in its own thread.
// While it runs, a kind note may show (see donations); then it stays at least a few seconds so it
// can be read, and the student can open the donation window meanwhile.
let searching = false, searchingNote = false, searchingLong = false;
const NOTE_MS = 5000;
// More courses than this (not counting «Leave out») can make the search long: the student is told
// first, and the search then gets up to LONG_MS instead of a few seconds.
const MANY_COURSES = 15;
const LONG_MS = 110000;
const coursesInPlay = () => state.imported.courses.filter((c) => (state.prefs.modes[c.code] || 'optional') !== 'avoid').length;
async function findSchedules(opts = {}) {
  const t = T();
  if (!state.imported) { location.hash = '#/import'; return route(); }
  const many = coursesInPlay() > MANY_COURSES;
  if (many && !opts.long) return manySheet(coursesInPlay(), () => findSchedules({ long: true }));
  // The first search asks once for agreement to the terms and privacy (again when they change).
  if (!IS_DEMO && state.termsOk !== TERMS_VERSION) return termsSheet(() => findSchedules(opts));
  if (!state.prefs.offDays.length && !state.prefs.preferOffDays.length) offDaysOpen = false;
  searching = true;
  searchingLong = many;
  // The kind note while searching: once a visit, so later searches are not slowed down.
  searchingNote = donateShown() && !donateNoted;
  if (searchingNote) donateNoted = true;
  const started = Date.now();
  location.hash = '#/results';
  route();
  try {
    const input = { courses: state.imported.courses, prefs: state.prefs };
    state.result = await solveOnDevice(input, many ? LONG_MS : IS_DEMO ? 2000 : 3000).catch(() => { throw new Error(t.busyServer); });
    shownResult = 0; state.busyDirty = false; state.dataDirty = false; save();
  } catch (e) { toast(e.message); }
  track('search', '', state.result?.results?.length ?? null, Date.now() - started);
  const left = searchingNote ? NOTE_MS - (Date.now() - started) : 0;
  if (left > 0) await new Promise((r) => setTimeout(r, left));
  searching = false; searchingNote = false; searchingLong = false;
  // The donation window may be open over the page: the results appear behind it.
  route();
}

// Course tints from the courtyard: dome green, canvas, stone, brass, sky, clay, olive.
const TINTS = ['#D3E6DA', '#ECE3CA', '#DCE4EA', '#F0DFC7', '#D6E7EC', '#EEDCD3', '#E1E8CF', '#E4E0D6', '#CFE1DD', '#EADFD0'];

function lunchBlocks(courses) {
  const p = state.prefs;
  if (!p.lunch.on) return [];
  const win = LUNCH_WINDOWS[p.lunch.slot];
  const busyAll = expandBusy(p.busy);
  const out = [];
  for (let d = 1; d <= 5; d++) {
    const busy = courses.flatMap((c) => c.meetings).filter((m) => m.day === d).concat(busyAll.filter((b) => b.day === d)).sort((a, b) => a.start - b.start);
    if (!courses.some((c) => c.meetings.some((m) => m.day === d))) continue;
    let cur = win.start;
    for (const b of busy) {
      if (b.end <= cur || b.start >= win.end) { if (b.start >= win.end) break; continue; }
      if (b.start - cur >= p.lunch.minutes) break;
      cur = Math.max(cur, b.end);
    }
    if (cur + p.lunch.minutes <= win.end) out.push({ day: d, start: cur, end: cur + p.lunch.minutes });
  }
  return out;
}

function weekGrid(result) {
  const t = T();
  const courses = result.courses;
  const busyFlat = expandBusy(state.prefs.busy);
  const all = courses.flatMap((c) => c.meetings).concat(busyFlat);
  const startH = Math.min(8, ...all.map((m) => Math.floor(m.start / 60)));
  const endH = Math.max(15, ...all.map((m) => Math.ceil(m.end / 60)));
  // Pixels per minute. On wide screens the week is at least as tall as the list of ten schedules
  // beside it, so the two columns end together.
  const ppm = Math.max(1.05, matchMedia('(min-width: 1024px)').matches ? 520 / ((endH - startH) * 60) : 0);
  const height = (endH - startH) * 60 * ppm;
  const y = (min) => (min - startH * 60) * ppm;
  const color = new Map(courses.map((c, i) => [c.code, TINTS[i % TINTS.length]]));

  const off = offDaysOf(result);
  const spans = daySpans(result);
  const hoursCol = h('div', { class: 'hours', style: `height:${height}px` });
  for (let hh = startH + 1; hh < endH; hh++) hoursCol.append(h('div', { class: 'hl', style: `top:${y(hh * 60)}px` }, t.hourMark(hh)));
  const lunches = lunchBlocks(courses);
  // Busy times ("وقت خاص"): each one shows its time and a remove button; classes under one fade.
  const busyBlocks = (d) => state.prefs.busy.map((b, i) => [b, i]).filter(([b]) => busyDays(b).includes(d)).map(([b, i]) =>
    h('div', { class: 'blk busy', 'data-busy': `${i}-${d}`, style: `top:${y(b.start)}px;height:${(b.end - b.start) * ppm}px` },
      h('b', {}, t.busyShort), h('span', {}, fmtRange(b.start, b.end)),
      h('button', { class: 'busy-x', 'aria-label': t.remove, 'data-busy-x': i, 'data-busy-d': d, onclick: (e, el) => removeBusy(Number(el.dataset.busyX), Number(el.dataset.busyD)) }, '×')));
  const underBusy = (m) => busyFlat.some((b) => b.day === m.day && b.start < m.end && m.start < b.end);
  const cols = [1, 2, 3, 4, 5].map((d) => {
    if (off.includes(d)) return h('div', { class: 'col off', 'data-day': d, style: `height:${height}px` }, h('b', {}, t.offShort), busyBlocks(d));
    const col = h('div', { class: 'col', 'data-day': d, style: `height:${height}px` });
    for (let hh = startH + 1; hh < endH; hh++) col.append(h('div', { class: 'grid-line', style: `top:${y(hh * 60)}px` }));
    col.append(...busyBlocks(d));
    for (const l of lunches.filter((x) => x.day === d)) col.append(h('div', { class: 'blk lunch', style: `top:${y(l.start)}px;height:${(l.end - l.start) * ppm}px` }, t.lunchShort));
    // Back-to-back meetings of the same course (10 minutes apart or less) are one block: one name,
    // one time, half the clutter.
    for (const c of courses) mergedMeetings(c, d).forEach(({ m, k }) => {
      const key = `${c.code}#${k}`;
      blockInfo.set(key, { c, m });
      col.append(h('div', { class: 'blk' + ((m.end - m.start) * ppm < 70 ? ' short' : '') + (underBusy(m) ? ' under-busy' : ''), 'data-flip': key, 'data-code': c.code,
        style: `top:${y(m.start)}px;height:${(m.end - m.start) * ppm}px;background:${color.get(c.code)};--edge:${EDGES[courses.indexOf(c) % EDGES.length]}` },
      h('b', {}, cname(c) || c.code), h('span', {}, fmtRange(m.start, m.end))));
    });
    return col;
  });
  const longList = h('ul', { class: 'sr-only' }, [1, 2, 3, 4, 5].map((d) => h('li', {}, t.days[d], ': ',
    off.includes(d) ? t.offShort : courses.flatMap((c) => c.meetings.filter((m) => m.day === d).map((m) => `${cname(c)} ${fmtRange(m.start, m.end)}`)).join('، '))));
  const draw = canDrawBusy();
  return h('div', { class: 'week-wrap' + (draw ? ' can-draw' : ''), 'data-h0': startH, 'data-h1': endH, 'data-ppm': ppm,
    onpointerover: weekHover, onpointerout: weekOut, onclick: weekHover, onpointermove: weekMove, onpointerdown: draw ? busyDown : null },
    state.busyDirty ? h('div', { class: 'busy-note t-reveal' }, h('span', {}, t.busyChanged), h('button', { class: 'btn primary small', onclick: () => { state.busyDirty = false; findSchedules(); } }, t.searchAgain)) : null,
    h('div', { class: 'week', 'aria-hidden': 'true', style: `grid-template-columns:var(--hours-w) ${[1, 2, 3, 4, 5].map((d) => (off.includes(d) ? 'var(--off-w)' : 'minmax(0,1fr)')).join(' ')}` },
      h('div', { class: 'dh blank' }), [1, 2, 3, 4, 5].map((d) => {
        if (off.includes(d)) return h('div', { class: 'dh off' }, t.daysShort[d]);
        const sp = spans[d], hrs = Math.round(sp.len / 60);
        return h('div', { class: 'dh' + (hrs >= 9 ? ' long' : hrs >= 7 ? ' mid' : '') }, h('span', {}, t.daysShort[d]), h('small', {}, t.dayLen(hrs)),
          h('i', { class: 'day-load', style: `--load:${Math.min(100, (sp.len / 720) * 100).toFixed(0)}%` }));
      }),
      hoursCol, cols),
    h('div', { class: 'blk-card', 'data-show': 'false', 'aria-hidden': 'true' }),
    draw ? h('div', { class: 'slot', 'data-show': 'false', 'aria-hidden': 'true' }) : null,
    longList);
}

// ---------- week table: press and drag on an empty part to mark a busy time ("وقت خاص") ----------
// Only with a mouse on wide screens; on phones busy times are set in Wishes. Times snap to half hours.
// Under the mouse, the half hour that would start the block lights up, with a soft glow around it.
const canDrawBusy = () => matchMedia('(hover: hover) and (pointer: fine) and (min-width: 1024px)').matches;
function slotAt(e, wrap) {
  const col = e.target.closest && e.target.closest('.week .col');
  if (!col || e.target.closest('.blk, .busy-x')) return null;
  const h0 = Number(wrap.dataset.h0), h1 = Number(wrap.dataset.h1), ppm = Number(wrap.dataset.ppm);
  const r = col.getBoundingClientRect();
  const min = h0 * 60 + (e.clientY - r.top) / ppm;
  const snap = Math.max(h0 * 60, Math.min(h1 * 60 - 30, Math.floor(min / 30) * 30));
  return { col, day: Number(col.dataset.day), min: snap, h0, h1, ppm, r };
}
function slotShow(wrap, at, start, end) {
  const slot = wrap.querySelector('.slot');
  if (!slot) return;
  const W = wrap.getBoundingClientRect();
  const top = at.r.top - W.top + (start - at.h0 * 60) * at.ppm;
  slot.style.translate = `${at.r.left - W.left}px ${top}px`;
  slot.style.width = `${at.r.width}px`;
  slot.style.height = `${(end - start) * at.ppm}px`;
  slot.dataset.show = 'true';
}
function slotHide(wrap) { const s = wrap.querySelector('.slot'); if (s && !wrap.classList.contains('is-drawing')) s.dataset.show = 'false'; }
function slotMove(e, wrap) {
  if (wrap.classList.contains('is-drawing')) return;
  const W = wrap.getBoundingClientRect();
  wrap.style.setProperty('--gx', `${e.clientX - W.left}px`);
  wrap.style.setProperty('--gy', `${e.clientY - W.top}px`);
  const at = slotAt(e, wrap);
  if (!at) return slotHide(wrap);
  slotShow(wrap, at, at.min, at.min + 30);
}
function busyDown(e, wrap) {
  if (e.button !== 0) return;
  const at = slotAt(e, wrap);
  if (!at) return;
  e.preventDefault();
  hideCard(wrap);
  wrap.classList.add('is-drawing');
  let a = at.min, b = at.min + 30;
  const slot = wrap.querySelector('.slot');
  const label = () => { slot.dataset.label = `${T().busyShort} · ${fmtRange(a, b)}`; };
  label();
  slotShow(wrap, at, a, b);
  const move = (ev) => {
    at.r = at.col.getBoundingClientRect();
    const min = at.h0 * 60 + (ev.clientY - at.r.top) / at.ppm;
    const cur = Math.max(at.h0 * 60, Math.min(at.h1 * 60 - 30, Math.floor(min / 30) * 30));
    a = Math.min(at.min, cur); b = Math.max(at.min, cur) + 30;
    label();
    slotShow(wrap, at, a, b);
  };
  const up = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    wrap.classList.remove('is-drawing');
    delete slot.dataset.label;
    slot.dataset.show = 'false';
    addBusy({ day: at.day, start: a, end: b });
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}
// Adds a busy time, joining it with any single-day busy time it touches on the same day.
function addBusy(nb) {
  const p = state.prefs;
  let { start, end } = nb;
  const keep = [];
  for (const b of p.busy) {
    const ds = busyDays(b);
    if (ds.length === 1 && ds[0] === nb.day && b.start <= end && start <= b.end) { start = Math.min(start, b.start); end = Math.max(end, b.end); }
    else keep.push(b);
  }
  if (keep.length >= 40) return toast(T().busyFull);
  p.busy = [...keep, { day: nb.day, start, end }];
  state.busyDirty = true;
  save(); route();
}
function removeBusy(i, day) {
  const b = state.prefs.busy[i];
  if (!b) return;
  const days = busyDays(b);
  if (day && days.length > 1) {
    const left = days.filter((d) => d !== day);
    if (left.length) setBusyDays(b, left);
    else state.prefs.busy.splice(i, 1);
  } else {
    state.prefs.busy.splice(i, 1);
  }
  state.busyDirty = true;
  save(); route();
}

// ---------- week table: hover / tap a class to see its details ----------
const blockInfo = new Map();
function cardBody(key) {
  const t = T();
  const { c, m } = blockInfo.get(key) || {};
  if (!c) return [];
  const best = c.choices[0];
  const hours = state.imported?.courses.find((x) => x.code === c.code)?.hours;
  return [
    h('strong', {}, cname(c)),
    h('div', { class: 'meta' }, `${c.code} · ${t.days[m.day]} ${fmtRange(m.start, m.end)}${hours ? ' · ' + t.hoursUnit(hours) : ''}`),
    h('ul', {}, best.sections.map((s) => h('li', {},
      h('span', { class: 'tag' }, t[s.type]), ' ', s.number,
      h('span', { class: 'tag' + (s.status === 'closed' ? ' closed' : ' open') }, t[s.status] || s.status),
      s.instructor ? h('div', { class: 'who' }, t.teacher, ': ', s.instructor) : null))),
    c.choices.length > 1 ? h('div', { class: 'meta' }, t.otherChoices(c.choices.length - 1)) : null,
    // The shortest way to the Data page: from the class the student is looking at, to its sections.
    h('button', { class: 'to-data', tabindex: '-1', onclick: () => { state.dataOpen = c.code; save(); location.hash = '#/data'; } }, t.toData, ' ', icon(state.lang === 'ar' ? 'prev' : 'next', 'ic sm')),
  ].filter(Boolean);
}
function weekHover(e, wrap) {
  // The pointer reached the open card (it holds a link to the Data page): keep it open.
  if (e.target.closest && e.target.closest('.blk-card')) { clearTimeout(wrap._hideT); return; }
  const blk = e.target.closest && e.target.closest('.blk[data-code]');
  const card = wrap.querySelector('.blk-card');
  clearTimeout(wrap._hideT);
  if (!blk) { if (e.type === 'click') hideCard(wrap); return; }
  if (wrap.dataset.hl === blk.dataset.flip && card.dataset.show === 'true') return;
  wrap.dataset.hl = blk.dataset.flip;
  for (const b of wrap.querySelectorAll('.blk[data-code]')) b.classList.toggle('is-hl', b.dataset.code === blk.dataset.code);
  wrap.classList.add('has-hl');
  const showing = card.dataset.show === 'true';
  card.replaceChildren(...cardBody(blk.dataset.flip));
  // Place the card next to the block, inside the table. It travels if already open.
  const W = wrap.getBoundingClientRect(), B = blk.getBoundingClientRect();
  const cw = Math.min(260, W.width - 16);
  card.style.width = `${cw}px`;
  const ch = card.offsetHeight;
  let x = B.left - W.left + B.width / 2 - cw / 2;
  x = Math.max(8, Math.min(W.width - cw - 8, x));
  let yy = B.bottom - W.top + 8;
  if (yy + ch > W.height - 4) yy = Math.max(8, B.top - W.top - ch - 8);
  if (!showing) { card.style.transition = 'none'; card.style.translate = `${x}px ${yy}px`; void card.offsetWidth; card.style.transition = ''; }
  else card.style.translate = `${x}px ${yy}px`;
  card.dataset.show = 'true';
}
function weekOut(e, wrap) {
  if (e.pointerType === 'touch') return;
  if (!(e.relatedTarget && wrap.contains(e.relatedTarget))) slotHide(wrap);
  if (e.relatedTarget && wrap.contains(e.relatedTarget)) {
    // A short grace time, so the pointer can cross the gap from the class to its card.
    if (!e.relatedTarget.closest('.blk[data-code]') && !e.relatedTarget.closest('.blk-card')) { clearTimeout(wrap._hideT); wrap._hideT = setTimeout(() => hideCard(wrap), 260); }
    return;
  }
  hideCard(wrap);
}
function hideCard(wrap) {
  wrap.querySelector('.blk-card').dataset.show = 'false';
  wrap.classList.remove('has-hl');
  delete wrap.dataset.hl;
  for (const b of wrap.querySelectorAll('.blk.is-hl')) b.classList.remove('is-hl');
}

function offDaysOf(res) {
  const used = new Set(res.courses.flatMap((c) => c.meetings.map((m) => m.day)));
  return [1, 2, 3, 4, 5].filter((d) => !used.has(d));
}

// Course edge colours: the darker partner of each tint, for the line at the start of a block.
const EDGES = ['#3E7D5E', '#8A7420', '#5278B0', '#9A6A1F', '#2A7F86', '#B05A4C', '#6B7A2A', '#687C8C', '#2A7F86', '#A35C8A'];
function mergedMeetings(c, d) {
  const out = [];
  c.meetings.map((m, k) => ({ m, k })).filter((x) => x.m.day === d).sort((a, b) => a.m.start - b.m.start).forEach((x) => {
    const last = out[out.length - 1];
    if (last && x.m.start - last.m.end <= 10) last.m = { ...last.m, end: Math.max(last.m.end, x.m.end) };
    else out.push({ m: { ...x.m }, k: x.k });
  });
  return out;
}
// For each day with classes: first start, last end, length, and the longest stretch without a 30-minute break.
function daySpans(res) {
  const out = {};
  for (let d = 1; d <= 5; d++) {
    const ms = res.courses.flatMap((c) => c.meetings).filter((m) => m.day === d).sort((a, b) => a.start - b.start);
    if (!ms.length) continue;
    let run = 0, runStart = ms[0].start, end = ms[0].end;
    for (const m of ms.slice(1)) {
      if (m.start - end >= 30) { run = Math.max(run, end - runStart); runStart = m.start; }
      end = Math.max(end, m.end);
    }
    run = Math.max(run, end - runStart);
    out[d] = { start: ms[0].start, end, len: end - ms[0].start, run };
  }
  return out;
}
function longestDay(res) {
  const sp = daySpans(res);
  let best = null;
  for (const d of Object.keys(sp)) if (!best || sp[d].len > best.len) best = { d: Number(d), ...sp[d] };
  return best;
}
// What is different from schedule 1, in a few plain chips: days that became free or busy, days that
// end or start at another time, the hours, and how many courses moved to another section.
function diffChips(res, base) {
  const t = T();
  if (res === base) return [];
  const a = daySpans(res), b = daySpans(base), out = [];
  for (let d = 1; d <= 5; d++) {
    if (!a[d] && b[d]) out.push(['up', t.dfOff(t.days[d])]);
    else if (a[d] && !b[d]) out.push(['dn', t.dfOn(t.days[d])]);
    else if (a[d] && b[d]) {
      if (Math.abs(a[d].end - b[d].end) >= 30) out.push([a[d].end < b[d].end ? 'up' : 'dn', t.dfEnd(t.days[d], fmt(a[d].end), fmt(b[d].end))]);
      if (Math.abs(a[d].start - b[d].start) >= 30) out.push([a[d].start > b[d].start ? 'up' : 'dn', t.dfStart(t.days[d], fmt(a[d].start), fmt(b[d].start))]);
    }
  }
  if (res.metrics.hours !== base.metrics.hours) out.push(['', t.dfHours(res.metrics.hours, base.metrics.hours)]);
  const nums = (r) => new Map(r.courses.map((c) => [c.code, c.choices.map((ch) => ch.sections.map((s) => s.number).join('+')).sort().join()]));
  const na = nums(res), nb = nums(base);
  const moved = [...na].filter(([code, v]) => nb.has(code) && nb.get(code) !== v).length;
  if (moved) out.push(['', out.length ? t.dfSecs(moved) : t.dfSame]);
  return out;
}
const chipRow = (chips, max = 4) => h('div', { class: 'diff' }, chips.slice(0, max).map(([tone, text]) => h('span', { class: tone }, text)),
  chips.length > max ? h('span', {}, `+${chips.length - max}`) : null);

// The registration slip: the numbers the student types in the portal, large, with the other sections
// that have the same times, a tick for each one registered, and one button to copy them all.
function regSlip(res) {
  const t = T();
  state.reg = state.reg || {};
  const rows = res.courses.map((c) => {
    const best = c.choices[0];
    const key = `${c.code}:${best.sections.map((s) => s.number).join('+')}`;
    return { c, best, key, alts: c.choices.slice(1).map((ch) => ch.sections.map((s) => s.number).join('+')) };
  });
  const done = rows.filter((r) => state.reg[r.key]).length;
  const text = rows.map((r) => `${r.c.code} ${cname(r.c)}: ${r.best.sections.map((s) => s.number).join(' + ')}${r.alts.length ? ` (${t.regOr} ${r.alts.join('، ')})` : ''}`).join('\n');
  return h('section', { class: 'card reg' },
    cardHead('reg', 'check', t.regTitle, t.regTip, copyBtnLabeled(text, t.regCopy)),
    h('p', { class: 'reg-progress', 'aria-live': 'polite' }, t.regProgress(done, rows.length)),
    h('ul', { class: 'reg-list' }, rows.map((r, n) => h('li', { class: state.reg[r.key] ? 'done' : '', style: `--tint:${TINTS[n % TINTS.length]}` },
      h('label', { class: 'reg-check' },
        h('input', { type: 'checkbox', checked: !!state.reg[r.key], 'aria-label': t.regMark(cname(r.c)), onchange: (e) => { state.reg[r.key] = e.target.checked; if (!e.target.checked) delete state.reg[r.key]; save(); route(); } })),
      h('div', { class: 'reg-name' }, h('b', {}, cname(r.c)),
        h('small', {}, r.c.code, r.best.sections.some((s) => s.instructor) ? ' · ' + r.best.sections.map((s) => s.instructor).filter(Boolean).join('، ') : ''),
        r.best.sections.some((s) => s.status === 'closed') ? h('span', { class: 'tag closed' }, t.closed) : null),
      h('div', { class: 'reg-num' },
        h('b', {}, r.best.sections.map((s) => s.number).join(' + ')),
        r.best.sections.length > 1 ? h('small', {}, r.best.sections.map((s) => t[s.type]).join(' + ')) : null,
        r.alts.length ? h('small', {}, t.regOr, ' ', r.alts.join('، ')) : null)))));
}
const copyBtnLabeled = (text, label) => h('button', { class: 'btn small', onclick: async (e, el) => {
  try { await navigator.clipboard.writeText(text); el.textContent = T().copied; setTimeout(() => { el.textContent = label; }, 1600); }
  catch { toast(text); }
} }, label);

function resultCard(res, i) {
  const t = T();
  const lastEnd = Math.max(0, ...res.courses.flatMap((c) => c.meetings.map((m) => m.end)));
  const off = offDaysOf(res);
  const stat = ([big, small]) => h('div', { class: 'stat' }, h('b', { 'data-swap': '' }, big), h('span', { 'data-swap': '' }, small));
  const stats = [
    [t.offDaysN(res.metrics.daysOff), off.map((d) => t.days[d]).join(t.andJoin) || '—'],
    [t.hoursN(res.metrics.hours), t.hoursRange(state.prefs.minHours, state.prefs.maxHours)],
    [lastEnd ? fmt(lastEnd) : '—', t.lastClass],
    [res.metrics.gapMinutes ? t.minShort(res.metrics.gapMinutes) : t.noGaps, t.gapsLabel]];
  const term = /^(\d{4})-(\d)$/.exec(siteConfig.term || '');
  const exportOpts = () => ({ lang: state.lang, t, fmtRange, tints: TINTS, busy: expandBusy(state.prefs.busy), lunches: lunchBlocks(res.courses),
    stats, name: cname, imported: state.imported?.courses || [], term: term ? t.termName(term[1], Number(term[2])) : '', drawLogo });
  const savePng = () => exportPng(res, exportOpts()).catch((e) => toast(e.message));
  const savePdf = () => exportPdf(res, exportOpts()).catch((e) => toast(e.message));
  // Two parts: the schedule (beside the list), and under both, page-wide: staff requests, the slip, saving.
  return [h('article', { class: 'result' },
    h('div', { class: 'stats' }, stats.map(stat),
      (() => { const L = longestDay(res); return L ? h('div', { class: 'stat' + (L.len >= 540 ? ' warn' : '') }, h('b', { 'data-swap': '' }, t.hoursLen(Math.round(L.len / 60))),
        h('span', { 'data-swap': '' }, `${t.longestDay}: ${t.days[L.d]}${L.run >= L.len - 10 && L.len >= 360 ? ' · ' + t.nonstop : ''}`)) : null; })()),
    h('div', { class: 'vs-first' }, i === 0 ? h('p', { class: 'hint' }, t.sameFirst) : [h('span', { class: 'vs-label' }, t.vsFirst), chipRow(diffChips(res, state.result.results[0]), 6)]),
    // Just above the week: the chips on one side, and on the other the save menu and the calendar.
    h('div', { class: 'res-bar' },
      h('div', { class: 'chips' },
        i === 0 ? h('span', { class: 'chip best' }, t.bestBy(t.goals[state.prefs.order[0]])) : null,
        res.needsStaff ? h('span', { class: 'chip staff' }, t.needsStaff) : null),
      h('div', { class: 'res-tools' },
        saveMenu(savePng, savePdf),
        h('button', { class: 'icon-btn tool-btn', 'aria-label': t.addCalendar, 'data-label': t.addCalendar, 'data-track': 'save:ics',
          onclick: () => { exportIcs(res, { term: siteConfig, t }); donateNudge(); } }, calIcon()))),
    linkUnsureNote(res),
    weekGrid(res),
    timelessNote(res)),
  h('div', { class: 'res-below' },
    res.needsStaff ? h('div', { class: 'note' }, h('strong', {}, t.staffAsk),
      h('ul', { class: 'reasons' }, res.staffRequests.map((q) => h('li', {}, q.kind === 'closed' ? t.askClosed(q.code, q.number) : t.askUnlinked(q.code, q.numbers))))) : null,
    // The sections of this schedule, always shown, as the slip the student registers from.
    regSlip(res))];
}

// Beside the week: a course whose theory/practical links were guessed from a mixed row order.
// It names the course, says why the link can't be known, and opens that very course on the Data
// page with its sections marked, to pin the right ones.
function linkUnsureNote(res) {
  const t = T();
  const unsure = res.courses.filter((c) => c.linkUnsure);
  if (!unsure.length) return null;
  return h('div', { class: 'note link-unsure', role: 'note' },
    h('strong', {}, '⚠ ', t.linkUnsureTitle),
    h('p', {}, t.linkUnsureBody(unsure.map((c) => cname(c)).join(t.andJoin))),
    h('div', { class: 'lu-acts' }, unsure.map((c) => h('button', { class: 'btn small', onclick: () => {
      state.dataOpen = c.code; state.dataFlag = c.code; save(); location.hash = '#/data';
    } }, icon('pin', 'ic sm'), ' ', t.linkUnsureBtn(cname(c))))));
}
// Beside the week: courses with no time at all (e.g. the graduation project). Their hours count.
function timelessNote(res) {
  const t = T();
  const list = res.courses.filter((c) => c.timeless);
  if (!list.length) return null;
  return h('div', { class: 'note timeless' },
    h('strong', {}, t.timelessTitle),
    h('ul', {}, list.map((c) => h('li', {}, h('b', {}, cname(c)), ` · ${c.code} · ${t.hoursUnit(c.hours)} · `,
      c.choices[0].sections.map((s) => s.number).join(' + ')))),
    h('p', { class: 'hint', style: 'margin:4px 0 0' }, t.timelessBody));
}

// ---------- saving: one button, a small menu with two tiles ----------
// The save button opens a card like the community QR's (white, soft shadow, grows in), with two
// square tiles: the schedule as an image, or as a PDF. A tap anywhere else, or Esc, closes it.
const svgEl = (tag, attrs) => { const e = document.createElementNS(SVGNS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
function drawn(cls, ...parts) {
  const s = svgEl('svg', { viewBox: '0 0 24 24', class: cls, 'aria-hidden': 'true' });
  s.append(...parts);
  return s;
}
// Save: a tray with an arrow going in.
const saveIcon = () => drawn('ic', svgEl('path', { d: 'M12 3.5v10.5m0 0-4-4m4 4 4-4M4.5 14.5v3A2.5 2.5 0 0 0 7 20h10a2.5 2.5 0 0 0 2.5-2.5v-3' }));
// Calendar: a page with two rings, its header line, and a plus for «add».
const calIcon = () => drawn('ic', svgEl('rect', { x: 4, y: 5.5, width: 16, height: 14.5, rx: 2.5 }),
  svgEl('path', { d: 'M4 10h16M8.5 3.5v4M15.5 3.5v4M12 12.5v5M9.5 15h5' }));
// The tiles: a picture (frame, hills, sun) and a page with a folded corner and a PDF label.
const imgTileIcon = () => drawn('tile-ic', svgEl('rect', { x: 3.5, y: 4.5, width: 17, height: 15, rx: 2.5 }),
  svgEl('path', { d: 'm3.8 16.5 5.2-5 4 3.8 2.5-2.3 4.7 4.2' }), svgEl('circle', { cx: 15.5, cy: 9, r: 1.6 }));
const pdfTileIcon = () => {
  const label = svgEl('text', { x: 12, y: 17.6, 'text-anchor': 'middle', class: 'pdf-txt' }); label.textContent = 'PDF';
  return drawn('tile-ic', svgEl('path', { d: 'M6.5 3.5h7.5l4.5 4.5v12.5H6.5zM14 3.5V8h4.5' }), svgEl('rect', { x: 3.5, y: 12.5, width: 17, height: 6.5, rx: 1.8, class: 'pdf-badge' }), label);
};
function closeSaveMenus(except) {
  for (const m of document.querySelectorAll('.save-menu.open')) {
    if (m === except) continue;
    m.classList.remove('open'); m.querySelector('.tool-btn')?.setAttribute('aria-expanded', 'false');
  }
}
document.addEventListener('click', (e) => { if (!e.target.closest?.('.save-menu')) closeSaveMenus(); });
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  const open = document.querySelector('.save-menu.open');
  if (open) { closeSaveMenus(); open.querySelector('.tool-btn')?.focus(); }
});
function saveMenu(savePng, savePdf) {
  const t = T();
  const pick = (fn) => () => { closeSaveMenus(); fn(); donateNudge(); };
  return h('div', { class: 'save-menu' },
    h('button', { class: 'icon-btn tool-btn', 'aria-label': t.saveSchedule, 'data-label': t.saveSchedule, 'aria-haspopup': 'true', 'aria-expanded': 'false',
      onclick: (e, el) => {
        const menu = el.parentNode, open = !menu.classList.contains('open');
        closeSaveMenus(menu);
        menu.classList.toggle('open', open); el.setAttribute('aria-expanded', String(open));
        if (open) setTimeout(() => menu.querySelector('.save-tile')?.focus({ preventScroll: true }), 60);
      } }, saveIcon()),
    h('div', { class: 'save-pop', role: 'group', 'aria-label': t.saveSchedule },
      h('b', { class: 'save-pop-title' }, t.saveSchedule),
      h('div', { class: 'save-tiles' },
        h('button', { class: 'save-tile', 'data-track': 'save:png', onclick: pick(savePng) }, imgTileIcon(), h('span', {}, t.tileImage)),
        h('button', { class: 'save-tile', 'data-track': 'save:pdf', onclick: pick(savePdf) }, pdfTileIcon(), h('span', {}, t.tilePdf)))));
}

function results() {
  const t = T();
  if (searching) return layout('results', h('h1', {}, t.resultsTitle),
    searchingNote ? donateWaitCard() : h('div', { class: 'search-wait' }, h('div', { class: 'spinner', role: 'status', 'aria-label': t.searching }), h('p', {}, t.searching),
      searchingLong ? h('p', { class: 'hint' }, t.searchingLong) : null));
  const r = state.result;
  if (!r) return layout('results', h('h1', {}, t.resultsTitle), h('div', { class: 'card' }, h('a', { href: '#/plan' }, t.find)));
  if (r.status === 'none' || r.status === 'invalid' || (r.status === 'timeout' && !r.results.length)) {
    const reasons = r.status === 'timeout' ? [t.timeoutNone] : (r.reasons || []).map((x) => (t.reason[x.kind] ? t.reason[x.kind](x) : x.kind)).filter(Boolean);
    return layout('results', h('h1', {}, t.resultsTitle),
      h('div', { class: 'card bad' }, h('h2', {}, t.noneTitle), h('p', {}, t.noneText), h('ul', { class: 'reasons' }, reasons.map((x) => h('li', {}, x)))),
      backToWishes('primary'));
  }
  const n = r.results.length;
  shownResult = Math.min(Math.max(0, shownResult), n - 1);
  const go = (d) => { shownResult = (shownResult + d + n) % n; route(); };
  const num = (x) => x;
  const card = resultCard(r.results[shownResult], shownResult);
  layout('results',
    h('div', { class: 'res-top' }, h('div', { class: 'h1-row' }, h('h1', {}, t.resultsTitle), tip('results', t.resultsTitle, [t.resultsTip, canDrawBusy() ? t.drawHint : null])),
      n > 1 ? h('div', { class: 'pager' },
        h('button', { class: 'icon-btn round', 'aria-label': t.prev, onclick: () => go(-1) }, icon('prev')),
        h('span', { 'aria-live': 'polite', 'data-swap': '' }, t.ofN(num(shownResult + 1), num(n))),
        h('button', { class: 'icon-btn round', 'aria-label': t.next, onclick: () => go(1) }, icon('next'))) : null),
    n > 1 ? h('div', { class: 'dots', role: 'group', 'aria-label': t.resultsTitle }, r.results.map((_, i) =>
      h('button', { 'aria-pressed': String(i === shownResult), 'aria-label': t.resultN(i + 1), onclick: () => { shownResult = i; route(); } }, num(i + 1)))) : null,
    state.dataDirty ? h('div', { class: 'busy-note t-reveal' }, h('span', {}, t.updateText), h('button', { class: 'btn primary small', onclick: () => findSchedules() }, t.updateBtn)) : null,
    !r.complete ? h('p', { class: 'note' }, t.notProven) : null,
    r.unknownTime && r.unknownTime.length ? h('p', { class: 'hint' }, t.unknownTimeNote(r.unknownTime.length)) : null,
    h('div', { class: 'res-grid' },
      // Wide screens: all schedules in a list, each with its own small week of arches.
      // The list never runs longer than the schedule beside it: it scrolls inside its own column.
      h('div', { class: 'res-side' },
        h('div', { class: 'res-side-head' }, h('span', { class: 'head-ic', 'aria-hidden': 'true' }, icon('results')),
          h('span', {}, h('b', {}, t.schedTitle), h('small', {}, t.schedSub(n)))),
        h('nav', { class: 'res-list', 'aria-label': t.schedules }, r.results.map((x, i) => {
        const last = Math.max(...x.courses.flatMap((c) => c.meetings.map((m) => m.end)));
        // Only the number and the week's shape here; the details are on the schedule once it is picked.
        return h('button', { class: 'res-item', 'aria-pressed': String(i === shownResult), 'aria-label': `${t.resultN(i + 1)}: ${t.offDaysN(x.metrics.daysOff)}, ${t.hoursN(x.metrics.hours)}, ${fmt(last)}`, onclick: () => { shownResult = i; route(); } },
          h('span', { class: 'res-n' }, i + 1),
          arcade(offDaysOf(x), 'arcade mini-arcade'));
      }))),
      h('div', { class: 'res-main' }, card[0])),
    card[1],
    dataNudge('results'),
    donateCard(),
    backToWishes());
}
let shownResult = 0;
// Back to the wishes: a clear button with a return arrow and the wishes icon, and one line on what
// the student can change there.
function backToWishes(tone = '') {
  const t = T();
  return h('a', { class: 'back-wishes ' + tone, href: '#/plan' },
    h('span', { class: 'bw-ic', 'aria-hidden': 'true' }, icon('back')),
    h('span', { class: 'bw-txt' }, h('b', {}, t.changeRules), h('small', {}, t.changeRulesSub)),
    icon('plan', 'ic bw-arrow'));
}

// A quiet pointer to the Data page, at the two moments it helps: while setting the wishes, and after
// seeing the schedules. One line, one button, and a × that hides it for good. It is not shown once the
// student has opened the Data page (wishes) or has already pinned or left out anything (results).
function dataNudge(where) {
  const t = T(), p = state.prefs;
  const hints = state.hints || {};
  const customized = Object.keys(p.lockedSections).length || Object.keys(p.excludedSections).length || Object.keys(p.lockedTeachers).length || p.blockedTeachers.length;
  if (!state.imported || hints[where] || (where === 'plan' && state.dataSeen) || (where === 'results' && customized)) return null;
  const hide = () => { state.hints = { ...(state.hints || {}), [where]: true }; save(); route(); };
  return h('aside', { class: 'nudge t-reveal', 'aria-label': t.nudgeLabel },
    h('span', { class: 'nudge-ic', 'aria-hidden': 'true' }, icon('pin')),
    h('p', {}, where === 'plan' ? t.nudgePlan : t.nudgeResults, h('small', {}, where === 'plan' ? t.nudgePlanSub : t.nudgeResultsSub)),
    h('a', { class: 'btn small', href: '#/data' }, t.nudgeBtn),
    h('button', { class: 'icon-btn', 'aria-label': t.nudgeHide, onclick: hide }, icon('close')));
}

// ---------- data ----------
// The arch the Data page showed before another was chosen (for the change animation).
let shelfFrom = null;
function data() {
  const t = T();
  if (!state.imported) return layout('data', h('h1', {}, t.dataTitle), h('div', { class: 'card' }, t.noCourses));
  const p = state.prefs;
  const rerender = () => { save(); route(); };
  const courses = state.imported.courses;
  const allSecs = courses.flatMap((c) => c.sections);
  const meetings = allSecs.flatMap((s) => (s.unknownTime ? [] : s.meetings.map((m) => ({ ...m, s }))));
  const t0 = Math.floor(Math.min(8 * 60, ...meetings.map((m) => m.start)) / 60) * 60;
  const t1 = Math.ceil(Math.max(15 * 60, ...meetings.map((m) => m.end)) / 60) * 60;
  const pct = (min) => ((min - t0) / (t1 - t0)) * 100;
  const teachers = new Set(allSecs.map((s) => s.instructor).filter(Boolean));
  const open = allSecs.filter((s) => s.status !== 'closed').length;

  // Overview: one strong line of numbers, then a heat map of when sections run.
  const SLOT = 30, slots = (t1 - t0) / SLOT;
  const heat = [1, 2, 3, 4, 5].map((d) => Array.from({ length: slots }, (_, i) => {
    const a = t0 + i * SLOT, b = a + SLOT;
    return meetings.filter((m) => m.day === d && m.start < b && m.end > a && m.s.status !== 'closed').length;
  }));
  const maxHeat = Math.max(1, ...heat.flat());
  const hoursAxis = [];
  for (let m = t0; m <= t1; m += 60) hoursAxis.push(h('span', { style: `inset-inline-start:${pct(m)}%` }, ((m / 60) > 12 ? m / 60 - 12 : m / 60)));
  const overview = h('section', { class: 'data-top' },
    h('div', { class: 'data-nums' },
      h('div', {}, h('b', {}, courses.length), h('span', {}, t.coursesTitle)),
      h('div', {}, h('b', {}, allSecs.length), h('span', {}, t.sectionsWord)),
      h('div', { class: 'ok' }, h('b', {}, open), h('span', {}, t.legendOpen)),
      h('div', { class: 'bad' }, h('b', {}, allSecs.length - open), h('span', {}, t.legendClosed)),
      h('div', {}, h('b', {}, teachers.size), h('span', {}, t.teachersLabel))),
    h('div', { class: 'card heat-card', onpointerover: heatOver, onpointerout: heatOut, onclick: heatClick, onkeydown: heatKey },
      h('div', { class: 'spread' }, h('h2', {}, t.dataDensity), h('span', { class: 'hint', style: 'margin:0' }, t.dataDensityHint)),
      h('div', { class: 'heat' },
        heat.map((row, di) => h('div', { class: 'heat-row' },
          h('span', { class: 'heat-day' }, t.daysShort[di + 1]),
          h('div', { class: 'heat-cells' }, row.map((n, i) => h('i', {
            style: `--v:${(n / maxHeat).toFixed(3)};--i:${i + di * 3}`, 'data-d': di + 1, 'data-i': i, tabindex: '0', role: 'button',
            'aria-haspopup': 'dialog', 'aria-label': `${t.days[di + 1]} ${fmtRange(t0 + i * SLOT, t0 + (i + 1) * SLOT)}: ${t.sectionsN(n)}`,
          }))))),
        h('div', { class: 'heat-axis' }, h('span', { class: 'heat-day' }), h('div', {}, hoursAxis))),
      h('div', { class: 'heat-pop', 'data-show': 'false', role: 'dialog', 'aria-hidden': 'true' })));
  // Pointing at a time in the heat map (or tapping it) lists every section that meets then.
  overview.querySelector('.heat-card')._slot = (d, i) => {
    const a = t0 + i * SLOT, b = a + SLOT;
    return courses.map((c, ci) => ({ c, ci, rows: c.sections.flatMap((s) => (s.unknownTime ? [] : s.meetings
      .filter((m) => m.day === d && m.start < b && m.end > a).slice(0, 1).map((m) => ({ s, m })))) }))
      .filter((g) => g.rows.length)
      .map((g) => ({ ...g, rows: g.rows.sort((x, y) => (x.s.status === 'closed') - (y.s.status === 'closed') || x.m.start - y.m.start) }));
  };
  overview.querySelector('.heat-card')._range = (i) => [t0 + i * SLOT, t0 + (i + 1) * SLOT];
  overview.querySelector('.heat-card')._open = (code) => {
    hidePop(document.querySelector('.heat-card'));
    choose(code);
    requestAnimationFrame(() => document.querySelector('.h1-row')?.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' }));
  };

  // The arch shelf: every course is an arch in one row that scrolls sideways. The chosen arch is
  // filled; its course shows below as one card: a week map of its sections, then the sections, each
  // with pin and leave-out. Choosing another arch swaps the card below.
  const ex = (code) => p.excludedSections[code] || [];
  const pinned = (code) => p.lockedSections[code] || [];
  const mark = (code, num, how) => {
    const pins = pinned(code).filter((x) => x !== num), outs = ex(code).filter((x) => x !== num);
    if (how === 'pin') pins.push(num); if (how === 'out') outs.push(num);
    if (pins.length) p.lockedSections[code] = pins; else delete p.lockedSections[code];
    if (outs.length) p.excludedSections[code] = outs; else delete p.excludedSections[code];
  };
  // Theory first, then the practicals linked to it, so each pair reads as one group.
  const groups = (c) => {
    const theories = c.sections.filter((s) => s.type !== 'practical');
    const used = new Set();
    const out = theories.map((th) => {
      const kids = c.sections.filter((s) => s.type === 'practical' && s.linkedTo === th.number);
      kids.forEach((k) => used.add(k)); return [th, ...kids];
    });
    const rest = c.sections.filter((s) => s.type === 'practical' && !used.has(s));
    return rest.length ? [...out, rest] : out;
  };
  const secRow = (c, s, child) => {
    const isPinned = pinned(c.code).includes(s.number), isOut = ex(c.code).includes(s.number);
    const blocked = !!s.instructor && p.blockedTeachers.includes(s.instructor);
    const teacherLocked = !!s.instructor && p.lockedTeachers[c.code] === s.instructor;
    const act = (how, ic, on, label, hint, tone) => h('button', { class: 'sa ' + tone, 'aria-pressed': String(on), title: hint, 'aria-label': `${label} ${s.number}`,
      onclick: () => { mark(c.code, s.number, on ? null : how); state.dataDirty = true; save(); route(); } }, icon(on ? 'check' : ic), h('span', {}, label));
    const teach = (on, label, hint, change, tone = '') => h('button', { class: 'ta ' + tone, 'aria-pressed': String(on), title: hint,
      onclick: () => { change(); state.dataDirty = true; save(); route(); } }, label);
    return h('li', { class: 'sr' + (child ? ' child' : '') + (isOut || blocked ? ' out' : '') + (isPinned ? ' pinned' : '') + (s.linkUnsure && state.dataFlag === c.code ? ' unsure' : ''), 'data-sec': s.number },
      h('div', { class: 'sr-id' },
        h('b', {}, s.number),
        h('span', { class: 'tag' }, t[s.type]),
        s.linkUnsure ? h('span', { class: 'tag unsure' }, t.linkUnsureTag) : null,
        s.status === 'closed' ? h('span', { class: 'tag closed' }, t.closed) : null),
      h('div', { class: 'sr-times' }, s.unknownTime ? h('span', {}, t.byArrangement)
        : s.meetings.map((m) => h('span', {}, h('i', {}, t.daysShort[m.day]), ' ', fmtRange(m.start, m.end)))),
      h('div', { class: 'sr-who' },
        h('span', { class: 'sr-name' }, s.instructor || '—'),
        s.instructor ? h('span', { class: 'sr-teach' },
          teach(teacherLocked, teacherLocked ? t.teachOnlyOn : t.teachOnly, t.actTeacherHint(s.instructor), () => {
            if (teacherLocked) delete p.lockedTeachers[c.code]; else p.lockedTeachers[c.code] = s.instructor;
          }),
          teach(blocked, blocked ? t.teachOutOn : t.teachOut, t.actBanHint(s.instructor), () => {
            p.blockedTeachers = blocked ? p.blockedTeachers.filter((x) => x !== s.instructor) : [...p.blockedTeachers, s.instructor];
          }, 'warn')) : null),
      h('div', { class: 'sr-acts' },
        act('pin', 'pin', isPinned, isPinned ? t.pinnedShort : t.pinShort, t.actPinHint, ''),
        act('out', 'ban', isOut, isOut ? t.outShort : t.excludeShort, t.actExcludeHint, 'warn')));
  };
  const courseCard = (c) => {
    const closed = c.sections.filter((s) => s.status === 'closed').length;
    const isOpen = state.dataOpen === c.code;
    const pins = pinned(c.code), outs = ex(c.code);
    const map = h('div', { class: 'cmap', 'aria-hidden': 'true' },
      [1, 2, 3, 4, 5].map((d) => h('div', { class: 'cmap-day' },
        h('span', {}, t.daysShort[d]),
        h('div', { class: 'cmap-track' }, c.sections.flatMap((s) => (s.unknownTime ? [] : s.meetings.filter((m) => m.day === d).map((m) =>
          h('i', { class: 'bar' + (s.status === 'closed' ? ' closed' : '') + (pins.includes(s.number) ? ' locked' : '') + (outs.includes(s.number) ? ' excluded' : ''), 'data-sec': s.number,
            style: `inset-inline-start:${pct(m.start)}%;width:${pct(m.end) - pct(m.start)}%` }))))))));
    const marks = [pins.length ? t.pinnedN(pins.length) : null, outs.length ? t.outN(outs.length) : null].filter(Boolean).join(' · ');
    const shown = isOpen && state.dataOpenOnly ? groups(c).map((g) => g.filter((s) => s.status !== 'closed')).filter((g) => g.length) : isOpen ? groups(c) : [];
    return h('article', { class: 'card dc' + (isOpen ? ' open' : ''), id: 'dc-' + c.code, onpointerover: dataHover, onpointerout: dataOut },
      h('div', { class: 'dc-pin' },
        h('header', { class: 'dc-head' },
          h('div', {}, h('strong', {}, cname(c)), h('div', { class: 'hint', style: 'margin:0' }, c.code, ' · ', t.hoursUnit(c.hours), marks ? h('span', { class: 'dc-marks' }, ' · ', marks) : null)),
          h('div', { class: 'dc-count' }, h('b', {}, c.sections.length), h('span', {}, t.sectionsWord))),
        h('div', { class: 'dc-bar', title: `${t.openN(c.sections.length - closed)} · ${t.closedN(closed)}` },
          h('i', { style: `flex:${c.sections.length - closed}` }), closed ? h('i', { class: 'closed', style: `flex:${closed}` }) : null),
        map,
        isOpen ? h('div', { class: 'dc-legend', 'aria-hidden': 'true' },
          h('span', {}, h('i', { class: 'k-open' }), t.legendOpen), h('span', {}, h('i', { class: 'k-closed' }), t.legendClosed),
          h('span', {}, h('i', { class: 'k-pin' }), t.legendLocked), h('span', {}, h('i', { class: 'k-out' }), t.legendOut),
          h('span', { class: 'dc-legend-tip' }, t.mapHoverHint)) : null),
      isOpen ? h('div', { class: 'dc-body t-reveal', id: 'secs-' + c.code },
        c.sections.some((s) => s.linkUnsure) ? h('div', { class: 'note link-unsure' }, h('strong', {}, '⚠ ', t.linkUnsureTitle), h('p', {}, t.linkUnsureHere)) : null,
        closed ? h('div', { class: 'seg dc-filter', role: 'group', 'aria-label': t.sectionsWord },
          h('button', { 'aria-pressed': String(!state.dataOpenOnly), onclick: () => { state.dataOpenOnly = false; save(); route(); } }, t.allSections),
          h('button', { 'aria-pressed': String(!!state.dataOpenOnly), onclick: () => { state.dataOpenOnly = true; save(); route(); } }, t.openOnly)) : null,
        h('ul', { class: 'sec-groups' }, shown.map((g) => h('li', { class: 'sg' + (g.length > 1 ? ' pair' : '') },
          h('ul', {}, g.map((s, i) => secRow(c, s, i > 0 && s.type === 'practical' && s.linkedTo))))))) : null);
  };
  if (!courses.some((c) => c.code === state.dataOpen)) state.dataOpen = courses[0]?.code || null;
  const choose = (code) => {
    if (state.dataOpen === code) return;
    shelfFrom = { code: state.dataOpen, scroll: document.querySelector('.shelf')?.scrollLeft || 0 };
    state.dataOpen = code; state.dataFlag = null; save(); route();
  };
  const arch = (c, i) => {
    const closed = c.sections.filter((s) => s.status === 'closed').length, n = c.sections.length;
    const on = state.dataOpen === c.code;
    const pins = pinned(c.code).length, outs = ex(c.code).length;
    const SHOW = 7;
    return h('button', { class: 'arch-c' + (on ? ' on' : ''), 'aria-pressed': String(on), 'data-code': c.code, style: `--tint:${TINTS[i % TINTS.length]}`,
      onclick: () => choose(c.code) },
      h('small', { class: 'arch-c-meta' }, t.hoursUnit(c.hours)),
      h('b', { class: 'arch-c-name' }, cname(c)),
      h('span', { class: 'arch-c-doors', 'aria-hidden': 'true' },
        c.sections.slice(0, SHOW).map((s) => h('i', { class: s.status === 'closed' ? 'closed' : '' })),
        n > SHOW ? h('em', {}, '+' + (n - SHOW)) : null),
      h('span', { class: 'arch-c-open' }, t.openOfN(n - closed, n)),
      pins || outs ? h('span', { class: 'arch-c-marks' }, [pins ? t.pinnedN(pins) : null, outs ? t.outN(outs) : null].filter(Boolean).join(' · ')) : null);
  };
  const shelf = h('div', { class: 'shelf', role: 'group', 'aria-label': t.coursesTitle }, courses.map(arch));
  const chosen = courses.find((c) => c.code === state.dataOpen);
  state.dataSeen = true;
  const flagged = state.dataFlag && state.dataFlag === state.dataOpen;
  save();
  layout('data', h('div', { class: 'h1-row' }, h('h1', {}, t.dataTitle), tip('data', t.dataTitle, t.dataTip)),
    shelf,
    chosen ? h('div', { class: 'dc-grid shelf-card' }, courseCard(chosen)) : null,
    updateBar(),
    h('h2', { class: 'shelf-sub' }, t.dataSummary),
    overview);
  // Keep the chosen arch in view (each choice re-draws the page, which resets the row's scroll).
  // After another arch was chosen: the row glides from where it was to the new arch, the new arch
  // grows (with a small spring) while the old one shrinks back, and the course card rises in.
  const from = shelfFrom; shelfFrom = null;
  // Came from the «link not certain» note: go straight to that course's sections.
  if (flagged) requestAnimationFrame(() => document.getElementById('secs-' + state.dataOpen)?.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' }));
  requestAnimationFrame(() => {
    const row = document.querySelector('.shelf'), sel = row && row.querySelector('.arch-c.on');
    if (!sel) return;
    const move = from && !reduceMotion();
    if (move) row.scrollLeft = from.scroll;
    const a = sel.getBoundingClientRect(), b = row.getBoundingClientRect();
    const delta = (a.left + a.width / 2) - (b.left + b.width / 2);
    if (!move) { row.scrollLeft += delta; return; }
    row.scrollBy({ left: delta, behavior: 'smooth' });
    const big = { width: '196px', minHeight: '260px' }, small = { width: '156px', minHeight: '216px' };
    sel.animate([{ ...small, transform: 'scale(.86)' }, { transform: 'scale(1.04)', offset: 0.65 }, { ...big, transform: 'scale(1)' }],
      { duration: 520, easing: 'cubic-bezier(.22,1,.36,1)' });
    const old = from.code && row.querySelector(`.arch-c[data-code="${CSS.escape(from.code)}"]`);
    if (old && old !== sel) old.animate([{ ...big, transform: 'scale(1.03)' }, { ...small, transform: 'scale(1)' }], { duration: 420, easing: 'cubic-bezier(.22,1,.36,1)' });
    const card = document.querySelector('.shelf-card');
    if (card) card.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.22,1,.36,1)' });
  });
}

// One section choice: a button with an icon and a name, and one line under it on what it does.
function secAction(ic, on, label, hint, change, tone = '') {
  return h('button', { class: 'sec-act ' + tone, 'aria-pressed': String(on), title: hint, onclick: () => {
    change();
    state.dataDirty = true;
    save(); route();
  } },
  h('span', { class: 'sec-act-ic', 'aria-hidden': 'true' }, icon(on ? 'check' : ic)),
  h('span', { class: 'sec-act-txt' }, h('b', {}, label), h('small', {}, hint)));
}
// The four choices explained once at the top of the Data page: two for a section, two for its teacher.
function actsLegend() {
  const t = T();
  const item = (ic, name, text, tone = '') => h('li', { class: tone }, h('span', { class: 'sec-act-ic', 'aria-hidden': 'true' }, icon(ic)), h('span', {}, h('b', {}, name), h('small', {}, text)));
  return h('div', { class: 'card acts-legend' },
    h('h2', {}, t.actsTitle),
    h('ul', {}, item('pin', t.pinShort, t.actPinHint), item('ban', t.excludeShort, t.actExcludeHint, 'warn'),
      item('teacher', t.teachOnly, t.actTeacherHintAny), item('ban', t.teachOut, t.actBanHintAny, 'warn')),
    h('p', { class: 'hint', style: 'margin:8px 0 0' }, t.actsAfter));
}
// After a choice changed: a bar that says the schedule does not show it yet, with the button that updates it.
function updateBar() {
  const t = T();
  if (!state.dataDirty) return null;
  return h('div', { class: 'update-bar t-reveal', role: 'status' },
    h('span', {}, state.result ? t.updateText : t.updateTextFirst),
    h('button', { class: 'btn primary', onclick: () => findSchedules() }, state.result ? t.updateBtn : t.find));
}
// Pointing at a section (in the list or on the map) lights up its bars and its row.
function dataHover(e, card) {
  const el = e.target.closest && e.target.closest('[data-sec]');
  const sec = el && el.dataset.sec;
  if (card.dataset.hl === sec) return;
  if (!sec) return dataOut(e, card, true);
  card.dataset.hl = sec;
  card.classList.add('has-hl');
  for (const x of card.querySelectorAll('[data-sec]')) x.classList.toggle('is-hl', x.dataset.sec === sec);
}
function dataOut(e, card, force) {
  if (!force && e.relatedTarget && card.contains(e.relatedTarget) && e.relatedTarget.closest('[data-sec]')) return;
  delete card.dataset.hl;
  card.classList.remove('has-hl');
  for (const x of card.querySelectorAll('.is-hl')) x.classList.remove('is-hl');
}

// ---------- the heat map's section list ----------
// Mouse: rest on a time for a moment and its sections show; moving to another time while it is
// open moves the list at once. Touch and keyboard: tap (or Enter) shows it straight away.
const HEAT_DELAY = 700;
function heatCell(e) { return e.target.closest && e.target.closest('.heat-cells i[data-d]'); }
function heatOver(e, card) {
  if (e.target.closest && e.target.closest('.heat-pop')) { clearTimeout(card._hideT); return; }
  const cell = heatCell(e);
  if (!cell || e.pointerType === 'touch') return;
  clearTimeout(card._hideT); clearTimeout(card._showT);
  if (card.querySelector('.heat-pop').dataset.show === 'true') { card._showT = setTimeout(() => showPop(card, cell), 90); return; }
  card._showT = setTimeout(() => showPop(card, cell), HEAT_DELAY);
}
function heatOut(e, card) {
  if (e.pointerType === 'touch') return;
  const to = e.relatedTarget;
  if (to && card.contains(to) && (to.closest('.heat-pop') || to.closest('.heat-cells i[data-d]'))) return;
  clearTimeout(card._showT);
  clearTimeout(card._hideT);
  card._hideT = setTimeout(() => hidePop(card), 240);
}
function heatClick(e, card) {
  const go = e.target.closest && e.target.closest('[data-go]');
  if (go) { card._open(go.dataset.go); return; }
  if (e.target.closest && e.target.closest('.heat-x')) { hidePop(card); return; }
  const cell = heatCell(e);
  if (!cell) return;
  clearTimeout(card._showT);
  if (card.dataset.at === cell.dataset.d + ':' + cell.dataset.i && card.querySelector('.heat-pop').dataset.show === 'true') hidePop(card);
  else showPop(card, cell);
}
function heatKey(e, card) {
  if (e.key === 'Escape') { const at = card.dataset.at; hidePop(card); if (at) card.querySelector(`.heat-cells i[data-d="${at.split(':')[0]}"][data-i="${at.split(':')[1]}"]`)?.focus(); return; }
  const cell = heatCell(e);
  if (cell && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); showPop(card, cell); card.querySelector('.heat-pop [data-go]')?.focus({ preventScroll: true }); }
}
function showPop(card, cell) {
  if (!card.isConnected || !cell.isConnected) return;
  const t = T();
  const d = Number(cell.dataset.d), i = Number(cell.dataset.i);
  const groups = card._slot(d, i), [a, b] = card._range(i);
  const all = groups.flatMap((g) => g.rows), open = all.filter((r) => r.s.status !== 'closed').length;
  const pop = card.querySelector('.heat-pop');
  const showing = pop.dataset.show === 'true';
  pop.replaceChildren(
    h('header', { class: 'hp-head' },
      h('div', {}, h('strong', {}, t.days[d]), h('span', { class: 'hp-time' }, fmtRange(a, b))),
      h('div', { class: 'hp-count' }, h('b', {}, all.length), h('span', {}, all.length === open ? t.sectionsWord : t.openOfN(open, all.length))),
      h('button', { class: 'heat-x', 'aria-label': t.heatPopClose }, '×')),
    all.length ? h('div', { class: 'hp-list' }, groups.map((g) => h('section', { class: 'hp-course', style: `--tint:${TINTS[g.ci % TINTS.length]};--edge:${EDGES[g.ci % EDGES.length]}` },
      h('button', { class: 'hp-c', 'data-go': g.c.code, title: t.heatPopGo },
        h('i', { 'aria-hidden': 'true' }), h('b', {}, cname(g.c)), h('span', {}, g.rows.length)),
      h('ul', {}, g.rows.map(({ s, m }) => h('li', { class: s.status === 'closed' ? 'closed' : '' },
        h('b', { class: 'hp-num' }, s.number),
        h('span', { class: 'tag' }, t[s.type]),
        h('span', { class: 'hp-when' }, fmtRange(m.start, m.end)),
        s.status === 'closed' ? h('span', { class: 'tag closed' }, t.closed) : null,
        h('span', { class: 'hp-who' }, s.instructor || '—'))))))) : h('p', { class: 'hp-empty' }, t.heatPopEmpty),
    ...(all.length ? [h('p', { class: 'hp-foot' }, t.heatPopGo)] : []));
  for (const x of card.querySelectorAll('.heat-cells i.is-on')) x.classList.remove('is-on');
  cell.classList.add('is-on');
  card.dataset.at = d + ':' + i;
  // Place it under the time (above when there is no room below), inside the card's width.
  const C = card.getBoundingClientRect(), R = cell.getBoundingClientRect();
  const w = Math.min(340, C.width - 16);
  pop.style.width = `${w}px`;
  const ph = pop.offsetHeight;
  let x = R.left - C.left + R.width / 2 - w / 2;
  x = Math.max(8, Math.min(C.width - w - 8, x));
  const below = innerHeight - R.bottom, above = R.top;
  const up = below < ph + 16 && above > below;
  const y = up ? R.top - C.top - ph - 10 : R.bottom - C.top + 10;
  pop.dataset.up = String(up);
  pop.style.setProperty('--ax', `${Math.max(14, Math.min(w - 14, R.left - C.left + R.width / 2 - x))}px`);
  if (!showing) { pop.style.transition = 'none'; pop.style.translate = `${x}px ${y}px`; void pop.offsetWidth; pop.style.transition = ''; }
  else pop.style.translate = `${x}px ${y}px`;
  pop.dataset.show = 'true';
  pop.setAttribute('aria-hidden', 'false');
  pop.setAttribute('aria-label', `${t.days[d]} ${fmtRange(a, b)}`);
  pop.querySelector('.hp-list') && (pop.querySelector('.hp-list').scrollTop = 0);
  // On a phone the list can open under the bottom tabs: bring it into view.
  if (!showing) requestAnimationFrame(() => { const P = pop.getBoundingClientRect(), tabs = document.querySelector('.tabs')?.getBoundingClientRect();
    const bottom = tabs && tabs.top > innerHeight / 2 ? tabs.top : innerHeight;
    if (P.bottom > bottom - 8) scrollBy({ top: Math.min(P.bottom - bottom + 16, P.top - 70), behavior: reduceMotion() ? 'auto' : 'smooth' }); });
  heatWatch();
}
function hidePop(card) {
  if (!card) return;
  clearTimeout(card._showT); clearTimeout(card._hideT);
  const pop = card.querySelector('.heat-pop');
  if (pop) { pop.dataset.show = 'false'; pop.setAttribute('aria-hidden', 'true'); }
  delete card.dataset.at;
  for (const x of card.querySelectorAll('.heat-cells i.is-on')) x.classList.remove('is-on');
}
// A tap or click anywhere else closes the list.
let heatWatching = false;
function heatWatch() {
  if (heatWatching) return;
  heatWatching = true;
  document.addEventListener('pointerdown', (e) => {
    const card = document.querySelector('.heat-card[data-at]');
    if (card && !(e.target.closest('.heat-pop') || e.target.closest('.heat-cells i[data-d]'))) hidePop(card);
  }, true);
}

// ---------- legal pages ----------
// Terms, privacy and refunds: tabs between the three, a title, a short summary, numbered sections,
// then a way to reach us. The texts live in legal.js (loaded only when one of these pages opens).
async function legal(name) {
  const t = T();
  layout(null, h('div', { class: 'legal', id: 'legal' }, h('div', { class: 'spinner' })));
  try {
    const { LEGAL } = await import('./legal.js');
    await configReady;
    const L = LEGAL[state.lang], page = L[name];
    const tabs = h('nav', { class: 'legal-tabs', 'aria-label': page.title }, ['terms', 'privacy', 'refund'].map((k) =>
      h('a', { href: '#/' + k, 'aria-current': k === name ? 'page' : null }, L.tabs[k])));
    const head = h('header', { class: 'legal-head' },
      h('h1', {}, page.title), h('p', { class: 'legal-lead' }, page.lead), h('span', { class: 'legal-date' }, L.updated));
    const summary = h('section', { class: 'legal-sum', 'aria-label': L.summaryTitle },
      h('h2', {}, L.summaryTitle),
      h('ul', {}, page.summary.map((x) => h('li', {}, icon('check'), h('span', {}, x)))));
    const sections = h('ol', { class: 'legal-secs' }, page.sections.map((sec, i) =>
      h('li', { class: 'legal-sec', id: 'sec-' + (i + 1) },
        h('span', { class: 'legal-n', 'aria-hidden': 'true' }, i + 1),
        h('div', {}, h('h2', {}, sec.h), sec.p.map((x) => h('p', {}, x))))));
    const contact = h('section', { class: 'legal-contact' },
      h('div', {}, h('h2', {}, L.contactTitle), h('p', {}, L.contactText)),
      h('div', { class: 'legal-contact-btns' },
        contactHref() ? h('a', { class: 'btn primary', href: contactHref(), target: '_blank', rel: 'noopener' }, siteConfig.community ? t.joinCommunity : L.contactBtn) : null,
        h('a', { class: 'btn', href: '#/' }, L.back)));
    const el = document.getElementById('legal');
    el.replaceChildren(h('div', { class: 'legal-top' }, h('a', { class: 'legal-home', href: '#/', 'aria-label': L.back }, logo(t.brand)), tabs), head, summary, sections, contact, communityCard(), footer());
    el.classList.add('t-enter');
  } catch { document.getElementById('legal').replaceChildren(h('p', {}, t.netError)); }
}

// ---------- demo site: pick a college and major (example data, courses picked ahead) ----------
let demoIndex = null, demoMajor = null, demoBusy = false;
// Loads the major, puts its picked courses in as the "import", then shows them.
function demoUse(m) {
  const chosen = m.courses.filter((c) => m.picks.includes(c.code));
  acceptImport(toImport(chosen));
  const hours = chosen.reduce((s, c) => s + (c.hours || 0), 0);
  state.prefs.maxHours = Math.max(1, Math.min(20, hours));
  state.prefs.minHours = Math.max(1, Math.min(12, state.prefs.maxHours));
  save();
}
function demoPage() {
  const t = T(), d = state.demo;
  if (!demoIndex && !demoBusy) {
    demoBusy = true;
    loadIndex().then((x) => { demoIndex = x; demoBusy = false; route(); }).catch(() => { demoBusy = false; toast(t.netError); });
  }
  if (d.major !== null && d.major !== undefined && (!demoMajor || demoMajor.id !== d.major)) {
    loadMajor(d.major).then((m) => {
      demoMajor = m;
      // A newly picked major goes straight to the wishes, like after an import on the real site.
      if (state.demo.loaded !== m.id) { state.demo.loaded = m.id; demoUse(m); location.hash = '#/plan'; }
      route();
    }).catch(() => toast(t.netError));
  }
  const rerender = () => { save(); route(); };
  const colleges = demoIndex ? [...new Set(demoIndex.map((m) => m.college))] : [];
  const current = demoIndex?.find((m) => m.id === d.major);
  const college = d.college ?? current?.college ?? null;
  const majorsOf = demoIndex ? demoIndex.filter((m) => m.college === college) : [];
  const setMajor = (id) => { d.major = id; d.loaded = null; if (id === null) { state.imported = null; state.result = null; } rerender(); };

  const where = h('div', { class: 'card demo-where' },
    h('label', {}, h('span', { class: 'demo-lbl' }, t.demoCollege),
      h('select', { disabled: !demoIndex, onchange: (e) => {
        d.college = e.target.value;
        const ms = demoIndex.filter((m) => m.college === d.college);
        setMajor(ms.length === 1 ? ms[0].id : null);
      } }, h('option', { value: '', selected: !college }, demoIndex ? t.demoChoose : t.demoLoading),
      colleges.map((c) => h('option', { value: c, selected: c === college }, c)))),
    college ? h('label', {}, h('span', { class: 'demo-lbl' }, t.demoMajor),
      h('select', { onchange: (e) => setMajor(e.target.value === '' ? null : Number(e.target.value)) },
        h('option', { value: '', selected: d.major === null }, t.demoChoose),
        majorsOf.map((m) => h('option', { value: m.id, selected: m.id === d.major }, m.major)))) : null);

  let list = null;
  if (d.major !== null && d.major !== undefined) {
    const ready = demoMajor && demoMajor.id === d.major && state.imported;
    if (!ready) list = h('div', { class: 'card' }, h('p', { class: 'hint', style: 'margin:0' }, t.demoLoading));
    else {
      const courses = state.imported.courses;
      const hours = courses.reduce((s, c) => s + (c.hours || 0), 0);
      list = h('div', { class: 'card demo-courses' },
        h('h2', {}, t.demoCourses), h('p', { class: 'hint' }, t.demoCoursesHint),
        h('div', { class: 'demo-list' }, courses.map((c) =>
          h('div', { class: 'demo-course' },
            h('span', { class: 'demo-txt' }, h('b', {}, cname(c)),
              h('small', {}, c.code, ' · ', t.hoursUnit(c.hours), ' · ', t.sectionsN(c.sections.length)))))),
        h('div', { class: 'dock' }, h('div', { class: 'inner demo-dock' },
          h('span', { class: 'demo-sum' }, t.demoPicked(courses.length, hours)),
          h('a', { class: 'btn primary big', href: '#/plan' }, t.demoGo))));
    }
  }

  layout('import',
    h('h1', {}, t.demoTitle),
    h('p', { class: 'note demo-note' }, t.demoNote),
    h('div', { class: 'demo-grid' }, h('div', {}, where), list));
}

// ---------- the sample-data demo (/demo) ----------
// The same app with a real student's course list put in for the visitor, as if just imported.
function startSample(restart) {
  const t = T();
  app.replaceChildren(h('div', { class: 'boot' }, h('span', { class: 'boot-brand' }, t.brand), h('span', { class: 'boot-bar' })), h('p', { class: 'sample-wait' }, t.sampleLoading));
  loadSample().then((x) => {
    if (restart) { state.prefs = blankPrefs(); state.result = null; state.dataSeen = false; offDaysOpen = false; offDaysStrict = false; lastOffChoice = null; }
    acceptImport({ ok: true, empty: false, ...x });
    if (!location.hash || location.hash === '#/' || location.hash.startsWith('#/import')) history.replaceState(null, '', '#/plan');
    lastPage = null;
    route();
  }).catch(() => app.replaceChildren(h('main', {}, h('div', { class: 'card bad' }, t.netError, ' ', h('a', { href: REAL_IMPORT }, t.sampleReal)))));
}
// On every page of the demo: it says the data is sample data, with the way to the real thing beside it.
function sampleBar() {
  const t = T();
  return h('div', { class: 'sample-bar', role: 'note' },
    h('a', { class: 'btn primary sample-real', href: REAL_IMPORT }, h('span', {}, t.sampleReal), icon('prev', 'ic')),
    h('p', { class: 'sample-txt' }, h('b', {}, t.sampleBadge), h('span', {}, t.sampleBanner)));
}
// The import tab of the demo: what this data is, the way to the real import, and a fresh start.
function samplePage() {
  const t = T();
  layout('import',
    h('h1', {}, t.sampleImportTitle),
    h('div', { class: 'card sample-card' },
      h('p', {}, t.sampleImportText),
      h('div', { class: 'sample-actions' },
        h('a', { class: 'btn primary big', href: REAL_IMPORT }, t.sampleReal),
        h('a', { class: 'btn big', href: '#/plan' }, t.sampleToWishes),
        h('button', { class: 'link', onclick: () => startSample(true) }, t.sampleRestart))),
    state.imported ? importDone() : null);
}
// On the real import page, before importing: a quiet second option, under the import itself,
// for anyone who wants to look around on sample data first.
function sampleFirstCard() {
  const t = T();
  return h('a', { class: 'sample-first', href: SAMPLE_PATH + '/' },
    h('span', { class: 'sample-first-ic', 'aria-hidden': 'true' }, icon('play')),
    h('span', { class: 'sample-first-txt' }, h('b', {}, t.sampleFirstTitle), h('small', {}, t.sampleFirstText)),
    h('span', { class: 'sample-first-btn' }, t.sampleFirstBtn, icon('prev', 'ic')));
}

// ---------- router ----------
function route() {
  const [path, query] = (location.hash.slice(1) || '/').split('?');
  const params = new URLSearchParams(query || '');
  switch (path) {
    case '/import': return IS_DEMO ? demoPage() : IS_SAMPLE ? samplePage() : importPage(params);
    case '/plan': return plan();
    case '/results': return results();
    case '/data': return data();
    case '/terms': case '/privacy': case '/refund': if (IS_DEMO) return home(); return legal(path.slice(1));
    default:
      // The sample demo has no home page of its own: it starts at the wishes.
      if (IS_SAMPLE) { history.replaceState(null, '', '#/plan'); return plan(); }
      return home();
  }
}
window.addEventListener('hashchange', route);

// Magnetic class blocks (like the reference GIF): the block under the mouse leans toward the
// pointer and a soft light follows it; when the mouse leaves it springs back.
let magnetEl = null;
function weekMove(e, wrap) {
  if (e.pointerType === 'touch') return;
  if (wrap && wrap.classList.contains('can-draw')) slotMove(e, wrap);
  if (reduceMotion()) return;
  const blk = e.target.closest && e.target.closest('.blk[data-code]');
  if (magnetEl && magnetEl !== blk) releaseMagnet();
  if (!blk) return;
  const r = blk.getBoundingClientRect();
  const dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2), dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
  blk.style.setProperty('--mx', (dx * 5).toFixed(2) + 'px');
  blk.style.setProperty('--my', (Math.max(-1, Math.min(1, dy)) * 4).toFixed(2) + 'px');
  blk.style.setProperty('--px', ((e.clientX - r.left) / r.width * 100).toFixed(1) + '%');
  blk.style.setProperty('--py', ((e.clientY - r.top) / r.height * 100).toFixed(1) + '%');
  blk.classList.add('is-magnet');
  magnetEl = blk;
}
function releaseMagnet() {
  if (!magnetEl) return;
  magnetEl.classList.remove('is-magnet');
  magnetEl.style.removeProperty('--mx'); magnetEl.style.removeProperty('--my');
  magnetEl = null;
}
document.addEventListener('pointerout', (e) => { if (magnetEl && !(e.relatedTarget && magnetEl.contains(e.relatedTarget))) { if (!e.relatedTarget || !e.relatedTarget.closest || e.relatedTarget.closest('.blk[data-code]') !== magnetEl) releaseMagnet(); } });

// One drawn icon for each "what it respects" point. Paths draw themselves in when the card is hovered.
const FEAT_ICONS = [
  ['M4 6h16v14H4z', 'M4 10h16', 'M8 3v4M16 3v4', 'M13.5 12.5h3.5v5h-3.5z'],                                    // days off: a week with a free column
  ['M4 12h16a8 8 0 0 1-16 0z', 'M9 4c-1.2 1.4 1.2 2.6 0 4', 'M13 4c-1.2 1.4 1.2 2.6 0 4'],                   // lunch: a warm bowl
  ['M4 8h16v11H4z', 'M9 8V5h6v3', 'M12 11.5v3l2 1.2'],                                                        // busy: a bag with a clock hand
  ['M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0z', 'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0z', 'M12 12h.01'],           // exact hours: a target
  ['M12 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z', 'M5 20c0-3.9 3.1-6.5 7-6.5s7 2.6 7 6.5', 'M15 17l1.6 1.6 3-3.2'], // staff: a person with a tick
  ['M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z', 'M9.5 18.5h5', 'M10.5 21h3'], // nothing fits: an idea
];
function featIcon(i) {
  const s = document.createElementNS(SVGNS, 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'feat-ic');
  FEAT_ICONS[i].forEach((d, k) => {
    const p = document.createElementNS(SVGNS, 'path');
    p.setAttribute('d', d); p.setAttribute('pathLength', '1'); p.style.setProperty('--k', k);
    if (i === 0 && k === 3) p.setAttribute('class', 'fill');
    s.append(p);
  });
  return s;
}

// Hero background: concentric arches (the courtyard) that draw themselves in, then a light runs
// along them; they lean a little toward the mouse.
function heroArcs() {
  const s = document.createElementNS(SVGNS, 'svg');
  s.setAttribute('viewBox', '0 0 1200 600'); s.setAttribute('class', 'l-arcs'); s.setAttribute('aria-hidden', 'true');
  s.setAttribute('preserveAspectRatio', 'xMidYMax slice');
  [560, 470, 380, 290, 200, 110].forEach((r, i) => {
    const d = `M${600 - r} 640V${640 - r * .55}A${r} ${r} 0 0 1 ${600 + r} ${640 - r * .55}V640`;
    for (const cls of ['arc', 'arc-run']) {
      const p = document.createElementNS(SVGNS, 'path');
      p.setAttribute('d', d); p.setAttribute('class', cls); p.setAttribute('pathLength', '1'); p.style.setProperty('--i', i);
      s.append(p);
    }
  });
  return s;
}
function heroParallax(e, hero) {
  if (reduceMotion() || e.pointerType === 'touch') return;
  const r = hero.getBoundingClientRect();
  hero.style.setProperty('--hx', ((e.clientX - r.left) / r.width - .5).toFixed(3));
  hero.style.setProperty('--hy', ((e.clientY - r.top) / r.height - .5).toFixed(3));
}

// Wishes: a live summary under the courses (fills the wide screen with something useful).
function planSummary() {
  const t = T(), p = state.prefs, cs = state.imported.courses;
  const by = { required: [], optional: [], avoid: [] };
  for (const c of cs) by[p.modes[c.code] || 'optional'].push(c);
  const hrs = (list) => list.reduce((s, c) => s + (c.hours || 0), 0);
  const req = hrs(by.required), opt = hrs(by.optional), lo = p.minHours, hi = p.maxHours;
  const max = Math.max(hi, req + opt, 1);
  const pct = (v) => `${Math.min(100, (v / max) * 100).toFixed(1)}%`;
  return h('div', { class: 'card sum-card' },
    cardHead('sum', 'sum', t.sumTitle, null, h('span', { class: 'sum-target' }, t.sumTarget(lo, hi))),
    h('div', { class: 'sum-bar', role: 'img', 'aria-label': `${t.required} ${req}, ${t.optional} ${opt}, ${t.sumTarget(lo, hi)}` },
      h('i', { class: 'req', style: `width:${pct(req)}` }),
      h('i', { class: 'opt', style: `width:${pct(opt)}` }),
      h('b', { class: 'goal-band', style: `inset-inline-start:${pct(lo)};width:calc(${pct(hi)} - ${pct(lo)})` })),
    h('div', { class: 'sum-legend' },
      h('span', { class: 'req' }, h('b', { 'data-swap': '' }, by.required.length), ' ', t.required, ' · ', t.hoursN(req)),
      h('span', { class: 'opt' }, h('b', { 'data-swap': '' }, by.optional.length), ' ', t.optional, ' · ', t.hoursN(opt)),
      h('span', { class: 'avo' }, h('b', { 'data-swap': '' }, by.avoid.length), ' ', t.avoid)),
    h('p', { class: 'hint', style: 'margin:10px 0 0' }, req > hi ? t.sumTooMuch : req + opt < lo ? t.sumTooLittle : t.sumOk));
}


// Import: after importing, what came in at a glance: three big numbers, one open/closed bar, the
// courses as a short list (each with its colour, hours and sections), then the two ways on: the next
// step (wishes) and the details (Data). Kept simple on purpose: the Data page has the rest.
function importDone() {
  const t = T(), imp = state.imported, cs = imp.courses;
  const secs = cs.reduce((n, c) => n + c.sections.length, 0);
  const closed = cs.reduce((n, c) => n + c.sections.filter((s) => s.status === 'closed').length, 0);
  const hours = cs.reduce((n, c) => n + (c.hours || 0), 0);
  const teachers = new Set(cs.flatMap((c) => c.sections.map((s) => s.instructor)).filter(Boolean)).size;
  const tile = (n, label, cls = '') => h('div', { class: 'id-tile ' + cls }, h('b', {}, n), h('span', {}, label));
  return h('section', { class: 'card id-card t-reveal', 'aria-label': t.importDone },
    h('div', { class: 'id-head' },
      h('span', { class: 'id-check', 'aria-hidden': 'true' }, icon('check')),
      h('div', {}, h('h2', {}, t.importDone), h('p', { class: 'hint', style: 'margin:0' }, t.importDoneSub))),
    h('div', { class: 'id-tiles' },
      tile(cs.length, t.coursesTitle), tile(hours, t.hoursWord), tile(secs, t.sectionsWord), tile(teachers, t.teachersLabel)),
    h('div', { class: 'id-open', title: `${t.openN(secs - closed)} · ${t.closedN(closed)}` },
      h('div', { class: 'id-open-bar', 'aria-hidden': 'true' }, h('i', { style: `flex:${secs - closed}` }), closed ? h('i', { class: 'closed', style: `flex:${closed}` }) : null),
      h('div', { class: 'id-open-legend' }, h('span', { class: 'o' }, t.openN(secs - closed)), closed ? h('span', { class: 'c' }, t.closedN(closed)) : null)),
    imp.counts.unknownTime ? h('p', { class: 'hint', style: 'margin:10px 0 0' }, t.unknownTimeNote(imp.counts.unknownTime)) : null,
    warningsList(imp.warnings),
    h('ul', { class: 'id-courses' }, cs.map((c, i) => h('li', { style: `--i:${i};--tint:${TINTS[i % TINTS.length]}` },
      h('span', { class: 'id-dot', 'aria-hidden': 'true' }),
      h('span', { class: 'id-name' }, h('b', {}, cname(c)), h('small', {}, c.code)),
      h('span', { class: 'id-meta' }, h('b', {}, c.hours || '—'), h('small', {}, t.hoursWord)),
      h('span', { class: 'id-meta' }, h('b', {}, c.sections.length), h('small', {}, t.sectionsWord))))),
    h('div', { class: 'id-next' },
      h('a', { class: 'btn primary big', href: '#/plan' }, t.goPlan),
      h('a', { class: 'id-data', href: '#/data' },
        h('span', { class: 'id-data-ic', 'aria-hidden': 'true' }, icon('data')),
        h('span', {}, h('b', {}, t.seeData), h('small', {}, t.seeDataSub)),
        icon(state.lang === 'ar' ? 'prev' : 'next'))));
}


// Bottom of the example week (2:00 PM), used by the story pictures.
const TRY_T1 = 840;

// ---------- Landing: steps, each with a small live preview of its screen ----------
function stepsSection(reveal) {
  const t = T();
  // Each picture is a small copy of that screen as it looks in the app today.
  const preview = (i) => {
    if (i === 0) {
      // The portal page with the «جدول» bookmark: one press, and the courses arrive.
      return h('div', { class: 'pv pv-import', 'aria-hidden': 'true' },
        h('div', { class: 'pv-browser' },
          h('div', { class: 'pv-bmbar' }, h('span', { class: 'pv-bm' }, h('i', {}), t.brand), h('span', { class: 'pv-bm ghost' }), h('span', { class: 'pv-bm ghost' })),
          h('div', { class: 'pv-page' }, h('b', {}, t.stepPortalPage), h('i', {}), h('i', {}), h('i', {}))),
        h('div', { class: 'pv-got' }, icon('check'), h('span', {}, t.stepGot(12, 144))));
    }
    if (i === 1) {
      // A course with «لازم · إن ناسب · لا أريده», and the order of what matters most.
      return h('div', { class: 'pv pv-wish', 'aria-hidden': 'true' },
        h('div', { class: 'pv-course' }, h('span', { class: 'pv-cname' }, t.stepCourse),
          h('span', { class: 'pv-seg' }, h('i', {}), h('span', {}, t.required), h('span', {}, t.optional), h('span', {}, t.avoid))),
        h('div', { class: 'pv-goals' }, ['daysOff', 'gaps'].map((k, n) => h('div', { class: 'pv-goal', style: `--k:${n}` }, h('b', {}, n + 1), h('span', {}, t.goals[k]), h('i', {})))));
    }
    // The results: the best schedule's numbers, and the list of the best schedules beside it.
    const offs = [[1, 2, 4], [2, 4], [1, 5]];
    return h('div', { class: 'pv pv-res', 'aria-hidden': 'true' },
      h('div', { class: 'pv-stats' }, h('span', {}, h('b', {}, '3'), ' ', t.stepDaysOff), h('span', {}, h('b', {}, '16'), ' ', t.hoursWord), h('span', {}, h('b', {}, t.stepNoGaps))),
      offs.map((off, k) => h('div', { class: 'pv-item', style: `--k:${k}` }, h('b', {}, k + 1), arcade(off, 'arcade pv-arc'))));
  };
  const items = [[t.step1, t.step1t], [t.step2, t.step2t], [t.step3, t.step3t]];
  return h('section', { class: 'l-steps', id: 'how' },
    reveal(h('h2', {}, t.landStepsTitle)),
    h('ol', {}, items.map(([a, b], i) =>
      reveal(h('li', { style: `--d:${i}` }, h('span', { class: 'l-step-n' }, i + 1), preview(i), h('strong', {}, a), h('p', {}, b))))));
}

// ---------- Landing: features as a mixed-size grid, each with a small live picture ----------
function bentoSection(reveal) {
  const t = T();
  const pic = (i) => {
    if (i === 0) return arcade([2, 4], 'arcade b-arc');
    if (i === 1) {
      const hours = ['10', '11', '12', '1'].map((x) => h('span', {}, x));
      return h('div', { class: 'b-lunch' },
        h('div', { class: 'b-line' }, hours),
        h('div', { class: 'b-track' }, h('i', { class: 'b-c1' }), h('i', { class: 'b-meal' }, t.lunchShort), h('i', { class: 'b-c2' })));
    }
    if (i === 2) return h('div', { class: 'b-busy' }, h('i', {}), h('i', { class: 'b-hatch' }), h('i', {}));
    if (i === 3) return h('div', { class: 'b-hours' }, h('b', { class: 'b-odo' }, '18'), h('span', {}, t.hoursMatch));
    if (i === 4) return h('div', { class: 'b-staff' }, h('span', {}, t.staffAsk), h('b', {}, t.askClosed('1101', '1303')));
    return h('div', { class: 'b-none' }, h('b', {}, t.noneTitle), h('span', {}, t.reason.blockingRule({ rule: 'lunch' })));
  };
  return h('section', { class: 'l-feats', id: 'features' },
    reveal(h('h2', {}, t.landFeatTitle)),
    h('div', { class: 'bento' }, t.landFeats.map(([a, b], i) =>
      reveal(h('div', { class: `l-feat b-${i}`, style: `--d:${i % 3}`, onpointerenter: i === 3 ? (e, el) => bentoHours(el) : null },
        h('div', { class: 'b-pic', 'aria-hidden': 'true' }, pic(i)),
        h('div', { class: 'b-txt' }, h('span', { class: 'l-feat-ic', 'aria-hidden': 'true' }, featIcon(i)), h('div', {}, h('strong', {}, a), h('p', {}, b))))))));
}
let bentoTimer = 0;
function bentoHours(card) {
  // The hours count up to the target, rolling only the digits that change.
  const el = card.querySelector('.b-odo');
  if (!el || bentoTimer || reduceMotion()) return;
  let v = 12;
  el.textContent = '12';
  bentoTimer = setInterval(() => {
    const prev = String(v);
    v += 1;
    el.textContent = String(v);
    rollDigits(el, prev, String(v), 1);
    if (v >= 18) { clearInterval(bentoTimer); bentoTimer = 0; }
  }, 220);
}

// ---------- Landing: questions and answers ----------
function faqSection(reveal) {
  const t = T();
  return h('section', { class: 'l-faq', id: 'faq' },
    reveal(h('h2', {}, t.faqTitle)),
    h('div', { class: 'faq-list' }, t.faq.map(([q, a], i) =>
      reveal(h('details', { class: 'faq', style: `--d:${i % 3}` },
        h('summary', {}, h('span', {}, q), h('i', { 'aria-hidden': 'true' })),
        h('p', {}, typeof a === 'function' ? a(siteConfig) : a))))));
}


// ---------- Landing, round 2: bolder hero, moving strip, scroll story, pointer light ----------

// Split a title into words so each one can rise in turn (a whole Arabic word stays joined).
function words(text) {
  return text.split(' ').map((w, i, a) => h('span', { class: 'w', style: `--wi:${i}` }, w + (i < a.length - 1 ? ' ' : '')));
}

// Magnetic button: it leans a few pixels toward the pointer, and its arrow slides ahead.
function magnet(e, el) {
  if (reduceMotion() || e.pointerType === 'touch') return;
  const r = el.getBoundingClientRect();
  el.style.setProperty('--mx', (((e.clientX - r.left) / r.width - .5) * 10).toFixed(1) + 'px');
  el.style.setProperty('--my', (((e.clientY - r.top) / r.height - .5) * 8).toFixed(1) + 'px');
}
function unmagnet(e, el) { el.style.removeProperty('--mx'); el.style.removeProperty('--my'); }

// Floating result tags around the hero week; they drift with the mouse at different depths.
function heroTags() {
  const t = T();
  const tags = [
    ['ok', t.heroTagClash, 'a'],
    ['off', t.landDaysOffLabel, 'b'],
    ['lunch', t.lunchTitle, 'c'],
  ];
  return h('div', { class: 'l-tags', 'aria-hidden': 'true' }, tags.map(([k, label, pos]) =>
    h('span', { class: `l-tag l-tag-${pos}` }, h('i', { class: `l-tag-dot ${k}` }), label)));
}

// Scroll story: one sticky week, three short chapters. As each chapter reaches the middle of the
// screen, the week changes: all sections (crowded, clashing) → your wishes filter them → the best week.
function seeded(n) { let x = 7; return () => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648; }; }
function storySection(reveal) {
  const t = T();
  const r = seeded();
  const noise = Array.from({ length: 22 }, (_, i) => {
    const d = 1 + Math.floor(r() * 5), a = 450 + Math.floor(r() * 6) * 60, len = r() < .5 ? 50 : 100;
    return h('i', { class: 'st-b st-noise c' + (i % 6) + (r() < .45 ? ' st-drop' : ''), style: `--x:${d - 1};--y:${((a - DEMO_T0) / (TRY_T1 - DEMO_T0)).toFixed(4)};--h:${(len / (TRY_T1 - DEMO_T0)).toFixed(4)};--n:${i};--c:${i % 6}` });
  });
  const final = DEMO[0].m.flatMap((ms, ci) => ms.map(([d, a, z], k) =>
    h('i', { class: 'st-b st-final c' + ci, style: `--x:${d - 1};--y:${((a - DEMO_T0) / (TRY_T1 - DEMO_T0)).toFixed(4)};--h:${((z - a) / (TRY_T1 - DEMO_T0)).toFixed(4)};--n:${ci * 2 + k};--c:${ci}` }, h('span', {}, t.demoCourses[ci]))));
  const off = DEMO[0].off;
  return h('section', { class: 'l-story', id: 'story' },
    reveal(h('h2', {}, t.storyTitle)),
    h('div', { class: 'st-wrap' },
      h('div', { class: 'st-visual', 'aria-hidden': 'true' },
        h('div', { class: 'st-card', 'data-stage': '1' },
          h('div', { class: 'st-head' }, h('b', { class: 'st-count' }, t.story[0][2]), h('span', { class: 'l-demo-tag' }, t.landSample)),
          h('div', { class: 'st-week' },
            [1, 2, 3, 4, 5].map((d) => h('div', { class: 'st-day' + (off.includes(d) ? ' is-off' : '') }, h('span', {}, t.daysShort[d]))),
            h('div', { class: 'st-busy' }),
            h('div', { class: 'st-blocks' }, noise, final)))),
      h('ol', { class: 'st-steps' }, t.story.map(([title, text], i) =>
        h('li', { class: 'st-step', 'data-step': i + 1 }, h('span', { class: 'st-n' }, i + 1), h('h3', {}, title), h('p', {}, text))))));
}
function startStory() {
  const card = document.querySelector('.st-card');
  if (!card) return;
  const t = T();
  const steps = [...document.querySelectorAll('.st-step')];
  const setStage = (n) => {
    if (card.dataset.stage === String(n)) return;
    card.dataset.stage = String(n);
    const c = card.querySelector('.st-count');
    c.textContent = t.story[n - 1][2]; replay(c, 't-swap');
    steps.forEach((s, i) => s.classList.toggle('is-on', i === n - 1));
  };
  steps[0].classList.add('is-on');
  const io = new IntersectionObserver((es) => {
    for (const e of es) if (e.isIntersecting) setStage(Number(e.target.dataset.step));
  }, { rootMargin: '-45% 0px -45% 0px' });
  steps.forEach((s) => io.observe(s));
}

// A soft light follows the pointer across cards (steps, features, questions, try-it panel).
function startSpotlights() {
  if (reduceMotion()) return;
  for (const el of document.querySelectorAll('.l-steps li, .bento .l-feat, .faq, .l-try-panel, .st-step')) {
    el.classList.add('l-spot-card');
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      el.style.setProperty('--sx', `${e.clientX - r.left}px`);
      el.style.setProperty('--sy', `${e.clientY - r.top}px`);
    });
  }
  // The hero light follows the pointer too.
  const hero = document.querySelector('.l-hero');
  hero?.addEventListener('pointermove', (e) => {
    const r = hero.getBoundingClientRect();
    hero.style.setProperty('--sx', `${e.clientX - r.left}px`);
    hero.style.setProperty('--sy', `${e.clientY - r.top}px`);
  });
}



// Pause the marquee loop, and the hero's loops (light along the arches, floating tags), while they are off screen.
function startSpace() {
  for (const el of document.querySelectorAll('.l-hero')) new IntersectionObserver(([e]) => el.classList.toggle('is-off', !e.isIntersecting)).observe(el);
}

// Keep the interface on this device (the build makes /sw.js). Later visits load it from the device,
// and the site works without internet. When a new version is ready, the page
// reloads once to show it (saved choices are kept in local storage).
// This page answering an /api/ or /cdn-cgi/ address (the owner's /api/stats, or Cloudflare Access
// coming back from sign-in) means an offline copy took the visit: older workers answered every
// address with this page. Drop them and load the address again from the network, once per tab.
const STRAY = /^\/(api|cdn-cgi)\//.test(location.pathname);
if (STRAY && 'serviceWorker' in navigator && !sessionStorage.getItem('jadwal.worker-reset')) {
  sessionStorage.setItem('jadwal.worker-reset', '1');
  navigator.serviceWorker.getRegistrations().then((list) => Promise.all(list.map((r) => r.unregister()))).catch(() => {}).finally(() => location.reload());
}
if (!IS_DEMO && !STRAY && 'serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  const hadWorker = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadWorker && !reloaded) { reloaded = true; location.reload(); } });
  navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => {});
}

// Start (kept last, so every const above is ready before the first render).
// The sample demo fills in its courses first (only when it has none yet), then opens.
if (IS_SAMPLE && !state.imported) startSample();
else route();
// How the site is used (no personal data): see track.js.
startTracking(IS_DEMO ? 'demo' : IS_SAMPLE ? 'sample' : 'real');
// The owner's replies to this browser's feedback (see feedback.js). Not on the demo site.
if (!IS_DEMO) checkReplies();
refreshSections();
// Donation accounts and the WhatsApp links come from /config.json: draw the app pages again
// once they arrive (the landing page fills its own parts).
configReady.then(() => { if ((location.hash || '#/') !== '#/') route(); });
// The community invitation, every 3 minutes of use (see communityInvite).
configReady.then(startCommunityInvite);
