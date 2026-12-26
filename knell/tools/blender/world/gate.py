"""The barred gate: two leaves with their own hinges, the drop-beam, and the pull-chain. Every part is modelled round its pivot; level.ts moves them."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy; bpy.ops.wm.read_factory_settings(use_empty=True)
import subprocess, math; PI = math.pi
from dims import *; from geo import *; from props import *; import export as X
RAW = os.environ.get('RAW', '/tmp/claude-0/s/484355897696/scratchpad/world/raw'); OUTD = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../public/models/world')); W = World(77); r = rng(4)
P_, _ = arch_pts(1.70, -.35, 1.66, 40); H0 = GATE['y'] if 'y' in GATE else -2.0
topat = lambda x: float(np.interp(abs(x), P_[P_[:, 0] >= 0][:, 0][::-1] if P_[P_[:, 0] >= 0][0, 0] > P_[P_[:, 0] >= 0][-1, 0] else P_[P_[:, 0] >= 0][:, 0], P_[P_[:, 0] >= 0][:, 1][::-1] if P_[P_[:, 0] >= 0][0, 0] > P_[P_[:, 0] >= 0][-1, 0] else P_[P_[:, 0] >= 0][:, 1])) - H0
for sd, nm in ((-1, 'leafL'), (1, 'leafR')):                                        # x measured from the hinge toward the middle; closed leaf lies in the xy plane
    s = -sd; ed = np.linspace(0, 1.757, 8)
    for i in range(7):
        a, b = ed[i] + .0025, ed[i + 1] - .0025; xm = 1.76 - (a + b) / 2; hh = topat(max(0, xm - .02)) + .09; bot = .02 + (r.uniform(.0, .10) if r.random() < .5 else 0)
        plank(W, (s * (a + b) / 2, bot, r.normal(0, .004)), (s * (a + b) / 2, hh, r.normal(0, .004)), b - a, .075, (0, 0, 1), area=nm, jit=.003)
    for y, L in ((.42, 1.52), (1.42, 1.50), (2.35, 1.28)):
        for z in (.052, -.052): plank(W, (s * .0, y, z), (s * L, y + .01, z), .095, .018, (0, 0, 1), 'iron', nm, taper=.55)
        W.lathe((0, y - .09, 0), [(.0, 0), (.055, 0), (.055, .18), (0, .18)], 10, 'iron', nm)
        for k in range(6):
            for z, q in ((.062, 1), (-.062, -1)): W.lathe((s * (.12 + k * (L - .2) / 5), y, z), [(.021, 0), (.018, .010), (0, .018)], 6, 'iron', nm, R=rotX(q * PI / 2))
    for y in (.80, 1.92): plank(W, (s * .06, y, .075), (s * 1.60, y, .075), .17, .07, (0, 0, 1), area=nm)
    if sd > 0: tube(W, [(s * 1.50 + .09 * math.cos(t), 1.12 + .09 * math.sin(t), -.085) for t in np.linspace(0, 2 * PI, 13)], .012, 5, 'iron', nm)
    for y in (1.12,): plank(W, (s * 1.30, y + .10, .15), (s * 1.30, y - .16, .15), .10, .03, (0, 0, 1), 'iron', nm); plank(W, (s * 1.30, y - .13, .10), (s * 1.30, y - .13, .34), .10, .03, (0, 1, 0), 'iron', nm)
plank(W, (-1.95, 0, 0), (1.95, 0, 0), .20, .17, (0, 1, 0), area='beam', jit=.008); [plank(W, (x - .05, 0, 0), (x + .05, 0, 0), .225, .195, (0, 1, 0), 'iron', 'beam') for x in (-1.6, -.55, .55, 1.6)]
tube(W, [(1.30 + .10 * math.cos(t), .19 + .10 * math.sin(t), 0) for t in np.linspace(0, 2 * PI, 11)], .016, 5, 'iron', 'beam')
chain(W, [(0, 0, 0), (0, -1.75, 0)], .085, area='pull'); tube(W, [(.085 * math.cos(t), -1.84 + .085 * math.sin(t), 0) for t in np.linspace(0, 2 * PI, 15)], .016, 6, 'iron', 'pull')
W.flush(); g = X.Glb(); keys = list(W.b); parts = [X.clean(W.b[k].get(), k) for k in keys]; off = np.cumsum([0] + [len(p[0]) for p in parts]); sh = {'leafL': (-6, 0, 0), 'leafR': (0, 0, 0), 'beam': (0, 8, 0), 'pull': (9, 0, 0)}
P = np.concatenate([p[0] + np.array(sh[k[0]]) for k, p in zip(keys, parts)]); N = np.concatenate([p[1] for p in parts]); F = np.concatenate([p[4] + o for p, o in zip(parts, off)]); ao = X.bake_ao(P, N, F, [], .5, 24)
for i, (k, p) in enumerate(zip(keys, parts)):
    U = p[2]; C = np.stack([ao[off[i]:off[i + 1]], np.clip(p[0][:, 1] / 2.55 if k[0][:4] == 'leaf' else 0 * p[0][:, 1] + .5, 0, 1), p[3][:, 0], p[3][:, 1]], -1); g.mesh(f'{k[0]}|{k[1]}|0', k[1], p[0], p[4], p[1], (U + X.UVO) / X.UVS, C)
g.write(f'{RAW}/gate.glb'); print(W.tris()); print(subprocess.run(['node', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'pack.mjs'), f'{RAW}/gate.glb', f'{OUTD}/gate.glb'], capture_output=True, text=True))
