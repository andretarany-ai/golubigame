"""Рисует атлас сизого голубя: каждое перо кладётся отдельно, внахлёст от хвоста к голове.
Запуск: python3 tools/pigeon_textures.py  ->  public/assets/pigeon/{color,normal,orm}.webp
orm: R = маска перелива, G = шероховатость, B = затенение."""
import json, os, sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
S = 2048
rng = np.random.default_rng(11)
col = np.zeros((S, S, 3), np.float32) + np.array([.45, .48, .53], np.float32)
hgt = np.zeros((S, S), np.float32)          # миллиметры
nsc = np.full((S, S), 6.0, np.float32)      # пикселей на мм
rough = np.full((S, S), 0.72, np.float32)
irid = np.zeros((S, S), np.float32)
ao = np.ones((S, S), np.float32)
c8 = lambda *a: np.array(a, np.float32) / 255
ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
mix = lambda a, b, t: a + (b - a) * np.asarray(t)[..., None]

def noise(h, w, s, seed):
    r = np.random.default_rng(seed).standard_normal((h, w)).astype(np.float32)
    g = gaussian_filter(r, s, mode='wrap'); return g / g.std()

def stamp(cx, cy, L, W, ang, color, px, box, tip=0.5, edge=0.10, lift=0.35, barb=1.0, ir=0, ro=0.72, fringe=0.06, seed=0):
    """Перо: основание в (cx,cy), кончик уходит по ang. L, W в пикселях (Lx,Ly масштаб в px=(pxx,pxy) на мм)."""
    pxx, pxy = px
    R = int(max(L * pxx, L * pxy, W * pxy) + 4)
    x0, x1 = max(box[0], int(cx - R)), min(box[2], int(cx + R)); y0, y1 = int(cy - R), int(cy + R)
    if x1 <= x0: return
    yy = np.arange(y0, y1); Y, X = np.meshgrid(yy, np.arange(x0, x1), indexing='ij')
    dx = (X - cx) / pxx; dy = (Y - cy) / pxy
    ca, sa = np.cos(ang), np.sin(ang)
    a = (dx * ca + dy * sa) / L; b = (-dx * sa + dy * ca) / (W / 2)
    # контур: узкое основание, полный кончик
    half = np.where(a < tip, 0.55 + 0.45 * ss(-0.1, tip, a), np.sqrt(np.clip(1 - np.clip((a - tip) / (1 - tip), 0, None) ** 2.2, 0, 1)))
    e = half - np.abs(b)
    m = (a > -0.05) & (a < 1) & (e > 0)
    if not m.any(): return
    if box[4]:  # замкнуто по вертикали
        H = box[3] - box[1]; Yw = box[1] + (Y - box[1]) % H
    else:
        m &= (Y >= box[1]) & (Y < box[3]); Yw = np.clip(Y, box[1], box[3] - 1)
    am = np.minimum(e * W * 0.5 * min(pxx, pxy), (1 - a) * L * pxx); al = np.clip(am, 0, 1) * m
    aa, bb = a, b
    d = np.minimum(e * (W / 2), (1 - aa) * L)           # мм до края
    fr = np.exp(-d / max(edge * W, 1e-3))
    bl = np.sin((aa * L + np.abs(bb) * W * 0.5 * 1.1) * 7.5 + np.sin(bb * 9 + seed) * 0.6)
    rach = np.exp(-(bb * W * 0.5 / 0.22) ** 2) * (1 - aa)
    shade = 1 + fringe * fr - 0.10 * ss(0.55, 0.0, aa) + 0.018 * bl * barb - 0.05 * rach
    c = color * shade[..., None]
    A = al[..., None]
    iy, ix = Yw, X
    # тень под кончиком на нижних перьях
    col[iy, ix] = col[iy, ix] * (1 - A) + c * A
    h = lift * (0.35 + 0.65 * aa) * (1 - 0.55 * bb ** 2) + 0.012 * bl * barb + 0.05 * rach - lift * 0.35 * fr
    hgt[iy, ix] = hgt[iy, ix] * (1 - al) + h * al
    rough[iy, ix] = rough[iy, ix] * (1 - al) + (ro - 0.05 * fr) * al
    irid[iy, ix] = irid[iy, ix] * (1 - al) + ir * al
    ao[iy, ix] = ao[iy, ix] * (1 - al) + (0.80 + 0.20 * ss(0.25, 0.85, aa)) * al

