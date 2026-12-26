"""Everything that is not masonry: bells, chains, coffins, the wreck, weed, candles, the Vigil. In hanging things the face channel is the sway weight."""
import math, numpy as np
from geo import *
import sculpt as S
BELLP = [(1.0, 0), (1.0, .03), (.955, .07), (.93, .10), (.86, .22), (.77, .40), (.70, .60), (.655, .82), (.63, 1.02), (.60, 1.16), (.53, 1.27), (.40, 1.345), (.22, 1.38), (.03, 1.39)]
BELLI = [(.03, 1.27), (.40, 1.22), (.52, 1.10), (.56, .85), (.62, .55), (.74, .28), (.86, .08), (.93, .012), (1.0, 0)]
def bell(W, pos, r, R=None, m=20, mat='bronze', area=None, crack=False, crown=True, rnd=None):
    """a bell with inscription bands and an empty throat: never a clapper"""
    R = np.eye(3) if R is None else R; rnd = W.r.random() if rnd is None else rnd; rd = None; hang = mat.endswith('h'); fo, fi = (.8, .8) if hang else (1.0, .55)
    if crack: a0 = W.r.uniform(0, 6); rd = lambda th, y: 1 - .10 * np.exp(-((np.mod(th - a0 + math.pi, 2 * math.pi) - math.pi) / .16) ** 2) * np.clip(1.1 - y / r, 0, 1)
    p = []
    for (a, b) in BELLP: p.append((a * r, b * r))
    if m > 14: q = []; [q.extend([(a, b)] if not (.55 * r < b < .62 * r or .98 * r < b < 1.05 * r) else [(a - .004 * r, b - .035 * r), (a + .022 * r, b - .02 * r), (a + .022 * r, b + .02 * r), (a - .004 * r, b + .035 * r)]) for a, b in p]; p = q
    W.lathe(pos, p, m, mat, area, R, rd, rnd, face=fo); W.lathe(pos, [(a * r, b * r) for a, b in BELLI], m, mat, area, R, rd, rnd, face=fi)
    if r >= .29 and not hang: c = np.array(pos, float) + np.asarray(R) @ np.array([0, .62 * r, 0]); lo = pos[1] - (r * .8 if abs(np.asarray(R)[1, 1]) < .7 else 0); W.col.append(('cyl', (c[0], lo, lo + max(.9, 1.55 * r), c[2], .86 * r, 5 if r >= .95 else 1, 'metal')))      # body only, big ones also stop the camera
    if crown and m > 10:
        for a in (0, math.pi / 2):
            t = np.linspace(0, math.pi, 7); P = np.stack([np.cos(t) * .20 * r * math.cos(a), 1.36 * r + np.sin(t) * .26 * r, np.cos(t) * .20 * r * math.sin(a)], -1) @ np.asarray(R).T + pos; tube(W, P, .045 * r, 5, mat, area, rnd, fo)
def tube(W, P, rad, m=6, mat='iron', area=None, rnd=None, face=1.0, caps=False):
    P = np.asarray(P, float); T = nrm(np.gradient(P, axis=0)); up = np.array([.31, .9, .27]); A = nrm(np.cross(T, up)); B = np.cross(T, A); th = np.linspace(0, 2 * math.pi, m, endpoint=False); rad = np.broadcast_to(np.asarray(rad, float), (len(P),)); G = P[:, None] + rad[:, None, None] * (np.cos(th)[None, :, None] * A[:, None] + np.sin(th)[None, :, None] * B[:, None]); W.surf(G, mat, area, close=True, rnd=rnd, face=face, flip=False)
