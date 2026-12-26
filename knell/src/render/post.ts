// Everything between the lit scene and the screen: ambient occlusion, haze and sky, temporal anti-aliasing, bloom, tone mapping and grade.
import { FloatType, HalfFloatType, RGFormat, UnsignedByteType, Vector2, type WebGLRenderTarget } from 'three';
import { shared } from './chunks';
import { pass, target, type Screen, type Uniforms } from './pass';
import { PANO } from './sky';

const Z = 'float lin( float d ) { return K_VIEW.z * K_VIEW.w / ( K_VIEW.w - d * ( K_VIEW.w - K_VIEW.z ) ); }\n';
/** half resolution: r = ambient visibility, g = view depth. Horizon-based (GTAO) with two directions, four steps each way */
const AO = /* glsl */`
#include <common>
uniform sampler2D tDepth; uniform vec2 tanh, px; uniform vec4 cfg; // radius m, strength, frame, -
${Z}
vec3 pos( vec2 uv ) { float z = lin( textureLod( tDepth, uv, 0.0 ).r ); return vec3( ( uv * 2.0 - 1.0 ) * tanh * z, - z ); }
void main() {
  float d = textureLod( tDepth, vUv, 0.0 ).r; if ( d >= 1.0 ) { o = vec4( 1.0, 1e4, 0.0, 1.0 ); return; }
  vec3 P = pos( vUv ); vec3 V = normalize( - P ); vec3 r = pos( vUv + vec2( px.x, 0.0 ) ) - P, l = P - pos( vUv - vec2( px.x, 0.0 ) ), u = pos( vUv + vec2( 0.0, px.y ) ) - P, b = P - pos( vUv - vec2( 0.0, px.y ) );
  vec3 N = normalize( cross( abs( r.z ) < abs( l.z ) ? r : l, abs( u.z ) < abs( b.z ) ? u : b ) );
  float radius = cfg.x * clamp( 0.6 + 0.02 * - P.z, 0.6, 1.6 ); float rp = min( radius / ( - P.z * tanh.y * 2.0 ), 0.16 ); if ( rp < px.y * 1.5 ) { o = vec4( 1.0, - P.z, 0.0, 1.0 ); return; }
  vec2 fc = gl_FragCoord.xy; float n1 = kIGN( fc + 5.588238 * cfg.z ), n2 = fract( n1 * 7.13 + 0.61803 * ( fc.x + 2.0 * fc.y ) ); float a = 0.0;
  for ( int i = 0; i < SLICES; i ++ ) {
    float ph = ( float( i ) + n1 ) * 3.14159265 / float( SLICES ); vec2 w = vec2( cos( ph ), sin( ph ) ); vec3 D = vec3( w, 0.0 ); vec3 od = D - dot( D, V ) * V, ax = normalize( cross( od, V ) ); vec3 pn = N - ax * dot( N, ax ); float pl = length( pn ); float cn = clamp( dot( pn, V ) / max( pl, 1e-4 ), 0.0, 1.0 ); float n = sign( dot( od, pn ) ) * acos( cn );
    vec2 hc = vec2( cos( n - 1.5707963 ), cos( n + 1.5707963 ) ); vec2 h0 = hc;
    for ( int k = 0; k < STEPS; k ++ ) { float s = ( float( k ) + n2 ) / float( STEPS ); s = s * s * 0.9 + 0.1 * s; vec2 off = w * vec2( tanh.y / tanh.x, 1.0 ) * max( s * rp, px.y * ( float( k ) + 1.0 ) );
      vec3 p1 = pos( vUv + off ) - P, p2 = pos( vUv - off ) - P; float l1 = length( p1 ), l2 = length( p2 ); hc.y = max( hc.y, mix( h0.y, dot( p1 / l1, V ), clamp( 1.6 - 1.6 * l1 / radius, 0.0, 1.0 ) ) ); hc.x = max( hc.x, mix( h0.x, dot( p2 / l2, V ), clamp( 1.6 - 1.6 * l2 / radius, 0.0, 1.0 ) ) ); }
    float t1 = - acos( clamp( hc.x, -1.0, 1.0 ) ), t2 = acos( clamp( hc.y, -1.0, 1.0 ) ); t1 = n + max( t1 - n, -1.5707963 ); t2 = n + min( t2 - n, 1.5707963 );
    a += pl * 0.25 * ( ( cn + 2.0 * t1 * sin( n ) - cos( 2.0 * t1 - n ) ) + ( cn + 2.0 * t2 * sin( n ) - cos( 2.0 * t2 - n ) ) );
  }
  o = vec4( pow( clamp( a / float( SLICES ), 0.0, 1.0 ), cfg.y ), - P.z, 0.0, 1.0 );
}`;
/** 4x4 box that removes the 4x4 dither exactly, without crossing depth edges */
const AOB = /* glsl */`
uniform sampler2D t; uniform vec2 px;
void main() { vec2 c = textureLod( t, vUv, 0.0 ).rg; float s = c.r, w = 1.0; for ( int y = -2; y < 2; y ++ ) for ( int x = -2; x < 2; x ++ ) { if ( x == 0 && y == 0 ) continue; vec2 v = textureLod( t, vUv + vec2( x, y ) * px, 0.0 ).rg; float k = max( 0.0, 1.0 - abs( v.g - c.g ) / ( 0.04 * c.g + 0.02 ) ); s += v.r * k; w += k; } o = vec4( s / w, c.g, 0.0, 1.0 ); }`;
/** scene x AO, then haze; the sky where there is no surface. The sun's disc belongs here too, so haze veils it like everything else */
const COMP = /* glsl */`
#include <common>
#include <fog>
${PANO}${Z}
bool bad( vec4 c ) { return any( isnan( c ) ) || any( isinf( c ) ); }
uniform sampler2D tScene, tDepth, tAO, tSky; uniform mat4 cam; uniform vec2 tanh, aoPx; uniform vec4 disc; uniform vec3 discDir; uniform float aoOn, drift;
void main() {
  vec4 c = texelFetch( tScene, ivec2( gl_FragCoord.xy ), 0 );
  if ( bad( c ) ) { c = vec4( 0.0 ); float n = 0.0; for ( int i = 0; i < 4; i ++ ) { vec4 e = texelFetch( tScene, clamp( ivec2( gl_FragCoord.xy ) + ivec2( ( i & 1 ) * 2 - 1, ( i >> 1 ) * 2 - 1 ), ivec2( 0 ), textureSize( tScene, 0 ) - 1 ), 0 ); if ( ! bad( e ) ) { c += e; n ++; } } c = n > 0.0 ? c / n : vec4( 0.0, 0.0, 0.0, 1.0 ); } // one broken triangle must stay one pixel: temporal filter and bloom would spread it
  float d = texelFetch( tDepth, ivec2( gl_FragCoord.xy ), 0 ).r; vec2 ndc = vUv * 2.0 - 1.0; vec3 v = vec3( ndc * tanh, -1.0 ); float vl = length( v ); vec3 dir = mat3( cam ) * ( v / vl ); float z = lin( d ); vec3 col;
  // the grid is coarse: half a cell of noise hides what is left of it
  vec2 j = vec2( kIGN( gl_FragCoord.xy + 5.588238 * K_FRAME ), kIGN( gl_FragCoord.yx + 31.7 + 5.588238 * K_FRAME ) ) - 0.5; vec4 f = kFogRaw( vUv + j / K_FROX.xy * 0.9, min( z, K_FROXD.w ) );
  if ( d >= 1.0 ) {
    vec4 s = texture( tSky, panoUv( dir ) + vec2( drift, 0.0 ) ); vec4 s1 = s; float cs = dot( dir, discDir ); float a = acos( min( cs, 1.0 ) ); float edge = 1.0 - smoothstep( disc.x * 0.86, disc.x * 1.1, a );
    col = s.rgb + K_SUNCOL * K_AMB.w * s.a * kPhase( dot( dir, K_SUN ) ) * K_FAR2.y; col += K_SUNCOL * s.a * ( disc.y * edge * mix( 0.75, 1.0, sqrt( max( 0.0, 1.0 - a * a / ( disc.x * disc.x ) ) ) ) + disc.z * exp( - a / ( disc.x * 2.2 ) ) );
  } else {
    float ao = 1.0;
    if ( aoOn > 0.0 ) { vec2 q = vUv / aoPx - 0.5, i = floor( q ), fr = q - i; float w = 0.0, s = 0.0; for ( int k = 0; k < 4; k ++ ) { vec2 e = vec2( k & 1, k >> 1 ); vec2 t = texelFetch( tAO, ivec2( clamp( i + e, vec2( 0.0 ), 1.0 / aoPx - 1.0 ) ), 0 ).rg; vec2 b = mix( 1.0 - fr, fr, e ); float g = ( b.x * b.y + 0.01 ) / ( 0.02 * z + abs( t.g - z ) ); s += t.r * g; w += g; } ao = s / w; float lum = dot( c.rgb, vec3( 0.3, 0.6, 0.1 ) ); ao = mix( 1.0, ao, aoOn * ( 1.0 - 0.6 * smoothstep( 0.25, 1.5, lum ) ) ); }
    // creases in stone are tinted, never black
    col = c.rgb * mix( vec3( ao ), vec3( 1.0 ), vec3( 0.0, 0.015, 0.03 ) * ( 1.0 - ao ) ); float far = max( 0.0, z - K_FROXD.w ); if ( far > 0.0 ) col = mix( kHaze( dir ), col, exp( - far * K_FAR2.x ) );
  }
  o = vec4( max( col * f.w + kInscatter( dir, f.xyz ), 0.0 ), 1.0 );
}`;
const TAA = /* glsl */`
uniform sampler2D tCur, tHist, tDepth, tVel; uniform mat4 reproj; uniform vec2 px, jit, nf; uniform float reset, hasVel; // history keeps view depth in alpha
vec3 enc( vec3 c ) { c = max( c, 0.0 ); c /= 1.0 + max( c.r, max( c.g, c.b ) ); return vec3( dot( c, vec3( 0.25, 0.5, 0.25 ) ), dot( c, vec3( 0.5, 0.0, -0.5 ) ), dot( c, vec3( -0.25, 0.5, -0.25 ) ) ); }
vec3 dec( vec3 y ) { vec3 c = max( vec3( y.x + y.y - y.z, y.x + y.z, y.x - y.y - y.z ), 0.0 ); return c / max( 1.0 - max( c.r, max( c.g, c.b ) ), 1e-3 ); }
vec3 hist( vec2 uv ) { vec2 s = 1.0 / px, p = uv * s, c = floor( p - 0.5 ) + 0.5, f = p - c, w0 = f * ( -0.5 + f * ( 1.0 - 0.5 * f ) ), w1 = 1.0 + f * f * ( -2.5 + 1.5 * f ), w2 = f * ( 0.5 + f * ( 2.0 - 1.5 * f ) ), w3 = f * f * ( -0.5 + 0.5 * f ), w12 = w1 + w2, t0 = ( c - 1.0 ) * px, t3 = ( c + 2.0 ) * px, t12 = ( c + w2 / w12 ) * px;
  vec4 r = vec4( textureLod( tHist, vec2( t12.x, t0.y ), 0.0 ).rgb, 1.0 ) * w12.x * w0.y + vec4( textureLod( tHist, vec2( t0.x, t12.y ), 0.0 ).rgb, 1.0 ) * w0.x * w12.y + vec4( textureLod( tHist, t12, 0.0 ).rgb, 1.0 ) * w12.x * w12.y + vec4( textureLod( tHist, vec2( t3.x, t12.y ), 0.0 ).rgb, 1.0 ) * w3.x * w12.y + vec4( textureLod( tHist, vec2( t12.x, t3.y ), 0.0 ).rgb, 1.0 ) * w12.x * w3.y; return max( r.rgb / r.a, 0.0 ); }
void main() {
  ivec2 p = ivec2( gl_FragCoord.xy ), M = textureSize( tCur, 0 ) - 1; vec3 m = vec3( 0.0 ), m2 = vec3( 0.0 ), c = vec3( 0.0 ), lo = vec3( 1e9 ), hi = vec3( -1e9 ); float W = 0.0, zm = 2.0; ivec2 q = p;
  for ( int y = -1; y <= 1; y ++ ) for ( int x = -1; x <= 1; x ++ ) { ivec2 e = clamp( p + ivec2( x, y ), ivec2( 0 ), M ); vec3 s = enc( texelFetch( tCur, e, 0 ).rgb ); m += s; m2 += s * s; lo = min( lo, s ); hi = max( hi, s ); vec2 dd = vec2( x, y ) - jit; float w = exp( -2.29 * dot( dd, dd ) ); c += s * w; W += w; float z = texelFetch( tDepth, e, 0 ).r; if ( z < zm ) { zm = z; q = e; } }
  c /= W; m /= 9.0; vec3 sd = sqrt( max( m2 / 9.0 - m * m, 0.0 ) );
  vec4 v = hasVel > 0.5 ? texelFetch( tVel, q, 0 ) : vec4( 0.0 ); vec2 uv; float dyn = v.z, z = nf.x * nf.y / ( nf.y - zm * ( nf.y - nf.x ) ), ze = z;
  if ( dyn > 0.5 ) uv = vUv - v.xy; else { vec4 h = reproj * vec4( vUv * 2.0 - 1.0, zm * 2.0 - 1.0, 1.0 ); uv = h.xy / h.w * 0.5 + 0.5; ze = h.w; }
  if ( reset > 0.5 || any( lessThan( uv, vec2( 0.0 ) ) ) || any( greaterThan( uv, vec2( 1.0 ) ) ) ) { o = vec4( dec( c ), z ); return; }
  vec3 h = enc( hist( uv ) ); float g = dyn > 0.5 ? 1.0 : 1.35; vec3 a = max( lo, m - g * sd ), b = min( hi, m + g * sd ); vec3 ce = ( a + b ) * 0.5, ex = ( b - a ) * 0.5 + 1e-4, dl = h - ce; vec3 k = abs( dl / ex ); float mx = max( k.x, max( k.y, k.z ) ); if ( mx > 1.0 ) h = ce + dl / mx;
  // what was hidden a moment ago has no history: compare with the depths remembered round that spot
  float dz = 1e9; ivec2 hp = ivec2( uv / px ); for ( int i = 0; i < 5; i ++ ) { ivec2 e = clamp( hp + ( i == 4 ? ivec2( 0 ) : ivec2( ( i & 1 ) * 2 - 1, ( i >> 1 ) * 2 - 1 ) ), ivec2( 0 ), M ); dz = min( dz, abs( texelFetch( tHist, e, 0 ).a - ze ) ); }
  float lost = smoothstep( 0.03, 0.08, dz / ze );
  float mv = length( ( vUv - uv ) / px ); float al = mix( 0.07, 0.16, clamp( mv / 24.0, 0.0, 1.0 ) ); if ( dyn > 0.5 ) al = max( al, 0.12 ); al = mix( al, 1.0, lost );
  vec3 r = dec( mix( h, c, al ) ); o = vec4( any( isnan( r ) ) ? dec( c ) : r, z );
}`;
const DOWN = /* glsl */`
uniform sampler2D t; uniform vec2 px; uniform vec4 th; // knee start, knee width, on, clamp
vec3 f( vec2 q ) { vec3 c = textureLod( t, vUv + q * px, 0.0 ).rgb; return any( isnan( c ) ) ? vec3( 0.0 ) : min( c, vec3( th.w ) ); }
vec3 k( vec3 c ) { float l = max( c.r, max( c.g, c.b ) ); return c * mix( 1.0, smoothstep( th.x, th.x + th.y, l ) * max( l - th.x, 0.0 ) / max( l, 1e-3 ), th.z ) ; }
void main() { vec3 a = f( vec2( -1, -1 ) ), b = f( vec2( 1, -1 ) ), c = f( vec2( -1, 1 ) ), d = f( vec2( 1, 1 ) ), e = f( vec2( 0 ) );
  vec3 s = ( a + b + c + d ) * 0.125; s += ( f( vec2( -2, -2 ) ) + f( vec2( 2, -2 ) ) + f( vec2( -2, 2 ) ) + f( vec2( 2, 2 ) ) ) * 0.03125 + ( f( vec2( 0, -2 ) ) + f( vec2( -2, 0 ) ) + f( vec2( 2, 0 ) ) + f( vec2( 0, 2 ) ) ) * 0.0625 + e * 0.125; o = vec4( k( s ), 1.0 ); }`;
