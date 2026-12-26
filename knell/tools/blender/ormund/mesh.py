"""Low-poly parts: corner-less vertex soup with uv, weights and morphs; merging, normals/tangents, GLB writing."""
from lib import *
import struct
class Part:
    """V (n,3) T (m,3) uv (n,2); w: list of (bone name, weight array) or a single bone name; morph: optional displacement; col: AO/tint multiplier"""
    def __init__(s, V, T, uv=None, w=None, col=None, morph=None, N=None, grp=None, fx=None):
        s.V = np.asarray(V, float).reshape(-1, 3); T = np.asarray(T, int); s.T = np.concatenate([T[:, [0, 1, 2]], T[:, [0, 2, 3]]]) if T.shape[1] == 4 else T; n = len(s.V)
        s.uv = np.zeros((n, 2)) if uv is None else np.asarray(uv, float); s.w = [(w, np.ones(n))] if isinstance(w, str) else (w or []); s.col = np.ones((n, 4)) if col is None else (np.hstack([col, np.ones((n, 1))]) if col.shape[1] == 3 else col); s.morph = np.zeros((n, 3)) if morph is None else morph
        s.fx = np.zeros((n, 4)) if fx is None else np.asarray(fx, float)  # shader masks (_FX)
        s.N = N; s.grp = np.arange(n) if grp is None else np.asarray(grp)  # grp: vertices split only for uv share a smoothing id
    def copy(s): return Part(s.V.copy(), s.T.copy(), s.uv.copy(), [(b, w.copy()) for b, w in s.w], s.col.copy(), s.morph.copy(), None if s.N is None else s.N.copy(), s.grp.copy(), s.fx.copy())
    def xf(s, R=None, t=(0, 0, 0), k=1.0):
        R = np.eye(3) if R is None else np.asarray(R); s.V = (s.V * k) @ R.T + np.asarray(t); s.morph = (s.morph * k) @ R.T
        if s.N is not None: s.N = s.N @ R.T
        if np.linalg.det(R) < 0: s.T = s.T[:, ::-1]
        return s
    def bone(s, b): s.w = [(b, np.ones(len(s.V)))]; return s
    def normals(s, force=False):
        if s.N is None or force:
            n = vnormals(s.V, s.T); g = np.zeros((s.grp.max() + 1, 3))
            for a in range(3): g[:, a] = np.bincount(s.grp, area_n(s)[:, a], len(g))
            n = g[s.grp]; s.N = n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-12)
        return s
def area_n(s):
    n = np.zeros_like(s.V); fn = np.cross(s.V[s.T[:, 1]] - s.V[s.T[:, 0]], s.V[s.T[:, 2]] - s.V[s.T[:, 0]])
    for c in range(3):
        for a in range(3): n[:, a] += np.bincount(s.T[:, c], fn[:, a], len(s.V))
    return n
def merge(parts):
    o, V, T, uv, col, mo, N, grp, fx, go = 0, [], [], [], [], [], [], [], [], 0; tot = sum(len(p.V) for p in parts); W = {}
    for p in parts:
        p.normals(); n = len(p.V); V.append(p.V); T.append(p.T + o); uv.append(p.uv); col.append(p.col); mo.append(p.morph); N.append(p.N); fx.append(p.fx); grp.append(p.grp + go); go += p.grp.max() + 1
        for b, w in p.w: W.setdefault(b, np.zeros(tot))[o:o + n] += w
        o += n
    return Part(np.vstack(V), np.vstack(T), np.vstack(uv), list(W.items()), np.vstack(col), np.vstack(mo), np.vstack(N), np.concatenate(grp), np.vstack(fx))
def tangents(p):
    a, b, c = p.V[p.T[:, 0]], p.V[p.T[:, 1]], p.V[p.T[:, 2]]; ua, ub, uc = p.uv[p.T[:, 0]], p.uv[p.T[:, 1]], p.uv[p.T[:, 2]]; e1, e2, d1, d2 = b - a, c - a, ub - ua, uc - ua; det = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]; s = np.sign(det) + (det == 0)
    t = (e1 * d2[:, 1:] - e2 * d1[:, 1:]) * s[:, None]; bt = (e2 * d1[:, :1] - e1 * d2[:, :1]) * s[:, None]; ar = np.linalg.norm(np.cross(e1, e2), axis=1); t = t / (np.linalg.norm(t, axis=1, keepdims=True) + 1e-20) * ar[:, None]; bt = bt / (np.linalg.norm(bt, axis=1, keepdims=True) + 1e-20) * ar[:, None]; Tn, Bn = np.zeros_like(p.V), np.zeros_like(p.V)
    for k in range(3):
        for x in range(3): Tn[:, x] += np.bincount(p.T[:, k], t[:, x], len(p.V)); Bn[:, x] += np.bincount(p.T[:, k], bt[:, x], len(p.V))
    N = p.N; Tn = Tn - N * (Tn * N).sum(1, keepdims=True); l = np.linalg.norm(Tn, axis=1, keepdims=True); bad = l[:, 0] < 1e-12; Tn[bad] = np.cross(N[bad], [0.3, .9, .2]); Tn /= np.linalg.norm(Tn, axis=1, keepdims=True) + 1e-20; w = np.where((np.cross(N, Tn) * Bn).sum(1) < 0, -1.0, 1.0)
    return np.hstack([Tn, w[:, None]])
