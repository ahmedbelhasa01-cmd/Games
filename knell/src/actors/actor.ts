import { Group, Object3D, Quaternion, Vector3 } from 'three';
import { Animator } from '../anim/animator';
import type { ClipLibrary } from '../anim/clips';
import type { AttackDef, HitInfo, HitVolume, React } from '../combat/types';
import { HUMAN_HURT, Sweeper, type HurtDef, type Hurtbox } from '../combat/hit';
import type { Game } from '../game/game';
import { Layer, type Body, type Collider } from '../world/physics';
import { angleDiff, clamp, damp, turnToward, wrapAngle, yawOf } from '../core/math';
import type { CharacterModel } from './model';

let NEXT = 1;
const Y = new Vector3(0, 1, 0);
export interface ActorOpts { name: string; team: 'player' | 'foe'; model: CharacterModel; scale?: number; radius?: number; height?: number; hp: number; poise: number; hurt?: HurtDef[]; mass?: number }
export interface Running { def: AttackDef; t: number; hit: Map<number, Set<Actor>>; swung: Set<number>; clanged: Set<number>; target: Actor | null; pt: number; leap?: number }

/** Anything with a skeleton. Position is only ever changed by root motion, attack travel, knockback or locomotion, all through the capsule. */
export abstract class Actor {
  id = NEXT++; name: string; team: 'player' | 'foe'; pos = new Vector3(); yaw = 0; vel = new Vector3(); scale: number; radius: number; height: number; mass: number;
  maxHp: number; hp: number; maxPoise: number; poise: number; protected poiseT = 0; alive = true; anim: Animator; model: CharacterModel; root = new Group(); weapon: Object3D | null = null;
  hurt: Hurtbox[] = []; private hurtDefs: HurtDef[]; hittable = true; lockable = true; /** how far away it can be locked on to */ lockRange = 22; /** ignored by body separation */ ghost = false; state = 'move'; stateT = 0; atk: Running | null = null; sweeper: Sweeper; trackBones: string[] = [];
  /** seconds of remaining freeze after contact */ hitstop = 0; /** 0..1 local time scale */ timeScale = 1;
  protected want = new Vector3(); protected yVel = 0; grounded = true; private airT = 0; protected push = new Vector3(); protected col: Collider; protected half: number; protected dropped: { body: Body; node: Object3D; t: number } | null = null; gripKeep = 1; /** second phase */ rage = false; surface = 'stone'; lastHitBy: Actor | null = null; frozen = false; /** scripted walks pass through the fog: ground only, no walls */ noclip = false; volScale = 1;
  constructor(public game: Game, lib: ClipLibrary, o: ActorOpts) {
    this.name = o.name; this.team = o.team; this.scale = o.scale ?? 1; this.radius = o.radius ?? 0.34; this.height = o.height ?? 1.8 * this.scale; this.mass = o.mass ?? 1; this.maxHp = this.hp = o.hp; this.maxPoise = this.poise = o.poise; this.model = o.model; this.volScale = this.scale;
    this.anim = new Animator(lib, o.model.tweak); this.anim.rig.bindBones(o.model.bones); this.root.add(o.model.root); this.root.scale.setScalar(this.scale); game.scene.add(this.root); this.hurtDefs = o.hurt ?? HUMAN_HURT; this.hurt = this.hurtDefs.map(h => ({ limb: h.limb, a: new Vector3(), b: new Vector3(), r: h.r * this.scale, mul: h.mul ?? 1, surface: h.surface }));
    this.sweeper = new Sweeper(this); this.half = this.height / 2; this.col = game.phys.capsule(this.radius, this.height);
    this.anim.feet.onStep = (side, p, sp) => { if (this.alive && sp > 0.4) game.bus.emit('step', { who: this, pos: p.clone(), surface: this.surface, speed: sp, side }); };
  }
  setWeapon(node: Object3D | null) { if (this.weapon) this.root.remove(this.weapon); this.weapon = node; if (node) this.root.add(node); }
  weaponVolumes(): HitVolume[] { return []; }
  /** world transform of the weapon or a bone (rotation only; volumes scale by volScale) */
  attachTransform(at: string) {
    const q = new Quaternion().setFromAxisAngle(Y, this.yaw), p = new Vector3(); const a = this.anim;
    if (at === 'weapon') { p.copy(a.weaponPos); const w = a.weaponQuat; p.multiplyScalar(this.scale).applyQuaternion(q).add(this.pos); q.multiply(w); }
    else { const i = a.rig.i(at); a.rig.pos(i, p); p.multiplyScalar(this.scale).applyQuaternion(q).add(this.pos); q.multiply(a.rig.rot(i)); }
    return { p, q };
  }
  bonePos(n: string, out = new Vector3()) { return this.anim.rig.pos(this.anim.rig.i(n), out).multiplyScalar(this.scale).applyAxisAngle(Y, this.yaw).add(this.pos); }
  /** point the camera and enemies aim at */
  lockPoint(out = new Vector3()) { return this.bonePos('spine_03', out); }
  get forward() { return new Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }
  setState(s: string) { this.state = s; this.stateT = 0; }
  /** place without interpolation (spawn, respawn, cutscene hand-off) */
  teleport(p: Vector3, yaw: number) { this.pos.copy(p); this.yaw = yaw; this.vel.set(0, 0, 0); this.want.set(0, 0, 0); this.push.set(0, 0, 0); this.yVel = 0; this.anim.feet.reset(); this.anim.lv.x = this.anim.lv.z = 0; const g = { y: 0, n: new Vector3() }; if (this.game.phys.ground(p.x, p.y + 0.6, p.z, g, 3)) this.pos.y = g.y; this.sync(0); this.sweeper.record(); }

