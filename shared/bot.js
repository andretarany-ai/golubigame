// Поведение голубей. Бот выдаёт такой же ввод, как человек, и ничего не телепортирует.
import { COLLIDERS, ROOF, groundAt, inside } from './world.js';
import { B, wrap, emptyInput, WALK } from './sim.js';

const PERCH = COLLIDERS.filter((c) => c.perch > 0);
const PERCH_SUM = PERCH.reduce((s, c) => s + c.perch, 0);

export function randomPerch(rnd) {
  let k = rnd() * PERCH_SUM, c = PERCH[0];
  for (const q of PERCH) { k -= q.perch; if (k <= 0) { c = q; break; } }
  if (c.t === 0) {
    const m = 0.08;
    return { x: c.x0 + m + rnd() * Math.max(0, c.x1 - c.x0 - 2 * m), z: c.z0 + m + rnd() * Math.max(0, c.z1 - c.z0 - 2 * m), y: c.y1 };
  }
  const a = rnd() * 6.283, r = c.r * 0.6 * Math.sqrt(rnd());
  return { x: c.x + Math.cos(a) * r, z: c.z + Math.sin(a) * r, y: c.y1 };
}
export function randomGround(rnd, near, r) {
  for (let i = 0; i < 30; i++) {
    let x, z;
    if (near) { const a = rnd() * 6.283, d = Math.sqrt(rnd()) * r; x = near.x + Math.cos(a) * d; z = near.z + Math.sin(a) * d; }
    else { x = (rnd() * 2 - 1) * (ROOF.hx - 0.6); z = (rnd() * 2 - 1) * (ROOF.hz - 0.6); }
    if (Math.abs(x) > ROOF.hx - 0.5 || Math.abs(z) > ROOF.hz - 0.5) continue;
    if (!COLLIDERS.some((c) => c.y0 < 0.3 && inside(c, x, z, 0.14))) return { x, z, y: 0 };
  }
  return { x: 0, z: 0, y: 0 };
}

export class Brain {
  constructor(rnd) {
    this.r = rnd; this.i = emptyInput(); this.i.yaw = rnd() * 6 - 3;
    this.s = 'idle'; this.t = rnd() * 4; this.tx = 0; this.tz = 0; this.ty = 0;
    this.stuck = 0; this.wob = rnd() * 10; this.lazy = 0.6 + rnd() * 0.9; this.run = false;
  }
  go(s, t) { this.s = s; this.t = t; this.stuck = 0; this.k = 0; }
  flyTo(p) { this.tx = p.x; this.tz = p.z; this.ty = p.y; this.fast = this.r() < 0.75; this.go('fly', 7); }
  panic(p, fx, fz) {
    const a = Math.atan2(p.x - fx, p.z - fz) + (this.r() - 0.5) * 1.8, d = 3 + this.r() * 5;
    const q = this.r() < 0.45 ? randomPerch(this.r) : randomGround(this.r, { x: p.x + Math.sin(a) * d, z: p.z + Math.cos(a) * d }, 2);
    this.flyTo(q); this.fast = true;
  }
  walkTo(x, z, run) { this.tx = x; this.tz = z; this.run = !!run; this.go('walk', 3 + Math.hypot(x - 0, z - 0) * 0.2 + this.r() * 7); }

  pick(p, room) {
    const r = this.r, up = p.y > 0.05;
    const pile = room.nearPile(p.x, p.z, 5.5);
    if (pile && r() < 0.55) {
      const a = r() * 6.283, d = 0.12 + r() * 0.55, x = pile.x + Math.cos(a) * d, z = pile.z + Math.sin(a) * d;
      if (Math.hypot(p.x - pile.x, p.z - pile.z) < 0.75 && !up) return this.go(r() < 0.8 ? 'peck' : 'idle', 1 + r() * 3);
      return up ? this.flyTo({ x, z, y: 0 }) : this.walkTo(x, z, r() < 0.45);
    }
    const k = r();
    if (up) { // сидим на парапете, трубе, кондиционере
      if (k < 0.34) return this.go('idle', 1.5 + r() * 5 * this.lazy);
      if (k < 0.46) return this.go('preen', 2 + r() * 4);
      if (k < 0.55) return this.go('sit', 5 + r() * 14);
      if (k < 0.63) return this.go('coo', 2);
      if (k < 0.82) { // пройтись вдоль карниза
        const c = COLLIDERS.find((q) => Math.abs(q.y1 - p.y) < 0.03 && inside(q, p.x, p.z, 0.05));
        if (c && c.t === 0) return this.walkTo(
          Math.min(c.x1 - 0.08, Math.max(c.x0 + 0.08, p.x + (r() - 0.5) * 4)), Math.min(c.z1 - 0.08, Math.max(c.z0 + 0.08, p.z + (r() - 0.5) * 4)));
        return this.go('idle', 2);
      }
      return this.flyTo(r() < 0.7 ? randomGround(r, p, 6) : randomPerch(r));
    }
    if (k < 0.17) return this.go('idle', 0.6 + r() * 3.4 * this.lazy);
    if (k < 0.24) return this.go('look', 0.5 + r() * 1.2);
    if (k < 0.43) return this.go('forage', 5 + r() * 9);
    if (k < 0.62) { const q = randomGround(r, p, 1.2 + r() * 5); return this.walkTo(q.x, q.z, r() < 0.12); }
    if (k < 0.67) { const q = randomGround(r); return this.walkTo(q.x, q.z, r() < 0.3); }
    if (k < 0.73) return this.go('preen', 2 + r() * 4);
    if (k < 0.78) return this.go('sit', 5 + r() * 12);
    if (k < 0.83) return this.go('coo', 2);
    if (k < 0.865) return this.go('court', 4 + r() * 4);
    if (k < 0.9) return this.go('hop', 0.3 + r() * 1.2);
    if (k < 0.925) { this.flap = 0.25 + r() * 0.7; return this.go('flutter', 3); }
    if (k < 0.94) { this.dir = r() * 6.28; return this.go('jitter', 1.5 + r() * 2.5); }
    return this.flyTo(r() < 0.72 ? randomPerch(r) : randomGround(r, p, 8));
  }

