"""Image-space tools for the baked surfaces: tileable spectral noise, height -> tangent normal, atlas canvases, packing."""
from lib import *
from scipy import ndimage as nd
from scipy.special import erf
from scipy.fft import rfft2, irfft2
def noise(h, w, wl, an=(1, 1), beta=1.6, seed=0):
    """tileable noise, unit variance; wl = longest wavelength in texels, an stretches (y, x)"""
    r = np.random.RandomState(seed); fy = np.fft.fftfreq(h)[:, None] * an[0]; fx = np.fft.rfftfreq(w)[None] * an[1]; f = np.sqrt(fy * fy + fx * fx) * wl; a = np.where(f < .6, 0, np.maximum(f, 1.0) ** -beta).astype(F); S = rfft2(r.standard_normal((h, w)).astype(F), workers=2) * a; o = irfft2(S, s=(h, w), workers=2); o -= o.mean(); return (o / (o.std() + 1e-9)).astype(F)
def u01(n): return (.5 + .5 * erf(n / 1.41421)).astype(F)
def ridge(n): return 1 - np.abs(n) / 1.0
def blur(a, s, wrap=True): return nd.gaussian_filter(a, s, mode='wrap' if wrap else 'nearest')
def spots(h, w, n, r0, r1, seed=0, sy=1.0, dens=None):
    """distance-like bumps: max over random discs of 1-(d/r)^2, tileable in x"""
    rs = np.random.RandomState(seed); o = np.zeros((h, w), F)
    for _ in range(n):
        y, x = rs.uniform(0, h), rs.uniform(0, w); r = r0 + (r1 - r0) * rs.uniform() ** 2.5
        if dens is not None and rs.uniform() > dens[int(y) % h, int(x) % w]: continue
        R = int(r * max(1, sy)) + 2; ys, xs = np.arange(int(y) - R, int(y) + R + 1), np.arange(int(x) - R, int(x) + R + 1); k = (ys >= 0) & (ys < h); ys = ys[k]; d = ((ys[:, None] - y) / (r * sy)) ** 2 + ((xs[None] - x) / r) ** 2; b = np.maximum(0, 1 - d).astype(F); ix = np.ix_(ys, xs % w); o[ix] = np.maximum(o[ix], b)
    return o
def nrm(H, mx, my, wrap=True, k=1.0):
    """height (m) with texel size mx, my (m) -> tangent space normal, image frame (T = +u, B = +v down)"""
    m = 'wrap' if wrap else 'edge'; P = np.pad(H, 1, mode=m) if wrap is not None else np.pad(H, 1, mode='edge'); dx = (P[1:-1, 2:] - P[1:-1, :-2]) / (2 * mx) * k; dy = (P[2:, 1:-1] - P[:-2, 1:-1]) / (2 * my) * k; n = np.stack([-dx, -dy, np.ones_like(dx)], -1); return (n / np.linalg.norm(n, axis=-1, keepdims=True)).astype(F)
def cav(H, s, a, wrap=True): return np.clip((H - blur(H, s, wrap)) / a, -1, 1)
def rgb(*c): return np.array(c, F) / 255
def lay(C, c, m):
    """mix colour c (3,) or image into C by mask m"""
    m = np.clip(m, 0, 1)[..., None]; C += (np.asarray(c, F) - C) * m; return C
class Atlas:
    def __init__(s, n): s.n = n; s.C = np.zeros((n, n, 3), F); s.N = np.zeros((n, n, 3), F); s.N[..., 2] = 1; s.O = np.zeros((n, n, 3), F); s.O[..., 0] = 1; s.O[..., 1] = .8; s.A = np.ones((n, n), F)
    def rect(s, g): x0, y0, x1, y1 = [int(round(v * s.n)) for v in g]; return y0, y1, x0, x1
    def size(s, g): y0, y1, x0, x1 = s.rect(g); return y1 - y0, x1 - x0
    def put(s, g, C, N, ao, ro, me, A=None, pad=4):
        y0, y1, x0, x1 = s.rect(g); h, w = y1 - y0, x1 - x0; pt, pb, pl, pr = min(pad, y0), min(pad, s.n - y1), min(pad, x0), min(pad, s.n - x1); sl = (slice(y0 - pt, y1 + pb), slice(x0 - pl, x1 + pr)); e = lambda a: np.pad(a, ((pt, pb), (pl, pr)) + ((0, 0),) * (a.ndim - 2), mode='edge'); b = lambda v: np.broadcast_to(np.asarray(v, F), (h, w))
        s.C[sl] = e(np.clip(C, 0, 1)); s.N[sl] = e(N); s.O[sl] = e(np.stack([np.clip(b(ao), 0, 1), np.clip(b(ro), .04, 1), np.clip(b(me), 0, 1)], -1))
        if A is not None: s.A[sl] = e(A)
    def save(s, name, alpha=False, q=(88, 84, 74), size=None):
        from PIL import Image; T = lambda a: (np.clip(a, 0, 1) * 255 + .5).astype(np.uint8); os.makedirs(OUT, exist_ok=True); n = s.N / (np.linalg.norm(s.N, axis=-1, keepdims=True) + 1e-9); C = T(s.C); C = np.dstack([C, T(s.A)]) if alpha else C; tot = 0
        for k, im, qq in (('c', C, q[0]), ('n', T(n * .5 + .5), q[1]), ('m', T(s.O), q[2])):
            i = Image.fromarray(im); i = i.resize((size, size), Image.LANCZOS) if size else i; fn = os.path.join(OUT, f'{name}_{k}.webp'); i.save(fn, quality=qq, method=4, exact=alpha); tot += os.path.getsize(fn)
        print(name, i.size, round(tot / 1e6, 2), 'MB', flush=True)
def sheet_png(names, fn, w=520):
    """contact sheet of the maps, for my own eyes"""
    from PIL import Image; r = [[Image.open(os.path.join(OUT, f'{n}_{k}.webp')).convert('RGB').resize((w, w), Image.LANCZOS) for k in 'cnm'] for n in names]; o = Image.new('RGB', (w * 3, w * len(names)))
    for y, a in enumerate(r):
        for x, i in enumerate(a): o.paste(i, (x * w, y * w))
    o.save(fn)
