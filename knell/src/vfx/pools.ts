// The three things every effect is made of. All of them are stateless: an event writes a few numbers once and the shaders work out the rest from the clock.
//   Particles  billboards that fly, fall, drift or burn; births may lie in the future, so whole sequences are scheduled at the moment of the event
//   Decals     boxes that paint whatever solid surface lies inside them, read back from the depth buffer: exact radii on any ground, no z-fighting
//   Rings      upright walls of water or flame that travel with a shock ring
// Everything is drawn premultiplied after haze and anti-aliasing. Haze, sun shafts and lamp light come from the renderer's own view volume, so a puff of
// dust in shadow is dark and the same puff in a shaft glows. Cost per particle pixel: 1 noise + 1 depth fetch; per decal pixel: 2-3 noise + 1 depth + 2 haze.
import { BoxGeometry, BufferAttribute, BufferGeometry, CustomBlending, AddEquation, DataTexture, DoubleSide, BackSide, DynamicDrawUsage, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, LinearFilter, LinearMipmapLinearFilter, Mesh, OneFactor, OneMinusSrcAlphaFactor, RepeatWrapping, RGBAFormat, ShaderMaterial, UnsignedByteType, Vector3, type IUniform, type Side } from 'three';
import { COMMON, FOG, shared } from '../render/chunks';

export const FX = 3; // pipeline.ts FX_LAYER
export const enum P { Puff, Flame, Glow, Drop, Spark, Chip, Ash, Soul }
export const enum D { Ripple, Crack, Warn, Burn, Wave, Splat, Press, Scratch, Scorch }
export const clock = { value: 0 };
/** tileable noise: r soft clouds, g fine clouds, b cells (0 on the seams), a cell value */
function noise() {
  const N = 256, d = new Uint8Array(N * N * 4), rnd = (() => { let s = 1234567; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })(); const lat = new Float32Array(64 * 64).map(() => rnd());
  const val = (x: number, y: number, p: number, o: number) => { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy); const h = (a: number, b: number) => lat[(((a % p) + p) % p + o * 7) % 64 + ((((b % p) + p) % p + o * 13) % 64) * 64]; const a = h(xi, yi) + (h(xi + 1, yi) - h(xi, yi)) * u, b = h(xi, yi + 1) + (h(xi + 1, yi + 1) - h(xi, yi + 1)) * u; return a + (b - a) * v; };
  const fbm = (u: number, v: number, p: number, oct: number, o: number) => { let s = 0, a = 0.5, t = 0; for (let i = 0; i < oct; i++) { s += a * val(u * p, v * p, p, o + i); t += a; a *= 0.55; p *= 2; } return s / t; };
  const C = 12, pts = Array.from({ length: C * C }, () => [rnd(), rnd(), rnd()]);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N; let f1 = 9, f2 = 9, id = 0; const cx = Math.floor(u * C), cy = Math.floor(v * C); for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const q = pts[((cx + i + C) % C) + ((cy + j + C) % C) * C]; const e = Math.hypot(cx + i + q[0] - u * C, cy + j + q[1] - v * C); if (e < f1) { f2 = f1; f1 = e; id = q[2]; } else if (e < f2) f2 = e; }
    const s = (k: number) => Math.max(0, Math.min(255, k * 255)); const o = (x + y * N) * 4; d[o] = s((fbm(u, v, 4, 4, 0) - 0.5) * 1.5 + 0.5); d[o + 1] = s((fbm(u, v, 16, 3, 3) - 0.5) * 1.6 + 0.5); d[o + 2] = s((f2 - f1) * 1.4); d[o + 3] = s(id);
  }
  const t = new DataTexture(d, N, N, RGBAFormat, UnsignedByteType); t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
export const NOISE: IUniform = { value: null };
const HEAD = COMMON + FOG + /* glsl */`
uniform float uT; uniform sampler2D tN;
/** share of sun, sky and lamp light reaching a spot, read from the haze volume around it */
vec3 lightAt( vec2 uv, float z ) { vec4 a = kFogRaw( uv, max( z - 1.4, 0.05 ) ), b = kFogRaw( uv, z + 1.4 ); return clamp( ( b.xyz - a.xyz ) / max( a.w - b.w, 2e-4 ), vec3( 0.0 ), vec3( 1.2, 1.2, 9.0 ) ); }
/** flame colour by heat 0..1; the only hot colour in the game */
vec3 fire( float h ) { return min( h * 9.0, 1.0 ) * mix( vec3( 0.35, 0.02, 0.0 ), vec3( 1.0, 0.105, 0.012 ), smoothstep( 0.0, 0.5, h ) ) * ( 0.25 + 2.2 * h ) + vec3( 1.0, 0.45, 0.16 ) * pow( max( h, 0.0 ), 4.0 ) * 3.0; }
`;
const FRAG = HEAD + /* glsl */`
uniform sampler2D kDepth;
float lin( float d ) { return K_VIEW.z * K_VIEW.w / ( K_VIEW.w - d * ( K_VIEW.w - K_VIEW.z ) ); }
vec2 scr() { return gl_FragCoord.xy / K_VIEW.xy; }
`;
export const mat = (name: string, vs: string, fs: string, u: Record<string, IUniform> = {}, side: Side = DoubleSide, depthTest = true) => { NOISE.value ??= noise(); return new ShaderMaterial({ name: 'vfx.' + name, uniforms: { ...shared, uT: clock, tN: NOISE, ...u }, vertexShader: HEAD + vs, fragmentShader: FRAG + fs, transparent: true, depthWrite: false, depthTest, side, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, toneMapped: false }); };

