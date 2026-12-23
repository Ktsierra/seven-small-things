"""Serves this folder on http://localhost:8000 and opens it.

Plain `python -m http.server` can label .js files as text on Windows, because it asks
the registry, and then browsers refuse to run them. So the types are spelled out here."""
import http.server, io, os, re, threading, webbrowser

os.chdir(os.path.dirname(os.path.abspath(__file__)))


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".html": "text/html", ".mp4": "video/mp4", ".svg": "image/svg+xml", ".wasm": "application/wasm"}

    def log_message(self, *args):
        pass

    def send_head(self):
        """Safari only plays a video if it can ask for a piece of it."""
        want, path = re.fullmatch(r"bytes=(\d+)-(\d*)", self.headers.get("Range", "")), self.translate_path(self.path)
        if not want or not os.path.isfile(path):
            return super().send_head()
        size, first = os.path.getsize(path), int(want[1])
        last = min(int(want[2] or size), size - 1)
        if first > last:
            self.send_response(416)
            self.send_header("Content-Range", f"bytes */{size}")
            self.send_header("Content-Length", "0")
            self.end_headers()
            return None
        with open(path, "rb") as f:
            f.seek(first)
            piece = f.read(last - first + 1)
        self.send_response(206)
        self.send_header("Content-Type", self.guess_type(path))
        self.send_header("Content-Range", f"bytes {first}-{last}/{size}")
        self.send_header("Content-Length", str(len(piece)))
        self.end_headers()
        return io.BytesIO(piece)


for port in range(8000, 8020):
    try:
        server = http.server.ThreadingHTTPServer(("127.0.0.1", port), Handler)
        break
    except OSError:
        continue
else:
    raise SystemExit("Ports 8000 to 8019 are all in use.")
url = f"http://localhost:{port}/"
print(f"Open {url}  (close this window to stop)")
threading.Timer(0.4, webbrowser.open, [url]).start()
try:
    server.serve_forever()
except KeyboardInterrupt:
    pass
