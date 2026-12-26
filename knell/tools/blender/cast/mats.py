# Procedural surface materials evaluated per texel at its real 3D position. Each returns (linear albedo, roughness, metalness, height in metres).
from common import *
C = {k: srgb(v) for k, v in dict(steel='#8b9196', edge='#c9cfd0', iron='#4b4f53', oxide='#2a2c30', rust='#46392f', rust2='#262220', salt='#c4c3b8', verd='#6f9083', verd2='#3f5a52', bronze='#6a5c47', leather='#1c1917', leather2='#39322c', tar='#0d0c0c', linen='#9b9686', linen2='#5d594d', wool='#24262a', wool2='#3b3f45', black='#101114', wood='#2b2520', wood2='#6b665d', bone='#b7b09c', bone2='#6f695a', skin='#85887d', skin2='#4a514c', kelp='#23291f', kelp2='#46503a', mud='#3a3732', barn='#a9a89b', pewter='#85888a').items()}
def salt(p, up, ao, amount=0.5, seed=0):
    """dried brine: powder that collects in recesses and on ledges, with crisp tide-mark fronts"""
    n = fbm(p, 22, 6, seed + 7, 0.64) * 0.5 + 0.5; f = fbm(p, 640, 2, seed + 9) * 0.5 + 0.5; run = fbm(p * [1, 1, 0.25], 120, 3, seed + 10) * 0.5 + 0.5
    k = n + (1 - ao) * 0.22 + np.clip(up, 0, 1) * 0.07 + (run - 0.5) * 0.12; t = 0.86 - amount * 0.42; crust = sstep(t, t + 0.10, k); dust = sstep(t - 0.16, t + 0.02, k) * 0.3; return np.clip(crust * sstep(0.30, 0.62, f * 0.8 + crust * 0.25) * 0.8 + dust * sstep(0.35, 0.8, f), 0, 1)
def wear(edge, p, seed=0, amount=1.0):
    """edges rub bright only where they were touched: broken up, never an outline"""
    a = fbm(p, 34, 4, seed + 71) * 0.5 + 0.5; b = fbm(p, 260, 3, seed + 72) * 0.5 + 0.5; return np.clip(edge, 0, 1) * sstep(0.62 - 0.3 * amount, 0.9 - 0.25 * amount, a * 0.7 + b * 0.45)
def steel(p, ao, edge, up, dark=0.5, pits=1.0, seed=0, grain=None, base='steel'):
    """hand-ground plate: flaking oxide, pitting, polished contact edges. grain = coordinate that runs across the grinding marks (metres)"""
    big = fbm(p, 12, 3, seed) * 0.5 + 0.5; mid = fbm(p, 55, 6, seed + 1, 0.62) * 0.5 + 0.5; fine = fbm(p, 520, 3, seed + 2) * 0.5 + 0.5; f = big * 0.45 + mid * 0.62 + (1 - ao) * 0.35 + (dark - 0.5) * 0.62
    ox = sstep(0.50, 0.60, f); deep = sstep(0.66, 0.76, f + (fine - 0.5) * 0.16); d1, d2, idd = worley(warp(p, 90, 0.004, seed + 3), 300, seed + 4); pit = sstep(0.42, 0.12, d1) * (idd < 0.5 * pits) * (0.25 + 0.75 * ox); d3, _, id3 = worley(warp(p, 50, 0.006, seed + 5), 110, seed + 6); pit2 = sstep(0.4, 0.1, d3) * (id3 < 0.16 * pits) * ox
    h = -pit * 0.0002 - pit2 * 0.00045 - ox * 0.00012 - deep * 0.00018 + (fine - 0.5) * (0.00006 + 0.00022 * ox); sc = np.zeros(len(p), F32)
    if grain is not None:
        g = np.asarray(grain, F32); s1 = noise(np.stack([g * 2600, p[:, 1] * 9, p[:, 2] * 9], 1), 1, seed + 8); s2 = noise(np.stack([g * 900 + p[:, 0] * 160, p[:, 1] * 22, p[:, 0] * 14], 1), 1, seed + 9); sc = np.clip(np.abs(s2) * 1.6 - 1.05, 0, 1) * (1 - ox * 0.7); h = h + s1 * 0.00003 * (1 - ox) - sc * 0.00009
    w = wear(edge, p, seed); c = mix(C[base] * 0.62, C['iron'] * 0.8, sstep(0.3, 0.7, big)); c = mix(c, mix(C['oxide'] * (1.1 + 0.9 * fine)[:, None], C['rust'] * (0.7 + 0.6 * fine)[:, None], sstep(0.52, 0.7, fbm(p, 30, 5, seed + 12, 0.6) * 0.5 + 0.5) * 0.85), ox * 0.88); c = mix(c, C['rust2'] * 0.7, deep * 0.8); c = mix(c, C['rust2'] * 0.5, np.clip(pit + pit2, 0, 1) * 0.7); c = mix(c, C['edge'] * 0.9, np.clip(w * 0.95 + sc * 0.3, 0, 1)); c = c * (0.82 + 0.36 * fine)[:, None]
    r = 0.33 + 0.26 * ox + 0.12 * deep + 0.14 * (fine - 0.5) + 0.12 * pit - 0.12 * w - 0.04 * sc; m = np.clip(1 - 0.55 * ox - 0.35 * deep - 0.3 * pit + w * 0.6, 0.08, 1); return c, np.clip(r, 0.2, 0.95), m, h
