import { test, expect, type Page } from '@playwright/test';
// Drives the real interface on dev/ui.html: every menu entry by keyboard, mouse and gamepad, and the HUD against the running simulation.
declare const UI: any; declare const window: any;
const open = async (p: Page, q = '') => {
  await p.addInitScript(() => { const w = window as any; w.__pad = null; navigator.getGamepads = () => [w.__pad] as any; });
  await p.goto('/dev/ui.html' + q); await p.waitForFunction(() => document.title === 'ready', null, { timeout: 90_000 });
};
const set = (p: Page, s: string) => p.evaluate(s => UI.set(s), s);
const on = (p: Page) => p.evaluate(() => [...document.querySelectorAll('.kn-page.on')].map(e => e.className.match(/p-(\w+)/)![1]).join());
const sel = (p: Page) => p.evaluate(() => document.querySelector('.kn-page.on .sel')?.textContent?.trim() ?? '');
const calls = (p: Page) => p.evaluate(() => { const c = UI.calls.slice(); UI.calls.length = 0; return c as string[]; });
const S = (p: Page) => p.evaluate(() => ({ ...UI.settings.v }));
const frames = (p: Page, n = 6) => p.evaluate(n => new Promise<void>(r => { const f = () => (n-- <= 0 ? r() : requestAnimationFrame(f)); f(); }), n);
const pad = async (p: Page, b: number[], axes = [0, 0, 0, 0]) => { const put = (down: number[], ax: number[]) => p.evaluate(([down, ax]) => { window.__pad = { connected: true, mapping: 'standard', axes: ax, buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: down.includes(i), value: down.includes(i) ? 1 : 0 })) }; }, [down, ax] as const); await put(b, axes); await frames(p); await put([], [0, 0, 0, 0]); await frames(p); };

