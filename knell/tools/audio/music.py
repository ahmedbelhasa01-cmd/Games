"""The score of KNELL. D minor, because the bell is in D. One idea holds it together: the knell motif A - D - F - E, three steps up and a sigh that
never lands; only the victory cue lets the E fall to D. The fight walks over a chromatic lament bass (D C# C B Bb A G A), one step per bar.
Both phases keep the same bar, 2.609 s, so the bell never changes its pace: phase one counts it in three (69), phase two in four (92)."""
import os, glob
from dsp import *
from sampler import *
from sources import s, VS, used
from bell import bell, D2
import space
PC = f'{VS}/Percussion'
def raw(p, i=0, mono=False): f = sorted(glob.glob(f'{PC}/{p}')); f = f[i % len(f)]; used.add(f); return read(f, mono)
_h = {}
def hall(sec=4.2):
    if sec not in _h: _h[sec] = space.ir([(space.early([(.012, -1, -.6), (.021, -2, .6), (.037, -4, -.1), (.058, -7, .3)]), 0), (space.tail(sec, tuple(x * sec / 4.2 for x in (2.6, 3.4, 3.2, 2.4, 1.2)), 11, .05), -4)], 110, 8000)
    return _h[sec]
_b = {}
def B(sc, bus, t, force=.6, g=0.0, sec=9, cr=.8):
    k = (round(force, 2), sec, cr)
    if k not in _b: _b[k] = bell(force, sec, cr, 500 + len(_b))
    sc.add(bus, _b[k], t, g)
def timp(sc, t, n='D', v=.6, g=0.0):
    d, f, to = {'D': (3, 142.6, 146.83), 'A': (2, 122.0, 110.0), 'G': (2, 122.0, 98.0)}[n]; x = raw(f'Timpani/Timpani{d}_Hit_v{4 if v > .45 else 3}_*.wav', int(sc.r.integers(2))); x = norm(decay(speed(x, r=to / f), 3.0), -9 + 18 * np.log10(max(v, .05))); sc.add('prc', shelf(x, 1200, -6 * (1 - v)), t + sc.r.normal(0, .005), g, -.12)
def roll(sc, t, sec, n='D', g0=-26, g1=-8):
    x = speed(raw(f'Timpani/Rolls/Timpani{3 if n == "D" else 2}_Roll_v5*.wav'), r=146.83 / 142.6 if n == 'D' else 110 / 122); x = norm(x[S(2):S(2 + sec)]); f = np.linspace(0, 1, len(x)); sc.add('prc', fade(mul(x, db(g0 + (g1 - g0) * f ** 1.3)), .05, .05), t, 0, -.12)
def cym(sc, t, kind='crash', g=0.0):
    if kind == 'cresc': x = raw('susCymb1-cresc-Median*.wav'); e = np.sqrt(uniform_filter1d(mo(x) ** 2, S(.05))); k = int(np.argmax(e)); a = min(k, S(4)); sc.add('prc', fade(norm(x[k - a:k + S(4)], -12), .4, 2), t - a / SR, g, .3); return
    x = raw('susCymb1-hit_f_*.wav' if kind == 'crash' else 'gongHit_f.wav', int(sc.r.integers(2))); sc.add('prc', fade(norm(x[:S(7)], -13), .001, 3), t, g, .3 if kind == 'crash' else -.2)
def bd(sc, t, v=.7, g=0.0): sc.add('prc', norm(hp(decay(s('bd_open', int(sc.r.integers(4)), False), 1.2), 45), -10 + 14 * np.log10(v)), t, g)
def anvil(sc, t, g=0.0): x = s('anvil', int(sc.r.integers(3)), False); y = s('brake', int(sc.r.integers(5)), False); sc.add('prc', mix((norm(decay(speed(x, -7), 1.4), -11), 0, 0), (norm(decay(speed(y, -10), .8), -11), 0, -3)), t + sc.r.normal(0, .004), g, .22)
def snare(sc, t, v=.5, g=0.0): x = raw(f'Snare2-HitSN_v{1 if v < .3 else 3 if v < .5 else 5 if v < .75 else 7}_*.wav', int(sc.r.integers(2))); sc.add('prc', norm(hp(speed(x, -3), 110), -11 + 20 * np.log10(v + .15)), t + sc.r.normal(0, .005), g, .12)
SEND = {'str': -8, 'low': -13, 'brs': -8, 'org': -7, 'prc': -11, 'bel': -9, 'solo': -8}
def room(wet=0.0, sec=4.2):
    def fx(b, x):
        w = np.stack([signal.fftconvolve(x[:, c], hall(sec)[:, c])[:len(x)] for c in (0, 1)], 1); y = x + w * db(SEND[b] + wet)
        if b in ('str', 'org'): y = peq(hp(y, 85), 280, -2.5, .8)
        if b == 'low': y = peq(hp(y, 48), 190, -2, .9)
        return y
    return fx
