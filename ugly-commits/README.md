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

Press **Knit my commits** on the page. There are three ways:

- **Sign in with GitHub.** Counts your private work too. Our server asks GitHub how much you did each day, gives
  the permission back, and keeps nothing. Only there if the page has [a server](#with-a-server)
- **Type your GitHub name.** Counts what's public on your profile. Only the name is sent
- **Give it your projects folder.** Drop it anywhere on the page, or choose it. It finds every git repository in
  there and counts your commits, in your browser. Nothing is sent. Not in Safari, which hides `.git` folders from
  pages, and not on phones

There's a version for the terminal, too. On its own it uses the account you're signed in to in GitHub's
[`gh`](https://cli.github.com) tool, or else the repositories in the folder you're in. Or name a folder:

```bash
node bin/ugly-commits.js ~/code
```

It prints the sweater right there in colour, then opens it in wool. `--help` has the options. `gh` normally can't
see private work, and it says so when that's the case.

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
| `js/data.js` | Adds up the year, and packs it into a link |
| `js/git.js` | Finds the repositories in a folder, works out which commits are yours, and counts them |
| `js/pack.js` | Reads git's own files: loose objects, packs and reftables, SHA-1 and SHA-256 |
| `js/github.js` | The question for GitHub about whoever is signed in |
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

**The whole year fits in a link.** One character a day, with quiet stretches squeezed. That's how a year
gets back from signing in, too, so there's nothing to store.

**Git without git.** The page reads `.git` folders itself. Packs can be bigger than memory, so it looks up where a
commit starts and reads only around there: a megabyte out of a 1.3 GB pack. Which commits are yours? Git keeps a
log of every move you make, on your computer only, and it has your email in it. If there's no such log, the page
asks which name is yours. The tests build awkward repositories and compare every day with `git log`.

**`git log --since` loses commits.** It stops at the first old commit it meets, so if your history
isn't in order, everything behind that is gone. A test with a backdated commit caught it. The
terminal version reads all the dates and does its own filtering. The page walks back until it has seen
20,000 old commits in a row. Both count a commit once if you have several clones.

## With a server

`<meta name="server" content="">` in `index.html` says where the server is. Empty means none, and then public
contributions come from [github-contributions-api](https://github.com/grubersjoe/github-contributions-api)
by Jonathan Gruber. With one, they come from GitHub's own profile page, and people can sign in. It has to answer
these:

| | |
|---|---|
| `GET /api/github/me` | `{ "signIn": true }` if signing in is set up |
| `GET /api/github/login?day=2026-12-22` | Goes to GitHub, and comes back to the page with the year in the link |
| `GET /api/github/user/<name>` | `{ "days": { "2026-12-22": 11 } }`, or `{ "error": "a sentence" }` |

Signing in asks for `read:user`. GitHub [counts private work](https://docs.github.com/en/graphql/reference/users)
only with that one.

MIT licensed.
