"""Builds the abbey. python -I build.py [areas] ; env SPP (ao samples), NOAO=1. Writes raw GLBs to scratch, pack.mjs makes the shipped ones."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import json, math, time, subprocess, numpy as np
import bpy; bpy.ops.wm.read_factory_settings(use_empty=True)
from dims import *; from geo import *; from props import *; import sculpt as S; import layout as LY; import export as X
RAW = os.environ.get('RAW', '/tmp/claude-0/s/484355897696/scratchpad/world/raw'); os.makedirs(RAW, exist_ok=True); OUTD = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../public/models/world'))
W = World(11); W.cs = dict(A=1.12, B=1.25, C=1.2, D=1.45, E=1.35, F=1.3, G=1.4); r = rng(42); T0 = time.time(); PI = math.pi
def wx(x0, x1, z, y0, top, **k): return wall(W, (x0, z), (x1, z), y0, top, **k)       # along x: face 0 looks north (+z), face 1 south
def wz(z0, z1, x, y0, top, **k): return wall(W, (x, z0), (x, z1), y0, top, **k)       # along z: face 0 looks to -x, face 1 to +x
O = lambda s, half, y0, spring, apex, ring=.3: dict(s=s, half=half, y0=y0, spring=spring, apex=apex, ring=ring)
def fstair(z):
    z = np.asarray(z, float); y = np.interp(z, [35, F['s0'], F['s1'], FL[0][0], FL[0][1], FL[1][0], FL[1][1], FL[2][0], FL[2][1]], [-2, -2, 0, 0, 2, 2, 4, 4, 6]); return y
# ================================================================= terrain
def smaxn(a, b, k=1.4): h = np.clip(.5 + .5 * (a - b) / k, 0, 1); return b * (1 - h) + a * h + k * h * (1 - h)
def H(x, z):
    """drained sea bed and the mounds the abbey stands on"""
    x, z = np.asarray(x, float), np.asarray(z, float); far = np.hypot(x - 8, z - 60); h = SEABED + 1.5 * fbm(x * .022, z * .022, 4, 3) + .35 * fbm(x * .11, z * .11, 3, 8) + .055 * np.clip(far - 90, 0, 400) * vnoise(x * .008, z * .008, 4) * .5
    n = 1.0 * fbm(x * .16, z * .16, 4, 21)
    h = smaxn(h, -.55 - .42 * edist(x, z, -6, 6, -10, 7) + n * .8); h = smaxn(h, np.interp(z, [6, 14, 19, 36], [-.5, -.6, -2.4, -2.7]) - .5 * edist(x, z, -12, 12, 6, 36) + n * .7); h = smaxn(h, fstair(z) - 1.3 - .62 * edist(x, z, -3.4, 3.4, 34, 89) + n * .8); h = smaxn(h, -5.7 - .35 * edist(x, z, 14, 36, 17, 68) + n * .5)
    d = np.hypot(x, z - 109); h = smaxn(h, 5.1 - .85 * np.maximum(d - 21, 0) ** .97 + n * 1.6); h = smaxn(h, 5.0 - .75 * edist(x, z, -21, 23, 127, 146) + n * 1.6)
    ins = (x > 14.2) & (x < 35.6) & (z > 17.6) & (z < 67.6) | (x > 11.4) & (x < 16) & (z > 22) & (z < 28); return np.where(ins, np.minimum(h, -5.75), h)
def hA(x, z):
    """silt that has crept into the chapel, the player's own grave and the heap thrown out of it"""
    x, z = np.asarray(x, float), np.asarray(z, float); d = np.minimum(4.5 - np.abs(x), z + 8); h = -.055 + (.34 * vnoise(x * .3 + 9, z * .42, 2) + .10) * np.exp(-np.maximum(d, 0) / .42) + .16 * sm(2.0, 6.5, z) * sm(.9, 3.4, np.abs(x)) * (.6 + .8 * vnoise(x * .8, z * .8, 3)) + .02 * fbm(x * 1.3, z * 1.3, 3, 4)
    G_ = LY.GRAVE; gx, gz = (x - G_['x']) / (G_['hx']), (z - G_['z']) / (G_['hz']); q = np.maximum(np.abs(gx), np.abs(gz)); m = np.exp(-((x - G_['x'] - .92) / .34) ** 2 - ((z - G_['z']) / .95) ** 2 * 1.0); h = h + m * (.44 + .12 * fbm(x * 3, z * 3, 3, 6)); rim = .05 * np.exp(-((q - 1.12) / .16) ** 2); return np.where(q < 1.02, np.minimum(h, -G_['d'] * (1 - sm(.62, 1.02, q)) - .02 + .03 * fbm(x * 4, z * 4, 2, 2)), h + rim)
def grid(fn, xs, zs, mat, area, keep=None, uvs=None, off=0.0):
    X_, Z_ = np.meshgrid(xs, zs, indexing='ij'); Y = fn(X_, Z_) + off; P = np.stack([X_, Y, Z_], -1); e = .05; N = nrm(np.stack([fn(X_ - e, Z_) - fn(X_ + e, Z_), np.full_like(X_, 2 * e), fn(X_, Z_ - e) - fn(X_, Z_ + e)], -1)); nz = len(zs); i, j = np.meshgrid(np.arange(len(xs) - 1), np.arange(nz - 1), indexing='ij'); a = i * nz + j; k = np.ones_like(a, bool) if keep is None else keep((X_[:-1, :-1] + X_[1:, 1:]) / 2, (Z_[:-1, :-1] + Z_[1:, 1:]) / 2); a = a[k]; Fz = np.concatenate([np.stack([a, a + 1, a + nz + 1], -1), np.stack([a, a + nz + 1, a + nz], -1)]); u, inv = np.unique(Fz, return_inverse=True); W.buf(mat, area).add(P.reshape(-1, 3)[u], N.reshape(-1, 3)[u], np.zeros((len(u), 2)), (.5, 1.0), inv.reshape(-1, 3))
def terrain():
    W.area = 'T'; ax = lambda *s: np.unique(np.concatenate([np.arange(a, b + 1e-6, d) for a, b, d in s]).round(3))
    grid(hA, ax((-4.6, 4.6, .19)), ax((-8.1, 7.0, .20)), 'silt', 'A'); blend = lambda x, z: hB(x, z) - .035
    grid(blend, ax((-11.2, 11.2, .40)), ax((7.0, 34.2, .40)), 'silt', 'B', keep=lambda x, z: ~((np.abs(x) < B['sthalf'] - .05) & (z > 14.2) & (z < 18.1)))
    xs = ax((-420, -140, 28), (-140, -60, 10), (-60, -28, 4), (-28, 40, 2.1), (40, 72, 4), (72, 160, 10), (160, 440, 28)); zs = ax((-330, -120, 30), (-120, -40, 10), (-40, -12, 4), (-12, 150, 2.1), (150, 190, 4), (190, 300, 11), (300, 480, 30))
    hole = lambda x, z: ~(((np.abs(x) < 10.2) & (z > 7.8) & (z < 33.2)) | ((np.abs(x) < 4.2) & (z > -7.4) & (z < 6)) | ((x > 16.2) & (x < 33.8) & (z > 19.5) & (z < 65)) | (np.hypot(x, z - 109) < 18.5)); grid(H, xs, zs, 'silt', 'T', keep=hole)
    for i, (x, z, h, w) in enumerate([(-95, 150, 46, 34), (-140, 95, 60, 40), (120, 175, 52, 36), (165, 120, 40, 44), (-60, 215, 30, 22), (75, 235, 36, 26), (-190, 220, 80, 60), (215, 250, 90, 70), (-52, 62, 15, 9), (78, 20, 18, 11), (-75, -30, 24, 16), (60, -45, 20, 14), (30, 260, 24, 16), (-120, 20, 34, 24)]): W.mesh(S.stack(i % 4), (x, SEABED - 1.5, z), rotY(i * 1.7), (w, h, w), mat='cliff', area='far')
    for (x, z, yw, hl, L_) in ((-34, 46, .6, .5, 22), (52, 92, 2.4, -.42, 28), (-46, 118, 1.2, .62, 26), (30, -22, 1.9, .35, 18)): wreck(x, z, yw, hl, L_)
def wreck(x, z, yaw, heel, L_):
    """bare ribs and a leaning mast of a larger ship, for the haze"""
    y = float(H(x, z)) - .8; Rm = rotY(yaw) @ rotZ(heel); T = lambda v: np.array(v, float) @ Rm.T + [x, y, z]; B_ = L_ * .17; kp = [T((0, .25 + .10 * L_ * abs(t) ** 4, t * L_ / 2)) for t in np.linspace(-1, 1.06, 14)]; tube(W, kp, L_ * .014, 5, 'wood', 'far')
    for i, t in enumerate(np.linspace(-.92, .92, 19)):
        for sd in (-1, 1):
            e = (1 - abs(t) ** 2.4) ** .6; top = r.uniform(.35, 1.0) if r.random() < .75 else .2; k = np.linspace(0, top, 7); tube(W, [T((sd * B_ * e * math.sin(a * PI / 2) ** .7, .3 + L_ * .17 * (1 - math.cos(a * PI / 2)) ** .9 * (1 + .25 * t * t), t * L_ / 2)) for a in k], L_ * .010, 4, 'wood', 'far')
    for sd in (-1, 1): G = np.array([[T((sd * B_ * ((1 - abs(t) ** 2.4) ** .6) * math.sin(a * PI / 2) ** .7 * 1.03, .3 + L_ * .17 * (1 - math.cos(a * PI / 2)) ** .9 * (1 + .25 * t * t), t * L_ / 2)) for a in (.35, .5, .62)] for t in np.linspace(-.8, .5, 12)]); W.surf(G, 'wood', 'far')
    m0 = T((0, .5, L_ * .08)); m1 = T((.3, L_ * .62, L_ * .16)); tube(W, [m0, (m0 + m1) / 2, m1], [L_ * .013, L_ * .011, L_ * .006], 6, 'wood', 'far'); yd = m0 + (m1 - m0) * .66; ax_ = Rm @ np.array([1., .12, .1]); tube(W, [yd - ax_ * L_ * .17, yd, yd + ax_ * L_ * .21], [.05, .11, .05], 5, 'wood', 'far')
# ================================================================= A chapel
def vault_bay(xc, zc, hx, hz, spring, crown, keep, seed=0, nu=16, nv=10, th=.2, mat='ashlar'):
    """groined web of small stones between pointed barrels; keep(x,z)->bool leaves holes"""
    q = rng(700 + seed); hc = crown - spring
    def ar(u, half): R = (hc * hc + half * half) / (2 * half); c = R - half; return np.sqrt(np.maximum(R * R - (np.abs(u) * half + c) ** 2, 0))
    us = np.sin(np.linspace(-1, 1, nu + 1) * PI / 2 * .985) ; vs = np.sin(np.linspace(-1, 1, nv + 1) * PI / 2 * .985); f = lambda u, v: spring + np.maximum(ar(u, hx), ar(v, hz)); P = np.array([[(xc + u * hx, f(u, v), zc + v * hz) for v in vs] for u in us]); N = nrm(np.cross(np.gradient(P, axis=0), np.gradient(P, axis=1))); N = N * np.sign(N[..., 1:2] + 1e-9); on = np.array([[keep(xc + (us[i] + us[i + 1]) / 2 * hx, zc + (vs[j] + vs[j + 1]) / 2 * hz) for j in range(nv)] for i in range(nu)]); K = lambda i, j: 0 <= i < nu and 0 <= j < nv and on[i, j]
    for i in range(nu):
        for j in range(nv):
            if not on[i, j]: continue
            c = [(i, j), (i + 1, j), (i, j + 1), (i + 1, j + 1)]; d = q.normal(0, .008); lo = [P[a] - N[a] * d for a in c]; hi = [P[a] + N[a] * th for a in c]; k = np.array(hi + lo); kc = np.array([P[a] + N[a] * (th - .03) for a in c] + [P[a] + N[a] * .05 for a in c])                     # c axis points down into the room
            fl = [not K(i - 1, j), not K(i + 1, j), not K(i, j - 1), not K(i, j + 1), True, True]
            if np.dot(np.cross(k[1] - k[0], k[2] - k[0]), k[4] - k[0]) < 0: k = k[[1, 0, 3, 2, 5, 4, 7, 6]]; fl = [fl[1], fl[0]] + fl[2:]
            if any(fl[:4]): k = k + q.normal(0, .02, (8, 3))
            W.hexa(k, fl, np.minimum(q.uniform(.008, .02, 8), .02), mat); proxybox(W, kc)
