// The abbey: colliders, anchors, static geometry, and the few parts that move (gate, fog door, Vigil, hanging iron, embers in the arena floor).
import * as THREE from 'three';
import type { Game } from '../game/game';
import type { Anchor, AnchorId, AreaInfo, PipelineApi, WorldApi } from '../game/contracts';
import { Layer, type Collider, type Physics } from './physics';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clamp01, smooth } from '../core/math';
import { EMBER, texturesReady, waterMaterial, worldMaterial, worldU } from './materials';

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
const FILES = ['A', 'B', 'F', 'G', 'belfry', 'C', 'D', 'E', 'far', 'gate'] as const;
/** turns one exported part into meshes: material by name, `*` marks pieces that throw their own shadow, `h` hanging ones that sway */
function dress(src: THREE.Object3D, into: THREE.Object3D, dynamic = false): THREE.Mesh[] {
  const out: THREE.Mesh[] = []; src.updateMatrixWorld(true); const list: THREE.Mesh[] = []; src.traverse(o => { if ((o as THREE.Mesh).isMesh) list.push(o as THREE.Mesh); });
  for (const m of list) {
    const [area, mat] = m.name.split('|'), g = m.geometry; if (g.attributes.color) { g.setAttribute('aData', g.attributes.color); g.deleteAttribute('color'); }
    const n = new THREE.Mesh(g); n.name = m.name; m.matrixWorld.decompose(n.position, n.quaternion, n.scale); const star = mat?.endsWith('*'), base = (mat ?? '').replace('*', ''), sway = base.endsWith('h') && base !== 'h';
    if (base === 'core') { n.material = CORE; n.castShadow = n.receiveShadow = true; }
    else if (base === 'ember') { n.material = emberBed(); n.castShadow = false; }
    else { n.material = worldMaterial(sway ? base.slice(0, -1) : base, sway); n.castShadow = star || !['ashlar', 'flag', 'silt', 'cliff', 'weed', 'bonewall'].includes(base); n.receiveShadow = true; }
    n.updateMatrix(); if (!dynamic) { n.matrixAutoUpdate = false; } n.userData.area = area; into.add(n); out.push(n);
  }
  return out;
}
/** the solid inside of walls and the beds under floors: seen only through joints, and the shadow caster for coursed masonry */
const CORE = new THREE.MeshStandardMaterial({ color: 0x0b0a09, roughness: 1, flatShading: true }); CORE.name = 'world:core';
/** glowing bed under the arena floor, seen through the joints between the slabs */
function emberBed(): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ color: 0x000000 }); m.onBeforeCompile = s => { Object.assign(s.uniforms, worldU, { uCol: { value: EMBER } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWP; uniform float uT; uniform vec4 uEmber; uniform vec3 uArena, uCol;
float wH( vec2 p ) { p = fract( p * vec2( 0.1031, 0.1030 ) ); p += dot( p, p.yx + 33.33 ); return fract( ( p.x + p.y ) * p.x ); } float wN( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( wH( i ), wH( i + vec2( 1, 0 ) ), f.x ), mix( wH( i + vec2( 0, 1 ) ), wH( i + 1.0 ), f.x ), f.y ); }`)
      .replace('#include <map_fragment>', 'float d = distance( vWP.xz, uArena.xz ), k = uEmber.x * smoothstep( uEmber.y, uEmber.y - 3.0, d ) * ( 0.25 + 1.6 * smoothstep( 0.3, 0.75, wN( vWP.xz * 0.42 + 70.0 ) ) ); float f = 0.6 + 0.8 * wN( vWP.xz * 2.5 + uT * 0.8 ); diffuseColor.rgb = vec3( 0.004 ) + mix( uCol, vec3( 1.0, 0.55, 0.22 ), 0.25 * f ) * k * f * f * 5.0 * uEmber.z;'); };
  m.customProgramCacheKey = () => 'world:ember'; return m;
}
const NOISE = /* glsl */`float nH( vec2 p ) { p = fract( p * vec2( 0.1031, 0.1030 ) ); p += dot( p, p.yx + 33.33 ); return fract( ( p.x + p.y ) * p.x ); } float nN( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( nH( i ), nH( i + vec2( 1, 0 ) ), f.x ), mix( nH( i + vec2( 0, 1 ) ), nH( i + 1.0 ), f.x ), f.y ); } float nF( vec2 p ) { return nN( p ) * 0.5 + nN( p * 2.1 + 5.0 ) * 0.3 + nN( p * 4.3 + 9.0 ) * 0.2; }`;
/** the fog that stands in the arch: two sheets of slowly falling vapour. uK opacity, uGlow how brightly it lets the far light through */
function fogSheet(w: number, h: number, u: Record<string, THREE.IUniform>, back: number): THREE.Mesh {
  const m = new THREE.ShaderMaterial({ uniforms: { ...u, uBack: { value: back } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
    fragmentShader: `uniform float uT, uK, uGlow, uBack, uW, uH; uniform vec2 uHit; varying vec2 vUv; ${NOISE}
void main() { vec2 p = vec2( ( vUv.x - 0.5 ) * uW, vUv.y * uH ); vec2 q = p * vec2( 1.1, 0.55 ) + uBack * 7.0; float a = nF( q + vec2( 0.0, uT * 0.33 ) ), b = nF( q * 1.7 + vec2( a * 1.6 + uT * 0.05, uT * 0.22 ) + 11.0 ), c = nF( vec2( p.x * 5.0 + a * 2.0, p.y * 0.55 + uT * 0.6 ) );
  float d = smoothstep( 0.18, 0.82, a * 0.45 + b * 0.6 ), veil = 0.45 + 0.55 * d; float hit = uHit.y * smoothstep( 1.7, 0.0, abs( length( p - vec2( 0.0, 1.2 ) ) - uHit.x ) ); float foot = smoothstep( 1.2, 0.0, p.y );
  vec3 col = mix( vec3( 0.33, 0.37, 0.41 ), vec3( 0.92, 0.88, 0.80 ), pow( d, 1.6 ) ) * ( 0.5 + 0.75 * uGlow ) + vec3( 0.5, 0.46, 0.38 ) * pow( c, 3.0 ) * uGlow + hit * vec3( 0.6, 0.55, 0.45 );
  gl_FragColor = vec4( col, clamp( ( veil * mix( 0.80, 0.55, uBack ) + foot * 0.3 + hit * 0.4 ) * uK, 0.0, 0.97 ) ); }` });
  const g = new THREE.Shape(), a = w / 2, s = 3.1, r = ((h - s) ** 2 + a * a) / (2 * a), n = 14; g.moveTo(-a, 0); g.lineTo(a, 0); g.lineTo(a, s); for (let i = 1; i < n; i++) { const y = s + (h - s) * i / n; g.lineTo(Math.sqrt(r * r - (y - s) ** 2) - (r - a), y); } g.lineTo(0, h); for (let i = n - 1; i > 0; i--) { const y = s + (h - s) * i / n; g.lineTo(-(Math.sqrt(r * r - (y - s) ** 2) - (r - a)), y); } g.lineTo(-a, s); g.closePath();
  const geo = new THREE.ShapeGeometry(g); const p = geo.attributes.position, uv = geo.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h); const o = new THREE.Mesh(geo, m); o.renderOrder = 6; o.name = 'fogSheet'; o.userData.dynamic = true; return o;
}
/** the Vigil's flame: one camera-facing card, a pale tongue with a cold root */
function flame(u: Record<string, THREE.IUniform>): THREE.Mesh {
  const m = new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; vec4 c = modelViewMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ); vec3 up = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz ), rt = normalize( cross( up, - normalize( c.xyz ) ) ); c.xyz += rt * position.x + up * position.y - normalize( c.xyz ) * -0.10; gl_Position = projectionMatrix * c; }',
    fragmentShader: `uniform float uT, uLit; varying vec2 vUv; ${NOISE}
void main() { vec2 p = vec2( vUv.x * 2.0 - 1.0, vUv.y ); float sway = ( nN( vec2( uT * 1.7, 3.0 ) ) - 0.5 ) * 0.5 * p.y, n = nF( vec2( p.x * 2.2, p.y * 2.4 - uT * 2.3 ) ) - 0.5; p.x += sway + n * 0.55 * p.y; float y = clamp( ( p.y - 0.10 ) / ( 0.62 * ( 0.8 + 0.3 * nN( vec2( uT * 3.1, 9.0 ) ) ) * uLit + 1e-3 ), 0.0, 1.0 ), w = 0.34 * sqrt( y + 0.02 ) * pow( 1.0 - y, 0.75 ) * 1.6 * ( 0.5 + 0.5 * uLit ); float f = smoothstep( w, w * 0.25, abs( p.x ) ) * step( 0.10, p.y ) * smoothstep( 1.0, 0.7, y ); float core = smoothstep( w * 0.6, 0.0, abs( p.x ) ) * smoothstep( 0.0, 0.3, y ) * smoothstep( 1.0, 0.4, y );
  float halo = exp( - 7.0 * dot( vUv * 2.0 - vec2( 1.0, 0.62 ), vUv * 2.0 - vec2( 1.0, 0.62 ) ) ) * 0.16; vec3 c = vec3( 1.0, 0.78, 0.42 ) * f * 1.5 + vec3( 1.0, 0.92, 0.72 ) * core * 5.0 + vec3( 0.35, 0.5, 0.8 ) * f * smoothstep( 0.28, 0.0, y ) + vec3( 1.0, 0.82, 0.5 ) * halo; gl_FragColor = vec4( c * uLit, 1.0 ); }` });
  const o = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.74).translate(0, 0.25, 0), m); o.layers.set(3); o.layers.enable(0); o.frustumCulled = false; o.renderOrder = 8; o.userData.dynamic = true; o.name = 'flame'; return o;
}

export async function buildWorld(game: Game, pipe: PipelineApi | null, onProgress?: (k: number) => void): Promise<WorldApi> {
  const base = import.meta.env.BASE_URL, dir = base + 'models/world/'; const data = await (await fetch(dir + 'world.json')).json() as WorldData; onProgress?.(0.05);
  const ph = game.phys, tag = addColliders(ph, data.colliders); const root = new THREE.Group(); root.name = 'world'; game.scene.add(root); await MeshoptDecoder.ready; const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  let got = 0; const parts = await Promise.all(FILES.map(f => loader.loadAsync(dir + f + '.glb').then(g => { onProgress?.(0.05 + 0.75 * ++got / FILES.length); return g.scene; }))); const gateSrc = parts.pop()!;
  for (const p of parts) dress(p, root);
  const anchors = Object.fromEntries(Object.entries(data.anchors).map(([k, a]) => [k, { pos: new THREE.Vector3(a[0], a[1], a[2]), yaw: a[3] }])) as Record<AnchorId, Anchor>;
  worldU.uArena.value.set(data.arena[0], data.arena[1], data.arena[2]);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(11.6, 11.6).rotateX(-Math.PI / 2), waterMaterial()); water.position.set(25, -5.075, 28); water.receiveShadow = true; water.name = 'water'; water.updateMatrix(); water.matrixAutoUpdate = false; root.add(water);
  // ---- what no wall opening can show from here is not drawn; shadows keep it (layer 0 off, the static shadow layer stays on)
  const sets: Record<string, THREE.Object3D[]> = {}; for (const o of root.children) { const a = o.userData.area as string | undefined; if (a) (sets[a] ??= []).push(o); } (sets.Ci ??= []).push(water); const vis: Record<string, boolean> = {};
  const show = (k: string, on: boolean) => { if (vis[k] === on || !sets[k]) return; vis[k] = on; for (const o of sets[k]) if (on) o.layers.enable(0); else o.layers.disable(0); };
  const look = (c: THREE.Vector3, gateOpen: boolean) => {
    const { x, y, z } = c, wild = y > 13 || Math.abs(x) > 45 || z < -10 || z > 132, nave = x > 14.3 && x < 35.5 && z > 39.2 && z < 67.5 && y < 7, low = nave || (y < -0.6 && x > 16 && z > 18 && z < 40), gal = !nave && x > 4.8 && x < 16 && z > 56 && y > -0.5, up = z > 54 && !low && !gal;
    const south = z < 33.5 && y < 4, inN = nave && z < 55 && y < -1;
    show('Ai', wild || (!low && !gal && z < 56)); show('Bi', wild || (!low && !gal && (z < 50 || (gateOpen && z < 86)))); show('Ci', wild || low || (!up && !gal && (z > 17 || x > 9))); show('Di', wild || low || gal); show('Gi', wild || (!low && (z > 82 || y > 6.4)));
    show('E', wild || (nave && (z > 50 || y > -1)) || (!low && !south)); show('Fi', wild || (nave && y > -1) || (!low && (!south || gateOpen))); show('F', wild || !low || (nave && y > -1)); show('G', wild || !inN); show('belfry', wild || !inN); show('B', wild || !nave); show('C', wild || !south || z > 15); show('D', wild || !nave); show('A', wild || !nave);
  };
  // ---- gate: the beam is drawn up, then two heavy leaves swing toward the dead
  const G = { leafL: new THREE.Group(), leafR: new THREE.Group(), beam: new THREE.Group(), pull: new THREE.Group() }; const gp = dress(gateSrc, new THREE.Group(), true); for (const m of gp) G[m.userData.area as keyof typeof G].add(m); for (const g of Object.values(G)) { g.userData.dynamic = true; root.add(g); }
  G.leafL.position.set(-1.76, -2, 34.52); G.leafR.position.set(1.76, -2, 34.52); G.beam.position.set(0, -0.93, 34.76); G.pull.position.set(anchors.gateLever.pos.x, 0.62, 35.52);
  let gateT = 0, gateOn = false, slam = false; const setGate = (open: boolean) => { for (const c of tag.gate) ph.setEnabled(c, !open); for (const c of tag.gateLeaf) ph.setEnabled(c, open); }; setGate(false);
  const poseGate = () => { const lift = smooth(clamp01(gateT / 0.30)), k = clamp01((gateT - 0.30) / 0.70), sw = k * k * (3 - 2 * k) * (1 - 0.05 * Math.sin(k * Math.PI * 3) * (1 - k)), a = sw * 1.52; G.leafL.rotation.y = a; G.leafR.rotation.y = -a * smooth(clamp01(k * 1.06)); G.beam.position.y = -0.93 + lift * 1.62; G.beam.rotation.z = 0.035 * Math.sin(lift * Math.PI) + lift * 0.02; G.pull.position.y = 0.62 - 0.34 * Math.sin(clamp01(gateT / 0.12) * Math.PI / 2) * (1 - smooth(clamp01((gateT - 0.3) / 0.3))); };
  const gate = {
    isOpen: false,
    open(instant?: boolean) { if (gate.isOpen && !instant) return; gate.isOpen = true; if (instant) { gateT = 1; gateOn = false; setGate(true); poseGate(); return; } gateOn = true; slam = false; gateT = 0; game.bus.emit('gate', { id: 'shortcut', phase: 'start', pos: anchors.gate.pos }); },
    close() { gate.isOpen = false; gateOn = false; gateT = 0; setGate(false); poseGate(); },
  };
  // ---- fog in the arch
  const fu: Record<string, THREE.IUniform> = { uT: worldU.uT, uK: { value: 1 }, uGlow: { value: 1 }, uW: { value: 3.9 }, uH: { value: 5.5 }, uHit: { value: new THREE.Vector2(0, 0) } }; const fog = new THREE.Group(); fog.userData.dynamic = true; fog.position.set(0, 6, 87); const s0 = fogSheet(3.9, 5.5, fu, 0), s1 = fogSheet(3.9, 5.5, fu, 1); s0.position.z = -0.12; s1.position.z = 0.14; fog.add(s0, s1); root.add(fog); let fogK = 1, fogTo = 1;
  // ---- Vigil
  const lu: Record<string, THREE.IUniform> = { uT: worldU.uT, uLit: { value: 0 } }, fl = flame(lu); fl.position.set(anchors.vigil.pos.x, 1.60, anchors.vigil.pos.z); fl.visible = false; root.add(fl); let lamp: ReturnType<PipelineApi['light']> | null = null, litTo = 0;
  // ---- embers
  const em = worldU.uEmber.value; em.set(0, 0, 1, 0); let emTo = 0, emR = 0, emRate = 1; const arena = data.arena, glow: { l: ReturnType<PipelineApi['light']>; a: number }[] = [];
  const api: WorldApi = {
    root, anchors, gate,
    fogGate: { set(s) { fogTo = s === 'gone' ? 0 : 1; fu.uGlow.value = s === 'fight' ? 0.45 : 1; if (s === 'fight') (fu.uHit.value as THREE.Vector2).set(0, 1); if (s === 'closed') fogK = 1; for (const c of tag.fog) ph.setEnabled(c, s !== 'gone'); } },
    vigil: { light(on, instant) { litTo = on ? 1 : 0; if (instant) lu.uLit.value = litTo; fl.visible = on || lu.uLit.value > 0; if (on && !lamp && pipe) lamp = pipe.light({ pos: anchors.vigil.pos.clone().setY(1.95), color: 0xffe0a4, intensity: 16, radius: 10, flicker: 0.22 }); if (!on) { lamp?.free(); lamp = null; } } },
    arena: { center: new THREE.Vector3(arena[0], arena[1], arena[2]), radius: arena[3], setPhase(p, seconds = 2) {
      emTo = p === 2 ? 1 : 0; emR = p === 2 ? 23 : 0; emRate = 1 / Math.max(0.05, seconds); if (p === 0 || seconds <= 0) { em.x = emTo; em.y = emR; }
      if (p === 2 && !glow.length && pipe) for (const a of [0.7, 2.75, 4.3, 5.6]) glow.push({ a, l: pipe.light({ pos: new THREE.Vector3(arena[0] + Math.sin(a) * 13, arena[1] + 0.35, arena[2] + Math.cos(a) * 13), color: 0xff4a1c, intensity: 0, radius: 9, flicker: 0.35 }) }); if (p !== 2) { for (const g of glow) g.l.free(); glow.length = 0; }
    } },
    area(p): AreaInfo | null { for (const a of data.areas) if (p.x >= a.b[0] && p.x <= a.b[1] && p.y >= a.b[2] && p.y <= a.b[3] && p.z >= a.b[4] && p.z <= a.b[5]) return { id: a.id, name: a.name }; return null; },
    killY: data.killY,
    reset() { gate.close(); api.fogGate.set('closed'); api.arena.setPhase(0, 0); },
    update(dt) {
      worldU.uT.value += dt; const t = worldU.uT.value;
      if (gateOn) { gateT = Math.min(1, gateT + dt / 4.2); poseGate(); if (!slam && gateT > 0.93) { slam = true; game.bus.emit('shake', { amount: 0.35, pos: anchors.gate.pos }); } if (gateT > 0.72) setGate(true); if (gateT >= 1) { gateOn = false; game.bus.emit('gate', { id: 'shortcut', phase: 'end', pos: anchors.gate.pos }); } }
      if (fogK !== fogTo) fogK += Math.sign(fogTo - fogK) * Math.min(Math.abs(fogTo - fogK), dt / 2.4); fu.uK.value = fogK; fog.visible = fogK > 0.004; const hit = fu.uHit.value as THREE.Vector2; if (hit.y > 0) { hit.x += dt * 3.2; hit.y = Math.max(0, hit.y - dt * 0.6); }
      if (lu.uLit.value !== litTo) { lu.uLit.value += Math.sign(litTo - lu.uLit.value) * Math.min(Math.abs(litTo - lu.uLit.value), dt / 0.9); fl.visible = lu.uLit.value > 0; }
      if (em.x !== emTo || em.y !== emR) { em.x += Math.sign(emTo - em.x) * Math.min(Math.abs(emTo - em.x), dt * emRate); em.y += Math.sign(emR - em.y) * Math.min(Math.abs(emR - em.y), dt * emRate * 23); } em.z = 0.86 + 0.14 * Math.sin(t * 1.7) * Math.sin(t * 0.63 + 1.0); for (const g of glow) g.l.intensity = em.x * 5.5 * (0.8 + 0.2 * Math.sin(t * 2.3 + g.a * 9));
    },
  };
  const before = game.scene.onBeforeRender; const eye = new THREE.Vector3(); game.scene.onBeforeRender = (r, sc, c, g, m, o) => { before.call(game.scene, r, sc, c, g, m, o); if ((c as THREE.PerspectiveCamera).isPerspectiveCamera) look(eye.setFromMatrixPosition(c.matrixWorld), gate.isOpen); };
  poseGate(); await texturesReady(); onProgress?.(1); return api;
}
