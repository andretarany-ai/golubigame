// Геометрия сизого голубя: корпус одной лофт-поверхностью, перья крыла и хвоста — отдельными пластинами.
import * as THREE from 'three';
import shape from './shape.json';

export const BONE = { BODY: 0, N0: 1, N1: 2, N2: 3, HEAD: 4, TAIL: 5, TAILL: 6, TAILR: 7, WL: 8, WR: 12, FOLDL: 16, FOLDR: 17, LL: 18, LR: 21, TOEL: 24, TOER: 25, GUN: 26, LID: 27 };
export const NB = 28;
// опорные точки костей в позе привязки
export const PIV = new Float32Array(NB * 3);
const setP = (b, x, y, z) => PIV.set([x, y, z], b * 3);
setP(0, 0, 0.1, 0); setP(1, 0, 0.140, 0.036); setP(2, 0, 0.176, 0.064); setP(3, 0, 0.212, 0.080); setP(4, 0, 0.236, 0.088);
setP(5, 0, 0.093, -0.098); setP(6, 0, 0.093, -0.098); setP(7, 0, 0.093, -0.098);
for (const [b, s] of [[8, 1], [12, -1]]) { setP(b, s * 0.032, 0.163, 0.036); setP(b + 1, s * 0.085, 0.163, 0.020); setP(b + 2, s * 0.142, 0.163, 0.046); setP(b + 3, s * 0.235, 0.163, 0.030); }
setP(16, 0.030, 0.155, 0.044); setP(17, -0.030, 0.155, 0.044);
export const HIP = [0.025, 0.098, 0.002], HOCK = [0.025, 0.056, -0.018], FOOT = [0.025, 0.0075, 0.004];
for (const [b, s] of [[18, 1], [21, -1]]) { setP(b, s * HIP[0], HIP[1], HIP[2]); setP(b + 1, s * HOCK[0], HOCK[1], HOCK[2]); setP(b + 2, s * FOOT[0], FOOT[1], FOOT[2]); }
setP(24, 0.025, 0.0045, 0.010); setP(25, -0.025, 0.0045, 0.010);
setP(26, 0, 0, 0); setP(27, 0, 0.2512, 0.1045);

const B = shape.body, NS = B.length - 1;
const acc = [0]; for (let i = 1; i <= NS; i++) acc.push(acc[i - 1] + Math.hypot(B[i][0] - B[i - 1][0], B[i][1] - B[i - 1][1]));
const arc = (s) => { s = Math.min(NS, Math.max(0, s)); const i = Math.min(NS - 1, s | 0); return (acc[i] + (acc[i + 1] - acc[i]) * (s - i)) / acc[NS]; };
function sect(s) { // Catmull–Rom по таблице сечений
  s = Math.min(NS, Math.max(0, s)); const i = Math.min(NS - 1, s | 0), t = s - i;
  const a = B[Math.max(0, i - 1)], b = B[i], c = B[i + 1], d = B[Math.min(NS, i + 2)];
  return b.map((_, k) => b[k] + 0.5 * t * (c[k] - a[k] + t * (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k] + t * (3 * (b[k] - c[k]) + d[k] - a[k]))));
}
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const table = (T, x) => { let i = 0; while (i < T.length - 2 && x > T[i + 1][0]) i++; const a = T[i], b = T[i + 1], t = ss(a[0], b[0], x) * 0.5 + clamp((x - a[0]) / (b[0] - a[0])) * 0.5; return a.slice(1).map((v, k) => lerp(v, b[k + 1], t)); };

