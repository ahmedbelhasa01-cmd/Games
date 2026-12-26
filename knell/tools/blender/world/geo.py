"""Mesh accumulation and the masonry kit. All coordinates are game space (Y up). Vertex colour is data, not paint:
r ambient occlusion (baked later), g height above the local floor / 2.55 m, b random per piece, a 1 on faces and 0 deep in the joints."""
import math, numpy as np
from dims import vnoise, fbm, sm
TILE = dict(ashlar=3.0, flag=3.0, rock=2.5, wood=1.0, iron=1.0, bronze=1.0, bone=0.8, crust=1.6, silt=3.0, weed=1.0, bonewall=2.0, cliff=2.5, ironh=1.0, bronzeh=1.0)
def rng(seed): return np.random.default_rng(abs(int(seed)) + (100003 if seed < 0 else 0))    # seeds derived from coordinates may be negative
def nrm(v): v = np.asarray(v, float); return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
def rotY(a): c, s = math.cos(a), math.sin(a); return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
def rotX(a): c, s = math.cos(a), math.sin(a); return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
def rotZ(a): c, s = math.cos(a), math.sin(a); return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])
class Buf:
    def __init__(s): s.P, s.N, s.U, s.C, s.F, s.n = [], [], [], [], [], 0
    def add(s, P, N, U, C, F):
        U = np.asarray(U, float); U = U - np.floor(U.min(0)) if len(U) else U                    # keep tiles near the origin so 16 bits suffice
        P = np.asarray(P, np.float64).reshape(-1, 3)
        if not len(P) or not len(F): return
        n = len(P); s.P.append(P); s.N.append(np.asarray(N, float).reshape(-1, 3)); s.U.append(np.asarray(U, float).reshape(-1, 2)); C = np.asarray(C, float); s.C.append(np.broadcast_to(C, (n, 2)).copy() if C.ndim < 2 else C); s.F.append(np.asarray(F, np.int64).reshape(-1, 3) + s.n); s.n += n
    def get(s): return np.concatenate(s.P), nrm(np.concatenate(s.N)), np.concatenate(s.U), np.concatenate(s.C), np.concatenate(s.F)