def rib(p0, p1, spring, crown, keep=None, size=(.26, .24), joint=.5, area=None):
    """pointed rib between two springers"""
    p0, p1 = np.array(p0, float), np.array(p1, float); L = np.linalg.norm(p1 - p0); d = (p1 - p0) / L; P, N = arch_pts(L / 2, spring, crown, 26); c = (p0 + p1) / 2; to = lambda q, o: np.stack([(c[0] if o else 0) + d[0] * q[:, 0], q[:, 1], (c[1] if o else 0) + d[1] * q[:, 0]], -1); m = len(P) // 2
    for a, b, o in ((0, m + 1, 0), (m, len(P), 1)): W.sweep(to(P[a:b], 1), to(N[a:b], 0), moulding(size[0], size[1], 'rib') - [size[0] * .55, 0], 'ashlar', joint, keep=None if keep is None else (lambda t, o=o: keep((t + o) / 2)), area=area)
def tracery(cx, z, ax, half, y0, spring, apex, lights=2, broken=0.0, th=.22, mull=.09, area=None, seed=0, foil=True):
    """mullions, sub-arches and an eye; stones past the break are gone"""
    q = rng(800 + seed); c = np.array([cx, z], float); ax = np.array(ax, float); w = 2 * half / lights; pr = np.array([(.0, -th / 2), (mull * .5, -th / 2 + .01), (mull, -th * .18), (mull, th * .18), (mull * .5, th / 2 - .01), (0, th / 2), (-mull * .5, th / 2 - .01), (-mull, th * .18), (-mull, -th * .18), (-mull * .5, -th / 2 + .01)]) * [.55, 1]; to = lambda x, y: np.stack([c[0] + ax[0] * x, y, c[1] + ax[1] * x], -1); whole = [q.random() > broken * 1.35 for _ in range(lights - 1)]; stand = [True] + whole + [True]
    for i in range(1, lights): x = -half + w * i; ys = np.linspace(y0 - .03, spring, 8); W.sweep(to(np.full(8, x), ys), (ax[0], 0, ax[1]), pr, 'ashlar', .5, keep=None if whole[i - 1] else (lambda t, k=q.uniform(.25, .75): t < k), area=area)
    sub = spring + w * .82
    for i in range(lights):
        xc = -half + w * (i + .5); P, N = arch_pts(w / 2, spring, sub, 9); lf, rt = (stand[i], stand[i + 1]) if P[0, 0] < 0 else (stand[i + 1], stand[i])
        if not (lf or rt): continue
        W.sweep(to(xc + P[:, 0], P[:, 1]), np.stack([ax[0] * N[:, 0], N[:, 1], ax[1] * N[:, 0]], -1), pr, 'ashlar', .3, keep=None if lf and rt else (lambda t, k=q.uniform(.38, .62): t < k) if lf else (lambda t, k=q.uniform(.38, .62): t > k), area=area)
    if not all(whole): foil = False
    if foil and apex - sub > .3:
        R_ = min(half * .42, (apex - sub) * .42); yc = sub + (apex - sub) * .30 + (.12 if lights > 1 else 0); t = np.linspace(0, 2 * PI, 21); W.sweep(to(np.cos(t) * R_, yc + np.sin(t) * R_), np.stack([ax[0] * np.cos(t), np.sin(t), ax[1] * np.cos(t)], -1), pr, 'ashlar', .33, area=area)
        for k in range(4): a = k * PI / 2 + PI / 4; t = np.linspace(-1.9, 1.9, 8) + a; rr = R_ * .43; W.sweep(to(math.cos(a) * R_ * .52 + np.cos(t) * rr, yc + math.sin(a) * R_ * .52 + np.sin(t) * rr), np.stack([ax[0] * np.cos(t), np.sin(t), ax[1] * np.cos(t)], -1), pr * .6, 'ashlar', .5, area=area)
def respond(x, z, y0, yc, area=None, seed=0): pier(W, x, z, y0, yc, .17, [(k * PI / 2.0 + PI / 4, .13, .085) for k in range(4)], 24, 1.1, capH=.34, plinth=.14, capout=.07, bs=.62, seed=seed, area=area)
def chapel():
    W.area = 'A'; w = .95; x = 4.5 + w / 2; sp, cr = A['spring'], A['crown']
    win = [O(3.0, .46, 2.0, 4.0, 5.0, .22), O(7.45, .46, 2.0, 4.0, 5.0, .22), O(12.0, .46, 2.0, 4.0, 5.0, .22)]
    wz(-8.95, 7.0, x, -.3, ruin([(0, 8.6), (5, 8.2), (9, 7.6), (11.5, 6.4), (14, 5.6), (16, 6.6)], .5, 3), th=w, openings=win, seed=1, faces=(1, 1)); wz(-8.95, 7.0, -x, -.3, ruin([(0, 8.4), (4, 8.3), (7.5, 7.2), (10.2, 5.3), (12.6, 3.4), (14.4, 4.4), (16, 6.0)], .5, 5), th=w, openings=win[:2] + [O(12.0, .46, 2.0, 4.0, 5.0, .22)], seed=2)
    for sx in (1, -1):
        for i, o in enumerate(win):
            if sx < 0 and i == 2: arch(W, (sx * x, -8.95 + o['s']), (0, 1), .46, 4.0, 5.0, w, .22, 'mid', .26, jamb=2.0, keep=lambda t: t < .3); continue
            arch(W, (sx * x, -8.95 + o['s']), (0, 1), .46, 4.0, 5.0, w, .22, 'mid', .26, jamb=2.0); tracery(sx * x, -8.95 + o['s'], (0, 1), .46, 2.0, 3.9, 5.0, 2, .0 if i == 0 else .5, .16, .05, seed=i * 2 + (sx > 0), foil=False); W.box((sx * x, 1.94, -8.95 + o['s']), (w / 2 + .06, .08, .60), w=.02, chip=.3)
    wx(-5.45, 5.45, -8.475, -.3, ruin([(0, 8.4), (5.4, 9.6), (10.9, 8.6)], .4, 7), th=w, faces=(1, 0), seed=3)
    # the broken apse: arch ring stands to the left of the sun, the crown and right haunch are gone
    ap = dict(s=5.45, half=A['arch_half'], y0=-.3, spring=A['arch_spring'], apex=A['arch_apex'], ring=.5, carry=(-.3, 3.6))
    wx(-5.45, 5.45, 6.5, -.3, ruin([(0, 5.6), (1.3, 4.6), (2.2, 4.9), (3.2, 6.2), (3.9, 3.0), (5.2, 3.0), (5.8, 9.2), (6.9, 9.5), (8.4, 8.3), (10.9, 7.6)], .30, 9), th=1.0, openings=[ap], seed=4)
    arch(W, (0, 6.5), (1, 0), A['arch_half'], A['arch_spring'], A['arch_apex'], 1.0, .5, 'rich', .40, keep=lambda t: t < .17 or t > .435, jamb=0)
    c2 = 1.90; P, N = arch_pts(.98, 4.30, 6.25, 16); pr = np.array([(-.07, -.05), (0, -.12), (.07, -.05), (.07, .05), (0, .12), (-.07, .05)]); far = 0 if P[0, 0] > 0 else 1        # the last bit of window tracery still held by the ring: springs from the jamb, curls over, ends in the air
    W.sweep(np.stack([c2 + P[:, 0], P[:, 1], np.full(len(P), 6.5)], -1), np.stack([N[:, 0], N[:, 1], 0 * N[:, 0]], -1), pr, 'ashlar', .33, keep=lambda t: t < .70 if far == 0 else t > .30)
    for k in range(1): a0 = (.15, 2.2)[k]; t = np.linspace(a0, a0 + 2.1, 8); W.sweep(np.stack([c2 + (.36, -.02)[k] + .33 * np.cos(t), (5.02, 5.42)[k] + .33 * np.sin(t), 0 * t + 6.5], -1), np.stack([np.cos(t), np.sin(t), 0 * t], -1), pr * .75, 'ashlar', .3)
    for z in (-7.7, -3.35, 1.3):
        for s in (1, -1): respond(s * 4.42, z, 0, sp, seed=int(z * 10) + s)
    for (z, kp) in ((-7.85, None), (-3.35, None), (1.3, lambda t: t < .30 or t > .56)): rib((-4.35, z), (4.35, z), sp, cr - .12, kp, (.30, .30))
    hole = lambda x, z: noise1(x * .8 + z * .5, 31) * 1.1 + noise1(z * 1.1 - x * .4, 33) * .9
    vault_bay(0, -5.6, 4.35, 2.25, sp, cr, lambda x, z: not (x < -1.6 and z > -5.2 and hole(x, z) > -.05), 1); vault_bay(0, -1.02, 4.35, 2.33, sp, cr, lambda x, z: abs(x) > 1.4 + 1.2 * hole(x, z) + (.9 if x < 0 else -.3) + .55 * (z + 1.0) * .6, 2)
    for (za, zb, k1, k2) in ((-7.85, -3.35, None, lambda t: t < .42 or t > .72), (-3.35, 1.3, lambda t: t < .24 or t > .62, lambda t: t < .34 or t > .82), (1.3, 5.9, lambda t: t < .16, lambda t: t < .20)): rib((-4.35, za), (4.35, zb), sp, cr - .10, k1, (.24, .20)); rib((4.35, za), (-4.35, zb), sp, cr - .10, k2, (.24, .20))
    g = LY.GRAVE; ing = lambda x, z: abs(x - g['x']) < g['hx'] + .16 and abs(z - g['z']) < g['hz'] + .16
    paving(W, -4.5, 4.5, -8.0, 7.05, 0, 1, bed=0, missf=lambda x, z: 1.0 if ing(x, z) else (.04 + .22 * float(sm(1.5, 6, z)) * float(sm(1.2, 3.5, abs(x)))), row=(.55, .82), length=(.6, 1.15), axis='z')
    W.box((g['x'] + 1.02, .47, g['z'] - .1), (.40, .055, .92), w=.02, R=rotY(.16) @ rotZ(-.30) @ rotX(.05), chip=.4, jit=.006)          # the lid, thrown off
    for i in range(3): coffin(W, (3.9 - .1 * i, .02, -6.9 + i * .0), 0) if False else None
    vigil(W, *LY.VIG)
    for (x, z, n, sp_) in ((-3.7, 4.6, 26, .55), (-3.9, 1.6, 16, .4), (3.9, 5.1, 14, .4), (-2.7, 6.9, 20, .5), (4.0, -1.6, 8, .3)): rubble(W, x, z, 0, n, sp_, (.08, .42), seed=int(x * 7 + z), yf=hA)
    saintat(-3.0, .55, -7.62, 0, 0, 1.0); saintat(3.0, .55, -7.62, 0, 1, 1.0)
    for sx in (-3.0, 3.0): W.box((sx, .2, -7.65), (.46, .34, .36), (1, 1, 0, 1, 1, 1), .025, chip=.3)
    for i in range(12): s = r.choice([-1, 1]); z = r.uniform(-7.6, 3); candle(W, (s * r.uniform(3.7, 4.25), float(hA(s * 4, z)) - .005, z), r.uniform(.018, .035), r.uniform(.05, .22))
    chain(W, [(.35, 8.45, -5.6), (.36, 5.6, -5.6)], .10, sway=(0, .8)); bell(W, (.36, 5.02, -5.6), .30, rotZ(.05), mat='bronzeh'); chain(W, [(-1.3, 8.15, -6.4), (-1.3, 5.6, -6.4)], .09, sway=(0, .8))
    for (x, y, z, w_, L_) in ((4.2, 5.1, 6.0, .34, 1.9), (2.7, 6.0, 6.05, .4, 1.6), (3.3, 5.6, 6.02, .3, 2.3), (-4.1, 4.3, 5.95, .4, 1.7), (1.5, 6.9, 6.1, .26, 1.2), (4.38, 4.9, 1.0, .3, 1.5), (-4.4, 5.0, -3.2, .3, 1.3)): weed(W, (x, y, z), w_, L_, r.uniform(-.5, .5)); weed(W, (x + .16, y + .1, z + .05), w_ * .8, L_ * .7, r.uniform(-.9, .9))
