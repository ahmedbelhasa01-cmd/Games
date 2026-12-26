import { Vector3 } from 'three';
import type { Game } from '../game/game';
import type { Actor } from '../actors/actor';
import { clamp, clamp01, damp } from '../core/math';
import { WEAPONS } from '../combat/weapons';
import { OBOL, VIAL, weaponIcon } from './icons';
import { glyph, type Lesson, LESSONS } from './text';
import { h } from './menu';

/** Remembers what was last written, so an unchanged frame touches no DOM. */
export class Cell { private last = ''; constructor(public el: HTMLElement | SVGElement, private prop: 'transform' | 'opacity' | 'text') {} set(v: string) { if (v === this.last) return; this.last = v; if (this.prop === 'text') this.el.textContent = v; else this.el.style[this.prop] = v; } }
export const flag = (el: Element, c: string, on: boolean) => { if (el.classList.contains(c) !== on) el.classList.toggle(c, on); };
const q = (e: Element, s: string) => e.querySelector(s) as HTMLElement;
const BAR = '<i class="lost"></i><i class="fill"></i><i class="tip"></i>';

/** A gauge: value falls at once, the lost part waits, then drains. */
class Gauge {
  k = 1; lost = 1; private hold = 0; private f: Cell; private l: Cell; private t: Cell; private tip: Cell; constructor(public el: HTMLElement, private wait = 0.7) { this.f = new Cell(q(el, '.fill'), 'transform'); this.l = new Cell(q(el, '.lost'), 'transform'); this.t = new Cell(q(el, '.tip'), 'transform'); this.tip = new Cell(q(el, '.tip'), 'opacity'); }
  snap(k: number) { this.k = this.lost = clamp01(k); this.write(); }
  step(target: number, dt: number) {
    target = clamp01(target); if (target < this.k - 1e-4) { if (this.lost <= this.k + 1e-3) this.lost = this.k; this.hold = this.wait; this.k = target; } else this.k = target - this.k < 0.002 ? target : damp(this.k, target, 14, dt);
    if (this.hold > 0) this.hold -= dt; else if (this.lost > this.k) this.lost = Math.max(this.k, this.lost - dt * (0.16 + (this.lost - this.k) * 2.2)); if (this.lost < this.k) this.lost = this.k; this.write();
  }
  get draining() { return this.lost > this.k + 0.002; }
  private write() { this.f.set(`scaleX(${this.k.toFixed(4)})`); this.l.set(`scaleX(${this.lost.toFixed(4)})`); this.t.set(`translateX(${((this.k - 1) * 100).toFixed(2)}%)`); this.tip.set(this.k > 0.004 && this.k < 0.996 ? '1' : '0'); }
}
interface FoeBar { el: HTMLElement; g: Gauge; tr: Cell; op: Cell; num: Cell; who: Actor | null; age: number; sum: number; dead: number }