  think(p, room, dt) {
    const i = this.i, r = this.r;
    i.b = 0; i.mv = 0;
    this.t -= dt; this.wob += dt;
    if (p.dead) return i;
    if (this.t <= 0 && (p.ground || this.s !== 'fly')) this.pick(p, room);
    switch (this.s) {
      case 'look': i.my = wrap(i.my + (r() < 0.04 ? (r() - 0.5) * 2.4 : 0)); i.mv = 0; break;
      case 'peck': i.b = B.PECK; if (r() < 0.012) this.t = 0; break;
      case 'coo': if (this.t > 0.4) i.b = B.COO; break;
      case 'preen': i.b = B.PREEN; break;
      case 'sit': i.b = B.SIT; break;
      case 'court': // кавалер кружит и воркует
        if (this.k > 0) { this.k -= dt; i.b = B.COO; } else { i.mv = 1; i.my = wrap(p.yaw + 0.55); if (r() < 0.025) this.k = 1.9; }
        break;
      case 'jitter': // суетливый: дёргается, как живой игрок
        if (r() < 0.05) this.dir = wrap(this.dir + (r() < 0.5 ? 1.57 : -1.57));
        if (r() < 0.02) i.b |= B.JUMP;
        i.mv = r() < 0.9 ? 1 : 0; i.my = this.dir; if (this.t > 2.4) i.b |= B.RUN;
        break;
      case 'forage': // шаг-два, клюнуть, снова шаг
        if (this.k > 0) { this.k -= dt; i.b = B.PECK; }
        else {
          i.mv = 1; if (r() < 0.05) this.dir = p.yaw + (r() - 0.5) * 1.9;
          i.my = wrap(this.dir ?? p.yaw); this.avoid(p, i, dt);
          if (r() < 0.028) this.k = 0.4 + r() * 1.5;
        }
        break;
      case 'walk': {
        const dx = this.tx - p.x, dz = this.tz - p.z, d = Math.hypot(dx, dz);
        if (d < 0.12) { this.t = 0; break; }
        i.mv = 1; if (this.run) i.b |= B.RUN;
        i.my = wrap(Math.atan2(dx, dz) + Math.sin(this.wob * 0.9) * Math.min(0.5, d * 0.25));
        if (this.avoid(p, i, dt)) this.t = 0;
        break;
      }
      case 'hop': if (!this.k) { i.b |= B.JUMP; this.k = 1; } if (r() < 0.5) i.mv = 1; break;
      case 'flutter':
        this.flap -= dt;
        if (this.flap > 0) i.b |= B.JUMP; else if (p.ground) this.t = 0;
        break;
      case 'fly': this.fly(p, i, dt); break;
    }
    // край: не сваливаться с карниза случайно
    if (p.ground && i.mv && p.y > 0.3 && this.s !== 'walk') {
      const ax = p.x + Math.sin(i.my) * 0.16, az = p.z + Math.cos(i.my) * 0.16;
      if (groundAt(ax, az, p.y + 0.05, 0) < p.y - 0.08) { this.dir = wrap(i.my + 2 + r()); i.my = this.dir; }
    }
    if (i.b & B.JUMP && this.s !== 'fly' && this.s !== 'flutter' && !p.ground) i.b &= ~B.JUMP;
    return i;
  }

  avoid(p, i, dt) {
    const v = Math.hypot(p.vx, p.vz);
    this.stuck = v < WALK * 0.35 ? this.stuck + dt : Math.max(0, this.stuck - dt * 2);
    if (this.stuck > 0.55) { this.dir = wrap(p.yaw + (this.r() < 0.5 ? 1.6 : -1.6)); this.stuck = 0; if (this.s === 'forage') i.my = this.dir; return true; }
    return false;
  }

  fly(p, i, dt) {
    const dx = this.tx - p.x, dz = this.tz - p.z, d = Math.hypot(dx, dz);
    if (this.k && p.ground) { this.t = 0; return; }
    if (this.t < -6) { this.t = 0; this.s = 'idle'; return; }
    if (!p.ground) this.k = 1;
    const v = Math.hypot(p.vx, p.vz);
    this.stuck = v < 0.3 && d > 0.5 ? this.stuck + dt : 0;
    const cruise = this.ty + (d > 2.5 ? 0.9 : 0.14 + d * 0.32) + (this.stuck > 0.4 ? 3 : 0);
    // у самой цели складываем крылья и опускаемся, выше только если не дотянули до карниза
    if (p.ground || p.y < (d < 0.4 ? this.ty + 0.03 : cruise)) i.b |= B.JUMP;
    if (p.ground && p.jumpHeld) i.b &= ~B.JUMP; // переотпустить для нового прыжка
    i.my = d > 0.08 ? Math.atan2(dx, dz) : p.yaw;
    const face = Math.cos(wrap(i.my - p.yaw));
    // тормозим заранее: иначе радиус разворота больше расстояния до цели
    i.mv = d > 0.12 && (face > 0.75 || d > 1.5) && v < 0.5 + d * 2.2 ? 1 : 0;
    if (!i.mv && d > 0.12 && face <= 0.75 && v < 0.4) i.mv = 1;
    if (this.fast && d > 1.6) i.b |= B.RUN;
  }
}
