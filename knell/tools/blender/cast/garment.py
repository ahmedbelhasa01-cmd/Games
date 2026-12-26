# Dressing: everything is authored on a relaxed "A" pose (arms down, the way the game shows it) and carried back to the T bind afterwards.
from quat import *
from mathutils.bvhtree import BVHTree
from props import fix_winding
NB = len(BONES)
def rot(axis, deg): return np.array(Matrix.Rotation(math.radians(deg), 4, Vector(axis)))
def pose_mats(rots):
    """rots: bone -> [(axis in Blender space, degrees)], applied about the joint in world axes. returns bind->posed matrices (Blender space, 4x4 per bone)"""
    A = [None] * NB
    for i, n in enumerate(BONES):
        P = A[PARENT[i]] if PARENT[i] >= 0 else np.eye(4); L = np.eye(4)
        for ax, dg in rots.get(n, []): L = rot(ax, dg) @ L
        c = JP[i]; T = np.eye(4); T[:3, 3] = c; Ti = np.eye(4); Ti[:3, 3] = -c; A[i] = P @ T @ L @ Ti
    return np.array(A)
# relaxed stance: arms hang ~66 degrees down, slightly forward, elbows a little bent, fingers half curled
_arm = lambda s: {f'clavicle_{s}': [((0, 1, 0), 5 if s == 'l' else -5)], f'upperarm_{s}': [((0, 1, 0), 60 if s == 'l' else -60), ((1, 0, 0), 6)], f'lowerarm_{s}': [((0, 1, 0), 8 if s == 'l' else -8), ((1, 0, 0), -14)]}
A_POSE = {**_arm('l'), **_arm('r'), 'thigh_l': [((0, 1, 0), -3)], 'thigh_r': [((0, 1, 0), 3)]}
AM = pose_mats(A_POSE)
def lbs_mats(W, M=None): return np.einsum('nb,bij->nij', W / np.maximum(W.sum(1, keepdims=True), 1e-9), AM if M is None else M)
def apply(M4, V): return np.einsum('nij,nj->ni', M4[:, :3, :3], V) + M4[:, :3, 3]
def to_pose(o, M=None): W = weight_matrix(o, BONES); set_verts(o, apply(lbs_mats(W, M), verts(o)))
def jp(n): return (AM[BI[n]] @ np.append(JP[BI[n]], 1))[:3]
def unpose(p, W): return apply(np.linalg.inv(lbs_mats(W)), p)

def bvh(objs):
    V = []; F = []; o = 0
    for x in objs: v = verts(x); V += [Vector(q) for q in v]; F += [tuple(i + o for i in p.vertices) for p in x.data.polygons]; o += len(v)
    return BVHTree.FromPolygons(V, F)
def outer(tree, c, d, far=0.6, near=0.0):
    """distance from c to the outermost surface along d"""
    c = Vector(c); d = Vector(d).normalized(); h = tree.ray_cast(c + d * far, -d, far - near); return far - h[3] if h[0] is not None else None
def outer_x(tree, c, d, far=0.6, limit=0.3):
    """outer(), but slides toward the middle of the body until something is hit"""
    c = np.array(c, float)
    for _ in range(12):
        h = outer(tree, c, d, far)
        if h is not None: return h
        c[0] *= 0.93
    return 0.08
def ring_on(tree, c, n, off=0.004, seg=40, far=0.4, start=None, r0=0.1, sm=1.5):
    """closed loop lying on the body where the plane (c, n) cuts it"""
    n = np.asarray(n, float); n /= np.linalg.norm(n); u = np.array(start if start is not None else [0, -1, 0], float); u -= n * (u @ n); u /= np.linalg.norm(u); w = np.cross(n, u); r = []
    for a in np.arange(seg) / seg * 2 * math.pi: h = outer(tree, c, u * math.cos(a) + w * math.sin(a), far); r.append(h if h is not None else np.nan)
    r = np.array(r); ok = ~np.isnan(r); r = np.interp(np.arange(seg), np.nonzero(ok)[0], r[ok], period=seg) if ok.any() else np.full(seg, r0); r = np.maximum(r, ndi.gaussian_filter1d(r, sm, mode='wrap')) + off; a = np.arange(seg) / seg * 2 * math.pi; return np.asarray(c) + r[:, None] * (np.cos(a)[:, None] * u + np.sin(a)[:, None] * w)
