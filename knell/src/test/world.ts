// Dev-only: the level's geometry without the render pipeline, under a magenta sky, for leak checks and quick looks. window.V.from(pos, to, fov) -> png; V.stats() -> cost per area.
import * as THREE from 'three';
import { Physics } from '../world/physics';
import { buildWorld } from '../world/level';
const q = new URLSearchParams(location.search), W = +(q.get('w') ?? 960), H = +(q.get('h') ?? 540); const scene = new THREE.Scene(); scene.background = new THREE.Color(0xff00ff);
const game = { scene, phys: await Physics.create(), bus: { emit() {} } } as any; const w = await buildWorld(game, null); const R = new THREE.WebGLRenderer({ preserveDrawingBuffer: true, antialias: true }); R.setSize(W, H); R.outputColorSpace = THREE.LinearSRGBColorSpace; document.body.append(R.domElement);
const mat = (side: THREE.Side, alpha?: THREE.Texture) => new THREE.ShaderMaterial({ side, uniforms: { t: { value: alpha ?? null } }, vertexShader: 'attribute vec4 aData; varying vec4 d; varying vec3 n; varying vec2 u; void main() { d = aData; n = normalize( mat3( modelMatrix ) * normal ); u = uv * 32.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
  fragmentShader: `varying vec4 d; varying vec3 n; varying vec2 u; uniform sampler2D t; void main() { ${alpha ? 'if ( texture2D( t, u ).a < 0.42 ) discard;' : ''} float l = 0.42 + 0.3 * n.y + 0.28 * dot( n, normalize( vec3( 0.6, 0.2, -0.5 ) ) ); gl_FragColor = vec4( vec3( l * mix( 0.8, 1.05, d.z ) * d.x * mix( 0.45, 1.0, d.w ) ), 1.0 ); }` });
const plain = mat(THREE.FrontSide), dark = new THREE.MeshBasicMaterial({ color: 0x101418 });
w.root.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh) return; const n = (m.material as THREE.Material).name; if (m.name === 'fogSheet' || m.name === 'flame') m.visible = false; else if (n === 'world:core' || n === 'world:water') m.material = dark; else if (n.startsWith('world:weed')) m.material = mat(THREE.DoubleSide, (new THREE.TextureLoader()).load('/tex/world/weed_c.webp', t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; })); else if (m.geometry.attributes.aData) m.material = plain; });
const cam = new THREE.PerspectiveCamera(52, W / H, 0.05, 900);
(window as any).V = { THREE, w, from(p: number[], t: number[], f = 52) { cam.fov = f; cam.position.fromArray(p); cam.lookAt(t[0], t[1], t[2]); cam.updateProjectionMatrix(); R.render(scene, cam); return R.domElement.toDataURL('image/png'); }, info: () => [R.info.render.calls, R.info.render.triangles],
  stats() { const s: Record<string, [number, number]> = {}; w.root.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh || !m.name.includes('|')) return; const a = m.name.split('|')[0]; (s[a] ??= [0, 0])[0]++; s[a][1] += m.geometry.index!.count / 3; }); return s; } };
document.title = 'ready';
