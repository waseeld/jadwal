// The handshake in the terms window, drawn in the logo's own cells: rounded squares on a
// timetable grid, the empty cells showing faintly. On the left the Jadwal logo, on the right a
// person made of a few squares (yellow eyes). Each stays on its own side; both reach out with the
// right hand (the person's comes from the side facing the logo, the logo's from under its yellow dot),
// the hands close, shake, let go and go back. Loops until the window closes. With reduced motion
// it shows the handshake standing still.
import { LOGO_CELLS } from './logo.js';

export const COLS = 52, ROWS = 17;
const BG = '#1F4D38', EMPTY = 'rgba(255,255,255,.07)';
// W white (the person), M mint (the logo's arm), Y yellow.
const COLOR = { W: '#FFFFFF', M: '#A8D5BA', Y: '#F2C766' };

// ---------- the two of them, standing still ----------
const LOGO = LOGO_CELLS.map(([r, c, dot]) => [c + 1, r + 2, dot ? 'Y' : 'W']);
const PERSON = [];
for (let r = 2; r <= 5; r++) for (let c = 44; c <= 48; c++) PERSON.push([c, r, r === 3 && (c === 45 || c === 47) ? 'Y' : 'W']);
for (let r = 7; r <= 12; r++) for (let c = 43; c <= 49; c++) PERSON.push([c, r, 'W']);
for (let r = 13; r <= 15; r++) for (const c of [44, 45, 47, 48]) PERSON.push([c, r, 'W']);
const EYES = PERSON.filter(([, , k]) => k === 'Y');

// ---------- the hands ----------
// The arms run along rows 9 and 10: the person's from its body (column 42) to the left, the
// logo's from just under its yellow dot (column 20) to the right.
const P_ROOT = 42, L_ROOT = 20;

// An open right hand at the end of an arm, thumb up. tip: the column of the fingertips.
function openHand(tip, dir, k) {
  const cells = [];
  const at = (dc, r) => cells.push([tip + dc * dir, r, k]);
  for (const r of [8, 11]) for (let i = 0; i < 4; i++) at(i, r);
  for (const r of [9, 10]) for (let i = 0; i < 5; i++) at(i, r);
  at(2, 7); at(3, 7); // the thumb
  return cells;
}
function arm(from, to, k) {
  const cells = [];
  for (let c = Math.min(from, to); c <= Math.max(from, to); c++) cells.push([c, 9, k], [c, 10, k]);
  return cells;
}

// The two hands holding each other: the logo's fingers (mint) wrap over the person's hand,
// the person's thumb lies over the top.
const CLASP_ART = [
  [7, '.......WWWWWW.........'],
  [8, '.....WWMWMWMWMMMM.....'],
  [9, 'WWWWWWWMWMWMWMMMMMMMMM'],
  [10, 'WWWWWWWMWMWMWMMMMMMMMM'],
  [11, '.....WWMWMWMWMMMM.....'],
  [12, '......WMWMWMMMMM......'],
];
const CLASP = [];
for (const [r, line] of CLASP_ART) [...line].forEach((k, i) => { if (k !== '.') CLASP.push([42 - i, r, k]); });
CLASP.push(...arm(L_ROOT, 20, 'M'));

// ---------- the loop ----------
const T = { idle: 1100, reach: 1000, shake: 1700, hold: 300, back: 900, rest: 500 };
export const LOOP_MS = Object.values(T).reduce((a, b) => a + b, 0);
const ease = (x) => (x < .5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
const clamp = (x) => Math.max(0, Math.min(1, x));

// reach: 0 arms in, 1 hands touching; held: the clasp is showing; dy: the shake.
export function frameAt(t) {
  const m = t % LOOP_MS;
  const a = T.idle, b = a + T.reach, s = b + T.shake, h = s + T.hold, d = h + T.back;
  let reach = 0, held = false, dy = 0, spark = 0;
  if (m >= a && m < b) reach = ease((m - a) / T.reach);
  else if (m >= b && m < s) {
    held = true;
    const p = (m - b) / T.shake;
    dy = Math.sin(p * Math.PI * 6) * Math.min(1, Math.sin(p * Math.PI) * 2) * 1.2;
    spark = Math.sin(p * Math.PI);
  } else if (m >= s && m < h) held = true;
  else if (m >= h && m < d) reach = 1 - ease((m - h) / T.back);
  return { reach, held, dy, spark, blink: m % 3400 < 150 };
}

function cell(g, x, y, u, s = 1) {
  const w = u * .86 * s, o = (u - w) / 2;
  g.beginPath(); g.roundRect(x * u + o, y * u + o, w, w, u * .16 * s); g.fill();
}
// The empty grid is drawn once and copied every frame.
let gridCache = null;
function emptyGrid(u) {
  if (gridCache?.u === u) return gridCache.cv;
  const cv = document.createElement('canvas');
  cv.width = COLS * u * 2; cv.height = ROWS * u * 2;
  const g = cv.getContext('2d');
  g.scale(2, 2);
  g.fillStyle = BG; g.fillRect(0, 0, COLS * u, ROWS * u);
  g.fillStyle = EMPTY;
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) cell(g, c, r, u);
  gridCache = { u, cv };
  return cv;
}

