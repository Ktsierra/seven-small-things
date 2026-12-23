# Unrideable

**Draw a bicycle from memory. Then ride it.**

![A hand-drawn bicycle attempting a mountain stage](docs/demo.gif)

Everybody knows what a bicycle looks like, right up until they have to draw one.
Unrideable gives you two wheels and a blank sheet. You draw the frame, chain, saddle,
handlebars and pedals, then a small rider in a yellow jersey takes your drawing out on
one of six courses. Each one asks it a different question.

![The six courses](docs/courses.png)

| Course | The question | Who it's cruel to |
|---|---|---|
| **Stage 63** | Can it turn? | Anyone who joined the two wheels with a tube |
| **Il pavé** | Will the frame hold? | Frames without triangles |
| **Il muro** | Can it climb? | Heavy bicycles, because every tube has to go up too |
| **Le scale** | Can it take a beating? | Thin forks |
| **Il porto** | Can it fly? | Anything slow. There's water in the gaps |
| **La luna** | Can it land? | Tall ones. Everything takes three times as long to come down |

No bicycle is best at all of them. The famous mistake, a tube between both wheels, can't take a
corner to save its life, and it's one of the quickest down the stairs.

If you joined the two wheels with a tube, the front one can't steer and you go off the
mountain. If you forgot a triangle, the frame folds. If the chain goes round the wrong
wheel, it comes off at the first corner. None of these endings is scripted: the drawing
becomes a structure, and the structure is simulated.

Tomorrow's front page of *Il Pedale Rotto* reports what happened.

![Front page](docs/front-page.png)

## Run it

No build step and no dependencies.

```bash
npm start
```

Or serve the folder with anything (`python -m http.server`), then open it in a browser.
ES modules need `http://`, so double-clicking `index.html` won't work.

```bash
npm test
```

## How it works

**1. Reading the drawing** (`js/build.js`). Strokes are simplified, cut wherever they cross
or touch, and snapped to hubs, saddle and pedals to make a graph of joints and tubes. Small
gaps are closed, because a tube that stops 20 pixels short was obviously meant to touch.

**2. Working out what you built.** To decide whether it steers, the code climbs from the front
hub along the straightest path (the steering column) and checks that nothing ties the hub
to the rest of the frame except through that column.

**3. Riding it** (`js/physics.js`). Position-based dynamics, 1200 substeps per second. Each
tube is a string of particles with stretch and bending constraints. Three things that took
a while to get right:

- *Bending can't be a distance constraint.* The usual trick (tie every second particle
  together) has zero stiffness when the tube is straight, so every frame sagged like rope.
  The constraint here measures the sideways offset of the middle particle instead.
- *Yielding has to be implicit.* Steel at its yield point has moved about 0.01 units.
  Nudging the rest shape from the last frame's load overshoots that by 10x and the bike explodes.
  Instead, each constraint has a maximum force, and whatever it couldn't resist becomes its
  new shape. That gives real plastic hinges.
- *Loads are measured in rider weights.* With real units the numbers sort themselves:
  a triangulated frame carries a bending load of about 0.35, a normal diamond frame 0.9 and
  a frame with no triangles 2.2. The yield limit sits above that and the rest follows.

**4. Is it fair?** A correct bicycle drawn with a shaky hand should be rewarded. A Monte Carlo
test moves every point of a proper bike by up to 12 units each way (the wheels are 164 across) and
rides 30 of them. At least 24 have to finish, and none may stop before halfway.

## Racing

**Live.** *Race live* puts you on the start line with whoever else is there, up to eight at a time. If nobody
is, riders off the leaderboard keep you company, and they're labelled as records. *Race a friend* gives you a
link to a private start line.

![Three people's bicycles on the cobbles](docs/live.gif)

**On the leaderboard.** Every course has one for the week and one for all time. The server never believes a
score. It takes your drawing, rides it, and writes down what happened.

**By link.** Open somebody's link, press *Draw my own and race it*, and their bicycle rides along
as a ghost. The physics always gives the same ride for the same drawing, so what you race is exactly what
they rode.

![Their pale ghost goes off the cliff at the hairpin](docs/race.gif)

Bicycles are shared as links. The whole drawing fits in about 80 characters after the `#`.
You always ride the packed version, so whoever opens your link gets exactly your ride.

**How eight people see the same race when nothing is sent during it.** The server sends the drawings and a
starting time, and then every page rides all of them itself. That only works if every browser gets the same
answer to the last bit, and `Math.sin` and `Math.hypot` are allowed to differ. So the physics (`js/exact.js`)
is made of plus, minus, times, divide and square root, which are exact by standard. Chromium, Firefox, WebKit
and the server agree on where every rider ends up to all 16 digits, and a test holds a fingerprint of
24 rides so it stays that way.

**Fast enough for eight.** The inner loop runs 1,200 times a second per rider. Moving its numbers from objects
into flat arrays made it five times faster, about 1% of one core for each bicycle.

**Handlebars matter.** The wind takes more from a rider sitting bolt upright, so two bicycles that both
finish don't finish together.

The leaderboards and races need the server in `../online`. Without it (`<meta name="server">` is empty) those
buttons aren't there, and the rest of the game is.

## Credit where due

- Rebecca Lawson, [*The science of cycology: Failures to understand how everyday objects
  work*](https://link.springer.com/article/10.3758/BF03195929), Memory & Cognition 34(8), 2006.
  She asked non-cyclists to draw bicycles. 44% got the chain wrong.
- Gianluca Gimini's *Velocipedia*, which rendered people's impossible bicycles beautifully.
- [Velocipede](https://wiz.jock.pl/experiments/velocipede/) is a different take on the same idea:
  tap five parts into place and get one of nine endings.

MIT licensed.
