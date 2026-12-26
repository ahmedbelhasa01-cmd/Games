# Shared kit for the cast: noise, mesh building, UV-space baking, texture painting and a GLB writer that binds
# everything to the game's own rest skeleton (public/anim/anims.json). Run scripts with the Blender python: python -I player.py
import bpy, bmesh, os, sys, json, math, struct, io, time, subprocess
import numpy as np
from mathutils import Vector, Matrix, Quaternion
from PIL import Image
from scipy import ndimage as ndi
HERE = os.path.dirname(os.path.abspath(__file__)); REPO = os.path.abspath(HERE + '/../../..'); TMP = os.environ.get('CAST_TMP', '/tmp/knell-cast'); os.makedirs(TMP, exist_ok=True)
Q = '/home/user/mesh2motion/mesh2motion-assets/CC0-packs/Quaternius/Modular Character Outfits - Fantasy[Standard]/Exports/glTF (Godot-Unreal)/'
_t0 = time.time()
def log(*a): print(f'[{time.time() - _t0:6.1f}s]', *a, flush=True)
F32 = np.float32

# ------------------------------------------------------------------ noise (all take (N,3) float arrays, metres)
def _hash(ix, iy, iz, seed):
    h = (ix.astype(np.uint32) * np.uint32(374761393)) ^ (iy.astype(np.uint32) * np.uint32(668265263)) ^ (iz.astype(np.uint32) * np.uint32(2147483647 - 58)) ^ np.uint32((seed * 1274126177) & 0xffffffff)
    h = (h ^ (h >> np.uint32(13))) * np.uint32(1274126177); h ^= h >> np.uint32(16); h = h * np.uint32(2246822519); return h ^ (h >> np.uint32(13))
def noise(p, f=1.0, seed=0):
    """value noise with quintic fade, -1..1"""
    with np.errstate(over='ignore'):
        q = np.asarray(p, F32) * np.asarray(f, F32) + F32(1000.5) ; i = np.floor(q).astype(np.int32); u = (q - i).astype(F32); u = u * u * u * (u * (u * 6 - 15) + 10); r = np.zeros(len(q), F32)
        for a in (0, 1):
            wx = u[:, 0] if a else 1 - u[:, 0]
            for b in (0, 1):
                wy = wx * (u[:, 1] if b else 1 - u[:, 1])
                for c in (0, 1): r += wy * (u[:, 2] if c else 1 - u[:, 2]) * (_hash(i[:, 0] + a, i[:, 1] + b, i[:, 2] + c, seed) * F32(1 / 2147483648.0) - 1)
    return r
def fbm(p, f=1.0, oct=4, seed=0, gain=0.5, lac=2.03):
    r = 0; a = 1.0; t = 0
    for o in range(oct): r = r + a * noise(p, np.asarray(f) * lac ** o, seed + o * 17); t += a; a *= gain
    return r / t
def ridge(p, f=1.0, oct=4, seed=0): # sharp creases, 0..1
    r = 0; a = 1.0; t = 0
    for o in range(oct): r = r + a * (1 - np.abs(noise(p, f * 2.03 ** o, seed + o * 17))); t += a; a *= 0.5
    return r / t
def warp(p, f, amp, seed=0): return p + amp * np.stack([noise(p, f, seed), noise(p, f, seed + 101), noise(p, f, seed + 202)], 1)
def worley(p, f=1.0, seed=0, jitter=0.9):
    """distance to nearest and second nearest feature point (cell units), and a random id 0..1 of the nearest"""
    with np.errstate(over='ignore'):
        q = np.asarray(p, F32) * F32(f) + F32(500.5); i = np.floor(q).astype(np.int32); u = q - i; d1 = np.full(len(q), 9.0, F32); d2 = d1.copy(); idd = np.zeros(len(q), F32)
        for a in (-1, 0, 1):
            for b in (-1, 0, 1):
                for c in (-1, 0, 1):
                    h = _hash(i[:, 0] + a, i[:, 1] + b, i[:, 2] + c, seed); k = F32(jitter / 1024.0); ox = (h & 1023) * k; oy = ((h >> 10) & 1023) * k; oz = ((h >> 20) & 1023) * k
                    d = (a + ox - u[:, 0]) ** 2 + (b + oy - u[:, 1]) ** 2 + (c + oz - u[:, 2]) ** 2; near = d < d1; d2 = np.where(near, d1, np.minimum(d2, d)); idd = np.where(near, ((h * np.uint32(2654435761)) >> np.uint32(12)).astype(F32) / 1048576.0, idd); d1 = np.where(near, d, d1)
    return np.sqrt(d1), np.sqrt(d2), idd
