import * as THREE from 'three';
import { pbr, model, LITE } from '../assets.js';
import { Batch, bevelBox, lathe, mat4, instances, pbrMaterial, worldUV, rng } from './kit.js';
import { ROOF, BULKHEAD, TOWER, SKYLIGHT, CHIMNEY, FIREWALL, RTU, DUCTS, DUCT_W, DUCT_H, DUCT_L, MUSHROOMS, STACKS, PROPS, COLLIDERS, groundAt, inside } from '../../shared/world.js';

const R = rng(42);
const cylG = (r0, r1, h, s = 12, open = false) => new THREE.CylinderGeometry(r0, r1, h, s, 1, open);
/** Стержень между двумя точками */
const rod = (a, b, r, s = 8) => {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), g = cylG(r, r, d.length(), s);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())); const c = A.add(B).multiplyScalar(0.5); g.translate(c.x, c.y, c.z); return g;
};

/** Бесшовный фрактальный шум считаем один раз на процессоре: в шейдере это одна выборка вместо двадцати. */
function noiseTexture(n = 512, period = 16) {
  const r = rng(77), acc = new Float32Array(n * n); let amp = 0.5;
  for (let o = 0; o < 5; o++, amp *= 0.5) {
    const p = period << o, L = Float32Array.from({ length: p * p }, r);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const u = (x / n) * p, v = (y / n) * p, i = u | 0, j = v | 0, a = u - i, b = v - j, fx = a * a * (3 - 2 * a), fy = b * b * (3 - 2 * b), i1 = (i + 1) % p, j1 = (j + 1) % p;
      acc[y * n + x] += amp * ((L[j * p + i] * (1 - fx) + L[j * p + i1] * fx) * (1 - fy) + (L[j1 * p + i] * (1 - fx) + L[j1 * p + i1] * fx) * fy);
    }
  }
  const half = (a) => { const o = new Uint16Array(a.length); for (let i = 0; i < a.length; i++) o[i] = THREE.DataUtils.toHalfFloat(a[i]); return o; }, mips = [{ data: half(acc), width: n, height: n }];
  for (let a = acc, w = n; w > 1; w >>= 1) { const q = w >> 1, b = new Float32Array(q * q); for (let y = 0; y < q; y++) for (let x = 0; x < q; x++) { const i = y * 2 * w + x * 2; b[y * q + x] = (a[i] + a[i + 1] + a[i + w] + a[i + w + 1]) / 4; } mips.push({ data: half(b), width: q, height: q }); a = b; }
  const t = new THREE.DataTexture(mips[0].data, n, n, THREE.RedFormat, THREE.HalfFloatType); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.mipmaps = mips; t.generateMipmaps = false; t.needsUpdate = true; return t;
}
function roofMaterial(bit, grav) {
  const nz = { value: noiseTexture() };
  const m = pbrMaterial(bit, { envMapIntensity: 1 });
  m.onBeforeCompile = (s) => {
    s.uniforms.nz = nz; s.uniforms.gMap = { value: grav.map }; s.uniforms.gNor = { value: grav.normalMap }; s.uniforms.gArm = { value: grav.arm };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vW = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', /* glsl */`#include <common>
      varying vec3 vW; uniform sampler2D gMap, gNor, gArm, nz;
      float h2(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
      float fbm(vec2 p){ return texture2D(nz, p / 16.).r; }
      float gK, wet, seam, strip;`)
      .replace('#include <map_fragment>', /* glsl */`
        vec2 P = vW.xz; float n1 = fbm(P * .55 + 3.), n2 = fbm(P * 2.3 + 9.);
        // рулоны кровельного ковра шириной 1 м, стыки в разбежку, наплывы битума на швах
        float row = floor(P.y + .02 * sin(P.x * 1.7)); float fy = fract(P.y + .02 * sin(P.x * 1.7)); float jx = P.x + row * 3.71;
        float seamL = smoothstep(.035, .0, min(fy, 1. - fy) - .008 * n2), seamX = smoothstep(.03, .0, abs(fract(jx / 7.5) - .5) * 7.5 - .008);
        seam = max(seamL, seamX); strip = h2(vec2(row, floor(jx / 7.5 + .5)));
        float edge = min(${ROOF.hx.toFixed(1)} - abs(P.x), ${ROOF.hz.toFixed(1)} - abs(P.y)) - ${ROOF.parapetW};
        gK = smoothstep(.50, .62, n1 * .75 + n2 * .3) * (1. - seam * .8); gK = max(gK, .75 * smoothstep(.55, .1, edge + .3 * n2));
        float pud = fbm(P * .42 + 31.7) + .06 * n2; wet = smoothstep(.585, .66, pud) * (1. - smoothstep(.0, .5, gK * .5 - .2));
        vec4 tB = texture2D(map, vMapUv), tG = texture2D(gMap, P / 1.7);
        vec3 base = tB.rgb * vec3(2.5, 2.45, 2.4) * (.82 + .36 * strip) + .018; base = mix(base, tG.rgb * vec3(2.3, 2.15, 1.95), gK);
        base *= .72 + .56 * n2; base = mix(base, vec3(.022, .021, .021), seam * .75);
        base = mix(base, base * vec3(1.15, 1.02, .82) + vec3(.02,.014,.006), smoothstep(.5, .75, fbm(P * 1.1 + 70.)) * .8); // пыль и ржавые потёки
        float damp = smoothstep(.52, .60, pud); base *= 1. - .42 * damp;
        diffuseColor.rgb *= mix(base, base * .45, wet);`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = mix(texture2D(roughnessMap, vRoughnessMapUv).g * .75 + .2, texture2D(gArm, vW.xz / 1.7).g, gK); roughnessFactor = mix(roughnessFactor, .42, seam * .7); roughnessFactor = mix(roughnessFactor, .035, wet);`)
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = 0.0;')
      .replace('#include <normal_fragment_maps>', /* glsl */`
        vec3 mB = texture2D(normalMap, vNormalMapUv).xyz * 2. - 1., mG = texture2D(gNor, vW.xz / 1.7).xyz * 2. - 1.;
        vec3 mN = mix(mB * vec3(1.2, 1.2, 1.), mG * vec3(1.3, 1.3, 1.), gK); mN.xy *= 1. - wet; mN.xy += wet * .012 * (vec2(vn(vW.xz * 21.), vn(vW.zx * 23.)) - .5);
        mN.y += (1. - wet) * seam * .22;
        normal = normalize(tbn * mN);`);
  };
  return m;
}

