import test from 'node:test';
import assert from 'node:assert/strict';
import { Room, FLOCK } from '../shared/room.js';
import { step, makeBody, emptyInput, B, aimLine, WALK } from '../shared/sim.js';
import { decodeSnap, encodeInput, quantize } from '../shared/protocol.js';
import { COLLIDERS, inside, ROOF } from '../shared/world.js';

const free = () => makeBody(0, 0, 0.8, 0);

test('ходьба, прыжок, полёт и посадка', () => {
  const p = free(), i = emptyInput(); i.mv = 1; i.my = 0;
  for (let k = 0; k < 30; k++) step(p, i);
  assert.ok(Math.abs(p.vz - WALK) < 0.02);
  i.mv = 0; i.b = B.JUMP; let top = 0;
  for (let k = 0; k < 60; k++) { step(p, i); top = Math.max(top, p.y); }
  assert.ok(top > 1.5, 'взлёт ' + top);
  i.b = 0; for (let k = 0; k < 150; k++) step(p, i);
  assert.equal(p.ground, 1); assert.equal(p.y, 0);
});

test('запас крыла конечен: висеть вечно нельзя', () => {
  const p = free(), i = emptyInput(); i.b = B.JUMP;
  let landed = false; for (let k = 0; k < 600; k++) { step(p, i); if (k > 60 && p.ground) landed = true; }
  assert.ok(landed);
});

test('пистолет достаётся не мгновенно и только на земле', () => {
  const p = free(), i = emptyInput(); i.b = B.AIM | B.FIRE;
  let t = 0; while (!step(p, i)) assert.ok(++t < 60);
  assert.ok(t >= 16 && t < 22, 't=' + t);
});

test('стая 3 минуты: никто не застрял в стенах и не улетел, все поведения встречаются', () => {
  const room = new Room('t', 7), seen = new Set(); let air = 0, moved = 0;
  const start = room.birds.map((b) => [b.p.x, b.p.z]);
  for (let k = 0; k < 30 * 180; k++) {
    room.update();
    if (k % 15) continue;
    for (const b of room.birds) {
      const p = b.p; seen.add(p.act); if (!p.ground) air++;
      assert.ok([p.x, p.y, p.z, p.yaw, p.vy].every(Number.isFinite));
      assert.ok(Math.abs(p.x) <= ROOF.hx && Math.abs(p.z) <= ROOF.hz && p.y > -0.01);
      if (!p.dead) for (const c of COLLIDERS) if (p.y > c.y0 && p.y < c.y1 - 0.12) assert.ok(!inside(c, p.x, p.z, -0.06), JSON.stringify([p.x, p.y, p.z, c]));
    }
  }
  room.birds.forEach((b, n) => { if (Math.hypot(b.p.x - start[n][0], b.p.z - start[n][1]) > 1) moved++; });
  const share = air / (FLOCK * 360);
  assert.equal(seen.size, 5); assert.ok(moved > FLOCK * 0.7, 'сдвинулись ' + moved);
  assert.ok(share > 0.03 && share < 0.3, 'в воздухе ' + share);
});

test('человек стреляет в человека: очки, смерть, вселение в другое тело', () => {
  const room = new Room('t', 3), log = [[], []];
  const a = room.join('Аня', (m) => log[0].push(m)), b = room.join('Борис', (m) => log[1].push(m));
  const pa = room.birds[a.bird], pb = room.birds[b.bird], body = b.bird;
  room.birds.forEach((q) => { if (q !== pa && q !== pb) { q.p.dead = 1; q.deadT = 99; } });
  Object.assign(pa.p, free()); Object.assign(pb.p, makeBody(0, 0, 3.5, 0));
  let yaw = 0, pitch = 0;
  for (let k = 0; k < 4; k++) { const o = aimLine(pa.p, yaw, pitch); yaw = Math.atan2(pb.p.x - o.ox, pb.p.z - o.oz); pitch = Math.atan2(pb.p.y + 0.15 - o.oy, Math.hypot(pb.p.x - o.ox, pb.p.z - o.oz)); }
  for (let s = 1; s <= 25; s++) { room.input(a, encodeInput(s, room.tick, { b: B.AIM | (s > 20 ? B.FIRE : 0), mv: 0, my: 0, yaw, pitch })); room.update(); }
  assert.equal(a.score, 3); assert.equal(b.deaths, 1);
  assert.ok(log[1].some((m) => m.t === 'dead' && m.by === 'Аня'));
  room.birds.forEach((q) => { if (q !== pb) q.p.dead = q === pb ? 1 : 0; });
  for (let k = 0; k < 130; k++) room.update();
  assert.notEqual(b.bird, body); assert.ok(!room.birds[b.bird].p.dead);
});

test('снимок не выдаёт, кто человек', () => {
  const room = new Room('t', 5); let snap;
  const a = room.join('A', (m) => { if (m instanceof ArrayBuffer) snap = m; }); room.join('B', () => {});
  for (let k = 0; k < 4; k++) room.update();
  const s = decodeSnap(snap);
  assert.equal(s.n, FLOCK); assert.equal(s.self, a.bird); assert.equal(snap.byteLength, 11 + 59 + FLOCK * 13);
  const q = quantize({ b: 3, mv: 1, my: 1.2, yaw: -2, pitch: 0.3 }); assert.ok(Math.abs(q.my - 1.2) < 1e-3);
});

