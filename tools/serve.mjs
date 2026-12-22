import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = path.resolve(fileURLToPath(import.meta.url), '../..'), port = +(process.argv[2] || 8123);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
http.createServer((q, s) => { let f = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(root)) return s.writeHead(403).end(); if (f.endsWith('/')) f += 'index.html';
  fs.readFile(f, (e, d) => { if (e) return s.writeHead(f.endsWith('.ico') ? 204 : 404).end('404'); s.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }).end(d); }); }).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