/** instanced attributes in one ring buffer; only what was written since the last upload is sent (three empties the list of ranges itself, several steps may share one frame) */
class Ring {
  buf: InstancedInterleavedBuffer; a: Float32Array; private at = 0; private lo = 1e9; private hi = -1; private wrapped = false; until = -1e9; mesh: Mesh;
  constructor(private cap: number, private n: number, shape: BufferGeometry, m: ShaderMaterial, order: number) {
    this.a = new Float32Array(cap * n * 4); for (let i = 0; i < cap; i++) { this.a[i * n * 4 + 3] = -1e6; this.a[i * n * 4 + 7] = 1e-3; } this.buf = new InstancedInterleavedBuffer(this.a, n * 4, 1); this.buf.setUsage(DynamicDrawUsage);
    const g = new InstancedBufferGeometry(); g.index = shape.index; g.setAttribute('position', shape.getAttribute('position')); for (let i = 0; i < n; i++) g.setAttribute('a' + i, new InterleavedBufferAttribute(this.buf, 4, i * 4)); g.instanceCount = cap;
    this.mesh = new Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = order; this.mesh.layers.set(FX); this.mesh.matrixAutoUpdate = false; this.mesh.userData.dynamic = true;
  }
  /** offset of a fresh slot; `end` is when it dies */
  slot(end: number) { const i = this.at; this.at = (this.at + 1) % this.cap; if (this.at === 0) this.wrapped = true; if (i < this.lo) this.lo = i; if (i > this.hi) this.hi = i; if (end > this.until) this.until = end; return i * this.n * 4; }
  flush() { if (this.hi >= 0) { const s = this.n * 4; this.buf.addUpdateRange(this.lo * s, (this.hi - this.lo + 1) * s); this.buf.needsUpdate = true; this.lo = 1e9; this.hi = -1; } this.mesh.visible = this.until > clock.value; (this.mesh.geometry as InstancedBufferGeometry).instanceCount = this.wrapped ? this.cap : Math.max(1, this.at); }
  clear() { for (let i = 0; i < this.cap; i++) this.a[i * this.n * 4 + 3] = -1e6; this.lo = 0; this.hi = this.cap - 1; this.until = -1e9; }
}
const QUAD = new BufferGeometry(); QUAD.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); QUAD.setIndex([0, 1, 2, 0, 2, 3]);

