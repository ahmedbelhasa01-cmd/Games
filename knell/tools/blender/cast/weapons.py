# Builds public/models/weapons/*.glb. Weapon space: origin at the right-hand grip, +Y to the tip, +X = cutting edge, metres.
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
import mats; from mats import C, finish, compose
from props import *
from PIL import ImageDraw
OUT = REPO + '/public/models/weapons/'
STEEL, IRON, LEATHER, WOOD, CORD, CLOTH, BARN, BRONZE, GLASS, PEWTER, BONE, EDGE = range(1, 13)
rng = np.random.default_rng(11)

def section(xs, zs, front, thick, cx=0.0):
    """ring from the +X edge over the front to the -X edge and back"""
    f = [(x, z) for x, z in front]; b = [(x, -z) for x, z in front[::-1]]; return None
def blade(ys, wp, wm, th, prof, cx=None, dish=None):
    """ys stations; wp/wm half widths toward +X/-X; th thickness; prof = [(x -1..1 from +edge to -edge, z 0..1)]"""
    R = []
    for i, y in enumerate(ys):
        c = cx[i] if cx is not None else 0; ring = []
        for sgn, pr in ((1, prof), (-1, prof[::-1])):
            for x, z in pr: ring.append((c + (x * wp[i] if x > 0 else x * wm[i]), y, sgn * z * th[i] / 2 + (dish(x, y) if dish else 0)))
        R.append(ring)
    return np.array(R)
def lath(prof, seg=16, axis=(0, 0), sq=None):
    """revolve [(y, r)] around Y; sq = superellipse exponent for squarish sections"""
    a = np.arange(seg) / seg * 2 * np.pi; c, s = np.cos(a), np.sin(a)
    if sq: k = (np.abs(c) ** sq + np.abs(s) ** sq) ** (-1 / sq); c, s = c * k, s * k
    return np.array([[(axis[0] + r * x, y, axis[1] + r * z) for x, z in zip(c, -s)] for y, r in prof])
def grip(prof, seg=16, asp=0.86, sway=None): # [(y, r along X)], narrower in Z
    a = np.arange(seg) / seg * 2 * np.pi; return np.array([[(r * np.cos(t) + (sway(y) if sway else 0), y, -r * asp * np.sin(t)) for t in a] for y, r in prof])
def bar(path, wh, ch=0.22, up=(0, 0, 1)):
    """chamfered rectangular bar; wh = [(half width along the bend plane, half height along up)]"""
    P = np.asarray(path, float); T = np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1)[:, None]; u = np.asarray(up, float); R = []
    for i in range(len(P)):
        n = np.cross(u, T[i]); n /= np.linalg.norm(n); w, h = wh[i]; c = ch * min(w, h); q = [(w, -h + c), (w, h - c), (w - c, h), (-w + c, h), (-w, h - c), (-w, -h + c), (-w + c, -h), (w - c, -h)]; R.append([P[i] + n * a + u * b for a, b in q])
    return np.array(R)
def L(r, mat, cap0=True, cap1=True): v, f, u = loft(r, True, cap0, cap1); return v, f, u, mat
def notch(ys, spots, seed=0):
    """chips: list of (y, depth, half width); asymmetric V with a rolled lip"""
    d = np.zeros(len(ys))
    for y0, dep, hw in spots: t = (ys - y0) / hw; d += dep * np.clip(1 - np.abs(np.where(t < 0, t * 1.0, t * 1.7)), 0, 1)
    return d
def stations(a, b, n, spots): return np.unique(np.concatenate([np.linspace(a, b, n)] + [[y - w, y - w * 0.5, y, y + w * 0.3, y + w * 0.6] for y, _, w in spots]))
def rivet(c, n, r=0.004, h=0.002, mat=IRON):
    n = np.asarray(n, float); n /= np.linalg.norm(n); t = np.cross(n, [0, 1, 0] if abs(n[1]) < 0.9 else [1, 0, 0]); t /= np.linalg.norm(t); b = np.cross(n, t); a = np.arange(8) / 8 * 2 * np.pi; R = [[np.asarray(c) + n * z + k * r * (np.cos(x) * t + np.sin(x) * b) for x in a] for k, z in ((1, -0.001), (0.96, h * 0.45), (0.62, h * 0.95))]; return L(np.array(R), mat, False, True)

def build(name, parts, W, Hh, paint, angle=38, bool_cut=None):
    reset(); V, F, U, M = merge(parts); o = obj_from(name, V, F, U, M)
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4]); bm.to_mesh(o.data); bm.free()
    if bool_cut: bool_cut(o)
    fix_winding(o); smooth(o, angle); soften(o, BARN); d = shelf(o, W, Hh); log(name, 'tris', tris(o), 'texels/m', round(d))
    g = gbuffer(o, W, Hh); g['AO'] = bake_ao(o, W, Hh, 24, 0.06); g['E'] = np.clip(bake_edge(o, W, Hh, 0.0022) * 4.5, 0, 1); f = g['fill']; p = g['P'][f]; mid = g['M'][f]; ao = g['AO'][f]; e = g['E'][f]; nr = g['N'][f]
    c = np.zeros((len(p), 3), F32); r = np.ones(len(p), F32); m = np.zeros(len(p), F32); h = np.zeros(len(p), F32)
    def put(sel, res): c[sel], r[sel], m[sel], h[sel] = res
    paint(dict(p=p, mid=mid, ao=ao, e=e, n=nr, g=g), put); c, r, m, h = finish(g, W, Hh, c, r, m, h, 0.4, SALT.get(name, 0.42), 3); col, orm, n = compose(g, W, Hh, c, r, m, h)
    b = Glb(); mt = b.material(name, b.tex(tex_color(col, q=86)), b.tex(tex_data(shrink(orm, 2), 86)), b.tex(tex_normal(n, 90))); mesh = {'primitives': [b.prim(corners(o), mt)], 'name': name}; b.j['meshes'].append(mesh); b.j['scenes'][0]['nodes'].append(b.node(name, mesh=0)); b.save(OUT + name + '.glb'); Image.fromarray((to_srgb(col[::-1]) * 255).astype(np.uint8)).save(TMP + f'/{name}_c.png'); Image.fromarray(((n[::-1] * 0.5 + 0.5) * 255).astype(np.uint8)).save(TMP + f'/{name}_n.png'); return o
SALT = {'pike': 0.6, 'spade': 0.55, 'mournblade': 0.3, 'flask': 0.25}
def wrap_h(y, ang, r, pitch, lean=1.0, gap=0.1):
    """spiral binding: height profile 0..1 across the strip and distance along it"""
    t = (y / pitch + lean * ang / (2 * np.pi)); k = t - np.floor(t); return np.clip(np.minimum(k, 1 - k) / gap, 0, 1) ** 0.6, k, t
