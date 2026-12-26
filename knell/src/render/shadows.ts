// The sun: one light, two shadow maps. The near one follows the view every frame; the far one covers the level and is redrawn only when static geometry changes.
// Because the sun is almost level, the light sees the world edge-on: 34 m of floor is only ~6 m tall in light space, so the near map is wide and flat.
import { Box3, DepthTexture, DirectionalLight, LessEqualCompare, LinearFilter, FloatType, RedFormat, UnsignedIntType, Vector3, WebGLRenderTarget, type Camera, type Scene } from 'three';
import { G, setG, share, shared } from './chunks';
import { pass, target, type Screen } from './pass';

export const STATIC_LAYER = 10;
const REDUCE = (n: number) => `uniform sampler2D t; uniform vec2 off; void main() { ivec2 p = ivec2( gl_FragCoord.xy - off ) * ${n}; float d = 1.0; for ( int y = 0; y < ${n}; y ++ ) for ( int x = 0; x < ${n}; x ++ ) d = min( d, texelFetch( t, p + ivec2( x, y ), 0 ).r ); o = vec4( d ); }`;
export class Sun {
  near = new DirectionalLight(0xffffff, 1); far = new DirectionalLight(0x000000, 0); X = new Vector3(); Y = new Vector3(); L = new Vector3();
  /** metres: width and height of the near map, reach up-sun and down-sun */ W = 34; H = 16; up = 46; down = 26; farDirty = true; bounds = new Box3();
  private nb = pass('blockNear', REDUCE(4), { t: { value: null }, off: { value: [0, 0] } }); private fb = pass('blockFar', REDUCE(8), { t: { value: null }, off: { value: [0, 0] } }); private atlas: WebGLRenderTarget; private raw: WebGLSampler; private gl: WebGL2RenderingContext; private c = new Vector3(); private q = new Vector3();
  constructor(scene: Scene, private scr: Screen) {
    this.gl = scr.R.getContext() as WebGL2RenderingContext; const gl = this.gl; this.raw = gl.createSampler()!; for (const [k, v] of [[gl.TEXTURE_COMPARE_MODE, gl.NONE], [gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST]]) gl.samplerParameteri(this.raw, k, v);
    for (const l of [this.near, this.far]) { l.castShadow = true; l.layers.enableAll(); l.shadow.autoUpdate = false; scene.add(l, l.target); l.name = l === this.near ? 'sun' : 'sunFar'; }
    this.far.shadow.camera.layers.set(STATIC_LAYER); this.near.shadow.camera.layers.enable(30); /* any bit beyond 0 makes three use this mask instead of the view camera's */ this.atlas = target(2, 2, { type: FloatType, format: RedFormat, linear: false, name: 'blockers' }); shared.kBlock.value = share(this.atlas.texture);
  }
  size(nw: number, nh: number, fs: number, taps: number, search: number) {
    for (const [l, w, h] of [[this.near, nw, nh], [this.far, fs, fs]] as const) { const s = l.shadow; if (s.map && s.mapSize.x === w && s.mapSize.y === h) continue; s.map?.depthTexture?.dispose(); s.map?.dispose(); s.mapSize.set(w, h); const d = new DepthTexture(w, h, UnsignedIntType); d.compareFunction = LessEqualCompare; d.minFilter = d.magFilter = LinearFilter; d.name = l.name; s.map = new WebGLRenderTarget(w, h, { generateMipmaps: false }) as any; (s.map as WebGLRenderTarget).depthTexture = d; }
    const bw = nw / 4, bh = nh / 4, f = fs / 8; this.atlas.setSize(bw + f, Math.max(bh, f)); setG(19, bw, bh, f, f); this.nt = search; G[23 * 4 + 2] = taps; G[23 * 4 + 3] = Math.max(4, search - 2); this.farDirty = true; this.depth();
  }
  private nt = 8;
  dir(d: Vector3) { this.L.copy(d).normalize(); this.X.set(0, 1, 0).cross(this.L).normalize(); this.Y.crossVectors(this.L, this.X); setG(0, this.L.x, this.L.y, this.L.z, G[3]); this.fit(this.bounds); }
  /** the static level the far map has to hold */
  fit(b: Box3) {
    this.bounds.copy(b); if (b.isEmpty()) return; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9; const v = this.q;
    for (let i = 0; i < 8; i++) { v.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z); const x = v.dot(this.X), y = v.dot(this.Y), z = v.dot(this.L); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    const w = x1 - x0 + 2, h = y1 - y0 + 2, r = z1 - z0 + 4; this.aim(this.far, (x0 + x1) / 2, (y0 + y1) / 2, z1 + 2, w, h, r); setG(3, w, h, r, this.up - 2); G[5 * 4 + 3] = Math.max(w, h) / this.far.shadow.mapSize.x; this.farDirty = true;
  }
  private aim(l: DirectionalLight, x: number, y: number, z: number, w: number, h: number, r: number) {
    l.position.set(0, 0, 0).addScaledVector(this.X, x).addScaledVector(this.Y, y).addScaledVector(this.L, z); l.target.position.copy(l.position).sub(this.L); const c = l.shadow.camera; if (c.right !== w / 2 || c.top !== h / 2 || c.far !== r) { c.left = -w / 2; c.right = w / 2; c.top = h / 2; c.bottom = -h / 2; c.near = 0; c.far = r; c.updateProjectionMatrix(); } l.updateMatrixWorld(); l.target.updateMatrixWorld();
  }
  /** centre the near map ahead of the camera; whole-texel steps keep its edges from crawling */
  follow(cam: Camera, focus: Vector3 | null) {
    const e = cam.matrixWorld.elements, c = this.c.set(e[12], e[13], e[14]); if (focus) c.lerp(focus, 0.999); const fl = Math.hypot(e[8], e[10]) || 1, ahead = this.W * (focus ? 0.18 : 0.3) * Math.min(1, fl * 1.5); c.x -= (e[8] / fl) * ahead; c.z -= (e[10] / fl) * ahead;
    const s = this.near.shadow.mapSize, tx = this.W / s.x, ty = this.H / s.y; const x = Math.round(c.dot(this.X) / tx / 4) * tx * 4, y = Math.round((c.dot(this.Y) + 0.6) / ty / 4) * ty * 4, z = Math.round(c.dot(this.L)); this.aim(this.near, x, y, z + this.up, this.W, this.H, this.up + this.down); setG(2, this.W, this.H, this.up + this.down, this.nt); this.depth();
  }
  private depth() { const s = this.near.shadow.mapSize, f = this.far.shadow.mapSize; setG(4, this.X.x, this.X.y, this.X.z, Math.max(this.W / s.x, this.H / s.y)); setG(5, this.Y.x, this.Y.y, this.Y.z, G[3 * 4] ? Math.max(G[3 * 4], G[3 * 4 + 1]) / f.x : 0.05); }
  /** mark what the coming scene render has to redraw */
  request() { this.near.shadow.needsUpdate = true; if (this.farDirty) this.far.shadow.needsUpdate = true; this.scr.R.shadowMap.needsUpdate = true; }
  /** nearest-to-sun depth in coarse blocks, for the blocker search; reads the depth maps without their comparison mode */
  reduce() {
    const m = this.near.shadow.map as WebGLRenderTarget, f = this.far.shadow.map as WebGLRenderTarget, b = G.subarray(76, 80); this.gl.bindSampler(0, this.raw); this.nb.uniforms.t.value = m.depthTexture; this.scr.tile(this.nb, this.atlas, 0, 0, b[0], b[1]);
    if (this.farDirty) { this.farDirty = false; this.fb.uniforms.t.value = f.depthTexture; this.fb.uniforms.off.value = [b[0], 0]; this.scr.tile(this.fb, this.atlas, b[0], 0, b[2], b[3]); } this.gl.bindSampler(0, null);
  }
  passes() { return [this.nb, this.fb]; }
}
