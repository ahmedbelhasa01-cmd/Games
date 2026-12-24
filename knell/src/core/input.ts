import { clamp } from './math';
export type Action = 'light' | 'heavy' | 'roll' | 'sprint' | 'guard' | 'lock' | 'flask' | 'interact' | 'weapon' | 'weaponPrev' | 'pause' | 'confirm' | 'back' | 'up' | 'down' | 'left' | 'right' | 'skip' | 'switchL' | 'switchR';
const KEYS: Record<string, Action[]> = {
  Space: ['roll', 'skip'], ShiftLeft: ['sprint'], ShiftRight: ['sprint'], KeyF: ['guard'], KeyQ: ['lock'], KeyR: ['flask'], KeyE: ['interact'], Tab: ['weapon'], KeyX: ['weapon'], Escape: ['pause', 'back'],
  Enter: ['confirm', 'skip'], ArrowUp: ['up'], ArrowDown: ['down'], ArrowLeft: ['left', 'switchL'], ArrowRight: ['right', 'switchR'], KeyW: ['up'], KeyS: ['down'], KeyA: ['left'], KeyD: ['right'],
};
const MOUSE: Record<number, Action> = { 0: 'light', 1: 'lock', 2: 'heavy', 3: 'guard' };
// standard mapping: 0 A, 1 B, 2 X, 3 Y, 4 LB, 5 RB, 6 LT, 7 RT, 8 back, 9 start, 10 L3, 11 R3, 12-15 dpad
const PAD: Record<number, Action[]> = { 0: ['interact', 'confirm', 'skip'], 1: ['back'], 2: ['flask'], 3: ['interact'], 4: ['guard'], 5: ['light'], 7: ['heavy'], 9: ['pause'], 11: ['lock'], 12: ['up'], 13: ['down'], 14: ['left', 'weaponPrev'], 15: ['right', 'weapon'] };

/** Scripted input used by tests and bots; same shape a device produces. */
export interface ScriptInput { move?: [number, number]; look?: [number, number]; hold?: Action[]; press?: Action[] }

