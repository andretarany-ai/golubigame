// Вся стая — инстансы: два уровня детализации, тени и пистолеты. Кости читаются из float-текстуры.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildPigeon, BONE, NB } from './model.js';
import { Rig, FLOATS } from './rig.js';

const VERT_PARS = /* glsl */`
attribute float iRow;
uniform highp sampler2D tBones;
#ifdef RIGID
  #define B_IDX vec2(${BONE.GUN}.0, 0.0)
  #define B_WGT vec2(1.0, 0.0)
#else
  attribute vec2 bIdx; attribute vec2 bWgt;
  #define B_IDX bIdx
  #define B_WGT bWgt
#endif
mat4x3 readBone(float b) { int x = int(b) * 3, y = int(iRow);
  vec4 r0 = texelFetch(tBones, ivec2(x, y), 0), r1 = texelFetch(tBones, ivec2(x + 1, y), 0), r2 = texelFetch(tBones, ivec2(x + 2, y), 0);
  return transpose(mat3x4(r0, r1, r2)); }
mat4x3 gBone;
`;
const patchVertex = (sh, bones) => {
  sh.uniforms.tBones = bones;
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\n' + VERT_PARS)
    .replace('#include <uv_vertex>', '#include <uv_vertex>\n gBone = readBone(B_IDX.x) * B_WGT.x; if (B_WGT.y > 0.0) gBone += readBone(B_IDX.y) * B_WGT.y;')
    .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize(mat3(gBone) * normal);')
    .replace('#include <begin_vertex>', 'vec3 transformed = gBone * vec4(position, 1.0);');
};