def cord_h(y, ang, d=0.003): t = y / d + ang / (2 * np.pi); return np.abs(np.sin(np.pi * t)), t
def grips(G, put, pitch=0.021, cord=None, c_leather=None, lo=-9, hi=9):
    p, mid, ao, e, n = G['p'], G['mid'], G['ao'], G['e'], G['n']; s = mid == LEATHER; q = p[s]; ang = np.arctan2(-q[:, 2], q[:, 0]); hh, k, t = wrap_h(q[:, 1], ang, 0.014, pitch); cc, rr, mm, h0 = mats.leather(q, ao[s], np.maximum(e[s], (1 - hh) * 0.2 + (k > 0.82) * 0.35), n[s, 1], 5, 0.7); touch = sstep(0.055, 0.02, np.abs(q[:, 1])); cc = mix(cc, C['leather2'] * 1.25, touch * 0.4); rr = rr - 0.12 * touch; cc = cc * (0.45 + 0.55 * hh)[:, None]; put(s, (cc, rr, mm, h0 + hh * 0.0011))
    s = mid == CORD
    if s.any(): q = p[s]; ang = np.arctan2(-q[:, 2], q[:, 0]); hh, t = cord_h(q[:, 1], ang); fib = noise(np.stack([t * 6 + ang * 9, q[:, 1] * 900, ang * 2], 1), 1, 4); cc = mix(C['linen2'] * 0.45, C['linen'] * 0.7, np.clip(hh * 0.8 + fib * 0.25, 0, 1)); cc = mix(cc, C['tar'], sstep(-0.1, 0.5, fbm(q, 60, 3, 2))[:] * 0.65); put(s, (cc * (0.4 + 0.6 * hh)[:, None], np.full(s.sum(), 0.8), np.zeros(s.sum()), hh * 0.0012 + fib * 0.0002))

# ---------------------------------------------------------------- Sexton's Sword
def sword():
    chips = [(0.268, 0.0028, 0.007), (0.352, 0.0045, 0.010), (0.405, 0.002, 0.005), (0.517, 0.0062, 0.012), (0.546, 0.0022, 0.005), (0.664, 0.0035, 0.008), (0.735, 0.0018, 0.004), (0.81, 0.004, 0.008)]; back = [(0.31, 0.002, 0.006), (0.455, 0.0036, 0.009), (0.60, 0.0026, 0.007), (0.77, 0.0028, 0.007)]
    ys = stations(0.128, 0.93, 34, chips + back); ys = np.unique(np.concatenate([ys, [0.94, 0.948, 0.954, 0.958, 0.96]])); t = (ys - 0.13) / 0.83; base = 0.0275 - 0.0085 * t - 0.002 * np.sin(t * 9); tip = np.clip(1 - np.clip((ys - 0.872) / 0.088, 0, 1) ** 1.9, 0, 1) ** 0.62; j = lambda s: np.array([0.0005 * noise(np.array([[y * 40, s, 0]]), 1, 5)[0] for y in ys]); wp = np.maximum(base * tip - notch(ys, chips) + j(1), 0.0009); wm = np.maximum(base * 0.985 * np.clip(1 - np.clip((ys - 0.85) / 0.11, 0, 1) ** 1.7, 0, 1) ** 0.7 - notch(ys, back) + j(9), 0.0009); th = (0.0062 - 0.0026 * t) * (0.35 + 0.65 * tip); fl = sstep(0.62, 0.5, ys)
    R = []
    for i, y in enumerate(ys):
        f = fl[i]; pr = [(1, 0.09), (0.84, 0.46), (0.6, 0.94), (0.3, 1.0), (0.17, 1 - 0.42 * f), (-0.17, 1 - 0.42 * f), (-0.3, 1.0), (-0.6, 0.94), (-0.84, 0.46), (-1, 0.09)]; R.append(blade([y], [wp[i]], [wm[i]], [th[i]], pr, [0.0022 * np.sin(t[i] * 5) * t[i]])[0])
    parts = [L(np.array(R), STEEL)]
    # socket collar left from the spade, two rivets
    parts += [L(blade(np.array([0.118, 0.122, 0.150, 0.160, 0.166]), [0.0288, 0.0296, 0.0286, 0.022, 0.012], [0.0288, 0.0296, 0.0286, 0.022, 0.012], [0.0105, 0.0114, 0.0104, 0.0096, 0.0082], [(1, 0.35), (0.86, 1), (0, 1.06), (-0.86, 1), (-1, 0.35)]), IRON)] + [rivet((x, 0.139, s * 0.0052), (0, 0, s), 0.0036, 0.0018) for x in (-0.013, 0.013) for s in (1, -1)]
    # cross: two coffin nails beaten into one bar
    x = np.array([-0.098, -0.092, -0.0915, -0.085, -0.06, -0.034, -0.02, 0, 0.02, 0.034, 0.06, 0.085, 0.0915, 0.092, 0.098]); y = 0.111 + 1.05 * np.abs(x) ** 2 * 1.4; y[x > 0] += 0.0018; w = [(0.0052, 0.0052), (0.0088, 0.0088), (0.0088, 0.0088), (0.0044, 0.0046), (0.0054, 0.0058), (0.0068, 0.0076), (0.0088, 0.0122), (0.0094, 0.0136), (0.0088, 0.0122), (0.0068, 0.0076), (0.0054, 0.0058), (0.0044, 0.0046), (0.0088, 0.0088), (0.0088, 0.0088), (0.0052, 0.0052)]
    parts += [L(bar(np.stack([x, y, 0 * x], 1), w, 0.34), IRON)]
    parts += [L(grip([(-0.098, 0.0128), (-0.09, 0.0140), (-0.06, 0.0146), (-0.02, 0.0150), (0.02, 0.0152), (0.06, 0.0147), (0.088, 0.0142)], 14, 0.9), LEATHER, False, False), L(grip([(0.086, 0.0154), (0.088, 0.0163), (0.094, 0.0163), (0.1, 0.0166), (0.104, 0.0158)], 14, 0.92), CORD), L(grip([(-0.101, 0.0150), (-0.099, 0.0158), (-0.091, 0.0158), (-0.089, 0.0150)], 14, 0.92), CORD)]
    # pommel: a little funeral bell without a tongue
    parts += [L(lath([(-0.099, 0.008), (-0.1, 0.0138), (-0.104, 0.0165), (-0.110, 0.0176), (-0.121, 0.0180), (-0.129, 0.0192), (-0.1345, 0.0222), (-0.1365, 0.0238), (-0.139, 0.0236), (-0.1392, 0.0212), (-0.135, 0.0176), (-0.122, 0.0150), (-0.113, 0.0105)], 18), BRONZE)]
    def paint(G, put):
        p, mid, ao, e, n = G['p'], G['mid'], G['ao'], G['e'], G['n']; s = mid == STEEL; q = p[s]; t = (q[:, 1] - 0.13) / 0.83; hw = 0.0275 - 0.0085 * t; bev = sstep(0.62, 0.72, np.abs(q[:, 0]) / hw); cc, rr, mm, h = mats.steel(q, ao[s], np.clip(e[s] * 0.9 + sstep(0.93, 0.99, np.abs(q[:, 0]) / hw) * 0.7, 0, 1), n[s, 1], 0.62 - 0.0 * t, 1.1, 21, q[:, 1]); bev = bev * sstep(0.25, 0.6, fbm(q * [1, 0.4, 0], 40, 5, 90, 0.6) * 0.5 + 0.55); cc = mix(cc, C['edge'] * 0.62, bev * 0.6); rr = rr - 0.1 * bev; mm = np.maximum(mm, bev * 0.8); hv = sstep(0.55, 0.8, fbm(q * [1, 0.35, 0], 42, 3, 8) * 0.5 + 0.5); h = h - hv * 0.0004 * (1 - bev); put(s, (cc, rr, mm, h))
        s = mid == IRON; put(s, mats.steel(p[s], ao[s], e[s], n[s, 1], 0.95, 1.4, 31, None, 'iron')); s = mid == BRONZE; q = p[s]; a = mats.verdigris(q, ao[s], e[s], n[s, 1], 6, 0.75); band = sstep(0.0009, 0.0003, np.minimum(np.abs(q[:, 1] + 0.1265), np.abs(q[:, 1] + 0.108))); put(s, (a[0] * (1 - 0.4 * band)[:, None], a[1], a[2], a[3] + band * 0.0005)); grips(G, put)
    return build('sword', parts, 2048, 512, paint)

