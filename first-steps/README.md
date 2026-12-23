# First Steps

**Draw something. It will learn to walk.**

![A purple creature is drawn, falls on its face, and then learns to trot](docs/demo.gif)

Draw a creature in crayon. Give it some googly eyes. Press *Wake it up*, and your scribble becomes
a soft body full of muscles, with no idea what to do with them. The first try is usually a
faceplant. A few hundred tries later it's trotting. Or cartwheeling. Or dragging itself along
by the neck, if you drew a giraffe.

Nothing is pre-trained. It learns from scratch in your browser, while you watch.

![Six moments from one walk](docs/strip.png)

Then try it on hills, on stairs, on ice or on the Moon. A link remembers both the drawing and
everything it learned.

**Race live.** Line up with whoever else is there, up to six creatures at a time. Yours keeps practising
while you wait, and whatever it knows when the race starts is what races. If nobody's around, creatures off
the leaderboard come along, labelled as records. *Race a friend* gives you a link to a private race.

![Five creatures race for eight seconds](docs/live.gif)

**Climb the leaderboard.** Every kind of ground has one for the week and one for all time. Once you've picked
a name, your place moves up by itself as your creature gets better.

**Or challenge somebody by link.** Send somebody that link. They press *Draw one to race it*, draw their own, let it
practise until it's fast enough, and race yours over eight seconds. Then they send theirs back.

![A dog and a worm race for eight seconds](docs/race.gif)

## Run it

No build step and no dependencies.

```bash
npm start
```

```bash
npm test
```

The leaderboards and live races need the server in `../online`. Without it (`<meta name="server">` is empty)
those buttons aren't there, and everything else works, with nothing sent anywhere.

## How it works

**1. A scribble becomes a body** (`js/body.js`). The strokes are scanned onto a fine grid and closed
shapes are filled in. A lattice of roughly 40 square cells is laid over the result. Each cell is a
piece of muscle and each corner is a point with weight. Thin legs that fall between two columns
get the better one, and only the largest connected piece is kept.

**2. The body moves** (`js/world.js`). It's position-based dynamics: springs along the sides and
diagonals of every cell, gravity, and friction that holds a foot until it's pushed harder than
it's pressed. A cell can stretch, squash and lean. Leaning is what swings a leg.

**3. Twenty-four numbers are the brain.** They describe smooth waves across the body: how much each
part stretches and leans, and when. The creature has no eyes that work and no sense of balance.
It's a rhythm, and the rhythm has to suit the body.

**4. It gets better** (`js/learn.js`). This is CMA-ES, an evolution strategy, written from the
paper. It keeps a cloud of guesses, tries a couple of dozen at a time across all your processor
cores, moves towards the ones that went furthest, and learns which numbers ought to change
together. If it gets stuck, it spreads out again around its best idea.

**5. The drawing comes too** (`js/actor.js`). Your picture is cut along the lattice, and each piece
is bent to follow its four corners. The crayon texture is procedural: many thin wobbly lines,
rubbed over a paper grain.

### Things worth knowing

- **Distance alone breeds monsters.** The fastest way for a tall animal to travel is often to fall
  over and flail. So lying down costs up to 45% of the score. The metres you see are always the
  real ones.
- **A shared creature must walk exactly the same on your friend's computer.** Browsers are allowed
  to disagree about `Math.sin`, and a tiny difference ruins a gait, so the simulation uses its
  own. A test caught another way to break this: thinning an outline twice removed one more point,
  which made a body that had never learned to walk.
- **Nobody can make up a score.** The server doesn't take your word for how far it went. It gets the drawing
  and the 24 numbers, builds the same body and runs the same eight seconds. Chromium, Firefox, WebKit and the
  server agree to the last bit, and a test holds a fingerprint of 120 walks to keep it so.
- **A race sends almost nothing.** Everybody gets the creatures and a starting time, and every page works out
  the race for itself.
- **Does it always work?** The tests build bodies from 150 random scribbles, throw wild brains at
  every borrowed creature in every world, and check that three quite different animals each learn
  to walk.

## Family tree

Karl Sims' [*Evolving Virtual Creatures*](https://www.karlsims.com/evolved-virtual-creatures.html) (1994) and Cheney, MacCurdy, Clune and
Lipson's soft robots, [*Unshackling Evolution*](https://dl.acm.org/doi/10.1145/2463372.2463404) (2013), are where this comes from. The learner is
Nikolaus Hansen's [CMA-ES](https://arxiv.org/abs/1604.00772).

MIT licensed.
