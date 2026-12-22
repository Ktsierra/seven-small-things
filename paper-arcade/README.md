# Paper Arcade

**A games console whose cartridges are printed on paper.**

![Scanning a card with a webcam, playing it, then writing a new one](docs/demo.gif)

The square on each card isn't a link to a game. It *is* the game: code, graphics, sound and
rules, in 441 to 884 bytes. Print a card, hold it up to the camera, and it runs. No download, no
server, and it will still work when every website you know is gone.

There are eight cards in the box: a snake, a night-time racer, a moon lander, a shooter, a tower
stacker, a well full of bats, a brick-breaker and a mine full of falling rocks.
[Print them all on one sheet](docs/cards-to-print.png).

You can write your own in the browser. The card redraws itself as you type.

## Run it

No build step.

```bash
npm start
```

```bash
npm test
```

The camera needs `https://` or `localhost`. Without one, open a photo of a card instead.

On a phone, choose “Add to Home Screen” and it becomes an app that works in airplane mode. The games
are on the paper, so there's nothing left to download.

If you host it on a real site, the cards you print from there also carry its address, so
anybody's normal phone camera can open them straight into the game.

## The language

This is a complete game. It becomes 179 bytes.

```
title "Star Catcher"
sprite star "...X.... ..XXX... XXXXXXX. .XXXXX.. .XX.XX.. .X...X.. ........ ........"
sprite cart "X......X X......X XX....XX XXXXXXXX .XXXXXX. .XXXXXX. ..X..X.. .XX..XX."

var x = 60, sx = 30, sy = 0, speed = 1

start { x = 60  sy = 0  speed = 1 }

frame {
  if left  { x -= 2.5 }
  if right { x += 2.5 }
  x = min(max(x, 0), 120)

  sy += speed
  if sy > 108 and abs(sx - x) < 9 {
    score += 1  speed += 0.08
    beep 72 + score % 12, 5
    sy = -8  sx = rnd(120)
  }
  if sy > 124 { noise 20  shake 6  over }

  cls indigo
  for k = 0 to 20 { dot (k * 37) % 128, (k * 53 + time / 3) % 128, silver }
  rect 0, 124, 128, 4, green
  spr star, sx, sy, yellow
  spr cart, x, 116, white
  num score, 3, 3, white
}
```

The rest of it is on one card's worth of reference in the editor. Mistakes are explained in words:
`Line 4: I don't know “y”. Is it missing a “var y = 0” at the top?`

## How it works

| | |
|---|---|
| `lang.js` | The compiler: tokens, a recursive descent parser, constant folding, jumps that shrink to fit |
| `machine.js` | The console: a stack machine with 64 instructions, a 128 × 128 screen and 16 colours |
| `card.js` | Compression, a checksum, and turning bytes into QR-friendly text |
| `qr.js` | A QR encoder written from the standard, versions 1 to 40 |
| `print.js` | Draws the card. The machine plays the game for a moment and prints a screenshot in two inks |
| `sw.js` | Keeps the console itself on the device, so it works offline |
| `scanner.js` | Finds a card in the camera or a photo, in a worker, using [jsQR](https://github.com/cozmo/jsQR) |

**Making it small.** One byte pushes any number from 0 to 127, and the first sixteen variables get
their own one-byte instructions to read and write. Loops and ifs use one-byte jumps unless they
need more. Then the whole thing is deflated.

**Bytes in a QR code are awkward.** Most readers hand you text, and mangle anything else. QR codes
also have a compact mode for capital letters, digits and a few symbols: 5.5 bits each. Writing
every two bytes as three characters of base 43 lands almost exactly on that (43³ is just over
65,536), so it costs 3% more space than raw bytes and is safe to put in a web address.

**A card is a program from a stranger.** So nothing on it is ever run as JavaScript. The machine
has its own memory and screen, no way to reach anything else, and a budget per frame, so an endless
loop shows a message instead of freezing the page. Drawing is charged by how much it draws. The tests feed it 400 damaged and random cards.

**Does it scan?** The tests print every card and read it back. While building it, I also
"photographed" them with rotation, perspective, blur, noise and uneven light, and fed a video of a
wobbling card through a fake webcam. It was read in about a second.

**Small numbers.** Fractions take three bytes in steps of 1/256, so for a while `0.0009` quietly became
0 and the bugs in Swarm never fired a shot. Now a number that would lose more than 0.2% of itself is
written as a division, like 9 / 10000, picking whichever pair takes the fewest bytes.

**Are they any good?** Simple bots play each game to check the difficulty. They found that you
could sit on a ledge in the well forever, which is why there are now spikes. The bots react 130 to 230 ms
late, like people do.

MIT licensed. jsQR is Apache 2.0 (see `vendor/jsQR-LICENSE`).
