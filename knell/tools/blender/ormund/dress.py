"""Wraps, ropes, irons, harness, cassock sheets and lattices: everything worn, still as geometry with trim uvs."""
from body import *
import gear, cassock
def R4(x0, y0, x1, y1): return (x0 / 4096, y0 / 4096, x1 / 4096, y1 / 4096)
BUV = dict(rope=R4(8, 8, 1032, 392), wrap=R4(1048, 8, 2584, 392), band=R4(2600, 8, 4088, 392)); SKIN_V0 = 408 / 4096
def R2(x0, y0, x1, y1): return (x0 / 2048, y0 / 2048, x1 / 2048, y1 / 2048)
CUV = dict(skirt=R2(4, 4, 2044, 1000), under=R2(4, 1010, 1020, 1430), scap=R2(1030, 1010, 1440, 2040), shroud=R2(1450, 1010, 2040, 1640), bodice=R2(4, 1440, 1020, 1735), mantle_l=R2(4, 1745, 1020, 2040), mantle_r=R2(1450, 1650, 2040, 2040))
f = fields(); UP, HD, LG = f['upper'], f['hand'], f['leg']
def fld(p): return np.where(p[..., 0] > .84, HD.sample(p), UP.sample(p))
def ray_r(fd, c, d, r0=.012, r1=.14, n=64):
    """outermost surface radius from c along d (arrays n,3)"""
    r = np.linspace(r0, r1, n); v = np.stack([fd(c + d * q) for q in r], -1); ins = v < 0; last = n - 1 - np.argmax(ins[..., ::-1], -1); last = np.where(ins.any(-1), last, 0); return r[last]
def limb(x):
    """axis point of the arm at |x| in T-pose"""
    x = np.asarray(x, float); S, E, W = SHX, ELB, WR; a = np.where((x < E[0])[..., None], S + (E - S) * ((x - S[0]) / (E[0] - S[0]))[..., None], E + (W - E) * ((x - E[0]) / (W[0] - E[0]))[..., None]); return a
def coil(x0, x1, pitch, r, trim='rope', uv=None, side=1, wob=.35, seg=6, flat=None, lift=.5, per=14, seed=0, tile=.13, fit=.6):
    turns = (x1 - x0) / pitch; n = int(turns * per) + 1; t = np.linspace(0, 1, n); th = t * turns * 2 * np.pi + seed; x = x0 + (x1 - x0) * t; x = x + perlin(np.stack([th * .31, th * 0 + seed, th * 0], 1)) * pitch * wob; c = limb(x); d = np.stack([np.zeros(n), np.cos(th), np.sin(th)], 1); q = ray_r(fld, c, d); w = np.ones(5) / 5; q2 = np.convolve(np.pad(q, 2, mode='edge'), w, 'valid'); q = np.maximum(q * fit + q2 * (1 - fit), q - .001); C = c + d * (q + r * lift)[:, None]
    p = sweep(C, r, seg, uv or BUV[trim], tile=tile, caps=True, squash=flat, up=d[0]); a = p.axis; ctr = C; p = bind(p, (C if flat is None else p.V * [1, 1, 1])[a] if flat is None else p.V); 
    if side < 0: p.xf(R=np.diag([-1.0, 1, 1])); p.w = [(b[:-2] + ('_r' if b.endswith('_l') else '_l') if b[-2:] in ('_l', '_r') else b, w) for b, w in p.w]
    return p
