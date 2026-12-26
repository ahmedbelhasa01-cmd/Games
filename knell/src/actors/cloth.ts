// Small position-based cloth that drives ordinary skeleton bones.
//
// Why bones: the garment stays part of the character's skinned mesh, so it is modelled (thickness, torn hems, normal maps), lit,
// shadowed and dissolved like everything else and costs no extra draw call. One bone sits on every point of a coarse grid;
// the garment's vertices are weighted to the four points around them.
//
//   const c = new Cloth(rig, spec, bones);      // bones[i] belongs to point i (row * cols + col); parent = the model root
//   each frame, after the skeleton is posed:    c.update(dt, pos, yaw, scale)
//   or, for everything one character wears:     new ClothSet(cloths).update(dt, actor)    level of detail included
//   Cloth.enabled = false                       no cloth at all (headless bots); garments then stay where the bind pose left them, rigid with the root
//   c.reset()                                   after a teleport that must not swing (large jumps are detected anyway)
//
// A grid is `rows` x `cols`, row 0 is the attached edge. cols = 1 makes a chain, rope or strap. loop = true closes the columns into a tube (skirts).
// All rest data is in model space of the bind pose: +Z forward, metres, unscaled. Every point is also skinned to the body ("target"):
//   reach = metres it may stray from that target (0 = pinned), back = metres it may sink behind it (against the outward normal; keeps capes behind the body),
//   drive = how strongly it is pulled home (1/s).
// Simulated in world space with a fixed subdivision of dt and no random numbers: same input, same cloth.
// Cost: about a microsecond per point and step. Nothing in gameplay may read cloth: level of detail follows the camera.
import { Bone, Quaternion, Vector3 } from 'three';
import type { Rig } from '../anim/rig';
import type { Actor } from './actor';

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

const v = new Vector3(), qa = new Quaternion(), qb = new Quaternion(), qc = new Quaternion(), DOWN = new Vector3(0, -1, 0);
const D64 = (k: number) => new Float64Array(k); const LEAN = 0.05; // metres around a capsule within which points are tested during a step

