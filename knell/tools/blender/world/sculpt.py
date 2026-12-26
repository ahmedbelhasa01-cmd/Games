"""Signed-distance sculpting -> surface nets -> Blender decimate. Templates are cached in the scratch folder by source hash."""
import numpy as np, math, os, hashlib, pickle, inspect
from scipy import ndimage as nd
from geo import nrm, TILE, rotX, rotY, rotZ, facenorm
CACHE = os.environ.get('SCULPT_CACHE', '/tmp/claude-0/s/484355897696/scratchpad/world/cache'); os.makedirs(CACHE, exist_ok=True)
_vol = None
def n3(p, f=1.0, s=0):
    """smooth 3D noise about -1..1"""
    global _vol
    if _vol is None: v = np.random.default_rng(5).standard_normal((64, 64, 64)); v = nd.gaussian_filter(v, 1.1, mode='wrap'); _vol = (v / v.std() * 0.45).astype(np.float32)
    q = np.asarray(p, float) * f * 2.4 + s * 13.7; return nd.map_coordinates(_vol, [q[..., 0].ravel(), q[..., 1].ravel(), q[..., 2].ravel()], order=1, mode='grid-wrap').reshape(q.shape[:-1])
Ln = lambda v: np.linalg.norm(v, axis=-1)
def smin(a, b, k): h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1); return b * (1 - h) + a * h - k * h * (1 - h)
def smax(a, b, k): return -smin(-a, -b, k)
def capsule(p, a, b, r, r2=None): a = np.array(a, float); b = np.array(b, float); d = b - a; h = np.clip(((p - a) @ d) / (d @ d), 0, 1); return Ln(p - a - h[..., None] * d) - (r if r2 is None else r + (r2 - r) * h)
def ell(p, c, r, R=None): q = p - np.array(c, float); q = q @ R if R is not None else q; r = np.array(r, float); k0 = Ln(q / r); k1 = Ln(q / (r * r)); return k0 * (k0 - 1) / np.maximum(k1, 1e-6)
def boxd(p, c, h, r=0.0, R=None): q = p - np.array(c, float); q = q @ R if R is not None else q; q = np.abs(q) - np.array(h, float) + r; return Ln(np.maximum(q, 0)) + np.minimum(np.max(q, -1), 0) - r
def torus(p, c, R0, r, ax=1): q = p - np.array(c, float); o = [i for i in range(3) if i != ax]; return np.hypot(np.hypot(q[..., o[0]], q[..., o[1]]) - R0, q[..., ax]) - r
def nets(f, lo, hi, res):
    lo = np.array(lo, float); hi = np.array(hi, float); n = np.ceil((hi - lo) / res).astype(int) + 1; ax = [lo[i] + np.arange(n[i]) * res for i in range(3)]; G = np.stack(np.meshgrid(*ax, indexing='ij'), -1); v = f(G).astype(np.float32); s = v < 0; c = tuple(np.array(v.shape) - 1); cnt = np.zeros(c, np.int32); acc = np.zeros(c + (3,), np.float32)
    for a in range(3):                                                              # edge crossings summed into the cells they touch
        s0 = [slice(None)] * 3; s1 = [slice(None)] * 3; s0[a] = slice(0, -1); s1[a] = slice(1, None); v0, v1 = v[tuple(s0)], v[tuple(s1)]; x = s[tuple(s0)] != s[tuple(s1)]; t = np.where(x, v0 / np.where(x, v0 - v1, 1), 0); b, d = [o for o in range(3) if o != a]
        for i in (0, 1):
            for j in (0, 1): q = [slice(None)] * 3; q[b] = slice(i, c[b] + i); q[d] = slice(j, c[d] + j); xx = x[tuple(q)]; cnt += xx; acc[..., a] += np.where(xx, t[tuple(q)], 0); acc[..., b] += xx * i; acc[..., d] += xx * j
    on = cnt > 0; idx = np.full(c, -1, np.int64); idx[on] = np.arange(on.sum()); I = np.stack(np.nonzero(on), -1); P = lo + (I + acc[on] / cnt[on][:, None]) * res; F = []; e = np.eye(3, dtype=int); g = lambda u: idx[u[:, 0], u[:, 1], u[:, 2]]
    for a in range(3):
        b, d = (a + 1) % 3, (a + 2) % 3; s0 = [slice(None)] * 3; s1 = [slice(None)] * 3; s0[a] = slice(0, -1); s1[a] = slice(1, None); w = np.stack(np.nonzero(s[tuple(s0)] != s[tuple(s1)]), -1); w = w[(w[:, b] > 0) & (w[:, d] > 0) & (w[:, b] < c[b]) & (w[:, d] < c[d])]; A, B, C, D = g(w), g(w - e[b]), g(w - e[b] - e[d]), g(w - e[d]); ins = s[w[:, 0], w[:, 1], w[:, 2]]; q = np.where(ins[:, None], np.stack([A, B, C, D], -1), np.stack([D, C, B, A], -1)); F.append(np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]))
    return P, np.concatenate(F)