const UP = /* glsl */`
uniform sampler2D t, lo; uniform vec2 px; uniform float mixk;
void main() { vec3 s = vec3( 0.0 ); for ( int y = -1; y <= 1; y ++ ) for ( int x = -1; x <= 1; x ++ ) s += textureLod( lo, vUv + vec2( x, y ) * px, 0.0 ).rgb * float( ( 2 - abs( x ) ) * ( 2 - abs( y ) ) ); o = vec4( mix( textureLod( t, vUv, 0.0 ).rgb, s / 16.0, mixk ), 1.0 ); }`;
const FINAL = /* glsl */`
uniform sampler2D t, tB; uniform vec2 px; uniform vec4 a, b, c, d; // exposure bloom blur sharpen | contrast saturation vignette grain | fade desat hurt letterbox | time aspect encodeLuma toe
uniform vec3 fadeCol, lift, gain, gamma, shTint, hiTint;
const mat3 IN = mat3( 0.842479062253094, 0.0423282422610123, 0.0423756549057051, 0.0784335999999992, 0.878468636469772, 0.0784336, 0.0792237451477643, 0.0791661274605434, 0.879142973793104 );
const mat3 OUT = mat3( 1.19687900512017, -0.0528968517574562, -0.0529716355144438, -0.0980208811401368, 1.15190312990417, -0.0980434501171241, -0.0990297440797205, -0.0989611768448433, 1.15107367264116 );
float h1( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
/** AgX curve: long, soft shoulder, so the haze round the sun stays pale instead of clipping */
vec3 agx( vec3 v ) { v = IN * v; v = clamp( ( log2( max( v, 1e-10 ) ) + 12.47393 ) / 16.5, 0.0, 1.0 ); vec3 x2 = v * v, x4 = x2 * x2; return 15.5 * x4 * x2 - 40.14 * x4 * v + 31.96 * x4 - 6.868 * x2 * v + 0.4298 * x2 + 0.1191 * v - 0.00232; }
void main() {
  vec2 uv = vUv; vec3 h = textureLod( t, uv, 0.0 ).rgb;
  if ( a.w > 0.0 ) { vec3 n = textureLod( t, uv + vec2( px.x, 0.0 ), 0.0 ).rgb, s = textureLod( t, uv - vec2( px.x, 0.0 ), 0.0 ).rgb, e = textureLod( t, uv + vec2( 0.0, px.y ), 0.0 ).rgb, w = textureLod( t, uv - vec2( 0.0, px.y ), 0.0 ).rgb; vec3 mn = min( h, min( min( n, s ), min( e, w ) ) ), mx = max( h, max( max( n, s ), max( e, w ) ) ); h = clamp( h + ( h - 0.25 * ( n + s + e + w ) ) * a.w, mn, mx ); }
  vec3 bl = textureLod( tB, uv, 0.0 ).rgb; h = a.z > 0.0 ? mix( h, bl, a.z ) : h + bl * a.y;
  vec2 q = ( uv - 0.5 ) * vec2( mix( 1.0, d.y / 1.777, 0.5 ), 1.0 ); float r = dot( q, q ) * 2.0; float vig = 1.0 - b.z * smoothstep( 0.12, 1.05, r ); h *= a.x * vig;
  vec3 v = agx( h ); float l = dot( v, vec3( 0.2126, 0.7152, 0.0722 ) );
  v = pow( max( v * gain + lift * ( 1.0 - v ), 0.0 ), gamma ); v = mix( v, v * v * ( 3.0 - 2.0 * v ), b.x ); v = max( v, 0.0 );
  v *= mix( shTint, hiTint, smoothstep( 0.12, 0.78, l ) ); v = OUT * v; l = dot( v, vec3( 0.2126, 0.7152, 0.0722 ) ); v = mix( vec3( l ), v, b.y * ( 1.0 - c.y ) );
  if ( c.z > 0.0 ) { float e = smoothstep( 0.34, 1.05, r + 0.10 * sin( uv.x * 9.0 + d.x * 2.0 ) * sin( uv.y * 7.0 - d.x * 1.4 ) ); v = mix( v, v * vec3( 0.55, 0.12, 0.09 ) + vec3( 0.05, 0.004, 0.0 ), e * c.z * 0.8 ); }
  v += ( h1( gl_FragCoord.xy + fract( d.x * 7.31 ) * 311.0 ) + h1( gl_FragCoord.yx + fract( d.x * 3.17 ) * 173.0 ) - 1.0 ) * b.w * ( 1.0 - 0.55 * l );
  v = mix( v, fadeCol, c.x ); if ( c.w > 0.0 ) v *= step( c.w * 0.115, min( uv.y, 1.0 - uv.y ) );
  v = clamp( v, 0.0, 1.0 ); o = vec4( v, d.z > 0.5 ? dot( v, vec3( 0.299, 0.587, 0.114 ) ) : 1.0 );
}`;
/** edge-directed blend after Lottes' FXAA; the luma sits in alpha */
const FXAA = /* glsl */`
uniform sampler2D t; uniform vec2 px;
float L( vec2 p ) { return textureLod( t, p, 0.0 ).a; }
void main() {
  vec2 p = vUv; vec4 c = textureLod( t, p, 0.0 ); float m = c.a, n = L( p + vec2( 0, px.y ) ), s = L( p - vec2( 0, px.y ) ), e = L( p + vec2( px.x, 0 ) ), w = L( p - vec2( px.x, 0 ) ); float mx = max( m, max( max( n, s ), max( e, w ) ) ), mn = min( m, min( min( n, s ), min( e, w ) ) ), rg = mx - mn;
  if ( rg < max( 0.0312, mx * 0.1 ) ) { o = vec4( c.rgb, 1.0 ); return; }
  float ne = L( p + px ), sw = L( p - px ), nw = L( p + vec2( - px.x, px.y ) ), se = L( p + vec2( px.x, - px.y ) ); float ns = n + s, ew = e + w; float eh = abs( nw + sw - 2.0 * w ) + 2.0 * abs( ns - 2.0 * m ) + abs( ne + se - 2.0 * e ), ev = abs( nw + ne - 2.0 * n ) + 2.0 * abs( ew - 2.0 * m ) + abs( sw + se - 2.0 * s ); bool H = eh >= ev;
  float sb = clamp( abs( ( 2.0 * ( ns + ew ) + ne + nw + se + sw ) / 12.0 - m ) / rg, 0.0, 1.0 ); sb = smoothstep( 0.0, 1.0, sb ); sb = sb * sb * 0.7;
  float a = H ? n : e, b = H ? s : w, ga = abs( a - m ), gb = abs( b - m ); float st = H ? px.y : px.x; float la; if ( ga >= gb ) la = 0.5 * ( a + m ); else { la = 0.5 * ( b + m ); st = - st; } float g = max( ga, gb ) * 0.25;
  vec2 q = p, off = H ? vec2( px.x, 0.0 ) : vec2( 0.0, px.y ); if ( H ) q.y += st * 0.5; else q.x += st * 0.5; vec2 A = q - off, B = q + off; float da = L( A ) - la, db = L( B ) - la; bool fa = abs( da ) >= g, fb = abs( db ) >= g; float step1 = 1.0;
  for ( int i = 0; i < 9; i ++ ) { if ( fa && fb ) break; step1 = i < 3 ? 1.5 : i < 6 ? 2.0 : 4.0; if ( ! fa ) { A -= off * step1; da = L( A ) - la; fa = abs( da ) >= g; } if ( ! fb ) { B += off * step1; db = L( B ) - la; fb = abs( db ) >= g; } }
  float d1 = H ? p.x - A.x : p.y - A.y, d2 = H ? B.x - p.x : B.y - p.y; float k = min( d1, d2 ) / ( d1 + d2 ); bool ok = ( m - la < 0.0 ) != ( ( d1 < d2 ? da : db ) < 0.0 ); float f = max( ok ? 0.5 - k : 0.0, sb ); if ( H ) p.y += f * st; else p.x += f * st; o = vec4( textureLod( t, p, 0.0 ).rgb, 1.0 );
}`;
const U = (o: Record<string, unknown>): Uniforms => Object.fromEntries(Object.entries(o).map(([k, value]) => [k, { value }]));

