"""Builds The Forgotten Garden in Blender from map.json, bakes the blue-hour light
with Cycles, and writes assets/world.json (compact geometry) + assets/tex/groundlight.png.
  python blender/world.py [--fast] [--blend]      (python with the `bpy` module, or blender -b -P)"""
import json, math, os, sys, base64, time
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, '..'); FAST = '--fast' in sys.argv
G = json.load(open(os.path.join(HERE, 'map.json'))); R = np.random.default_rng(3); D = math.pi / 180; t0 = time.time()
# metres covered by one repeat of each texture
SC = dict(hedge=2.4, yew=2.2, rubble=3.0, blocks=3.2, trim=1.2, plain=1.6, planks=1.7, bark=1.6, rooftile=2.2, iron=1, bronze=1, straw=1.2, soil=1.6, water=2.4, canopy=2.6, jungle=1.1)
ALB = dict(hedge=(.13, .2, .08), yew=(.06, .12, .08), canopy=(.2, .26, .1), rubble=(.3, .3, .3), blocks=(.42, .36, .27), trim=(.42, .36, .27), plain=(.33, .32, .32), planks=(.25, .16, .1), bark=(.14, .11, .09), rooftile=(.14, .16, .22), straw=(.42, .31, .13), soil=(.12, .08, .06), bronze=(.35, .23, .1), iron=(.05, .05, .07), paint=(.3, .25, .2))
CARDS = {'leaves', 'appleleaves', 'fern', 'jungle', 'blades', 'ivy', 'wisteria', 'flowers', 'ironwork', 'trellis', 'glass', 'water'}

class Mesh:
    def __init__(s): s.m = {}
    def raw(s, mat, P, UV, F, sway=0., tint=1., glow=0., solidfix=True):
        P = np.asarray(P, float); F = np.asarray(F, int)
        if solidfix and mat not in CARDS: # make every shape face outwards
            c = P.mean(0); q = P[F] - c; vol = np.einsum('ij,ij->i', q[:, 0], np.cross(q[:, 1], q[:, 2])).sum()
            if vol < 0: F = F[:, ::-1]
        d = s.m.setdefault(mat, dict(P=[], UV=[], F=[], S=[], T=[], G=[], n=0)); n = len(P); tint = np.broadcast_to(np.asarray(tint, float) * np.ones(3), (n, 3))
        d['P'].append(P); d['UV'].append(np.asarray(UV, float)); d['F'].append(F + d['n']); d['S'].append(np.broadcast_to(np.asarray(sway, float), (n,))); d['T'].append(tint); d['G'].append(np.full(n, float(glow))); d['n'] += n
W = Mesh(); DYN = {}
def h2(x, y, z, k=0.): v = np.sin(np.asarray(x) * 12.9898 + np.asarray(y) * 37.719 + np.asarray(z) * 78.233 + k * 19.19) * 43758.5453; return v - np.floor(v)
def wob(x, y, z, k=0.): return (np.sin(x * 2.1 + z * 1.3 + k) + np.sin(z * 2.7 - x * .9 + y * 2.2 + k * 2) + np.sin(y * 3.1 + x * 1.7 + z * 1.1 + k)) / 3
def gridf(nu, nv): i = np.arange(nu * nv).reshape(nu, nv) if False else None; a = np.arange((nu + 1) * (nv + 1)).reshape(nu + 1, nv + 1); q = np.stack([a[:-1, :-1], a[1:, :-1], a[1:, 1:], a[:-1, 1:]], -1).reshape(-1, 4); return np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
def merge(parts): # (P, UV, F) list
    P, U, F, n = [], [], [], 0
    for p, u, f in parts: P.append(p); U.append(u); F.append(f + n); n += len(p)
    return np.concatenate(P), np.concatenate(U), np.concatenate(F)
