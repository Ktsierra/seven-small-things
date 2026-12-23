// Reads a finished ride like a sports desk would.
const pick = (list, seed) => list[Math.abs(Math.round(seed * 97)) % list.length];

// what the paper says about finishing, and about the question each course asks
const DONE = {
  stage: m => `All ${m} metres, one hairpin and one jump. Drawn from memory, which almost nobody can do.`, pave: m => `${m} metres of cobbles in the rain. The frame held. The rider’s teeth are being checked.`, muro: () => 'Over the wall and past the chapel, where most people turn round. It climbs.', scale: () => 'Three flights of stairs, all of them down. Nothing fell off that was needed.',
  porto: () => 'Three gaps, three landings, no water. The ferries have been told they can stay home.', luna: () => 'Up, a long wait, and down again. Four times. The crowd held its breath, as it has to.',
};

export function verdict(ride) {
  const r = ride.report, res = ride.result, m = Math.floor(res.metres), did = k => res.events.some(e => e.what === k);
  const tubes = ride.report.tubes;
  const slow = res.cause === 'broom' || res.cause === 'stopped', bent = ride.maxBend > 0.3 || (slow && ride.drag > 1.5);        // a frame can sag at its corners without any tube bending
  let head, sub;
  const noChain = r.drive === 'none';

  if (!tubes) { head = ['Where is the bicycle?']; sub = 'Two wheels were delivered to the start line. Nobody had thought to join them.'; }
  else if (res.won) {
    if (r.direct === 'front') { head = ['Rides like it’s 1863']; sub = 'Pedals bolted straight to the front wheel. No chain, no gears, no shame. It finished.'; }
    else if (bent) { head = ['Bent, but it rides', 'Arrives as a different shape']; sub = `All ${m} metres completed on a frame that changed its mind along the way.`; }
    else { head = { stage: ['It rides', 'An actual bicycle'], pave: ['Survives the cobbles', 'Shaken, not broken'], muro: ['Over the wall', 'It climbs'], scale: ['Takes the stairs'], porto: ['Clears the harbour', 'It flies'], luna: ['One giant leap'] }[ride.course.id]; sub = DONE[ride.course.id](m); }
  }
  else if (res.cause === 'water') { head = ['Bicycle goes for a swim', 'Falls short of the ferry']; sub = `The gap was a little wider than the jump. After ${m} metres the harbour took over.`; }
  else if (res.cause === 'cliff') {
    if (r.steer.why === 'no-bars' || r.steer.why === 'bars-loose') { head = ['No handlebars, no road', 'Steers by hoping']; sub = 'The hairpin asked for a left turn. Nothing on this bicycle was able to help.'; }
    else if (r.steer.why === 'bars-on-frame') { head = ['Handlebars turn nothing']; sub = 'They were attached to the frame instead of the front wheel. A fine place to rest your hands on the way down.'; }
    else if (r.steer.ok) { head = ['Chained to the wrong wheel']; sub = 'A chain around both wheels means the front one can never turn. Neither, therefore, could the rider.'; }
    else { head = ['Bicycle declines to turn', 'Goes straight. Mountain doesn’t.']; sub = 'A tube runs from the front wheel to the rest of the frame, so the front wheel can’t swivel. The hairpin did not wait.'; }
  }
  else if (!ride.report.wheelsJoined) { head = ['Front half leaves first', 'Arrives in two parts']; sub = 'Nothing connected the front wheel to the back one. They wished each other well.'; }
  else if (res.cause === 'folded' || res.cause === 'grounded' || (res.cause === 'split' && bent)) { head = ['Folds like a deckchair', 'Bicycle lies down']; sub = `The frame gave way after ${m} metres. A few triangles would have held it up.`; }
  else if (res.cause === 'split') { head = ['The front half left first']; sub = `The wheels went their separate ways after ${m} metres.`; }
  else if (res.cause === 'thrown' || res.cause === 'over' || res.cause === 'head') {
    if (did('no-saddle')) { head = ['Nowhere to sit', 'Rider stands down']; sub = `No saddle, so the rider perched on a tube. That lasted ${m} metres.`; }
    else if (did('no-hands')) { head = ['Look, no hands', 'Nothing to hold on to']; sub = `Without handlebars the rider held on by willpower alone. It ran out after ${m} metres.`; }
    else { head = ['Rider and bicycle part ways', 'Rider arrives first']; sub = `They were together for ${m} metres. The bicycle is keeping the wheels.`; }
  }
  else {
    if (did('chain-off')) { head = ['Drops chain, then hope']; sub = 'The chain drove the front wheel. When the front wheel turned at the hairpin, the chain came off.'; }
    else if (noChain && !ride.drawing.pedals) { head = ['Nothing to push']; sub = `No pedals. The bicycle rolled down the start ramp, coasted ${m} metres and sat there.`; }
    else if (noChain) { head = ['Runs out of hill', 'Pedals purely decorative']; sub = `The pedals weren’t connected to a wheel. After ${m} metres of coasting, physics sent the bill.`; }
    else if (!r.pedals && ride.drawing.pedals) { head = ['Leaves its pedals behind', 'Pedals stay home']; sub = `They were floating next to the bicycle, not joined to it. It coasted ${m} metres without them.`; }
    else if (did('pedals-too-far')) { head = ['Feet can’t find the pedals']; sub = 'The pedals were drawn somewhere over there. The rider’s legs were not.'; }
    else if (bent) { head = ['Sags, scrapes, stops']; sub = `The frame bent until something dragged. ${m} metres.`; }
    else if (res.cause === 'broom') { const steep = ride.course.id === 'muro'; head = steep && r.drive !== 'none' ? ['The wall wins', 'Too heavy for the hill'] : ['Swept up by the broom wagon', 'Slower than walking']; sub = steep && r.drive !== 'none' ? `It ran out of legs after ${m} metres. Every tube weighs something, and this one had to carry them all uphill.` : `After ${m} metres it was going slower than the people watching. The broom wagon collects those.`; }
    else { head = ['Comes to a stop']; sub = `${m} metres, and then no more metres.`; }
  }

  const mark = (ok, good, bad) => ({ ok, text: ok ? good : bad });
  const checks = [
    mark(r.wheelsJoined && !bent, 'Frame held together', !tubes ? 'No frame at all' : !r.wheelsJoined ? 'Wheels not joined' : 'Frame bent out of shape'),
    mark(r.steer.ok && r.drive !== 'both', 'Front wheel can steer', { 'no-fork': 'Nothing holds the front wheel', 'no-bars': 'No handlebars', 'bars-loose': 'Handlebars not attached', 'bars-on-frame': 'Bars fixed to the frame', welded: 'Front wheel locked in place' }[r.steer.why] || 'Chain locks the front wheel'),
    mark((r.drive === 'rear' && r.pedals) || (r.direct && r.drive !== 'none'), r.direct ? 'Pedals drive the axle' : 'Chain drives the back wheel',
      !ride.drawing.pedals ? 'No pedals' : !r.pedals ? 'Pedals not attached' : r.drive === 'front' ? 'Chain on the front wheel' : r.drive === 'both' ? 'Chain on both wheels' : r.chain.length ? 'Chain misses something' : 'No chain'),
    mark(r.saddle, 'Somewhere to sit', 'No saddle'),
  ];
  const chainWrong = r.pedals && r.drive !== 'rear' && !r.direct;
  const note = chainWrong
    ? 'You’re in good company. When Rebecca Lawson asked non-cyclists to draw a bicycle in 2006, 44% got the chain wrong.'
    : !r.steer.ok && tubes ? 'It’s a famous mistake. People asked to draw a bicycle often join the two wheels directly, which makes it impossible to steer.'
    : res.won ? 'Most people can’t do this. Send it to someone who owns a bicycle and is sure they know what one looks like.'
    : 'Everyone is sure they know what a bicycle looks like. Send this to someone and find out.';
  const seed = res.metres + tubes;
  return { head: pick(head, seed), sub, checks, note, metres: m, score: checks.filter(c => c.ok).length };
}
