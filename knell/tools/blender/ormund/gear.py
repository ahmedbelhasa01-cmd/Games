"""Everything he carries: the oak yoke, the halo of a broken bell-wheel, hanging bells and chains, and the clapper maul.
Trim rectangles index the shared gear atlas (see tex_gear.py)."""
from lib import *
from mesh import *
def R(x0, y0, x1, y1): return (x0 / 2048, y0 / 2048, x1 / 2048, y1 / 2048)
# atlas (pixels, v up): oak, wheel wood, small-bell outer/inner, clapper bulb, haft, iron band, rope, plain iron, end grain
UV = dict(oak=R(8, 8, 2040, 392), wheel=R(8, 408, 1272, 600), bello=R(8, 616, 1016, 1112), belli=R(1032, 616, 2040, 856), bulb=R(8, 1128, 1272, 2040), haft=R(1288, 1128, 1656, 2040), band=R(1288, 408, 2040, 504), rope=R(1288, 520, 2040, 600), iron=R(1672, 1128, 2040, 1656), grain=R(1672, 1672, 2040, 2040), link=R(1032, 872, 2040, 968), dark=R(1032, 984, 1520, 1112), barn=R(1536, 984, 2040, 1112))
YOKE = curve([(.83, 1.428, -.292), (.64, 1.456, -.297), (.41, 1.476, -.306), (.16, 1.492, -.322), (0, 1.496, -.328), (-.16, 1.494, -.322), (-.44, 1.494, -.304), (-.72, 1.500, -.284)], 33)
def yat(x): i = np.interp(-x, -YOKE[:, 0], np.arange(len(YOKE))); return np.array([np.interp(i, np.arange(len(YOKE)), YOKE[:, k]) for k in range(3)])
def yoke_h(x): return .106 + .046 * np.exp(-(np.asarray(x) / .20) ** 4) - .012 * sstep(.45, .8, np.abs(x))
def yoke_w(x): return .088 + .016 * np.exp(-(np.asarray(x) / .22) ** 4) - .008 * sstep(.45, .8, np.abs(x))
def link(c, d, side, L=.050, w=.0165, r=.0060, seg=5):
    """one forged oval link centred at c, long axis d, flat normal side"""
    d = np.asarray(d, float) / np.linalg.norm(d); s = np.asarray(side, float); s = s - d * (s @ d); s /= np.linalg.norm(s); a = np.arange(9) / 8 * 2 * np.pi; b = np.cross(d, s); hl = L / 2 - r
    C = np.stack([np.sign(np.sin(q)) * (hl - w + r) * (abs(np.sin(q)) > .2) + np.sin(q) * (w - r) for q in a]); D = np.cos(a) * (w - r); P = np.asarray(c) + C[:, None] * d + D[:, None] * b
    p = sweep(P, r, seg, UV['link'], caps=False, up=s); return p
def chain(p0, d, n, L=.050, bones=None, r=.0060, w=.0165, pitch=.80):
    out = []; d = np.asarray(d, float) / np.linalg.norm(d)
    for i in range(n): c = np.asarray(p0) + d * (L * pitch * (i + .5)); q = link(c, d, (1, 0, .3) if i % 2 else (0, .2, 1), L, w, r); out.append(q.bone(bones[i] if bones else 'yoke'))
    return out
SB = [(1.0, 0), (1.005, .03), (.985, .09), (.90, .20), (.80, .36), (.725, .60), (.685, .92), (.655, 1.14), (.57, 1.28), (.40, 1.36), (.16, 1.39)]
def small_bell(r, top, bone, seg=20, h=1.0, dent=0):
    """clapperless; top = where it hangs from"""
    k = r; pr = np.array([(a * r, b * r * h) for a, b in SB]); H = pr[-1, 1] + .30 * r; o = lathe(pr, seg, UV['bello'], flip=False); inn = pr.copy(); inn[:, 0] = np.maximum(pr[:, 0] - r * .13, .001); inn[-1, 1] -= .1 * r; i = lathe(inn[[0, 3, 5, 7, 9, 10]], seg, UV['belli'], flip=True); lip = lathe([pr[0], inn[0]], seg, UV['dark'], flip=True)
    loop = sweep(np.array([(np.cos(a) * r * .24, pr[-1, 1] - .02 * r + np.sin(a) * r * .32, 0) for a in np.linspace(-.1, np.pi + .1, 7)]), r * .072, 5, UV['iron']); ps = [o, i, lip, loop]
    for p in ps:
        if dent: # knocked out of round
            n = perlin(p.V / r * 1.3 + dent * 7.7); p.V[:, [0, 2]] *= (1 + .10 * n)[:, None]
        p.xf(t=np.asarray(top) - [0, H, 0]); p.bone(bone)
    return ps, H
