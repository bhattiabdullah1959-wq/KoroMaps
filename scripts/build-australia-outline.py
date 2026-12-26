#!/usr/bin/env python3
"""Build the Australia outline fixture for the Koro Maps web map.

Output:
    client/public/fixtures/australia-outline.json

The PMTiles basemap covers Victoria only. This small GeoJSON gives the rest of
the map a sea, a coast, a land colour and state borders, so the rest of Australia
shows when the user zooms out or pans away from Victoria:

    kind = "sea"     the world rectangle in the sea colour, under everything, so
                     the land shows as an island and the basemap edge is not seen
    kind = "land"    land polygons of Australia and its neighbours (Natural Earth
                     1:50m countries: Australia, Papua New Guinea, Indonesia,
                     Timor-Leste, New Zealand, Solomon Islands, New Caledonia,
                     Vanuatu, Fiji), simplified to about 3 km
    kind = "ground"  the Victoria basemap rectangle; drawn in the land colour
                     under the basemap so the coarser outline never shows
                     through the detailed Victorian coast
    kind = "border"  Australian state and territory borders, with the part
                     inside the Victoria rectangle cut out

Sources: Natural Earth 1:50m (public domain), ne_50m_admin_0_countries and
ne_50m_admin_1_states_provinces_lines, from
https://github.com/nvkelso/natural-earth-vector/tree/master/geojson

Usage:
    python3 scripts/build-australia-outline.py [--countries FILE] [--lines FILE]
"""

from __future__ import annotations

import argparse
import json
import pathlib
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "client" / "public" / "fixtures" / "australia-outline.json"
BASE = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/"

COUNTRIES = "ne_50m_admin_0_countries.geojson"
LINES = "ne_50m_admin_1_states_provinces_lines.geojson"

# Countries and territories of the region around Australia.
REGION = {"AUS", "PNG", "IDN", "TLS", "NZL", "SLB", "NCL", "VUT", "FJI"}

# Same rectangle as the basemap tiles and the terrain grid (see build-victoria-basemap.py).
VICTORIA_BBOX = (140.95, -39.2, 150.1, -33.98)

TOLERANCE_DEG = 0.03      # Douglas-Peucker tolerance: about 3 km
MIN_RING_AREA = 0.02      # deg^2: keeps Tasmania, Kangaroo Island and larger; drops islets


def perp_dist(p, a, b):
    dx = b[0] - a[0]
    dy = b[1] - a[1]
    if dx == 0 and dy == 0:
        return ((p[0] - a[0]) ** 2 + (p[1] - a[1]) ** 2) ** 0.5
    t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)
    px = a[0] + t * dx
    py = a[1] + t * dy
    return ((p[0] - px) ** 2 + (p[1] - py) ** 2) ** 0.5


def simplify(pts, tol):
    if len(pts) < 4:
        return pts
    closed = pts[0] == pts[-1]
    keep = [False] * len(pts)
    keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        i, j = stack.pop()
        best = -1.0
        idx = -1
        for k in range(i + 1, j):
            d = perp_dist(pts[k], pts[i], pts[j])
            if d > best:
                best = d
                idx = k
        if best > tol and idx > 0:
            keep[idx] = True
            stack.append((i, idx))
            stack.append((idx, j))
    out = [p for p, k in zip(pts, keep) if k]
    if closed and out[0] != out[-1]:
        out.append(out[0])
    return out


def ring_area(pts):
    a = 0.0
    for i in range(len(pts) - 1):
        a += pts[i][0] * pts[i + 1][1] - pts[i + 1][0] * pts[i][1]
    return abs(a) / 2


def round_pts(pts):
    return [[round(x, 4), round(y, 4)] for x, y in pts]


