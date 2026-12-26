// GLSL shared by every shader of the game, and the patches that put the sun, its shadows, sky occlusion and the character fill into three's own
// lighting chunks. Any material built from the standard chunks (Standard, Physical, Lambert, Phong, or those edited through onBeforeCompile) gets all of it.
import { DataTexture, FloatType, NearestFilter, RedFormat, ShaderChunk, ShaderLib, type Texture } from 'three';

/** One block of numbers shared by reference between all programs; see the K_ names below for the layout. */
export const G = new Float32Array(27 * 4);
export const setG = (i: number, x: number, y: number, z: number, w = 0) => { G[i * 4] = x; G[i * 4 + 1] = y; G[i * 4 + 2] = z; G[i * 4 + 3] = w; };
/** three clones the uniforms of ShaderLib for each material; a texture that clones to itself stays shared */
export function share<T extends Texture>(t: T): T { (t as any).clone = () => t; (t as any).isRenderTargetTexture = false; return t; }
const one = share(new DataTexture(new Float32Array([1]), 1, 1, RedFormat, FloatType)); one.minFilter = one.magFilter = NearestFilter; one.needsUpdate = true;
/** Uniforms to hand to a custom ShaderMaterial: `uniforms: { ...pipe.uniforms, mine }`, then `#include <knell_pars>` in its fragment shader. */
export const shared = { kG: { value: G }, kBlock: { value: one as Texture }, kVis: { value: null as Texture | null }, kFrox: { value: null as Texture | null }, kDepth: { value: null as Texture | null } };

