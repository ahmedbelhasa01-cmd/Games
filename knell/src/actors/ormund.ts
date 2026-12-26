import { Vector3 } from 'three';
import { Actor, type ActorOpts } from './actor';
import type { Game } from '../game/game';
import type { ClipLibrary } from '../anim/clips';
import type { AttackDef, HitInfo, HitVolume } from '../combat/types';
import type { HurtDef } from '../combat/hit';
import type { BossModel } from '../game/contracts';
import { angleDiff, clamp, clamp01, damp, distXZ, smooth, turnToward, yawOf, yawVec } from '../core/math';

const A = (d: Omit<AttackDef, 'stam'>): AttackDef => ({ stam: 0, ...d });
/** All times are game seconds. `active[0].t0` (or the first fx) is the end of the tell: never shorter than 0.55 s. Each wind-up has its own silhouette. */
export const ORMUND_ATTACKS: Record<string, AttackDef> = Object.fromEntries([
  // maul raised dead vertical over the bell
  A({ id: 'or_slam', spec: { clip: 'th_v', warp: [[0, 0.02], [0.6, 0.42], [0.95, 0.53], [1.09, 0.64], [1.27, 0.81], [1.95, 1.06], [2.5, 1.45], [2.95, 1.76]], blendIn: 0.3, lean: [[0, 0], [0.8, -0.16], [1.27, 0.12], [1.9, 0.08], [2.9, 0]] }, active: [{ t0: 1.07, t1: 1.27 }], dmg: 40, poise: 60, kind: 'blunt', heavy: true, react: 'down', cancel: 2.35, exit: 2.9, move: [[0.85, 1.24, 0.7]], stop: 0.35, track: [[0.95, 2.1], [1.08, 0.5]], hitstop: 0.12, shake: 0.6, fx: [{ t: 1.27, kind: 'slam', r: 2, burst: { r: 1.8, dmg: 24 }, shake: 0.6 }, { t: 1.28, kind: 'fire', r: 1.6, burn: { r: 1.5, life: 5 }, shake: 0, only2: true }] }),
  // maul drawn level behind the right shoulder
  A({ id: 'or_sweep', spec: { low: [[0, 0], [0.62, 0], [0.9, 1], [1.1, 1], [1.6, 0.35], [2.4, 0]], lowY: 0.42, clip: 'th_h', warp: [[0, 0.02], [0.55, 0.33], [0.84, 0.43], [1.05, 0.69], [1.5, 1.0], [2.1, 1.38], [2.45, 1.6]], blendIn: 0.3, lean: [[0, 0], [0.75, -0.08], [1.05, 0.12], [1.6, 0.05], [2.4, 0]], twist: [[0, 0], [0.75, -0.22], [1.05, 0.12], [1.4, 0.2], [2.4, 0]] }, active: [{ t0: 0.87, t1: 1.05 }], dmg: 34, poise: 45, kind: 'blunt', heavy: true, react: 'heavy', cancel: 1.45, exit: 2.4, next: 'or_sweep2', move: [[0.6, 1.02, 0.45]], stop: 0.3, track: [[0.78, 2.4], [0.9, 0.6]], hitstop: 0.1, shake: 0.5 }),
  A({ id: 'or_sweep2', spec: { low: [[0, 0], [0.56, 0], [0.8, 0.9], [1.1, 0.8], [1.6, 0.4], [2.3, 0]], lowY: 0.4, clip: 'chop', warp: [[0, 0.22], [0.5, 0.7], [0.74, 0.95], [0.95, 1.33], [1.5, 1.52], [2.3, 1.58]], blendIn: 0.32, lift: [[0, 0], [0.74, 0], [0.95, -0.06], [2.3, 0]], lean: [[0, 0], [0.66, -0.12], [0.95, 0.2], [1.5, 0.12], [2.3, 0]], twist: [[0, 0], [0.6, -0.14], [0.95, 0.2], [1.4, 0.24], [2.3, 0]] }, active: [{ t0: 0.77, t1: 0.95 }], dmg: 36, poise: 48, kind: 'blunt', heavy: true, react: 'heavy', cancel: 1.75, exit: 2.3, move: [[0.55, 0.92, 0.6]], stop: 0.3, track: [[0.66, 2.4], [0.78, 0.6]], hitstop: 0.11, shake: 0.55, fx: [{ t: 0.96, kind: 'fire', r: 1.4, burn: { r: 1.3, life: 4.5 }, shake: 0, only2: true }] }),
  // leans right back, maul on the shoulder, and waits
  A({ id: 'or_delay', spec: { low: [[0, 0], [1.5, 0], [1.72, 0.7], [2.0, 0.9], [2.5, 0.6], [3.1, 0]], lowY: 0.22, clip: 'chop', warp: [[0, 0], [0.62, 0.74], [1.55, 0.92], [1.66, 1.0], [1.82, 1.33], [2.4, 1.52], [3.1, 1.58]], blendIn: 0.32, lift: [[0, 0], [0.7, -0.05], [1.5, -0.1], [1.82, -0.07], [3.1, 0]], lean: [[0, 0], [0.7, -0.26], [1.5, -0.34], [1.82, 0.24], [2.4, 0.14], [3.1, 0]], twist: [[0, 0], [0.8, -0.3], [1.52, -0.42], [1.82, 0.22], [2.3, 0.26], [3.1, 0]] }, active: [{ t0: 1.63, t1: 1.82 }], dmg: 46, poise: 60, kind: 'blunt', heavy: true, react: 'down', cancel: 2.55, exit: 3.0, move: [[1.45, 1.8, 0.9]], stop: 0.3, track: [[1.5, 1.7], [1.64, 0.5]], hitstop: 0.13, shake: 0.6, fx: [{ t: 1.83, kind: 'slam', r: 1.6, burst: { r: 1.3, dmg: 18, react: 'heavy' }, shake: 0.45 }, { t: 1.84, kind: 'fire', r: 1.6, burn: { r: 1.5, life: 5 }, shake: 0, only2: true }] }),
  // deep crouch, then the whole tower of him leaves the ground
  A({ id: 'or_leap', spec: { clip: 'jump_atk', warp: [[0, 0.16], [0.5, 0.42], [0.66, 0.56], [0.82, 0.68], [1.16, 0.95], [1.36, 1.1], [1.55, 1.34], [2.2, 1.55], [3.0, 2.2]], blendIn: 0.28, lift: [[0, 0], [0.45, -0.12], [0.66, 0], [3, 0]], lean: [[0, 0], [0.45, 0.16], [0.7, 0], [3, 0]] }, active: [{ t0: 1.34, t1: 1.55 }], dmg: 42, poise: 70, kind: 'blunt', heavy: true, react: 'down', cancel: 2.4, exit: 3.0, leap: [0.64, 1.5, 11, 2.3], stop: 0.9, track: [[0.7, 3.2], [1.2, 0.8]], hitstop: 0.12, shake: 0.7, fx: [{ t: 1.55, kind: 'slam', r: 3, burst: { r: 2.7, dmg: 30 }, shake: 0.85 }, { t: 2.06, kind: 'fire', r: 1.6, wave: { speed: 8.5, maxR: 11, width: 0.8, dmg: 22, fire: true }, shake: 0.4, only2: true }] }),
  // both arms thrown up, the bell rings, then fists and maul into the stone
  A({ id: 'or_toll', spec: { slide: [[0, 0], [0.4, 0], [0.9, 0.42], [1.7, 0.42], [2.5, 0]], clip: 'ground_pound', warp: [[0, 0.06], [0.6, 0.34], [1.18, 0.45], [1.38, 0.64], [1.75, 0.8], [2.3, 0.92], [2.75, 1.0]], blendIn: 0.32 }, active: [], dmg: 30, poise: 60, kind: 'shock', heavy: true, react: 'down', cancel: 2.4, exit: 2.75, track: [[1.0, 1.6]], offFree: [[0, 2.5]], fx: [{ t: 1.38, kind: 'toll', r: 3.4, at: 'feet', burst: { r: 3.3, dmg: 30 }, wave: { speed: 8.5, maxR: 16, width: 1, dmg: 24 }, shake: 0.9 }] }),
  // coiled low, maul dragged round behind the hip; second pass comes back late to catch the roll
  A({ id: 'or_spin', spec: { low: [[0, 0], [0.45, 0.45], [0.78, 1], [1.05, 1], [1.4, 0.5], [1.9, 0]], lowY: 0.28, clip: 'th_h', warp: [[0, 0.02], [0.5, 0.36], [0.74, 0.43], [0.94, 0.69], [1.25, 1.0], [1.9, 1.5]], blendIn: 0.3, lift: [[0, 0], [0.5, -0.2], [0.94, -0.2], [1.4, -0.1], [1.9, 0]], lean: [[0, 0], [0.5, 0.3], [0.94, 0.3], [1.3, 0.16], [1.9, 0]], twist: [[0, 0], [0.5, -0.55], [0.74, -0.6], [0.94, 0.2], [1.3, 0.3], [1.9, 0]] }, active: [{ t0: 0.76, t1: 0.94 }], dmg: 30, poise: 40, kind: 'blunt', heavy: true, react: 'heavy', cancel: 1.16, exit: 1.8, next: 'or_spin2', track: [[0.66, 3.6], [0.78, 1]], stop: 0.3, hitstop: 0.09, shake: 0.45 }),
  A({ id: 'or_spin2', spec: { low: [[0, 0.3], [0.4, 0.4], [0.66, 1], [0.84, 1], [1.2, 0.2], [2.4, 0]], lowY: 0.32, clip: 'sw2', warp: [[0, 0.04], [0.45, 0.165], [0.64, 0.215], [0.84, 0.36], [1.35, 0.5], [2.0, 1.1], [2.4, 1.47]], blendIn: 0.32, lean: [[0, 0.1], [0.6, 0.1], [1.2, 0], [2.4, 0]], twist: [[0, 0.2], [0.6, 0.35], [0.84, -0.2], [1.4, -0.1], [2.4, 0]] }, active: [{ t0: 0.63, t1: 0.83 }], dmg: 34, poise: 45, kind: 'blunt', heavy: true, react: 'heavy', cancel: 1.8, exit: 2.3, move: [[0.4, 0.8, 0.5]], stop: 0.3, track: [[0.55, 3.4], [0.66, 0.8]], hitstop: 0.1, shake: 0.5 }),
  // knee up to the chest, then the foot comes down: for anyone living between his feet
  A({ id: 'or_kick', spec: { clip: 'kick_breach', warp: [[0, 0.1], [0.42, 0.5], [0.58, 0.68], [0.74, 0.86], [0.92, 1.07], [1.35, 1.2], [1.8, 1.6]], blendIn: 0.24, lift: [[0, 0], [0.8, 0], [0.94, -0.04], [1.8, 0]] }, active: [], dmg: 26, poise: 60, kind: 'blunt', heavy: true, react: 'heavy', cancel: 1.45, exit: 1.75, track: [[0.55, 2.6]], hitstop: 0.09, shake: 0.45, fx: [{ t: 0.92, kind: 'stomp', r: 1.8, at: 'foot_r', burst: { r: 1.6, dmg: 26, react: 'heavy' }, shake: 0.55 }] }),
  // ---- second phase
  A({ id: 'or_fire1', spec: { low: [[0, 0], [0.5, 0], [0.74, 1], [0.98, 1], [1.4, 0.4], [1.8, 0]], lowY: 0.42, clip: 'th_h', warp: [[0, 0.02], [0.45, 0.33], [0.68, 0.43], [0.87, 0.69], [1.1, 0.92], [1.8, 1.45]], blendIn: 0.28, twist: [[0, 0], [0.6, -0.26], [0.87, 0.14], [1.2, 0.2], [1.8, 0]] }, active: [{ t0: 0.7, t1: 0.87 }], dmg: 32, poise: 44, kind: 'fire', heavy: true, react: 'heavy', cancel: 1.0, exit: 1.7, next: 'or_fire2', move: [[0.45, 0.84, 0.8]], stop: 0.3, track: [[0.62, 2.8], [0.72, 0.6]], hitstop: 0.09, shake: 0.45, fx: [{ t: 0.8, kind: 'fire', r: 1.3, burn: { r: 1.2, life: 4 }, shake: 0 }] }),
  A({ id: 'or_fire2', spec: { low: [[0, 0.2], [0.35, 0.2], [0.6, 1], [0.78, 1], [1.15, 0.2], [1.9, 0]], lowY: 0.42, clip: 'sw2', warp: [[0, 0.04], [0.42, 0.165], [0.58, 0.215], [0.77, 0.36], [1.08, 0.5], [1.9, 1.35]], blendIn: 0.3, twist: [[0, 0.2], [0.5, 0.36], [0.77, -0.2], [1.1, -0.1], [1.9, 0]] }, active: [{ t0: 0.57, t1: 0.76 }], dmg: 32, poise: 44, kind: 'fire', heavy: true, react: 'heavy', cancel: 0.96, exit: 1.8, next: 'or_fire3', move: [[0.35, 0.74, 0.8]], stop: 0.3, track: [[0.5, 2.8], [0.6, 0.6]], hitstop: 0.09, shake: 0.45, fx: [{ t: 0.7, kind: 'fire', r: 1.3, burn: { r: 1.2, life: 4 }, shake: 0 }] }),
  A({ id: 'or_fire3', spec: { clip: 'th_v', warp: [[0, 0.1], [0.5, 0.42], [0.82, 0.53], [0.93, 0.64], [1.1, 0.81], [1.85, 1.06], [2.8, 1.65]], blendIn: 0.3, lean: [[0, 0], [0.7, -0.16], [1.1, 0.14], [1.9, 0.08], [2.8, 0]] }, active: [{ t0: 0.91, t1: 1.1 }], dmg: 42, poise: 60, kind: 'fire', heavy: true, react: 'down', cancel: 2.3, exit: 2.8, move: [[0.7, 1.07, 0.8]], stop: 0.35, track: [[0.8, 2.2], [0.94, 0.5]], hitstop: 0.12, shake: 0.6, fx: [{ t: 1.1, kind: 'slam', r: 2.2, burst: { r: 1.9, dmg: 24 }, burn: { r: 1.8, life: 6 }, shake: 0.8 }, { t: 1.62, kind: 'fire', r: 1.6, wave: { speed: 9, maxR: 13, width: 0.8, dmg: 22, fire: true }, shake: 0.4 }] }),
  // one arm to the sky: embers fall where you stand
  A({ id: 'or_rain', spec: { clip: 'power_burst', warp: [[0, 0.1], [0.7, 0.85], [2.3, 1.45], [2.8, 2.0], [3.3, 2.6], [3.8, 3.2]], blendIn: 0.32, lift: [[0, 0], [0.6, 0], [0.95, -0.03], [1.25, 0.012], [1.5, -0.022], [1.8, 0.012], [2.05, -0.022], [2.35, 0.012], [2.8, 0]], lean: [[0, 0], [0.55, -0.06], [0.95, -0.14], [1.25, -0.04], [1.5, -0.12], [1.8, -0.03], [2.05, -0.11], [2.35, -0.02], [2.8, 0]], twist: [[0, 0], [0.6, 0.05], [1.25, -0.06], [1.8, 0.06], [2.35, -0.04], [2.9, 0]] }, active: [], dmg: 20, poise: 10, kind: 'fire', cancel: 3.2, exit: 3.7, track: [[2.3, 1]], offFree: [[0, 3.7]], fx: [{ t: 0.85, kind: 'toll', r: 0.1, at: 'feet', shake: 0.5 }] }),
  // three strikes, three tempos
  A({ id: 'or_rings', spec: { slide: [[0, 0], [0.4, 0], [0.85, 0.42], [1.5, 0.42]], clip: 'ground_pound', warp: [[0, 0.06], [0.55, 0.34], [1.05, 0.45], [1.24, 0.64], [1.5, 0.78]], blendIn: 0.32 }, active: [], dmg: 28, poise: 60, kind: 'shock', heavy: true, react: 'down', cancel: 1.42, exit: 1.5, next: 'or_rings2', track: [[1.0, 1.6]], offFree: [[0, 1.5]], fx: [{ t: 1.24, kind: 'toll', r: 3.2, at: 'feet', burst: { r: 3.1, dmg: 28 }, wave: { speed: 8.5, maxR: 17, width: 1, dmg: 22, fire: true }, shake: 0.8 }] }),
  A({ id: 'or_rings2', spec: { slide: [[0, 0.42], [0.85, 0.42]], clip: 'ground_pound', warp: [[0, 0.24], [0.3, 0.42], [0.42, 0.47], [0.58, 0.64], [0.85, 0.78]], blendIn: 0.24 }, active: [], dmg: 28, poise: 60, kind: 'shock', heavy: true, react: 'down', cancel: 0.8, exit: 0.85, next: 'or_rings3', offFree: [[0, 0.85]], fx: [{ t: 0.58, kind: 'toll', r: 3.2, at: 'feet', burst: { r: 3.1, dmg: 28 }, wave: { speed: 8.5, maxR: 17, width: 1, dmg: 22, fire: true }, shake: 0.8 }] }),
  A({ id: 'or_rings3', spec: { slide: [[0, 0.42], [1.7, 0.42], [2.5, 0]], clip: 'ground_pound', warp: [[0, 0.24], [0.35, 0.4], [1.0, 0.47], [1.18, 0.64], [1.6, 0.8], [2.3, 0.92], [2.8, 1.0]], blendIn: 0.24 }, active: [], dmg: 28, poise: 60, kind: 'shock', heavy: true, react: 'down', cancel: 2.6, exit: 2.8, track: [[0.9, 1.6]], offFree: [[0, 2.6]], fx: [{ t: 1.18, kind: 'toll', r: 3.6, at: 'feet', burst: { r: 3.4, dmg: 32 }, wave: { speed: 11, maxR: 18, width: 1.1, dmg: 26, fire: true }, shake: 1 }] }),
].map(d => [d.id, d]));

