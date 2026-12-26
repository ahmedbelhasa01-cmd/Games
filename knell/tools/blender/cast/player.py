import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from suit import *; from shapes import *; from props import *
# The Unrung: buried once, got up again.
CUIR, HAND, MAILA, X, LEGS, X, BOOT, X, HOOD, LINING, MASK, CAPE, IRON, WRAP, STRAP, BELL, CORD, HEADM, POUCH = range(1, 20)
s = Suit('player'); s.dens = {MASK: 1.7, HAND: 1.15, LINING: 0.6, HEADM: 0.4}
s.part('Male_Ranger_Body', CUIR, lambda c: ~((np.abs(c[:, 0]) > 0.186) & (c[:, 2] > 1.40)), 2700)
arms = s.part('Male_Ranger_Arms', MAILA, None, 4300); set_mat(arms, np.where(get_mat(arms) == MAILA + 1, HAND, MAILA)); s.part('Male_Ranger_Legs', LEGS); s.part('Male_Ranger_Feet_Boots', BOOT, None, 3300)
tree = bvh(s.body + [s.man]); limb = bvh([arms]); legs_t = bvh(s.body[2:])
# ---- head inside the hood: dark coif
s.coif(HEADM)
# ---- hood with shoulder mantle, settled by the cloth solver
K = [(0.00, 0.003, -0.160, 0.074, 1.880, 1.836, 0.0), (0.05, 0.040, -0.164, 0.108, 1.868, 1.818, 0.034), (0.13, 0.084, -0.160, 0.137, 1.824, 1.776, 0.066), (0.24, 0.107, -0.146, 0.148, 1.745, 1.715, 0.080), (0.35, 0.107, -0.128, 0.137, 1.660, 1.655, 0.072), (0.45, 0.104, -0.118, 0.126, 1.592, 1.582, 0.040), (0.51, 0.120, -0.124, 0.128, 1.546, 1.538, 0.0), (0.62, 0.190, -0.155, 0.152, 1.490, 1.49, 0.0), (0.74, 0.246, -0.176, 0.184, 1.435, 1.45, 0.0), (0.87, 0.288, -0.196, 0.210, 1.350, 1.375, 0.0), (1.00, 0.318, -0.215, 0.232, 1.262, 1.262, 0.0)]
R_, C_ = 46, 73; P = hood_grid(R_, C_, K); cc = np.linspace(-1, 1, C_); lop = sstep(0.86, 1.0, np.linspace(0, 1, R_))[:, None]; P[..., 2] -= lop * (0.035 * np.sin(cc * 5.1 + 0.8) + 0.02 * np.sin(cc * 13))
hood = grid_mesh('hood', P, HOOD); r, c = attr_rc(hood); a = np.abs(c / (C_ - 1) * 2 - 1); hem(hood, c / (C_ - 1) * 1.9, (R_ - 1 - r) * 0.014); pin = np.where(r <= 1, 0.95, 0); pin = np.maximum(pin, np.where((a > 0.96) & (r < R_ * 0.45), 0.9, 0)); pin = np.maximum(pin, np.where((r < R_ * 0.40), 0.05, 0))
bm = bmesh.new(); bm.from_mesh(hood.data); lay = bm.verts.layers.float.new('_pin'); bm.verts.ensure_lookup_table(); [v.__setitem__(lay, float(pin[i])) for i, v in enumerate(bm.verts)]; bmesh.ops.remove_doubles(bm, verts=[v for i, v in enumerate(bm.verts) if a[i] > 0.985 or r[i] == 0], dist=0.004); bm.to_mesh(hood.data); bm.free(); pin = get_vattr(hood, '_pin'); fix_winding(hood)
cached('player_hood', hood, lambda: drape(hood, [s.man, s.body[0], arms], 45, pin, quality=6, mass=0.22, bend=3.0, tension=20, dist=0.006, thick=0.007)); log('hood draped')
smooth_v(hood, 1, 0.35); decimate(hood, 4800)
def head_w(o, lo=1.505, hi=1.585): W = transfer(o, s.src, 6); z = verts(o)[:, 2]; k = sstep(lo, hi, z)[:, None]; W = W * (1 - k); W[:, BI['head']] += k[:, 0]; return W
s.add(hood, head_w(hood), angle=70); lin = duplicate(hood, 'lining'); keep_faces(lin, lambda c: c[:, 2] > 1.50); decimate(lin, 2900); lin.data.flip_normals(); set_verts(lin, verts(lin) + vnormals(lin) * 0.004); set_mat(lin, LINING); s.objs.append(lin)
# ---- burial mask
P = head_shell('mask', (0, 0.000, 1.708), 0.080, 0.112, 0.105, -0.122, 39, 39, 0.44, jaw=0.66, off=0.004); s.plate(P, 0.0045, MASK, 'head', inner=False, angle=60, name='mask'); ol = np.concatenate([P[0], P[1:, -1], P[-1, ::-1][1:], P[::-1, 0][1:-1]]); s.mesh(tube(np.concatenate([ol[::3], ol[:1]]), 0.0034, 6, cap=False), IRON, 'head', 'rim')
for x, z in ((-1, .06), (1, .06), (-1, -.03), (1, -.03)): q = P[int((0.105 - z) / 0.227 * 38), 3 if x > 0 else -4]; s.mesh(loft(blob(q + [0, -.001, 0], (.005, .0035, .005), 8, 4), True, True, True), IRON, 'head')
# ---- iron spaulder on the left, three lames over the mantle
e, h_ = jp('upperarm_l'), jp('lowerarm_l'); ax = (h_ - e) / np.linalg.norm(h_ - e); out = np.array([1.0, 0.05, 0.35]); up = np.array([0.55, 0, 0.83]); cap0 = e + np.array([-0.035, -0.022, 0.012])
for i, (b0, r0, r1, ln, arc, wt) in enumerate(((0.052, .104, .098, .075, 150, .8), (0.000, .100, .108, .078, 172, .45), (-0.052, .070, .108, .082, 190, .12))):
    q = bent_plate(cap0 + ax * (b0 + 0.02), ax, out if i < 2 else up, r0, r1, ln, arc, 6, 13, 0.010, 0.010, lambda x: -0.012 * math.cos(math.radians(x)) + 0.004 * math.sin(x * .11)); s.plate(q, 0.004, IRON, {'upperarm_l': wt, 'clavicle_l': 1 - wt}); [s.mesh(loft(blob(q[1, j] , (.0062, .0062, .0062), 7, 4), True, True, True), IRON, {'upperarm_l': wt, 'clavicle_l': 1 - wt}) for j in (1, 6, 11)]