def saintat(x, y, z, yaw, k, s=1.0, lean=(0, 0)): W.mesh(S.saint(k), (x, y, z), rotY(yaw) @ rotX(lean[0]) @ rotZ(lean[1]), s)
# ================================================================= B processional
def buttress(x, z, sx, y0, h, d=.9, w=.8, seed=0):
    """stepped, weathered, against a wall face looking to sx"""
    q = rng(900 + seed); y = y0; dd = d
    while y < h:
        hh = q.uniform(.3, .42); dd = d if y < y0 + (h - y0) * .45 else d * .68 if y < y0 + (h - y0) * .8 else d * .42; c = x + sx * dd / 2; W.box((c, y + hh / 2, z + q.normal(0, .01)), (dd / 2, hh / 2, w / 2), (1, 1, 0, 1, 1, 1), .02, chip=.22, jit=.008); y += hh
def processional():
    W.area = 'B'; x = 11.5
    wz(6.0, 24.0 - .2, x, -3.4, ruin([(0, 4.4), (4, 4.0), (8, 2.8), (11, 1.3), (14, 1.7), (17.8, 3.2)], .55, 11), th=1.0, seed=11, ends=(1, 1)); wz(26.2, 35.4, x, -3.4, ruin([(0, 3.0), (3, 1.6), (6, 2.4), (9.2, 2.8)], .5, 13), th=1.0, seed=12)
    wz(23.0, 27.0, x, 1.35, ruin([(0, 3.3), (2, 3.8), (4, 3.0)], .3, 15), th=1.0, seed=13, core=True); arch(W, (x, 25.0), (0, 1), 1.2, .1, 1.42, 1.02, .34, 'rich', .33, jamb=-2.0); wz(23.0, 27.0, x, -.4, 1.5, th=.98, openings=[O(2, 1.2, -3, .1, 1.42, .3)], seed=14, core=False)
    wz(6.0, 35.4, -x, -3.4, ruin([(0, 4.0), (4, 2.6), (8, 1.9), (12, 3.2), (15, 1.4), (18, .3), (22, -.6), (26, .8), (29.4, 1.9)], .5, 17), th=1.0, seed=15)
    for (z, h, s) in ((8.6, 3.4, 1), (12.4, 2.4, 1), (20.6, 2.0, 1), (30.2, 1.9, 1), (9.4, 2.7, -1), (13.8, 2.1, -1), (31.4, 1.2, -1)): buttress(s * 11.0, z, -s, -2.4, h, seed=int(z * 3) + s)
    for s in (1, -1): wx(*sorted((s * 5.3, s * 12.0)), 6.5, -.6, ruin([(0, 4.4), (3, 3.5), (6.7, 4.2)] if s > 0 else [(0, 3.9), (3, 2.6), (6.7, 4.4)], .45, 19 + s), th=1.0, seed=17 + s)
    # gate wall, no higher than +4
    wx(-12.0, 12.0, 34.7, -3.2, ruin([(0, 1.2), (4, 1.6), (7.0, 2.5), (9.0, 3.6), (10.2, 3.9), (12.2, 3.2), (13.6, 3.0), (15.6, 3.7), (18, 2.4), (21, 1.7), (24, 2.2)], .32, 23), th=1.4, openings=[dict(s=12.0, half=1.78, y0=-3.2, spring=-.35, apex=1.75, ring=.5)], seed=21); arch(W, (0, 34.7), (1, 0), 1.78, -.35, 1.75, 1.42, .46, 'rich', .36, jamb=-2.0)
    for s in (1, -1): W.box((s * 3.05, -1.55, 33.72), (.5, .5, .42), (1, 1, 0, 1, 1, 1), .03, chip=.3); W.box((s * 3.05, -.98, 33.72), (.58, .08, .5), w=.03, chip=.3)
    saintat(3.05, -.9, 33.70, PI + .1, 2, 1.12); saintat(-3.05, -.9, 33.70, PI - .12, 0, 1.12, (0, .05))
    stairs(W, 'z', B['st0'], B['st1'], 0, -2, 12, -B['sthalf'], B['sthalf'], 1)
    path = lambda a, b, y, sd: paving(W, -B['path'], B['path'], a, b, y, sd, bed=.11, miss=.06, row=(.6, .9), length=(.7, 1.3), tilt=.012, dy=.010); path(7.0, 14.0, 0, 21); path(18.0, 35.45, -2, 22); paving(W, -5.0, 5.0, 13.1, 14.0, 0, 23, miss=.10, tilt=.012); paving(W, -5.0, 5.0, 18.0, 18.9, -2, 24, miss=.12, tilt=.012); paving(W, 6.4, 11.4, 23.8, 26.2, -2, 25, miss=.12, axis='x', tilt=.012)
    # the dead in rows, every one with a bell that cannot ring
    for (xs, zs) in (((3.9, 5.7, 7.5, 9.2), (9.2, 11.3)), ((-3.8, -5.6, -7.4, -9.1), (9.0, 11.2, 13.0)), ((3.7, 5.4, 7.1, 8.9), (20.4, 22.4)), ((4.0, 5.9, 7.8, 9.4), (28.4, 30.4, 32.2)), ((-3.7, -5.0), (20.0, 22.4, 24.8, 31.4)), ((-8.8, -7.2), (30.6, 32.4))):
        for a in xs:
            for b in zs:
                if r.random() < .10 or abs(a) < 5.4 and 12.3 < b < 19.5: continue
                px, pz = a + r.normal(0, .16), b + r.normal(0, .16)
                if np.hypot(px + 6.8, pz - 28) < 1.2 or np.hypot(px - 3.4, pz - 27.2) < 1.2: continue
                grave(W, px, pz, float(hB(px, pz)), PI + r.normal(0, .12), slab=r.random() < .22); GR.append((px, pz))
    boat(W, (LY.BOAT['x'], -2.12, LY.BOAT['z']), LY.BOAT['yaw'], .40, LY.BOAT['L']); W.mesh(S.anchor(), (-5.1, -2.25, 27.4), rotY(.7) @ rotX(-.95) @ rotZ(.25), 1.0); chain(W, [(-5.9, -1.35, 27.9), (-6.4, -1.75, 27.2), (-6.9, -1.92, 26.6), (-7.6, -1.9, 26.4)], .17)
    # bells somebody dragged north, larger as they go
    for (px, pz, s, k) in ((1.35, 8.4, .13, 1), (-1.2, 11.9, .17, 1), (1.5, 19.5, .24, 1), (-1.55, 23.9, .31, 1), (1.75, 29.6, .42, 1), (-1.5, 32.3, .36, 0)): yy = float(hB(px, pz)); bell(W, (px, yy + s * .78, pz), s, rotY(r.uniform(-.5, .5)) @ rotX(1.75), 16, crack=True); chain(W, [(px + .05, yy + .05, pz + s * 1.3), (px - .1, yy + .035, pz + s + .5), (px + .12, yy + .03, pz + s + 1.2)], .07 + s * .06)
    for (px, pz, n, s) in ((10.0, 16.6, 26, .7), (-9.8, 15.8, 22, .7), (9.8, 32.8, 18, .5), (-10.0, 27.6, 30, .8), (4.9, 33.4, 12, .35), (-5.2, 33.4, 14, .4), (9.9, 21.4, 14, .5), (5.6, 7.6, 14, .4), (-6.4, 7.7, 16, .45)): rubble(W, px, pz, 0, n, s, (.08, .46), seed=int(px * 11 + pz), yf=hB)
    for (px, py, pz, yw) in ((2.6, 2.2, 33.95, 0), (4.6, 1.9, 33.96, 0), (-2.4, 2.6, 33.95, 0), (-5.4, 1.5, 33.95, 0), (10.95, 1.6, 9.8, PI / 2), (10.95, 2.4, 12.6, PI / 2), (10.95, 1.5, 28.2, PI / 2), (-10.9, 1.6, 11, PI / 2), (-10.9, 2.2, 18.3, PI / 2), (10.95, 2.4, 24.4, PI / 2), (10.95, 1.9, 26.1, PI / 2)):
        for k in range(3): L_ = r.uniform(.9, 2.2); weed(W, (px + (r.uniform(-.4, .4) if yw == 0 else 0), py + r.uniform(-.2, .3), pz + (r.uniform(-.4, .4) if yw else 0)), r.uniform(.25, .42), L_, yw + r.uniform(-.4, .4))
    for k in range(7): a = r.uniform(-2.8, 2.8); weed(W, (-8.0 + .4 * r.random(), -.75 + r.uniform(-.2, .25), LY.BOAT['z'] + a), .5, r.uniform(.7, 1.2), PI / 2 + r.uniform(-.3, .3), 2 if k % 2 else 3)
    chain(W, [(3.6, 2.4, 33.9), (3.62, -.2, 33.9)], .13, sway=(0, .7)); chain(W, catenary((2.6, 2.2, 33.86), (7.0, 1.2, 33.9), 1.1), .14)
