"""Shared helpers for Ormund's build scripts: rig, SDF sculpting, surface nets, noise, Blender mesh glue.
Everything is authored in the game's model space: metres, Y up, +Z forward, his left = +X."""
import json, os, re, sys
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.normpath(os.path.join(HERE, '../../..'))
OUT = os.path.join(ROOT, 'public/models/ormund'); CACHE = os.environ.get('ORMUND_CACHE', '/tmp/ormund-cache'); os.makedirs(CACHE, exist_ok=True); os.makedirs(OUT, exist_ok=True)
HAND = 1.26  # runtime sets hand bone scale to the same value (see HAND_SCALE in ormund-model.ts)
F = np.float32

# ---------------------------------------------------------------- rig
def qrot(q, v):
    x, y, z, w = q; a, b, c = v; tx, ty, tz = 2 * (y * c - z * b), 2 * (z * a - x * c), 2 * (x * b - y * a)
    return np.array([a + w * tx + y * tz - z * ty, b + w * ty + z * tx - x * tz, c + w * tz + x * ty - y * tx])
def qmul(a, b): return np.array([a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1], a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0], a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3], a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]])
def load_rig():
    j = json.load(open(os.path.join(ROOT, 'public/anim/anims.json'))); src = open(os.path.join(ROOT, 'src/actors/ormund-rig.ts')).read()
    k = {m[0]: float(m[1]) for m in re.findall(r'(\w+): ([\d.]+)', src.split('ORMUND_BONES')[1].split('}')[0])}
    P, Q, S = [], [], []
    for i, n in enumerate(j['bones']):
        p = j['parent'][i]; t = np.array(j['restT'][i]) * k.get(n, 1); r = np.array(j['restR'][i])
        if p < 0: P.append(t); Q.append(r); S.append(1.0)
        else: P.append(P[p] + qrot(Q[p], t * S[p])); Q.append(qmul(Q[p], r)); S.append(HAND if n.startswith('hand_') else S[p])
    return j['bones'], j['parent'], {n: P[i] for i, n in enumerate(j['bones'])}, {n: Q[i] for i, n in enumerate(j['bones'])}
BONES, PARENT, J, JQ = load_rig()

# ---------------------------------------------------------------- noise
_rs = np.random.RandomState(7); _perm = _rs.permutation(256).astype(np.int32); _perm = np.concatenate([_perm, _perm, _perm]); _g = _rs.normal(size=(256, 3)).astype(F); _g /= np.linalg.norm(_g, axis=1, keepdims=True)
def perlin(p, seed=0):
    """p (...,3) -> about -0.7..0.7"""
    sh = p.shape[:-1]; p = p.reshape(-1, 3).astype(F); out = np.empty(len(p), F)
    for s in range(0, len(p), 1 << 20):
        q = p[s:s + (1 << 20)]; i = np.floor(q).astype(np.int32); f = q - i; i = (i + seed * 17) & 255; u = f * f * f * (f * (f * 6 - 15) + 10); r = 0
        for dx in (0, 1):
            wx = u[:, 0] if dx else 1 - u[:, 0]
            for dy in (0, 1):
                wy = wx * (u[:, 1] if dy else 1 - u[:, 1])
                for dz in (0, 1):
                    h = _perm[_perm[_perm[(i[:, 0] + dx) & 255] + ((i[:, 1] + dy) & 255)] + ((i[:, 2] + dz) & 255)]; g = _g[h]
                    r = r + wy * (u[:, 2] if dz else 1 - u[:, 2]) * (g[:, 0] * (f[:, 0] - dx) + g[:, 1] * (f[:, 1] - dy) + g[:, 2] * (f[:, 2] - dz))
        out[s:s + (1 << 20)] = r
    return out.reshape(sh)
def fbm(p, oct=4, seed=0, gain=0.5, lac=2.03):
    a, r, n = 1.0, 0, 0
    for o in range(oct): r = r + a * perlin(p * (lac ** o), seed + o); n += a; a *= gain
    return r / n * 1.6
def ridged(p, oct=4, seed=0):
    a, r, n = 1.0, 0, 0
    for o in range(oct): r = r + a * (1 - 2.2 * np.abs(perlin(p * (2.03 ** o), seed + o))); n += a; a *= 0.5
    return r / n
def sstep(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def mix(a, b, t): return a + (b - a) * t

# ---------------------------------------------------------------- sdf
def curve(pts, n=24):
    """Catmull-Rom through pts (k,m)"""
    P = np.asarray(pts, float); 
    if len(P) == 2: return P[0] + (P[1] - P[0]) * np.linspace(0, 1, n)[:, None]
    E = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]]); out = []; seg = len(P) - 1
    for t in np.linspace(0, seg, n):
        i = min(int(t), seg - 1); u = t - i; a, b, c, d = E[i:i + 4]
        out.append(0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u ** 3))
    return np.array(out)
