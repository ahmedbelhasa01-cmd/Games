# Loads parts of the Quaternius Modular Character Outfits (CC0) straight from glTF and re-poses them from their own bind onto our rest skeleton.
from common import *
_CT = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}; _NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
def _read(path):
    j = json.load(open(path)); bins = [open(os.path.join(os.path.dirname(path), b['uri']), 'rb').read() for b in j['buffers']]
    def acc(i):
        a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; t = np.dtype(_CT[a['componentType']]); n = _NC[a['type']]; st = v.get('byteStride') or t.itemsize * n; off = v.get('byteOffset', 0) + a.get('byteOffset', 0); raw = np.frombuffer(bins[v['buffer']], np.uint8, count=st * (a['count'] - 1) + t.itemsize * n, offset=off)
        r = np.lib.stride_tricks.as_strided(raw, (a['count'], t.itemsize * n), (st, 1)).copy().view(t).reshape(a['count'], n); r = r.astype(np.float64); return r / np.iinfo(t).max if a.get('normalized') else r
    return j, acc
def part(file, only=None, mat0=1, name=None, bones=None):
    """file e.g. 'Modular Parts/Male_Ranger_Arms'; returns one welded Blender object with vertex groups named after our bones.
    material ids: mat0 for the outfit material, mat0 + 1 for bare skin"""
    j, acc = _read(Q + file + '.gltf'); P, F, U, W, M = [], [], [], [], []; o = 0
    for nd in j['nodes']:
        if 'mesh' not in nd or 'skin' not in nd: continue
        if only and not any(k in nd['name'] for k in only): continue
        sk = j['skins'][nd['skin']]; ibm = acc(sk['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1); names = [j['nodes'][i]['name'] for i in sk['joints']]; names = ['head' if n == 'Head' else n for n in names]
        par = {}; [par.__setitem__(c, i) for i, n in enumerate(j['nodes']) for c in n.get('children', [])]; own = []
        for i, n in zip(sk['joints'], names):
            k = i; nm = n
            while nm not in BI: k = par[k]; nm = j['nodes'][k]['name']; nm = 'head' if nm == 'Head' else nm
            own.append(BI[nm])
        A = np.array([REST[own[i]] @ ibm[i] if names[i] in BI else REST[own[i]] @ np.linalg.inv(np.linalg.inv(ibm[names.index(BONES[own[i]] if BONES[own[i]] in names else names[i])])) for i in range(len(names))])
        for pr in j['meshes'][nd['mesh']]['primitives']:
            at = pr['attributes']; p = acc(at['POSITION']); jn = acc(at['JOINTS_0']).astype(int); w = acc(at['WEIGHTS_0']); w /= w.sum(1, keepdims=True); uv = acc(at['TEXCOORD_0'])[:, :2]; idx = acc(pr['indices']).astype(int).reshape(-1, 3); h = np.concatenate([p, np.ones((len(p), 1))], 1); q = np.zeros((len(p), 3)); D = np.zeros((len(p), len(BONES)), F32)
            for k in range(4): q += w[:, k:k + 1] * np.einsum('nij,nj->ni', A[jn[:, k]][:, :3], h); np.add.at(D, (np.arange(len(p)), np.array(own)[jn[:, k]]), w[:, k])
            P.append(q @ GL2BL.T); F.append(idx + o); U.append(uv * [1, -1] + [0, 1]); W.append(D); skin = 'Regular' in j['materials'][pr['material']]['name']; M += [mat0 + (1 if skin else 0)] * len(idx); o += len(p)
    P = np.concatenate(P); F = np.concatenate(F); U = np.concatenate(U); W = np.concatenate(W); _, first, inv = np.unique(np.rint(P * 20000).astype(np.int64), axis=0, return_index=True, return_inverse=True); inv = inv.ravel(); V = P[first]; W = W[first]; G = inv[F]; ok = (G[:, 0] != G[:, 1]) & (G[:, 1] != G[:, 2]) & (G[:, 0] != G[:, 2]); M = np.array(M)[ok]
    ob = obj_from(name or os.path.basename(file), V, G[ok], U[F[ok]].reshape(-1, 2), M); set_weights(ob, W, BONES); cleanup_faces(ob); return ob
def cleanup_faces(ob):
    """triangles back to quads where the source had them, so that subdivision and folds behave"""
    bm = bmesh.new(); bm.from_mesh(ob.data); bmesh.ops.join_triangles(bm, faces=bm.faces, cmp_seam=False, cmp_sharp=False, cmp_uvs=True, cmp_vcols=False, cmp_materials=False, angle_face_threshold=math.radians(35), angle_shape_threshold=math.radians(40)); bm.to_mesh(ob.data); bm.free(); ob.data.update()
MANNEQUIN = '/home/user/mesh2motion/mesh2motion-app/static/assets/human/model.glb'
def mannequin(name='mannequin'):
    """smooth CC0 mannequin on the same skeleton: collision body for draping and the source of head and neck weights"""
    before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=MANNEQUIN); new = [o for o in bpy.data.objects if o not in before]; m = max((o for o in new if o.type == 'MESH' and not o.name.startswith('Ico')), key=lambda o: len(o.data.vertices)); arm = next(o for o in new if o.type == 'ARMATURE'); bpy.context.view_layer.update()
    V = verts(m); V = (np.c_[V, np.ones(len(V))] @ np.array(m.matrix_world).T)[:, :3]; F = [tuple(p.vertices) for p in m.data.polygons]; bn = {b.name: (arm.matrix_world @ b.matrix_local) for b in arm.data.bones}; W = np.zeros((len(V), len(BONES)), F32); gi = {}
    for g in m.vertex_groups:
        n = 'head' if g.name in ('Head', 'head') else g.name
        while n not in BI: b = arm.data.bones[n].parent; n = 'head' if b.name == 'Head' else b.name
        gi[g.index] = BI[n]
    for v in m.data.vertices:
        for g in v.groups: W[v.index, gi[g.group]] += g.weight
    hd = np.array((bn.get('head') or bn['Head']).translation); log('mannequin head joint', hd.round(3), 'ours', joint('head').round(3)); [bpy.data.objects.remove(o) for o in new]; _, first, inv = np.unique(np.rint(V * 20000).astype(np.int64), axis=0, return_index=True, return_inverse=True); inv = inv.ravel(); F = [tuple(inv[i] for i in f) for f in F]; F = [f for f in F if len(set(f)) == len(f)]; o = obj_from(name, V[first], F); set_weights(o, W[first], BONES); return o
