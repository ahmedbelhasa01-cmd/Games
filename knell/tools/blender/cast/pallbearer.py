import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from suit import *; from shapes import *; from props import *
# The Pallbearer: coffin-iron from collar to shin, a lychgate for a helm, and the lid still on the back.
UNDER, HAND, MAILA, X, LEGS, X, BOOT, X, PLATE, ROOF, FACE, LID, BAND, CHAIN, CLOTH, STRAP, BARN, HEADM, RIVET = range(1, 20)
s = Suit('pallbearer', {'upperarm_l': 1.24, 'upperarm_r': 1.24, 'clavicle_l': 1.10, 'clavicle_r': 1.10, 'neck_01': .92}); s.dens = {FACE: 1.8, LID: .9, HEADM: .3, UNDER: .6, LEGS: .7, HAND: 1.1}
body = s.part('Male_Ranger_Body', UNDER, lambda c: ~((np.abs(c[:, 0]) > .23) & (c[:, 2] > 1.42)) & (c[:, 2] < 1.07), 1500, grow=.02); arms = s.part('Male_Ranger_Arms', MAILA, None, 3400, grow=.008); set_mat(arms, np.where(get_mat(arms) == MAILA + 1, HAND, MAILA)); legs = s.part('Male_Ranger_Legs', LEGS, None, 800, grow=.018); s.part('Male_Ranger_Feet_Boots', BOOT, None, 2000, grow=.012)
dz = jp('neck_01')[2] - 1.521; s.coif(HEADM, 260, 1.46 + dz); U = np.array([0, 0, 1.0]); M_ = 44; a = np.arange(M_) / M_ * 2 * math.pi
def sup(w, d, y, z, ex=2.8, keel=0.0, a=a): c, q = np.cos(a), np.sin(a); k = (np.abs(c) ** ex + np.abs(q) ** ex) ** (-1 / ex); return np.stack([-w * q * k, y - d * c * k - keel * np.clip(c, 0, 1) ** 6, np.full(len(a), z)], 1)
def rivets(P, idx, r=.0062, w=None, mat=RIVET):
    for q in idx: s.mesh(loft(blob(q, (r, r, r), 6, 3), True, True, True), mat, w, 'rivet')
solid = lambda P, th, mat, w, closed=False, angle=35, inner=True: s.plate(P, th, mat, w, closed, inner, angle)
# ---- cuirass of three riveted courses
spine = lambda v: {'spine_03': sstep(1.18, 1.32, v[:, 2]), 'spine_01': 1 - sstep(1.04, 1.16, v[:, 2]), 'spine_02': sstep(1.04, 1.16, v[:, 2]) * (1 - sstep(1.18, 1.32, v[:, 2]))}
for z0, z1, w0, w1, d0, d1, g0 in ((1.02, 1.17, .222, .205, .178, .168, .010), (1.155, 1.33, .212, .246, .176, .196, .006), (1.315, 1.475, .252, .212, .200, .158, .0)):
    P = np.array([sup(w0 + (w1 - w0) * v + g0 * (1 - v) ** 3 + .010 * math.sin(math.pi * v), d0 + (d1 - d0) * v + g0 * (1 - v) ** 3 + .010 * math.sin(math.pi * v), .022, z0 + (z1 - z0) * v, 2.7, .018) for v in np.linspace(0, 1, 7)]); solid(P[::-1], .007, PLATE, spine, True, inner=False); rivets(P, [P[1, i] * 1.0 for i in range(1, M_, 4)], w=spine)
