import { Quaternion, Vector3 } from 'three';
import type { Actor } from '../actors/actor';
import type { ActiveWindow, HitVolume } from './types';
import { clamp01 } from '../core/math';

export interface HurtDef { limb: string; a: string; b: string; r: number; /** extends past bone b along a->b, metres */ ext?: number; mul?: number; surface?: string }
export interface Hurtbox { limb: string; a: Vector3; b: Vector3; r: number; mul: number; surface?: string }
/** Humanoid per-limb hurtboxes. */
export const HUMAN_HURT: HurtDef[] = [
  { limb: 'head', a: 'neck_01', b: 'head', r: 0.13, ext: 0.12, mul: 1.1 }, { limb: 'chest', a: 'spine_02', b: 'neck_01', r: 0.19 }, { limb: 'hips', a: 'pelvis', b: 'spine_02', r: 0.17 },
  { limb: 'armL', a: 'upperarm_l', b: 'lowerarm_l', r: 0.075 }, { limb: 'foreL', a: 'lowerarm_l', b: 'hand_l', r: 0.065, ext: 0.08 }, { limb: 'armR', a: 'upperarm_r', b: 'lowerarm_r', r: 0.075 }, { limb: 'foreR', a: 'lowerarm_r', b: 'hand_r', r: 0.065, ext: 0.08 },
  { limb: 'thighL', a: 'thigh_l', b: 'calf_l', r: 0.1 }, { limb: 'shinL', a: 'calf_l', b: 'foot_l', r: 0.075, ext: 0.05 }, { limb: 'thighR', a: 'thigh_r', b: 'calf_r', r: 0.1 }, { limb: 'shinR', a: 'calf_r', b: 'foot_r', r: 0.075, ext: 0.05 },
];

/** closest points between segments p1q1 and p2q2; returns squared distance */
const d1 = new Vector3(), d2 = new Vector3(), r0 = new Vector3();
export function segSeg(p1: Vector3, q1: Vector3, p2: Vector3, q2: Vector3, c1: Vector3, c2: Vector3) {
  d1.subVectors(q1, p1); d2.subVectors(q2, p2); r0.subVectors(p1, p2); const a = d1.dot(d1), e = d2.dot(d2), f = d2.dot(r0); let s = 0, t = 0;
  if (a <= 1e-9 && e <= 1e-9) { /* points */ } else if (a <= 1e-9) t = clamp01(f / e); else { const c = d1.dot(r0); if (e <= 1e-9) s = clamp01(-c / a); else { const b = d1.dot(d2), den = a * e - b * b; s = den > 1e-9 ? clamp01((b * f - c * e) / den) : 0; t = (b * s + f) / e; if (t < 0) { t = 0; s = clamp01(-c / a); } else if (t > 1) { t = 1; s = clamp01((b - c) / a); } } }
  c1.copy(p1).addScaledVector(d1, s); c2.copy(p2).addScaledVector(d2, t); return c1.distanceToSquared(c2);
}
export interface SweptSeg { a: Vector3; b: Vector3; r: number; t: number; hit: boolean }
interface Track { p: Vector3; q: Quaternion }
/** Sweeps every volume of the active windows from last frame's transform to this frame's in small rotational steps. */
export class Sweeper {
  private prev = new Map<string, Track>(); /** last few substeps, for the debug view and trails */ segs: SweptSeg[] = []; time = 0;
  constructor(private owner: Actor) {}
  /** record transforms every frame (also outside active windows) so the first active frame sweeps from the true previous pose */
  record() { const o = this.owner; for (const k of ['weapon', ...o.trackBones]) { const t = o.attachTransform(k); const p = this.prev.get(k); if (p) { p.p.copy(t.p); p.q.copy(t.q); } else this.prev.set(k, { p: t.p.clone(), q: t.q.clone() }); } }
  sweep(w: ActiveWindow, u0: number, u1: number, targets: readonly Actor[], already: Set<Actor>, onHit: (t: Actor, h: Hurtbox, pos: Vector3, dir: Vector3) => void) {
    const o = this.owner, vols: HitVolume[] = w.vol ?? o.weaponVolumes(); const s = o.volScale; const A = new Vector3(), B = new Vector3(), c1 = new Vector3(), c2 = new Vector3(), pp = new Vector3(), qq = new Quaternion();
    for (const v of vols) {
      const now = o.attachTransform(v.at); const pr = this.prev.get(v.at) ?? now; const ang = pr.q.angleTo(now.q), dist = pr.p.distanceTo(now.p); const n = Math.min(14, Math.max(1, Math.ceil(ang / 0.1), Math.ceil(dist / (0.12 * s))));
      let la: Vector3 | null = null, lb: Vector3 | null = null;
      for (let i = 0; i <= n; i++) {
        const u = u0 + (u1 - u0) * (i / n); pp.lerpVectors(pr.p, now.p, u); qq.slerpQuaternions(pr.q, now.q, u); A.set(...v.a).multiplyScalar(s).applyQuaternion(qq).add(pp); B.set(...v.b).multiplyScalar(s).applyQuaternion(qq).add(pp); const r = v.r * s;
        const seg: SweptSeg = { a: A.clone(), b: B.clone(), r, t: this.time, hit: false }; this.segs.push(seg);
        for (const t of targets) {
          if (already.has(t) || !t.hittable) continue; if (Math.hypot(t.pos.x - pp.x, t.pos.z - pp.z) > 7 * s + 3) continue; let best = 1e9, bh: Hurtbox | null = null; const bp = new Vector3();
          for (const h of t.hurt) { const rr = r + h.r; const d = segSeg(A, B, h.a, h.b, c1, c2); if (d < rr * rr && d - h.r * h.r < best) { best = d - h.r * h.r; bh = h; const dd = Math.sqrt(d) || 1e-6; bp.copy(c2).addScaledVector(c1.clone().sub(c2), Math.min(1, h.r / dd)); } }
          if (bh) { const dir = la && lb ? A.clone().add(B).sub(la).sub(lb).multiplyScalar(0.5) : now.p.clone().sub(pr.p).add(new Vector3(Math.sin(o.yaw), 0, Math.cos(o.yaw)).multiplyScalar(0.05)); if (dir.lengthSq() < 1e-8) dir.set(Math.sin(o.yaw), 0, Math.cos(o.yaw)); seg.hit = true; already.add(t); onHit(t, bh, bp.clone(), dir.normalize()); }
        }
        la = seg.a; lb = seg.b;
      }
    }
    if (this.segs.length > 400) this.segs.splice(0, this.segs.length - 400);
  }
}
