// Computer guide: a short looping animation of a Windows desktop that shows how to save the
// portal's courses page as one file and bring it into Jadwal. Drawn on a canvas so the same
// animation plays live in the page and can be recorded as a video file (tools/record-guide.mjs).
// Six steps, one short sentence each. The Windows screens use the English Windows wording
// (what most computers show); the sentences follow the visitor's language.

export const GUIDE_W = 960, GUIDE_H = 600;
const STEPS = [0, 2600, 5200, 8600, 10800, 13400, 15600]; // start of each step (ms)
export const GUIDE_LEN = STEPS[STEPS.length - 1];

export const C = {
  ink: '#1B1B1B', ink2: '#5F6368', line: '#E1E4E8', white: '#FFFFFF', winBar: '#EEF1F4', tabStrip: '#DCE3E8',
  accent: '#0067C0', portal: '#1F5C99', rowHead: '#E8EEF3',
  green: '#2E6A4E', deep: '#1F4D38', tint: '#DCEAE1', gold: '#C9962E',
};
export const ease = (x) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
export const inout = (x) => { x = Math.min(1, Math.max(0, x)); return x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
export const back = (x) => { x = Math.min(1, Math.max(0, x)); const c = 1.7; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };
export const seg = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));
export const mix = (a, b, k) => a + (b - a) * k;
export const tap = (t, at) => { const c = seg(t, at, at + 250); return c > 0 && c < 1 ? Math.sin(c * Math.PI) : 0; };

export function rr(ctx, x, y, w, h, r, fill, stroke, lw = 1) {
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
}
// Windows text (Segoe UI), left to right unless told otherwise.
function ui(ctx, s, x, y, { size = 13, weight = 400, color = C.ink, align = 'left', dir = 'ltr' } = {}) {
  ctx.font = `${weight} ${size}px "Segoe UI", "Readex Pro", system-ui, sans-serif`;
  ctx.direction = dir; ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillStyle = color; ctx.fillText(s, x, y);
}
// Page and caption text (Readex Pro), in the visitor's direction.
export function text(ctx, s, x, y, { size = 16, weight = 500, color = C.ink, align = 'right', rtl = true } = {}) {
  ctx.font = `${weight} ${size}px "Readex Pro", "Segoe UI", sans-serif`;
  ctx.direction = rtl ? 'rtl' : 'ltr'; ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillStyle = color; ctx.fillText(s, x, y);
}
// A soft shadow made of a few see-through layers (cheaper than a canvas blur every frame).
export function shadow(ctx, x, y, w, h, r) {
  for (let i = 3; i >= 1; i--) rr(ctx, x - i * 2, y - i * 2 + 6, w + i * 4, h + i * 4, r + i * 2, 'rgba(0,0,0,.035)');
}
// The Windows arrow pointer; press draws a small ring.
function cursor(ctx, x, y, press = 0) {
  ctx.save(); ctx.translate(x, y); const s = 1 - press * .12; ctx.scale(s, s);
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 21); ctx.lineTo(5, 16.5); ctx.lineTo(8.5, 24.5); ctx.lineTo(12, 23); ctx.lineTo(8.6, 15.2); ctx.lineTo(15, 15.2); ctx.closePath();
  ctx.fillStyle = C.white; ctx.fill(); ctx.strokeStyle = '#000'; ctx.lineWidth = 1.3; ctx.lineJoin = 'round'; ctx.stroke();
  ctx.restore();
  if (press > 0) { ctx.beginPath(); ctx.arc(x, y, 8 + press * 16, 0, Math.PI * 2); ctx.strokeStyle = `rgba(0,103,192,${.55 * (1 - press)})`; ctx.lineWidth = 3; ctx.stroke(); }
}
// Minimize, maximize and close glyphs at the top right of a window.
function winControls(ctx, right, y, h) {
  ctx.strokeStyle = C.ink; ctx.lineWidth = 1;
  const cy = y + h / 2;
  ctx.beginPath(); ctx.moveTo(right - 118, cy); ctx.lineTo(right - 108, cy); ctx.stroke();
  ctx.strokeRect(right - 77, cy - 5, 10, 10);
  ctx.beginPath(); ctx.moveTo(right - 30, cy - 5); ctx.lineTo(right - 20, cy + 5); ctx.moveTo(right - 20, cy - 5); ctx.lineTo(right - 30, cy + 5); ctx.stroke();
}
function folderIcon(ctx, x, y, s = 1) {
  rr(ctx, x, y, 8 * s, 5 * s, [2 * s, 2 * s, 0, 0], '#E8B634');
  rr(ctx, x, y + 2 * s, 18 * s, 13 * s, 2 * s, '#E8B634');
  rr(ctx, x, y + 5 * s, 18 * s, 10 * s, 2 * s, '#F6CD52');
}
// A web-page document icon (what an .mhtml file looks like in File Explorer).
function pageFileIcon(ctx, x, y, s = 1) {
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 11 * s, y); ctx.lineTo(x + 16 * s, y + 5 * s); ctx.lineTo(x + 16 * s, y + 20 * s); ctx.lineTo(x, y + 20 * s); ctx.closePath();
  ctx.fillStyle = C.white; ctx.fill(); ctx.strokeStyle = '#8A9199'; ctx.lineWidth = 1; ctx.stroke();
  ctx.beginPath(); ctx.arc(x + 8 * s, y + 12 * s, 4.5 * s, 0, Math.PI * 2); ctx.fillStyle = '#1C8FD8'; ctx.fill();
  ctx.beginPath(); ctx.arc(x + 8 * s, y + 12 * s, 2 * s, 0, Math.PI * 2); ctx.fillStyle = '#5FD068'; ctx.fill();
}

