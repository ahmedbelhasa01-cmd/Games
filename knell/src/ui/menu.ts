import type { Game } from '../game/game';
import type { AudioApi } from '../game/contracts';

export const h = (html: string) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild as HTMLElement; };
/** `act` answers confirm/click, `adjust` answers left/right (returns whether anything changed) */
export interface Item { el: HTMLElement; act?: () => void; adjust?: (dir: 1 | -1) => boolean; focus?: () => void; sound?: 'select' | 'back' | 'open' }
export interface Page { id: string; el: HTMLElement; items: Item[]; sel: number; back?: () => void; /** taller than the screen: up/down moves this */ scroll?: HTMLElement; foot: string[]; enter?: () => void }
type Nav = 'up' | 'down' | 'left' | 'right' | 'ok' | 'back';
const KEY: Record<string, Nav> = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Enter: 'ok', NumpadEnter: 'ok', Space: 'ok', KeyE: 'ok', Escape: 'back', Backspace: 'back' };

/** Page stack plus one navigation model shared by keyboard, mouse and gamepad. */
export class Menus {
  stack: Page[] = []; private pending: (() => void) | null = null; private calm = 0; private prev: boolean[] = []; private dir: Nav | null = null; private rep = 0; private openedAt = 0; private busy = false; private mx = -1; private my = -1;
  constructor(private root: HTMLElement, private game: Game, private audio: () => AudioApi | null | undefined, private changed: () => void) {
    addEventListener('keydown', e => {
      if (!this.open) return; const n = KEY[e.code]; if (e.code === 'Backspace' || e.code === 'Space') e.preventDefault(); this.root.classList.remove('mouse');
      if (n && !e.ctrlKey && !e.metaKey && !e.altKey && (!e.repeat || n === 'up' || n === 'down' || n === 'left' || n === 'right')) this.nav(n); this.game.input.clear();
    });
    addEventListener('mousemove', e => { if (Math.abs(e.clientX - this.mx) + Math.abs(e.clientY - this.my) > 2) { this.mx = e.clientX; this.my = e.clientY; if (this.open) { this.root.classList.add('mouse'); this.hover(e.target as HTMLElement); } } });
    root.addEventListener('contextmenu', e => { e.preventDefault(); if (this.open) this.nav('back'); });
    root.addEventListener('wheel', e => { const s = this.top?.scroll; if (s) this.scroll(e.deltaY); }, { passive: true });
  }
  /** milliseconds; the interface swaps this for game time when a test drives it */ now = () => performance.now();
  get top(): Page | undefined { return this.stack[this.stack.length - 1]; }
  get open() { return this.stack.length > 0; }
  sound(k: 'move' | 'select' | 'back' | 'open') { this.audio()?.ui(k); }
  /** replace everything with one base page, or close */
  base(p: Page | null) {
    for (const q of this.stack) q.el.classList.remove('on'); const was = this.open; this.stack = p ? [p] : []; this.pending = null; this.busy = false;
    if (p) { p.sel = 0; this.openedAt = this.now(); p.enter?.(); p.el.classList.add('on'); this.select(p, p.sel, true); this.prev = this.pad()?.buttons.map(b => b.pressed) ?? []; if (!was) { this.game.input.release(); } this.game.input.clear(); }
    this.changed();
  }
  push(p: Page) { this.top?.el.classList.remove('on'); this.stack.push(p); p.sel = 0; p.enter?.(); p.el.classList.add('on'); this.select(p, 0, true); this.sound('select'); this.changed(); }
  pop() { if (this.stack.length < 2) return; this.stack.pop()!.el.classList.remove('on'); const t = this.top!; t.el.classList.add('on'); this.select(t, t.sel, true); this.sound('back'); this.changed(); }
  /** run once every pad button is up again, so the press that closed the menu cannot also roll or swing in the game */
  after(f: () => void) { this.busy = true; const p = this.pad(); if (p?.buttons.some(b => b.pressed)) { this.pending = f; this.calm = 0; } else { this.busy = false; this.game.input.clear(); f(); } }
  wire(p: Page) {
    p.items.forEach((it, i) => { it.el.dataset.i = String(i); it.el.tabIndex = -1; it.el.addEventListener('click', () => { if (this.top !== p || this.busy) return; this.game.input.device = 'kb'; if (p.sel !== i) this.select(p, i); if (it.act) this.activate(it); }); }); return p;
  }
  activate(it: Item) { it.el.classList.remove('hit'); void it.el.offsetWidth; it.el.classList.add('hit'); if (it.sound) this.sound(it.sound); it.act!(); }
  select(p: Page, i: number, quiet = false) { const n = p.items.length; if (!n) return; i = (i + n) % n; const had = p.sel; p.sel = i; p.items.forEach((it, k) => { it.el.classList.toggle('sel', k === i); it.el.setAttribute('aria-current', String(k === i)); }); if (!quiet && had !== i) this.sound('move'); p.items[i].el.focus({ preventScroll: true }); p.items[i].focus?.(); }
  private hover(t: HTMLElement) { const p = this.top; const e = t.closest?.<HTMLElement>('[data-i]'); if (!p || !e || !p.el.contains(e) || this.busy) return; const i = Number(e.dataset.i); if (i !== p.sel) this.select(p, i); }
  private scroll(dy: number) { const s = this.top!.scroll!; s.scrollTop += dy; }
  nav(n: Nav) {
    const p = this.top; if (!p || this.busy) return; const it = p.items[p.sel];
    if (n === 'back') { if (this.stack.length < 2 && this.now() - this.openedAt < 160) return; p.back?.(); return; }
    if (p.scroll && (n === 'up' || n === 'down')) { this.scroll((n === 'up' ? -1 : 1) * innerHeight * 0.07); return; }
    if (n === 'up' || n === 'down') return this.select(p, p.sel + (n === 'up' ? -1 : 1));
    if (n === 'left' || n === 'right') { if (it?.adjust?.(n === 'left' ? -1 : 1)) this.sound('move'); return; }
    if (!p.items.length) p.back?.(); else if (it?.act) this.activate(it); else if (it?.adjust?.(1)) this.sound('move');
  }
  private pad() { return navigator.getGamepads?.()?.find(g => g && g.connected && g.mapping === 'standard') ?? null; }
  /** real-time poll; the game may be paused or not running at all */
  tick(dt: number) {
    const p = this.pad();
    if (this.pending) { const busy = p?.buttons.some(b => b.pressed); this.calm = busy ? 0 : this.calm + 1; if (this.calm >= 3) { const f = this.pending; this.pending = null; this.busy = false; this.game.input.clear(); f(); } this.prev = p?.buttons.map(b => b.pressed) ?? []; return; }
    if (!p) return; const b = p.buttons.map(x => x.pressed); const was = this.prev; this.prev = b; if (!this.open) return;
    if (b.some((v, i) => v && !was[i])) { this.game.input.device = 'pad'; this.root.classList.remove('mouse'); }
    let d: Nav | null = b[12] ? 'up' : b[13] ? 'down' : b[14] ? 'left' : b[15] ? 'right' : null; const [x, y] = p.axes; if (!d && Math.max(Math.abs(x), Math.abs(y)) > 0.55) { d = Math.abs(x) > Math.abs(y) ? (x < 0 ? 'left' : 'right') : y < 0 ? 'up' : 'down'; this.game.input.device = 'pad'; this.root.classList.remove('mouse'); }
    if (d !== this.dir) { this.dir = d; this.rep = 0.38; if (d) this.nav(d); } else if (d && (this.rep -= dt) <= 0) { this.rep = 0.085; this.nav(d); }
    if (b[0] && !was[0]) this.nav('ok'); if (b[1] && !was[1]) this.nav('back'); if (b[9] && !was[9] && this.stack[0]?.id === 'pause') { while (this.stack.length > 1) this.pop(); this.stack[0].back?.(); }
    this.game.input.clear();
  }
}