function pigeonMaterial(tex, bones) {
  const m = new THREE.MeshStandardMaterial({ map: tex.color, normalMap: tex.normal, roughnessMap: tex.orm, roughness: 1, metalness: 0, normalScale: new THREE.Vector2(0.9, -0.9), envMapIntensity: 1 });
  m.onBeforeCompile = (sh) => {
    patchVertex(sh, bones);
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', /* glsl */`
#include <normal_fragment_maps>
      vec4 orm = texture2D(roughnessMap, vRoughnessMapUv);
      float nv = saturate(dot(normal, normalize(vViewPosition)));
      // структурная окраска шеи: зелёный анфас, пурпур под углом
      float along = vMapUv.x, sh = nv * 0.75 + (along - 0.665) * 5.0 + 0.05 * sin(vMapUv.y * 25.1327) + 1.6 * dot(normal.xy - nonPerturbedNormal.xy, vec2(0.6, 0.8));
      vec3 irid = mix(vec3(0.150, 0.045, 0.135), vec3(0.020, 0.115, 0.075), smoothstep(0.25, 0.95, sh));
      diffuseColor.rgb = mix(diffuseColor.rgb, irid, orm.r * 0.60);
      metalnessFactor = max(metalnessFactor, orm.r * 0.55);
      // мягкий пух на касательных углах
      diffuseColor.rgb *= 1.0 + 0.28 * pow(1.0 - nv, 3.0) * (1.0 - orm.r);`);
  };
  return m;
}
function depthMaterial(bones, rigid) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  if (rigid) m.defines = { RIGID: '' };
  m.onBeforeCompile = (sh) => patchVertex(sh, bones);
  m.customProgramCacheKey = () => 'pg-depth' + (rigid ? 1 : 0);
  return m;
}

const FR = new THREE.Frustum(), PV = new THREE.Matrix4(), BALL = new THREE.Sphere(new THREE.Vector3(), 0.45);

export class Flock {
  constructor(max, tex, pistol) {
    this.max = max; this.data = new Float32Array(FLOATS * max);
    this.tex = new THREE.DataTexture(this.data, NB * 3, max, THREE.RGBAFormat, THREE.FloatType);
    this.tex.needsUpdate = true; this.bones = { value: this.tex };
    this.group = new THREE.Group();
    this.rigs = Array.from({ length: max }, (_, i) => new Rig(i + 1));
    const mat = pigeonMaterial(tex, this.bones), dep = depthMaterial(this.bones, false);
    this.lods = [0, 1, 2].map((l) => { const y = this.layer(buildPigeon(l), mat, dep); y.m.castShadow = false; return y; });
    this.shadow(buildPigeon(3), dep);
    const gm = pistol.material; gm.defines = { ...gm.defines, RIGID: '' };
    gm.onBeforeCompile = (sh) => patchVertex(sh, this.bones); gm.customProgramCacheKey = () => 'pg-gun';
    this.guns = this.layer(pistol.geometry, gm, depthMaterial(this.bones, true));
  }
  layer(geo, mat, dep) {
    const g = new THREE.InstancedBufferGeometry(); g.index = geo.index; for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]);
    const row = new THREE.InstancedBufferAttribute(new Float32Array(this.max), 1); row.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iRow', row); g.instanceCount = 0;
    const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.customDepthMaterial = dep;
    this.group.add(m); return { m, g, row };
  }
  /** Тень рисует отдельный грубый меш: в основном проходе у него ноль инстансов. */
  shadow(geo, dep) {
    const g = new THREE.InstancedBufferGeometry(); g.index = geo.index; for (const k in geo.attributes) if (k !== 'iRow') g.setAttribute(k, geo.attributes[k]);
    const row = new THREE.InstancedBufferAttribute(new Float32Array(this.max), 1); row.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iRow', row); g.instanceCount = 0;
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial()); m.frustumCulled = false; m.castShadow = true; m.customDepthMaterial = dep; this.cast = { row, n: 0 };
    m.onBeforeShadow = () => { g.instanceCount = this.cast.n; }; m.onAfterShadow = () => { g.instanceCount = 0; }; this.group.add(m);
  }
  /** Показать всё, что обычно появляется позже: шейдеры и текстуры готовятся за экраном загрузки. */
  warm() { for (const l of [...this.lods, this.guns]) { l.g.instanceCount = 1; l.m.visible = true; } this.cast.n = 1; }
  /** states: массив состояний (null — не рисовать), camera: камера кадра; shadowDist: дальше неё тень голубя уже не различить */
  update(states, dt, camera, lodDist = 3.2, shadowDist = 40) {
    const cam = camera.position; camera.updateMatrixWorld(); FR.setFromProjectionMatrix(PV.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const n = [0, 0, 0], L = this.lods, C = this.cast; let guns = 0; C.n = 0; this.turn = (this.turn | 0) + 1;
    for (let i = 0; i < states.length && i < this.max; i++) {
      const s = states[i]; if (!s || s.hide) continue;
      const d = Math.hypot(s.x - cam.x, s.y - cam.y, s.z - cam.z), seen = FR.intersectsSphere(BALL.set(BALL.center.set(s.x, s.y + 0.15, s.z), 0.45)), R = this.rigs[i]; R.wait = (R.wait || 0) + dt;
      if (!seen && d >= shadowDist && (this.turn + i) % 4) continue; // дальних вне кадра считаем вчетверо реже
      R.update(s, R.wait, this.data, i * FLOATS); R.wait = 0; const l = d > lodDist * 2.6 ? 2 : d > lodDist ? 1 : 0; if (d < shadowDist) C.row.array[C.n++] = i;
      if (!seen) continue;
      L[l].row.array[n[l]++] = i; if (s.gun > 0.04) this.guns.row.array[guns++] = i;
    }
    C.row.needsUpdate = true;
    for (let l = 0; l < 3; l++) { L[l].g.instanceCount = n[l]; L[l].m.visible = n[l] > 0; L[l].row.needsUpdate = true; }
    this.guns.g.instanceCount = guns; this.guns.m.visible = guns > 0; this.guns.row.needsUpdate = true;
    this.tex.needsUpdate = true;
  }
}

/** Пистолет: собрать узлы скана в одну геометрию, ствол по +Z, рукоять в начале координат. */
export function preparePistol(gltf) {
  const list = []; let material = null; gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return; material = o.material;
    const g = new THREE.BufferGeometry();
    for (const k of ['position', 'normal', 'uv']) { // распаковать квантованные атрибуты
      const a = o.geometry.attributes[k], f = new Float32Array(a.count * a.itemSize);
      for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) f[i * a.itemSize + c] = a.getComponent(i, c);
      g.setAttribute(k, new THREE.BufferAttribute(f, a.itemSize));
    }
    g.setIndex(o.geometry.index.clone()); g.applyMatrix4(o.matrixWorld); list.push(g);
  });
  const geometry = mergeGeometries(list);
  geometry.rotateY(-Math.PI / 2); geometry.computeBoundingBox();
  const b = geometry.boundingBox; geometry.translate(-(b.min.x + b.max.x) / 2, -b.min.y - (b.max.y - b.min.y) * 0.42, -b.min.z - 0.045);
  geometry.scale(0.78, 0.78, 0.78);
  return { geometry, material };
}