GR = []
# ================================================================= F long stair
def longstair():
    W.area = 'F'; h = F['half']; paving(W, -h, h, 35.45, F['flat'], -2, 31, miss=.03); 
    n = 12; za = np.linspace(F['s0'], F['s1'], n + 1)
    for i in range(n): paving(W, -h, h, za[i] + .30, za[i + 1], -2 + (i + .5) / 6 , 40 + i, bed=0, row=(.9, 1.0), length=(.7, 1.4), tilt=.004, dy=.004)
    for i in range(n): proxy_aabb(W, -h + .02, h - .02, -2.9, -2 + (i + .5) / 6 - .055, za[i] + .07, za[i + 1] + .06)
    stairs_front(za, -2, 1 / 6, h); paving(W, -F['landhalf'], F['landhalf'], F['land0'] - .02, F['land1'], 0, 55, row=(.7, 1.0), length=(.8, 1.4)); prev = F['land1']
    for k, (a, b, ya, yb) in enumerate(FL):
        if a > prev: paving(W, -h, h, prev, a, ya, 56 + k, row=(.7, 1.0), length=(.8, 1.4))
        stairs(W, 'z', a, b, ya, yb, 12, -h, h, 60 + k); prev = b
    paving(W, -4.7, 4.7, prev, 90.8, 6, 66, row=(.7, 1.0), length=(.8, 1.5))
    for s in (1, -1):                                                              # flanking walls rise from the silt to a broken knee-high parapet
        for (z0, z1, xx, sd) in ((35.4, F['land0'], h + .3, 1), (F['land0'], F['land1'], F['landhalf'] + .3, 2), (F['land1'], FL[2][1], h + .3, 3), (FL[2][1], 90.4, 5.0, 4)):
            if s > 0 and sd == 2: wz(z0, 56.5, s * xx, -6.5, lambda t: -.05, th=.6, seed=70, core=False); wz(60.6, z1, s * xx, -6.5, lambda t: -.05, th=.6, seed=71, core=False); continue
            q = noise1; f = lambda t, z0=z0, sd=sd, s=s: float(fstair(z0 + t)) + max(.02, .42 + .55 * noise1((z0 + t) * .5, 80 + sd + 9 * (s > 0))) + (.0 if sd != 4 else .1); wz(z0, z1, s * xx, float(fstair(z0)) - 4.4, f, th=.6, seed=72 + sd + 10 * (s > 0), core=False)
        for z, k in ((37.4, 0), (53.6, 1), (61.6, 2), (67.6, 0), (76.6, 1), (85.2, 2)):   # saints that lost their heads, one plinth empty
            xx = (h if not 53 < z < 61.5 else F['landhalf']) + .36; y = float(fstair(z)); W.box((s * xx, y - .1, z), (.46, .85, .46), (1, 1, 0, 1, 1, 1), .035, chip=.3, jit=.008); W.box((s * xx, y + .80, z), (.56, .08, .56), w=.03, chip=.35)
            if s < 0 and z == 67.6: rubble(W, s * xx - .3, z + .2, y + .9, 5, .2, (.12, .3), seed=9); continue
            saintat(s * xx, y + .87, z, -s * PI / 2 + (.18 * s), (k + (s > 0)) % 3, 1.18, (r.normal(0, .03), r.normal(0, .04)))
        zs = [37.4, 53.6]; 
        for (z0, z1) in ((37.4, 45.5), (45.5, 53.6), (61.6, 67.6), (67.6, 76.6), (76.6, 85.2)): chain(W, catenary((s * (h + .3), float(fstair(z0)) + (1.25 if z0 != 45.5 else 1.1), z0), (s * (h + .3), float(fstair(z1)) + (1.25 if z1 != 45.5 else 1.1), z1), .75), .2)
        W.box((s * (h + .36), float(fstair(45.5)) + .3, 45.5), (.24, .95, .24), (1, 1, 0, 1, 1, 1), .04, chip=.4)
        for (px, pz) in ((s * 6.2, 41), (s * 6.8, 50), (s * 6.0, 66), (s * 6.6, 75), (s * 7.5, 82)): rubble(W, px, pz, 0, 14, .9, (.15, .7), seed=int(pz * 3 + s), yf=H)
    # fog gate: free-standing arch, thin enough that the tower is seen over it
    y = 6; wx(-4.7, 4.7, FOG['z'], y - .6, ruin([(0, 9.4), (1.6, 10.8), (3.2, 12.6), (4.7, 13.4), (6.4, 12.4), (7.6, 11.2), (9.4, 8.6)], .4, 33), th=1.2, openings=[dict(s=4.7, half=FOG['half'], y0=y - .6, spring=y + 3.1, apex=y + FOG['h'], ring=.55)], seed=81); arch(W, (0, FOG['z']), (1, 0), FOG['half'], y + 3.1, y + FOG['h'], 1.25, .55, 'rich', .36, jamb=y); arch(W, (0, FOG['z'] - .45), (1, 0), FOG['half'] + .5, y + 3.1, y + FOG['h'] + .62, .5, .3, 'mid', .4, jamb=y)
    for s in (1, -1):
        buttress(s * 3.9, FOG['z'] - .6 - .3, 0, y - .3, y + 3.2, .9, .9, 7); saintat(s * 3.55, y + 1.35, FOG['z'] - .92, PI, (s > 0) * 1, 1.15); W.box((s * 3.55, y + .55, FOG['z'] - .95), (.5, .8, .42), (1, 1, 0, 1, 1, 1), .03, chip=.3)
        for k in range(3): weed(W, (s * r.uniform(.6, 3.2), y + 5.2 + r.uniform(0, 1.2), FOG['z'] - .72), .4, r.uniform(1.2, 2.4), r.uniform(-.3, .3))
        chain(W, [(s * 2.9, y + 6.4, FOG['z'] - .75), (s * 2.92, y + 3.6, FOG['z'] - .75)], .14, sway=(0, .8)); bell(W, (s * 2.92, y + 3.08, FOG['z'] - .75), .34, rotZ(.04 * s), mat='bronzeh')
    for (px, pz, s_) in ((2.4, 57.4, .48), (-2.6, 68.4, .55), (2.7, 77.2, .62), (-3.1, 84.9, .7), (1.9, 40.2, .4)): yy = float(fstair(pz)); bell(W, (px, yy + s_ * .78, pz), s_, rotY(r.uniform(-.7, .7)) @ rotX(1.75), 18, crack=True); chain(W, [(px, yy + .06, pz + s_ * 1.3), (px - .3, yy + .04, pz + s_ + .8)], .12)
def stairs_front(za, y0, dy, h):
    for i in range(len(za) - 1):
        v = -h; top = y0 + (i + .5) * dy
        while v < h - .02: f = v + r.uniform(.9, 1.7); f = h if h - f < .5 else f; W.box(((v + f) / 2, top - .13, za[i] + .14), ((f - v) / 2 - .004, .13, .17), (v == -h, f == h, 0, 1, 1, 0), .022, mat='flag', chip=.2, jit=.004); v = f
# ================================================================= G arena + belfry
def arena():
    W.area = 'G'; cx, cz, y = 0, 109, 6.0; q = rng(3); edges = [1.25, 2.1, 3.0, 3.95, 4.9, 5.55, 6.5, 7.5, 8.5, 9.55, 10.6, 11.6, 12.3, 13.4, 14.5, 15.6, 16.7, 17.8, 18.9, 20.2]; inlay = {5: 1, 11: 1}
    pt = lambda R_, a: (cx + math.sin(a) * R_, cz + math.cos(a) * R_)
    for i in range(len(edges) - 1):
        r0, r1 = edges[i] + .006, edges[i + 1] - .006; ring = i in inlay; n = max(6, int(2 * PI * (r0 + r1) / 2 / ((.62 if ring else q.uniform(.85, 1.15))))); n = 16 * max(1, round(n / 16)) if ring else n; o = q.uniform(0, 1)
        for k in range(n):
            a0, a1 = (k + o) / n * 2 * PI + .004 / r0 * 1.5, (k + 1 + o) / n * 2 * PI - .004 / r0 * 1.5; m = 3 if r1 * (a1 - a0) > .5 or r1 < 4 else 2; A_ = np.linspace(a0, a1, m); poly = [pt(r1, a) for a in A_] + [pt(r0, a) for a in A_[::-1]]
            if ring: W.slab(poly, y + .002, .012, .1, 'bronze' if k % 2 == 0 and i == 5 or k % 4 == 0 else 'flag', .002, .002, rnd=.02 if k % 2 else None)
            else: breakup(W, poly, q, y, .017, .1, 'flag', .005, .006, None, False, .20, .25)
    grid(lambda x, z: 5.925 + 0 * np.asarray(x), np.linspace(-20.6, 20.6, 12), np.linspace(109 - 20.6, 109 + 20.6, 12), 'ember', 'G', keep=lambda x, z: np.hypot(x, z - 109) < 20.5)
    W.slab([pt(1.24, a) for a in np.linspace(0, 2 * PI, 25)[:-1]], y + .004, .02, .1, 'bronze', 0, 0)
    for k in range(16): a = (k + .5) / 16 * 2 * PI; d = .03; [W.slab([pt(ra, a - d / ra), pt(rb, a - d / rb), pt(rb, a + d / rb), pt(ra, a + d / ra)], y + .006, .006, .05, 'bronze', 0, 0, uvrot=False) for ra, rb in ((5.6, 11.55), (12.35, 19.2)) if q.random() > .12]
    # rim: knee-high parapet in fragments, stumps, and beyond it a broken ring of great piers
    for k in range(24):
        a0, a1 = k / 24 * 2 * PI + .02, (k + 1) / 24 * 2 * PI - .02; am = (a0 + a1) / 2; south = abs(am - PI) < .30
        if south: continue
        hh = .25 + .75 * max(0, noise1(k * 1.3, 91) + .35); p0, p1 = pt(20.05, a0), pt(20.05, a1); wall(W, p1, p0, y - .1, ruin([(0, y + hh), (2.6, y + hh * .8), (5.2, y + hh)], .22, 100 + k), .62, seed=100 + k, core=True); pier(W, *pt(20.3, a0 - .02), y - .1, y + 3, .34, m=20, drum=1.4, broken=y + q.uniform(.7, 1.5), seed=200 + k)
        if k % 2 == 0 and not 2.45 < am < 3.85: R_ = 24.5; top = y + q.choice([3.2, 5.0, 7.5, 9.5]) * q.uniform(.8, 1.15); px, pz = pt(R_, am); by = float(H(px, pz)) - .5; pier(W, px, pz, by, 30, .62, [(j * PI / 4, .58, .20 if j % 2 == 0 else .13) for j in range(8)], 32, 1.6, broken=top, seed=230 + k, lean=(q.normal(0, .02), q.normal(0, .02))); [W.box((ex, float(H(ex, ez)) + .22, ez), (.5, .42, .5), w=.09, R=rotY(q.uniform(0, 3)) @ rotX(q.normal(0, .5)), chip=.6, jit=.05) for ex, ez in q.normal(0, 1.6, (3, 2)) + [px, pz]]
    for (a, s_, tp) in ((.55, 1.15, 1.7), (1.15, .8, 1.75), (1.75, 1.35, 1.62), (2.35, .7, 1.8), (-.62, 1.0, 1.7), (-1.05, 1.5, 1.66), (-1.6, .75, 0.0), (-2.15, 1.1, 1.72), (.12, .85, 1.7)): px, pz = pt(19.75 + s_ * .5, a); bell(W, (px, y + (s_ * .80 if tp else 0), pz), s_, rotY(a + q.uniform(-.8, .8)) @ rotX(tp), 28, crack=True)
    for (a, n, s_) in ((.35, 22, .8), (.95, 26, .9), (1.5, 20, .8), (-.4, 24, .9), (-.9, 20, .8), (-1.4, 24, .8), (-2.4, 20, .8), (2.1, 18, .8)): px, pz = pt(20.4, a); rubble(W, px, pz, y, n, s_, (.08, .6), seed=int(a * 50) + 300)
    belfry()