def clip_out(pts, box):
    """Split a line at the box and return the pieces that lie outside the box."""
    x0, y0, x1, y1 = box
    pieces = []
    cur = []

    def inside(p):
        return x0 <= p[0] <= x1 and y0 <= p[1] <= y1

    for i, p in enumerate(pts):
        if inside(p):
            if len(cur) >= 2:
                pieces.append(cur)
            cur = []
            continue
        if cur and i > 0 and inside(pts[i - 1]):
            # start the outside piece at the box edge crossing
            a = pts[i - 1]
            b = p
            lo, hi = 0.0, 1.0
            for _ in range(40):
                mid = (lo + hi) / 2
                q = (a[0] + (b[0] - a[0]) * mid, a[1] + (b[1] - a[1]) * mid)
                if inside(q):
                    lo = mid
                else:
                    hi = mid
            cur = [(a[0] + (b[0] - a[0]) * hi, a[1] + (b[1] - a[1]) * hi)]
        cur.append(p)
    if len(cur) >= 2:
        pieces.append(cur)
    return pieces


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--countries", default=None, help=f"local {COUNTRIES} (else downloaded)")
    ap.add_argument("--lines", default=None, help=f"local {LINES} (else downloaded)")
    ap.add_argument("--out", default=str(OUT))
    args = ap.parse_args()

    def load(path, name):
        if path:
            return json.loads(pathlib.Path(path).read_text(encoding="utf-8"))
        with urllib.request.urlopen(BASE + name, timeout=60) as r:
            return json.loads(r.read().decode("utf-8"))

    countries = load(args.countries, COUNTRIES)
    lines = load(args.lines, LINES)

    land_rings = []
    kept = 0
    for f in countries["features"]:
        p = f["properties"]
        if (p.get("ADM0_A3") or p.get("ISO_A3")) not in REGION:
            continue
        g = f["geometry"]
        polys = g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]
        for poly in polys:
            outer = [(float(c[0]), float(c[1])) for c in poly[0]]
            if ring_area(outer) < MIN_RING_AREA:
                continue
            simp = simplify(outer, TOLERANCE_DEG)
            if len(simp) < 4:
                continue
            # close the ring and keep it counter-clockwise for GeoJSON exterior rings
            if simp[0] != simp[-1]:
                simp.append(simp[0])
            land_rings.append(round_pts(simp))
            kept += 1

    borders = []
    for f in lines["features"]:
        p = f["properties"]
        if (p.get("ADM0_A3") or p.get("adm0_a3")) != "AUS":
            continue
        g = f["geometry"]
        parts = g["coordinates"] if g["type"] == "MultiLineString" else [g["coordinates"]]
        for part in parts:
            pts = [(float(c[0]), float(c[1])) for c in part]
            for piece in clip_out(pts, VICTORIA_BBOX):
                simp = simplify(piece, TOLERANCE_DEG)
                if len(simp) >= 2:
                    borders.append(round_pts(simp))

    x0, y0, x1, y1 = VICTORIA_BBOX
    ground = [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]]
    sea = [[[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]]]

    doc = {
        "type": "FeatureCollection",
        "source": "Natural Earth 1:50m (public domain), naturalearthdata.com",
        "features": [
            {"type": "Feature", "properties": {"kind": "sea"}, "geometry": {"type": "Polygon", "coordinates": sea}},
            {"type": "Feature", "properties": {"kind": "land"}, "geometry": {"type": "MultiPolygon", "coordinates": [[r] for r in land_rings]}},
            {"type": "Feature", "properties": {"kind": "ground"}, "geometry": {"type": "Polygon", "coordinates": ground}},
            {"type": "Feature", "properties": {"kind": "border"}, "geometry": {"type": "MultiLineString", "coordinates": borders}},
        ],
    }
    raw = json.dumps(doc, separators=(",", ":")).encode("utf-8")
    out = pathlib.Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_bytes(raw)
    print(f"land rings: {kept}, border pieces: {len(borders)}, bytes: {len(raw)} -> {out}")


if __name__ == "__main__":
    main()
