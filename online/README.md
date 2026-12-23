# The server behind four of the seven things

One Cloudflare Worker that serves the pages and makes them multiplayer:

- **First Steps** and **Unrideable**: live races, private races, and leaderboards nobody can cheat their way onto
- **The Long Line**: one endless drawing that everybody draws at once
- **Ugly Commits**: signing in with GitHub, and looking up a public profile

## Run it

On your own computer, with everything working except GitHub sign-in:

```bash
npm install
```

```bash
npm run dev
```

Online, on your own Cloudflare account. The free plan is enough to start with:

```bash
npm run deploy
```

### The pages somewhere else

The pages can live at Vercel while this Worker stays on Cloudflare. Then nobody types, or sees, the Worker's address:
visiting it leads to the pages, and signing in with GitHub goes through Vercel. The live connections of a race or the
drawing do go to the Worker directly, because Vercel doesn't pass those on, so the address isn't a secret either.

- `pages.txt` holds the address of the pages. With it, `put-online.mjs` in the folder above deploys both halves.
- `pages/worker.mjs` makes the Worker's settings for that, from the usual ones.
- `pages/make.mjs` makes the two files Vercel needs. Its build copies the pages from the Worker and checks each one
  (`pages/copy.mjs`), so deploy the Worker first.
- `pages/store.mjs` is only for places where wrangler can't send files along with the Worker. It puts them in a KV
  namespace instead.

`npm run build` puts the pages together from the project folders next to this one. The result is in `public/`,
so this folder also works by itself.

## How it works

**A race sends almost nothing.** An `Arena` (one Durable Object for each course) collects whoever lines up. When
the time comes it sends everybody the same list of drawings and a starting moment, and that's all. Every page
runs the whole race itself, and because the physics gives the same answer to the last bit in every browser,
everybody watches the same race. The object sleeps while it runs, which is what makes it nearly free.

**Scores aren't claims.** A page sends its drawing, never its score. The arena runs the same files the browser
runs (`src/games.js` imports them straight from `public/`) and writes down what it saw. A copied drawing is
recognised, and the ones we lend you don't count.

**Nobody races alone.** If few people line up, riders off the leaderboard come along, labelled as records. On
the very first day there aren't any, so our own do, labelled as ours. Nothing ever pretends to be a person.

**Sleeping with the door open.** Every connection uses WebSocket hibernation: thousands can stay open while the
object isn't running. Pings are answered without waking it.

## Settings

All optional. Set each with `npx wrangler secret put NAME`.

| Name | What for |
|---|---|
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | *Sign in with GitHub* in Ugly Commits. Without them the button isn't there |
| `ADMIN_KEY` | Removing things. Choose something long |

For the first two, register an app at GitHub, under Settings, Developer settings, OAuth apps. The callback URL
is `https://<your address>/api/github/callback`, with the address of the pages.

To take somebody off a leaderboard (`who` is in what `/api/arena/<game>/<course>` returns):

```bash
curl -X POST https://<your address>/api/arena/unrideable/muro -d '{"do":"erase","who":"...","key":"..."}'
```

## What is kept about people

A name they chose, the drawing they posted and when. A player is recognised by a random number their own browser
made up, and only a fingerprint of it is stored. Addresses are used to hold back floods, and the arenas don't
store them. Requests aren't logged.

## Tests

They run the real Worker in the real runtime:

```bash
npm test
```

MIT licensed.
