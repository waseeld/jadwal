// Cloudflare Access in front of the owner's pages (/api/stats). Access checks the owner's email at
// Cloudflare's edge and adds a signed token (a JWT) to the request; this checks that token again, so
// the page stays closed even if the Access application is missing or set up wrong.
// Needs two settings on the Pages project:
//   ACCESS_TEAM_DOMAIN  e.g. "myteam.cloudflareaccess.com" (Zero Trust > Settings > Custom pages / team domain)
//   ACCESS_AUD          the Access application's "Application Audience (AUD) Tag" (several: comma separated)
// Without them the page is closed to everyone.

const CERTS_TTL = 60 * 60 * 1000;
const certs = new Map(); // team -> { at, keys }

const b64url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)), (c) => c.charCodeAt(0));
const part = (s) => JSON.parse(new TextDecoder().decode(b64url(s)));

async function keysOf(team, now) {
  const hit = certs.get(team);
  if (hit && now - hit.at < CERTS_TTL) return hit.keys;
  const r = await fetch(`https://${team}/cdn-cgi/access/certs`);
  if (!r.ok) throw new Error('access certs ' + r.status);
  const { keys = [] } = await r.json();
  certs.set(team, { at: now, keys });
  return keys;
}
export function resetAccessCerts() { certs.clear(); }

const TEAM_RE = /^[a-z0-9-]+\.cloudflareaccess\.com$/;

// The email of the signed-in owner, or null.
export async function accessUser(request, env, now = Date.now()) {
  const team = String(env?.ACCESS_TEAM_DOMAIN || '').trim().replace(/^https:\/\//, '').replace(/\/$/, '');
  // One AUD tag, or several separated by commas (one per Access application in front of the site).
  const wanted = String(env?.ACCESS_AUD || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!TEAM_RE.test(team) || !wanted.length) return null;
  const token = request.headers.get('cf-access-jwt-assertion') || '';
  const bits = token.split('.');
  if (bits.length !== 3) return null;
  try {
    const head = part(bits[0]);
    const claims = part(bits[1]);
    if (head.alg !== 'RS256' || !head.kid) return null;
    const jwk = (await keysOf(team, now)).find((k) => k.kid === head.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64url(bits[2]), new TextEncoder().encode(bits[0] + '.' + bits[1]));
    if (!ok) return null;
    const auds = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    const sec = now / 1000;
    if (!auds.some((a) => wanted.includes(a)) || claims.iss !== `https://${team}` || !(claims.exp > sec) || (claims.nbf && claims.nbf > sec + 60)) return null;
    return typeof claims.email === 'string' ? claims.email : 'owner';
  } catch (e) {
    console.error('access check failed', e);
    return null;
  }
}
