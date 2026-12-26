"""The great bell: relief bands, an inscription, black patina, verdigris runs, salt and barnacle scars, the lips of the crack."""
from texlib import *
import bell as BL
from build import EUV, BELL_K
from scipy.spatial import cKDTree
def text_band(w, h, s, size, seed=3):
    from PIL import Image, ImageDraw, ImageFont; f = ImageFont.truetype('/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf', size); im = Image.new('L', (w * 2, h), 0); d = ImageDraw.Draw(im); W = sum(d.textlength(c, font=f) for c in s); gap = (w * 2 - W) / len(s); x = 0; rs = np.random.RandomState(seed)
    for c in s: d.text((x + gap / 2, h / 2 + rs.uniform(-2, 2)), c, 255, font=f, anchor='lm'); x += d.textlength(c, font=f) + gap
    return np.asarray(im.resize((w, h), Image.LANCZOS), F) / 255
def patina(h, w, H, mx, my, seed, runs=None, salt=None, soot=None, bare=None):
    """bronze that has stood in sea air for three hundred years; H relief in metres. returns colour, height, rough, metal"""
    big, mid, fine = noise(h, w, 420, seed=seed), noise(h, w, 90, seed=seed + 1), noise(h, w, 14, beta=.9, seed=seed + 2); pit = np.maximum(0, fine * .6 + mid * .5 - 1.15); c = cav(H, 5, .0012); cw = cav(H, 22, .0022)
    v = big * .55 + mid * .45 + fine * .16 - c * .5 - cw * .7 + (0 if runs is None else runs * 1.5); ver = sstep(.62, 1.25, v); crust = sstep(1.15, 1.9, v); H = H - pit * .00045 + ver * .00022 * (1 + .5 * fine) + crust * .0004
    C = np.empty((h, w, 3), F); C[:] = rgb(52, 45, 35); lay(C, rgb(80, 66, 44), u01(mid + fine * .5) * .55); lay(C, rgb(30, 27, 24), sstep(.1, 1.4, -big) * .75); wear = sstep(.15, .75, c * .75 + cw * .5 + mid * .12) * (1 - ver); lay(C, rgb(156, 118, 70), wear * .75); R = .50 + .09 * fine * .5 + .10 * u01(big); R = mix(R, .30, wear * .8); M = np.full((h, w), .92, F)
    if bare is not None: C = lay(C, rgb(172, 126, 74), bare * .8); R = mix(R, .33, bare); ver = ver * (1 - bare)
    lay(C, rgb(66, 88, 78), ver * .88); lay(C, rgb(112, 138, 126), crust * .75); lay(C, rgb(40, 52, 46), ver * sstep(.2, 1, -fine) * .4); R = mix(R, .88, ver); M = M * (1 - ver * .9); C *= (1 - .55 * np.clip(pit * 2, 0, 1))[..., None]
    if soot is not None: lay(C, rgb(17, 15, 14), soot); R = mix(R, .93, soot * .8); M = M * (1 - soot * .85)
    if salt is not None: s = sstep(.35, 1.0, salt + fine * .22 + mid * .25 - .25); lay(C, rgb(176, 172, 160), s * .8); R = mix(R, .95, s); M = M * (1 - s); H = H + s * .0004
    C *= (1 + .14 * c + .10 * fine * .5)[..., None]; return C, H, R, M