def sstep(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def mix(a, b, t):
    if np.ndim(a) > 1 or np.ndim(b) > 1 or (np.ndim(b) == 1 and np.ndim(t) == 1 and len(b) == 3 != len(t)) : t = np.asarray(t)[..., None]
    return a + (np.asarray(b, F32) - a) * t
def srgb(h): # '#rrggbb' -> linear rgb
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]); return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4).astype(F32)
def to_srgb(c): c = np.clip(c, 0, 1); return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(np.maximum(c, 1e-9), 1 / 2.4) - 0.055)

# ------------------------------------------------------------------ skeleton (glTF space: Y up, +Z forward)
_an = json.load(open(REPO + '/public/anim/anims.json')); BONES = _an['bones']; PARENT = _an['parent']; REST_T = np.array(_an['restT'], float); REST_R = np.array(_an['restR'], float); BI = {n: i for i, n in enumerate(BONES)}
GL2BL = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], float); BL2GL = GL2BL.T
def qmat(q): x, y, z, w = q; return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
def rest(tweak=None):
    """bind-pose world matrices in glTF space; tweak(name, t) -> t may change proportions like Animator's tweak"""
    M = []
    for i, n in enumerate(BONES):
        t = REST_T[i].copy(); t = tweak(n, t) if tweak else t; m = np.eye(4); m[:3, :3] = qmat(REST_R[i]); m[:3, 3] = t; M.append(m if PARENT[i] < 0 else M[PARENT[i]] @ m)
    return np.array(M)
REST = rest(); JP = REST[:, :3, 3] @ GL2BL.T  # joint positions in Blender space
def joint(n): return JP[BI[n]].copy()

# ------------------------------------------------------------------ Blender helpers
def reset(): bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.device = 'CPU'; s.render.threads_mode = 'FIXED'; s.render.threads = int(os.environ.get('CAST_THREADS', '2')); return s
def select(objs, active=None):
    for o in bpy.data.objects: o.select_set(False)
    for o in objs: o.hide_set(False); o.select_set(True)
    bpy.context.view_layer.objects.active = active or objs[0]
def obj_from(name, V, F, uv=None, mat=None):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(map(float, v)) for v in V], [], [tuple(int(i) for i in f) for f in F]); me.update(); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    if uv is not None: l = me.uv_layers.new(name='UVMap'); l.data.foreach_set('uv', np.asarray(uv, F32).ravel())
    if mat is not None: set_mat(o, mat)
    return o
def set_mat(o, mat):
    """face attribute 'mid' = material id used by the painters"""
    me = o.data; a = me.attributes.get('mid') or me.attributes.new('mid', 'FLOAT', 'FACE'); a.data.foreach_set('value', np.broadcast_to(np.asarray(mat, F32), (len(me.polygons),)).astype(F32).copy())
