# A character under construction: posed body parts, garments, runtime cloth, then one atlas and one skinned GLB on the game's skeleton.
from drapery import *
import mats, props
from mats import C, finish, compose
OUT = REPO + '/public/models/cast/'; RES = float(os.environ.get('CAST_RES', '1'))
def retweak(tw):
    """change bone lengths for everything authored afterwards (same meaning as wardrobe's userData.tweak)"""
    REST[:] = rest(lambda n, t: t * tw.get(n, 1)); JP[:] = REST[:, :3, 3] @ GL2BL.T; AM[:] = pose_mats(A_POSE)
def keep_faces(o, fn):
    """delete faces whose centre fails fn(centres) -> bool array"""
    bm = bmesh.new(); bm.from_mesh(o.data); bm.faces.ensure_lookup_table(); c = np.array([f.calc_center_median()[:] for f in bm.faces]); ok = fn(c); bmesh.ops.delete(bm, geom=[f for f, k in zip(list(bm.faces), ok) if not k], context='FACES'); bm.to_mesh(o.data); bm.free(); o.data.update(); return o
def decimate(o, target): n = tris(o); return modify(o, 'DECIMATE', ratio=min(1.0, target / n), use_collapse_triangulate=True) if n > target else o
def hem(o, hx, hy, hs=None):
    """_h: metres along the hem, metres above it, metres from the side edge. Painters cut rags with it"""
    n = len(o.data.vertices); vattr(o, '_h', np.stack([np.broadcast_to(hx, (n,)), np.broadcast_to(hy, (n,)), np.broadcast_to(9.0 if hs is None else hs, (n,))], 1), 'FLOAT_VECTOR')
def cached(key, o, fn):
    """skip a slow solve while iterating (CAST_CACHE=1); keyed by the mesh it starts from"""
    import hashlib; f = f"{TMP}/{key}_{hashlib.md5(verts(o).round(4).tobytes()).hexdigest()[:10]}.npy"
    if os.environ.get('CAST_CACHE') and os.path.exists(f): set_verts(o, np.load(f)); return
    fn(); np.save(f, verts(o))
class Suit:
    def __init__(s, name, tweak=None): reset(); s.name = name; s.tweak = tweak; (retweak(tweak) if tweak else None); s.objs = []; s.specs = []; s.cb = []; s.cp = []; s.man = mannequin(); to_pose(s.man); s.body = []; s.dens = {}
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
    def cloth(s, g, reach, o=None, rr=None, cc=None, mat=1, src=None):
        """bind a mesh to a Grid of cloth bones; without o the grid itself becomes the mesh"""
        own = o is None
        if own: o = grid_mesh(g.prefix, g.P, mat, g.loop); rr, cc = attr_rc(o)
        I, W = g.weights(rr, cc); base = len(s.cb); names = [f'{g.prefix}_{i}' for i in range(g.rows * g.cols)]; o.vertex_groups.clear(); gs = [o.vertex_groups.new(name=n) for n in names]
        for v in range(len(I)):
            for k in range(4):
                if W[v, k] > 1e-3: gs[I[v, k]].add([v], float(W[v, k]), 'ADD')
        s.cb += names; s.cp += list(g.ctrl.reshape(-1, 3)); s.specs.append(g.spec(src or s.src, reach)); smooth(o, 60); s.objs.append(o); return o
    def rigid_cloth(s, o, prefix, i): o.vertex_groups.clear(); o.vertex_groups.new(name=f'{prefix}_{i}').add(list(range(len(o.data.vertices))), 1.0, 'REPLACE'); smooth(o, 40); s.objs.append(o); return o
    def pack(s, o, w, h):
        select([o]); bpy.context.scene.tool_settings.use_uv_select_sync = True; bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.object.mode_set(mode='OBJECT')
        u = uv_get(o); me = o.data; m = get_mat(o); lt = np.zeros(len(me.polygons), np.int32); me.polygons.foreach_get('loop_total', lt); lm = np.repeat(m, lt); k = np.ones(len(lm))
        for a, b in s.dens.items(): k[np.rint(lm) == a] = b
        uv_set(o, u * k[:, None] * [1.0, w / h]); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.pack_islands(rotate=True, margin_method='FRACTION', margin=0.0022, shape_method='CONCAVE'); bpy.ops.object.mode_set(mode='OBJECT')
    def build(s, paint, w=2048, h=2048, double=(), sheer=(), ao=0.22, salt=0.4, wet=0.4, edge=0.004, alpha_cut=0.5):
        """double: material ids drawn two-sided with a cut-out alpha; sheer: ids drawn blended as a second mesh"""
        w = int(w * RES); h = int(h * RES); nm = s.name
        for o in s.objs:
            if '_h' not in o.data.attributes: hem(o, 0, 9)
            for a in ('_r', '_c', 'sharp_face'):
                if a in o.data.attributes: o.data.attributes.remove(o.data.attributes[a])
        s.man.hide_render = True; o = join(s.objs, nm); bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4]); bm.to_mesh(o.data); bm.free(); s.pack(o, w, h); log(nm, 'tris', tris(o), 'bones', NB + len(s.cb))
        g = gbuffer(o, w, h, ('_h',)); g['AO'] = bake_ao(o, w, h, 20, ao); g['E'] = np.clip(bake_edge(o, w, h, edge) * 3.5, 0, 1); f = g['fill']; p = g['P'][f]; n = len(p); log('baked; texels', n, 'per metre', round(math.sqrt(g['cov'].sum() / sum(q.area for q in o.data.polygons))))
        c = np.full((n, 3), 0.2, F32); r = np.ones(n, F32); m = np.zeros(n, F32); H = np.zeros(n, F32); al = np.ones(n, F32); yy, xx = np.nonzero(f); d = sum(q.area for q in o.data.polygons); den = math.sqrt(g['cov'].sum() / d)
        def put(sel, res, a=None): c[sel], r[sel], m[sel], H[sel] = res; (al.__setitem__(sel, a) if a is not None else None)
        G = dict(p=p, mid=g['M'][f], ao=g['AO'][f], e=g['E'][f], n=g['N'][f], h=g['_h'][f], uv=np.stack([xx, yy], 1).astype(F32) / den, g=g); paint(G, put); c, r, m, H = finish(g, w, h, c, r, m, H, wet, salt, 3, up=np.array([0, 0, 1.0])); col, orm, nn = compose(g, w, h, c, r, m, H, nscale=1.0); log('painted')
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
