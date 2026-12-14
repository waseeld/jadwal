// The Jadwal logo: "جدول" written by filling the cells of a timetable (design T1).
// Colors come from CSS: --lg-empty (free cells), --lg-fill (letters), --lg-dot (the jeem dot).
const NS = 'http://www.w3.org/2000/svg';
const COLS = 21, ROWS = 9, U = 10;
const RUNS = [
  [0, 7, 4, 4], [8, 8, 1, 4], [6, 7, 0, 0],                                             // ل
  [3, 3, 7, 9], [5, 5, 7, 9], [4, 4, 7, 7], [4, 4, 9, 9], [6, 7, 9, 9], [8, 8, 7, 8],   // و
  [3, 3, 12, 13], [4, 6, 13, 13], [6, 6, 11, 12],                                       // د
  [6, 6, 14, 15], [5, 5, 15, 16], [4, 4, 16, 17], [3, 3, 17, 20],                       // ج
];
const DOT = [6, 18];
const FILLED = new Set();
for (const [r0, r1, c0, c1] of RUNS) for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) FILLED.add(r * 100 + c);

// The filled cells as [row, col, isDot] (the handshake animation builds the logo from them).
export const LOGO_CELLS = [...FILLED].map((k) => [Math.floor(k / 100), k % 100, false]).concat([[DOT[0], DOT[1], true]]);
export const LOGO_SIZE = { cols: COLS, rows: ROWS };

export function logo(label = 'جدول', cls = 'logo') {
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', `0 0 ${COLS * U} ${ROWS * U}`);
  s.setAttribute('class', cls);
  s.setAttribute('role', 'img');
  s.setAttribute('aria-label', label);
  s.setAttribute('translate', 'no');
  const t = document.createElementNS(NS, 'title'); t.textContent = label; s.append(t);
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const on = FILLED.has(r * 100 + c), dot = r === DOT[0] && c === DOT[1];
    const e = document.createElementNS(NS, 'rect');
    e.setAttribute('x', c * U + .5); e.setAttribute('y', r * U + .5);
    e.setAttribute('width', U - 1); e.setAttribute('height', U - 1); e.setAttribute('rx', 1.4);
    e.setAttribute('class', dot ? 'lg-d' : on ? 'lg-f' : 'lg-e');
    // Each cell knows its place, so CSS can fill the letters in like classes being booked.
    e.style.setProperty('--i', c + r);
    s.append(e);
  }
  return s;
}

// The same logo on a canvas (the saved schedule image). x, y: top left; u: one cell.
export function drawLogo(g, x, y, u, { empty, fill, dot }) {
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const on = FILLED.has(r * 100 + c), isDot = r === DOT[0] && c === DOT[1];
    g.fillStyle = isDot ? dot : on ? fill : empty;
    g.beginPath(); g.roundRect(x + c * u + u * .05, y + r * u + u * .05, u * .9, u * .9, u * .14); g.fill();
  }
}
