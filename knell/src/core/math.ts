import { Quaternion, Vector3 } from 'three';
export const TAU = Math.PI * 2;
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const invlerp = (a: number, b: number, v: number) => clamp01((v - a) / (b - a));
export const smooth = (t: number) => { t = clamp01(t); return t * t * (3 - 2 * t); };
export const remapSmooth = (a: number, b: number, v: number) => smooth(invlerp(a, b, v));
/** frame-rate independent damping: fraction-per-second style */
export const damp = (a: number, b: number, k: number, dt: number) => lerp(a, b, 1 - Math.exp(-k * dt));
export const wrapAngle = (a: number) => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
export const angleDiff = (from: number, to: number) => wrapAngle(to - from);
export const turnToward = (from: number, to: number, max: number) => wrapAngle(from + clamp(angleDiff(from, to), -max, max));
/** yaw convention: 0 faces +Z, positive turns toward +X (three.js rotation.y) */
export const yawOf = (dx: number, dz: number) => Math.atan2(dx, dz);
export const yawVec = (yaw: number, out = new Vector3()) => out.set(Math.sin(yaw), 0, Math.cos(yaw));
export const distXZ = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
export const UP = new Vector3(0, 1, 0);

export class Rng {
  private s: number;
  constructor(seed = 1) { this.s = seed >>> 0; }
  seed(s: number) { this.s = s >>> 0; }
  next() { let t = (this.s += 0x6d2b79f5); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  range(a: number, b: number) { return a + (b - a) * this.next(); }
  int(n: number) { return Math.floor(this.next() * n); }
  pick<T>(a: readonly T[]): T { return a[this.int(a.length)]; }
  sign() { return this.next() < 0.5 ? -1 : 1; }
}

/** monotone piecewise cubic through [x,y] keys (Fritsch-Carlson); used for attack time warps */
export class MonoCurve {
  private m: number[] = [];
  constructor(public keys: readonly (readonly [number, number])[]) {
    const n = keys.length, d: number[] = [];
    for (let i = 0; i < n - 1; i++) d.push((keys[i + 1][1] - keys[i][1]) / Math.max(1e-6, keys[i + 1][0] - keys[i][0]));
    for (let i = 0; i < n; i++) this.m.push(i === 0 ? d[0] ?? 0 : i === n - 1 ? d[n - 2] ?? 0 : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]));
  }
  at(x: number) {
    const k = this.keys, n = k.length;
    if (x <= k[0][0]) return k[0][1];
    if (x >= k[n - 1][0]) return k[n - 1][1];
    let i = 0; while (i < n - 2 && x > k[i + 1][0]) i++;
    const h = k[i + 1][0] - k[i][0], t = (x - k[i][0]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * k[i][1] + (t3 - 2 * t2 + t) * h * this.m[i] + (-2 * t3 + 3 * t2) * k[i + 1][1] + (t3 - t2) * h * this.m[i + 1];
  }
}
/** critically damped spring for scalars */
export class Spring {
  v = 0;
  constructor(public x = 0, public target = 0, public omega = 12, public zeta = 1) {}
  step(dt: number) { const a = this.omega * this.omega * (this.target - this.x) - 2 * this.zeta * this.omega * this.v; this.v += a * dt; this.x += this.v * dt; return this.x; }
}
export const qTmp = new Quaternion();
