import { Quaternion, Vector3 } from 'three';
import type { Rig } from './rig';
import { angleDiff, clamp, damp, smooth } from '../core/math';

export type GroundFn = (x: number, y: number, z: number, out: { y: number; n: Vector3 }) => boolean;
interface Foot { ankle: number; ball: number; thigh: number; calf: number; mode: 'free' | 'plant' | 'step'; lock: Vector3; lockYaw: number; off: Vector3; offYaw: number; from: Vector3; fromYaw: number; t: number; dur: number; gy: number; gn: Vector3; out: Vector3 }
const g = { y: 0, n: new Vector3(0, 1, 0) };
/** World-space foot planter.
 *  While the clip says a foot is down it is pinned to the ground by its ball; if the body outruns it (lunges, turning wind-ups)
 *  it takes an actual step with an arc. Nothing in the game moves a planted foot. */
export class FootPlanter {
  feet: Foot[]; pelvisDrop = 0; enabled = true; onStep?: (side: 0 | 1, pos: Vector3, speed: number) => void; steppable = true; /** true while a gait clip drives the legs: a drifting stance foot is released into its swing instead of taking an extra step */ gait = false;
  private lastOut = [new Vector3(), new Vector3()];
  constructor(private rig: Rig) {
    this.feet = (['l', 'r'] as const).map(s => ({ ankle: rig.i('foot_' + s), ball: rig.i('ball_' + s), thigh: rig.i('thigh_' + s), calf: rig.i('calf_' + s), mode: 'free' as const, lock: new Vector3(), lockYaw: 0, off: new Vector3(), offYaw: 0, from: new Vector3(), fromYaw: 0, t: 0, dur: 0.18, gy: 0, gn: new Vector3(0, 1, 0), out: new Vector3() }));
  }
  reset() { for (const f of this.feet) { f.mode = 'free'; f.off.set(0, 0, 0); f.offYaw = 0; } this.pelvisDrop = 0; }
  /** pos/yaw/scale: actor transform. vel: actor world velocity for step prediction. con: clip contact 0..1 per foot. */
  solve(dt: number, pos: Vector3, yaw: number, scale: number, vel: Vector3, con: [number, number], ground: GroundFn | null, airborne = false) {
    const rig = this.rig; const Y = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw), Yi = Y.clone().invert();
    const toW = (v: Vector3) => v.multiplyScalar(scale).applyQuaternion(Y).add(pos); const toM = (v: Vector3) => v.sub(pos).applyQuaternion(Yi).multiplyScalar(1 / scale);
    if (!this.enabled || dt <= 0 && !this.enabled) return;
    const targets: { ball: Vector3; ank: Vector3; yaw: number }[] = [];
    let drop = 0;
    this.feet.forEach((f, k) => {
      const other = this.feet[1 - k];
      const ball = toW(rig.pos(f.ball)), ank = toW(rig.pos(f.ankle)); const fy = yaw; // foot yaw deviation is tracked relative to the actor yaw
      const c = airborne ? 0 : con[k];
      const cur = ball.clone(); let cy = fy;
      if (f.mode === 'plant') {
        const dx = ball.x - f.lock.x, dz = ball.z - f.lock.z, d = Math.hypot(dx, dz) / scale, dy = Math.abs(angleDiff(f.lockYaw, fy));
        const lim = c > 0.5 ? 0.13 : 0.1;
        if (c < 0.35 || (this.gait && d > 0.16)) { f.mode = 'free'; f.off.set(f.lock.x - ball.x, 0, f.lock.z - ball.z); f.offYaw = angleDiff(fy, f.lockYaw); }
        else if (this.steppable && !this.gait && (d > lim || dy > 0.6) && (other.mode !== 'step' || d > 0.42)) { f.mode = 'step'; f.from.copy(f.lock); f.fromYaw = f.lockYaw; f.t = 0; f.dur = clamp(0.2 - 0.02 * vel.length() / scale, 0.11, 0.2) * Math.sqrt(scale); }
        else if (d > 0.5) { f.lock.x = ball.x; f.lock.z = ball.z; }
      }
      if (f.mode === 'free') {
        const k2 = Math.exp(-dt / (0.055 * Math.sqrt(scale))); f.off.multiplyScalar(k2); f.offYaw *= k2;
        cur.x += f.off.x; cur.z += f.off.z; cy = fy + f.offYaw;
        if (c > 0.6 && !(this.gait && f.off.length() > 0.1 * scale)) { f.mode = 'plant'; f.lock.copy(cur); f.lockYaw = cy; this.onStep?.(k as 0 | 1, cur, vel.length()); }
      }
      let lift = 0;
      if (f.mode === 'step') {
        f.t += dt; const u = smooth(f.t / f.dur); const rem = Math.max(0, f.dur - f.t);
        const tx = ball.x + vel.x * rem * 0.9, tz = ball.z + vel.z * rem * 0.9;
        cur.x = f.from.x + (tx - f.from.x) * u; cur.z = f.from.z + (tz - f.from.z) * u; cy = f.fromYaw + angleDiff(f.fromYaw, fy) * u; lift = Math.sin(Math.PI * Math.min(1, f.t / f.dur)) * 0.085 * scale;
        if (f.t >= f.dur) { f.mode = 'plant'; f.lock.copy(cur); f.lockYaw = cy; lift = 0; this.onStep?.(k as 0 | 1, cur, vel.length()); }
      } else if (f.mode === 'plant') { cur.x = f.lock.x; cur.z = f.lock.z; cy = f.lockYaw; }
      // ground height and slope under the foot
      let gy = pos.y; const n = new Vector3(0, 1, 0);
      if (ground && !airborne && ground(cur.x, pos.y + 0.55 * scale, cur.z, g)) { if (Math.abs(g.y - pos.y) < 0.55 * scale) { gy = g.y; n.copy(g.n); } }
      f.gy = dt > 0 ? damp(f.gy || gy, gy, 22, dt) : gy; if (Math.abs(f.gy - gy) > 0.7 * scale) f.gy = gy;
      f.gn.lerp(n, dt > 0 ? 1 - Math.exp(-16 * dt) : 1).normalize();
      const dyG = f.gy - pos.y;
      const dYaw = angleDiff(fy, cy); const aOff = ank.clone().sub(ball).applyAxisAngle(new Vector3(0, 1, 0), dYaw);
      // tilt with the slope
      const tilt = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), f.gn); aOff.applyQuaternion(tilt);
      cur.y = ball.y + dyG + lift; const a = cur.clone().add(aOff);
      targets.push({ ball: cur, ank: a, yaw: dYaw }); f.out.copy(cur);
      const need = dyG < 0 ? dyG : 0; drop = Math.min(drop, need);
      (f as any)._tilt = tilt;
    });
    this.pelvisDrop = dt > 0 ? damp(this.pelvisDrop, drop, 14, dt) : drop;
    // keep both legs reachable: lower pelvis if a pinned foot is too far
    const pelM = this.pelvisDrop / scale; if (pelM !== 0) { rig.pel.y += pelM; rig.fk(); }
    let extra = 0;
    this.feet.forEach((f, k) => {
      const hip = rig.pos(f.thigh), t = toM(targets[k].ank.clone()); const l = legLen(rig, f) * 0.995; const h = Math.hypot(t.x - hip.x, t.z - hip.z);
      if (h < l) { const maxY = t.y + Math.sqrt(l * l - h * h); extra = Math.min(extra, maxY - hip.y); }
    });
    if (extra < 0) { rig.pel.y += Math.max(extra, -0.35); rig.fk(); }
    this.feet.forEach((f, k) => {
      const t = targets[k]; const tm = toM(t.ank.clone()); const dq = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), t.yaw);
      const tiltM = Yi.clone().multiply((f as any)._tilt).multiply(Y); const er = rig.rot(f.ankle, new Quaternion()).premultiply(dq).premultiply(tiltM);
      const pole = new Vector3(0, 0, 1).applyQuaternion(dq); rig.twoBone(f.thigh, f.calf, f.ankle, tm, 1, pole, er);
      this.lastOut[k].copy(t.ball);
    });
  }
}
function legLen(rig: Rig, f: Foot) { const s = rig.restT; const a = Math.hypot(s[f.calf * 3], s[f.calf * 3 + 1], s[f.calf * 3 + 2]), b = Math.hypot(s[f.ankle * 3], s[f.ankle * 3 + 1], s[f.ankle * 3 + 2]); return a + b; }