class World:
    """one buffer per (area, material); C holds (random, face) and the baker fills the rest"""
    def __init__(s, seed=1): s.b = {}; s.r = rng(seed); s.hx = {}; s.area = 'A'; s.proxy = Buf(); s.inst = {}; s.cs = {}; s.course = False; s.losses = []; s.col = []; s.ground = None
    def buf(s, mat, area=None):
        mat = mat + '*' if mat in ('ashlar', 'rock') and not s.course else mat
        return s.b.setdefault((area or s.area, mat), Buf())
    def tris(s): return {k: sum(len(f) for f in v.F) for k, v in s.b.items()}
    # ------------------------------------------------------------ chamfered hexahedra
    def hexa(s, K, flags, w, mat='ashlar', area=None, rnd=None):
        """K: (8,3) corners indexed a + 2b + 4c with (a,b,c) right-handed, c=1 the visible front. flags: visible faces (-a,+a,-b,+b,-c,+c). w: chamfer, scalar or per corner"""
        K = np.asarray(K, float); w = np.broadcast_to(np.asarray(w, float), (8,)); flags = tuple(bool(f) for f in flags)
        if np.dot(np.cross(K[1] - K[0], K[2] - K[0]), K[4] - K[0]) < 0: q = [1, 0, 3, 2, 5, 4, 7, 6]; K = K[q]; w = w[q]; flags = (flags[1], flags[0]) + flags[2:]      # mirrored input
        s.hx.setdefault((area or s.area, mat, flags), []).append((K, w, s.r.random() if rnd is None else rnd))
    def box(s, c, h, flags=(1, 1, 1, 1, 1, 1), w=0.015, R=None, mat='ashlar', jit=0.0, area=None, chip=0.0, rnd=None):
        """block with corner jitter and random chips"""
        K = np.array([[(1 if i & 1 else -1) * h[0], (1 if i & 2 else -1) * h[1], (1 if i & 4 else -1) * h[2]] for i in range(8)], float)
        if jit: K += s.r.normal(0, jit, (8, 3))
        if R is not None: K = K @ np.asarray(R).T
        ww = np.full(8, float(w)) * s.r.uniform(0.7, 1.4, 8)
        if chip: hit = s.r.random(8) < chip; ww[hit] *= s.r.uniform(2, 5, hit.sum()); ww = np.minimum(ww, min(h) * 0.8)
        s.hexa(K + np.asarray(c, float), flags, ww, mat + '*' if mat in ('ashlar', 'rock') else mat, area, rnd)
    def flush(s):
        s.course = True; s._flush(); s.course = False
    def _flush(s):
        ax = [1, 2, 4]
        for (area, mat, fl), L in s.hx.items():
            K = np.stack([l[0] for l in L]); W = np.stack([l[1] for l in L])[..., None]; rn = np.array([l[2] for l in L]); m = len(L); til = TILE.get(mat.strip('*'), 2.0); fi = [f for f in range(6) if fl[f]]
            if not fi: continue
            det = np.einsum('ij,ij->i', np.cross(K[:, 1] - K[:, 0], K[:, 2] - K[:, 0]), K[:, 4] - K[:, 0]); bad = det <= 1e-9
            if bad.any(): s.bad = getattr(s, 'bad', 0) + int(bad.sum()); K, W, rn = K[~bad], W[~bad], rn[~bad]; m = len(K)      # degenerate slivers
            if not m: continue
            e = np.zeros((m, 8, 3, 3))                                             # unit edge directions into the block at each corner
            for v in range(8):
                for a in range(3): e[:, v, a] = nrm(K[:, v ^ ax[a]] - K[:, v])
            ln = {(v, a): np.linalg.norm(K[:, v ^ ax[a]] - K[:, v], axis=-1, keepdims=True) for v in range(8) for a in range(3)}
            fn = {}
            for f in range(6): a = f // 2; side = f % 2; vs = [v for v in range(8) if ((v >> a) & 1) == side]; b_, c_ = (a + 1) % 3, (a + 2) % 3; p = {((v >> b_) & 1, (v >> c_) & 1): v for v in vs}; n = np.cross(K[:, p[1, 1]] - K[:, p[0, 0]], K[:, p[0, 1]] - K[:, p[1, 0]]); fn[f] = nrm(n * (1 if side else -1))
            P, N, U, C = [], [], [], []; idx = {}; off_ = s.r.random((m, 2)); La = ln[0, 0][:, 0]; Lb = ln[0, 1][:, 0]; Lc = ln[0, 2][:, 0]
            def uvof(f, q):
                """box unfolded round the front face"""
                d = q - K[:, 0]; u = np.einsum('ij,ij->i', d, e[:, 0, 0]); v = np.einsum('ij,ij->i', d, e[:, 0, 1]); z = Lc - np.einsum('ij,ij->i', d, e[:, 0, 2])
                if f == 0: u = -z
                elif f == 1: u = La + z
                elif f == 2: v = -z
                elif f == 3: v = Lb + z
                return np.stack([u / til, v / til], -1) + off_
            def add(key, q, n, f, face): idx[key] = len(P); P.append(q); N.append(n); U.append(uvof(f, q)); C.append(np.stack([rn, np.full(m, face)], -1))
            for f in fi:
                a = f // 2; o = [x for x in range(3) if x != a]
                for v in range(8):
                    if ((v >> a) & 1) != f % 2: continue
                    q = K[:, v] + sum(np.minimum(W[:, v], ln[v, x] * 0.42) * e[:, v, x] for x in o); add((f, v), q, fn[f], f, 1.0)
            for v in range(8):
                S = [a * 2 + ((v >> a) & 1) for a in range(3)]; on = [f for f in S if fl[f]]; no = [f for f in S if not fl[f]]
                if on and no: q = K[:, v] + sum(1.5 * np.minimum(W[:, v], ln[v, f // 2] * 0.42) * e[:, v, f // 2] for f in on); add(('o', v), q, nrm(sum(fn[f] for f in no) + 0.45 * sum(fn[f] for f in on)), on[0] if 5 not in on else 5, 0.0)
            T = []; tri = lambda a, b, c, ref: T.append((a, b, c, ref))
            for f in fi:
                a = f // 2; b_, c_ = (a + 1) % 3, (a + 2) % 3; base = (f % 2) << a; q = [base, base | 1 << b_, base | 1 << b_ | 1 << c_, base | 1 << c_]; ids = [idx[f, x] for x in q]; tri(ids[0], ids[1], ids[2], (f,)); tri(ids[0], ids[2], ids[3], (f,))
                for x in (b_, c_):                                                 # chamfers toward the four neighbours
                    for sd in (0, 1):
                        g = x * 2 + sd; y = c_ if x == b_ else b_; v1 = base | sd << x; v2 = v1 | 1 << y
                        if fl[g]:
                            if g > f: tri(idx[f, v1], idx[f, v2], idx[g, v2], (f, g)); tri(idx[f, v1], idx[g, v2], idx[g, v1], (f, g))
                        else: tri(idx[f, v1], idx[f, v2], idx['o', v2], (f, g)); tri(idx[f, v1], idx['o', v2], idx['o', v1], (f, g))
            for v in range(8):
                S = [a * 2 + ((v >> a) & 1) for a in range(3)]; on = [f for f in S if fl[f]]
                if len(on) == 3: tri(idx[on[0], v], idx[on[1], v], idx[on[2], v], tuple(on))
                elif len(on) == 2: tri(idx[on[0], v], idx[on[1], v], idx['o', v], tuple(on))
            P = np.stack(P, 1); N = np.stack(N, 1); U = np.stack(U, 1); C = np.stack(C, 1); nv = P.shape[1]; Fa = []
            for (a, b, c, ref) in T:                                                # orient every triangle by the face normals it belongs to
                g = np.cross(P[:, b] - P[:, a], P[:, c] - P[:, a]); r = sum(fn[f] for f in ref); Fa.append((a, b, c) if np.einsum('ij,ij->i', g, r).sum() > 0 else (a, c, b))
            F = np.array(Fa)[None] + (np.arange(m) * nv)[:, None, None]; s.buf(mat, area).add(P.reshape(-1, 3), N.reshape(-1, 3), U.reshape(-1, 2), C.reshape(-1, 2), F.reshape(-1, 3))
        s.hx = {}
    # ------------------------------------------------------------ flat polygon slab (cracked flags, inlay); polygon in xz, any winding
    def slab(s, poly, y, w=0.018, depth=0.12, mat='flag', tilt=0.006, dy=0.006, area=None, sides=False, rnd=None, uvrot=True):
        p = np.asarray(poly, float); L = np.linalg.norm(np.roll(p, -1, 0) - p, axis=1); p = p[L > 0.012]; k = len(p)
        if k < 3: return
        c = p.mean(0); a2 = 0.5 * np.sum(p[:, 0] * np.roll(p[:, 1], -1) - np.roll(p[:, 0], -1) * p[:, 1])
        if a2 < 0: p = p[::-1]
        nx = np.roll(p, -1, 0) - p; L = np.linalg.norm(nx, axis=1); ed = nrm(nx); pv = np.roll(ed, 1, 0); inn = lambda d: np.stack([-d[:, 1], d[:, 0]], -1); bis = nrm(inn(ed) + inn(pv)); cn = np.einsum('ij,ij->i', bis, inn(ed)); W = np.minimum(w * s.r.uniform(0.7, 1.5, k), 0.3 * np.minimum(L, np.roll(L, 1))); q = p + bis * (W / np.maximum(cn, 0.45))[:, None]
        t = s.r.normal(0, tilt, 2); h0 = y + s.r.normal(0, dy); H = lambda z: h0 + (z - c) @ t
        n = nrm([-t[0], 1, -t[1]]); P = np.concatenate([[[c[0], H(c) + 0.002, c[1]]], np.stack([q[:, 0], H(q), q[:, 1]], -1), np.stack([p[:, 0], H(p) - W * 1.3, p[:, 1]], -1)]); out = np.stack([-bis[:, 0], np.full(k, 0.5), -bis[:, 1]], -1); N = np.concatenate([np.tile(n, (k + 1, 1)), nrm(out)]); cc = np.concatenate([np.ones(k + 1), np.zeros(k)]); F = []
        for i in range(k): j = (i + 1) % k; F += [(0, 1 + j, 1 + i), (1 + i, 1 + k + j, 1 + k + i), (1 + i, 1 + j, 1 + k + j)]
        if sides: P = np.concatenate([P, np.stack([p[:, 0], H(p) - depth, p[:, 1]], -1)]); N = np.concatenate([N, nrm(out * [1, 0, 1])]); cc = np.concatenate([cc, np.zeros(k)]); F += sum(([(1 + k + i, 1 + 2 * k + (i + 1) % k, 1 + 2 * k + i), (1 + k + i, 1 + k + (i + 1) % k, 1 + 2 * k + (i + 1) % k)] for i in range(k)), [])
        a = s.r.integers(0, 4) * math.pi / 2 if uvrot else 0; R = np.array([[math.cos(a), -math.sin(a)], [math.sin(a), math.cos(a)]]); U = (P[:, [0, 2]] - c) @ R.T / TILE.get(mat.strip('*'), 2) + s.r.random(2); rn = s.r.random() if rnd is None else rnd
        if sides: U[1 + 2 * k:] += 0.04
        s.buf(mat, area).add(P, N, U, np.stack([np.full(len(P), rn), cc], -1), np.array(F))
    # ------------------------------------------------------------ generic surfaces
    def surf(s, G, mat, area=None, uv=None, close=False, flip=False, rnd=None, face=1.0):
        """grid of points G[i,j] -> smooth surface; close joins j ends"""
        flip = flip != close                                                           # rings run (sin, cos), which winds the other way
        G = np.asarray(G, float); ni, nj = G.shape[:2]; du = np.gradient(G, axis=0); dv = (np.roll(G, -1, 1) - np.roll(G, 1, 1)) / 2 if close else np.gradient(G, axis=1); N = nrm(np.cross(du, dv)) * (-1 if flip else 1)
        if uv is None: lu = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(G.mean(1), axis=0), axis=-1))]); g0 = np.concatenate([G, G[:, :1]], 1) if close else G; lv = np.concatenate([np.zeros((ni, 1)), np.cumsum(np.linalg.norm(np.diff(g0, axis=1), axis=-1), 1)], 1).mean(0); uv = np.stack(np.broadcast_arrays(lv[None, :], lu[:, None]), -1) / TILE.get(mat.strip('*'), 2) + s.r.random(2)
        if close: G = np.concatenate([G, G[:, :1]], 1); N = np.concatenate([N, N[:, :1]], 1); nj += 1
        fc = np.asarray(face, float); fc = np.broadcast_to(fc[:, None] if fc.ndim == 1 else fc, (ni, nj)); C = np.stack([np.full((ni, nj), s.r.random() if rnd is None else rnd), fc], -1)
        i, j = np.meshgrid(np.arange(ni - 1), np.arange(nj - 1), indexing='ij'); a = i * nj + j; F = np.concatenate([np.stack([a, a + nj, a + nj + 1], -1).reshape(-1, 3), np.stack([a, a + nj + 1, a + 1], -1).reshape(-1, 3)]); F = F[:, ::-1] if flip else F; s.buf(mat, area).add(G, N, uv, C.reshape(-1, 2), F)
    def mesh(s, tpl, pos=(0, 0, 0), R=None, sc=1.0, mat=None, area=None, rnd=None, uvo=None):
        """place a template: dict P N U F mat [face]"""
        R = np.eye(3) if R is None else np.asarray(R); S = np.broadcast_to(np.asarray(sc, float), (3,)); P = (tpl['P'] * S) @ R.T + np.asarray(pos, float); N = nrm(tpl['N'] / S) @ R.T; U = tpl['U'] * (float(np.mean(S)) if tpl.get('uvs', True) else 1) + (s.r.random(2) if uvo is None else uvo); f = tpl.get('face'); f = np.ones(len(P)) if f is None else f
        s.buf(mat or tpl['mat'], area).add(P, N, U, np.stack([np.full(len(P), s.r.random() if rnd is None else rnd), f], -1), tpl['F'])
    # ------------------------------------------------------------ moulded sweep built of separate voussoirs
    def sweep(s, path, up, prof, mat='ashlar', joint=0.32, gap=0.010, jit=0.004, keep=None, area=None, caps=True, closed=True):
        """path (n,3) dense polyline; up(n,3): direction of profile x; profile y = tangent x up. prof (k,2) loop. Each stone has a groove at its joints; keep(t) drops stones."""
        path = np.asarray(path, float); up = nrm(np.broadcast_to(np.asarray(up, float), path.shape)); d = np.linalg.norm(np.diff(path, axis=0), axis=1); L = np.concatenate([[0], np.cumsum(d)]); tot = L[-1]; nst = max(1, int(round(tot / joint))); prof = np.asarray(prof, float); k = len(prof); cut = np.linspace(0, tot, nst + 1); cut[1:-1] += s.r.uniform(-0.12, 0.12, max(0, nst - 1)) * joint
        at = lambda x: np.stack([np.interp(x, L, path[:, a]) for a in range(3)], -1); upat = lambda x: nrm(np.stack([np.interp(x, L, up[:, a]) for a in range(3)], -1)); cen = prof.mean(0); tan = lambda x: nrm(at(min(tot, x + 0.02)) - at(max(0, x - 0.02)))
        pn = np.roll(prof, -1, 0) - np.roll(prof, 1, 0); pn = nrm(np.stack([pn[:, 1], -pn[:, 0]], -1)); a2 = np.sum(prof[:, 0] * np.roll(prof[:, 1], -1) - np.roll(prof[:, 0], -1) * prof[:, 1]); pn = pn * (1 if a2 > 0 else -1); pl = np.concatenate([[0], np.cumsum(np.linalg.norm(np.roll(prof, -1, 0) - prof, axis=1))]); curv = 1 if joint <= .5 else 2; til = TILE.get(mat.strip('*'), 2); kp = lambda i: keep is None or (0 <= i < nst and keep((cut[i] + cut[i + 1]) / 2 / tot)); B = s.buf(mat, area)
        solid_ = mat == 'ashlar'; lo_, hi_ = prof.min(0), prof.max(0); w_ = hi_ - lo_; qd = np.array([(lo_[0] + .16 * w_[0], cen[1] - .30 * w_[1]), (hi_[0] - .08 * w_[0], cen[1] - .36 * w_[1]), (lo_[0] + .16 * w_[0], cen[1] + .30 * w_[1]), (hi_[0] - .08 * w_[0], cen[1] + .36 * w_[1])])
        if solid_: s.course = True; B = s.buf(mat, area)
        for i in range(nst):
            a, b = cut[i], cut[i + 1]
            if not kp(i): continue
            if solid_:                                                                 # a plain bar inside the moulding throws its shadow
                bar = []
                for x in (a, b): t = tan(x); u = upat(x); u = nrm(u - t * np.dot(u, t)); v = np.cross(t, u); bar.append(at(x) + qd[:, :1] * u + qd[:, 1:] * v)
                proxybox(s, np.stack([bar[0][0], bar[0][1], bar[0][2], bar[0][3], bar[1][0], bar[1][1], bar[1][2], bar[1][3]]), area)
            free0 = caps and (i == 0 or not kp(i - 1)); free1 = caps and (i == nst - 1 or not kp(i + 1)); g = min(gap, (b - a) * 0.2); xs = [a, a + g] + list(np.linspace(a + g, b - g, curv + 1)[1:-1]) + [b - g, b]; J = s.r.normal(0, jit, 2); rg, ng, uv = [], [], []; uo = s.r.random(2)
            for q, x in enumerate(xs):
                t = tan(x); u = upat(x); u = nrm(u - t * np.dot(u, t)); v = np.cross(t, u); ins = 0.8 if q in (0, len(xs) - 1) else 0.0; pr = prof - pn * gap * ins; rg.append(at(x) + (pr[:, :1] + J[0]) * u + (pr[:, 1:] + J[1]) * v); ng.append(pn[:, :1] * u + pn[:, 1:] * v + (0 if not ins else (-1 if q == 0 else 1) * 0.9 * t)); uv.append(np.stack([pl / til, np.full(k + 1, x / til)], -1) + uo)
            G = np.stack(rg); N = np.stack(ng); uv = np.stack(uv); kk = k + 1 if closed else k
            if closed: G = np.concatenate([G, G[:, :1]], 1); N = np.concatenate([N, N[:, :1]], 1)
            uv = uv[:, :kk]; fc = np.ones((len(xs), kk)); fc[0] = fc[-1] = 0; rn = s.r.random(); C = np.stack([np.full_like(fc, rn), fc], -1); ii, jj = np.meshgrid(np.arange(len(xs) - 1), np.arange(kk - 1), indexing='ij'); o = ii * kk + jj; F = np.concatenate([np.stack([o, o + kk + 1, o + kk], -1).reshape(-1, 3), np.stack([o, o + 1, o + kk + 1], -1).reshape(-1, 3)]); gp = G.reshape(-1, 3); tn = np.cross(gp[F[:, 1]] - gp[F[:, 0]], gp[F[:, 2]] - gp[F[:, 0]])
            if np.einsum('ij,ij->', tn, N.reshape(-1, 3)[F[:, 0]]) < 0: F = F[:, ::-1]
            B.add(gp, N, uv, C.reshape(-1, 2), F)
            for fr, q, sg in ((free0, 0, -1), (free1, -1, 1)):
                if not fr: continue
                R_ = G[q][:k]; c = R_.mean(0); t = tan(xs[q]) * sg; P = np.concatenate([[c + t * s.r.uniform(-0.01, 0.03)], R_ + s.r.normal(0, 0.010, (k, 1)) * t]); F2 = np.array([(0, 1 + z, 1 + (z + 1) % k) for z in range(k)]); g2 = facenorm(P, F2)[0]
                if np.dot(g2, t) < 0: F2 = F2[:, ::-1]
                B.add(P, np.tile(t, (k + 1, 1)), np.concatenate([[cen], prof]) / til + uo, (rn, 0.8), F2)
        s.course = False
    def lathe(s, pos, prof, m=24, mat='bronze', area=None, R=None, rad=None, rnd=None, face=1.0, flip=False, arc=(0, 2 * math.pi), split=()):
        """prof: (r, y) list bottom to top outside; rad(theta, y) multiplies the radius; split: ring indices with a hard edge"""
        prof = np.asarray(prof, float); full = abs(arc[1] - arc[0] - 2 * math.pi) < 1e-6; th = np.linspace(arc[0], arc[1], m + (0 if full else 1), endpoint=not full); seg = []; st = 0
        for q in list(split) + [len(prof) - 1]: seg.append(prof[st:q + 1]); st = q
        rn = s.r.random() if rnd is None else rnd; uo = s.r.random(2); y_ = 0; til = TILE.get(mat.strip('*'), 2)
        for p in seg:
            if len(p) < 2: continue
            r = p[:, 0][:, None] * np.ones(len(th)); yy = p[:, 1][:, None] * np.ones(len(th)); r = r * rad(th[None, :], yy) if rad is not None else r; G = np.stack([r * np.sin(th), yy, r * np.cos(th)], -1); L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]); rm = max(p[:, 0].max(), 1e-3); nu = len(th) + (1 if full else 0); rep = max(1, round(2 * math.pi * rm / til)) if full else 2 * math.pi * rm / til; uv = np.stack(np.broadcast_arrays((np.arange(nu) / (len(th) if full else len(th) - 1) * rep)[None, :], ((y_ + L) / til)[:, None]), -1) + uo; y_ += L[-1]
            if R is not None: G = G @ np.asarray(R).T
            s.surf(G + np.asarray(pos, float), mat, area, uv=uv, close=full, rnd=rn, face=face, flip=flip)