P = np.array([sup(.128 + .055 * v ** 1.6, .122 + .045 * v ** 1.6, .030, 1.458 + dz * .6 + .098 * v, 2.3, .012) for v in np.linspace(0, 1, 6)]); solid(P[::-1], .007, PLATE, 'spine_03', True)
# ---- tassets, greaves, cops, vambraces
for sd, x in (('l', 1), ('r', -1)):
    for k, (o_, ar) in enumerate((((.30 * x, -1, 0), 62), ((1 * x, -.15, 0), 74), ((.55 * x, .9, 0), 62))):
        for j in range(2): q = bent_plate((.085 * x, .03, 1.045 - .135 * j), -U, o_, .150 + .018 * j, .168 + .026 * j, .155, ar, 4, 7, .006, .006); solid(q, .006, PLATE, {'pelvis': .72 - .22 * j, f'thigh_{sd}': .28 + .22 * j}); rivets(q, [q[0, 1], q[0, 5]], .0055, {'pelvis': .72 - .22 * j, f'thigh_{sd}': .28 + .22 * j})
    kn, an = jp(f'calf_{sd}'), jp(f'foot_{sd}'); ax = (an - kn) / np.linalg.norm(an - kn); q = bent_plate(kn + ax * .06, ax, (.12 * x, -1, 0), .088, .070, .295, 170, 7, 9, .006, .012, lambda t: -.02 * math.cos(math.radians(t))); q[:, 4] += np.array([0, -.010, 0]); solid(q, .006, PLATE, f'calf_{sd}'); q = bent_plate(kn - ax * .075, ax, (.10 * x, -1, 0), .080, .078, .150, 150, 6, 7, .030, 0); q[:, 3] += np.array([0, -.014, 0]); solid(q, .006, PLATE, {f'calf_{sd}': .55, f'thigh_{sd}': .45}); q = bent_plate(jp(f'thigh_{sd}') + (kn - jp(f'thigh_{sd}')) * .52, ax, (.25 * x, -1, 0), .108, .094, .16, 150, 4, 7, .008, 0); solid(q, .006, PLATE, f'thigh_{sd}')
    el, wr = jp(f'lowerarm_{sd}'), jp(f'hand_{sd}'); ax = (wr - el) / np.linalg.norm(wr - el); q = bent_plate(el + ax * .045, ax, (.8 * x, -.3, .3), .066, .049, .185, 250, 5, 11, .004, .010); solid(q, .005, PLATE, f'lowerarm_{sd}')
    # shoulder: a coffin foot-end, folded from flat sheet, over two lames
    sh = jp(f'upperarm_{sd}'); ua = (el - sh) / np.linalg.norm(el - sh); out = np.array([.72 * x, 0, .70]); wt = lambda w: {f'upperarm_{sd}': w, f'clavicle_{sd}': 1 - w}
    for b0, r0, r1, L_, ar, w in ((.085, .112, .106, .085, 205, .85), (.030, .118, .124, .085, 215, .6)): solid(bent_plate(sh + ua * b0, ua, (.9 * x, 0, .42), r0, r1, L_, ar, 4, 9, .004, .012), .006, PLATE, wt(w))
    ex = np.array([x, 0, 0.0]); O_ = []; prof = [(-.105, .068, .085), (-.030, .128, .125), (.055, .118, .148), (.125, .060, .140), (.150, -.030, .125)]  # x out, z up, half depth
    for px, pz, hd_ in prof: O_.append([sh + ex * px + U * (pz + zz) + np.array([0, yy * hd_, 0]) for yy, zz in ((-1.0, -.075), (-.92, -.030), (-.55, .004), (0, .022), (.55, .004), (.92, -.030), (1.0, -.075))])
    q = np.array(O_); q = np.stack([[np.interp(t, range(5), q[:, j, k]) for k in range(3)] for t in np.linspace(0, 4, 9) for j in range(7)]).reshape(9, 7, 3); solid(q, .009, PLATE, wt(.35), angle=22); rivets(q, [q[i, j] for i in (1, 4, 7) for j in (1, 5)], .008, wt(.35))