def weights4(p, names):
    M = np.zeros((len(p.V), max(4, len(names))), F); ix = {n: i for i, n in enumerate(names)}
    for b, w in p.w: M[:, ix[b]] += w
    k = np.argsort(-M, axis=1)[:, :4]; W = np.take_along_axis(M, k, 1); W /= W.sum(1, keepdims=True) + 1e-20; k[W < .002] = 0; W[W < .002] = 0; q = np.round(W * 255).astype(int); q[np.arange(len(q)), q.argmax(1)] += 255 - q.sum(1); return k.astype(np.uint8 if len(names) < 256 else np.uint16), q.astype(np.uint8)
def write_glb(fn, meshes, extras=None):
    """meshes: {name: (Part, bone names or None)}; positions stay float, the rest is packed"""
    bufs, views, acc, ms, nodes = [], [], [], [], []; off = 0
    def add(a, comp, typ, target=34962, norm=False, mm=False):
        nonlocal off; a = np.ascontiguousarray(a); st = a.dtype.itemsize * (a.shape[1] if a.ndim > 1 else 1); b = a.tobytes(); v = {'buffer': 0, 'byteOffset': off, 'byteLength': len(b), 'target': target}
        if target == 34962: v['byteStride'] = st
        views.append(v); bufs.append(b + b'\0' * (-len(b) % 4)); off += len(bufs[-1]); d = {'bufferView': len(views) - 1, 'componentType': comp, 'count': len(a), 'type': typ}
        if norm: d['normalized'] = True
        if mm: d['min'] = a.min(0).tolist(); d['max'] = a.max(0).tolist()
        acc.append(d); return len(acc) - 1
    s8 = lambda x: np.round(np.clip(x, -1, 1) * 127).astype(np.int8)
    for name, (p, names) in meshes.items():
        p.normals(); n = len(p.V); at = {'POSITION': add(p.V.astype(F), 5126, 'VEC3', mm=True), 'NORMAL': add(np.hstack([s8(p.N), np.zeros((n, 1), np.int8)]), 5120, 'VEC3', norm=True), 'TANGENT': add(s8(tangents(p)), 5120, 'VEC4', norm=True), 'TEXCOORD_0': add(p.uv.astype(F), 5126, 'VEC2'), 'COLOR_0': add(np.round(np.clip(p.col, 0, 1) * 255).astype(np.uint8), 5121, 'VEC4', norm=True)}
        if np.abs(p.fx).max() > 0: at['_FX'] = add(np.round(np.clip(p.fx, 0, 1) * 255).astype(np.uint8), 5121, 'VEC4', norm=True)
        if names: k, w = weights4(p, names); at['JOINTS_0'] = add(k, 5121 if k.dtype == np.uint8 else 5123, 'VEC4'); at['WEIGHTS_0'] = add(w, 5121, 'VEC4', norm=True)
        pr = {'attributes': at, 'indices': add(p.T.astype(np.uint16 if n < 65536 else np.uint32).ravel(), 5123 if n < 65536 else 5125, 'SCALAR', 34963)}
        if np.abs(p.morph).max() > 1e-6: pr['targets'] = [{'POSITION': add(p.morph.astype(F), 5126, 'VEC3', mm=True)}]
        ms.append({'name': name, 'primitives': [pr], 'extras': {'bones': names or []}}); nodes.append({'name': name, 'mesh': len(ms) - 1})
    j = {'asset': {'version': '2.0', 'generator': 'knell/ormund'}, 'scene': 0, 'scenes': [{'nodes': list(range(len(nodes)))}], 'nodes': nodes, 'meshes': ms, 'accessors': acc, 'bufferViews': views, 'buffers': [{'byteLength': off}], 'extras': extras or {}}
    js = json.dumps(j, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4); bn = b''.join(bufs)
    open(fn, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(bn)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(bn), 0x004E4942) + bn); print(os.path.basename(fn), {k: (len(p.V), len(p.T)) for k, (p, _) in meshes.items()}, 'tris', sum(len(p.T) for p, _ in meshes.values()), round((28 + len(js) + len(bn)) / 1e6, 2), 'MB')

