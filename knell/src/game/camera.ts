import { PerspectiveCamera, Vector3 } from 'three';
import type { Game } from './game';
import { angleDiff, clamp, damp, distXZ, smooth, wrapAngle, yawOf } from '../core/math';
import type { Actor } from '../actors/actor';
/** Third-person orbit camera: spring arm with sphere-cast collision, lock-on framing and trauma-based shake. */
export class CameraRig {
  cam = new PerspectiveCamera(50, 16 / 9, 0.08, 420); yaw = 0; pitch = 0.16; dist = 4.55; private armS = 4.55; private focus = new Vector3(); private trauma = 0; private kick = new Vector3(); private lockBlend = 0; private side = 0; private orbit = 0; /** the direction "forward" means on the stick: at the target when locked, even while the camera stands off to one side */ get stickYaw() { return this.yaw - this.orbit; } private fov = 50; t = 0; obstructed = 0; shakeScale = 1;
  /** set by cutscenes; the rig keeps tracking underneath so the hand-off is seamless */ override: ((c: PerspectiveCamera, dt: number) => void) | null = null;
  private blendOut = 0; private blendDur = 1; private from = { p: new Vector3(), q: new PerspectiveCamera().quaternion.clone(), f: 50 }; private recentre: number | null = null;
  constructor(private game: Game) { game.bus.on('shake', e => { const d = e.pos ? clamp(1.25 - this.cam.position.distanceTo(e.pos) / 22, 0, 1) : 1; this.trauma = Math.min(1, this.trauma + e.amount * d); }); }
  snap(yaw = this.game.player.yaw, pitch = 0.16) { this.yaw = yaw; this.pitch = pitch; this.focus.copy(this.focusPoint()); this.armS = this.dist; this.trauma = 0; this.lockBlend = this.side = this.orbit = 0; this.recentre = null; this.blendOut = 0; }
  punch(dir: Vector3, amt: number) { this.kick.addScaledVector(dir, amt); }
  /** give the view back to gameplay over `dur` seconds */
  release(dur = 1) { this.from.p.copy(this.cam.position); this.from.q.copy(this.cam.quaternion); this.from.f = this.cam.fov; this.override = null; this.blendOut = this.blendDur = Math.max(0.001, dur); }
  private focusPoint() { const p = this.game.player; return new Vector3(p.pos.x, p.pos.y + 1.42, p.pos.z); }
  // ---- lock-on
  candidates() { const p = this.game.player; return this.game.foes.filter(e => e.alive && e.hittable && e.lockable && distXZ(e.pos, p.pos) < e.lockRange + e.radius && this.game.phys.los(this.focusPoint(), e.lockPoint())); }
  private score(e: Actor) { const p = this.game.player; const d = distXZ(e.pos, p.pos), a = Math.abs(angleDiff(this.yaw, yawOf(e.pos.x - p.pos.x, e.pos.z - p.pos.z))); return a > 1.2 ? 1e9 : d * 0.5 + a * 9; }
  toggleLock() {
    const p = this.game.player; if (p.lock) { p.lock = null; this.game.bus.emit('lock', { target: null }); return; }
    let b: Actor | null = null, bs = 1e8; for (const e of this.candidates()) { const s = this.score(e); if (s < bs) { bs = s; b = e; } }
    if (b) { p.lock = b; this.game.bus.emit('lock', { target: b }); } else this.recentre = p.yaw;
  }
  relock() { const p = this.game.player; const was = p.lock; p.lock = null; if (was && !was.alive) { let b: Actor | null = null, bs = 1e8; for (const e of this.candidates()) { const s = distXZ(e.pos, p.pos); if (s < bs && s < 11) { bs = s; b = e; } } p.lock = b; } this.game.bus.emit('lock', { target: p.lock }); }
  switchLock(side: 1 | -1) { const p = this.game.player; if (!p.lock) return; const cur = yawOf(p.lock.pos.x - p.pos.x, p.lock.pos.z - p.pos.z); let b: Actor | null = null, bs = 1e9; for (const e of this.candidates()) { if (e === p.lock) continue; const a = -angleDiff(cur, yawOf(e.pos.x - p.pos.x, e.pos.z - p.pos.z)) * side; if (a > 0.02 && a < bs) { bs = a; b = e; } } if (b) { p.lock = b; this.game.bus.emit('lock', { target: b }); } }
  update(dt: number) {
    this.t += dt; const g = this.game, inp = g.input, p = g.player; const lock = p.lock; const want = this.focusPoint(); if (!p.alive) want.y -= 0.35;
    const k = lock ? 12 : 15; this.focus.x = damp(this.focus.x, want.x, k, dt); this.focus.z = damp(this.focus.z, want.z, k, dt); this.focus.y = damp(this.focus.y, want.y, 9, dt);
    this.lockBlend = damp(this.lockBlend, lock ? 1 : 0, 6, dt); let D = this.dist, targetFov = 50;
    if (lock) {
      this.recentre = null; const lp = lock.lockPoint(); const dx = lp.x - this.focus.x, dz = lp.z - this.focus.z, d = Math.max(0.8, Math.hypot(dx, dz)); const ty = yawOf(dx, dz); const big = clamp((lock.height - 2) / 2.6, 0, 1); D += big * 1.9 + clamp((d - 6) * 0.06, 0, 0.6);
      const near = clamp(d / 1.6, 0.25, 1); this.orbit = damp(this.orbit, 0.27 * (1 - big * 0.55) * (1 - smooth(clamp((d - 1.6) / 4.2, 0, 1))), 2.6, dt); this.yaw = wrapAngle(this.yaw + angleDiff(this.yaw, ty + this.orbit) * (1 - Math.exp(-7.5 * near * dt))); const rise = Math.atan2(lp.y - this.focus.y, d + D * 0.6); const close = (1 - big) * (1 - smooth(clamp((d - 2) / 5, 0, 1))); this.side = damp(this.side, 0.3 + 0.3 * Math.max(close, big), 4, dt); const tp = clamp(0.2 + close * 0.15 - rise * 0.62 - big * 0.15, -0.42, 0.52); // near foes: higher and over the shoulder, so the player never hides the wind-up
      this.pitch = damp(this.pitch, tp, 5, dt); targetFov = 50 + big * 5;
    } else {
      this.side = damp(this.side, 0, 4, dt); this.orbit = damp(this.orbit, 0, 8, dt); this.yaw = wrapAngle(this.yaw + inp.look.x); this.pitch = clamp(this.pitch + inp.look.y, -0.75, 1.15); if (inp.look.x || inp.look.y) this.recentre = null;
      if (this.recentre !== null) { this.yaw = wrapAngle(this.yaw + angleDiff(this.yaw, this.recentre) * (1 - Math.exp(-10 * dt))); this.pitch = damp(this.pitch, 0.16, 8, dt); if (Math.abs(angleDiff(this.yaw, this.recentre)) < 0.01) this.recentre = null; }
      else if (inp.device === 'pad' && !inp.look.x && p.speedNow > 2 && p.state === 'move') { const side = Math.sin(angleDiff(this.yaw, yawOf(p.vel.x, p.vel.z))); this.yaw = wrapAngle(this.yaw + side * 0.5 * dt); }
    }
    if (p.speedNow > 5.6 && p.state === 'move') targetFov += 4; this.fov = damp(this.fov, targetFov, 4, dt);
    const cp = Math.cos(this.pitch), back = new Vector3(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp); const f = this.focus.clone(); f.y += 0.12 * this.lockBlend;
    const end = f.clone().addScaledVector(back, D); end.x -= Math.cos(this.yaw) * this.side; end.z += Math.sin(this.yaw) * this.side; back.subVectors(end, f); D = back.length(); back.divideScalar(D); const fr = g.phys.sphereCast(f, end, 0.22); const arm = Math.max(0.45, D * fr); this.obstructed = 1 - fr; this.armS = arm < this.armS ? damp(this.armS, arm, 30, dt) : damp(this.armS, arm, 3.5, dt); if (this.armS > arm + 0.15) this.armS = arm + 0.15;
    const c = this.cam; if (this.override) { this.override(c, dt); c.updateProjectionMatrix(); c.updateMatrixWorld(); return; }
    c.position.copy(f).addScaledVector(back, this.armS); c.rotation.order = 'YXZ'; c.rotation.set(-this.pitch, this.yaw + Math.PI, 0); c.fov = this.fov;
    // shake: rotational noise, squared trauma
    this.trauma = Math.max(0, this.trauma - dt * 1.9); const s = this.trauma * this.trauma * this.shakeScale, T = this.t * 27; if (s > 0.0005) { c.rotation.x += s * 0.055 * n1(T); c.rotation.y += s * 0.055 * n1(T + 40); c.rotation.z += s * 0.04 * n1(T + 90); }
    this.kick.multiplyScalar(Math.exp(-14 * dt)); c.position.add(this.kick);
    if (this.blendOut > 0) { this.blendOut -= dt; const u = smooth(1 - Math.max(0, this.blendOut) / this.blendDur); const q = c.quaternion.clone(); c.position.lerpVectors(this.from.p, c.position.clone(), u); c.quaternion.slerpQuaternions(this.from.q, q, u); c.fov = this.from.f + (c.fov - this.from.f) * u; }
    c.updateProjectionMatrix(); c.updateMatrixWorld();
  }
}
const h1 = (n: number) => { const s = Math.sin(n * 127.1) * 43758.5453; return (s - Math.floor(s)) * 2 - 1; };
const n1 = (x: number) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return h1(i) * (1 - u) + h1(i + 1) * u; };