def cuff(x0, x1, over=.006, n=16, side=1, th=.005, uv=None, bulge=0.0):
    """iron ring hammered shut round the arm"""
    xs = [x0, x0, (x0 + x1) / 2, x1, x1]; a = np.arange(n) / n * 2 * np.pi; rs = []
    for x in np.linspace(x0, x1, 5): c = np.tile(limb(x), (n, 1)); d = np.stack([np.zeros(n), np.cos(a), np.sin(a)], 1); rs.append(ray_r(fld, c, d))
    q = np.max(rs, 0); q = np.maximum(q, (np.roll(q, 1) + np.roll(q, -1)) / 2); q = np.maximum(q, q.mean() * .97) + over; V, uv_ = [], []; g = uv or BUV['band']; vs = [0, .08, .5, .92, 1]; off = [-over - .002, th * .6, th + bulge, th * .6, -over - .002]
    for x, v, o in zip(xs, vs, off):
        for k in range(n + 1): c = limb(x); V.append(c + np.array([0, np.cos(a[k % n]), np.sin(a[k % n])]) * (q[k % n] + o)); uv_.append((g[0] + (g[2] - g[0]) * k / n, g[1] + (g[3] - g[1]) * v))
    i, j = np.meshgrid(np.arange(4), np.arange(n), indexing='ij'); q0 = (i * (n + 1) + j).ravel(); T = np.stack([q0, q0 + n + 1, q0 + n + 2, q0 + 1], 1); grp = np.array([r * n + k % n for r in range(5) for k in range(n + 1)]); p = Part(V, T, uv_, grp=grp)
    if (p.normals().N * (p.V - np.vstack([limb(x) for x in np.abs(p.V[:, 0])]))).sum() < 0: p.T = p.T[:, ::-1]; p.normals(True)
    m = np.tile(limb((x0 + x1) / 2), (len(p.V), 1)); bind(p, m)
    if side < 0: p.xf(R=np.diag([-1.0, 1, 1])); p.w = [(b[:-2] + ('_r' if b.endswith('_l') else '_l') if b[-2:] in ('_l', '_r') else b, w) for b, w in p.w]
    return p
def on_trunk(pts, off, n=40, it=8):
    """lay a curve on the trunk (x may be negative)"""
    c = curve(pts, n); s = np.sign(c[:, :1]); s[s == 0] = 1; q = c * np.hstack([s, s * 0 + 1, s * 0 + 1]); q = UP.project(q, off, it); q[:, 0] = np.maximum(q[:, 0], 0); return q * np.hstack([s, s * 0 + 1, s * 0 + 1])
def rope_on(C, r, seg=7, tile=None, w=None, caps=True):
    p = sweep(C, r, seg, BUV['rope'], tile=tile or r * 15, caps=caps); return bind(p, C[p.axis])
def wraps():
    ps = []
    # left arm: hawser burns and turns of rope from wrist to elbow, a few turns high on the arm
    ps.append(coil(.665, .858, .0150, .0082, side=1, per=12)); ps.append(coil(.345, .400, .0165, .0090, side=1, seed=2, per=13))
    # right arm: iron. two bands on the upper arm, a manacle at the wrist, rags between
    ps.append(cuff(.345, .372, side=-1)); ps.append(cuff(.430, .452, side=-1)); ps.append(cuff(.808, .856, side=-1, over=.009, th=.007, bulge=.003)); ps.append(coil(.60, .775, .034, .021, 'wrap', side=-1, per=13, seg=6, flat=(.12, 1.0), lift=.03, seed=1, tile=.30, wob=.6, fit=.92)); ps.append(cuff(.585, .600, side=-1, over=.007))
    ps.append(coil(.60, .650, .030, .018, 'wrap', side=1, per=13, seg=6, flat=(.12, 1.0), lift=.03, seed=4, tile=.30, wob=.6, fit=.92))
    return ps
