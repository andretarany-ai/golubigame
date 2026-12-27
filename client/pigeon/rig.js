// Процедурная анимация одного голубя. Пишет 28 матриц 3×4 в строку текстуры костей.
import { BONE as K, NB, PIV, HIP, HOCK, FOOT } from './model.js';
import { ACT, F, WALK } from '../../shared/sim.js';

export const FLOATS = NB * 12;
const M = Array.from({ length: NB }, () => new Float32Array(12));
const TMP = new Float32Array(12);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const frac = (x) => x - Math.floor(x);
const lerp = (a, b, t) => a + (b - a) * t;

function mul(o, a, b) {
  for (let r = 0; r < 12; r += 4) {
    const x = a[r], y = a[r + 1], z = a[r + 2];
    o[r] = x * b[0] + y * b[4] + z * b[8]; o[r + 1] = x * b[1] + y * b[5] + z * b[9]; o[r + 2] = x * b[2] + y * b[6] + z * b[10];
    o[r + 3] = x * b[3] + y * b[7] + z * b[11] + a[r + 3];
  }
}
/** Поворот Y·X·Z вокруг опоры кости + сдвиг + масштаб, поверх родителя. */
function bone(i, par, rx = 0, ry = 0, rz = 0, tx = 0, ty = 0, tz = 0, s = 1) {
  const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry), cz = Math.cos(rz), sz = Math.sin(rz);
  const T = TMP, px = PIV[i * 3], py = PIV[i * 3 + 1], pz = PIV[i * 3 + 2];
  T[0] = (cy * cz + sy * sx * sz) * s; T[1] = (-cy * sz + sy * sx * cz) * s; T[2] = sy * cx * s;
  T[4] = cx * sz * s; T[5] = cx * cz * s; T[6] = -sx * s;
  T[8] = (-sy * cz + cy * sx * sz) * s; T[9] = (sy * sz + cy * sx * cz) * s; T[10] = cy * cx * s;
  T[3] = px + tx - (T[0] * px + T[1] * py + T[2] * pz); T[7] = py + ty - (T[4] * px + T[5] * py + T[6] * pz); T[11] = pz + tz - (T[8] * px + T[9] * py + T[10] * pz);
  mul(M[i], par, T);
}
/** Кость, повёрнутая кратчайшей дугой d0→d1 и поставленная опорой в точку. Всё в пространстве корня. */
function arcBone(i, root, d0, d1, at) {
  const v0 = d0[1] * d1[2] - d0[2] * d1[1], v1 = d0[2] * d1[0] - d0[0] * d1[2], v2 = d0[0] * d1[1] - d0[1] * d1[0];
  const c = d0[0] * d1[0] + d0[1] * d1[1] + d0[2] * d1[2], k = 1 / (1 + Math.max(c, -0.999)), T = TMP;
  T[0] = v0 * v0 * k + c; T[1] = v0 * v1 * k - v2; T[2] = v0 * v2 * k + v1;
  T[4] = v0 * v1 * k + v2; T[5] = v1 * v1 * k + c; T[6] = v1 * v2 * k - v0;
  T[8] = v0 * v2 * k - v1; T[9] = v1 * v2 * k + v0; T[10] = v2 * v2 * k + c;
  const px = PIV[i * 3], py = PIV[i * 3 + 1], pz = PIV[i * 3 + 2];
  T[3] = at[0] - (T[0] * px + T[1] * py + T[2] * pz); T[7] = at[1] - (T[4] * px + T[5] * py + T[6] * pz); T[11] = at[2] - (T[8] * px + T[9] * py + T[10] * pz);
  mul(M[i], root, T);
}
const L1 = Math.hypot(HOCK[1] - HIP[1], HOCK[2] - HIP[2]), L2 = Math.hypot(FOOT[1] - HOCK[1], FOOT[2] - HOCK[2]);
const D1 = [0, (HOCK[1] - HIP[1]) / L1, (HOCK[2] - HIP[2]) / L1], D2 = [0, (FOOT[1] - HOCK[1]) / L2, (FOOT[2] - HOCK[2]) / L2];
const ROOT = new Float32Array(12), LOCAL = new Float32Array(12);

