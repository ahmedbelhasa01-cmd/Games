// Ribbons behind blades. The blade's real base and tip are sampled at every simulation step and joined by a spline, so a fast arc stays round.
import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh, Vector3 } from 'three';
import { clock, FX, mat } from './pools';
const N = 18, SUB = 4, ROWS = (N - 1) * SUB + 1;
const VS = /* glsl */`
attribute vec3 d; uniform float uFire; varying vec3 vD; varying vec4 vF; varying vec3 vL, vS; varying float vZ;
void main() { vec4 mv = viewMatrix * vec4( position, 1.0 ); gl_Position = projectionMatrix * mv; float z = max( - mv.z, 0.05 ); vec2 uv = gl_Position.xy / max( gl_Position.w, 1e-3 ) * 0.5 + 0.5; vec3 dir = normalize( position - cameraPosition ); vec4 f = kFogRaw( uv, z ); vF = vec4( kInscatter( dir, f.xyz ), f.w ); vec3 li = lightAt( uv, z ); vL = kInscatter( dir, li ); vS = K_SUNCOL * li.x * 0.12 + kAmb( dir ) * li.y + K_LOC.rgb * li.z; vD = d; vZ = z; }`;
const FS = /* glsl */`
uniform float uFire; varying vec3 vD; varying vec4 vF; varying vec3 vL, vS; varying float vZ;
void main() { // vD: across (0 base, 1 tip), age 0..1, metres travelled
  float u = vD.x, k = clamp( vD.y, 0.0, 1.0 ), back = clamp( ( lin( textureLod( kDepth, scr(), 0.0 ).r ) - vZ ) / 0.08 + 0.3, 0.0, 1.0 ); vec3 c; float a;
  if ( uFire > 0.5 ) { // torn on both sides, thinning toward the tail: the older it is the more the noise eats
    float n = texture( tN, vec2( vD.z * 0.21 - uT * 0.35, u * 0.20 + uT * 0.22 ) ).r, m = texture( tN, vec2( vD.z * 0.55 + uT * 0.4, u * 0.42 - uT * 0.7 ) ).g; float lo = 0.10 + 0.72 * k + ( n - 0.5 ) * 0.9, hi = 1.0 - 0.24 * m - 0.12 * k; float h = smoothstep( lo, lo + 0.42, u ) * ( 1.0 - smoothstep( hi - 0.12, hi, u ) ) * ( 1.15 - 0.5 * k ) + ( m - 0.5 ) * 0.6 - k * k * 0.9 - 0.1; h *= smoothstep( 0.0, 0.12, u ); a = smoothstep( 0.04, 0.45, h ) * back; c = fire( clamp( h, 0.0, 1.0 ) ) * a * vF.a; a *= 0.45; }
  else { float n = texture( tN, vec2( vD.z * 0.10, u * 1.3 ) ).g, e = smoothstep( 0.0, 0.85, u ) * smoothstep( 1.0, 0.965, u ); float l = 0.35 * e * e + 0.65 * exp( - abs( u - 0.955 ) * 26.0 ); a = l * ( 1.0 - k ) * ( 1.0 - k ) * ( 0.6 + 0.8 * n ) * 0.6 * back; c = ( vL * 0.9 + vS * 1.1 ) * vF.a + vF.rgb; c *= a; a *= 0.6; }
  gl_FragColor = vec4( c, a );
}`;
export class Trail {
  mesh: Mesh; private b = Array.from({ length: N }, () => new Vector3()); private t = Array.from({ length: N }, () => new Vector3()); private at = new Float32Array(N); private dist = new Float32Array(N); n = 0; private pos = new Float32Array(ROWS * 6); private dat = new Float32Array(ROWS * 6); private pa: BufferAttribute; private da: BufferAttribute; private fire = { value: 0 }; life = 0.14; owner: unknown = null; private brk = false; tip = new Vector3(); /** of the tip, m/s */ vel = new Vector3(); speed = 0;
  constructor() {
    const g = new BufferGeometry(); this.pa = new BufferAttribute(this.pos, 3); this.da = new BufferAttribute(this.dat, 3); this.pa.setUsage(DynamicDrawUsage); this.da.setUsage(DynamicDrawUsage); g.setAttribute('position', this.pa); g.setAttribute('d', this.da);
    const ix = new Uint16Array((ROWS - 1) * 6); for (let i = 0; i < ROWS - 1; i++) ix.set([i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3], i * 6); g.setIndex(new BufferAttribute(ix, 1)); this.mesh = new Mesh(g, mat('trail', VS, FS, { uFire: this.fire })); this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false; this.mesh.layers.set(FX); this.mesh.renderOrder = 25; this.mesh.visible = false; this.mesh.userData.dynamic = true;
  }
  start(owner: unknown, fire: boolean) { if (this.owner !== owner || this.brk) this.n = 0; this.owner = owner; this.brk = false; this.fire.value = fire ? 1 : 0; this.life = fire ? 0.2 : 0.13; }
  stop() { this.brk = true; }
  /** newest sample first */
  push(base: Vector3, tip: Vector3, dt: number) {
    const { b, t, at, dist } = this; if (this.n && dt > 0) this.vel.subVectors(tip, this.tip).divideScalar(dt); else this.vel.set(0, 0, 0); this.speed = this.vel.length(); this.tip.copy(tip); const lb = b.pop()!, lt = t.pop()!; b.unshift(lb.copy(base)); t.unshift(lt.copy(tip)); at.copyWithin(1, 0, N - 1); dist.copyWithin(1, 0, N - 1); at[0] = clock.value; dist[0] = this.n ? dist[1] + t[0].distanceTo(t[1]) : 0; this.n = Math.min(N, this.n + 1);
  }
  update() {
    let n = this.n; while (n > 0 && clock.value - this.at[n - 1] > this.life) n--; this.n = n; this.mesh.visible = n > 1; if (n < 2) { if (this.brk) this.owner = null; return; } let r = 0; const { b, t, pos, dat } = this;
    for (let i = 0; i < n - 1; i++) for (let s = 0; s < (i === n - 2 ? SUB + 1 : SUB); s++, r++) { const u = s / SUB, i0 = Math.max(0, i - 1), i2 = i + 1, i3 = Math.min(n - 1, i + 2), u2 = u * u, u3 = u2 * u, w0 = -0.5 * u3 + u2 - 0.5 * u, w1 = 1.5 * u3 - 2.5 * u2 + 1, w2 = -1.5 * u3 + 2 * u2 + 0.5 * u, w3 = 0.5 * u3 - 0.5 * u2, o = r * 6; const A = b[i0], B = b[i], C = b[i2], E = b[i3], F = t[i0], G = t[i], H = t[i2], I = t[i3];
      pos[o] = A.x * w0 + B.x * w1 + C.x * w2 + E.x * w3; pos[o + 1] = A.y * w0 + B.y * w1 + C.y * w2 + E.y * w3; pos[o + 2] = A.z * w0 + B.z * w1 + C.z * w2 + E.z * w3; pos[o + 3] = F.x * w0 + G.x * w1 + H.x * w2 + I.x * w3; pos[o + 4] = F.y * w0 + G.y * w1 + H.y * w2 + I.y * w3; pos[o + 5] = F.z * w0 + G.z * w1 + H.z * w2 + I.z * w3;
      const age = (clock.value - (this.at[i] + (this.at[i2] - this.at[i]) * u)) / this.life, ds = this.dist[i] + (this.dist[i2] - this.dist[i]) * u; dat[o] = 0; dat[o + 1] = age; dat[o + 2] = ds; dat[o + 3] = 1; dat[o + 4] = age; dat[o + 5] = ds; }
    this.pa.needsUpdate = this.da.needsUpdate = true; this.mesh.geometry.setDrawRange(0, (r - 1) * 6);
  }
}