def harness():
    ps = []
    for s in (1, -1):
        for k, (dx, r) in enumerate(((0, .0125), (.030, .0115))):
            P = [(.115 + dx, 1.500, -.245), (.120 + dx, 1.560, -.165), (.130 + dx, 1.560, -.080), (.128 + dx, 1.505, .030), (.140 + dx * .7, 1.420, .062), (.158 + dx * .3, 1.335, .040 + dx * .3), (.170, 1.290 - dx, -.030), (.160, 1.300 - dx, -.110), (.130 + dx * .5, 1.380, -.170), (.118 + dx, 1.450, -.235)]
            C = curve(P, 46); inner = UP.project(C, r * .85, 8); m = sstep(.0, .12, np.linspace(0, 1, 46)) * (1 - sstep(.86, 1.0, np.linspace(0, 1, 46))); C = C + (inner - C) * m[:, None]; C[1:-1] = (C[:-2] + 2 * C[1:-1] + C[2:]) / 4; C[:, 0] *= s; ps.append(rope_on(C, r))
    # belly ropes that hold the cassock up
    for i, (y, r) in enumerate(((1.112, .0135), (1.090, .0155), (1.066, .0140))):
        th = np.linspace(-np.pi, np.pi, 37); C = cassock.waist_ring(th, .020 + r * .5); C[:, 1] += y - cassock.WAIST + .006 * np.sin(th * 2 + i); p = sweep(C, r, 7, BUV['rope'], tile=r * 15, caps=False, up=(0, 1, 0)); p.w = [('pelvis', np.full(len(p.V), .55)), ('spine_01', np.full(len(p.V), .45))]; ps.append(p)
    kn = np.array([.052, 1.090, .082]); a = np.linspace(0, 2 * np.pi, 15)
    for rot, sc in ((0.3, 1.0), (1.5, .85), (2.4, .7)): C = kn + np.stack([np.cos(a) * .024 * sc, np.sin(a) * .026, np.sin(a * 2) * .008 + .006 * sc], 1) @ rotm((0, 0, 1), rot).T; p = sweep(C, .0125, 6, BUV['rope'], tile=.18, caps=False, up=(0, 0, 1)); p.w = [('pelvis', np.full(len(p.V), .55)), ('spine_01', np.full(len(p.V), .45))]; ps.append(p)
    return ps
def leg_wraps(side):
    """bandages from the toes to under the knee"""
    ps = []; A, B, K = J['foot_l'], J['ball_l'], J['calf_l']; x0 = A[0]
    def ax(t): return curve([(x0, .44, -.050), (x0, .30, -.070), (x0, .15, -.086), (x0, .085, -.070), (x0 + .002, .052, -.030), (x0 + .006, .036, .020), (x0 + .008, .030, .070)], 200)[np.clip((np.asarray(t) * 199).astype(int), 0, 199)]
    turns, n = 15, 15 * 13; t = np.linspace(.0, .97, n); th = t * turns * 2 * np.pi; c = ax(t); tg = np.gradient(ax(np.linspace(0, 1, 200)), axis=0)[np.clip((t * 199).astype(int), 0, 199)]; tg /= np.linalg.norm(tg, axis=1, keepdims=True); u = np.tile([1.0, 0, 0], (n, 1)); v = np.cross(tg, u); d = u * np.cos(th)[:, None] + v * np.sin(th)[:, None]; q = ray_r(LG.sample, c, d, .008, .075, 60); C = c + d * (q + .002)[:, None]; C[:, 1] = np.maximum(C[:, 1], .006)
    p = sweep(C, .0165, 6, BUV['wrap'], tile=.28, caps=True, squash=(.14, 1.0), up=d[0]); V = p.V; V[:, 1] = np.maximum(V[:, 1], .001); bind(p)
    if side < 0: p.xf(R=np.diag([-1.0, 1, 1])); p.w = [(b[:-2] + '_r', w) for b, w in p.w]
    return [p]
def skirt_grid(P, nu, nv, name): # resample a fine sheet
    v, u = np.linspace(0, P.shape[0] - 1, nv), np.linspace(0, P.shape[1] - 1, nu); return P[np.round(v).astype(int)][:, np.round(u).astype(int)]
def crop(P, end):
    """cut every column of a draped sheet off at row end[u] (fractional), keeping the grid size"""
    n = P.shape[0]; r = np.linspace(0, 1, n)[:, None] * end[None]; i = np.minimum(r.astype(int), n - 2); f = (r - i)[..., None]; c = np.arange(P.shape[1])[None]; return P[i, c] * (1 - f) + P[i + 1, c] * f
def hemline(P):
    """ragged, clear of the feet in front, a short train behind"""
    u = np.linspace(0, 1, P.shape[1]); th = .4 + u * (2 * np.pi - .8); back = .5 - .5 * np.cos(th); return crop(P, 90 + 24 * back ** 2 + 5 * perlin(np.stack([th * 2.3, th * 0 + 5.1, th * 0], 1)) + 7 * perlin(np.stack([th * 6.3, th * 0 + 1.1, th * 0], 1)))
