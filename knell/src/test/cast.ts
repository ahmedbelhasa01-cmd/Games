// Dressing room: the yard with real models, dusk light and close-up cameras. Dev only.
// ?light=dusk|studio  ?foes=mourner,drowned:1,...  window.T = TestApi + look()
import * as THREE from 'three';
import { ClipLibrary } from '../anim/clips';
import { Physics } from '../world/physics';
import { Input } from '../core/input';
import { Game } from '../game/game';
import { Player } from '../actors/player';
import { Foe, type FoeDef } from '../actors/foe';
import { FOES } from '../actors/foes';
import { WEAPONS } from '../combat/weapons';
import { loadWardrobe } from '../actors/wardrobe';
import { ClothSet, wind } from '../actors/cloth';
import type { CharacterId, WeaponModelId } from '../game/contracts';
import { greybox } from './greybox';
import { HitDebug } from '../combat/debug';
import { TestApi } from './api';
const q = new URLSearchParams(location.search); const W = +(q.get('w') ?? 1280), H = +(q.get('h') ?? 720);
const R = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); R.setSize(W, H); R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap; R.toneMapping = THREE.AgXToneMapping; document.body.append(R.domElement); document.body.style.margin = '0';
const lib = new ClipLibrary(); const [, ph] = await Promise.all([lib.load('/anim/'), Physics.create()]); const wr = await loadWardrobe(lib).catch(e => { console.error(e); throw e; });
const input = new Input(R.domElement); const game = new Game(ph, lib, input); greybox(game.scene, ph); const S = game.scene;
// ---- light: low sulphur sun from the north through fog, ash-blue everywhere else
S.children.filter(o => (o as THREE.Light).isLight).forEach(o => S.remove(o));
const sky = (top: number, hor: number, sunC: number, gnd: number, gain = 1) => { const g = new THREE.SphereGeometry(60, 48, 32); const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: true, uniforms: { a: { value: new THREE.Color(top) }, b: { value: new THREE.Color(hor) }, s: { value: new THREE.Color(sunC) }, g: { value: new THREE.Color(gnd) }, k: { value: gain } }, vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }', fragmentShader: 'varying vec3 d; uniform vec3 a,b,s,g; uniform float k; void main(){ vec3 n = normalize(d); float h = max(n.y,0.); vec3 c = mix(b, a, pow(h,.45)); float m = max(dot(n, normalize(vec3(.1,.165,1.))),0.); c += s * (pow(m, 6.) * .55 + pow(m, 60.) * 1.2 + pow(m, 1200.) * 12.); c = mix(c, g, smoothstep(.0,-.12,n.y)); gl_FragColor = vec4(c * k, 1.); }' }); const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = -10; return o; };
const lights = new THREE.Group(); S.add(lights); const sun = new THREE.DirectionalLight(0xfff0c8, 1); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); { const c = sun.shadow.camera; c.left = c.bottom = -7; c.right = c.top = 7; c.near = 1; c.far = 60; sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.015; } const fill = new THREE.DirectionalLight(0xbcd0ea, 0), hemi = new THREE.HemisphereLight(0x9fb2c8, 0x3a3c3e, 1); lights.add(sun, sun.target, fill, fill.target, hemi);
const pm = new THREE.PMREMGenerator(R); let dome: THREE.Mesh | null = null; const envs = new Map<string, THREE.Texture>(); let mode = '';
const light = (k: 'dusk' | 'studio') => { if (mode === k) return; mode = k; if (dome) S.remove(dome); dome = k === 'dusk' ? sky(0x5a6b7e, 0xa9aeac, 0xfff0c0, 0x23272b, 1) : sky(0x8a96a4, 0xb8bcc0, 0x000000, 0x4a4a4a, 1); if (!envs.has(k)) { const t = new THREE.Scene(); t.add(k === 'dusk' ? sky(0x5a6b7e, 0xa9aeac, 0xfff0c0, 0x23272b, 1) : sky(0x9aa6b4, 0xc8ccd0, 0xffffff, 0x4a4a4a, 1)); envs.set(k, pm.fromScene(t, 0.02).texture); } S.environment = envs.get(k)!; S.add(dome); S.background = null; S.fog = k === 'dusk' ? new THREE.FogExp2(0xa3a8a6, 0.035) : null; sun.intensity = k === 'dusk' ? 4.2 : 3.4; fill.intensity = k === 'dusk' ? 0 : 1.1; hemi.intensity = k === 'dusk' ? 0.35 : 0.5; S.environmentIntensity = k === 'dusk' ? 0.8 : 0.8; R.toneMappingExposure = k === 'dusk' ? 1.15 : 1.0; };
const aim = () => { const p = game.player.pos; const d = mode === 'dusk' ? new THREE.Vector3(0.10, 0.165, 1) : new THREE.Vector3(0.5, 0.9, 0.7).applyAxisAngle(new THREE.Vector3(0, 1, 0), studioYaw); sun.target.position.copy(focus ?? p); sun.position.copy(focus ?? p).addScaledVector(d.normalize(), 25); fill.target.position.copy(p); fill.position.copy(p).add(new THREE.Vector3(-6, 3, -7).applyAxisAngle(new THREE.Vector3(0, 1, 0), studioYaw)); }; let studioYaw = 0; let focus: THREE.Vector3 | null = null;
light((q.get('light') as 'dusk') ?? 'dusk');
// ---- cast
const who = (q.get('as') ?? 'player') as CharacterId; const p = (game.player = new Player(game, lib, { name: 'You', team: 'player', model: wr.character(who, +(q.get('v') ?? 0)), hp: 100, poise: 30, scale: +(q.get('scale') ?? 1) })); for (const id of Object.keys(WEAPONS)) p.equip(id, wr.weapon(WEAPONS[id].model as WeaponModelId)); p.use(q.get('weapon') ?? 'sword'); if (q.get('hold')) p.setWeapon(wr.weapon(q.get('hold') as WeaponModelId)); if (q.has('flask')) p.setWeapon(wr.prop('flask')); p.teleport(new THREE.Vector3(0, 0, -4), 0);
const dbg = new HitDebug(game); game.systems.push(dbg);
const spawn = (id: string, x: number, z: number, yaw = 0) => { const [name, v] = id.split(':'); const d: FoeDef = FOES[name] ?? { ...FOES.mourner, id: name, name, model: name, scale: name === 'pallbearer' ? 1.18 : 1 }; const m = wr.character(d.model as CharacterId, +(v ?? 0)); const f = new Foe(game, lib, { name: d.name, team: 'foe', model: m, scale: d.scale, radius: d.radius, hp: d.hp, poise: d.poise, mass: d.mass }, d); f.fade = m.dissolve; if (d.weapon && name !== 'drowned') f.setWeapon(wr.weapon((name === 'mourner' ? 'mournblade' : name === 'pallbearer' ? 'spade' : d.weapon.model) as WeaponModelId)); game.foes.push(f); f.spawn(new THREE.Vector3(x, 0, z), yaw); return f; };
(q.get('foes') ?? '').split(',').filter(Boolean).forEach((f, i) => spawn(f, (i % 2 ? 1 : -1) * (1.2 + i * 0.6), 2 + i, Math.PI));
game.cam.cam.aspect = W / H; game.cam.snap(0); const render = () => { dbg.update(); aim(); R.render(S, game.cam.cam); }; const rr = R.render.bind(R);
ClothSet.lod = q.has('lod');
class Cast extends TestApi {
  light = light; wind = wind; wr = wr; THREE = THREE; setFocus(a: 'player' | number | null) { focus = a === null ? null : a === 'player' ? p.pos : game.foes[a].pos; }
  sheet(o: any) { aim(); const f = R.render; R.render = ((s: THREE.Scene, c: THREE.Camera) => { focus = (o.who === 'foe' ? game.foes[o.index ?? 0] : p).pos; aim(); rr(s, c); }) as never; try { return super.sheet(o); } finally { R.render = f; focus = null; } }
  /** close-ups: one image, several cameras side by side. yaw is relative to the character, degrees */
  look(o: { who?: 'player' | 'foe'; index?: number; views: { bone?: string; at?: [number, number, number]; weapon?: number; yaw?: number; pitch?: number; dist?: number; fov?: number }[]; w?: number; h?: number; cols?: number; hide?: string[]; clay?: boolean }) {
    const a = o.who === 'foe' ? game.foes[o.index ?? 0] : p, w = o.w ?? 420, h = o.h ?? 420, n = o.views.length, cols = o.cols ?? n; const old = new THREE.Vector2(); R.getSize(old); R.setSize(w, h); const cv = document.createElement('canvas'); cv.width = w * cols; cv.height = h * Math.ceil(n / cols); const cx = cv.getContext('2d')!; focus = a.pos;
    o.views.forEach((v, i) => { const t = v.weapon !== undefined && a.weapon ? a.weapon.localToWorld(new THREE.Vector3(0, v.weapon, 0)) : v.bone ? a.bonePos(v.bone) : new THREE.Vector3(...(v.at ?? [0, 0.95, 0])).multiplyScalar(a.scale).applyAxisAngle(new THREE.Vector3(0, 1, 0), a.yaw).add(a.pos); const cam = new THREE.PerspectiveCamera(v.fov ?? 30, w / h, 0.02, 200); const y = a.yaw + ((v.yaw ?? 0) * Math.PI) / 180, e = ((v.pitch ?? 5) * Math.PI) / 180, d = (v.dist ?? 4) * a.scale; studioYaw = y; cam.position.set(t.x + Math.sin(y) * Math.cos(e) * d, t.y + Math.sin(e) * d, t.z + Math.cos(y) * Math.cos(e) * d); cam.lookAt(t); aim(); rr(S, cam); cx.drawImage(R.domElement, (i % cols) * w, Math.floor(i / cols) * h); }); focus = null; studioYaw = 0; R.setSize(old.x, old.y); return cv.toDataURL('image/png');
  }
}
const api = new Cast(game, R, render, { spawn, dbg }); (window as any).T = api; void MeshInfo;
function MeshInfo() { return R.info; }
if (q.has('play')) { input.script = null as never; R.domElement.onclick = () => input.capture(); let last = performance.now(); const loop = (t: number) => { let dt = Math.min(0.05, (t - last) / 1000); last = t; while (dt > 1e-4) { const s = Math.min(dt, 1 / 50); game.update(s); dt -= s; } render(); requestAnimationFrame(loop); }; requestAnimationFrame(loop); }
document.title = 'ready';
