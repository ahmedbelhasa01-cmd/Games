import * as THREE from 'three';
import type { Game, System } from '../game/game';
/** F3: hurtboxes (blue), swept blade segments (red when they connected, amber otherwise). */
export class HitDebug implements System {
  on = false; private g = new THREE.Group(); private hurt: THREE.LineSegments; private blade: THREE.Mesh; private caps: THREE.InstancedMesh; private spheres: THREE.InstancedMesh;
  /** how long swept segments stay visible, seconds */ keep = 0.35;
  constructor(private game: Game) {
    const lm = new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true }); this.hurt = new THREE.LineSegments(new THREE.BufferGeometry(), lm);
    this.blade = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 0.45, depthTest: false, depthWrite: false }));
    const cm = new THREE.MeshBasicMaterial({ color: 0x55aaff, transparent: true, opacity: 0.28, depthTest: false, depthWrite: false }); this.caps = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 12, 1, true), cm, 400); this.spheres = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8), cm, 800);
    for (const o of [this.hurt, this.blade, this.caps, this.spheres]) { o.frustumCulled = false; o.renderOrder = 999; this.g.add(o); } this.g.visible = false; game.scene.add(this.g);
  }
  toggle(v = !this.on) { this.on = v; this.g.visible = v; }
  update() {
    if (!this.on) return; const M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), d = new THREE.Vector3(), c = new THREE.Vector3(); let nc = 0, ns = 0; const pos: number[] = [], col: number[] = [];
    for (const a of [this.game.player, ...this.game.foes]) {
      if (a.hittable) for (const h of a.hurt) { d.subVectors(h.b, h.a); const l = d.length(); c.addVectors(h.a, h.b).multiplyScalar(0.5); q.setFromUnitVectors(up, d.clone().normalize()); this.caps.setMatrixAt(nc++, M.compose(c, q, new THREE.Vector3(h.r, l, h.r))); for (const e of [h.a, h.b]) this.spheres.setMatrixAt(ns++, M.compose(e, q, new THREE.Vector3(h.r, h.r, h.r))); }
      const S = a.sweeper.segs.filter(s => this.game.time - s.t < this.keep); for (let i = 1; i < S.length; i++) { const s0 = S[i - 1], s1 = S[i]; if (s1.t - s0.t > 0.05 || s0.a.distanceTo(s1.a) > 1.5) continue; const k = s1.hit || s0.hit ? [1, 0.1, 0.05] : [1, 0.7, 0.1]; for (const p of [s0.a, s0.b, s1.b, s0.a, s1.b, s1.a]) { pos.push(p.x, p.y, p.z); col.push(...k); } }
    }
    this.caps.count = nc; this.spheres.count = ns; this.caps.instanceMatrix.needsUpdate = this.spheres.instanceMatrix.needsUpdate = true; this.blade.geometry.dispose(); this.blade.geometry = new THREE.BufferGeometry(); this.blade.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); this.blade.geometry.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  }
}
