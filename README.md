# Seven small things

**Seven things to play with in a browser. [Go and play](https://seven-small-things.vercel.app)**

| | |
|---|---|
| [![A knitted sweater](hub/ugly-commits.jpg)](https://seven-small-things.vercel.app/ugly-commits/) | **[Ugly Commits](ugly-commits)**<br>Your year of commits, knitted into an ugly Christmas sweater. Type a GitHub name. Every motif is real data, and every stitch is drawn in canvas |
| [![A crayon creature walking](hub/first-steps.jpg)](https://seven-small-things.vercel.app/first-steps/) | **[First Steps](first-steps)**<br>Draw a creature and watch it learn to walk, then race everybody else's. Soft-body physics and an evolution strategy (CMA-ES), running in your browser |
| [![A snow globe](hub/nameville.jpg)](https://seven-small-things.vercel.app/nameville/) | **[Nameville](nameville)**<br>A snow globe with a town built from your name. three.js and custom shaders |
| [![A printed game card](hub/paper-arcade.jpg)](https://seven-small-things.vercel.app/paper-arcade/) | **[Paper Arcade](paper-arcade)**<br>Video games printed on paper. The QR code is the whole game, with a language, a compiler and a virtual machine to match |
| [![A hand-drawn bicycle](hub/unrideable.jpg)](https://seven-small-things.vercel.app/unrideable/) | **[Unrideable](unrideable)**<br>Draw a bicycle from memory, then race it on six courses against whoever is there. The frame you drew bends, folds and falls apart |
| [![An aquarium of processes](hub/topfeeder.jpg)](https://seven-small-things.vercel.app/topfeeder/) | **[topfeeder](topfeeder)**<br>A process monitor for the terminal where every process is a fish. Rust, and the page runs the same program as WebAssembly |
| [![One endless line drawing](hub/long-line.jpg)](https://seven-small-things.vercel.app/long-line/) | **[The Long Line](long-line)**<br>One endless drawing that everybody draws at once. Every line starts on another line, so any of them can be followed home |

The races, the leaderboards and the shared drawing run on [one small server](online). A page never sends it a
score, only a drawing, and the server runs the race itself. That works because the physics gives the same answer
to the last bit in Chromium, Firefox and WebKit.

No frameworks and no build step: apart from topfeeder, which is Rust, each page is the plain files you see in its folder.

## Run it

Everything, with its own server, at <http://localhost:8787>:

```bash
cd online && npm install && npm run dev
```

Only the pages, without races or leaderboards: `node serve.mjs` or `python3 serve.py`.

Each project has a README of its own, and tests: `npm test` in its folder, or `cargo test` for topfeeder.

## How it gets online

Every push to `main` is tested, and if that passes it goes live: the server to Cloudflare Workers, the pages to
Vercel ([the workflow](.github/workflows/main.yml)). To put up your own, change the addresses in the workflow and
add two secrets, `CLOUDFLARE_API_TOKEN` and `VERCEL_TOKEN`.

[MIT licensed](LICENSE).