export const COMMON = /* glsl */`
#ifndef KNELL_COMMON
#define KNELL_COMMON
uniform vec4 kG[27];
#define K_SUN kG[0].xyz
#define K_TIME kG[0].w
#define K_SUNCOL kG[1].rgb
#define K_SUNTAN kG[1].w
#define K_NEAR kG[2]
#define K_FAR kG[3]
#define K_SX kG[4].xyz
#define K_SY kG[5].xyz
#define K_FILL kG[6]
#define K_RIM kG[7].x
#define K_VISMIN kG[7].y
#define K_FRAME kG[7].z
#define K_ACTAMB kG[7].w
#define K_VIS0 kG[8]
#define K_VISD kG[9]
#define K_AMB kG[10]
#define K_LOC kG[11]
#define K_PH kG[12]
#define K_FROX kG[13]
#define K_FROXD kG[14]
#define K_VIEW kG[15]
#define K_CAM kG[16]
#define K_AMB2 kG[17]
#define K_WIND kG[18]
#define K_BLK kG[19]
#define K_DENS kG[21]
#define K_EMB kG[22]
#define K_FAR2 kG[23]
#define K_FOC kG[24]
#define K_MISC kG[25]
#define K_CUT kG[26]
float kIGN( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( 0.06711056, 0.00583715 ) ) ) ); }
float kHG( float c, float g ) { float d = 1.0 + g * g - 2.0 * g * c; return ( 1.0 - g * g ) * 0.0795775 / ( d * sqrt( d ) ); }
/** how strongly haze throws sunlight along the view direction, c = cos(view, sun) */
float kPhase( float c ) { return min( mix( kHG( c, K_PH.y ), kHG( c, K_PH.x ), K_PH.z ), K_PH.w ); }
/** colour of haze lit by the sky alone: paler toward the sun, darker behind you */
vec3 kAmb( vec3 d ) { float c = 0.5 + 0.5 * dot( normalize( vec3( d.x, 0.0, d.z ) + 1e-5 ), normalize( vec3( K_SUN.x, 0.0, K_SUN.z ) ) ); return mix( K_AMB2.rgb, K_AMB.rgb, c * c ); }
/** haze seen in direction d: s.x sunlit part, s.y skylit part, s.z part lit by local lights and embers */
vec3 kInscatter( vec3 d, vec3 s ) { return K_SUNCOL * K_AMB.w * kPhase( dot( d, K_SUN ) ) * s.x + kAmb( d ) * s.y + K_LOC.rgb * s.z; }
/** what infinitely thick fog looks like; the sky ends in the same colour, so the horizon has no seam */
vec3 kHaze( vec3 d ) { return kInscatter( d, vec3( K_FAR2.y, 1.0, 0.0 ) ); }
#endif
`;
/** fog lookup from the view volume; usable by anything that knows its screen position and view depth */
export const FOG = /* glsl */`
#ifndef KNELL_FOG
#define KNELL_FOG
uniform sampler2D kFrox;
vec4 kFroxAt( vec2 uv, float layer ) { vec2 t = vec2( mod( layer, K_FROX.w ), floor( layer / K_FROX.w ) ); vec2 p = clamp( uv * K_FROX.xy, vec2( 0.5 ), K_FROX.xy - 0.5 ); return textureLod( kFrox, ( t * K_FROX.xy + p ) / vec2( K_FROX.x * K_FROX.w, K_FROX.y * K_FROXD.z ), 0.0 ); }
/** xyz: sunlit, skylit, locally lit haze in front of the point; w: how much of the point still gets through. z = view depth in metres */
vec4 kFogRaw( vec2 uv, float z ) { float s = log( z / K_FROXD.x + 1.0 ) / K_FROXD.y * K_FROX.z - 1.0; float a = clamp( floor( s ), -1.0, K_FROX.z - 1.0 ), b = min( a + 1.0, K_FROX.z - 1.0 ); vec4 A = a < 0.0 ? vec4( 0.0, 0.0, 0.0, 1.0 ) : kFroxAt( uv, a ); return mix( A, kFroxAt( uv, b ), clamp( s - a, 0.0, 1.0 ) ); }
/** rgb: light added by the haze in front of the point, a: transmittance. Use: col = col * f.a + f.rgb (premultiplied: rgb * f.a + f.rgb * alpha) */
vec4 kFog( vec3 dir, vec2 uv, float z ) { vec4 f = kFogRaw( uv, z ); return vec4( kInscatter( dir, f.xyz ), f.w ); }
#endif
`;
const PARS = COMMON + FOG + /* glsl */`
uniform sampler2D kDepth;
vec2 kScreen() { return gl_FragCoord.xy / K_VIEW.xy; }
float kLinear( float d ) { return K_VIEW.z * K_VIEW.w / ( K_VIEW.w - d * ( K_VIEW.w - K_VIEW.z ) ); }
/** metres between this fragment and the solid surface behind it */
float kBehind( float viewZ ) { return kLinear( textureLod( kDepth, kScreen(), 0.0 ).r ) - viewZ; }
float kSoft( float viewZ, float range ) { return clamp( kBehind( viewZ ) / range, 0.0, 1.0 ); }
`;

export const VIS = /* glsl */`
uniform highp sampler3D kVis;
/** baked sky visibility: a = share of the sky seen, xyz = mean direction it is seen in */
vec4 kVisAt( vec3 wp, vec3 n ) { if ( K_VIS0.w < 0.5 ) return vec4( 0.0, 0.5, 0.0, 1.0 ); vec3 u = ( wp + n * K_VISD.w - K_VIS0.xyz ) * K_VISD.xyz; vec3 e = abs( u - 0.5 ) * 2.0; float o = smoothstep( 0.94, 1.0, max( e.x, max( e.y, e.z ) ) ); vec4 v = mix( textureLod( kVis, u.xzy, 0.0 ), vec4( 0.0, 0.5, 0.0, 1.0 ), o ); return v * ( 1.0 / ( 1.0 - 0.52 * ( 1.0 - clamp( v.a, 0.0, 1.0 ) ) ) ); /* the bake sees only bare sky; stone that sees stone gets light that has bounced: nearly twice as much in deep shade, nothing extra in the open */ }
float kVisDir( vec4 v, vec3 n ) { return clamp( ( v.a + 1.6 * dot( v.xyz, n ) ) / max( 1.0 + 0.8 * n.y, 0.45 ), 0.0, 1.0 ); }
`;

