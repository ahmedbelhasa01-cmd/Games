// Fullscreen passes: one triangle, raw GLSL3, no scene overhead beyond renderer.render itself.
import { BufferGeometry, Camera, Float32BufferAttribute, GLSL3, HalfFloatType, LinearFilter, Mesh, NearestFilter, NoBlending, RawShaderMaterial, RGBAFormat, Vector4, WebGLRenderTarget, type IUniform, type Material, type PixelFormat, type TextureDataType, type WebGLRenderer } from 'three';
import { COMMON, FOG } from './chunks';

const VERT = 'precision highp float;\nin vec3 position; out vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4( position.xy, 1.0, 1.0 ); }';
const HEAD = 'precision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D; precision highp sampler2DShadow; precision highp samplerCube;\nin vec2 vUv; out vec4 o;\n';
export type Uniforms = Record<string, IUniform>;
export function pass(name: string, frag: string, uniforms: Uniforms, defines: Record<string, string | number> = {}) {
  const m = new RawShaderMaterial({ glslVersion: GLSL3, vertexShader: VERT, fragmentShader: HEAD + frag.replace('#include <common>', () => COMMON).replace('#include <fog>', () => FOG), uniforms, defines, depthTest: false, depthWrite: false, blending: NoBlending, toneMapped: false }); m.name = 'knell.' + name; return m;
}
export class Screen {
  private cam = new Camera(); private mesh: Mesh; private v = new Vector4();
  constructor(public R: WebGLRenderer) { const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); this.mesh = new Mesh(g); this.mesh.frustumCulled = false; }
  draw(m: Material, rt: WebGLRenderTarget | null, layer = 0) { this.mesh.material = m; this.R.setRenderTarget(rt, layer); this.R.render(this.mesh, this.cam); }
  /** draw into a rectangle of the target */
  tile(m: Material, rt: WebGLRenderTarget, x: number, y: number, w: number, h: number) { this.v.copy(rt.viewport); rt.viewport.set(x, y, w, h); this.draw(m, rt); rt.viewport.copy(this.v); }
  /** compile without drawing */
  get object() { return this.mesh; } get camera() { return this.cam; }
}
export function target(w: number, h: number, o: { type?: TextureDataType; format?: PixelFormat; linear?: boolean; name?: string; depth?: boolean } = {}) {
  const f = o.linear === false ? NearestFilter : LinearFilter; const t = new WebGLRenderTarget(Math.max(1, w), Math.max(1, h), { type: o.type ?? HalfFloatType, format: o.format ?? RGBAFormat, minFilter: f, magFilter: f, generateMipmaps: false, depthBuffer: !!o.depth, stencilBuffer: false }); t.texture.name = o.name ?? ''; return t;
}
