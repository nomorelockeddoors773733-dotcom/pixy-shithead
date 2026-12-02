// Node alternative to serve.py:  node serve.mjs [port]
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = path.dirname(fileURLToPath(import.meta.url)); const PORT = +process.argv[2] || 8765;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };
async function proxy(req, res, p, body) {
  const r = await fetch('https://text.pollinations.ai' + p, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json' }, body });
  res.writeHead(r.status, { 'Content-Type': r.headers.get('content-type') || 'application/json', 'Cache-Control': 'no-store' });
  if (r.body) for await (const c of r.body) res.write(c); res.end();
}
http.createServer(async (req, res) => {
  try {
    if (req.url === '/proxy/models') return await proxy(req, res, '/models');
    if (req.url === '/proxy/openai' && req.method === 'POST') { const b = []; for await (const c of req) b.push(c); return await proxy(req, res, '/openai', Buffer.concat(b)); }
    let f = decodeURIComponent(req.url.split('?')[0]); if (f.endsWith('/')) f += 'index.html';
    const full = path.join(root, f); if (!full.startsWith(root) || !fs.existsSync(full)) { res.writeHead(404).end('nope'); return; }
    res.writeHead(200, { 'Content-Type': types[path.extname(full)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); fs.createReadStream(full).pipe(res);
  } catch (e) { res.writeHead(500).end(String(e)); }
}).listen(PORT, '127.0.0.1', () => console.log(`Pixy Chat → http://localhost:${PORT}`));