export class Cloth {
  static enabled = true;
  n: number; /** world positions */ x: Float64Array; private vel: Float64Array; private p: Float64Array; /** skinned targets, world, previous / current step */ private t0: Float64Array; private t1: Float64Array; /** normals: cloth (model space), target (world) */ private nrm: Float64Array; private tn: Float64Array;
  // skinning of the targets: per influence a bone slot and the offset already multiplied by its weight
  private used: Int16Array; private bm: Float64Array; private is: Int32Array; private ib: Int16Array; private io: Float64Array; private inn: Float64Array;
  private free: Int16Array; private inv: Float64Array; private drv: Float64Array; private back: Float64Array | null; private reach: Float64Array; private teth: Float64Array; private tethI: Int16Array;
  private ci: Int16Array; private cj: Int16Array; private len2: Float64Array; private L2: Float64Array; private wa: Float64Array; private wb: Float64Array;
  private cap: { a: number; b: number; r: number; r2: number }[] = []; private co: Float64Array; private c0: Float64Array; private c1: Float64Array; private pk: Int16Array; private pi: Int16Array; private pd: Float64Array; private np = 0; /** how deep a point already sits in a capsule at rest: fighting that would shake it for ever */ private deep: Float64Array;
  /** inverse rest frames, 3x3 row by row */ private restI: Float64Array; private m: Float64Array; private lp = new Vector3(1e9, 0, 0); private lyaw = 0; private scale = 0; private time = 0; private dirty = true;
  constructor(public rig: Rig, public s: ClothSpec, public bones: Bone[] = []) {
    const n = (this.n = s.rows * s.cols), n3 = n * 3; this.x = D64(n3); this.vel = D64(n3); this.p = D64(n3); this.t0 = D64(n3); this.t1 = D64(n3); this.nrm = D64(n3); this.tn = D64(n3); this.m = D64(n3); this.inv = D64(n); this.drv = D64(n); this.reach = Float64Array.from(s.reach); this.back = s.back === undefined ? null : D64(n); const bk = s.back as number | ArrayLike<number> | undefined; if (this.back) for (let i = 0; i < n; i++) this.back[i] = typeof bk === 'number' ? bk : bk![i];
    // bind-pose skeleton: rig rest translations and rotations
    const rp: Vector3[] = [], rq: Quaternion[] = []; const L = rig.lib.rig; L.names.forEach((_, i) => { const lp = new Vector3(rig.restT[i * 3], rig.restT[i * 3 + 1], rig.restT[i * 3 + 2]), lq = new Quaternion(...(L.restR[i] as [number, number, number, number])); const pa = L.parent[i]; if (pa < 0) { rp.push(lp); rq.push(lq); } else { rp.push(lp.applyQuaternion(rq[pa]).add(rp[pa])); rq.push(rq[pa].clone().multiply(lq)); } });
    const N = D64(n3), P = s.shape ?? s.pos; this.restI = D64(n * 9); this.frames(P, N, this.restI); for (let i = 0; i < n; i++) { const R = this.restI, o = i * 9; let t = R[o + 1]; R[o + 1] = R[o + 3]; R[o + 3] = t; t = R[o + 2]; R[o + 2] = R[o + 6]; R[o + 6] = t; t = R[o + 5]; R[o + 5] = R[o + 7]; R[o + 7] = t; } if (s.shape) { N.fill(0); this.frames(s.pos, N); }
    const used: number[] = [], is = [0], ib: number[] = [], io: number[] = [], inn: number[] = [];
    for (let i = 0; i < n; i++) {
      this.inv[i] = s.reach[i] <= 0 ? 0 : 1; this.drv[i] = typeof s.drive === 'number' ? s.drive : s.drive?.[i] ?? 0; let tot = 0; for (let k = 0; k < 4; k++) if (s.weight[i * 4 + k] > 0.03) tot += s.weight[i * 4 + k];
      for (let k = 0; k < 4; k++) { const w = s.weight[i * 4 + k] / tot; if (!(s.weight[i * 4 + k] > 0.03)) continue; const b = rig.i(s.bones[s.skin[i * 4 + k]]); let u = used.indexOf(b); if (u < 0) u = used.push(b) - 1; ib.push(u); qa.copy(rq[b]).invert(); v.set(s.pos[i * 3], s.pos[i * 3 + 1], s.pos[i * 3 + 2]).sub(rp[b]).applyQuaternion(qa); io.push(v.x * w, v.y * w, v.z * w, w); v.set(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]).applyQuaternion(qa); inn.push(v.x * w, v.y * w, v.z * w); } is.push(ib.length);
    }
    const slot = (b: number) => { let u = used.indexOf(b); if (u < 0) u = used.push(b) - 1; return u; }; const caps = s.caps ?? BODY_CAPS, sk = s.skinT ?? 0.012; this.co = D64(caps.length * 6);
    caps.forEach((c, k) => { const a = rig.i(c.a), b = rig.i(c.b ?? c.a); this.cap.push({ a: slot(a), b: slot(b), r: c.r + sk, r2: (c.r2 ?? c.r) + sk }); v.set(...(c.oa ?? [0, 0, 0])).applyQuaternion(qa.copy(rq[a]).invert()).toArray(this.co, k * 6); v.set(...(c.ob ?? [0, 0, 0])).applyQuaternion(qa.copy(rq[b]).invert()).toArray(this.co, k * 6 + 3); });
    this.c0 = D64(caps.length * 6); this.c1 = D64(caps.length * 6); this.pk = new Int16Array(caps.length * n); this.pi = new Int16Array(caps.length * n); this.pd = D64(caps.length * n); this.deep = D64(caps.length * n); const most = s.cols === 1 ? 1 : 0.015;
    caps.forEach((c, k) => { const a = rp[rig.i(c.a)].clone().add(v.set(...(c.oa ?? [0, 0, 0]))), b = rp[rig.i(c.b ?? c.a)].clone().add(v.set(...(c.ob ?? [0, 0, 0]))).sub(a), L2 = b.lengthSq() || 1e-9; for (let i = 0; i < n; i++) { v.set(s.pos[i * 3], s.pos[i * 3 + 1], s.pos[i * 3 + 2]).sub(a); const t = Math.min(1, Math.max(0, v.dot(b) / L2)), d = v.addScaledVector(b, -t).length(); this.deep[k * n + i] = Math.min(most, Math.max(0, this.cap[k].r + (this.cap[k].r2 - this.cap[k].r) * t - d)); } });
    this.used = Int16Array.from(used); this.bm = D64(used.length * 12); this.is = Int32Array.from(is); this.ib = Int16Array.from(ib); this.io = Float64Array.from(io); this.inn = Float64Array.from(inn); this.free = Int16Array.from([...Array(n).keys()].filter(i => this.inv[i]));
    // constraints
    const ci: number[] = [], cj: number[] = [], len: number[] = [], wa: number[] = [], wb: number[] = []; const d = (a: number, b: number) => Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]); const add = (a: number, b: number, k: number) => { const t = this.inv[a] + this.inv[b]; if (t === 0 || k <= 0) return; ci.push(a * 3); cj.push(b * 3); len.push(d(a, b) ** 2); wa.push((k * this.inv[a]) / t * 2); wb.push((k * this.inv[b]) / t * 2); };
    const { rows: R, cols: C } = s; const at = (r: number, c: number) => (r < 0 || r >= R ? -1 : s.loop ? r * C + ((c + C) % C) : c < 0 || c >= C ? -1 : r * C + c); const wrap = !!s.loop && C > 2;
    const sh = s.shear ?? 0.35, be = s.bend ?? 0.12;
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) { const i = at(r, c); const l = (j: number, k: number) => { if (j >= 0 && j !== i) add(i, j, k); }; l(at(r + 2, c), be); if (C > 1) { if (c < C - 2 || (wrap && C > 4)) l(at(r, c + 2), be); if (c < C - 1 || wrap) l(at(r + 1, c + 1), sh); if (c > 0 || wrap) l(at(r + 1, c - 1), sh); if (c < C - 1 || wrap) l(at(r, c + 1), 0.9); } l(at(r + 1, c), 1); }
    this.ci = Int16Array.from(ci); this.cj = Int16Array.from(cj); this.len2 = Float64Array.from(len); this.L2 = D64(len.length); this.wa = Float64Array.from(wa); this.wb = Float64Array.from(wb);
    // tethers: a point can never be further from its column's anchor than the cloth is long, so few iterations suffice
    this.teth = D64(n); this.tethI = new Int16Array(n).fill(-1); for (let c = 0; c < C; c++) { let anchor = -1, l = 0; for (let r = 0; r < R; r++) { const i = r * C + c; if (r > 0) l += d(i, i - C); if (!this.inv[i]) { anchor = i; l = 0; } else if (anchor >= 0) { this.tethI[i] = anchor * 3; this.teth[i] = l * 1.02; } } }
    for (const b of bones) if (b) b.matrixAutoUpdate = false; // write() fills the matrices itself
  }
  /** snap onto the body, no motion */
  reset() { this.dirty = true; }
  /** a push, e.g. from a blow: world-space velocity change, stronger toward the hem */
  kick(x: number, y: number, z: number) { const { rows: R, cols: C } = this.s; for (let i = 0; i < this.n; i++) if (this.inv[i]) { const k = Math.floor(i / C) / Math.max(1, R - 1); this.vel[i * 3] += x * k; this.vel[i * 3 + 1] += y * k; this.vel[i * 3 + 2] += z * k; } }

  /** outward normals and, into M, the full frame of every point as a 3x3 matrix (columns across, down, out) */
  private frames(P: ArrayLike<number>, N: Float64Array, M?: Float64Array) {
    const { rows: R, cols: C, loop } = this.s;
    if (C === 1) { // chain: carry the frame down with the least twist
      if (!M) return; for (let i = 0; i < R; i++) { const u = (i > 0 ? i - 1 : i) * 3, d = (i < R - 1 ? i + 1 : i) * 3; v.set(P[d] - P[u], P[d + 1] - P[u + 1], P[d + 2] - P[u + 2]).normalize(); if (i === 0) qc.setFromUnitVectors(DOWN, v); else { VB.copy(DOWN).applyQuaternion(qc); qc.premultiply(qb.setFromUnitVectors(VB, v)); } const { x, y, z, w } = qc, o = i * 9; M[o] = 1 - 2 * (y * y + z * z); M[o + 1] = 2 * (x * y - z * w); M[o + 2] = 2 * (x * z + y * w); M[o + 3] = 2 * (x * y + z * w); M[o + 4] = 1 - 2 * (x * x + z * z); M[o + 5] = 2 * (y * z - x * w); M[o + 6] = 2 * (x * z - y * w); M[o + 7] = 2 * (y * z + x * w); M[o + 8] = 1 - 2 * (x * x + y * y); } return;
    }
    for (let r = 0, i = 0; r < R; r++) for (let c = 0; c < C; c++, i++) {
      const u = (r > 0 ? i - C : i) * 3, d = (r < R - 1 ? i + C : i) * 3, a = (c > 0 ? i - 1 : loop ? i + C - 1 : i) * 3, b = (c < C - 1 ? i + 1 : loop ? i - C + 1 : i) * 3, i3 = i * 3;
      let dx = P[d] - P[u], dy = P[d + 1] - P[u + 1], dz = P[d + 2] - P[u + 2], l = 1 / (Math.sqrt(dx * dx + dy * dy + dz * dz) || 1); dx *= l; dy *= l; dz *= l; const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
      let nx = uy * dz - uz * dy, ny = uz * dx - ux * dz, nz = ux * dy - uy * dx; l = Math.sqrt(nx * nx + ny * ny + nz * nz); if (l < 1e-9) { nx = N[i3]; ny = N[i3 + 1]; nz = N[i3 + 2]; if (nx * nx + ny * ny + nz * nz < 0.5) nz = 1; } else { l = 1 / l; nx *= l; ny *= l; nz *= l; }
      N[i3] = nx; N[i3 + 1] = ny; N[i3 + 2] = nz; if (!M) continue; const o = i * 9;
      M[o] = dy * nz - dz * ny; M[o + 3] = dz * nx - dx * nz; M[o + 6] = dx * ny - dy * nx; M[o + 1] = dx; M[o + 4] = dy; M[o + 7] = dz; M[o + 2] = nx; M[o + 5] = ny; M[o + 8] = nz;
    }
  }
  /** where the body wants every point, and the capsules, in the world */
  private pose(pos: Vector3, yaw: number, scale: number) {
    const { mp, mq } = this.rig, sn = Math.sin(yaw) * scale, cs = Math.cos(yaw) * scale, T = this.t1, W = this.tn, n = this.n, B = this.bm, { used, is, ib, io, inn } = this, px = pos.x, py = pos.y, pz = pos.z;
    for (let u = 0; u < used.length; u++) { // bone -> world, scaled
      const j = used[u], j3 = j * 3, j4 = j * 4, x = mq[j4], y = mq[j4 + 1], z = mq[j4 + 2], w = mq[j4 + 3], o = u * 12; const a = 1 - 2 * (y * y + z * z), b = 2 * (x * y - z * w), c = 2 * (x * z + y * w), g = 2 * (x * z - y * w), h = 2 * (y * z + x * w), i = 1 - 2 * (x * x + y * y), tx = mp[j3], tz = mp[j3 + 2];
      B[o] = a * cs + g * sn; B[o + 1] = b * cs + h * sn; B[o + 2] = c * cs + i * sn; B[o + 3] = px + tx * cs + tz * sn; B[o + 4] = 2 * (x * y + z * w) * scale; B[o + 5] = (1 - 2 * (x * x + z * z)) * scale; B[o + 6] = 2 * (y * z - x * w) * scale; B[o + 7] = py + mp[j3 + 1] * scale; B[o + 8] = g * cs - a * sn; B[o + 9] = h * cs - b * sn; B[o + 10] = i * cs - c * sn; B[o + 11] = pz + tz * cs - tx * sn;
    }
    const nn = this.back !== null;
    for (let i = 0; i < n; i++) {
      let x = 0, y = 0, z = 0, a = 0, b = 0, c = 0; for (let k = is[i]; k < is[i + 1]; k++) { const o = ib[k] * 12, k4 = k * 4, ox = io[k4], oy = io[k4 + 1], oz = io[k4 + 2], w = io[k4 + 3]; x += B[o] * ox + B[o + 1] * oy + B[o + 2] * oz + B[o + 3] * w; y += B[o + 4] * ox + B[o + 5] * oy + B[o + 6] * oz + B[o + 7] * w; z += B[o + 8] * ox + B[o + 9] * oy + B[o + 10] * oz + B[o + 11] * w; if (nn) { const k3 = k * 3, nx = inn[k3], ny = inn[k3 + 1], nz = inn[k3 + 2]; a += B[o] * nx + B[o + 1] * ny + B[o + 2] * nz; b += B[o + 4] * nx + B[o + 5] * ny + B[o + 6] * nz; c += B[o + 8] * nx + B[o + 9] * ny + B[o + 10] * nz; } }
      const i3 = i * 3; T[i3] = x; T[i3 + 1] = y; T[i3 + 2] = z; if (nn) { const l = 1 / (Math.sqrt(a * a + b * b + c * c) || 1); W[i3] = a * l; W[i3 + 1] = b * l; W[i3 + 2] = c * l; }
    }
  }
  private capsules() { const B = this.bm, C = this.co, D = this.c1; this.cap.forEach((c, k) => { for (let m = 0; m < 2; m++) { const o = (m ? c.b : c.a) * 12, q = k * 6 + m * 3, x = C[q], y = C[q + 1], z = C[q + 2]; D[q] = B[o] * x + B[o + 1] * y + B[o + 2] * z + B[o + 3]; D[q + 1] = B[o + 4] * x + B[o + 5] * y + B[o + 6] * z + B[o + 7]; D[q + 2] = B[o + 8] * x + B[o + 9] * y + B[o + 10] * z + B[o + 11]; } }); }
  private size(scale: number) { if (scale === this.scale) return; this.scale = scale; for (let i = 0; i < this.L2.length; i++) this.L2[i] = this.len2[i] * scale * scale; }
  update(dt: number, pos: Vector3, yaw: number, scale = 1) {
    if (!Cloth.enabled || (dt <= 0 && !this.dirty)) return; const x = this.x, t0 = this.t0, t1 = this.t1, lp = this.lp; this.size(scale);
    t0.set(t1); this.c0.set(this.c1); this.pose(pos, yaw, scale); this.capsules(); const jx = pos.x - lp.x, jy = pos.y - lp.y, jz = pos.z - lp.z, jump = Math.sqrt(jx * jx + jy * jy + jz * jz);
    if (this.dirty || jump > 4) { this.settle(pos, yaw, 14); return; }
    // be carried along with part of the character's travel and turn
    const k = jump > 0.8 ? 1 : (this.s.carry ?? 0.35), dx = jx * k, dy = jy * k, dz = jz * k; let da = yaw - this.lyaw; da = Math.atan2(Math.sin(da), Math.cos(da)) * k; const cs = Math.cos(da), sn = Math.sin(da);
    for (let i = 0; i < x.length; i += 3) { const rx = x[i] - lp.x, rz = x[i + 2] - lp.z; x[i] = lp.x + rx * cs + rz * sn + dx; x[i + 1] += dy; x[i + 2] = lp.z - rx * sn + rz * cs + dz; }
    if (jump > 0.8) { t0.set(t1); this.c0.set(this.c1); } lp.copy(pos); this.lyaw = yaw; dt = Math.min(dt, 0.05); const m = dt > 0.026 ? 3 : 2, h = dt / m; this.near(); for (let k = 1; k <= m; k++) this.sub(h, k / m, pos.y, yaw); this.write(pos, yaw);
  }
  /** no simulation: every point where the body carries it. A later update() falls into motion from here */
  follow(pos: Vector3, yaw: number, scale = 1) { if (!Cloth.enabled) return; this.size(scale); this.pose(pos, yaw, scale); this.capsules(); this.x.set(this.t1); this.vel.fill(0); this.hold(pos, yaw); this.write(pos, yaw); }
  /** left alone for a while: pick up from the shape on screen, moved to where the character is now */
  wake(pos: Vector3, yaw: number, scale = 1) { if (!Cloth.enabled) return; this.size(scale); this.pose(pos, yaw, scale); this.capsules(); this.vel.fill(0); this.hold(pos, yaw); const { x, m } = this, cs = Math.cos(yaw) * scale, sn = Math.sin(yaw) * scale; for (let i = 0; i < x.length; i += 3) { x[i] = pos.x + m[i] * cs + m[i + 2] * sn; x[i + 1] = pos.y + m[i + 1] * scale; x[i + 2] = pos.z + m[i + 2] * cs - m[i] * sn; } }
  private hold(pos: Vector3, yaw: number) { this.t0.set(this.t1); this.c0.set(this.c1); this.lp.copy(pos); this.lyaw = yaw; this.dirty = false; }
  private settle(pos: Vector3, yaw: number, steps: number) { this.x.set(this.t1); this.vel.fill(0); this.hold(pos, yaw); for (let k = 0; k < steps; k++) { if (k % 3 === 0) this.near(); this.sub(1 / 60, 1, pos.y, yaw); } this.vel.fill(0); this.write(pos, yaw); }
  /** which points can meet which capsule before the next update */
  private near() {
    const { x, free, cap, c0, c1, pk, pi, pd, deep, n, scale: sc } = this, nf = free.length; let np = 0, x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9; for (let f = 0; f < nf; f++) { const i = free[f] * 3, a = x[i], b = x[i + 1], c = x[i + 2]; if (a < x0) x0 = a; if (a > x1) x1 = a; if (b < y0) y0 = b; if (b > y1) y1 = b; if (c < z0) z0 = c; if (c > z1) z1 = c; }
    for (let k = 0; k < cap.length; k++) {
      const o = k * 6, ax = c1[o], ay = c1[o + 1], az = c1[o + 2], ex = c1[o + 3], ey = c1[o + 4], ez = c1[o + 5], mv = Math.max(Math.abs(ax - c0[o]) + Math.abs(ay - c0[o + 1]) + Math.abs(az - c0[o + 2]), Math.abs(ex - c0[o + 3]) + Math.abs(ey - c0[o + 4]) + Math.abs(ez - c0[o + 5])), r = Math.max(cap[k].r, cap[k].r2) * sc + LEAN + mv;
      if (Math.max(ax, ex) + r < x0 || Math.min(ax, ex) - r > x1 || Math.max(ay, ey) + r < y0 || Math.min(ay, ey) - r > y1 || Math.max(az, ez) + r < z0 || Math.min(az, ez) - r > z1) continue; const bx = ex - ax, by = ey - ay, bz = ez - az, ib = 1 / (bx * bx + by * by + bz * bz || 1e-9), r2 = r * r;
      for (let f = 0; f < nf; f++) { const i = free[f] * 3, qx = x[i] - ax, qy = x[i + 1] - ay, qz = x[i + 2] - az; let t = (qx * bx + qy * by + qz * bz) * ib; t = t < 0 ? 0 : t > 1 ? 1 : t; const dx = qx - bx * t, dy = qy - by * t, dz = qz - bz * t; if (dx * dx + dy * dy + dz * dz < r2) { pk[np] = k; pd[np] = deep[k * n + free[f]] * sc; pi[np++] = i; } }
    }
    this.np = np;
  }
  private sub(h: number, u: number, floor: number, yaw: number) {
    const { x, p, vel, t0, t1, nrm, free, drv } = this, S = this.s, nf = free.length; this.time += h; const tm = this.time, flat = S.cols === 1, w1 = 1 - u;
    const g = (S.gravity ?? 9.8) * h, dm = Math.exp(-(S.damp ?? 1.4) * h), dr = (S.drag ?? 2.2) * h, e = dr * 0.12, gu = wind.gust * (0.5 + 0.5 * Math.sin(tm * 1.7) * Math.sin(tm * 0.63 + 1)), cs = Math.cos(yaw), sn = Math.sin(yaw), WX = wind.x, WZ = wind.z;
    for (let i = 0; i < x.length; i++) { p[i] = x[i]; } for (let i = 0; i < this.n; i++) if (!this.inv[i]) { const i3 = i * 3; x[i3] = t0[i3] * w1 + t1[i3] * u; x[i3 + 1] = t0[i3 + 1] * w1 + t1[i3 + 1] * u; x[i3 + 2] = t0[i3 + 2] * w1 + t1[i3 + 2] * u; }
    for (let f = 0; f < nf; f++) {
      const i = free[f], i3 = i * 3; let vx = vel[i3], vy = vel[i3 + 1], vz = vel[i3 + 2]; const ph = tm * 5.1 + p[i3] * 3 + p[i3 + 1] * 4, s1 = gu * Math.sin(ph), wx = WX * (1 + s1) - vx, wy = 0.15 * s1 - vy, wz = WZ * (1 + gu * Math.sin(ph * 0.8 + 1.5)) - vz; let k = 0, nx = 0, ny = 0, nz = 0;
      if (!flat) { const a = nrm[i3], b = nrm[i3 + 2]; nx = a * cs + b * sn; ny = nrm[i3 + 1]; nz = b * cs - a * sn; k = (nx * wx + ny * wy + nz * wz) * dr; }
      vx = (vx + nx * k + wx * e) * dm; vy = (vy + ny * k + wy * e) * dm - g; vz = (vz + nz * k + wz * e) * dm; let ax = x[i3] + vx * h, ay = x[i3 + 1] + vy * h, az = x[i3 + 2] + vz * h; const D = drv[i] * h; if (D > 0) { ax += (t0[i3] * w1 + t1[i3] * u - ax) * D; ay += (t0[i3 + 1] * w1 + t1[i3 + 1] * u - ay) * D; az += (t0[i3 + 2] * w1 + t1[i3 + 2] * u - az) * D; } x[i3] = ax; x[i3 + 1] = ay; x[i3 + 2] = az;
    }
    const it = S.iterations ?? 2; for (let a = 0; a < it; a++) this.links(); this.limits(u); this.collide(u, floor);
    const vh = 1 / h; for (let f = 0; f < nf; f++) { const i3 = free[f] * 3; let ax = (x[i3] - p[i3]) * vh, ay = (x[i3 + 1] - p[i3 + 1]) * vh, az = (x[i3 + 2] - p[i3 + 2]) * vh; const l = ax * ax + ay * ay + az * az; if (l > 196) { const k = 14 / Math.sqrt(l); ax *= k; ay *= k; az *= k; } vel[i3] = ax; vel[i3 + 1] = ay; vel[i3 + 2] = az; }
  }
  /** lengths, softest first; (d2 - L2) / (d2 + L2) stands in for (d - L) / d and saves the root */
  private links() { const { x, ci, cj, L2, wa, wb } = this; for (let c = 0; c < ci.length; c++) { const i = ci[c], j = cj[c], xi = x[i], yi = x[i + 1], zi = x[i + 2], xj = x[j], yj = x[j + 1], zj = x[j + 2], dx = xj - xi, dy = yj - yi, dz = zj - zi, d = dx * dx + dy * dy + dz * dz, L = L2[c], f = (d - L) / (d + L), a = f * wa[c], b = f * wb[c]; x[i] = xi + dx * a; x[i + 1] = yi + dy * a; x[i + 2] = zi + dz * a; x[j] = xj - dx * b; x[j + 1] = yj - dy * b; x[j + 2] = zj - dz * b; } }
  private limits(u: number) {
    const { x, t0, t1, tn, free, tethI, teth, reach, back, scale: sc } = this, w1 = 1 - u;
    for (let f = 0; f < free.length; f++) { const i = free[f], i3 = i * 3; let px = x[i3], py = x[i3 + 1], pz = x[i3 + 2];
      const a = tethI[i]; if (a >= 0) { const dx = px - x[a], dy = py - x[a + 1], dz = pz - x[a + 2], d = dx * dx + dy * dy + dz * dz, m = teth[i] * sc; if (d > m * m) { const k = m / Math.sqrt(d) - 1; px += dx * k; py += dy * k; pz += dz * k; } }
      const tx = t0[i3] * w1 + t1[i3] * u, ty = t0[i3 + 1] * w1 + t1[i3 + 1] * u, tz = t0[i3 + 2] * w1 + t1[i3 + 2] * u; let dx = px - tx, dy = py - ty, dz = pz - tz;
      if (back !== null) { const nx = tn[i3], ny = tn[i3 + 1], nz = tn[i3 + 2], nd = dx * nx + dy * ny + dz * nz, b = -back[i] * sc; if (nd < b) { const k = b - nd; dx += nx * k; dy += ny * k; dz += nz * k; } }
      const m = reach[i] * sc, d = dx * dx + dy * dy + dz * dz; if (d > m * m) { const k = m / Math.sqrt(d); dx *= k; dy *= k; dz *= k; } x[i3] = tx + dx; x[i3 + 1] = ty + dy; x[i3 + 2] = tz + dz;
    }
  }
  private collide(u: number, floor: number) {
    const { x, p, cap, c0, c1, pk, pi, pd, np, free, scale: sc } = this, fl = floor + 0.012, w1 = 1 - u; let last = -1, ax = 0, ay = 0, az = 0, bx = 0, by = 0, bz = 0, ib = 0, r1 = 0, dr = 0;
    for (let q = 0; q < np; q++) {
      const k = pk[q], i = pi[q]; if (k !== last) { last = k; const o = k * 6; ax = c0[o] * w1 + c1[o] * u; ay = c0[o + 1] * w1 + c1[o + 1] * u; az = c0[o + 2] * w1 + c1[o + 2] * u; bx = c0[o + 3] * w1 + c1[o + 3] * u - ax; by = c0[o + 4] * w1 + c1[o + 4] * u - ay; bz = c0[o + 5] * w1 + c1[o + 5] * u - az; ib = 1 / (bx * bx + by * by + bz * bz || 1e-9); r1 = cap[k].r * sc; dr = (cap[k].r2 - cap[k].r) * sc; }
      const qx = x[i] - ax, qy = x[i + 1] - ay, qz = x[i + 2] - az; let t = (qx * bx + qy * by + qz * bz) * ib; t = t < 0 ? 0 : t > 1 ? 1 : t; const dx = qx - bx * t, dy = qy - by * t, dz = qz - bz * t, r = r1 + dr * t - pd[q], d2 = dx * dx + dy * dy + dz * dz; if (r <= 0 || d2 >= r * r || d2 < 1e-10) continue; const f = r / Math.sqrt(d2) - 1; let X = x[i] + dx * f, Y = x[i + 1] + dy * f, Z = x[i + 2] + dz * f; x[i] = X + (p[i] - X) * 0.12; x[i + 1] = Y + (p[i + 1] - Y) * 0.12; x[i + 2] = Z + (p[i + 2] - Z) * 0.12;
    }
    for (let f = 0; f < free.length; f++) { const i = free[f] * 3; if (x[i + 1] < fl) { x[i + 1] = fl; x[i] += (p[i] - x[i]) * 0.4; x[i + 2] += (p[i + 2] - x[i + 2]) * 0.4; } }
  }
  /** move the bones: model space = world with the character's place, turn and size taken out */
  private write(pos: Vector3, yaw: number) {
    const sc = 1 / this.scale, cs = Math.cos(yaw) * sc, sn = Math.sin(yaw) * sc, { x, m, n, restI: Q, bones } = this; for (let i = 0; i < n * 3; i += 3) { const dx = x[i] - pos.x, dz = x[i + 2] - pos.z; m[i] = dx * cs - dz * sn; m[i + 1] = (x[i + 1] - pos.y) * sc; m[i + 2] = dx * sn + dz * cs; }
    if (FM.length < n * 9) FM = D64(n * 9); const F = FM; this.frames(m, this.nrm, F);
    for (let i = 0; i < bones.length; i++) { const b = bones[i]; if (!b) continue; const e = b.matrix.elements, o = i * 9, i3 = i * 3, a0 = F[o], a1 = F[o + 1], a2 = F[o + 2], b0 = F[o + 3], b1 = F[o + 4], b2 = F[o + 5], c0 = F[o + 6], c1 = F[o + 7], c2 = F[o + 8], q0 = Q[o], q1 = Q[o + 1], q2 = Q[o + 2], q3 = Q[o + 3], q4 = Q[o + 4], q5 = Q[o + 5], q6 = Q[o + 6], q7 = Q[o + 7], q8 = Q[o + 8];
      e[0] = a0 * q0 + a1 * q3 + a2 * q6; e[1] = b0 * q0 + b1 * q3 + b2 * q6; e[2] = c0 * q0 + c1 * q3 + c2 * q6; e[4] = a0 * q1 + a1 * q4 + a2 * q7; e[5] = b0 * q1 + b1 * q4 + b2 * q7; e[6] = c0 * q1 + c1 * q4 + c2 * q7; e[8] = a0 * q2 + a1 * q5 + a2 * q8; e[9] = b0 * q2 + b1 * q5 + b2 * q8; e[10] = c0 * q2 + c1 * q5 + c2 * q8; e[12] = m[i3]; e[13] = m[i3 + 1]; e[14] = m[i3 + 2]; b.matrixWorldNeedsUpdate = true; }
  }
}
const VB = new Vector3(); let FM = D64(0);

