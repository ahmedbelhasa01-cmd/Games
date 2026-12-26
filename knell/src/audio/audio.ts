// Everything the game sounds like. Listens to the bus, plays pre-rendered recordings (public/audio, built by tools/audio) in space.
import { Vector3 } from 'three';
import type { Actor } from '../actors/actor';
import { settings } from '../core/settings';
import type { AudioApi, MusicState, VoiceLine, WorldApi } from '../game/contracts';
import type { Game } from '../game/game';

type Clip = [start: number, dur: number];
interface Sfx { b: string; g: number; c: Clip[]; /** cue point inside each clip: the sample that must fall on the event */ s?: number[] }
interface Loop { f: string; a: number; b: number }
interface Song { stems: string[]; a: number; b: number; /** seconds per bar, start of the first bar in the file */ bar: number; g: number; loop: boolean; intro?: string; introLen?: number }
interface Manifest { banks: Record<string, string>; sfx: Record<string, Sfx>; loops: Record<string, Loop>; ir: Record<string, { f: string; g: number }>; music: Record<string, Song>; lines: Record<string, VoiceLine & { f: string }> }

/** wind-up cue of every attack of the boss; it is laid so that it breaks off on the frame the blow starts */
export const BOSS_TELLS: Record<string, string> = {
  or_slam: 'tell_haul', or_sweep: 'tell_drag', or_sweep2: 'tell_backdrag', or_delay: 'tell_held', or_leap: 'tell_crouch', or_toll: 'tell_bloom', or_spin: 'tell_whirl', or_spin2: 'tell_whirl2', or_kick: 'tell_shift',
  or_fire1: 'tell_ember1', or_fire2: 'tell_ember2', or_fire3: 'tell_ember3', or_rain: 'tell_rain', or_rings: 'tell_rings', or_rings2: 'tell_whirl2', or_rings3: 'tell_bloom',
};
/** what each place does to sound: reverb, how much of it, the bed, how loud, and what is heard far off */
const PLACES: Record<string, { ir: string; wet: number; bed: string; bg: number; far: [id: string, every: number, near: number, spread: number][] }> = {
  vigil: { ir: 'chapel', wet: 0.5, bed: 'stone', bg: 5, far: [['amb_drip', 5, 3, 7], ['amb_creak', 24, 12, 20], ['amb_moan', 70, 18, 26]] },
  processional: { ir: 'ext', wet: 0.4, bed: 'ruin', bg: 0, far: [['amb_creak', 13, 10, 26], ['amb_chain', 21, 8, 20], ['amb_moan', 55, 20, 34], ['amb_drip', 9, 3, 9]] },
  cloister: { ir: 'cloister', wet: 0.5, bed: 'water', bg: 2, far: [['amb_drip', 2.2, 2, 11], ['amb_moan', 40, 14, 24], ['amb_creak', 30, 14, 26]] },
  nave: { ir: 'nave', wet: 0.62, bed: 'stone', bg: 7, far: [['amb_drip', 4.5, 4, 16], ['amb_chain', 26, 12, 24], ['amb_moan', 34, 16, 30]] },
  gallery: { ir: 'ext', wet: 0.34, bed: 'height', bg: -2, far: [['amb_creak', 16, 8, 18], ['amb_chain', 24, 8, 18]] },
  stair: { ir: 'ext', wet: 0.44, bed: 'height', bg: -1, far: [['amb_chain', 18, 10, 22], ['amb_creak', 22, 12, 26]] },
  belfry: { ir: 'arena', wet: 0.46, bed: 'height', bg: -3, far: [['amb_chain', 15, 10, 24], ['amb_creak', 26, 14, 28]] },
};
const SWING: Record<string, [string, string]> = { sword: ['swing_light', 'swing_heavy'], greatsword: ['swing_great', 'swing_great'], pike: ['swing_pike', 'swing_pike'], spade: ['swing_spade', 'swing_spade'], clapper: ['swing_maul', 'swing_maul'], mournblade: ['swing_light', 'swing_heavy'] };
const STEPS = new Set(['stone', 'wet', 'water', 'wood', 'dirt', 'bone', 'metal']), SKIN = new Set(['flesh', 'cloth', 'armour', 'bone', 'bronze']), KINDS = new Set(['slash', 'thrust', 'blunt', 'claw', 'shock', 'fire']);
const db = (d: number) => Math.pow(10, d / 20), rnd = (a: number, b: number) => a + Math.random() * (b - a);

interface Opt { pos?: Vector3 | null; /** follow this point while sounding */ track?: Vector3; dy?: number; g?: number; at?: number; rate?: number; /** 0 filler .. 9 never drop */ pri?: number; wet?: number; ref?: number; hrtf?: boolean; /** seconds from now at which the clip's cue point must fall */ cue?: number; bus?: AudioNode; pitch?: number; loop?: AudioBuffer; la?: number; lb?: number; life?: number }
interface Voice { id: string; src: AudioBufferSourceNode; g: GainNode; lvl: number; pan: PannerNode | null; lp: BiquadFilterNode | null; send: GainNode | null; wet: number; ref: number; pos: Vector3; track: Vector3 | null; dy: number; end: number; pri: number; occ: boolean; chk: number }
export interface AudioOpts { /** tests inject an OfflineAudioContext */ ctx?: BaseAudioContext; base?: string; /** no bed and no scattered far sounds */ bare?: boolean; /** decoded files shared between several engines */ bufs?: Map<string, AudioBuffer> }

const silent = (lines: Record<string, VoiceLine>): AudioApi => ({ update() {}, unlock: async () => {}, music() {}, say: id => lines[id] ?? null, hush() {}, ui() {}, lines, suspend() {} });

export async function createAudio(game: Game, world: WorldApi | null = null, opts: AudioOpts = {}): Promise<AudioApi> {
  const base = opts.base ?? import.meta.env.BASE_URL + 'audio/'; const man: Manifest = await (await fetch(base + 'manifest.json')).json();
  const lines: Record<string, VoiceLine> = {}; for (const [k, { id, who, ja, en, dur }] of Object.entries(man.lines)) lines[k] = { id, who, ja, en, dur };
  if (!opts.ctx && typeof AudioContext === 'undefined') return silent(lines);
  try { return await new Engine(game, world, man, lines, base, opts.ctx, opts.bare, opts.bufs).ready(); } catch (e) { console.warn('audio off', e); return silent(lines); }
}

