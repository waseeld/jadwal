// Save a schedule as an image (PNG) or as calendar events (.ics).
// Only 0-9 in the picture, the PDF and the calendar file (portal text can carry Arabic-Indic digits).
const latin = (s) => String(s).replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) % 16));

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

// The image is drawn the way the results page draws the week: the same card, day heads, hour
// marks, off days, lunch and busy times, and course colors. Every class block also carries its
// section, teacher and room, and a list under the week gives every detail of every section.
// It is drawn on a canvas (not a copy of the page), so it looks the same on every phone. The
// PDF runs the same drawing through SvgContext below, so both always match.

const INK = '#17261F', INK2 = '#4F5F57', LINE = '#D6DDD8', LINE_SOFT = '#E8ECE9', GREEN = '#2E6A4E', GREEN_DEEP = '#1F4D38';
const TINT = '#DCEAE1', MARBLE = '#F3F5F2', CANVAS = '#ECE6D6', CANVAS_INK = '#5E4A1C';
const FACE = '"Readex Pro", "Segoe UI", "Noto Sans Arabic", Tahoma, system-ui, sans-serif';
const WORDS = {
  ar: { section: 'شعبة', room: 'قاعة', details: 'تفاصيل الشعب', sameTimes: 'شعب أخرى بنفس الأوقات', noRoom: 'القاعة غير محددة' },
  en: { section: 'Section', room: 'Room', details: 'Section details', sameTimes: 'Other sections at the same times', noRoom: 'Room not set' },
};

// Classes of one section that follow each other (8:00–8:50 then 9:00–9:50) become one block.
function joinMeetings(list) {
  const out = [];
  for (const m of [...list].sort((a, b) => a.day - b.day || a.start - b.start)) {
    const last = out.at(-1);
    if (last && last.day === m.day && last.sec === m.sec && (last.room || '') === (m.room || '') && m.start - last.end <= 15 && m.start >= last.end) last.end = m.end;
    else out.push({ ...m });
  }
  return out;
}