def outer(a):
    g = EUV['outer']; h, w = a.size(g); per = 2 * np.pi * BL.RM; mx, my = per * .93 * BELL_K / w, BL.SMAX * BELL_K / h; s = (np.arange(h) + .5) / h * BL.SMAX; y = BL.prof(s)[1]; Y = np.repeat(y[:, None], w, 1).astype(F); x = ((np.arange(w) + .5) / w - .5) * per
    bd = lambda c, r: np.sqrt(np.maximum(0, 1 - ((Y - c) / r) ** 2)); H = np.zeros((h, w), F)
    for c, r, k in ((.030, .006, .0034), (.044, .0035, .0022), (.108, .0035, .0024), (.117, .0065, .0040), (.126, .0035, .0024), (.279, .0032, .0024), (.2875, .0055, .0036), (.3365, .0055, .0036), (.345, .0032, .0024), (.374, .005, .0032)): H = np.maximum(H, bd(c, r) * k)
    j0, j1 = np.argmin(abs(y - .292)), np.argmin(abs(y - .332)); H[j0:j1] += np.flipud(np.fliplr(np.flipud(np.fliplr(text_band(w, j1 - j0, '\u2720VIVOS\u00b7VOCO\u00b7MORTVOS\u00b7PLANGO\u00b7FVLGVRA\u00b7FRANGO', int((j1 - j0) * 1.05))))))[::-1] * .0030
    # a frieze of drowned mourners: hooded niches between the lower bands
    u = (x / per * 34) % 1 - .5; t = np.clip((Y - .131) / .043, 0, 1); nic = np.abs(u)[None] if u.ndim == 1 else np.abs(u); arch = np.maximum(np.abs(np.broadcast_to(u, (h, w))) / .40, 0) ** 2 + np.maximum(0, (t - .55) / .45) ** 2; inz = (Y > .129) & (Y < .176); H += np.where(inz, (sstep(.80, .98, arch) * (1 - sstep(1.05, 1.28, arch))) * .0022, 0)
    U = np.broadcast_to(u, (h, w)); body = (np.abs(U) / (.22 - .10 * t)) ** 2; head = ((U / .085) ** 2 + ((t - .66) / .16) ** 2); H += np.where(inz, np.sqrt(np.maximum(0, 1 - body)) * .0024 * (t < .62) + np.sqrt(np.maximum(0, 1 - head)) * .0032, 0); H = np.maximum(H, bd(.180, .0035) * .0024)
    H = blur(H, 1.0); n0 = noise(h, w, 260, seed=40); H = H * (.55 + .45 * sstep(-1.1, -.2, n0)) + n0 * .0006 + noise(h, w, 50, seed=41) * .00022  # cast skin, worn relief
    # distance to the cracks as they stand now
    CP, CW, CE = BL.crack_graph(); q, r = [], []
    for i, j in CE: k = np.linspace(0, 1, 7)[:, None]; q.append(CP[i] * (1 - k) + CP[j] * k); r.append(CW[i, 0] * (1 - k[:, 0]) + CW[j, 0] * k[:, 0])
    q, r = np.vstack(q), np.concatenate(r); ys, xs = np.mgrid[0:h:4, 0:w:4]; pts = np.stack([x[xs.ravel()], s[ys.ravel()]], 1); D = np.full(len(pts), 9.0)
    for kx in (-per, 0, per): d, i = cKDTree(q + [kx, 0]).query(pts, k=6); D = np.minimum(D, (d - r[i] * .32).min(1))
    D = nd.zoom(D.reshape(ys.shape), 4, order=1)[:h, :w].astype(F); wob = noise(h, w, 60, seed=43) * .004; near = 1 - sstep(.0, .055, D + wob); lipc = 1 - sstep(.001, .010, D + wob * .6); big = nd.zoom(cKDTree(q[r > .02]).query(pts)[0].reshape(ys.shape), 4, order=1)[:h, :w] < .16
    H -= lipc * .0010 * (1 + .5 * noise(h, w, 20, seed=44)); H += (1 - np.abs(2 * sstep(.004, .02, D + wob) - 1)) * .0006
    # verdigris weeps down from every ledge
    st = u01(noise(h, w, 160, (9, 1), 1.0, seed=45)); drip = np.zeros((h, w), F)
    for c, L in ((.374, .10), (.336, .11), (.279, .13), (.180, .06), (.108, .08)): d = (c - Y) / L; drip = np.maximum(drip, np.where(d > 0, np.exp(-d * (1.2 + 5 * (1 - st))) * sstep(.45, .9, st), 0))
    lo = np.clip(1 - Y / .10, 0, 1); th = np.broadcast_to(x / BL.RM, (h, w)); col = np.exp(-((th + 1.25) / .6) ** 2); salt = lo * (.55 + .8 * col) + noise(h, w, 200, seed=46) * .16 - .1; bare = np.exp(-((Y - .018) / .014) ** 2) * sstep(-.2, .9, noise(h, w, 260, (2, 1), seed=47)) * .9; soot = np.clip(near * .92 * (.55 + .45 * u01(noise(h, w, 80, seed=48))) + .5 * near * big, 0, 1) * (1 - lipc * .55)
    C, H, R, M = patina(h, w, H, mx, my, 50, drip, salt, soot, np.maximum(bare, lipc * .6)); bs = spots(h, w, 900, 5, 17, 49, sy=mx / my, dens=np.clip(lo * 1.2 * (.15 + col), 0, 1)); ring = bs * (1 - bs) * 4; H += np.where(bs > 0, ring * .0024, 0); lay(C, rgb(158, 154, 142), (bs > .02) * .75); lay(C, rgb(40, 38, 34), sstep(.72, .9, bs)); R = np.where(bs > .02, .9, R); M = np.where(bs > .02, 0, M)
    ao = 1 - .75 * np.clip(-cav(H, 9, .0016), 0, 1); C *= (1 - .35 * sstep(-.6, 1.5, noise(h, w, 600, seed=51)))[..., None]; a.put(g, C, nrm(H, mx, my), ao, R, M)
def rest(a):
    for k, seed in (('inner', 60), ('edge', 70), ('lip', 80), ('crown', 90)):
        g = EUV[k]; h, w = a.size(g); mx = {'inner': .00065, 'edge': .0004, 'lip': .0007, 'crown': .0004}[k]; H = noise(h, w, 60, seed=seed) * .0005
        if k == 'edge': H = noise(h, w, 34, seed=seed) * .0014 + noise(h, w, 9, beta=.6, seed=seed + 5) * .0003
        C, H, R, M = patina(h, w, H, mx, mx, seed, soot=np.full((h, w), {'inner': .93, 'edge': .35, 'lip': .1, 'crown': .12}[k], F), bare=np.full((h, w), {'edge': .55, 'lip': .5}.get(k, 0), F)); a.put(g, C, nrm(H, mx, mx), 1 - .6 * np.clip(-cav(H, 6, .001), 0, 1), R, M, pad=4)
    a.put(EUV['barn'], *barnacles(*a.size(EUV['barn'])))
def barnacles(h, w):
    """v runs from the foot of the cone to the dark mouth"""
    v = (np.arange(h) / h)[:, None] * np.ones((1, w)); u = np.arange(w) / w; rib = np.sin(u * 2 * np.pi * 46 + noise(h, w, 60, seed=5) * .8); H = rib * .0007 * (v < .8) + noise(h, w, 20, seed=6) * .0003; C = np.empty((h, w, 3), F); C[:] = rgb(150, 146, 134); C *= (.78 + .16 * rib + .14 * v)[..., None]; lay(C, rgb(78, 84, 72), (1 - sstep(0, .4, v)) * .7); lay(C, rgb(18, 17, 16), sstep(.78, .86, v)); return C, nrm(H, .0003, .0003), 1 - .5 * (rib < -.3), .92, 0
if __name__ == '__main__':
    a = Atlas(2048); outer(a); rest(a); a.save('bell')
    if len(sys.argv) > 1: sheet_png(['bell'], sys.argv[1], 700)
