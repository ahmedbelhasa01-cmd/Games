import { Quaternion, Vector3 } from 'three';
import type { Rig } from './rig';
/** Closed-fist finger pose computed from the bind pose so it works for any hand scale. */
export interface GripPose { bones: number[]; quats: Quaternion[] }
const FING = ['index', 'middle', 'ring', 'pinky'] as const;
export function makeGrip(rig: Rig, side: 'l' | 'r', curl = 1, spread = 0): GripPose {
  // rig must be in bind pose (constructor leaves it there)
  const bones: number[] = [], quats: Quaternion[] = [];
  const s = side === 'l' ? 1 : -1;
  const curlAxis = new Vector3(0, 0, -s); // T-pose, palm down: fingers curl about the thumb axis (+Z)
  const add = (bone: string, axis: Vector3, ang: number, extra?: [Vector3, number]) => {
    const i = rig.i(bone), mr = rig.rot(i, new Quaternion()), inv = mr.clone().invert();
    const q = rig.local(i, new Quaternion());
    const la = axis.clone().applyQuaternion(inv).normalize(); q.multiply(new Quaternion().setFromAxisAngle(la, ang));
    if (extra) { const lb = extra[0].clone().applyQuaternion(inv).normalize(); q.multiply(new Quaternion().setFromAxisAngle(lb, extra[1])); }
    bones.push(i); quats.push(q);
  };
  const A = [[62, 88, 48], [70, 88, 50], [74, 88, 50], [78, 84, 48]];
  FING.forEach((f, k) => A[k].forEach((deg, j) => add(`${f}_0${j + 1}_${side}`, curlAxis, (deg * curl * Math.PI) / 180)));
  // thumb folds under the handle: oppose toward the palm, then close
  const down = new Vector3(0, -1, 0);
  add(`thumb_01_${side}`, new Vector3(1 * s, 0, 0), (38 * curl * Math.PI) / 180, [new Vector3(0, 1, 0), (s * 12 * curl * Math.PI) / 180]);
  add(`thumb_02_${side}`, new Vector3(0, 1, 0), (s * 34 * curl * Math.PI) / 180);
  add(`thumb_03_${side}`, new Vector3(0, 1, 0), (s * 40 * curl * Math.PI) / 180);
  void down; void spread;
  return { bones, quats };
}
export function applyGrip(rig: Rig, g: GripPose, w: number) {
  if (w <= 0) return; const q = new Quaternion();
  for (let k = 0; k < g.bones.length; k++) { rig.local(g.bones[k], q); q.slerp(g.quats[k], w); rig.setLocal(g.bones[k], q); }
}
/** Neutral hammer-grip frame in hand-local space: +Y out of the fist on the thumb side (blade), +X toward the knuckles (edge). */
export function handSocket(rig: Rig, side: 'l' | 'r') {
  const s = side === 'l' ? 1 : -1, i = rig.i('hand_' + side), hq = rig.rot(i, new Quaternion()), inv = hq.clone().invert(), hp = rig.pos(i, new Vector3());
  const mid = rig.pos(rig.i('middle_01_' + side), new Vector3());
  const along = mid.clone().sub(hp); const len = along.length();
  // model space at T-pose: fingers along s*X, palm -Y, thumb +Z
  const pos = new Vector3(s * len * 0.93, -0.034, 0.012).applyQuaternion(inv);
  const X = new Vector3(s, 0, 0), Y = new Vector3(0, 0, 1), Z = new Vector3().crossVectors(X, Y);
  const q = new Quaternion().setFromRotationMatrix(new (class { elements = [X.x, X.y, X.z, 0, Y.x, Y.y, Y.z, 0, Z.x, Z.y, Z.z, 0, 0, 0, 0, 1]; })() as any);
  return { pos, quat: inv.clone().multiply(q), len };
}
