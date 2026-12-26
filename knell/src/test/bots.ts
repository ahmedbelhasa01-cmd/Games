// Bots that play through the same input path a person uses. Dev only.
import type { Game } from '../game/game';
import type { Ormund } from '../actors/ormund';
import { ORMUND_ATTACKS } from '../actors/ormund';
import type { ScriptInput } from '../core/input';
import { angleDiff, distXZ, yawOf } from '../core/math';

type V2 = [number, number];
interface Seen { atk: string | null; t: number; state: string; waves: { x: number; z: number; r: number; speed: number; maxR: number; width: number; key: object }[]; falls: { x: number; z: number; t: number; radius: number }[]; burns: { x: number; z: number; radius: number }[]; bx: number; bz: number }
/** how to leave each swing, learned once: roll this long before contact, in this direction relative to the boss (0 toward him, +-90 past his side) */
const ANSWER: Record<string, { lead: number; dir: number }> = {
  or_slam: { lead: 0.16, dir: 60 }, or_sweep: { lead: 0.12, dir: 20 }, or_sweep2: { lead: 0.12, dir: 20 }, or_delay: { lead: 0.14, dir: 50 }, or_leap: { lead: 0.12, dir: 0 }, or_toll: { lead: 0.14, dir: 0 }, or_spin: { lead: 0.1, dir: 0 }, or_spin2: { lead: 0.12, dir: 0 }, or_kick: { lead: 0.2, dir: 100 },
  or_fire1: { lead: 0.12, dir: 10 }, or_fire2: { lead: 0.12, dir: 10 }, or_fire3: { lead: 0.12, dir: 30 }, or_rings: { lead: 0.14, dir: 0 }, or_rings2: { lead: 0.1, dir: 0 }, or_rings3: { lead: 0.14, dir: 0 }, or_phase: { lead: 0.05, dir: 0 },
};
/**
 * Beats Ormund with nothing but rolls and light attacks. Everything it knows about him passes through a 250 ms delay line, so it can only
 * answer what a person could have seen; the timing table above stands in for having met the move before. No block, no flask, no i-frame peeking.
 */
