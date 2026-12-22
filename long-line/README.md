# The Long Line

**One line, drawn by everybody, one person at a time.**

![Joining the queue, drawing a waving person, and the next one drawing a cat](docs/demo.gif)

There is only one line. You join a queue, you get ten seconds and a little ink, and you start
exactly where the last stranger stopped. Whatever you draw has to leave the line further along
than you found it. Then it's somebody else's turn, for ever.

You can watch it live, scroll back along it, or replay the whole thing from the start.

*(In the recording above, the other people are the robots from the load test.)*

## Run it

One binary, with the page inside it. It keeps the line in a text file.

```bash
go run .
```

Then open <http://localhost:8080>. To fill the room with robots, in another terminal:

```bash
go run ./cmd/crowd -draw 3 -watch 200 -for 60s
```

(On a Mac, start the server with `go run . -proxied` first. macOS won't lend the robots separate
addresses.)

With Docker:

```bash
docker build -t longline . && docker run -p 8080:8080 -v longline:/data longline
```

The image is 7 MB. Behind a proxy, add `-proxied` so people are told apart by their real address.

## How it works

```
browser ──WebSocket──▶ reader ─┐                         ┌─▶ writer ──▶ browser
browser ──WebSocket──▶ reader ─┼─▶ hub (one goroutine) ──┼─▶ writer ──▶ browser
browser ──WebSocket──▶ reader ─┘          │              └─▶ writer ──▶ browser
                                          ▼
                                   line.jsonl (append, fsync)
```

**One goroutine owns the state.** Whose turn it is, the queue and who's watching all live in the
hub, and all news reaches it through one channel. There's nothing to lock and nothing to race.

**Clients aren't trusted.** A browser sends steps, and `Pen` turns them into a legal piece of line:
within the paper, within the ink, never too far back. The browser runs the same rules so your own
drawing appears instantly, but only the server's version is kept. A test throws 500 rounds of
absurd input at it.

**Nobody can hold up the line.** If you don't start in time, you're skipped, and that was your turn.
If you close the tab halfway through, your bit is kept as it is. The next turn goes to whoever has
waited longest since their last one, so ten open tabs don't get you ten turns.

**Nothing is lost.** The line is an append-only log and every bit is on disk before anyone is told
it exists. A write cut short by a crash is trimmed when the server starts again, and one cut short
by a full disk is undone on the spot. If the server is
stopped while someone is drawing, their bit is saved first, and browsers reconnect by themselves.

**Slow readers can't slow everyone down.** Each message is encoded once and handed to everybody
through their own buffer. If a buffer fills up, that connection is dropped.

**Something nasty can be removed.** A continuous line can't have a piece deleted, so instead a bit
is *straightened* into a plain stroke between the same two points:

```bash
curl -X POST -H "Authorization: Bearer $LONGLINE_ADMIN" localhost:8080/admin/straighten/1207
```

Set `LONGLINE_ADMIN` before you start the server, or this is switched off.

## How many people can watch?

Measured with `cmd/crowd`, with the server and all of the clients sharing one 4-core machine:

| Watching | Lost | Stroke to screen, median | 99% within | Server memory |
|---:|---:|---:|---:|---:|
| 1,000 | 0 | 34 ms | 59 ms | 69 MB |
| 5,000 | 0 | 96 ms | 162 ms | 300 MB |
| 15,000 | 0 | 265 ms | 477 ms | 857 MB |

Strokes are sent on every 50 ms, and a little less often as the crowd grows. That halved the
processor time at 5,000 people and cut the slowest deliveries at 15,000.

## Without a server

The page also works as plain files. Then the line is kept in your browser, and only you add to it.

## Thanks

People have been continuing each other's lines for a long time, on paper and in art schools.
[Constant Lineation](https://itp.nyu.edu/shows/winter2018/constant-lineation/) at NYU did it in 2018.

MIT licensed.