// How much a cell moves with the shake: fully at the hands, less along the arms, not at all at
// the body or the logo.
const sway = (c) => (c >= 23 && c <= 37 ? 1 : c < 23 ? clamp((c - L_ROOT) / 3) : clamp((P_ROOT - c) / 5));

export function drawHandshake(g, u, t) {
  const { reach, held, dy, spark, blink } = frameAt(t);
  g.drawImage(emptyGrid(u), 0, 0, COLS * u, ROWS * u);
  const out = { W: [], M: [], Y: [] };
  const put = ([c, r, k], y = r, s = 1) => out[k].push([c, y, s]);
  for (const p of LOGO) put(p);
  for (const p of PERSON) {
    if (p[2] === 'Y' && blink) continue;
    put(p);
  }
  if (blink) for (const [c, r] of EYES) out.Y.push([c, r + .3, .4]);
  if (held) {
    // Whole rows only, so the squares stay on the grid.
    for (const p of CLASP) put(p, p[1] + Math.round(dy * sway(p[0])));
  } else if (reach > .02) {
    // Fingertips travel from the body to the middle (columns 31 and 30 when they touch).
    const pTip = Math.round(P_ROOT - (P_ROOT - 31) * reach);
    const lTip = Math.round(L_ROOT + (30 - L_ROOT) * reach);
    for (const p of [...arm(pTip + 4, P_ROOT, 'W'), ...openHand(pTip, 1, 'W')]) if (p[0] < 43) put(p);
    for (const p of [...arm(L_ROOT, lTip - 4, 'M'), ...openHand(lTip, -1, 'M')]) if (p[0] > L_ROOT - 1) put(p);
  }
  for (const [key, list] of Object.entries(out)) {
    g.fillStyle = COLOR[key];
    for (const [x, y, s] of list) cell(g, x, y, u, s);
  }
  // Yellow sparks over the shaking hands.
  if (spark > .05) {
    g.fillStyle = COLOR.Y;
    for (const [c, r, ph] of [[29, 4, 0], [34, 3, 1.4], [25, 6, 2.6], [38, 5, 3.6], [27, 14, 4.4], [33, 14, 5.2]]) {
      const v = Math.max(0, Math.sin(t / 130 + ph)) * spark;
      if (v > .1) cell(g, c, r, u, .3 + .7 * v);
      if (v > .6) for (const [dc, dr] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) cell(g, c + dc, r + dr, u, .45 * v);
    }
  }
}

// A canvas that plays the loop; stop() when its window closes.
export function handshakeCanvas(label) {
  const cv = document.createElement('canvas');
  cv.className = 'handshake';
  cv.setAttribute('role', 'img');
  cv.setAttribute('aria-label', label);
  const u = 9, dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = COLS * u * dpr; cv.height = ROWS * u * dpr;
  const g = cv.getContext('2d');
  g.scale(dpr, dpr);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let raf = 0, start = 0;
  const tick = (now) => { if (!start) start = now; drawHandshake(g, u, now - start); raf = requestAnimationFrame(tick); };
  if (still) drawHandshake(g, u, T.idle + T.reach + T.shake + 10);
  else raf = requestAnimationFrame(tick);
  return { el: cv, stop: () => cancelAnimationFrame(raf) };
}