def master(y, loop=False, air=3.5):
    """a loop is filtered with its own end in front of it: started from silence the filters would click on the first sample of every pass"""
    k = S(2) if loop else 0; z = np.concatenate([y[-k:], y]) if loop else y
    return shelf(shelf(peq(hp(z, 45), 230, -1.5, .7), 2200, air * .7), 6000, air)[k:]
def lim(y, c, loop=False): k = S(2) if loop else 0; return limit(np.concatenate([y[-k:], y]) if loop else y, c)[k:]
# ---------------------------------------------------------------- harmony of the fight: sub bass, cello bass, three voices, drum
LAM = [('D2', 'D3', ('A2', 'D3', 'F3'), 'D'), ('C#2', 'C#3', ('A2', 'C#3', 'E3'), 'A'), ('C2', 'C3', ('A2', 'C3', 'F3'), 'A'), ('B1', 'B2', ('B2', 'D3', 'G3'), 'D'), ('A#1', 'A#2', ('A#2', 'D3', 'F3'), 'D'), ('A1', 'A2', ('A2', 'C#3', 'E3'), 'A'), ('G1', 'G2', ('A#2', 'D3', 'G3'), 'G'), ('A1', 'A2', ('A2', 'C#3', 'G3'), 'A')]
OST = [('D3', 'A3', 'D4', 'F4'), ('C#3', 'A3', 'E4', 'A3'), ('C3', 'A3', 'C4', 'F4'), ('B2', 'G3', 'D4', 'G4'), ('A#2', 'F3', 'A#3', 'D4'), ('A2', 'E3', 'A3', 'C#4'), ('G2', 'D3', 'A#3', 'D4'), ('A2', 'E3', 'G3', 'C#4')]
# lines in three: (beat, length, note). The motif and its sequences over the lament; the long line of the strings
MOT = [[(0, 1, 'A3'), (1, 1, 'D4'), (2, 1, 'F4')], [(0, 3, 'E4')], [(0, 1, 'A3'), (1, 1, 'C4'), (2, 1, 'F4')], [(0, 3, 'D4')], [(0, 1, 'A#3'), (1, 1, 'D4'), (2, 1, 'F4')], [(0, 3, 'E4')], [(0, 1, 'G4'), (1, 1, 'F4'), (2, 1, 'D4')], [(0, 2, 'C#4'), (2, 1, 'E4')]]
MEL = [[(0, 2, 'A4'), (2, 1, 'G4')], [(0, 1.5, 'A4'), (1.5, .5, 'G4'), (2, 1, 'E4')], [(0, 2, 'F4'), (2, 1, 'A4')], [(0, 2, 'D5'), (2, 1, 'B4')], [(0, 1.5, 'D5'), (1.5, .5, 'C5'), (2, 1, 'A#4')], [(0, 3, 'A4')], [(0, 1, 'A#4'), (1, 1, 'A4'), (2, 1, 'G4')], [(0, 2, 'E4'), (2, 1, 'C#4')]]
_4 = {0: 0, 1: 1.5, 1.5: 2, 2: 3, 3: 4}  # the same line in a bar of four: 3 + 3 + 2
four = lambda L: [[(_4[a], _4[a + d] - _4[a], n) for a, d, n in b] for b in L]
up = lambda n, k=12: midi(n) + k
def line(sc, bus, name, L, t0, bar, q, tr=0, vel=.6, g=0.0, pan=0.0, leg=1.04, sw=None, **k):
    for i, b in enumerate(L):
        for a, d, n in b: sc.n_(bus, name, midi(n) + tr, t0 + i * bar + a * q, d * q * leg, vel + (.06 if a == 0 else 0), g, pan, sw=sw or ([(0, -5), (.35, 0), (1, -5)] if d >= 2 else None), **k)
