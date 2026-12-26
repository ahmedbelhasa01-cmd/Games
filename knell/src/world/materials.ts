// Surfaces of the abbey. A set is three textures, `<name>_c` (albedo), `<name>_n` (normal, +y up) and `<name>_orm` (occlusion, roughness, height or
// metalness), looked up by name in SETS, so a scanned set can replace a synthetic one by overwriting its files or changing one line here.
// Vertex data (attribute aData): x baked occlusion, y height above the local floor / 2.55 m, z random per stone, w 1 on faces and 0 in joints (sway weight on hanging things).
import * as THREE from 'three';

export interface SetDef { /** size of one repeat in metres, needed for surfaces mapped in world space */ tile: number; /** file stem, default the set's name */ file?: string; /** occlusion/roughness/height layout differs: b is metalness */ metal?: boolean; tint?: [number, number, number]; rough?: number; bump?: number }
export const SETS: Record<string, SetDef> = {
  ashlar: { tile: 3, tint: [1.28, 1.27, 1.25] }, flag: { tile: 3, bump: 1.15 }, rock: { tile: 2.5, bump: 1.2 }, cliff: { tile: 14, file: 'rock', bump: 1.6 }, crust: { tile: 1.6 }, silt: { tile: 3 },
  wood: { tile: 1 }, iron: { tile: 1, metal: true }, bronze: { tile: 1, metal: true }, bone: { tile: 0.8 }, bonewall: { tile: 2 }, weed: { tile: 1 },
};
export const EMBER = new THREE.Color(0xff4a1c);
/** one object, shared by every world material */
export const worldU = { uT: { value: 0 }, /** x strength 0..1, y wave radius in m, z flicker, w unused */ uEmber: { value: new THREE.Vector4() }, uArena: { value: new THREE.Vector3() } };