STR = [] # strands exported for the runtime: name, anchor bone, rest points, radius, mass, what hangs on the end
def hang(name, anchor, n, r, L=.050, dent=1, h=1.0, seg=20):
    a = np.asarray(anchor, float); st = a - [0, .012, 0]; bones = [f'{name}_{i}' for i in range(n + 1)]; ps = chain(st, (0, -1, 0), n, L, bones[:n], r=.0060 * (1 + (r > .09) * .35), w=.0165 * (1 + (r > .09) * .2)); top = st - [0, L * .8 * n, 0]; b, H = small_bell(r, top, bones[n], dent=dent, h=h, seg=seg); pts = [st - [0, L * .8 * i, 0] for i in range(n + 1)] + [top - [0, H, 0]]
    STR.append(dict(name=name, anchor='yoke', pts=np.array(pts).tolist(), bones=bones, r=[.012] * n + [r * .55, r * .95], m=[.2] * n + [r * 14, r * 26], bell=r)); return ps + b
def dangle(name, anchor, n, d=(0, -1, 0), L=.050, r=.0060):
    a = np.asarray(anchor, float); bones = [f'{name}_{i}' for i in range(n)]; ps = chain(a, d, n, L, bones, r=r); d = np.asarray(d, float) / np.linalg.norm(d); STR.append(dict(name=name, anchor='yoke', pts=[(a + d * L * .8 * i).tolist() for i in range(n + 1)], bones=bones, r=[.012] * (n + 1), m=[.3] * n + [.4], bell=0)); return ps
def staple(x, w=.022, drop=.018):
    c = yat(x); h = yoke_h(x) / 2; z = c[2]; P = [c + [-w, h * .2, .0], c + [-w, -h, 0], c + [-w * .7, -h - drop * .7, 0], c + [0, -h - drop, 0], c + [w * .7, -h - drop * .7, 0], c + [w, -h, 0], c + [w, h * .2, 0]]; return sweep(curve(P, 11), .0068, 5, UV['iron']).bone('yoke'), c + [0, -h - drop, 0]
def hoop(x, wd=.03, over=.006, th=.004):
    """flat iron strap round the beam"""
    c0, c1 = yat(x + wd / 2), yat(x - wd / 2); return box_sweep([c0, c1], [yoke_w(x) + 2 * over] * 2, [yoke_h(x) + 2 * over] * 2, UV['band'], bev=.22).bone('yoke')
