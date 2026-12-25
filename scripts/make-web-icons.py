#!/usr/bin/env python3
"""Draw the web app icons for the PWA manifest and home screens.

The mark is the same as the brand mark in `client/src/components/icons.tsx`: a
cobalt tile, a white cat with two paws on an amber steering wheel. Icons are
drawn at 4x and reduced with Lanczos, full-bleed on cobalt so masks and rounded
corners never cut the mark.

    python3 scripts/make-web-icons.py           # write the PNG icons
    python3 scripts/make-web-icons.py --check   # verify the files, sizes and manifest

Needs Pillow (`python3 -m pip install pillow`).
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

try:
    from PIL import Image, ImageChops, ImageDraw
except ImportError:  # pragma: no cover - environment problem
    sys.exit("Pillow is required: python3 -m pip install pillow")

REPO = Path(__file__).resolve().parents[1]
PUBLIC = REPO / "client/public"
ICONS = PUBLIC / "icons"
MANIFEST = PUBLIC / "manifest.webmanifest"
COBALT = (0x15, 0x65, 0xD8)
WHITE = (0xFF, 0xFF, 0xFF)
AMBER = (0xFF, 0xC2, 0x1E)
SUPERSAMPLE = 4

# Each target: file, pixel size, mark size as a fraction of the icon (maskable icons
# keep the mark inside the central safe zone Android masks to).
TARGETS = [
    ("icon-192.png", 192, 0.68),
    ("icon-512.png", 512, 0.68),
    ("icon-maskable-512.png", 512, 0.54),
    ("apple-touch-icon.png", 180, 0.68),
]


def bezier(p0, p1, p2, p3, steps=48):
    points = []
    for i in range(steps + 1):
        t = i / steps
        u = 1 - t
        x = u**3 * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t**3 * p3[0]
        y = u**3 * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t**3 * p3[1]
        points.append((x, y))
    return points


def ellipse_points(cx, cy, rx, ry, rotation_deg=0.0, steps=48):
    """Points around an ellipse; a positive rotation turns clockwise on screen."""
    import math
    angle = math.radians(rotation_deg)
    cos_a, sin_a = math.cos(angle), math.sin(angle)
    points = []
    for i in range(steps):
        t = 2 * math.pi * i / steps
        dx, dy = rx * math.cos(t), ry * math.sin(t)
        points.append((cx + dx * cos_a - dy * sin_a, cy + dx * sin_a + dy * cos_a))
    return points


def capsule(pen, a, b, fill, width):
    pen.line([a, b], fill=fill, width=width)
    r = width / 2
    for x, y in (a, b):
        pen.ellipse([x - r, y - r, x + r, y + r], fill=fill)


def draw_icon(size: int, mark_fraction: float) -> Image.Image:
    big = size * SUPERSAMPLE
    image = Image.new("RGB", (big, big), COBALT)
    pen = ImageDraw.Draw(image)
    # 32-unit brand-mark space, centred at the mark fraction of the icon.
    scale = (big * mark_fraction) / 32
    off = (big - 32 * scale) / 2
    at = lambda x, y: (off + x * scale, off + y * scale)
    pts = lambda xy: [at(x, y) for x, y in xy]

    # Steering wheel: an amber ring, three spokes and a hub.
    cx, cy = at(16, 22.2)
    w = max(1, round(2.5 * scale))
    r = 5.8 * scale
    pen.ellipse([cx - r - w / 2, cy - r - w / 2, cx + r + w / 2, cy + r + w / 2], fill=AMBER)
    inner = max(1.0, r - w / 2)
    pen.ellipse([cx - inner, cy - inner, cx + inner, cy + inner], fill=COBALT)
    spoke = max(1, round(2.2 * scale))
    hub = at(16, 22.2)
    for end in ((11.45, 22.2), (20.55, 22.2), (16, 26.75)):
        capsule(pen, hub, at(*end), AMBER, spoke)
    h = 1.6 * scale
    pen.ellipse([cx - h, cy - h, cx + h, cy + h], fill=AMBER)

    # Cat head: two pointed ears, a rounded face and two paws on the wheel rim.
    face = (
        bezier((16, 17.9), (11.5, 17.9), (8.1, 15.3), (8.1, 11.7))
        + [(9.7, 3.4), (14.0, 6.9)]
        + bezier((14.0, 6.9), (15.3, 6.3), (16.7, 6.3), (18.0, 6.9))[1:]
        + [(22.3, 3.4), (23.9, 11.7)]
        + bezier((23.9, 11.7), (23.9, 15.3), (20.5, 17.9), (16, 17.9))[1:]
    )
    pen.polygon(pts(face), fill=WHITE)
    for px, py, rot in ((12.1, 17.65, -18), (19.9, 17.65, 18)):
        pen.polygon(pts(ellipse_points(px, py, 2.15, 1.85, rot)), fill=WHITE)

    # Eyes show the cobalt tile; the nose is amber.
    er = 1.35 * scale
    for eye_x in (12.7, 19.3):
        ex, ey = at(eye_x, 11.6)
        pen.ellipse([ex - er, ey - er, ex + er, ey + er], fill=COBALT)
    pen.polygon(pts([(14.9, 13), (17.1, 13), (16, 14.4)]), fill=AMBER)
    return image.resize((size, size), Image.LANCZOS)


def check() -> list[str]:
    problems: list[str] = []
    for name, size, fraction in TARGETS:
        path = ICONS / name
        if not path.exists():
            problems.append(f"missing: {path.relative_to(REPO)}")
            continue
        try:
            committed = Image.open(path)
            committed.load()
        except OSError as error:
            problems.append(f"unreadable: {path.relative_to(REPO)} ({error})")
            continue
        if committed.size != (size, size):
            problems.append(f"wrong size: {path.relative_to(REPO)} is {committed.size[0]}x{committed.size[1]}, expected {size}x{size}")
        if ImageChops.difference(committed.convert("RGB"), draw_icon(size, fraction)).getbbox():
            problems.append(f"stale: {path.relative_to(REPO)} is not what this script draws")
    if not MANIFEST.exists():
        problems.append("missing: client/public/manifest.webmanifest")
    else:
        try:
            manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
            icons = manifest.get("icons", [])
            if not isinstance(icons, list) or not icons:
                raise ValueError("no icons")
            for icon in icons:
                src = str(icon.get("src", ""))
                file = PUBLIC / src.removeprefix("./").lstrip("/")
                if not file.exists():
                    problems.append(f"manifest icon missing on disk: {src}")
                want = str(icon.get("sizes", ""))
                if want and file.exists():
                    with Image.open(file) as im:
                        if f"{im.size[0]}x{im.size[1]}" != want:
                            problems.append(f"manifest size {want} does not match {src} ({im.size[0]}x{im.size[1]})")
            for key in ("name", "short_name", "start_url", "display"):
                if not manifest.get(key):
                    problems.append(f"manifest has no {key}")
        except (OSError, json.JSONDecodeError, ValueError) as error:
            problems.append(f"unreadable manifest ({error})")
    index = PUBLIC.parent / "index.html"
    if index.exists():
        html = index.read_text(encoding="utf-8")
        for fragment in ('rel="manifest"', "/manifest.webmanifest", 'rel="apple-touch-icon"'):
            if fragment not in html:
                problems.append(f"index.html does not reference {fragment}")
    return problems


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="verify the icons and manifest instead of writing")
    args = parser.parse_args()
    if args.check:
        problems = check()
        if problems:
            for problem in problems:
                print(problem, file=sys.stderr)
            print(f"FAILED: {len(problems)} problem(s) with the web icons or manifest", file=sys.stderr)
            return 1
        print("ok: web icons and manifest match their source")
        return 0
    ICONS.mkdir(parents=True, exist_ok=True)
    for name, size, fraction in TARGETS:
        icon = draw_icon(size, fraction)
        icon.save(ICONS / name, "PNG", optimize=True)
        print(f"wrote {ICONS.relative_to(REPO) / name} ({size}x{size})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