def belfry():
    W.area = 'belfry'; y = 5.4; z0, z1, hx = BELL['z0'], BELL['z1'], BELL['half']; big = dict(course=(.66, .95), length=(1.2, 2.4), wmul=2.2, out=.022, chip=.2)
    # south face, whole to the bell chamber; the other faces rot away behind it
    op = [dict(s=hx, half=3.3, y0=y, spring=y + 8.2, apex=y + 14.4, ring=.9), dict(s=hx - 2.35, half=1.25, y0=y + 18.5, spring=y + 24.5, apex=y + 27.6, ring=.5), dict(s=hx + 2.35, half=1.25, y0=y + 18.5, spring=y + 24.5, apex=y + 27.6, ring=.5), dict(s=hx, half=3.7, y0=y + 30.0, spring=y + 34.6, apex=y + 40.2, ring=.7, carry=(-1.2, 4.6))]
    wx(-hx, hx, z0 + .9, y, ruin([(0, 45.0), (1.7, 47.0), (3.0, 46.2), (4.4, 46.8), (7.2, 48.4), (8.6, 44.6), (9.7, 40.8), (11.2, 37.0), (12.8, 33.6), (14.4, 30.8)], .8, 41), th=1.8, openings=op, seed=121, **big)
    for o, k, jb, jt in ((op[0], 'rich', y, .62), (op[1], 'mid', op[1]['y0'], .5), (op[2], 'mid', op[2]['y0'], .5)): arch(W, (o['s'] - hx, z0 + .9), (1, 0), o['half'], o['spring'], o['apex'], 1.9, o['ring'], k, jt, jamb=jb)
    arch(W, (0, z0 + .9), (1, 0), 3.7, op[3]['spring'], op[3]['apex'], 1.9, .7, 'mid', .6, jamb=op[3]['y0'], keep=lambda t: t > .30); arch(W, (0, z0 - .1), (1, 0), 4.2, y + 8.2, y + 15.2, .6, .5, 'mid', .6, jamb=y)
    for o in op[1:3]: tracery(o['s'] - hx, z0 + .9, (1, 0), 1.25, o['y0'], o['spring'], o['apex'], 2, .25, .4, .16, seed=int(o['s']), foil=True)
    wz(z0, z1, hx - .8, y, faces=(1, 0), top=ruin([(0, 33.0), (3, 30.5), (5, 24), (8, 19), (11, 27)], 1.0, 43), th=1.6, openings=[dict(s=5.5, half=1.5, y0=y + 9, spring=y + 16, apex=y + 19, ring=.5)], seed=122, **big); wz(z0, z1, -hx + .8, y, faces=(0, 1), top=ruin([(0, 45.5), (2.5, 43.5), (4, 38), (6, 36.5), (8, 30.0), (11, 34.0)], 1.0, 45), th=1.6, openings=[dict(s=5.5, half=1.5, y0=y + 9, spring=y + 16, apex=y + 19, ring=.5), dict(s=5.5, half=2.0, y0=y + 24, spring=y + 29, apex=y + 32, ring=.5)], seed=123, **big)
    wx(-hx, hx, z1 - .8, y, faces=(0, 1), top=ruin([(0, 34.0), (2, 31), (4.0, 13), (9.8, 11), (12.4, 22), (14.4, 27)], 1.0, 47), th=1.6, openings=[dict(s=hx, half=3.4, y0=y, spring=y + 8, apex=y + 14, ring=.6)], seed=124, **big)
    for (sx, sz, h) in ((1, 0, 31.5), (-1, 0, 47.8), (-1, 1, 35.5), (1, 1, 27.5)):    # stepped corner buttresses, one ending in a pinnacle
        q = rng(int(130 + sx + 3 * sz)); yy = y
        while yy < h:
            f = (yy - y) / 46; w = 1.55 - .42 * (f > .22) - .34 * (f > .48) - .26 * (f > .72); hh = q.uniform(.6, .85); c = (sx * (hx + .15 + (w - .8) * .2), yy + hh / 2, (z0 if sz == 0 else z1) + (-.35 if sz == 0 else .35)); W.box(c, (w, hh / 2, w), (1, 1, 0, yy + hh >= h - .9 or q.random() < .06, 1, 1), .05, chip=.2, jit=.016); proxy_aabb(W, c[0] - w * .94, c[0] + w * .94, yy, yy + hh, c[2] - w * .94, c[2] + w * .94); yy += hh
            if any(abs(f - k) < .012 for k in (.22, .48, .72)): W.box((c[0], yy + .1, c[2]), (w + .16, .13, w + .16), w=.06, chip=.3)
    for i in range(7): f = 1 - i / 7; W.box((-hx - .15, 47.9 + i * .72, z0 - .35), (.62 * f + .05, .38, .62 * f + .05), w=.05, chip=.3, jit=.02, R=rotY(.02 * i))
    for (yy, w) in ((y + 16.6, .30), (y + 29.0, .32)): [W.box((x_, yy, z0 - .10), (.72, .24, w), w=.06, chip=.25, jit=.012) for x_ in np.arange(-hx + .7, hx - .5, 1.47)]
    # flanking screens with empty lancets
    for (xa, xb, tops, sd) in ((hx + 1.2, 21.5, [(0, 24.0), (3, 23.2), (6, 20.0), (8.5, 21.4), (10.5, 15.5), (13.1, 12.0)], 51), (-18.5, -hx - 1.2, [(0, 9.5), (2.4, 12.6), (4.6, 12.0), (6.4, 17.8), (8.4, 19.5), (10.1, 21.5)], 53)):
        ln = xb - xa; ops = [dict(s=s_, half=1.15, y0=y + 3.0, spring=y + 10.0 - (1.6 if t_ else 0), apex=y + 13.0 - (1.6 if t_ else 0), ring=.45) for s_, t_ in (((2.6, 0), (6.4, 0), (10.0, 1)) if xa > 0 else ((3.6, 1), (7.4, 0)))]; wx(xa, xb, z0 + 2.6, y - 1.5, ruin(tops, .7, sd), th=1.3, faces=(0, 1), openings=ops, seed=sd, **big)
        for o in ops: arch(W, (xa + o['s'], z0 + 2.6), (1, 0), 1.15, o['spring'], o['apex'], 1.36, .45, 'mid', .5, jamb=o['y0'], keep=(lambda t: t < .8) if o['s'] == 10.0 else None); tracery(xa + o['s'], z0 + 2.6, (1, 0), 1.15, o['y0'], o['spring'], o['apex'], 2, .45, .3, .12, seed=int(o['s'] * 3), foil=True)
        for s_ in np.arange(.6, ln, 3.9): buttress(xa + s_, z0 + 1.3, 0, y - 1, y + 9 + 3 * r.random(), 1.0, 1.0, int(s_ * 7) + sd)
    for sg, xx, yt in ((1, 17.5, 21.0), (-1, -15.5, 18.5)):                       # flying buttresses still leaning on the tower
        t = np.linspace(0, 1, 14); a = np.array([sg * (hx - .15), 27.5 if sg > 0 else 29.0]); b = np.array([xx, yt - 5.0]); px = a[0] + (b[0] - a[0]) * t; py = a[1] + (b[1] - a[1]) * t ** 1.9; P = np.stack([px, py, 0 * t + z0 + 3.2], -1); tn = nrm(np.gradient(P, axis=0)); up = np.stack([-tn[:, 1], tn[:, 0], 0 * t], -1) * (1 if sg > 0 else -1); W.sweep(P, up * np.sign(up[:, 1:2]), [(-.35, -.4), (.35, -.4), (.55, -.25), (.55, .25), (.35, .4), (-.35, .4)], 'ashlar', .8, .02, .012, keep=(lambda t: t < .52 or t > .7) if sg < 0 else None)
    paving(W, -5.6, 5.6, 128.6, z1 - 1.6, 5.94, 131, row=(.9, 1.3), length=(1.0, 1.9), miss=.12)
    # the empty bell-frame: two trestles, a headstock with its wheel, nothing hanging in it
    fy, zc = y + 29.6, z0 + 5.2; bm = lambda a, b, w=.42: plank(W, a, b, w, w, (.1, .2, 1) if abs(a[2] - b[2]) < .1 else (0, 1, 0), jit=.02)
    for zz in (zc - 2.2, zc + 2.2): bm((-6.6, fy, zz), (6.4, fy, zz), .5); bm((-3.6, fy, zz), (-.7, fy + 7.6, zz)); bm((3.6, fy, zz), (.7, fy + 7.6, zz)); bm((-1.5, fy + 7.4, zz), (1.5, fy + 7.4, zz), .5); bm((-2.6, fy + 2.8, zz), (2.6, fy + 2.8, zz), .34); bm((-2.7, fy, zz), (-2.7, fy + 2.6, zz), .3)
    bm((0, fy + 8.0, zc - 3.1), (0, fy + 8.0, zc + 3.1), .62); th = np.linspace(0, 2 * PI, 29); wc = np.array([0, fy + 8.0, zc - 2.75]); tube(W, [wc + [math.cos(a) * 2.3, math.sin(a) * 2.3, 0] for a in th[:24]], .11, 6, 'wood'); [plank(W, wc, wc + np.array([math.cos(a) * 2.3, math.sin(a) * 2.3, 0]), .14, .09, (0, 0, 1)) for a in np.arange(5) * PI / 3.1]
    for (px, pz, L_, s_) in ((-1.6, zc - 2.2, 13.0, .34), (1.4, zc - 2.0, 19.5, .34), (.2, zc + 1.8, 9.0, .30), (3.2, zc - 2.2, 7.0, .30), (-3.4, zc + 2.0, 16, .3)): chain(W, [(px, fy + (7.2 if abs(px) < 2 else 0), pz), (px, fy + (7.2 if abs(px) < 2 else 0) - L_, pz)], s_, sway=(0, 1.0))
    # great chains from the tower to the rim of the floor
    pt = lambda R_, a: np.array([math.sin(a) * R_, 0, 109 + math.cos(a) * R_])
    for (a, hx_, hy, sag) in ((.78, 5.2, 27, 4.2), (-.70, -5.4, 36, 5.4), (1.38, 6.6, 21, 3.0), (-1.32, -6.4, 24, 3.6)): e = pt(20.9, a) + [0, 6.6, 0]; chain(W, catenary((hx_, hy, z0 - .3), e, sag, 40), .5); W.box(e + [0, -.5, 0], (.5, .55, .5), (1, 1, 0, 1, 1, 1), .05, chip=.4); tube(W, [e + [math.cos(t) * .2, .12 + math.sin(t) * .2, 0] for t in np.linspace(0, 6.28, 10)], .05, 5)
    for (px, pz) in ((-5.5, 129.6), (4.2, 129.8), (9.5, 130.6), (-10.5, 131.0), (0.5, 137), (13.5, 131.5)): rubble(W, px, pz, 5.6, 26, 1.3, (.2, 1.3), seed=int(px * 5) + 400)
