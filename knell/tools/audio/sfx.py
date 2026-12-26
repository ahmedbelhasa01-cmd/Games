"""Every sound effect: recorded material cut, pitched, filtered and layered. Each function returns one variation."""
import sys
from dsp import *
from sources import s, count, files
from bell import bell, small, D2, tuned, part
import vv
REG = {}
def snd(id, n, lufs=-17, g=0, ceil=-1.5, stereo=False, sync=None, tol=0.012, dur=None):
    """n variations; lufs = loudest 150 ms of the shipped asset; g = mix gain used by the game (dB); sync = 'end'/'peak' cue point"""
    def deco(f): REG[id] = dict(f=f, n=n, lufs=lufs, g=g, ceil=ceil, stereo=stereo, sync=sync, tol=tol, dur=dur); return f
    return deco
class Rnd:
    def __init__(s, id, i): s.r = np.random.default_rng([sum(map(ord, id)) * 131 + len(id), i]); s.i = i
    def u(s, a, b): return float(s.r.uniform(a, b))
    def k(s, n): return int(s.r.integers(n))
    def jit(s, v, c=.1): return v * s.u(1 - c, 1 + c)
def slices(a, thr=.12, gap=.12, pre=.004, i=0):
    """start times of the separate events inside one long recording"""
    x = s(a, i); e = lp(np.abs(x), 60, 1); e /= e.max(); out = []; t = -9
    for n in np.where((e[1:] > thr) & (e[:-1] <= thr))[0]:
        if n / SR - t > gap: t = n / SR; out.append(max(0, t - pre - .008))
    return out
_sl = {}
def slc(a, n, sec, fo=.04, **k):
    key = (a, tuple(k.items())); _sl.setdefault(key, slices(a, **k)); t = _sl[key][n % len(_sl[key])]; return cut(s(a, k.get('i', 0)), t, t + sec, .001, fo)
def grab(a, r, sec, i=None, fi=.004, fo=.05):
    """random window out of a continuous recording"""
    x = s(a, r.k(count(a)) if i is None else i); t = r.u(.1, max(.11, len(x) / SR - sec - .1)); return cut(x, t, t + sec, fi, fo)
def ease(x):
    """a component cut before it had died away gets a natural fade instead of a cliff"""
    k = min(960, len(x)); return fade(x, 0, min(.4, .3 * len(x) / SR)) if len(x) > 400 and pk(x[-k:]) > .006 * pk(x) else x
def layer(*p, n=None, auto=True): return mix(*[(norm(ease(q[0]) if auto else q[0]), *q[1:]) for q in p if q is not None], n=n)
def sway(r, x, fall=0, wob=.35):
    """no throat holds a pitch: slow drift plus an overall fall in semitones"""
    T = len(x) / SR; ts = np.linspace(0, T, 12); w = np.cumsum(r.r.normal(0, wob, 12)); return warp(x, [(a, 2 ** ((fall * a / T + b) / 12)) for a, b in zip(ts, w)])
def noise(r, sec, bright=True):
    """long recorded noise bed (heavy rain) with random start and direction"""
    x = s('rain' if bright else 'stream'); x = np.tile(x[S(.2):-S(.3)], 1 + int(sec / 5)); t = r.k(len(x) - S(sec) - 10); y = x[t:t + S(sec)]; return rev(y) if r.k(2) else y.copy()
def whoosh(r, sec, pts, width=.55, amp=None, src=True):
    """air displaced by a blade: recorded broadband noise forced through a moving band"""
    y = sweep_band(noise(r, sec), pts, width); y = env(y / (np.sqrt(np.mean(y * y)) + 1e-9), amp or [(0, 0), (sec * .38, 1), (sec * .55, .75), (sec, 0)], 1.6); return y

# ------------------------------------------------------------------ feet
def heel(r, run, soft=0): return speed(s('knock', r.k(17)), r.u(-5, -2) - (1 if run else 0) - soft)
def grit(r, sec=.12, lo=900, hi=7000): return env(bp(grab('brick', r, sec, 1 if r.k(2) else 0, .004, .03), lo, hi), [(0, 1), (sec * .25, .75), (sec, 0)], 1.8)
def boot(r, run):
    w = slc('walking', r.i + r.k(2) * 3, .26, .1, thr=.2, gap=.4); w = speed(hp(w, 70), r.u(-2.5, 1.2) + (1 if run else 0)); return w
def step(surface, run):
    def f(r):
        u, k = r.u, r.k; toe = u(.055, .085) if run else u(.09, .13); T = -5 if run else -8
        if surface == 'stone': return layer((boot(r, run), 0, 0), (heel(r, run), 0, -7), (grit(r, .14), .012, -13 + run * 3), (boot(Rnd('t', r.i + 9), run), toe, T - 9), (hp(speed(s('snap'), u(-9, -5)), 300), 0, -15), n=.42)
        if surface == 'wet': w = env(bp(grab('water', r, .3), 500, 9000), [(0, .2), (.012, 1), (.09, .45), (.3, 0)]); return layer((boot(r, run), 0, -3), (speed(w, u(1, 5)), .004, -2 + run * 2), (heel(r, run), 0, -10), (env(bp(grab('water', r, .22), 1500, 12000), [(0, 0), (.02, 1), (.2, 0)]), toe, -9), (speed(slc('drops', k(5), .1, thr=.3, i=k(6)), u(2, 7)), u(.08, .18), -17), n=.5)
        if surface == 'water': a = env(bp(grab('water', r, .55), 250, 8000), [(0, .1), (.02, 1), (.14, .6), (.3, .3), (.55, 0)]); b = env(speed(grab('stream', r, .5), u(-3, 0)), [(0, 0), (.1, .7), (.22, .4), (.5, 0)]); return layer((speed(a, u(-4, 0)), 0, 0), (b, .06, -5), (lp(heel(r, run), 500), 0, -9), (speed(cut(s('bubbles', k(3)), .2, .55), u(-2, 4)), .09, -11), (env(bp(grab('water', r, .3), 2000, 12000), [(0, 0), (.05, 1), (.3, 0)]), u(.16, .24), -8), n=.75)
        if surface == 'wood': return layer((speed(s('cajon', k(6)), u(-6, -3)), 0, -2), (heel(r, run), 0, 0), (lp(boot(r, run), 2600), 0, -5), (speed(s('knock', k(17)), u(-1, 2)), toe, T - 3), (speed(cut(s('creak', k(3)), .3 + u(0, .4), .75, .02, .2), u(-4, 0)), .03, -21 if k(3) else -14), n=.5)
        if surface == 'dirt': return layer((lp(boot(r, run), 1100), 0, -3), (lp(hp(s('bd_soft', k(5)), 60), 320), 0, -5), (decay(lp(speed(s('shaker', k(8)), u(-19, -14)), 3400), .22), .003, -5), (decay(lp(speed(s('cabasa', k(6)), u(-17, -12)), 2800), .2), .01, -8), (decay(lp(speed(s('maraca', k(5)), u(-20, -15)), 2600), .16), toe, T - 3), n=.42)
        if surface == 'bone': 
            sc = [(decay(speed(s(('claves', 'woodclick')[k(2)], k(4)), u(-12, -4)), .07), t, -9 - 40 * t + u(-3, 1)) for t in np.sort(r.r.uniform(.0, .13, 5))]; return layer((lp(boot(r, run), 3000), 0, -4), (heel(r, run), 0, -6), (lp(speed(slc('crunch4', k(4), .13, thr=.2, gap=.3), u(-5, -1)), 6000), .008, -4), (speed(s('knuckle'), u(-6, -2)), .01, -11), *sc, n=.46)
        if surface == 'metal': return layer((boot(r, run), 0, -4), (decay(speed(s('brake_soft'), u(-13, -9)), .28), 0, -6), (decay(speed(s('sheet', k(5)), u(-2, 2)), .35), 0, -7), (hp(grab('chain', r, .16), 1500), .02, -17), (decay(speed(s('brake_soft'), u(-10, -6)), .15), toe, T - 9), n=.55)
    return f
for sf_ in ('stone', 'wet', 'water', 'wood', 'dirt', 'bone', 'metal'):
    for run in (0, 1): snd(f'step_{sf_}_{"run" if run else "walk"}', 6, -19, -12 if not run else -8, dur=(.1, .9))((lambda f: lambda r: tailcut(tight(hp(f(r), 45))))(step(sf_, run)))
