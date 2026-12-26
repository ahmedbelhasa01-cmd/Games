"""Signal toolkit for the KNELL sound build. 48 kHz float arrays; mono = (n,), stereo = (n, 2)."""
import hashlib, os, subprocess, tempfile
import numpy as np, soundfile as sf
from scipy import signal
from scipy.interpolate import CubicSpline
from scipy.ndimage import minimum_filter1d, uniform_filter1d
SR = 48000
CACHE = os.environ.get('KNELL_AUDIO_CACHE', os.path.join(tempfile.gettempdir(), 'knell-audio-cache')); os.makedirs(CACHE, exist_ok=True)
db = lambda d: 10 ** (d / 20)
todb = lambda v: 20 * np.log10(max(float(v), 1e-9))
S = lambda t: int(round(t * SR))
_mem = {}
def read(path, mono=True, trim=True):
    """decode, resample to 48 kHz, remove DC, cut dead air in front (keeps 1 ms)"""
    k = (path, mono, trim)
    if k in _mem: return _mem[k].copy()
    try: x, sr = sf.read(path, always_2d=True, dtype='float64')
    except Exception:
        t = os.path.join(CACHE, hashlib.md5(path.encode()).hexdigest() + '.wav')
        if not os.path.exists(t): subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', path, '-c:a', 'pcm_f32le', t], check=True)
        x, sr = sf.read(t, always_2d=True, dtype='float64')
    x = x - x.mean(0)
    if sr != SR: g = np.gcd(sr, SR); x = signal.resample_poly(x, SR // g, sr // g, axis=0)
    x = x.mean(1) if mono else (x if x.shape[1] == 2 else np.repeat(x[:, :1], 2, 1))
    if trim:
        e = np.abs(x) if mono else np.abs(x).max(1); pk = e.max()
        if pk > 0: i = int(np.argmax(e > pk * 0.03)); x = x[max(0, i - 48):]
    _mem[k] = x; return x.copy()
def st(x): return x if x.ndim == 2 else np.stack([x, x], 1)
def mo(x): return x if x.ndim == 1 else x.mean(1)
def pk(x): return float(np.abs(x).max()) if len(x) else 0.0
def norm(x, d=0.0): p = pk(x); return x * (db(d) / p) if p > 1e-9 else x
def cut(x, a=0.0, b=None, fi=0.002, fo=0.01): x = x[S(a):None if b is None else S(b)].copy(); return fade(x, fi, fo)
def pad(x, n): return x if len(x) >= n else np.concatenate([x, np.zeros((n - len(x),) + x.shape[1:])])
def mul(x, e): return x * (e if x.ndim == 1 else e[:, None])
def fade(x, i=0.002, o=0.01):
    n = len(x); e = np.ones(n); a, b = min(S(i), n), min(S(o), n)
    if a > 0: e[:a] *= np.sin(np.linspace(0, np.pi / 2, a)) ** 2
    if b > 0: e[n - b:] *= np.cos(np.linspace(0, np.pi / 2, b)) ** 2
    return mul(x, e)
def env(x, pts, curve=1.0):
    """multiply by a piecewise envelope [(t, gain)]; curve>1 = faster decays"""
    t = np.arange(len(x)) / SR; e = np.interp(t, [p[0] for p in pts], [p[1] for p in pts]); return mul(x, e ** curve if curve != 1 else e)
def decay(x, t60, hold=0.0): t = np.arange(len(x)) / SR; return mul(x, 10 ** (-3 * np.maximum(0, t - hold) / t60))
def speed(x, semis=0.0, r=None):
    """varispeed: pitch and time move together, like a tape"""
    r = r or 2 ** (semis / 12)
    if abs(r - 1) < 1e-4: return x
    n = max(8, int(len(x) / r)); p = np.arange(n) * r
    if r > 1: x = lp(x, min(0.49 * SR / r, 22000), 6)
    return CubicSpline(np.arange(len(x)), x, axis=0)(np.minimum(p, len(x) - 1))
def warp(x, rates):
    """varispeed with a curve [(output seconds, ratio)]"""
    T = rates[-1][0]; n = S(T); r = np.interp(np.arange(n) / SR, [a for a, _ in rates], [b for _, b in rates]); p = np.cumsum(r); p = p[p < len(x) - 2]
    if x.ndim == 2: return np.stack([np.interp(p, np.arange(len(x)), c) for c in x.T], 1)
    return np.interp(p, np.arange(len(x)), x)
def rb(x, tempo=1.0, semis=0.0, formant=False, trans='mixed'):
    """rubberband through ffmpeg: independent time and pitch"""
    with tempfile.TemporaryDirectory(dir=CACHE) as d:
        a, b = d + '/a.wav', d + '/b.wav'; sf.write(a, np.clip(x, -8, 8).astype('float32'), SR, subtype='FLOAT')
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', a, '-af', f'rubberband=tempo={tempo}:pitch={2 ** (semis / 12)}:formant={"preserved" if formant else "shifted"}:transients={trans}:window=standard:pitchq=quality', '-c:a', 'pcm_f32le', b], check=True)
        y, _ = sf.read(b, dtype='float64'); return y
rev = lambda x: x[::-1].copy()
def _sos(x, sos): return signal.sosfilt(sos, x, axis=0)
def lp(x, f, o=2): return _sos(x, signal.butter(o, min(f, SR * 0.49), 'lowpass', fs=SR, output='sos'))
def hp(x, f, o=2): return _sos(x, signal.butter(o, f, 'highpass', fs=SR, output='sos'))
def bp(x, a, b, o=2): return hp(lp(x, b, o), a, o)
def _bq(x, b, a): return signal.lfilter(np.array(b) / a[0], np.array(a) / a[0], x, axis=0)
def peq(x, f, g, q=1.0):
    A, w = 10 ** (g / 40), 2 * np.pi * f / SR; al = np.sin(w) / (2 * q); c = np.cos(w); return _bq(x, [1 + al * A, -2 * c, 1 - al * A], [1 + al / A, -2 * c, 1 - al / A])
def shelf(x, f, g, hi=True):
    A, w = 10 ** (g / 40), 2 * np.pi * f / SR; al = np.sin(w) / 2 * np.sqrt(2); c = np.cos(w); r = 2 * np.sqrt(A) * al; s = 1 if hi else -1
    return _bq(x, [A * ((A + 1) + s * (A - 1) * c + r), -s * 2 * A * ((A - 1) + s * (A + 1) * c), A * ((A + 1) + s * (A - 1) * c - r)], [(A + 1) - s * (A - 1) * c + r, s * 2 * ((A - 1) - s * (A + 1) * c), (A + 1) - s * (A - 1) * c - r])
def sat(x, drive=6.0, bias=0.0): g = db(drive); return (np.tanh(x * g + bias) - np.tanh(bias)) / np.tanh(g)
def conv(x, ir, wet=1.0, dry=0.0, tail=None):
    ir = ir if tail is None else ir[:S(tail)]
    if x.ndim == 1 and ir.ndim == 1: y = signal.fftconvolve(x, ir)
    else: a, b = st(x), st(ir); y = np.stack([signal.fftconvolve(a[:, c], b[:, c]) for c in (0, 1)], 1)
    d = pad(x if y.ndim == 1 else st(x), len(y)); return y * wet + d * dry
def mix(*parts, n=None, stereo=False):
    """parts: (x, start seconds, gain dB[, pan -1..1])"""
    parts = [p for p in parts if p is not None]; stereo = stereo or any(p[0].ndim == 2 or len(p) > 3 for p in parts); N = max(S(p[1]) + len(p[0]) for p in parts); N = N if n is None else S(n); y = np.zeros((N, 2) if stereo else N)
    for p in parts:
        x, t, g = p[0], S(p[1]), db(p[2]); pan = p[3] if len(p) > 3 else 0
        if t >= N: continue
        x = x[:N - t] * g
        if stereo: x = st(x) * np.array([np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)]) * np.sqrt(2)
        y[t:t + len(x)] += x
    return y
