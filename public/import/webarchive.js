// Reads a Safari "Web Archive" (.webarchive) and returns the page's HTML.
// iPhone Safari can save a page as a Web Archive (Share → Options → Web Archive → Save to Files).
// The file is an Apple binary property list (bplist00); the page itself is in
// WebMainResource → WebResourceData. Used by import/read.js on the device.

export function isWebArchive(bytes) {
  const head = String.fromCharCode(...bytes.subarray(0, 8));
  return head === 'bplist00';
}

// Minimal binary plist reader: enough for dictionaries, arrays, strings, data, numbers and booleans.
export function readBplist(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const n = bytes.length;
  if (n < 40 || !isWebArchive(bytes)) throw new Error('not a binary plist');
  const offSize = v.getUint8(n - 26), refSize = v.getUint8(n - 25);
  const count = Number(v.getBigUint64(n - 24)), top = Number(v.getBigUint64(n - 16)), table = Number(v.getBigUint64(n - 8));
  const uint = (pos, size) => { let x = 0; for (let i = 0; i < size; i++) x = x * 256 + bytes[pos + i]; return x; };
  const offsets = Array.from({ length: count }, (_, i) => uint(table + i * offSize, offSize));
  const seen = new Set();
  const obj = (ref) => {
    if (seen.has(ref)) throw new Error('cycle in plist');
    seen.add(ref);
    try {
      let p = offsets[ref];
      const m = bytes[p], hi = m >> 4, lo = m & 15;
      const len = () => {
        if (lo !== 15) { p += 1; return lo; }
        const im = bytes[p + 1], size = 1 << (im & 15);
        const l = uint(p + 2, size); p += 2 + size; return l;
      };
      switch (hi) {
        case 0: return lo === 8 ? false : lo === 9 ? true : null;
        case 1: return uint(p + 1, 1 << lo);
        case 2: return lo === 2 ? v.getFloat32(p + 1) : v.getFloat64(p + 1);
        case 4: { const l = len(); return bytes.subarray(p, p + l); }
        case 5: { const l = len(); return String.fromCharCode(...bytes.subarray(p, p + l)); }
        case 6: { const l = len(); let s = ''; for (let i = 0; i < l; i++) s += String.fromCharCode(v.getUint16(p + i * 2)); return s; }
        case 10: { const l = len(); return Array.from({ length: l }, (_, i) => obj(uint(p + i * refSize, refSize))); }
        case 13: {
          const l = len(), out = {};
          for (let i = 0; i < l; i++) out[obj(uint(p + i * refSize, refSize))] = obj(uint(p + (l + i) * refSize, refSize));
          return out;
        }
        default: return null;
      }
    } finally { seen.delete(ref); }
  };
  return obj(top);
}

// Returns the main page HTML from a .webarchive, or '' when it is not a page archive.
export function webArchiveHtml(bytes) {
  const root = readBplist(bytes);
  const main = root && root.WebMainResource;
  const data = main && main.WebResourceData;
  if (!(data instanceof Uint8Array)) return '';
  const enc = (main.WebResourceTextEncodingName || 'utf-8').toLowerCase();
  try { return new TextDecoder(enc).decode(data); } catch { return new TextDecoder('utf-8').decode(data); }
}