/** the world and the score run on two clocks: pausing freezes the first while the second keeps murmuring under the menu */
class Engine implements AudioApi {
  readonly w: BaseAudioContext; readonly m: BaseAudioContext; private live: boolean; private un: (() => void)[] = [];
  private bufs = new Map<string, AudioBuffer>(); private jobs = new Map<string, Promise<AudioBuffer | null>>(); private last = new Map<string, number>(); private cool = new Map<string, number>();
  private voices: Voice[] = []; private sfxBus: GainNode; private bedBus: GainNode; private voiceBus: GainNode; private musicBus: GainNode; private uiBus: GainNode; private duckG: GainNode; private tone: BiquadFilterNode; private hush_: BiquadFilterNode; private bedDuck: GainNode;
  private wetIn: GainNode; private rooms = new Map<string, { conv: ConvolverNode; g: GainNode; out: number }>(); private room = ''; private place = PLACES.vigil; private placeId = '';
  private bed: { k: string; src: AudioBufferSourceNode; g: GainNode } | null = null; private far: number[] = []; private bellT = rnd(18, 35); private t = 0; private slowT = 0; private paused = false; private slow = 1;
  private ears = new Vector3(); private fwd = new Vector3(); private up = new Vector3(); private tmp = new Vector3(); private tmp2 = new Vector3();
  private waves: { pos: Vector3; t0: number; speed: number; maxR: number; r0: number; fire: boolean }[] = []; private drops: { who: Actor; y: number; v: number; t: number }[] = []; private later: { t: number; f: () => void }[] = []; private fires: Voice[] = []; private tellV = new Map<Actor, Voice>(); private lamp: Voice | null = null;
  private want: MusicState = 'none'; private song: { s: MusicState; g: GainNode; stems: { src: AudioBufferSourceNode; g: GainNode }[]; t0: number; bar: number; end: number } | null = null; private heat = -1; private boss: (Actor & { hp: number; maxHp: number }) | null = null; private ducks: { until: number; g: number; all: boolean }[] = []; private duckNow = 1; private bedNow = 1;
  private line: { src: AudioBufferSourceNode; g: GainNode; pan: PannerNode | null; pos: Vector3 | null; end: number } | null = null; private sayId = '';

