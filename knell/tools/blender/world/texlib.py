"""Tileable height-field synthesis: everything wraps, everything is sculpted as height first and coloured from what the height did."""
import numpy as np, os, math
from scipy import ndimage as nd
from scipy.spatial import cKDTree
OUT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../public/tex/world'))
class T:
    def __init__(s, n, seed): s.n = n; s.r = np.random.default_rng(seed); y, x = np.mgrid[0:n, 0:n]; s.x = x / n; s.y = y / n; f = np.fft.fftfreq(n) * n; s.fx, s.fy = np.meshgrid(f, f)
    def spec(s, amp):
        w = np.fft.fft2(s.r.standard_normal((s.n, s.n))); a = np.fft.ifft2(w * amp).real; a -= a.mean(); return a / (a.std() + 1e-9)
    def fbm(s, lo=2, hi=None, beta=1.6, ang=None, stretch=1.0):
        """gaussian field with power-law spectrum between lo and hi cycles per tile; optional anisotropy: stretch>1 = streaks along ang"""
        fx, fy = s.fx, s.fy
        if ang is not None: c, d = math.cos(ang), math.sin(ang); u = fx * c + fy * d; v = -fx * d + fy * c; f = np.hypot(u * stretch, v)
        else: f = np.hypot(fx, fy)
        hi = hi or s.n / 2.2; with_ = np.where(f > 0, 1 / np.maximum(f, 1e-6) ** beta, 0) * (1 - np.exp(-(f / lo) ** 4)) * np.exp(-(f / hi) ** 4); return s.spec(with_)
    def warp(s, a, dx, dy): n = s.n; yy, xx = np.mgrid[0:n, 0:n]; return nd.map_coordinates(a, [yy + dy, xx + dx], order=1, mode='grid-wrap')
    def pts(s, m, jitter=True):
        return s.r.random((m, 2))
    def worley(s, m, k=2, warp=None, pts=None):
        p = s.pts(m) if pts is None else pts; t = cKDTree(p, boxsize=1.0); q = np.stack([s.x, s.y], -1)
        if warp is not None: q = q + warp
        d, i = t.query(np.mod(q, 1.0).reshape(-1, 2), k=k, workers=2); sh = (s.n, s.n) + ((k,) if k > 1 else ()); return d.reshape(sh), i.reshape(sh), p
    def blur(s, a, r): return nd.gaussian_filter(a, r, mode='wrap')
    def stamp(s, h, items, fn):
        """items: (cx,cy,rad_px,...) -> fn(u,v,item)->(height patch, mask) composed by max; returns id map"""
        n = s.n; idm = np.full((n, n), -1, int)
        for k, it in enumerate(items):
            cx, cy, r = it[0] * n, it[1] * n, it[2]; R = int(r * 1.25) + 2; ys = np.arange(int(cy) - R, int(cy) + R + 1); xs = np.arange(int(cx) - R, int(cx) + R + 1); Y, X = np.meshgrid(ys, xs, indexing='ij'); u = (X - cx) / r; v = (Y - cy) / r; ph, m = fn(u, v, it); I = np.ix_(ys % n, xs % n); cur = h[I]; new = np.where(m, ph, -1e9); up = new > cur; cur = np.where(up, new, cur); h[I] = cur; g = idm[I]; g[up] = k; idm[I] = g
        return idm
def ss(a, b, v): t = np.clip((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def n01(a): lo, hi = np.percentile(a, 0.5), np.percentile(a, 99.5); return np.clip((a - lo) / (hi - lo), 0, 1)
def mix(a, b, k):
    k = k[..., None] if getattr(k, 'ndim', 0) == 2 and np.ndim(a) != 2 else k; return a * (1 - k) + b * k
def rgb(*c): return np.array(c, float)
def normal(h, px_per_m, strength=1.0):
    """h in metres"""
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5 * px_per_m * strength; dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5 * px_per_m * strength
    n = np.stack([-dx, dy, np.ones_like(h)], -1); return n / np.linalg.norm(n, axis=-1, keepdims=True)
def cavity(h, px_per_m, radii=(2, 6, 18, 48)):
    """multi-scale occlusion from height in metres"""
    o = np.ones_like(h)
    for r in radii: d = nd.gaussian_filter(h, r, mode='wrap') - h; o *= 1 - np.clip(d / (r / px_per_m) * 1.15, 0, 0.75)
    return np.clip(o, 0, 1)
def save(name, col, h, rough, ppm, metal=None, height=None, nstr=1.0, size=None, ao=None, q=(88, 93, 86)):
    """colour is linear albedo 0..1; written as sRGB"""
    from PIL import Image
    os.makedirs(OUT, exist_ok=True); col = np.clip(col, 0.012, 0.75); s = np.where(col <= 0.0031308, col * 12.92, 1.055 * col ** (1 / 2.4) - 0.055); ao = cavity(h, ppm) if ao is None else ao; b = metal if metal is not None else (n01(h) if height is None else height); b = np.broadcast_to(b, h.shape)
    orm = np.stack([ao, np.clip(rough, 0.03, 1), np.clip(b, 0, 1)], -1); nn = normal(h, ppm, nstr) * 0.5 + 0.5; tot = 0
    for suf, a, qq in (('c', s, q[0]), ('n', nn, q[1]), ('orm', orm, q[2])):
        im = Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGB' if a.ndim == 3 else 'L')
        if size and size != im.width: im = im.resize((size, size), Image.LANCZOS)
        p = f'{OUT}/{name}_{suf}.webp'; im.save(p, quality=qq, method=5); tot += os.path.getsize(p)
    lum = (col * rgb(0.2126, 0.7152, 0.0722)).sum(-1); print(f'{name}: {tot / 1e6:.2f} MB  albedo mean {lum.mean():.3f} p5 {np.percentile(lum, 5):.3f} p95 {np.percentile(lum, 95):.3f} rough {rough.mean():.2f}')
def preview(name, h, col, rough, ppm, path, light=(-0.55, 0.35, 0.45), crop=None):
    """cheap lit view with a raking key and a pale sky, to judge a set without the engine"""
    from PIL import Image
    n = normal(h, ppm); L = np.array(light, float); L /= np.linalg.norm(L); V = np.array([0, 0, 1.0]); H = L + V; H /= np.linalg.norm(H); nl = np.clip((n * L).sum(-1), 0, 1); nh = np.clip((n * H).sum(-1), 0, 1); a = np.clip(rough, 0.05, 1) ** 2; D = a * a / (np.pi * ((nh * nh) * (a * a - 1) + 1) ** 2); ao = cavity(h, ppm)
    c = col * (nl[..., None] * rgb(3.0, 2.9, 2.7) + ao[..., None] * rgb(0.75, 0.85, 1.0) * (0.5 + 0.5 * n[..., 1:2])) + (0.04 * D * nl)[..., None] * 0.9; c = c / (1 + c * 0.5); im = Image.fromarray((np.clip(c, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8))
    if crop: im = im.crop(crop)
    im.save(path)
