import '@fontsource/sofia-sans-extra-condensed/600.css'; import '@fontsource/sofia-sans-extra-condensed/700.css'; import '@fontsource/sofia-sans-extra-condensed/800.css'; import '@fontsource-variable/golos-text';
import './style.css';
import * as THREE from 'three';
import { createStage } from './scene/stage.js';
import { buildRoof } from './scene/roof.js';
import { buildCity } from './scene/city.js';
import { FX } from './scene/fx.js';
import { Flock, preparePistol } from './pigeon/flock.js';
import { manager, model, pigeonTextures, useLite, upload } from './assets.js';
import { online, offline } from './net.js';
import { Input } from './input.js';
import * as snd from './audio.js';
import { Room, FLOCK } from '../shared/room.js';
import { B, DT, F, TICK, WING, RELOAD, step, aimLine, wrap, makeBody } from '../shared/sim.js';
import { decodeSnap, encodeInput, encodeSnap, quantize } from '../shared/protocol.js';
import { groundAt, rayWorld } from '../shared/world.js';

const $ = (s) => document.querySelector(s), qs = new URLSearchParams(location.search), store = (k, d) => { try { return localStorage.getItem('gol.' + k) ?? d; } catch { return d; } }, save = (k, v) => { try { localStorage.setItem('gol.' + k, v); } catch {} };
const coarse = matchMedia('(pointer: coarse)').matches, quality = +(qs.get('q') ?? store('q', coarse ? 0 : 2));
if (quality === 0) useLite();
manager.onProgress = (_, a, b) => { $('#load b').style.width = Math.round((a / Math.max(b, 60)) * 100) + '%'; };

const canvas = $('#c'), hud = $('#hud'), menu = $('#menu'), input = new Input(canvas, hud);
const stage = await createStage(canvas, quality).catch((e) => { $('#load p').textContent = 'Не удалось запустить WebGL 2. Обновите браузер или включите аппаратное ускорение.'; throw e; });
const { scene, camera, composer, renderer } = stage;
const [roof, , tex, gun] = await Promise.all([buildRoof(scene, quality), buildCity(scene, quality, stage.sunAz), pigeonTextures(), model('service_pistol')]).catch((e) => { $('#load p').textContent = 'Не загрузились файлы игры. Обновите страницу.'; throw e; });
const flock = new Flock(FLOCK, tex, preparePistol(gun)); scene.add(flock.group);
const fx = new FX(scene, (x, z, y) => groundAt(x, z, y));

// ---------- состояние ----------
const states = Array.from({ length: FLOCK }, () => ({ x: 0, y: -40, z: 0, yaw: 0, pitch: 0, flags: 1, act: 0, gun: 0, sp: 0, vy: 0, hide: true, gen: -1, coo: 0, fl: 0 }));
let snaps = [], clock = null, clockTo = null, errY = 0, link = null, me = -1, body = null, prev = null, pending = [], seq = 0, acc = 0, err = new THREE.Vector3(), phase = 'play', endsAt = 0, dead = null, myId = 0, playing = false, blend = null, shake = 0, now = performance.now() / 1000, tAll = 0;
const demo = new Room('demo', 20); for (let i = 0; i < 300; i++) demo.update(); let demoAcc = 0;

