"""Generate launcher, notification and splash images for the Android app.

The mark: a tomato arc (a day dial, 280° swept) with a white "now" dot at its head,
on ink. Run from the repo root: python3 tools/icons.py
"""
import math, os
from PIL import Image, ImageDraw

RES = "android/app/src/main/res"
INK = (17, 18, 20, 255)
TOMATO = (242, 84, 45, 255)
WHITE = (255, 255, 255, 255)
SS = 4  # supersampling


def mark(size, r_frac, w_frac, bg=None, arc=TOMATO, dot=WHITE, circle_bg=False, rounded=False):
    S = size * SS
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    if bg is not None:
        if circle_bg:
            d.ellipse([0, 0, S - 1, S - 1], fill=bg)
        elif rounded:
            d.rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * 0.22), fill=bg)
        else:
            d.rectangle([0, 0, S, S], fill=bg)
    c = S / 2
    r = S * r_frac
    w = S * w_frac
    start, end = -90, 190
    d.arc([c - r, c - r, c + r, c + r], start, end, fill=arc, width=int(w))
    # round caps: circles centred on the stroke at both ends
    rm = r - w / 2
    for a in (start, end):
        x, y = c + rm * math.cos(math.radians(a)), c + rm * math.sin(math.radians(a))
        d.ellipse([x - w / 2, y - w / 2, x + w / 2, y + w / 2], fill=arc)
    if dot is not None:
        x, y = c + rm * math.cos(math.radians(end)), c + rm * math.sin(math.radians(end))
        dr = w * 0.78
        d.ellipse([x - dr, y - dr, x + dr, y + dr], fill=dot)
    return im.resize((size, size), Image.LANCZOS)


DENS = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}

for name, k in DENS.items():
    mip = f"{RES}/mipmap-{name}"
    os.makedirs(mip, exist_ok=True)
    # adaptive foreground: 108dp canvas, content inside the 66dp safe circle
    mark(int(108 * k), 0.215, 0.07).save(f"{mip}/ic_launcher_foreground.png")
    mark(int(108 * k), 0.215, 0.07, arc=WHITE, dot=WHITE).save(f"{mip}/ic_launcher_monochrome.png")
    # legacy icons (pre-Android 8)
    mark(int(48 * k), 0.30, 0.10, bg=INK, rounded=True).save(f"{mip}/ic_launcher.png")
    mark(int(48 * k), 0.30, 0.10, bg=INK, circle_bg=True).save(f"{mip}/ic_launcher_round.png")
    # notification icon: white on transparent, 24dp
    dr = f"{RES}/drawable-{name}"
    os.makedirs(dr, exist_ok=True)
    mark(int(24 * k), 0.40, 0.14, arc=WHITE, dot=None).save(f"{dr}/ic_stat_nnd.png")

# splash (pre-Android 12 devices): white with the mark in the middle
for p in sorted(os.listdir(RES)):
    if not p.startswith("drawable"):
        continue
    f = f"{RES}/{p}/splash.png"
    if not os.path.exists(f):
        continue
    W, H = Image.open(f).size
    im = Image.new("RGBA", (W, H), WHITE)
    m = mark(int(min(W, H) * 0.28), 0.36, 0.11, arc=TOMATO, dot=INK)
    im.alpha_composite(m, ((W - m.width) // 2, (H - m.height) // 2))
    im.convert("RGB").save(f)

print("icons written")
