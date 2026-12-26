"""Low-poly body from the sculpt fields, skin weights, wraps and irons."""
from sculpt import *
from mesh import *
ELB, WR, SHX, KN = J['lowerarm_l'], J['hand_l'], J['upperarm_l'], J['calf_l']
HELP = ['sh', 'ua0', 'el', 'la1', 'la2', 'kn']  # helper joints driven at runtime: half shoulder, untwisted humerus, half elbow, forearm twist x2, half knee
def seg_param(p, a, b): d = b - a; return ((p - a) @ d) / (d @ d)
def seg_dist(p, a, b): t = np.clip(seg_param(p, a, b), 0, 1); return np.linalg.norm(p - a - t[:, None] * (b - a), axis=1), t
def weights(V):
    """V (n,3) anywhere on the body, returns {bone: w}. Left/right by the sign of x."""
    n = len(V); W = {}; ax = np.abs(V[:, 0]); L = V[:, 0] >= 0; p = V * [1, 1, 1]; p = np.stack([ax, V[:, 1], V[:, 2]], 1); y, z = p[:, 1], p[:, 2]
    def put(b, w, side=True):
        if side:
            for s, m in (('_l', L), ('_r', ~L)): W[b + s] = W.get(b + s, 0) + w * m
        else: W[b] = W.get(b, 0) + w
    # how much each point belongs to arm / leg / trunk
    arm = sstep(.165, .335, ax + .55 * (y - 1.458) * (y < 1.458) - .10 * np.maximum(0, y - 1.50)) * (y > 1.15); leg = (1 - sstep(.905, 1.015, y + .20 * (ax - .091))) * (1 - arm); tr = 1 - arm - leg
    # trunk
    a, b, c, d = sstep(.985, 1.12, y), sstep(1.12, 1.25, y), sstep(1.24, 1.38, y), sstep(1.53, 1.60, y) * (1 - sstep(.07, .13, ax)); cl = sstep(1.40, 1.50, y) * sstep(.05, .16, ax) * .62
    put('pelvis', tr * (1 - a), False); put('spine_01', tr * a * (1 - b), False); put('spine_02', tr * b * (1 - c), False); put('spine_03', tr * c * (1 - d) * (1 - cl), False); put('neck_01', tr * d, False); put('clavicle', tr * c * (1 - d) * cl)
    # arm along x
    sh = 1 - sstep(.255, .335, ax); tw = sstep(.40, .52, ax); e0, e1 = sstep(ELB[0] - .052, ELB[0] - .004, ax), sstep(ELB[0] + .004, ELB[0] + .052, ax); f1, f2, h = sstep(.60, .69, ax), sstep(.69, .78, ax), sstep(WR[0] - .030, WR[0] + .016, ax)
    put('sh', arm * sh); r = arm * (1 - sh); put('ua0', r * (1 - tw)); put('upperarm', r * tw * (1 - e0)); put('el', r * tw * e0 * (1 - e1)); fr = r * tw * e1; put('lowerarm', fr * (1 - f1)); put('la1', fr * f1 * (1 - f2)); put('la2', fr * f2 * (1 - h)); H = fr * h
    hm = H > 1e-4
    if hm.any():
        q = p[hm]; D, FW = [], []
        for f in FNG + ['thumb']:
            j = finger_joints(f); ds = [seg_dist(q, j[i], j[i + 1])[0] for i in range(3)]; dm = seg_dist(q, WR + (a3(.02, 0, (j[0][2] - WR[2]) * .4) if f != 'thumb' else a3(.012, -.004, .012)), j[0])[0]; d0 = np.min(ds, 0); u = np.array([seg_param(q, j[i], j[i + 1]) * np.linalg.norm(j[i + 1] - j[i]) for i in range(3)]); k0 = sstep(-.014, .012, u[0]) if f != 'thumb' else sstep(-.020, .014, u[0]); k1 = sstep(-.007, .007, u[1]); k2 = sstep(-.006, .006, u[2]); D.append(np.minimum(d0, dm)); FW.append(np.stack([k0 * (1 - k1), k0 * k1 * (1 - k2), k0 * k1 * k2], 1))
        D = np.array(D).T; m = D.min(1, keepdims=True); S = np.exp(-(D - m) / .0022); S /= S.sum(1, keepdims=True); rest = np.ones(len(q)); full = np.zeros(n)
        for i, f in enumerate(FNG + ['thumb']):
            for k in range(3): w = np.zeros(n); w[hm] = S[:, i] * FW[i][:, k]; rest -= w[hm]; put(f'{f}_0{k + 1}', w * H)
        full[hm] = np.clip(rest, 0, 1); put('hand', full * H)
    # leg along y
    k0, k1 = 1 - sstep(KN[1] + .004, KN[1] + .050, y), 1 - sstep(KN[1] - .050, KN[1] - .004, y); ft = 1 - sstep(.075, .135, y - .10 * np.maximum(0, z + .05)); ba = sstep(.035, .072, z) * (y < .09); put('thigh', leg * (1 - k0)); put('kn', leg * k0 * (1 - k1)); c = leg * k1; put('calf', c * (1 - ft)); put('foot', c * ft * (1 - ba)); put('ball', c * ft * ba)
    return W
def bind(p, at=None):
    """skin a part; `at` lets rigid-ish trims take the weights of their centre line"""
    p.w = [(b, w) for b, w in weights(p.V if at is None else at).items() if np.max(w) > 1e-4]; return p
def cut_half(V, Q, keep, snap=True):
    c = V[Q].mean(1); Q = Q[keep(c)]; u, inv = np.unique(Q, return_inverse=True); V = V[u].copy(); Q = inv.reshape(-1, 4)
    if snap: e = np.sort(np.concatenate([Q[:, [i, (i + 1) % 4]] for i in range(4)]), axis=1); ue, cn = np.unique(e, axis=0, return_counts=True); bd = np.unique(ue[cn == 1]); bd = bd[np.abs(V[bd, 0]) < .004]; V[bd, 0] = 0
    return V, Q
def low(kind, tris):
    fn = os.path.join(CACHE, f'low_{kind}_{tris}.npz'); src = max(os.path.getmtime(os.path.join(HERE, 'sculpt.py')), os.path.getmtime(__file__) if '--fresh' in sys.argv else 0)
    if os.path.exists(fn) and os.path.getmtime(fn) > src: z = np.load(fn); return z['V'], z['T']
    f = fields(); 
    if kind == 'trunk': V, Q = f['upper'].mesh(); V, Q = cut_half(V, Q, lambda c: (c[:, 0] > 0) & (c[:, 0] < .846) & (c[:, 1] > .90) & (c[:, 1] < 1.60))
    if kind == 'hand': V, Q = f['hand'].mesh(); V, Q = cut_half(V, Q, lambda c: c[:, 0] > .826, False)
    if kind == 'leg': V, Q = f['leg'].mesh(); V, Q = cut_half(V, Q, lambda c: (c[:, 1] < .97) & (c[:, 0] > 0))
    V = smooth(V, Q, 2, .5, np.where(V[:, 0] < 1e-6, 0, 1.0) if kind != 'hand' else None); V, T = decimate(V, Q, tris)
    if kind != 'hand': V[np.abs(V[:, 0]) < .0015, 0] = 0
    np.savez(fn, V=V, T=T); return V, T