class Builder {
  constructor() { this.p = []; this.uv = []; this.bi = []; this.bw = []; this.ix = []; }
  get n() { return this.p.length / 3; }
  v(x, y, z, u, v, b0, b1 = 0, w1 = 0) { this.p.push(x, y, z); this.uv.push(u / 2048, v / 2048); this.bi.push(b0, b1); this.bw.push(1 - w1, w1); return this.n - 1; }
  /** Сетка nu×nv; fn(i/nu, j/nv) кладёт вершину. flip — вывернуть наружу. */
  grid(nu, nv, fn, flip) {
    const o = this.n;
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) fn(i / nu, j / nv);
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const a = o + i * (nv + 1) + j, b = a + 1, c = a + nv + 1, d = c + 1;
      flip ? this.ix.push(a, b, c, b, d, c) : this.ix.push(a, c, b, b, c, d);
    }
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('bIdx', new THREE.Uint8BufferAttribute(this.bi, 2));
    g.setAttribute('bWgt', new THREE.Float32BufferAttribute(this.bw, 2));
    g.setIndex(this.ix); g.computeVertexNormals();
    // шов: у совпавших вершин одной поверхности усредняем нормали
    const m = new Map(), P = this.p, N = g.attributes.normal.array;
    for (let i = 0; i < this.n; i++) {
      const k = `${Math.round(P[i * 3] * 2e5)},${Math.round(P[i * 3 + 1] * 2e5)},${Math.round(P[i * 3 + 2] * 2e5)}`;
      (m.get(k) || m.set(k, []).get(k)).push(i);
    }
    for (const l of m.values()) if (l.length > 1) {
      const s = [0, 0, 0]; for (const i of l) for (let k = 0; k < 3; k++) s[k] += N[i * 3 + k];
      const q = Math.hypot(...s); if (q < 0.4 * l.length) continue; // лицо и изнанка пера — не сшивать
      for (const i of l) for (let k = 0; k < 3; k++) N[i * 3 + k] = s[k] / q;
    }
    return g;
  }
}

