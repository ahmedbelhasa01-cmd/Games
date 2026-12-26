"""Cloth: skirts, scapular and the shroud on the yoke are draped once (position-based solver, collision against the sculpt's own distance field), then sampled as grids.
Fine grid = sculpt (normals, folds), coarse grid = game mesh, coarser grid = runtime lattice bones."""
from sculpt import *
from mesh import *
import gear
WAIST = 1.085
def waist_ring(th, off=.012): # elliptical belt line, theta 0 = front, + = his left
    return np.stack([np.sin(th) * (.104 + off), np.full_like(th, WAIST) + .018 * np.cos(th) * -1, -.036 + np.cos(th) * (.088 + off)], -1)
SHEETS = {'skirt': (260, 150), 'scap': (64, 200), 'shroud': (110, 130)}
def initial(name):
    nu, nv = SHEETS[name]; u, v = np.linspace(0, 1, nu), np.linspace(0, 1, nv)
    if name == 'skirt':
        g = .40; th = g + u * (2 * np.pi - 2 * g); W = waist_ring(th); back = .5 - .5 * np.cos(th); fl = np.radians(24 + 13 * back ** 2); L = .945 + .150 * back ** 2.4 + .022 * np.sin(th * 3 + 1) + .030 * perlin(np.stack([th * 2.3, th * 0 + 5.1, th * 0], 1)) + .022 * perlin(np.stack([th * 7.1, th * 0 + 1.1, th * 0], 1)); d = np.stack([np.sin(th) * np.sin(fl), -np.cos(fl), np.cos(th) * np.sin(fl)], -1); P = W[None] + d[None] * (L[None, :, None] * v[:, None, None]); pl = np.sin(th * 23 + 1.5 * np.sin(th * 5)) * .0055; out = np.stack([np.sin(th), th * 0, np.cos(th)], -1); P = P + (out * pl[:, None])[None] * (1 + 2.2 * v[:, None, None]); return P
    if name == 'scap': # hangs from under the bell's lip down the chest
        x = (u - .5) * .235; top = 1.335; L = 1.10; P = np.empty((nv, nu, 3))
        for j, q in enumerate(v): y = top - L * q; z = np.interp(y, [.2, .95, 1.05, 1.16, 1.25, 1.335], [.190, .165, .135, .145, .180, .185]); P[j] = np.stack([x * (1 - .10 * q), np.full(nu, y), np.full(nu, z) - (x / .2) ** 2 * .22 * (1 - .5 * q) + .004 * np.sin(x * 90 + 1)], -1)
        return P
    if name == 'shroud': # a torn cope thrown over the right arm of the yoke
        xs = -.150 - u * .36; c = np.array([gear.yat(x) for x in xs]); h = gear.yoke_h(xs) / 2; w = gear.yoke_w(xs) / 2; P = np.empty((nv, nu, 3)); L = .50 + .20 * np.sin(u * 2.6) + .05 * np.sin(u * 17 + 1)
        for j, q in enumerate(v):
            s = q * L; over = .075; a = np.clip(s / over, 0, 1); y = c[:, 1] + h + .008 - np.maximum(0, s - over) ; z = c[:, 2] + w * .9 - a * (2 * w * .9 + .016); P[j] = np.stack([xs + (u - .5) * .10 * np.maximum(0, s - over), y, z - np.maximum(0, s - over) * .10 + .010 * np.sin(u * 40 + 2 * np.sin(u * 9)) * np.clip((s - .05) * 6, 0, 1)], -1)
        return P
def body_push(x, th):
    """push points out of the sculpted body; returns moved mask"""
    f = fields(); q = np.stack([np.abs(x[:, 0]), x[:, 1], x[:, 2]], 1); sg = np.where(x[:, 0] < 0, -1.0, 1.0); hit = np.zeros(len(x), bool)
    for key, lo, hi in (('upper', .95, 9), ('leg', -1, .95)):
        F_ = f[key]; m = (q[:, 1] >= lo) & (q[:, 1] < hi) & np.all((q > F_.lo - .001) & (q < F_.lo + F_.h * (F_.n - 1)), 1); i = np.where(m)[0]
        if not len(i): continue
        d = F_.sample(q[i]); j = i[d < th]; dj = d[d < th]
        if len(j): n = F_.grad(q[j], F_.h * 2); n[:, 0] *= sg[j]; x[j] += n * (th - dj)[:, None]; hit[j] = True
    return hit
def beam_push(x, th=.006):
    i = np.where((x[:, 1] > 1.36) & (x[:, 2] < -.15))[0]
    if not len(i): return np.zeros(len(x), bool)
    k = np.interp(-x[i, 0], -gear.YOKE[:, 0], np.arange(len(gear.YOKE))); c = np.stack([np.interp(k, np.arange(len(gear.YOKE)), gear.YOKE[:, a]) for a in range(3)], 1); d = x[i] - c; h, w = gear.yoke_h(c[:, 0]) / 2 + th, gear.yoke_w(c[:, 0]) / 2 + th; ins = (np.abs(d[:, 1]) < h) & (np.abs(d[:, 2]) < w); oy, oz = h - np.abs(d[:, 1]), w - np.abs(d[:, 2]); a = ins & (oy < oz); b = ins & ~a; x[i[a], 1] += np.sign(d[a, 1]) * oy[a]; x[i[b], 2] += np.sign(d[b, 2]) * oz[b]; r = np.zeros(len(x), bool); r[i[ins]] = True; return r
