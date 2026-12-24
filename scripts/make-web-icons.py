#!/usr/bin/env python3
"""Draw the web app icons for the PWA manifest and home screens.

The mark is the same as the brand mark in `client/src/components/icons.tsx`: a
cobalt tile, a white winding road and an amber destination dot. Icons are drawn
at 4x and reduced with Lanczos, full-bleed on cobalt so masks and rounded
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


def draw_icon(size: int, mark_fraction: float) -> Image.Image:
    big = size * SUPERSAMPLE
    image = Image.new("RGB", (big, big), COBALT)
    pen = ImageDraw.Draw(image)
    # 32-unit brand-mark space, centred at the mark fraction of the icon.
    scale = (big * mark_fraction) / 32
    off = (big - 32 * scale) / 2
    at = lambda x, y: (off + x * scale, off + y * scale)

    curve = bezier((9.5, 24.5), (13.7, 21.3), (10.7, 17.1), (14.7, 14.9)) + bezier(
        (14.7, 14.9), (18.1, 13.0), (19.9, 10.9), (21.3, 7.8)
    )[1:]
    points = [at(x, y) for x, y in curve]
    width = max(1, round(2.8 * scale))
    pen.line(points, fill=WHITE, width=width, joint="curve")
    r = width / 2
    for x, y in (points[0], points[-1]):
        pen.ellipse([x - r, y - r, x + r, y + r], fill=WHITE)

    cx, cy = at(22.4, 7.6)
    outer = 2.5 * scale + 1.2 * scale / 2
    inner = 2.5 * scale
    pen.ellipse([cx - outer, cy - outer, cx + outer, cy + outer], fill=WHITE)
    pen.ellipse([cx - inner, cy - inner, cx + inner, cy + inner], fill=AMBER)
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
