import type { Vector3 } from 'three';
import type { Actor } from '../actors/actor';
import type { HitInfo } from '../combat/types';
/** Every cross-system notification goes through here: VFX, audio, UI and camera only ever listen. */
export interface GameEvents {
  /** a weapon or limb starts its active arc */
  swing: { who: Actor; attack: string; weapon: string; heavy: boolean; pos: Vector3 };
  hit: HitInfo;
  /** blade met masonry */
  clang: { who: Actor; pos: Vector3; normal: Vector3; heavy: boolean };
  step: { who: Actor; pos: Vector3; surface: string; speed: number; side: 0 | 1 };
  roll: { who: Actor; pos: Vector3 };
  thud: { who: Actor; pos: Vector3; heavy: boolean };
  drink: { who: Actor }; drinkDone: { who: Actor; amount: number }; drinkEmpty: { who: Actor };
  exhausted: { who: Actor };
  guardBreak: { who: Actor; pos: Vector3 };
  death: { who: Actor; by: Actor | null };
  alert: { who: Actor };
  lock: { target: Actor | null };
  /** first frame of an attack's wind-up */
  tell: { who: Actor; attack: string; lead: number };
  impact: { who: Actor; pos: Vector3; radius: number; kind: 'slam' | 'toll' | 'fire' | 'stomp' | 'ember' };
  /** expanding ground ring: front travels at `speed`, hits what stands on the ground inside its `width` */
  wave: { who: Actor; pos: Vector3; speed: number; maxR: number; width: number; r0: number; fire: boolean };
  /** something will land at pos after `delay` seconds; the decal must show the exact radius */
  fall: { pos: Vector3; delay: number; radius: number };
  /** burning ground */
  burn: { pos: Vector3; radius: number; life: number };
  /** the boss's bell sounds */
  toll: { who: Actor; pos: Vector3; strength: number };
  bossStart: { boss: Actor }; bossPhase: { boss: Actor; phase: number }; bossEnd: { boss: Actor };
  checkpoint: { id: string; first: boolean }; rest: { id: string; phase: 'in' | 'out' };
  pickup: { id: string; name: string; pos: Vector3 };
  obols: { amount: number; total: number; pos: Vector3 | null }; obolsLost: { amount: number; pos: Vector3 }; obolsRecovered: { amount: number };
  weapon: { id: string };
  gate: { id: string; phase: 'start' | 'end'; pos: Vector3 }; locked: { id: string };
  fog: { phase: 'enter' | 'through' };
  area: { id: string; name: string };
  shake: { amount: number; pos?: Vector3 };
  state: { from: string; to: string };
  /** cutscene narration / boss lines */
  say: { id: string; pos?: Vector3 }; hush: Record<string, never>;
  respawn: Record<string, never>; victory: Record<string, never>;
}
type Fn<T> = (e: T) => void;
export class Bus {
  private m = new Map<string, Set<Fn<any>>>();
  on<K extends keyof GameEvents>(k: K, f: Fn<GameEvents[K]>) { let s = this.m.get(k); if (!s) this.m.set(k, (s = new Set())); s.add(f); return () => { s!.delete(f); }; }
  emit<K extends keyof GameEvents>(k: K, e: GameEvents[K]) { this.m.get(k)?.forEach(f => f(e)); this.any?.(k, e); }
  any: ((k: string, e: any) => void) | null = null;
}