# ---------------------------------------------------------------- generators
def frames(C, up=(0, 1, 0)):
    """parallel-transported frames along a polyline"""
    C = np.asarray(C, float); t = np.gradient(C, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True) + 1e-12; u = np.asarray(up, float); 
    if abs(u @ t[0]) > .95: u = np.array([0, 0, 1.0])
    n = u - t[0] * (u @ t[0]); n /= np.linalg.norm(n); Ns = [n]
    for i in range(1, len(C)):
        a, b = t[i - 1], t[i]; v = np.cross(a, b); c = a @ b; n = Ns[-1]
        if np.linalg.norm(v) > 1e-9: n = n + np.cross(v, n) + np.cross(v, np.cross(v, n)) / (1 + c + 1e-9)
        n = n - b * (n @ b); Ns.append(n / np.linalg.norm(n))
    Ns = np.array(Ns); return t, Ns, np.cross(t, Ns)
def sweep(C, r, seg=8, uvr=(0, 0, 1, 1), tile=None, caps=True, squash=None, up=(0, 1, 0), twist=0.0, closed=False, vrep=1):
    """tube along C; r scalar/array; uvr rectangle (u along length, v around); tile: metres of length per trim repeat (inserts seams)"""
    C = np.asarray(C, float); n = len(C); r = np.broadcast_to(np.asarray(r, float), (n,)); t, N, B = frames(C, up); L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(C, axis=0), axis=1))]); rows, us = [], []
    if tile is None: rows = [(i, L[i] / L[-1]) for i in range(n)]; brk = set()
    else:
        rows, brk, k = [], set(), 0; per = tile
        for i in range(n):
            f = L[i] / per
            while f - k > 1.0001 and i > 0: # start a new repeat at the previous ring
                pi = rows[-1][0]; k = L[pi] / per; rows.append((pi, 0.0)); brk.add(len(rows) - 1)
            rows.append((i, f - k))
        rows = [(i, min(u, 1.0)) for i, u in rows]
    ang = np.arange(seg + 1) / seg * 2 * np.pi; V, uv, grp, T = [], [], [], []; sq = squash or (1, 1)
    for i, u in rows:
        a = ang + twist * L[i]; V.append(C[i] + r[i] * (np.cos(a)[:, None] * N[i] * sq[0] + np.sin(a)[:, None] * B[i] * sq[1])); uv.append(np.stack([np.full(seg + 1, uvr[0] + (uvr[2] - uvr[0]) * u), uvr[1] + (uvr[3] - uvr[1]) * ang / (2 * np.pi)], 1)); grp.append(i * seg + np.arange(seg + 1) % seg)
    for j in range(len(rows) - 1):
        if j + 1 in brk: continue
        a = j * (seg + 1); b = a + seg + 1; q = np.arange(seg); T.append(np.stack([a + q, b + q, b + q + 1, a + q + 1], 1)[:, ::-1])
    p = Part(np.vstack(V), np.vstack(T), np.vstack(uv), grp=np.concatenate(grp)); axis = np.concatenate([np.full(seg + 1, i) for i, _ in rows]); p.axis = axis; p.center = C
    if caps and not closed:
        extra = []
        for e, ri, s in ((0, 0, 1), (n - 1, len(rows) - 1, -1)):
            ring = p.V[ri * (seg + 1):ri * (seg + 1) + seg]; c = C[e] - t[e] * s * r[e] * .25; q = Part(np.vstack([ring, c]), [[k, (k + 1) % seg, seg][::-1 if s < 0 else 1] for k in range(seg)], np.tile([uvr[0] + (uvr[2] - uvr[0]) * .5, uvr[1] + (uvr[3] - uvr[1]) * .5], (seg + 1, 1)) + np.vstack([np.stack([np.cos(ang[:-1]), np.sin(ang[:-1])], 1), [[0, 0]]]) * [abs(uvr[2] - uvr[0]) * .06, abs(uvr[3] - uvr[1]) * .4]); q.axis = np.full(seg + 1, e); extra.append(q)
        ax = np.concatenate([p.axis] + [q.axis for q in extra]); p = merge([p] + extra); p.axis = ax
    return p
