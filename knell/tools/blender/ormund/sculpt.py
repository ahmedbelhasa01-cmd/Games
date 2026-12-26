"""The flesh: one half of a gaunt, over-worked giant, sculpted as a signed distance field (left side, x >= 0; mirrored later)."""
from lib import *
def a3(*v): return np.array(v, float)
def bones_l():
    n = ['upperarm', 'lowerarm', 'hand', 'thigh', 'calf', 'foot', 'ball', 'clavicle']; return {k: J[k + '_l'] for k in n}

GU, GL = 1.16, 1.26  # girth of upper arm and forearm: he has pulled ropes for a hundred years
def arm(f):
    S, E, W = J['upperarm_l'], J['lowerarm_l'], J['hand_l']; q = [1.0]
    def t(p, r, k=.01, **o): return f.tube(p, np.asarray(r) * q[0], k, **o)
    def up(u, y=0, z=0): q[0] = GU; return S + (E - S) * u + a3(0, y, z) * GU
    def lo(u, y=0, z=0): g = mix(GL, 1.04, float(sstep(.45, 1.0, u))); q[0] = g; return E + (W - E) * u + a3(0, y, z) * g
    # bone cores
    t([S, E], [.032, .026], .02); t([E, W], [.028, .021], .02)
    # deltoid: three ropy heads that gather a third of the way down the humerus
    ins = up(.47, .012, .006)
    for a, r in (((.205, 1.512, -.052), .023), ((.222, 1.524, -.082), .026), ((.232, 1.528, -.112), .026), ((.226, 1.520, -.143), .025), ((.212, 1.500, -.170), .023)):
        a = a3(*a); q[0] = 1.12; m = (a + ins) / 2 + a3(.012, .010, (a[2] - S[2]) * .42); t([a, m, ins], [r * .62, r * 1.18, .010], .0075)
    # biceps (front) in two heads, brachialis below it
    t([up(.02, .012, .026), up(.30, .012, .043), up(.55, .012, .048), up(.80, .006, .036), up(.98, .0, .022)], [.012, .025, .031, .021, .008], .008)
    t([up(.05, -.012, .028), up(.30, -.012, .038), up(.55, -.013, .042), up(.80, -.010, .032), up(.99, -.004, .02)], [.010, .020, .027, .018, .007], .008)
    t([up(.45, -.028, .012), up(.72, -.030, .012), up(1.02, -.016, .008)], [.012, .022, .012], .010)
    # triceps: long, lateral, and the flat tendon to the elbow
    t([up(-.02, -.020, -.030), up(.28, -.022, -.044), up(.52, -.022, -.046), up(.78, -.008, -.038)], [.012, .027, .028, .010], .008)
    t([up(.10, .016, -.036), up(.34, .020, -.048), up(.55, .018, -.046), up(.80, .004, -.040)], [.010, .023, .023, .009], .008)
    t([up(.62, .0, -.044), up(.99, -.001, -.038)], [.016, .013], .010, flat=((0, 0, 1), .55))
    # elbow
    f.ell(E + a3(.004, -.002, -.037), (.021, .016, .015), .008); f.ell(E + a3(-.004, .029, -.004), (.018, .013, .017), .010); f.ell(E + a3(-.004, -.030, -.002), (.018, .013, .017), .010)
    f.ell(E + a3(.004, .0, .040), (.022, .016, .010), .012, 'sub')
    # forearm: brachioradialis rolls over the elbow; three extensor strands; heavy flexors; ulna edge
    t([up(.76, .024, .012), lo(.06, .032, .020), lo(.30, .032, .030), lo(.58, .018, .030), lo(.93, .006, .022)], [.009, .020, .025, .014, .006], .0065)
    for y, z, r in ((.036, .004, .018), (.036, -.014, .018), (.026, -.030, .016)): t([lo(-.04, y * .75, z * .7), lo(.18, y, z), lo(.40, y * .96, z), lo(.66, y * .74, z * .8), lo(.97, y * .55, z * .72)], [.007, r, r * .98, r * .55, .0050], .0055)
    for y, z, r in ((-.034, .014, .021), (-.038, -.006, .021), (-.028, -.024, .018)): t([lo(-.05, y * .7, z * .8), lo(.18, y, z * 1.1), lo(.42, y * .92, z), lo(.70, y * .66, z * .7), lo(.98, y * .50, z * .62)], [.008, r, r * .92, r * .52, .0055], .0065)
    t([E + a3(.01, 0, -.036), lo(.35, 0, -.034), lo(.75, .004, -.026), lo(.95, .010, -.024)], [.011, .009, .008, .009], .008)
    f.ell(lo(.965, .014, -.023), (.012, .011, .011), .007); f.ell(lo(.965, .004, .024), (.013, .013, .011), .008)