export function buildPigeon(lod = 0) {
  const g = new Builder(), q = [1, 0.4, 0.24, 0.14][lod], N = (n) => Math.max(2, Math.round(n * q));

  // --- корпус, шея, голова ---
  const chain = (s) => { // кости вдоль позвоночника
    if (s < 5.2) return [0, 1, 0];
    if (s < 6.6) return [0, 1, ss(5.2, 6.6, s)];
    if (s < 7.9) return [1, 2, ss(6.6, 7.9, s)];
    if (s < 9.3) return [2, 3, ss(7.9, 9.3, s)];
    return [3, 4, ss(9.3, 10.9, s)];
  };
  g.grid(N(60), N(28), (i, j) => {
    const s = i * NS, [z, y, tilt, w, top, bot] = sect(s), a = j * 2 * Math.PI, t = (tilt * Math.PI) / 180;
    const c = -Math.cos(a), h = c * (c > 0 ? top : bot), x = Math.sin(a) * w;
    const [b0, b1, w1] = chain(s);
    g.v(x, y + h * Math.cos(t), z - h * Math.sin(t), 2 + arc(s) * 2044, 2 + j * 1020, b0, b1, w1);
  }, true);

  // --- клюв и восковица ---
  const H = BONE.HEAD;
  const bill = (y0, z0, len, w0, h0, droop, up) => g.grid(N(7), N(10), (i, j) => {
    const a = j * 2 * Math.PI, k = Math.pow(1 - i, 0.62) * 0.9 + 0.1 * (1 - i), c = Math.cos(a);
    const yy = y0 - droop * i * i * i - i * 0.0012;
    g.v(Math.sin(a) * w0 * k, yy + c * h0 * k * (c * up > 0 ? 1 : 0.35), z0 + len * i, 520 + i * 240, 1732 + j * 248, H);
  });
  bill(0.2457, 0.1235, 0.0195, 0.0043, 0.0037, 0.0030, 1);
  bill(0.2440, 0.1235, 0.0165, 0.0036, 0.0030, 0.0004, -1);
  for (const s of [1, -1]) g.grid(N(6), N(8), (i, j) => {
    const a = i * Math.PI, b = j * 2 * Math.PI, r = Math.sin(a);
    g.v(s * 0.0021 + r * Math.cos(b) * 0.0029, 0.2494 + r * Math.sin(b) * 0.0024 - Math.cos(a) * -0.0008, 0.1268 - Math.cos(a) * 0.0045, 780 + i * 230, 1740 + j * 230, H);
  }, true);
  // --- глаза и веки ---
  for (const s of [1, -1]) {
    const ex = s * 0.0127, ey = 0.2512, ez = 0.1045, R = 0.0049;
    g.grid(N(7), N(14), (i, j) => {
      const a = i * 1.45, b = j * 2 * Math.PI, r = Math.sin(a);
      g.v(ex + s * Math.cos(a) * R * 0.86, ey + r * Math.sin(b) * R, ez + r * Math.cos(b) * R, 1152 + r * Math.cos(b) * 126, 1856 + r * Math.sin(b) * 126, H);
    }, s > 0);
    // веко: купол, сидит внутри головы и поворачивается на глаз при моргании
    g.grid(N(5), N(8), (i, j) => {
      const a = i * Math.PI, b = j * Math.PI * 0.92, R2 = R * 1.1;
      g.v(ex + s * Math.sin(a) * Math.sin(b) * R2 * 0.9, ey + Math.cos(a) * 0 + Math.sin(a) * Math.cos(b) * R2, ez + Math.cos(a) * R2, 1300 + i * 120, 1760 + j * 120, BONE.LID);
    }, s < 0);
  }

  // --- перо: две пластины, лицо и изнанка ---
  const feather = (base, ang, pitch, len, w, row, colm, off, wt, o = {}) => {
    const { tipk = 0.62, point = 1, lead = 0.36, cup = 0.10, bend = 0.05, side = 1 } = o;
    const d = [Math.sin(ang) * side * Math.cos(pitch), Math.sin(pitch), -Math.cos(ang) * Math.cos(pitch)];
    const r = [Math.cos(ang) * side, 0, Math.sin(ang)]; // к передней кромке
    const n = [0, Math.cos(pitch), Math.sin(pitch)];
    const nl = N(9);
    for (const under of [0, 1]) g.grid(nl, 2, (i, j) => {
      const k = i, half = k < tipk ? 0.6 + 0.4 * ss(0, tipk * 0.8, k) : Math.pow(Math.max(0, 1 - Math.pow((k - tipk) / (1 - tipk), 2)), 0.5 * point);
      const x = j === 0 ? lead : j === 0.5 ? 0 : -(1 - lead);
      const a = x * w * half, L = k * len, up = -Math.abs(x) * w * cup * half - bend * len * k * k + off - under * 0.0004;
      const p = [0, 1, 2].map((m) => base[m] + d[m] * L + r[m] * a + (m === 1 ? up : 0) + n[m] * 0);
      const [b0, b1, w1] = wt(k, p);
      g.v(p[0], p[1], p[2], (colm + under) * 512 + 3 + k * 506, 1536 + row * 96 + 3 + (lead - x * half) * 90, b0, b1, w1);
    }, (side > 0) === !!under);
  };

  // --- хвост: 12 рулевых ---
  for (let k = 0; k < 12; k++) {
    const f = (k - 5.5) / 5.5, a = Math.abs(f), side = f < 0 ? 1 : -1; // f<0 — левая сторона (+X)
    feather([side * a * 0.013, 0.094 - a * 0.0012, -0.090], a * 0.115 + 0.01, -0.33, 0.118 - a * 0.006, 0.0225, 1, 0, -a * 0.0032, () => [BONE.TAIL, side > 0 ? BONE.TAILL : BONE.TAILR, a], { tipk: 0.9, lead: 0.42, bend: 0.015, cup: 0.05, side });
  }

  // --- раскрытые крылья ---
  const LE = [[0, 0.026, 0.040], [0.32, 0.085, 0.047], [0.62, 0.142, 0.060], [1, 0.212, 0.046]];
  const TE = [[0, -0.040], [0.32, -0.030], [0.62, -0.012], [1, 0.024]];
  for (const s of [1, -1]) {
    const W = s > 0 ? BONE.WL : BONE.WR;
    const arm = (x) => { x = Math.abs(x); return x < 0.113 ? [W, W + 1, ss(0.068, 0.100, x)] : [W + 1, W + 2, ss(0.126, 0.158, x)]; };
    for (const under of [0, 1]) g.grid(N(18), N(9), (i, j) => {
      const [x, zl] = table(LE, i), [zt] = table(TE, i);
      const th = lerp(0.0085, 0.0022, i), prof = Math.sqrt(j) * (1 - j) * 2.3 + 0.10 * (1 - j);
      const camber = -0.010 * j * j - 0.002 * (1 - j) ** 3;
      const y = 0.1645 + camber + (under ? -0.45 * th * prof - 0.0005 : th * prof) + 0.0016 * (1 - j * 0.6);
      g.v(s * x, y, lerp(zl, zt, j), (under ? 1536 : 1024) + 4 + i * 504, 1028 + j * 470, ...arm(x));
    }, (s > 0) === !under);
    for (let k = 0; k < 12; k++) {
      const f = k / 11, x = lerp(0.034, 0.137, f);
      feather([s * x, 0.1605 - f * 0.001, lerp(0.004, 0.026, f)], lerp(-0.06, 0.13, f), -0.05, lerp(0.082, 0.092, f), 0.0215, 0, 2, k * 0.00022, () => arm(x), { tipk: 0.8, side: s, bend: 0.05 });
    }
    for (let k = 0; k < 10; k++) {
      const f = k / 9, x = lerp(0.143, 0.206, f);
      const len = [0.096, 0.101, 0.107, 0.114, 0.122, 0.131, 0.139, 0.145, 0.146, 0.137][k];
      feather([s * x, 0.1600 - f * 0.001, lerp(0.028, 0.044, f)], lerp(0.20, 1.36, Math.pow(f, 0.92)), -0.02, len, lerp(0.0225, 0.0165, f), 0, 0, 0.0028 + k * 0.00028,
        (t, p) => [W + 2, W + 3, ss(0.19, 0.29, Math.abs(p[0]))], { tipk: lerp(0.72, 0.5, f), point: lerp(1, 1.5, f), lead: lerp(0.36, 0.26, f), side: s, bend: 0.045 });
    }
  }

  // --- сложенное крыло: выпуклый щиток с нарисованным оперением ---
  const FW = [ // s, угол верхней кромки, угол нижней, толщина
    [0, 66, 92, 0.001], [0.05, 48, 108, 0.0055], [0.14, 30, 120, 0.0085], [0.32, 14, 124, 0.0092], [0.5, 7, 121, 0.0085], [0.66, 8, 117, 0.0070], [0.8, 14, 113, 0.0050], [0.92, 26, 106, 0.0034], [1, 58, 84, 0.0016]];
  const fold = (i, j, inner) => {
    const [a0, a1, th0] = table(FW, i), a = (lerp(a0, a1, j) * Math.PI) / 180;
    const k = i / 0.66; let c, w, top, bot, tl;
    if (k <= 1) { const q2 = sect(lerp(6.35, 1.75, k)); c = [q2[1], q2[0]]; w = q2[3]; top = q2[4]; bot = q2[5]; tl = q2[2]; }
    else { // за крестцом крыло свободно лежит над хвостом
      const e = sect(1.75), t = (i - 0.66) / 0.34, f = ss(0, 1, t);
      c = [e[1] - t * 0.0165 + f * 0.003, e[0] - t * 0.080]; w = lerp(e[3], 0.0125, Math.pow(t, 0.8)); top = lerp(e[4], 0.0075, f); bot = lerp(e[5], 0.0075, f); tl = lerp(e[2], 14, f);
    }
    const bulge = Math.pow(Math.max(0, Math.sin(Math.PI * j)), 0.55);
    const th = inner ? -0.0012 : th0 * bulge - 0.0012 * (1 - bulge) * (k < 1 ? 1 : 0);
    const cs = Math.cos(a), sn = Math.sin(a), h = cs * ((cs > 0 ? top : bot) + th), r = (tl * Math.PI) / 180;
    return [sn * (w + th), c[0] + h * Math.cos(r), c[1] - h * Math.sin(r)];
  };
  for (const s of [1, -1]) {
    const b = s > 0 ? BONE.FOLDL : BONE.FOLDR;
    g.grid(N(30), N(12), (i, j) => { const p = fold(i, j); g.v(s * p[0], p[1], p[2], 6 + i * 1010, 1030 + j * 500, b); }, s > 0);
    g.grid(N(10), 3, (i, j) => { const p = fold(0.55 + i * 0.45, j, true); g.v(s * p[0], p[1], p[2], 800 + i * 210, 1040 + j * 480, b); }, s < 0);
  }

  // --- ноги ---
  const tube = (A, C, r0, r1, seg, rad, uv, wt, fl = 1) => {
    const d = [C[0] - A[0], C[1] - A[1], C[2] - A[2]], l = Math.hypot(...d).valueOf(); d.forEach((v, k) => (d[k] = v / l));
    let u = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]; const k0 = u[0] * d[0] + u[1] * d[1] + u[2] * d[2];
    u = u.map((v, k) => v - d[k] * k0); const ul = Math.hypot(...u); u = u.map((v) => v / ul);
    const w = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
    g.grid(seg, rad, (i, j) => {
      const a = j * 2 * Math.PI, r = typeof r0 === 'function' ? r0(i) : lerp(r0, r1, i), ca = Math.cos(a) * r, sa = Math.sin(a) * r * fl;
      const p = [0, 1, 2].map((m) => A[m] + d[m] * l * i + u[m] * ca + w[m] * sa);
      g.v(p[0], p[1], p[2], uv[0] + i * uv[2], uv[1] + j * uv[3], ...wt(i));
    }, false);
  };
  for (const s of [1, -1]) {
    const L = s > 0 ? BONE.LL : BONE.LR, T = s > 0 ? BONE.TOEL : BONE.TOER, X = s * 0.025;
    tube([X, 0.108, 0.006], [X, 0.049, -0.0195], (t) => lerp(0.0215, 0.0032, Math.pow(t, 1.5)) * (1 - ss(0.93, 1, t) * 0.35), 0, N(8), N(12), [1300, 1735, 440, 240], () => [L]);
    tube([X, 0.060, -0.0195], [X, 0.0065, 0.004], (t) => 0.0031 - 0.0008 * Math.sin(Math.PI * t) + 0.0007 * ss(0.8, 1, t), 0, N(6), N(8), [10, 1735, 300, 240], (t) => [L, L + 1, ss(0.02, 0.14, t)]);
    const toe = (a, len, bone) => {
      const dir = [Math.sin(a), 0, Math.cos(a)], O = [X, 0.0048, 0.004];
      const at = (t, y) => [O[0] + dir[0] * len * t, y, O[2] + dir[2] * len * t];
      tube(O, at(1, 0.0026), (t) => (0.0029 - 0.0011 * t) * (1 + 0.13 * Math.cos(t * 19)), 0, N(8), N(7), [10, 1740, 480, 230], (t) => [L + 2, bone, bone === L + 2 ? 0 : ss(0.2, 0.5, t)]);
      tube(at(0.97, 0.0030), at(1.24, 0.0008), 0.0014, 0.0002, 2, N(5), [1800, 1740, 200, 200], () => [bone]);
    };
    toe(s * 0.52, 0.025, T); toe(0.02 * s, 0.030, T); toe(-s * 0.46, 0.024, T); toe(Math.PI - s * 0.25, 0.013, L + 2);
  }
  return g.build();
}