async function render(res, o, kind) {
  const { lang, t, fmtRange: fmtRange0, tints, busy = [], lunches = [], stats = [], name = (c) => c.name, imported = [], term = '', drawLogo } = o;
  const w = WORDS[lang] || WORDS.ar;
  // Canvas text ignores the isolate marks the page uses, so each number is held left to right
  // with marks of its own: "12:00–1:50" never turns into "1:50–12:00" inside Arabic text.
  const iso = (x) => `\u2068${x}\u2069`; // an Arabic course code or room keeps its own order in English lines
  const fmtRange = (a, b) => fmtRange0(a, b).replace(/[\u2066-\u2069]/g, '').replace(/(\d[\d:]*)/g, '\u200E$1\u200E');
  const rtl = lang === 'ar';
  try { await Promise.all(['جدول 1', 'Ab 12'].flatMap((x) => [400, 600].map((wt) => document.fonts.load(`${wt} 16px "Readex Pro"`, x)))); } catch { /* system font */ }

  // Which section each class time belongs to, from the imported course list.
  const courses = res.courses.map((c, i) => {
    const best = c.choices[0].sections;
    const src = imported.find((x) => x.code === c.code);
    const full = best.map((s) => {
      const f = src?.sections.find((x) => x.number === s.number && x.type === s.type);
      return { ...s, meetings: f?.meetings || [] };
    });
    const meetings = c.meetings.map((m) => {
      const k = full.findIndex((s) => s.meetings.some((x) => x.day === m.day && x.start === m.start && x.end === m.end));
      const sec = full[k >= 0 ? k : 0];
      const fm = sec?.meetings.find((x) => x.day === m.day && x.start === m.start && x.end === m.end);
      return { day: m.day, start: m.start, end: m.end, room: (m.room || fm?.room || '').trim(), sec: k >= 0 ? k : 0 };
    });
    const hours = c.hours ?? src?.hours ?? null;
    return { c, i, tint: tints[i % tints.length], sections: full, blocks: joinMeetings(meetings), hours };
  });

  const wide = o.wide ?? (typeof innerWidth === 'number' ? innerWidth >= 900 : true);
  const W = wide ? 1280 : 760, P = wide ? 32 : 22, S = 2;
  const all = res.courses.flatMap((c) => c.meetings).concat(busy);
  const startH = Math.min(8, ...all.map((m) => Math.floor(m.start / 60)));
  const endH = Math.max(15, ...all.map((m) => Math.ceil(m.end / 60)));
  const ppm = wide ? 2.1 : 2.4;
  const used = new Set(res.courses.flatMap((c) => c.meetings.map((m) => m.day)));
  const off = [1, 2, 3, 4, 5].filter((d) => !used.has(d));

  // ---------- drawing helpers (x is measured from the reading start: right in Arabic) ----------
  let g;
  const X = (x, width = 0) => (rtl ? W - x - width : x);
  const font = (px, wt = 400) => `${wt} ${px}px ${FACE}`;
  const rr = (x, y, ww, hh, r, fill, stroke, dash) => {
    g.beginPath(); g.roundRect(X(x, ww), y, ww, hh, r);
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.save(); g.strokeStyle = stroke; g.lineWidth = 1.2; if (dash) g.setLineDash(dash); g.stroke(); g.restore(); }
  };
  const text = (s, x, y, { px = 13, wt = 400, color = INK, align = 'start', maxW } = {}) => {
    g.font = font(px, wt); g.fillStyle = color; g.textBaseline = 'alphabetic';
    g.textAlign = align; // start / end follow the canvas direction
    g.fillText(latin(s), X(x), y, maxW);
  };
  const mg = document.createElement('canvas').getContext('2d');
  const measure = (s, px, wt) => { mg.font = font(px, wt); return mg.measureText(s).width; };
  // Breaks text into lines that fit; the last allowed line ends with … if text is left over.
  const wrap = (s, maxW, px, wt, maxLines = 99) => {
    const words = String(s).split(/\s+/).filter(Boolean), lines = [];
    let cur = '';
    for (const wd of words) {
      const next = cur ? cur + ' ' + wd : wd;
      if (measure(next, px, wt) <= maxW || !cur) cur = next;
      else { lines.push(cur); cur = wd; }
    }
    if (cur) lines.push(cur);
    if (lines.length > maxLines) {
      const keep = lines.slice(0, maxLines);
      let last = keep[maxLines - 1] + '…';
      while (last.length > 2 && measure(last, px, wt) > maxW) last = last.slice(0, -2) + '…';
      keep[maxLines - 1] = last; return keep;
    }
    return lines.map((l) => { let x = l; while (x.length > 2 && measure(x, px, wt) > maxW) x = x.slice(0, -2) + '…'; return x; });
  };
  const hatch = (x, y, ww, hh, color, step = 10) => {
    g.save(); g.beginPath(); g.rect(X(x, ww), y, ww, hh); g.clip();
    g.strokeStyle = color; g.lineWidth = step / 2;
    for (let k = -hh; k < ww + hh; k += step) { g.beginPath(); g.moveTo(X(x, ww) + k, y + hh); g.lineTo(X(x, ww) + k + hh, y); g.stroke(); }
    g.restore();
  };

  // ---------- layout ----------
  const headH = 64;
  const statCols = wide ? 4 : 2, statRowH = 62, statsH = stats.length ? 20 + Math.ceil(stats.length / statCols) * statRowH + 10 : 0;
  const cardX = P, cardW = W - 2 * P, pad = wide ? 18 : 12;
  const hoursW = 30, gap = wide ? 8 : 5, dhH = 44;
  const colW = (cardW - 2 * pad - hoursW - 5 * gap) / 5;
  const gridH = (endH - startH) * 60 * ppm;
  const weekTop = P + headH + (statsH ? statsH + 14 : 0);
  const weekH = pad + dhH + 4 + gridH + pad;
  const detailsTop = weekTop + weekH + 18;
  const detCols = wide ? 2 : 1, detGap = 14;
  const detW = (cardW - 2 * pad - (detCols - 1) * detGap) / detCols;

  // Section details: measured first (dry run), then drawn.
  const dayRange = (b) => `${t.days[b.day]} ${fmtRange(b.start, b.end)}`;
  function courseCard(k, x, y, ww, draw) {
    const ci = courses[k], inner = ww - 34, lines = [];
    const title = wrap(name(ci.c) || ci.c.code, inner, 16, 600, 2);
    title.forEach((l) => lines.push({ s: l, px: 16, wt: 600, color: GREEN_DEEP, h: 22 }));
    lines.push({ s: [iso(ci.c.code), ci.hours != null ? t.hoursUnit(ci.hours) : null].filter(Boolean).join(' · '), px: 13, color: INK2, h: 20 });
    ci.sections.forEach((s, si) => {
      lines.push({ gap: 6 });
      const head = [`${t[s.type] || s.type} · ${w.section} ${s.number}`, t[s.status] || s.status].join(' · ');
      lines.push({ s: head, px: 14, wt: 600, color: s.status === 'closed' ? '#8A3B1E' : INK, h: 21 });
      if (s.instructor) wrap(`${t.teacher}: ${iso(s.instructor)}`, inner, 13, 400).forEach((l) => lines.push({ s: l, px: 13, color: INK, h: 19 }));
      const times = ci.blocks.filter((b) => b.sec === si);
      for (const b of times) wrap(`${dayRange(b)} · ${b.room ? w.room + ' ' + iso(b.room) : w.noRoom}`, inner, 13, 400).forEach((l) => lines.push({ s: l, px: 13, color: INK2, h: 19 }));
    });
    if (ci.c.choices.length > 1) {
      lines.push({ gap: 6 });
      wrap(`${w.sameTimes}: ${ci.c.choices.slice(1).map((ch) => ch.sections.map((s) => s.number).join('+')).join('، ')}`, inner, 12.5, 400)
        .forEach((l) => lines.push({ s: l, px: 12.5, color: INK2, h: 18 }));
    }
    const hh = 14 + lines.reduce((a, l) => a + (l.gap || l.h), 0) + 10;
    if (draw) {
      rr(x, y, ww, hh, 14, MARBLE);
      rr(x + 10, y + 12, 6, hh - 24, 3, shade(ci.tint));
      let yy = y + 14;
      for (const l of lines) {
        if (l.gap) { yy += l.gap; continue; }
        yy += l.h; text(l.s, x + 24, yy - 5, { px: l.px, wt: l.wt || 400, color: l.color });
      }
    }
    return hh;
  }
  function details(y, draw) {
    let yy = y + pad + 26;
    if (draw) text(w.details, cardX + pad, y + pad + 18, { px: 18, wt: 600, color: GREEN_DEEP });
    yy += 6;
    for (let k = 0; k < courses.length; k += detCols) {
      let rowH = 0;
      for (let j = 0; j < detCols && k + j < courses.length; j++) rowH = Math.max(rowH, courseCard(k + j, 0, 0, detW, false));
      for (let j = 0; j < detCols && k + j < courses.length; j++) {
        const x = cardX + pad + j * (detW + detGap);
        if (draw) { rr(x, yy, detW, rowH, 14, MARBLE); courseCard(k + j, x, yy, detW, true); }
      }
      yy += rowH + detGap;
    }
    return yy - detGap + pad - y;
  }

  const detH = details(detailsTop, false);
  const H = Math.ceil(detailsTop + detH + 18 + 26 + P);

  let canvas;
  if (kind === 'pdf') g = new SvgContext(W, H, mg, rtl);
  else {
    canvas = document.createElement('canvas');
    canvas.width = W * S; canvas.height = H * S;
    g = canvas.getContext('2d');
    g.scale(S, S);
  }
  g.direction = rtl ? 'rtl' : 'ltr';
  g.fillStyle = MARBLE; g.fillRect(0, 0, W, H);
  // A soft shadow on the image; in the PDF a thin line instead (a shadow there would be pixels).
  const card = (y, hh) => {
    if (kind === 'pdf') return rr(cardX, y, cardW, hh, 20, '#FFFFFF', LINE_SOFT);
    g.save(); g.shadowColor = 'rgba(23,38,31,.12)'; g.shadowBlur = 22; g.shadowOffsetY = 8;
    rr(cardX, y, cardW, hh, 20, '#FFFFFF'); g.restore();
  };

  // ---------- head: the logo and the term ----------
  const u = 3.2, logoW = 21 * u;
  if (drawLogo) drawLogo(g, X(P, logoW * 1.6), P + 2, u * 1.6, { empty: '#E3EAE5', fill: GREEN_DEEP, dot: '#C9962E' });
  else text(t.brand, P, P + 40, { px: 34, wt: 700, color: GREEN_DEEP });
  if (term) text(term, W - P, P + 26, { px: 15, wt: 500, color: INK2, align: 'end' });
  if (o.label) text(o.label, W - P, P + 50, { px: 13, color: INK2, align: 'end' });

  // ---------- stats (like the cards above the week) ----------
  if (stats.length) {
    const y0 = P + headH;
    card(y0, statsH);
    const sw = (cardW - 2 * 20) / statCols;
    stats.forEach(([big, small], k) => {
      const x = cardX + 20 + (k % statCols) * sw, y = y0 + 16 + Math.floor(k / statCols) * statRowH;
      text(big, x, y + 26, { px: wide ? 24 : 21, wt: 600, color: GREEN_DEEP, maxW: sw - 10 });
      text(small, x, y + 48, { px: 13, color: INK2, maxW: sw - 10 });
    });
  }

  // ---------- the week ----------
  card(weekTop, weekH);
  const colX = (d) => cardX + pad + hoursW + gap + (d - 1) * (colW + gap);
  const gy = weekTop + pad + dhH + 4;
  const y = (min) => gy + (min - startH * 60) * ppm;
  for (let d = 1; d <= 5; d++) {
    const x = colX(d), isOff = off.includes(d);
    g.beginPath(); g.roundRect(X(x, colW), weekTop + pad, colW, dhH, [dhH, dhH, 0, 0]);
    if (isOff) { g.fillStyle = TINT; g.fill(); } else { g.strokeStyle = LINE; g.lineWidth = 1.5; g.stroke(); }
    text(t.daysShort[d], x + colW / 2, weekTop + pad + dhH - 10, { px: 14, wt: 500, color: isOff ? GREEN : INK, align: 'center' });
    if (isOff) {
      rr(x, gy, colW, gridH, [0, 0, 8, 8], TINT);
      hatch(x, gy, colW, gridH, 'rgba(46,106,78,.07)', 20);
      text(t.offShort, x + colW / 2, gy + gridH / 2 + 6, { px: 18, wt: 600, color: GREEN, align: 'center' });
    } else {
      g.strokeStyle = LINE_SOFT; g.lineWidth = 1;
      for (let hh = startH + 1; hh < endH; hh++) { g.beginPath(); g.moveTo(X(x, colW), Math.round(y(hh * 60)) + .5); g.lineTo(X(x, colW) + colW, Math.round(y(hh * 60)) + .5); g.stroke(); }
    }
  }
  for (let hh = startH + 1; hh < endH; hh++) text(String(hh > 12 ? hh - 12 : hh), cardX + pad + hoursW - 4, y(hh * 60) + 4, { px: 12, color: INK2, align: 'end' });
  // Busy times and lunch, then the classes.
  for (const b of busy) {
    const x = colX(b.day), hh = (b.end - b.start) * ppm;
    rr(x, y(b.start), colW, hh, 7, '#EEF1EF');
    hatch(x, y(b.start), colW, hh, 'rgba(46,106,78,.16)', 9);
    rr(x, y(b.start), colW, hh, 7, null, 'rgba(46,106,78,.45)', [5, 4]);
    text(t.busyShort, x + 8, y(b.start) + 19, { px: 13, wt: 600, color: GREEN_DEEP, maxW: colW - 16 });
    if (hh > 40) text(fmtRange(b.start, b.end), x + 8, y(b.start) + 36, { px: 12, color: INK2, maxW: colW - 16 });
  }
  for (const l of lunches) {
    const hh = (l.end - l.start) * ppm;
    rr(colX(l.day), y(l.start), colW, hh, 7, CANVAS);
    text(t.lunchShort, colX(l.day) + colW / 2, y(l.start) + hh / 2 + 5, { px: 13, wt: 500, color: CANVAS_INK, align: 'center' });
  }
  for (const ci of courses) for (const b of ci.blocks) {
    const x = colX(b.day), top = y(b.start), hh = (b.end - b.start) * ppm, inner = colW - 16;
    rr(x, top, colW, hh, 8, ci.tint, 'rgba(23,38,31,.10)');
    const sec = ci.sections[b.sec] || {};
    const lines = [];
    const nm = wrap(name(ci.c) || ci.c.code, inner, wide ? 14 : 13, 600, hh > 150 ? 3 : 2);
    nm.forEach((s) => lines.push({ s, px: wide ? 14 : 13, wt: 600, color: INK, h: wide ? 18 : 17 }));
    lines.push({ s: fmtRange(b.start, b.end), px: 12, color: INK2, h: 17 });
    if (sec.number) lines.push({ s: `${w.section} ${sec.number} · ${t[sec.type] || ''}`, px: 12, wt: 600, color: INK, h: 17 });
    if (sec.instructor) wrap(sec.instructor, inner, 12, 400, 2).forEach((s) => lines.push({ s, px: 12, color: INK, h: 16 }));
    if (b.room) lines.push({ s: `${w.room} ${iso(b.room)}`, px: 12, color: INK2, h: 16 });
    let yy = top + 6;
    for (const l of lines) {
      if (yy + l.h > top + hh - 3) break;
      yy += l.h; text(l.s, x + 8, yy - 4, { px: l.px, wt: l.wt || 400, color: l.color, maxW: inner });
    }
  }

  // ---------- details of every section ----------
  card(detailsTop, detH);
  details(detailsTop, true);
  text(rtl ? 'صُنع بجدول' : 'Made with Jadwal', W / 2, H - P + 4, { px: 12, color: INK2, align: 'center' });

  if (kind === 'pdf') return printSvg(g.toString(), W, H, o);
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
  if (o.onBlob) return o.onBlob(blob);
  download(blob, 'jadwal.png');
}

