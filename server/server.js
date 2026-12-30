// node server/server.js  ->  http://localhost:8080
// Serves the game and hosts any number of gardens, each a private room of four.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { randomUUID, randomInt } from 'node:crypto';
import { WebSocketServer } from 'ws'; import { Session } from '../shared/session.js';
const ROOT = path.resolve(new URL('..', import.meta.url).pathname), PORT = +(process.env.PORT || 8080);
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.css': 'text/css; charset=utf-8' };
const OPEN = /^\/(index\.html|client\/|shared\/|vendor\/|assets\/)/;
export const server = http.createServer((q, r) => {
  let u; try { u = decodeURIComponent(new URL(q.url, 'http://x').pathname); } catch { r.writeHead(400).end(); return; } if (u === '/') u = '/index.html';
  const f = path.normalize(path.join(ROOT, u)); if (!f.startsWith(ROOT + path.sep) || !OPEN.test('/' + path.relative(ROOT, f))) { r.writeHead(404).end('Nothing here but ivy.'); return; }
  fs.readFile(f, (e, b) => { if (e) { r.writeHead(404).end('Nothing here but ivy.'); return; } r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-cache' }).end(b); });
});
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 8192 }), rooms = new Map();
const code = () => { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; let c; do c = Array.from({ length: 4 }, () => A[randomInt(A.length)]).join(''); while (rooms.has(c)); return c; };
wss.on('connection', ws => {
  const id = randomUUID(); let room = null, rate = 0, last = Date.now(); ws.on('error', () => {});
  ws.on('message', raw => {
    const now = Date.now(); rate = Math.max(0, rate - (now - last) * 0.12) + 1; last = now; if (rate > 240) return ws.close(1008, 'too chatty');
    let m; try { m = JSON.parse(raw); } catch { return; } if (!m || typeof m !== 'object') return;
    if (!room) {
      if (m.k !== 'join') return; let c = String(m.room || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
      if (c && !rooms.has(c)) return ws.send(JSON.stringify({ k: 'no', why: 'There is no garden by that name.' })); if (!c) { c = code(); rooms.set(c, { code: c, s: new Session(), sockets: new Map(), empty: 0 }); }
      const R = rooms.get(c), token = typeof m.token === 'string' && m.token.length === 36 ? m.token : randomUUID(), seat = R.s.join(id, { name: m.name, char: m.char, token });
      if (seat < 0) return ws.send(JSON.stringify({ k: 'no', why: 'That garden already has four.' })); room = R; R.sockets.set(id, ws); ws.send(JSON.stringify({ k: 'hi', room: c, token, seat }));
    } else room.s.message(id, m);
  });
  ws.on('close', () => { if (room) { room.s.leave(id); room.sockets.delete(id); } });
});
let prev = performance.now();
const timer = setInterval(() => {
  const now = performance.now(), dt = (now - prev) / 1000; prev = now;
  for (const [c, R] of rooms) {
    if (!R.sockets.size) { R.empty += dt; if (R.empty > 90) rooms.delete(c); if (R.empty > 5) continue; } else R.empty = 0; // hold the seat a while for a dropped connection
    if (R.s.advance(dt)) for (const [id, ws] of R.sockets) if (ws.readyState === 1 && ws.bufferedAmount < 65536) { const v = R.s.view(id); if (v) { v.k = 's'; ws.send(JSON.stringify(v)); } }
  }
}, 1000 / 60);
server.on('close', () => clearInterval(timer));
server.listen(PORT, () => console.log(`The gate is open: http://localhost:${server.address().port}`));