def flare(P):
    """salt-stiff cloth stands away from the legs in the lower third"""
    s = 1 - sstep(.10, .70, P[..., 1]); c = np.array([0, 0, -.045]); Q = P.copy(); k = 1 + .26 * s; Q[..., 0] = P[..., 0] * k; Q[..., 2] = c[2] + (P[..., 2] - c[2]) * k; return Q
LAT = {'skirt': (16, 8), 'scap': (3, 10), 'shroud': (5, 7)}
def blur_grid(P, k):
    from scipy.ndimage import gaussian_filter; return np.stack([gaussian_filter(P[..., i], k, mode='nearest') for i in range(3)], -1)
def lattice(name, P):
    c, r = LAT[name]; Q = blur_grid(P, (P.shape[0] / r * .22, P.shape[1] / c * .30)); Q[0] = P[0]; v, u = np.linspace(0, P.shape[0] - 1, r), np.linspace(0, P.shape[1] - 1, c); return Q[np.round(v).astype(int)][:, np.round(u).astype(int)]
def lat_w(name, nu, nv, us=None, vs=None):
    """bilinear weights of a nu x nv sheet onto its lattice"""
    c, r = LAT[name]; u = np.tile(np.linspace(0, 1, nu), nv) if us is None else us; v = np.repeat(np.linspace(0, 1, nv), nu) if vs is None else vs; a, b = u * (c - 1), v * (r - 1); i, j = np.minimum(a.astype(int), c - 2), np.minimum(b.astype(int), r - 2); fu, fv = a - i, b - j; sm = lambda x: x * x * (3 - 2 * x) * .5 + x * .5; fu, fv = sm(fu), sm(fv); W = {}
    for dj, wv in ((0, 1 - fv), (1, fv)):
        for di, wu in ((0, 1 - fu), (1, fu)):
            k = (j + dj) * c + i + di; w = wu * wv
            for q in np.unique(k): m = k == q; W.setdefault(f'{name}_{q}', np.zeros(len(u)))[m] += w[m]
    return list(W.items())
def cloth_spec(name, L):
    r, c = L.shape[:2]; pts = L.reshape(-1, 3); W0 = weights(pts); W = {}; plain = dict(kn='thigh', el='upperarm', sh='clavicle', ua0='upperarm', la1='lowerarm', la2='lowerarm')
    for b, w in W0.items(): k = b[:-2]; b = plain[k] + b[-2:] if k in plain else b; W[b] = W.get(b, 0) + w
    names = [b for b in W if W[b].max() > .01]; M = np.array([W[b] for b in names]).T; row = np.repeat(np.arange(r), c); reach, drive, back = np.full(r * c, 9.0), np.zeros(r * c), None; v = row / (r - 1)
    if name == 'skirt':
        names = ['pelvis', 'spine_01', 'thigh_l', 'thigh_r']; M = np.zeros((r * c, 4)); M[:, 0] = np.where(row == 0, .55, 1); M[:, 1] = np.where(row == 0, .45, 0); k = sstep(.1, .8, v) * .35; M[:, 0] -= k; M[:, 2] += k * sstep(-.1, .1, pts[:, 0]); M[:, 3] += k * (1 - sstep(-.1, .1, pts[:, 0])); reach[row == 0] = 0; reach[row == 1] = .05; drive[:] = np.interp(v, [0, .15, .4, 1], [30, 12, 3, .6])
    if name == 'scap': reach[pts[:, 1] > 1.13] = 0; reach[(pts[:, 1] <= 1.13) & (pts[:, 1] > 1.04)] = .02; drive[:] = np.interp(v, [0, .3, .45, 1], [30, 10, 1.5, .3])
    if name == 'shroud': names = ['spine_03']; M = np.ones((r * c, 1)); reach[row <= 1] = 0; drive[:] = np.interp(v, [0, .3, 1], [10, 1, 0])
    k = np.argsort(-M, axis=1)[:, :4]; w = np.take_along_axis(M, k, 1); w = w / w.sum(1, keepdims=True); 
    if k.shape[1] < 4: k = np.pad(k, ((0, 0), (0, 4 - k.shape[1]))); w = np.pad(w, ((0, 0), (0, 4 - w.shape[1])))
    return dict(id=name, cols=c, rows=r, pos=np.round(pts, 4).ravel().tolist(), bones=names, skin=k.ravel().tolist(), weight=np.round(w, 3).ravel().tolist(), reach=np.round(reach, 3).tolist(), drive=np.round(drive, 2).tolist())