// ---------- the desktop: wallpaper and taskbar ----------
let wallpaper = null;
function desktop(ctx) {
  if (!wallpaper) {
    // Drawn once and reused: a soft bloom in Jadwal's greens, like a Windows 11 wallpaper.
    wallpaper = document.createElement('canvas'); wallpaper.width = GUIDE_W; wallpaper.height = GUIDE_H;
    const w = wallpaper.getContext('2d');
    const g = w.createLinearGradient(0, 0, GUIDE_W, GUIDE_H); g.addColorStop(0, '#DCE9E1'); g.addColorStop(1, '#C6D9CE'); w.fillStyle = g; w.fillRect(0, 0, GUIDE_W, GUIDE_H);
    for (const [cx, cy, r, c] of [[620, 330, 260, 'rgba(46,106,78,.30)'], [470, 380, 200, 'rgba(201,150,46,.20)'], [700, 260, 160, 'rgba(61,126,166,.22)']]) {
      const rg = w.createRadialGradient(cx, cy, 0, cx, cy, r); rg.addColorStop(0, c); rg.addColorStop(1, 'rgba(255,255,255,0)'); w.fillStyle = rg; w.fillRect(0, 0, GUIDE_W, GUIDE_H);
    }
  }
  ctx.drawImage(wallpaper, 0, 0, GUIDE_W, GUIDE_H);
  // taskbar
  ctx.fillStyle = 'rgba(243,246,244,.94)'; ctx.fillRect(0, GUIDE_H - 48, GUIDE_W, 48);
  ctx.fillStyle = 'rgba(0,0,0,.08)'; ctx.fillRect(0, GUIDE_H - 48, GUIDE_W, 1);
  const cx = GUIDE_W / 2, y = GUIDE_H - 24;
  for (let i = 0; i < 4; i++) rr(ctx, cx - 104 + (i % 2) * 10, y - 9 + Math.floor(i / 2) * 10, 8.5, 8.5, 1.5, C.accent); // Start
  rr(ctx, cx - 70, y - 9, 18, 18, 9, null, C.ink2, 1.6); // search
  folderIcon(ctx, cx - 36, y - 8);                       // File Explorer
  ctx.beginPath(); ctx.arc(cx + 9, y, 10, 0, Math.PI * 2); ctx.fillStyle = '#1C8FD8'; ctx.fill(); // browser
  ctx.beginPath(); ctx.arc(cx + 11, y + 2, 5, 0, Math.PI * 2); ctx.fillStyle = '#5FD068'; ctx.fill();
  rr(ctx, cx + 34, y - 10, 20, 20, 5, C.deep); // Jadwal
  for (let i = 0; i < 3; i++) rr(ctx, cx + 38 + i * 4.5, y - 3 + (i % 2) * 3, 3.5, 6, 1, '#fff');
  ui(ctx, '10:24', GUIDE_W - 22, y - 7, { size: 11, align: 'right' });
  ui(ctx, '22/11/2026', GUIDE_W - 22, y + 8, { size: 11, align: 'right' });
}

