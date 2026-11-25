// Gets the page HTML out of a saved page file.
// Android Chrome saves pages as .mhtml (MIME, usually quoted-printable).
// A plain .html file is returned as it is.

function decodeQuotedPrintable(text) {
  const soft = text.replace(/=\r?\n/g, '');
  const bytes = [];
  for (let i = 0; i < soft.length; i++) {
    const ch = soft[i];
    if (ch === '=' && /^[0-9A-Fa-f]{2}$/.test(soft.substr(i + 1, 2))) {
      bytes.push(parseInt(soft.substr(i + 1, 2), 16));
      i += 2;
    } else {
      const code = ch.charCodeAt(0);
      if (code < 128) bytes.push(code);
      else bytes.push(...new TextEncoder().encode(ch));
    }
  }
  return new Uint8Array(bytes);
}

function decodeBase64(text) {
  const bin = atob(text.replace(/\s+/g, ''));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function extractHtml(fileText) {
  const head = fileText.slice(0, 4000);
  const boundaryMatch = head.match(/boundary="?([^"\r\n;]+)"?/i);
  if (!/^MIME-Version:/im.test(head) || !boundaryMatch) return fileText; // plain HTML
  const parts = fileText.split('--' + boundaryMatch[1]);
  for (const part of parts) {
    const split = part.search(/\r?\n\r?\n/);
    if (split < 0) continue;
    const headers = part.slice(0, split);
    if (!/Content-Type:\s*text\/html/i.test(headers)) continue;
    const body = part.slice(split).replace(/^\r?\n\r?\n/, '');
    const enc = (headers.match(/Content-Transfer-Encoding:\s*([\w-]+)/i) || [])[1] || '';
    const charset = (headers.match(/charset="?([\w-]+)"?/i) || [])[1] || 'utf-8';
    let bytes;
    if (/quoted-printable/i.test(enc)) bytes = decodeQuotedPrintable(body);
    else if (/base64/i.test(enc)) bytes = decodeBase64(body);
    else return body;
    return new TextDecoder(charset).decode(bytes);
  }
  return null;
}
