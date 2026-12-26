"""Bakes ambient occlusion into the vertices with Cycles, cuts the world into frustum-cullable chunks and writes raw GLBs; pack.mjs compresses them."""
import json, struct, os, time, math, numpy as np
from geo import nrm
from dims import D
UVS = 32.0; UVO = 1.0                                                              # uv stored as (uv + 1) / 32 in 16 bits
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
WUV = ('silt', 'cliff', 'ember')                                                            # these take world-space UVs in the shader
CHUNK = dict(B=30)
def local_floor(area, x, y, z, H, hA, fstair):
    from dims import hB
    if area == 'A': return np.where(z > 7, -.1, hA(x, z)) * 0
    if area == 'B': return np.where(z < 34.7, hB(np.clip(x, -11, 11), np.clip(z, 7, 34)), -2.0)
    if area == 'C': return np.where(x < 16, np.minimum(-2, -2 - (x - 11.5) / 4.5 * 3), -5.0)
    if area == 'D': return np.where((x < 17.95) & (z > 54.4) & (y > np.minimum(0, -5 + (z - 54.4) / 8.6 * 5) - .15), np.minimum(0, -5 + (z - 54.4) / 8.6 * 5), -5.0)
    if area == 'E': return np.where(y > -.2, 0.0, H(x, z))
    if area == 'F': return np.where((np.abs(x) < 5.4) & (y > fstair(z) - .3), fstair(z), H(x, z))
    if area in ('G', 'belfry'): return np.where(y > 5, 5.9, H(x, z))
    return H(x, z)
def clean(p, name):
    """(P,N,U,C,F) without zero-area triangles, unused vertices or unusable normals; a zero normal turns into NaN on the GPU and shows as a black disc"""
    P, N, U, C, F = p; g = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]); a = np.linalg.norm(g, axis=1); F = F[a > 2e-8]; g = g[a > 2e-8]; u, i = np.unique(F, return_inverse=True); F = i.reshape(-1, 3); P, N, U, C = P[u], N[u].copy(), U[u], C[u]
    acc = np.zeros_like(P); [np.add.at(acc, F[:, k], g) for k in range(3)]; ln = np.linalg.norm(N, axis=1); bad = ~np.isfinite(N).all(1) | (ln < .5); N[bad] = acc[bad]; ln = np.linalg.norm(N, axis=1); z = ~(ln > 1e-12); N[z] = [0, 1, 0]; N = N / np.linalg.norm(N, axis=1, keepdims=True)
    assert np.isfinite(P).all() and np.isfinite(U).all() and np.isfinite(C).all(), name; assert np.isfinite(N).all() and np.abs(np.linalg.norm(N, axis=1) - 1).max() < 1e-6, name; return P, N, U, C, F
# room sets: what lies inside these boxes is exported apart (area name + i), so level.ts can drop it when no wall opening shows it
WD = D['wall'] - .22
ROOM = dict(A=(-5.2, 5.2, -8.75, 6.0, -2, 8.0), B=(-11.8, 11.8, 7.05, 33.95, -4, .9), C=(15.2, 34.8, 18.2, 37.12, -7, .5), D=(15.5 - WD, 34.5 + WD, 40 - WD, 66 + WD, -7, 6.15))      # out to a hand's breadth inside the outer face, so that reveals stay with the room
def rooms(keys, parts):
    K, Q = [], []
    for (area, mat), p in zip(keys, parts):
        P, N, U, C, F = p; b = ROOM.get(area)
        if area == 'G' and mat in ('flag', 'ember'): K.append(('Gi', mat)); Q.append(p); continue
        if area == 'F':                                                                # the lower stair hides behind the gate wall until one is through
            i = P[F].mean(1)[:, 2] < 78
            for f, nm in ((F[i], 'Fi'), (F[~i], 'F')):
                if len(f): u, v = np.unique(f, return_inverse=True); K.append((nm, mat)); Q.append((P[u], N[u], U[u], C[u], v.reshape(-1, 3)))
            continue
        if b is None: K.append((area, mat)); Q.append(p); continue
        c = P[F].mean(1); i = (c[:, 0] > b[0]) & (c[:, 0] < b[1]) & (c[:, 2] > b[2]) & (c[:, 2] < b[3]) & (c[:, 1] > b[4]) & (c[:, 1] < b[5])
        for f, nm in ((F[i], area + 'i'), (F[~i], area)):
            if len(f): u, v = np.unique(f, return_inverse=True); K.append((nm, mat)); Q.append((P[u], N[u], U[u], C[u], v.reshape(-1, 3)))
    return K, Q