_link = {}
def link(m, k):
    if (m, k) not in _link:
        t = np.linspace(0, 2 * math.pi, m, endpoint=False); cx = np.cos(t); sy = np.sin(t); P = np.stack([.30 * np.sign(cx) * np.abs(cx) ** .8, .5 * np.sign(sy) * np.abs(sy) ** .85, 0 * t], -1); T = nrm(np.roll(P, -1, 0) - np.roll(P, 1, 0)); O = np.stack([T[:, 1], -T[:, 0], 0 * t], -1); th = np.linspace(0, 2 * math.pi, k, endpoint=False); G = P[:, None] + .105 * (np.cos(th)[None, :, None] * O[:, None] + np.sin(th)[None, :, None] * np.array([0, 0, 1.])[None, None]); N = (G - P[:, None]); idx = np.arange(m * k).reshape(m, k); F = []
        for i in range(m):
            for j in range(k): a, b, c, d = idx[i, j], idx[(i + 1) % m, j], idx[(i + 1) % m, (j + 1) % k], idx[i, (j + 1) % k]; F += [(a, b, c), (a, c, d)]
        F = np.array(F); G = G.reshape(-1, 3); N = nrm(N.reshape(-1, 3)); g = np.cross(G[F[0, 1]] - G[F[0, 0]], G[F[0, 2]] - G[F[0, 0]]); F = F if np.dot(g, N[F[0, 0]]) > 0 else F[:, ::-1]; _link[(m, k)] = (G, N, np.stack([np.repeat(t / 6.28, k), np.tile(th / 6.28 * .3, m)], -1), F)
    return _link[(m, k)]
def chain(W, P, size, mat='iron', area=None, sway=None, m=7, k=3):
    """links along a polyline; size = link length. sway: (start,end) weights for hanging lengths"""
    mat = mat + 'h' if sway else mat; P = np.asarray(P, float); d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]); n = max(1, int(d[-1] / (size * .74))); G, N, U, F = link(m, k); x = (np.arange(n) + .5) / n * d[-1]; C = np.stack([np.interp(x, d, P[:, a]) for a in range(3)], -1); C2 = np.stack([np.interp(np.minimum(x + .02, d[-1]), d, P[:, a]) for a in range(3)], -1); C1 = np.stack([np.interp(np.maximum(x - .02, 0), d, P[:, a]) for a in range(3)], -1); T = nrm(C2 - C1); h = np.where(np.abs(T[:, 1:2]) > .9, [[1., 0, .1]], [[0, 1., 0]]); A = nrm(np.cross(h, T)); B = np.cross(T, A); rn = W.r.random(); alt = np.arange(n) % 2; tw = W.r.normal(0, .18, n) + alt * math.pi / 2; X = np.cos(tw)[:, None] * A + np.sin(tw)[:, None] * B; Z = np.cross(X, T)
    Pn = C[:, None] + size * (G[None, :, :1] * X[:, None] + G[None, :, 1:2] * T[:, None] + G[None, :, 2:] * Z[:, None]); Nn = N[None, :, :1] * X[:, None] + N[None, :, 1:2] * T[:, None] + N[None, :, 2:] * Z[:, None]; f = np.ones(n) if sway is None else np.interp(x / d[-1], [0, 1], sway); v = len(G); W.buf(mat, area).add(Pn, Nn, (U[None] + W.r.random((n, 1, 2))).reshape(-1, 2), np.stack([np.full(n * v, rn), np.repeat(f, v)], -1), (F[None] + (np.arange(n) * v)[:, None, None]).reshape(-1, 3))
def catenary(a, b, sag, n=24): t = np.linspace(0, 1, n)[:, None]; a, b = np.array(a, float), np.array(b, float); return a + (b - a) * t - np.array([0, 1., 0]) * sag * 4 * t * (1 - t)
def plank(W, a, b, w, t, up=(0, 1, 0), mat='wood', area=None, rnd=None, taper=1.0, jit=.004):
    """board from a to b; w across, t thick along up"""
    a, b = np.array(a, float), np.array(b, float); d = b - a; L = np.linalg.norm(d); d = d / L; u = nrm(np.array(up, float) - d * np.dot(up, d)); s = np.cross(u, d); K = []
    for i in range(8): x = L if i & 1 else 0; ww = w * (taper if i & 1 else 1); K.append(a + d * x + s * ((1 if i & 2 else -1) * -ww / 2) + u * ((1 if i & 4 else -1) * t / 2))
    K = np.array(K) + W.r.normal(0, jit, (8, 3))
    if np.dot(np.cross(K[1] - K[0], K[2] - K[0]), K[4] - K[0]) < 0: K = K[[2, 3, 0, 1, 6, 7, 4, 5]]
    W.hexa(K, (1,) * 6, min(t, w) * .16, mat, area, rnd)