def UPs(p): return UP.sample(np.stack([np.abs(p[..., 0]), p[..., 1], p[..., 2]], -1))
def shell(R_, k=(2, 3), sig=(1.1, 1.2), mode='wrap'):
    """bridge the hollows of a radius map the way stiff cloth does"""
    from scipy.ndimage import gaussian_filter1d, grey_dilation; r = grey_dilation(R_, k); r = gaussian_filter1d(gaussian_filter1d(r, sig[0], axis=0, mode='nearest'), sig[1], axis=1, mode=mode); return np.maximum(r, R_ + .004)
def bodice(nu=56, nv=16):
    """what is left of the cassock above the belt: a salt-stiff shell over the ribs (alpha tears it open)"""
    th = np.linspace(-np.pi, np.pi, nu); s2 = np.abs(np.sin(th)); top = np.where(np.abs(th) < np.pi / 2, 1.462 - .125 * sstep(.30, .92, s2), 1.500 - .165 * sstep(.35, .92, s2)); d = np.stack([np.sin(th), th * 0, np.cos(th)], 1); R_, C_ = [], []
    for v in np.linspace(0, 1, nv): c = np.stack([th * 0, 1.066 + (top - 1.066) * v, np.full(nu, -.045)], 1); R_.append(ray_r(UPs, c, d, .05, .235, 64)); C_.append(c)
    R_ = np.array(R_); r = shell(R_); r[:, -1] = r[:, 0]; P = np.array(C_) + d[None] * (r + .007)[..., None]; p = sheet(P[::-1], CUV['bodice']); g = np.arange(nv * nu).reshape(nv, nu); g[:, -1] = g[:, 0]; p.grp = g.ravel()
    if (area_n(p) * (p.V - [0, 1.2, -.045])).sum() < 0: p.T = p.T[:, ::-1]
    bind(p); p.kind = 'bodice'; return p
def mantle(side, nx=16, nf=38):
    """a tarred shoulder cape, cut from sailcloth, stiff enough to stand off the arm"""
    x = np.linspace(.040, .470 if side > 0 else .440, nx); a = sstep(.10, .25, x); L_ = limb(np.maximum(x, SHX[0])); cy, cz = mix(1.405, L_[:, 1], a), mix(-.055, L_[:, 2], a); f0, f1 = mix(1.92, 2.15, a), mix(-1.95, -2.30, a); R_, C_, D_ = [], [], []; rs = side * 3.3
    for v in np.linspace(0, 1, nf): ph = f0 + (f1 - f0) * v; R_.append(ray_r(UPs, np.stack([x, cy, cz], 1), np.stack([x * 0, np.cos(ph), np.sin(ph)], 1), .02, .27, 80)); C_.append(np.stack([x, cy, cz], 1)); D_.append(np.stack([.10 * a, np.cos(ph), np.sin(ph)], 1))
    R_, C_, D_ = map(np.array, (R_, C_, D_)); r = shell(R_, (3, 3), (1.5, 1.4), 'nearest'); v = np.linspace(0, 1, nf)[:, None]; e, h = (x - x[0]) / (x[-1] - x[0]), np.abs(v * 2 - 1); fold = np.sin(v * 30 + rs + 2.2 * np.sin(x * 9 + rs)) * .55 + np.sin(v * 17 + rs * 2 + x * 14) * .6
    r = r + .022 + .062 * e ** 1.8 + .020 * h ** 3 + fold * (.004 + .024 * e ** 1.3); P = C_ + D_ * r[..., None]; P[..., 1] -= .012 * e ** 3 * (1 - h); q = sheet(np.transpose(P, (1, 0, 2)), CUV['mantle_l' if side > 0 else 'mantle_r'])
    if (area_n(q) * (q.V - np.transpose(C_, (1, 0, 2)).reshape(-1, 3))).sum() < 0: q.T = q.T[:, ::-1]
    bind(q)
    if side < 0: q.xf(R=np.diag([-1.0, 1, 1])); q.w = [(swap(b), w) for b, w in q.w]
    q.kind = 'mantle'; return q
