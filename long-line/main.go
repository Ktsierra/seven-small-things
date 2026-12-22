// The Long Line: one line, drawn by everybody, one person at a time.
package main

import (
	"context"
	"crypto/subtle"
	"embed"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"hash/fnv"
	"io/fs"
	"log/slog"
	"net"
	"net/http"
	"net/netip"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"

	"github.com/coder/websocket"
)

//go:embed web
var files embed.FS

type Server struct {
	line    *Line
	hub     *Hub
	log     *slog.Logger
	admin   string
	proxied bool
	perAddr int

	mu    sync.Mutex
	conns map[string]int
}

func main() {
	addr := flag.String("addr", ":8080", "where to listen")
	path := flag.String("line", "line.jsonl", "where the line is kept")
	proxied := flag.Bool("proxied", false, "believe X-Forwarded-For (only behind a proxy that sets it)")
	perAddr := flag.Int("per-address", 12, "open pages allowed per address")
	flag.Parse()
	log := slog.New(slog.NewTextHandler(os.Stderr, nil))

	line, err := Open(*path)
	if err != nil {
		log.Error("can't open the line", "err", err)
		os.Exit(1)
	}
	hub := NewHub(line, DefaultRules, log)
	stop, stopped := make(chan struct{}), make(chan struct{})
	go func() { hub.Run(stop); close(stopped) }()

	s := &Server{line: line, hub: hub, log: log, admin: os.Getenv("LONGLINE_ADMIN"), proxied: *proxied, perAddr: *perAddr, conns: map[string]int{}}
	srv := &http.Server{Addr: *addr, Handler: s.Routes(), ReadHeaderTimeout: 5 * time.Second, IdleTimeout: 2 * time.Minute}
	go func() {
		n, _, length := line.Now()
		log.Info("the long line is open", "addr", *addr, "bits", n, "metres", float64(length)/10000)
		if err := srv.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
			log.Error("stopped listening", "err", err)
			os.Exit(1)
		}
	}()
	quit := make(chan os.Signal, 1)
	signal.Notify(quit, os.Interrupt, syscall.SIGTERM)
	<-quit
	close(stop)
	<-stopped
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_ = srv.Shutdown(ctx)
	if err := line.Close(); err != nil {
		log.Error("closing the line", "err", err)
	}
	log.Info("closed, nothing lost")
}

func (s *Server) Routes() http.Handler {
	web, err := fs.Sub(files, "web")
	if err != nil {
		panic(err)
	}
	mux := http.NewServeMux()
	mux.Handle("GET /", http.FileServerFS(web))
	mux.HandleFunc("GET /live", s.live)
	mux.HandleFunc("GET /api/line", func(w http.ResponseWriter, r *http.Request) {
		n, end, length := s.line.Now()
		reply(w, "no-cache", map[string]any{"count": n, "end": end, "length": length, "chunk": ChunkSize, "pages": s.line.Pages()})
	})
	mux.HandleFunc("GET /api/chunk/{k}", func(w http.ResponseWriter, r *http.Request) {
		k, err := strconv.Atoi(r.PathValue("k"))
		if err != nil {
			http.Error(w, "that isn't a number", http.StatusBadRequest)
			return
		}
		b, ok := s.line.Chunk(k)
		if !ok {
			http.Error(w, "the line isn't that long yet", http.StatusNotFound)
			return
		}
		// browsers keep their copy but always ask whether it still holds, because a
		// bit can be straightened at any time and must not live on in a cache
		sum := fnv.New64a()
		sum.Write(b)
		tag := fmt.Sprintf(`"%x"`, sum.Sum64())
		w.Header().Set("ETag", tag)
		w.Header().Set("Cache-Control", "no-cache")
		w.Header().Set("Content-Type", "application/json")
		if r.Header.Get("If-None-Match") == tag {
			w.WriteHeader(http.StatusNotModified)
			return
		}
		_, _ = w.Write(b)
	})
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, r *http.Request) {
		st := s.stats()
		reply(w, "no-store", st)
	})
	mux.HandleFunc("POST /admin/straighten/{n}", func(w http.ResponseWriter, r *http.Request) {
		if s.admin == "" || subtle.ConstantTimeCompare([]byte(r.Header.Get("Authorization")), []byte("Bearer "+s.admin)) != 1 {
			http.Error(w, "no", http.StatusForbidden)
			return
		}
		n, _ := strconv.Atoi(r.PathValue("n"))
		to := make(chan error, 1)
		s.hub.Tell(erased{n, to})
		if err := <-to; err != nil {
			http.Error(w, err.Error(), http.StatusNotFound)
			return
		}
		s.log.Info("straightened", "bit", n)
		fmt.Fprintln(w, "done")
	})
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "no-referrer")
		h.Set("Content-Security-Policy", "default-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self' ws: wss:; frame-ancestors 'none'")
		mux.ServeHTTP(w, r)
	})
}