# ---- grave wrappings: forearms, right upper arm, hands, shins, thigh
limb_wrap = lambda a, b, t0, t1, turns, w, seed, cross=False, src=None: s.wrap(src or tree, a, b, t0, t1, turns, w, seed, WRAP, cross)
for sd in 'lr': limb_wrap(f'lowerarm_{sd}', f'hand_{sd}', 0.10, 1.02, 6.4 if sd == 'l' else 7.6, 0.046, 3 + (sd == 'r'), src=limb); limb_wrap(f'lowerarm_{sd}', f'hand_{sd}', 0.92, 0.35, 2.6, 0.034, 5 + (sd == 'r'), cross=True, src=limb)
limb_wrap('upperarm_r', 'lowerarm_r', 0.42, 0.98, 4.0, 0.052, 9, src=limb); limb_wrap('calf_l', 'foot_l', 0.02, 0.62, 5.2, 0.062, 11, src=legs_t); limb_wrap('calf_r', 'foot_r', 0.28, 0.72, 3.4, 0.058, 12, src=legs_t); limb_wrap('thigh_r', 'calf_r', 0.60, 0.93, 3.1, 0.060, 13, src=legs_t)
for sd in 'lr':
    m1, m4, hj = jp(f'middle_01_{sd}'), jp(f'pinky_01_{sd}'), jp(f'hand_{sd}'); s.mesh(spiral(limb, hj + (m1 - hj) * 0.12, hj + (m1 - hj) * 0.86, 2.7, 0.030, 0.0018, 0.0022, 14, seed=21), WRAP, None, 'palm', 1)
