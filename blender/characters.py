"""Pip, Bramble, Odie, Fitch and the Moon Hare mask. Low-poly, skinned to a small
skeleton, painted by code; soft shading baked in Cycles. -> assets/people.json + textures"""
import os, sys, json, math, base64
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, '..'); OUT = os.path.join(ROOT, 'assets', 'tex')
sys.path.insert(0, HERE); from textures import fbm, kuwahara, hexmix, rng
# facing +z, metres. name: (parent, x, y, z)
BONES = dict(hips=(None, 0, .43, 0), chest=('hips', 0, .56, 0), head=('chest', 0, .80, 0), uaL=('chest', .15, .735, 0), laL=('uaL', .235, .59, 0), uaR=('chest', -.15, .735, 0), laR=('uaR', -.235, .59, 0),
    thL=('hips', .085, .41, 0), shL=('thL', .092, .235, .005), ftL=('shL', .098, .085, 0), thR=('hips', -.085, .41, 0), shR=('thR', -.092, .235, .005), ftR=('shR', -.098, .085, 0), a1=('head', 0, 1.3, 0), a2=('a1', 0, 1.5, 0), a3=('chest', 0, .78, -.12), a4=('a3', 0, .5, -.2))
NAMES = list(BONES); BI = {n: i for i, n in enumerate(NAMES)}
hx = lambda h: np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])

class Fig:
    def __init__(s): s.P, s.U, s.F, s.B, s.Wt, s.n = [], [], [], [], [], 0; s.J = {k: list(v[1:]) for k, v in BONES.items()}
    def add(s, P, UV, F, w): # w: list of (boneA, boneB, weightB) per vertex, or one tuple
        P = np.asarray(P, float); F = np.asarray(F); c = P.mean(0); q = P[F] - c; v = np.einsum('ij,ij->i', q[:, 0], np.cross(q[:, 1], q[:, 2])).sum(); F = F[:, ::-1] if v < 0 else F
        w = [w] * len(P) if isinstance(w, tuple) else w; s.P.append(P); s.U.append(np.asarray(UV, float)); s.F.append(F + s.n); s.B.append([(BI[a], BI[b]) for a, b, _ in w]); s.Wt.append([(1 - t, t) for _, _, t in w]); s.n += len(P)
