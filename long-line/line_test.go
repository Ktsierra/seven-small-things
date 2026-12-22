package main

import (
	"encoding/json"
	"errors"
	"math"
	"math/rand"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func length(steps []int) (l float64, end Point) {
	for i := 0; i+1 < len(steps); i += 2 {
		l += math.Hypot(float64(steps[i]), float64(steps[i+1]))
		end.X += steps[i]
		end.Y += steps[i+1]
	}
	return
}

func TestPenCannotCheat(t *testing.T) {
	rnd := rand.New(rand.NewSource(1))
	for round := 0; round < 500; round++ {
		start := Point{rnd.Intn(5000), Margin + rnd.Intn(Height-2*Margin)}
		p := NewPen(start)
		for i := 0; i < 60; i++ {
			steps := make([]int, rnd.Intn(12))
			for k := range steps {
				steps[k] = rnd.Intn(4000) - 2000
				if rnd.Intn(20) == 0 {
					steps[k] = math.MinInt + rnd.Intn(5)
				}
			}
			p.Move(steps)
		}
		p.Finish()
		l, moved := length(p.steps)
		if l > Ink+MinStep+BackLimit+1 {
			t.Fatalf("used %.0f of ink", l)
		}
		if moved.X < MinStep {
			t.Fatalf("only got %d further", moved.X)
		}
		at := start
		for i := 0; i < len(p.steps); i += 2 {
			at.X += p.steps[i]
			at.Y += p.steps[i+1]
			if at.Y < Margin || at.Y > Height-Margin || at.X < start.X-BackLimit || at.X < 0 {
				t.Fatalf("went off the paper at %v from %v", at, start)
			}
		}
	}
}

func TestLineSurvivesRestartsAndTornWrites(t *testing.T) {
	path := filepath.Join(t.TempDir(), "line.jsonl")
	l, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 120; i++ {
		if _, err := l.Add([]int{70, 10, 30, -5}, time.Unix(int64(1000+i), 0)); err != nil {
			t.Fatal(err)
		}
	}
	if err := l.Straighten(7); err != nil {
		t.Fatal(err)
	}
	n, end, long := l.Now()
	l.Close()

	f, _ := os.OpenFile(path, os.O_APPEND|os.O_WRONLY, 0)
	f.WriteString(`{"n":121,"at":99,"p":[70,1`) // the power went out here
	f.Close()

	l, err = Open(path)
	if err != nil {
		t.Fatal(err)
	}
	n2, end2, long2 := l.Now()
	if n != n2 || end != end2 || long != long2 {
		t.Fatalf("was %d %v %d, came back as %d %v %d", n, end, long, n2, end2, long2)
	}
	if len(l.bits[6].P) != 2 || l.bits[6].P[0] != 100 {
		t.Fatalf("bit 7 should be straight, is %v", l.bits[6].P)
	}
	if b, err := l.Add([]int{60, 0}, time.Now()); err != nil || b.N != 121 {
		t.Fatal(b, err)
	}
	l.Close()
	if l, err = Open(path); err != nil || len(l.bits) != 121 {
		t.Fatal("the line should carry on after the torn write", err)
	}
}

func TestDamageInTheMiddleIsNotHidden(t *testing.T) {
	path := filepath.Join(t.TempDir(), "line.jsonl")
	os.WriteFile(path, []byte("{\"n\":1,\"at\":1,\"p\":[60,0]}\n{\"n\":3,\"at\":1,\"p\":[60,0]}\n"), 0o644)
	if _, err := Open(path); err == nil {
		t.Fatal("opened a line with a hole in it")
	}
}

func TestChunksJoinUp(t *testing.T) {
	l, _ := Open(filepath.Join(t.TempDir(), "line.jsonl"))
	for i := 0; i < 130; i++ {
		l.Add([]int{60 + i%7, i%5 - 2}, time.Now())
	}
	at, seen := Point{0, Height / 2}, 0
	for k := range l.Pages() {
		c, ok := chunk(l, k)
		if !ok || c.Start != at || c.From != seen+1 {
			t.Fatalf("chunk %d starts at %v, wanted %v", k, c.Start, at)
		}
		for _, b := range c.Bits {
			_, d := length(b.P)
			at.X += d.X
			at.Y += d.Y
			seen++
		}
	}
	if _, end, _ := l.Now(); at != end || seen != 130 {
		t.Fatal("chunks don't add up to the line")
	}
	for _, k := range []int{3, -1, math.MaxInt, math.MinInt} {
		if _, ok := l.Chunk(k); ok {
			t.Fatal("made up chunk", k)
		}
	}
}

func chunk(l *Line, k int) (c Chunk, ok bool) {
	b, ok := l.Chunk(k)
	return c, ok && json.Unmarshal(b, &c) == nil
}

// a disk with room for only so many more bytes
type fullDisk struct {
	*os.File
	room   int
	stuck  bool // can't even truncate
	noSync bool
}

func (d *fullDisk) Write(b []byte) (int, error) {
	if len(b) <= d.room {
		d.room -= len(b)
		return d.File.Write(b)
	}
	n, _ := d.File.Write(b[:d.room])
	d.room = 0
	return n, errors.New("no space left on device")
}
func (d *fullDisk) Sync() error {
	if d.noSync {
		return errors.New("input/output error")
	}
	return d.File.Sync()
}
func (d *fullDisk) Truncate(n int64) error {
	if d.stuck {
		return errors.New("read-only file system")
	}
	return d.File.Truncate(n)
}

func TestAFullDiskNeverDamagesTheLine(t *testing.T) {
	path := filepath.Join(t.TempDir(), "line.jsonl")
	l, _ := Open(path)
	l.Add([]int{60, 1}, time.Now())
	d := &fullDisk{File: l.file.(*os.File), room: 20}
	l.file = d
	if _, err := l.Add([]int{60, 2}, time.Now()); err == nil {
		t.Fatal("said it saved a bit that didn't fit")
	}
	d.room, d.noSync = 1<<20, true
	if _, err := l.Add([]int{60, 3}, time.Now()); err == nil {
		t.Fatal("said it saved a bit that was never synced")
	}
	d.noSync = false // somebody made room
	if b, err := l.Add([]int{60, 4}, time.Now()); err != nil || b.N != 2 {
		t.Fatal(b, err)
	}
	l.Close()
	l, err := Open(path)
	if err != nil {
		t.Fatal("will not start again:", err)
	}
	if n, end, _ := l.Now(); n != 2 || end != (Point{120, Height/2 + 5}) {
		t.Fatalf("%d bits ending at %v", n, end)
	}
	// and if the file can't be put right, stop writing instead of making it worse
	d = &fullDisk{File: l.file.(*os.File), room: 5, stuck: true}
	l.file = d
	l.Add([]int{60, 5}, time.Now())
	d.room = 1 << 20
	if _, err := l.Add([]int{60, 6}, time.Now()); err == nil {
		t.Fatal("carried on writing after damage it couldn't undo")
	}
}
