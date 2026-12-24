import { Quaternion, Vector3 } from 'three';
import type { Clip, ClipLibrary } from './clips';
import { Rig } from './rig';
import { smooth } from '../core/math';
/** Clips assembled at load time from trimmed segments of baked ones: [id, from, to] in seconds. */
export const DERIVED: Record<string, [string, number, number][]> = {
  sw1: [['sw_a', 0, 0.4], ['sw_a_rec', 0, 0.93]],
  sw2: [['sw_b', 0, 0.5], ['sw_b_rec', 0.03, 0.97]],
  /** woodcutter's diagonal: the wind-up half of the loop, then the cut */
  chop: [['chop_wood', 0.7, 1.63], ['chop_wood', 0, 0.62]],
  /** lunge without the source clip's flourish: straight back to guard. `BLEND` interpolated frames bridge the segments */
  pk_thrust: [['staff_combo', 0.5, 2.6]],
  hook: [['mining', 0, 1.45]],
  lunge: [['spear_thrust', 0.1, 0.42], ['spear_thrust', 0.72, 1.1]],
};
/** Polearm clips point the shaft across the body; turn the whole pose (radians) so a thrust lands dead ahead. */
const YAW: Record<string, number> = { pk_thrust: 0.3, lunge: 0.28, pk_idle: 0.3, hook: -0.24 };
const BLEND: Record<string, number> = { lunge: 7 };
/** Ready stances cut from the settled end of a two-handed clip, breathing back and forth: [id, clip, from, to, seconds per half] */
const STANCES: [string, string, number, number, number][] = [['gs_idle', 'th_h', 1.36, 1.63, 1.5], ['pk_idle', 'staff_combo', 2.2, 2.9, 1.7]];
/** The source jog and sprint bound along with a third of a second of hang time. Shorten the airborne part, keep the stance at true speed
 *  (so the foot still matches the ground) and flatten the pelvis bounce, re-solving the legs. */
const GAITS: Record<string, { src: string; flight: number; bounce: number; level: number }> = {
  run: { src: 'jog', flight: 0.4, bounce: 0.34, level: 0.845 }, dash: { src: 'sprint', flight: 0.52, bounce: 0.55, level: 0.9 }, zdash: { src: 'zrun', flight: 0.6, bounce: 0.7, level: 0.89 },
};
export function addDerived(lib: ClipLibrary) { for (const [id, segs] of Object.entries(DERIVED)) lib.clips.set(id, concat(lib, id, segs)); for (const [id, g] of Object.entries(GAITS)) lib.clips.set(id, gait(lib, id, g)); for (const x of STANCES) lib.clips.set(x[0], stance(lib, ...x));
  for (const [id, y] of Object.entries(YAW)) { const c = lib.get(id), qy = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), y), q = new Quaternion(); for (let i = 0; i < c.n; i++) { const k = i * lib.nb * 4; q.set(c.rot[k], c.rot[k + 1], c.rot[k + 2], c.rot[k + 3]).normalize().premultiply(qy); c.rot.set([q.x, q.y, q.z, q.w].map(v => Math.round(v * 32767)), k); const x = c.rm[i * 2], z = c.rm[i * 2 + 1]; c.rm[i * 2] = x * Math.cos(y) + z * Math.sin(y); c.rm[i * 2 + 1] = z * Math.cos(y) - x * Math.sin(y); } } }
