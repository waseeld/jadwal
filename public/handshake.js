// The handshake in the terms window: drawn in the logo's own cells (rounded squares on a timetable
// grid, the empty cells showing faintly). On the left a student, on the right the Jadwal logo; the
// cells of each slide into a hand, the two hands shake, then slide back. Loops until the window
// closes. White cells on green, with yellow details (the student's eyes and badge, the jeem's dot,
// the cuffs). With reduced motion it shows the handshake standing still.
import { LOGO_CELLS } from './logo.js';

export const COLS = 40, ROWS = 16;
const C = { bg: '#1F4D38', empty: 'rgba(255,255,255,.08)', fill: '#FFFFFF', accent: '#F2C766' };

// '#' a white cell, 'y' a yellow one; each art is placed at a column and row of the grid.
function art(rows, c0, r0, mirror = false) {
  const out = [];
  const w = Math.max(...rows.map((r) => r.length));
  rows.forEach((line, r) => [...line].forEach((ch, c) => {
    if (ch === '#' || ch === 'y') out.push({ c: c0 + (mirror ? w - 1 - c : c), r: r0 + r, y: ch === 'y' });
  }));
  return out;
}
const STUDENT = art([
  '...######...',
  '....####.y..',
  '...######...',
  '...#y##y#...',
  '...######...',
  '....####....',
  '............',
  '...######...',
  '..########..',
  '..###yy###..',
  '..########..',
], 3, 3);
const LOGO = LOGO_CELLS.map(([r, c, dot]) => ({ c: 17 + c, r: 4 + r, y: dot }));
// The two arms meeting: L and Y (yellow cuff) are the student's, R and Z the logo's. The logo's
// fingers wrap over the student's hand (the rows with gaps between them), as in a handshake.
const CLASP = [
  '................LLL.....................',
  '...............LLLL.....................',
  '..............LLLLL.RRRRRR..............',
  '..............LRRRRRRRRRRR..............',
  '..............LLL...RRRRRR..............',
  '..............LRRRRRRRRRRR..............',
  '..............LLLLL.RRRRRR..............',
  '............LLLLLLL.RRRRRRRR............',
  '..........LLLLL..........RRRRR..........',
  '........YYYYY..............ZZZZZ........',
  '......LLLLL..................RRRRR......',
  '....LLLLL......................RRRRR....',
  '..LLLLL..........................RRRRR..',
];
const fromClasp = (mine, gold) => CLASP.flatMap((line, r) => [...line].flatMap((ch, c) =>
  (ch === mine || ch === gold ? [{ c, r: 3 + r, y: ch === gold }] : [])));
const LEFT_HAND = fromClasp('L', 'Y');
const RIGHT_HAND = fromClasp('R', 'Z');

// Pairs every cell of one drawing with a cell of the other (white with white, yellow with yellow),
// in reading order, so the squares slide sideways together. Left-over cells start from (or go to)
// a paired cell and fade in (or out).
function pair(a, b) {
  const out = [];
  for (const y of [false, true]) {
    const A = a.filter((x) => x.y === y).sort((p, q) => p.c - q.c || p.r - q.r);
    const B = b.filter((x) => x.y === y).sort((p, q) => p.c - q.c || p.r - q.r);
    const n = Math.max(A.length, B.length);
    for (let i = 0; i < n; i++) {
      const from = A[i] || A[Math.floor((i * A.length) / n)] || B[i];
      const to = B[i] || B[Math.floor((i * B.length) / n)] || A[i];
      out.push({ from, to, y, fadeIn: !A[i], fadeOut: !B[i] });
    }
  }
  return out;
}
const PARTS = [...pair(STUDENT, LEFT_HAND), ...pair(LOGO, RIGHT_HAND)];

// One loop, in ms: still, into hands, shake, back, still.
const T = { idle: 1500, morph: 1000, shake: 1900, back: 1000, rest: 900 };
const LOOP = T.idle + T.morph + T.shake + T.back + T.rest;
const ease = (x) => (x < .5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
const clamp = (x) => Math.max(0, Math.min(1, x));

// Where the drawing is at time t (ms): k = 0 the student and the logo, 1 the hands; dy the shake.
export function frameAt(t) {
  const m = t % LOOP;
  let k = 0, dy = 0, spark = 0;
  const a = T.idle, b = a + T.morph, s = b + T.shake, d = s + T.back;
  if (m >= a && m < b) k = (m - a) / T.morph;
  else if (m >= b && m < s) { k = 1; const p = (m - b) / T.shake; dy = Math.sin(p * Math.PI * 6) * .9 * Math.sin(p * Math.PI); spark = Math.sin(p * Math.PI); }
  else if (m >= s && m < d) k = 1 - (m - s) / T.back;
  return { k, dy, spark, blink: m % 3200 < 140 };
}

function cell(g, x, y, u, s = 1) {
  const w = u * .86 * s, o = (u - w) / 2;
  g.beginPath(); g.roundRect(x * u + o, y * u + o, w, w, u * .16 * s); g.fill();
}

export function drawHandshake(g, u, t) {
  const { k, dy, spark, blink } = frameAt(t);
  g.fillStyle = C.bg; g.fillRect(0, 0, COLS * u, ROWS * u);
  g.fillStyle = C.empty;
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) cell(g, c, r, u);
  for (const p of PARTS) {
    // Each square leaves a little after the one beside it (a wave across the drawing).
    const lag = (p.from.c / COLS) * .3;
    const e = ease(clamp(k * 1.3 - lag));
    // The hands shake most; the arms less the further down they are.
    const sway = dy * clamp((14 - p.to.r) / 5);
    const x = p.from.c + (p.to.c - p.from.c) * e;
    const y = p.from.r + (p.to.r - p.from.r) * e + sway * e;
    let s = 1;
    if (p.fadeIn) s = e; else if (p.fadeOut) s = 1 - e;
    if (s <= .02) continue;
    // The student blinks now and then (only while it is the student).
    const eye = p.y && p.from.r === 6 && e < .05 && blink;
    g.fillStyle = p.y ? C.accent : C.fill;
    cell(g, x, eye ? y + .35 : y, u, eye ? .45 : s);
  }
  // Little yellow sparks over the shaking hands.
  if (spark > .05) {
    g.fillStyle = C.accent;
    for (const [c, r, ph] of [[19, 2, 0], [21, 1, 1.4], [17, 3, 2.6], [23, 3, 3.6]]) {
      const v = Math.max(0, Math.sin(t / 160 + ph)) * spark;
      if (v > .1) cell(g, c, r, u, .3 + .5 * v);
    }
  }
}

// A canvas that plays the loop; stop() when its window closes.
export function handshakeCanvas(label) {
  const cv = document.createElement('canvas');
  cv.className = 'handshake';
  cv.setAttribute('role', 'img');
  cv.setAttribute('aria-label', label);
  const u = 12, dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = COLS * u * dpr; cv.height = ROWS * u * dpr;
  const g = cv.getContext('2d');
  g.scale(dpr, dpr);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let raf = 0, start = 0;
  const tick = (now) => { if (!start) start = now; drawHandshake(g, u, now - start); raf = requestAnimationFrame(tick); };
  if (still) drawHandshake(g, u, T.idle + T.morph + 10);
  else raf = requestAnimationFrame(tick);
  return { el: cv, stop: () => cancelAnimationFrame(raf) };
}
