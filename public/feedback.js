// The «ملاحظة» button on every page: a short form (which part of the site, why, and a few words if
// the student wants), a check mark and a thank-you when it is sent, and the owner's reply shown to
// this browser on a later visit. The server checks everything again (functions/api/feedback.js).
// Everything typed is shown back with textContent only, never as HTML.
import { anonId, track } from './track.js';
import { freshToken } from './pass.js';

export const MAX_TEXT = 1000;
const STORE = 'jadwal.fb';
const CHECK_EVERY = 20 * 60 * 1000; // look for replies at most every 20 minutes
const KEEP_LOOKING = 120 * 24 * 3600e3; // and only for 120 days after the last note sent

const WORDS = {
  ar: {
    fab: 'ملاحظة', fabLabel: 'أرسل ملاحظة أو اطلب مساعدة',
    title: 'ملاحظة أو مساعدة', lead: 'نقرأ كل ملاحظة، ونرد عليك هنا في الموقع.',
    section: 'وين المشكلة أو الملاحظة؟', reason: 'وش السبب؟',
    text: 'وصف', optional: '(اختياري)', needed: '(اكتب كلمتين)',
    placeholder: 'اكتب اللي صار أو اقتراحك…', placeholderNeeded: 'وضّح لنا بكلمتين…',
    send: 'أرسل الملاحظة', sending: 'جارٍ الإرسال…', cancel: 'إلغاء', close: 'إغلاق',
    privacy: 'نحفظ ملاحظتك مع رقم عشوائي لهذا الجهاز عشان يوصلك ردنا هنا. ما نعرف اسمك ولا رقمك الجامعي.',
    thanks: 'شكرًا لك!', thanksText: 'وصلتنا ملاحظتك. لو رددنا عليها بيطلع لك الرد هنا لما تفتح الموقع.',
    err: { pick: 'اختر القسم والسبب أولاً.', 'text-needed': 'اكتب كلمتين توضّح الملاحظة.', limit: 'أرسلت ملاحظات كثيرة. جرّب بعد شوي.', check: 'ما قدرنا نتحقق إنك مو روبوت. جرّب مرة ثانية.', net: 'ما قدرنا نرسلها. تأكد من النت وجرّب مرة ثانية.', other: 'صار خطأ. جرّب مرة ثانية.' },
    count: (n, m) => `${n} / ${m}`,
    replyTitle: (n) => (n > 1 ? 'وصلتك ردود على ملاحظاتك' : 'وصلك رد على ملاحظتك'),
    yourNote: 'ملاحظتك', ourReply: 'ردّ جدول', gotIt: 'تمام، شكرًا',
    sections: { site: 'الموقع كامل', home: 'الرئيسية', import: 'الاستيراد', plan: 'الرغبات', results: 'النتائج', data: 'البيانات', donate: 'التبرع', other: 'أخرى' },
    reasons: { bug: 'مشكلة أو خطأ', import: 'الاستيراد ما اشتغل', wrong: 'معلومة أو نتيجة غلط', slow: 'بطء أو تعليق', design: 'الشكل والتصميم', idea: 'اقتراح أو فكرة', thanks: 'شكر', other: 'أخرى' },
  },
  en: {
    fab: 'Feedback', fabLabel: 'Send feedback or ask for help',
    title: 'Feedback or help', lead: 'We read every note, and reply to you here on the site.',
    section: 'Which part is it about?', reason: 'What is it?',
    text: 'Details', optional: '(optional)', needed: '(a few words, please)',
    placeholder: 'Tell us what happened, or your idea…', placeholderNeeded: 'Tell us in a few words…',
    send: 'Send', sending: 'Sending…', cancel: 'Cancel', close: 'Close',
    privacy: 'Your note is kept with a random number for this device, so our reply reaches you here. We never know your name or student number.',
    thanks: 'Thank you!', thanksText: 'We got your note. If we reply, you will see it here next time you open the site.',
    err: { pick: 'Pick the part and the reason first.', 'text-needed': 'Add a few words about it.', limit: 'You sent a lot of notes. Try again in a little while.', check: 'We could not check that you are not a robot. Try again.', net: 'It did not send. Check your connection and try again.', other: 'Something went wrong. Try again.' },
    count: (n, m) => `${n} / ${m}`,
    replyTitle: (n) => (n > 1 ? 'Replies to your notes' : 'A reply to your note'),
    yourNote: 'Your note', ourReply: 'From Jadwal', gotIt: 'Got it, thanks',
    sections: { site: 'Whole site', home: 'Home', import: 'Import', plan: 'Wishes', results: 'Results', data: 'Data', donate: 'Donations', other: 'Other' },
    reasons: { bug: 'Problem or error', import: 'Import did not work', wrong: 'Wrong info or result', slow: 'Slow or stuck', design: 'Look and design', idea: 'Idea or suggestion', thanks: 'Thanks', other: 'Other' },
  },
};
export const SECTIONS = Object.keys(WORDS.ar.sections);
export const REASONS = Object.keys(WORDS.ar.reasons);
const W = () => WORDS[document.documentElement.lang === 'en' ? 'en' : 'ar'];

