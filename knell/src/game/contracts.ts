// Shared interfaces between subsystems. Each subsystem lives in its own folder and only meets the others here and on the event bus.
import type { Object3D, PerspectiveCamera, Scene, Vector3 } from 'three';
import type { Quality } from '../core/settings';
import type { CharacterModel } from '../actors/model';
import type { System } from './game';

export interface Anchor { pos: Vector3; yaw: number }
export type AnchorId =
  | 'wake' | 'vigil' | 'vigilRest' | 'gate' | 'gateLever' | 'greatsword' | 'pike' | 'fogGate' | 'fogInside' | 'arena' | 'bossSpawn'
  | 'b1' | 'b2' | 'b3' | 'c1' | 'c2' | 'c3' | 'd1' | 'd2' | 'e1' | 'e2';
export interface AreaInfo { id: string; name: string }
/** src/world */
export interface WorldApi extends System {
  root: Object3D; anchors: Record<AnchorId, Anchor>;
  gate: { open: (instant?: boolean) => void; close: () => void; isOpen: boolean };
  /** sealed: solid wall of fog seen before the first entry and during the fight; open: can be walked through (after an interact); gone: after victory */
  fogGate: { set: (s: 'closed' | 'fight' | 'gone') => void };
  vigil: { light: (on: boolean, instant?: boolean) => void };
  arena: { center: Vector3; radius: number; setPhase: (p: 0 | 1 | 2, seconds?: number) => void };
  area: (p: Vector3) => AreaInfo | null; /** lowest walkable height minus a margin; below it the player has fallen out */ killY: number;
  reset: () => void;
}
export type MoodId = 'title' | 'dusk' | 'cloister' | 'nave' | 'boss1' | 'boss2' | 'death' | 'victory';
/** src/render */
export interface PipelineApi {
  setQuality: (q: Quality) => void; setMood: (m: MoodId, seconds: number) => void; mood: MoodId; resize: (w: number, h: number, dpr: number) => void;
  render: (dt: number, time: number) => void; /** contact-sheet cameras: same lighting, any size */ renderFrom: (cam: PerspectiveCamera) => void;
  /** pooled local light that also lights the fog; free it when done */ light: (o: { pos: Vector3; color: number; intensity: number; radius: number; flicker?: number }) => LightHandle;
  /** 0..1 full-screen effects */ fx: { fade: number; fadeColor: number; vignette: number; desaturate: number; hurt: number; blur: number; letterbox: number }; sunDir: Vector3; /** what the near shadow map follows */ focus?: Vector3 | null; scene: Scene; info: () => { calls: number; tris: number; textures: number };
}
export interface LightHandle { pos: Vector3; color: number; intensity: number; radius: number; free: () => void }
export type MusicState = 'none' | 'title' | 'explore' | 'boss1' | 'boss2' | 'victory' | 'death';
export interface VoiceLine { id: string; who: 'narrator' | 'ormund'; ja: string; en: string; dur: number }
/** src/audio */
export interface AudioApi extends System { unlock: () => Promise<void>; music: (s: MusicState, fade?: number) => void; /** resolves to the line so the caller can time subtitles */ say: (id: string, pos?: Vector3) => VoiceLine | null; hush: () => void; ui: (k: 'move' | 'select' | 'back' | 'open') => void; lines: Record<string, VoiceLine>; suspend: (v: boolean) => void }
export interface MenuActions { start: () => void; resume: () => void; quit: () => void; levelUp: (stat: 'vigor' | 'endurance' | 'strength') => boolean; leaveRest: () => void; levelCost: () => number }
/** src/ui */
export interface UiApi extends System {
  title: (show: boolean) => void; pause: (show: boolean) => void; rest: (show: boolean) => void; hud: (show: boolean) => void;
  banner: (k: 'death' | 'victory' | 'vigil' | 'recovered', hold?: number) => void; area: (name: string) => void; toast: (t: { title: string; sub?: string }) => void;
  subtitle: (l: VoiceLine | null) => void; bossBar: (b: { name: string; sub?: string; hp: () => number; max: number } | null) => void; loading: (k: number, done?: boolean) => void; skipHint: (show: boolean, k?: number) => void; hint: (text: string | null) => void; menuOpen: boolean; /** area, banner, toast, hint and prompt go at once */ clearStage: () => void; /** run menus and timers on the caller's clock instead of their own */ tick: (dt: number) => void;
}
/** src/actors/wardrobe.ts : every dressed character and weapon, already re-materialled into the game's palette */
export type CharacterId = 'player' | 'mourner' | 'drowned' | 'pallbearer' | 'ormund';
export type WeaponModelId = 'sword' | 'greatsword' | 'pike' | 'spade' | 'clapper' | 'mournblade';
export interface DressedModel extends CharacterModel { /** 0 solid .. 1 gone, burns away as ash */ dissolve: (k: number) => void; /** wet highlight / hit flash 0..1, decays by itself */ flash?: (k: number) => void }
export interface BossModel extends DressedModel { /** ember light inside the bell, 0..1; rises during wind-ups */ glow: (k: number) => void; /** 1 = cracked, 2 = burning */ phase: (p: 1 | 2, seconds: number) => void; /** bell ring visual shudder */ toll: (k: number) => void }
export interface WardrobeApi { character: (id: CharacterId, variant?: number) => DressedModel; boss: () => BossModel; weapon: (id: WeaponModelId) => Object3D; prop: (id: 'flask') => Object3D }
