// Ormund, the Bell-Worn: skinning, helper joints, hanging weights, cloth and ember state on top of tools/blender/ormund/*.py.
import { Bone, DoubleSide, FrontSide, Group, Matrix4, Mesh, MeshDepthMaterial, MeshStandardMaterial, NoColorSpace, Object3D, Quaternion, RepeatWrapping, RGBADepthPacking, SkinnedMesh, Skeleton, Sphere, SRGBColorSpace, Texture, TextureLoader, Vector3, type WebGLProgramParametersWithUniforms } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { ClipLibrary } from '../anim/clips';
import type { Rig } from '../anim/rig';
import type { BossModel } from '../game/contracts';
import { clamp, clamp01, damp, smooth } from '../core/math';
import type { Actor } from './actor';
import { Cloth, type CapsuleSpec, type ClothSpec } from './cloth';
import { ORMUND_SCALE, ormundTweak } from './ormund-rig';

type Side = 'l' | 'r'; const SIDES: Side[] = ['l', 'r'];
interface StrandDef { name: string; anchor: string; pts: [number, number, number][]; bones: string[]; r: number[]; m: number[]; bell: number }
interface Extras { cloth: ClothSpec[]; strands: StrandDef[]; bell: { pos: [number, number, number]; tilt: number; roll: number; k: number }; hand: number }
/** how far the smoulder has eaten into the hem: > 0 is gone */
const HEM = 'float hemField(){ return uHeat <= 0. ? -1. : vFx.x + (on(vRest * 26.) * .65 + on(vRest * 83.) * .35) * .26 - (1.27 - .20 * uHeat); }';
export interface OrmundModel extends BossModel {
  /** world position of the fire inside the bell */ glowPos: (out?: Vector3) => Vector3; /** 0..1, what glow() settled on this frame */ heat: number;
  /** snap cloth and chains to the current pose (after a cut or teleport) */ settle: () => void;
}
export interface OrmundKit { create: () => OrmundModel; clapper: () => Object3D; /** the emptied bell he leaves behind, true size, origin at the centre of its mouth (+Y crown) */ bellProp: () => Object3D }

// ------------------------------------------------------------------ hanging weights
const _v = new Vector3(), _w = new Vector3(), _q = new Quaternion(), _q2 = new Quaternion(), _d = new Vector3(), _e = new Vector3(), Y = new Vector3(0, 1, 0), I = new Quaternion();
/** A chain with something heavy on the end. World space, metres; fixed subdivision of dt, no random numbers. */
class Strand {
  n: number; x: Vector3[]; p: Vector3[]; v: Vector3[]; len: number[] = []; im: number[]; rest: Vector3[]; dir: Vector3; free = false; freeT = 0; swing = 0;
  constructor(public d: StrandDef, public bones: Bone[], public S: number) {
    this.n = d.pts.length; this.rest = d.pts.map(p => new Vector3(...p)); this.x = this.rest.map(p => p.clone()); this.p = this.rest.map(p => p.clone()); this.v = this.rest.map(() => new Vector3()); this.im = d.m.map(m => 1 / m); this.dir = this.rest[1].clone().sub(this.rest[0]).normalize();
    for (let i = 1; i < this.n; i++) this.len.push(this.rest[i].distanceTo(this.rest[i - 1]) * S);
  }
  get tip() { return this.x[this.n - 1]; }
}
type Cap = { a: Vector3; b: Vector3; pa: Vector3; pb: Vector3; r: number };

const HELP = ['sh', 'ua0', 'el', 'la1', 'la2', 'kn'] as const;
/** the part of q that turns about unit axis a */
function twistOf(q: Quaternion, a: Vector3, out: Quaternion) { const d = q.x * a.x + q.y * a.y + q.z * a.z; out.set(a.x * d, a.y * d, a.z * d, q.w); const l = Math.hypot(out.x, out.y, out.z, out.w); return l < 1e-6 ? out.identity() : out.set(out.x / l, out.y / l, out.z / l, out.w / l); }

