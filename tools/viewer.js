// Стенд для модели: /tools/viewer.html?pose=walk&cam=side
import * as THREE from 'three';
import { Flock, preparePistol } from '../client/pigeon/flock.js';
import { pigeonTextures, model, sky } from '../client/assets.js';
import { ACT, F } from '../shared/sim.js';
const q = new URLSearchParams(location.search), W = innerWidth, H = innerHeight;
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setSize(W, H); document.body.append(r.domElement);
r.toneMapping = THREE.AgXToneMapping; r.toneMappingExposure = 1.25; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x8d9299);
const env = await sky(); env.mapping = THREE.EquirectangularReflectionMapping; scene.environment = env; scene.environmentIntensity = 0.6;
const sun = new THREE.DirectionalLight(0xffdfb8, 3.2); sun.position.set(-1.5, 2, 2.5); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2, near: 0.1, far: 8 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.004; scene.add(sun);
const fl = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshStandardMaterial({ color: 0x77736d, roughness: 0.9 })); fl.rotation.x = -Math.PI / 2; fl.receiveShadow = true; scene.add(fl);
const flock = new Flock(16, await pigeonTextures(), preparePistol(await model('service_pistol'))); scene.add(flock.group);
const base = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, flags: F.GROUND, act: 0, gun: 0, sp: 0, vy: 0 };
const P = {
  idle: {}, walk: { sp: 0.52 }, run: { sp: 1.35, flags: F.GROUND | F.RUN }, peck: { act: ACT.PECK }, coo: { act: ACT.COO }, preen: { act: ACT.PREEN }, sit: { act: ACT.SIT }, gun: { gun: 1 },
  fly: { y: 0.25, sp: 3.6, flags: F.FLAP, vy: 0.2 }, glide: { y: 0.25, sp: 3.2, flags: 0, vy: -1.1 }, takeoff: { y: 0.25, sp: 0.6, flags: F.FLAP, vy: 1.8 }, dead: { flags: F.GROUND | F.DEAD },
};
const CAM = { side: [0.75, 0.24, 0.02], front: [0.12, 0.22, 0.8], q34: [0.5, 0.32, 0.55], back: [-0.35, 0.4, -0.65], top: [0.01, 1.1, 0], head: [0.26, 0.27, 0.27] };
const cam = new THREE.PerspectiveCamera(30, W / H, 0.01, 50);
const poses = (q.get('pose') || 'idle').split(','), cams = (q.get('cam') || 'side').split(','), t0 = +(q.get('t') || 1.3);
r.setScissorTest(true); const cols = +(q.get('cols') || Math.ceil(Math.sqrt(poses.length * cams.length)));
const rows = Math.ceil((poses.length * cams.length) / cols), w = W / cols, h = H / rows; let n = 0;
for (const p of poses) {
  const [name, tt] = p.split('@'), st = { ...base, ...P[name] };
  flock.rigs[0] = new flock.rigs[0].constructor(1); Math.random = ((s) => () => ((s = (s * 16807) % 2147483647) / 2147483647))(77);
  for (let t = 0; t < (tt ? +tt : t0); t += 1 / 60) flock.update([st], 1 / 60, cam.position, 99);
  for (const c of cams) {
    const v = CAM[c], x = (n % cols) * w, y = H - h - ((n / cols) | 0) * h, z = c === 'head' ? 1 : +(q.get('zoom') || 1);
    cam.position.set(v[0] * z, st.y + v[1] * (z * 0.6 + 0.4), v[2] * z); cam.aspect = w / h; cam.updateProjectionMatrix(); cam.lookAt(0, st.y + (c === 'head' ? 0.225 : 0.13), c === 'head' ? 0.09 : 0);
    r.setViewport(x, y, w, h); r.setScissor(x, y, w, h); r.render(scene, cam); n++;
  }
}
document.title = 'ready';