def verdigris(p, ao, edge, up, seed=0, amount=0.6):
    edge = wear(edge, p, seed)
    big = fbm(p, 20, 4, seed) * 0.5 + 0.5; mid = fbm(p, 110, 5, seed + 1, 0.6) * 0.5 + 0.5; v = sstep(0.80 - amount * 0.5, 0.95 - amount * 0.42, big * 0.5 + mid * 0.5 + (1 - ao) * 0.6 - edge * 0.5); run = fbm(p * [1, 0.12, 1], 90, 3, seed + 2) * 0.5 + 0.5
    c = mix(C['bronze'] * 0.42, C['bronze'] * 1.3, np.clip(edge * 1.2, 0, 1)); c = mix(c, mix(C['verd2'], C['verd'], np.clip(mid * 1.3 - 0.1 + run * 0.3, 0, 1)), v); return c * (0.85 + 0.3 * run)[:, None], 0.42 + 0.42 * v - 0.12 * edge, np.clip(1 - v * 0.9, 0.05, 1), v * (mid - 0.3) * 0.0003 - (1 - v) * 0.0001
def leather(p, ao, edge, up, seed=0, tar=0.6):
    d1, d2, idd = worley(warp(p, 60, 0.004, seed), 520, seed + 1); cell = sstep(0.02, 0.22, d2 - d1); big = fbm(p, 16, 4, seed + 2) * 0.5 + 0.5; cr = sstep(0.82, 0.97, ridge(p, 46, 3, seed + 3)); fine = fbm(p, 300, 3, seed + 4) * 0.5 + 0.5
    w = np.clip(edge * 1.1 * (0.5 + big), 0, 1); c = mix(mix(C['leather2'], C['leather'], 0.35 + 0.6 * big), C['tar'], tar * sstep(0.35, 0.7, big)); c = mix(c, C['leather2'] * 2.1, w * 0.75); c = mix(c, C['leather2'] * 1.7, cr * 0.4); c = c * (0.75 + 0.5 * fine)[:, None]
    r = 0.62 - 0.26 * tar * sstep(0.3, 0.7, big) + 0.12 * (fine - 0.5) - 0.08 * w; return c, np.clip(r, 0.25, 0.95), np.zeros(len(p), F32), cell * 0.00012 - cr * 0.00035 + (big - 0.5) * 0.0006
def cloth(p, ao, edge, up, c0, c1, seed=0, u=None, v=None, thread=0.0016, wear=0.5):
    """woven cloth. u, v = coordinates along the threads (metres); falls back to world axes"""
    u = p[:, 0] + p[:, 1] if u is None else u; v = p[:, 2] if v is None else v; big = fbm(p, 9, 4, seed) * 0.5 + 0.5; mid = fbm(p, 55, 4, seed + 1) * 0.5 + 0.5; fine = fbm(p, 500, 2, seed + 2) * 0.5 + 0.5
    a, b = u / thread, v / thread; chk = np.sign(np.sin(a * np.pi) * np.sin(b * np.pi)); wa = np.abs(np.sin(a * np.pi)), np.abs(np.sin(b * np.pi)); wv = np.where(chk > 0, wa[0], wa[1]) * 0.7 + 0.3 * np.minimum(*wa); slub = noise(np.stack([a * 0.5, b * 0.02, a * 0], 1), 1, seed + 3) * 0.5 + noise(np.stack([a * 0.02, b * 0.5, a * 0], 1), 1, seed + 4) * 0.5
    c = mix(np.asarray(c0), np.asarray(c1), np.clip(big * 0.9 + (mid - 0.5) * 0.7, 0, 1)); c = c * (0.7 + 0.34 * wv + 0.2 * slub + 0.2 * (fine - 0.5))[:, None]; c = mix(c, np.asarray(c1) * 1.5, np.clip(edge * wear, 0, 1)); return c, np.clip(0.9 - 0.06 * wv, 0, 1), np.zeros(len(p), F32), (wv - 0.5) * thread * 0.16 + slub * thread * 0.1