@snd('cloth', 8, -21, -19, tol=.03)
def _(r): x = speed(s('slide_s', r.i), r.u(-5, -1)); x = cut(x, 0, r.u(.22, .34), .012, .12); return tight(layer((bp(x, 350, 7500), 0, 0), (bp(grab('handling', r, .22, fi=.03, fo=.1), 500, 6000), .02, -8), n=.36), -30)
@snd('gear', 8, -22, -23, tol=.03)
def _(r): return tight(layer((lp(speed(cut(s('creak', r.k(3)), r.u(.2, .9), None, .02, .1)[:S(.16)], r.u(-3, 3)), 4000), 0, -4), (lp(speed(s('tamb', r.k(8)), r.u(-10, -5)), 7000)[:S(.2)], r.u(0, .05), -5), (speed(s('touch', r.k(8)), r.u(-3, 2)), 0, -3), n=.3))
@snd('mail', 8, -20, -17, tol=.03)
def _(r): c = grab(('chain', 'chain_long')[r.i % 2], r, .3, fi=.01, fo=.16); return tight(layer((hp(speed(c, r.u(-3, 2)), 500), 0, 0), (decay(speed(s('tamb2', r.k(4)), r.u(-9, -5)), .25), r.u(0, .04), -10), (decay(speed(s('brake_soft'), r.u(-7, -2)), .1), .01, -13), n=.38))
@snd('step_drowned', 6, -19, -9)
def _(r): u = r.u; w = env(bp(grab('water', r, .35), 300, 7000), [(0, .3), (.01, 1), (.12, .4), (.35, 0)]); return tailcut(tight(layer((lp(speed(s('clap', 6 + r.k(4)), u(-13, -9)), 2200), 0, -1), (lp(heel(r, 0, 3), 700), 0, -4), (speed(w, u(-4, -1)), .004, -3), (env(bp(grab('stream', r, .45), 300, 4000), [(0, 0), (.12, .8), (.45, 0)]), .08, -12), n=.55)))
@snd('step_pall', 6, -18, -6)
def _(r): u = r.u; return tailcut(tight(layer((hp(s('bd_mid', r.k(3)), 50), 0, -2), (boot(r, 1), 0, -4), (speed(s('sheet_low', r.k(3)), u(-1, 3)), 0, -7), (hp(grab('chain_long', r, .35, fi=.004, fo=.2), 700), .015, -9), (grit(r, .2, 500, 5000), .02, -11), n=.7)))
@snd('step_boss', 6, -13, 1, ceil=-1.2)
def _(r): 
    u, k = r.u, r.k; deb = [(speed(s('claves', k(4)), u(-16, -8)), t, -22 - 12 * t) for t in np.sort(r.r.uniform(.05, .5, 6))]
    return tailcut(tight(layer((hp(s('bd_open', r.i), 42), 0, 0), (speed(s('sheet_low', k(3)), u(-5, -2)), 0, -5), (peq(speed(s('knock', k(17)), u(-11, -8)), 120, 4), 0, -5), (speed(grit(r, .32, 250, 5000), u(-4, 0)), .012, -9), (hp(speed(grab('chain_long', r, .7, fi=.02, fo=.4), u(-6, -3)), 300), .05, -14), (small(r.u(900, 1500), .9, r.i), .06, -27), *deb, n=1.3)))
@snd('roll', 5, -18, -7, tol=.03)
def _(r):
    u, k = r.u, r.k; c1 = norm(tight(bp(speed(s('slide_s', k(8)), u(-7, -4)), 250, 7000), -14), -8); c2 = bp(speed(s('slide_s', k(8)), u(-9, -5)), 200, 5000)
    return tailcut(tight(layer((c1, 0, 0), (norm(tight(boot(r, 1), -14), -10), 0, 0), (hp(s('bd_soft', k(5)), 55), .13, -3), (lp(speed(s('body', k(12)), u(-8, -4)), 1800), .15, -4), (c2, .17, -3), (grit(r, .28, 500, 6000), .16, -9), (hp(s('hand_soft', k(6)), 50), .31, -7), (boot(r, 1), .43, -7), (lp(speed(s('tamb', k(8)), -8), 6000), .18, -19), (lp(speed(s('tamb', k(8)), -9), 6000), .4, -21), n=.75), -30))
# ------------------------------------------------------------------ swings (onset at once, body follows the active window)
def ring(r, a, st, t60, hpf): return hp(decay(speed(s(a, r.k(count(a))), st), t60), hpf)
SW = {  # seconds, band path, width, extra layers
    'light': (6, .27, [(0, 650, -8), (.35, 2100, 0), (.6, 1500, -2), (1, 500, -14)], .5, -18, -4), 'heavy': (5, .36, [(0, 420, -8), (.4, 1500, 0), (.6, 1000, -2), (1, 320, -14)], .6, -17, -5), 'great': (5, .5, [(0, 170, -8), (.42, 720, 0), (.62, 480, -2), (1, 150, -12)], .72, -16, -5), 'pike': (5, .25, [(0, 900, -10), (.45, 3000, 0), (.65, 2300, -4), (1, 800, -16)], .42, -18, -3), 'spade': (5, .48, [(0, 200, -8), (.4, 850, 0), (.6, 520, -2), (1, 170, -12)], .65, -16, -5), 'claw': (5, .22, [(0, 380, -6), (.35, 1100, 0), (1, 300, -12)], .6, -19, -4), 'maul': (6, .78, [(0, 75, -8), (.4, 330, 0), (.62, 210, -2), (1, 70, -10)], .85, -14, 0)}
def swing(kind):
    _, sec, pts, w, *_x = SW[kind]
    def f(r):
        T = sec * r.u(.92, 1.1); j = r.u(.88, 1.13); p = [(a, b * j, c) for a, b, c in pts]; a = whoosh(r, T, p, w); b = whoosh(r, T * .8, [(q, c * 1.9, d) for q, c, d in p], w * .7); W = env(speed(s('whoosh', r.k(7)), {'light': 1, 'pike': 4, 'claw': -2, 'heavy': -4}.get(kind, -11)), [(0, 1), (3, 1)]); L = [(a, 0, 0), (b, T * .06, -9), (W, T * .12, -7)]
        if kind in ('light', 'heavy', 'pike'): L += [(env(ring(r, 'cym_scrape', 3, .5, 3500), [(0, 0), (.05, 1), (.5, .2), (1, 0)]), T * .1, -27)]
        if kind == 'great': L += [(env(ring(r, 'cym_scrape', -4, .8, 1500), [(0, 0), (.08, 1), (.9, 0)]), T * .1, -25), (speed(grab('handling', r, .3), -4), 0, -20)]
        if kind == 'spade': L += [(env(ring(r, 'sheet', -3, .6, 300), [(0, 0), (.06, 1), (.5, 0)]), T * .15, -22), (hp(grab('chain', r, .4, fi=.05, fo=.2), 1200), .03, -23)]
        if kind == 'maul': L += [(env(speed(s('gong_scrape', r.k(3)), -9)[:S(1)], [(0, 0), (.25, 1), (1, 0)]), 0, -16), (env(speed(grab('chain_long', r, 1.2, fi=.1, fo=.5), -5), [(0, .3), (.4, 1), (1.3, 0)]), .05, -15), (env(lp(noise(r, .9), 180, 3), [(0, 0), (.35, 1), (.9, 0)]), 0, -6)]
        y = layer(*L); return tailcut(tight(hp(y, 45 if kind == 'maul' else 110), -30), -50)
    return f
