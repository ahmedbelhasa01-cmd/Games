// Volumetric haze in a view-aligned grid. Each cell gathers sunlight through the shadow maps, sky light through the baked sky visibility and the pooled lights;
// a second pass sums the cells front to back. Everything - surfaces, sky, particles - then reads the result at its own depth.
// The grid keeps sun, sky and local parts apart, so the bright forward-scattering lobe is evaluated per pixel and never shows the grid.
import { ClampToEdgeWrapping, Data3DTexture, DataTexture, DataUtils, HalfFloatType, LinearFilter, RedFormat, RepeatWrapping, RGBAFormat, UnsignedByteType, Vector3, type DirectionalLight, type PerspectiveCamera, type WebGLRenderTarget } from 'three';
import { G, setG, share, shared, VIS } from './chunks';
import { pass, target, type Screen, type Uniforms } from './pass';

/** a pool of fog lying on a floor: rectangle in x/z with soft edges; y1 (at z1) makes a slope */
export interface FogArea { x0: number; x1: number; z0: number; z1: number; y: number; y1?: number; pool: number; h: number; /** soft edge, m */ soft?: number; /** factor on the general haze, below 1 for closed rooms */ air?: number }
/** the abbey's floors (team brief): pools are deepest in the sunken cloister and the nave */
export const ABBEY: FogArea[] = [
  { x0: -30, x1: 60, z0: -30, z1: 170, y: -2, pool: 0.5, h: 1.4 },
  { x0: -4.5, x1: 4.5, z0: -9, z1: 6, y: 0, pool: 0.35, h: 0.45, soft: 1, air: 0.45 }, { x0: -11, x1: 11, z0: 6, z1: 14, y: 0, pool: 0.7, h: 0.6 }, { x0: -11, x1: 11, z0: 14, z1: 18, y: 0, y1: -2, pool: 0.9, h: 0.7 }, { x0: -11, x1: 11, z0: 18, z1: 35, y: -2, pool: 1.25, h: 0.75 },
  { x0: 13, x1: 37, z0: 16, z1: 40, y: -5, pool: 1.3, h: 0.7 }, { x0: 15, x1: 35, z0: 40, z1: 66, y: -5, pool: 1.0, h: 0.8 },
  { x0: -8, x1: 8, z0: 36, z1: 56, y: -2, y1: 0, pool: 1.0, h: 0.7 }, { x0: -8, x1: 8, z0: 56, z1: 84, y: 0, y1: 6, pool: 0.9, h: 0.6 }, { x0: -26, x1: 26, z0: 84, z1: 145, y: 6, pool: 0.8, h: 0.6, soft: 4 },
];
/** roofed places inside a bright mood: skylight that shade and haze get at the least while the player is there (above 1: more than the open sky gives), and how far the eye opens */
export const DEEP = [{ x0: 4.4, x1: 15, z0: 51.5, z1: 71, dark: 1.8, veil: 1.3, eye: 1.3 }];
export const MAX_LIGHTS = 6;
const MX = -36, MZ = -32, MW = 104, MH = 208; // the map: 1 m per texel
export class Fog {
  rt: WebGLRenderTarget; private raw: WebGLRenderTarget; private map: DataTexture; private inj; private sum; private u: Uniforms; nx = 160; ny = 90; nz = 64; private tx = 8;
  constructor(private scr: Screen, near: DirectionalLight, far: DirectionalLight, private lights: { p: Float32Array; c: Float32Array }) {
    this.raw = target(2, 2, { linear: false, name: 'fogCells' }); this.rt = target(2, 2, { name: 'fog' }); shared.kFrox.value = share(this.rt.texture);
    this.map = new DataTexture(new Uint16Array(MW * MH * 4), MW, MH, RGBAFormat, HalfFloatType); this.map.minFilter = this.map.magFilter = LinearFilter; this.map.wrapS = this.map.wrapT = ClampToEdgeWrapping; this.areas(ABBEY);
    this.u = { kG: shared.kG, kVis: shared.kVis, sN: { value: null }, sF: { value: null }, mN: { value: near.shadow.matrix }, mF: { value: far.shadow.matrix }, cam: { value: null }, tanh: { value: [1, 1] }, tMap: { value: this.map }, tNoise: { value: noise3() }, lp: { value: lights.p }, lc: { value: lights.c }, glow: { value: [0, 0, 0, 0] } }; this.near = near; this.far = far;
    this.inj = pass('fogCells', INJECT, this.u, { TAPS: 5 }); this.sum = pass('fogSum', SUM, { kG: shared.kG, t: { value: this.raw.texture } });
  }
  private near: DirectionalLight; private far: DirectionalLight;
  size(nx: number, ny: number, nz: number, taps: number) {
    this.nx = nx; this.ny = ny; this.nz = nz; this.tx = Math.ceil(Math.sqrt(nz)); const ty = Math.ceil(nz / this.tx); this.raw.setSize(nx * this.tx, ny * ty); this.rt.setSize(nx * this.tx, ny * ty); setG(13, nx, ny, nz, this.tx); const A = 3, F = 165; setG(14, A, Math.log(1 + F / A), ty, F); if (this.inj.defines!.TAPS !== taps) { this.inj.defines!.TAPS = taps; this.inj.needsUpdate = true; }
  }
  /** paint the ground fog map; the first area is the background */
  areas(list: FogArea[]) {
    const d = this.map.image.data as Uint16Array; const H = DataUtils.toHalfFloat; for (let j = 0; j < MH; j++) for (let i = 0; i < MW; i++) {
      const x = MX + i + 0.5, z = MZ + j + 0.5; let y = list[0].y, p = list[0].pool, h = list[0].h, r = list[0].air ?? 1; for (let k = 1; k < list.length; k++) { const a = list[k], s = a.soft ?? 2; const o = Math.min(x - a.x0, a.x1 - x, z - a.z0, a.z1 - z) / s + 0.5; if (o <= 0) continue; const w = Math.min(1, o), t = Math.min(1, Math.max(0, (z - a.z0) / (a.z1 - a.z0))), fy = a.y1 === undefined ? a.y : a.y + (a.y1 - a.y) * t; y += (fy - y) * w; p += (a.pool - p) * w; h += (a.h - h) * w; r += ((a.air ?? 1) - r) * w; }
      const q = (j * MW + i) * 4; d[q] = H(y); d[q + 1] = H(p); d[q + 2] = H(h); d[q + 3] = H(r);
    } this.map.needsUpdate = true;
  }
  render(cam: PerspectiveCamera, glow: number[]) {
    const u = this.u, t = Math.tan((cam.fov * Math.PI) / 360) / cam.zoom; u.sN.value = this.near.shadow.map!.depthTexture; u.sF.value = this.far.shadow.map!.depthTexture; u.cam.value = cam.matrixWorld; u.tanh.value = [t * cam.aspect, t]; u.glow.value = glow; this.scr.draw(this.inj, this.raw); this.scr.draw(this.sum, this.rt);
  }
  passes() { return [this.inj, this.sum]; }
}
const INJECT = /* glsl */`
#include <common>
${VIS}
uniform sampler2DShadow sN, sF; uniform mat4 mN, mF, cam; uniform vec2 tanh; uniform sampler2D tMap; uniform sampler3D tNoise; uniform vec4 lp[${MAX_LIGHTS}], lc[${MAX_LIGHTS}]; uniform vec4 glow;
float zOf( float s ) { return K_FROXD.x * ( exp( s / K_FROX.z * K_FROXD.y ) - 1.0 ); }
float sun( vec3 p ) {
  vec3 a = ( mN * vec4( p, 1.0 ) ).xyz; vec2 e = abs( a.xy * 2.0 - 1.0 ); bool in1 = max( e.x, e.y ) < 0.98 && a.z > 0.0 && a.z < 1.0; float s = 1.0; if ( in1 ) { s = textureLod( sN, vec3( a.xy, a.z - 0.002 ), 0.0 ); if ( s <= 0.0 ) return 0.0; }
  vec3 b = ( mF * vec4( p, 1.0 ) ).xyz; if ( all( lessThan( abs( b - 0.5 ), vec3( 0.5 ) ) ) ) s *= textureLod( sF, vec3( b.xy, b.z - 0.001 - ( in1 ? K_FAR.w / K_FAR.z : 0.0 ) ), 0.0 ); return s;
}
void main() {
  vec2 fc = floor( gl_FragCoord.xy ), t = floor( fc / K_FROX.xy ); float s = t.x + t.y * K_FROX.w; if ( s >= K_FROX.z ) { o = vec4( 0.0 ); return; } vec2 c = fc - t * K_FROX.xy;
  vec2 uv = ( c + 0.5 ) / K_FROX.xy * 2.0 - 1.0; float z = zOf( s + 0.5 ); vec3 dir = mat3( cam ) * vec3( uv * tanh, -1.0 ); vec3 p = cam[3].xyz + dir * z;
  vec4 m = textureLod( tMap, ( p.xz - vec2( ${MX}.0, ${MZ}.0 ) ) / vec2( ${MW}.0, ${MH}.0 ), 0.0 ); float h = p.y - m.x;
  vec3 w = p; w.xz += K_WIND.xy; float n1 = textureLod( tNoise, w * vec3( 0.031, 0.07, 0.031 ), 0.0 ).r, n2 = textureLod( tNoise, w * vec3( 0.13, 0.31, 0.13 ) + 0.37, 0.0 ).r; float n = n1 * 0.65 + n2 * 0.35;
  float body = m.w * K_DENS.x * exp( - max( p.y - K_DENS.z, 0.0 ) / K_DENS.y ) * mix( 0.55, 1.45, n ); float hp = m.z * mix( 0.6, 1.7, n1 ); float pool = K_DENS.w * m.y * exp( - max( h, 0.0 ) / hp ) * smoothstep( 0.18, 0.82, n );
  float d = body + pool; float lit = 0.0;
  for ( int i = 0; i < TAPS; i ++ ) { float k = float( i ); vec3 j = fract( vec3( 0.8191725, 0.6710436, 0.5497005 ) * ( k + 0.5 ) ) - 0.5; j.xy *= 1.5; float zz = zOf( s + 0.5 + j.z ); lit += sun( cam[3].xyz + mat3( cam ) * vec3( ( ( c + 0.5 + j.xy ) / K_FROX.xy * 2.0 - 1.0 ) * tanh, -1.0 ) * zz ); }
  lit /= float( TAPS ); float v = kVisAt( p, vec3( 0.0 ) ).a; float l = 0.0;
  for ( int i = 0; i < ${MAX_LIGHTS}; i ++ ) { if ( lc[i].w <= 0.0 ) continue; vec3 q = lp[i].xyz - p; float r2 = dot( q, q ), f = 1.0 - r2 * r2 / pow( lp[i].w, 4.0 ); if ( f > 0.0 ) l += lc[i].w * f * f / ( r2 + 0.25 ); }
  if ( glow.w > 0.0 ) { float r = length( p.xz - K_WIND.zw ); l += glow.w * smoothstep( 27.0, 14.0, r ) * exp( - max( h, 0.0 ) / 1.7 ) * mix( 0.25, 1.9, n2 ); }
  o = vec4( vec3( lit, mix( K_MISC.x, 1.0, v ), l ) * d, d );
}
`;
const SUM = /* glsl */`
#include <common>
uniform sampler2D t;
float zOf( float s ) { return K_FROXD.x * ( exp( s / K_FROX.z * K_FROXD.y ) - 1.0 ); }
void main() {
  ivec2 fc = ivec2( gl_FragCoord.xy ), N = ivec2( K_FROX.xy ), q = fc / N; int s = q.x + q.y * int( K_FROX.w ); ivec2 c = fc - q * N; int X = int( K_FROX.w ); vec3 a = vec3( 0.0 ); float T = 1.0, z = 0.0;
  for ( int i = 0; i <= s && i < int( K_FROX.z ); i ++ ) { vec4 v = texelFetch( t, c + ivec2( i % X, i / X ) * N, 0 ); float z1 = zOf( float( i + 1 ) ), e = exp( - v.w * ( z1 - z ) ); z = z1; a += T * v.xyz / max( v.w, 1e-5 ) * ( 1.0 - e ); T *= e; }
  o = vec4( a, T );
}
`;
/** tiling value noise, three octaves */
function noise3() {
  const N = 32, d = new Uint8Array(N * N * N); let s = 1234567; const R = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; }; const oct = [4, 8, 16].map(n => ({ n, v: Float32Array.from({ length: n ** 3 }, R) })); const f = (t: number) => t * t * (3 - 2 * t); let lo = 1, hi = 0; const out = new Float32Array(N ** 3);
  for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let a = 0, w = 0.55; for (const { n, v } of oct) { const k = n / N, X = x * k, Y = y * k, Z = z * k, i = X | 0, j = Y | 0, l = Z | 0, fx = f(X - i), fy = f(Y - j), fz = f(Z - l); const g = (p: number, q: number, r: number) => v[((r % n) * n + (q % n)) * n + (p % n)]; const e = (r: number) => (g(i, j, r) * (1 - fx) + g(i + 1, j, r) * fx) * (1 - fy) + (g(i, j + 1, r) * (1 - fx) + g(i + 1, j + 1, r) * fx) * fy; a += w * (e(l) * (1 - fz) + e(l + 1) * fz); w *= 0.55; } out[(z * N + y) * N + x] = a; lo = Math.min(lo, a); hi = Math.max(hi, a); }
  for (let i = 0; i < d.length; i++) d[i] = Math.round((255 * (out[i] - lo)) / (hi - lo)); const t = new Data3DTexture(d, N, N, N); t.format = RedFormat; t.type = UnsignedByteType; t.minFilter = t.magFilter = LinearFilter; t.wrapS = t.wrapT = t.wrapR = RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}
void G; void Vector3;
