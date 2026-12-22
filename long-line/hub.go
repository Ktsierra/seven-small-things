package main

import (
	"encoding/json"
	"log/slog"
	"time"
)

// Hub decides whose turn it is. One goroutine owns everything in here and all news
// arrives through one channel, so there is nothing to lock and nothing to race.
type Hub struct {
	line  *Line
	news  chan any
	rules Rules
	log   *slog.Logger

	people  map[*Person]bool
	queue   []*Person
	turn    *turn
	fresh   []int // steps drawn since the last broadcast
	ticks   int
	crowd   bool // the number of people or the queue changed
	stats   Stats
	drawnAt map[string]time.Time // when each address last had a turn
}

type Rules struct {
	PenDown time.Duration // time to start once it's your turn
	Draw    time.Duration // time to draw once you've started
	Rest    time.Duration // before the same address may go twice running
	Tick    time.Duration // how often drawing is passed on
}

var DefaultRules = Rules{PenDown: 8 * time.Second, Draw: 10 * time.Second, Rest: 6 * time.Second, Tick: 50 * time.Millisecond}

type turn struct {
	who     *Person
	pen     *Pen
	started bool
	ends    time.Time
}

// Person is somebody with the page open. Out is filled by the hub and emptied by
// the connection. If it fills up they're too slow, and get disconnected.
type Person struct {
	Out  chan []byte
	Addr string
	gone bool
}

type Stats struct{ People, Waiting, Peak, Turns, Dropped int }

type (
	came  struct{ p *Person }
	left  struct{ p *Person }
	asked struct {
		p    *Person
		want bool
	}
	drew struct {
		p     *Person
		steps []int
	}
	done    struct{ p *Person }
	counted struct{ to chan Stats }
	erased  struct {
		n  int
		to chan error
	}
)

func NewHub(l *Line, r Rules, log *slog.Logger) *Hub {
	return &Hub{line: l, rules: r, log: log, news: make(chan any, 1024), people: map[*Person]bool{}, drawnAt: map[string]time.Time{}}
}

func (h *Hub) Tell(m any) { h.news <- m }

func (h *Hub) Run(stop <-chan struct{}) {
	tick := time.NewTicker(h.rules.Tick)
	defer tick.Stop()
	second := time.NewTicker(time.Second)
	defer second.Stop()
	for {
		select {
		case m := <-h.news:
			h.hear(m)
		case now := <-tick.C:
			// a bigger crowd gets slightly bigger, slightly rarer updates: with 15,000
			// people that is far quicker overall than drowning in small ones
			if h.ticks++; h.ticks%(1+len(h.people)/4000) == 0 {
				h.pass()
			}
			h.clock(now)
		case now := <-second.C:
			h.headcount()
			for a, t := range h.drawnAt {
				if now.Sub(t) > h.rules.Rest {
					delete(h.drawnAt, a)
				}
			}
		case <-stop:
			h.finish() // don't lose the bit being drawn when the server restarts
			for p := range h.people {
				h.drop(p)
			}
			return
		}
	}
}

func (h *Hub) hear(m any) {
	switch m := m.(type) {
	case came:
		h.people[m.p] = true
		h.stats.Peak = max(h.stats.Peak, len(h.people))
		h.crowd = true
		n, end, length := h.line.Now()
		hi := map[string]any{"t": "hi", "count": n, "end": end, "length": length, "here": len(h.people), "waiting": len(h.queue), "ink": Ink, "height": Height, "back": BackLimit}
		if h.turn != nil { // somebody is halfway through: catch up
			hi["live"] = append([]int{}, h.turn.pen.steps[:len(h.turn.pen.steps)-len(h.fresh)]...)
			hi["busy"] = true
		}
		h.send(m.p, hi)
	case left:
		h.remove(m.p)
	case asked:
		if !h.people[m.p] {
			return
		}
		h.unqueue(m.p)
		if m.want && !h.drawing(m.p) {
			h.queue = append(h.queue, m.p)
		}
		h.crowd = true
		h.places()
		h.next()
	case drew:
		if !h.drawing(m.p) {
			return
		}
		if !h.turn.started {
			h.turn.started = true
			h.turn.ends = time.Now().Add(h.rules.Draw)
		}
		h.fresh = append(h.fresh, h.turn.pen.Move(m.steps)...)
		if h.turn.pen.Dry() {
			h.finish()
		}
	case done:
		if h.drawing(m.p) {
			h.finish()
		}
	case counted:
		h.stats.People, h.stats.Waiting = len(h.people), len(h.queue)
		m.to <- h.stats
	case erased:
		err := h.line.Straighten(m.n)
		if err == nil {
			h.all(map[string]any{"t": "fixed", "n": m.n})
		}
		m.to <- err
	}
}

