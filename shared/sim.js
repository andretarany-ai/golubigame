// Физика голубя. Один и тот же шаг для людей и ботов: по походке их не отличить.
import { COLLIDERS, CEILING, ROOF, groundAt, inside } from './world.js';

export const TICK = 30, DT = 1 / TICK;
export const B = { JUMP: 1, RUN: 2, AIM: 4, PECK: 8, COO: 16, PREEN: 32, SIT: 64, FIRE: 128 };
export const ACT = { NONE: 0, PECK: 1, COO: 2, PREEN: 3, SIT: 4 };
export const F = { GROUND: 1, FLAP: 2, DEAD: 4, RUN: 8 };

export const WALK = 0.52, RUN = 1.35, AIMWALK = 0.28;
const FLY = 3.9, FLYSLOW = 2.5;
export const DRAW_T = 0.6, RELOAD = 1.7, WING = 3.2;
const R = 0.1, H = 0.27;

export const wrap = (a) => { a = (a + Math.PI) % (2 * Math.PI); return a < 0 ? a + Math.PI : a - Math.PI; };
export const emptyInput = () => ({ b: 0, mv: 0, my: 0, yaw: 0, pitch: 0 });

export function makeBody(x = 0, y = 0, z = 0, yaw = 0) {
  return { x, y, z, vx: 0, vy: 0, vz: 0, yaw, pitch: 0, wing: WING, gun: 0, reload: 0, coo: 0, air: 0, ground: 1, flap: 0, run: 0, act: 0, jumpHeld: 0, dead: 0, ko: 0 };
}
export const BODY_F32 = ['x', 'y', 'z', 'vx', 'vy', 'vz', 'yaw', 'pitch', 'wing', 'gun', 'reload', 'coo', 'air'];
export const BODY_U8 = ['ground', 'flap', 'run', 'act', 'jumpHeld', 'dead', 'ko'];

const approach = (v, t, d) => (v < t ? Math.min(t, v + d) : Math.max(t, v - d));

/** in: b — кнопки, mv — идём ли, my — курс движения, yaw/pitch — взгляд. Возвращает true в тик выстрела. */
export function step(p, i, dt = DT) {
  if (p.dead) {
    p.vy -= 9.8 * dt; p.y += p.vy * dt;
    p.vx *= 0.96; p.vz *= 0.96; p.x += p.vx * dt; p.z += p.vz * dt;
    collide(p);
    const g = groundAt(p.x, p.z, p.y + 0.08);
    if (p.y <= g) { p.y = g; p.vy = 0; p.vx *= 0.7; p.vz *= 0.7; }
    return false;
  }
  const b = i.b;
  p.pitch = i.pitch;
  p.reload = Math.max(0, p.reload - dt);

  // пистолет достаётся только стоя на опоре
  // в нокауте выстреливший не может сразу спрятать оружие: перезаряжается у всех на виду
  const aim = ((b & B.AIM) || (p.ko && p.reload > 0)) && p.ground;
  p.gun = approach(p.gun, aim ? 1 : 0, dt / (aim ? DRAW_T : 0.35));
  const armed = p.gun > 0.02;

  const jump = b & B.JUMP;
  const pressed = jump && !p.jumpHeld;
  p.jumpHeld = jump ? 1 : 0;

  let want = i.mv ? 1 : 0;
  const head = armed ? i.yaw : i.my;
  const diff = wrap(head - p.yaw);

  if (p.ground) {
    p.flap = 0; p.air = 0;
    p.wing = Math.min(WING, p.wing + dt * 1.6);

    if (p.coo > 0) p.coo = Math.max(0, p.coo - dt);
    if (want || armed || jump) { p.coo = 0; p.act = 0; }
    else if (b & B.PECK) p.act = ACT.PECK;
    else if (p.coo > 0) p.act = ACT.COO;
    else if (b & B.COO) { p.coo = 1.9; p.act = ACT.COO; }
    else if (b & B.PREEN) p.act = ACT.PREEN;
    else if (b & B.SIT) p.act = ACT.SIT;
    else p.act = 0;

    p.run = want && (b & B.RUN) && !armed ? 1 : 0;
    const max = armed ? AIMWALK : p.run ? RUN : WALK;
    if (want || armed) p.yaw = wrap(p.yaw + Math.max(-1, Math.min(1, diff * 5)) * (armed ? 9 : 6.5) * dt);
    let tx = 0, tz = 0;
    if (want) {
      const dir = armed ? i.my : p.yaw;
      const k = armed ? 1 : Math.max(0, Math.cos(diff));
      tx = Math.sin(dir) * max * k; tz = Math.cos(dir) * max * k;
    }
    const a = 7 * dt;
    p.vx = approach(p.vx, tx, a); p.vz = approach(p.vz, tz, a);
    p.vy = 0;
    if (pressed && !armed) { p.vy = 1.75; p.ground = 0; p.wing = Math.max(p.wing, 0.5); }
  } else {
    p.act = 0; p.coo = 0; p.run = 0;
    p.air += dt;
    if (want) p.yaw = wrap(p.yaw + Math.max(-1, Math.min(1, diff * 3)) * 4.2 * dt);
    p.flap = jump && p.wing > 0 && (p.air > 0.16 || p.flap || pressed) ? 1 : 0;
    const sp = want ? (b & B.RUN ? FLY : FLYSLOW) : 0;
    const k = Math.max(0.15, Math.cos(diff));
    const acc = (p.flap ? 7 : 4.5) * dt;
    p.vx = approach(p.vx, Math.sin(p.yaw) * sp * k, acc);
    p.vz = approach(p.vz, Math.cos(p.yaw) * sp * k, acc);
    if (p.flap) { p.wing -= dt; p.vy = approach(p.vy, 1.9, 13 * dt); }
    else {
      const sink = -1.15 - 0.6 * (1 - Math.min(1, Math.hypot(p.vx, p.vz) / 2.2));
      p.vy = p.vy > sink ? Math.max(sink, p.vy - 6.2 * dt) : approach(p.vy, sink, 9 * dt);
    }
  }

  p.x += p.vx * dt; p.z += p.vz * dt; p.y += p.vy * dt;
  if (p.y > CEILING) { p.y = CEILING; if (p.vy > 0) p.vy = 0; }
  collide(p);

  const g = groundAt(p.x, p.z, Math.max(p.y, p.y - p.vy * dt) + 0.055);
  if (p.ground) {
    if (p.y - g > 0.07) { p.ground = 0; p.air = 0.2; p.vy = 0; }
    else p.y = approach(p.y, g, 0.9 * dt + Math.abs(p.y - g) * 0.4);
  } else if (p.vy <= 0 && p.y <= g) {
    p.y = g; p.vy = 0; p.ground = 1; p.flap = 0;
    p.vx *= 0.45; p.vz *= 0.45;
  }

  if ((b & B.FIRE) && p.gun >= 1 && p.reload <= 0) { p.reload = RELOAD; return true; }
  return false;
}

