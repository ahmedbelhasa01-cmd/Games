// Small position-based cloth that drives ordinary skeleton bones.
//
// Why bones: the garment stays part of the character's skinned mesh, so it is modelled (thickness, torn hems, normal maps), lit,
// shadowed and dissolved like everything else and costs no extra draw call. One bone sits on every point of a coarse grid;
// the garment's vertices are weighted to the four points around them.
//
//   const c = new Cloth(rig, spec, bones);      // bones[i] belongs to point i (row * cols + col); parent = the model root
//   each frame, after the skeleton is posed:    c.update(dt, pos, yaw, scale)
//   c.reset()                                   after a teleport that must not swing (large jumps are detected anyway)
//
// A grid is `rows` x `cols`, row 0 is the attached edge. cols = 1 makes a chain, rope or strap. loop = true closes the columns into a tube (skirts).
// All rest data is in model space of the bind pose: +Z forward, metres, unscaled. Every point is also skinned to the body ("target"):
//   reach = metres it may stray from that target (0 = pinned), back = metres it may sink behind it (against the outward normal; keeps capes behind the body),
//   drive = how strongly it is pulled home (1/s).
// Simulated in world space with a fixed subdivision of dt and no random numbers: same input, same cloth.
import { Bone, Quaternion, Vector3 } from 'three';
import type { Rig } from '../anim/rig';

export type V3 = [number, number, number];
/** Tapered capsule between two bones. oa / ob: offsets from the bone origins, given in model axes of the bind pose. */
export interface CapsuleSpec { a: string; b?: string; r: number; r2?: number; oa?: V3; ob?: V3 }
export interface ClothSpec {
  id: string; cols: number; rows: number; loop?: boolean;
  /** xyz per point */ pos: ArrayLike<number>; /** the garment's own rest shape if it was modelled in another pose than the bind pose (lengths and bone frames come from here) */ shape?: ArrayLike<number>;
  /** names used by skin */ bones: string[]; /** 4 indices into bones per point */ skin: ArrayLike<number>; /** 4 weights per point */ weight: ArrayLike<number>;
  reach: ArrayLike<number>; back?: ArrayLike<number>; drive?: number | ArrayLike<number>;
  caps?: CapsuleSpec[]; /** kept off the capsules, metres */ skinT?: number;
  gravity?: number; /** velocity lost per second */ damp?: number; /** how much air catches the cloth */ drag?: number; /** 0..1, resistance to folding */ bend?: number; shear?: number;
  /** share of the character's own travel that the cloth is carried along with, 0..1: tames dashes and rolls */ carry?: number;
  iterations?: number;
}
/** Default body for a human of the shared rig. */
export const BODY_CAPS: CapsuleSpec[] = [
  { a: 'spine_03', r: 0.115, r2: 0.115, oa: [0.075, 0.03, 0.01], ob: [-0.075, 0.03, 0.01] },
  { a: 'spine_01', b: 'spine_03', r: 0.13, r2: 0.13 }, { a: 'pelvis', r: 0.115, r2: 0.115, oa: [0.06, 0, 0.01], ob: [-0.06, 0, 0.01] },
  { a: 'clavicle_l', b: 'upperarm_l', r: 0.06, r2: 0.075 }, { a: 'clavicle_r', b: 'upperarm_r', r: 0.06, r2: 0.075 },
  { a: 'upperarm_l', b: 'lowerarm_l', r: 0.07, r2: 0.055 }, { a: 'upperarm_r', b: 'lowerarm_r', r: 0.07, r2: 0.055 },
  { a: 'thigh_l', b: 'calf_l', r: 0.1, r2: 0.075 }, { a: 'thigh_r', b: 'calf_r', r: 0.1, r2: 0.075 },
  { a: 'calf_l', b: 'foot_l', r: 0.075, r2: 0.055 }, { a: 'calf_r', b: 'foot_r', r: 0.075, r2: 0.055 },
  { a: 'neck_01', b: 'head', r: 0.07, r2: 0.11, ob: [0, 0.09, 0.02] },
];
/** Shared air. Systems may change it; x/z in m/s. Gusts are a fixed function of the cloth's own clock. */
export const wind = { x: -0.25, z: -0.9, gust: 0.8 };

const v = new Vector3(), q = new Quaternion(), qa = new Quaternion(), qb = new Quaternion();
const clampN = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);

