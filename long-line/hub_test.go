package main

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"
)

var quick = Rules{PenDown: 250 * time.Millisecond, Draw: 300 * time.Millisecond, Rest: 30 * time.Millisecond, Tick: 5 * time.Millisecond}

type world struct {
	t    *testing.T
	url  string
	line *Line
	s    *Server
}

func open(t *testing.T) *world {
	l, err := Open(filepath.Join(t.TempDir(), "line.jsonl"))
	if err != nil {
		t.Fatal(err)
	}
	log := slog.New(slog.NewTextHandler(io.Discard, nil))
	h := NewHub(l, quick, log)
	stop, stopped := make(chan struct{}), make(chan struct{})
	go func() { h.Run(stop); close(stopped) }()
	s := &Server{line: l, hub: h, log: log, admin: "secret", perAddr: 20, conns: map[string]int{}}
	srv := httptest.NewServer(s.Routes())
	t.Cleanup(func() { srv.CloseClientConnections(); close(stop); <-stopped; srv.Close(); l.Close() })
	return &world{t, srv.URL, l, s}
}

type client struct {
	t *testing.T
	c *websocket.Conn
}

func (w *world) join() *client {
	c, _, err := websocket.Dial(context.Background(), strings.Replace(w.url, "http", "ws", 1)+"/live", nil)
	if err != nil {
		w.t.Fatal(err)
	}
	w.t.Cleanup(func() { c.CloseNow() })
	k := &client{w.t, c}
	k.until("hi")
	return k
}
func (c *client) say(m any) {
	b, _ := json.Marshal(m)
	if err := c.c.Write(context.Background(), websocket.MessageText, b); err != nil {
		c.t.Fatal(err)
	}
}
func (c *client) until(kind string) map[string]any {
	c.t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	for {
		_, b, err := c.c.Read(ctx)
		if err != nil {
			c.t.Fatalf("waiting for %q: %v", kind, err)
		}
		var m map[string]any
		json.Unmarshal(b, &m)
		if m["t"] == kind {
			return m
		}
	}
}

type say = map[string]any

func TestOnePersonDrawsAndEveryoneSees(t *testing.T) {
	w := open(t)
	a, b := w.join(), w.join()
	a.say(say{"t": "join"})
	a.until("go")
	a.say(say{"t": "pts", "p": []int{50, 20, 50, -20}})
	if p := b.until("pts")["p"].([]any); len(p) != 4 || p[0].(float64) != 50 {
		t.Fatalf("saw %v", p)
	}
	a.say(say{"t": "done"})
	if n := b.until("end")["n"].(float64); n != 1 {
		t.Fatal("wrong number", n)
	}
	if n := a.until("yours")["n"].(float64); n != 1 {
		t.Fatal("wrong number", n)
	}
	if _, end, _ := w.line.Now(); end.X != 100 {
		t.Fatalf("line ends at %v", end)
	}
}

func TestTurnsAreTakenInOrder(t *testing.T) {
	w := open(t)
	a, b, c := w.join(), w.join(), w.join()
	a.say(say{"t": "join"})
	a.until("go")
	b.say(say{"t": "join"})
	b.until("place")
	c.say(say{"t": "join"})
	if c.until("place")["place"].(float64) != 2 {
		t.Fatal("should be second")
	}
	b.say(say{"t": "pts", "p": []int{500, 0}}) // out of turn: ignored
	a.say(say{"t": "pts", "p": []int{70, 0}})
	a.say(say{"t": "done"})
	b.until("go")
	b.say(say{"t": "pts", "p": []int{80, 0}})
	b.say(say{"t": "done"})
	c.until("go")
	if n, end, _ := w.line.Now(); n != 2 || end.X != 150 {
		t.Fatalf("%d bits ending at %v", n, end)
	}
}

func TestNobodyCanHoldUpTheLine(t *testing.T) {
	w := open(t)
	a, b, c := w.join(), w.join(), w.join()
	a.say(say{"t": "join"})
	a.until("go") // and then does nothing
	b.say(say{"t": "join"})
	b.until("skip")
	b.until("go")
	b.say(say{"t": "pts", "p": []int{70, 0}}) // starts, never finishes
	c.say(say{"t": "join"})
	if c.until("end")["n"].(float64) != 1 {
		t.Fatal("b's bit should be saved when time runs out")
	}
	c.until("go")
	c.say(say{"t": "pts", "p": []int{70, 0}})
	time.Sleep(20 * time.Millisecond)
	c.c.CloseNow() // walks away mid-drawing
	if a.until("end")["n"].(float64) != 1 || a.until("end")["n"].(float64) != 2 {
		t.Fatal("c's bit should be kept")
	}
}

func TestLatecomersSeeTheBitInProgress(t *testing.T) {
	w := open(t)
	a := w.join()
	a.say(say{"t": "join"})
	a.until("go")
	a.say(say{"t": "pts", "p": []int{40, 5, 40, 5}})
	a.until("pts")
	c, _, _ := websocket.Dial(context.Background(), strings.Replace(w.url, "http", "ws", 1)+"/live", nil)
	defer c.CloseNow()
	if hi := (&client{t, c}).until("hi"); len(hi["live"].([]any)) != 4 {
		t.Fatalf("missed the start: %v", hi)
	}
}

func TestFloodsAndNonsenseAreCutOff(t *testing.T) {
	w := open(t)
	for _, junk := range []string{"not json", `{"t":"pts","p":"x"}`} {
		c := w.join()
		c.c.Write(context.Background(), websocket.MessageText, []byte(junk))
		for {
			if _, _, err := c.c.Read(context.Background()); err != nil {
				break
			}
		}
	}
	c := w.join()
	for i := 0; i < 500; i++ {
		if c.c.Write(context.Background(), websocket.MessageText, []byte(`{"t":"join"}`)) != nil {
			return
		}
	}
	for {
		if _, _, err := c.c.Read(context.Background()); err != nil {
			if websocket.CloseStatus(err) != websocket.StatusPolicyViolation {
				t.Log("closed with", err)
			}
			return
		}
	}
}