# ---------------- корпус: x вдоль (хвост -> клюв), y вокруг (0 и 1 — брюхо, 0.5 — спина) ----------------
B = np.array(json.load(open(os.path.join(ROOT, 'client/pigeon/shape.json')))['body'], np.float32)
seg = np.r_[0, np.cumsum(np.hypot(np.diff(B[:, 0]), np.diff(B[:, 1])))]; LEN = seg[-1] * 1000; U = seg / seg[-1]
circ = lambda u: 2 * np.pi * np.sqrt((np.interp(u, U, B[:, 3]) ** 2 + np.interp(u, U, (B[:, 4] + B[:, 5]) / 2) ** 2) / 2) * 1000
BH = 1024
def body_color(u, v):
    """u вдоль, v вокруг; возвращает цвет, перелив, шероховатость."""
    back = 1 - np.abs(v - 0.5) * 2                       # 1 на спине, 0 на брюхе
    mantle, rump, belly = c8(136, 143, 153), c8(208, 211, 214), c8(134, 142, 154)
    breast, neck, head = c8(98, 97, 112), c8(47, 60, 62), c8(80, 88, 101)
    c = mix(belly, mantle, ss(0.35, 0.7, back))
    c = mix(c, rump, ss(0.40, 0.30, u) * ss(0.45, 0.75, back) * ss(0.05, 0.12, u))
    c = mix(c, c8(112, 120, 133), ss(0.10, 0.02, u))
    c = mix(c, breast, ss(0.46, 0.58, u - 0.05 * back))
    c = mix(c, neck, ss(0.56, 0.66, u))
    c = mix(c, head, ss(0.765, 0.815, u))
    c = mix(c, c8(92, 99, 111), ss(0.90, 0.97, u))
    ir = ss(0.50, 0.60, u) * ss(0.81, 0.765, u)
    ir = np.maximum(ir, 0.35 * ss(0.42, 0.52, u) * ss(0.7, 0.3, back) * ss(0.8, 0.76, u))
    return c, ir
xx = (np.arange(S) + 0.5) / S; yv = (np.arange(BH) + 0.5) / BH
VV, UU = np.meshgrid(yv, xx, indexing='ij')
cc, ii = body_color(UU, VV); col[:BH] = cc; irid[:BH] = ii
fsize = lambda u: np.interp(u, [0, 0.1, 0.35, 0.5, 0.6, 0.7, 0.78, 0.84, 0.92, 1], [13, 13, 12, 10.5, 8.5, 6.5, 4.2, 2.7, 2.0, 1.4])
u, n = 0.0, 0
pxx = S / LEN
while u < 1.02:
    L = float(fsize(min(u, 1))); C = float(circ(min(u, 0.985))); pxy = BH / C
    W = L * 0.86; cnt = max(8, int(C / (W * 0.62))); off = rng.random()
    for k in range(cnt):
        v = ((k + off + rng.normal(0, 0.12)) / cnt) % 1; uu = u + rng.normal(0, 0.10) * L / LEN
        c, i = body_color(np.array(min(max(uu - L * 0.35 / LEN, 0), 1)), np.array(v))
        soft = float(np.interp(uu, [0, 0.5, 0.75, 1], [1, 0.9, 0.8, 0.45]))
        stamp((uu + L * 0.5 / LEN) * S, v * BH, L * rng.uniform(0.92, 1.1), W * rng.uniform(0.92, 1.08), np.pi + rng.normal(0, 0.07), np.asarray(c, np.float32) * rng.normal(1, 0.022), (pxx, pxy), (0, 0, S, BH, True),
              lift=0.30 * soft * min(1, L / 9), fringe=0.055 * soft, ir=float(i), ro=0.74 - 0.20 * float(i), seed=n, barb=min(1, L / 7)); n += 1
    u += L * 0.40 / LEN