def yoke():
    ps = []; x = YOKE[:, 0]; jig = 1 + .05 * perlin(np.stack([x * 7, x * 0 + .3, x * 0], 1)); b = box_sweep(YOKE, yoke_w(x) * jig, yoke_h(x) * jig, UV['oak'], bev=.24, up=(0, 1, 0)); m = 13
    # the right end is snapped: rake the last rings into splinters
    V = b.V; n = len(YOKE); 
    for i in (n - 1, n - 2):
        ring = np.arange(i * m, i * m + m); s = perlin(np.stack([np.arange(12) * 1.7, np.full(12, .5 + i), np.zeros(12)], 1)); s = np.append(s, s[0]); V[ring, 0] -= (s * .16 + .01) * (1 if i == n - 1 else .35)
        c = V[ring].mean(0); V[ring, 1:] = c[1:] + (V[ring, 1:] - c[1:]) * (.72 if i == n - 1 else .95)
    ps.append(b.bone('yoke'))
    for e in (0, n - 1): ring = np.arange(e * m, e * m + 12); c = V[ring].mean(0) - [(.05 if e else 0) * -1, 0, 0]; P = np.vstack([V[ring], c]); a = np.arange(12) / 12 * 2 * np.pi; g = UV['grain']; uv = np.vstack([np.stack([.5 + .48 * np.cos(a), .5 + .48 * np.sin(a)], 1), [[.5, .5]]]) * [g[2] - g[0], g[3] - g[1]] + g[:2]; T = [[k, (k + 1) % 12, 12] if e == 0 else [(k + 1) % 12, k, 12] for k in range(12)]; ps.append(Part(P, T, uv).bone('yoke'))
    for x_, w_ in ((.765, .038), (.545, .026), (.205, .034), (-.205, .034), (-.385, .026), (-.595, .032)): ps.append(hoop(x_, w_))
    # iron cheek plates and bolts at the head block
    for x_ in (.11, -.11): c = yat(x_); ps.append(box_sweep([c + [0, yoke_h(x_) / 2 + .012, .0], c - [0, yoke_h(x_) / 2 + .012, .0]], .038, yoke_w(x_) + .016, UV['band'], bev=.2, up=(0, 0, 1)).bone('yoke'))
    for x_ in (.205, -.205, .11, -.11, .765): c = yat(x_); ps.append(lathe([(.0165, 0), (.015, .010), (.007, .014), (.0001, .014)], 6, UV['iron']).xf(R=rotm((1, 0, 0), -np.pi / 2), t=c + [0, 0, -yoke_w(x_) / 2 - .010]).bone('yoke'))
    s, a = staple(.72); ps += [s] + hang('ba', a, 2, .148, L=.062, dent=1, seg=24)
    s, a = staple(.515); ps += [s] + hang('bb', a, 4, .080, dent=2)
    s, a = staple(.385, w=.016); ps += [s] + hang('bc', a, 1, .044, L=.040, dent=3, seg=14)
    s, a = staple(-.35); ps += [s] + hang('bd', a, 3, .104, L=.056, dent=4)
    s, a = staple(-.52); ps += [s] + dangle('ca', a - [0, .010, 0], 6)  # this one lost its bell
    s, a = staple(-.64, w=.018); ps.append(s)  # and this one lost even its chain
    # rope lashings that bind the yoke to him
    for x_, k, sl in ((.30, 4, .3), (-.27, 3, -.2), (.045, 3, .1), (-.06, 2, -.1)):
        for i in range(k):
            c = yat(x_ + (i - k / 2) * .0165); h, w = yoke_h(x_) / 2 + .010, yoke_w(x_) / 2 + .010; a = np.linspace(0, 2 * np.pi, 13); sq = lambda v: np.sign(v) * np.abs(v) ** .55; P = c + np.stack([sl * .02 * np.sin(a) + perlin(np.stack([a, a * 0 + i, a * 0 + x_], 1)) * .004, sq(np.cos(a)) * h, sq(np.sin(a)) * w], 1); ps.append(sweep(P, .0082, 6, UV['rope'], tile=.13, caps=False).bone('yoke'))
    return ps
def wheel(c=(-.02, 1.61, -.400), r=.470, gone=((-2.35, -1.05), (.55, .95)), tilt=-.07):
    """the bell-wheel he used to ring from, lashed to his back; its broken rim stands behind the bell like a saint's halo"""
    ps = []; c = np.array(c); Rm = rotm((1, 0, 0), tilt); P = lambda a, q, z=0: c + Rm @ np.array([np.sin(a) * q, np.cos(a) * q, z]); keep = []; arcs = [(.95, 2 * np.pi - 2.35), (2 * np.pi - 1.05, 2 * np.pi + .55)]
    for a0, a1 in arcs:
        n = max(4, int((a1 - a0) * r / .05)); a = np.linspace(a0, a1, n); C = np.array([P(t, r + .006 * np.sin(t * 5)) for t in a]); w = np.full(n, .064); h = np.full(n, .046); h[[0, -1]] *= .45; w[[0, -1]] *= .6; b = box_sweep(C, w, h, UV['wheel'], bev=.25, up=C[0] - c); ps.append(b.bone('yoke'))
        for t in np.arange(a0 + .25, a1 - .1, .62): C = np.array([P(t - .035, r), P(t + .035, r)]); ps.append(box_sweep(C, .074, .056, UV['band'], bev=.25, up=C[0] - c).bone('yoke'))
    for i in range(8):
        a = i * np.pi / 4 + .18; full = any(a0 < a + 2 * np.pi * k < a1 for a0, a1 in arcs for k in (0, 1)); q = r - .01 if full else r * [.62, .5, .74, .55, .66, .45, .58, .7][i]; C = np.array([P(a, .04), P(a, q * .5), P(a + (0 if full else .02), q)]); ps.append(box_sweep(C, [.040, .034, .031 if full else .010], [.042, .036, .033 if full else .011], UV['wheel'], bev=.25, up=(0, 0, 1)).bone('yoke'))
    ps.append(lathe([(.0001, -.044), (.062, -.040), (.074, -.028), (.074, .028), (.062, .040), (.0001, .044)], 10, UV['iron']).xf(R=Rm @ rotm((1, 0, 0), np.pi / 2), t=c).bone('yoke')); return ps
