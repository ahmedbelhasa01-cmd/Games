// Dev only: Ormund on a wet floor against the low sun, next to the 1.8 m ranger. window.B drives it from Playwright; ?play loops an attack.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { ClipLibrary } from '../anim/clips';
import { Physics } from '../world/physics';
import { Input } from '../core/input';
import { Game } from '../game/game';
import { Player } from '../actors/player';
import { dressModel } from '../actors/model';
import { ORMUND_ATTACKS, Ormund } from '../actors/ormund';
import { ORMUND_SCALE } from '../actors/ormund-rig';
import { loadOrmund, type OrmundModel } from '../actors/ormund-model';
import { greySword } from './greybox';
import { RenderPipeline } from '../render/pipeline';
const q = new URLSearchParams(location.search); const W = +(q.get('w') ?? 1280), H = +(q.get('h') ?? 720); const canvas = document.querySelector('canvas')!; canvas.width = W; canvas.height = H;
const lib = new ClipLibrary(); await lib.load('/anim/'); const [ph, g, kit] = await Promise.all([Physics.create(), new GLTFLoader().loadAsync('/models/ranger.glb'), loadOrmund(lib)]);
const input = new Input(canvas), game = new Game(ph, lib, input); input.script = {}; const S = game.scene;
const p = (game.player = new Player(game, lib, { name: 'You', team: 'player', model: dressModel(g.scene, lib), hp: 1e6, poise: 1e6 })); p.equip('sword', greySword()); p.use('sword');
const model = kit.create() as OrmundModel; const boss = new Ormund(game, lib, { name: 'Ormund', team: 'foe', model, scale: ORMUND_SCALE, radius: 0.95, hp: 1280, poise: 230, mass: 40 }); boss.setWeapon(kit.clapper()); game.foes.push(boss); boss.home.set(0, 0, 0); boss.homeYaw = 0;
const floor = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.MeshStandardMaterial({ color: 0x3c4146, roughness: 0.42 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; S.add(floor); ph.box(0, -0.5, 0, 60, 0.5, 60);
// two ways to look: a plain neutral rig (fast), and the game's own pipeline (?pipe)
const pipe = q.has('pipe') ? new RenderPipeline(canvas, S, game.cam.cam, { quality: (q.get('q') as 'high') ?? 'high', preserve: true, temporal: false, mood: 'boss1' }) : null; let R: THREE.WebGLRenderer;
if (pipe) { pipe.resize(W, H, 1); pipe.focus = boss.pos; R = pipe.R; } else {
  R = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true }); R.setSize(W, H, false); R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap; R.toneMapping = THREE.AgXToneMapping;
}
const rig = new THREE.Group(); if (!pipe) S.add(rig); const key = new THREE.DirectionalLight(0xfff2d8, 3.4), rim = new THREE.DirectionalLight(0xbfd2ea, 1.2), hemi = new THREE.HemisphereLight(0xaebccb, 0x3a3834, 0.9); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); { const c = key.shadow.camera; c.left = c.bottom = -7; c.right = c.top = 7; c.near = 1; c.far = 60; key.shadow.bias = -0.0006; key.shadow.normalBias = 0.02; } rig.add(key, key.target, rim, rim.target, hemi);
if (!pipe) { const e = new THREE.Scene(); e.add(new THREE.Mesh(new THREE.SphereGeometry(20, 32, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }', fragmentShader: 'varying vec3 d; void main(){ vec3 n = normalize(d); float h = n.y; vec3 c = mix(vec3(.52,.55,.57), vec3(.16,.20,.26), smoothstep(0.,.9,h)); c = mix(c, vec3(.05,.055,.06), smoothstep(.02,-.12,h)); c += vec3(1.,.9,.66) * 5. * pow(max(dot(n, normalize(vec3(.1,.165,1.))),0.), 40.); gl_FragColor = vec4(c,1.); }' }))); S.environment = new THREE.PMREMGenerator(R).fromScene(e, 0.02).texture; }
type Mode = 'back' | 'lit' | 'sil'; let mode: Mode = 'lit'; const black = new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.DoubleSide }); const PALE = new THREE.Color(0xc9ccc6), FOGC = new THREE.Color(0x9ea6a8), MID = new THREE.Color(0x8d949b);
/** every light is placed relative to the camera so that each view is lit alike */
function draw(cam: THREE.PerspectiveCamera, target: THREE.Vector3) {
  if (pipe) { pipe.renderFrom(cam); return; }
  const d = cam.position.clone().sub(target).setY(0).normalize(), side = new THREE.Vector3(d.z, 0, -d.x); key.target.position.copy(target); rim.target.position.copy(target);
  if (mode === 'back') { key.position.copy(target).addScaledVector(d, -24).addScaledVector(side, 5); key.position.y += 7; key.intensity = 6; rim.position.copy(target).addScaledVector(side, -20).addScaledVector(d, 4); rim.position.y += 10; rim.intensity = 0.5; hemi.intensity = 0.55; S.environmentIntensity = 0.5; S.background = FOGC; S.fog = new THREE.FogExp2(FOGC, 0.028); }
  else { key.position.copy(target).addScaledVector(d, 14).addScaledVector(side, 13); key.position.y += 13; key.intensity = 3.6; rim.position.copy(target).addScaledVector(d, -16).addScaledVector(side, -12); rim.position.y += 9; rim.intensity = 2.2; hemi.intensity = 0.7; S.environmentIntensity = 0.8; S.background = MID; S.fog = null; }
  if (mode === 'sil') { S.background = PALE; S.fog = null; S.overrideMaterial = black; floor.visible = false; } R.render(S, cam); S.overrideMaterial = null; floor.visible = true;
}
interface View { yaw?: number; pitch?: number; dist?: number; fov?: number; at?: [number, number, number]; bone?: string; weapon?: number }
const place = (v: View, w: number, h: number) => { const t = v.weapon !== undefined ? boss.weapon!.localToWorld(new THREE.Vector3(0, v.weapon, 0)) : v.bone ? boss.bonePos(v.bone) : new THREE.Vector3(...(v.at ?? [0, 0.98, 0])).multiplyScalar(ORMUND_SCALE).applyAxisAngle(new THREE.Vector3(0, 1, 0), boss.yaw).add(boss.pos); const cam = new THREE.PerspectiveCamera(v.fov ?? 30, w / h, 0.05, 300), y = boss.yaw + ((v.yaw ?? 0) * Math.PI) / 180, e = ((v.pitch ?? 3) * Math.PI) / 180, d = v.dist ?? 11; cam.position.set(t.x + Math.sin(y) * Math.cos(e) * d, Math.max(0.12, t.y + Math.sin(e) * d), t.z + Math.cos(y) * Math.cos(e) * d); cam.lookAt(t); cam.updateMatrixWorld(); return { cam, t }; };
const cv = document.createElement('canvas'); const old = new THREE.Vector2();
const tile = (w: number, h: number, n: number, cols: number, each: (i: number) => { cam: THREE.PerspectiveCamera; t: THREE.Vector3; label?: string }) => { R.getSize(old); if (pipe) pipe.resize(w, h, 1); else R.setSize(w, h, false); cv.width = w * cols; cv.height = h * Math.ceil(n / cols); const cx = cv.getContext('2d')!; for (let i = 0; i < n; i++) { const { cam, t, label } = each(i); draw(cam, t); cx.drawImage(canvas, (i % cols) * w, Math.floor(i / cols) * h, w, h); if (label) { cx.fillStyle = mode === 'sil' ? '#333' : '#fff'; cx.font = '11px sans-serif'; cx.fillText(label, (i % cols) * w + 4, Math.floor(i / cols) * h + 12); } } if (pipe) pipe.resize(old.x, old.y, 1); else R.setSize(old.x, old.y, false); return cv.toDataURL('image/png'); };
const step = (n: number, dt = 1 / 60) => { for (let i = 0; i < n; i++) { boss.hp = Math.max(boss.hp, 1); game.update(dt); } };
const B = {
  THREE, game, boss, model, kit, lib, pipe, step, mode(m: Mode) { mode = m; }, clips: [...lib.clips.keys()], attacks: Object.keys(ORMUND_ATTACKS),
  /** back to the middle, at rest */
  reset(phase: 1 | 2 = 1) { boss.reset(); if (phase === 2) { boss.phase = 2; model.phase(2, 0); } p.teleport(new THREE.Vector3(-3.1, 0, 0.6), 0); (boss as any).setState('cine'); boss.cineGlow = phase === 2 ? 0.42 : 0.2; step(150); },
  hold(clip: string, t: number, settle = 30) { boss.anim.play({ clip, warp: [[0, t], [99, t]], blendIn: 0.05 }); step(settle); },
  look(views: View[], w = 420, h = 520, cols = views.length) { return tile(w, h, views.length, cols, i => place(views[i], w, h)); },
  /** consecutive frames of an attack id or a clip, several angles */
  sheet(o: { id?: string; clip?: string; vel?: number; frames?: number; every?: number; views?: View[]; w?: number; h?: number; pre?: number; speed?: number }) {
    const n = o.frames ?? 12, ev = o.every ?? 8, vs = o.views ?? [{ yaw: 0 }, { yaw: 90 }], w = o.w ?? 200, h = o.h ?? 240; if (o.id) { boss.perform(o.id); } else if (o.clip) { const c = lib.get(o.clip), k = o.speed ?? 0.6; boss.anim.play({ clip: o.clip, warp: [[0, 0], [c.dur / k, c.dur]], blendIn: 0.25 }); }
    if (o.vel) { boss.anim.stop(0.1); (boss as any).think = () => { (boss as any).want.set(0, 0, o.vel); }; } step(o.pre ?? 0); const im: { v: number; k: number }[] = []; for (let k = 0; k < n; k++) for (let v = 0; v < vs.length; v++) im.push({ v, k }); let last = 0;
    const shots: string[] = []; void shots; R.getSize(old); if (pipe) pipe.resize(w, h, 1); else R.setSize(w, h, false); cv.width = w * n; cv.height = h * vs.length; const cx = cv.getContext('2d')!; for (const { v, k } of im) { if (k !== last) { step(ev); last = k; } const { cam, t } = place(vs[v], w, h); draw(cam, t); cx.drawImage(canvas, k * w, v * h, w, h); cx.fillStyle = mode === 'sil' ? '#333' : '#fff'; cx.font = '11px sans-serif'; cx.fillText(`${v === 0 ? o.id ?? o.clip ?? '' : ''} ${((k * ev) / 60).toFixed(2)}`, k * w + 3, v * h + 12); } if (pipe) pipe.resize(old.x, old.y, 1); else R.setSize(old.x, old.y, false); if (o.vel) delete (boss as any).think; return cv.toDataURL('image/png');
  },
  info: () => ({ calls: R.info.render.calls, tris: R.info.render.triangles, tex: R.info.memory.textures }),
};
(window as any).B = B; B.reset(); if (pipe) await (pipe as any).warm?.();
if (q.has('play')) { const ids = B.attacks; let i = 0, last = performance.now(), a = 0; const loop = (t: number) => { const dt = Math.min(0.05, (t - last) / 1000); last = t; if (!boss.anim.act) { boss.perform(ids[i++ % ids.length]); } game.update(dt); a += dt * 0.2; const { cam, t: tg } = place({ yaw: a * 57, dist: 12 }, W, H); draw(cam, tg); requestAnimationFrame(loop); }; requestAnimationFrame(loop); }
document.title = 'ready';
