// Комната: авторитетная симуляция. Работает и в Node, и прямо в браузере (тренировка).
import { ROOF, rayWorld } from './world.js';
import { B, TICK, DT, step, makeBody, emptyInput, aimLine, rayPigeon, wrap, mulberry, DRAW_T } from './sim.js';
import { Brain, randomPerch, randomGround } from './bot.js';
import { encodeSnap, decodeInput } from './protocol.js';

export const FLOCK = 128, ROUND = 300, BREAK = 12, KO_ROUND = 240, KO_BREAK = 8, MIN_HUNTERS = 5, MAX_PLAYERS = 12;
export const MODES = ['score', 'ko'];
export const PTS = { human: 3, bird: -1, grain: 1 };
const HIST = 45, SNAP_EVERY = 2;
const AI_NAMES = ['Сизарь', 'Батон', 'Гражданин Гуль', 'Чердачный', 'Турман', 'Перо', 'Карниз', 'Дядя Витя'];

export class Room {
  constructor(id = 'main', seed = (Math.random() * 1e9) | 0, hunters = MIN_HUNTERS, mode = 'score') {
    this.id = id; this.mode = mode; this.ko = mode === 'ko'; this.hunters = hunters; this.rnd = mulberry(seed); this.tick = 0;
    this.players = new Map(); this.next = 1; this.empty = 0;
    this.birds = Array.from({ length: FLOCK }, () => this.makeBird());
    this.piles = []; this.pileT = 6; this.pileId = 1; this.spook = 30;
    this.phase = 'play'; this.time = this.ko ? KO_ROUND : ROUND; this.dirty = true;
    this.balance();
  }
  makeBird() {
    const q = this.rnd() < 0.3 ? randomPerch(this.rnd) : randomGround(this.rnd);
    return { p: makeBody(q.x, q.y, q.z, this.rnd() * 6.28 - 3.14), brain: new Brain(this.rnd), owner: null, gen: 0, deadT: 0, h: new Float32Array(HIST * 4) };
  }

