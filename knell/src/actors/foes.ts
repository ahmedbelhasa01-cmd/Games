import type { AttackDef } from '../combat/types';
import type { FoeDef } from './foe';
import { LOCO_SWORD } from '../combat/weapons';
const A = (d: AttackDef) => d;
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
};
