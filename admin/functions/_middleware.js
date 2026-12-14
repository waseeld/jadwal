// Every request to the dashboard (its page, code and numbers) must carry a good Cloudflare Access
// token for the owner (lib/access.js checks it again here, so the site stays closed even if the
// Access application is missing or set up wrong). Anything else gets a plain 404.
import { accessUser } from '../../lib/access.js';

const CSP = "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

export async function onRequest({ request, env, next }) {
  if (!(await accessUser(request, env))) {
    return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
  }
  const res = await next();
  const out = new Response(res.body, res);
  out.headers.set('cache-control', 'no-store');
  out.headers.set('x-robots-tag', 'noindex, nofollow');
  out.headers.set('referrer-policy', 'no-referrer');
  out.headers.set('x-content-type-options', 'nosniff');
  out.headers.set('content-security-policy', CSP);
  return out;
}