// ---------- the browser window ----------
function browser(ctx, x, y, w, h, tabTitle, url, fav) {
  shadow(ctx, x, y, w, h, 8);
  rr(ctx, x, y, w, h, 8, C.white, 'rgba(0,0,0,.12)');
  rr(ctx, x, y, w, 36, [8, 8, 0, 0], C.tabStrip);
  const tw = Math.min(230, w * .45);
  rr(ctx, x + 8, y + 6, tw, 30, [8, 8, 0, 0], C.white);
  rr(ctx, x + 18, y + 14, 14, 14, 3, fav === 'jadwal' ? C.deep : C.portal);
  ctx.save(); ctx.beginPath(); ctx.rect(x + 36, y + 6, tw - 50, 30); ctx.clip();
  ui(ctx, tabTitle, x + 40, y + 21, { size: 12 });
  ctx.restore();
  ui(ctx, '×', x + tw - 6, y + 21, { size: 14, color: C.ink2, align: 'right' });
  ui(ctx, '+', x + tw + 24, y + 21, { size: 18, color: C.ink2, align: 'center' });
  winControls(ctx, x + w, y, 36);
  // toolbar and address bar
  ctx.fillStyle = C.white; ctx.fillRect(x, y + 36, w, 38);
  ctx.strokeStyle = C.ink2; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(x + 26, y + 55); ctx.lineTo(x + 14, y + 55); ctx.moveTo(x + 19, y + 50); ctx.lineTo(x + 14, y + 55); ctx.lineTo(x + 19, y + 60); ctx.stroke();
  ctx.beginPath(); ctx.arc(x + 58, y + 55, 6, -2.4, 2.2); ctx.stroke();
  rr(ctx, x + 80, y + 42, w - 130, 26, 13, '#F1F3F4');
  rr(ctx, x + 92, y + 52, 8, 7, 1.5, C.ink2); ctx.beginPath(); ctx.arc(x + 96, y + 52, 3, Math.PI, 0); ctx.stroke(); // lock
  ui(ctx, url, x + 110, y + 55, { size: 12.5 });
  for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(x + w - 30 + i * 6, y + 55, 1.6, 0, Math.PI * 2); ctx.fillStyle = C.ink2; ctx.fill(); }
  ctx.fillStyle = C.line; ctx.fillRect(x, y + 74, w, 1);
  return { cx: x, cy: y + 75, cw: w, ch: h - 75 };
}
// The portal page inside the browser (an Arabic page): blue header, title, a table of sections.
function portalPage(ctx, b, t, L, appearAt) {
  const R = (v) => b.cx + b.cw - v;
  ctx.fillStyle = C.portal; ctx.fillRect(b.cx, b.cy, b.cw, 40);
  text(ctx, L.portalTitle, R(24), b.cy + 20, { size: 15, weight: 600, color: C.white });
  text(ctx, L.pageTitle, R(24), b.cy + 66, { size: 17, weight: 700 });
  const rows = Math.max(3, Math.floor((b.ch - 100) / 34));
  const cw = (b.cw - 60) / 5;
  for (let i = 0; i < rows; i++) {
    const a = appearAt == null ? 1 : ease(seg(t, appearAt + i * 90, appearAt + 350 + i * 90));
    if (a <= 0) continue;
    ctx.globalAlpha = a;
    const y = b.cy + 88 + i * 34;
    rr(ctx, b.cx + 24, y, b.cw - 48, 28, 4, i === 0 ? C.rowHead : C.white, C.line);
    for (let c = 0; c < 5; c++) rr(ctx, b.cx + b.cw - 36 - (c + 1) * cw + 10, y + 10, cw - 26 - (c * 7) % 20, 8, 3, i === 0 ? '#B6C6D4' : '#DEE4EA');
    ctx.globalAlpha = 1;
  }
}
// Jadwal's import page inside the browser; returns the drop box.
function jadwalPage(ctx, b, L, hover) {
  const rtl = L.rtl !== false, al = rtl ? 'right' : 'left', X = (v) => (rtl ? b.cx + b.cw - v : b.cx + v);
  ctx.fillStyle = C.deep; ctx.fillRect(b.cx, b.cy, b.cw, 44);
  text(ctx, L.brand, X(22), b.cy + 22, { size: 18, weight: 700, color: C.white, align: al, rtl });
  text(ctx, L.importTitle, X(22), b.cy + 72, { size: 17, weight: 700, align: al, rtl });
  const z = { x: b.cx + 22, y: b.cy + 96, w: b.cw - 44, h: Math.min(150, b.ch - 120) };
  ctx.setLineDash([7, 5]); rr(ctx, z.x, z.y, z.w, z.h, 14, hover ? C.tint : '#F7F9F7', C.green, hover ? 2.2 : 1.6); ctx.setLineDash([]);
  return z;
}