def facenorm(P, F):
    n = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]); N = np.zeros_like(P); [np.add.at(N, F[:, i], n) for i in range(3)]; return nrm(N)
def boxuv(P, N, til):
    a = np.argmax(np.abs(N), 1); return np.where((a == 0)[:, None], P[:, [2, 1]], np.where((a == 1)[:, None], P[:, [0, 2]], P[:, [0, 1]])) / til

# ---------------------------------------------------------------- arches
def arch_pts(half, spring, apex, n=24):
    """pointed arch in (x,y), left springer -> apex -> right springer, plus outward normals"""
    h = apex - spring; R = (h * h + half * half) / (2 * half); c = R - half; a1 = math.atan2(h, c); t = np.linspace(0, a1, n); l = np.stack([c - R * np.cos(t), spring + R * np.sin(t)], -1); nl = np.stack([-np.cos(t), np.sin(t)], -1); r = l[::-1] * [-1, 1]; nr = nl[::-1] * [-1, 1]; return np.concatenate([l, r[1:]]), np.concatenate([nl, nr[1:]])
def arch_half_at(half, spring, apex, y):
    if y <= spring: return half
    if y >= apex: return 0.0
    h = apex - spring; R = (h * h + half * half) / (2 * half); c = R - half; return max(0.0, math.sqrt(max(0, R * R - (y - spring) ** 2)) - c)