// ---------------------------------------------------------------- particles
const PV = /* glsl */`
attribute vec4 a0, a1, a2, a3, a4; uniform vec3 uTo; varying vec2 vQ; varying vec4 vC, vF, vM; varying vec3 vL, vS; varying float vK;
void main() {
  float t = uT - a0.w, k = t / a1.w, kind = a4.x; vK = kind; gl_Position = vec4( 0.0, 0.0, 2.0, 1.0 ); vQ = vec2( 0.0 ); vC = vF = vM = vec4( 0.0 ); vL = vS = vec3( 0.0 ); if ( t < 0.0 || k >= 1.0 ) return;
  float dr = max( a2.w, 0.2 ), e = exp( - dr * t ); vec3 vt = vec3( 0.0, - a2.z / dr, 0.0 ), p = a0.xyz + vt * t + ( a1.xyz - vt ) * ( 1.0 - e ) / dr, v = vt + ( a1.xyz - vt ) * e; float sd = a4.y, s = mix( a2.x, a2.y, kind < 0.5 ? 1.0 - exp( -3.5 * k ) : k );
  if ( kind < 0.5 || kind > 5.5 ) p += vec3( sin( t * 1.3 + sd * 40.0 ), 0.5 * sin( t * 1.7 + sd * 71.0 ), cos( t * 1.1 + sd * 23.0 ) ) * ( kind < 0.5 ? 0.05 : 0.16 ) * min( t, 2.0 );
  if ( kind > 6.5 && a4.z > 0.0 ) { float h = smoothstep( 0.12, 1.0, k ); p = mix( p, uTo + vec3( sin( sd * 91.0 ), sin( sd * 57.0 ) * 1.6, cos( sd * 33.0 ) ) * 0.22, h * h ); }
  float gy = a4.w; if ( kind > 2.5 && kind < 6.5 && p.y < gy ) { if ( kind < 3.5 ) { p.y = gy + 0.01; v *= 0.05; } else { p.y = gy + min( ( gy - p.y ) * 0.22, 0.4 ) + 0.01; v.y *= -0.3; } } if ( kind < 0.5 ) p.y = max( p.y, gy + s * 0.22 );
  vec4 mv = viewMatrix * vec4( p, 1.0 ); float z = - mv.z; if ( z < 0.12 ) return; vec2 q = position.xy; vQ = q; float al = 1.0, px = s * projectionMatrix[1][1] * K_VIEW.y * 0.5 / z;
  if ( kind > 2.5 && px < 0.9 ) { al = px / 0.9; s *= 0.9 / px; }
  if ( kind > 2.5 && kind < 4.5 ) { vec2 w = ( viewMatrix * vec4( v, 0.0 ) ).xy; float l = length( w ); vec2 ax = l > 1e-3 ? w / l : vec2( 0.0, 1.0 ); mv.xy += ax * q.y * s * ( 1.0 + a4.z * l ) + vec2( - ax.y, ax.x ) * q.x * s; }
  else if ( kind > 0.5 && kind < 1.5 ) { float as = a4.z > 0.0 ? a4.z : 1.7, u = q.y * 0.5 + 0.5; mv.xy += vec2( q.x + ( 0.35 * sin( t * 7.0 + sd * 30.0 ) + ( sd - 0.5 ) * 0.7 ) * u * u, u * 2.0 * as - 0.18 ) * s; s = as; }
  else { float an = sd * 6.2832 + ( kind < 0.5 ? a4.z * t : kind < 6.5 ? t * ( sd * 18.0 - 9.0 ) : 0.0 ); vec2 cs = vec2( cos( an ), sin( an ) ); vec2 o = q; if ( kind > 4.5 && kind < 6.5 ) o.x *= 0.25 + 0.75 * abs( sin( t * ( 5.0 + sd * 9.0 ) + sd * 20.0 ) ); mv.xy += vec2( o.x * cs.x - o.y * cs.y, o.x * cs.y + o.y * cs.x ) * s; }
  gl_Position = projectionMatrix * mv; vec4 c = projectionMatrix * viewMatrix * vec4( p, 1.0 ); vec2 uv = c.xy / c.w * 0.5 + 0.5; vec3 dir = normalize( p - cameraPosition ); vec4 f = kFogRaw( uv, z ); vF = vec4( kInscatter( dir, f.xyz ), f.w ); vec3 li = lightAt( uv, z ); if ( kind < 0.5 ) li.z *= 0.35; vL = kInscatter( dir, li ); vS = K_SUNCOL * li.x * 0.16 + kAmb( dir ) * li.y + K_LOC.rgb * li.z;
  vC = vec4( a3.rgb, a3.a * al ); vM = vec4( k, sd, z, s );
}`;
const PF = /* glsl */`
varying vec2 vQ; varying vec4 vC, vF, vM; varying vec3 vL, vS; varying float vK;
void main() {
  float k = vM.x, sd = vM.y, z = vM.z, r = length( vQ ), a = 0.0; vec3 c = vec3( 0.0 ); if ( r > 1.0 && ( vK < 0.5 || vK > 1.5 ) ) discard;
  float back = lin( textureLod( kDepth, scr(), 0.0 ).r ) - z, near = smoothstep( 0.25, 1.1, z );
  if ( vK < 0.5 ) { // smoke, dust, mist: lit like the haze itself
    vec4 n = texture( tN, vQ * 0.17 + vec2( sd * 7.0, sd * 3.0 - uT * 0.012 ) ); float d = ( 1.0 - r ) * 1.5 + ( n.r - 0.5 ) * 1.5 + ( n.g - 0.5 ) * 0.5 - 0.15 - k * k * 0.8; d = smoothstep( 0.0, 0.85, d ); a = d * vC.a * smoothstep( 0.0, 0.05, k ) * ( 1.0 - smoothstep( 0.45, 1.0, k ) ) * clamp( back / ( vM.w * 0.6 + 0.02 ), 0.0, 1.0 ) * near;
    vec3 N = normalize( vec3( vQ + ( n.rg - 0.5 ) * 1.1, 0.55 ) ), L = ( viewMatrix * vec4( K_SUN, 0.0 ) ).xyz; float sh = 0.86 + 0.34 * dot( N, L ) * ( 1.0 - 0.5 * d ) + 0.16 * N.y; c = vC.rgb * ( vL * 0.8 + vS * 0.45 ) * sh;
    c = c * vF.a + vF.rgb; c *= a;
  } else if ( vK < 1.5 ) { // flame: a rounded foot that fades into the glowing ground, a belly, a torn tip
    float up = vQ.y * 0.5 + 0.5, n = texture( tN, vec2( vQ.x * 0.13 + sd * 5.0, vQ.y * 0.10 * vM.w - uT * 0.62 + sd * 3.0 ) ).r, m = texture( tN, vec2( vQ.x * 0.24 - sd * 2.0, vQ.y * 0.17 - uT * 1.05 + sd ) ).g; float w = 1.7 * pow( up + 0.04, 0.42 ) * pow( 1.0 - up, 0.8 );
    float h = ( 1.0 - abs( vQ.x + ( n - 0.5 ) * 0.7 * up ) / max( w, 0.02 ) ) * 1.05 + ( n - 0.5 ) * ( 0.5 + 1.5 * up ) + ( m - 0.5 ) * 0.7 - up * 0.2 - k * 0.65 - ( 1.0 - smoothstep( 0.0, 0.14, k ) ) * 0.7; h *= smoothstep( 1.0, 0.8, abs( vQ.x ) );
    a = smoothstep( 0.04, 0.5, h ) * smoothstep( 0.0, 0.24, up ) * clamp( back / 0.1, 0.0, 1.0 ) * near * vC.a; c = fire( clamp( h * 1.05 - up * 0.12, 0.0, 1.0 ) * ( 1.0 - k * 0.45 ) ) * vC.rgb * a * vF.a; a *= 0.45;
  } else if ( vK < 2.5 ) { float g = 1.0 - r; g = g * g * ( 0.4 + 0.6 * g * g ); c = vC.rgb * g * vC.a * ( 1.0 - k ) * ( 1.0 - k ) * vF.a * clamp( back / 0.2 + 0.4, 0.0, 1.0 ) * near; }
  else if ( vK < 3.5 ) { // liquid: near black with a wet edge
    float w = 1.0 - smoothstep( 0.55, 1.0, r ); a = w * vC.a * ( 1.0 - smoothstep( 0.7, 1.0, k ) ); float g = smoothstep( 0.35, 0.0, length( vQ - vec2( 0.3, 0.35 ) ) ); c = ( vC.rgb * ( vS * 0.8 + 0.02 ) + ( vS * 0.55 + vL * 0.25 ) * g ) * vF.a + vF.rgb; c *= a; }
  else if ( vK < 4.5 ) { float w = exp( - vQ.x * vQ.x * 6.0 ) * ( 1.0 - vQ.y * vQ.y ); c = vC.rgb * w * vC.a * pow( 1.0 - k, 1.4 ) * vF.a; }
  else if ( vK < 6.5 ) { // chips and ash flakes
    float an = atan( vQ.y, vQ.x ), e = 0.72 + 0.2 * sin( an * 3.0 + sd * 60.0 ) + 0.1 * sin( an * 5.0 + sd * 17.0 ); if ( r > e ) discard; a = vC.a * ( 1.0 - smoothstep( 0.7, 1.0, k ) ); c = ( vC.rgb * vS * ( 0.75 + 0.5 * vQ.y ) * 1.3 ) * vF.a + vF.rgb; c *= a; }
  else { float g = exp( - r * r * 5.0 ) - 0.0067; c = vC.rgb * g * vC.a * smoothstep( 0.9, 2.4, z ) * smoothstep( 0.0, 0.12, k ) * ( 1.0 - smoothstep( 0.72, 1.0, k ) ) * vF.a; }
  gl_FragColor = vec4( c, a );
}`;
export interface Spec { n?: number; at: Vector3; /** seconds from now */ wait?: number; /** births spread over this many seconds */ over?: number; /** main direction (unit) and cone 0..2 */ dir?: Vector3; cone?: number; v?: [number, number]; up?: number; /** random offset of the start */ r?: number; ry?: number; life: [number, number]; s0: [number, number]; s1?: [number, number]; g?: number; drag?: number; c: [number, number, number]; a?: number; /** stretch, spin, or 1 to be drawn to the player */ x?: number; /** flames: height over width, varied by half */ tall?: number; gy?: number }
export class Particles {
  soft: Ring; hard: Ring; to = { value: new Vector3() }; private rnd = Math.random; scale = 1;
  constructor(soft: number, hard: number) { const m = mat('particles', PV, PF, { uTo: this.to }); this.soft = new Ring(soft, 5, QUAD, m, 20); this.hard = new Ring(hard, 5, QUAD, m, 30); }
  one(kind: P, x: number, y: number, z: number, vx: number, vy: number, vz: number, wait: number, life: number, s0: number, s1: number, g: number, drag: number, r: number, gg: number, b: number, a: number, ex: number, gy: number) {
    const R = kind <= P.Glow ? this.soft : this.hard, t = clock.value + wait, o = R.slot(t + life), A = R.a; A[o] = x; A[o + 1] = y; A[o + 2] = z; A[o + 3] = t; A[o + 4] = vx; A[o + 5] = vy; A[o + 6] = vz; A[o + 7] = life; A[o + 8] = s0; A[o + 9] = s1; A[o + 10] = g; A[o + 11] = drag; A[o + 12] = r; A[o + 13] = gg; A[o + 14] = b; A[o + 15] = a; A[o + 16] = kind; A[o + 17] = this.rnd(); A[o + 18] = ex; A[o + 19] = gy;
  }
  spray(kind: P, o: Spec) {
    const R = this.rnd, n = Math.max(1, Math.round((o.n ?? 1) * (kind === P.Puff || kind === P.Flame || kind === P.Glow ? 1 : this.scale))), v = o.v ?? [0, 0], c = o.cone ?? 1, r = o.r ?? 0, s1 = o.s1 ?? o.s0;
    for (let i = 0; i < n; i++) { let x = R() * 2 - 1, y = R() * 2 - 1, z = R() * 2 - 1; const l = Math.hypot(x, y, z) || 1; x = (x / l) * c + (o.dir?.x ?? 0); y = (y / l) * c + (o.dir?.y ?? 0); z = (z / l) * c + (o.dir?.z ?? 0); const m = Math.hypot(x, y, z) || 1, V = (v[0] + (v[1] - v[0]) * R()) / m, S = R(), L = o.life[0] + (o.life[1] - o.life[0]) * R(), A = R() * 6.283, q = r * Math.sqrt(R());
      this.one(kind, o.at.x + Math.cos(A) * q, o.at.y + (R() * 2 - 1) * (o.ry ?? r), o.at.z + Math.sin(A) * q, x * V, y * V + (o.up ?? 0), z * V, (o.wait ?? 0) + (o.over ?? 0) * R(), L, o.s0[0] + (o.s0[1] - o.s0[0]) * S, s1[0] + (s1[1] - s1[0]) * S, o.g ?? 0, o.drag ?? 1, o.c[0], o.c[1], o.c[2], o.a ?? 1, o.tall ? o.tall * (0.55 + 0.9 * R() * R()) : o.x ?? 0, o.gy ?? -1e3); }
  }
  flush() { this.soft.flush(); this.hard.flush(); } clear() { this.soft.clear(); this.hard.clear(); }
}

