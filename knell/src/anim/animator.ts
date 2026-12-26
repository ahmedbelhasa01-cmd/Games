import { Quaternion, Vector3 } from 'three';
import { blendPose, ClipLibrary, Pose, sampleClip, sampleRm, type Clip } from './clips';
import { Inertializer } from './inertia';
import { FootPlanter, type GroundFn } from './feet';
import { applyGrip, handSocket, makeGrip, type GripPose } from './grip';
import { Rig } from './rig';
import { angleDiff, clamp, clamp01, damp, MonoCurve, Spring } from '../core/math';

/** One attack / roll / reaction: a clip played through a game-time -> clip-time warp. */
export interface ActionSpec { clip: string; warp?: readonly (readonly [number, number])[]; dur?: number; rm?: number; rmSide?: number; blendIn?: number; mirror?: boolean; /** pelvis height offset over game time, metres */ lift?: readonly (readonly [number, number])[]; /** extra spine pitch / yaw over game time, radians: weight and settle the clip lacks */ lean?: readonly (readonly [number, number])[]; twist?: readonly (readonly [number, number])[]; /** weight over game time of pulling the weapon head to lowY (model metres above the floor): tall swingers, short targets */ low?: readonly (readonly [number, number])[]; lowY?: number; /** metres the grip slides toward the butt over game time */ slide?: readonly (readonly [number, number])[] }
export interface LocoSet { idle: string; walk: string; run: string; sprint: string; /** m/s where each gait is pure */ vWalk: number; vRun: number; vSprint: number; upper?: string; upperW?: number; idleUpper?: string; idleRate?: number; walkRate?: number }
export interface GripSpec { pos: [number, number, number]; rot: [number, number, number]; /** off-hand grip point along the weapon's -Y handle, metres; undefined = one-handed */ off?: number; offRot?: [number, number, number]; carry?: { bone: string } }