def get_mat(o): a = o.data.attributes['mid']; r = np.zeros(len(a.data), F32); a.data.foreach_get('value', r); return r
def verts(o): r = np.zeros(len(o.data.vertices) * 3, F32); o.data.vertices.foreach_get('co', r); return r.reshape(-1, 3).astype(float)
def set_verts(o, V): o.data.vertices.foreach_set('co', np.asarray(V, F32).ravel()); o.data.update()
def vnormals(o): r = np.zeros(len(o.data.vertices) * 3, F32); o.data.vertex_normals.foreach_get('vector', r); return r.reshape(-1, 3).astype(float)
def vattr(o, name, vals, typ='FLOAT'):
    a = o.data.attributes.get(name) or o.data.attributes.new(name, typ, 'POINT'); a.data.foreach_set('value' if typ == 'FLOAT' else 'vector', np.asarray(vals, F32).ravel())
def get_vattr(o, name, typ='FLOAT'): a = o.data.attributes[name]; r = np.zeros(len(a.data) * (1 if typ == 'FLOAT' else 3), F32); a.data.foreach_get('value' if typ == 'FLOAT' else 'vector', r); return r if typ == 'FLOAT' else r.reshape(-1, 3)
def modify(o, typ, **kw):
    m = o.modifiers.new('m', typ); [setattr(m, k, v) for k, v in kw.items()]; select([o]); bpy.ops.object.modifier_apply(modifier=m.name); return o
def duplicate(o, name=None): c = o.copy(); c.data = o.data.copy(); bpy.context.scene.collection.objects.link(c); c.name = name or o.name + '_c'; return c
def join(objs, name='joined'):
    select(objs); bpy.ops.object.join(); o = bpy.context.view_layer.objects.active; o.name = name; return o
def delete(*objs):
    for o in objs: bpy.data.objects.remove(o)
def smooth(o, angle=None):
    me = o.data; me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool))
    if angle is not None: me.set_sharp_from_angle(angle=math.radians(angle))
    me.update()
def cleanup(o, dist=1e-5):
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=dist); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free(); o.data.update()
def tris(o): return sum(p.loop_total - 2 for p in o.data.polygons)

# ------------------------------------------------------------------ parametric geometry
def loft(rings, closed=True, cap0=False, cap1=False, uvscale=1.0, u0=0.0):
    """rings: (R, C, 3). returns V, F, UV(per corner, metres): u along the loft, v around it"""
    rings = np.asarray(rings, float); R, C, _ = rings.shape; V = rings.reshape(-1, 3); F = []; uv = []
    cen = rings.mean(1); L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(rings, axis=0), axis=2).mean(1))]); nx = np.roll(rings, -1, 1); per = np.linalg.norm(nx - rings, axis=2); per = per if closed else per[:, :-1]; per = per.max(0); W = np.concatenate([[0], np.cumsum(per)])
    for r in range(R - 1):
        for c in range(C if closed else C - 1):
            d = (c + 1) % C; F.append((r * C + c, r * C + d, (r + 1) * C + d, (r + 1) * C + c)); uv += [(L[r], W[c]), (L[r], W[c + 1]), (L[r + 1], W[c + 1]), (L[r + 1], W[c])]
    for k, on in ((0, cap0), (R - 1, cap1)):
        if not on: continue
        idx = [k * C + c for c in range(C)]; idx = idx if k else idx[::-1]; ce = rings[k].mean(0); a = rings[k][C // 4] - ce; b = rings[k][0] - ce; b = b / (np.linalg.norm(b) + 1e-9); a = a - b * (a @ b); a = a / (np.linalg.norm(a) + 1e-9); F.append(tuple(idx)); off = (L[-1] + 0.03 + 0.1 * (k > 0), 0.0); uv += [((V[i] - ce) @ a + off[0], (V[i] - ce) @ b + off[1]) for i in idx]
    return V, F, np.array(uv) * uvscale + np.array([u0, 0])
def tube(path, radius, seg=8, aspect=1.0, up=None, cap=True, twist=0.0):
    """round or flat tube along a polyline with parallel-transported frames"""
    P = np.asarray(path, float); n = len(P); T = np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1)[:, None] + 1e-12; r = np.broadcast_to(np.asarray(radius, float), (n,)); u = np.array(up if up is not None else ([0, 0, 1] if abs(T[0][2]) < 0.9 else [1, 0, 0]), float); rings = []
    for i in range(n):
        u = u - T[i] * (u @ T[i]); u /= np.linalg.norm(u) + 1e-12; w = np.cross(T[i], u); a = np.arange(seg) / seg * 2 * math.pi + twist * i; rings.append(P[i] + r[i] * (np.cos(a)[:, None] * u * aspect + np.sin(a)[:, None] * w))
    return loft(rings, True, cap, cap)
