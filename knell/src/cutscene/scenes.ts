import { Vector3 } from 'three';
import type { Flow } from '../game/flow';
import type { Scene } from './director';
import { yawVec } from '../core/math';

const at = (o: Vector3, x: number, y: number, z: number) => new Vector3(o.x + x, o.y + y, o.z + z);
/** how far getting up carries the body: the player lies this far behind the spot where play begins */
const RISE = 1.316;
/** Who rang the bell, who stopped, and who it was never rung for. Ends on the player's own feet. */
export function opening(f: Flow): Scene {
  const { game: g, world: w } = f.k, A = w.anchors, p = g.player, boss = f.boss; const wake = A.wake.pos, ar = w.arena.center; p.teleport(at(wake, 0, 0, -RISE), A.wake.yaw); p.setState('cine'); p.control = false; p.anim.play({ clip: 'lay_idle', warp: [[0, 0.02], [60, 0.03]] }, 0.001); p.anim.offIKTarget = 0;
  let up = false; const rise = () => { if (up) return; up = true; p.anim.play({ clip: 'lay_idle', warp: [[0, 0.03], [1.2, 0.3], [2.2, 0.8], [3.2, 1.3], [3.8, 1.56]], blendIn: 0.3 }); };
  return {
    release: 2.2, letterbox: true,
    shots: [
      { dur: 8.5, dip: 1.6, sway: 0.003, from: { p: [-2.6, 1.2, 12], at: [0.6, 12, 90], fov: 34 }, to: { p: [-1.8, 2.6, 17], at: [0.3, 17, 110], fov: 30 } },
      { dur: 7.5, dip: 0.5, from: { p: at(A.greatsword.pos, 4.6, 0.35, -4.9), at: at(A.greatsword.pos, -0.8, 1.1, 1.2), fov: 38 }, to: { p: at(A.greatsword.pos, 3.4, 0.55, -5.2), at: at(A.greatsword.pos, -0.5, 1.5, 1.6), fov: 34 } },
      { dur: 7.5, dip: 0.5, from: { p: at(A.d1.pos, 3.2, 1.0, -9), at: at(A.d1.pos, -1.5, 3.4, 6), fov: 38 }, to: { p: at(A.d1.pos, 1.6, 2.2, -8), at: at(A.d1.pos, -1.5, 3.8, 6), fov: 36 } },
      { dur: 8.5, dip: 0.6, from: { p: at(ar, 5.5, 0.5, 1.5), at: at(boss.pos, 0.2, 2.4, 0), fov: 34 }, to: { p: at(ar, 3.4, 0.9, 3.6), at: at(boss.pos, 0.1, 3.2, 0), fov: 30 }, tick: u => { boss.cineGlow = 0.08 + 0.5 * u * u; } },
      // low behind the head, looking out: the body is a dark shape against the light it has to walk into
      { dur: 4.6, dip: 0.9, on: () => { boss.cineGlow = 0.1; }, from: { p: at(wake, -1.35, 0.2, -2.75), at: at(wake, 0.1, 0.42, -0.6), fov: 34 }, to: { p: at(wake, -1.15, 0.24, -2.85), at: at(wake, 0.12, 0.46, -0.6), fov: 33 } },
      { dur: 5.2, on: rise, ease: 1, from: { p: at(wake, -1.15, 0.24, -2.85), at: at(wake, 0.12, 0.46, -0.6), fov: 33 }, to: { p: at(wake, -0.55, 1.5, -2.95), at: at(wake, 0.05, 1.3, 2.4), fov: 46 } },
    ],
    voice: [{ t: 1.6, id: 'nar_1' }, { t: 9.2, id: 'nar_2' }, { t: 16.8, id: 'nar_3' }, { t: 24.4, id: 'nar_4' }, { t: 32.6, id: 'nar_5' }, { t: 37.4, id: 'nar_6' }],
    end: skipped => { boss.cineGlow = 0.1; if (skipped) { p.anim.act = null; p.anim.inert.reset(); p.teleport(wake, A.wake.yaw); } else p.anim.stop(0.35); p.anim.offIKTarget = p.anim.grip?.off !== undefined ? 1 : 0; g.cam.snap(A.wake.yaw); f.begin(); },
  };
}
/** He hears you before he sees you: the bell turns first, then the man under it. */
export function bossIntro(f: Flow): Scene {
  const { game: g, world: w, audio } = f.k, A = w.anchors, b = f.boss, p = g.player; const B = A.bossSpawn.pos, head = () => b.bonePos('head'); const inP = A.fogInside.pos; const fwd = yawVec(b.homeYaw);
  b.reset(); b.setState('cine'); b.yaw = b.homeYaw + Math.PI; b.teleport(B, b.yaw);
  const toll = (k: number) => { b.bm.toll(k); g.bus.emit('toll', { who: b, pos: head(), strength: k }); g.bus.emit('shake', { amount: 0.25 * k, pos: B }); };
  return {
    release: 1.1, letterbox: true,
    shots: [
      { dur: 4.2, dip: 0.35, from: { p: at(inP, 0.62, 1.5, -3.3), at: at(B, 1.2, 2.4, 0), fov: 38 }, to: { p: at(inP, 0.78, 1.55, -2.7), at: at(B, 1.6, 2.9, 0), fov: 33 } },
      { dur: 4.6, from: { p: at(B, -2.6, 1.2, -4.6), at: at(B, 0, 3.7, 0), fov: 34 }, to: { p: at(B, -1.7, 1.6, -4.4), at: at(B, 0, 4.0, 0), fov: 30 }, on: () => { b.anim.play({ clip: 'turn_l180', warp: [[0, 0.05], [1.2, 0.9], [2.6, 2.0], [3.2, 2.45]], blendIn: 0.4, rm: 0 }); }, tick: u => { b.cineGlow = 0.1 + 0.55 * u; } },
      { dur: 4.4, ease: 1, on: () => { b.anim.stop(0.4); b.yaw = b.homeYaw; b.anim.play({ clip: 'power_burst', warp: [[0, 0.1], [0.9, 0.85], [2.6, 1.45], [3.2, 2.0], [4.4, 3.2]], blendIn: 0.35 }); b.anim.offIKTarget = 0; }, from: { p: at(B, fwd.x * 7 + 2.2, 0.5, fwd.z * 7), at: at(B, 0, 2.6, 0), fov: 46 }, to: { p: at(B, fwd.x * 9 + 1.0, 0.7, fwd.z * 9), at: at(B, 0, 2.9, 0), fov: 42 }, tick: u => { b.cineGlow = 0.65 + 0.35 * Math.sin(u * Math.PI); } },
      { dur: 2.4, ease: 1, on: () => { b.anim.stop(0.5); b.anim.offIKTarget = 1; b.cineGlow = 0.16; }, from: { p: at(inP, 0.95, 1.25, -2.7), at: at(B, 1.5, 2.6, 0), fov: 36 }, to: { p: at(inP, 0.45, 1.95, -3.9), at: at(B, 0.2, 2.2, 0), fov: 50 } },
    ],
    cues: [{ t: 0.6, f: () => toll(0.35) }, { t: 4.5, f: () => toll(0.5) }, { t: 9.7, f: () => { toll(1); audio?.music('boss1', 0.4); } }],
    voice: [{ t: 1.4, id: 'or_intro_1', pos: head }, { t: 5.6, id: 'or_intro_2', pos: head }, { t: 10.2, id: 'or_intro_3', pos: head }],
    end: () => { void p; b.anim.stop(0.01); b.anim.offIKTarget = 1; b.teleport(B, b.homeYaw); f.engage(); },
  };
}
/** The bell rings for everyone it was kept from. */
export function ending(f: Flow): Scene {
  const { game: g, world: w, audio } = f.k, ar = w.arena.center, A = w.anchors, p = g.player; p.teleport(at(ar, 0, 0, -5), 0); p.setState('cine'); p.anim.act = null; const bell = (k: number) => { g.bus.emit('toll', { who: f.boss, pos: at(ar, 0, 22, 26), strength: k }); g.bus.emit('shake', { amount: 0.2 * k }); };
  return {
    release: 0.01, letterbox: true,
    shots: [
      { dur: 7.5, dip: 1.2, from: { p: at(ar, -2.6, 1.2, -9.5), at: at(ar, 0.2, 5, 8), fov: 38 }, to: { p: at(ar, -1.6, 1.0, -8.6), at: at(ar, 0.1, 15, 20), fov: 34 } },
      { dur: 7.5, dip: 0.5, from: { p: at(A.b2.pos, -3, 1.0, -8), at: at(A.b2.pos, -2, 5, 20), fov: 36 }, to: { p: at(A.b2.pos, -3, 2.2, -10), at: at(A.b2.pos, -2, 9, 30), fov: 32 } },
      { dur: 8, dip: 0.5, from: { p: at(A.vigil.pos, -3.0, 0.9, -5.4), at: at(A.vigil.pos, -0.8, 2.4, 6), fov: 34 }, to: { p: at(A.vigil.pos, -2.6, 1.1, -6.4), at: at(A.vigil.pos, -0.8, 3.4, 8), fov: 32 }, tick: u => { f.k.pipe.fx.fade = Math.max(f.k.pipe.fx.fade, (u - 0.8) * 5); } },
    ],
    cues: [{ t: 1.5, f: () => bell(1) }, { t: 6.5, f: () => bell(0.9) }, { t: 11.5, f: () => bell(0.8) }, { t: 16.5, f: () => bell(0.7) }, { t: 20, f: () => audio?.music('none', 3) }],
    voice: [{ t: 3.2, id: 'nar_end_1' }, { t: 12.6, id: 'nar_end_2' }],
    end: () => f.finish(),
  };
}
