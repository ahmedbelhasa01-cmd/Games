// Every visible consequence in the game. Listens to the bus, reads actors, never changes anything. Colour rule: ember only on what hurts; everything else is
// black seawater, grey ash, pale spark or mist. Radii come from the events and are the exact hit radii.
import { Group, Vector3 } from 'three';
import type { Actor } from '../actors/actor';
import type { HitInfo } from '../combat/types';
import { damp, distXZ } from '../core/math';
import type { LightHandle, PipelineApi, WorldApi } from '../game/contracts';
import type { Game, System } from '../game/game';
import { Air } from './air';
import { clock, D, Decals, P, Particles, Rings } from './pools';
import { Trail } from './trails';

type C3 = [number, number, number];
const WATER: C3 = [0.045, 0.06, 0.062], BLOOD: C3 = [0.035, 0.012, 0.012], ASH: C3 = [0.8, 0.83, 0.86], DUST: C3 = [0.95, 0.94, 0.9], MIST: C3 = [1.2, 1.24, 1.28], SPARK: C3 = [15, 12.5, 8.5], EMBER: C3 = [16, 2.2, 0.3], PALE: C3 = [2.6, 2.5, 2.15], CHIP: C3 = [0.3, 0.3, 0.29];
const UP = new Vector3(0, 1, 0);
interface Flash { h: LightHandle; t: number; life: number; I: number }
interface Dying { who: Actor; t: number; from: number; dur: number; acc: number }
interface Burning { pos: Vector3; r: number; t: number; life: number; acc: number }
interface Shock { pos: Vector3; r: number; speed: number; maxR: number; w: number; fire: boolean; acc: number }

