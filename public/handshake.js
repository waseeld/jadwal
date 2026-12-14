// The handshake in the terms window, drawn in the logo's own cells: rounded squares on a
// timetable grid, the empty cells showing faintly, like a small screen. On the left a student
// (shmagh, iqal, thobe, a book), on the right the Jadwal logo at three times its size. The squares
// of each fly into an arm and a hand; the logo's hand closes over the student's, they shake, then
// fly back. Loops until the window closes. With reduced motion it shows the handshake standing still.
//
// The pictures are drawn as shapes on a small hidden canvas, then read back cell by cell (the
// centre of each cell, so edges stay crisp), so they can be detailed and still be made of the
// logo's squares.
import { LOGO_CELLS } from './logo.js';

export const COLS = 96, ROWS = 44;
const BG = '#1F4D38', EMPTY = 'rgba(255,255,255,.06)';
// W white, M mint (skin), Y yellow, K dark green (lines), F the logo's faint empty cells.
const COLOR = { W: '#FFFFFF', M: '#A8D5BA', Y: '#F2C766', K: '#0E2A1E', F: '#3B6E57' };
const RGB = Object.fromEntries(Object.entries({ ...COLOR, _: BG }).map(([k, v]) => [k, [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16))]));
const S = 8; // drawing scale: 8 pixels a cell, then each cell's centre is read

// ---------- the pictures, as shapes ----------
const OWN = { student: '#FF0000', logo: '#0000FF' };
function shape(g, col, path, stroke = 'K', lw = 1) {
  g.beginPath(); path(g);
  g.fillStyle = col.fill; g.fill();
  if (stroke) { g.lineWidth = lw; g.lineJoin = 'round'; g.strokeStyle = col.line; g.stroke(); }
}
function line(g, colour, pts, lw, cap = 'round') {
  g.beginPath(); g.moveTo(...pts[0]);
  for (const p of pts.slice(1)) (p.length === 4 ? g.quadraticCurveTo(...p) : g.lineTo(...p));
  g.lineWidth = lw; g.lineCap = cap; g.lineJoin = 'round'; g.strokeStyle = colour; g.stroke();
}