# ---------------------------------------------------------------- Abbot's Greatblade
STROKES = {'V': [[(0, 1), (.5, 0), (1, 1)]], 'I': [[(.5, 0), (.5, 1)], [(.25, 0), (.75, 0)], [(.25, 1), (.75, 1)]], 'O': [[(.5 + .5 * math.cos(a), .5 + .5 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 17)]], 'S': [[(1, .8), (.75, 1), (.25, 1), (0, .78), (.2, .55), (.8, .45), (1, .22), (.75, 0), (.25, 0), (0, .2)]], 'C': [[(1, .85), (.6, 1), (.15, .85), (0, .5), (.15, .15), (.6, 0), (1, .15)]], 'M': [[(0, 0), (.15, 1), (.5, .2), (.85, 1), (1, 0)]], 'R': [[(.1, 0), (.1, 1), (.7, 1), (.9, .78), (.7, .5), (.1, .5)], [(.5, .5), (1, 0)]], 'T': [[(.5, 0), (.5, 1)], [(0, .88), (0, 1), (1, 1), (1, .88)]], 'P': [[(.1, 0), (.1, 1), (.7, 1), (.95, .75), (.7, .48), (.1, .48)]], 'L': [[(.1, 1), (.1, 0), (.9, 0), (.95, .15)]], 'A': [[(0, 0), (.5, 1), (1, 0)], [(.2, .38), (.5, .3), (.8, .38)]], 'N': [[(.05, 0), (.05, 1), (.95, 0), (.95, 1)]], 'G': [[(1, .85), (.6, 1), (.15, .85), (0, .5), (.15, .15), (.6, 0), (1, .15), (1, .48), (.65, .48)]], '·': [[(.45, .5), (.55, .5)]], ' ': []}
def engraving(W=4096, H=320, y0=0.17, y1=1.46, hw=0.05):
    """front/back artwork of the blade, x = length, y = across; white = cut"""
    im = Image.new('L', (W, H), 0); d = ImageDraw.Draw(im); X = lambda y: (y - y0) / (y1 - y0) * W; Y = lambda x: (0.5 - x / (2 * hw)) * H
    for s in (-1, 1): d.line([(X(0.30), Y(s * 0.0225)), (X(1.18), Y(s * 0.0215))], fill=255, width=7); d.line([(X(0.31), Y(s * 0.0195)), (X(1.17), Y(s * 0.0187))], fill=150, width=3)
    for y, s in ((0.30, -1), (1.18, 1)): d.arc([X(y) - 40, Y(0.0225), X(y) + 40, Y(-0.0225)], *((90, 270) if s < 0 else (270, 90)), fill=255, width=7)
    y = 0.335; lh = 0.0215; px = (y1 - y0) / W
    for ch in 'VIVOS VOCO · MORTVOS PLANGO':
        lw = lh * (0.45 if ch in 'I·' else 0.35 if ch == ' ' else 0.95 if ch == 'M' else 0.74)
        for st in STROKES[ch]: # read from hilt to tip, tops toward the back edge
            pts = [(X(y + a * lw), Y(lh / 2 - b * lh)) for a, b in st]; d.line(pts, fill=255, width=9, joint='curve'); [d.ellipse([q[0] - 6, q[1] - 6, q[0] + 6, q[1] + 6], fill=255) for q in (pts[0], pts[-1])]
        y += lw + lh * 0.32
    y += 0.02
    # a rank of tolling bells to the end of the panel
    while y < 1.13:
        cx, cy, k = X(y + 0.012), H / 2, 0.0095 / px; b = [(-.95, -.95), (-.7, -.75), (-.55, 0), (-.42, .5), (0, .78), (.42, .5), (.55, 0), (.7, -.75), (.95, -.95), (-.95, -.95)]; ky = 0.0095 / (2 * hw) * H; d.line([(cx + q * ky * 0 + r * -k * 0 + (r * k), cy + q * ky) for q, r in b], fill=255, width=7); d.line([(cx + .78 * k, cy), (cx + 1.15 * k, cy)], fill=255, width=7); y += 0.034
    return np.asarray(im.resize((W, H)), F32) / 255, X, Y
