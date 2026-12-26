// The picture: one low sun, haze that carries its light, and a grade. Order of a frame:
//   shadows (near map every frame, far map only when masonry changed) > haze cells > scene (HDR, depth) > half-size occlusion > haze + sky > temporal
//   anti-aliasing > effects layer > bloom > tone, grade, screen effects.
//
// COST at 'high', 1920x1080, counted from the shaders. It is an estimate: no graphics card was available, so it has never been timed on one.
//   scene      up to ~32 fetches per lit pixel: 8 blocker + 12 filter taps near, 0-8 far, 1 sky visibility, 2 reflection, 3-4 material maps
//   haze       160x90x64 cells x ~14 fetches (5 sun taps in 2 maps, 3 noise/floor, 1 visibility), about 6 per screen pixel; then 1 pass to add them up
//   occlusion  quarter of the pixels: 16 depth taps + 16 blur taps, about 8 per screen pixel
//   haze + sky 13, temporal 22, bloom about 5, final 6
//   Together roughly 95 fetches per pixel, about 200 million a frame. A mid-range card of 2019 (RTX 2060) filters well over 100 billion a second at best, so even at
//   a fraction of that this leaves most of a 16.7 ms frame. No pass takes more than 22 taps at full size. 'low' drops occlusion and temporal filtering and renders at 0.75.
//
// USING IT
//   Standard and Physical materials need nothing: skinned, instanced and onBeforeCompile ones included, as long as the light chunks stay in the shader. castShadow /
//   receiveShadow as usual. Anything whose root holds a SkinnedMesh counts as a character: it gets the fill, the rims, and motion vectors.
//   userData.dynamic = true on whatever moves but has no skeleton (gate, door): it then stays out of the cached far shadow map from the start. Masonry that is seen
//   to move is moved over by itself. After changing walls for good call bake().
//   pipe.focus = player.pos: the near shadow map follows it, the player's rim is the strongest, and masonry between lens and player melts away (never in cutscenes).
//   pipe.light({ pos, color, intensity, radius, flicker?, haze? }): pooled, the 6 most relevant burn at once; haze = how much the air catches.
//   pipe.setFogAreas([...]) replaces the pools of ground fog, see fog.ts.
//
// CUSTOM MATERIALS AND PARTICLES
//   Put the object on FX_LAYER only (object.layers.set(FX_LAYER)). It is drawn after haze and anti-aliasing with depth test against the scene, sorted by renderOrder, and
//   must haze itself. Output linear HDR colour, premultiplied (blending One, OneMinusSrcAlpha), depthWrite false:
//     new ShaderMaterial({ uniforms: { ...pipe.uniforms, mine: { value: 1 } }, ... })
//     fragment:  #include <knell_pars>
//                float z = - vView.z;                                  // view depth in metres, from your vertex shader
//                a *= kSoft( z, 0.4 );                                 // fades where it meets solid ground (soft particles; pipe.depthTexture is the same depth)
//                vec4 f = kFog( normalize( vWorld - cameraPosition ), kScreen(), z );
//                gl_FragColor = vec4( ( colour * f.a + f.rgb ) * a, a ); // additive glow: vec4( glow * f.a, 0.0 )
//   In a vertex shader include <knell_common> instead, or import COMMON and FOG from chunks.ts; vfx/pools.ts shows how to read sun and lamp light from the haze cells.
//   A custom material in the normal scene pass is hazed by the pipeline and needs nothing, but must be opaque: transparency over open sky is lost there.
import { Box3, Color, DepthTexture, DoubleSide, LinearSRGBColorSpace, Matrix4, Mesh, NearestFilter, NoToneMapping, PCFShadowMap, PerspectiveCamera, PointLight, SkinnedMesh, UnsignedIntType, Vector2, Vector3, WebGLRenderer, WebGLRenderTarget, type Camera, type Material, type Object3D, type Scene } from 'three';
import type { Quality } from '../core/settings';
import type { LightHandle, MoodId, PipelineApi } from '../game/contracts';
import { clamp01, smooth } from '../core/math';
import { G, patchChunks, setG, shared } from './chunks';
import { DEEP, Fog, MAX_LIGHTS, type FogArea } from './fog';
import { blend, flat, LOOKS, type Flat } from './moods';
import { Screen, target } from './pass';
import { Buffers, Post } from './post';
import { STATIC_LAYER, Sun } from './shadows';
import { Sky } from './sky';
import { SkyVis } from './skyvis';
import { Velocity } from './velocity';