def largest(P, F):
    """drops crumbs that float off the main body"""
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    n, l = connected_components(coo_matrix((np.ones(len(F) * 2), (np.r_[F[:, 0], F[:, 1]], np.r_[F[:, 1], F[:, 2]])), (len(P), len(P))), False)
    if n == 1: return P, F
    k = np.argmax(np.bincount(l)); F = F[l[F[:, 0]] == k]; u, i = np.unique(F, return_inverse=True); return P[u], i.reshape(-1, 3)
def grad(f, P, e=0.004): return nrm(np.stack([f(P + d) - f(P - d) for d in np.eye(3) * e], -1))
def decimate(P, F, tris):
    import bpy
    if len(F) <= tris: return P, F
    me = bpy.data.meshes.new('d'); me.from_pydata(P.tolist(), [], F.tolist()); o = bpy.data.objects.new('d', me); bpy.context.scene.collection.objects.link(o); m = o.modifiers.new('d', 'DECIMATE'); m.ratio = tris / len(F); e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()); q = e.to_mesh(); q.calc_loop_triangles(); V = np.zeros(len(q.vertices) * 3, np.float32); q.vertices.foreach_get('co', V); T = np.zeros(len(q.loop_triangles) * 3, np.int32); q.loop_triangles.foreach_get('vertices', T); e.to_mesh_clear(); bpy.data.objects.remove(o); bpy.data.meshes.remove(me); return V.reshape(-1, 3).astype(float), T.reshape(-1, 3).astype(np.int64)
def boxsplit(P, N, F, til, extra=None):
    """box-projected UVs with vertices doubled where the projection axis changes"""
    fn = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]); a = np.argmax(np.abs(fn), 1); u, inv = np.unique((F * 3 + a[:, None]).ravel(), return_inverse=True); v = u // 3; ax = u % 3; Q = P[v]; U = np.where((ax == 0)[:, None], Q[:, [2, 1]], np.where((ax == 1)[:, None], Q[:, [0, 2]], Q[:, [0, 1]])) / til; r = dict(P=Q, N=N[v], U=U, F=inv.reshape(-1, 3))
    if extra is not None: r['face'] = extra[v]
    return r
def solid(name, f, lo, hi, res, tris, mat='ashlar', key='', soft=0.004):
    """mesh of an SDF as a template dict; hollows go to 0 in the face channel"""
    h = hashlib.md5(('2' + name + inspect.getsource(f) + str((lo, hi, res, tris, mat, key, soft))).encode()).hexdigest()[:12]; fn = f'{CACHE}/{name}_{h}.pkl'
    if os.path.exists(fn): return pickle.load(open(fn, 'rb'))
    P, F = largest(*nets(f, lo, hi, res)); P, F = decimate(P, F, tris); g = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]); N = grad(f, P, max(soft, res * 0.5))
    if np.einsum('ij,ij->', g, N[F[:, 0]]) < 0: F = F[:, ::-1]
    k = np.clip(1.0 + 1.6 * (f(P + N * 0.03) - 0.03) / 0.03, 0, 1); t = boxsplit(P, N, F, TILE.get(mat, 2), k); t['mat'] = mat; pickle.dump(t, open(fn, 'wb')); print('  sculpt', name, len(t['F'])); return t

