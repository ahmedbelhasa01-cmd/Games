"""Skin baked from the sculpt's distance fields onto the shared half-body atlas; rope, linen and iron strips above it."""
from texlib import *
from dress import *
import tex_gear as TG
N_ = int(os.environ.get('SIZE', '4096'))
def raster(V, T, uv, n):
    """texel -> triangle id and barycentrics"""
    tid = np.full((n, n), -1, np.int32); B = np.zeros((n, n, 3), F); U = uv * n - .5
    for i, t in enumerate(T):
        a, b, c = U[t]; x0, y0 = np.floor(np.minimum(np.minimum(a, b), c)).astype(int); x1, y1 = np.ceil(np.maximum(np.maximum(a, b), c)).astype(int); x0, y0 = max(x0, 0), max(y0, 0); x1, y1 = min(x1, n - 1), min(y1, n - 1); X, Y = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1)); d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(d) < 1e-12: continue
        l0 = ((b[1] - c[1]) * (X - c[0]) + (c[0] - b[0]) * (Y - c[1])) / d; l1 = ((c[1] - a[1]) * (X - c[0]) + (a[0] - c[0]) * (Y - c[1])) / d; l2 = 1 - l0 - l1; m = (l0 >= -1e-3) & (l1 >= -1e-3) & (l2 >= -1e-3)
        if m.any(): ys, xs = Y[m], X[m]; tid[ys, xs] = i; B[ys, xs] = np.stack([l0[m], l1[m], l2[m]], 1)
    return tid, B