// ------------------------------------------------------------------ materials
interface Fx { ash: { value: number }; flash: { value: number }; glow: { value: number }; heat: { value: number }; time: { value: number } }
const newFx = (): Fx => ({ ash: { value: 0 }, flash: { value: 0 }, glow: { value: 0 }, heat: { value: 0 }, time: { value: 0 } });
const NOISE = /* glsl */`
uniform float uAsh, uFlash, uGlow, uHeat, uTime; varying vec3 vRest; varying vec4 vFx;
float oh(vec3 p){ p = fract(p * vec3(.1031, .11369, .13787)); p += dot(p, p.yzx + 19.19); return fract((p.x + p.y) * p.z); }
float on(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(mix(oh(i), oh(i + vec3(1,0,0)), f.x), mix(oh(i + vec3(0,1,0)), oh(i + vec3(1,1,0)), f.x), f.y), mix(mix(oh(i + vec3(0,0,1)), oh(i + vec3(1,0,1)), f.x), mix(oh(i + vec3(0,1,1)), oh(i + vec3(1,1,1)), f.x), f.y), f.z); }
/* >0 still there. He burns from the hands, hem and shoulders inward */
float ashField(){ float n = on(vRest * 8.) * .5 + on(vRest * 23.) * .3 + on(vRest * 71.) * .2; float far = clamp(abs(vRest.x) * .7 + (1.05 - vRest.y) * .35, 0., 1.); return n * .72 + (1. - far) * .28 - (uAsh * 1.12 - .06); }
`;
const VERT = '#include <common>\nvarying vec3 vRest; varying vec4 vFx;\n#ifdef HAS_FX\nattribute vec4 _fx;\n#endif';
function patch(m: MeshStandardMaterial | MeshDepthMaterial, fx: Fx, kind: 'body' | 'cloth' | 'bell' | 'gear', depth = false) {
  m.customProgramCacheKey = () => `ormund|${kind}|${depth ? 1 : 0}`; m.defines = { ...m.defines, HAS_FX: '' };
  m.onBeforeCompile = (s: WebGLProgramParametersWithUniforms) => {
    s.uniforms.uAsh = fx.ash; s.uniforms.uFlash = fx.flash; s.uniforms.uGlow = fx.glow; s.uniforms.uHeat = fx.heat; s.uniforms.uTime = fx.time;
    s.vertexShader = s.vertexShader.replace('#include <common>', VERT).replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;\n#ifdef HAS_FX\nvFx = _fx;\n#else\nvFx = vec4(0.);\n#endif');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + NOISE + HEM);
    const hem = kind === 'cloth' ? 'float burn = hemField(); if (burn > 0.) discard;' : '';
    if (depth) { s.fragmentShader = s.fragmentShader.replace('#include <alphatest_fragment>', '#include <alphatest_fragment>\nif (uAsh > 0. && ashField() < 0.) discard; ' + hem); return; }
    s.fragmentShader = s.fragmentShader.replace('#include <alphatest_fragment>', `#include <alphatest_fragment>
  ${hem} ${ALB[kind]}
  float ashE = 1.; if (uAsh > 0.) { ashE = ashField(); if (ashE < 0.) discard; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.05, .046, .044) * (.6 + .8 * on(vRest * 60.)), smoothstep(.0, .25, uAsh) * (1. - smoothstep(.05, .4, ashE))); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  const vec3 EMBER = vec3(1., .115, .018);
  ${EMIT[kind]}
  if (uAsh > 0.) totalEmissiveRadiance += EMBER * (smoothstep(.020, .0, ashE) * 5. + smoothstep(.10, .0, ashE) * .5) * (.35 + .9 * on(vRest * 13. + uTime * .4));
  if (uFlash > 0.) { float f = 1. - saturate(dot(normal, normalize(vViewPosition))); totalEmissiveRadiance += vec3(.82, .9, 1.) * uFlash * (.04 + .45 * f * f * f); }`);
  };
}
const ALB: Record<string, string> = {
  body: 'float char = vFx.x * uHeat * smoothstep(.40, .62, on(vRest * 19.)); diffuseColor.rgb *= 1. - .8 * char;', gear: 'float char = vFx.x * uHeat * smoothstep(.34, .58, on(vRest * 19.)); diffuseColor.rgb *= 1. - .8 * char;',
  cloth: 'if (!gl_FrontFacing) diffuseColor.rgb *= .42; diffuseColor.rgb *= 1. - .85 * smoothstep(-.17, -.03, burn) * uHeat;', bell: '',
};
const EMIT: Record<string, string> = {
  // rope that caught: sparks creeping in the char
  body: 'totalEmissiveRadiance += EMBER * char * smoothstep(.70, .86, on(vRest * 95. + vec3(0., -uTime * .35, 0.)) * .6 + on(vRest * 31. + uTime * .25) * .5) * smoothstep(.5, .75, on(vRest * 7. + 3.)) * 2.4;', gear: 'totalEmissiveRadiance += EMBER * char * smoothstep(.70, .86, on(vRest * 95. + vec3(0., -uTime * .35, 0.)) * .6 + on(vRest * 31. + uTime * .25) * .5) * smoothstep(.5, .75, on(vRest * 7. + 3.)) * 2.4;',
  // the hem smoulders back from its edge
  cloth: 'if (uHeat > 0.) totalEmissiveRadiance += EMBER * uHeat * smoothstep(-.022, -.002, burn) * smoothstep(.42, .66, on(vRest * 6.5 + vec3(uTime * .05))) * (1.2 + 3.2 * on(vRest * 40. + uTime * .7));',
  // fx: x inside, y nearness to the lip, z nearness to a crack (outside only), w broken faces. While he is whole the inside stays black and only the broken edge draws a hairline when he winds up
  bell: `float fl = .74 + .26 * on(vec3(vRest.xy * 9., uTime * 2.3)) + .3 * (on(vec3(vRest.zy * 21., uTime * 4.1)) - .5);
  float wind = smoothstep(.22, 1., uGlow); totalEmissiveRadiance += EMBER * fl * (vFx.w * vFx.w * wind * wind * 2.6 + vFx.w * uHeat * (.35 + .65 * vFx.y) * (.8 + 6. * uGlow * uGlow));
  if (uHeat > 0.) { float bed = on(vRest * 34.) * .6 + on(vRest * 88. - vec3(0., uTime * .22, 0.)) * .4, rim = vFx.y * vFx.y; totalEmissiveRadiance += (EMBER + vec3(0., .16, .035) * rim * (.35 + uGlow)) * vFx.x * uHeat * fl * mix(.05, 1., rim) * mix(.10, 1.25, smoothstep(.22, .72, bed)) * (.75 + 6.5 * uGlow * uGlow + 1.6 * uGlow);
    float ve = 1. - abs(on(vRest * 27.) * 2. - 1.), v2 = 1. - abs(on(vRest * 61. + 7.) * 2. - 1.), nz = vFx.z; totalEmissiveRadiance += EMBER * uHeat * (smoothstep(.0, .06, max(ve, v2 * .985) - (1.30 - .42 * nz)) * (.9 + 3.6 * uGlow) + pow(nz, 5.) * .10 * (.4 + uGlow)) * step(.02, nz) * fl; }`,
};