interface Move { id: string; min: number; max: number; w: number; w2: number; cd: number; /** widest bearing it may start from */ arc: number; chain?: number; rest: [number, number] }
const MOVES: Move[] = [
  { id: 'or_slam', min: 0.4, max: 4.0, w: 3, w2: 1.6, cd: 4, arc: 0.6, rest: [0.5, 1.0] },
  { id: 'or_sweep', min: 0, max: 3.6, w: 3, w2: 1.2, cd: 3, arc: 1.0, chain: 0.6, rest: [0.5, 1.0] },
  { id: 'or_delay', min: 0.5, max: 4.4, w: 1.8, w2: 1.8, cd: 9, arc: 0.6, rest: [0.6, 1.1] },
  { id: 'or_leap', min: 6, max: 14, w: 3.2, w2: 3.2, cd: 8, arc: 0.5, rest: [0.5, 0.9] },
  { id: 'or_toll', min: 0, max: 8, w: 1.5, w2: 0, cd: 14, arc: 3.2, rest: [0.6, 1.1] },
  { id: 'or_spin', min: 0, max: 3.2, w: 2, w2: 1.8, cd: 8, arc: 3.2, chain: 1, rest: [0.5, 1.0] },
  { id: 'or_kick', min: 0, max: 1.1, w: 2.6, w2: 2, cd: 6, arc: 0.9, rest: [0.4, 0.8] },
  { id: 'or_fire1', min: 0, max: 4.6, w: 0, w2: 3.4, cd: 7, arc: 0.8, chain: 1, rest: [0.6, 1.0] },
  { id: 'or_rain', min: 1.6, max: 18, w: 0, w2: 1.8, cd: 22, arc: 3.2, rest: [0.2, 0.5] },
  { id: 'or_rings', min: 0, max: 10, w: 0, w2: 1.7, cd: 18, arc: 3.2, chain: 1, rest: [0.7, 1.2] },
];
export const ORMUND_HURT: HurtDef[] = [
  { limb: 'bell', a: 'neck_01', b: 'head', r: 0.24, ext: 0.12, mul: 1.15, surface: 'bronze' }, { limb: 'chest', a: 'spine_02', b: 'neck_01', r: 0.23 }, { limb: 'hips', a: 'pelvis', b: 'spine_02', r: 0.2 },
  { limb: 'armL', a: 'upperarm_l', b: 'lowerarm_l', r: 0.085 }, { limb: 'foreL', a: 'lowerarm_l', b: 'hand_l', r: 0.075, ext: 0.08 }, { limb: 'armR', a: 'upperarm_r', b: 'lowerarm_r', r: 0.085 }, { limb: 'foreR', a: 'lowerarm_r', b: 'hand_r', r: 0.075, ext: 0.08 },
  { limb: 'thighL', a: 'thigh_l', b: 'calf_l', r: 0.12, surface: 'cloth' }, { limb: 'shinL', a: 'calf_l', b: 'foot_l', r: 0.1, ext: 0.05, surface: 'cloth' }, { limb: 'thighR', a: 'thigh_r', b: 'calf_r', r: 0.12, surface: 'cloth' }, { limb: 'shinR', a: 'calf_r', b: 'foot_r', r: 0.1, ext: 0.05, surface: 'cloth' },
];
export const PHASE2_AT = 0.55;
export class Ormund extends Actor {
  phase: 1 | 2 = 1; private cds = new Map<string, number>(); private rest = 1.2; private last = ''; private chainP = 0; private glowS = 0; private far = 0; private side = 1; private sideT = 0; private drops: { t: number; n: number } | null = null; bm: BossModel; home = new Vector3(); homeYaw = Math.PI; arenaCentre = new Vector3(); arenaR = 17; private deadT = 0; private staggerT = 0; onDeath?: () => void; private phaseStep = 0; private stepShake = 0;
  constructor(game: Game, lib: ClipLibrary, o: ActorOpts) {
    super(game, lib, { ...o, hurt: ORMUND_HURT }); this.lockRange = 40; this.bm = o.model as BossModel; this.anim.setLoco({ idle: 'idle_sword', walk: 'walk_large', run: 'walk_large', sprint: 'walk_large', vWalk: 1.3, vRun: 2, vSprint: 3, upper: 'idle_sword', upperW: 0.85, idleRate: 0.6 }); this.setState('dormant');
    this.anim.grip = { pos: [0, 0, 0], rot: [0, 0, 0], off: 0.42 }; this.anim.offIKTarget = 1; this.anim.tip = 1; this.anim.tipFloor = 0.17; const base = this.anim.feet.onStep; this.anim.feet.onStep = (s, p, v) => { base?.(s, p, v); if (this.alive && v > 0.6) game.bus.emit('shake', { amount: 0.13, pos: p.clone() }); };
  }
  override get weaponId() { return 'ormund'; }
  override weaponVolumes(): HitVolume[] { return [{ at: 'weapon', a: [0, 0.9, 0], b: [0, 1.12, 0], r: 0.19 }, { at: 'weapon', a: [0, 0.15, 0], b: [0, 0.85, 0], r: 0.05 }]; }
  override lockPoint(out = new Vector3()) { return this.bonePos('spine_01', out); }
  /** ember level while a scene owns him */ cineGlow = 0.1;
  reset() { this.deadT = 0; this.cineGlow = 0.1; this.anim.offIKTarget = 1; this.anim.feet.steppable = true; this.phase = 1; this.rage = false; this.hp = this.maxHp; this.poise = this.maxPoise; this.alive = true; this.hittable = true; this.atk = null; this.anim.act = null; this.anim.ov = null; this.anim.inert.reset(); this.cds.clear(); this.rest = 1.2; this.drops = null; this.bm.phase(1, 0); this.bm.dissolve(0); this.bm.glow(0.1); this.setState('dormant'); this.teleport(this.home, this.homeYaw); }
  begin() { this.setState('fight'); this.rest = 1.0; this.game.bus.emit('bossStart', { boss: this }); }
  private choose(d: number, off: number): Move | null {
    const g = this.game, p2 = this.phase === 2; let tot = 0; const c = MOVES.map(m => { let w = p2 ? m.w2 : m.w; if (w <= 0 || (this.cds.get(m.id) ?? 0) > 0 || d < m.min || d > m.max || off > m.arc) return { m, w: 0 }; if (m.id === this.last) w *= 0.25; if (m.id === 'or_leap' && g.player.state === 'drink') w *= 5; if (off > 1.4 && m.id === 'or_spin') w *= 3; tot += w; return { m, w }; }); if (tot <= 0) return null; let r = g.rng.next() * tot; for (const x of c) { r -= x.w; if (r <= 0 && x.w > 0) return x.m; } return null;
  }
  /** used by tests and contact sheets */
  perform(id: string, chain = false) { this.chainP = chain ? 1 : 0; this.last = id; this.want.set(0, 0, 0); this.startAttack(ORMUND_ATTACKS[id], this.game.player); if (id === 'or_rain') this.drops = { t: 0.95, n: 0 }; if (id === 'or_toll' || id === 'or_rings') this.game.after(0.45, () => this.toll(0.6)); if (id === 'or_delay') this.game.after(0.7, () => this.toll(0.35)); }
  private toll(k: number) { if (!this.alive) return; this.bm.toll(k); this.game.bus.emit('toll', { who: this, pos: this.bonePos('head'), strength: k }); }
  private walk(to: Vector3, speed: number, dt: number, face: number) { const dx = to.x - this.pos.x, dz = to.z - this.pos.z, l = Math.hypot(dx, dz) || 1; const H = this.arenaCentre, c = distXZ(this.pos, H); let vx = (dx / l) * speed, vz = (dz / l) * speed; if (c > this.arenaR) { vx += ((H.x - this.pos.x) / c) * speed; vz += ((H.z - this.pos.z) / c) * speed; } this.want.x = damp(this.want.x, vx, 4, dt); this.want.z = damp(this.want.z, vz, 4, dt); this.yaw = turnToward(this.yaw, face, (this.phase === 2 ? 2.3 : 1.9) * dt); }
  think(dt: number) {
    const g = this.game, p = g.player, AN = this.anim; for (const [k, v] of this.cds) this.cds.set(k, v - dt); const t = AN.act?.t ?? 0, done = AN.act ? t >= AN.act.dur - 1e-4 : true; const p2 = this.phase === 2; let glow = p2 ? 0.42 : 0.16;
    if (!this.alive || this.state === 'dormant' || this.state === 'cine') { this.want.set(0, 0, 0); this.bm.glow(this.alive ? this.cineGlow : Math.max(0, 1 - this.stateT * 0.3)); if (!this.alive) { this.deadT += dt; if (this.deadT > 5.5) this.bm.dissolve(clamp01((this.deadT - 5.5) / 3.5)); } return; }
    const d = distXZ(p.pos, this.pos) - p.radius - this.radius, toP = yawOf(p.pos.x - this.pos.x, p.pos.z - this.pos.z), off = Math.abs(angleDiff(this.yaw, toP)); this.rest -= dt; this.far = d > 7 ? this.far + dt : 0; if (this.state === 'move') this.setState('fight');
    const lk = this.state === 'fight' ? 1 : 0; const h = this.bonePos('head'), q = p.bonePos('spine_03'); AN.lookYaw = lk * angleDiff(this.yaw, yawOf(q.x - h.x, q.z - h.z)) * 0.7; AN.lookPitch = lk * clamp(-Math.atan2(q.y - h.y, Math.hypot(q.x - h.x, q.z - h.z)), -0.2, 0.45);
    switch (this.state) {
      case 'fight': {
        if (this.phase === 1 && this.hp <= this.maxHp * PHASE2_AT) { this.startPhase(); break; }
        if (!p.alive) { this.walk(this.pos, 0, dt, toP); break; }
        this.sideT -= dt; if (this.sideT <= 0) { this.side = g.rng.sign(); this.sideT = g.rng.range(1.5, 3); }
        const m = this.rest <= 0 ? this.choose(d, off) : null;
        if (m) { this.cds.set(m.id, m.cd * (p2 ? 0.8 : 1)); this.restAfter = m.rest; this.perform(m.id, g.rng.next() < (m.chain ?? 0)); break; }
        const near = 2.0; if (d > near + 0.8 || this.rest <= 0) this.walk(p.pos, d > near ? (this.far > 1.5 ? 3.4 : p2 ? 2.9 : 2.4) : 0, dt, toP); else { const a = yawOf(this.pos.x - p.pos.x, this.pos.z - p.pos.z) + this.side * 0.5, v = yawVec(a); this.walk(new Vector3(p.pos.x + v.x * 4.6, 0, p.pos.z + v.z * 4.6), 1.3, dt, toP); }
        break;
      }
      case 'attack': {
        this.want.set(0, 0, 0); const at = this.atk; if (!at) { this.setState('fight'); break; } const lead = at.def.active[0]?.t0 ?? at.def.fx?.[0]?.t ?? 1; const end = at.def.active[0]?.t1 ?? lead + 0.1;
        glow = at.t < lead ? glow + (1 - glow) * smooth(clamp01(at.t / lead)) : at.t < end ? 1 : glow + (1 - glow) * Math.exp(-(at.t - end) * 4);
        if (this.drops && at.def.id === 'or_rain') { this.drops.t -= dt; if (this.drops.t <= 0 && this.drops.n < 12) { this.drops.t = 0.17; const n = this.drops.n++; const r = n % 3 === 0 ? 0 : g.rng.range(1.6, 4.6), a = g.rng.range(0, 6.28); const v = p.vel; const c = new Vector3(p.pos.x + v.x * 0.35 + Math.cos(a) * r, 0, p.pos.z + v.z * 0.35 + Math.sin(a) * r); if (distXZ(c, this.arenaCentre) < this.arenaR + 2) { const gr = { y: 0, n: new Vector3() }; c.y = g.phys.ground(c.x, p.pos.y + 2, c.z, gr, 6) ? gr.y : p.pos.y; g.hazards.fall(this, c, 1.15, 1.25, 20); } } }
        if (at.def.next && this.chainP > 0 && t >= at.def.cancel && p.alive) { const n = at.def.next; this.startAttack(ORMUND_ATTACKS[n], p); this.last = n; break; }
        if (done) { this.atk = null; AN.stop(0.4); this.setState('fight'); const k = p2 ? 0.72 : 1; this.rest = g.rng.range(this.restAfter[0], this.restAfter[1]) * k; }
        break;
      }
      case 'stagger': { this.want.set(0, 0, 0); this.staggerT -= dt; glow = 0.05; if (this.staggerT <= 0) { AN.stop(0.5); this.setState('fight'); this.rest = 0.7; this.poise = this.maxPoise; } break; }
      case 'phase': {
        this.want.set(0, 0, 0); this.yaw = turnToward(this.yaw, toP, 1.2 * dt); const T = this.stateT; glow = 0.2 + 0.8 * smooth(clamp01((T - 1.2) / 1.6));
        if (this.phaseStep === 0 && T > 1.3) { this.phaseStep = 1; AN.play({ clip: 'power_burst', warp: [[0, 0.1], [0.7, 0.85], [1.5, 1.45], [1.85, 2.05], [2.6, 2.8], [3.2, 3.6]], blendIn: 0.45 }); this.toll(0.7); }
        if (this.phaseStep === 1 && T > 3.0) { this.phaseStep = 2; this.phase = 2; this.rage = true; this.bm.phase(2, 1.6); g.bus.emit('bossPhase', { boss: this, phase: 2 }); this.toll(1); g.bus.emit('impact', { who: this, pos: this.pos.clone(), radius: 6, kind: 'toll' }); g.bus.emit('shake', { amount: 1, pos: this.pos.clone() }); g.hazards.wave(this, this.pos, { speed: 10, maxR: 20, width: 0.8, dmg: 12, fire: true }, 'or_phase'); }
        if (T > 4.6) { AN.stop(0.4); this.setState('fight'); this.rest = 0.3; this.cds.clear(); this.cds.set('or_rings', 6); this.cds.set('or_rain', 10); }
        break;
      }
    }
    this.glowS = damp(this.glowS, glow, 14, dt); this.bm.glow(this.glowS);
  }
  private restAfter: [number, number] = [0.6, 1];
  private startPhase() { this.setState('phase'); this.phaseStep = 0; this.atk = null; this.anim.play({ clip: 'tired_kneel', warp: [[0, 0.02], [0.7, 0.3], [1.4, 0.6]], blendIn: 0.45 }); this.anim.offIKTarget = 0; this.game.hazards.clear(); }
  takeHit(h: HitInfo) {
    if (!this.alive || this.state === 'dormant' || this.state === 'cine') { h.dmg = 0; return; } if (this.state === 'phase') h.dmg *= 0.15; if (this.state === 'stagger') h.dmg *= 1.35; if (this.phase === 1) h.dmg = Math.min(h.dmg, Math.max(0, this.hp - this.maxHp * 0.5)); this.hp -= h.dmg; const s = 0.35; const A0 = this.anim; const tr = angleDiff(this.yaw, yawOf(h.dir.x, h.dir.z)); A0.flinchX.v += Math.cos(tr) * 4 * s; A0.flinchZ.v += -Math.sin(tr) * 4 * s; this.bm.flash?.(0.5);
    if (this.hp <= 0) { h.killed = true; this.atk = null; this.drops = null; this.game.hazards.clear(); this.die(h.attacker); this.anim.lookYaw = this.anim.lookPitch = 0; this.anim.offIKTarget = 0; this.anim.play({ clip: 'death_a', warp: [[0, 0.12], [0.7, 0.5], [1.7, 1.75], [2.6, 2.5], [3.4, 3.1], [4.2, 3.7], [5.4, 4.5]], blendIn: 0.3 }); this.onDeath?.(); return; }
    if (this.state === 'stagger' || this.state === 'phase') return; this.poise -= h.attack.poise; this.poiseT = 7; if (this.poise <= 0) { this.poise = this.maxPoise; this.atk = null; this.drops = null; this.anim.offIKTarget = 0; this.setState('stagger'); this.staggerT = 4.4; this.anim.play({ clip: 'tired_kneel', warp: [[0, 0.02], [0.5, 0.3], [3.4, 0.76]], blendIn: 0.35 }); this.toll(0.5); this.game.bus.emit('guardBreak', { who: this, pos: this.bonePos('spine_03') }); }
  }
}
