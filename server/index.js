import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Room, MAX_PLAYERS } from '../shared/room.js';
import { DT } from '../shared/sim.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const dev = process.argv.includes('--dev');
const port = +(process.env.PORT || 8080);
const hunters = Math.max(0, Math.min(8, +(process.env.HUNTERS ?? 5) || 0)); // до скольких участников добирать ботами-охотниками
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml', '.hdr': 'application/octet-stream', '.png': 'image/png', '.jpg': 'image/jpeg' };

let vite = null;
const server = http.createServer((req, res) => {
  if (req.url === '/health') { res.end('ok'); return; }
  if (vite) return vite.middlewares(req, res);
  let file;
  try { file = path.normalize(path.join(dist, decodeURIComponent(new URL(req.url, 'http://x').pathname))); } catch { res.writeHead(400).end(); return; }
  if (file !== dist && !file.startsWith(dist + path.sep)) { res.writeHead(403).end(); return; }
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    if (path.extname(file)) { res.writeHead(404).end('not found'); return; }
    file = path.join(dist, 'index.html');
    if (!fs.existsSync(file)) { res.writeHead(503).end('Run "npm run build" first'); return; }
  }
  const ext = path.extname(file);
  const cache = ext === '.html' ? 'no-cache' : /\/assets\/[^/]+-[\w-]{8}\.\w+$/.test(file) ? 'public,max-age=31536000,immutable' : 'public,max-age=86400';
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Content-Length': fs.statSync(file).size, 'Cache-Control': cache });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
});
if (dev) vite = await (await import('vite')).createServer({ root, server: { middlewareMode: true, hmr: { server } } });

const rooms = new Map();
const MAX_ROOMS = 40;
function findRoom(id) {
  id = String(id || '').toLowerCase().replace(/[^a-zа-яё0-9-]/g, '').slice(0, 24);
  if (id) {
    const r = rooms.get(id); if (r) return r.humans() < MAX_PLAYERS ? r : null;
  } else {
    let best = null;
    for (const r of rooms.values()) if (r.open && r.humans() < 16 && (!best || r.humans() > best.humans())) best = r;
    if (best) return best;
  }
  if (rooms.size >= MAX_ROOMS) return null;
  const r = new Room(id || 'open-' + Date.now().toString(36), undefined, hunters); r.open = !id; rooms.set(r.id, r); return r;
}

const wss = new WebSocketServer({ noServer: true, maxPayload: 1024, perMessageDeflate: false });
server.on('upgrade', (req, sock, head) => {
  if (new URL(req.url, 'http://x').pathname === '/ws') wss.handleUpgrade(req, sock, head, (ws) => wss.emit('connection', ws));
  else if (!dev) sock.destroy();
});
wss.on('connection', (ws) => {
  ws.binaryType = 'arraybuffer';
  let pl = null, room = null, budget = 90;
  ws.alive = true; ws.on('pong', () => (ws.alive = true));
  const refill = setInterval(() => (budget = 90), 1000);
  const send = (m) => {
    if (ws.readyState !== 1) return;
    if (m instanceof ArrayBuffer) { if (ws.bufferedAmount < 65536) ws.send(m); } // отставшему снимки пропускаем
    else ws.send(JSON.stringify(m));
  };
  ws.on('message', (d, bin) => {
    if (--budget < 0) return;
    if (bin) { if (pl) room.input(pl, d); return; }
    let m; try { m = JSON.parse(typeof d === 'string' ? d : Buffer.from(d).toString()); } catch { return; }
    if (m?.t === 'join' && !pl) {
      room = findRoom(m.room);
      if (!room) { send({ t: 'full' }); return ws.close(); }
      pl = room.join(m.name, send);
    } else if (m?.t === 'ping') send({ t: 'pong', c: m.c });
  });
  ws.on('close', () => { clearInterval(refill); if (pl) room.leave(pl); });
  ws.on('error', () => {});
});
setInterval(() => { for (const ws of wss.clients) { if (!ws.alive) { ws.terminate(); continue; } ws.alive = false; ws.ping(); } }, 15000);

let last = performance.now(), acc = 0;
setInterval(() => {
  const now = performance.now(); acc = Math.min(acc + (now - last) / 1000, 0.3); last = now;
  while (acc >= DT) {
    acc -= DT;
    for (const r of rooms.values()) {
      if (r.humans()) { r.empty = 0; r.update(); } else if ((r.empty += DT) > 60) rooms.delete(r.id);
    }
  }
}, 8);

server.listen(port, () => console.log(`Голуби на http://localhost:${port}`));