def coffin(W, pos, yaw, lean=0.0, roll=0.0, lid=True, h=1.95, open_=False, area=None):
    """hexagonal coffin of single boards; y is its length, front faces +z before yaw"""
    R = rotY(yaw) @ rotX(-lean) @ rotZ(roll); w = W.r.uniform(.92, 1.06); prof = [(-.17 * w, 0), (-.30 * w, h * .70), (-.17 * w, h), (.17 * w, h), (.30 * w, h * .70), (.17 * w, 0)]; dp = .19; tr = lambda v: np.asarray(v, float) @ R.T + np.asarray(pos, float); q = [(tr((x, y, -dp)), tr((x, y, dp))) for x, y in prof]
    for i in range(6):
        a, b = np.array(prof[i]), np.array(prof[(i + 1) % 6]); mid = (a + b) / 2; n = np.array([-(b - a)[1], (b - a)[0]]); n = n / np.linalg.norm(n); n = n if np.dot(n, mid - [0, h * .5]) > 0 else -n; plank(W, tr((*a, 0)), tr((*b, 0)), dp * 2, .022, R @ np.array([n[0], n[1], 0]), area=area)
    q0 = tr((0, h / 2, 0)); W.col.append(('obox', (tuple(q0), (.27, h / 2, .20), yaw, 1, 'wood')))
    face = lambda z, ex, gap: [plank(W, tr((x, y0 - ex, z)), tr((x, y1 + ex, z)), ww - gap, .024, R @ np.array([0, 0, 1.]), area=area) for (x, y0, y1, ww) in ((-.215 * w, h * .16, h * .93, .125 * w), (-.073 * w, 0, h, .158 * w), (.080 * w, 0, h, .148 * w), (.217 * w, h * .16, h * .93, .120 * w))]
    face(-dp, 0, .003)
    if lid: face(dp + .012, .008, .004); [plank(W, tr((-.27 * w * k, y, dp + .034)), tr((.27 * w * k, y, dp + .034)), .07, .016, R @ np.array([0, 0, 1.]), 'iron', area) for y, k in ((h * .30, .78), (h * .72, 1.0))]
def weed(W, pos, w, L, yaw, kind=None, area=None, bend=.15, seg=6):
    """alpha-cut strip hanging from pos; column of the atlas by kind (0 blade, 1 strands, 2 net, 3 rag)"""
    k = W.r.integers(0, 2) if kind is None else kind; r = W.r; t = np.linspace(0, 1, seg + 1); c, s = math.cos(yaw), math.sin(yaw); X = np.array([-.5, 0, .5]); cup = r.uniform(.05, .22) * w; ph = r.uniform(0, 6); off = bend * L * t ** 1.6 + .05 * L * np.sin(t * 5 + ph) * t; px = X[None, :] * w * (1 - .1 * t[:, None]); pz = off[:, None] + cup * (4 * X[None, :] ** 2) * (.3 + t[:, None]); G = np.stack([pos[0] + px * c + pz * s, pos[1] - (t * L)[:, None] + 0 * px, pos[2] - px * s + pz * c], -1); uv = np.stack(np.broadcast_arrays((k + .02 + .96 * (X + .5))[None, :] / 4, 1 - t[:, None] * .99), -1); W.surf(G, 'weed', area, uv=uv, face=t * min(1, L / 3), rnd=r.random())
def candle(W, pos, r, h, area=None):
    q = W.r; a = q.uniform(0, 6); W.lathe(pos, [(r * 1.5, 0), (r * 1.15, .012), (r, .03), (r * .97, h * .6), (r * 1.03, h - .01), (r * .9, h), (r * .5, h - .008), (0, h - .012)], 8, 'bone', area, rad=lambda th, y: 1 + .12 * np.sin(th * 3 + a + y * 30))