/** Particles, decals and glows go on this layer: drawn after haze and anti-aliasing, over a copy of the depth buffer. */
export const FX_LAYER = 3;
interface Q { scale: number; near: [number, number]; far: number; taps: number; search: number; fog: [number, number, number, number]; ao: [number, number] | null; taa: boolean; bloom: number }
export const QUALITY: Record<Quality, Q> = {
  low: { scale: 0.75, near: [1536, 768], far: 2048, taps: 6, search: 4, fog: [96, 54, 40, 3], ao: null, taa: false, bloom: 4 },
  medium: { scale: 0.9, near: [2048, 1024], far: 2048, taps: 8, search: 6, fog: [128, 72, 48, 4], ao: [1, 4], taa: false, bloom: 5 },
  high: { scale: 1, near: [2560, 1280], far: 4096, taps: 12, search: 8, fog: [160, 90, 64, 5], ao: [2, 4], taa: true, bloom: 5 },
  ultra: { scale: 1, near: [4096, 2048], far: 4096, taps: 16, search: 8, fog: [240, 135, 80, 8], ao: [3, 5], taa: true, bloom: 5 },
};
const LITE: Q = { scale: 0.5, near: [1024, 512], far: 1024, taps: 4, search: 4, fog: [64, 36, 28, 2], ao: null, taa: false, bloom: 3 };
export interface PipeOpts { quality?: Quality; /** cheapest settings that still show everything, for bots */ lite?: boolean; /** keep the canvas readable after a frame (tests, captures) */ preserve?: boolean; /** allow the render scale to drop to 0.7 when frames run long */ dynamicResolution?: boolean; /** false switches temporal anti-aliasing off whatever the quality */ temporal?: boolean; mood?: MoodId }
interface Lamp extends LightHandle { flicker: number; haze: number; k: number; on: boolean; seed: number; dead: boolean }
const HALTON = [[0, -1 / 6], [-0.25, 1 / 6], [0.25, -7 / 18], [-0.375, -1 / 18], [0.125, 5 / 18], [-0.125, -5 / 18], [0.375, 1 / 18], [-0.4375, 7 / 18]];

