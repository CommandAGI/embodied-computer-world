# The fulfilment centre's own surface maps, drawn here from a fixed seed (python3 make-maps.py, in this folder):
#   guard-hdpe-diff.png   a column guard's moulded HDPE after years by the docks: sun-faded yellow, mottled, black tyre
#                         and bumper rubs low down, stress-whitened scratches from forks, grime in the grain. Tiles.
#   guard-hdpe-rough.png  its roughness: the rubs and the grime rougher, the scratches matt.
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

N = 1024
rng = np.random.default_rng(20261130)


def periodic_noise(n, scale, rng):
    """Smooth noise that tiles: random phases below a frequency of about 1/`scale` pixels, by inverse FFT."""
    f = np.fft.fftfreq(n)
    fx, fy = np.meshgrid(f, f)
    r = np.sqrt(fx ** 2 + fy ** 2)
    amp = np.exp(-(r * scale / 4) ** 2) * (r > 0)
    ph = rng.uniform(0, 2 * np.pi, (n, n))
    z = np.real(np.fft.ifft2(amp * np.exp(1j * ph)))
    return (z - z.mean()) / (z.std() + 1e-9)


base = np.array([226, 168, 18], float)
mottle = periodic_noise(N, 400, rng) * 0.03 + periodic_noise(N, 60, rng) * 0.004
img = np.clip(base[None, None, :] * (1 + mottle[..., None]), 0, 255)
# Sun-faded lighter patches (UV-chalked polyethylene), slightly desaturated.
fade = np.clip(periodic_noise(N, 400, rng), 0, None) * 0.12
grey = img.mean(axis=2, keepdims=True)
img = img * (1 - fade[..., None] * 0.5) + (grey + 20) * fade[..., None] * 0.5
rough = np.full((N, N), 150.0) + periodic_noise(N, 160, rng) * 10

im = Image.fromarray(img.astype(np.uint8))
rim = Image.fromarray(np.clip(rough, 0, 255).astype(np.uint8))
dark = Image.new("L", (N, N), 0)
light = Image.new("L", (N, N), 0)
dd, dl = ImageDraw.Draw(dark), ImageDraw.Draw(light)


def wrap_line(draw, pts, width, fill):
    for ox in (-N, 0, N):
        for oy in (-N, 0, N):
            draw.line([(x + ox, y + oy) for x, y in pts], fill=fill, width=width, joint="curve")


# Black rubs: mostly horizontal smears, a few long, many short, some in clusters (a tyre's sidewall and a bumper).
for _ in range(38):
    x, y = rng.uniform(0, N, 2)
    L = rng.choice([rng.uniform(20, 90), rng.uniform(90, 300)], p=[0.7, 0.3])
    a = rng.normal(0, 0.18)
    k = int(rng.integers(3, 9))
    pts = [(x + L * t * np.cos(a), y + L * t * np.sin(a) + rng.normal(0, 2.5)) for t in np.linspace(0, 1, k)]
    wrap_line(dd, pts, int(rng.integers(3, 18)), int(rng.integers(25, 110)))
# Stress-whitened scratches from fork tips and pallet corners: thin, sharp, at angles.
for _ in range(30):
    x, y = rng.uniform(0, N, 2)
    L, a = rng.uniform(15, 160), rng.uniform(-0.9, 0.9)
    wrap_line(dl, [(x, y), (x + L * np.cos(a), y + L * np.sin(a))], int(rng.integers(1, 3)), int(rng.integers(60, 150)))
dark = dark.filter(ImageFilter.GaussianBlur(4.5))
light = light.filter(ImageFilter.GaussianBlur(0.6))
# Grime: fine specks of floor dust held in the moulding's grain.
specks = np.clip(periodic_noise(N, 3, rng) - 2.2, 0, None) * 60
a = np.asarray(im, float)
dk = np.asarray(dark, float)[..., None] / 255
lt = np.asarray(light, float)[..., None] / 255
rub = np.array([38, 35, 32], float)
white = np.array([238, 220, 160], float)
a = a * (1 - dk) + rub * dk
a = a * (1 - lt * 0.8) + white * lt * 0.8
a = a * (1 - np.clip(specks, 0, 120)[..., None] / 255 * 0.6)
Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save("guard-hdpe-diff.png", optimize=True)
r = np.asarray(rim, float) + np.asarray(dark, float) * 0.35 + np.asarray(light, float) * 0.3 + np.clip(specks, 0, 120) * 0.3
Image.fromarray(np.clip(r, 0, 255).astype(np.uint8)).save("guard-hdpe-rough.png", optimize=True)

# wall-liner-film.png: the dock wall's liner as it is after years beside the docks, a film over it 3 m square (row 0 at
# the floor: the 3D view maps v up from z = 0 with no flip). Below 1.2 m the precast plinth's grey, grimed at its foot
# and rubbed black where pallets and forks met it; above, the liner's off-white in 1 m rows that each came off another
# coil (a few percent apart), dulled toward the floor, with faint scuffs and a few grey runs down from the joints.
rng = np.random.default_rng(301130)
M = 1024
px = M / 3000.0
zz = (np.arange(M)[:, None] + 0.5) / px  # mm up the wall
plinth = np.array([194, 196, 192], float)
liner = np.array([234, 230, 218], float)
w = np.zeros((M, M, 3))
row = np.floor((zz - 1200) / 1000)
tone = 1 + 0.025 * np.sin(row * 2.3 + 0.7) + 0.012 * periodic_noise(M, 300, rng)
w[:] = liner * tone[..., None]
w[(zz < 1200)[:, 0]] = plinth * (1 + 0.015 * periodic_noise(M, 400, rng))[(zz < 1200)[:, 0]][..., None]
# Grime: heavy at the foot, ragged, fading by 0.5 m; a faint dulling of the liner toward the plinth.
edge = 380 + 140 * periodic_noise(M, 150, rng)
g = np.clip(1 - zz / np.maximum(edge, 60), 0, 1) ** 1.6
w *= (1 - 0.32 * g)[..., None]
dull = np.clip(1 - (zz - 1200) / 900, 0, 1) * (zz >= 1200)
w *= (1 - 0.05 * dull)[..., None]
im = Image.fromarray(np.clip(w, 0, 255).astype(np.uint8))
mk = Image.new("L", (M, M), 0)
d = ImageDraw.Draw(mk)
# Rubs where pallets and forks met the plinth (0.1 to 1.1 m), horizontal, soft.
for _ in range(26):
    x, z = rng.uniform(0, M), rng.uniform(100, 1100) * px
    L = rng.uniform(40, 260) * px * 2.5
    wrap_line(d, [(x, z), (x + L, z + rng.normal(0, 3))], int(rng.integers(3, 12)), int(rng.integers(30, 110)))
# Grey runs down from a few panel joints.
for _ in range(9):
    x, z0 = rng.uniform(0, M), (1200 + 1000 * int(rng.integers(0, 2))) * px
    wrap_line(d, [(x, z0), (x + rng.normal(0, 3), z0 - rng.uniform(80, 400) * px)], int(rng.integers(2, 5)), int(rng.integers(20, 45)))
mk = mk.filter(ImageFilter.GaussianBlur(3))
a = np.asarray(im, float)
k = np.asarray(mk, float)[..., None] / 255
a = a * (1 - k) + np.array([58, 55, 52], float) * k
Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save("wall-liner-film.png", optimize=True)
