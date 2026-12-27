// Помощники: сборка статичной геометрии по материалам, развёртка в метрах, инстансы.
import * as THREE from 'three';
import { LITE } from '../assets.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const V = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), E = new THREE.Euler();
export const mat4 = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) =>
  new THREE.Matrix4().compose(V.set(x, y, z).clone(), Q.setFromEuler(E.set(rx, ry, rz, 'YXZ')).clone(), S.set(sx, sy, sz).clone());

/** UV по мировым координатам: одинаковый масштаб текстуры на любых гранях. */
export function worldUV(g, scale, ox = 0, oy = 0) {
  const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i)), x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    let u, v; if (ay > ax && ay > az) { u = x; v = z; } else if (ax > az) { u = z; v = y; } else { u = x; v = y; }
    uv[i * 2] = u / scale + ox; uv[i * 2 + 1] = v / scale + oy;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g;
}
/** Ящик с фаской: на реальных кромках всегда есть блик. */
export function bevelBox(w, h, d, b = 0.008) {
  b = Math.min(b, w / 3, h / 3, d / 3);
  const pos = [], nor = [], ix = [], X = w / 2, Y = h / 2, Z = d / 2;
  const quad = (a, c, e, f) => {
    const o = pos.length / 3, u = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], v = [f[0] - a[0], f[1] - a[1], f[2] - a[2]];
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const l = Math.hypot(...n) || 1; n = n.map((q) => q / l);
    const m = [a[0] + e[0], a[1] + e[1], a[2] + e[2]], flip = n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0;
    if (flip) n = n.map((q) => -q);
    for (const p of [a, c, e, f]) { pos.push(...p); nor.push(...n); }
    flip ? ix.push(o, o + 2, o + 1, o, o + 3, o + 2) : ix.push(o, o + 1, o + 2, o, o + 2, o + 3);
  };
  for (const s of [-1, 1]) {
    quad([-X + b, s * Y, -Z + b], [X - b, s * Y, -Z + b], [X - b, s * Y, Z - b], [-X + b, s * Y, Z - b]);
    quad([s * X, -Y + b, -Z + b], [s * X, Y - b, -Z + b], [s * X, Y - b, Z - b], [s * X, -Y + b, Z - b]);
    quad([-X + b, -Y + b, s * Z], [X - b, -Y + b, s * Z], [X - b, Y - b, s * Z], [-X + b, Y - b, s * Z]);
    for (const t of [-1, 1]) {
      quad([-X + b, s * Y, t * (Z - b)], [X - b, s * Y, t * (Z - b)], [X - b, s * (Y - b), t * Z], [-X + b, s * (Y - b), t * Z]);
      quad([s * (X - b), t * Y, -Z + b], [s * (X - b), t * Y, Z - b], [s * X, t * (Y - b), Z - b], [s * X, t * (Y - b), -Z + b]);
      quad([s * X, -Y + b, t * (Z - b)], [s * X, Y - b, t * (Z - b)], [s * (X - b), Y - b, t * Z], [s * (X - b), -Y + b, t * Z]);
      for (const r of [-1, 1]) {
        const o = pos.length / 3, A = [s * (X - b), t * Y, r * (Z - b)], B2 = [s * X, t * (Y - b), r * (Z - b)], C = [s * (X - b), t * (Y - b), r * Z], n = [s * 0.577, t * 0.577, r * 0.577];
        for (const p of [A, B2, C]) { pos.push(...p); nor.push(...n); }
        s * t * r > 0 ? ix.push(o, o + 2, o + 1) : ix.push(o, o + 1, o + 2);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(ix); return g;
}
export const lathe = (pts, seg = 20) => new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), seg);

/** Копит куски по материалам и сливает их в один меш на материал. */
export class Batch {
  constructor() { this.m = new Map(); }
  add(mat, g, matrix, uv, tint) {
    g = g.clone(); if (matrix) g.applyMatrix4(matrix); if (uv) worldUV(g, uv, Math.random(), Math.random() * 0);
    if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
    const c = tint || [1, 1, 1], n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(c, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
    (this.m.get(mat) || this.m.set(mat, []).get(mat)).push(g); return this;
  }
  build(parent, shadow = true) {
    for (const [mat, l] of this.m) { mat.vertexColors = true; const m = new THREE.Mesh(mergeGeometries(l), mat); m.castShadow = shadow; m.receiveShadow = true; m.matrixAutoUpdate = false; parent.add(m); }
  }
}
export function instances(parent, geo, mat, matrices, { colors, cast = true, receive = true } = {}) {
  // материал может быть общим с Batch, где включены цвета вершин
  if (!geo.attributes.color) geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 3).fill(1), 3));
  const m = new THREE.InstancedMesh(geo, mat, matrices.length); matrices.forEach((q, i) => m.setMatrixAt(i, q));
  if (colors) colors.forEach((c, i) => m.setColorAt(i, c));
  m.castShadow = cast; m.receiveShadow = receive; m.computeBoundingSphere(); parent.add(m); return m;
}
export function pbrMaterial(set, o = {}) {
  const m = new THREE.MeshStandardMaterial({ map: set.map, normalMap: set.normalMap, aoMap: LITE.on ? null : set.arm, roughnessMap: set.arm, metalnessMap: set.arm, metalness: 1, roughness: 1, ...o });
  return m;
}
export function rng(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
