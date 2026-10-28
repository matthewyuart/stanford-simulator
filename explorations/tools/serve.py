# Dev server for the explorations: like `python3 -m http.server`, but never lets the browser cache,
# so edits to kit.js / scene modules always show up on reload.
#   python3 tools/serve.py [port]   (serves the explorations folder)
import functools, http.server, os, sys

class NoCache(http.server.SimpleHTTPRequestHandler):
    def do_POST(self):  # triton.snap() posts rendered frames here -> explorations/.snaps/
        if not self.path.startswith('/__snap/'): return self.send_error(404)
        name = os.path.basename(self.path)
        os.makedirs(os.path.join(root, '.snaps'), exist_ok=True)
        with open(os.path.join(root, '.snaps', name), 'wb') as f: f.write(self.rfile.read(int(self.headers['Content-Length'])))
        self.send_response(204); self.end_headers()

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

class Server(http.server.ThreadingHTTPServer):
    request_queue_size = 128  # the map page fetches a dozen data files at once; the default backlog (5) resets some

root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
port = int(sys.argv[1]) if len(sys.argv) > 1 else 5173
Server(('', port), functools.partial(NoCache, directory=root)).serve_forever()
