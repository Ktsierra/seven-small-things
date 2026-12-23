// Ugly Commits' two questions for GitHub: what's on a public profile, and, for somebody who signs in, their own year.
// Nothing is stored. The year goes back to the page inside the address, after a #, which browsers never send anywhere.
import { year, pack, today } from '../public/ugly-commits/js/data.js';
import { question, answer } from '../public/ugly-commits/js/github.js';

const PAGE = '/ugly-commits/', COOKIE = '__Host-ugly', NAME = 'ugly-commits';
// PAGES is set when the pages live somewhere else, at an address that passes /api/github on to this Worker
const web = env => env.GITHUB_WEB || 'https://github.com', api = env => env.GITHUB_API || 'https://api.github.com';   // the tests bring their own
const ready = env => !!(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET), soon = () => AbortSignal.timeout(10000);
// the page can also live somewhere else and only ask here, and all of this is public
const json = (status, body, age = 0) => Response.json(body, { status, headers: { 'access-control-allow-origin': '*', 'cache-control': age ? `public, max-age=${Math.min(age, 600)}, s-maxage=${age}` : 'no-store' } });

// ---------------------------------------------------------------- anybody's public year
/** The squares on a profile. The colour only says "a lot", so the count comes from the text beside it: "11 contributions on December 22nd." Null if there are no squares. */
export function squares(html) {
  const get = (tag, k) => { const m = tag.match(new RegExp(`(?:^|\\s)${k}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i')); return m ? m[1] ?? m[2] : undefined; };
  const said = new Map(), days = {}; let n = 0; for (const [, tag, body] of html.matchAll(/<tool-tip\b([^>]*)>([^<]*)/gi)) said.set(get(tag, 'for'), body);
  for (const [, tag] of html.matchAll(/<(?:td|rect)\b([^>]*)>/gi)) {
    const date = get(tag, 'data-date'); if (!/^\d{4}-\d\d-\d\d$/.test(date)) continue; n++;
    const m = (get(tag, 'data-count') ?? said.get(get(tag, 'id')) ?? '').match(/^\s*(\d[\d,.]*)/), k = m ? +m[1].replace(/\D/g, '') : 0;
    if (!k && +get(tag, 'data-level') > 0) throw new Error('a busy day without a number'); if (k) days[date] = k;       // better no sweater than a wrong one
  }
  return n ? days : null;
}

/** GET /api/github/user/<name>: { days: { "2026-12-22": 11 } }, or { error: "a sentence" }. */
export async function calendar(request, env, raw) {
  if (request.method !== 'GET') return json(405, { error: 'Only looking is allowed.' });
  let who = ''; try { who = decodeURIComponent(raw); } catch {} if (!/^[A-Za-z0-9-]{1,39}$/.test(who)) return json(400, { error: 'That doesn’t look like a GitHub name.' });
  const key = new URL(`/api/github/user/${who.toLowerCase()}`, request.url).href, had = await caches.default.match(key); if (had) return new Response(had.body, had);
  let out; try {
    const r = await fetch(`${web(env)}/users/${who}/contributions`, { signal: soon(), cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': 3600, 404: 300, '500-599': 0 } }, headers: { accept: 'text/html', 'accept-language': 'en', 'user-agent': NAME, 'x-requested-with': 'XMLHttpRequest' } });
    if (r.status === 404) out = json(404, { error: `GitHub doesn’t know anybody called ${who}.` }, 300);
    else { if (!r.ok) throw new Error('GitHub said ' + r.status); const days = squares(await r.text()); out = days ? json(200, { days }, 3600) : json(404, { error: `GitHub isn’t showing any contributions for ${who}.` }, 300); }
  } catch (e) { console.warn(e.message); return json(502, { error: 'GitHub isn’t answering. Try again in a minute.' }); }
  await caches.default.put(key, out.clone()); return out;
}

// ---------------------------------------------------------------- signing in
const secret = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/[+/=]/g, c => ({ '+': '-', '/': '_' }[c] || ''));
const hashed = async s => btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))))).replace(/[+/=]/g, c => ({ '+': '-', '/': '_' }[c] || ''));
const go = (to, cookie) => new Response(null, { status: 302, headers: { location: to, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'set-cookie': `${COOKIE}=${cookie || ''}; Path=/; Max-Age=${cookie ? 600 : 0}; HttpOnly; Secure; SameSite=Lax` } });
/** Back to the page, which has a sentence for each of these: off, no, late, down, none. */
const back = (env, rest) => (env.PAGES ? new URL(PAGE + rest, env.PAGES).href : PAGE + rest), sorry = (env, why) => go(back(env, `?sorry=${why}`));
const callback = (env, request) => new URL('/api/github/callback', env.PAGES || request.url).href;

/** GET /api/github/me: whether signing in is set up here. */
export const mine = async (request, env) => json(200, { signIn: ready(env) }, 300);

/** GET /api/github/login?day=2026-12-22: off to GitHub, with the day it is where you are. */
export async function signIn(request, env) {
  if (!ready(env)) return sorry(env, 'off'); const day = new URL(request.url).searchParams.get('day') || '', near = Math.abs(Date.parse(day) - Date.now()) < 3 * 864e5 && /^\d{4}-\d\d-\d\d$/.test(day), state = secret(), proof = secret();
  // read:user, because "contributions in private and internal repositories are only included with the optional read:user scope"
  // (docs.github.com/en/graphql/reference/users). It's the smallest one that does
  return go(`${web(env)}/login/oauth/authorize?` + new URLSearchParams({ client_id: env.GITHUB_CLIENT_ID, redirect_uri: callback(env, request), scope: 'read:user', state, code_challenge: await hashed(proof), code_challenge_method: 'S256' }), `${state}.${proof}.${near ? day : today()}`);
}

/** GET /api/github/callback: GitHub sends people back here. */
export async function signedIn(request, env) {
  if (!ready(env)) return sorry(env, 'off'); const q = new URL(request.url).searchParams, [state, proof, day] = (request.headers.get('cookie') || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]*)`))?.[1].split('.') || [];
  if (q.get('error')) return sorry(env, q.get('error') === 'access_denied' ? 'no' : 'down');
  if (!state || q.get('state') !== state || !q.get('code')) return sorry(env, 'late');           // ten minutes have gone, or it's somebody else's link
  try {
    const r = await fetch(`${web(env)}/login/oauth/access_token`, { method: 'POST', signal: soon(), headers: { accept: 'application/json', 'content-type': 'application/json', 'user-agent': NAME }, body: JSON.stringify({ client_id: env.GITHUB_CLIENT_ID, client_secret: env.GITHUB_CLIENT_SECRET, code: q.get('code'), redirect_uri: callback(env, request), code_verifier: proof }) });
    if (!r.ok) throw new Error('no token: ' + r.status); const { access_token: token, error } = await r.json(); if (error === 'bad_verification_code') return sorry(env, 'late'); if (!token) throw new Error('no token: ' + error);
    let me, done; try { me = await ask(env, token, day); } finally { done = await giveBack(env, token); }
    const y = year(me.counts, day, me.who); if (!y.total) return sorry(env, 'none');
    return go(back(env, `?mine${done ? '' : '&kept'}#${pack(y)}`));
  } catch (e) { console.warn(e.message); return sorry(env, 'down'); }
}
async function ask(env, token, day) {
  const r = await fetch(`${api(env)}/graphql`, { method: 'POST', signal: soon(), headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', 'user-agent': NAME }, body: JSON.stringify({ query: question(day) }) });
  if (!r.ok) throw new Error('no calendar: ' + r.status); return answer(await r.json());
}
/** Ends the permission itself, and every token with it, so nothing is left in the person's GitHub settings either. */
async function giveBack(env, token) {
  for (const what of ['grant', 'token', 'grant']) try {
    const r = await fetch(`${api(env)}/applications/${env.GITHUB_CLIENT_ID}/${what}`, { method: 'DELETE', signal: AbortSignal.timeout(5000), headers: { authorization: 'Basic ' + btoa(`${env.GITHUB_CLIENT_ID}:${env.GITHUB_CLIENT_SECRET}`), accept: 'application/vnd.github+json', 'content-type': 'application/json', 'user-agent': NAME }, body: JSON.stringify({ access_token: token }) });
    if (r.status === 204) return true;
  } catch {}
  console.warn('GitHub did not take the permission back'); return false;
}
