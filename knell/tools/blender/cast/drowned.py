import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from suit import *; from shapes import *; from props import *
# The Drowned: three parishioners who stayed under. 0 withered, bare face and weed for hair; 1 sacked and roped; 2 bloated, netted, shell-grown.
SHIRT, SKIN, SLV, X, LEGS, X, SHOE, X, RAG, SACK, HEAD, BARN, KELP, ROPE, EYE, NAIL, NET, TEETH = range(1, 19)
V_ = int(sys.argv[1]) if len(sys.argv) > 1 else 0
s = Suit(f'drowned{V_}'); s.dens = {HEAD: 1.8, SKIN: 1.1, SACK: 1.3, SHOE: .8, BARN: .8, NET: .8}; fem = V_ == 1; X_ = 'Female' if fem else 'Male'; q_ = np.random.default_rng(40 + V_)
body = s.part(f'{X_}_Peasant_Body', SHIRT, None, 2400, grow=0.012 if V_ == 2 else 0); arms = s.part(f'{X_}_Peasant_Arms', SLV, None, 3300); m = get_mat(arms); set_mat(arms, np.where(m == SLV + 1, SKIN, SLV)); legs = s.part(f'{X_}_Peasant_Legs', LEGS, None, 1000); s.part(f'{X_}_Peasant_Feet', SHOE, None, 1500)
if V_ == 2:  # bloat: belly, chest and thighs swell
    for o in (body, legs, arms): v = verts(o); n = vnormals(o); k = .055 * np.exp(-((v[:, 2] - 1.10) / .17) ** 2) * (np.abs(v[:, 0]) < .24) * np.clip(-n[:, 1] + .45, 0, 1) + .016 * np.exp(-((v[:, 2] - .86) / .16) ** 2); set_verts(o, v + n * k[:, None])
if V_ == 0:  # wasted: ribs under the shirt
    v = verts(body); set_verts(body, v * [1, 1, 1] - vnormals(body) * (.014 * np.exp(-((v[:, 2] - 1.12) / .10) ** 2))[:, None])
tor = s.torso(); tr = bvh([body, legs, tor]); all_t = bvh(s.body); arm_t = bvh([arms])
# claws: long hands with split nails
W = weight_matrix(arms, BONES); v = verts(arms)
for sd in 'lr':
    h_ = jp(f'hand_{sd}'); d = jp(f'middle_01_{sd}') - h_; d /= np.linalg.norm(d); k = sum(W[:, BI[f'{f}_0{i}_{sd}']] for f in ('index', 'middle', 'ring', 'pinky', 'thumb') for i in (1, 2, 3)); kk = np.clip((v - h_) @ d - .02, 0, 1); v = v + d * (kk * .16 * np.clip(k + .3, 0, 1))[:, None] * (W[:, BI[f'hand_{sd}']] + k > .5)[:, None]
for sd in 'lr':  # wither the fingers toward their bones
    for f in ('index', 'middle', 'ring', 'pinky', 'thumb'):
        for i in (1, 2, 3):
            b0, b1 = jp(f'{f}_0{i}_{sd}'), jp(f'{f}_0{min(i + 1, 3)}_{sd}'); b1 = b1 if i < 3 else b0 + (b0 - jp(f'{f}_02_{sd}')); d = (b1 - b0) / np.linalg.norm(b1 - b0); w_ = W[:, BI[f'{f}_0{i}_{sd}']][:, None]; r_ = v - b0; ax_ = (r_ @ d)[:, None] * d; v = v - (r_ - ax_) * w_ * (.20 if V_ == 2 else (.30 + .05 * i))
