import type { Vector3 } from 'three';
import type { ActionSpec, GripSpec, LocoSet } from '../anim/animator';
import type { Actor } from '../actors/actor';
export type HitKind = 'slash' | 'thrust' | 'blunt' | 'claw' | 'shock' | 'fire';
export type React = 'light' | 'heavy' | 'down';
type V3 = [number, number, number];
/** capsule carried by the weapon or by a bone (bone-local, model metres) */
export interface HitVolume { at: string; a: V3; b: V3; r: number }
export interface ActiveWindow { t0: number; t1: number; /** windows sharing an index count as one swing */ swing?: number; vol?: HitVolume[]; mul?: number }
export interface AttackFx { t: number; kind: 'slam' | 'toll' | 'fire' | 'stomp' | 'ember'; /** visual radius, metres */ r: number; /** where: weapon head, between the feet, or a bone */ at?: string;
  burst?: { r: number; dmg: number; react?: React }; wave?: { speed: number; maxR: number; width: number; dmg: number; fire?: boolean }; burn?: { r: number; life: number }; shake?: number; only2?: boolean }
export interface AttackDef {
  id: string; spec: ActionSpec; active: ActiveWindow[]; dmg: number; poise: number; stam: number; kind: HitKind; heavy?: boolean; react?: React;
  /** game time from which a buffered action may interrupt; attacks commit until then */
  cancel: number; /** walking out is allowed from here */ exit: number;
  next?: string; nextHeavy?: string;
  /** extra forward travel in metres: [from, to, distance] */
  move?: [number, number, number][]; /** gap kept to whoever stands in the way of that travel, metres (default 0.12) */ stop?: number;
  /** turn rate toward the target in rad/s until the given time */
  track?: [number, number][];
  /** jump/charge to the target: [take-off, landing, longest distance, gap kept] in world metres; the distance is fixed at take-off */ leap?: [number, number, number, number];
  /** things that happen in the world at a moment of the swing */ fx?: AttackFx[];
  hitstop?: number; shake?: number; push?: number; hyper?: [number, number];
  /** off-hand leaves the haft between these times */ offFree?: [number, number][];
  offSlide?: [number, number][]; /** off-hand position along the haft for this attack, metres below the main hand */ off?: number;
}
export interface WeaponDef {
  id: string; name: string; desc: string; model: string; grip: GripSpec; blade: HitVolume[]; tip: V3; base: V3; loco: LocoSet; twoHanded: boolean;
  light: string[]; heavy: string; run: string; roll: string; guard: { clip: string; at: number; absorb: number; stab: number; two?: boolean }; mass: 'light' | 'heavy' | 'long'; scale: { str: number };
}
export interface HitInfo {
  attacker: Actor; target: Actor; attack: AttackDef; pos: Vector3; /** travel direction of the blade at contact */ dir: Vector3; dmg: number; limb: string; kind: HitKind; heavy: boolean; blocked: boolean; killed: boolean; broke: boolean; surface: string;
}