for k_, v_ in SW.items(): snd(f'swing_{k_}', v_[0], v_[4], v_[5], sync='peak', tol=.045)(swing(k_))
# ------------------------------------------------------------------ impacts: a kind layer and a surface layer are combined by the game
@snd('hit_thump', 5, -13, -3, dur=(.05, .6))
def _(r): return tailcut(tight(sat(layer((hp(decay(s('bd_hard', r.i % 3), .35), 50), 0, 0), (lp(speed(s('cajon_hard', r.k(8)), r.u(-5, -2)), 900), 0, -5), (peq(decay(speed(s('tom_low', r.k(4)), r.u(-1, 2)), .3), 90, 3), 0, -6)), 5), -40), -45)
@snd('hit_thump_heavy', 5, -11, 0, ceil=-1.2, dur=(.05, 1.0))
def _(r): return tailcut(tight(sat(layer((hp(decay(s('bd_open', r.k(4)), .55), 42), 0, 0), (speed(s('cajon_hard', r.k(8)), r.u(-8, -5)), 0, -4), (hp(decay(s('mallet_big', r.i % 3), .5), 45), 0, -3), (lp(s('slap', r.k(3)), 3000), 0, -13)), 7), -40), -45)
def squelch(r, st=0): b = cut(s('bubbles', r.k(3)), r.u(0, .8), None)[:S(.22)]; return speed(b, r.u(-6, -1) + st)
@snd('srf_flesh', 6, -16, -4)
def _(r): u, k = r.u, r.k; return tailcut(tight(layer((lp(speed(s('clap', k(6)), u(-12, -8)), 3500), 0, 0), (lp(speed(s('conga', k(6)), u(-8, -4)), 900), 0, -4), (squelch(r, 3), .008, -4), (lp(speed(s('crunch'), u(-9, -6)), 2600), .004, -6), (env(bp(grab('water', r, .3), 300, 3500), [(0, .6), (.02, 1), (.12, .3), (.3, 0)]), .012, -7), (speed(slc('crunch4', k(4), .12, thr=.2, gap=.3), u(-9, -6)), .02, -10), n=.45)))
@snd('srf_cloth', 6, -17, -5)
def _(r): u, k = r.u, r.k; return tailcut(tight(layer((s('hand_mid', k(11)), 0, -1), (lp(speed(s('body_hard', k(12)), u(-6, -2)), 2400), 0, -3), (env(bp(speed(s('slide_s', k(8)), u(1, 5)), 900, 9000), [(0, 1), (.1, .6), (.22, 0)]), .002, -7), (lp(speed(s('clap', 6 + k(4)), u(-10, -7)), 2600), 0, -8), n=.4)))
@snd('srf_armour', 6, -15, -5)
def _(r): u, k = r.u, r.k; return tailcut(tight(layer((decay(speed(s('sheet_hard', k(5)), u(-1, 4)), .55), 0, 0), (decay(speed(s('brake', k(5)), u(-9, -5)), .5), 0, -7), (decay(speed(slc('clash', k(9), .4, thr=.1, gap=.3), u(-7, -3)), .5), 0, -6), (hp(grab('chain', r, .25, fi=.002), 1500), .02, -14), n=.8)))
@snd('srf_bone', 6, -16, -4)
def _(r):
    u, k = r.u, r.k; sc = [(decay(speed(s('claves', k(4)), u(-14, -6)), .08), t, -8 - 30 * t) for t in np.sort(r.r.uniform(.0, .16, 4))]
    return tailcut(tight(layer((decay(speed(s('woodclick_hard', k(3)), u(-13, -9)), .16), 0, -2), (speed(s('knuckle'), u(-5, -1)), 0, -2), (speed(slc('crunch4', k(4), .16, thr=.2, gap=.3), u(-7, -3)), .004, -2), (speed(s('slit', k(3)), u(4, 8))[:S(.2)], 0, -10), (lp(s('hand_mid', k(11)), 700), 0, -5), *sc, n=.45)))
@snd('srf_bronze', 6, -14, -4)
def _(r): u = r.u; b = bell(.6, 1.9, 1.0, 40 + r.i, False); return tailcut(tight(layer((mo(b), 0, -4), (decay(speed(s('brake', r.k(5)), u(-12, -8)), .5), 0, -2), (decay(speed(s('anvil', r.k(3)), u(-15, -11)), .6), 0, -7), (decay(s('gong_smack', r.k(4)), 1.0), 0, -7), n=1.9)))
@snd('kind_slash', 5, -18, -7)
def _(r): u = r.u; return tailcut(tight(layer((hp(decay(speed(slc('clash', r.k(9), .3, thr=.1, gap=.3), u(-2, 3)), .16), 1800), 0, -5), (env(bp(speed(s('slide_s', r.k(8)), u(4, 8)), 1500, 12000), [(0, 1), (.06, .8), (.16, 0)]), 0, -3), (env(hp(speed(s('cabasa', r.k(6)), u(-4, 0)), 1200), [(0, .5), (.05, 1), (.2, 0)]), 0, -7), n=.3)))
@snd('kind_thrust', 5, -18, -7)
def _(r): u = r.u; return tailcut(tight(layer((speed(s('slap_soft', r.k(2)), u(-7, -3)), 0, 0), (lp(speed(s('knock', r.k(17)), u(0, 4)), 1800), 0, -3), (env(bp(speed(s('slide_s', r.k(8)), u(2, 6)), 900, 8000), [(0, 0), (.03, 1), (.2, 0)]), .02, -8), (squelch(r, 5), .03, -10), n=.3)))
@snd('kind_blunt', 5, -15, -5)
def _(r): u = r.u; return tailcut(tight(layer((speed(s('sheet_low', r.k(3)), u(-2, 2)), 0, -3), (speed(s('cajon_hard', r.k(8)), u(-6, -3)), 0, 0), (speed(s('slap', r.k(3)), u(-12, -8)), 0, -7), (speed(s('side'), u(-5, -2)), 0, -8), n=.6)))
@snd('kind_claw', 5, -18, -7)
def _(r): u = r.u; return tailcut(tight(layer(*[(env(bp(speed(s('slide_s', r.k(8)), u(0, 5)), 600, 8000), [(0, .8), (.03, 1), (.1, 0)]), t, g) for t, g in ((0, 0), (u(.03, .045), -2), (u(.07, .09), -4))], (lp(speed(s('crunch'), u(-6, -2)), 4000), 0, -6), n=.3)))
@snd('kind_shock', 4, -14, -4)
def _(r): u = r.u; return tailcut(tight(layer((hp(decay(speed(s('gong_f'), u(-4, -1))[:S(1.8)], 1.3), 50), 0, -2), (lp(s('boom'), 900), 0, -3), (decay(speed(s('cym_mallet', r.k(2)), -7), .9), 0, -11), n=1.8)))
@snd('kind_fire', 5, -17, -5)
def _(r): u = r.u; return tailcut(tight(layer((env(hp(speed(s('ignite'), u(-4, 0)), 150), [(0, .8), (.05, 1), (.4, .3), (.9, 0)]), 0, 0), (env(bp(noise(r, .9), 200, 3500), [(0, 1), (.08, .8), (.9, 0)], 1.6), 0, -5), (env(speed(np.tile(s('burning'), 2), u(-5, 0)), [(0, .3), (.1, 1), (.9, 0)]), .02, -8), n=1.0)))
# ------------------------------------------------------------------ steel
def clashing(r, st=0, t=.5): return decay(speed(slc('clash', r.i + r.k(3), .55, .2, thr=.1, gap=.3), st + r.u(-1.5, 1.5)), t)
@snd('block', 6, -14, -4)
def _(r): u = r.u; return tailcut(tight(layer((clashing(r, 0, .7), 0, 0), (decay(speed(s('brake', r.k(5)), u(-4, 0)), .5), 0, -7), (lp(s('hand_hard', r.k(5)), 600), 0, -5), (decay(speed(s('anvil', r.k(3)), u(-9, -6)), .5), 0, -11), (lp(speed(s('sheet_hard', r.k(5)), 2), 3000), 0, -8), n=.9)))
@snd('block_heavy', 5, -12, -1, ceil=-1.2)
def _(r): u = r.u; return tailcut(tight(layer((clashing(r, -5, .9), 0, 0), (speed(s('sheet_hard', r.k(5)), u(-3, 0)), 0, -1), (decay(speed(s('anvil', r.k(3)), u(-13, -10)), .8), 0, -6), (hp(s('bd_open', r.k(4)), 45), 0, -3), (decay(speed(s('gong_smack', r.k(4)), -3), 1.2), 0, -12), n=1.5)))
@snd('guard_break', 3, -12, 0, ceil=-1.2)
def _(r): u = r.u; return tailcut(tight(layer((clashing(r, -3, 1.0), 0, 0), (speed(s('sheet', r.i), -2), 0, -2), (s('sheet_hard', r.i), .0, -3), (hp(speed(s('glass', r.i + 2), -14), 200), .03, -8), (s('crash_short', r.i % 2), .0, -10), (hp(s('bd_open', r.i), 45), 0, -2), (speed(s('slap', r.k(3)), -9), 0, -8), n=1.8)))
@snd('clang', 6, -15, -5)
def _(r): u = r.u; return tailcut(tight(layer((clashing(r, 2, .8), 0, -1), (decay(speed(s('anvil', r.k(3)), u(-6, -2)), .9), 0, -4), (hp(speed(slc('crunch4', r.k(4), .15, thr=.2, gap=.3), u(-3, 1)), 700), .002, -5), (grit(r, .2, 700, 8000), .01, -10), (speed(s('claves', r.k(4)), u(-10, -5)), .05 + u(0, .06), -18), (heel(r, 1), 0, -7), n=1.1)))
@snd('clang_heavy', 5, -13, -1, ceil=-1.2)
def _(r):
    u, k = r.u, r.k; deb = [(speed(s('claves', k(4)), u(-17, -9)), t, -18 - 10 * t) for t in np.sort(r.r.uniform(.06, .6, 7))]
    return tailcut(tight(layer((clashing(r, -4, 1.0), 0, -2), (decay(speed(s('anvil', k(3)), u(-14, -10)), 1.1), 0, -5), (speed(s('sheet_low', k(3)), u(-2, 2)), 0, -2), (hp(s('bd_open', k(4)), 45), 0, -4), (speed(grit(r, .4, 300, 7000), -3), .01, -9), *deb, n=1.5)))