// Percentage-closer soft shadows. The near map holds everything within ~45 m up-sun of the camera's surroundings; the far map holds the static level and
// answers for the rest. Offsets follow the receiver's own plane, which is what keeps a floor lit at 9 degrees free of acne without a visible bias.
const SHADOW = /* glsl */`
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS == 2
uniform mat4 directionalShadowMatrix[ 2 ];
uniform sampler2D kBlock;
const vec2 kPoi[16] = vec2[16]( vec2( 0.1768, 0.0 ), vec2( -0.2258, 0.2069 ), vec2( 0.0345, -0.3938 ), vec2( 0.2846, 0.3711 ), vec2( -0.5224, -0.0922 ), vec2( 0.4945, -0.3150 ), vec2( -0.1658, 0.6157 ), vec2( -0.3154, -0.6077 ), vec2( 0.6846, 0.2503 ), vec2( -0.7118, 0.2945 ), vec2( 0.3436, -0.7337 ), vec2( 0.2534, 0.8089 ), vec2( -0.7646, -0.4436 ), vec2( 0.8975, -0.1968 ), vec2( -0.5475, 0.7787 ), vec2( -0.1257, -0.9762 ) );
float kPCF( sampler2DShadow m, vec3 p, vec2 inv, vec2 grad, float rad, mat2 R, int n, float bias ) {
  float s = 0.0; float k = min( 4.0 / sqrt( float( n ) ), 1.35 ) * rad;
  for ( int i = 0; i < n; i ++ ) { vec2 o = R * kPoi[ i ] * k; s += textureLod( m, vec3( p.xy + o * inv, p.z + dot( grad, o ) - bias ), 0.0 ); }
  return s / float( n );
}
/** mean distance (m) to what stands in the way, 0 = nothing. Each texel of kBlock keeps the depth nearest to the sun of a block of the full map */
float kBlockers( vec3 p, vec4 map, vec2 off, vec2 size, vec2 grad, float rad, mat2 R, int n, float bias ) {
  float s = 0.0, c = 0.0; vec2 inv = 1.0 / map.xy; bias += dot( abs( grad ), map.xy / size );
  for ( int i = 0; i < n; i ++ ) { vec2 o = R * kPoi[ i * 2 ] * rad; vec2 q = clamp( ( p.xy + o * inv ) * size, vec2( 0.5 ), size - 0.5 ); float d = texelFetch( kBlock, ivec2( off + q ), 0 ).r; float ref = p.z + dot( grad, o ) - bias; if ( d < ref ) { s += ref - d; c += 1.0; } }
  return c > 0.0 ? s / c * map.z : 0.0;
}
float kSunShadow( vec3 wp, vec3 gn ) {
  float phi = kIGN( gl_FragCoord.xy + 5.588238 * K_FRAME ) * 6.2831853; mat2 R = mat2( cos( phi ), sin( phi ), - sin( phi ), cos( phi ) );
  vec3 nl = vec3( dot( gn, K_SX ), dot( gn, K_SY ), max( dot( gn, K_SUN ), 0.075 ) ); vec2 g = clamp( nl.xy / nl.z, -9.0, 9.0 );
  vec3 pn = ( directionalShadowMatrix[ 0 ] * vec4( wp + gn * kG[4].w, 1.0 ) ).xyz; vec2 e = abs( pn.xy * 2.0 - 1.0 ); float wn = 1.0 - smoothstep( 0.88, 0.98, max( e.x, e.y ) ); if ( pn.z >= 1.0 || pn.z <= 0.0 ) wn = 0.0;
  float sN = 1.0, sF = 1.0;
  if ( wn > 0.0 ) {
    vec2 gz = g / K_NEAR.z; float b = kG[4].w * 1.5 / K_NEAR.z; float d = kBlockers( pn, K_NEAR, vec2( 0.0 ), K_BLK.xy, gz, 0.34, R, int( K_NEAR.w ), b );
    if ( d > 0.0 ) sN = kPCF( directionalShadowMap[ 0 ], pn, 1.0 / K_NEAR.xy, gz, clamp( d * K_SUNTAN, kG[4].w * 1.6, 0.42 ), R, int( K_FAR2.z ), b );
  }
  vec3 pf = ( directionalShadowMatrix[ 1 ] * vec4( wp + gn * kG[5].w, 1.0 ) ).xyz; if ( all( lessThan( abs( pf - 0.5 ), vec3( 0.5 ) ) ) && sN > 0.0 ) {
    // well inside the near map only what lies beyond its reach is asked of the far one
    bool in1 = wn >= 1.0; vec2 gz = g / K_FAR.z; float b = kG[5].w * 1.5 / K_FAR.z; vec3 q = pf - vec3( 0.0, 0.0, in1 ? K_FAR.w / K_FAR.z : 0.0 );
    float d = kBlockers( q, K_FAR, vec2( K_BLK.x, 0.0 ), K_BLK.zw, gz, 0.7, R, int( K_FAR2.w ), b );
    if ( d > 0.0 ) sF = kPCF( directionalShadowMap[ 1 ], q, 1.0 / K_FAR.xy, gz, clamp( ( d + ( in1 ? K_FAR.w : 0.0 ) ) * K_SUNTAN, kG[5].w * 1.6, 0.75 ), R, int( K_FAR2.z ), b );
  }
  return wn >= 1.0 ? sN * sF : mix( sF, min( sN, sF ), wn );
}
#endif
`;

