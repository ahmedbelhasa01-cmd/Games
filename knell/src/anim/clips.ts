import { clamp, clamp01 } from '../core/math';
import { addDerived } from './derived';
export interface ClipMeta { n: number; dur: number; loop: boolean; rot: number; pel: number; rm: number; con: number; phase: number; speed: number; rmEnd: [number, number]; minH: number }
export interface Clip { id: string; n: number; dur: number; loop: boolean; rot: Int16Array; pel: Float32Array; rm: Float32Array; con: Uint8Array; phase: number; speed: number; rmEnd: [number, number]; fps: number }
export interface RigDef { names: string[]; parent: number[]; restT: number[][]; restR: number[][] }

/** All humanoid clips share one 45-bone rig; see tools/build-anims.mjs. */
export class ClipLibrary {
  clips = new Map<string, Clip>();
  rig!: RigDef; fps = 30; nb = 0;
  index = new Map<string, number>();
  async load(base: string) {
    const [meta, bin] = await Promise.all([fetch(base + 'anims.json').then(r => r.json()), fetch(base + 'anims.bin').then(r => r.arrayBuffer())]);
    this.parse(meta, bin);
  }
  parse(meta: any, bin: ArrayBuffer) {
    this.rig = { names: meta.bones, parent: meta.parent, restT: meta.restT, restR: meta.restR };
    this.fps = meta.fps; this.nb = meta.bones.length;
    meta.bones.forEach((n: string, i: number) => this.index.set(n, i));
    for (const [id, c] of Object.entries<ClipMeta>(meta.clips)) {
      this.clips.set(id, { id, n: c.n, dur: c.dur, loop: c.loop, phase: c.phase, speed: c.speed, rmEnd: c.rmEnd, fps: this.fps,
        rot: new Int16Array(bin, c.rot, c.n * this.nb * 4), pel: new Float32Array(bin, c.pel, c.n * 3), rm: new Float32Array(bin, c.rm, c.n * 2), con: new Uint8Array(bin, c.con, c.n) });
    }
    addDerived(this);
  }
  get(id: string): Clip { const c = this.clips.get(id); if (!c) throw new Error('missing clip ' + id); return c; }
}

/** local rotations for every bone + pelvis translation (model space, metres) */
export class Pose {
  q: Float32Array; pel = new Float32Array(3); conL = 1; conR = 1;
  constructor(public nb: number) { this.q = new Float32Array(nb * 4); for (let i = 0; i < nb; i++) this.q[i * 4 + 3] = 1; }
  copy(p: Pose) { this.q.set(p.q); this.pel.set(p.pel); this.conL = p.conL; this.conR = p.conR; return this; }
}
const K = 1 / 32767;
export function sampleClip(c: Clip, time: number, out: Pose) {
  const fps = c.fps; let f: number;
  if (c.loop) { const n = c.n - 1; f = ((time * fps) % n + n) % n; } else f = clamp(time * fps, 0, c.n - 1);
  const i0 = Math.min(Math.floor(f), c.n - 1), i1 = Math.min(i0 + 1, c.n - 1), u = f - i0, nb = out.nb, r = c.rot, q = out.q;
  let a = i0 * nb * 4, b = i1 * nb * 4;
  for (let i = 0; i < nb * 4; i += 4, a += 4, b += 4) {
    const ax = r[a], ay = r[a + 1], az = r[a + 2], aw = r[a + 3]; let bx = r[b], by = r[b + 1], bz = r[b + 2], bw = r[b + 3];
    if (ax * bx + ay * by + az * bz + aw * bw < 0) { bx = -bx; by = -by; bz = -bz; bw = -bw; }
    const x = ax + (bx - ax) * u, y = ay + (by - ay) * u, z = az + (bz - az) * u, w = aw + (bw - aw) * u;
    const l = 1 / Math.sqrt(x * x + y * y + z * z + w * w);
    q[i] = x * l; q[i + 1] = y * l; q[i + 2] = z * l; q[i + 3] = w * l;
  }
  for (let k = 0; k < 3; k++) out.pel[k] = c.pel[i0 * 3 + k] + (c.pel[i1 * 3 + k] - c.pel[i0 * 3 + k]) * u;
  const c0 = c.con[i0], c1 = c.con[i1];
  out.conL = (c0 & 1 ? 1 - u : 0) + (c1 & 1 ? u : 0); out.conR = (c0 & 2 ? 1 - u : 0) + (c1 & 2 ? u : 0);
}
export function sampleRm(c: Clip, time: number, out: [number, number]) {
  const fps = c.fps; let cyc = 0, f = time * fps; const n = c.n - 1;
  if (c.loop) { cyc = Math.floor(f / n); f -= cyc * n; } else f = clamp(f, 0, n);
  const i0 = Math.min(Math.floor(f), n), i1 = Math.min(i0 + 1, n), u = f - i0;
  out[0] = c.rm[i0 * 2] + (c.rm[i1 * 2] - c.rm[i0 * 2]) * u + cyc * c.rmEnd[0];
  out[1] = c.rm[i0 * 2 + 1] + (c.rm[i1 * 2 + 1] - c.rm[i0 * 2 + 1]) * u + cyc * c.rmEnd[1];
}
export function blendPose(a: Pose, b: Pose, w: number, out: Pose, mask?: Float32Array) {
  const nb = a.nb, A = a.q, B = b.q, O = out.q; w = clamp01(w);
  for (let j = 0, i = 0; j < nb; j++, i += 4) {
    const t = mask ? w * mask[j] : w;
    let bx = B[i], by = B[i + 1], bz = B[i + 2], bw = B[i + 3]; const ax = A[i], ay = A[i + 1], az = A[i + 2], aw = A[i + 3];
    if (ax * bx + ay * by + az * bz + aw * bw < 0) { bx = -bx; by = -by; bz = -bz; bw = -bw; }
    const x = ax + (bx - ax) * t, y = ay + (by - ay) * t, z = az + (bz - az) * t, W = aw + (bw - aw) * t;
    const l = 1 / Math.sqrt(x * x + y * y + z * z + W * W);
    O[i] = x * l; O[i + 1] = y * l; O[i + 2] = z * l; O[i + 3] = W * l;
  }
  const tp = mask ? w * mask[1] : w;
  for (let k = 0; k < 3; k++) out.pel[k] = a.pel[k] + (b.pel[k] - a.pel[k]) * tp;
  out.conL = a.conL + (b.conL - a.conL) * tp; out.conR = a.conR + (b.conR - a.conR) * tp;
}