def boss1():
    q = 60 / 69; bar = 3 * q; N = 32; T = lambda b, bt=0: (b * 3 + bt) * q; lo, hi = Score(N * bar, 3, 7), Score(N * bar, 4, 7); SW = [(0, -15), (.72, 0), (.86, -2), (1, -12)]
    for b in range(N):
        root, r8, ch, tn = LAM[b % 8]; o = OST[b % 8]; z = b // 8; t = T(b)
        # base: bell, basses, cellos walking in eighths, drum
        if b % 4 == 0: B(lo, 'bel', t, .75, -7 if b % 8 else -5)
        elif b % 2 == 0: B(lo, 'bel', t, .4, -13)
        lo.n_('low', 'cb', root, t, bar, .55 + .07 * z, -2, .1, rel=.4); lo.n_('low', 'vc', r8, t, bar, .4 + .08 * z, -9, .3, rel=.4)
        for k, (i, v) in enumerate(((0, .75), (1, .34), (2, .5), (1, .34), (2, .46), (3, .4))): lo.n_('low', 'vcs', o[i], t + k * q / 2, .5, v + .04 * z, 0, .32)
        for k, v in ((0, .7), (2, .4), (4, .4)): lo.n_('low', 'cbs', root, t + k * q / 2, .5, v, -4, .1)
        timp(lo, t, tn, .62 + .05 * z); timp(lo, t + 2.5 * q, tn, .3); bd(lo, t, .5 + .08 * z, -5)
        if b % 4 == 3: [timp(lo, t + (2 + k / 3) * q, tn, .3 + .1 * k) for k in range(3)]
        if b >= 4: lo.n_('str', 'va', [ch[1], ch[2]], t, bar, .4, -9 + min(3, z), -.05, att=.12, rel=.5)
        # upper stem: brass breathing in two-bar waves, organ, violins
        v = .45 + .11 * z; hi.n_('brs', 'tb', list(ch), t, bar * .98, v, -5 + z, -.28, sw=SW if b % 2 else [(0, -13), (1, -5)]); hi.n_('low', 'tu', r8, t, bar * .98, v, -7 + z, -.35, sw=SW if b % 2 else [(0, -11), (1, -4)])
        if z >= 1 and b % 8 >= 4 or z == 3: hi.n_('str', 'vct', [r8, ch[1]], t, bar, .5, -9 + z, .3, att=.1)
        if z >= 2: hi.n_('org', 'orl', [up(x) for x in ch], t, bar * .99, .6, -11 + 2 * (z - 2), 0, rel=.25); hi.n_('org', 'renf', [up(ch[0]), up(ch[2])], t, bar * .99, .6, -15 + 2 * (z - 2), .1, rel=.2); hi.n_('low', 'pdl', r8, t, bar * .99, .6, -15)
        if z == 3: hi.n_('str', 'vnt', [up(ch[1], 24), up(ch[2], 24)], t, bar, .55, -13, -.35, att=.1)
    line(lo, 'brs', 'hn', MOT, T(8), bar, q, 0, .5, -5, -.38); line(lo, 'brs', 'hn', MOT, T(24), bar, q, 0, .75, -2, -.38); line(lo, 'solo', 'solo', MOT[:4], T(4), bar, q, -12, .55, -6, .25)
    line(hi, 'str', 'vn', MEL, T(16), bar, q, 0, .65, 0, -.35, rel=.45); line(hi, 'str', 'va', MEL, T(16), bar, q, -12, .65, -3, .0, rel=.45); line(hi, 'str', 'vn', MEL, T(24), bar, q, 12, .8, -2, -.35, rel=.45); line(hi, 'str', 'va', MEL, T(24), bar, q, 0, .8, -2, 0, rel=.45)
    line(hi, 'brs', 'tp', MOT, T(24), bar, q, 0, .6, -5, .15); line(hi, 'brs', 'tb', MOT, T(24), bar, q, -12, .8, -4, -.2)
    for b in (8, 16, 24): cym(hi, T(b), 'cresc', -8 if b == 8 else -4)
    cym(hi, T(16), 'crash', -8); cym(hi, T(24), 'crash', -4); cym(lo, T(0), 'gong', -6); cym(lo, T(16), 'gong', -8); roll(hi, T(23), bar, 'A', -28, -9); roll(lo, T(31), bar, 'A', -28, -12)
    return bar, lo, hi
