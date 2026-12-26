// What drifts in the air near the camera: salt and ash that lights up in the shafts, and embers once the arena burns. One draw; the box of motes wraps around the viewer.
import { InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry } from 'three';
import { FX, mat } from './pools';
const VS = /* glsl */`
attribute vec4 s; uniform float uEmber; varying vec2 vQ; varying vec4 vC;
void main() {
  bool em = s.w < uEmber * 0.42; float t = uT; vec3 B = vec3( 15.0, 7.0, 15.0 ), w = em ? vec3( 0.35 * sin( s.x * 50.0 + t * 0.9 ), 0.9 + s.y * 1.1, -0.3 ) : vec3( 0.16, -0.05 - 0.07 * s.y, -0.32 ); vec3 p = s.xyz * B + w * t * ( em ? 1.0 : 0.6 + 0.8 * s.w ) + vec3( sin( t * 0.7 + s.x * 40.0 ), sin( t * 0.5 + s.z * 60.0 ) * 0.6, cos( t * 0.6 + s.y * 50.0 ) ) * 0.22;
  vec3 o = cameraPosition + vec3( 0.0, 0.6, 0.0 ); p = o + ( fract( ( p - o ) / B ) - 0.5 ) * B; vec3 e = abs( p - o ) / B * 2.0; float ed = smoothstep( 1.0, 0.75, max( e.x, max( e.y, e.z ) ) );
  vec4 mv = viewMatrix * vec4( p, 1.0 ); float z = - mv.z, sz = em ? 0.007 + 0.009 * s.x : 0.0022 + 0.0036 * s.y * s.y; vQ = position.xy * 2.0; vC = vec4( 0.0 ); gl_Position = vec4( 0.0, 0.0, 2.0, 1.0 ); if ( z < 0.35 ) return;
  float px = sz * projectionMatrix[1][1] * K_VIEW.y * 0.5 / z, al = 1.0; float mn = em ? 0.9 : 1.5; if ( px < mn ) { al = px * px / ( mn * mn ); al = em ? sqrt( al ) : al; sz *= mn / px; } vec4 c = projectionMatrix * mv; vec2 uv = c.xy / c.w * 0.5 + 0.5; vec3 dir = normalize( p - cameraPosition ); vec4 f = kFogRaw( uv, z ); vec3 li = lightAt( uv, z ); mv.xy += position.xy * 2.0 * sz; gl_Position = projectionMatrix * mv;
  float fl = 0.55 + 0.45 * sin( t * ( 2.0 + 5.0 * s.x ) + s.z * 90.0 ); vec3 col = em ? fire( 0.75 ) * ( 0.5 + 0.8 * fl ) * 1.6 : ( K_SUNCOL * li.x * ( 0.05 + 0.5 * kPhase( dot( dir, K_SUN ) ) ) + kAmb( dir ) * li.y * 0.35 + K_LOC.rgb * li.z * 0.6 ) * fl * 1.4; vC = vec4( col * f.a * al * ed * smoothstep( 0.35, 1.2, z ), 1.0 );
}`;
const FS = /* glsl */`varying vec2 vQ; varying vec4 vC; void main() { float r = dot( vQ, vQ ); if ( r > 1.0 ) discard; gl_FragColor = vec4( vC.rgb * ( 1.0 - r ) * ( 1.0 - r ), 0.0 ); }`;
export class Air {
  mesh: Mesh; ember = { value: 0 }; constructor(n: number) { const q = new PlaneGeometry(1, 1), g = new InstancedBufferGeometry(); g.index = q.index; g.setAttribute('position', q.getAttribute('position')); g.setAttribute('s', new InstancedBufferAttribute(new Float32Array(n * 4).map(() => Math.random()), 4)); g.instanceCount = n; this.mesh = new Mesh(g, mat('air', VS, FS, { uEmber: this.ember })); this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false; this.mesh.layers.set(FX); this.mesh.renderOrder = 5; this.mesh.userData.dynamic = true; }
  set count(n: number) { (this.mesh.geometry as InstancedBufferGeometry).instanceCount = n; }
}
