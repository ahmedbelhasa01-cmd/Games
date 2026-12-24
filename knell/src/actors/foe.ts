import { Vector3 } from 'three';
import { Actor, type ActorOpts } from './actor';
import type { Game } from '../game/game';
import type { ClipLibrary } from '../anim/clips';
import type { ActionSpec, GripSpec, LocoSet } from '../anim/animator';
import type { AttackDef, HitInfo, HitVolume } from '../combat/types';
import type { HurtDef } from '../combat/hit';
import { angleDiff, clamp, clamp01, damp, distXZ, turnToward, yawOf, yawVec } from '../core/math';

export interface FoeAttack { def: AttackDef; /** distance band from the player's skin, metres */ min: number; max: number; weight: number; cd: number; /** follow-up chance */ chain?: string; chainP?: number }
export interface FoeDef {
  id: string; name: string; model: string; hp: number; poise: number; scale: number; radius: number; mass: number; obols: number; loco: LocoSet; walk: number; run: number; turn: number;
  weapon?: { model: string; grip: GripSpec; blade: HitVolume[] }; attacks: FoeAttack[]; sight: number; hear: number; leash: number; /** preferred spacing while waiting for a turn */ orbit: number; rest: [number, number];
  sleep?: ActionSpec; wake?: ActionSpec; alert?: ActionSpec; deaths: ActionSpec[]; hurtLight: ActionSpec; hurtHeavy: ActionSpec; hurt?: HurtDef[]; track?: string[]; /** cannot be staggered by light hits */ stout?: boolean;
}
export class Foe extends Actor {
  home = new Vector3(); homeYaw = 0; private cds = new Map<string, number>(); private rest = 0; private side = 1; private sideT = 0; private seenT = -99; engaged = false; group = ''; private deadT = 0; gone = false; private pick: FoeAttack | null = null; private pickT = 0; private hurtDur = 0.4; onWake?: () => void;
  constructor(game: Game, lib: ClipLibrary, o: ActorOpts, public def: FoeDef) { super(game, lib, { ...o, hurt: def.hurt }); this.anim.setLoco(def.loco); if (def.weapon) { this.anim.grip = def.weapon.grip; this.anim.offIKTarget = def.weapon.grip.off !== undefined ? 1 : 0; } this.trackBones = def.track ?? []; }
  override get weaponId() { return this.def.id; }
  override weaponVolumes() { return this.def.weapon?.blade ?? []; }
  spawn(p: Vector3, yaw: number) { this.home.copy(p); this.homeYaw = yaw; this.teleport(p, yaw); if (this.def.sleep) { this.setState('sleep'); this.anim.play(this.def.sleep, 0.001); this.anim.footIK = false; this.hittable = false; this.ghost = true; } else this.setState('idle'); }
  wake(silent = false) { if (this.engaged || !this.alive) return; this.engaged = true; this.seenT = this.game.time; this.lockable = true; this.anim.feet.steppable = true; if (this.state === 'sleep' && this.def.wake) { this.anim.play(this.def.wake); this.setState('wake'); this.hittable = true; this.ghost = false; } else if (this.def.alert && !silent) { this.anim.play(this.def.alert); this.setState('wake'); } else { this.anim.stop(0.25); this.setState('fight'); } this.game.bus.emit('alert', { who: this }); this.onWake?.(); for (const f of this.game.foes) if (f instanceof Foe && f !== this && f.group && f.group === this.group && !f.engaged) this.game.after(0.25 + this.game.rng.next() * 0.7, () => f.wake(this.game.rng.next() < 0.5)); }
  private sees() { const p = this.game.player; if (!p.alive || p.state === 'cine') return false; const d = distXZ(p.pos, this.pos); if (d > this.def.sight || Math.abs(p.pos.y - this.pos.y) > 4) return false; const a = Math.abs(angleDiff(this.yaw, yawOf(p.pos.x - this.pos.x, p.pos.z - this.pos.z))); if (this.state !== 'sleep' && d > this.def.hear && a > 1.25) return false; const eye = this.state === 'sleep' ? new Vector3(this.pos.x, this.pos.y + 1.3, this.pos.z) : this.bonePos('head'); return this.game.phys.los(eye, p.bonePos('spine_03')); }
  private steer(to: Vector3, speed: number, dt: number, face?: number) {
    const dx = to.x - this.pos.x, dz = to.z - this.pos.z, d = Math.hypot(dx, dz) || 1; let vx = (dx / d) * speed, vz = (dz / d) * speed;
    for (const f of this.game.foes) { if (f === this || !f.alive) continue; const ax = this.pos.x - f.pos.x, az = this.pos.z - f.pos.z, ad = Math.hypot(ax, az), m = this.radius + f.radius + 0.7; if (ad < m && ad > 0.01) { const k = ((m - ad) / m) * 2.2; vx += (ax / ad) * k; vz += (az / ad) * k; } }
    const s = Math.hypot(vx, vz); if (s > 0.1) { const g = { y: 0, n: new Vector3() }; const L = this.radius + 0.35; if (!this.game.phys.ground(this.pos.x + (vx / s) * L, this.pos.y + 0.7, this.pos.z + (vz / s) * L, g, 2)) { vx = 0; vz = 0; } }
    this.want.x = damp(this.want.x, vx, 7, dt); this.want.z = damp(this.want.z, vz, 7, dt); const f = face ?? (s > 0.2 ? yawOf(vx, vz) : this.yaw); this.yaw = turnToward(this.yaw, f, this.def.turn * dt);
  }
  /** straight line if visible, otherwise follow where the player walked */
  private route() { const p = this.game.player; if (this.game.phys.los(this.bonePos('spine_03'), p.bonePos('spine_03'))) { this.seenT = this.game.time; return p.pos; } const tr = this.game.trail; const e = this.bonePos('spine_03'); for (let i = tr.length - 1; i >= 0; i--) { const c = tr[i]; if (distXZ(c, this.pos) > 0.8 && this.game.phys.los(e, new Vector3(c.x, c.y + 1.1, c.z))) return c; } return p.pos; }
  think(dt: number) {
    const g = this.game, p = g.player, A = this.anim; for (const [k, v] of this.cds) this.cds.set(k, v - dt); this.actMoves = false; const t = A.act?.t ?? 0; const done = A.act ? t >= A.act.dur - 1e-4 : true;
    if (!this.alive) { this.want.set(0, 0, 0); this.deadT += dt; if (this.deadT > 3.2) { this.model.meshes; const k = clamp01((this.deadT - 3.2) / 2.2); this.fade?.(k); if (k >= 1) this.gone = true; } return; }
    const d = distXZ(p.pos, this.pos) - p.radius - this.radius; const toP = yawOf(p.pos.x - this.pos.x, p.pos.z - this.pos.z); this.rest -= dt;
    if (this.state === 'move') this.setState('fight');
    switch (this.state) {
      case 'sleep': case 'idle': this.want.set(0, 0, 0); this.lockable = this.state !== 'sleep'; if (this.sees()) this.wake(); break;
      case 'wake': this.want.set(0, 0, 0); this.yaw = turnToward(this.yaw, toP, 2.4 * dt); if (done) { A.footIK = true; A.stop(0.3); this.setState('fight'); this.rest = 0.1; } break;
      case 'fight': {
        if (!p.alive || g.time - this.seenT > 7 || distXZ(this.pos, this.home) > this.def.leash) { this.setState('return'); break; }
        this.look(p); this.sideT -= dt; if (this.sideT <= 0) { this.side = g.rng.sign(); this.sideT = g.rng.range(1.2, 2.8); }
        this.pickT -= dt; if (!this.pick || this.pickT <= 0) { this.pick = this.choose(d); this.pickT = 1.6; }
        const a = this.pick; const off = Math.abs(angleDiff(this.yaw, toP)); const target = this.route(); const direct = target === p.pos;
        if (a && this.rest <= 0 && g.mayAttack(this)) {
          if (direct && d <= a.max && d >= a.min && off < 0.45) { this.begin(a); break; }
          if (d > a.max || !direct) this.steer(target, d > a.max + 2.2 ? this.def.run : this.def.walk + (this.def.run - this.def.walk) * 0.35, dt, direct ? toP : undefined); else if (d < a.min) this.steer(new Vector3(this.pos.x * 2 - p.pos.x, 0, this.pos.z * 2 - p.pos.z), this.def.walk, dt, toP); else this.steer(this.pos, 0, dt, toP);
        } else {
          const r = this.def.orbit; const ang = yawOf(this.pos.x - p.pos.x, this.pos.z - p.pos.z) + this.side * 0.7; const v = yawVec(ang); const o = new Vector3(p.pos.x + v.x * (r + 0.7), 0, p.pos.z + v.z * (r + 0.7));
          if (!direct || d > r + 2.5) this.steer(target, this.def.run, dt, direct ? toP : undefined); else this.steer(o, d < r * 0.6 ? this.def.walk * 1.15 : this.def.walk * 0.85, dt, toP);
        }
        break;
      }
      case 'attack': { this.want.set(0, 0, 0); const at = this.atk; if (!at) { this.setState('fight'); break; } if (t >= at.def.cancel && at.def.next && this.chainNext) { const n = this.def.attacks.find(x => x.def.id === at.def.next); this.chainNext = false; if (n && d < n.max + 0.8 && p.alive) { this.startAttack(n.def, p); this.chainNext = g.rng.next() < (n.chainP ?? 0); break; } } if (done) { this.atk = null; A.stop(0.28); this.setState('fight'); this.rest = g.rng.range(...this.def.rest); this.pick = null; g.releaseToken(this); } break; }
      case 'hurt': this.want.set(0, 0, 0); if (this.stateT > this.hurtDur) { A.stop(0.22); this.setState('fight'); this.rest = Math.min(this.rest, 0.35); } break;
      case 'return': { A.lookYaw = 0; this.steer(this.home, this.def.walk * 1.3, dt); this.hp = Math.min(this.maxHp, this.hp + this.maxHp * 0.2 * dt); if (distXZ(this.pos, this.home) < 0.5) { this.engaged = false; this.want.set(0, 0, 0); this.yaw = turnToward(this.yaw, this.homeYaw, 3 * dt); if (Math.abs(angleDiff(this.yaw, this.homeYaw)) < 0.05) this.setState('idle'); } if (p.alive && this.sees()) this.setState('fight'); if (p.alive) this.seenT = this.sees() ? g.time : this.seenT; break; }
      default: this.want.set(0, 0, 0);
    }
  }
  private chainNext = false; fade?: (k: number) => void;
  private look(p: Actor) { const h = this.bonePos('head'), q = p.bonePos('head'); this.anim.lookYaw = angleDiff(this.yaw, yawOf(q.x - h.x, q.z - h.z)); this.anim.lookPitch = clamp(-Math.atan2(q.y - h.y, Math.hypot(q.x - h.x, q.z - h.z)), -0.5, 0.5); }
  private choose(d: number) { let tot = 0; const c = this.def.attacks.filter(a => a.weight > 0 && (this.cds.get(a.def.id) ?? 0) <= 0).map(a => { const w = a.weight * (d >= a.min && d <= a.max ? 3 : d > a.max ? 1 : 0.2); tot += w; return { a, w }; }); let r = this.game.rng.next() * tot; for (const x of c) { r -= x.w; if (r <= 0) return x.a; } return null; }
  private begin(a: FoeAttack) { this.cds.set(a.def.id, a.cd); this.startAttack(a.def, this.game.player); this.chainNext = !!a.def.next && this.game.rng.next() < (a.chainP ?? 0); this.want.set(0, 0, 0); this.pick = null; }
  takeHit(h: HitInfo) {
    if (!this.alive) return; this.hp -= h.dmg; const wasAsleep = this.state === 'sleep' || this.state === 'idle'; this.engaged = true; this.seenT = this.game.time; this.lockable = true; this.anim.feet.steppable = true; if (wasAsleep) { this.engaged = false; this.wake(true); }
    if (this.hp <= 0) { h.killed = true; this.react(h, 'heavy'); this.game.releaseToken(this); this.die(h.attacker); this.anim.lookYaw = 0; const D = this.def.deaths; this.anim.play(D[this.game.rng.int(D.length)]); this.anim.feet.steppable = false; this.game.after(0.35, () => this.dropWeapon()); return; }
    const at = this.atk; const hyper = at?.def.hyper && at.t >= at.def.hyper[0] && at.t <= at.def.hyper[1]; this.poise -= h.attack.poise * (h.heavy ? 1.15 : 1); this.poiseT = 2.5; const from = this.react(h, h.heavy ? 'heavy' : 'light');
    const broke = this.poise <= 0; if (hyper && !broke) return; if (this.def.stout && !broke && !h.heavy) return; if (broke) this.poise = this.maxPoise; const hv = broke || h.heavy; const spec = hv ? this.def.hurtHeavy : this.def.hurtLight; this.atk = null; this.game.releaseToken(this); this.anim.footIK = true; this.anim.play(spec); void from; this.hurtDur = hv ? 0.95 : 0.5; this.setState('hurt');
  }
}