  // ---- attacks
  startAttack(def: AttackDef, target: Actor | null, blend?: number) {
    this.atk = { def, t: 0, pt: 0, hit: new Map(), swung: new Set(), clanged: new Set(), target }; this.anim.offOverride = def.off ?? null; this.anim.play(def.spec, blend); this.anim.endOverlay(0.12); this.setState('attack');
    const lead = def.active[0]?.t0 ?? def.fx?.[0]?.t ?? 0; this.game.bus.emit('tell', { who: this, attack: def.id, lead });
  }
  protected curveAt(k: readonly [number, number][] | undefined, t: number) { if (!k?.length) return 0; if (t <= k[0][0]) return k[0][1]; for (let i = 1; i < k.length; i++) if (t <= k[i][0]) { const [a, b] = [k[i - 1], k[i]]; return a[1] + ((b[1] - a[1]) * (t - a[0])) / Math.max(1e-5, b[0] - a[0]); } return k[k.length - 1][1]; }
  protected tickAttack(dt: number, move: Vector3) {
    const r = this.atk!; const d = r.def; r.pt = r.t; r.t = this.anim.act ? this.anim.act.t : r.t + dt; const t = r.t; let travel = 0;
    for (const [a, b, dist] of d.move ?? []) { const s = (x: number) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }; const k = (s(t) - s(r.pt)) * dist * this.scale; if (k) travel += k; }
    if (d.leap) { const [a, b, max, gap] = d.leap; if (r.leap === undefined && t >= a) r.leap = r.target ? clamp(Math.hypot(r.target.pos.x - this.pos.x, r.target.pos.z - this.pos.z) - gap, 0, max) : max * 0.5; if (r.leap !== undefined) { const s = (x: number) => clamp((x - a) / (b - a), 0, 1); travel += (s(t) - s(r.pt)) * r.leap; } }
    for (const f of d.fx ?? []) if (r.pt < f.t && t >= f.t && (!f.only2 || this.rage)) this.game.hazards.fire(this, d, f);
    if (travel > 0) { const f = this.forward; for (const o of this.team === 'player' ? this.game.foes : [this.game.player as Actor]) { if (!o.alive || o.ghost) continue; const dx = o.pos.x - this.pos.x, dz = o.pos.z - this.pos.z, along = dx * f.x + dz * f.z, side = Math.abs(dx * f.z - dz * f.x), reach = this.radius + o.radius; if (along > 0 && side < reach + 0.1) travel = Math.min(travel, Math.max(0, along - Math.sqrt(Math.max(0, reach * reach - side * side)) - (d.stop ?? 0.12) * this.scale)); } } if (travel) move.addScaledVector(this.forward, travel);
    if (r.target?.alive) for (const [until, rate] of d.track ?? []) if (t <= until) { const to = yawOf(r.target.pos.x - this.pos.x, r.target.pos.z - this.pos.z); this.yaw = turnToward(this.yaw, to, rate * dt); break; }
    let off = 1; for (const [a, b] of d.offFree ?? []) if (t >= a - 0.08 && t <= b) off = 0; this.anim.offIKTarget = this.anim.grip?.off !== undefined ? off : 0; this.anim.offSlide = d.offSlide ? this.curveAt(d.offSlide, t) : damp(this.anim.offSlide, 0, 12, dt);
  }
  /** called after every actor has posed, so hurtboxes are current */
  resolveHits(targets: readonly Actor[]) {
    const r = this.atk; if (r && this.alive) r.def.active.forEach((w, i) => {
      if (r.t <= w.t0 || r.pt >= w.t1 || r.t <= r.pt) return; const k = w.swing ?? i; let set = r.hit.get(k); if (!set) r.hit.set(k, (set = new Set()));
      if (!r.swung.has(k)) { r.swung.add(k); this.game.bus.emit('swing', { who: this, attack: r.def.id, weapon: this.weaponId, heavy: !!r.def.heavy, pos: this.attachTransform(w.vol?.[0].at ?? 'weapon').p }); }
      const span = r.t - r.pt, u0 = clamp((w.t0 - r.pt) / span, 0, 1), u1 = clamp((w.t1 - r.pt) / span, 0, 1);
      this.sweeper.sweep(w, u0, u1, targets, set, (t, h, pos, dir) => { if (!t.contact(this, r.def)) { set!.delete(t); return; } this.game.dealHit(this, t, r.def, h, pos, dir, w.mul ?? 1); });
      if (!r.clanged.has(k)) this.checkClang(r, k);
    });
    this.sweeper.record();
  }
  /** return false when the touch does not count (rolling) */
  contact(_by: Actor, _d: AttackDef) { return true; }
  get weaponId() { return 'none'; }
  private checkClang(r: Running, k: number) {
    const v = this.weaponVolumes()[0]; if (!v) return; const tr = this.attachTransform('weapon'); const a = new Vector3(...v.a).multiplyScalar(this.volScale).applyQuaternion(tr.q).add(tr.p), b = new Vector3(...v.b).multiplyScalar(this.volScale).applyQuaternion(tr.q).add(tr.p); const h = this.game.phys.raycast(a, b, Layer.FOOT);
    if (h && h.t > 0.02) { r.clanged.add(k); this.game.bus.emit('clang', { who: this, pos: h.pos, normal: h.n, heavy: !!r.def.heavy }); }
  }

  // ---- being hit
  /** directional reaction; angle is where the blow came from relative to facing (0 front, +-PI behind) */
  protected react(h: HitInfo, kind: React) {
    const a = this.anim; const dirYaw = yawOf(h.dir.x, h.dir.z); const travel = wrapAngle(dirYaw - this.yaw); const s = h.heavy ? 1 : 0.62; // travel 0 = pushed forward
    a.flinchX.v += Math.cos(travel) * 11 * s; a.flinchZ.v += -Math.sin(travel) * 11 * s; const from = yawOf(h.attacker.pos.x - this.pos.x, h.attacker.pos.z - this.pos.z); const push = h.attack.push ?? (h.heavy ? 1.5 : 0.8);
    const k = kind === 'down' ? 0 : push / this.mass; this.push.x -= Math.sin(from) * k * 5.2; this.push.z -= Math.cos(from) * k * 5.2; return angleDiff(this.yaw, from);
  }
  abstract takeHit(h: HitInfo): void;
  protected die(by: Actor | null) { if (!this.alive) return; this.alive = false; this.hp = 0; this.atk = null; this.hittable = false; this.anim.endOverlay(0.1); this.setState('dead'); this.game.bus.emit('death', { who: this, by }); }
  /** let go of the weapon and hand it to the physics engine */
  dropWeapon(kick = 1) {
    if (!this.weapon || this.dropped) return; const w = this.weapon; w.updateWorldMatrix(true, false); const p = new Vector3(), q = new Quaternion(), s = new Vector3(); w.matrixWorld.decompose(p, q, s); this.root.remove(w); w.position.copy(p); w.quaternion.copy(q); w.scale.copy(s); this.game.scene.add(w);
    const v = this.weaponVolumes()[0]; const L = v ? (v.b[1] * s.y) / 2 : 0.5; const body = this.game.phys.debris(p, q, [0.03 * s.x, L + 0.05, 0.02 * s.x], [0, L * 0.9, 0], this.vel.clone().multiplyScalar(0.6).add(new Vector3(0, 0.6 * kick, 0)), new Vector3(this.game.rng.range(-2, 2), this.game.rng.range(-2, 2), this.game.rng.range(-2, 2)).multiplyScalar(kick)); this.dropped = { body, node: w, t: 0 }; this.anim.grip = null; this.gripKeep = 0;
  }
  recoverWeapon(grip: Animator['grip']) { if (this.dropped) { this.game.phys.removeBody(this.dropped.body); const w = this.dropped.node; w.scale.setScalar(1); this.root.add(w); this.dropped = null; } this.anim.grip = grip; this.gripKeep = 1; }

  // ---- frame
  abstract think(dt: number): void;
  /** desired displacement for this frame, filled by think() through want / root motion */
  update(rawDt: number) {
    let dt = rawDt * this.timeScale; if (this.hitstop > 0) { this.hitstop -= rawDt; dt *= 0.04; } if (this.frozen) return this.sync(rawDt);
    this.stateT += dt; this.poiseT -= dt; if (this.poiseT <= 0) this.poise = Math.min(this.maxPoise, this.poise + this.maxPoise * 0.5 * dt); this.think(dt);
    const a = this.anim; const c = Math.cos(this.yaw), s = Math.sin(this.yaw); const wx = this.want.x, wz = this.want.z; a.update(dt, { x: (wx * c - wz * s) / this.scale, z: (wx * s + wz * c) / this.scale });
    const mv = new Vector3(); if (a.act) { const [rx, rz] = a.rmOut; mv.set((rx * c + rz * s) * this.scale, 0, (-rx * s + rz * c) * this.scale); if (this.actMoves) mv.addScaledVector(this.want, dt); } else mv.set(wx * dt, 0, wz * dt);
    if (this.atk) this.tickAttack(dt, mv);
    this.push.multiplyScalar(Math.exp(-9 * dt)); mv.addScaledVector(this.push, dt);
    if (!this.atk) { a.offOverride = null; a.offSlide = damp(a.offSlide, 0, 12, dt); } this.moveBy(mv, dt); if (dt > 0) a.gripRW = damp(a.gripRW, this.gripKeep, 14, dt);
    a.finish(dt, this.pos, this.yaw, this.scale, this.vel, this.game.phys.ground, !this.grounded && this.airT > 0.12); this.sync(rawDt);
  }
  /** true while an action clip should still accept locomotion velocity */ protected actMoves = false;
  moveBy(mv: Vector3, dt: number) {
    if (dt <= 0) return; const ox = this.pos.x, oy = this.pos.y, oz = this.pos.z; /* zero, not a small push down: Rapier's controller drops horizontal movement on some frames otherwise; snap-to-ground holds the contact */ this.yVel = this.grounded ? 0 : Math.max(-30, this.yVel - 20 * dt); mv.y = this.yVel * dt; if (this.noclip) { this.pos.x += mv.x; this.pos.z += mv.z; if (this.game.phys.ground(this.pos.x, this.pos.y + 0.6, this.pos.z, G, 1.6)) this.pos.y = G.y; this.grounded = true; } else this.grounded = this.game.phys.move(this.col, this.pos, this.half, mv); this.airT = this.grounded ? 0 : this.airT + dt; if (this.grounded && this.yVel < -8) this.landed(-this.yVel);
    this.vel.set((this.pos.x - ox) / dt, (this.pos.y - oy) / dt, (this.pos.z - oz) / dt); const g = G; if (this.game.phys.ground(this.pos.x, this.pos.y + 0.5, this.pos.z, g, 1.2)) this.surface = this.game.phys.lastSurface;
  }
  protected landed(_speed: number) {}
  /** separation against other actors, applied through the capsule so nobody is pushed into a wall */
  nudge(dx: number, dz: number) { this.game.phys.move(this.col, this.pos, this.half, new Vector3(dx, 0, dz)); }
  sync(rawDt: number) {
    const a = this.anim; this.root.position.copy(this.pos); this.root.rotation.y = this.yaw; a.rig.writeBones(); if (this.weapon && !this.dropped) { this.weapon.position.copy(a.weaponPos); this.weapon.quaternion.copy(a.weaponQuat); }
    if (this.dropped) { const { body, node } = this.dropped; const t = body.translation(), r = body.rotation(); node.position.set(t.x, t.y, t.z); node.quaternion.set(r.x, r.y, r.z, r.w); this.dropped.t += rawDt; }
    this.hurtDefs.forEach((d, i) => { const h = this.hurt[i]; this.bonePos(d.a, h.a); this.bonePos(d.b, h.b); if (d.ext) { const v = h.b.clone().sub(h.a); const l = v.length() || 1; h.b.addScaledVector(v, (d.ext * this.scale) / l); } }); this.model.update?.(rawDt, this);
  }
  dispose() { this.game.scene.remove(this.root); if (this.dropped) { this.game.scene.remove(this.dropped.node); this.game.phys.removeBody(this.dropped.body); } this.game.phys.freeCapsule(this.col); this.model.dispose?.(); }
}
const G = { y: 0, n: new Vector3() };
