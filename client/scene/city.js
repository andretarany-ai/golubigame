// Город вокруг: ближние дома с настоящими оконными блоками (инстансы), дальние — силуэты с окнами в шейдере.
import * as THREE from 'three';
import { pbr, LITE } from '../assets.js';
import { Batch, bevelBox, mat4, instances, pbrMaterial, worldUV, rng, lathe } from './kit.js';

const STREET = -22;
export async function buildCity(scene, quality, sunAz) {
  const R = rng(1907), root = new THREE.Group(); scene.add(root);
  const [red, white, b4, conc, corr] = await Promise.all(['red_brick', 'whitewashed_brick', 'brick_4', 'concrete_wall_008', 'corrugated_iron_02'].map(pbr));
  const W = [pbrMaterial(red, { color: 0xb8a69c }), pbrMaterial(white, { color: 0xb5aa9d }), pbrMaterial(b4, { color: 0xa39a92 }), pbrMaterial(conc, { color: 0xb3ada2 })];
  const trim = pbrMaterial(conc, { color: 0xbdb6aa }), roofM = new THREE.MeshStandardMaterial({ color: 0x3b3937, roughness: 0.92 }), metal = pbrMaterial(corr, { color: 0x8d8d8a });
  const glass = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.06, metalness: 0, envMapIntensity: 2.0 });
  glass.onBeforeCompile = (s) => { // часть окон светится изнутри; занавески и глубина комнаты
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vQ;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vQ = position.xy;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vQ;')
      .replace('#include <color_fragment>', `float lit = vColor.r, cur = vColor.g; float blind = step(.5 - cur * 1.1, vQ.y / 1.56); vec3 inner = mix(vec3(.012,.014,.017), vec3(.30,.28,.25), blind * .8); diffuseColor.rgb = inner;`)
      .replace('#include <emissivemap_fragment>', `totalEmissiveRadiance += lit * mix(vec3(1.0,.50,.18), vec3(1.0,.70,.40), vColor.b) * (.35 + .5 * smoothstep(-.8,.6,vQ.y)) * mix(1., .55, blind) * .85;`);
  };
  // оконный блок: перемычка, подоконник, рама
  const parts = new Batch(), frameM = new THREE.MeshStandardMaterial({ color: 0x6d6860, roughness: 0.75 });
  const fr = []; const add = (w, h, d, x, y, z) => { const g = new THREE.BoxGeometry(w, h, d); g.applyMatrix4(mat4(x, y, z)); fr.push(g); };
  add(1.36, 0.1, 0.24, 0, -0.86, 0.07); add(1.42, 0.24, 0.12, 0, 0.92, 0.03); add(0.07, 1.62, 0.1, -0.55, 0, -0.02); add(0.07, 1.62, 0.1, 0.55, 0, -0.02); add(1.1, 0.07, 0.1, 0, 0.78, -0.02); add(1.1, 0.06, 0.09, 0, 0.0, -0.01); add(0.035, 1.56, 0.05, 0, 0, -0.03);
  const { mergeGeometries } = await import('three/addons/utils/BufferGeometryUtils.js'); const frame = worldUV(mergeGeometries(fr), 1.6), pane = new THREE.PlaneGeometry(1.06, 1.56); pane.translate(0, 0, -0.05);
  const fm = [], gm = [], gc = [], fc = [], bat = new Batch(), acs = [], tanks = [], boxes = [];
  const tint = () => { const k = 0.78 + R() * 0.4; return [k, k * (0.95 + R() * 0.08), k * (0.9 + R() * 0.12)]; };

  const building = (cx, cz, w, d, top, detail) => {
    const mat = W[(R() * W.length) | 0], h = top - STREET, c = tint(), sc = mat === W[3] ? 3 : 2;
    bat.add(mat, new THREE.BoxGeometry(w, h, d), mat4(cx, STREET + h / 2, cz), sc, c);
    const p = 0.9; for (const s of [-1, 1]) { bat.add(mat, new THREE.BoxGeometry(w, p, 0.35), mat4(cx, top + p / 2, cz + s * (d / 2 - 0.17)), sc, c); bat.add(mat, new THREE.BoxGeometry(0.35, p, d - 0.7), mat4(cx + s * (w / 2 - 0.17), top + p / 2, cz), sc, c); bat.add(trim, new THREE.BoxGeometry(w + 0.3, 0.16, 0.6), mat4(cx, top + p + 0.08, cz + s * (d / 2 - 0.17)), 2, c); bat.add(trim, new THREE.BoxGeometry(0.6, 0.16, d - 0.9), mat4(cx + s * (w / 2 - 0.17), top + p + 0.08, cz), 2, c); }
    bat.add(roofM, new THREE.BoxGeometry(w - 0.7, 0.05, d - 0.7), mat4(cx, top + 0.03, cz), 2);
    // карниз
    if (R() < 0.7) for (const s of [-1, 1]) { bat.add(trim, bevelBox(w + 0.7, 0.35, 0.35, 0.06), mat4(cx, top - 0.5, cz + s * (d / 2 + 0.16)), 2, c); bat.add(trim, bevelBox(0.35, 0.35, d + 0.7, 0.06), mat4(cx + s * (w / 2 + 0.16), top - 0.5, cz), 2, c); }
    const fh = 3.3 + R() * 0.3, step = 2.1 + R() * 0.7;
    for (const [nx, nz, len, off] of [[0, 1, w, d / 2], [0, -1, w, d / 2], [1, 0, d, w / 2], [-1, 0, d, w / 2]]) {
      const px = cx + nx * off, pz = cz + nz * off; if (px * nx + pz * nz > 0) continue; // тыльные фасады не видно
      const n = Math.floor((len - 1.2) / step), a = Math.atan2(nx, nz);
      for (let k = 0; k < n; k++) for (let y = top - 2.1; y > Math.max(STREET + 2, -17); y -= fh) {
        const o = (k - (n - 1) / 2) * step, x = px + nz * o, z = pz - nx * o, m = mat4(x + nx * 0.03, y, z + nz * 0.03, 0, a, 0, 1.05, 1.0, 1);
        if (!LITE.on || Math.hypot(cx, cz) < 34) { fm.push(m); fc.push(new THREE.Color(c[0], c[1], c[2])); } gm.push(m.clone().multiply(mat4(0, 0, 0.055))); const L = R() < 0.16 ? 0.5 + R() * 0.8 : 0; gc.push(new THREE.Color(L, R() < 0.6 ? R() * 0.8 : 0, R()));
        if (detail && R() < 0.12) acs.push(mat4(x + nx * 0.28, y - 0.58, z + nz * 0.28, 0, a, 0));
      }
    }
    if (R() < 0.8) boxes.push([cx + (R() - 0.5) * w * 0.5, top, cz + (R() - 0.5) * d * 0.5, 3 + R() * 2, 2.3 + R(), 3 + R() * 2, mat, c]);
    if (R() < 0.45) tanks.push(mat4(cx + (R() - 0.5) * w * 0.6, top, cz + (R() - 0.5) * d * 0.6, 0, R() * 6, 0, 1.2 + R() * 0.4));
    for (let i = 0; i < 3 + R() * 5; i++) bat.add(metal, new THREE.CylinderGeometry(0.12 + R() * 0.2, 0.12 + R() * 0.2, 0.8 + R() * 0.9, 10), mat4(cx + (R() - 0.5) * w * 0.8, top + 0.5, cz + (R() - 0.5) * d * 0.8), 1);
  };

  // кварталы вплотную вокруг, со стороны солнца ниже — свет должен скользить по нашей крыше
  const sx = Math.sin(sunAz), sz = Math.cos(sunAz), hgt = (x, z) => { const l = Math.hypot(x, z), s = (x * sx + z * sz) / l; return s > 0.55 ? -9 + R() * 5 : s > 0.1 ? -5 + R() * 7 : -3 + R() * 13; };
  const cells = []; const xs = [-94, -70, -47, -24, 0, 24, 47, 70, 94], zs = [-84, -62, -41, -20.5, 0, 20.5, 41, 62, 84];
  for (const x of xs) for (const z of zs) if (x || z) cells.push([x, z]);
  for (const [x, z] of cells) { const l = Math.hypot(x, z); if (l > 98) continue; building(x + (R() - 0.5) * 2, z + (R() - 0.5) * 2, 15 + R() * 4, 12.5 + R() * 3, hgt(x, z), l < 34); }
  for (const [x, y, z, w, h, d, m, c] of boxes) { bat.add(m, new THREE.BoxGeometry(w, h, d), mat4(x, y + h / 2, z), 2, c); bat.add(trim, new THREE.BoxGeometry(w + 0.3, 0.18, d + 0.3), mat4(x, y + h, z), 2, c); }
  bat.build(root, false);
  instances(root, frame, frameM, fm, { cast: false, colors: fc }); instances(root, pane, glass, gm, { cast: false, receive: false, colors: gc });
  if (acs.length) instances(root, worldUV(bevelBox(0.62, 0.42, 0.45, 0.02), 1), new THREE.MeshStandardMaterial({ color: 0x9a968c, roughness: 0.7 }), acs, { cast: false });
  // водонапорные башни на соседях
  const tk = []; const push = (g, m) => { g = g.index ? g.toNonIndexed() : g; g.applyMatrix4(m); g.deleteAttribute('uv'); tk.push(g); };
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) push(new THREE.CylinderGeometry(0.07, 0.07, 3, 6), mat4(a * 0.95, 1.5, b * 0.95));
  for (const s of [-1, 1]) for (const r of [-1, 1]) { push(new THREE.CylinderGeometry(0.02, 0.02, 3.4, 4), mat4(0, 1.5, s * 0.95, 0, 0, r * 0.57)); push(new THREE.CylinderGeometry(0.02, 0.02, 3.4, 4), mat4(s * 0.95, 1.5, 0, r * 0.57, 0, 0)); }
  push(new THREE.CylinderGeometry(1.35, 1.35, 2.5, 24), mat4(0, 4.3, 0)); push(new THREE.ConeGeometry(1.5, 0.95, 24), mat4(0, 6.0, 0)); push(new THREE.BoxGeometry(2.7, 0.18, 2.7), mat4(0, 3, 0)); for (let i = 0; i < 6; i++) push(new THREE.TorusGeometry(1.36, 0.02, 4, 24), mat4(0, 3.3 + i * 0.4, 0, Math.PI / 2));
  if (tanks.length) instances(root, mergeGeometries(tk), new THREE.MeshStandardMaterial({ color: 0x4d3f35, roughness: 0.9 }), tanks, { cast: false });

  // дальний план
  const far = new THREE.MeshStandardMaterial({ roughness: 0.85 }); far.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; varying vec3 vNw;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vW = (instanceMatrix * vec4(position, 1.)).xyz; vNw = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; varying vec3 vNw;').replace('#include <color_fragment>', `#include <color_fragment>
      vec2 q = vec2(abs(vNw.x) > .5 ? vW.z : vW.x, vW.y) / vec2(2.6, 3.5); vec2 f = fract(q), id = floor(q); float side = 1. - step(.5, abs(vNw.y));
      float fade = 1. - smoothstep(.12, .5, max(fwidth(q.x), fwidth(q.y)));
      float win = side * smoothstep(.24,.27,f.x) * smoothstep(.76,.73,f.x) * smoothstep(.2,.23,f.y) * smoothstep(.82,.79,f.y); win = mix(side * .29, win, fade);
      float rr = fract(sin(dot(id, vec2(12.9898, 78.233)) + vColor.r * 40.) * 43758.5453); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.03,.035,.042), win); float litF = win * step(.90, rr) * fade;`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += litF * vec3(1.,.55,.22) * .7;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, .12, win);');
  };
  const bm = [], bc = [], N = quality > 0 ? 620 : 320; const unit = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  for (let i = 0; i < N; i++) { const a = R() * 6.283, r = 112 + Math.pow(R(), 0.8) * 430, x = Math.round((Math.cos(a) * r) / 23) * 23, z = Math.round((Math.sin(a) * r) / 23) * 23; const s = (x * sx + z * sz) / Math.hypot(x, z), tall = R() < 0.09 && r > 190; const h = 16 + R() * 14 + (r / 540) * 12 * (s > 0.4 ? 0.2 : 1) + (tall ? 18 + R() * 46 : 0); bm.push(mat4(x, STREET, z, 0, 0, 0, 14 + R() * 6, h, 14 + R() * 6)); bc.push(new THREE.Color().setHSL(0.04 + R() * 0.07, 0.10 + R() * 0.22, 0.20 + R() * 0.22)); }
  instances(root, unit, far, bm, { cast: false, receive: false, colors: bc });
  const g = new THREE.Mesh(new THREE.CircleGeometry(900, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x24262a, roughness: 0.7 })); g.position.y = STREET; root.add(g);
  root.traverse((o) => { if (o.isMesh) { o.updateMatrix(); o.matrixAutoUpdate = false; } });
  return { windows: gm.length };
}
