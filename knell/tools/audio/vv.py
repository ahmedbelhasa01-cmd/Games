"""VOICEVOX engine client. Raw takes are kept in raw/ so that the build also runs without the engine."""
import hashlib, json, os, urllib.request
import numpy as np, soundfile as sf, io
from dsp import SR, signal
URL = os.environ.get('VOICEVOX_URL', 'http://127.0.0.1:50021'); RAW = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'raw'); os.makedirs(RAW, exist_ok=True)
_op = urllib.request.build_opener(urllib.request.ProxyHandler({}))
def post(path, body=None):
    r = urllib.request.Request(URL + path, data=b'' if body is None else json.dumps(body).encode(), headers={'Content-Type': 'application/json'}, method='POST'); return _op.open(r, timeout=240).read()
def query(text, style): return json.loads(post(f'/audio_query?speaker={style}&text={urllib.parse.quote(text)}'))
def phrases(kana, style): return json.loads(post(f'/accent_phrases?speaker={style}&is_kana=true&text={urllib.parse.quote(kana)}'))
def synth(q, style): b = post(f'/synthesis?speaker={style}&enable_interrogative_upspeak=false', q); x, sr = sf.read(io.BytesIO(b), dtype='float64'); return x, sr
def take(name, make):
    """cached raw take; `make` returns (query, style)"""
    p = os.path.join(RAW, name + '.flac')
    if not os.path.exists(p): q, st = make(); x, sr = synth(q, st); sf.write(p, x, sr, format='FLAC', subtype='PCM_16')
    x, sr = sf.read(p, dtype='float64'); g = np.gcd(sr, SR); return signal.resample_poly(x, SR // g, sr // g)
import urllib.parse
