// The question for GitHub about the person who's signed in, and what to make of the answer.
// The server and the terminal version ask it. The page never does.
import { DAY, first, tally } from './data.js';
const later = (d, k) => new Date(Date.parse(d) + k * DAY).toISOString().slice(0, 10);

/** In two halves, because GitHub answers for a year at most and a sweater is a few days longer. They overlap a little, so that no day is cut in two. */
export const question = end => {
  const from = first(end), half = later(from, 184), days = (a, b) => `contributionsCollection(from: "${a}T00:00:00Z", to: "${b}T23:59:59Z") { hasAnyRestrictedContributions contributionCalendar { weeks { contributionDays { date contributionCount } } } }`;
  return `query { viewer { login a: ${days(from, later(half, 2))} b: ${days(half, end)} } }`;
};
/** Who it is, the count for each day, and whether private work is known to be in there. */
export function answer(json) {
  const v = json?.data?.viewer; if (!v?.login || !v.a || !v.b) throw new Error('no answer'); const n = new Map();
  for (const c of [v.a, v.b]) for (const w of c.contributionCalendar.weeks) for (const d of w.contributionDays) n.set(d.date, Math.max(n.get(d.date) || 0, d.contributionCount));
  return { who: v.login, counts: tally(n), shared: v.a.hasAnyRestrictedContributions || v.b.hasAnyRestrictedContributions };
}