export class BossBot {
  delay = 15; private seen: Seen[] = []; private frame = 0; private plan: { f: number; dir: number }[] = []; private knownKey = ''; private knownWaves = new WeakSet<object>(); hits = 0; private lastAtkF = -99; private ringF = -99; private second: { f: number; f0: number; r0: number; w: number; v: number }[] = []; private rollF = -99; rolls = 0; log: string[] = [];
  constructor(private g: Game, private boss: Ormund, private opts: { punish?: number } = {}) {}
  /** camera-relative stick for a world direction */
  private stick(yaw: number, k = 1): V2 { const d = angleDiff(this.g.cam.stickYaw, yaw); return [-Math.sin(d) * k, Math.cos(d) * k]; }
  tick(): ScriptInput {
    const g = this.g, p = g.player, b = this.boss, H = g.hazards; const f = this.frame++; this.seen.push({ atk: b.atk?.def.id ?? null, t: b.atk?.t ?? 0, state: b.state, waves: H.waves.map(w => ({ x: w.pos.x, z: w.pos.z, r: w.r, speed: w.speed, maxR: w.maxR, width: w.width, key: w })), falls: H.falls.map(q => ({ x: q.pos.x, z: q.pos.z, t: q.t, radius: q.radius })), burns: H.burns.map(q => ({ x: q.pos.x, z: q.pos.z, radius: q.radius })), bx: b.pos.x, bz: b.pos.z });
    if (this.seen.length > this.delay + 1) this.seen.shift(); if (!p.lock && b.hittable && b.alive && f % 20 === 0) return { press: ['lock'] }; const s = this.seen[0]; if (this.seen.length <= this.delay) return {};
    const toB = yawOf(s.bx - p.pos.x, s.bz - p.pos.z), d = Math.hypot(s.bx - p.pos.x, s.bz - p.pos.z) - 0.95 - 0.34; const late = this.delay / 60;
    // a new swing came into view: schedule the roll from memory of its timing
    const key = s.atk ? s.atk + '@' + (f - Math.round(s.t * 60)) : ''; if (s.atk && s.t < 0.06 && key !== this.knownKey && f - this.lastAtkF > 6) {
      this.knownKey = key; this.lastAtkF = f; const def = ORMUND_ATTACKS[s.atk], a = ANSWER[s.atk]; let lead = def.active[0]?.t0 ?? def.fx?.[0]?.t ?? 1; const ring = def.fx?.find(x => x.wave && (!x.only2 || b.phase === 2)); if (ring && a) { const dc = d + 1.29, w = ring.wave!, r0 = ring.burst ? ring.burst.r + w.width / 2 : ring.r; const arrive = ring.t + Math.max(0, (dc - r0 - w.width / 2) / w.speed); const at = f + Math.round((arrive - s.t - late) * 60); if (!def.active.length) { if (dc > (ring.burst?.r ?? 0) + 0.3) lead = arrive; this.ringF = at + 20; } else { const f0 = f + Math.round((ring.t - s.t - late) * 60); this.ringF = f0 + 40; this.second.push({ f: f0 - 7, f0, r0, w: w.width, v: w.speed }); } } if (a) { const reach = s.atk === 'or_leap' ? 99 : s.atk === 'or_kick' ? 1.6 : s.atk === 'or_toll' || s.atk.startsWith('or_rings') ? 14 : 5.2; this.plan.push({ f: f + Math.round((lead - s.t - late - a.lead) * 60), dir: a.dir * (Math.floor(f / 7) % 2 ? 1 : -1) * (Math.PI / 180) + reach * 1000 }); }
    }
    for (const w of s.waves) if (!this.knownWaves.has(w.key)) { if (f < this.ringF) { this.knownWaves.add(w.key); continue; } const dd = Math.hypot(w.x - p.pos.x, w.z - p.pos.z), front = w.r + w.speed * late; if (dd < front + w.width / 2 + 0.2 || dd > w.maxR + 0.5) { this.knownWaves.add(w.key); continue; } const eta = (dd - w.width / 2 - front) / w.speed; if (eta < 0.3) { this.knownWaves.add(w.key); this.plan.push({ f: f + Math.max(0, Math.round((eta - 0.09) * 60)), dir: 0 }); } }
    for (const q of this.second) if (q.f === f) { const dc = d + 1.29; this.plan.push({ f: q.f0 + Math.round((Math.max(0, (dc - q.r0 - q.w / 2) / q.v) - 0.06) * 60), dir: 0 }); }
    const due = this.plan.find(q => q.f <= f); if (due) { this.plan.splice(this.plan.indexOf(due), 1); const reach = Math.floor((due.dir + 10) / 1000), dir = reach ? due.dir - reach * 1000 : due.dir; if (!reach || d < reach) { this.rollF = f; this.rolls++; return { move: this.stick(toB + dir), press: ['roll'] }; } }
    const soon = this.plan.some(q => q.f - f < 26);
    // things already on the floor
    for (const q of s.falls) { const dx = p.pos.x - q.x, dz = p.pos.z - q.z, l = Math.hypot(dx, dz); if (l < q.radius + 0.55 && q.t - late < 0.9) { if (q.t - late < 0.18 && p.stamina > 20 && f - this.rollF > 40) { this.rollF = f; this.rolls++; return { move: this.stick(yawOf(dx || 1, dz)), press: ['roll'] }; } return { move: this.stick(yawOf(dx || 1, dz)), hold: ['sprint'] }; } }
    for (const q of s.burns) { const dx = p.pos.x - q.x, dz = p.pos.z - q.z, l = Math.hypot(dx, dz); if (l < q.radius + 0.4) { const out = yawOf(dx || 1, dz), k = angleDiff(out, toB); return { move: this.stick(out + Math.sign(k || 1) * Math.min(Math.abs(k), 1.2)) }; } }
    // punish: after his last active frame, while the recovery he is known to have lasts longer than one of our swings
    const def = s.atk ? ORMUND_ATTACKS[s.atk] : null; const over = def ? Math.max(...def.active.map(a => a.t1), ...(def.fx ?? []).map(x => x.t), 0) : 0; const T = s.t + late; const chain = !!def?.next && T < def.cancel + late + 0.05; const open = (def && T > over + 0.02 && def.exit - T > 0.5 && !(chain && def.exit - def.cancel < 1.1 && T < def.cancel + late)) || s.state === 'stagger';
    const reachMe = p.weaponDef.id === 'sword' ? 1.05 : 1.6; if (open && !soon && p.stamina > 26) { if (d < reachMe) { if (p.state === 'move' || p.state === 'attack' || p.state === 'roll') return { move: this.stick(toB), press: f % 4 === 0 ? ['light'] : [] }; } else return { move: this.stick(toB), hold: d > 2.6 ? ['sprint'] : [] }; }
    if (s.state === 'phase') return d < 7 ? { move: this.stick(toB + Math.PI) } : { move: this.stick(toB, 0.3) };
    // neutral: stand where every one of his answers is readable
    const want = 2.0; const side = Math.floor(f / 160) % 2 ? 1 : -1; if (d > want + 0.5) return { move: this.stick(toB, 1), hold: d > 6 && !soon ? ['sprint'] : [] }; if (d < want - 0.6) return { move: this.stick(toB + Math.PI, 1) }; return { move: this.stick(toB + side * 1.5, 0.55) };
  }
}
export const near = distXZ;