// ---------------------------------------------------------------- decals
const DV = /* glsl */`
attribute vec4 a0, a1, a2, a3; varying vec3 vW; varying vec4 vA, vB, vN, vE; varying float vT;
void main() {
  float t = uT - a0.w; vA = vec4( a0.xyz, a1.x ); vB = a1; vN = a2; vE = a3; vT = t; gl_Position = vec4( 0.0, 0.0, 2.0, 1.0 ); vW = vec3( 0.0 ); if ( t < 0.0 || t >= a1.y ) return;
  vec3 n = a2.xyz, u = normalize( abs( n.y ) > 0.9 ? cross( n, vec3( 0.0, 0.0, 1.0 ) ) : cross( n, vec3( 0.0, 1.0, 0.0 ) ) ), v = cross( n, u ); vW = a0.xyz + ( u * position.x + v * position.z ) * a1.x * 1.06 + n * position.y * a2.w; gl_Position = projectionMatrix * viewMatrix * vec4( vW, 1.0 );
}`;
const DF = /* glsl */`
varying vec3 vW; varying vec4 vA, vB, vN, vE; varying float vT;
void main() {
  vec3 ray = vW - cameraPosition; float zr = - ( viewMatrix * vec4( ray, 0.0 ) ).z, z = lin( textureLod( kDepth, scr(), 0.0 ).r ); vec3 wp = cameraPosition + ray * ( z / zr ), d = wp - vA.xyz, n = vN.xyz; float R = vB.x, h = dot( d, n ); if ( abs( h ) > vN.w || z > 150.0 ) discard;
  vec3 dx = dFdx( wp ), dy = dFdy( wp ), g = normalize( cross( dx, dy ) ); float flatness = smoothstep( 0.45, 0.75, abs( dot( g, n ) ) );
  vec3 u = normalize( abs( n.y ) > 0.9 ? cross( n, vec3( 0.0, 0.0, 1.0 ) ) : cross( n, vec3( 0.0, 1.0, 0.0 ) ) ), v = cross( n, u ); vec2 p = vec2( dot( d, u ), dot( d, v ) ); float r = length( p ), aa = max( z / K_VIEW.y * 1.6, 0.004 ), kind = vB.z, sd = vB.w, k = vT / vB.y, a = 0.0; vec3 c = vec3( 0.0 ), em = vec3( 0.0 ); if ( r > R * 1.06 ) discard;
  vec2 uv = scr(); vec3 dir = normalize( ray ), li = lightAt( uv, z ), sky = kAmb( dir ) * li.y + K_LOC.rgb * li.z, med = kInscatter( dir, li ); vec2 q = p + sd * 17.0; float ang = atan( p.y, p.x );
  if ( kind < 0.5 ) { // ripples on standing water
    float f = R * sqrt( k ), w = 0.0; for ( int i = 0; i < 3; i ++ ) { float x = ( r - f * ( 1.0 - 0.3 * float( i ) ) ) / ( 0.022 + 0.03 * k ); w += exp( - x * x ) * sign( x ) * ( 1.0 - 0.25 * float( i ) ) * min( abs( x ) * 2.0, 1.0 ); } float fd = ( 1.0 - k ) * ( 1.0 - k ); em = ( med * 0.7 + sky ) * max( w, 0.0 ) * fd * vE.x; a = min( abs( w ), 1.0 ) * 0.35 * fd * vE.x; c = vec3( 0.0 );
  } else if ( kind < 1.5 ) { // cracked flagstones
    float fd = 1.0 - smoothstep( 0.6, 1.0, k ); vec4 n1 = texture( tN, q * 0.05 + 0.1 * ( texture( tN, q * 0.09 ).rg - 0.5 ) ); float x = r / R, w = mix( 0.16, 0.03, x ), ln = 1.0 - smoothstep( w * 0.35, w, n1.b ); float spoke = abs( fract( ang * 1.4324 + 0.5 * ( texture( tN, q * 0.06 ).r - 0.5 ) + sd * 3.0 ) - 0.5 ) * r; ln = max( ln, ( 1.0 - smoothstep( 0.008, 0.05, spoke ) ) * step( 0.12, x ) ); ln *= smoothstep( 1.0, 0.55, x + ( n1.a - 0.5 ) * 0.5 ) * step( vE.y, 1.0 + x * 0.0 );
    float dust = smoothstep( 1.0, 0.1, x ) * ( 0.35 + 0.65 * n1.r ) * 0.38; a = max( ln * 0.92, dust ) * fd; c = mix( ( sky * 0.5 + med * 0.35 ) * vec3( 0.55, 0.56, 0.55 ), vec3( 0.004 ), ln );
    em = fire( ln * vE.x * exp( - vT * 0.9 ) ) * ln * step( 0.01, vE.x ) * 1.5 * fd;
  } else if ( kind < 2.5 ) { // something will land here: the rim is the radius, the fill is the time left
    float e = k, rim = 1.0 - smoothstep( aa, aa + 0.05, abs( r - R + 0.05 ) ), f = e * R, ins = 1.0 - smoothstep( f - aa, f + aa, r ), ed = exp( - abs( r - f ) * 14.0 ) * step( r, f + 0.3 ); float n1 = texture( tN, q * 0.22 + vec2( 0.0, uT * 0.05 ) ).r; float beat = 0.8 + 0.2 * sin( uT * ( 10.0 + 22.0 * e ) );
    float I = ( rim * 1.0 + ins * ( 0.10 + 0.22 * n1 ) * ( 0.6 + e ) + ed * 0.55 ) * step( r, R ) * smoothstep( 0.0, 0.08, k ); em = vec3( 1.0, 0.13, 0.02 ) * I * beat * ( 1.6 + 1.6 * e ); a = clamp( step( r, R ) * ( 0.35 + 0.3 * rim ), 0.0, 1.0 ) * smoothstep( 0.0, 0.1, k ); c = vec3( 0.004, 0.003, 0.003 );
  } else if ( kind < 3.5 ) { // burning ground up to its edge
    float in1 = smoothstep( 0.0, 0.06, k ) , out1 = 1.0 - smoothstep( 0.86, 1.0, k ), gr = R * min( vT * 7.0, 1.0 ); vec4 n1 = texture( tN, q * 0.11 + vec2( uT * 0.012, 0.0 ) ), n2 = texture( tN, q * 0.31 - vec2( 0.0, uT * 0.06 ) ); float inside = 1.0 - smoothstep( gr - aa, gr + aa, r ); float vein = 1.0 - smoothstep( 0.0, 0.30, n1.b + ( n2.r - 0.5 ) * 0.25 ), rim = exp( - abs( r - gr + 0.05 ) * 22.0 );
    float heat = ( vein * 0.75 + 0.25 * smoothstep( 0.45, 0.8, n2.r ) + rim * ( 0.6 + 0.5 * n2.g ) ) * ( 0.8 + 0.2 * sin( uT * 7.0 + n1.a * 20.0 ) ); em = fire( clamp( heat * 0.8, 0.0, 0.9 ) ) * inside * out1 * in1 * 1.25; a = inside * 0.8 * out1; c = vec3( 0.006, 0.005, 0.005 );
  } else if ( kind < 4.5 ) { // shock ring: exactly the band that hurts, [f - w/2, f + w/2], with what it leaves behind
    float f = vE.x + vE.y * vT, w = vE.z * 0.5, x = r - f, on = smoothstep( vB.y, vB.y - 0.12, vT ) * smoothstep( 0.0, 0.04, vT ); vec2 pq = vec2( ang * 4.0 * floor( R ) / 6.2832 * 0.5, x * 0.28 ); float n1 = textureLod( tN, vec2( ang * 3.8197, ( r - f * 0.55 ) * 0.22 ), 1.0 ).r, n2 = texture( tN, p * 0.5 ).g; float band = smoothstep( - w - aa, - w + 0.12, x ) * ( 1.0 - smoothstep( w - 0.03 - aa, w + aa, x ) ), lead = exp( - abs( x - w + 0.05 ) * 16.0 ) * step( x, w + aa ), tail = smoothstep( - w - 1.9, - w, x ) * step( x, - w + 0.12 );
    if ( vE.w > 0.5 ) { float heat = band * ( 0.45 + 0.6 * n1 ) + lead * 0.7 + tail * tail * smoothstep( 0.5, 0.75, n2 ) * 0.4; em = fire( clamp( heat, 0.0, 1.0 ) ) * on * 1.5; a = ( band * 0.75 + tail * 0.5 ) * on; c = vec3( 0.006, 0.004, 0.004 ); }
    else { float foam = band * smoothstep( 0.25, 0.7, n1 * 0.6 + n2 * 0.6 + lead * 0.6 ) + lead; vec3 lit = med * 1.1 + sky * 1.5 + K_SUNCOL * li.x * 0.04; a = clamp( foam * 0.95 + band * 0.45 + tail * 0.3 * n2, 0.0, 1.0 ) * on; c = lit * ( foam * 0.95 + 0.12 + tail * n2 * 0.25 ) / max( 0.4, 1.0 ); }
  } else if ( kind < 5.5 ) { // spilt seawater or blood
    float gr = R * ( 0.55 + 0.45 * ( 1.0 - exp( - vT * 5.0 ) ) ), n1 = texture( tN, q * ( 0.33 / max( R, 0.25 ) ) ).r, sp = texture( tN, q * 0.8 ).a, m = smoothstep( 0.0, 0.12, 1.0 - r / gr + ( n1 - 0.55 ) * 1.6 ); a = m * vE.w * ( 1.0 - smoothstep( 0.65, 1.0, k ) ); vec3 hN = normalize( vec3( ( n1 - 0.5 ) * 0.6, 1.0, ( sp - 0.5 ) * 0.2 ) ); c = vE.rgb * sky + med * 0.10 * pow( 1.0 - abs( dot( dir, hN ) ), 3.0 );
  } else if ( kind < 6.5 ) { // pressure of the bell: a low ring of pushed mist
    float f = R * ( 1.0 - ( 1.0 - k ) * ( 1.0 - k ) ), x = r - f, n1 = textureLod( tN, vec2( ang * 1.9099, r * 0.12 - uT * 0.1 ), 1.0 ).r; a = ( smoothstep( -1.1, 0.0, x ) * ( 1.0 - smoothstep( 0.0, 0.10, x ) ) ) * ( 0.35 + 0.65 * n1 ) * ( 1.0 - k ) * vE.x; c = med * 1.3 + sky * 0.8; float edge = exp( - abs( x - 0.05 ) * 18.0 ) * ( 1.0 - k ) * vE.x; c = mix( c, sky * 0.06, edge * 0.8 ); a = max( a, edge * 0.8 );
  } else if ( kind < 7.5 ) { // blade scratch
    vec2 w = mat2( cos( sd * 6.28 ), sin( sd * 6.28 ), - sin( sd * 6.28 ), cos( sd * 6.28 ) ) * p; float n1 = texture( tN, w * vec2( 0.8, 3.0 ) + sd ).g, l = ( 1.0 - smoothstep( 0.0, 0.012 + 0.012 * n1, abs( w.y + ( n1 - 0.5 ) * 0.03 ) ) ) * smoothstep( R, R * 0.4, abs( w.x ) ); a = l * 0.8 * ( 1.0 - smoothstep( 0.7, 1.0, k ) ); c = ( sky + med * 0.4 ) * 0.7; em = vec3( 1.0, 0.75, 0.45 ) * l * exp( - vT * 9.0 ) * 2.0;
  } else { float n1 = texture( tN, q * 0.3 ).r, n2 = texture( tN, q * 0.16 ).b, m = smoothstep( 0.0, 0.5, 1.0 - r / R + ( n1 - 0.5 ) * 0.8 ); a = m * 0.8 * ( 1.0 - smoothstep( 0.6, 1.0, k ) ); c = vec3( 0.005 ); em = fire( ( 1.0 - smoothstep( 0.0, 0.25, n2 ) ) * exp( - vT * 1.1 ) * 0.7 ) * m * step( 0.02, exp( - vT * 1.1 ) ) * 0.8 * exp( - vT * 1.1 ); }
  vec4 f = kFog( dir, uv, z ); a *= flatness; gl_FragColor = vec4( ( c * f.a + f.rgb ) * a + em * f.a * flatness, a );
}`;
const UP = new Vector3(0, 1, 0);
export class Decals {
  ring: Ring; constructor(cap: number) { const b = new BoxGeometry(2, 2, 2); this.ring = new Ring(cap, 4, b, mat('decals', DV, DF, {}, BackSide, false), 10); }
  /** e0..e3: what each kind needs, see the shader */
  add(kind: D, p: Vector3, R: number, life: number, e0 = 0, e1 = 0, e2 = 0, e3 = 0, wait = 0, n = UP, depth = 0.45) { const r = this.ring, t = clock.value + wait, o = r.slot(t + life), A = r.a; A[o] = p.x; A[o + 1] = p.y; A[o + 2] = p.z; A[o + 3] = t; A[o + 4] = R; A[o + 5] = life; A[o + 6] = kind; A[o + 7] = Math.random(); A[o + 8] = n.x; A[o + 9] = n.y; A[o + 10] = n.z; A[o + 11] = depth; A[o + 12] = e0; A[o + 13] = e1; A[o + 14] = e2; A[o + 15] = e3; }
}

