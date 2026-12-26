// The whole game on the scripted, fixed-step test API: used by bots, area shots and contact sheets.
// ?stub=1 grey stand-ins, ?stub=audio,vfx only those, ?live=1 real time, ?lite=1 cheapest rendering for bots
import * as THREE from 'three';
import { boot, run, type Parts } from '../boot';
import { HitDebug } from '../combat/debug';
import { createUi } from '../ui/ui';
import { buildWorld } from '../world/level';
import { TestApi } from './api';
import { BossBot, RunBot } from './bots';
import { stubAudio, stubPipeline, stubWardrobe } from './stubs';
const q = new URLSearchParams(location.search); const canvas = document.querySelector('canvas')!;
let W: Awaited<ReturnType<typeof stubWardrobe>>; const stub: Parts = { pipeline: stubPipeline, world: async (g, p, on) => { const w = await buildWorld(g, null, on); const f = w.fogGate.set; w.fogGate.set = s => { try { f(s); } catch { /* blockout has no fog mesh */ } }; void p; return w; }, wardrobe: async lib => (W = await stubWardrobe(lib)), boss: async lib => { W ??= await stubWardrobe(lib); return { create: () => W.boss(), clapper: () => W.weapon('clapper') }; }, audio: stubAudio, ui: createUi };
const skip = (q.get('stub') ?? '').split(',').filter(Boolean); const only = skip.length && skip[0] !== '1'; let parts = stub;
if (q.has('lite')) (await import('../actors/cloth')).Cloth.enabled = false; // bots do not look
if (!q.has('stub') || only) { const real = (await import('../parts')).makeParts({ preserve: true, lite: q.has('lite'), dynamicResolution: false }) as any; parts = { ...real }; for (const n of skip) { if (n === 'vfx') delete (parts as any).vfx; else (parts as any)[n] = (stub as any)[n]; } }
const k = await boot(canvas, document.body, parts);
const dbg = new HitDebug(k.game); k.game.systems.push(dbg); let shown = 0; const render = () => { dbg.update(); const d = Math.max(1 / 60, k.game.time - shown); shown = k.game.time; k.pipe.render(d, k.game.time); }; // light and exposure catch up with stepped time
const api = new TestApi(k.game, (k.pipe as any).renderer, render, { spawn: () => { throw new Error('use the yard'); }, dbg }); Object.assign(api, { flow: k.flow, k, THREE, BossBot, RunBot }); (window as any).T = api; k.game.input.script = null;
if (q.has('live')) run(k); else { k.game.input.script = {}; const u = k.game.update.bind(k.game); k.game.update = d => { u(d); k.ui.tick(d); }; } document.title = 'ready';
