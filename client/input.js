import { B } from '../shared/sim.js';
export class Input {
  constructor(canvas, hud) {
    this.k = new Set(); this.yaw = 0; this.pitch = -0.2; this.on = false; this.sens = 1; this.gun = false; this.fire = 0; this.sit = false; this.tm = null; this.tb = new Set(); this.canvas = canvas; this.locked = false; this.onmenu = () => {}; this.lx = this.ly = this.dYaw = this.dPitch = 0; this.out = false;
    this.touch = matchMedia('(pointer: coarse)').matches;
    addEventListener('keydown', (e) => { if (!this.on || e.target.matches?.('input,select')) return; if (['Space', 'Tab', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault(); if (e.repeat) return; this.k.add(e.code); if (e.code === 'KeyF') this.gun = !this.gun; if (e.code === 'KeyC') this.sit = !this.sit; });
    addEventListener('keyup', (e) => this.k.delete(e.code)); addEventListener('blur', () => this.clear());
    canvas.addEventListener('mousedown', (e) => { if (!this.on || this.touch) return; if (!this.locked) { this.lock(); return; } if (e.button === 0) this.fire = 3; if (e.button === 2) { this.rmb = true; this.gun = false; } });
    addEventListener('mouseup', (e) => { if (e.button === 2) this.rmb = false; }); addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('mousemove', (e) => { if (this.on && this.locked) this.look(e.movementX, e.movementY, 0.0021); });
    document.addEventListener('pointerlockchange', () => { const was = this.locked; this.locked = document.pointerLockElement === canvas; if (was && !this.locked && this.on) this.onmenu(); });
    this.initTouch(hud);
  }
  lock() { if (this.touch) return; try { const p = this.canvas.requestPointerLock({ unadjustedMovement: true }); p?.catch?.(() => { try { this.canvas.requestPointerLock()?.catch?.(() => {}); } catch {} }); } catch {} }
  clear() { this.k.clear(); this.rmb = false; this.tm = null; this.tb.clear(); this.drop?.(); }
  look(dx, dy, s) { const z = this.zoom || 1; this.yaw -= dx * s * this.sens * z; this.pitch = Math.max(-1.15, Math.min(0.95, this.pitch - dy * s * this.sens * z)); }
  /** Раз в кадр: касания приходят рывками (то ноль событий за кадр, то два), поэтому копим их и отдаём ровно. */
  flow(dt) {
    const y0 = this.yaw, p0 = this.pitch;
    if (this.lx || this.ly) {
      const k = 1 - Math.exp(-dt / 0.018), dx = this.lx * k, dy = this.ly * k; this.lx -= dx; this.ly -= dy; if (Math.abs(this.lx) + Math.abs(this.ly) < 0.02) this.lx = this.ly = 0;
      const f = 1 + Math.min(0.7, Math.hypot(dx, dy) / dt / 2200); this.look(dx * f, dy * f, 0.0052);
    }
    this.dYaw = this.yaw - y0; this.dPitch = this.pitch - p0;
  }
  initTouch(hud) {
    const box = hud.querySelector('#touch'), stick = hud.querySelector('#stick'), nub = stick.firstElementChild; let mv = null, lk = null; const buzz = (n) => navigator.vibrate?.(n);
    this.canvas.addEventListener('pointerdown', (e) => {
      if (!this.on || e.pointerType === 'mouse') return;
      if (e.clientX < innerWidth * 0.45 && !mv && !this.out) { mv = { id: e.pointerId, x: Math.max(70, e.clientX), y: Math.min(innerHeight - 70, e.clientY) }; stick.style.cssText = `left:${mv.x - 62}px;top:${mv.y - 62}px;bottom:auto`; }
      else if (!lk) lk = { id: e.pointerId, x: e.clientX, y: e.clientY };
    });
    addEventListener('pointermove', (e) => {
      if (mv?.id === e.pointerId) {
        let x = (e.clientX - mv.x) / 50, y = (e.clientY - mv.y) / 50; const l = Math.hypot(x, y), run = l > 1.12; if (l > 1) { x /= l; y /= l; }
        this.tm = l > 0.22 ? { x, y: -y, run } : null; nub.style.transform = `translate(${x * 40}px,${y * 40}px)`; stick.classList.toggle('run', run);
      } else if (lk?.id === e.pointerId) { this.lx += e.clientX - lk.x; this.ly += e.clientY - lk.y; lk.x = e.clientX; lk.y = e.clientY; }
    });
    const up = (e) => { if (mv?.id === e.pointerId) { mv = null; this.tm = null; nub.style.transform = ''; stick.style.cssText = ''; stick.classList.remove('run'); } if (lk?.id === e.pointerId) lk = null; };
    addEventListener('pointerup', up); addEventListener('pointercancel', up);
    this.drop = () => { mv = lk = null; nub.style.transform = ''; stick.style.cssText = ''; for (const b of box.querySelectorAll('.on')) b.classList.remove('on'); };
    for (const b of box.querySelectorAll('button')) {
      const n = b.dataset.b;
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault(); if (n === 'menu') return; b.setPointerCapture?.(e.pointerId); b.classList.add('on'); buzz(8);
        if (n !== 'board') lk ??= { id: e.pointerId, x: e.clientX, y: e.clientY };
        if (n === 'gun') this.gun = !this.gun; else if (n === 'sit') this.sit = !this.sit; else if (n === 'main') { if (this.gun || this.out) this.fire = 3; else this.tb.add('jump'); } else this.tb.add(n);
      });
      const off = () => { this.tb.delete(n === 'main' ? 'jump' : n); b.classList.remove('on'); }; b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('lostpointercapture', off);
      if (n === 'menu') b.addEventListener('click', () => this.onmenu());
    }
    this.box = box; this.main = box.querySelector('[data-b=main]');
  }
  /** Кнопки по обстановке: с пистолетом «Лететь» становится «Огнём». */
  paint(armed, out) { this.out = out; const k = armed + '|' + out; if (k === this.pk) return; this.pk = k; this.box.classList.toggle('armed', !!armed); this.box.classList.toggle('out', !!out); this.main.textContent = out ? 'Другой' : armed ? 'Огонь' : 'Лететь'; }
  reset(yaw) { this.yaw = yaw; this.lx = this.ly = 0; this.gun = false; this.sit = false; this.fire = 0; }
  sample() {
    const k = this.k, h = (...c) => c.some((q) => k.has(q)), t = this.tb; let x = (h('KeyD', 'ArrowRight') ? 1 : 0) - (h('KeyA', 'ArrowLeft') ? 1 : 0), y = (h('KeyW', 'ArrowUp') ? 1 : 0) - (h('KeyS', 'ArrowDown') ? 1 : 0), run = h('ShiftLeft', 'ShiftRight'); if (this.tm) { x = this.tm.x; y = this.tm.y; run = this.tm.run; }
    const mv = x || y ? 1 : 0; if (mv || h('Space')) this.sit = false; let b = 0; if (h('Space') || t.has('jump')) b |= B.JUMP; if (run) b |= B.RUN; if (this.rmb || this.gun) b |= B.AIM; if (h('KeyE') || t.has('peck')) b |= B.PECK; if (h('KeyQ') || t.has('coo')) b |= B.COO; if (h('KeyR')) b |= B.PREEN; if (this.sit) b |= B.SIT; if (this.fire > 0) { b |= B.FIRE; this.fire--; }
    const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)); return { b, mv, my: wrap(this.yaw + Math.atan2(-x, y)), yaw: wrap(this.yaw), pitch: this.pitch };
  }
}