def wood(p, ao, edge, up, along, ang, seed=0, grey=0.5):
    """along = metres down the grain, ang = position around it (metres)"""
    wv = noise(np.stack([along * 5, ang * 60, ang * 0], 1), 1, seed + 5) * 0.004; g = np.stack([along * 9, (ang + wv) * 330, ang * 0], 1); n1 = fbm(g, 1, 5, seed, 0.6); n2 = fbm(np.stack([along * 30, (ang + wv) * 1500, ang * 0], 1), 1, 3, seed + 1); big = fbm(p, 11, 4, seed + 2) * 0.5 + 0.5; crack = sstep(0.38, 0.6, n1 + 0.2 * n2); c = mix(C['wood'], C['wood2'], np.clip(grey * sstep(0.3, 0.75, big) + 0.5 * n1 + 0.35 * n2 + edge * 0.5, 0, 1)); c = mix(c, C['tar'], crack * 0.85); return c * (0.8 + 0.4 * (n2 * 0.5 + 0.5))[:, None], np.clip(0.72 - 0.2 * (1 - big) + 0.1 * n1, 0.3, 0.95), np.zeros(len(p), F32), n1 * 0.0005 + n2 * 0.00018 - crack * 0.0009
def mail(uv, p, ao, edge, seed=0, ring=0.0085):
    """riveted rings in staggered rows, laid in texture space (metres)"""
    a, b = uv[:, 0] / ring, uv[:, 1] / (ring * 0.72); h = np.zeros(len(p), F32)
    for k in (0, 1): y = b - k; i = np.floor(y / 2 + 0.5); dy = (y - i * 2); x = a + 0.5 * k; dx = x - np.floor(x + 0.5); d = np.sqrt((dx * 1.0) ** 2 + (dy * 0.5) ** 2); h = np.maximum(h, np.clip(1 - np.abs(d - 0.40) / 0.17, 0, 1) * (0.75 + 0.25 * np.sign(dy * (1 - 2 * k))))
    big = fbm(p, 14, 4, seed) * 0.5 + 0.5; fine = fbm(p, 240, 2, seed + 1) * 0.5 + 0.5; ox = sstep(0.42, 0.66, big + 0.25 * (fine - 0.5)); c = mix(C['iron'] * 0.9, mix(C['oxide'] * 0.8, C['rust'] * 0.6, sstep(0.4, 0.8, fine)), ox * 0.85) * (0.12 + 1.0 * h)[:, None]; c = mix(c, C['edge'] * 0.6, np.clip(edge * h, 0, 1) * 0.5); return c, np.clip(0.42 + 0.25 * ox + 0.3 * (1 - h), 0, 1), np.clip(h * (0.95 - 0.5 * ox), 0, 1), h * 0.0011
def linen(p, uv, ao, edge, seed=0, stain=0.5, tone=1.0, thread=0.0042):
    """grave wrappings: coarse bandage, greyed, stained with tar and seawater from the edges in"""
    c, r, m, h = cloth(p, ao, edge, None, C['linen2'] * 0.75, C['linen'] * 0.9, seed, uv[:, 0], uv[:, 1], thread, 0.35); t = fbm(p, 10, 5, seed + 21, 0.6) * 0.5 + 0.5; d = sstep(0.62 - 0.3 * stain, 0.78 - 0.2 * stain, t + (1 - ao) * 0.30); ring_ = np.clip(1 - np.abs(t + (1 - ao) * 0.3 - (0.62 - 0.3 * stain)) / 0.03, 0, 1); c = mix(c * tone, C['tar'] * 1.6 + C['mud'] * 0.12, d * 0.8); c = mix(c, C['mud'] * 0.5, ring_ * 0.35); return c, r * (1 - 0.35 * d), m, h
