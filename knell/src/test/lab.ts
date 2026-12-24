// Dev-only: renders animation contact sheets (side + front) so motion can be inspected as stills.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { ClipLibrary } from '../anim/clips';
import { Animator, type ActionSpec, type GripSpec, type LocoSet } from '../anim/animator';

const lib = new ClipLibrary(); await lib.load('./anim/');
const R = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); R.setPixelRatio(1); document.body.append(R.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x8a9098); scene.add(new THREE.HemisphereLight(0xffffff, 0x555566, 2.2)); const sun = new THREE.DirectionalLight(0xffffff, 2.5); sun.position.set(3, 6, 4); scene.add(sun);
const grid = new THREE.GridHelper(12, 24, 0x333333, 0x666a70); scene.add(grid);
const gltf = await new GLTFLoader().loadAsync('./models/' + (new URLSearchParams(location.search).get('m') ?? 'ranger') + '.glb');
const root = new THREE.Group(); scene.add(root); root.add(gltf.scene);
const bones: THREE.Bone[] = []; gltf.scene.traverse(o => { if ((o as any).isBone) { const i = lib.index.get(o.name); if (i !== undefined) bones[i] = o as THREE.Bone; } if ((o as any).isSkinnedMesh) o.frustumCulled = false; });
function sword(len: number, w: number, hl: number) {
  const g = new THREE.Group(); const m = (c: number) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.5 });
  const bl = new THREE.Mesh(new THREE.BoxGeometry(w, len, 0.012), m(0xdfe4ea)); bl.position.y = 0.09 + len / 2; g.add(bl); const e = new THREE.Mesh(new THREE.BoxGeometry(w * 0.25, len, 0.014), m(0xff2200)); e.position.set(w * 0.4, 0.09 + len / 2, 0); g.add(e);
  const gd = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.025, 0.03), m(0x886633)); gd.position.y = 0.08; g.add(gd); const h = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, hl, 10), m(0x553311)); h.position.y = 0.075 - hl / 2; g.add(h); return g;
}
const LOCO: LocoSet = { idle: 'idle_sword', walk: 'walk', run: 'run', sprint: 'dash', vWalk: 1.3, vRun: 4.6, vSprint: 6.6 };
interface Opt { act?: ActionSpec; vel?: [number, number]; loco?: Partial<LocoSet>; frames?: number; dur?: number; t0?: number; grip?: GripSpec; len?: number; hl?: number; w?: number; h?: number; dist?: number; views?: number[]; ov?: string; noW?: boolean; follow?: boolean; cy?: number; plant?: boolean; bone?: string; label?: string; overIdle?: string }
const cv = document.createElement('canvas'); const cx = cv.getContext('2d', { willReadFrequently: true })!;
(window as any).lab = {
  clips: [...lib.clips.keys()],
  /** blade-tip speed, height, azimuth and edge alignment over clip time: used to place contact windows */
  analyze(o: { clip: string; len?: number; grip?: GripSpec; bone?: string }) {
    const an = new Animator(lib); an.setLoco(LOCO); an.footIK = false; an.grip = o.grip ?? { pos: [0, 0, 0], rot: [0, 0, 0] }; const c = lib.get(o.clip); an.play({ clip: o.clip }, 0.0001);
    const rows: string[] = []; const L = (o.len ?? 0.85) + 0.09; let p: THREE.Vector3 | null = null; const dt = 1 / 30;
    for (let i = 0; i <= Math.round(c.dur / dt); i++) { an.update(i ? dt : 1e-5, { x: 0, z: 0 }); an.solveWeapon(dt); const up = new THREE.Vector3(0, 1, 0).applyQuaternion(an.weaponQuat), ed = new THREE.Vector3(1, 0, 0).applyQuaternion(an.weaponQuat); const tip = o.bone ? an.rig.pos(an.rig.i(o.bone)) : an.weaponPos.clone().addScaledVector(up, L);
      const v = p ? tip.clone().sub(p).divideScalar(dt) : new THREE.Vector3(); const sp = v.length(); const e = sp > 1 ? v.clone().normalize().addScaledVector(up, -v.clone().normalize().dot(up)).normalize().dot(ed) : 0; rows.push(`${(i * dt).toFixed(2)} sp${sp.toFixed(1)} az${Math.round((Math.atan2(tip.x, tip.z) * 180) / Math.PI)} y${tip.y.toFixed(2)} r${Math.hypot(tip.x, tip.z).toFixed(2)} e${e.toFixed(2)} v(${v.x.toFixed(0)},${v.y.toFixed(0)},${v.z.toFixed(0)}) ${an.con[0].toFixed(0)}${an.con[1].toFixed(0)} rm${c.rm[Math.min(c.n - 1, i) * 2 + 1].toFixed(2)}`); p = tip; }
    return rows;
  },
  /** where the animated left hand sits relative to the weapon axis: [t, along Y, distance from axis] */
  hands(clip: string, step = 0.1) {
    const an = new Animator(lib); an.setLoco(LOCO); an.footIK = false; an.grip = { pos: [0, 0, 0], rot: [0, 0, 0] }; const c = lib.get(clip); an.play({ clip }, 0.0001); const out: string[] = []; const n = Math.round(c.dur * 30), k = Math.max(1, Math.round(step * 30));
    for (let i = 0; i <= n; i++) { an.update(i ? 1 / 30 : 1e-5, { x: 0, z: 0 }); an.solveWeapon(1 / 30); if (i % k) continue; const h = an.rig.i('hand_l'); const L = an.sockL.pos.clone().applyQuaternion(an.rig.rot(h)).add(an.rig.pos(h)); const d = L.sub(an.weaponPos).applyQuaternion(an.weaponQuat.clone().invert()); out.push(`${(i / 30).toFixed(1)}:${d.y.toFixed(2)}/${Math.hypot(d.x, d.z).toFixed(2)}`); }
    return out.join(' ');
  },
  sheet(o: Opt) {
    const an = new Animator(lib); an.setLoco({ ...LOCO, ...o.loco }); an.rig.bindBones(bones); an.grip = o.grip ?? { pos: [0, 0, 0], rot: [0, 0, 0], off: undefined }; an.offIKTarget = o.grip?.off !== undefined ? 1 : 0;
    const sw = sword(o.len ?? 0.85, 0.05, o.hl ?? 0.2); if (!o.noW) scene.add(sw);
    const n = o.frames ?? 12, w = o.w ?? 200, h = o.h ?? 230, views = o.views ?? [Math.PI / 2, 0]; R.setSize(w, h); cv.width = w * n; cv.height = h * views.length;
    const cam = new THREE.PerspectiveCamera(32, w / h, 0.1, 50); const D = o.dist ?? 5.2, dt = 1 / 60;
    const pos = new THREE.Vector3(), vel = new THREE.Vector3(o.vel?.[0] ?? 0, 0, o.vel?.[1] ?? 0); const g = (_x: number, _y: number, _z: number, out: any) => { out.y = 0; out.n.set(0, 1, 0); return true; };
    const warm = () => { an.update(dt, vel); pos.x += vel.x * dt; pos.z += vel.z * dt; an.finish(dt, pos, 0, 1, vel, g); };
    for (let i = 0; i < 50; i++) warm(); if (o.ov) an.overlay(o.ov, { hold: true });
    if (o.act) an.play(o.act); const dur = o.dur ?? (o.act ? an.act!.dur : 1); const T0 = o.t0 ?? 0; let t = 0; for (; t < T0 - 1e-6; t += dt) step();
    const pts: THREE.Vector3[] = []; const trail = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x0044ff })); scene.add(trail);
    function step() { an.update(dt, vel); const m = an.rmOut; if (an.act) { pos.x += m[0]; pos.z += m[1]; vel.set(m[0] / dt, 0, m[1] / dt); } else { pos.x += vel.x * dt; pos.z += vel.z * dt; } an.finish(dt, pos, 0, 1, vel, g); }
    const log: any[] = [];
    for (let k = 0; k < n; k++) {
      const target = T0 + (dur - T0) * (k / (n - 1)); while (t < target - 1e-6) { step(); t += dt; pts.push(an.weaponPos.clone().add(new THREE.Vector3(0, (o.len ?? 0.85) + 0.09, 0).applyQuaternion(an.weaponQuat)).add(pos)); }
      root.position.copy(pos); an.rig.writeBones(); sw.position.copy(an.weaponPos).add(pos); sw.quaternion.copy(an.weaponQuat); trail.geometry.dispose(); trail.geometry = new THREE.BufferGeometry().setFromPoints(pts.slice(-14).length ? pts.slice(-14) : [pos.clone()]);
      views.forEach((a, v) => { const f = o.follow === false ? new THREE.Vector3() : pos; cam.position.set(f.x + Math.sin(a) * D, o.cy ?? 1.25, f.z + Math.cos(a) * D); cam.lookAt(f.x, o.cy !== undefined ? o.cy * 0.8 : 0.95, f.z); if (o.bone) { const b = an.rig.pos(an.rig.i(o.bone)).add(pos); cam.position.copy(b).add(new THREE.Vector3(Math.sin(a) * D, 0.12 * D, Math.cos(a) * D)); cam.lookAt(b); } R.render(scene, cam); cx.drawImage(R.domElement, k * w, v * h); cx.fillStyle = '#000'; cx.font = '12px sans-serif'; cx.fillText((o.label && k === 0 ? o.label + ' ' : '') + t.toFixed(2) + (an.act ? ' c' + (an.act.curve ? an.act.curve.at(an.act.t) : an.act.t).toFixed(2) : ''), k * w + 4, v * h + 13); });
      log.push([+t.toFixed(3), ...an.feet.feet.map(f => f.mode[0] + ':' + f.out.x.toFixed(3) + ',' + f.out.y.toFixed(3) + ',' + f.out.z.toFixed(3))]);
    }
    scene.remove(trail); scene.remove(sw); return { png: cv.toDataURL('image/png'), log };
  },
};
document.title = 'ready';
