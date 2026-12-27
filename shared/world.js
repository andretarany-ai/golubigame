// Раскладка крыши. Используется и сервером (коллизии), и клиентом (сборка сцены).
// Метры, Y вверх, y = 0 на поверхности кровли.

export const ROOF = { hx: 11, hz: 7.5, parapetW: 0.36, parapetH: 0.56, copingH: 0.07, copingOver: 0.04 };
export const CEILING = 6.6;

export const BULKHEAD = { x0: -9.7, x1: -6.3, z0: -7.0, z1: -3.7, h: 2.5 };
export const TOWER = { x: 6.9, z: -4.1, leg: 1.15, deck: 2.25, r: 1.32, tankH: 2.2, roofH: 0.85 };
export const SKYLIGHT = { x: -2.2, z: 2.3, w: 2.8, d: 1.7, curb: 0.32, rise: 0.38 };
export const CHIMNEY = { x: 9.4, z: 3.6, w: 0.75, d: 1.35, h: 1.45 };
export const FIREWALL = { x: 3.9, z0: -0.6, z1: 3.2, w: 0.3, h: 0.62 };
export const RTU = { x: 0.9, z: -5.3, w: 2.1, h: 1.15, d: 1.35, lift: 0.18 };

// Воздуховод: цепочка двойных секций по 1.2 м вдоль X
export const DUCTS = [
  { x: -3.75, z: -5.3, len: 6, sections: 3, y: 0.2 },
  { x: 3.35, z: -5.3, len: 2, sections: 2, y: 0.2 },
];
export const DUCT_W = 0.6, DUCT_H = 0.45, DUCT_L = 1.2;

// Грибки вентиляции и фановые трубы (инстансятся)
export const MUSHROOMS = [
  [-5.1, -1.2, 1], [-4.2, 5.6, 0.9], [1.6, 4.9, 1.1], [7.6, 0.4, 1], [2.3, -2.4, 0.85], [-9.3, 1.4, 1.05],
];
export const STACKS = [
  [-6.9, 0.3, 0.55], [-0.4, -0.6, 0.42], [6.1, 5.8, 0.6], [8.9, -0.9, 0.45], [-8.7, 5.3, 0.5], [5.3, -1.6, 0.38], [-3.4, -2.6, 0.5],
];

// Сканы Poly Haven. col = [ширина, высота, глубина] до поворота; null — без коллизии
export const PROPS = [
  { m: 'exterior_aircon_unit', n: 'exterior_aircon_unit', x: 5.6, z: 6.55, ry: Math.PI, col: [0.82, 0.93, 0.38] },
  { m: 'exterior_aircon_unit', n: 'exterior_aircon_unit_rusted', x: 6.75, z: 6.55, ry: Math.PI, col: [0.82, 0.93, 0.38] },
  { m: 'exterior_aircon_unit', n: 'exterior_aircon_unit', x: -5.85, z: -5.9, ry: Math.PI / 2, col: [0.82, 0.93, 0.38] },
  { m: 'utility_box_01', x: -8.9, z: -3.42, ry: 0, col: [0.52, 1.12, 0.43] },
  { m: 'plastic_monobloc_chair_01', x: -6.2, z: 3.9, ry: 0.7, col: [0.52, 0.42, 0.5] },
  { m: 'plastic_monobloc_chair_01', x: -5.2, z: 4.4, ry: -0.9, col: [0.52, 0.42, 0.5] },
  { m: 'wooden_crate_01', x: -5.9, z: 5.0, ry: 0.15, col: [0.83, 0.34, 0.42] },
  { m: 'plastic_crate_03', x: -9.9, z: 3.1, ry: 1.3, col: [0.48, 0.27, 0.28] },
  { m: 'plastic_crate_03', x: 8.3, z: 6.6, ry: 0.2, col: [0.48, 0.27, 0.28] },
  { m: 'cardboard_box_01', x: 0.1, z: 6.45, ry: 0.35, col: [0.42, 0.36, 0.54] },
  { m: 'cardboard_box_01', x: 0.85, z: 6.6, ry: -0.2, col: [0.42, 0.36, 0.54] },
  { m: 'metal_trash_can', n: 'metal_trash_can_rust', x: -5.75, z: -4.2, ry: 0.4, col: 'cyl', r: 0.29, h: 0.92 },
  { m: 'cement_bag', x: 7.35, z: 2.55, ry: 0.4, col: [0.46, 0.17, 0.7] },
  { m: 'cement_bag', x: 7.42, z: 2.5, y: 0.165, ry: 1.0, col: [0.46, 0.17, 0.7] },
  { m: 'can_rusted', x: 6.75, z: 2.3, ry: 0.4, col: 'cyl', r: 0.06, h: 0.15 },
  { m: 'can_rusted', x: -4.75, z: 3.8, ry: 2.0, col: 'cyl', r: 0.06, h: 0.15 },
  { m: 'wooden_ladder', x: 3.0, z: 1.6, ry: 1.2, col: [0.5, 1.33, 0.55] },
  { m: 'potted_plant_04', x: -5.75, z: 5.0, y: 0.345, ry: 1, col: 'cyl', r: 0.08, h: 0.2 },
  { m: 'old_tyre', x: -10.0, z: 6.4, ry: 0, flat: true, col: 'cyl', r: 0.3, h: 0.16 },
  { m: 'old_tyre', x: -9.9, z: 6.45, y: 0.16, ry: 0.6, flat: true, col: 'cyl', r: 0.3, h: 0.16 },
];

