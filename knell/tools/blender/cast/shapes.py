# Sculpted things: faces and masks as height fields over a head-shaped shell, plates, bells.
from garment import *
G2 = lambda x, z, cx, cz, sx, sz: np.exp(-((x - cx) / sx) ** 2 - ((z - cz) / sz) ** 2)
def face_h(x, z, kind, k=1.0):
    """relief in metres over the smooth shell; x across, z from the eye line. kinds: mask (iron), skull (bone mask), corpse"""
    ax = np.abs(x); sm = lambda a, b, v: sstep(a, b, v)
    if kind == 'mask':
        h = 0.0065 * G2(ax, z, 0.028, 0.019, 0.022, 0.0075) - 0.0060 * G2(ax, z, 0.031, 0.0, 0.019, 0.010); nz = sm(0.012, -0.004, z) * sm(-0.056, -0.042, z); h += nz * (0.009 + 0.011 * sm(0.0, -0.040, z)) * np.exp(-(ax / (0.0075 + 0.005 * sm(-0.01, -0.044, z))) ** 2)
        h += 0.006 * G2(ax, z, 0.045, -0.030, 0.018, 0.016) - 0.006 * G2(ax, z, 0.040, -0.066, 0.016, 0.022) + 0.005 * G2(x, z, 0, -0.106, 0.018, 0.014) + 0.0035 * G2(ax, z, 0.008, -0.068, 0.017, 0.0045) + 0.003 * G2(ax, z, 0.0, -0.079, 0.015, 0.005) - 0.003 * G2(ax, z, 0.0, -0.0732, 0.022, 0.0022); return h * k
    if kind == 'skull':
        h = 0.007 * G2(ax, z, 0.030, 0.026, 0.024, 0.010) - 0.021 * np.clip(1.25 * G2(ax, z, 0.031, 0.0, 0.019, 0.0165), 0, 1) - 0.016 * np.clip(1.3 * G2(ax, z, 0.0055, -0.036, 0.0085, 0.013), 0, 1) + 0.008 * G2(x, z, 0, -0.008, 0.009, 0.013) + 0.009 * G2(ax, z, 0.050, -0.026, 0.014, 0.010) - 0.015 * G2(ax, z, 0.046, -0.062, 0.014, 0.024) + 0.004 * G2(x, z, 0, -0.068, 0.026, 0.014)
        h += -0.0022 * np.exp(-((z + 0.069) / 0.002) ** 2) * sm(0.034, 0.028, ax) + 0.006 * G2(x, z, 0, -0.108, 0.022, 0.013); return h * k
    h = 0.006 * G2(ax, z, 0.030, 0.021, 0.022, 0.009) - 0.0175 * np.clip(1.2 * G2(ax, z, 0.032, -0.001, 0.0165, 0.0125), 0, 1); nz = sm(0.010, -0.006, z) * sm(-0.054, -0.040, z); h += nz * (0.006 + 0.015 * sm(0.0, -0.038, z)) * np.exp(-(ax / (0.0065 + 0.0065 * sm(-0.014, -0.042, z))) ** 2) + 0.004 * G2(ax, z, 0.013, -0.043, 0.006, 0.006)
    h += 0.008 * G2(ax, z, 0.052, -0.022, 0.016, 0.011) - 0.014 * G2(ax, z, 0.045, -0.062, 0.017, 0.026) - 0.005 * G2(ax, z, 0.066, 0.022, 0.014, 0.02); mo = G2(x, z, 0, -0.088, 0.0215, 0.0225); h += -0.034 * np.clip(1.9 * mo - 0.35, 0, 1) + 0.006 * np.clip(1 - np.abs(mo - 0.40) / 0.22, 0, 1) + 0.007 * G2(x, z, 0, -0.130, 0.020, 0.012) - 0.004 * np.exp(-((ax - 0.024 - 0.25 * np.clip(-z - 0.045, 0, 1)) / 0.004) ** 2) * sm(-0.035, -0.05, z) * sm(-0.115, -0.09, z); return h * k
