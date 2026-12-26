// The fog that stands in the belfry arch. The level owns the sheet and its states (opacity, glow, the ripple when someone enters); this gives it a body: a few
// steps through a slab of churning vapour, lit by the same sun and haze as the air around it. It is wider than the arch, so it meets the stone without a gap.
import { Mesh, PlaneGeometry, type IUniform, type Object3D, type ShaderMaterial } from 'three';
import { FX, mat } from './pools';
const VS = /* glsl */`varying vec3 vW; varying vec2 vP; void main() { vec4 w = modelMatrix * vec4( position, 1.0 ); vW = w.xyz; vP = position.xy; gl_Position = projectionMatrix * viewMatrix * w; }`;
const FS = /* glsl */`
uniform float uK, uGlow; uniform vec2 uHit; varying vec3 vW; varying vec2 vP;
float body( vec2 q, float i ) { vec2 w = texture( tN, q * 0.055 + vec2( 0.013, 0.021 ) * uT + i * 0.17 ).rg - 0.5; float a = texture( tN, q * vec2( 0.13, 0.075 ) + w * 0.16 + vec2( 0.0, uT * 0.022 ) + i * 0.09 ).r, b = texture( tN, q * vec2( 0.31, 0.17 ) - w * 0.22 + vec2( uT * 0.011, uT * 0.047 ) ).r; return smoothstep( 0.22, 0.82, a * 0.62 + b * 0.42 ); }
void main() {
  vec3 rd = vW - cameraPosition; float z = - ( viewMatrix * vec4( rd, 0.0 ) ).z; rd = normalize( rd ); vec2 sl = rd.xy / max( abs( rd.z ), 0.35 ) * 0.2, uv = scr(); float T = 1.0, L = 0.0, foot = smoothstep( 1.5, 0.0, vP.y );
  float hit = uHit.y * smoothstep( 1.4, 0.0, abs( length( vP - vec2( 0.0, 1.2 ) ) - uHit.x ) ), jit = fract( 52.98 * fract( dot( gl_FragCoord.xy, vec2( 0.0671, 0.00584 ) ) ) );
  for ( int i = 0; i < 4; i ++ ) { float s = float( i ) + jit; vec2 q = vP + sl * s; float d = body( q, float( i ) ), up = body( q + vec2( 0.05, 0.42 ), float( i ) ); float a = 1.0 - exp( - ( 0.28 + 1.25 * d + 0.7 * foot ) * 0.85 ); L += T * a * ( 0.42 + 0.85 * d + 0.8 * clamp( d - up, -0.35, 0.6 ) ); T *= 1.0 - a; }
  vec3 li = lightAt( uv, z ), med = kInscatter( rd, vec3( max( li.x, 0.35 ), li.yz ) ), sky = kAmb( rd ); float al = ( 1.0 - T * 0.75 ) * uK; float er = body( vP * 1.3, 3.0 ); al *= smoothstep( 0.0, 0.35, uK * 1.35 - er * 0.6 ); al *= smoothstep( 0.15, 0.8, z );
  vec3 c = ( med * ( 0.75 + 0.35 * uGlow ) + sky * 0.55 + K_SUNCOL * li.x * 0.012 ) * L * 1.15 * ( 1.0 + hit * 1.4 ); vec4 f = kFog( rd, uv, z ); gl_FragColor = vec4( ( c * f.a + f.rgb ) * al, al );
}`;
/** takes over the level's fog sheets; returns their opacity and height so that wisps can creep out from under them */
export function dressCurtain(root: Object3D) {
  const sheets: Mesh[] = []; root.traverse(o => { if (o.name === 'fogSheet') sheets.push(o as Mesh); }); if (!sheets.length) return null;
  const u = (sheets[0].material as ShaderMaterial).uniforms as Record<string, IUniform>; const g = new PlaneGeometry(4.9, 6.3); g.translate(0, 3.0, 0); const m = new Mesh(g, mat('curtain', VS, FS, { uK: u.uK, uGlow: u.uGlow, uHit: u.uHit })); m.name = 'fogCurtain'; m.layers.set(FX); m.renderOrder = 8; m.userData.dynamic = true;
  const p = sheets[0].parent!; p.add(m); for (const s of sheets) s.visible = false; return { k: u.uK, at: p.position };
}