def boss2():
    q = 60 / 92; bar = 4 * q; N = 32; T = lambda b, bt=0: (b * 4 + bt) * q; lo, hi = Score(N * bar, 5, 7), Score(N * bar, 6, 7)
    DOM = ('A1', 'A2', ('A2', 'C#3', 'E3'), 'A'); C_ = [('A#1', 'A#2', ('A#2', 'D3', 'F3'), 'D'), ('C2', 'C3', ('C3', 'E3', 'G3'), 'G'), ('D2', 'D3', ('A2', 'D3', 'F3'), 'D'), ('D2', 'D3', ('D3', 'F3', 'A3'), 'D'), ('A#1', 'A#2', ('A#2', 'D3', 'F3'), 'D'), ('C2', 'C3', ('C3', 'E3', 'G3'), 'G'), DOM, DOM]
    OC = [('A#2', 'F3', 'A#3', 'D4'), ('C3', 'G3', 'C4', 'E4'), ('D3', 'A3', 'D4', 'F4'), ('D3', 'A3', 'D4', 'F4'), ('A#2', 'F3', 'A#3', 'D4'), ('C3', 'G3', 'C4', 'E4'), ('A2', 'E3', 'A3', 'C#4'), ('A2', 'E3', 'A3', 'C#4')]
    E_ = [('A1', 'A2', x, 'A') for x in (('A2', 'D3', 'F3'), ('A#2', 'D3', 'F3'), ('A#2', 'D3', 'G3'), ('A2', 'C#3', 'E3'), ('A2', 'D3', 'F3'), ('A#2', 'D3', 'F3'), ('A#2', 'C#3', 'G3'), ('A2', 'C#3', 'G3'))]
    OE = [('A2', 'D3', 'A3', 'F4'), ('A2', 'D3', 'A#3', 'F4'), ('A2', 'D3', 'A#3', 'G4'), ('A2', 'E3', 'A3', 'C#4'), ('A2', 'D3', 'A3', 'F4'), ('A2', 'D3', 'A#3', 'F4'), ('A2', 'C#3', 'A#3', 'G4'), ('A2', 'C#3', 'G3', 'E4')]
    H, O = LAM + C_ + LAM + E_, OST + OC + OST + OE
    for b in range(N):
        root, r8, ch, tn = H[b]; o = O[b]; z = b // 8; t = T(b)
        B(lo, 'bel', t, .85 if b % 2 == 0 else .55, -5 if b % 8 == 0 else -9 if b % 2 == 0 else -14)
        lo.n_('low', 'cb', root, t, bar, .7, -2, .1, rel=.25)
        for k in range(8): lo.n_('low', 'vcs', o[(0, 2, 1, 0, 2, 1, 0, 2)[k]], t + k * q / 2, .4, .8 if k in (0, 3, 6) else .52, 0, .32, hum=.007)
        for k in (0, 3, 6): lo.n_('low', 'cbs', root, t + k * q / 2, .4, .75, -2, .1, hum=.007)
        for k in range(16): lo.n_('str', 'vas', o[(1, 2, 3, 2)[k % 4]], t + k * q / 4, .3, .62 if k in (0, 6, 12) else .36, -5, -.02, hum=.006)
        timp(lo, t, tn, .8); timp(lo, t + 1.5 * q, tn, .5); timp(lo, t + 3 * q, tn, .62); bd(lo, t, .85, -3); bd(lo, t + 1.5 * q, .5, -7); bd(lo, t + 3 * q, .55, -6)
        if b % 4 == 3: [timp(lo, t + (3 + k / 4) * q, tn, .4 + .12 * k) for k in range(1, 4)]
        for k in range(16): snare(lo, t + k * q / 4, .62 if k in (0, 6, 12) else .2 + (.1 if k > 12 else 0), -7 + (2 if z == 3 else 0) + (b % 8) * .15)
        for k, v in ((0, .75), (1.5, .6), (3, .66)): lo.n_('brs', 'tbs', list(ch), t + k * q, .5, v, -6, -.28)
        lo.n_('low', 'tu', r8, t, bar * .9, .75, -8, -.35, sw=[(0, 0), (.4, -6), (1, -3)])
        # upper stem
        hi.n_('org', 'renf', [up(x) for x in ch], t, bar * .99, .7, -9, .08, rel=.18); hi.n_('org', 'orl', [up(ch[0]), up(ch[1]), up(ch[2]), up(ch[1], 24)], t, bar * .99, .7, -9, -.05, rel=.2); hi.n_('low', 'pdl', r8, t, bar * .99, .7, -12)
        w = 24 if z else 12; hi.n_('str', 'vnt', [up(ch[1], w), up(ch[2], w)], t, bar, .75, -8 + (2 if z == 3 else 0), -.36, att=.04); hi.n_('str', 'vat', [up(ch[0]), up(ch[2])], t, bar, .7, -9, .05, att=.04)
        for k, g in ((0, -3), (1.5, -9), (3, -7)) if b % 2 or z >= 2 else ((0, -3),): anvil(hi, t + k * q, g)
        if z: hi.n_('brs', 'tb', list(ch), t, bar * .97, .85, -5, -.25, sw=[(0, -4), (.8, 0), (1, -4)])
    M4, L4 = four(MOT), four(MEL)
    for z, v, g in ((0, .85, 1), (2, .9, 1)): line(lo, 'brs', 'hn', M4, T(8 * z), bar, q, 0, v, g, -.4, .98); line(lo, 'brs', 'tb', M4, T(8 * z), bar, q, -12, v, g - 2, -.2, .98)
    LIFT = four([[(0, 1, 'D4'), (1, 1, 'F4'), (2, 1, 'A#4')], [(0, 2, 'G4'), (2, 1, 'C5')], [(0, 2, 'A4'), (2, 1, 'F4')], [(0, 3, 'D5')], [(0, 1.5, 'D5'), (1.5, .5, 'C5'), (2, 1, 'A#4')], [(0, 2, 'C5'), (2, 1, 'G4')], [(0, 3, 'A4')], [(0, 1, 'A4'), (1, 1, 'C#5'), (2, 1, 'E5')]])
    line(lo, 'brs', 'hn', LIFT, T(8), bar, q, 0, .85, 0, -.4); line(hi, 'brs', 'tp', LIFT, T(8), bar, q, 0, .75, -2, .18); line(hi, 'str', 'vn', LIFT, T(8), bar, q, 12, .85, 0, -.35)
    line(hi, 'brs', 'tp', M4, T(0), bar, q, 0, .75, -3, .18); line(hi, 'str', 'vn', L4, T(16), bar, q, 12, .9, 2, -.35, rel=.3); line(hi, 'str', 'va', L4, T(16), bar, q, 0, .85, 0, 0, rel=.3); line(hi, 'brs', 'tp', L4, T(16), bar, q, 0, .85, -2, .18)
    PED = four([[(0, 3, 'D4')], [(0, 3, 'F4')], [(0, 3, 'G4')], [(0, 2, 'E4'), (2, 1, 'C#4')], [(0, 3, 'A4')], [(0, 3, 'A#4')], [(0, 3, 'C#5')], [(0, 1.5, 'E5'), (1.5, 1.5, 'C#5')]]); line(lo, 'brs', 'hn', PED, T(24), bar, q, -12, .8, 0, -.4); line(hi, 'brs', 'tp', PED, T(24), bar, q, 0, .8, -2, .18); line(hi, 'str', 'vn', PED, T(24), bar, q, 12, .85, 0, -.35)
    for b in (8, 16, 24): cym(hi, T(b), 'cresc', -5); cym(hi, T(b), 'crash', -3)
    cym(hi, T(0), 'crash', -3); cym(lo, T(0), 'gong', -5); roll(hi, T(30), 2 * bar, 'A', -24, -7); roll(hi, T(15), bar, 'A', -24, -9)
    return bar, lo, hi