@snd('ring_off', 4, -20, -12)
def _(r): return tailcut(tight(hp(layer((decay(speed(s('anvil', r.k(3)), r.u(-8, -3)), 1.2), 0, 0), (decay(speed(s('triangle', r.k(2)), r.u(-17, -13)), 1.0), 0, -8)), 500)))
@snd('draw', 4, -20, -6, tol=.05)
def _(r): u = r.u; a = env(hp(speed(s('cym_scrape', r.i % 3), u(0, 3)), 1800), [(0, .2), (.12, 1), (.5, .25), (.9, 0)]); return tailcut(tight(layer((env(bp(speed(s('slide_l', r.k(6)), u(3, 6)), 1500, 11000)[:S(.3)], [(0, .2), (.18, 1), (.3, 0)]), 0, -2), (a, .08, -4), (speed(s('touch', r.k(8)), -3), 0, -5), (decay(speed(s('anvil_soft', r.k(3)), u(-4, 0)), .5), .16, -11), n=1.0), -30))
@snd('weapon_drop', 5, -16, -4)
def _(r):
    u, k = r.u, r.k; t, L, dt = 0, [], u(.17, .22)
    for j in range(5): L += [(decay(speed(slc('clash', k(9), .5, .2, thr=.1, gap=.3), u(-8, -3) + j * .7), .6 - j * .07), t, -3.4 * j), (decay(speed(s('anvil_soft', k(3)), u(-9, -5) + j), .6), t, -7 - 3 * j), (speed(s('claves', k(4)), u(-12, -8)), t, -9 - 3 * j)]; t += dt; dt *= u(.6, .72)
    L += [(env(hp(speed(s('cym_scrape', k(3)), -5), 900), [(0, 0), (.1, 1), (.4, 0)]), t, -20)]; return tailcut(tight(layer(*L, n=1.6)))
# ------------------------------------------------------------------ bodies
@snd('thud', 5, -16, -5)
def _(r): return tailcut(tight(layer((hp(s('bd_mid', r.k(3)), 48), 0, 0), (lp(speed(s('body_hard', r.k(12)), r.u(-9, -5)), 1400), 0, -3), (bp(speed(s('slide_s', r.k(8)), -6), 250, 5000), .01, -9), (grit(r, .2, 500, 5000), .02, -13), n=.6)))
@snd('thud_heavy', 5, -13, -3, ceil=-1.2)
def _(r): u, k = r.u, r.k; return tailcut(tight(layer((hp(s('bd_open', k(4)), 44), 0, 0), (hp(s('mallet_big', k(3)), 45), .004, -5), (speed(s('body_hard', k(12)), u(-10, -7)), 0, -4), (bp(speed(s('slide_s', k(8)), -8), 200, 5000), .015, -8), (hp(speed(grab('chain', r, .3), -3), 600), .03, -14), (grit(r, .3, 400, 6000), .02, -11), n=.9)))
@snd('bodyfall', 5, -15, -4)
def _(r): u, k = r.u, r.k; b = u(.13, .2); return tailcut(tight(layer((lp(speed(s('knock', k(17)), u(-7, -4)), 900), 0, -5), (hp(s('bd_mid', k(3)), 48), b, 0), (speed(s('body_hard', k(12)), u(-9, -6)), b, -3), (bp(speed(s('slide_s', k(8)), u(-8, -5)), 220, 5500), b - .04, -5), (s('hand_soft', k(6)), b + u(.12, .18), -8), (lp(speed(s('tamb', k(8)), -9), 5000), b + .02, -20), n=.95)))
# ------------------------------------------------------------------ flask, breath, life
@snd('drink', 3, -20, -7, tol=.03)
def _(r): u = r.u; g = lambda t, d, p: (lp(speed(s('gulp'), p), 1600), t, d); return tailcut(tight(layer((speed(s('woodclick', r.k(3)), u(-3, 1)), 0, -9), (speed(s('touch', r.k(8)), -2), .0, -8), (env(speed(cut(s('bubbles', 1), .6, 1.2), 5), [(0, 0), (.1, 1), (.6, 0)]), .42, -13), g(.5, 0, u(0, 2)), g(.78, -2, u(-1, 1)), n=1.2)))
@snd('heal', 3, -20, -6, stereo=True, tol=.12)
def _(r):  # warmth without sparkle: bowed vibraphone, two low chimes, a released breath
    f = 293.66; v = lambda i, st, t, g, p: (fade(cut(speed(s('vib_bow', i, mono=False), st), .1, 2.6), .25, 1.2), t, g, p); vv_ = lambda q: (env(q[0], [(0, 0), (.18, 1), (.9, .75), (2.5, 0)]), *q[1:]); return fade(layer(vv_(v(2, 0, 0, -3, -.3)), vv_(v(0, 0.1, .1, -7, .3)), (fade(decay(s('chime_D4', mono=False), 1.6), .01, .3), .05, -8), (fade(decay(s('chime_A4', mono=False), 1.4), .01, .3), .22, -13, .2), (bp(speed(s('exhale'), -2), 300, 5000), .1, -13), (env(sweep_band(noise(r, 1.6), [(0, 500, 0), (.5, 1600, 0), (1, 700, 0)], .5), [(0, 0), (.4, 1), (1.6, 0)]), 0, -19), n=2.6), .05, .6)
@snd('flask_empty', 3, -20, -6)
def _(r): u = r.u; return tailcut(tight(layer((decay(speed(s('dishes', 3 + r.i * 4), u(-3, 1)), .25), 0, -2), (speed(s('woodclick', r.k(3)), u(-5, -2)), .0, -4), (speed(s('drops', r.k(5))[:S(.2)], 5), .13, -12), (bp(speed(s('slide_s', r.k(8)), -3), 400, 5000), .05, -13), n=.6)))
@snd('breath_low', 4, -24, -8, tol=.12, dur=(.4, 2.2))
def _(r): x = s('nose'); a = cut(x, .05, 1.35, .1, .15) if r.i % 2 else cut(x, 1.55, 2.6, .05, .3); a = lp(speed(a, r.u(-5, -2)), 5000); h = speed(s('exhale'), r.u(-1, 1)); return tailcut(tight(layer((shelf(a, 2500, -7), 0, -3), (hp(h, 180), .5, 0), n=1.5), -30))
@snd('lock', 3, -24, -9)
def _(r): return tailcut(tight(layer((hp(decay(speed(s('anvil_soft', r.i), 1), .09), 1200), 0, -3), (decay(speed(s('woodclick', r.i), 3), .08), 0, 0), (decay(speed(s('chime_A4'), 0), .2), 0, -16), n=.2)))
# ------------------------------------------------------------------ interface, treasure
@snd('ui_move', 4, -27, -10)
def _(r): return tailcut(tight(layer((lp(speed(s('woodclick', r.i % 3), r.u(-4, -2)), 5000), 0, 0), (lp(speed(s('knock', r.i), 5), 1200), 0, -6), n=.12)))
@snd('ui_select', 3, -23, -8, stereo=True)
def _(r): return tailcut(tight(layer((decay(s('chime_D4', mono=False), .7), 0, -3), (decay(speed(s('nepal', 2 + r.i, mono=False), -9), .7), 0, -9), (speed(s('knock', r.i), 0), 0, -6), n=.9)))
@snd('ui_back', 3, -25, -9, stereo=True)
def _(r): return tailcut(tight(layer((decay(speed(s('chime_D3', mono=False), -2), .4), 0, -5), (speed(s('knock', r.i + 3), -3), 0, -2), (st(bp(speed(s('slide_s', r.i), 0), 500, 5000)), 0, -13), n=.5)))
@snd('ui_open', 3, -23, -9, stereo=True, tol=.03)
def _(r): return tailcut(tight(layer((st(tight(bp(speed(s('slide_s', r.i + 2), -4), 300, 6000), -16)), 0, -2), (st(tight(lp(speed(s('touch', r.i), -5), 2000), -16)), 0, -5), (decay(speed(s('tub_D3p', mono=False), -12), 1.4), .03, -7), n=1.5), -20))
def coin(r, st=0): return decay(speed(s('tamb2' if r.k(2) else 'tamb', r.k(4)), r.u(-6, -1) + st), r.u(.12, .3))
@snd('obols', 5, -21, -8)
def _(r): t = np.cumsum(r.r.uniform(.02, .06, 5)); return tailcut(tight(layer(*[(hp(coin(r), 900), x - t[0], -1.2 * j + r.u(-2, 1)) for j, x in enumerate(t)], (decay(speed(slc('spoons', r.k(20), .12, thr=.3), -5), .15), 0, -9), n=.6)))
@snd('obols_lost', 2, -18, -5)
def _(r): t = np.cumsum(r.r.uniform(.03, .11, 14)); return tailcut(tight(layer(*[(hp(coin(r, -2), 700), x - t[0], -.9 * j + r.u(-3, 1)) for j, x in enumerate(t)], (lp(speed(s('bd_soft', 1), 0), 300), 0, -6), n=1.9)))
@snd('obols_back', 2, -18, -5, stereo=True)
def _(r): t = np.cumsum(r.r.uniform(.015, .06, 18)); return tailcut(tight(layer(*[(hp(coin(r), 900), x - t[0], -8 + .4 * j + r.u(-2, 1), r.u(-.5, .5)) for j, x in enumerate(t)], (decay(s('chime_D4', mono=False), 2.2), .5, -4), (decay(s('chime_A4', mono=False), 1.8), .62, -9), (decay(speed(s('tub_D3p', mono=False), -12), 2.5), .48, -8), n=3.0)))
@snd('pickup', 3, -20, -6, stereo=True)
def _(r): return tailcut(tight(layer((st(bp(speed(s('slide_s', r.i), -2), 400, 7000)), 0, -7), (st(speed(s('touch', r.i), -2)), .03, -5), (decay(speed(s('nepal', r.i + 4, mono=False), -8), 1.6), .1, -5), (decay(s('chime_D4', mono=False), 1.6), .12, -5), (decay(speed(s('chime_E3', mono=False), -2 + 12 - 9), 1.8), .3, -9), n=2.2)))
@snd('relic', 1, -18, -4, stereo=True)
def _(r):  # a weapon taken from the dead: steel drawn from stone, then the bell motif far away
    a = env(hp(speed(s('cym_scrape_l', mono=False), -7), 300), [(0, 0), (.5, .5), (1.1, 1), (1.6, .1), (3, 0)]); return fade(layer((st(speed(cut(s('brick', 1), 0, 1.1, .02, .1), -5)), 0, -3), (a, 0, -5), (st(hp(s('bd_open', 0), 45)), 1.12, -5), (decay(speed(slc('clash', 2, .5, .2, thr=.1, gap=.3), -3), 1.4), 1.12, -4), *[(decay(tuned(s('tub_D3', mono=False), 587.3, f), 2.8), 1.5 + .42 * j, -9 - (j == 0)) for j, f in enumerate((220, 293.66, 349.2, 329.6))], n=6.5), .005, 1.5)