// ---------- File Explorer, open on Downloads ----------
function explorer(ctx, x, y, w, h, t, L, newAt, selected) {
  shadow(ctx, x, y, w, h, 8);
  rr(ctx, x, y, w, h, 8, C.white, 'rgba(0,0,0,.12)');
  rr(ctx, x, y, w, 36, [8, 8, 0, 0], C.winBar);
  folderIcon(ctx, x + 12, y + 12, .8);
  ui(ctx, 'Downloads', x + 34, y + 18, { size: 12 });
  winControls(ctx, x + w, y, 36);
  ctx.fillStyle = C.white; ctx.fillRect(x, y + 36, w, 34);
  ui(ctx, '←   →   ↑', x + 14, y + 53, { size: 12, color: C.ink2 });
  rr(ctx, x + 86, y + 42, w - 100, 22, 4, '#F3F3F3');
  ui(ctx, 'This PC  ›  Downloads', x + 96, y + 53, { size: 12 });
  ctx.fillStyle = C.line; ctx.fillRect(x, y + 70, w, 1);
  const side = Math.min(130, w * .3);
  ctx.fillStyle = '#FAFAFA'; ctx.fillRect(x, y + 71, side, h - 79);
  ['Desktop', 'Downloads', 'Documents', 'Pictures'].forEach((n, i) => {
    if (i === 1) rr(ctx, x + 6, y + 80 + i * 26, side - 12, 22, 4, '#E5EEF7');
    ui(ctx, n, x + 18, y + 91 + i * 26, { size: 12 });
  });
  const lx = x + side + 12;
  ui(ctx, 'Name', lx + 26, y + 86, { size: 11.5, color: C.ink2 });
  if (w > 420) ui(ctx, 'Type', x + w - 160, y + 86, { size: 11.5, color: C.ink2 });
  ctx.fillStyle = C.line; ctx.fillRect(lx, y + 98, x + w - lx - 12, 1);
  // the new file slides in at the top, the older files move down
  const a = newAt == null ? 1 : back(seg(t, newAt, newAt + 500));
  const rowY = y + 104;
  const file = { x: lx, y: rowY - (1 - Math.min(1, a)) * 14, w: x + w - lx - 12, h: 28 };
  ctx.globalAlpha = Math.min(1, a);
  if (selected) rr(ctx, file.x, file.y, file.w, file.h, 4, '#CCE4F7');
  pageFileIcon(ctx, file.x + 6, file.y + 4, .95);
  ui(ctx, L.fileValue + '.mhtml', file.x + 28, file.y + 14, { size: 12.5, weight: selected ? 600 : 400 });
  if (w > 420) ui(ctx, 'MHTML Document', x + w - 160, file.y + 14, { size: 12, color: C.ink2 });
  ctx.globalAlpha = 1;
  ['syllabus.pdf', 'photo.jpg'].forEach((n, i) => {
    const yy = rowY + 30 * Math.min(1, a) + i * 30;
    rr(ctx, lx + 8, yy + 6, 12, 15, 2, '#E9ECEF');
    ui(ctx, n, lx + 28, yy + 14, { size: 12.5, color: C.ink2 });
  });
  return file;
}