def bandolier():
    """the bell-rope he never put down, coiled from the left shoulder to the right hip"""
    ps = []; P0 = np.array([(.160, 1.52, -.060), (.140, 1.480, .070), (.075, 1.385, .125), (-.020, 1.275, .130), (-.095, 1.180, .085), (-.135, 1.120, .0), (-.115, 1.135, -.105), (-.030, 1.240, -.180), (.070, 1.375, -.205), (.140, 1.485, -.165), (.160, 1.52, -.060)])
    for k, (o, r, lift) in enumerate(((-.034, .0175, 0), (0, .0190, 0), (.036, .0170, 0), (.012, .0165, .026))):
        P = P0.copy(); P[:, 0] += o * .78; P[:, 1] += o * .62 + .006 * np.sin(np.arange(11) * 2.1 + k); P[-1] = P[0]; C = on_trunk(P, .013 + r * .85 + lift, 60, 8); C[0] = C[-1] = (C[0] + C[-1]) / 2
        for _ in range(3): C[1:-1] = (C[:-2] + 2 * C[1:-1] + C[2:]) / 4
        ps.append(rope_on(C, r, 7, caps=False))
    return ps
def cloths():
    """returns parts, lattice specs"""
    ps, sp = [], []
    P = flare(hemline(cassock.simulate('skirt'))); nu, nv = 72, 30; L = lattice('skirt', P); sp.append(cloth_spec('skirt', L)); s = sheet(skirt_grid(P, nu, nv, 'skirt'), CUV['skirt']); s.w = lat_w('skirt', nu, nv); s.kind = 'skirt'; ps.append(s)
    # a paler under-robe just inside, following the same lattice
    nu, nv = 48, 16; N = np.cross(np.gradient(P, axis=1), np.gradient(P, axis=0)); N /= np.linalg.norm(N, axis=-1, keepdims=True) + 1e-9; cen = P.mean((0, 1)) * [1, 0, 1]; N *= np.sign((N * (P * [1, 0, 1] - cen)).sum(-1, keepdims=True).mean()); v0 = .45; Q = blur_grid(P, (3, 5)) - N * .014; iv = np.linspace(v0, 1, nv); G = Q[np.round(iv * (P.shape[0] - 1)).astype(int)][:, np.round(np.linspace(0, P.shape[1] - 1, nu)).astype(int)].copy(); ext = np.linspace(0, 1, nv)[:, None, None] ** 3 * np.array([0, -.035, 0]); G = G + ext; G[..., 1] = np.maximum(G[..., 1], .006); s = sheet(G, CUV['under']); s.w = lat_w('skirt', nu, nv, vs=np.repeat(iv, nu)); s.kind = 'under'; ps.append(s)
    for name, nu, nv in (('scap', 10, 44), ('shroud', 26, 34)): P = cassock.simulate(name); P = crop(P, np.full(P.shape[1], np.argmax(P[:, 32, 1] < .27) * 1.0) + 6 * np.sin(np.arange(P.shape[1]) * .21)) if name == 'scap' else P; L = lattice(name, P); sp.append(cloth_spec(name, L)); s = sheet(skirt_grid(P, nu, nv, name), CUV[name]); s.w = lat_w(name, nu, nv); s.kind = name; ps.append(s)
    ps += [bodice(), mantle(1), mantle(-1)]; return ps, sp