set_verts(arms, v)
for sd in 'lr':
    for f in ('index', 'middle', 'ring', 'pinky', 'thumb'):
        b = BI[f'{f}_03_{sd}']; pts = v[W[:, b] > .6]; j3 = jp(f'{f}_03_{sd}'); d = pts.mean(0) - j3; d /= np.linalg.norm(d); t = (pts - j3) @ d; tip = j3 + d * t.max(); L = .036 + .010 * q_.random(); dn = np.array([0, 0, -1.0]); r = .0060 if f != 'pinky' else .0050; s.mesh(loft(np.array([[tip + d * (L * a_ - .012) + dn * (.0015 * a_ ** 2 * 3) + r * k_ * (np.cos(x) * np.cross(d, dn) + .55 * np.sin(x) * dn) for x in np.arange(6) / 6 * 2 * math.pi] for a_, k_ in ((0, 1.0), (.45, .95), (.8, .6), (1.05, .08))]), True, False, True), NAIL, f'{f}_03_{sd}', 'nail')
s.bust(HEAD); hd_c = np.array([0, .012, 1.705])
def neck(r0=.052, r1=.060): P = np.array([np.stack([-(r0 + (r1 - r0) * v) * (1 + .5 * sstep(.6, 1, v)) * np.sin(a), .028 + .012 * v - (r0 + (r1 - r0) * v) * (1.0 + .4 * sstep(.6, 1, v)) * np.cos(a) * (1 + .10 * np.abs(np.sin(a * 1.5)) * (np.cos(a) > 0)), np.full(20, 1.635 - .165 * v)], 1) for v in np.linspace(0, 1, 8) for a in [np.arange(20) / 20 * 2 * math.pi]]); s.mesh(loft(P, True), HEAD, lambda v: {'head': sstep(1.545, 1.61, v[:, 2]), 'neck_01': (1 - sstep(1.545, 1.61, v[:, 2])) * sstep(1.47, 1.53, v[:, 2]), 'spine_03': 1 - sstep(1.47, 1.53, v[:, 2])}, 'neck')
def head(w, d, jaw, relief, top=.120, bot=-.150, **k): P = head_shell('corpse', hd_c, w, d, top, bot, 44, 46, 1.0, jaw=jaw, relief=relief, ex=2.1, **k); s.mesh(loft(P, True, True, True), HEAD, 'head', 'head', angle=80); return P
def eyes(w=.030, y=-.080, r=.0128):
    for x in (-1, 1): s.mesh(loft(blob(hd_c + [x * w, y, -.001], (r, r, r), 10, 7), True, True, True), EYE, 'head', 'eye')
def teeth():
    for up, z0 in ((1, -.071), (-1, -.106)):
        for i in range(-4, 5):
            if q_.random() < .22: continue
            x = i * .0052; y = -.080 + 14 * x * x + (0.004 if up < 0 else 0); s.mesh(loft(np.array([[(x + a_ * .0024, y + b_ * .0018, hd_c[2] + z0 - up * h_ * (.0085 + .003 * q_.random())) for a_, b_ in ((1, 1), (-1, 1), (-1, -1), (1, -1))] for h_ in (0, 1)]), True, True, True), TEETH, 'head', 'tooth')
def barnacles(spots, spread, n, r=(.006, .016), tree=None, seed=0, w=None):
    q = np.random.default_rng(seed)
    for c, d in spots:
        for i in range(n):
            a = np.asarray(d, float) + q.normal(size=3) * spread; a /= np.linalg.norm(a); cc = np.asarray(c, float); h = (tree or all_t).ray_cast(Vector(cc + a * .5), Vector(-a), .5)
            if h[0] is None: continue
            rr = r[0] + (r[1] - r[0]) * q.random() ** 2; s.mesh(barnacle(np.array(h[0]), np.array(h[1]), rr, seed * 100 + i, 7), BARN, w, 'barn')
