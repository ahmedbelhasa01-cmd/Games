// Dev-only: the render pipeline on a stand-in (default) or on the real level (?world). window.V drives it from Playwright.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { ClipLibrary } from '../anim/clips';
import { Physics } from '../world/physics';
import { Input } from '../core/input';
import { Game } from '../game/game';
import { Player } from '../actors/player';
import { Foe } from '../actors/foe';
import { FOES } from '../actors/foes';
import { dressModel } from '../actors/model';
import { greySword } from './greybox';
import { RenderPipeline } from '../render/pipeline';
import { flat, LOOKS } from '../render/moods';
import type { MoodId } from '../game/contracts';
import type { Quality } from '../core/settings';
const q = new URLSearchParams(location.search); const W = +(q.get('w') ?? 1280), H = +(q.get('h') ?? 720);
const canvas = document.createElement('canvas'); document.body.append(canvas); canvas.width = W; canvas.height = H;
const base = '/'; const lib = new ClipLibrary(); const [, ph, g] = await Promise.all([lib.load(base + 'anim/'), Physics.create(), new GLTFLoader().loadAsync(base + 'models/ranger.glb')]);
const input = new Input(canvas); const game = new Game(ph, lib, input); game.input.script = {};
const mk = (tint?: number) => { const m = dressModel(g.scene, lib); if (tint !== undefined) for (const x of m.meshes) { const mt = (x.material as THREE.MeshStandardMaterial).clone(); mt.color.setHex(tint); x.material = mt; } return m; };
const p = (game.player = new Player(game, lib, { name: 'You', team: 'player', model: mk(), hp: 100, poise: 30 })); p.equip('sword', greySword()); p.use('sword');
const pipe = new RenderPipeline(canvas, game.scene, game.cam.cam, { quality: (q.get('q') as Quality) ?? 'high', preserve: true, lite: q.has('lite'), temporal: !q.has('notaa'), mood: (q.get('mood') as MoodId) ?? 'dusk' }); pipe.resize(W, H, 1); pipe.focus = p.pos;
if (q.has('world')) { const { buildWorld } = await import('../world/level'); const w = await buildWorld(game, pipe); (window as any).W = w; w.vigil.light(true, true); } else (await import('./standin')).standin(game.scene, ph, pipe);
game.cam.cam.aspect = W / H; const foe = (id: string, x: number, y: number, z: number, yaw: number, tint = 0x9a9a92) => { const d = FOES[id]; const f = new Foe(game, lib, { name: d.name, team: 'foe', model: mk(tint), scale: d.scale, radius: d.radius, hp: d.hp, poise: d.poise, mass: d.mass }, d); f.setWeapon(greySword()); game.foes.push(f); f.spawn(new THREE.Vector3(x, y, z), yaw); return f; };
const at = (x: number, y: number, z: number, yaw: number, pitch = 0.16) => { p.teleport(new THREE.Vector3(x, y, z), yaw); game.cam.snap(yaw, pitch); };
const sheet = new THREE.PerspectiveCamera(52, W / H, 0.08, 420); let time = 0;
const V = { THREE, pipe, game, foe, at,
  step(n: number, s: any = {}) { game.input.script = s; for (let i = 0; i < n; i++) { game.update(1 / 60); time += 1 / 60; } return p.pos.toArray(); },
  frame(n = 1, dt = 1 / 60) { for (let i = 0; i < n; i++) { time += dt; pipe.render(dt, time); } return canvas.toDataURL('image/png'); },
  play(n: number, s: any = {}) { for (let i = 0; i < n; i++) { V.step(1, s); pipe.render(1 / 60, time); } return canvas.toDataURL('image/png'); },
  from(pos: number[], to: number[], fov = 52) { sheet.fov = fov; sheet.position.fromArray(pos); sheet.lookAt(to[0], to[1], to[2]); sheet.updateProjectionMatrix(); sheet.updateMatrixWorld(); pipe.renderFrom(sheet); return canvas.toDataURL('image/png'); },
  mood(m: MoodId, s = 0) { pipe.setMood(m, s); }, time: () => time,
  look(m: MoodId, o: any) { Object.assign(LOOKS[m], o); (pipe as any).b = flat(LOOKS[m]); (pipe as any).mood = 'x'; pipe.setMood(m, 0); },
};
(window as any).V = V; at(0, 0, -4.5, 0); V.step(30); await pipe.warm();
if (q.has('play')) { canvas.onclick = () => input.capture(); game.input.script = null as any; let last = performance.now(); const loop = (t: number) => { const dt = Math.min(0.05, (t - last) / 1000); last = t; game.update(dt); time += dt; pipe.render(dt, time); requestAnimationFrame(loop); }; requestAnimationFrame(loop); }
document.title = 'ready';