FNG = ['index', 'middle', 'ring', 'pinky']
def finger_joints(n):
    p = [J[f'{n}_0{i}_l'] for i in (1, 2, 3)]; d = p[2] - p[1]; d /= np.linalg.norm(d); L = {'index': .030, 'middle': .033, 'ring': .031, 'pinky': .026, 'thumb': .034}[n] * HAND; return p + [p[2] + d * L]
def hand(f):
    H = HAND; W = J['hand_l']; t = f.tube
    t([W - a3(.02, 0, 0), W + a3(.035, .001, .004)], [.024, .021], .014, flat=((0, 1, 0), .82))
    for k, n in enumerate(FNG):
        a, b, c, e = finger_joints(n); r = {'index': .0118, 'middle': .0122, 'ring': .0116, 'pinky': .0104}[n] * H
        w0 = W + a3(.022, .004, (a[2] - W[2]) * .42)
        t([w0, (w0 + a) / 2 + a3(0, .004, 0), a + a3(-.004, -.001, 0)], [.013 * H, .0125 * H, .0125 * H], .010)  # metacarpal
        t([w0 + a3(-.01, .013, 0), (w0 + a) / 2 + a3(0, .0165, 0), a + a3(0, .0135, 0)], [.0035, .0032, .0034], .005)  # extensor tendon standing off the back of the hand
        f.ell(a + a3(-.001, .006, 0), (.0135 * H, .0105 * H, .0098 * H), .006)  # knuckle
        t([a, (a + b) / 2, b], [r * .98, r * .90, r * .94], .006); f.ell(b + a3(0, .0025, 0), (.0110 * H, r * .97, r * 1.04), .005)
        t([b, (b + c) / 2, c], [r * .92, r * .84, r * .86], .005); f.ell(c + a3(0, .0020, 0), (.0092 * H, r * .87, r * .95), .004)
        t([c, (c + e) / 2, e - (e - c) * .22], [r * .84, r * .80, r * .70], .005); f.ell(c + (e - c) * .55 + a3(0, -.003, 0), (.0145 * H, r * .66, r * .78), .005)  # pad
        nz = np.cross((e - c) / np.linalg.norm(e - c), (0, 0, 1)); m = c + (e - c) * .62
        f.ell(m + a3(0, r * .72, 0), (.0100 * H, .0030, r * .66), .0012); f.ell(m + a3(.0030, r * .72 + .0042, 0), (.0105 * H, .0030, r * .62), .0015, 'sub')  # nail bed, pared below the quick
        for q, w in ((a + (b - a) * .10, 1.0), (b, .9), (c, .8)): f.ell(q + a3(0, -r * 1.12, 0), (.0022, .0035, r * .8), .003, 'sub')  # palm-side creases
    A, B, C, T = finger_joints('thumb'); r = .0142 * H; u = (T - C) / np.linalg.norm(T - C)
    t([W + a3(.012, -.004, .012), (W + A) / 2 + a3(.004, -.006, .008), A, B], [.013, .017 * H, .0165 * H, r * .98], .012); t([B, (B + C) / 2, C], [r * .96, r * .88, r * .92], .006); f.ell(B, (.016 * H, .0135 * H, .0135 * H), .006)
    t([C, (C + T) / 2, T - u * .010], [r * .92, r * .92, r * .70], .006)
    bk = np.cross(u, np.cross(a3(-.3, .55, .8), u)); bk /= np.linalg.norm(bk); sd = np.cross(u, bk); m = C + (T - C) * .60
    f.ell(m + bk * r * .80, (.0125 * H, .003, r * .70), .0012, 'add', np.stack([u, bk, sd])); f.ell(m + bk * (r * .80 + .0042) + u * .003, (.013 * H, .003, r * .66), .0015, 'sub', np.stack([u, bk, sd]))
    f.ell(W + a3(.058, -.014, .020) * 1.1, (.040, .017, .022), .012); f.ell(W + a3(.066, -.013, -.040), (.046, .015, .017), .012)  # thenar / hypothenar pads
    f.ell(W + a3(.090, -.034, -.006), (.034, .014, .020), .014, 'sub')  # hollow palm
    t([W + a3(.045, .006, .012), A + (B - A) * .7 + a3(-.006, .010, .006)], [.0035, .003], .005)

