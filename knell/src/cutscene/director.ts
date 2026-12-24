import { PerspectiveCamera, Vector3 } from 'three';
import type { Game } from '../game/game';
import type { AudioApi, PipelineApi, UiApi, VoiceLine } from '../game/contracts';
import { clamp01, damp, smooth } from '../core/math';

export interface CamKey { p: [number, number, number] | Vector3; at: [number, number, number] | Vector3; fov?: number; roll?: number }
export interface Shot {
  dur: number; from: CamKey; to?: CamKey; /** 0 linear .. 1 smoothstep */ ease?: number; /** handheld drift, radians */ sway?: number; /** start of the shot */ on?: () => void; /** every frame, u 0..1 */ tick?: (u: number, t: number) => void;
  /** seconds of black dip over the cut into this shot */ dip?: number; /** follow a moving thing: added to both position and target */ track?: () => Vector3;
}
export interface Scene { shots: Shot[]; cues?: { t: number; f: () => void }[]; voice?: { t: number; id: string; pos?: () => Vector3 }[]; /** seconds taken to give the camera back */ release: number; end: (skipped: boolean) => void; letterbox?: boolean }
const v3 = (a: [number, number, number] | Vector3) => (Array.isArray(a) ? new Vector3(...a) : a);
/** Plays in-engine scenes on the live game camera. The world keeps simulating; the scene only owns the view, so handing back is a camera blend and nothing else. */
export class Director {
  scene: Scene | null = null; t = 0; private i = -1; private shotT = 0; private cue = 0; private line = 0; private holdT = 0; private hintT = 0; private skipping = -1; private box = 0; private dipT = 0; private dipD = 0; private up = new Vector3();
  constructor(private game: Game, private pipe: PipelineApi, private ui: UiApi, private audio: () => AudioApi | null) {}
  get playing() { return !!this.scene; }
  play(s: Scene) { this.scene = { ...s, cues: [...(s.cues ?? [])].sort((a, b) => a.t - b.t), voice: [...(s.voice ?? [])].sort((a, b) => a.t - b.t) }; this.t = 0; this.i = -1; this.cue = this.line = 0; this.holdT = 0; this.hintT = 0; this.skipping = -1; this.game.player.lock = null; this.ui.hud(false); this.next(); this.game.cam.override = (c, dt) => this.frame(c, dt); }
  private next() { const s = this.scene!; this.i++; this.shotT = 0; const q = s.shots[this.i]; if (!q) return this.finish(false); if (q.dip) { this.dipD = this.dipT = q.dip; } q.on?.(); }
  private finish(skipped: boolean) { const s = this.scene!; this.scene = null; this.ui.skipHint(false, 0); if (skipped) { this.audio()?.hush(); this.ui.subtitle(null); } s.end(skipped); if (this.game.cam.override) { if (skipped) { this.game.cam.override = null; this.game.cam.snap(this.game.player.yaw); } else this.game.cam.release(s.release); } }
  say(id: string, pos?: Vector3): VoiceLine | null { const l = this.audio()?.say(id, pos) ?? null; if (l) this.ui.subtitle(l); return l; }
  private frame(c: PerspectiveCamera, dt: number) {
    const q = this.scene?.shots[this.i]; if (!q) return; const a = q.from, b = q.to ?? q.from; let u = clamp01(this.shotT / q.dur); const e = q.ease ?? 0.6; u = u * (1 - e) + smooth(u) * e; const o = q.track?.();
    c.position.copy(v3(a.p)).lerp(v3(b.p), u); const at = v3(a.at).clone().lerp(v3(b.at), u); if (o) { c.position.add(o); at.add(o); } const f0 = a.fov ?? 38; c.fov = f0 + ((b.fov ?? f0) - f0) * u; c.up.set(0, 1, 0); c.lookAt(at);
    const k = q.sway ?? 0.004, T = this.t; c.rotateX(k * (Math.sin(T * 0.83) + 0.5 * Math.sin(T * 1.9 + 1))); c.rotateY(k * (Math.sin(T * 0.61 + 2) + 0.5 * Math.sin(T * 1.47))); const r = (a.roll ?? 0) + ((b.roll ?? 0) - (a.roll ?? 0)) * u; if (r) c.rotateZ(r); void dt; void this.up;
  }
  /** raw seconds: scenes never slow down with the game */
  update(raw: number) {
    const s = this.scene; const fx = this.pipe.fx; this.box = damp(this.box, s && s.letterbox !== false ? 1 : 0, 5, raw); fx.letterbox = this.box < 0.004 ? 0 : this.box; if (this.dipT > 0) { this.dipT -= raw; if (this.skipping < 0) fx.fade = Math.max(0, this.dipT / this.dipD); }
    if (!s) return; const q = s.shots[this.i]; this.t += raw; this.shotT += raw; q.tick?.(clamp01(this.shotT / q.dur), this.shotT);
    while (s.cues![this.cue] && s.cues![this.cue].t <= this.t) s.cues![this.cue++].f(); while (s.voice![this.line] && s.voice![this.line].t <= this.t) { const l = s.voice![this.line++]; this.say(l.id, l.pos?.()); }
    const inp = this.game.input; if (this.skipping >= 0) { this.skipping += raw; fx.fade = clamp01(this.skipping / 0.3); if (this.skipping >= 0.34) { this.finish(true); fx.fade = 1; this.dipD = this.dipT = 0.5; } return; }
    const held = inp.is('skip'); if (held || inp.peek('skip')) this.hintT = 2.5; this.hintT -= raw; this.holdT = held ? this.holdT + raw : Math.max(0, this.holdT - raw * 2); this.ui.skipHint(this.hintT > 0 || this.holdT > 0, clamp01(this.holdT / 0.7)); if (this.holdT > 0.7) { this.skipping = 0; this.ui.skipHint(false, 0); return; }
    if (this.shotT >= q.dur) this.next();
  }
}
