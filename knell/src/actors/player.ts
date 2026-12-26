import { Vector3 } from 'three';
import { Actor, type ActorOpts } from './actor';
import type { Game } from '../game/game';
import type { ClipLibrary } from '../anim/clips';
import type { AttackDef, HitInfo, WeaponDef } from '../combat/types';
import { ATTACKS, WEAPONS } from '../combat/weapons';
import { angleDiff, clamp, clamp01, damp, distXZ, turnToward, yawOf, yawVec } from '../core/math';
import type { Action } from '../core/input';

export const ROLL = { warp: [[0, 0.3], [0.16, 0.55], [0.42, 0.95], [0.6, 1.15], [0.72, 1.32]] as [number, number][], iframes: [0.02, 0.38] as [number, number], cancel: 0.56, exit: 0.62, cost: 20 };
const BACK = { warp: [[0, 0.12], [0.1, 0.25], [0.32, 0.55], [0.5, 0.85]] as [number, number][], iframes: [0.0, 0.2] as [number, number], cancel: 0.38, exit: 0.44, cost: 12 };
const DRINK = { warp: [[0, 0], [0.4, 0.9], [0.95, 2.1], [1.25, 3.0], [1.6, 4.1]] as [number, number][], heal: 0.86, end: 1.45 };
const ACTIONS: Action[] = ['light', 'heavy', 'roll', 'flask', 'weapon', 'weaponPrev', 'interact'];
export class Player extends Actor {
  maxStamina = 100; stamina = 100; private regenT = 0; private sprinting = false; private sprintLock = false; private moveDir = new Vector3(); guarding = false; private guardW = 0; private guardUp = false;
  flasks = 4; maxFlasks = 4; heal = 0.48; private drank = false; obols = 0; stats = { vigor: 0, endurance: 0, strength: 0 }; owned: string[] = ['sword']; weaponDef: WeaponDef = WEAPONS.sword; private nodes = new Map<string, any>(); private swapT = -1; private swapTo = '';
  lock: Actor | null = null; god = false; invuln = false; private lastRoll = -9; control = true; speedNow = 0; /** seconds since last damage */ private iT = 0; exhaustedAt = -9; runT = 0;
  constructor(game: Game, lib: ClipLibrary, o: ActorOpts) { super(game, lib, o); this.anim.setLoco(this.weaponDef.loco); }
  equip(id: string, node: any) { this.nodes.set(id, node); if (!this.owned.includes(id)) this.owned.push(id); }
  use(id: string) { const d = WEAPONS[id]; this.weaponDef = d; const n = this.nodes.get(id); this.setWeapon(n ?? null); this.anim.grip = d.grip; this.anim.offIKTarget = d.grip.off !== undefined ? 1 : 0; this.anim.setLoco(d.loco, 0.3); this.game.bus.emit('weapon', { id }); }
  override get weaponId() { return this.weaponDef.id; }
  override weaponVolumes() { return this.weaponDef.blade; }
  get dmgMul() { return 1 + this.stats.strength * 0.09; }
  spend(n: number) { this.stamina = Math.max(-18, this.stamina - n); this.regenT = 0.5; if (this.stamina <= 0 && this.game.time - this.exhaustedAt > 0.5) { this.exhaustedAt = this.game.time; this.game.bus.emit('exhausted', { who: this }); } }
  private rolling = ROLL as typeof ROLL;
  get invulnerable() { if (this.god || this.invuln) return true; if ((this.state === 'roll' || this.state === 'back') && this.anim.act) { const t = this.anim.act.t; return t >= this.rolling.iframes[0] && t <= this.rolling.iframes[1]; } return this.state === 'down' || this.state === 'rest' || this.state === 'cine'; }
  override contact(_by: Actor, d: AttackDef) { void d; return !this.invulnerable; }
  /** camera-relative stick to world */
  private wish() { const i = this.game.input; if (!this.control) return new Vector3(); const y = this.game.cam.stickYaw; const f = yawVec(y), r = new Vector3(-f.z, 0, f.x); return new Vector3().addScaledVector(f, i.move.y).addScaledVector(r, i.move.x); }
  /** lock target, or a gentle assist toward whoever is already in front */
  private aim(): Actor | null { if (this.lock?.alive) return this.lock; let best: Actor | null = null, bs = 1e9; const w = this.wish(); const base = w.lengthSq() > 0.1 ? yawOf(w.x, w.z) : this.yaw; for (const e of this.game.foes) { if (!e.alive || !e.hittable) continue; const d = distXZ(e.pos, this.pos) - e.radius; if (d > 3.2) continue; const a = Math.abs(angleDiff(base, yawOf(e.pos.x - this.pos.x, e.pos.z - this.pos.z))); if (a > 0.8) continue; const s = d + a * 2; if (s < bs) { bs = s; best = e; } } return best; }
  private attack(id: string) { const d = ATTACKS[id]; const w = this.wish(); const tgt = this.aim(); if (!tgt && w.lengthSq() > 0.1) this.yaw = turnToward(this.yaw, yawOf(w.x, w.z), 1.2); this.spend(d.stam); this.guarding = false; this.startAttack(d, tgt); this.want.set(0, 0, 0); }
  private act(a: Action): boolean {
    const w = this.wish();
    if (a === 'roll') {
      if (this.stamina <= 0) return false; const mv = w.lengthSq() > 0.04; this.atk = null; this.anim.endOverlay(0.1); this.guarding = false;
      if (mv) { this.rolling = ROLL; this.yaw = yawOf(w.x, w.z); this.anim.play({ clip: 'roll_rm', warp: ROLL.warp, rm: 0.86, blendIn: 0.12, lift: [[0, -0.1], [0.07, -0.3], [0.13, -0.16], [0.2, -0.02], [0.24, 0]] }); this.setState('roll'); this.spend(ROLL.cost); }
      else { this.rolling = BACK as any; this.anim.play({ clip: 'dodge_b', warp: BACK.warp, rm: 1.7, blendIn: 0.08 }); this.setState('back'); this.spend(BACK.cost); }
      this.want.set(0, 0, 0); this.anim.offIKTarget = this.anim.grip?.off !== undefined ? 0.0 : 0; this.lastRoll = this.game.time; this.game.bus.emit('roll', { who: this, pos: this.pos.clone() }); return true;
    }
    if (a === 'light' || a === 'heavy') {
      if (this.stamina <= 0) return false; const d = this.atk?.def, W = this.weaponDef; let id: string;
      if (this.state === 'attack' && d) id = a === 'light' ? d.next ?? W.light[0] : d.nextHeavy ?? W.heavy; else if (a === 'light' && this.state === 'roll') id = W.roll; else if (a === 'light' && (this.state === 'back' || (this.speedNow > 5.4 && this.sprinting))) id = W.run; else id = a === 'light' ? W.light[0] : W.heavy; this.attack(id); return true;
    }
    if (a === 'flask') { if (this.flasks <= 0) { this.game.bus.emit('drinkEmpty', { who: this }); return true; } this.atk = null; this.anim.stop(0.18); this.setState('drink'); this.drank = false; this.guarding = false; this.anim.overlay('consume', { warp: DRINK.warp, dur: DRINK.warp[4][0], fade: 0.16, mask: 'upper' }); this.anim.offIKTarget = 0; this.game.bus.emit('drink', { who: this }); return true; }
    if (a === 'weapon' || a === 'weaponPrev') { if (this.owned.length < 2) return true; const i = this.owned.indexOf(this.weaponDef.id), n = this.owned.length; this.swapTo = this.owned[(i + (a === 'weapon' ? 1 : n - 1)) % n]; this.swapT = 0; this.atk = null; this.anim.stop(0.15); this.setState('swap'); this.anim.offIKTarget = 0; this.anim.overlay('wdraw', { warp: [[0, 0.1], [0.24, 0.55], [0.55, 1.1]], dur: 0.55, fade: 0.1, mask: 'armR' }); return true; }
    if (a === 'interact') { return this.game.interact(); }
    return false;
  }
  private poll() { const a = this.game.input.takeLatest(ACTIONS); return a && this.control ? this.act(a) : false; }
  get canInteract() { return this.alive && this.control && this.state === 'move'; }
  think(dt: number) {
    const g = this.game, inp = g.input; const A = this.anim; this.iT += dt; if (this.lock && (!this.lock.alive || !this.lock.hittable || distXZ(this.lock.pos, this.pos) > this.lock.lockRange + 4)) g.cam.relock();
    this.regenT -= dt; const st = this.state; const regen = st === 'attack' || st === 'roll' || st === 'back' ? 0 : this.guarding ? 14 : 44; if (this.regenT <= 0 && !this.sprinting) this.stamina = Math.min(this.maxStamina, this.stamina + regen * dt);
    if (!this.alive) { this.want.set(0, 0, 0); return; } const w = this.wish(), wl = Math.min(1, w.length());
    const t = A.act?.t ?? 0; this.actMoves = false; let speed = 0;
    switch (st) {
      case 'move': case 'drink': case 'swap': {
        this.guarding = st === 'move' && this.control && inp.is('guard') && this.stamina > 0; if (st === 'move' && this.poll() && this.state !== 'move') return void this.locomote(dt, w, 0);
        const wantSprint = st === 'move' && this.control && inp.is('sprint') && wl > 0.5 && !this.guarding; if (!inp.is('sprint') || this.stamina > 25) this.sprintLock = false; if (this.stamina <= 0) this.sprintLock = true; this.sprinting = wantSprint && !this.sprintLock; if (this.sprinting) { this.stamina = Math.max(0, this.stamina - 12 * dt); this.regenT = 0.35; }
        speed = wl < 0.05 ? 0 : st === 'drink' ? 1.25 * wl : this.guarding ? 2.3 * wl : this.sprinting ? 6.6 : wl > 0.72 ? 4.6 : 1.3 + (4.6 - 1.3) * clamp01((wl - 0.35) / 0.4); if (st === 'swap') speed = Math.min(speed, 3); if (this.lock && !this.sprinting && wl > 0.05) { const b = Math.abs(angleDiff(this.yaw, yawOf(w.x, w.z))) / Math.PI; speed *= 1 - 0.27 * clamp01((b - 0.3) / 0.5); } this.locomote(dt, w, speed);
        if (st === 'drink') { if (!this.drank && this.stateT >= DRINK.heal) { this.drank = true; this.flasks--; const amt = this.maxHp * this.heal; this.hp = Math.min(this.maxHp, this.hp + amt); g.bus.emit('drinkDone', { who: this, amount: amt }); } if (this.stateT > 1.12 && inp.peek('roll')) { this.setState('move'); this.anim.endOverlay(0.12); this.poll(); } else if (this.stateT >= DRINK.end) { this.setState('move'); this.anim.endOverlay(0.2); } }
        if (st === 'swap') { if (this.swapTo && this.stateT > 0.24) { this.use(this.swapTo); this.anim.offIKTarget = 0; this.swapTo = ''; } if (this.stateT > 0.5) this.setState('move'); }
        if (this.state === 'move') A.offIKTarget = A.grip?.off !== undefined ? 1 : 0;
        break;
      }
      case 'attack': { const d = this.atk?.def; if (!d) { this.setState('move'); break; } if (t >= d.cancel && this.poll() && !(this.atk && this.atk.t === t && this.atk.def === d)) return; if (this.state !== 'attack' || !this.atk) return; if ((t >= d.exit && wl > 0.3) || t >= A.act!.dur - 1e-4) { this.atk = null; A.stop(t >= A.act!.dur - 1e-4 ? 0.18 : 0.26); this.setState('move'); } break; }
      case 'roll': case 'back': { const R = this.rolling; if (t >= R.cancel && this.poll()) return; if ((t >= R.exit && (wl > 0.3 || st === 'back')) || t >= A.act!.dur - 1e-4) { A.stop(0.2); this.setState('move'); if (wl > 0.3) this.locomote(dt, w, inp.is('sprint') ? 6 : 4.2, true); } break; }
      case 'hurt': { if (this.stateT > this.hurtDur) { A.stop(0.2); this.setState('move'); } else if (this.stateT > this.hurtDur * 0.72 && this.poll()) return; break; }
      case 'down': { const c = A.act?.spec.clip; if (c === 'hit_kb' && t >= A.act!.dur - 1e-4 && this.stateT > 1.0) A.play({ clip: 'lay_idle', warp: [[0, 0.08], [0.35, 0.45], [0.75, 0.95], [1.1, 1.5]], rm: 0.0, blendIn: 0.16 }); else if (c === 'lay_idle') { if (t > 0.62) { this.hittable = true; } if (t > 0.7 && this.poll()) return; if (t >= A.act!.dur - 1e-4 || (t > 0.92 && wl > 0.3)) { A.stop(0.22); this.setState('move'); } } break; }
      case 'cine': { const c = this.cine; if (!c) { this.want.set(0, 0, 0); break; } const dx = c.to.x - this.pos.x, dz = c.to.z - this.pos.z, l = Math.hypot(dx, dz); if (l < 0.06) { this.want.set(0, 0, 0); this.cine = null; this.noclip = false; break; } const v = Math.min(c.speed, l * 3.2); this.want.x = damp(this.want.x, (dx / l) * v, 6, dt); this.want.z = damp(this.want.z, (dz / l) * v, 6, dt); this.yaw = turnToward(this.yaw, yawOf(dx, dz), 4 * dt); break; }
      default: this.want.set(0, 0, 0);
    }
    if (this.state !== 'cine' && this.state !== 'move' && this.state !== 'drink' && this.state !== 'swap') { this.sprinting = false; this.want.multiplyScalar(0); }
    this.updateGuard(dt); this.lookAt();
  }
  private cine: { to: Vector3; speed: number } | null = null;
  /** scripted walk in the 'cine' state */
  walkTo(to: Vector3, seconds: number) { this.cine = { to: to.clone(), speed: (distXZ(to, this.pos) / seconds) * 1.12 }; this.noclip = true; }
  hurtDur = 0.4;
  private locomote(dt: number, w: Vector3, speed: number, snap = false) {
    const wl = w.length(); const lock = this.lock; let face = this.yaw;
    if (wl > 0.05) this.moveDir.copy(w).divideScalar(wl); const target = this.moveDir.clone().multiplyScalar(speed); const acc = snap ? 1e3 : speed > 0.1 ? 13 : 16; this.want.x = damp(this.want.x, target.x, acc, dt); this.want.z = damp(this.want.z, target.z, acc, dt); this.want.y = 0; if (speed === 0 && this.want.lengthSq() < 0.002) this.want.set(0, 0, 0); this.speedNow = this.want.length();
    if (lock && !this.sprinting) face = yawOf(lock.pos.x - this.pos.x, lock.pos.z - this.pos.z); else if (wl > 0.05) face = yawOf(w.x, w.z);
    const d = Math.abs(angleDiff(this.yaw, face)); this.yaw = turnToward(this.yaw, face, (lock && !this.sprinting ? 10 : 5 + 7 * clamp01(d / 1.2)) * dt); const turn = angleDiff(this.yaw, face); this.anim.leanZ = damp(this.anim.leanZ, clamp(-turn * 0.1, -0.12, 0.12) * clamp01(this.speedNow / 5), 8, dt); this.anim.leanX = damp(this.anim.leanX, this.sprinting ? 0.05 : 0, 6, dt);
  }
  private updateGuard(dt: number) { const g = this.guarding && this.state === 'move'; if (g && !this.guardUp) { this.anim.overlay(this.weaponDef.guard.clip, { warp: [[0, 0], [0.16, this.weaponDef.guard.at]], dur: 0.16, hold: true, fade: 0.12 }); this.guardUp = true; } else if (!g && this.guardUp) { if (this.state === 'move') this.anim.endOverlay(0.18); this.guardUp = false; } this.guardW = damp(this.guardW, g ? 1 : 0, 18, dt); }
  private lookAt() { const a = this.anim; const t = this.lock; if (t && this.state === 'move') { const p = t.lockPoint(); const h = this.bonePos('head'); a.lookYaw = angleDiff(this.yaw, yawOf(p.x - h.x, p.z - h.z)); a.lookPitch = -Math.atan2(p.y - h.y, Math.hypot(p.x - h.x, p.z - h.z)); } else { a.lookYaw = 0; a.lookPitch = 0; } }
  takeHit(h: HitInfo) {
    if (!this.alive || this.god) return; const from = angleDiff(this.yaw, yawOf(h.attacker.pos.x - this.pos.x, h.attacker.pos.z - this.pos.z)); const g = this.weaponDef.guard; const def = h.attack;
    if (this.guarding && this.guardW > 0.4 && Math.abs(from) < 1.35) { h.blocked = true; const cost = def.poise * 0.9 * g.stab; this.stamina -= cost; this.regenT = 0.7; h.dmg *= 1 - g.absorb; if (this.stamina <= 0) { h.broke = true; this.stamina = 0; this.game.bus.emit('guardBreak', { who: this, pos: h.pos.clone() }); } }
    this.hp -= h.dmg; if (this.hp <= 0) { h.killed = true; this.react(h, 'heavy'); return this.fall(h); }
    if (h.blocked && !h.broke) { this.react(h, 'light'); this.anim.flinchX.v *= 0.6; return; }
    const kind = h.broke ? 'heavy' : def.react ?? 'light'; const A = this.anim; A.endOverlay(0.08); this.guarding = false; this.atk = null; this.react(h, kind); this.swapTo = '';
    if (kind === 'down') { this.yaw = yawOf(h.attacker.pos.x - this.pos.x, h.attacker.pos.z - this.pos.z); this.push.set(0, 0, 0); A.play({ clip: 'hit_kb', warp: [[0, 0.04], [0.5, 0.55], [0.75, 0.63]], rm: 1.1, blendIn: 0.07 }); this.setState('down'); this.game.after(0.45, () => this.game.bus.emit('thud', { who: this, pos: this.pos.clone(), heavy: true })); }
    else { const hv = kind === 'heavy'; const back = Math.abs(from) > 1.9; this.hurtDur = hv ? 0.66 : 0.4; A.play(hv ? { clip: back ? 'hit_head' : 'shield_break', warp: back ? [[0, 0.02], [0.14, 0.14], [0.66, 0.5]] : [[0, 0.04], [0.1, 0.2], [0.28, 0.32], [0.66, 0.66]], blendIn: 0.05 } : { clip: 'hit_chest', warp: [[0, 0.02], [0.1, 0.1], [0.4, 0.36]], blendIn: 0.05 }); this.setState('hurt'); }
  }
  private fall(h: HitInfo) { this.die(h.attacker); this.anim.play(h.attack.react === 'down' ? { clip: 'death_b', warp: [[0, 0.14], [1.2, 1.3], [1.8, 2]], blendIn: 0.1 } : { clip: 'death_a', warp: [[0, 0.12], [0.3, 0.45], [0.7, 1.75], [1.25, 2.6], [1.7, 3.1], [2.05, 3.6], [2.8, 4.5]], blendIn: 0.1 }); this.anim.feet.steppable = false; this.game.after(h.attack.react === 'down' ? 0.35 : 1.0, () => this.dropWeapon(0.6)); }
  /** fall damage, drowning: death without an attacker */
  kill() { if (!this.alive) return; this.die(null); this.anim.play({ clip: 'death_b', warp: [[0, 0.14], [1.2, 1.3], [1.8, 2]], blendIn: 0.12 }); this.game.after(0.4, () => this.dropWeapon(0.6)); }
  revive(p: Vector3, yaw: number) { this.cine = null; this.noclip = false; this.alive = true; this.hittable = true; this.hp = this.maxHp; this.stamina = this.maxStamina; this.flasks = this.maxFlasks; this.recoverWeapon(this.weaponDef.grip); this.anim.act = null; this.anim.ov = null; this.anim.inert.reset(); this.anim.feet.steppable = true; this.setState('move'); this.lock = null; this.teleport(p, yaw); }
}