def band(P, up, width, thick=0.004, closed=True, taper=None, bulge=0.25, sag=0.0):
    """flat strap along points P; up = width direction (vector or per point). 6-sided section, rounded faces. returns (V,F,UV)"""
    P = np.asarray(P, float); n = len(P); T = (np.roll(P, -1, 0) - np.roll(P, 1, 0)) if closed else np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1)[:, None]; U = np.broadcast_to(np.asarray(up, float), (n, 3)).copy(); U -= T * np.sum(U * T, 1)[:, None]; U /= np.linalg.norm(U, axis=1)[:, None]; N = np.cross(U, T); cen = P.mean(0)
    if np.sum(N * (P - cen)) < 0: N = -N
    w = np.broadcast_to(np.asarray(width, float), (n,)) / 2 * (taper if taper is not None else 1); th = np.broadcast_to(np.asarray(thick, float), (n,)); R = np.stack([P + U * w[:, None] - N * th[:, None] * 0.3, P + U * w[:, None] * 0.96 + N * th[:, None] * 0.7, P + N * (th * (0.7 + bulge))[:, None], P - U * w[:, None] * 0.96 + N * th[:, None] * 0.7, P - U * w[:, None] - N * th[:, None] * 0.3], 1)
    R = np.concatenate([R, R[:1]]) if closed else R; v, f, uv = loft(R, True, not closed, not closed)
    if closed: k = n * 5; v = v[:k]; f = [tuple(i % k for i in q) for q in f]
    return v, f, uv
def spiral(tree, a, b, turns, width, off=0.003, thick=0.0028, seg=14, r0=0.05, far=0.16, phase=0.0, seed=0, up=None, wob=0.12, cross=False):
    """bandage wound round a limb from a to b, lying on whatever is there"""
    a = np.asarray(a, float); b = np.asarray(b, float); ax = b - a; Ln = np.linalg.norm(ax); ax /= Ln; u = np.array(up if up is not None else ([0, -1, 0] if abs(ax[1]) < 0.8 else [1, 0, 0]), float); u -= ax * (u @ ax); u /= np.linalg.norm(u); w = np.cross(ax, u); q = np.random.default_rng(seed); n = int(turns * seg) + 1; P = []; rs = []
    ph = q.normal(size=8) * wob
    for i in range(n):
        t = i / (n - 1); an = phase + t * turns * 2 * math.pi * (-1 if cross else 1); s = t * Ln + width * wob * math.sin(an * 0.53 + ph[0] * 9) ; c = a + ax * s; d = u * math.cos(an) + w * math.sin(an); h = outer(tree, c, d, far); rs.append(h if h is not None and h < far * 0.98 else np.nan); P.append((c, d))
    rs = np.array(rs); ok = ~np.isnan(rs); rs = np.interp(np.arange(n), np.nonzero(ok)[0], rs[ok]) if ok.any() else np.full(n, r0); rs = np.maximum(rs, ndi.gaussian_filter1d(rs, 1.2)); lay = 0.0009 * np.arange(n) / seg * 0 + 0.0012 * (np.sin(np.arange(n) * 1.7) * 0.5 + 0.5); P = np.array([c + d * (r + off + l) for (c, d), r, l in zip(P, rs, lay)]); wd = width * (1 + 0.18 * np.sin(np.arange(n) * 0.9 + ph[1] * 20)); tp = np.ones(n); tp[0] = tp[-1] = 0.6; C0 = np.array([c for c, _ in [(a + ax * (i / (n - 1)) * Ln, 0) for i in range(n)]]); return strip(P, P - C0, wd * tp, thick, ax)