export async function loadOrmund(lib: ClipLibrary, onProgress?: (k: number) => void): Promise<OrmundKit> {
  const g = await new GLTFLoader().loadAsync('./models/ormund/ormund.glb', e => e.total && onProgress?.((e.loaded / e.total) * 0.5)); const ex = g.userData as Extras; onProgress?.(0.5);
  const src = new Map<string, Mesh>(); g.scene.traverse(o => { if ((o as Mesh).isMesh) src.set(o.name, o as Mesh); });
  // one colour (+ alpha), normal and occlusion/roughness/metal map per material
  type Kind = 'body' | 'cloth' | 'bell' | 'gear'; const KINDS: Kind[] = ['body', 'cloth', 'bell', 'gear'], maps = {} as Record<Kind, { c: Texture; n: Texture; m: Texture }>; let got = 0; const tl = new TextureLoader();
  await Promise.all(KINDS.flatMap(k => { maps[k] = {} as never; return (['c', 'n', 'm'] as const).map(async t => { const x = await tl.loadAsync(`./models/ormund/${k}_${t}.webp`); x.flipY = false; x.wrapS = x.wrapT = RepeatWrapping; x.anisotropy = 8; x.colorSpace = t === 'c' ? SRGBColorSpace : NoColorSpace; maps[k][t] = x; onProgress?.(0.5 + (0.5 * ++got) / 12); }); }));
  const mat = (kind: Kind) => { const m = maps[kind]; return new MeshStandardMaterial({ vertexColors: true, map: m.c, normalMap: m.n, aoMap: m.m, roughnessMap: m.m, metalnessMap: m.m, roughness: 1, metalness: 1, side: kind === 'cloth' ? DoubleSide : FrontSide, alphaTest: kind === 'cloth' ? 0.5 : 0, envMapIntensity: kind === 'bell' || kind === 'gear' ? 1.4 : 1.15 }); };
  // rest skeleton in model space, shared by every instance
  const R = lib.rig, H = ex.hand, nb = R.names.length; const T0 = R.names.map((n, i) => { const t = new Vector3(...(R.restT[i] as [number, number, number])); ormundTweak(n, t); return t; }), Q0 = R.names.map((_, i) => new Quaternion(...(R.restR[i] as [number, number, number, number])));
  const bone = (n: string) => R.names.indexOf(n);

  const clapFx = newFx(); // the maul burns with him
  const create = (): OrmundModel => {
    const root = new Group(); root.name = 'ormund'; const byName = new Map<string, Bone>(); const mk = (n: string, parent: Object3D, t?: Vector3, q?: Quaternion) => { const b = new Bone(); b.name = n; if (t) b.position.copy(t); if (q) b.quaternion.copy(q); parent.add(b); byName.set(n, b); return b; };
    const bones: Bone[] = []; R.names.forEach((n, i) => { const b = (bones[i] = mk(n, R.parent[i] < 0 ? root : bones[R.parent[i]], T0[i], Q0[i])); if (n === 'hand_l' || n === 'hand_r') b.scale.setScalar(H); });
    for (const s of SIDES) { const c = byName.get('clavicle_' + s)!, u = byName.get('upperarm_' + s)!, l = byName.get('lowerarm_' + s)!, t = byName.get('thigh_' + s)!; const ui = bone('upperarm_' + s), li = bone('lowerarm_' + s), ki = bone('calf_' + s); mk('sh_' + s, c, T0[ui], Q0[ui]); mk('ua0_' + s, c, T0[ui], Q0[ui]); mk('el_' + s, u, T0[li], Q0[li]); mk('la1_' + s, l); mk('la2_' + s, l); mk('kn_' + s, t, T0[ki], Q0[ki]); }
    const PIV = new Vector3(0, 1.5, -0.03), YPIV = new Vector3(0, 1.49, -0.24); const bellB = mk('bell', root, PIV), yokeB = mk('yoke', root, YPIV);
    const lat = ex.cloth.map(s => Array.from({ length: s.rows * s.cols }, (_, i) => mk(`${s.id}_${i}`, root, new Vector3(s.pos[i * 3], s.pos[i * 3 + 1], s.pos[i * 3 + 2]))));
    const strandBones = ex.strands.map(s => s.bones.map((n, i) => mk(n, root, new Vector3(...s.pts[i])))); root.updateMatrixWorld(true);
    const fx = newFx(), meshes: Mesh[] = [], own: (MeshStandardMaterial | MeshDepthMaterial)[] = [];
    let bellMesh: SkinnedMesh | null = null;
    for (const [name, kind] of [['body', 'body'], ['cloth', 'cloth'], ['bell', 'bell'], ['gear', 'gear']] as const) {
      const m = src.get(name); if (!m) continue; const mt = mat(kind); patch(mt, fx, kind); own.push(mt); const sm = new SkinnedMesh(m.geometry, mt); sm.name = 'ormund_' + name; sm.frustumCulled = false; sm.boundingSphere = new Sphere(new Vector3(0, 1, 0), 3); sm.castShadow = sm.receiveShadow = true;
      const names = (m.userData.bones as string[]) ?? []; const bs = names.map(n => { const b = byName.get(n); if (!b) throw new Error('ormund: bone ' + n); return b; }); sm.bind(new Skeleton(bs, bs.map(b => b.matrixWorld.clone().invert())), new Matrix4()); root.add(sm); meshes.push(sm); if (name === 'bell') { bellMesh = sm; sm.updateMorphTargets(); }
      const dm = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, side: mt.side }); if (kind === 'cloth') { dm.map = mt.map; dm.alphaTest = 0.5; } patch(dm, fx, kind, true); own.push(dm); sm.customDepthMaterial = dm;
    }

    // ---- state
    const T = { qs: new Quaternion(), qh: new Quaternion(), qt: new Quaternion(), qw: new Quaternion(), dq: new Quaternion(), tm: new Quaternion(), inv: new Quaternion(), qy: new Quaternion(), wp: new Vector3(), nv: new Vector3(), na: new Vector3(), a0: new Vector3() };
    const st = { glow: 0, glowV: 0, glowT: 0, heat: 0, heatT: 0, heatRate: 1, phase: 1 as 1 | 2, toll: 0, tollT: 9, tollK: 0, flash: 0, time: 0, dirty: true };
    let wasAway = false, cloths: Cloth[] = [], strands: Strand[] = [], caps: Cap[] = [], capDef: { a: number; b: number; r: number }[] = []; let rig: Rig | null = null;
    const r = new Vector3(), rv = new Vector3(), yr = new Vector3(), yrv = new Vector3(), pPiv = new Vector3(), pVel = new Vector3(), acc = new Vector3(), qPrev = new Quaternion(), qBell = new Quaternion(), pBell = new Vector3(), qYoke = new Quaternion(), pYoke = new Vector3(), lastPos = new Vector3(), glowP = new Vector3(0, 1.6, 0.1);
    const restInv = R.names.map((_, i) => bones[i].getWorldQuaternion(new Quaternion()).invert()), restP = R.names.map((_, i) => bones[i].getWorldPosition(new Vector3()));
    const iS3 = bone('spine_03'), iHead = bone('head');
    /** how far bone i has turned from its rest, model space */
    const turned = (g: Rig, i: number, out: Quaternion) => g.rot(i, out).multiply(restInv[i]);
    /** a point fixed to bone i, given in rest model space */
    const carried = (g: Rig, i: number, p: Vector3, out: Vector3) => { turned(g, i, _q); return g.pos(i, _w), out.copy(p).sub(restP[i]).applyQuaternion(_q).add(_w); };
    const setup = (g: Rig, S: number) => {
      rig = g; const cp = LEG_CAPS; cloths = ex.cloth.map((s, k) => new Cloth(g, { ...s, ...CLOTH_TUNE[s.id], caps: cp }, lat[k])); strands = ex.strands.map((d, k) => new Strand(d, strandBones[k], S));
      capDef = [['upperarm_l', 'lowerarm_l', 0.085], ['lowerarm_l', 'hand_l', 0.075], ['upperarm_r', 'lowerarm_r', 0.085], ['lowerarm_r', 'hand_r', 0.075], ['spine_02', 'spine_03', 0.15], ['pelvis', 'spine_02', 0.13], ['thigh_l', 'calf_l', 0.09], ['thigh_r', 'calf_r', 0.09]].map(([a, b, q]) => ({ a: bone(a as string), b: bone(b as string), r: (q as number) * S })); caps = capDef.map(c => ({ a: new Vector3(), b: new Vector3(), pa: new Vector3(), pb: new Vector3(), r: c.r }));
    };
    const joints = (g: Rig) => {
      for (const s of SIDES) {
        const ui = bone('upperarm_' + s), li = bone('lowerarm_' + s), hi = bone('hand_' + s), ki = bone('calf_' + s); const L = (i: number, o: Quaternion) => o.copy(Q0[i]).invert().multiply(bones[i].quaternion); // rest -> current, in the bone's rest frame
        L(ui, _q); twistOf(_q, Y, _q2); _q.multiply(_q2.invert()); byName.get('ua0_' + s)!.quaternion.copy(Q0[ui]).multiply(_q); if (_q.w < 0) _q.set(-_q.x, -_q.y, -_q.z, -_q.w); byName.get('sh_' + s)!.quaternion.copy(Q0[ui]).multiply(_q.slerp(I, 0.5));
        L(li, _q); if (_q.w < 0) _q.set(-_q.x, -_q.y, -_q.z, -_q.w); byName.get('el_' + s)!.quaternion.copy(Q0[li]).multiply(_q.slerp(I, 0.5)); L(ki, _q); byName.get('kn_' + s)!.quaternion.copy(Q0[ki]).multiply(_q.slerp(I, 0.5));
        L(hi, _q); twistOf(_q, Y, _q2); if (_q2.w < 0) _q2.set(-_q2.x, -_q2.y, -_q2.z, -_q2.w); byName.get('la1_' + s)!.quaternion.copy(I).slerp(_q2, 0.4); byName.get('la2_' + s)!.quaternion.copy(I).slerp(_q2, 0.8);
      }
      void g;
    };
    /** one spring-mounted weight: is left behind by turns and shoves, then rings back */
    const lag = (x: Vector3, v: Vector3, dt: number, w: number, z: number, max: number, a: Vector3, c: number) => { const m = Math.max(1, Math.ceil(dt * 200)), h = dt / m; for (let i = 0; i < m; i++) { v.x += (-w * w * (x.x + c * a.z) - 2 * z * w * v.x) * h; v.y += (-w * w * x.y - 2 * z * w * v.y) * h; v.z += (-w * w * (x.z - c * a.x) - 2 * z * w * v.z) * h; x.addScaledVector(v, h); } const l = x.length(); if (l > max) { x.multiplyScalar(max / l); const d = v.dot(x) / (max * max); if (d > 0) v.addScaledVector(x, -d * 1.3); } };
    const update = (dt: number, a: Actor) => {
      const g = a.anim.rig, S = a.scale; if (rig !== g) setup(g, S); st.time += dt; const jump = lastPos.distanceTo(a.pos); lastPos.copy(a.pos); const snap = st.dirty || jump > 2; joints(g);
      // ---- bell and yoke
      const cs = Math.cos(a.yaw), sn = Math.sin(a.yaw); _q2.setFromAxisAngle(Y, a.yaw); const world = (p: Vector3) => { const x = p.x * S, z = p.z * S; return p.set(a.pos.x + x * cs + z * sn, a.pos.y + p.y * S, a.pos.z - x * sn + z * cs); };
      const qs = turned(g, iS3, T.qs), qh = turned(g, iHead, T.qh), qt = T.qt.copy(qs).slerp(qh, 0.42), qw = T.qw.copy(_q2).multiply(qt); carried(g, iS3, PIV, pBell); const wp = world(T.wp.copy(pBell));
      if (snap || dt <= 0) { if (snap) { r.set(0, 0, 0); rv.set(0, 0, 0); yr.set(0, 0, 0); yrv.set(0, 0, 0); pVel.set(0, 0, 0); acc.set(0, 0, 0); } }
      else {
        const nv = T.nv.copy(wp).sub(pPiv).divideScalar(dt), na = T.na.copy(nv).sub(pVel).divideScalar(dt).clampLength(0, 60); acc.lerp(na, 1 - Math.exp(-28 * dt)); pVel.copy(nv);
        const dq = T.dq.copy(qw).multiply(qPrev.invert()); if (dq.w < 0) dq.set(-dq.x, -dq.y, -dq.z, -dq.w); const ang = 2 * Math.acos(Math.min(1, dq.w)), k = ang > 1e-5 ? ang / Math.sin(ang / 2) : 2; _d.set(dq.x * k, dq.y * k, dq.z * k); r.addScaledVector(_d, -0.42); yr.addScaledVector(_d, -0.16);
        st.tollT += dt; if (st.tollT < 3) { const e = st.tollK * Math.exp(-st.tollT * 1.6); rv.z += Math.cos(st.tollT * 61) * e * 70 * dt; rv.x += Math.sin(st.tollT * 53) * e * 40 * dt; }
        lag(r, rv, dt, 9.5, 0.2, 0.17, acc, 0.0042); lag(yr, yrv, dt, 15, 0.3, 0.05, acc, 0.0009);
      }
      pPiv.copy(wp); qPrev.copy(qw); const toModel = T.tm.copy(_q2).invert(); const small = (x: Vector3, o: Quaternion) => { const l = x.length(); return l < 1e-6 ? o.identity() : o.setFromAxisAngle(_d.copy(x).divideScalar(l).applyQuaternion(toModel), l); };
      small(r, qBell).multiply(qt); bellB.position.copy(pBell); bellB.quaternion.copy(qBell); small(yr, qYoke).multiply(qs); carried(g, iS3, YPIV, pYoke); yokeB.position.copy(pYoke); yokeB.quaternion.copy(qYoke);
      world(glowP.set(0.01, 0.2, 0.12).applyQuaternion(qBell).add(pBell));
      // ---- cloth and chains
      if (snap) for (const c of cloths) c.reset(); const away = a.state === 'dormant' && a.game.cam.cam.position.distanceTo(a.pos) > 42; if (away) { if (!wasAway) for (const c of cloths) c.follow(a.pos, a.yaw, S); } else for (const c of cloths) { if (wasAway) c.wake(a.pos, a.yaw, S); c.update(dt, a.pos, a.yaw, S); } wasAway = away; // nobody sees him from the lower abbey
      caps.forEach((c, i) => { c.pa.copy(c.a); c.pb.copy(c.b); world(g.pos(capDef[i].a, c.a)); world(g.pos(capDef[i].b, c.b)); if (snap) { c.pa.copy(c.a); c.pb.copy(c.b); } }); swing(dt, a, S, snap, world); st.dirty = false;
      // ---- light and fire
      st.glow = damp(st.glow, st.glowT, st.glowT > st.glow ? 9 : 4, dt); st.heat += clamp(st.heatT - st.heat, -dt * st.heatRate, dt * st.heatRate); st.flash = damp(st.flash, 0, 9, dt); if (st.flash < 0.004) st.flash = 0; const tk = st.tollK * Math.exp(-st.tollT * 2.2);
      model.heat = st.glow; fx.glow.value = st.glow + tk * 0.45; fx.heat.value = smooth(st.heat); fx.flash.value = st.flash; fx.time.value = st.time; if (bellMesh?.morphTargetInfluences?.length) bellMesh.morphTargetInfluences[0] = fx.heat.value;
    };
    const anchorNow = new Vector3();
    const swing = (dt: number, a: Actor, S: number, snap: boolean, world: (p: Vector3) => Vector3) => {
      const inv = T.inv.setFromAxisAngle(Y, -a.yaw), qy = T.qy.setFromAxisAngle(Y, a.yaw).multiply(qYoke); const m = clamp(Math.ceil(dt * 180 - 0.01), 1, 9), h = dt / m;
      for (const s of strands) {
        const at = (i: number, o: Vector3) => world(o.copy(s.rest[i]).sub(YPIV).applyQuaternion(qYoke).add(pYoke)); if (snap) { s.x.forEach((x, i) => { at(i, x); s.v[i].set(0, 0, 0); }); s.free = false; s.freeT = 0; } at(0, anchorNow); const a0 = T.a0.copy(s.x[0]); if (s.free) s.freeT += dt;
        for (let k = 1; k <= m && dt > 0; k++) {
          const u = k / m; for (let i = 0; i < s.n; i++) { s.p[i].copy(s.x[i]); if (i === 0 && !s.free) { s.x[0].lerpVectors(a0, anchorNow, u); continue; } s.v[i].multiplyScalar(Math.exp(-(s.free ? 0.9 : 0.55) * h)); s.v[i].y -= 9.8 * h; s.x[i].addScaledVector(s.v[i], h); }
          for (let it = 0; it < 6; it++) {
            for (let i = 1; i < s.n; i++) { const A = s.x[i - 1], B = s.x[i]; _d.subVectors(B, A); const l = _d.length() || 1e-6, wa = i === 1 && !s.free ? 0 : s.im[i - 1], wb = s.im[i]; const f = (l - s.len[i - 1]) / l / (wa + wb); A.addScaledVector(_d, f * wa); B.addScaledVector(_d, -f * wb); }
            for (let i = 1; i < s.n; i++) { const X = s.x[i], rr = s.d.r[i] * S; if (!s.free) for (const c of caps) { _v.lerpVectors(c.pa, c.a, u); _w.lerpVectors(c.pb, c.b, u).sub(_v); const t = clamp01(_d.subVectors(X, _v).dot(_w) / (_w.lengthSq() || 1)); _d.addScaledVector(_w, -t); const l = _d.length(), R2 = c.r + rr; if (l < R2 && l > 1e-6) X.addScaledVector(_d, (R2 - l) / l); } const fl = a.pos.y + (s.free ? rr * 0.85 : 0.02); if (X.y < fl) { X.y = fl; X.x += (s.p[i].x - X.x) * 0.25; X.z += (s.p[i].z - X.z) * 0.25; } }
          }
          // bells knock against each other
          if (s.d.bell && !s.free) for (const o of strands) if (o !== s && o.d.bell && !o.free) for (const i of [s.n - 1, s.n - 2]) { _d.subVectors(s.x[i], o.x[o.n - 1]); const l = _d.length(), R2 = (s.d.r[i] + o.d.r[o.n - 1]) * S; if (l < R2 && l > 1e-6) s.x[i].addScaledVector(_d, ((R2 - l) / l) * 0.5); }
          for (let i = 0; i < s.n; i++) { s.v[i].subVectors(s.x[i], s.p[i]).divideScalar(h); if (s.v[i].lengthSq() > 196) s.v[i].setLength(14); }
        }
        const sink = s.free ? clamp01((s.freeT - 7) / 3) : 0;
        for (let i = 0; i < s.n - 1; i++) { const b = s.bones[i]; if (!b) continue; const A = s.x[i], B = s.x[i + 1]; _d.subVectors(B, A).normalize(); _e.copy(s.dir).applyQuaternion(qy); _q.setFromUnitVectors(_e, _d).multiply(qy); b.quaternion.copy(inv).multiply(_q); _v.subVectors(A, a.pos); _v.y -= sink * s.d.bell * S * 2.2; b.position.copy(_v.applyQuaternion(inv).divideScalar(S)); }
      }
    };
    const model: OrmundModel = {
      root, bones, meshes, tweak: ormundTweak, update, heat: 0, glowPos: (o = new Vector3()) => o.copy(glowP), settle: () => { st.dirty = true; },
      dissolve: k => { fx.ash.value = clapFx.ash.value = clamp01(k); for (const m of meshes) m.visible = k < 1; }, flash: k => { st.flash = Math.max(st.flash, k); }, glow: k => { st.glowT = clamp01(k); },
      phase: (p, seconds) => { st.phase = p; if (p === 1 && seconds <= 0) st.dirty = true; st.heatT = p === 2 ? 1 : 0; st.heatRate = seconds > 0 ? 1 / seconds : 1e6; if (seconds <= 0) st.heat = st.heatT; for (const s of strands) { const want = p === 2 && SHED.includes(s.d.name); if (want && !s.free) { s.free = true; s.freeT = 0; } else if (!want && s.free) { s.free = false; st.dirty = true; } } },
      toll: k => { st.tollK = Math.max(k, st.tollK * Math.exp(-st.tollT * 2.2)); st.tollT = 0; rv.z += 0.9 * k * (r.z >= 0 ? -1 : 1); rv.x -= 0.5 * k; },
      dispose: () => own.forEach(m => m.dispose()),
    };
    return model;
  };
  const clapper = () => { const o = new Group(), mt = mat('gear'), dm = new MeshDepthMaterial({ depthPacking: RGBADepthPacking }); patch(mt, clapFx, 'gear'); patch(dm, clapFx, 'gear', true); const c = new Mesh(src.get('clapper')!.geometry, mt); c.customDepthMaterial = dm; c.castShadow = c.receiveShadow = true; o.name = 'ormund_clapper'; o.add(c); return o; };
  const bellProp = () => {
    const o = new Group(), mt = mat('bell'); patch(mt, newFx(), 'bell'); const c = new Mesh(src.get('bell')!.geometry, mt); c.updateMorphTargets(); if (c.morphTargetInfluences?.length) c.morphTargetInfluences[0] = 1; c.castShadow = c.receiveShadow = true; const b = ex.bell;
    c.applyMatrix4(new Matrix4().compose(new Vector3(...b.pos), new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), b.roll).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), b.tilt)), new Vector3(1, 1, 1)).invert()); o.name = 'ormund_bell'; o.scale.setScalar(ORMUND_SCALE); o.add(c); return o;
  };
  return { create, clapper, bellProp };
}
/** what falls off him when he starts to burn */
const SHED = ['bb', 'bc'];
const LEG_CAPS: CapsuleSpec[] = [
  { a: 'thigh_l', b: 'calf_l', r: 0.085, r2: 0.062 }, { a: 'thigh_r', b: 'calf_r', r: 0.085, r2: 0.062 }, { a: 'calf_l', b: 'foot_l', r: 0.062, r2: 0.055 }, { a: 'calf_r', b: 'foot_r', r: 0.062, r2: 0.055 }, { a: 'foot_l', b: 'ball_l', r: 0.05, r2: 0.045 }, { a: 'foot_r', b: 'ball_r', r: 0.05, r2: 0.045 },
  { a: 'pelvis', r: 0.105, r2: 0.105, oa: [0.05, 0, 0], ob: [-0.05, 0, 0] }, { a: 'spine_01', b: 'spine_03', r: 0.105, r2: 0.14 },
];
const CLOTH_TUNE: Record<string, Partial<ClothSpec>> = {
  skirt: { gravity: 9.8, damp: 1.6, drag: 1.1, bend: 0.22, shear: 0.4, carry: 0.25, iterations: 6, skinT: 0.012 },
  scap: { gravity: 9.8, damp: 1.4, drag: 1.0, bend: 0.3, shear: 0.5, carry: 0.25, iterations: 5, skinT: 0.022 },
  shroud: { gravity: 9.8, damp: 1.2, drag: 1.3, bend: 0.12, shear: 0.35, carry: 0.2, iterations: 5, skinT: 0.012 },
};
