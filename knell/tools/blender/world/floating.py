"""Finds stones that touch nothing: samples every triangle into voxels, labels connected bodies and lists those that never reach the ground. python -I floating.py [voxel]"""
import sys, os, numpy as np; from scipy import ndimage as nd
RAW = os.environ.get('RAW', '/tmp/claude-0/s/484355897696/scratchpad/world/raw'); z = np.load(f'{RAW}/geo.npz'); P, F, part, names = z['P'], z['F'], z['part'], z['names']; v = float(sys.argv[1]) if len(sys.argv) > 1 else .07
nm = np.array([n.split('|')[1] for n in names]); ar = np.array([n.split('|')[0] for n in names]); skip = np.isin(nm[part], ['weed']) | np.isin(ar[part], ['far']); F, part = F[~skip], part[~skip]; CP, CF = z['CP'], z['CF']; F = np.concatenate([F, CF + len(P)]); part = np.concatenate([part, np.full(len(CF), -1)]); P = np.concatenate([P, CP]); T = P[F]
ground = np.isin(np.append(nm, 'core')[part], ['silt'])
for name, lo, hi in (('A', (-7, -2, -10), (7, 11, 9)), ('B', (-14, -4, 5), (14, 6, 37)), ('F', (-8, -9, 34), (8, 21, 92)), ('G', (-28, -6, 86), (28, 18, 131)), ('belfry', (-22, 3, 127), (23, 55, 144)), ('C', (10, -7, 17), (37, 2, 41)), ('D', (13, -7, 38), (38, 12, 69)), ('E', (0, -11, 55), (16, 7, 67))):
    lo, hi = np.array(lo, float), np.array(hi, float); vv = v if name not in ('belfry', 'G') else .10; k = ((T.max(1) > lo) & (T.min(1) < hi)).all(1); t = T[k]; pt = part[k]; e = np.max(np.linalg.norm(t - np.roll(t, 1, 1), axis=2), 1); sh = np.ceil((hi - lo) / vv).astype(int); occ = np.zeros(sh, bool); gr = np.zeros(sh, bool); own = np.full(sh, -2, np.int16)
    for n in np.unique(np.ceil(np.log2(np.maximum(e / vv * 1.4, 1))).astype(int)):
        m = np.ceil(np.log2(np.maximum(e / vv * 1.4, 1))).astype(int) == n; q = 2 ** n; a, b = np.meshgrid(np.arange(q + 1), np.arange(q + 1)); w = (a + b) <= q; a, b = a[w] / q, b[w] / q; tt = t[m]
        for c in range(0, len(tt), 20000): S = tt[c:c + 20000]; X = S[:, None, 0] * (1 - a - b)[None, :, None] + S[:, None, 1] * a[None, :, None] + S[:, None, 2] * b[None, :, None]; I = np.floor((X - lo) / vv).astype(int); ok = ((I >= 0) & (I < sh)).all(-1); pp = np.repeat(pt[m][c:c + 20000][:, None], I.shape[1], 1)[ok]; I = I[ok]; occ[I[:, 0], I[:, 1], I[:, 2]] = True; own[I[:, 0], I[:, 1], I[:, 2]] = pp
    lab, n = nd.label(occ, np.ones((3, 3, 3))); size = np.bincount(lab.ravel()); size[0] = 0; big = np.argmax(size); bad = [(i, s) for i, s in enumerate(size) if s > 3 and i != big]; sl = nd.find_objects(lab); out = []
    for i, s in bad:
        b = sl[i - 1]; mn = lo + np.array([x.start for x in b]) * vv; mx = lo + np.array([x.stop for x in b]) * vv
        if (mn <= lo + vv).any() or (mx >= hi - vv).any(): continue
        o = own[b][lab[b] == i]; o = o[o >= 0]; out.append((s, names[np.bincount(o).argmax()] if len(o) else 'core', mn.round(1).tolist(), mx.round(1).tolist()))
    out.sort(reverse=True); print(name, 'bodies', n, 'floating', len(out)); [print('   ', *o) for o in out[:14]]
