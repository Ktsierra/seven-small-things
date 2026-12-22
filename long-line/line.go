package main

import (
	"bufio"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"os"
	"sync"
	"time"
)

// Distances are in hundredths of a centimetre on an imaginary strip of paper ten
// centimetres tall. x grows forever, y goes from 0 (top) to Height.
const (
	Height    = 1000
	Margin    = 30
	Ink       = 900 // how far one person's pen can travel
	BackLimit = 160 // how far left of where you started you may go
	MinStep   = 60  // everybody moves the line along by at least this much
	MaxPoints = 420
	ChunkSize = 50
)

type Point struct{ X, Y int }

// Bit is one person's piece of the line. P holds steps, not positions: x, y, x, y...
// The first step is measured from where the previous bit ended.
type Bit struct {
	N  int   `json:"n"`
	At int64 `json:"at"` // unix seconds
	P  []int `json:"p"`
}

// Pen checks and collects one person's drawing as it happens. Clients are not
// trusted: whatever they send, the result is a legal bit of line.
type Pen struct {
	start, at Point
	ink       float64
	steps     []int
}

func NewPen(at Point) *Pen { return &Pen{start: at, at: at, ink: Ink} }

// Move takes steps from a client and returns the ones that really happened.
func (p *Pen) Move(steps []int) []int {
	from := len(p.steps)
	for i := 0; i+1 < len(steps) && p.ink > 0 && len(p.steps) < MaxPoints*2; i += 2 {
		dx, dy := clamp(steps[i], -Ink, Ink), clamp(steps[i+1], -Ink, Ink)
		to := Point{max(p.at.X+dx, p.start.X-BackLimit, 0), clamp(p.at.Y+dy, Margin, Height-Margin)}
		dx, dy = to.X-p.at.X, to.Y-p.at.Y
		if dx == 0 && dy == 0 {
			continue
		}
		d := math.Hypot(float64(dx), float64(dy))
		if d > p.ink { // the pen runs dry partway
			k := p.ink / d
			dx, dy = int(float64(dx)*k), int(float64(dy)*k)
			d = p.ink
			if dx == 0 && dy == 0 {
				p.ink = 0
				break
			}
		}
		p.ink -= d
		p.at.X += dx
		p.at.Y += dy
		p.steps = append(p.steps, dx, dy)
	}
	return p.steps[from:]
}

// Finish makes sure the line got somewhere, and returns any steps it had to add.
func (p *Pen) Finish() []int {
	from := len(p.steps)
	if short := p.start.X + MinStep - p.at.X; short > 0 {
		p.at.X += short
		p.steps = append(p.steps, short, 0)
	}
	return p.steps[from:]
}

func (p *Pen) Empty() bool { return len(p.steps) == 0 }
func (p *Pen) Dry() bool   { return p.ink <= 0 || len(p.steps) >= MaxPoints*2 }

// Line is the whole drawing. It is an append-only log on disk and a copy in memory.
type Line struct {
	mu     sync.RWMutex
	bits   []Bit
	starts []Point // where each bit begins
	end    Point
	length float64
	file   *os.File
}

type record struct {
	Bit
	Straighten *int `json:"straighten,omitempty"`
}

// Open reads the log. A half-written last record, from a crash or a full disk, is cut off.
func Open(path string) (*Line, error) {
	f, err := os.OpenFile(path, os.O_RDWR|os.O_CREATE, 0o644)
	if err != nil {
		return nil, err
	}
	l := &Line{file: f, end: Point{0, Height / 2}}
	r := bufio.NewReaderSize(f, 1<<16)
	var good int64
	for {
		row, err := r.ReadBytes('\n')
		if err == io.EOF {
			break // anything after the last newline is a torn write
		}
		if err != nil {
			return nil, err
		}
		var rec record
		if err := json.Unmarshal(row, &rec); err != nil {
			return nil, fmt.Errorf("%s is damaged after bit %d: %w", path, len(l.bits), err)
		}
		if rec.Straighten != nil {
			l.straighten(*rec.Straighten)
		} else if rec.N != len(l.bits)+1 {
			return nil, fmt.Errorf("%s is damaged: expected bit %d, found %d", path, len(l.bits)+1, rec.N)
		} else {
			l.push(rec.Bit)
		}
		good += int64(len(row))
	}
	if err := f.Truncate(good); err != nil {
		return nil, err
	}
	_, err = f.Seek(good, io.SeekStart)
	return l, err
}

func (l *Line) push(b Bit) {
	l.starts = append(l.starts, l.end)
	l.bits = append(l.bits, b)
	for i := 0; i+1 < len(b.P); i += 2 {
		l.end.X += b.P[i]
		l.end.Y += b.P[i+1]
		l.length += math.Hypot(float64(b.P[i]), float64(b.P[i+1]))
	}
}

func (l *Line) write(v any) error {
	row, err := json.Marshal(v)
	if err != nil {
		return err
	}
	if _, err = l.file.Write(append(row, '\n')); err != nil {
		return err
	}
	return l.file.Sync()
}

// Add saves a finished bit. It is on disk before anybody is told it exists.
func (l *Line) Add(steps []int, at time.Time) (Bit, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	b := Bit{N: len(l.bits) + 1, At: at.Unix(), P: steps}
	if err := l.write(b); err != nil {
		return b, err
	}
	l.push(b)
	return b, nil
}

// Straighten replaces a bit with a plain stroke between the same two points. That
// is how something nasty gets removed without breaking the line.
func (l *Line) Straighten(n int) error {
	l.mu.Lock()
	defer l.mu.Unlock()
	if n < 1 || n > len(l.bits) {
		return errors.New("no such bit")
	}
	if err := l.write(map[string]int{"straighten": n}); err != nil {
		return err
	}
	l.straighten(n)
	return nil
}

func (l *Line) straighten(n int) {
	if n < 1 || n > len(l.bits) {
		return
	}
	var dx, dy int
	var was float64
	p := l.bits[n-1].P
	for i := 0; i+1 < len(p); i += 2 {
		dx, dy = dx+p[i], dy+p[i+1]
		was += math.Hypot(float64(p[i]), float64(p[i+1]))
	}
	l.bits[n-1].P = []int{dx, dy}
	l.length += math.Hypot(float64(dx), float64(dy)) - was
}

// Chunk is a page of the line. Full pages never change, so browsers may keep them.
type Chunk struct {
	From  int   `json:"from"`
	Start Point `json:"start"`
	Bits  []Bit `json:"bits"`
	Full  bool  `json:"-"`
}

func (l *Line) Chunk(k int) (Chunk, bool) {
	l.mu.RLock()
	defer l.mu.RUnlock()
	from := k * ChunkSize
	if k < 0 || from >= len(l.bits) {
		return Chunk{}, false
	}
	to := min(from+ChunkSize, len(l.bits))
	return Chunk{From: from + 1, Start: l.starts[from], Bits: append([]Bit(nil), l.bits[from:to]...), Full: to-from == ChunkSize}, true
}

// Pages lists the x position where each chunk starts, so a browser can find its place.
func (l *Line) Pages() []int {
	l.mu.RLock()
	defer l.mu.RUnlock()
	xs := []int{}
	for i := 0; i < len(l.starts); i += ChunkSize {
		xs = append(xs, l.starts[i].X)
	}
	return xs
}

func (l *Line) Now() (count int, end Point, length int) {
	l.mu.RLock()
	defer l.mu.RUnlock()
	return len(l.bits), l.end, int(l.length)
}

func (l *Line) Close() error { return l.file.Close() }

func clamp(v, lo, hi int) int { return max(lo, min(hi, v)) }
