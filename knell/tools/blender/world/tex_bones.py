"""2 m tile of stacked long bones (knuckles outward) with skull courses, stamped from the sculpted skull."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from texlib import *; import sculpt as SC
N = 1024; t = T(N, 91); ppm = N / 2.0; r = t.r; f = [None]
import inspect
src = inspect.getsource(SC.skull); ns = dict(np=np, math=math, ell=SC.ell, boxd=SC.boxd, capsule=SC.capsule, smin=SC.smin, smax=SC.smax, n3=SC.n3); body = src[src.index('    def f(p):'):src.index("    return solid")]; import textwrap; exec(textwrap.dedent(body), ns); sk = ns['f']
gx, gy, gz = np.meshgrid(np.linspace(-.095, .095, 97), np.linspace(-.115, .125, 121), np.linspace(-.02, .115, 90), indexing='ij'); v = sk(np.stack([gx, gy, gz], -1)) < 0; SH = np.where(v.any(2), np.max(np.where(v, gz, -9), 2), -9.0)
h = np.full((N, N), -.075); idc = np.full((N, N), .35); y = 0.0; row = 0
def put(cx, cy, w, hh, fn, tone):
    R = int(max(w, hh) * ppm) + 2; X0, Y0 = int(cx * ppm), int((2 - cy) * ppm); xs = np.arange(X0 - R, X0 + R + 1); ys = np.arange(Y0 - R, Y0 + R + 1); Y, X = np.meshgrid(ys, xs, indexing='ij'); H = fn(X / ppm - cx, (2 - Y / ppm) - cy); I = np.ix_(ys % N, xs % N); c = h[I]; u = H > c; c[u] = H[u]; h[I] = c; g = idc[I]; g[u] = tone; idc[I] = g
rows = []; 
while y < 2 - 1e-6: k = 'S' if row % 6 == 3 else 'B'; rows.append(k); y += .185 if k == 'S' else .058; row += 1
sc = 2.0 / y; y = 0
for k in rows:
    if k == 'B':
        s = 0
        n = int(2 / .061)
        for i in range(n):
            q = r.uniform(.85, 1.2); a = r.uniform(-.7, .7); dz = r.normal(0, .010); cx = (i + r.uniform(-.15, .15)) * 2 / n; cy = y + .029 * sc + r.normal(0, .003); tn = r.random()
            def fn(u, w, a=a, q=q, dz=dz):
                best = np.full(u.shape, -9.0)
                for sg in (-1, 1): d = np.hypot(u - sg * .0165 * math.cos(a), w - sg * .0165 * math.sin(a)) / (.0235 * q); best = np.maximum(best, np.where(d < 1, dz + .024 * np.sqrt(np.clip(1 - d * d, 0, 1)) + .004, -9))
                return best
            put(cx, cy, .05, .05, fn, tn)
        y += .058 * sc
    else:
        n = 13
        for i in range(n):
            q = r.uniform(.92, 1.08); a = r.normal(0, .14); cx = (i + .5 + r.uniform(-.1, .1)) * 2 / n; cy = y + .088 * sc; dz = r.normal(-.055, .010); tn = r.random(); c_, s_ = math.cos(a), math.sin(a)
            def fn(u, w, q=q, dz=dz): uu, ww = (u * c_ + w * s_) / q, (-u * s_ + w * c_) / q; o = nd.map_coordinates(SH, [(uu + .095) / .19 * 96, (ww + .115) / .24 * 120], order=1, cval=-9.0); return np.where(o > -1, o * q + dz, -9)
            put(cx, cy, .12, .13, fn, tn)
        y += .185 * sc
h = t.blur(h, .7); fine = n01(t.fbm(60, N / 3, .6)); cv = cavity(h, ppm, (2, 5, 12, 26)); c = mix(rgb(.225, .208, .175), rgb(.40, .385, .345), idc) * (.75 + .4 * fine)[..., None]; dirt = np.clip(ss(.95, .35, cv) + ss(-.03, -.06, h), 0, 1); c = mix(c, rgb(.055, .052, .045), dirt * .85); al = ss(.5, 1.6, t.fbm(2, 40, 1.5)); c = mix(c, c * rgb(.55, .60, .50), al * .7); salt = ss(1.0, 2.2, t.fbm(3, 120, 1.0)); c = mix(c, rgb(.45, .45, .43), salt * .3); h += (fine - .5) * .0006
save('bonewall', c, h, .72 + .12 * dirt, ppm, ao=np.clip(cv * 1.05, 0, 1)); preview('bonewall', h, c, .72 + 0 * h, ppm, '/tmp/claude-0/s/484355897696/scratchpad/world/tex/bonewall.png')
