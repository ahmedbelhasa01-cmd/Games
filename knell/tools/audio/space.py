"""Impulse responses (a recorded hall and stairwell, stretched and re-coloured with decaying recorded rain) and seamless ambience beds."""
import json
from dsp import *
from sources import s, count
rng = np.random.default_rng(77)
import os
BANDS = [(60, 180), (180, 500), (500, 1400), (1400, 3800), (3800, 9000)]
def tail(sec, t60, seed, build=.012):
    """dense decorrelated tail: recorded rain, each band dying at its own rate"""
    r = np.random.default_rng(seed); x = s('rain', mono=False)[S(.3):-S(.3)]; y = np.zeros((S(sec), 2))
    for (a, b), T in zip(BANDS, t60):
        for c in (0, 1): q = np.concatenate([x[o:o + S(1.5), c] * np.hanning(S(1.5)) for o in r.integers(0, len(x) - S(1.5), 2 * int(sec / 1.5) + 3)]); z = np.zeros(S(sec) + S(3)); h = S(.75)
        for c in (0, 1):
            z = np.zeros(S(sec) + S(3))
            for k in range(int(len(z) / S(.75)) - 2): o = r.integers(0, len(x) - S(1.5)); z[k * S(.75):k * S(.75) + S(1.5)] += x[o:o + S(1.5), c] * np.hanning(S(1.5))
            v = bp(z, a, b)[S(1):S(1) + S(sec)]; v /= np.sqrt(np.mean(v * v)) + 1e-12; y[:, c] += decay(v, T) * db(-2.5 * BANDS.index((a, b)) + (2 if a == 180 else 0))
    n = np.arange(S(sec)); return fade(y * (1 - np.exp(-n / S(build)))[:, None], 0, min(.5, sec * .3))
def early(taps, src='ir_hall', sec=.35):
    """first reflections: the opening of a real room response repeated at the distances of the walls"""
    e = cut(s(src, mono=False), 0, sec, 0, .12); y = np.zeros((S(1.2), 2))
    for t, g, p in taps: z = mix((e, t, g, p), n=1.2, stereo=True); y += z
    return y
def ir(parts, hpf=90, lpf=9000):
    n = max(len(p) for p, _ in parts); y = sum(pad(norm(p), n) * db(g) for p, g in parts); y = bp(y, hpf, lpf); e = np.sqrt((y ** 2).sum() / 2); return y / e  # unit energy: every space returns the same loudness
IR = {
    'chapel': lambda: ir([(early([(.004, 0, -.3), (.011, -3, .4), (.019, -5, -.1)]), 0), (tail(2.4, (2.2, 2.1, 1.8, 1.3, .7), 1), -9)]),
    'ext': lambda: ir([(early([(.017, 0, -.6), (.031, -2, .6), (.055, -5, -.2), (.09, -8, .5)], 'ir_stairs', .2), 0), (tail(1.8, (1.1, 1.3, 1.2, .9, .5), 2, .04), -17)], 110, 7000),
    'cloister': lambda: ir([(early([(.009, 0, -.7), (.016, -1, .7), (.028, -4, 0)], 'ir_stairs', .3), 0), (tail(2.4, (1.6, 1.9, 1.8, 1.4, .8), 3), -11)]),
    'nave': lambda: ir([(early([(.013, -2, -.5), (.024, -3, .5), (.041, -5, 0)]), 0), (tail(6.2, (5.2, 5.8, 5.0, 3.2, 1.4), 4, .05), -5)], 80),
    'arena': lambda: ir([(early([(.034, -1, -.6), (.052, -2, .6), (.081, -4, -.3), (.127, -6, .4)], 'ir_hall', .25), 0), (tail(3.4, (2.6, 2.9, 2.4, 1.7, .8), 5, .07), -11)], 80, 7500),
}
# ---- beds
def circ(x, sec, xf=3.0):
    """make a loop: the last xf seconds dissolve into the first ones (equal power)"""
    n, k = S(sec), S(xf); assert len(x) >= n + k, (len(x), n + k); y = x[:n].copy(); w = np.linspace(0, np.pi / 2, k)[:, None]; y[:k] = x[:k] * np.sin(w) + x[n:n + k] * np.cos(w); return y
