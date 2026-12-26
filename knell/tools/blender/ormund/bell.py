"""The head: a long-waisted bronze bell, really cracked. Cracks are a graph of polylines cut into the wall; each side of a cut is
pulled apart by width/2 (phase one) and further by the morph target (phase two)."""
from lib import *
from mesh import *
from scipy.spatial import Delaunay, cKDTree
RM = .2  # metres per radian in the unrolled domain
PROF = [(.2755, 0), (.2765, .008), (.272, .022), (.262, .042), (.243, .072), (.224, .104), (.207, .145), (.1945, .190), (.1855, .240), (.1795, .290), (.1745, .335), (.167, .368), (.152, .392), (.127, .408), (.090, .417), (.048, .420)]
_pc = curve(PROF, 400); _ps = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(_pc, axis=0), axis=1))]); SMAX = _ps[-1]
def prof(s): return np.interp(s, _ps, _pc[:, 0]), np.interp(s, _ps, _pc[:, 1])
def s_of_y(y): return np.interp(y, _pc[:, 1], _ps)
def pt(x, s, off=0.0):
    r, y = prof(s); e = 1e-3; r1, y1 = prof(np.clip(s + e, 0, SMAX)); r0, y0 = prof(np.clip(s - e, 0, SMAX)); tr, ty = r1 - r0, y1 - y0; l = np.hypot(tr, ty) + 1e-12; nr, ny = ty / l, -tr / l; th = np.asarray(x) / RM; R = r + nr * off
    return np.stack([R * np.sin(th), y + ny * off, R * np.cos(th)], -1)
def wall(s): return np.interp(s, [0, .03, .10, .2, .36, .44, SMAX], [.020, .030, .021, .016, .016, .020, .022])
# (x, y, width now, width in phase two); y is height above the lip, x > 0 is his left
MAIN = [(-.030, 0, .088, .126), (-.004, .034, .064, .094), (-.026, .072, .036, .064), (.008, .112, .028, .056), (-.014, .152, .034, .064), (.014, .186, .060, .088), (.004, .214, .070, .100), (.026, .243, .040, .068), (.006, .284, .021, .046), (.032, .322, .014, .036), (.018, .358, .006, .030), (.036, .392, .000, .000)]
CRACKS = [('main', None, MAIN),
  ('brow_r', ('main', 6), [(-.036, .226, .036, .058), (-.074, .212, .022, .044), (-.112, .226, .010, .030), (-.146, .214, .000, .000)]),
  ('brow_l', ('main', 7), [(.066, .252, .018, .044), (.104, .240, .011, .032), (.136, .256, .000, .000)]),
  ('jaw_r', ('main', 2), [(-.064, .092, .016, .042), (-.100, .086, .008, .030), (-.134, .110, .000, .000)]),
  ('jaw_l', ('main', 3), [(.044, .100, .009, .026), (.078, .118, .000, .000)]),
  ('side_l', None, [(.262, 0, .0024, .046), (.250, .050, .0016, .034), (.276, .104, .0010, .026), (.256, .160, .0008, .024), (.284, .214, .0006, .018), (.266, .262, 0, 0)]), ('side_l2', ('side_l', 3), [(.216, .188, .0006, .016), (.186, .180, 0, 0)]),
  ('side_r', None, [(-.330, .322, 0, 0), (-.306, .270, .0008, .020), (-.332, .214, .0010, .026), (-.300, .160, .0010, .022), (-.322, .110, 0, 0)]), ('side_r2', ('side_r', 2), [(-.372, .230, .0008, .016), (-.404, .216, 0, 0)]),
  ('back', None, [(.560, 0, .0024, .040), (.584, .046, .0014, .030), (.556, .096, .0010, .026), (.590, .150, .0008, .022), (.566, .206, .0006, .016), (.590, .250, 0, 0)]), ('back2', ('back', 3), [(.540, .172, .0006, .014), (.508, .160, 0, 0)])]