def moulding(ro, dep, kind='rich'):
    """voussoir section. x = radial outward from the intrados, y = through the wall, symmetric front and back"""
    h = dep / 2
    if kind == 'rich': f = [(ro, h + .035), (ro * .86, h + .055), (ro * .72, h + .02), (ro * .66, h - .035), (ro * .50, h - .01), (ro * .38, h - .07), (ro * .29, h - .125), (ro * .15, h - .10), (0.0, h - .21)]
    elif kind == 'mid': f = [(ro, h + .02), (ro * .72, h + .03), (ro * .62, h - .02), (ro * .42, h - .03), (ro * .30, h - .07), (ro * .12, h - .09), (0, h - .14)]
    elif kind == 'rib': f = [(ro * .62, h), (ro * .50, h * .70), (ro * .32, h * .78), (ro * .12, h * .48), (0, h * .14)]
    else: f = [(ro, h), (ro * .3, h), (0, h * .55)]
    f = np.array(f); return np.concatenate([f, f[::-1] * [1, -1]])
def noise1(x, s=0): return float(fbm(np.array([x]), np.array([s * 7.31 + 0.5]), 3, 40 + s)[0])
def ruin(points, amp=0.35, seed=0):
    """top profile through (s, y) points. Masonry does not fail as a stair: it keeps long level runs and loses whole pieces, so the line is cut into runs of very different length with abrupt drops and a few deep bites"""
    xs = [p[0] for p in points]; ys = [p[1] for p in points]; smooth_ = lambda x: float(np.interp(x, xs, ys)) + amp * (noise1(x * 0.9, seed) * 1.4 + 0.5 * noise1(x * 2.7, seed + 9))
    if amp <= .21: return smooth_
    r = rng(seed * 13 + 900); cut = [xs[0] - 1.0]
    while cut[-1] < xs[-1] + 1: cut.append(cut[-1] + r.choice([.8, 1.5, 2.6, 3.9]) * r.uniform(.8, 1.2))
    lv = [float(np.interp((u + v) / 2, xs, ys)) + r.normal(0, amp * .75) for u, v in zip(cut[:-1], cut[1:])]; sl = r.normal(0, .07, len(lv)); bt = []
    x = xs[0] + r.uniform(1, 4)
    while x < xs[-1] - .5: bt.append((x, r.uniform(.45, 1.15), amp * r.uniform(1.2, 3.4), r.uniform(-.6, .6))); x += r.uniform(3.2, 7.5)
    def top(x):
        i = int(np.clip(np.searchsorted(cut, x) - 1, 0, len(lv) - 1)); y = lv[i] + sl[i] * (x - (cut[i] + cut[i + 1]) / 2) + .10 * noise1(x * 2.3, seed + 4)
        for (c, w, dp, sk) in bt: u = (x - c) / w; y -= dp * max(0.0, 1 - abs(u + sk * (1 - abs(u))) ** 1.6) if abs(u) < 1 else 0
        return y
    top.ragged = True; return top
