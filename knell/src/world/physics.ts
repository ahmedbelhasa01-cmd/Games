import RAPIER from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three';
/** Collision membership. BODY blocks capsules, FOOT is what feet and blades see, CAM blocks the camera. */
export const enum Layer { BODY = 1, FOOT = 2, CAM = 4, DEBRIS = 8 }
const grp = (member: number, filter: number) => ((member << 16) | filter) >>> 0;
export interface ColliderOpts { layers?: number; surface?: string }
export class Physics {
  world!: RAPIER.World; private kcc!: RAPIER.KinematicCharacterController; private surf = new Map<number, string>(); private probe!: RAPIER.Ball; private dirty = true; private acc = 0;
  static async create() { await RAPIER.init(); const p = new Physics(); p.world = new RAPIER.World({ x: 0, y: -14, z: 0 }); const k = p.world.createCharacterController(0.02); k.setMaxSlopeClimbAngle((52 * Math.PI) / 180); k.setMinSlopeSlideAngle((60 * Math.PI) / 180); k.enableAutostep(0.32, 0.12, false); k.enableSnapToGround(0.38); k.setApplyImpulsesToDynamicBodies(false); p.kcc = k; p.probe = new RAPIER.Ball(0.2); return p; }
  private add(d: RAPIER.ColliderDesc, o: ColliderOpts) { const l = o.layers ?? Layer.BODY | Layer.FOOT | Layer.CAM; d.setCollisionGroups(grp(l, 0xffff)); const c = this.world.createCollider(d); this.surf.set(c.handle, o.surface ?? 'stone'); this.dirty = true; return c; }
  trimesh(verts: Float32Array, idx: Uint32Array, o: ColliderOpts = {}) { return this.add(RAPIER.ColliderDesc.trimesh(verts, idx), o); }
  box(cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, o: ColliderOpts & { rot?: { x: number; y: number; z: number; w: number } } = {}) { const d = RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(cx, cy, cz); if (o.rot) d.setRotation(o.rot); return this.add(d, o); }
  cylinder(cx: number, cy: number, cz: number, hh: number, r: number, o: ColliderOpts = {}) { return this.add(RAPIER.ColliderDesc.cylinder(hh, r).setTranslation(cx, cy, cz), o); }
  remove(c: RAPIER.Collider) { this.surf.delete(c.handle); this.world.removeCollider(c, false); this.dirty = true; }
  setEnabled(c: RAPIER.Collider, on: boolean) { c.setEnabled(on); this.dirty = true; }
  /** a kinematic capsule used only as the mover's shape; never blocks anything itself */
  capsule(radius: number, height: number) { const d = RAPIER.ColliderDesc.capsule(Math.max(0.01, height / 2 - radius), radius).setCollisionGroups(grp(0, 0)); return this.world.createCollider(d); }
  freeCapsule(c: RAPIER.Collider) { this.world.removeCollider(c, false); }
  private refresh() { if (this.dirty) { this.world.timestep = 0.0001; this.world.step(); this.dirty = false; } }
  /** dynamics are only used for dropped weapons and debris */
  step(dt: number) { this.refresh(); if (this.world.bodies.len() === 0) return; this.acc = Math.min(0.1, this.acc + dt); while (this.acc >= 1 / 60) { this.world.timestep = 1 / 60; this.world.step(); this.acc -= 1 / 60; } }
  /** slide a capsule whose feet are at pos; returns true when grounded */
  move(col: RAPIER.Collider, pos: Vector3, half: number, d: Vector3) {
    this.refresh(); col.setTranslation({ x: pos.x, y: pos.y + half + 0.02, z: pos.z }); this.kcc.computeColliderMovement(col, d, undefined, grp(0xffff, Layer.BODY)); const m = this.kcc.computedMovement(); pos.x += m.x; pos.y += m.y; pos.z += m.z; return this.kcc.computedGrounded();
  }
  private ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 }); lastSurface = 'stone';
  ground = (x: number, y: number, z: number, out: { y: number; n: Vector3 }, depth = 1.6) => {
    this.refresh(); const r = this.ray; r.origin.x = x; r.origin.y = y; r.origin.z = z; r.dir.x = 0; r.dir.y = -1; r.dir.z = 0;
    const h = this.world.castRayAndGetNormal(r, depth, true, undefined, grp(0xffff, Layer.FOOT)); if (!h || h.timeOfImpact <= 0) return false; out.y = y - h.timeOfImpact; out.n.set(h.normal.x, h.normal.y, h.normal.z); if (out.n.y < 0.45) out.n.set(0, 1, 0); this.lastSurface = this.surf.get(h.collider.handle) ?? 'stone'; return true;
  };
  raycast(a: Vector3, b: Vector3, layer = Layer.FOOT as number): { t: number; pos: Vector3; n: Vector3; surface: string } | null {
    this.refresh(); const d = new Vector3().subVectors(b, a); const l = d.length(); if (l < 1e-5) return null; d.divideScalar(l); const h = this.world.castRayAndGetNormal(new RAPIER.Ray(a, d), l, true, undefined, grp(0xffff, layer)); if (!h) return null;
    return { t: h.timeOfImpact / l, pos: a.clone().addScaledVector(d, h.timeOfImpact), n: new Vector3(h.normal.x, h.normal.y, h.normal.z), surface: this.surf.get(h.collider.handle) ?? 'stone' };
  }
  /** fraction of the way a sphere can travel from a to b */
  sphereCast(a: Vector3, b: Vector3, r: number, layer = Layer.CAM as number) {
    this.refresh(); this.probe.radius = r; const d = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z }; const h = this.world.castShape(a, { x: 0, y: 0, z: 0, w: 1 }, d, this.probe, 0, 1, true, undefined, grp(0xffff, layer)); return h ? Math.max(0, h.time_of_impact) : 1;
  }
  los(a: Vector3, b: Vector3) { return !this.raycast(a, b, Layer.CAM); }
  /** rigid debris: dropped weapons, broken pots */
  debris(pos: Vector3, q: { x: number; y: number; z: number; w: number }, half: [number, number, number], off: [number, number, number], vel: Vector3, spin: Vector3) {
    const b = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(pos.x, pos.y, pos.z).setRotation(q).setLinvel(vel.x, vel.y, vel.z).setAngvel(spin).setAngularDamping(1.2).setCcdEnabled(true));
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(...half).setTranslation(...off).setDensity(4).setFriction(0.9).setRestitution(0.12).setCollisionGroups(grp(Layer.DEBRIS, Layer.FOOT)), b); return b;
  }
  removeBody(b: RAPIER.RigidBody) { this.world.removeRigidBody(b); }
}
export type Collider = RAPIER.Collider; export type Body = RAPIER.RigidBody;
