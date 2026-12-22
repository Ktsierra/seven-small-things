// Command crowd fills the room: lots of people watching, a few robots drawing.
// It reports how long a stroke takes to reach everybody.
//
//	go run ./cmd/crowd -watch 5000 -draw 5 -for 30s
//	go run ./cmd/crowd -draw 3 -bits 60        # just draw sixty doodles
package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"math/rand"
	"net"
	"net/http"
	"os"
	"sort"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/coder/websocket"
)

type msg struct {
	T    string `json:"t"`
	P    []int  `json:"p"`
	N    int    `json:"n"`
	End  struct{ X, Y int }
	Here int `json:"here"`
}

var (
	sent    sync.Map // the first step of a batch, which is made unique, to when it left
	delays  = make(chan time.Duration, 1<<20)
	got     atomic.Int64
	lost    atomic.Int64
	bits    atomic.Int64
	endY    atomic.Int64
	started = time.Now()
)

func main() {
	url := flag.String("url", "ws://127.0.0.1:8080/live", "the server")
	watch := flag.Int("watch", 0, "people watching")
	draw := flag.Int("draw", 3, "robots drawing")
	want := flag.Int("bits", 0, "stop after this many bits")
	dur := flag.Duration("for", 0, "stop after this long")
	pace := flag.Duration("pace", 45*time.Millisecond, "time between batches of strokes")
	doodles := flag.String("doodles", "web/doodles.json", "what to draw")
	flag.Parse()
	raw, err := os.ReadFile(*doodles)
	check(err)
	var book map[string][]int
	check(json.Unmarshal(raw, &book))
	var pages [][]int
	for _, p := range book {
		pages = append(pages, p)
	}

	ctx, cancel := context.WithCancel(context.Background())
	if *dur > 0 {
		time.AfterFunc(*dur, cancel)
	}
	var in sync.WaitGroup
	gate := make(chan struct{}, 200)
	t0 := time.Now()
	for i := 0; i < *watch; i++ {
		in.Add(1)
		gate <- struct{}{}
		go func() { defer func() { <-gate }(); watcher(ctx, *url, i, &in) }()
	}
	in.Wait()
	if *watch > 0 {
		fmt.Printf("%d watching after %s, %d could not get in\n", *watch-int(lost.Load()), time.Since(t0).Round(time.Millisecond), lost.Load())
	}
	for i := 0; i < *draw; i++ {
		go robot(ctx, *url, i, pages, *pace)
	}
	for ctx.Err() == nil && (*want == 0 || bits.Load() < int64(*want)) {
		time.Sleep(50 * time.Millisecond)
	}
	cancel()
	time.Sleep(200 * time.Millisecond)
	report(*watch)
}

// each connection comes from its own loopback address, like real people do
// Every robot needs an address of its own, because the server shares turns and limits open
// pages by address. Linux and Windows let us use all of 127.x.x.x for that. macOS doesn't,
// so there the header has to do, and the server has to be started with -proxied.
func dial(ctx context.Context, url string, i int) (*websocket.Conn, error) {
	ip := net.IPv4(127, 1+byte(i>>16), byte(i>>8), 1+byte(i)%250)
	d := net.Dialer{Timeout: 10 * time.Second}
	if l, err := net.ListenTCP("tcp", &net.TCPAddr{IP: ip}); err == nil {
		l.Close()
		d.LocalAddr = &net.TCPAddr{IP: ip}
	}
	c, _, err := websocket.Dial(ctx, url, &websocket.DialOptions{
		HTTPClient: &http.Client{Transport: &http.Transport{DialContext: d.DialContext}},
		HTTPHeader: http.Header{"X-Forwarded-For": {ip.String()}},
	})
	if err == nil {
		c.SetReadLimit(1 << 20)
	}
	return c, err
}

func watcher(ctx context.Context, url string, i int, in *sync.WaitGroup) {
	c, err := dial(ctx, url, i)
	in.Done()
	if err != nil {
		lost.Add(1)
		return
	}
	go func() {
		for {
			_, b, err := c.Read(ctx)
			if err != nil {
				if ctx.Err() == nil {
					lost.Add(1)
				}
				return
			}
			now := time.Now()
			got.Add(1)
			if s := string(b); strings.Contains(s, `"t":"pts"`) {
				var m msg
				if json.Unmarshal(b, &m) == nil && len(m.P) > 1 {
					if t, ok := sent.Load([2]int{m.P[0], m.P[1]}); ok {
						select {
						case delays <- now.Sub(t.(time.Time)):
						default:
						}
					}
				}
			}
		}
	}()
}

func robot(ctx context.Context, url string, i int, pages [][]int, pace time.Duration) {
	c, err := dial(ctx, url, 1<<17+i)
	check(err)
	say := func(m any) { b, _ := json.Marshal(m); _ = c.Write(ctx, websocket.MessageText, b) }
	say(map[string]string{"t": "join"})
	y := 500
	for {
		_, b, err := c.Read(ctx)
		if err != nil {
			return
		}
		var m msg
		_ = json.Unmarshal(b, &m)
		switch m.T {
		case "hi":
			y = m.End.Y
		case "pts":
			for k := 1; k < len(m.P); k += 2 {
				y += m.P[k]
			}
		case "yours":
			bits.Add(1)
			say(map[string]string{"t": "join"})
		case "go":
			p := append([]int(nil), pages[rand.Intn(len(pages))]...)
			if (y > 720 || y < 300) && len(p) > 4 { // drift back towards the middle first
				p = append([]int{70, (500 - y) / 2, 40, (500 - y) / 4}, p...)
			}
			go func() { // keep listening while drawing, or the server thinks we've gone
				for k := 0; k < len(p); k += 8 {
					q := p[k:min(k+8, len(p))]
					sent.Store([2]int{q[0], q[1]}, time.Now())
					say(map[string]any{"t": "pts", "p": q})
					time.Sleep(pace)
				}
				say(map[string]string{"t": "done"})
			}()
		}
	}
}

func report(watch int) {
	close(delays)
	var d []time.Duration
	for x := range delays {
		if x < 2*time.Second { // the same step can turn up again much later in another doodle
			d = append(d, x)
		}
	}
	fmt.Printf("%d bits drawn, %d messages delivered, %d connections lost\n", bits.Load(), got.Load(), lost.Load())
	if len(d) > 0 {
		sort.Slice(d, func(i, j int) bool { return d[i] < d[j] })
		at := func(p float64) time.Duration { return d[int(p*float64(len(d)-1))].Round(100 * time.Microsecond) }
		fmt.Printf("stroke to screen: half within %s, 95%% within %s, 99%% within %s, slowest %s (%d samples)\n", at(.5), at(.95), at(.99), at(1), len(d))
	}
}

func check(err error) {
	if err != nil {
		fmt.Fprintln(os.Stderr, "crowd:", err)
		os.Exit(1)
	}
}