def barnacles(W, P, N, n, spread, size=(.012, .034), area=None):
    """a colony of shells on a surface point with normal N"""
    r = W.r; N = nrm(N); a = nrm(np.cross(N, [.3, .8, .5])); b = np.cross(N, a); G = []
    for _ in range(n): o = r.normal(0, spread, 2); s = r.uniform(size[0], size[1]) * (1 - .5 * min(1, np.hypot(*o) / spread / 2)); R = np.stack([a, N, b], 1); W.lathe(np.asarray(P) + a * o[0] + b * o[1], [(s, 0), (s * .78, s * .5), (s * .45, s * .95), (s * .30, s * .9), (.0, s * .35)], 7, 'crust', area, R=R)
def rubble(W, x, z, y, n, spread, size=(.08, .34), area=None, seed=0, yf=None, C=[None]):
    if C[0] is None: C[0] = S.chunks()
    r = rng(8000 + seed)
    for i in range(n): s = r.uniform(0, 1) ** 2.2 * (size[1] - size[0]) + size[0]; d = np.abs(r.normal(0, spread)) * (1.2 - s / size[1] * .6); a = r.uniform(0, 6.283); px, pz = x + math.cos(a) * d, z + math.sin(a) * d; yy = (y if yf is None else float(yf(px, pz))); W.mesh(C[0][r.integers(0, 6) if s < .2 else r.integers(0, 9)], (px, yy + s * .22, pz), rotY(r.uniform(0, 6)) @ rotX(r.normal(0, .5)) @ rotZ(r.normal(0, .5)), (s * r.uniform(.9, 1.5), s, s * r.uniform(.8, 1.2)), area=area)
_hs = {}
def grave(W, x, z, y, yaw, kind=None, lean=None, bells=True, area=None, slab=False):
    """headstone sunk in the silt with its own small hand-bell in front"""
    r = W.r; k = r.integers(0, 12) if kind is None else kind; _hs[k] = _hs.get(k) or S.headstone(k); l = lean if lean is not None else (r.normal(0, .13), r.normal(0, .10)); s = r.uniform(.86, 1.14); W.mesh(_hs[k], (x, y - .06 - .10 * r.random(), z), rotY(yaw) @ rotX(l[0]) @ rotZ(l[1]), (s * r.uniform(.94, 1.06), s, s), area=area); f = np.array([math.sin(yaw), math.cos(yaw)])
    W.col.append(('obox', ((x, y + .42, z), (.28, .46, .11), yaw, 1, 'stone')))
    if slab: c = np.array([x, z]) + f * 1.05; W.box((c[0], y + .05, c[1]), (.36, .09, .86), (1, 1, 0, 1, 1, 1), .02, rotY(yaw + r.normal(0, .05)) @ rotZ(r.normal(0, .03)), 'ashlar', .008, area, .3)
    if bells: o = r.uniform(-.2, .2); c = np.array([x, z]) + f * r.uniform(.26, .42) + np.array([f[1], -f[0]]) * o; handbell(W, (c[0], y + .015 + (.14 if slab else 0), c[1]), r.uniform(.065, .085), tip=r.random() < .4, area=area)
def handbell(W, pos, r, tip=False, area=None):      # two hundred of them: kept very light
    R = rotY(W.r.uniform(0, 6)) @ (rotX(1.62 + W.r.normal(0, .08)) if tip else rotX(W.r.normal(0, .08))); p = np.array(pos, float); p = p + [0, r * .85, 0] if tip else p; W.lathe(p, [(a * r, b * r) for a, b in ((1.0, 0), (.93, .10), (.77, .40), (.655, .82), (.55, 1.25), (.22, 1.38))], 9, 'bronze', area, R); W.lathe(p, [(a * r, b * r) for a, b in ((0, 1.2), (.52, 1.10), (.66, .5), (1.0, 0))], 9, 'bronze', area, R, face=.4); W.lathe(p, [(r * .16, r * 1.36), (r * .18, r * 2.1), (r * .22, r * 2.9), (0, r * 3.0)], 5, 'wood', area, R)