def lathe(prof, seg, uvr=(0, 0, 1, 1), vs=None, flip=False, th0=np.pi):
    """profile [(r,y)] revolved about Y; u = theta (seam at th0), v along profile"""
    P = np.asarray(prof, float); L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]); vv = L / L[-1] if vs is None else np.asarray(vs); n = len(P); a = th0 + np.arange(seg + 1) / seg * 2 * np.pi
    V = np.stack([np.outer(P[:, 0], np.sin(a)), np.repeat(P[:, 1:2], seg + 1, 1), np.outer(P[:, 0], np.cos(a))], -1).reshape(-1, 3); uv = np.stack([np.tile(uvr[0] + (uvr[2] - uvr[0]) * np.arange(seg + 1) / seg, (n, 1)), np.repeat((uvr[1] + (uvr[3] - uvr[1]) * vv)[:, None], seg + 1, 1)], -1).reshape(-1, 2)
    i, j = np.meshgrid(np.arange(n - 1), np.arange(seg), indexing='ij'); a0 = (i * (seg + 1) + j).ravel(); T = np.stack([a0, a0 + 1, a0 + seg + 2, a0 + seg + 1], 1); T = T[:, ::-1] if flip else T; g = (np.arange(n)[:, None] * (seg + 1) + np.arange(seg + 1) % seg).ravel(); p = Part(V, T, uv, grp=g); return p
def sheet(P, uvr=(0, 0, 1, 1), flip=False):
    """grid of points (rows, cols, 3) -> part; v along rows, u along cols"""
    n, m = P.shape[:2]; i, j = np.meshgrid(np.arange(n - 1), np.arange(m - 1), indexing='ij'); a = (i * m + j).ravel(); T = np.stack([a, a + 1, a + m + 1, a + m], 1); T = T[:, ::-1] if flip else T; u, v = np.meshgrid(np.linspace(uvr[0], uvr[2], m), np.linspace(uvr[1], uvr[3], n)); return Part(P.reshape(-1, 3), T, np.stack([u, v], -1).reshape(-1, 2))
def box_sweep(C, w, h, uvr, bev=.15, up=(0, 1, 0), tile=None, segs=2):
    """bevelled rectangular bar along C; w (binormal) x h (normal), per point"""
    C = np.asarray(C, float); n = len(C); w = np.broadcast_to(w, (n,)); h = np.broadcast_to(h, (n,)); b = bev; sec = np.array([(1, 1 - b), (1 - b, 1), (0, 1.0), (-1 + b, 1), (-1, 1 - b), (-1, 0), (-1, -1 + b), (-1 + b, -1), (0, -1), (1 - b, -1), (1, -1 + b), (1, 0)]); m = len(sec); t, N, B = frames(C, up); L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(C, axis=0), axis=1))]); per = np.linalg.norm(np.diff(np.vstack([sec, sec[:1]]), axis=0), axis=1); vv = np.concatenate([[0], np.cumsum(per)]) / per.sum(); s2 = np.vstack([sec, sec[:1]])
    V = (C[:, None] + s2[None, :, :1] * w[:, None, None] / 2 * B[:, None] + s2[None, :, 1:] * h[:, None, None] / 2 * N[:, None]).reshape(-1, 3); u = L / L[-1]; uv = np.stack([np.repeat((uvr[0] + (uvr[2] - uvr[0]) * u)[:, None], m + 1, 1), np.tile(uvr[1] + (uvr[3] - uvr[1]) * vv, (n, 1))], -1).reshape(-1, 2)
    i, j = np.meshgrid(np.arange(n - 1), np.arange(m), indexing='ij'); a = (i * (m + 1) + j).ravel(); T = np.stack([a, a + 1, a + m + 2, a + m + 1], 1)[:, ::-1]; g = (np.arange(n)[:, None] * m + np.arange(m + 1) % m).ravel(); return Part(V, T, uv, grp=g)
def rotm(axis, a):
    x, y, z = np.asarray(axis, float) / np.linalg.norm(axis); c, s = np.cos(a), np.sin(a); C = 1 - c; return np.array([[c + x * x * C, x * y * C - z * s, x * z * C + y * s], [y * x * C + z * s, c + y * y * C, y * z * C - x * s], [z * x * C - y * s, z * y * C + x * s, c + z * z * C]])
def flipcheck(p):
    """signed volume; negative means inside out"""
    a, b, c = p.V[p.T[:, 0]], p.V[p.T[:, 1]], p.V[p.T[:, 2]]; return (np.cross(a, b) * c).sum() / 6
