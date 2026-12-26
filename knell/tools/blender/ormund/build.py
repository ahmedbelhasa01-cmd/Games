"""Assemble Ormund: geometry + skin weights + lattices -> public/models/ormund/ormund.glb. Textures come from tex_*.py."""
from dress import *
import bell as BL
BELL_POS, BELL_TILT, BELL_ROLL = np.array([.004, 1.492, .040]), np.radians(8), np.radians(-3.5)
def swap(b): return b[:-2] + ('_r' if b.endswith('_l') else '_l') if b[-2:] in ('_l', '_r') else b
def mirrored(p, weld=True):
    q = p.copy().xf(R=np.diag([-1.0, 1, 1])); q.w = [(swap(b), w) for b, w in q.w]; m = merge([p, q]); n = len(p.V)
    if weld: c = np.abs(p.V[:, 0]) < 1e-7; m.grp[n:][c] = m.grp[:n][c]; m.N = None; m.normals()
    return m
def tint(p, c): p.col = np.hstack([np.tile(np.asarray(c, float), (len(p.V), 1)), np.ones((len(p.V), 1))]); return p
def bell_parts():
    o, i, ws, info = BL.build(); R = rotm((0, 0, 1), BELL_ROLL) @ rotm((1, 0, 0), BELL_TILT); out = [o, i, *ws]; cr = BL.canons()
    for p in out + cr: p.xf(R=R, t=BELL_POS); p.bone('bell')
    return out + cr
def names_of(p): return [b for b, w in p.w if np.max(w) > .003]
def body_parts():
    tr, hd, lg = (Part(*low(k, n)) for k, n in (('trunk', 7000), ('hand', 3000), ('leg', 2600))); sk = []
    for p, wl in ((tr, True), (hd, False), (lg, True)): bind(p); sk.append(mirrored(p, wl))
    return sk
if __name__ == '__main__':
    import time; t0 = time.time(); M = {}
    skin_ = body_parts(); wr = wraps() + harness() + leg_wraps(1) + leg_wraps(-1); print('trims', sum(len(p.T) for p in wr), round(time.time() - t0, 1)); 
    for p in skin_: tint(p, (.62, .58, .50))
    for p in wr: tint(p, (.34, .29, .22) if p.uv[:, 1].max() < .1 and p.uv[:, 0].max() < .26 else (.45, .42, .36) if p.uv[:, 0].max() < .635 else (.16, .15, .15))
    body = merge(skin_ + wr); M['body'] = (body, names_of(body)); print('body', len(body.T), flipcheck(body))
    cs, specs = cloths(); 
    for p in cs: tint(p, {'skirt': (.10, .105, .12), 'under': (.36, .33, .28), 'scap': (.48, .44, .36), 'shroud': (.09, .09, .10)}[p.kind])
    c = merge(cs); M['cloth'] = (c, names_of(c)); bp = bell_parts()
    for p in bp: tint(p, (.21, .17, .10) if p.zone != 'inner' else (.9, .3, .1))
    b = merge(bp); M['bell'] = (b, ['bell']); g = merge(gear.yoke() + (gear.wheel() if '--wheel' in sys.argv else [])); tint(g, (.16, .12, .09)); M['gear'] = (g, names_of(g)); w = gear.clapper()[0]; tint(w, (.20, .17, .13)); M['clapper'] = (w, None)
    ex = dict(cloth=specs, strands=gear.STR, bell=dict(pos=BELL_POS.tolist(), tilt=float(BELL_TILT), roll=float(BELL_ROLL)), hand=HAND, clapChain=dict(anchor=[0, -.685, 0], n=5, L=.052)); write_glb(os.path.join(OUT, 'ormund.glb'), M, ex); print(round(time.time() - t0, 1), 's')
