import type { AttackDef, WeaponDef } from './types';
import type { LocoSet } from '../anim/animator';
export const LOCO_SWORD: LocoSet = { idle: 'idle_sword', walk: 'walk', run: 'run', sprint: 'dash', vWalk: 1.3, vRun: 4.6, vSprint: 6.6 };
/** Warps map game time -> clip time. Contact windows were placed from measured blade-tip speed (tools: lab.analyze). */
export const ATTACKS: Record<string, AttackDef> = {};
const def = (d: AttackDef) => (ATTACKS[d.id] = d);

// ---- straight sword: quick, honest, three-hit string that travels
def({ id: 'ss_l1', spec: { clip: 'sw1', warp: [[0, 0], [0.24, 0.185], [0.35, 0.315], [0.5, 0.4], [0.62, 0.52], [1.05, 1.34]], blendIn: 0.1 }, active: [{ t0: 0.25, t1: 0.355 }], dmg: 20, poise: 16, stam: 15, kind: 'slash', cancel: 0.5, exit: 0.66, next: 'ss_l2', nextHeavy: 'ss_h', move: [[0.08, 0.34, 0.55]], track: [[0.2, 9], [0.27, 3]], hitstop: 0.055, shake: 0.16 });
def({ id: 'ss_l2', spec: { clip: 'sw2', warp: [[0, 0.02], [0.22, 0.185], [0.335, 0.345], [0.5, 0.47], [0.66, 0.72], [1.08, 1.47]], blendIn: 0.09 }, active: [{ t0: 0.235, t1: 0.33 }], dmg: 21, poise: 16, stam: 15, kind: 'slash', cancel: 0.5, exit: 0.66, next: 'ss_l3', nextHeavy: 'ss_h', move: [[0.08, 0.32, 0.6]], track: [[0.18, 8], [0.25, 3]], hitstop: 0.055, shake: 0.16 });
def({ id: 'ss_l3', spec: { clip: 'sw_c', warp: [[0, 0.02], [0.18, 0.3], [0.36, 0.565], [0.47, 0.74], [0.62, 0.86], [0.8, 1.02], [1.25, 1.65]], blendIn: 0.1 }, active: [{ t0: 0.375, t1: 0.475 }], dmg: 30, poise: 26, stam: 18, kind: 'slash', heavy: true, cancel: 0.68, exit: 0.84, next: 'ss_l1', nextHeavy: 'ss_h', track: [[0.3, 7], [0.4, 2]], hitstop: 0.09, shake: 0.28 });
def({ id: 'ss_h', spec: { clip: 'sw_attack', warp: [[0, 0.02], [0.3, 0.36], [0.46, 0.455], [0.58, 0.625], [0.78, 0.8], [1.0, 1.05], [1.4, 1.72]], blendIn: 0.14 }, active: [{ t0: 0.475, t1: 0.575 }], dmg: 40, poise: 40, stam: 26, kind: 'slash', heavy: true, cancel: 0.82, exit: 0.98, next: 'ss_l1', nextHeavy: 'ss_h', move: [[0.34, 0.56, 0.45]], track: [[0.38, 7], [0.5, 2]], hitstop: 0.1, shake: 0.34 });
def({ id: 'ss_run', spec: { clip: 'sw_dash', warp: [[0, 0.02], [0.2, 0.245], [0.33, 0.42], [0.5, 0.62], [0.74, 1.02], [1.05, 1.52]], blendIn: 0.1, rm: 0.62 }, active: [{ t0: 0.225, t1: 0.33 }], dmg: 28, poise: 24, stam: 20, kind: 'slash', cancel: 0.58, exit: 0.74, next: 'ss_l1', nextHeavy: 'ss_h', track: [[0.2, 6], [0.27, 2]], hitstop: 0.075, shake: 0.24 });
def({ id: 'ss_roll', spec: { clip: 'sw2', warp: [[0, 0.1], [0.17, 0.185], [0.28, 0.345], [0.44, 0.47], [0.6, 0.76], [0.98, 1.47]], blendIn: 0.1 }, active: [{ t0: 0.185, t1: 0.275 }], dmg: 22, poise: 16, stam: 15, kind: 'slash', cancel: 0.46, exit: 0.6, next: 'ss_l1', nextHeavy: 'ss_h', move: [[0.02, 0.26, 0.7]], track: [[0.18, 9]], hitstop: 0.055, shake: 0.18 });

export const WEAPONS: Record<string, WeaponDef> = {
  sword: { id: 'sword', name: "Sexton's Sword", desc: 'A gravedigger\'s arming sword. Quick, honest, forgiving.', model: 'sword', twoHanded: false, mass: 'light', scale: { str: 0.6 },
    grip: { pos: [0, 0, 0], rot: [0, 0, 0] }, blade: [{ at: 'weapon', a: [0, 0.14, 0], b: [0, 0.94, 0], r: 0.04 }], base: [0, 0.14, 0], tip: [0, 0.96, 0], loco: LOCO_SWORD, light: ['ss_l1', 'ss_l2', 'ss_l3'], heavy: 'ss_h', run: 'ss_run', roll: 'ss_roll', guard: { clip: 'sw_block', at: 0.42, absorb: 0.7, stab: 1 } },
};
