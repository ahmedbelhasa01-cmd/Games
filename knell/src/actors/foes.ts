import type { AttackDef } from '../combat/types';
import type { FoeDef } from './foe';
import { LOCO_GREAT, LOCO_SWORD } from '../combat/weapons';
const A = (d: AttackDef) => d;
const HANDS = (x: number) => [{ at: 'hand_r', a: [-0.05 * x, 0, 0] as [number, number, number], b: [-0.05 * x, 0.14, 0] as [number, number, number], r: 0.13 }, { at: 'lowerarm_r', a: [0, 0, 0] as [number, number, number], b: [0, 0.2, 0] as [number, number, number], r: 0.08 }];
const HANDS_L = [{ at: 'hand_l', a: [0, 0, 0] as [number, number, number], b: [0, 0.14, 0] as [number, number, number], r: 0.13 }];
const HIT_L = { clip: 'hit_chest', warp: [[0, 0.02], [0.12, 0.12], [0.5, 0.36]] as [number, number][], blendIn: 0.05 }, HIT_H = { clip: 'shield_break', warp: [[0, 0.04], [0.12, 0.2], [0.4, 0.34], [0.95, 0.8]] as [number, number][], blendIn: 0.05 };
const SWORD_BLADE = [{ at: 'weapon', a: [0, 0.14, 0] as [number, number, number], b: [0, 0.94, 0] as [number, number, number], r: 0.05 }];
/** Every enemy wind-up is at least 0.5 s from first motion to first active frame. */
export const FOES: Record<string, FoeDef> = {
  mourner: {
    id: 'mourner', name: 'Mourner', model: 'mourner', hp: 78, poise: 40, scale: 1.02, radius: 0.34, mass: 1, obols: 60, loco: { ...LOCO_SWORD, walk: 'walk_formal', vWalk: 1.2, vRun: 4.4 }, walk: 1.35, run: 3.9, turn: 5.5, sight: 13, hear: 4.5, leash: 22, orbit: 2.9, rest: [0.7, 1.5],
    weapon: { model: 'sword', grip: { pos: [0, 0, 0], rot: [0, 0, 0] }, blade: SWORD_BLADE },
    attacks: [
      { min: 0, max: 1.5, weight: 3, cd: 1.2, chainP: 0.6, def: A({ id: 'mo_a', spec: { clip: 'sw_attack', warp: [[0, 0.02], [0.34, 0.33], [0.62, 0.45], [0.75, 0.63], [1.05, 0.95], [1.6, 1.72]], blendIn: 0.18 }, active: [{ t0: 0.635, t1: 0.745 }], dmg: 22, poise: 22, stam: 0, kind: 'slash', cancel: 1.0, exit: 1.6, next: 'mo_b', move: [[0.45, 0.74, 0.7]], track: [[0.55, 4.5], [0.64, 1.2]], hitstop: 0.06, shake: 0.24, hyper: [0.58, 0.76] }) },
      { min: 0, max: 1.9, weight: 0, cd: 0, def: A({ id: 'mo_b', spec: { clip: 'sw2', warp: [[0, 0.0], [0.42, 0.17], [0.56, 0.35], [0.8, 0.5], [1.4, 1.47]], blendIn: 0.2 }, active: [{ t0: 0.445, t1: 0.55 }], dmg: 20, poise: 20, stam: 0, kind: 'slash', cancel: 1.1, exit: 1.4, move: [[0.2, 0.52, 0.8]], track: [[0.4, 4], [0.46, 1]], hitstop: 0.06, shake: 0.22 }) },
      { min: 1.8, max: 4.2, weight: 2, cd: 5, def: A({ id: 'mo_dash', spec: { clip: 'sw_dash', warp: [[0, 0.02], [0.34, 0.12], [0.6, 0.23], [0.74, 0.42], [1.05, 0.8], [1.6, 1.52]], blendIn: 0.18, rm: 0.8 }, active: [{ t0: 0.635, t1: 0.74 }], dmg: 26, poise: 26, stam: 0, kind: 'slash', cancel: 1.3, exit: 1.6, track: [[0.58, 5], [0.64, 1]], hitstop: 0.07, shake: 0.28 }) },
    ],
    deaths: [{ clip: 'death_a', warp: [[0, 0.12], [0.35, 0.5], [0.75, 1.9], [1.2, 2.8], [1.7, 3.6], [2.5, 4.5]], blendIn: 0.1 }, { clip: 'death_b', warp: [[0, 0.14], [1.15, 1.3], [1.8, 2]], blendIn: 0.1 }, { clip: 'death_d', warp: [[0, 0.1], [0.3, 0.6], [1.5, 2.16]], blendIn: 0.1 }], hurtLight: { clip: 'hit_chest', warp: [[0, 0.02], [0.12, 0.12], [0.5, 0.36]], blendIn: 0.05 }, hurtHeavy: { clip: 'shield_break', warp: [[0, 0.04], [0.12, 0.2], [0.4, 0.34], [0.95, 0.8]], blendIn: 0.05 },
  },
  drowned: {
    id: 'drowned', name: 'Drowned', model: 'drowned', hp: 56, poise: 20, scale: 1, radius: 0.33, mass: 0.95, obols: 35, loco: { idle: 'zidle', walk: 'zwalk', run: 'zdash', sprint: 'zdash', vWalk: 0.75, vRun: 4.2, vSprint: 5 }, walk: 0.95, run: 3.5, turn: 4.2, sight: 7.5, hear: 4, leash: 18, orbit: 2.6, rest: [0.8, 1.7], track: ['hand_r', 'hand_l', 'lowerarm_r'],
    attacks: [
      { min: 0, max: 1.15, weight: 3, cd: 1.4, def: A({ id: 'dr_a', spec: { clip: 'zscratch', warp: [[0, 0.02], [0.42, 0.33], [0.64, 0.49], [0.78, 0.66], [1.15, 1.0], [1.7, 1.6]], blendIn: 0.2 }, active: [{ t0: 0.68, t1: 0.79, vol: HANDS(0) }], dmg: 17, poise: 16, stam: 0, kind: 'claw', cancel: 1.3, exit: 1.6, move: [[0.5, 0.76, 0.75]], track: [[0.6, 4], [0.68, 1]], hitstop: 0.05, shake: 0.2 }) },
      { min: 0, max: 1.2, weight: 1.6, cd: 3, def: A({ id: 'dr_b', spec: { clip: 'mining', warp: [[0, 0.04], [0.5, 0.29], [0.74, 0.4], [0.88, 0.6], [1.25, 0.8], [1.75, 1.02]], blendIn: 0.22 }, active: [{ t0: 0.79, t1: 0.9, swing: 0, vol: HANDS(0) }, { t0: 0.79, t1: 0.9, swing: 0, vol: HANDS_L }], dmg: 25, poise: 30, stam: 0, kind: 'blunt', heavy: true, react: 'heavy', cancel: 1.4, exit: 1.7, move: [[0.55, 0.88, 0.85]], track: [[0.7, 3.5], [0.8, 1]], hitstop: 0.07, shake: 0.28 }) },
      { min: 1.4, max: 3.4, weight: 2, cd: 4.5, def: A({ id: 'dr_c', spec: { clip: 'throw_oh', warp: [[0, 0.06], [0.42, 0.26], [0.62, 0.31], [0.78, 0.46], [1.15, 0.8], [1.65, 1.15]], blendIn: 0.22 }, active: [{ t0: 0.67, t1: 0.8, vol: HANDS(0) }], dmg: 21, poise: 22, stam: 0, kind: 'claw', cancel: 1.35, exit: 1.6, leap: [0.5, 0.78, 2.9, 0.75], track: [[0.56, 4], [0.66, 1]], hitstop: 0.06, shake: 0.24 }) },
    ],
    sleep: { clip: 'zrise', warp: [[0, 0.45], [1, 0.46]] }, wake: { clip: 'zrise', warp: [[0, 0.5], [0.7, 1.35], [1.2, 1.8], [1.8, 2.5], [2.3, 3.2], [2.6, 3.6]], blendIn: 0.1 },
    deaths: [{ clip: 'death_a', warp: [[0, 0.12], [0.35, 0.5], [0.75, 1.9], [1.2, 2.8], [1.7, 3.6], [2.5, 4.5]], blendIn: 0.1 }, { clip: 'death_b', warp: [[0, 0.14], [1.15, 1.3], [1.8, 2]], blendIn: 0.1 }], hurtLight: HIT_L, hurtHeavy: HIT_H,
  },
  pallbearer: {
    id: 'pallbearer', name: 'Pallbearer', model: 'pallbearer', hp: 230, poise: 95, scale: 1.26, radius: 0.48, mass: 2.6, obols: 180, loco: { ...LOCO_GREAT, walk: 'walk_large', run: 'run', sprint: 'run', vWalk: 1.5, vRun: 3.6, vSprint: 4.2 }, walk: 1.5, run: 2.9, turn: 3.2, sight: 13, hear: 4, leash: 22, orbit: 3.4, rest: [0.6, 1.3], stout: true, track: ['foot_l', 'foot_r'],
    weapon: { model: 'spade', grip: { pos: [0, 0, 0], rot: [0, 0, 0], off: 0.34 }, blade: [{ at: 'weapon', a: [0, 0.82, 0], b: [0, 1.2, 0], r: 0.15 }, { at: 'weapon', a: [0, 0.1, 0], b: [0, 0.8, 0], r: 0.04 }] },
    attacks: [
      { min: 0, max: 2.0, weight: 3, cd: 2, chainP: 0.65, def: A({ id: 'pb_h', spec: { clip: 'th_h', warp: [[0, 0.02], [0.5, 0.33], [0.8, 0.43], [0.96, 0.69], [1.35, 1.0], [2.0, 1.5]], blendIn: 0.24, lean: [[0, 0], [0.7, -0.1], [0.96, 0.14], [1.4, 0.06], [2, 0]] }, active: [{ t0: 0.83, t1: 0.96 }], dmg: 32, poise: 40, stam: 0, kind: 'blunt', heavy: true, react: 'heavy', cancel: 1.3, exit: 1.9, next: 'pb_b', move: [[0.6, 0.95, 0.6]], track: [[0.72, 3], [0.84, 0.8]], hitstop: 0.09, shake: 0.4, hyper: [0.3, 1.0] }) },
      { min: 0, max: 2.1, weight: 0, cd: 0, def: A({ id: 'pb_b', spec: { clip: 'chop', warp: [[0, 0.2], [0.5, 0.72], [0.72, 0.96], [0.88, 1.32], [1.3, 1.52], [1.95, 1.57]], blendIn: 0.26, lift: [[0, 0], [0.7, 0], [0.88, -0.08], [1.95, 0]], lean: [[0, 0], [0.62, -0.1], [0.88, 0.2], [1.2, 0.12], [1.95, 0]] }, active: [{ t0: 0.75, t1: 0.88 }], dmg: 34, poise: 44, stam: 0, kind: 'blunt', heavy: true, react: 'heavy', cancel: 1.5, exit: 1.9, move: [[0.5, 0.86, 0.7]], track: [[0.64, 3], [0.76, 0.8]], hitstop: 0.1, shake: 0.42, hyper: [0.2, 0.9] }) },
      { min: 0.4, max: 2.5, weight: 2, cd: 5, def: A({ id: 'pb_v', spec: { clip: 'th_v', warp: [[0, 0.02], [0.55, 0.4], [1.05, 0.52], [1.16, 0.64], [1.29, 0.81], [1.85, 1.08], [2.4, 1.6]], blendIn: 0.24 }, active: [{ t0: 1.15, t1: 1.29 }], dmg: 44, poise: 60, stam: 0, kind: 'blunt', heavy: true, react: 'down', cancel: 2.1, exit: 2.4, move: [[0.95, 1.27, 0.8]], track: [[0.98, 2.6], [1.14, 0.6]], hitstop: 0.12, shake: 0.55, hyper: [0.3, 1.35], fx: [{ t: 1.29, kind: 'slam', r: 1.1, shake: 0.4 }] }) },
      { min: 0, max: 0.9, weight: 2.4, cd: 4, def: A({ id: 'pb_k', spec: { clip: 'kick_breach', warp: [[0, 0.12], [0.5, 0.54], [0.62, 0.68], [0.74, 0.84], [1.1, 1.08], [1.5, 1.5]], blendIn: 0.2 }, active: [{ t0: 0.6, t1: 0.76, vol: [{ at: 'foot_l', a: [0, 0, 0], b: [0, 0.16, 0], r: 0.15 }, { at: 'foot_r', a: [0, 0, 0], b: [0, 0.16, 0], r: 0.15 }] }], dmg: 16, poise: 50, stam: 0, kind: 'blunt', heavy: true, react: 'heavy', cancel: 1.2, exit: 1.5, track: [[0.5, 3]], hitstop: 0.07, shake: 0.3, push: 2.6 }) },
    ],
    deaths: [{ clip: 'death_a', warp: [[0, 0.12], [0.5, 0.5], [1.1, 1.9], [1.7, 2.8], [2.3, 3.6], [3.2, 4.5]], blendIn: 0.14 }], hurtLight: HIT_L, hurtHeavy: { clip: 'shield_break', warp: [[0, 0.04], [0.16, 0.2], [0.6, 0.34], [1.3, 0.8]], blendIn: 0.07 },
  },
};
