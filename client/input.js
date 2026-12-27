import { B } from '../shared/sim.js';
export class Input {
  constructor(canvas, hud) {
    this.k = new Set(); this.yaw = 0; this.pitch = -0.2; this.on = false; this.sens = 1; this.gun = false; this.fire = 0; this.sit = false; this.tm = null; this.tb = new Set(); this.canvas = canvas; this.locked = false; this.onmenu = () => {};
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
  clear() { this.k.clear(); this.rmb = false; this.tm = null; this.tb.clear(); }
  look(dx, dy, s) { const z = this.zoom || 1; this.yaw -= dx * s * this.sens * z; this.pitch = Math.max(-1.15, Math.min(0.95, this.pitch - dy * s * this.sens * z)); }
  initTouch(hud) {
    const stick = hud.querySelector('#stick'), nub = stick.firstElementChild; let mv = null, lk = null;
    this.canvas.addEventListener('pointerdown', (e) => { if (!this.on || e.pointerType === 'mouse') return; if (e.clientX < innerWidth * 0.42 && !mv) mv = { id: e.pointerId, x: e.clientX, y: e.clientY }; else if (!lk) lk = { id: e.pointerId, x: e.clientX, y: e.clientY }; });
    addEventListener('pointermove', (e) => { if (mv?.id === e.pointerId) { let x = (e.clientX - mv.x) / 52, y = (e.clientY - mv.y) / 52; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } this.tm = l > 0.2 ? { x, y: -y, run: l > 1.15 } : null; nub.style.transform = `translate(${x * 34}px,${y * 34}px)`; } else if (lk?.id === e.pointerId) { this.look(e.clientX - lk.x, e.clientY - lk.y, 0.0058); lk.x = e.clientX; lk.y = e.clientY; } });
    const up = (e) => { if (mv?.id === e.pointerId) { mv = null; this.tm = null; nub.style.transform = ''; } if (lk?.id === e.pointerId) lk = null; }; addEventListener('pointerup', up); addEventListener('pointercancel', up);
    for (const b of hud.querySelectorAll('#touch button')) { const n = b.dataset.b; b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture?.(e.pointerId); if (n === 'menu') this.onmenu(); else if (n === 'gun') { this.gun = !this.gun; b.classList.toggle('on', this.gun); } else if (n === 'fire') this.fire = 3; else { this.tb.add(n); b.classList.add('on'); } }); const off = () => { if (n !== 'gun') { this.tb.delete(n); b.classList.remove('on'); } }; b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); }
    this.gunBtn = hud.querySelector('[data-b=gun]');
  }
  reset(yaw) { this.yaw = yaw; this.gun = false; this.sit = false; this.fire = 0; this.gunBtn.classList.remove('on'); }
  sample() {
    const k = this.k, h = (...c) => c.some((q) => k.has(q)), t = this.tb; let x = (h('KeyD', 'ArrowRight') ? 1 : 0) - (h('KeyA', 'ArrowLeft') ? 1 : 0), y = (h('KeyW', 'ArrowUp') ? 1 : 0) - (h('KeyS', 'ArrowDown') ? 1 : 0), run = h('ShiftLeft', 'ShiftRight'); if (this.tm) { x = this.tm.x; y = this.tm.y; run = this.tm.run; }
    const mv = x || y ? 1 : 0; if (mv || h('Space')) this.sit = false; let b = 0; if (h('Space') || t.has('jump')) b |= B.JUMP; if (run) b |= B.RUN; if (this.rmb || this.gun) b |= B.AIM; if (h('KeyE') || t.has('peck')) b |= B.PECK; if (h('KeyQ') || t.has('coo')) b |= B.COO; if (h('KeyR')) b |= B.PREEN; if (this.sit) b |= B.SIT; if (this.fire > 0) { b |= B.FIRE; this.fire--; }
    const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)); return { b, mv, my: wrap(this.yaw + Math.atan2(-x, y)), yaw: wrap(this.yaw), pitch: this.pitch };
  }
}
