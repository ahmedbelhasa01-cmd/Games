import { Bone, Quaternion, Vector3 } from 'three';
import type { ClipLibrary, Pose } from './clips';

const _a = new Vector3(), _b = new Vector3(), _c = new Vector3(), _d = new Vector3(), _q = new Quaternion(), _q2 = new Quaternion(), _pole = new Vector3();
/** Model-space forward kinematics over flat arrays, plus analytic IK. Model space: +Z forward, metres, unscaled. */
export class Rig {
  nb: number; parent: Int16Array; restT: Float32Array; lq: Float32Array; pel = new Vector3();
  mp: Float32Array; mq: Float32Array; idx: Map<string, number>; bones: Bone[] = [];
  children: number[][];
  constructor(public lib: ClipLibrary, tweak?: (name: string, t: Vector3) => void) {
    const r = lib.rig; this.nb = r.names.length; this.parent = Int16Array.from(r.parent); this.idx = lib.index;
    this.restT = new Float32Array(this.nb * 3); this.lq = new Float32Array(this.nb * 4); this.mp = new Float32Array(this.nb * 3); this.mq = new Float32Array(this.nb * 4);
    r.names.forEach((n, i) => { _a.set(r.restT[i][0], r.restT[i][1], r.restT[i][2]); tweak?.(n, _a); this.restT.set([_a.x, _a.y, _a.z], i * 3); this.lq.set(r.restR[i], i * 4); });
    this.children = r.names.map((_, i) => r.parent.map((p, j) => (p === i ? j : -1)).filter(j => j >= 0));
    this.fk();
  }
  i(n: string) { const v = this.idx.get(n); if (v === undefined) throw new Error('bone ' + n); return v; }
  setPose(p: Pose, pelScale = 1) { this.lq.set(p.q); this.pel.set(p.pel[0] * pelScale, p.pel[1] * pelScale, p.pel[2] * pelScale); }
  fk(from = 0) {
    const { parent, restT, lq, mp, mq } = this;
    for (let i = from; i < this.nb; i++) {
      const p = parent[i]; const i3 = i * 3, i4 = i * 4;
      if (p < 0) { mp[i3] = mp[i3 + 1] = mp[i3 + 2] = 0; mq.set(lq.subarray(i4, i4 + 4), i4); continue; }
      const p3 = p * 3, p4 = p * 4; let tx = restT[i3], ty = restT[i3 + 1], tz = restT[i3 + 2];
      if (i === 1) { tx = this.pel.x; ty = this.pel.y; tz = this.pel.z; }
      const x = mq[p4], y = mq[p4 + 1], z = mq[p4 + 2], w = mq[p4 + 3];
      const ux = 2 * (y * tz - z * ty), uy = 2 * (z * tx - x * tz), uz = 2 * (x * ty - y * tx);
      mp[i3] = mp[p3] + tx + w * ux + y * uz - z * uy; mp[i3 + 1] = mp[p3 + 1] + ty + w * uy + z * ux - x * uz; mp[i3 + 2] = mp[p3 + 2] + tz + w * uz + x * uy - y * ux;
      const a = lq[i4], b = lq[i4 + 1], c = lq[i4 + 2], d = lq[i4 + 3];
      mq[i4] = w * a + x * d + y * c - z * b; mq[i4 + 1] = w * b - x * c + y * d + z * a; mq[i4 + 2] = w * c + x * b - y * a + z * d; mq[i4 + 3] = w * d - x * a - y * b - z * c;
    }
  }
  pos(i: number, out = new Vector3()) { return out.set(this.mp[i * 3], this.mp[i * 3 + 1], this.mp[i * 3 + 2]); }
  rot(i: number, out = new Quaternion()) { return out.set(this.mq[i * 4], this.mq[i * 4 + 1], this.mq[i * 4 + 2], this.mq[i * 4 + 3]); }
  local(i: number, out = new Quaternion()) { return out.set(this.lq[i * 4], this.lq[i * 4 + 1], this.lq[i * 4 + 2], this.lq[i * 4 + 3]); }
  setLocal(i: number, q: Quaternion) { this.lq[i * 4] = q.x; this.lq[i * 4 + 1] = q.y; this.lq[i * 4 + 2] = q.z; this.lq[i * 4 + 3] = q.w; }
  /** set bone model-space rotation (updates local only; call fk after) */
  setModelRot(i: number, q: Quaternion) { const p = this.parent[i]; this.rot(p, _q2).invert(); this.setLocal(i, _q2.multiply(q)); }
  /** pre-multiply a model-space delta rotation onto a bone */
  rotateModel(i: number, dq: Quaternion) { this.rot(i, _q); _q.premultiply(dq); this.setModelRot(i, _q); }
  fkChain(i: number) { // recompute i and descendants (indices are parent-first)
    this.fkOne(i); for (const c of this.children[i]) this.fkChain(c);
  }
  private fkOne(i: number) {
    const p = this.parent[i]; if (p < 0) return; const t = i === 1 ? _a.copy(this.pel) : _a.set(this.restT[i * 3], this.restT[i * 3 + 1], this.restT[i * 3 + 2]);
    this.rot(p, _q); t.applyQuaternion(_q); this.mp[i * 3] = this.mp[p * 3] + t.x; this.mp[i * 3 + 1] = this.mp[p * 3 + 1] + t.y; this.mp[i * 3 + 2] = this.mp[p * 3 + 2] + t.z;
    this.local(i, _q2); _q.multiply(_q2); this.mq[i * 4] = _q.x; this.mq[i * 4 + 1] = _q.y; this.mq[i * 4 + 2] = _q.z; this.mq[i * 4 + 3] = _q.w;
  }
  /** analytic two-bone IK in model space. pole: direction the mid joint should favour (model space). keeps end rotation unless endRot given. */
  twoBone(up: number, mid: number, end: number, target: Vector3, weight: number, pole?: Vector3, endRot?: Quaternion) {
    if (weight <= 0.001) return;
    const A = this.pos(up, new Vector3()), B = this.pos(mid, new Vector3()), C = this.pos(end, new Vector3());
    const keep = endRot ? endRot.clone() : this.rot(end, new Quaternion());
    const T = _d.copy(C).lerp(target, weight).clone();
    const l1 = A.distanceTo(B), l2 = B.distanceTo(C); const AT = _a.subVectors(T, A); let d = AT.length(); const max = (l1 + l2) * 0.999, min = Math.abs(l1 - l2) * 1.01 + 1e-3;
    if (d > max || d < min) { d = Math.min(max, Math.max(min, d)); AT.setLength(d); T.copy(A).add(AT); }
    const dir = AT.clone().normalize();
    // bend plane: from current mid joint or pole
    const bend = _pole.subVectors(B, A); bend.addScaledVector(dir, -bend.dot(dir));
    if (pole) { const p = _b.copy(pole); p.addScaledVector(dir, -p.dot(dir)); if (p.lengthSq() > 1e-8) { p.normalize(); if (bend.lengthSq() < 1e-6) bend.copy(p); else bend.normalize().lerp(p, 0.35 * weight); } }
    if (bend.lengthSq() < 1e-8) bend.set(0, 0, 1); bend.normalize();
    const cosA = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), a = Math.acos(Math.min(1, Math.max(-1, cosA)));
    const nB = new Vector3().copy(A).addScaledVector(dir, Math.cos(a) * l1).addScaledVector(bend, Math.sin(a) * l1);
    const q1 = new Quaternion().setFromUnitVectors(_b.subVectors(B, A).normalize(), _c.subVectors(nB, A).normalize());
    this.rotateModel(up, q1); this.fkChain(up);
    const B2 = this.pos(mid, new Vector3()), C2 = this.pos(end, new Vector3());
    const q2 = new Quaternion().setFromUnitVectors(_b.subVectors(C2, B2).normalize(), _c.subVectors(T, B2).normalize());
    this.rotateModel(mid, q2); this.fkChain(mid);
    if (endRot && weight < 1) { const cur = this.rot(end, new Quaternion()); keep.copy(cur.slerp(endRot, weight)); }
    this.setModelRot(end, keep); this.fkChain(end);
  }
  bindBones(bones: Bone[]) { this.bones = bones; const s = this.restT; bones.forEach((b, i) => { b.position.set(s[i * 3], s[i * 3 + 1], s[i * 3 + 2]); }); }
  writeBones() {
    const q = this.lq; for (let i = 0; i < this.nb; i++) { const b = this.bones[i]; if (!b) continue; b.quaternion.set(q[i * 4], q[i * 4 + 1], q[i * 4 + 2], q[i * 4 + 3]); }
    this.bones[1]?.position.copy(this.pel);
  }
}