export async function createVfx(game: Game, world: WorldApi, pipe: PipelineApi): Promise<System & { dispose: () => void; clear: () => void }> {
  const pts = new Particles(768, 2048), dec = new Decals(72), rings = new Rings(8), air = new Air(360), trails = Array.from({ length: 4 }, () => new Trail()), root = new Group(); root.name = 'vfx'; root.userData.dynamic = true;
  root.add(pts.soft.mesh, pts.hard.mesh, dec.ring.mesh, rings.ring.mesh, air.mesh, ...trails.map(t => t.mesh)); game.scene.add(root); const bus = game.bus, R = Math.random, a = new Vector3(), b = new Vector3(), d = new Vector3(), g = { y: 0, n: new Vector3() }; const off: (() => void)[] = [];
  const floor = (p: Vector3, up = 0.6, depth = 5) => (game.phys.ground(p.x, p.y + up, p.z, g, depth) ? g.y : p.y); const wetAt = (p: Vector3) => { game.phys.ground(p.x, p.y + 0.5, p.z, g, 1.5); return game.phys.lastSurface === 'wet'; };
  // a fixed handful of lights: two flashes, the burning weapon, the nearest fire, the lost obols
  const lamp = (color: number, radius: number, flicker = 0) => pipe.light({ pos: new Vector3(0, -99, 0), color, intensity: 0, radius, flicker }); const flashes: Flash[] = [0, 1].map(() => ({ h: lamp(0xff4a1c, 9), t: 1, life: 1, I: 0 })), brand = lamp(0xff5a24, 7, 0.35), hearth = lamp(0xff4a1c, 7, 0.45), grave = lamp(0xdfe6df, 5, 0.12); let nf = 0;
  const flash = (p: Vector3, color: number, I: number, radius: number, life: number) => { const f = flashes[nf++ % 2]; f.h.pos.copy(p); f.h.color = color; f.h.radius = radius; f.t = 0; f.life = life; f.I = I; };
  const dying: Dying[] = [], burning: Burning[] = [], shocks: Shock[] = []; let lost: { pos: Vector3; acc: number } | null = null, ember = 0, wisp = 0, glint = 0, brandI = 0;

  // ---- recipes
  const dust = (p: Vector3, r: number, n: number, al: number, v: number, gy: number, life = 1) => pts.spray(P.Puff, { n, at: p, r, ry: 0.05, cone: 1, v: [v * 0.3, v], up: 0.25, life: [0.5 * life, 1.1 * life], s0: [0.1, 0.2], s1: [0.35, 0.8], g: -0.15, drag: 3.2, c: DUST, a: al, x: 0.5, gy });
  const sparks = (p: Vector3, dir: Vector3, n: number, v: number, c: C3, gy: number, life = 0.28) => pts.spray(P.Spark, { n, at: p, dir, cone: 0.85, v: [v * 0.25, v], up: 0.8, life: [life * 0.35, life], s0: [0.004, 0.009], g: 9, drag: 1.2, c, x: 1.6, gy });
  const liquid = (p: Vector3, dir: Vector3, n: number, v: number, c: C3, gy: number, k = 1) => pts.spray(P.Drop, { n, at: p, r: 0.03, dir, cone: 0.55, v: [v * 0.2, v], up: 1.1, life: [0.3, 0.75], s0: [0.008 * k, 0.026 * k], s1: [0.006 * k, 0.018 * k], g: 10, drag: 0.7, c, a: 0.96, x: 0.9, gy });
  const ash = (p: Vector3, dir: Vector3, n: number, v: number, r: number, gy: number) => pts.spray(P.Ash, { n, at: p, r, ry: r, dir, cone: 0.9, v: [v * 0.2, v], up: 0.4, life: [0.5, 1.3], s0: [0.008, 0.022], s1: [0.004, 0.012], g: 0.7, drag: 3, c: ASH, x: 0, gy });
  const chips = (p: Vector3, r: number, n: number, v: number, up: number, gy: number, c = CHIP) => pts.spray(P.Chip, { n, at: p, r, ry: 0.05, dir: UP, cone: 1, v: [v * 0.3, v], up, life: [0.6, 1.4], s0: [0.012, 0.045], g: 10, drag: 0.4, c, gy });
  const flames = (p: Vector3, r: number, n: number, s: number, over: number, al = 1) => pts.spray(P.Flame, { n, at: p, r, ry: 0.04, cone: 1, v: [0, 0.4], up: 0.9, life: [0.35, 0.75], s0: [s * 0.45, s * 0.8], s1: [s * 0.7, s * 1.25], g: -1.2, drag: 1.5, c: [1, 1, 1], a: al, over });
  const cinders = (p: Vector3, r: number, n: number, v: number, up: number, gy: number, life = 1.3) => pts.spray(P.Spark, { n, at: p, r, ry: 0.1, dir: UP, cone: 1, v: [v * 0.2, v], up, life: [life * 0.4, life], s0: [0.006, 0.014], g: 2.5, drag: 1.3, c: EMBER, x: 0.35, gy });

  const hit = (h: HitInfo) => {
    const p = h.pos, me = h.target === game.player, k = (h.heavy ? 1.5 : 1) * (h.killed ? 1.7 : 1), gy = floor(h.target.pos); d.copy(h.dir).normalize(); b.copy(d).multiplyScalar(-0.5).add(UP.clone().multiplyScalar(0.35)).normalize(); const s = h.surface;
    if (h.kind === 'fire' || (h.attacker as { rage?: boolean }).rage) { flames(p, 0.12, 5, 0.22, 0.05); cinders(p, 0.1, 14, 4, 1, gy, 0.6); flash(p, 0xff4a1c, 16, 6, 0.3); }
    if (h.blocked || s === 'metal' || s === 'bronze' || s === 'stone') {
      sparks(p, b, (h.blocked ? 20 : 16) * k, 7.5, s === 'bronze' ? [15, 10.5, 5.5] : SPARK, gy); sparks(p, d, 7 * k, 5, SPARK, gy, 0.18); pts.one(P.Glow, p.x, p.y, p.z, 0, 0, 0, 0, 0.09, 0.28 * k, 0.42 * k, 0, 1, 5, 4.6, 3.7, 1, 0, -1e3); pts.spray(P.Puff, { n: 3, at: p, r: 0.05, dir: b, cone: 0.7, v: [0.4, 1.4], life: [0.3, 0.6], s0: [0.05, 0.09], s1: [0.2, 0.36], drag: 4, c: DUST, a: 0.3, gy }); if (s === 'stone') chips(p, 0.05, 6 * k, 2.4, 0.8, gy); if (!me && !h.blocked && h.target.name !== 'Ormund') liquid(p, d, 6, 3.5, WATER, gy);
    } else if (s === 'wood') { chips(p, 0.05, 9 * k, 3, 0.8, gy, [0.16, 0.13, 0.1]); pts.spray(P.Puff, { n: 3, at: p, r: 0.04, dir: b, cone: 0.7, v: [0.4, 1.2], life: [0.3, 0.7], s0: [0.05, 0.1], s1: [0.22, 0.4], drag: 4, c: DUST, a: 0.35, gy }); }
    else { // bodies hold black seawater and ash; the living bleed almost as dark
      const c = me ? BLOOD : WATER, wet = s === 'cloth' ? 0.6 : 1; liquid(p, d, 26 * k * wet, 5.6, c, gy, h.heavy ? 1.25 : 1); liquid(p, b, 7 * k * wet, 2.4, c, gy);
      pts.spray(P.Puff, { n: Math.round((me ? 4 : 7) * k), at: p, r: 0.06, dir: d, cone: 0.55, v: [0.9, 3.6], life: [0.26, 0.6], s0: [0.09, 0.15], s1: [0.3, 0.6], drag: 5, c: me ? [0.8, 0.66, 0.62] : [2, 2.08, 2.12], a: me ? 0.5 : 0.8, x: 1, gy }); ash(p, d, (me ? 5 : 16) * k, 4.2, 0.06, gy);
      if (!me) { pts.one(P.Glow, p.x, p.y, p.z, d.x * 1.5, d.y * 1.5, d.z * 1.5, 0, 0.1, 0.16 * k, 0.34 * k, 0, 1, 0.9, 0.95, 1, 1, 0, -1e3); pts.spray(P.Spark, { n: 5 * k, at: p, dir: d, cone: 0.4, v: [3, 7], life: [0.07, 0.15], s0: [0.006, 0.011], g: 4, drag: 2, c: [1.6, 1.7, 1.8], x: 1.4, gy }); }
      a.copy(h.target.pos).addScaledVector(d, 0.5 + R() * 0.4); a.y = floor(a); dec.add(D.Splat, a, (0.28 + R() * 0.16) * Math.sqrt(k), 16, c[0] * 0.5, c[1] * 0.5, c[2] * 0.5, 0.86, 0.16); if (h.killed) { a.copy(h.target.pos).addScaledVector(d, 1.1); a.y = floor(a); dec.add(D.Splat, a, 0.7, 18, c[0] * 0.5, c[1] * 0.5, c[2] * 0.5, 0.86, 0.22); }
    }
  };
  const impact = (e: { who: Actor; pos: Vector3; radius: number; kind: string }) => {
    const p = e.pos, r = e.radius, gy = p.y, wet = wetAt(p); a.copy(p); a.y += 0.08;
    if (e.kind === 'slam' || e.kind === 'stomp') {
      const s = e.kind === 'slam' ? 1 : 0.7, n = Math.round(16 + r * 8); for (let i = 0; i < n; i++) { const A = ((i + R()) / n) * 6.283, v = (2.6 + R() * 1.4) * r * 0.9; pts.one(P.Puff, p.x + Math.cos(A) * r * 0.18, gy + 0.1, p.z + Math.sin(A) * r * 0.18, Math.cos(A) * v, 0.5 + R() * 0.7, Math.sin(A) * v, 0, 0.8 + R() * 0.7, 0.16, (0.5 + R() * 0.45) * s, -0.1, 3.1, DUST[0], DUST[1], DUST[2], 0.6 * s, R() - 0.5, gy); }
      pts.spray(P.Puff, { n: 7, at: a, r: r * 0.25, dir: UP, cone: 0.5, v: [1, 3.4 * s], life: [0.8, 1.6], s0: [0.2, 0.35], s1: [0.6, 1.2], drag: 2.6, c: DUST, a: 0.5, x: 0.6, gy }); chips(a, r * 0.35, 34 * s, 4.2, 2.4, gy); dec.add(D.Crack, p, r * (e.kind === 'slam' ? 0.95 : 0.8), 14, e.who.rage ? 1 : 0); if (wet || e.kind === 'slam') { liquid(a, UP, 40 * s, 5.5, [0.35, 0.4, 0.42], gy, 1.1); dec.add(D.Ripple, p, r * 1.6, 0.9, 1); dec.add(D.Ripple, p, r * 1.25, 1.1, 0.7, 0, 0, 0, 0.18); }
    } else if (e.kind === 'toll') { if (r > 0.5) { const n = Math.round(20 + r * 7); for (let i = 0; i < n; i++) { const A = ((i + R()) / n) * 6.283; pts.one(P.Puff, p.x + Math.cos(A) * 0.7, gy + 0.12 + R() * 0.4, p.z + Math.sin(A) * 0.7, Math.cos(A) * r * 2.7, 0.15, Math.sin(A) * r * 2.7, 0, 0.7 + R() * 0.5, 0.2, 0.75, 0, 2.6, MIST[0], MIST[1], MIST[2], 0.42, R() - 0.5, gy); } } dec.add(D.Press, p, Math.max(r, 2.4), 0.55, 0.95); dec.add(D.Ripple, p, Math.max(r, 2.4) * 1.3, 1, 1); }
    else if (e.kind === 'fire') { flames(a, r * 0.75, Math.round(14 + r * 9), 0.62, 0.12); pts.spray(P.Glow, { n: 1, at: a, life: [0.22, 0.22], s0: [r * 0.9, r * 0.9], s1: [r * 1.3, r * 1.3], c: [9, 1.4, 0.2] }); cinders(a, r * 0.5, 60, 5.5, 2.4, gy, 1.5); pts.spray(P.Puff, { n: 8, at: a, r: r * 0.6, dir: UP, cone: 0.6, v: [0.6, 1.8], wait: 0.12, life: [0.9, 1.8], s0: [0.25, 0.4], s1: [0.8, 1.3], g: -0.5, drag: 1.8, c: [0.28, 0.27, 0.27], a: 0.5, x: 0.5, gy }); dec.add(D.Scorch, p, r, 12); b.copy(p).setY(gy + 0.9); flash(b, 0xff4a1c, 60, 5 + r * 3, 0.55); }
    else { flames(a, r * 0.55, 9, 0.42, 0.06); cinders(a, 0.1, 30, 4.5, 1.8, gy, 0.9); chips(a, 0.1, 8, 2.6, 1.6, gy); dust(a, r * 0.4, 6, 0.4, 2, gy); dec.add(D.Scorch, p, r, 9); b.copy(p).setY(gy + 0.6); flash(b, 0xff4a1c, 24, 6, 0.4); }
  };
  const on = <K extends Parameters<typeof bus.on>[0]>(k: K, f: Parameters<typeof bus.on<K>>[1]) => { off.push(bus.on(k, f)); };
  on('hit', hit); on('impact', impact);
  on('wave', e => { const life = (e.maxR - e.r0) / e.speed; dec.add(D.Wave, e.pos, e.maxR + e.width, life, e.r0, e.speed, e.width, e.fire ? 1 : 0, 0, UP, 0.6); rings.add(e.pos, e.r0, e.speed, life, e.width, e.fire); shocks.push({ pos: e.pos.clone(), r: e.r0, speed: e.speed, maxR: e.maxR, w: e.width, fire: e.fire, acc: 0 }); });
  on('fall', e => {
    dec.add(D.Warn, e.pos, e.radius, e.delay); const H = 15, sx = (R() - 0.5) * 5, sz = (R() - 0.5) * 5, T = Math.min(e.delay, 1.15), w = e.delay - T, v = 1 / T, p = e.pos, D0 = 0.2, q = D0 / (1 - Math.exp(-D0 * T)); // the drag term is undone so that it lands on the beat
    pts.one(P.Glow, p.x + sx, p.y + H, p.z + sz, -sx * q, -H * q, -sz * q, w, T, 0.55, 0.75, 0, D0, 26, 3.6, 0.5, 1, 0, -1e3); pts.one(P.Spark, p.x + sx, p.y + H, p.z + sz, -sx * q, -H * q, -sz * q, w, T * 1.02, 0.07, 0.09, 0, D0, 60, 16, 4, 1, 0.5, -1e3);
    for (let i = 0; i < 26; i++) { const u = i / 26, x = p.x + sx * (1 - u), y = p.y + H * (1 - u), z = p.z + sz * (1 - u); pts.one(P.Spark, x, y, z, (R() - 0.5) * 1.2, 0.6 - R(), (R() - 0.5) * 1.2, w + u * T, 0.35 + R() * 0.5, 0.008, 0.012, 1.5, 1.5, EMBER[0], EMBER[1], EMBER[2], 1, 0.4, p.y); if (i % 3 === 0) pts.one(P.Puff, x, y, z, 0, 0.3, 0, w + u * T, 0.9 + R() * 0.5, 0.1, 0.42, -0.2, 1, 0.3, 0.28, 0.28, 0.4, 0.4, p.y); } void v;
  });
  on('burn', e => { dec.add(D.Burn, e.pos, e.radius, e.life); burning.push({ pos: e.pos.clone(), r: e.radius, t: 0, life: e.life, acc: 0 }); });
  const splash = (p: Vector3, k: number) => { dec.add(D.Ripple, p, 0.32 + 0.4 * k, 0.75 + 0.3 * k, 0.55 + 0.4 * k); a.copy(p); a.y += 0.03; liquid(a, UP, 4 + 14 * k, 1.3 + 1.7 * k, [0.3, 0.34, 0.36], p.y, 0.7); if (k > 0.5) pts.spray(P.Puff, { n: 3, at: a, r: 0.12, dir: UP, cone: 0.8, v: [0.2, 0.9], life: [0.35, 0.7], s0: [0.06, 0.1], s1: [0.22, 0.4], drag: 3, c: MIST, a: 0.28, gy: p.y }); };
  on('step', e => { const k = Math.min(1, e.speed / 5.2) * e.who.scale; if (distXZ(e.pos, game.cam.cam.position) > 26) return; if (e.surface === 'wet') splash(e.pos, k * 0.7); else if (e.speed > 2.4) dust(e.pos, 0.06, e.who.scale > 1.3 ? 5 : 2, 0.16 * k, 0.7, e.pos.y, 0.8); });
  on('roll', e => { if (wetAt(e.pos)) { splash(e.pos, 1); a.copy(e.pos).addScaledVector(e.who.forward, 0.7); splash(a, 0.8); } else dust(e.pos, 0.25, 8, 0.3, 1.5, e.pos.y); });
  on('thud', e => { if (wetAt(e.pos)) splash(e.pos, e.heavy ? 1.6 : 1); dust(e.pos, 0.35, e.heavy ? 12 : 7, 0.34, 1.6, e.pos.y, 1.3); });
  on('clang', e => { sparks(e.pos, e.normal, e.heavy ? 26 : 15, 6, SPARK, floor(e.pos), 0.32); a.copy(e.pos).addScaledVector(e.normal, 0.03); pts.one(P.Glow, a.x, a.y, a.z, 0, 0, 0, 0, 0.08, 0.2, 0.3, 0, 1, 4, 3.6, 2.8, 1, 0, -1e3); chips(a, 0.03, e.heavy ? 8 : 4, 2, 0.6, floor(e.pos)); dust(a, 0.04, 3, 0.35, 0.9, -1e3); dec.add(D.Scratch, e.pos, e.heavy ? 0.34 : 0.22, 12, 0, 0, 0, 0, 0, e.normal, 0.12); });
  on('guardBreak', e => { a.copy(e.pos); if (a.y - e.who.pos.y < 0.5) a.y += 1.1; sparks(a, UP, 30, 6, SPARK, e.who.pos.y, 0.4); pts.one(P.Glow, a.x, a.y, a.z, 0, 0, 0, 0, 0.14, 0.4, 0.7, 0, 1, 5, 4.6, 3.8, 1, 0, -1e3); dust(a, 0.2, 7, 0.4, 2, e.who.pos.y); });
  on('exhausted', e => { e.who.bonePos('head', a).addScaledVector(e.who.forward, 0.14); pts.spray(P.Puff, { n: 5, at: a, r: 0.03, dir: e.who.forward, cone: 0.35, v: [0.4, 1], life: [0.5, 0.9], s0: [0.03, 0.05], s1: [0.14, 0.24], drag: 2.6, c: MIST, a: 0.3, over: 0.35 }); });
  on('drinkDone', e => { a.copy(e.who.pos); a.y += 0.9; pts.spray(P.Puff, { n: 12, at: a, r: 0.35, ry: 0.7, dir: UP, cone: 0.4, v: [0.2, 0.7], life: [0.7, 1.3], s0: [0.12, 0.2], s1: [0.3, 0.5], g: -0.4, drag: 1.5, c: [1.5, 1.5, 1.4], a: 0.26, over: 0.25 }); pts.spray(P.Soul, { n: 22, at: a, r: 0.4, ry: 0.8, dir: UP, cone: 0.3, v: [0.2, 0.9], life: [0.6, 1.3], s0: [0.008, 0.016], c: PALE, over: 0.3, drag: 1 }); });
  on('checkpoint', () => { const p = world.anchors.vigil.pos; a.copy(p); a.y += 1.7; flash(a, 0xffe9b8, 60, 13, 1.6); pts.spray(P.Glow, { n: 1, at: a, life: [0.9, 0.9], s0: [0.5, 0.5], s1: [1.5, 1.5], c: [6, 5.2, 3.6] }); pts.spray(P.Soul, { n: 70, at: a, r: 0.12, cone: 1, dir: UP, v: [0.6, 2.6], up: 0.3, life: [1.2, 2.8], s0: [0.008, 0.02], c: [5, 4.4, 3], drag: 1.6, g: -0.15, over: 0.4 }); a.copy(p); dec.add(D.Press, a, 5, 1.3, 0.6); });
  on('toll', e => { const p = a.copy(e.pos); p.y = floor(e.who.pos); dec.add(D.Press, p, 5 + 6 * e.strength, 1.1, 0.5 + 0.4 * e.strength); dec.add(D.Ripple, p, 4 + 5 * e.strength, 1.5, 0.8); });
  on('death', e => { const om = e.who.name === 'Ormund' || e.who.scale > 1.6; if (e.who !== game.player) dying.push({ who: e.who, t: 0, from: om ? 5.4 : 3.1, dur: om ? 3.4 : 2.2, acc: 0 }); });
  on('obols', e => { if (!e.pos) return; a.copy(e.pos); a.y += 0.35; const n = 14 + Math.min(40, e.amount * 0.12); pts.spray(P.Soul, { n, at: a, r: 0.4, ry: 0.25, dir: UP, cone: 0.8, v: [0.4, 1.7], life: [0.9, 1.7], s0: [0.012, 0.026], c: [5, 4.8, 4], x: 1, drag: 1.6, over: 0.35 }); });
  on('obolsLost', e => { lost = { pos: e.pos.clone(), acc: 0 }; }); on('obolsRecovered', () => { if (lost) { a.copy(lost.pos); a.y += 0.5; pts.spray(P.Soul, { n: 60, at: a, r: 0.4, ry: 0.6, dir: UP, cone: 1, v: [0.5, 2.2], life: [0.8, 1.6], s0: [0.012, 0.028], c: [5, 4.8, 4], x: 1, drag: 1.6 }); } lost = null; });
  on('fog', e => { const p = world.anchors.fogGate.pos; if (e.phase !== 'enter') return; a.copy(p); a.y += 1.2; pts.spray(P.Puff, { n: 26, at: a, r: 0.9, ry: 1.1, cone: 1, v: [0.2, 0.9], life: [1, 2], s0: [0.25, 0.4], s1: [0.7, 1.2], drag: 1.6, c: MIST, a: 0.4, over: 1, x: 0.5 }); });
  const clear = () => { pts.clear(); dec.ring.clear(); rings.ring.clear(); dying.length = burning.length = shocks.length = 0; for (const f of flashes) f.t = f.life; for (const t of trails) { t.n = 0; t.stop(); } }; on('respawn', clear); on('state', e => { if (e.to === 'title') { clear(); lost = null; } });

  // ---- weapons
  const swing = (w: Actor, dt: number) => {
    const r = w.atk; let win = null; if (r && w.alive) for (const x of r.def.active) if (r.t >= x.t0 - 0.035 && r.t <= x.t1 + 0.03) win = x; let tr = trails.find(t => t.owner === w); if (!win) { tr?.stop(); return; }
    const vol = win.vol?.[0] ?? w.weaponVolumes()[0]; if (!vol) return; const hot = r!.def.kind === 'fire' || !!w.rage, big = vol.r > 0.12, x = w.attachTransform(vol.at), s = w.volScale; b.fromArray(vol.b).multiplyScalar(s).applyQuaternion(x.q).add(x.p); a.fromArray(vol.a).multiplyScalar(s).applyQuaternion(x.q).add(x.p); d.subVectors(b, a); const L = d.length() || 1; d.multiplyScalar((vol.r * s) / L); a.sub(d.multiplyScalar(big ? 1 : 0.2)); b.add(d);
    if (!tr) { tr = trails.find(t => !t.owner) ?? trails[0]; tr.n = 0; } tr.start(w, hot); tr.push(a, b, dt); if (!hot) return; brandI = 1; brand.pos.copy(b);
    const k = Math.min(1, tr.speed / 14); pts.spray(P.Flame, { n: 1 + Math.round(2 * k), at: b, r: vol.r * 0.7, life: [0.18, 0.42], s0: [0.12, 0.24], s1: [0.2, 0.34], cone: 1, v: [0, 0.6], up: 0.5, drag: 2, c: [1, 1, 1], a: 0.9 }); pts.spray(P.Spark, { n: 1 + Math.round(4 * k), at: b, r: vol.r, cone: 1, v: [0.5, 2.6], life: [0.3, 0.9], s0: [0.005, 0.012], g: 3, drag: 1.4, c: EMBER, x: 0.5, gy: w.pos.y });
  };

  return {
    clear, dispose() { off.forEach(f => f()); root.removeFromParent(); },
    update(dt: number) {
      const T = (clock.value += dt), cam = game.cam.cam.position, me = game.player; if (dt > 0) {
        for (const f of flashes) { f.t += dt; const k = Math.max(0, 1 - f.t / f.life); f.h.intensity = f.I * k * k; }
        brandI = damp(brandI, 0, 12, dt); swing(me, dt); for (const f of game.foes) swing(f, dt); brand.intensity = brandI > 0.03 ? 13 * brandI : 0;
        for (let i = shocks.length - 1; i >= 0; i--) { const s = shocks[i]; s.r += s.speed * dt; if (s.r >= s.maxR) { shocks.splice(i, 1); continue; } s.acc += dt * Math.min(330, s.r * 34); const f = s.r + s.w * 0.3; while (s.acc > 1) { s.acc--; const A = R() * 6.283, c = Math.cos(A), n = Math.sin(A), x = s.pos.x + c * f, z = s.pos.z + n * f, y = s.pos.y, v = s.speed * (0.45 + 0.4 * R());
          if (s.fire) { if (R() < 0.14) pts.one(P.Flame, x, y, z, c * v * 0.5, 0.6, n * v * 0.5, 0, 0.3 + R() * 0.3, 0.16, 0.34, -1, 2, 1, 1, 1, 0.9, 0, -1e3); else pts.one(P.Spark, x, y + 0.1, z, c * v, 1.4 + R() * 2.4, n * v, 0, 0.35 + R() * 0.7, 0.007, 0.014, 5, 1, EMBER[0], EMBER[1], EMBER[2], 1, 0.3, y); }
          else if (R() < 0.16) pts.one(P.Puff, x, y + 0.12, z, c * v * 0.8, 0.5 + R() * 0.6, n * v * 0.8, 0, 0.45 + R() * 0.45, 0.14, 0.5, 0, 2.2, MIST[0], MIST[1], MIST[2], 0.42, R() - 0.5, y); else pts.one(P.Drop, x, y + 0.08, z, c * v, 1.6 + R() * 2.2, n * v, 0, 0.35 + R() * 0.35, 0.012, 0.02, 10, 0.6, 0.5, 0.55, 0.58, 0.95, 0.5, y); } }
        let hd = 1e9, ho: Burning | null = null; for (let i = burning.length - 1; i >= 0; i--) { const f = burning[i]; f.t += dt; if (f.t > f.life) { burning.splice(i, 1); continue; } const q = distXZ(f.pos, me.pos); if (q < hd) { hd = q; ho = f; } const k = Math.min(1, (f.life - f.t) / 0.7); f.acc += dt * f.r * f.r * 26 * k; while (f.acc > 1) { f.acc--; const A = R() * 6.283, r = f.r * (R() < 0.45 ? 0.9 + R() * 0.06 : Math.sqrt(R()) * 0.88), x = f.pos.x + Math.cos(A) * r, z = f.pos.z + Math.sin(A) * r; if (R() < 0.7) pts.one(P.Flame, x, f.pos.y - 0.03, z, 0, 0.35, 0, 0, 0.5 + R() * 0.55, 0.2 + R() * 0.12, 0.3 + R() * 0.26, -0.6, 1.5, 1, 1, 1, 1, 0, -1e3); else if (R() < 0.75) pts.one(P.Spark, x, f.pos.y + 0.1, z, (R() - 0.5) * 0.7, 1 + R() * 1.6, (R() - 0.5) * 0.7, 0, 0.6 + R() * 0.9, 0.005, 0.01, -0.4, 1, EMBER[0], EMBER[1], EMBER[2], 1, 0.3, f.pos.y); else pts.one(P.Puff, x, f.pos.y + 0.5, z, 0, 0.8, 0, 0, 1.2 + R(), 0.16, 0.6, -0.3, 1, 0.22, 0.22, 0.23, 0.3, 0.4, f.pos.y); } }
        if (ho) { hearth.pos.copy(ho.pos); hearth.pos.y += 0.5; } hearth.intensity = damp(hearth.intensity, ho ? 9 * ho.r * Math.min(1, (ho.life - ho.t) / 0.8) : 0, 8, dt);
        for (let i = dying.length - 1; i >= 0; i--) { const q = dying[i]; q.t += dt; const u = q.t - q.from; if (u > q.dur || q.who.alive) { dying.splice(i, 1); continue; } if (u < 0) continue; q.acc += dt * 130 * q.who.scale * Math.sin(Math.PI * Math.min(1, u / q.dur + 0.12)); while (q.acc > 1) { q.acc--; const B = q.who.anim.rig, bone = Math.floor(R() * B.nb); B.pos(bone, a).multiplyScalar(q.who.scale).applyAxisAngle(UP, q.who.yaw).add(q.who.pos); const s = 0.13 * q.who.scale; a.x += (R() - 0.5) * s * 2; a.y += R() * s; a.z += (R() - 0.5) * s * 2; const w = R(); if (w < 0.6) pts.one(P.Ash, a.x, a.y, a.z, (R() - 0.5) * 0.4 + 0.12, 0.25 + R() * 0.6, (R() - 0.5) * 0.4 - 0.25, 0, 1.2 + R() * 1.6, 0.016, 0.009, -0.25, 1, 1.9, 1.95, 2, 1, 0, -1e3); else if (w < 0.86) pts.one(P.Soul, a.x, a.y, a.z, 0, 0.3 + R() * 0.5, -0.1, 0, 1.4 + R() * 1.4, 0.009, 0.013, -0.15, 1, PALE[0], PALE[1], PALE[2], 1, 0, -1e3); else pts.one(P.Puff, a.x, a.y, a.z, 0, 0.3, -0.1, 0, 0.9 + R() * 0.8, 0.12, 0.45, -0.15, 1, 1.5, 1.56, 1.6, 0.42, 0.4, q.who.pos.y); } }
        if (lost) { const p = lost.pos; lost.acc += dt * 13; while (lost.acc > 1) { lost.acc--; const A = R() * 6.283, r = 0.36 * Math.sqrt(R()); pts.one(P.Soul, p.x + Math.cos(A) * r, p.y + 0.05, p.z + Math.sin(A) * r, 0, 0.28 + R() * 0.4, 0, 0, 1.6 + R() * 1.6, 0.012, 0.02, -0.06, 0.5, 4.6, 4.5, 3.9, 1, 0, -1e3); if (R() < 0.3) pts.one(P.Glow, p.x, p.y + 0.3 + R() * 0.12, p.z, 0, 0.1, 0, 0, 1.1, 0.62, 0.9, 0, 1, 1.5, 1.5, 1.32, 0.75, 0, -1e3); } grave.pos.copy(p); grave.pos.y += 0.55; } grave.intensity = damp(grave.intensity, lost ? 4.5 : 0, 3, dt);
        // what lies there to be taken catches the light now and then
        glint -= dt; if (glint <= 0) { glint = 0.55; for (const i of game.interactables) if ((i.id === 'greatsword' || i.id === 'pike') && i.enabled() && i.pos.distanceTo(cam) < 32) { const x = i.pos.x + (R() - 0.5) * 0.5, y = i.pos.y + 0.25 + R() * 0.9, z = i.pos.z + (R() - 0.5) * 0.3; pts.one(P.Glow, x, y, z, 0, 0, 0, 0, 0.7, 0.05, 0.2, 0, 1, 7, 6.8, 6, 1, 0, -1e3); pts.one(P.Soul, x, y, z, 0, 0.14, 0, 0, 2, 0.01, 0.014, 0, 1, PALE[0], PALE[1], PALE[2], 1, 0, -1e3); } }
        // slow wisps along the ground ahead
        wisp -= dt; if (wisp <= 0) { wisp = 0.3; const A = game.cam.yaw + (R() - 0.5) * 2.2, r = 3 + R() * 12; a.set(cam.x + Math.sin(A) * r, me.pos.y + 0.6, cam.z + Math.cos(A) * r); if (game.phys.ground(a.x, a.y, a.z, g, 3)) pts.one(P.Puff, a.x, g.y + 0.12, a.z, 0.1, 0.02, -0.3, 0, 5 + R() * 3, 0.5, 1.5 + R(), 0, 0.2, MIST[0], MIST[1], MIST[2], 0.1, (R() - 0.5) * 0.15, g.y); }
        const hot = pipe.mood === 'boss2' ? 1 : 0; ember = damp(ember, hot, 1.2, dt); air.ember.value = ember; pts.to.value.copy(me.pos); pts.to.value.y += 1.05 * me.scale;
      }
      for (const t of trails) t.update(); pts.flush(); dec.ring.flush(); rings.ring.flush(); void T;
    },
  };
}