func (s *Server) stats() Stats {
	to := make(chan Stats, 1)
	s.hub.Tell(counted{to})
	return <-to
}

func reply(w http.ResponseWriter, cache string, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", cache)
	_ = json.NewEncoder(w).Encode(v)
}

// address says who somebody is, for sharing turns and limiting open pages. IPv6 hands
// every household billions of addresses, so there only the network part counts.
func (s *Server) address(r *http.Request) string {
	who := r.RemoteAddr
	if h, _, err := net.SplitHostPort(who); err == nil {
		who = h
	}
	if s.proxied {
		// proxies either extend this header or add a line of their own. Either way the
		// very last entry is the one ours wrote, and anything before it can be made up.
		if lines := r.Header.Values("X-Forwarded-For"); len(lines) > 0 {
			parts := strings.Split(lines[len(lines)-1], ",")
			who = strings.TrimSpace(parts[len(parts)-1])
		}
	}
	ip, err := netip.ParseAddr(who)
	if err != nil {
		return who
	}
	if ip = ip.Unmap().WithZone(""); ip.Is6() {
		if net, err := ip.Prefix(64); err == nil {
			return net.String()
		}
	}
	return ip.String()
}

func (s *Server) seat(addr string, by int) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	if by > 0 && s.conns[addr] >= s.perAddr {
		return false
	}
	if s.conns[addr] += by; s.conns[addr] <= 0 {
		delete(s.conns, addr)
	}
	return true
}

type fromClient struct {
	T string `json:"t"`
	P []int  `json:"p"`
}

func (s *Server) live(w http.ResponseWriter, r *http.Request) {
	addr := s.address(r)
	if !s.seat(addr, 1) {
		http.Error(w, "too many pages open from your address", http.StatusTooManyRequests)
		return
	}
	defer s.seat(addr, -1)
	c, err := websocket.Accept(w, r, nil) // refuses other origins by default
	if err != nil {
		return
	}
	c.SetReadLimit(8 << 10)
	ctx, cancel := context.WithCancel(r.Context())
	defer cancel()
	p := &Person{Out: make(chan []byte, 128), Addr: addr}
	s.hub.Tell(came{p})
	defer s.hub.Tell(left{p})

	go func() { // writer
		defer cancel()
		ping := time.NewTicker(25 * time.Second)
		defer ping.Stop()
		for {
			var err error
			wctx, done := context.WithTimeout(ctx, 10*time.Second)
			select {
			case b, ok := <-p.Out:
				if !ok {
					done()
					_ = c.Close(websocket.StatusGoingAway, "")
					return
				}
				err = c.Write(wctx, websocket.MessageText, b)
			case <-ping.C:
				err = c.Ping(wctx)
			case <-ctx.Done():
				done()
				return
			}
			done()
			if err != nil {
				return
			}
		}
	}()

	budget, last := 60.0, time.Now() // messages: 60 at once, 40 a second after that
	for {
		_, b, err := c.Read(ctx)
		if err != nil {
			_ = c.CloseNow()
			return
		}
		now := time.Now()
		budget = min(60, budget+now.Sub(last).Seconds()*40) - 1
		last = now
		if budget < 0 {
			_ = c.Close(websocket.StatusPolicyViolation, "slow down")
			return
		}
		var m fromClient
		if json.Unmarshal(b, &m) != nil {
			_ = c.Close(websocket.StatusUnsupportedData, "")
			return
		}
		switch m.T {
		case "join":
			s.hub.Tell(asked{p, true})
		case "leave":
			s.hub.Tell(asked{p, false})
		case "pts":
			if len(m.P) <= 200 {
				s.hub.Tell(drew{p, m.P})
			}
		case "done":
			s.hub.Tell(done{p})
		}
	}
}
