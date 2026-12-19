"""Builds public/tex from assets-src. Run: python -I tools/build_textures.py <project root> [moons|maps|sky|all]"""
import sys, site, os, json
sys.path.append(site.getusersitepackages())
import numpy as np
from PIL import Image, ImageFilter
Image.MAX_IMAGE_PIXELS = None
ROOT = sys.argv[1]; WHAT = sys.argv[2] if len(sys.argv) > 2 else 'all'
SRC = os.path.join(ROOT, 'assets-src'); OUT = os.path.join(ROOT, 'public', 'tex'); os.makedirs(OUT, exist_ok=True)

def save(arr, name, q=90):
    im = arr if isinstance(arr, Image.Image) else Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))
    p = os.path.join(OUT, name + '.webp'); im.save(p, quality=q, method=5); print(name, im.size, os.path.getsize(p) // 1024, 'KB')

# ---------- procedural terrain on the sphere ----------
def sphere(W, H):
    lon = (np.arange(W) + .5) / W * 2 * np.pi - np.pi; lat = np.pi / 2 - (np.arange(H) + .5) / H * np.pi
    lon, lat = np.meshgrid(lon, lat)
    return np.stack([np.cos(lat) * np.cos(lon), np.sin(lat), -np.cos(lat) * np.sin(lon)], -1).astype(np.float32)

def vnoise(p, seed):
    i = np.floor(p).astype(np.int64); f = p - i; f = f * f * f * (f * (f * 6 - 15) + 10)
    def h(x, y, z):
        n = (x * 374761393 + y * 668265263 + z * 2147483647 + seed * 1274126177) & 0xffffffff
        n = ((n ^ (n >> 13)) * 1274126177) & 0xffffffff; n = ((n ^ (n >> 16)) * 2246822519) & 0xffffffff
        return (n ^ (n >> 15)).astype(np.float32) / 4294967295.0
    x, y, z = i[..., 0], i[..., 1], i[..., 2]; fx, fy, fz = f[..., 0], f[..., 1], f[..., 2]
    l = lambda a, b, t: a + (b - a) * t
    return l(l(l(h(x,y,z),h(x+1,y,z),fx), l(h(x,y+1,z),h(x+1,y+1,z),fx), fy),
             l(l(h(x,y,z+1),h(x+1,y,z+1),fx), l(h(x,y+1,z+1),h(x+1,y+1,z+1),fx), fy), fz)

def fbm(p, seed, f0=2., octv=8, gain=.55, ridge=False):
    s = np.zeros(p.shape[:2], np.float32); a = 1.; t = 0.; f = f0
    for o in range(octv):
        n = vnoise(p * f + 17.3 * o, seed + o * 101)
        if ridge: n = 1 - np.abs(2 * n - 1)
        s += a * n; t += a; a *= gain; f *= 2.03
    return s / t

def craters(W, H, n, seed, rmax=.16, rmin=.006, rays=.06):
    rng = np.random.default_rng(seed); P = sphere(W, H); out = np.zeros((H, W), np.float32)
    u = rng.random(n); rad = rmin * (1 - u * (1 - (rmin / rmax) ** 1.8)) ** (-1 / 1.8)
    for r in np.sort(rad)[::-1]:
        v = rng.normal(size=3); v /= np.linalg.norm(v); lat = np.arcsin(v[1]); R = r * 2.2
        y0 = int(max(0, (np.pi/2 - lat - R) / np.pi * H)); y1 = int(min(H, (np.pi/2 - lat + R) / np.pi * H + 1))
        c = max(.02, np.cos(min(np.pi/2 - .01, abs(lat) + R))); lon = np.arctan2(-v[2], v[0]); hw = min(np.pi, R / c)
        xs = np.arange(int((lon - hw + np.pi) / (2*np.pi) * W), int((lon + hw + np.pi) / (2*np.pi) * W) + 1) % W
        if len(xs) > W: xs = np.arange(W)
        sub = P[y0:y1][:, xs]; d = np.arccos(np.clip(sub @ v.astype(np.float32), -1, 1)) / r
        floor = np.where(d < 1, (d ** 3 - 1) * .55, 0); rim = np.exp(-((d - 1) / .16) ** 2) * .75
        ej = np.exp(-np.maximum(d - 1, 0) * 2.2) * (d > 1) * .25
        depth = min(1, .35 + r * 6)
        k = np.clip(1.2 - d, 0, 1); cur = out[y0:y1][:, xs]
        out[np.ix_(np.arange(y0, y1), xs)] = cur * (1 - .6 * np.clip(k * 3, 0, 1)) + (floor + rim + ej) * depth
    return out

def terrain(W, H, seed, ncr=2600, rough=.5, rmax=.16):
    """airbrush-style shaded relief (sunlight from the west) over a soft albedo mottling, like the USGS maps it sits beside"""
    P = sphere(W, H); b = fbm(P, seed, 1.7, 9); b = (b - b.mean()) / b.std()
    h = fbm(P, seed + 7, 9, 7, .58) * .35
    if ncr: h = h + craters(W, H, ncr * 3, seed, rmax, .0035) * .16
    cl = np.maximum(.12, np.sqrt(1 - P[..., 1:2] ** 2))[..., 0]
    s = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / cl * (W / 2048); s = s / (s.std() + 1e-6); s = np.tanh(s * .55) * 1.5
    g = b * rough + s * .8
    return (g - g.mean()) / (g.std() + 1e-6)

def blur(a, r):
    pad = int(r * 3); b = np.concatenate([a[:, -pad:], a, a[:, :pad]], 1)
    im = Image.fromarray(b.astype(np.float32), 'F' if False else None).filter(ImageFilter.GaussianBlur(r)) if False else None
    # separable gaussian via numpy (wraps in longitude)
    k = np.exp(-.5 * (np.arange(-pad, pad + 1) / r) ** 2); k /= k.sum()
    f = np.fft.rfft(a, axis=1); kk = np.zeros(a.shape[1]); kk[:pad+1] = k[pad:]; kk[-pad:] = k[:pad]
    a = np.fft.irfft(f * np.fft.rfft(kk)[None], n=a.shape[1], axis=1)
    e = np.pad(a, ((pad, pad), (0, 0)), 'edge'); n = e.shape[0]; kk = np.zeros(n); kk[:pad+1] = k[pad:]; kk[-pad:] = k[:pad]
    return np.fft.irfft(np.fft.rfft(e, axis=0) * np.fft.rfft(kk)[:, None], n=n, axis=0)[pad:-pad].astype(np.float32)

def ramp(g, *stops):
    xs = [s[0] for s in stops]; return np.stack([np.interp(g, xs, [s[1][c] for s in stops]) for c in range(3)], -1)

# ---------- moons ----------
W, H = 2048, 1024
def load(n): return np.asarray(Image.open(os.path.join(SRC, 'moons', n + '.jpg')).convert('RGB').resize((W, H), Image.LANCZOS)).astype(np.float32)

def fill(n, mode, ncr, seed, rmax=.12, rough=.6, lo=3, hi=97, white=205, soft=4.5):
    """returns 0..1 grey map with unimaged areas replaced by matched terrain"""
    g = load(n).mean(-1)
    if mode == 'white':
        flat = blur(np.abs(g - blur(g, 3)), 7); bad = ((g > white) & (flat < soft)).astype(np.float32)
    elif mode == 'black': bad = (blur((g < 14).astype(np.float32), 2) > .25).astype(np.float32)
    else: bad = np.zeros_like(g)
    bad = (blur(bad, 6) > .12).astype(np.float32); m = np.clip(blur(bad, 10), 0, 1); m = np.maximum(m, bad * .0 + np.clip(blur(bad, 5) * 1.5, 0, 1))
    ok = bad < .5; a, b = np.percentile(g[ok], [lo, hi]); g = (g - a) / (b - a)
    t = terrain(W, H, seed, ncr, rough, rmax); t = t * g[ok].std() * .85 + g[ok].mean()
    return np.clip(g * (1 - m) + t * m, 0, 1.15)

def moons():
    R = lambda n, g, *s: save(ramp(g, *s), n)
    R('callisto', fill('callisto', 'white', 5200, 3), (0, (46, 38, 32)), (.5, (104, 90, 76)), (1, (206, 192, 172)))
    g = fill('europa', 'none', 0, 4, lo=1, hi=90); R('europa', g, (0, (104, 60, 40)), (.45, (170, 130, 100)), (.8, (222, 206, 184)), (1, (244, 240, 230)))
    R('ganymede', fill('ganymede', 'none', 0, 5), (0, (58, 48, 41)), (.5, (134, 120, 104)), (1, (228, 220, 206)))
    R('dione', fill('dione', 'white', 4200, 6), (0, (92, 92, 94)), (.5, (166, 166, 165)), (1, (240, 240, 238)))
    R('enceladus', fill('enceladus', 'white', 900, 7, .05, .9), (0, (158, 176, 192)), (.5, (222, 230, 238)), (1, (253, 254, 255)))
    R('iapetus', fill('iapetus', 'none', 0, 8), (0, (30, 21, 15)), (.4, (112, 92, 72)), (1, (232, 224, 208)))
    R('mimas', fill('mimas', 'white', 7000, 9, .09), (0, (78, 78, 80)), (.5, (150, 150, 150)), (1, (226, 226, 225)))
    R('rhea', fill('rhea', 'none', 0, 10) * .55 + .45 * np.clip(terrain(W, H, 110, 6000, .4, .09) * .22 + .5, 0, 1), (0, (90, 86, 82)), (.5, (160, 156, 150)), (1, (234, 232, 228)))
    R('tethys', fill('tethys', 'white', 5600, 11, .1), (0, (100, 100, 102)), (.5, (182, 181, 179)), (1, (242, 242, 240)))
    R('ariel', fill('ariel', 'black', 3000, 12, .07), (0, (74, 72, 72)), (.5, (140, 136, 133)), (1, (222, 219, 214)))
    R('miranda', fill('miranda', 'black', 3600, 13, .09), (0, (70, 70, 72)), (.5, (132, 131, 131)), (1, (208, 208, 208)))
    R('umbriel', fill('umbriel', 'black', 4200, 14, .12), (0, (34, 33, 33)), (.5, (74, 72, 71)), (1, (136, 133, 130)))
    R('titania', fill('titania', 'black', 3600, 15, .12), (0, (62, 55, 50)), (.5, (122, 111, 103)), (1, (204, 192, 182)))
    R('oberon', fill('oberon', 'black', 4200, 16, .12), (0, (50, 42, 38)), (.5, (104, 90, 82)), (1, (188, 170, 158)))
    R('phobos', fill('phobos', 'none', 0, 17), (0, (34, 30, 27)), (.5, (84, 75, 67)), (1, (146, 133, 120)))
    R('deimos', fill('deimos', 'none', 0, 18), (0, (58, 51, 44)), (.5, (112, 101, 88)), (1, (174, 161, 144)))
    # Io: fill the black poles, pull saturation back toward calibrated colour
    io = load('io'); bad = (blur((io.max(-1) < 46).astype(np.float32), 4) > .2).astype(np.float32); m = np.clip(blur(bad, 8) * 1.4, 0, 1)[..., None]
    t = terrain(W, H, 19, 500, .9, .04)[..., None] * 16; io = io * (1 - m) + (np.array([112, 92, 52]) + t) * m
    l = io.mean(-1, keepdims=True); io = l + (io - l) * .78; save(np.clip((io / 255), 0, 1) ** .82 * 255 * np.array([1.0, .985, .95]), 'io')
    # Titan: haze tops with a faint hemispheric boundary
    P = sphere(W, H); n = fbm(P * np.array([1, 5, 1], np.float32), 21, 1.5, 5); lat = P[..., 1]
    save(ramp(np.clip(.5 + .16 * np.tanh(lat * 3) + (n - .5) * .22, 0, 1), (0, (196, 132, 52)), (1, (238, 184, 96))), 'titan')
    # Triton: pink nitrogen cap, cantaloupe terrain, the real Voyager 2 strip where it exists
    tr = load('triton'); r1 = terrain(W, H, 31, 2600, .25, .035) * .2 + .62; r2 = fbm(P, 32, 3, 8); edge = np.clip((.02 - P[..., 1] + (r2 - .5) * .9) * 3.2, 0, 1)
    north = ramp(np.clip((r1 - .45) * 2.4 + (r2 - .5), 0, 1), (0, (122, 116, 110)), (1, (206, 200, 188))); streak = fbm(P * np.array([1, 3, 1], np.float32), 33, 8, 5)
    south = ramp(np.clip(r2 * 1.4 - .2 - np.clip(streak - .62, 0, 1) * 3, 0, 1), (0, (150, 118, 108)), (.5, (224, 198, 186)), (1, (246, 230, 220)))
    syn = north * (1 - edge[..., None]) + south * edge[..., None]; ok = (blur((tr.max(-1) > 40).astype(np.float32), 5) > .97).astype(np.float32); m = np.clip(blur(ok, 12), 0, 1)[..., None] * .8
    tl = tr.mean(-1, keepdims=True); tl = (tl - tl[ok > .5].mean()) * .9; save(syn + tl * m, 'triton')
    pl = load('pluto'); l = pl.mean(-1, keepdims=True); save(np.clip(l + (pl - l) * .6 - (l - 150) * .22, 0, 255) * .93, 'pluto')
    ch = load('charon'); l = ch.mean(-1, keepdims=True); cap = np.clip((P[..., 1] - .72 + (r2 - .5) * .3) * 5, 0, 1)[..., None]
    c = (l + (ch - l) * .35) * np.array([1.12, 1.1, 1.08]); save(c * (1 - cap * .5) + np.array([116, 70, 52]) * cap * .5, 'charon')
    # dwarf planets / asteroids never mapped (or only at low resolution): physically-coloured terrain
    def synth(n, seed, ncr, rough, rmax, *s): save(ramp(np.clip(terrain(1024, 512, seed, ncr, rough, rmax) * .17 + .5, 0, 1), *s), n)
    synth('ceres', 41, 5200, .6, .11, (0, (50, 48, 46)), (.5, (96, 93, 89)), (.86, (150, 147, 142)), (1, (235, 235, 232)))
    synth('vesta', 42, 4200, .8, .16, (0, (82, 78, 72)), (.5, (146, 140, 130)), (1, (216, 210, 198)))
    synth('eris', 43, 900, 1.2, .07, (0, (186, 182, 178)), (.5, (222, 220, 217)), (1, (250, 249, 247)))
    synth('makemake', 44, 1200, 1.3, .08, (0, (128, 78, 56)), (.5, (186, 134, 106)), (1, (232, 198, 172)))
    synth('haumea', 45, 1200, 1.1, .08, (0, (150, 150, 152)), (.5, (205, 205, 206)), (1, (244, 244, 246)))
    synth('sedna', 46, 1600, 1.0, .08, (0, (92, 38, 24)), (.5, (150, 70, 44)), (1, (206, 122, 86)))
    synth('nucleus', 47, 1400, 1.1, .12, (0, (22, 20, 18)), (.5, (46, 42, 38)), (1, (92, 85, 78)))
    synth('proteus', 48, 4200, .6, .18, (0, (44, 42, 41)), (.5, (82, 79, 77)), (1, (134, 130, 127)))

# ---------- planets ----------
def maps():
    M = os.path.join(SRC, 'maps'); op = lambda f: Image.open(os.path.join(M, f))
    def two(f, n, q=88, mode='RGB', hiw=None):
        im = op(f).convert(mode)
        if hiw and im.width > hiw: im = im.resize((hiw, hiw // 2), Image.LANCZOS)
        if im.width > 2048: save(im, n + '_hi', q)
        save(im.resize((2048, 1024), Image.LANCZOS) if im.width > 2048 else im, n)
    for f, n, mo in [('8k_sun.jpg','sun','RGB'),('8k_mercury.jpg','mercury','RGB'),('4k_venus_atmosphere.jpg','venus','RGB'),('8k_earth_daymap.jpg','earth','RGB'),
        ('8k_earth_nightmap.jpg','earth_night','RGB'),('8k_earth_clouds.jpg','earth_clouds','L'),('8k_moon.jpg','moon','RGB'),('8k_mars.jpg','mars','RGB'),
        ('8k_jupiter.jpg','jupiter','RGB'),('8k_saturn.jpg','saturn','RGB'),('2k_uranus.jpg','uranus','RGB'),('2k_neptune.jpg','neptune','RGB')]:
        if os.path.exists(os.path.join(M, f)): two(f, n, 86, mo)
        else: print('missing', f)
    # normal.xy + ocean mask in one texture
    nm = np.asarray(op('earth_normal_2048.jpg').convert('RGB')); sp = np.asarray(op('earth_specular_2048.jpg').convert('L'))
    save(np.stack([nm[..., 0], nm[..., 1], sp], -1), 'earth_aux', 94)
    r = np.asarray(op('8k_saturn_ring_alpha.png').convert('RGBA')).astype(np.float32).mean(0)[None]
    Image.fromarray(np.repeat(r, 4, 0).astype(np.uint8), 'RGBA').resize((4096, 4), Image.LANCZOS).save(os.path.join(OUT, 'saturn_ring.png'))

def sky():
    f = os.path.join(SRC, 'maps', '8k_stars_milky_way.jpg')
    if os.path.exists(f):   # strip the painted stars; the catalogue supplies real ones
        im = Image.open(f).convert('RGB').resize((4096, 2048), Image.LANCZOS).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.MedianFilter(7))
        a = np.asarray(im).astype(np.float32)[::-1]   # the source is stored south-up
        a = np.stack([blur(a[..., c], 2.2) for c in range(3)], -1); l = a.mean(-1); H_, W_ = l.shape
        y, x = np.mgrid[0:H_, 0:W_]; b_ = (.5 - (y + .5) / H_) * 180; lo = np.abs((x + .5) / W_ - .5) * 360
        P = sphere(W_, H_); rot = np.array([[.36, .48, -.8], [-.8, .6, 0], [.48, .64, .6]], np.float32); P = P @ rot; w = np.stack([fbm(P, 70 + k, 4, 6, .6) for k in range(3)], -1) - .5; n = fbm(P @ rot + w * .5, 77, 5, 9, .6); d = 1 - np.abs(fbm(P + w * .9, 78, 6, 9, .58) - fbm(P @ rot + w * .9, 79, 6, 9, .58)) * 5   # unresolved star clouds and dust lanes along the plane
        wid = 7.5 + 9 * np.exp(-(lo / 26) ** 2); band = np.exp(-(np.abs(b_ + (n - .5) * 7) / wid) ** 1.5) * (.34 + .66 * np.exp(-(lo / 62) ** 2))
        Q = np.stack([P[..., i] for i in range(3)], -1) + w * .22; f1 = fbm(Q, 91, 7, 9, .60); f2 = fbm(Q @ rot, 92, 14, 8, .62); m = np.clip((f1 * .65 + f2 * .35 - .44) / .20, 0, 1); m = m * m * (3 - 2 * m); lane = np.exp(-((b_ - .6 - (n - .5) * 9) / (2.2 + 2.6 * np.exp(-(lo / 60) ** 2))) ** 2); dust = np.clip(lane * (.30 + .85 * m) + .35 * m * np.exp(-(b_ / 9) ** 2), 0, 1); glow = band * (.45 + 1.1 * n) * (1 - .80 * dust)
        g = np.clip(l / 70, 0, 1) ** .85; warm = np.exp(-(lo / 42) ** 2)[..., None]
        tint = np.array([.80, .87, 1.0]) * (1 - warm) + np.array([1.0, .88, .70]) * warm
        c = (g[..., None] * .55 * (1 - .62 * dust[..., None]) * (a / (l[..., None] + 1) * .5 + .5) + glow[..., None] * .46 * tint) * 255
        c += np.random.default_rng(1).uniform(-.5, .5, c.shape); save(c, 'milkyway', 93)
    S = os.path.join(SRC, 'sky'); st = json.load(open(os.path.join(S, 'stars.6.json'), encoding='utf8')); nm = json.load(open(os.path.join(S, 'starnames.json'), encoding='utf8'))
    rows = []; names = []
    for q in st['features']:
        ra, dec = q['geometry']['coordinates']; p = q['properties']; bv = p.get('bv') or '0.6'
        rows += [round(ra, 3), round(dec, 3), round(float(p['mag']), 2), round(float(bv), 2)]
        n = nm.get(str(q['id']), {}).get('name')
        if n and float(p['mag']) < 2.3: names.append([n, round(ra, 3), round(dec, 3), float(p['mag'])])
    L = json.load(open(os.path.join(S, 'constellations.lines.json'), encoding='utf8')); C = json.load(open(os.path.join(S, 'constellations.json'), encoding='utf8'))
    lines = [[[round(a, 2) for a in pt] for pt in seg] for q in L['features'] for seg in q['geometry']['coordinates']]
    con = [[q['properties']['name'], *[round(a, 2) for a in q['geometry']['coordinates'][:2]], int(q['properties'].get('rank') or 3)] for q in C['features']]
    json.dump(dict(stars=rows, names=names, lines=lines, con=con), open(os.path.join(ROOT, 'public', 'sky.json'), 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
    print('stars', len(rows) // 4, 'names', len(names), 'lines', len(lines), 'con', len(con))

if WHAT in ('moons', 'all'): moons()
if WHAT in ('maps', 'all'): maps()
if WHAT in ('sky', 'all'): sky()