def torso(f):
    t = f.tube; P, S1, S2, S3, NK = J['pelvis'], J['spine_01'], J['spine_02'], J['spine_03'], J['neck_01']; SH = J['upperarm_l']
    f.ell((0, 1.335, -.045), (.148, .205, .118), .02); f.ell((0, 1.425, -.075), (.165, .125, .105), .05)  # cage and hump
    t([(0, .93, -.045), (0, 1.07, -.032), (0, 1.18, -.036)], [.098, .074, .086], .05, flat=((0, 0, 1), .80))  # sunken waist
    f.ell((0, .935, -.045), (.135, .085, .095), .04); f.ell((.088, 1.005, .008), (.030, .022, .022), .022); f.ell((0, 1.105, .072), (.090, .072, .036), .05, 'sub')  # hollow under the ribs
    t([(0, 1.44, -.06), (0, 1.60, -.045)], [.078, .060], .04)  # neck stump under the bell
    f.ell((0, 1.24, -.040), (.128, .12, .098), .03)
    # rib cage: each rib leaves the spine, falls forward round the side and turns up to the sternum
    for i in range(9):
        y = 1.452 - i * .0315; w = [.108, .130, .143, .149, .150, .147, .140, .129, .114][i]; dz = [.080, .092, .101, .106, .107, .104, .098, .088, .072][i]; drop = .030 + i * .0085; ends = 9 if i < 6 else 7
        pts = [];
        for k in range(ends): 
            th = np.pi * (k / 8.0); pts.append((np.sin(th) * w + .010, y - drop * np.sin(min(th, 1.9)) - (.022 if k > 4 else 0) * (k - 4) / 4 + (max(0, k - 6) * .012 if i < 6 else 0), -.045 - np.cos(th) * dz * (1.03 if k < 4 else 1)))
        t(pts, [.0085] * ends, .0085)
    t([(0, 1.468, .046), (0, 1.40, .062), (0, 1.27, .060)], [.016, .013, .010], .012, flat=((0, 0, 1), .6))  # sternum
    # collar bone, standing clear, with a pit above and below
    t([(.014, 1.500, .040), (.090, 1.507, .044), (.165, 1.514, .006), (.232, 1.522, -.072)], [.0125, .0105, .0100, .0125], .007)
    f.ell((.105, 1.535, -.002), (.055, .020, .030), .016, 'sub'); f.ell((.140, 1.474, .032), (.040, .017, .022), .014, 'sub')
    # pectorals: worn thin, strands running to the arm
    for y, r in ((1.482, .014), (1.455, .017), (1.428, .016), (1.402, .012)): t([(.022, y - .004, .052), (.095, y - .006, .056), (.170, (y + 1.46) / 2, .010), SH + a3(.075, -.008, .034)], [.008, r, r * .95, .008], .0075)
    # trapezius: ropes from the nape out to the shoulder tip, where the yoke has built it up
    for a, m, b, r in (((.022, 1.590, -.060), (.100, 1.552, -.085), (.225, 1.528, -.088), .024), ((.020, 1.560, -.105), (.105, 1.545, -.125), (.232, 1.522, -.120), .027), ((.016, 1.500, -.150), (.110, 1.515, -.158), (.226, 1.508, -.146), .022), ((.012, 1.400, -.166), (.080, 1.440, -.172), (.165, 1.482, -.170), .016), ((.010, 1.300, -.158), (.060, 1.360, -.170), (.130, 1.440, -.172), .012)): t([a, m, b], [r * .7, r, r * .55], .009)
    # shoulder blade
    t([(.085, 1.485, -.172), (.150, 1.500, -.170), (.224, 1.516, -.128)], [.008, .010, .010], .008); t([(.082, 1.482, -.172), (.078, 1.410, -.176), (.112, 1.335, -.158)], [.008, .010, .012], .010)
    f.ell((.128, 1.425, -.160), (.050, .055, .018), .014); f.ell((.052, 1.380, -.186), (.018, .070, .012), .012, 'sub')
    # latissimus: a taut web from the waist to the armpit; serratus fingers
    for y0, x0, r in ((1.10, .040, .014), (1.14, .046, .016), (1.19, .050, .015), (1.25, .060, .013)): t([(x0, y0, -.108), (x0 + .085, y0 + .115, -.122), (.190, 1.385 + (y0 - 1.1) * .25, -.118), SH + a3(.045, -.024, -.016)], [.010, r, r * 1.1, .010], .010)
    for i in range(4): y = 1.345 - i * .034; t([(.150 - i * .004, y + .022, -.080), (.160 - i * .005, y, -.040), (.142 - i * .003, y - .018, .000)], [.007, .011, .005], .006)
    # erectors either side of a spine you could count
    t([(.024, .98, -.112), (.030, 1.10, -.100), (.032, 1.22, -.118), (.028, 1.36, -.160)], [.014, .018, .018, .012], .010)
    for i in range(14): y = 1.030 + i * .0365; z = np.interp(y, [1.03, 1.12, 1.24, 1.36, 1.45, 1.55], [-.112, -.105, -.128, -.166, -.180, -.140]); f.ell((0, y, z), (.0095, .0100, .0140), .007)
    # abdominals gone to cord
    for i, y in enumerate((1.175, 1.130, 1.085, 1.040)): f.ell((.026, y, [.036, .026, .024, .026][i]), (.021, .018, .012), .009)