// ---------- Save As dialog ----------
function saveDialog(ctx, x, y, w, h, t, L, s0) {
  shadow(ctx, x, y, w, h, 8);
  rr(ctx, x, y, w, h, 8, C.white, 'rgba(0,0,0,.18)');
  rr(ctx, x, y, w, 34, [8, 8, 0, 0], C.winBar);
  ui(ctx, 'Save As', x + 14, y + 17, { size: 12.5 });
  ui(ctx, '×', x + w - 18, y + 17, { size: 15, align: 'center' });
  ui(ctx, '←   →   ↑', x + 14, y + 52, { size: 12, color: C.ink2 });
  rr(ctx, x + 86, y + 41, w - 100, 22, 4, '#F3F3F3');
  ui(ctx, 'This PC  ›  Downloads', x + 96, y + 52, { size: 12 });
  ctx.fillStyle = '#FAFAFA'; ctx.fillRect(x, y + 70, 120, h - 170);
  ['Desktop', 'Downloads', 'Documents', 'Pictures'].forEach((n, i) => {
    if (i === 1) rr(ctx, x + 6, y + 78 + i * 24, 108, 20, 4, '#E5EEF7');
    ui(ctx, n, x + 16, y + 88 + i * 24, { size: 12 });
  });
  ['syllabus.pdf', 'photo.jpg'].forEach((n, i) => { rr(ctx, x + 138, y + 82 + i * 26, 11, 14, 2, '#E9ECEF'); ui(ctx, n, x + 156, y + 89 + i * 26, { size: 12, color: C.ink2 }); });
  ctx.fillStyle = C.line; ctx.fillRect(x, y + h - 100, w, 1);
  const fx = x + 120, fw = w - 140;
  ui(ctx, 'File name:', x + 16, y + h - 80, { size: 12 });
  rr(ctx, fx, y + h - 92, fw, 24, 4, C.white, '#B9BEC4');
  ui(ctx, L.fileValue, fx + 8, y + h - 80, { size: 12.5 });
  ui(ctx, 'Save as type:', x + 16, y + h - 50, { size: 12 });
  const picked = t >= s0 + 2050, glow = ease(seg(t, s0 + 2050, s0 + 2400));
  rr(ctx, fx, y + h - 62, fw, 24, 4, picked ? `rgba(204,228,247,${glow})` : C.white, picked ? C.accent : '#B9BEC4', picked ? 1.6 : 1);
  ui(ctx, picked ? 'Webpage, Single File (*.mhtml)' : 'Webpage, Complete (*.htm;*.html)', fx + 8, y + h - 50, { size: 12.5, weight: picked ? 600 : 400 });
  ctx.strokeStyle = C.ink2; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.moveTo(fx + fw - 18, y + h - 53); ctx.lineTo(fx + fw - 13, y + h - 47); ctx.lineTo(fx + fw - 8, y + h - 53); ctx.stroke();
  const sx = x + w - 196, sy = y + h - 30;
  rr(ctx, sx, sy - 13, 86, 26, 4, tap(t, s0 + 3000) > 0 ? '#00539C' : C.accent);
  ui(ctx, 'Save', sx + 43, sy, { size: 12.5, weight: 600, color: C.white, align: 'center' });
  rr(ctx, sx + 96, sy - 13, 86, 26, 4, C.white, '#B9BEC4');
  ui(ctx, 'Cancel', sx + 139, sy, { size: 12.5, align: 'center' });
  // the open list of file types
  const open = seg(t, s0 + 900, s0 + 1100) * (1 - seg(t, s0 + 1950, s0 + 2050));
  if (open > 0) {
    const ly = y + h - 38, opts = ['Webpage, Complete (*.htm;*.html)', 'Webpage, Single File (*.mhtml)', 'Webpage, HTML Only (*.htm;*.html)', 'Text Files (*.txt)'];
    ctx.globalAlpha = open;
    shadow(ctx, fx, ly, fw, opts.length * 24 + 6, 6);
    rr(ctx, fx, ly, fw, opts.length * 24 + 6, 6, C.white, '#B9BEC4');
    const hl = seg(t, s0 + 1500, s0 + 1600);
    opts.forEach((o, i) => {
      if (i === 1 && hl > 0) rr(ctx, fx + 4, ly + 4 + i * 24, fw - 8, 22, 4, `rgba(0,103,192,${.9 * hl})`);
      ui(ctx, o, fx + 12, ly + 15 + i * 24, { size: 12.5, color: i === 1 && hl > .5 ? C.white : C.ink, weight: i === 1 && hl > .5 ? 600 : 400 });
    });
    ctx.globalAlpha = 1;
  }
  return { typeX: fx + fw - 60, typeY: y + h - 50, optX: fx + 160, optY: y + h - 38 + 4 + 24 + 11, saveX: sx + 43, saveY: sy };
}

