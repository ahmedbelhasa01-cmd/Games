// The abbey: colliders, anchors, static geometry, and the few parts that move (gate, fog door, Vigil, hanging iron, embers in the arena floor).
import * as THREE from 'three';
import type { Game } from '../game/game';
import type { Anchor, AnchorId, AreaInfo, PipelineApi, WorldApi } from '../game/contracts';
import { Layer, type Collider, type Physics } from './physics';
import { smooth } from '../core/math';

export interface ColliderDef { k: 'b' | 'c' | 'm'; c?: number[]; h?: number[]; q?: number[]; v?: number[]; i?: number[]; l: number; s: string; t?: string }
export interface WorldData { anchors: Record<AnchorId, [number, number, number, number]>; areas: { id: string; name: string; b: number[] }[]; killY: number; arena: number[]; colliders: ColliderDef[]; puddles: number[][] }
/** shared with the walk test so both see exactly the same colliders */
export function addColliders(ph: Physics, defs: ColliderDef[]) {
  const tagged: Record<string, Collider[]> = {};
  for (const d of defs) {
    const o = { layers: d.l, surface: d.s }; let c: Collider;
    if (d.k === 'b') c = ph.box(d.c![0], d.c![1], d.c![2], d.h![0], d.h![1], d.h![2], d.q ? { ...o, rot: { x: d.q[0], y: d.q[1], z: d.q[2], w: d.q[3] } } : o);
    else if (d.k === 'c') c = ph.cylinder(d.c![0], d.c![1], d.c![2], d.h![0], d.h![1], o);
    else c = ph.trimesh(new Float32Array(d.v!), new Uint32Array(d.i!), o);
    if (d.t) (tagged[d.t] ??= []).push(c);
  }
  return tagged;
}
const GREY: Record<string, number> = { stone: 0x7d8288, dirt: 0x5d5a54, wood: 0x3d3733, bone: 0x9a9484, metal: 0x4c4642, wet: 0x3c444c };
function blockout(defs: ColliderDef[]) {
  const g = new THREE.Group(); for (const d of defs) {
    if (d.t !== 'fog' && (d.t === 'curtain' || d.t === 'puddle' || d.t === 'gateLeaf' || d.l === Layer.BODY || d.l === (Layer.BODY | Layer.CAM))) continue; let geo: THREE.BufferGeometry;
    if (d.k === 'b') geo = new THREE.BoxGeometry(d.h![0] * 2, d.h![1] * 2, d.h![2] * 2); else if (d.k === 'c') geo = new THREE.CylinderGeometry(d.h![1], d.h![1], d.h![0] * 2, 12); else { geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(d.v!, 3)); geo.setIndex(d.i!); geo = geo.toNonIndexed(); geo.computeVertexNormals(); }
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: GREY[d.s] ?? 0x888888, roughness: 0.9, side: THREE.DoubleSide })); if (d.c) m.position.fromArray(d.c); if (d.q) m.quaternion.fromArray(d.q); m.castShadow = m.receiveShadow = true; m.name = d.t ?? ''; g.add(m);
  } return g;
}

export async function buildWorld(game: Game, pipe: PipelineApi | null, onProgress?: (k: number) => void): Promise<WorldApi> {
  const base = import.meta.env.BASE_URL; const data = await (await fetch(base + 'models/world/world.json')).json() as WorldData; onProgress?.(0.1);
  const ph = game.phys, tag = addColliders(ph, data.colliders); const root = new THREE.Group(); root.name = 'world'; game.scene.add(root);
  const bo = blockout(data.colliders); root.add(bo); const gateMesh = bo.getObjectByName('gate')!, fogMesh = bo.getObjectByName('fog') as THREE.Mesh; Object.assign(fogMesh.material as THREE.MeshStandardMaterial, { color: new THREE.Color(0xc8d0d6), transparent: true, opacity: 0.82, depthWrite: false }); fogMesh.castShadow = false;
  const anchors = Object.fromEntries(Object.entries(data.anchors).map(([k, a]) => [k, { pos: new THREE.Vector3(a[0], a[1], a[2]), yaw: a[3] }])) as Record<AnchorId, Anchor>;
  // ---- gate
  let gateT = 0, gateOn = false; const setGate = (open: boolean) => { for (const c of tag.gate) ph.setEnabled(c, !open); for (const c of tag.gateLeaf) ph.setEnabled(c, open); }; setGate(false);
  const poseGate = () => { gateMesh.position.y = -0.2 + smooth(gateT) * 3.5; };
  const gate = {
    isOpen: false,
    open(instant?: boolean) { if (gate.isOpen && !instant) return; gate.isOpen = true; if (instant) { gateT = 1; gateOn = false; setGate(true); poseGate(); return; } gateOn = true; gateT = 0; game.bus.emit('gate', { id: 'shortcut', phase: 'start', pos: anchors.gate.pos }); },
    close() { gate.isOpen = false; gateOn = false; gateT = 0; setGate(false); poseGate(); },
  };
  let lamp: { free: () => void } | null = null;
  const api: WorldApi = {
    root, anchors, gate,
    fogGate: { set(s) { fogMesh.visible = s !== 'gone'; for (const c of tag.fog) ph.setEnabled(c, s !== 'gone'); } },
    vigil: { light(on) { lamp?.free(); lamp = on && pipe ? pipe.light({ pos: anchors.vigil.pos.clone().setY(1.75), color: 0xffe9b8, intensity: 14, radius: 9, flicker: 0.25 }) : null; } },
    arena: { center: new THREE.Vector3(data.arena[0], data.arena[1], data.arena[2]), radius: data.arena[3], setPhase() { /* embers arrive with the final floor */ } },
    area(p): AreaInfo | null { for (const a of data.areas) if (p.x >= a.b[0] && p.x <= a.b[1] && p.y >= a.b[2] && p.y <= a.b[3] && p.z >= a.b[4] && p.z <= a.b[5]) return { id: a.id, name: a.name }; return null; },
    killY: data.killY,
    reset() { gate.close(); api.fogGate.set('closed'); api.arena.setPhase(0, 0); },
    update(dt) { if (gateOn) { gateT = Math.min(1, gateT + dt / 3); poseGate(); if (gateT >= 1) { gateOn = false; setGate(true); game.bus.emit('gate', { id: 'shortcut', phase: 'end', pos: anchors.gate.pos }); game.bus.emit('shake', { amount: 0.4, pos: anchors.gate.pos }); } } },
  };
  onProgress?.(1); return api;
}
