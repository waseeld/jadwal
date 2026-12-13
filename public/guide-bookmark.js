// Bookmark guides: how to add Jadwal's import bookmark and use it on the portal, as three short
// looping animations drawn on a canvas (like guide.js):
//   pc       Chrome on a computer: Ctrl/⌘ + Shift + B shows the bookmarks bar, drag the «جدول»
//            button onto it, open the offered-courses page, click the bookmark.
//   iphone   Safari on iPhone (iOS 26): copy the link, ⋯ → Add to Bookmarks, tap «Added to
//            Bookmarks» to edit it and paste the link as its address, then on the courses page
//            ⋯ → Bookmarks → «جدول» under Recently Saved (never the address bar: Safari won't run
//            a bookmarklet picked there).
//   android  Chrome on Android: copy the link, ⋮ → ☆, tap the «saved» message to edit it, paste
//            the link as its URL, then on the courses page type «جدول» in the address bar and
//            pick the suggestion with ☆ (Chrome runs a bookmarklet only from there).
// Each action is shown up close: the view zooms in on what is pressed and back out after.
// Everything is drawn from scratch (based on a screen recording, never copied from it): no names,
// numbers or other details from anyone's portal.
import { C, ease, inout, back, seg, mix, rr, text, shadow } from './guide.js';
import { GUIDE_STEPS, GUIDE_SPEED } from './guide-steps.js';

export { GUIDE_SPEED };

export const BM_PC = { W: 960, H: 600 };
export const BM_PHONE = { W: 540, H: 780 };
const STEPS = GUIDE_STEPS;
export const bmLen = (key) => STEPS[key][STEPS[key].length - 1];
export const bmStill = (key) => ({ pc: 9000, iphone: 15000, android: 10000 })[key];

const DEV = { blue: '#0A84FF', sheet: '#F2F2F7', gray: '#8E8E93', sep: '#E3E3E8', abar: '#F1F3F4', ablue: '#0B57D0' };