def kelp(P, w, seed, wt=None, n=10):
    """strap of weed lying along P, crinkled edges"""
    P = np.asarray(P, float); t = np.linspace(0, 1, len(P)); tt = np.linspace(0, 1, n); P = np.stack([np.interp(tt, t, P[:, k]) for k in range(3)], 1); T = np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1)[:, None]; N_ = P - np.array([0, .03, 0]) * [1, 1, 0] - P * [0, 0, 1]; N_ /= np.linalg.norm(N_, axis=1)[:, None] + 1e-6; U = np.cross(T, N_); U /= np.linalg.norm(U, axis=1)[:, None]; q = np.random.default_rng(seed); wd = w * np.sin(np.clip(tt * 1.1 + .12, 0, 1) * math.pi) ** .5 + .003; R = np.stack([P + U * (wd * k)[:, None] + N_ * (.004 * np.sin(tt * 26 + ph + q.random() * 6) * abs(k) * 1.5)[:, None] for k, ph in ((-.5, 0), (-.2, 2), (.2, 4), (.5, 1))], 1); o = s.mesh(loft(R, False), KELP, wt, 'kelp', angle=80, fix=False); hem(o, np.repeat(tt, 4) * .5, np.tile([.0, .3, .3, 0], n) * w + .001); return o
rags = dict(amp=.012, carry=.55)
if V_ == 0:
    head(.069, .090, .60, 1.15); eyes(.031, -.053, .0125); teeth(); neck(.044, .054)
    for i in range(26):
        a = math.pi + (i / 25 - .5) * 4.7 + q_.normal() * .05; rr = np.array([.071, .092]); L = .16 + .20 * q_.random() * (abs(a - math.pi) < 1.6) + .05; P = []
        for t in np.linspace(0, 1, 9): el = 1.35 - t * 2.4; ce = max(math.cos(el), 0) if el > 0 else 1; z = 1.725 + .108 * math.sin(max(el, 0)) - (max(-el, 0) / 1.05) * L; k = 1.05 + .10 * max(-el, 0); P.append([-math.sin(a) * rr[0] * ce * k, .012 - math.cos(a) * rr[1] * ce * k, z])
        kelp(P, .024 + .014 * q_.random(), i, lambda v: {'head': sstep(1.50, 1.60, v[:, 2]), 'spine_03': 1 - sstep(1.50, 1.60, v[:, 2])}, 9)
    barnacles([((0, .03, 1.44), (-1.1, .3, .7)), ((0, .03, 1.38), (-.4, 1, .3))], .35, 12, seed=3); barnacles([((0, .012, 1.72), (-.8, -.35, .35))], .22, 7, (.004, .009), bvh([o for o in s.objs if o.name.startswith('head')]), 5, 'head')
    s.panel(tr, 'rag_f', np.linspace(.13, -.05, 6), True, 1.00, .42, RAG, seed=1, **rags); s.panel(tr, 'rag_b', np.linspace(-.14, .10, 6), False, 1.00, .52, RAG, seed=2, **rags)