// ---------- small DOM helpers (text only, never HTML) ----------
const SVGNS = 'http://www.w3.org/2000/svg';
function el(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return e;
}
function svg(paths, cls, box = '0 0 24 24') {
  const s = document.createElementNS(SVGNS, 'svg');
  s.setAttribute('viewBox', box); s.setAttribute('class', cls); s.setAttribute('aria-hidden', 'true');
  for (const [tag, at] of paths) { const p = document.createElementNS(SVGNS, tag); for (const [k, v] of Object.entries(at)) p.setAttribute(k, v); s.append(p); }
  return s;
}
const bubble = () => svg([['path', { d: 'M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-7l-4.5 3.5V16H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM8.5 9.5h7M8.5 12.5h4' }]], 'ic');

const load = () => { try { return JSON.parse(localStorage.getItem(STORE) || '{}') || {}; } catch { return {}; } };
const keep = (v) => { try { localStorage.setItem(STORE, JSON.stringify({ ...load(), ...v })); } catch { /* private mode */ } };

// The part of the site the student is on, picked first in the form.
export function sectionOf(hash) {
  const p = (String(hash || '').slice(1) || '/').split('?')[0];
  return { '/': 'home', '/import': 'import', '/plan': 'plan', '/results': 'results', '/data': 'data', '/refund': 'donate' }[p] || 'site';
}
const deviceKind = () => {
  try {
    if (matchMedia('(pointer: coarse)').matches) return Math.min(screen.width, screen.height) >= 600 ? 'tablet' : 'phone';
    return 'computer';
  } catch { return ''; }
};

// Same cleaning as the server, so the counter matches what is kept.
export const textLength = (s) => [...String(s).trim()].length;

async function post(body) {
  const r = await fetch('/api/feedback', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), credentials: 'same-origin' });
  let out = {};
  try { out = await r.json(); } catch { /* no body */ }
  return { ok: r.ok && out.ok === true, error: out.error || (r.ok ? '' : 'other'), data: out };
}