def turn():
    """one bar between the phases: the bell breaks, the drums roll, everything leans on the dominant, and the three beats have become four"""
    q = 60 / 92; L = 4 * q; sc = Score(L, 8, 7); sc.loop = False; B(sc, 'bel', 0, 1, -1, 9, 1.2); bd(sc, 0, 1); cym(sc, 0, 'gong'); anvil(sc, 0); roll(sc, .1, L - .12, 'A', -18, -3); x = raw('susCymb1-cresc-Short*.wav'); e = np.sqrt(uniform_filter1d(mo(x) ** 2, S(.05))); k = int(np.argmax(e)); a = min(k, S(L - .05)); sc.add('prc', fade(norm(x[k - a:k + S(4)], -11), .3, 2), L - a / SR, 0, .3)
    sw = [(0, -18), (.6, -8), (1, 1)]
    for n, bus, p, g in (('tb', 'brs', ('A2', 'C#3', 'G3'), -3), ('hn', 'brs', ('E3', 'A#3'), -3), ('tu', 'low', ('A1',), -4), ('vct', 'str', ('A2', 'G3'), -4), ('vat', 'str', ('C#4', 'E4'), -5), ('vnt', 'str', ('A#4', 'G5'), -6), ('renf', 'org', ('A3', 'C#4', 'G4', 'A#4'), -8), ('cb', 'low', ('A1',), -2)): sc.n_(bus, n, list(p), .03, L - .05, .85, g, {'brs': -.25, 'str': .1}.get(bus, 0), sw=sw, rel=.12)
    for k in range(16): snare(sc, k * q / 4, .15 + .045 * k, -4)
    return L, sc
