import './ui.css';
import type { Game } from '../game/game';
import type { AudioApi, MenuActions, UiApi, VoiceLine } from '../game/contracts';
import { DEFAULTS, settings, type Settings } from '../core/settings';
import { WEAPONS } from '../combat/weapons';
import { clamp } from '../core/math';
import { LOGO } from './logo';
import { DEFS, OBOL, weaponIcon, type Device } from './icons';
import { BANNERS, CONTROLS, CREDITS, OMENS, OPTIONS, STATS, glyph, type Opt } from './text';
import { Menus, h, type Item, type Page } from './menu';
import { Hud, Tutor, flag, withGlyphs } from './hud';

const esc = (s: string) => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);
const restart = (e: HTMLElement, c: string) => { e.classList.remove(c); void e.offsetWidth; e.classList.add(c); };

/** a faint noise tile laid over the long dark gradients: 8 bits per channel are not enough for them, and bands look cheap */
const grain = () => { const c = document.createElement('canvas'); c.width = c.height = 160; const x = c.getContext('2d')!, d = x.createImageData(160, 160); for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() < 0.5 ? 0 : 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = Math.random() * 9; } x.putImageData(d, 0, 0); return `url(${c.toDataURL()})`; };

export interface Ui extends UiApi {
  /** area name, banner, toast, hint and prompt vanish in the same frame; hud(false) does this too */ clearStage: () => void;
  /** Runs menus, timers and every CSS transition on the caller's clock. The first call stops the interface's own frame loop for good, so only tests use it. Call once per step, after game.update, also while the game is paused. */ tick: (dt: number) => void;
}
export function createUi(game: Game, host: HTMLElement, actions: MenuActions, audio?: AudioApi | null): Ui {
  const root = h('<div class="kn" lang="en"></div>'); root.innerHTML = DEFS; host.append(root); root.style.setProperty('--grain', grain()); const input = game.input;
  for (const [f, t] of [['500 20px "Cormorant Garamond"', 'K'], ['600 20px "Cormorant Garamond"', 'K'], ['500 20px "EB Garamond"', 'K'], ['italic 500 20px "EB Garamond"', 'K'], ['500 20px "Shippori Mincho"', '鐘']]) void document.fonts.load(f, t);
  const hud = new Hud(game, root); let device: Device = 'kb', titleUp = false, loading = false;

  // ---- things that come and go over the game, timed in real seconds and held still while the pause menu is up
  const stage = h(`<div class="kn-stage"><div class="kn-area"><b></b><i></i></div><div class="kn-low"><div class="kn-toast"><div class="ic"></div><div><b></b><span></span></div></div><div class="kn-prompt"><span class="g"></span><b></b></div><div class="kn-hint"></div><div class="kn-grab">Click to take hold of the view</div></div><div class="kn-subs"><p lang="ja"></p><p class="en"></p></div><div class="kn-banner"><div class="band"></div><div class="w"></div><div class="ja" lang="ja"></div></div><div class="kn-skip"><span></span><i><i></i></i></div></div>`); root.append(stage);
  function $(s: string, e: Element = stage) { return e.querySelector(s) as HTMLElement; }
  const subs = $('.kn-subs'), area = $('.kn-area'), toast = $('.kn-toast'), prompt = $('.kn-prompt'), hintEl = $('.kn-hint'), banner = $('.kn-banner'), skip = $('.kn-skip'), grab = $('.kn-grab'), low = $('.kn-low');
  const timers = new Map<HTMLElement, number>(); const show = (e: HTMLElement, sec: number) => { restart(e, 'on'); timers.set(e, sec); }; const hide = (e: HTMLElement) => { e.classList.remove('on'); timers.delete(e); };
  let held: { area?: string; toast?: { title: string; sub?: string } } = {}; let lesson: string | null = null, custom: string | null = null, areaName = '', promptText = '', skipK = -1;
  const putHint = () => { const t = custom ?? lesson; if (t !== null) hintEl.innerHTML = withGlyphs(t, device); flag(hintEl, 'on', t !== null); };
  const tutor = new Tutor(game, html => { lesson = html; putHint(); }, a => { hintEl.querySelector(`[data-a="${a}"]`)?.classList.add('did'); if (lesson) lesson = lesson.replace(`data-a="${a}" class=""`, `data-a="${a}" class="did"`); });

  const clearStage = () => { const all = [area, toast, banner, hintEl, prompt]; for (const e of all) e.style.transition = 'none'; hide(area); hide(toast); hide(banner); custom = null; tutor.drop(); setPrompt(''); void stage.offsetWidth; for (const e of all) e.style.transition = ''; };

  settings.on(s => { input.sensitivity = s.sensitivity; input.invertY = s.invertY; game.cam.shakeScale = s.shake; if (!s.subtitles) hide(subs); });

  // ---- menus
  const menuEl = h('<div class="kn-menu"><div class="veil title"></div><div class="veil deep"></div></div>'); root.append(menuEl);
  const menus = new Menus(root, game, () => audio, () => { const top = menus.top, base = menus.stack[0]?.id; flag(root, 'menu', menus.open); flag(menuEl, 'v-title', base === 'title'); flag(menuEl, 'v-deep', !!top && (top.id !== 'title')); flag(menuEl, 'v-rest', top?.id === 'rest'); if (menus.open) root.classList.remove('mouse'); });
  const foot = (p: Page) => { const f = $('.foot', p.el); if (f) f.innerHTML = p.foot.map(s => { const [a, t] = s.split(':'); return `<span class="fk${a === 'back' ? ' click' : ''}"${a === 'back' ? ' data-back' : ''}><span class="g">${glyph(a, device)}</span>${t}</span>`; }).join(''); };
  const page = (id: string, html: string, o: Partial<Page> = {}): Page => { const p: Page = { id, el: h(`<section class="kn-page p-${id}">${html}<div class="foot"></div></section>`), items: [], sel: 0, foot: ['confirm:Select', 'back:Back'], back: () => menus.pop(), ...o }; menuEl.append(p.el); $('.foot', p.el).addEventListener('click', e => { if ((e.target as HTMLElement).closest('[data-back]')) menus.nav('back'); }); return p; };
  const list = (p: Page, items: [string, () => void, Item['sound']?][]) => { const ul = $('.list', p.el); for (const [t, act, sound] of items) { const el = h(`<div class="kn-item" role="menuitem"><i></i><span>${t}</span></div>`); ul.append(el); p.items.push({ el, act, sound }); } return menus.wire(p); };

  const options = page('options', '<h2>Options</h2><div class="rows"></div><p class="note"></p>', { foot: ['adjust:Change', 'back:Back'] });
  const refresh: (() => void)[] = []; const note = $('.note', options.el);
  const row = (o: Opt) => {
    const el = h(`<div class="kn-opt" role="menuitem"><span class="lb">${o.label}</span>${o.kind === 'range' ? '<span class="ct range"><i class="tr"><i class="fl"></i><i class="kb"></i></i><b></b></span>' : '<span class="ct choice"><i class="ar l"></i><b></b><i class="ar r"></i></span>'}</div>`); const v = $('b', el);
    const cur = () => settings.v[o.k]; const set = (x: Settings[keyof Settings]) => { if (x === cur()) return false; settings.set(o.k, x as never); return true; };
    if (o.kind === 'range') {
      const n = (o.max - o.min) / o.step, snap = (x: number) => +clamp(o.min + Math.round((x - o.min) / o.step) * o.step, o.min, o.max).toFixed(3); const tr = $('.tr', el), fl = $('.fl', el), kb = $('.kb', el);
      refresh.push(() => { const x = cur() as number, k = (x - o.min) / (o.max - o.min); fl.style.transform = `scaleX(${k})`; kb.style.transform = `translateX(${k * 100}%)`; v.textContent = o.show ? o.show(x) : String(x); });
      const drag = (e: PointerEvent) => { const b = tr.getBoundingClientRect(); if (set(snap(o.min + clamp((e.clientX - b.left) / b.width, 0, 1) * (o.max - o.min)))) menus.sound('move'); };
      tr.addEventListener('pointerdown', e => { tr.setPointerCapture(e.pointerId); drag(e); tr.onpointermove = drag; }); tr.addEventListener('pointerup', () => { tr.onpointermove = null; }); void n;
      return { el, adjust: (d: 1 | -1) => set(snap((cur() as number) + d * o.step)), focus: () => { note.textContent = o.note; } } as Item;
    }
    const at = () => o.of.findIndex(x => x[0] === cur()); const ar = [$('.ar.l', el), $('.ar.r', el)], wrap = o.of.length === 2;
    refresh.push(() => { const i = at(); v.textContent = o.of[i]?.[1] ?? ''; flag(ar[0], 'end', !wrap && i <= 0); flag(ar[1], 'end', !wrap && i >= o.of.length - 1); });
    const step = (d: number, w: boolean) => { const n = o.of.length; let i = at() + d; i = w ? (i + n) % n : clamp(i, 0, n - 1); return set(o.of[i][0]); };
    ar.forEach((a, i) => a.addEventListener('click', e => { e.stopPropagation(); if (step(i ? 1 : -1, wrap)) menus.sound('move'); }));
    return { el, adjust: (d: 1 | -1) => step(d, wrap), act: () => { if (step(1, true)) menus.sound('move'); }, focus: () => { note.textContent = o.note; } } as Item;
  };
  const rows = $('.rows', options.el); for (const g of OPTIONS) { rows.append(h(`<h3>${g.head}</h3>`)); for (const o of g.rows) { const it = row(o); rows.append(it.el); options.items.push(it); } }
  { const el = h('<div class="kn-opt reset" role="menuitem"><span class="lb">Restore defaults</span></div>'); rows.append(el); options.items.push({ el, sound: 'select', act: () => { for (const k of Object.keys(DEFAULTS) as (keyof Settings)[]) if (settings.v[k] !== DEFAULTS[k]) settings.set(k, DEFAULTS[k] as never); }, focus: () => { note.textContent = 'Put every option back as it was.'; } }); }
  menus.wire(options); settings.on(() => refresh.forEach(f => f()));

  const controls = page('controls', `<h2>Controls</h2><table><thead><tr><th></th><th>Keyboard and mouse</th><th>Gamepad</th></tr></thead><tbody>${CONTROLS.map(c => `<tr><td>${c.label}${c.note ? `<small>${c.note}</small>` : ''}</td><td><span class="g">${c.kb}</span></td><td><span class="g">${c.pad}</span></td></tr>`).join('')}</tbody></table>`, { foot: ['back:Back'] });
  const credits = page('credits', `<h2>Credits</h2><div class="scroll">${CREDITS.map(s => `${s.head ? `<h3>${esc(s.head)}</h3>` : ''}${s.lines.map(l => (typeof l === 'string' ? `<p>${esc(l)}</p>` : `<p class="pair"><span>${esc(l[0])}</span><b>${esc(l[1])}</b></p>`)).join('')}`).join('')}<p class="end" lang="ja">弔鐘</p></div>`, { foot: ['scroll:Scroll', 'back:Back'] }); credits.scroll = $('.scroll', credits.el); credits.enter = () => { credits.scroll!.scrollTop = 0; };

  const begin = () => { void audio?.unlock(); menus.after(() => { menus.top!.el.classList.add('gone'); root.classList.remove('mouse'); input.capture(); actions.start(); }); };
  const title = page('title', `<div class="mark">${LOGO}<div class="ja" lang="ja">弔鐘</div></div><nav class="list" role="menu"></nav>`, { foot: ['confirm:Select'], back: undefined, enter: () => title.el.classList.remove('gone') });
  list(title, [['Begin', begin, 'open'], ['Options', () => menus.push(options)], ['Controls', () => menus.push(controls)], ['Credits', () => menus.push(credits)]]);
  const resume = () => menus.after(() => { menus.sound('back'); menus.base(null); input.capture(); actions.resume(); });
  const leave = page('leave', '<h2>Return to title</h2><p class="lede">Leave the abbey and its dead?</p><nav class="list" role="menu"></nav>');
  const pause = page('pause', '<h2>Paused</h2><nav class="list" role="menu"></nav>', { back: resume, foot: ['confirm:Select', 'back:Resume'] });
  list(pause, [['Resume', resume], ['Options', () => menus.push(options)], ['Controls', () => menus.push(controls)], ['Return to title', () => menus.push(leave)]]);
  list(leave, [['Stay', () => menus.pop()], ['Return to title', () => menus.after(() => { menus.base(null); actions.quit(); }), 'select']]);

  // ---- the Vigil
  const goLeave = () => menus.after(() => { menus.sound('back'); menus.base(null); input.capture(); actions.leaveRest(); });
  const rest = page('rest', `<h2>The Vigil</h2><div class="purse"><span>${OBOL}<b class="have"></b></span><span class="cost">Cost<b></b></span></div><nav class="stats" role="menu"></nav><nav class="list" role="menu"></nav>`, { back: goLeave, foot: ['confirm:Raise', 'back:Leave'], enter: () => fillRest() });
  const cells = STATS.map(s => { const el = h(`<div class="kn-stat" role="menuitem"><i></i><span class="lb">${s.label}<small>${s.note}</small></span><span class="nv"><b class="c"></b><em></em><b class="n"></b></span></div>`); $('.stats', rest.el).append(el);
    rest.items.push({ el, act: () => { const ok = game.player.obols >= actions.levelCost() && actions.levelUp(s.k); menus.sound(ok ? 'select' : 'back'); restart(ok ? el : $('.purse', rest.el), ok ? 'up' : 'short'); fillRest(); } }); return { s, c: $('.c', el), n: $('.n', el) }; });
  list(rest, [['Leave', goLeave]]);
  function fillRest() { const p = game.player; if (!p) return; const cost = actions.levelCost(), can = p.obols >= cost; $('.have', rest.el).textContent = p.obols.toLocaleString('en-US'); $('.cost b', rest.el).textContent = cost.toLocaleString('en-US'); flag(rest.el, 'poor', !can); for (const { s, c, n } of cells) { const v = p.stats[s.k] + 10; c.textContent = String(v); n.textContent = String(v + 1); } }

  // ---- loading
  const load = h(`<div class="kn-load"><p></p><i><i></i></i></div>`); root.append(load); const omen = $('p', load), line = $('i i', load);

  // first gesture anywhere wakes the audio; a click on the bare game takes the mouse back
  const wake = () => { void audio?.unlock(); removeEventListener('pointerdown', wake); removeEventListener('keydown', wake); }; addEventListener('pointerdown', wake); addEventListener('keydown', wake);
  addEventListener('mousedown', () => { if (!menus.open && !loading && !input.locked && !titleUp) input.capture(); });
  const setDevice = () => { device = input.device; root.dataset.dev = device; for (const p of [options, controls, credits, title, pause, leave, rest]) foot(p); if (promptText) $('.g', prompt).innerHTML = glyph('interact', device); putHint(); $('span', skip).innerHTML = withGlyphs('<em>Hold</em>{skip}<em>to skip</em>', device); }; setDevice();

  let grabT = 0; const setPrompt = (t: string) => { if (t === promptText) return; promptText = t; if (t) { $('b', prompt).textContent = t; $('.g', prompt).innerHTML = glyph('interact', device); } flag(prompt, 'on', !!t); };
  const advance = (dt: number) => {
    if (input.device !== device) setDevice(); menus.tick(dt); const still = menus.stack[0]?.id === 'pause';
    if (!still) for (const [e, t] of timers) { if (t - dt <= 0) hide(e); else timers.set(e, t - dt); }
    const loose = hud.shown && !menus.open && !input.locked && !input.script && device === 'kb' && !game.paused; grabT = loose ? grabT + dt : 0; flag(grab, 'on', grabT > 0.8);
    flag(low, 'raise', subs.classList.contains('on')); flag(root, 'still', banner.classList.contains('on') && (banner.classList.contains('death') || banner.classList.contains('victory')));
  };
  let driven = -1, prev = performance.now(); const frame = (now: number) => { if (driven >= 0) return; advance(Math.min(0.1, (now - prev) / 1000)); prev = now; requestAnimationFrame(frame); }; requestAnimationFrame(frame);
  // on a borrowed clock the browser's own animations are paused and moved by hand, so a screenshot shows exactly the simulated moment
  const clocks = new WeakMap<Animation, number>();
  const tick = (dt: number) => { if (driven < 0) { driven = 0; menus.now = () => driven * 1000; } driven += dt; advance(dt);
    for (const a of root.getAnimations({ subtree: true })) { if (a.playState === 'finished') continue; const had = clocks.get(a), t = had === undefined ? 0 : had + dt * 1000, end = Number(a.effect?.getComputedTiming().endTime ?? 0); clocks.set(a, t); if (t >= end) a.finish(); else { if (a.playState !== 'paused') a.pause(); a.currentTime = t; } } };

  const api: Ui = {
    clearStage, tick,
    get menuOpen() { return menus.open; },
    title: v => { if (v === titleUp) return; titleUp = v; flag(root, 'titled', v); if (v) { held = {}; clearStage(); hide(subs); tutor.reset(); menus.base(title); } else if (menus.stack[0]?.id === 'title') menus.base(null); },
    pause: v => { const is = menus.stack[0]?.id === 'pause'; if (v && !is) { menus.base(pause); menus.sound('open'); } else if (!v && is) menus.base(null); },
    rest: v => { const is = menus.stack[0]?.id === 'rest'; if (v && !is) { menus.base(rest); menus.sound('open'); } else if (!v && is) menus.base(null); },
    // a scene hides the HUD: whatever is up goes at once, and an area name or toast that arrives meanwhile waits for the HUD to return
    hud: v => { if (v !== hud.shown) hud.show(v); if (!v) return clearStage(); const w = held; held = {}; if (w.area) api.area(w.area); if (w.toast) api.toast(w.toast); },
    banner: (k, hold) => { const b = BANNERS[k]; const c = [...b.en], m = (c.length - 1) / 2; const total = hold ?? b.total; banner.className = `kn-banner ${k}`; banner.style.setProperty('--t', `${total}s`); $('.w', banner).setAttribute('aria-label', b.en); $('.w', banner).innerHTML = c.map((x, i) => (x === ' ' ? '<s></s>' : `<i style="--o:${i - m}">${x}</i>`)).join(''); $('.ja', banner).textContent = b.ja; show(banner, total); setPrompt(''); },
    area: name => { if (!hud.shown) { held.area = name; return; } if (name === areaName && area.classList.contains('on')) return; areaName = name; $('b', area).textContent = name; show(area, 4.2); },
    toast: t => { if (!hud.shown) { held.toast = t; return; } $('b', toast).textContent = t.title; $('span', toast).textContent = t.sub ?? ''; const w = Object.values(WEAPONS).find(w => w.name === t.title); $('.ic', toast).innerHTML = w ? weaponIcon(w.id) : ''; flag(toast, 'plain', !w); show(toast, t.sub ? 5 : 3.6); },
    subtitle: (l: VoiceLine | null) => { if (!l || !settings.v.subtitles) return hide(subs); $('p', subs).textContent = l.ja; $('.en', subs).textContent = l.en; flag(subs, 'ormund', l.who === 'ormund'); show(subs, l.dur + 0.5); },
    bossBar: b => { hud.setBoss(b); flag(root, 'boss', !!b); },
    loading: (k, done) => { if (!loading && !done) { loading = true; omen.textContent = OMENS[Math.floor(Math.random() * OMENS.length)]; load.classList.add('on'); } line.style.transform = `scaleX(${clamp(done ? 1 : k, 0, 1)})`; if (done && loading) { loading = false; load.classList.remove('on'); } },
    skipHint: (v, k = 0) => { flag(skip, 'on', v); if (Math.abs(k - skipK) > 0.004) { skipK = k; $('i i', skip).style.transform = `scaleX(${clamp(k, 0, 1)})`; } },
    hint: t => { custom = t; putHint(); },
    update: (_dt, raw) => { hud.update(raw); const p = game.player; const quiet = !hud.shown || menus.open || !p?.alive || banner.classList.contains('on'); const n = quiet ? null : game.nearest; setPrompt(n && !toast.classList.contains('on') ? n.prompt : ''); if (hud.shown) tutor.update(raw, quiet || hud.hasBoss || custom !== null || !!n || subs.classList.contains('on') || toast.classList.contains('on')); },
  };
  return api;
}