export class Hud {
  el: HTMLElement; shown = false; private hp: Gauge; private st: Gauge; private hpBox: HTMLElement; private stBox: HTMLElement; private bars: HTMLElement; private kit: HTMLElement; private purse: HTMLElement; private icon: HTMLElement; private wname: Cell; private flasks: Cell; private liquid: Cell; private lvl = -1;
  private obols: Cell; private gain: HTMLElement; private coins = 0; private hold = 0; private gained = 0; private ret: HTMLElement; private rTr: Cell; private rOp: Cell; private rA = 0; private rS = 1.7; private rFor: Actor | null = null; private foes: FoeBar[] = []; private weapon = ''; private nameT = 0; private last = { hp: -1, st: -1, fl: -1, own: 0 }; private wake = { bars: 0, kit: 0, purse: 0 }; private low = false; private mh = -1; private ms = -1;
  private bossEl: HTMLElement; private bg: Gauge; private bn: Cell; private bs: Cell; private bnum: Cell; private boss: { hp: () => number; max: number } | null = null; private bossActor: Actor | null = null; private bT = 0; private bSum = 0; private bAge = 9; private v = new Vector3(); private W = innerWidth; private H = innerHeight;
  constructor(private game: Game, host: HTMLElement) {
    this.el = h(`<div class="kn-hud"><div class="kn-shade tl"></div><div class="kn-shade bl"></div><div class="kn-shade br"></div>
      <div class="kn-bars"><div class="kn-bar hp"><i class="low"></i><div class="g">${BAR}</div></div><div class="kn-bar st"><div class="g">${BAR}<i class="spent"></i></div></div></div>
      <div class="kn-kit"><div class="kn-weapon"><div class="ic"></div></div><div class="kn-flask">${VIAL}<b></b></div><div class="kn-wname"></div></div>
      <div class="kn-purse"><span class="gain"></span>${OBOL}<b>0</b></div>
      <div class="kn-ret"><i></i></div><div class="kn-foes"></div>
      <div class="kn-boss"><div class="top"><div class="nm"><b></b><span></span></div><em></em></div><div class="kn-bar bs"><div class="g">${BAR}<i class="mid"></i><i class="notch"></i></div></div></div></div>`); host.append(this.el); const e = this.el;
    this.bars = q(e, '.kn-bars'); this.kit = q(e, '.kn-kit'); this.purse = q(e, '.kn-purse'); this.hpBox = q(e, '.kn-bar.hp'); this.stBox = q(e, '.kn-bar.st'); this.hp = new Gauge(q(this.hpBox, '.g')); this.st = new Gauge(q(this.stBox, '.g'), 0.25);
    this.icon = q(e, '.kn-weapon .ic'); this.wname = new Cell(q(e, '.kn-wname'), 'text'); this.flasks = new Cell(q(e, '.kn-flask b'), 'text'); this.liquid = new Cell(e.querySelector<SVGElement>('.liquid')!, 'transform'); this.obols = new Cell(q(e, '.kn-purse b'), 'text'); this.gain = q(e, '.gain');
    this.ret = q(e, '.kn-ret'); this.rTr = new Cell(this.ret, 'transform'); this.rOp = new Cell(this.ret, 'opacity');
    for (let i = 0; i < 6; i++) { const f = h(`<div class="kn-foe"><div class="g">${BAR}</div><em></em></div>`); q(e, '.kn-foes').append(f); this.foes.push({ el: f, g: new Gauge(q(f, '.g'), 0.55), tr: new Cell(f, 'transform'), op: new Cell(f, 'opacity'), num: new Cell(q(f, 'em'), 'text'), who: null, age: 99, sum: 0, dead: 0 }); }
    this.bossEl = q(e, '.kn-boss'); this.bg = new Gauge(q(e, '.kn-bar.bs .g'), 0.8); this.bn = new Cell(q(this.bossEl, '.nm b'), 'text'); this.bs = new Cell(q(this.bossEl, '.nm span'), 'text'); this.bnum = new Cell(q(this.bossEl, 'em'), 'text');
    addEventListener('resize', () => { this.W = innerWidth; this.H = innerHeight; });
    const b = game.bus;
    b.on('hit', x => { if (x.target === game.player) { this.wake.bars = 8; return; } if (x.dmg <= 0) return; this.wake.bars = this.wake.kit = 8; if (this.boss && this.isBoss(x.target)) { this.bSum = this.bAge < 2.4 ? this.bSum + x.dmg : x.dmg; this.bAge = 0; return; } this.damaged(x.target, x.dmg); });
    b.on('exhausted', x => { if (x.who === game.player) { this.stBox.classList.remove('flash'); void this.stBox.offsetWidth; this.stBox.classList.add('flash'); } });
    b.on('weapon', () => { this.nameT = 3.2; this.wake.kit = 8; }); b.on('alert', () => { this.wake.bars = this.wake.kit = 10; });
    b.on('drinkEmpty', () => { const f = q(e, '.kn-flask'); f.classList.remove('empty'); void f.offsetWidth; f.classList.add('empty'); this.wake.kit = 6; });
    b.on('obols', x => { this.earn(x.amount); }); b.on('obolsRecovered', () => { this.wake.purse = 8; });
    b.on('bossStart', x => { this.bossActor = x.boss; }); b.on('bossPhase', x => { flag(this.bossEl, 'two', x.phase >= 2); if (x.phase >= 2) { this.bossEl.classList.remove('turn'); void this.bossEl.offsetWidth; this.bossEl.classList.add('turn'); } });
  }
  private isBoss(a: Actor) { return this.bossActor ? a === this.bossActor : a.maxHp === this.boss!.max; }
  private earn(n: number) { if (n <= 0) return; this.gained = this.hold > 0 ? this.gained + n : n; this.hold = 1.1; this.wake.purse = 9; this.gain.textContent = `+${this.gained}`; this.gain.classList.remove('go'); void this.gain.offsetWidth; this.gain.classList.add('go'); }
  private damaged(a: Actor, dmg: number) {
    let f = this.foes.find(f => f.who === a); if (!f) { f = this.foes.find(f => !f.who) ?? this.foes.reduce((m, f) => (f.age > m.age ? f : m)); f.who = a; f.sum = 0; f.dead = 0; f.g.snap((Math.max(0, a.hp) + dmg) / a.maxHp); }
    f.sum = f.age < 2.2 ? f.sum + dmg : dmg; f.age = 0; f.num.set(String(Math.round(f.sum)));
  }
  show(v: boolean) { this.shown = v; flag(this.el, 'on', v); if (v) { this.wake.bars = this.wake.kit = this.wake.purse = 9; this.nameT = 4; const p = this.game.player; if (p) { this.hp.snap(p.hp / p.maxHp); this.st.snap(p.stamina / p.maxStamina); this.coins = p.obols; this.update(0); } } }
  setBoss(b: { name: string; sub?: string; hp: () => number; max: number } | null) { if (!b) { this.boss = null; this.bossActor = null; flag(this.bossEl, 'on', false); return; } this.boss = b; this.bn.set(b.name); this.bs.set(b.sub ?? ''); flag(this.bossEl, 'two', false); this.bossEl.classList.remove('turn'); this.bT = 0; this.bAge = 9; this.bSum = 0; this.bg.snap(0); flag(this.bossEl, 'on', true); }
  get hasBoss() { return !!this.boss; }
  /** screen position of a world point in CSS pixels; false when it is behind the camera */
  private project(v: Vector3) { const c = this.game.cam.cam; v.applyMatrix4(c.matrixWorldInverse); if (v.z > -0.15) return false; v.applyMatrix4(c.projectionMatrix); v.x = (v.x * 0.5 + 0.5) * this.W; v.y = (0.5 - v.y * 0.5) * this.H; return true; }

