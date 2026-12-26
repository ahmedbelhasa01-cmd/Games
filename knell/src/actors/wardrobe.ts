// Every dressed character and weapon. Models are built by tools/blender/cast/*.py and already carry the game's skeleton, palette and cloth rigs.
import { Bone, Color, DoubleSide, Matrix4, Mesh, MeshDepthMaterial, MeshStandardMaterial, Object3D, RGBADepthPacking, SkinnedMesh, Texture, type Material, type WebGLProgramParametersWithUniforms } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { ClipLibrary } from '../anim/clips';
import type { BossModel, CharacterId, DressedModel, WardrobeApi, WeaponModelId } from '../game/contracts';
import type { Actor } from './actor';
import { Cloth, ClothSet, type ClothSpec } from './cloth';
import { dressModel } from './model';

type Fx = { ash: { value: number }; flash: { value: number }; bind: { value: Matrix4 } };
const NOISE = /* glsl */`
uniform float uAsh; uniform float uFlash; varying vec3 vBind;
float kh(vec3 p){ p = fract(p * vec3(.1031, .11369, .13787)); p += dot(p, p.yzx + 19.19); return fract((p.x + p.y) * p.z); }
float kn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(mix(kh(i), kh(i + vec3(1,0,0)), f.x), mix(kh(i + vec3(0,1,0)), kh(i + vec3(1,1,0)), f.x), f.y), mix(mix(kh(i + vec3(0,0,1)), kh(i + vec3(1,0,1)), f.x), mix(kh(i + vec3(0,1,1)), kh(i + vec3(1,1,1)), f.x), f.y), f.z); }
/* >0 still there; metres-ish distance from the burning edge */
float ashField(){ float n = kn(vBind * 9.) * .55 + kn(vBind * 27.) * .3 + kn(vBind * 80.) * .15; return n - (uAsh * 1.12 - .06); }`;
/** burn-away and hit highlight on any standard material, sharing one program between instances; keeps an onBeforeCompile that is already there */
export function dissolvable(m: MeshStandardMaterial, fx: Fx, sheer = 0) {
  const prev = m.onBeforeCompile, key = m.customProgramCacheKey(); m.customProgramCacheKey = () => key + '|ash' + (sheer ? 1 : 0);
  m.onBeforeCompile = (s: WebGLProgramParametersWithUniforms, r) => {
    prev.call(m, s, r); s.uniforms.uAsh = fx.ash; s.uniforms.uFlash = fx.flash; s.uniforms.uBind = fx.bind;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBind; uniform mat4 uBind;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBind = (uBind * vec4(position, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + NOISE)
      .replace('#include <alphatest_fragment>', `#include <alphatest_fragment>
  float ashE = 1.; if (uAsh > 0.) { ashE = ashField(); if (ashE < 0.) discard; float a = smoothstep(.0, .3, uAsh); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.52, .52, .5) * (.55 + .45 * kn(vBind * 60.)), a * (1. - smoothstep(.0, .34, ashE)) * .92); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  if (uAsh > 0.) totalEmissiveRadiance += vec3(1., .96, .84) * (smoothstep(.022, .0, ashE) * 2.6 + smoothstep(.09, .0, ashE) * .22);
  if (uFlash > 0.) { float f = 1. - saturate(dot(normal, normalize(vViewPosition))); totalEmissiveRadiance += vec3(.82, .9, 1.) * uFlash * (.05 + .5 * f * f * f); }`);
  };
}
const newFx = (): Fx => ({ ash: { value: 0 }, flash: { value: 0 }, bind: { value: new Matrix4() } });
function ashDepth(src: MeshStandardMaterial, fx: Fx) {
  const d = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, side: src.side }); if (src.alphaTest > 0) { d.map = src.map; d.alphaTest = src.alphaTest; }
  d.customProgramCacheKey = () => 'ashdepth'; d.onBeforeCompile = s => { s.uniforms.uAsh = fx.ash; s.uniforms.uFlash = fx.flash; s.uniforms.uBind = fx.bind; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBind; uniform mat4 uBind;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBind = (uBind * vec4(position, 1.)).xyz;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + NOISE).replace('#include <alphatest_fragment>', '#include <alphatest_fragment>\nif (uAsh > 0. && ashField() < 0.) discard;'); };
  return d;
}
/** give a freshly cloned object its own burn state */
function instance(root: Object3D, fx: Fx) {
  const own: Material[] = []; const seen = new Map<Material, MeshStandardMaterial>();
  root.traverse(o => { const m = o as SkinnedMesh; if (!m.isMesh) return; const src = m.material as MeshStandardMaterial; m.castShadow = !src.transparent; m.receiveShadow = true; if (src.transparent) src.depthWrite = true; let c = seen.get(src); if (!c) { c = src.clone(); dissolvable(c, fx); seen.set(src, c); own.push(c); } m.material = c; const d = ashDepth(c, fx); own.push(d); m.customDepthMaterial = d; if (m.isSkinnedMesh) fx.bind.value.copy(m.skeleton.boneInverses[0]); });
  return own;
}
type OrmundKit = { create: () => BossModel; clapper?: () => Object3D };
const BOSS = import.meta.glob<{ loadOrmund: (lib: ClipLibrary) => Promise<OrmundKit> }>('./ormund-model.ts');
const FILES: Record<Exclude<CharacterId, 'ormund'>, string[]> = { player: ['player'], mourner: ['mourner'], drowned: ['drowned0', 'drowned1', 'drowned2'], pallbearer: ['pallbearer'] };
const WEAPON_FILES = ['sword', 'greatsword', 'pike', 'spade', 'mournblade', 'flask'] as const;