def finish(W, sel, raw, out, H, hA, fstair, extra):
    keys = [k for k in W.b if k[1] != 'core']; cores = [(k[0], clean(W.b[k].get(), k)) for k in W.b if k[1] == 'core']; keys, parts = rooms(keys, [clean(W.b[k].get(), k) for k in keys]); off = np.cumsum([0] + [len(p[0]) for p in parts]); P = np.concatenate([p[0] for p in parts]); N = np.concatenate([p[1] for p in parts]); F = np.concatenate([p[4] + o for p, o in zip(parts, off)]); tot = {}
    for k, p in zip(keys, parts): tot[k[0]] = tot.get(k[0], 0) + len(p[4]); 
    print('tris per area', tot, 'total', len(F)); bymat = {}
    for k, p in zip(keys, parts): bymat[k[1]] = bymat.get(k[1], 0) + len(p[4])
    print('tris per material', bymat); assert np.isfinite(P).all() and np.isfinite(N).all()
    print('core tris', sum(len(c[4]) for _, c in cores))
    ao = np.ones(len(P)) if os.environ.get('NOAO') else bake_ao(P, N, F, [(c[0], c[4]) for _, c in cores], 2.4, int(os.environ.get('SPP', 24)))
    # corners buried inside a neighbour come out black and would bleed across the visible part of their triangle: take the mean of what is open around them
    dark = (ao < .06) & (np.concatenate([p[3][:, 1] for p in parts]) > .85); known = ~dark
    for _ in range(5):
        s_ = np.zeros(len(P)); c_ = np.zeros(len(P))
        for a, b in ((0, 1), (1, 2), (2, 0), (1, 0), (2, 1), (0, 2)): k = known[F[:, b]]; np.add.at(s_, F[k, a], ao[F[k, b]]); np.add.at(c_, F[k, a], 1)
        fix = dark & ~known & (c_ > 0); ao[fix] = s_[fix] / c_[fix]; known = known | fix
    ao[~known] = .55; ao = np.clip(ao, 0, 1) ** .8
    files = {}; 
    for i, (k, p) in enumerate(zip(keys, parts)):
        name, mat = k; area = name if name in ('far', 'belfry') else name[0]; g = files.setdefault('far' if area in ('far', 'T') else 'belfry' if area == 'belfry' else area, Glb()); a = ao[off[i]:off[i + 1]]; fl = local_floor(area, p[0][:, 0], p[0][:, 1], p[0][:, 2], H, hA, fstair); C = np.stack([a, np.clip((p[0][:, 1] - fl) / 2.55, 0, 1), p[3][:, 0], p[3][:, 1]], -1); U = p[2] * (0 if mat in WUV else 1)
        for j, (u, f) in enumerate(chunk(p[0], p[4], CHUNK.get(name[0], 0) if name not in ('belfry', 'far') else 0)):
            uu = U[u]; uu = uu - np.floor(uu.min(0)) if uu.min() < -UVO or uu.max() > UVS - UVO - .01 else uu; assert mat in WUV or (uu.min() >= -UVO and uu.max() <= UVS - UVO + .5), (k, uu.min(), uu.max()); g.mesh(f'{name}|{mat}|{j}', mat, p[0][u], f, p[1][u], None if mat in WUV else (uu + UVO) / UVS, C[u])
    for area, c in cores: g = files.setdefault('far' if area in ('far', 'T') else area, Glb()); [g.mesh(f'{area}c|core|{j}', 'core', c[0][u], f) for j, (u, f) in enumerate(chunk(c[0], c[4], CHUNK.get(area, 0)))]
    np.savez(f'{raw}/geo.npz', P=P.astype(np.float32), F=F, part=np.repeat(np.arange(len(parts)), [len(p[4]) for p in parts]), names=np.array(['|'.join(k) for k in keys]), CP=np.concatenate([c[0] for _, c in cores]).astype(np.float32), CF=np.concatenate([c[4] + o for (_, c), o in zip(cores, np.cumsum([0] + [len(c[0]) for _, c in cores]))]))
    args = []; names = []
    for n, g in files.items(): s = g.write(f'{raw}/{n}.glb'); args += [f'{raw}/{n}.glb', f'{out}/{n}.glb']; names.append(n)
    import subprocess; print(subprocess.run(['node', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'pack.mjs')] + args, capture_output=True, text=True)); json.dump({**extra, 'files': sorted(names)}, open(f'{raw}/extra.json', 'w'))