// ---------- small shared pieces ----------
// Latin interface text (browser and phone system words in English), left to right.
function ui(ctx, s, x, y, { size = 13, weight = 400, color = C.ink, align = 'left', max } = {}) {
  ctx.font = `${weight} ${size}px "Segoe UI", "Readex Pro", system-ui, sans-serif`;
  ctx.direction = 'ltr'; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillStyle = color;
  if (max) ctx.fillText(s, x, y, max); else ctx.fillText(s, x, y);
}
// The view: a list of framings [time, x, y, zoom]; each one glides in over 700 ms.
function camera(ctx, W, H, keys, t) {
  let x = keys[0][1], y = keys[0][2], z = keys[0][3];
  for (let i = 1; i < keys.length; i++) {
    const k = inout(seg(t, keys[i][0], keys[i][0] + 700));
    x = mix(x, keys[i][1], k); y = mix(y, keys[i][2], k); z = mix(z, keys[i][3], k);
  }
  const hw = W / 2 / z, hh = H / 2 / z;
  x = Math.min(W - hw, Math.max(hw, x)); y = Math.min(H - hh, Math.max(hh, y));
  ctx.translate(W / 2, H / 2); ctx.scale(z, z); ctx.translate(-x, -y);
}
// A soft green background, drawn once per size.
const walls = {};
function backdrop(ctx, W, H) {
  const key = W + 'x' + H;
  if (!walls[key]) {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const w = c.getContext('2d');
    const g = w.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#E2ECE6'); g.addColorStop(1, '#CADCD1'); w.fillStyle = g; w.fillRect(0, 0, W, H);
    for (const [fx, fy, fr, col] of [[.7, .4, .5, 'rgba(46,106,78,.26)'], [.25, .65, .4, 'rgba(201,150,46,.16)'], [.6, .8, .3, 'rgba(61,126,166,.16)']]) {
      const rg = w.createRadialGradient(fx * W, fy * H, 0, fx * W, fy * H, fr * W); rg.addColorStop(0, col); rg.addColorStop(1, 'rgba(255,255,255,0)'); w.fillStyle = rg; w.fillRect(0, 0, W, H);
    }
    walls[key] = c;
  }
  ctx.drawImage(walls[key], 0, 0, W, H);
}
// The mouse pointer; a press draws a ring.
function cursor(ctx, x, y, press = 0) {
  ctx.save(); ctx.translate(x, y); const s = 1 - press * .12; ctx.scale(s, s);
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 21); ctx.lineTo(5, 16.5); ctx.lineTo(8.5, 24.5); ctx.lineTo(12, 23); ctx.lineTo(8.6, 15.2); ctx.lineTo(15, 15.2); ctx.closePath();
  ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = '#000'; ctx.lineWidth = 1.3; ctx.lineJoin = 'round'; ctx.stroke();
  ctx.restore();
  if (press > 0) { ctx.beginPath(); ctx.arc(x, y, 8 + press * 16, 0, Math.PI * 2); ctx.strokeStyle = `rgba(0,103,192,${.55 * (1 - press)})`; ctx.lineWidth = 3; ctx.stroke(); }
}
// A finger touch on a phone.
function touch(ctx, x, y, k) {
  if (k <= 0) return;
  ctx.beginPath(); ctx.arc(x, y, 13 + 6 * k, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(110,110,118,${.42 * k})`; ctx.fill();
  ctx.strokeStyle = `rgba(255,255,255,${.85 * k})`; ctx.lineWidth = 2; ctx.stroke();
}
// A press that shows for a short moment around time `at` (rises, holds, fades).
const press = (t, at, hold = 120) => Math.min(seg(t, at - 220, at), 1 - seg(t, at + hold, at + hold + 260));
const click = (t, at) => { const c = seg(t, at, at + 260); return c > 0 && c < 1 ? Math.sin(c * Math.PI) : 0; };
// Text that types itself in, one letter at a time.
const typed = (s, k) => [...s].slice(0, Math.round([...s].length * Math.min(1, Math.max(0, k)))).join('');
// Jadwal's mark: three upright strokes on dome green.
function jadwalIcon(ctx, x, y, s) {
  rr(ctx, x, y, s, s, s * .24, C.deep);
  for (let i = 0; i < 3; i++) rr(ctx, x + s * (.22 + i * .2), y + s * (.3 + (i % 2) * .12), s * .14, s * .38, s * .05, '#fff');
}
// The step caption and progress bars under the scene.
function caption(ctx, W, y, t, S, L, captions) {
  const rtl = L.rtl !== false, step = S.findIndex((s, i) => t >= s && t < S[i + 1]);
  const cw0 = Math.min(W - 40, 640), cx0 = (W - cw0) / 2, inT = ease(seg(t, S[step], S[step] + 400));
  rr(ctx, cx0, y, cw0, 54, 27, 'rgba(31,77,56,.97)');
  ctx.save(); ctx.beginPath(); ctx.roundRect(cx0, y, cw0, 54, 27); ctx.clip();
  ctx.globalAlpha = inT; ctx.translate(0, (1 - inT) * 16);
  const nx = rtl ? cx0 + cw0 - 30 : cx0 + 30;
  ctx.beginPath(); ctx.arc(nx, y + 27, 17, 0, Math.PI * 2); ctx.fillStyle = C.gold; ctx.fill();
  text(ctx, String(step + 1), nx, y + 28, { size: 17, weight: 700, color: C.deep, align: 'center', rtl: false });
  ctx.font = `600 18px "Readex Pro", sans-serif`;
  text(ctx, captions[step], rtl ? nx - 28 : nx + 28, y + 27, { size: W > 700 ? 19 : 16.5, weight: 600, color: '#fff', align: rtl ? 'right' : 'left', rtl });
  ctx.restore();
  const n = S.length - 1, bw = 30, gap = 6, total = n * bw + (n - 1) * gap;
  for (let i = 0; i < n; i++) {
    const bx = rtl ? W / 2 + total / 2 - (i + 1) * bw - i * gap : W / 2 - total / 2 + i * (bw + gap);
    rr(ctx, bx, y + 64, bw, 4, 2, 'rgba(31,77,56,.25)');
    const f = i < step ? 1 : i === step ? seg(t, S[i], S[i + 1]) : 0;
    if (f > 0) rr(ctx, rtl ? bx + bw * (1 - f) : bx, y + 64, bw * f, 4, 2, C.deep);
  }
}
// Jadwal's "done" check and the courses arriving under it.
function doneCheck(ctx, cx, cy, r, L, w) {
  const rtl = L.rtl !== false;
  const ok = back(seg(r, 0, 500));
  ctx.save(); ctx.translate(cx, cy); ctx.scale(ok, ok);
  ctx.beginPath(); ctx.arc(0, -18, 22, 0, Math.PI * 2); ctx.fillStyle = C.green; ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const d = ease(seg(r, 300, 700));
  ctx.beginPath(); ctx.moveTo(-9, -18); ctx.lineTo(-9 + 6 * Math.min(1, d * 2), -18 + 6 * Math.min(1, d * 2));
  if (d > .5) ctx.lineTo(-3 + 13 * (d - .5) * 2, -12 - 14 * (d - .5) * 2); ctx.stroke();
  text(ctx, L.doneText, 0, 22, { size: 16, weight: 700, color: C.deep, align: 'center', rtl });
  text(ctx, L.doneSub, 0, 46, { size: 12.5, weight: 500, color: C.ink2, align: 'center', rtl });
  ctx.restore();
  const tints = ['#CFE5D7', '#EFE3C4', '#D8E2EC', '#F2DCC2', '#D2E7EE'];
  for (let i = 0; i < 5; i++) {
    const a = ease(seg(r, 700 + i * 110, 1100 + i * 110));
    ctx.globalAlpha = a; rr(ctx, cx - w / 2, cy + 70 + i * 30 + (1 - a) * 10, w, 22, 7, tints[i]); ctx.globalAlpha = 1;
  }
}

// ---------- page content shared by all three (drawn in a box) ----------
// Jadwal's import page: the file box and the bookmark card with its two buttons.
function jadwalImport(ctx, b, L, s = {}) {
  const rtl = L.rtl !== false, X = (v) => (rtl ? b.x + b.w - v : b.x + v), al = rtl ? 'right' : 'left';
  const phone = b.w < 400, pad = phone ? 14 : 22;
  ctx.fillStyle = '#F6F8F6'; ctx.fillRect(b.x, b.y, b.w, b.h);
  ctx.fillStyle = C.deep; ctx.fillRect(b.x, b.y, b.w, phone ? 40 : 42);
  text(ctx, L.brand, X(pad), b.y + (phone ? 20 : 21), { size: phone ? 17 : 18, weight: 700, color: '#fff', align: al, rtl });
  text(ctx, L.importTitle, X(pad), b.y + (phone ? 64 : 68), { size: phone ? 15 : 17, weight: 700, align: al, rtl });
  // the bookmark card
  const cy = b.y + (phone ? 82 : 92), ch = phone ? 196 : 150, cxl = b.x + pad, cw = b.w - 2 * pad;
  rr(ctx, cxl, cy, cw, ch, 14, '#fff');
  if (s.glow) rr(ctx, cxl - 2, cy - 2, cw + 4, ch + 4, 16, null, `rgba(201,150,46,${.9 * s.glow})`, 3);
  text(ctx, L.bmTitle, X(pad + 16), cy + 24, { size: phone ? 14 : 15.5, weight: 700, align: al, rtl });
  const lines = phone ? 4 : 3;
  for (let i = 0; i < lines; i++) rr(ctx, rtl ? cxl + cw - 16 - (cw * .62 - i * 30) : cxl + 16, cy + 46 + i * 17, cw * .62 - i * 30, 7, 3.5, '#E3E9E5');
  // buttons: «copy the import link» (green) and the draggable «جدول» (outlined)
  const by = cy + ch - (phone ? 46 : 44), bh = phone ? 34 : 32;
  const cwBtn = phone ? cw - 32 : 168, dw = 78;
  const copy = { x: rtl ? cxl + cw - 16 - cwBtn : cxl + 16, y: by, w: cwBtn, h: bh };
  rr(ctx, copy.x, copy.y, copy.w, copy.h, 9, s.copyHot ? C.deep : C.green);
  text(ctx, s.copied ? L.copied : L.copyBtn, copy.x + copy.w / 2, by + bh / 2, { size: 12.5, weight: 600, color: '#fff', align: 'center', rtl });
  let drag = null;
  if (!phone) {
    drag = { x: rtl ? copy.x - 10 - dw : copy.x + copy.w + 10, y: by, w: dw, h: bh };
    rr(ctx, drag.x, drag.y, drag.w, drag.h, 9, s.dragHot ? C.tint : '#fff', C.green, 1.4);
    text(ctx, L.brand, drag.x + dw / 2, by + bh / 2, { size: 13, weight: 700, color: C.deep, align: 'center', rtl });
  }
  // under it: the start of the guides
  const gy = cy + ch + (phone ? 44 : 46);
  text(ctx, L.guidesTitle, X(pad), gy + 8, { size: phone ? 13 : 15, weight: 700, align: al, rtl });
  const n = phone ? 1 : 3, gw = (cw - (n - 1) * 12) / n;
  for (let i = 0; i < n; i++) rr(ctx, cxl + i * (gw + 12), gy + 26, gw, phone ? 120 : 110, 14, '#fff');
  return { copy, drag };
}
// The portal's offered-courses page: header, menu, the blue title strip and the table.
function portalCourses(ctx, b, L, rowsK = 1, menu = 0, hl = 0) {
  const rtl = L.rtl !== false, X = (v) => (rtl ? b.x + b.w - v : b.x + v), al = rtl ? 'right' : 'left';
  const phone = b.w < 400;
  ctx.fillStyle = '#F4F6F8'; ctx.fillRect(b.x, b.y, b.w, b.h);
  ctx.fillStyle = '#fff'; ctx.fillRect(b.x, b.y, b.w, phone ? 46 : 52);
  // the university crest as a simple dome
  const lx = X(phone ? 34 : 40);
  ctx.beginPath(); ctx.arc(lx, b.y + (phone ? 25 : 28), phone ? 11 : 13, Math.PI, 0); ctx.lineTo(lx + (phone ? 11 : 13), b.y + (phone ? 35 : 40)); ctx.lineTo(lx - (phone ? 11 : 13), b.y + (phone ? 35 : 40)); ctx.closePath(); ctx.fillStyle = '#2C7A6B'; ctx.fill();
  let item = null;
  if (!phone) {
    const items = [L.menuReg, L.menuPersonal, L.menuAcad];
    let x = X(90);
    items.forEach((s, i) => {
      ctx.font = '500 13px "Readex Pro", sans-serif';
      const w = ctx.measureText(s + ' ▾').width + 22;
      const ix = rtl ? x - w : x;
      if (i === 0) { item = { x: ix, y: b.y + 14, w, h: 26 }; if (menu > 0) rr(ctx, ix, b.y + 14, w, 26, 6, `rgba(31,92,153,${.1 * menu})`); }
      text(ctx, s + ' ▾', rtl ? ix + w - 11 : ix + 11, b.y + 27, { size: 13, weight: 500, color: '#2D3B4E', align: al, rtl });
      x = rtl ? ix - 6 : ix + w + 6;
    });
  }
  // the blue strip with the page title, then the table
  const ty = b.y + (phone ? 58 : 76);
  rr(ctx, b.x + (phone ? 10 : 40), ty, b.w - (phone ? 20 : 80), phone ? 30 : 34, 6, '#2B7FB8');
  text(ctx, L.pageTitle, X(phone ? 22 : 56), ty + (phone ? 15 : 17), { size: phone ? 12 : 13.5, weight: 600, color: '#fff', align: al, rtl });
  const rows = phone ? 9 : 7, rh = phone ? 26 : 30, tx0 = b.x + (phone ? 10 : 40), tw = b.w - (phone ? 20 : 80);
  for (let i = 0; i < rows; i++) {
    const a = ease(seg(rowsK * (rows + 3), i, i + 3));
    if (a <= 0) continue;
    ctx.globalAlpha = a;
    const y = ty + (phone ? 40 : 46) + i * rh;
    rr(ctx, tx0, y, tw, rh - 4, 3, i === 0 ? '#E8EEF3' : '#fff', C.line);
    const cols = phone ? 4 : 6;
    for (let c = 0; c < cols; c++) {
      const cw = tw / cols, w = cw * (.5 + ((c * 7 + i * 3) % 4) * .1);
      const fill = c === cols - 1 && i > 0 ? (i % 3 === 1 ? '#E9B4B4' : '#B7DDC4') : i === 0 ? '#B6C6D4' : '#DEE4EA';
      rr(ctx, rtl ? tx0 + tw - (c + 1) * cw + (cw - w) / 2 : tx0 + c * cw + (cw - w) / 2, y + rh / 2 - 6, w, 7, 3, fill);
    }
    ctx.globalAlpha = 1;
  }
  // the open menu under «التسجيل الإلكتروني»
  let pick = null;
  if (menu > 0 && item) {
    const mw = 220, mx = rtl ? item.x + item.w - mw : item.x, my = item.y + 32, opts = [L.menuOpt1, L.pageTitle, L.menuOpt2, L.menuOpt3];
    ctx.globalAlpha = menu;
    shadow(ctx, mx, my, mw, opts.length * 30 + 10, 8);
    rr(ctx, mx, my, mw, opts.length * 30 + 10, 8, '#fff', 'rgba(0,0,0,.12)');
    opts.forEach((o, i) => {
      if (i === 1 && hl > 0) rr(ctx, mx + 5, my + 5 + i * 30, mw - 10, 28, 5, `rgba(176,140,62,${.9 * hl})`);
      text(ctx, '• ' + o, rtl ? mx + mw - 14 : mx + 14, my + 20 + i * 30, { size: 12, weight: i === 1 && hl > .5 ? 600 : 400, color: i === 1 && hl > .5 ? '#fff' : '#2D3B4E', align: al, rtl });
    });
    ctx.globalAlpha = 1;
    pick = { x: mx + mw / 2, y: my + 20 + 30 };
  }
  return { item, pick };
}

// ======================= Chrome on a computer =======================
const WX = 40, WY = 14, WW = 880, WH = 486;
function chromeWindow(ctx, tabs, active, url, barH, marks, dropAt) {
  shadow(ctx, WX, WY, WW, WH, 10);
  rr(ctx, WX, WY, WW, WH, 10, '#fff', 'rgba(0,0,0,.12)');
  rr(ctx, WX, WY, WW, 38, [10, 10, 0, 0], '#DFE3E8');
  tabs.forEach((tb, i) => {
    const tx = WX + 10 + i * 196, on = i === active;
    if (on) rr(ctx, tx, WY + 6, 190, 32, [9, 9, 0, 0], '#fff');
    if (tb.fav === 'jadwal') jadwalIcon(ctx, tx + 12, WY + 15, 14); else { ctx.beginPath(); ctx.arc(tx + 19, WY + 22, 7, 0, Math.PI * 2); ctx.fillStyle = '#2C7A6B'; ctx.fill(); }
    ctx.save(); ctx.beginPath(); ctx.rect(tx + 32, WY + 6, 140, 32); ctx.clip();
    text(ctx, tb.title, tx + 34, WY + 22, { size: 12, weight: 500, color: on ? C.ink : C.ink2, align: 'left', rtl: false });
    ctx.restore();
    ui(ctx, '×', tx + 178, WY + 22, { size: 13, color: C.ink2, align: 'center' });
  });
  ui(ctx, '+', WX + 18 + tabs.length * 196, WY + 22, { size: 18, color: C.ink2, align: 'center' });
  // window buttons
  ctx.strokeStyle = C.ink; ctx.lineWidth = 1;
  const r0 = WX + WW, cy = WY + 19;
  ctx.beginPath(); ctx.moveTo(r0 - 118, cy); ctx.lineTo(r0 - 108, cy); ctx.stroke(); ctx.strokeRect(r0 - 77, cy - 5, 10, 10);
  ctx.beginPath(); ctx.moveTo(r0 - 30, cy - 5); ctx.lineTo(r0 - 20, cy + 5); ctx.moveTo(r0 - 20, cy - 5); ctx.lineTo(r0 - 30, cy + 5); ctx.stroke();
  // toolbar
  const ty = WY + 38;
  ctx.fillStyle = '#fff'; ctx.fillRect(WX, ty, WW, 40);
  ctx.strokeStyle = C.ink2; ctx.lineWidth = 1.5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(WX + 26, ty + 20); ctx.lineTo(WX + 16, ty + 20); ctx.moveTo(WX + 20, ty + 15); ctx.lineTo(WX + 15, ty + 20); ctx.lineTo(WX + 20, ty + 25); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(WX + 44, ty + 20); ctx.lineTo(WX + 54, ty + 20); ctx.moveTo(WX + 50, ty + 15); ctx.lineTo(WX + 55, ty + 20); ctx.lineTo(WX + 50, ty + 25); ctx.stroke();
  ctx.beginPath(); ctx.arc(WX + 80, ty + 20, 6, -2.4, 2.2); ctx.stroke();
  rr(ctx, WX + 100, ty + 6, WW - 170, 28, 14, '#F1F3F4');
  ui(ctx, url, WX + 122, ty + 20, { size: 12.5, color: '#3C4043' });
  // the star at the end of the address bar, and the menu dots
  ctx.beginPath(); const sx = WX + WW - 86, sy = ty + 20;
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rad = i % 2 ? 3 : 7; ctx.lineTo(sx + rad * Math.cos(a), sy + rad * Math.sin(a)); }
  ctx.closePath(); ctx.strokeStyle = C.ink2; ctx.lineWidth = 1.2; ctx.stroke();
  for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(WX + WW - 26, ty + 12 + i * 8, 1.7, 0, Math.PI * 2); ctx.fillStyle = C.ink2; ctx.fill(); }
  // the bookmarks bar (slides open)
  let y = ty + 40, out = { marks: [], y };
  if (barH > 0) {
    ctx.save(); ctx.beginPath(); ctx.rect(WX, y, WW, barH); ctx.clip();
    ctx.fillStyle = '#fff'; ctx.fillRect(WX, y, WW, barH);
    let x = WX + 12;
    for (const m of marks) {
      ctx.globalAlpha = m.a ?? 1;
      const s = m.s ?? 1;
      ctx.font = '500 12px "Readex Pro", "Segoe UI", sans-serif';
      const w = ctx.measureText(m.label).width + 34;
      ctx.save(); ctx.translate(x + w / 2, y + 15); ctx.scale(s, s); ctx.translate(-(x + w / 2), -(y + 15));
      if (m.hot) rr(ctx, x - 2, y + 3, w + 4, 24, 12, `rgba(60,64,67,${.12 * m.hot})`);
      if (m.fav === 'jadwal') jadwalIcon(ctx, x + 6, y + 8, 14); else { ctx.beginPath(); ctx.arc(x + 13, y + 15, 6.5, 0, Math.PI * 2); ctx.fillStyle = m.color; ctx.fill(); }
      text(ctx, m.label, x + 26, y + 15.5, { size: 12, weight: 500, color: '#3C4043', align: 'left', rtl: false });
      ctx.restore();
      out.marks.push({ x, w, cx: x + w / 2, cy: y + 15 });
      x += w + 6;
      ctx.globalAlpha = 1;
    }
    out.endX = x;
    if (dropAt) { ctx.fillStyle = C.accent; ctx.fillRect(dropAt - 1, y + 5, 2.5, 20); }
    ctx.restore();
    y += barH;
  }
  ctx.fillStyle = C.line; ctx.fillRect(WX, y, WW, 1);
  out.content = { x: WX + 1, y: y + 1, w: WW - 2, h: WY + WH - y - 2 };
  return out;
}
function drawPc(ctx, t, L) {
  const S = STEPS.pc, W = BM_PC.W, H = BM_PC.H, P = L.pc;
  t = ((t % bmLen('pc')) + bmLen('pc')) % bmLen('pc');
  const step = S.findIndex((s, i) => t >= s && t < S[i + 1]), r = t - S[step];
  backdrop(ctx, W, H);
  // where things are (the page does not move, only the view)
  const barOpen = step === 1 ? ease(seg(r, 1000, 1500)) : step >= 2 ? 1 : 0;
  const added = step > 2 || (step === 2 && r > 3300);
  const base = [{ label: 'Google', color: '#4285F4' }, { label: 'YouTube', color: '#E53935' }, { label: 'Gmail', color: '#EA4335' }];
  const pop = step === 2 ? back(seg(r, 3300, 3800)) : 1;
  const marks = added ? [...base, { label: L.brand, fav: 'jadwal', s: pop, hot: step === 4 ? Math.max(seg(r, 800, 1000) * (1 - seg(r, 1500, 1700)), 0) : 0 }] : base;
  const BTN = { x: L.rtl !== false ? 664 : 296, y: 337 }; // the «جدول» button (where jadwalImport draws it with the bar open)
  const keys = [[0, 480, 300, 1]];
  if (step === 1) keys.push([S[1] + 200, 300, 130, 1.8], [S[1] + 2600, 480, 300, 1]);
  if (step === 2) keys.push([S[2], BTN.x, BTN.y, 1.9], [S[2] + 1300, 330, 220, 1.15], [S[2] + 2300, 300, 107, 2], [S[2] + 3900, 480, 300, 1]);
  // the portal menu sits at the reading start: right in Arabic, left in English
  if (step === 3) keys.push([S[3] + 300, L.rtl !== false ? 720 : 240, 120, 1.7], [S[3] + 2200, 480, 300, 1]);
  if (step === 4) keys.push([S[4], 300, 107, 2.1], [S[4] + 2000, 480, 300, 1]);
  ctx.save();
  camera(ctx, W, H, keys, t);

  let tabs, active = 0, url, content, ptr = null, pr = 0;
  if (step <= 2) {
    tabs = [{ title: L.brand, fav: 'jadwal' }]; url = P.jadwalUrl;
  } else if (step <= 4) {
    tabs = [{ title: L.brand, fav: 'jadwal' }, { title: P.portalTab }]; active = 1; url = P.portalUrl;
  } else {
    tabs = [{ title: L.brand, fav: 'jadwal' }, { title: P.portalTab }, { title: L.brand, fav: 'jadwal' }]; active = 2; url = P.jadwalUrl;
  }
  const dragging = step === 2 && r > 1100 && r < 3300;
  const dragK = inout(seg(r, 1200, 3000));
  const w0 = chromeWindow(ctx, tabs, active, url, 30 * barOpen, marks, null);
  const b = w0.content;
  if (step <= 2) {
    const s = jadwalImport(ctx, b, L, { dragHot: step === 2 && r > 700 && r < 1300, glow: step === 0 ? ease(seg(r, 900, 1300)) * (1 - seg(r, 2200, 2600)) : 0 });
    const d = s.drag;
    if (step === 0) { const k = inout(seg(r, 400, 1600)); ptr = [mix(760, d.x + d.w / 2, k), mix(450, d.y + d.h / 2, k)]; }
    if (step === 1) {
      ptr = [d.x + d.w / 2, d.y + d.h / 2];
      // the keys: Ctrl (⌘ on a Mac) + Shift + B, pressed one after another
      const chip = back(seg(r, 200, 600)) * (1 - seg(r, 2900, 3300));
      if (chip > 0) {
        ctx.save(); ctx.translate(310, 200); ctx.scale(chip, chip);
        rr(ctx, -150, -38, 300, 76, 18, C.deep);
        const keysTxt = ['Ctrl', 'Shift', 'B'], kw = [52, 60, 34];
        let kx = -((52 + 60 + 34) + 2 * 24) / 2;
        keysTxt.forEach((k, i) => {
          const down = press(t, S[1] + 700 + i * 180, 700);
          rr(ctx, kx, -24 + down * 3, kw[i], 30, 7, down > .5 ? C.tint : '#fff');
          ui(ctx, k, kx + kw[i] / 2, -9 + down * 3, { size: 13, weight: 700, align: 'center' });
          kx += kw[i];
          if (i < 2) { ui(ctx, '+', kx + 12, -9, { size: 15, weight: 700, color: '#fff', align: 'center' }); kx += 24; }
        });
        text(ctx, P.macKeys, 0, 22, { size: 11.5, weight: 500, color: '#CFE1D6', align: 'center', rtl: L.rtl !== false });
        ctx.restore();
      }
    }
    if (step === 2) {
      const from = [d.x + d.w / 2, d.y + d.h / 2], to = [w0.endX ? w0.endX + 6 : 300, w0.y + 15];
      if (dragging) {
        const gx = mix(from[0], to[0], dragK), gy = mix(from[1], to[1], dragK);
        // Chrome's drag picture: the link's name with the page icon
        ctx.globalAlpha = .92;
        rr(ctx, gx + 8, gy + 10, 80, 24, 6, 'rgba(255,255,255,.95)', 'rgba(0,0,0,.18)');
        jadwalIcon(ctx, gx + 14, gy + 15, 14);
        text(ctx, L.brand, gx + 34, gy + 22, { size: 12, weight: 600, align: 'left', rtl: false });
        ctx.globalAlpha = 1;
        if (dragK > .85) { ctx.fillStyle = C.accent; ctx.fillRect(to[0] - 4, w0.y + 5, 2.5, 20); }
        ptr = [gx, gy];
      } else if (r <= 1100) { const k = inout(seg(r, 0, 700)); ptr = [mix(from[0] + 30, from[0], k), mix(from[1] + 40, from[1], k)]; pr = press(t, S[2] + 950, 300); }
      else { ptr = [to[0] + 12, to[1] + 4]; pr = click(t, S[2] + 3300); }
    }
  } else if (step <= 4) {
    const menu = step === 3 ? ease(seg(r, 900, 1150)) * (1 - seg(r, 2050, 2200)) : 0;
    const rowsK = step === 3 ? seg(r, 2200, 3000) : 1;
    const pg = portalCourses(ctx, b, L, rowsK, menu, step === 3 ? seg(r, 1500, 1650) : 0);
    if (step === 3) {
      const it = pg.item, k1 = inout(seg(r, 200, 800)), k2 = inout(seg(r, 1150, 1600));
      const p1 = [it.x + it.w / 2, it.y + it.h / 2], p2 = pg.pick || p1;
      ptr = [mix(mix(600, p1[0], k1), p2[0], k2), mix(mix(420, p1[1], k1), p2[1], k2)];
      pr = click(t, S[3] + 850) || click(t, S[3] + 1900);
    } else {
      const m = w0.marks[3], k = inout(seg(r, 200, 800));
      ptr = [mix(520, m.cx, k), mix(340, m.cy, k)];
      pr = click(t, S[4] + 1050);
      // the bookmark is pressed: a short glow on the page, as Jadwal opens
      const flash = seg(r, 1100, 1400) * (1 - seg(r, 1800, 2400));
      if (flash > 0) { ctx.fillStyle = `rgba(46,106,78,${.12 * flash})`; ctx.fillRect(b.x, b.y, b.w, b.h); }
    }
  } else {
    jadwalImport(ctx, b, L, {});
    ctx.fillStyle = 'rgba(246,248,246,.94)'; ctx.fillRect(b.x, b.y + 42, b.w, b.h - 42);
    doneCheck(ctx, b.x + b.w / 2, b.y + 150, r, L, 420);
    ptr = [mix(270, 600, inout(seg(r, 0, 900))), mix(110, 470, inout(seg(r, 0, 900)))];
  }
  if (ptr) cursor(ctx, ptr[0], ptr[1], pr);
  ctx.restore();
  caption(ctx, W, H - 88, t, S, L, P.captions);
}

// ======================= phones =======================
const PX = 115, PY = 18, PW = 310, PH = 616, BZ = 9;
const SW = PW - 2 * BZ, SH = PH - 2 * BZ;
function phoneBody(ctx, kind) {
  for (let i = 4; i >= 1; i--) rr(ctx, PX - i * 3, PY - i * 3 + 10, PW + i * 6, PH + i * 6, (kind === 'iphone' ? 52 : 40) + i * 3, 'rgba(23,38,31,.05)');
  rr(ctx, PX, PY, PW, PH, kind === 'iphone' ? 52 : 40, '#1C1F1E');
  rr(ctx, PX + 2, PY + 2, PW - 4, PH - 4, kind === 'iphone' ? 50 : 38, null, '#3B403E', 1.5);
}
function statusBar(ctx, kind, rtl) {
  const col = '#000';
  if (kind === 'iphone') {
    text(ctx, '9:41', 44, 24, { size: 14, weight: 700, color: col, align: 'center', rtl: false });
    rr(ctx, SW / 2 - 46, 11, 92, 27, 14, '#000');
  } else {
    text(ctx, '9:41', 30, 20, { size: 12.5, weight: 600, color: col, align: 'center', rtl: false });
    ctx.beginPath(); ctx.arc(SW / 2, 18, 6, 0, Math.PI * 2); ctx.fillStyle = '#000'; ctx.fill();
  }
  for (let i = 0; i < 4; i++) rr(ctx, SW - 76 + i * 5, (kind === 'iphone' ? 28 : 24) - (i + 1) * 3, 3.2, (i + 1) * 3, 1, col);
  rr(ctx, SW - 48, kind === 'iphone' ? 19 : 15, 24, 12, 3.5, null, col, 1.2); rr(ctx, SW - 46, kind === 'iphone' ? 21 : 17, 17, 8, 2, col);
}
// A system keyboard rising from the bottom (letters only as grey keys).
function keyboard(ctx, k, dark = false) {
  if (k <= 0) return;
  const h = 230, y = SH - h * k;
  ctx.fillStyle = dark ? '#2C2C2E' : '#D1D3D9'; ctx.fillRect(0, y, SW, h);
  for (let row = 0; row < 4; row++) {
    const n = row === 3 ? 3 : row === 2 ? 9 : 10, kw = (SW - 12) / 10;
    for (let i = 0; i < n; i++) {
      const w = row === 3 ? (i === 1 ? kw * 5 : kw * 2) : kw - 5;
      const x = row === 3 ? [6, 6 + kw * 2 + 4, 6 + kw * 7 + 8][i] : 6 + i * kw + (row === 2 ? kw / 2 : 0);
      rr(ctx, x, y + 10 + row * 50, w, 40, 6, '#fff');
    }
  }
}
// The thin «copied» bubble or snackbar.
function toastPill(ctx, s, k, y, rtl) {
  if (k <= 0) return;
  ctx.globalAlpha = k;
  ctx.font = '600 12.5px "Readex Pro", sans-serif';
  const w = ctx.measureText(s).width + 36;
  rr(ctx, SW / 2 - w / 2, y + (1 - k) * 10, w, 32, 16, 'rgba(31,77,56,.96)');
  text(ctx, s, SW / 2, y + 16 + (1 - k) * 10, { size: 12.5, weight: 600, color: '#fff', align: 'center', rtl });
  ctx.globalAlpha = 1;
}
// A text field with a label (iOS and Android forms).
function field(ctx, x, y, w, label, value, { rtl, focus = 0, ltrValue = false, small = false, android = false } = {}) {
  const al = rtl ? 'right' : 'left', X = (v) => (rtl ? x + w - v : x + v);
  if (android) {
    rr(ctx, x, y, w, 50, 6, '#fff', focus > .5 ? DEV.ablue : '#79747E', focus > .5 ? 2 : 1);
    ctx.fillStyle = '#fff'; ctx.font = '400 11px "Readex Pro", sans-serif';
    const lw = ctx.measureText(label).width + 8;
    ctx.fillRect(rtl ? x + w - 12 - lw : x + 12, y - 6, lw, 12);
    text(ctx, label, rtl ? x + w - 16 : x + 16, y, { size: 11, weight: 500, color: focus > .5 ? DEV.ablue : '#49454F', align: al, rtl });
  } else {
    rr(ctx, x, y, w, 44, 10, '#fff');
    if (label) text(ctx, label, X(14), y - 12, { size: 11, weight: 500, color: DEV.gray, align: al, rtl });
  }
  ctx.save(); ctx.beginPath(); ctx.rect(x + 8, y, w - 16, android ? 50 : 44); ctx.clip();
  const vy = y + (android ? 25 : 22);
  if (ltrValue) text(ctx, value, x + 14, vy, { size: small ? 11.5 : 13, weight: 500, color: C.ink, align: 'left', rtl: false });
  else text(ctx, value, X(14), vy, { size: 13.5, weight: 500, color: C.ink, align: al, rtl });
  ctx.restore();
}
// The «Paste» bubble that appears on a long press.
function pasteBubble(ctx, x, y, s, k) {
  if (k <= 0) return;
  ctx.globalAlpha = k;
  ctx.font = '500 12.5px "Readex Pro", sans-serif';
  const w = ctx.measureText(s).width + 28;
  rr(ctx, x - w / 2, y - 36, w, 30, 8, '#2C2C2E');
  ctx.beginPath(); ctx.moveTo(x - 6, y - 6); ctx.lineTo(x + 6, y - 6); ctx.lineTo(x, y); ctx.closePath(); ctx.fill();
  text(ctx, s, x, y - 21, { size: 12.5, weight: 500, color: '#fff', align: 'center', rtl: true });
  ctx.globalAlpha = 1;
}
const JS_LINK = 'javascript:(function(){function grabTable…';
// The end of the real link, as iOS shows it right after a paste.
const JS_LINK_LONG = 'javascript:(function(){function grabTable(doc){…%20onMsg)%3B%0A%7D)()%3B';

// ---------- iPhone (Safari) ----------
const softShadow = (ctx, c = 'transparent', blur = 0, dy = 0) => { ctx.shadowColor = c; ctx.shadowBlur = blur; ctx.shadowOffsetY = dy; };
// Safari's compact bottom bar (iOS 26): back, the address pill, ⋯ (always left to right).
function compactBar(ctx, url, hot = {}) {
  const y = SH - 46;
  const g = ctx.createLinearGradient(0, SH - 100, 0, SH); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.45, 'rgba(255,255,255,.92)');
  ctx.fillStyle = g; ctx.fillRect(0, SH - 100, SW, 100);
  const pillC = (x, r, on) => { softShadow(ctx, 'rgba(0,0,0,.12)', 10, 2); ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = on ? '#E2E2E7' : '#F4F4F6'; ctx.fill(); softShadow(ctx); };
  pillC(32, 22); pillC(SW - 32, 22, hot.more);
  softShadow(ctx, 'rgba(0,0,0,.12)', 10, 2); rr(ctx, 62, y - 22, SW - 124, 44, 22, '#F4F4F6'); softShadow(ctx);
  ctx.strokeStyle = '#1C1C1E'; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(36, y - 8); ctx.lineTo(28, y); ctx.lineTo(36, y + 8); ctx.stroke();
  ctx.fillStyle = '#1C1C1E'; for (const d of [-7, 0, 7]) { ctx.beginPath(); ctx.arc(SW - 32 + d, y, 2, 0, Math.PI * 2); ctx.fill(); }
  text(ctx, url, SW / 2, y, { size: 11.5, weight: 600, color: '#1C1C1E', align: 'center', rtl: false });
  rr(ctx, SW / 2 - 62, SH - 9, 124, 5, 3, '#111');
  return { more: [SW - 32, y], addr: [SW / 2, y] };
}
// The ⋯ menu of Safari's compact bar: a rounded card with the page actions and, under a line,
// «Bookmarks» and «All Tabs». hl = { row: i } or { book: true } with its strength k.
function safariMore(ctx, P, rtl, pop, hl = {}) {
  const mw = 214, mx = SW - 10 - mw, items = P.more, rowH = 36, gap = 12, bh = 60, al = rtl ? 'right' : 'left';
  const rowY = (i) => 14 + i * rowH + (i > 2 ? gap : 0);
  const mh = rowY(items.length - 1) + rowH + 6 + bh, my = SH - 74 - mh;
  const MX = (v) => (rtl ? mx + mw - v : mx + v);
  const by = my + mh - bh, bx = MX(mw / 4), ax = MX(mw * 3 / 4);
  if (pop <= 0) return { row: (i) => [mx + mw / 2, my + rowY(i) + rowH / 2], book: [bx, by + 26] };
  ctx.save(); ctx.globalAlpha = Math.min(1, pop);
  ctx.translate(SW - 34, SH - 46); ctx.scale(0.6 + 0.4 * pop, 0.6 + 0.4 * pop); ctx.translate(-(SW - 34), -(SH - 46));
  softShadow(ctx, 'rgba(0,0,0,.18)', 24, 6);
  rr(ctx, mx, my, mw, mh, 22, 'rgba(250,250,252,.98)');
  softShadow(ctx);
  items.forEach((s, i) => {
    const y = my + rowY(i);
    if (hl.row === i && hl.k > 0) rr(ctx, mx + 8, y, mw - 16, rowH, 12, `rgba(209,209,214,${hl.k})`);
    // a small icon at the start of the row, then the words (like iOS)
    const ix = MX(26), iy = y + rowH / 2;
    ctx.strokeStyle = '#1C1C1E'; ctx.lineWidth = 1.5; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.beginPath();
    if (i === 0) { ctx.moveTo(ix - 3, iy - 3); ctx.lineTo(ix - 6, iy - 3); ctx.lineTo(ix - 6, iy + 7); ctx.lineTo(ix + 6, iy + 7); ctx.lineTo(ix + 6, iy - 3); ctx.lineTo(ix + 3, iy - 3); ctx.moveTo(ix, iy + 2); ctx.lineTo(ix, iy - 9); ctx.moveTo(ix - 3, iy - 6); ctx.lineTo(ix, iy - 9); ctx.lineTo(ix + 3, iy - 6); }
    if (i === 1) { ctx.moveTo(ix - 5, iy - 8); ctx.lineTo(ix + 5, iy - 8); ctx.lineTo(ix + 5, iy + 8); ctx.lineTo(ix, iy + 4); ctx.lineTo(ix - 5, iy + 8); ctx.closePath(); }
    if (i === 2) { ctx.moveTo(ix, iy - 5); ctx.lineTo(ix - 8, iy - 7); ctx.lineTo(ix - 8, iy + 6); ctx.lineTo(ix, iy + 8); ctx.lineTo(ix + 8, iy + 6); ctx.lineTo(ix + 8, iy - 7); ctx.closePath(); ctx.moveTo(ix, iy - 5); ctx.lineTo(ix, iy + 8); }
    if (i === 3) { ctx.moveTo(ix - 6, iy); ctx.lineTo(ix + 6, iy); ctx.moveTo(ix, iy - 6); ctx.lineTo(ix, iy + 6); }
    if (i === 4) { ctx.arc(ix, iy, 6.5, 0, Math.PI * 2); ctx.moveTo(ix - 6, iy); ctx.lineTo(ix + 6, iy); }
    ctx.stroke();
    text(ctx, s, MX(46), y + rowH / 2, { size: 12.5, weight: 500, color: '#1C1C1E', align: al, rtl });
  });
  ctx.fillStyle = DEV.sep; ctx.fillRect(mx + 16, my + rowY(2) + rowH + gap / 2, mw - 32, 1);
  ctx.fillRect(mx + 16, by - 2, mw - 32, 1);
  if (hl.book && hl.k > 0) rr(ctx, bx - 46, by + 4, 92, bh - 10, 14, `rgba(209,209,214,${hl.k})`);
  ctx.strokeStyle = '#1C1C1E'; ctx.lineWidth = 1.7; ctx.lineJoin = 'round';
  const iy = by + 20;
  ctx.beginPath(); ctx.moveTo(bx, iy - 6); ctx.quadraticCurveTo(bx - 5, iy - 9, bx - 10, iy - 7); ctx.lineTo(bx - 10, iy + 7); ctx.quadraticCurveTo(bx - 5, iy + 5, bx, iy + 8);
  ctx.quadraticCurveTo(bx + 5, iy + 5, bx + 10, iy + 7); ctx.lineTo(bx + 10, iy - 7); ctx.quadraticCurveTo(bx + 5, iy - 9, bx, iy - 6); ctx.lineTo(bx, iy + 8); ctx.stroke();
  ctx.strokeRect(ax - 6, iy - 4, 11, 11); ctx.beginPath(); ctx.moveTo(ax - 2, iy - 8); ctx.lineTo(ax + 9, iy - 8); ctx.lineTo(ax + 9, iy + 3); ctx.stroke();
  text(ctx, P.bookmarks, bx, by + 44, { size: 11, weight: 600, color: '#1C1C1E', align: 'center', rtl });
  text(ctx, P.allTabs, ax, by + 44, { size: 11, weight: 600, color: '#1C1C1E', align: 'center', rtl });
  ctx.restore();
  return { row: (i) => [mx + mw / 2, my + rowY(i) + rowH / 2], book: [bx, by + 26] };
}
// «Added to Bookmarks ⌄»: the small bar Safari shows in place of the address after adding.
function addedPill(ctx, P, rtl, k, hot) {
  if (k <= 0) return [SW / 2, SH - 46];
  const y = SH - 46;
  ctx.save(); ctx.globalAlpha = Math.min(1, k * 2);
  softShadow(ctx, 'rgba(0,0,0,.14)', 10, 2); rr(ctx, 62, y - 22, SW - 124, 44, 22, hot ? '#E2E2E7' : '#F4F4F6'); softShadow(ctx);
  ctx.beginPath(); ctx.rect(66, y - 22, SW - 132, 44); ctx.clip();
  ctx.font = '500 11.5px "Readex Pro", sans-serif'; const w1 = ctx.measureText(P.addedTo).width;
  ctx.font = '700 11.5px "Readex Pro", sans-serif'; const w2 = ctx.measureText(P.pillName).width;
  const total = w1 + 6 + 12 + 4 + w2 + 6 + 8;
  let x = SW / 2 + (rtl ? total / 2 : -total / 2);
  const step = (w) => { const at = rtl ? x - w / 2 : x + w / 2; x += rtl ? -w : w; return at; };
  text(ctx, P.addedTo, step(w1), y, { size: 11.5, weight: 500, color: '#3C3C43', align: 'center', rtl }); step(6);
  const bx = step(12);
  ctx.strokeStyle = DEV.blue; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(bx - 4, y - 6); ctx.lineTo(bx + 4, y - 6); ctx.lineTo(bx + 4, y + 6); ctx.lineTo(bx, y + 3); ctx.lineTo(bx - 4, y + 6); ctx.closePath(); ctx.stroke();
  step(4);
  text(ctx, P.pillName, step(w2), y, { size: 11.5, weight: 700, color: '#1C1C1E', align: 'center', rtl }); step(6);
  const cx = step(8);
  ctx.strokeStyle = '#1C1C1E'; ctx.beginPath(); ctx.moveTo(cx - 3.5, y - 2); ctx.lineTo(cx, y + 2); ctx.lineTo(cx + 3.5, y - 2); ctx.stroke();
  ctx.restore();
  return [SW / 2, y];
}
// A round button (iOS 26): the ✓ in blue, the trash in red, ✕ and ⋯ in grey.
function roundBtn(ctx, x, y, kind, hot = 0) {
  const blue = kind === 'check';
  ctx.beginPath(); ctx.arc(x, y, 17, 0, Math.PI * 2); ctx.fillStyle = blue ? (hot ? '#0060DF' : DEV.blue) : hot ? '#DCDCE1' : '#fff'; ctx.fill();
  ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (blue) { ctx.strokeStyle = '#fff'; ctx.beginPath(); ctx.moveTo(x - 6.5, y); ctx.lineTo(x - 2, y + 5); ctx.lineTo(x + 7, y - 5); ctx.stroke(); }
  if (kind === 'trash') { ctx.strokeStyle = '#FF3B30'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(x - 7, y - 5); ctx.lineTo(x + 7, y - 5); ctx.moveTo(x - 2.5, y - 5); ctx.lineTo(x - 2.5, y - 8); ctx.lineTo(x + 2.5, y - 8); ctx.lineTo(x + 2.5, y - 5); ctx.moveTo(x - 5, y - 4); ctx.lineTo(x - 4, y + 8); ctx.lineTo(x + 4, y + 8); ctx.lineTo(x + 5, y - 4); ctx.stroke(); }
  if (kind === 'x') { ctx.strokeStyle = '#1C1C1E'; ctx.beginPath(); ctx.moveTo(x - 5.5, y - 5.5); ctx.lineTo(x + 5.5, y + 5.5); ctx.moveTo(x + 5.5, y - 5.5); ctx.lineTo(x - 5.5, y + 5.5); ctx.stroke(); }
  if (kind === 'dots') { ctx.fillStyle = '#1C1C1E'; for (const d of [-6, 0, 6]) { ctx.beginPath(); ctx.arc(x + d, y, 1.9, 0, Math.PI * 2); ctx.fill(); } }
}
// The bubble over a selected field: Cut · Copy · Paste · AutoFill (Paste can light up).
function editMenu(ctx, P, x, y, k, hot = 0) {
  if (k <= 0) return null;
  ctx.save(); ctx.globalAlpha = k;
  const words = P.editMenu; ctx.font = '500 11.5px "Readex Pro", sans-serif';
  const ws = words.map((s) => ctx.measureText(s).width + 20), w = ws.reduce((a, b) => a + b, 0) + 14;
  const x0 = Math.max(8, Math.min(SW - 8 - w, x - w / 2));
  softShadow(ctx, 'rgba(0,0,0,.2)', 14, 3); rr(ctx, x0, y - 34, w, 30, 15, '#fff'); softShadow(ctx);
  let cx = x0 + 7, paste = null;
  words.forEach((s, i) => {
    if (i === 2) { paste = [cx + ws[i] / 2, y - 19]; if (hot > 0) rr(ctx, cx + 1, y - 31, ws[i] - 2, 24, 12, `rgba(209,209,214,${hot})`); }
    text(ctx, s, cx + ws[i] / 2, y - 19, { size: 11.5, weight: 500, color: '#1C1C1E', align: 'center', rtl: true });
    cx += ws[i];
  });
  ctx.restore();
  return paste;
}
// Safari's «Edit Bookmark» screen: name and address, then the folders.
function safariEdit(ctx, P, L, rtl, top, s = {}) {
  const X = (v) => (rtl ? SW - v : v), al = rtl ? 'right' : 'left';
  ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(0, 0, SW, SH);
  rr(ctx, 0, top, SW, SH - top + 30, 22, DEV.sheet);
  const hy = top + 34;
  roundBtn(ctx, X(30), hy, 'trash'); roundBtn(ctx, X(SW - 30), hy, 'check', s.checkHot);
  text(ctx, P.editBookmark, SW / 2, hy, { size: 13.5, weight: 700, color: '#1C1C1E', align: 'center', rtl });
  // the card: Jadwal's icon, the name, the address
  const cy = top + 70;
  rr(ctx, 12, cy, SW - 24, 78, 16, '#fff');
  jadwalIcon(ctx, rtl ? SW - 22 - 34 : 22, cy + 22, 34);
  text(ctx, L.brand, X(SW - 26), cy + 22, { size: 13, weight: 600, color: '#1C1C1E', align: rtl ? 'left' : 'right', rtl });
  ctx.fillStyle = DEV.sep; ctx.fillRect(rtl ? 24 : 66, cy + 39, SW - 90, 1);
  const ux = rtl ? 24 : 66, uw = SW - 90, uy = cy + 58;
  ctx.save(); ctx.beginPath(); ctx.rect(ux, uy - 12, uw, 24); ctx.clip();
  const url = s.url || '';
  ctx.font = '500 10.5px "Segoe UI", "Readex Pro", sans-serif';
  const tw = ctx.measureText(url).width;
  const tx0 = s.tail ? ux + uw - 16 - tw : ux + 2; // a long link shows its end, like iOS after a paste
  if (s.sel > 0) rr(ctx, tx0 - 2, uy - 9, Math.min(tw, uw - 14) + 4, 18, 3, `rgba(10,132,255,${.25 * s.sel})`);
  ui(ctx, url, tx0, uy, { size: 10.5, weight: 500, color: '#1C1C1E' });
  if (s.caret) { ctx.fillStyle = DEV.blue; ctx.fillRect(Math.min(ux + uw - 14, tx0 + tw + 1), uy - 8, 1.5, 16); }
  ctx.restore();
  ctx.beginPath(); ctx.arc(ux + uw - 6, uy, 6, 0, Math.PI * 2); ctx.fillStyle = '#C7C7CC'; ctx.fill();
  // folders
  text(ctx, P.folders, X(24), cy + 104, { size: 12, weight: 700, color: '#6C6C70', align: al, rtl });
  const fy = cy + 118;
  rr(ctx, 12, fy, SW - 24, 112, 16, '#fff');
  [[P.bookmarks, true], [P.readingList, false]].forEach(([s2, on], i) => {
    const y = fy + 18 + i * 36;
    rr(ctx, X(30) - 7, y - 7, 14, 14, 3, i ? '#E5E5EA' : 'rgba(10,132,255,.18)');
    text(ctx, s2, X(48), y, { size: 12.5, weight: 500, color: '#1C1C1E', align: al, rtl });
    if (on) { ctx.strokeStyle = DEV.blue; ctx.lineWidth = 2; ctx.beginPath(); const cx = X(SW - 32); ctx.moveTo(cx - 5, y); ctx.lineTo(cx - 1, y + 4); ctx.lineTo(cx + 6, y - 5); ctx.stroke(); }
    ctx.fillStyle = DEV.sep; ctx.fillRect(rtl ? 24 : 48, y + 18, SW - 72, 1);
  });
  text(ctx, P.showAll, SW / 2, fy + 90, { size: 12.5, weight: 500, color: DEV.blue, align: 'center', rtl });
  return { url: [ux + uw / 2, uy], check: [X(SW - 30), hy] };
}
// The Bookmarks sheet (iOS 26): «Recently Saved» cards on top, the three tabs, today's list.
function safariBookmarks(ctx, P, L, rtl, top, hl = 0) {
  const X = (v) => (rtl ? SW - v : v), al = rtl ? 'right' : 'left';
  ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(0, 0, SW, SH);
  rr(ctx, 0, top, SW, SH - top + 30, 22, DEV.sheet);
  roundBtn(ctx, X(SW - 26), top + 30, 'x'); roundBtn(ctx, X(SW - 66), top + 30, 'dots');
  text(ctx, P.recentlySaved + (rtl ? ' ‹' : ' ›'), X(16), top + 66, { size: 13.5, weight: 700, color: '#6C6C70', align: al, rtl });
  const cw = (SW - 44) / 2, cy = top + 82;
  let first = null;
  for (let i = 0; i < 2; i++) {
    const cx = rtl ? SW - 16 - cw - i * (cw + 12) : 16 + i * (cw + 12);
    rr(ctx, cx, cy, cw, 104, 14, i === 0 && hl > 0 ? `rgb(${255 - 46 * hl},${255 - 46 * hl},${255 - 41 * hl})` : '#E9E9EE');
    ctx.strokeStyle = '#C7C7CC'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx + cw / 2, cy + 36, 15, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx + cw / 2 - 5, cy + 41); ctx.lineTo(cx + cw / 2 + 5, cy + 31); ctx.stroke();
    text(ctx, L.brand, rtl ? cx + cw - 10 : cx + 10, cy + 76, { size: 12, weight: 700, color: '#1C1C1E', align: al, rtl });
    text(ctx, P.bookmarks, rtl ? cx + cw - 10 : cx + 10, cy + 92, { size: 9.5, weight: 500, color: DEV.gray, align: al, rtl });
    if (i === 0) first = [cx + cw / 2, cy + 52];
  }
  // the three tabs: bookmarks, reading list, history
  const sy = cy + 124;
  rr(ctx, 14, sy - 13, SW - 28, 26, 13, '#E3E3E8');
  const third = (SW - 28) / 3;
  rr(ctx, (rtl ? 14 : 14 + 2 * third) + 2, sy - 11, third - 4, 22, 11, '#fff');
  ctx.strokeStyle = '#1C1C1E'; ctx.lineWidth = 1.4;
  for (let i = 0; i < 3; i++) {
    const x = rtl ? SW - 14 - third * (i + .5) : 14 + third * (i + .5);
    ctx.beginPath();
    if (i === 0) { ctx.moveTo(x, sy - 4); ctx.lineTo(x - 6, sy - 6); ctx.lineTo(x - 6, sy + 5); ctx.lineTo(x, sy + 7); ctx.lineTo(x + 6, sy + 5); ctx.lineTo(x + 6, sy - 6); ctx.closePath(); }
    if (i === 1) { ctx.arc(x - 4, sy + 1, 3.2, 0, Math.PI * 2); ctx.moveTo(x + 7.2, sy + 1); ctx.arc(x + 4, sy + 1, 3.2, 0, Math.PI * 2); }
    if (i === 2) { ctx.arc(x, sy, 6, 0, Math.PI * 2); ctx.moveTo(x, sy - 3.5); ctx.lineTo(x, sy); ctx.lineTo(x + 3, sy + 2); }
    ctx.stroke();
  }
  text(ctx, P.today, X(18), sy + 34, { size: 13, weight: 700, color: '#1C1C1E', align: al, rtl });
  const ly = sy + 50;
  rr(ctx, 12, ly, SW - 24, SH - ly + 20, 16, '#fff');
  for (let i = 0; i < 4; i++) {
    const y = ly + 26 + i * 44, jad = i % 2 === 1;
    if (jad) jadwalIcon(ctx, X(30) - 9, y - 9, 18); else { ctx.beginPath(); ctx.arc(X(30), y, 8, 0, Math.PI * 2); ctx.fillStyle = '#D6E4EE'; ctx.fill(); }
    text(ctx, jad ? L.brand : P.portalTitle, X(50), y - 7, { size: 11.5, weight: 600, color: '#1C1C1E', align: al, rtl });
    ui(ctx, jad ? 'https://' + P.jadwalUrl + '/' : 'https://' + P.portalUrl + '/…', rtl ? SW - 50 : 50, y + 9, { size: 9.5, color: DEV.gray, align: rtl ? 'right' : 'left', max: SW - 80 });
  }
  return { first };
}
function drawIphone(ctx, t, L) {
  const S = STEPS.iphone, W = BM_PHONE.W, H = BM_PHONE.H, P = L.iphone, rtl = L.rtl !== false, LEN = bmLen('iphone');
  t = ((t % LEN) + LEN) % LEN;
  const step = S.findIndex((s, i) => t >= s && t < S[i + 1]), r = t - S[step];
  backdrop(ctx, W, H);
  // view framings, in canvas coordinates (screen point + PX + BZ)
  const sx = (v) => PX + BZ + v, sy = (v) => PY + BZ + v;
  const keys = [[0, W / 2, 330, 1]];
  if (step === 0) keys.push([600, sx(SW / 2), sy(290), 1.9], [2300, W / 2, 330, 1]);
  if (step === 1) keys.push([S[1], sx(SW - 90), sy(SH - 150), 1.6], [S[1] + 2600, sx(SW / 2), sy(SH - 80), 1.8]);
  if (step === 2) keys.push([S[2] - 700, sx(SW / 2), sy(SH - 80), 1.8], [S[2] + 700, W / 2, 330, 1], [S[2] + 1500, sx(SW / 2), sy(170), 1.5]);
  if (step === 3) keys.push([S[3] - 700, sx(SW / 2), sy(170), 1.5], [S[3], sx(SW / 2), sy(150), 1.8], [S[3] + 2700, sx(rtl ? 80 : SW - 80), sy(100), 1.7], [S[3] + 3400, W / 2, 330, 1]);
  if (step === 4) keys.push([S[4] + 200, sx(SW - 90), sy(SH - 150), 1.6], [S[4] + 2100, W / 2, 330, 1]);
  if (step === 5) keys.push([S[5], sx(SW / 2), sy(200), 1.6], [S[5] + 1800, W / 2, 330, 1]);
  ctx.save();
  camera(ctx, W, H, keys, t);
  phoneBody(ctx, 'iphone');
  ctx.save(); ctx.translate(PX + BZ, PY + BZ);
  ctx.beginPath(); ctx.roundRect(0, 0, SW, SH, 44); ctx.clip();
  const page = { x: 0, y: 48, w: SW, h: SH - 48 };
  let tx = 0, ty = 0, k = 0;

  if (step <= 3) {
    // Steps 1–4 happen over Jadwal's import page
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, SW, SH);
    const j = jadwalImport(ctx, page, L, { copyHot: step === 0 && r > 1300 && r < 1700, copied: step === 0 && r > 1600, glow: step === 0 ? ease(seg(r, 300, 700)) * (1 - seg(r, 2200, 2600)) : 0 });
    statusBar(ctx, 'iphone', rtl);
    const pillK = step === 1 ? ease(seg(r, 2300, 2600)) : step === 2 ? 1 - seg(r, 700, 900) : 0;
    const bar = compactBar(ctx, P.jadwalUrl, { more: step === 1 && r > 300 && r < 800 });
    const pill = addedPill(ctx, P, rtl, pillK, step === 2 && r > 280 && r < 700);
    if (step === 0) {
      tx = j.copy.x + j.copy.w / 2; ty = j.copy.y + j.copy.h / 2; k = press(t, 1450);
      toastPill(ctx, L.copied, ease(seg(r, 1600, 1850)) * (1 - seg(r, 2500, 2800)), j.copy.y - 44, rtl);
    }
    if (step === 1) {
      // ⋯ → «Add to Bookmarks»; Safari then says «Added to Bookmarks» in the bar
      tx = bar.more[0]; ty = bar.more[1]; k = press(t, S[1] + 500);
      const pop = back(seg(r, 650, 950)) * (1 - inout(seg(r, 2050, 2250)));
      const m = safariMore(ctx, P, rtl, pop, { row: 1, k: seg(r, 1750, 1850) * (1 - seg(r, 2100, 2200)) });
      if (r > 950) { const mv = inout(seg(r, 1050, 1650)); const p = m.row(1); tx = mix(bar.more[0], p[0], mv); ty = mix(bar.more[1], p[1], mv); k = press(t, S[1] + 1800); }
      if (r > 2250) { const mv = inout(seg(r, 2400, 3000)); tx = mix(tx, pill[0], mv); ty = mix(ty, pill[1], mv); k = 0; }
    }
    if (step === 2) {
      // tap «Added to Bookmarks» → «Edit Bookmark» (the name is already «جدول»)
      tx = pill[0]; ty = pill[1]; k = press(t, S[2] + 450);
      const up = inout(seg(r, 750, 1150));
      if (up > 0) safariEdit(ctx, P, L, rtl, 44 + (1 - up) * SH, { url: 'https://' + P.jadwalUrl + '/#/import' });
      if (r > 750) k = 0;
    }
    if (step === 3) {
      // tap the address, Paste the copied link over it, then ✓
      const down = inout(seg(r, 3550, 3900));
      const pasted = r > 1950;
      const kb = ease(seg(r, 350, 650)) * (1 - ease(seg(r, 3300, 3550)));
      const e = safariEdit(ctx, P, L, rtl, 44 + down * SH, {
        url: pasted ? JS_LINK_LONG : 'https://' + P.jadwalUrl + '/#/import', tail: pasted, caret: r > 400 && r < 3300 && pasted,
        sel: !pasted ? ease(seg(r, 650, 850)) : 0, checkHot: r > 3150 && r < 3450,
      });
      keyboard(ctx, kb);
      const pst = editMenu(ctx, P, e.url[0], e.url[1] - 8, ease(seg(r, 800, 1000)) * (1 - seg(r, 1900, 2000)), seg(r, 1700, 1800));
      tx = e.url[0]; ty = e.url[1]; k = press(t, S[3] + 450);
      if (pst && r > 1000) { const mv = inout(seg(r, 1050, 1550)); tx = mix(e.url[0], pst[0], mv); ty = mix(e.url[1], pst[1], mv); k = press(t, S[3] + 1800); }
      if (r > 2100) { const mv = inout(seg(r, 2300, 2900)); tx = mix(tx, e.check[0], mv); ty = mix(ty, e.check[1], mv); k = press(t, S[3] + 3250); }
      if (r > 3550) k = 0;
    }
  } else if (step <= 5) {
    // On the portal's offered-courses page: ⋯ → «Bookmarks» → «جدول» under Recently Saved.
    // (Not the address bar: Safari won't run a bookmark picked from its suggestions.)
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, SW, SH);
    portalCourses(ctx, page, L, step === 4 ? seg(r, 0, 700) : 1);
    statusBar(ctx, 'iphone', rtl);
    const bar = compactBar(ctx, P.portalUrl, { more: step === 4 && r > 400 && r < 900 });
    if (step === 4) {
      tx = bar.more[0]; ty = bar.more[1]; k = press(t, S[4] + 600);
      const pop = back(seg(r, 750, 1050)) * (1 - inout(seg(r, 2000, 2150)));
      const m = safariMore(ctx, P, rtl, pop, { book: true, k: seg(r, 1750, 1850) * (1 - seg(r, 2050, 2150)) });
      if (r > 1050) { const mv = inout(seg(r, 1100, 1650)); tx = mix(bar.more[0], m.book[0], mv); ty = mix(bar.more[1], m.book[1], mv); k = press(t, S[4] + 1800); }
      const up = inout(seg(r, 2150, 2550));
      if (up > 0) { safariBookmarks(ctx, P, L, rtl, 40 + (1 - up) * SH); k = r < 2150 ? k : 0; }
    } else {
      const off = inout(seg(r, 1500, 1850));
      const b = safariBookmarks(ctx, P, L, rtl, 40 + off * SH, seg(r, 1000, 1100) * (1 - seg(r, 1400, 1500)));
      const mv = inout(seg(r, 200, 800));
      tx = mix(SW / 2, b.first[0], mv); ty = mix(SH - 60, b.first[1], mv); k = press(t, S[5] + 1050);
      if (r > 1500) k = 0;
    }
  } else {
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, SW, SH);
    jadwalImport(ctx, page, L, {});
    ctx.fillStyle = 'rgba(246,248,246,.95)'; ctx.fillRect(0, page.y + 40, SW, page.h);
    statusBar(ctx, 'iphone', rtl);
    doneCheck(ctx, SW / 2, 190, r, L, SW - 60);
    compactBar(ctx, P.jadwalUrl, {});
  }
  touch(ctx, tx, ty, k);
  ctx.restore(); // screen
  ctx.restore(); // view
  caption(ctx, W, 650, t, S, L, P.captions);
}

// ---------- Android (Chrome) ----------
// Chrome's top bar on Android: home, the address, +, the tab count and ⋮ (mirrored in Arabic).
function chromeTop(ctx, L, url, hot = {}) {
  const rtl = L.rtl !== false, X = (v) => (rtl ? SW - v : v);
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 34, SW, 56);
  const pw = SW - 136, px = rtl ? SW - 40 - pw : 40;
  rr(ctx, px, 42, pw, 40, 20, hot.addr ? '#DCDDE0' : '#E9EAED');
  ctx.save(); ctx.beginPath(); ctx.rect(px + 10, 42, pw - 20, 40); ctx.clip();
  if (hot.typing != null) {
    text(ctx, hot.typing, X(54), 62, { size: 13.5, weight: 500, color: '#1F1F1F', align: rtl ? 'right' : 'left', rtl });
    ctx.font = '500 13.5px "Readex Pro", sans-serif'; const w = ctx.measureText(hot.typing).width;
    if ((hot.blink ?? 1) > .5) { ctx.fillStyle = DEV.ablue; ctx.fillRect(rtl ? X(54) - w - 3 : X(54) + w + 2, 53, 1.6, 18); }
  } else text(ctx, url, px + pw / 2, 62, { size: 12.5, weight: 500, color: '#1F1F1F', align: 'center', rtl: false });
  ctx.restore();
  ctx.strokeStyle = '#444746'; ctx.lineWidth = 1.8; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const hx = X(20);
  ctx.beginPath(); ctx.moveTo(hx - 8, 63); ctx.lineTo(hx, 55); ctx.lineTo(hx + 8, 63); ctx.moveTo(hx - 6, 61); ctx.lineTo(hx - 6, 70); ctx.lineTo(hx + 6, 70); ctx.lineTo(hx + 6, 61); ctx.stroke();
  const plx = X(SW - 80); ctx.beginPath(); ctx.moveTo(plx - 7, 62); ctx.lineTo(plx + 7, 62); ctx.moveTo(plx, 55); ctx.lineTo(plx, 69); ctx.stroke();
  const cx = X(SW - 50); rr(ctx, cx - 9, 53, 18, 18, 4, null, '#444746', 1.8);
  text(ctx, '2', cx, 62.5, { size: 10.5, weight: 700, color: '#444746', align: 'center', rtl: false });
  const mx = X(SW - 20);
  if (hot.menu) { ctx.beginPath(); ctx.arc(mx, 62, 16, 0, Math.PI * 2); ctx.fillStyle = 'rgba(0,0,0,.1)'; ctx.fill(); }
  for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.arc(mx, 62 + i * 6, 2, 0, Math.PI * 2); ctx.fillStyle = '#444746'; ctx.fill(); }
  return { addr: [px + pw / 2, 62], menu: [mx, 62] };
}
function navBar(ctx) { ctx.fillStyle = '#fff'; ctx.fillRect(0, SH - 22, SW, 22); rr(ctx, SW / 2 - 50, SH - 12, 100, 4, 2, '#1F1F1F'); }
function star(ctx, x, y, R, fill, color = '#444746') {
  ctx.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rad = i % 2 ? R * .45 : R; ctx.lineTo(x + rad * Math.cos(a), y + rad * Math.sin(a)); } ctx.closePath();
  if (fill) { ctx.fillStyle = fill === true ? DEV.ablue : fill; ctx.fill(); } else { ctx.strokeStyle = color; ctx.lineWidth = 1.6; ctx.stroke(); }
}
// Chrome's ⋮ menu: the round buttons on top (back, forward, ☆, download, reload), then the list.
function chromeMenu(ctx, P, rtl, open, s = {}) {
  const mw = 206, mx = rtl ? 6 : SW - mw - 6, my = 38, al = rtl ? 'right' : 'left';
  const MX = (v) => (rtl ? mx + mw - v : mx + v);
  const ix = (i) => MX(24 + i * 39.5), iy = my + 26;
  if (open <= 0) return { star: [ix(2), iy] };
  const groups = P.menuItems, rowH = 30;
  let h = 56; groups.forEach((g) => { h += g.length * rowH + 10; });
  ctx.save(); ctx.globalAlpha = Math.min(1, open);
  ctx.translate(MX(mw - 14), my); ctx.scale(.85 + .15 * open, .85 + .15 * open); ctx.translate(-MX(mw - 14), -my);
  softShadow(ctx, 'rgba(0,0,0,.22)', 18, 4); rr(ctx, mx, my, mw, h, 14, '#fff'); softShadow(ctx);
  ['back', 'fwd', 'star', 'down', 'reload'].forEach((ic, i) => {
    const x = ix(i), y = iy, dim = ic === 'fwd';
    ctx.beginPath(); ctx.arc(x, y, 15, 0, Math.PI * 2); ctx.fillStyle = ic === 'star' && s.starHot > 0 ? `rgba(11,87,208,${.08 + .12 * s.starHot})` : '#EEF0F2'; ctx.fill();
    ctx.strokeStyle = dim ? '#B4B6B9' : '#1F1F1F'; ctx.lineWidth = 1.7; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const d = (ic === 'back' ? -1 : 1) * (rtl ? -1 : 1);
    if (ic === 'back' || ic === 'fwd') { ctx.beginPath(); ctx.moveTo(x - 6 * d, y); ctx.lineTo(x + 6 * d, y); ctx.moveTo(x + 1 * d, y - 5); ctx.lineTo(x + 6 * d, y); ctx.lineTo(x + 1 * d, y + 5); ctx.stroke(); }
    if (ic === 'star') star(ctx, x, y, 7.5, s.starred ? true : false, '#1F1F1F');
    if (ic === 'down') { ctx.beginPath(); ctx.moveTo(x, y - 7); ctx.lineTo(x, y + 3); ctx.moveTo(x - 4.5, y - 1); ctx.lineTo(x, y + 3); ctx.lineTo(x + 4.5, y - 1); ctx.moveTo(x - 6, y + 7); ctx.lineTo(x + 6, y + 7); ctx.stroke(); }
    if (ic === 'reload') { ctx.beginPath(); ctx.arc(x, y, 6, -2.4, 2.6); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x - 5.5, y - 8); ctx.lineTo(x - 4.5, y - 3.5); ctx.lineTo(x, y - 4.5); ctx.stroke(); }
  });
  let y = my + 56;
  groups.forEach((g, gi) => {
    g.forEach((s2, i) => {
      const ry = y + i * rowH + rowH / 2;
      const isBm = gi === 2 && i === 1;
      if (isBm) star(ctx, MX(22), ry, 6.5, '#1F1F1F');
      else rr(ctx, MX(22) - 6, ry - 6, 12, 12, 3, null, '#444746', 1.5);
      text(ctx, s2, MX(42), ry, { size: 11.5, weight: 400, color: '#1F1F1F', align: al, rtl });
    });
    y += g.length * rowH + 10;
    if (gi < groups.length - 1) { ctx.fillStyle = '#E3E3E3'; ctx.fillRect(mx + 14, y - 6, mw - 28, 1); }
  });
  ctx.restore();
  return { star: [ix(2), iy] };
}
// The message after ☆: «Saved in Mobile bookmarks on this device ›» (tap it to edit).
function savedBar(ctx, P, rtl, k, hot) {
  const y = SH - 92 + (1 - k) * 30, X = (v) => (rtl ? SW - v : v), al = rtl ? 'right' : 'left';
  if (k <= 0) return [SW / 2, y + 26];
  ctx.save(); ctx.globalAlpha = Math.min(1, k);
  softShadow(ctx, 'rgba(0,0,0,.2)', 14, 3); rr(ctx, 8, y, SW - 16, 52, 14, hot ? '#EDEEF0' : '#fff'); softShadow(ctx);
  rr(ctx, X(22) - 13, y + 13, 26, 26, 7, C.deep);
  for (let i = 0; i < 3; i++) rr(ctx, X(22) - 7 + i * 5, y + 20 + (i % 2) * 3, 3, 10, 1, '#fff');
  text(ctx, P.savedIn, X(46), y + 19, { size: 11, weight: 500, color: '#1F1F1F', align: al, rtl });
  text(ctx, P.onDevice, X(46), y + 35, { size: 11, weight: 500, color: '#1F1F1F', align: al, rtl });
  text(ctx, rtl ? '‹' : '›', X(SW - 26), y + 26, { size: 20, weight: 500, color: '#444746', align: 'center', rtl: false });
  ctx.restore();
  return [SW / 2, y + 26];
}
// «Edit bookmark»: name, URL (outlined fields), folder.
function chromeEdit(ctx, P, L, rtl, s = {}) {
  const X = (v) => (rtl ? SW - v : v), al = rtl ? 'right' : 'left';
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 34, SW, SH);
  const d = rtl ? 1 : -1, bx = X(22);
  ctx.strokeStyle = '#1F1F1F'; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (s.backHot) { ctx.beginPath(); ctx.arc(bx, 62, 16, 0, Math.PI * 2); ctx.fillStyle = 'rgba(0,0,0,.1)'; ctx.fill(); }
  ctx.beginPath(); ctx.moveTo(bx - 7 * d, 62); ctx.lineTo(bx + 7 * d, 62); ctx.moveTo(bx + 1 * d, 56); ctx.lineTo(bx + 7 * d, 62); ctx.lineTo(bx + 1 * d, 68); ctx.stroke();
  text(ctx, P.editTitle, X(46), 62, { size: 15, weight: 500, color: '#1F1F1F', align: al, rtl });
  const tx = X(SW - 22); ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(tx - 6, 57); ctx.lineTo(tx + 6, 57); ctx.moveTo(tx - 4.5, 58); ctx.lineTo(tx - 3.5, 69); ctx.lineTo(tx + 3.5, 69); ctx.lineTo(tx + 4.5, 58); ctx.moveTo(tx - 2, 57); ctx.lineTo(tx - 2, 54); ctx.lineTo(tx + 2, 54); ctx.lineTo(tx + 2, 57); ctx.stroke();
  field(ctx, 14, 102, SW - 28, P.nameLabel, L.brand, { rtl, android: true });
  field(ctx, 14, 168, SW - 28, P.urlLabel, s.url, { rtl, android: true, ltrValue: true, small: s.small, focus: s.focus ? 1 : 0 });
  if (s.sel > 0) { ctx.font = '500 13px "Segoe UI", "Readex Pro", sans-serif'; const w = Math.min(SW - 60, ctx.measureText(s.url).width); rr(ctx, 26, 183, w + 4, 20, 3, `rgba(11,87,208,${.22 * s.sel})`); }
  text(ctx, P.folderLabel, X(18), 238, { size: 11, weight: 500, color: '#444746', align: al, rtl });
  const fx = rtl ? SW - 18 - 54 : 18;
  rr(ctx, fx, 252, 54, 54, 12, '#D3E3FD');
  ctx.strokeStyle = DEV.ablue; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(fx + 19, 268); ctx.lineTo(fx + 25, 268); ctx.lineTo(fx + 27, 271); ctx.lineTo(fx + 36, 271); ctx.lineTo(fx + 36, 282); ctx.lineTo(fx + 19, 282); ctx.closePath(); ctx.stroke();
  text(ctx, '4', fx + 27, 295, { size: 10, weight: 500, color: DEV.ablue, align: 'center', rtl: false });
  text(ctx, P.mobileBookmarks, X(84), 279, { size: 12, weight: 500, color: '#1F1F1F', align: al, rtl });
  text(ctx, rtl ? '‹' : '›', X(SW - 20), 279, { size: 18, color: '#444746', align: 'center', rtl: false });
  return { url: [SW / 2, 193], back: [bx, 62] };
}
// The suggestions under the address bar while typing «جدول»; the bookmark is the row with ☆.
function chromeSuggest(ctx, P, L, rtl, k, hl = 0) {
  const X = (v) => (rtl ? SW - v : v), al = rtl ? 'right' : 'left';
  if (k <= 0) return [SW / 2, 222];
  ctx.save(); ctx.globalAlpha = Math.min(1, k);
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 90, SW, 200);
  const rows = [['search', L.brand, null], ['page', L.brand, P.jadwalUrl + '/#/import'], ['star', L.brand, 'javascript:(function()%7B%0Afun…']];
  rows.forEach(([kind, s1, s2], i) => {
    const y = 90 + i * 50 + 25;
    if (kind === 'star' && hl > 0) { ctx.fillStyle = `rgba(0,0,0,${.08 * hl})`; ctx.fillRect(0, y - 25, SW, 50); }
    if (kind === 'search') { ctx.strokeStyle = '#444746'; ctx.lineWidth = 1.7; ctx.beginPath(); ctx.arc(X(24), y - 2, 6, 0, Math.PI * 2); ctx.moveTo(X(24) + 4.5 * (rtl ? 1 : -1) * -1, y + 3); ctx.lineTo(X(24) + 9 * (rtl ? -1 : 1) * -1 * -1, y + 8); ctx.stroke(); }
    if (kind === 'page') { rr(ctx, X(24) - 10, y - 10, 20, 20, 5, C.deep); for (let j = 0; j < 3; j++) rr(ctx, X(24) - 5 + j * 4, y - 4 + (j % 2) * 2, 2.4, 7, 1, '#fff'); }
    if (kind === 'star') { rr(ctx, X(24) - 10, y - 10, 20, 20, 5, '#E9EAED'); ctx.strokeStyle = '#5F6368'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(X(24) - 4, y - 4); ctx.lineTo(X(24) + 4, y + 4); ctx.moveTo(X(24) + 4, y - 4); ctx.lineTo(X(24) + 4, y + 4); ctx.lineTo(X(24) - 4, y + 4); ctx.stroke(); star(ctx, X(SW - 24), y, 7.5, false, '#444746'); }
    text(ctx, s1, X(48), s2 ? y - 8 : y, { size: 13, weight: 600, color: '#1F1F1F', align: al, rtl });
    if (s2) ui(ctx, s2, rtl ? SW - 48 : 48, y + 10, { size: 10.5, color: '#0B57D0', align: rtl ? 'right' : 'left', max: SW - 90 });
    ctx.fillStyle = '#EEE'; ctx.fillRect(0, y + 25, SW, 1);
  });
  ctx.restore();
  return [SW / 2, 90 + 2 * 50 + 25];
}
function drawAndroid(ctx, t, L) {
  const S = STEPS.android, W = BM_PHONE.W, H = BM_PHONE.H, P = L.android, rtl = L.rtl !== false, LEN = bmLen('android');
  t = ((t % LEN) + LEN) % LEN;
  const step = S.findIndex((s, i) => t >= s && t < S[i + 1]), r = t - S[step];
  const X = (v) => (rtl ? SW - v : v);
  backdrop(ctx, W, H);
  const sx = (v) => PX + BZ + v, sy = (v) => PY + BZ + v;
  const keys = [[0, W / 2, 330, 1]];
  if (step === 0) keys.push([600, sx(SW / 2), sy(330), 1.9], [2300, W / 2, 330, 1]);
  if (step === 1) keys.push([S[1], sx(X(SW - 90)), sy(150), 1.7], [S[1] + 1900, sx(SW / 2), sy(SH - 80), 1.7]);
  if (step === 2) keys.push([S[2] - 700, sx(SW / 2), sy(SH - 80), 1.7], [S[2] + 900, W / 2, 330, 1], [S[2] + 1400, sx(SW / 2), sy(190), 1.6]);
  if (step === 3) keys.push([S[3] - 700, sx(SW / 2), sy(190), 1.6], [S[3] + 2600, sx(X(60)), sy(110), 1.7], [S[3] + 3800, W / 2, 330, 1]);
  if (step === 4) keys.push([S[4] + 500, sx(SW / 2), sy(140), 1.6]);
  if (step === 5) keys.push([S[5] - 700, sx(SW / 2), sy(140), 1.6], [S[5] + 1500, W / 2, 330, 1]);
  ctx.save();
  camera(ctx, W, H, keys, t);
  phoneBody(ctx, 'android');
  ctx.save(); ctx.translate(PX + BZ, PY + BZ);
  ctx.beginPath(); ctx.roundRect(0, 0, SW, SH, 32); ctx.clip();
  const page = { x: 0, y: 90, w: SW, h: SH - 112 };
  let tx = 0, ty = 0, k = 0;

  if (step <= 3) {
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, SW, SH);
    const j = jadwalImport(ctx, page, L, { copyHot: step === 0 && r > 1300 && r < 1700, copied: step === 0 && r > 1600, glow: step === 0 ? ease(seg(r, 300, 700)) * (1 - seg(r, 2200, 2600)) : 0 });
    statusBar(ctx, 'android', rtl);
    const top = chromeTop(ctx, L, P.jadwalUrl, { menu: step === 1 && r > 250 && r < 650 });
    navBar(ctx);
    if (step === 0) {
      tx = j.copy.x + j.copy.w / 2; ty = j.copy.y + j.copy.h / 2; k = press(t, 1450);
      toastPill(ctx, L.copied, ease(seg(r, 1600, 1850)) * (1 - seg(r, 2500, 2800)), SH - 70, rtl);
    }
    if (step === 1) {
      // ⋮ → ☆ (the star turns blue), then the «saved» message rises at the bottom
      tx = top.menu[0]; ty = top.menu[1]; k = press(t, S[1] + 450);
      const open = ease(seg(r, 550, 800)) * (1 - seg(r, 1800, 1950));
      const m = chromeMenu(ctx, P, rtl, open, { starred: r > 1650, starHot: seg(r, 1450, 1550) * (1 - seg(r, 1750, 1800)) });
      if (r > 800) { const mv = inout(seg(r, 900, 1400)); tx = mix(top.menu[0], m.star[0], mv); ty = mix(top.menu[1], m.star[1], mv); k = press(t, S[1] + 1550); }
      const bar = savedBar(ctx, P, rtl, ease(seg(r, 2000, 2300)), false);
      if (r > 1950) { const mv = inout(seg(r, 2200, 2750)); tx = mix(m.star[0], bar[0], mv); ty = mix(m.star[1], bar[1], mv); k = 0; }
    }
    if (step === 2) {
      // tap the message → «Edit bookmark»
      const bar = savedBar(ctx, P, rtl, 1 - seg(r, 900, 1000), r > 550 && r < 900);
      tx = bar[0]; ty = bar[1]; k = press(t, S[2] + 700);
      const inK = inout(seg(r, 1000, 1300));
      if (inK > 0) {
        ctx.save(); ctx.translate((rtl ? -1 : 1) * (1 - inK) * SW, 0);
        chromeEdit(ctx, P, L, rtl, { url: 'https://' + P.jadwalUrl + '/#/import' });
        statusBar(ctx, 'android', rtl); navBar(ctx);
        ctx.restore();
      }
      if (r > 1000) k = 0;
    }
    if (step === 3) {
      // tap the URL, hold it, «Paste» the link over it, then ← back
      const out = inout(seg(r, 3700, 4100));
      ctx.save(); ctx.translate((rtl ? -1 : 1) * out * SW, 0);
      const pasted = r > 2300;
      const e = chromeEdit(ctx, P, L, rtl, { url: pasted ? JS_LINK : 'https://' + P.jadwalUrl + '/#/import', small: pasted, focus: r > 400 && r < 3400, sel: pasted ? 0 : ease(seg(r, 1300, 1450)), backHot: r > 3300 && r < 3650 });
      keyboard(ctx, ease(seg(r, 500, 800)) * (1 - ease(seg(r, 3100, 3400))));
      statusBar(ctx, 'android', rtl); navBar(ctx);
      const pst = editMenu(ctx, P, e.url[0], 168, ease(seg(r, 1350, 1550)) * (1 - seg(r, 2250, 2350)), seg(r, 2050, 2150));
      tx = e.url[0]; ty = e.url[1]; k = press(t, S[3] + 400) || press(t, S[3] + 1100, 400);
      if (pst && r > 1550) { const mv = inout(seg(r, 1600, 1950)); tx = mix(e.url[0], pst[0], mv); ty = mix(e.url[1], pst[1], mv); k = press(t, S[3] + 2200); }
      if (r > 2400) { const mv = inout(seg(r, 2700, 3300)); tx = mix(pst ? pst[0] : e.url[0], e.back[0], mv); ty = mix(pst ? pst[1] : e.url[1], e.back[1], mv); k = press(t, S[3] + 3500); }
      ctx.restore();
      if (r > 3700) k = 0;
    }
  } else if (step <= 5) {
    // On the courses page: type «جدول» in the address bar and pick the suggestion with ☆
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, SW, SH);
    portalCourses(ctx, page, L, step === 4 ? seg(r, 0, 700) : 1);
    statusBar(ctx, 'android', rtl);
    const typing = step === 4 && r > 900 ? typed(L.brand, seg(r, 1200, 1700)) : step === 5 ? L.brand : null;
    const top = chromeTop(ctx, L, P.portalUrl, { addr: step === 4 && r > 550 && r < 900, typing, blink: Math.floor(t / 400) % 2 });
    navBar(ctx);
    const sug = step === 4 ? ease(seg(r, 1700, 2000)) : 1 - seg(r, 1300, 1450);
    keyboard(ctx, step === 4 ? ease(seg(r, 900, 1200)) : 1 - ease(seg(r, 1200, 1450)));
    const pick = chromeSuggest(ctx, P, L, rtl, sug, step === 5 ? seg(r, 850, 950) * (1 - seg(r, 1250, 1350)) : 0);
    if (step === 4) { tx = top.addr[0]; ty = top.addr[1]; k = press(t, S[4] + 700); }
    else {
      const mv = inout(seg(r, 200, 800)); tx = mix(top.addr[0], pick[0], mv); ty = mix(top.addr[1], pick[1], mv); k = press(t, S[5] + 950);
      // the page goes blank while Jadwal opens
      const blank = seg(r, 1400, 1900); if (blank > 0) { ctx.fillStyle = `rgba(255,255,255,${blank})`; ctx.fillRect(0, 90, SW, SH - 112); }
      if (r > 1300) k = 0;
    }
  } else {
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, SW, SH);
    jadwalImport(ctx, page, L, {});
    ctx.fillStyle = 'rgba(246,248,246,.95)'; ctx.fillRect(0, page.y + 40, SW, page.h);
    statusBar(ctx, 'android', rtl);
    chromeTop(ctx, L, P.jadwalUrl, {});
    doneCheck(ctx, SW / 2, 230, r, L, SW - 60);
    navBar(ctx);
  }
  touch(ctx, tx, ty, k);
  ctx.restore();
  ctx.restore();
  caption(ctx, W, 650, t, S, L, P.captions);
}

export const BM_GUIDES = {
  pc: { draw: drawPc, W: BM_PC.W, H: BM_PC.H, steps: STEPS.pc, still: bmStill('pc') },
  iphone: { draw: drawIphone, W: BM_PHONE.W, H: BM_PHONE.H, steps: STEPS.iphone, still: bmStill('iphone') },
  android: { draw: drawAndroid, W: BM_PHONE.W, H: BM_PHONE.H, steps: STEPS.android, still: bmStill('android') },
};

// Plays a guide slowly, with steps a student can move through. The whole guide loops at 0.55×
// speed; picking a step (or previous/next) plays only that step, then waits a moment and plays it
// again. onStep(i) is called whenever the step on screen changes, so the page can mark it.
export function playStepGuide(canvas, labels, spec, onStep = () => {}) {
  const { draw, W, H, steps } = spec;
  const n = steps.length - 1, LEN = steps[n];
  const ctx = canvas.getContext('2d');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = W * dpr; canvas.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let raf = 0, onScreen = true, paused = false, last = 0, shown = -1;
  let only = null;          // the one step being replayed, or null for the whole guide
  let clock = 0, prevNow = 0; // guide time in ms (already slowed down)
  const stepAt = (t) => { for (let i = 0; i < n; i++) if (t < steps[i + 1]) return i; return n - 1; };
  const paint = () => {
    draw(ctx, clock, labels);
    const s = stepAt(clock % LEN);
    if (s !== shown) { shown = s; onStep(s); }
  };
  const frame = (now) => {
    raf = 0;
    if (!canvas.isConnected) return;
    if (now - last < 32) { raf = requestAnimationFrame(frame); return; }
    const dt = prevNow ? Math.min(100, now - prevNow) : 0;
    prevNow = now; last = now;
    if (!paused) {
      clock += dt * GUIDE_SPEED;
      if (only !== null) {
        // one step: play it, hold its last frame for a second, then play it again
        const a = steps[only], b = steps[only + 1], hold = 1000 * GUIDE_SPEED;
        if (clock >= b - 1 + hold) clock = a;
      } else if (clock >= LEN) clock -= LEN;
    }
    const keep = clock;
    if (only !== null) clock = Math.min(clock, steps[only + 1] - 1);
    paint();
    clock = keep;
    if (!still && onScreen && !paused && !document.hidden) raf = requestAnimationFrame(frame);
  };
  const wake = () => { prevNow = 0; if (!raf) raf = requestAnimationFrame(frame); };
  if (still) {
    // Less motion: show the middle of each step, changed only by the controls.
    clock = spec.still; paint(); document.fonts?.ready.then(paint);
  } else {
    document.fonts?.ready.then(wake);
    new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; if (onScreen) wake(); }).observe(canvas);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
    wake();
  }
  const go = (i) => {
    only = Math.max(0, Math.min(n - 1, i)); clock = steps[only]; paused = false;
    if (still) { clock = Math.round((steps[only] + steps[only + 1]) / 2); paint(); } else wake();
  };
  return {
    toggle() { paused = !paused; wake(); return paused; },
    goto: go,
    next() { go((only ?? stepAt(clock % LEN)) + 1); },
    prev() { go((only ?? stepAt(clock % LEN)) - 1); },
    all() { only = null; paused = false; clock = 0; wake(); },
    get step() { return shown; },
    get single() { return only !== null; },
    count: n,
  };
}
