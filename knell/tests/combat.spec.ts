import { test, expect, type Page } from '@playwright/test';
// Runs in the grey-box yard: fixed 1/60 s steps, scripted input, no real-time waiting.
declare const T: any;
const open = async (p: Page) => { await p.goto('/yard.html'); await p.waitForFunction(() => document.title === 'ready', null, { timeout: 90_000 }); };
const mk = `(o={})=>({id:'t',spec:{clip:'sw1'},active:[],dmg:10,poise:20,stam:0,kind:'slash',cancel:1,exit:1,...o})`;

test('roll: 0.7 s, about 3 m, i-frames 0.35 s, one hit never lands inside them', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => { const P = T.game.player; T.tp(0, 0, 8, Math.PI); T.step(30); const z0 = P.pos.z; T.in({ move: [0, 1], press: ['roll'] }); T.step(1); T.in({}); let inv = 0, n = 0; while (P.state === 'roll' && n < 90) { if (P.invulnerable) inv++; T.step(1); n++; } return { dur: n / 60, inv: inv / 60, dist: Math.abs(P.pos.z - z0) }; });
  expect(r.dur).toBeGreaterThan(0.6); expect(r.dur).toBeLessThan(0.8); expect(r.inv).toBeGreaterThan(0.3); expect(r.inv).toBeLessThan(0.4); expect(r.dist).toBeGreaterThan(2.4); expect(r.dist).toBeLessThan(4);
});
test('a rolled-through swing misses, a stood-in swing hits exactly once', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => { const P = T.game.player; const run = (roll: boolean) => { T.game.foes.slice().forEach((f: any) => f.dispose()); T.game.foes.length = 0; T.in({}); T.tp(0, 0, 2, Math.PI); P.hp = 100; P.stamina = 100; P.setState('move'); T.step(10); const f = T.x.spawn('mourner', 0, 0.6, 0); f.wake(true); T.takeLog(); f.setState('fight'); f.startAttack(f.def.attacks[0].def, P); for (let i = 0; i < 100; i++) { if (roll && f.atk && f.atk.t >= 0.5 && f.atk.t < 0.52) T.in({ move: [0.2, -1], press: ['roll'] }); T.step(1); if (f.state !== 'attack') break; } return T.takeLog().filter((l: any) => l[0] === 'hit' && l[3] === 'You').length; }; return { stand: run(false), roll: run(true) }; });
  expect(r.stand).toBe(1); expect(r.roll).toBe(0);
});
test('attacks commit: roll pressed in the wind-up waits, 0.2 s buffer then expires', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => { const P = T.game.player; T.tp(0, 0, 8, Math.PI); T.step(30); T.in({ press: ['light'] }); T.step(6); T.in({ move: [0, 1], press: ['roll'] }); T.step(3); const early = P.state; T.in({ move: [0, 1] }); T.step(18); const mid = P.state; T.in({}); T.step(60); const never = P.state; T.step(30); T.in({ press: ['light'] }); T.step(24); T.in({ move: [0, 1], press: ['roll'] }); let k = 0; while (P.state !== 'roll' && k < 30) { T.step(1); k++; } return { early, mid, never, bufferedAfter: k }; });
  expect(r.early).toBe('attack'); expect(r.mid).toBe('attack'); expect(r.never).toBe('move'); expect(r.bufferedAfter).toBeGreaterThan(2); expect(r.bufferedAfter).toBeLessThan(14);
});
test('stamina gates attack, roll, sprint and guard', async ({ page }) => {
  await open(page);
  const r = await page.evaluate((mk) => { const P = T.game.player; T.tp(0, 0, 8, Math.PI); T.step(30); const D = new Function('return ' + mk)(); const o: any = {}; P.stamina = 100; T.in({ press: ['light'] }); T.step(1); o.atk = 100 - P.stamina; T.step(90); P.stamina = 100; T.in({ move: [0, 1], press: ['roll'] }); T.step(1); T.in({}); o.roll = 100 - P.stamina; T.step(90); P.stamina = 100; T.in({ move: [0, 1], hold: ['sprint'] }); T.step(60); o.sprint = 100 - P.stamina; T.in({}); T.step(60); P.stamina = 0; P['regenT'] = 5; T.in({ press: ['light'] }); T.step(3); o.empty = P.state; T.step(20); T.in({}); T.tp(0, 0, 8, Math.PI); P.stamina = 100; const f = T.x.spawn('mourner', 0, 6.4, 0); f.frozen = true; T.in({ hold: ['guard'] }); T.step(20); P.yaw = Math.PI; const h = P.hp; T.game.dealHit(f, P, D({ dmg: 20 }), P.hurt[1], P.hurt[1].a, P.forward.negate()); o.blockDmg = h - P.hp; o.blockSta = 100 - P.stamina; return o; }, mk);
  expect(r.atk).toBeGreaterThan(5); expect(r.roll).toBeGreaterThan(10); expect(r.sprint).toBeGreaterThan(8); expect(r.empty).toBe('move'); expect(r.blockDmg).toBeLessThan(10); expect(r.blockSta).toBeGreaterThan(5);
});
test('planted feet never slide: run, walk, sprint, strafe, attacks', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => { const g = T.game, P = g.player; const out: any = {}; const meas = (n: string, f: number, s: any) => { T.in({}); T.tp(0, 0, 10, Math.PI); P.setState('move'); P.atk = null; P.anim.stop(); P.stamina = 100; T.step(40); T.in(s); let prev: any = null, max = 0, c = 0; for (let i = 0; i < f; i++) { T.step(1); const cur = ['ball_l', 'ball_r'].map((b, k) => ({ p: P.bonePos(b), m: P.anim.feet.feet[k].mode })); if (prev) cur.forEach((x, k) => { if (x.m === 'plant' && prev[k].m === 'plant') { c++; max = Math.max(max, Math.hypot(x.p.x - prev[k].p.x, x.p.z - prev[k].p.z)); } }); prev = cur; } out[n] = { max, c }; }; meas('run', 120, { move: [0, 1] }); meas('walk', 120, { move: [0, 0.3] }); meas('sprint', 90, { move: [0, 1], hold: ['sprint'] }); meas('light', 60, { press: ['light'] }); meas('heavy', 80, { press: ['heavy'] }); return out; });
  for (const [k, v] of Object.entries<any>(r)) { expect(v.c, k).toBeGreaterThan(10); expect(v.max, k).toBeLessThan(0.012); }
});