nsc[:BH] = np.minimum(pxx, BH / np.array([circ(min(q, 0.985)) for q in xx]))[None, :] * 0.5 + pxx * 0.5
print('перьев на корпусе', n)

# ---------------- сложенное крыло: x от плеча к кончику, y сверху вниз ----------------
WX, WY, WW, WH = 0, 1024, 1024, 512
pw = (WW / 215.0, WH / 92.0); box = (WX, WY, WX + WW, WY + WH, False)
light, bar, dark = c8(150, 157, 167), c8(38, 38, 44), c8(66, 68, 76)
def wing_color(s, q):
    c = light * np.asarray(1.02 - 0.07 * q)[..., None]
    sl = s + (q - 0.5) * 0.11                            # перевязи идут наклонно
    e = 0.008
    b1 = ss(0.445 - e, 0.445 + e, sl) * ss(0.515 + e, 0.515 - e, sl) * ss(0.10, 0.22, q)
    b2 = ss(0.605 - e, 0.605 + e, sl) * ss(0.705 + e, 0.705 - e, sl) * ss(0.02, 0.08, q)
    c = mix(c, bar, b1); c = mix(c, bar, b2)
    return mix(c, dark, ss(0.735, 0.80, s - 0.10 * (0.5 - q)))
gs, gq = np.meshgrid((np.arange(WW) + .5) / WW, (np.arange(WH) + .5) / WH)
col[WY:WY + WH, WX:WX + WW] = wing_color(gs, gq)
def wing_rows(rows):
    for s0, L, W, ang, li, step in rows:
        qn = int(92 / (W * step)); off = rng.random()
        for k in range(-1, qn + 2):
            q = (k + off) / qn; s = s0 + rng.normal(0, 0.006) - (q - 0.5) * 0.11
            tipc = wing_color(np.array(np.clip(s + L * 0.8 / 215, 0, 1)), np.array(np.clip(q, 0, 1)))
            stamp(WX + s * WW, WY + q * WH, L * rng.uniform(.95, 1.06), W, ang + rng.normal(0, 0.035), np.asarray(tipc, np.float32) * rng.normal(1, 0.018), pw, box,
                  lift=li, fringe=0.05, edge=0.07, ro=0.64, seed=k)
# маховые (длинные), затем кроющие всё мельче к плечу; цвет берём по месту, чтобы перевязи были ровными
base = col.copy()
rows = [(0.62 - 0.0 * i, 86, 13, 0.0, 0.7, 0.62) for i in range(1)] + [(0.52, 60, 13, 0.02, 0.65, 0.66), (0.43, 46, 14, 0.04, 0.6, 0.66), (0.34, 34, 13, 0.05, 0.5, 0.66)]
rows += [(0.27 - 0.052 * i, 20 - 1.6 * i, 12.5 - 1.1 * i, 0.06, 0.38, 0.64) for i in range(7)]
wing_rows(rows)
w = np.s_[WY:WY + WH, WX:WX + WW]
lum = (col[w].mean(-1) / np.maximum(gaussian_filter(col[w].mean(-1), 14), 1e-3))
wn = noise(WH, WW, 3, 5) * 0.0018
sq = wing_color(gs + wn, gq)
col[w] = sq * np.clip(lum, 0.82, 1.14)[..., None]
nsc[w] = pw[0]

