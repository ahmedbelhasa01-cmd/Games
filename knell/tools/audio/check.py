"""Measures what is actually shipped: decodes every file of public/audio and holds it against its targets. Exit code 1 if anything fails. `-v` prints every sound."""
import glob, json, subprocess, sys
from dsp import *
PUB = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../public/audio')); m = json.load(open(PUB + '/manifest.json')); V = '-v' in sys.argv; bad = []
def dec(f): b = subprocess.run(['ffmpeg', '-v', 'error', '-i', f'{PUB}/{f}', '-f', 'f32le', '-ar', '48000', '-'], capture_output=True, check=True).stdout; ch = int(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'stream=channels', '-of', 'csv=p=0', f'{PUB}/{f}'], capture_output=True, text=True).stdout); x = np.frombuffer(b, 'float32').reshape(-1, ch).astype('float64'); return x[:, 0] if ch == 1 else x  # 1-d mono counts as dual mono, as in the build
def fail(k, why): bad.append((k, why)); return ' << ' + why
def base(k, x, tpmax=-1.0):
    f = ''
    if pk(x) < 1e-3: f += fail(k, 'silent')
    if tp(x) > tpmax: f += fail(k, f'true peak {tp(x):.1f}')
    if np.abs(np.mean(x, 0)).max() > .002: f += fail(k, 'DC')
    if not np.isfinite(x).all(): f += fail(k, 'NaN')
    return f
def spec(x): X = np.abs(np.fft.rfft(mo(x) * np.hanning(len(x)))) ** 2; f = np.fft.rfftfreq(len(x), 1 / SR); e = np.geomspace(60, 12000, 25); return 10 * np.log10(np.array([X[(f >= a) & (f < b)].sum() + 1e-9 for a, b in zip(e[:-1], e[1:])]))
def jump(y, n, w=.12):
    """level step (dB), spectral distance (dB rms) and sample step around index n"""
    k = S(w); a, b = y[n - k:n], y[n:n + k]; r = lambda v: 10 * np.log10(np.mean(v * v) + 1e-10); return abs(r(a) - r(b)), float(np.sqrt(np.mean((spec(a) - spec(b)) ** 2))), float(np.abs(y[n] - y[n - 1]).max())
def seam(k, x, a, b, grid):
    """the same three numbers at the seam and at `grid` positions inside the loop; the seam may not stand out"""
    i, j = S(a), S(b); y = np.concatenate([x[i:j], x[i:i + SR]]); n = j - i; J = np.array(jump(y, n)); G = np.array([jump(y, g) for g in grid(n)]); hi = np.percentile(G, 95, axis=0); r = f'seam level {J[0]:.1f} dB (inside {np.median(G[:, 0]):.1f}, p95 {hi[0]:.1f})  spectrum {J[1]:.1f} ({np.median(G[:, 1]):.1f}, {hi[1]:.1f})  step {J[2]:.4f} ({hi[2]:.4f})'
    return r + (fail(k, 'seam') if (J[0] > hi[0] + .5 or J[1] > hi[1] + .5 or J[2] > max(hi[2] * 2, .02)) else '')
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import sfx
size = sum(os.path.getsize(f) for f in glob.glob(PUB + '/**/*', recursive=True) if os.path.isfile(f)); banks = {k: dec(f) for k, f in m['banks'].items()}; NOW = ('step_', 'srf_', 'kind_', 'block', 'guard_', 'clang', 'swing_light', 'swing_heavy', 'swing_pike', 'swing_claw', 'swing_spade', 'hit_', 'roll', 'ui_', 'lock', 'thud', 'slam', 'stomp', 'toll', 'drink')  # what answers a button or a blow must be audible at once, not only begin
rise = lambda x: np.argmax(np.abs(st(x)).max(1) > pk(x) * db(-18)) / SR * 1000
print(f"{'effect':18s} n   seconds     loudest 150 ms (want)   true peak   onset ms")
for k, e in m['sfx'].items():
    d = sfx.REG[k]; L = []; f = ''
    for o, n in e['c']: x = banks[e['b']][S(o):S(o + n)]; f += base(f'{k}@{o}', x); L.append((n, loud(x), tp(x), onset(mo(x)) * 1000, rise(x)))
    a = np.array(L); lo, hi = d['dur'] or (.08, 9)
    if a[:, 3].max() > d['tol'] * 1000 + 2 and not d['sync'] and k not in ('relic', 'roar', 'amb_creak'): f += fail(k, f'onset {a[:, 3].max():.0f} ms')
    if k.startswith(NOW) and a[:, 4].max() > 35: f += fail(k, f'audible only after {a[:, 4].max():.0f} ms')
    if np.abs(a[:, 1] - d['lufs']).max() > 2.6: f += fail(k, 'loudness')
    if a[:, 0].min() < lo or a[:, 0].max() > hi: f += fail(k, 'duration')
    if V or f: print(f"{k:18s} {len(a)} {a[:, 0].min():5.2f}-{a[:, 0].max():5.2f}  {a[:, 1].min():6.1f}..{a[:, 1].max():6.1f} ({d['lufs']})  {a[:, 2].max():6.1f}  {a[:, 3].min():5.1f}..{a[:, 3].max():5.1f}{f}")
print(f"{len(m['sfx'])} effects, {sum(len(e['c']) for e in m['sfx'].values())} variations")
for k, l in m['lines'].items(): x = dec(l['f']); f = base(k, x); i = integ(x); f += fail(k, 'loudness') if abs(i + 18) > 1 else ''; f += fail(k, 'duration') if not l['dur'] - .4 < len(x) / SR < l['dur'] + 3 else ''; print(f"voice {k:11s} {l['dur']:5.2f}s {i:6.1f} LUFS  tp {tp(x):5.1f}{f}")
for k, l in m['loops'].items(): x = dec(l['f']); r = np.random.default_rng(1); print(f"bed   {k:8s} {integ(x):6.1f} LUFS tp {tp(x):5.1f}  {seam(k, x, l['a'], l['b'], lambda n: r.integers(SR, n - SR, 120))}{base(k, x)}")
for k, l in m['ir'].items(): x = dec(l['f']); print(f"room  {k:8s} {len(x) / SR:4.1f}s{base(k, x)}")
WANT = dict(title=-20, explore=-25, boss1=-18.5, boss2=-17, victory=-18, death=-20)
for k, l in m['music'].items():
    X = [dec(f) for f in l['stems']]; x = sum(X); i = integ(x); bar = {'title': 240 / 54, 'explore': 2.0}.get(k, l['bar']); f = base(k, x) + (fail(k, 'loudness') if abs(i - WANT[k]) > 1 else '')
    if len({len(q) for q in X}) > 1: f += fail(k, 'stems differ in length')
    print(f"music {k:8s} {len(x) / SR:6.1f}s {i:6.1f} LUFS tp {tp(x):5.1f}  {seam(k, x, l['a'], l['b'], lambda n: [S(bar * b) for b in range(1, int(n / SR / bar - .01))]) if l['loop'] else ''}{f}")
    if 'intro' in l: q = dec(l['intro']); print(f"music turn     {len(q) / SR:6.1f}s {integ(q):6.1f} LUFS tp {tp(q):5.1f}{base('turn', q)}")
print(f'total {size / 1e6:.2f} MB' + (fail('size', 'over 22 MB') if size > 22e6 else '')); print('FAILED ' + str(bad) if bad else 'all good'); sys.exit(bool(bad))
