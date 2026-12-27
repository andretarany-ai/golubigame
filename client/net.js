import { Room } from '../shared/room.js';
import { DT } from '../shared/sim.js';

export function online(name, room, on) {
  return new Promise((ok, bad) => {
    const base = new URL('ws', location.href.split(/[?#]/)[0]); base.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    let ws; try { ws = new WebSocket(base); } catch (e) { bad(e); return; }
    ws.binaryType = 'arraybuffer'; let live = false; const to = setTimeout(() => ws.close(), 20000);
    const link = { send: (b) => ws.readyState === 1 && ws.send(b), close: () => { live = false; ws.close(); }, tick() {} };
    ws.onopen = () => ws.send(JSON.stringify({ t: 'join', name, room }));
    ws.onmessage = (e) => { if (typeof e.data !== 'string') { on.snap(e.data); return; } const m = JSON.parse(e.data); if (m.t === 'full') { clearTimeout(to); bad(new Error('full')); return; } if (m.t === 'hello') { live = true; clearTimeout(to); ok(link); } on.msg(m); };
    ws.onclose = () => { clearTimeout(to); if (live) on.lost(); else bad(new Error('closed')); };
  });
}
/** Та же комната, но в этой вкладке. */
export function offline(name, on) {
  const room = new Room('solo'); for (let i = 0; i < 240; i++) room.update();
  let acc = 0; const pl = room.join(name, (m) => (m instanceof ArrayBuffer ? on.snap(m) : on.msg(m)));
  return { send: (b) => room.input(pl, b), close() {}, tick(dt) { acc = Math.min(acc + dt, 0.2); while (acc >= DT) { acc -= DT; room.update(); } } };
}
