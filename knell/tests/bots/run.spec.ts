import { test, expect } from '@playwright/test';
declare const T: any; declare let B: any;
const LOOK = process.env.KNELL_STUB ? '?stub=1' : '?lite=1';

test('title to victory: presses Begin, walks the level, opens the shortcut, levels at the Vigil, beats Ormund, returns to the title', async ({ page }) => {
  const errors: string[] = []; page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); }); page.on('pageerror', e => errors.push(e.message));
  await page.goto('/play.html' + LOOK); await page.waitForFunction(() => document.title === 'ready', null, { timeout: 120_000 });
  await page.evaluate(() => { T.seed(1); T.step(60); T.takeLog(); }); await page.keyboard.press('Enter'); await page.waitForFunction(() => { T.step(6); return T.flow.phase !== 'title'; }, null, { timeout: 20_000 });
  // hold to skip the opening, as a player on a second visit would
  await page.evaluate(() => { T.step(80); T.in({ hold: ['skip'] }); T.step(70); T.in({}); T.step(40); B = (window as any).B = new T.RunBot(T.flow, T.game); });
  let done = false; const t0 = Date.now(); while (!done && Date.now() - t0 < 420_000) done = await page.evaluate(() => { for (let i = 0; i < 600; i++) { T.in(B.tick()); T.step(1); if (T.flow.phase === 'bossIntro' && T.flow.dir.playing) { T.in({ hold: ['skip'] }); T.step(70); T.in({}); } if (T.flow.phase === 'title' && T.log.some((l: any) => l[0] === 'victory')) return true; } return false; });
  const r = await page.evaluate(() => { const l = T.takeLog(); return { seconds: Math.round(T.game.time), deaths: T.flow.deaths, log: B.events, kills: l.filter((x: any) => x[0] === 'death').map((x: any) => x[3]), areas: [...new Set(l.filter((x: any) => x[0] === 'area').map((x: any) => x[2]))], victory: l.filter((x: any) => x[0] === 'victory').length }; });
  console.log(JSON.stringify(r)); expect(done).toBe(true); expect(r.victory).toBe(1); expect(r.areas).toEqual(expect.arrayContaining(['vigil', 'processional', 'cloister', 'nave', 'gallery', 'stair', 'belfry'])); expect(new Set(r.kills).size).toBeGreaterThanOrEqual(4); expect(errors).toEqual([]);
});
test('Ormund falls to rolls and light attacks alone, seen through a 250 ms delay, in at least two of three seeds', async ({ page }) => {
  await page.goto('/yard.html'); await page.waitForFunction(() => document.title === 'ready', null, { timeout: 90_000 }); const out: any[] = [];
  for (const seed of [1, 3, 5]) {
    await page.evaluate(seed => { const P = T.game.player; T.seed(seed); T.game.foes.slice().forEach((f: any) => f.dispose()); T.game.foes.length = 0; T.game.hazards.clear(); T.in({}); P.revive(P.pos.clone().set(0, 0, -6), 0); T.game.cam.snap(0); const b = T.x.spawn('ormund', 0, 8, Math.PI); b.homeYaw = Math.PI; b.arenaCentre.set(0, 0, 0); b.arenaR = 12; T.step(5); b.begin(); T.takeLog(); const w = window as any; w.boss = b; w.B = new T.BossBot(T.game, b); w.t0 = T.game.time; }, seed);
    for (let n = 0; n < 18_000; n += 600) if (await page.evaluate(() => { const w = window as any; for (let i = 0; i < 600; i++) { const s = w.B.tick(); if ([...(s.press ?? []), ...(s.hold ?? [])].some((a: string) => !['light', 'roll', 'lock', 'sprint'].includes(a))) throw new Error('used something else'); T.in(s); T.step(1); if (!w.boss.alive || !T.game.player.alive) return true; } return false; })) break;
    out.push(await page.evaluate(seed => { const w = window as any; return { seed, won: !w.boss.alive, seconds: Math.round(T.game.time - w.t0), hp: Math.round(T.game.player.hp), delayFrames: w.B.delay, hitsTaken: T.takeLog().filter((l: any) => l[0] === 'hit' && l[3] === 'You').map((l: any) => l[2]) }; }, seed));
  }
  console.log(JSON.stringify(out)); expect(out.filter(o => o.won).length).toBeGreaterThanOrEqual(2);
});