test('title: every entry opens and closes by keyboard', async ({ page }) => {
  await open(page); await set(page, 'title'); expect(await on(page)).toBe('title'); expect(await sel(page)).toBe('Begin'); expect(await page.evaluate(() => UI.ui.menuOpen)).toBe(true);
  for (const [n, id] of [[1, 'options'], [2, 'controls'], [3, 'credits']] as const) { for (let i = 0; i < n; i++) await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); expect(await on(page)).toBe(id); await page.keyboard.press('Escape'); expect(await on(page)).toBe('title'); for (let i = 0; i < n; i++) await page.keyboard.press('KeyW'); expect(await sel(page)).toBe('Begin'); }
  await page.keyboard.press('ArrowUp'); expect(await sel(page)).toBe('Credits'); await page.keyboard.press('ArrowDown'); await calls(page); await page.keyboard.press('Enter'); await frames(page);
  expect(await calls(page)).toContain('start'); expect(await page.evaluate(() => UI.ui.menuOpen)).toBe(false);
});
test('title: every entry opens and closes by mouse, and Begin starts once', async ({ page }) => {
  await open(page); await set(page, 'title');
  for (const [t, id] of [['Options', 'options'], ['Controls', 'controls'], ['Credits', 'credits']]) { await page.locator('.p-title .kn-item', { hasText: t }).click(); expect(await on(page)).toBe(id); await page.locator('.kn-page.on [data-back]').click(); expect(await on(page)).toBe('title'); }
  await calls(page); await page.locator('.p-title .kn-item', { hasText: 'Begin' }).click(); await frames(page); expect((await calls(page)).filter(c => c === 'start').length).toBe(1);
});
test('options: every row changes its setting, live, by keys and by mouse', async ({ page }) => {
  await open(page); await set(page, 'options'); const before: any = await S(page); const rows = ['quality', 'shake', 'master', 'music', 'sfx', 'voice', 'subtitles', 'sensitivity', 'invertY'];
  for (const k of rows) { await page.keyboard.press('ArrowLeft'); const a: any = await S(page); expect(a[k], k + ' left').not.toBe(before[k]); await page.keyboard.press('KeyD'); expect(((await S(page)) as any)[k], k + ' right').toBe(before[k]); await page.keyboard.press('KeyA'); await page.keyboard.press('ArrowDown'); }
  const now: any = await S(page); expect(rows.every(k => now[k] !== before[k])).toBe(true); const live = await page.evaluate(() => ({ s: UI.game.input.sensitivity, i: UI.game.input.invertY, k: UI.game.cam.shakeScale, saved: JSON.parse(localStorage.getItem('knell.settings')!) })); expect(live.s).toBe(now.sensitivity); expect(live.i).toBe(now.invertY); expect(live.k).toBe(now.shake); expect(live.saved.master).toBe(now.master);
  expect(await sel(page)).toBe('Restore defaults'); await page.keyboard.press('Enter'); expect(await S(page)).toEqual(before);
  const tr = (await page.locator('.kn-opt', { hasText: 'Music' }).locator('.tr').boundingBox())!; await page.mouse.move(tr.x + tr.width * 0.8, tr.y + tr.height / 2); await page.mouse.down(); expect(await page.evaluate(() => document.querySelector('.p-options .sel')?.textContent)).toContain('Music'); await page.mouse.move(tr.x + tr.width * 0.25, tr.y + tr.height / 2, { steps: 4 }); expect(((await S(page)) as any).music).toBeCloseTo(0.25, 2); await page.mouse.up();
  await page.locator('.kn-opt', { hasText: 'Quality' }).locator('.ar.l').click(); expect(((await S(page)) as any).quality).toBe('medium'); await page.locator('.kn-opt', { hasText: 'Subtitles' }).click(); expect(((await S(page)) as any).subtitles).toBe(false); await page.locator('.kn-opt.reset').click(); expect(await S(page)).toEqual(before);
});
test('the controls page tells the truth about the Input class', async ({ page }) => {
  await open(page); const bad = await page.evaluate(() => {
    const I = UI.game.input, bad: string[] = []; I.script = null; let n = 0; const press = (p: number[]) => { window.__pad = { connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: p.includes(i) })) }; I.update(1 / 60, false); };
    for (const c of UI.controls) { if (!c.action) continue; const ok = (what: string) => { n++; if (!I.is(c.action) && !I.peek(c.action)) bad.push(`${c.label}: ${what}`); I.clear(); };
      for (const k of c.codes ?? []) { dispatchEvent(new KeyboardEvent('keydown', { code: k })); I.update(1 / 60, false); ok(k); dispatchEvent(new KeyboardEvent('keyup', { code: k })); }
      for (const m of c.mouse ?? []) { I.locked = true; I.el.dispatchEvent(new MouseEvent('mousedown', { button: m })); I.update(1 / 60, false); ok('mouse ' + m); dispatchEvent(new MouseEvent('mouseup', { button: m })); I.locked = false; }
      for (const b of c.buttons ?? []) { press([b]); if (c.action === 'roll') press([]); ok('pad ' + b); press([]); I.clear(); } }
    return { bad, n };
  }); expect(bad.bad).toEqual([]); expect(bad.n).toBeGreaterThan(20);
});
test('credits name the voices and scroll', async ({ page }) => {
  await open(page); await set(page, 'credits'); const t = await page.locator('.p-credits').innerText(); for (const s of ['VOICEVOX:青山龍星', 'VOICEVOX:麒ヶ島宗麟', 'Quaternius', 'VSCO 2', 'three.js', 'Rapier']) expect(t).toContain(s);
  const y = () => page.evaluate(() => document.querySelector('.p-credits .scroll')!.scrollTop); await page.keyboard.press('KeyS'); await page.keyboard.press('ArrowDown'); const a = await y(); expect(a).toBeGreaterThan(20); await page.mouse.wheel(0, 200); await frames(page); expect(await y()).toBeGreaterThan(a); /* nothing to select here, so confirm goes back as well: no press is dead */ await page.keyboard.press('Enter'); expect(await on(page)).toBe('title');
});
test('pause: resume three ways, options and controls return, leaving asks first', async ({ page }) => {
  await open(page); const resumed = async () => { await frames(page); const c = await calls(page); expect(c).toContain('resume'); expect(await page.evaluate(() => UI.ui.menuOpen)).toBe(false); };
  await set(page, 'pause'); expect(await sel(page)).toBe('Resume'); await page.keyboard.press('Enter'); await resumed(); await set(page, 'pause'); await page.waitForTimeout(200); await page.keyboard.press('Escape'); await resumed(); await set(page, 'pause'); await page.locator('.p-pause .kn-item', { hasText: 'Resume' }).click(); await resumed();
  await set(page, 'pause'); for (const [n, id] of [[1, 'options'], [2, 'controls']] as const) { for (let i = 0; i < n; i++) await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); expect(await on(page)).toBe(id); await page.keyboard.press('Escape'); expect(await on(page)).toBe('pause'); for (let i = 0; i < n; i++) await page.keyboard.press('ArrowUp'); }
  await page.keyboard.press('ArrowUp'); await page.keyboard.press('Enter'); expect(await on(page)).toBe('leave'); expect(await sel(page)).toBe('Stay'); await page.keyboard.press('Enter'); expect(await on(page)).toBe('pause'); await page.keyboard.press('Enter'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); await frames(page); expect(await calls(page)).toContain('quit'); expect(await on(page)).toBe('title');
});
test('the Vigil: raises a stat, refuses without obols, leaves', async ({ page }) => {
  await open(page); await set(page, 'rest'); const v = () => page.evaluate(() => [...document.querySelectorAll('.kn-stat .c')].map(e => +e.textContent!)); expect(await v()).toEqual([10, 10, 10]); await page.keyboard.press('Enter'); expect(await v()).toEqual([11, 10, 10]); expect(await page.locator('.p-rest .have').innerText()).toBe('984'); expect(await page.locator('.p-rest .cost b').innerText()).toBe('354');
  await page.locator('.kn-stat', { hasText: 'Strength' }).click(); expect(await v()).toEqual([11, 10, 11]); await page.evaluate(() => { UI.game.player.obols = 5; }); await calls(page); await page.keyboard.press('ArrowUp'); await page.keyboard.press('Enter'); expect(await v()).toEqual([11, 10, 11]); expect(await calls(page)).toEqual(['sound:move', 'sound:back']); await page.locator('.p-rest .kn-item', { hasText: 'Leave' }).click(); await frames(page); expect(await calls(page)).toContain('leaveRest'); expect(await page.evaluate(() => UI.ui.menuOpen)).toBe(false);
});
test('gamepad reaches everything, and the button that closes a menu does nothing in the game', async ({ page }) => {
  await open(page); await set(page, 'title'); await pad(page, [13]); expect(await sel(page)).toBe('Options'); await pad(page, [], [0, 1, 0, 0]); expect(await sel(page)).toBe('Controls'); await pad(page, [], [0, -1, 0, 0]); await pad(page, [0]); expect(await on(page)).toBe('options'); expect(await page.evaluate(() => document.querySelector<HTMLElement>('.kn')!.dataset.dev)).toBe('pad'); await pad(page, [14]); expect(((await S(page)) as any).quality).toBe('medium'); await pad(page, [15]); await pad(page, [1]); expect(await on(page)).toBe('title');
  await pad(page, [12]); await calls(page); await pad(page, [0]); await frames(page); expect(await calls(page)).toContain('start');
  for (const b of [1, 0, 9]) { await set(page, 'pause'); await page.evaluate(() => { UI.game.input.script = null; UI.game.paused = true; const w = window as any; w.__run = true; const f = () => { if (!w.__run) return; UI.game.input.update(1 / 60, false); requestAnimationFrame(f); }; f(); }); await page.waitForTimeout(200); await pad(page, [b]); await frames(page, 8); expect(await calls(page), 'button ' + b).toContain('resume'); const left = await page.evaluate(() => ['roll', 'interact', 'pause', 'light'].filter(a => UI.game.input.peek(a))); expect(left, 'button ' + b).toEqual([]); await page.evaluate(() => { (window as any).__run = false; UI.game.input.script = {}; }); }
});
test('HUD follows the simulation', async ({ page }) => {
  await open(page); const r = await page.evaluate(() => {
    const g = UI.game, p = g.player, q = (s: string) => document.querySelector<HTMLElement>(s)!; const sc = (s: string) => +(q(s).style.transform.match(/scaleX\(([\d.]+)/)?.[1] ?? -1); UI.ui.hud(true); UI.step(2); const o: any = {};
    p.hp = 60; UI.step(3); o.fill = sc('.hp .fill'); o.lost = sc('.hp .lost'); UI.step(160); o.lost2 = sc('.hp .lost'); const w = q('.kn-bar.hp').style.width; p.maxHp = 160; UI.step(1); o.grew = parseFloat(q('.kn-bar.hp').style.width) > parseFloat(w); p.flasks = 2; UI.step(1); o.flask = q('.kn-flask b').textContent; o.liquid = !!document.querySelector<SVGElement>('.liquid')!.style.transform;
    p.obols = 500; UI.step(8); o.mid = +q('.kn-purse b').textContent!; UI.step(240); o.end = +q('.kn-purse b').textContent!;
    const f = UI.spawn('mourner', 0, 0); f.frozen = true; UI.step(4); p.lock = f; UI.hurt(f, 30); UI.step(12); const bar = [...document.querySelectorAll<HTMLElement>('.kn-foe')].find(e => e.style.opacity === '1')!; o.num = bar.querySelector('em')!.textContent; o.ret = +q('.kn-ret').style.opacity; UI.hurt(f, 10); UI.step(1); o.num2 = bar.querySelector('em')!.textContent; g.cam.override = (c: any) => { c.position.set(0, 2, 3); c.lookAt(0, 2, 30); }; UI.step(20); o.behind = +q('.kn-ret').style.opacity; o.barBehind = +bar.style.opacity; g.cam.override = null; p.lock = null;
    let hp = 1000; UI.ui.bossBar({ name: 'X', hp: () => hp, max: 1000 }); UI.step(130); o.boss = sc('.bs .fill'); hp = 400; UI.step(4); o.boss2 = sc('.bs .fill'); o.bossLost = sc('.bs .lost'); return o; });
  expect(r.fill).toBeCloseTo(0.6, 2); expect(r.lost).toBeCloseTo(1, 1); expect(r.lost2).toBeLessThan(0.7); expect(r.grew).toBe(true); expect(r.flask).toBe('2'); expect(r.liquid).toBe(true); expect(r.mid).toBeGreaterThan(0); expect(r.mid).toBeLessThan(500); expect(r.end).toBe(500); expect(r.num).toBe('30'); expect(r.num2).toBe('40'); expect(r.ret).toBeGreaterThan(0.8); expect(r.behind).toBe(0); expect(r.barBehind).toBe(0); expect(r.boss).toBeCloseTo(1, 2); expect(r.boss2).toBeCloseTo(0.4, 2); expect(r.bossLost).toBeGreaterThan(0.9);
});
test('prompt glyph follows the device; subtitles obey the setting; lessons end when done', async ({ page }) => {
  await open(page); await set(page, 'prompt'); await expect(page.locator('.kn-prompt.on')).toHaveText(/E\s*Kneel at the Vigil/); await page.evaluate(() => { UI.game.input.device = 'pad'; }); await expect(page.locator('.kn-prompt.on')).toHaveText(/A\s*Kneel at the Vigil/); await page.evaluate(() => { UI.game.input.device = 'kb'; });
  await set(page, 'subs'); await expect(page.locator('.kn-subs')).toHaveClass(/on/); await page.evaluate(() => UI.settings.set('subtitles', false)); await expect(page.locator('.kn-subs')).not.toHaveClass(/on/); await set(page, 'subs'); await expect(page.locator('.kn-subs')).not.toHaveClass(/on/); await page.evaluate(() => UI.settings.set('subtitles', true));
  await page.evaluate(() => UI.game.interactables.splice(0)); await page.evaluate(() => UI.step(140)); await expect(page.locator('.kn-hint.on')).toContainText('Move'); await page.evaluate(() => { UI.game.input.script = { move: [0, 1], look: [0.05, 0] }; UI.step(80); UI.game.input.script = {}; UI.step(70); }); expect(await page.evaluate(() => document.querySelector('.kn-hint')!.classList.contains('on'))).toBe(false);
  await page.evaluate(() => UI.step(100)); await expect(page.locator('.kn-hint.on')).toContainText('Light attack'); await page.evaluate(() => { UI.game.input.script = { press: ['light'] }; UI.step(1); }); await expect(page.locator('.kn-hint [data-a=light]')).toHaveClass(/did/); await expect(page.locator('.kn-hint [data-a=heavy]')).not.toHaveClass(/did/);
});
for (const [w, h] of [[1280, 720], [3840, 2160], [1440, 1080]]) test(`nothing leaves the screen or overlaps the edge at ${w}x${h}`, async ({ page }) => {
  await page.setViewportSize({ width: w, height: h }); await open(page); const out = await page.evaluate(async () => {
    const bad: string[] = []; for (const s of ['title', 'options', 'controls', 'credits', 'pause', 'leave', 'rest', 'fight', 'boss2', 'death', 'victory', 'area', 'toast', 'promptsubs', 'skip']) { UI.game.paused = false; UI.ui.title(false); UI.ui.pause(false); UI.ui.rest(false); UI.set(s); await new Promise(r => setTimeout(r, 60));
      for (const e of document.querySelectorAll<HTMLElement>('.kn-page.on :is(h2,.kn-item,.kn-opt,.kn-stat,td,.foot,.note), .kn-page.on .kn-logo, .kn-bars, .kn-kit, .kn-purse, .kn-boss.on .kn-bar, .kn-subs.on p, .kn-banner.on .w, .kn-area.on b, .kn-low .on, .kn-skip.on')) { const r = e.getBoundingClientRect(); if (!r.width || e.closest('.scroll')) continue; if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) bad.push(`${s}: ${e.className || e.tagName} ${[r.left, r.top, r.right, r.bottom].map(Math.round)}`); }
      const pg = document.querySelector('.kn-page.on'); const f = pg?.querySelector('.foot')?.getBoundingClientRect(), last = [...(pg?.querySelectorAll('.kn-opt,tr,.kn-item,.note') ?? [])].map(e => e.getBoundingClientRect().bottom); if (f && last.length && Math.max(...last) > f.top + 1) bad.push(`${s}: content runs into the footer`); } return bad; }); expect(out).toEqual([]);
});
test('a scene clears the stage at once, and what arrives meanwhile waits for the HUD', async ({ page }) => {
  await open(page, '?tick'); const r = await page.evaluate(() => {
    const ui = UI.ui, up = () => ['area', 'toast', 'banner', 'hint', 'prompt'].filter(k => +getComputedStyle(document.querySelector('.kn-' + k)!).opacity > 0); ui.hud(true); ui.hint('{lock} Lock on'); ui.area('The Processional'); ui.toast({ title: 'x', sub: 'y' }); ui.banner('vigil'); UI.step(60); const before = up();
    ui.hud(false); const after = up(); ui.area('The Ossuary'); ui.toast({ title: 'Later' }); UI.step(30); const during = up(); ui.hud(true); UI.step(60); const back = up(), name = document.querySelector('.kn-area b')!.textContent; ui.banner('recovered'); UI.step(40); ui.clearStage(); return { before, after, during, back, name, cleared: up() }; });
  expect(r.before).toEqual(['area', 'toast', 'banner', 'hint']); expect(r.after).toEqual([]); expect(r.during).toEqual([]); expect(r.back).toEqual(expect.arrayContaining(['area', 'toast'])); expect(r.name).toBe('The Ossuary'); expect(r.cleared).toEqual([]);
});
test('tick() puts every transition on game time', async ({ page }) => {
  await open(page, '?tick'); const a = () => page.evaluate(() => +getComputedStyle(document.querySelector('.kn-area')!).opacity); const b = () => page.evaluate(() => +getComputedStyle(document.querySelector('.kn-banner')!).opacity);
  await page.evaluate(() => { UI.step(1); UI.ui.hud(true); UI.ui.area('The Processional'); UI.step(34); }); const x = await a(); expect(x).toBeCloseTo(0.5, 1); await page.waitForTimeout(700); expect(await a()).toBe(x); await page.evaluate(() => UI.step(60)); expect(await a()).toBe(1);
  await page.evaluate(() => { UI.ui.banner('death'); UI.step(4.5 * 60); }); expect(await b()).toBe(1); await page.waitForTimeout(500); expect(await b()).toBe(1); await page.evaluate(() => UI.step(1.6 * 60)); expect(await b()).toBe(0);
  await page.evaluate(() => { UI.set('pause'); for (let i = 0; i < 12; i++) UI.ui.tick(1 / 60); }); await page.keyboard.press('Escape'); expect(await calls(page)).toContain('resume');
  const ms = await page.evaluate(() => { UI.ui.hud(true); const t = performance.now(); for (let i = 0; i < 600; i++) UI.ui.tick(1 / 60); return (performance.now() - t) / 600; }); console.log('tick ms', ms.toFixed(3)); expect(ms).toBeLessThan(1);
});