function onSnap(buf) {
  const s = decodeSnap(buf), t = performance.now() / 1000; const off = s.tick - t * TICK; if (clock === null || Math.abs(off - clockTo) > 25) clock = clockTo = off; else clockTo += (off - clockTo) * (off > clockTo ? 0.2 : 0.02);
  if (snaps.length && s.tick <= snaps.at(-1).tick) { if (snaps.at(-1).tick - s.tick < 300) return; snaps = []; } snaps.push(s); if (snaps.length > 40) snaps.shift();
  if (!playing || s.self === 255) return;
  if (s.self !== me || !body || body.dead !== s.body.dead) { me = s.self; body = { ...s.body }; prev = { ...body }; pending = []; err.set(0, 0, 0); errY = 0; return; }
  // сверка с сервером: берём его состояние и заново проигрываем неподтверждённый ввод
  const old = body; body = { ...s.body }; pending = pending.filter((p) => p.seq > s.ack); for (const p of pending) step(body, p.i);
  prev = { ...prev, x: prev.x + body.x - old.x, y: prev.y + body.y - old.y, z: prev.z + body.z - old.z, yaw: prev.yaw + wrap(body.yaw - old.yaw) }; errY += wrap(old.yaw - body.yaw); // сдвигаем весь отрезок, чтобы картинка не дёрнулась
  const dx = old.x - body.x, dy = old.y - body.y, dz = old.z - body.z; if (dx * dx + dy * dy + dz * dz < 1) { err.x += dx; err.y += dy; err.z += dz; } else err.set(0, 0, 0);
}
function onMsg(m) {
  switch (m.t) {
    case 'hello': mode = m.mode; out = null; dead = null; body = null; me = -1; stage.pain(0); myId = m.id; phase = m.phase; endsAt = now + m.time; for (const p of fx.piles.slice()) fx.delPile(p.id); m.piles.forEach((p) => fx.addPile(p)); break;
    case 'body': input.reset(m.yaw); if (dead) { blend = { t: 0, p: camera.position.clone(), q: camera.quaternion.clone() }; note('Вы снова голубь', 1.8); } dead = null; out = null; me = -1; stage.pain(0); body = null; break;
    case 'dead': dead = { by: m.by, i: m.i }; body = null; stage.pain(0.6); navigator.vibrate?.([60, 40, 120]); note(`Вас вычислил ${m.by}`, 3.4); break;
    case 'out': if (!out) { out = { see: m.see, k: 0 }; dead = null; body = null; me = -1; stage.pain(0); input.reset(input.yaw); if (phase === 'play') { note('Вы выбыли', 2); tip(input.touch ? '«Другой» переключает, за кем смотреть' : 'Клик переключает, за кем смотреть', 6); } } else { const cur = out.see[out.k]; out.see = m.see; out.k = Math.max(0, m.see.indexOf(cur)); } break;
    case 'wrong': note(mode === 'ko' ? 'Это был просто голубь. Теперь все смотрят на вас' : 'Это был просто голубь. −1', 2); break;
    case 'grain': note('Наклевались. +1', 1.3); break;
    case 'pile': fx.addPile(m); tip('Кто-то рассыпал крошки'); break;
    case 'unpile': fx.delPile(m.id); break;
    case 'score': board = m.p; phase = m.phase; mode = m.mode; winner = m.win; if (Math.abs(endsAt - now - m.time) > 1.5) endsAt = now + m.time; drawBoard(); break;
    case 'phase': phase = m.phase; endsAt = now + m.time; if (m.phase === 'play') note(mode === 'ko' ? 'Нокаут. Одна жизнь' : 'Новый раунд', 1.8); else if (mode === 'ko') note(winner === myId ? 'Вы последний на крыше' : winner ? `Остался ${board.find((p) => p.id === winner)?.n}` : 'Ничья', 4); drawBoard(); break;
    case 'shot': onShot(m); break;
  }
}
function onShot(m) {
  const s = states[m.i]; let x = s.x, y = s.y + 0.17, z = s.z; const dx = m.at[0] - x, dy = m.at[1] - y, dz = m.at[2] - z, l = Math.hypot(dx, dy, dz) || 1; x += (dx / l) * 0.26 - Math.cos(s.yaw) * 0.06; z += (dz / l) * 0.26 + Math.sin(s.yaw) * 0.06;
  fx.shot(x, y, z, dx / l, dy / l, dz / l); snd.shot(x, y, z); flock.rigs[m.i].kick = 1; const d = camera.position.distanceTo(new THREE.Vector3(x, y, z)); shake = Math.max(shake, m.i === me ? 1 : 0.5 / (1 + d));
  if (m.hit >= 0) fx.burst(m.at[0], m.at[1] - 0.1, m.at[2], dx / l, dz / l); else if (!m.far) { fx.hit(...m.at); snd.click(...m.at, 1400, 0.4, 0.09); }
  if (m.who) { const n = (id) => board.find((p) => p.id === id)?.n || '?'; feed(m.by === myId ? 'Вы' : n(m.by), m.who === myId ? 'вас' : n(m.who)); if (m.by === myId) note(mode === 'ko' ? 'Человек!' : 'Человек! +3', 1.8); }
}