  // ---------- участники ----------
  join(name, send, ai = false) {
    const id = this.next++;
    const pl = { id, name: cleanName(name) || 'Голубь ' + id, send, ai, bird: -1, queue: [], last: emptyInput(), ack: 0, view: 0, score: 0, wins: 0, out: false, kills: 0, miss: 0, deaths: 0, respawn: 0, grain: 0, hunt: null, huntT: 12 + this.rnd() * 25, sus: new Map() };
    this.players.set(id, pl);
    // в нокаут посреди раунда входят на место живого бота-охотника; если свободных нет — смотрят до следующего раунда
    if (this.ko && !ai && this.phase === 'play' && this.humans() > 1 && this.time < KO_ROUND - 15) {
      const sub = [...this.players.values()].find((p) => p.ai && !p.out);
      if (sub) { this.leave(sub); this.possess(pl); } else pl.out = true;
    } else this.possess(pl);
    this.balance(); this.dirty = true;
    if (!ai) this.empty = 0;
    pl.send?.({ t: 'hello', id, mode: this.mode, tick: this.tick, piles: this.piles, phase: this.phase, time: this.time });
    if (pl.out) this.spectate(pl);
    return pl;
  }
  leave(pl) {
    if (!this.players.delete(pl.id)) return;
    this.release(pl); this.balance(); this.dirty = true;
  }
  humans() { let n = 0; for (const p of this.players.values()) if (!p.ai) n++; return n; }
  balance() {
    const ai = [...this.players.values()].filter((p) => p.ai), need = Math.max(0, this.hunters - this.humans());
    if (this._bal) return;
    if (this.ko && this.phase === 'play' && this.tick > 0 && this.humans() !== 1) return; // состав раунда нокаута не меняем
    this._bal = true;
    for (let i = ai.length; i < need; i++) {
      const used = new Set([...this.players.values()].map((p) => p.name));
      this.join(AI_NAMES.find((n) => !used.has(n)) || 'Сизарь II', null, true);
    }
    for (const p of ai.slice(need)) this.leave(p);
    this._bal = false;
  }
  /** Вселяемся в уже гуляющего голубя: появления из воздуха никто не увидит. */
  possess(pl) {
    const free = this.birds.map((b, i) => i).filter((i) => !this.birds[i].owner && !this.birds[i].p.dead && this.birds[i].p.ground);
    const pool = free.length ? free : this.birds.map((b, i) => i).filter((i) => !this.birds[i].owner);
    let best = -1, bs = -1;
    for (let k = 0; k < 5; k++) { // подальше от остальных участников
      const i = pool[(this.rnd() * pool.length) | 0], b = this.birds[i].p;
      let d = 20; for (const o of this.players.values()) if (o.bird >= 0) d = Math.min(d, Math.hypot(this.birds[o.bird].p.x - b.x, this.birds[o.bird].p.z - b.z));
      if (d > bs) { bs = d; best = i; }
    }
    pl.bird = best; pl.queue.length = 0; pl.last = emptyInput(); pl.respawn = 0; pl.grain = 0; pl.hunt = null;
    const b = this.birds[best]; pl.out = false; b.p.ko = this.ko ? 1 : 0; b.p.gun = 0; pl.last.my = pl.last.yaw = b.p.yaw; b.owner = pl;
    pl.send?.({ t: 'body', i: best, yaw: b.p.yaw });
  }
  release(pl) {
    const b = this.birds[pl.bird];
    if (b && b.owner === pl) { b.owner = null; b.p.ko = 0; b.brain.i.my = b.p.yaw; b.brain.go('idle', 0.5 + this.rnd() * 2); }
    pl.bird = -1;
  }
  input(pl, buf) {
    if (buf.byteLength !== 18) return;
    const i = decodeInput(buf);
    if (pl.queue.length < 12 && i.seq > (pl.queue.at(-1)?.seq ?? pl.ack)) pl.queue.push(i);
  }

