"""Ormund's bell. A real bronze bourdon in D (hum D2, prime D3, minor tierce F3, quint A3, nominal D4) assembled from recorded
hand chimes, tubular bells and gongs brought to the partials of a church bell, then cracked: split partials that beat, an edge
buzz that only speaks while the metal moves far enough to touch itself, and a decay shorter than a sound bell would have."""
from dsp import *
from sources import s, files
D2 = 73.416
def tuned(x, frm, to): return speed(x, r=to / frm)
def part(f, amp, t60, det=0.0, att=0.004):
    """one partial, played by the recorded hand chime (its own shimmer and decay stay in)"""
    c = s('chime_D3', mono=False); F = 293.9; a = decay(tuned(c, F, f * (1 + det)), t60); return fade(norm(a, amp), att, 0.05)
def bell(force=1.0, sec=9.0, crack=1.0, seed=0, strike=True, base=D2):
    r = np.random.default_rng(900 + seed); k = base / D2; N = sec; j = lambda c: 1 + r.uniform(-c, c)
    bright = -14 * (1 - force)  # softer strokes excite fewer high partials
    P = [(0.5, -9, 17), (1, 0, 11), (1.0045 + 0.002 * crack, -6, 8), (1.189, -2, 9), (1.195, -9, 5.5), (1.498, -8, 6), (2.0, -1.5 + bright * .3, 6.5), (2.013, -8 + bright * .3, 4), (2.378, -9 + bright * .5, 3.6), (2.52, -18 + bright * .5, 2.4),  # the true tenth of a bell is major: kept faint, it would fight the minor third of the score
         (3.01, -5 + bright * .5, 3.4), (3.36, -11 + bright * .5, 2.6), (4.03, -8 + bright * .8, 2.4), (5.42, -12 + bright, 1.6), (6.81, -15 + bright, 1.1), (8.21, -19 + bright, .8)]
    body = mix(*[(part(2 * base * m, g + r.uniform(-1, 1), t * j(.12) * (1 - .18 * crack), r.uniform(-.0006, .0006)), 0, 0, r.uniform(-.25, .25)) for m, g, t in P], n=N, stereo=True)
    gong = tuned(s('gong_f' if force > .55 else 'gong_mf', mono=False), 144.2, 2 * base); gong = decay(shelf(hp(gong, 55 * k), 1500, -2 + bright * .4), 9.0); tub = decay(tuned(s('tub_D3', mono=False), 587.3, 4 * base), 3.2); tub2 = decay(tuned(s('tub_D3', mono=False), 587.3, 8.06 * base), 2.0)
    y = mix((norm(body), 0, 0), (norm(gong), 0, -5), (norm(tub), 0, -8 + bright * .4), (norm(tub2), 0, -14 + bright * .6), n=N)
    if crack > 0:  # the crack: edges rattle against each other once per cycle while the swing is wide
        e = norm(lp(mo(y), 900)); b = sat(e, 16 * force + 6, .55) - sat(e, 4, .2); b = bp(b, 900, 5200, 2); b = decay(b, .95 + .5 * force); lead = np.maximum(0, np.abs(e) - .22) ** .5; b = b * lp(lead, 400, 1)
        clk = decay(tuned(s('brake_susp', 1), 637, 5.1 * base * 1.31), .7); y = mix((y, 0, 0), (norm(b), 0, -15 + 5 * crack * force, .15), (norm(clk), .002, -16 + bright * .5, -.1), n=N)
    if strike:
        hit = mix((norm(speed(s('brake', 1), -13 + r.uniform(-.6, .6))), 0, -3), (norm(speed(s('anvil', r.integers(3)), -17)), 0, -9 + bright * .5), (norm(lp(s('bd_open', r.integers(4)), 260)), 0, -1), (norm(hp(speed(s('sheet_low', r.integers(3)), -3), 70)), 0, -8), n=1.6); y = mix((y, 0, 0), (norm(shelf(hit, 2500, -6 + bright * .5)), 0, -5 - 4 * (1 - force)), n=N)
    y = hp(y, 48 * k, 2); y = shelf(y, 300, 5 * min(1, force + .2));  # small speakers live on the partials above the hum
    w = 1 + .06 * force * np.sin(2 * np.pi * (.83 + .2 * r.random()) * np.arange(len(y)) / SR)  # slow swing of the hung bell
    return fade(norm(mul(y, w), -1), .0008, min(1.8, sec * .3))
def small(f, sec=2.2, seed=0, force=1.0):
    """one of the yoke's small bells"""
    r = np.random.default_rng(seed); n = files('nepal'); x = s('nepal', r.integers(len(n))); x = decay(speed(x, r.uniform(-7, -3)), 1.6); c = decay(tuned(s('chime_D5'), 1174.7, f), 1.4); t = decay(tuned(s('tub_D4'), 726, f * 1.19), 1.0); return tailcut(mix((norm(c), 0, -4), (norm(x), 0, -7), (norm(t), 0, -9), (norm(decay(speed(s('agogo', r.integers(5)), -5), .25)), 0, -9 + 4 * force), n=sec))
