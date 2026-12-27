// Рендер, небо, солнце, киношная обработка.
import * as THREE from 'three';
import { EffectComposer, RenderPass, EffectPass, BloomEffect, SMAAEffect, SMAAPreset, ToneMappingEffect, ToneMappingMode, VignetteEffect, Effect, BlendFunction } from 'postprocessing';
import { N8AOPostPass } from 'n8ao';
import { sky } from '../assets.js';

class Grade extends Effect { // цветокоррекция: холодные тени, тёплые света, плёночное зерно
  constructor() { super('Grade', /* glsl */`
    uniform float uPain; float g(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)) + time * 7.13) * 43758.5453); }
    void mainImage(const in vec4 i, const in vec2 uv, out vec4 o) {
      vec3 c = i.rgb; float l = dot(c, vec3(.2126,.7152,.0722));
      c = mix(vec3(l), c, 1.10);
      c += (1. - smoothstep(0., .45, l)) * vec3(-.004, .003, .009) + smoothstep(.42, 1., l) * vec3(.030, .010, -.026);
      c = mix(c, c * c * (3. - 2. * c), .34);
      c += (g(uv * resolution) - .5) * .018 * (1. - l * .6);
      c = mix(c, vec3(l) * vec3(1.05,.55,.5), uPain);
      o = vec4(c, i.a); }`, { blendFunction: BlendFunction.NORMAL, uniforms: new Map([['uPain', new THREE.Uniform(0)]]) }); }
}

// Телефон: та же цветокоррекция прямо в шейдере материалов, без промежуточных буферов и проходов
const LITE_TONE = `vec3 CustomToneMapping( vec3 color ) {
  vec3 c = AgXToneMapping(color); float l = dot(c, vec3(.2126,.7152,.0722)); c = mix(vec3(l), c, 1.10);
  c += (1. - smoothstep(0., .45, l)) * vec3(-.004, .003, .009) + smoothstep(.42, 1., l) * vec3(.030, .010, -.026);
  return clamp(mix(c, c * c * (3. - 2. * c), .34), 0., 1.); }`;