def sweep_band(x, pts, width=0.6, floor=-50, N=1024):
    """time-varying band: pts [(t 0..1, centre Hz, gain dB)], width in octaves (sigma). Used to give recorded noise the shape of moving air"""
    H = N // 8; w = np.hanning(N); n = len(x); X = np.pad(x, N); fr = np.arange(0, len(X) - N, H); f = np.fft.rfftfreq(N, 1 / SR); f[0] = 1; out = np.zeros(len(X)); ws = np.zeros(len(X)); T = [p[0] for p in pts]; C = np.log2([p[1] for p in pts]); G = [p[2] for p in pts]; lf = np.log2(f)
    for s in fr:
        u = np.clip((s - N / 2) / n, 0, 1); c = np.interp(u, T, C); g = np.interp(u, T, G); m = db(g) * np.maximum(np.exp(-0.5 * ((lf - c) / width) ** 2), db(floor)); out[s:s + N] += np.fft.irfft(np.fft.rfft(X[s:s + N] * w) * m) * w; ws[s:s + N] += w * w
    return (out / np.maximum(ws, 1e-3))[N:N + n]
def morph_env(x, target, win=0.01):
    """give x the amplitude contour of target"""
    k = np.ones(S(win)) / S(win); f = lambda v: np.sqrt(np.convolve(v * v, k, 'same') + 1e-9); n = min(len(x), len(target)); return x[:n] / f(x[:n]) * f(target[:n])
def denoise(x, noise, over=2.0, floor=0.06, N=2048):
    """spectral subtraction for the quietest library recordings"""
    f, t, X = signal.stft(x, SR, nperseg=N, axis=0); _, _, M = signal.stft(noise, SR, nperseg=N, axis=0); n = np.sqrt(np.mean(np.abs(M) ** 2, axis=-1, keepdims=True)); a = np.abs(X); g = np.maximum(1 - over * n / np.maximum(a, 1e-12), floor); g = signal.medfilt2d(g, (3, 3)) if g.ndim == 2 else g; _, y = signal.istft(X * g, SR, nperseg=N); return y[:len(x)]
