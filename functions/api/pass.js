// POST /api/pass { anon, token }: the browser solved Cloudflare Turnstile (invisible) and gets a
// signed pass for its random browser id, good for 12 hours. /api/sections and /api/events save
// only writes that carry a good pass (see lib/guard.js). While the TURNSTILE_SECRET secret is not
// set, the check is off and the answer is { pass: '' }.
import { ANON_RE } from '../../lib/db.js';
import { allowed, clientIp, makePass, turnstileOn, verifyTurnstile } from '../../lib/guard.js';

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export async function onRequestPost({ request, env }) {
  if (!turnstileOn(env)) return json({ pass: '', off: true });
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return json({ error: 'refused' }, 403);
  const text = await request.text();
  if (text.length > 4096) return json({ error: 'refused' }, 413);
  let body;
  try { body = JSON.parse(text); } catch { return json({ error: 'refused' }, 400); }
  const anon = typeof body?.anon === 'string' && ANON_RE.test(body.anon) ? body.anon : '';
  if (!anon) return json({ error: 'refused' }, 400);
  if (!allowed('pass', request, anon)) return json({ error: 'refused' }, 429);
  if (!(await verifyTurnstile(env.TURNSTILE_SECRET, body.token, clientIp(request)))) return json({ error: 'refused' }, 403);
  return json(await makePass(env.TURNSTILE_SECRET, anon));
}
