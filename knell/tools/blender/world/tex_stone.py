"""ashlar: sea-worn dressed masonry. flag: walked-on floor stone. rock: broken rubble core and outcrop. crust: barnacles, salt and weed that overgrow the rest."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from texlib import *
PV = os.environ.get('PV', '/tmp/claude-0/s/484355897696/scratchpad/world/tex'); os.makedirs(PV, exist_ok=True)
which = sys.argv[1:] or ['ashlar', 'flag', 'rock', 'crust']; N = int(os.environ.get('N', 2048))
def borings(t, count, clusters, rmin, rmax, spread=0.07):
    """round holes drilled by piddocks, in colonies"""
    c = t.r.random((clusters, 2)); k = t.r.integers(0, clusters, count); p = np.mod(c[k] + t.r.normal(0, spread, (count, 2)), 1); return [(p[i, 0], p[i, 1], t.r.uniform(rmin, rmax) ** 1.0) for i in range(count)]
def dig(t, h, items, depth, soft=0.35):
    n = t.n; m = np.zeros_like(h)
    for (cx, cy, r) in items:
        cx *= n; cy *= n; R = int(r * 1.8) + 2; ys = np.arange(int(cy) - R, int(cy) + R + 1); xs = np.arange(int(cx) - R, int(cx) + R + 1); Y, X = np.meshgrid(ys, xs, indexing='ij'); a = t.r.uniform(0, 3.14); u = (X - cx) * math.cos(a) + (Y - cy) * math.sin(a); v = -(X - cx) * math.sin(a) + (Y - cy) * math.cos(a); d = np.hypot(u, v * t.r.uniform(1.0, 1.5)) / r; I = np.ix_(ys % n, xs % n); p = 1 - ss(1 - soft, 1.12, d); m[I] = np.maximum(m[I], p * t.r.uniform(0.55, 1))
    return h - m * depth, m
def cracks(t, m, width, seed_mask, warp=0.02, keep=0.5):
    w = np.stack([t.fbm(5, 150, 1.6), t.fbm(5, 150, 1.6)], -1) * warp * 0.33; d, i, p = t.worley(m, 2, w); e = (d[..., 1] - d[..., 0]) * t.n; r = np.random.default_rng(int(m)).random((m, m)); a = np.minimum(i[..., 0], i[..., 1]); b = np.maximum(i[..., 0], i[..., 1]); on = r[a, b] < keep; fade = ss(-0.2, 0.9, seed_mask); wv = width * (0.45 + 0.8 * fade); return np.where(on, 1 - ss(0, 1, e / np.maximum(wv, 0.3)), 0) * ss(-0.6, 0.4, seed_mask), on, e

if 'ashlar' in which:
    t = T(N, 11); S = N / 2048; ppm = N / 3.0; g = t.fbm(120, N / 3, 0.6); big = t.fbm(1.5, 24, 1.9); mid = t.fbm(8, 200, 1.5)
    # chisel strokes in three directions, surviving only where the face has not weathered away
    w1 = t.fbm(2, 30, 1.7) * 7 * S; w2 = t.fbm(2, 30, 1.7) * 7 * S; tool = np.zeros((N, N)); sel = t.fbm(2, 9, 1.6)
    for k, (a, lo) in enumerate(((0.95, -9), (1.25, 0.1), (2.2, 0.75))):
        st = t.warp(t.fbm(26, 150, 0.35, ang=a, stretch=7), w1, w2); st = np.maximum(st, -0.6); m = ss(lo - 0.2, lo + 0.2, sel); tool = tool * (1 - m) + st * m
    worn = ss(-0.35, 0.85, t.fbm(2, 40, 1.35) + 0.35 * mid)                       # 1 = weathered smooth or scaled
    # scaling: thin sheets lifted off along bedding
    jag = t.fbm(20, 260, 1.1); f = t.fbm(2, 14, 1.8) + jag * 0.10; sc = f * 0.9; terr = np.floor(sc) + ss(0.82, 1.0, sc - np.floor(sc)); scale = ss(0.55, 0.95, t.fbm(2, 30, 1.6))
    h = big * 0.0035 + mid * 0.0011 + tool * 0.0011 * (1 - 0.8 * worn) + g * 0.00022 + terr * 0.0030 * scale
    d, i, _ = t.worley(5200, 2, np.stack([mid, t.fbm(8, 200, 1.5)], -1) * 0.002); pit = 1 - ss(0.15, 0.62, d[..., 0] * math.sqrt(5200) * (1.2 + 0.8 * np.random.default_rng(3).random(5200)[i[..., 0]])); pit *= np.random.default_rng(4).random(5200)[i[..., 0]] ** 2; h -= pit * 0.0026 * (0.35 + worn)
    h, hole = dig(t, h, borings(t, 300, 15, 3.2 * S, 9.5 * S, 0.045), 0.0095)
    cr, _, _ = cracks(t, 16, 3.4 * S, t.fbm(2, 40, 1.6), 0.03, 0.45); h -= cr * 0.006
    ed = h - t.blur(h, 9 * S); ex = ss(0.0002, 0.0018, ed); cv = ss(0.0002, 0.003, -ed)
    tone = n01(t.fbm(1.3, 60, 1.75)); fine = n01(g + 0.8 * t.fbm(60, 500, 0.8)); vein = np.abs(t.warp(t.fbm(2, 40, 1.8, ang=0.5, stretch=3), w1 * 4, w2 * 4)); vein = 1 - ss(0, 0.06, vein)
    c = mix(rgb(0.098, 0.107, 0.118), rgb(0.245, 0.247, 0.243), tone); c = mix(c, rgb(0.19, 0.178, 0.16), 0.5 * ss(0.3, 1.5, t.fbm(1.5, 12, 1.7))); c = c * (0.78 + 0.44 * fine)[..., None]
    c = mix(c, rgb(0.33, 0.335, 0.33), vein * 0.3 * (1 - worn * 0.5)); c = mix(c, c * 1.32, ex * 0.6); c = mix(c, c * 0.42, np.clip(cv * 0.75 + pit * 0.3 + hole * 0.8 + cr * 0.9, 0, 1))
    salt = ss(0.55, 1.7, t.fbm(2, 160, 1.15) + 0.9 * cv + 0.35 * mid); c = mix(c, rgb(0.46, 0.465, 0.455) * (0.8 + 0.3 * fine)[..., None], salt * 0.42)
    # lichen rosettes, almost grey
    li = t.r.random((130, 2)); dl, il, _ = t.worley(130, 1, np.stack([t.fbm(20, 300, 1.2), t.fbm(20, 300, 1.2)], -1) * 0.0022, li); rr = np.random.default_rng(9).random(130) ** 3 * 0.017 + 0.0035; q = dl / rr[il]; lm = (1 - ss(0.8, 1.0, q)) * (0.35 + 0.65 * ss(0.15, 0.85, q)) * (np.random.default_rng(8).random(130)[il] > 0.35) * ss(-1.2, 0.2, t.fbm(1.5, 8, 1.6)); lc = np.where((np.random.default_rng(7).random(130)[il] > 0.6)[..., None], rgb(0.37, 0.35, 0.26), rgb(0.33, 0.355, 0.33)); c = mix(c, lc * (0.7 + 0.5 * fine)[..., None], lm * 0.62); h += lm * 0.0004 * (0.5 + fine)
    r = 0.80 + 0.10 * (fine - 0.5) + 0.08 * worn - 0.10 * (1 - tone) + 0.1 * salt; r = np.where(cr > 0.4, 0.95, r)
    save('ashlar', c, h, r, ppm); preview('ashlar', h, c, r, ppm, PV + '/ashlar.png')
if 'flag' in which:
    t = T(N, 23); S = N / 2048; ppm = N / 3.0; g = t.fbm(140, N / 3, 0.5); big = t.fbm(1.5, 18, 2.0); mid = t.fbm(7, 160, 1.6)
    jag = t.fbm(20, 260, 1.1); f = t.fbm(2, 12, 1.8) + jag * 0.09; sc = f * 0.75; terr = np.floor(sc) + ss(0.9, 1.0, sc - np.floor(sc)); scale = ss(0.3, 0.8, t.fbm(2, 14, 1.7))
    h = big * 0.0036 + mid * 0.0009 + g * 0.00016 + terr * 0.0036 * scale
    d, i, _ = t.worley(2600, 2); k = np.random.default_rng(3).random(2600); pit = (1 - ss(0.1, 0.5, d[..., 0] * math.sqrt(2600) * (1.1 + k[i[..., 0]]))) * k[i[..., 0]] ** 3; h -= pit * 0.003
    # drag scratches: heavy things were pulled toward the belfry
    sx = t.warp(t.fbm(30, 420, 0.25, ang=1.52, stretch=26), t.fbm(2, 6, 2) * 14 * S, 0 * g); scr = ss(1.5, 2.6, sx) * ss(0.0, 1.1, t.fbm(1.5, 7, 1.6)); h -= scr * 0.0011
    cr, _, _ = cracks(t, 11, 4.2 * S, t.fbm(2, 40, 1.6), 0.035, 0.5); cr2, _, _ = cracks(t, 60, 2.0 * S, t.fbm(2, 10, 1.6) - 0.7, 0.02, 0.55); h -= cr * 0.008 + cr2 * 0.0035; h, hole = dig(t, h, borings(t, 90, 7, 3.0 * S, 8 * S, 0.05), 0.008)
    low = ss(0.4, -1.4, (h - h.mean()) / h.std()); ed = h - t.blur(h, 9 * S); ex = ss(0.0002, 0.0018, ed); cv = ss(0.0002, 0.003, -ed); tone = n01(t.fbm(1.3, 50, 1.8)); fine = n01(g + 0.7 * t.fbm(60, 500, 0.8))
    c = mix(rgb(0.078, 0.086, 0.095), rgb(0.205, 0.208, 0.206), tone); c = c * (0.8 + 0.4 * fine)[..., None]; c = mix(c, c * 1.28, ex * 0.5 + scr * 0.5); silt = np.clip(low * 0.75 + cv * 0.5, 0, 1) * ss(-0.8, 0.8, t.fbm(2, 30, 1.6) + 0.5); c = mix(c, rgb(0.155, 0.146, 0.128) * (0.7 + 0.6 * fine)[..., None], silt * 0.7); c = mix(c, c * 0.4, np.clip(cr + cr2 * 0.8 + hole * 0.7 + pit * 0.4, 0, 1))
    salt = ss(1.0, 2.0, t.fbm(2, 200, 1.1) + 0.6 * cv); c = mix(c, rgb(0.42, 0.43, 0.42), salt * 0.4)
    r = 0.62 + 0.16 * silt + 0.10 * (fine - 0.5) - 0.12 * ss(0.3, 1.4, big) * (1 - silt) + 0.2 * salt; r = np.where(cr > 0.4, 0.95, r)
    save('flag', c, h, r, ppm); preview('flag', h, c, r, ppm, PV + '/flag.png')
if 'rock' in which:
    n = N // 2; t = T(n, 37); S = n / 1024; ppm = n / 2.5; w = np.stack([t.fbm(2, 60, 1.7), t.fbm(2, 60, 1.7)], -1) * 0.03
    h = t.fbm(1.5, 60, 1.9) * 0.008
    for m, a in ((24, 0.05), (110, 0.022), (520, 0.008)):                    # facets: every cell is a tilted plane
        d, i, p = t.worley(m, 2, w * (24 / m) ** 0.4); g_ = np.random.default_rng(m).normal(0, 1, (m, 2)); dx = np.mod(t.x + w[..., 0] * (24 / m) ** 0.4 - p[i[..., 0], 0] + .5, 1) - .5; dy = np.mod(t.y + w[..., 1] * (24 / m) ** 0.4 - p[i[..., 0], 1] + .5, 1) - .5; h += (dx * g_[i[..., 0], 0] + dy * g_[i[..., 0], 1]) * a + np.random.default_rng(m + 1).normal(0, 1, m)[i[..., 0]] * a * 0.05
    h = t.blur(h, 0.8); h += t.fbm(12, n / 3, 1.25) * 0.0016 * (0.4 + 1.2 * n01(t.fbm(2, 20, 1.6))); ed = h - t.blur(h, 7 * S); ex = ss(0.0004, 0.004, ed); cv = ss(0.0004, 0.006, -ed); tone = n01(t.fbm(1.5, 50, 1.6)); fine = n01(t.fbm(60, n / 3, 0.6))
    c = mix(rgb(0.10, 0.105, 0.112), rgb(0.205, 0.205, 0.2), tone) * (0.72 + 0.55 * fine)[..., None]; c = mix(c, c * 1.4, ex * 0.6); c = mix(c, rgb(0.07, 0.068, 0.06), cv * 0.65); salt = ss(0.8, 2, t.fbm(2, 120, 1.1)); c = mix(c, rgb(0.44, 0.445, 0.43), salt * 0.45); r = 0.86 + 0.08 * (fine - 0.5) - 0.1 * (1 - tone)
    save('rock', c, h, r, ppm); preview('rock', h, c, r, ppm, PV + '/rock.png')
if 'crust' in which:
    n = N; t = T(n, 51); S = n / 2048; ppm = n / 1.6; base = t.fbm(2, 60, 1.7); fine = n01(t.fbm(80, n / 3, 0.6)); h = base * 0.002 + t.fbm(14, 400, 1.35) * 0.0010 * (0.35 + 1.3 * n01(t.fbm(2, 20, 1.6)))
    # barnacle colonies: volcano shells with ribbed walls, crowded and size sorted
    den = t.fbm(2, 16, 1.6); P = t.r.random((26000, 2)); dn = den[(P[:, 1] * n).astype(int) % n, (P[:, 0] * n).astype(int) % n]; P = P[t.r.random(len(P)) < ss(-0.1, 1.0, dn) * 0.97 + 0.008]; rad = (0.0026 + 0.0085 * t.r.random(len(P)) ** 2.6) * ppm; order = np.argsort(rad); kd = cKDTree(P, boxsize=1.0); keep = []; taken = np.zeros(len(P), bool)
    for q in order[::-1]:
        if any(taken[o] for o in kd.query_ball_point(P[q], rad[q] * 0.98 / n)): continue
        taken[q] = True; keep.append(q)
    it = [(P[q, 0], P[q, 1], rad[q], t.r.random(), t.r.integers(7, 13), t.r.random() * 6.28, t.r.uniform(0.9, 1.35), t.r.uniform(.26, .46)) for q in keep]; hb = np.full((n, n), -1e9)
    def barn(u, v, i):
        a = np.arctan2(v, u) + i[5]; d = np.hypot(u, v * i[6]) * (1 + 0.02 * np.cos(a * i[4]) + 0.06 * np.cos(a * 2 + i[3] * 9)); H = i[2] / ppm * 0.62; o = i[7]; wall = np.clip((1 - d) / (1 - o), 0, 1) ** 0.75; wall = wall * (1 - 0.13 * (0.5 + 0.5 * np.cos(a * i[4])) * (d > o)); hh = np.where(d > o, wall * H, H * (0.25 + 0.55 * (d / o) ** 3)); return hh, d < 1.0
    idm = t.stamp(hb, it, barn); on = idm >= 0; h2 = np.where(on, np.maximum(h, h * 0.4 + hb), h); bk = np.array([i[3] for i in it] + [0.0])[idm]
    cav = cavity(h2, ppm, (2, 5, 14)); tone = n01(t.fbm(2, 80, 1.5)); c = mix(rgb(0.085, 0.09, 0.085), rgb(0.21, 0.205, 0.185), tone * 0.7 + fine * 0.3); weed = ss(0.6, 1.5, t.fbm(2, 60, 1.5) - 0.6 * den); c = mix(c, rgb(0.05, 0.058, 0.045), weed * 0.8)
    bc = mix(rgb(0.27, 0.265, 0.245), rgb(0.43, 0.425, 0.40), bk) * (0.7 + 0.5 * fine)[..., None]; c = np.where(on[..., None], bc, c); c = c * (0.35 + 0.65 * ss(0.2, 0.95, cav))[..., None]; salt = ss(0.7, 1.8, t.fbm(3, 240, 1.0)); c = mix(c, rgb(0.5, 0.505, 0.49), salt * 0.35 * (~on)); r = np.where(on, 0.78, 0.72 - 0.25 * weed + 0.2 * salt)
    save('crust', c, h2, r, ppm, height=n01(np.where(on, 0.6 + 0.4 * np.clip(hb / 0.006, 0, 1), 0.25 + 0.1 * base))); preview('crust', h2, c, r, ppm, PV + '/crust.png'); print('barnacles', len(keep))
