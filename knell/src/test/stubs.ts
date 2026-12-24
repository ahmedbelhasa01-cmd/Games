// Grey stand-ins so the flow can be driven before (or without) the finished art. Dev only.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { ClipLibrary } from '../anim/clips';
import { dressModel } from '../actors/model';
import { ormundTweak } from '../actors/ormund-rig';
import type { AudioApi, BossModel, DressedModel, MoodId, PipelineApi, WardrobeApi, WeaponModelId } from '../game/contracts';
import { greySword } from './greybox';
export async function stubPipeline(canvas: HTMLCanvasElement, scene: THREE.Scene, cam: THREE.PerspectiveCamera) {
  const R = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true }); R.shadowMap.enabled = false; R.toneMapping = THREE.ACESFilmicToneMapping; const sun = new THREE.DirectionalLight(0xfff1dc, 3); sun.position.set(1, 1.65, 10); scene.add(sun, new THREE.HemisphereLight(0xc7d3e6, 0x5a564f, 1.4)); scene.background = new THREE.Color(0x9aa3ad); scene.fog = new THREE.Fog(0x9aa3ad, 10, 160);
  const fx = { fade: 0, fadeColor: 0, vignette: 0, desaturate: 0, hurt: 0, blur: 0, letterbox: 0 }; const veil = document.createElement('div'); veil.style.cssText = 'position:fixed;inset:0;background:#000;pointer-events:none;opacity:0'; canvas.after(veil);
  const p: PipelineApi & { renderer: THREE.WebGLRenderer } = { renderer: R, mood: 'title' as MoodId, setQuality() {}, setMood(m) { p.mood = m; }, resize(w, h) { R.setPixelRatio(1); R.setSize(w, h, false); }, render() { veil.style.opacity = String(fx.fade); R.render(scene, cam); }, renderFrom(c) { R.render(scene, c); }, light: o => ({ ...o, pos: o.pos.clone(), free() {} }), fx, sunDir: new THREE.Vector3(0.1, 0.165, 1).normalize(), scene, info: () => ({ calls: R.info.render.calls, tris: R.info.render.triangles, textures: R.info.memory.textures }) }; return p;
}
export async function stubWardrobe(lib: ClipLibrary): Promise<WardrobeApi & { src: THREE.Object3D }> {
  const g = await new GLTFLoader().loadAsync('./models/ranger.glb'); const TINT = { player: 0xffffff, mourner: 0xa0a0ff, drowned: 0x90c0b0, pallbearer: 0xc0a080, ormund: 0x8090b0 };
  const ch = (id: keyof typeof TINT): DressedModel => { const m = dressModel(g.scene, lib); for (const x of m.meshes) { const t = (x.material as THREE.MeshStandardMaterial).clone(); t.color.setHex(TINT[id]); x.material = t; } return Object.assign(m, { dissolve: (k: number) => { m.root.visible = k < 1; } }); };
  const maul = () => { const o = new THREE.Group(); const a = (x: THREE.BufferGeometry, y: number) => { const q = new THREE.Mesh(x, new THREE.MeshStandardMaterial({ color: 0x6a5030, metalness: 0.6, roughness: 0.5 })); q.position.y = y; o.add(q); }; a(new THREE.CylinderGeometry(0.03, 0.03, 1.5, 12), 0.25); a(new THREE.SphereGeometry(0.19, 20, 14), 1); return o; };
  const wp = (id: WeaponModelId) => (id === 'greatsword' ? greySword(1.29, 0.09, 0.42) : id === 'pike' ? greySword(1.3, 0.04, 0.8) : id === 'spade' ? greySword(1.05, 0.28, 0.5) : id === 'clapper' ? maul() : greySword());
  return { src: g.scene, character: id => ch(id), boss: () => Object.assign(ch('ormund'), { tweak: ormundTweak, glow() {}, phase() {}, toll() {} }) as BossModel, weapon: wp, prop: () => new THREE.Group() };
}
export const stubAudio = async (): Promise<AudioApi> => ({ update() {}, unlock: async () => {}, music() {}, say: id => ({ id, who: id.startsWith('or') ? 'ormund' : 'narrator', ja: '……', en: `[${id}]`, dur: 3.5 }), hush() {}, ui() {}, lines: {}, suspend() {} });