// Тени в два слоя: крыша запекается один раз, голуби рисуются каждый кадр. Второй источник света сам не светит, он только несёт карту.
const TWO_SHADOWS = (s) => s.replace(/(#if \( NUM_DIR_LIGHTS > 0 \) && defined\( RE_Direct \)[\s\S]*?)(directionalLight = directionalLights\[ i \];)([\s\S]*?)(RE_Direct\( directLight[^;]*;)/, (_, a, b, c, d) => `${a}
    #if UNROLLED_LOOP_INDEX == 0
    ${b}${c}
    #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 1
    directionalLightShadow = directionalLightShadows[ 1 ];
    directLight.color *= receiveShadow ? getShadow( directionalShadowMap[ 1 ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ 1 ] ) : 1.0;
    #endif
    ${d}
    #endif`);

export const PRESETS = [
  { name: 'Телефон', lite: true, dpr: 1.5, shadow: 1024, soft: THREE.PCFShadowMap },
  { name: 'Средняя', dpr: 1.25, shadow: 2048, ao: true, half: true, bloom: true, soft: THREE.PCFSoftShadowMap },
  { name: 'Высокая', dpr: 2, shadow: 4096, ao: true, half: false, bloom: true, soft: THREE.PCFSoftShadowMap },
];

export async function createStage(canvas, quality) {
  const Pq = PRESETS[quality];
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !!Pq.lite, stencil: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, Pq.dpr)); renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = Pq.soft;
  if (Pq.lite) { THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(/vec3 CustomToneMapping\( vec3 color \) \{ return color; \}/, LITE_TONE); THREE.ShaderChunk.lights_fragment_begin = TWO_SHADOWS(THREE.ShaderChunk.lights_fragment_begin); renderer.toneMapping = THREE.CustomToneMapping; }
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, 1, 0.03, 1400);

  // солнце ставим туда, где оно на самом небе
  const env = await sky(); env.mapping = THREE.EquirectangularReflectionMapping;
  const { data, width, height } = env.image; let best = -1, bi = 0; const half = data instanceof Uint16Array, f = (v) => (half ? THREE.DataUtils.fromHalfFloat(v) : v);
  for (let i = 0; i < width * height; i += 2) { const l = f(data[i * 4]) + f(data[i * 4 + 1]); if (l > best) { best = l; bi = i; } }
  const u = ((bi % width) + 0.5) / width, az0 = (u - 0.5) * Math.PI * 2; // three: u = atan2(z, x)/2π + .5
  const want = 2.35, rot = new THREE.Euler(0, 0, 0); // нужное направление солнца в сцене (atan2(x, z))
  const cur = Math.atan2(Math.cos(az0), Math.sin(az0)); rot.y = want - cur;
  scene.background = env; scene.environment = env; scene.backgroundRotation.copy(rot); scene.environmentRotation.copy(rot);
  scene.environmentIntensity = 0.62; scene.backgroundIntensity = 0.95;
  const el = 0.36, dir = new THREE.Vector3(Math.sin(want) * Math.cos(el), Math.sin(el), Math.cos(want) * Math.cos(el));
  const sun = new THREE.DirectionalLight(0xffc48c, 4.6); sun.position.copy(dir).multiplyScalar(30); sun.castShadow = true; sun.shadow.mapSize.set(Pq.shadow, Pq.shadow);
  Object.assign(sun.shadow.camera, { left: -13.6, right: 13.6, top: 8.2, bottom: -7.4, near: 5, far: 52 }); sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.012; sun.shadow.radius = 2.2; scene.add(sun, sun.target);
  scene.fog = new THREE.FogExp2(0xa9a7a6, 0.0036);

  renderer.toneMappingExposure = 1.28;
  if (Pq.lite) {
    const size = (w, h) => { renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }; size(innerWidth, innerHeight); addEventListener('resize', () => size(innerWidth, innerHeight));
    const live = sun.clone(); live.color.set(0); live.shadow.mapSize.set(1024, 1024); scene.add(live, live.target); sun.shadow.mapSize.set(2048, 2048);
    let still = null; const bake = (moving) => { // запечь тени неподвижного и больше к ним не возвращаться
      if (!still) { still = []; moving.visible = false; scene.traverseVisible((o) => { if (o.isMesh && o.castShadow) still.push(o); }); }
      moving.visible = false; for (const o of still) o.castShadow = true; sun.shadow.needsUpdate = true; renderer.render(scene, camera); sun.shadow.autoUpdate = false; for (const o of still) o.castShadow = false; moving.visible = true;
    };
    const veil = document.querySelector('#veil'); veil.hidden = false;
    return { renderer, scene, camera, sun, dir, sunAz: want, pain: (v) => veil.classList.toggle('hurt', v > 0), bake, composer: { setSize: size, render() { renderer.render(scene, camera); } } };
  }
  const composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType }); composer.addPass(new RenderPass(scene, camera));
  if (Pq.ao) { const ao = new N8AOPostPass(scene, camera, 1, 1); Object.assign(ao.configuration, { aoRadius: 0.32, distanceFalloff: 0.6, intensity: 2.6, halfRes: Pq.half, gammaCorrection: false, aoSamples: 16, denoiseSamples: 8, denoiseRadius: 12 }); ao.configuration.color = new THREE.Color(0.02, 0.03, 0.05); composer.addPass(ao); }
  const grade = new Grade(), tm = new ToneMappingEffect({ mode: ToneMappingMode.AGX });
  const bloom = new BloomEffect({ intensity: 0.5, luminanceThreshold: 1.1, luminanceSmoothing: 0.5, mipmapBlur: true, radius: 0.72 });
  composer.addPass(new EffectPass(camera, bloom, tm, grade, new VignetteEffect({ darkness: 0.46, offset: 0.27 }))); composer.addPass(new EffectPass(camera, new SMAAEffect({ preset: SMAAPreset.HIGH })));
  const resize = () => { const w = innerWidth, h = innerHeight; composer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); }; resize(); addEventListener('resize', resize);
  return { renderer, scene, camera, composer, sun, dir, sunAz: want, pain: (v) => { grade.uniforms.get('uPain').value = v; } };
}