/** Everything one character wears, with level of detail: full rate close by, half rate from `near`, carried rigidly by the body beyond `far`, nothing outside the picture. */
export class ClothSet {
  /** metres from the camera */ static near = 9; static far = 16; /** false: always simulate (close-up tools) */ static lod = true; /** points per step at full rate before the next characters drop to half */ static budget = 1150;
  private static now = -1; private static spent = 0; private tier = -1; private tick = 0; private acc = 0; private n: number;
  constructor(public list: Cloth[]) { this.n = list.reduce((s, c) => s + c.n, 0); }
  reset() { for (const c of this.list) c.reset(); this.tier = -1; }
  /** gone: dissolved or otherwise not worth moving */
  update(dt: number, a: Actor, gone = false) {
    if (!Cloth.enabled || !this.list.length) return; const was = this.tier, own = a.team === 'player'; let t = gone ? 3 : own || !ClothSet.lod ? 0 : this.want(a, was); this.tick++;
    if (a.game.time !== ClothSet.now) { ClothSet.now = a.game.time; ClothSet.spent = 0; } if (t === 0 && !own) { if (ClothSet.spent + this.n > ClothSet.budget && ClothSet.lod) t = 1; } if (t === 0) ClothSet.spent += this.n; this.tier = t;
    if (was < 0) { for (const c of this.list) t < 2 ? c.update(dt, a.pos, a.yaw, a.scale) : c.follow(a.pos, a.yaw, a.scale); return; } // first sight
    if (t === 3) return; if (t === 2) { if (was !== 2 || (this.tick & 3) === 0) for (const c of this.list) c.follow(a.pos, a.yaw, a.scale); return; }
    if (was >= 3) for (const c of this.list) c.wake(a.pos, a.yaw, a.scale); this.acc += dt; if (t === 1 && was === 1 && this.tick & 1) return; const d = this.acc; this.acc = 0; for (const c of this.list) c.update(d, a.pos, a.yaw, a.scale);
  }
  private want(a: Actor, was: number) {
    if (a.state === 'sleep') return 3; const c = a.game.cam.cam, { x, y, z: k, w } = c.quaternion, R = 1.7 * a.scale, dx = a.pos.x - c.position.x, dy = a.pos.y + 0.9 * a.scale - c.position.y, dz = a.pos.z - c.position.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz); if (d > 60) return 3;
    const z = -(dx * 2 * (x * k + y * w) + dy * 2 * (y * k - x * w) + dz * (1 - 2 * (x * x + y * y))), sx = dx * (1 - 2 * (y * y + k * k)) + dy * 2 * (x * y + k * w) + dz * 2 * (x * k - y * w), sy = dx * 2 * (x * y - k * w) + dy * (1 - 2 * (x * x + k * k)) + dz * 2 * (y * k + x * w), ty = Math.tan((c.fov * Math.PI) / 360), tx = ty * c.aspect; if (d > R * 1.5 && (z < -R || Math.abs(sx) > z * tx + R * Math.sqrt(1 + tx * tx) || Math.abs(sy) > z * ty + R * Math.sqrt(1 + ty * ty))) return 3;
    const s = (t: number) => (was >= 0 && was < t ? 0.8 : -0.4); return d > ClothSet.far + s(2) ? 2 : d > ClothSet.near + s(1) ? 1 : 0;
  }
}