def title():
    q = 60 / 54; bar = 4 * q; N = 18; sc = Score(N * bar, 9, 8); T = lambda b, bt=0: (b * 4 + bt) * q
    P = [('D2', 'A2', 'D3', 'F3'), ('A#1', 'A#2', 'D3', 'F3'), ('G1', 'A#2', 'D3', 'G3'), ('A1', 'A2', 'D3', 'E3'), ('D2', 'A2', 'D3', 'F3'), ('F1', 'A2', 'C3', 'F3'), ('G1', 'A#2', 'D3', 'G3'), ('A1', 'A2', 'C#3', 'G3'), ('A#1', 'F2', 'D3', 'F3'), ('F1', 'A2', 'C3', 'F3'), ('G1', 'A#2', 'D3', 'G3'), ('A1', 'A2', 'C#3', 'E3'), ('D2', 'A2', 'D3', 'F3'), ('A#1', 'A#2', 'D3', 'F3'), ('G1', 'A#2', 'D3', 'E3'), ('D2', 'A2', 'D3', 'A3')]
    for i, c in enumerate(P):
        b = i + 2; lowb = up(c[0]) if c[0] == 'F1' else c[0]; sc.n_('org', 'orq', [up(x) for x in c[1:]], T(b), bar, .5, -9, 0, rel=.7, att=.35); sc.n_('low', 'pdq', up(c[0]), T(b), bar, .5, -13, rel=.7, att=.4); sc.n_('low', 'cb', lowb, T(b), bar * 1.02, .4, -7, .15, att=.5, rel=.9, sw=[(0, -6), (.5, 0), (1, -5)])
        if i >= 8: sc.n_('str', 'va', [c[2], c[3]], T(b), bar * 1.02, .4, -9, -.1, att=.5, rel=.9)
        if 8 <= i < 14: sc.n_('str', 'vn', up(c[3]), T(b), bar * 1.02, .3, -13, -.35, att=.6, rel=1)
    x = raw('susCymb1-cresc-Long*.wav'); e = np.sqrt(uniform_filter1d(mo(x) ** 2, S(.05))); k = int(np.argmax(e)); a = min(k, S(5)); sc.add('prc', fade(norm(x[k - a:k + S(3)], -30), 1.5, 2.5), -a / SR, 0, .3)  # a breath of metal leads back into the first bell, or the loop would announce itself
    for b, f, g in ((0, .4, -6), (5, .3, -12), (10, .45, -6), (14, .4, -8), (15, .3, -13)): B(sc, 'bel', T(b), f, g, 11)
    sc.n_('org', 'orq', ['D3', 'A3'], T(0, 1), 7 * q, .5, -13, 0, att=3, rel=1.2); sc.n_('low', 'cb', 'D2', T(0, 2), 6 * q, .35, -9, .15, att=2.5, rel=1, sw=[(0, -8), (.7, 0), (1, -4)]); sc.n_('str', 'vct', 'D3', T(1), 4 * q, .3, -17, .3, att=2.5, rel=.8)
    CEL = {2: [(1, 2, 'A2'), (3, 1, 'D3')], 3: [(0, 2, 'F3'), (2, 2, 'E3')], 4: [(0, 1.5, 'D3'), (1.5, .5, 'C3'), (2, 2, 'A#2')], 5: [(0, 3.5, 'A2')], 6: [(1, 2, 'A2'), (3, 1, 'D3')], 7: [(0, 2, 'F3'), (2, 1, 'G3'), (3, 1, 'A3')], 8: [(0, 1.5, 'A#3'), (1.5, .5, 'A3'), (2, 1, 'G3'), (3, 1, 'F3')], 9: [(0, 3.6, 'E3')], 14: [(0, 2, 'A2'), (2, 2, 'D3')], 15: [(0, 4, 'F3')], 16: [(0, 4.6, 'E3')]}
    for b, L in CEL.items():
        for a, d, n in L: sc.n_('solo', 'solo', n, T(b, a), d * q * 1.05, .5, 1, .18, rel=.5, att=.05, sw=[(0, -5), (.4, 0), (1, -6)] if d >= 2 else None)
    VLA = {10: [(0, 2, 'D4'), (2, 1, 'C4'), (3, 1, 'A#3')], 11: [(0, 2, 'A3'), (2, 2, 'F3')], 12: [(0, 1.5, 'G3'), (1.5, .5, 'A3'), (2, 1, 'A#3'), (3, 1, 'G3')], 13: [(0, 2, 'A3'), (2, 2, 'C#4')]}
    for b, L in VLA.items():
        for a, d, n in L: sc.n_('solo', 'solo', n, T(b, a), d * q * 1.05, .6, 0, .18, rel=.5, att=.05); sc.n_('str', 'va', n, T(b, a), d * q * 1.05, .5, -7, -.15, rel=.5, att=.12)
    return sc
