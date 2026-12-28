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

const loaded = new Set(); // часть карт живёт только в шейдерах, обходом сцены их не найти
export async function texture(url, srgb, { repeat = true, flipY = true } = {}) {
  const t = await TL.loadAsync(A + url);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = ANISO; t.flipY = flipY; loaded.add(t); return t;
}
const pbrCache = new Map();
/** Набор карт Poly Haven: цвет, нормали, ARM (AO/шероховатость/металл). */
export function pbr(name) {
  if (!pbrCache.has(name)) pbrCache.set(name, Promise.all([texture(`tex/${name}_diff.webp`, true), texture(`tex/${name}_nor.webp`), texture(`tex/${name}_arm.webp`)]).then(([map, normalMap, arm]) => ({ map, normalMap, arm })));
  return pbrCache.get(name);
}
export const model = (n) => GL.loadAsync(A + `models/${n}.glb`);
export const sky = () => HL.loadAsync(A + 'sky.hdr');
/** Мип-уровни считаем сами. На iPhone generateMipmap иногда молча оставляет их пустыми: чёрный цвет и нулевая шероховатость превращают всё в хром. */
const pad = document.createElement('canvas'), pen = pad.getContext('2d', { willReadFrequently: true }), done = new WeakMap();
function ownMips(t) {
  const im = t.image; if (!im?.width || t.isDataTexture || t.isCompressedTexture || !t.generateMipmaps || t.mipmaps.length) return;
  let list = done.get(im);
  if (!list) {
    list = [im]; let w = im.width, h = im.height, from = im;
    while (w > 1 || h > 1) {
      const W = Math.max(1, w >> 1), H = Math.max(1, h >> 1); pad.width = W; pad.height = H; pen.imageSmoothingQuality = 'high'; pen.globalCompositeOperation = 'copy'; pen.drawImage(from, 0, 0, w, h, 0, 0, W, H);
      const px = pen.getImageData(0, 0, W, H); list.push(px); from = step2(px); w = W; h = H;
    }
    done.set(im, list);
  }
  t.mipmaps = list; t.generateMipmaps = false; t.needsUpdate = true;
}
const hold = document.createElement('canvas'), holdPen = hold.getContext('2d', { willReadFrequently: true });
const step2 = (px) => { hold.width = px.width; hold.height = px.height; holdPen.putImageData(px, 0, 0); return hold; };
/** Отправить все текстуры сцены в видеопамять порциями, по нескольку за кадр. */
export async function upload(renderer, scene) {
  const all = new Set(loaded); scene.traverse((o) => { for (const m of [o.material].flat()) if (m) for (const k in m) if (m[k]?.isTexture) all.add(m[k]); });
  const own = LITE.on || matchMedia('(pointer: coarse)').matches; let n = 0;
  for (const t of all) { if (!t.image || t.isRenderTargetTexture) continue; if (own) ownMips(t); renderer.initTexture(t); if (++n % 6 === 0) await new Promise((r) => setTimeout(r, 8)); }
}
export async function pigeonTextures() {
  const o = { repeat: false, flipY: false };
  const [color, normal, orm] = await Promise.all([texture('pigeon/color.webp', true, o), texture('pigeon/normal.webp', false, o), texture('pigeon/orm.webp', false, o)]);
  return { color, normal, orm };
}
