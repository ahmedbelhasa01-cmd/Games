"""Small offline sampler: finds the samples of an instrument, measures their real pitch, places notes with velocity layers, round robin and human timing."""
import glob, json, re
from dsp import *
from sources import VS, VC, KC, used
STEP = dict(C=0, D=2, E=4, F=5, G=7, A=9, B=11)
def midi(n): m = re.fullmatch(r'([A-G])([#b]?)(-?\d)', n); return 12 * (int(m[3]) + 1) + STEP[m[1]] + {'#': 1, 'b': -1, '': 0}[m[2]]
hz = lambda m: 440 * 2 ** ((m - 69) / 12)
ST, BR, KY, PO, RO = f'{VS}/Strings', f'{VS}/Brass', f'{VS}/Keys/Organ', f'{VC}/Aerophones/Edge-blown Aerophones/Pipe Organ', f'{VC}/Aerophones/Edge-blown Aerophones/Renaissance Organ'
INST = {  # glob, seconds the player needs before the tone stands (cap), how much hall
    'cb': f'{ST}/Solo Contrabass/SusVib/*.wav', 'cbs': f'{ST}/Solo Contrabass/Spic/*.wav', 'cbt': f'{ST}/Solo Contrabass/Trem/*.wav', 'vc': f'{ST}/Cello Section/susvib/*.wav', 'vcs': f'{ST}/Cello Section/spic/*.wav', 'vct': f'{ST}/Cello Section/trem/*.wav',
    'va': f'{ST}/Viola Section/susvib/*.wav', 'vas': f'{ST}/Viola Section/spic/*.wav', 'vat': f'{ST}/Viola Section/trem/*.wav', 'vn': f'{ST}/Violin Section/susVib/*.wav', 'vns': f'{ST}/Violin Section/Spic/*.wav', 'vnt': f'{ST}/Violin Section/Trem/*.wav', 'solo': f'{KC}/Samples/sus/*.wav',
    'hn': f'{BR}/F Horn/sus/*.wav', 'hns': f'{BR}/F Horn/stac/*.wav', 'tb': f'{BR}/Tenor Trombone/sus/*.wav', 'tbs': f'{BR}/Tenor Trombone/stac/*.wav', 'tu': f'{BR}/Tuba/sus/*.wav', 'tp': f'{BR}/Trumpet/sus/*.wav', 'tps': f'{BR}/Trumpet/stac/*.wav',
    'orl': f'{PO}/Loud/*.wav', 'orq': f'{PO}/Quiet/*.wav', 'pdl': f'{PO}/Loud Pedal/*.wav', 'pdq': f'{PO}/Quiet Pedal/*.wav', 'ren': f"{RO}/8'/*.wav", 'renf': f'{RO}/Full/*.wav', 'rec': f'{VC}/Aerophones/Edge-blown Aerophones/Baroque Bass Recorder/SusVib/*.wav',
}
SHORT = {'cbs', 'vcs', 'vas', 'vns', 'hns', 'tbs', 'tps'}
def pitch(x, near):
    """fundamental near a nominal note, any octave: strongest agreement of a harmonic comb"""
    y = mo(x); i = min(S(.12), len(y) // 5); y = y[i:i + S(1.2)]; N = 2 ** 18; X = np.abs(np.fft.rfft(y * np.hanning(len(y)), N)); X = X / X.max(); best = (-1, near)
    for o in (-12, 0, 12):
        for c in range(-90, 91, 6):
            f = hz(near + o + c / 100); k = np.arange(1, 9) * f; k = k[k < 6000]; v = X[np.round(k * N / SR).astype(int)]; sc = (v * np.array([1, .9, .8, .7, .6, .5, .4, .35])[:len(k)]).sum() - .55 * X[np.round((k[:6] - f / 2) * N / SR).astype(int)].sum()
            if sc > best[0]: best = (sc, near + o + c / 100)
    m = best[1]; f = hz(m); d = np.arange(-6, 7) / 100; s = [sum(X[int(round(h * hz(m + q) * N / SR))] for h in (1, 2, 3, 4)) for q in d]; return m + d[int(np.argmax(s))]
_I = {}
def inst(name):
    if name in _I: return _I[name]
    p = os.path.join(CACHE, f'inst_{name}.json'); fs = sorted(glob.glob(INST[name])); assert fs, name
    if not os.path.exists(p):
        R = []
        for f in fs:
            b = os.path.basename(f); m = re.search(r'(?:^|_)([A-G][#b]?-?\d)(?=[_.])', b); nom = midi(m[1]); v = re.search(r'_v(\d)|dyn(\d)|_(pp|p|mp|mf|ff|f)_', b); lay = int(v[1] or v[2] or 0) or {'pp': 1, 'p': 1, 'mp': 2, 'mf': 3, 'f': 4, 'ff': 5}[v[3]] if v else 1
            x = read(f, True); k = S(.02); e = np.sqrt(np.convolve(x ** 2, np.ones(k) / k, 'same')); mid = np.median(e[:max(1, S(1.0))]) if name not in SHORT else e.max(); a = int(np.argmax(e > .5 * mid)) / SR; lv = loud(x[:S(2)], .4 if name not in SHORT else .12); R.append(dict(f=f, nom=nom, m=round(pitch(x, nom), 3), v=lay, a=round(min(a, .16), 4), lv=round(lv, 2), len=round(len(x) / SR, 2)))
        off = 12 * round(np.median([r['m'] - r['nom'] for r in R]) / 12)  # some libraries call middle C "C3"
        for r in R:
            if abs(r['m'] - r['nom'] - off) > .95: r['m'] = r['nom'] + off + float(np.median([q['m'] - q['nom'] - off for q in R]))
        json.dump(R, open(p, 'w'))
    _I[name] = json.load(open(p)); return _I[name]
_rr = {}; _pc = {}
def note(name, m, dur, vel=.6, rng=None):
    """one note, about `dur` seconds long before its release; returns (samples, seconds of attack in front of the beat)"""
    I = inst(name); d = min(abs(r['m'] - m) for r in I); C = [r for r in I if abs(r['m'] - m) < d + .6]; ls = sorted({r['v'] for r in C}); lay = ls[min(len(ls) - 1, int(vel * len(ls)))]; C = [r for r in C if r['v'] == lay]; k = (name, m, lay); _rr[k] = _rr.get(k, -1) + 1; r = C[_rr[k] % len(C)]; used.add(r['f'])
    q = 2 ** ((m - r['m']) / 12); a = r['a'] / q; need = 3.6 if name in SHORT else dur + a + 1.2; k = (r['f'], round(q, 5), round(need, 1))
    if k not in _pc: x = read(r['f'], False); _pc[k] = (speed(x[:S(need * q) + 64], r=q) * db(-20 - r['lv'])).astype('float32')
    x = _pc[k].astype('float64')
    if name in SHORT: return fade(x[:S(max(dur, .5))], .001, .12), a
    n = S(dur + a)
    if len(x) < n + S(.5):  # hold: dissolve the middle of the tone into itself
        L = len(x); s0, s1 = int(L * .3), int(L * .8); g = x[s0:s1]; F = min(S(.6), len(g) // 3); w = np.linspace(0, np.pi / 2, F)[:, None]; y = x[:s1].copy()
        while len(y) < n + S(.6): t = y[-F:] * np.cos(w) + g[:F] * np.sin(w); y = np.concatenate([y[:-F], t, g[F:]])
        x = y
    return x[:n + S(.5)], a
class Score:
    """a timeline in seconds that wraps around when it is a loop"""
    def __init__(s, sec, seed=1, tail=6.0): s.n = S(sec); s.sec = sec; s.y = {}; s.tail = S(tail); s.r = np.random.default_rng(seed)
    def bus(s, b): return s.y.setdefault(b, np.zeros((s.n + s.tail, 2)))
    def add(s, bus, x, t, g=0.0, pan=0.0):
        y = s.bus(bus); i = S(t); x = st(x)
        if i < 0:
            if s.loop: i += s.n
            else: x = x[-i:]; i = 0
        x = x[:len(y) - i]; y[i:i + len(x)] += x * db(g) * np.array([np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)]) * np.sqrt(2)
    loop = True
    def n_(s, bus, name, p, t, dur, vel=.6, g=0.0, pan=0.0, rel=.35, att=0.0, sw=None, hum=.012, lpf=None):
        """p: midi number, name or list; sw: swell [(fraction, dB)...]"""
        for q in (p if isinstance(p, (list, tuple)) else [p]):
            m = midi(q) if isinstance(q, str) else q; x, a = note(name, m, dur, vel); a = min(a, .12)
            if name not in SHORT: x = fade(x[:S(a + dur + rel)], max(att, .004), rel)
            if sw: f = np.linspace(0, 1, len(x)); x = mul(x, db(np.interp(f, [z[0] for z in sw], [z[1] for z in sw])))
            if lpf: x = lp(x, lpf)
            s.add(bus, x, t - a + s.r.normal(0, hum), g + 20 * np.log10(.35 + vel) + s.r.normal(0, .7), pan)
    def done(s, fx):
        """fx: bus -> function(stereo) ; returns the mixed, wrapped buffer"""
        y = sum(fx(b, x) for b, x in s.y.items()); n = s.n; o = y[:n].copy()
        if s.loop:
            k = n
            while k < len(y): z = y[k:k + n]; o[:len(z)] += z; k += n
            return o
        return y
if __name__ == '__main__':
    for k in INST:
        R = inst(k); d = [r['m'] - r['nom'] for r in R]; print(f"{k:5s} {len(R):3d} range {min(r['m'] for r in R):5.1f}-{max(r['m'] for r in R):5.1f} offset {np.median(d):6.2f} spread {np.std(d):.2f} layers {sorted({r['v'] for r in R})} attack {np.mean([r['a'] for r in R])*1000:.0f}ms len {min(r['len'] for r in R)}-{max(r['len'] for r in R)}")
