import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from suit import *; from shapes import *; from props import *
# The Unrung: buried once, got up again.
CUIR, HAND, MAILA, X, LEGS, X, BOOT, X, HOOD, LINING, MASK, CAPE, IRON, WRAP, STRAP, BELL, CORD, HEADM, POUCH = range(1, 20)
s = Suit('player'); s.dens = {MASK: 1.7, HAND: 1.15, LINING: 0.6, HEADM: 0.4}
s.part('Male_Ranger_Body', CUIR, lambda c: ~((np.abs(c[:, 0]) > 0.186) & (c[:, 2] > 1.40)), 2700)
arms = s.part('Male_Ranger_Arms', MAILA, None, 4300); set_mat(arms, np.where(get_mat(arms) == MAILA + 1, HAND, MAILA)); s.part('Male_Ranger_Legs', LEGS); s.part('Male_Ranger_Feet_Boots', BOOT, None, 3300)
tree = bvh(s.body + [s.man]); limb = bvh([arms]); legs_t = bvh(s.body[2:])
# ---- head inside the hood: dark coif
hd = duplicate(s.man, 'coif'); keep_faces(hd, lambda c: c[:, 2] > 1.47); set_mat(hd, HEADM); decimate(hd, 420); hd.data.uv_layers.new(name='UVMap') if not hd.data.uv_layers else None; select([hd]); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(); bpy.ops.object.mode_set(mode='OBJECT'); smooth(hd); s.objs.append(hd)
# ---- hood with shoulder mantle, settled by the cloth solver
K = [(0.00, 0.004, -0.196, 0.150, 1.884, 1.846, 0.0), (0.05, 0.052, -0.200, 0.168, 1.872, 1.832, 0.045), (0.13, 0.106, -0.196, 0.176, 1.822, 1.79, 0.086), (0.24, 0.128, -0.180, 0.172, 1.738, 1.72, 0.100), (0.35, 0.124, -0.160, 0.150, 1.655, 1.63, 0.090), (0.45, 0.116, -0.142, 0.130, 1.585, 1.555, 0.046), (0.51, 0.128, -0.137, 0.128, 1.540, 1.52, 0.0), (0.62, 0.190, -0.155, 0.152, 1.490, 1.49, 0.0), (0.74, 0.246, -0.176, 0.184, 1.435, 1.45, 0.0), (0.87, 0.288, -0.196, 0.210, 1.350, 1.375, 0.0), (1.00, 0.318, -0.215, 0.232, 1.262, 1.262, 0.0)]
R_, C_ = 46, 73; P = hood_grid(R_, C_, K); cc = np.linspace(-1, 1, C_); lop = sstep(0.86, 1.0, np.linspace(0, 1, R_))[:, None]; P[..., 2] -= lop * (0.035 * np.sin(cc * 5.1 + 0.8) + 0.02 * np.sin(cc * 13))
hood = grid_mesh('hood', P, HOOD); r, c = attr_rc(hood); a = np.abs(c / (C_ - 1) * 2 - 1); hem(hood, c / (C_ - 1) * 1.9, (R_ - 1 - r) * 0.014); pin = np.where(r <= 1, 0.95, 0); pin = np.maximum(pin, np.where((a > 0.96) & (r < R_ * 0.45), 0.9, 0)); pin = np.maximum(pin, np.where((r < R_ * 0.40), 0.05, 0))
bm = bmesh.new(); bm.from_mesh(hood.data); lay = bm.verts.layers.float.new('_pin'); bm.verts.ensure_lookup_table(); [v.__setitem__(lay, float(pin[i])) for i, v in enumerate(bm.verts)]; bmesh.ops.remove_doubles(bm, verts=[v for i, v in enumerate(bm.verts) if a[i] > 0.985 or r[i] == 0], dist=0.004); bm.to_mesh(hood.data); bm.free(); pin = get_vattr(hood, '_pin'); fix_winding(hood)
cached('player_hood', hood, lambda: drape(hood, [s.man, s.body[0], arms], 45, pin, quality=6, mass=0.22, bend=3.0, tension=20, dist=0.006, thick=0.007)); log('hood draped')
smooth_v(hood, 1, 0.35); decimate(hood, 5200)
def head_w(o, lo=1.505, hi=1.585): W = transfer(o, s.src, 6); z = verts(o)[:, 2]; k = sstep(lo, hi, z)[:, None]; W = W * (1 - k); W[:, BI['head']] += k[:, 0]; return W
s.add(hood, head_w(hood), angle=70); lin = duplicate(hood, 'lining'); keep_faces(lin, lambda c: c[:, 2] > 1.50); lin.data.flip_normals(); set_verts(lin, verts(lin) + vnormals(lin) * 0.004); set_mat(lin, LINING); s.objs.append(lin)
# ---- burial mask
P = head_shell('mask', (0, 0.004, 1.712), 0.080, 0.112, 0.105, -0.122, 44, 44, 0.44, jaw=0.66, off=0.004); [s.mesh(q, MASK, 'head', 'mask', angle=60, fix=False) for q in shell(P, 0.0045, MASK)[:1]]; ol = np.concatenate([P[0], P[1:, -1], P[-1, ::-1][1:], P[::-1, 0][1:-1]]); s.mesh(tube(np.concatenate([ol[::3], ol[:1]]), 0.0034, 6, cap=False), IRON, 'head', 'rim')
for x, z in ((-1, .06), (1, .06), (-1, -.03), (1, -.03)): q = P[int((0.105 - z) / 0.227 * 43), 3 if x > 0 else -4]; s.mesh(loft(blob(q + [0, -.001, 0], (.005, .0035, .005), 8, 4), True, True, True), IRON, 'head')
# ---- iron spaulder on the left, three lames over the mantle
e, h_ = jp('upperarm_l'), jp('lowerarm_l'); ax = (h_ - e) / np.linalg.norm(h_ - e); out = np.array([1.0, 0.05, 0.35]); up = np.array([0.55, 0, 0.83]); cap0 = e + np.array([-0.035, -0.022, 0.012])
for i, (b0, r0, r1, ln, arc, wt) in enumerate(((0.052, .104, .098, .075, 150, .8), (0.000, .100, .108, .078, 172, .45), (-0.052, .070, .108, .082, 190, .12))):
    q = bent_plate(cap0 + ax * (b0 + 0.02), ax, out if i < 2 else up, r0, r1, ln, arc, 6, 13, 0.010, 0.010, lambda x: -0.012 * math.cos(math.radians(x)) + 0.004 * math.sin(x * .11)); [s.mesh(k, IRON, {'upperarm_l': wt, 'clavicle_l': 1 - wt}, 'lame') for k in shell(q, 0.004, IRON)]; [s.mesh(loft(blob(q[1, j] , (.0062, .0062, .0062), 7, 4), True, True, True), IRON, {'upperarm_l': wt, 'clavicle_l': 1 - wt}) for j in (1, 6, 11)]