const PARS = /* glsl */`
uniform sampler2D tC, tN, tO, tC2, tN2, tO2; uniform float uT, uTile, uTile2, uBump, uRough; uniform vec3 uTint, uArena, uEmberCol; uniform vec4 uEmber;
varying vec4 vD; varying vec3 vWP, vWN; varying vec2 vUvW;
float wH( vec2 p ) { p = fract( p * vec2( 0.1031, 0.1030 ) ); p += dot( p, p.yx + 33.33 ); return fract( ( p.x + p.y ) * p.x ); }
float wN( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( wH( i ), wH( i + vec2( 1, 0 ) ), f.x ), mix( wH( i + vec2( 0, 1 ) ), wH( i + 1.0 ), f.x ), f.y ); }
float wF( vec2 p ) { return wN( p ) * 0.55 + wN( p * 2.17 + 7.3 ) * 0.29 + wN( p * 4.7 + 3.1 ) * 0.16; }
vec3 wBend( vec3 N, vec2 uv, vec3 t ) { vec3 q0 = dFdx( - vViewPosition ), q1 = dFdy( - vViewPosition ); vec2 s0 = dFdx( uv ), s1 = dFdy( uv ); vec3 a = cross( q1, N ), b = cross( N, q0 ), T = a * s0.x + b * s1.x, B = a * s0.y + b * s1.y; float d = max( dot( T, T ), dot( B, B ) ); float s = d < 1e-20 ? 0.0 : inversesqrt( d ); return normalize( T * ( t.x * s ) + B * ( t.y * s ) + N * max( t.z, 0.05 ) ); }
vec3 wNor; float wRough, wMetal, wAo; vec3 wGlow; vec2 wUv; vec3 wUp;
`;
const BODY = /* glsl */`
{
	vec3 gn = normalize( vWN ); float up = gn.y; vec2 wall = vec2( abs( gn.x ) > abs( gn.z ) ? vWP.z : vWP.x, vWP.y ); vec2 flat_ = vWP.xz; wGlow = vec3( 0.0 ); wMetal = 0.0; wUp = vec3( 0.0 );
	vec2 plan = abs( up ) > 0.6 ? flat_ : wall; float hgt = vD.y * 2.55, face = vD.w, ao = vD.x, rnd = vD.z;
	#if defined( W_PLANAR )
		wUv = ( abs( up ) > 0.55 ? flat_ : wall ) / uTile;
	#else
		wUv = vUvW;
	#endif
	vec3 c = texture2D( tC, wUv ).rgb, n = texture2D( tN, wUv ).xyz * 2.0 - 1.0, o = texture2D( tO, wUv ).rgb; float mac = wF( plan * 0.33 + rnd * 0.0 ), mid = wF( plan * 1.3 + 11.0 );
	#if defined( W_PLANAR )
		// two scales against each other hide the repeat on open ground
		vec2 u2 = mat2( 0.82, 0.57, -0.57, 0.82 ) * wUv * 0.37 + 0.31; float k2 = smoothstep( 0.35, 0.65, wN( plan * 0.21 + 3.0 ) ); c = mix( c, texture2D( tC, u2 ).rgb, k2 * 0.75 ); n = mix( n, texture2D( tN, u2 ).xyz * 2.0 - 1.0, k2 * 0.65 ); o = mix( o, texture2D( tO, u2 ).rgb, k2 * 0.65 );
	#endif
	n.xy *= uBump; c *= uTint; float r = o.g * uRough;
	#if defined( W_STONE )
		c *= mix( 0.74, 1.22, rnd ) * mix( vec3( 0.95, 0.99, 1.05 ), vec3( 1.06, 1.0, 0.92 ), fract( rnd * 7.13 ) ); c *= mix( 0.72, 1.18, mac );
		float wallK = 1.0 - smoothstep( 0.35, 0.75, abs( up ) );
		// the sea stood in here: a dark wet foot, a belt of shells and weed-slime above it, salt dried in runs higher up
		float line = hgt + ( mac - 0.5 ) * 1.5 + ( mid - 0.5 ) * 0.5, wet = 1.0 - smoothstep( 0.05, 0.85, line ), belt = smoothstep( 1.75, 0.65, line ) * smoothstep( 0.42, 0.62, wF( plan * 0.9 + 31.0 ) + 0.12 * wet ) * smoothstep( 0.05, 0.5, face );
		float slime = smoothstep( 2.3, 0.4, line ) * smoothstep( 0.35, 0.7, mid ); c = mix( c, c * vec3( 0.52, 0.60, 0.50 ), slime * 0.75 );
		#if defined( W_CRUST )
			vec2 cu = plan / uTile2; vec3 o2 = texture2D( tO2, cu ).rgb; float kb = smoothstep( 0.35, 0.62, belt * 0.75 + o2.b * 0.45 - 0.08 ) * step( 0.02, belt ); c = mix( c, texture2D( tC2, cu ).rgb * mix( 0.8, 1.1, mid ), kb ); n = mix( n, texture2D( tN2, cu ).xyz * 2.0 - 1.0, kb ); o.r = mix( o.r, o2.r, kb ); r = mix( r, o2.g, kb );
		#endif
		float runs = wN( vec2( wall.x * 5.5, wall.y * 0.35 + mac * 3.0 ) ) * wN( vec2( wall.x * 1.4 + 9.0, wall.y * 0.2 ) ); float salt = wallK * smoothstep( 0.30, 0.62, runs ) * smoothstep( 1.0, 2.6, hgt ) ; c = mix( c, vec3( 0.40, 0.405, 0.395 ) * ( 0.7 + 0.5 * o.b ), salt * 0.42 ); r = mix( r, 0.95, salt );
		float drip = wallK * smoothstep( 0.42, 0.7, wN( vec2( wall.x * 3.1 + 40.0, wall.y * 0.22 ) ) * ( 0.6 + 0.8 * mac ) ); c *= 1.0 - 0.45 * drip; r *= 1.0 - 0.3 * drip;
		c *= mix( 1.0, 0.50, wet ); r *= mix( 1.0, 0.62, wet );
		float top = smoothstep( 0.6, 0.9, up ) * smoothstep( 0.35, 0.6, mid + 0.1 ) * step( 0.3, hgt ); c = mix( c, vec3( 0.105, 0.108, 0.088 ) * ( 0.7 + 0.7 * o.b ), top * 0.7 ); r = mix( r, 0.96, top );
		float jt = smoothstep( 0.0, 0.75, face ); c *= mix( 0.30, 1.0, jt ); r = mix( 0.95, r, jt );
	#elif defined( W_FLAG )
		c *= mix( 0.78, 1.18, rnd ) * mix( vec3( 0.95, 0.99, 1.05 ), vec3( 1.04, 1.0, 0.94 ), fract( rnd * 7.13 ) ) * mix( 0.72, 1.12, mac ); float jt = smoothstep( 0.0, 0.8, face ); c *= mix( 0.34, 1.0, jt );
		// standing water: it fills the low half of the relief first, so stones break through along their crowns
		float lvl = smoothstep( 0.44, 0.70, wF( flat_ * 0.23 + 5.0 ) * 0.8 + mid * 0.25 ), relief = o.b * 0.55 + jt * 0.25 + rnd * 0.12, pud = smoothstep( 0.0, 0.10, lvl * 0.98 - relief ) * smoothstep( 0.92, 0.985, up ), damp = smoothstep( 0.05, 0.6, lvl + 0.25 * ( 1.0 - jt ) );
		c *= mix( 1.0, 0.52, max( damp * 0.85, pud ) ); r *= mix( 0.92, 0.50, damp ); r = mix( r, 0.035, pud ); vec2 rip = vec2( wN( flat_ * 7.0 + uT * 0.35 ) - 0.5, wN( flat_ * 7.0 + 19.0 - uT * 0.3 ) - 0.5 ) * 0.012; n = mix( n, vec3( rip, 1.0 ), pud * 0.97 ); wUp = vec3( pud );
		float mud = smoothstep( 0.55, 0.85, wF( flat_ * 0.7 + 50.0 ) ) * ( 1.0 - pud ) * smoothstep( 0.75, 0.3, o.b ); c = mix( c, vec3( 0.12, 0.115, 0.10 ), mud * 0.5 );
		if ( uEmber.x > 0.0 && up > 0.0 ) { float d = distance( vWP.xz, uArena.xz ), k = uEmber.x * smoothstep( uEmber.y, uEmber.y - 3.0, d ) * smoothstep( 21.5, 18.0, d ) * smoothstep( 0.42, 0.62, wF( flat_ * 0.42 + 70.0 ) ), cr = ( 1.0 - jt ) + 0.5 * smoothstep( 0.30, 0.12, o.b ); wGlow = uEmberCol * k * cr * ( 1.6 + 1.2 * wN( flat_ * 2.5 + uT * 0.8 ) ) * uEmber.z; pud *= 1.0 - k; }
	#elif defined( W_SILT )
		float low = smoothstep( 0.62, 0.40, mac * 0.6 + o.b * 0.5 ) * smoothstep( 0.9, 0.98, up ); c *= mix( 0.78, 1.12, wF( flat_ * 0.09 ) ) * mix( 0.8, 1.1, mid ); c = mix( c, c * vec3( 0.55, 0.62, 0.50 ), smoothstep( 0.55, 0.8, wF( flat_ * 0.5 + 90.0 ) ) * 0.7 ); c *= mix( 1.0, 0.55, low ); r *= mix( 1.0, 0.42, low ); float pool = smoothstep( 0.55, 0.9, low ) * smoothstep( 0.56, 0.68, wF( flat_ * 0.3 + 13.0 ) ); r = mix( r, 0.04, pool ); c *= mix( 1.0, 0.6, pool ); n = mix( n, vec3( 0.0, 0.0, 1.0 ), pool * 0.95 );
	#elif defined( W_CLIFF )
		c *= mix( 0.6, 1.15, mac ) * 0.8;
	#elif defined( W_METAL )
		wMetal = o.b; c *= mix( 0.8, 1.15, rnd ); c = mix( c, c * vec3( 0.7, 0.72, 0.66 ), smoothstep( 1.0, 0.0, hgt ) * mid );
	#elif defined( W_WEED )
		vec4 t = texture2D( tC, wUv ); if ( t.a < 0.42 ) discard; c *= mix( 0.6, 1.25, rnd ); r *= 0.75;
	#else
		c *= mix( 0.74, 1.2, rnd ) * mix( 0.8, 1.12, mid ); float jt = smoothstep( 0.0, 0.7, face ); c *= mix( 0.35, 1.0, jt ); float w2 = smoothstep( 1.2, 0.0, hgt + ( mac - 0.5 ) * 1.2 ); c *= mix( 1.0, 0.62, w2 ); r *= mix( 1.0, 0.75, w2 );
	#endif
	c *= mix( vec3( 0.55, 0.53, 0.50 ), vec3( 1.0 ), smoothstep( 0.05, 0.6, ao ) ); wAo = o.r * mix( 0.22, 1.0, ao ); wRough = clamp( r, 0.03, 1.0 ); wNor = n; diffuseColor.rgb = c;
}
`;
const cache = new Map<string, THREE.Texture>();
/** neutral until the file arrives; the returned promises resolve when everything asked for so far is there */
const pending: Promise<unknown>[] = [];
function tex(file: string, srgb: boolean): THREE.Texture {
  let t = cache.get(file); if (t) return t; const url = import.meta.env.BASE_URL + 'tex/world/' + file + '.webp';
  pending.push(new Promise<void>(res => { t = new THREE.TextureLoader().load(url, () => res(), undefined, () => { console.warn('world texture missing: ' + file); res(); }); }));
  t!.wrapS = t!.wrapT = THREE.RepeatWrapping; t!.anisotropy = 8; if (srgb) t!.colorSpace = THREE.SRGBColorSpace; cache.set(file, t!); return t!;
}
export const texturesReady = () => Promise.all(pending);

