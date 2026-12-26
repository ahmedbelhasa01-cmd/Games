// Dev page for the interface: the grey-box yard (or a painted backdrop) behind the real UI.
// ?state=<name> forces a state, ?bg=yard|title|fog|dark, ?play drives it in real time. From the console or Playwright: UI.set('boss').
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
import { greybox, greySword } from './greybox';
import { createUi } from '../ui/ui';
import { paintBackdrop, type Backdrop } from './backdrop';
import type { AudioApi, VoiceLine } from '../game/contracts';
const q = new URLSearchParams(location.search); const host = document.getElementById('game')!; const bg = q.get('bg') ?? 'yard';
const R = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); R.setSize(innerWidth, innerHeight, false); R.shadowMap.enabled = true; R.toneMapping = THREE.ACESFilmicToneMapping; host.append(R.domElement);
const lib = new ClipLibrary(); const ph = await Physics.create(); const input = new Input(R.domElement); const game = new Game(ph, lib, input);
const calls: string[] = []; const log = (s: string) => () => { calls.push(s); };
const audio = { ui: (k: string) => calls.push('sound:' + k), unlock: async () => { calls.push('unlock'); } } as unknown as AudioApi;
let cost = 300; const ui = createUi(game, document.body, {
  start: () => { calls.push('start'); ui.title(false); ui.hud(true); game.paused = false; }, resume: () => { calls.push('resume'); game.paused = false; }, quit: () => { calls.push('quit'); ui.hud(false); ui.title(true); }, leaveRest: log('leaveRest'),
  levelUp: s => { calls.push('levelUp:' + s); const p = game.player; if (p.obols < cost) return false; p.obols -= cost; p.stats[s]++; cost = Math.round(cost * 1.18); if (s === 'vigor') p.hp = p.maxHp += 12; if (s === 'endurance') p.maxStamina += 8; return true; }, levelCost: () => cost,
}, audio);
ui.loading(0.3);
const [, g] = await Promise.all([lib.load('/anim/'), new GLTFLoader().loadAsync('/models/ranger.glb')]); greybox(game.scene, ph);
const mk = (tint?: number) => { const m = dressModel(g.scene, lib); if (tint !== undefined) for (const x of m.meshes) { const mt = (x.material as THREE.MeshStandardMaterial).clone(); mt.color.setHex(tint); x.material = mt; } return m; };
const p = (game.player = new Player(game, lib, { name: 'You', team: 'player', model: mk(), hp: 100, poise: 30 })); p.equip('sword', greySword()); p.use('sword'); p.teleport(new THREE.Vector3(0, 0, 4), Math.PI);
const spawn = (id: string, x: number, z: number, yaw = 0) => { const d = FOES[id]; const f = new Foe(game, lib, { name: d.name, team: 'foe', model: mk(0x8a9092), scale: d.scale, radius: d.radius, hp: d.hp, poise: d.poise, mass: d.mass }, d); if (d.weapon) f.setWeapon(greySword()); game.foes.push(f); f.spawn(new THREE.Vector3(x, 0, z), yaw); return f; };
const tone = { yard: 0x9aa3a6, fog: 0xdcd7c6, dark: 0x15191b, title: 0x9aa3a6 }[bg] ?? 0x9aa3a6; game.scene.background = new THREE.Color(tone); game.scene.fog = new THREE.Fog(tone, bg === 'yard' ? 14 : 5, bg === 'dark' ? 26 : 40);
if (q.has('paint')) { const c = paintBackdrop(q.get('paint') as Backdrop, innerWidth, innerHeight); host.append(c); }
game.systems.push(ui); game.cam.cam.aspect = innerWidth / innerHeight; game.cam.snap(Math.PI); addEventListener('resize', () => { R.setSize(innerWidth, innerHeight, false); game.cam.cam.aspect = innerWidth / innerHeight; });
const render = () => R.render(game.scene, game.cam.cam); const step = (n = 1) => { for (let i = 0; i < n; i++) { game.update(1 / 60); if (q.has('tick')) ui.tick(1 / 60); } render(); };
const LINE = (who: 'narrator' | 'ormund', ja: string, en: string): VoiceLine => ({ id: 'x', who, ja, en, dur: 60 });
const near = { id: 'v', pos: new THREE.Vector3(0, 0, 4), radius: 3, prompt: 'Kneel at the Vigil', enabled: () => vigil, use: () => {} }; let vigil = false; game.interactables.push(near);
const hurt = (f: Foe, dmg: number) => { f.hp -= dmg; game.bus.emit('hit', { attacker: p, target: f, dmg, pos: f.pos.clone(), dir: new THREE.Vector3(0, 0, 1), limb: 'torso', kind: 'slash', heavy: false, blocked: false, killed: false, broke: false, surface: 'flesh', attack: { id: 'x' } } as any); };
let bossHp = 1; const states: Record<string, () => void> = {
  loading: () => ui.loading(0.62), title: () => ui.title(true), options: () => { ui.title(true); key('ArrowDown'); key('Enter'); }, controls: () => { ui.title(true); key('ArrowDown', 2); key('Enter'); }, credits: () => { ui.title(true); key('ArrowDown', 3); key('Enter'); },
  pause: () => { ui.hud(true); game.paused = true; ui.pause(true); }, leave: () => { states.pause(); key('ArrowUp'); key('Enter'); }, rest: () => { p.obols = 1284; ui.hud(true); ui.rest(true); }, poor: () => { p.obols = 120; ui.hud(true); ui.rest(true); key('ArrowDown'); },
  hud: () => { p.obols = 1284; ui.hud(true); }, hint: () => { ui.hud(true); step(130); }, prompt: () => { ui.hud(true); vigil = true; step(20); },
  fight: () => { p.obols = 1284; ui.hud(true); const a = spawn('mourner', -0.4, 0.6), b = spawn('mourner', 2.2, -1.4); for (const f of [a, b]) f.frozen = true; step(20); p.hp = 74; p.stamina = 38; step(30); p.lock = a; hurt(a, 18); hurt(b, 44); step(8); hurt(a, 21); p.hp = 46; game.bus.emit('obols', { amount: 60, total: 1344, pos: null }); p.obols = 1344; step(16); },
  danger: () => { ui.hud(true); p.hp = 90; step(4); p.hp = 19; p.flasks = 0; p.stamina = -5; game.bus.emit('exhausted', { who: p }); step(14); },
  boss: () => { ui.hud(true); const f = spawn('mourner', 0, -0.5); f.frozen = true; f.maxHp = f.hp = 1400; game.bus.emit('bossStart', { boss: f }); ui.bossBar({ name: 'Ormund, the Bell-Worn', sub: 'Ringer of Saltreach', hp: () => f.hp, max: 1400 }); p.lock = f; step(130); hurt(f, 128); step(20); hurt(f, 92); step(8); },
  boss2: () => { states.boss(); const f = game.foes[game.foes.length - 1] as Foe; hurt(f, 520); game.bus.emit('bossPhase', { boss: f, phase: 2 }); step(30); hurt(f, 64); step(10); ui.subtitle(LINE('ormund', '鐘は、まだ鳴っている。', 'The bell is still ringing.')); },
  death: () => { ui.hud(true); ui.banner('death'); }, victory: () => { ui.hud(true); ui.banner('victory'); }, vigil: () => { ui.hud(true); ui.banner('vigil'); }, recovered: () => { ui.hud(true); ui.banner('recovered'); },
  area: () => { ui.hud(true); ui.area('The Processional'); }, toast: () => { ui.hud(true); ui.toast({ title: "Sexton's Sword", sub: 'A gravedigger’s arming sword. Quick, honest, forgiving.' }); }, toast2: () => { ui.hud(true); ui.toast({ title: 'The gate stands open' }); },
  subs: () => ui.subtitle(LINE('narrator', '名を、オルムント。鐘をこうべに戴き、いまも独り、潮の刻を数えている。', 'Ormund was he named. He bears the bell upon his head, and yet, alone, he counts the hours of the tide.')), skip: () => { states.subs(); ui.skipHint(true, 0.55); },
  promptsubs: () => { states.prompt(); states.subs(); },
};
const key = (code: string, n = 1) => { for (let i = 0; i < n; i++) dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true })); };
if (q.has('pad')) Object.defineProperty(input, 'device', { value: 'pad', writable: true }); const set = (s: string) => { ui.loading(1, true); states[s]?.(); render(); }; void bossHp;
(window as any).UI = { ui, game, set, step, calls, key, spawn, hurt, states: Object.keys(states), render, settings: (await import('../core/settings')).settings, controls: (await import('../ui/text')).CONTROLS };
input.script = q.has('play') ? null : {}; step(1); if (q.get('state')) set(q.get('state')!); else if (!q.has('play')) ui.loading(1, true);
if (q.has('play')) { ui.loading(1, true); game.paused = true; ui.title(true); input.onUnlock = () => { if (!ui.menuOpen) { game.paused = true; ui.pause(true); } }; let last = performance.now(); const loop = (t: number) => { const dt = Math.min(0.05, (t - last) / 1000); last = t; game.update(dt); if (!ui.menuOpen && input.take('pause')) { game.paused = true; ui.pause(true); } render(); requestAnimationFrame(loop); }; requestAnimationFrame(loop); }
document.title = 'ready';
