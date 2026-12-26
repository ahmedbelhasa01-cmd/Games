// Screen motion of everything that moves by itself (skinned bodies, their weapons, the gate). Without it temporal anti-aliasing would smear whoever is fighting.
// Each mover gets a stand-in that shares its geometry and pose and remembers last frame's; the static world needs none, the camera's own motion explains it.
import { DataTexture, DoubleSide, FloatType, Matrix4, Mesh, NearestFilter, RGBAFormat, Scene, ShaderMaterial, SkinnedMesh, type Object3D, type PerspectiveCamera, type Skeleton, type WebGLRenderer, type WebGLRenderTarget } from 'three';
interface Mover { src: Mesh; p: Mesh; prev: Matrix4; seen: boolean }
const PARS = `uniform mat4 prevModel, prevVP, curVP; varying vec4 a, b;\n#include <common>\n#include <morphtarget_pars_vertex>\n#include <skinning_pars_vertex>\n#ifdef USE_SKINNING\nuniform highp sampler2D prevBones; mat4 pb( float i ) { int s = textureSize( prevBones, 0 ).x, j = int( i ) * 4, x = j % s, y = j / s; return mat4( texelFetch( prevBones, ivec2( x, y ), 0 ), texelFetch( prevBones, ivec2( x + 1, y ), 0 ), texelFetch( prevBones, ivec2( x + 2, y ), 0 ), texelFetch( prevBones, ivec2( x + 3, y ), 0 ) ); }\n#endif\n`;
export class Velocity {
  private scene = new Scene(); private list: Mover[] = []; private bones = new Map<Skeleton, DataTexture>(); private mat: ShaderMaterial;
  constructor() {
    this.scene.matrixWorldAutoUpdate = false; this.mat = new ShaderMaterial({ name: 'knell.velocity', side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2, depthWrite: false, uniforms: { prevModel: { value: null }, prevVP: { value: new Matrix4() }, curVP: { value: new Matrix4() }, prevBones: { value: null } },
      vertexShader: PARS + `void main() {\n#include <skinbase_vertex>\n#include <begin_vertex>\n#include <morphinstance_vertex>\n#include <morphtarget_vertex>\nvec4 old = vec4( transformed, 1.0 );\n#ifdef USE_SKINNING\nold = bindMatrix * old; old = ( pb( skinIndex.x ) * skinWeight.x + pb( skinIndex.y ) * skinWeight.y + pb( skinIndex.z ) * skinWeight.z + pb( skinIndex.w ) * skinWeight.w ) * old;\n#endif\n#include <skinning_vertex>\nvec4 w = modelMatrix * vec4( transformed, 1.0 ); a = curVP * w; b = prevVP * ( prevModel * old ); gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `varying vec4 a, b; void main() { gl_FragColor = vec4( ( a.xy / a.w - b.xy / b.w ) * 0.5, 1.0, 1.0 ); }` });
  }
  add(src: Mesh) {
    const s = src as SkinnedMesh; let p: Mesh; if (s.isSkinnedMesh) { const k = new SkinnedMesh(s.geometry, this.mat); k.skeleton = s.skeleton; k.bindMatrix = s.bindMatrix; k.bindMatrixInverse = s.bindMatrixInverse; k.bindMode = s.bindMode; p = k; } else p = new Mesh(src.geometry, this.mat);
    p.morphTargetInfluences = src.morphTargetInfluences; p.matrixAutoUpdate = false; p.matrixWorld = src.matrixWorld; p.frustumCulled = false; const m: Mover = { src, p, prev: new Matrix4(), seen: false }; this.scene.add(p); this.list.push(m);
    p.onBeforeRender = () => { const u = this.mat.uniforms; u.prevModel.value = m.prev; if (s.isSkinnedMesh) u.prevBones.value = this.bones.get(s.skeleton) ?? s.skeleton.boneTexture; this.mat.uniformsNeedUpdate = true; };
  }
  /** returns false when nothing moves */
  render(R: WebGLRenderer, rt: WebGLRenderTarget, cam: PerspectiveCamera, cur: Matrix4, prev: Matrix4, root: Object3D) {
    let n = 0; for (let i = this.list.length - 1; i >= 0; i--) { const m = this.list[i]; let v = true, o: Object3D | null = m.src; while (o && o !== root) { if (!o.visible) v = false; o = o.parent; } if (!o) { if (!m.src.parent || !this.inTree(m.src, root)) { this.scene.remove(m.p); this.list.splice(i, 1); this.gone?.(m.src); continue; } } if (m.p.geometry !== m.src.geometry) m.p.geometry = m.src.geometry; if (!m.seen) this.note(m); m.p.visible = v; if (v) n++; }
    this.mat.uniforms.curVP.value.copy(cur); this.mat.uniforms.prevVP.value.copy(prev); R.setRenderTarget(rt); R.setClearColor(0, 0); R.clear(true, false, false); if (n) R.render(this.scene, cam); return n > 0;
  }
  /** called when a mover has left the scene, so that it is recognised again if it returns */ gone: ((o: Mesh) => void) | null = null;
  private inTree(o: Object3D, root: Object3D) { let p: Object3D | null = o; while (p) { if (p === root) return true; p = p.parent; } return false; }
  private note(m: Mover) { const s = m.src as SkinnedMesh; m.seen = true; m.prev.copy(s.matrixWorld); if (s.isSkinnedMesh) m.prev.multiply(s.bindMatrixInverse); }
  /** remember this frame's pose */
  keep() {
    for (const m of this.list) this.note(m); const live = new Set<Skeleton>(); for (const m of this.list) { const s = m.src as SkinnedMesh; if (s.isSkinnedMesh) live.add(s.skeleton); }
    for (const k of this.bones.keys()) if (!live.has(k)) { this.bones.get(k)!.dispose(); this.bones.delete(k); }
    for (const k of live) { const b = k.boneTexture; if (!b || !k.boneMatrices) continue; let t = this.bones.get(k); const w = (b.image as { width: number }).width; if (!t || (t.image as { width: number }).width !== w) { t?.dispose(); t = new DataTexture(new Float32Array(w * w * 4), w, w, RGBAFormat, FloatType); t.minFilter = t.magFilter = NearestFilter; this.bones.set(k, t); } (t.image.data as unknown as Float32Array).set(k.boneMatrices as Float32Array); t.needsUpdate = true; }
  }
  get material() { return this.mat; }
}
