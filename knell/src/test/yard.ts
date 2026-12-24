// Dev-only grey-box yard with a scripted, fixed-step test API on window.T
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { ClipLibrary } from '../anim/clips';
import { Physics } from '../world/physics';
import { Input, type ScriptInput } from '../core/input';
import { Game } from '../game/game';
import { Player } from '../actors/player';
import { Foe } from '../actors/foe';
import { FOES } from '../actors/foes';
import { dressModel } from '../actors/model';
import { greybox, greySword } from './greybox';
import { HitDebug } from '../combat/debug';
import { TestApi } from './api';
const q = new URLSearchParams(location.search); const W = +(q.get('w') ?? 1280), H = +(q.get('h') ?? 720);
const R = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); R.setSize(W, H); R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap; R.toneMapping = THREE.ACESFilmicToneMapping; document.body.append(R.domElement); document.body.style.margin = '0';
const lib = new ClipLibrary(); const [, ph, g] = await Promise.all([lib.load('./anim/'), Physics.create(), new GLTFLoader().loadAsync('./models/ranger.glb')]);
const input = new Input(R.domElement); const game = new Game(ph, lib, input); greybox(game.scene, ph);
const mk = (tint?: number) => { const m = dressModel(g.scene, lib); if (tint !== undefined) for (const x of m.meshes) { const mt = (x.material as THREE.MeshStandardMaterial).clone(); mt.color.setHex(tint); x.material = mt; } return m; };
const p = (game.player = new Player(game, lib, { name: 'You', team: 'player', model: mk(), hp: 100, poise: 30 })); p.equip('sword', greySword()); p.use('sword'); p.teleport(new THREE.Vector3(0, 0, 4), Math.PI);
const dbg = new HitDebug(game); game.systems.push(dbg);
const spawn = (id: string, x: number, z: number, yaw = 0) => { const d = FOES[id]; const f = new Foe(game, lib, { name: d.name, team: 'foe', model: mk(0xff9080), scale: d.scale, radius: d.radius, hp: d.hp, poise: d.poise, mass: d.mass }, d); if (d.weapon) f.setWeapon(greySword()); game.foes.push(f); f.spawn(new THREE.Vector3(x, 0, z), yaw); return f; };
game.cam.cam.aspect = W / H; game.cam.snap(Math.PI);
const render = () => { dbg.update(); R.render(game.scene, game.cam.cam); };
const api = new TestApi(game, R, render, { spawn, dbg }); (window as any).T = api;
if (q.has('play')) { spawn('mourner', 0, -6); R.domElement.onclick = () => input.capture(); addEventListener('keydown', e => e.code === 'F3' && dbg.toggle()); let last = performance.now(); const loop = (t: number) => { let dt = Math.min(0.05, (t - last) / 1000); last = t; while (dt > 1e-4) { const s = Math.min(dt, 1 / 50); game.update(s); dt -= s; } render(); requestAnimationFrame(loop); }; requestAnimationFrame(loop); }
void (0 as unknown as ScriptInput); document.title = 'ready';