// ---------- the sheet ----------
function sheet(cls) {
  const bg = el('div', { class: 'sheet-bg fb-bg', 'data-no-track': '' });
  const box = el('div', { class: 'sheet fb-sheet ' + cls, role: 'dialog', 'aria-modal': 'true' });
  const before = document.activeElement;
  const close = () => {
    document.removeEventListener('keydown', onKey);
    bg.classList.add('is-closing');
    setTimeout(() => bg.remove(), 220);
    if (before && before.focus) try { before.focus(); } catch { /* gone */ }
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  bg.addEventListener('click', (e) => { if (e.target === bg) close(); });
  document.addEventListener('keydown', onKey);
  bg.append(box);
  document.body.append(bg);
  return { box, close };
}

function chips(name, keys, words, picked, onPick) {
  return el('div', { class: 'fb-chips', role: 'radiogroup' }, keys.map((k) =>
    el('label', { class: 'fb-chip' },
      el('input', { type: 'radio', name, value: k, checked: k === picked, onchange: () => onPick(k) }),
      el('span', {}, words[k]))));
}

export function openFeedback(opts = {}) {
  const w = W();
  const mode = opts.mode || 'real';
  const { box, close } = sheet('fb-form-sheet');
  box.setAttribute('aria-labelledby', 'fb-title');
  let section = SECTIONS.includes(opts.section) ? opts.section : sectionOf(location.hash);
  let reason = '';
  let busy = false;

  const needsText = () => section === 'other' || reason === 'other';
  const textLabelNote = el('span', { class: 'fb-opt' }, w.optional);
  const area = el('textarea', { id: 'fb-text', rows: '4', maxlength: String(MAX_TEXT), placeholder: w.placeholder, dir: 'auto' });
  const counter = el('span', { class: 'fb-count', dir: 'ltr' }, w.count(0, MAX_TEXT));
  const err = el('p', { class: 'fb-err', role: 'alert', hidden: true });
  const sendBtn = el('button', { class: 'btn primary big fb-send', type: 'submit' }, w.send);
  const refresh = () => {
    const n = textLength(area.value);
    counter.textContent = w.count(n, MAX_TEXT);
    counter.classList.toggle('is-near', n > MAX_TEXT * 0.9);
    textLabelNote.textContent = needsText() ? w.needed : w.optional;
    area.placeholder = needsText() ? w.placeholderNeeded : w.placeholder;
    sendBtn.disabled = busy;
  };
  area.addEventListener('input', () => { err.hidden = true; refresh(); });
  const showErr = (code) => { err.textContent = w.err[code] || w.err.other; err.hidden = false; };

  const form = el('form', { class: 'fb-form', novalidate: true, onsubmit: async (e) => {
    e.preventDefault();
    if (busy) return;
    if (!section || !reason) return showErr('pick');
    if (needsText() && textLength(area.value) < 3) { area.focus(); return showErr('text-needed'); }
    busy = true; err.hidden = true; sendBtn.textContent = w.sending; refresh();
    let res;
    try {
      const token = await freshToken('feedback').catch(() => null);
      if (token === null) res = { ok: false, error: 'check' };
      else {
        res = await post({ do: 'send', anon: anonId(), section, reason, text: area.value.slice(0, MAX_TEXT), page: (location.hash.slice(1) || '/').split('?')[0].slice(0, 30),
          lang: document.documentElement.lang === 'en' ? 'en' : 'ar', mode, kind: deviceKind(), token });
      }
    } catch { res = { ok: false, error: 'net' }; }
    busy = false; sendBtn.textContent = w.send; refresh();
    if (!res.ok) return showErr(res.error === 'text' ? 'other' : res.error);
    keep({ sent: Date.now(), checked: 0 });
    track('click', 'feedback:sent');
    thanks(box, close);
  } },
    el('div', { class: 'fb-head' },
      el('span', { class: 'fb-head-ic', 'aria-hidden': 'true' }, bubble()),
      el('div', {}, el('h2', { id: 'fb-title' }, w.title), el('p', { class: 'muted' }, w.lead))),
    el('fieldset', { class: 'fb-set' }, el('legend', {}, w.section),
      chips('fb-section', SECTIONS, w.sections, section, (k) => { section = k; err.hidden = true; refresh(); })),
    el('fieldset', { class: 'fb-set' }, el('legend', {}, w.reason),
      chips('fb-reason', REASONS, w.reasons, reason, (k) => { reason = k; err.hidden = true; refresh(); })),
    el('div', { class: 'fb-set' },
      el('label', { class: 'fb-label', for: 'fb-text' }, w.text, ' ', textLabelNote),
      area, counter),
    err,
    el('div', { class: 'fb-actions' }, sendBtn, el('button', { class: 'link', type: 'button', onclick: close }, w.cancel)),
    el('p', { class: 'fb-privacy' }, w.privacy));
  box.append(form);
  refresh();
  box.querySelector('input:checked, input')?.focus();
  track('click', 'feedback:open');
}

// The check mark draws itself, then a thank-you. Closes by itself after a few seconds.
function thanks(box, close) {
  const w = W();
  const mark = svg([
    ['circle', { class: 'fb-ring', cx: '26', cy: '26', r: '23' }],
    ['path', { class: 'fb-tick', d: 'M15 27l7.5 7.5L38 19' }],
  ], 'fb-check', '0 0 52 52');
  const btn = el('button', { class: 'btn', type: 'button', onclick: close }, w.close);
  box.replaceChildren(el('div', { class: 'fb-done', role: 'status' }, mark, el('h2', {}, w.thanks), el('p', { class: 'muted' }, w.thanksText), btn));
  btn.focus({ preventScroll: true });
  setTimeout(() => { if (box.isConnected) close(); }, 6000);
}

// ---------- the owner's replies ----------
function showReplies(list) {
  const w = W();
  const { box, close } = sheet('fb-reply-sheet');
  box.setAttribute('aria-labelledby', 'fb-reply-title');
  const done = () => {
    post({ do: 'seen', anon: anonId(), ids: list.map((x) => x.id) }).catch(() => {});
    close();
  };
  box.append(
    el('div', { class: 'fb-head' },
      el('span', { class: 'fb-head-ic', 'aria-hidden': 'true' }, bubble()),
      el('div', {}, el('h2', { id: 'fb-reply-title' }, w.replyTitle(list.length)))),
    el('div', { class: 'fb-replies' }, list.map((x) => el('article', { class: 'fb-reply' },
      el('p', { class: 'fb-reply-tags' }, el('span', {}, w.sections[x.section] || ''), el('span', {}, w.reasons[x.reason] || '')),
      x.text ? el('blockquote', { class: 'fb-mine', dir: 'auto' }, el('small', {}, w.yourNote), el('span', {}, x.text)) : null,
      el('div', { class: 'fb-theirs', dir: 'auto' }, el('small', {}, w.ourReply), el('span', {}, x.reply))))),
    el('div', { class: 'fb-actions' }, el('button', { class: 'btn primary big', type: 'button', onclick: done }, w.gotIt)));
  box.querySelector('button')?.focus();
}

// Once a visit (and only on a browser that sent a note): any new reply is shown, after the page
// has settled and when no other window is open.
export async function checkReplies() {
  const s = load();
  if (!s.sent || Date.now() - s.sent > KEEP_LOOKING || Date.now() - (s.checked || 0) < CHECK_EVERY) return;
  keep({ checked: Date.now() });
  let res;
  try { res = await post({ do: 'inbox', anon: anonId() }); } catch { return; }
  const list = Array.isArray(res.data?.replies) ? res.data.replies.filter((x) => x && Number.isSafeInteger(x.id) && typeof x.reply === 'string' && x.reply) : [];
  if (!list.length) return;
  const tryShow = (left) => {
    if (document.querySelector('.sheet-bg, dialog[open]') && left > 0) return setTimeout(() => tryShow(left - 1), 4000);
    showReplies(list);
  };
  setTimeout(() => tryShow(30), 1500);
}

// ---------- the button ----------
export function startFeedback({ mode = 'real' } = {}) {
  const label = el('span', { class: 'fb-fab-txt' });
  const fab = el('button', { class: 'fb-fab', type: 'button', 'data-track': 'feedback:button', onclick: () => openFeedback({ mode }) }, bubble(), label);
  const words = () => { const w = W(); label.textContent = w.fab; fab.setAttribute('aria-label', w.fabLabel); fab.title = w.fabLabel; };
  words();
  new MutationObserver(words).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  document.body.append(fab);
  checkReplies();
  return fab;
}