def boat(W, pos, yaw, heel, L=8.6, area=None):
    """a clinker hull rotted open: strakes missing, ribs bare, keel and stem standing"""
    R = rotY(yaw) @ rotZ(heel); o = np.array(pos, float); T = lambda v: np.asarray(v, float) @ R.T + o; B = 1.32; D = 1.35
    def sec(t, k):                                                                 # t -1..1 along, k 0 keel..1 gunwale -> (x,y)
        e = max(0.0, 1 - abs(t) ** 2.3) ** .62; b = B * e; yk = .12 + .55 * max(0, abs(t) - .55) ** 1.5 * 2.2; sh = D + .42 * t * t + (.18 * t if t > 0 else 0); a = k * math.pi / 2; return b * math.sin(a) ** .72, yk + (sh - yk) * (1 - math.cos(a)) ** .9
    ts = np.linspace(-.97, .97, 19)
    for sd in (-1, 1):
        for q in range(9):                                                         # strakes, broken into lengths
            k0, k1 = q / 9, (q + 1.12) / 9; run = []
            for i in range(len(ts)):
                gone = noise1(ts[i] * 2.4 + q * 3.1, 60 + (sd > 0)) > (.10 if sd > 0 else .30) - .035 * q + (.25 if q < 2 else 0) or i in (0,) and q > 6
                if gone or i == len(ts) - 1:
                    if len(run) > 1:
                        G = np.array([[T((sd * (sec(t, kk)[0] + off), sec(t, kk)[1], t * L / 2)) for (kk, off) in ((k0, .0), (k1, .012), (k1, .034), (k0, .030), (k0, .0))] for t in run]); W.surf(G, 'wood', area, flip=sd < 0, uv=np.stack(np.broadcast_arrays((np.array(run) * L / 2)[:, None], np.array([0, .16, .18, .34, .36])[None, :] + W.r.random()), -1))
                    run = []
                else: run.append(ts[i])
        for t in np.linspace(-.86, .86, 15):                                       # ribs
            kk = np.linspace(.02, 1.0 if W.r.random() > .3 else W.r.uniform(.5, .9), 8); P = np.array([T((sd * (sec(t, k)[0] - .045), sec(t, k)[1] + (.10 if k > .96 else 0), t * L / 2)) for k in kk]); W.sweep(P, T((0, 9, 0)) * 0 + (R @ np.array([sd * -1., .3, 0])), [(-.035, -.03), (.035, -.03), (.035, .03), (-.035, .03)], 'wood', 9, gap=.002, area=area)
    kp = np.array([T((0, sec(t, 0)[1] - .06, t * L / 2)) for t in np.linspace(-1, 1, 12)]); W.sweep(kp, R @ np.array([0, 1., 0]), [(-.10, -.055), (.10, -.055), (.10, .055), (-.10, .055)], 'wood', 20, gap=.002, area=area); st = np.array([T((0, .3 + 1.9 * t, L / 2 * (.985 + .10 * t ** 1.5))) for t in np.linspace(0, 1, 6)]); W.sweep(st, R @ np.array([0, 0, 1.]), [(-.09, -.06), (.09, -.05), (.09, .05), (-.09, .06)], 'wood', 9, gap=.002, area=area)
    for t in (-.35, .15): x, y = sec(t, .82); plank(W, T((-x, y, t * L / 2)), T((x * .96, y, t * L / 2)), .24, .04, R @ np.array([0, 1., 0]), area=area)
    plank(W, T((.1, 1.0, .4)), T((-.5, 4.0, 1.5)), .15, .14, R @ np.array([0, 0, 1.]), area=area, taper=.7)