# ================================================================= B -> C and C cloister
def cloister():
    W.area = 'C'; y = -5.0; z0, z1 = BC['z0'], BC['z1']; stairs(W, 'x', BC['xs'], BC['xe'], -2, -5, 18, z0, z1, 5, ends=(0, 0)); [wx(11.9, 16.1, z, -5.4, lambda s: 1.0, th=.9, seed=140 + i, faces=((1, 0) if i == 0 else (0, 1)), core=False) for i, z in enumerate((z0 - .45, z1 + .45))]
    n = 9; xs = np.linspace(11.95, 16.05, n); 
    for i, xx in enumerate(xs[::2]): yy = -2 - (xx - BC['xs']) / (BC['xe'] - BC['xs']) * 3; yy = min(-2, yy); rib((xx, z0 - .02), (xx, z1 + .02), yy + 1.75, yy + 3.15, None, (.24, .26), .3)
    for i in range(12):
        xa, xb = 11.95 + i * .345, 11.95 + (i + 1) * .345; ya = -2 - max(0, xa - BC['xs']) / 4.5 * 3
        P, N = arch_pts(1.24, 1.75, 3.2, 6)
        for j in range(len(P) - 1): k = np.array([(xa, ya + P[j, 1] + .2 * N[j, 1], 25 + P[j, 0] + .2 * N[j, 0]), (xb, ya + P[j, 1] + .2 * N[j, 1], 25 + P[j, 0] + .2 * N[j, 0]), (xa, ya + P[j + 1, 1] + .2 * N[j + 1, 1], 25 + P[j + 1, 0] + .2 * N[j + 1, 0]), (xb, ya + P[j + 1, 1] + .2 * N[j + 1, 1], 25 + P[j + 1, 0] + .2 * N[j + 1, 0]), (xa, ya + P[j, 1], 25 + P[j, 0]), (xb, ya + P[j, 1], 25 + P[j, 0]), (xa, ya + P[j + 1, 1], 25 + P[j + 1, 0]), (xb, ya + P[j + 1, 1], 25 + P[j + 1, 0])]); k = k if np.dot(np.cross(k[1] - k[0], k[2] - k[0]), k[4] - k[0]) > 0 else k[[1, 0, 3, 2, 5, 4, 7, 6]]; W.hexa(k, (0, 0, 0, 0, 0, 1), .012); proxybox(W, k)
    proxy_aabb(W, 12, 16, -1.0, 1.2, z0 - .8, z1 + .8) if False else None
    x0, x1, z0, z1 = C['x0'], C['x1'], C['z0'], C['z1']; tp = lambda seed, base=-.1, amp=.3: ruin([(0, base), (20, base)], amp, seed)
    wz(z0 - 1, z1 + 1, x0 - .5, y - .4, ruin([(0, .5), (20, .55)], .2, 61), th=1.0, openings=[dict(s=7.0, half=1.2, y0=y - .4, spring=-2.75, apex=-1.35, ring=.32)], seed=151); arch(W, (x0 - .5, 25), (0, 1), 1.2, -2.75, -1.35, 1.02, .32, 'rich', .3, jamb=y)
    wz(z0 - 1, z1 + 1, x1 + .5, y - .4, ruin([(0, .5), (20, .45)], .2, 63), th=1.0,  faces=(1, 0), seed=152); wx(x0, x1, z0 - .5, y - .4, ruin([(0, .5), (18, .5)], .2, 65), th=1.0, faces=(1, 0), seed=153, ends=(0, 0))
    wx(x0, x1, z1 + 1.5, y - .4, ruin([(0, 1.2), (18, 1.2)], .1, 67), th=3.0, openings=[dict(s=9.0, half=1.3, y0=y - .4, spring=-2.9, apex=-1.5, ring=.4)], seed=154, ends=(0, 0), core=False, faces=(0, 1)); [arch(W, (25, z), (1, 0), 1.3, -2.9, -1.5, .7, .4, 'rich', .3, jamb=y) for z in (z1 + .36, CD['z1'] - .36 - .9)]
    pas = [(23.7 - .0, z1 + .7), (26.3, z1 + .7)]; [wz(z1 + .6, CD['z1'] - .1, xx, y - .3, lambda s: -2.7, th=.5, seed=156 + i, faces=((1, 0) if i == 0 else (0, 1)), core=False, proxy=False) for i, xx in enumerate((23.7 - .25 + .5 - .25 - .26, 26.3 + .26))]
    P, N = arch_pts(1.3, -2.9, -1.5, 7)
    for i in range(5):
        za, zb = z1 + .6 + i * .42, z1 + .6 + (i + 1) * .42
        for j in range(len(P) - 1): k = np.array([(25 + P[a, 0] + o * N[a, 0], P[a, 1] + o * N[a, 1], zz) for o in (.25, 0) for a in (j, j + 1) for zz in (za, zb)]); k = k if np.dot(np.cross(k[1] - k[0], k[2] - k[0]), k[4] - k[0]) > 0 else k[[1, 0, 3, 2, 5, 4, 7, 6]]; W.hexa(k, (0, 0, 0, 0, 0, 1), .012)
    paving(W, 23.7, 26.3, z1, CD['z1'], y, 71)
    gx0, gx1, gz0, gz1 = C['gx0'], C['gx1'], C['gz0'], C['gz1']; rg = dict(row=(.6, .9), length=(.65, 1.2)); paving(W, x0, x1, z0, gz0 + .2, y, 72, axis='x' if 0 else 'z', **rg); paving(W, x0, x1, gz1 - .2, z1, y, 73, **rg); paving(W, x0, gx0 + .2, gz0 + .2, gz1 - .2, y, 74, axis='x', **rg); paving(W, gx1 - .2, x1, gz0 + .2, gz1 - .2, y, 75, axis='x', **rg)
    # garth: drowned lawn under a hand of water
    grid(lambda x, z: -5.17 + .05 * fbm(np.asarray(x) * .7, np.asarray(z) * .7, 3, 12) + .10 * np.exp(-np.maximum(np.minimum(np.minimum(x - gx0, gx1 - x), np.minimum(z - gz0, gz1 - z)), 0) / .5) + .11 * sm(.55, .75, fbm(np.asarray(x) * .45, np.asarray(z) * .45, 3, 15)), np.arange(gx0 - .1, gx1 + .2, .3), np.arange(gz0 - .1, gz1 + .2, .3), 'silt', 'C')
    bw = (gx1 - gx0) / 5; sp, ap = -2.75, -1.55
    for side in range(4):
        for k in range(5):
            c = -2 * bw + k * bw; ctr, ax = [((25 + c, gz0), (1, 0)), ((25 + c, gz1), (1, 0)), ((gx0, 28 + c), (0, 1)), ((gx1, 28 + c), (0, 1))][side]; gone = (side, k) in ((1, 3), (3, 1)); arch(W, ctr, ax, bw / 2 - .13, sp, ap, .46, .20, 'mid', .27, keep=(lambda t: t < .3) if gone else None)
            if not gone: tracery(ctr[0], ctr[1], ax, bw / 2 - .13, sp, sp - .02, ap, 2, .18, .14, .055, seed=side * 5 + k, foil=False) if (side + k) % 3 else None
        (a, b) = [((gx0, gz0), (gx1, gz0)), ((gx0, gz1), (gx1, gz1)), ((gx0, gz0), (gx0, gz1)), ((gx1, gz0), (gx1, gz1))][side]; L_ = gx1 - gx0; ops = [dict(s=bw * (k + .5), half=bw / 2 - .1, y0=-6, spring=sp, apex=ap, ring=.2) for k in range(5)]; prof = [ruin([(0, -.5), (4, -.7), (7, -.4), (11.2, -.6)], .2, 71), ruin([(0, -.5), (5.4, -.8), (6.8, -2.6), (8.6, -2.5), (9.4, -1.0), (11.2, -.6)], .2, 73), ruin([(0, -.6), (11.2, -.5)], .2, 75), ruin([(0, -.7), (2.0, -1.2), (2.8, -2.6), (4.2, -2.5), (5.0, -.9), (11.2, -.6)], .2, 77)][side]; wall(W, a, b, sp + .1, prof, .5, ops, 160 + side, course=(.2, .3), length=(.35, .7), core=False)
        for k in range(6):
            p = np.array(a) + (np.array(b) - np.array(a)) * k / 5; t = nrm(np.array(b, float) - np.array(a, float)); nn = np.array([-t[1], t[0]])
            if k in (0, 5):
                if side < 2: pier(W, p[0], p[1], y - .05, sp + .12, .20, [(j * PI / 2 + PI / 4, .20, .10) for j in range(4)], 32, .7, capH=.32, seed=170 + side * 7 + k, bs=.7, capout=.06)
                continue
            for o in (-.12, .12): pier(W, p[0] + nn[0] * o, p[1] + nn[1] * o, y + .02, sp + .10, .078, [], 10, 3, capH=.26, plinth=.10, bs=.42, capout=.045, seed=180 + side * 7 + k + (o > 0), base=True, broken=(y + .9 if (side, k) == (1, 4) and o > 0 else None))
        for k in (0, 4): s0, s1 = bw * k + .2, bw * (k + 1) - .2; d = nrm(np.array(b, float) - np.array(a, float)); wall(W, np.array(a) + d * s0, np.array(a) + d * s1, y - .05, lambda s: y + .52, .34, (), 190 + side * 5 + k, course=(.2, .3), length=(.4, .8), core=False)
        for k in range(1, 4): s0, s1 = bw * k + .2, bw * (k + 1) - .2; d = nrm(np.array(b, float) - np.array(a, float)); m = np.array(a) + d * (s0 + s1) / 2; hx = (s1 - s0) / 2 + .1; W.box((m[0], y - .08, m[1]), (hx, .10, .22) if side < 2 else (.22, .10, hx), (1, 1, 0, 1, 1, 1), .025, mat='flag', chip=.25, jit=.006)
    # lean-to roof: rafters and what is left of the boards
    for side in range(4):
        for i, s in enumerate(np.arange(.6, 17.6, .92)):
            if 23.4 < 16 + s < 26.6 and False: continue
            q = r.random(); hi, lo = .05, -.62; f = {0: lambda s, u: (16 + s, 19 + u * 3.5), 1: lambda s, u: (16 + s, 37 - u * 3.5), 2: lambda s, u: (16 + u * 3.5, 19 + s), 3: lambda s, u: (34 - u * 3.5, 19 + s)}[side]
            if side == 1 and 6.5 < s < 9.5 or side == 3 and 4 < s < 8.5: e = r.uniform(.3, .6) if q < .5 else 0
            else: e = 1.03 if q > .14 else r.uniform(.25, .7)
            if e < .2 or (s < 3.2 or s > 14.8) and side > 1: continue
            a, b = f(s, -.06), f(s, e); plank(W, (a[0], hi, a[1]), (b[0], hi + (lo - hi) * e - (.25 if e < .9 else 0), b[1]), .10, .15, jit=.008)
            for u0 in np.arange(.04, .98, .16):
                if e < .9 or r.random() < .42 + (.4 if side == 1 else 0): continue
                p, p2 = f(s - .46 + r.normal(0, .03), u0), f(s + .50, u0); yy = hi + (lo - hi) * u0 + .10; plank(W, (p[0], yy, p[1]), (p2[0], yy + r.normal(0, .012), p2[1]), .46, .035, jit=.006)
    # the slab with the sword in it, and the drowned round it
    W.box((25, -5.02, 28), (.62, .34, 1.2), (1, 1, 0, 1, 1, 1), .03, chip=.35, jit=.006); W.box((25, -4.735, 28), (.70, .055, 1.28), w=.025, chip=.4, jit=.006)
    for (a, b, yw) in ((21.2, 24.2, .1), (28.6, 24.6, -.1), (21.0, 31.6, 2.9), (23.2, 32.4, 3.3), (28.9, 27.4, .3), (20.9, 27.6, .5)): grave(W, a, b, -5.17, PI + yw, slab=False)
    for (a, b, n, s_) in ((29.6, 24.8, 22, .6), (27.8, 33.4, 24, .7), (16.8, 20.0, 12, .4), (33.2, 35.9, 16, .5), (33.0, 23.6, 18, .5), (17.0, 36.2, 10, .4)): rubble(W, a, b, -5.05 if 19 < a < 31 and 22 < b < 34 else -5, n, s_, (.08, .4), seed=int(a * 3 + b))
    for i in range(24): s = r.integers(0, 4); u = r.uniform(.6, 10.6); p = [(gx0 + u, gz0 + .3), (gx0 + u, gz1 - .3), (gx0 + .3, gz0 + u), (gx1 - .3, gz0 + u)][s]; weed(W, (p[0], r.uniform(-1.2, -.6), p[1]), r.uniform(.25, .45), r.uniform(.8, 1.9), (0 if s < 2 else PI / 2) + r.uniform(-.3, .3))
    for (a, b) in ((17.2, 22.2), (32.8, 20.4), (32.7, 33.0)): coffin(W, (a, -4.98 + .19, b), r.uniform(-.3, .3)) if False else coffin(W, (a, -5, b - .1), (PI / 2 if a < 20 else -PI / 2), .16)
    for (px, pz, s_) in ((20.6, 23.4, .4), (17.4, 30.6, .3), (29.4, 30.4, .5)): bell(W, (px, (-5.17 if px > 19.4 else -5) + s_ * .75, pz), s_, rotY(r.uniform(0, 6)) @ rotX(1.75), 18, crack=True)