def greatsword():
    chips = [(0.52, 0.006, 0.014), (0.668, 0.0105, 0.02), (0.70, 0.004, 0.008), (0.905, 0.0075, 0.015), (1.06, 0.004, 0.009), (1.235, 0.012, 0.022), (1.36, 0.005, 0.01)]; back = [(0.60, 0.005, 0.012), (0.79, 0.008, 0.016), (1.0, 0.0035, 0.009), (1.15, 0.0085, 0.018), (1.31, 0.004, 0.01)]
    ys = np.unique(np.concatenate([stations(0.15, 1.40, 34, chips + back), [1.41, 1.42, 1.43, 1.44, 1.45, 1.46]])); t = (ys - 0.17) / 1.29; w = np.interp(ys, [0.15, 0.27, 0.29, 0.33, 0.9, 1.25, 1.40], [0.026, 0.0275, 0.031, 0.043, 0.0465, 0.0495, 0.05]); j = lambda s: np.array([0.0009 * noise(np.array([[y * 22, s, 0]]), 1, 7)[0] for y in ys])
    # squared, slightly skewed end: longer on the cutting side
    k = np.clip((ys - 1.395) / 0.065, 0, 1); wp = np.maximum(w * (1 - 0.13 * k ** 3) - notch(ys, chips) + j(1), 0.002); wm = (w - notch(ys, back) + j(5)) * (1 - k) + (-w * 0.80) * k + 0.0016 * np.sin(k * 21) * np.sin(k * np.pi); th = np.interp(ys, [0.15, 0.3, 1.0, 1.4, 1.46], [0.0125, 0.0115, 0.0095, 0.0085, 0.0055]); R = []
    for i, y in enumerate(ys):
        k = 0.62 if y > 0.29 else 0.9; cx = (wp[i] - wm[i]) / 2; hw = (wp[i] + wm[i]) / 2; pr = [(1, 0.12), (0.9, 0.55), (k + 0.06, 1), (k - 0.06, 0.9 if y > 0.31 else 1), (0, 0.9 if y > 0.31 else 1), (-k + 0.06, 0.9 if y > 0.31 else 1), (-k - 0.06, 1), (-0.9, 0.55), (-1, 0.12)]; R.append(blade([y], [hw], [hw], [th[i]], pr, [cx])[0])
    parts = [L(np.array(R), STEEL)]
    # guard: stub of a yoke, lugs turned toward the blade
    x = np.array([-0.118, -0.110, -0.098, -0.07, -0.035, 0, 0.035, 0.07, 0.098, 0.110, 0.118]); y = 0.146 + np.array([0.034, 0.026, 0.012, 0.003, 0, 0, 0, 0.003, 0.012, 0.026, 0.034]); parts += [L(bar(np.stack([x, y, 0 * x], 1), [(0.0055, 0.006), (0.0085, 0.0085), (0.0095, 0.0092), (0.0098, 0.0098), (0.0125, 0.0145), (0.0135, 0.0175), (0.0125, 0.0145), (0.0098, 0.0098), (0.0095, 0.0092), (0.0085, 0.0085), (0.0055, 0.006)], 0.3), IRON)]
    parts += [L(grip([(-0.322, 0.0142), (-0.30, 0.0152), (-0.2, 0.0155), (-0.12, 0.0150), (-0.04, 0.0154), (0.03, 0.0156), (0.09, 0.0152), (0.128, 0.0150)], 14, 0.9), LEATHER, False, False)]
    for a, b in ((-0.327, -0.313), (-0.128, -0.112), (0.118, 0.137)): parts += [L(grip([(a, 0.0152), (a + 0.002, 0.0168), (b - 0.002, 0.0168), (b, 0.0152)], 14, 0.92), CORD)]
    wheel = lath([(-0.0135, 0.010), (-0.0135, 0.0165), (-0.0105, 0.0185), (-0.0105, 0.0225), (-0.0080, 0.0262), (0.0080, 0.0262), (0.0105, 0.0225), (0.0105, 0.0185), (0.0135, 0.0165), (0.0135, 0.010)], 20)[:, :, [0, 2, 1]] + [0, -0.351, 0]; parts += [L(wheel, BRONZE), L(grip([(-0.332, 0.0125), (-0.326, 0.0150), (-0.321, 0.0135)], 14, 0.9), IRON), rivet((0, -0.3765, 0), (0, -1, 0), 0.0055, 0.005)]
    # prayer cloth knotted round the ricasso, two torn tails
    a = np.arange(14) / 14 * 2 * np.pi; rr = []
    for k, y in enumerate(np.linspace(0.178, 0.262, 9)): s = 1 + 0.05 * np.sin(k * 2.3) + 0.1 * (k in (0, 8)) * -1; rr.append([((0.0305 + 0.0012 * np.sin(3 * q + k)) * s * np.sign(np.cos(q)) * abs(np.cos(q)) ** 0.55, y + 0.006 * np.sin(q + k * 0.4), -(0.0098 + 0.0011 * np.sin(5 * q + k * 1.7)) * s * np.sign(np.sin(q)) * abs(np.sin(q)) ** 0.7) for q in a])
    parts += [L(np.array(rr), CLOTH, False, False)]
    for sx, ln, ph, z0 in ((1, 0.17, 0.3, 0.012), (0.25, 0.235, 1.9, 0.0135)): # ribbon tails lie against the blade, falling toward the hand side
        n = 9; s = np.linspace(0, 1, n); cx = 0.012 * sx + 0.016 * np.sin(s * 3 + ph) * s; cy = 0.225 - 0 * s + s * ln; cz = z0 + 0.004 * np.sin(s * 7 + ph); wd = 0.0105 * (1 - 0.25 * s) * (1 + 0.15 * np.sin(s * 11 + ph)); wd[-1] *= 0.35; ring = [[(cx[i] - wd[i], cy[i] + 0.006 * (i == n - 1), cz[i]), (cx[i], cy[i], cz[i] + 0.0012 + 0.002 * np.sin(i)), (cx[i] + wd[i], cy[i], cz[i]), (cx[i], cy[i], cz[i] - 0.0006)] for i in range(n)]; parts += [L(np.array(ring), CLOTH)]
    parts += [L(blob((0.006, 0.226, 0.0125), (0.013, 0.010, 0.0065), 8, 5, 3), CLOTH, False, False)]
    art, X, Y = engraving()
    def cut(o): # trefoil piercing under the tip: a window for the fog
        cs = []
        for k in range(3): an = math.pi / 2 + k * 2 * math.pi / 3; cs.append(L(lath_z(0.0095, (0.0115 * math.cos(an), 1.325 + 0.0115 * math.sin(an)), 14, 0.02), EDGE))
        for i, q in enumerate(cs): b = obj_from('cut', q[0], q[1], q[2] + [3 + i, 0], [EDGE] * len(q[1])); fix_winding(b); m = o.modifiers.new('b', 'BOOLEAN'); m.operation = 'DIFFERENCE'; m.solver = 'EXACT'; m.object = b; select([o]); bpy.ops.object.modifier_apply(modifier='b'); delete(b)
    def paint(G, put):
        p, mid, ao, e, n = G['p'], G['mid'], G['ao'], G['e'], G['n']; s = (mid == STEEL) | (mid == EDGE); q = p[s]; hw = np.interp(q[:, 1], [0.27, 0.33, 0.9, 1.4], [0.03, 0.043, 0.0465, 0.05]); fr = np.abs(q[:, 0]) / hw; bev = sstep(0.66, 0.74, fr); cc, rr, mm, h = mats.steel(q, ao[s], np.clip(e[s] + sstep(0.92, 0.99, fr) * 0.6, 0, 1), n[s, 1], 0.86, 1.25, 41, q[:, 1]); cc = mix(cc, C['edge'] * 0.6, bev * 0.5); rr = rr - 0.08 * bev; mm = np.maximum(mm, 0.75 * bev)
        sg = np.where(n[s, 2] > 0, 1, -1); u = np.clip((X(q[:, 1])).astype(int), 0, art.shape[1] - 1); v = np.clip(Y(q[:, 0] * sg * 1.0).astype(int), 0, art.shape[0] - 1); A = ndi.gaussian_filter(art, 1.2)[v, u] * (np.abs(n[s, 2]) > 0.6); fade = sstep(0.75, 0.45, fbm(q, 17, 3, 77) * 0.5 + 0.5); A = A * (0.45 + 0.55 * fade); h = h - A * 0.0011; cc = mix(cc, C['oxide'] * 0.5, A * 0.8); vg = sstep(0.4, 0.8, fbm(q, 40, 3, 9) * 0.5 + 0.55) * A; cc = mix(cc, C['verd'] * 0.8, vg * 0.55); mm = mm * (1 - 0.6 * A); rr = rr + 0.25 * A; dent = sstep(0.5, 0.75, fbm(q * [1, 0.6, 0], 26, 3, 18) * 0.5 + 0.5); put(s, (cc, rr, mm, h - dent * 0.0006 * (1 - bev)))
        s = mid == IRON; put(s, mats.steel(p[s], ao[s], e[s], n[s, 1], 0.95, 1.4, 51, None, 'iron')); s = mid == BRONZE; put(s, mats.verdigris(p[s], ao[s], e[s], n[s, 1], 8, 0.7)); grips(G, put, 0.024)
        s = mid == CLOTH; q = p[s]; cc, rr, mm, h = mats.cloth(q, ao[s], e[s], n[s, 1], C['linen'] * 0.8, C['linen2'] * 0.7, 4, q[:, 0] + q[:, 2], q[:, 1], 0.0011); fold = ridge(q * [1, 2.4, 1], 40, 2, 3); ink = sstep(0.0012, 0.0004, np.abs((q[:, 1] % 0.009) - 0.0045)) * (noise(q, 330, 2) > -0.1); cc = mix(cc, C['black'], ink * 0.7); cc = mix(cc, C['tar'], sstep(0.45, 0.8, fbm(q, 24, 3, 12) * 0.5 + 0.5) * 0.6); put(s, (cc, rr, mm, h + fold * 0.0009))
    return build('greatsword', parts, 2048, 1024, paint, bool_cut=cut)

