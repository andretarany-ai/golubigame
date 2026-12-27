import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

export const LITE = { on: false };
let A = import.meta.env.BASE_URL + 'assets/';
/** Телефон: набор с текстурами вдвое меньше. */
export function useLite() { LITE.on = true; A = import.meta.env.BASE_URL + 'assets-m/'; ANISO = 2; }
export const manager = new THREE.LoadingManager();
const TL = new THREE.TextureLoader(manager), GL = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder), HL = new HDRLoader(manager);
export let ANISO = 8;

export async function texture(url, srgb, { repeat = true, flipY = true } = {}) {
  const t = await TL.loadAsync(A + url);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = ANISO; t.flipY = flipY; return t;
}
const pbrCache = new Map();
/** Набор карт Poly Haven: цвет, нормали, ARM (AO/шероховатость/металл). */
export function pbr(name) {
  if (!pbrCache.has(name)) pbrCache.set(name, Promise.all([texture(`tex/${name}_diff.webp`, true), texture(`tex/${name}_nor.webp`), texture(`tex/${name}_arm.webp`)]).then(([map, normalMap, arm]) => ({ map, normalMap, arm })));
  return pbrCache.get(name);
}
export const model = (n) => GL.loadAsync(A + `models/${n}.glb`);
export const sky = () => HL.loadAsync(A + 'sky.hdr');
export async function pigeonTextures() {
  const o = { repeat: false, flipY: false };
  const [color, normal, orm] = await Promise.all([texture('pigeon/color.webp', true, o), texture('pigeon/normal.webp', false, o), texture('pigeon/orm.webp', false, o)]);
  return { color, normal, orm };
}
