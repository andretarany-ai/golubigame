// Сеть без своего сервера: первый вошедший держит комнату в своём браузере, остальные соединяются с ним по WebRTC.
// Публичный брокер PeerJS нужен только для знакомства, игровой трафик идёт напрямую между игроками.
import { Peer } from 'peerjs';
import { Room, MAX_PLAYERS } from '../shared/room.js';
import { DT } from '../shared/sim.js';

const E = import.meta.env, BROKER = E.VITE_BROKER_PORT ? { host: 'localhost', port: +E.VITE_BROKER_PORT, path: '/' } : {};
const HUNTERS = E.VITE_HUNTERS ? +E.VITE_HUNTERS : undefined;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rid = () => 'g' + Array.from(crypto.getRandomValues(new Uint8Array(9)), (b) => b.toString(36)).join('');
const address = (mode, room, n) => `golubi1-${mode}-${[...(room.toLowerCase().replace(/\s+/g, ' ').trim() || '*')].map((c) => c.codePointAt(0).toString(36)).join('_')}-${n}`;

function openPeer(id) {
  return new Promise((ok, bad) => {
    const p = new Peer(id, { ...BROKER, debug: 0 }), to = setTimeout(() => { p.destroy(); bad(new Error('broker')); }, 12000);
    p.on('open', () => { clearTimeout(to); ok(p); });
    p.on('error', (e) => { if (p.open) return; clearTimeout(to); p.destroy(); bad(new Error(e.type === 'unavailable-id' ? 'taken' : 'broker')); });
  });
}
/** Второй канал без повторов: потерянный снимок не задерживает следующие. */
function fastChannel(conn, onData) {
  try {
    const ch = conn.peerConnection.createDataChannel('fast', { negotiated: true, id: 200, ordered: false, maxRetransmits: 0 });
    ch.binaryType = 'arraybuffer'; ch.onmessage = (e) => onData(e.data); return ch;
  } catch { return null; }
}
const put = (conn, fast, buf) => { const ch = fast?.readyState === 'open' ? fast : conn.dataChannel; if (ch?.readyState === 'open' && ch.bufferedAmount < 24000) ch.send(buf); };

function dial(peer, id, name, on) {
  return new Promise((ok) => {
    const conn = peer.connect(id, { serialization: 'raw', reliable: true }); let live = false, fast = null, seen = 0, watch = 0, over = false;
    const stop = (why) => { if (over) return; over = true; clearTimeout(to); clearInterval(watch); peer.off('error', fail); conn.close(); if (live) { peer.destroy(); on.lost(); } else ok(why); };
    const fail = (e) => { if (e.type === 'peer-unavailable') stop('absent'); };
    const to = setTimeout(() => stop('silent'), 14000); peer.on('error', fail);
    const data = (d) => {
      if (over) return; seen = performance.now();
      if (d instanceof ArrayBuffer) { if (live) on.snap(d); return; }
      let m; try { m = JSON.parse(d); } catch { return; }
      if (m.t === 'full') { stop('full'); return; }
      if (m.t === 'hello') {
        live = true; clearTimeout(to);
        watch = setInterval(() => { if (!document.hidden && performance.now() - seen > 7000) stop(); if (document.hidden) seen = performance.now(); }, 1000);
        ok({ host: false, tick() {}, send: (b) => put(conn, fast, b), close() { over = true; clearInterval(watch); peer.destroy(); } });
      }
      on.msg(m);
    };
    conn.on('open', () => { conn.dataChannel.binaryType = 'arraybuffer'; fast = fastChannel(conn, data); conn.send(JSON.stringify({ t: 'join', name })); });
    conn.on('data', data); conn.on('close', () => stop('silent')); conn.on('error', () => stop('silent'));
  });
}

/** Свой таймер в воркере: во вкладке на заднем плане обычные таймеры почти останавливаются. */
function ticker(fn) {
  try { const w = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),15)'], { type: 'text/javascript' }))); w.onmessage = fn; return () => w.terminate(); }
  catch { const i = setInterval(fn, 15); return () => clearInterval(i); }
}
function run(room) {
  let last = performance.now(), acc = 0;
  return ticker(() => { const t = performance.now(); acc = Math.min(acc + (t - last) / 1000, 0.25); last = t; while (acc >= DT) { acc -= DT; room.update(); } });
}