export class RenderPipeline implements PipelineApi {
  R: WebGLRenderer; mood: MoodId; sunDir = new Vector3(0.1, 0.165, 1).normalize(); fx = { fade: 0, fadeColor: 0x000000, vignette: 0, desaturate: 0, hurt: 0, blur: 0, letterbox: 0 };
  /** hand these to custom ShaderMaterials */ uniforms = shared; /** where the player is; the near shadow map then centres on it instead of on the camera */ focus: Vector3 | null = null; dynamicResolution: boolean;
  private scr: Screen; private q: Q = LITE; private sun: Sun; private fog: Fog; private sky: Sky; private vis: SkyVis; private post: Post; private vel = new Velocity(); private view = new Buffers(); private sheet = new Buffers(); private tiny = target(1, 1, { depth: true }); private rcam = new PerspectiveCamera(); private none = new PerspectiveCamera(); private size = new Vector2();
  private a: Flat; private b: Flat; private look: Flat = {}; private t = 1; private dur = 0; private painted = -1; private lit = -1; private time = 0; private frame = 0; private scaleNow = 1;
  private eye = 1; private shade = [0, 0]; private lamps: Lamp[] = []; private slots: PointLight[] = []; private lp = new Float32Array(MAX_LIGHTS * 4); private lc = new Float32Array(MAX_LIGHTS * 4); private ember = 0;
  private seen = new WeakSet<Object3D>(); private actors = new WeakSet<Object3D>(); private still: { o: Mesh; s: number }[] = []; private fxCount = 0; private mats = new WeakSet<Material>(); private grow = false;
  private prevVP = new Matrix4(); private VP = new Matrix4(); private m4 = new Matrix4(); private camPos = new Vector3(); private camDir = new Vector3(); private camWas = new Vector3(); private hasHist = false; private hi = 0; private tmp = new Vector3(); private col = new Color();
  constructor(canvas: HTMLCanvasElement, public scene: Scene, private cam: PerspectiveCamera, private opts: PipeOpts = {}) {
    patchChunks(); const R = (this.R = new WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: !!opts.preserve }));
    R.toneMapping = NoToneMapping; R.autoClear = false; R.info.autoReset = false; R.shadowMap.enabled = true; R.shadowMap.type = PCFShadowMap; R.shadowMap.autoUpdate = false; R.setPixelRatio(1); this.dynamicResolution = !!opts.dynamicResolution;
    this.scr = new Screen(R); this.sun = new Sun(scene, this.scr); this.vis = new SkyVis(this.scr); this.sky = new Sky(this.scr, opts.lite ? 1024 : 2048); this.post = new Post(this.scr);
    for (let i = 0; i < MAX_LIGHTS; i++) { const l = new PointLight(0xffffff, 0, 1, 2); l.layers.enableAll(); l.name = 'lamp' + i; this.slots.push(l); scene.add(l); }
    this.fog = new Fog(this.scr, this.sun.near, this.sun.far, { p: this.lp, c: this.lc }); this.vel.gone = o => this.seen.delete(o); this.none.layers.set(31); this.rcam.matrixAutoUpdate = this.rcam.matrixWorldAutoUpdate = false; this.sun.bounds.set(new Vector3(-14, -7, -12), new Vector3(38, 54, 146)); this.sun.dir(this.sunDir);
    this.mood = opts.mood ?? 'dusk'; this.a = this.b = flat(LOOKS[this.mood]); blend(this.a, this.b, 1, this.look); this.eye = this.b.exposure[0]; this.setQuality(opts.quality ?? 'high');
  }
  get depthTexture() { return this.view.scene.depthTexture; }
  get canvas() { return this.R.domElement; }
  get renderer() { return this.R; }
  setQuality(k: Quality) {
    const q = (this.q = this.opts.lite ? LITE : QUALITY[k]); this.sun.size(q.near[0], q.near[1], Math.min(q.far, this.R.capabilities.maxTextureSize), q.taps, q.search); this.sun.dir(this.sunDir); this.fog.size(q.fog[0], q.fog[1], q.fog[2], q.fog[3]);
    if (q.ao) { const d = this.post.ao.defines!; if (d.SLICES !== q.ao[0] || d.STEPS !== q.ao[1]) { d.SLICES = q.ao[0]; d.STEPS = q.ao[1]; this.post.ao.needsUpdate = true; } } this.scaleNow = 1; this.hasHist = false;
  }
  setMood(m: MoodId, seconds: number) { if (m === this.mood && this.t >= 1) return; this.mood = m; if (m === 'cloister' || m === 'nave') seconds = Math.min(seconds, 1.2); /* stepping out of the glare: eyes need about a second */ this.a = Object.fromEntries(Object.entries(this.look).map(([k, v]) => [k, v.slice()])); this.b = flat(LOOKS[m]); this.t = seconds > 0 ? 0 : 1; this.dur = seconds; if (seconds <= 0) { this.eye = this.b.exposure[0]; blend(this.b, this.b, 1, this.look); this.painted = this.lit = -1; } }
  /** ground fog, replacing the default pools */
  setFogAreas(a: FogArea[]) { this.fog.areas(a); }
  resize(w: number, h: number, dpr: number) { this.R.setPixelRatio(1); this.R.setSize(Math.round(w * dpr), Math.round(h * dpr), false); const s = this.R.domElement.style; s.width = w + 'px'; s.height = h + 'px'; }
  /** haze: how much of the light the air around it catches (1 = a lamp in mist) */
  light(o: { pos: Vector3; color: number; intensity: number; radius: number; flicker?: number; haze?: number }): LightHandle {
    const l: Lamp = { pos: o.pos.clone(), color: o.color, intensity: o.intensity, radius: o.radius, flicker: o.flicker ?? 0, haze: o.haze ?? 1, k: 0, on: false, seed: Math.random() * 100, dead: false, free: () => { l.dead = true; } }; this.lamps.push(l); return l;
  }
  info() { const r = this.R.info; return { calls: r.render.calls, tris: r.render.triangles, textures: r.memory.textures }; }

  // ---- scene bookkeeping: who is a character, who is masonry
  private adopt() {
    let fx = 0; const visit = (o: Object3D, actor: boolean, moving: boolean) => {
      if (!actor && this.actors.has(o)) actor = true; if (o.userData.dynamic) moving = true; const m = o as Mesh; if (o.layers.mask & (1 << FX_LAYER) && o.visible) fx++;
      if (m.isMesh && !this.seen.has(o)) {
        if ((o as SkinnedMesh).isSkinnedMesh && !actor) { let r: Object3D = o; while (r.parent && r.parent !== this.scene && r.parent.name !== 'world') r = r.parent; this.actors.add(r); this.seen.add(o); this.dress(m, true); this.vel.add(m); this.grow = true; return; }
        this.seen.add(o); this.dress(m, actor); const fxo = !!(o.layers.mask & (1 << FX_LAYER)); if ((actor || moving) && !fxo && !(o as any).isInstancedMesh) this.vel.add(m); if (!actor && !moving && m.castShadow && !fxo) { o.layers.enable(STATIC_LAYER); this.still.push({ o: m, s: NaN }); this.sun.farDirty = true; }
      }
      for (const c of o.children) visit(c, actor, moving);
    };
    do { this.grow = false; fx = 0; visit(this.scene, false, false); } while (this.grow); this.fxCount = fx;
    if (this.frame % 20 === 0) for (let i = this.still.length - 1; i >= 0; i--) {
      const s = this.still[i], e = s.o.matrixWorld.elements; let live = true, p: Object3D | null = s.o; while (p && p !== this.scene) { if (!p.visible) live = false; p = p.parent; } if (!p) { this.still.splice(i, 1); this.seen.delete(s.o); this.sun.farDirty = true; continue; }
      const h = live ? e[12] * 1.37 + e[13] * 3.11 + e[14] * 7.7 + e[0] + e[5] * 0.7 + e[9] * 0.3 : -1e9; if (s.s === s.s && s.s !== h) { this.sun.farDirty = true; if (live && s.s !== -1e9) { s.o.layers.disable(STATIC_LAYER); this.still.splice(i, 1); if (!(s.o as any).isInstancedMesh) this.vel.add(s.o); continue; } } s.s = h;
    }
  }
  private dress(m: Mesh, actor: boolean) {
    for (const t of Array.isArray(m.material) ? m.material : [m.material]) { if (!t || this.mats.has(t)) continue; this.mats.add(t); if (t.shadowSide === null) t.shadowSide = DoubleSide; if (actor && 'roughness' in t) { t.defines = { ...t.defines, KNELL_ACTOR: '' }; t.needsUpdate = true; } }
  }
  /** Fit the far shadow map to the level and bake how much sky every corner sees. Called by warm(); call again if the level's masonry changes. */
  bake() {
    this.scene.updateMatrixWorld(); this.adopt(); const b = new Box3(), t = new Box3(); for (const { o } of this.still) { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); t.copy(o.geometry.boundingBox!); if ((o as any).isInstancedMesh) { (o as any).computeBoundingBox(); t.copy((o as any).boundingBox); } b.union(t.applyMatrix4(o.matrixWorld)); }
    if (b.isEmpty()) return; b.min.max(new Vector3(-60, -20, -60)); b.max.min(new Vector3(80, 70, 200)); this.sun.fit(b); this.vis.bake(this.scene, b, this.opts.lite ? 10 : 32);
  }
  /** Compile every program and draw one hidden frame. `also`: things that will only join the scene later (foes, effects). */
  async warm(also: Object3D[] = []) {
    for (const o of also) if (!o.parent) this.scene.add(o); this.scene.updateMatrixWorld(); this.adopt(); if (!this.vis.baked) this.bake(); this.paint(true); const rt = this.R.getRenderTarget(); this.sizes(this.view, this.cam); this.R.setRenderTarget(this.view.scene); const c = this.cam.layers.mask; this.cam.layers.enable(FX_LAYER);
    const go = (o: Object3D, k: Camera) => (this.R.extensions.has('KHR_parallel_shader_compile') ? this.R.compileAsync(o, k) : Promise.resolve(this.R.compile(o, k))); // three warns when it has to compile the slow way
    await go(this.scene, this.cam); this.cam.layers.mask = c; for (const m of [...this.post.passes(), ...this.fog.passes(), ...this.sun.passes(), ...this.sky.passes()]) { this.scr.object.material = m; await go(this.scr.object, this.scr.camera); } this.R.setRenderTarget(rt); const f = also.map(o => { const v = o.frustumCulled; o.frustumCulled = false; return v; }); this.render(0, this.time); also.forEach((o, i) => { o.frustumCulled = f[i]; this.scene.remove(o); });
  }

  // ---- per frame
  private paint(force = false) {
    const L = this.look, s = this.t; const mul = (v: number[], k: number) => v.map(x => x * k);
    if (force || this.painted !== s) { this.painted = s; const k = L.skyI[0]; this.uniformsFor(); this.sky.paint({ zen: mul(L.zen, k), hor: mul(L.hor, k), dark: mul(L.cloud, k), lit: mul(L.rim, k), cover: L.cover[0], haze: L.haze[0] }); }
    // reflections follow in steps: they are costly and nobody sees them move
    const step = this.t >= 1 ? 1 : Math.floor(this.t * 5) / 5; if (force || this.lit !== step) { this.lit = step; this.sky.light(this.scene); }
  }
  private uniformsFor() {
    const L = this.look, k = L.sunI[0]; setG(1, L.sun[0] * k, L.sun[1] * k, L.sun[2] * k, 0.013); setG(6, L.fill[0] * L.fillI[0], L.fill[1] * L.fillI[0], L.fill[2] * L.fillI[0], 26); setG(7, L.edge[0], Math.max(L.dark[0], this.shade[0]), this.frame % 8, 0.3);
    setG(10, L.amb[0] * L.ambI[0], L.amb[1] * L.ambI[0], L.amb[2] * L.ambI[0], L.fogSun[0]); setG(17, L.back[0] * L.backI[0], L.back[1] * L.backI[0], L.back[2] * L.backI[0]); setG(12, L.g[0], 0.32, L.gMix[0], L.cap[0]); setG(21, L.fog[0], L.fogH[0], 0, L.pool[0]);
    const e = L.ember[0] * (0.85 + 0.15 * Math.sin(this.time * 1.7) * Math.sin(this.time * 0.63)); this.ember = e; setG(22, 1.5 * e, 0.3 * e, 0.055 * e); G[23 * 4] = 0.02; G[23 * 4 + 1] = 0.62; setG(25, Math.max(L.veil[0], this.shade[1]), L.fill[0] * L.sky[0], L.fill[1] * L.sky[0], L.fill[2] * L.sky[0]); const fo = this.focus && this.focus.distanceToSquared(this.camPos) < 400 ? this.focus : null; setG(24, fo?.x ?? 0, fo?.y ?? 0, fo?.z ?? 0, fo ? 1 : 0); setG(18, this.time * 0.22, -this.time * 0.5, 0, 109);
    this.sun.near.color.setRGB(L.sun[0], L.sun[1], L.sun[2], LinearSRGBColorSpace); this.sun.near.intensity = k; this.scene.environmentIntensity = L.env[0]; G[3] = this.time;
  }
  private lampsFor(dt: number) {
    const c = this.camPos; for (let i = this.lamps.length - 1; i >= 0; i--) { const l = this.lamps[i]; if (l.dead && l.k <= 0.01) this.lamps.splice(i, 1); }
    const rank = (l: Lamp) => (l.dead || l.intensity <= 0 ? 0 : (l.intensity * (l.on ? 1.3 : 1)) / (4 + Math.max(0, l.pos.distanceTo(c) - l.radius) ** 2)); if (this.lamps.length > 1) this.lamps.sort((a, b) => rank(b) - rank(a)); let r = 0, g = 0, b = 0, w = 1e-4;
    for (let i = 0; i < this.lamps.length; i++) { const l = this.lamps[i]; l.on = !l.dead && i < MAX_LIGHTS; l.k = dt > 0 ? l.k + ((l.on ? 1 : 0) - l.k) * (1 - Math.exp(-dt * 14)) : l.on ? 1 : 0; }
    for (let i = 0; i < MAX_LIGHTS; i++) {
      const s = this.slots[i], l = this.lamps[i]; if (!l || l.k < 0.005) { s.intensity = 0; s.distance = 0.01; this.lc[i * 4 + 3] = 0; continue; } const T = this.time * 9 + l.seed, f = 1 + l.flicker * (Math.sin(T) * 0.5 + Math.sin(T * 2.37 + 1.3) * 0.3 + Math.sin(T * 0.31) * 0.2); const I = l.intensity * l.k * Math.max(0, f); s.position.copy(l.pos); s.color.setHex(l.color); s.intensity = I; s.distance = l.radius; s.updateMatrixWorld();
      this.lp.set([l.pos.x, l.pos.y, l.pos.z, l.radius], i * 4); this.lc[i * 4 + 3] = I * 0.07 * l.haze; const k = (I * l.haze) / (9 + l.pos.distanceToSquared(c)); r += s.color.r * k; g += s.color.g * k; b += s.color.b * k; w += k;
    }
    // haze keeps a single tint for all local light: the arena's embers win while they burn
    const e = this.ember * 0.05; setG(11, (r + 1.0 * e) / (w + e), (g + 0.16 * e) / (w + e), (b + 0.028 * e) / (w + e));
  }
  private sizes(b: Buffers, cam: PerspectiveCamera) {
    this.R.getDrawingBufferSize(this.size); const k = b === this.sheet ? (this.opts.lite ? 0.5 : 1) : this.q.scale * this.scaleNow; const w = Math.max(8, Math.round(this.size.x * k)), h = Math.max(8, Math.round(this.size.y * k)); if (b.size(w, h) && b === this.view) this.hasHist = false; void cam;
    if (!b.scene.depthTexture) { const d = new DepthTexture(w, h, UnsignedIntType); d.minFilter = d.magFilter = NearestFilter; b.scene.depthTexture = d; }
  }
  private draw(cam: PerspectiveCamera, b: Buffers, temporal: boolean) {
    const R = this.R, q = this.q, p = this.post, L = this.look; this.sizes(b, cam); const w = b.w, h = b.h, rc = this.rcam;
    rc.fov = cam.fov; rc.aspect = cam.aspect; rc.near = cam.near; rc.far = cam.far; rc.zoom = cam.zoom; rc.matrixWorld.copy(cam.matrixWorld); rc.matrixWorldInverse.copy(cam.matrixWorld).invert(); rc.projectionMatrix.copy(cam.projectionMatrix); rc.layers.mask = cam.layers.mask & ~(1 << FX_LAYER); this.VP.multiplyMatrices(rc.projectionMatrix, rc.matrixWorldInverse); this.cutaway(cam);
    const e = rc.matrixWorld.elements; this.camPos.set(e[12], e[13], e[14]); const j = temporal ? HALTON[this.frame % 8] : [0, 0]; rc.projectionMatrix.elements[8] -= (2 * j[0]) / w; rc.projectionMatrix.elements[9] -= (2 * j[1]) / h; rc.projectionMatrixInverse.copy(rc.projectionMatrix).invert();
    const th = Math.tan((cam.fov * Math.PI) / 360) / cam.zoom, tanh = [th * cam.aspect, th]; setG(15, w, h, cam.near, cam.far); setG(16, e[12], e[13], e[14]); G[7 * 4 + 2] = temporal ? this.frame % 8 : 0; shared.kDepth.value = b.scene.depthTexture;
    // 1 shadows
    const auto = this.scene.matrixWorldAutoUpdate; this.scene.updateMatrixWorld(); this.scene.matrixWorldAutoUpdate = false; this.sun.follow(rc, this.focus && this.focus.distanceToSquared(this.camPos) < 400 ? this.focus : null); this.sun.request(); R.setRenderTarget(this.tiny); R.render(this.scene, this.none); this.sun.reduce();
    // 2 haze cells
    const ember = this.ember; this.fog.render(rc, [0, 0, 0, ember * 0.32]);
    // 3 the scene
    R.setRenderTarget(b.scene); R.setClearColor(0x000000, 0); R.clear(true, true, false); R.render(this.scene, rc);
    // 4 occlusion, haze, sky
    const ao = q.ao && !(b === this.sheet && this.opts.lite); if (ao) p.occlusion(b, tanh, temporal ? this.frame % 8 : 0); const u = p.comp.uniforms; u.tScene.value = b.scene.texture; u.tDepth.value = b.scene.depthTexture; u.tAO.value = b.aoB.texture; u.tSky.value = this.sky.rt.texture; u.cam.value = rc.matrixWorld; u.tanh.value = tanh; u.aoPx.value = [1 / b.hw, 1 / b.hh]; u.aoOn.value = ao ? 1 : 0; u.drift.value = 0;
    const D = Math.PI / 180; u.disc.value = [L.disc[0] * D, L.discI[0], L.corona[0], 0]; const dd = (u.discDir.value ??= new Vector3()) as Vector3; const el = Math.asin(this.sunDir.y) - L.sink[0] * D, hz = Math.hypot(this.sunDir.x, this.sunDir.z); dd.set((this.sunDir.x / hz) * Math.cos(el), Math.sin(el), (this.sunDir.z / hz) * Math.cos(el)); this.scr.draw(p.comp, b.hdr); let cur = b.hdr;
    // 5 temporal anti-aliasing
    if (temporal) {
      while (b.hist.length < 2) { const t = target(w, h, { name: 'hist' + b.hist.length }); b.hist.push(t); } const f = this.tmp.set(-e[8], -e[9], -e[10]); const cut = !this.hasHist || f.dot(this.camDir) < 0.8 || this.camPos.distanceToSquared(this.camWas) > 9; this.camDir.copy(f); this.camWas.copy(this.camPos);
      if (!b.vel) { b.vel = target(w, h, { name: 'velocity', linear: false, depth: true }); b.vel.depthTexture = b.scene.depthTexture; } const moved = this.vel.render(R, b.vel, rc, this.VP, cut ? this.VP : this.prevVP, this.scene); const v = p.taa.uniforms; v.tCur.value = cur.texture; v.tHist.value = b.hist[this.hi].texture; v.tDepth.value = b.scene.depthTexture; this.m4.copy(this.VP).invert(); v.reproj.value = (v.reproj.value ?? new Matrix4()).multiplyMatrices(this.prevVP, this.m4); v.px.value = [1 / w, 1 / h]; v.jit.value = j; v.nf.value = [cam.near, cam.far]; v.reset.value = cut ? 1 : 0; v.hasVel.value = moved ? 1 : 0; v.tVel.value = b.vel.texture; this.hi ^= 1; this.scr.draw(p.taa, b.hist[this.hi]); cur = b.hist[this.hi]; this.prevVP.copy(this.VP); this.hasHist = true; this.vel.keep();
    }
    // 6 effects layer
    if (this.fxCount > 0) cur = this.effects(b, cur, rc, cam);
    // 7 bloom, tone, grade
    const x = this.fx, blur = clamp01(x.blur); const bl = p.bloom(b, cur, 1.5, 1.6, blur, q.bloom); const F = p.final.uniforms; F.t.value = cur.texture; F.tB.value = bl.texture; F.px.value = [1 / w, 1 / h]; const fx = !temporal;
    F.a.value = [this.eye, L.bloom[0], blur > 0 ? smooth(blur) : 0, temporal ? 0.35 : 0.12]; F.b.value = [L.contrast[0], L.sat[0], L.vig[0] + x.vignette * 0.7, 0.028]; F.c.value = [clamp01(x.fade), clamp01(x.desaturate), clamp01(x.hurt), x.letterbox < 0.02 ? 0 : clamp01(x.letterbox)]; F.d.value = [temporal ? this.time : 0.37, this.size.x / this.size.y, fx ? 1 : 0, 0];
    F.shTint.value = L.shadow; F.hiTint.value = L.high; F.lift.value = [L.lift[0], L.lift[0], L.lift[0]]; F.gamma.value = [L.gamma[0], L.gamma[0], L.gamma[0]]; const fc = x.fadeColor; F.fadeCol.value = [((fc >> 16) & 255) / 255, ((fc >> 8) & 255) / 255, (fc & 255) / 255];
    if (fx) { this.scr.draw(p.final, b.ldr); p.fxaa.uniforms.t.value = b.ldr.texture; p.fxaa.uniforms.px.value = [1 / w, 1 / h]; this.scr.draw(p.fxaa, null); } else this.scr.draw(p.final, null);
    this.scene.matrixWorldAutoUpdate = auto;
  }
  /** where masonry may dissolve: screen position of the player's chest, radius in screen heights, and how near to the lens it has to be */
  private cutaway(cam: PerspectiveCamera) {
    const f = this.focus; if (!f || cam !== this.cam || this.fx.letterbox > 0.3) { /* the bars ease out for seconds, so do not wait for zero */ setG(26, 0, 0, 0, 0); return; } const v = this.tmp.set(f.x, f.y + 1.02, f.z).applyMatrix4(this.rcam.matrixWorldInverse), z = -v.z; if (z < 0.8 || z > 9) { setG(26, 0, 0, 0, 0); return; }
    v.applyMatrix4(this.rcam.projectionMatrix); setG(26, v.x * 0.5 + 0.5, v.y * 0.5 + 0.5, 0.14 * Math.max(1, 4.55 / z), z - 0.45);
  }
  private effects(b: Buffers, cur: WebGLRenderTarget, rc: PerspectiveCamera, cam: PerspectiveCamera) {
    const R = this.R, gl = R.getContext() as WebGL2RenderingContext; const t = (b.fx ??= target(b.w, b.h, { name: 'fx', depth: true })); R.setRenderTarget(t); const fb = (r: WebGLRenderTarget) => (R.properties.get(r) as any).__webglFramebuffer as WebGLFramebuffer;
    const blit = (src: WebGLRenderTarget, mask: number) => { R.state.bindFramebuffer(gl.READ_FRAMEBUFFER, fb(src)); R.state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fb(t)); gl.blitFramebuffer(0, 0, b.w, b.h, 0, 0, b.w, b.h, mask, gl.NEAREST); }; blit(cur, gl.COLOR_BUFFER_BIT); blit(b.scene, gl.DEPTH_BUFFER_BIT);
    R.setRenderTarget(null); R.setRenderTarget(t); const lm = rc.layers.mask; rc.layers.set(FX_LAYER); rc.projectionMatrix.copy(cam.projectionMatrix); rc.projectionMatrixInverse.copy(cam.projectionMatrixInverse); R.render(this.scene, rc); rc.layers.mask = lm; return t;
  }
  private begin(dt: number, time: number) {
    this.R.info.reset(); this.time = time; this.frame++; if (this.t < 1) { this.t = Math.min(1, this.t + (this.dur > 0 ? dt / this.dur : 1)); blend(this.a, this.b, smooth(this.t), this.look); } { const p = this.focus ?? this.camPos, a = DEEP.find(d => p.x > d.x0 && p.x < d.x1 && p.z > d.z0 && p.z < d.z1), q = 1 - Math.exp(-(dt || 9) * 2.6); this.eye += (this.b.exposure[0] * (a?.eye ?? 1) - this.eye) * (1 - Math.exp(-dt * 2.6)); this.shade[0] += ((a?.dark ?? 0) - this.shade[0]) * q; this.shade[1] += ((a?.veil ?? 0) - this.shade[1]) * q; } /* eyes adapt within about a second, however slowly the weather turns */ this.scene.updateMatrixWorld(); this.adopt(); if (!this.vis.baked && this.still.length > 3 && this.frame > 1) this.bake(); this.uniformsFor(); this.lampsFor(dt); this.paint();
  }
  render(dt: number, time: number) { this.camPos.setFromMatrixPosition(this.cam.matrixWorld); this.begin(dt, time); if (this.dynamicResolution && dt > 0) this.pace(); this.draw(this.cam, this.view, this.q.taa && this.opts.temporal !== false); }
  /** same picture through another camera, at the renderer's current size, with nothing carried over between frames */
  renderFrom(cam: PerspectiveCamera) { cam.updateMatrixWorld(); this.camPos.setFromMatrixPosition(cam.matrixWorld); this.begin(0, this.time); this.draw(cam, this.sheet, false); }
  private last = 0; private avg = 16; private calm = 0;
  private pace() {
    const n = performance.now(), d = Math.min(60, n - this.last); this.last = n; if (d <= 0) return; this.avg += (d - this.avg) * 0.05; if (this.avg > 18.8 && this.scaleNow > 0.7) { this.scaleNow = Math.max(0.7, this.scaleNow - 0.1); this.avg = 16; this.calm = 0; } else if (this.avg < 17.2 && this.scaleNow < 1) { if (++this.calm > 600) { this.scaleNow = Math.min(1, this.scaleNow + 0.1); this.calm = -1800; this.avg = 16; } }
  }
  dispose() { this.view.dispose(); this.sheet.dispose(); this.R.dispose(); }
}
