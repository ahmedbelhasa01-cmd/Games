import { Scene, Vector3 } from 'three';
import { Bus } from '../core/events';
import { Input } from '../core/input';
import { clamp, distXZ, Rng } from '../core/math';
import type { ClipLibrary } from '../anim/clips';
import type { Actor } from '../actors/actor';
import type { Player } from '../actors/player';
import { Foe } from '../actors/foe';
import type { Physics } from '../world/physics';
import type { AttackDef, HitInfo } from '../combat/types';
import type { Hurtbox } from '../combat/hit';
import { CameraRig } from './camera';
import { Hazards } from './hazards';

/** Anything that ticks with the game: VFX, audio, UI, world dressing. */
export interface System { update(dt: number, rawDt: number): void; dispose?(): void }
export interface Interactable { id: string; pos: Vector3; radius: number; prompt: string; enabled: () => boolean; use: () => void }

export class Game {
  scene = new Scene(); bus = new Bus(); rng = new Rng(7); time = 0; player!: Player; foes: Actor[] = []; hazards: Hazards; cam: CameraRig; systems: System[] = []; interactables: Interactable[] = []; trail: Vector3[] = []; paused = false; /** global slow motion, used by the boss kill */ slow = 1; frame = 0; nearest: Interactable | null = null;
  private timers: { t: number; f: () => void }[] = []; private tokens = new Map<Actor, number>(); maxTokens = 1;
  constructor(public phys: Physics, public lib: ClipLibrary, public input: Input) { this.cam = new CameraRig(this); this.hazards = new Hazards(this); }
  after(t: number, f: () => void) { this.timers.push({ t: this.time + t, f }); }
  clearTimers() { this.timers.length = 0; }
  // ---- turn taking: only so many foes may commit to an attack at once
  mayAttack(a: Actor) { for (const [k, t] of this.tokens) if (!k.alive || this.time - t > 3) this.tokens.delete(k); if (this.tokens.has(a)) return true; if (this.tokens.size >= this.maxTokens) return false; const near = this.foes.filter(f => f.alive && f instanceof Foe && f.engaged && f !== a).some(f => distXZ(f.pos, this.player.pos) + 1.5 < distXZ(a.pos, this.player.pos)); if (near && this.rng.next() < 0.97) return false; this.tokens.set(a, this.time); return true; }
  releaseToken(a: Actor) { this.tokens.delete(a); }
  interact() { const n = this.nearest; if (!n || !this.player.canInteract) return false; n.use(); return true; }
  private findInteractable() { let b: Interactable | null = null, bd = 1e9; if (this.player.canInteract) for (const i of this.interactables) { if (!i.enabled()) continue; const d = distXZ(i.pos, this.player.pos); if (d < i.radius && Math.abs(i.pos.y - this.player.pos.y) < 2 && d < bd) { b = i; bd = d; } } this.nearest = b; }

  dealHit(a: Actor, t: Actor, def: AttackDef, h: Hurtbox, pos: Vector3, dir: Vector3, mul = 1) {
    const base = def.dmg * mul * h.mul * (a === this.player ? this.player.dmgMul : 1); const hit: HitInfo = { attacker: a, target: t, attack: def, pos: pos.clone(), dir: dir.clone(), dmg: base, limb: h.limb, kind: def.kind, heavy: !!def.heavy || def.react === 'heavy' || def.react === 'down', blocked: false, killed: false, broke: false, surface: h.surface ?? 'flesh' };
    t.lastHitBy = a; t.takeHit(hit); const stop = (def.hitstop ?? 0.06) * (hit.killed ? 1.5 : 1) * (hit.blocked ? 0.8 : 1); a.hitstop = Math.max(a.hitstop, stop); t.hitstop = Math.max(t.hitstop, stop * clamp(1.6 - t.mass * 0.3, 0.25, 1)); this.bus.emit('hit', hit);
    this.bus.emit('shake', { amount: (def.shake ?? 0.2) * (t === this.player ? 1.35 : 1) * (hit.blocked ? 0.7 : 1), pos: hit.pos }); this.cam.punch(dir, t === this.player ? 0.09 : 0.035); return hit;
  }
  /** one simulation step */
  update(raw: number) {
    this.frame++; this.input.update(raw, !!this.player.lock); const dt = raw * this.slow; if (this.paused) { this.cam.update(0); return; } this.time += dt;
    for (let i = this.timers.length - 1; i >= 0; i--) if (this.timers[i].t <= this.time) { const [x] = this.timers.splice(i, 1); x.f(); }
    if (this.player.control) { if (this.input.take('lock', 0.3)) this.cam.toggleLock(); if (this.input.take('switchL', 0.1)) this.cam.switchLock(-1); if (this.input.take('switchR', 0.1)) this.cam.switchLock(1); }
    const all = [this.player, ...this.foes]; for (const a of all) a.update(dt); this.separate(all); this.phys.step(dt);
    for (const a of all) { a.sweeper.time = this.time; a.resolveHits(a.team === 'player' ? this.foes : [this.player]); }
    this.hazards.update(dt); const p = this.player.pos; const last = this.trail[this.trail.length - 1]; if (!last || distXZ(last, p) > 1) { this.trail.push(p.clone()); if (this.trail.length > 48) this.trail.shift(); }
    for (let i = this.foes.length - 1; i >= 0; i--) { const f = this.foes[i]; if (f instanceof Foe && f.gone) { f.dispose(); this.foes.splice(i, 1); } }
    this.findInteractable(); this.cam.update(dt); for (const s of this.systems) s.update(dt, raw);
  }
  private separate(all: Actor[]) {
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const a = all[i], b = all[j]; if (!a.alive || !b.alive || a.ghost || b.ghost) continue; if (Math.abs(a.pos.y - b.pos.y) > Math.max(a.height, b.height)) continue; let dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z; const d = Math.hypot(dx, dz), m = a.radius + b.radius; if (d >= m) continue; if (d < 1e-4) { dx = 1; dz = 0; } else { dx /= d; dz /= d; } const o = m - d, tot = a.mass + b.mass, ka = b.mass / tot, kb = a.mass / tot; a.nudge(-dx * o * ka, -dz * o * ka); b.nudge(dx * o * kb, dz * o * kb); a.sync(0); b.sync(0);
    }
  }
}