# ---------------------------------------------------------------- Tidewarden's Pike
EDGE_X = ([1.025, 1.05, 1.10, 1.16, 1.22, 1.27, 1.305], [0.0645, 0.0725, 0.0785, 0.0800, 0.0775, 0.0710, 0.0610])
def pike():
    ys = np.linspace(-0.90, 1.0, 26); wob = lambda y, s: 0.0022 * math.sin(y * 3.1 + s) + 0.0012 * math.sin(y * 8.3 + s * 2); a = np.arange(12) / 12 * 2 * np.pi; near = lambda y: np.interp(y, [-0.30, -0.12, 0.12, 0.3], [1, 0, 0, 1]) * np.interp(y, [-0.75, -0.55, -0.35, -0.2], [1, 0.3, 0.3, 0.6]); sh = []
    for y in ys: r = 0.0148 + 0.0004 * math.sin(y * 21); sh.append([(r * np.cos(t) * (1 + 0.03 * math.sin(3 * t + y * 4)) + wob(y, 0) * near(y), y, -r * np.sin(t) + wob(y, 2) * near(y)) for t in a])
    parts = [L(np.array(sh), WOOD, False, False)]
    parts += [L(lath([(-0.93, 0.004), (-0.925, 0.012), (-0.905, 0.0185), (-0.86, 0.0190), (-0.835, 0.0178), (-0.83, 0.0155)], 12, sq=2.6), IRON)]
    # socket and langets
    parts += [L(lath([(0.965, 0.0162), (0.968, 0.0188), (0.982, 0.0190), (0.985, 0.0172), (1.03, 0.0165), (1.075, 0.0145), (1.11, 0.0122), (1.14, 0.0105)], 12), IRON)] + [L(bar([(0, y, s * z) for y, z in ((0.70, 0.0142), (0.715, 0.0160), (0.85, 0.0163), (0.985, 0.0172))], [(0.0035, 0.0018), (0.0065, 0.0020), (0.0068, 0.0022), (0.0072, 0.0022)], 0.3), IRON) for s in (1, -1)] + [rivet((0, y, s * 0.0183), (0, 0, s), 0.0042, 0.0022) for y in (0.735, 0.83, 0.93) for s in (1, -1)]
    # top spike
    ys = np.array([1.06, 1.12, 1.2, 1.28, 1.34, 1.38, 1.405, 1.42]); w = np.array([0.0095, 0.0105, 0.0098, 0.0092, 0.0078, 0.0055, 0.0032, 0.0008]); parts += [L(blade(ys, w * 1.25, w * 1.25, w * 1.7, [(1, 0.1), (0.45, 0.62), (0, 1), (-0.45, 0.62), (-1, 0.1)]), STEEL)]
    # beard: slim cutting edge on +X
    chips = [(1.105, 0.004, 0.009), (1.176, 0.006, 0.012), (1.245, 0.0035, 0.008)]; ys = np.unique(np.concatenate([stations(1.025, 1.305, 18, chips), [1.03, 1.30]])); ex = np.interp(ys, *EDGE_X) - notch(ys, chips); ix = np.interp(ys, [1.025, 1.045, 1.065, 1.085, 1.105, 1.195, 1.22, 1.25, 1.28, 1.305], [0.062, 0.041, 0.025, 0.012, 0.003, 0.003, 0.012, 0.028, 0.046, 0.0585]); bv = np.minimum(0.013, (ex - ix) * 0.4); R = [[(ex[i], y, 0.0004), (ex[i] - bv[i], y, 0.0022), (ix[i] * 0.6 + ex[i] * 0.4, y, 0.0031), (ix[i], y, 0.0036), (ix[i], y, -0.0036), (ix[i] * 0.6 + ex[i] * 0.4, y, -0.0031), (ex[i] - bv[i], y, -0.0022), (ex[i], y, -0.0004)] for i, y in enumerate(ys)]; parts += [L(np.array(R), STEEL)]
    # boat hook on -X, curling back down
    an = np.linspace(-0.35, 2.75, 13); cx, cy, rad = -0.036, 1.155, 0.036; P = [(-0.002, 1.128, 0)] + [(cx + rad * math.cos(t) * (1.0 + 0.1 * (t > 1.5)), cy + rad * 1.0 * math.sin(t), 0) for t in an] + [(cx - 0.040, cy - 0.016, 0), (cx - 0.036, cy - 0.038, 0)]; k = np.linspace(0, 1, len(P)); parts += [L(bar(P, [(0.0092 * (1 - q) ** 0.6 + 0.0012, 0.0052 * (1 - q) ** 0.7 + 0.0008) for q in k], 0.45), IRON)]
    # tarred cord at both hands' places and a rope whipping under the head
    for a0, b0, m in ((-0.075, 0.075, LEATHER), (-0.42, -0.26, LEATHER)): parts += [L(grip([(a0, 0.0150), (a0 + 0.002, 0.0159), ((a0 + b0) / 2, 0.0161), (b0 - 0.002, 0.0159), (b0, 0.0150)], 12, 1.0), m)]
    parts += [L(grip([(a0, 0.0152), (a0 + 0.002, 0.0176), (b0 - 0.002, 0.0176), (b0, 0.0152)], 12, 1.0), CORD) for a0, b0 in ((0.62, 0.695), (-0.80, -0.76), (0.075, 0.086), (-0.086, -0.075), (-0.262, -0.25), (-0.43, -0.418))]
    r2 = np.random.default_rng(5)
    for y0, t0, k in ((-0.905, 0.4, 9), (-0.885, 2.6, 7), (-0.84, 4.6, 6), (-0.79, 1.4, 7), (-0.735, 3.4, 5), (-0.66, 5.2, 4)):
        for i in range(k): y = y0 + r2.normal() * 0.012; t = t0 + r2.normal() * 0.5; r = 0.0028 + 0.0062 * r2.random() ** 1.8; d = np.array([math.cos(t), r2.normal() * 0.12, math.sin(t)]); rr = 0.0182 if y < -0.835 else 0.0148; parts += [barnacle(np.array([math.cos(t) * rr, y, math.sin(t) * rr]), d, r, i + int(t0 * 100), 8 if r > 0.006 else 6) + (BARN,)]
    def paint(G, put):
        p, mid, ao, e, n = G['p'], G['mid'], G['ao'], G['e'], G['n']; s = mid == WOOD; q = p[s]; ang = np.arctan2(q[:, 2], q[:, 0]) * 0.015; cc, rr, mm, h = mats.wood(q, ao[s], e[s] * 0.3, n[s, 1], q[:, 1], ang, 3, 0.85); low = sstep(-0.35, -0.75, q[:, 1]); cc = mix(cc, C['kelp'] * 0.8, low * 0.6 * sstep(0.35, 0.6, fbm(q, 40, 3, 3) * 0.5 + 0.5)); put(s, (cc, rr - low * 0.2, mm, h))
        s = mid == STEEL; q = p[s]; ed = sstep(0.018, 0.008, np.interp(q[:, 1], *EDGE_X) - q[:, 0]) * (q[:, 1] > 1.02) * (q[:, 0] > 0.015); cc, rr, mm, h = mats.steel(q, ao[s], np.clip(e[s] + ed * 0.4, 0, 1), n[s, 1], 0.7, 1.4, 61, q[:, 1]); put(s, (mix(cc, C['edge'] * 0.6, ed * 0.6), rr - 0.1 * ed, np.maximum(mm, 0.8 * ed), h)); s = mid == IRON; put(s, mats.steel(p[s], ao[s], e[s], n[s, 1], 1.0, 1.6, 71, None, 'iron')); grips(G, put, 0.019); barn_paint(G, put, BARN)
    return build('pike', parts, 2048, 512, paint)

