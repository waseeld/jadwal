// Draws a QR code in the Jadwal style: round dots instead of square pixels, rounded finder eyes,
// the brand greens, and the Jadwal mark in the middle. Made from the link itself (high error
// correction, so the mark in the middle does not stop it from scanning).
import QRCode from 'qrcode';

const INK = '#1F4D38', EYE = '#17261F', GOLD = '#F2C766', BG = '#FFFFFF';

export function qrSvg(text, { size = 512 } = {}) {
  const qr = QRCode.create(text, { errorCorrectionLevel: 'H' });
  const n = qr.modules.size, data = qr.modules.data;
  const quiet = 3, total = n + quiet * 2, u = size / total;
  const on = (r, c) => r >= 0 && c >= 0 && r < n && c < n && data[r * n + c] === 1;
  const inEye = (r, c) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
  // The middle is kept clear for the mark (about 5% of the code, well inside what level H repairs).
  const mid = n / 2, hole = Math.ceil(n * 0.11);
  const inHole = (r, c) => Math.abs(r + 0.5 - mid) < hole && Math.abs(c + 0.5 - mid) < hole;
  const x = (c) => +((c + quiet) * u).toFixed(2);
  const parts = [];
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (!on(r, c) || inEye(r, c) || inHole(r, c)) continue;
    parts.push(`<circle cx="${x(c + 0.5)}" cy="${x(r + 0.5)}" r="${(u * 0.46).toFixed(2)}"/>`);
  }
  const eye = (r, c) => {
    const X = x(c), Y = x(r);
    return `<rect x="${(X + u * 0.5).toFixed(2)}" y="${(Y + u * 0.5).toFixed(2)}" width="${(u * 6).toFixed(2)}" height="${(u * 6).toFixed(2)}" rx="${(u * 1.9).toFixed(2)}" fill="none" stroke="${EYE}" stroke-width="${u.toFixed(2)}"/>`
      + `<rect x="${(X + u * 2).toFixed(2)}" y="${(Y + u * 2).toFixed(2)}" width="${(u * 3).toFixed(2)}" height="${(u * 3).toFixed(2)}" rx="${(u * 0.9).toFixed(2)}" fill="${INK}"/>`;
  };
  // The mark: a small green tile with the timetable cells and the gold dot (like the site icon).
  const m = hole * 2 - 1.2, mx = x(mid - m / 2), cell = (m * u) / 4.6;
  const cells = [];
  const pattern = ['0011', '0110', '1100', '1020'];
  pattern.forEach((row, ri) => [...row].forEach((v, ci) => {
    const fill = v === '2' ? GOLD : v === '1' ? '#FFFFFF' : 'rgba(255,255,255,0.16)';
    cells.push(`<rect x="${(mx + cell * 0.5 + ci * cell * 0.95).toFixed(2)}" y="${(mx + cell * 0.5 + ri * cell * 0.95).toFixed(2)}" width="${(cell * 0.78).toFixed(2)}" height="${(cell * 0.78).toFixed(2)}" rx="${(cell * 0.2).toFixed(2)}" fill="${fill}"/>`);
  }));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img">`
    + `<rect width="${size}" height="${size}" rx="${(u * 2).toFixed(2)}" fill="${BG}"/>`
    + `<g fill="${INK}">${parts.join('')}</g>`
    + eye(0, 0) + eye(0, n - 7) + eye(n - 7, 0)
    + `<rect x="${mx}" y="${mx}" width="${(m * u).toFixed(2)}" height="${(m * u).toFixed(2)}" rx="${(m * u * 0.24).toFixed(2)}" fill="${INK}"/>`
    + cells.join('')
    + `</svg>`;
}