def cellv(u, v, c, rep=(1, 1)): # into a 4x4 atlas cell with a margin, optionally mirrored-repeat
    tri = lambda t: 1 - np.abs((t % 2) - 1); return np.stack([(tri(np.asarray(u) * rep[0]) * .88 + .06 + c % 4) / 4, 1 - (tri(np.asarray(v) * rep[1]) * .88 + .06 + c // 4) / 4], -1)
def grid(nu, nv): a = np.arange((nu + 1) * (nv + 1)).reshape(nu + 1, nv + 1); q = np.stack([a[:-1, :-1], a[1:, :-1], a[1:, 1:], a[:-1, 1:]], -1).reshape(-1, 4); return np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
def ell(f, c, r, cell, w, nu=12, nv=8, rep=(2, 1), fn=None, rot=None):
    a, b = np.meshgrid(np.linspace(0, 2 * math.pi, nu + 1), np.linspace(-math.pi / 2, math.pi / 2, nv + 1), indexing='ij'); a, b = a.ravel(), b.ravel(); P = np.stack([np.cos(b) * np.sin(a) * r[0], np.sin(b) * r[1], np.cos(b) * np.cos(a) * r[2]], -1)
    if fn: P = fn(P)
    if rot is not None: P = P @ rot.T
    f.add(P + c, cellv(a / (2 * math.pi) * 2, b / math.pi + .5, cell, (rep[0] / 2, rep[1])), grid(nu, nv), w)
def tube(f, pts, rad, cell, w, n=8, rep=(2, 1), flat=1., up=(0, 0, 1), close=True):
    pts = np.array(pts, float); m = len(pts); rad = np.broadcast_to(np.asarray(rad, float), (m,)); T = np.gradient(pts, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True); P, U, Wv = [], [], []; w = [w] * m if isinstance(w, tuple) else w
    for i in range(m):
        s = np.cross(up, T[i]); s /= np.linalg.norm(s) + 1e-9; b = np.cross(T[i], s)
        for k in range(n + 1): a = k / n * 2 * math.pi; P.append(pts[i] + s * math.cos(a) * rad[i] + b * math.sin(a) * rad[i] * flat); U.append((k / n * 2, i / (m - 1))); Wv.append(w[i])
    F = grid(m - 1, n); U = np.array(U)
    if close:
        for e, i in ((0, 0), (1, m - 1)): j = len(P); P.append(pts[i]); U = np.concatenate([U, [(0, float(e))]]); Wv.append(w[i]); F = np.concatenate([F, [(i * (n + 1) + k, i * (n + 1) + k + 1, j) if e else (i * (n + 1) + k + 1, i * (n + 1) + k, j) for k in range(n)]])
    f.add(P, cellv(U[:, 0], U[:, 1], cell, (rep[0] / 2, rep[1])), F, Wv)
def lathe(f, prof, c, cell, w, n=12, sq=1., rep=(2, 1), fn=None):
    prof = np.array(prof, float); m = len(prof); a, i = np.meshgrid(np.linspace(0, 2 * math.pi, n + 1), np.arange(m), indexing='ij'); a, i = a.ravel(), i.ravel(); P = np.stack([np.sin(a) * prof[i, 0], prof[i, 1], np.cos(a) * prof[i, 0] * sq], -1)
    if fn: P = fn(P)
    f.add(P + c, cellv(a / math.pi, i / (m - 1), cell, (rep[0] / 2, rep[1])), grid(n, m - 1), w if isinstance(w, tuple) else [w[j] for j in i])
# atlas cells
SKIN, HAIR, TOP, TRIM, LEG, SOCK, SHOE, SOLE, ACC, ACC2, MET, DARK = range(12)

def body(f, look):
    J = f.J; bw, bd, bh = look.get('body', (.15, .12, 1)); H = lambda k: tuple(J[k])
    prof = look.get('torso', [(.07, .385), (.98 * bw / 1, .40), (1.08 * bw, .47), (1.0 * bw, .56), (.92 * bw, .66), (.80 * bw, .735), (.46 * bw, .785), (.05, .80)]); lathe(f, prof, (0, 0, 0), TOP, [('hips', 'chest', min(1, max(0, (y - .42) / .16))) for _, y in prof], 12, bd / bw, (2, 1))
    if look.get('belt'): lathe(f, [(1.08 * bw, .425), (1.12 * bw, .435), (1.12 * bw, .47), (1.07 * bw, .48)], (0, 0, 0), ACC2, ('hips', 'chest', .1), 12, bd / bw, (2, 1))
    for sd, L in ((1, 'L'), (-1, 'R')):
        sh, el = np.array(J['ua' + L]), np.array(J['la' + L]); hand = el + [sd * .055, -.135, .012]; r = look.get('sleeve', .058); U, A = 'ua' + L, 'la' + L
        tube(f, [sh + [-sd * .045, .012, 0], sh + [sd * .012, -.012, 0], (sh + el) / 2, el, (el * .45 + hand * .55), el * .15 + hand * .85], [r * .75, r * 1.12, r * 1.0, r * .95, r * 1.08, r * look.get('cuff', 1.25)], TOP, [('chest', U, .35), ('chest', U, .85), (U, A, .04), (U, A, .5), (U, A, 1), (U, A, 1)], 8, (2, 1))
        ell(f, hand + [sd * .008, -.03, .006], (.043, .054, .04), SKIN, (A, A, 0), 8, 5); tube(f, [hand + [-sd * .012, -.018, .025], hand + [-sd * .028, -.04, .045]], [.018, .014], SKIN, (A, A, 0), 5)
        hp, kn, an = (np.array(J[k + L]) for k in ('th', 'sh', 'ft')); T, S, F = 'th' + L, 'sh' + L, 'ft' + L; lw = look.get('leg', .068)
        tube(f, [hp + [-sd * .02, .03, 0], hp + [0, -.03, 0], (hp + kn) / 2, kn + [0, .02, 0], kn + [0, look.get('hem', -.01), 0]], [lw * 1.0, lw * 1.15, lw * 1.05, lw * 1.0, lw * look.get('flare', 1.12)], LEG, [('hips', T, .4), ('hips', T, .8), (T, S, .02), (T, S, .3), (T, S, .6)], 8, (2, 1))
        tube(f, [kn + [0, .02, 0], (kn + an) / 2, an + [0, -.01, 0]], [lw * .72, lw * .66, lw * .7], SOCK, [(T, S, .6), (T, S, 1), (S, F, .5)], 7, (2, 1))
        k = look.get('shoe', 1.)
        def foot(P): P = P.copy(); P[:, 1] = np.maximum(P[:, 1], -.048 * k); z = P[:, 2] / (.142 * k); P[:, 1] *= 1 + .12 * z; P[:, 0] *= 1 + .16 * np.clip(z, -1, 1); return P
        ell(f, an + [sd * .006, -.026, .048 * k], (.074 * k, .066 * k, .142 * k), SHOE, (F, F, 0), 11, 7, (2, 1), foot); lathe(f, [(.0, 0), (.072 * k, 0), (.076 * k, .018), (.070 * k, .03)], an + [sd * .006, -.082, .048 * k], SOLE, (F, F, 0), 11, 1.95)
        tube(f, [an + [0, .055 * k + (.02 if look.get('boot') else 0), 0], an + [0, -.01, .004]], [.062 * k, .064 * k], SHOE, [(S, F, .6), (S, F, 1)], 8, (2, 1))
HC, HR = np.array([0, 1.03, 0]), np.array([.255, .245, .232]) # a head far too big for its body, as it should be
def headfn(P): P = P.copy(); y = P[:, 1] / HR[1]; k = 1 - .16 * np.clip(-y - .15, 0, 1)**1.3; P[:, 0] *= k * (1 + .05 * np.exp(-((y + .25) / .3)**2)); P[:, 2] *= 1 - .08 * np.clip(-y, 0, 1); return P
def head(f, ears=True):
    ell(f, HC, HR, SKIN, ('head', 'head', 0), 16, 11, (2, 1), headfn); tube(f, [(0, .76, 0), (0, .86, 0)], [.06, .06], SKIN, ('chest', 'head', .6), 7)
    if ears: [ell(f, HC + [sd * .252, -.03, -.01], (.03, .052, .042), SKIN, ('head', 'head', 0), 7, 5) for sd in (1, -1)]
    ell(f, HC + [0, -.052, HR[2] + .004], (.021, .017, .02), SKIN, ('head', 'head', 0), 6, 4)
def lump(f, c, r, cell, w=('head', 'head', 0), nu=9, nv=6, amp=.1, k=0., rot=None): ell(f, np.array(c), r, cell, w, nu, nv, (2, 1), lambda P: P * (1 + amp * np.sin(P[:, :1] * 31 + k) * np.cos(P[:, 1:2] * 27 + k * 2)), rot)
def spike(f, a, b, r, cell, w=('head', 'head', 0), bend=(0, 0, 0), n=5): a, b = np.array(a, float), np.array(b, float); m = (a + b) / 2 + bend; tube(f, [a, m, b], [r, r * .72, .004], cell, w, n, (2, 1))
def hairshell(f, lo=.02, back=.16, puff=1.07): # hair cap: open at the face
    def fn(P): return P
    a, b = np.meshgrid(np.linspace(0, 2 * math.pi, 17), np.linspace(-.9, math.pi / 2, 9), indexing='ij'); a, b = a.ravel(), b.ravel(); front = np.clip(np.cos(a), 0, 1); b = np.maximum(b, -.85 + front**.7 * 1.55 + lo); P = headfn(np.stack([np.cos(b) * np.sin(a), np.sin(b), np.cos(b) * np.cos(a)], -1) * HR) * puff; f.add(P + HC + [0, .006, -.006], cellv(a / math.pi, b / 3 + .5, HAIR, (1.5, 1)), grid(16, 8), ('head', 'head', 0))

def pip():
    f = Fig(); look = dict(body=(.150, .125, 1), sleeve=.060, hem=-.02, flare=1.3, shoe=1.06, belt=False); body(f, look); head(f); hairshell(f, .02)
    for i, (x, y, z, dx) in enumerate(((-.17, .13, .17, -.06), (-.07, .16, .21, -.05), (.05, .16, .21, .07), (.16, .12, .18, .08), (.25, -.02, .02, .06), (-.25, -.02, .02, -.06), (.17, -.1, -.17, .04), (-.17, -.1, -.17, -.05), (0, -.12, -.22, .02))): spike(f, HC + [x * .9, y + .03, z * .9], HC + [x + dx, y - .075, z * 1.12], .062, HAIR)
    f.J['a1'] = [0, 1.33, -.05]; f.J['a2'] = [.02, 1.56, -.12]; tube(f, [(0, 1.13, -.01), (0, 1.17, -.012), (0, 1.25, -.03), (.005, 1.36, -.06), (.015, 1.50, -.10), (.03, 1.62, -.17), (.05, 1.66, -.29), (.06, 1.60, -.38)], [.27, .268, .235, .175, .125, .085, .055, .028], ACC, [('head', 'head', 0), ('head', 'head', 0), ('head', 'a1', .3), ('head', 'a1', 1), ('a1', 'a2', .3), ('a1', 'a2', .9), ('a2', 'a2', 0), ('a2', 'a2', 0)], 12, (2, 2), up=(0, 0, 1)); tube(f, [(math.sin(t) * .272, 1.145, math.cos(t) * .262 - .01) for t in np.linspace(0, 2 * math.pi, 17)], .036, TRIM, ('head', 'head', 0), 6, (2, 4), up=(0, 1, 0), close=False); lump(f, (.062, 1.56, -.41), (.065, .065, .065), TRIM, ('a2', 'a2', 0), 8, 6, .12)
    tube(f, [(math.sin(t) * .10, .795, math.cos(t) * .09) for t in np.linspace(0, 2 * math.pi, 11)], .034, TRIM, ('chest', 'head', .25), 6, (2, 3), up=(0, 1, 0), close=False); return f
def bramble():
    f = Fig(); body(f, dict(body=(.192, .168, 1), sleeve=.070, cuff=1.15, leg=.080, hem=-.03, flare=1.1, shoe=1.12, boot=True)); head(f); hairshell(f, -.1, puff=1.09)
    for i in range(15): a = i / 15 * 6.28 + .2; q = 1 if math.cos(a) < .55 else 0; q and spike(f, HC + [math.sin(a) * .22, .02 + .03 * (i % 2), math.cos(a) * .2], HC + [math.sin(a) * .35, -.10 - .05 * (i % 3), math.cos(a) * .31], .07, HAIR, bend=(math.sin(a) * .03, .02, math.cos(a) * .03))
    f.J['a1'] = [0, 1.36, 0]; f.J['a2'] = [.03, 1.46, 0]; lathe(f, [(.20, -.03), (.33, -.035), (.355, 0), (.335, .06), (.27, .125), (.16, .17), (.05, .185), (0, .186)], (0, 1.155, -.01), ACC, ('head', 'head', 0), 14, .97, (2, 1.5)); tube(f, [(0, 1.325, -.01), (.02, 1.41, -.015), (.06, 1.47, -.01)], [.034, .026, .032], ACC2, [('head', 'head', 0), ('head', 'a1', .6), ('a1', 'a1', 0)], 6); W_ = ('a1', 'a1', 0); ell(f, (.115, 1.475, .0), (.07, .014, .036), TRIM, W_, 7, 4, rot=np.array([[.9, .4, 0], [-.4, .9, 0], [0, 0, 1]]))
    [ell(f, (0, y, .172 - abs(y - .56) * .12), (.017, .017, .012), ACC2, ('hips', 'chest', .8), 6, 4) for y in (.49, .575, .66)]; tube(f, [(math.sin(t) * .125, .79, math.cos(t) * .115) for t in np.linspace(0, 2 * math.pi, 12)], .042, TRIM, ('chest', 'head', .2), 6, (2, 3), up=(0, 1, 0), close=False); return f
def odie():
    f = Fig(); body(f, dict(body=(.132, .112, 1), sleeve=.056, cuff=1.0, leg=.060, hem=-.0, flare=1., shoe=1.16, boot=True)); head(f); hairshell(f, .10, puff=1.05)
    prof = [(.125, .60), (.150, .56), (.205, .47), (.262, .375), (.290, .315), (.27, .31)]; lathe(f, prof, (0, 0, 0), TOP, [('hips', 'chest', .7), ('hips', 'chest', .3)] + [('hips', 'hips', 0)] * 4, 14, .92, (3, 1), lambda P: P + np.stack([0 * P[:, 0], np.where(P[:, 1] < .34, .018 * np.sin(np.arctan2(P[:, 0], P[:, 2]) * 9), 0), 0 * P[:, 0]], -1)); lathe(f, [(.285, .33), (.302, .30), (.28, .285)], (0, 0, 0), TRIM, ('hips', 'hips', 0), 14, .92, (6, 1))
    f.J['a1'] = [.17, 1.21, -.03]; f.J['a2'] = [-.17, 1.21, -.03]; [(lump(f, (sd * .245, 1.30, -.04), (.145, .145, .14), HAIR, (b, b, 0), 11, 8, .07, sd), tube(f, [(sd * .155, 1.205, -.03), (sd * .19, 1.245, -.035)], [.066, .066], ACC, ('head', b, .4), 8)) for sd, b in ((1, 'a1'), (-1, 'a2'))]
    [ell(f, (sd * .075, .775, .085), (.075, .018, .05), TRIM, ('chest', 'chest', 0), 7, 4, rot=np.array([[1, 0, 0], [0, .8, -.6], [0, .6, .8]])) for sd in (1, -1)]; ell(f, (0, .765, .125), (.03, .03, .02), ACC, ('chest', 'chest', 0), 6, 4); [spike(f, HC + [x, .215, .10], HC + [x * 1.6, .13, .235], .05, HAIR) for x in (-.09, -.03, .03, .09)]
    f.J['a3'] = [0, .58, -.10]; f.J['a4'] = [0, .5, -.16]; [ell(f, (sd * .075, .60, -.125), (.075, .042, .02), ACC, ('a3', 'a3', 0), 7, 4) for sd in (1, -1)]; [tube(f, [(sd * .02, .59, -.13), (sd * .05, .49, -.19), (sd * .06, .40, -.25)], [.022, .026, .02], ACC, [('a3', 'a3', 0), ('a3', 'a4', .8), ('a4', 'a4', 0)], 5, flat=.4) for sd in (1, -1)]; return f
def fitch():
    f = Fig(); body(f, dict(body=(.128, .108, 1), sleeve=.050, cuff=1.45, leg=.055, hem=-.03, flare=1.2, shoe=1.04, boot=True, belt=True)); head(f, False)
    a, b = np.meshgrid(np.linspace(0, 2 * math.pi, 17), np.linspace(-1.05, math.pi / 2, 10), indexing='ij'); a, b = a.ravel(), b.ravel(); fr = np.clip(np.cos(a), 0, 1); b = np.maximum(b, -1.05 + fr**1.1 * 1.72); P = headfn(np.stack([np.cos(b) * np.sin(a), np.sin(b), np.cos(b) * np.cos(a)], -1) * HR) * 1.12; f.add(P + HC + [0, .004, -.01], cellv(a / math.pi, b / 3 + .5, ACC, (1.5, 1)), grid(16, 9), ('head', 'head', 0))
    f.J['a1'] = [.14, 1.24, -.02]; f.J['a2'] = [-.14, 1.24, -.02]
    for sd, k in ((1, 'a1'), (-1, 'a2')): tube(f, [(sd * .125, 1.20, -.02), (sd * .165, 1.32, -.02), (sd * .20, 1.43, -.025), (sd * .235, 1.54, -.035)], [.098, .078, .045, .006], ACC, [('head', k, .3), (k, k, 0), (k, k, 0), (k, k, 0)], 7, flat=.5); tube(f, [(sd * .135, 1.24, .022), (sd * .17, 1.33, .018), (sd * .205, 1.44, -.004)], [.058, .045, .008], TRIM, (k, k, 0), 5, flat=.35)
    [spike(f, HC + [x, .19, .15], HC + [x * 1.5 + .05, .06, .275], .05, HAIR, bend=(.01, .02, .02)) for x in (-.12, -.05, .03, .1)]
    for sd in (1, -1): lathe(f, [(.052, -.02), (.066, 0), (.066, .03), (.05, .04)], (0, 0, 0), MET, ('head', 'head', 0), 9, 1, (2, 1), lambda P, sd=sd: np.stack([P[:, 0] + sd * .075, P[:, 2] * .88 + P[:, 1] * .45 + 1.207, P[:, 1] * .9 - P[:, 2] * .45 + .205], -1)); ell(f, (sd * .075, 1.222, .236), (.048, .043, .012), DARK, ('head', 'head', 0), 8, 4, rot=np.array([[1, 0, 0], [0, .89, .45], [0, -.45, .89]]))
    tube(f, [(math.sin(t) * .258, 1.185 + math.cos(t) * .012, math.cos(t) * .24 - .012) for t in np.linspace(.55, 2 * math.pi - .55, 14)], .016, SHOE, ('head', 'head', 0), 5, up=(0, 1, 0))
    tube(f, [(math.sin(t) * .125, .79 + .012 * math.sin(3 * t), math.cos(t) * .115 + .008) for t in np.linspace(0, 2 * math.pi, 14)], .048, ACC2, ('chest', 'head', .2), 7, (2, 4), up=(0, 1, 0), close=False); f.J['a3'] = [.06, .77, -.10]; f.J['a4'] = [.07, .55, -.19]; tube(f, [(.05, .80, -.09), (.065, .74, -.15), (.075, .60, -.19), (.08, .45, -.23), (.085, .30, -.27)], [.045, .055, .06, .066, .07], ACC2, [('chest', 'a3', .5), ('a3', 'a3', 0), ('a3', 'a4', .6), ('a4', 'a4', 0), ('a4', 'a4', 0)], 6, (2, 3), flat=.3)
    lathe(f, [(.145, .42), (.17, .36), (.175, .33), (.165, .33)], (0, 0, 0), TOP, ('hips', 'hips', 0), 12, .86, (3, 1)); return f
def mask():
    f = Fig(); c = HC + [0, .01, .20]
    a, r = np.meshgrid(np.linspace(0, 2 * math.pi, 25), np.linspace(0, 1, 7), indexing='ij'); a, r = a.ravel(), r.ravel(); R_ = .335; x, y = np.sin(a) * r * R_, np.cos(a) * r * R_ * 1.03; z = .125 * (1 - r**2.4) + .03 * np.exp(-((x / .035)**2 + ((y + .03) / .07)**2)) - .012 * np.exp(-(((np.abs(x) - .125) / .06)**2 + ((y - .03) / .05)**2)); F = grid(24, 6); f.add(np.stack([x, y, z], -1) + c, np.stack([.5 + x / R_ * .245 , .25 + y / R_ / 1.03 * .245], -1), F, ('head', 'head', 0)); f.add(np.stack([x, y, z - .035 - .02 * (1 - r)], -1) + c, np.stack([.75 + .1 * np.sin(a), .75 + .1 * np.cos(a)], -1), F[:, ::-1], ('head', 'head', 0))
    # second add() auto-orients outward; flip so the back faces the wearer
    f.F[-1] = f.F[-1][:, ::-1] if True else f.F[-1]
    tube(f, [(math.sin(t) * R_, HC[1] + .01 + math.cos(t) * R_ * 1.03, c[2] - .012) for t in np.linspace(0, 2 * math.pi, 25)], .021, 0, ('head', 'head', 0), 6, close=False); n = 25 * 7; f.U[-1] = np.stack([.52 + .46 * (np.arange(n) % 7) / 6, .97 - .4 * (np.arange(n) // 7) / 24], -1)
    f.J['a1'] = [.12, 1.30, .17]; f.J['a2'] = [-.12, 1.30, .17]
    for sd, k, pts, W_ in ((1, 'a1', [(.11, 1.28, .18), (.15, 1.42, .17), (.185, 1.60, .15), (.20, 1.78, .12), (.195, 1.93, .08)], None), (-1, 'a2', [(-.11, 1.28, .18), (-.15, 1.42, .17), (-.18, 1.58, .155), (-.25, 1.70, .16), (-.37, 1.72, .20)], None)):
        tube(f, pts, [.055, .082, .092, .072, .012], 0, [('head', k, .5), (k, k, 0), (k, k, 0), (k, k, 0), (k, k, 0)], 8, flat=.34); m = len(f.U[-1]); q = np.arange(m); f.U[-1] = np.stack([.02 + .46 * np.abs(((q % 9) / 8 * 2) - 1) , .52 + .46 * np.clip((q // 9) / 4, 0, 1)], -1)
    tube(f, [(math.sin(t) * .30, 1.05, math.cos(t) * .27 - .02) for t in np.linspace(.9, 2 * math.pi - .9, 14)], .02, 0, ('head', 'head', 0), 5, up=(0, 1, 0)); f.U[-1] = np.stack([np.full(len(f.U[-1]), .9), np.full(len(f.U[-1]), .62)], -1)
    f.J['a3'] = [0, .78, -.12]; f.J['a4'] = [0, .55, -.2]  # leaf mantle, so the Seeker reads from behind as well
    for row, (y, rr, n, L) in enumerate(((.60, .235, 11, .20), (.70, .195, 10, .18), (.79, .145, 8, .15))):
        for i in range(n):
            a = (i + .5 * (row % 2)) / n * 2 * math.pi; s, c_ = math.sin(a), math.cos(a); p = np.array([s * rr, y, c_ * rr * .9]); o = np.array([s, 0, c_]); t = np.array([c_, 0, -s]); w = .075; tip = p + o * .055 + [0, -L, 0]; mid = p + o * .045 + [0, -L * .45, 0]; bw = ('chest', 'hips', .25 + .25 * (row == 0)); u0 = .52 + .16 * ((i + row) % 3); f.add([p, mid + t * w, tip, mid - t * w, mid + o * .02], [(u0 + .07, .545), (u0 + .14, .52), (u0 + .07, .5), (u0, .52), (u0 + .07, .52)], [[0, 4, 1], [1, 4, 2], [2, 4, 3], [3, 4, 0]], bw)
            vv = np.array([[u0 + .07, .985], [u0 + .145, .80], [u0 + .07, .56], [u0 + .005, .80], [u0 + .07, .80]]); f.U[-1] = np.stack([vv[:, 0], vv[:, 1] * .0 + .52 + (vv[:, 1] - .56) * .1], -1)
    return f

# ---- paint ----------------------------------------------------------------------
def atlas(name, c):
    N = 512; C = 128; im = np.zeros((N, N, 3)); f = fbm(C, 5, 4, 7); g = fbm(C, 24, 3, 9); y, x = np.mgrid[0:C, 0:C] / C
    def put(i, img): im[i // 4 * C:(i // 4 + 1) * C, i % 4 * C:(i % 4 + 1) * C] = np.clip(img, 0, 1)
    def base(h, k=.30, sh=.18): return hx(h) * (1 + k * (f - .5) + .16 * (g - .5) + sh * (.5 - y))[..., None]
    def knit(h, n=14): a = np.abs(((x * n) % 1) - .5) * 2; v = np.sin((y * n * 1.5 + a * .7) * 2 * math.pi); return base(h) * (1 + .14 * v * (1 - a * .4) - .16 * (a > .86))[..., None]
    def weave(h): return base(h) * (1 + .05 * np.sin(x * 2 * math.pi * 30) * np.sin(y * 2 * math.pi * 30))[..., None]
    def stripes(a, b, n, knitn=0): t = ((y * n) % 1 < .5)[..., None]; return np.where(t, knit(a, 14) if knitn else base(a), knit(b, 14) if knitn else base(b))
    def strands(h): v = np.sin(x * 2 * math.pi * 7 + f * 6) * .5 + np.sin(x * 2 * math.pi * 17 + g * 5) * .3; return base(h, .3, .35) * (1 + .26 * v)[..., None] + np.clip(v - .55, 0, 1)[..., None] * .22
    def leather(h): s = np.exp(-((y - .32) / .02)**2) + np.exp(-((y - .68) / .02)**2); return base(h, .4) * (1 - .25 * s)[..., None] + np.exp(-(((x - .5) / .2)**2 + ((y - .2) / .09)**2))[..., None] * .16
    c['paint'](put, dict(base=base, knit=knit, weave=weave, stripes=stripes, strands=strands, leather=leather, x=x, y=y, f=f, g=g)); put(MET, base('#c79a45', .5, .5)); put(DARK, lambda_glass(x, y)); a = (np.clip(kuwahara(im, 1), 0, 1) * 255).astype(np.uint8); Image.fromarray(a).save(f'{OUT}/{name}.jpg', quality=90)
def lambda_glass(x, y): return np.stack([.10 + .25 * (1 - y), .22 + .35 * (1 - y), .32 + .38 * (1 - y)], -1) + (np.abs(x + y - .7) < .07)[..., None] * .35
def patch(img, x, y, cx, cy, s, h): m = (np.abs(x - cx) < s) & (np.abs(y - cy) < s); e = m & ((np.abs(x - cx) > s * .82) | (np.abs(y - cy) > s * .82)) & (((x + y) * 60 % 2) < 1); return np.where(e[..., None], np.array([.9, .82, .6]), np.where(m[..., None], hx(h) * (1 + .1 * np.sin(x * 160))[..., None], img))
def cheeks(k, base_, h): return base_
def P_pip(put, k): put(SKIN, k['base']('#eab48c', .12, .12)); put(HAIR, k['strands']('#c25a24')); put(TOP, patch(k['knit']('#d39a2e'), k['x'], k['y'], .62, .62, .13, '#3f6d6a')); put(TRIM, k['knit']('#efe0b8', 10)); put(LEG, k['weave']('#2f5458')); put(SOCK, k['stripes']('#efe0b8', '#b5432f', 5)); put(SHOE, k['leather']('#7a4524')); put(SOLE, k['base']('#d9bd86')); put(ACC, k['stripes']('#b5432f', '#efe0b8', 4, 1)); put(ACC2, k['base']('#6b4322'))
def P_bramble(put, k):
    put(SKIN, k['base']('#d99a72', .12, .12)); put(HAIR, k['strands']('#4a2d28')); put(TOP, k['knit']('#66803a', 11)); put(TRIM, k['knit']('#93a94e', 10)); put(LEG, k['weave']('#8a4a2c')); put(SOCK, k['knit']('#d8c08c')); put(SHOE, k['leather']('#dba52f')); put(SOLE, k['base']('#6b4a2a')); x, y = k['x'], k['y']; r = (y * 7) // 1; u = (x * 9 + (r % 2) * .5) % 1 - .5; v = (y * 7) % 1; put(ACC, k['base']('#8a5a30') * (1 - .55 * np.clip((v - .55 - .45 * np.sqrt(np.clip(1 - 4 * u * u, 0, 1))) * 8 + .6, 0, 1) + .25 * (1 - v))[..., None]); put(ACC2, k['base']('#5a3a22'))
def P_odie(put, k): put(SKIN, k['base']('#8a5236', .12, .12)); put(HAIR, k['base']('#33202c', .6, .3) * (1 + .5 * (np.sin(k['f'] * 60) * .5))[..., None]); put(TOP, k['weave']('#7d3f72')); put(TRIM, k['base']('#f0dfc6', .15)); put(LEG, k['stripes']('#f0dfc6', '#7d3f72', 4)); put(SOCK, k['stripes']('#f0dfc6', '#7d3f72', 5)); put(SHOE, k['leather']('#8e2f36')); put(SOLE, k['base']('#3a2226')); put(ACC, k['base']('#e8a63c')); put(ACC2, k['base']('#e8a63c'))
def P_fitch(put, k): put(SKIN, k['base']('#f0c8a4', .12, .12)); put(HAIR, k['strands']('#2b3148')); put(TOP, patch(k['weave']('#566a92'), k['x'], k['y'], .4, .66, .1, '#b8763a')); put(TRIM, k['base']('#f3dfbd', .3)); put(LEG, k['weave']('#3c3a48')); put(SOCK, k['knit']('#b8763a')); put(SHOE, k['leather']('#3a3038')); put(SOLE, k['base']('#8c7a60')); fz = k['base']('#c4602a', .5, .3) * (1 + .18 * np.sin(k['y'] * 90 + k['f'] * 14))[..., None]; put(ACC, fz); put(ACC2, k['stripes']('#2f8a86', '#e6d9a8', 5, 1))
def face(name, iris, skin, brow, lash, mouth='#7a2f2c', freckles=False, blush='#d8604a', lashes=0, cheeky=0.):
    S = 4; N = 128 * S; sheet = Image.new('RGBA', (N * 4, N * 2), (0, 0, 0, 0)); sk = tuple(int(v * 255) for v in hx(skin))
    for e in range(8): # open, half, shut, afraid, mischief, left, right, laughing
        im = Image.new('RGBA', (N, N), sk + (0,)); d = ImageDraw.Draw(im); q = lambda *a: [v * N for v in a]
        bl = Image.new('RGBA', (N, N), sk + (0,)); b = ImageDraw.Draw(bl); [b.ellipse(q(cx - .10, .60, cx + .10, .74), fill=tuple(int(v * 255) for v in hx(blush)) + (105,)) for cx in (.17, .83)]; im.alpha_composite(bl.filter(ImageFilter.GaussianBlur(N * .022))); d = ImageDraw.Draw(im)
        if freckles: [d.ellipse(q(cx + a - .009, .64 + b_ - .009, cx + a + .009, .64 + b_ + .009), fill='#b5683e') for cx in (.2, .8) for a, b_ in ((-.05, 0), (0, .025), (.05, -.005), (.02, -.025))]
        W, H = .118, {0: .175, 1: .10, 3: .195, 4: .125, 5: .17, 6: .17}.get(e, 0); dx = {5: -.045, 6: .045}.get(e, 0); cy = .43
        for sd in (-1, 1):
            cx = .5 + sd * .205
            if e in (2, 7): d.arc(q(cx - W, cy - (.02 if e == 2 else -.0), cx + W, cy + (.12 if e == 2 else .14)), *((10, 170) if e == 2 else (190, 350)), fill=lash, width=int(N * .030))
            else:
                w = W * (1.06 if e == 3 else 1); d.ellipse(q(cx - w - .012, cy - H - .016, cx + w + .012, cy + H + .008), fill=lash); d.ellipse(q(cx - w, cy - H + .012, cx + w, cy + H), fill='#fbf6e6'); ir = .088 if e != 3 else .062; ih = min(H * .80, ir * 1.45); ix = cx + dx - sd * .018; iy = cy + .018
                m = Image.new('L', (N, N), 0); ImageDraw.Draw(m).ellipse(q(cx - w, cy - H + .012, cx + w, cy + H), fill=255); lay = Image.new('RGBA', (N, N), (0, 0, 0, 0)); l = ImageDraw.Draw(lay); l.ellipse(q(ix - ir, iy - ih, ix + ir, iy + ih), fill=tuple(int(v * 110) for v in hx(iris)) + (255,)); l.ellipse(q(ix - ir * .86, iy - ih * .5, ix + ir * .86, iy + ih * .95), fill=iris); l.ellipse(q(ix - ir * .6, iy + ih * .2, ix + ir * .6, iy + ih * .86), fill=tuple(min(255, int(v * 255 * 1.35 + 25)) for v in hx(iris)) + (255,)); l.ellipse(q(ix - ir * .5, iy - ih * .5, ix + ir * .5, iy + ih * .45), fill='#17121c'); l.ellipse(q(ix - ir * .62, iy - ih * .72, ix - ir * .02, iy - ih * .18), fill='#ffffff'); l.ellipse(q(ix + ir * .22, iy + ih * .3, ix + ir * .5, iy + ih * .56), fill='#ffffffcc'); l.rectangle(q(0, 0, 1, cy - H + .035), fill=(40, 20, 50, 90)); im.paste(lay, (0, 0), Image.fromarray(np.minimum(np.asarray(m), np.asarray(lay)[..., 3])))
                d = ImageDraw.Draw(im); d.arc(q(cx - w - .014, cy - H - .018, cx + w + .014, cy + H), 195, 345, fill=lash, width=int(N * .028))
                if e in (1, 4): d.chord(q(cx - w - .02, cy - H - .06, cx + w + .02, cy + H * .5), 180, 360, fill=sk + (255,)); d.line(q(cx - w - .01, cy - H * .28, cx + w + .01, cy - H * .28), fill=lash, width=int(N * .03))
                for j in range(lashes): t = .25 + j * .3; X = cx + sd * w * math.cos(t); Y = cy - H * math.sin(t); d.line(q(X, Y, X + sd * .035, Y - .03), fill=lash, width=int(N * .016))
            by = {3: .165, 4: .27, 2: .27, 7: .23}.get(e, .205); tilt = {3: -.045, 4: .05, 7: -.01}.get(e, .008) * 1.; L = [cx - sd * .095, by + tilt, cx + sd * .02, by - .022, cx + sd * .125, by + (.035 if e == 3 else .012) - (tilt * .3)]; d.line(q(*L), fill=brow, width=int(N * .034), joint='curve')
        my = .80; k = cheeky
        if e == 3: d.ellipse(q(.462, my - .025, .538, my + .05), fill=mouth)
        elif e == 7: d.chord(q(.39, my - .10, .61, my + .085), 0, 180, fill=mouth); d.chord(q(.44, my + .0, .56, my + .075), 0, 180, fill='#d9786a'); d.rectangle(q(.42, my - .012, .58, my + .008), fill='#fbf6e6')
        elif e == 4: d.arc(q(.40, my - .09, .64, my + .035), 15, 130, fill=mouth, width=int(N * .022)); d.polygon(q(.585, my + .012, .615, my - .003, .607, my + .038), fill='#fbf6e6')
        else: d.arc(q(.43 + k * .02, my - .07, .57 + k * .04, my + .022), 25, 155, fill=mouth, width=int(N * .020))
        sheet.paste(im, ((e % 4) * N, (e // 4) * N))
    sheet.resize((512, 256), Image.LANCZOS).save(f'{OUT}/face_{name}.png', optimize=True)
def paint_mask():
    N = 1024; im = Image.new('RGB', (N, N), '#e9dcb6'); d = ImageDraw.Draw(im); q = lambda *a: [v * N for v in a]; r = rng(77); f = np.asarray(Image.fromarray((fbm(256, 5, 5, 71) * 255).astype(np.uint8)).resize((N, N), Image.BICUBIC)) / 255.
    a = np.asarray(im).astype(float) / 255 * (.80 + .34 * f)[..., None]; im = Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)); d = ImageDraw.Draw(im); X, Y = .5, .75  # face disc centre (uv v=.25 -> y=.75)
    for cx, cy, rr in ((.40, .62, .035), (.60, .66, .022), (.57, .90, .03), (.36, .84, .02), (.66, .80, .028)): d.ellipse(q(cx - rr, cy - rr, cx + rr, cy + rr), fill='#cfc096'); d.arc(q(cx - rr, cy - rr, cx + rr, cy + rr), 180, 330, fill='#a8966c', width=6)
    for sd in (-1, 1): # two drowsy smiling crescents, with something bright deep inside
        cx = X + sd * .094; cy = Y + .004; arch = lambda k, th, dy=0: [(cx + math.cos(t) * .064 * k, cy + dy - math.sin(t) * .072 * k) for t in np.linspace(math.pi, 0, 24)] + [(cx + math.cos(t) * .064 * k, cy + dy - math.sin(t) * (.072 * k - th)) for t in np.linspace(0, math.pi, 24)]
        d.polygon([(a * N, b * N) for a, b in arch(1.22, .070, .008)], fill='#b98f4a'); d.polygon([(a * N, b * N) for a, b in arch(1.0, .046)], fill='#1c1a33'); d.ellipse(q(cx - .017, cy - .066, cx + .017, cy - .032), fill='#f2a53a'); d.ellipse(q(cx - .008, cy - .061, cx + .006, cy - .046), fill='#fff0b8'); d.ellipse(q(cx + sd * .030 - .034, Y + .034, cx + sd * .030 + .034, Y + .102), fill='#d08a72'); [d.line(q(cx + sd * .092, Y + .05 + k * .02, cx + sd * .135, Y + .04 + k * .032), fill='#9a7a4a', width=6) for k in (0, 1, 2)]
    d.arc(q(X - .052, Y + .025, X + .002, Y + .085), 15, 150, fill='#6a4632', width=10); d.arc(q(X - .002, Y + .025, X + .052, Y + .085), 30, 165, fill='#6a4632', width=10); d.polygon(q(X - .020, Y + .022, X + .020, Y + .022, X, Y + .046), fill='#a8584a')
    d.line(q(.475, .505, .487, .545, .474, .575), fill='#a08a5c', width=5); d.pieslice(q(X - .042, Y - .205, X + .042, Y - .121), 0, 360, fill='#c08f3a'); d.pieslice(q(X - .022, Y - .216, X + .058, Y - .136), 0, 360, fill='#e0d2a8'); [d.ellipse(q(X + math.cos(t) * .175 - .007, Y + math.sin(t) * .18 - .007, X + math.cos(t) * .175 + .007, Y + math.sin(t) * .18 + .007), fill='#8fa0b0') for t in np.arange(math.pi * 1.12, math.pi * 1.9, .19)]
    d.rectangle(q(0, 0, .5, .5), fill='#e3d3a6'); d.polygon(q(.02, .5, .30, .5, .14, .02, .02, .02), fill='#b5604c'); [d.line(q(.30 + i * .05, .48, .30 + i * .05, .06), fill='#cbb884', width=9) for i in range(4)]  # ears: painted wood, blush inside
    d.rectangle(q(.5, 0, 1, .5), fill='#c08f3a'); [d.line(q(.5, y, 1, y + .02), fill='#8a5f22', width=8) for y in np.arange(0, .5, .045)]; [d.rectangle(q(.5 + .16 * i, .40, .5 + .16 * (i + 1), .5), fill=c) for i, c in enumerate(('#5d6b2e', '#8a5a26', '#41582f'))]; d.rectangle(q(.86, .34, .96, .41), fill='#6b2f2c')
    a = np.asarray(im).astype(float) / 255 * (.86 + .28 * f)[..., None]; a = np.asarray(Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).resize((256, 256), Image.LANCZOS)) / 255.; Image.fromarray((np.clip(kuwahara(a, 1), 0, 1) * 255).astype(np.uint8)).save(f'{OUT}/mask.png')

PEOPLE = dict(pip=(pip, P_pip, ('#3f8a4a', '#eab48c', '#a5481c', '#5a2a18'), dict(freckles=True)), bramble=(bramble, P_bramble, ('#8a5a2a', '#d99a72', '#4a2d28', '#2e1a18'), dict(cheeky=-.6)), odie=(odie, P_odie, ('#c98a2a', '#8a5236', '#2a1824', '#1c0f18'), dict(lashes=2, mouth='#5c1c26', blush='#c0483c')), fitch=(fitch, P_fitch, ('#3a78b8', '#f0c8a4', '#2b3148', '#23263a'), dict(cheeky=1.)))
if __name__ == '__main__':
    import bpy
    bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 96; w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1)
    b64 = lambda a: base64.b64encode(a.tobytes()).decode(); out = {}
    for i, (n, spec) in enumerate([*PEOPLE.items(), ('mask', (mask, None, None, None))]):
        f = spec[0](); 
        if spec[1]: atlas(n, dict(paint=spec[1])); face(n, *spec[2], **spec[3])
        else: paint_mask()
        P, U, F, Bi, Wt = np.concatenate(f.P), np.concatenate(f.U), np.concatenate(f.F), np.concatenate(f.B), np.concatenate(f.Wt); dx = i * 3.
        me = bpy.data.meshes.new(n); me.from_pydata(np.stack([P[:, 0] + dx, -P[:, 2], P[:, 1]], -1).tolist(), [], F.tolist()); me.polygons.foreach_set('use_smooth', np.ones(len(F), bool)); me.color_attributes.new('light', 'FLOAT_COLOR', 'POINT'); m = bpy.data.materials.new(n); m.use_nodes = True; nt = m.node_tree; t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(f"{OUT}/{n}.{'jpg' if spec[1] else 'png'}"); me.materials.append(m); uvl = me.uv_layers.new(name='uv'); li = np.zeros(len(me.loops), int); me.loops.foreach_get('vertex_index', li); uvl.data.foreach_set('uv', U[li].ravel()); o = bpy.data.objects.new(n, me); sc.collection.objects.link(o)
        arm = bpy.data.armatures.new(n + '_rig'); ao = bpy.data.objects.new(n + '_rig', arm); sc.collection.objects.link(ao); bpy.context.view_layer.objects.active = ao; bpy.ops.object.mode_set(mode='EDIT')
        for k in NAMES: x, y, z = f.J[k]; e = arm.edit_bones.new(k); e.head = (x + dx, -z, y); e.tail = (x + dx, -z, y + .08); e.parent = arm.edit_bones.get(BONES[k][0]) if BONES[k][0] else None
        bpy.ops.object.mode_set(mode='OBJECT'); [o.vertex_groups.new(name=k) for k in NAMES]; [o.vertex_groups[int(b)].add([vi], float(q), 'ADD') for vi in range(len(P)) for b, q in zip(Bi[vi], Wt[vi]) if q > 0]
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o; sc.render.bake.use_pass_color = False; bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, target='VERTEX_COLORS'); c = np.zeros(len(P) * 4, np.float32); me.color_attributes['light'].data.foreach_get('color', c); ao_ = np.clip(c.reshape(-1, 4)[:, 0], 0, 1)**.65; ao_ = np.maximum(ao_, .35); o.modifiers.new('rig', 'ARMATURE').object = ao
        N = np.zeros(len(P) * 3, np.float32); me.vertices.foreach_get('normal', N); N = N.reshape(-1, 3); N = np.stack([N[:, 0], N[:, 2], -N[:, 1]], -1)
        out[n] = dict(c=len(P), p=b64(P.astype('<f4')), n=b64((N * 127).astype(np.int8)), u=b64(U.astype('<f4')), a=b64((ao_ * 255).astype(np.uint8)), b=b64(Bi.astype(np.uint8)), w=b64((np.concatenate([Wt]) * 255).round().astype(np.uint8)), i=b64(F.astype('<u2')), j=[[k, NAMES.index(BONES[k][0]) if BONES[k][0] else -1, *[round(float(v), 4) for v in f.J[k]]] for k in NAMES]); print(n, len(P), 'verts', len(F), 'tris')
        if spec[1]: # the face itself: a curved decal whose texture flips between expressions
            nu, nv = 10, 10; u, v = np.meshgrid(np.linspace(0, 1, nu + 1), np.linspace(0, 1, nv + 1), indexing='ij'); u, v = u.ravel(), v.ravel(); a = (u - .5) * 1.75; b = (v - .47) * 1.55; Q = headfn(np.stack([np.cos(b) * np.sin(a), np.sin(b), np.cos(b) * np.cos(a)], -1) * HR) * 1.012 + HC; out[n]['face'] = dict(p=b64(Q.astype('<f4')), u=b64(np.stack([u, v], -1).astype('<f4')), i=b64(grid(nu, nv).astype('<u2')), c=len(Q))
    json.dump(out, open(os.path.join(ROOT, 'assets/people.json'), 'w'), separators=(',', ':')); bpy.ops.file.pack_all(); bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, 'characters.blend'), compress=True); print('people.json', os.path.getsize(os.path.join(ROOT, 'assets/people.json')) // 1024, 'KB')
