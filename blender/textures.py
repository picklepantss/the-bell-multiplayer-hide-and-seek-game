"""Hand-mixed paint for the Forgotten Garden. Every texture is made here from
noise, stones, leaves and colour ramps, then given a painterly (Kuwahara) pass.
No photographs, no generated images. Usage: python blender/textures.py [name...]"""
import sys, os, json, math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as ndi
from concurrent.futures import ProcessPoolExecutor
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, '..', 'assets', 'tex')
WR = dict(mode='wrap')
def rng(s): return np.random.default_rng(int(s))
def fbm(n, scale=4, octs=5, seed=1, pers=.55, m=None):
    m = m or n; r = rng(seed); out = np.zeros((m, n)); a = 1; tot = 0
    for o in range(octs):
        f = scale * 2**o
        if f > n // 2: break
        g = r.random((max(1, f * m // n), f)); z = ndi.zoom(np.pad(g, 3, mode='wrap'), (m / g.shape[0], n / g.shape[1]), order=3, mode='grid-wrap', grid_mode=True)
        py, px = round(3 * m / g.shape[0]), round(3 * n / g.shape[1]); out += a * z[py:py + m, px:px + n]; tot += a; a *= pers
    out /= tot; return np.clip((out - out.min()) / (np.ptp(out) + 1e-9), 0, 1)
def ramp(v, stops):
    v = np.clip(v, 0, 1); xs = [s[0] for s in stops]; c = np.array([[int(s[1][i:i + 2], 16) / 255 for i in (1, 3, 5)] for s in stops])
    return np.stack([np.interp(v, xs, c[:, k]) for k in range(3)], -1)
def emboss(h, k=1.0): # light from upper left, as every texture artist of 2003 agreed
    return np.clip(.5 + k * ((np.roll(h, -1, 1) - np.roll(h, 1, 1)) + (np.roll(h, -1, 0) - np.roll(h, 1, 0))), 0, 1)
def kuwahara(img, r=2):
    img = img.astype(float); lum = img[..., :3].mean(-1); best = None; bv = None; s = r + 1
    for oy, ox in ((-1, -1), (-1, 1), (1, -1), (1, 1)):
        sh = (oy * (r // 2 + r % 2), ox * (r // 2 + r % 2)); m = ndi.uniform_filter(lum, s, **WR); v = np.roll(ndi.uniform_filter(lum**2, s, **WR) - m**2, sh, (0, 1))
        c = np.roll(np.stack([ndi.uniform_filter(img[..., k], s, **WR) for k in range(img.shape[2])], -1), sh, (0, 1))
        if best is None: best, bv = c, v
        else: w = v < bv; best = np.where(w[..., None], c, best); bv = np.minimum(v, bv)
    return best
def worley(n, pts, m=None, jx=1, jy=1): # periodic; returns F1, F2, id
    m = m or n; y, x = np.mgrid[0:m, 0:n].astype(float); f1 = np.full((m, n), 1e9); f2 = f1.copy(); idx = np.zeros((m, n), int)
    for i, (px, py) in enumerate(pts):
        dx = np.abs(x - px); dx = np.minimum(dx, n - dx) * jx; dy = np.abs(y - py); dy = np.minimum(dy, m - dy) * jy; d = np.sqrt(dx * dx + dy * dy)
        c = d < f1; f2 = np.where(c, f1, np.minimum(f2, d)); idx = np.where(c, i, idx); f1 = np.where(c, d, f1)
    return f1, f2, idx
def lerp(a, b, t): t = t[..., None] if np.ndim(t) == 2 else t; return a * (1 - t) + b * t
def over(img, col, a): return lerp(img, np.array([int(col[i:i + 2], 16) / 255 for i in (1, 3, 5)]), np.clip(a, 0, 1))
def save(name, img, q=None):
    a = (np.clip(img, 0, 1) * 255 + .5).astype(np.uint8); im = Image.fromarray(a, 'RGBA' if a.shape[2] == 4 else 'RGB')
    if a.shape[2] == 4: im.save(f'{OUT}/{name}.png', optimize=True)
    else: im.save(f'{OUT}/{name}.jpg', quality=q or 88)
def stones(n, pts, col, seed, gap=3.0, jx=1, jy=1, m=None, crack='#1d1c26', moss=.0, rough=.35):
    f1, f2, idx = worley(n, pts, m, jx, jy); m = m or n; e = np.clip((f2 - f1) / gap, 0, 1); r = rng(seed); tone = r.random(len(pts))[idx]; hue = r.random(len(pts))[idx]
    fine = fbm(n, 16, 4, seed + 1, m=m); big = fbm(n, 3, 4, seed + 2, m=m); h = np.minimum((f2 - f1) / (gap * 3.2), 1)**.6 * 6 + fine * 2.2
    v = .30 + .30 * tone + rough * (fine - .5) + .18 * (big - .5) + (emboss(h, .28) - .5) * .95
    img = ramp(v, col); img = lerp(img, img * np.array([1.08, 1.0, .88]), (hue > .66) * .8); img = lerp(img, img * np.array([.9, .97, 1.12]), (hue < .25) * .8)
    img = over(img, crack, (1 - e)**1.4 * .92)
    if moss: g = np.clip((fbm(n, 5, 5, seed + 5, m=m) - (1 - moss)) * 5, 0, 1) * (.45 + .55 * (1 - np.clip((f2 - f1) / (gap * 5), 0, 1))); img = lerp(img, ramp(.35 + fine * .5 + (emboss(h, .3) - .5), [(0, '#1c2a18'), (.5, '#46592a'), (1, '#8c9a4a')]), g)
    return img
GREY = [(0, '#24232e'), (.3, '#4b4a56'), (.55, '#7d7a7c'), (.8, '#aca595'), (1, '#d8cdb0')]
WARM = [(0, '#2c2428'), (.3, '#5e5049'), (.55, '#94836a'), (.8, '#c4b088'), (1, '#ead9ae')]

def leaf(d, x, y, L, w, a, col, vein=None, n=None):
    ca, sa = math.cos(a), math.sin(a); P = [(0, 0), (.3, .5), (.62, .42), (1, 0), (.62, -.42), (.3, -.5)]
    offs = [(0, 0)] if n is None else [(ox, oy) for ox in (-n, 0, n) for oy in (-n, 0, n)]
    for ox, oy in offs:
        q = [(x + ox + (u * L) * ca - (v * w) * sa, y + oy + (u * L) * sa + (v * w) * ca) for u, v in P]; d.polygon(q, fill=col)
        if vein: d.line([q[0], (x + ox + L * .85 * ca, y + oy + L * .85 * sa)], fill=vein, width=1)
def hexmix(stops, t): c = ramp(np.array([[t]]), stops)[0, 0]; return tuple(int(v * 255) for v in c)
def foliage(n, seed, stops, count, L, w, ss=2, dark='#0b1512', layers=5):
    N = n * ss; im = Image.new('RGB', (N, N), dark); d = ImageDraw.Draw(im); r = rng(seed); clump = fbm(N // 4, 4, 3, seed)
    for k in range(layers):
        t = k / (layers - 1)
        for _ in range(int(count * (1.2 - .5 * t))):
            x, y = r.random(2) * N; c = clump[int(y) // 4 % (N // 4), int(x) // 4 % (N // 4)]
            if k > 1 and r.random() > c * 1.5: continue
            a = -math.pi / 2 + r.normal(0, 1.1); tone = np.clip(.08 + .62 * t + .28 * (c - .5) + r.normal(0, .08), 0, 1)
            leaf(d, x, y, L * ss * r.uniform(.7, 1.25), w * ss * r.uniform(.8, 1.2), a, hexmix(stops, tone), hexmix(stops, min(1, tone + .12)) if k > 2 else None, N)
        if k < layers - 1: im = Image.blend(im, im.filter(ImageFilter.GaussianBlur(1.2)), .5); d = ImageDraw.Draw(im)
    return np.asarray(im.resize((n, n), Image.LANCZOS)).astype(float) / 255
HEDGE = [(0, '#0c1a17'), (.25, '#1d3524'), (.5, '#37552b'), (.75, '#65803a'), (1, '#a9b458')]
APPLE = [(0, '#14201a'), (.25, '#2b4426'), (.5, '#4f6d2f'), (.75, '#87983f'), (1, '#c9c565')]
JUNG = [(0, '#081a1a'), (.25, '#12403a'), (.5, '#2a6a48'), (.75, '#5f9c55'), (1, '#b7d47c')]

def card(n, seed, stops, fn, ss=3, edge='#0b1512', bg='#1d3524'): # an alpha cut-out drawn by fn(draw, N, rng)
    N = n * ss; im = Image.new('RGBA', (N, N), (0, 0, 0, 0)); fn(im, ImageDraw.Draw(im), N, rng(seed), ss); a = np.asarray(im.resize((n, n), Image.LANCZOS)).astype(float) / 255
    al = a[..., 3:]; rgb = np.where(al > .02, a[..., :3], 0); w = (al[..., 0] > .5).astype(float); acc = rgb * w[..., None]; ww = w.copy()
    idx = ndi.distance_transform_edt(w < .5, return_distances=False, return_indices=True); rgb = rgb[idx[0], idx[1]]  # bleed colour outwards: no dark halos
    return np.concatenate([rgb, al], -1)

T = {}
def tex(f): T[f.__name__] = f; return f
@tex
def hedge(): save('hedge', kuwahara(foliage(256, 11, HEDGE, 900, 13, 8), 1))
@tex
def yew(): save('yew', kuwahara(foliage(256, 12, [(0, '#081413'), (.3, '#142c25'), (.6, '#2a4a33'), (1, '#6d8a55')], 1500, 11, 3.2), 1))
@tex
def rubble():
    r = rng(5); pts = []; row = 0; y = 0
    while y < 256:
        h = [36, 28, 44, 32, 40, 36, 40][row % 7]; x = r.random() * 40
        while x < 256 + 20: w = r.uniform(34, 62); pts.append(((x + w / 2) % 256, (y + h / 2 + r.normal(0, 4)) % 256)); x += w
        y += h; row += 1
    save('rubble', kuwahara(stones(256, pts, GREY, 21, 3.4, .82, 1.12, moss=.36), 2))
def ashlar(name, W, H, ramp_, seed, moss=.2, bw=64, bh=32, gap=1.6):
    r = rng(seed); y, x = np.mgrid[0:H, 0:W]; row = y // bh; xo = (x + (row % 2) * bw // 2) % W; colm = xo // bw; ex = np.minimum(xo % bw, bw - 1 - xo % bw); ey = np.minimum(y % bh, bh - 1 - y % bh); wob = fbm(W, 8, 4, seed, m=H) * 2.4; e = np.minimum(ex, ey) - wob + 1
    tone = r.random((H // bh + 1, W // bw + 1))[row, colm]; fine = fbm(W, 16, 4, seed + 1, m=H); big = fbm(W, 3, 4, seed + 2, m=H); h = np.clip(e / 5, 0, 1) * 4 + fine * 2.4
    v = .42 + .2 * tone + .34 * (fine - .5) + .25 * (big - .5) + (emboss(h, .22) - .5); img = ramp(v, ramp_); img = over(img, '#241f2a', np.clip(1.3 - e / gap, 0, 1) * .85)
    if moss: g = np.clip((fbm(W, 5, 5, seed + 5, m=H) - (1 - moss)) * 5, 0, 1) * .7; img = lerp(img, ramp(.3 + fine * .5, [(0, '#1c2a18'), (.5, '#46592a'), (1, '#8c9a4a')]), g)
    save(name, kuwahara(img, 2))
@tex
def blocks(): ashlar('blocks', 256, 256, WARM, 31, .24)
@tex
def trim(): # carved stone for caps, beams, balustrades: a repeating band with a worn leaf-and-dart
    n = 256; fine = fbm(n, 12, 5, 41); y, x = np.mgrid[0:n, 0:n] / n; k = (x * 8) % 1 - .5; petal = np.clip(1 - np.abs(k) * 2.3 - np.abs(((y * 2) % 1) - .5) * 1.5, 0, 1); band = np.abs(((y * 2) % 1) - .5)
    h = petal**.6 * 5 + (band > .4) * 3.5 + fine * 1.2; v = .52 + .3 * (fine - .5) + (emboss(ndi.gaussian_filter(h, 1.4, **WR), .22) - .5); save('trim', kuwahara(ramp(v, WARM), 1))
@tex
def plain(): # weathered plain stone
    n = 128; f = fbm(n, 5, 5, 44); g = fbm(n, 20, 3, 45); save('plain', kuwahara(ramp(.45 + .4 * (f - .5) + .3 * (g - .5) + (emboss(g * 3 + f * 4, .25) - .5), GREY), 1))
@tex
def planks():
    n = 256; y, x = np.mgrid[0:n, 0:n]; pw = 32; c = x // pw; r = rng(6); off = r.integers(0, n, 8)[c]; yy = (y + off) % n
    g = fbm(n, 4, 4, 61)[(yy // 5) % n, x]; g = ndi.uniform_filter(fbm(n, 32, 3, 62), (22, 1), **WR); g = (g - g.min()) / np.ptp(g); e = np.minimum(x % pw, pw - 1 - x % pw); ends = (yy % 256 < 3)
    v = .42 + .22 * (r.random(8)[c] - .5) + .55 * (g - .5) + (emboss(g * 4 + np.clip(e / 2.5, 0, 1) * 2.5, .3) - .5) * .8; img = ramp(v, [(0, '#1e1618'), (.3, '#46332b'), (.55, '#76573f'), (.8, '#a8835a'), (1, '#d8b884')])
    img = over(img, '#150f12', np.maximum(np.clip(1.6 - e / 1.3, 0, 1), ends) * .85)
    for i in range(8):
        for yy0 in (12, 244): Y = (yy0 - off[i]) % n; img = over(img, '#1a1416', np.exp(-((x - (i * pw + 16))**2 + (y - Y)**2) / 5.))
    save('planks', kuwahara(img, 2))
@tex
def bark():
    n = 256; w = fbm(n, 4, 4, 71); x = np.mgrid[0:n, 0:n][1]; g = np.abs(((x / n * 10 + w * 2.2) % 1) - .5) * 2; f = ndi.uniform_filter(fbm(n, 32, 3, 72), (12, 1), **WR); h = g * 4 + f * 4
    img = ramp(.12 + .5 * g + .35 * (f - .5) + (emboss(h, .22) - .5) * .8, [(0, '#17141a'), (.35, '#3c3230'), (.65, '#6d5a49'), (1, '#a89272')]); m = np.clip((fbm(n, 4, 4, 73) - .62) * 5, 0, 1); save('bark', kuwahara(lerp(img, ramp(f, [(0, '#22301c'), (1, '#76853f')]), m * .8), 2))
@tex
def rooftile():
    n = 256; y, x = np.mgrid[0:n, 0:n]; rh, w = 32, 32; row = y // rh; xo = (x + (row % 2) * 16) % n; c = xo // w; u = (xo % w) / w - .5; v = (y % rh) / rh; lip = v - .72 - .28 * np.sqrt(np.clip(1 - 4 * u * u, 0, 1)); r = rng(8); tone = r.random((8, 8))[row, c]; f = fbm(n, 16, 4, 81)
    val = .30 + .28 * tone + .3 * v + .3 * (f - .5) - .12 * np.abs(u * 2)**3; img = ramp(val, [(0, '#1b1a2a'), (.4, '#3d4258'), (.7, '#6a6f82'), (1, '#a5a29c')]); img = over(img, '#11101c', np.clip(lip * 9 + .2, 0, 1) * .85); m = np.clip((fbm(n, 5, 4, 82) - .66) * 6, 0, 1); save('rooftile', kuwahara(lerp(img, ramp(f, [(0, '#22301c'), (1, '#76853f')]), m * .8), 2))
@tex
def iron():
    n = 64; f = fbm(n, 6, 4, 91); save('iron', kuwahara(ramp(.3 + .5 * (f - .5) + (emboss(f * 6, .25) - .5), [(0, '#0e1016'), (.4, '#2a2e3a'), (.7, '#4e4c50'), (1, '#8a6a48')]), 1))
@tex
def bronze():
    n = 128; f = fbm(n, 5, 5, 95); y = np.mgrid[0:n, 0:n][0] / n; band = np.exp(-((y - .22) / .012)**2) + np.exp(-((y - .28) / .012)**2) + np.exp(-((y - .8) / .015)**2); v = .5 + .35 * (f - .5) + .3 * band + (emboss(f * 4 + band * 4, .25) - .5)
    img = ramp(v, [(0, '#2a1a14'), (.35, '#6b4322'), (.6, '#a87632'), (.85, '#dcb45c'), (1, '#fbe6a0')]); m = np.clip((fbm(n, 4, 5, 96) - .52) * 4, 0, 1); save('bronze', kuwahara(lerp(img, ramp(f, [(0, '#1d4a44'), (1, '#6fae95')]), m * .75), 1))
@tex
def straw():
    n = 128; f = np.zeros((n * 2, n * 2)); im = Image.new('RGB', (n * 2, n * 2), '#5c431f'); d = ImageDraw.Draw(im); r = rng(97); S = [(0, '#5c431f'), (.5, '#a98438'), (1, '#ecd384')]
    for k in range(1500): x, y = r.random(2) * n * 2; a = r.normal(1.4, .5); L = r.uniform(14, 40); c = hexmix(S, r.random() * (.4 + .6 * k / 1500)); [d.line([(x + ox, y + oy), (x + ox + L * math.cos(a), y + oy + L * math.sin(a))], fill=c, width=2) for ox in (-2 * n, 0, 2 * n) for oy in (-2 * n, 0, 2 * n)]
    save('straw', np.asarray(im.resize((n, n), Image.LANCZOS)) / 255.)
@tex
def soil(): n = 128; f = fbm(n, 8, 5, 98); g = fbm(n, 24, 3, 99); save('soil', kuwahara(ramp(.5 + .45 * (f - .5) + (emboss(g * 2 + f * 2, .2) - .5) * .7, [(0, '#2a1f22'), (.4, '#4a3830'), (.7, '#6b5442'), (1, '#8f7a5c')]), 1))
@tex
def water():
    n = 128; f1, f2, _ = worley(n, rng(101).random((22, 2)) * n); c = np.clip(1 - (f2 - f1) / 7, 0, 1)**2; save('water', kuwahara(ramp(.25 + .5 * c + .25 * (fbm(n, 4, 4, 102) - .5), [(0, '#0f2a3e'), (.4, '#1f5564'), (.7, '#4f958f'), (1, '#c8e6c4')]), 1))
@tex
def glass():
    n = 128; y, x = np.mgrid[0:n, 0:n]; f = fbm(n, 4, 5, 111); g = fbm(n, 10, 4, 112); e = np.minimum(np.minimum(x, n - 1 - x), np.minimum(y, n - 1 - y)); bar = (e < 5) | (np.abs(x - 64) < 4) | (np.abs(y - 64) < 4)
    ex = np.minimum(e, np.minimum(np.abs(x - 64), np.abs(y - 64))); dirt = np.clip(1 - ex / 26, 0, 1)**1.5; img = ramp(.5 + .5 * (f - .5) + .25 * dirt, [(0, '#2c5a55'), (.5, '#7fa88f'), (1, '#dce0b0')]); al = .16 + .5 * dirt * g + .34 * np.clip((f - .5) * 3, 0, 1); streak = np.clip(1 - np.abs(((x + y) % 64) - 20) / 7., 0, 1) * .16
    frame = ramp(.45 + .4 * (g - .5) + (emboss(np.where(bar, 4., 0.), .12) - .5), [(0, '#1a2422'), (.5, '#566a5e'), (1, '#b9c2a0')]); img = np.where(bar[..., None], frame, img + streak[..., None]); save('glass', np.concatenate([img, np.where(bar, 1, np.clip(al + streak, 0, .8))[..., None]], -1))
@tex
def leaves(): # tuft of leaves for silhouettes
    def f(im, d, N, r, ss):
        for k in range(5):
            for _ in range(46 - k * 4):
                a = r.random() * 6.283; q = (r.random()**.6) * N * (.40 - .035 * k); x, y = N / 2 + math.cos(a) * q, N / 2 + math.sin(a) * q * .9; leaf(d, x, y, N * .13, N * .075, a + r.normal(0, .6), hexmix(HEDGE, np.clip(.12 + .16 * k + r.normal(0, .07) + (N / 2 - y) / N * .35, 0, 1)), hexmix(HEDGE, min(1, .3 + .17 * k)))
    save('leaves', card(128, 121, HEDGE, f))
@tex
def appleleaves():
    def f(im, d, N, r, ss):
        for k in range(5):
            for _ in range(38 - k * 3):
                a = r.random() * 6.283; q = (r.random()**.6) * N * (.40 - .035 * k); x, y = N / 2 + math.cos(a) * q, N / 2 + math.sin(a) * q * .9; leaf(d, x, y, N * .15, N * .10, a + r.normal(0, .6), hexmix(APPLE, np.clip(.12 + .17 * k + r.normal(0, .07) + (N / 2 - y) / N * .35, 0, 1)), hexmix(APPLE, min(1, .32 + .18 * k)))
        for _ in range(3): x, y = N * r.uniform(.25, .75), N * r.uniform(.35, .75); R = N * .055; d.ellipse([x - R, y - R, x + R, y + R], fill='#8e2f2a'); d.ellipse([x - R * .7, y - R * .8, x + R * .3, y + R * .2], fill='#d4633c')
    save('appleleaves', card(128, 122, APPLE, f))
@tex
def canopy(): save('canopy', kuwahara(foliage(256, 13, APPLE, 640, 17, 12), 1))
@tex
def fern():
    def f(im, d, N, r, ss):
        for k in range(11):
            a = -math.pi / 2 + (k - 5) * .27 + r.normal(0, .05); L = N * r.uniform(.72, .9) * (1 - abs(k - 5) * .05); x, y = N / 2, N * .98; t = .25 + .5 * r.random()
            for i in range(20):
                u = i / 20; bend = a + (k - 5) * .10 * u; x2, y2 = x + math.cos(bend) * L / 20, y + math.sin(bend) * L / 20; d.line([(x, y), (x2, y2)], fill=hexmix(JUNG, t * .7), width=ss); s = N * .13 * math.sin(math.pi * min(1, u * .9 + .12)); [leaf(d, x, y, s, s * .3, bend + sg * 1.05, hexmix(JUNG, min(1, t + u * .3 + (.1 if sg > 0 else -.04)))) for sg in (-1, 1)]; x, y = x2, y2
    save('fern', card(128, 123, JUNG, f))
@tex
def jungle():
    def f(im, d, N, r, ss):
        for k in range(16):
            x = N * r.uniform(.12, .88); y = N; H = N * r.uniform(.45, .95); t = .15 + .045 * k; d.line([(x, y), (x + r.normal(0, N * .04), y - H * .8)], fill=hexmix(JUNG, .25), width=2 * ss); n = r.integers(4, 7)
            for i in range(n): u = (i + 1) / n; sg = 1 if i % 2 else -1; leaf(d, x, y - H * u * .85, N * .24 * (1.15 - u * .5), N * .11, -math.pi / 2 + sg * (1.25 - .7 * u), hexmix(JUNG, np.clip(t + r.normal(0, .07), 0, 1)), hexmix(JUNG, min(1, t + .22)))
        for _ in range(4): x, y = N * r.uniform(.2, .8), N * r.uniform(.1, .5); [d.ellipse([x + math.cos(a) * N * .028 - N * .02, y + math.sin(a) * N * .028 - N * .02, x + math.cos(a) * N * .028 + N * .02, y + math.sin(a) * N * .028 + N * .02], fill='#d87a9a') for a in np.arange(5) * 1.257]; d.ellipse([x - N * .014, y - N * .014, x + N * .014, y + N * .014], fill='#ffe08a')
    save('jungle', card(192, 124, JUNG, f))
@tex
def blades():
    def f(im, d, N, r, ss):
        S = [(0, '#1a2c1c'), (.4, '#4a6330'), (.8, '#98a04c'), (1, '#d5c876')]
        for k in range(64):
            x = N * r.uniform(.06, .94); H = N * r.uniform(.4, .95); b = r.normal(0, N * .13); w = N * .012 + 1; t = np.clip(.15 + .75 * k / 64 + r.normal(0, .08), 0, 1); d.polygon([(x - w, N), (x + w, N), (x + b * .4 + w * .6, N - H * .6), (x + b, N - H)], fill=hexmix(S, t))
    save('blades', card(128, 125, HEDGE, f))
@tex
def ivy():
    def f(im, d, N, r, ss):
        S = [(0, '#13261f'), (.4, '#2f5235'), (.75, '#5f8246'), (1, '#a8b866')]
        for k in range(9):
            x = N * (k + .5) / 9 + r.normal(0, N * .02); y = 0; H = N * r.uniform(.45, 1)
            while y < H: x += r.normal(0, N * .012); s = N * r.uniform(.05, .085); t = np.clip(r.uniform(.2, .95), 0, 1); c = hexmix(S, t); X = x + r.normal(0, N * .035); a = r.normal(1.57, .5); [leaf(d, X, y, s * (1.2 if j == 0 else .9), s * .7, a + o, c) for j, o in enumerate((0, .9, -.9))]; y += N * .03
    save('ivy', card(128, 126, HEDGE, f))
@tex
def wisteria():
    def f(im, d, N, r, ss):
        for _ in range(60): x = N * r.random(); leaf(d, x, N * r.uniform(0, .22), N * .14, N * .07, r.uniform(.4, 2.7), hexmix(HEDGE, r.uniform(.3, .85)))
        for k in range(8):
            x = N * (k + .5) / 8 + r.normal(0, N * .02); L = N * r.uniform(.45, .85); S = [(0, '#3f2f6a'), (.5, '#7d64b0'), (1, '#d5c0ea')]
            for i in range(46): u = i / 46; w = N * .055 * (1 - u * .85); X, Y = x + r.uniform(-w, w), N * .12 + L * u; R = N * .017; d.ellipse([X - R, Y - R, X + R, Y + R], fill=hexmix(S, np.clip(r.uniform(.15, 1) - .15 * u, 0, 1)))
    save('wisteria', card(128, 127, HEDGE, f))
@tex
def flowers():
    def f(im, d, N, r, ss):
        for _ in range(70): x = N * r.uniform(.05, .95); leaf(d, x, N * r.uniform(.6, 1), N * .2, N * .05, -1.57 + r.normal(0, .5), hexmix(HEDGE, r.uniform(.25, .85)))
        for k in range(15):
            x, y = N * r.uniform(.1, .9), N * r.uniform(.12, .65); c, c2 = [('#e8d9b0', '#c9954a'), ('#c86a7a', '#f0c070'), ('#8f7fc4', '#f0dc90')][k % 3]; d.line([(x, y), (x + r.normal(0, 4), N)], fill=hexmix(HEDGE, .4), width=ss); R = N * r.uniform(.03, .045)
            for a in np.arange(6) * 1.047: d.ellipse([x + math.cos(a) * R - R * .7, y + math.sin(a) * R - R * .7, x + math.cos(a) * R + R * .7, y + math.sin(a) * R + R * .7], fill=c)
            d.ellipse([x - R * .5, y - R * .5, x + R * .5, y + R * .5], fill=c2)
    save('flowers', card(128, 128, HEDGE, f))
@tex
def ironwork(): # gate: spirals growing like brambles around a crescent
    def f(im, d, N, r, ss):
        K = '#23262f'; w = int(N * .02); hi = '#59606c'
        def ln(p, ww=w): d.line(p, fill=K, width=ww, joint='curve'); d.line([(x - ww * .2, y - ww * .2) for x, y in p], fill=hi, width=max(1, ww // 5))
        for x in (.03, .97): ln([(N * x, 0), (N * x, N)], int(w * 1.6))
        for y in (.12, .5, .97): ln([(0, N * y), (N, N * y)], int(w * 1.2))
        for i in range(1, 8): ln([(N * i / 8, N * .12), (N * i / 8, N * .97)], int(w * .8)); d.polygon([(N * i / 8 - w * 1.1, N * .12), (N * i / 8 + w * 1.1, N * .12), (N * i / 8, N * .01)], fill=K)
        for cx, cy, s, m in [(.25, .74, .2, 1), (.75, .74, .2, -1), (.25, .3, .15, -1), (.75, .3, .15, 1)]:
            for ph in (0, math.pi): ln([(N * (cx + m * s * (1 - t / 7.5) * math.cos(t + ph)), N * (cy + s * (1 - t / 7.5) * math.sin(t + ph))) for t in np.linspace(0, 6.6, 50)], int(w * .9))
        d.ellipse([N * .39, N * .39, N * .61, N * .61], fill='#8a6a34'); d.ellipse([N * .41, N * .40, N * .6, N * .59], fill='#d0a552'); d.ellipse([N * .46, N * .385, N * .64, N * .565], fill='#23262f')
    save('ironwork', card(128, 129, HEDGE, f))
@tex
def trellis():
    def f(im, d, N, r, ss):
        for i in range(-6, 7):
            for s in (1, -1): d.line([(N * i / 4, 0), (N * (i / 4 + s), N)], fill='#5d4634' if s > 0 else '#7d6148', width=int(N * .035))
        for _ in range(150): leaf(d, N * r.random(), N * r.random(), N * .13, N * .09, r.uniform(0, 6.28), hexmix(HEDGE, r.uniform(.15, .9)))
    save('trellis', card(128, 130, HEDGE, f))
@tex
def windows(): # 2 x 2 atlas: lit mullioned, lit with a cat, dark, french window
    n = 256; im = Image.new('RGB', (n * 2, n * 2), '#15182a'); d = ImageDraw.Draw(im); r = rng(131); s = 2
    for cx, cy, kind in [(0, 0, 'lit'), (1, 0, 'cat'), (0, 1, 'dark'), (1, 1, 'door')]:
        X, Y, W = cx * n, cy * n, n; d.rectangle([X, Y, X + W, Y + W], fill='#6d6250'); d.rectangle([X + 10, Y + 10, X + W - 10, Y + W - 4], fill='#8f8268'); d.rectangle([X + 20, Y + 20, X + W - 20, Y + W - 12], fill='#2a2230')
        for i in range(24, W - 24, 2):
            for j in range(24, W - 16, 4):
                u, v = i / W - .5, j / W - .55; g = max(0, 1 - 2.1 * math.hypot(u * .9, v)); c = hexmix([(0, '#1c2140'), (1, '#39456c')], g * .8 + r.random() * .1) if kind == 'dark' else hexmix([(0, '#8c4a1e'), (.5, '#d98f35'), (1, '#ffe39a')], g + r.random() * .08); d.rectangle([X + i, Y + j, X + i + 1, Y + j + 3], fill=c)
        if kind != 'dark': [d.polygon([(X + a, Y + 22), (X + b, Y + 22), (X + c, Y + W - 14), (X + a, Y + W - 14)], fill=f) for a, b, c, f in [(24, 74, 44, '#a5502c'), (W - 24, W - 74, W - 44, '#a5502c')]]
        if kind == 'cat': d.ellipse([X + 104, Y + 176, X + 158, Y + 250], fill='#241a26'); d.ellipse([X + 112, Y + 144, X + 150, Y + 182], fill='#241a26'); d.polygon([(X + 113, Y + 156), (X + 116, Y + 132), (X + 130, Y + 148)], fill='#241a26'); d.polygon([(X + 149, Y + 156), (X + 146, Y + 132), (X + 132, Y + 148)], fill='#241a26'); d.arc([X + 140, Y + 200, X + 190, Y + 250], 10, 200, fill='#241a26', width=7)
        for q in ((1, 2) if kind != 'door' else (1,)): d.rectangle([X + 20 + (W - 40) * q / (3 if kind != 'door' else 2) - 4, Y + 20, X + 20 + (W - 40) * q / (3 if kind != 'door' else 2) + 4, Y + W - 12], fill='#3a2c2c')
        for q in ((1, 2, 3) if kind != 'door' else (1, 2, 3, 4)): d.rectangle([X + 20, Y + 20 + (W - 32) * q / (4 if kind != 'door' else 5) - 3, X + W - 20, Y + 20 + (W - 32) * q / (4 if kind != 'door' else 5) + 3], fill='#3a2c2c')
    save('windows', kuwahara(np.asarray(im.resize((256, 256), Image.LANCZOS)) / 255., 1))
@tex
def paint(): # small swatch sheet for props: 4 x 4 painted cells
    n = 256; c = 64; cols = ['#a8352c', '#d06a28', '#e8c65a', '#5f7d36', '#87a05a', '#3f5f74', '#6b4a72', '#d9cba6', '#c9a27c', '#4a3a34', '#ffd98a', '#2a2f3e', '#8a6a44', '#b9b2a0', '#c25a6a', '#1a1720']; f = fbm(n, 8, 5, 141); g = fbm(n, 30, 3, 142); img = np.zeros((n, n, 3))
    for i, h in enumerate(cols): b = np.array([int(h[k:k + 2], 16) / 255 for k in (1, 3, 5)]); y, x = i // 4 * c, i % 4 * c; v = (.86 + .34 * (f[y:y + c, x:x + c] - .5) + .22 * (g[y:y + c, x:x + c] - .5) + .16 * (1 - np.arange(c) / c)[:, None])[..., None]; img[y:y + c, x:x + c] = b * v
    save('paint', kuwahara(img, 1), 92)
@tex
def sky(): # blue hour, painted: peach still clinging to the west, one early moon, slow curling cloud
    W, H = 1024, 512; y, x = np.mgrid[0:H, 0:W]; u = x / W; el = 1 - y / H  # el 1 = overhead, 0 = horizon
    west = np.clip(np.cos((u - .5) * 2 * np.pi) * .5 + .5, 0, 1)**1.6; base = ramp(el, [(0, '#5b6f92'), (.12, '#42608c'), (.3, '#2a4478'), (.6, '#172a58'), (1, '#0d1738')]); glow = ramp(el, [(0, '#e6a071'), (.1, '#c98584'), (.22, '#7f7096'), (.42, '#33487c'), (1, '#0d1738')]); img = lerp(base, glow, west * np.clip(1.25 - el * 1.6, 0, 1))
    wx = fbm(W, 3, 4, 151, m=H) - .5; wy = fbm(W, 3, 4, 152, m=H) - .5; c = fbm(W, 5, 6, 153, m=H); c = ndi.map_coordinates(c, [np.clip(y * 1. + wy * 150, 0, H - 1), (x + wx * 240) % W], order=1); c = (c - c.min()) / np.ptp(c); m = np.clip((c - .52) * 4, 0, 1) * np.clip(1.2 - el * 1.1, 0, 1); lit = np.clip(.5 + (np.roll(c, 9, 0) - c) * 5, 0, 1); cl = lerp(ramp(lit, [(0, '#1f2f5c'), (.5, '#40578c'), (1, '#8494b4')]), ramp(lit, [(0, '#5c4a74'), (.5, '#b8788a'), (1, '#f4c096')]), west * np.clip(1.1 - el * 2, 0, 1)); img = lerp(img, cl, m * .8)
    r = rng(154); st = np.zeros((H, W))
    for _ in range(420): Y = int(r.random()**1.3 * H * .72); X = int(r.random() * W); st[Y, X] = r.uniform(.25, 1)
    st = np.maximum(st, ndi.gaussian_filter(st, .7, **WR) * 1.7); img = img + st[..., None] * np.array([1, .97, .85]) * (1 - m)[..., None] * np.clip(el * 2.2 - .5, 0, 1)[..., None]
    mx, my = .17 * W, .42 * H; d = np.hypot(x - mx, (y - my)); d2 = np.hypot(x - mx - 11, y - my + 5); img = img + (np.exp(-(d / 60)**2) * .16)[..., None] * np.array([.9, 1, 1]); moon = np.clip(24 - d, 0, 1); cres = moon * np.clip(d2 - 21, 0, 1); img = lerp(img, np.array([.99, .95, .80]) * (.88 + .12 * fbm(W, 32, 3, 155, m=H))[..., None], cres); img = lerp(img, img * .8 + np.array([.05, .07, .13]), moon * (1 - cres) * .7); save('sky', kuwahara(img, 2), 92)
@tex
def detail(): n = 256; g = fbm(n, 24, 4, 161); h = fbm(n, 60, 2, 162); v = .5 + .42 * (g - .5) + .3 * (h - .5) + (emboss(g * 3 + h * 2, .3) - .5) * .5; save('detail', np.repeat(v[..., None], 3, -1), 85)

# ---- the ground, painted as one 64 x 62 m canvas ---------------------------
@tex
def ground():
    P = json.load(open(os.path.join(HERE, 'map.json'))); N = 2048; X0, Z0, S = -33, -32, 66 / N  # metres per texel
    grass = np.zeros((256, 256, 3)); f = fbm(256, 6, 5, 201); im = Image.new('RGB', (512, 512), '#22361f'); d = ImageDraw.Draw(im); r = rng(202); GR = [(0, '#1a2c1e'), (.35, '#35502a'), (.65, '#5a7336'), (1, '#9ba452')]
    for k in range(7000): x, y = r.random(2) * 512; a = -1.57 + r.normal(0, .55); L = r.uniform(7, 17); c = hexmix(GR, np.clip(.12 + .62 * k / 7000 + .4 * (f[int(y / 2), int(x / 2)] - .5) + r.normal(0, .07), 0, 1)); [d.line([(x + ox, y + oy), (x + ox + L * math.cos(a), y + oy + L * math.sin(a))], fill=c, width=2) for ox in (-512, 0, 512) for oy in (-512, 0, 512)]
    grass = kuwahara(np.asarray(im.resize((256, 256), Image.LANCZOS)) / 255., 1)
    pts = rng(203).random((420, 2)) * 256; gravel = stones(256, pts, [(0, '#3a3038'), (.4, '#7a6a5c'), (.7, '#a8957a'), (1, '#dccba0')], 204, 3.4, crack='#5c4c44', rough=.25) * .7 + .3 * np.array([.52, .45, .37])
    r = rng(205); cob = [((i + .5 + (j % 2) * .5 + r.normal(0, .09)) * 32 % 256, (j + .5 + r.normal(0, .08)) * 32) for i in range(8) for j in range(8)]; paving = stones(256, cob, WARM, 206, 3.2, moss=.34); dirt = np.asarray(Image.open(f'{OUT}/soil.jpg').resize((256, 256), Image.LANCZOS)) / 255. * 1.15 if os.path.exists(f'{OUT}/soil.jpg') else grass
    tile = lambda t: np.tile(t, (N // 256, N // 256, 1)); big = fbm(N // 4, 5, 6, 207); big = np.kron(big, np.ones((4, 4))); big = ndi.uniform_filter(big, 5); wob = np.kron(fbm(N // 4, 40, 4, 208), np.ones((4, 4))); wob = ndi.uniform_filter(wob, 5) - .5
    img = tile(grass) * (.78 + .5 * big[..., None]) * lerp(np.ones(3), np.array([1.14, 1.0, .72]), np.clip(big * 1.6 - .7, 0, 1))
    yy, xx = np.mgrid[0:N, 0:N]; wx, wz = X0 + (xx + .5) * S, Z0 + (yy + .5) * S; lw = lambda sd: ndi.zoom(fbm(256, 9, 3, sd) - .5, 8, order=1); wxs, wzs, wx, wz = wx, wz, wx + lw(221) * 1.5, wz + lw(222) * 1.5; patchy = ndi.zoom(fbm(256, 14, 4, 223), 8, order=1)
    for p in P['paint']:
        k = ['grass', 'gravel', 'stone', 'dirt', 'leaves'].index(p['mat']); w = .30 if k in (1, 3, 4) else .12
        if 'rad' in p: dd = p['rad'] - np.hypot(wx - p['x'], wz - p['z'])
        elif k == 2: dd = np.minimum(np.minimum(wxs - p['x0'], p['x1'] - wxs), np.minimum(wzs - p['z0'], p['z1'] - wzs))
        else: dd = np.minimum(np.minimum(wx - p['x0'], p['x1'] - wx), np.minimum(wz - p['z0'], p['z1'] - wz))
        a = np.clip((dd + wob * (1.1 if k in (0, 1, 3, 4) else .7)) / w + .5, 0, 1)
        if k == 0: src = tile(grass) * (.85 + .4 * big[..., None])
        elif k == 1: src = tile(gravel) * (.82 + .3 * big[..., None])
        elif k == 2: src = tile(paving) * (.85 + .3 * big[..., None])
        elif k == 3: src = tile(dirt) * (.9 + .35 * big[..., None]); a = a * np.clip(1.5 - np.clip((patchy - .5) * 7, 0, 1.5), 0, 1)
        else: src = img * .8; a = a * .4
        img = lerp(img, src, a); rimd = np.exp(-((dd + wob * .9) / .22)**2) * (.34 if k in (1, 2, 3) else 0); img = img * (1 - rimd[..., None])  # painted lip where turf meets path
    wx, wz = wxs, wzs
    # radial setts around bell and fountain
    for cx, cz, R0, R1 in ((.6, .6, 2.5, 4.2), (21.5, -8.5, 3.0, 5.0), (-22, -4, 0, 2.7)):
        q = np.hypot(wx - cx, wz - cz); a = np.arctan2(wz - cz, wx - cx); rr = np.floor((q - R0) / .42); nn = np.maximum(6, np.round((R0 + rr * .42 + .2) * 2 * np.pi / .5)); fa = (a / (2 * np.pi) + .5 + rr * .37 / nn) * nn; e = np.minimum(np.minimum((q - R0) / .42 % 1, 1 - (q - R0) / .42 % 1) * .42, np.minimum(fa % 1, 1 - fa % 1) * .5); tone = np.sin(np.floor(fa) * 12.9898 + rr * 78.233) * 43758.5 % 1; m = (q > R0) & (q < R1); c = ramp(.42 + .3 * tone + .3 * wob + .25 * np.clip(e / .07, 0, 1) - .1, WARM); c = lerp(c, np.array([.13, .12, .15]), np.clip(1.5 - e / .025, 0, 1) * .85); img = np.where(m[..., None], c * (.85 + .3 * big[..., None]), img)
    # dirt and damp gathering along walls and hedges; fallen leaves; petals under the pergola
    foot = Image.new('L', (N, N), 0); df = ImageDraw.Draw(foot)
    for s in P['solids']:
        if s['y0'] > .3 or s['y1'] < 0.3 or s['k'] in ('tunnelwall', 'slab') or s.get('see'): continue
        if s['t'] == 'c': df.ellipse([(s['x'] - s['rad'] - X0) / S, (s['z'] - s['rad'] - Z0) / S, (s['x'] + s['rad'] - X0) / S, (s['z'] + s['rad'] - Z0) / S], fill=255)
        else: c, q = math.cos(s['r']), math.sin(s['r']); df.polygon([((s['x'] + a * s['hx'] * c - b * s['hz'] * q - X0) / S, (s['z'] + a * s['hx'] * q + b * s['hz'] * c - Z0) / S) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))], fill=255)
    fa = np.asarray(foot) / 255.; near = np.clip(ndi.gaussian_filter(fa, 11) * 2.0, 0, 1) * (.7 + wob); img = lerp(img, img * np.array([.62, .72, .58]), near * .75)
    out = Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8)); d = ImageDraw.Draw(out); r = rng(209); sp = lambda x, z: ((x - X0) / S, (z - Z0) / S)
    for t in [p for p in P['props'] if p['p'] == 'appletree']:
        for _ in range(130): a, q = r.random() * 6.28, abs(r.normal(0, 1.3)); x, y = sp(t['x'] + math.cos(a) * q, t['z'] + math.sin(a) * q); leaf(d, x, y, r.uniform(4, 8), r.uniform(3, 5), r.random() * 6.28, hexmix([(0, '#5a4a26'), (.5, '#a8762e'), (1, '#d9a848')], r.random()))
        for _ in range(5): a, q = r.random() * 6.28, r.uniform(.5, 2); x, y = sp(t['x'] + math.cos(a) * q, t['z'] + math.sin(a) * q); d.ellipse([x - 2.5, y - 2.5, x + 2.5, y + 2.5], fill='#9c3a2c'); d.point((x - 1, y - 1), fill='#e58a5a')
    for _ in range(5200):
        x, z = r.uniform(-32, 32), r.uniform(-26, 30); u, v = sp(x, z); k = near[int(v), int(u)]
        if r.random() < .12 + k: leaf(d, u, v, r.uniform(3, 7), r.uniform(2, 4), r.random() * 6.28, hexmix([(0, '#3c4a24'), (.4, '#7d6a2c'), (.8, '#b98a3c'), (1, '#d8b45a')], r.random()))
    for _ in range(900): x, z = r.uniform(15, 31), r.uniform(-26, -21); u, v = sp(x, z); d.ellipse([u - 1.4, v - 1, u + 1.4, v + 1], fill=hexmix([(0, '#6f5aa0'), (1, '#c8b4e0')], r.random()))
    for _ in range(420): # wild flowers in open grass
        x, z = r.uniform(-32, 32), r.uniform(8, 30); u, v = sp(x, z); c = np.asarray(out.getpixel((int(u), int(v)))); 
        if c[1] > c[0] * 1.1: k = r.integers(0, 3); [d.ellipse([u + a - 1.6, v + b - 1.6, u + a + 1.6, v + b + 1.6], fill=['#e6dcb8', '#c9a7d8', '#e8c860'][k]) for a, b in ((-2, 0), (2, 0), (0, -2), (0, 2))]; d.ellipse([u - 1, v - 1, u + 1, v + 1], fill='#c98a30')
    out.save(f'{OUT}/ground.jpg', quality=86)

def run(n): T[n](); return n
if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True); names = [a for a in sys.argv[1:] if a in T] or list(T)
    if 'soil' in names: run('soil'); names.remove('soil')
    with ProcessPoolExecutor(4) as ex:
        for f in [ex.submit(run, n) for n in sorted(names, key=lambda n: n != 'ground')]: f.result()
    print('painted', len(names) + 1)