def arch(W, c, ax, half, spring, apex, th, ro=0.36, kind='mid', joint=0.33, keep=None, area=None, mat='ashlar', jamb=None, jit=0.005, jkeep=None):
    """moulded ring in a wall. c = (x, z) centre, ax = unit (x,z) along the wall. jamb: y of the floor for matching jambs. keep(t) t 0..1 round the arch"""
    P, N = arch_pts(half, spring, apex, 26); ax = np.asarray(ax, float); c = np.asarray(c, float); pr = moulding(ro, th, kind); to = lambda q: np.stack([c[0] + ax[0] * q[:, 0], q[:, 1], c[1] + ax[1] * q[:, 0]], -1); dirv = lambda q: np.stack([ax[0] * q[:, 0], q[:, 1], ax[1] * q[:, 0]], -1); mid = len(P) // 2
    for (a, b, off) in ((0, mid + 1, 0), (mid, len(P), 1)): W.sweep(to(P[a:b]), dirv(N[a:b]), pr, mat, joint, jit=jit, keep=None if keep is None else (lambda t, o=off: keep((t + o) / 2)), area=area)
    if jamb is not None:
        for sg in (-1, 1): ys = np.linspace(jamb, spring, 8); W.sweep(to(np.stack([np.full(8, sg * half), ys], -1)), dirv(np.tile([sg, 0.0], (8, 1))), pr, mat, joint * 1.15, jit=jit, keep=jkeep, area=area)