def strip(P, N, width, thick, axis):
    """open ribbon with explicit outward normals"""
    P = np.asarray(P, float); n = len(P); T = np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1)[:, None]; N = N - T * np.sum(N * T, 1)[:, None]; N /= np.linalg.norm(N, axis=1)[:, None] + 1e-9; U = np.cross(T, N); w = np.broadcast_to(np.asarray(width, float), (n,))[:, None] / 2; R = np.stack([P + U * w - N * thick, P + U * w * 0.92 + N * thick * 0.35, P + N * thick * 0.75, P - U * w * 0.92 + N * thick * 0.35, P - U * w - N * thick], 1); v, f, uv = loft(R, False); return v, f, uv

# ------------------------------------------------------------------ weights
def transfer(o, src, smooth_it=0, only=None, limit=None):
    """skin weights from the nearest point of already weighted objects"""
    V = []; F = []; Ws = []; k = 0
    for x in src:
        v = verts(x); W = weight_matrix(x, BONES); V.append(v); Ws.append(W); x.data.calc_loop_triangles(); t = np.zeros(len(x.data.loop_triangles) * 3, np.int32); x.data.loop_triangles.foreach_get('vertices', t); F.append(t.reshape(-1, 3) + k); k += len(v)
    V = np.concatenate(V); F = np.concatenate(F); Ws = np.concatenate(Ws); tree = BVHTree.FromPolygons([Vector(v) for v in V], [tuple(map(int, f)) for f in F]); q = verts(o); W = np.zeros((len(q), NB), F32)
    for i, p in enumerate(q):
        loc, nrm, fi, d = tree.find_nearest(Vector(p)); a, b, c = V[F[fi]]; w = bary(np.array(loc), a, b, c); W[i] = w @ Ws[F[fi]]
    if smooth_it: W = smooth_w(o, W, smooth_it)
    set_weights(o, W, BONES); return W
def bary(p, a, b, c):
    v0, v1, v2 = b - a, c - a, p - a; d00, d01, d11, d20, d21 = v0 @ v0, v0 @ v1, v1 @ v1, v2 @ v0, v2 @ v1; dn = d00 * d11 - d01 * d01
    if abs(dn) < 1e-16: return np.array([1.0, 0, 0])
    v = (d11 * d20 - d01 * d21) / dn; w = (d00 * d21 - d01 * d20) / dn; r = np.clip([1 - v - w, v, w], 0, 1); return r / r.sum()
def adjacency(o):
    e = np.zeros(len(o.data.edges) * 2, np.int32); o.data.edges.foreach_get('vertices', e); e = e.reshape(-1, 2); from scipy.sparse import coo_matrix; n = len(o.data.vertices); A = coo_matrix((np.ones(len(e) * 2), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), (n, n)).tocsr(); return A, np.maximum(np.asarray(A.sum(1)).ravel(), 1)
def smooth_w(o, W, it, k=0.6):
    A, d = adjacency(o)
    for _ in range(it): W = W * (1 - k) + (A @ W) / d[:, None] * k
    return W
def smooth_v(o, it, k=0.5, mask=None):
    A, d = adjacency(o); V = verts(o); m = 1 if mask is None else mask[:, None]
    for _ in range(it): V = V + ((A @ V) / d[:, None] - V) * k * m
    set_verts(o, V)
def rigid(o, bone, w=1.0): W = np.zeros((len(o.data.vertices), NB), F32); W[:, BI[bone]] = w; set_weights(o, W, BONES); return W
def make(name, vfu, mat): o = obj_from(name, vfu[0], vfu[1], vfu[2], mat); return o