export const exportPng = (res, o) => render(res, o, 'png');

// The PDF: the same drawing as shapes and real text (no pixels), so it stays sharp at any zoom
// and its words can be selected and searched. The browser's own "Save as PDF" makes the file,
// so Arabic letters join exactly as on the page. The window is opened at the tap (before any
// wait), or phones would block it.
export function exportPdf(res, o) {
  const win = o.win || window.open('', '_blank');
  if (!win) return Promise.reject(new Error(o.t.popupBlocked || 'popup blocked'));
  return render(res, { ...o, win }, 'pdf');
}

function printSvg(svg, W, H, o) {
  const win = o.win;
  const base = location.origin;
  win.document.open();
  win.document.write(`<!DOCTYPE html><html lang="${o.lang}" dir="${o.lang === 'ar' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>jadwal</title><style>
@font-face { font-family: "Readex Pro"; src: url(${base}/fonts/readex-arabic.woff2) format("woff2"); font-weight: 160 700;
  unicode-range: U+0600-06FF, U+0750-077F, U+0870-08FF, U+200C-200E, U+2010-2011, U+204F, U+2E41, U+FB50-FDFF, U+FE70-FEFC; }
@font-face { font-family: "Readex Pro"; src: url(${base}/fonts/readex-latin.woff2) format("woff2"); font-weight: 160 700;
  unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD; }
@page { size: ${W}px ${H}px; margin: 0; }
html, body { margin: 0; background: ${MARBLE}; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
svg { display: block; width: 100%; height: auto; }
@media print { svg { width: ${W}px; height: ${H}px; } }
</style></head><body>${svg}</body></html>`);
  win.document.close();
  return new Promise((done) => {
    const go = () => { win.focus(); win.print(); done(); };
    // Print once the fonts are in, so the PDF carries Readex Pro and not a fallback.
    win.document.fonts.ready.then(() => setTimeout(go, 150), () => setTimeout(go, 150));
  });
}

