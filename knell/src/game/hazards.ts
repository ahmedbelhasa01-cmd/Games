import { Vector3 } from 'three';
import type { Actor } from '../actors/actor';
import type { AttackDef, AttackFx, HitKind, React } from '../combat/types';
import { distXZ } from '../core/math';
import type { Game } from './game';
interface Wave { who: Actor; def: AttackDef; pos: Vector3; r: number; speed: number; maxR: number; width: number; done: boolean }
interface Fall { who: Actor; def: AttackDef; pos: Vector3; t: number; radius: number }
interface Burn { who: Actor; def: AttackDef; pos: Vector3; t: number; radius: number; tick: number }
const mk = (id: string, dmg: number, kind: HitKind, react: React): AttackDef => ({ id, spec: { clip: 'idle' }, active: [], dmg, poise: dmg, stam: 0, kind, heavy: react !== 'light', react, cancel: 0, exit: 0, hitstop: 0.05, shake: react === 'light' ? 0.18 : 0.4, push: 1.6 });
/** Damage that is not a blade: ground shock rings, impact bursts, falling embers, burning floor. Positions and radii are exactly what VFX draws. */
export class Hazards {
  waves: Wave[] = []; falls: Fall[] = []; burns: Burn[] = []; private lift = 0.7;
  constructor(private game: Game) {}
  clear() { this.waves.length = this.falls.length = this.burns.length = 0; }
  private origin(who: Actor, at = 'tip') { const p = new Vector3(); if (at === 'feet') p.copy(who.pos); else if (at === 'tip') { const v = who.weaponVolumes()[0]; const tr = who.attachTransform('weapon'); if (v) p.set(...v.b).multiplyScalar(who.volScale).applyQuaternion(tr.q).add(tr.p); else p.copy(who.pos); } else who.bonePos(at, p); const g = { y: 0, n: new Vector3() }; if (this.game.phys.ground(p.x, Math.max(p.y, who.pos.y) + 0.8, p.z, g, 6)) p.y = g.y; else p.y = who.pos.y; return p; }
  fire(who: Actor, def: AttackDef, f: AttackFx) {
    const g = this.game, pos = this.origin(who, f.at); g.bus.emit('impact', { who, pos, radius: f.r, kind: f.kind }); g.bus.emit('shake', { amount: f.shake ?? 0.5, pos });
    if (f.burst) { const p = g.player; if (distXZ(p.pos, pos) < f.burst.r + p.radius * 0.6 && p.pos.y - pos.y < this.lift) this.hurt(who, mk(def.id, f.burst.dmg, 'shock', f.burst.react ?? 'down'), pos); }
    if (f.wave) this.wave(who, pos, f.wave, def.id, f.burst ? f.burst.r + f.wave.width / 2 : 0.8); // the ring starts where the burst ends: one roll answers one thing
    if (f.burn) this.burn(who, pos, f.burn.r, f.burn.life);
  }
  wave(who: Actor, pos: Vector3, w: NonNullable<AttackFx['wave']>, id = 'wave', r0 = 0.8) { this.waves.push({ who, def: mk(id, w.dmg, w.fire ? 'fire' : 'shock', 'down'), pos: pos.clone(), r: r0, speed: w.speed, maxR: w.maxR, width: w.width, done: false }); this.game.bus.emit('wave', { who, pos: pos.clone(), speed: w.speed, maxR: w.maxR, width: w.width, r0, fire: !!w.fire }); }
  fall(who: Actor, pos: Vector3, delay: number, radius: number, dmg: number) { this.falls.push({ who, def: mk('or_ember', dmg, 'fire', 'light'), pos: pos.clone(), t: delay, radius }); this.game.bus.emit('fall', { pos: pos.clone(), delay, radius }); }
  burn(who: Actor, pos: Vector3, radius: number, life: number) { this.burns.push({ who, def: mk('or_burn', 9, 'fire', 'light'), pos: pos.clone(), t: life, radius, tick: 0.35 }); this.game.bus.emit('burn', { pos: pos.clone(), radius, life }); }
  private hurt(who: Actor, def: AttackDef, from: Vector3) { const p = this.game.player; if (!p.alive || !p.contact(who, def)) return false; const h = p.hurt.find(x => x.limb === 'shinR') ?? p.hurt[0]; const dir = p.pos.clone().sub(from).setY(0); if (dir.lengthSq() < 1e-4) dir.copy(p.forward).negate(); this.game.dealHit(who, p, def, h, p.bonePos('pelvis'), dir.normalize()); return true; }
  update(dt: number) {
    if (dt <= 0) return; const p = this.game.player;
    for (const w of this.waves) { const r0 = w.r; w.r += w.speed * dt; const d = distXZ(p.pos, w.pos); if (!w.done && p.alive && d > r0 - w.width / 2 && d < w.r + w.width / 2 && Math.abs(p.pos.y - w.pos.y) < 1.4 && this.hurt(w.who, w.def, w.pos)) w.done = true; }
    this.waves = this.waves.filter(w => w.r < w.maxR);
    for (const f of this.falls) { f.t -= dt; if (f.t <= 0) { this.game.bus.emit('impact', { who: f.who, pos: f.pos, radius: f.radius, kind: 'ember' }); this.game.bus.emit('shake', { amount: 0.16, pos: f.pos }); if (distXZ(p.pos, f.pos) < f.radius + p.radius * 0.5 && Math.abs(p.pos.y - f.pos.y) < 1.6) this.hurt(f.who, f.def, f.pos); } }
    this.falls = this.falls.filter(f => f.t > 0);
    for (const b of this.burns) { b.t -= dt; if (distXZ(p.pos, b.pos) < b.radius && Math.abs(p.pos.y - b.pos.y) < 1) { b.tick -= dt; if (b.tick <= 0) { b.tick = 0.8; this.hurt(b.who, b.def, b.pos); } } else b.tick = Math.min(b.tick + dt, 0.35); }
    this.burns = this.burns.filter(b => b.t > 0);
  }
}
