// Large-scale ambient occlusion: how much sky each place in the level can see, and in which direction, baked once at load into a small 3D texture.
// Depth is rendered from a few dozen directions of the sky; every cell is tested against each. This is what makes interiors dark, arcades half dark and
// the open court pale, for surfaces and for the haze inside them, without a lightmap.
import { Box3, CustomBlending, DepthTexture, DoubleSide, HalfFloatType, LinearFilter, MeshBasicMaterial, NearestFilter, OneFactor, OrthographicCamera, RGBAFormat, UnsignedIntType, Vector3, WebGL3DRenderTarget, WebGLRenderTarget, type Scene } from 'three';
import { G, setG, share, shared } from './chunks';
import { pass, target, type Screen } from './pass';
import { STATIC_LAYER } from './shadows';

const NX = 80, NY = 28, NZ = 176, TX = 7, TY = 4;
const CELL = `uniform vec3 b0, bs; vec3 cell( out float s ) { vec2 fc = floor( gl_FragCoord.xy ), t = floor( fc / vec2( ${NX}.0, ${NZ}.0 ) ); s = t.x + t.y * ${TX}.0; vec2 c = fc - t * vec2( ${NX}.0, ${NZ}.0 ); return vec3( c.x, s, c.y ); }`;
export class SkyVis {
  baked = false; private rt: WebGL3DRenderTarget; private acc: WebGLRenderTarget | null = null; private box = new Box3();
  constructor(private s: Screen) {
    this.rt = new WebGL3DRenderTarget(NX, NZ, NY, { type: HalfFloatType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false, generateMipmaps: false }); this.rt.texture.name = 'skyVis'; shared.kVis.value = share(this.rt.texture); setG(8, 0, 0, 0, 0); setG(9, 1, 1, 1, 0.5);
  }
  /** all: everything that can block the sky; floor/top: the band of heights that needs detail */
  bake(scene: Scene, all: Box3, dirs: number, top = 16) {
    const R = this.s.R, b = this.box.copy(all).expandByScalar(1.5); b.min.y -= 1.2; b.max.y = Math.min(b.max.y, top); const bs = b.getSize(new Vector3()); const acc = (this.acc ??= target(NX * TX, NZ * TY, { linear: false, name: 'skyVisSum' }));
    const S = 768, d = new WebGLRenderTarget(S, S, { generateMipmaps: false }); d.depthTexture = new DepthTexture(S, S, UnsignedIntType); d.depthTexture.minFilter = d.depthTexture.magFilter = NearestFilter; const cam = new OrthographicCamera(); cam.layers.set(STATIC_LAYER); const over = new MeshBasicMaterial({ side: DoubleSide, colorWrite: false });
    const add = pass('skyVisAdd', `uniform sampler2D t; uniform mat4 m; uniform vec3 dir; uniform float bias; ${CELL} void main() { float s; vec3 c = cell( s ); if ( s >= ${NY}.0 ) { o = vec4( 0.0 ); return; } float v = 0.0; for ( int i = 0; i < 6; i ++ ) { vec3 j = fract( vec3( 0.8191725, 0.6710436, 0.5497005 ) * ( float( i ) + 0.5 ) ); vec4 p = m * vec4( b0 + ( c + j ) / vec3( ${NX}.0, ${NY}.0, ${NZ}.0 ) * bs, 1.0 ); vec3 q = p.xyz * 0.5 + 0.5; v += texture( t, q.xy ).r > q.z - bias ? 1.0 : 0.0; } o = vec4( dir, 1.0 ) * v / 6.0; }`, { t: { value: d.depthTexture }, m: { value: cam.projectionMatrix.clone() }, dir: { value: new Vector3() }, bias: { value: 0 }, b0: { value: b.min }, bs: { value: bs } });
    add.blending = CustomBlending; add.blendSrc = add.blendDst = add.blendSrcAlpha = add.blendDstAlpha = OneFactor; add.transparent = true;
    const c = all.getCenter(new Vector3()), rad = all.getSize(new Vector3()).length() / 2 + 2; R.setRenderTarget(acc); R.setClearColor(0, 0); R.clear(true, false, false); const old = scene.overrideMaterial, su = R.shadowMap.enabled; scene.overrideMaterial = over; R.shadowMap.needsUpdate = false; const v = new Vector3(), e = new Vector3(); let sy = 0;
    for (let i = 0; i < dirs; i++) {
      const y = 0.04 + 0.95 * ((i + 0.5) / dirs), a = i * 2.399963 + 0.4, r = Math.sqrt(1 - y * y); v.set(Math.sin(a) * r, y, Math.cos(a) * r); sy += y; cam.up.set(0, 1, 0); cam.position.copy(c).addScaledVector(v, rad); cam.lookAt(c); cam.updateMatrixWorld();
      let hx = 0, hy = 0; for (let k = 0; k < 8; k++) { e.set(k & 1 ? all.max.x : all.min.x, k & 2 ? all.max.y : all.min.y, k & 4 ? all.max.z : all.min.z).applyMatrix4(cam.matrixWorldInverse); hx = Math.max(hx, Math.abs(e.x)); hy = Math.max(hy, Math.abs(e.y)); } cam.left = -hx; cam.right = hx; cam.top = hy; cam.bottom = -hy; cam.near = 0; cam.far = rad * 2; cam.updateProjectionMatrix();
      R.setRenderTarget(d); R.clear(true, true, false); R.render(scene, cam); add.uniforms.m.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); add.uniforms.dir.value.copy(v); add.uniforms.bias.value = 0.12 / (rad * 2); this.s.draw(add, acc);
    }
    scene.overrideMaterial = old; R.shadowMap.enabled = su;
    // cells buried in masonry take the mean of their open neighbours, so walls do not wear a dark halo
    const out = pass('skyVisOut', `uniform sampler2D t; uniform float slice, k, my; vec4 g( ivec3 p ) { p = clamp( p, ivec3( 0 ), ivec3( ${NX - 1}, ${NY - 1}, ${NZ - 1} ) ); return texelFetch( t, ivec2( p.x + ( p.y % ${TX} ) * ${NX}, p.z + ( p.y / ${TX} ) * ${NZ} ), 0 ) * k; }
      void main() { ivec3 p = ivec3( int( gl_FragCoord.x ), int( slice ), int( gl_FragCoord.y ) ); vec4 c = g( p ); vec4 s = vec4( 0.0 ); float w = 0.0; for ( int i = 0; i < 6; i ++ ) { ivec3 e = ivec3( 0 ); e[ i / 2 ] = ( i & 1 ) * 2 - 1; vec4 n = g( p + e ); float a = smoothstep( 0.0, 0.05, n.a ); s += n * a; w += a; } float solid = 1.0 - smoothstep( 0.0, 0.03, c.a ); if ( w > 0.0 ) c = mix( c, s / w * 0.7, solid ); c.xyz *= 0.5 / my; o = c; }`, { t: { value: acc.texture }, slice: { value: 0 }, k: { value: 1 / dirs }, my: { value: sy / dirs } });
    for (let y = 0; y < NY; y++) { out.uniforms.slice.value = y; this.s.draw(out, this.rt as unknown as WebGLRenderTarget, y); }
    setG(8, b.min.x, b.min.y, b.min.z, 1); setG(9, 1 / bs.x, 1 / bs.y, 1 / bs.z, 0.75 * Math.max(bs.x / NX, bs.z / NZ)); d.depthTexture.dispose(); d.dispose(); over.dispose(); add.dispose(); out.dispose(); acc.dispose(); this.acc = null; R.setRenderTarget(null); this.baked = true; void G;
  }
}