# ---- helm: a lychgate. Box body, gabled roof, coffin-shaped door with a cross slit
hc = np.array([0, .012, 1.700 + dz]); b = np.arange(32) / 32 * 2 * math.pi; P = np.array([hc + sup(w, d, 0, z, 5.0, .010, b) for z, w, d in ((-.165, .118, .128), (-.150, .112, .122), (-.05, .104, .118), (.05, .102, .116), (.105, .101, .115))]); solid(P[::-1], .006, PLATE, 'head', True, 30)
door = np.array([(-.048, -.128), (-.076, .005), (-.042, .094), (.042, .094), (.076, .005), (.048, -.128)]); yd = lambda x, z: hc[1] - .133 - .010 * (1 - abs(x) / .08); rg = lambda k, dy: np.array([(x * k, yd(x * k, z) + dy, hc[2] + (z + .017) * k - .017) for x, z in door]); s.mesh(loft(np.array([rg(1.0, .02), rg(1.0, 0), rg(.93, -.006), rg(.86, -.003)]), True, False, True), FACE, 'head', 'door', angle=25)
rz, ez, ov = .250, .070, .172
for x in (1, -1):
    for k in range(4):  # overlapping iron slates
        t0, t1 = k / 4, (k + 1) / 4 + .05; A = lambda t, y, up: hc + np.array([x * (.004 + ov * t ** .92), y, rz + (ez - rz) * t + up]); q = np.array([[A(t0 if v == 0 else t1, y, .010 + .008 * v + .003 * math.sin(y * 60 + k * 2 + x)) for y in np.linspace(-.172 + .004 * k, .150, 8)] for v in (0, 1)]); solid(q, .007, ROOF, 'head', angle=20)
s.mesh(tube([hc + [0, y, rz + .012 + .010 * abs(y * 5)] for y in np.linspace(-.190, .165, 7)], .014, 6), BAND, 'head', 'ridge', angle=30); [s.mesh(loft(np.array([[hc + [x_ * k, y, zz * k + (1 - k) * .13] for x_, zz in ((-.150, .080), (0, .238), (.150, .080), (.100, .070), (-.100, .070))] for k, y in ((1, y0), (1, y0 + .008))]), True, True, True), ROOF, 'head', 'gable', angle=20) for y0 in (-.150, .118)]
for x in (-1, 1): s.mesh(tube([hc + [x * .086, -.140, .085], hc + [x * .090, -.150, -.02], hc + [x * .070, -.140, -.150]], .010, 6), BAND, 'head', 'post', angle=30)
cr = hc + [0, -.196, rz + .02]; s.mesh(tube([cr, cr + [0, -.012, .035], cr + [0, -.004, .066]], [.010, .007, .002], 6), BAND, 'head', 'finial')
# ---- the lid
tilt = np.array(Matrix.Rotation(math.radians(-7), 3, 'X')); L0 = np.array([0, .300, 1.30]); lid = [(-.150, .70), (-.292, .345), (-.150, -.72), (.150, -.72), (.292, .345), (.150, .70)]; T_ = lambda x, y, z: L0 + tilt @ np.array([x, y, z]); wl = {'spine_03': .85, 'spine_02': .15}
def slab(k, y0, y1, mat, ch=.006): s.mesh(loft(np.array([[T_(x * kk, y, z * kk) for x, z in lid] for kk, y in ((k * .985, y0), (k, y0 + ch), (k, y1 - ch), (k * .985, y1))]), True, True, True), mat, wl, 'lid', angle=25)
slab(1.0, -.022, .012, LID); slab(.90, .010, .034, LID); slab(.62, .030, .050, LID)
for z in (.46, .02, -.42): w = np.interp(z, [-.72, .345, .70], [.150, .292, .150]) + .008; s.mesh(loft(np.array([[T_(x, y, z + dz_) for y, dz_ in ((-.028, -.026), (.060 - .022 * (abs(x) > w * .9), -.026), (.060 - .022 * (abs(x) > w * .9), .026), (-.028, .026))] for x in np.linspace(-w, w, 7)]), True, True, True), BAND, wl, 'band', angle=30); rivets(None, [T_(x, .062, z) for x in (-w * .8, -w * .4, 0, w * .4, w * .8)], .009, wl)
s.mesh(loft(np.array([[T_(x, y, z) for x, y in ((-.020, .048), (.020, .048), (.020, .064), (-.020, .064))] for z in np.linspace(-.35, .36, 5)]), True, True, True), BAND, wl, 'cross'); s.mesh(loft(np.array([[T_(x, y, z) for z, y in ((.18, .048), (.215, .048), (.215, .062), (.18, .062))] for x in np.linspace(-.13, .13, 5)]), True, True, True), BAND, wl, 'cross2')
# ---- chains that carry it
tr = bvh([o for o in s.objs if o.name.startswith(('plate', 'Male', 'body'))])
def links(P, step=.040, w=None, r=.0052, wd=.030, L=.050):
    P = np.asarray(P, float); d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]); n = max(2, int(d[-1] / step)); q = np.stack([np.interp(np.linspace(0, d[-1], n), d, P[:, k]) for k in range(3)], 1); T = np.gradient(q, axis=0)
    for i in range(n): ou = q[i] - np.array([0, .02, q[i][2]]); t = T[i] / np.linalg.norm(T[i]); sdv = np.cross(t, ou); s.mesh(chain_link(q[i], t, sdv * (1 if i % 2 else .25) + ou * (0 if i % 2 else 1), L, wd, r, 4, 7), CHAIN, w, 'link', angle=60)