func (h *Hub) drawing(p *Person) bool { return h.turn != nil && h.turn.who == p }

func (h *Hub) clock(now time.Time) {
	if h.turn != nil && now.After(h.turn.ends) {
		h.finish()
	}
	if h.turn == nil {
		h.next()
	}
}

// next calls the first person in the queue who hasn't just had a turn. If everyone
// waiting has, the one who has rested longest still has to sit out the rest.
func (h *Hub) next() {
	if h.turn != nil || len(h.queue) == 0 {
		return
	}
	for i, p := range h.queue {
		if t, ok := h.drawnAt[p.Addr]; ok && time.Since(t) < h.rules.Rest {
			continue
		}
		h.queue = append(h.queue[:i:i], h.queue[i+1:]...)
		_, end, _ := h.line.Now()
		h.turn = &turn{who: p, pen: NewPen(end), ends: time.Now().Add(h.rules.PenDown)}
		h.crowd = true
		h.all(map[string]any{"t": "turn"})
		h.send(p, map[string]any{"t": "go", "wait": h.rules.PenDown.Milliseconds(), "draw": h.rules.Draw.Milliseconds()})
		h.places()
		return
	}
}

// finish ends the turn: the bit is saved, or forgotten if nothing was drawn.
func (h *Hub) finish() {
	t := h.turn
	if t == nil {
		return
	}
	if t.pen.Empty() {
		h.turn = nil
		h.all(map[string]any{"t": "skip"})
		return
	}
	h.fresh = append(h.fresh, t.pen.Finish()...)
	h.pass()
	h.turn = nil
	b, err := h.line.Add(t.pen.steps, time.Now())
	if err != nil { // disk trouble: undo it for everyone rather than pretend
		h.log.Error("could not save a bit", "err", err)
		h.all(map[string]any{"t": "skip"})
		return
	}
	h.stats.Turns++
	h.drawnAt[t.who.Addr] = time.Now()
	_, _, length := h.line.Now()
	h.all(map[string]any{"t": "end", "n": b.N, "at": b.At, "length": length})
	h.send(t.who, map[string]any{"t": "yours", "n": b.N})
}

// pass sends on whatever was drawn since last time, encoded once for everyone.
func (h *Hub) pass() {
	if len(h.fresh) == 0 {
		return
	}
	h.all(map[string]any{"t": "pts", "p": h.fresh})
	h.fresh = h.fresh[:0]
}

func (h *Hub) headcount() {
	if h.crowd {
		h.crowd = false
		h.all(map[string]any{"t": "here", "here": len(h.people), "waiting": len(h.queue)})
	}
}

func (h *Hub) places() {
	for i, p := range h.queue {
		h.send(p, map[string]any{"t": "place", "place": i + 1})
	}
}

func (h *Hub) all(m any) {
	b := encode(m)
	for p := range h.people {
		h.post(p, b)
	}
}
func (h *Hub) send(p *Person, m any) { h.post(p, encode(m)) }
func (h *Hub) post(p *Person, b []byte) {
	if p.gone {
		return
	}
	select {
	case p.Out <- b:
	default: // too far behind to catch up
		h.stats.Dropped++
		h.drop(p)
	}
}

func (h *Hub) drop(p *Person) {
	if !p.gone {
		p.gone = true
		close(p.Out)
	}
}

func (h *Hub) remove(p *Person) {
	if !h.people[p] {
		return
	}
	delete(h.people, p)
	h.drop(p)
	h.unqueue(p)
	if h.drawing(p) {
		h.finish()
	}
	h.crowd = true
	h.places()
}

func (h *Hub) unqueue(p *Person) {
	for i, q := range h.queue {
		if q == p {
			h.queue = append(h.queue[:i:i], h.queue[i+1:]...)
			return
		}
	}
}

func encode(m any) []byte {
	b, err := json.Marshal(m)
	if err != nil {
		panic(err) // only ever our own maps
	}
	return b
}