def merge(parts):
    """[(V,F,UV,mat)] -> one V,F,UV,mat with UV islands shelved apart in metres"""
    V = []; F = []; U = []; M = []; o = 0
    for v, f, u, m in parts: V.append(v); F += [tuple(i + o for i in q) for q in f]; U.append(u); M += [m] * len(f); o += len(v)
    return np.concatenate(V), F, np.concatenate(U), M

# ------------------------------------------------------------------ UV packing
def pack_uv(o, margin=0.004, rotate=True, w=1, h=1):
    """scale islands to equal texel density and pack them into a w:h texture"""
    select([o]); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.context.scene.tool_settings.use_uv_select_sync = True; bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.object.mode_set(mode='OBJECT')
    # pack in a stretched space so that non-square textures keep square texels
    if w != h: uv_scale(o, 1.0, w / h)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(rotate=rotate, margin_method='FRACTION', margin=margin, shape_method='CONCAVE'); bpy.ops.object.mode_set(mode='OBJECT')
def uv_get(o): l = o.data.uv_layers.active.data; r = np.zeros(len(l) * 2, F32); l.foreach_get('uv', r); return r.reshape(-1, 2)
def uv_set(o, u): o.data.uv_layers.active.data.foreach_set('uv', np.asarray(u, F32).ravel()); o.data.update()
def uv_scale(o, a, b): u = uv_get(o); uv_set(o, u * [a, b])
def shelf(o, w, h, pad=6):
    """deterministic shelf packer for islands authored in metres (long weapon strips): keeps the long side horizontal. returns texels per metre"""
    me = o.data; bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table(); uvl = bm.loops.layers.uv.active; seen = np.zeros(len(bm.faces), bool); isl = []
    for f in bm.faces:
        if seen[f.index]: continue
        st = [f]; seen[f.index] = True; g = []
        while st:
            x = st.pop(); g.append(x)
            for l in x.loops:
                for k in l.edge.link_loops:
                    if k is l or seen[k.face.index]: continue
                    a, b = l[uvl].uv, l.link_loop_next[uvl].uv; c, d = k[uvl].uv, k.link_loop_next[uvl].uv
                    if ((a - d).length < 1e-6 and (b - c).length < 1e-6) or ((a - c).length < 1e-6 and (b - d).length < 1e-6): seen[k.face.index] = True; st.append(k.face)
        L = [l for x in g for l in x.loops]; U = np.array([l[uvl].uv[:] for l in L]); mn = U.min(0); sz = U.max(0) - mn
        if sz[1] > sz[0]: U = U[:, ::-1] * [1, -1]; mn = U.min(0); sz = U.max(0) - mn
        isl.append((L, U - mn, sz))
    isl.sort(key=lambda i: (-i[2][1], -i[2][0]))
    def attempt(d):
        rows = []; place = []; y = 0
        for L, U, sz in isl:
            a, b = sz[0] * d + pad, sz[1] * d + pad
            if a > w: return None
            for r in rows:
                if r[0] + a <= w and b <= r[2] + 0.5: place.append((r[0], r[1])); r[0] += a; break
            else:
                if y + b > h: return None
                rows.append([a, y, b]); place.append((0, y)); y += b
        return place
    lo, hi = 10.0, 20000.0
    for _ in range(40):
        m = (lo + hi) / 2
        if attempt(m): lo = m
        else: hi = m
    pl = attempt(lo)
    for (L, U, sz), (x, y) in zip(isl, pl):
        for l, u in zip(L, U): l[uvl].uv = ((u[0] * lo + x + pad / 2) / w, (u[1] * lo + y + pad / 2) / h)
    bm.to_mesh(me); bm.free(); me.update(); return lo