def explore():
    sc = Score(120, 10, 9); soft = [(0, -14), (.45, 0), (1, -16)]
    def ch(t, n, g=0.0): lo_ = midi(n) < 66; x = s('chime_D3' if lo_ else 'chime_D4', 0, False); sc.add('bel', fade(norm(decay(speed(x, r=hz(midi(n)) / (293.9 if lo_ else 587.5)), 7), -23), .003, 1), t, g, sc.r.uniform(-.4, .4))
    sc.n_('low', 'cb', 'D2', 3, 12, .3, -2, .2, att=2, rel=4, sw=soft); sc.n_('low', 'vc', 'A2', 5.5, 10, .3, -8, .3, att=2, rel=4, sw=soft)
    for i, n in enumerate(('A3', 'D4', 'F4', 'E4')): ch(22 + 2.6 * i, n, -2 - i)
    for t, c, b in ((43, ('A#3', 'F4'), 'A#1'), (51, ('A3', 'E4'), 'A1'), (59, ('G3', 'D4'), 'G1')): sc.n_('str', 'va', list(c), t, 8.5, .3, -5, -.2, att=1.6, rel=2.5, sw=soft); sc.n_('low', 'cb', b, t + .4, 8, .25, -8, .2, att=1.6, rel=2.5, sw=soft)
    for i, (n, d) in enumerate((('A3', 2.2), ('D4', 2.0), ('F4', 2.4), ('E4', 5.0))): sc.n_('solo', 'rec', n, 76 + (0, 2.3, 4.4, 6.9)[i], d, .5, -8, -.3, att=.18, rel=1.0, sw=[(0, -8), (.35, 0), (1, -12)])
    sc.n_('org', 'orq', ['D3', 'A3'], 95, 11, .4, -16, 0, att=3, rel=5); sc.n_('low', 'cbt', 'D2', 96, 9, .3, -10, .2, att=2.5, rel=4, sw=soft); sc.add('prc', fade(norm(s('gong_p', 0, False)[:S(9)], -22), .02, 4), 97, 0, -.2); ch(108, 'E4', -8); ch(111.5, 'D4', -12)
    return sc
def victory():
    q = 1.05; bar = 4 * q; sc = Score(8 * bar + 1, 12, 8); sc.loop = False; T = lambda b, bt=0: (b * 4 + bt) * q; B(sc, 'bel', 0, .9, 0, 12, .3); B(sc, 'bel', T(4), .7, -4, 12, .3); B(sc, 'bel', T(6), .9, 0, 13, .2)
    P = [('D2', 'A2', 'D3', 'F3'), ('D2', 'A2', 'D3', 'F3'), ('A#1', 'A#2', 'D3', 'F3'), ('G1', 'A#2', 'D3', 'G3'), ('A1', 'A2', 'D3', 'E3'), ('A1', 'A2', 'C#3', 'G3'), ('D2', 'A2', 'D3', 'F#3'), ('D2', 'A2', 'D3', 'F#3')]
    for b, c in enumerate(P):
        g = -8 + min(b, 6); d = bar * (1.02 if b != 7 else .9); sc.n_('low', 'cb', c[0], T(b), d, .5, -4, .15, att=.3, rel=1.4); sc.n_('low', 'vc', [up(c[0]), c[1]], T(b), d, .5, -8, .3, att=.3, rel=1.4); sc.n_('str', 'va', [c[2], c[3]], T(b), d, .5, g, -.05, att=.35, rel=1.4)
        if b > 1: sc.n_('str', 'vn', [up(c[2]), up(c[3])], T(b), d, .5, g - 1, -.35, att=.4, rel=1.6); sc.n_('org', 'orl', [up(x) for x in c[1:]], T(b), d, .5, g - 7 + b * .6, 0, att=.3, rel=1.2)
        if b > 3: sc.n_('brs', 'tb', list(c[1:]), T(b), d, .5, g - 3, -.25, att=.2, rel=1.2); sc.n_('low', 'pdl', up(c[0]), T(b), d, .5, -14, rel=1.2)
    M = [(4, 2, 'A3'), (6, 2, 'D4'), (8, 4, 'F4'), (12, 4, 'E4'), (16, 1.5, 'A3'), (17.5, 1.5, 'D4'), (19, 3, 'F4'), (22, 2, 'E4'), (24, 7, 'D4')]
    for a, d, n in M: v = .5 + a * .012; sc.n_('brs', 'hn', n, a * q, d * q * 1.03, v, -1, -.38, rel=.9, sw=[(0, -5), (.4, 0), (1, -5)]); sc.n_('str', 'vn', up(n), a * q, d * q * 1.03, v, -4 if a >= 16 else -9, -.35, att=.15, rel=1.2)
    roll(sc, T(5, 2), 2 * q, 'A', -30, -13); cym(sc, T(6), 'cresc', -8); timp(sc, T(6), 'D', .7); sc.add('bel', fade(norm(decay(s('chime_D4', 0, False), 5), -18), .003, 1), T(7), 0, .3); return sc