def leg(f):
    H, K, A, B = J['thigh_l'], J['calf_l'], J['foot_l'], J['ball_l']; t = f.tube; th = lambda u, x=0, z=0: H + (K - H) * u + a3(x, 0, z); sh = lambda u, x=0, z=0: K + (A - K) * u + a3(x, 0, z)
    t([H, K], [.050, .032], .02); t([K, A], [.030, .022], .02)
    for x, z, r in ((.020, .030, .030), (-.016, .032, .028), (.036, -.004, .028), (-.034, .006, .026)): t([th(-.02, x * .8, z * .6), th(.30, x, z), th(.62, x * .85, z * .95), th(.97, x * .55, z * .8)], [.018, r, r * .84, .009], .009)
    for x, z, r in ((.020, -.034, .029), (-.020, -.034, .028)): t([th(.0, x * .5, z * .6), th(.30, x, z), th(.62, x, z), sh(.06, x * 1.3, z * .7)], [.018, r, r * .8, .008], .009)
    f.ell(K + a3(0, .004, .036), (.021, .026, .014), .007); f.ell(K + a3(.024, -.004, 0), (.013, .022, .022), .010); f.ell(K + a3(-.024, -.004, 0), (.013, .022, .022), .010)
    t([K + a3(0, -.030, .032), sh(.4, .003, .030), sh(.92, .004, .028)], [.011, .009, .009], .009)  # shin blade
    for x, z, r in ((.020, -.026, .027), (-.018, -.026, .029)): t([sh(-.04, x * .8, z * .6), sh(.20, x, z), sh(.42, x * .85, z * .9), sh(.80, x * .3, z * .55)], [.010, r, r * .82, .009], .009)
    t([sh(.55, 0, -.022), sh(1.0, 0, -.030), A + a3(0, -.045, -.026)], [.010, .008, .013], .009); f.ell(A + a3(.026, .008, .006), (.012, .015, .014), .008); f.ell(A + a3(-.026, .014, .008), (.012, .015, .014), .008)
def foot(f):
    A, B = J['foot_l'], J['ball_l']; t = f.tube; x = A[0]
    f.ell((x, .036, A[2] - .038), (.034, .036, .040), .02)
    t([A + a3(0, 0, .01), (x + .002, .070, -.020), (x + .006, .036, .060), (x + .008, .026, .095)], [.032, .036, .028, .020], .02); t([(x + .026, .026, -.10), (x + .040, .024, -.01), (x + .038, .020, .066)], [.022, .024, .017], .016); t([(x - .022, .030, -.10), (x - .020, .038, -.01), (x - .022, .024, .070)], [.020, .020, .020], .016)
    for i, (dx, z1, r) in enumerate(((-.026, .146, .0165), (.000, .150, .0125), (.020, .140, .0118), (.037, .126, .0112), (.052, .108, .0108))):
        a = a3(x + dx * .82, .026, .066 - i * .006); b = a3(x + dx, .0225, (z1 + a[2]) / 2 + .004); c = a3(x + dx * 1.04, r * .95, z1); t([a, b, c], [r * 1.02, r * .92, r * .94], .008); f.ell(b + a3(0, r * .5, 0), (r * .8, r * .7, r * .8), .004)
        f.ell(c + a3(0, r * .62, r * .25), (r * .62, .0032, r * .72), .0015); f.ell(c + a3(0, -r * .1, r * .2), (r * .85, r * .8, r * .9), .004)
    f.op(f.ax[1][None, :, None] * 1.0 * np.ones(f.n, F) - F(.0), (slice(None),) * 3, .004, 'sub') if False else None
def flat_sole(f):
    y = f.ax[1][None, :, None]; f.D[:] = smax(f.D, F(.004) - y, .008)