export class Animator {
  rig: Rig; pose: Pose; private tmp: Pose; private tmp2: Pose; inert: Inertializer; feet: FootPlanter;
  // locomotion
  phase = 0; lv = { x: 0, z: 0 }; private spd = 0; private warpYaw = 0; private rev = 0; loco!: LocoSet; private idleT = 0;
  // action
  act: { spec: ActionSpec; clip: Clip; curve: MonoCurve | null; lift: MonoCurve | null; lean: MonoCurve | null; twist: MonoCurve | null; low: MonoCurve | null; slide: MonoCurve | null; t: number; dur: number } | null = null; /** distance from grip to weapon head, model metres */ tip = 1; /** the weapon head may not sink below this height, model metres (null = off) */ tipFloor: number | null = null; private slideS = 0; private leanS = 0; private twistS = 0;
  // overlay (upper body)
  ov: { clip: Clip; curve: MonoCurve | null; t: number; dur: number; w: number; target: number; fade: number; mask: Float32Array; hold: boolean } | null = null;
  masks: Record<'upper' | 'arms' | 'armR' | 'armL', Float32Array>;
  gripR: GripPose; gripL: GripPose; gripRW = 1; gripLW = 0; sock: ReturnType<typeof handSocket>; sockL: ReturnType<typeof handSocket>;
  weaponPos = new Vector3(); weaponQuat = new Quaternion(); grip: GripSpec | null = null; offIK = 0; offIKTarget = 0; offSlide = 0; /** per-attack off-hand position; the hand lets go, travels and re-grips when it changes sides */ offOverride: number | null = null; private offCur = 0;
  // procedural additive
  flinchX = new Spring(0, 0, 15, 0.42); flinchZ = new Spring(0, 0, 15, 0.42); leanX = 0; leanZ = 0; lookYaw = 0; lookPitch = 0; private lookYawS = 0; private lookPitchS = 0; lookW = 1; private backLean = 0;
  breathe = 0; time = 0; pelScale = 1; footIK = true; rmOut: [number, number] = [0, 0]; con: [number, number] = [1, 1]; spineAdd = new Vector3();
  constructor(public lib: ClipLibrary, tweak?: (n: string, t: Vector3) => void) {
    this.rig = new Rig(lib, tweak); this.pose = new Pose(lib.nb); this.tmp = new Pose(lib.nb); this.tmp2 = new Pose(lib.nb); this.inert = new Inertializer(lib.nb); this.feet = new FootPlanter(this.rig);
    this.gripR = makeGrip(this.rig, 'r'); this.gripL = makeGrip(this.rig, 'l'); this.sock = handSocket(this.rig, 'r'); this.sockL = handSocket(this.rig, 'l');
    const m = (roots: Record<string, number>) => { const a = new Float32Array(lib.nb); for (let i = 0; i < lib.nb; i++) { const n = lib.rig.names[i]; if (n in roots) a[i] = roots[n]; else if (lib.rig.parent[i] >= 0) a[i] = a[lib.rig.parent[i]]; } return a; };
    this.masks = { upper: m({ spine_01: 0.35, spine_02: 0.75, spine_03: 1 }), arms: m({ clavicle_l: 1, clavicle_r: 1 }), armR: m({ clavicle_r: 1 }), armL: m({ clavicle_l: 1 }) };
  }
  play(spec: ActionSpec, blend?: number) {
    const clip = this.lib.get(spec.clip); const curve = spec.warp ? new MonoCurve(spec.warp) : null;
    this.act = { spec, clip, curve, lift: spec.lift ? new MonoCurve(spec.lift) : null, lean: spec.lean ? new MonoCurve(spec.lean) : null, twist: spec.twist ? new MonoCurve(spec.twist) : null, low: spec.low ? new MonoCurve(spec.low) : null, slide: spec.slide ? new MonoCurve(spec.slide) : null, t: 0, dur: spec.dur ?? (spec.warp ? spec.warp[spec.warp.length - 1][0] : clip.dur) };
    this.inert.request(blend ?? spec.blendIn ?? 0.14);
  }
  stop(blend = 0.22) { if (this.act) { this.act = null; this.inert.request(blend); } }
  setLoco(l: LocoSet, blend = 0.25) { if (this.loco !== l) { this.loco = l; this.inert.request(blend); } }
  overlay(clip: string, o: { warp?: readonly (readonly [number, number])[]; dur?: number; fade?: number; mask?: keyof Animator['masks']; hold?: boolean } = {}) {
    const c = this.lib.get(clip); const curve = o.warp ? new MonoCurve(o.warp) : null;
    this.ov = { clip: c, curve, t: 0, dur: o.dur ?? (o.warp ? o.warp[o.warp.length - 1][0] : c.dur), w: this.ov ? this.ov.w * 0.5 : 0, target: 1, fade: o.fade ?? 0.12, mask: this.masks[o.mask ?? 'upper'], hold: !!o.hold };
    this.inert.request(o.fade ?? 0.12);
  }
  endOverlay(fade = 0.2) { if (this.ov) { this.ov.target = 0; this.ov.fade = fade; this.ov.hold = false; } }
  /** advance time and evaluate the animation pose (before foot planting). returns root motion through rmOut (model space metres, unscaled). */
  update(dt: number, vel: { x: number; z: number }) {
    this.time += dt; this.rmOut[0] = this.rmOut[1] = 0; const P = this.pose, lib = this.lib;
    this.lv.x = damp(this.lv.x, vel.x, 14, dt); this.lv.z = damp(this.lv.z, vel.z, 14, dt);
    if (this.act) {
      const a = this.act, t0 = a.t; a.t = Math.min(a.dur, a.t + dt); const c0 = a.curve ? a.curve.at(t0) : t0, c1 = a.curve ? a.curve.at(a.t) : a.t;
      const r0: [number, number] = [0, 0], r1: [number, number] = [0, 0]; sampleRm(a.clip, c0, r0); sampleRm(a.clip, c1, r1);
      const k = a.spec.rm ?? 1; this.rmOut[0] = (r1[0] - r0[0]) * k * (a.spec.rmSide ?? 1); this.rmOut[1] = (r1[1] - r0[1]) * k;
      sampleClip(a.clip, c1, P); if (a.lift) P.pel[1] += a.lift.at(a.t); this.warpYaw = damp(this.warpYaw, 0, 14, dt);
    } else this.evalLoco(dt, P);
    if (this.ov) {
      const o = this.ov; o.t += dt; if (o.t >= o.dur && !o.hold) o.target = 0; o.w += clamp(o.target - o.w, -dt / o.fade, dt / o.fade); const ct = o.curve ? o.curve.at(Math.min(o.t, o.dur)) : o.clip.loop ? o.t : Math.min(o.t, o.dur);
      sampleClip(o.clip, ct, this.tmp); blendPose(P, this.tmp, o.w, P, o.mask); if (o.w <= 0 && o.target === 0) this.ov = null;
    }
    this.inert.apply(P, dt); this.con[0] = P.conL; this.con[1] = P.conR;
    const rig = this.rig; rig.setPose(P, this.pelScale);
    applyGrip(rig, this.gripR, this.gripRW); applyGrip(rig, this.gripL, this.gripLW); rig.fk(); this.additive(dt);
  }
  private evalLoco(dt: number, P: Pose) {
    const L = this.loco, lib = this.lib, v = Math.hypot(this.lv.x, this.lv.z); this.spd = v; this.idleT += dt * (L.idleRate ?? 1);
    let th = v > 0.15 ? Math.atan2(this.lv.x, this.lv.z) : 0; // movement direction relative to facing
    const back = this.rev > 0.5 ? Math.abs(th) > 1.45 : Math.abs(th) > 1.9; this.rev = back ? 1 : 0; if (back) th = angleDiff(Math.PI, th);
    if (Math.abs(angleDiff(this.warpYaw, th)) > 2.0) this.inert.request(0.22);
    this.warpYaw = damp(this.warpYaw, clamp(th, -1.45, 1.45), 11, dt);
    const idle = lib.get(L.idle), walk = lib.get(L.walk), run = lib.get(L.run), spr = lib.get(L.sprint);
    // gait weights
    const wMove = clamp01(v / (L.vWalk * 0.55)); let a = walk, b = run, u = clamp01((v - L.vWalk) / (L.vRun - L.vWalk)); if (v > L.vRun) { a = run; b = spr; u = clamp01((v - L.vRun) / (L.vSprint - L.vRun)); }
    const stride = (c: Clip) => c.speed * c.dur;
    const st = (stride(a) * (1 - u) + stride(b) * u) * this.pelScale; const rate = clamp(v / Math.max(0.2, st), 0, 2.4); const maxLow = v < L.vWalk ? (L.walkRate ?? 1.35) : 99; const r = Math.min(rate, maxLow);
    this.phase = (this.phase + dt * r * (back ? -1 : 1) + 1) % 1;
    const at = (c: Clip, out: Pose) => sampleClip(c, ((this.phase + c.phase) % 1) * c.dur, out);
    at(a, P); if (u > 0.001) { at(b, this.tmp2); blendPose(P, this.tmp2, u, P); }
    if (wMove < 1) { sampleClip(idle, this.idleT, this.tmp2); blendPose(this.tmp2, P, wMove, P); if (wMove < 0.4) { P.conL = P.conR = 1; } }
    if (L.upper) { sampleClip(lib.get(L.upper), this.idleT, this.tmp2); blendPose(P, this.tmp2, (L.upperW ?? 0.8) * (wMove), P, this.masks.arms); }
    if (L.idleUpper) { sampleClip(lib.get(L.idleUpper), this.idleT, this.tmp2); blendPose(P, this.tmp2, 1, P, this.masks.arms); }
  }
  private additive(dt: number) {
    const rig = this.rig, q = new Quaternion(), X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1); const s1 = rig.i('spine_01'), s2 = rig.i('spine_02'), s3 = rig.i('spine_03'), pel = 1;
    if (Math.abs(this.warpYaw) > 0.003) { // orientation warp: hips follow travel, chest keeps facing the target
      rig.rotateModel(pel, q.setFromAxisAngle(Y, this.warpYaw)); rig.fkChain(pel); for (const [b, k] of [[s1, 0.34], [s2, 0.33], [s3, 0.25]] as const) { rig.rotateModel(b, q.setFromAxisAngle(Y, -this.warpYaw * k)); rig.fkChain(b); }
      // pelvis pivots about the root so the feet orbit with it
      rig.pel.applyAxisAngle(Y, this.warpYaw); rig.fk();
    }
    this.backLean = damp(this.backLean, !this.act && this.rev > 0.5 && this.spd > 0.6 ? clamp01(this.spd / 3) : 0, 8, dt); if (this.backLean > 0.01) { rig.rotateModel(pel, q.setFromAxisAngle(X, -0.16 * this.backLean)); rig.fkChain(pel); }
    const fx = this.flinchX.step(dt), fz = this.flinchZ.step(dt);
    this.leanS = damp(this.leanS, this.act?.lean?.at(this.act.t) ?? 0, 22, dt); this.twistS = damp(this.twistS, this.act?.twist?.at(this.act.t) ?? 0, 22, dt);
    const lx = fx + this.leanS - 0.24 * this.backLean + this.leanX + this.spineAdd.x, lz = fz + this.leanZ + this.spineAdd.z, ly = this.spineAdd.y + this.twistS;
    if (Math.abs(lx) + Math.abs(lz) + Math.abs(ly) > 0.001) for (const [b, k] of [[s1, 0.4], [s2, 0.35], [s3, 0.25]] as const) { q.setFromAxisAngle(X, lx * k); rig.rotateModel(b, q); rig.fkChain(b); q.setFromAxisAngle(Z, lz * k); rig.rotateModel(b, q); rig.fkChain(b); if (ly) { q.setFromAxisAngle(Y, ly * k); rig.rotateModel(b, q); rig.fkChain(b); } }
    this.lookYawS = damp(this.lookYawS, clamp(this.lookYaw, -1.1, 1.1) * this.lookW, 7, dt); this.lookPitchS = damp(this.lookPitchS, clamp(this.lookPitch, -0.5, 0.6) * this.lookW, 7, dt);
    if (Math.abs(this.lookYawS) + Math.abs(this.lookPitchS) > 0.01) for (const [b, k] of [['neck_01', 0.4], ['head', 0.6]] as const) { const i = rig.i(b); q.setFromAxisAngle(Y, this.lookYawS * k); rig.rotateModel(i, q); rig.fkChain(i); q.setFromAxisAngle(X.set(Math.cos(this.lookYawS), 0, -Math.sin(this.lookYawS)), this.lookPitchS * k); rig.rotateModel(i, q); rig.fkChain(i); X.set(1, 0, 0); }
  }
  /** plant feet, then place the weapon in the right hand and pull the off-hand onto the handle */
  finish(dt: number, pos: Vector3, yaw: number, scale: number, vel: Vector3, ground: GroundFn | null, airborne = false) {
    this.feet.gait = !this.act && this.spd > 1.6; if (this.footIK) this.feet.solve(dt, pos, yaw, scale, vel, this.con, ground, airborne);
    this.solveWeapon(dt);
  }
  /** swing the right arm and part of the spine about the shoulder so the weapon head passes at a chosen height; the off-hand follows through IK */
  private aimLow() {
    const a = this.act, w = clamp01(a?.low?.at(a.t) ?? 0); if (w < 0.01 || !a) return; const rig = this.rig, h = rig.i('hand_r'), sh = rig.i('upperarm_r'), y = a.spec.lowY ?? 0.42, q = new Quaternion();
    const solve = () => { const tip = new Vector3(0, this.tip, 0).applyQuaternion(rig.rot(h, new Quaternion()).multiply(this.sock.quat)).add(rig.pos(h, new Vector3())), p = rig.pos(sh, new Vector3()), d = tip.sub(p), r = Math.hypot(d.x, d.z), R = d.length(); const want = Math.asin(clamp((y - p.y) / R, -0.95, 0.95)); const al = clamp(want - Math.atan2(d.y, r), -1.1, 0.4); return { al: al * w, ax: new Vector3(-d.z / (r || 1), 0, d.x / (r || 1)) }; };
    let s = solve(); for (const [b, k] of [['spine_01', 0.14], ['spine_02', 0.14], ['spine_03', 0.12]] as const) { const i = rig.i(b); rig.rotateModel(i, q.setFromAxisAngle(s.ax, s.al * k)); rig.fkChain(i); }
    s = solve(); rig.rotateModel(sh, q.setFromAxisAngle(s.ax, s.al)); rig.fkChain(sh);
  }
  /** keep a big weapon out of the floor: raise the arm about the shoulder just enough */
  private clampFloor(y: number) {
    const rig = this.rig, h = rig.i('hand_r'), sh = rig.i('upperarm_r'); const tip = new Vector3(0, this.tip + this.slideS, 0).applyQuaternion(rig.rot(h, new Quaternion()).multiply(this.sock.quat)).add(rig.pos(h, new Vector3())); if (tip.y >= y) return; const p = rig.pos(sh, new Vector3()), d = tip.sub(p), r = Math.hypot(d.x, d.z), R = d.length(); const al = clamp(Math.asin(clamp((y - p.y) / R, -0.99, 0.99)) - Math.atan2(d.y, r), 0, 0.9); rig.rotateModel(sh, new Quaternion().setFromAxisAngle(new Vector3(-d.z / (r || 1), 0, d.x / (r || 1)), al)); rig.fkChain(sh);
  }
  solveWeapon(dt: number) {
    const rig = this.rig, h = rig.i('hand_r'), g = this.grip; if (!g) return; this.slideS = damp(this.slideS, this.act?.slide?.at(this.act.t) ?? 0, 16, dt); this.aimLow(); if (this.tipFloor !== null) this.clampFloor(this.tipFloor); const hq = rig.rot(h, new Quaternion()), hp = rig.pos(h, new Vector3());
    this.weaponQuat.copy(hq).multiply(this.sock.quat).multiply(eul(g.rot)); this.weaponPos.set(g.pos[0], g.pos[1] + this.slideS, g.pos[2]).applyQuaternion(this.sock.quat).add(this.sock.pos).applyQuaternion(hq).add(hp);
    const goal = (this.offOverride ?? g.off ?? 0) + this.offSlide; const regrip = Math.abs(goal - this.offCur) > 0.22; if (regrip && this.offIK < 0.12) this.offCur = goal; else if (!regrip) this.offCur = damp(this.offCur, goal, 16, dt);
    this.offIK = damp(this.offIK, g.off !== undefined && !regrip ? this.offIKTarget : 0, 16, dt); this.gripLW = Math.max(this.gripLWBase, g.off !== undefined ? this.offIK : 0);
    if (g.off !== undefined && this.offIK > 0.01) {
      const hl = rig.i('hand_l'); const up = new Vector3(0, 1, 0).applyQuaternion(this.weaponQuat); const gp = this.weaponPos.clone().addScaledVector(up, -this.offCur);
      // left socket: +Y out of the thumb side along the handle, palm facing the haft
      const want = this.weaponQuat.clone().multiply(eul(g.offRot ?? [0, 0, 0])); // orientation of left fist frame
      const hlq = want.multiply(this.sockL.quat.clone().invert()); const cur = rig.rot(hl, new Quaternion());
      // free twist about the handle: choose the twist closest to the animated wrist
      let best = hlq, bd = -1; const ax = up; for (let k = 0; k < 16; k++) { const c = new Quaternion().setFromAxisAngle(ax, (k / 16) * Math.PI * 2).multiply(hlq); const d = Math.abs(c.dot(cur)); if (d > bd) { bd = d; best = c; } }
      if (!this.offTwist) this.offTwist = best.clone(); 
      const rel = hq.clone().invert().multiply(best); if (!this.offRel) this.offRel = rel.clone(); if (this.offRel.dot(rel) < 0) rel.set(-rel.x, -rel.y, -rel.z, -rel.w); this.offRel.slerp(rel, dt > 0 ? 1 - Math.exp(-14 * dt) : 1); // smooth in weapon space
      const fin = hq.clone().multiply(this.offRel); const wrist = gp.clone().sub(this.sockL.pos.clone().applyQuaternion(fin));
      this.drawIn(wrist, hq, hp); // both hands must reach: bring the hilt to the short arm
      const el = new Vector3(0.55, -0.8, -0.25); rig.twoBone(rig.i('upperarm_l'), rig.i('lowerarm_l'), hl, wrist, this.offIK, el, fin);
    } else this.offRel = null;
  }
  /** when the left arm is too short for the handle, the shoulder reaches and the right hand draws the weapon in by the rest; the blade keeps its angle */
  private drawIn(wrist: Vector3, hq: Quaternion, hp: Vector3) {
    const rig = this.rig, ul = rig.i('upperarm_l'), ll = rig.i('lowerarm_l'), hl = rig.i('hand_l'), cl = rig.i('clavicle_l'), ur = rig.i('upperarm_r'), lr = rig.i('lowerarm_r'), hr = rig.i('hand_r'); const V = () => new Vector3();
    const len = rig.pos(ul, V()).distanceTo(rig.pos(ll, V())) + rig.pos(ll, V()).distanceTo(rig.pos(hl, V())), max = len * 0.975, soft = 0.03; const over = () => { const e = wrist.distanceTo(rig.pos(ul, V())) - max; return e <= -soft ? 0 : e < soft ? (e + soft) ** 2 / (4 * soft) : e; };
    let e = over(); if (e <= 1e-4) return; const c = rig.pos(cl, V()), arm = rig.pos(ul, V()).sub(c), q = new Quaternion().setFromUnitVectors(arm.clone().normalize(), wrist.clone().sub(c).normalize()); const ang = 2 * Math.acos(clamp(Math.abs(q.w), 0, 1)); if (ang > 1e-3) { rig.rotateModel(cl, new Quaternion().slerp(q.w < 0 ? new Quaternion(-q.x, -q.y, -q.z, -q.w) : q, Math.min(1, (0.42 * clamp01(e / 0.12)) / ang) * this.offIK)); rig.fkChain(cl); }
    e = over(); if (e <= 1e-4) return; const d = rig.pos(ul, V()).sub(wrist).normalize().multiplyScalar(e * this.offIK); const s = rig.pos(ur, V()), el = rig.pos(lr, V()), to = hp.clone().add(d); const pole = el.sub(s.clone().add(hp).multiplyScalar(0.5)).addScaledVector(new Vector3(-0.55, -0.8, -0.25), 0.03).normalize();
    rig.twoBone(ur, lr, hr, to, 1, pole, hq.clone()); const got = rig.pos(hr, V()).sub(hp); this.weaponPos.add(got); wrist.add(got);
  }
  gripLWBase = 0; private offTwist: Quaternion | null = null; private offRel: Quaternion | null = null;
}
const eul = (r: [number, number, number]) => { const q = new Quaternion(); const k = Math.PI / 180; const x = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), r[0] * k), y = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), r[1] * k), z = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), r[2] * k); return q.copy(y).multiply(x).multiply(z); };