for x in (1, -1):
    P = []
    for t in np.linspace(0, 1, 26):  # over the shoulder by the neck, across the chest, under the other arm
        c = np.array([x * (.135 - .33 * t), .02, 1.42 - .26 * t]); an = math.pi * (1 - t) if t < 0 else 0; d = np.array([x * (.35 - .85 * t), -1 + 0 * t, max(0, 1.1 - 4.2 * t)]); r = outer(tr, c, d, .7) or .2; P.append(c + d / np.linalg.norm(d) * (r + .014))
    links(np.vstack([T_(x * .17, -.03, .36), P]), w=spine)
bx = np.array([.02, -.235, 1.165]); bp = np.array([bx - [0, .004 * i, .075 * i] for i in range(6)]); s.chain('drop', bp, [0, 1, 1, 1, 1, 1], [body], gravity=9.8, carry=.6, drag=.05, damp=1.2, skinT=.05)
for i in range(9): q = bp[0] + (bp[-1] - bp[0]) * i / 9; s.cord(chain_link(q, [0, 0, 1], [1, 0, 0] if i % 2 else [0, 1, 0], .050, .030, .0052, 4, 7), CHAIN, 'drop', bp)
q = bp[-1] - [0, 0, .03]; s.rigid_cloth(obj_from('lock', *loft(np.array([[q + [x * .030, y * .014, z] for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))] for z in (.026, -.034)]), True, True, True), BAND), 'drop', 5); s.rigid_cloth(obj_from('shackle', *tube([q + [.018 * math.cos(t), 0, .024 + .026 * math.sin(t)] for t in np.linspace(0, math.pi, 8)], .0055, 6), BAND), 'drop', 5)
# ---- shroud rags under the iron
t2 = bvh([body, legs, s.torso()]); s.panel(t2, 'rag_f', np.linspace(.12, -.12, 8), True, 1.02, .66, CLOTH, seed=1, cols=6, rows=6, off=.02, flare=.06, skinT=.03); s.panel(t2, 'rag_b', np.linspace(-.20, .20, 8), False, 1.03, .78, CLOTH, seed=2, cols=7, rows=7, off=.045, flare=.10, amp=.014, skinT=.03)
q_ = np.random.default_rng(5); tb = bvh([o for o in s.objs if o.name.startswith(('plate', 'lid'))])
for (c, d), n in ((((-.25, .03, 1.50), (-.6, .1, .8)), 9), (((0, .3, .9), (.3, 1, 0)), 12), (((.1, .3, 1.75), (.2, 1, .1)), 8), (((0, .02, 1.2), (.7, -.7, 0)), 6)):
    for i in range(n):
        e = np.asarray(d, float) + q_.normal(size=3) * .38; e /= np.linalg.norm(e); h = tb.ray_cast(Vector(np.asarray(c) + e * .5), Vector(-e), .6)
        if h[0] is not None: f_ = transfer(obj_from('_t', [h[0][:]] * 3, [(0, 1, 2)]), [o for o in s.objs if o.name.startswith(('plate', 'lid'))]) if False else None; s.mesh(barnacle(np.array(h[0]), np.array(h[1]), .008 + .014 * q_.random() ** 2, i + int(c[2] * 100), 6), BARN, wl if c[1] > .2 else (spine if c[2] < 1.3 else {'clavicle_r': .65, 'upperarm_r': .35}), 'barn')