const box = (cx, cz, w, d, y0, y1, perch = 0) =>
  ({ t: 0, x0: cx - w / 2, x1: cx + w / 2, z0: cz - d / 2, z1: cz + d / 2, y0, y1, perch });
const cyl = (x, z, r, y0, y1, perch = 0) => ({ t: 1, x, z, r, y0, y1, perch });

export function buildColliders() {
  const C = [];
  const { hx, hz, parapetW: w, parapetH, copingH } = ROOF;
  const top = parapetH + copingH;
  C.push(box(0, -hz + w / 2, hx * 2, w, 0, top, 9), box(0, hz - w / 2, hx * 2, w, 0, top, 9));
  C.push(box(-hx + w / 2, 0, w, hz * 2, 0, top, 6), box(hx - w / 2, 0, w, hz * 2, 0, top, 6));

  const b = BULKHEAD;
  C.push(box((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, b.x1 - b.x0 + 0.16, b.z1 - b.z0 + 0.16, b.h - 0.12, b.h, 8));
  C.push(box((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, b.x1 - b.x0, b.z1 - b.z0, 0, b.h - 0.12));
  C.push(box(b.x1 + 0.42, -5.0 + 0.55, 0.8, 1.0, 0, 0.12)); // порог двери

  const t = TOWER;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) C.push(box(t.x + sx * t.leg, t.z + sz * t.leg, 0.14, 0.14, 0, t.deck));
  C.push(box(t.x, t.z, 3.1, 3.1, t.deck - 0.16, t.deck, 4));
  C.push(cyl(t.x, t.z, t.r, t.deck, t.deck + 0.12 + t.tankH));
  C.push(cyl(t.x, t.z, t.r + 0.1, t.deck + 0.12 + t.tankH, t.deck + 0.2 + t.tankH, 1));
  C.push(cyl(t.x, t.z, t.r * 0.62, t.deck + 0.2 + t.tankH, t.deck + 0.12 + t.tankH + t.roofH * 0.42));
  C.push(cyl(t.x, t.z, t.r * 0.3, t.deck + 0.2 + t.tankH, t.deck + 0.12 + t.tankH + t.roofH * 0.8));
  C.push(cyl(t.x, t.z, 0.05, 0, t.deck)); // стояк

  const s = SKYLIGHT;
  C.push(box(s.x, s.z, s.w, s.d, 0, s.curb, 1));
  C.push(box(s.x, s.z, s.w - 0.1, s.d * 0.62, s.curb, s.curb + s.rise * 0.45));
  C.push(box(s.x, s.z, s.w - 0.1, s.d * 0.2, s.curb, s.curb + s.rise, 3));

  const c = CHIMNEY;
  C.push(box(c.x, c.z, c.w, c.d, 0, c.h - 0.1), box(c.x, c.z, c.w + 0.12, c.d + 0.12, c.h - 0.1, c.h, 3));
  for (const k of [-1, 0, 1]) C.push(cyl(c.x, c.z + k * 0.4, 0.12, c.h, c.h + 0.42));

  const f = FIREWALL;
  C.push(box(f.x, (f.z0 + f.z1) / 2, f.w + 0.06, f.z1 - f.z0 + 0.06, 0, f.h, 6));

  const r = RTU;
  C.push(box(r.x, r.z, r.w, r.d, 0, r.lift + r.h, 5));
  for (const d of DUCTS) C.push(box(d.x + (d.sections * DUCT_L) / 2, d.z, d.sections * DUCT_L, DUCT_W, 0, d.y + DUCT_H, 5));

  for (const [x, z, k] of MUSHROOMS) C.push(cyl(x, z, 0.12 * k, 0, 0.36 * k), cyl(x, z, 0.2 * k, 0.32 * k, 0.5 * k, 0.5));
  for (const [x, z, h] of STACKS) C.push(cyl(x, z, 0.055, 0, h));

  for (const p of PROPS) {
    if (!p.col) continue;
    const y = p.y || 0;
    if (p.col === 'cyl') { C.push(cyl(p.x, p.z, p.r, y, y + p.h, p.h > 0.3 ? 0.5 : 0)); continue; }
    const [w0, h, d0] = p.col, cs = Math.abs(Math.cos(p.ry)), sn = Math.abs(Math.sin(p.ry));
    // повёрнутый прямоугольник -> чуть поджатый AABB
    const k = 1 - 0.16 * Math.min(1, 2 * cs * sn);
    C.push(box(p.x, p.z, (w0 * cs + d0 * sn) * k, (w0 * sn + d0 * cs) * k, y, y + h, h > 0.8 ? 1 : 0.5));
  }
  return C;
}

export const COLLIDERS = buildColliders();

export function inside(c, x, z, pad) {
  if (c.t === 0) return x > c.x0 - pad && x < c.x1 + pad && z > c.z0 - pad && z < c.z1 + pad;
  const dx = x - c.x, dz = z - c.z, r = c.r + pad;
  return dx * dx + dz * dz < r * r;
}

/** Высота опоры под точкой, не выше maxY. */
export function groundAt(x, z, maxY, pad = 0.03) {
  let g = 0;
  for (const c of COLLIDERS) if (c.y1 > g && c.y1 <= maxY && inside(c, x, z, pad)) g = c.y1;
  return g;
}

/** Луч против коллайдеров; возвращает расстояние либо max. */
export function rayWorld(ox, oy, oz, dx, dy, dz, max) {
  let best = max;
  if (dy < 0) { const t = -oy / dy; if (t > 0 && t < best && Math.abs(ox + dx * t) < ROOF.hx && Math.abs(oz + dz * t) < ROOF.hz) best = t; }
  for (const c of COLLIDERS) {
    let t0 = 0, t1 = best;
    const slab = (o, d, a, b) => {
      if (Math.abs(d) < 1e-9) { if (o < a || o > b) t1 = -1; return; }
      let p = (a - o) / d, q = (b - o) / d; if (p > q) [p, q] = [q, p];
      if (p > t0) t0 = p; if (q < t1) t1 = q;
    };
    slab(oy, dy, c.y0, c.y1);
    if (t1 < t0) continue;
    if (c.t === 0) { slab(ox, dx, c.x0, c.x1); if (t1 < t0) continue; slab(oz, dz, c.z0, c.z1); }
    else {
      const ex = ox - c.x, ez = oz - c.z, a = dx * dx + dz * dz, b = ex * dx + ez * dz, q = ex * ex + ez * ez - c.r * c.r;
      if (a < 1e-9) { if (q > 0) continue; }
      else { const D = b * b - a * q; if (D < 0) continue; const s = Math.sqrt(D); t0 = Math.max(t0, (-b - s) / a); t1 = Math.min(t1, (-b + s) / a); }
    }
    if (t1 >= t0 && t0 > 1e-4 && t0 < best) best = t0;
  }
  return best;
}