def death():
    sc = Score(11, 13, 7); sc.loop = False; B(sc, 'bel', 0, .5, -2, 10, 1.2); bd(sc, 0, .8, -2); sc.add('prc', fade(norm(s('gong_mf', 0, False)[:S(9)], -17), .01, 4), .05, 0, -.2)
    sc.n_('low', 'cb', ['D2', 'D#2'], .3, 6, .6, -4, .2, att=.4, rel=3, sw=[(0, -6), (.2, 0), (1, -14)]); sc.n_('str', 'vct', ['A2', 'A#2'], .5, 5, .5, -9, .3, att=.6, rel=3, sw=[(0, -8), (.3, 0), (1, -16)])
    for a, d, n in ((1.2, 1.1, 'A2'), (2.3, 1.1, 'D3'), (3.4, 1.5, 'F3'), (5.0, 4.2, 'E3')): sc.n_('solo', 'solo', n, a, d, .5, 0, .15, att=.06, rel=1.4, sw=[(0, -4), (.3, 0), (1, -9)]); sc.n_('org', 'orq', up(n), a, d, .5, -13, -.1, att=.2, rel=1.6)
    return sc
P_ = .25
GAIN = dict(title=3, explore=2, boss1=4.5, boss2=3, victory=3, death=2)  # level in the game, dB: the effects lead, the score stays readable behind them
def main(a):
    import build; os.makedirs(build.PUB + '/music', exist_ok=True); os.makedirs(build.OUT + '/music', exist_ok=True)
    def out(name, y, loop, k): y = np.concatenate([y[-S(P_):], y, y[:S(P_)]]) if loop else y; w = f'{build.OUT}/music/{name}.wav'; sf.write(w, y.astype('float32'), SR, subtype='FLOAT'); build.enc(w, f'{build.PUB}/music/{name}.ogg', k)
    def say(n, y, extra=''): print(f'{n:8s} {len(y) / SR:6.1f}s integ {integ(y):6.1f} tp {tp(y):5.1f} loud3s {loud(y, 3):5.1f} {extra}', flush=True)
    for n in a or ['title', 'explore', 'boss1', 'boss2', 'victory', 'death']:
        if n in ('title', 'explore'):
            t = n == 'title'; y = master((title if t else explore)().done(room(1 if t else 4, 4.2 if t else 5.5)), True); y *= db((-20 if t else -25) - integ(y)); y = lim(y, -2, True); say(n, y); out(n, y, True, 128 if t else 96); e = dict(stems=[f'music/{n}.ogg'], a=P_, b=round(P_ + len(y) / SR, 5), bar=1, g=GAIN[n], loop=True)
        elif n in ('boss1', 'boss2'):
            bar, lo, hi = (boss1 if n == 'boss1' else boss2)(); A, H = master(lo.done(room()), True), master(hi.done(room()), True); g = db((-18.5 if n == 'boss1' else -17) - integ(A + H)); A, H = A * g, H * g; red = db(min(0, -1.6 - max(tp(A + H), tp(A), tp(H)))); A, H = A * red, H * red; say(n, A + H, f'base {integ(A):.1f} high {integ(H):.1f} headroom cut {todb(red):.1f}'); out(n + '_a', A, True, 128); out(n + '_b', H, True, 128); e = dict(stems=[f'music/{n}_a.ogg', f'music/{n}_b.ogg'], a=P_, b=round(P_ + len(A) / SR, 5), bar=round(bar, 5), g=GAIN[n], loop=True)
            if n == 'boss2': L, sc = turn(); y = master(sc.done(room())); y *= db(-15 - loud(y, 1.5)); y = limit(fade(y[:S(L + 5)], .001, 2.5), -1.6); say('turn', y); out('turn', y, False, 128); e.update(intro='music/turn.ogg', introLen=round(L, 5))
        else: v = n == 'victory'; y = master((victory if v else death)().done(room(1))); y = fade(y[:S(38 if v else 13.5)], .001, 4); y *= db((-18 if v else -20) - integ(y)); y = limit(y, -1.8); say(n, y); out(n, y, False, 128); e = dict(stems=[f'music/{n}.ogg'], a=0, b=0, bar=1, g=GAIN[n], loop=False)
        m = build.man(); m['music'][n] = e; build.save(m)
