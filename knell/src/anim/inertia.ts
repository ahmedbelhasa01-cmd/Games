import type { Pose } from './clips';
/** Inertialised transitions (Bollo): on switch, keep the previous motion's offset + velocity and decay it to zero with a quintic.
 *  Transitions therefore never pop, whatever the source pose or time. */
export class Inertializer {
  private ax: Float32Array; private x0: Float32Array; private v0: Float32Array; private p0 = new Float32Array(3); private pv = new Float32Array(3);
  private prev: Float32Array; private prev2: Float32Array; private pp = new Float32Array(3); private pp2 = new Float32Array(3); private pdt = 1 / 60;
  private t = 1e9; private dur = 0.2; private pending = -1; has = 0;
  constructor(private nb: number) { this.ax = new Float32Array(nb * 3); this.x0 = new Float32Array(nb); this.v0 = new Float32Array(nb); this.prev = new Float32Array(nb * 4); this.prev2 = new Float32Array(nb * 4); }
  request(dur: number) { this.pending = dur; }
  reset() { this.t = 1e9; this.pending = -1; this.has = 0; }
  apply(p: Pose, dt: number) {
    const nb = this.nb, q = p.q;
    if (this.pending >= 0 && this.has >= 2) {
      const T = this.pending; this.dur = T; this.t = 0;
      for (let i = 0; i < nb; i++) {
        const o = i * 4; // offset = prev * inv(target)
        rel(this.prev, o, q, o, R1); rel(this.prev2, o, q, o, R2);
        let w = R1[3]; if (w < 0) { R1[0] = -R1[0]; R1[1] = -R1[1]; R1[2] = -R1[2]; w = -w; }
        const s = Math.hypot(R1[0], R1[1], R1[2]); const ang = 2 * Math.atan2(s, w);
        if (s < 1e-6) { this.x0[i] = 0; this.v0[i] = 0; this.ax[i * 3] = 1; continue; }
        const x = R1[0] / s, y = R1[1] / s, z = R1[2] / s; this.ax[i * 3] = x; this.ax[i * 3 + 1] = y; this.ax[i * 3 + 2] = z;
        let a2 = 2 * Math.atan2(R2[0] * x + R2[1] * y + R2[2] * z, R2[3]); if (a2 > Math.PI) a2 -= Math.PI * 2; if (a2 < -Math.PI) a2 += Math.PI * 2;
        this.x0[i] = ang; let v = (ang - a2) / this.pdt; if (v > 0) v = 0; const lim = (-5 * ang) / T; if (v < lim) v = lim; this.v0[i] = v;
      }
      for (let k = 0; k < 3; k++) { this.p0[k] = this.pp[k] - p.pel[k]; this.pv[k] = (this.pp[k] - this.pp2[k]) / this.pdt * 0.5; const lim = Math.abs(5 * this.p0[k] / T); this.pv[k] = Math.max(-lim, Math.min(lim, this.pv[k])); }
      this.pending = -1;
    } else if (this.pending >= 0) this.pending = -1;
    if (this.t < this.dur) {
      this.t += dt; const T = this.dur, t = Math.min(this.t, T);
      for (let i = 0; i < nb; i++) {
        const x = decay(this.x0[i], this.v0[i], t, T); if (Math.abs(x) < 1e-5) continue;
        const h = x / 2, s = Math.sin(h), c = Math.cos(h), ax = this.ax[i * 3] * s, ay = this.ax[i * 3 + 1] * s, az = this.ax[i * 3 + 2] * s, o = i * 4;
        const bx = q[o], by = q[o + 1], bz = q[o + 2], bw = q[o + 3];
        q[o] = c * bx + ax * bw + ay * bz - az * by; q[o + 1] = c * by - ax * bz + ay * bw + az * bx; q[o + 2] = c * bz + ax * by - ay * bx + az * bw; q[o + 3] = c * bw - ax * bx - ay * by - az * bz;
      }
      for (let k = 0; k < 3; k++) { const s = Math.sign(this.p0[k]) || 1; p.pel[k] += s * decay(Math.abs(this.p0[k]), this.pv[k] * s, t, T); }
    }
    if (dt > 0) { this.prev2.set(this.prev); this.prev.set(q); this.pp2.set(this.pp); this.pp.set(p.pel); this.pdt = dt; this.has++; }
  }
}
const R1 = [0, 0, 0, 1], R2 = [0, 0, 0, 1];
function rel(a: Float32Array, i: number, b: Float32Array, j: number, o: number[]) { // a * conj(b)
  const ax = a[i], ay = a[i + 1], az = a[i + 2], aw = a[i + 3], bx = -b[j], by = -b[j + 1], bz = -b[j + 2], bw = b[j + 3];
  o[0] = aw * bx + ax * bw + ay * bz - az * by; o[1] = aw * by - ax * bz + ay * bw + az * bx; o[2] = aw * bz + ax * by - ay * bx + az * bw; o[3] = aw * bw - ax * bx - ay * by - az * bz;
}
function decay(x0: number, v0: number, t: number, t1: number) {
  if (x0 < 1e-6) return 0; if (v0 !== 0) t1 = Math.min(t1, (-5 * x0) / Math.min(v0, -1e-6)); if (v0 > 0) v0 = 0; if (t >= t1) return 0;
  const a0 = Math.max(0, (-8 * v0 * t1 - 20 * x0) / (t1 * t1)), t2 = t1 * t1, t3 = t2 * t1, t4 = t3 * t1, t5 = t4 * t1;
  const A = -(a0 * t2 + 6 * v0 * t1 + 12 * x0) / (2 * t5), B = (3 * a0 * t2 + 16 * v0 * t1 + 30 * x0) / (2 * t4), C = -(3 * a0 * t2 + 12 * v0 * t1 + 20 * x0) / (2 * t3);
  return Math.max(0, ((((A * t + B) * t + C) * t + a0 / 2) * t + v0) * t + x0);
}