@snd('levelup', 1, -18, -4, stereo=True, tol=.1)
def _(r): ch = lambda f, t, g, p: (fade(decay(tuned(s('chime_D3', mono=False), 293.9, f), 3.2), .004, .5), t, g, p); return fade(layer(ch(146.8, 0, 0, 0), ch(220, .12, -3, -.3), ch(293.7, .24, -3, .3), ch(349.2, .4, -6, -.2), ch(440, .56, -8, .2), (fade(cut(speed(s('vib_bow', 2, mono=False), 0), .1, 4), .5, 2), .1, -8), (decay(speed(s('gong_p', mono=False), .33), 3), 0, -6), (env(speed(st(s('blower')), 0)[:S(3)], [(0, 0), (1, 1), (3, 0)]), 0, -22), n=4.6), .004, 1.4)
# ------------------------------------------------------------------ the abbey
def groan(r, i, st, sec): x = speed(cut(s('creak', i), .05, None, .05, .2), st); return cut(x, 0, sec, .05, .3)
@snd('lever', 2, -15, -3)
def _(r): u = r.u; return tailcut(tight(layer((decay(speed(s('sheet_hard', r.i), -3), .5), 0, -3), (speed(s('ratchet', 2 + r.i), -9)[:S(.8)], .12, -7), (groan(r, r.i, -9, .8), .1, -5), (decay(speed(s('brake', r.i), -9), .6), .78, -1), (hp(s('bd_open', 1), 45), .78, -4), (hp(grab('chain_long', r, .8), 300), .8, -9), n=1.8)))
@snd('gate_open', 1, -14, 0, ceil=-1.2, dur=(3, 6))
def _(r): 
    c = np.concatenate([s('chain_long')]); c = cut(speed(c, -4), .2, 4.0, .1, .5); rat = [(decay(speed(s('sheet_low', j), -1 + r.u(-2, 2)), .4), .35 + .31 * j + r.u(-.03, .03), -10 + r.u(-2, 1)) for j in range(10)]
    return tailcut(tight(layer((decay(speed(s('sheet_hard', 1), -4), .8), 0, -2), (c, .1, -1), (groan(r, 0, -14, 3.0), .2, -4), (groan(r, 1, -17, 3.2), .8, -5), (env(speed(s('gong_scrape', 1), -12)[:S(3.5)], [(0, 0), (1, 1), (3.5, .2)]), .2, -11), *rat, (hp(s('bd_big', 0), 45)[:S(2)], 3.55, -4), (s('sheet_hard', 3), 3.55, -2), (speed(s('sheet', 1), -5), 3.56, -4), (grit(r, .5, 300, 6000), 3.6, -12), n=5.4)))
@snd('gate_locked', 3, -17, -3)
def _(r): u = r.u; return tailcut(tight(layer(*[(decay(speed(s('sheet', j + r.i), u(-1, 2)), .35), t, -2 * j) for j, t in enumerate((0, u(.13, .17), u(.31, .36)))], (speed(grab('chain_long', r, .6), 0), .02, -7), (lp(s('hand_hard', r.i), 400), 0, -7), n=1.0)))
@snd('fog', 2, -18, -3, stereo=True, tol=.4, dur=(2, 5))
def _(r):  # passing the curtain: air sucked in, a chord of bowed metal, whispering water
    g = rev(cut(s('gong_mf', mono=False), 0, 2.2, .001, .8)); a = st(env(sweep_band(noise(r, 3.6), [(0, 200, -6), (.45, 900, 0), (.6, 500, 0), (1, 160, -8)], .8), [(0, 0), (1.5, 1), (2.0, .8), (3.6, 0)], 1.4)); return fade(layer((env(g, [(0, 0), (1.9, 1), (2.2, .2)]), 0, -4), (a, 0, 0), (fade(cut(speed(s('vib_bow', 2, mono=False), -12), .2, 3.2), .8, 1.4), .7, -9), (fade(cut(speed(s('vib_bow', 5, mono=False), -11.7), .2, 3.0), .8, 1.4), .9, -12), (env(bp(st(speed(np.tile(s('water', 1), 1), -9)), 200, 2500)[:S(3)], [(0, 0), (1.4, 1), (3, 0)]), .3, -13), n=4.2), .25, 1.0)
@snd('lamp', 2, -18, -4, stereo=True)
def _(r): return fade(layer((st(env(hp(speed(s('ignite'), -5), 110), [(0, .9), (.1, 1), (1.2, .25), (3, 0)])), 0, -2), (st(env(sweep_band(noise(r, 2.4), [(0, 300, 0), (.15, 700, 0), (1, 260, -6)], .7), [(0, 0), (.06, 1), (.5, .4), (2.4, 0)])), 0, -5), (decay(speed(s('tub_D3', mono=False), -12), 3), .05, -8), (decay(s('chime_D3', mono=False), 3.5), .1, -7), n=4.4), .001, 1.4)
@snd('vigil', 1, -17, -2, stereo=True, tol=.06)
def _(r): ch = lambda f, t, g: (fade(decay(tuned(s('chime_D3', mono=False), 293.9, f), 4), .01, .5), t, g); return fade(layer((mo(bell(.35, 6.5, .3, 71)), 0, 0), ch(220, .1, -9), ch(293.7, .9, -8), ch(349.2, 1.4, -10), (st(env(speed(s('ignite'), -6), [(0, .6), (.3, 1), (3, 0)])), .02, -9), n=7.0), .001, 2.2)
@snd('rest_in', 2, -20, -6)
def _(r): return tailcut(tight(layer((bp(speed(s('slide_s', r.i), -6), 200, 5000), 0, 0), (lp(speed(s('knock', r.i), -5), 700), .3, -3), (s('hand_soft', 1), .32, -6), (speed(s('exhale'), -3), .5, -9), n=1.4), -30))
@snd('rest_out', 2, -20, -7)
def _(r): return tailcut(tight(layer((bp(speed(s('slide_s', r.i + 3), -4), 200, 6000), 0, 0), (boot(r, 0), .28, -5), (lp(speed(s('tamb', 2), -8), 5000), .12, -18), n=.8), -30))
# ------------------------------------------------------------------ Ormund: iron, bronze, ember
@snd('toll_soft', 3, -17, -3, stereo=True, dur=(5, 12))
def _(r): return bell(.35, 8, .8, r.i)
@snd('toll', 3, -13, 1, stereo=True, ceil=-1.2, dur=(5, 12))
def _(r): return bell(.75, 9, 1, 10 + r.i)
@snd('toll_great', 2, -10.5, 4, stereo=True, ceil=-1.8, dur=(6, 14))
def _(r): b = bell(1, 11, 1.1, 20 + r.i); return layer((b, 0, 0), (hp(s('bd_big', r.i, mono=False), 42)[:S(4)], 0, -6), (decay(tuned(s('gong_fff', mono=False), 144.2, 146.8), 5), .01, -8), n=11)
@snd('slam', 5, -10, 3, ceil=-1, dur=(1, 4))
def _(r):
    u, k = r.u, r.k; deb = [(speed(s(('claves', 'woodclick_hard')[k(2)], k(3)), u(-20, -9)), t, -15 - 9 * t + u(-3, 2)) for t in np.sort(r.r.uniform(.08, 1.1, 16))]
    y = layer((hp(s('bd_big', r.i % 2), 40)[:S(2.4)], 0, -1), (hp(s('bd_open', k(4)), 45), 0, 0), (speed(s('sheet_hard', r.i), u(-7, -4)), 0, -1), (speed(s('sheet', k(5)), u(-9, -6)), .003, -5), (lp(speed(s('boom'), -4), 1500), 0, -4), (decay(speed(s('anvil', k(3)), u(-16, -13)), .9), 0, -9), (speed(grit(r, .7, 200, 7000), -5), .015, -8), (speed(s('glass', k(8)), u(-17, -13)), .03, -13), *deb, n=2.6); return tailcut(tight(sat(y, 5)))