# ---------------------------------------------------------------- the Pallbearer's grave-spade
def spade():
    parts = []; r2 = np.random.default_rng(8); a = np.arange(12) / 12 * 2 * np.pi; ys = np.linspace(-0.555, 0.80, 18); parts += [L(np.array([[((0.0152 + 0.0005 * math.sin(y * 17)) * np.cos(t) * (1 + 0.03 * math.sin(2 * t + 3 * y)), y, -(0.0152) * np.sin(t)) for t in a] for y in ys]), WOOD, False, False)]
    # D handle: iron stirrup with a wooden crosspiece
    an = np.linspace(math.pi, 0, 11); P = [(-0.004, -0.545, 0), (-0.030, -0.556, 0), (-0.052, -0.572, 0), (-0.058, -0.592, 0), (-0.058, -0.612, 0)]; 
    for s in (1, -1): parts += [L(bar([(s * -x, y, 0) for x, y, _ in P], [(0.0075, 0.012), (0.006, 0.0105), (0.0052, 0.009), (0.005, 0.0085), (0.005, 0.0085)], 0.35), IRON)]
    parts += [L(bar([(-0.066, -0.608, 0), (-0.058, -0.608, 0), (0, -0.607, 0), (0.058, -0.608, 0), (0.066, -0.608, 0)], [(0.0095, 0.0095), (0.0125, 0.0125), (0.0138, 0.0138), (0.0125, 0.0125), (0.0095, 0.0095)], 0.6), WOOD), L(lath([(-0.565, 0.0158), (-0.562, 0.0188), (-0.52, 0.0188), (-0.515, 0.0160)], 12), IRON)]
    # socket, split and riveted, running into a central rib
    parts += [L(lath([(0.600, 0.0160), (0.603, 0.0202), (0.622, 0.0204), (0.626, 0.0184), (0.70, 0.0188), (0.77, 0.0200), (0.82, 0.0185), (0.90, 0.0140), (1.0, 0.0088), (1.08, 0.0030)], 14), IRON)] + [rivet((0, y, s * 0.0186), (0, 0, s), 0.0055, 0.0034) for y in (0.655, 0.72) for s in (1, -1)]
    # blade: coffin outline, dished, torn lip
    cp = [(0.86, 0.005, 0.012), (0.965, 0.011, 0.022), (1.12, 0.007, 0.016), (1.215, 0.005, 0.01)]; cm = [(0.90, 0.006, 0.014), (1.05, 0.013, 0.026), (1.17, 0.006, 0.014)]; ys = np.unique(np.concatenate([stations(0.79, 1.255, 18, cp + cm), [0.783, 1.264, 1.272, 1.28]])); w = np.interp(ys, [0.783, 0.80, 0.90, 1.27, 1.28], [0.118, 0.128, 0.170, 0.118, 0.112]); wp = w - notch(ys, cp); wm = w - notch(ys, cm); xs = [1, 0.93, 0.78, 0.55, 0.28, 0.1, 0, -0.1, -0.28, -0.55, -0.78, -0.93, -1]; R = []
    tipj = np.array([0.006 * noise(np.array([[x * 5.1, 3.3, 0]]), 1, 4)[0] - 0.010 * max(0, 1 - abs(x - 0.35) * 7) - 0.006 * max(0, 1 - abs(x + 0.6) * 6) for x in xs])
    for i, y in enumerate(ys):
        k = sstep(1.20, 1.28, y); th = np.interp(y, [0.78, 1.15, 1.28], [0.0062, 0.0052, 0.0012]); f = []; b = []
        for m, x in enumerate(xs):
            X = x * (wp[i] if x > 0 else wm[i]); dish = -0.020 * (1 - x * x) * sstep(0.76, 0.95, y) + 0.014 * sstep(1.0, 1.3, y) ** 2 + 0.010; e = 0.0006 if abs(x) == 1 else (0.6 if abs(x) > 0.9 else 1.0) * th / 2; rib = 0.004 * max(0, 1 - abs(x) * 9) * (1 - sstep(0.95, 1.12, y)); yy = y + k * tipj[m]; f.append((X, yy, dish + e + rib)); b.append((X, yy, dish - e - rib * 0.4))
        R.append(f + b[::-1])
    parts += [L(np.array(R), STEEL)]
    for s in (1, -1): parts += [L(bar([(s * 0.026, 0.786, 0.004), (s * 0.075, 0.784, 0.004), (s * 0.120, 0.786, 0.006), (s * 0.127, 0.788, 0.006)], [(0.0045, 0.010), (0.0042, 0.0125), (0.004, 0.0115), (0.0025, 0.008)], 0.4), IRON)] # rolled treads
    for a0, b0, m in ((-0.10, 0.10, LEATHER), (-0.36, -0.20, LEATHER)): parts += [L(grip([(a0, 0.0150), (a0 + 0.003, 0.0163), ((a0 + b0) / 2, 0.0165), (b0 - 0.003, 0.0163), (b0, 0.0150)], 12, 1.0), m)]
    parts += [L(grip([(a0, 0.0152), (a0 + 0.002, 0.0180), (b0 - 0.002, 0.0180), (b0, 0.0152)], 12, 1.0), CORD) for a0, b0 in ((0.098, 0.112), (-0.112, -0.098), (-0.372, -0.358), (-0.202, -0.19), (0.56, 0.602))]
    for i in range(16): y = 0.60 + 0.24 * r2.random(); t = r2.random() * 6.28; parts += [barnacle(np.array([math.cos(t) * 0.0165, y, math.sin(t) * 0.0165]), (math.cos(t), r2.normal() * 0.2, math.sin(t)), 0.004 + 0.006 * r2.random(), i + 60, 7) + (BARN,)]
    for i in range(20): sx = 1 if r2.random() < 0.5 else -1; y = 0.80 + 0.17 * r2.random() ** 1.5; x = sx * (0.03 + 0.09 * r2.random()); z = 0.010 - 0.02 * (1 - (x / 0.15) ** 2) * sstep(0.76, 0.95, y); sd = 1 if r2.random() < 0.6 else -1; parts += [barnacle(np.array([x, y, z + sd * 0.0022]), (r2.normal() * 0.2, r2.normal() * 0.2, sd), 0.004 + 0.007 * r2.random(), i + 90, 7) + (BARN,)]
    def paint(G, put):
        p, mid, ao, e, n = G['p'], G['mid'], G['ao'], G['e'], G['n']; s = mid == WOOD; q = p[s]; cross = q[:, 1] < -0.585; al = np.where(cross, q[:, 0], q[:, 1]); an = np.where(cross, np.arctan2(q[:, 2], q[:, 1] + 0.608), np.arctan2(q[:, 2], q[:, 0])) * 0.015; put(s, mats.wood(q, ao[s], e[s] * 0.5, n[s, 1], al, an, 13, 0.55))
        s = mid == STEEL; q = p[s]; w = np.interp(q[:, 1], [0.783, 0.80, 0.90, 1.27, 1.28], [0.118, 0.128, 0.170, 0.118, 0.112]); jg = fbm(q, 45, 5, 88, 0.6) * 0.5; ed = np.maximum(sstep(0.93, 0.965, np.abs(q[:, 0]) / w + jg * 0.06), sstep(1.242, 1.252, q[:, 1] + jg * 0.03)) * (0.55 + 0.45 * sstep(-0.3, 0.2, jg)); cc, rr, mm, h = mats.steel(q, ao[s], np.clip(e[s] + ed * 0.5, 0, 1), n[s, 1], 0.88, 1.5, 81, q[:, 0]); ham = worley(q * [1, 1, 0.2], 55, 5)[0]; earth = sstep(0.45, 0.7, fbm(q, 13, 4, 23) * 0.5 + 0.5 + sstep(0.95, 0.80, q[:, 1]) * 0.2) * (1 - ed); cc = mix(cc, C['mud'] * 0.45, earth * 0.75); mm = mm * (1 - 0.8 * earth); rr = rr + 0.25 * earth; put(s, (mix(cc, C['edge'] * 0.65, ed * 0.65), rr - 0.12 * ed, np.maximum(mm, 0.85 * ed), h + (ham - 0.5) * 0.0007 * (1 - ed) + earth * 0.0003))
        s = mid == IRON; put(s, mats.steel(p[s], ao[s], e[s], n[s, 1], 1.0, 1.6, 91, None, 'iron')); grips(G, put, 0.022); barn_paint(G, put, BARN)
    return build('spade', parts, 2048, 1024, paint)

