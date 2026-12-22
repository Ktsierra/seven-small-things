# Nameville

**A snow globe with a town built from your name.**

![A snow globe being shaken](docs/demo.gif)

Type a name. Every letter becomes a building: A is a chalet, H is two towers with a
bridge, I is a lighthouse, O is a clock tower that shows your actual local time, X is a
windmill. Snow settles on the roofs, a small train goes round and round, and the brass
plaque on the base tells you the population.

Drag the globe and the snow swirls. Throw it about, or shake your phone, and you get a
blizzard. Wind up the music box and it plays a tune made from the letters.

The name lives in the link (`#merry-christmas-mum`), so sending someone their own town is
just sending a URL.

**Or send it as a video.** Type *Merry Christmas Mum*, press *Save a video*, and you get a short film: the
globe is shaken, the snow comes down, and her own tune plays. It's recorded in the browser, so nothing is
uploaded. [Here's one](docs/greeting.mp4).

![The whole alphabet](docs/alphabet.png)

## Run it

No build step. three.js is in `vendor/`, so it works offline.

```bash
npm start
```

```bash
npm test
```

## How it works

**The alphabet is data, the architecture is derived.** Each letter in `js/letters.js` is just
an outline, plus which roof ornaments it gets. Everything else is worked out from the shape:
windows go wherever a storey of wall is wide enough, the ground-floor opening nearest the
middle becomes the front door, and every stretch of outline that faces the sky gets a drift of
snow. That's why 36 buildings look like they belong to the same town.

**Every letter counts.** Up to four words get a row each. Beyond that, short words share one, split so
that the longest row is as short as it can be. Accents come off, and Greek and Cyrillic names are
spelled out the way passports do it.

**The town always fits.** `js/layout.js` finds the largest size at which every row of letters
clears the glass. Long names get narrow plots, so their houses grow taller, Amsterdam style.
Greetings with several words step up a hillside. The tests check that even
`WWWWWWWWWWWW` doesn't poke through.

**Glass.** The scene inside is rendered to a texture first. The ball is a shader that looks
that texture up with bent coordinates: hardly at all in the middle, strongly at the rim, and by
slightly different amounts for red, green and blue. The lamplight glow comes from the same
texture's mipmaps, so there's no separate bloom pass.

**Snow.** 4,200 flakes ride a fake liquid with two moods: it keeps rotating after you stop
turning the globe, and it stays turbulent for a while after a shake. The turbulence is built from
[ABC flows](https://en.wikipedia.org/wiki/Arnold%E2%80%93Beltrami%E2%80%93Childress_flow). These are
their own curl, up to a constant, so fading the potential out towards the glass gives a
velocity field in closed form that has no divergence (flakes don't clump) and runs along the
wall instead of into it. Flakes land on a height map of the town, which is why there's snow on
the roofs and not inside the houses.

**Speed.** Everything that doesn't move is baked into two meshes. A town takes about 100 ms
to build and is around 25,000 triangles for a first name, 70,000 for a long greeting.

three.js is MIT licensed (see `vendor/three-LICENSE`). So is this.