def box(mat, x, z, hx, hz, y0, y1, r=0., sub=.9, sc=None, bottom=False, tint=1., out=None, shape=None, glow=0., cell=None, taper=0., uvr=False, off=0., sway=0.):
    """A box, subdivided for vertex light. shape(p_local, u) may bend it."""
    out = out or W; sc = sc or SC.get(mat, 1.); parts = []; cy = (y0 + y1) / 2; hy = (y1 - y0) / 2; H = (hx, hy, hz)
    for ax in range(3):
        for sg in (-1, 1):
            if ax == 1 and sg < 0 and not bottom: continue
            a, b = [(2, 1), (0, 2), (0, 1)][ax]; nu = max(1, int(np.ceil(2 * H[a] / sub))); nv = max(1, int(np.ceil(2 * H[b] / sub))); u, v = np.meshgrid(np.linspace(-1, 1, nu + 1), np.linspace(-1, 1, nv + 1), indexing='ij'); p = np.zeros((u.size, 3)); p[:, ax] = sg * H[ax]; p[:, a] = u.ravel() * H[a]; p[:, b] = v.ravel() * H[b]
            f = gridf(nu, nv); nrm = np.cross(p[f[0, 1]] - p[f[0, 0]], p[f[0, 2]] - p[f[0, 0]])[ax] * sg; f = f if nrm > 0 else f[:, ::-1]
            if taper: k = 1 - taper * (p[:, 1] + hy) / (2 * hy); p[:, 0] *= k; p[:, 2] *= k
            if shape is not None: p = shape(p, H)
            if cell is not None: uv = (np.stack([u.ravel(), v.ravel()], -1) * .4 + .5 + [cell % 4, 3 - cell // 4]) / 4
            else:
                wa = p[:, a] + (x if abs(math.cos(r)) > .7 else z) + off; wb = p[:, b] + (cy if b == 1 else z); uv = np.stack([wa, wb], -1) / sc
                if uvr: uv = uv[:, ::-1]
            parts.append((p, uv, f))
    P, U, F = merge(parts); c, s = math.cos(r), math.sin(r); Q = np.stack([x + P[:, 0] * c - P[:, 2] * s, cy + P[:, 1], z + P[:, 0] * s + P[:, 2] * c], -1); out.raw(mat, Q, U, F, tint=tint, glow=glow, solidfix=False, sway=sway)
def lathe(mat, x, y, z, prof, n=10, sc=None, tint=1., out=None, glow=0., cell=None, sq=1., tilt=(0, 0), rot=0.):
    """prof: [(radius, height)...] bottom to top"""
    out = out or W; sc = sc or SC.get(mat, 1.); prof = np.array(prof, float); m = len(prof); a = np.linspace(0, 2 * math.pi, n + 1) + rot; A, I = np.meshgrid(a, np.arange(m), indexing='ij'); r, h = prof[I, 0], prof[I, 1]
    P = np.stack([np.cos(A) * r, h, np.sin(A) * r * sq], -1).reshape(-1, 3); L = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(prof, axis=0).T))])
    circ = max(1, round(2 * math.pi * prof[:, 0].max() / sc)); uv = np.stack([A / (2 * math.pi) * circ, L[I] / sc], -1).reshape(-1, 2)
    if cell is not None: uv = (np.stack([(A / (2 * math.pi)) % 1, I / (m - 1)], -1).reshape(-1, 2) * .8 + .1 + [cell % 4, 3 - cell // 4]) / 4
    P[:, 0] += P[:, 1] * tilt[0]; P[:, 2] += P[:, 1] * tilt[1]; out.raw(mat, P + [x, y, z], uv, gridf(n, m - 1), tint=tint, glow=glow)
def cyl(mat, x, z, r0, y0, y1, r1=None, n=8, cap=True, **k): r1 = r0 if r1 is None else r1; seg = max(1, int((y1 - y0) / .9)); lathe(mat, x, 0, z, [(r0 + (r1 - r0) * i / seg, y0 + (y1 - y0) * i / seg) for i in range(seg + 1)] + ([(0, y1)] if cap else []), n, **k)
def tube(mat, pts, rad, n=6, sc=None, tint=1., out=None, cell=None, sway=0., glow=0.):
    out = out or W; pts = np.array(pts, float); m = len(pts); rad = np.broadcast_to(np.asarray(rad, float), (m,)); sc = sc or SC.get(mat, 1.); T = np.gradient(pts, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True) + 1e-9; up = np.array([0, 1, 0]) if abs(T[0, 1]) < .9 else np.array([1, 0, 0]); P = []; U = []; L = 0
    for i in range(m):
        s = np.cross(up, T[i]); s /= np.linalg.norm(s) + 1e-9; b = np.cross(T[i], s); up = b; L += np.linalg.norm(pts[i] - pts[i - 1]) if i else 0
        for k in range(n + 1): a = k / n * 2 * math.pi; P.append(pts[i] + (s * math.cos(a) + b * math.sin(a)) * rad[i]); U.append((k / n * max(1, round(2 * math.pi * rad.max() / sc)), L / sc) if cell is None else ((k / n * .8 + .1 + cell % 4) / 4, (i / (m - 1) * .8 + .1 + 3 - cell // 4) / 4))
    out.raw(mat, P, U, gridf(m - 1, n), tint=tint, sway=sway, glow=glow)
def blob(mat, x, y, z, rx, ry, rz, nu=10, nv=6, amp=.12, k=0., sc=None, tint=1., out=None, cell=None, sway=0., cut=None, r=0., squash=None, glow=0.):
    out = out or W; sc = sc or SC.get(mat, 1.); a, b = np.meshgrid(np.linspace(0, 2 * math.pi, nu + 1), np.linspace(-math.pi / 2, math.pi / 2, nv + 1), indexing='ij'); n = np.stack([np.cos(b) * np.cos(a), np.sin(b), np.cos(b) * np.sin(a)], -1).reshape(-1, 3)
    d = 1 + amp * wob(n[:, 0] * 2.2 + x, n[:, 1] * 2.2 + y, n[:, 2] * 2.2 + z, k) * 1.6; P = n * d[:, None] * [rx, ry, rz]
    if cut is not None: P[:, 1] = np.maximum(P[:, 1], cut)
    c, s = math.cos(r), math.sin(r); P = np.stack([P[:, 0] * c - P[:, 2] * s, P[:, 1], P[:, 0] * s + P[:, 2] * c], -1); per = max(1, round(2 * math.pi * max(rx, rz) / sc)); uv = np.stack([a.ravel() / (2 * math.pi) * per, (P[:, 1]) / sc], -1)
    if cell is not None: uv = (np.stack([(a.ravel() / (2 * math.pi)), (b.ravel() / math.pi + .5)], -1) * .8 + .1 + [cell % 4, 3 - cell // 4]) / 4
    sw = sway * np.clip((P[:, 1] + ry) / (2 * ry), 0, 1) if sway else 0.; out.raw(mat, P + [x, y, z], uv, gridf(nu, nv), tint=tint, sway=sw, glow=glow)
def quad(mat, a, b, c, d, uv=(0, 0, 1, 1), sub=1, sway=(0, 0), tint=1., out=None, glow=0.): # a,b bottom; c,d top (c above b)
    out = out or W; a, b, c, d = map(np.array, (a, b, c, d)); u, v = np.meshgrid(np.linspace(0, 1, sub + 1), np.linspace(0, 1, sub + 1), indexing='ij'); u, v = u.ravel()[:, None], v.ravel()[:, None]; P = (a * (1 - u) + b * u) * (1 - v) + (d * (1 - u) + c * u) * v; U = np.concatenate([uv[0] + (uv[2] - uv[0]) * u, uv[1] + (uv[3] - uv[1]) * v], 1); out.raw(mat, P, U, gridf(sub, sub), sway=(sway[0] + (sway[1] - sway[0]) * v[:, 0]), tint=tint, solidfix=False, glow=glow)
def card(mat, x, y, z, w, h, a, lean=0., sway=(0, .5), tint=1., uv=(0, 0, 1, 1), out=None, centre=False):
    c, s = math.cos(a), math.sin(a); n = np.array([-s, 0, c]); e = np.array([c, 0, s]) * w / 2; o = np.array([x, y - (h / 2 if centre else 0), z]); t = np.array([0, h * math.cos(lean), 0]) + n * h * math.sin(lean); quad(mat, o - e, o + e, o + e + t, o - e + t, uv, sway=sway, tint=tint, out=out)
def tuft(mat, x, y, z, s, n=2, **k): a = R.random() * 3.14; [card(mat, x, y, z, s, s, a + i * math.pi / n, **k) for i in range(n)]

# ---- solids -------------------------------------------------------------------
def hedgeshape(cx, cz, r, amp=.07):
    c, s = math.cos(r), math.sin(r)
    def f(p, H):
        t = np.clip((p[:, 1] + H[1]) / (2 * H[1]), 0, 1); ins = np.clip((t - .82) / .18, 0, 1)**2 * .13; q = p.copy(); q[:, 0] -= np.sign(p[:, 0]) * np.minimum(ins, H[0] * .6) * (np.abs(p[:, 0]) > H[0] - .01); q[:, 2] -= np.sign(p[:, 2]) * np.minimum(ins, H[2] * .6) * (np.abs(p[:, 2]) > H[2] - .01)
        wx = cx + p[:, 0] * c - p[:, 2] * s; wz = cz + p[:, 0] * s + p[:, 2] * c; k = amp * np.clip(t * 3, .3, 1); q[:, 0] += wob(wx * 1.7, p[:, 1], wz * 1.7, 1) * k; q[:, 2] += wob(wx * 1.7, p[:, 1], wz * 1.7, 5) * k; q[:, 1] += np.where(t > .9, wob(wx * 1.2, 0, wz * 1.2, 9) * k * 1.3, 0); return q
    return f
def hedge(s, mat='hedge', fringe=.34):
    x, z, hx, hz, y0, y1, r = s['x'], s['z'], s['hx'], s['hz'], s['y0'], s['y1'], s.get('r', 0); t = .86 + .24 * h2(round(x), 0, round(z)); box(mat, x, z, hx, hz, y0, y1, r, sub=.62, shape=hedgeshape(x, z, r, .07 if y1 > 1.2 else .04), tint=t, bottom=y0 > .1); c, q = math.cos(r), math.sin(r); L = hx * 2 + hz * 2
    if mat == 'yew': return
    for sx, sz, l in ((0, 1, hx), (0, -1, hx), (1, 0, hz), (-1, 0, hz)):
        n = int(l * 2 * fringe / .4 * (1.3 if y1 > 1.2 else 1.5))
        for _ in range(n):
            u = R.uniform(-l, l); lx, lz = (u, sz * hz * .92) if sz else (sx * hx * .92, u); low = R.random() < .38; yy = y1 - .1 + R.uniform(-.05, .12) if not low else R.uniform(max(.25, y0 + .1), y1 - .2); k = 1.1 if low else 1.; X, Z = x + lx * k * c - lz * k * q, z + lx * k * q + lz * k * c; w = R.uniform(.42, .7) * (1 if y1 > 1.2 else .6); card('leaves', X, yy, Z, w, w, r + (0 if sz else math.pi / 2) + R.normal(0, .5), lean=R.normal(0, .3), sway=(.1, .5), tint=t * R.uniform(.9, 1.2), centre=True)
def caps(s, over=.09, h=.17, mat='plain', step=1.05):
    along = s['hx'] >= s['hz']; L = s['hx'] if along else s['hz']; n = max(1, round(2 * L / step)); r = s.get('r', 0); c, q = math.cos(r), math.sin(r)
    for i in range(n):
        u = -L + (i + .5) * 2 * L / n; lx, lz = (u, 0) if along else (0, u); hl = L / n - .015; t = R.uniform(.88, 1.12)
        box(mat, s['x'] + lx * c - lz * q, s['z'] + lx * q + lz * c, hl if along else s['hx'] + over, s['hz'] + over if along else hl, s['y1'] - .02 + R.uniform(-.02, .02), s['y1'] + h + R.uniform(-.02, .03), r + R.normal(0, .014), sub=1.2, tint=t, taper=.0)
def ivy(s, chance=.5):
    along = s['hx'] >= s['hz']; L = s['hx'] if along else s['hz']; r = s.get('r', 0); c, q = math.cos(r), math.sin(r)
    if L < .5: return
    u = -L + .6
    while u < L - .4:
        if h2(round(s['x'] + u), 3, round(s['z'])) < chance:
            for sd in (-1, 1):
                if R.random() < .7: w = R.uniform(1.2, 2.0); hh = R.uniform(.4, max(.5, min(2.3, s['y1'] - s['y0'] + .1))); lx, lz = (u, sd * (s['hz'] + .06)) if along else (sd * (s['hx'] + .06), u); card('ivy', s['x'] + lx * c - lz * q, s['y1'] + .12 - hh, s['z'] + lx * q + lz * c, w, hh, r + (0 if along else math.pi / 2), sway=(.12, 0))
        u += R.uniform(.9, 1.7)
def S(k): return [s for s in G['solids'] if s['k'] == k]
def B(mat, s, **k): box(mat, s['x'], s['z'], s['hx'], s['hz'], s['y0'], s['y1'], s.get('r', 0), **k)
for s in S('hedge'): hedge(s)
for s in S('boxhedge'): hedge(s, fringe=.5)
for s in S('wall'): B('rubble', s, bottom=s['y0'] > 0); caps(s); ivy(s, .42)
for s in S('bound'): B('rubble', s, sub=1.4, tint=.9); caps(s, h=.22, step=1.6); ivy(s, .4)
for s in S('lowwall'): B('rubble', s, sub=.7); caps(s, .05, .12, step=.7)
for s in S('house'): B('blocks', s, sub=1.3, bottom=s['y0'] > 1)
for s in S('slab'): B('blocks', s, sub=.9, bottom=True); box('trim', s['x'], s['z'] + s['hz'] + .05, s['hx'] + .1, .09, 2.32, 2.76, sub=.9, bottom=True)
def balus(x0, x1, z0, z1, y0, y1): # carved balusters under a rail, solid enough to hide behind
    al = (x1 - x0) > (z1 - z0); L = max(x1 - x0, z1 - z0); cx, cz = (x0 + x1) / 2, (z0 + z1) / 2; hx, hz = (x1 - x0) / 2, (z1 - z0) / 2; box('plain', cx, cz, hx + .04, hz + .04, y1 - .14, y1 + .03, sub=.8, bottom=True); box('plain', cx, cz, hx + .02, hz + .02, y0, y0 + .12, sub=.8); n = max(2, int(L / .27))
    for i in range(n): u = (i + .5) / n * L - L / 2; lathe('plain', cx + (u if al else 0), y0 + .1, cz + (0 if al else u), [(.07, 0), (.105, .2), (.115, .32), (.055, .52), (.1, y1 - y0 - .22)], 6, tint=.95 + .1 * (i % 2))
for s in S('balustrade'): balus(s['x'] - s['hx'], s['x'] + s['hx'], s['z'] - s['hz'], s['z'] + s['hz'], s['y0'], s['y1'])
for s in S('parapet'): B('blocks', s, sub=.6); box('plain', s['x'], s['z'], s['hx'] + .02, s['hz'] + .06, s['y1'] - .02, s['y1'] + .1)
for s in S('pillar'): B('blocks', s, sub=.6); T = s['y1']; [box('trim', s['x'], s['z'], s['hx'] + e, s['hz'] + e, a, b, sub=.6, bottom=True) for e, a, b in ((.09, s['y0'], s['y0'] + .28), (.08, T - .3, T - .02))]
for s in S('turret'):
    x, z = s['x'], s['z']; cyl('rubble', x, z, .95, 0, 3.5, .85, n=10, cap=False); lathe('trim', x, 3.3, z, [(.88, 0), (1.05, .12), (1.05, .3), (.9, .36)], 10); k = 1 if x > 0 else -1; lathe('rooftile', x, 3.62, z, [(1.12, 0), (.8, .5), (.42, 1.25), (.1, 2.1), (0, 2.25)], 10, tilt=(.05 * k, .04)); blob('bronze', x + .11 * k, 5.95, z + .09, .1, .1, .1, 6, 4)
for s in S('dais'): lathe('blocks', s['x'], 0, s['z'], [(s['rad'] + .02, 0), (s['rad'] + .02, .24), (s['rad'] - .05, .28), (s['rad'] * .66, .28), (s['rad'] * .33, .28), (0, .28)], 20, sc=2.2)
for s in S('bellpier'): B('blocks', s, sub=.5, taper=.12); [box('trim', s['x'], s['z'], s['hx'] + e, s['hz'] + e, a, b, sub=.6, bottom=True) for e, a, b in ((.1, .28, .6), (.05, 2.8, 3.1))]; tuft('flowers', s['x'] + .3, .28, s['z'] + .62, .5)
for s in S('bellbeam'): B('planks', s, sub=.6, bottom=True, uvr=True)
bx, bz = G['bell']['x'], G['bell']['z']
for sg in (-1, 1): # crooked little roof over the bell
    a = np.array([[bx - 2.35, 3.45, bz + sg * 1.25], [bx + 2.35, 3.5, bz + sg * 1.25], [bx + 1.55, 5.0, bz + .02], [bx - 1.65, 4.85, bz + .02]]); n = 5; u, v = np.meshgrid(np.linspace(0, 1, n + 1), np.linspace(0, 1, 4), indexing='ij'); u, v = u.ravel()[:, None], v.ravel()[:, None]; P = (a[0] * (1 - u) + a[1] * u) * (1 - v) + (a[3] * (1 - u) + a[2] * u) * v; P[:, 1] -= (np.sin(v[:, 0] * math.pi) * .16 + np.sin(u[:, 0] * math.pi) * .07); f = gridf(n, 3); f = f if sg < 0 else f[:, ::-1]; f = f[:, ::-1]; W.raw('rooftile', P, np.concatenate([u * 4.4, v * 1.9], 1) / 2.2, f, solidfix=False); W.raw('planks', P - [0, .06, 0], np.concatenate([v * 1.9, u * 4.4], 1) / 1.7, f[:, ::-1], solidfix=False)
for e, y, yy in ((-2.05, 3.47, 4.88), (2.0, 3.5, 4.95)): W.raw('planks', [[bx + e, y, bz - 1.2], [bx + e, y, bz + 1.2], [bx + e * .82, yy, bz]], [[0, 0], [1.4, 0], [.7, .9]], [[0, 1, 2]] if e < 0 else [[0, 2, 1]], solidfix=False)
lathe('bronze', bx - .05, 4.9, bz, [(.05, 0), (.05, .5), (.13, .56), (.13, .66), (.03, .74), (0, .95)], 6)
def lantern(x, y, z, s=1.): # the light itself: small, warm, a little too large for its post
    lathe('glow', x, y - .17 * s, z, [(.10 * s, 0), (.135 * s, .14 * s), (.12 * s, .3 * s)], 6, glow=1); lathe('iron', x, y + .12 * s, z, [(.19 * s, 0), (.12 * s, .1 * s), (.04 * s, .2 * s), (.05 * s, .24 * s), (0, .28 * s)], 6); lathe('iron', x, y - .22 * s, z, [(.0, 0), (.13 * s, 0), (.13 * s, .05 * s), (.1 * s, .06 * s)], 6)
    for i in range(6): a = i * math.pi / 3; tube('iron', [(x + math.cos(a) * .125 * s, y - .18 * s, z + math.sin(a) * .125 * s), (x + math.cos(a) * .15 * s, y + .14 * s, z + math.sin(a) * .15 * s)], .012 * s, 3)
for l in G['lamps']:
    x, y, z, k = l['x'], l['y'], l['z'], l['kind']
    if k == 'post': lean = .06 * math.sin(x * 7); lathe('iron', x, 0, z, [(.17, 0), (.17, .12), (.09, .24), (.06, .5), (.045, 1.6), (.045, 2.3), (.08, 2.36), (.03, 2.44)], 7, tilt=(lean, 0)); lantern(x + lean * 2.6, y, z, 1.25)
    elif k == 'stake': cyl('bark', x, z, .06, 0, y - .2, .04, n=5); lantern(x, y, z, .9)
    elif k == 'wall': lantern(x, y, z, 1.1); dz = -.32 if z in (-26.2,) else 0; tube('iron', [(x, y + .1, z - .45 * (1 if z < 0 or z > 17 else 0)), (x, y + .42, z - .2 * (1 if z < 0 or z > 17 else 0)), (x, y + .4, z)], .025, 4)
    elif k == 'hang': lantern(x, y, z, 1.05); tube('iron', [(x, y + .35, z), (x, y + (.9 if y > 2.2 else .6), z)], .012, 3)
    else: [lathe('paint', x + a, y - .28, z + b, [(.05, 0), (.045, h), (0, h)], 6, cell=7) for a, b, h in ((0, 0, .22), (.11, .05, .14), (-.07, .1, .1))]; lathe('glow', x, y - .06, z, [(0, 0), (.022, .03), (0, .11)], 5, glow=1); box('plain', x, z, .22, .22, y - .36, y - .28, sub=1)
for s in S('statue'): # the Keeper: a hooded figure who once rang the bell each evening
    x, z = s['x'], s['z']; lathe('plain', x, 1.25, z, [(.62, 0), (.56, .4), (.42, 1.1), (.46, 1.45), (.34, 1.72), (.2, 1.8)], 9, tint=1.1); blob('plain', x + .05, 3.2, z + .08, .33, .4, .36, 9, 6, .05, tint=1.12); blob('soil', x + .16, 3.14, z + .24, .2, .25, .16, 7, 5, .02, tint=.5); tube('plain', [(x + .38, 2.72, z), (x + .62, 2.4, z + .3), (x + .5, 2.35, z + .62)], [.15, .13, .09], 6, tint=1.1); lantern(x + .5, 2.12, z + .68, 1.1); tube('plain', [(x - .38, 2.7, z), (x - .58, 2.2, z + .22), (x - .3, 1.95, z + .5)], [.15, .14, .09], 6, tint=1.1); tube('bark', [(x - .36, 1.25, z + .52), (x - .3, 3.5, z + .46)], .04, 5)
for s in S('plinth'): B('blocks', s, sub=.6); [box('trim', s['x'], s['z'], s['hx'] + .1, s['hz'] + .1, a, b, sub=.7, bottom=True) for a, b in ((0, .25), (1.08, 1.27))]; card('ivy', s['x'], .35, s['z'] - 1.06, 1.6, .9, 0, sway=(.1, 0))
for s in S('trough') : B('plain', s, sub=.6); box('soil', s['x'], s['z'], s['hx'] - .12, s['hz'] - .12, .7, .78); [tuft('flowers', s['x'] + u, .72, s['z'], .6) for u in (-.7, -.2, .3, .75)]
for s in S('column'): x, z = s['x'], s['z']; lathe('plain', x, 0, z, [(.27, 0), (.27, .14), (.2, .2), (.19, 1.2), (.165, 2.3), (.25, 2.42), (.27, 2.6)], 8)
fx, fz = -22, -4
lathe('rooftile', fx, 2.6, fz, [(2.65, 0), (2.5, .35), (1.95, .95), (1.1, 1.4), (.4, 1.62), (.2, 1.9), (0, 2.0)], 12, sc=2.2); lathe('planks', fx, 2.5, fz, [(0, .55), (1.8, .5), (2.55, .1)], 12); lathe('trim', fx, 2.42, fz, [(2.35, 0), (2.68, .02), (2.68, .2), (2.4, .22)], 12); lathe('bronze', fx, 4.5, fz, [(.06, 0), (.06, .3), (.2, .5), (.06, .72), (0, 1.0)], 6)
for s in S('bed'):
    crop = s.get('crop'); hh = s['y1'] - s['y0']
    if crop == 'jungle': B('blocks', s, sub=.7, tint=.85)
    else: B('planks', s, sub=.7, uvr=True)
    box('soil', s['x'], s['z'], s['hx'] - .08, s['hz'] - .08, s['y1'] - .05, s['y1'] + .05, sub=.8); A = s['hx'] * s['hz'] * 4
    if crop == 'cabbage':
        for i in range(int(s['hz'] * 2 / .85)):
            for sd in (-1, 1): X, Z, q = s['x'] + sd * .38, s['z'] - s['hz'] + .45 + i * .85, R.uniform(.24, .36); blob('paint', X, s['y1'] + .15, Z, q * .7, q * .7, q * .7, 7, 4, .1, cell=4, tint=R.uniform(.9, 1.1)); [card('leaves', X + math.cos(a) * q * .7, s['y1'] + .02, Z + math.sin(a) * q * .7, q * 1.7, q * 1.5, a + 1.57, lean=.7, sway=(0, .15), tint=1.25) for a in R.random() * 2 + np.arange(4) * 1.57]
    elif crop == 'pumpkin': [pumpkin(X, s['y1'], Z, q) if False else None for X, Z, q in ()]
    elif crop == 'jungle':
        for _ in range(int(A * 3.2)): k = R.random(); h = {1.: 1.5}.get(k, R.uniform(1.0, 1.7)); X, Z = s['x'] + R.uniform(-1, 1) * (s['hx'] - .1), s['z'] + R.uniform(-1, 1) * (s['hz'] - .1); card('jungle' if k < .65 else 'fern', X, s['y1'] - .05, Z, h * 1.05, h, R.random() * 3.14, lean=R.normal(0, .15), sway=(0, .25), tint=R.uniform(.85, 1.2))
def pumpkin(x, y, z, q, sq=.75):
    a, b = np.meshgrid(np.linspace(0, 2 * math.pi, 13), np.linspace(-math.pi / 2, math.pi / 2, 6), indexing='ij'); rr = np.cos(b) * (1 - .13 * (np.arange(13)[:, None] % 2)); P = np.stack([rr * np.cos(a) * q, (np.sin(b) * sq + sq * .9) * q, rr * np.sin(a) * q], -1).reshape(-1, 3); uv = (np.stack([a.ravel() / 6.2832, b.ravel() / math.pi + .5], -1) * .8 + .1 + [1, 3]) / 4; W.raw('paint', P + [x, y, z], uv, gridf(12, 5), tint=R.uniform(.9, 1.1)); tube('bark', [(x, y + q * 1.2, z), (x + q * .1, y + q * 1.75, z + q * .12), (x + q * .35, y + q * 1.95, z)], [q * .13, q * .09, q * .08], 5)
for s in S('bed'):
    if s.get('crop') == 'pumpkin': [pumpkin(s['x'] + u, s['y1'], s['z'] + v, q) for u, v, q in ((-1.8, .2, .42), (-.7, -.3, .3), (.2, .25, .5), (1.2, -.2, .34), (1.9, .3, .4))]; [tuft('leaves', s['x'] + R.uniform(-2, 2), s['y1'], s['z'] + R.uniform(-.6, .6), .6, sway=(0, .2)) for _ in range(9)]
for s in S('coldframe'): B('planks', s, sub=.8, uvr=True); quad('glass', (s['x'] - s['hx'], .74, s['z'] + s['hz']), (s['x'] + s['hx'], .74, s['z'] + s['hz']), (s['x'] + s['hx'], .82, s['z'] - s['hz']), (s['x'] - s['hx'], .82, s['z'] - s['hz']), (0, 0, 2, 1))
def crate(s):
    x, z, hx, hz, y0, y1 = (s[k] for k in ('x', 'z', 'hx', 'hz', 'y0', 'y1')); r = s.get('r', 0) + R.normal(0, .03); box('planks', x, z, hx - .04, hz - .04, y0, y1 - .03, r, sub=.7, sc=1.3); H = y1 - y0
    for a in (y0 + .06, y1 - .08): box('planks', x, z, hx, hz, a - .05, a + .06, r, sub=.8, sc=1.7, uvr=True, tint=1.25, bottom=True)
for s in S('crate'): crate(s)
def barrel(x, y, z, q, h): lathe('planks', x, y, z, [(q * .8, 0), (q * .96, h * .25), (q, h * .5), (q * .96, h * .75), (q * .8, h), (q * .7, h * .96), (0, h * .96)], 10, sc=.9); [lathe('iron', x, y + h * k, z, [(q * w, 0), (q * w * 1.02, h * .07)], 10) for k, w in ((.16, .95), (.74, .98))]
for s in S('barrel'): barrel(s['x'], s['y0'], s['z'], s['rad'], s['y1'] - s['y0'])
for s in S('small'):
    if not s.get('hidden'): cyl('plain', s['x'], s['z'], s['rad'], s['y0'], s['y1'])
for s in S('yew'):
    x, z = s['x'], s['z']; lathe('yew', x, 0, z, [(.75, 0), (.98, .35), (.92, .9), (.72, 1.6), (.48, 2.2), (.18, 2.75), (0, 2.95)], 10, tint=1.15); blob('yew', x, 3.1, z, .24, .24, .24, 7, 5, .05, tint=1.25)
for s in S('urnbase'): x, z = s['x'], s['z']; lathe('blocks', x, 0, z, [(.98, 0), (.98, .8), (.9, .86), (.9, 1.0), (0, 1.0)], 8, sc=1.6)
def urn(x, y, z, k=1., plants='flowers'): lathe('plain', x, y, z, [(.26 * k, 0), (.26 * k, .07 * k), (.1 * k, .15 * k), (.14 * k, .24 * k), (.34 * k, .42 * k), (.38 * k, .62 * k), (.32 * k, .7 * k), (.44 * k, .78 * k), (.36 * k, .78 * k), (0, .74 * k)], 10, sc=1.0, tint=1.1); [tuft(plants, x + R.normal(0, .08) * k, y + .7 * k, z + R.normal(0, .08) * k, R.uniform(.6, .8) * k) for _ in range(3)]
for s in S('basin'): x, z, q = s['x'], s['z'], s['rad']; lathe('trim', x, 0, z, [(q, 0), (q, .42), (q + .08, .45), (q + .08, .56), (q - .3, .56), (q - .32, .3)], 20, sc=1.1); lathe('water', x, .42, z, [(q - .3, 0), (q * .5, 0), (0, 0)], 20)
for s in S('fountain'): # three stone tiers held up by fat carved fish
    x, z = s['x'], s['z']; lathe('plain', x, .3, z, [(.62, 0), (.5, .3), (.3, .5), (.24, .9), (.3, 1.05), (1.25, 1.25), (1.32, 1.36), (1.2, 1.36), (.3, 1.2)], 12, tint=1.12); lathe('water', x, 1.58, z, [(1.2, 0), (0, 0)], 12); lathe('plain', x, 1.5, z, [(.2, 0), (.14, .45), (.2, .58), (.66, .72), (.7, .8), (.6, .8), (.15, .7)], 10, tint=1.12); lathe('water', x, 2.24, z, [(.6, 0), (0, 0)], 10); lathe('plain', x, 2.2, z, [(.1, 0), (.09, .3), (.2, .42), (.2, .55), (0, .75)], 8, tint=1.15)
    for i in range(4): a = i * math.pi / 2 + .4; c, q = math.cos(a), math.sin(a); tube('plain', [(x + c * .95, .5, z + q * .95), (x + c * 1.0, .85, z + q * 1.0), (x + c * .72, 1.15, z + q * .72), (x + c * .85, 1.45, z + q * .85)], [.2, .26, .14, .05], 7, tint=1.15); blob('paint', x + c * 1.2, .82, z + q * 1.2, .05, .06, .05, 5, 4, 0, cell=15); card('plain', x + c * .92, 1.35, z + q * .92, .4, .35, a, sway=(0, 0))
    for k, (rr, y0, y1) in enumerate(((1.28, 1.62, .45), (.68, 2.26, 1.62))): lathe('spray', x, 0, z, [(rr + .32, y1), (rr + .2, y0 * .72 + y1 * .28), (rr, y0)], 14, sc=1.2)
for s in S('rock'):
    def f(p, H, s=s): q = p.copy(); w = wob((s['x'] + p[:, 0]) * 1.3, p[:, 1] * 1.4, (s['z'] + p[:, 2]) * 1.3, 2); q[:, 0] += w * .2; q[:, 2] += wob((s['x'] + p[:, 0]) * 1.3, p[:, 1] * 1.7, (s['z'] + p[:, 2]) * 1.3, 7) * .18; q[:, 1] += np.where(p[:, 1] > H[1] - .05, w * .35, 0); return q
    B('plain', s, sub=.45, shape=f, sc=1.5, bottom=s['y0'] > 1); [tuft('ivy', s['x'] + R.uniform(-1, 1) * s['hx'], s['y1'] - .8, s['z'] + s['hz'] + .1, 1.1, sway=(.1, 0)) for _ in range(2) if s['y0'] < 1]
[tuft('fern', x, 0, z, .8, sway=(0, .3)) for x, z in ((28.2, -5.6), (28.1, .4), (31.6, -4.1), (29.0, .5))]
for s in S('kerb'): B('rubble', s, sub=.9, sc=2.2, tint=.95)
for s in S('glass'):
    al = s['hx'] > s['hz']; L = (s['hx'] if al else s['hz']) * 2; n = max(1, round(L / 1.05)); y0, y1 = s['y0'], s['y1']; X, Z = s['x'], s['z']; e = np.array([1, 0, 0]) if al else np.array([0, 0, 1]); o = np.array([X, 0, Z]) - e * L / 2
    quad('glass', o + [0, y0, 0], o + e * L + [0, y0, 0], o + e * L + [0, y1, 0], o + [0, y1, 0], (0, 0, n, max(1, round((y1 - y0) / 1.05))))
    for y in (y0, y1): box('paint', X, Z, s['hx'] if al else .05, .05 if al else s['hz'], y - .04, y + .04, sub=1.4, cell=4, tint=.75, bottom=True)
    for u in np.linspace(0, 1, int(L // 2.2) + 2): p = o + e * L * u; box('paint', p[0], p[2], .05, .05, y0, y1, sub=1.4, cell=4, tint=.75)
gx0, gx1, gz0, gz1 = 13.5, 25, 10, 22.6; mx = (gx0 + gx1) / 2; prof = [(0, 2.7), (.9, 3.6), (2.6, 4.45), (5.75, 4.9)] # curved conservatory roof
for sd in (-1, 1):
    for (a, ya), (b, yb) in zip(prof, prof[1:]):
        xa, xb = (gx0 + a, gx0 + b) if sd < 0 else (gx1 - a, gx1 - b); n = 12; quad('glass', (xa, ya, gz0), (xa, ya, gz1), (xb, yb, gz1), (xb, yb, gz0), (0, 0, n, max(1, round(math.hypot(b - a, yb - ya)))))
    for z in np.linspace(gz0, gz1, 6): tube('paint', [((gx0 + a) if sd < 0 else (gx1 - a), y, z) for a, y in prof], .06, 4, cell=4, tint=.75)
for z in (gz0, gz1): P = [(gx0 + a, y, z) for a, y in prof] + [(gx1 - a, y, z) for a, y in prof[::-1][1:]] + [(mx, 2.7, z)]; k = len(P) - 1; W.raw('glass', P, [((p[0] - gx0) / 1.05, p[1] / 1.05) for p in P], [[k, i, i + 1] for i in range(k - 1)])
tube('paint', [(mx, 4.95, gz0 - .1), (mx, 4.95, gz1 + .1)], .09, 5, cell=4, tint=.8); [lathe('bronze', mx, 4.9, z, [(.06, 0), (.05, .4), (.14, .5), (0, .8)], 6) for z in (gz0, gz1)]
for s in S('table'):
    B('planks', s, sub=.7, bottom=True, uvr=True); [box('planks', s['x'] + a * (s['hx'] - .08), s['z'] + b * (s['hz'] - .08), .05, .05, 0, .82, sub=1) for a in (-1, 1) for b in (-1, 1)]
    for i in range(5): u, v = s['x'] + R.uniform(-.8, .8) * s['hx'], s['z'] + (i / 4 * 1.6 - .8) * s['hz']; lathe('paint', u, .92, v, [(.09, 0), (.13, .2), (.15, .2), (.15, .25), (.11, .25), (0, .22)], 7, cell=1, tint=R.uniform(.7, .9)); R.random() < .8 and tuft('fern' if i % 2 else 'flowers', u, 1.12, v, .45, sway=(0, .1))
for s in S('pot'): x, z, q, h = s['x'], s['z'], s['rad'], s['y1']; lathe('paint', x, 0, z, [(q * .65, 0), (q * .9, h * .75), (q, h * .78), (q, h), (q * .82, h), (0, h * .92)], 9, cell=1, tint=.78); cyl('bark', x, z, .05, h * .9, h + .7, n=5, cap=False); blob('canopy', x, h + 1.0, z, .55, .5, .55, 8, 5, .1); [tuft('appleleaves', x + R.normal(0, .3), h + .75 + R.uniform(0, .4), z + R.normal(0, .3), .7, sway=(.1, .3)) for _ in range(5)]
def tree(x, z, trunk, H, crown, k, leafm='canopy', cardm='appleleaves', dens=26, tint=1.):
    lean = (.12 * math.sin(k), .12 * math.cos(k * 1.7)); top = (x + lean[0] * H, H, z + lean[1] * H); lathe('bark', x, 0, z, [(trunk * 1.75, -.05), (trunk * 1.2, .25), (trunk, .7), (trunk * .85, H * .6), (trunk * .95, H)], 8, tilt=lean)
    for i, (a, el, L, rr) in enumerate(crown): e = (top[0] + math.cos(a) * L, H + el, top[2] + math.sin(a) * L); tube('bark', [(top[0], H - .25, top[2]), (top[0] + math.cos(a) * L * .5, H + el * .35, top[2] + math.sin(a) * L * .5), e], [trunk * .75, trunk * .5, trunk * .3], 5); blob(leafm, e[0], e[1] + rr * .2, e[2], rr, rr * .78, rr, 9, 6, .14, k + i, tint=tint * R.uniform(.92, 1.08), sway=.12); [card(cardm, e[0] + math.cos(b) * math.cos(c) * rr * .97, e[1] + rr * .2 + math.sin(c) * rr * .78, e[2] + math.sin(b) * math.cos(c) * rr * .97, *(2 * [R.uniform(.6, .95)]), b + 1.57 + R.normal(0, .4), lean=R.normal(0, .3), sway=(.2, .5), tint=tint * R.uniform(.95, 1.25), centre=True) for b, c in zip(R.random(dens) * 6.28, R.normal(.1, .55, dens))]
for p in G['props']:
    n, x, z, y, r, s = p['p'], p['x'], p['z'], p['y'], p['r'] * D, p['s']; c, q = math.cos(r), math.sin(r); L = lambda a, b: (x + a * c - b * q, z + a * q + b * c)
    if n == 'appletree': tree(x, z, .27 * s, 1.75 * s, [(r + i * 2.1, .75 * s + .3 * (i % 2), .85 * s, 1.0 * s) for i in range(3)] + [(r, 1.55 * s, .1, .95 * s)], r)
    elif n == 'oak': # crooked grandfather of the garden, with a sleepy knot for a face
        tree(x, z, .95, 3.2, [(i * 1.05 + .3, 1.4 + .6 * (i % 2), 2.9, 1.9) for i in range(6)] + [(1, 3.4, .5, 2.3), (4, 2.7, 1.6, 1.8)], 1.3, 'hedge', 'leaves', 30, .95); [tube('bark', [(x + math.cos(a) * .8, .55, z + math.sin(a) * .8), (x + math.cos(a) * 1.5, .22, z + math.sin(a) * 1.5), (x + math.cos(a + .2) * 2.4, -.08, z + math.sin(a + .2) * 2.4)], [.38, .24, .08], 6) for a in np.arange(7) * .9 + .2]; tube('bark', [(x - .6, 2.9, z - .2), (x - 2.0, 3.7, z - .5), (x - 3.6, 3.75, z - .5)], [.35, .24, .12], 6)
    elif n == 'swing': S0 = dict(P=(x, 3.7, z)); m = Mesh(); [tube('straw', [(a, 0, 0), (a, -3.05, 0)], .018, 3, out=m) for a in (-.32, .32)]; box('planks', 0, 0, .42, .15, -3.1, -3.04, out=m, bottom=True, uvr=True); DYN['swing'] = (m, S0['P'], 0)
    elif n == 'frenchwindow': quad('windows', (x - .85, 2.72, z + .03), (x + .85, 2.72, z + .03), (x + .85, 5.0, z + .03), (x - .85, 5.0, z + .03), (.5, 0, 1, .5), glow=.92); box('trim', x, z, 1.05, .14, 4.98, 5.25, bottom=True); [box('trim', x + e, z, .12, .1, 2.7, 5.0, sub=.8) for e in (-.95, .95)]
    elif n == 'greaturn': urn(x, y, z, 1.7)
    elif n == 'urn': urn(x, y, z, 1.)
    elif n == 'bench': a = r; box('planks', x, z, .8, .24, y + .42, y + .48, a, bottom=True, uvr=True); [box('plain', *L(u, 0), .1, .2, y, y + .42, a) for u in (-.6, .6)]; box('planks', *L(0, -.24), .8, .035, y + .6, y + .95, a, bottom=True, uvr=True); [box('iron', *L(u, -.22), .03, .03, y + .4, y + .95, a) for u in (-.6, .6)]
    elif n == 'clock': box('planks', x, z, .28, .2, 0, 1.9, sub=.6, sc=1.1); box('planks', x, z, .36, .26, 1.9, 2.0, bottom=True); lathe('paint', x, 0, z, [(0, 0)], 3) if False else None; blob('paint', x, 1.6, z + .19, .2, .2, .04, 10, 4, 0, cell=7, glow=.55); quad('windows', (x - .14, .5, z + .21), (x + .14, .5, z + .21), (x + .14, 1.2, z + .21), (x - .14, 1.2, z + .21), (.02, .02, .2, .4))
    elif n == 'coats': [tube('paint', [(x + u, 1.75, z), (x + u, 1.4, z + .12), (x + u * 1.02, .75, z + .16)], [.08, .17, .24], 7, cell=k) for u, k in ((-.45, 5), (.05, 0), (.5, 12))]; box('planks', x, z - .02, .8, .05, 1.75, 1.85, uvr=True)
    elif n == 'stoneowl' : lathe('plain', x, 0, z, [(.45, 0), (.45, .3), (.35, .36)], 8); blob('plain', x, .85, z, .36, .52, .34, 9, 7, .03); [lathe('plain', *(L(e, .2)[0], 1.1, L(e, .2)[1]), [(.0, 0), (.11, .0), (.0, .22)], 6) for e in (-.18, .18)]; [blob('paint', L(e, .31)[0], 1.0, L(e, .31)[1], .09, .09, .05, 7, 4, 0, cell=10, r=r) for e in (-.13, .13)]
    elif n == 'sundial': lathe('plain', x, 0, z, [(.34, 0), (.34, .12), (.16, .24), (.2, .7), (.38, .9), (.38, 1.0), (0, 1.0)], 9); W.raw('bronze', [(x - .25, 1.0, z), (x + .25, 1.0, z), (x + .22, 1.32, z), (x, 1.0, z + .02)], [[0, 0], [.3, 0], [.3, .3], [0, 0]], [[0, 1, 2], [2, 1, 0]], solidfix=False)
    elif n == 'beanpoles': [tube('bark', [(x + math.cos(a) * .8, 0, z + math.sin(a) * .8), (x - math.cos(a) * .08, 2.6, z - math.sin(a) * .08)], .03, 4) for a in np.arange(6) * 1.047]
    elif n == 'scarecrow': # stands exactly as tall as somebody you might be looking for
        tube('bark', [(x, 0, z), (x + .04, 1.05, z)], .05, 5); a, b = L(-.62, 0), L(.62, 0); tube('bark', [(a[0], .98, a[1]), (b[0], .9, b[1])], .035, 4); lathe('paint', x, .48, z, [(.27, 0), (.24, .3), (.17, .52), (.08, .56)], 7, cell=0 if z < 0 else 5, tint=.75, rot=r); [tube('paint', [(x, .95, z), (e[0] * .8 + x * .2, .93, e[1] * .8 + z * .2)], [.13, .09], 6, cell=0 if z < 0 else 5, tint=.75) for e in (a, b)]; [tuft('blades', e[0], .82, e[1], .3, tint=(1.3, 1.1, .7), sway=(0, .2)) for e in (a, b)]; blob('straw', x, 1.24, z, .27, .27, .26, 8, 6, .05); lathe('straw', x, 1.38, z, [(.5, -.03), (.46, 0), (.23, .06), (.2, .22), (.0, .36)], 9, tint=.8, tilt=(.1, .05)); [blob('paint', L(e, .24)[0], 1.27, L(e, .24)[1], .05, .06, .04, 5, 4, 0, cell=15) for e in (-.1, .1)]
    elif n == 'haycart': box('planks', x, z, 1.5, .8, .82, .95, bottom=True, uvr=True, sub=.6); [box('planks', x, z + e, 1.5, .04, .95, 1.4, bottom=True, uvr=True, sub=.7) for e in (-.8, .8)]; blob('straw', x, 1.35, z, 1.45, .8, .85, 12, 7, .12); [tuft('blades', x + R.normal(0, .7), 1.8, z + R.normal(0, .35), .6, tint=(1.35, 1.1, .6), sway=(0, .2)) for _ in range(9)]; [(tube('planks', [(x + e + math.cos(t) * .5, .5 + math.sin(t) * .5, z + g) for t in np.linspace(0, 6.283, 13)], .05, 4), [tube('planks', [(x + e, .5, z + g), (x + e + math.cos(t) * .47, .5 + math.sin(t) * .47, z + g)], .03, 3) for t in np.arange(6) * 1.047]) for e in (-.75, .75) for g in (-.92, .92)]; [tube('planks', [(x + 1.4, .9, z + e), (x + 2.7, .25, z + e * .9)], .05, 4) for e in (-.45, .45)]
    elif n == 'beehive': lathe('straw', x, .3, z, [(.42, 0), (.45, .12), (.4, .28), (.42, .3), (.33, .46), (.34, .48), (.2, .62), (0, .7)], 9, tint=1.1); box('planks', x, z, .42, .42, .2, .3, bottom=True); [box('planks', x + a, z + b, .04, .04, 0, .2) for a in (-.3, .3) for b in (-.3, .3)]; blob('paint', x + .4, .42, z, .07, .08, .1, 5, 4, 0, cell=15)
    elif n == 'pumpkins': [pumpkin(x + a, 0, z + b, k) for a, b, k in ((0, 0, .5), (.9, .4, .34), (-.7, .6, .4), (.5, -.7, .28), (1.6, -.2, .44))]
    elif n == 'barrow': box('planks', x, z, .5, .34, .38, .72, r, taper=-.25, bottom=True, sub=.5); [tube('planks', [(*[L(-.9, e)[0]], .5, L(-.9, e)[1]), (L(.7, e * .5)[0], .28, L(.7, e * .5)[1])], .035, 4) for e in (-.3, .3)]; tube('planks', [(L(.72 + math.cos(t) * .24, 0)[0], .26 + math.sin(t) * .24, L(.72 + math.cos(t) * .24, 0)[1]) for t in np.linspace(0, 6.283, 9)], .05, 4); tuft('flowers', x, .65, z, .7)
    elif n == 'shedroof': shed = (x, z)
    elif n == 'tools': [tube('bark', [(x + u, .05, z + .16), (x + u + .1, 1.6, z + .1)], .025, 4) for u in (0, .35, .6)]; box('iron', x, z + .16, .12, .02, 0, .32, bottom=True); box('iron', x + .7, z + .1, .2, .03, 1.5, 1.6, bottom=True)
    elif n == 'topiaryhare': b = lambda a, y, d, *s, k=0: blob('yew', L(a, d)[0], y, L(a, d)[1], *s, 9, 6, .07, k, tint=1.3, r=r); b(0, .55, 0, .72, .62, .95); b(0, 1.25, .42, .5, .55, .5, k=1); b(0, 1.85, .62, .36, .36, .42, k=2); b(0, .45, -.95, .25, .25, .25, k=3); [tube('yew', [(L(e, .5)[0], 2.1, L(e, .5)[1]), (L(e * 1.4, .3)[0], 2.65, L(e * 1.4, .3)[1]), (L(e * 1.9, .05)[0], 3.1, L(e * 1.9, .05)[1])], [.1, .17, .04], 6, tint=1.35) for e in (-.17, .17)]; [b(e, .22, .7, .2, .2, .34, k=4) for e in (-.35, .35)]
    elif n == 'topiarysnail': b = lambda a, y, d, *s, k=0: blob('yew', L(a, d)[0], y, L(a, d)[1], *s, 10, 7, .05, k, tint=1.3, r=r); b(0, .28, .1, .5, .3, 1.25); b(0, 1.0, -.2, .5, .85, .85, k=1); b(0, .75, 1.05, .28, .55, .28, k=2); [tube('yew', [(L(e, 1.1)[0], 1.2, L(e, 1.1)[1]), (L(e * 2, 1.3)[0], 1.65, L(e * 2, 1.3)[1])], [.05, .06], 5, tint=1.4) for e in (-.12, .12)]; tube('hedge', [(L(.5, 0)[0] + 0, 1.0 + math.sin(t) * .62 * (1 - t / 14), L(.5, -.2 + math.cos(t) * .62 * (1 - t / 14))[1]) for t in np.linspace(0, 11, 26)], .07, 5, tint=1.3)
    elif n == 'pergola':
        xs = [16 + i * 2.9 for i in range(6)]; [box('planks', x, e, 8.0, .09, 2.6, 2.8, bottom=True, uvr=True, sub=1.2) for e in (-21.6, -25.4)]; [box('planks', u, z, .06, 2.35, 2.8, 2.94, bottom=True, sub=1.2) for u in np.arange(15.6, 31.4, .95)]
        for _ in range(66): u, v = R.uniform(15.4, 31.2), R.choice([-21.6, -25.4, -23.5]) + R.normal(0, .35); card('wisteria', u, 1.95 + R.uniform(-.1, .5), v, R.uniform(1.1, 1.6), 1.05, R.normal(0, .5) + (1.57 if R.random() < .3 else 0), sway=(.6, 0), tint=R.uniform(.9, 1.2))
        for _ in range(60): card('leaves', R.uniform(15.4, 31.2), 2.95 + R.uniform(0, .15), -23.5 + R.uniform(-2.4, 2.4), 1.1, 1.0, R.random() * 3.14, lean=1.2, sway=(.1, .2), tint=1.05)
    elif n == 'grottoface': blob('plain', x, 1.35, z, .35, .75, .8, 10, 8, .06, tint=1.15); [blob('plain', x - .28, 1.6, z + e, .14, .17, .2, 7, 5, 0, tint=1.2) for e in (-.3, .3)]; blob('paint', x - .34, 1.05, z, .1, .14, .28, 8, 5, 0, cell=15); blob('plain', x - .38, 1.35, z, .13, .2, .13, 6, 5, 0, tint=1.2); lathe('water', x - .6, .06, z, [(.75, 0), (0, 0)], 10)
sx, sz = shed; x0, x1, z0, z1 = -5.5, 1.3, 18.3, 25.3 # shed: sagging tiled gable, ridge north-south
for s in S('plank'): B('planks', s, sub=.7, bottom=s['y0'] > 0)
for sd in (-1, 1):
    n, m = 4, 6; u, v = np.meshgrid(np.linspace(0, 1, n + 1), np.linspace(0, 1, m + 1), indexing='ij'); u, v = u.ravel(), v.ravel(); P = np.stack([sx + sd * (3.95 * (1 - u)), 2.42 + 2.0 * u**.9 - .2 * np.sin(v * math.pi) * u - .07 * np.sin(u * math.pi), z0 - .5 + v * 8], -1); f = gridf(n, m); f = f if sd > 0 else f[:, ::-1]; f = f[:, ::-1]; W.raw('rooftile', P, np.stack([v * 8, u * 4.3], -1) / 2.2, f, solidfix=False); W.raw('planks', P - [0, .07, 0], np.stack([u * 4, v * 8], -1) / 1.7, f[:, ::-1], solidfix=False)
for z in (z0 + .1, z1 - .1):
    for fl in (0, 1): W.raw('planks', [(x0, 2.5, z), (x1, 2.5, z), (sx + 1.6, 3.55, z), (sx, 4.3, z), (sx - 1.6, 3.55, z)], [(a / 1.7, b / 1.7) for a, b in ((x0, 2.5), (x1, 2.5), (sx + 1.6, 3.55), (sx, 4.3), (sx - 1.6, 3.55))], [[0, 1, 2], [0, 2, 3], [0, 3, 4]] if fl == 0 else [[2, 1, 0], [3, 2, 0], [4, 3, 0]], solidfix=False)
cyl('rubble', -4.4, 23.6, .3, 3.0, 5.2, .26, n=6); lathe('iron', -2.1, 4.3, 18.0, [(.02, 0), (.02, .9)], 4); W.raw('iron', [(-2.5, 5.0, 18), (-1.7, 5.0, 18), (-1.5, 5.35, 18), (-2.0, 5.15, 18), (-2.35, 5.45, 18)], np.zeros((5, 2)), [[0, 1, 3], [1, 2, 3], [0, 3, 4], [3, 1, 0], [3, 2, 1], [4, 3, 0]], solidfix=False)
for s in S('shelf'):
    B('planks', s, sub=.5, sc=1.1)
    for y in (.35, .85, 1.35):
        for i in range(7): k = [0, 1, 2, 5, 6, 7, 12][int(R.integers(7))]; lathe('paint', s['x'] + s['hx'] + .06, y, s['z'] - s['hz'] + .25 + i * .42, [(.07, 0), (.09, .08), (.07, .16), (.05, .2), (0, .2)], 6, cell=k, tint=.85)
for s in S('woodpile'):
    al = s['hx'] > s['hz']; L_, q = (s['hz'], .16) if al else (s['hx'], .16); W_ = s['hx'] if al else s['hz']; box('soil', s['x'], s['z'], s['hx'] - .12, s['hz'] - .12, 0, s['y1'] - .1, tint=.5, sub=1)
    for j in range(int(s['y1'] / .28)):
        for i in range(int(W_ * 2 / .31)): u = -W_ + .16 + i * .31 + (j % 2) * .12; rr = R.uniform(.13, .165); e = L_ + R.uniform(-.05, .05); a, b = ((s['x'] + u, .14 + j * .27, s['z'] - e), (s['x'] + u, .14 + j * .27, s['z'] + e)) if al else ((s['x'] - e, .14 + j * .27, s['z'] + u), (s['x'] + e, .14 + j * .27, s['z'] + u)); tube('bark', [a, b], rr, 6); [blob('paint', *(c_ if al else c_), *((rr * .9, rr * .9, .02) if al else (.02, rr * .9, rr * .9)), 6, 4, 0, cell=12, tint=1.2) for c_ in (a, b)]
for s in S('henhouse'): x, z = s['x'], s['z']; lathe('planks', x, .25, z, [(.9, 0), (.95, .3), (.92, 1.05)], 8, sc=1.1); lathe('straw', x, 1.2, z, [(1.2, 0), (.8, .5), (.3, 1.0), (0, 1.1)], 9, tint=.9); blob('paint', x - .9, .7, z - .1, .06, .25, .2, 7, 5, 0, cell=15); [box('planks', x + a, z + b, .06, .06, 0, .3) for a in (-.6, .6) for b in (-.6, .6)]; quad('planks', (x - 1.75, 0, z - .28), (x - 1.75, 0, z + .08), (x - .92, .48, z + .08), (x - .92, .48, z - .28), (0, 0, .3, .8))
for s in S('trellis'): # one leafy panel per side
    al = s['hx'] > s['hz']; e = np.array([s['hx'], 0, 0]) if al else np.array([0, 0, s['hz']]); o = np.array([s['x'], 0, s['z']]); n = np.array([0, 0, .1]) if al else np.array([.1, 0, 0]); L_ = 2 * max(s['hx'], s['hz']); [quad('trellis', o - e + k * n + [0, s['y0'], 0], o + e + k * n + [0, s['y0'], 0], o + e + k * n + [0, s['y1'], 0], o - e + k * n + [0, s['y1'], 0], (0, 0, L_ / 1.2, 1.1), sub=2) for k in (-1, 0, 1)]
for b in G['bushes']:
    x, z, q, h, k = b['x'], b['z'], b['r'], b['h'], b.get('k', 'leaf')
    if k == 'leaf': blob('hedge', x, h * .42, z, q * .82, h * .55, q * .82, 10, 6, .14, x, tint=1.05, sway=.1, cut=-h * .42); [card('leaves', x + math.cos(a) * math.cos(c) * q * .9, h * .42 + math.sin(c) * h * .55, z + math.sin(a) * math.cos(c) * q * .9, *(2 * [R.uniform(.55, .85)]), a + 1.57 + R.normal(0, .4), lean=R.normal(0, .3), sway=(.1, .5), tint=R.uniform(.95, 1.3), centre=True) for a, c in zip(R.random(26) * 6.28, R.uniform(-.4, 1.3, 26))]
    elif k == 'fern': [card('fern' if i % 3 else 'jungle', x + R.normal(0, q * .4), -.03, z + R.normal(0, q * .4), h * 1.05, h * R.uniform(.8, 1.05), R.random() * 3.14, sway=(0, .3), tint=R.uniform(.9, 1.2)) for i in range(13)]
    elif k == 'beans': [card('leaves', x + math.cos(a) * (.8 - t * .3), t, z + math.sin(a) * (.8 - t * .3), .85, .85, a + 1.57 + R.normal(0, .3), sway=(.1, .3), tint=1.2, centre=True) for a in np.arange(9) * .7 for t in (.35, .95, 1.55, 2.1)]
    else: [card('blades', x + math.cos(a) * d * q, -.03, z + math.sin(a) * d * q, .95, h * R.uniform(.85, 1.15), R.random() * 3.14, lean=R.normal(0, .12), sway=(0, .7), tint=R.uniform(.9, 1.2)) for a, d in zip(R.random(40) * 6.28, np.sqrt(R.random(40)))]
# loose grass, ferns and flowers wherever the lawn meets something
def onpath(x, z): return any((('rad' in p and math.hypot(x - p['x'], z - p['z']) < p['rad']) or ('rad' not in p and p['x0'] < x < p['x1'] and p['z0'] < z < p['z1'])) and p['mat'] in ('stone', 'gravel') for p in G['paint'])
def inside(x, z, m=0.): return any(s['y0'] < .3 and abs((x - s['x']) * math.cos(s['r']) + (z - s['z']) * math.sin(s['r'])) < s['hx'] + m and abs(-(x - s['x']) * math.sin(s['r']) + (z - s['z']) * math.cos(s['r'])) < s['hz'] + m if s['t'] == 'b' else s['y0'] < .3 and math.hypot(x - s['x'], z - s['z']) < s['rad'] + m for s in G['solids'] if s['y1'] > 0)
nt = 0
while nt < 620:
    x, z = R.uniform(-31.8, 31.8), R.uniform(-26, 29.8)
    if inside(x, z) or (not inside(x, z, .4) and R.random() < .72) or (onpath(x, z) and R.random() < .8) or (-5.5 < x < 1.3 and 18 < z < 25.3) or (13.5 < x < 25 and 10 < z < 22.6) or any(h['x0'] - .2 < x < h['x1'] + .2 and h['z0'] - .2 < z < h['z1'] + .2 for h in G['holes']): continue
    k = R.random(); s = R.uniform(.35, .65); tuft('blades' if k < .68 else 'fern' if k < .8 else 'flowers', x, -.03, z, s, sway=(0, .5), tint=R.uniform(.85, 1.15)); nt += 1
# ---- the house, the wider world -----------------------------------------------
HZ = -26.5
box('trim', 0, HZ + .04, 20.2, .14, 2.86, 3.08, sub=1.4, bottom=True) if False else None
for (a, b) in ((-20, -9), (9, 20)): box('trim', (a + b) / 2, HZ + .04, (b - a) / 2, .14, 5.7, 5.95, sub=1.4, bottom=True)
box('trim', 0, HZ + .1, 20.4, .25, 9.3, 9.7, sub=1.4, bottom=True)
i = 0
for y, xs, w, h in ((6.3, np.arange(-18, 19, 3.6), .75, 2.0), (3.4, (-18, -14.4, -11, 11, 14.4, 18), .75, 1.7), (.8, (-18, -15.6, 16, 18.6), .7, 1.5)):
    for x in xs:
        i += 1; k = 'cat' if (y > 6 and abs(x - 10.8) < .1) else 'dark' if h2(x, y, 3) < .42 else 'lit'; u, v = dict(lit=(0, .5), cat=(.5, .5), dark=(0, 0))[k]; quad('windows', (x - w, y, HZ + .04), (x + w, y, HZ + .04), (x + w, y + h, HZ + .04), (x - w, y + h, HZ + .04), (u, v, u + .5, v + .5), glow=.88 if k != 'dark' else .3); box('trim', x, HZ + .02, w + .16, .14, y + h, y + h + .2, bottom=True); box('trim', x, HZ + .05, w + .2, .16, y - .16, y, bottom=True)
def gable(x0, x1, y0, y1, z0, z1, over=.5): # roof with its ridge along x
    zc = (z0 + z1) / 2; n = 10
    for sd in (-1, 1): u, v = np.meshgrid(np.linspace(0, 1, n + 1), np.linspace(0, 1, 4), indexing='ij'); u, v = u.ravel(), v.ravel(); P = np.stack([x0 - over + u * (x1 - x0 + 2 * over), y0 + (y1 - y0) * v**.85 - .25 * np.sin(u * math.pi * 2) * v * .6, zc + sd * ((z1 - z0) / 2 + over) * (1 - v)], -1); f = gridf(n, 3); f = f if sd < 0 else f[:, ::-1]; W.raw('rooftile', P, np.stack([u * (x1 - x0), v * 5.5], -1) / 2.2, f[:, ::-1] if False else f[:, ::-1], solidfix=False)
gable(-20, 20, 9.6, 14.2, -33, -26.2)
for x, lean in ((-13, .05), (-4.5, -.04), (9, .06), (16, -.05)): lathe('rubble', x, 11.5, -29.6, [(.75, 0), (.65, 3.2), (.85, 3.3), (.85, 3.7), (.5, 3.7)], 4, tilt=(lean, 0), rot=.785); [lathe('paint', x + .15 + e, 15.1, -29.6, [(.17, 0), (.14, .7), (.0, .7)], 6, cell=1, tint=.7) for e in (-.3, .3)]
for x, h in ((-20, 12.5), (20, 11.2)): # storybook towers
    lathe('blocks', x, 0, -28.2, [(2.3, 0), (2.1, 1)] + [(2.05, i) for i in np.arange(2, h, 1.6)] + [(2.35, h)], 12); lathe('rooftile', x, h - .1, -28.2, [(2.85, 0), (2.1, 1.5), (1.2, 3.4), (.45, 5.3), (0, 6.6)], 12, tilt=(.05 * np.sign(-x), .02)); lathe('trim', x, h - .4, -28.2, [(2.2, 0), (2.6, .2), (2.6, .45)], 12)
    for y in (4.2, 8.0): a = 1.2 if x < 0 else 1.94; c, s = math.cos(a), math.sin(a); X, Z = x + c * 2.14, -28.2 + s * 2.14; quad('windows', (X - s * -.55, y, Z - c * .55), (X + s * -.55, y, Z + c * .55), (X + s * -.55, y + 1.7, Z + c * .55), (X - s * -.55, y + 1.7, Z - c * .55), (0, .5, .5, 1), glow=.88)
box('planks', 0, -26.9, .75, .05, 0, .02) if False else None; lathe('trim', 0, 0, 0, [(0, 0), (.001, 0)], 3) if False else None
[box('trim', e, HZ + .06, .16, .12, 0, 2.15, sub=.6) for e in (-.92, .92)]; box('trim', 0, HZ + .06, 1.1, .15, 2.1, 2.35, bottom=True)
for i in range(58): # the woods beyond the wall
    a = i / 58 * 2 * math.pi + R.normal(0, .04); d = R.uniform(41, 52); x, z = math.cos(a) * d, math.sin(a) * d + 1
    if z < -30 and abs(x) < 26: continue
    h = R.uniform(5, 9.5); blob('yew', x, h * .62, z, R.uniform(3.2, 5), h * .6, R.uniform(3.2, 5), 8, 5, .16, i, sc=4.5, tint=.62); lathe('yew', x + 3, 0, z, [(2.2, .5), (1.6, h * .6), (.7, h * 1.15), (0, h * 1.5)], 7, sc=4.5, tint=.55) if i % 3 == 0 else None
cx, cz = 47, 30; box('rubble', cx, cz, 1.6, 1.6, 0, 11, sub=3, tint=.7); lathe('rooftile', cx, 11, cz, [(2.5, 0), (.9, 3.5), (0, 8)], 4, rot=.785, tint=.7); quad('windows', (cx - 1.62, 8, cz + .4), (cx - 1.62, 8, cz - .4), (cx - 1.62, 9.6, cz - .4), (cx - 1.62, 9.6, cz + .4), (0, .5, .5, 1), glow=.8)
# ---- underfoot ------------------------------------------------------------------
def steps(f, mat='blocks'):
    n = 10; al = f['ramp'] == 'x'; a0, a1 = (f['x0'], f['x1']) if al else (f['z0'], f['z1']); o0, o1 = (f['z0'], f['z1']) if al else (f['x0'], f['x1'])
    for i in range(n):
        u0, u1 = a0 + (a1 - a0) * i / n, a0 + (a1 - a0) * (i + 1) / n; y = f['ya'] + (f['yb'] - f['ya']) * (i + .5) / n + .07; lo = min(f['ya'], f['yb']) - .3; k = dict(sub=.75, tint=R.uniform(.92, 1.08)); box(mat, (u0 + u1) / 2, (o0 + o1) / 2, (u1 - u0) / 2, (o1 - o0) / 2, lo, y, **k) if al else box(mat, (o0 + o1) / 2, (u0 + u1) / 2, (o1 - o0) / 2, (u1 - u0) / 2, lo, y, **k)
def slabq(mat, x0, x1, z0, z1, y, up=True, sub=.7, tint=1.):
    nu, nv = max(1, int((x1 - x0) / sub)), max(1, int((z1 - z0) / sub)); u, v = np.meshgrid(np.linspace(x0, x1, nu + 1), np.linspace(z0, z1, nv + 1), indexing='ij'); P = np.stack([u.ravel(), np.full(u.size, y), v.ravel()], -1); f = gridf(nu, nv); W.raw(mat, P, np.stack([P[:, 0], P[:, 2]], -1) / SC[mat], f[:, ::-1] if up else f, solidfix=False, tint=tint)
for f in G['floors']:
    k = f.get('k')
    if k in ('stairs', 'tstairs'): steps(f)
    elif k == 'boards': [slabq('planks', a, b, c, d, .015) for a, b, c, d in ((-3.2, 1.1, 18.5, 25.1), (-5.3, -4.6, 18.5, 25.1), (-4.6, -3.2, 18.5, 21.2), (-4.6, -3.2, 24.2, 25.1))]
    elif k == 'rubble': [blob('plain', f['x0'] + R.uniform(-.1, 1.1), .1, z, R.uniform(.25, .5), R.uniform(.15, .28), R.uniform(.25, .4), 7, 5, .2, z) for z in np.arange(f['z0'], f['z1'], .3)]; box('rubble', 9, -5.2, .42, 1.2, 0, .3, sub=.5)
    elif k == 'tfloor': slabq('rubble', f['x0'], f['x1'], f['z0'], f['z1'], f['y'], tint=.95)
    elif f['mat'] == 'wood': slabq('planks', f['x0'], f['x1'], f['z0'], f['z1'], .015)
for s in S('tunnelwall'): B('rubble', s, sub=.7)
for t in G['tunnels']:
    seg = [(t['z0'], t['z1'])]
    for h in G['holes']:
        if abs(h['x0'] - t['x0']) < .01 and h['z1'] > t['z0'] and h['z0'] < t['z1']: seg = [(t['z0'], h['z0']), (h['z1'], t['z1'])]
    [box('rubble', (t['x0'] + t['x1']) / 2, (a + b) / 2, (t['x1'] - t['x0']) / 2, (b - a) / 2, -.35, -.03, sub=.7, bottom=True, tint=.9) for a, b in seg if b - a > .1]
# ---- things that move ------------------------------------------------------------
m = Mesh(); lathe('bronze', 0, 0, 0, [(.0, -.62), (.5, -.62), (.56, -.66), (.6, -.6), (.5, -.42), (.4, -.12), (.36, .16), (.26, .32), (.1, .4), (.1, .5), (0, .52)], 14, sc=1.15, out=m); blob('iron', 0, -.66, 0, .11, .12, .11, 7, 5, 0, out=m); tube('straw', [(0, -.7, 0), (.02, -1.05, 0), (0, -1.38, 0)], [.022, .022, .03], 4, out=m); blob('straw', 0, -1.42, 0, .06, .09, .06, 6, 4, 0, out=m); DYN['bell'] = (m, (bx, 2.72, bz), 0)
for i, d in enumerate(G['doors']):
    m = Mesh(); w, h = d['w'], d['h']; k = d['k']
    if k == 'irongate': quad('ironwork', (0, .05, 0), (w / 2, .05, 0), (w / 2, h, 0), (0, h, 0), out=m); quad('ironwork', (w / 2, .05, 0), (w, .05, 0), (w, h, 0), (w / 2, h, 0), out=m)
    elif k == 'glassdoor': quad('glass', (0, .05, 0), (w, .05, 0), (w, h, 0), (0, h, 0), (0, 0, 1, 2), out=m); [box('paint', a, 0, b, .05, c, e, cell=4, tint=.75, out=m, bottom=True) for a, b, c, e in ((.05, .05, 0, h), (w - .05, .05, 0, h), (w / 2, w / 2, 0, .3), (w / 2, w / 2, h - .1, h))]
    else: box('planks', w / 2, 0, w / 2, .05, .03, h, out=m, sub=.6, sc=1.3, bottom=True, tint=1.1); [box('iron', w / 2 - .1, 0, w / 2 - .12, .065, y, y + .08, out=m, bottom=True) for y in (.35, h - .5)]; blob('bronze', w - .16, h * .47, .09, .05, .05, .05, 6, 4, 0, out=m); blob('bronze', w - .16, h * .47, -.09, .05, .05, .05, 6, 4, 0, out=m)
    DYN['door' + str(i)] = (m, (d['x'], 0, d['z']), d['dir'] * D)
C = G['cage']; cr = C['rad']; m = None # the old aviary
bars = lambda a, out, y1=2.3: tube('iron', [(a[0], .1, a[1]), (a[0], y1, a[1])], .026, 4, out=out)
for i in range(42):
    a = i / 42 * 2 * math.pi; dg = i / 42 * 360; opening = any(abs(((dg - q + 540) % 360) - 180) < C['doorHalf'] - 1 for q in (90, 270))
    if not opening: bars((C['x'] + math.cos(a) * cr, C['z'] + math.sin(a) * cr), W)
    if i % 3 == 0: tube('iron', [(C['x'] + math.cos(a) * cr * f, 2.3 + g, C['z'] + math.sin(a) * cr * f) for f, g in ((1, 0), (1.03, .4), (.85, .95), (.45, 1.3), (.06, 1.42))], .028, 4)
for y, t in ((2.3, .055), (2.7, .035)): tube('iron', [(C['x'] + math.cos(a) * cr * (1.0 if y < 2.5 else 1.03), y, C['z'] + math.sin(a) * cr * (1.0 if y < 2.5 else 1.03)) for a in np.linspace(0, 2 * math.pi, 25)], t, 5)
lathe('plain', C['x'], 0, C['z'], [(cr + .16, 0), (cr + .16, .1), (cr + .06, .14), (cr - .2, .02), (0, .02)], 20, tint=1.1); lathe('bronze', C['x'], 3.65, C['z'], [(.05, 0), (.22, .12), (.05, .3), (.12, .42), (0, .8)], 8); tube('iron', [(C['x'], 3.6, C['z']), (C['x'], 2.75, C['z'])], .015, 3); tube('bronze', [(C['x'] + math.cos(t) * .3, 2.45 + math.sin(t) * .3, C['z']) for t in np.linspace(0, 6.283, 13)], .02, 4)
for j, q in enumerate((90, 270)):
    a0 = (q - C['doorHalf']) * D; hx, hz = C['x'] + math.cos(a0) * cr, C['z'] + math.sin(a0) * cr; m = Mesh()
    P = [(C['x'] + math.cos(a0 + t * 2 * C['doorHalf'] * D) * cr - hx, C['z'] + math.sin(a0 + t * 2 * C['doorHalf'] * D) * cr - hz) for t in np.linspace(0, 1, 7)]; [bars(p, m, 2.2) for p in P]; [tube('iron', [(p[0], y, p[1]) for p in P], .04, 4, out=m) for y in (.2, 1.2, 2.18)]; DYN['cagedoor' + str(j)] = (m, (hx, 0, hz), 0)
print('modelled', sum(d['n'] for d in W.m.values()), 'vertices,', sum(len(f) for d in W.m.values() for f in d['F']), 'triangles in', len(W.m), 'materials  %.1fs' % (time.time() - t0))

# ---- into Blender ------------------------------------------------------------------
import bpy
from mathutils import kdtree
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'
bl = lambda P: np.stack([P[:, 0], -P[:, 2], P[:, 1]], -1)
def mkmat(name, col=None, emit=None):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); o = nt.nodes.new('ShaderNodeOutputMaterial'); b = nt.nodes.new('ShaderNodeBsdfDiffuse'); b.inputs[0].default_value = (*(col or ALB.get(name, (.25, .25, .25))), 1); nt.links.new(b.outputs[0], o.inputs[0]); return m
def mkobj(name, mat, P, F, UV=None, bake=True):
    me = bpy.data.meshes.new(name); me.from_pydata(bl(P).tolist(), [], np.asarray(F).tolist()); me.polygons.foreach_set('use_smooth', np.ones(len(F), bool)); o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); me.materials.append(mat)
    if UV is not None: l = me.uv_layers.new(name='uv'); idx = np.zeros(len(me.loops), int); me.loops.foreach_get('vertex_index', idx); l.data.foreach_set('uv', np.asarray(UV)[idx].ravel())
    if bake: a = me.color_attributes.new('light', 'FLOAT_COLOR', 'POINT'); me.color_attributes.active_color = a
    return o
mats = {}; final = {}; bakeset = []
def cat(d): return {k: np.concatenate(d[k]) for k in ('P', 'UV', 'F', 'S', 'T', 'G')}
for k, d in W.m.items():
    e = cat(d); final[('', k)] = e
    if k in CARDS or k in ('glow', 'spray', 'windows'): continue
    mats[k] = mats.get(k) or mkmat(k); o = mkobj('garden_' + k, mats[k], e['P'], e['F'], e['UV']); e['o'] = o; bakeset.append(o)
    if k == 'iron': o.visible_shadow = False; o.visible_diffuse = False
for name, (m, pos, r) in DYN.items():
    for k, d in m.m.items():
        e = cat(d); final[(name, k)] = e; c, s = math.cos(r), math.sin(r); P = e['P']; e['W'] = np.stack([pos[0] + P[:, 0] * c - P[:, 2] * s, pos[1] + P[:, 1], pos[2] + P[:, 0] * s + P[:, 2] * c], -1)
        if k in CARDS: continue
        mats[k] = mats.get(k) or mkmat(k); o = mkobj(name + '_' + k, mats[k], e['W'], e['F'], e['UV']); e['o'] = o; bakeset.append(o); o.visible_shadow = False
# ground: the lawn, with holes where the stairs go down
X0, X1, Z0, Z1 = -33, 33, -32, 34; xs = sorted({X0, X1, *[h[k] for h in G['holes'] for k in ('x0', 'x1')]}); zs = sorted({Z0, Z1, *[h[k] for h in G['holes'] for k in ('z0', 'z1')]}); GP, GF = [], []
for a, b in zip(xs, xs[1:]):
    for c, d in zip(zs, zs[1:]):
        if any(h['x0'] <= a and b <= h['x1'] and h['z0'] <= c and d <= h['z1'] for h in G['holes']): continue
        n = len(GP); GP += [(a, 0, c), (b, 0, c), (b, 0, d), (a, 0, d)]; GF += [(n, n + 2, n + 1), (n, n + 3, n + 2)]
GP = np.array(GP, float); GU = np.stack([(GP[:, 0] - X0) / 66, 1 - (GP[:, 2] - Z0) / 66], -1); gm = mkmat('lawn', (.12, .16, .08)); ground = mkobj('lawn', gm, GP, GF, GU, bake=False)
RES = 512 if FAST else 1024; img = bpy.data.images.new('groundlight', RES, RES, float_buffer=True); n = gm.node_tree.nodes.new('ShaderNodeTexImage'); n.image = img; gm.node_tree.nodes.active = n
# ---- blue hour ----
w = bpy.data.worlds.new('dusk'); sc.world = w; w.use_nodes = True; nt = w.node_tree; bg = nt.nodes['Background'] if 'Background' in nt.nodes else nt.nodes.new('ShaderNodeBackground'); g = nt.nodes.new('ShaderNodeTexGradient'); 
tc = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ'); cr_ = nt.nodes.new('ShaderNodeValToRGB'); nt.links.new(tc.outputs['Generated'], sep.inputs[0]); nt.links.new(sep.outputs['Z'], cr_.inputs[0]); nt.links.new(cr_.outputs[0], bg.inputs[0]); e = cr_.color_ramp.elements; e[0].position = 0.; e[0].color = (.17, .21, .36, 1); e[1].position = .9; e[1].color = (.075, .14, .40, 1); bg.inputs[1].default_value = 1.0
out = next((x for x in nt.nodes if x.type == 'OUTPUT_WORLD'), None) or nt.nodes.new('ShaderNodeOutputWorld'); nt.links.new(bg.outputs[0], out.inputs[0])
sun = bpy.data.lights.new('afterglow', 'SUN'); sun.color = (1., .56, .46); sun.energy = .42; sun.angle = .35; so = bpy.data.objects.new('afterglow', sun); sc.collection.objects.link(so); so.rotation_euler = (math.radians(62), 0, math.radians(-68))
moon = bpy.data.lights.new('moon', 'SUN'); moon.color = (.5, .72, 1.); moon.energy = .38; moon.angle = .12; mo = bpy.data.objects.new('moon', moon); sc.collection.objects.link(mo); mo.rotation_euler = (math.radians(48), 0, math.radians(128))
for i, l in enumerate(G['lamps']): p = bpy.data.lights.new('lamp%d' % i, 'POINT'); p.color = (1., .50, .17); p.energy = 95 * l['i'] * (l['range'] / 9)**2; p.shadow_soft_size = .13; o = bpy.data.objects.new('lamp%d' % i, p); o.location = (l['x'], -l['z'], l['y']); sc.collection.objects.link(o)
for x, y, e in [(-6.6, 3.8, 1), (0, 3.8, 1), (6.6, 3.8, 1), (-14.4, 4.2, .7), (14.4, 4.2, .7), (-18, 1.6, .5), (18, 1.6, .5)]: p = bpy.data.lights.new('window', 'AREA'); p.color = (1., .58, .25); p.energy = 26 * e; p.size = 1.5; o = bpy.data.objects.new('window', p); o.location = (x, 26.35, y); o.rotation_euler = (math.radians(-90), 0, 0); sc.collection.objects.link(o)
p = bpy.data.lights.new('grotto', 'POINT'); p.color = (.3, .8, .75); p.energy = 5; o = bpy.data.objects.new('grotto', p); o.location = (30.9, 2.6, .5); sc.collection.objects.link(o)
if '--blend' in sys.argv or not FAST: bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, 'garden.blend'), compress=True)
sc.cycles.samples = 24 if FAST else 200; sc.cycles.max_bounces = 3; sc.cycles.diffuse_bounces = 3; sc.cycles.sample_clamp_indirect = 3
sc.render.bake.use_pass_direct = True; sc.render.bake.use_pass_indirect = True; sc.render.bake.use_pass_color = False
def bake(objs, target): bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in objs]; bpy.context.view_layer.objects.active = objs[0]; sc.render.bake.target = target; bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, target=target, margin=2)
bake(bakeset, 'VERTEX_COLORS'); print('vertex light  %.1fs' % (time.time() - t0)); sc.cycles.samples = 16 if FAST else 144; bake([ground], 'IMAGE_TEXTURES'); print('ground light  %.1fs' % (time.time() - t0))
# ---- develop -----------------------------------------------------------------------
def develop(L): # linear light -> half-range gamma with a soft shoulder, cool shadows kept above black
    L = np.maximum(L, 0) * 1.9 + np.array([.010, .014, .030]); L = L / (1 + L * .22); return np.clip(np.power(L, 1 / 2.2) * .5, 0, 1)
from scipy import ndimage as ndi
from PIL import Image
px = np.zeros(RES * RES * 4, np.float32); img.pixels.foreach_get(px); px = px.reshape(RES, RES, 4)[::-1, :, :3]; med = ndi.median_filter(px, (3, 3, 1)); px = np.where(px > med * 1.6 + .02, med, px); px = ndi.gaussian_filter(px, (.7, .7, 0)); Image.fromarray((develop(px) * 255).astype(np.uint8)).resize((1024, 1024), Image.LANCZOS).save(os.path.join(ROOT, 'assets/tex/groundlight.png'), optimize=True)
allP, allC = [], []
for key, e in final.items():
    if 'o' in e: c = np.zeros(len(e['P']) * 4, np.float32); e['o'].data.color_attributes['light'].data.foreach_get('color', c); e['L'] = c.reshape(-1, 4)[:, :3]
    if 'o' in e and key[0] == '': ok = e['L'].sum(1) > .02; allP.append(e['P'][ok]); allC.append(e['L'][ok])
allP, allC = np.concatenate(allP), np.concatenate(allC); from scipy.spatial import cKDTree; tree_ = cKDTree(allP)
chunks = []; b64 = lambda a: base64.b64encode(a.tobytes()).decode()
def emit(name, mat, P, UV, F, C):
    used = np.unique(F); mp = np.zeros(len(P), int); mp[used] = np.arange(len(used)); F = mp[F]; P, UV, C = P[used], UV[used], C[used]
    chunks.append(dict(n=name, m=mat, c=len(P), p=b64(np.round(P * 400).clip(-32767, 32767).astype('<i2')), u=b64(np.round(UV * 1024).clip(-32767, 32767).astype('<i2')), l=b64((C * 255 + .5).clip(0, 255).astype(np.uint8)), i=b64(F.astype('<u2' if len(P) < 65536 else '<u4')), b=4 if len(P) >= 65536 else 2))
for (name, mat), e in final.items():
    P = e['P']; WP = e.get('W', P); L = e.get('L')
    if L is None: d, i = tree_.query(WP, k=6); w_ = 1 / (d + .05); L = (allC[i] * w_[..., None]).sum(1) / w_.sum(1)[:, None]
    C_ = develop(L) * e['T']; g_ = e['G'][:, None]; C_ = C_ * (1 - np.minimum(1, g_ * 2)) + .5 * g_ if (e['G'] > 0).any() else C_; C_ = np.concatenate([C_, e['S'][:, None]], 1)
    if name: emit(name, mat, P, e['UV'], e['F'], C_); continue
    cen = P[e['F']].mean(1); gx, gz = np.clip(((cen[:, 0] + 33) // 22), 0, 2), np.clip(((cen[:, 2] + 32) // 21), 0, 2); far = np.hypot(cen[:, 0], cen[:, 2]) > 46; key = np.where(cen[:, 1] < -.03, 20, gx * 3 + gz); key = np.where(far, 21, key)
    for q in np.unique(key): emit('', mat, P, e['UV'], e['F'][key == q], C_)
emit('', 'ground', GP, GU, np.array(GF), np.full((len(GP), 4), .5) * [1, 1, 1, 0])
json.dump(dict(scale=400, uv=1024, dyn={k: dict(p=[round(float(v), 3) for v in pos], r=round(r, 4)) for k, (m, pos, r) in DYN.items()}, chunks=chunks), open(os.path.join(ROOT, 'assets/world.json'), 'w'), separators=(',', ':'))
print('world.json', os.path.getsize(os.path.join(ROOT, 'assets/world.json')) // 1024, 'KB,', len(chunks), 'chunks  %.1fs' % (time.time() - t0))