test('мусорный ввод не ломает комнату', () => {
  const room = new Room('t', 5), a = room.join('<b>x</b>', () => {});
  assert.ok(!/[<>]/.test(a.name));
  room.input(a, new ArrayBuffer(3)); const v = new DataView(new ArrayBuffer(18)); v.setUint32(1, 1); v.setFloat32(5, NaN); v.setUint8(9, 255); room.input(a, v.buffer);
  for (let k = 0; k < 60; k++) room.update();
  assert.ok(room.birds.every((b) => Number.isFinite(b.p.x)));
});

const koRoom = (n) => { const r = new Room('k', 11, 0, 'ko'), log = [], pl = []; for (let k = 0; k < n; k++) { log.push([]); pl.push(r.join('P' + k, (m) => log[k].push(m))); } return { r, log, pl }; };
const kill = (r, by, who) => { // прямой выстрел в упор без помех
  const a = r.birds[by.bird], v = r.birds[who.bird]; Object.assign(a.p, { x: 0, y: 0, z: 0.8, ground: 1 }); Object.assign(v.p, { x: 0, y: 0, z: 2.2, ground: 1 });
  r.birds.forEach((q) => { if (q !== a && q !== v && Math.abs(q.p.x) < 1 && q.p.z > 0 && q.p.z < 4) q.p.x = 5; });
  let yaw = 0, pitch = 0; for (let k = 0; k < 5; k++) { const o = aimLine(a.p, yaw, pitch); yaw = Math.atan2(-o.ox, 2.2 - o.oz); pitch = Math.atan2(0.15 - o.oy, Math.hypot(o.ox, 2.2 - o.oz)); }
  by.view = r.tick; r.fire(by, a, { yaw, pitch });
};

test('нокаут: убитый выбывает, последний живой побеждает, затем все снова в игре', () => {
  const { r, log, pl } = koRoom(3); assert.equal(r.players.size, 3);
  for (let k = 0; k < 30; k++) r.update();
  kill(r, pl[0], pl[1]); for (let k = 0; k < 100; k++) r.update();
  assert.equal(pl[1].out, true); assert.equal(pl[1].bird, -1); assert.equal(r.phase, 'play');
  assert.ok(log[1].some((m) => m.t === 'out' && m.see.length === 2)); assert.ok(!log[2].some((m) => m.t === 'out'), 'живым чужие тела не сообщаются');
  assert.equal(decodeSnap(log[1].filter((m) => m instanceof ArrayBuffer).at(-1)).self, 255);
  kill(r, pl[2], pl[0]); for (let k = 0; k < 12; k++) r.update();
  assert.equal(r.phase, 'break'); assert.equal(pl[2].wins, 1); assert.equal(r.winner, pl[2].id);
  for (let k = 0; k < 30 * 9; k++) r.update();
  assert.equal(r.phase, 'play'); assert.ok(pl.every((p) => !p.out && p.bird >= 0)); assert.equal(pl[2].wins, 1);
});

test('нокаут: выстреливший не может сразу спрятать пистолет и улететь', () => {
  const p = free(), i = emptyInput(); p.ko = 1; i.b = B.AIM | B.FIRE; while (!step(p, i));
  i.b = B.JUMP; for (let k = 0; k < 45; k++) { step(p, i); assert.ok(p.gun > 0.95 && p.ground, 'тик ' + k); }
  for (let k = 0; k < 20; k++) step(p, i); assert.ok(p.gun < 0.1);
});

test('нокаут: вошедший посреди раунда занимает место бота или ждёт', () => {
  const a = new Room('k', 4, 5, 'ko'); a.join('A', () => {}); for (let k = 0; k < 600; k++) a.update();
  if (a.phase === 'play') { const n = a.players.size, b = a.join('B', () => {}); assert.ok(!b.out || !a.alive().some((p) => p.ai)); assert.ok(a.players.size <= n + 1); }
  const { r, pl } = koRoom(2); for (let k = 0; k < 500; k++) r.update(); const c = r.join('C', () => {});
  assert.equal(c.out, true); r.leave(pl[0]); for (let k = 0; k < 10; k++) r.update(); assert.equal(r.phase, 'break');
  for (let k = 0; k < 300; k++) r.update(); assert.equal(c.out, false);
});

test('нокаут с ботами-охотниками доигрывается сам много раундов', () => {
  const r = new Room('k', 9, 5, 'ko'); let ends = 0, was = 'play'; r.join('A', () => {});
  for (let k = 0; k < 30 * 600; k++) { r.update(); if (r.phase !== was) { was = r.phase; if (was === 'break') ends++; } assert.ok(r.players.size === 5); }
  assert.ok(ends >= 2, 'раундов ' + ends);
});

test('нокаут не заканчивается, пока на крышу никто не зашёл', () => {
  const r = new Room('k', 5, 6, 'ko'); for (let k = 0; k < 90; k++) r.update();
  const a = r.join('A', () => {}); for (let k = 0; k < 30; k++) r.update();
  assert.equal(r.phase, 'play'); assert.equal(a.out, false); assert.ok(a.bird >= 0);
});
