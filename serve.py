#!/usr/bin/env python3
"""Local server for Pixy Chat: serves this folder on http://localhost:8765 (Chrome treats localhost as secure,
so the camera works) and proxies /proxy/* to Pollinations (which blocks browser calls from localhost).
Usage:  python3 serve.py [port]"""
import http.server, socketserver, sys, urllib.request, urllib.error, os
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
UP = 'https://text.pollinations.ai'
os.chdir(os.path.dirname(os.path.abspath(__file__)))

class H(http.server.SimpleHTTPRequestHandler):
    def _proxy(self, path, data=None):
        req = urllib.request.Request(UP + path, data=data, method='POST' if data is not None else 'GET',
                                     headers={'Content-Type': 'application/json', 'User-Agent': 'pixy-chat-local'})
        try:
            r = urllib.request.urlopen(req, timeout=60)
        except urllib.error.HTTPError as e:
            r = e
        self.send_response(r.status if hasattr(r, 'status') else r.code)
        self.send_header('Content-Type', r.headers.get('Content-Type', 'application/json'))
        self.send_header('Cache-Control', 'no-store'); self.end_headers()
        while True:
            chunk = r.read1(1024) if hasattr(r, 'read1') else r.read(1024)
            if not chunk: break
            self.wfile.write(chunk); self.wfile.flush()
    def do_POST(self):
        if self.path == '/proxy/openai':
            n = int(self.headers.get('Content-Length', 0)); self._proxy('/openai', self.rfile.read(n))
        else: self.send_error(404)
    def do_GET(self):
        if self.path == '/proxy/models': self._proxy('/models')
        else: super().do_GET()
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store'); super().end_headers()

class T(socketserver.ThreadingMixIn, http.server.HTTPServer): daemon_threads = True; allow_reuse_address = True
print(f'Pixy Chat → http://localhost:{PORT}   (Ctrl+C to stop)')
T(('127.0.0.1', PORT), H).serve_forever()