  update(dt: number) {
    const p = this.game.player; if (!p || !this.shown) return; const L = this.last;
    // bars: length follows the maximum, written only when it changes
    if (p.maxHp !== this.mh) { this.mh = p.maxHp; this.hpBox.style.width = `${clamp(p.maxHp * 0.165, 8, 44).toFixed(2)}rem`; } if (p.maxStamina !== this.ms) { this.ms = p.maxStamina; this.stBox.style.width = `${clamp(p.maxStamina * 0.142, 8, 38).toFixed(2)}rem`; }
    const hk = p.hp / p.maxHp, sk = p.stamina / p.maxStamina; this.hp.step(hk, dt); this.st.step(sk, dt);
    if (Math.abs(p.hp - L.hp) > 0.01 || hk < 0.995 || sk < 0.98 || p.lock) this.wake.bars = Math.max(this.wake.bars, 5); L.hp = p.hp;
    const low = p.alive && hk < 0.27; if (low !== this.low) { this.low = low; flag(this.hpBox, 'danger', low); }
    // weapon and flask
    if (p.weaponDef.id !== this.weapon) { this.weapon = p.weaponDef.id; this.icon.innerHTML = weaponIcon(this.weapon); this.wname.set(WEAPONS[this.weapon]?.name ?? p.weaponDef.name); this.icon.classList.remove('in'); void this.icon.offsetWidth; this.icon.classList.add('in'); this.nameT = 3.2; this.wake.kit = 8; }
    if (p.flasks !== L.fl) { L.fl = p.flasks; this.flasks.set(String(p.flasks)); flag(q(this.el, '.kn-flask'), 'none', p.flasks <= 0); this.wake.kit = 6; } const lv = p.maxFlasks ? p.flasks / p.maxFlasks : 0; if (this.lvl < 0) this.lvl = lv; this.lvl = Math.abs(this.lvl - lv) < 0.002 ? lv : damp(this.lvl, lv, 5, dt); this.liquid.set(`translateY(${((1 - this.lvl) * 54).toFixed(2)}px)`);
    if (p.lock || hk < 0.6 || p.state === 'drink') this.wake.kit = Math.max(this.wake.kit, 4); this.nameT -= dt; flag(this.kit, 'named', this.nameT > 0);
    // obols: the sum waits beside the purse, then is counted in
    if (this.hold > 0) { this.hold -= dt; if (this.hold <= 0) this.gain.classList.remove('go'); } else if (this.coins !== p.obols) { const d = p.obols - this.coins, s = Math.max(24, Math.abs(d) * 3.2) * dt; this.coins = Math.abs(d) <= s ? p.obols : this.coins + Math.sign(d) * s; this.wake.purse = 6; } this.obols.set(Math.round(this.coins).toLocaleString('en-US'));
    const w = this.wake; w.bars -= dt; w.kit -= dt; w.purse -= dt; flag(this.bars, 'calm', w.bars <= 0); flag(this.kit, 'calm', w.kit <= 0); flag(this.purse, 'calm', w.purse <= 0);
    this.reticle(dt); this.foeBars(dt); this.bossTick(dt);
  }
  private reticle(dt: number) {
    const t = this.game.player.lock; let vis = false; if (t) { if (t !== this.rFor) { this.rFor = t; this.rS = 1.9; } t.lockPoint(this.v); vis = this.project(this.v); } else this.rFor = null; this.rS = damp(this.rS, 1, 13, dt);
    this.rA = damp(this.rA, vis ? 1 : 0, vis ? 20 : 30, dt); this.rOp.set(this.rA < 0.01 ? '0' : this.rA.toFixed(2)); if (vis) this.rTr.set(`translate3d(${this.v.x.toFixed(1)}px,${this.v.y.toFixed(1)}px,0) scale(${this.rS.toFixed(3)})`);
  }
  private foeBars(dt: number) {
    const lock = this.game.player.lock; for (const f of this.foes) {
      const a = f.who; if (!a) continue; f.age += dt; if (!a.alive) f.dead += dt; f.g.step(Math.max(0, a.hp) / a.maxHp, dt); if (f.age > 2.2) f.num.set('');
      const live = a.alive ? f.age < 5 || lock === a : f.dead < 1.3; if (!live && f.age > 5.4) { f.who = null; f.op.set('0'); continue; } a.lockPoint(this.v); this.v.y = Math.max(this.v.y + 0.62 * a.scale, a.pos.y + 0.55); const d = this.v.distanceTo(this.game.cam.cam.position); const on = this.project(this.v) && d < 30;
      const o = !on ? 0 : live ? 1 : a.alive ? clamp01((5.4 - f.age) / 0.4) : clamp01(1 - (f.dead - 1.3) / 0.5); if (!a.alive && f.dead > 1.9) { f.who = null; f.op.set('0'); continue; } f.op.set(o.toFixed(2)); if (o > 0) f.tr.set(`translate3d(${this.v.x.toFixed(1)}px,${this.v.y.toFixed(1)}px,0)`);
    }
  }
  private bossTick(dt: number) { const b = this.boss; if (!b) return; this.bT += dt; const k = Math.max(0, b.hp()) / b.max; if (this.bT < 1.7) this.bg.snap(k * clamp01((this.bT - 0.35) / 1.2) ** 0.7); else this.bg.step(k, dt); this.bAge += dt; this.bnum.set(this.bAge < 2.4 ? String(Math.round(this.bSum)) : ''); }
}