// c(key) gives { fill, line } for a colour key (the owner pass gives the owner's colour instead).
function drawStudent(g, c) {
  const W = c('W'), M = c('M'), Y = c('Y'), K = c('K');
  // Thobe and shoulders.
  shape(g, W, (p) => { p.moveTo(1, 45); p.lineTo(3, 33); p.quadraticCurveTo(5, 28.5, 11, 28); p.lineTo(23, 28); p.quadraticCurveTo(29, 28.5, 31, 33); p.lineTo(33, 45); p.closePath(); });
  // The shmagh, falling over the shoulders.
  shape(g, W, (p) => { p.moveTo(6, 31); p.quadraticCurveTo(4, 14, 9, 8.5); p.quadraticCurveTo(17, 3, 25, 8.5); p.quadraticCurveTo(30, 14, 28, 31); p.lineTo(24, 31); p.lineTo(24, 21); p.lineTo(10, 21); p.lineTo(10, 31); p.closePath(); });
  line(g, K.line, [[8.5, 14], [7.8, 22, 8.3, 29]], .7);
  line(g, K.line, [[25.5, 14], [26.2, 22, 25.7, 29]], .7);
  // Face.
  shape(g, M, (p) => p.ellipse(17, 19.5, 6.6, 7.6, 0, 0, Math.PI * 2));
  // The iqal: two dark rings; the shmagh's edge over the forehead.
  line(g, K.line, [[8.2, 11.2], [17, 7.4, 25.8, 11.2]], 1.5);
  line(g, K.line, [[8.5, 13.4], [17, 10.2, 25.5, 13.4]], 1.1);
  line(g, W.fill, [[10, 14.6], [17, 12.4, 24, 14.6]], 1.4);
  // Eyebrows, eyes (yellow, a dark pupil), nose, smile, beard.
  line(g, K.line, [[12.6, 16.6], [14.3, 15.9, 15.6, 16.4]], .8);
  line(g, K.line, [[18.4, 16.4], [19.7, 15.9, 21.4, 16.6]], .8);
  for (const x of [14, 20]) {
    shape(g, Y, (p) => p.ellipse(x, 18.6, 1.4, 1.1, 0, 0, Math.PI * 2), null);
    shape(g, K, (p) => p.arc(x + .3, 18.8, .55, 0, Math.PI * 2), null);
  }
  line(g, K.line, [[17, 19.5], [16.6, 21.2]], .6);
  line(g, K.line, [[14.4, 22.6], [17, 24.6, 19.6, 22.6]], .8);
  shape(g, K, (p) => { p.moveTo(12, 23.5); p.quadraticCurveTo(17, 30, 22, 23.5); p.quadraticCurveTo(17, 27.2, 12, 23.5); }, null);
  // Collar and buttons.
  line(g, K.line, [[14.2, 28.2], [17, 31.5], [19.8, 28.2]], .8);
  for (const y of [33.5, 36.5, 39.5]) shape(g, K, (p) => p.arc(17, y, .55, 0, Math.PI * 2), null);
  // The book under the arm: yellow cover, dark spine and lines, held by a hand.
  g.save(); g.translate(8.5, 37.5); g.rotate(-.18);
  shape(g, Y, (p) => p.roundRect(-5, -4.6, 10, 9.2, 1), 'K', .8);
  line(g, K.line, [[-3.4, -4.4], [-3.4, 4.4]], .8);
  line(g, K.line, [[-1.4, -1.6], [3.2, -1.6]], .6);
  line(g, K.line, [[-1.4, .6], [2.4, .6]], .6);
  g.restore();
  shape(g, M, (p) => p.ellipse(12.8, 39.6, 2.2, 1.8, 0, 0, Math.PI * 2), 'K', .7);
}

// The handshake: two forearms from the lower corners, hands meeting in the middle. The logo's
// hand (white, yellow cuff) is seen from the back, its four fingers closing over the student's
// hand (mint skin, white thobe sleeve); the student's thumb lies over the top.
function drawClaspStudent(g, c) {
  const W = c('W'), M = c('M'), K = c('K');
  shape(g, W, (p) => { p.moveTo(-2, 46); p.lineTo(26, 21); p.lineTo(34, 30); p.lineTo(9, 46); p.closePath(); }, 'K', 1);
  line(g, K.line, [[22.6, 24.2], [30.4, 32.4]], 1.1, 'butt');
  shape(g, M, (p) => { p.moveTo(28, 21); p.quadraticCurveTo(36, 14.5, 52, 16.5); p.lineTo(60, 19); p.quadraticCurveTo(63, 24, 58, 29); p.lineTo(40, 31.5); p.quadraticCurveTo(33, 31.5, 30, 29); p.closePath(); }, 'K', 1);
  shape(g, M, (p) => { p.moveTo(58, 29); p.quadraticCurveTo(66, 31, 67, 27); p.quadraticCurveTo(66.5, 24.5, 62, 24.5); p.closePath(); }, 'K', .9);
}
function drawClaspLogo(g, c) {
  const W = c('W'), Y = c('Y'), K = c('K');
  shape(g, W, (p) => { p.moveTo(98, 46); p.lineTo(70, 19); p.lineTo(61, 28); p.lineTo(87, 46); p.closePath(); }, 'K', 1);
  shape(g, Y, (p) => { p.moveTo(73.5, 22.3); p.lineTo(77.3, 26); p.lineTo(68.8, 34.4); p.lineTo(65, 30.6); p.closePath(); }, 'K', .8);
  shape(g, W, (p) => { p.moveTo(70, 19); p.quadraticCurveTo(64, 12.5, 54, 13); p.lineTo(46, 14); p.lineTo(46, 30); p.lineTo(58, 31); p.quadraticCurveTo(64, 30.5, 66, 28); p.closePath(); }, 'K', 1);
  for (const [y, x] of [[14.6, 34.5], [18.4, 33], [22.2, 33.6], [26, 35.6]]) {
    shape(g, W, (p) => p.roundRect(x, y - 1.8, 49 - x, 3.6, 1.8), 'K', .9);
    shape(g, K, (p) => p.arc(50, y, .6, 0, Math.PI * 2), null);
  }
}
function drawClaspThumb(g, c) {
  shape(g, c('M'), (p) => { p.moveTo(40, 16); p.quadraticCurveTo(46, 9.8, 57, 10.6); p.quadraticCurveTo(60.5, 11.4, 59.5, 13.4); p.quadraticCurveTo(52, 13.6, 45, 17.4); p.closePath(); }, 'K', .9);
}