# ---------------- раскрытое крыло: кроющие сверху и снизу ----------------
def covert(X, Y, under):
    n = 512; box = (X, Y, X + n, Y + n, False); p = (n / 260.0, n / 75.0)  # x вдоль размаха, y от передней кромки к задней
    base = c8(214, 217, 220) if under else c8(150, 157, 167)
    col[Y:Y + n, X:X + n] = base
    for r in range(9, -1, -1):
        q = r / 9; W = 9 + 6 * q; L = 13 + 9 * q; cnt = int(260 / (W * 0.62))
        for k in range(-1, cnt + 1):
            x = (k + rng.random() * 0.25) / cnt; c = base.copy()
            c = c * (1.0 + 0.03 * (0.5 - q))
            if not under:
                if r == 8: c = bar + 0 * c if x < 0.62 else c
                c = mix(c, dark, np.array(0.85 * ss(0.68, 0.86, np.array(x)) * ss(0.35, 0.8, np.array(q))))
            stamp(X + x * n, Y + (q * 0.80) * n, L, W, np.pi / 2 + 0.25 * (x - 0.3), np.asarray(c, np.float32) * rng.normal(1, 0.02), p, box, lift=0.4, ro=0.66, seed=k)
    nsc[Y:Y + n, X:X + n] = (p[0] + p[1]) / 2
covert(1024, 1024, False); covert(1536, 1024, True)

# ---------------- отдельные перья: x от основания к кончику, y поперёк (стержень на 0.36) ----------------
def feather(ix, iy, fn, ro=0.6):
    X, Y, w, h = ix * 512, 1536 + iy * 96, 512, 96
    s, q = np.meshgrid((np.arange(w) + .5) / w, (np.arange(h) + .5) / h)
    c = fn(s, q); r = q - 0.36; d = np.abs(r)
    bl = np.sin((s * 110 + d * 34) * 2.6 + noise(h, w, 6, ix + iy * 9) * 0.5)
    ra = np.exp(-(r / 0.018) ** 2)
    split = ss(0.0, 0.02, np.abs(((s * 7.3 + d * 1.5 + 0.3) % 1) - 0.5) + 0.35 * ss(0.5, 0.0, d))
    c = c * (1 + 0.03 * bl + 0.05 * noise(h, w, (2, 14), ix * 3 + iy))[..., None] * (0.9 + 0.1 * split)[..., None]
    c = mix(c, c * 0.55 + 0.05, ra * 0.8 * (1 - 0.6 * s))
    col[Y:Y + h, X:X + w] = c; hgt[Y:Y + h, X:X + w] = 0.05 * bl + 0.35 * ra * (1 - s * .7) - 0.8 * d; nsc[Y:Y + h, X:X + w] = 4.5; rough[Y:Y + h, X:X + w] = ro
prim = lambda s, q: mix(mix(c8(132, 138, 148), c8(62, 64, 71), ss(0.25, 0.7, s + 0.25 * (0.36 - q))), c8(44, 45, 51), ss(0.8, 1, s))
sec = lambda s, q: mix(mix(c8(150, 157, 167), c8(40, 40, 46), ss(0.62, 0.65, s)), c8(120, 126, 137), ss(0.95, 0.99, s))
tail = lambda s, q: mix(mix(c8(120, 127, 139), c8(38, 39, 45), ss(0.76, 0.80, s)), c8(110, 116, 127), ss(0.965, 0.99, s))
feather(0, 0, prim); feather(1, 0, lambda s, q: mix(c8(205, 208, 212), c8(128, 131, 138), ss(0.45, 0.95, s)))
feather(2, 0, sec); feather(3, 0, lambda s, q: mix(c8(210, 213, 216), c8(120, 122, 128), ss(0.6, 0.7, s)))
feather(0, 1, tail); feather(1, 1, lambda s, q: mix(c8(140, 146, 157), c8(60, 61, 67), ss(0.74, 0.79, s)))

