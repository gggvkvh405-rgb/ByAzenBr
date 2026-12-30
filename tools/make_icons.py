#!/usr/bin/env python3
"""Generate ByAzen app icons (png/ico) from the geometric 'A' mark.

Run:  python3 tools/make_icons.py     (requires Pillow)
Outputs: build/icon.png, build/icon.ico, build/icons/*.png, assets/icon.png
"""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
S = 4  # supersampling factor

# 'A' mark in a 120x100 box: (polygon, top colour, bottom colour)
PARTS = [
    ([(60, 4), (14, 96), (34, 96), (60, 44)], (255, 255, 255), (205, 205, 205)),  # left leg
    ([(60, 4), (106, 96), (86, 96), (60, 44)], (185, 185, 185), (105, 105, 105)),  # right leg
    ([(46, 64), (75, 64), (81, 77), (52, 77)], (225, 225, 225), (150, 150, 150)),  # crossbar
]


def vgradient(size, top, bottom):
    grad = Image.new("RGB", (1, size))
    for y in range(size):
        t = y / max(size - 1, 1)
        grad.putpixel((0, y), tuple(round(top[i] + (bottom[i] - top[i]) * t) for i in range(3)))
    return grad.resize((size, size))


def render(size):
    big = size * S
    img = Image.new("RGBA", (big, big), (8, 8, 10, 255))
    draw = ImageDraw.Draw(img)
    # mark occupies the central 76% width / 62% height, centred vertically
    scale = big * 0.62 / 100.0
    ox = (big - 120 * scale) / 2
    oy = (big - 100 * scale) / 2

    def pt(x, y):
        return (ox + x * scale, oy + y * scale)

    for poly, top, bottom in PARTS:
        mask = Image.new("L", (big, big), 0)
        ImageDraw.Draw(mask).polygon([pt(x, y) for x, y in poly], fill=255)
        img.paste(vgradient(big, top, bottom), (0, 0), mask)
    return img.resize((size, size), Image.LANCZOS)


def main():
    build = ROOT / "build"
    (build / "icons").mkdir(parents=True, exist_ok=True)
    master = render(1024)
    master.save(build / "icon.png")
    (ROOT / "assets").mkdir(parents=True, exist_ok=True)
    master.save(ROOT / "assets" / "icon.png")
    sizes = [16, 32, 48, 64, 128, 256, 512, 1024]
    for px in sizes:
        render(px).save(build / "icons" / f"{px}x{px}.png")
    master.save(
        build / "icon.ico",
        format="ICO",
        sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
    )
    print("icons written to build/ and assets/icon.png")


if __name__ == "__main__":
    main()