def crack_graph():
    rs = np.random.RandomState(11); pts, wid, edges, ref = [], [], [], {}
    for name, start, poly in CRACKS:
        ctrl = [np.array([x, s_of_y(y), a, b]) for x, y, a, b in poly]; ids = []
        if start: prev = ref[start[0]][start[1]]; ids.append(prev); P0 = np.array([*pts[prev], poly[0][2], poly[0][3]]); first = False
        else: P0 = ctrl.pop(0); pts.append(P0[:2]); wid.append(P0[2:]); prev = len(pts) - 1; ids.append(prev)
        keys = [prev]
        for c in ctrl:
            d = c[:2] - P0[:2]; L = np.linalg.norm(d); n = max(1, int(round(L / .0125))); nrm = np.array([-d[1], d[0]]) / L
            for i in range(1, n + 1):
                q = P0 + (c - P0) * i / n; j = 0 if i == n else rs.uniform(-1, 1) * .0052; p = q[:2] + nrm * j; w = q[2:] * (1 if i == n else rs.uniform(.72, 1.25)); pts.append(p); wid.append(w); edges.append((prev, len(pts) - 1)); prev = len(pts) - 1
            keys.append(prev); P0 = c
        ref[name] = keys
    return np.array(pts), np.array(wid), edges
def build(gap=.0225):
    CP, CW, CE = crack_graph(); nc = len(CP); per = 2 * np.pi * RM; pts = [CP]; k = 0; tree = cKDTree(CP)
    rows = np.unique(np.concatenate([[0, .008, .024], np.arange(.045, SMAX - .03, .0195), [SMAX - .028, SMAX]]))
    for i, s in enumerate(rows):
        r = prof(s)[0]; g = gap * (.8 if s < .03 else 1); n = max(12, int(round(2 * np.pi * r / g))); x = ((np.arange(n) + .5 * (i % 2)) / n - .5) * per; p = np.stack([x, np.full(n, s)], 1); d = tree.query(p)[0]; pts.append(p[d > .0098])
    P = np.vstack(pts); N = len(P); X = np.vstack([P, P + [per, 0], P - [per, 0]]); tri = Delaunay(X * [1, 1.0]).simplices; c = X[tri].mean(1); tri = tri[(c[:, 0] >= -per / 2) & (c[:, 0] < per / 2)]
    a = X[tri]; e1, e2 = a[:, 1] - a[:, 0], a[:, 2] - a[:, 0]; ar = e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]; tri = tri[np.abs(ar) > 1e-8]; ar = ar[np.abs(ar) > 1e-8]; tri[ar < 0] = tri[ar < 0][:, ::-1]; T = tri % N; shift = (X[tri][:, :, 0] - P[T][:, :, 0])
    es = {tuple(sorted(e)) for t in T for e in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0]))}; miss = [e for e in CE if tuple(sorted(e)) not in es]; print('bell tris', len(T), 'missing crack edges', len(miss))
    cut = {tuple(sorted(e)) for e in CE}; deg = np.bincount(np.array(CE).ravel(), minlength=nc); adj = {i: [] for i in range(nc)}
    for a_, b_ in CE: adj[a_].append(b_); adj[b_].append(a_)
    # split every crack node into the sectors its cuts make
    inc = {i: [] for i in range(nc)}
    for ti, t in enumerate(T):
        for v in t:
            if v < nc: inc[v].append(ti)
    newP, off = [P], {}; cnt = N; O1, O2 = np.zeros((N, 2)), np.zeros((N, 2)); addO1, addO2 = [], []; sect = {i: [] for i in range(nc)}; T = T.copy(); T0 = T.copy()
    for v in range(nc):
        ts = inc[v]; par = {t: t for t in ts}
        def find(q):
            while par[q] != q: q = par[q]
            return q
        by = {}
        for t in ts:
            for u in T0[t]:
                if u != v: by.setdefault(u, []).append(t)
        for u, l in by.items():
            if len(l) == 2 and tuple(sorted((u, v))) not in cut: par[find(l[0])] = find(l[1])
        groups = {}
        for t in ts: groups.setdefault(find(t), []).append(t)
        if len(groups) == 1: continue
        for gi, g in enumerate(groups.values()):
            nb = {u for t in g for u in T0[t]} & set(adj[v]); cen = np.mean([X[T0[t]].mean(0) + [shift[t].mean(), 0] for t in g], 0) - P[v]; A, b1, b2 = [], [], []
            for u in nb:
                d = P[u] - P[v]; d /= np.linalg.norm(d); n = np.array([-d[1], d[0]]); 
                tt = [t for t in g if u in T0[t]]; m = np.mean([X[T0[t]].mean(0) + [shift[t].mean(), 0] for t in tt], 0) - P[v]; n = n * np.sign(n @ m) if abs(n @ m) > 1e-9 else n; A.append(n); b1.append(CW[v][0] / 2 + 2e-4); b2.append(CW[v][1] / 2 + 2e-4)
            if len(A) == 0: A, b1, b2 = [cen / np.linalg.norm(cen)], [CW[v][0] / 2], [CW[v][1] / 2]
            A = np.array(A); inv = np.linalg.pinv(np.vstack([A, np.eye(2) * .25])); z = np.zeros(2); o1, o2 = inv @ np.concatenate([b1, z]) * 1.06, inv @ np.concatenate([b2, z]) * 1.06
            for o, w in ((o1, CW[v][0]), (o2, CW[v][1])): l = np.linalg.norm(o); m = .75 * w + 4e-4; o *= min(1, m / (l + 1e-9))
            if P[v][1] < 1e-6: o1[1] = o2[1] = 0
            if gi == 0: vi = v; O1[v], O2[v] = o1, o2
            else:
                vi = cnt; cnt += 1; newP.append(P[v][None]); addO1.append(o1); addO2.append(o2)
                for t in g: T[t][T0[t] == v] = vi
            sect[v].append((vi, o1, o2))
    P2 = np.vstack(newP); O1 = np.vstack([O1] + addO1); O2 = np.vstack([O2] + addO2)
    # carry the uncut metal along with the edges: screened harmonic fill on the cut mesh, so nothing folds over
    n2 = len(P2); fix = np.zeros(n2, bool); live = [v for v in range(nc) if len(sect[v]) > 1]
    for v in live:
        for vi, _, _ in sect[v]: fix[vi] = True
    fix[:nc] = True; e = np.unique(np.sort(np.vstack([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]), axis=1), axis=0); e = np.vstack([e, e[:, ::-1]]); cntn = np.bincount(e[:, 0], minlength=n2)[:, None]; lipv, top = P2[:, 1] < 1e-6, P2[:, 1] > SMAX - 1e-6
    for O in (O1, O2):
        keep = O[fix].copy()
        for _ in range(260):
            O[:] = np.stack([np.bincount(e[:, 0], O[e[:, 1], k], n2) for k in (0, 1)], 1) / cntn * .975; O[fix] = keep; O[lipv, 1] = 0; O[top] = 0
    Q1, Q2 = P2 + O1, P2 + O2; Q1[:, 1] = np.clip(Q1[:, 1], 0, SMAX); Q2[:, 1] = np.clip(Q2[:, 1], 0, SMAX)
    lift = np.zeros(len(P2)); big = np.linalg.norm(O1, axis=1); lift += np.where(O1[:, 0] > 0, .05, -.03) * np.minimum(big, .04) # one lip of the wound stands proud
    f1, f2 = pt(Q1[:, 0], Q1[:, 1], lift), pt(Q2[:, 0], Q2[:, 1], lift * 2.2 + np.linalg.norm(O2 - O1, axis=1) * .16)
    # corner uvs (theta seam) and split
    cu = Q1[T][:, :, 0] + shift; cv = Q1[T][:, :, 1]
    def part(pos1, pos2, tris, U, W, gid):
        key = np.stack([tris.ravel(), np.round(U.ravel() * 1e5).astype(int)], 1); uq, inv = np.unique(key, axis=0, return_inverse=True); vi = uq[:, 0]; uv = np.zeros((len(uq), 2)); uv[inv.ravel(), 0] = U.ravel(); uv[inv.ravel(), 1] = W.ravel(); return Part(pos1[vi], inv.reshape(-1, 3), uv, morph=pos2[vi] - pos1[vi], grp=gid[vi])
    gid = np.arange(len(P2)); outer = part(f1, f2, T, .5 + cu / per, cv / SMAX, gid); outer.zone = 'outer'
    th = wall(Q1[:, 1]); g1, g2 = pt(Q1[:, 0], Q1[:, 1], lift - th), pt(Q2[:, 0], Q2[:, 1], lift * 2.2 - th); inner = part(g1, g2, T[:, ::-1], .5 + cu[:, ::-1] / per, cv[:, ::-1] / SMAX, gid); inner.zone = 'inner'
    # broken faces and the lip
    ec = {}
    for t in T:
        for a_, b_ in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])): ec.setdefault((min(a_, b_), max(a_, b_)), []).append((a_, b_))
    W = {'lip': ([], []), 'edge': ([], [])}
    for (l) in ec.values():
        if len(l) != 1: continue
        a_, b_ = l[0]
        if Q1[a_][1] > SMAX - 1e-6 and Q1[b_][1] > SMAX - 1e-6: continue
        if abs(X[a_ % N if a_ < N else 0][0]) > 1e9: continue
        z = 'lip' if P2[a_][1] < 1e-6 and P2[b_][1] < 1e-6 else 'edge'; W[z][0].append((a_, b_))
    walls = []
    for z, (E, _) in W.items():
        E = np.array(E); vs, inv = np.unique(E, return_inverse=True); inv = inv.reshape(-1, 2); m = len(vs); mid1, mid2 = (f1[vs] + g1[vs]) / 2, (f2[vs] + g2[vs]) / 2; V = np.vstack([f1[vs], mid1, g1[vs]]); V2 = np.vstack([f2[vs], mid2, g2[vs]]); a_, b_ = inv[:, 0], inv[:, 1]; q = np.vstack([np.stack([b_, a_, a_ + m, b_ + m], 1), np.stack([b_ + m, a_ + m, a_ + 2 * m, b_ + 2 * m], 1)])
        s = Q1[vs][:, 1] * 2.2 + Q1[vs][:, 0] * .8; uv = np.stack([np.tile(s, 3), np.repeat([0, .5, 1], m)], 1); w = Part(V, q, uv, morph=V2 - V); w.zone = z; walls.append(w)
    return outer, inner, walls, (Q1, Q2, CP, CW, CE)