# ================================================================= D nave
def nave():
    W.area = 'D'; y = -5.0; x0, x1, z0, z1 = D['x0'], D['x1'], D['z0'], D['z1']; w = D['wall']; sp, cr = D['spring'], D['crown']; bays = [40.0, 45.2, 50.4, 55.6, 60.8, 66.0]; mids = [(a + b) / 2 for a, b in zip(bays[:-1], bays[1:])]; L_ = z1 + w - z0
    lan = [dict(s=m - z0, half=.78, y0=-2.0, spring=2.0, apex=3.7, ring=.3) for m in mids]
    wz(z0 - w, z1 + w, x1 + w / 2, y - .4, ruin([(0, 7.0), (12, 7.2), (17, 6.6), (28, 6.9)], .22, 81), th=w, faces=(1, 0), openings=[dict(o, s=o['s'] + w) for o in lan], seed=201)
    wz(z0 - w, z1 + w, x0 - w / 2, y - .4, ruin([(0, 6.9), (14, 6.6), (28, 7.0)], .22, 83), th=w, openings=[dict(s=DE['z0'] + 1.1 - z0 + w, half=1.1, y0=0.0, spring=1.9, apex=3.2, ring=.32)], seed=202)
    for i, m in enumerate(mids): arch(W, (x1 + w / 2, m), (0, 1), .78, 2.0, 3.7, w + .02, .3, 'mid', .3, jamb=-2.0); tracery(x1 + w / 2, m, (0, 1), .78, -2.0, 2.0, 3.7, 2, .15 + .18 * i % .6, .22, .08, seed=30 + i); W.box((x1 + w / 2, -2.06, m), (w / 2 + .08, .10, .98), w=.025, chip=.3)
    arch(W, (x0 - w / 2, 64.4), (0, 1), 1.1, 1.9, 3.2, w + .04, .32, 'rich', .3, jamb=0.0)
    big = dict(s=9.5, half=2.75, y0=-1.6, spring=1.6, apex=5.5, ring=.45); sm1 = dict(s=2.9, half=.85, y0=1.0 - .4, spring=2.6, apex=4.4, ring=.3); sm2 = dict(s=16.4, half=.95, y0=-2.0, spring=2.0, apex=4.0, ring=.3)
    wx(x0, x1, z1 + w / 2, y - .4, ruin([(0, 7.6), (5, 8.2), (9.5, 9.6), (13, 7.6), (19, 6.8)], .4, 85), th=w, openings=[big, sm1, sm2], seed=203, ends=(0, 0)); arch(W, (25, z1 + w / 2), (1, 0), 2.75, 1.6, 5.5, w + .04, .45, 'rich', .38, jamb=-1.6, keep=lambda t: t < .40 or t > .50); tracery(25, z1 + w / 2, (1, 0), 2.75, -1.6, 1.6, 5.5, 4, .34, .3, .11, seed=61)
    for o in (sm1, sm2): arch(W, (x0 + o['s'], z1 + w / 2), (1, 0), o['half'], o['spring'], o['apex'], w + .02, .3, 'mid', .3, jamb=o['y0']); tracery(x0 + o['s'], z1 + w / 2, (1, 0), o['half'], o['y0'], o['spring'], o['apex'], 2, .3, .2, .08, seed=int(o['s']))
    wx(x0, x1, z0 - w / 2, y - .4, ruin([(0, 6.8), (6, 6.9), (13, 6.7), (19, 6.8)], .22, 87), th=w, openings=[dict(s=9.5, half=1.3, y0=y - .4, spring=-2.9, apex=-1.5, ring=.4), dict(s=9.5, half=1.5, y0=1.2, spring=2.6, apex=4.4, ring=.35)], seed=204, ends=(0, 0)); arch(W, (25, z0 - .36), (1, 0), 1.3, -2.9, -1.5, .74, .42, 'rich', .3, jamb=y); arch(W, (25, z0 - w / 2), (1, 0), 1.5, 2.6, 4.4, w, .35, 'mid', .33, jamb=1.2, keep=lambda t: t < .3 or t > .6)
    px, pz = D['px'], D['pz']
    for i, a in enumerate(px):
        for j, b in enumerate(pz): pier(W, a, b, y, sp, .36, seed=210 + i * 5 + j)
    for b in bays[1:-1]: respond(x1 - .12, b, y, sp, seed=int(b)); respond(x0 + .12, b, y if b < 54 else y, sp, seed=int(b) + 3)
    xl = [x0, px[0], px[1], x1]; hole = lambda x, z: noise1(x * .45 + z * .31, 131) + .8 * noise1(z * .5 - x * .3, 133)
    for i in range(3):
        for j in range(5):
            xa, xb, za, zb = xl[i], xl[i + 1], bays[j], bays[j + 1]; mid = i == 1; keep = (lambda x, z: hole(x, z) < (.10 if 50 < z < 58 else .62) + .30 * max(0, abs(x - 25) - 2.6)) if mid else (lambda x, z: hole(x, z) < .80); vault_bay((xa + xb) / 2, (za + zb) / 2, (xb - xa) / 2, (zb - za) / 2, sp, cr, keep, 300 + i * 5 + j, 16 if mid else 10, 10, .24)
            br = (lambda: (lambda t, a=r.uniform(.25, .6), b=r.uniform(.05, .35): not a < t < a + b)) if mid else (lambda: None); rib((xa, za), (xb, zb), sp, cr - .1, br(), (.24, .22), .85); rib((xb, za), (xa, zb), sp, cr - .1, br(), (.24, .22), .85)
    for j, b in enumerate(bays[1:-1]):
        for i in range(3): rib((xl[i], b), (xl[i + 1], b), sp, cr - .08, (lambda t, a=.38 + .1 * (j % 2): not a < t < a + .22) if i == 1 and j in (1, 2) else None, (.34, .40), .85)
    for j in range(5):
        for a in px: rib((a, bays[j]), (a, bays[j + 1]), sp, cr - .08, None, (.34, .40), .85)
    paving(W, x0, x1, z0 - w, z1, y, 81, row=(.7, 1.05), length=(.75, 1.5), missf=lambda x, z: .02 + .10 * (abs(x - 25) > 5)); grid(lambda x, z: -5.05 + .10 * sm(4, 9, np.abs(np.asarray(x) - 25)) * (vnoise(np.asarray(x) * .7, np.asarray(z) * .5, 5) * 1.6 - .4) + .22 * np.exp(-np.minimum(np.asarray(x) - x0, x1 - np.asarray(x)) / .45), np.arange(x0, x1 + .1, .45), np.arange(z0, z1 + .1, .45), 'silt', 'D')
    # stair along the east wall, its flank packed with bones
    stairs(W, 'z', DST['zs'], DST['ze'], y, 0, 30, x0, DST['x1'], 9, length=(.8, 1.6), ends=(0, 1)); paving(W, x0 - w, DST['x1'] + .05, DST['ze'], z1, 0, 82); zz = np.linspace(DST['zs'] + .7, z1, 9); top = lambda z: min(0, -5 + (z - DST['zs']) / 8.6 * 5) - .30
    for a, b in zip(zz[:-1], zz[1:]): bonewall(W, (DST['x1'] + .10, b), (DST['x1'] + .10, a), y - .05, max(y + .15, top((a + b) / 2)), seed=int(a * 3), skulls=False)
    for z in np.arange(DST['zs'] + .4, z1, .62): yy = min(0, -5 + (z - DST['zs']) / 8.6 * 5); W.box((DST['x1'] + .02, yy + .02 - .12, z), (.17, .17, .30), w=.03, chip=.3, jit=.01, R=rotX(-.52 if yy < 0 else 0)); W.box((DST['x1'] + .02, yy + .28 + .05 * r.normal(), z), (.13, .20, .27), w=.04, chip=.4, jit=.02, R=rotX(-.52 if yy < 0 else 0)) if r.random() < .7 else None
    # ossuary niches below the west sills and along the south wall
    for j, m in enumerate(mids): bonewall(W, (x1 - .10, m + 2.05), (x1 - .10, m - 2.05), y - .05, y + 2.0 + .3 * noise1(j, 7), seed=20 + j) if False else bonewall(W, (x1 - .12, m - 2.05), (x1 - .12, m + 2.05), y - .05, y + 2.0 + .3 * noise1(j, 7), seed=20 + j)
    for (a, b) in ((16.2, 19.6), (19.9, 23.0), (27.0, 30.2), (30.5, 33.9)): bonewall(W, (b, z0 + .12), (a, z0 + .12), y - .05, y + 2.3, seed=int(a * 7)) if False else bonewall(W, (a, z0 + .12), (b, z0 + .12), y - .05, y + 2.3, seed=int(a * 7))
    for (a, b) in ((40.5, 44.8), (45.6, 50.0), (50.8, 53.8)): bonewall(W, (x0 + .12, b), (x0 + .12, a), y - .05, y + 1.9, seed=int(a * 5))
    # a congregation of the upright dead, all facing the tower
    for (xs, zs) in (((32.0, 33.2), (43.0, 44.9, 46.8, 51.6, 53.4, 55.2, 57.0)), ((17.0, 18.2), (43.0, 44.9, 46.8, 48.7, 50.6)), ((21.8, 28.2), (42.4,))):
        for a in xs:
            for b in zs:
                if r.random() < .12 or np.hypot(a - 31.6, b - 49) < 1.5: continue
                COF.append((a, b)); coffin(W, (a + r.normal(0, .07), y - .02, b + r.normal(0, .08)), math.atan2(-a, 137 - b) + r.normal(0, .06), r.normal(.05, .04), r.normal(0, .035), lid=r.random() > .15, h=r.uniform(1.75, 2.05))
    # the bier
    ax_, az = LY.AL['x'], LY.AL['z']
    for (hx, hz, y0_, y1_, sd) in ((3.0, 2.2, y, y + .17, 91), (2.4, 1.6, y + .17, y + .34, 92)):
        paving(W, ax_ - hx, ax_ + hx, az - hz, z1, y1_, sd, length=(.7, 1.3)); [W.box((ax_ - hx + (k + .5) * hx / 2, y1_ - .11, az - hz + .06), (hx / 4 - .004, .10, .08), (1, 1, 0, 1, 1, 0), .02, mat='flag', chip=.25) for k in range(4)]; [W.box((ax_ + s * (hx - .06), y1_ - .11, az - hz + .4 + k * .8), (.08, .10, .39), (1, 1, 0, 1, 1, 1), .02, mat='flag', chip=.25) for s in (-1, 1) for k in range(int((z1 - az + hz) / .8))]
    W.box((ax_, y + .34 + .42, az + .55), (1.12, .44, .46), (1, 1, 0, 1, 1, 1), .03, chip=.3, jit=.006); W.box((ax_, y + 1.27, az + .55), (1.3, .105, .6), w=.035, chip=.35, jit=.006); [arch(W, (ax_ - .84 + k * .56, az + .10), (1, 0), .20, y + .78, y + 1.02, .08, .06, 'plain', .2, jamb=y + .4) for k in range(4)]
    for i in range(46): s = r.choice([-1, 1]); a = r.uniform(.2, 2.2); candle(W, (ax_ + s * a, y + (.34 if a < 2.3 else 0) if r.random() < .8 or a > 1.2 else y + 1.375, az + (r.uniform(-1.2, -.2) if a < 1.25 else r.uniform(-1.3, 2.3))) if a > 1.25 or r.random() < .5 else (ax_ + s * r.uniform(.75, 1.2), y + 1.375, az + r.uniform(.1, 1.0)), r.uniform(.018, .036), r.uniform(.06, .28))
    for (a, b, n, s_) in ((24, 52, 30, 1.3), (27.4, 48.2, 20, .9), (31.6, 59.6, 24, .8), (22.6, 57.6, 16, .7), (18.8, 52.6, 12, .5), (33.4, 41.2, 14, .5), (21.4, 41.0, 10, .4)): rubble(W, a, b, y, n, s_, (.08, .5), seed=int(a * 3 + b * 2))
    for i in range(60): s = r.choice([-1, 1]); a = 25 + s * r.uniform(6.5, 8.9); b = r.uniform(41, 62); W.mesh(S.femur(), (a, y + .02 + .02 * r.random(), b), rotY(r.uniform(0, 6)) @ rotZ(PI / 2 + r.normal(0, .1)), 1) if a > 18.2 or b < 54 else None
    for i in range(16): a = r.choice([33.6, 33.2, 18.6, 30.6]); b = r.uniform(41, 60); W.mesh(S.skull(110), (a + r.normal(0, .3), y + .09, b), rotY(r.uniform(0, 6)) @ rotX(r.normal(0, .5)), 1)
    for (a, b, h) in ((24.7, 45.2, 6.1), (25.5, 60.8, 6.1), (17.9, 50.4, 6.1)): chain(W, [(a, h, b), (a, h - 4.6 - r.random() * 1.5, b)], .12, sway=(0, 1.0))
    bell(W, (27.2, h - 6.0, 53.0), .45) if False else None
    for i in range(16): a = r.uniform(17, 33); weed(W, (a, r.uniform(3.4, 5.0) if 22 < a < 28 else r.uniform(2.5, 4.2), z1 - .08), .4, r.uniform(1, 2.4), r.uniform(-.3, .3))
