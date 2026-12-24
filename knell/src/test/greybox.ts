// Developer test yard: flat court, ramp, stairs, walls and pillars. Not part of the shipped flow.
import * as THREE from 'three';
import { Physics, Layer } from '../world/physics';
export function greybox(scene: THREE.Scene, ph: Physics) {
  const m = (c: number) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 }); const tex = checker(); const gm = m(0xffffff); gm.map = tex;
  const box = (x: number, y: number, z: number, sx: number, sy: number, sz: number, c = 0x8a8f96, layers?: number, rx = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), c < 0 ? gm : m(c)); b.position.set(x, y, z); b.rotation.x = rx; b.castShadow = b.receiveShadow = true; scene.add(b); const q = b.quaternion; ph.box(x, y, z, sx / 2, sy / 2, sz / 2, { layers, rot: { x: q.x, y: q.y, z: q.z, w: q.w } }); return b; };
  box(0, -0.5, 0, 60, 1, 60, -1); box(-8, 0.62, 6, 4, 0.4, 7, 0x9aa0a8, undefined, -0.24); box(-8, 1.36, 12.9, 4, 0.4, 7, 0x9aa0a8);
  for (let i = 0; i < 9; i++) box(8, 0.08 + i * 0.16, 5 + i * 0.32, 4, 0.16 + i * 0, 0.34, 0xa8a29a, Layer.FOOT); const L = Math.hypot(1.44, 2.88), a = Math.atan2(1.44, 2.88); { const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -a); ph.box(8, 0.72 - 0.05, 4.84 + 1.44, 2, 0.1, L / 2 + 0.1, { layers: Layer.BODY, rot: q }); }
  box(8, 0.7, 9.6, 4, 1.4, 3.7, 0xa8a29a); box(0, 2, -20, 30, 4, 1, 0x70757c); for (const x of [-5, 5]) box(x, 2, -4, 1, 4, 1, 0x70757c); box(14, 2, 0, 1, 4, 30, 0x70757c);
  const sun = new THREE.DirectionalLight(0xfff1dc, 3.2); sun.position.set(8, 14, 6); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); const s = sun.shadow.camera; s.left = s.bottom = -16; s.right = s.top = 16; sun.shadow.bias = -0.0004; scene.add(sun, new THREE.HemisphereLight(0xc7d3e6, 0x5a564f, 1.3)); scene.background = new THREE.Color(0x9aa3ad);
}
function checker() { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d')!; x.fillStyle = '#8c9198'; x.fillRect(0, 0, 128, 128); x.fillStyle = '#7b8087'; x.fillRect(0, 0, 64, 64); x.fillRect(64, 64, 64, 64); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(30, 30); t.colorSpace = THREE.SRGBColorSpace; return t; }
export function greySword(len = 0.82, w = 0.05, hl = 0.19) {
  const g = new THREE.Group(); const m = (c: number, r = 0.35, me = 0.9) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: me }); const add = (geo: THREE.BufferGeometry, mt: THREE.Material, y: number, x = 0) => { const o = new THREE.Mesh(geo, mt); o.position.set(x, y, 0); o.castShadow = true; g.add(o); };
  add(new THREE.BoxGeometry(w, len, 0.012), m(0xc9d0d8), 0.13 + len / 2); add(new THREE.BoxGeometry(w * 0.2, len, 0.014), m(0xffffff, 0.2), 0.13 + len / 2, w * 0.42); add(new THREE.BoxGeometry(0.2, 0.025, 0.03), m(0x6a5030), 0.115); add(new THREE.CylinderGeometry(0.014, 0.015, hl, 10), m(0x3a2a1c, 0.9, 0), 0.1 - hl / 2); add(new THREE.SphereGeometry(0.025, 10, 8), m(0x6a5030), 0.1 - hl); return g;
}