# ---------------------------------------------------------------- pieces
def chunks():
    """broken masonry, a face or two still dressed; unit size about 1 m"""
    out = []
    for i in range(9):
        r = np.random.default_rng(200 + i); pl = [(nrm(r.normal(0, 1, 3)), r.uniform(.30, .46)) for _ in range(9)]; sq = r.uniform([.42, .26, .30], [.5, .42, .46])
        def f(p, i=i, pl=pl, sq=sq):
            d = boxd(p, (0, 0, 0), sq, 0.03)
            for n, o in pl: d = smax(d, (p @ n) - o + 0.035 * n3(p, 2.2, i), 0.03)
            return d + 0.016 * n3(p, 4.5, i + 3) + 0.007 * n3(p, 10, i + 5)
        out.append(solid(f'chunk{i}', f, (-.6, -.6, -.6), (.6, .6, .6), 0.035, 84 if i < 6 else 150, 'rock' if i % 3 else 'ashlar', key=str((pl, sq.tolist()))))
    return out
def headstone(i):
    r = np.random.default_rng(300 + i); kind = i % 6; w = r.uniform(.27, .36); h = r.uniform(.95, 1.35) if kind != 4 else 1.4; t = r.uniform(.065, .09); br = r.uniform(.45, .8) if i in (5, 8, 10) else None; tilt = r.uniform(-.6, .6); r2 = r.random(3)
    def prof(x, y):
        ax = np.abs(x)
        if kind == 0: return np.where(y > h - w, np.hypot(ax, y - (h - w)) - w, ax - w)
        if kind == 1: R = w * 1.55; c = R - w; ys = h - math.sqrt(R * R - c * c); return np.where(y > ys, np.hypot(ax + c, y - ys) - R, ax - w)
        if kind == 2: s = w * .62; return np.minimum(np.where(y > h - s, np.hypot(ax, y - (h - s)) - s, ax - s), np.maximum(ax - w, y - (h - s * 1.15)))
        if kind == 3: return np.maximum(np.maximum(ax - w, y - h), -(np.hypot(ax - w, y - h) - w * .42))
        if kind == 4: a = w * .36; yc = h - w * 1.02; arm = np.minimum(np.maximum(ax - a, y - h), np.maximum(ax - w * 1.02, np.abs(y - yc) - a)); q = np.hypot(ax, y - yc); return np.minimum(np.minimum(arm, np.abs(q - w * .72) - w * .13), np.maximum(ax - (a + .10 * np.clip((yc - y) / h, 0, 1)), y - yc))
        return np.maximum(ax - w * (1 - .12 * np.clip(y / h, 0, 1)), y - h)
    def f(p):
        q = p + 0.010 * np.stack([n3(p, 2, i), n3(p, 2, i + 20), n3(p, 2.4, i + 40)], -1); x, y, z = q[..., 0], q[..., 1], q[..., 2]; d2 = np.maximum(prof(x, y), -y - .35); e = np.minimum(d2, 0); front = z - t; d = smax(d2, np.abs(z) - t, .022)
        if kind != 5: d = np.maximum(d, front + .016 * np.clip((-e - .045) / .012, 0, 1) * (z > 0))
        yb = h * .62; s = w * .42; bx = np.abs(x) / s; by = (y - yb) / s; bell = np.maximum(bx - (.34 + .5 * np.clip(-by * .5 + .1, 0, 1) ** 1.5), np.abs(by) - .8) * s     # a bell cut in relief, always without a clapper
        if kind != 4 and i % 3 != 1: d = np.minimum(d, smax(bell, np.abs(z - t + .010) - .012, .008))
        if i % 4 == 2: d = smax(d, -(ell(q, (w * .9, h * r2[0], t), (.09, .11, .06))), .02)
        if br is not None: d = smax(d, (y - h * br) + tilt * x + 0.05 * n3(p, 3.5, i + 7) + .02 * n3(p, 9, i), .012)
        return d + 0.0045 * n3(p, 7, i + 9) + 0.003 * n3(p, 16, i + 11)
    return solid(f'head{i}', f, (-.48, -.36, -.16), (.48, 1.5, .16), 0.0155, 470 if br is None else 330, 'ashlar', key=str((w, h, t, br, tilt, kind, r2[0])))