CLAP = [(.0001, 1.402), (.036, 1.398), (.056, 1.382), (.062, 1.355), (.055, 1.325), (.044, 1.290), (.043, 1.250), (.050, 1.222), (.074, 1.210), (.078, 1.192), (.066, 1.180), (.094, 1.166), (.142, 1.138), (.176, 1.098), (.191, 1.050), (.193, 1.014), (.184, .972), (.166, .925), (.143, .878), (.120, .832), (.099, .786), (.081, .738), (.068, .690), (.060, .640)]
def clapper():
    """weapon space: grip centre at origin, +Y to the head, +X the striking face"""
    ps = []; pr = np.array(CLAP)[::-1]; b = lathe(pr, 28, UV['bulb'], th0=-np.pi / 2); V = b.V; y = V[:, 1]; bulb = sstep(.80, .95, y) * (1 - sstep(1.10, 1.17, y)); f = np.maximum(0, V[:, 0]) / .19 # the face is beaten flat, the back bulges and is knocked about
    V[:, 0] -= bulb * np.maximum(0, V[:, 0] - .145) * .72; V[:, 2] *= 1 - .17 * bulb; n = perlin(np.stack([V[:, 0] * 9, V[:, 1] * 9, V[:, 2] * 9], 1)); V[:, [0, 2]] *= (1 + .060 * n * bulb)[:, None]; ps.append(b)
    ys = np.array([-.62, -.52, -.40, -.26, -.18, -.14, .14, .18, .34, .46, .56, .64, .70]); rr = np.array([.031, .029, .0275, .0275, .030, .0295, .0285, .032, .038, .044, .050, .058, .055]); P = np.stack([.004 * np.sin(ys * 5), ys, .003 * np.cos(ys * 7)], 1); P[(ys > -.2) & (ys < .2), 0] *= .3; P[(ys > -.2) & (ys < .2), 2] *= .3; ps.append(sweep(P, rr, 9, UV['haft'], up=(0, 0, 1)))
    for y0, w_, r_ in ((.655, .034, .074), (.615, .018, .066), (.49, .026, .053), (.315, .030, .044), (.20, .016, .039), (-.205, .020, .036), (-.585, .035, .037)): ps.append(sweep([(0, y0 - w_ / 2 - .003, 0), (0, y0 - w_ / 2, 0), (0, y0 + w_ / 2, 0), (0, y0 + w_ / 2 + .003, 0)], [r_ * .86, r_, r_, r_ * .86], 9, UV['band'], up=(0, 0, 1)))
    # rope-served grips
    for a, c in ((-.13, .13), (-.545, -.30)):
        t = np.linspace(0, 1, int((c - a) / .0125) * 7); y = a + (c - a) * t; th = (y - a) / .0125 * 2 * np.pi; r_ = .0272 + .0042; H = np.stack([np.cos(th) * r_, y, np.sin(th) * r_], 1); ps.append(sweep(H, .0070, 5, UV['rope'], tile=.13, caps=True))
    # eye and stub of chain at the butt
    ps.append(sweep(np.array([(np.sin(a) * .030, -.655 - np.cos(a) * .034, 0) for a in np.linspace(0, 2 * np.pi, 11)]), .0095, 6, UV['iron'], caps=False)); return [merge(ps)]
CL_CH = dict(anchor=(0, -.685, 0), n=5, L=.052)
if __name__ == '__main__':
    from preview import clay; O = sys.argv[1]; y = merge(yoke()); w = merge(wheel()); c = clapper()[0]; print('yoke', len(y.T), 'wheel', len(w.T), 'clapper', len(c.T), flipcheck(y), flipcheck(w), flipcheck(c)); print([(s['name'], len(s['pts'])) for s in STR])
    print([round(flipcheck(p) * 1e6, 2) for p in yoke()][:60])
    ms = [(p.V, p.T) for p in (y, w)]; clay(O + 'gear1.png', ms, [((0, 1.4, 5), (0, 1.45, 0), 1.75), ((-3, 2.2, -4), (0, 1.45, 0), 1.75)], (900, 620)); clay(O + 'gear2.png', [(c.V, c.T)], [((0, .35, 5), (0, .33, 0), 2.1), ((5, .35, 0), (0, .33, 0), 2.1), ((3, 2, 3), (0, 1.0, 0), .75), ((3, .5, 3), (0, 0, 0), .5)], (450, 620))
