import { test, expect, type Page } from '@playwright/test';
// Every attack in the game against a posed dummy: connects where the blade visibly goes, once per swing, and nowhere else.
declare const T: any;
const open = async (p: Page) => { await p.goto('/yard.html'); await p.waitForFunction(() => document.title === 'ready', null, { timeout: 90_000 }); };
for (const [weapon, ids, far] of [['sword', ['ss_l1', 'ss_l2', 'ss_l3', 'ss_h', 'ss_run', 'ss_roll'], 6], ['greatsword', ['gs_l1', 'gs_l2', 'gs_l3', 'gs_h', 'gs_run', 'gs_roll'], 7], ['pike', ['pk_l1', 'pk_l2', 'pk_l3', 'pk_h', 'pk_run', 'pk_roll'], 7]] as const) {
  test(`${weapon}: all six attacks hit in front once, never behind or out of reach`, async ({ page }) => {
    await open(page);
    const r = await page.evaluate(([weapon, ids, far]: any) => {
      const g = T.game, P = g.player, out: any = {}; P.use(weapon); const hits = (id: string, ang: number, dist: number) => { g.foes.slice().forEach((f: any) => f.dispose()); g.foes.length = 0; T.in({}); T.tp(0, 0, 8, Math.PI); P.setState('move'); P.anim.stop(); P.atk = null; T.step(20); const f = T.x.spawn('mourner', Math.sin(Math.PI + ang) * dist, 8 + Math.cos(Math.PI + ang) * dist, 0); f.def = { ...f.def, sight: 0, hear: 0 }; T.step(8); f.frozen = true; T.takeLog(); P.startAttack(T.def(id), null); T.step(110); return T.takeLog().filter((l: any) => l[0] === 'hit').length; };
      for (const id of ids) out[id] = { front: [0.9, 1.3, 1.6].map(d => hits(id, 0, d)), behind: hits(id, Math.PI, 1.2), far: hits(id, 0, far) }; return out;
    }, [weapon, ids, far] as any);
    for (const [id, v] of Object.entries<any>(r)) { expect(Math.max(...v.front), id).toBe(1); expect(v.front.filter((x: number) => x === 1).length, `${id} ${v.front}`).toBeGreaterThanOrEqual(2); expect(v.behind, id + ' behind').toBe(0); expect(v.far, id + ' far').toBe(0); }
  });
}
test('Ormund: every blade, foot and shock hits a standing target once, and every one can be rolled', async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    const g = T.game, P = g.player, f = T.x.spawn('ormund', 0, 0, 0), out: any = {};
    const run = (id: string, d: number, roll?: { t: number; m: [number, number] }) => { T.in({}); g.hazards.clear(); P.maxHp = P.hp = 1e6; P.stamina = 100; P.alive = true; P.atk = null; P.anim.stop(0.01); P.setState('move'); f.setState('fight'); f.atk = null; f.anim.stop(0.01); f.hp = f.maxHp; f.phase = 1; f.rage = false; f.rest = 99; f.teleport(f.pos.clone().set(0, 0, 0), 0); T.tp(0, 0, d, Math.PI); T.step(6); f.teleport(f.pos.clone().set(0, 0, 0), 0); T.tp(0, 0, d, Math.PI); T.takeLog(); f.perform(id); f.restAfter = [99, 99]; const a = f.atk.def, lead = a.active[0]?.t0 ?? a.fx[0].t, end = Math.round(((a.active[0]?.t1 ?? lead) + 0.25) * 60); const k = roll ? Math.round((lead + roll.t) * 60) : -1; for (let i = 0; i < end; i++) { if (i === k) T.in({ move: roll!.m, press: ['roll'] }); if (i === k + 1) T.in({}); T.step(1); } return { n: T.takeLog().filter((l: any) => l[0] === 'hit' && l[2] !== 'or_burn').length, lead }; };
    for (const id of ['or_slam', 'or_sweep', 'or_sweep2', 'or_delay', 'or_leap', 'or_toll', 'or_spin', 'or_spin2', 'or_kick', 'or_fire1', 'or_fire2', 'or_fire3']) { const d = id === 'or_kick' ? 1.9 : id === 'or_fire2' || id === 'or_spin2' ? 3.8 : 3; const stand = run(id, d); let best = 0; for (const m of [[0, 1], [-1, 0], [1, 0], [0, -1]] as [number, number][]) { let n = 0; for (let t = -0.35; t <= 0.05; t += 0.05) if (run(id, d, { t, m }).n === 0) n++; best = Math.max(best, n); } out[id] = { stand: stand.n, lead: stand.lead, window: best * 0.05 }; } return out;
  });
  console.log(JSON.stringify(r)); for (const [id, v] of Object.entries<any>(r)) { expect(v.stand, id).toBe(1); expect(v.lead, id + ' tell').toBeGreaterThanOrEqual(0.5); expect(v.window, id + ' roll window').toBeGreaterThanOrEqual(0.15); }
});