def saint(i):
    """headless saint, weathered: heavy vestment folds, hands at the breast or gone. Stands 1.6 m to the neck"""
    r = np.random.default_rng(400 + i); ph = r.uniform(0, 6, 4); hold = i % 3; sway = r.uniform(-.05, .05); r3 = r.choice([-1, 1], 2)
    def f(p):
        q = p.copy(); y = q[..., 1]; q[..., 0] = q[..., 0] - sway * np.sin(np.clip(y / 1.8, 0, 1) * 3); x, z = q[..., 0], q[..., 2]; th = np.arctan2(x, z); k = np.clip(y / 1.45, 0, 1.15); a = np.interp(k, [0, .1, .45, .7, .88, 1.0, 1.15], [.335, .31, .255, .235, .255, .20, .09]); b = np.interp(k, [0, .1, .45, .7, .88, 1.0, 1.15], [.27, .25, .205, .185, .175, .14, .08])
        low = np.clip(1.15 - k * 1.05, 0, 1); w = th * 6.5 + 1.3 * np.sin(th * 2 + ph[0]) + .8 * np.sin(y * 2.1 + ph[1]); fold = np.abs(np.sin(w)) ** .75 - .6; w2 = th * 11 + 2 * np.sin(th * 3 + ph[2]) + y * 1.6; rr = np.hypot(x / a, z / b); body = (rr - 1) * np.minimum(a, b) - (.036 * fold + .013 * np.sin(w2)) * low ** .7; body = np.maximum(body, np.abs(y - .72) - .82); body = body - np.abs(np.sin(y * 9 + 2.4 * np.cos(th + ph[3]) - 2.2 * np.abs(th))) ** 1.5 * .02 * np.clip((k - .35) * 4, 0, 1) * np.clip((.95 - k) * 6, 0, 1); d = smin(body, ell(q, (0, 1.40, -.01), (.255, .105, .15)), .07)
        for s in (-1, 1):
            if hold == 2 and s == 1: d = smin(d, capsule(q, (s * .235, 1.38, 0), (s * .285, 1.16, .03), .072, .078), .03); d = smax(d, -(ell(q, (s * .31, 1.09, .03), (.1, .06, .12)) + .02 * n3(p, 6, i)), .01); continue
            el = (s * .295, 1.09, .05); hd = (s * .045, 1.17 + .03 * s, .235); d = smin(d, capsule(q, (s * .235, 1.38, 0), el, .072, .074), .04); d = smin(d, capsule(q, el, hd, .070, .040), .03); d = smin(d, capsule(q, (s * .27, 1.02, .08), (s * .16, .80 - .05 * s, .15), .055, .035) - .010 * np.sin(y * 40 + s), .045); d = smin(d, ell(q, hd, (.045, .085, .032)), .012)
        if hold == 1: d = np.minimum(d, boxd(q, (0, 1.10, .27), (.10, .13, .035), .012))
        d = smin(d, np.hypot(np.hypot(x / 1.15, (z + .01)) - .105, (y - 1.485 + .10 * z) * 1.25) - .042 + .008 * np.sin(th * 7 + 1), .03); d = smin(d, np.maximum(np.hypot(x, z + .01) - .068, y - 1.60), .025); d = smax(d, y - 1.575 - .35 * x * r3[0] + .03 * n3(p, 6, i + 5), .012)
        return d + .0055 * n3(p, 6, i + 2) + .0035 * n3(p, 14, i + 3) + .012 * np.maximum(n3(p, 2.6, i + 9) - .35, 0)
    return solid(f'saint{i}', f, (-.5, -.12, -.42), (.5, 1.72, .46), 0.0165, 1900, 'ashlar', key=str((ph, hold, sway, r3)))