# ---------------- лапы, клюв, восковица, глаз, голень ----------------
def patch(X, Y, w, h, c, r=0.6, he=None, px=8):
    col[Y:Y + h, X:X + w] = c; rough[Y:Y + h, X:X + w] = r; nsc[Y:Y + h, X:X + w] = px
    if he is not None: hgt[Y:Y + h, X:X + w] = he
s, q = np.meshgrid(np.arange(512) / 512, np.arange(256) / 256)
sc = np.maximum(np.abs(((s * 26 + 0.5 * (np.floor(q * 5) % 2)) % 1) - 0.5) * 2, np.abs(((q * 5) % 1) - 0.5) * 1.7)
g = ss(0.98, 0.72, sc)
patch(0, 1728, 512, 256, mix(c8(96, 30, 34), c8(158, 58, 56), g) * (1 + 0.05 * noise(256, 512, 9, 2))[..., None], 0.55 - 0.08 * g, 0.22 * g, 9)
s, q = np.meshgrid(np.arange(256) / 256, np.arange(256) / 256)
patch(512, 1728, 256, 256, mix(c8(70, 66, 68), c8(38, 37, 41), ss(0.1, 0.8, s)) * (1 + 0.05 * noise(256, 256, 3, 3))[..., None], 0.38, 0.02 * noise(256, 256, 3, 4), 12)
patch(768, 1728, 256, 256, c8(222, 215, 208) * (1 + 0.035 * noise(256, 256, 5, 6))[..., None], 0.7, 0.10 * noise(256, 256, 3.5, 6), 12)
yy, xx2 = np.meshgrid((np.arange(256) - 127.5) / 128, (np.arange(256) - 127.5) / 128, indexing='ij'); r = np.hypot(xx2, yy); th = np.arctan2(yy, xx2)
iris = mix(c8(226, 122, 28), c8(170, 44, 14), ss(0.42, 0.72, r)) * (1 + 0.10 * np.sin(th * 46 + 3 * np.sin(th * 7)) * ss(0.35, 0.6, r))[..., None]
eye = mix(c8(6, 5, 6), iris, ss(0.375, 0.405, r)); eye = mix(eye, c8(60, 30, 24), ss(0.68, 0.74, r)); eye = mix(eye, c8(112, 110, 116), ss(0.80, 0.86, r))
patch(1024, 1728, 256, 256, eye, np.where(r < 0.76, 0.06, 0.7), None, 20)
bx = (1280, 1728, 1792, 1984, False)
for rr in range(12):
    for k in range(14):
        stamp(1280 + (rr / 12) * 500, 1728 + (k + rng.random()) / 13 * 256, 9, 7, 0.0 if False else np.pi, c8(132, 140, 152) * rng.normal(1, 0.03), (9, 4.5), bx, lift=0.25, seed=k)
patch(1792, 1728, 256, 256, c8(20, 19, 21), 0.4)

# ---------------- нормали и запись ----------------
def body_wrap(a):  # корпус замкнут по вертикали
    return a
gx = (np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1)) * 0.5 * nsc
up, dn = np.roll(hgt, 1, 0), np.roll(hgt, -1, 0)
up[0], dn[BH - 1] = hgt[BH - 1], hgt[0]
gy = (dn - up) * 0.5 * nsc
k = 0.85; nx, ny = np.clip(-gx * k, -1.6, 1.6), np.clip(gy * k, -1.6, 1.6)
nx, ny = gaussian_filter(nx, 0.6), gaussian_filter(ny, 0.6)
l = np.sqrt(nx ** 2 + ny ** 2 + 1); N = np.stack([nx / l, ny / l, 1 / l], -1) * 0.5 + 0.5
out = os.path.join(ROOT, 'public/assets/pigeon'); os.makedirs(out, exist_ok=True)
sv = lambda a, n, q: Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(os.path.join(out, n), quality=q, method=6)
sv(col * (0.55 + 0.45 * ao[..., None]) / 1.0, 'color.webp', 90); sv(N, 'normal.webp', 90); sv(np.stack([irid, rough, ao], -1), 'orm.webp', 86)
