// Cloudflare Pages runs this only for the guide videos (see public/_routes.json). Pages sends a
// whole video even when the browser asks for one part, and iPhone Safari plays a video only when
// it gets the part it asked for (206). This cuts out that part. Nothing else goes through here.
export async function onRequest({ request, next }) {
  const res = await next();
  return videoPart(request.headers.get('range'), res);
}

export async function videoPart(range, res) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(range || '');
  if (!m || res.status !== 200 || (m[1] === '' && m[2] === '')) return res;
  const buf = await res.arrayBuffer();
  const size = buf.byteLength;
  let a = m[1] === '' ? size - Number(m[2]) : Number(m[1]);
  let b = m[1] !== '' && m[2] !== '' ? Number(m[2]) : size - 1;
  a = Math.max(0, a); b = Math.min(b, size - 1);
  const headers = new Headers(res.headers);
  headers.set('accept-ranges', 'bytes');
  if (a > b) { headers.set('content-range', `bytes */${size}`); headers.delete('content-length'); return new Response(null, { status: 416, headers }); }
  headers.set('content-range', `bytes ${a}-${b}/${size}`);
  headers.set('content-length', String(b - a + 1));
  return new Response(buf.slice(a, b + 1), { status: 206, headers });
}
