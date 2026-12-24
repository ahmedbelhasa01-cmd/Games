import type { PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { ClipLibrary } from './anim/clips';
import { Input } from './core/input';
import { settings } from './core/settings';
import { Flow } from './game/flow';
import { Game } from './game/game';
import type { AudioApi, BossModel, MenuActions, PipelineApi, UiApi, WardrobeApi, WorldApi } from './game/contracts';
import { Physics } from './world/physics';
import type { Object3D } from 'three';

export interface Parts {
  pipeline: (canvas: HTMLCanvasElement, scene: Scene, cam: PerspectiveCamera, game: Game) => Promise<PipelineApi & { renderer: WebGLRenderer; warm?: () => Promise<void> | void }>;
  world: (g: Game, p: PipelineApi, on: (k: number) => void) => Promise<WorldApi>; wardrobe: (lib: ClipLibrary, on: (k: number) => void) => Promise<WardrobeApi>;
  boss: (lib: ClipLibrary) => Promise<{ create: () => BossModel; clapper: () => Object3D }>; audio: (g: Game, w: WorldApi) => Promise<AudioApi>; ui: (g: Game, host: HTMLElement, a: MenuActions, audio: AudioApi | null) => UiApi; vfx?: (g: Game, w: WorldApi, p: PipelineApi) => Promise<void>;
}
/** loads everything behind the title, then hands the frame loop to Flow */
export async function boot(canvas: HTMLCanvasElement, host: HTMLElement, parts: Parts) {
  const ph = await Physics.create(), lib = new ClipLibrary(), input = new Input(canvas), game = new Game(ph, lib, input); let flow: Flow | null = null, audio: AudioApi | null = null;
  // the menus exist before the sound does, so they talk to it through a door that opens later
  const late = new Proxy({} as AudioApi, { get: (_t, k) => { const v = audio?.[k as keyof AudioApi]; return typeof v === 'function' ? v.bind(audio) : k === 'lines' ? {} : v ?? (k === 'unlock' ? async () => {} : () => null); } });
  const A = () => flow!.actions(); const ui = parts.ui(game, host, { start: () => A().start(), resume: () => A().resume(), quit: () => A().quit(), levelUp: s => A().levelUp(s), leaveRest: () => A().leaveRest(), levelCost: () => A().levelCost() }, late); ui.loading(0);
  const prog = [0, 0, 0, 0, 0], put = (i: number, k: number) => { prog[i] = k; ui.loading(prog[0] * 0.1 + prog[1] * 0.4 + prog[2] * 0.25 + prog[3] * 0.15 + prog[4] * 0.1); };
  const [pipe] = await Promise.all([parts.pipeline(canvas, game.scene, game.cam.cam, game), lib.load('./anim/').then(() => put(0, 1))]);
  const [world, wardrobe, boss] = await Promise.all([parts.world(game, pipe, k => put(1, k)), parts.wardrobe(lib, k => put(2, k)), parts.boss(lib).then(b => { put(3, 1); return b; })]);
  audio = await parts.audio(game, world).catch(e => { console.warn('audio unavailable', e); return null; });
  flow = new Flow({ game, lib, world, pipe, ui, audio, wardrobe, boss: boss.create, clapper: boss.clapper }); await parts.vfx?.(game, world, pipe); game.systems.push(world, flow); if (audio) game.systems.push(audio); game.systems.push(ui);
  const fit = () => { const w = innerWidth, h = innerHeight; game.cam.cam.aspect = w / h; pipe.resize(w, h, devicePixelRatio || 1); }; addEventListener('resize', fit); fit(); settings.on(s => pipe.setQuality(s.quality));
  game.update(1 / 60); await pipe.warm?.(); put(4, 1); ui.loading(1, true);
  input.onUnlock = () => { if (flow!.phase === 'play' && !game.paused && !ui.menuOpen) flow!.pause(); }; document.addEventListener('visibilitychange', () => { if (document.hidden) { flow!.pause(); audio?.suspend(true); } else if (!game.paused) audio?.suspend(false); });
  return { game, flow, pipe, world, ui, audio, lib };
}
/** variable frame time, simulated in steps no longer than 1/50 s so fast blades never skip */
export function run(k: Awaited<ReturnType<typeof boot>>) {
  let last = performance.now(); const loop = (now: number) => { let dt = Math.min(0.1, (now - last) / 1000); last = now; const total = dt; if (dt <= 0) dt = 1e-3; const n = Math.ceil(dt / 0.02 - 1e-6); for (let i = 0; i < n; i++) k.game.update(dt / n); if (k.game.paused) k.game.cam.update(0); k.pipe.render(total, k.game.time); requestAnimationFrame(loop); }; requestAnimationFrame(loop);
}