// ---------- reading the pictures back as cells ----------
function nearest([r, g, b]) {
  let best = '_', d0 = Infinity;
  for (const [k, [R, G, B]] of Object.entries(RGB)) { const d = (r - R) ** 2 + (g - G) ** 2 + (b - B) ** 2; if (d < d0) { d0 = d; best = k; } }
  return best;
}
function raster(draws) {
  const cv = document.createElement('canvas');
  cv.width = COLS * S; cv.height = ROWS * S;
  const g = cv.getContext('2d', { willReadFrequently: true });
  const read = () => g.getImageData(0, 0, cv.width, cv.height).data;
  const at = (data, c, r) => { const i = ((r * S + S / 2) * cv.width + c * S + S / 2) * 4; return [data[i], data[i + 1], data[i + 2]]; };
  const pass = (bg, colours) => {
    g.fillStyle = bg; g.fillRect(0, 0, cv.width, cv.height);
    g.save(); g.scale(S, S);
    for (const [who, fn] of draws) fn(g, colours(who));
    g.restore();
    return read();
  };
  const colours = pass(BG, () => (k) => ({ fill: COLOR[k], line: COLOR.K }));
  // The same shapes in each owner's colour, to know whose cell it is.
  const owners = pass('#000', (who) => () => ({ fill: OWN[who], line: OWN[who] }));
  const out = { student: [], logo: [] };
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const k = nearest(at(colours, c, r));
    if (k === '_') continue;
    const [R, , B] = at(owners, c, r);
    out[R > B ? 'student' : 'logo'].push({ c, r, k });
  }
  return out;
}

// The logo at three times its size: each of its cells 2 × 2 squares in a 3 × 3 place, so it keeps
// its timetable look; its empty cells are faint squares.
function bigLogo() {
  const on = new Map(LOGO_CELLS.map(([r, c, dot]) => [r * 100 + c, dot]));
  const out = [];
  for (let r = 0; r < 9; r++) for (let c = 0; c < 21; c++) {
    const k = on.has(r * 100 + c) ? (on.get(r * 100 + c) ? 'Y' : 'W') : 'F';
    for (let dr = 0; dr < 2; dr++) for (let dc = 0; dc < 2; dc++) out.push({ c: 32 + 3 * c + dc, r: 9 + 3 * r + dr, k });
  }
  return out;
}

// Pairs the cells of one picture with those of the other, colour by colour, in reading order, so
// the squares travel together. Left-over cells start from (or go to) a paired cell and grow (or shrink).
function pair(a, b) {
  const out = [];
  const order = (p, q) => p.c - q.c || p.r - q.r;
  for (const k of Object.keys(COLOR)) {
    const A = a.filter((x) => x.k === k).sort(order), B = b.filter((x) => x.k === k).sort(order);
    const n = Math.max(A.length, B.length);
    for (let i = 0; i < n; i++) {
      const from = A[i] || A[Math.floor((i * A.length) / n)] || a[Math.floor((i * a.length) / n)];
      const to = B[i] || B[Math.floor((i * B.length) / n)] || b[Math.floor((i * b.length) / n)];
      // A small delay per square, so they leave like a flock, not as one block.
      out.push({ from, to, k, fadeIn: !A[i], fadeOut: !B[i], lag: ((from.c * 7 + from.r * 13 + i) % 17) / 17 });
    }
  }
  return out;
}