COF = []
# ================================================================= E gallery
def gallery():
    W.area = 'E'; P = [np.array(p) for p in E['p']]; h = E['half']
    def strip(poly_): return lambda q: poly_(q)
    a, b = np.array([14.6, 64.35]), np.array([2.9, 58.35]); ctr = [np.array([14.4, 64.4]), np.array([12.4, 64.2]), np.array([3.6, 59.0])]
    L_, R_ = LY.L_, LY.R_                                                            # exact collider outline
    for i in range(3):
        p, q = P[i], P[i + 1]; d = nrm(q - p); n = np.array([-d[1], d[0]]); ln = np.linalg.norm(q - p); quad = [L_[i], L_[i + 1], R_[i + 1], R_[i]]
        def cl(poly, quad=quad):
            c = np.mean(quad, 0)
            for k in range(4):
                A_, B_ = np.array(quad[k]), np.array(quad[(k + 1) % 4]); e = B_ - A_; nn = np.array([e[1], -e[0]]); s = np.dot(nn, A_); 
                if np.dot(nn, c) > s: nn, s = -nn, -s
                poly = clip(poly, nn[0], nn[1], s)
                if len(poly) < 3: return None
            if i == 2: poly = clip(poly, -1, 0, -4.62)
            return poly if len(poly) >= 3 else None
        th = math.atan2(d[1], d[0]); c_, s_ = math.cos(th), math.sin(th); rot = lambda poly: [(p[0] + u * c_ - v * s_, p[1] + u * s_ + v * c_) for u, v in poly]; q_ = rng(310 + i); u = -.8
        while u < ln + .8:
            e = u + q_.uniform(.65, .95); v = -h - .4
            while v < h + .4:
                f = v + q_.uniform(.7, 1.3); f = h + .4 if h + .4 - f < .3 else f; g = cl(rot([(u + .005, v + .005), (e - .005, v + .005), (e - .005, f - .005), (u + .005, f - .005)]))
                if g and len(g) >= 3: breakup(W, g, q_, 0, .017, .1, 'flag', .007, .007, None, False)
                v = f
            u = e
    for side, sd in ((L_, 0), (R_, 1)):
        for i in range(3):
            p, q = np.array(side[i]), np.array(side[i + 1])
            if i == 2: t = (4.75 - p[0]) / (q[0] - p[0]); q = p + (q - p) * t
            if p[0] < 4.7: continue
            d = nrm(q - p); n = np.array([-d[1], d[0]]); c = (p + q) / 2; n = n if np.dot(n, c - np.mean([L_[1], R_[1], L_[2], R_[2]], 0)) > 0 else -n; o = n * .26; ln = np.linalg.norm(q - p); ops = [dict(s=ln * (k + .5) / 3, half=ln / 6 - .5, y0=-14, spring=-4.6, apex=-1.5, ring=.35) for k in range(3)] if i == 1 else ()
            wall(W, p + o, q + o, -10.5, ruin([(0, .75), (ln, .72)], .06 if i == 1 else .2, 320 + i + 3 * sd), .52, ops, 330 + i + 3 * sd, core=True)
            for w_ in ops: arch(W, p + o + d * w_['s'], d, w_['half'], -4.6, -1.5, .56, .34, 'mid', .4)
            if i == 1:                                                              # what is left of an arcaded screen on the north side frames the tower
                nrth = n[1] > 0
                for k in range(5): s_ = ln * (.04 + k * .23); pp = p + o + d * s_; tall = nrth and k in (0, 1, 2, 3); pier(W, pp[0], pp[1], .60, 3.2, .13, [(j * PI / 2, .11, .06) for j in range(4)], 20, 1.0, capH=.3, plinth=.12, bs=.55, capout=.06, broken=None if tall and k != 3 else (.9 + r.uniform(.4, 1.6)), seed=340 + k + 7 * sd)
                if nrth:
                    for k in (0, 1): s_ = ln * (.04 + (k + .5) * .23); arch(W, p + o + d * s_, d, ln * .115 - .06, 3.2, 4.75, .34, .24, 'mid', .3)
                    wall(W, p + o, p + o + d * ln * .31, 3.25, ruin([(0, 5.4), (1.6, 5.2), (3.2, 4.0)], .3, 351), .34, [dict(s=ln * (.04 + (k + .5) * .23), half=ln * .115 - .06, y0=0, spring=3.2, apex=4.75, ring=.24) for k in (0, 1)], 352, course=(.2, .3), length=(.3, .7), core=False)
    under = np.array([[(L_[i][0], -.45, L_[i][1]), (R_[i][0], -.45, R_[i][1])] for i in range(4)]); W.surf(under, 'ashlar', flip=True); [proxybox(W, [(q[0], yy, q[1]) for yy in (-.4, -.05) for q in (L_[i], L_[i + 1], R_[i], R_[i + 1])]) for i in range(3)]
    for (t, s_) in ((.25, .36), (.62, .5)): c = P[1] + (P[2] - P[1]) * t; n = nrm(np.array([-(P[2] - P[1])[1], (P[2] - P[1])[0]])); c = c - n * 1.1; bell(W, (c[0], s_ * .78, c[1]), s_, rotY(r.uniform(0, 6)) @ rotX(1.75), 18, crack=True)
    for t in (.12, .45, .8): c = P[1] + (P[2] - P[1]) * t; rubble(W, c[0], c[1], 0, 9, .9, (.07, .22), seed=int(t * 90))
def footing(area, x, z):
    """height of the ground a stone would come to rest on"""
    if area == 'A': return float(hA(x, z)) if abs(x) < 4.45 and -7.95 < z < 7 else float(hB(x, z)) if z > 7 else float(H(x, z)) - .12
    if area == 'B': return float(hB(x, z)) if abs(x) < 11 and 7 < z < 34 else -2.0 if z > 34 and abs(x) < 3.5 else float(H(x, z)) - .12
    if area == 'C': return -5.0 if 16 < x < 34 and 19 < z < 37 else float(H(x, z)) - .12
    if area == 'D': return -5.0 if 15.5 < x < 34.5 and 40 < z < 66 and not (x < 18.2 and z > 54) else float(H(x, z)) - .12
    if area == 'F': return float(fstair(z)) if abs(x) < (4.75 if F['land0'] < z < F['land1'] or z > FL[2][1] else 3.75) and 35.4 < z < 91 else float(H(x, z)) - .12
    if area == 'E': return float(H(x, z)) - .12
    return 6.0 if np.hypot(x, z - 109) < 20.4 else 5.7 if z > 128 and abs(x) < 22 else float(H(x, z)) - .12
def fallen():
    """what the walls have lost lies along their feet"""
    q = rng(4242)
    for (ar, x, z, nx, nz, dr, fc) in W.losses:
        for k in (0, 1):
            if not fc[k] or q.random() > .55: continue
            s_ = 1 if k == 0 else -1; f = 1 + q.uniform(.12, .55) / max(.2, math.hypot(nx, nz)); px, pz = x + nx * s_ * f, z + nz * s_ * f; y = footing(ar, px, pz)
            if ar == 'F' and abs(px) < 3.6: continue
            rubble(W, px, pz, y, int(1 + min(4, dr * 1.6)), .28, (.09, .26 + min(.30, dr * .14)), seed=int(px * 31 + pz * 17), yf=None)
    W.losses.clear()
def shadowfloors():
    """hidden slabs under the floors so that no light creeps up through joints"""
    for (a, b, c, d, y) in ((-5.4, 5.4, -8.9, 7, -.75), (15.6, 34.4, 19.1, 66, -5.5), (-3.5, 3.5, 35.4, 53, -2.4)): proxy_aabb(W, a, b, y - .3, y, c, d)
AREAS = dict(T=terrain, A=chapel, B=processional, F=longstair, G=arena, C=cloister, D=nave, E=gallery)
if __name__ == '__main__':
    sel = [a for a in sys.argv[1:] if a in AREAS] or list(AREAS)
    W.ground = footing
    for a in sel: t = time.time(); AREAS[a](); W.flush(); fallen(); W.flush(); print(a, 'built', f'{time.time() - t:.1f}s')
    if len(sel) == len(AREAS):                                                         # what was placed by hand or by chance gets its collider too
        g_ = LY.GRAVE; W.col += [('box', (g_['x'] - g_['hx'] + .12, g_['x'] + g_['hx'] + .55, 0, .9, g_['z'] - g_['hz'] + .1, g_['z'] + g_['hz'] - .1, 1, 'dirt'))] + [('box', (sx - .46, sx + .46, 0, 2.0, -8.0, -7.29, 1, 'stone')) for sx in (-3.0, 3.0)]
        for fn, a in W.col: getattr(LY, fn)(*a, tag='prop')
        LY.write()
    shadowfloors(); X.finish(W, sel, RAW, OUTD, H, hA, fstair, dict(graves=GR, coffins=COF))