export async function buildRoof(scene, quality) {
  const names = ['bitumen', 'tarred_gravel', 'factory_brick', 'brushed_concrete', 'corrugated_iron_02', 'rusty_metal_02', 'green_metal_rust', 'brown_planks_03'];
  const T = Object.fromEntries(await Promise.all(names.map(async (n) => [n, await pbr(n)])));
  const M = {
    brick: pbrMaterial(T.factory_brick, { color: 0xd9cfc6 }), conc: pbrMaterial(T.brushed_concrete, { color: 0xcfcac0 }), corr: pbrMaterial(T.corrugated_iron_02, { color: 0xc6c8c8 }),
    rust: pbrMaterial(T.rusty_metal_02, { color: 0x9a8f86 }), green: pbrMaterial(T.green_metal_rust), wood: pbrMaterial(T.brown_planks_03, { color: 0xc4b4a4 }),
    galv: pbrMaterial(T.green_metal_rust, { map: null, color: 0x9b9d9c, metalness: 0.75, metalnessMap: null, roughness: 0.62 }),
    paint: pbrMaterial(T.green_metal_rust, { map: null, color: 0xaaa799, metalness: 0, metalnessMap: null, roughness: 0.9 }),
    steel: pbrMaterial(T.rusty_metal_02, { map: null, color: 0x2f2c2b, metalness: 0.4, metalnessMap: null, roughness: 0.8 }),
    tar: new THREE.MeshStandardMaterial({ color: 0x1b1a1a, roughness: 0.55, normalMap: T.tarred_gravel.normalMap }),
    clay: pbrMaterial(T.brushed_concrete, { color: 0xa8593c }), rubber: new THREE.MeshStandardMaterial({ color: 0x121213, roughness: 0.6 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x0b1114, roughness: 0.07, metalness: 0.0, envMapIntensity: 1.6, emissive: 0x3a2410, emissiveIntensity: 0.25 }),
  };
  const B = new Batch(), root = new THREE.Group(); scene.add(root);
  const { hx, hz, parapetW: pw, parapetH: ph, copingH: ch, copingOver: co } = ROOF;

  // --- кровельный ковёр ---
  const floor = worldUV(new THREE.PlaneGeometry(hx * 2, hz * 2).rotateX(-Math.PI / 2), 2.4);
  const fm = new THREE.Mesh(floor, roofMaterial(T.bitumen, T.tarred_gravel)); fm.receiveShadow = true; root.add(fm);

  // --- парапет: кладка, отлив, плиты с зазорами ---
  const wall = (cx, cz, w, d, h, y = 0) => B.add(M.brick, new THREE.BoxGeometry(w, h, d), mat4(cx, y + h / 2, cz), 1.5);
  const slabs = (cx, cz, len, dep, y, h, alongX, n) => {
    const l = len / n; for (let i = 0; i < n; i++) {
      const o = -len / 2 + l * (i + 0.5), g = bevelBox(l - 0.012, h, dep, 0.012), k = 0.86 + R() * 0.2;
      B.add(M.conc, g, mat4(cx + (alongX ? o : 0), y + h / 2 + (R() - 0.5) * 0.004, cz + (alongX ? 0 : o), (R() - 0.5) * 0.008, alongX ? 0 : Math.PI / 2, (R() - 0.5) * 0.004), 1.6, [k, k * 0.99, k * 0.96]);
    }
  };
  for (const s of [-1, 1]) {
    wall(0, s * (hz - pw / 2), hx * 2, pw, ph); wall(s * (hx - pw / 2), 0, pw, hz * 2 - pw * 2, ph);
    slabs(0, s * (hz - pw / 2), hx * 2 + co * 2, pw + co * 2, ph, ch, true, 22); slabs(s * (hx - pw / 2), 0, hz * 2 - pw * 2 - co * 2, pw + co * 2, ph, ch, false, 14);
    // примыкание: битум заведён на стену, прижат планкой
    B.add(M.tar, bevelBox(hx * 2 - pw * 2, 0.2, 0.012, 0.004), mat4(0, 0.1, s * (hz - pw - 0.006)), 0.8); B.add(M.tar, bevelBox(0.012, 0.2, hz * 2 - pw * 2, 0.004), mat4(s * (hx - pw - 0.006), 0.1, 0), 0.8);
    B.add(M.galv, bevelBox(hx * 2 - pw * 2, 0.028, 0.008, 0.003), mat4(0, 0.205, s * (hz - pw - 0.012)), 1); B.add(M.galv, bevelBox(0.008, 0.028, hz * 2 - pw * 2, 0.003), mat4(s * (hx - pw - 0.012), 0.205, 0), 1);
    B.add(M.tar, rod([-hx + pw, 0.012, s * (hz - pw - 0.012)], [hx - pw, 0.012, s * (hz - pw - 0.012)], 0.035, 6), null, 0.5); B.add(M.tar, rod([s * (hx - pw - 0.012), 0.012, -hz + pw], [s * (hx - pw - 0.012), 0.012, hz - pw], 0.035, 6), null, 0.5);
  }
  // фасад своего дома, уходящий вниз
  B.add(M.brick, new THREE.BoxGeometry(hx * 2, 24, hz * 2), mat4(0, -12.02, 0), 1.5, [0.8, 0.8, 0.8]);

  // --- выход на крышу ---
  const b = BULKHEAD, bx = (b.x0 + b.x1) / 2, bz = (b.z0 + b.z1) / 2, bw = b.x1 - b.x0, bd = b.z1 - b.z0, dz = -4.95;
  wall(bx, bz, bw, bd, b.h - 0.12);
  B.add(M.conc, bevelBox(bw + 0.16, 0.12, bd + 0.16, 0.015), mat4(bx, b.h - 0.06, bz), 1.6); B.add(M.tar, new THREE.BoxGeometry(bw, 0.01, bd), mat4(bx, b.h + 0.004, bz), 0.9);
  B.add(M.tar, bevelBox(bw + 0.03, 0.16, bd + 0.03, 0.004), mat4(bx, 0.08, bz), 0.8);
  B.add(M.conc, bevelBox(0.8, 0.12, 1.1, 0.012), mat4(b.x1 + 0.42, 0.06, dz + 0.5), 1.4);
  const DX = b.x1 + 0.01, dc = dz + 0.5; // дверь
  B.add(M.green, bevelBox(0.05, 1.98, 0.86, 0.006), mat4(DX, 1.12, dc), 1.5); B.add(M.conc, bevelBox(0.16, 0.18, 1.3, 0.01), mat4(DX - 0.02, 2.24, dc), 1.4);
  for (const s of [-1, 1]) B.add(M.steel, bevelBox(0.075, 2.03, 0.05, 0.005), mat4(DX, 1.13, dc + s * 0.455), 1); B.add(M.steel, bevelBox(0.075, 0.05, 0.96, 0.005), mat4(DX, 2.14, dc), 1);
  for (const y of [0.4, 1.12, 1.84]) B.add(M.steel, cylG(0.011, 0.011, 0.12, 8), mat4(DX + 0.035, y, dc + 0.43), 1);
  B.add(M.galv, bevelBox(0.012, 0.2, 0.05, 0.004), mat4(DX + 0.03, 1.08, dc - 0.35), 1); B.add(M.galv, rod([DX + 0.03, 1.12, dc - 0.35], [DX + 0.075, 1.12, dc - 0.35], 0.008), null, 1); B.add(M.galv, rod([DX + 0.075, 1.12, dc - 0.36], [DX + 0.075, 1.12, dc - 0.24], 0.009), null, 1);
  for (let i = 0; i < 7; i++) B.add(M.steel, bevelBox(0.012, 0.012, 0.34, 0.002), mat4(DX + 0.029, 0.32 + i * 0.03, dc, 0, 0, -0.5), 1);
  // водосточная труба
  B.add(M.galv, rod([b.x1 + 0.06, 0.1, b.z1 - 0.12], [b.x1 + 0.06, 2.4, b.z1 - 0.12], 0.04, 12), null, 1); for (const y of [0.5, 1.3, 2.1]) B.add(M.steel, new THREE.TorusGeometry(0.043, 0.006, 6, 16), mat4(b.x1 + 0.06, y, b.z1 - 0.12, Math.PI / 2), 1);
  B.add(M.galv, new THREE.TorusGeometry(0.06, 0.04, 8, 10, Math.PI / 2), mat4(b.x1 + 0.12, 0.12, b.z1 - 0.12, 0, 0, Math.PI), 1);

  // --- антенны на выходе ---
  const ax = b.x0 + 0.7, az = b.z0 + 0.8, ay = b.h; B.add(M.galv, rod([ax, ay, az], [ax, ay + 2.6, az], 0.022, 10), null, 1); B.add(M.steel, bevelBox(0.24, 0.02, 0.24, 0.004), mat4(ax, ay + 0.01, az), 1);
  for (let k = 0; k < 3; k++) { const a = k * 2.094 + 0.4; B.add(M.steel, rod([ax, ay + 1.9, az], [ax + Math.cos(a) * 0.62, ay, az + Math.sin(a) * 0.62], 0.0028, 4), null, 1); }
  for (const [y, a, n, L] of [[2.5, 0.5, 11, 1.5], [1.9, 2.0, 7, 0.9]]) {
    const c = Math.cos(a), s = Math.sin(a); B.add(M.galv, rod([ax - c * L * 0.3, ay + y, az - s * L * 0.3], [ax + c * L * 0.7, ay + y, az + s * L * 0.7], 0.009, 6), null, 1);
    for (let i = 0; i < n; i++) { const t = -0.3 + i / (n - 1), l = 0.28 - 0.012 * i, px = ax + c * L * t, pz = az + s * L * t; B.add(M.galv, rod([px - s * l, ay + y, pz + c * l], [px + s * l, ay + y, pz - c * l], 0.0045, 5), null, 1); }
  }
  const dish = lathe(Array.from({ length: 9 }, (_, i) => [(i / 8) * 0.4, (i / 8) ** 2 * 0.09]), 28); // тарелка
  const DM = M.paint.clone(); DM.side = THREE.DoubleSide; DM.color.set(0xc9c7bf);
  const dq = mat4(b.x1 - 0.5, ay + 0.55, b.z1 - 0.45, 1.0, 0.9, 0); B.add(DM, dish, dq, null); B.add(M.steel, rod([0, 0, 0], [0, 0.42, 0.1], 0.008), dq, 1); B.add(M.paint, cylG(0.03, 0.035, 0.09, 12), dq.clone().multiply(mat4(0, 0.42, 0.1)), 1); B.add(M.galv, rod([b.x1 - 0.5, ay, b.z1 - 0.45], [b.x1 - 0.5, ay + 0.55, b.z1 - 0.45], 0.02), null, 1);

  // --- водонапорная башня ---
  const t = TOWER, TX = t.x, TZ = t.z, L = t.leg, D = t.deck;
  const beam = (a, c2, w = 0.1, h = 0.12) => { // двутавр
    const A = new THREE.Vector3(...a), C = new THREE.Vector3(...c2), d = C.clone().sub(A), len = d.length(), q = new THREE.Matrix4().compose(A.clone().add(C).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.normalize()), new THREE.Vector3(1, 1, 1));
    B.add(M.rust, bevelBox(w, 0.012, len, 0.002), q.clone().multiply(mat4(0, h / 2, 0)), 0.9); B.add(M.rust, bevelBox(w, 0.012, len, 0.002), q.clone().multiply(mat4(0, -h / 2, 0)), 0.9); B.add(M.rust, bevelBox(0.01, h, len, 0.002), q, 0.9);
  };
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    beam([TX + sx * L, 0.03, TZ + sz * L], [TX + sx * L, D - 0.22, TZ + sz * L], 0.12, 0.12);
    B.add(M.steel, bevelBox(0.26, 0.025, 0.26, 0.004), mat4(TX + sx * L, 0.012, TZ + sz * L), 1); B.add(M.conc, bevelBox(0.42, 0.05, 0.42, 0.01), mat4(TX + sx * L, 0.0, TZ + sz * L), 1);
    for (const [u, v] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) B.add(M.steel, cylG(0.011, 0.011, 0.03, 6), mat4(TX + sx * L + u * 0.09, 0.035, TZ + sz * L + v * 0.09), 1);
  }
  for (const s of [-1, 1]) {
    beam([TX - L, D - 0.28, TZ + s * L], [TX + L, D - 0.28, TZ + s * L]); beam([TX + s * L, D - 0.28, TZ - L], [TX + s * L, D - 0.28, TZ + L]);
    for (const [p, q] of [[[-L, 0.2], [L, D - 0.4]], [[L, 0.2], [-L, D - 0.4]]]) { B.add(M.steel, rod([TX + p[0], p[1], TZ + s * (L + 0.02)], [TX + q[0], q[1], TZ + s * (L + 0.02)], 0.011), null, 1); B.add(M.steel, rod([TX + s * (L + 0.02), p[1], TZ + p[0]], [TX + s * (L + 0.02), q[1], TZ + q[0]], 0.011), null, 1); }
  }
  for (let i = 0; i < 7; i++) B.add(M.wood, bevelBox(0.09, 0.13, 2.9, 0.006), mat4(TX - 1.26 + i * 0.42, D - 0.135, TZ), 1.2, [0.7, 0.68, 0.66]);
  for (let i = 0; i < 21; i++) { const k = 0.75 + R() * 0.35; const bg = worldUV(bevelBox(0.14, 0.045, 3.1 + (R() - 0.5) * 0.05, 0.005), 1.3, R(), R()); B.add(M.wood, bg, mat4(TX, D - 0.023, TZ - 1.475 + i * 0.1475, 0, Math.PI / 2, 0), null, [k, k, k]); }
  const staves = 40; for (let i = 0; i < staves; i++) { // клёпки бочки
    const a = (i / staves) * Math.PI * 2, w = (2 * Math.PI * t.r) / staves + 0.003, k = 0.72 + R() * 0.42;
    const g = bevelBox(w, t.tankH + (R() - 0.5) * 0.02, 0.05, 0.006), uv = worldUV(g, 1.3); const o = R(); for (let q = 0; q < uv.attributes.uv.count; q++) uv.attributes.uv.setX(q, uv.attributes.uv.getX(q) + o);
    B.add(M.wood, uv, mat4(TX + Math.sin(a) * (t.r - 0.02), D + 0.12 + t.tankH / 2, TZ + Math.cos(a) * (t.r - 0.02), 0, a, 0), null, [k, k * 0.97, k * 0.93]);
  }
  B.add(M.wood, cylG(t.r - 0.03, t.r - 0.03, 0.1, 40), mat4(TX, D + 0.1, TZ), 1);
  for (let i = 0; i < 10; i++) { const y = D + 0.2 + Math.pow(i / 9, 1.25) * (t.tankH - 0.2); B.add(M.steel, new THREE.TorusGeometry(t.r + 0.008, 0.0085, 6, 72), mat4(TX, y, TZ, Math.PI / 2), 1); const a = 0.6 + i * 0.35; B.add(M.steel, bevelBox(0.09, 0.035, 0.03, 0.005), mat4(TX + Math.sin(a) * (t.r + 0.02), y, TZ + Math.cos(a) * (t.r + 0.02), 0, a, 0), 1); }
  const cone = new THREE.ConeGeometry(t.r + 0.14, t.roofH, 16, 1, true).toNonIndexed(); cone.computeVertexNormals(); { const uv = cone.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 8, uv.getY(i) * 1); }
  const RM = M.rust.clone(); RM.side = THREE.DoubleSide; RM.color.set(0x77706a); B.add(RM, cone, mat4(TX, D + 0.12 + t.tankH + t.roofH / 2, TZ)); for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; B.add(M.steel, rod([TX, D + 0.125 + t.tankH + t.roofH, TZ], [TX + Math.sin(a) * (t.r + 0.14), D + 0.128 + t.tankH, TZ + Math.cos(a) * (t.r + 0.14)], 0.009, 5), null, 1); }
  B.add(M.galv, cylG(0.05, 0.09, 0.12, 12), mat4(TX, D + 0.14 + t.tankH + t.roofH, TZ), 1); B.add(M.galv, rod([TX, 0, TZ], [TX, D, TZ], 0.05, 14), null, 1); B.add(M.steel, cylG(0.09, 0.09, 0.03, 12), mat4(TX, 0.6, TZ), 1); B.add(M.steel, cylG(0.09, 0.09, 0.03, 12), mat4(TX, 0.64, TZ), 1);
  const lx = TX - t.r - 0.22; for (const s of [-0.18, 0.18]) B.add(M.steel, rod([lx, D, TZ + s], [lx, D + t.tankH + 0.3, TZ + s], 0.012), null, 1); for (let i = 0; i < 9; i++) B.add(M.steel, rod([lx, D + 0.2 + i * 0.26, TZ - 0.18], [lx, D + 0.2 + i * 0.26, TZ + 0.18], 0.009), null, 1);

  // --- световой фонарь ---
  const s0 = SKYLIGHT, sl = Math.atan2(s0.rise, s0.d / 2 - 0.05), hyp = Math.hypot(s0.rise, s0.d / 2 - 0.05);
  B.add(M.paint, bevelBox(s0.w, s0.curb, s0.d, 0.01), mat4(s0.x, s0.curb / 2, s0.z), 1.2, [0.62, 0.6, 0.56]); B.add(M.tar, bevelBox(s0.w + 0.02, 0.17, s0.d + 0.02, 0.004), mat4(s0.x, 0.085, s0.z), 0.8);
  for (const s of [-1, 1]) {
    const q = mat4(s0.x, s0.curb + s0.rise / 2, s0.z + s * (s0.d / 4 - 0.025), s * sl, 0, 0); B.add(M.glass, new THREE.BoxGeometry(s0.w - 0.1, 0.006, hyp), q, 1);
    for (let i = 0; i <= 6; i++) B.add(M.steel, bevelBox(0.035, 0.03, hyp + 0.02, 0.004), q.clone().multiply(mat4(-(s0.w - 0.12) / 2 + (i * (s0.w - 0.12)) / 6, 0.004, 0)), 1);
    B.add(M.steel, bevelBox(s0.w - 0.08, 0.035, 0.04, 0.004), q.clone().multiply(mat4(0, 0.004, s * hyp * 0.5)), 1);
    const tri = new THREE.BufferGeometry(); const X = s0.x + s * (s0.w / 2 - 0.055), y0 = s0.curb, z = s0.d / 2 - 0.05; tri.setAttribute('position', new THREE.Float32BufferAttribute(s > 0 ? [X, y0, s0.z + z, X, y0, s0.z - z, X, y0 + s0.rise, s0.z] : [X, y0, s0.z - z, X, y0, s0.z + z, X, y0 + s0.rise, s0.z], 3)); tri.computeVertexNormals(); B.add(M.glass, tri, null, 1);
  }
  B.add(M.galv, rod([s0.x - s0.w / 2 + 0.03, s0.curb + s0.rise + 0.012, s0.z], [s0.x + s0.w / 2 - 0.03, s0.curb + s0.rise + 0.012, s0.z], 0.032, 10), null, 1);

  // --- дымоход и брандмауэр ---
  const c = CHIMNEY; wall(c.x, c.z, c.w, c.d, c.h - 0.1); B.add(M.conc, bevelBox(c.w + 0.12, 0.1, c.d + 0.12, 0.014), mat4(c.x, c.h - 0.05, c.z), 1.2); B.add(M.brick, new THREE.BoxGeometry(c.w + 0.05, 0.075, c.d + 0.05), mat4(c.x, c.h - 0.19, c.z), 1.5);
  const pot = lathe([[0, 0], [0.13, 0], [0.125, 0.04], [0.1, 0.08], [0.092, 0.32], [0.112, 0.35], [0.115, 0.41], [0.085, 0.42], [0.08, 0.1]], 20); for (const k of [-1, 0, 1]) { B.add(M.clay, pot, mat4(c.x, c.h - 0.005, c.z + k * 0.4, 0, R() * 6), 1, [0.8 + R() * 0.3, 0.85, 0.85]); B.add(M.conc, lathe([[0.2, 0], [0.13, 0.05], [0, 0.05]], 14), mat4(c.x, c.h - 0.002, c.z + k * 0.4), 1); }
  B.add(M.tar, bevelBox(c.w + 0.03, 0.18, c.d + 0.03, 0.004), mat4(c.x, 0.09, c.z), 0.8);
  const f = FIREWALL, fl = f.z1 - f.z0; wall(f.x, (f.z0 + f.z1) / 2, f.w, fl, f.h - 0.07); slabs(f.x, (f.z0 + f.z1) / 2, fl + 0.06, f.w + 0.08, f.h - 0.07, 0.07, false, 4); B.add(M.tar, bevelBox(f.w + 0.03, 0.15, fl + 0.03, 0.004), mat4(f.x, 0.075, (f.z0 + f.z1) / 2), 0.8);

  // --- вентустановка ---
  const r = RTU, ry = r.lift; B.add(M.paint, bevelBox(r.w, r.h - 0.04, r.d, 0.012), mat4(r.x, ry + r.h / 2 - 0.02, r.z), 1.4); B.add(M.paint, bevelBox(r.w + 0.05, 0.04, r.d + 0.05, 0.008), mat4(r.x, ry + r.h - 0.02, r.z), 1.4, [0.9, 0.9, 0.9]);
  for (const s of [-1, 1]) B.add(M.steel, bevelBox(r.w, r.lift, 0.12, 0.006), mat4(r.x, r.lift / 2, r.z + s * (r.d / 2 - 0.12)), 1);
  for (const s of [-1, 1]) B.add(M.steel, new THREE.BoxGeometry(0.75, 0.72, 0.012), mat4(r.x + 0.5, ry + 0.56, r.z + s * (r.d / 2 + 0.001)), 1, [0.25, 0.25, 0.25]);
  const slat = [], screws = []; for (const s of [-1, 1]) for (let i = 0; i < 15; i++) slat.push(mat4(r.x + 0.5, ry + 0.24 + i * 0.046, r.z + s * (r.d / 2 + 0.016), s * 0.62, 0, 0));
  instances(root, worldUV(bevelBox(0.73, 0.006, 0.055, 0.002), 1), M.paint, slat);
  for (const s of [-1, 1]) { B.add(M.paint, bevelBox(0.86, r.h - 0.2, 0.014, 0.005), mat4(r.x - 0.48, ry + r.h / 2 - 0.02, r.z + s * (r.d / 2 + 0.006)), 1.4, [0.93, 0.93, 0.92]); B.add(M.steel, bevelBox(0.03, 0.12, 0.03, 0.006), mat4(r.x - 0.12, ry + 0.55, r.z + s * (r.d / 2 + 0.025)), 1); for (const u of [-0.88, -0.48, -0.08]) for (const v of [0.13, 1.0]) screws.push(mat4(r.x + u + (u === -0.48 ? 0 : -Math.sign(u + 0.48) * 0.02), ry + v, r.z + s * (r.d / 2 + 0.014), Math.PI / 2, 0, 0)); }
  instances(root, cylG(0.008, 0.008, 0.006, 6), M.galv, screws, { cast: false });
  const fy = ry + r.h, fx = r.x + 0.48; B.add(M.paint, lathe([[0.44, 0], [0.42, 0.09], [0.4, 0.1], [0.39, 0.09], [0.39, 0]], 32), mat4(fx, fy, r.z)); B.add(M.steel, cylG(0.39, 0.39, 0.004, 24), mat4(fx, fy + 0.004, r.z), 1, [0.2, 0.2, 0.2]);
  for (let i = 1; i <= 7; i++) B.add(M.steel, new THREE.TorusGeometry(i * 0.057, 0.0028, 4, 40), mat4(fx, fy + 0.1, r.z, Math.PI / 2), 1); for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 6; B.add(M.steel, rod([fx - Math.cos(a) * 0.41, fy + 0.1, r.z - Math.sin(a) * 0.41], [fx + Math.cos(a) * 0.41, fy + 0.1, r.z + Math.sin(a) * 0.41], 0.0035, 5), null, 1); }
  const FB = new Batch(), fan = new THREE.Group(); for (let i = 0; i < 5; i++) { const g = bevelBox(0.13, 0.006, 0.26, 0.002); FB.add(M.steel, g, new THREE.Matrix4().makeRotationY(i * 1.2566).multiply(mat4(0, 0, 0.21, 0, 0, 0.45)), 1); } FB.add(M.steel, cylG(0.07, 0.07, 0.05, 14), null, 1); FB.build(fan); fan.position.set(fx, fy + 0.055, r.z); fan.children.forEach((m) => { m.castShadow = false; }); root.add(fan);

  // --- грибки, фановые трубы: инстансы ---
  const mush = lathe([[0.125, 0], [0.12, 0.02], [0.115, 0.36], [0.11, 0.36], [0.11, 0.33], [0, 0.33]], 20), cap = lathe([[0, 0.51], [0.1, 0.495], [0.17, 0.45], [0.205, 0.385], [0.207, 0.355], [0.2, 0.355], [0.19, 0.39], [0, 0.42]], 24), skirt = lathe([[0.24, 0], [0.235, 0.012], [0.15, 0.03], [0.128, 0.09], [0.12, 0.09]], 20);
  const mm = MUSHROOMS.map(([x, z, k]) => mat4(x, 0, z, (R() - 0.5) * 0.05, R() * 6, (R() - 0.5) * 0.05, k)); const GD = M.galv.clone(); GD.side = THREE.DoubleSide; for (const g of [mush, cap]) instances(root, worldUV(g, 1), GD, mm); instances(root, worldUV(skirt, 1), M.tar, mm);
  const sm = STACKS.map(([x, z, h]) => mat4(x, 0, z, 0, R() * 6, 0, 1, h, 1)); instances(root, worldUV(lathe([[0.055, 0], [0.055, 1], [0.047, 1], [0.047, 0.7], [0, 0.7]], 16), 1), GD, sm); instances(root, worldUV(lathe([[0.17, 0], [0.16, 0.012], [0.075, 0.03], [0.062, 0.16], [0.055, 0.165]], 18), 1), M.tar, STACKS.map(([x, z]) => mat4(x, 0, z, 0, R() * 6)));

  // --- провода ---
  const cable = (pts, rr, mat = M.rubber) => { const cv = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))); B.add(mat, new THREE.TubeGeometry(cv, pts.length * 9, rr, 6), null, 1); };
  cable([[b.x1 - 0.5, ay + 0.03, b.z1 - 0.45], [b.x1 - 0.1, ay + 0.02, b.z1 - 0.2], [b.x1 + 0.03, ay - 0.2, b.z1 - 0.2], [b.x1 + 0.02, 1.2, b.z1 - 0.23], [b.x1 + 0.03, 0.1, b.z1 - 0.2], [-5.6, 0.008, -3.2], [-4.4, 0.008, -2.95], [-3.5, 0.008, -3.7], [-1.5, 0.008, -4.1], [-0.4, 0.02, -4.55], [-0.12, 0.25, -4.6]], 0.007);
  cable([[-8.7, 0.1, -3.2], [-8.3, 0.008, -2.6], [-7.2, 0.008, -2.4], [-6.4, 0.008, -1.2], [-6.9, 0.008, 1.0], [-6.2, 0.008, 2.0], [-3.7, 0.01, 1.9]], 0.009);
  cable([[5.6, 0.12, 6.35], [5.3, 0.008, 5.9], [4.2, 0.008, 5.6], [4.3, 0.008, 3.8], [4.7, 0.008, 1.0], [6.2, 0.008, -1.4], [6.9, 0.02, -3.9]], 0.011);
  const sag = (A, C, d, rr) => cable(Array.from({ length: 9 }, (_, i) => { const u = i / 8; return [A[0] + (C[0] - A[0]) * u, A[1] + (C[1] - A[1]) * u - d * 4 * u * (1 - u), A[2] + (C[2] - A[2]) * u]; }), rr);
  sag([ax, ay + 1.6, az], [TX - t.r, D + 1.7, TZ], 0.7, 0.006); sag([TX + 0.9, D + 1.9, TZ + 0.9], [34, 5, 22], 1.6, 0.008); sag([ax, ay + 1.5, az], [-36, 6, 14], 1.8, 0.008);

  // --- сканы Poly Haven, по одному InstancedMesh на деталь ---
  const need = [...new Set([...PROPS.map((p) => p.m), 'modular_airduct_rectangular_01', 'industrial_wall_lamp', 'security_camera_01', 'modular_industrial_pipes_01'])];
  const GLB = Object.fromEntries(await Promise.all(need.map(async (n) => [n, await model(n)])));
  const place = (name, node, mats, bottom = true, wallZ = false) => {
    const src = GLB[name].scene; src.updateMatrixWorld(true); const pick = new THREE.Group(); const box3 = new THREE.Box3(), meshes = [];
    src.traverse((o) => { if (!o.isMesh) return; let n = o, ok = !node; while (n && !ok) { if (n.name === node || (node instanceof RegExp && node.test(n.name))) ok = true; n = n.parent; } if (ok) { meshes.push(o); box3.expandByObject(o); } });
    if (!meshes.length) throw new Error(`нет узла ${node} в ${name}`);
    const cen = box3.getCenter(new THREE.Vector3()), sh = new THREE.Matrix4().makeTranslation(-cen.x, bottom ? -box3.min.y : -cen.y, wallZ ? -box3.min.z : -cen.z);
    for (const o of meshes) { o.material.envMapIntensity = 1; if (o.material.transmission) Object.assign(o.material, { transmission: 0, transparent: true, opacity: 0.35, depthWrite: false }); /* преломление заставляет рисовать всю сцену дважды */ const im = instances(root, o.geometry, o.material, mats.map((q) => q.clone().multiply(sh).multiply(o.matrixWorld))); }
    return box3;
  };
  const groups = new Map(); for (const p of PROPS) { const k = p.m + '|' + (p.n || ''); (groups.get(k) || groups.set(k, []).get(k)).push(p); }
  for (const [k, l] of groups) { const [m, n] = k.split('|'); const node = m === 'metal_trash_can' ? /^metal_trash_can_rust/ : n || null; place(m, node, l.map((p) => (p.flat ? mat4(p.x, (p.y || 0) + 0.08, p.z, Math.PI / 2, p.ry, 0) : mat4(p.x, p.y || 0, p.z, 0, p.ry, 0))), !l[0].flat); }
  const dm = []; for (const q of DUCTS) { for (let i = 0; i < q.sections; i++) dm.push(mat4(q.x + DUCT_L * (i + 0.5), q.y, q.z, 0, Math.PI / 2, 0)); for (let i = 0; i <= q.sections; i++) { const x = q.x + Math.min(q.sections * DUCT_L - 0.12, Math.max(0.12, i * DUCT_L)); for (const s of [-1, 1]) B.add(M.steel, bevelBox(0.04, q.y + 0.02, 0.04, 0.004), mat4(x, q.y / 2, q.z + s * 0.27), 1); B.add(M.steel, bevelBox(0.04, 0.03, 0.62, 0.004), mat4(x, q.y - 0.012, q.z), 1); B.add(M.conc, bevelBox(0.2, 0.035, 0.75, 0.008), mat4(x, 0.017, q.z), 1); } }
  place('modular_airduct_rectangular_01', 'modular_airduct_rectangular_01_double_01', dm); place('modular_airduct_rectangular_01', 'modular_airduct_rectangular_01_vent_01', [mat4(DUCTS[0].x - 0.02, DUCTS[0].y + 0.015, DUCTS[0].z, 0, -Math.PI / 2, 0), mat4(DUCTS[1].x + 2.42, DUCTS[1].y + 0.015, DUCTS[1].z, 0, Math.PI / 2, 0)]);
  place('industrial_wall_lamp', null, [mat4(b.x1, 2.12 - 0.1, dc + 0.75, 0, Math.PI / 2, 0, 0.62)], false, true); place('security_camera_01', null, [mat4(b.x1 + 0.02, 2.05, b.z0 + 0.35, 0, Math.PI / 2, 0)], false, true);
  place('modular_industrial_pipes_01', 'modular_industrial_pipes_01_pipe02', [mat4(-7.3, 0.03, b.z1 + 0.13), mat4(-7.6, 0.03, b.z1 + 0.13)]);
  const lamp = new THREE.PointLight(0xffb066, 1.6, 5, 2); lamp.position.set(b.x1 + 0.28, 2.0, dc + 0.75); if (!LITE.on) root.add(lamp);

  // --- мелочь: галька, помёт, перья, листья ---
  const freeSpot = () => { for (;;) { const x = (R() * 2 - 1) * (hx - pw), z = (R() * 2 - 1) * (hz - pw); if (!COLLIDERS.some((q) => q.y0 < 0.05 && inside(q, x, z, 0.015))) return [x, z]; } };
  const col = (h, s, l) => new THREE.Color().setHSL(h, s, l), many = (n) => Math.round(n * (quality > 0 ? 1 : 0.4));
  const pebble = new THREE.IcosahedronGeometry(1, 0), pm = [], pc = []; for (let i = 0; i < many(2600); i++) { let [x, z] = freeSpot(); if (R() < 0.6) { const e = R() < 0.6; if (e) z = Math.sign(z) * (hz - pw - 0.04 - R() * R() * 0.7); else x = Math.sign(x) * (hx - pw - 0.04 - R() * R() * 0.7); if (COLLIDERS.some((q) => q.y0 < 0.05 && inside(q, x, z, 0.01))) continue; } const s = 0.003 + R() * R() * 0.0085; pm.push(mat4(x, s * 0.4, z, R() * 3, R() * 6, R() * 3, s, s * 0.7, s * (0.7 + R() * 0.5))); pc.push(col(0.08 + R() * 0.03, 0.08, 0.16 + R() * 0.28)); }
  instances(root, pebble, new THREE.MeshStandardMaterial({ roughness: 0.95 }), pm, { colors: pc, cast: !LITE.on });
  const splat = new THREE.CircleGeometry(1, 11).rotateX(-Math.PI / 2); { const p = splat.attributes.position; for (let i = 1; i < p.count - 1; i++) { const k = 0.6 + R() * 0.6; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } p.setXYZ(p.count - 1, p.getX(1), 0, p.getZ(1)); }
  const sp = [], sc = []; for (let i = 0; i < many(1100); i++) { let x, z, y = 0; if (R() < 0.62) { const q = COLLIDERS.filter((u) => u.perch > 0 && u.t === 0 && u.y1 < 3); const u = q[(R() * q.length) | 0]; const out = R() < 0.45 ? 0.35 : -0.02; x = u.x0 - out + R() * (u.x1 - u.x0 + 2 * out); z = u.z0 - out + R() * (u.z1 - u.z0 + 2 * out); y = groundAt(x, z, 3, -0.015); if (y > 0.05 && !COLLIDERS.some((v) => v.t === 0 && Math.abs(v.y1 - y) < 1e-3 && inside(v, x, z, -0.02))) continue; } else [x, z] = freeSpot(); if (Math.abs(x) > hx - 0.02 || Math.abs(z) > hz - 0.02) continue; const s = 0.004 + R() * R() * 0.017; sp.push(mat4(x, y + 0.0025 + R() * 0.002, z, 0, R() * 6, 0, s, 1, s * (0.6 + R() * 0.8))); sc.push(col(0.12, 0.10 + R() * 0.1, 0.5 + R() * 0.32)); }
  instances(root, splat, new THREE.MeshStandardMaterial({ roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), sp, { colors: sc, cast: false });
  const leaf = new THREE.CircleGeometry(1, 7).rotateX(-Math.PI / 2); { const p = leaf.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, 0.25 * p.getX(i) ** 2 + 0.1 * p.getZ(i)); leaf.computeVertexNormals(); }
  const lm = [], lc = []; for (let i = 0; i < many(240); i++) { let [x, z] = freeSpot(); if (R() < 0.7) { x = Math.sign(x) * (hx - pw - 0.05 - R() * 0.5); if (COLLIDERS.some((q) => q.y0 < 0.05 && inside(q, x, z, 0.02))) continue; } const s = 0.012 + R() * 0.016; lm.push(mat4(x, 0.004, z, (R() - 0.5) * 0.7, R() * 6, (R() - 0.5) * 0.7, s, s, s * 0.6)); lc.push(col(0.06 + R() * 0.06, 0.45, 0.13 + R() * 0.16)); }
  instances(root, leaf, new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.DoubleSide }), lm, { colors: lc, cast: !LITE.on });

  B.build(root);
  return { tick: (dt) => { fan.rotation.y += dt * 9; }, galv: M.galv };
}
