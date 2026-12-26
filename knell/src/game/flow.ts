import { Quaternion, Vector3, type Object3D } from 'three';
import type { ClipLibrary } from '../anim/clips';
import { Foe } from '../actors/foe';
import { FOES } from '../actors/foes';
import { Ormund } from '../actors/ormund';
import { ORMUND_SCALE } from '../actors/ormund-rig';
import { Player } from '../actors/player';
import { WEAPONS } from '../combat/weapons';
import { Director } from '../cutscene/director';
import { bossIntro, ending, opening } from '../cutscene/scenes';
import { clamp01, distXZ, yawOf } from '../core/math';
import type { Game, Interactable, System } from './game';
import type { AnchorId, AudioApi, BossModel, MenuActions, MoodId, PipelineApi, UiApi, WardrobeApi, WorldApi } from './contracts';

export interface Kit { game: Game; lib: ClipLibrary; world: WorldApi; pipe: PipelineApi; ui: UiApi; audio: AudioApi | null; wardrobe: WardrobeApi; boss: () => BossModel; clapper: () => Object3D }
export type Phase = 'title' | 'opening' | 'play' | 'rest' | 'dying' | 'bossIntro' | 'ending';
const POST: { id: string; at: AnchorId; group: string; variant?: number }[] = [
  { id: 'drowned', at: 'b1', group: 'b' }, { id: 'drowned', at: 'b2', group: 'b', variant: 1 }, { id: 'mourner', at: 'b3', group: 'b2' },
  { id: 'drowned', at: 'c1', group: 'c', variant: 1 }, { id: 'mourner', at: 'c2', group: 'c' }, { id: 'drowned', at: 'c3', group: 'c' },
  { id: 'pallbearer', at: 'd1', group: 'd' }, { id: 'drowned', at: 'd2', group: 'd', variant: 2 }, { id: 'mourner', at: 'e1', group: 'e' }, { id: 'mourner', at: 'e2', group: 'e', variant: 1 },
];
const MOOD: Record<string, MoodId> = { vigil: 'dusk', processional: 'dusk', cloister: 'cloister', nave: 'nave', gallery: 'dusk', stair: 'dusk', belfry: 'boss1' };
/** Owns the run: where the player respawns, who is alive, what has been opened, and which screen is up. */
export class Flow implements System {
  phase: Phase = 'title'; boss: Ormund; dir: Director; lit = false; seenIntro = false; bossDown = false; fighting = false; lost: { amount: number; pos: Vector3 } | null = null; level = 0; deaths = 0; clock = 0; private pickups = new Map<string, Object3D>(); private T = 0; private area = ''; private areaT = 0; private fadeTo = 0; private fadeV = 2; private mood: MoodId = 'title'; private seenAreas = new Set<string>(); private quick = false; private overflow = 0;
  constructor(public k: Kit) {
    const { game: g, lib, wardrobe: w, world, ui } = k; this.dir = new Director(g, k.pipe, ui, () => k.audio);
    const p = (g.player = new Player(g, lib, { name: 'the Unrung', team: 'player', model: w.character('player'), hp: 100, poise: 30 })); k.pipe.focus = p.pos; for (const id of ['sword', 'greatsword', 'pike'] as const) p.equip(id, w.weapon(id)); p.owned = ['sword']; p.use('sword');
    const a = world.anchors; this.boss = new Ormund(g, lib, { name: 'Ormund', team: 'foe', model: k.boss(), scale: ORMUND_SCALE, radius: 0.95, hp: 1280, poise: 230, mass: 40 }); this.boss.setWeapon(k.clapper()); this.boss.home.copy(a.bossSpawn.pos); this.boss.homeYaw = a.bossSpawn.yaw; this.boss.arenaCentre.copy(world.arena.center); this.boss.arenaR = world.arena.radius - 2; this.boss.onDeath = () => this.bossDies(); this.boss.reset(); g.foes.push(this.boss);
    this.wire(); this.toTitle(true);
  }
  // ---- world contents
  private spawnFoes() {
    const g = this.k.game; for (const f of [...g.foes]) if (f instanceof Foe) { f.dispose(); g.foes.splice(g.foes.indexOf(f), 1); }
    for (const q of POST) { const d = FOES[q.id], a = this.k.world.anchors[q.at]; const f = new Foe(g, this.k.lib, { name: d.name, team: 'foe', model: this.k.wardrobe.character(d.model as 'drowned', q.variant ?? 0), scale: d.scale, radius: d.radius, hp: d.hp, poise: d.poise, mass: d.mass }, d); const m = f.model as ReturnType<WardrobeApi['character']>; if (d.weapon) f.setWeapon(this.k.wardrobe.weapon(d.weapon.model as 'spade')); f.group = q.group; f.fade = k => m.dissolve(k); f.spawn(a.pos, a.yaw); g.foes.push(f); }
  }
  private addPickup(id: 'greatsword' | 'pike', q: Quaternion, lift: Vector3) {
    const g = this.k.game, a = this.k.world.anchors[id]; const n = this.k.wardrobe.weapon(id); n.position.copy(a.pos).add(lift); n.quaternion.copy(q); g.scene.add(n); this.pickups.set(id, n);
    g.interactables.push({ id, pos: a.pos.clone(), radius: 1.9, prompt: id === 'pike' ? 'Take up the pike' : 'Draw the blade', enabled: () => this.phase === 'play' && this.pickups.has(id), use: () => {
      const p = g.player; this.face(a.pos); p.setState('cine'); p.anim.play({ clip: 'interact', warp: [[0, 0.1], [0.5, 0.9], [1.1, 1.7], [1.5, 2.3]], blendIn: 0.2 });
      g.after(0.55, () => { g.scene.remove(n); this.pickups.delete(id); if (!p.owned.includes(id)) p.owned.push(id); g.bus.emit('pickup', { id, name: WEAPONS[id].name, pos: a.pos.clone() }); this.k.ui.toast({ title: WEAPONS[id].name, sub: id === 'pike' ? 'Long, narrow, patient. It punishes from outside their reach.' : 'Slow and final. It breaks what a sword only cuts.' }); }); g.after(1.4, () => { p.anim.stop(0.25); p.setState('move'); });
    } });
  }
  private face(t: Vector3) { const p = this.k.game.player; p.yaw = yawOf(t.x - p.pos.x, t.z - p.pos.z); }
  private wire() {
    const { game: g, world: w, ui } = this.k; const A = w.anchors; const I = (i: Interactable) => g.interactables.push(i); const play = () => this.phase === 'play' && !this.fighting;
    I({ id: 'vigil', pos: A.vigil.pos.clone(), radius: 2.1, get prompt() { return 'Light the Vigil'; }, enabled: () => play() && !this.lit, use: () => this.kindle() });
    I({ id: 'rest', pos: A.vigil.pos.clone(), radius: 2.1, prompt: 'Keep the Vigil', enabled: () => play() && this.lit, use: () => this.rest() });
    I({ id: 'lever', pos: A.gateLever.pos.clone(), radius: 1.7, prompt: 'Lift the bar', enabled: () => play() && !w.gate.isOpen && g.player.pos.z > A.gate.pos.z + 0.4, use: () => this.openGate() });
    I({ id: 'gate', pos: A.gate.pos.clone(), radius: 2.0, prompt: 'Try the gate', enabled: () => play() && !w.gate.isOpen && g.player.pos.z < A.gate.pos.z, use: () => { g.bus.emit('locked', { id: 'gate' }); ui.toast({ title: 'Barred from the far side' }); } });
    I({ id: 'fog', pos: A.fogGate.pos.clone(), radius: 2.2, prompt: 'Pass through the fog', enabled: () => play() && !this.bossDown && g.player.pos.z < A.fogGate.pos.z + 0.8, use: () => this.enterFog() });
    I({ id: 'obols', pos: new Vector3(), radius: 1.9, prompt: 'Recover your obols', enabled: () => !!this.lost && this.phase === 'play', use: () => this.recover() });
    const down = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.25)); this.pickup = () => { for (const [, n] of this.pickups) g.scene.remove(n); this.pickups.clear(); for (const id of ['greatsword', 'pike']) { const i = g.interactables.findIndex(x => x.id === id); if (i >= 0) g.interactables.splice(i, 1); } this.addPickup('greatsword', down, new Vector3(0, 1.12, 0)); this.addPickup('pike', new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2 - 0.04), new Vector3(0.1, 0.06, 0)); };
    g.bus.on('death', e => { if (e.who === g.player) this.playerDies(); else if (e.who instanceof Foe) { const n = e.who.def.obols, pos = e.who.pos.clone(); g.after(0.7, () => { if (!g.player.alive) return; g.player.obols += n; g.bus.emit('obols', { amount: n, total: g.player.obols, pos }); }); } });
    g.bus.on('bossPhase', () => { w.arena.setPhase(2, 2.4); this.setMood('boss2', 2.2); this.k.audio?.music('boss2', 1.2); g.after(0.5, () => this.dir.say('or_phase2', this.boss.bonePos('head'))); });
    g.bus.on('say', e => this.dir.say(e.id, e.pos));
  }
  private pickup = () => {};
  private setMood(m: MoodId, s: number) { if (m === this.mood) return; this.mood = m; this.k.pipe.setMood(m, s); }
  private fade(to: number, seconds: number) { this.fadeTo = to; this.fadeV = 1 / Math.max(0.01, seconds); }
  // ---- screens
  toTitle(first = false) {
    const { game: g, world: w, ui, audio } = this.k; g.clearTimers(); g.hazards.clear(); g.slow = 1; g.paused = false; this.phase = 'title'; this.fighting = false; this.lit = false; this.seenIntro = false; this.bossDown = false; this.lost = null; this.level = 0; this.deaths = 0; this.area = ''; this.seenAreas.clear(); w.reset(); w.vigil.light(false, true); w.fogGate.set('closed'); w.arena.setPhase(0, 0);
    const p = g.player; p.obols = 0; p.stats = { vigor: 0, endurance: 0, strength: 0 }; this.applyStats(); p.owned = ['sword']; p.revive(w.anchors.wake.pos, w.anchors.wake.yaw); p.use('sword'); p.control = false; p.setState('cine'); this.pickup(); this.spawnFoes(); this.boss.reset();
    ui.hud(false); ui.bossBar(null); ui.title(true); audio?.hush(); audio?.music('title', 1.5); this.mood = 'dusk'; this.setMood('title', first ? 0 : 0.01); const t0 = w.anchors.wake; void t0; this.titleCam(); this.k.pipe.fx.fade = 1; this.fade(0, 2.2);
  }
  private titleCam() { let t = 0; this.k.game.cam.override = (c, dt) => { t += dt; const u = Math.sin(t * 0.06) * 0.5; c.position.set(3.1 + u * 0.5, 1.05 + Math.sin(t * 0.11) * 0.04, 9.4); c.lookAt(-1.4 + u * 0.4, 9.2, 60); c.fov = 40; }; }
  start() { if (this.phase !== 'title') return; const g = this.k.game; this.k.ui.title(false); this.k.audio?.music('none', 1.6); this.fade(1, 0.9); this.phase = 'opening'; g.after(1.1, () => { this.setMood('dusk', 0); this.fade(0, 1.4); this.dir.play(opening(this)); }); }
  /** both the watched and the skipped opening end here, with the player standing where the scene left them */
  begin() { const g = this.k.game, p = g.player; this.phase = 'play'; p.control = true; p.setState('move'); g.input.clear(); this.k.ui.hud(true); this.k.audio?.music('explore', 3); }
  // ---- the Vigil
  private kindle() {
    const { game: g, world: w, ui } = this.k, p = g.player; this.face(w.anchors.vigil.pos); p.setState('cine'); p.anim.play({ clip: 'interact', warp: [[0, 0.1], [0.55, 0.9], [1.3, 1.7], [1.8, 2.4]], blendIn: 0.25 });
    g.after(0.7, () => { this.lit = true; w.vigil.light(true); g.bus.emit('checkpoint', { id: 'vigil', first: true }); ui.banner('vigil'); p.hp = p.maxHp; p.flasks = p.maxFlasks; }); g.after(1.7, () => { p.anim.stop(0.3); p.setState('move'); });
  }
  private rest() {
    const { game: g, ui, world: w } = this.k, p = g.player; this.phase = 'rest'; p.control = false; p.lock = null; this.face(w.anchors.vigil.pos); p.setState('rest'); p.anim.play({ clip: 'kneel', warp: [[0, 0.05], [0.9, 1.1], [1.4, 1.4]], blendIn: 0.35 }); g.bus.emit('rest', { id: 'vigil', phase: 'in' }); this.fadeDip(0.55, 0.35, () => { this.spawnFoes(); p.hp = p.maxHp; p.flasks = p.maxFlasks; p.stamina = p.maxStamina; ui.hud(false); ui.rest(true); });
  }
  private fadeDip(down: number, up: number, mid: () => void) { this.fade(1, down); this.k.game.after(down + 0.08, () => { mid(); this.fade(0, up); }); }
  leaveRest() { if (this.phase !== 'rest') return; const g = this.k.game, p = g.player; this.k.ui.hud(true); g.bus.emit('rest', { id: 'vigil', phase: 'out' }); p.anim.stop(0.45); g.after(0.3, () => { this.phase = 'play'; p.control = true; p.setState('move'); g.input.clear(); }); }
  levelCost() { return 90 + this.level * 45; }
  levelUp(s: 'vigor' | 'endurance' | 'strength') { const p = this.k.game.player, c = this.levelCost(); if (p.obols < c) return false; p.obols -= c; p.stats[s]++; this.level++; this.applyStats(); p.hp = p.maxHp; p.stamina = p.maxStamina; return true; }
  private applyStats() { const p = this.k.game.player; p.maxHp = 100 + p.stats.vigor * 9; p.maxStamina = 100 + p.stats.endurance * 7; }
  private openGate() { const { game: g, world: w } = this.k, p = g.player; this.face(w.anchors.gateLever.pos); p.setState('cine'); p.anim.play({ clip: 'rope_pull', warp: [[0, 0.1], [0.5, 0.6], [1.1, 1.0], [1.6, 1.35]], blendIn: 0.25 }); g.after(0.6, () => w.gate.open()); g.after(1.6, () => { p.anim.stop(0.3); p.setState('move'); this.k.ui.toast({ title: 'The Pilgrim Gate', sub: 'The way back to the Vigil stands open.' }); }); }
  // ---- death and what it leaves behind
  private playerDies() {
    const { game: g, ui, audio } = this.k, p = g.player; if (this.phase === 'dying') return; this.phase = 'dying'; this.T = 0; this.quick = false; this.deaths++; if (this.lost) this.lost = null; const n = p.obols; const spot = this.deathSpot(); if (n > 0) { this.lost = { amount: n, pos: spot }; p.obols = 0; } g.after(0.9, () => { ui.hud(false); ui.banner('death'); audio?.music('death', 0.8); }); this.setMood('death', 2.5); if (this.fighting && this.boss.alive) g.after(0.7, () => this.dir.say(this.deaths % 2 ? 'or_kill_1' : 'or_kill_2', this.boss.bonePos('head'))); g.slow = 0.55; g.after(0.5, () => { g.slow = 1; });
  }
  private deathSpot() { const { game: g, world: w } = this.k, p = g.player; const c = this.fighting ? p.pos.clone() : p.pos.y < w.killY + 2 ? (g.trail[g.trail.length - 4] ?? p.pos).clone() : p.pos.clone(); if (this.fighting) { const d = distXZ(c, w.arena.center), m = w.arena.radius - 1.5; if (d > m) { c.x = w.arena.center.x + ((c.x - w.arena.center.x) / d) * m; c.z = w.arena.center.z + ((c.z - w.arena.center.z) / d) * m; } c.y = w.arena.center.y; } return c; }
  private respawn() {
    const { game: g, world: w, ui, audio } = this.k, p = g.player; g.clearTimers(); g.hazards.clear(); g.slow = 1; const a = this.lit ? w.anchors.vigilRest : w.anchors.wake; if (this.fighting || this.boss.state !== 'dormant') { this.fighting = false; if (!this.bossDown) this.boss.reset(); w.arena.setPhase(0, 0); w.fogGate.set('closed'); ui.bossBar(null); }
    p.revive(a.pos, a.yaw); this.spawnFoes(); g.cam.snap(a.yaw); g.trail.length = 0; this.phase = 'play'; p.control = true; this.mood = 'death'; this.setMood('dusk', 0); audio?.music('explore', 2); ui.hud(true); g.input.clear(); g.bus.emit('respawn', {}); if (this.lost) { const i = g.interactables.find(x => x.id === 'obols')!; i.pos.copy(this.lost.pos); g.bus.emit('obolsLost', { amount: this.lost.amount, pos: this.lost.pos.clone() }); } this.area = ''; this.fade(0, 0.9);
  }
  private recover() { const g = this.k.game, p = g.player, l = this.lost!; p.obols += l.amount; this.lost = null; g.bus.emit('obolsRecovered', { amount: l.amount }); g.bus.emit('obols', { amount: l.amount, total: p.obols, pos: null }); this.k.ui.banner('recovered'); }
  // ---- Ormund
  private enterFog() {
    const { game: g, world: w, audio } = this.k, p = g.player, a = w.anchors; this.phase = 'bossIntro'; p.control = false; p.lock = null; p.setState('cine'); p.yaw = a.fogGate.yaw; g.bus.emit('fog', { phase: 'enter' }); audio?.music('none', 1.5); w.fogGate.set('fight');
    const D = this.seenIntro ? 2.6 : 3.4; g.cam.snap(p.yaw, 0.12); p.walkTo(a.fogInside.pos, D); g.after(D * 0.45, () => g.bus.emit('fog', { phase: 'through' }));
    if (!this.seenIntro) g.after(D * 0.55, () => { this.seenIntro = true; this.dir.play(bossIntro(this)); }); else g.after(D, () => this.engage());
  }
  engage() { const { game: g, world: w, ui, audio } = this.k, p = g.player; p.teleport(w.anchors.fogInside.pos, w.anchors.fogInside.yaw); this.phase = 'play'; this.fighting = true; p.control = true; p.setState('move'); g.input.clear(); this.setMood('boss1', 1.2); w.arena.setPhase(1, 1.5); this.boss.begin(); ui.hud(true); ui.bossBar({ name: 'Ormund, the Bell-Worn', hp: () => Math.max(0, this.boss.hp), max: this.boss.maxHp }); audio?.music('boss1', 0.6); }
  private bossDies() {
    const { game: g, world: w, ui, audio } = this.k; this.bossDown = true; g.slow = 0.22; g.player.invuln = true; audio?.music('none', 2.5); g.after(0.35, () => { g.slow = 1; }); g.after(1.4, () => this.dir.say('or_death', this.boss.bonePos('head'))); g.after(2.6, () => { this.boss.bm.toll(1); g.bus.emit('toll', { who: this.boss, pos: this.boss.bonePos('head'), strength: 1 }); g.bus.emit('thud', { who: this.boss, pos: this.boss.bonePos('head'), heavy: true }); g.bus.emit('shake', { amount: 0.8, pos: this.boss.pos }); });
    g.after(3.4, () => ui.bossBar(null)); g.after(4.6, () => { this.fighting = false; g.bus.emit('bossEnd', { boss: this.boss }); g.bus.emit('victory', {}); ui.banner('victory'); audio?.music('victory', 0.5); this.setMood('victory', 6); w.arena.setPhase(0, 4); }); g.after(10.5, () => { this.fade(1, 1.2); g.player.control = false; }); g.after(11.8, () => { this.phase = 'ending'; g.player.setState('cine'); this.dir.play(ending(this)); this.fade(0, 1.6); });
  }
  finish() { this.k.game.player.invuln = false; this.k.pipe.fx.fade = 1; this.fadeTo = 1; this.toTitle(); }
  // ---- per frame
  update(dt: number, raw: number) {
    const { game: g, world: w, ui, pipe, audio } = this.k, p = g.player; if (this.phase === 'play') this.clock += dt; this.dir.update(raw); const fx = pipe.fx; fx.fade += Math.max(-raw * this.fadeV, Math.min(raw * this.fadeV, this.fadeTo - fx.fade)); fx.fade = clamp01(fx.fade);
    fx.vignette = 0; fx.desaturate = this.phase === 'dying' ? Math.min(0.8, fx.desaturate + raw * 0.5) : Math.max(0, fx.desaturate - raw * 1.5); fx.hurt = p.alive ? Math.max(0, 1 - p.hp / (p.maxHp * 0.3)) * 0.5 : 0; fx.blur = this.phase === 'rest' ? Math.min(1, fx.blur + raw * 2) : Math.max(0, fx.blur - raw * 3);
    if (this.phase === 'dying') { this.T += raw; if (this.T > 1.9 && g.input.take('confirm', 0.3)) this.quick = true; const end = this.quick ? Math.min(4.3, this.T) : 4.3; if (this.T >= end) this.fade(1, this.quick ? 0.35 : 0.8); if (this.fadeTo === 1 && fx.fade >= 0.999 && this.T > 2.2) this.respawn(); return; }
    if (this.phase === 'play') {
      if (p.alive && p.pos.y < w.killY) p.kill(); if (g.input.take('pause', 0.3) && !ui.menuOpen) this.pause();
      this.areaT -= dt; if (this.areaT <= 0) { this.areaT = 0.25; const a = w.area(p.pos); if (a && a.id !== this.area) { this.area = a.id; g.bus.emit('area', a); if (!this.fighting) { if (!this.seenAreas.has(a.id) && a.id !== 'belfry') { this.seenAreas.add(a.id); ui.area(a.name); } if (a.id !== 'belfry') this.setMood(MOOD[a.id] ?? 'dusk', 2.5); } } }
    }
    void audio;
  }
  pause() { const g = this.k.game; if (this.dir.playing || g.paused) return; g.paused = true; this.k.ui.pause(true); this.k.audio?.suspend(true); }
  resume() { const g = this.k.game; g.paused = false; g.input.clear(); this.k.audio?.suspend(false); }
  actions(): MenuActions { return { start: () => this.start(), resume: () => this.resume(), quit: () => { this.resume(); this.toTitle(); }, levelUp: s => this.levelUp(s), leaveRest: () => this.leaveRest(), levelCost: () => this.levelCost() }; }
}
