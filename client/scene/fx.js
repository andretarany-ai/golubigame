// Выстрел, дым, перья, пыль, крошки, пух в воздухе.
import * as THREE from 'three';
import { mat4 } from './kit.js';
import { LITE } from '../assets.js';

const soft = (f) => { const n = 128, d = new Uint8Array(n * n * 4); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = (x + 0.5) / n * 2 - 1, v = (y + 0.5) / n * 2 - 1, i = (y * n + x) * 4; d[i] = d[i + 1] = d[i + 2] = 255; d[i + 3] = 255 * Math.max(0, Math.min(1, f(Math.hypot(u, v), Math.atan2(v, u)))); } const t = new THREE.DataTexture(d, n, n); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };

export class FX {
  constructor(scene, groundAt) {
    this.g = groundAt; this.scene = scene; this.puffs = [];
    const smoke = soft((r, a) => (1 - r) ** 1.6 * (0.62 + 0.2 * Math.sin(a * 3 + r * 7) + 0.12 * Math.sin(a * 7 - r * 9)));
    const flash = soft((r, a) => (1 - r) ** 2.2 * (0.35 + 1.4 * Math.abs(Math.cos(a * 2.5)) ** 7) + (1 - r * 2.4 > 0 ? (1 - r * 2.4) ** 1.4 : 0));
    this.pool = Array.from({ length: 36 }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smoke, transparent: true, depthWrite: false, opacity: 0 })); s.visible = false; scene.add(s); return s; });
    this.flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: flash, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: new THREE.Color(9, 5.2, 2.2) })); this.flash.visible = false; scene.add(this.flash);
    this.light = new THREE.PointLight(0xffa64d, 0, 5, 2); if (!LITE.on) scene.add(this.light); this.ft = 0;
    // перья
    const fg = new THREE.PlaneGeometry(1, 0.34, 6, 2).rotateX(-Math.PI / 2), p = fg.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) + 0.5, k = Math.sqrt(Math.max(0.02, Math.sin(Math.PI * Math.min(0.98, x * 0.9 + 0.06)))); p.setZ(i, p.getZ(i) * k); p.setY(i, 0.22 * (x - 0.4) ** 2 - Math.abs(p.getZ(i)) * 0.3); } fg.computeVertexNormals();
    this.N = LITE.on ? 220 : 420; this.fm = new THREE.InstancedMesh(fg, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.75 }), this.N); this.fm.frustumCulled = false; this.fm.castShadow = !LITE.on; scene.add(this.fm);
    this.f = []; this.fi = 0; const hide = mat4(0, -50, 0, 0, 0, 0, 0.001); for (let i = 0; i < this.N; i++) { this.f.push({ on: false, r: 0, q: [0, 0, 0] }); this.fm.setMatrixAt(i, hide); this.fm.setColorAt(i, new THREE.Color(0.6, 0.62, 0.66)); }
    for (let i = 0; i < 60; i++) { const x = (Math.random() * 2 - 1) * 10, z = (Math.random() * 2 - 1) * 6.6; this.feather(x, groundAt(x, z, 1) + 0.02, z, 0, 0, 0, 1e9); }
    // крошки
    this.cm = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 }), 260); this.cm.castShadow = !LITE.on; this.cm.receiveShadow = true; this.cm.count = 0; this.cm.frustumCulled = false; scene.add(this.cm); this.piles = [];
    // пух и пыль в контровом свете
    const n = LITE.on ? 90 : 240, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([(Math.random() * 2 - 1) * 12, Math.random() * 5, (Math.random() * 2 - 1) * 8], i * 3); const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(a, 3));
    this.dust = new THREE.Points(dg, new THREE.PointsMaterial({ map: soft((r) => (1 - r) ** 2), size: 0.016, transparent: true, depthWrite: false, opacity: 0.35, color: 0xffd9a8 })); scene.add(this.dust);
  }
  /** Заранее показать дым, вспышку, крошки и перья перед камерой; возвращает уборку. */
  warm(p) {
    this.addPile({ id: -1, x: 0, z: 0 }); this.puff(p.x, p.y, p.z, 0, 0, 0, 0.1, 0.01, 0xffffff, 0.01); this.flash.position.copy(p); this.flash.visible = true;
    return () => { this.delPile(-1); this.flash.visible = false; for (const s of this.pool) s.visible = false; };
  }
  puff(x, y, z, vx, vy, vz, size, life, color, op) { const s = this.pool.find((q) => !q.visible) || this.pool[0]; s.visible = true; s.position.set(x, y, z); s.material.color.set(color); s.material.rotation = Math.random() * 6; s.userData = { vx, vy, vz, size, life, t: 0, op, r: Math.random() - 0.5 }; }
  feather(x, y, z, vx, vy, vz, life = 16) { const i = this.fi++ % this.N, f = this.f[i]; Object.assign(f, { on: true, x, y, z, vx, vy, vz, life, s: 0.014 + Math.random() ** 2 * 0.042, a: Math.random() * 6, sp: 2 + Math.random() * 3, ph: Math.random() * 6, moved: true }); const k = Math.random(), c = k < 0.2 ? 0.1 : k < 0.5 ? 0.72 : 0.36 + Math.random() * 0.16; this.fm.setColorAt(i, new THREE.Color(c, c * 1.02, c * 1.07)); this.fm.instanceColor.needsUpdate = true; }
  shot(mx, my, mz, dx, dy, dz) {
    this.flash.position.set(mx + dx * 0.05, my + dy * 0.05, mz + dz * 0.05); this.flash.material.rotation = Math.random() * 6; this.flash.scale.setScalar(0.34 + Math.random() * 0.1); this.flash.visible = true; this.ft = 0.055; this.light.position.set(mx + dx * 0.1, my + 0.06, mz + dz * 0.1); this.light.intensity = 9;
    for (let i = 0; i < 5; i++) this.puff(mx, my, mz, dx * (0.9 - i * 0.12) + (Math.random() - 0.5) * 0.2, 0.12 + Math.random() * 0.12, dz * (0.9 - i * 0.12) + (Math.random() - 0.5) * 0.2, 0.08 + Math.random() * 0.1, 0.8 + Math.random() * 0.7, 0xb9b4ad, 0.32);
  }
  burst(x, y, z, dx, dz) { for (let i = 0; i < 48; i++) { const a = Math.random() * 6.28, k = Math.random() * 1.5; this.feather(x, y + 0.12, z, Math.cos(a) * k + dx * 1.6, 0.4 + Math.random() * 2.1, Math.sin(a) * k + dz * 1.6, 9 + Math.random() * 14); } for (let i = 0; i < 4; i++) this.puff(x, y + 0.14, z, dx * 0.5 + (Math.random() - 0.5) * 0.4, 0.2, dz * 0.5 + (Math.random() - 0.5) * 0.4, 0.2, 0.7, 0xc9ccd2, 0.3); }
  hit(x, y, z) { for (let i = 0; i < 4; i++) this.puff(x, y, z, (Math.random() - 0.5) * 0.7, 0.3 + Math.random() * 0.4, (Math.random() - 0.5) * 0.7, 0.09, 0.6, 0x8f857b, 0.45); }
  flutter(x, y, z) { if (Math.random() < 0.5) this.feather(x, y + 0.15, z, (Math.random() - 0.5) * 0.6, 0.3, (Math.random() - 0.5) * 0.6, 14); }
  addPile(p) { if (this.piles.some((q) => q.id === p.id)) return; this.piles.push({ ...p, c: Array.from({ length: 125 }, () => { const a = Math.random() * 6.28, r = Math.random() ** 0.7 * 0.62; return [p.x + Math.cos(a) * r, p.z + Math.sin(a) * r, 0.0022 + Math.random() ** 3 * 0.0095, Math.random() * 6, Math.random()]; }) }); this.drawPiles(); }
  delPile(id) { this.piles = this.piles.filter((p) => p.id !== id); this.drawPiles(); }
  drawPiles() { let n = 0; const c = new THREE.Color(); for (const p of this.piles) for (const [x, z, s, r, k] of p.c) { if (n >= 260) break; this.cm.setMatrixAt(n, mat4(x, s * 0.6, z, r, r * 2, 0, s, s * 0.75, s * (0.8 + k * 0.5))); this.cm.setColorAt(n++, c.setHSL(0.095 + k * 0.03, 0.55, 0.34 + k * 0.3)); } this.cm.count = n; this.cm.instanceMatrix.needsUpdate = true; if (this.cm.instanceColor) this.cm.instanceColor.needsUpdate = true; }
  tick(dt, t) {
    if (this.ft > 0 && (this.ft -= dt) <= 0) this.flash.visible = false; this.light.intensity *= Math.exp(-dt * 26);
    for (const s of this.pool) if (s.visible) { const u = s.userData; u.t += dt; const k = u.t / u.life; if (k >= 1) { s.visible = false; continue; } const d = Math.exp(-dt * 3.2); u.vx *= d; u.vz *= d; s.position.x += (u.vx + 0.05) * dt; s.position.y += u.vy * dt; s.position.z += u.vz * dt; s.scale.setScalar(u.size * (0.5 + 2.6 * Math.sqrt(k))); s.material.opacity = u.op * (1 - k) ** 1.5; s.material.rotation += u.r * dt; }
    let dirty = false; const hide = mat4(0, -50, 0, 0, 0, 0, 0.001);
    for (let i = 0; i < this.N; i++) { const f = this.f[i]; if (!f.on) continue; f.life -= dt; if (f.life <= 0) { f.on = false; this.fm.setMatrixAt(i, hide); dirty = true; continue; }
      if (!f.moved) continue; dirty = true; const gr = this.g(f.x, f.z, f.y + 0.05) + 0.004, air = f.y > gr; if (air) { const d = Math.exp(-dt * 2.8); f.vx = f.vx * d + 0.14 * dt; f.vz *= d; f.vy += (-0.42 - f.vy) * (1 - d); f.ph += dt * f.sp; f.x += (f.vx + Math.cos(f.ph) * 0.13) * dt; f.z += (f.vz + Math.sin(f.ph * 0.8) * 0.13) * dt; f.y = Math.max(gr, f.y + f.vy * dt); } else f.moved = false;
      this.fm.setMatrixAt(i, mat4(f.x, f.y, f.z, air ? Math.sin(f.ph) * 0.7 : 0, f.a + (air ? f.ph * 0.5 : 0), air ? Math.cos(f.ph) * 0.6 : 0, f.s)); }
    if (dirty) this.fm.instanceMatrix.needsUpdate = true;
    const p = this.dust.geometry.attributes.position; for (let i = 0; i < p.count; i++) { let x = p.getX(i) + dt * 0.10, y = p.getY(i) + dt * 0.03 * Math.sin(t * 0.7 + i); if (x > 12) x = -12; p.setXY(i, x, y); } p.needsUpdate = true;
  }
}
