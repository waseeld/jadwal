// Makes the WhatsApp community picture: the Jadwal logo (the timetable cells that spell «جدول»)
// on the brand green, kept inside the middle so WhatsApp's round crop never cuts it.
// Usage: node tools/community-icon.mjs [out.svg]   (turn it into a PNG with any browser screenshot)
import { writeFileSync } from 'node:fs';
const COLS = 21, ROWS = 9;
const RUNS = [
  [0, 7, 4, 4], [8, 8, 1, 4], [6, 7, 0, 0],
  [3, 3, 7, 9], [5, 5, 7, 9], [4, 4, 7, 7], [4, 4, 9, 9], [6, 7, 9, 9], [8, 8, 7, 8],
  [3, 3, 12, 13], [4, 6, 13, 13], [6, 6, 11, 12],
  [6, 6, 14, 15], [5, 5, 15, 16], [4, 4, 16, 17], [3, 3, 17, 20],
];
const DOT = [6, 18];
const filled = new Set();
for (const [r0, r1, c0, c1] of RUNS) for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) filled.add(r * 100 + c);

export function communityIcon(size = 1024) {
  const w = size * 0.70, u = w / COLS, x0 = (size - w) / 2, y0 = (size - u * ROWS) / 2;
  const cells = [];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const on = filled.has(r * 100 + c), dot = r === DOT[0] && c === DOT[1];
    const fill = dot ? '#F2C766' : on ? '#FFFFFF' : 'rgba(255,255,255,0.10)';
    cells.push(`<rect x="${(x0 + c * u + u * 0.08).toFixed(1)}" y="${(y0 + r * u + u * 0.08).toFixed(1)}" width="${(u * 0.84).toFixed(1)}" height="${(u * 0.84).toFixed(1)}" rx="${(u * 0.16).toFixed(1)}" fill="${fill}"/>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">`
    + `<defs><radialGradient id="g" cx="50%" cy="42%" r="70%"><stop offset="0" stop-color="#2E6A4E"/><stop offset="1" stop-color="#1F4D38"/></radialGradient></defs>`
    + `<rect width="${size}" height="${size}" fill="url(#g)"/>${cells.join('')}</svg>`;
}

if (process.argv[1] && process.argv[1].endsWith('community-icon.mjs')) writeFileSync(process.argv[2] || 'community-icon.svg', communityIcon());
