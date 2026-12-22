// The care label. The jokes change, the numbers don't.
import { MONTHS, WEEKDAYS } from './data.js';
import { day } from './chart.js';
const ICON = {
  tub: '<path d="M2 8l3 15h20l3-15M2 8c3 3 5-2 8.500s5 3 8.500 0 5-2 8.500 0"/>'.replace(/8\.500/g, '8.5 '), hand: '<path d="M2 8l3 15h20l3-15M4 11h22"/><path d="M10 17c3-3 7-3 10 0"/>',
  iron: '<path d="M3 21h24l-4-12H12M3 21c0-6 4-9 9-9h10"/><path d="M12 17h.01M17 17h.01"/>', noiron: '<path d="M3 21h24l-4-12H12M3 21c0-6 4-9 9-9h10M4 3l22 22M26 3L4 25"/>',
  dry: '<path d="M4 3h22v21H4z"/><circle cx="15" cy="13.500" r="7"/>'.replace('.500', '.5'), nodry: '<path d="M4 3h22v21H4zM4 3l22 21M26 3L4 24"/><circle cx="15" cy="13.5" r="7"/>', bleach: '<path d="M15 3l12 20H3z"/>', nobleach: '<path d="M15 3l12 20H3zM5 3l20 21M25 3L5 24"/>', flat: '<path d="M4 3h22v21H4zM9 13.500h12"/>'.replace('.500', '.5'),
};
ICON.tub = '<path d="M2 8l3 15h20l3-15M2 8q3.300 4 6.500 0t6.500 0 6.500 0 6.500 0"/>'.replace(/00\b/g, '');
const s = (n, w) => `${n.toLocaleString('en')} ${w}${n === 1 ? '' : 's'}`;
export const size = n => (n < 100 ? 'XS' : n < 300 ? 'S' : n < 800 ? 'M' : n < 1600 ? 'L' : n < 3200 ? 'XL' : 'XXL');

export function care(y) {
  if (!y.total) return [['flat', 'No commits at all. The warmest thing here is the hanger.']];
  const l = [['tub', `${s(y.total, 'commit')}. Size ${size(y.total)}. Wash separately.`]];
  l.push(['iron', `${s(y.best.n, 'commit')} on ${day(y.best.date)}. ${y.best.n >= 15 ? 'Still hot.' : 'Warm iron.'}`]);
  l.push(['nobleach', `Longest streak, ${s(y.streak.n, 'day')}. ${y.streak.n >= 10 ? 'Do not stretch any further.' : 'Will stretch.'}`]);
  const w = Math.round(y.weekend * 100); l.push([w >= 12 ? 'nodry' : 'dry', w >= 12 ? `${w}% knitted at weekends. Let it rest.` : `${w ? `Only ${w}%` : 'Nothing'} knitted at weekends. Dries nicely.`]);
  const low = y.months[y.lowMonth]; l.push(['flat', `${low ? `Just ${s(low, 'commit')}` : 'Nothing'} in ${MONTHS[y.lowMonth]}. Dry flat, by a pool.`]);
  return l;
}
export function label(y, el) {
  const h = document.createElement('h2'), ul = document.createElement('ul'); h.textContent = y.who ? `${y.who}, ${y.end.slice(0, 4)}` : y.total ? `100% commits, ${y.end.slice(0, 4)}` : '0% commits';
  for (const [i, t] of care(y)) { const li = document.createElement('li'), p = document.createElement('span'); li.innerHTML = `<svg viewBox="0 0 30 26" aria-hidden="true">${ICON[i]}</svg>`; p.textContent = t; li.append(p); ul.append(li); }
  el.replaceChildren(h, ul);
}
export { WEEKDAYS };