  // ---------- такт ----------
  update() {
    this.tick++;
    this.time -= DT;
    if (this.time <= 0) this.flip();
    this.ambient();

    for (let n = 0; n < this.birds.length; n++) {
      const b = this.birds[n], pl = b.owner;
      if (b.p.dead) { step(b.p, emptyInput()); b.deadT -= DT; if (b.deadT <= 0 && !pl) this.rebirth(b); }
      else if (pl && !pl.ai) {
        // догоняем очередь, если пакеты пришли пачкой; если пусто, держим движение, но не стрельбу
        const steps = pl.queue.length > 4 ? 2 : 1;
        for (let s = 0; s < steps && !b.p.dead; s++) {
          const q = pl.queue.shift();
          if (q) { pl.last = q; pl.ack = q.seq; if (Number.isFinite(q.viewTick)) pl.view = q.viewTick; }
          else pl.last = { ...pl.last, b: pl.last.b & ~B.FIRE };
          if (!q && s) break;
          if (step(b.p, pl.last)) this.fire(pl, b, pl.last);
        }
      } else {
        const i = pl ? this.hunter(pl, b) : b.brain.think(b.p, this, DT);
        if (step(b.p, i) && pl) this.fire(pl, b, i);
      }
      if (pl && !b.p.dead) this.eat(pl, b.p);
      const h = (this.tick % HIST) * 4;
      b.h[h] = b.p.x; b.h[h + 1] = b.p.y; b.h[h + 2] = b.p.z; b.h[h + 3] = b.p.yaw;
    }
    this.separate();

    for (const pl of this.players.values()) if (pl.respawn > 0 && (pl.respawn -= DT) <= 0) {
      this.release(pl); this.dirty = true;
      if (this.ko && this.phase === 'play') this.spectate(pl); else this.possess(pl);
    }
    if (this.ko && this.phase === 'play' && this.tick % 10 === 0) this.checkKnockout();

    if (this.tick % SNAP_EVERY === 0) for (const pl of this.players.values()) {
      if (pl.ai || !pl.send) continue;
      const b = this.birds[pl.bird]; pl.send(encodeSnap(this.tick, pl.ack, b ? pl.bird : 255, b ? b.p : null, this.birds));
    }
    if (this.dirty || this.tick % (TICK * 5) === 0) { this.dirty = false; this.scores(); }
  }
  flip() {
    if (this.phase === 'play') {
      this.phase = 'break'; this.time = this.ko ? KO_BREAK : BREAK;
      if (this.ko) { // победил последний живой; если вышло время — живой с большим числом снятых
        const l = this.alive().sort((a, b) => b.kills - a.kills), w = l.length === 1 || (l[0] && l[0].kills > l[1].kills) ? l[0] : null;
        if (w) w.wins++; this.winner = w ? w.id : 0;
      }
    }
    else {
      this.time = this.ko ? KO_ROUND : ROUND; this.winner = 0;
      for (const p of this.players.values()) {
        p.score = p.kills = p.miss = p.deaths = p.grain = 0; p.huntT = 14 + this.rnd() * 25; p.sus.clear();
        if (this.ko) { this.release(p); this.possess(p); }
      }
      this.balance(); this.phase = 'play';
    }
    this.scores(); this.cast({ t: 'phase', phase: this.phase, time: this.time });
  }
  scores() {
    for (const p of this.players.values()) if (p.out) this.spectate(p);
    this.cast({ t: 'score', mode: this.mode, win: this.winner || 0, time: Math.max(0, Math.round(this.time)), phase: this.phase, p: [...this.players.values()].map((p) => ({ id: p.id, n: p.name, s: this.ko ? p.wins : p.score, k: p.kills, m: p.miss, ai: p.ai ? 1 : 0, d: p.respawn > 0 || p.out ? 1 : 0 })).sort((a, b) => b.s - a.s) });
  }
  alive() { return [...this.players.values()].filter((p) => !p.out && p.bird >= 0 && !this.birds[p.bird].p.dead); }
  checkKnockout() {
    const l = this.alive();
    if (this.humans() > 0 && this.players.size > 1 && (l.length <= 1 || !l.some((p) => !p.ai))) this.flip();
  }
  /** Выбывший смотрит за оставшимися. Живым эти сведения не уходят. */
  spectate(pl) { pl.out = true; pl.bird = -1; pl.send?.({ t: 'out', see: this.alive().map((p) => p.bird) }); }
  cast(m) { for (const p of this.players.values()) p.send?.(m); }