function collide(p) {
  for (const c of COLLIDERS) {
    if (c.y1 <= p.y + 0.055 || c.y0 >= p.y + H || !inside(c, p.x, p.z, R)) continue;
    // удар макушкой снизу
    if (p.vy > 0 && c.y0 > p.y + H - 0.09) { p.y = c.y0 - H; p.vy = 0; continue; }
    if (c.t === 0) {
      const l = p.x - (c.x0 - R), r = c.x1 + R - p.x, n = p.z - (c.z0 - R), f = c.z1 + R - p.z;
      const m = Math.min(l, r, n, f);
      if (m === l) { p.x -= l; if (p.vx > 0) p.vx = 0; }
      else if (m === r) { p.x += r; if (p.vx < 0) p.vx = 0; }
      else if (m === n) { p.z -= n; if (p.vz > 0) p.vz = 0; }
      else { p.z += f; if (p.vz < 0) p.vz = 0; }
    } else {
      const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz) || 1e-3, k = (c.r + R) / d;
      p.x = c.x + dx * k; p.z = c.z + dz * k;
    }
  }
  const ex = ROOF.hx - 0.06, ez = ROOF.hz - 0.06;
  if (p.x > ex) { p.x = ex; p.vx = 0; } else if (p.x < -ex) { p.x = -ex; p.vx = 0; }
  if (p.z > ez) { p.z = ez; p.vz = 0; } else if (p.z < -ez) { p.z = -ez; p.vz = 0; }
}

/** Точка у плеча, через которую проходит линия прицеливания (камера стоит позади неё на той же прямой). */
export function aimLine(p, yaw, pitch) {
  const cp = Math.cos(pitch), s = Math.sin(yaw), c = Math.cos(yaw), side = 0.13;
  return { ox: p.x - c * side, oy: p.y + 0.34, oz: p.z + s * side, dx: s * cp, dy: Math.sin(pitch), dz: c * cp };
}

const sphere = (o, x, y, z, r) => {
  const ex = o.ox - x, ey = o.oy - y, ez = o.oz - z;
  const b = ex * o.dx + ey * o.dy + ez * o.dz, D = b * b - (ex * ex + ey * ey + ez * ez - r * r);
  if (D < 0) return Infinity;
  const t = -b - Math.sqrt(D);
  return t > 0 ? t : Infinity;
};
/** Попадание луча в голубя: корпус и голова. */
export function rayPigeon(o, x, y, z, yaw) {
  const s = Math.sin(yaw), c = Math.cos(yaw);
  return Math.min(sphere(o, x, y + 0.15, z, 0.092), sphere(o, x + s * 0.09, y + 0.25, z + c * 0.09, 0.05), sphere(o, x - s * 0.08, y + 0.14, z - c * 0.08, 0.055));
}

export function mulberry(a) {
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