@snd('shockwave', 3, -12, 0, ceil=-1.2, dur=(1, 4))
def _(r): u = r.u; a = whoosh(r, 2.2, [(0, 90, 0), (.12, 420, 0), (.5, 200, -3), (1, 70, -12)], .9, [(0, 0), (.09, 1), (.5, .5), (2.2, 0)]); return tailcut(tight(layer((lp(a, 2200), 0, 0), (hp(cut(s('bd_roll', 0), 1 + r.i * .4, 3.2 + r.i * .4, .01, 1.4), 45), 0, -5), (env(speed(grab('chain_long', r, 1.5), -9), [(0, .3), (.2, 1), (1.8, 0)]), .05, -14), (env(lp(speed(grab('brick', r, .9, 1), -12), 2500), [(0, 1), (1.6, 0)]), .02, -8), n=2.3)))
@snd('wave_pass', 3, -14, -2, sync='peak', tol=.35)
def _(r): a = whoosh(r, 1.1, [(0, 110, -8), (.5, 520, 0), (1, 90, -10)], .8, [(0, 0), (.5, 1), (.62, .7), (1.1, 0)]); return layer((a, 0, 0), (env(speed(grab('brick', r, .6, 0), -8), [(0, 0), (.4, 1), (.8, 0)]), .1, -10), (env(hp(cut(s('bd_roll', 1), 2, 3.1), 45), [(0, 0), (.5, 1), (1.1, 0)]), 0, -7), n=1.1)
@snd('stomp', 3, -12, 0, ceil=-1.2)
def _(r): u, k = r.u, r.k; return tailcut(tight(layer((hp(s('bd_big', r.i), 42)[:S(1.4)], 0, 0), (speed(s('sheet_low', r.i), -4), 0, -4), (speed(grit(r, .5, 250, 6000), -4), .01, -7), (speed(s('slap', k(3)), -13), 0, -9), *[(speed(s('claves', k(4)), u(-18, -10)), t, -18 - 10 * t) for t in r.r.uniform(.06, .7, 7)], n=1.6)))
def rattle(r, sec, n, lo=700, hi=1900): return [(small(r.u(lo, hi), 1.4, r.i * 100 + j, .4), t, r.u(-9, 0)) for j, t in enumerate(np.sort(r.r.uniform(0, sec, n)))]
@snd('boss_chain', 6, -18, -5, tol=.05)
def _(r): c = grab('chain_long', r, r.u(.6, 1.0), fi=.03, fo=.35); return tailcut(tight(layer((hp(speed(c, r.u(-7, -4)), 180), 0, 0), *[(a, b, g - 12) for a, b, g in rattle(r, .5, 3)], n=1.6), -30))
@snd('boss_bells', 5, -20, -7, tol=.05)
def _(r): return tailcut(tight(layer(*rattle(r, .55, 6), (hp(speed(grab('chain', r, .5), -4), 400), 0, -9), n=1.9), -30))
@snd('ignite', 3, -14, 0, ceil=-1.2, dur=(1, 4))
def _(r): u = r.u; return tailcut(tight(layer((env(speed(s('ignite'), -7 + r.i), [(0, 1), (.4, .7), (3, 0)]), 0, 0), (whoosh(r, 2.0, [(0, 150, 0), (.12, 900, 0), (.4, 420, -2), (1, 130, -10)], .9, [(0, 0), (.07, 1), (.5, .5), (2, 0)]), 0, -1), (lp(s('boom'), 500), .0, -4), (env(speed(np.tile(s('burning'), 3), -4), [(0, .2), (.3, 1), (2.6, 0)]), .05, -7), n=2.6)))
@snd('ember_land', 4, -15, -3)
def _(r): u, k = r.u, r.k; return tailcut(tight(layer((hp(s('bd_mid', k(3)), 48), 0, -1), (env(hp(speed(s('ignite'), u(-3, 2)), 150), [(0, 1), (.2, .6), (1.2, 0)]), 0, 0), (lp(speed(s('boom'), u(1, 4)), 1800), 0, -4), (speed(s('glass', k(8)), u(-16, -10)), .01, -13), (env(speed(np.tile(s('burning'), 2), u(-3, 2)), [(0, 1), (1.2, 0)]), .02, -9), n=1.4)))
@snd('ember_fall', 4, -20, -5, sync='end', tol=.5)
def _(r):  # something heavy and burning coming down: air and flame, no whistle
    a = whoosh(r, 1.0, [(0, 900, -14), (.8, 420, 0), (1, 240, 0)], .45, [(0, 0), (.8, .8), (.98, 1), (1.0, 0)]); f = env(np.interp(np.arange(S(1)) / S(1) * len(s('burning')), np.arange(len(s('burning'))), s('burning')), [(0, 0), (.95, 1), (1, 0)]); return layer((a, 0, 0), (hp(f, 250), 0, -5), n=1.0)
@snd('roar', 3, -11, 2, stereo=True, ceil=-1, tol=.1, dur=(2, 7))
def _(r):  # the voice is the bell: overtones bloom out of a reversed stroke, a throat of tuba, didgeridoo and sax behind it
    B = bell(1, 6, 1.2, 30 + r.i, True); up = env(rev(B[S(.02):S(1.0)]), [(0, 0), (.95, 1), (.98, .6)]); th = layer((cut(speed(s('weresax', r.i % 2), -19 - r.i), .1, 2.8, .12, 1.1), 0, 0), (speed(s('didge_phr', r.i + 2), -5)[:S(2.8)], 0, -3), (speed(cut(s('didge_bark', 1), 0, None), -7), .1, -4), (speed(vv.take('fx_uo_81', lambda: fx('うおおおおお', 81)), -7), 0, -2), (speed(vv.take('fx_vu_13', lambda: fx('ヴうううう', 13)), -10), .5, -3), n=3.4)
    th = env(peq(peq(lp(sat(th, 8), 3800), 420, 5, 1.2), 1100, 4, 1.5), [(0, 0), (.18, 1), (1.4, .8), (3.2, 0)]); imp = mo(bell(.8, 2.2, .7, 50, False)); br = conv(th, norm(decay(imp, 1.6)), 1); return fade(layer((up, 0, -6), (B, .85, -3), (st(norm(th)), .7, -5), (norm(br), .7, -3), (hp(s('bd_big', 1, mono=False), 42)[:S(3)], .86, -6), n=6.6), .02, 1.6)
