// Deterministic control surface for tests, bots and contact sheets.
import * as THREE from 'three';
import type { Game } from '../game/game';
import type { ScriptInput } from '../core/input';
import type { Actor } from '../actors/actor';
import { ATTACKS } from '../combat/weapons';
import type { HitDebug } from '../combat/debug';
export interface SheetOpts { who?: 'player' | 'foe'; index?: number; frames?: number; every?: number; views?: number[]; w?: number; h?: number; dist?: number; script?: (ScriptInput & { at: number })[]; dbg?: boolean; label?: string; bone?: string; cy?: number; fov?: number; pre?: number; follow?: boolean }
export class TestApi {
  log: any[] = []; private cv = document.createElement('canvas');
  constructor(public game: Game, public R: THREE.WebGLRenderer, public render: () => void, public x: { spawn: (id: string, x: number, z: number, yaw?: number) => Actor; dbg: HitDebug }) { game.input.script = {}; game.bus.any = (k, e) => { if (k === 'step' || k === 'shake') return; this.log.push([k, +game.time.toFixed(3), e.attack?.id ?? e.attack ?? e.id ?? '', e.who?.name ?? e.target?.name ?? '', k === 'hit' ? { limb: e.limb, dmg: +e.dmg.toFixed(1), blocked: e.blocked, killed: e.killed, y: +e.pos.y.toFixed(2) } : 0]); }; }
  seed(n: number) { this.game.rng.seed(n); }
  in(s: ScriptInput) { this.game.input.script = s; }
  step(n = 1, dt = 1 / 60) { for (let i = 0; i < n; i++) this.game.update(dt); return this.state(); }
  tp(x: number, y: number, z: number, yaw = 0) { this.game.player.teleport(new THREE.Vector3(x, y, z), yaw); this.game.cam.snap(yaw); }
  god(v = true) { this.game.player.god = v; }
  state() { const p = this.game.player; const r = (v: number) => +v.toFixed(3); return { t: r(this.game.time), pos: p.pos.toArray().map(r), yaw: r(p.yaw), st: p.state, hp: r(p.hp), sta: r(p.stamina), atk: p.atk?.def.id ?? null, at: r(p.anim.act?.t ?? 0), foes: this.game.foes.map(f => ({ n: f.name, st: f.state, hp: r(f.hp), pos: f.pos.toArray().map(r), atk: f.atk?.def.id ?? null })) }; }
  takeLog() { const l = this.log; this.log = []; return l; }
  def(id: string) { return ATTACKS[id]; }
  attacks() { return Object.keys(ATTACKS); }
  shot() { this.render(); return this.R.domElement.toDataURL('image/png'); }
  /** consecutive frames from several angles, in the running game */
  sheet(o: SheetOpts) {
    const g = this.game, who: Actor = o.who === 'foe' ? g.foes[o.index ?? 0] : g.player; const n = o.frames ?? 14, ev = o.every ?? 3, views = o.views ?? [Math.PI / 2, 0], w = o.w ?? 200, h = o.h ?? 230; const old = new THREE.Vector2(); this.R.getSize(old); this.R.setSize(w, h); this.cv.width = w * n; this.cv.height = h * views.length; const cx = this.cv.getContext('2d')!; const cam = new THREE.PerspectiveCamera(o.fov ?? 34, w / h, 0.1, 100); const D = (o.dist ?? 4.6) * who.scale; if (o.dbg) this.x.dbg.toggle(true);
    const base = who.yaw; const feet: any[] = []; let f = 0; const scr = (o.script ?? []).slice(); const tick = () => { const s = scr.find(s => s.at === f); if (s) g.input.script = { ...s }; g.update(1 / 60); f++; }; for (let i = 0; i < (o.pre ?? 0); i++) tick(); const p0 = who.pos.clone();
    for (let k = 0; k < n; k++) { const c = o.follow === false ? p0 : who.pos; views.forEach((a, v) => { const t = o.bone ? who.bonePos(o.bone) : new THREE.Vector3(c.x, c.y + (o.cy ?? 0.95) * who.scale, c.z); const A = base + a; cam.position.set(t.x + Math.sin(A) * D, t.y + 0.12 * D, t.z + Math.cos(A) * D); cam.lookAt(t); if (o.dbg) this.x.dbg.update(); this.R.render(g.scene, cam); cx.drawImage(this.R.domElement, k * w, v * h, w, h); cx.fillStyle = '#fff'; cx.font = '11px sans-serif'; cx.fillText(`${k === 0 && o.label ? o.label + ' ' : ''}${(f / 60).toFixed(2)} ${who.state}${who.atk ? ' ' + who.atk.def.id + '@' + who.atk.t.toFixed(2) + (who.atk.def.active.some(q => who.atk!.t >= q.t0 && who.atk!.t <= q.t1) ? ' *' : '') : ''}`, k * w + 3, v * h + 12); }); feet.push([f, ...who.anim.feet.feet.map(q => q.mode[0] + q.out.toArray().map(x => x.toFixed(3)).join(','))]); for (let i = 0; i < ev; i++) tick(); }
    if (o.dbg) this.x.dbg.toggle(false); this.R.setSize(old.x, old.y); return { png: this.cv.toDataURL('image/png'), feet };
  }
}