# ---- grave wrappings: forearms, right upper arm, hands, shins, thigh
def limb_wrap(a, b, t0, t1, turns, w, seed, t=None, cross=False, src=None): A, B = jp(a), jp(b); return s.mesh(spiral(src or tree, A + (B - A) * t0, A + (B - A) * t1, turns, w, 0.0025, 0.0026, 12, seed=seed, cross=cross), WRAP, None, 'wrap', 1)
for sd in 'lr': limb_wrap(f'lowerarm_{sd}', f'hand_{sd}', 0.10, 1.02, 6.4 if sd == 'l' else 7.6, 0.046, 3 + (sd == 'r'), src=limb); limb_wrap(f'lowerarm_{sd}', f'hand_{sd}', 0.92, 0.35, 2.6, 0.034, 5 + (sd == 'r'), cross=True, src=limb)
limb_wrap('upperarm_r', 'lowerarm_r', 0.42, 0.98, 4.0, 0.052, 9, src=limb); limb_wrap('calf_l', 'foot_l', 0.02, 0.62, 5.2, 0.062, 11, src=legs_t); limb_wrap('calf_r', 'foot_r', 0.28, 0.72, 3.4, 0.058, 12, src=legs_t); limb_wrap('thigh_r', 'calf_r', 0.60, 0.93, 3.1, 0.060, 13, src=legs_t)
for sd in 'lr':
    m1, m4, hj = jp(f'middle_01_{sd}'), jp(f'pinky_01_{sd}'), jp(f'hand_{sd}'); s.mesh(spiral(limb, hj + (m1 - hj) * 0.12, hj + (m1 - hj) * 0.86, 2.7, 0.030, 0.0018, 0.0022, 14, seed=21), WRAP, None, 'palm', 1)
