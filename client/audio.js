// Весь звук синтезируется: воркование, хлопки крыльев, выстрел, гул города.
let ctx, out, noise, vol = 0.7;
export function initAudio() {
  if (ctx) { ctx.resume(); return; }
  try { ctx = new AudioContext(); } catch { return; }
  const cmp = ctx.createDynamicsCompressor(); out = ctx.createGain(); out.gain.value = vol; out.connect(cmp).connect(ctx.destination);
  noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  for (const [f, q, g, lfo] of [[170, 0.4, 0.075, 0.05], [620, 0.3, 0.016, 0.13]]) { // город и ветер
    const s = src(true), b = bq('lowpass', f, q), a = ctx.createGain(), l = ctx.createOscillator(), k = ctx.createGain(); a.gain.value = g; l.frequency.value = lfo; k.gain.value = g * 0.45; l.connect(k).connect(a.gain); l.start(); s.connect(b).connect(a).connect(out); s.start();
  }
}
const src = (loop) => { const s = ctx.createBufferSource(); s.buffer = noise; s.loop = loop; return s; };
const bq = (t, f, q) => { const b = ctx.createBiquadFilter(); b.type = t; b.frequency.value = f; b.Q.value = q; return b; };
export const setVolume = (v) => { vol = v; if (out) out.gain.setTargetAtTime(v, ctx.currentTime, 0.05); };
export function listener(p, f) { if (!ctx) return; const l = ctx.listener; if (l.positionX) { l.positionX.value = p.x; l.positionY.value = p.y; l.positionZ.value = p.z; l.forwardX.value = f.x; l.forwardY.value = f.y; l.forwardZ.value = f.z; } else { l.setPosition(p.x, p.y, p.z); l.setOrientation(f.x, f.y, f.z, 0, 1, 0); } }
const pan = (x, y, z, ref = 1.2) => { const p = ctx.createPanner(); p.panningModel = 'equalpower'; p.refDistance = ref; p.rolloffFactor = 1.2; if (p.positionX) { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; } else p.setPosition(x, y, z); p.connect(out); return p; };
const env = (t, pts) => { const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); for (const [d, v] of pts) g.gain.linearRampToValueAtTime(Math.max(v, 0.0001), t + d); return g; };
export function shot(x, y, z) {
  if (!ctx) return; const t = ctx.currentTime, p = pan(x, y, z, 4);
  const n = src(), f = bq('lowpass', 7000, 0.6); f.frequency.setValueAtTime(9000, t); f.frequency.exponentialRampToValueAtTime(420, t + 0.32); n.connect(f).connect(env(t, [[0.001, 1.6], [0.05, 0.55], [0.4, 0.05], [0.9, 0]])).connect(p); n.start(t); n.stop(t + 1);
  const o = ctx.createOscillator(); o.frequency.setValueAtTime(170, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.14); o.connect(env(t, [[0.002, 1.3], [0.2, 0]])).connect(p); o.start(t); o.stop(t + 0.25);
  for (const [d, g] of [[0.13, 0.16], [0.29, 0.10], [0.47, 0.05]]) { const e = src(); e.connect(bq('lowpass', 1100, 0.4)).connect(env(t + d, [[0.01, g], [0.35, 0]])).connect(p); e.start(t + d); e.stop(t + d + 0.4); } // эхо от домов
}
export function coo(x, y, z, k = 0) {
  if (!ctx) return; const t = ctx.currentTime, p = pan(x, y, z, 0.9), base = 255 + k * 60;
  for (const [d, l, a, b, r] of [[0, 0.34, 0.9, 1.0, 26], [0.42, 0.72, 1.02, 1.28, 23], [1.22, 0.42, 1.12, 0.88, 26]]) { // «гу-грруу-гу» с раскатом
    const o = ctx.createOscillator(), o2 = ctx.createOscillator(), am = ctx.createGain(), l2 = ctx.createOscillator(), lg = ctx.createGain(), s = t + d;
    for (const [q, m] of [[o, 1], [o2, 2.01]]) { q.type = 'sine'; q.frequency.setValueAtTime(base * a * m, s); q.frequency.linearRampToValueAtTime(base * b * m, s + l * 0.5); q.frequency.linearRampToValueAtTime(base * a * 0.96 * m, s + l); q.start(s); q.stop(s + l); }
    l2.frequency.value = r; lg.gain.value = 0.42; am.gain.value = 0.58; l2.connect(lg).connect(am.gain); l2.start(s); l2.stop(s + l); const h = ctx.createGain(); h.gain.value = 0.14; o.connect(am); o2.connect(h).connect(am); am.connect(env(s, [[0.05, 0.30], [l * 0.7, 0.24], [l, 0]])).connect(p);
  }
}
export function flap(x, y, z, g = 1) { if (!ctx) return; const t = ctx.currentTime, n = src(); n.connect(bq('bandpass', 620 + Math.random() * 380, 0.7)).connect(env(t, [[0.012, 0.34 * g], [0.035, 0.16 * g], [0.085, 0]])).connect(pan(x, y, z, 0.8)); n.start(t, Math.random()); n.stop(t + 0.1); }
export function click(x, y, z, f = 2600, g = 0.12, d = 0.03) { if (!ctx) return; const t = ctx.currentTime, n = src(); n.connect(bq('bandpass', f, 3)).connect(env(t, [[0.001, g], [d, 0]])).connect(pan(x, y, z, 0.8)); n.start(t, Math.random()); n.stop(t + d + 0.02); }