def skin(p, ao, edge, seed=0, rot=0.5):
    """drowned flesh: waxy, grey-green, marbled veins, sloughing"""
    big = fbm(p, 13, 4, seed) * 0.5 + 0.5; mid = fbm(p, 60, 5, seed + 1, 0.6) * 0.5 + 0.5; fine = fbm(p, 420, 3, seed + 2) * 0.5 + 0.5; vein = sstep(0.86, 0.97, ridge(warp(p, 30, 0.01, seed + 3), 26, 3, seed + 4)); d1, d2, _ = worley(p, 620, seed + 5); pore = sstep(0.0, 0.25, d2 - d1); c = mix(C['skin2'], C['skin'], np.clip(big * 0.8 + (mid - 0.5) * 0.9 + 0.1, 0, 1)); c = mix(c, C['skin2'] * 0.35 + C['tar'] * 0.5, vein * 0.42); c = mix(c, C['kelp2'] * 0.45, sstep(0.62 - 0.2 * rot, 0.80, mid * 0.55 + (1 - ao) * 0.5 + big * 0.2) * 0.75); c = c * (0.85 + 0.3 * fine)[:, None]; c = mix(c, C['linen'] * 0.8, np.clip(edge, 0, 1) * 0.35)
    return c, np.clip(0.42 + 0.2 * (fine - 0.5) + 0.15 * mid, 0.2, 1), np.zeros(len(p), F32), pore * 0.00012 + vein * 0.0004 + (mid - 0.5) * 0.0012
def rag(h, p, amp=0.07, seed=0, holes=0.35, side=0.012, thread=0.0045):
    """alpha of torn cloth. h = _h attribute: along hem, above hem, from side (metres)"""
    x = h[:, 0]; X = np.stack([x, x * 0 + seed * 3.7, x * 0], 1); t = amp * (0.42 + 0.75 * fbm(X, 9, 3, seed) + 0.40 * np.abs(noise(X, 27, seed + 1)) + 0.22 * noise(X, 75, seed + 2)); t = t + 0.016 * np.clip(noise(X, 1 / thread * 0.5, seed + 3), 0, 1) * (noise(X, 40, seed + 5) > 0); e = (h[:, 1] - t) / 0.0035; q = noise(np.stack([h[:, 1], h[:, 1] * 0 + seed, h[:, 1] * 0], 1), 22, seed + 4) * 0.5 + 0.5; e = np.minimum(e, (h[:, 2] - side * q * 1.6) / 0.003)
    if holes: k = fbm(p, 15, 4, seed + 6, 0.6) * 0.5 + 0.5; near = np.exp(-np.clip(h[:, 1], 0, 9) / (amp * 3.2)); e = np.minimum(e, (1.0 - 0.52 * holes * near * 1.9 - k) / 0.03)
    return np.clip(e + 0.5, 0, 1)
def finish(g, w, h, c, r, m, H, sel_wet=0.35, saltk=0.45, seed=0, base_n=None, nscale=1.0, up=None, smul=None):
    """shared weathering over everything: grime in recesses, brine, wet streaks; returns images"""
    f = g['fill']; p = g['P'][f]; ao = g['AO'][f]; upv = (g['N'][f] @ up) if up is not None else np.zeros(len(p), F32); s = salt(p, upv, ao, saltk, seed); s = s if smul is None else s * smul; gr = sstep(0.75, 0.2, ao); c = mix(c, np.array([.006, .0062, .0062]), gr * 0.6); r = r + gr * 0.12; gn = fbm(p, 320, 2, seed + 41) * 0.5 + 0.5; sm = s * (0.6 + 0.4 * gn); c = mix(c, C['salt'] * 0.55, sm * 0.8); r = mix(r, 0.9, sm); m = m * (1 - sm * 0.95); H = H + sm * 0.00018 * (0.4 + gn)
    wet = sstep(0.52, 0.66, fbm(p, 7, 3, seed + 55) * 0.5 + 0.5 - s * 0.5) * sel_wet; c = c * (1 - 0.38 * wet * (1 - m))[:, None]; r = r * (1 - 0.55 * wet); return c, r, m, H
def compose(g, w, h, c, r, m, H, base_n=None, nscale=1.0, aoN=1.0):
    f = g['fill']; I = lambda a, d: (lambda x: (x.__setitem__(f, a), x)[1])(np.zeros((h, w) + d, F32)); Hi = I(H, ()); n = height_normal(Hi, g['P'], f, nscale); n = blend_normals(base_n, n) if base_n is not None else n; cav = cavity(Hi, f, 3); occ = np.clip(g['AO'] * (1 + np.clip(cav * 1800, -0.35, 0)), 0, 1); col = bleed(I(np.clip(c, 0, 1), (3,)), f); orm = bleed(np.dstack([occ * aoN + (1 - aoN), I(np.clip(r, 0.04, 1), ()), I(np.clip(m, 0, 1), ())]), f); n = np.where(f[..., None], n, [0, 0, 1.0]); return col, orm, n