def bonewall(W, p0, p1, y0, y1, area=None, seed=0, skulls=True):
    """stacked long bones: baked tile on a lumpy sheet, with one course of real skulls standing proud. face looks to the left of p0->p1"""
    r = rng(600 + seed); p0, p1 = np.array(p0, float), np.array(p1, float); L = np.linalg.norm(p1 - p0); d = (p1 - p0) / L; n = np.array([-d[1], d[0]]); ni, nj = max(2, int((y1 - y0) / .16)) + 1, max(2, int(L / .22)) + 1; sg, yg = np.meshgrid(np.linspace(0, L, nj), np.linspace(y0, y1, ni)); edge = np.minimum(1, np.minimum(sg, L - sg) / .15) * np.minimum(1, (y1 - yg) / .1); z = (.05 * fbm(sg * 1.7 + seed, yg * 1.7, 3, 7) + .02) * edge; yg = yg + np.where(yg > y1 - .02, .09 * fbm(sg * 2.2, sg * 0 + seed, 2, 3), 0)
    G = np.stack([p0[0] + d[0] * sg + n[0] * z, yg, p0[1] + d[1] * sg + n[1] * z], -1); W.surf(G, 'bonewall', area, uv=np.stack([sg / 2 + r.random(), (yg - y0) / 2 + .02], -1), flip=True); yaw = math.atan2(n[0], n[1])
    if skulls:
        sk = S.skull(110); s = .1
        while s < L - .08:
            q = r.uniform(.92, 1.12); y = np.interp(s, np.linspace(0, L, nj), yg[-1]) + .10 * q
            if r.random() > .16: W.mesh(sk, (p0[0] + d[0] * s - n[0] * .06, y, p0[1] + d[1] * s - n[1] * .06), rotY(yaw + r.normal(0, .35)) @ rotX(r.normal(0, .12)) @ rotZ(r.normal(0, .2)), q, 'bone', area)
            s += .158 * q
def vigil(W, x, z, area=None):
    """the lamp: two worn steps, a forged stem with three empty hooks and the open cage that holds the flame at y 1.72"""
    oc = lambda r_, y, h: W.lathe((x, y, z), [(r_ + .02, 0), (r_, .03), (r_, h - .03), (r_ - .025, h), (0, h + .002)], 8, 'ashlar', area, rad=lambda t, yy: 1 + .02 * np.sin(t * 3 + 2), split=(2,)); oc(.47, -.03, .27); oc(.33, .24, .25); st = np.array([(x + .012 * math.sin(t * 9), .48 + t * 1.02, z + .01 * math.cos(t * 7)) for t in np.linspace(0, 1, 9)]); tube(W, st, [.045, .030, .026, .034, .026, .025, .034, .025, .03], 8, 'iron', area); W.lathe((x, .46, z), [(.13, 0), (.12, .03), (.06, .05), (.045, .10)], 10, 'iron', area); W.lathe((x, 1.49, z), [(.02, 0), (.10, .03), (.145, .06), (.15, .085), (.13, .085), (.0, .07)], 12, 'iron', area)
    for i in range(6): a = i * math.pi / 3; P = [(x + math.sin(a) * q, y, z + math.cos(a) * q) for q, y in ((.135, 1.56), (.165, 1.68), (.16, 1.84), (.115, 1.96), (.03, 2.03))]; tube(W, P, .009, 5, 'iron', area)
    tube(W, [(x + math.sin(a) * .163, 1.76, z + math.cos(a) * .163) for a in np.linspace(0, 6.283, 13)], .008, 5, 'iron', area); W.lathe((x, 2.02, z), [(.05, 0), (.055, .02), (.02, .05), (.012, .12), (.022, .15), (0, .18)], 8, 'iron', area)
    for i in range(3): a = i * 2.09 + .5; P = [(x + math.sin(a) * q, y, z + math.cos(a) * q) for q, y in ((.03, 1.20), (.16, 1.27), (.27, 1.22), (.29, 1.12), (.25, 1.09))]; tube(W, P, [.014, .012, .011, .009, .006], 5, 'iron', area); bell(W, (x + math.sin(a) * .275, .955, z + math.cos(a) * .275), .062, rotZ(.06), 10, area=area, crown=False)
    r = W.r
    for i in range(34):
        a = r.uniform(0, 6.283); q = r.choice([r.uniform(.36, .45), r.uniform(.14, .29), r.uniform(.52, .85)], p=[.4, .35, .25]); y = .24 if .33 < q < .46 else .49 if q < .3 else 0.0; candle(W, (x + math.sin(a) * q, y - .004, z + math.cos(a) * q), r.uniform(.016, .034), r.uniform(.04, .20), area)
def flame_anchor(): return (0, 1.72, 0)