# ---- belts, baldric, pouch, bell
tr = bvh([s.body[0], s.body[2], s.man]); hipc = np.array([0, 0.03, 0.985])
s.mesh(band(ring_on(tr, hipc, [0.10, 0.02, 1], 0.010, 44), [0.1, 0, 1], 0.046, 0.0055), STRAP, None, 'belt', 3); s.mesh(band(ring_on(tr, hipc + [0, 0, -0.045], [-0.20, 0.05, 1], 0.014, 44), [-0.2, 0, 1], 0.030, 0.005), STRAP, None, 'belt2', 3)
s.mesh(band(ring_on(tr, np.array([0.0, 0.02, 1.235]), [0.72, 0.10, 0.70], 0.007, 52, far=.5), [0.5, 0, 0.5], 0.040, 0.005), STRAP, None, 'baldric', 4)
bk = hipc + [0.035, -0.158, -0.004]; bk[1] = -outer(tr, hipc + [.035, -.03, -.004], [0, -1, 0], .3) + .0 - .016 ; s.mesh(tube([bk + np.array([x, 0, z]) for x, z in ((-.024, -.03), (.024, -.03), (.024, .03), (-.024, .03), (-.024, -.03))], 0.0042, 6, cap=False), IRON, 'pelvis', 'buckle'); s.mesh(tube([bk + [-.022, -.004, 0], bk + [.02, -.006, 0]], 0.003, 6), IRON, 'pelvis')
pc = np.array([0.155, 0.085, 0.945]); pv = blob((0, 0, 0), (.040, .062, .052), 14, 7); pv = np.sign(pv) * np.abs(pv) ** 0.8 * np.array([.040, .062, .052]) ** 0.2; pv = pv @ np.array(Matrix.Rotation(-.5, 3, 'Z')).T + pc; s.mesh(loft(pv, True, True, True), POUCH, {'pelvis': .75, 'thigh_l': .25}, 'pouch')
# ---- runtime cloth: cape, waist rags, bell cord
top = [(-.235, -.03, 1.405), (-.232, .06, 1.43), (-.165, .140, 1.452), (-.075, .168, 1.462), (0, .172, 1.465), (.075, .168, 1.462), (.165, .140, 1.452), (.232, .06, 1.43), (.250, -.04, 1.40)]
CP = cape_grid(27, 33, top, 0.80, amp=0.017, flare=0.135, pleats=6.5, hem=lambda u: 0.70 + 0.13 * u + 0.05 * np.sin(u * 9.0 + 1.0)); g = Grid('cape', CP, 9, 9, back=0.03, gravity=9.8, bend=0.30, drag=1.1, carry=0.45, skinT=0.018)
RE = [0, .035, .12, .28, .5, .8, 1.2, 1.6, 2]; o = s.cloth(g, lambda i, j: RE[i], mat=CAPE); r, c = attr_rc(o); hem(o, c / 32 * 0.95, (26 - r) / 26 * 0.78, np.minimum(c, 32 - c) / 32 * 0.95)
def panel(pre, xs, y, z, L, w, mat=CAPE, amp=.010, seed=0, cols=5, rows=6, flare=.03, wid=1.15):
    tp = [(x, (-outer(tr, (x, .03, z), [0, -1, 0], .4) + .03 if y < 0 else outer(tr, (x, .03, z), [0, 1, 0], .4) + .03) + (-.018 if y < 0 else .018), z - .10 * abs(x)) for x in xs]; Pn = cape_grid(17, 13, tp, L, amp=amp, pleats=2.4, flare=flare); gg = Grid(pre, Pn, rows, cols, back=0.05, gravity=9.8, bend=.25, drag=.8, carry=.55, skinT=.022); ob = s.cloth(gg, lambda i, j: [0, .03, .12, .3, .6, 1, 1.4][i], mat=mat); r, c = attr_rc(ob); W = abs(xs[-1] - xs[0]); hem(ob, c / 12 * W + seed, (16 - r) / 16 * L, np.minimum(c, 12 - c) / 12 * W)
