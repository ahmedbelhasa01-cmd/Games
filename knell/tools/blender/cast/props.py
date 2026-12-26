# Small modelled things shared by weapons and costumes.
from common import *
import mats; from mats import C
def fix_winding(o):
    """outward faces, keeping UVs"""
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free(); o.data.update()
def soften(o, mid):
    """no hard edges inside faces of one material"""
    m = get_mat(o); a = o.data.attributes.get('sharp_edge')
    if a is None: return
    bm = bmesh.new(); bm.from_mesh(o.data); bm.edges.ensure_lookup_table()
    for e in bm.edges:
        if all(m[f.index] == mid for f in e.link_faces): e.smooth = True
    bm.to_mesh(o.data); bm.free(); o.data.update()
def lath_z(r, c, seg, half): a = np.arange(seg) / seg * 2 * np.pi; return np.array([[(c[0] + r * np.cos(t), c[1] + r * np.sin(t), z) for t in a] for z in (-half, half)])
def blob(c, s, seg=8, rings=5, seed=0):
    R = []; r = np.random.default_rng(seed)
    for i in range(rings + 1): f = math.pi * (0.06 + 0.88 * i / rings); R.append([(c[0] + s[0] * math.sin(f) * math.cos(t) * (1 + 0.12 * math.sin(3 * t + i)), c[1] - s[1] * math.cos(f), c[2] - s[2] * math.sin(f) * math.sin(t)) for t in np.arange(seg) / seg * 2 * math.pi])
    return np.array(R)
def tube_l(P, r, seg=6):
    v, f, u = tube(P, r, seg, cap=False); n = len(P); return v.reshape(n, seg, 3)
def frame(n, twist=0.0):
    n = np.asarray(n, float); n = n / np.linalg.norm(n); t = np.cross(n, [0, 1, 0] if abs(n[1]) < 0.9 else [1, 0, 0]); t /= np.linalg.norm(t); b = np.cross(n, t); return n, t * math.cos(twist) + b * math.sin(twist), b * math.cos(twist) - t * math.sin(twist)
def barnacle(c, nrm, r, seed=0, seg=8):
    """little limestone volcano with a sunken mouth. returns V, F, UV"""
    q = np.random.default_rng(1000 + seed); n, t, b = frame(nrm, q.random() * 6); h = r * (0.75 + 0.6 * q.random()); tilt = q.normal(size=2) * 0.18; a = np.arange(seg) / seg * 2 * np.pi; wob = 1 + 0.12 * q.normal(size=seg); R = []
    for k, z, w in ((1.12, -0.12, 1), (0.98, 0.18, 1), (0.72, 0.72, 0.7), (0.5, 1.0, 0.4), (0.36, 0.96, 0.3), (0.16, 0.45, 0)): R.append([np.asarray(c) + t * (k * r * (1 + (wob[i] - 1) * w) * math.cos(a[i]) + tilt[0] * z * r) + b * (k * r * (1 + (wob[i] - 1) * w) * math.sin(a[i]) + tilt[1] * z * r) + n * (z * h) for i in range(seg)])
    v, f, u = loft(np.array(R), True, False, True); return v, f, u
def barn_paint(G, put, mid):
    p, m, ao, e, n = G['p'], G['mid'], G['ao'], G['e'], G['n']; s = m == mid
    if not s.any(): return
    q = p[s]; rib = noise(q, 900, 3); big = fbm(q, 70, 3, 5) * 0.5 + 0.5; c = mix(C['mud'] * 0.35, C['barn'] * 0.72, np.clip(ao[s] ** 1.5 * 0.95 + rib * 0.22 + e[s] * 0.15 - 0.1, 0, 1)); c = mix(c, C['kelp2'] * 0.6, sstep(0.42, 0.62, big) * 0.6); put(s, (c, np.full(s.sum(), 0.82), np.zeros(s.sum()), rib * 0.0003))
def chain_link(c, t, up, L=0.03, w=0.02, r=0.0035, seg=6, n=12):
    """one oval link centred at c, long axis t, lying in the plane (t, up)"""
    t = np.asarray(t, float); t /= np.linalg.norm(t); up = np.asarray(up, float); up = up - t * (up @ t); up /= np.linalg.norm(up); a = np.arange(n) / n * 2 * np.pi; P = [np.asarray(c) + t * (math.copysign(abs(math.cos(x)) ** 0.75, math.cos(x)) * (L / 2)) + up * (math.copysign(abs(math.sin(x)) ** 0.75, math.sin(x)) * w / 2) for x in a]; P = np.array(P); T = np.roll(P, -1, 0) - np.roll(P, 1, 0); T /= np.linalg.norm(T, axis=1)[:, None]; k = np.cross(t, up); R = []
    for i in range(n): s = np.cross(T[i], k); R.append([P[i] + r * (math.cos(x) * k + math.sin(x) * s) for x in np.arange(seg) / seg * 2 * np.pi])
    v, f, u = loft(np.array(R + [R[0]]), True); V = v[:n * seg]; return V, [tuple(i % (n * seg) for i in q) for q in f], u
