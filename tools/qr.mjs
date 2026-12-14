// Draws a QR code in the Jadwal style: the logo's own rounded squares instead of plain pixels,
// green squares on white, the empty cells showing faintly like the logo's free timetable cells,
// rounded finder eyes, and the logo's jeem with its gold dot in the middle. Made from the link
// itself (high error correction, so the mark in the middle does not stop it from scanning).
import QRCode from 'qrcode';

const BG = '#FFFFFF', ON = '#1F4D38', OFF = 'rgba(31,77,56,0.08)', GOLD = '#F2C766';
// The jeem of the logo (its cells as [row, col]) and where its gold dot sits.
const JEEM = [[6, 14], [6, 15], [5, 15], [5, 16], [4, 16], [4, 17], [3, 17], [3, 18], [3, 19], [3, 20]];
const DOT = [6, 18];

export function qrSvg(text, { size = 512 } = {}) {
  const qr = QRCode.create(text, { errorCorrectionLevel: 'H' });
  const n = qr.modules.size, data = qr.modules.data;
  const quiet = 3, total = n + quiet * 2, u = size / total;
  const on = (r, c) => data[r * n + c] === 1;
  const inEye = (r, c) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
  // The middle is kept clear for the mark (well inside what level H repairs).
  const mid = n / 2, hole = Math.ceil(n * 0.11);
  const inHole = (r, c) => Math.abs(r + 0.5 - mid) < hole && Math.abs(c + 0.5 - mid) < hole;
  const f = (v) => v.toFixed(2);
  // One cell: a rounded square at 86% of its place, like the logo.
  const cell = (c, r, fill) => {
    const w = u * 0.86, o = (u - w) / 2;
    return `<rect x="${f((c + quiet) * u + o)}" y="${f((r + quiet) * u + o)}" width="${f(w)}" height="${f(w)}" rx="${f(u * 0.16)}" fill="${fill}"/>`;
  };
  const parts = [];
  for (let r = -quiet; r < n + quiet; r++) for (let c = -quiet; c < n + quiet; c++) {
    const inside = r >= 0 && c >= 0 && r < n && c < n;
    if (inside && inHole(r, c)) continue;
    parts.push(cell(c, r, inside && on(r, c) && !inEye(r, c) ? ON : OFF));
  }
  // The cleared middle: faint cells, then the jeem and its gold dot, centred.
  const h0 = Math.floor(mid - hole + 1), h1 = Math.ceil(mid + hole - 1) - 1;
  for (let r = h0; r <= h1; r++) for (let c = h0; c <= h1; c++) parts.push(cell(c, r, OFF));
  const m = Math.floor(mid);
  for (const [r, c] of JEEM) parts.push(cell(m - 3 + (c - 14), m - 2 + (r - 3), ON));
  parts.push(cell(m - 3 + (DOT[1] - 14), m - 2 + (DOT[0] - 3), GOLD));
  // The three finder eyes, drawn joined (split into cells they stop scanners finding the code).
  for (const [r0, c0] of [[0, 0], [0, n - 7], [n - 7, 0]]) {
    const X = (c0 + quiet) * u, Y = (r0 + quiet) * u, g = u * 0.07;
    parts.push(`<rect x="${f(X + u * 0.5)}" y="${f(Y + u * 0.5)}" width="${f(u * 6)}" height="${f(u * 6)}" rx="${f(u * 1.2)}" fill="none" stroke="${ON}" stroke-width="${f(u - 2 * g)}"/>`);
    parts.push(`<rect x="${f(X + u * 2 + g)}" y="${f(Y + u * 2 + g)}" width="${f(u * 3 - 2 * g)}" height="${f(u * 3 - 2 * g)}" rx="${f(u * 0.6)}" fill="${ON}"/>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img">`
    + `<rect width="${size}" height="${size}" rx="${f(u * 2)}" fill="${BG}"/>`
    + parts.join('')
    + `</svg>`;
}
