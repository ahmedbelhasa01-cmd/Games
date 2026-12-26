"""build.py sfx [ids..] | pack | music [cues..] | voice | space - renders into $KNELL_AUDIO_OUT (wav), then packs public/audio. All of it: build.sh"""
import json, os, subprocess, sys, time
from concurrent.futures import ProcessPoolExecutor
import numpy as np, soundfile as sf
from dsp import *
HERE = os.path.dirname(os.path.abspath(__file__)); PUB = os.path.normpath(os.path.join(HERE, '../../public/audio')); OUT = os.environ.get('KNELL_AUDIO_OUT', os.path.join(CACHE, 'out')); os.makedirs(OUT + '/sfx', exist_ok=True); os.makedirs(PUB, exist_ok=True)
RATE = {'core': 88, 'foes': 72, 'boss': 88, 'wide': 128}
def bank(id, d):
    if d['stereo']: return 'wide'
    if id.split('_')[0] in ('drowned', 'mourner', 'pall') or id in ('step_drowned', 'step_pall'): return 'foes'
    return 'boss' if id.startswith(('boss_', 'tell_')) or id in ('step_boss', 'swing_maul', 'slam', 'shockwave', 'wave_pass', 'stomp', 'ignite', 'ember_land', 'ember_fall') else 'core'
def _one(a):
    import sfx; id, i = a; d = sfx.REG[id]; t = time.time()
    try: x = d['f'](sfx.Rnd(id, i))
    except Exception as e: import traceback; return id, i, 'FAIL ' + traceback.format_exc()[-700:]
    x = st(x) if d['stereo'] else mo(x); x = x - x.mean(0); x = level(x, d['lufs'], d['ceil']); x = fade(x, .0006, .012); sf.write(f'{OUT}/sfx/{id}.{i}.wav', x.astype('float32'), SR, subtype='FLOAT'); return id, i, f'{len(x) / SR:.2f}s {loud(x):.1f} {tp(x):.1f} {time.time() - t:.1f}s'
def sfx(only=()):
    import sfx as M; jobs = [(k, i) for k, d in M.REG.items() if not only or any(k == o or (o.endswith('*') and k.startswith(o[:-1])) for o in only) for i in range(d['n'])]; bad = 0
    with ProcessPoolExecutor(3) as ex:
        for id, i, m in ex.map(_one, jobs, chunksize=2):
            if m.startswith('FAIL') : bad += 1; print(id, i, m, flush=True)
            elif only or '-v' in sys.argv: print(id, i, m)
    print(len(jobs), 'rendered', bad, 'failed')
def enc(wav, out, k, extra=()):
    subprocess.run(['nice', '-n', '10', 'ffmpeg', '-v', 'error', '-y', '-i', wav, *extra, '-c:a', 'libopus', '-b:a', f'{k}k', '-vbr', 'on', '-compression_level', '10', '-map_metadata', '-1', '-fflags', '+bitexact', out], check=True)
def cuepoint(x, how):
    if how == 'end': return round(len(x) / SR, 3)
    if how == 'peak': e = np.convolve(np.abs(mo(x)), np.ones(960) / 960, 'same'); return round(int(np.argmax(e)) / SR, 3)
def man(): 
    p = PUB + '/manifest.json'; return json.load(open(p)) if os.path.exists(p) else {'v': 1, 'banks': {}, 'sfx': {}, 'loops': {}, 'ir': {}, 'music': {}, 'lines': {}}
def save(m): json.dump(m, open(PUB + '/manifest.json', 'w'), ensure_ascii=False, separators=(',', ':'))
def pack():
    import sfx as M; B = {}; m = man(); m['banks'] = {}; m['sfx'] = {}
    for id, d in M.REG.items():
        b = B.setdefault(bank(id, d), []); clips = []
        for i in range(d['n']): x, _ = sf.read(f'{OUT}/sfx/{id}.{i}.wav', dtype='float64'); c = [id, x]; b.append(c); clips.append(c)
        m['sfx'][id] = {'b': bank(id, d), 'g': d['g'], 'c': clips, **({'s': [cuepoint(c[1], d['sync']) for c in clips]} if d['sync'] else {})}
    for k, L in B.items():
        t, parts = S(.1), []; w = L[0][1].ndim
        for c in L: x = c[1]; c.append([round(t / SR, 4), round(len(x) / SR, 4)]); parts.append((t, x)); t += len(x) + S(.05); t += (-t) % 960
        y = np.zeros((t + S(.1), 2) if w == 2 else t + S(.1))
        for a, x in parts: y[a:a + len(x)] = x
        sf.write(f'{OUT}/{k}.wav', y.astype('float32'), SR, subtype='FLOAT'); enc(f'{OUT}/{k}.wav', f'{PUB}/{k}.ogg', RATE[k]); m['banks'][k] = f'{k}.ogg'; print(k, f'{t / SR:.1f}s', os.path.getsize(f'{PUB}/{k}.ogg') // 1024, 'KB')
    for e in m['sfx'].values(): e['c'] = [c[2] for c in e['c']]
    save(m)
if __name__ == '__main__':
    c = sys.argv[1]
    if c == 'sfx': sfx([a for a in sys.argv[2:] if a[0] != '-'])
    elif c == 'pack': pack()
    else: __import__(c).main(sys.argv[2:])