// Draw the whole animation at time t (ms). L: short texts in the visitor's language.
export function drawGuide(ctx, t, L) {
  const rtl = L.rtl !== false, S = STEPS;
  t = ((t % GUIDE_LEN) + GUIDE_LEN) % GUIDE_LEN;
  const step = S.findIndex((s, i) => t >= s && t < S[i + 1]);
  desktop(ctx);
  const BX = 56, BY = 18, BW = 848, BH = 440;

  if (step <= 2) {
    // Steps 1–3: the portal page in the browser
    const open = back(seg(t, 0, 500));
    ctx.save();
    if (step === 0 && open < 1) { ctx.globalAlpha = Math.min(1, open * 1.4); ctx.translate(BX + BW / 2, BY + BH / 2); ctx.scale(.94 + .06 * open, .94 + .06 * open); ctx.translate(-(BX + BW / 2), -(BY + BH / 2)); }
    const b = browser(ctx, BX, BY, BW, BH, L.pageTitle, L.portalUrl, 'portal');
    portalPage(ctx, b, t, L, step === 0 ? 450 : null);
    ctx.restore();
    if (step === 0) {
      const k = inout(seg(t, 1200, 2300));
      cursor(ctx, mix(720, 520, k), mix(520, 300, k));
    }
    if (step === 1) {
      // Right-click, the menu opens, "Save as" is chosen. Ctrl + S is shown as the other way.
      const mx = 520, my = 300, items = ['Back', 'Refresh', 'Save as', 'Print', 'Cast', 'Inspect'];
      const menu = ease(seg(t, S[1] + 350, S[1] + 650));
      if (menu > 0) {
        ctx.globalAlpha = menu;
        shadow(ctx, mx, my, 190, items.length * 28 + 10, 8);
        rr(ctx, mx, my, 190, items.length * 28 + 10, 8, C.white, 'rgba(0,0,0,.14)');
        const hl = seg(t, S[1] + 1250, S[1] + 1350);
        items.forEach((s, i) => {
          if (i === 2 && hl > 0) rr(ctx, mx + 5, my + 5 + i * 28, 180, 26, 4, `rgba(0,103,192,${.12 + .1 * hl})`);
          ui(ctx, s, mx + 36, my + 18 + i * 28, { size: 13, weight: i === 2 && hl > .5 ? 600 : 400 });
          ui(ctx, ['Alt+←', '', 'Ctrl+S', 'Ctrl+P', '', ''][i], mx + 176, my + 18 + i * 28, { size: 11.5, color: C.ink2, align: 'right' });
        });
        ctx.globalAlpha = 1;
      }
      const k = inout(seg(t, S[1] + 700, S[1] + 1250));
      cursor(ctx, mix(mx, mx + 70, k), mix(my, my + 5 + 2 * 28 + 14, k), tap(t, S[1] + 200) || tap(t, S[1] + 1700));
      const chip = back(seg(t, S[1] + 900, S[1] + 1300));
      if (chip > 0) {
        ctx.save(); ctx.translate(rtl ? BX + 170 : BX + BW - 170, BY + 190); ctx.scale(chip, chip);
        rr(ctx, -96, -22, 192, 44, 22, C.deep);
        const k0 = rtl ? -70 : -34; // keys sit after the word "or" in the reading direction
        text(ctx, L.or, rtl ? 80 : -80, 0, { size: 14, weight: 600, color: C.white, align: rtl ? 'right' : 'left', rtl });
        rr(ctx, k0, -13, 42, 26, 6, C.white); ui(ctx, 'Ctrl', k0 + 21, 0, { size: 12.5, weight: 700, align: 'center' });
        ui(ctx, '+', k0 + 54, 0, { size: 14, weight: 700, color: C.white, align: 'center' });
        rr(ctx, k0 + 66, -13, 26, 26, 6, C.white); ui(ctx, 'S', k0 + 79, 0, { size: 12.5, weight: 700, align: 'center' });
        ctx.restore();
      }
    }
    if (step === 2) {
      // Save As: open the list of types, choose "Webpage, Single File", then Save
      const a = back(seg(t, S[2], S[2] + 450));
      const DW = 560, DH = 330, DX = BX + (BW - DW) / 2, DY = BY + 60 + (1 - a) * 20;
      ctx.globalAlpha = Math.min(1, a);
      const d = saveDialog(ctx, DX, DY, DW, DH, t, L, S[2]);
      ctx.globalAlpha = 1;
      const p1 = inout(seg(t, S[2] + 300, S[2] + 850)), p2 = inout(seg(t, S[2] + 1150, S[2] + 1550)), p3 = inout(seg(t, S[2] + 2300, S[2] + 2900));
      const cx = mix(mix(mix(DX + DW / 2, d.typeX, p1), d.optX, p2), d.saveX, p3);
      const cy = mix(mix(mix(DY + 60, d.typeY, p1), d.optY, p2), d.saveY, p3);
      cursor(ctx, cx, cy, tap(t, S[2] + 900) || tap(t, S[2] + 1900) || tap(t, S[2] + 3000));
    }
  }

  if (step === 3) {
    // Step 4: File Explorer opens on Downloads; the saved file is there.
    const open = back(seg(t, S[3], S[3] + 450));
    const ex = 150, ey = 50, ew = 660, eh = 340;
    ctx.save(); ctx.globalAlpha = Math.min(1, open);
    ctx.translate(ex + ew / 2, ey + eh / 2); ctx.scale(.94 + .06 * open, .94 + .06 * open); ctx.translate(-(ex + ew / 2), -(ey + eh / 2));
    const file = explorer(ctx, ex, ey, ew, eh, t, L, S[3] + 500, t > S[3] + 1400);
    ctx.restore();
    const k = inout(seg(t, S[3] + 700, S[3] + 1350));
    cursor(ctx, mix(760, file.x + 150, k), mix(420, file.y + 18, k), tap(t, S[3] + 1350));
  }

  if (step === 4) {
    // Step 5: Explorer snaps to the left, Jadwal opens on the right, the file is dragged in.
    const snap = inout(seg(t, S[4], S[4] + 700));
    const ex = mix(150, 20, snap), ey = mix(50, 40, snap), ew = mix(660, 380, snap), eh = mix(340, 380, snap);
    const jb = back(seg(t, S[4] + 300, S[4] + 900));
    const drag = inout(seg(t, S[4] + 1100, S[4] + 2100));
    ctx.globalAlpha = Math.min(1, jb);
    const b = browser(ctx, mix(720, 412, jb), 40, 528, 380, 'Jadwal', L.jadwalUrl, 'jadwal');
    const z = jadwalPage(ctx, b, L, drag > .75);
    text(ctx, L.dropText, z.x + z.w / 2, z.y + z.h / 2, { size: 14, weight: 600, color: C.deep, align: 'center', rtl });
    ctx.globalAlpha = 1;
    const file = explorer(ctx, ex, ey, ew, eh, t, L, null, true);
    if (drag > 0) {
      const gx = mix(file.x + 40, z.x + z.w / 2 - 85, drag), gy = mix(file.y + 2, z.y + z.h / 2 - 13, drag);
      ctx.globalAlpha = .94;
      rr(ctx, gx, gy, 170, 26, 4, 'rgba(204,228,247,.96)', C.accent);
      pageFileIcon(ctx, gx + 6, gy + 3, .9);
      ui(ctx, L.fileValue + '.mhtml', gx + 26, gy + 13, { size: 12 });
      ctx.globalAlpha = 1;
      cursor(ctx, gx + 90, gy + 16);
    } else {
      const k = inout(seg(t, S[4] + 600, S[4] + 1050));
      cursor(ctx, mix(file.x + 150, file.x + 130, k), file.y + 18, tap(t, S[4] + 1000) * .6);
    }
  }

  if (step === 5) {
    // Step 6: Jadwal reads the file: a check, then the courses come in.
    const b = browser(ctx, BX, BY, BW, BH, 'Jadwal', L.jadwalUrl, 'jadwal');
    const z = jadwalPage(ctx, b, L, false);
    const ok = back(seg(t, S[5], S[5] + 500));
    ctx.save(); ctx.translate(z.x + z.w / 2, z.y + z.h / 2); ctx.scale(ok, ok);
    ctx.beginPath(); ctx.arc(0, -22, 22, 0, Math.PI * 2); ctx.fillStyle = C.green; ctx.fill();
    ctx.strokeStyle = C.white; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const d = ease(seg(t, S[5] + 300, S[5] + 700));
    ctx.beginPath(); ctx.moveTo(-9, -22); ctx.lineTo(-9 + 6 * Math.min(1, d * 2), -22 + 6 * Math.min(1, d * 2));
    if (d > .5) ctx.lineTo(-3 + 13 * (d - .5) * 2, -16 - 14 * (d - .5) * 2); ctx.stroke();
    text(ctx, L.doneText, 0, 20, { size: 17, weight: 700, color: C.deep, align: 'center', rtl });
    ctx.restore();
    const tints = ['#CFE5D7', '#EFE3C4', '#D8E2EC', '#F2DCC2', '#D2E7EE'];
    const cw = (z.w - 4 * 10) / 5;
    for (let i = 0; i < 5; i++) {
      const a = ease(seg(t, S[5] + 600 + i * 120, S[5] + 1000 + i * 120));
      ctx.globalAlpha = a;
      rr(ctx, z.x + i * (cw + 10), z.y + z.h + 18 + (1 - a) * 12, cw, 34, 8, tints[i]);
      ctx.globalAlpha = 1;
    }
  }

  // Caption: step number and one short sentence, sliding in for each step.
  const cw0 = 660, cx0 = (GUIDE_W - cw0) / 2, cy0 = GUIDE_H - 48 - 74, inT = ease(seg(t, S[step], S[step] + 400));
  rr(ctx, cx0, cy0, cw0, 54, 27, 'rgba(31,77,56,.97)');
  ctx.save(); ctx.beginPath(); ctx.roundRect(cx0, cy0, cw0, 54, 27); ctx.clip();
  ctx.globalAlpha = inT; ctx.translate(0, (1 - inT) * 16);
  const nx = rtl ? cx0 + cw0 - 30 : cx0 + 30;
  ctx.beginPath(); ctx.arc(nx, cy0 + 27, 17, 0, Math.PI * 2); ctx.fillStyle = C.gold; ctx.fill();
  text(ctx, String(step + 1), nx, cy0 + 28, { size: 17, weight: 700, color: C.deep, align: 'center', rtl: false });
  text(ctx, L.captions[step], rtl ? nx - 28 : nx + 28, cy0 + 27, { size: 21, weight: 600, color: C.white, align: rtl ? 'right' : 'left', rtl });
  ctx.restore();
  // Progress: one short bar per step; the current one fills.
  const n = S.length - 1, bw = 34, gap = 6, total = n * bw + (n - 1) * gap;
  for (let i = 0; i < n; i++) {
    const bx = rtl ? GUIDE_W / 2 + total / 2 - (i + 1) * bw - i * gap : GUIDE_W / 2 - total / 2 + i * (bw + gap);
    rr(ctx, bx, cy0 + 62, bw, 4, 2, 'rgba(31,77,56,.25)');
    const f = i < step ? 1 : i === step ? seg(t, S[i], S[i + 1]) : 0;
    if (f > 0) rr(ctx, rtl ? bx + bw * (1 - f) : bx, cy0 + 62, bw * f, 4, 2, C.deep);
  }
}