async function host(id, name, mode, on) {
  const peer = await openPeer(id), room = new Room(id, undefined, HUNTERS, mode), conns = new Set(); let over = false;
  peer.on('connection', (conn) => {
    let pl = null, fast = null, n = 0; const refill = setInterval(() => (n = 0), 1000);
    const send = (m) => { if (m instanceof ArrayBuffer) put(conn, fast, m); else if (conn.open) conn.send(JSON.stringify(m)); };
    const data = (d) => {
      if (++n > 120) return;
      if (d instanceof ArrayBuffer) { if (pl) room.input(pl, d); return; }
      let m; try { m = JSON.parse(d); } catch { return; }
      if (m?.t === 'join' && !pl) { if (room.humans() >= MAX_PLAYERS) { send({ t: 'full' }); setTimeout(() => conn.close(), 500); } else pl = room.join(m.name, send); }
    };
    const bye = () => { clearInterval(refill); conns.delete(conn); if (pl) { room.leave(pl); pl = null; } };
    conn.on('open', () => { conns.add(conn); conn.dataChannel.binaryType = 'arraybuffer'; fast = fastChannel(conn, data); });
    conn.on('data', data); conn.on('close', bye); conn.on('error', bye);
    conn.on('iceStateChanged', (s) => { if (s === 'failed' || s === 'closed') bye(); });
  });
  // связь с брокером нужна, чтобы могли войти новые; идущая игра от неё не зависит
  peer.on('disconnected', () => { if (!over) setTimeout(() => { if (!over && !peer.destroyed && peer.disconnected) peer.reconnect(); }, 1500); });
  const me = room.join(name, (m) => (m instanceof ArrayBuffer ? on.snap(m) : on.msg(m))), stop = run(room);
  // телефон усыпляет свёрнутую вкладку: гости уже ушли к новому хосту, возвращаемся к ним
  let hidden = 0; const vis = () => { if (document.hidden) hidden = performance.now(); else if (hidden && performance.now() - hidden > 9000 && !conns.size && matchMedia('(pointer: coarse)').matches) { close(); on.lost(); } };
  const close = () => { if (over) return; over = true; document.removeEventListener('visibilitychange', vis); removeEventListener('pagehide', close); stop(); for (const c of conns) c.close(); peer.destroy(); };
  document.addEventListener('visibilitychange', vis); addEventListener('pagehide', close);
  return { host: true, tick() {}, send: (b) => room.input(me, b), close };
}

/** Войти в комнату; если её никто не держит — держать самому. Гонка решается брокером: адрес достаётся первому. */
export async function online({ name, room, mode, on, status }) {
  let peer = null, n = 1;
  try {
    for (let k = 0; k < 12; k++) {
      peer ??= await openPeer(rid()); const id = address(mode, room, n), r = await dial(peer, id, name, on);
      if (typeof r === 'object') return r;
      peer.destroy(); peer = null;
      if (r === 'full') { if (room) throw new Error('full'); n++; continue; }
      if (r === 'absent') { try { return await host(id, name, mode, on); } catch (e) { if (e.message !== 'taken') throw e; } }
      status?.(r === 'silent' ? 'Хост не отвечает, пробуем ещё' : 'Подключаемся'); await sleep(300 + Math.random() * 1200);
    }
    throw new Error('silent');
  } finally { if (peer && !peer.open) peer.destroy(); }
}

/** Та же комната без сети. */
export function offline({ name, mode, on }) {
  const room = new Room('solo', undefined, HUNTERS ?? 6, mode); for (let i = 0; i < 90; i++) room.update();
  let acc = 0; const pl = room.join(name, (m) => (m instanceof ArrayBuffer ? on.snap(m) : on.msg(m)));
  return { host: true, close() {}, send: (b) => room.input(pl, b), tick(dt) { acc = Math.min(acc + dt, 0.2); while (acc >= DT) { acc -= DT; room.update(); } } };
}