def bake(a):
    n = a.n; H = np.full((n, n), np.nan, F); done = np.zeros((n, n), bool); chunk = 1 << 19; msz = np.ones((n, n), F)
    for kind, V, T, uv, g in unwrap(SKIN_V0):
        fd = {'trunk': UP, 'hand': HD, 'leg': LG}[kind]; p = Part(V, T, uv, grp=g); p.normals(); tg = tangents(p); tid, B = raster(V, T, uv, n); ys, xs = np.where(tid >= 0); done[ys, xs] = True; tr = T[tid[ys, xs]]; b = B[ys, xs]; e1, e2 = V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]; d1, d2 = uv[T[:, 1]] - uv[T[:, 0]], uv[T[:, 2]] - uv[T[:, 0]]; tex = np.sqrt(np.linalg.norm(np.cross(e1, e2), axis=1).sum() / np.abs(d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0]).sum()) / n; print(kind, len(ys), 'texel mm', round(tex * 1000, 3), flush=True)
        for s in range(0, len(ys), chunk):
            y, x, t, w = ys[s:s + chunk], xs[s:s + chunk], tr[s:s + chunk], b[s:s + chunk]; I = lambda q: (q[t] * w[..., None]).sum(1); P, N, Tn = I(V), I(p.N), I(tg[:, :3]); sg = tg[t[:, 0], 3:]; N /= np.linalg.norm(N, axis=1, keepdims=True); Tn -= N * (Tn * N).sum(1, keepdims=True); Tn /= np.linalg.norm(Tn, axis=1, keepdims=True) + 1e-9; Bt = np.cross(N, Tn) * sg; Q = P.copy()
            for _ in range(3): Q -= fd.grad(Q) * np.clip(fd.sample(Q), -.008, .008)[:, None]
            Q = np.where(np.linalg.norm(Q - P, axis=1, keepdims=True) > .012, P, Q); G = fd.grad(Q); G = np.where((G * N).sum(1, keepdims=True) < .2, N, G); v0 = fd.sample(Q); lap = lambda e: sum(fd.sample(Q + np.eye(3)[k] * e * q) for k in range(3) for q in (1, -1)) - 6 * v0; k1, k2 = lap(.004) / .004, lap(.012) / .012  # + ridge, - crease
            ao = np.ones(len(Q)); 
            for i, dl in enumerate((.004, .009, .018, .032, .05)): ao -= np.maximum(0, dl - fd.sample(Q + G * dl)) / dl * (.30 / (i + 1) ** .5) * .62
            n1 = fbm(Q * 34, 4, 3); n2 = fbm(Q * 9 + 5, 3, 9); n3 = perlin(Q * [180, 420, 420], 4) if kind != 'leg' else perlin(Q * [420, 180, 420], 4); n4 = perlin(Q * 900, 5); wr = ridged(Q * [70, 36, 36] if kind != 'leg' else Q * [36, 70, 36], 3, 6); up_ = G[:, 1]
            burn = sstep(.05, .75, fbm(Q * [6, 20, 20] + 3, 3, 14) + .55 * sstep(.56, .80, Q[:, 0]) - .25 + .3 * sstep(.05, .0, np.abs(Q[:, 0] - .47))) * (kind != 'leg'); scar = ridged(Q * 58 + 7, 3, 21)
            H[y, x] = n3 * .00020 + n4 * .00010 + (wr - .55) * .00045 + n1 * .0003 + burn * (scar - .5) * .0011
            C = np.empty((len(Q), 3), F); C[:] = rgb(142, 132, 114); L = lambda c, m: C.__iadd__((rgb(*c) - C) * np.clip(m, 0, 1)[:, None])
            L((164, 156, 138), sstep(-.1, .8, n1 + .5 * n2) * .6); L((96, 90, 88), sstep(.0, .7, n2 - .2 * n1) * .55); L((104, 74, 66), sstep(.05, .6, -k1 * 1.6 + .1) * .55); L((178, 170, 150), sstep(.06, .5, k1) * .5)  # wax over bone, livid hollows
            L((92, 58, 50), burn * .62); L((172, 146, 128), burn * sstep(.62, .95, scar) * .7); tar = sstep(.70, .93, Q[:, 0] + .10 * n1 + .05 * n2) * (kind != 'leg') + sstep(.9, 1.5, n2 * 1.4 + n1) * .5; L((24, 20, 18), tar * (.80 - .35 * sstep(.05, .4, k1)))
            if kind != 'leg': run = sstep(.15, .75, perlin(np.stack([Q[:, 0] * 60, Q[:, 1] * 5, Q[:, 2] * 60], 1), 31) + .35 * sstep(1.30, 1.50, Q[:, 1]) - .1) * (1 - sstep(.40, .60, Q[:, 0])) * sstep(1.1, 1.3, Q[:, 1]); L((66, 88, 78), run * .62)
            else: L((52, 45, 38), sstep(1.0, .15, Q[:, 1] + .12 * n1 + .05 * n2) * .85); L((34, 28, 24), sstep(.2, .9, n2 + n1 * .5) * .6)
            if kind == 'leg': # what is left of woollen hose, rotted open at the knee and shin
                y_, kn = Q[:, 1], fbm(Q * [26, 11, 26] + 9, 4, 41); hol = sstep(.02, .10, kn + .55 * np.exp(-((y_ - .50) / .075) ** 2) * sstep(-.05, .02, Q[:, 2] + .03) + .75 * sstep(.40, .30, y_) - .34); ed = np.exp(-((hol - .5) / .28) ** 2); wv = np.sin(Q[:, 1] * 2600) * np.sin(np.arctan2(Q[:, 2] + .04, Q[:, 0] - .09) * 150); cl = 1 - hol; L((37, 34, 32), cl * .97); C *= (1 + cl * (.16 * wv + .22 * n1))[:, None]; L((92, 86, 74), ed * .5); L((112, 108, 96), cl * sstep(.35, .8, n2 + .4 * n1) * .35); H[y, x] += cl * .0012 + cl * (wv * .00012 + ridged(Q * [30, 90, 30], 3, 44) * .0012)
            else: cl = 0
            salt = sstep(.25, .8, up_ * .55 + n1 * .5 + n2 * .35 - .12) * (1 - tar * .6) * (1 - .7 * cl); L((190, 186, 174), salt * .55); L((40, 30, 27), sstep(.55, .0, ao) * .7); C *= (1 + .05 * n3 + .05 * n4)[:, None]
            ro = .52 + .36 * cl + .10 * n1 - .06 * sstep(.05, .5, k1) + .30 * salt + .12 * burn - .10 * np.clip(tar, 0, 1); a.C[y, x] = np.clip(C, 0, 1); a.O[y, x] = np.stack([np.clip(ao, .15, 1), np.clip(ro, .25, .97), np.zeros(len(Q))], 1); a.N[y, x] = np.stack([(G * Tn).sum(1), (G * Bt).sum(1), np.maximum((G * N).sum(1), .1)], 1); msz[y, x] = tex
    # fine skin relief from the height map, islands first grown outwards so their borders stay clean
    lo = a.rect((0, SKIN_V0, 1, 1))[0]; sl = np.s_[lo - 6:]; ix = nd.distance_transform_edt(~done[sl], return_distances=False, return_indices=True); near = nd.binary_dilation(done[sl], iterations=10)
    for A in (a.C, a.N, a.O): B = A[sl]; B[near] = B[ix[0], ix[1]][near]
    h = H[sl][ix[0], ix[1]]; m = msz[sl][ix[0], ix[1]]; d = nrm(h, 1, 1, False); g = d[..., :2] / d[..., 2:] / m[..., None]; q = a.N[sl]; q[..., :2] += g * q[..., 2:] ; q /= np.linalg.norm(q, axis=-1, keepdims=True); q[~near] = (0, 0, 1); a.C[sl][~near] = rgb(110, 100, 86)
if __name__ == '__main__':
    import time; t0 = time.time(); a = Atlas(N_); k = N_ / 4096
    for nm, f in (('rope', lambda h, w: TG.rope(h, w, 7, lays=4, length=.20, r=.012)), ('wrap', lambda h, w: TG.linen(h, w, 8, .30 / w, .07 / h)), ('band', lambda h, w: TG.iron(h, w, 9, .45 / w, .06 / h, rust=.5, rivets=5, dentpx=70 * k))): h, w = a.size(BUV[nm]); a.put(BUV[nm], *f(h, w))
    bake(a); print(round(time.time() - t0, 1), 's'); a.save('body', q=(90, 88, 80), size=2048)  # baked at N_, shipped at 2K: 1.6 mm per texel at his size, a quarter of the video memory
    if len(sys.argv) > 1: sheet_png(['body'], sys.argv[1], 700)