# ------------------------------------------------------------------ baking (Cycles, CPU) into numpy arrays, row 0 = bottom
def _image(w, h): im = bpy.data.images.new('bake', w, h, alpha=True, float_buffer=True, is_data=True); return im
def _bake(o, w, h, typ, build, samples=1, margin=8, high=None, extr=0.01, dist=0.02):
    im = _image(w, h); m = bpy.data.materials.new('bake'); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); out = nt.nodes.new('ShaderNodeOutputMaterial'); tex = nt.nodes.new('ShaderNodeTexImage'); tex.image = im; nt.nodes.active = tex; tex.select = True; build(nt, out)
    old = [s.material for s in o.material_slots]; keep = np.zeros(len(o.data.polygons), np.int32); o.data.polygons.foreach_get('material_index', keep); o.data.materials.clear(); o.data.materials.append(m); o.data.polygons.foreach_set('material_index', np.zeros_like(keep))
    sc = bpy.context.scene; sc.cycles.samples = samples; sc.cycles.use_denoising = False; b = sc.render.bake; b.margin = margin; b.margin_type = 'EXTEND'; b.use_clear = True
    if high: select(list(high) + [o], o); b.use_selected_to_active = True; b.cage_extrusion = extr; b.max_ray_distance = dist
    else: select([o]); b.use_selected_to_active = False
    bpy.ops.object.bake(type=typ, margin=margin, use_clear=True, use_selected_to_active=bool(high), cage_extrusion=extr, max_ray_distance=dist, normal_space='TANGENT')
    a = np.zeros(w * h * 4, F32); im.pixels.foreach_get(a); bpy.data.images.remove(im); o.data.materials.clear(); [o.data.materials.append(x) for x in old]; o.data.polygons.foreach_set('material_index', keep); bpy.data.materials.remove(m); return a.reshape(h, w, 4)
def bake_attr(o, w, h, name, margin=8):
    def b(nt, out): e = nt.nodes.new('ShaderNodeEmission'); a = nt.nodes.new('ShaderNodeAttribute'); a.attribute_name = name; nt.links.new(a.outputs['Vector'], e.inputs['Color']); nt.links.new(e.outputs[0], out.inputs[0])
    return _bake(o, w, h, 'EMIT', b, 1, margin)
def bake_ao(o, w, h, samples=32, dist=0.25, margin=8):
    wd = bpy.context.scene.world or bpy.data.worlds.new('w'); bpy.context.scene.world = wd
    def b(nt, out): e = nt.nodes.new('ShaderNodeEmission'); a = nt.nodes.new('ShaderNodeAmbientOcclusion'); a.samples = samples; a.inputs['Distance'].default_value = dist; nt.links.new(a.outputs['AO'], e.inputs['Color']); nt.links.new(e.outputs[0], out.inputs[0])
    return _bake(o, w, h, 'EMIT', b, 2, margin)[..., 0]
def bake_edge(o, w, h, radius=0.003, samples=16, margin=8):
    """how far a rounded normal differs from the real one: bright on hard edges (and creases)"""
    def b(nt, out):
        e = nt.nodes.new('ShaderNodeEmission'); bv = nt.nodes.new('ShaderNodeBevel'); bv.samples = samples; bv.inputs['Radius'].default_value = radius; g = nt.nodes.new('ShaderNodeNewGeometry'); d = nt.nodes.new('ShaderNodeVectorMath'); d.operation = 'DOT_PRODUCT'; s = nt.nodes.new('ShaderNodeMath'); s.operation = 'SUBTRACT'; s.inputs[0].default_value = 1
        nt.links.new(bv.outputs[0], d.inputs[0]); nt.links.new(g.outputs['Normal'], d.inputs[1]); nt.links.new(d.outputs['Value'], s.inputs[1]); nt.links.new(s.outputs[0], e.inputs['Color']); nt.links.new(e.outputs[0], out.inputs[0])
    return _bake(o, w, h, 'EMIT', b, 4, margin)[..., 0]