// A small stand-in for a canvas 2D context that writes SVG: only what render() uses.
const esc = (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n2 = (v) => Math.round(v * 100) / 100;
class SvgContext {
  constructor(W, H, measurer, rtl) {
    this.W = W; this.H = H; this.m = measurer; this.rtl = rtl;
    this.out = []; this.defs = []; this.stack = []; this.path = ''; this.ids = 0;
    Object.assign(this, { fillStyle: '#000', strokeStyle: '#000', lineWidth: 1, font: '10px sans-serif', textAlign: 'start', textBaseline: 'alphabetic', direction: 'inherit', dash: [] });
  }
  save() { this.stack.push({ fillStyle: this.fillStyle, strokeStyle: this.strokeStyle, lineWidth: this.lineWidth, font: this.font, textAlign: this.textAlign, dash: this.dash, clipId: this.clipId }); }
  restore() { Object.assign(this, this.stack.pop() || {}); }
  scale() {}
  setLineDash(d) { this.dash = d; }
  beginPath() { this.path = ''; }
  moveTo(x, y) { this.path += `M${n2(x)} ${n2(y)}`; }
  lineTo(x, y) { this.path += `L${n2(x)} ${n2(y)}`; }
  rect(x, y, w, h) { this.path += `M${n2(x)} ${n2(y)}h${n2(w)}v${n2(h)}h${n2(-w)}Z`; }
  roundRect(x, y, w, h, r) {
    let [tl, tr, br, bl] = Array.isArray(r) ? (r.length === 4 ? r : [r[0], r[0], r[0], r[0]]) : [r, r, r, r];
    // Like canvas: radii that do not fit shrink together.
    const f = Math.min(1, w / ((tl + tr) || 1), w / ((bl + br) || 1), h / ((tl + bl) || 1), h / ((tr + br) || 1));
    [tl, tr, br, bl] = [tl * f, tr * f, br * f, bl * f].map(n2);
    this.path += `M${n2(x + tl)} ${n2(y)}H${n2(x + w - tr)}${tr ? `A${tr} ${tr} 0 0 1 ${n2(x + w)} ${n2(y + tr)}` : ''}V${n2(y + h - br)}${br ? `A${br} ${br} 0 0 1 ${n2(x + w - br)} ${n2(y + h)}` : ''}H${n2(x + bl)}${bl ? `A${bl} ${bl} 0 0 1 ${n2(x)} ${n2(y + h - bl)}` : ''}V${n2(y + tl)}${tl ? `A${tl} ${tl} 0 0 1 ${n2(x + tl)} ${n2(y)}` : ''}Z`;
  }
  clipAttr() { return this.clipId ? ` clip-path="url(#${this.clipId})"` : ''; }
  fill() { if (this.path) this.out.push(`<path d="${this.path}" fill="${this.fillStyle}"${this.clipAttr()}/>`); }
  stroke() {
    if (!this.path) return;
    const dash = this.dash.length ? ` stroke-dasharray="${this.dash.join(' ')}"` : '';
    this.out.push(`<path d="${this.path}" fill="none" stroke="${this.strokeStyle}" stroke-width="${this.lineWidth}"${dash}${this.clipAttr()}/>`);
  }
  clip() { const id = 'c' + this.ids++; this.defs.push(`<clipPath id="${id}"><path d="${this.path}"/></clipPath>`); this.clipId = id; }
  fillRect(x, y, w, h) { this.out.push(`<rect x="${n2(x)}" y="${n2(y)}" width="${n2(w)}" height="${n2(h)}" fill="${this.fillStyle}"/>`); }
  measureText(s) { this.m.font = this.font; return this.m.measureText(s); }
  fillText(s, x, y, maxW) {
    const [, wt, px] = /^(\d+) ([\d.]+)px/.exec(this.font) || [0, 400, 10];
    const anchor = this.textAlign === 'center' ? 'middle' : this.textAlign === 'end' ? 'end' : 'start';
    const width = this.measureText(s).width;
    const squeeze = maxW && width > maxW ? ` textLength="${n2(maxW)}" lengthAdjust="spacingAndGlyphs"` : '';
    this.out.push(`<text x="${n2(x)}" y="${n2(y)}" font-size="${px}" font-weight="${wt}" fill="${this.fillStyle}" text-anchor="${anchor}" direction="${this.rtl ? 'rtl' : 'ltr'}"${squeeze}${this.clipAttr()}>${esc(s)}</text>`);
  }
  toString() {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${this.W} ${this.H}" width="${this.W}" height="${this.H}" font-family='${FACE.replace(/'/g, '')}'><defs>${this.defs.join('')}</defs>${this.out.join('')}</svg>`;
  }
}

// The color strip in the details: the course tint, a little deeper so it reads on light gray.
function shade(hex) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v) => Math.round(v * 0.82).toString(16).padStart(2, '0');
  return `#${f(n >> 16)}${f((n >> 8) & 255)}${f(n & 255)}`;
}

