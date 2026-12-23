// What the server knows about each game: its courses, and how to run one entry on one of them.
// It runs the very same files the pages do. Their sums come out identical everywhere, so a
// score is never something a browser claims, only something the server has seen happen.
import { pack, unpack as bicycle } from '../public/unrideable/js/share.js';
import { SAMPLES } from '../public/unrideable/js/samples.js';
import { Ride } from '../public/unrideable/js/physics.js';
import { COURSES } from '../public/unrideable/js/stage.js';
import { pack as packed, unpack as creature } from '../public/first-steps/js/share.js';
import { ZOO } from '../public/first-steps/js/zoo.js';
import { CREATURES } from './house.js';
import { buildBody } from '../public/first-steps/js/body.js';
import { attempt, WORLDS, LIFE } from '../public/first-steps/js/world.js';

// a creature's link says which ground, then its eyes, its drawing, and at the end what it learned. The drawing is what makes it somebody's
const drawn = code => { const p = code.split('-'), g = p.indexOf('g'); return p.slice(3 + +p[2], g < 0 ? undefined : g).join('-'); };

export const GAMES = {
  unrideable: {
    tidy: code => { const d = bicycle(code); return d && pack(d); }, design: code => code, ours: new Set(Object.values(SAMPLES).map(pack)),          // the ones you can borrow: fine to race, not yours to post
    house: () => Object.values(SAMPLES).map(s => [s.name, pack(s)]),
    courses: Object.keys(COURSES), seconds: 75, lanes: 8, longest: 6000,
    /** Finishing beats not finishing, then the clock decides. */
    run(code, course) {
      const d = bicycle(code); if (!d || !d.frame.length) return null;
      // working out a ride takes as long as the bicycle has parts, and everybody on this course waits for it
      if (d.frame.length > 40 || d.chain.length > 20 || [...d.frame, ...d.chain].reduce((n, s) => n + s.length, 0) > 220) return null;
      const ride = new Ride(d, course); if (ride.links.length + ride.bends.length > 320) return null;
      while (!ride.over) ride.step(); const r = ride.result; if (r.metres < 1) return null;
      return { metres: Math.floor(r.metres * 100) / 100, time: Math.round(r.time * 100) / 100, won: r.won, score: r.won ? 100000 - r.time : r.metres };
    },
  },
  'first-steps': {
    tidy: code => { const c = creature(code); return c && packed(c); }, design: drawn, ours: new Set(Object.values(ZOO).map(z => drawn(packed(z)))),
    house: course => CREATURES[course],
    courses: Object.keys(WORLDS), seconds: LIFE, lanes: 6, longest: 6000,
    run(code, course) {
      const c = creature(code); if (!c?.genes) return null; const body = buildBody(c.strokes); if (!body) return null;
      const { far } = attempt(body, c.genes, course); if (!(far > 0.05)) return null;
      return { metres: Math.floor(far * 100) / 100, time: LIFE, won: false, score: far };
    },
  },
};