func TestStraighteningNeedsTheSecret(t *testing.T) {
	w := open(t)
	w.line.Add([]int{30, 200, 30, -200, 30, 50}, time.Now())
	a := w.join()
	post := func(token string) int {
		r, _ := http.NewRequest("POST", w.url+"/admin/straighten/1", nil)
		r.Header.Set("Authorization", "Bearer "+token)
		res, err := http.DefaultClient.Do(r)
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		return res.StatusCode
	}
	if post("guess") != 403 || post("") != 403 {
		t.Fatal("let a stranger in")
	}
	if post("secret") != 200 {
		t.Fatal("kept the owner out")
	}
	a.until("fixed")
	if c, _ := chunk(w.line, 0); len(c.Bits[0].P) != 2 || c.Bits[0].P[0] != 90 || c.Bits[0].P[1] != 50 {
		t.Fatalf("not straight: %v", c.Bits[0].P)
	}
}

func TestStraighteningReachesPeopleWithACachedCopy(t *testing.T) {
	w := open(t)
	for i := 0; i < ChunkSize+5; i++ {
		w.line.Add([]int{30, 200, 40, -200}, time.Now())
	}
	get := func(k, tag string) (int, string, string) {
		r, _ := http.NewRequest("GET", w.url+"/api/chunk/"+k, nil)
		r.Header.Set("If-None-Match", tag)
		res, err := http.DefaultClient.Do(r)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		b, _ := io.ReadAll(res.Body)
		if res.StatusCode < 400 && res.Header.Get("Cache-Control") != "no-cache" {
			t.Fatal("a browser could show this without asking")
		}
		return res.StatusCode, res.Header.Get("ETag"), string(b)
	}
	_, tag, _ := get("0", "")
	if code, _, _ := get("0", tag); code != 304 {
		t.Fatal("sent the same chunk twice", code)
	}
	w.line.Straighten(20)
	if code, _, body := get("0", tag); code != 200 || strings.Count(body, "-200") != ChunkSize-1 {
		t.Fatal("still showing the old drawing", code)
	}
	for _, k := range []string{"99999999999999999999", "-1", "x", "184467440737095517"} {
		if code, _, _ := get(k, ""); code != 404 && code != 400 {
			t.Fatal(k, code)
		}
	}
}

func TestOneAddressCannotHogTheQueue(t *testing.T) {
	h := NewHub(nil, quick, nil)
	was := time.Now().Add(-time.Hour)
	h.lastAt["greedy"] = was.Add(time.Minute)
	h.lastAt["patient"] = was
	for i := 0; i < 5; i++ {
		h.queue = append(h.queue, &Person{Addr: "greedy"})
	}
	h.queue = append(h.queue, &Person{Addr: "patient"}, &Person{Addr: "new"})
	if o := h.order(); o[0].Addr != "new" || o[1].Addr != "patient" {
		t.Fatal(o[0].Addr, o[1].Addr)
	}
}

func TestIdlingCostsYouYourTurn(t *testing.T) {
	w := open(t)
	a := w.join()
	a.say(say{"t": "join"})
	a.until("go")
	for i := 0; i < 5; i++ { // nothing drawn, so this must not start the longer clock
		a.say(say{"t": "pts", "p": []int{}})
		a.say(say{"t": "pts", "p": []int{0, 0}})
		time.Sleep(20 * time.Millisecond)
	}
	from := time.Now()
	a.until("skip")
	if d := time.Since(from); d > quick.PenDown {
		t.Fatal("held the line for another", d)
	}
}

func TestAskingAgainAndAgainIsQuiet(t *testing.T) {
	w := open(t)
	first := w.join()
	first.say(say{"t": "join"})
	first.until("go")
	waiting := []*client{}
	for i := 0; i < 12; i++ {
		c := w.join()
		c.say(say{"t": "join"})
		waiting = append(waiting, c)
	}
	for i := 0; i < 50; i++ {
		for _, c := range waiting[1:] {
			c.say(say{"t": "join"})
		}
	}
	// the one who asked once is still connected, and still in the queue
	first.say(say{"t": "pts", "p": []int{70, 0}})
	first.say(say{"t": "done"})
	waiting[0].until("end")
	waiting[0].until("go")
}

func TestAddressIsNotForgeable(t *testing.T) {
	r := httptest.NewRequest("GET", "/", nil)
	r.RemoteAddr = "10.0.0.1:999"
	r.Header.Add("X-Forwarded-For", "1.2.3.4, 5.6.7.8")
	if a := (&Server{}).address(r); a != "10.0.0.1" {
		t.Fatal(a)
	}
	if a := (&Server{proxied: true}).address(r); a != "5.6.7.8" {
		t.Fatal(a)
	}
	r.Header.Add("X-Forwarded-For", "203.0.113.9") // some proxies add their own line
	if a := (&Server{proxied: true}).address(r); a != "203.0.113.9" {
		t.Fatal(a)
	}
	r.RemoteAddr = "[2001:db8:1:2:aaaa::1]:5"
	first := (&Server{}).address(r)
	r.RemoteAddr = "[2001:db8:1:2:bbbb::9]:7"
	if second := (&Server{}).address(r); first != second || first != "2001:db8:1:2::/64" {
		t.Fatal(first, second)
	}
	r.RemoteAddr = "[::ffff:9.9.9.9]:7"
	if a := (&Server{}).address(r); a != "9.9.9.9" {
		t.Fatal(a)
	}
}