def skull(tris=420):
    def f(p):
        x, y, z = np.abs(p[..., 0]), p[..., 1], p[..., 2]; q = np.stack([x, y, z], -1); d = ell(q, (0, .035, -.022), (.070, .072, .088)); d = smin(d, ell(q, (0, .012, .035), (.055, .055, .055)), .02); d = smin(d, boxd(q, (0, -.035, .052), (.034, .040, .026), .015), .022); d = smin(d, capsule(q, (.050, -.012, .052), (.058, -.018, -.005), .009, .007), .010); d = smin(d, capsule(q, (.050, -.040, .008), (.018, -.085, .062), .012, .011), .008); d = smin(d, ell(q, (0, -.088, .064), (.022, .011, .013)), .01)
        d = smax(d, -ell(q, (.029, .008, .082), (.0195, .0185, .028)), .006); nose = np.maximum(x + (y + .022) * .55 - .010, -(y + .040)); d = smax(d, -np.maximum(nose, .055 - z), .004); d = smax(d, -boxd(q, (0, -.0665, .07), (.026, .0022, .03)), .002); d = d + np.where((np.abs(y + .0665) < .013) & (z > .05), .0016 * np.abs(np.sin(p[..., 0] * 400)), 0); d = smax(d, -ell(q, (.075, .0, .012), (.020, .030, .030)), .012); return d + .0012 * n3(p, 22, 1)
    return solid('skull', f, (-.095, -.115, -.125), (.095, .125, .115), 0.0052, tris, 'bone', soft=.002)
def femur(tris=130):
    def f(p):
        y = p[..., 1]; q = p.copy(); q[..., 2] = q[..., 2] - .012 * np.sin(y * 7); d = capsule(q, (0, -.19, 0), (0, .19, 0), .0135); d = smin(d, ell(q, (.018, -.205, 0), (.020, .019, .024)), .014); d = smin(d, ell(q, (-.018, -.205, 0), (.020, .019, .024)), .014); d = smin(d, ell(q, (.030, .212, 0), (.022, .022, .022)), .015); return smin(d, ell(q, (-.014, .200, 0), (.018, .024, .017)), .015)
    return solid('femur', f, (-.06, -.25, -.05), (.07, .25, .05), 0.008, tris, 'bone', soft=.003)
def anchor():
    def f(p):
        x, y, z = p[..., 0], p[..., 1], p[..., 2]; ax = np.abs(x); d = boxd(p, (0, .85, 0), (.055, .85, .045), .02); a = np.arctan2(ax, -(y - .75)); rr = np.hypot(x, y - .75); arc = np.maximum(np.maximum(np.abs(rr - .78) - (.075 - .03 * np.clip(a / 1.15, 0, 1)), np.abs(z) - .05), a - 1.12); d = smin(d, arc, .05); d = np.minimum(d, boxd(np.stack([ax, y, z], -1), (.735, .455, 0), (.022, .16, .12), .01, rotZ(-.72))); d = np.minimum(d, capsule(p, (0, 1.52, -.62), (0, 1.52, .62), .062, .05)); d = np.minimum(d, torus(p, (0, 1.80, 0), .12, .022, 2)); return d + .010 * n3(p, 5, 3) + .005 * n3(p, 13, 4)
    return solid('anchor', f, (-.95, -.15, -.72), (.95, 2.0, .72), 0.028, 1200, 'iron')
def stack(i):
    """sea stack for the horizon, unit height"""
    l = np.random.default_rng(500 + i).uniform(.5, .9)
    def f(p):
        y = p[..., 1]; w = np.interp(y, [-.1, .05, .25, .6, .85, 1.0], [.62, .42, .30, .27 * l + .05, .22 * l + .03, .02]); q = p + .10 * np.stack([n3(p, .9, i), 0 * y, n3(p, .9, i + 9)], -1); d = np.hypot(q[..., 0], q[..., 2] * (.7 + l * .5)) - w; return (d + .02 * np.sin(y * 34 + 3 * n3(p, 1.2, i)) + .07 * n3(p, 2.6, i + 3) + .03 * n3(p, 7, i + 4)) * .8
    return solid(f'stack{i}', f, (-.9, -.12, -.9), (.9, 1.15, .9), 0.045, 600, 'rock', key=str(l))