let PARTS = null;
function parts() {
  if (PARTS) return PARTS;
  const idle = raster([['student', drawStudent]]);
  const clasp = raster([['student', drawClaspStudent], ['logo', drawClaspLogo], ['student', drawClaspThumb]]);
  PARTS = [...pair(idle.student, clasp.student), ...pair(bigLogo(), clasp.logo)];
  return PARTS;
}

// ---------- the loop ----------
const T = { idle: 1800, morph: 1400, shake: 2200, back: 1400, rest: 600 };
export const LOOP_MS = T.idle + T.morph + T.shake + T.back + T.rest;
const ease = (x) => (x < .5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
const clamp = (x) => Math.max(0, Math.min(1, x));

// k = 0 the student and the logo, 1 the handshake; dy the shake.
export function frameAt(t) {
  const m = t % LOOP_MS;
  let k = 0, dy = 0, spark = 0;
  const a = T.idle, b = a + T.morph, s = b + T.shake, d = s + T.back;
  if (m >= a && m < b) k = (m - a) / T.morph;
  else if (m >= b && m < s) { k = 1; const p = (m - b) / T.shake; dy = Math.sin(p * Math.PI * 6) * 1.6 * Math.sin(p * Math.PI); spark = Math.sin(p * Math.PI); }
  else if (m >= s && m < d) k = 1 - (m - s) / T.back;
  return { k, dy, spark, blink: m % 3600 < 160 };
}

function cell(g, x, y, u, s = 1) {
  const w = u * .82 * s, o = (u - w) / 2;
  g.beginPath(); g.roundRect(x * u + o, y * u + o, w, w, u * .2 * s); g.fill();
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

export function drawHandshake(g, u, t) {
  const { k, dy, spark, blink } = frameAt(t);
  g.drawImage(emptyGrid(u), 0, 0, COLS * u, ROWS * u);
  const byColour = { F: [], W: [], M: [], Y: [], K: [] };
  for (const p of parts()) {
    const e = ease(clamp(k * 1.35 - p.lag * .35));
    // Squares travel on a gentle arc, not a straight line.
    const lift = Math.sin(e * Math.PI) * (2 + p.lag * 5);
    // The hands shake most; the arms less the further down they are.
    const sway = dy * clamp((36 - p.to.r) / 14) * e;
    const x = p.from.c + (p.to.c - p.from.c) * e;
    const y = p.from.r + (p.to.r - p.from.r) * e - lift + sway;
    const s = p.fadeIn ? e : p.fadeOut ? 1 - e : 1;
    if (s <= .03) continue;
    // The student's eyes close now and then.
    const shut = blink && k === 0 && p.from.k === 'Y' && p.from.c < 24 && p.from.r < 21;
    byColour[p.k].push([x, shut ? y + .35 : y, shut ? .35 : s]);
  }
  for (const [key, list] of Object.entries(byColour)) {
    g.fillStyle = COLOR[key];
    for (const [x, y, s] of list) cell(g, x, y, u, s);
  }
  // Yellow sparks over the shaking hands.
  if (spark > .05) {
    g.fillStyle = COLOR.Y;
    for (const [c, r, ph] of [[44, 4, 0], [50, 2, 1.4], [38, 6, 2.6], [57, 5, 3.6], [53, 8, 4.4], [41, 2, 5.2]]) {
      const v = Math.max(0, Math.sin(t / 140 + ph)) * spark;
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
  const u = 6, dpr = Math.min(2, window.devicePixelRatio || 1);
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