def skin_detail(f):
    """veins lie on the finished surface"""
    S, E, W = J['upperarm_l'], J['lowerarm_l'], J['hand_l']; rs = np.random.RandomState(3)
    def vein(pts, r): 
        c = curve(pts, 26); c += np.stack([perlin(c * 34 + 9.1 * i, i) for i in range(3)], 1) * .012; c = f.project(c, -r * .25); f.tube(c, [r * (1 - .5 * k / 25) for k in range(26)], .0035, n=52)
    up = lambda u, y=0, z=0: S + (E - S) * u + a3(0, y, z); lo = lambda u, y=0, z=0: E + (W - E) * u + a3(0, y, z)
    vein([up(.25, .05, .05), up(.55, .04, .07), up(.85, .035, .05), lo(.15, .05, .03), lo(.45, .05, .03), lo(.85, .035, .02), W + a3(.05, .05, .02)], .0040); vein([up(.75, .02, .06), lo(.02, -.01, .06), lo(.25, -.03, .06), lo(.6, -.03, .05), lo(.95, -.03, .04)], .0034)
    vein([lo(.2, .06, .0), lo(.45, .06, -.02), lo(.7, .05, -.01), W + a3(.0, .05, -.02), W + a3(.07, .05, -.03)], .0032); vein([W + a3(.02, .05, .02), W + a3(.07, .05, .0), W + a3(.11, .05, .012)], .0030); vein([up(.35, .05, .0), up(.6, .05, .03), up(.8, .04, .05)], .0030)

def skin(f, r, keep=.45, off=.0012):
    """stretch a skin over bone and cord: morphological closing (dilate r, erode r), then let part of the anatomy show through"""
    from scipy import ndimage as nd
    h = f.h; pad = int(np.ceil(r / h)) + 2; D = np.pad(f.D, pad, mode='edge'); o = D > 0; e = nd.distance_transform_edt(o).astype(F) * h; e = np.where(o, np.where(np.abs(D) < 1.5 * h, np.maximum(D, 0), e), 0)
    big = e < r; inn = nd.distance_transform_edt(big).astype(F) * h; out = nd.distance_transform_edt(~big).astype(F) * h; C = np.where(big, r - inn, r + out) - off; C = nd.gaussian_filter(C, 1.3); C = C[pad:-pad, pad:-pad, pad:-pad]
    f.D = smin(f.D, C * (1 - keep) + np.minimum(f.D, C + .02) * keep, .004).astype(F); return f
def bulk(f):
    """a bell-ringer's barrel: deepen and widen the chest and fatten shoulders and arms without moving a joint"""
    X, Y, Z = f.ax[0][:, None, None], f.ax[1][None, :, None], f.ax[2][None, None, :]; m = sstep(1.10, 1.27, Y) * (1 - sstep(1.50, 1.59, Y)); a = sstep(.17, .31, X); D = np.empty_like(f.D)
    off = (.017 * sstep(.15, .26, X) * (1 - .45 * sstep(.40, .55, X)) * (1 - sstep(.66, .78, X)) * (Y > 1.3))
    for i in range(0, f.n[0], 24):
        s = slice(i, i + 24); x = X[s]; q = np.broadcast_arrays(x - .10 * m * np.minimum(x, .17) * (1 - a[s]), Y, -.052 + (Z + .052) / (1 + .26 * m * (1 - a[s]))); D[s] = f.sample(np.stack(q, -1)) - off[s]
    f.D = D.astype(F)
def build(lo, hi, h, r):
    f = Field(lo, hi, h); torso(f); arm(f); hand(f); leg(f); foot(f); skin(f, r)
    if hi[0] > .8: skin_detail(f)
    if hi[1] > 1.6: bulk(f)
    if lo[1] < 0: flat_sole(f)
    return f
WINS = {'upper': ((-.02, .84, -.27), (.88, 1.66, .13), .0026, .030), 'hand': ((.80, 1.34, -.21), (1.16, 1.52, .03), .0014, .005), 'leg': ((-.02, -.012, -.19), (.21, 1.05, .19), .0022, .012)}
def fields():
    fn = os.path.join(CACHE, 'fields.npz'); src = os.path.getmtime(__file__); 
    if os.path.exists(fn) and os.path.getmtime(fn) > src and '--fresh' not in sys.argv:
        z = np.load(fn); r = {}
        for k, (lo, hi, h, _) in WINS.items(): f = Field.__new__(Field); f.lo, f.h, f.D = np.array(lo, float), h, z[k]; f.n = np.array(f.D.shape); f.ax = [(f.lo[i] + h * np.arange(f.n[i])).astype(F) for i in range(3)]; r[k] = f
        return r
    r = {k: build(*w) for k, w in WINS.items()}; np.savez(fn, **{k: f.D for k, f in r.items()}); return r
if __name__ == '__main__':
    import time; t = time.time(); r = fields(); print('fields', {k: f.D.shape for k, f in r.items()}, time.time() - t)
