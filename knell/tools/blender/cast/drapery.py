# Garment patterns shared by the cast: hoods with a shoulder mantle, capes, skirts. All in the authoring pose, Blender space (front = -Y).
from garment import *
def catmull(keys, t):
    """keys [(t, value...)] -> smooth interpolation"""
    k = np.array(keys, float); from scipy.interpolate import PchipInterpolator; return PchipInterpolator(k[:, 0], k[:, 1:], axis=0)(np.clip(t, k[0, 0], k[-1, 0]))
def hood_grid(rows=44, cols=73, K=None, sq=2.3, seed=0, ripple=0.004):
    """K: [(t, half width, y front, y back, z front, z back, half gap at the front)] from the crown ridge (t=0) to the mantle hem (t=1)"""
    t = np.linspace(0, 1, rows); k = catmull(K, t); P = np.zeros((rows, cols, 3)); a = np.linspace(-1, 1, cols)  # -1 left front edge .. 0 back .. 1 right front edge
    for i in range(rows):
        w, yf, yb, zf, zb, gp = k[i]; th = np.abs(a) * math.pi; # 0 at the back, pi at the front
        c, s = np.cos(th), np.sin(th); rr = (np.abs(c) ** sq + np.abs(s) ** sq) ** (-1 / sq); c, s = c * rr, s * rr; y = (yb + yf) / 2 + (yb - yf) / 2 * c; x = np.sign(-a) * w * s; f = sstep(0.55, 1.0, np.abs(a)); x = x * (1 - f) + np.sign(-a) * np.maximum(np.abs(x), gp) * f; z = zb + (zf - zb) * (np.abs(a) ** 1.4); P[i] = np.stack([x, y, z], 1)
    n = noise(P.reshape(-1, 3), 14, seed).reshape(rows, cols) * ripple; P[..., 0] += n * sstep(0, .15, t)[:, None] * np.sign(P[..., 0]); P[..., 1] += n * 0.5; return P
def weld_grid(P, weld_top=True, name='g', mat=1):
    """grid mesh; with weld_top the first row is folded onto itself (left = right)"""
    o = grid_mesh(name, P, mat); return o
def cape_grid(rows, cols, top, length, spread=1.25, pleats=9, amp=0.014, flare=0.10, hem=None):
    """hangs straight down from the polyline `top`, opening like a bell"""
    top = np.asarray(top, float); s = np.linspace(0, 1, len(top)); u = np.linspace(0, 1, cols); T = np.stack([np.interp(u, s, top[:, k]) for k in range(3)], 1); d = np.gradient(T, axis=0); n = np.stack([d[:, 1], -d[:, 0], 0 * d[:, 0]], 1); n /= np.linalg.norm(n, axis=1)[:, None] + 1e-9; c = T.mean(0); n *= np.sign(np.sum(n * (T - c), 1).mean() or 1); P = np.zeros((rows, cols, 3))
    for i, v in enumerate(np.linspace(0, 1, rows)):
        L = length if hem is None else hem(u); wv = np.sin(u * pleats * 2 * math.pi + 0.7 * np.sin(u * 9)) * amp * sstep(0, 0.12, v) * (1 + 0.5 * v); P[i] = T + n * (wv + flare * v ** 1.2)[:, None] + [0, 0, -1] * (L * v)[..., None] if np.ndim(L) else T + n * (wv + flare * v ** 1.2)[:, None] + np.array([0, 0, -1.0]) * L * v
    return P
def gridV(o, R, C): return verts(o)[:R * C].reshape(R, C, 3)
def attr_rc(o): return get_vattr(o, '_r'), get_vattr(o, '_c')