# ------------------------------------------------------------------ Blender cloth, for folds that fall the way cloth falls
def drape(o, bodies, frames=70, pins=None, quality=7, mass=0.35, bend=0.6, tension=12, shrink=0.0, dist=0.006, selfc=True, gravity=1.0, friction=8, thick=0.006, damp=4, scale=1.0, sew=0):
    """run Blender's cloth solver and freeze the last frame into the mesh. pins = per vertex 0..1"""
    sc = bpy.context.scene; sc.frame_start = 1; sc.frame_end = frames; sc.frame_set(1); mods = []
    for b in bodies: m = b.modifiers.new('col', 'COLLISION'); b.collision.thickness_outer = thick; b.collision.cloth_friction = friction; mods.append((b, m))
    if pins is not None: g = o.vertex_groups.new(name='_pin'); [g.add([i], float(w), 'REPLACE') for i, w in enumerate(pins) if w > 0]
    m = o.modifiers.new('cloth', 'CLOTH'); s = m.settings; s.quality = quality; s.mass = mass; s.bending_stiffness = bend; s.tension_stiffness = s.compression_stiffness = tension; s.shear_stiffness = tension * 0.4; s.air_damping = 1.0; s.tension_damping = s.compression_damping = damp; s.bending_damping = 0.6; s.effector_weights.gravity = gravity; s.shrink_min = shrink; m.collision_settings.distance_min = dist; m.collision_settings.collision_quality = 3; m.collision_settings.use_self_collision = selfc; m.collision_settings.self_distance_min = dist * 0.7; m.point_cache.frame_start = 1; m.point_cache.frame_end = frames
    if pins is not None: s.vertex_group_mass = '_pin'; s.pin_stiffness = 1
    if sew: s.use_sewing_springs = True; s.sewing_force_max = sew
    for f in range(1, frames + 1): sc.frame_set(f)
    dg = bpy.context.evaluated_depsgraph_get(); ev = o.evaluated_get(dg); me = ev.to_mesh(); r = np.zeros(len(me.vertices) * 3, F32); me.vertices.foreach_get('co', r); ev.to_mesh_clear(); o.modifiers.remove(m); [b.modifiers.remove(x) for b, x in mods]
    if pins is not None: o.vertex_groups.remove(o.vertex_groups['_pin'])
    set_verts(o, r.reshape(-1, 3)); sc.frame_set(1)
def settle(V, col, res, it=0): return V

