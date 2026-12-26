"""Single source of truth for the level: every script imports these numbers. Game space: metres, Y up, +Z north, +X is the player's left when facing north."""
import math
import numpy as np

# --- A chapel
A = dict(x0=-4.5, x1=4.5, z0=-8.0, z1=6.0, wall=0.95, y=0.0, spring=4.6, crown=8.6, arch_half=2.9, arch_spring=3.7, arch_apex=8.3)
# --- B processional
B = dict(x0=-11.0, x1=11.0, z0=7.0, z1=34.0, top=0.0, low=-2.0, st0=14.0, st1=18.0, sthalf=5.0, path=1.9)
GATE = dict(half=1.7, h=3.6, z0=34.0, z1=35.4, y=-2.0)
# --- covered stair B -> C
BC = dict(z0=23.8, z1=26.2, x0=11.0, xs=11.5, xe=16.0, y0=-2.0, y1=-5.0, clear=3.1)
# --- C cloister
C = dict(x0=16.0, x1=34.0, z0=19.0, z1=37.0, y=-5.0, gx0=19.4, gx1=30.6, gz0=22.4, gz1=33.6, garth=-5.16, water=-5.045, wall=1.0, cx=25.0, cz=28.0)
CD = dict(x0=23.7, x1=26.3, z0=37.0, z1=40.0, h=3.5)
# --- D nave
D = dict(x0=15.5, x1=34.5, z0=40.0, z1=66.0, y=-5.0, wall=1.15, spring=0.2, crown=6.2, px=(20.3, 29.7), pz=(45.2, 50.4, 55.6, 60.8))
DST = dict(x0=15.5, x1=17.9, zs=54.4, ze=63.0, land=66.0)            # stair along the east wall
DE = dict(z0=63.3, z1=65.5, h=3.2)                                  # door to the gallery
# --- E gallery: centre line and half width
E = dict(p=((14.4, 64.4), (12.4, 64.2), (3.6, 59.0), (0.0, 58.0)), half=1.65, y=0.0)
# --- F long stair
F = dict(half=3.5, z0=35.4, flat=38.6, s0=38.6, s1=53.0, y0=-2.0, land0=53.0, land1=61.0, landhalf=4.6)
FL = ((61.0, 65.33, 0.0, 2.0), (70.0, 74.33, 2.0, 4.0), (79.0, 83.33, 4.0, 6.0))  # flights z0,z1,y0,y1
FOG = dict(z=87.0, half=1.85, h=5.4, y=6.0, z0=86.4, z1=87.6)
# --- G arena
G = dict(cx=0.0, cz=109.0, y=6.0, r=19.0, rf=20.4)
BELL = dict(z0=131.0, z1=142.0, half=7.2, top=52.0)
SUN = np.array([0.10, 0.165, 1.0]); SUN = SUN / np.linalg.norm(SUN)
SEABED = -10.5
KILL_Y = -9.0

# ---------------------------------------------------------------- noise shared by terrain, ruin profiles and textures
def _h(ix, iz, s):
    n = (ix * 374761393 + iz * 668265263 + s * 1442695041) & 0xffffffff
    n = ((n ^ (n >> 13)) * 1274126177) & 0xffffffff
    return ((n ^ (n >> 16)) & 0xffffffff) / 4294967295.0
def vnoise(x, z, s=0):
    x = np.asarray(x, float); z = np.asarray(z, float); ix = np.floor(x).astype(np.int64); iz = np.floor(z).astype(np.int64); fx = x - ix; fz = z - iz
    ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10); uz = fz * fz * fz * (fz * (fz * 6 - 15) + 10)
    a = _h(ix, iz, s); b = _h(ix + 1, iz, s); c = _h(ix, iz + 1, s); d = _h(ix + 1, iz + 1, s)
    return (a + (b - a) * ux) * (1 - uz) + (c + (d - c) * ux) * uz
def fbm(x, z, oct=4, s=0, gain=0.5):
    v = 0.0; a = 0.5; t = 0.0; x = np.asarray(x, float); z = np.asarray(z, float)
    for i in range(oct): v = v + a * (vnoise(x, z, s + i * 17) * 2 - 1); t += a; a *= gain; x = x * 2.03 + 11.3; z = z * 2.03 - 7.7
    return v / t
def sm(a, b, v):
    t = np.clip((np.asarray(v, float) - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

# ---------------------------------------------------------------- walkable ground heights
def hB(x, z):
    """processional ground: two terraces joined by a bank, silt drifted against every wall. Path strip stays flat."""
    x = np.asarray(x, float); z = np.asarray(z, float)
    t = np.clip((z - B['st0']) / (B['st1'] - B['st0']), 0, 1); base = -2.0 * t
    ax = np.abs(x); side = sm(3.4, 8.0, ax)
    # outside the masonry stair the bank is rounded and longer
    t2 = sm(B['st0'] - 1.4, B['st1'] + 1.6, z); bank = -2.0 * t2; k = sm(B['sthalf'] - 0.1, B['sthalf'] + 1.2, ax); base = base * (1 - k) + bank * k
    n = fbm(x * 0.55, z * 0.55, 3, 5)
    drift = 0.0
    for d in (B['x1'] - x, x - B['x0']): drift = drift + (0.62 + 0.4 * vnoise(z * 0.35, x * 0 + 3, 9)) * np.exp(-np.maximum(d, 0) / 0.95)
    for d in (z - B['z0'], B['z1'] - z): drift = drift + 0.45 * np.exp(-np.maximum(d, 0) / 0.8) * sm(3.2, 6.5, ax)
    # keep the west doorway clear
    door = sm(2.4, 1.2, np.abs(z - 25.0)) * sm(5.5, 8.5, x)
    h = side * (0.16 * n + drift + 0.04)
    return base + h * (1 - door)
def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1); return b * (1 - h) + a * h - k * h * (1 - h)
def edist(x, z, x0, x1, z0, z1):
    """distance outside a rectangle"""
    dx = np.maximum(np.maximum(x0 - x, x - x1), 0); dz = np.maximum(np.maximum(z0 - z, z - z1), 0); return np.hypot(dx, dz)
