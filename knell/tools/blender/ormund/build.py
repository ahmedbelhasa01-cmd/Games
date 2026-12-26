"""Assemble Ormund: geometry + skin weights + lattices + baked vertex occlusion -> public/models/ormund/ormund.glb. Textures: tex.py."""
from dress import *
import bell as BL, barnacle as BC
BELL_POS, BELL_TILT, BELL_ROLL, BELL_K = np.array([.004, 1.494, .066]), np.radians(8), np.radians(-3.5), 1.15
# bell atlas (2048): the outside wraps the full width, everything else sits in strips under it
def RB(y0, y1, x0=0, x1=2048): return (x0 / 2048, y0 / 2048, x1 / 2048, y1 / 2048)
EUV = dict(outer=RB(4, 1244), inner=RB(1252, 1560), edge=RB(1568, 1660), lip=RB(1668, 1760), crown=RB(1768, 2044, 4, 1360), barn=RB(1768, 2044, 1376, 2044))
def remap(p, g): p.uv = np.stack([g[0] + (g[2] - g[0]) * p.uv[:, 0], g[1] + (g[3] - g[1]) * p.uv[:, 1]], 1); return p
def mirrored(p, weld=True):
    q = p.copy().xf(R=np.diag([-1.0, 1, 1])); q.w = [(swap(b), w) for b, w in q.w]; m = merge([p, q]); n = len(p.V)
    if weld: c = np.abs(p.V[:, 0]) < 1e-7; m.grp[n:][c] = m.grp[:n][c]; m.N = None; m.normals()
    return m
def bell_parts():
    o, i, ws, (Q1, Q2, CP, CW, CE) = BL.build(); R = rotm((0, 0, 1), BELL_ROLL) @ rotm((1, 0, 0), BELL_TILT); cr = BL.canons(); rs = np.random.RandomState(5); per = 2 * np.pi * BL.RM
    from scipy.spatial import cKDTree; live = CW[:, 1] > .012; tree = cKDTree(CP[live]); q = np.stack([(o.uv[:, 0] - .5) * per, o.uv[:, 1] * BL.SMAX], 1); d = np.min([tree.query(q + [k * per, 0])[0] for k in (-1, 0, 1)], 0); o.fx[:, 2] = np.exp(-d / .055)
    i.fx[:, 0] = 1; i.fx[:, 1] = 1 - i.uv[:, 1]
    for w in ws: w.fx[:, 3] = np.clip(w.uv[:, 1] * 1.6 - .6, 0, 1) * (w.zone == 'edge'); w.fx[:, 1] = 1 - np.clip(w.V[:, 1] / .42, 0, 1); w.fx[:, 0] = np.where(w.uv[:, 1] > .75, .6, 0) * (w.zone == 'edge')
    th, y = (o.uv[:, 0] - .5) * 2 * np.pi, o.V[:, 1]; dens = np.exp(-((th + 1.25) / .55) ** 2) * np.clip(1.25 - y / .20, 0, 1) + .35 * np.exp(-((th - 2.2) / .4) ** 2) * np.clip(1 - y / .12, 0, 1); bc = BC.colony(*BC.scatter(o, dens ** 1.5, 78, rs), rs, EUV['barn'], .0045, .0135)
    for p in [o, i, *ws, *cr]: remap(p, EUV[p.zone])
    out = [o, i, *ws, *cr]
    for b in bc: b.zone = 'barn'
    for p in out + bc: p.xf(R=R, t=BELL_POS, k=BELL_K); p.bone('bell')
    return out + bc
def names_of(p): return [b for b, w in p.w if np.max(w) > .003]
def skin_parts():
    ps = []
    for k, V, T, uv, g in unwrap(SKIN_V0): p = Part(V, T, uv, grp=g); bind(p); ps.append(mirrored(p, k != 'hand'))
    return ps