# ---- level
def kw(x):
    """BS.1770 K-weighting at 48 kHz"""
    x = signal.lfilter([1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, 0.73248077421585], x, axis=0); return signal.lfilter([1, -2, 1], [1, -1.99004745483398, 0.99007225036621], x, axis=0)
def loud(x, win=0.15):
    """loudest `win` seconds, K-weighted, LUFS scale (mono counted as dual mono so mono and stereo compare)"""
    y = kw(st(x)); e = (y ** 2).sum(1); n = min(len(e), S(win)); c = np.cumsum(np.concatenate([[0], e])); m = (c[n:] - c[:-n]).max() / S(win); return -0.691 + 10 * np.log10(m + 1e-12)
def integ(x):
    y = (kw(st(x)) ** 2).sum(1); n, h = S(0.4), S(0.1)
    if len(y) < n: y = pad(y, n)
    c = np.cumsum(np.concatenate([[0], y])); b = np.array([(c[i + n] - c[i]) / n for i in range(0, len(y) - n + 1, h)]); L = -0.691 + 10 * np.log10(b + 1e-12); b = b[L > -70]
    if not len(b): return -99.0
    r = -0.691 + 10 * np.log10(b.mean()) - 10; b = b[-0.691 + 10 * np.log10(b + 1e-12) > r]; return float(-0.691 + 10 * np.log10(b.mean()))
def tp(x): 
    y = signal.resample_poly(x, 4, 1, axis=0) if len(x) < SR * 400 else x; return todb(np.abs(y).max())
def limit(x, ceil=-1.5, look=0.004, rel=0.08):
    """look-ahead brick wall working on the 2x oversampled peak"""
    e = np.abs(st(signal.resample_poly(x, 2, 1, axis=0))).max(1); e = e[:len(e) // 2 * 2].reshape(-1, 2).max(1)[:len(x)]; e = pad(e, len(x)); c = db(ceil); g = np.minimum(1, c / np.maximum(e, 1e-9))
    if g.min() >= 1: return x
    L = S(look); g = minimum_filter1d(g, 2 * L + 1); a = np.exp(-1 / (rel * SR)); 
    out = np.empty_like(g); s = 1.0
    for i, v in enumerate(g.tolist()): s = min(v, s * a + 1 - a); out[i] = s
    return mul(x, uniform_filter1d(out, L))
def level(x, lufs, ceil=-1.5, win=0.15, maxred=8.0):
    """bring the loudest moment to lufs, then keep true peak under ceil; if the limiter would have to work harder than maxred the level gives way"""
    g = lufs - loud(x, win); y = x * db(g); over = tp(y) - ceil
    if over > maxred: y = y * db(-(over - maxred))
    return limit(y, ceil) if tp(y) > ceil else y
def onset(x, d=-30): e = np.abs(mo(x)) if x.ndim == 1 else np.abs(x).max(1); return int(np.argmax(e > e.max() * db(d))) / SR
def tight(x, d=-34, pre=0.002): """drop everything before the first audible sample"""; i = S(onset(x, d)); return fade(x[max(0, i - S(pre)):], 0.001, 0.0)
def tailcut(x, d=-56, fo=0.03):
    e = np.abs(mo(x)); n = S(0.01); k = len(e) // n; b = e[:k * n].reshape(k, n).max(1); g = np.where(b > b.max() * db(d))[0]; m = min(len(x), (g[-1] + 2) * n + S(fo)) if len(g) else len(x); return fade(x[:m], 0, fo)
def f0(x, lo=25, hi=2200):
    """autocorrelation pitch of the steady part, Hz"""
    a = mo(x); i = min(len(a) // 3, S(0.5)); y = a[i:i + S(0.7)]; y = y - y.mean(); n = len(y); F = np.fft.rfft(y * np.hanning(n), 4 * n); ac = np.fft.irfft(np.abs(F) ** 2)[:n]; ac /= ac[0]; nf = np.fft.irfft(np.abs(np.fft.rfft(np.hanning(n), 4 * n)) ** 2)[:n]; ac = ac / np.maximum(nf / nf[0], 0.05); p0, p1 = int(SR / hi), min(int(SR / lo), n - 2); seg = ac[p0:p1]; m = seg.max(); c = [k for k in range(1, len(seg) - 1) if seg[k] > seg[k - 1] and seg[k] >= seg[k + 1] and seg[k] > 0.9 * m]; k = (c[0] if c else int(np.argmax(seg))) + p0; q = ac[k - 1:k + 2]; d = 0.5 * (q[0] - q[2]) / (q[0] - 2 * q[1] + q[2] + 1e-12); return SR / (k + d)