def smin(a, b, k):
    if k <= 0: return np.minimum(a, b)
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1); return b + (a - b) * h - k * h * (1 - h)
def smax(a, b, k): return -smin(-a, -b, k)
class Field:
    def __init__(s, lo, hi, h):
        s.lo, s.h = np.array(lo, float), h; s.n = np.ceil((np.array(hi, float) - s.lo) / h).astype(int) + 1; s.D = np.full(s.n, 0.05, F)
        s.ax = [(s.lo[i] + h * np.arange(s.n[i])).astype(F) for i in range(3)]
    def _box(s, lo, hi):
        a = np.clip(np.floor((np.asarray(lo) - s.lo) / s.h).astype(int), 0, s.n); b = np.clip(np.ceil((np.asarray(hi) - s.lo) / s.h).astype(int) + 1, 0, s.n)
        if np.any(b <= a): return None, None, None, None
        sl = tuple(slice(a[i], b[i]) for i in range(3)); return sl, s.ax[0][sl[0]][:, None, None], s.ax[1][sl[1]][None, :, None], s.ax[2][sl[2]][None, None, :]
    def op(s, d, sl, k, mode):
        cur = s.D[sl]
        s.D[sl] = smin(cur, d, k) if mode == 'add' else smax(cur, -d, k) if mode == 'sub' else smax(cur, d, k)
    def tube(s, pts, rad, k=0.01, mode='add', n=None, flat=None):
        """pts control points, rad per control point; flat=(axis, squash<1) narrows the section along axis"""
        P = np.asarray(pts, float); R = np.broadcast_to(np.asarray(rad, float), (len(P),)); C = curve(np.hstack([P, R[:, None]]), n or max(2, (len(P) - 1) * 7 + 1)); m = 0.02 + 2 * k; best = None
        lo, hi = (C[:, :3] - C[:, 3:]).min(0) - m, (C[:, :3] + C[:, 3:]).max(0) + m; sl, X, Y, Z = s._box(lo, hi)
        if sl is None: return s
        for a, b in zip(C[:-1], C[1:]):
            ab = b[:3] - a[:3]; L = max(1e-12, ab @ ab); dx, dy, dz = X - F(a[0]), Y - F(a[1]), Z - F(a[2]); t = np.clip((dx * F(ab[0]) + dy * F(ab[1]) + dz * F(ab[2])) / F(L), 0, 1)
            ex, ey, ez = dx - t * F(ab[0]), dy - t * F(ab[1]), dz - t * F(ab[2]); q = ex * ex + ey * ey + ez * ez
            if flat is not None: ax = np.asarray(flat[0], float); ax = ax / np.linalg.norm(ax); g = ex * F(ax[0]) + ey * F(ax[1]) + ez * F(ax[2]); q = q + g * g * F(1 / flat[1] ** 2 - 1); d = (np.sqrt(q) - (F(a[3]) + t * F(b[3] - a[3]))) * F(flat[1] ** 0.5)
            else: d = np.sqrt(q) - (F(a[3]) + t * F(b[3] - a[3]))
            best = d if best is None else np.minimum(best, d)
        s.op(best, sl, k, mode); return s
    def ell(s, c, r, k=0.01, mode='add', R=None):
        """ellipsoid; R rows are its axes"""
        c, r = np.asarray(c, float), np.asarray(r, float); m = 0.02 + 2 * k + (r.max() if R is not None else r); sl, X, Y, Z = s._box(c - m, c + m)
        if sl is None: return s
        x, y, z = X - F(c[0]), Y - F(c[1]), Z - F(c[2])
        if R is not None: R = np.asarray(R, F); x, y, z = x * R[0, 0] + y * R[0, 1] + z * R[0, 2], x * R[1, 0] + y * R[1, 1] + z * R[1, 2], x * R[2, 0] + y * R[2, 1] + z * R[2, 2]
        k0 = np.sqrt((x / F(r[0])) ** 2 + (y / F(r[1])) ** 2 + (z / F(r[2])) ** 2); k1 = np.sqrt((x / F(r[0] ** 2)) ** 2 + (y / F(r[1] ** 2)) ** 2 + (z / F(r[2] ** 2)) ** 2) + F(1e-6)
        s.op(k0 * (k0 - 1) / k1, sl, k, mode); return s
    def sample(s, p):
        """trilinear value"""
        g = np.clip((np.asarray(p) - s.lo) / s.h, 0, s.n - 1.001); i = g.astype(int); f = g - i; r = 0
        for a in (0, 1):
            for b in (0, 1):
                for c in (0, 1): r = r + s.D[i[..., 0] + a, i[..., 1] + b, i[..., 2] + c] * (f[..., 0] if a else 1 - f[..., 0]) * (f[..., 1] if b else 1 - f[..., 1]) * (f[..., 2] if c else 1 - f[..., 2])
        return r
    def grad(s, p, e=None):
        e = e or s.h; p = np.asarray(p, float); g = np.stack([s.sample(p + np.eye(3)[i] * e) - s.sample(p - np.eye(3)[i] * e) for i in range(3)], -1); return g / (np.linalg.norm(g, axis=-1, keepdims=True) + 1e-9)
    def project(s, p, off=0.0, it=6):
        p = np.array(p, float)
        for _ in range(it): p = p - s.grad(p) * (s.sample(p) - off)[..., None]
        return p
    def mesh(s, iso=0.0): return surface_nets(s.D - F(iso), s.lo, s.h)
