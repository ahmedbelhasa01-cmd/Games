// Walks the gameplay capsule through the level: node --experimental-transform-types tools/blender/world/walk.mts [verbose]
import fs from 'fs'; import { Vector3 } from 'three';
import { Physics } from '../../../src/world/physics.ts';
const D = JSON.parse(fs.readFileSync(new URL('../../../public/models/world/world.json', import.meta.url), 'utf8')); const verbose = process.argv.includes('verbose');
const ph = await Physics.create(); const tag: Record<string, any[]> = {};
for (const d of D.colliders) { const o = { layers: d.l, surface: d.s }; const c = d.k === 'b' ? ph.box(d.c[0], d.c[1], d.c[2], d.h[0], d.h[1], d.h[2], d.q ? { ...o, rot: { x: d.q[0], y: d.q[1], z: d.q[2], w: d.q[3] } } : o) : d.k === 'c' ? ph.cylinder(d.c[0], d.c[1], d.c[2], d.h[0], d.h[1], o) : ph.trimesh(new Float32Array(d.v), new Uint32Array(d.i), o); if (d.t) (tag[d.t] ??= []).push(c); }
const setGate = (open: boolean) => { tag.gate.forEach(c => ph.setEnabled(c, !open)); tag.gateLeaf.forEach(c => ph.setEnabled(c, open)); }; const setFog = (on: boolean) => tag.fog.forEach(c => ph.setEnabled(c, on));
const R = 0.34, H = 1.8, half = H / 2; const col = ph.capsule(R, H); const g = { y: 0, n: new Vector3() }; let fails = 0;
/** walk through waypoints at `speed`; reports stalls, ungrounded frames, foot height error, height pops */
function walk(name: string, pts: number[][], speed = 4.6, r = R) {
  const c = r === R ? col : ph.capsule(r, H); const p = new Vector3(pts[0][0], pts[0][1] + 0.02, pts[0][2]); let slow = 0, yv = 0, t = 0, air = 0, airMax = 0, stall = 0, worst = 0, minR = 1e9, minP = '', footErr = 0, footAt = '', pop = 0, popAt = '', surf = new Set<string>(); const dt = 1 / 60;
  for (let i = 1; i < pts.length; i++) {
    const [tx, , tz] = pts[i]; let n = 0; let best = 1e9, since = 0;
    for (;;) {
      const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz); if (d < 0.25) break; const s = Math.min(speed * dt, d); const v = new Vector3((dx / d) * s, 0, (dz / d) * s); if (yv !== 0 || !process.env.YV) yv = Math.max(-20, yv - 22 * dt); v.y = yv * dt; const o = p.clone(); const gr = ph.move(c, p, half, v); if (gr) yv = process.env.YV ? +process.env.YV : -2; air = gr ? 0 : air + 1; airMax = Math.max(airMax, air);
      const m = Math.hypot(p.x - o.x, p.z - o.z) / s; if (m < 0.3) slow++; if (m < minR) { minR = m; minP = `${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}`; } const dy = Math.abs(p.y - o.y); if (dy > pop) { pop = dy; popAt = `${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}`; }
      if (ph.ground(p.x, p.y + 0.55, p.z, g, 1.6)) { surf.add(ph.lastSurface); const e = Math.abs(g.y - p.y); if (e > footErr) { footErr = e; footAt = `${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)} foot ${g.y.toFixed(2)}`; } } else { footErr = 9; footAt = `no floor ${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}`; }
      if (d < best - 0.01) { best = d; since = 0; } else since++; if (since > 40) { stall++; console.log(`  STUCK ${name} seg ${i} at ${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)} -> ${tx},${tz}`); break; } if (p.y < D.killY) { console.log(`  FELL ${name} seg ${i}`); stall++; break; } if (++n > 4000) break; t += dt;
    }
  }
  const e = pts[pts.length - 1]; const yOk = Math.abs(p.y - e[1]) < 0.35; const ok = !stall && yOk && footErr < 0.24 && airMax < 12; if (!ok) fails++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${t.toFixed(1)}s end y ${p.y.toFixed(2)} (want ${e[1]}) air ${airMax} footErr ${footErr.toFixed(2)} @${footAt} slow ${slow} minMove ${minR.toFixed(2)} @${minP} pop ${pop.toFixed(2)} [${[...surf]}]`); if (c !== col) ph.freeCapsule(c);
}
const both = (n: string, pts: number[][], sp = 4.6, r = R) => { walk(n + ' >', pts, sp, r); walk(n + ' <', pts.slice().reverse(), sp, r); };
const main: number[][] = [[0, 0, -4.5], [0, 0, 7], [0, 0, 13], [0, -2, 19], [0, -2, 25], [9, -2, 25], [11.2, -2, 25], [16.6, -5, 25], [18, -5, 25], [21.2, -5.16, 25], [21.4, -5.16, 31.4], [25, -5, 34.6], [25, -5, 41], [25, -5, 50], [19, -5, 52.6], [16.7, -5, 53.4], [16.7, 0, 63.4], [16.7, 0, 64.4], [14.4, 0, 64.4], [12.4, 0, 64.2], [3.6, 0, 59], [0, 0, 58]];
setGate(false); setFog(true); both('A>B>C>D>E>F', main); both('F lever', [[0, 0, 58], [0, -2, 38], [2.15, -2, 36.6]]);
both('F up', [[0, 0, 58], [0, 6, 85.8]]); setFog(false); both('F>G', [[0, 0, 58], [0, 6, 87], [0, 6, 109], [0, 6, 127]], 6.6);
setGate(true); walk('RUN vigil>fog (sprint 6.6)', [[0, 0, 0], [0, -2, 34], [0, 6, 86]], 6.6); walk('RUN vigil>fog (4.6)', [[0, 0, 0], [0, -2, 34], [0, 6, 86]], 4.6); walk('RUN back', [[0, 6, 86], [0, -2, 34], [0, 0, 0]], 6.6); both('fat 0.6 main', main, 4, 0.55); setGate(false);
for (const s of [-1, 1]) both('B side ' + s, [[s * 2.7, 0, 8.5], [s * 2.7, 0, 13], [s * 4.3, 0, 13.6], [s * 4.3, -2, 18.6], [s * 2.7, -2, 20], [s * 2.7, -2, 32]]);
both('C loop', [[17.5, -5, 20.5], [32.5, -5, 20.5], [32.5, -5, 35.5], [17.5, -5, 35.5], [17.5, -5, 20.5]]); both('D aisles', [[19.2, -5, 42], [19.2, -5, 51], [25, -5, 58], [30.8, -5, 60], [30.8, -5, 42], [25, -5, 42]]); both('D altar', [[25, -5, 57], [25, -4.66, 62.3]]); both('D altar side', [[21, -5, 62], [25, -4.66, 62.3], [29.5, -5, 62]]);
both('B stair skew', [[-4, 0, 13], [4, -2, 19]]); both('chapel around', [[-3.6, 0, -6.6], [0, 0, -6.6], [1.2, 0, -2.6], [3.3, 0, -2], [3.4, 0, 5], [-3.6, 0, 5]]); 
{ setFog(false); const ring: number[][] = []; for (let a = 0; a <= 64; a++) ring.push([Math.sin(a * Math.PI / 32) * 18.8, 6, 109 + Math.cos(a * Math.PI / 32) * 18.8]); both('arena rim', ring, 6.6); }
// escape test: push outwards from many points in 24 directions and make sure nobody leaves the world
{ let bad = 0; const seeds = [...main, [0, 0, 58], [0, -2, 40], [0, 2, 68], [0, 4, 77], [0, 6, 86], [0, 6, 109], [8, 0, 9], [-8, 0, 9], [8, -2, 30], [-8, -2, 20], [-9, -2, 32], [25, -4.66, 62.3], [32, -5, 64], [16.7, 0, 65]]; setFog(false);
  for (const gateOpen of [false, true]) { setGate(gateOpen); for (const s of seeds) for (let a = 0; a < 24; a++) { const p = new Vector3(s[0], s[1] + 0.05, s[2]); let yv = 0; const th = (a / 24) * Math.PI * 2; for (let i = 0; i < 420; i++) { yv = Math.max(-20, yv - 22 / 60); const w = Math.sin(i * 0.05) * 0.6; if (ph.move(col, p, half, new Vector3(Math.sin(th + w) * 0.11, yv / 60, Math.cos(th + w) * 0.11))) yv = -2; if (p.y < D.killY + 0.5) { bad++; if (verbose || bad < 12) console.log(`  ESCAPE from ${s} dir ${(th * 57.3).toFixed(0)} gate ${gateOpen} -> ${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}`); break; } } } }
  console.log(bad ? `FAIL escapes ${bad}` : 'ok   nobody fell out'); if (bad) fails++; }
{ setGate(false); const p = new Vector3(0, -2, 32); for (let i = 0; i < 300; i++) ph.move(col, p, half, new Vector3(Math.sin(i * .1) * .05, -0.05, 0.1)); console.log(p.z < 34.4 ? 'ok   closed gate holds' : 'FAIL gate leaks ' + p.z); if (p.z >= 34.4) fails++; }
console.log(fails ? `${fails} FAILURES` : 'ALL OK'); process.exit(fails ? 1 : 0);