def canons(uvr=(0, 0, 1, 1)):
    """the crown: six cast loops round a central argent, one of them snapped"""
    parts = []; y0 = .408
    for i in range(6):
        a = i * np.pi / 3 + .22; d = np.array([np.sin(a), 0, np.cos(a)]); c = curve([d * .100 + [0, y0 - .004, 0], d * .112 + [0, y0 + .030, 0], d * .098 + [0, y0 + .062, 0], d * .062 + [0, y0 + .076, 0], d * .020 + [0, y0 + .072, 0]], 9)
        if i == 2: c = np.vstack([c[:3], c[2] + d * .004 + [0, .006, 0]])
        r = .0165 * (1 + .18 * np.sin(np.linspace(0, np.pi, len(c)))); w = sweep(c, r, 7, uvr, squash=(1.0, 1.25)); w.zone = 'crown'; parts.append(w)
    p = lathe([(.0001, y0 + .092), (.024, y0 + .090), (.031, y0 + .080), (.030, y0 + .060), (.034, y0 + .02), (.050, y0 + .010), (.060, y0 + .0)], 10, uvr, flip=True); p.zone = 'crown'; parts.append(p); return parts
if __name__ == '__main__':
    o, i, w, _ = build(); print(len(o.T), len(i.T), [len(x.T) for x in w], flipcheck(o), sum(len(c.T) for c in canons())); [print(flipcheck(c)) for c in canons()]
    from preview import clay
    ms = [(p.V, p.T) for p in [o, i, *w, *canons()]]; m2 = [(p.V + p.morph, p.T) for p in [o, i, *w, *canons()]]; O = sys.argv[1]
    clay(O + 'bell1.png', ms, [((0, .25, 3), (0, .23, 0), .62), ((2, .25, 2), (0, .23, 0), .62), ((1, -1.4, 2), (0, .2, 0), .7), ((-2.0, .5, -2), (0, .23, 0), .62)], (460, 460), colors=[(.5, .5, .5), (.7, .3, .1), (.5, .5, .5), (.8, .4, .2)] + [(.5, .5, .5)] * 7)
    clay(O + 'bell2.png', m2, [((0, .25, 3), (0, .23, 0), .62), ((2, .25, 2), (0, .23, 0), .62), ((1, -1.4, 2), (0, .2, 0), .7), ((-2.0, .5, -2), (0, .23, 0), .62)], (460, 460), colors=[(.5, .5, .5), (.7, .3, .1), (.5, .5, .5), (.8, .4, .2)] + [(.5, .5, .5)] * 7)