/** Render targets of one output size. Contact sheets get a second set, so switching back and forth allocates nothing. */
export class Buffers {
  w = 0; h = 0; hw = 0; hh = 0; scene: WebGLRenderTarget; ao: WebGLRenderTarget; aoB: WebGLRenderTarget; hdr: WebGLRenderTarget; ldr: WebGLRenderTarget; mips: WebGLRenderTarget[] = []; hist: WebGLRenderTarget[] = []; vel: WebGLRenderTarget | null = null; fx: WebGLRenderTarget | null = null;
  constructor() {
    this.scene = target(1, 1, { name: 'scene', depth: true, linear: false }); this.ao = target(1, 1, { format: RGFormat, name: 'ao', linear: false }); this.aoB = target(1, 1, { format: RGFormat, name: 'aoB', linear: false }); this.hdr = target(1, 1, { name: 'hdr' }); this.ldr = target(1, 1, { type: UnsignedByteType, name: 'ldr' }); for (let i = 0; i < 6; i++) this.mips.push(target(1, 1, { name: 'bloom' + i })); for (let i = 0; i < 5; i++) this.mips.push(target(1, 1, { name: 'bloomUp' + i }));
  }
  size(w: number, h: number) {
    if (w === this.w && h === this.h) return false; this.w = w; this.h = h; this.hw = Math.max(1, w >> 1); this.hh = Math.max(1, h >> 1); this.scene.setSize(w, h); this.hdr.setSize(w, h); this.ldr.setSize(w, h); this.ao.setSize(this.hw, this.hh); this.aoB.setSize(this.hw, this.hh); for (let i = 0; i < 6; i++) { const a = Math.max(1, w >> (i + 1)), b = Math.max(1, h >> (i + 1)); this.mips[i].setSize(a, b); if (i < 5) this.mips[6 + i].setSize(a, b); } for (const r of this.hist) r.setSize(w, h); this.vel?.setSize(w, h); this.fx?.setSize(w, h); return true;
  }
  dispose() { for (const r of [this.scene, this.ao, this.aoB, this.hdr, this.ldr, ...this.mips, ...this.hist, this.vel, this.fx]) { r?.depthTexture?.dispose(); r?.dispose(); } }
}
export class Post {
  ao = pass('ao', AO, { kG: shared.kG, ...U({ tDepth: null, tanh: [1, 1], px: [1, 1], cfg: [0.9, 1.35, 0, 0] }) }, { SLICES: 2, STEPS: 4 }); aoB = pass('aoBlur', AOB, U({ t: null, px: [1, 1] }));
  comp = pass('haze', COMP, { kG: shared.kG, kFrox: shared.kFrox, ...U({ tScene: null, tDepth: null, tAO: null, tSky: null, cam: null, tanh: [1, 1], aoPx: [1, 1], disc: [0.02, 10, 1, 0], discDir: null, aoOn: 1, drift: 0 }) });
  taa = pass('taa', TAA, U({ tCur: null, tHist: null, tDepth: null, tVel: null, reproj: null, px: [1, 1], jit: [0, 0], nf: [0.1, 100], reset: 1, hasVel: 0 })); down = pass('bloomDown', DOWN, U({ t: null, px: [1, 1], th: [1, 1, 1, 60] })); up = pass('bloomUp', UP, U({ t: null, lo: null, px: [1, 1], mixk: 0.5 }));
  final = pass('final', FINAL, U({ t: null, tB: null, px: [1, 1], a: [1, 0.05, 0, 0], b: [0, 1, 0, 0], c: [0, 0, 0, 0], d: [0, 1, 0, 0], fadeCol: [0, 0, 0], lift: [0, 0, 0], gain: [1, 1, 1], gamma: [1, 1, 1], shTint: [1, 1, 1], hiTint: [1, 1, 1] })); fxaa = pass('fxaa', FXAA, U({ t: null, px: [1, 1] }));
  constructor(private s: Screen) {}
  occlusion(b: Buffers, tanh: number[], frame: number) { const u = this.ao.uniforms; u.tDepth.value = b.scene.depthTexture; u.tanh.value = tanh; u.px.value = [1 / b.hw, 1 / b.hh]; u.cfg.value[2] = frame; this.s.draw(this.ao, b.ao); this.aoB.uniforms.t.value = b.ao.texture; this.aoB.uniforms.px.value = [1 / b.hw, 1 / b.hh]; this.s.draw(this.aoB, b.aoB); }
  /** thresholded glow, or with blur > 0 a plain soft copy of the picture. levels: how wide */
  bloom(b: Buffers, src: WebGLRenderTarget, from: number, knee: number, blur: number, levels = 5) {
    const u = this.down.uniforms; let s = src; for (let i = 0; i <= levels; i++) { u.t.value = s.texture; u.px.value = [1 / s.width, 1 / s.height]; u.th.value = [from, knee, i === 0 ? 1 - blur : 0, i === 0 ? 40 : 1e4]; this.s.draw(this.down, b.mips[i]); s = b.mips[i]; }
    const v = this.up.uniforms; for (let i = levels - 1; i >= 0; i--) { v.t.value = b.mips[i].texture; v.lo.value = s.texture; v.px.value = [1 / s.width, 1 / s.height]; v.mixk.value = blur > 0 ? 0.35 + 0.6 * blur * (i < 3 ? 1 : 0.6) : 0.62; this.s.draw(this.up, b.mips[6 + i]); s = b.mips[6 + i]; } return s;
  }
  passes() { return [this.ao, this.aoB, this.comp, this.taa, this.down, this.up, this.final, this.fxaa]; }
}
void FloatType; void HalfFloatType; void Vector2;