def occlusion(parts, movable, n=22, far=.42):
    """vertex occlusion of the whole dressed figure in the bind pose; `movable` parts are lit but do not shadow"""
    import bpy; from mathutils.bvhtree import BVHTree; A = merge(parts); tree = BVHTree.FromPolygons(A.V.tolist(), A.T.tolist()); rs = np.random.RandomState(2); u, a = np.sqrt((np.arange(n) + .5) / n), np.arange(n) * 2.399963; H = np.stack([u * np.cos(a), u * np.sin(a), np.sqrt(1 - u * u)], 1)
    for p in parts + movable:
        p.normals(); uq, f, inv = np.unique(p.grp, return_index=True, return_inverse=True); V, N = p.V[f] + p.N[f] * .004, p.N[f]; t = np.cross(N, np.where(np.abs(N[:, 1:2]) < .9, [[0, 1.0, 0]], [[1.0, 0, 0]])); t /= np.linalg.norm(t, axis=1, keepdims=True) + 1e-9; b = np.cross(N, t); ao = np.empty(len(f))
        for i in range(len(f)):
            D = H[:, :1] * t[i] + H[:, 1:2] * b[i] + H[:, 2:] * N[i]; s = 0.0
            for d in D.tolist():
                h = tree.ray_cast(V[i].tolist(), d, far)[3]
                if h is not None: s += 1 - .75 * h / far
            ao[i] = 1 - s / n
        p.col[:, :3] = (.18 + .82 * np.clip(ao, 0, 1) ** 1.15)[inv][:, None]
if __name__ == '__main__':
    import time; t0 = time.time(); M = {}; sk = skin_parts(); wr = wraps(); hn = harness() + bandolier()
    for p in hn: p.fx[:, 0] = 1
    for p in wr[:2]: p.fx[:, 0] = .8
    bd = sk + wr + hn + leg_wraps(1) + leg_wraps(-1); print('trims', sum(len(p.T) for p in bd[3:]), round(time.time() - t0, 1)); cs, specs = cloths()
    for p in cs:
        v = p.uv; g = CUV[p.kind if p.kind != 'mantle' else 'mantle_l' if p.V[:, 0].mean() > 0 else 'mantle_r']; k = (v[:, 1] - g[1]) / (g[3] - g[1]); p.fx[:, 0] = {'skirt': k, 'under': .45 + .55 * k, 'scap': k, 'shroud': k * .9}.get(p.kind, 0 * k); p.fx[:, 1] = p.kind in ('mantle', 'bodice')
    bp = bell_parts(); gp = gear.yoke() + gear.wheel(); rs = np.random.RandomState(9)
    for p in gp: p.fx[:, 0] = float(p.uv[:, 0].min() >= gear.UV['rope'][0] - 1e-6 and p.uv[:, 1].max() <= gear.UV['rope'][3] + 1e-6 and p.uv[:, 1].min() >= gear.UV['rope'][1] - 1e-6)
    oak = gp[0]; x, y = oak.V[:, 0], oak.V[:, 1]; dn = sstep(.30, .80, x) + .8 * (1 - sstep(-.70, -.50, x)); gp += [b.bone('yoke') for b in BC.colony(*BC.scatter(oak, dn, 60, rs), rs, gear.UV['barn'], .005, .013)]
    cl = gear.clapper(); w = cl[0]; r = np.hypot(w.V[:, 0], w.V[:, 2]); dn = (r > .06) * (np.abs(w.V[:, 1] - 1.02) > .07) * (.15 + np.exp(-((np.arctan2(w.V[:, 2], w.V[:, 0]) - 2.0) / .8) ** 2)) * (w.V[:, 1] > .66) * (w.V[:, 1] < 1.17); cl += BC.colony(*BC.scatter(w, dn, 64, rs), rs, gear.UV['barn'], .005, .0135)
    if '--noao' not in sys.argv: occlusion(bd + cs + bp + gp, []); occlusion(cl, [])
    if '--tint' in sys.argv: # flat colours, for looking at shapes before there are textures
        T_ = {'skirt': (.10, .10, .11), 'under': (.05, .05, .05), 'scap': (.30, .28, .23), 'shroud': (.07, .07, .08), 'bodice': (.10, .10, .11), 'mantle': (.13, .12, .12)}
        for ps, c in ((sk, (.42, .39, .33)), (bd[3:], (.24, .20, .15)), (bp, (.16, .15, .10)), (gp, (.12, .10, .08)), (cl, (.20, .19, .17))):
            for p in ps: p.col[:, :3] *= c
        for p in cs: p.col[:, :3] *= T_[p.kind]
    for n, ps in (('body', bd), ('cloth', cs), ('bell', bp), ('gear', gp)): m = merge(ps); M[n] = (m, names_of(m))
    M['clapper'] = (merge(cl), None); print('body volume', round(flipcheck(M['body'][0]), 4))
    ex = dict(cloth=specs, strands=gear.STR, bell=dict(pos=BELL_POS.tolist(), tilt=float(BELL_TILT), roll=float(BELL_ROLL), k=BELL_K), hand=HAND); write_glb(os.path.join(OUT, 'ormund.glb'), M, ex); print(round(time.time() - t0, 1), 's')
