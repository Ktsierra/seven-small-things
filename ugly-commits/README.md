# Ugly Commits

**Your year in git, knitted into an ugly Christmas sweater.**

![A sweater knits itself row by row, then changes wool](docs/demo.gif)

Every motif on it is real data:

- **Twelve trees**, one a month. Busier months grow taller, and the best one gets the star
- **The squares** across the chest are the days, just like on your GitHub profile
- **Seven reindeer**, one a weekday. The red nose is your busiest
- **A stripe on the sleeve** for every day of your longest streak
- **Snowflakes** for how much of the year had commits in it

The care label has the rest. *Longest streak, 12 days. Do not stretch any further.*

You can save it as a picture, as a seven-second **video** of it being knitted, or as a **knitting chart** you could really knit from: 108 stitches by
146 rows, with symbols and a key.

## Get yours

On the page, type your GitHub name, or paste the output of one `git log` command. Pasted dates never
leave the page.

Or from a terminal, for every repository in a folder, private ones too:

```bash
node bin/ugly-commits.js ~/code
```

That prints the sweater right there in colour, then opens it in wool. `--help` has the options.

![The sweater in a terminal](docs/terminal.png)

To run the page yourself:

```bash
npm start
```

```bash
npm test
```

No dependencies, no build step.

## How it works

| | |
|---|---|
| `js/data.js` | Reads dates out of whatever you paste, adds up the year, and packs it into a link |
| `js/chart.js` | Turns the numbers into a knitting pattern: a grid of yarn colours |
| `js/wool.js` | Draws one stitch: two plump strands, twisted plies and stray hairs, in 10 colours and 13 shades |
| `js/sweater.js` | Knits about 20,000 of them, with folds, ribbing, sleeves and a collar |
| `js/label.js` | The care label |
| `js/paper.js` | The picture, the video and the knitting chart |
| `bin/ugly-commits.js` | The terminal version. It uses the same pattern |

**Folds without a 3D engine.** Every stitch asks "how much light is there here?" of a function that
adds up a few soft bumps: creases from the shoulders, a dip under the arms, ribbing pulling in. The
answer picks one of 13 ready-made shades. The sweater draws in about a tenth of a second, and at any
size, so the saved picture has every hair in it.

**The whole year fits in a link.** One character a day, with quiet stretches squeezed. There's no
server and nothing is stored.

**`git log --since` loses commits.** It stops at the first old commit it meets, so if your history
isn't in order, everything behind that is gone. A test with a backdated commit caught it. The
terminal version reads all the dates and does its own filtering. It also counts a commit once if
you have several clones.

Public contributions come from
[github-contributions-api](https://github.com/grubersjoe/github-contributions-api) by Jonathan
Gruber. GitHub has no public address for them.

MIT licensed.