const KIND: Record<string, string[]> = { ashlar: ['W_STONE', 'W_CRUST'], rock: ['W_STONE'], flag: ['W_FLAG'], silt: ['W_SILT', 'W_PLANAR'], cliff: ['W_CLIFF', 'W_PLANAR'], iron: ['W_METAL'], bronze: ['W_METAL'], weed: ['W_WEED'], wood: [], bone: [], bonewall: [] };
const mats = new Map<string, THREE.MeshStandardMaterial>();
/** material for an exported mesh. `name` is a set name; a trailing h marks hanging things that sway */
export function worldMaterial(name: string, sway = false): THREE.MeshStandardMaterial {
  const key = name + (sway ? '~' : ''); const had = mats.get(key); if (had) return had; const def = SETS[name] ?? SETS.ashlar, f = def.file ?? name; const k = KIND[name] ?? KIND.ashlar, two = k.includes('W_CRUST');
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 1, side: name === 'weed' ? THREE.DoubleSide : THREE.FrontSide }); m.name = 'world:' + key;
  const u: Record<string, THREE.IUniform> = { ...worldU, tC: { value: tex(f + '_c', true) }, tN: { value: tex(f + '_n', false) }, tO: { value: tex(f + '_orm', false) }, uTile: { value: def.tile }, uTile2: { value: SETS.crust.tile }, uBump: { value: def.bump ?? 1 }, uRough: { value: def.rough ?? 1 }, uTint: { value: new THREE.Vector3(...(def.tint ?? [1, 1, 1])) }, uEmberCol: { value: EMBER } };
  if (two) Object.assign(u, { tC2: { value: tex('crust_c', true) }, tN2: { value: tex('crust_n', false) }, tO2: { value: tex('crust_orm', false) } });
  const defs = k.map(d => '#define ' + d + '\n').join(''); const move = sway || name === 'weed';
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aData; uniform float uT; varying vec4 vD; varying vec3 vWP, vWN; varying vec2 vUvW;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvD = aData; vUvW = uv * 32.0 - 1.0; vWP = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz; vWN = mat3( modelMatrix ) * normal;` + (move ? `
	{ float w = aData.w * ${name === 'weed' ? '0.11' : '0.16'}, ph = vWP.x * 0.35 + vWP.z * 0.27; vec3 sw = vec3( sin( uT * 0.83 + ph ) + 0.5 * sin( uT * 1.9 + ph * 3.0${name === 'weed' ? ' + vWP.y * 1.7' : ''} ), 0.0, 0.8 * sin( uT * 0.71 + ph * 1.7 ) + 0.4 * sin( uT * 1.6 + ph * 2.1 ) ) * w; transformed += sw / length( modelMatrix[ 0 ].xyz ); vWP += sw; }` : ''));
    s.fragmentShader = s.fragmentShader.replace('#include <common>', defs + '#include <common>').replace('void main() {', PARS + 'void main() {')
      .replace('#include <map_fragment>', BODY).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = wRough;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = wMetal;')
      .replace('#include <normal_fragment_maps>', 'normal = wBend( normal, wUv, wNor ); normal = normalize( mix( normal, normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz ), wUp * 0.96 ) );')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += wGlow;').replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= wAo; reflectedLight.indirectSpecular *= mix( wAo, 1.0, 0.25 * wUp.x ); reflectedLight.directDiffuse *= mix( 0.55, 1.0, smoothstep( 0.0, 0.5, wAo ) );');
  };
  m.customProgramCacheKey = () => 'world:' + key; mats.set(key, m); return m;
}
/** still water with a slow shiver */
export function waterMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0x07090a, roughness: 0.045, metalness: 0 }); m.name = 'world:water';
  m.onBeforeCompile = s => { Object.assign(s.uniforms, worldU);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uT; varying vec3 vWP;
float wH( vec2 p ) { p = fract( p * vec2( 0.1031, 0.1030 ) ); p += dot( p, p.yx + 33.33 ); return fract( ( p.x + p.y ) * p.x ); } float wN( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( wH( i ), wH( i + vec2( 1, 0 ) ), f.x ), mix( wH( i + vec2( 0, 1 ) ), wH( i + 1.0 ), f.x ), f.y ); }`)
      .replace('#include <normal_fragment_maps>', 'vec2 q = vWP.xz; vec2 g = vec2( wN( q * 2.1 + uT * 0.22 ) - 0.5 + 0.5 * ( wN( q * 6.3 - uT * 0.4 ) - 0.5 ), wN( q * 2.1 + 40.0 - uT * 0.2 ) - 0.5 + 0.5 * ( wN( q * 6.3 + 17.0 + uT * 0.36 ) - 0.5 ) ) * 0.022; normal = normalize( ( viewMatrix * vec4( g.x, 1.0, g.y, 0.0 ) ).xyz );'); };
  m.customProgramCacheKey = () => 'world:water'; return m;
}