  // ---------- среда ----------
  ambient() {
    if ((this.pileT -= DT) <= 0 && this.piles.length < 2) {
      const q = randomGround(this.rnd);
      if (Math.abs(q.x) < ROOF.hx - 1 && Math.abs(q.z) < ROOF.hz - 1) {
        const pile = { id: this.pileId++, x: q.x, z: q.z, n: 100 };
        this.piles.push(pile); this.pileT = 22 + this.rnd() * 14; this.cast({ t: 'pile', ...pile });
        for (const b of this.birds) if (!b.owner && !b.p.dead && this.rnd() < 0.5 && Math.hypot(b.p.x - q.x, b.p.z - q.z) < 6) b.brain.t = this.rnd() * 1.5;
      }
    }
    for (const k of this.piles) k.n -= DT * 2.6;
    const gone = this.piles.filter((k) => k.n <= 0);
    if (gone.length) { this.piles = this.piles.filter((k) => k.n > 0); for (const g of gone) this.cast({ t: 'unpile', id: g.id }); }
    // время от времени часть стаи срывается сама по себе
    if ((this.spook -= DT) <= 0) {
      this.spook = 28 + this.rnd() * 40;
      const a = this.birds[(this.rnd() * FLOCK) | 0].p; this.scare(a.x, a.z, 3.2, 0.8);
    }
  }
  nearPile(x, z, r) { let best = null, bd = r; for (const p of this.piles) { const d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; best = p; } } return best; }
  eat(pl, p) {
    if (p.act !== 1 || this.phase !== 'play' || this.ko) return;
    const k = this.nearPile(p.x, p.z, 0.8);
    if (!k) return;
    pl.grain += DT; k.n -= DT * 3;
    if (pl.grain >= 3) { pl.grain = 0; pl.score += PTS.grain; this.dirty = true; pl.send?.({ t: 'grain' }); }
  }
  scare(x, z, r, prob) {
    for (const b of this.birds) {
      if (b.owner && !b.owner.ai || b.p.dead) continue;
      if (b.owner?.hunt) continue;
      const d = Math.hypot(b.p.x - x, b.p.z - z);
      if (d < r && this.rnd() < prob * (1 - (d / r) * 0.6)) b.brain.panic(b.p, x, z);
    }
  }
  rebirth(b) {
    b.p = makeBody((this.rnd() * 2 - 1) * ROOF.hx, 6.3, (this.rnd() < 0.5 ? -1 : 1) * (ROOF.hz - 0.1), 0);
    b.p.ground = 0; b.p.yaw = Math.atan2(-b.p.x, -b.p.z); b.p.air = 1; b.gen++;
    b.h.fill(-99); b.brain = new Brain(this.rnd);
    b.brain.flyTo(this.rnd() < 0.5 ? randomGround(this.rnd) : randomPerch(this.rnd));
  }
  separate() {
    const N = this.birds;
    for (let i = 0; i < N.length; i++) {
      const a = N[i].p; if (a.dead || !a.ground) continue;
      for (let j = i + 1; j < N.length; j++) {
        const b = N[j].p; if (b.dead || !b.ground) continue;
        const dx = b.x - a.x, dz = b.z - a.z, d2 = dx * dx + dz * dz;
        if (d2 > 0.036 || d2 < 1e-7 || Math.abs(a.y - b.y) > 0.15) continue;
        const d = Math.sqrt(d2), k = ((0.19 - d) / d) * 0.09;
        a.x -= dx * k; a.z -= dz * k; b.x += dx * k; b.z += dz * k;
      }
    }
  }

  // ---------- выстрел ----------
  fire(pl, b, i) {
    const o = aimLine(b.p, i.yaw, i.pitch);
    const back = pl.ai ? 0 : Math.max(0, Math.min(HIST - 3, Math.round(this.tick - pl.view)));
    const h = (((this.tick - Math.min(back, 14)) % HIST) + HIST) % HIST * 4;
    let best = rayWorld(o.ox, o.oy, o.oz, o.dx, o.dy, o.dz, 60), hit = -1;
    for (let n = 0; n < this.birds.length; n++) {
      const v = this.birds[n]; if (v === b || v.p.dead) continue;
      const d = back && v.h[h + 1] > -50 ? rayPigeon(o, v.h[h], v.h[h + 1], v.h[h + 2], v.h[h + 3]) : rayPigeon(o, v.p.x, v.p.y, v.p.z, v.p.yaw);
      if (d < best) { best = d; hit = n; }
    }
    const at = [o.ox + o.dx * best, o.oy + o.dy * best, o.oz + o.dz * best].map((v) => Math.round(v * 1000) / 1000);
    const ev = { t: 'shot', i: pl.bird, at, hit, far: best >= 60 };
    if (hit >= 0) {
      const v = this.birds[hit], who = v.owner;
      v.p.dead = 1; v.p.act = 0; v.p.gun = 0; v.p.flap = 0; v.p.ground = 0; v.deadT = 14 + this.rnd() * 8;
      v.p.vx = o.dx * 1.7; v.p.vz = o.dz * 1.7; v.p.vy = 1.2;
      const live = this.phase === 'play';
      if (who) {
        if (live) { pl.score += PTS.human; pl.kills++; who.deaths++; }
        who.respawn = this.ko ? 2.6 : 4; who.hunt = null; ev.who = who.id; ev.by = pl.id;
        who.send?.({ t: 'dead', by: pl.name, i: hit });
      } else { if (live) { pl.score += PTS.bird; pl.miss++; } pl.send?.({ t: 'wrong' }); }
      this.dirty = true;
    }
    this.cast(ev);
    this.scare(b.p.x, b.p.z, 4.6, 0.95);
    if (hit >= 0 || !ev.far) this.scare(at[0], at[2], 2.6, 0.95);
  }

  // ---------- охотники-ИИ, чтобы было с кем играть одному ----------
  hunter(pl, b) {
    const p = b.p, me = pl.bird, r = this.rnd;
    // кто-то рядом с пистолетом — подозрение
    if (this.tick % 9 === me % 9) for (let n = 0; n < this.birds.length; n++) {
      const v = this.birds[n]; if (n === me || v.p.dead || v.p.gun < 0.35) continue;
      const d = Math.hypot(v.p.x - p.x, v.p.z - p.z);
      if (d < 9 && !pl.sus.has(n) && r() < 0.35) { pl.sus.set(n, this.tick + TICK * 12); if (!pl.hunt && r() < 0.6) pl.huntT = Math.min(pl.huntT, 0.5 + r() * 1.2); }
    }
    for (const [n, till] of pl.sus) if (till < this.tick || this.birds[n].p.dead) pl.sus.delete(n);

    if (!pl.hunt) {
      if (this.phase === 'play') pl.huntT -= DT;
      if (pl.huntT <= 0) {
        let t = -1, bd = 7;
        for (const n of pl.sus.keys()) { const v = this.birds[n].p, d = Math.hypot(v.x - p.x, v.z - p.z); if (d < 9) { t = n; break; } }
        if (t < 0) for (let n = 0; n < this.birds.length; n++) { // подозрительно быстрый или просто ближний
          const v = this.birds[n]; if (n === me || v.p.dead) continue;
          const d = Math.hypot(v.p.x - p.x, v.p.z - p.z) + r() * 5 - (v.p.run ? 2.5 : 0);
          if (d < bd) { bd = d; t = n; }
        }
        if (t < 0) pl.huntT = 3; else pl.hunt = { n: t, t: 0, err: (r() - 0.5) * 0.12, e2: (r() - 0.5) * 0.08, wait: 0.5 + r() * 1.1 };
      }
      return b.brain.think(p, this, DT);
    }
    const h = pl.hunt, v = this.birds[h.n], i = b.brain.i; h.t += DT;
    const end = () => { pl.hunt = null; pl.huntT = 18 + r() * 34; b.brain.go('idle', 0.6 + r()); };
    if (v.p.dead || h.t > 7) { end(); return b.brain.think(p, this, DT); }
    if (!p.ground) { i.b = 0; i.mv = 0; return i; }
    const o = aimLine(p, i.yaw, i.pitch), dx = v.p.x - o.ox, dy = v.p.y + 0.15 - o.oy, dz = v.p.z - o.oz;
    const k = 1 / (1 + h.t * 1.3), ty = wrap(Math.atan2(dx, dz) + h.err * k), tp = Math.atan2(dy, Math.hypot(dx, dz)) + h.e2 * k;
    i.b = B.AIM; i.mv = 0;
    i.yaw = wrap(i.yaw + wrap(ty - i.yaw) * 0.16); i.pitch += (tp - i.pitch) * 0.16; i.my = i.yaw;
    if (p.gun >= 1 && h.t > DRAW_T + h.wait && p.reload <= 0) {
      i.b |= B.FIRE; h.shots = (h.shots || 0) + 1; h.err *= 0.5;
      if (h.shots > 1 || r() < 0.6) end();
    }
    return i;
  }
}

function cleanName(s) { return String(s ?? '').replace(/[\p{C}<>&]/gu, '').trim().slice(0, 18); }
