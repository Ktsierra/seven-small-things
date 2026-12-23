# The Long Line

**One endless sheet, everybody drawing at once. Every line starts on another line.**

![Four browsers draw on the same sheet, then one line is followed home](docs/demo.gif)

There is one sheet of paper and it goes on in every direction. Press on any line and draw. Press on
the paper and you move. The only rule is that a new line has to start on a line that's already there,
so however many strangers draw, it stays one drawing, and it all began with one dot.

- **Somebody else's line grows while they draw it.** If they're out of sight, an arrow at the edge
  takes you there.
- **Every line knows its way home.** Pick one, press “Follow it home”, and the lines it hangs on light
  up one after the other, all the way back to the first dot.
- **Watch it grow** plays everything in view from the first line on. Or the whole sheet.
- Your pen holds a little ink and refills by itself. Everybody gets the same.

*(In the recording, the other people are three more browsers in a local test, and the drawing part is
sped up a bit more than twice.)*

## Run it

The page is plain files, no build:

```bash
npx serve web
```

That's **your own sheet**. It starts with the same opening drawing, keeps your lines in this browser,
and says so. It never pretends that anybody else is there.

**The live sheet** needs the server, one Cloudflare Worker in the `online` project next to this one:

```bash
cd ../online && npm install && npm run build && npm run dev
```

Then open <http://localhost:8787/long-line/web/> in two windows. The switch between the two is one
line in `web/index.html`: `<meta name="server" content="">` is your own sheet, `"/"` or a full address
is a live one.

`npm test` checks the rules. The server's own tests, and robots to fill the sheet with, are in
`online/test`.

## Keys

Arrow keys move, `+` and `-` zoom, `H` goes home. `Space` tells you about the line in the middle.
`Enter` starts a line there, the arrow keys draw it, `Enter` lifts the pen.

## How it works

```
your pen ──steps, 11 times a second──▶ one Durable Object ──▶ everybody whose view it touches
   │                                    the same rules.js          (one message with all that's new)
   └─▶ your screen, at once                    │
                                               ▼
                             SQLite: a square of paper, 64 lines to a row
```

**The browser and the server run the same rules.** `web/rules.js` decides what a pen may do: start on
a line, use no more ink than it has, stay on the paper. Your browser uses it to draw without waiting.
The server uses it to decide what's real, and believes nobody. If they disagree, your line quietly
becomes the server's.

**Starting on a line that isn't finished.** Two people can build on each other while both pens are
still down. So a line has its number from the first press, not from the last. The number also says
which square of the sheet it's in, so any line can be found without an index. And if everything
crashes before the lower line is finished, the server has already written down as much of it as its
children need.

**The server sleeps, with everybody still connected.** A Durable Object that's asleep costs nothing,
but a single timer keeps it awake. So there is none. Steps go out to everybody when the next message
from anybody comes in, and a browser that stops moving its pen sends one empty message to push the
last steps through. What the server has to remember about you, even a half-drawn line, travels with
your connection. There's a test that holds a pen still until the server falls asleep, and then draws on.

**Drawing a lot of lines.** Lines are painted once, onto see-through tiles, at exactly the zoom you're
looking from. After that only the tiles move. From further away the server sends simpler lines and
leaves out what would be smaller than a pixel. The surprise was that a canvas only takes notes while
you draw, and does the work later, when nobody is timing it. A budget in milliseconds let single
frames take 300 ms. A budget in lines fixed it.

**Smooth lines, sharp corners.** A line is kept as few points and drawn as a curve through them, which
made the roof of every house look melted. A bend in a round line is either gentle or short. So the
angle times the length tells them apart: small means round, large means somebody wanted a corner.

**The opening drawing is grown.** The pictures are written down in `tools/book.mjs`, each as one line
without lifting the pen. `npm run seed` lets them grow from the first dot like a plant: every picture
looks for a free place close to home, the kite up in the sky and the octopus down in the sea, and a
line finds its way there through the empty paper without crossing anything.

**The paper has no plan either.** Its colours are worked out from the position, so everybody sees the
same, and “the blue corner next to the giraffe” is a real place.

## How much does it take?

`online/test/crowd-sheet.mjs`, with the server and all the clients on one 4-core machine:

| Drawing | Watching | Steps to screen, median | 99% within | Messages out |
|---:|---:|---:|---:|---:|
| 10 | 50 | 59 ms | 98 ms | 530 a second |
| 50 | 300 | 71 ms | 134 ms | 4,100 a second |
| 50 | 1,000 | 150 ms | 367 ms | 4,000 a second |

Nobody was dropped and nobody missed a step. The first version fell over at 800 people: it told
everybody about every finished line separately. Now all news of a moment goes into one message, and
the bigger the crowd, the less often it's sent.

A sheet of 20,000 lines is about 2 MB. Seen from far away it arrives as 1 MB in a third of a second.
Moving over it while 50 people draw stays at 60 frames a second, even without a graphics card. Zooming
all the way out drops a few.

On Cloudflare's free plan a finished line costs two rows of the 100,000 you can write in a day, and
the sheet stops at 40,000 lines a day so the rest has room. A robot that never takes a break makes
about 450 lines an hour, so that's roughly **90 hours of drawing a day**: ten people for nine hours, or
fifty for almost two. After that it says so, and looking around still works.

## When somebody draws something rude

They will. Everybody can report a line. You see the reports if you set a secret called `ADMIN_KEY` on
the server and open the page once with `#key=` and your key at the end of the address. The key is kept
in that browser, taken out of the address right away and never part of a link. Then you can fly to
what was reported, erase a line, or erase everything from that person, who can't draw again until the
next day. What others built on an erased line stays. You can also download the whole sheet.

**What is kept about people:** lines, and when they were drawn. No accounts, no cookies, no names. The
server turns the address you come from into a salted hash, which can't be turned back, and gives it a
random number that is stored with your lines. That's how “everything from this person” works. The hash
is deleted two weeks after you last drew. Reporting stores only which line it was.

## Thanks

People have been continuing each other's lines for a long time, on paper and in art schools.
[Constant Lineation](https://itp.nyu.edu/shows/winter2018/constant-lineation/) at NYU did it in 2018.

MIT licensed.