// ---------------------------------------------------------------- upright rings
const SEG = 160;
const WV = /* glsl */`
attribute vec4 a0, a1, a2; varying vec4 vA, vF; varying vec3 vL, vS; varying float vZ;
void main() {
  float t = uT - a0.w, life = a1.y; gl_Position = vec4( 0.0, 0.0, 2.0, 1.0 ); vA = vF = vec4( 0.0 ); vL = vS = vec3( 0.0 ); vZ = 1.0; if ( t < 0.0 || t >= life ) return;
  float an = position.x * 6.2832 + a2.x, f = a1.x + a1.z * t, fire = step( 0.0, a1.w ), w = abs( a1.w ); vec2 cs = vec2( cos( an ), sin( an ) ); float n = textureLod( tN, vec2( position.x * 6.0, t * 0.35 ), 0.0 ).r, H = mix( 0.62, 0.85, fire ) * ( 0.45 + 1.1 * n ) * smoothstep( 0.0, 0.12, t ) * smoothstep( life, life - 0.2, t ); float v = position.y, rr = f + w * 0.5 * ( position.z - 0.5 ) * 1.2 + ( 1.0 - fire ) * v * v * 0.28; vec3 p = a0.xyz + vec3( cs.x * rr, v * H - 0.02, cs.y * rr );
  vec4 mv = viewMatrix * vec4( p, 1.0 ); gl_Position = projectionMatrix * mv; float z = - mv.z; vec2 uv = gl_Position.xy / max( gl_Position.w, 1e-3 ) * 0.5 + 0.5; vec3 dir = normalize( p - cameraPosition ); vec4 g = kFogRaw( uv, z ); vF = vec4( kInscatter( dir, g.xyz ), g.w ); vec3 li = lightAt( uv, z ); vL = kInscatter( dir, li ); vS = K_SUNCOL * li.x * 0.12 + kAmb( dir ) * li.y + K_LOC.rgb * li.z; vA = vec4( ( position.x - 0.5 ) * f, v, t, fire ); vZ = z;
}`;
const WF = /* glsl */`
varying vec4 vA, vF; varying vec3 vL, vS; varying float vZ;
void main() {
  float v = vA.y, back = clamp( ( lin( textureLod( kDepth, scr(), 0.0 ).r ) - vZ ) / 0.15, 0.0, 1.0 ) * smoothstep( 0.3, 1.0, vZ ); vec3 c; float a;
  if ( vA.w > 0.5 ) { float n = texture( tN, vec2( vA.x * 0.75, v * 0.22 - uT * 0.95 ) ).r, m = texture( tN, vec2( vA.x * 1.5, v * 0.4 - uT * 1.5 ) ).g, h = 1.05 - v * 1.35 + ( n - 0.5 ) * 1.9 + ( m - 0.5 ) * 0.6; h *= smoothstep( 1.0, 0.8, v ); a = smoothstep( 0.05, 0.45, h ) * back; c = fire( clamp( h * 0.8, 0.0, 1.0 ) ) * a * vF.a; a *= 0.5; }
  else { float n = texture( tN, vec2( vA.x * 0.9, v * 0.25 - uT * 0.25 ) ).r, m = texture( tN, vec2( vA.x * 2.2, v * 0.7 + uT * 0.3 ) ).g, h = 1.0 - v * 1.25 + ( n - 0.5 ) * 1.8 + ( m - 0.5 ) * 0.8; h *= smoothstep( 1.0, 0.8, v ); a = smoothstep( 0.02, 0.35, h ) * back * 0.85; float cap = smoothstep( 0.55, 0.05, h ); c = ( vS * mix( 0.35, 1.9, cap ) + vL * mix( 0.35, 1.2, cap ) ) * vF.a + vF.rgb; c *= a; }
  gl_FragColor = vec4( c, a );
}`;
export class Rings {
  ring: Ring; constructor(cap: number) {
    const v: number[] = [], ix: number[] = []; for (const side of [0, 1]) { const b = v.length / 3; for (let i = 0; i <= SEG; i++) for (let j = 0; j < 3; j++) v.push(i / SEG, j / 2, side); for (let i = 0; i < SEG; i++) for (let j = 0; j < 2; j++) { const o = b + i * 3 + j; ix.push(o, o + 3, o + 1, o + 1, o + 3, o + 4); } }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(v), 3)); g.setIndex(ix); this.ring = new Ring(cap, 3, g, mat('rings', WV, WF), 15);
  }
  /** seam: direction in which the noise does not close, best turned away from the viewer */
  add(p: Vector3, r0: number, speed: number, life: number, width: number, fire: boolean, seam: number) { const r = this.ring, o = r.slot(clock.value + life), A = r.a; A[o] = p.x; A[o + 1] = p.y; A[o + 2] = p.z; A[o + 3] = clock.value; A[o + 4] = r0; A[o + 5] = life; A[o + 6] = speed; A[o + 7] = fire ? width : -width; A[o + 8] = seam; }
}