/** First-minutes lessons: one at a time, only when they make sense, each gone as soon as it has been done. */
export class Tutor {
  private done = new Set<string>(); private cur: Lesson | null = null; private t = 0; private gap = 1.6; private moved = 0; private looked = 0; private busy = 0; private T = 0; enabled = true;
  constructor(private game: Game, private put: (html: string | null) => void, private strike: (a: string) => void) {
    const b = game.bus, me = (w: Actor) => w === game.player; b.on('tell', e => { if (me(e.who)) this.did(game.player.weaponDef.heavy === e.attack ? 'heavy' : 'light'); });
    b.on('roll', e => { if (me(e.who)) this.did('roll'); }); b.on('lock', e => { if (e.target) this.did('lock'); }); b.on('drink', e => { if (me(e.who)) this.did('flask'); }); b.on('weapon', () => { if (this.T > 1) this.did('weapon'); });
  }
  reset() { this.done.clear(); this.cur = null; this.t = this.moved = this.looked = this.T = 0; this.gap = 1.6; this.put(null); }
  /** take the current lesson away without counting it as learned */
  drop() { this.cur = null; this.gap = 1.4; this.put(null); }
  did(a: string) { if (this.done.has(a)) return; this.done.add(a); if (this.cur?.parts.some(p => p.a === a)) this.strike(a); }
  private wants(id: string) { const g = this.game, p = g.player; const near = g.foes.some(f => f.alive && f.hittable && Math.hypot(f.pos.x - p.pos.x, f.pos.z - p.pos.z) < 13 && Math.abs(f.pos.y - p.pos.y) < 4);
    return id === 'move' ? true : id === 'strike' ? this.done.has('move') : id === 'roll' ? this.done.has('light') || near : id === 'lock' ? near && !p.lock : id === 'flask' ? p.hp < p.maxHp * 0.6 && p.flasks > 0 : id === 'weapon' ? p.owned.length > 1 : false; }
  update(dt: number, blocked: boolean) {
    const p = this.game.player; if (!p || !this.enabled) return; this.T += dt; const i = this.game.input; this.moved += p.control ? Math.hypot(i.move.x, i.move.y) * dt : 0; this.looked += Math.abs(i.look.x) + Math.abs(i.look.y); if (this.moved > 1.1) this.did('move'); if (this.looked > 0.9) this.did('look');
    if (this.cur) { this.t += dt; const all = this.cur.parts.every(q => this.done.has(q.a)); if (all) this.busy += dt; if ((all && this.busy > 0.9) || this.t > 16 || blocked) { if (!blocked) this.cur.parts.forEach(q => this.done.add(q.a)); this.cur = null; this.gap = 1.4; this.put(null); } return; }
    if (blocked || !p.control || !p.alive || (this.gap -= dt) > 0) return; const order = ['flask', 'lock', 'move', 'strike', 'roll', 'weapon']; for (const id of order) { const l = LESSONS.find(l => l.id === id)!; if (l.parts.every(q => this.done.has(q.a)) || !this.wants(id)) continue; this.cur = l; this.t = this.busy = 0; this.put(l.parts.map(q => `<span data-a="${q.a}" class="${this.done.has(q.a) ? 'did' : ''}">{${q.a}}${q.t}</span>`).join('')); return; }
  }
}
/** `{lock}` becomes the glyph for that action on the device in use */
export const withGlyphs = (s: string, d: 'kb' | 'pad') => s.replace(/\{(\w+)\}/g, (_, a) => `<span class="g">${glyph(a, d)}</span>`);