def bed(a, sec, st_=0.0, i=0, rev_=False, sh=0.0):
    """a long stereo bed from one recording: overlapped windows so that no short pattern repeats"""
    x = s(a, i, mono=False, trim=False); x = speed(x, st_) if st_ else x; x = x[S(.3):-S(.3)]; W = min(len(x) - 2, S(9)); H = W // 2; w = np.sqrt(np.hanning(W))[:, None]; y = np.zeros((S(sec) + 2 * W, 2)); lv = 1 / (np.sqrt(np.mean(x * x)) + 1e-9)
    for k in range(int(len(y) / H) - 1): o = rng.integers(0, len(x) - W); z = x[o:o + W]; z = z[::-1] if rev_ and k % 2 else z; z = z[:, ::-1] if k % 3 == 1 else z; m = np.sqrt(np.mean(z * z)) + 1e-9; y[k * H:k * H + W] += z / m * w
    return y[W // 2:W // 2 + S(sec)]
def lfo(sec, lo, hi, n, seed): r = np.random.default_rng(seed); t = np.linspace(0, sec, n); return np.interp(np.arange(S(sec)) / SR, t, r.uniform(lo, hi, n))
def moan(sec, seed, f=(180, 420), w=.16):
    """wind finding a hole in the masonry: a narrow wandering resonance of the recorded wind"""
    r = np.random.default_rng(seed); n = int(sec / 2.2); x = mo(bed('rain', sec)); y = sweep_band(x, [(k / (n - 1), float(np.exp(r.uniform(np.log(f[0]), np.log(f[1])))), float(r.uniform(-16, 0))) for k in range(n)], w); return norm(y)
def pan2(x, seed, sec): p = lfo(sec, -.7, .7, 8, seed); return np.stack([x * np.cos((p + 1) * np.pi / 4), x * np.sin((p + 1) * np.pi / 4)], 1)
def gust(x, seed, sec, lo=.35): e = uniform_filter1d(lfo(sec, lo, 1, int(sec / 1.7), seed), S(1.2)); return x * e[:, None]
rms = lambda x: x / (np.sqrt(np.mean(x * x)) + 1e-9)
T, X = 32, 4
def B(*L):
    n = T + X; y = sum(rms(x) * db(g) for x, g in L); return circ(hp(y, 45), T, X)
BED = {  # lufs, layers
    'ruin': (-34, lambda n: B((gust(bp(bed('wind', n, -2), 70, 5000), 1, n), 0), (gust(bp(bed('wind', n, 5, rev_=True), 300, 6000), 2, n, .1), -7), (pan2(moan(n, 3), 4, n), -11), (lp(bed('sea', n, -5), 500), -7))),
    'stone': (-39, lambda n: B((lp(bed('room', n, -3), 700), -2), (lp(bed('wind', n, -7), 420), 0), (pan2(moan(n, 5, (110, 230), .12), 6, n), -9), (gust(bp(bed('wind', n, 0), 500, 3000), 7, n, .05), -16))),
    'water': (-36, lambda n: B((lp(bed('stream', n, -7), 1500), -9), (gust(bp(bed('water', n, -4, 1), 200, 4000), 8, n, .2), -3), (bp(bed('wind', n, 1), 200, 3500), -5), (lp(bed('sea', n, -4), 700), -8))),
    'height': (-32, lambda n: B((gust(bp(bed('wind', n, 1), 80, 6500), 9, n, .3), 0), (gust(bp(bed('wind', n, 7, rev_=True), 500, 7500), 10, n, .05), -6), (pan2(moan(n, 11, (240, 560), .13), 12, n), -9), (lp(bed('sea', n, -7), 380), -3))),
    'fire': (-30, lambda n: B((bed('burning', n, -4), -3), (gust(bp(bed('wind', n, 2), 90, 900), 13, n, .5), -4), (bp(bed('lava', n, -5, 0), 60, 700), -8))),
}
def main(a):
    import build; m = build.man(); os.makedirs(build.PUB + '/space', exist_ok=True); os.makedirs(build.OUT + '/space', exist_ok=True)
    if not a or 'ir' in a:
        m['ir'] = {}
        for k, f in IR.items():
            x = f(); g = 1 / pk(x) * db(-3); w = f'{build.OUT}/space/ir_{k}.wav'; sf.write(w, (x * g).astype('float32'), SR, subtype='FLOAT'); build.enc(w, f'{build.PUB}/space/ir_{k}.ogg', 128); e = np.cumsum((x[::-1] ** 2).sum(1))[::-1]; L = 10 * np.log10(e / e[0] + 1e-12); t20 = (np.argmax(L < -25) - np.argmax(L < -5)) / SR * 3; m['ir'][k] = {'f': f'space/ir_{k}.ogg', 'g': round(1 / g, 4)}; print(f'ir {k:9s} {len(x) / SR:.2f}s  RT60 {t20:.2f}s  gain {1 / g:.2f}')
    if not a or 'bed' in a:
        m['loops'] = {}; P = .25
        for k, (lu, f) in BED.items():
            x = f(T + X); x = x * db(lu - integ(x)); y = np.concatenate([x[-S(P):], x, x[:S(P)]]); w = f'{build.OUT}/space/{k}.wav'; mono = k == 'fire'; sf.write(w, (mo(y) if mono else y).astype('float32'), SR, subtype='FLOAT'); build.enc(w, f'{build.PUB}/space/{k}.ogg', 56 if mono else 80); m['loops'][k] = {'f': f'space/{k}.ogg', 'a': P, 'b': P + T}; print(f'bed {k:7s} {T}s integ {integ(x):.1f} tp {tp(x):.1f}')
    build.save(m)