if V_ == 1:
    kz = [(0, .010, .012, .128), (.08, .050, .058, .124), (.2, .080, .094, .092), (.4, .096, .112, .02), (.6, .094, .106, -.05), (.78, .076, .080, -.115), (.86, .058, .062, -.150), (.93, .070, .072, -.175), (1, .092, .088, -.205)]; a = np.arange(40) / 40 * 2 * math.pi; P = []
    for v in np.linspace(0, 1, 38): w, d, z = catmull(kz, v); f = 1 + (.05 * sstep(.45, .85, v) + .012) * np.sin(a * 9 + 2 * np.sin(a * 2)) + .03 * np.sin(a * 4 + v * 9); y = .014 - d * np.cos(a) * f; fr = np.clip(np.cos(a), 0, 1) ** 1.5; x = -w * np.sin(a) * f; y = y + fr * (.016 * (G2(np.abs(x), z, .030, .002, .017, .013)) + .026 * G2(np.abs(x), z, 0, -.075, .022, .022) - .010 * G2(np.abs(x), z, 0, -.028, .012, .02)); P.append(np.stack([x, y, 1.705 + z + .004 * np.sin(a * 5 + v * 20) * v], 1))
    P = np.array(P); o = s.mesh(loft(P, True, True), SACK, lambda v: {'head': sstep(1.50, 1.57, v[:, 2]), 'neck_01': 1 - sstep(1.50, 1.57, v[:, 2])}, 'sack', angle=80); hem(o, np.tile(a, 38) * .08, np.append(np.repeat(np.linspace(1, 0, 38), 40), [])[:len(o.data.vertices)] * .33)
    for k in range(3): s.mesh(tube([(-(.063 + .002 * k) * math.sin(t), .014 - (.067 + .002 * k) * math.cos(t), 1.553 + .011 * k + .004 * math.sin(t * 2 + k)) for t in np.linspace(0, 2 * math.pi, 25)], .0058, 6, cap=False), ROPE, {'head': .5, 'neck_01': .5}, 'rope')
    rp = np.array([(.03, -.075, 1.55), (.038, -.150, 1.46), (.04, -.165, 1.36), (.04, -.165, 1.26), (.04, -.16, 1.17)]); s.chain('noose', rp, [0, .06, .5, 1, 1], gravity=9.8, carry=.7, drag=.2, damp=1.5, bend=.3, skinT=.004, caps=[{'a': 'spine_03', 'r': .105, 'r2': .105, 'oa': [.05, 0, .0], 'ob': [-.05, 0, .0]}, {'a': 'spine_01', 'b': 'spine_03', 'r': .11, 'r2': .11}]); s.cord(tube(np.array([rp[0] + (rp[1] - rp[0]) * t for t in np.linspace(0, 1, 4)][:-1] + [rp[1] + (rp[-1] - rp[1]) * t for t in np.linspace(0, 1, 10)]), .0075, 6), ROPE, 'noose', rp)
    neck(.046, .054); barnacles([((0, .03, 1.40), (1.1, .3, .6))], .4, 14, seed=7); barnacles([((0, .014, 1.70), (.7, -.5, .6))], .3, 6, (.004, .010), bvh([o for o in s.objs if o.name.startswith('sack')]), 6, 'head')
    s.panel(tr, 'rag_f', np.linspace(.15, -.15, 8), True, 1.02, .62, RAG, seed=3, cols=7, rows=7, flare=.10, **rags); s.panel(tr, 'rag_b', np.linspace(-.16, .16, 8), False, 1.02, .66, RAG, seed=4, cols=7, rows=7, flare=.10, **rags)
if V_ == 2:
    head(.088, .104, .92, .85, bot=-.140); eyes(.032, -.074, .0125); neck(.070, .082); hb = bvh([o for o in s.objs if o.name.startswith('head')])
    barnacles([((0, .012, 1.70), (.75, -.75, .25)), ((0, .012, 1.70), (.9, -.1, .5))], .30, 14, (.006, .017), hb, 9, 'head'); barnacles([((0, .03, 1.42), (1, .1, .7)), ((0, .03, 1.30), (.3, 1, .5)), ((0, .03, 1.42), (-1, .4, .6))], .38, 13, (.007, .020), seed=10)
    # net thrown over head and shoulders
    P = []; a = np.arange(35) / 34 * 2 * math.pi
    for v in np.linspace(0, 1, 23): el = .5 * math.pi * (1 - 2.2 * v) if v < .45 else 0; w, d, z = catmull([(0, .012, .012, .128), (.12, .062, .072, .110), (.28, .096, .112, .04), (.45, .100, .114, -.06), (.58, .125, .120, -.135), (.75, .205, .150, -.20), (.9, .235, .170, -.30), (1, .245, .185, -.40)], v); f = 1 + .03 * sstep(.4, 1, v) * np.sin(a * 8); P.append(np.stack([-w * np.sin(a) * f, .02 - d * np.cos(a) * f, np.full(35, 1.705 + z)], 1))
    P = np.array(P); o = grid_mesh('net', P, NET); r, c = attr_rc(o); hem(o, c / 34 * 1.35, (22 - r) / 22 * .72); W = transfer(o, s.src, 4); k = sstep(1.52, 1.60, verts(o)[:, 2])[:, None]; W = W * (1 - k); W[:, BI['head']] += k[:, 0]; s.add(o, W, angle=80)
    s.panel(tr, 'rag_f', np.linspace(.15, -.12, 7), True, .98, .40, RAG, seed=5, cols=6, off=.02, **rags); s.panel(tr, 'rag_b', np.linspace(-.17, .17, 7), False, 1.0, .46, RAG, seed=6, cols=6, **rags)