def surface_nets(D, lo, h):
    I = D < 0; n = np.array(D.shape); c = np.zeros(n - 1, np.int8)
    for a in (0, 1):
        for b in (0, 1):
            for d in (0, 1): c += I[a:n[0] - 1 + a, b:n[1] - 1 + b, d:n[2] - 1 + d]
    act = (c > 0) & (c < 8); idx = np.full(act.shape, -1, np.int64); cells = np.argwhere(act); idx[act] = np.arange(len(cells)); acc = np.zeros((len(cells), 3)); cnt = np.zeros(len(cells))
    co = [(a, b, d) for a in (0, 1) for b in (0, 1) for d in (0, 1)]
    for u in range(8):
        for v in range(u + 1, 8):
            A, B = np.array(co[u]), np.array(co[v])
            if abs(A - B).sum() != 1: continue
            a, b = D[tuple((cells + A).T)], D[tuple((cells + B).T)]; m = (a < 0) != (b < 0); t = a[m] / (a[m] - b[m]); acc[m] += A + (B - A) * t[:, None]; cnt[m] += 1
    V = lo + (cells + acc / cnt[:, None]) * h; Q = []
    for ax in range(3):
        o1, o2 = [(1, 2), (2, 0), (0, 1)][ax]; sl0 = [slice(None)] * 3; sl1 = [slice(None)] * 3; sl0[ax] = slice(0, -1); sl1[ax] = slice(1, None); a, b = I[tuple(sl0)], I[tuple(sl1)]
        e = np.argwhere(a != b); ok = np.all([(e[:, o] > 0) & (e[:, o] < n[o] - 1) for o in (o1, o2)], axis=0); e = e[ok]; fl = a[tuple(e.T)]; d1, d2 = np.zeros(3, int), np.zeros(3, int); d1[o1] = 1; d2[o2] = 1
        q = np.stack([idx[tuple((e - d1 - d2).T)], idx[tuple((e - d2).T)], idx[tuple(e.T)], idx[tuple((e - d1).T)]], 1); q[~fl] = q[~fl][:, ::-1]; Q.append(q)
    return V, np.concatenate(Q)
def vnormals(V, Fq):
    n = np.zeros_like(V); Fq = np.asarray(Fq)
    if Fq.shape[1] == 4: fn = np.cross(V[Fq[:, 2]] - V[Fq[:, 0]], V[Fq[:, 3]] - V[Fq[:, 1]])
    else: fn = np.cross(V[Fq[:, 1]] - V[Fq[:, 0]], V[Fq[:, 2]] - V[Fq[:, 0]])
    for c in range(Fq.shape[1]): 
        for a in range(3): n[:, a] += np.bincount(Fq[:, c], fn[:, a], len(V))
    return n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-12)
def smooth(V, Fq, it=1, k=0.5, w=None):
    Fq = np.asarray(Fq); m = Fq.shape[1]; e = np.concatenate([Fq[:, [i, (i + 1) % m]] for i in range(m)]); e = np.concatenate([e, e[:, ::-1]]); cnt = np.bincount(e[:, 0], minlength=len(V))[:, None]; V = V.copy()
    for _ in range(it): a = np.stack([np.bincount(e[:, 0], V[e[:, 1], i], len(V)) for i in range(3)], 1) / np.maximum(cnt, 1); V += (a - V) * (k if w is None else k * w[:, None])
    return V

# ---------------------------------------------------------------- blender glue
def bl():
    import bpy; return bpy
def reset():
    b = bl(); b.ops.wm.read_factory_settings(use_empty=True); return b
def to_object(name, V, Fq, col=None):
    b = bl(); me = b.data.meshes.new(name); V = np.asarray(V); 
    if isinstance(Fq, np.ndarray): Fq = Fq.tolist()
    me.from_pydata(V.tolist(), [], Fq); me.update(); o = b.data.objects.new(name, me); (col or b.context.scene.collection).objects.link(o); return o
def from_object(o, tri=True):
    me = o.data; V = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', V); me.calc_loop_triangles(); T = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('vertices', T); return V.reshape(-1, 3), T.reshape(-1, 3)
def activate(o):
    b = bl(); b.ops.object.select_all(action='DESELECT'); o.select_set(True); b.context.view_layer.objects.active = o
def decimate(V, Fq, target, sym=False):
    o = to_object('dec', V, Fq); m = o.modifiers.new('d', 'DECIMATE'); ntri = sum(len(f) - 2 for f in (Fq if isinstance(Fq, list) else Fq.tolist())); m.ratio = min(1, target / ntri); m.use_collapse_triangulate = True; activate(o); b = bl(); b.ops.object.modifier_apply(modifier='d'); r = from_object(o); b.data.objects.remove(o); return r
