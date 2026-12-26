// Painted dusk: a gradient that ends in the fog's own colour, two decks of thin cloud drawn out along the horizon, and room for a veiled sun disc.
// It is painted once per mood into a panorama (rows crowd toward the horizon); the sun's glow and disc are added per pixel by the composite pass.
import { HalfFloatType, LinearFilter, PMREMGenerator, RepeatWrapping, EquirectangularReflectionMapping, type Scene, type WebGLCubeRenderTarget, type WebGLRenderTarget } from 'three';
import { shared } from './chunks';
import { pass, target, type Screen } from './pass';

const SKY = /* glsl */`
uniform vec4 zen, hor, dark, lit; // zenith, mid sky, cloud bodies (w = cover), cloud rims (w = haze height)
uniform float seed;
float h3( vec3 p ) { p = fract( p * 0.1031 ); p += dot( p, p.zyx + 31.32 ); return fract( ( p.x + p.y ) * p.z ); }
float n3( vec3 p ) { vec3 i = floor( p ), f = fract( p ); f = f * f * f * ( f * ( f * 6.0 - 15.0 ) + 10.0 ); return mix( mix( mix( h3( i ), h3( i + vec3( 1, 0, 0 ) ), f.x ), mix( h3( i + vec3( 0, 1, 0 ) ), h3( i + vec3( 1, 1, 0 ) ), f.x ), f.y ), mix( mix( h3( i + vec3( 0, 0, 1 ) ), h3( i + vec3( 1, 0, 1 ) ), f.x ), mix( h3( i + vec3( 0, 1, 1 ) ), h3( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z ); }
float fbm( vec3 p, int n ) { float a = 0.5, s = 0.0, w = 0.0; for ( int i = 0; i < n; i ++ ) { s += a * n3( p ); w += a; p = p * 2.03 + vec3( 17.1, 3.7, 9.2 ); a *= 0.52; } return s / w; }
/** rgb: sky without the sun's glow, a: how much of that glow comes through */
vec4 sky( vec3 d ) {
  float y = max( d.y, 0.0 ), sd = dot( d, K_SUN ), near = 0.5 + 0.5 * sd; vec3 hz = kAmb( d );
  vec3 c = mix( hor.rgb, zen.rgb, 1.0 - exp( - y * 3.4 ) ); c *= mix( 0.42, 1.0, pow( near, 1.5 ) ); float t = 1.0;
  // high veil: broad, soft, seen in perspective
  vec2 q = d.xz / ( y + 0.16 ); vec3 w = vec3( q * vec2( 0.42, 0.95 ), seed ); w.xy += 0.55 * ( fbm( w * 0.7 + 4.0, 3 ) - 0.5 ); float a = fbm( w * 1.3, 6 ); float veil = smoothstep( 1.02 - dark.w, 1.42 - dark.w, a + 0.32 ) * smoothstep( 0.0, 0.22, y );
  c = mix( c, mix( dark.rgb, lit.rgb, 0.18 + 0.5 * pow( near, 6.0 ) ), veil * 0.62 ); t *= 1.0 - 0.45 * veil;
  // low banks: long flat strips with torn upper edges, darker than the haze behind them, rims lit where they pass the sun
  float e = asin( clamp( d.y, -1.0, 1.0 ) ); vec2 az = normalize( d.xz + 1e-5 );
  for ( int i = 0; i < 3; i ++ ) { float k = float( i ); float at = 0.105 + 0.095 * k; vec3 p = vec3( az * ( 2.6 + k * 0.8 ), e * ( 15.0 - 3.0 * k ) + k * 7.3 + seed ); p.z += 1.1 * ( fbm( p * vec3( 1.6, 1.6, 0.5 ) + 11.0, 3 ) - 0.5 );
    float f = fbm( p, 6 ), f2 = fbm( p + vec3( 0.0, 0.0, -0.32 ), 4 ); float band = exp( - pow( ( e - at ) / ( 0.05 + 0.035 * k ), 2.0 ) ); float m = smoothstep( 0.5, 0.72, f * ( 0.62 + 0.55 * band ) + 0.1 * dark.w ) * band; float rim = clamp( ( f - f2 ) * 3.2 + 0.35, 0.0, 1.0 );
    c = mix( c, mix( dark.rgb * ( 0.75 + 0.2 * k ), lit.rgb, rim * ( 0.12 + 0.88 * pow( near, 10.0 ) ) ), m * 0.7 ); t *= 1.0 - 0.6 * m; }
  // the horizon drowns in haze
  float h = exp( - y / lit.w ); c = mix( c, hz, h ); t = mix( t, 1.0, h );
  if ( d.y < 0.0 ) c = mix( hz, hz * 0.35, smoothstep( 0.0, -0.5, d.y ) );
  return vec4( c, t );
}
`;
/** panorama coordinates; the composite pass needs the inverse, so both live here */
export const PANO = /* glsl */`
vec2 panoUv( vec3 d ) { float e = asin( clamp( d.y, -1.0, 1.0 ) ) / 1.5707963; return vec2( atan( d.x, d.z ) * 0.15915494 + 0.5, 0.35 + ( e < 0.0 ? - 0.35 * sqrt( - e ) : 0.65 * sqrt( e ) ) ); }
`;
export interface SkyLook { zen: number[]; hor: number[]; dark: number[]; lit: number[]; cover: number; haze: number }
export class Sky {
  rt: WebGLRenderTarget; private env: WebGLRenderTarget; private pm: PMREMGenerator; private cube: WebGLCubeRenderTarget | null = null;
  private u = { kG: shared.kG, zen: { value: [0, 0, 0, 0] }, hor: { value: [0, 0, 0, 0] }, dark: { value: [0, 0, 0, 0] }, lit: { value: [0, 0, 0, 0] }, seed: { value: 3.7 } };
  private pano = pass('sky', `#include <common>\n${SKY} void main() { float v = vUv.y - 0.35; float e = v < 0.0 ? - ( v * v ) / 0.1225 : v * v / 0.4225; e *= 1.5707963; float a = ( vUv.x - 0.5 ) * 6.2831853; o = sky( vec3( sin( a ) * cos( e ), sin( e ), cos( a ) * cos( e ) ) ); }`, this.u);
  // what surfaces see: the sky plus the glow, over a nearly black, wet ground
  private eq = pass('skyEnv', `#include <common>\n${SKY} uniform vec4 ground; void main() { float a = ( vUv.x - 0.5 ) * 6.2831853, e = ( vUv.y - 0.5 ) * 3.1415927; vec3 d = vec3( cos( a ) * cos( e ), sin( e ), sin( a ) * cos( e ) ); vec4 s = sky( normalize( vec3( d.x, abs( d.y ), d.z ) ) ); vec3 c = s.rgb + s.a * K_SUNCOL * K_AMB.w * min( kPhase( dot( normalize( vec3( d.x, abs( d.y ), d.z ) ), K_SUN ) ), 1.2 ) * K_FAR2.y; o = vec4( d.y < 0.0 ? c * mix( ground.rgb, ground.rgb * 0.4, clamp( - d.y * 2.0, 0.0, 1.0 ) ) : c, 1.0 ); }`, { ...this.u, ground: { value: [0.13, 0.14, 0.15, 0] } });
  constructor(private scr: Screen, w: number) {
    this.rt = target(w, w / 2, { name: 'sky' }); this.rt.texture.wrapS = RepeatWrapping; this.env = target(1024, 512, { type: HalfFloatType, name: 'skyEnv' }); this.env.texture.mapping = EquirectangularReflectionMapping; this.env.texture.minFilter = LinearFilter; this.pm = new PMREMGenerator(scr.R);
  }
  paint(l: SkyLook) { const u = this.u; u.zen.value = [...l.zen, 0]; u.hor.value = [...l.hor, 0]; u.dark.value = [...l.dark, l.cover]; u.lit.value = [...l.lit, l.haze]; this.scr.draw(this.pano, this.rt); }
  /** reflections and ambient light; heavier than paint(), so the pipeline calls it a few times during a change of mood */
  light(scene: Scene) { this.scr.draw(this.eq, this.env); this.cube = this.pm.fromEquirectangular(this.env.texture, this.cube as any) as unknown as WebGLCubeRenderTarget; scene.environment = this.cube.texture; }
  passes() { return [this.pano, this.eq]; }
}
