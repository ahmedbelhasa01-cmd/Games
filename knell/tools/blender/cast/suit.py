# A character under construction: posed body parts, garments, runtime cloth, then one atlas and one skinned GLB on the game's skeleton.
from drapery import *
from shapes import shell
import mats, props
from mats import C, finish, compose
OUT = REPO + '/public/models/cast/'; RES = float(os.environ.get('CAST_RES', '1'))
GL44 = np.eye(4); GL44[:3, :3] = GL2BL
def retweak(tw):
    """change bone lengths for everything authored afterwards (same meaning as wardrobe's userData.tweak)"""
    REST[:] = rest(lambda n, t: t * tw.get(n, 1)); JP[:] = REST[:, :3, 3] @ GL2BL.T; AM[:] = pose_mats(A_POSE)
def outward(o, c):
    """turn an open surface so that its front looks away from c"""
    a = sum((Vector(p.center) - Vector(c)).dot(p.normal) * p.area for p in o.data.polygons)
    if a < 0: o.data.flip_normals()
    return o
def keep_faces(o, fn):
    """delete faces whose centre fails fn(centres) -> bool array"""
    bm = bmesh.new(); bm.from_mesh(o.data); bm.faces.ensure_lookup_table(); c = np.array([f.calc_center_median()[:] for f in bm.faces]); ok = fn(c); bmesh.ops.delete(bm, geom=[f for f, k in zip(list(bm.faces), ok) if not k], context='FACES'); bm.to_mesh(o.data); bm.free(); o.data.update(); return o
def decimate(o, target): n = tris(o); return modify(o, 'DECIMATE', ratio=min(1.0, target / n), use_collapse_triangulate=True) if n > target else o
def around(c, C, L, k=.12):
    """hem coordinate of a closed garment without a seam"""
    c = np.asarray(c, float); return np.minimum(c, C - c) / C * L * 1.0 + k * np.sin(c / C * 2 * math.pi)
def hem(o, hx, hy, hs=None):
    """_h: metres along the hem, metres above it, metres from the side edge. Painters cut rags with it"""
    n = len(o.data.vertices); vattr(o, '_h', np.stack([np.broadcast_to(hx, (n,)), np.broadcast_to(hy, (n,)), np.broadcast_to(9.0 if hs is None else hs, (n,))], 1), 'FLOAT_VECTOR')
def cached(key, o, fn):
    """skip a slow solve while iterating (CAST_CACHE=1); keyed by the mesh it starts from"""
    import hashlib; f = f"{TMP}/{key}_{hashlib.md5(verts(o).round(4).tobytes()).hexdigest()[:10]}.npy"
    if os.environ.get('CAST_CACHE') and os.path.exists(f): set_verts(o, np.load(f)); return
    fn(); np.save(f, verts(o))
