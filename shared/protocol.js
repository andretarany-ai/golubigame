// Двоичный снимок мира. Каждый голубь кодируется одинаково: по пакетам нельзя понять, кто человек.
import { BODY_F32, BODY_U8, F } from './sim.js';

export const ENT = 13;
const SELF = BODY_F32.length * 4 + BODY_U8.length;
const HEAD = 11;

export function encodeSnap(tick, ack, self, selfBody, ents) {
  const buf = new ArrayBuffer(HEAD + SELF + ents.length * ENT), v = new DataView(buf);
  v.setUint8(0, 1); v.setUint32(1, tick); v.setUint32(5, ack); v.setUint8(9, self); v.setUint8(10, ents.length);
  let o = HEAD;
  if (selfBody) { for (const k of BODY_F32) { v.setFloat32(o, selfBody[k]); o += 4; } for (const k of BODY_U8) v.setUint8(o++, selfBody[k]); }
  o = HEAD + SELF;
  for (const e of ents) {
    const p = e.p;
    v.setInt16(o, p.x * 1000); v.setInt16(o + 2, p.y * 1000); v.setInt16(o + 4, p.z * 1000);
    v.setInt16(o + 6, (p.yaw / Math.PI) * 32767);
    v.setInt8(o + 8, Math.max(-127, Math.min(127, p.pitch * 80)));
    v.setUint8(o + 9, (p.ground ? F.GROUND : 0) | (p.flap ? F.FLAP : 0) | (p.dead ? F.DEAD : 0) | (p.run ? F.RUN : 0));
    v.setUint8(o + 10, p.act);
    v.setUint8(o + 11, p.gun * 255);
    v.setUint8(o + 12, e.gen & 255);
    o += ENT;
  }
  return buf;
}

export function decodeSnap(buf) {
  const v = new DataView(buf), n = v.getUint8(10), self = v.getUint8(9);
  const s = { tick: v.getUint32(1), ack: v.getUint32(5), self, body: null, n, e: new Float32Array(n * 9) };
  let o = HEAD;
  if (self !== 255) { s.body = {}; for (const k of BODY_F32) { s.body[k] = v.getFloat32(o); o += 4; } for (const k of BODY_U8) s.body[k] = v.getUint8(o++); }
  o = HEAD + SELF;
  for (let i = 0; i < n; i++, o += ENT) {
    const j = i * 9;
    s.e[j] = v.getInt16(o) / 1000; s.e[j + 1] = v.getInt16(o + 2) / 1000; s.e[j + 2] = v.getInt16(o + 4) / 1000;
    s.e[j + 3] = (v.getInt16(o + 6) / 32767) * Math.PI; s.e[j + 4] = v.getInt8(o + 8) / 80;
    s.e[j + 5] = v.getUint8(o + 9); s.e[j + 6] = v.getUint8(o + 10); s.e[j + 7] = v.getUint8(o + 11) / 255; s.e[j + 8] = v.getUint8(o + 12);
  }
  return s;
}

export function encodeInput(seq, viewTick, i) {
  const v = new DataView(new ArrayBuffer(18));
  v.setUint8(0, 2); v.setUint32(1, seq); v.setFloat32(5, viewTick); v.setUint8(9, i.b); v.setUint8(10, i.mv);
  v.setInt16(11, (i.my / Math.PI) * 32767); v.setInt16(13, (i.yaw / Math.PI) * 32767); v.setInt16(15, i.pitch * 10000);
  return v.buffer;
}
export function decodeInput(buf) {
  const v = new DataView(buf);
  return { seq: v.getUint32(1), viewTick: v.getFloat32(5), b: v.getUint8(9), mv: v.getUint8(10) ? 1 : 0, my: (v.getInt16(11) / 32767) * Math.PI, yaw: (v.getInt16(13) / 32767) * Math.PI, pitch: Math.max(-1.4, Math.min(1.4, v.getInt16(15) / 10000)) };
}
/** Клиент должен прогнозировать теми же округлёнными числами, что увидит сервер. */
export const quantize = (i) => decodeInput(encodeInput(0, 0, i));