# ---------------------------------------------------------------- mournblade
def mournblade():
    chips = [(0.41, 0.0022, 0.006), (0.573, 0.0035, 0.008), (0.70, 0.002, 0.005)]; ys = np.unique(np.concatenate([stations(0.12, 0.93, 30, chips), [0.945, 0.957, 0.967, 0.974, 0.98]])); t = (ys - 0.12) / 0.86; w = 0.0165 - 0.0042 * t; tp = np.clip((0.98 - ys) / 0.075, 0, 1) ** 0.55; cx = 0.012 * np.sin(t * 3.0) - 0.055 * np.maximum(t, 0) ** 2.1; wp = np.maximum(w * tp - notch(ys, chips), 0.0006); wm = np.maximum(w * np.clip((0.98 - ys) / 0.02, 0, 1) ** 0.6, 0.0006); th = (0.0058 - 0.0026 * t) * (0.4 + 0.6 * tp); parts = [L(blade(ys, wp, wm, th, [(1, 0.07), (0.45, 0.62), (0.02, 0.98), (-0.2, 0.8), (-0.62, 0.8), (-0.82, 1.0), (-1, 0.72)], cx), STEEL)]
    parts += [L(blade(np.array([0.106, 0.109, 0.132, 0.136]), [0.0165, 0.0178, 0.0172, 0.0160], [0.0165, 0.0178, 0.0172, 0.0160], [0.0086, 0.0098, 0.0092, 0.0070], [(1, 0.4), (0.8, 1), (-0.8, 1), (-1, 0.4)]), BRONZE)]
    # guard: a thin crescent, horns toward the blade
    x = np.linspace(-1, 1, 13); P = np.stack([x * 0.060, 0.104 + 0.026 * np.abs(x) ** 2.6, 0 * x], 1); parts += [L(bar(P, [(0.0032 + 0.0030 * (1 - abs(q)), 0.0035 + 0.0125 * (1 - abs(q) ** 1.5)) for q in x], 0.45), IRON)]
    sw = lambda y: -0.010 * sstep(-0.03, -0.17, y); parts += [L(grip([(-0.155, 0.0132), (-0.12, 0.0138), (-0.06, 0.0142), (0, 0.0144), (0.05, 0.0143), (0.098, 0.0136)], 14, 0.9, sw), LEATHER, False, False), L(grip([(-0.162, 0.0110), (-0.160, 0.0150), (-0.150, 0.0152), (-0.148, 0.0134)], 14, 0.92, sw), BRONZE), L(grip([(0.090, 0.0136), (0.092, 0.0154), (0.099, 0.0154), (0.101, 0.0140)], 14, 0.92, sw), BRONZE)]
    parts += [L(np.array([[(-0.010 + r * math.cos(q), y, -r * 0.8 * math.sin(q)) for q in np.arange(12) / 12 * 2 * math.pi] for y, r in ((-0.158, 0.009), (-0.162, 0.0135), (-0.168, 0.0152), (-0.176, 0.0140), (-0.183, 0.0095), (-0.187, 0.004))]), BRONZE)]
    def paint(G, put):
        p, mid, ao, e, n = G['p'], G['mid'], G['ao'], G['e'], G['n']; s = mid == STEEL; q = p[s]; t = (q[:, 1] - 0.12) / 0.86; c0 = np.interp(q[:, 1], ys, cx); x = (q[:, 0] - c0) / (0.0165 - 0.0042 * t); ed = sstep(0.42, 0.55, x); cc, rr, mm, h = mats.steel(q, ao[s], np.clip(e[s] * 0.8 + sstep(0.93, 0.99, x) * 0.6, 0, 1), n[s, 1], 0.55, 0.8, 101, q[:, 1]); lam = np.sin(q[:, 0] * 2600 + 9 * fbm(q * [3, 0.5, 1], 26, 3, 5) + q[:, 1] * 40) * (1 - ed); cc = mix(cc, C['oxide'], 0.35 * (1 - ed) + 0.18 * lam); cc = mix(cc, C['edge'] * 0.85, ed * 0.6); put(s, (cc, rr - 0.12 * ed, np.maximum(mm, ed), h + lam * 0.00002)); s = mid == IRON; put(s, mats.steel(p[s], ao[s], e[s], n[s, 1], 0.9, 1, 111, None, 'iron')); s = mid == BRONZE; put(s, mats.verdigris(p[s], ao[s], e[s], n[s, 1], 14, 0.55)); s = mid == LEATHER; q = p[s]; ang = np.arctan2(-q[:, 2], q[:, 0] - sw(q[:, 1])); h1, k1, _ = wrap_h(q[:, 1], ang, 0.014, 0.017, 1); h2, k2, _ = wrap_h(q[:, 1], ang, 0.014, 0.017, -1); hh = np.maximum(h1 * (np.abs(k1 - 0.5) < 0.33), h2 * (np.abs(k2 - 0.5) < 0.33) * 0.8); cc, rr, mm, h = mats.cloth(q, ao[s], e[s], n[s, 1], C['black'] * 1.4, C['wool'] * 0.9, 7, ang * 0.014, q[:, 1], 0.0009); put(s, (cc * (0.35 + 0.65 * hh)[:, None], rr - 0.15, mm, h + hh * 0.0013))
    return build('mournblade', parts, 2048, 512, paint)