export function exportIcs(res, { term, t }) {
  const start = new Date((term.termStart || '2026-12-20') + 'T00:00:00');
  const weeks = term.termWeeks || 16;
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const esc = (s) => latin(String(s)).replace(/[\\;,]/g, (c) => '\\' + c).replace(/\n/g, '\\n');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Jadwal//EN', 'CALSCALE:GREGORIAN',
    'BEGIN:VTIMEZONE', 'TZID:Asia/Riyadh', 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:+0300', 'TZOFFSETTO:+0300', 'TZNAME:+03', 'END:STANDARD', 'END:VTIMEZONE'];
  let n = 0;
  for (const c of res.courses) {
    const secs = c.choices[0].sections.map((s) => s.number).join(' + ');
    for (const m of c.meetings) {
      const d = new Date(start);
      d.setDate(d.getDate() + ((m.day - 1 - d.getDay() + 7) % 7)); // day 1 = Sunday = getDay() 0
      const day = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
      const tm = (x) => `${pad(Math.floor(x / 60))}${pad(x % 60)}00`;
      lines.push('BEGIN:VEVENT', `UID:jadwal-${stamp}-${n++}@jadwal`, `DTSTAMP:${stamp}`,
        `DTSTART;TZID=Asia/Riyadh:${day}T${tm(m.start)}`, `DTEND;TZID=Asia/Riyadh:${day}T${tm(m.end)}`,
        `RRULE:FREQ=WEEKLY;COUNT=${weeks}`, `SUMMARY:${esc(c.code + ' ' + c.name)}`,
        `LOCATION:${esc(m.room || '')}`, `DESCRIPTION:${esc(t.sections + ': ' + secs)}`, 'END:VEVENT');
    }
  }
  lines.push('END:VCALENDAR');
  download(new Blob([lines.join('\r\n')], { type: 'text/calendar' }), 'jadwal.ics');
}
