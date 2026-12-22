# topfeeder

**A process monitor where every process is a fish.**

![Hooking Slack and sending the shark after ffmpeg](docs/demo.gif)

It's a real, working `top`. The fish are your actual processes.

| In the tank | On your computer |
|---|---|
| A fish | A process. Same program, same species, and they school together |
| Its size | Memory. Every doubling makes it longer by the same amount |
| Its speed, and its bubbles | CPU. If it glows red, it's using about a whole core or more |
| The water level | How full your memory is |
| Greener water | A busy CPU |
| Specks | Processes under 5 MB |
| Skeletons | Zombies |

Some animals are special. Shells are shells. Python is an eel. `cargo`, `rustc` and friends are crabs.
Docker is a whale, Node is a jellyfish that looks small and takes up a lot of water, and
`init` is a very old turtle.

To quit a process politely, choose its fish and press `k`. A hook comes down, and the
process gets a `SIGTERM` when the fish bites. Some slip the hook. For those, press `K`.
That's the shark.

Both ask first.

## Install

With [Rust](https://rustup.rs):

```bash
cargo install --path .
```

Try it without touching anything real. There's a version that runs in the browser too: open
`web/site/index.html`.


```bash
topfeeder --demo
```

It needs a terminal with 24-bit colour: Windows Terminal, iTerm2, Ghostty, kitty, WezTerm,
Alacritty or the one in VS Code. macOS Terminal gets a 256-colour version.

On Windows there is no polite way to ask a process to quit, so the hook and the shark do the
same thing there. The app says so before you confirm.

## Keys

| Key | |
|---|---|
| `tab`, arrows, click | Choose a fish |
| `/` | Find by name |
| `k` | Hook it: ask it to quit |
| `K` | Send the shark: end it now |
| `l`, `s` | Show the list, change its sorting |
| `f` | Feed them |
| `n`, `space`, `q` | Names, pause, quit |

`topfeeder --list` prints a plain table for scripts. `--help` has the rest.

## How it works

No TUI framework, just [sysinfo](https://crates.io/crates/sysinfo) for the process table and
[crossterm](https://crates.io/crates/crossterm) for input. The binary is under 1 MB.

- **Pixels.** Each character cell holds four samples. For every cell, `canvas.rs` tries the
  seven quadrant and half-block glyphs and keeps the one that, with two colours, gets closest.
  Only cells that visibly changed are sent.
- **Creatures.** There are no sprites. Each species in `fish.rs` is a function from a point on
  its body to a colour, so an 8 MB fish and an 8 GB fish are the same maths at different sizes.
  Colours and stripes come from a hash of the program's name, so Slack is always pink.
- **Behaviour.** Schools follow their own drifting destination, keep their distance and flee
  from the shark. If everyone at full size would fill the tank, everyone shrinks.
- **Safety.** `tank.rs` never touches a process. It only reports "the hook reached 4312", and
  the main loop acts on it. That's also what makes it testable: one test sends the shark after
  five different animals and checks none of them can outrun it.

- **Only ever the right process.** Operating systems hand out process numbers again. If your target
  quits while the shark is on its way and a stranger gets its number, a plain `kill` hits the
  stranger. Here a process is its number *and* its start time, checked again right before acting.
  There's a test that forces the reuse.
- **In the browser.** The tank knows nothing about terminals or operating systems, so the same code
  compiles to WebAssembly (`web/`, 215 KB, no bindings generator). The page reads the finished
  character cells out of memory and draws them. Rebuild it with `tools/build-web.sh`.

Drawing takes about 5% of one core at 24 frames per second.

The recordings here are made by the program itself, with no screen capture:

```bash
topfeeder --demo --record 112x32 25 "9:tab 10:k 11:y" | python3 tools/render.py frames/
```

MIT licensed.