export class Cloth {
  n: number; /** world positions */ x: Float32Array; private vel: Float32Array; private p: Float32Array; /** skinned targets, world, previous / current frame */ private t0: Float32Array; private t1: Float32Array; private nrm: Float32Array; private tn: Float32Array;
  private off: Float32Array; private noff: Float32Array; private bi: Int16Array; private bw: Float32Array; private inv: Float32Array; private lens: Float32Array; private con: Int16Array; private cK: Float32Array; private teth: Float32Array; private tethI: Int16Array;
  /** inverse rest frames */ private restI: Quaternion[] = []; private cq: { a: number; b: number; oa: Vector3; ob: Vector3; r: number; r2: number }[] = []; private c0: Float32Array; private c1: Float32Array;
  private lp = new Vector3(1e9, 0, 0); private lyaw = 0; private scale = 1; private time = 0; private drv: Float32Array; private dirty = true;
  constructor(public rig: Rig, public s: ClothSpec, public bones: Bone[] = []) {
    const n = (this.n = s.rows * s.cols), F = (k: number) => new Float32Array(k); this.x = F(n * 3); this.vel = F(n * 3); this.p = F(n * 3); this.t0 = F(n * 3); this.t1 = F(n * 3); this.nrm = F(n * 3); this.tn = F(n * 3); this.off = F(n * 12); this.noff = F(n * 12); this.bi = new Int16Array(n * 4); this.bw = F(n * 4); this.inv = F(n); this.drv = F(n);
    // bind-pose skeleton: rig rest translations and rotations
    const rp: Vector3[] = [], rq: Quaternion[] = []; const L = rig.lib.rig; L.names.forEach((_, i) => { const lp = new Vector3(rig.restT[i * 3], rig.restT[i * 3 + 1], rig.restT[i * 3 + 2]), lq = new Quaternion(...(L.restR[i] as [number, number, number, number])); const pa = L.parent[i]; if (pa < 0) { rp.push(lp); rq.push(lq); } else { rp.push(lp.applyQuaternion(rq[pa]).add(rp[pa])); rq.push(rq[pa].clone().multiply(lq)); } });
    const N = F(n * 3), P = s.shape ?? s.pos; this.frames(P, N, q => this.restI.push(q.clone().invert())); if (s.shape) { N.fill(0); this.frames(s.pos, N); }
    for (let i = 0; i < n; i++) {
      this.inv[i] = s.reach[i] <= 0 ? 0 : 1; this.drv[i] = typeof s.drive === 'number' ? s.drive : s.drive?.[i] ?? 0;
      for (let k = 0; k < 4; k++) { const w = s.weight[i * 4 + k] ?? 0; const b = w > 0 ? rig.i(s.bones[s.skin[i * 4 + k]]) : 0; this.bi[i * 4 + k] = b; this.bw[i * 4 + k] = w; qa.copy(rq[b]).invert(); v.set(s.pos[i * 3], s.pos[i * 3 + 1], s.pos[i * 3 + 2]).sub(rp[b]).applyQuaternion(qa); this.off.set([v.x, v.y, v.z], (i * 4 + k) * 3); v.set(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]).applyQuaternion(qa); this.noff.set([v.x, v.y, v.z], (i * 4 + k) * 3); }
    }
    for (const c of s.caps ?? BODY_CAPS) { const a = rig.i(c.a), b = rig.i(c.b ?? c.a); this.cq.push({ a, b, oa: new Vector3(...(c.oa ?? [0, 0, 0])).applyQuaternion(rq[a].clone().invert()), ob: new Vector3(...(c.ob ?? [0, 0, 0])).applyQuaternion(rq[b].clone().invert()), r: c.r + (s.skinT ?? 0.012), r2: (c.r2 ?? c.r) + (s.skinT ?? 0.012) }); }
    this.c0 = F(this.cq.length * 6); this.c1 = F(this.cq.length * 6);
    // constraints
    const con: number[] = [], len: number[] = [], kk: number[] = []; const d = (a: number, b: number) => Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]); const add = (a: number, b: number, k: number) => { if (this.inv[a] + this.inv[b] === 0 || k <= 0) return; con.push(a, b); len.push(d(a, b)); kk.push(k); };
    const { rows: R, cols: C } = s; const at = (r: number, c: number) => (r < 0 || r >= R ? -1 : s.loop ? r * C + ((c + C) % C) : c < 0 || c >= C ? -1 : r * C + c); const wrap = s.loop && C > 2;
    const sh = s.shear ?? 0.35, be = s.bend ?? 0.12;
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) { const i = at(r, c); const l = (j: number, k: number) => { if (j >= 0 && j !== i) add(i, j, k); }; if (c < C - 1 || wrap) l(at(r, c + 1), 0.9); l(at(r + 1, c), 1); if (C > 1) { if (c < C - 1 || wrap) l(at(r + 1, c + 1), sh); if (c > 0 || wrap) l(at(r + 1, c - 1), sh); if (c < C - 2 || (wrap && C > 4)) l(at(r, c + 2), be); } l(at(r + 2, c), be); }
    this.con = Int16Array.from(con); this.lens = Float32Array.from(len); this.cK = Float32Array.from(kk);
    // tethers: a point can never be further from its column's anchor than the cloth is long, so few iterations suffice
    this.teth = F(n); this.tethI = new Int16Array(n).fill(-1); for (let c = 0; c < C; c++) { let anchor = -1, l = 0; for (let r = 0; r < R; r++) { const i = r * C + c; if (r > 0) l += d(i, i - C); if (!this.inv[i]) { anchor = i; l = 0; } else if (anchor >= 0) { this.tethI[i] = anchor; this.teth[i] = l * 1.02; } } }
  }
  /** snap onto the body, no motion */
  reset() { this.dirty = true; }
  /** a push, e.g. from a blow: world-space velocity change, stronger toward the hem */
  kick(x: number, y: number, z: number) { const { rows: R, cols: C } = this.s; for (let i = 0; i < this.n; i++) if (this.inv[i]) { const k = Math.floor(i / C) / Math.max(1, R - 1); this.vel[i * 3] += x * k; this.vel[i * 3 + 1] += y * k; this.vel[i * 3 + 2] += z * k; } }

  /** outward normals and full frames of a grid of points; cb receives one rotation per point (reused object) */
  private frames(P: ArrayLike<number>, N: Float32Array, cb?: (f: Quaternion, i: number) => void) {
    const { rows: R, cols: C, loop } = this.s; const e = FR;
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
      const i = r * C + c, u = r > 0 ? i - C : i, d = r < R - 1 ? i + C : i; let dx = P[d * 3] - P[u * 3], dy = P[d * 3 + 1] - P[u * 3 + 1], dz = P[d * 3 + 2] - P[u * 3 + 2]; let l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
      if (C === 1) { N[i * 3] = N[i * 3 + 1] = N[i * 3 + 2] = 0; e.d.set(dx, dy, dz); if (cb) { // chain: carry the frame down with the least twist
          if (r === 0) e.q.setFromUnitVectors(DOWN, e.d); else { v.copy(DOWN).applyQuaternion(e.q); e.q.premultiply(qb.setFromUnitVectors(v, e.d)); } cb(e.q, i); } continue; }
      const a = loop ? r * C + ((c + C - 1) % C) : c > 0 ? i - 1 : i, b = loop ? r * C + ((c + 1) % C) : c < C - 1 ? i + 1 : i; let ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
      let nx = uy * dz - uz * dy, ny = uz * dx - ux * dz, nz = ux * dy - uy * dx; l = Math.hypot(nx, ny, nz); if (l < 1e-9) { nx = N[i * 3]; ny = N[i * 3 + 1]; nz = N[i * 3 + 2]; if (nx * nx + ny * ny + nz * nz < 0.5) nz = 1; } else { nx /= l; ny /= l; nz /= l; }
      N[i * 3] = nx; N[i * 3 + 1] = ny; N[i * 3 + 2] = nz; if (!cb) continue;
      ux = dy * nz - dz * ny; uy = dz * nx - dx * nz; uz = dx * ny - dy * nx; e.basis(ux, uy, uz, dx, dy, dz, nx, ny, nz); cb(e.q, i);
    }
  }
  private pose(pos: Vector3, yaw: number, scale: number) {
    const { mp, mq } = this.rig, sn = Math.sin(yaw), cs = Math.cos(yaw), T = this.t1, W = this.tn, n = this.n;
    for (let i = 0; i < n; i++) {
      let x = 0, y = 0, z = 0, a = 0, b = 0, c = 0;
      for (let k = 0; k < 4; k++) { const w = this.bw[i * 4 + k]; if (w <= 0) continue; const j = this.bi[i * 4 + k], j3 = j * 3, j4 = j * 4, o = (i * 4 + k) * 3; const qx = mq[j4], qy_ = mq[j4 + 1], qz = mq[j4 + 2], qw = mq[j4 + 3];
        for (let m = 0; m < 2; m++) { const S = m ? this.noff : this.off, tx = S[o], ty = S[o + 1], tz = S[o + 2]; const ux = 2 * (qy_ * tz - qz * ty), uy = 2 * (qz * tx - qx * tz), uz = 2 * (qx * ty - qy_ * tx); const rx = tx + qw * ux + qy_ * uz - qz * uy, ry = ty + qw * uy + qz * ux - qx * uz, rz = tz + qw * uz + qx * uy - qy_ * ux; if (m) { a += w * rx; b += w * ry; c += w * rz; } else { x += w * (mp[j3] + rx); y += w * (mp[j3 + 1] + ry); z += w * (mp[j3 + 2] + rz); } } }
      T[i * 3] = pos.x + (x * cs + z * sn) * scale; T[i * 3 + 1] = pos.y + y * scale; T[i * 3 + 2] = pos.z + (-x * sn + z * cs) * scale; const l = 1 / (Math.hypot(a, b, c) || 1); W[i * 3] = (a * cs + c * sn) * l; W[i * 3 + 1] = b * l; W[i * 3 + 2] = (-a * sn + c * cs) * l;
    }
    this.cq.forEach((c, k) => { for (let m = 0; m < 2; m++) { const j = m ? c.b : c.a; v.copy(m ? c.ob : c.oa).applyQuaternion(q.set(mq[j * 4], mq[j * 4 + 1], mq[j * 4 + 2], mq[j * 4 + 3])); const x = v.x + mp[j * 3], y = v.y + mp[j * 3 + 1], z = v.z + mp[j * 3 + 2], o = k * 6 + m * 3; this.c1[o] = pos.x + (x * cs + z * sn) * scale; this.c1[o + 1] = pos.y + y * scale; this.c1[o + 2] = pos.z + (-x * sn + z * cs) * scale; } });
  }
  update(dt: number, pos: Vector3, yaw: number, scale = 1) {
    if (dt <= 0 && !this.dirty) return; const n = this.n, S = this.s, x = this.x, vel = this.vel, t0 = this.t0, t1 = this.t1; this.scale = scale;
    t0.set(t1); this.c0.set(this.c1); this.pose(pos, yaw, scale);
    const jump = Math.hypot(pos.x - this.lp.x, pos.y - this.lp.y, pos.z - this.lp.z);
    if (this.dirty || jump > 4) { x.set(t1); vel.fill(0); t0.set(t1); this.c0.set(this.c1); this.dirty = false; this.lp.copy(pos); this.lyaw = yaw; for (let k = 0; k < 40; k++) this.sub(1 / 90, 1, pos.y); this.write(pos, yaw); return; }
    { // be carried along with part of the character's travel and turn
      const k = jump > 0.8 ? 1 : (S.carry ?? 0.35); const dx = (pos.x - this.lp.x) * k, dy = (pos.y - this.lp.y) * k, dz = (pos.z - this.lp.z) * k; let da = yaw - this.lyaw; da = Math.atan2(Math.sin(da), Math.cos(da)) * k; const cs = Math.cos(da), sn = Math.sin(da);
      for (let i = 0; i < n; i++) { const i3 = i * 3, rx = x[i3] - this.lp.x, rz = x[i3 + 2] - this.lp.z; x[i3] = this.lp.x + rx * cs + rz * sn + dx; x[i3 + 1] += dy; x[i3 + 2] = this.lp.z - rx * sn + rz * cs + dz; }
      if (jump > 0.8) { t0.set(t1); this.c0.set(this.c1); }
    }
    this.lp.copy(pos); this.lyaw = yaw; dt = Math.min(dt, 0.05); const m = clampN(Math.ceil(dt * 150 - 0.01), 1, 5), h = dt / m; for (let k = 1; k <= m; k++) this.sub(h, k / m, pos.y); this.write(pos, yaw);
  }
  private sub(h: number, u: number, floor: number) {
    const { n, x, p, vel, t0, t1, inv, tn } = this, S = this.s, sc = this.scale; this.time += h; const tm = this.time;
    const g = (S.gravity ?? 9.8) * h, dm = Math.exp(-(S.damp ?? 1.4) * h), dr = (S.drag ?? 2.2) * h; const gu = wind.gust * (0.5 + 0.5 * Math.sin(tm * 1.7) * Math.sin(tm * 0.63 + 1)); this.frames(x, this.nrm);
    for (let i = 0; i < n; i++) {
      const i3 = i * 3; p[i3] = x[i3]; p[i3 + 1] = x[i3 + 1]; p[i3 + 2] = x[i3 + 2]; if (!inv[i]) { for (let k = 0; k < 3; k++) x[i3 + k] = t0[i3 + k] + (t1[i3 + k] - t0[i3 + k]) * u; continue; }
      const ph = tm * 5.1 + p[i3] * 3 + p[i3 + 1] * 4; const wx = wind.x * (1 + gu * Math.sin(ph)) - vel[i3], wy = 0.15 * gu * Math.sin(ph * 1.3) - vel[i3 + 1], wz = wind.z * (1 + gu * Math.cos(ph * 0.8)) - vel[i3 + 2];
      const nx = this.nrm[i3], ny = this.nrm[i3 + 1], nz = this.nrm[i3 + 2]; const f = S.cols === 1 ? 0 : (nx * wx + ny * wy + nz * wz) * dr, e = dr * 0.12;
      vel[i3] = (vel[i3] + nx * f + wx * e) * dm; vel[i3 + 1] = (vel[i3 + 1] + ny * f + wy * e) * dm - g; vel[i3 + 2] = (vel[i3 + 2] + nz * f + wz * e) * dm;
      const D = this.drv[i] * h; for (let k = 0; k < 3; k++) { x[i3 + k] += vel[i3 + k] * h; if (D > 0) x[i3 + k] += (t0[i3 + k] + (t1[i3 + k] - t0[i3 + k]) * u - x[i3 + k]) * D; }
    }
    const it = S.iterations ?? 4, con = this.con, L = this.lens, K = this.cK, nc = L.length;
    for (let a = 0; a < it; a++) {
      for (let c = 0; c < nc; c++) { const i = con[c * 2], j = con[c * 2 + 1], i3 = i * 3, j3 = j * 3; const dx = x[j3] - x[i3], dy = x[j3 + 1] - x[i3 + 1], dz = x[j3 + 2] - x[i3 + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6, wi = inv[i], wj = inv[j]; const f = ((d - L[c] * sc) / d) * K[c] / (wi + wj); x[i3] += dx * f * wi; x[i3 + 1] += dy * f * wi; x[i3 + 2] += dz * f * wi; x[j3] -= dx * f * wj; x[j3 + 1] -= dy * f * wj; x[j3 + 2] -= dz * f * wj; }
      this.limits(u, tn); this.collide(u, floor);
    }
    const vh = 1 / h; for (let i = 0; i < n; i++) if (inv[i]) { const i3 = i * 3; let ax = (x[i3] - p[i3]) * vh, ay = (x[i3 + 1] - p[i3 + 1]) * vh, az = (x[i3 + 2] - p[i3 + 2]) * vh; const l = Math.hypot(ax, ay, az); if (l > 14) { const k = 14 / l; ax *= k; ay *= k; az *= k; } vel[i3] = ax; vel[i3 + 1] = ay; vel[i3 + 2] = az; }
  }
  private limits(u: number, tn: Float32Array) {
    const { n, x, t0, t1, inv, s: S, scale: sc } = this;
    for (let i = 0; i < n; i++) { if (!inv[i]) continue; const i3 = i * 3;
      const a = this.tethI[i]; if (a >= 0) { const a3 = a * 3, dx = x[i3] - x[a3], dy = x[i3 + 1] - x[a3 + 1], dz = x[i3 + 2] - x[a3 + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz), m = this.teth[i] * sc; if (d > m) { const k = m / d - 1; x[i3] += dx * k; x[i3 + 1] += dy * k; x[i3 + 2] += dz * k; } }
      const tx = t0[i3] + (t1[i3] - t0[i3]) * u, ty = t0[i3 + 1] + (t1[i3 + 1] - t0[i3 + 1]) * u, tz = t0[i3 + 2] + (t1[i3 + 2] - t0[i3 + 2]) * u; let dx = x[i3] - tx, dy = x[i3 + 1] - ty, dz = x[i3 + 2] - tz;
      if (S.back) { const nd = dx * tn[i3] + dy * tn[i3 + 1] + dz * tn[i3 + 2], b = -S.back[i] * sc; if (nd < b) { const k = b - nd; x[i3] += tn[i3] * k; x[i3 + 1] += tn[i3 + 1] * k; x[i3 + 2] += tn[i3 + 2] * k; dx += tn[i3] * k; dy += tn[i3 + 1] * k; dz += tn[i3 + 2] * k; } }
      const m = S.reach[i] * sc, d2 = dx * dx + dy * dy + dz * dz; if (d2 > m * m) { const k = m / Math.sqrt(d2) - 1; x[i3] += dx * k; x[i3 + 1] += dy * k; x[i3 + 2] += dz * k; }
    }
  }
  private collide(u: number, floor: number) {
    const { n, x, p, inv, cq, c0, c1, scale: sc } = this, fl = floor + 0.012;
    for (let k = 0; k < cq.length; k++) { const o = k * 6; const ax = c0[o] + (c1[o] - c0[o]) * u, ay = c0[o + 1] + (c1[o + 1] - c0[o + 1]) * u, az = c0[o + 2] + (c1[o + 2] - c0[o + 2]) * u, bx = c0[o + 3] + (c1[o + 3] - c0[o + 3]) * u - ax, by = c0[o + 4] + (c1[o + 4] - c0[o + 4]) * u - ay, bz = c0[o + 5] + (c1[o + 5] - c0[o + 5]) * u - az; const bb = bx * bx + by * by + bz * bz || 1e-9, r1 = cq[k].r * sc, r2 = cq[k].r2 * sc;
      for (let i = 0; i < n; i++) { if (!inv[i]) continue; const i3 = i * 3; const qx = x[i3] - ax, qy_ = x[i3 + 1] - ay, qz = x[i3 + 2] - az; const t = clampN((qx * bx + qy_ * by + qz * bz) / bb, 0, 1), dx = qx - bx * t, dy = qy_ - by * t, dz = qz - bz * t, r = r1 + (r2 - r1) * t, d2 = dx * dx + dy * dy + dz * dz; if (d2 >= r * r || d2 < 1e-10) continue; const d = Math.sqrt(d2), f = (r - d) / d; x[i3] += dx * f; x[i3 + 1] += dy * f; x[i3 + 2] += dz * f; for (let m = 0; m < 3; m++) x[i3 + m] += (p[i3 + m] - x[i3 + m]) * 0.12; }
    }
    for (let i = 0; i < n; i++) { const i3 = i * 3; if (inv[i] && x[i3 + 1] < fl) { x[i3 + 1] = fl; x[i3] += (p[i3] - x[i3]) * 0.4; x[i3 + 2] += (p[i3 + 2] - x[i3 + 2]) * 0.4; } }
  }
  /** move the bones: model space = world with the character's place, turn and size taken out */
  private write(pos: Vector3, yaw: number) {
    if (!this.bones.length) return; const sc = 1 / this.scale, cs = Math.cos(yaw), sn = Math.sin(yaw), x = this.x, m = this.p; for (let i = 0; i < this.n * 3; i += 3) { const dx = (x[i] - pos.x) * sc, dz = (x[i + 2] - pos.z) * sc; m[i] = dx * cs - dz * sn; m[i + 1] = (x[i + 1] - pos.y) * sc; m[i + 2] = dx * sn + dz * cs; }
    this.frames(m, this.nrm, (f, i) => { const b = this.bones[i]; if (!b) return; b.position.set(m[i * 3], m[i * 3 + 1], m[i * 3 + 2]); b.quaternion.copy(f).multiply(this.restI[i]); });
  }
}
const DOWN = new Vector3(0, -1, 0);
/** scratch frame; basis() turns three orthonormal columns into a quaternion */
const FR = { d: new Vector3(), q: new Quaternion(), basis(a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number) { // columns (a,b,c) (d,e,f) (g,h,i)
  const t = a + e + i, q = this.q; if (t > 0) { const s = 0.5 / Math.sqrt(t + 1); q.set((f - h) * s, (g - c) * s, (b - d) * s, 0.25 / s); } else if (a > e && a > i) { const s = 2 * Math.sqrt(1 + a - e - i); q.set(0.25 * s, (d + b) / s, (g + c) / s, (f - h) / s); } else if (e > i) { const s = 2 * Math.sqrt(1 + e - a - i); q.set((d + b) / s, 0.25 * s, (h + f) / s, (g - c) / s); } else { const s = 2 * Math.sqrt(1 + i - a - e); q.set((g + c) / s, (h + f) / s, 0.25 * s, (b - d) / s); } q.normalize(); } };
