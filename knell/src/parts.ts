import type { Parts } from './boot';
import { loadOrmund } from './actors/ormund-model';
import { loadWardrobe } from './actors/wardrobe';
import { settings } from './core/settings';
import { RenderPipeline, type PipeOpts } from './render/pipeline';
import { createUi } from './ui/ui';
import { buildWorld } from './world/level';

/** the finished subsystems, as the game ships them */
export const makeParts = (render: PipeOpts = {}): Parts => ({
  pipeline: async (canvas, scene, cam) => { const p = new RenderPipeline(canvas, scene, cam, { quality: settings.v.quality, dynamicResolution: true, ...render }); return p; },
  world: buildWorld, wardrobe: loadWardrobe, boss: loadOrmund, ui: createUi,
  audio: async (g, w) => (await import('./audio/audio')).createAudio(g, w),
  vfx: async (g, w, p) => { g.systems.push(await (await import('./vfx/vfx')).createVfx(g, w, p as RenderPipeline)); },
});
export const parts = makeParts();
