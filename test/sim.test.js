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
  assert.equal(s.n, FLOCK); assert.equal(s.self, a.bird); assert.equal(snap.byteLength, 11 + 58 + FLOCK * 13);
  const q = quantize({ b: 3, mv: 1, my: 1.2, yaw: -2, pitch: 0.3 }); assert.ok(Math.abs(q.my - 1.2) < 1e-3);
});

test('мусорный ввод не ломает комнату', () => {
  const room = new Room('t', 5), a = room.join('<b>x</b>', () => {});
  assert.ok(!/[<>]/.test(a.name));
  room.input(a, new ArrayBuffer(3)); const v = new DataView(new ArrayBuffer(18)); v.setUint32(1, 1); v.setFloat32(5, NaN); v.setUint8(9, 255); room.input(a, v.buffer);
  for (let k = 0; k < 60; k++) room.update();
  assert.ok(room.birds.every((b) => Number.isFinite(b.p.x)));
});
