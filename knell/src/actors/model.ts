import { Bone, Group, Mesh, Object3D, SkinnedMesh, type Vector3 } from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { ClipLibrary } from '../anim/clips';
import type { Actor } from './actor';
/** A dressed skeleton. Bones are index-aligned with the clip library. */
export interface CharacterModel { root: Object3D; bones: Bone[]; tweak?: (n: string, t: Vector3) => void; update?: (dt: number, a: Actor) => void; dispose?: () => void; meshes: Mesh[] }
export function dressModel(src: Object3D, lib: ClipLibrary): CharacterModel {
  const root = new Group(); const c = clone(src); root.add(c); const bones: Bone[] = [], meshes: Mesh[] = [];
  c.traverse(o => { if ((o as Bone).isBone) { const i = lib.index.get(o.name); if (i !== undefined) bones[i] = o as Bone; } if ((o as Mesh).isMesh) { meshes.push(o as Mesh); o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; if ((o as SkinnedMesh).isSkinnedMesh) (o as SkinnedMesh).bindMode = 'attached'; } });
  return { root, bones, meshes };
}
