"""Bakes ambient occlusion into the vertices with Cycles, cuts the world into frustum-cullable chunks and writes raw GLBs; pack.mjs compresses them."""
import json, struct, os, time, math, numpy as np
from geo import nrm
UVS = 8.0; UVO = 2.0                                                               # uv stored as (uv + 2) / 8 in 16 bits
def bake_ao(P, N, F, occ, dist=2.2, samples=24, threads=2):
    """per-vertex occlusion 0..1. occ: list of (P, F) that only block"""
    import bpy
    bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = samples; sc.cycles.use_denoising = False; sc.render.threads_mode = 'FIXED'; sc.render.threads = threads; w = bpy.data.worlds.new('w'); sc.world = w; w.light_settings.distance = dist; sc.cycles.use_auto_tile = False
    def mk(name, P, F):
        me = bpy.data.meshes.new(name); me.vertices.add(len(P)); me.vertices.foreach_set('co', np.asarray(P, np.float32).ravel()); me.loops.add(len(F) * 3); me.loops.foreach_set('vertex_index', np.asarray(F, np.int32).ravel()); me.polygons.add(len(F)); me.polygons.foreach_set('loop_start', np.arange(len(F), dtype=np.int32) * 3); me.polygons.foreach_set('use_smooth', np.ones(len(F), bool)); me.update(calc_edges=True); o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); return o
    o = mk('bake', P, F); o.data.normals_split_custom_set_from_vertices(np.asarray(N, np.float32)); m = bpy.data.materials.new('m'); o.data.materials.append(m); a = o.data.color_attributes.new('ao', 'FLOAT_COLOR', 'POINT'); o.data.color_attributes.active_color = a; o.data.attributes.active_color = a
    for i, (p, f) in enumerate(occ):
        if len(p): q = mk(f'occ{i}', p, f); q.data.materials.append(m)
    bpy.context.view_layer.objects.active = o; o.select_set(True); t = time.time(); bpy.ops.object.bake(type='AO', target='VERTEX_COLORS'); v = np.zeros(len(P) * 4, np.float32); a.data.foreach_get('color', v); v = v.reshape(-1, 4)[:, 0]; print(f'ao: {len(P)} verts {len(F)} tris in {time.time() - t:.1f}s mean {v.mean():.2f}'); return np.clip(v, 0, 1)
class Glb:
    def __init__(s): s.bin = bytearray(); s.j = dict(asset=dict(version='2.0', generator='saltreach'), scene=0, scenes=[dict(nodes=[])], nodes=[], meshes=[], accessors=[], bufferViews=[], materials=[], buffers=[]); s.m = {}
    def acc(s, a, ct, ty, tgt=34962, norm=False, mm=False):
        while len(s.bin) % 4: s.bin.append(0)
        b = a.tobytes(); s.j['bufferViews'].append(dict(buffer=0, byteOffset=len(s.bin), byteLength=len(b), target=tgt)); s.bin += b; d = dict(bufferView=len(s.j['bufferViews']) - 1, componentType=ct, count=len(a) if a.ndim > 1 or ty == 'SCALAR' else len(a), type=ty)
        if norm: d['normalized'] = True
        if mm: d['min'] = [float(v) for v in a.min(0)]; d['max'] = [float(v) for v in a.max(0)]
        s.j['accessors'].append(d); return len(s.j['accessors']) - 1
    def mesh(s, name, mat, P, F, N=None, U=None, C=None):
        at = dict(POSITION=s.acc(P.astype(np.float32), 5126, 'VEC3', mm=True))
        if N is not None: at['NORMAL'] = s.acc(N.astype(np.float32), 5126, 'VEC3')
        if U is not None: at['TEXCOORD_0'] = s.acc(U.astype(np.float32), 5126, 'VEC2')
        if C is not None: at['COLOR_0'] = s.acc((np.clip(C, 0, 1) * 255 + .5).astype(np.uint8), 5121, 'VEC4', norm=True)
        if mat not in s.m: s.m[mat] = len(s.j['materials']); s.j['materials'].append(dict(name=mat))
        s.j['meshes'].append(dict(name=name, primitives=[dict(attributes=at, indices=s.acc(F.astype(np.uint32).ravel(), 5125, 'SCALAR', 34963), material=s.m[mat])])); s.j['nodes'].append(dict(name=name, mesh=len(s.j['meshes']) - 1)); s.j['scenes'][0]['nodes'].append(len(s.j['nodes']) - 1)
    def write(s, path):
        while len(s.bin) % 4: s.bin.append(0)
        s.j['buffers'] = [dict(byteLength=len(s.bin))]; j = json.dumps(s.j, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4); os.makedirs(os.path.dirname(path), exist_ok=True); open(path, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(s.bin)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(s.bin), 0x004E4942) + bytes(s.bin)); return os.path.getsize(path)
def chunk(P, F, size):
    """split triangles by the cell their centre falls in"""
    if not size: return [(np.arange(len(P)), F)]
    c = P[F].mean(1); k = np.floor(c[:, 0] / size).astype(int) * 100003 + np.floor((c[:, 2] + 9) / size).astype(int); out = []
    for q in np.unique(k): f = F[k == q]; u, inv = np.unique(f, return_inverse=True); out.append((u, inv.reshape(-1, 3)))
    return out
def merge_small(cs, least):
    cs = sorted(cs, key=lambda c: -len(c[1])); return cs