class Suit:
    def __init__(s, name, tweak=None): reset(); s.name = name; s.tweak = tweak; (retweak(tweak) if tweak else None); s.objs = []; s.specs = []; s.cb = []; s.cp = []; r0 = rest(); s.man = mannequin(); (to_pose(s.man, np.array([GL44 @ a @ np.linalg.inv(b) @ GL44.T for a, b in zip(REST, r0)])) if tweak else None); to_pose(s.man); s.body = []; s.dens = {}
    def part(s, file, mat0, keep=None, target=None, src=True, grow=0.0):
        o = part('Modular Parts/' + file, mat0=mat0); decimate(o, target) if target else None; to_pose(o); keep_faces(o, keep) if keep else None; set_verts(o, verts(o) + vnormals(o) * grow) if grow else None; smooth(o, 50); s.objs.append(o); s.body.append(o) if src else None; return o
    @property
    def src(s): return s.body + [s.man]
    def add(s, o, w=None, sm=0, angle=40):
        """w: None = weights of the nearest body surface, 'bone', {bone: weight}, or a function (V) -> {bone: per-vertex weight}, or a matrix"""
        if w is None: transfer(o, s.src, sm)
        elif isinstance(w, np.ndarray): set_weights(o, w, BONES)
        else:
            w = {w: 1.0} if isinstance(w, str) else w(verts(o)) if callable(w) else w; W = np.zeros((len(o.data.vertices), NB), F32)
            for b, k in w.items(): W[:, BI[b]] = k
            set_weights(o, W, BONES)
        smooth(o, angle); s.objs.append(o); return o
    def mesh(s, vfu, mat, w=None, name='x', sm=0, angle=40, fix=True): o = obj_from(name, vfu[0], vfu[1], vfu[2], mat); fix_winding(o) if fix else None; return s.add(o, w, sm, angle)
    def plate(s, P, thick, mat, w=None, closed=False, inner=True, angle=35, sm=0, name='plate'):
        """sheet of real thickness from an outer grid; without inner it is a skin whose front looks away from the middle of the body"""
        q = merge(shell(np.asarray(P, float), thick, mat, closed, inner)); o = obj_from(name, *q); cleanup(o, 1e-5)
        if not inner: outward(o, np.asarray(P).reshape(-1, 3).mean(0) if closed else [0, .02, np.asarray(P)[..., 2].mean()])
        return s.add(o, w, sm, angle)
    def cloth(s, g, reach, o=None, rr=None, cc=None, mat=1, src=None, **kw):
        """bind a mesh to a Grid of cloth bones; without o the grid itself becomes the mesh"""
        own = o is None
        if own: o = grid_mesh(g.prefix, g.P, mat, g.loop); rr, cc = attr_rc(o)
        I, W = g.weights(rr, cc); base = len(s.cb); names = [f'{g.prefix}_{i}' for i in range(g.rows * g.cols)]; o.vertex_groups.clear(); gs = [o.vertex_groups.new(name=n) for n in names]
        for v in range(len(I)):
            for k in range(4):
                if W[v, k] > 1e-3: gs[I[v, k]].add([v], float(W[v, k]), 'ADD')
        s.cb += names; s.cp += list(g.ctrl.reshape(-1, 3)); s.specs.append(g.spec(src or s.src, reach, **kw)); smooth(o, 60); s.objs.append(o); return o
    def rigid_cloth(s, o, prefix, i): o.vertex_groups.clear(); o.vertex_groups.new(name=f'{prefix}_{i}').add(list(range(len(o.data.vertices))), 1.0, 'REPLACE'); smooth(o, 40); s.objs.append(o); return o
    def unwrap(s, o): (o.data.uv_layers.new(name='UVMap') if not o.data.uv_layers else None); select([o]); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(); bpy.ops.object.mode_set(mode='OBJECT')
    def coif(s, mat, n=420, z=1.47):
        """dark filler under hoods and helms, from the mannequin's head"""
        hd = duplicate(s.man, 'coif'); v = verts(hd); c = jp('head') + [0, .006, .10]; k = .84 + .16 * sstep(-.07, -.12, v[:, 2] - c[2]); set_verts(hd, c + (v - c) * k[:, None]); keep_faces(hd, lambda c: c[:, 2] > z); set_mat(hd, mat); decimate(hd, n); s.unwrap(hd); smooth(hd); s.objs.append(hd); return hd
    def bust(s, mat, lo=1.24, hi=1.56, w=.15, n=500):
        """bare chest and throat under an open collar"""
        o = duplicate(s.man, 'bust'); keep_faces(o, lambda c: (c[:, 2] > lo) & (c[:, 2] < hi) & (np.abs(c[:, 0]) < w)); set_verts(o, verts(o) - vnormals(o) * .004); set_mat(o, mat); decimate(o, n); s.unwrap(o); smooth(o); s.objs.append(o); return o
    def torso(s): m = duplicate(s.man, 'torso'); W = weight_matrix(m, BONES); a = sum(W[:, i] for i, n in enumerate(BONES) if any(k in n for k in ('arm', 'hand', 'index', 'middle', 'ring', 'pinky', 'thumb'))); bm = bmesh.new(); bm.from_mesh(m.data); bm.verts.ensure_lookup_table(); bmesh.ops.delete(bm, geom=[v for v in bm.verts if a[v.index] > 0.75], context='VERTS'); bm.to_mesh(m.data); bm.free(); m.hide_render = True; return m
    def wrap(s, tree, a, b, t0, t1, turns, w, seed, mat, cross=False, off=0.0025, thick=0.0026, seg=12): A, B = jp(a), jp(b); return s.mesh(spiral(tree, A + (B - A) * t0, A + (B - A) * t1, turns, w, off, thick, seg, seed=seed, cross=cross), mat, None, 'wrap', 1)
    def panel(s, tree, pre, xs, front, z, L, mat, amp=.010, seed=0, cols=5, rows=6, flare=.03, off=.018, yc=.03, drop=.10, fine=(17, 13), pleats=2.4, reach=None, hem_=None, **kw):
        """torn cloth hanging from the hips (or anywhere on the trunk) at height z between xs"""
        d = [0, -1 if front else 1, 0]; tp = [(x, yc + d[1] * (outer_x(tree, (x, yc, z), d, .4) + off), z - drop * abs(x)) for x in xs]; P = cape_grid(*fine, tp, L, amp=amp, pleats=pleats, flare=flare, hem=hem_); opt = dict(back=0.05, gravity=9.8, bend=.25, drag=.8, carry=.55, skinT=.022); opt.update(kw); g = Grid(pre, P, rows, cols, **opt); RE = reach or [0, .03, .12, .3, .6, 1, 1.4, 1.8, 2.2, 2.6]; o = s.cloth(g, lambda i, j: RE[i], mat=mat); r, c = attr_rc(o); R, K = fine; W = abs(xs[-1] - xs[0]); hem(o, c / (K - 1) * W + seed, (R - 1 - r) / (R - 1) * L, np.minimum(c, K - 1 - c) / (K - 1) * W); return o
    def chain(s, pre, P, reach, src=None, **kw):
        """a string of cloth bones along P; bind things to it with rigid_cloth(o, pre, i) or cord()"""
        P = np.asarray(P, float); s.cb += [f'{pre}_{i}' for i in range(len(P))]; s.cp += list(P); t = obj_from('_c', P, []); W = transfer(t, src or s.src).astype(float); delete(t); od = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, od, 1); w[w < .02] = 0; w /= w.sum(1, keepdims=True); W2 = np.zeros_like(W); np.put_along_axis(W2, od, w, 1); T = unpose(P, W2); us = sorted(set(od[w > 0].tolist())); ix = {b: i for i, b in enumerate(us)}; f = lambda a, d=4: [round(float(x), d) for x in np.asarray(a).ravel()]
        s.specs.append({'id': pre, 'prefix': pre, 'rows': len(P), 'cols': 1, 'pos': f(T @ BL2GL.T), 'shape': f(P @ BL2GL.T), 'bones': [BONES[b] for b in us], 'skin': [ix.get(int(b), 0) if q > 0 else 0 for b, q in zip(od.ravel(), w.ravel())], 'weight': f(w), 'reach': f(reach), **kw})
    def cord(s, vfu, mat, pre, P):
        """bind a mesh that lies along the chain P smoothly to its links"""
        o = obj_from(pre + '_cord', vfu[0], vfu[1], vfu[2], mat); fix_winding(o); smooth(o); P = np.asarray(P, float); gs = [o.vertex_groups.new(name=f'{pre}_{i}') for i in range(len(P))]
        for i, q in enumerate(verts(o)):
            b = (9, 0, 0)
            for k in range(len(P) - 1): d = P[k + 1] - P[k]; t = float(np.clip((q - P[k]) @ d / (d @ d), 0, 1)); b = min(b, (np.linalg.norm(P[k] + d * t - q), k, t))
            for k, w in ((b[1], 1 - b[2]), (b[1] + 1, b[2])):
                if w > 1e-3: gs[k].add([i], w, 'ADD')
        s.objs.append(o); return o
    def pack(s, o, w, h):
        select([o]); bpy.context.scene.tool_settings.use_uv_select_sync = True; bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.object.mode_set(mode='OBJECT')
        u = uv_get(o); me = o.data; m = get_mat(o); lt = np.zeros(len(me.polygons), np.int32); me.polygons.foreach_get('loop_total', lt); lm = np.repeat(m, lt); k = np.ones(len(lm))
        for a, b in s.dens.items(): k[np.rint(lm) == a] = b
        uv_set(o, u * k[:, None] * [1.0, w / h]); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.pack_islands(rotate=True, margin_method='FRACTION', margin=0.0022, shape_method='CONCAVE'); bpy.ops.object.mode_set(mode='OBJECT')
    def occlusion(s, o, w, h, dist, M, moving):
        """cloth that moves must not leave its shadow on the body: bake both without the other"""
        r = np.ones((h, w), F32); mid = np.rint(get_mat(o)).astype(int)
        for on, d in ((~np.isin(mid, moving), dist), (np.isin(mid, moving), dist * .35)):
            if not on.any(): continue
            k = duplicate(o); bm = bmesh.new(); bm.from_mesh(k.data); bm.faces.ensure_lookup_table(); bmesh.ops.delete(bm, geom=[f for f in bm.faces if not on[f.index]], context='FACES'); bm.to_mesh(k.data); bm.free(); o.hide_render = True; x = bake_ao(k, w, h, 20, d); q = np.isin(M, np.unique(mid[on])); r[q] = x[q]; o.hide_render = False; delete(k)
        return r
    def build(s, paint, w=2048, h=2048, double=(), sheer=(), ao=0.22, salt=0.4, wet=0.4, edge=0.004, alpha_cut=0.5):
        """double: material ids drawn two-sided with a cut-out alpha; sheer: ids drawn blended as a second mesh"""
        w = int(w * RES); h = int(h * RES); nm = s.name
        for o in s.objs:
            if '_h' not in o.data.attributes: hem(o, 0, 9)
            for a in ('_r', '_c', 'sharp_face'):
                if a in o.data.attributes: o.data.attributes.remove(o.data.attributes[a])
        s.man.hide_render = True; o = join(s.objs, nm); bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4]); bm.to_mesh(o.data); bm.free(); s.pack(o, w, h); tc = np.bincount(np.rint(get_mat(o)).astype(int), weights=[p.loop_total - 2 for p in o.data.polygons]).astype(int); log('by material', {i: int(k) for i, k in enumerate(tc) if k}); log(nm, 'tris', tris(o), 'bones', NB + len(s.cb))
        g = gbuffer(o, w, h, ('_h',)); g['AO'] = s.occlusion(o, w, h, ao, g['M'], tuple(double) + tuple(sheer)); g['E'] = np.clip(bake_edge(o, w, h, edge) * 3.5, 0, 1); f = g['fill']; p = g['P'][f]; n = len(p); log('baked; texels', n, 'per metre', round(math.sqrt(g['cov'].sum() / sum(q.area for q in o.data.polygons))))
        c = np.full((n, 3), 0.2, F32); r = np.ones(n, F32); m = np.zeros(n, F32); H = np.zeros(n, F32); al = np.ones(n, F32); yy, xx = np.nonzero(f); d = sum(q.area for q in o.data.polygons); den = math.sqrt(g['cov'].sum() / d)
        def put(sel, res, a=None): c[sel], r[sel], m[sel], H[sel] = res; (al.__setitem__(sel, a) if a is not None else None)
        G = dict(p=p, mid=g['M'][f], ao=g['AO'][f], e=g['E'][f], n=g['N'][f], h=g['_h'][f], salt=np.ones(n, F32), uv=np.stack([xx, yy], 1).astype(F32) / den, g=g); paint(G, put); c, r, m, H = finish(g, w, h, c, r, m, H, wet, salt, 3, up=np.array([0, 0, 1.0]), smul=G['salt']); col, orm, nn = compose(g, w, h, c, r, m, H, nscale=1.0); log('painted')
        A = np.ones((h, w), F32); A[f] = al; A = bleed(A, f); b = Glb(); T = [b.tex(tex_color(col, A if (double or sheer) else None, q=84)), b.tex(tex_data(shrink(orm, 2), 84)), b.tex(tex_normal(nn, 88))]; ms = [b.material(nm, *T)]; mid = np.rint(get_mat(o)).astype(int); sets = [~np.isin(mid, tuple(double) + tuple(sheer))]
        if double: ms.append(b.material(nm + '_cloth', *T, double=True, alpha='MASK', cut=alpha_cut)); sets.append(np.isin(mid, tuple(double)))
        if sheer: ms.append(b.material(nm + '_sheer', *T, double=True, alpha='BLEND')); sets.append(np.isin(mid, tuple(sheer)))
        # skeleton: ours, then one identity-rotated bone per cloth point
        kids = {i: [] for i in range(-1, NB)}; [kids[PARENT[i]].append(i) for i in range(NB)]; joints = [b.node(BONES[i], translation=[float(x) for x in REST_T[i] * (s.tweak or {}).get(BONES[i], 1)], rotation=[float(x) for x in REST_R[i]]) for i in range(NB)]
        for i in range(NB):
            if kids[i]: b.j['nodes'][joints[i]]['children'] = [joints[k] for k in kids[i]]
        cp = np.array(s.cp).reshape(-1, 3) @ BL2GL.T; joints += [b.node(q, translation=[float(x) for x in t]) for q, t in zip(s.cb, cp)]; ibm = [np.linalg.inv(m4) for m4 in REST] + [np.block([[np.eye(3), -t[:, None]], [np.zeros((1, 3)), np.ones((1, 1))]]) for t in cp]
        b.j['skins'] = [{'joints': joints, 'skeleton': joints[0], 'inverseBindMatrices': b.acc(np.array(ibm).transpose(0, 2, 1).reshape(-1, 16).astype(F32), 'MAT4', 5126)}]; bones = {q: i for i, q in enumerate(BONES + s.cb)}; W = weight_matrix(o, list(bones)); Wb = W[:, :NB]; isb = Wb.sum(1) > 0.5; inv = np.tile(np.eye(4), (len(W), 1, 1)); inv[isb] = np.linalg.inv(lbs_mats(Wb[isb])); top = [joints[0]] + joints[NB:]; meshes = []
        def prim(k):
            q = corners(o, False, bones, sets[k]); I4 = inv[q['v']]; q['p'] = apply(I4, q['p']) @ BL2GL.T; nr = np.einsum('nji,nj->ni', np.linalg.inv(I4[:, :3, :3]), q['n']) @ BL2GL.T; q['n'] = nr / np.maximum(np.linalg.norm(nr, axis=1, keepdims=True), 1e-9); return b.prim(q, ms[k])
        n0 = 1 + bool(double); b.j['meshes'].append({'name': nm, 'primitives': [prim(k) for k in range(n0) if sets[k].any()]}); top.append(b.node(nm, mesh=0, skin=0))
        if sheer: b.j['meshes'].append({'name': nm + '_sheer', 'primitives': [prim(n0)]}); top.append(b.node(nm + '_sheer', mesh=1, skin=0))
        b.j['scenes'][0]['nodes'] = top; b.j['scenes'][0]['extras'] = {'cloth': s.specs, **({'tweak': s.tweak} if s.tweak else {})}; b.save(OUT + nm + '.glb'); Image.fromarray((to_srgb(col[::-1]) * 255).astype(np.uint8)).resize((1024, 1024 * h // w)).save(TMP + f'/{nm}_c.png'); return o