// Plays an animation in a canvas; it loops forever, pauses off screen and stops for reduced motion.
// spec: which animation (the computer one by default; guide-iphone.js passes its own).
export function playGuide(canvas, labels, spec = { draw: drawGuide, W: GUIDE_W, H: GUIDE_H, LEN: GUIDE_LEN, still: STEPS[2] + 2600 }) {
  const { draw, W, H, LEN } = spec;
  const ctx = canvas.getContext('2d');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = W * dpr; canvas.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let raf = 0, onScreen = true, start = performance.now(), paused = false, pausedAt = 0, last = 0;
  // 30 frames a second is enough for this animation (the video is 30 too) and halves the work.
  const frame = (now) => {
    raf = 0;
    if (!canvas.isConnected) return;
    if (!paused && now - last < 32) { raf = requestAnimationFrame(frame); return; }
    last = now;
    draw(ctx, paused ? pausedAt : now - start, labels);
    // After three rounds it rests on the last step; the pointer over it starts it again.
    if (!paused && now - start > LEN * 3) { resting = true; draw(ctx, LEN - 1, labels); return; }
    if (!still && onScreen && !paused && !document.hidden) raf = requestAnimationFrame(frame);
  };
  let resting = false;
  canvas.addEventListener('pointerenter', () => { if (resting && !paused) { resting = false; start = performance.now(); if (!raf) raf = requestAnimationFrame(frame); } });
  if (still) { const show = () => draw(ctx, spec.still, labels); show(); document.fonts?.ready.then(show); return { toggle() {} }; }
  document.fonts?.ready.then(() => { if (!raf) raf = requestAnimationFrame(frame); });
  new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; if (onScreen && !raf) raf = requestAnimationFrame(frame); }).observe(canvas);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !raf) raf = requestAnimationFrame(frame); });
  raf = requestAnimationFrame(frame);
  return {
    toggle() {
      paused = !paused;
      if (paused) pausedAt = performance.now() - start; else start = performance.now() - pausedAt;
      if (!raf) raf = requestAnimationFrame(frame);
      return paused;
    },
  };
}