def head_shell(kind, c=(0, 0.01, 1.70), w=0.079, d=0.098, top=0.122, bot=-0.128, rows=46, cols=48, arc=1.0, jaw=0.62, relief=1.0, taper=1.0, ex=2.15, off=0.0):
    """egg of half width w and half depth d around c (eye line height), front -Y. arc 1 = whole head, less = only a mask over that share of the circle. returns grid (R, C, 3)"""
    v = np.linspace(0, 1, rows); v = v if arc < 1 else 0.5 - 0.5 * np.cos(np.linspace(0.0, math.pi, rows)) * 0.6 + (v - 0.5) * 0.4; z = top + (bot - top) * v; u = np.linspace(-1, 1, cols) if arc < 1 else np.arange(cols) / cols * 2 - 1; u = np.sign(u) * np.abs(u) ** (1.0 if arc < 1 else 1.35); P = np.zeros((rows, cols, 3)); R0 = P.copy()
    for i in range(rows):
        t = z[i] / top if z[i] > 0 else -z[i] / bot; s = (1 - np.clip(abs(t), 0, 1) ** (2.6 if z[i] > 0 else 3.4)) ** (0.5 if z[i] > 0 else 0.55); j = 1 - (1 - jaw) * sstep(-0.02, bot * 0.95, z[i]) if z[i] < 0 else 1; s = max(s, 0.03) if arc >= 1 else max(s, 0.55); a = u * math.pi * arc; ca, sa = np.cos(a), np.sin(a); q = (np.abs(ca) ** ex + np.abs(sa) ** ex) ** (-1 / ex); jb = 1 - 0.30 * sstep(-0.02, bot, z[i]) * (ca < 0)  # nape
        x = w * s * j * taper * sa * q; y = -d * (s * (0.25 + 0.75 * j) if z[i] < 0 else s) * ca * q * np.where(ca < 0, jb, 1); P[i] = np.stack([x, y, np.full(cols, z[i])], 1)
    n = np.cross(np.gradient(P, axis=1), np.gradient(P, axis=0)); n /= np.linalg.norm(n, axis=2, keepdims=True) + 1e-9; n *= np.sign(np.sum(n * P, 2, keepdims=True)); fr = sstep(0.1, 0.75, -n[..., 1]); h = face_h(P[..., 0], P[..., 2], kind, relief) * fr; dv = n * 0.35 + np.array([0, -1.0, 0]) * 0.65; return P + dv * h[..., None] + n * off + np.asarray(c)
def shell(P, thick, mat, closed=False, inner=True):
    """plate: outer grid P plus an inner skin and rims. returns merge()-style part list"""
    R, C = P.shape[:2]; n = np.cross(np.gradient(P, axis=1), np.gradient(P, axis=0)); n /= np.linalg.norm(n, axis=2, keepdims=True) + 1e-9; n *= np.sign(np.sum(n * (P - P.reshape(-1, 3).mean(0)), 2).mean() or 1)
    Q_ = P - n * thick; o = [(*loft(P, closed), mat)]
    if inner: o.append((*loft(Q_[::-1], closed), mat))
    if not closed: rim = np.concatenate([P[0], P[1:, -1], P[-1, ::-1][1:], P[::-1, 0][1:-1]]); r2 = np.concatenate([Q_[0], Q_[1:, -1], Q_[-1, ::-1][1:], Q_[::-1, 0][1:-1]]); o.append((*loft(np.stack([rim, r2]), True), mat))
    else: o += [(*loft(np.stack([P[k], Q_[k]]), True), mat) for k in (0, -1)]
    return o
def bent_plate(c, axis, out, r0, r1, h, arc=100, rows=5, cols=9, bulge=0.012, flare=0.0, hem=None):
    """curved lame: section of a cone round `axis` at c, centred on direction out; length h along the axis"""
    a = np.asarray(axis, float); a /= np.linalg.norm(a); o = np.asarray(out, float); o -= a * (o @ a); o /= np.linalg.norm(o); s = np.cross(a, o); P = []
    for i, v in enumerate(np.linspace(0, 1, rows)): r = r0 + (r1 - r0) * v + bulge * math.sin(math.pi * v) + flare * v ** 3; P.append([np.asarray(c) + a * (v * h + (hem(x) * v if hem else 0)) + (o * math.cos(math.radians(x)) + s * math.sin(math.radians(x))) * r for x in np.linspace(-arc / 2, arc / 2, cols)])
    return np.array(P)
def bell(c, h=0.085, r=0.036, up=(0, 0, 1), seg=16, mat=1, strap=None):
    """hand-bell body, hollow, no clapper; c = crown"""
    u = np.asarray(up, float); u /= np.linalg.norm(u); t = np.cross(u, [1, 0, 0.3]); t /= np.linalg.norm(t); b = np.cross(u, t); prof = [(0.0, 0.10), (0.02, 0.44), (0.09, 0.56), (0.30, 0.60), (0.60, 0.68), (0.82, 0.83), (0.95, 1.0), (1.0, 1.02), (1.0, 0.93), (0.80, 0.74), (0.45, 0.58), (0.15, 0.46), (0.10, 0.05)]; a = np.arange(seg) / seg * 2 * math.pi; return np.array([[np.asarray(c) - u * z * h + r * k * (t * math.cos(x) + b * math.sin(x)) for x in a] for z, k in prof])