def simulate(name, secs=1.5, sub=1 / 420):
    fn = os.path.join(CACHE, f'cloth_{name}.npy')
    if os.path.exists(fn) and os.path.getmtime(fn) > os.path.getmtime(__file__) and '--fresh' not in sys.argv: return np.load(fn)
    import time; t0 = time.time(); P = initial(name); nv, nu = P.shape[:2]; pin = {'skirt': 1, 'scap': int(nv * .24), 'shroud': int(nv * .085)}[name]; bend = {'skirt': .10, 'scap': .22, 'shroud': .10}[name]; X = P.copy(); Vv = np.zeros_like(X)
    idx = np.arange(nv * nu).reshape(nv, nu); W = np.ones((nv, nu)); W[:pin] = 0; w = W.ravel(); C = []
    def add(a, b, k, comp=1.0): # colour by parity along the constraint direction so each set can be solved at once
        a, b = a.ravel(), b.ravel(); L = np.linalg.norm(P.reshape(-1, 3)[a] - P.reshape(-1, 3)[b], axis=1); ws = w[a] + w[b]; ok = ws > 0; C.append((a[ok], b[ok], L[ok], k / ws[ok], w[a[ok]], w[b[ok]], comp))
    for o in (0, 1): add(idx[:, o:nu - 1:2], idx[:, o + 1:nu:2], 1); add(idx[o:nv - 1:2], idx[o + 1:nv:2], 1); add(idx[o:nv - 1:2, :-1], idx[o + 1:nv:2, 1:], .35); add(idx[o:nv - 1:2, 1:], idx[o + 1:nv:2, :-1], .35)
    for st in (2, 5):
        for o in range(2):
            u = np.concatenate([np.arange(k, nu - st, 2 * st) for k in range(o * st, o * st + st)]); v = np.concatenate([np.arange(k, nv - st, 2 * st) for k in range(o * st, o * st + st)]); add(idx[:, u], idx[:, u + st], bend, 0); add(idx[v], idx[v + st], bend * 1.4, 0)
    x, vv = X.reshape(-1, 3), Vv.reshape(-1, 3); free = w > 0; th = {'skirt': .010, 'scap': .016, 'shroud': .010}[name]; n = int(secs / sub)
    for s in range(n):
        x0 = x.copy(); vv[free, 1] -= 9.81 * sub; vv *= np.exp(-(1.2 if s < n * .6 else 6) * sub); x[free] += vv[free] * sub
        for a, b, L, k, wa, wb, comp in C:
            d = x[b] - x[a]; l = np.linalg.norm(d, axis=1) + 1e-12; g = (l - L) / l * k
            if not comp: g = np.where(l < L, g * np.minimum(1, (L - l) / L * 4), 0)
            d *= g[:, None]; x[a] += d * wa[:, None]; x[b] -= d * wb[:, None]
        if s % 2 == 0:
            xf = x.copy(); hit = body_push(xf, th); 
            if name == 'shroud': hit |= beam_push(xf)
            g = xf[:, 1] < .008; xf[g, 1] = .008; hit |= g; hit &= free; x[hit] = xf[hit] + (x0[hit] - xf[hit]) * .25
        vv = (x - x0) / sub; vv[~free] = 0; sp = np.linalg.norm(vv, axis=1, keepdims=True); vv *= np.minimum(1, 4 / (sp + 1e-9))
        if s % 100 == 0: print(name, s, n, 'speed', round(float(sp.mean()), 3), round(time.time() - t0, 1), flush=True)
    V = x.reshape(nv, nu, 3); np.save(fn, V); print(name, 'draped', round(time.time() - t0, 1), 's', V.min((0, 1)), V.max((0, 1))); return V
if __name__ == '__main__':
    from preview import clay; O = sys.argv[1]; r = fields(); ms, cols = [], []
    for k in SHEETS: V = simulate(k); p = sheet(V); ms.append((p.V, p.T)); cols.append({'skirt': (.22, .23, .26), 'scap': (.5, .47, .4), 'shroud': (.15, .15, .17)}[k])
    for k in ('upper', 'leg'):
        V, Q = r[k].mesh(); c = V[Q].mean(1); Q = Q[(c[:, 1] > .95) if k == 'upper' else (c[:, 1] <= .95)]; ms += [(V, Q), mirror_(V, Q)] if False else [(V, Q), (V * [-1, 1, 1], Q[:, ::-1])]; cols += [(.6, .57, .52)] * 2
    y = merge(gear.yoke()); ms.append((y.V, y.T)); cols.append((.2, .15, .1)); clay(O + 'cloth.png', ms, [((0, 1, 5), (0, .85, 0), 1.9), ((3.5, 1.2, 3.5), (0, .85, 0), 1.9), ((-4, 1.4, -4), (0, .85, 0), 1.9)], (640, 760), colors=cols)