def paint(G, put):
    p, mid, ao, e, n, h, uv = (G[k] for k in ('p', 'mid', 'ao', 'e', 'n', 'h', 'uv')); on = lambda *k: np.isin(mid, k); A = lambda q: (p[q], ao[q], e[q], n[q][:, 2])
    q = on(UNDER, UNDER + 1, STRAP, BOOT, BOOT + 1); put(q, mats.leather(*A(q), 81, .7)); q = on(HAND); c_, r_, m_, h_2 = mats.leather(*A(q), 82, .4); put(q, (c_, r_, m_, h_2)); q = on(MAILA); put(q, mats.mail(uv[q], p[q], ao[q], e[q], 83, .011)); q = on(LEGS, LEGS + 1); put(q, mats.cloth(*A(q), C['black'], C['wool'], 84, uv[q][:, 0], uv[q][:, 1], .005)); q = on(HEADM); z = np.zeros(q.sum()); put(q, (np.full((q.sum(), 3), .002), z + .95, z, z))
    q = on(PLATE, ROOF, FACE, BAND, RIVET, CHAIN); c_, r_, m_, h_2 = mats.steel(*A(q), .74, 1.5, 85, base='iron'); run = fbm(p[q] * [1, 1, .07], 60, 4, 86) * .5 + .5; k = sstep(.55, .8, run) * .55; c_ = mix(c_, C['rust'] * .42, k); r_ = r_ + .1 * k; vg = sstep(.60, .75, fbm(p[q], 8, 4, 87) * .5 + .5 + (1 - ao[q]) * .15) * .5; c_ = mix(c_, C['verd2'] * .7, vg); m_ = m_ * (1 - vg * .7); mm = mid[q]
    f = p[q] - hc; x, z = np.abs(f[:, 0]), f[:, 2]; fr = (mm == FACE) & (f[:, 1] < -.10); sl = np.maximum((x < .0052) * (z > -.095) * (z < .062), (np.abs(z - .012) < .0060) * (x < .050)) * 1.0
    for hz in (-.045, -.065, -.085): sl = np.maximum(sl, 1.0 * (np.hypot(x - .024, z - hz) < .0045))
    sl = sl * fr; c_ = mix(c_, np.array([.0010, .0010, .0011]), sl); m_ = m_ * (1 - sl); r_ = mix(r_, .95, sl); put(q, (c_, r_, m_, h_2 - sl * .003))
    q = on(LID); t = (p[q] - L0) @ tilt; pl = np.abs(np.mod(t[:, 0] + .5, .083) - .0415); c_, r_, m_, h_2 = mats.wood(*A(q), t[:, 2], t[:, 0] * 1.0, 88, .45); gap = sstep(.0385, .0408, pl); c_ = mix(c_ * .85, C['tar'] * .5, gap); put(q, (c_, r_, m_, h_2 * 1.6 - gap * .003)); q = on(CLOTH); c_, r_, m_, h_2 = mats.linen(p[q], uv[q], ao[q], e[q], 89, .8, .62, .0052); put(q, (c_, r_, m_, h_2), mats.rag(h[q], p[q], .13, 21, .7)); barn_paint(G, put, BARN)
s.build(paint, 2048, 2048, double=(CLOTH,), salt=.42, wet=.5)