export class Rig {
  constructor(seed) {
    this.seed = seed; this.t = seed * 13.7; this.ph = frac(seed * 7.13);
    this.sp = 0; this.walk = 0; this.open = 0; this.air = 0; this.fl = 0; this.peck = 0; this.coo = 0; this.preen = 0; this.sit = 0; this.gun = 0; this.dead = 0; this.run = 0;
    this.wph = frac(seed * 3.1); this.pt = frac(seed * 5.7); this.side = seed % 2 ? 1 : -1;
    this.ly = 0; this.lp = 0; this.lty = 0; this.ltp = 0; this.lr = 0; this.look = seed % 3; this.blink = seed % 4; this.vy = 0; this.bp = 0; this.turn = 0; this.py = null; this.kick = 0; this.land = 0; this.size = 0.965 + 0.07 * frac(seed * 9.77);
  }
  reset() { this.dead = 0; this.py = null; }

  /** st: x,y,z,yaw,pitch,flags,act,gun; vel: sp (м/с), vy */
  update(st, dt, out, off) {
    const dmp = (k, to, r) => (this[k] += (to - this[k]) * (1 - Math.exp(-r * dt)));
    const g = st.flags & F.GROUND, dead = !!(st.flags & F.DEAD), flapping = !!(st.flags & F.FLAP);
    this.t += dt;
    dmp('sp', dead ? 0 : st.sp, 14); dmp('vy', st.vy, 10);
    dmp('walk', g && !dead ? clamp(this.sp / (WALK * 0.5)) : 0, 14); dmp('run', st.flags & F.RUN ? 1 : 0, 8);
    const wasAir = this.air; dmp('air', g || dead ? 0 : 1, g ? 11 : 16);
    if (wasAir > 0.6 && g) this.land = 1; this.land = Math.max(0, this.land - dt * 3);
    dmp('open', g || dead ? 0 : 1, g ? 9 : 22); dmp('fl', flapping || (!g && (this.vy < -1.35 || this.sp < 1.2)) ? 1 : 0, 12);
    dmp('peck', st.act === ACT.PECK ? 1 : 0, 9); dmp('coo', st.act === ACT.COO ? 1 : 0, 7); dmp('preen', st.act === ACT.PREEN ? 1 : 0, 5); dmp('sit', st.act === ACT.SIT ? 1 : 0, 4);
    this.gun = st.gun; dmp('dead', dead ? 1 : 0, 9); this.kick = Math.max(0, this.kick - dt * 5);
    const dy = this.py === null ? 0 : st.yaw - this.py; this.py = st.yaw;
    dmp('turn', clamp(Math.atan2(Math.sin(dy), Math.cos(dy)) / Math.max(dt, 1e-3), -5, 5), 8);

    // взгляд — резкими саккадами, как у настоящей птицы
    if ((this.look -= dt) < 0) {
      const r = () => frac(Math.sin((this.seed + this.t) * 91.7 + Math.random() * 50) * 437.5);
      this.look = 0.25 + r() * r() * 3.2; this.lty = (r() - 0.5) * 2.5; this.ltp = (r() - 0.45) * 0.7; this.ltr = (r() - 0.5) * 0.7;
    }
    const calm = 1 - Math.max(this.peck, this.preen, this.gun, this.dead);
    const mov = 1 - 0.65 * this.walk - 0.2 * this.air;
    dmp('ly', this.lty * calm * mov, 24); dmp('lp', this.ltp * calm * mov, 24); dmp('lr', (this.ltr || 0) * calm * mov, 20);
    if ((this.blink -= dt) < -0.16) this.blink = 1 + Math.random() * 5;
    const blink = Math.max(this.blink < 0 ? Math.sin((-this.blink / 0.16) * Math.PI) : 0, this.dead, this.sit * (Math.sin(this.t * 0.35 + this.seed) > 0.1 ? 0.85 : 0));

    // шаг: фаза привязана к пройденному пути, лапы не скользят
    const sp = this.sp, stride = 0.075 + 0.095 * clamp(sp / WALK) + 0.10 * clamp((sp - WALK) / 0.8), duty = lerp(0.6, 0.42, this.run);
    this.ph += (sp * dt) / stride + (this.walk < 0.2 ? Math.abs(this.turn) * dt * 0.22 : 0);
    const w = this.walk, step2 = frac(this.ph * 2), turnStep = clamp(Math.abs(this.turn) * 0.5) * (1 - w) * (1 - this.air);
    // голова: замирает в мире, пока тело идёт, затем бросок вперёд
    const bob = (step2 < 0.62 ? 1 - 2 * (step2 / 0.62) : -1 + 2 * ss(0.62, 1, step2)) * w * (1 - this.run * 0.45);

    // клевок
    if (this.peck > 0.05) this.pt += dt * (1.55 + 0.35 * Math.sin(this.t * 1.3 + this.seed)); else this.pt = 0;
    const pk = frac(this.pt), jab = this.peck * (0.70 + 0.30 * (pk < 0.18 ? ss(0, 0.18, pk) : pk < 0.32 ? 1 : 1 - ss(0.32, 0.6, pk) + ss(0.92, 1, pk) * 0.1));
    const nib = this.preen * Math.sin(this.t * 17) * (Math.sin(this.t * 1.9 + this.seed) > -0.3 ? 1 : 0.1);
    const cooB = this.coo * (0.5 + 0.5 * Math.sin(this.t * 7.5));
    const breath = Math.sin(this.t * 2.6 + this.seed);

    // полёт
    const climb = clamp(this.vy / 1.8, -1, 1), fast = clamp(sp / 3), A = this.air;
    this.wph += dt * lerp(7.4, 9.0, clamp(climb));
    const wp = this.wph * Math.PI * 2, down = Math.cos(wp), mid = Math.sin(wp);
    dmp('bp', A * (lerp(-0.42, 0.34, fast) - climb * 0.16 * (1 - fast)), 8);
    const bodyLift = A * this.fl * -0.010 * Math.sin(wp - 0.6);

    // корень
    const c = Math.cos(st.yaw), s = Math.sin(st.yaw), z = this.size;
    ROOT[0] = c * z; ROOT[2] = s * z; ROOT[5] = z; ROOT[8] = -s * z; ROOT[10] = c * z; ROOT[3] = st.x; ROOT[7] = st.y; ROOT[11] = st.z;

    const D = this.dead, bank = clamp(-this.turn * 0.13, -0.6, 0.6) * A;
    const crouch = this.land * 0.018 + this.gun * 0.004;
    const by = -0.015 - 0.003 * w - 0.044 * this.sit - crouch + 0.0028 * w * Math.cos(this.ph * 4 * Math.PI) + 0.0008 * breath + bodyLift + D * -0.040;
    const bpitch = this.bp + this.peck * 0.50 + jab * 0.12 + w * 0.05 + this.run * 0.10 - this.gun * 0.10 - this.kick * 0.22 + this.coo * 0.16 + cooB * 0.10 - this.sit * 0.12 + this.preen * 0.05 + D * 0.1;
    bone(0, ROOT, bpitch, this.preen * this.side * -0.10, bank + w * 0.055 * Math.sin(this.ph * 2 * Math.PI) + D * 1.62 * this.side, 0, by, 0, 1 + this.sit * 0.035 + breath * 0.004);

    // шея и голова
    const hz = bob * 0.0115, lk = this.ly, P = this.preen, pf = A * (0.20 + 0.45 * fast), hold = -this.bp;
    const n0 = this.peck * 0.34 + jab * 0.24 + this.coo * 0.18 - P * 0.05 + pf * 0.55 + this.sit * -0.16, n1 = this.peck * 0.38 + jab * 0.30 + this.coo * 0.15 + P * 0.35 + pf * 0.45 + this.sit * -0.10 + D * 0.12, n2 = this.peck * 0.28 + jab * 0.26 + P * 0.45 + pf * 0.2 + this.sit * 0.20 + D * 0.15;
    const puff = 1 + this.coo * (0.13 + 0.05 * cooB) + this.sit * 0.05;
    const py = P * this.side;
    bone(1, M[0], n0, lk * 0.10 + py * 0.55, 0, 0, this.sit * -0.004, hz * 0.6, 1 + (puff - 1) * 0.7);
    bone(2, M[1], n1, lk * 0.20 + py * 0.75, 0, 0, this.sit * -0.009, hz * 0.9, puff);
    bone(3, M[2], n2, lk * 0.25 + py * 0.75, 0, 0, this.sit * -0.007, hz * 0.9, 1 / Math.pow(puff, 0.8));
    const level = -(n0 + n1 + n2) - bpitch * 0.9 + hold * 0;
    const hr = level * (1 - this.peck * 0.72) * (1 - P * 0.85) * (1 - D) + this.lp + cooB * 0.25 - P * 0.35 + nib * 0.10 + jab * 0.12 - this.gun * st.pitch * 0.7;
    bone(4, M[3], hr, lk * 0.62 + py * 0.55 + nib * 0.05, this.lr + py * 0.5 * P, 0, 0, hz * 0.5);
    bone(K.LID, M[4], (1 - blink) * 2.7, 0, 0, 0, 0, 0, 0.6 + 0.4 * clamp(blink * 4));

    // хвост
    const fan = clamp(A * (0.75 - fast * 0.5 + (1 - this.fl) * 0.15) + this.coo * 0.45 + D * 0.4 + this.land * 0.6);
    bone(5, M[0], -this.bp * 0.25 + A * 0.12 - this.peck * 0.18 + this.coo * 0.22 + 0.03 * Math.sin(this.ph * 4 * Math.PI) * w + (1 - fast) * A * 0.35, this.turn * -0.03 * A, 0);
    bone(6, M[5], 0, -fan * 0.62, 0); bone(7, M[5], 0, fan * 0.62, 0);

    // крылья: щиток прячется, пока раскрываются маховые
    const op = this.open, gw = this.gun;
    for (let q = 0; q < 2; q++) {
      const sd = q ? -1 : 1, W = q ? K.WR : K.WL, armed = q ? gw : 0;
      const o = Math.max(op, armed, D * 0.55), shell = 1 - ss(0.05, 0.42, o);
      bone(q ? K.FOLDR : K.FOLDL, M[0], 0, 0, w * 0.012 * Math.sin(this.ph * 4 * Math.PI) * sd, sd * (this.sit * 0.002 + nib * 0.001), 0, 0, Math.max(shell, 1e-3));
      const sc = Math.max(ss(0.02, 0.45, o), 1e-3);
      if (sc < 0.01) { bone(W, M[0], 0, 0, 0, 0, 0, 0, 1e-3); for (let k = 1; k < 4; k++) M[W + k].set(M[W]); continue; }
      const f = this.fl, amp = lerp(1.05, 0.72, fast), up = 0.5 + 0.5 * down;           // 1 — верхняя точка
      const rise = clamp(-mid) * f;                                                       // подъём крыла: кисть подбирается
      const glide = (1 - f) * (0.20 + 0.03 * Math.sin(this.t * 3.1 + sd));
      const shut = 1 - o;
      let hz1 = sd * (f * (amp * down + 0.16) + glide), hy = sd * (f * (0.22 * mid) + shut * 1.1 + 0.03), hx = f * mid * -0.38 - 0.06;
      let fz = sd * f * (0.28 * Math.sin(wp - 0.5) * -1 - rise * 0.25), fy = sd * (-rise * 0.55 - shut * 2.0 - (1 - f) * 0.10);
      let kz = sd * f * (0.42 * Math.sin(wp - 1.0) * -1 - rise * 0.15), ky = sd * (rise * 0.80 + shut * 2.2 + (1 - f) * 0.10), tz = sd * f * -0.38 * Math.sin(wp - 1.35) + sd * (1 - f) * 0.10;
      if (armed) { // правое крыло обхватывает рукоять
        const a = ss(0, 0.8, armed);
        hz1 = lerp(hz1, -0.10, a); hy = lerp(hy, 1.02, a); hx = lerp(hx, -0.75, a);
        fz = lerp(fz, 0, a); fy = lerp(fy, 0.62, a); kz = lerp(kz, 0, a); ky = lerp(ky, -1.9, a); tz = lerp(tz, 0, a);
      }
      if (D > 0.02) { hz1 = lerp(hz1, sd * -0.15, D); hy = lerp(hy, sd * 0.45, D); fy = lerp(fy, sd * -0.8, D); ky = lerp(ky, sd * 0.9, D); }
      bone(W, M[0], hx, hy, hz1, 0, 0, 0, sc * (armed ? lerp(1, 0.86, armed) : 1));
      bone(W + 1, M[W], 0, fy, fz); bone(W + 2, M[W + 1], 0, ky, kz); bone(W + 3, M[W + 2], 0, 0, tz);
    }

    // лапы: двухзвенная IK от бедра к стопе
    for (let q = 0; q < 2; q++) {
      const sd = q ? -1 : 1, L = q ? K.LR : K.LL, T = q ? K.TOER : K.TOEL, ph = frac(this.ph + q * 0.5), R = duty * stride * 0.5;
      let fz, fy = FOOT[1], lift = 0;
      if (ph < duty) fz = R * (1 - (2 * ph) / duty);
      else { const e = (ph - duty) / (1 - duty); fz = -R + 2 * R * ss(0, 1, e); lift = Math.sin(e * Math.PI); }
      fz = fz * w + FOOT[2]; fy += lift * (0.020 * w + 0.010 * turnStep + 0.012 * this.run);
      let fx = sd * (FOOT[0] - 0.006 * w), curl = lift * w * 0.9;
      const tuck = A * (1 - ss(-0.6, -1.3, this.vy) * (1 - fast));                       // перед посадкой лапы вперёд
      fz = lerp(fz, lerp(0.034, -0.082, tuck), A); fy = lerp(fy, lerp(0.022, 0.078 + this.bp * -0.05, tuck), A); fx = lerp(fx, sd * 0.021, A); curl = lerp(curl, tuck * 1.3, A);
      if (D > 0.02) { fy = lerp(fy, 0.052 + 0.02 * sd * this.side, D); fz = lerp(fz, -0.02 + 0.02 * sd, D); fx = lerp(fx, this.side * 0.062 + sd * 0.004, D); curl = lerp(curl, 1.3, D); }
      // бедро в пространстве корня: M0 посчитан от корня в мире, поэтому повторяем локально
      const b = LOCAL, hx = sd * HIP[0], hyy = HIP[1] - PIV[1], hzz = HIP[2];
      const cp = Math.cos(bpitch), spn = Math.sin(bpitch), rz = bank + D * 1.62 * this.side, cz = Math.cos(rz), szn = Math.sin(rz);
      b[0] = hx * cz - hyy * szn; const yy = hx * szn + hyy * cz; b[1] = yy * cp - hzz * spn + PIV[1] + by; b[2] = yy * spn + hzz * cp;
      let dx = fx - b[0], dyy = fy - b[1], dz = fz - b[2], d = Math.hypot(dx, dyy, dz);
      const mx = (L1 + L2) * 0.995; if (d > mx) { const k = mx / d; dx *= k; dyy *= k; dz *= k; d = mx; }
      d = Math.max(d, 0.012); const a = clamp((L1 * L1 - L2 * L2 + d * d) / (2 * d), -L1, L1), h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
      const ux = dx / d, uy = dyy / d, uz = dz / d; let ex = 0 - ux * -uz, ey = 0 - uy * -uz, ez = -1 - uz * -uz; const el = Math.hypot(ex, ey, ez) || 1; ex /= el; ey /= el; ez /= el; // сустав сгибается назад
      const j = [b[0] + ux * a + ex * h, b[1] + uy * a + ey * h, b[2] + uz * a + ez * h], hip = [b[0], b[1], b[2]], ft = [b[0] + dx, b[1] + dyy, b[2] + dz];
      const v1 = [(j[0] - hip[0]) / L1, (j[1] - hip[1]) / L1, (j[2] - hip[2]) / L1], v2 = [(ft[0] - j[0]) / L2, (ft[1] - j[1]) / L2, (ft[2] - j[2]) / L2];
      arcBone(L, ROOT, D1, v1, hip); arcBone(L + 1, ROOT, D2, v2, j);
      bone(L + 2, ROOT, curl * 0.55 + tuck * 1.1 + (ph > duty * 0.8 && ph < duty + 0.1 ? 0.35 * w : 0), 0, 0, ft[0] - PIV[(L + 2) * 3], ft[1] - PIV[(L + 2) * 3 + 1], ft[2] - PIV[(L + 2) * 3 + 2]);
      bone(T, M[L + 2], curl * 0.9 + Math.max(0, this.sit) * 0.2, 0, 0);
    }

    // пистолет держится в осях взгляда, не болтается вместе с корпусом
    const gd = ss(0.15, 1, gw);
    bone(K.GUN, ROOT, -st.pitch * gd + (1 - gd) * 1.25 - this.kick * 0.55, (1 - gd) * 0.5, 0, -0.064, lerp(0.085, 0.158, gd) + by, lerp(0.02, 0.112, gd) - this.kick * 0.025, Math.max(0.01, ss(0.02, 0.3, gw)));

    for (let i = 0, o = off; i < NB; i++, o += 12) out.set(M[i], o);
  }
}