type Goal = { go: [number, number]; run?: boolean } | { use: string; at?: [number, number] } | { do: () => void } | { until: () => boolean };
/** Plays the whole game from the title: walks the level, fights with the same 250 ms delay, picks things up, opens the gate, keeps the Vigil, goes in to Ormund. */
export class RunBot {
  private seen: { id: number; atk: string | null; t: number; x: number; z: number }[][] = []; private f = 0; private known = new Map<number, string>(); private plan: { f: number; dir: number }[] = []; private i = 0; private goals: Goal[] = []; private stuck = 0; private lastPos = [0, 0]; boss: BossBot | null = null; events: string[] = []; private wasDead = false; private drinkF = -999;
  constructor(private flow: any, private g: Game) { this.route(); }
  private note(s: string) { this.events.push(`${this.g.time.toFixed(1)} ${s}`); }
  private stick(yaw: number, k = 1): V2 { const d = angleDiff(this.g.cam.stickYaw, yaw); return [-Math.sin(d) * k, Math.cos(d) * k]; }
  private route() {
    const fl = this.flow, w = fl.k.world, open = () => w.gate.isOpen, own = (s: string) => this.g.player.owned.includes(s); const G: Goal[] = []; const go = (...p: [number, number][]) => p.forEach(q => G.push({ go: q }));
    go([0, -1.5]); if (!fl.lit) G.push({ use: 'vigil' }, { until: () => fl.lit && this.g.player.state === 'move' });
    if (!open()) {
      go([0, 5], [0, 13], [0, 19], [0, 25], [9, 25], [11.2, 25], [16.6, 25], [18, 25]); if (!own('greatsword')) go([21.2, 25], [23.2, 26.6]), G.push({ use: 'greatsword' }, { until: () => own('greatsword') && this.g.player.state === 'move' }); go([21.4, 31.4], [25, 34.6], [25, 41], [25, 50]); if (!own('pike')) go([25, 57], [25, 60.4]), G.push({ use: 'pike' }, { until: () => own('pike') && this.g.player.state === 'move' }), go([25, 57], [21, 54]); go([19, 52.6], [16.7, 53.4], [16.7, 63.4], [16.7, 64.4], [14.4, 64.4], [12.4, 64.2], [3.6, 59], [0, 58], [0, 38], [1.9, 37]); G.push({ use: 'lever' }, { until: open }); go([0, 36.6]); G.push({ until: () => this.g.player.state === 'move' && this.gateUp() }); go([0, 33], [0, 14], [0, 6], [0, 2.2]);
      G.push({ use: 'rest' }, { until: () => fl.phase === 'rest' && fl.k.ui.menuOpen }, { do: () => { while (fl.levelUp('vigor')); fl.k.ui.rest(false); fl.leaveRest(); this.note('rested, level ' + fl.level); } }, { until: () => fl.phase === 'play' });
    }
    go([0, 6], [0, 14], [0, 33], [0, 40], [0, 84.6]); G.push({ do: () => this.g.player.use('sword') }, { use: 'fog' }, { until: () => fl.fighting }); this.goals = G; this.i = 0;
  }
  private gateUp() { return this.flow.k.world.gate.isOpen && this.g.time - this.gateT > 3.6; } private gateT = 0;
  tick(): ScriptInput {
    const g = this.g, p = g.player, fl = this.flow, f = this.f++; if (fl.phase === 'title' || fl.dir.playing || fl.phase === 'ending' || fl.phase === 'dying' || fl.phase === 'bossIntro') { if (fl.phase === 'dying' && !this.wasDead) { this.wasDead = true; this.boss = null; this.note('died' + (fl.fighting ? ' to Ormund' : '')); } return {}; }
    if (this.wasDead) { this.wasDead = false; this.seen.length = 0; this.plan.length = 0; this.route(); }
    if (fl.fighting) { if (fl.bossDown) return {}; this.boss ??= (this.note('boss begins'), new BossBot(g, fl.boss)); return this.boss.tick(); }
    const near = g.foes.filter(e => e !== fl.boss && e.alive && e.hittable && distXZ(e.pos, p.pos) < 11 && Math.abs(e.pos.y - p.pos.y) < 2.2); this.seen.push(near.map(e => ({ id: e.id, atk: e.atk?.def.id ?? null, t: e.atk?.t ?? 0, x: e.pos.x, z: e.pos.z }))); if (this.seen.length > 16) this.seen.shift(); const s = this.seen[0];
    const foes = near.filter(e => (e as any).engaged && (distXZ(e.pos, p.pos) < 7.5)); if (foes.length && p.state !== 'cine' && p.control) {
      for (const q of s) { const k = q.atk ? q.atk + Math.round(f - q.t * 60) : ''; if (q.atk && q.t < 0.08 && this.known.get(q.id) !== k) { this.known.set(q.id, k); const e = near.find(x => x.id === q.id); const d = e?.atk?.def; if (d && distXZ(e!.pos, p.pos) < 4.6) { const lead = d.active[0]?.t0 ?? 0.6; this.plan.push({ f: f + Math.round((lead - q.t - 0.25 - 0.13) * 60), dir: yawOf(q.x - p.pos.x, q.z - p.pos.z) + (d.leap ? 1.2 : 2.2) * (f % 2 ? 1 : -1) }); } } }
      const due = this.plan.find(q => q.f <= f); if (due) { this.plan.splice(this.plan.indexOf(due), 1); if (p.stamina > 0) return { move: this.stick(due.dir), press: ['roll'] }; }
      if (!p.lock) return f % 15 === 0 ? { press: ['lock'], look: [0, 0] } : { move: this.stick(yawOf(foes[0].pos.x - p.pos.x, foes[0].pos.z - p.pos.z), 0.6) };
      const t = p.lock as Actorish; const toT = yawOf(t.pos.x - p.pos.x, t.pos.z - p.pos.z), d = distXZ(t.pos, p.pos) - t.radius - p.radius; const soon = this.plan.some(q => q.f - f < 24);
      if (p.hp < p.maxHp * 0.42 && p.flasks > 0 && !soon && f - this.drinkF > 110) { if (d > 2.4) { this.drinkF = f; return { move: this.stick(toT + Math.PI), press: ['flask'] }; } return { move: this.stick(toT + Math.PI), hold: ['sprint'] }; }
      if (soon) return { move: this.stick(toT + Math.PI, 0.6) }; if (d > 1.0) return { move: this.stick(toT) }; if (p.stamina > 24) return { move: this.stick(toT, 0.2), press: f % 5 === 0 ? ['light'] : [] }; return { move: this.stick(toT + Math.PI, 0.8) };
    }
    this.plan.length = 0; if (p.lock) return { press: ['lock'] }; if (p.hp < p.maxHp * 0.6 && p.flasks > 0 && p.state === 'move' && f - this.drinkF > 110 && !near.some(e => (e as any).engaged)) { this.drinkF = f; return { press: ['flask'] }; }
    const q = this.goals[this.i]; if (!q) return {}; if ('do' in q) { q.do(); this.i++; return {}; } if ('until' in q) { if (q.until()) this.i++; return {}; }
    if ('use' in q) { if (g.nearest?.id === q.use) { this.note('use ' + q.use); if (q.use === 'lever') this.gateT = g.time; this.i++; return { press: ['interact'] }; } const it = g.interactables.find(x => x.id === q.use); if (!it) { this.i++; return {}; } if (this.stuck++ > 400) { this.note('cannot reach ' + q.use); this.stuck = 0; this.i++; } return { move: this.stick(yawOf(it.pos.x - p.pos.x, it.pos.z - p.pos.z), 0.5) }; }
    const dx = q.go[0] - p.pos.x, dz = q.go[1] - p.pos.z; if (Math.hypot(dx, dz) < 0.75) { this.i++; this.stuck = 0; return {}; } if (f % 60 === 0) { const mv = Math.hypot(p.pos.x - this.lastPos[0], p.pos.z - this.lastPos[1]); this.stuck = mv < 0.4 ? this.stuck + 1 : 0; this.lastPos = [p.pos.x, p.pos.z]; if (this.stuck > 4) { this.note(`stuck at ${p.pos.toArray().map(v => v.toFixed(1))} -> ${q.go}`); this.stuck = 0; this.i++; } }
    const want = yawOf(dx, dz), err = angleDiff(g.cam.yaw, want); return { move: this.stick(want), look: [Math.max(-0.05, Math.min(0.05, err * 0.1)), 0], hold: Math.hypot(dx, dz) > 6 ? ['sprint'] : [] };
  }
}
interface Actorish { pos: { x: number; z: number }; radius: number }