# ---- belts, baldric, pouch, bell
tr = bvh([s.body[0], s.body[2], s.torso()]); hipc = np.array([0, 0.03, 0.985])
s.mesh(band(ring_on(tr, hipc, [0.10, 0.02, 1], 0.010, 44), [0.1, 0, 1], 0.046, 0.0055), STRAP, None, 'belt', 3); s.mesh(band(ring_on(tr, hipc + [0, 0, -0.045], [-0.20, 0.05, 1], 0.014, 44), [-0.2, 0, 1], 0.030, 0.005), STRAP, None, 'belt2', 3)
s.mesh(band(ring_on(tr, np.array([0.0, 0.02, 1.235]), [0.72, 0.10, 0.70], 0.007, 52, far=.5), [0.5, 0, 0.5], 0.040, 0.005), STRAP, None, 'baldric', 4)
bk = hipc + [0.035, -0.158, -0.004]; bk[1] = -outer(tr, hipc + [.035, -.03, -.004], [0, -1, 0], .3) + .0 - .016 ; s.mesh(tube([bk + np.array([x, 0, z]) for x, z in ((-.024, -.03), (.024, -.03), (.024, .03), (-.024, .03), (-.024, -.03))], 0.0042, 6, cap=False), IRON, 'pelvis', 'buckle'); s.mesh(tube([bk + [-.022, -.004, 0], bk + [.02, -.006, 0]], 0.003, 6), IRON, 'pelvis')
pc = np.array([0.155, 0.085, 0.945]); pv = blob((0, 0, 0), (.040, .062, .052), 14, 7); pv = np.sign(pv) * np.abs(pv) ** 0.8 * np.array([.040, .062, .052]) ** 0.2; pv = pv @ np.array(Matrix.Rotation(-.5, 3, 'Z')).T + pc; s.mesh(loft(pv, True, True, True), POUCH, {'pelvis': .75, 'thigh_l': .25}, 'pouch')
# ---- runtime cloth: cape, waist rags, bell cord
top = [(-.205, -.02, 1.445), (-.195, .06, 1.472), (-.140, .118, 1.494), (-.066, .140, 1.500), (0, .144, 1.502), (.066, .140, 1.500), (.140, .118, 1.494), (.195, .06, 1.472), (.215, -.03, 1.44)]
CP = cape_grid(27, 33, top, 0.80, amp=0.017, flare=0.165, pleats=6.5, hem=lambda u: 0.76 + 0.13 * u + 0.05 * np.sin(u * 9.0 + 1.0)); g = Grid('cape', CP, 9, 9, back=0.03, gravity=9.8, bend=0.30, drag=1.1, carry=0.45, skinT=0.018)
RE = [0, .02, .09, .28, .5, .8, 1.2, 1.6, 2]; o = s.cloth(g, lambda i, j: RE[i], mat=CAPE); r, c = attr_rc(o); hem(o, c / 32 * 0.95, (26 - r) / 26 * 0.78, np.minimum(c, 32 - c) / 32 * 0.95)
s.panel(tr, 'apron', np.linspace(.095, -.075, 7), True, .985, .50, CAPE, seed=3); s.panel(tr, 'tail', np.linspace(-.135, .135, 7), False, .985, .60, CAPE, seed=5, cols=6, flare=.05)
bx = np.array([-0.168, -0.055, 0.955]); bp = np.array([bx, bx + [-.004, -.004, -.045], bx + [-.008, -.007, -.09], bx + [-.012, -.01, -.15]]); s.chain('bell', bp, [0, 1, 1, 1], [s.body[0], s.body[2]], gravity=9.8, carry=.6, drag=.1, damp=1.2, skinT=.035); s.cord(tube(np.array([bx + (bp[2] - bx) * k for k in np.linspace(0, 1, 7)]), 0.0042, 6), CORD, 'bell', bp)
for q in (bell(bp[2] - [0, 0, .012], .082, .038), tube_l([bp[2] + [.016 * math.cos(t), 0, .016 * math.sin(t) - .004] for t in np.linspace(-.3, math.pi + .3, 9)], .0045)): s.rigid_cloth(obj_from('bell', *loft(q, True, True, True), BELL), 'bell', 2)
def paint(G, put):
    p, mid, ao, e, n, h, uv = (G[k] for k in ('p', 'mid', 'ao', 'e', 'n', 'h', 'uv')); G['salt'][np.isin(mid, (HOOD, CAPE, LEGS, WRAP, LINING))] = .4; on = lambda *k: np.isin(mid, k); A = lambda q: (p[q], ao[q], e[q], n[q][:, 2])
    q = on(CUIR); put(q, mats.leather(*A(q), 5, 0.75)); q = on(BOOT, BOOT + 1); put(q, mats.leather(*A(q), 6, 0.55)); q = on(STRAP, POUCH); put(q, mats.leather(*A(q), 7, 0.35)); q = on(HEADM); put(q, (np.full((q.sum(), 3), .004), np.full(q.sum(), .95), np.zeros(q.sum()), np.zeros(q.sum())))
    q = on(MAILA); put(q, mats.mail(uv[q], p[q], ao[q], e[q], 2)); q = on(LEGS, LEGS + 1); put(q, mats.cloth(*A(q), C['black'] * 1.1, C['wool'] * 1.3, 8, uv[q][:, 0], uv[q][:, 1], .0045)); q = on(HAND)
    if q.any(): c_, r_, m_, h_2 = mats.leather(*A(q), 9, 0.3); put(q, (c_ * 1.15, r_, m_, h_2))
    q = on(HOOD); put(q, mats.cloth(*A(q), C['black'] * 1.0, C['wool2'] * 0.75, 11, uv[q][:, 0], uv[q][:, 1], .0050, .8)); q = on(LINING); put(q, mats.cloth(*A(q), C['black'] * .5, C['black'] * .8, 12, uv[q][:, 0], uv[q][:, 1], .005))
    q = on(CAPE); k = sstep(.45, .0, h[q][:, 1]); c_, r_, m_, h_2 = mats.cloth(*A(q), C['black'] * .95, C['wool2'] * .8, 14, uv[q][:, 0], uv[q][:, 1], .0050, .8); c_ = mix(c_, C['mud'] * .55, k * .55 * (fbm(p[q], 18, 4, 3) * .5 + .5)); put(q, (c_, r_, m_, h_2), mats.rag(h[q], p[q], .085, 4, .5)); q = on(WRAP); put(q, mats.linen(p[q], uv[q], ao[q], e[q], 15, .62, .82))
    q = on(IRON); put(q, mats.steel(*A(q), .62, 1.2, 16)); q = on(BELL); put(q, mats.verdigris(*A(q), 17, .75)); q = on(CORD); put(q, mats.linen(p[q], uv[q], ao[q], e[q], 18, .8, .6))
    q = on(MASK); c_, r_, m_, h_2 = mats.steel(*A(q), .46, 1.4, 19); c_ = c_ * 1.25; f = p[q] - np.array([0, 0, 1.708]); x, z = np.abs(f[:, 0]), f[:, 2] - .0015 * np.sin(f[:, 0] * 60); sl = np.clip(1 - np.maximum(np.abs(x - .031) / .0175, np.abs(z - .002 - (x - .03) * .10) / .0034), 0, 1); k = sstep(0, .22, sl); holes = np.zeros(len(x), F32)
    for hx in (.012, .023, .034): holes = np.maximum(holes, sstep(.0029, .0018, np.hypot(x - hx, f[:, 2] + .092 + hx * -.12)))
    tear = np.exp(-((x - .031 - .002 * np.sin(z * 190)) / .0045) ** 2) * sstep(-.004, -.02, z) * sstep(-.11, -.05, z); k = np.maximum(k, holes); c_ = mix(c_, C['rust2'] * .55, tear * .7); r_ = r_ + tear * .15; c_ = mix(c_, np.array([.0012, .0012, .0014]), k); put(q, (c_, mix(r_, .9, k), m_ * (1 - k), h_2 - .0022 * k))
s.build(paint, 2048, 2048, double=(CAPE,), salt=.36, wet=.45)