# ------------------------------------------------------------------ runtime cloth: a fine garment grid bound to a coarse grid of bones
class Grid:
    """fine garment of (R, C) points in the authoring pose; rows x cols control points. Vertices get bilinear weights to four control bones"""
    def __init__(s, prefix, P, rows, cols, loop=False, **opt): s.prefix = prefix; s.P = np.asarray(P, float); s.R, s.C = s.P.shape[:2]; s.rows = rows; s.cols = cols; s.loop = loop; s.opt = opt; s.build()
    def build(s):
        sm = s.P.copy(); k = max(1.0, s.R / s.rows * 0.42); sm = np.stack([ndi.gaussian_filter1d(ndi.gaussian_filter1d(sm[..., a], k, 0, mode='nearest'), max(1.0, s.C / s.cols * 0.42), 1, mode='wrap' if s.loop else 'nearest') for a in range(3)], 2); r = np.linspace(0, s.R - 1, s.rows); c = np.arange(s.cols) / s.cols * s.C if s.loop else np.linspace(0, s.C - 1, s.cols); s.ctrl = np.array([[_bil(sm if 0 < i < s.rows - 1 else sm, y, x, s.loop) for x in c] for i, y in enumerate(r)])
        s.ctrl[0] = [_bil(s.P, 0, x, s.loop) for x in c]
    def weights(s, rr, cc):
        """rr, cc: fine-grid coordinates of vertices -> indices and weights over control points"""
        y = np.asarray(rr, float) / (s.R - 1) * (s.rows - 1); x = np.asarray(cc, float) / s.C * s.cols if s.loop else np.asarray(cc, float) / (s.C - 1) * (s.cols - 1); y0 = np.clip(np.floor(y).astype(int), 0, s.rows - 2); fy = y - y0; x0 = np.floor(x).astype(int); x0 = x0 if s.loop else np.clip(x0, 0, s.cols - 2); fx = x - x0; x1 = (x0 + 1) % s.cols if s.loop else x0 + 1; x0 = x0 % s.cols; I = np.stack([y0 * s.cols + x0, y0 * s.cols + x1, (y0 + 1) * s.cols + x0, (y0 + 1) * s.cols + x1], 1); return I, np.stack([(1 - fy) * (1 - fx), (1 - fy) * fx, fy * (1 - fx), fy * fx], 1)
    def spec(s, src, reach, smooth=0, remap=None, maxb=4):
        """cloth.ts spec: control points carried back to the T bind using body weights sampled at src objects"""
        P = s.ctrl.reshape(-1, 3); t = obj_from('_c', P, []); W = transfer(t, src); delete(t); W = W.astype(float)
        for a, b in (remap or {}).items(): W[:, BI[b]] += W[:, BI[a]]; W[:, BI[a]] = 0
        if smooth: Wg = W.reshape(s.rows, s.cols, -1); Wg = np.stack([ndi.gaussian_filter1d(Wg[i], smooth, 0, mode='wrap' if s.loop else 'nearest') for i in range(s.rows)]); W = ndi.gaussian_filter1d(Wg, .5, 0, mode='nearest').reshape(len(W), -1)
        order = np.argsort(-W, 1)[:, :maxb]; w = np.take_along_axis(W, order, 1); w[w < 0.02] = 0; w /= w.sum(1, keepdims=True); W2 = np.zeros_like(W); np.put_along_axis(W2, order, w, 1); T = unpose(P, W2); used = sorted(set(order[w > 0].tolist())); ix = {b: i for i, b in enumerate(used)}
        R = np.array([[reach(i, j) for j in range(s.cols)] for i in range(s.rows)]).ravel(); f = lambda a, d=4: [round(float(x), d) for x in np.asarray(a).ravel()]; r = {'id': s.prefix, 'prefix': s.prefix, 'rows': s.rows, 'cols': s.cols, 'pos': f(T @ BL2GL.T), 'shape': f(P @ BL2GL.T), 'bones': [BONES[b] for b in used], 'skin': [ix.get(int(b), 0) if q > 0 else 0 for b, q in zip(order.ravel(), w.ravel())], 'weight': f(w), 'reach': f(R, 3)}
        if s.loop: r['loop'] = True
        for k, v in s.opt.items(): r[k] = f(np.array([[v(i, j) for j in range(s.cols)] for i in range(s.rows)]), 3) if callable(v) else v
        return r
def _bil(A, y, x, loop=False):
    R, C = A.shape[:2]; y = min(max(y, 0), R - 1); y0 = min(int(y), R - 2); x0 = int(math.floor(x)); x0 = x0 % C if loop else min(x0, C - 2); x1 = (x0 + 1) % C if loop else x0 + 1; fy = y - y0; fx = x - math.floor(x) if loop else x - x0; return (A[y0, x0] * (1 - fx) + A[y0, x1] * fx) * (1 - fy) + (A[y0 + 1, x0] * (1 - fx) + A[y0 + 1, x1] * fx) * fy
def grid_mesh(name, P, mat, loop=False, uvm=1.0):
    """fine garment grid as a mesh; keeps _r/_c attributes (fine grid coordinates) for Grid.weights"""
    R, C = P.shape[:2]; v, f, uv = loft(P.transpose(0, 1, 2), loop); o = obj_from(name, v, f, uv, mat); vattr(o, '_r', np.repeat(np.arange(R), C)); vattr(o, '_c', np.tile(np.arange(C), R)); return o