def fx(t, style, sp=.8, p=-.08): q = vv.query(t, style); q.update(speedScale=sp, pitchScale=p, prePhonemeLength=.02, postPhonemeLength=.1, outputSamplingRate=48000); return q, style
def V(t, style, sp=.8, p=-.08): n = 'fx_' + ''.join(f'{ord(c):x}' for c in t)[:40] + f'_{style}_{int(sp * 100)}_{int(-p * 100)}'; return tight(vv.take(n, lambda: fx(t, style, sp, p)), -34)
# ---- wind-ups. sync=end: the cue is laid so that it breaks off exactly when the blow starts
def cue(sec, *L): y = layer(*L, n=sec, auto=False); return fade(y, .02, .035)
def rise(x, sec, a=.05, p=1.5): return env(x[:S(sec)], [(i / 12 * sec, a + (1 - a) * (i / 12) ** p) for i in range(13)])
def haul(r, sec, st0=-8, st1=-3): x = np.tile(s('chain_long'), 1)[S(.2):]; return rise(hp(warp(x, [(0, 2 ** (st0 / 12)), (sec, 2 ** (st1 / 12))]), 160), sec, .25)
def air_in(r, sec, lo=160, hi=1100, w=.7): return rise(sweep_band(noise(r, sec), [(0, lo, 0), (1, hi, 0)], w), sec, .03, 2)
def strain(r, sec, i=0, st0=-14, st1=-9): x = s('creak', i); x = np.concatenate([x[S(.1):S(2.0)], rev(x[S(.3):S(2.0)])]) if len(x) > S(2) else np.tile(x, 4); return rise(warp(x, [(0, 2 ** (st0 / 12)), (sec, 2 ** (st1 / 12))]), sec, .2)
def bowup(r, sec, f0_=36.7, f1=55, i=0): x = s('cb_nv'); return rise(lp(warp(x[S(.2):], [(0, .9 * f0_ / 41.2 * 1.0), (sec, f1 / 41.2)]), 1400), sec, .1)
def bloom(r, sec, force=.6): b = mo(bell(force, sec + .1, 1, 60 + r.i, True)); return rise(rev(b[S(.03):S(.03) + S(sec)]), sec, .02, 1.6)
TELL = {
    'tell_haul': (1.0, lambda r, T: cue(T, (haul(r, T), 0, 0), (air_in(r, T, 120, 700), 0, -6), (strain(r, T, 0), 0, -6), (small(980, 1.0, 3), .08, -20))),
    'tell_drag': (.95, lambda r, T: cue(T, (rise(warp(np.tile(np.concatenate([s('brick', 1)[S(.12):S(1)], rev(s('brick', 1)[S(.12):S(1)])]), 3), [(0, .5), (T, .85)]), T, .4, 1), 0, 0), (rise(speed(s('gong_scrape', 0), -7), T, .2), 0, -6), (haul(r, T, -10, -6), 0, -9))),
    'tell_backdrag': (.7, lambda r, T: cue(T, (rise(warp(np.tile(s('brick', 0)[S(.02):S(.9)], 4), [(0, .9), (T, .55)]), T, .5, 1), 0, 0), (rise(rev(cut(speed(s('sheet', 2), -5), 0, T)), T, .02, 1.4), 0, -3), (small(1320, .7, 9), .05, -17))),
    'tell_held': (1.6, lambda r, T: cue(T, (env(haul(r, .7), [(0, 1), (.62, 1), (.7, 0)]), 0, -1), (env(strain(r, T, 1, -17, -16), [(0, 0), (.6, .7), (T, 1)]), 0, -2), (rise(speed(s('cym_bow', 1), -9), T, .05), 0, -9), *[(small(740, .9, 21 + j), t, -9 + j) for j, t in enumerate((.72, 1.04, 1.36))])),
    'tell_crouch': (1.0, lambda r, T: cue(T, (hp(s('bd_rub', 1), 45)[:S(T)], 0, -3), (strain(r, T, 2, -12, -4), 0, -2), (bp(speed(s('slide_s', 2), -12), 120, 3000), .05, -6), (air_in(r, T, 100, 1600, .6), 0, -3), (haul(r, T, -4, 4), 0, -10))),
    'tell_bloom': (1.4, lambda r, T: cue(T, (bloom(r, T, .8), 0, 0), (rise(speed(s('vib_bow', 2), 0)[S(.5):], T, .05), 0, -9), (rise(rev(speed(s('nepal_med'), -9)[:S(T)]), T, .05), 0, -13))),
    'tell_whirl': (1.0, lambda r, T: cue(T, *[(whoosh(r, .34, [(0, 130, -6), (.5, 420 + 90 * j, 0), (1, 140, -8)], .7), t, -7 + 2.4 * j) for j, t in enumerate((0, .3, .54, .72))], (haul(r, T, -6, 0), 0, -4))),
    'tell_whirl2': (.8, lambda r, T: cue(T, *[(whoosh(r, .26, [(0, 180, -6), (.5, 600 + 120 * j, 0), (1, 200, -8)], .6), t, -7 + 2.2 * j) for j, t in enumerate((0, .2, .36, .5, .62))], *[(a, b, g - 7) for a, b, g in rattle(r, .6, 9, 900, 2200)])),
    'tell_shift': (.5, lambda r, T: cue(T, (bp(speed(s('slide_s', 4), -7), 200, 5000), 0, 0), (speed(V('ふんっ', 81, 1.0), -7), .08, -2), (hp(speed(grab('chain', r, .4), -3), 400), .05, -7))),
    'tell_ember1': (.9, lambda r, T: cue(T, (air_in(r, T, 180, 900), 0, 0), (rise(hp(speed(np.tile(s('burning'), 3), -7), 90), T, .1), 0, -4), (rise(bloom(r, T, .4), T), 0, -9))),
    'tell_ember2': (.9, lambda r, T: cue(T, (air_in(r, T, 260, 1500), 0, 0), (rise(hp(speed(np.tile(s('burning'), 3), -3), 150), T, .1), 0, -3), (rise(rev(speed(s('gong_smack', 0), 0)[:S(T)]), T, .05), 0, -8))),
    'tell_ember3': (1.1, lambda r, T: cue(T, (air_in(r, T, 320, 2600), 0, 0), (rise(hp(speed(np.tile(s('burning'), 4), 1), 200), T, .1), 0, -2), (rise(rev(speed(s('gong_fff'), 0)[:S(T)]), T, .02), 0, -5), (haul(r, T, -3, 5), 0, -8))),
    'tell_rain': (1.6, lambda r, T: cue(T, *[(small(f, 1.3, 40 + j), .12 * j, -5 - .3 * j) for j, f in enumerate((1760, 1568, 1397, 1318, 1175, 1047, 880, 784, 698))], (air_in(r, T, 200, 2000), 0, -5), (rise(speed(np.tile(s('burning'), 5), -2), T, .05), 0, -7))),
    'tell_rings': (1.5, lambda r, T: cue(T, *[(mo(bell(.45, 1.5, 1, 80 + j)), t, -4 + 2 * j) for j, t in enumerate((0, .42, .84))], (air_in(r, T, 90, 500), 0, -8))),
}
for k_, (T_, f_) in TELL.items(): snd(k_, 2, -16, -1, sync='end', tol=.6, dur=(.3, 2))((lambda f, T: lambda r: f(r, T))(f_, T_))
@snd('boss_effort', 5, -15, -3, tol=.05)
def _(r): v = V(('ぬうんっ', 'ふんっ', 'ぐうっ', 'うおっ', 'があっ')[r.i], 81, .95); v = env(sway(r, speed(v, r.u(-9, -7)), -3), [(0, .9), (.12, 1), (.35, .7), (.8, 0)]); b = conv(v, norm(decay(mo(bell(.6, 1.6, .8, 55, False)), 1.1))); return tailcut(tight(layer((peq(sat(v, 6), 300, 3), 0, 0), (b, 0, -3), (env(speed(s('didge_bark', r.i), -8), [(0, 1), (.9, 0)]), .01, -7), n=1.7)))
@snd('boss_hurt', 4, -14, -2)
def _(r): v = speed(V(('ぐうっ', 'がっ', 'ぬうっ', 'ぐああっ')[r.i], 82, .95), r.u(-8, -6)); v = env(sway(r, v, -4), [(0, 1), (.2, .8), (.7, 0)]); return tailcut(tight(layer((mo(bell(.7, 2.4, 1.2, 90 + r.i, False)), 0, -1), (conv(v, norm(decay(mo(bell(.6, 1.4, .8, 56, False)), .9))), 0, -4), (sat(v, 5), 0, -5), (decay(speed(s('sheet', r.i), -5), .7), 0, -6), n=2.4)))
@snd('boss_fall', 1, -10, 3, stereo=True, ceil=-1.6, dur=(3, 9))
def _(r): 
    k = r.k; deb = [(speed(s('claves', k(4)), r.u(-20, -9)), t, -20 + r.u(-4, 3), r.u(-.7, .7)) for t in np.sort(r.r.uniform(.1, 2.6, 26))]; bl = [(small(r.u(700, 1900), 1.6, 300 + j), t, -16 - 3 * t, r.u(-.6, .6)) for j, t in enumerate(np.sort(r.r.uniform(.05, 2.4, 14)))]
    return fade(layer((st(hp(s('bd_big', 1), 42)[:S(3)]), 0, 0), (st(speed(s('sheet_hard', 2), -8)), 0, -2), (bell(1, 7.5, 1.4, 99), .02, 0), (st(speed(s('sheet_hard', 4), -6)), .42, -4), (st(hp(s('bd_open', 2), 42)), .42, -3), (st(cut(speed(s('chain_long'), -6), .5, 4, .05, 1.5)), .1, -7), *deb, *bl, n=8), .001, 2.2)