# weed over the shoulders and hanging from the arms
for i in range(5 if V_ else 6):
    x = -.17 + .34 * q_.random(); P = []; f = q_.random() < .5
    for t in np.linspace(-.25 if not f else -.1, 1, 9): y = (-.30 if f else .30) * t + .02; c = np.array([x + .03 * t, .03, 1.52 - max(t, 0) * (.28 + .1 * q_.random()) - .35 * max(t, 0)]); d = np.array([x * .4, (-1 if f else 1) * np.clip(t * 2.2, -1, 1), 1.0 - np.clip(t * 1.3, 0, 1)]); r = outer(tr, c * [1, 1, 1] - [0, 0, .12], d, .5); r = r if r else .15; P.append(c - [0, 0, .12] + d / np.linalg.norm(d) * (r + .006))
    kelp(P, .030 + .015 * q_.random(), 60 + i, None, 12)
s.mesh(band(ring_on(tr, [0, .03, 1.02], [.05 * (V_ - 1), .04, 1], .008, 36), [0, 0, 1], .022, .010), ROPE, None, 'belt', 3)
def paint(G, put):
    p, mid, ao, e, n, h, uv = (G[k] for k in ('p', 'mid', 'ao', 'e', 'n', 'h', 'uv')); on = lambda *k: np.isin(mid, k); G['salt'][on(KELP, HEAD, SKIN, EYE, NAIL, TEETH)] = .12; A = lambda q: (p[q], ao[q], e[q], n[q][:, 2]); cA, cB = [(C['wool2'] * .55, C['linen2'] * .8), (C['linen2'] * .45, C['linen'] * .55), (C['wool'] * .9, C['mud'] * 1.1)][V_]; sd = 50 + V_ * 10
    def rot(q, a, b, k): c_, r_, m_, h_2 = mats.cloth(*A(q), a, b, k, uv[q][:, 0], uv[q][:, 1], .0048, .8); g_ = sstep(.45, .75, fbm(p[q] * [1, 1, .55], 9, 5, k + 1, .6) * .5 + .5); c_ = mix(c_, C['kelp'] * .8, g_ * .65); return c_, r_ * (1 - .3 * g_), m_, h_2
    q = on(SHIRT, SHIRT + 1, SLV); c_, r_, m_, h_2 = rot(q, cA, cB, sd); hol = sstep(.70, .735, fbm(p[q], 15, 4, sd + 5, .6) * .5 + .5); cs, rs, ms, hs = mats.skin(p[q], ao[q], e[q], sd + 6, .7); rim = sstep(.66, .70, fbm(p[q], 15, 4, sd + 5, .6) * .5 + .5) * (1 - hol); c_ = mix(c_ * (1 - .5 * rim)[:, None], cs * .8, hol); put(q, (c_, mix(r_, rs, hol), m_, h_2 - hol * .0015 + rim * .0008)); q = on(LEGS, LEGS + 1); put(q, rot(q, C['black'], C['mud'] * .9, sd + 2)); q = on(SHOE, SHOE + 1); put(q, mats.leather(*A(q), sd + 3, .6))
    q = on(SKIN, HEAD); c_, r_, m_, h_2 = mats.skin(p[q], ao[q], e[q], sd + 4, .5 + .3 * (V_ == 2)); f = p[q] - hd_c; x, z = np.abs(f[:, 0]), f[:, 2]; hd_ = (mid[q] == HEAD) & (z > -.17) & (f[:, 1] < .0); so = np.clip(1.35 * G2(x, z, .032, -.002, .021, .017), 0, 1) * hd_; mo = np.clip(1.6 * G2(x, z, 0, -.088, .021, .022), 0, 1) * hd_; c_ = mix(c_, C['skin2'] * .16, so * .85); c_ = mix(c_, np.array([.006, .005, .0055]), sstep(.62, .95, mo)); lip = np.clip(1 - np.abs(mo - .62) / .2, 0, 1) * hd_; c_ = mix(c_, C['skin2'] * .3, lip * .6); k = sstep(.5, 0, ao[q]); put(q, (c_ * (1 - .4 * k)[:, None], r_, m_, h_2))
    q = on(EYE); f = p[q]; sc = np.abs(np.abs(f[:, 0]) - .0315); z = f[:, 2] - hd_c[2]; k = sstep(.0045, .003, np.hypot(sc, z)); put(q, (mix(C['bone'] * .75, C['skin2'] * .5, k), np.full(q.sum(), .12), np.zeros(q.sum()), np.zeros(q.sum()))); q = on(NAIL, TEETH); put(q, (mix(C['bone2'] * .5, C['tar'], sstep(.35, .75, fbm(p[q], 120, 3, 3) * .5 + .6)), np.full(q.sum(), .4), np.zeros(q.sum()), np.zeros(q.sum())))
    q = on(RAG); put(q, rot(q, cA * .8, cB * .9, sd + 7), mats.rag(h[q], p[q], .13, sd, .8)); q = on(SACK); c_, r_, m_, h_2 = mats.linen(p[q], uv[q], ao[q], e[q], sd + 8, .55, .8, .0052); f = p[q] - [0, .014, 1.705]; x, z = np.abs(f[:, 0]), f[:, 2]; fr = f[:, 1] < -.03; st = np.clip(1.5 * G2(x, z + .3 * x, .030, .012, .017, .014), 0, 1) * fr; rn = np.exp(-((x - .030) / .009) ** 2) * sstep(.0, -.02, z) * sstep(-.13, -.03, z) * fr; mo = np.clip(1.5 * G2(x, z, 0, -.075, .022, .020), 0, 1) * fr; c_ = mix(c_, C['tar'] * 1.5, np.clip(st * 1.3 + rn * .8 + mo * 1.2, 0, 1)); put(q, (c_, r_, m_, h_2))
    q = on(ROPE); tw = np.sin((uv[q][:, 0] + uv[q][:, 1]) * math.pi / .0055); put(q, (mix(C['linen2'] * .25, C['linen2'] * .9, tw * .5 + .5), np.full(q.sum(), .85), np.zeros(q.sum()), tw * .0009)); q = on(KELP); c_ = mix(C['kelp'] * .45, C['kelp2'] * .42, np.clip(fbm(p[q], 60, 4, 4) * .5 + .45, 0, 1)); hh = h[q]; put(q, (c_, np.full(q.sum(), .46), np.zeros(q.sum()), fbm(p[q], 160, 3, 5) * .0012), np.clip((hh[:, 1] - .005 * (noise(np.stack([hh[:, 0] * 1, hh[:, 0] * 0, hh[:, 0] * 0], 1), 130, 3) * .5 + .3)) / .0015 + .5, 0, 1))
    q = on(NET); x, y = h[q][:, 0], h[q][:, 1]; u_, v_ = (x + y) / .052, (x - y) / .052; d = np.minimum(np.abs(u_ - np.rint(u_)), np.abs(v_ - np.rint(v_))) * .052 * .72; kn = np.hypot(u_ - np.rint(u_), v_ - np.rint(v_)) * .052; al = np.maximum(sstep(.0050, .0034, d), sstep(.0085, .006, kn)); put(q, (mix(C['linen2'] * .3, C['linen2'] * .75, fbm(p[q], 90, 3, 6) * .5 + .5), np.full(q.sum(), .8), np.zeros(q.sum()), (.005 - d).clip(0) * .3), al)
    barn_paint(G, put, BARN)
s.build(paint, 2048, 1024, double=(RAG, KELP, NET), salt=.28, wet=.75)