# ---------------------------------------------------------------- coursed walls
def wall(W, p0, p1, y0, top, th=0.9, openings=(), seed=0, course=(0.27, 0.40), length=(0.46, 1.02), faces=(1, 1), ends=(1, 1), area=None, mat='ashlar', holes=None, chip=0.10, out=0.010, core=True, wmul=1.0, proxy=True):
    """two leaves of individually set stones with a rubble core. top: function s -> y (or number). openings: dict(s, half, y0, spring, apex[, ring]). holes(s,y)->bool removes stones. face 0 looks to the left of p0->p1 seen from above (+x,+z right-handed), face 1 the other way"""
    r = rng(1000 + seed); q = W.cs.get(W.area, 1.0) if course[1] <= .45 else 1.0; course = (course[0] * q, course[1] * q); length = (length[0] * q, length[1] * q); p0 = np.array(p0, float); p1 = np.array(p1, float); L = np.linalg.norm(p1 - p0); d = (p1 - p0) / L; nx = np.array([-d[1], d[0]]); top = top if callable(top) else (lambda s, t=top: t); ymax = max(top(s) for s in np.linspace(0, L, 60)) + 0.5; ys = [y0]
    while ys[-1] < ymax: ys.append(ys[-1] + r.uniform(*course))
    for o in openings:                                                                # sills sit on a full course
        if o['y0'] > y0 + .15: k = int(np.argmin(np.abs(np.array(ys) - o['y0']))); ys[k] = o['y0']
    ys = sorted(set(ys))
    def blocked(ya, yb):
        ym = (ya + yb) / 2; iv = []
        for o in openings:
            if yb <= o['y0'] + 0.05 or ym >= o['apex']: continue
            hw = o['half'] if ym < o['spring'] else arch_half_at(o['half'], o['spring'], o['apex'], ym) + o.get('ring', 0.0) * 0.45
            if hw > 0.02: iv.append((o['s'] - hw, o['s'] + hw))
        return iv
    lay = [[], []]
    for fc in (0, 1):
        for j in range(len(ys) - 1):
            ya, yb = ys[j], ys[j + 1]; iv = blocked(ya, yb); s = 0.0; row = []; cuts = []; first = True
            while s < L - 0.12:
                e = s + r.uniform(*length) * (r.uniform(.45, 1) if first else 1); first = False; e = L if e > L - 0.25 else e; cuts.append((s, e)); s = e
            for (a, b) in cuts:
                segs = [(a, b)]
                for (u, v) in iv:
                    ns = []
                    for (x, y) in segs:
                        if y <= u or x >= v: ns.append((x, y))
                        else:
                            if u - x > 0.07: ns.append((x, u))
                            if y - v > 0.07: ns.append((v, y))
                    segs = ns
                for (x, y) in segs:
                    m = (x + y) / 2
                    if (ya + yb) / 2 > top(m) + r.normal(0, 0.05) or (holes and holes(m, (ya + yb) / 2)): continue
                    row.append((x, y))
            lay[fc].append(sorted(row))
    # a stone stays only if most of it, and its middle, rests on the course below or on an arch ring
    for j in range(1, len(ys) - 1):
        ring = []
        for o in openings:
            ya, yb = ys[j - 1], ys[j]; ym = (ya + yb) / 2
            if o.get('ring', 0) > 0 and o['spring'] - .1 < ym and ya < o['apex'] + o['ring']: hw = max(arch_half_at(o['half'], o['spring'], o['apex'], ym), 0) + o['ring'] * 1.1; lo, hi = o.get('carry', (-9, 9)); ring.append((o['s'] + max(-hw, lo), o['s'] + min(hw, hi)))
        for fc in (0, 1):
            keep = []
            for (x, y) in lay[fc][j]:
                iv = sorted([(max(x, a), min(y, b)) for a, b in lay[0][j - 1] + lay[1][j - 1] + ring if min(y, b) > max(x, a)]); got = 0; c = x; m = (x + y) / 2; mid = False
                for a, b in iv: mid = mid or a - .04 <= m <= b + .04; got += max(0, b - max(a, c)); c = max(c, b)
                if got > .62 * (y - x) and mid: keep.append((x, y))
            lay[fc][j] = keep
    if getattr(top, 'ragged', False):                                                  # where the crest has been lost, the stones lie at the foot
        q_ = np.arange(.3, L - .2, .45); t_ = np.array([top(v) for v in q_])
        for i, v in enumerate(q_): dr = t_[max(0, i - 6):i + 7].max() - t_[i]; (W.losses.append((W.area, p0[0] + d[0] * v, p0[1] + d[1] * v, nx[0] * th / 2, nx[1] * th / 2, dr, faces)) if dr > .55 else None)
    def covered(row, a, b):
        c = a
        for (x, y) in row:
            if y <= c: continue
            if x > c + 0.03: return False
            c = y
            if c >= b - 0.03: return True
        return False
    for fc in (0, 1):
        n = nx * (1 if fc == 0 else -1); half = th / 2
        for j, row in enumerate(lay[fc]):
            ya, yb = ys[j], ys[j + 1]; ends_ = {round(y, 3) for _, y in row}; starts = {round(x, 3) for x, _ in row}
            for (a, b) in row:
                up = not covered(lay[fc][j + 1] if j + 1 < len(lay[fc]) else [], a, b); dn = j > 0 and not covered(lay[fc][j - 1], a, b); la = round(a, 3) not in ends_; lb = round(b, 3) not in starts
                if a < 0.01 and not ends[0]: la = False
                if b > L - 0.01 and not ends[1]: lb = False
                fr = bool(faces[fc]) or up; bk = not covered(lay[1 - fc][j], a, b)
                if W.ground is not None:
                    m_ = (a + b) / 2; g_ = min(W.ground(W.area, *(p0 + d * v_ + n * (half + .22))) for v_ in (a, b))
                    if yb < g_ - .10: continue
                if not (fr or up or dn or la or lb or bk): continue
                edge = up or dn or la or lb or bk; dp = r.normal(0, out) + (0.022 if r.random() < 0.06 else 0) - (0.03 if r.random() < 0.05 else 0); loose = up and r.random() < 0.5; back = half - 0.02 if edge else 0.16; y_1 = yb - (r.uniform(0, 0.06) if up else 0); K = []
                for i in range(8):
                    s_ = b if i & 1 else a; y_ = y_1 if i & 2 else ya; z_ = half + dp if i & 4 else half - back
                    if up and i & 2: y_ += r.normal(0, 0.022); s_ += r.normal(0, 0.015); z_ += r.normal(0, 0.03) if i & 4 else 0
                    if i & 4: z_ += r.normal(0, 0.004)
                    K.append((s_, y_, z_))
                K = np.array(K)
                if up and .3 < b - a < 1.0 and r.random() < .16: g = r.choice([-1, 1]) * r.uniform(.08, .24); c = np.array([a if g > 0 else b, ya, half * .5]); K = (K - c) @ (rotY(r.normal(0, .12)) @ rotX(r.normal(0, .05)) @ rotZ(g * .8)).T + c - [0, .015, 0]
                elif loose and r.random() < 0.6: c = K.mean(0); K = (K - c) @ (rotY(r.normal(0, 0.07)) @ rotX(r.normal(0, 0.035)) @ rotZ(r.normal(0, 0.03))).T + c; K[:, 1] += 0.01
                w = r.uniform(0.009, 0.020, 8) * wmul; hit = r.random(8) < (0.42 if edge else chip); w[hit] *= r.uniform(2.0, 5.5, hit.sum()); w = np.minimum(w, 0.13); q = np.stack([p0[0] + d[0] * K[:, 0] + n[0] * K[:, 2], K[:, 1], p0[1] + d[1] * K[:, 0] + n[1] * K[:, 2]], -1); fl = [la, lb, dn, up, bk, fr]
                if np.dot(np.cross(q[1] - q[0], q[2] - q[0]), q[4] - q[0]) < 0: o = [1, 0, 3, 2, 5, 4, 7, 6]; q = q[o]; w = w[o]; fl = [lb, la, dn, up, bk, fr]
                W.hexa(q, fl, w, mat, area)
    # solid dark middle a hand's breadth inside the faces: what one sees through an open joint, and what throws the wall's shadow
    if proxy:
        live = {}; near = lambda v: any(abs(v - (o['s'] + k * q_)) < .5 for o in openings for q_ in (o['half'],) for k in (-1, 1)) or v < .5 or v > L - .5
        for j in range(len(ys) - 1):
            rows = [lay[0][j], lay[1][j]]; ab = [lay[0][j + 1], lay[1][j + 1]] if j + 2 < len(ys) else [[], []]; bp = sorted({round(v, 3) for R_ in rows + ab for p in R_ for v in p}); segs = []; inn = lambda R_, m: any(x - .015 <= m <= y + .015 for x, y in R_)
            for u, v in zip(bp[:-1], bp[1:]):
                m = (u + v) / 2; c0, c1 = inn(rows[0], m), inn(rows[1], m)
                if not (c0 or c1): continue
                key = (c0, c1, inn(ab[0], m) if c0 else True, inn(ab[1], m) if c1 else True); full = key[2] and key[3]
                if segs and segs[-1][2:] == [c0, c1, full] and abs(segs[-1][1] - u) < .02: segs[-1][1] = v
                else: segs.append([u, v, c0, c1, full])
            nxt = {}
            for i, (u, v, c0, c1, full) in enumerate(segs):
                a_ = u if i and abs(segs[i - 1][1] - u) < .02 else u + .04; b_ = v if i + 1 < len(segs) and abs(segs[i + 1][0] - v) < .02 else v - .04
                if b_ - a_ < .06: continue
                k = (round(a_, 2), round(b_, 2), c0, c1); lo = live.pop(k, None); lo = ys[j] - (.004 if j else 0) if lo is None else lo
                if full: nxt[k] = lo
                else: corebox(W, p0, d, nx, a_, b_, lo, ys[j + 1] - .05, -(th / 2 - .05) if c1 else .06, th / 2 - .05 if c0 else -.06, area)
            for (a_, b_, c0, c1), lo in live.items(): corebox(W, p0, d, nx, a_, b_, lo, ys[j] + .004, -(th / 2 - .05) if c1 else .06, th / 2 - .05 if c0 else -.06, area)
            live = nxt
        for (a_, b_, c0, c1), lo in live.items(): corebox(W, p0, d, nx, a_, b_, lo, ys[-1] - .05, -(th / 2 - .05) if c1 else .06, th / 2 - .05 if c0 else -.06, area)
    if core:
        for s_ in np.arange(0.2, L - 0.1, 0.42):
            on = [j for j in range(len(ys) - 1) if any(x + .06 < s_ < y - .06 for R_ in (lay[0][j], lay[1][j]) for x, y in R_)]
            if not on: continue
            yy = ys[on[-1] + 1] - .05
            for _ in range(1): z_ = r.uniform(-0.5, 0.5) * (th - 0.35); h = r.uniform(0.07, 0.16); W.box((p0[0] + d[0] * (s_ + r.uniform(-.1, .1)) + nx[0] * z_, yy + r.uniform(-0.06, 0.07), p0[1] + d[1] * s_ + nx[1] * z_), (h, h * r.uniform(.5, .9), h * r.uniform(.6, 1)), w=0.04, R=rotY(r.uniform(0, 3)) @ rotX(r.normal(0, .3)), mat='rock', jit=0.018, area=area)
    return ys
_PF = np.array([(0, 2, 3), (0, 3, 1), (4, 5, 7), (4, 7, 6), (0, 1, 5), (0, 5, 4), (2, 6, 7), (2, 7, 3), (0, 4, 6), (0, 6, 2), (1, 3, 7), (1, 7, 5)])
def corebox(W, p0, d, nx, a, b, y0, y1, z0, z1, area=None): proxybox(W, [(p0[0] + d[0] * s_ + nx[0] * z_, y_, p0[1] + d[1] * s_ + nx[1] * z_) for z_ in (z0, z1) for y_ in (y0, y1) for s_ in (a, b)], area)
def proxybox(W, q, area=None):
    q = np.asarray(q, float); F = _PF[:, ::-1] if np.dot(np.cross(q[1] - q[0], q[2] - q[0]), q[4] - q[0]) < 0 else _PF; W.buf('core', area).add(q, np.tile([0, 1., 0], (8, 1)), np.zeros((8, 2)), (.5, 0), F)
