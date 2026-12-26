"""Barnacles as real geometry, for the outline: small open cones in colonies."""
from lib import *
from mesh import *
def cone(r, h, seg, rs, g):
    a = np.arange(seg) / seg * 2 * np.pi + rs.uniform(0, 6); j = rs.uniform(.86, 1.14, seg); lean = rs.uniform(-.25, .25, 2) * h; k = lambda q, y: np.stack([np.cos(a) * r * q * j + lean[0] * y, np.full(seg, y * h), np.sin(a) * r * q * j + lean[1] * y], 1)
    V = np.vstack([k(1.12, -.18), k(.80, .55), k(.46, 1), k(.28, .90), [[lean[0] * .4, .25 * h, lean[1] * .4]]]); T = []
    for q in range(3): T += [[q * seg + i, (q + 1) * seg + i, (q + 1) * seg + (i + 1) % seg, q * seg + (i + 1) % seg] for i in range(seg)]
    T = np.array(T); T = np.concatenate([T[:, [0, 1, 2]], T[:, [0, 2, 3]], [[3 * seg + i, 4 * seg, 3 * seg + (i + 1) % seg] for i in range(seg)]]); u = rs.uniform(.05, .8); w, e = g[2] - g[0], g[3] - g[1]; uv = np.vstack([np.stack([g[0] + w * (u + np.abs(np.arange(seg) / seg - .5) * .3), np.full(seg, g[1] + e * v)], 1) for v in (.06, .45, .74, .88)] + [[[g[0] + w * u, g[1] + e * .97]]])
    return Part(V, T, uv)
def colony(P, N, rs, uv, lo=.004, hi=.012, tall=1.0):
    out = []
    for p, n in zip(P, N):
        r = lo + (hi - lo) * rs.uniform() ** 2.0; c = cone(r, r * rs.uniform(.7, 1.2) * tall, 6 if r > (lo + hi) / 2 else 5, rs, uv); n = n + rs.uniform(-.25, .25, 3); n /= np.linalg.norm(n); u = np.cross(n, [.3, .8, .52]); u /= np.linalg.norm(u); c.xf(R=np.stack([u, n, np.cross(u, n)], 1), t=p); out.append(c)
    return out
def scatter(p, dens, n, rs, gap=.009):
    """n points on part p, picked with a per-vertex density, kept apart"""
    V, T, N = p.V, p.T, p.normals().N; a, b, c = V[T[:, 0]], V[T[:, 1]], V[T[:, 2]]; w = np.linalg.norm(np.cross(b - a, c - a), axis=1) * np.maximum(dens, 0)[T].mean(1); t = rs.choice(len(T), n * 4, p=w / w.sum()); u, v = rs.uniform(size=(2, n * 4)); f = u + v > 1; u[f], v[f] = 1 - u[f], 1 - v[f]; P = a[t] + (b - a)[t] * u[:, None] + (c - a)[t] * v[:, None]; Q = N[T[t, 0]]; keep = []
    for i in range(len(P)):
        if len(keep) >= n: break
        if not keep or np.linalg.norm(P[keep] - P[i], axis=1).min() > gap: keep.append(i)
    return P[keep], Q[keep]