panel('apron', np.linspace(.095, -.075, 7), -1, .985, .50, .17, seed=3); panel('tail', np.linspace(-.135, .135, 7), 1, .985, .60, .27, seed=5, cols=6, flare=.05)
bx = np.array([-0.168, -0.055, 0.955]); L4 = np.array([bx + [-.012 * i / 5, -.01 * i / 5, -.16 * i / 5] for i in range(6)]); g = Grid('bell', np.stack([L4, L4 + 1e-4], 1), 6, 1, gravity=9.8, carry=.5, drag=.2, skinT=.03) if False else None
s.cb += [f'bell_{i}' for i in range(4)]; bp = np.array([bx, bx + [-.004, -.004, -.045], bx + [-.008, -.007, -.09], bx + [-.012, -.01, -.15]]); s.cp += list(bp)
def chain_spec(pre, P, bone_src, reach, **kw):
    t = obj_from('_c', P, []); W = transfer(t, bone_src).astype(float); delete(t); od = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, od, 1); w[w < .02] = 0; w /= w.sum(1, keepdims=True); W2 = np.zeros_like(W); np.put_along_axis(W2, od, w, 1); T = unpose(P, W2); us = sorted(set(od[w > 0].tolist())); ix = {b: i for i, b in enumerate(us)}; f = lambda a, d=4: [round(float(x), d) for x in np.asarray(a).ravel()]
    return {'id': pre, 'prefix': pre, 'rows': len(P), 'cols': 1, 'pos': f(T @ BL2GL.T), 'shape': f(P @ BL2GL.T), 'bones': [BONES[b] for b in us], 'skin': [ix.get(int(b), 0) if q > 0 else 0 for b, q in zip(od.ravel(), w.ravel())], 'weight': f(w), 'reach': f(reach), **kw}
