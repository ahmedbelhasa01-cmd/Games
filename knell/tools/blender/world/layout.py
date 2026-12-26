"""Colliders, anchors and gameplay metadata -> public/models/world/world.json. Run: python -I layout.py"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import json, math
import numpy as np
from dims import *
OUT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../../../public/models/world/world.json'))
BODY, FOOT, CAM = 1, 2, 4; ALL = 7
cols = []; r3 = lambda a: [round(float(v), 3) for v in np.asarray(a, float).ravel()]
def box(x0, x1, y0, y1, z0, z1, l=ALL, s='stone', tag=None):
    cols.append(dict(k='b', c=r3([(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2]), h=r3([abs(x1 - x0) / 2, abs(y1 - y0) / 2, abs(z1 - z0) / 2]), l=l, s=s, **({'t': tag} if tag else {})))
def obox(c, h, yaw, l=ALL, s='stone', pitch=0.0, roll=0.0, tag=None):
    cy, sy, cp, sp, cr, sr = math.cos(yaw / 2), math.sin(yaw / 2), math.cos(pitch / 2), math.sin(pitch / 2), math.cos(roll / 2), math.sin(roll / 2)
    qy = (0, sy, 0, cy); qx = (sp, 0, 0, cp); qz = (0, 0, sr, cr)
    def mul(a, b): return (a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1], a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0], a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3], a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2])
    q = mul(mul(qy, qx), qz); cols.append(dict(k='b', c=r3(c), h=r3(h), q=[round(v, 5) for v in q], l=l, s=s, **({'t': tag} if tag else {})))
def cyl(x, y0, y1, z, r, l=ALL, s='stone', tag=None): cols.append(dict(k='c', c=r3([x, (y0 + y1) / 2, z]), h=r3([(y1 - y0) / 2, r]), l=l, s=s, **({'t': tag} if tag else {})))
def mesh(v, f, l=ALL, s='stone', tag=None): cols.append(dict(k='m', v=r3(v), i=[int(a) for a in np.asarray(f).ravel()], l=l, s=s, **({'t': tag} if tag else {})))
def quad(a, b, c, d, l=ALL, s='stone'): mesh([a, b, c, d], [0, 1, 2, 0, 2, 3], l, s)
def grid(fn, xs, zs, l, s, keep=None):
    X, Z = np.meshgrid(xs, zs, indexing='ij'); Y = fn(X, Z); V = np.stack([X, Y, Z], -1).reshape(-1, 3); nz = len(zs); F = []
    for i in range(len(xs) - 1):
        for j in range(nz - 1):
            if keep and not keep((xs[i] + xs[i + 1]) / 2, (zs[j] + zs[j + 1]) / 2): continue
            a, b, c, d = i * nz + j, i * nz + j + 1, (i + 1) * nz + j + 1, (i + 1) * nz + j; F += [a, b, c, a, c, d]
    mesh(V, F, l, s)
def steps(axis, a0, a1, y0, y1, n, w0, w1, s='stone', ramp=True, ext=0.0):
    """visible steps are FOOT only; capsules glide over a BODY|CAM ramp through the tread centres. axis 'x' or 'z', a0->a1 climbs or falls from y0 to y1."""
    V = []; F = []; dy = (y1 - y0) / n; da = (a1 - a0) / n
    def P(a, y, w): return (a, y, w) if axis == 'x' else (w, y, a)
    def q(p): b = len(V); V.extend(p); F.extend([b, b + 1, b + 2, b, b + 2, b + 3])
    for i in range(n):
        top = y0 + (i + 0.5) * dy; b0, b1 = a0 + i * da, a0 + (i + 1) * da; q([P(b0, top, w0), P(b0, top, w1), P(b1, top, w1), P(b1, top, w0)])
        prev = y0 if i == 0 else top - dy; q([P(b0, prev, w0), P(b0, prev, w1), P(b0, top, w1), P(b0, top, w0)])
    q([P(a1, y1 - dy / 2, w0), P(a1, y1 - dy / 2, w1), P(a1, y1, w1), P(a1, y1, w0)])
    mesh(V, F, FOOT, s)
    if ramp: V = [P(a0, y0, w0), P(a0, y0, w1), P(a1, y1, w1), P(a1, y1, w0)]; mesh(V, [0, 1, 2, 0, 2, 3], BODY | CAM, s)
def polywall(pts, y0, y1, l=BODY, s='stone', close=False):
    """invisible curtain"""
    n = len(pts); m = n if close else n - 1; V = []; F = []
    for (x, z) in pts: V += [(x, y0, z), (x, y1, z)]
    for i in range(m): a = i * 2; b = ((i + 1) % n) * 2; F += [a, b, b + 1, a, b + 1, a + 1]
    mesh(V, F, l, s, tag='curtain')

# ================================================================= A
w = A['wall']; H = 7.0
mesh([(-5.6, 0, -9), (5.6, 0, -9), (5.6, 0, 7.0), (-5.6, 0, 7.0)], [0, 2, 1, 0, 3, 2], ALL, 'stone')
box(A['x1'], A['x1'] + w, -1, H, A['z0'] - w, 7.0); box(A['x0'] - w, A['x0'], -1, H, A['z0'] - w, 7.0); box(A['x0'], A['x1'], -1, H, A['z0'] - w, A['z0'])
for s in (1, -1): box(*sorted((s * A['arch_half'], s * A['x1'])), -1, H, A['z1'], A['z1'] + 1.0)
box(-5.4, 5.4, 6.2, 9.2, -9, 1.0, CAM)                                       # surviving vault
for z in (-3.35, 1.3):
    for s in (1, -1): cyl(s * 4.52, 0, 5, z, 0.3, BODY | FOOT)
VIG = (1.3, 1.5); cyl(VIG[0], 0, 0.5, VIG[1], 0.46, BODY | FOOT); cyl(VIG[0], 0.5, 1.9, VIG[1], 0.2, BODY | FOOT, 'metal')
GRAVE = dict(x=2.55, z=-4.9, hx=0.48, hz=1.12, d=0.6)
# ================================================================= B
xs = np.arange(-11, 11.01, 0.5); zs = np.arange(7, 34.01, 0.5)
onst = lambda x, z: abs(x) < B['sthalf'] and B['st0'] < z < B['st1']
flat = lambda x, z: hB(x, z)
grid(flat, xs, zs, FOOT, 'dirt', keep=lambda x, z: not onst(x, z) and not abs(x) < 2)
grid(flat, np.array([-2., 2.]), np.array([7, 14.]), ALL, 'stone'); grid(flat, np.array([-2., 2.]), np.array([18, 34.]), ALL, 'stone')
grid(flat, xs, zs, BODY | CAM, 'dirt', keep=lambda x, z: not onst(x, z) and not abs(x) < 2)
steps('z', B['st0'], B['st1'], 0, -2, 12, -B['sthalf'], B['sthalf'])
quad((-2, 0, 7), (2, 0, 7), (2, 0, 6.9), (-2, 0, 6.9))
wx = B['x1']
for (z0, z1, h) in ((6.0, 11, 4.2), (11, 16.5, 3.0), (16.5, 21, 1.6), (21, 23.8, 2.8), (26.2, 30.5, 2.2), (30.5, 35.4, 2.6)): box(wx, wx + 1.0, -4, h, z0, z1)
box(wx, wx + 1.0, BC['y0'] + 3.3, 2.8, 23.8, 26.2, FOOT | CAM)
for (z0, z1, h) in ((6.0, 9.5, 3.8), (9.5, 14, 2.0), (14, 19.5, 3.2), (19.5, 23, 0.3), (23, 28.5, -0.6), (28.5, 35.4, 1.8)): box(-wx - 1.0, -wx, -4, h, z0, z1)
for s in (1, -1): box(*sorted((s * 5.4, s * 12.0)), -1, 3.4, 6.0, 7.0)
polywall([(-11, 7), (-11, 34)], -4, 9); polywall([(11, 7), (11, 23.8)], -4, 9); polywall([(11, 26.2), (11, 34)], -4, 9); polywall([(-11, 7.0), (-5.4, 7.0)], -1, 9); polywall([(5.4, 7.0), (11, 7.0)], -1, 9)
# gate wall
gz0, gz1 = GATE['z0'], GATE['z1']
for (x0, x1, h) in ((1.7, 4.2, 3.2), (4.2, 7.5, 2.6), (7.5, 12, 1.6), (-4.0, -1.7, 3.6), (-7, -4.0, 2.4), (-12, -7, 1.2)): box(x0, x1, -4, h, gz0, gz1)
box(-1.7, 1.7, GATE['y'] + 3.62, 3.0, gz0, gz1, FOOT | CAM)
polywall([(-12, 34.7), (-1.7, 34.7)], -3, 9); polywall([(1.7, 34.7), (12, 34.7)], -3, 9)
box(-1.7, 1.7, -2, 1.6, 34.45, 34.75, ALL, 'metal', tag='gate')
for s in (1, -1): box(*sorted((s * 1.62, s * 1.86)), -2, 1.6, 32.85, 34.5, BODY | FOOT, 'metal', tag='gateLeaf')
quad((-1.8, -2, 33.9), (1.8, -2, 33.9), (1.8, -2, 35.5), (-1.8, -2, 35.5))
# boat wreck against the east wall
BOAT = dict(x=-8.55, y=-2.0, z=22.0, yaw=0.16, L=8.6)
obox((BOAT['x'], -1.25, BOAT['z']), (1.15, 1.05, 3.3), BOAT['yaw'], BODY | FOOT, 'wood'); obox((BOAT['x'] + math.sin(BOAT['yaw']) * 3.6, -1.1, BOAT['z'] + math.cos(BOAT['yaw']) * 3.6), (0.6, 1.0, 0.9), BOAT['yaw'], BODY | FOOT, 'wood')
# ================================================================= B -> C covered stair
z0, z1 = BC['z0'], BC['z1']
quad((10.9, -2, z0), (BC['xs'], -2, z0), (BC['xs'], -2, z1), (10.9, -2, z1)); steps('x', BC['xs'], BC['xe'], -2, -5, 18, z0, z1)
box(12.0, 16.0, -6, 1.2, z0 - 0.9, z0); box(12.0, 16.0, -6, 1.2, z1, z1 + 0.9)
yc = BC['clear']; V = [(11.9, -2 + yc, z0), (11.9, -2 + yc, z1), (16.1, -5 + yc + 0.55, z1), (16.1, -5 + yc + 0.55, z0)]; mesh(V, [0, 1, 2, 0, 2, 3], FOOT | CAM)
# ================================================================= C
x0, x1, z0, z1 = C['x0'], C['x1'], C['z0'], C['z1']; gx0, gx1, gz0, gz1 = C['gx0'], C['gx1'], C['gz0'], C['gz1']; y = C['y']; g = C['garth']
for r in ((x0, x1, z0, gz0), (x0, x1, gz1, z1), (x0, gx0, gz0, gz1), (gx1, x1, gz0, gz1)): mesh([(r[0], y, r[2]), (r[1], y, r[2]), (r[1], y, r[3]), (r[0], y, r[3])], [0, 2, 1, 0, 3, 2])
ins = 0.42; q0 = [(gx0, gz0), (gx1, gz0), (gx1, gz1), (gx0, gz1)]; q1 = [(gx0 + ins, gz0 + ins), (gx1 - ins, gz0 + ins), (gx1 - ins, gz1 - ins), (gx0 + ins, gz1 - ins)]
V = [(a, y, b) for a, b in q0] + [(a, g, b) for a, b in q1]; Fq = []
for i in range(4): j = (i + 1) % 4; Fq += [i, j, 4 + j, i, 4 + j, 4 + i]
mesh(V, Fq, ALL, 'stone'); mesh(V[4:], [0, 2, 1, 0, 3, 2], ALL, 'wet')
top = 0.4
box(x0 - 1, x0, y - 1, top, z0 - 1, BC['z0']); box(x0 - 1, x0, y - 1, top, BC['z1'], z1 + 1); box(x0 - 1, x0, y + 3.65, top, BC['z0'], BC['z1'], FOOT | CAM)
box(x1, x1 + 1, y - 1, top, z0 - 1, z1 + 1); box(x0, x1, y - 1, top, z0 - 1, z0)
box(x0, CD['x0'], y - 1, top, z1, z1 + 1); box(CD['x1'], x1, y - 1, top, z1, z1 + 1); box(CD['x0'], CD['x1'], y + CD['h'], top, z1, CD['z1'], FOOT | CAM)
ARC = dict(n=5); arc = []
for k in range(ARC['n'] + 1):
    for (ax, az) in ((gx0 + (gx1 - gx0) * k / 5, gz0), (gx0 + (gx1 - gx0) * k / 5, gz1), (gx0, gz0 + (gz1 - gz0) * k / 5), (gx1, gz0 + (gz1 - gz0) * k / 5)):
        if (round(ax, 2), round(az, 2)) not in arc: arc.append((round(ax, 2), round(az, 2)))
for (ax, az) in arc:
    corner = ax in (gx0, gx1) and az in (gz0, gz1)
    if corner: box(ax - 0.36, ax + 0.36, y, -1, az - 0.36, az + 0.36, BODY | FOOT)
    else: cyl(ax, y, -2.6, az, 0.26, BODY | FOOT)
# spandrel wall above the arcade blocks the camera, the openings do not
for (a0, a1, b0, b1) in ((gx0, gx1, gz0 - .3, gz0 + .3), (gx0, gx1, gz1 - .3, gz1 + .3), (gx0 - .3, gx0 + .3, gz0, gz1), (gx1 - .3, gx1 + .3, gz0, gz1)): box(a0, a1, y + 3.3, -0.7, b0, b1, FOOT | CAM)
box(C['cx'] - 0.62, C['cx'] + 0.62, g, y + 0.32, C['cz'] - 1.2, C['cz'] + 1.2, BODY | FOOT)
# ================================================================= C -> D
box(CD['x0'] - 1.6, CD['x0'], y - 1, top, z1 + 1, CD['z1']); box(CD['x1'], CD['x1'] + 1.6, y - 1, top, z1 + 1, CD['z1']); quad((CD['x0'], y, z1), (CD['x1'], y, z1), (CD['x1'], y, CD['z1']), (CD['x0'], y, CD['z1']))
# ================================================================= D
x0, x1, z0, z1 = D['x0'], D['x1'], D['z0'], D['z1']; w = D['wall']; H = 6.4
mesh([(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)], [0, 2, 1, 0, 3, 2])
box(x0 - w, CD['x0'], y - 1, H, z0 - w + 0.0, z0); box(CD['x1'], x1 + w, y - 1, H, z0 - w, z0); box(CD['x0'], CD['x1'], y + CD['h'], H, z0 - w, z0, FOOT | CAM)
box(x1, x1 + w, y - 1, H, z0, z1 + w); box(x0, x1, y - 1, -1.6, z1, z1 + w); box(x0, x1, -1.6, H, z1, z1 + w, BODY | FOOT)
box(x0 - w, x0, y - 1, H, z0, DE['z0']); box(x0 - w, x0, y - 1, H, DE['z1'], z1 + w); box(x0 - w, x0, y - 1, 0, DE['z0'], DE['z1']); box(x0 - w, x0, DE['h'], H, DE['z0'], DE['z1'], FOOT | CAM)
for px in D['px']:
    for pz in D['pz']: cyl(px, y, D['spring'] + 1, pz, 0.52, ALL)
steps('z', DST['zs'], DST['ze'], y, 0, 30, DST['x0'], DST['x1']); quad((DST['x0'], 0, DST['ze']), (DST['x1'], 0, DST['ze']), (DST['x1'], 0, z1), (DST['x0'], 0, z1)); quad((x0 - w, 0, DE['z0']), (x0, 0, DE['z0']), (x0, 0, DE['z1']), (x0 - w, 0, DE['z1']))
sx = DST['x1']; mesh([(sx, y, DST['zs']), (sx, y, z1), (sx, 0, z1), (sx, 0, DST['ze'])], [0, 1, 2, 0, 2, 3], ALL, 'bone')
V = [(sx - 0.03, y - 0.2, DST['zs'] + .6), (sx - 0.03, 0, DST['ze']), (sx - 0.03, 0, z1), (sx - 0.03, 1.1, z1), (sx - 0.03, 1.1, DST['ze']), (sx - 0.03, y + 1.1, DST['zs'] + .6)]; mesh(V, [0, 1, 4, 0, 4, 5, 1, 2, 3, 1, 3, 4], BODY)
# altar on two steps
AL = dict(x=25.0, z=63.2)
for k, (hx, hz, yy) in enumerate(((3.0, 2.2, 0.17), (2.4, 1.6, 0.34))): box(AL['x'] - hx, AL['x'] + hx, y - 0.2, y + yy, AL['z'] - hz, AL['z'] + hz + 1.2, FOOT)
V = []; F_ = []  # BODY apron over the altar steps
for (hx, z_a, yy) in ((3.25, AL['z'] - 2.5, 0.0), (2.4, AL['z'] - 1.65, 0.34)): V += [(AL['x'] - hx, y + yy, z_a), (AL['x'] + hx, y + yy, z_a), (AL['x'] + hx, y + yy, z1), (AL['x'] - hx, y + yy, z1)]
F_ = [0, 5, 1, 0, 4, 5, 1, 6, 2, 1, 5, 6, 3, 7, 4, 3, 4, 0, 4, 6, 5, 4, 7, 6]; mesh(V, F_, BODY)
box(AL['x'] - 1.3, AL['x'] + 1.3, y, y + 1.38, AL['z'] - 0.05, AL['z'] + 1.15, BODY | FOOT)
# ================================================================= E
P = [np.array(p) for p in E['p']]; L_, R_ = [], []
for i, p in enumerate(P):
    d = (P[min(i + 1, 3)] - P[max(i - 1, 0)]); d = d / np.linalg.norm(d); n = np.array([-d[1], d[0]]); a = P[i] - P[i - 1] if i else P[1] - P[0]; a = a / np.linalg.norm(a); k = 1 / max(0.6, float(np.dot(n, [-a[1], a[0]]))); L_.append(p + n * E['half'] * k); R_.append(p - n * E['half'] * k)
V = []; F_ = []
for a, b in zip(L_, R_): V += [(a[0], 0, a[1]), (b[0], 0, b[1])]
for i in range(3): a = i * 2; F_ += [a, a + 2, a + 3, a, a + 3, a + 1]
mesh(V, F_, ALL)
for side in (L_, R_):
    pts = [tuple(p) for p in side[:3]]
    # stop where the bridge meets the landing
    a, b = np.array(side[2]), np.array(side[3]); t = (F['landhalf'] - a[0]) / (b[0] - a[0]) if b[0] != a[0] else 0; pts2 = [p for p in pts if p[0] > F['landhalf']]; q = np.array(pts2[-1]); nx = np.array(side[len(pts2)]); t = (F['landhalf'] - q[0]) / (nx[0] - q[0]); pts2.append(tuple(q + (nx - q) * t)); polywall([(14.6, pts2[0][1])] + pts2, -1, 2.6); (E.setdefault('ends', [])).append(pts2[-1])
# ================================================================= F
h = F['half']; quad((-h, -2, 35.4), (h, -2, 35.4), (h, -2, F['flat']), (-h, -2, F['flat'])); steps('z', F['s0'], F['s1'], -2, 0, 12, -h, h)
lh = F['landhalf']; quad((-lh, 0, F['land0']), (lh, 0, F['land0']), (lh, 0, F['land1']), (-lh, 0, F['land1']))
prev = F['land1']
for (a, b, ya, yb) in FL:
    if a > prev: quad((-h, ya, prev), (h, ya, prev), (h, ya, a), (-h, ya, a))
    steps('z', a, b, ya, yb, 12, -h, h); prev = b
quad((-5, 6, prev), (5, 6, prev), (5, 6, 91.5), (-5, 6, 91.5))
e0 = sorted(E['ends'], key=lambda p: p[1])
polywall([(-h, 35.4), (-h, F['land0']), (-lh, F['land0']), (-lh, F['land1']), (-h, F['land1']), (-h, FL[2][1]), (-4.6, FL[2][1]), (-4.6, 87)], -3, 9)
polywall([(h, 35.4), (h, F['land0']), (lh, F['land0']), (lh, e0[0][1])], -3, 9); polywall([(lh, e0[1][1]), (lh, F['land1']), (h, F['land1']), (h, FL[2][1]), (4.6, FL[2][1]), (4.6, 87)], -3, 9)
fy = FOG['y']
for s in (1, -1): box(*sorted((s * FOG['half'], s * 4.6)), fy - 1, fy + 5.6, FOG['z0'], FOG['z1']); polywall([(s * 4.6, 87), (s * 4.2, 90.2)], fy - 1, fy + 5)
box(-1.85, 1.85, fy + FOG['h'], fy + 7, FOG['z0'], FOG['z1'], FOOT | CAM); box(-1.85, 1.85, fy - 0.5, fy + 5.4, 86.9, 87.1, BODY | CAM, 'stone', tag='fog')
# ================================================================= G
n = 64; V = [(0, 6, 109)] + [(math.sin(2 * math.pi * i / n) * G['rf'], 6, 109 + math.cos(2 * math.pi * i / n) * G['rf']) for i in range(n)]; mesh(V, sum(([0, 1 + i, 1 + (i + 1) % n] for i in range(n)), []))
R = G['r'] + 0.36; half = math.asin(4.2 / R); ring = [(math.sin(a) * R, 109 + math.cos(a) * R) for a in np.linspace(math.pi + half, math.pi - half + 2 * math.pi, 72)]; polywall(ring, 5, 12)

# puddles that sound wet: discs a hair above the floor (also used by the floor shader through vertex colour)
PUD = [(0.6, 10.6, 1.1), (-1.0, 20.3, 1.3), (1.6, 28.4, 1.5), (-3.2, 105.0, 2.4), (6.0, 113.5, 2.8), (-9.0, 116.0, 2.6), (4.5, 98.5, 2.0), (0.5, 121.5, 2.2), (12.0, 105.5, 1.8), (28.0, 47.6, 1.8), (22.6, 52.8, 1.5), (26.6, 57.4, 1.6), (17.6, 33.6, 1.2), (31.8, 26.0, 1.3), (-1.4, 57.0, 1.3), (0.8, 76.6, 1.2), (-0.6, 37.2, 1.2)]
for (px, pz, r) in PUD:
    yy = 6 if pz > 84 else (0 if px < 10 and pz < 14 else -2 if px < 10 and pz < 39 else 0 if px < 10 and pz < 61 else 4 if px < 10 else -5); yy = 2 if (pz == 76.6 and False) else yy
    V = [(px, yy + 0.006, pz)] + [(px + math.sin(k * math.pi / 5) * r * 0.8, yy + 0.006, pz + math.cos(k * math.pi / 5) * r * 0.8) for k in range(10)]; mesh(V, sum(([0, 1 + i, 1 + (i + 1) % 10] for i in range(10)), []), FOOT, 'wet', tag='puddle')

PI = math.pi
anchors = dict(wake=(0, 0, -4.5, 0), vigil=(VIG[0], 0, VIG[1], PI), vigilRest=(0.62, 0, 0.62, math.atan2(VIG[0] - 0.62, VIG[1] - 0.62)), gate=(0, -2, 34, 0), gateLever=(2.15, -2, 35.95, PI),
    greatsword=(25, C['y'] + 0.32, 28.0, PI), pike=(25, C['y'] + 1.39, 63.42, PI), fogGate=(0, 6, 86.0, 0), fogInside=(0, 6, 91.6, 0), arena=(0, 6, 109, 0), bossSpawn=(0, 6, 119.5, PI),
    b1=(-2.2, -2, 22.6, PI), b2=(3.4, -2, 27.2, PI), b3=(-6.8, -2, 28.0, math.atan2(6.8, -12.0)), c1=(22.4, C['garth'], 25.6, -1.2), c2=(28.2, C['garth'], 31.0, -2.2), c3=(32.3, -5, 30.0, -1.7), d1=(25, -5, 56.6, PI), d2=(31.6, -5, 49.0, -2.6),
    e1=(11.6, 0, 63.73, 1.04), e2=(7.2, 0, 61.13, 1.04))
areas = [dict(id='vigil', name='The Vigil Chapel', b=[-6, 6, -3, 14, -10, 7]), dict(id='processional', name='The Processional', b=[-12, 12, -5, 12, 7, 35]), dict(id='cloister', name='The Drowned Cloister', b=[12, 36, -9, -0.5, 17, 39]),
    dict(id='nave', name='The Ossuary Nave', b=[14.6, 36, -9, 12, 39, 68]), dict(id='gallery', name="The Mourners' Gallery", b=[4.6, 14.6, -3, 12, 52, 70]), dict(id='belfry', name='The Belfry', b=[-24, 24, 3, 40, 88.5, 140]), dict(id='stair', name='The Long Stair', b=[-6, 5.2, -5, 20, 35, 88.5])]
if __name__ == '__main__':
    js = dict(anchors={k: [round(float(x), 4) for x in v] for k, v in anchors.items()}, areas=areas, killY=KILL_Y, arena=[0, 6, 109, 19], colliders=cols, puddles=PUD)
    extra = OUT.replace('world.json', 'dressing.json')
    json.dump(js, open(OUT, 'w'), separators=(',', ':')); print('colliders', len(cols), 'bytes', os.path.getsize(OUT))