// ---------- интерфейс ----------
let mode = 'score', winner = 0, out = null, board = [], noteT = 0, tipT = 0; const note = (t, d) => { $('#note').textContent = t; $('#note').classList.add('on'); noteT = d; }, tip = (t, d = 4) => { $('#tip').textContent = t; tipT = d; };
function feed(a, b) { const li = document.createElement('li'), x = document.createElement('b'), y = document.createElement('b'); x.textContent = a; y.textContent = b; li.append(x, a === 'Вы' ? ' сняли ' : ' → ', y); $('#feed').prepend(li); setTimeout(() => li.remove(), 7000); while ($('#feed').children.length > 5) $('#feed').lastChild.remove(); }
function drawBoard() {
  const b = $('#board'), tb = b.tBodies[0]; b.caption.textContent = phase === 'break' ? (mode === 'ko' ? (winner ? `Победа: ${board.find((p) => p.id === winner)?.n ?? ''}` : 'Ничья') : board[0] ? `Победа: ${board[0].n}` : 'Раунд окончен') : mode === 'ko' ? 'Нокаут' : 'Счёт'; $('#h1').textContent = mode === 'ko' ? 'Победы' : 'Очки';
  tb.replaceChildren(...board.map((p) => { const r = document.createElement('tr'); if (p.id === myId) r.className = 'me'; const c = document.createElement('td'); c.textContent = p.n; if (p.ai) { const s = document.createElement('small'); s.textContent = ' бот'; c.append(s); } if (mode === 'ko' && p.d && phase === 'play') { const s = document.createElement('small'); s.textContent = ' выбыл'; c.append(s); } r.append(c); for (const v of [p.s, p.k, p.m]) { const d = document.createElement('td'); d.textContent = v; r.append(d); } return r; }));
  const m = board.find((p) => p.id === myId); if (mode === 'ko') { $('#pts').textContent = `Осталось: ${board.filter((p) => !p.d).length}`; $('#who').textContent = m?.s ? `Ваши победы: ${m.s}` : ''; return; } $('#pts').textContent = m ? `${m.s} очк.` : ''; const h = board.filter((p) => p.id !== myId && !p.ai).length, a = board.filter((p) => p.ai).length; $('#who').textContent = h ? `Ещё людей на крыше: ${h}` + (a ? `, ботов-охотников: ${a}` : '') : `Ботов-охотников: ${a}`;
}
const showMenu = (v) => { menu.hidden = !v; input.on = !v; if (v) { input.clear(); if (document.pointerLockElement) document.exitPointerLock(); $('#play').textContent = playing ? 'Продолжить' : 'Играть'; $('#solo').hidden = playing; for (const i of document.querySelectorAll('#name, #room, #modes input')) i.disabled = playing; } else canvas.focus(); };
input.onmenu = () => showMenu(true);
addEventListener('keydown', (e) => { if (e.code === 'Escape' && playing && !input.locked) showMenu(menu.hidden); });
$('#name').value = store('name', ''); $('#room').value = qs.get('room') || ''; $('#q').value = quality; $('#sens').value = input.sens = +store('sens', 1); $('#vol').value = store('vol', 0.7); snd.setVolume(+$('#vol').value);
$('#q').onchange = (e) => { save('q', e.target.value); const u = new URL(location); u.searchParams.delete('q'); if (u.href === location.href) location.reload(); else location.href = u; };
$('#sens').oninput = (e) => save('sens', (input.sens = +e.target.value)); $('#vol').oninput = (e) => { save('vol', e.target.value); snd.setVolume(+e.target.value); };
const modeNow = () => $('#modes input:checked').value;
let last = null, tries = 0;
function drop() { playing = false; link = null; me = -1; body = null; dead = null; out = null; snaps = []; clock = null; hud.hidden = true; stage.pain(0); for (const p of fx.piles.slice()) fx.delPile(p.id); }
const on = { snap: onSnap, msg: onMsg, lost: () => { drop(); showMenu(true); if (tries++ > 3) { $('#msg').textContent = 'Связь пропала. Попробуйте зайти ещё раз.'; return; } start(false, 'Хост вышел, собираем крышу заново'); } };
async function handheld() { // весь экран, горизонтально и без гашения — где браузер это умеет
  if (!input.touch) return;
  try { if (!document.fullscreenElement) await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }); await screen.orientation?.lock?.('landscape'); } catch {}
  try { await navigator.wakeLock?.request('screen'); } catch {}
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && playing && input.touch) navigator.wakeLock?.request('screen').catch(() => {}); });
async function start(solo, why) {
  if (playing) { showMenu(false); input.lock(); return; }
  if (!why) { tries = 0; snd.initAudio(); input.lock(); handheld(); }
  const name = $('#name').value.trim(), room = $('#room').value.trim(), md = modeNow(); save('name', name); save('mode', md); $('#msg').textContent = solo ? '' : why || 'Подключаемся'; $('#play').disabled = $('#solo').disabled = true;
  snaps = []; clock = null; me = -1; seq = 0; pending = []; playing = true;
  try {
    link = solo ? offline({ name: name || 'Вы', mode: md, on }) : await online({ name, room, mode: md, on, status: (t) => { $('#msg').textContent = t; } });
    $('#msg').textContent = ''; hud.hidden = false; $('#touch').hidden = !input.touch; showMenu(false);
    if (!solo) { const u = new URL(location); room ? u.searchParams.set('room', room) : u.searchParams.delete('room'); u.searchParams.set('mode', md); history.replaceState(null, '', u); }
    note('Вы — голубь в центре кадра', 2.6); tip(!solo && link.host ? (input.touch ? 'Комнату держит ваш телефон: не сворачивайте игру' : 'Комнату держит ваш браузер: не закрывайте вкладку') : input.touch ? 'Слева идти, справа смотреть' : 'E клевать, Q ворковать, пробел лететь, правая кнопка — пистолет', 8);
  } catch (e) { drop(); if (document.pointerLockElement) document.exitPointerLock(); showMenu(true); $('#msg').textContent = e.message === 'full' ? 'Комната заполнена, в ней уже 12 человек.' : e.message === 'silent' ? 'Не удалось соединиться с хостом. Попробуйте другую сеть или другую комнату.' : 'Нет связи с сервером знакомств. Проверьте интернет или сыграйте без сети.'; }
  $('#play').disabled = $('#solo').disabled = false;
}
$('#invite').onclick = async () => {
  const f = $('#room'); if (!playing && !f.value.trim()) f.value = 'крыша-' + (1000 + Math.floor(Math.random() * 9000));
  const u = new URL(location.href.split(/[?#]/)[0]); if (f.value.trim()) u.searchParams.set('room', f.value.trim()); u.searchParams.set('mode', modeNow());
  try { if (coarse && navigator.share) await navigator.share({ title: 'Свой среди голубей', url: u.href }); else { await navigator.clipboard.writeText(u.href); $('#msg').textContent = 'Ссылка скопирована. Отправьте её друзьям и нажмите «Играть».'; } } catch (e) { if (e.name !== 'AbortError') $('#msg').textContent = u.href; }
};
{ const m = qs.get('mode') || store('mode', 'score'), r = document.querySelector(`#modes input[value="${m === 'ko' ? 'ko' : 'score'}"]`); r.checked = true; }
$('#join').onsubmit = (e) => { e.preventDefault(); start(false); }; $('#solo').onclick = () => start(true);

// ---------- кадр ----------
function interpolate(rt) {
  let a = null, b = null; for (let i = snaps.length - 1; i >= 0; i--) if (snaps[i].tick <= rt) { a = snaps[i]; b = snaps[i + 1] || a; break; } if (!a) { a = b = snaps[0]; if (!a) return; }
  const span = Math.max(1, b.tick - a.tick), k = Math.min(1, Math.max(0, (rt - a.tick) / span)), sec = span * DT;
  for (let i = 0; i < a.n; i++) {
    const s = states[i], j = i * 9, A = a.e, C = b.e, same = A[j + 8] === C[j + 8], q = same ? k : 1; if (s.gen !== C[j + 8]) { if (s.gen >= 0) flock.rigs[i].reset(); s.gen = C[j + 8]; }
    s.x = A[j] + (C[j] - A[j]) * q; s.y = A[j + 1] + (C[j + 1] - A[j + 1]) * q; s.z = A[j + 2] + (C[j + 2] - A[j + 2]) * q; s.yaw = A[j + 3] + wrap(C[j + 3] - A[j + 3]) * q; s.pitch = A[j + 4] + (C[j + 4] - A[j + 4]) * q; s.gun = A[j + 7] + (C[j + 7] - A[j + 7]) * q; const d = k > 0.5 ? C : A; s.flags = d[j + 5]; s.act = d[j + 6]; if (b !== a && same) { s.sp = Math.hypot(C[j] - A[j], C[j + 2] - A[j + 2]) / sec; s.vy = (C[j + 1] - A[j + 1]) / sec; } s.hide = false;
  }
}
const vP = new THREE.Vector3(), vQ = new THREE.Quaternion(), vD = new THREE.Vector3(), LOOK = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0); let aimK = 0, camY = null, camDist = 1.05;
function playCamera(dt, s) {
  const armed = body?.gun > 0.02; aimK += ((armed ? 1 : 0) - aimK) * (1 - Math.exp(-dt * 11)); camY = camY === null || Math.abs(camY - s.y) > 1.2 ? s.y : camY + (s.y - camY) * (1 - Math.exp(-dt * 16));
  const o = aimLine({ x: s.x, y: camY, z: s.z }, input.yaw, input.pitch), k = aimK, px = s.x + (o.ox - s.x) * k, pz = s.z + (o.oz - s.z) * k, py = o.oy - 0.05 * (1 - k);
  const want = (coarse ? 1.2 : 1.05) + (0.5 - 1.05) * k, free = rayWorld(px, py, pz, -o.dx, -o.dy, -o.dz, want + 0.08) - 0.08; camDist += (Math.max(0.12, Math.min(want, free)) - camDist) * (1 - Math.exp(-dt * (free < camDist ? 30 : 7)));
  vP.set(px - o.dx * camDist, py - o.dy * camDist, pz - o.dz * camDist); vP.y = Math.max(vP.y, groundAt(vP.x, vP.z, vP.y + 0.05) + 0.05); vD.set(px + o.dx * 5, py + o.dy * 5, pz + o.dz * 5); LOOK.lookAt(vP, vD, UP); vQ.setFromRotationMatrix(LOOK);
  const fov = (camera.aspect < 1 ? 68 : 52) - 16 * k; input.zoom = 1 - (input.touch ? 0.3 : 0.45) * k; if (Math.abs(camera.fov - fov) > 0.05) { camera.fov = fov; camera.updateProjectionMatrix(); }
  if (blend && (blend.t += dt / 0.9) < 1) { const e = blend.t * blend.t * (3 - 2 * blend.t); camera.position.lerpVectors(blend.p, vP, e); camera.quaternion.slerpQuaternions(blend.q, vQ, e); } else { blend = null; camera.position.copy(vP); camera.quaternion.copy(vQ); }
  if (shake > 0.01) { camera.rotateX(shake * 0.016 * Math.sin(tAll * 71)); camera.rotateZ(shake * 0.010 * Math.sin(tAll * 57)); shake *= Math.exp(-dt * 9); }
}
function menuCamera() { const t = tAll * 0.022 - 0.5, r = 5.4; vP.set(Math.sin(t) * r - 0.6, 0.62 + 0.12 * Math.sin(tAll * 0.11), Math.cos(t) * r * 0.78 + 0.6); vP.y = Math.max(vP.y, groundAt(vP.x, vP.z, 3, 0.25) + 0.3); camera.position.copy(vP); camera.fov = 42; camera.updateProjectionMatrix(); camera.lookAt(Math.sin(t + 2.1) * 2.4, 0.55, Math.cos(t + 2.1) * 2.2); }

let wasReload = 0, perf = { n: 0, t: 0, dpr: renderer.getPixelRatio() };
const debug = qs.has('debug') ? (window.__g = { states, stage, fx, flock, input, onMsg, get body() { return body; }, get me() { return me; }, get snaps() { return snaps; }, get dead() { return dead; }, cam: null, start, note, THREE, perf }) : null;
function simulate(dt) {
  acc = Math.min(acc + dt, 0.25);
  while (acc >= DT) {
    acc -= DT; const raw = menu.hidden ? input.sample() : { b: 0, mv: 0, my: input.yaw, yaw: wrap(input.yaw), pitch: input.pitch }; const i = quantize(raw), n = ++seq; link.send(encodeInput(n, clock === null ? 0 : now * TICK + clock - 4, raw));
    if (body && !body.dead) { prev = { ...body }; if (step(body, i) && menu.hidden) { /* выстрел покажет сервер */ } pending.push({ seq: n, i }); if (pending.length > 90) pending.shift(); }
  }
}
function frame(ms) {
  requestAnimationFrame(frame); const t = ms / 1000, dt = Math.min(0.1, Math.max(0.0001, t - (frame.last ?? t))); frame.last = t; now = t; tAll += dt; if (clock !== null) clock += (clockTo - clock) * (1 - Math.exp(-dt * 6)); if (input.touch) { input.flow(dt); magnet(dt); }
  if (playing && link) { link.tick(dt); if (!link) return; if (out) { if (input.fire) { input.fire = 0; out.k++; camY = null; } acc = 0; } else simulate(dt); } else { demoAcc = Math.min(demoAcc + dt, 0.1); while (demoAcc >= DT) { demoAcc -= DT; demo.update(); if (demo.tick % 2 === 0) onSnap(encodeSnap(demo.tick, 0, 255, null, demo.birds)); } }
  if (clock !== null) interpolate(now * TICK + clock - 4);
  if (playing && body && !body.dead && prev) { const k = acc / DT, s = states[me]; err.multiplyScalar(Math.exp(-dt * 12)); errY *= Math.exp(-dt * 12); s.x = prev.x + (body.x - prev.x) * k + err.x; s.y = prev.y + (body.y - prev.y) * k + err.y; s.z = prev.z + (body.z - prev.z) * k + err.z; s.yaw = prev.yaw + wrap(body.yaw - prev.yaw) * k + errY; s.pitch = input.pitch; s.sp = Math.hypot(body.vx, body.vz); s.vy = body.vy; s.act = body.act; s.gun = body.gun; s.flags = (body.ground ? F.GROUND : 0) | (body.flap ? F.FLAP : 0) | (body.run ? F.RUN : 0); }
  if (debug?.cam) debug.cam(camera, tAll); else if (playing && (me >= 0 || dead || out?.see.length)) playCamera(dt, states[out ? out.see[out.k % out.see.length] : dead ? dead.i : me]); else menuCamera();
  flock.update(states, dt, camera, quality > 1 ? 4.2 : quality > 0 ? 2.8 : 1.35, quality > 0 ? 40 : 9); sounds(dt); fx.tick(dt, tAll); roof.tick(dt); snd.listener(camera.position, camera.getWorldDirection(vD));
  if (playing) drawHud(dt); composer.render(dt); adapt(dt);
}
function sounds(dt) {
  let near = 0; for (let i = 0; i < FLOCK; i++) { const s = states[i]; if (s.hide) continue; const d = Math.hypot(s.x - camera.position.x, s.y - camera.position.y, s.z - camera.position.z); if (s.act === 2 && s.coo !== 2 && d < 9) snd.coo(s.x, s.y, s.z, (i % 7) / 7 - 0.5); s.coo = s.act; const fl = s.flags & F.FLAP; if (fl) { if (!s.fl && d < 6) fx.flutter(s.x, s.y, s.z); const w = flock.rigs[i].wph | 0; if (w !== s.w && d < 8 && near < 5) { near++; snd.flap(s.x, s.y, s.z, d < 2 ? 1 : 0.8); } s.w = w; } s.fl = fl; if (s.act === 1 && d < 3) { const p = flock.rigs[i].pt | 0; if (p !== s.pk) snd.click(s.x, s.y, s.z, 2300 + (i % 9) * 120, 0.05); s.pk = p; } if (s.gun > 0.1 && !s.gs && d < 9) snd.click(s.x, s.y + 0.1, s.z, 3100, 0.35, 0.05); s.gs = s.gun > 0.1; }
  if (body && wasReload > 0.45 && body.reload <= 0.45 && body.reload > 0) snd.click(states[me].x, states[me].y, states[me].z, 2500, 0.3, 0.05); wasReload = body?.reload || 0;
}
function drawHud(dt) {
  const left = Math.max(0, endsAt - now), txt = `${(left / 60) | 0}:${String((left | 0) % 60).padStart(2, '0')}`; if ($('#time').textContent !== txt) $('#time').textContent = txt; if (noteT > 0 && (noteT -= dt) <= 0) $('#note').classList.remove('on'); if (tipT > 0 && (tipT -= dt) <= 0) $('#tip').textContent = '';
  const x = $('#cross'); x.classList.toggle('on', !!body && body.gun > 0.3); if (body) { x.classList.toggle('wait', body.reload > 0 || body.gun < 1); const r = (0.65 + Math.max(1 - body.gun, body.reload / RELOAD)).toFixed(3); if (r !== x.r) x.style.setProperty('--k', (x.r = r)); const w = $('#wing'); w.classList.toggle('on', !body.ground || body.wing < WING - 0.2); w.firstElementChild.style.transform = `scaleX(${Math.max(0, body.wing / WING)})`; }
  $('#board').hidden = !(input.k.has('Tab') || input.tb.has('board') || phase === 'break');
  if (input.touch) { input.paint(input.gun || body?.gun > 0.5, !!out); }
}
/** Прицел на сенсоре: берёт ближайшего к перекрестью голубя и ведёт его. Обзор при этом не замедляется, а палец в сторону сразу отпускает цель.
 *  Цепляется за любую птицу одинаково, поэтому человека не выдаёт. */
const lock = { i: -1, yaw: 0, pitch: 0 }, to = { yaw: 0, pitch: 0, d: 0, off: 0, r: 0 };
function toward(i, o) {
  const s = states[i], x = s.x - o.ox, y = s.y + 0.15 - o.oy, z = s.z - o.oz, d = Math.hypot(x, y, z); to.d = d; to.yaw = Math.atan2(x, z); to.pitch = Math.asin(y / d);
  to.off = Math.hypot(wrap(to.yaw - input.yaw) * Math.cos(to.pitch), to.pitch - input.pitch); to.r = Math.atan(0.13 / d) + 0.04; return to;
}
function magnet(dt) {
  if (!playing || !body || body.dead || body.gun < 0.3 || me < 0 || !menu.hidden) { lock.i = -1; return; }
  const o = aimLine(states[me], input.yaw, input.pitch), ok = (i) => i !== me && !states[i].hide && !(states[i].flags & F.DEAD); let best = -1, score = 1;
  for (let i = 0; i < FLOCK; i++) if (ok(i)) { toward(i, o); if (to.d < 0.5 || to.d > 15) continue; const q = (to.off / to.r) * (i === lock.i ? 0.6 : 1); if (q < score) { score = q; best = i; } }
  if (best < 0) { lock.i = -1; return; }
  toward(best, o); if (rayWorld(o.ox, o.oy, o.oz, Math.sin(to.yaw) * Math.cos(to.pitch), Math.sin(to.pitch), Math.cos(to.yaw) * Math.cos(to.pitch), to.d) < to.d - 0.2) { lock.i = -1; return; }
  const ey = wrap(to.yaw - input.yaw), ep = to.pitch - input.pitch, away = input.dYaw * ey + input.dPitch * ep < 0;
  if (lock.i === best) { const vy = wrap(to.yaw - lock.yaw), vp = to.pitch - lock.pitch; if (Math.abs(vy) + Math.abs(vp) < 0.2) { const k = away ? 0.5 : 0.9; input.yaw += vy * k; input.pitch += vp * k; } } // идём вместе с целью
  if (!away) { const k = 1 - Math.exp(-dt * 6 * Math.min(1, 1.6 - to.off / to.r)); input.yaw += ey * k; input.pitch += ep * k; } // и мягко доводим до центра
  lock.i = best; lock.yaw = to.yaw; lock.pitch = to.pitch;
}
function adapt(dt) { // если кадр не укладывается, снижаем разрешение, а не детали; смена размера сама стоит рывка, поэтому вверх — редко и не с пистолетом
  if (document.hidden || debug) return; perf.n++; perf.t += dt; if (perf.t < 1.5) return; const avg = perf.t / perf.n; perf.n = perf.t = 0; const max = renderer.userMax ?? (renderer.userMax = perf.dpr); let d = perf.dpr;
  if (avg > 1 / 50) { d = Math.max(0.7, d * (avg > 1 / 35 ? 0.75 : 0.88)); perf.good = 0; perf.fell = (perf.fell || 0) + 1; } else if (avg < 1 / 57) perf.good = (perf.good || 0) + 1; else perf.good = 0;
  if (perf.good > 12 && d < max && (perf.fell || 0) < 4 && !(body?.gun > 0)) { d = Math.min(max, d * 1.12); perf.good = 0; }
  if (Math.abs(d - perf.dpr) > 0.01) { perf.dpr = d; renderer.setPixelRatio(d); composer.setSize(innerWidth, innerHeight); }
}
/** Всё, что появится по ходу игры, рисуем один раз под экраном загрузки: иначе первый пистолет или выстрел стоит рывка. */
function warmUp() {
  camera.position.set(0, 1.2, 4); camera.lookAt(0, 0.8, 0); camera.updateMatrixWorld(); stage.bake?.(flock.group);
  const undo = fx.warm(new THREE.Vector3(0, 1, 2)); flock.warm(); composer.render(0.016); undo();
}
await upload(renderer, scene); warmUp(); canvas.addEventListener('webglcontextrestored', () => stage.bake?.(flock.group));
if (innerHeight < 860 || coarse) $('#help').open = false;
menu.hidden = false; showMenu(true); requestAnimationFrame((t) => { frame(t); setTimeout(() => { document.body.classList.remove('loading'); window.__ready = true; }, 60); });
