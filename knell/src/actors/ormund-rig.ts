import type { Vector3 } from 'three';
/** Ormund's proportions: the shared human skeleton, scaled, with long arms, a wide yoke of shoulders and almost no neck. */
export const ORMUND_SCALE = 2.4;
export const ORMUND_BONES: Record<string, number> = { clavicle_l: 1.0, clavicle_r: 1.0, upperarm_l: 1.42, upperarm_r: 1.42, lowerarm_l: 1.2, lowerarm_r: 1.2, hand_l: 1.16, hand_r: 1.16, neck_01: 1.06, head: 0.7, spine_02: 1.08, spine_03: 1.08 };
/** multiplies each bone's rest offset from its parent */
export const ormundTweak = (n: string, t: Vector3) => { const k = ORMUND_BONES[n]; if (k) t.multiplyScalar(k); };