def web(W, k, area=None):
    """vault cell: k[:4] outer, k[4:] inner corners. Face and both cross ends are stone; the core keeps to the outer half"""
    k = np.asarray(k, float); W.hexa(k, (1, 1, 1, 1, 0, 1), .012, area=area); q = k.copy(); q[4:] = k[4:] + (k[:4] - k[4:]) * .35; proxybox(W, q, area)
def proxy_aabb(W, x0, x1, y0, y1, z0, z1): proxybox(W, [(x, y, z) for z in (z0, z1) for y in (y0, y1) for x in (x0, x1)])

# ---------------------------------------------------------------- clustered piers
def pier_section(core, shafts, m=48):
    th = np.linspace(0, 2 * math.pi, m, endpoint=False); r = np.full(m, float(core))
    for (a, d, rr) in shafts: c = np.cos(th - a) * d; disc = rr * rr - (d * np.sin(th - a)) ** 2; ok = (disc > 0) & (c > 0); r = np.where(ok, np.maximum(r, c + np.sqrt(np.maximum(disc, 0))), r)
    return th, r
BASE = ((0, 0.105, .75), (.03, .133, .72), (.085, .125, .7), (.108, .09, .55), (.155, .055, .35), (.20, .075, .3), (.235, .068, .3), (.262, .015, .05), (.30, 0, 0))
def pier(W, x, z, y0, ycap, core=0.36, shafts=None, m=40, drum=1.1, cap=True, base=True, broken=None, area=None, mat='ashlar', seed=0, capH=0.42, plinth=0.16, lean=(0, 0), capout=0.13, bs=1.0):
    """base mouldings, drums with real joints, bell capital with stiff-leaf lumps, abacus. broken: y where the shaft is snapped off"""
    keep_ = W.course; W.course = mat == 'ashlar'
    r = rng(77 + seed); shafts = shafts if shafts is not None else [(k * math.pi / 4, core * (1.0 if k % 2 == 0 else 0.93), 0.13 if k % 2 == 0 else 0.085) for k in range(8)]
    th, R0 = pier_section(core, shafts, m); rings = []; sR = np.convolve(np.concatenate([R0[-4:], R0, R0[:4]]), np.ones(5) / 5, 'same')[4:-4]
    def ring(y, off=0.0, k=0.0, face=1.0, lump=0.0, ph=0.0): rr = R0 * (1 - k) + (sR.max() * 0.98) * k + off; rings.append((y, rr + lump * np.abs(np.cos((th - ph) * 4)) ** 2 if lump else rr, face))
    y = y0; top = ycap if broken is None else broken
    if base:
        W.box((x, y0 + plinth / 2 - 0.05, z), (R0.max() + 0.15 * bs, plinth / 2 + 0.05, R0.max() + 0.15 * bs), (1, 1, 0, 1, 1, 1), 0.025, mat=mat, area=area, chip=0.35, jit=0.005); y = y0 + plinth
        for (dy, off, k) in BASE: ring(y + dy * bs, off * bs, k)
        y += 0.30 * bs
    capy = ycap - capH if cap and broken is None else top
    while y < capy - 0.05:
        h = drum * r.uniform(0.75, 1.25); h = capy - y if capy - y - h < 0.3 else h; g = 0.012; o = r.normal(0, 0.004); ring(y + 0.001, o - g * 1.2, face=0.0); ring(y + g, o); ring(y + h - g, o + r.normal(0, .002)); ring(y + h, o - g * 1.2, face=0.0); y += h
    if cap and broken is None:
        for (t, off, k, lump, ph) in ((0, .012, 0, 0, 0), (.04, .035, 0, 0, 0), (.08, .035, 0, 0, 0), (.11, .008, .05, 0, 0), (.25, .012, .2, .018, 0), (.42, .03, .45, .045, 0), (.52, .02, .55, .02, .39), (.62, .05, .7, .055, .39), (.74, .085, .85, .075, .39), (.78, .06, .9, .03, .39), (.82, capout * .9, 1, 0, 0), (.86, capout, 1, 0, 0), (.95, capout, 1, 0, 0), (1.0, capout * .87, 1, 0, 0)): ring(capy + t * capH, off * (1 if t > .8 else bs), k, lump=lump * bs, ph=ph)
    Y = np.array([q[0] for q in rings]); RR = np.stack([q[1] for q in rings]); fc = np.array([q[2] for q in rings]); lx = x + lean[0] * (Y - y0); lz = z + lean[1] * (Y - y0); G = np.stack([lx[:, None] + RR * np.sin(th), np.repeat(Y[:, None], m, 1), lz[:, None] + RR * np.cos(th)], -1)
    if broken is not None: jag = 0.22 * (vnoise(np.cos(th) * 1.4 + seed * 3.7, np.sin(th) * 1.4, seed) - .4); G[-1, :, 1] += jag; G[-2, :, 1] += jag * 0.95
    til = TILE.get(mat.strip('*'), 2); per = max(1, round(2 * math.pi * R0.mean() * 1.15 / til)); uv = np.stack(np.broadcast_arrays((np.arange(m + 1) / m * per)[None, :], (np.concatenate([[0], np.cumsum(np.maximum(np.abs(np.diff(Y)), 0.01))]) / til)[:, None]), -1) + r.random(2); W.surf(G, mat, area, uv=uv, close=True, face=fc, rnd=r.random())
    c = np.array([lx[-1], Y[-1], lz[-1]])
    if broken is not None: mid = c + (G[-1] - c) * 0.5; mid[:, 1] += r.uniform(-0.05, 0.12, m); P = np.concatenate([[c + [0, .06, 0]], mid, G[-1]]); F = np.array([(0, 1 + i, 1 + (i + 1) % m) for i in range(m)] + [(1 + i, 1 + m + i, 1 + m + (i + 1) % m) for i in range(m)] + [(1 + i, 1 + m + (i + 1) % m, 1 + (i + 1) % m) for i in range(m)]); W.buf('rock', area).add(P, facenorm(P, F), P[:, [0, 2]] / 2.5, (r.random(), 1.0), F)
    else: P = np.concatenate([[c], G[-1]]); F = np.array([(0, 1 + i, 1 + (i + 1) % m) for i in range(m)]); W.buf(mat, area).add(P, np.tile([0, 1., 0], (m + 1, 1)), P[:, [0, 2]] / til, (r.random(), 1.0), F)

    if mat == 'ashlar':                                                                # eight-sided stand-in for the shadow
        t8 = np.linspace(0, 2 * math.pi, 8, endpoint=False); r8 = np.full(8, float(R0.min()) * .97); yt = Y[-1] - .04; G8 = np.stack([np.stack([x + lean[0] * (y_ - y0) + r8 * np.sin(t8), np.full(8, y_), z + lean[1] * (y_ - y0) + r8 * np.cos(t8)], -1) for y_ in (y0, yt)]); W.surf(G8, 'core', area, close=True)
    W.course = keep_