const LIGHT_BEGIN = /* glsl */`
vec3 kWorld = ( ( vec4( - vViewPosition, 1.0 ) - viewMatrix[ 3 ] ) * viewMatrix ).xyz;
vec3 kGeo = normalize( cross( dFdx( vViewPosition ), dFdy( vViewPosition ) ) ); kGeo = ( vec4( dot( kGeo, vViewPosition ) < 0.0 ? - kGeo : kGeo, 0.0 ) * viewMatrix ).xyz;
float kShade = 1.0;
#ifndef KNELL_ACTOR
	// masonry between the lens and the player melts away in a soft circle round their chest; floors stay, and so do shadows, which are drawn elsewhere
	if ( K_CUT.w > 0.0 && vViewPosition.z < K_CUT.w && kGeo.y < 0.7 ) {
		vec2 kc = ( gl_FragCoord.xy / K_VIEW.xy - K_CUT.xy ) * vec2( K_VIEW.x / K_VIEW.y, 1.0 ); float kk = mix( 1.0, smoothstep( 0.6, 1.0, length( kc * vec2( 1.0, 0.62 ) ) / K_CUT.z ), smoothstep( 0.0, 0.7, K_CUT.w - vViewPosition.z ) );
		if ( fract( kIGN( gl_FragCoord.xy ) + K_FRAME * 0.618034 ) >= kk * 0.96 + 0.04 ) discard;
	}
#endif
`;
const DIR = /* glsl */`
#if ( NUM_DIR_LIGHTS == 2 ) && defined( RE_Direct ) && defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS == 2
	directLight.color = directionalLights[ 0 ].color; directLight.direction = directionalLights[ 0 ].direction; directLight.visible = true;
	if ( receiveShadow ) kShade = kSunShadow( kWorld, kGeo );
	directLight.color *= kShade;
	RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
#elif ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
`;
const LIGHT_END = /* glsl */`
{
	vec3 kN = ( vec4( geometryNormal, 0.0 ) * viewMatrix ).xyz; vec4 kV = kVisAt( kWorld, kGeo );
	#ifdef KNELL_ACTOR
		float kFace = saturate( dot( geometryNormal, geometryViewDir ) ), kFade = 1.0 - smoothstep( K_FILL.w * 0.4, K_FILL.w, length( vViewPosition ) );
		kV.a = max( kV.a, K_ACTAMB );
	#endif
	#if defined( RE_IndirectDiffuse )
		irradiance *= max( kVisDir( kV, kN ), K_VISMIN );
		irradiance += K_EMB.rgb * ( 0.5 - 0.5 * kN.y ) * saturate( 1.0 - length( kWorld.xz - K_WIND.zw ) / 26.0 );
		#ifdef KNELL_ACTOR
			irradiance += K_FILL.rgb * PI * ( 0.25 + 0.75 * kFace * kFace ) * mix( 0.35, 1.0, kFade ) * ( 0.75 + 0.25 * kN.y );
		#endif
	#endif
	#if defined( RE_IndirectSpecular )
		vec3 kR = ( vec4( reflect( - geometryViewDir, geometryNormal ), 0.0 ) * viewMatrix ).xyz; float kSV = max( kVisDir( kV, kR ), K_VISMIN );
		radiance *= kSV;
		#ifdef USE_CLEARCOAT
			clearcoatRadiance *= kSV;
		#endif
		#ifdef KNELL_ACTOR
			radiance += K_FILL.rgb * ( 0.3 + 0.7 * kFace ) * 0.6 * kFade;
		#endif
	#endif
	#if defined( KNELL_ACTOR ) && NUM_DIR_LIGHTS > 0
		// light creeping round the edge of a backlit figure: cloth fuzz, wet skin, mist on metal
		float kEdge = pow( 1.0 - kFace, 3.5 ) * saturate( dot( - geometryViewDir, directionalLights[ 0 ].direction ) * 0.75 + 0.35 ) * saturate( dot( geometryNormal, directionalLights[ 0 ].direction ) * 0.6 + 0.62 );
		reflectedLight.directSpecular += directionalLights[ 0 ].color * K_RIM * kEdge * mix( 0.22 * kV.a, 1.0, kShade );
		float kMe = K_FOC.w * ( 1.0 - smoothstep( 0.55, 0.95, length( kWorld.xz - K_FOC.xz ) ) ); // the player keeps the clearest outline of all
		reflectedLight.directSpecular += K_MISC.yzw * pow( 1.0 - kFace, 2.1 ) * saturate( kN.y * 0.55 + 0.6 ) * ( 0.7 + 1.0 * kMe ) * mix( 0.45, 1.0, kFade );
	#endif
}
`;
const C = ShaderChunk as unknown as Record<string, string>; let done = false;
/** Called once by the pipeline before anything compiles. */
export function patchChunks() {
  if (done) return; done = true;
  const cut = (s: string, a: string, b: string) => { if (!s.includes(a)) throw new Error('render: three chunk changed: ' + a.slice(0, 40)); return s.replace(a, () => b); };
  C.knell_pars = PARS; C.knell_common = COMMON;
  C.lights_pars_begin = COMMON + VIS + C.lights_pars_begin;
  C.shadowmap_pars_fragment += SHADOW;
  let b = C.lights_fragment_begin; b = cut(b, 'IncidentLight directLight;', LIGHT_BEGIN + 'IncidentLight directLight;'); b = cut(b, '#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )', DIR);
  // point lights out of reach cost only a distance test
  const pt = b.indexOf('getPointLightInfo( pointLight'), re = b.indexOf('RE_Direct( directLight', pt); if (pt < 0 || re < 0) throw new Error('render: three chunk changed: point lights'); b = b.slice(0, re) + 'if ( directLight.visible ) ' + b.slice(re); C.lights_fragment_begin = b;
  C.lights_fragment_end = LIGHT_END + C.lights_fragment_end;
  for (const k of ['standard', 'physical', 'lambert', 'phong', 'toon'] as const) Object.assign((ShaderLib as any)[k].uniforms, { kG: shared.kG, kBlock: shared.kBlock, kVis: shared.kVis });
}