def bake_normal(o, high, w, h, extr=0.012, dist=0.03, margin=8):
    def b(nt, out): p = nt.nodes.new('ShaderNodeBsdfDiffuse'); nt.links.new(p.outputs[0], out.inputs[0])
    n = _bake(o, w, h, 'NORMAL', b, 1, margin, high, extr, dist)[..., :3] * 2 - 1; bad = np.linalg.norm(n, axis=2) < 0.5; n[bad] = [0, 0, 1]; return n
def gbuffer(o, w, h, extra=(), margin=8):
    """position, normal, material id and coverage per texel"""
    vattr(o, '_p', verts(o), 'FLOAT_VECTOR'); vattr(o, '_n', vnormals(o), 'FLOAT_VECTOR'); g = {'P': bake_attr(o, w, h, '_p', margin)[..., :3], 'N': bake_attr(o, w, h, '_n', margin)[..., :3]}
    m = bake_attr(o, w, h, 'mid', margin); g['M'] = np.rint(m[..., 0]).astype(np.int32); vattr(o, '_1', np.ones(len(o.data.vertices))); c = bake_attr(o, w, h, '_1', 0); g['cov'] = c[..., 0] > 0.5
    c = bake_attr(o, w, h, '_1', margin); g['fill'] = c[..., 0] > 0.5
    for e in extra: r = bake_attr(o, w, h, e, margin); g[e] = r[..., 0] if o.data.attributes[e].data_type == 'FLOAT' else r[..., :3]
    l = np.linalg.norm(g['N'], axis=2, keepdims=True); g['N'] = g['N'] / np.maximum(l, 1e-6); return g
def height_normal(H, P, fill, strength=1.0):
    """tangent-space normal of a height field (metres) painted in UV space, using the real size of every texel"""
    def d(A, ax): f = np.roll(A, -1, ax) - np.roll(A, 1, ax); return f * 0.5
    ok = fill & np.roll(fill, 1, 0) & np.roll(fill, -1, 0) & np.roll(fill, 1, 1) & np.roll(fill, -1, 1)
    sx = np.linalg.norm(d(P, 1), axis=2); sy = np.linalg.norm(d(P, 0), axis=2); bad = ~ok | (sx > 0.02) | (sy > 0.02); med = np.median(sx[~bad]) if (~bad).any() else 1e-3; sx = np.clip(sx, med * 0.3, med * 5); sy = np.clip(sy, med * 0.3, med * 5)
    gx = np.where(bad, 0, d(H, 1) / sx); gy = np.where(bad, 0, d(H, 0) / sy); n = np.stack([-gx * strength, -gy * strength, np.ones_like(gx)], 2); return n / np.linalg.norm(n, axis=2, keepdims=True)
def blend_normals(a, b): # reoriented normal mapping: detail b on base a
    t = a + [0, 0, 1]; u = b * [-1, -1, 1]; r = t * (np.sum(t * u, 2, keepdims=True) / np.maximum(t[..., 2:3], 1e-4)) - u; return r / np.maximum(np.linalg.norm(r, axis=2, keepdims=True), 1e-6)
def cavity(H, fill, px=6):
    """height relative to its surroundings, metres"""
    w = ndi.gaussian_filter(fill.astype(F32), px); return np.where(fill, H - ndi.gaussian_filter(np.where(fill, H, 0), px) / np.maximum(w, 1e-3), 0)
def bleed(img, fill, it=12):
    """grow colours past island borders so mips never pull in black"""
    idx = ndi.distance_transform_edt(~fill, return_distances=False, return_indices=True); return img[tuple(idx)]