# ------------------------------------------------------------------ foes: breath of the drowned, cloth and grief, iron
def gurgle(v, r, amt=.7): b = s('bubbles', r.k(3)); b = np.tile(b, 3); e = np.sqrt(np.convolve(lp(b, 900) ** 2, np.ones(480) / 480, 'same')); e = e[:len(v)] / (np.percentile(e, 92) + 1e-9); return v * (1 - amt + amt * np.clip(e, 0, 1.5))
def drowned(r, t, st, sp=.75, bub=-7, fall=-2): v = sway(r, speed(V(t, 86, sp), st + r.u(-1, 1)), fall); v = gurgle(v, r); w = sway(r, speed(V(t, 13, sp), st - 2), fall); w = w[:len(v)]; y = layer((lp(v, 3600), 0, 0), (lp(gurgle(w, r, .9), 1200), .02, -7), (lp(speed(s('bubbles', r.k(3)), r.u(-9, -5)), 1500)[:max(len(v), S(.4))], 0, bub), (lp(speed(s('didge_sus', r.k(3)), -3), 900)[:len(v)], 0, -18)); return y
def pall(r, t, st, sp=.85, fall=-2): v = sway(r, speed(V(t, 13, sp), st + r.u(-1, 1)), fall); h = norm(decay(speed(s('sheet_low', 0), 5), .35)); return layer((lp(sat(v, 6), 2600), 0, 0), (conv(v, h), 0, -5), (lp(speed(s('didge_bark', r.i), -6), 1500)[:max(S(.45), int(len(v) * 1.15))], 0, -11))
def mourn(r, t, st, sp=.8, fall=-1.5): v = sway(r, speed(V(t, 86, sp), st + r.u(-.7, .7)), fall, .5); c = speed(s('cym_bow', r.k(4)), -14); return layer((bp(v, 250, 7000), 0, 0), (morph_env(bp(c, 300, 3500)[S(.4):], v), 0, -17), (morph_env(noise(r, len(v) / SR + .1)[:len(v)], v) * .5, 0, -19))
E_ = lambda y: tailcut(tight(hp(y, 70), -32), -46)
@snd('drowned_alert', 4, -18, -5, tol=.08)
def _(r): return E_(drowned(r, ('ヴおおおお', 'あああう', 'おおううう', 'ううああ')[r.i], -4))
@snd('drowned_attack', 5, -18, -4, tol=.08)
def _(r): return E_(drowned(r, ('があっ', 'ああっ', 'うああっ', 'ごおっ', 'ぐああ')[r.i], -3, sp=1.0))
@snd('drowned_hurt', 5, -18, -6, tol=.05)
def _(r): return E_(drowned(r, ('ぐっ', 'がっ', 'ごふっ', 'うぐっ', 'おっ')[r.i], -2, sp=1.1))
@snd('drowned_death', 4, -18, -4, tol=.08)
def _(r): return E_(env(drowned(r, ('おおおお', 'ああああう', 'ごおおお', 'うううああ')[r.i], -5, sp=.6, bub=-3, fall=-7), [(0, 1), (.8, .8), (2.4, 0)]))
@snd('drowned_idle', 4, -22, -10, tol=.15)
def _(r): return E_(drowned(r, ('うううう', 'おおおう', 'んんんん', 'ああう')[r.i], -6, sp=.55, bub=-4))
@snd('mourner_alert', 4, -19, -2, tol=.12)
def _(r): return E_(mourn(r, ('はああああ', 'ひゅううう', 'あああああ', 'ふうううう')[r.i], 1))
@snd('mourner_attack', 5, -19, -2, tol=.08)
def _(r): return E_(mourn(r, ('はっ', 'ふっ', 'せいっ', 'はあっ', 'しっ')[r.i], 2, 1.05))
@snd('mourner_hurt', 5, -19, -3, tol=.05)
def _(r): return E_(mourn(r, ('くっ', 'あっ', 'うっ', 'かはっ', 'ぐっ')[r.i], 2, 1.05))
@snd('mourner_death', 4, -19, -5, tol=.1)
def _(r): return E_(env(mourn(r, ('ああああああ', 'はああああ', 'うううああ', 'あああう')[r.i], 2, .62, -6), [(0, 1), (.7, .6), (1.9, 0)]))
@snd('pall_alert', 3, -17, -4, tol=.08)
def _(r): return E_(pall(r, ('ヴうううう', 'ぬううう', 'おおおお')[r.i], -7, .7))
@snd('pall_attack', 5, -17, -4, tol=.08)
def _(r): return E_(pall(r, ('ぬうんっ', 'ふんっ', 'うおっ', 'ぐおっ', 'ぬあっ')[r.i], -6, 1.0))
@snd('pall_hurt', 4, -17, -5, tol=.05)
def _(r): return E_(pall(r, ('ぐっ', 'ぬっ', 'うぐっ', 'ごっ')[r.i], -6, 1.05))
@snd('pall_death', 3, -16, -3, tol=.08)
def _(r): return E_(env(pall(r, ('ぐおおおお', 'うううおお', 'ぬああああ')[r.i], -6, .6, -6), [(0, 1), (1, .8), (3, 0)]))
def me(r, t, st, sp): v = speed(V(t, 86, sp), st + r.u(-.6, .6)); return layer((bp(v, 180, 6500), 0, 0), (lp(speed(V(t, 13, sp), st + 1), 1600)[:len(v)], 0, -9))
@snd('player_effort', 5, -21, -13, tol=.08)
def _(r): return E_(me(r, ('ふっ', 'はっ', 'んっ', 'くっ', 'ふんっ')[r.i], 1, 1.1))
@snd('player_hurt', 5, -19, -8, tol=.05)
def _(r): return E_(me(r, ('ぐっ', 'うっ', 'かっ', 'あぐっ', 'くうっ')[r.i], 1, 1.05))
@snd('player_death', 2, -18, -6, tol=.08)
def _(r): return E_(layer((me(r, ('があっ', 'ぐああっ')[r.i], 0, .9), 0, 0), (bp(speed(s('exhale'), -3), 200, 4000), .7, -5), n=2.0))
# ------------------------------------------------------------------ far sounds of the place, scattered by the game around the listener
@snd('amb_drip', 8, -24, -12, tol=.03)
def _(r): j = r.k(count('drops')); x = s('drops', j); d = slices('drops', .3, .15, .004, j) or [0]; x = cut(x, d[r.k(len(d))], None)[:S(.7)]; return tailcut(tight(layer((decay(hp(speed(x, r.u(-5, 6)), 110), .5), 0, 0), (decay(speed(s('chime_D5'), r.u(3, 9)), .12), 0, -22), n=.8)))
@snd('amb_creak', 5, -24, -10, tol=.3, dur=(1, 6))
def _(r): return tailcut(tight(lp(layer((env(sway(r, np.concatenate([groan(r, r.i % 3, r.u(-15, -10), 2.6)] * 1), -2), [(0, .3), (.8, 1), (2.6, 0)]), 0, 0), (groan(r, r.k(3), -20, 3), .5, -5), (decay(speed(s('sheet_low', r.k(3)), -12), 1.2), r.u(.9, 1.6), -14), n=3.6), 2200), -30))
@snd('amb_chain', 4, -26, -12, tol=.1)
def _(r): return tailcut(tight(lp(layer((grab('chain_long', r, 1.3, fi=.2, fo=.7), 0, 0), (small(r.u(600, 900), 1.6, 70 + r.i, .3), r.u(.3, .8), -10), n=2.2), 3500), -30))
@snd('amb_bell', 3, -26, -9, stereo=True, tol=.1, dur=(5, 12))
def _(r):  # a drowned bell a mile off: strike gone, only the hum and its neighbours, smeared by distance
    b = bell(.5, 9, .4, 200 + r.i, False, D2 * (1, 1, 2 ** (5 / 12))[r.i]); b = lp(shelf(b, 600, -9), 1400, 2); w = conv(b, norm(decay(cut(s('ir_hall', 0, mono=False), .02, 3), 3.5))); return fade(layer((b, 0, -5), (w, .04, 0), n=10), .02, 3)
@snd('amb_moan', 3, -26, -13, tol=.3, dur=(1, 6))
def _(r): v = V(('おおおお', 'うううう', 'あああう')[r.i], 86, .5); v = lp(sway(r, speed(v, -6), -3, .7), 1300); return fade(v, .3, .8)
if __name__ == '__main__':
    import build; build.sfx(sys.argv[1:])