# ---------------------------------------------------------------- flask of Chrism. Grip frame: origin = centre of the LEFT fist, +Y toward the mouth, +X toward the knuckles
def flask():
    parts = [L(lath([(-0.052, 0.006), (-0.0515, 0.0125), (-0.049, 0.0168), (-0.040, 0.0196), (-0.022, 0.0205), (-0.004, 0.0196), (0.010, 0.0165), (0.020, 0.0122), (0.028, 0.0096), (0.040, 0.0088)], 18), GLASS, True, False)]
    for y, r, h in ((-0.047, 0.0190, 0.0030), (-0.012, 0.0213, 0.0024), (0.024, 0.0122, 0.0030)): parts += [L(lath([(y - h, r - 0.002), (y - h, r + 0.0006), (y - h * 0.3, r + 0.0018), (y + h * 0.3, r + 0.0018), (y + h, r + 0.0006), (y + h, r - 0.002)], 18), PEWTER)]
    for k in range(4): a = k * math.pi / 2 + 0.4; c, s = math.cos(a), math.sin(a); P = [(c * r, y, s * r) for y, r in ((-0.050, 0.0155), (-0.047, 0.0192), (-0.036, 0.0210), (-0.020, 0.0216), (-0.004, 0.0207), (0.010, 0.0178), (0.021, 0.0135))]; parts += [L(tube_l(P, 0.0019, 6), PEWTER)]
    parts += [L(lath([(0.036, 0.0092), (0.0365, 0.0112), (0.041, 0.0118), (0.0435, 0.0108), (0.045, 0.0120), (0.049, 0.0124), (0.053, 0.0110), (0.0535, 0.0072), (0.056, 0.0048), (0.0595, 0.0062), (0.063, 0.0058), (0.066, 0.0030)], 16), PEWTER), L(lath([(-0.0575, 0.004), (-0.057, 0.0125), (-0.0545, 0.0158), (-0.0515, 0.0165), (-0.0495, 0.0150)], 18), PEWTER)]
    def paint(G, put):
        p, mid, ao, e, n = G['p'], G['mid'], G['ao'], G['e'], G['n']; s = mid == GLASS; q = p[s]; lvl = sstep(-0.002, -0.006, q[:, 1] + 0.0015 * np.sin(np.arctan2(q[:, 2], q[:, 0]) * 2)); k = int(s.sum()); bub = worley(q, 420, 3); b = sstep(0.22, 0.1, bub[0]) * (bub[2] < 0.12); cc = mix(np.tile(srgb('#4d5a54'), (k, 1)), srgb('#d8cfa6') * 0.85, lvl * (0.75 + 0.25 * fbm(q, 90, 2, 1))); cc = mix(cc, srgb('#eee6c4'), b * 0.6); put(s, (cc, np.full(k, 0.12), np.zeros(k), fbm(q, 120, 2, 3) * 0.0002)); s = mid == PEWTER; c, r, m, h = mats.steel(p[s], ao[s], e[s], n[s, 1], 0.45, 0.5, 121, None, 'pewter'); put(s, (c, r, m, h))
    return build('flask', parts, 512, 512, paint)
if __name__ == '__main__':
    for k in (sys.argv[1:] or ['sword', 'greatsword', 'pike', 'spade', 'mournblade', 'flask']): globals()[k]()