  constructor(private game: Game, private world: WorldApi | null, private man: Manifest, readonly lines: Record<string, VoiceLine>, private base: string, ctx?: BaseAudioContext, private bare = false, bufs?: Map<string, AudioBuffer>) {
    if (bufs) this.bufs = bufs;
    this.live = !ctx; const w = (this.w = ctx ?? new AudioContext({ latencyHint: 'interactive' })), m = (this.m = ctx ?? new AudioContext({ latencyHint: 'interactive' }));
    const out = this.master(w), mout = w === m ? out : this.master(m);
    this.tone = w.createBiquadFilter(); this.tone.type = 'lowpass'; this.tone.frequency.value = 20000; this.tone.Q.value = 0.4; this.tone.connect(out);
    this.sfxBus = w.createGain(); this.sfxBus.connect(this.tone); this.bedDuck = w.createGain(); this.bedDuck.connect(this.sfxBus); this.bedBus = w.createGain(); this.bedBus.connect(this.bedDuck); this.voiceBus = w.createGain(); this.voiceBus.connect(out); this.wetIn = w.createGain();
    this.hush_ = m.createBiquadFilter(); this.hush_.type = 'lowpass'; this.hush_.frequency.value = 20000; this.hush_.Q.value = 0.3; this.hush_.connect(mout); this.musicBus = m.createGain(); this.musicBus.connect(this.hush_); this.duckG = m.createGain(); this.duckG.connect(this.musicBus); this.uiBus = m.createGain(); this.uiBus.connect(mout);
    this.un.push(settings.on(v => { const M = v.master * v.master; this.glide(this.sfxBus.gain, M * v.sfx * v.sfx); this.glide(this.voiceBus.gain, M * v.voice * v.voice); this.glide(this.musicBus.gain, M * v.music * v.music); this.glide(this.uiBus.gain, M * v.sfx * v.sfx); }));
    const p = w.createPanner(); p.panningModel = 'HRTF'; // starts loading the head model now: a panner is silent until it is there
    if (this.live) { const wake = () => void this.unlock(); for (const k of ['pointerdown', 'keydown', 'touchend'] as const) { addEventListener(k, wake, { passive: true }); this.un.push(() => removeEventListener(k, wake)); } const vis = () => { const c = this.m as AudioContext; void (document.hidden ? c.suspend() : c.resume()).catch(() => {}); }; document.addEventListener('visibilitychange', vis); this.un.push(() => document.removeEventListener('visibilitychange', vis)); }
    this.wire();
  }
  /** gentle glue, then a curve that is straight up to -2 dB and can never leave the rails */
  private master(c: BaseAudioContext) {
    const k = c.createDynamicsCompressor(); k.threshold.value = -9; k.knee.value = 6; k.ratio.value = 8; k.attack.value = 0.002; k.release.value = 0.16; const g = c.createGain(); g.gain.value = db(-3); const s = c.createWaveShaper(); const n = 4097, a = new Float32Array(n), T = 0.78; for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1, y = Math.abs(x); a[i] = Math.sign(x) * (y < T ? y : T + (0.94 - T) * Math.tanh((y - T) / (0.94 - T))); } s.curve = a; k.connect(g); g.connect(s); s.connect(c.destination); return k;
  }
  async ready() {
    const B = this.man.banks; await Promise.all([this.load(B.core), this.load(B.wide)]); this.setPlace('vigil', true);
    const rest = (async () => { await Promise.all([this.load(B.foes), this.load(B.boss), ...this.songFiles('title').map(f => this.load(f))]); for (const l of Object.values(this.man.loops)) await this.load(l.f); for (const l of Object.values(this.man.lines)) await this.load(l.f); for (const l of Object.values(this.man.ir)) await this.load(l.f); for (const s of ['explore', 'death', 'victory', 'boss1', 'boss2']) for (const f of this.songFiles(s)) await this.load(f); })();
    if (!this.live) await rest; else void rest.catch(() => {}); return this;
  }
  private songFiles(s: string) { const m = this.man.music[s]; return m ? [...m.stems, ...(m.intro ? [m.intro] : [])] : []; }
  /** a missing or damaged file means silence, never an exception */
  private load(f: string): Promise<AudioBuffer | null> {
    const have = this.bufs.get(f); if (have) return Promise.resolve(have); let j = this.jobs.get(f); if (!j) this.jobs.set(f, (j = (async () => { try { const r = await fetch(this.base + f); if (!r.ok) throw new Error(String(r.status)); const b = await this.m.decodeAudioData(await r.arrayBuffer()); this.bufs.set(f, b); return b; } catch (e) { console.warn('audio file', f, e); return null; } })())); return j;
  }
  private get awake() { return !this.live || (this.w.state === 'running' && !this.paused); }
  async unlock() { if (!this.live) return; const go = (c: BaseAudioContext) => (c.state === 'running' ? undefined : (c as AudioContext).resume().catch(() => {})); await Promise.all([this.paused ? undefined : go(this.w), document.hidden ? undefined : go(this.m)]); }
  suspend(v: boolean) {
    if (this.paused === v) return; this.paused = v; this.glide(this.hush_.frequency, v ? 520 : 20000, 0.12); this.duckNow = -1; if (!this.live) return; const c = this.w as AudioContext; void (v ? c.suspend() : c.resume()).catch(() => {});
  }
  dispose() { for (const f of this.un) f(); if (this.live) { void (this.w as AudioContext).close(); void (this.m as AudioContext).close(); } }
  private glide(p: AudioParam, v: number, tau = 0.04) { const c = p === this.duckG?.gain || p === this.hush_?.frequency ? this.m : this.w; const n = c.currentTime; p.cancelScheduledValues(n); if (n === 0) p.value = v; else p.setTargetAtTime(v, n, tau); }

  // ---- one-shots
  private pick(id: string, n: number) { let i = Math.floor(Math.random() * n); if (n > 1 && i === this.last.get(id)) i = (i + 1 + Math.floor(Math.random() * (n - 1))) % n; this.last.set(id, i); return i; }
  play(id: string, o: Opt = {}): Voice | null {
    if (!this.awake) return null; const e = this.man.sfx[id], buf = o.loop ?? (e && this.bufs.get(this.man.banks[e.b])); if (!buf || (!e && !o.loop)) return null; const c = this.w, now = c.currentTime, pri = o.pri ?? 4;
    let [off, dur] = o.loop ? [rnd(o.la!, o.lb!), o.life ?? 5] : [0, 0], cue = 0; if (!o.loop) { const i = this.pick(id, e.c.length); [off, dur] = e.c[i]; cue = e.s?.[i] ?? 0; }
    const src0 = o.pos ?? o.track; let dist = 0; if (src0) { this.tmp.copy(src0); this.tmp.y += o.dy ?? 0; dist = this.tmp.distanceTo(this.ears); if (dist > 75 && pri < 8) return null; }
    if (this.voices.length > 46) { let k = -1, lo = pri + 0.5; for (let i = 0; i < this.voices.length; i++) if (this.voices[i].pri < lo) { lo = this.voices[i].pri; k = i; } if (k < 0) return null; this.stop(this.voices[k], 0.03); }
    const rate = (o.rate ?? 1) * (1 + rnd(-1, 1) * (o.pitch ?? 0.04)) * (this.slow < 0.9 && !o.loop ? 0.82 : 1); let when = now + (o.at ?? 0), skip = 0; if (o.cue !== undefined) { when = now + o.cue - cue / rate; if (when < now) { skip = (now - when) * rate; when = now; } }
    if (skip > dur - 0.05) return null; const s = c.createBufferSource(); s.buffer = buf; s.playbackRate.value = rate; const lvl = db((e?.g ?? 0) + (o.g ?? 0) + (o.loop ? 0 : rnd(-1.2, 1.2))), g = c.createGain(); g.gain.value = lvl; if (skip > 0.002) { g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(lvl, when + Math.min(0.03, skip)); }
    const len = (dur - skip) / rate, bus = o.bus ?? this.sfxBus; let node: AudioNode = s, pan: PannerNode | null = null, lp: BiquadFilterNode | null = null, send: GainNode | null = null; const ref = o.ref ?? 4, wet = o.wet ?? 1; let occ = false;
    if (src0) { occ = dist > 2.5 && this.blocked(this.tmp); if (occ || len > 0.9) { lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.3; lp.frequency.value = occ ? 900 : 20000; node.connect(lp); node = lp; } }
    node.connect(g); if (occ) g.gain.value = lvl * 0.56;
    if (src0) { pan = c.createPanner(); pan.panningModel = o.hrtf && dist < 26 ? 'HRTF' : 'equalpower'; pan.distanceModel = 'inverse'; pan.refDistance = ref; pan.rolloffFactor = 1.15; pan.maxDistance = 90; pan.positionX.value = this.tmp.x; pan.positionY.value = this.tmp.y; pan.positionZ.value = this.tmp.z; g.connect(pan); pan.connect(bus); } else g.connect(bus);
    if (wet > 0 && bus !== this.uiBus) { send = c.createGain(); send.gain.value = this.wetOf(wet, ref, dist); g.connect(send); send.connect(this.wetIn); }
    if (o.loop) { s.loop = true; s.loopStart = o.la!; s.loopEnd = o.lb!; s.start(when, off); s.stop(when + len + 0.1); g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(lvl, when + 0.35); g.gain.setValueAtTime(lvl, Math.max(when + 0.36, when + len - 0.9)); g.gain.linearRampToValueAtTime(0, when + len); } else s.start(when, off + skip, dur - skip);
    const v: Voice = { id, src: s, g, lvl, pan, lp, send, wet, ref, pos: src0 ? this.tmp.clone() : new Vector3(), track: o.track ?? null, dy: o.dy ?? 0, end: when + len, pri, occ, chk: 0.2 }; this.voices.push(v); s.onended = () => { const i = this.voices.indexOf(v); if (i >= 0) this.voices.splice(i, 1); (send ?? g).disconnect(); g.disconnect(); pan?.disconnect(); }; return v;
  }
  /** the room answers a distant sound almost as loudly as a near one */
  private wetOf(w: number, ref: number, d: number) { const a = ref / (ref + 1.15 * Math.max(0, d - ref)); return w * this.place.wet * Math.pow(a, 0.45); }
  private stop(v: Voice, t = 0.08) { const n = this.w.currentTime; v.g.gain.cancelScheduledValues(n); v.g.gain.setTargetAtTime(0, n, t / 3); try { v.src.stop(n + t * 1.6); } catch { /* already over */ } const i = this.voices.indexOf(v); if (i >= 0) this.voices.splice(i, 1); }
  private blocked(p: Vector3) { try { return !this.game.phys.los(this.ears, this.tmp2.copy(p).setY(p.y + 0.3)); } catch { return false; } }
  private fresh(k: string, t: number) { const n = this.w.currentTime; if ((this.cool.get(k) ?? -9) > n) return false; this.cool.set(k, n + t); return true; }
  private after(t: number, f: () => void) { this.later.push({ t: this.t + t, f }); }
  /** lower the score (and with `all` the bed) for a while */
  private duck(d: number, sec: number, all = false) { this.ducks.push({ until: this.t + sec, g: db(d), all }); }

  // ---- the bus
  private kindOf(a: Actor): 'player' | 'mourner' | 'drowned' | 'pall' | 'boss' { if (a === this.game.player) return 'player'; const id = (a as any).def?.id as string | undefined; return id === 'mourner' || id === 'drowned' ? id : id === 'pallbearer' ? 'pall' : 'boss'; }
  private vox(a: Actor, what: 'alert' | 'attack' | 'hurt' | 'death' | 'effort', o: Opt = {}) {
    const k = this.kindOf(a); if (k === 'boss') { if (what === 'alert') return; if (what !== 'effort' && what !== 'attack' && what !== 'hurt') return; this.play(what === 'hurt' ? 'boss_hurt' : 'boss_effort', { track: a.pos, dy: a.height * 0.85, hrtf: true, ref: 8, pri: 7, ...o }); return; }
    if (what !== 'death' && !this.fresh('vox' + a.id, 0.25)) return; this.play(k === 'player' ? 'player_' + (what === 'attack' ? 'effort' : what) : `${k}_${what === 'effort' ? 'attack' : what}`, { track: a.pos, dy: a.height * 0.85, hrtf: k !== 'player', pri: 6, wet: 0.8, ...o });
  }
  private wire() {
    const g = this.game, on = <K extends keyof import('../core/events').GameEvents>(k: K, f: (e: import('../core/events').GameEvents[K]) => void) => this.un.push(g.bus.on(k, e => { try { f(e); } catch (x) { console.warn('audio', k, x); } }));
    on('swing', e => {
      const k = this.kindOf(e.who), foe = k !== 'player', cls = k === 'drowned' ? 'swing_claw' : (SWING[e.weapon] ?? SWING[k === 'boss' ? 'clapper' : k === 'pall' ? 'spade' : 'sword'])[e.heavy ? 1 : 0]; const boss = k === 'boss';
      this.play(cls, { pos: e.pos, cue: boss ? 0.12 : 0.08, rate: k === 'mourner' ? 0.94 : e.weapon === 'greatsword' && e.heavy ? 0.9 : 1, g: (foe && !boss ? -1 : 0) + (e.heavy && !boss ? 1.5 : 0), hrtf: foe, ref: boss ? 7 : 4, pri: boss ? 7 : 5, wet: 0.5 }); if (boss) this.vox(e.who, 'effort', { at: 0.02, g: -2 });
    });
    on('hit', e => {
      const o: Opt = { pos: e.pos, pri: 7, wet: 0.7 }, me = e.target === g.player, boss = this.kindOf(e.attacker) === 'boss', H = e.heavy; if (e.dmg <= 0 && !e.blocked) return;
      if (e.blocked) { this.play(H ? 'block_heavy' : 'block', o); this.play('hit_thump', { ...o, g: H ? 0 : -5 }); return; }
      const srf = SKIN.has(e.surface) ? e.surface : me ? 'cloth' : 'flesh', kd = KINDS.has(e.kind) ? e.kind : 'blunt';
      this.play('srf_' + srf, { ...o, g: H ? 1.5 : 0, rate: H ? 0.93 : 1 }); this.play('kind_' + kd, { ...o, g: H ? 1.5 : 0 }); this.play(H || e.killed ? 'hit_thump_heavy' : 'hit_thump', { ...o, g: boss ? 1 : e.killed ? -1 : -1.5, wet: 0.35, pri: 8 }); if (e.killed && !me) this.play('srf_flesh', { ...o, at: 0.035, rate: 0.82, g: -2 });
      if (!e.killed) { if (this.kindOf(e.target) !== 'boss') this.vox(e.target, 'hurt', { at: 0.03 }); else if (this.fresh('bosshurt', H ? 1.6 : 4)) this.vox(e.target, 'hurt', { at: 0.05, g: H ? 0 : -4 }); }
    });
    on('clang', e => { const boss = this.kindOf(e.who) === 'boss', H = e.heavy || boss; this.play(H ? 'clang_heavy' : 'clang', { pos: e.pos, pri: 6, ref: boss ? 7 : 4 }); if (!boss) this.play('ring_off', { pos: e.pos, at: 0.01, pri: 4 }); });
    on('step', e => {
      const k = this.kindOf(e.who), run = e.speed > 3.1, srf = STEPS.has(e.surface) ? e.surface : 'stone', o: Opt = { pos: e.pos, pri: 3, wet: 0.55, pitch: 0.05, g: Math.min(0, (e.speed - 1.6) * 2) };
      if (k === 'boss') { this.play('step_boss', { pos: e.pos, ref: 8, pri: 6, g: Math.min(0, e.speed * 2 - 5), wet: 0.8 }); if (Math.random() < 0.55) this.play('boss_chain', { track: e.who.pos, dy: 3.4, ref: 6, pri: 3, at: 0.05, hrtf: true, g: -2 }); if (Math.random() < 0.45) this.play('boss_bells', { track: e.who.pos, dy: 3.8, ref: 6, pri: 3, at: rnd(0.05, 0.2), hrtf: true, g: -2 }); return; }
      if (k === 'drowned') { this.play('step_drowned', { ...o, hrtf: true }); if (Math.random() < 0.07 && this.fresh('idle' + e.who.id, 5)) this.play('drowned_idle', { track: e.who.pos, dy: 1.5, hrtf: true, pri: 3 }); return; }
      if (k === 'pall') { this.play('step_pall', { ...o, hrtf: true, ref: 5 }); this.play('mail', { ...o, hrtf: true, at: 0.03 }); return; }
      this.play(`step_${srf}_${run ? 'run' : 'walk'}`, { ...o, hrtf: k !== 'player', g: (k === 'player' ? 0 : -2) + (o.g ?? 0) }); if (srf === 'wet' || srf === 'water') this.play('step_stone_walk', { ...o, g: -6 + (o.g ?? 0) });
      this.play(e.side ? 'cloth' : 'gear', { ...o, at: 0.02, pri: 1, g: (run ? 1 : -3) + (k === 'mourner' ? 2 : 0) }); if (k === 'player' && run && Math.random() < 0.4) this.play('mail', { ...o, at: 0.03, pri: 1, g: -6 });
    });
    on('roll', e => { this.play('roll', { pos: e.pos, pri: 5, wet: 0.5 }); this.play('mail', { pos: e.pos, at: 0.12, pri: 2, g: -3 }); });
    on('thud', e => { const boss = this.kindOf(e.who) === 'boss'; if (boss && !e.who.alive) { this.play('boss_fall', { pos: e.pos, ref: 14, pri: 9 }); this.duck(-14, 4); } else this.play(e.heavy ? 'thud_heavy' : 'thud', { pos: e.pos, pri: 6, ref: boss ? 8 : 4 }); });
    on('drink', e => this.play('drink', { track: e.who.pos, dy: 1.5, pri: 6, wet: 0.4 })); on('drinkDone', () => this.play('heal', { pri: 6, wet: 0.4 })); on('drinkEmpty', e => this.play('flask_empty', { track: e.who.pos, dy: 1.3, pri: 6 }));
    on('exhausted', () => { if (this.fresh('breath', 1.6)) this.play('breath_low', { pri: 6, wet: 0.2 }); });
    on('guardBreak', e => { this.drop(e.who); this.play('guard_break', { pos: e.pos, pri: 8, ref: this.kindOf(e.who) === 'boss' ? 9 : 4 }); if (this.kindOf(e.who) === 'boss') this.play('hit_thump_heavy', { pos: e.pos, pri: 8, ref: 9 }); });
    on('death', e => {
      this.drop(e.who); const k = this.kindOf(e.who); this.drops.push({ who: e.who, y: 1e9, v: 0, t: 0 }); if (k === 'boss') { this.play('boss_hurt', { track: e.who.pos, dy: 4, ref: 12, pri: 9, g: 3, rate: 0.85 }); this.play('toll', { track: e.who.pos, dy: 4, ref: 12, pri: 9, rate: 0.94 }); this.duck(-16, 5); return; }
      this.vox(e.who, 'death'); this.after(k === 'player' ? 0.75 : 0.85, () => this.play(k === 'pall' ? 'thud_heavy' : 'bodyfall', { track: e.who.pos, pri: 7, hrtf: k !== 'player' })); if (k === 'player') this.play('toll_soft', { at: 0.35, pri: 8, g: 2, wet: 0.9 });
    });
    on('alert', e => this.vox(e.who, 'alert')); on('lock', e => { if (e.target) this.play('lock', { pri: 6, wet: 0, pitch: 0.01 }); });
    on('tell', e => {
      const k = this.kindOf(e.who); if (k === 'boss') { this.drop(e.who); const id = BOSS_TELLS[e.attack] ?? 'tell_haul'; const v = this.play(id, { track: e.who.pos, dy: 3.2, cue: e.lead, ref: 11, pri: 8, hrtf: true, wet: 0.6, pitch: 0.012 }); if (v) this.tellV.set(e.who, v); return; }
      if (k === 'player') { this.play('cloth', { track: e.who.pos, dy: 1.2, pri: 2 }); if (/_h$|_run$|_l3$/.test(e.attack) || Math.random() < 0.3) this.vox(e.who, 'effort', { at: Math.max(0, e.lead - 0.06), g: /_h$/.test(e.attack) ? 2 : -2 }); return; }
      this.play(k === 'pall' ? 'mail' : 'cloth', { track: e.who.pos, dy: 1.2, pri: 3, hrtf: true, g: 4 }); this.vox(e.who, 'attack', { at: Math.max(0, e.lead - 0.22) });
    });
    on('impact', e => {
      const o: Opt = { pos: e.pos, ref: 9, pri: 9, wet: 0.9 }; if (e.kind === 'slam') { this.play('slam', { ...o, g: Math.min(2, (e.radius - 2) * 2) }); if (e.radius > 2.5) this.play('shockwave', { ...o, at: 0.03, g: -3 }); this.duck(-3, 0.5); } else if (e.kind === 'toll') { if (e.radius < 1) return void this.play('ignite', o); this.play('slam', { ...o, g: -2, rate: 0.92 }); this.play('shockwave', { ...o, at: 0.02 }); this.play('toll', { ...o, at: 0.01, g: -1, ref: 12 }); this.duck(-5, 1.1); } else if (e.kind === 'fire') this.play('ignite', { ...o, pri: 8 }); else if (e.kind === 'stomp') this.play('stomp', o); else this.play('ember_land', { ...o, ref: 6, pri: 6 });
    });
    on('wave', e => { this.waves.push({ pos: e.pos.clone(), t0: this.t, speed: e.speed, maxR: e.maxR, r0: e.r0, fire: e.fire }); });
    on('fall', e => this.play('ember_fall', { pos: e.pos, dy: 1.5, cue: e.delay, pri: 5, ref: 6, hrtf: true }));
    on('burn', e => { const L = this.man.loops.fire, b = L && this.bufs.get(L.f); if (!b) return; this.fires = this.fires.filter(v => this.voices.includes(v)); if (this.fires.length > 3) { let k = 0; this.fires.forEach((v, i) => { if (v.end < this.fires[k].end) k = i; }); this.stop(this.fires.splice(k, 1)[0], 0.4); } const v = this.play('fire', { loop: b, la: L.a, lb: L.b, life: e.life, pos: e.pos, dy: 0.4, ref: 3.5, g: 12 + Math.min(3, e.radius), pri: 4, wet: 0.3 }); if (v) this.fires.push(v); });
    on('toll', e => { const k = e.strength; this.play(k < 0.45 ? 'toll_soft' : k < 0.85 ? 'toll' : 'toll_great', { pos: e.pos, ref: 13, pri: 9, g: k < 0.45 ? (k - 0.35) * 14 : k < 0.85 ? (k - 0.7) * 10 : (k - 1) * 8, wet: 1, pitch: 0.006 }); this.duck(-3 - 5 * k, 0.8 + 1.6 * k); });
    on('bossStart', e => { this.boss = e.boss as any; this.heat = -1; }); on('bossPhase', e => { this.play('roar', { track: e.boss.pos, dy: 4, ref: 14, pri: 9 }); this.play('ignite', { track: e.boss.pos, dy: 3.6, ref: 10, pri: 8, at: 0.5 }); this.duck(-6, 2.2); }); on('bossEnd', () => { this.boss = null; });
    on('checkpoint', e => { this.play('lamp', { pri: 8 }); if (e.first) this.play('vigil', { pri: 9, at: 0.25 }); this.lampOn(); }); on('rest', e => { this.play(e.phase === 'in' ? 'rest_in' : 'rest_out', { track: g.player?.pos, dy: 0.6, pri: 6 }); if (e.phase === 'in') { this.play('amb_bell', { at: 1.2, g: 5, pri: 5 }); this.lampOn(); } });
    on('pickup', e => { const arm = e.id === 'greatsword' || e.id === 'pike' || e.id === 'sword'; this.play(arm ? 'relic' : 'pickup', { pri: 8 }); if (arm) this.duck(-8, 4); }); on('weapon', e => { if (g.player) this.play('draw', { track: g.player.pos, dy: 1.2, pri: 6, rate: e.id === 'greatsword' ? 0.8 : e.id === 'pike' ? 1.08 : 1 }); });
    on('obols', e => { if (e.pos) this.play('obols', { pri: 5, wet: 0.2, g: Math.min(4, e.amount / 120) }); }); on('obolsLost', e => this.play('obols_lost', { pos: e.pos, pri: 6 })); on('obolsRecovered', () => { this.play('obols_back', { pri: 8 }); });
    on('gate', e => { if (e.phase === 'start') { this.play('lever', { track: g.player?.pos, dy: 1, pri: 7 }); this.play('gate_open', { pos: e.pos, dy: 1.6, at: 0.4, pri: 8, ref: 7 }); } }); on('locked', () => this.play('gate_locked', { track: g.player?.pos, dy: 1.2, pri: 7 }));
    on('fog', e => { this.play('fog', { pri: 8, g: e.phase === 'enter' ? 0 : -8 }); this.want === 'none' && this.duck(-3, 1); }); on('area', e => this.setPlace(e.id)); on('hush', () => this.hush());
    on('respawn', () => { for (const v of [...this.voices]) if (v.pri < 9) this.stop(v, 0.5); this.waves.length = this.drops.length = this.later.length = this.fires.length = 0; this.tellV.clear(); this.lamp = null; this.boss = null; });
  }
  private drop(a: Actor) { const v = this.tellV.get(a); if (v) { this.tellV.delete(a); if (v.end > this.w.currentTime + 0.05) this.stop(v, 0.12); } }
  private lampOn() { const A = this.world?.anchors?.vigil, L = this.man.loops.fire, b = L && this.bufs.get(L.f); if (!A || !b || (this.lamp && this.voices.includes(this.lamp))) return; this.lamp = this.play('fire', { loop: b, la: L.a, lb: L.b, life: 36000, pos: A.pos, dy: 1.2, ref: 1.6, g: 4, pri: 5, wet: 0.2, rate: 1.3 }); }

  // ---- places
  private setPlace(id: string, now = false) {
    const p = PLACES[id]; if (!p || id === this.placeId) return; this.placeId = id; this.place = p; this.far = p.far.map(([, every]) => rnd(0.4, 1.4) * every); this.setRoom(p.ir, now); this.setBed(p, now);
  }
  private setRoom(k: string, now: boolean) {
    this.room = k; const d = this.man.ir[k]; if (!d) return; const n = this.w.currentTime, T = now ? 0.05 : 1.2; for (const [id, r] of this.rooms) if (id !== k) { r.g.gain.cancelScheduledValues(n); r.g.gain.setTargetAtTime(0, n, T / 2); r.out = this.t + 7; }
    const go = () => { if (this.room !== k) return; let r = this.rooms.get(k); if (!r) { const b = this.bufs.get(d.f); if (!b) return; const conv = this.w.createConvolver(); conv.normalize = false; conv.buffer = b; const g = this.w.createGain(); g.gain.value = 0; conv.connect(g); g.connect(this.sfxBus); this.rooms.set(k, (r = { conv, g, out: 0 })); } if (r.out >= 0) { this.wetIn.connect(r.conv); } r.out = Infinity; const t = this.w.currentTime; r.g.gain.cancelScheduledValues(t); r.g.gain.setTargetAtTime(d.g * ROOM, t, T / 2); };
    if (this.bufs.has(d.f)) go(); else void this.load(d.f).then(go);
  }
  private setBed(p: (typeof PLACES)[string], now: boolean) {
    const L = this.man.loops[p.bed]; if (!L || this.bare) return; const lv = db(p.bg + 6); if (this.bed?.k === p.bed) { this.glide(this.bed.g.gain, lv, 1); return; }
    void this.load(L.f).then(b => { if (!b || this.place !== p) return; const n = this.w.currentTime, T = now ? 0.6 : 1.3; if (this.bed) { this.bed.g.gain.setTargetAtTime(0, n, T); this.bed.src.stop(n + T * 6); } const s = this.w.createBufferSource(); s.buffer = b; s.loop = true; s.loopStart = L.a; s.loopEnd = L.b; const g = this.w.createGain(); g.gain.value = 0; g.gain.setTargetAtTime(lv, n, T); s.connect(g); g.connect(this.bedBus); s.start(n, rnd(L.a, L.b)); this.bed = { k: p.bed, src: s, g }; });
  }

  // ---- score
  music(s: MusicState, fade = 1.5) { if (this.want === s) return; this.want = s; if (s === 'boss1') this.ducks.length = 0; /* the fight opens on his third toll: nothing may sit on the first bar */ const f = this.songFiles(s); if (s === 'none' || !f.length) return this.leave(fade); if (f.every(x => this.bufs.has(x))) this.start(s, fade); else void Promise.all(f.map(x => this.load(x))).then(() => { if (this.want === s) this.start(s, fade); }); if (s === 'explore' && this.live) this.forget('title'); }
  /** decoded audio is large: a song that will not come back soon is dropped and decoded again when it is wanted */
  private forget(s: string) { for (const f of this.songFiles(s)) { this.bufs.delete(f); this.jobs.delete(f); } }
  private leave(fade: number, at = this.m.currentTime) { const q = this.song; if (!q) return; this.song = null; q.g.gain.cancelScheduledValues(at); q.g.gain.setTargetAtTime(0, at, Math.max(0.015, fade / 3.5)); for (const x of q.stems) try { x.src.stop(at + fade * 2 + 0.1); } catch { /* over */ } }
  private start(s: MusicState, fade: number) {
    const M = this.man.music[s], c = this.m; let at = c.currentTime + (s === 'boss1' ? 0.015 : 0.06), body = at; const q = this.song, turn = s === 'boss2' && q?.s === 'boss1';
    if (turn) { at = q!.t0 + Math.ceil((at - q!.t0) / q!.bar) * q!.bar; this.leave(0.12, at); } else { if (q?.s === s) return; this.leave(fade, c.currentTime); }
    const g = c.createGain(), lv = db(M.g); if (turn || !M.loop || fade < 0.3 || s === 'boss1') g.gain.value = lv; else { g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(lv, at + fade); } g.connect(this.duckG); const stems: { src: AudioBufferSourceNode; g: GainNode }[] = []; const add = (f: string, t: number, off: number, loop: boolean, vol: number) => { const b = this.bufs.get(f); if (!b) return; const src = c.createBufferSource(), x = c.createGain(); src.buffer = b; x.gain.value = vol; if (loop) { src.loop = true; src.loopStart = M.a; src.loopEnd = M.b; } src.connect(x); x.connect(g); src.start(t, off); stems.push({ src, g: x }); };
    if (M.intro && turn) { add(M.intro, at, 0, false, 1); body = at + (M.introLen ?? 0); } else body = at; this.heat = -1; M.stems.forEach((f, i) => add(f, body, M.loop ? M.a : 0, M.loop, i ? 0.0001 : 1)); if (M.intro && turn) { const x = stems.shift()!; stems.push(x); } this.song = { s, g, stems, t0: body, bar: M.bar || 1, end: M.loop ? Infinity : body + 60 };
  }
  /** second stem of the fight: comes up as he is worn down */
  private warm() { const q = this.song; if (!q || (q.s !== 'boss1' && q.s !== 'boss2') || !q.stems[1]) return; const b = this.boss, k = b ? 1 - Math.max(0, b.hp) / b.maxHp : 0; const want = q.s === 'boss1' ? Math.min(1, Math.max(0.12, (k - 0.08) / 0.3)) : Math.min(1, 0.45 + Math.max(0, k - 0.45) * 1.3); if (Math.abs(want - this.heat) > 0.03) { this.heat = want; q.stems[1].g.gain.setTargetAtTime(want, this.m.currentTime, 0.9); } }

  // ---- voice, interface
  say(id: string, pos?: Vector3): VoiceLine | null {
    const l = this.lines[id], d = this.man.lines[id]; if (!l) return null; this.hush(); this.sayId = id; this.duck(l.who === 'ormund' ? -5 : -7, l.dur + 0.3, true);
    const go = (b: AudioBuffer | null) => { if (!b || this.sayId !== id || !this.awake) return; const c = this.w, s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.connect(g); let pan: PannerNode | null = null; if (pos && l.who === 'ormund') { pan = c.createPanner(); pan.panningModel = 'equalpower'; pan.distanceModel = 'inverse'; pan.refDistance = 16; pan.rolloffFactor = 0.6; pan.positionX.value = pos.x; pan.positionY.value = pos.y; pan.positionZ.value = pos.z; g.connect(pan); pan.connect(this.voiceBus); g.gain.value = db(3); const w = c.createGain(); w.gain.value = 0.25 * this.place.wet; g.connect(w); w.connect(this.wetIn); } else g.connect(this.voiceBus); s.start(); this.line = { src: s, g, pan, pos: pos ?? null, end: c.currentTime + b.duration }; };
    const b = this.bufs.get(d.f); if (b) go(b); else void this.load(d.f).then(go); return l;
  }
  hush() { this.sayId = ''; const q = this.line; if (!q) return; this.line = null; const n = this.w.currentTime; q.g.gain.cancelScheduledValues(n); q.g.gain.setTargetAtTime(0, n, 0.07); try { q.src.stop(n + 0.4); } catch { /* over */ } for (const d of this.ducks) if (d.all) d.until = 0; }
  ui(k: 'move' | 'select' | 'back' | 'open') { const e = this.man.sfx['ui_' + k], b = e && this.bufs.get(this.man.banks[e.b]); if (!b || (this.live && this.m.state !== 'running')) return; const c = this.m, [o, d] = e.c[this.pick('ui_' + k, e.c.length)], s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.playbackRate.value = rnd(0.985, 1.015); g.gain.value = db(e.g); s.connect(g); g.connect(this.uiBus); s.start(0, o, d); }

  // ---- frame
  update(dt: number, rawDt: number) {
    const g = this.game, c = this.w; this.t += dt; const cam = g.cam?.cam; if (cam) { const l = c.listener; cam.getWorldPosition(this.ears); cam.getWorldDirection(this.fwd); this.up.set(0, 1, 0).applyQuaternion(cam.quaternion); if (l.positionX) { l.positionX.value = this.ears.x; l.positionY.value = this.ears.y; l.positionZ.value = this.ears.z; l.forwardX.value = this.fwd.x; l.forwardY.value = this.fwd.y; l.forwardZ.value = this.fwd.z; l.upX.value = this.up.x; l.upY.value = this.up.y; l.upZ.value = this.up.z; } else { l.setPosition(this.ears.x, this.ears.y, this.ears.z); l.setOrientation(this.fwd.x, this.fwd.y, this.fwd.z, this.up.x, this.up.y, this.up.z); } }
    const now = c.currentTime;
    for (const v of this.voices) {
      if (!v.pan) continue; if (v.track) { v.pos.copy(v.track); v.pos.y += v.dy; v.pan.positionX.value = v.pos.x; v.pan.positionY.value = v.pos.y; v.pan.positionZ.value = v.pos.z; }
      if (v.lp && v.end - now > 0.25 && (v.chk -= rawDt) < 0) { v.chk = 0.22; const o = v.pos.distanceTo(this.ears) > 2.5 && this.blocked(v.pos); if (o !== v.occ) { v.occ = o; v.lp.frequency.setTargetAtTime(o ? 900 : 20000, now, 0.12); } if (v.send) v.send.gain.setTargetAtTime(this.wetOf(v.wet, v.ref, v.pos.distanceTo(this.ears)), now, 0.1); }
    }
    for (let i = this.later.length - 1; i >= 0; i--) if (this.later[i].t <= this.t) { const [x] = this.later.splice(i, 1); x.f(); }
    const p = g.player?.pos;
    for (let i = this.waves.length - 1; i >= 0; i--) { const w = this.waves[i], r = w.r0 + (this.t - w.t0) * w.speed; if (!p || r > w.maxR) { this.waves.splice(i, 1); continue; } const dx = p.x - w.pos.x, dz = p.z - w.pos.z, d = Math.hypot(dx, dz) || 1, eta = (d - r) / w.speed; if (eta < 0.5 && d < w.maxR + 1) { this.waves.splice(i, 1); if (eta < -0.05) continue; const k = Math.max(0, d - 1.5) / d; this.play('wave_pass', { pos: this.tmp.set(w.pos.x + dx * k, w.pos.y + 0.3, w.pos.z + dz * k).clone(), cue: Math.max(0, eta), pri: 7, ref: 5, g: w.fire ? 1 : 0 }); if (w.fire) this.play('ember_land', { pos: this.tmp, at: Math.max(0, eta - 0.05), pri: 5, g: -7, ref: 5 }); } }
    for (let i = this.drops.length - 1; i >= 0; i--) { const d = this.drops[i], n = (d.who as unknown as { dropped: { node: { position: Vector3 } } | null }).dropped?.node; d.t += dt; if (d.t > 3.5) { this.drops.splice(i, 1); continue; } if (!n || dt <= 0) continue; const v = (n.position.y - d.y) / dt; if (d.v < -1.2 && v > d.v * 0.4 && d.y < 1e8) { this.drops.splice(i, 1); this.play('weapon_drop', { pos: n.position, pri: 5, ref: this.kindOf(d.who) === 'boss' ? 9 : 4, rate: d.who.weaponId === 'spade' || d.who.weaponId === 'greatsword' ? 0.82 : 1 }); continue; } d.v = v; d.y = n.position.y; }
    if ((this.slowT -= rawDt) < 0) {
      this.slowT = 0.2; const a = p && this.world?.area(p); if (a) this.setPlace(a.id); for (const [k, r] of this.rooms) if (k !== this.room && r.out > 0 && r.out < this.t) { try { this.wetIn.disconnect(r.conv); } catch { /* was never attached */ } r.out = 0; }
      this.warm(); const sl = g.slow; if (sl !== this.slow) { this.slow = sl; this.tone.frequency.setTargetAtTime(sl < 0.9 ? 1500 : 20000, now, sl < 0.9 ? 0.05 : 0.25); }
      let m = 1, b = 1; for (let i = this.ducks.length - 1; i >= 0; i--) { const d = this.ducks[i]; if (d.until < this.t) { this.ducks.splice(i, 1); continue; } m = Math.min(m, d.g); if (d.all) b = Math.min(b, d.g); } if (m !== this.duckNow) { this.duckG.gain.setTargetAtTime(m, this.m.currentTime, m < this.duckNow ? 0.07 : 0.55); this.duckNow = m; } if (b !== this.bedNow) { this.bedDuck.gain.setTargetAtTime(b, now, 0.3); this.bedNow = b; }
      if (p && this.awake && !this.bare) this.distance(p);
    }
    const q = this.line; if (q && q.pan && q.pos) { /* he speaks from where he stood when the line began: the shot may cut away */ } if (q && q.end < now) this.line = null;
  }
  /** scattered far sounds, and the bell under the sea every 40 to 70 seconds */
  private distance(p: Vector3) {
    const fight = !!this.boss; this.place.far.forEach(([id, every, near, spread], i) => { if ((this.far[i] -= 0.2) > 0) return; this.far[i] = every * rnd(0.55, 1.5); if (fight) return; const a = rnd(0, 6.283), r = rnd(near, spread); this.play(id, { pos: this.tmp2.set(p.x + Math.cos(a) * r, p.y + rnd(1, 7), p.z + Math.sin(a) * r).clone(), pri: 1, ref: 6, bus: this.bedBus, wet: 1.6, hrtf: true, pitch: 0.08 }); });
    if ((this.bellT -= 0.2) < 0) { this.bellT = rnd(40, 70); if (!fight) this.play('amb_bell', { pri: 2, bus: this.bedBus, wet: 0.6, pitch: 0.004 }); }
  }
}
/** level of the reverb return against the dry signal, for unit-energy rooms */
const ROOM = 0.5;