export async function loadWardrobe(lib: ClipLibrary, onProgress?: (k: number) => void): Promise<WardrobeApi> {
  const gl = new GLTFLoader(); gl.setMeshoptDecoder(MeshoptDecoder); const src = new Map<string, Object3D>(); const jobs: [string, string][] = [...Object.values(FILES).flat().map(f => [f, `./models/cast/${f}.glb`] as [string, string]), ...WEAPON_FILES.map(f => [f, `./models/weapons/${f}.glb`] as [string, string])]; let done = 0;
  let bossError: unknown = 'src/actors/ormund-model.ts is missing'; const mod = BOSS['./ormund-model.ts']; const boss: Promise<OrmundKit | null> = mod ? mod().then(m => m.loadOrmund(lib)).catch(e => { bossError = e; return null; }) : Promise.resolve(null);
  await Promise.all([...jobs.map(async ([k, url]) => { const g = await gl.loadAsync(url).catch(e => { console.warn('wardrobe: no ' + url, String(e).slice(0, 80)); return null; }); if (g) { g.scene.traverse(o => { const m = o as Mesh; if (m.isMesh) prep(m.material as MeshStandardMaterial); }); src.set(k, g.scene); } onProgress?.(++done / (jobs.length + 1)); }), boss.then(() => onProgress?.(++done / (jobs.length + 1)))]);
  if (!src.has('player')) src.set('player', (await gl.loadAsync('./models/ranger.glb')).scene); // stand-in until the cast is built
  const ormund = await boss; const need = (k: string) => { const o = src.get(k) ?? src.get(jobs.find(([n]) => src.has(n) && WEAPON_FILES.includes(n as never) === WEAPON_FILES.includes(k as never))?.[0] ?? ''); if (!o) throw new Error('wardrobe: ' + k); return o; };
  const bossModel = (): BossModel => { if (!ormund) throw new Error('wardrobe: Ormund is not available: ' + String(bossError)); return ormund.create(); };
  const character = (id: CharacterId, variant = 0): DressedModel => {
    if (id === 'ormund') return bossModel(); const f = FILES[id]; const file = need(f[((variant % f.length) + f.length) % f.length]); const m = dressModel(file, lib) as DressedModel; const fx = newFx(); const own = instance(m.root, fx);
    const specs = (file.userData.cloth ?? file.children[0]?.userData.cloth ?? []) as (ClothSpec & { prefix: string })[]; const byName = new Map<string, Bone>(); m.root.traverse(o => { if ((o as Bone).isBone) byName.set(o.name, o as Bone); });
    const joints = specs.map(s => Array.from({ length: s.rows * s.cols }, (_, i) => byName.get(`${s.prefix}_${i}`)!)); let cloths: ClothSet | null = null, held: Object3D | null = null, k = 0;
    const tw = file.userData.tweak as Record<string, number> | undefined; if (tw) m.tweak = (n, t) => { const s = tw[n]; if (s) t.multiplyScalar(s); };
    m.update = (dt: number, a: Actor) => { if (a.weapon && a.weapon !== held) { held = a.weapon; (held.userData.ash as ((k: number) => void) | undefined)?.(k); } if (fx.flash.value > 0) fx.flash.value = Math.max(0, fx.flash.value - dt * (2 + fx.flash.value * 6)); if (!Cloth.enabled) return; cloths ??= new ClothSet(specs.map((s, i) => new Cloth(a.anim.rig, s, joints[i]))); cloths.update(dt, a, k >= 1 || !m.root.visible); };
    m.dissolve = v => { k = v; fx.ash.value = v; m.root.visible = v < 1; (held?.userData.ash as ((k: number) => void) | undefined)?.(v); }; m.flash = v => { fx.flash.value = Math.max(fx.flash.value, v); };
    m.dispose = () => { own.forEach(x => x.dispose()); m.meshes.forEach(x => (x as SkinnedMesh).skeleton?.dispose()); }; return m;
  };
  const held = (k: string) => { const o = need(k).clone(true); const fx = newFx(); instance(o, fx); o.userData.ash = (v: number) => { fx.ash.value = v; o.visible = v < 1; }; return o; };
  return { character, boss: bossModel, weapon: (id: WeaponModelId) => { if (id === 'clapper') { const c = ormund?.clapper; if (!c) throw new Error('wardrobe: clapper: ' + String(bossError)); return c(); } return held(id); }, prop: id => held(id) };
}
function prep(m: MeshStandardMaterial) { for (const t of [m.map, m.normalMap, m.roughnessMap, m.metalnessMap, m.aoMap]) if (t) (t as Texture).anisotropy = 8; void Color; void DoubleSide; }