# ---------------------------------------------------------------- floors
def clip(poly, a, b, c):
    """keep the part of a convex polygon where a*x + b*z <= c"""
    out = []; n = len(poly)
    for i in range(n):
        p, q = poly[i], poly[(i + 1) % n]; dp = a * p[0] + b * p[1] - c; dq = a * q[0] + b * q[1] - c
        if dp <= 0: out.append(tuple(p))
        if (dp < 0 < dq) or (dq < 0 < dp): t = dp / (dp - dq); out.append((p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t))
    return out
def breakup(W, q, r, y, w, depth, mat, tilt, dy, area, sides, crack=0.16, chips=0.30):
    c = np.mean(q, 0); parts = [q]; rn = r.random()
    for _ in range(2):                                                             # breaks run right across a flag
        if r.random() < crack:
            a = r.uniform(0, math.pi); nx, nz = math.cos(a), math.sin(a); k = nx * (c[0] + r.normal(0, .12)) + nz * (c[1] + r.normal(0, .1)); np_ = []
            for p in parts: np_ += [t for t in (clip(p, nx, nz, k - 0.004), clip(p, -nx, -nz, -k - 0.004)) if len(t) >= 3]
            parts = np_
    for p in parts:
        n = len(p); s2 = []
        for i in range(n):
            a, b, c2 = np.array(p[i - 1]), np.array(p[i]), np.array(p[(i + 1) % n]); la, lc = np.linalg.norm(a - b), np.linalg.norm(c2 - b)
            if r.random() < chips and min(la, lc) > 0.25: ca, cc = r.uniform(.02, .11), r.uniform(.02, .11); s2 += [tuple(b + (a - b) / la * ca), tuple(b + (c2 - b) / lc * cc)]
            else: s2.append(tuple(b))
        W.slab(s2, y, w, depth, mat, tilt * (1.6 if len(parts) > 1 else 1), dy, area, sides=sides, rnd=rn)
def paving(W, x0, x1, z0, z1, y, seed=0, row=(0.55, 0.85), length=(0.6, 1.25), mat='flag', miss=0.0, crack=0.16, axis='z', area=None, clipf=None, tilt=0.006, dy=0.006, gap=0.007, w=0.016, yf=None, missf=None, depth=0.1, bed=None, silt=None):
    """irregular coursed flags; rows advance along axis. clipf(poly)->poly trims to a shape. yf(x,z)->height"""
    bed = bed if bed is not None else (.13 if miss > 0 or missf is not None else .05)
    if bed and not clipf and yf is None: proxy_aabb(W, x0 - .02, x1 + .02, y - .34, y - bed, z0 - .02, z1 + .02)
    if silt if silt is not None else (miss > 0 and bed and not clipf and yf is None):      # where a slab is gone there is silt, not a hole
        nx_, nz_ = max(2, int((x1 - x0) / .7) + 1), max(2, int((z1 - z0) / .7) + 1); X_, Z_ = np.meshgrid(np.linspace(x0, x1, nx_), np.linspace(z0, z1, nz_), indexing='ij'); W.surf(np.stack([X_, y - .065 + .03 * fbm(X_ * 1.1, Z_ * 1.1, 2, 9), Z_], -1), 'silt', area, flip=True)
    r = rng(5000 + seed); u0, u1, v0, v1 = (z0, z1, x0, x1) if axis == 'z' else (x0, x1, z0, z1); u = u0; out = []
    while u < u1 - 0.05:
        e = u + r.uniform(*row); e = u1 if u1 - e < 0.35 else e; v = v0; first = True
        while v < v1 - 0.03:
            f = v + r.uniform(*length) * (r.uniform(.5, 1) if first else 1); first = False; f = v1 if v1 - f < 0.3 else f; g = gap * r.uniform(0.6, 1.8); q = [(a + r.normal(0, .006), b + r.normal(0, .006)) for a, b in ((v + g, u + g), (f - g, u + g), (f - g, e - g), (v + g, e - g))]; out.append(q if axis == 'z' else [(b, a) for a, b in q]); v = f
        u = e
    for q in out:
        if clipf: q = clipf(q)
        if q is None or len(q) < 3: continue
        c = np.mean(q, 0); ar = abs(sum(q[i][0] * q[(i + 1) % len(q)][1] - q[(i + 1) % len(q)][0] * q[i][1] for i in range(len(q)))) / 2
        if ar < 0.02 or r.random() < (miss if missf is None else missf(c[0], c[1])): continue
        breakup(W, q, r, y if yf is None else yf(c[0], c[1]), w, depth, mat, tilt, dy, area, miss > 0 or missf is not None, crack)
def stairs(W, axis, a0, a1, y0, y1, n, w0, w1, seed=0, mat='flag', length=(0.7, 1.5), area=None, nose=0.02, worn=0.022, ends=(1, 1)):
    """solid step stones with worn hollows in the walking line; tread tops sit half a riser off the ramp, like the colliders"""
    r = rng(9000 + seed); dy = (y1 - y0) / n; da = (a1 - a0) / n; climb = (dy > 0) == (da > 0)
    for i in range(n):
        top = y0 + (i + 0.5) * dy; b0, b1 = a0 + i * da, a0 + (i + 1) * da; lo, hi = min(b0, b1), max(b0, b1); lo, hi = (lo - nose, hi) if climb else (lo, hi + nose); v = w0; q0, q1 = (lo + .07, hi + .02) if climb else (lo - .02, hi - .07); box_ = (w0 + .02, w1 - .02, min(y0, y1) - .3, top - .055, q0, q1) if axis == 'z' else (q0, q1, min(y0, y1) - .3, top - .055, w0 + .02, w1 - .02); proxy_aabb(W, *box_)
        while v < w1 - 0.02:
            f = v + r.uniform(*length); f = w1 if w1 - f < 0.45 else f; hv = (f - v) / 2 - 0.004; hh = abs(dy) / 2 + 0.03; mid = 1 - abs((v + f) / 2 - (w0 + w1) / 2) / ((w1 - w0) / 2); yy = top - hh - worn * max(0, mid) * r.uniform(0.3, 1); cw, ca = (v + f) / 2, (lo + hi) / 2; w = r.uniform(0.014, 0.03, 8); hit = r.random(8) < 0.22; w[hit] *= r.uniform(2, 4, hit.sum()); a_, b_ = bool(v == w0 and ends[0]), bool(f == w1 and ends[1])
            h = (hv, hh, (hi - lo) / 2) if axis == 'z' else ((hi - lo) / 2, hh, hv); K = np.array([[(1 if q & 1 else -1) * h[0], (1 if q & 2 else -1) * h[1], (1 if q & 4 else -1) * h[2]] for q in range(8)]) + r.normal(0, 0.005, (8, 3)); fr = (lo_ := climb); cc = (cw, yy, ca) if axis == 'z' else (ca, yy, cw)
            fl = [a_, b_, 0, 1, climb, not climb] if axis == 'z' else [climb, not climb, 0, 1, a_, b_]; W.hexa(K + np.array(cc), fl, w, mat, area); v = f
