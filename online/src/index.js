// The front door. Everything interesting happens in the two Durable Objects.
import { Arena } from './arena.js';
import { GAMES } from './games.js';
import { Sheet } from './sheet.js';
import { calendar, signIn, signedIn, mine } from './github.js';
export { Arena, Sheet };

const text = (status, body) => new Response(body, { status, headers: { 'content-type': 'text/plain; charset=utf-8' } });

export default {
  async fetch(request, env) {
    const url = new URL(request.url), [, api, what, ...rest] = url.pathname.split('/');
    // if the pages live somewhere else, that's where people belong. Only the copying (pages/copy.mjs) gets the files from here
    if (api !== 'api') return env.PAGES && !request.headers.has('x-copying') ? Response.redirect(new URL(url.pathname + url.search, env.PAGES).href, 302) : env.ASSETS.fetch(request);
    if (what === 'arena') {                                    // /api/arena/<game>/<course>[/<private room>]
      const [game, course, room = ''] = rest;
      if (!GAMES[game]?.courses.includes(course) || (room && !/^[a-z0-9]{4,20}$/.test(room))) return text(404, 'No such course.');
      return env.ARENA.getByName([game, course, room].filter(Boolean).join(':')).fetch(request);
    }
    if (what === 'sheet') return env.SHEET.getByName('main').fetch(request);
    if (what === 'github') {
      if (rest[0] === 'login') return signIn(request, env);
      if (rest[0] === 'callback') return signedIn(request, env);
      if (rest[0] === 'me') return mine(request, env);
      if (rest[0] === 'user' && rest[1]) return calendar(request, env, rest[1]);
    }
    return text(404, 'Nothing here.');
  },
};