# ------------------------------------------------------------------ export
def _enc(a, mode, q, lossless=False):
    im = Image.fromarray(np.clip(np.rint(a[::-1] * 255), 0, 255).astype(np.uint8), mode); b = io.BytesIO(); im.save(b, 'WEBP', quality=q, method=6, lossless=lossless, exact=True); return b.getvalue()
def tex_color(lin, alpha=None, q=88): a = to_srgb(lin); a = np.dstack([a, alpha]) if alpha is not None else a; return _enc(a, 'RGBA' if alpha is not None else 'RGB', q)
def tex_data(a, q=88): return _enc(a, 'RGB', q)
def tex_normal(n, q=92): return _enc(n * 0.5 + 0.5, 'RGB', q)
def shrink(a, k): h, w = a.shape[:2]; return a.reshape(h // k, k, w // k, k, *a.shape[2:]).mean((1, 3))
def renorm(n): return n / np.maximum(np.linalg.norm(n, axis=2, keepdims=True), 1e-6)

class Glb:
    def __init__(s): s.j = {'asset': {'version': '2.0', 'generator': 'knell cast'}, 'scene': 0, 'scenes': [{'nodes': []}], 'nodes': [], 'meshes': [], 'materials': [], 'accessors': [], 'bufferViews': [], 'buffers': [{}], 'textures': [], 'images': [], 'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 10497}]}; s.b = b''; s.ext = set()
    def view(s, d, target=None):
        s.b += b'\0' * (-len(s.b) % 4); v = {'buffer': 0, 'byteOffset': len(s.b), 'byteLength': len(d)}; s.b += d
        if target: v['target'] = target
        s.j['bufferViews'].append(v); return len(s.j['bufferViews']) - 1
    def acc(s, a, typ, ct, norm=False, target=None, mm=False):
        x = {'bufferView': s.view(a.tobytes(), target), 'componentType': ct, 'count': len(a) if typ != 'SCALAR' else a.size, 'type': typ}
        if norm: x['normalized'] = True
        if mm: x['min'] = [float(v) for v in a.min(0)]; x['max'] = [float(v) for v in a.max(0)]
        s.j['accessors'].append(x); return len(s.j['accessors']) - 1
    def tex(s, webp): s.j['images'].append({'bufferView': s.view(webp), 'mimeType': 'image/webp'}); s.j['textures'].append({'sampler': 0, 'extensions': {'EXT_texture_webp': {'source': len(s.j['images']) - 1}}}); s.ext.add('EXT_texture_webp'); return len(s.j['textures']) - 1
    def material(s, name, color=None, orm=None, normal=None, nscale=1.0, double=False, alpha=None, cut=0.5, base=(1, 1, 1, 1), rough=1.0, metal=1.0, extras=None):
        p = {'baseColorFactor': list(base), 'roughnessFactor': rough, 'metallicFactor': metal}; m = {'name': name, 'pbrMetallicRoughness': p}
        if color is not None: p['baseColorTexture'] = {'index': color}
        if orm is not None: p['metallicRoughnessTexture'] = {'index': orm}; m['occlusionTexture'] = {'index': orm}
        if normal is not None: m['normalTexture'] = {'index': normal, 'scale': nscale}
        if double: m['doubleSided'] = True
        if alpha: m['alphaMode'] = alpha; (m.__setitem__('alphaCutoff', cut) if alpha == 'MASK' else None)
        if extras: m['extras'] = extras
        s.j['materials'].append(m); return len(s.j['materials']) - 1
    def node(s, name, **k): s.j['nodes'].append({'name': name, **k}); return len(s.j['nodes']) - 1
    def prim(s, me, mat):
        """me: dict of arrays from corners()"""
        A = {'POSITION': s.acc(me['p'].astype(F32), 'VEC3', 5126, target=34962, mm=True), 'NORMAL': s.acc(me['n'].astype(F32), 'VEC3', 5126, target=34962), 'TEXCOORD_0': s.acc((me['uv'] * [1, -1] + [0, 1]).astype(F32), 'VEC2', 5126, target=34962)}
        if 'j' in me: A['JOINTS_0'] = s.acc(me['j'].astype(np.uint16), 'VEC4', 5123, target=34962); A['WEIGHTS_0'] = s.acc(me['w'].astype(F32), 'VEC4', 5126, target=34962)
        if 'c' in me: A['COLOR_0'] = s.acc(me['c'].astype(F32), 'VEC4', 5126, target=34962)
        idx = me['i'].astype(np.uint32); return {'attributes': A, 'indices': s.acc(idx.ravel(), 'SCALAR', 5125, target=34963), 'material': mat}
    def save(s, path, pack=True):
        if s.ext: s.j['extensionsUsed'] = sorted(s.ext); s.j['extensionsRequired'] = sorted(s.ext)
        s.b += b'\0' * (-len(s.b) % 4); s.j['buffers'][0]['byteLength'] = len(s.b); s.j = {k: v for k, v in s.j.items() if v != []}; js = json.dumps(s.j, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4); os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, 'wb') as f: f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(s.b)) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(s.b), b'BIN\0') + s.b)
        if pack: subprocess.run(['node', HERE + '/pack.mjs', path], check=True)
        log('wrote', path, os.path.getsize(path) // 1024, 'KB')

def corners(o, zup=False, bones=None, faces=None):
    """split mesh corners into an indexed vertex list. bones: dict group name -> joint index (needs vertex groups)"""
    me = o.data; me.calc_loop_triangles(); T = np.zeros(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('loops', T); P = np.zeros(len(me.loop_triangles), np.int32); me.loop_triangles.foreach_get('polygon_index', P); T = T.reshape(-1, 3)
    if faces is not None: T = T[faces[P]]
    lv = np.zeros(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', lv); N = np.zeros(len(me.loops) * 3, F32); me.corner_normals.foreach_get('vector', N); N = N.reshape(-1, 3); U = uv_get(o); V = verts(o)
    l = np.unique(T); key = np.concatenate([lv[l][:, None].astype(np.int64), np.rint(N[l] * 512).astype(np.int64), np.rint(U[l] * 65536).astype(np.int64)], 1); _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.ravel(); mp = np.zeros(len(me.loops), np.int64); mp[l] = inv; s = l[first]
    r = {'p': V[lv[s]], 'n': N[s], 'uv': U[s], 'i': mp[T], 'v': lv[s]}
    if zup: r['p'] = r['p'] @ BL2GL.T; r['n'] = r['n'] @ BL2GL.T
    n = np.linalg.norm(r['n'], axis=1, keepdims=True); r['n'] = np.where(n > 1e-6, r['n'] / np.maximum(n, 1e-6), [0, 1, 0])
    if bones is not None: j, w = weights4(o, bones); r['j'] = j[lv[s]]; r['w'] = w[lv[s]]
    return r
def weight_matrix(o, names):
    W = np.zeros((len(o.data.vertices), len(names)), F32); gi = {g.index: names.index(g.name) for g in o.vertex_groups if g.name in names}
    for v in o.data.vertices:
        for g in v.groups:
            if g.group in gi: W[v.index, gi[g.group]] += g.weight
    return W
def set_weights(o, W, names):
    o.vertex_groups.clear()
    for k, n in enumerate(names):
        nz = np.nonzero(W[:, k] > 1e-3)[0]
        if not len(nz): continue
        g = o.vertex_groups.new(name=n)
        for i in nz: g.add([int(i)], float(W[i, k]), 'REPLACE')
def weights4(o, bones):
    names = list(bones); W = weight_matrix(o, names); top = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, top, 1); t = w.sum(1, keepdims=True); bad = t[:, 0] < 1e-6
    if bad.any(): log('WARNING', o.name, int(bad.sum()), 'unweighted vertices')
    w = np.where(t > 0, w / np.maximum(t, 1e-9), [1, 0, 0, 0]); ids = np.array([bones[n] for n in names]); return ids[top], w