export class Input {
  /** movement in camera space: x right, y forward, length <= 1 */
  move = { x: 0, y: 0 }; /** look delta in radians this frame */ look = { x: 0, y: 0 };
  held = new Set<Action>(); time = 0; bufferWindow = 0.22; device: 'kb' | 'pad' = 'kb'; sensitivity = 1; invertY = false; enabled = true; script: ScriptInput | null = null;
  private queue: { a: Action; t: number }[] = []; private kb = new Set<string>(); private kbHeld = new Set<Action>(); private padPrev: boolean[] = []; private padHeld = new Set<Action>(); private bT = -1; private mdx = 0; private mdy = 0; private flick = 0; private flickCool = 0; private stickReady = true; locked = false;
  constructor(private el: HTMLElement) {
    addEventListener('keydown', e => { if (e.code === 'Tab' || e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault(); if (e.repeat) return; this.device = 'kb'; this.kb.add(e.code); for (const a of KEYS[e.code] ?? []) { this.kbHeld.add(a); this.press(a); } });
    addEventListener('keyup', e => { this.kb.delete(e.code); for (const a of KEYS[e.code] ?? []) this.kbHeld.delete(a); });
    addEventListener('blur', () => { this.kb.clear(); this.kbHeld.clear(); });
    el.addEventListener('mousedown', e => { this.device = 'kb'; if (!this.locked) return; const a = MOUSE[e.button]; if (a) { this.kbHeld.add(a); this.press(a); } e.preventDefault(); });
    addEventListener('mouseup', e => { const a = MOUSE[e.button]; if (a) this.kbHeld.delete(a); });
    addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('mousemove', e => { if (!this.locked) return; if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return; this.mdx += e.movementX; this.mdy += e.movementY; });
    addEventListener('wheel', e => { if (this.locked && Math.abs(e.deltaY) > 4) this.press(e.deltaY > 0 ? 'switchR' : 'switchL'); }, { passive: true });
    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === el; if (!this.locked) this.onUnlock?.(); });
  }
  onUnlock?: () => void;
  capture() { if (!this.locked && !this.script) try { (this.el.requestPointerLock() as any)?.catch?.(() => {}); } catch { /* denied without a gesture */ } }
  release() { if (this.locked) document.exitPointerLock(); }
  press(a: Action) { this.queue.push({ a, t: this.time }); }
  /** true once if the action was pressed within the buffer window */
  take(a: Action, window = this.bufferWindow) { const i = this.queue.findIndex(q => q.a === a && this.time - q.t <= window); if (i < 0) return false; this.queue.splice(i, 1); return true; }
  peek(a: Action, window = this.bufferWindow) { return this.queue.some(q => q.a === a && this.time - q.t <= window); }
  /** newest buffered action out of a set */
  takeLatest(as: readonly Action[]): Action | null { for (let i = this.queue.length - 1; i >= 0; i--) if (as.includes(this.queue[i].a) && this.time - this.queue[i].t <= this.bufferWindow) { const a = this.queue[i].a; this.queue = this.queue.filter(q => !as.includes(q.a)); return a; } return null; }
  clear() { this.queue.length = 0; }
  is(a: Action) { return this.held.has(a); }
  update(dt: number, lockOn: boolean) {
    this.time += dt; this.queue = this.queue.filter(q => this.time - q.t < 0.5); this.look.x = this.look.y = 0; this.move.x = this.move.y = 0; this.held.clear(); this.flickCool -= dt;
    if (this.script) { const s = this.script; if (s.move) { this.move.x = s.move[0]; this.move.y = s.move[1]; } if (s.look) { this.look.x = s.look[0]; this.look.y = s.look[1]; } s.hold?.forEach(a => this.held.add(a)); s.press?.forEach(a => this.press(a)); s.press = undefined; return; }
    const k = this.kb; let x = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0), y = (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0); const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } this.kbHeld.forEach(a => this.held.add(a));
    const sens = 0.0022 * this.sensitivity; this.look.x += -this.mdx * sens; this.look.y += this.mdy * sens * (this.invertY ? -1 : 1);
    if (lockOn) { this.flick = this.flick * Math.exp(-dt * 9) + this.mdx; if (Math.abs(this.flick) > 190 && this.flickCool <= 0) { this.press(this.flick > 0 ? 'switchR' : 'switchL'); this.flick = 0; this.flickCool = 0.35; } } else this.flick = 0;
    this.mdx = this.mdy = 0;
    const p = navigator.getGamepads?.()?.find(g => g && g.connected && g.mapping === 'standard');
    this.padHeld.clear();
    if (p) {
      const dz = (a: number, b: number): [number, number] => { const m = Math.hypot(a, b); if (m < 0.16) return [0, 0]; const s = Math.min(1, (m - 0.16) / 0.8) / m; return [a * s, b * s]; };
      const [lx, ly] = dz(p.axes[0], p.axes[1]), [rx, ry] = dz(p.axes[2], p.axes[3]); if (lx || ly || rx || ry || p.buttons.some(b => b.pressed)) this.device = 'pad';
      if (lx || ly) { x = lx; y = -ly; }
      if (lockOn) { if (Math.abs(rx) > 0.6 && this.stickReady) { this.press(rx > 0 ? 'switchR' : 'switchL'); this.stickReady = false; } if (Math.abs(rx) < 0.3) this.stickReady = true; }
      else { const c = (v: number) => v * Math.abs(v) * 0.5 + v * 0.5; this.look.x += -c(rx) * 3.4 * dt * this.sensitivity; this.look.y += c(ry) * 2.3 * dt * this.sensitivity * (this.invertY ? -1 : 1); }
      p.buttons.forEach((b, i) => { const was = this.padPrev[i] ?? false; for (const a of PAD[i] ?? []) { if (b.pressed) this.padHeld.add(a); if (b.pressed && !was) this.press(a); }
        if (i === 1) { if (b.pressed && !was) this.bT = this.time; if (b.pressed && this.time - this.bT > 0.2) this.padHeld.add('sprint'); if (!b.pressed && was && this.time - this.bT <= 0.2) this.press('roll'); }
        this.padPrev[i] = b.pressed; });
      this.padHeld.forEach(a => this.held.add(a));
    }
    this.move.x = clamp(x, -1, 1); this.move.y = clamp(y, -1, 1);
    if (!this.enabled) { this.move.x = this.move.y = this.look.x = this.look.y = 0; }
  }
}