function stance(lib: ClipLibrary, id: string, src: string, a: number, b: number, half: number): Clip {
  const c = concat(lib, id, [[src, a, b]]), nb = lib.nb, m = c.n, n = m * 2 - 1; const rot = new Int16Array(n * nb * 4), pel = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const j = i < m ? i : n - 1 - i; rot.set(c.rot.subarray(j * nb * 4, (j + 1) * nb * 4), i * nb * 4); pel.set(c.pel.subarray(j * 3, j * 3 + 3), i * 3); }
  return { ...c, n, dur: half * 2, fps: (n - 1) / (half * 2), loop: true, rot, pel, rm: new Float32Array(n * 2), con: new Uint8Array(n).fill(3), rmEnd: [0, 0] };
}
function gait(lib: ClipLibrary, id: string, o: { src: string; flight: number; bounce: number; level: number }): Clip {
  const c = lib.get(o.src), nb = lib.nb, N = c.n - 1; const times = [0]; for (let f = 0; f < N; f++) { const air = (c.con[f] ? 0 : 0.5) + (c.con[f + 1] ? 0 : 0.5); times.push(times[f] + (1 - air * (1 - o.flight)) / lib.fps); }
  const dur = times[N], fps = 60, n = Math.max(8, Math.round(dur * fps)) + 1; const rig = new Rig(lib); const rot = new Int16Array(n * nb * 4), pel = new Float32Array(n * 3), rm = new Float32Array(n * 2), con = new Uint8Array(n); let mean = 0; for (let f = 0; f < N; f++) mean += c.pel[f * 3 + 1] / N;
  const legs = (['l', 'r'] as const).map(s => ({ t: rig.i('thigh_' + s), c: rig.i('calf_' + s), a: rig.i('foot_' + s), b: rig.i('ball_' + s) })); const q0 = new Quaternion(), q1 = new Quaternion();
  for (let i = 0; i < n; i++) {
    const t = (i / (n - 1)) * dur; let f = 0; while (f < N - 1 && times[f + 1] <= t) f++; const u = Math.min(1, (t - times[f]) / (times[f + 1] - times[f])); const A = f * nb * 4, B = A + nb * 4;
    for (let b = 0; b < nb; b++) { q0.set(c.rot[A + b * 4], c.rot[A + b * 4 + 1], c.rot[A + b * 4 + 2], c.rot[A + b * 4 + 3]).normalize(); q1.set(c.rot[B + b * 4], c.rot[B + b * 4 + 1], c.rot[B + b * 4 + 2], c.rot[B + b * 4 + 3]).normalize(); rig.setLocal(b, q0.slerp(q1, u)); }
    const P = [0, 1, 2].map(k => c.pel[f * 3 + k] + (c.pel[f * 3 + 3 + k] - c.pel[f * 3 + k]) * u); rig.pel.set(P[0], P[1], P[2]); rig.fk(); const feet = legs.map(l => ({ a: rig.pos(l.a), r: rig.rot(l.a), h: rig.pos(l.b).y })); const y = o.level + (P[1] - mean) * o.bounce, d = y - P[1]; rig.pel.y = y; rig.fk();
    legs.forEach((l, k) => { const g = feet[k]; g.a.y += d * smooth((g.h - 0.04) / 0.2); rig.twoBone(l.t, l.c, l.a, g.a, 1, new Vector3(0, 0, 1), g.r); });
    for (let b = 0; b < nb * 4; b++) rot[i * nb * 4 + b] = Math.round(rig.lq[b] * 32767); pel.set([P[0], y, P[2]], i * 3); con[i] = u < 0.5 ? c.con[f] : c.con[f + 1]; rm[i * 2 + 1] = c.speed * t;
  }
  return { id, n, dur, loop: true, rot, pel, rm, con, phase: c.phase, speed: c.speed, rmEnd: [0, c.speed * dur], fps };
}
function concat(lib: ClipLibrary, id: string, segs: [string, number, number][]): Clip {
  const nb = lib.nb, fps = lib.fps, parts = segs.map(([c, a, b]) => { const k = lib.get(c); const f0 = Math.max(0, Math.round(a * fps)), f1 = Math.min(k.n - 1, Math.round(b * fps)); return { k, f0, n: f1 - f0 + 1 }; });
  const gap = BLEND[id] ?? 0; const n = parts.reduce((s, p) => s + p.n, 0) + gap * (parts.length - 1); const rot = new Int16Array(n * nb * 4), pel = new Float32Array(n * 3), rm = new Float32Array(n * 2), con = new Uint8Array(n);
  let o = 0, bx = 0, bz = 0;
  for (const { k, f0, n: m } of parts) {
    rot.set(k.rot.subarray(f0 * nb * 4, (f0 + m) * nb * 4), o * nb * 4); pel.set(k.pel.subarray(f0 * 3, (f0 + m) * 3), o * 3); con.set(k.con.subarray(f0, f0 + m), o);
    const rx = k.rm[f0 * 2], rz = k.rm[f0 * 2 + 1]; for (let i = 0; i < m; i++) { rm[(o + i) * 2] = bx + k.rm[(f0 + i) * 2] - rx; rm[(o + i) * 2 + 1] = bz + k.rm[(f0 + i) * 2 + 1] - rz; }
    o += m; bx = rm[o * 2 - 2]; bz = rm[o * 2 - 1];
    if (gap && o < n) { // smooth bridge toward the next segment's first frame
      const nx = parts[parts.findIndex(p => p.k === k && p.f0 === f0) + 1], a = new Quaternion(), b = new Quaternion(); const A = (o - 1) * nb * 4, B = nx.f0 * nb * 4;
      for (let g = 1; g <= gap; g++) { const u = smooth(g / (gap + 1)), j = o + g - 1; for (let q = 0; q < nb * 4; q += 4) { a.set(rot[A + q], rot[A + q + 1], rot[A + q + 2], rot[A + q + 3]).normalize(); b.set(nx.k.rot[B + q], nx.k.rot[B + q + 1], nx.k.rot[B + q + 2], nx.k.rot[B + q + 3]).normalize(); a.slerp(b, u); rot.set([a.x, a.y, a.z, a.w].map(v => Math.round(v * 32767)), j * nb * 4 + q); } for (let q = 0; q < 3; q++) pel[j * 3 + q] = pel[(o - 1) * 3 + q] + (nx.k.pel[nx.f0 * 3 + q] - pel[(o - 1) * 3 + q]) * u; rm[j * 2] = bx; rm[j * 2 + 1] = bz; con[j] = con[o - 1]; }
      o += gap;
    }
  }
  return { id, n, dur: (n - 1) / fps, loop: false, rot, pel, rm, con, phase: 0, speed: 0, rmEnd: [bx, bz], fps };
}