s.specs.append(chain_spec('bell', bp, [s.body[0], s.body[2]], [0, 1, 1, 1], gravity=9.8, carry=.6, drag=.1, damp=1.2, skinT=.035))
v, f, u = tube(np.array([bx + (bp[2] - bx) * k for k in np.linspace(0, 1, 7)]), 0.0042, 6); co = obj_from('cord', v, f, u, CORD); co.vertex_groups.clear(); gs = [co.vertex_groups.new(name=f'bell_{i}') for i in range(3)]
for i, q in enumerate(verts(co)): k = np.clip((bx[2] - q[2]) / .09 * 2, 0, 2); a_ = min(int(k), 1); gs[a_].add([i], 1 - (k - a_), 'ADD'); gs[a_ + 1].add([i], k - a_ + 1e-6, 'ADD')
fix_winding(co); smooth(co); s.objs.append(co); v, f, u = loft(bell(bp[2] - [0, 0, .012], .082, .038), True, True, True); bo = obj_from('bell', v, f, u, BELL); s.rigid_cloth(bo, 'bell', 2); v, f, u = tube(np.array([bp[2] + [.016 * math.cos(t), 0, .016 * math.sin(t) - .004] for t in np.linspace(-.3, math.pi + .3, 9)]), .0045, 6); s.rigid_cloth(obj_from('loop', v, f, u, BELL), 'bell', 2)
def paint(G, put):
    p, mid, ao, e, n, h, uv = (G[k] for k in ('p', 'mid', 'ao', 'e', 'n', 'h', 'uv')); on = lambda *k: np.isin(mid, k); A = lambda q: (p[q], ao[q], e[q], n[q][:, 2])
    q = on(CUIR); put(q, mats.leather(*A(q), 5, 0.75)); q = on(BOOT, BOOT + 1); put(q, mats.leather(*A(q), 6, 0.55)); q = on(STRAP, POUCH); put(q, mats.leather(*A(q), 7, 0.35)); q = on(HEADM); put(q, (np.full((q.sum(), 3), .004), np.full(q.sum(), .95), np.zeros(q.sum()), np.zeros(q.sum())))
    q = on(MAILA); put(q, mats.mail(uv[q], p[q], ao[q], e[q], 2)); q = on(LEGS, LEGS + 1); put(q, mats.cloth(*A(q), C['black'] * 1.1, C['wool'] * 1.3, 8, uv[q][:, 0], uv[q][:, 1], .0045)); q = on(HAND)
    if q.any(): c_, r_, m_, h_2 = mats.leather(*A(q), 9, 0.3); put(q, (c_ * 1.15, r_, m_, h_2))
    q = on(HOOD); put(q, mats.cloth(*A(q), C['black'] * 1.0, C['wool2'] * 0.75, 11, uv[q][:, 0], uv[q][:, 1], .0050, .8)); q = on(LINING); put(q, mats.cloth(*A(q), C['black'] * .5, C['black'] * .8, 12, uv[q][:, 0], uv[q][:, 1], .005))
    q = on(CAPE); k = sstep(.45, .0, h[q][:, 1]); c_, r_, m_, h_2 = mats.cloth(*A(q), C['black'] * .95, C['wool2'] * .8, 14, uv[q][:, 0], uv[q][:, 1], .0050, .8); c_ = mix(c_, C['mud'] * .55, k * .55 * (fbm(p[q], 18, 4, 3) * .5 + .5)); put(q, (c_, r_, m_, h_2), mats.rag(h[q], p[q], .085, 4, .5)); q = on(WRAP); put(q, mats.linen(p[q], uv[q], ao[q], e[q], 15, .62, .82))
    q = on(IRON); put(q, mats.steel(*A(q), .62, 1.2, 16)); q = on(BELL); put(q, mats.verdigris(*A(q), 17, .75)); q = on(CORD); put(q, mats.linen(p[q], uv[q], ao[q], e[q], 18, .8, .6))
    q = on(MASK); c_, r_, m_, h_2 = mats.steel(*A(q), .60, 1.4, 19); f = p[q] - np.array([0, 0, 1.712]); x, z = np.abs(f[:, 0]), f[:, 2] - .0015 * np.sin(f[:, 0] * 60); sl = np.clip(1 - np.maximum(np.abs(x - .031) / .0175, np.abs(z - .002 - (x - .03) * .10) / .0034), 0, 1); k = sstep(0, .22, sl); holes = np.zeros(len(x), F32)
    for hx in (.012, .023, .034): holes = np.maximum(holes, sstep(.0029, .0018, np.hypot(x - hx, f[:, 2] + .092 + hx * -.12)))
    tear = np.exp(-((x - .031 - .002 * np.sin(z * 190)) / .0045) ** 2) * sstep(-.004, -.02, z) * sstep(-.11, -.05, z); k = np.maximum(k, holes); c_ = mix(c_, C['rust2'] * .55, tear * .7); r_ = r_ + tear * .15; c_ = mix(c_, np.array([.0012, .0012, .0014]), k); put(q, (c_, mix(r_, .9, k), m_ * (1 - k), h_2 - .0022 * k))
s.build(paint, 2048, 2048, double=(CAPE,), salt=.36, wet=.45)
