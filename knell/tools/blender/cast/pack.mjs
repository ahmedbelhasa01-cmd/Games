// Quantise and meshopt-compress a GLB written by common.py (textures are already WebP).
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'; import { meshopt } from '@gltf-transform/functions'; import { MeshoptEncoder } from 'meshoptimizer';
await MeshoptEncoder.ready; const f = process.argv[2]; const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const d = await io.read(f); await d.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 14 })); await io.write(f, d);
