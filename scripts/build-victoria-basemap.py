#!/usr/bin/env python3
"""Build the PMTiles v3 vector basemap for the Koro Maps web map.

Output:
    client/public/fixtures/victoria-basemap.pmtiles   single PMTiles v3 archive

Layers (MVT layer names, Web Mercator XYZ tiles, extent 4096, 64 unit buffer):
    water   polygons: sea, bays and lakes. The sea comes from the terrain grid in
            client/public/fixtures/victoria-elevation.{json,bin.gz} (cells below
            0 m), smoothed (Chaikin x2) and simplified so Port Phillip Bay,
            Western Port and the coast read as curves, not 250 m steps. Lakes,
            reservoirs and riverbanks come from OpenStreetMap areas of 3 ha or
            more.
    rivers  lines: waterway=river and canal, from zoom 5, tagged `class` = river;
            waterway=stream at zoom 10 only, tagged `class` = stream (thin creeks
            and small watercourses).
    parks   polygons: woods, scrub, wetland, grassland, heath, forest, meadow,
            parks, nature reserves, gardens and protected areas. Read from 1 ha,
            drawn from 2 ha (so local reserves and ovals show up close in), simplified
            hard (a soft green wash).
    urban   polygons: landuse residential, commercial, retail and industrial
            (5 ha or more).
    roads   lines from client/public/fixtures/victoria-highways.geojson, tagged
            with `class` only. Ways of one class are joined into chains where
            exactly two way ends meet (fewer features, same lines). Classes:
            motorway and primary from zoom 4, secondary from zoom 7, residential
            (local streets) at zoom 12 only.

Zoom layout (the file is 14.3 MB; the raw road GeoJSON was 92.7 MB):
    zooms 0-10   every layer (water, parks, urban, rivers from z5, roads)
    zooms 11-12  roads only
The page reads this one archive through two MapLibre vector sources:
    base source   maxzoom 10, draws water, parks, urban and rivers (MapLibre
                  overzooms those tiles above zoom 10, so nothing vanishes when
                  zoomed in; the largest error at zoom 14 is about 7 m)
    roads source  maxzoom 12, draws only the `roads` layer (MapLibre overzooms
                  zoom 12 tiles above zoom 12, about 1.3 m error at zoom 14)
Samples: Port Phillip Bay is in the water tiles; z11/z12 tiles hold no base
layers; residential roads appear only in zoom 12 tiles.

Usage (no extra packages: needs pyosmium, numpy and Pillow, e.g. the venv at
/tmp/ogvenv):
    /tmp/ogvenv/bin/python scripts/build-victoria-basemap.py            # prep + tiles
    /tmp/ogvenv/bin/python scripts/build-victoria-basemap.py --stage prep
    /tmp/ogvenv/bin/python scripts/build-victoria-basemap.py --stage tiles
    /tmp/ogvenv/bin/python scripts/test-victoria-basemap.py

Inputs:
    KORO_OSM_PBF (default /tmp/victoria-4wd.osm.pbf): Victoria extract from
        https://download.openstreetmap.fr/extracts/oceania/australia/victoria-latest.osm.pbf
        (or https://download.geofabrik.de/australia-oceania/australia/victoria-latest.osm.pbf)
    Intermediates are cached in /tmp/basemap-work (override with KORO_BASEMAP_WORK)
    so the tile stage can be rerun without another OSM pass.

Format: MVT protobuf and PMTiles v3 are encoded here by hand (varint helpers
below); tile ids follow the PMTiles reference zxyToTileId Hilbert curve,
directories are the columnar varint layout (count, tile id deltas, run
lengths, lengths, offsets+1). Tiles are gzip (mtime 0) and stored sorted by
tile id (clustered = 1); directories and metadata are uncompressed
(internal_compression = 1). ClosePath keeps the cursor at the last vertex,
which is what the MapLibre decoder expects.

Data: © OpenStreetMap contributors, ODbL 1.0. Terrain grid: Mapzen terrain
tiles (SRTM, ASTER GDEM, GMTED2010 and other open sources), Amazon Open Data.
"""
from __future__ import annotations

import argparse
import array
import gzip
import gc
import json
import math
import os
import pickle
import struct
import sys
import time
import zlib
from collections import defaultdict

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FIXTURES = os.path.join(ROOT, "client", "public", "fixtures")

# Each state or territory: bounding box, fixture folder and file prefix (for the elevation
# grid, the roads source and the basemap output), default OSM extract and working folder.
# Victoria keeps its long-standing files in fixtures/ named victoria-*.
STATES = {
    "vic": {"bbox": (140.95, -39.2, 150.1, -33.98), "dir": FIXTURES, "prefix": "victoria-",
            "pbf": "/tmp/victoria-4wd.osm.pbf", "work": "/tmp/basemap-work"},
    "act": {"bbox": (148.55, -36.05, 149.65, -34.95), "dir": os.path.join(FIXTURES, "au-act"), "prefix": "act-",
            "pbf": "/tmp/act.osm.pbf", "work": "/tmp/basemap-work-act"},
    "nsw": {"bbox": (140.95, -37.6, 153.7, -28.1), "dir": os.path.join(FIXTURES, "au-nsw"), "prefix": "nsw-",
            "pbf": "/tmp/nsw.osm.pbf", "work": "/tmp/basemap-work-nsw"},
    "qld": {"bbox": (138.0, -29.2, 154.0, -9.9), "dir": os.path.join(FIXTURES, "au-qld"), "prefix": "qld-",
            "pbf": "/tmp/qld.osm.pbf", "work": "/tmp/basemap-work-qld"},
    "sa": {"bbox": (129.0, -38.1, 141.05, -25.9), "dir": os.path.join(FIXTURES, "au-sa"), "prefix": "sa-",
            "pbf": "/tmp/sa.osm.pbf", "work": "/tmp/basemap-work-sa"},
    "wa": {"bbox": (112.9, -35.2, 129.0, -13.6), "dir": os.path.join(FIXTURES, "au-wa"), "prefix": "wa-",
            "pbf": "/tmp/wa.osm.pbf", "work": "/tmp/basemap-work-wa"},
    "tas": {"bbox": (143.8, -43.7, 148.5, -39.2), "dir": os.path.join(FIXTURES, "au-tas"), "prefix": "tas-",
            "pbf": "/tmp/tas.osm.pbf", "work": "/tmp/basemap-work-tas"},
    "nt": {"bbox": (128.95, -26.1, 138.1, -10.9), "dir": os.path.join(FIXTURES, "au-nt"), "prefix": "nt-",
            "pbf": "/tmp/nt.osm.pbf", "work": "/tmp/basemap-work-nt"},
}
DATA_DIR = STATES["vic"]["dir"]
PREFIX = STATES["vic"]["prefix"]
PBF = os.environ.get("KORO_OSM_PBF", STATES["vic"]["pbf"])
WORK = os.environ.get("KORO_BASEMAP_WORK", STATES["vic"]["work"])
OUT = os.path.join(DATA_DIR, PREFIX + "basemap.pmtiles")

# Map bbox of Victoria (same as the elevation grid); set by --state.
BBOX = STATES["vic"]["bbox"]


def configure(state_id):
    """Points the module constants at one state's box, fixture files and work folder."""
    global DATA_DIR, PREFIX, PBF, WORK, OUT, BBOX
    st = STATES[state_id]
    DATA_DIR = st["dir"]
    PREFIX = st["prefix"]
    PBF = os.environ.get("KORO_OSM_PBF", st["pbf"])
    WORK = os.environ.get("KORO_BASEMAP_WORK", st["work"])
    OUT = os.path.join(DATA_DIR, PREFIX + "basemap.pmtiles")
    BBOX = st["bbox"]
MIN_ZOOM = 0
MAX_ZOOM = 12
BASE_MAX_ZOOM = 10  # water, parks, urban, rivers live in zooms 0..10 only; MapLibre overzooms above that
EXTENT = 4096
BUF = 64
TOL_PX = 0.7  # Douglas-Peucker tolerance in tile pixels, per zoom

# Pre-simplification tolerances (degrees) before the per-zoom pass.
# Objects smaller than MIN_AREA_M2 are dropped while reading OSM.
SIMP_BASE_DEG = 360.0 * 0.7 / (EXTENT * (1 << BASE_MAX_ZOOM))  # about 5.9 m at zoom 10
SIMPLIFY_ROADS_DEG = 360.0 * 0.6 / (EXTENT * (1 << MAX_ZOOM))  # about 0.4 m
# Per-zoom tolerances (tile pixels) and the smallest polygon kept at a zoom
# (tile pixels squared, and a fixed floor in square metres for every zoom).
POLY_TOL_PX = {"water": 1.0, "parks": 2.8, "urban": 1.5}
RIVER_TOL_PX = 0.9
MIN_PX_AREA = {"water": 6.0, "parks": 40.0, "urban": 30.0}
MIN_KEEP_M2 = {"water": 30_000.0, "parks": 20_000.0, "urban": 50_000.0}
SEA_SIMPLIFY_DEG = 0.0007  # about 65 m after smoothing the 250 m grid

# Polygon filters.
MIN_AREA_M2 = {"water": 30_000.0, "parks": 10_000.0, "urban": 50_000.0}
AREA_TAGS = [
    ("natural", "water"), ("landuse", "reservoir"), ("landuse", "basin"), ("waterway", "riverbank"),
    ("natural", "wood"), ("natural", "scrub"), ("natural", "wetland"), ("natural", "grassland"),
    ("natural", "heath"), ("landuse", "forest"), ("landuse", "meadow"), ("landuse", "conservation"),
    ("leisure", "park"), ("leisure", "nature_reserve"), ("leisure", "garden"),
    ("boundary", "protected_area"), ("boundary", "national_park"),
    ("landuse", "residential"), ("landuse", "commercial"), ("landuse", "retail"), ("landuse", "industrial"),
    ("waterway", "river"), ("waterway", "canal"),
]
RIVER_CLASSES = {"river": "river", "canal": "river", "stream": "stream"}
# Waterway lines by zoom: rivers and canals from zoom 5, streams at zoom 10 only.
RIVER_ZOOMS = {"river": range(5, BASE_MAX_ZOOM + 1), "stream": [BASE_MAX_ZOOM]}

# Roads: class in victoria-highways.geojson -> (first zoom, last zoom on the map).
ROAD_CLASSES = ["motorway", "primary", "secondary", "residential"]
ROAD_ZOOMS = {"motorway": (4, 12), "primary": (4, 12), "secondary": (7, 12), "residential": (12, 12)}
LAYER_ORDER = ["water", "parks", "urban", "rivers", "roads"]


# ---------------------------------------------------------------------------
# Small helpers
# ---------------------------------------------------------------------------

def log(*args):
    print(f"[{time.strftime('%H:%M:%S')}]", *args, flush=True)


def bbox_of_flat(flat):
    xs = flat[0::2]
    ys = flat[1::2]
    return (min(xs), min(ys), max(xs), max(ys))


def merge_bbox(a, b):
    return (min(a[0], b[0]), min(a[1], b[1]), max(a[2], b[2]), max(a[3], b[3]))


def ring_area_m2(flat):
    n = len(flat) // 2
    if n < 3:
        return 0.0
    lat0 = sum(flat[1::2]) / n
    kx = 111320.0 * math.cos(math.radians(lat0))
    ky = 110540.0
    s = 0.0
    x1 = flat[2 * n - 2] * kx
    y1 = flat[2 * n - 1] * ky
    for i in range(n):
        x2 = flat[2 * i] * kx
        y2 = flat[2 * i + 1] * ky
        s += x1 * y2 - x2 * y1
        x1, y1 = x2, y2
    return abs(s) * 0.5


# ---------------------------------------------------------------------------
# Douglas-Peucker simplification (flat [x0, y0, x1, y1, ...] lists)
# k scales y before measuring distance, so the tolerance is in x units
# (for tile space k = 1; for degrees k = 1 / cos(lat)).
# ---------------------------------------------------------------------------

def simplify_line(flat, tol, k=1.0):
    n = len(flat) // 2
    if n < 3:
        return list(flat)
    tol2 = tol * tol
    keep = bytearray(n)
    keep[0] = 1
    keep[n - 1] = 1
    stack = [(0, n - 1)]
    while stack:
        a, b = stack.pop()
        ax = flat[2 * a]
        ay = flat[2 * a + 1] * k
        bx = flat[2 * b]
        by = flat[2 * b + 1] * k
        dx = bx - ax
        dy = by - ay
        den = dx * dx + dy * dy
        maxd = -1.0
        idx = -1
        if den > 0.0:
            for i in range(a + 1, b):
                px = flat[2 * i]
                py = flat[2 * i + 1] * k
                t = ((px - ax) * dx + (py - ay) * dy) / den
                if t < 0.0:
                    t = 0.0
                elif t > 1.0:
                    t = 1.0
                cx = ax + t * dx
                cy = ay + t * dy
                d = (px - cx) ** 2 + (py - cy) ** 2
                if d > maxd:
                    maxd = d
                    idx = i
        else:
            for i in range(a + 1, b):
                px = flat[2 * i]
                py = flat[2 * i + 1] * k
                d = (px - ax) ** 2 + (py - ay) ** 2
                if d > maxd:
                    maxd = d
                    idx = i
        if maxd > tol2 and idx > 0:
            keep[idx] = 1
            stack.append((a, idx))
            stack.append((idx, b))
    out = []
    for i in range(n):
        if keep[i]:
            out.append(flat[2 * i])
            out.append(flat[2 * i + 1])
    return out


def simplify_ring(flat, tol, k=1.0):
    """Doubly linked Douglas-Peucker for a closed ring stored without a repeated end point."""
    n = len(flat) // 2
    if n < 4:
        return list(flat)
    # Split the ring at the point farthest from point 0 so both halves are stable.
    x0 = flat[0]
    y0 = flat[1] * k
    far = 1
    best = -1.0
    for i in range(2, n):
        d = (flat[2 * i] - x0) ** 2 + (flat[2 * i + 1] * k - y0) ** 2
        if d > best:
            best = d
            far = i
    first = flat[: 2 * far + 2]
    second = flat[2 * far:] + flat[:2]
    a = simplify_line(first, tol, k)
    b = simplify_line(second, tol, k)
    out = a + b[2:-2]
    if len(out) < 6:
        return list(flat)
    return out


# ---------------------------------------------------------------------------
# Web Mercator and tile maths
# ---------------------------------------------------------------------------

def merc_y(lat, n):
    if lat > 85.05112878:
        lat = 85.05112878
    elif lat < -85.05112878:
        lat = -85.05112878
    r = math.radians(lat)
    return (1.0 - math.log(math.tan(r) + 1.0 / math.cos(r)) / math.pi) / 2.0 * n


def to_tile_flat(flat, tx, ty, span, n):
    out = []
    inv = 1.0 / span
    for i in range(0, len(flat), 2):
        out.append(((flat[i] + 180.0) * inv - tx) * EXTENT)
        out.append((merc_y(flat[i + 1], n) - ty) * EXTENT)
    return out


def tile_range(bbox, span, n):
    minx, miny, maxx, maxy = bbox
    buf = span * BUF / EXTENT
    x0 = int(math.floor((minx - buf + 180.0) / span))
    x1 = int(math.floor((maxx + buf + 180.0) / span))
    y0 = int(math.floor(merc_y(maxy + buf, n)))
    y1 = int(math.floor(merc_y(miny - buf, n)))
    x0 = max(0, min(n - 1, x0))
    x1 = max(0, min(n - 1, x1))
    y0 = max(0, min(n - 1, y0))
    y1 = max(0, min(n - 1, y1))
    return x0, x1, y0, y1


LO = -float(BUF)
HI = float(EXTENT + BUF)


def clip_line_tile(flat):
    """Clips a polyline in tile coordinates to the tile plus buffer; returns parts."""
    n = len(flat) // 2
    parts = []
    cur = None
    for i in range(n - 1):
        x1 = flat[2 * i]
        y1 = flat[2 * i + 1]
        x2 = flat[2 * i + 2]
        y2 = flat[2 * i + 3]
        dx = x2 - x1
        dy = y2 - y1
        t0 = 0.0
        t1 = 1.0
        ok = True
        for p, q in ((-dx, x1 - LO), (dx, HI - x1), (-dy, y1 - LO), (dy, HI - y1)):
            if p == 0.0:
                if q < 0.0:
                    ok = False
                    break
            else:
                r = q / p
                if p < 0.0:
                    if r > t1:
                        ok = False
                        break
                    if r > t0:
                        t0 = r
                else:
                    if r < t0:
                        ok = False
                        break
                    if r < t1:
                        t1 = r
        if not ok:
            if cur is not None and len(cur) >= 4:
                parts.append(cur)
            cur = None
            continue
        sx = x1 + t0 * dx
        sy = y1 + t0 * dy
        ex = x1 + t1 * dx
        ey = y1 + t1 * dy
        if cur is None:
            cur = [sx, sy, ex, ey]
        elif abs(cur[-2] - sx) > 1e-6 or abs(cur[-1] - sy) > 1e-6:
            if len(cur) >= 4:
                parts.append(cur)
            cur = [sx, sy, ex, ey]
        else:
            cur.extend((ex, ey))
    if cur is not None and len(cur) >= 4:
        parts.append(cur)
    return parts


def _clip_edge(pts, axis, bound, keep_greater):
    def inside(x, y):
        v = x if axis == 0 else y
        return v >= bound if keep_greater else v <= bound

    out = []
    if not pts:
        return out
    ax, ay = pts[-1]
    ain = inside(ax, ay)
    for bx, by in pts:
        bin_ = inside(bx, by)
        if bin_ != ain:
            if axis == 0:
                if bx != ax:
                    t = (bound - ax) / (bx - ax)
                    out.append((bound, ay + t * (by - ay)))
                else:
                    out.append((bound, by))
            else:
                if by != ay:
                    t = (bound - ay) / (by - ay)
                    out.append((ax + t * (bx - ax), bound))
                else:
                    out.append((bx, bound))
        if bin_:
            out.append((bx, by))
        ax, ay, ain = bx, by, bin_
    return out


def clip_polygon_tile(flat):
    """Sutherland-Hodgman clip of one ring in tile coordinates against the tile plus buffer."""
    pts = [(flat[i], flat[i + 1]) for i in range(0, len(flat) - 1, 2)]
    if len(pts) < 3:
        return None
    for axis, bound, keep_greater in ((0, LO, True), (0, HI, False), (1, LO, True), (1, HI, False)):
        pts = _clip_edge(pts, axis, bound, keep_greater)
        if len(pts) < 3:
            return None
    out = []
    for x, y in pts:
        out.append(x)
        out.append(y)
    return out


# ---------------------------------------------------------------------------
# MVT protobuf encoding (hand written; geometry follows the MapLibre decoder,
# whose cursor keeps its position across ClosePath)
# ---------------------------------------------------------------------------

def varint(n):
    out = bytearray()
    while n >= 0x80:
        out.append((n & 0x7F) | 0x80)
        n >>= 7
    out.append(n)
    return bytes(out)


def zigzag(n):
    return (n << 1) ^ (n >> 63)


def pb_var(field, value):
    return varint((field << 3) | 0) + varint(value)


def pb_len(field, payload):
    return varint((field << 3) | 2) + varint(len(payload)) + payload


def ring_signed_area(pts):
    # Shoelace in tile coordinates (y down): positive = clockwise on screen = MVT exterior.
    s = 0
    n = len(pts)
    x1, y1 = pts[n - 1]
    for x2, y2 in pts:
        s += x1 * y2 - x2 * y1
        x1, y1 = x2, y2
    return s


def encode_geometry(type_, parts):
    """parts: list of flat [x0, y0, x1, y1, ...] coordinate lists in tile space."""
    out = bytearray()
    cx = 0
    cy = 0
    if type_ == 2:  # LineString / MultiLineString
        for pts in parts:
            clean = []
            for i in range(0, len(pts) - 1, 2):
                xi = int(round(pts[i]))
                yi = int(round(pts[i + 1]))
                if clean and clean[-1] == (xi, yi):
                    continue
                clean.append((xi, yi))
            if len(clean) < 2:
                continue
            x, y = clean[0]
            out += varint(1 | (1 << 3))
            out += varint(zigzag(x - cx)) + varint(zigzag(y - cy))
            cx, cy = x, y
            out += varint(2 | ((len(clean) - 1) << 3))
            for x, y in clean[1:]:
                out += varint(zigzag(x - cx)) + varint(zigzag(y - cy))
                cx, cy = x, y
        return bytes(out) if out else None
    if type_ == 3:  # Polygon: first ring exterior (positive area), others holes (negative)
        rings = []
        for i, pts in enumerate(parts):
            clean = []
            for j in range(0, len(pts) - 1, 2):
                xi = int(round(pts[j]))
                yi = int(round(pts[j + 1]))
                if clean and clean[-1] == (xi, yi):
                    continue
                clean.append((xi, yi))
            if len(clean) > 1 and clean[0] == clean[-1]:
                clean.pop()
            if len(clean) < 3:
                if i == 0:
                    return None
                continue
            area = ring_signed_area(clean)
            if area == 0:
                if i == 0:
                    return None
                continue
            if (area > 0) != (i == 0):
                clean.reverse()
            rings.append(clean)
        if not rings:
            return None
        for clean in rings:
            x, y = clean[0]
            out += varint(1 | (1 << 3))
            out += varint(zigzag(x - cx)) + varint(zigzag(y - cy))
            cx, cy = x, y
            out += varint(2 | ((len(clean) - 1) << 3))
            for x, y in clean[1:]:
                out += varint(zigzag(x - cx)) + varint(zigzag(y - cy))
                cx, cy = x, y
            out += varint(7 | (1 << 3))  # ClosePath; cursor stays at the last vertex (MapLibre decoder)
        return bytes(out)
    return None


def encode_layer(name, features):
    """features: [(tags dict or None, type 2/3, parts)] -> serialized MVT Layer or None."""
    keys = []
    key_index = {}
    values = []
    value_index = {}
    encoded = []
    for tags, type_, parts in features:
        if not parts:
            continue
        geom = encode_geometry(type_, parts)
        if not geom:
            continue
        tag_ints = []
        if tags:
            for k, v in tags.items():
                ki = key_index.get(k)
                if ki is None:
                    ki = len(keys)
                    key_index[k] = ki
                    keys.append(k)
                vi = value_index.get(v)
                if vi is None:
                    vi = len(values)
                    value_index[v] = vi
                    values.append(v)
                tag_ints.append(ki)
                tag_ints.append(vi)
        fb = bytearray()
        fb += pb_var(3, type_)
        if tag_ints:
            packed = b"".join(varint(t) for t in tag_ints)
            fb += pb_len(2, packed)
        fb += pb_len(4, geom)
        encoded.append(pb_len(2, bytes(fb)))
    if not encoded:
        return None
    layer = bytearray()
    layer += pb_var(15, 2)  # version
    layer += pb_len(1, name.encode("utf-8"))
    for f in encoded:
        layer += f
    for k in keys:
        layer += pb_len(3, k.encode("utf-8"))
    for v in values:
        layer += pb_len(4, pb_len(1, v.encode("utf-8")))
    layer += pb_var(5, EXTENT)
    return bytes(layer)


def encode_tile(by_layer):
    out = bytearray()
    for name in LAYER_ORDER:
        feats = by_layer.get(name)
        if not feats:
            continue
        layer = encode_layer(name, feats)
        if layer:
            out += pb_len(3, layer)
    return bytes(out) if out else None


# ---------------------------------------------------------------------------
# PMTiles v3 writing
# ---------------------------------------------------------------------------

def zxy_to_tileid(z, x, y):
    """PMTiles v3 Hilbert tile id (reference zxyToTileId)."""
    acc = ((1 << z) * (1 << z) - 1) // 3
    a = z - 1
    tx, ty = x, y
    s = 1 << a if a >= 0 else 0
    while s > 0:
        rx = tx & s
        ry = ty & s
        acc += ((3 * rx) ^ ry) * (1 << a)
        if ry == 0:
            if rx != 0:
                tx, ty = s - 1 - ty, s - 1 - tx
            else:
                tx, ty = ty, tx
        a -= 1
        s >>= 1
    return acc


def tileid_to_zxy(i):
    """Inverse of zxy_to_tileid, used by the self-test reader."""
    if i == 0:
        return 0, 0, 0
    acc = 0
    z = 0
    while True:
        count = (1 << z) * (1 << z)
        if i < acc + count:
            break
        acc += count
        z += 1
    d = i - acc
    n = 1 << z
    tx = ty = 0
    t = d
    s = 1
    while s < n:
        rx = 1 & (t // 2)
        ry = 1 & (t ^ rx)
        if ry == 0:
            if rx == 1:
                tx = s - 1 - tx
                ty = s - 1 - ty
            tx, ty = ty, tx
        tx += s * rx
        ty += s * ry
        t //= 4
        s <<= 1
    return z, tx, ty


def serialize_dir(entries):
    """Columnar PMTiles directory: count, tile id deltas, run lengths, lengths, offsets+1."""
    out = bytearray()
    out += varint(len(entries))
    last = 0
    for tid, run, off, ln in entries:
        out += varint(tid - last)
        last = tid
    for tid, run, off, ln in entries:
        out += varint(run)
    for tid, run, off, ln in entries:
        out += varint(ln)
    for tid, run, off, ln in entries:
        out += varint(off + 1)
    return bytes(out)


DIR_LEAF_LIMIT = 14000  # keep root and each leaf comfortably under 16 KB


def build_directories(entries):
    """Returns (root_bytes, leaves_bytes) from sorted leaf entries [(tid, 1, off, len)]."""
    root = serialize_dir(entries)
    if len(root) <= DIR_LEAF_LIMIT:
        return root, b""
    # Split into leaves; each leaf is a run of consecutive entries serialized on its own.
    # Serializing the whole group on each append is O(n^2), so check only every 32 entries
    # and at the end.
    groups = []
    cur = []
    for i, e in enumerate(entries):
        cur.append(e)
        if len(cur) % 32 == 0 or i == len(entries) - 1:
            if len(serialize_dir(cur)) > DIR_LEAF_LIMIT and len(cur) > 1:
                cur.pop()
                groups.append(cur)
                cur = [e]
    if cur:
        groups.append(cur)
    leaves = bytearray()
    root_entries = []
    for g in groups:
        blob = serialize_dir(g)
        root_entries.append((g[0][0], 0, len(leaves), len(blob)))
        leaves += blob
    root = serialize_dir(root_entries)
    if len(root) > 16384:
        raise RuntimeError(f"root directory too large after leaf split: {len(root)} bytes")
    return root, bytes(leaves)


def write_pmtiles(out_path, tiles_sorted, meta, tile_type=1):
    """tiles_sorted: [(tile_id, gzip_mvt_bytes)] in tile id order."""
    tiledata = bytearray()
    entries = []
    offset = 0
    for tid, data in tiles_sorted:
        entries.append((tid, 1, offset, len(data)))
        tiledata += data
        offset += len(data)
    root, leaves = build_directories(entries)
    meta_bytes = json.dumps(meta, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    header_len = 127
    root_off = header_len
    meta_off = root_off + len(root)
    leaf_off = meta_off + len(meta_bytes)
    tile_off = leaf_off + len(leaves)
    header = struct.pack(
        "<7sB8Q3Q6B4iBii",
        b"PMTiles",
        3,
        root_off,
        len(root),
        meta_off,
        len(meta_bytes),
        leaf_off,
        len(leaves),
        tile_off,
        len(tiledata),
        len(entries),  # addressed tiles
        len(entries),  # tile entries
        len(entries),  # tile contents (no dedup)
        1,  # clustered
        1,  # internal compression: none (PMTiles v3: 1 = none, 2 = gzip)
        2,  # tile compression: gzip
        tile_type,  # 1 = MVT
        MIN_ZOOM,
        MAX_ZOOM,
        int(round(BBOX[0] * 1e7)),
        int(round(BBOX[1] * 1e7)),
        int(round(BBOX[2] * 1e7)),
        int(round(BBOX[3] * 1e7)),
        7,
        int(round(((BBOX[0] + BBOX[2]) / 2) * 1e7)),
        int(round(((BBOX[1] + BBOX[3]) / 2) * 1e7)),
    )
    assert len(header) == header_len, len(header)
    tmp = out_path + ".tmp"
    with open(tmp, "wb") as f:
        f.write(header)
        f.write(root)
        f.write(meta_bytes)
        f.write(leaves)
        f.write(tiledata)
    os.replace(tmp, out_path)
    return {
        "size": os.path.getsize(out_path),
        "tiles": len(entries),
        "root_len": len(root),
        "leaf_len": len(leaves),
        "meta_len": len(meta_bytes),
        "tile_off": tile_off,
    }


# ---------------------------------------------------------------------------
# Prep 1: OSM areas (water / parks / urban polygons) and river lines
# ---------------------------------------------------------------------------

def classify_area(tg):
    nat = tg.get("natural")
    lu = tg.get("landuse")
    lei = tg.get("leisure")
    bnd = tg.get("boundary")
    if nat == "water" or lu in ("reservoir", "basin") or tg.get("waterway") == "riverbank":
        return "water"
    if (
        nat in ("wood", "scrub", "wetland", "grassland", "heath")
        or lu in ("forest", "meadow", "conservation")
        or lei in ("park", "nature_reserve", "garden")
        or bnd in ("protected_area", "national_park")
    ):
        return "parks"
    if lu in ("residential", "commercial", "retail", "industrial"):
        return "urban"
    return None


def _ring_flat(ring, k):
    flat = []
    for nd in ring:
        loc = nd.location
        if loc.valid():
            flat.append(loc.lon)
            flat.append(loc.lat)
    n = len(flat) // 2
    if n >= 2 and flat[0] == flat[2 * n - 2] and flat[1] == flat[2 * n - 1]:
        flat = flat[:-2]
    return flat


def collect_osm(work):
    path = os.path.join(work, "osm.pkl")
    if os.path.exists(path):
        log("reusing cached OSM areas and rivers", path)
        with open(path, "rb") as f:
            return pickle.load(f)
    if not os.path.exists(PBF):
        raise SystemExit(f"OSM extract not found: {PBF} (set KORO_OSM_PBF)")
    import osmium

    t0 = time.time()
    loc_path = os.path.join(work, "loc.cache")
    if os.path.exists(loc_path):
        os.remove(loc_path)
    fp = osmium.FileProcessor(PBF)
    fp.with_locations(osmium.index.create_map(f"sparse_file_array,{loc_path}"))
    fp.with_areas(osmium.filter.TagFilter(*AREA_TAGS))

    polys = {"water": [], "parks": [], "urban": []}
    rivers = {"river": [], "stream": []}
    skipped_area = {"water": 0, "parks": 0, "urban": 0}
    area_count = 0
    river_count = 0
    for o in fp:
        if o.is_area():
            tg = o.tags
            layer = classify_area(tg)
            if layer is None:
                continue
            area_count += 1
            if area_count % 200000 == 0:
                log("  osm areas seen", area_count, round(time.time() - t0, 1), "s")
            min_area = MIN_AREA_M2[layer]
            for ring in o.outer_rings():
                flat = _ring_flat(ring, 1.0)
                if len(flat) < 8:
                    continue
                if ring_area_m2(flat) < min_area:
                    skipped_area[layer] += 1
                    continue
                lat0 = sum(flat[1::2]) / (len(flat) // 2)
                k = 1.0 / math.cos(math.radians(lat0))
                outer = simplify_ring(flat, SIMP_BASE_DEG, k)
                if len(outer) < 8:
                    continue
                rings = [array.array("d", outer)]
                for hring in o.inner_rings(ring):
                    hflat = _ring_flat(hring, 1.0)
                    if len(hflat) < 8:
                        continue
                    hole = simplify_ring(hflat, SIMP_BASE_DEG, k)
                    if len(hole) >= 8:
                        rings.append(array.array("d", hole))
                polys[layer].append((rings, bbox_of_flat(outer)))
        elif o.is_way():
            tg = o.tags
            ww = tg.get("waterway")
            kind = RIVER_CLASSES.get(ww)
            if kind is None:
                continue
            flat = []
            for nd in o.nodes:
                loc = nd.location
                if loc.valid():
                    flat.append(loc.lon)
                    flat.append(loc.lat)
            if len(flat) < 4:
                continue
            lat0 = sum(flat[1::2]) / (len(flat) // 2)
            k = 1.0 / math.cos(math.radians(lat0))
            simp = simplify_line(flat, SIMP_BASE_DEG, k)
            if len(simp) < 4:
                continue
            rivers[kind].append((array.array("d", simp), bbox_of_flat(simp)))
            river_count += 1
    for layer in ("water", "parks", "urban"):
        if polys[layer]:
            bb = polys[layer][0][1]
            for _, b in polys[layer][1:]:
                bb = merge_bbox(bb, b)
            log(f"  {layer}: {len(polys[layer])} polygons (dropped {skipped_area[layer]} under {MIN_AREA_M2[layer] / 10000:.0f} ha), bbox {tuple(round(v, 3) for v in bb)}")
        else:
            log(f"  {layer}: none")
    log(f"  rivers: {len(rivers['river'])}, streams: {len(rivers['stream'])}, ways seen {river_count}")
    log(f"OSM pass done in {time.time() - t0:.1f} s")
    data = {"polys": polys, "rivers": rivers}
    with open(path, "wb") as f:
        pickle.dump(data, f, protocol=pickle.HIGHEST_PROTOCOL)
    del fp
    gc.collect()
    return data


# ---------------------------------------------------------------------------
# Prep 2: roads from the web road fixture
# ---------------------------------------------------------------------------

def merge_chains(items):
    """Joins ways of one road class end to end where exactly two way ends meet.

    Cuts the feature count (each junction disappears into one longer feature),
    which is the main size cost of the high zoom road tiles. Dead ends and
    junctions of three or more ways stay as they are.
    """
    ends = defaultdict(list)
    for i, (flat, _bb) in enumerate(items):
        a = (round(flat[0], 6), round(flat[1], 6))
        b = (round(flat[-2], 6), round(flat[-1], 6))
        ends[a].append((i, 0))
        ends[b].append((i, 1))
    used = bytearray(len(items))
    out = []
    for i in range(len(items)):
        if used[i]:
            continue
        used[i] = 1
        pts = list(items[i][0])
        # Extend the tail while the end point is a plain two-way meeting point.
        while True:
            key = (round(pts[-2], 6), round(pts[-1], 6))
            inc = ends.get(key)
            if not inc or len(inc) != 2:
                break
            nxt = None
            for j, side in inc:
                if not used[j]:
                    nxt = (j, side)
                    break
            if nxt is None:
                break
            j, side = nxt
            used[j] = 1
            fj = items[j][0]
            if side == 0:  # the next way starts here
                pts.extend(fj[2:])
            else:  # the next way ends here: walk it backwards
                for k in range(len(fj) - 4, -1, -2):
                    pts.append(fj[k])
                    pts.append(fj[k + 1])
        # Extend the head the same way.
        while True:
            key = (round(pts[0], 6), round(pts[1], 6))
            inc = ends.get(key)
            if not inc or len(inc) != 2:
                break
            nxt = None
            for j, side in inc:
                if not used[j]:
                    nxt = (j, side)
                    break
            if nxt is None:
                break
            j, side = nxt
            used[j] = 1
            fj = items[j][0]
            if side == 1:  # the next way ends here: prepend it forwards without its last point
                pts = list(fj[:-2]) + pts
            else:  # the next way starts here: prepend it backwards without its first point
                head = []
                for k in range(len(fj) - 2, 1, -2):
                    head.append(fj[k])
                    head.append(fj[k + 1])
                pts = head + pts
        flat = array.array("d", pts)
        xs = flat[0::2]
        ys = flat[1::2]
        out.append((flat, (min(xs), min(ys), max(xs), max(ys))))
    return out


def collect_roads(work):
    path = os.path.join(work, "roads.pkl")
    if os.path.exists(path):
        log("reusing cached roads", path)
        with open(path, "rb") as f:
            return pickle.load(f)
    t0 = time.time()
    src = os.path.join(DATA_DIR, PREFIX + "highways.geojson")
    log("reading", src)
    with open(src, "r", encoding="utf-8") as f:
        data = json.load(f)
    roads = {c: [] for c in ROAD_CLASSES}
    for feat in data["features"]:
        cls = feat["properties"].get("class")
        bucket = roads.get(cls)
        if bucket is None:
            continue
        geom = feat["geometry"]
        if geom["type"] != "LineString":
            continue
        coords = geom["coordinates"]
        flat = array.array("d")
        minx = miny = 1e9
        maxx = maxy = -1e9
        for pt in coords:
            x = float(pt[0])
            y = float(pt[1])
            flat.append(x)
            flat.append(y)
            if x < minx:
                minx = x
            if x > maxx:
                maxx = x
            if y < miny:
                miny = y
            if y > maxy:
                maxy = y
        if len(flat) < 4:
            continue
        roads[cls].append((flat, (minx, miny, maxx, maxy)))
    del data
    gc.collect()
    for c in ROAD_CLASSES:
        before = len(roads[c])
        roads[c] = merge_chains(roads[c])
        log(f"  roads {c}: {before} ways -> {len(roads[c])} chains")
    log(f"roads read and merged in {time.time() - t0:.1f} s")
    with open(path, "wb") as f:
        pickle.dump(roads, f, protocol=pickle.HIGHEST_PROTOCOL)
    return roads


# ---------------------------------------------------------------------------
# Prep 3: the sea from the terrain grid (smoothed and simplified)
# ---------------------------------------------------------------------------

def build_sea(work):
    path = os.path.join(work, "sea.pkl")
    if os.path.exists(path):
        log("reusing cached sea polygon", path)
        with open(path, "rb") as f:
            return pickle.load(f)
    t0 = time.time()
    meta = json.load(open(os.path.join(DATA_DIR, PREFIX + "elevation.json"), "r", encoding="utf-8"))
    cols, rows, sp = meta["cols"], meta["rows"], meta["spacing"]
    west, south, east, north = meta["bbox"]
    with gzip.open(os.path.join(DATA_DIR, PREFIX + "elevation.bin.gz"), "rb") as f:
        raw = f.read()
    grid = np.frombuffer(raw, dtype="<i2").reshape(rows, cols)
    sea = grid < 0
    pad = np.zeros((rows + 2, cols + 2), dtype=bool)
    pad[1:-1, 1:-1] = sea

    # Boundary edges of the sea cells, with sea on the left (CCW in map coordinates).
    # The padded grid has rows+2 by cols+2 cells and rows+3 by cols+3 vertices, so
    # vertex (vr, vc) maps to lng = west + (vc-1)*sp, lat = north - (vr-1)*sp.
    # Padded cell (r, c) has corners NW=(r, c), NE=(r, c+1), SE=(r+1, c+1), SW=(r+1, c).
    stride = cols + 3

    def vid(vr, vc):
        return vr * stride + vc

    edges = defaultdict(list)
    # south edges: SW -> SE when the south neighbour is land
    idx = np.argwhere(pad & ~np.roll(pad, -1, axis=0))  # pad[r,c] true, pad[r+1,c] false
    for r, c in idx:
        edges[vid(r + 1, c)].append(vid(r + 1, c + 1))
    # north edges: NE -> NW when the north neighbour is land
    idx = np.argwhere(pad & ~np.roll(pad, 1, axis=0))
    for r, c in idx:
        edges[vid(r, c + 1)].append(vid(r, c))
    # west edges: NW -> SW when the west neighbour is land
    idx = np.argwhere(pad & ~np.roll(pad, 1, axis=1))
    for r, c in idx:
        edges[vid(r, c)].append(vid(r + 1, c))
    # east edges: SE -> NE when the east neighbour is land
    idx = np.argwhere(pad & ~np.roll(pad, -1, axis=1))
    for r, c in idx:
        edges[vid(r + 1, c + 1)].append(vid(r, c + 1))

    def vcoords(v):
        vr, vc = divmod(v, stride)
        return (west + (vc - 1) * sp, north - (vr - 1) * sp)

    rings = []
    total_edges = sum(len(v) for v in edges.values())
    used = 0
    while edges:
        start = next(iter(edges))
        ring = [start]
        cur = start
        while True:
            outs = edges.get(cur)
            if not outs:
                break
            nxt = outs.pop()
            if not outs:
                del edges[cur]
            used += 1
            if nxt == start:
                break
            ring.append(nxt)
            cur = nxt
        if len(ring) >= 4:
            rings.append(ring)
    log(f"  sea boundary edges {total_edges}, traced {used}, rings {len(rings)}")
    out = []
    kept = 0
    for ring in rings:
        flat = []
        for v in ring:
            x, y = vcoords(v)
            flat.append(x)
            flat.append(y)
        # Drop tiny islands and ponds (under 1 km2).
        if ring_area_m2(flat) < 1_000_000.0:
            continue
        # Chaikin corner cutting twice to round the 250 m grid steps.
        pts = [(flat[i], flat[i + 1]) for i in range(0, len(flat), 2)]
        for _ in range(2):
            npts = len(pts)
            nxt = []
            for i in range(npts):
                x0, y0 = pts[i]
                x1, y1 = pts[(i + 1) % npts]
                nxt.append((0.75 * x0 + 0.25 * x1, 0.75 * y0 + 0.25 * y1))
                nxt.append((0.25 * x0 + 0.75 * x1, 0.25 * y0 + 0.75 * y1))
            pts = nxt
        flat = []
        for x, y in pts:
            flat.append(x)
            flat.append(y)
        lat0 = sum(flat[1::2]) / (len(flat) // 2)
        k = 1.0 / math.cos(math.radians(lat0))
        simp = simplify_ring(flat, SEA_SIMPLIFY_DEG, k)
        if len(simp) < 8:
            continue
        arr = array.array("d", simp)
        out.append(([arr], bbox_of_flat(simp)))
        kept += 1
    total_pts = sum(len(p[0][0]) // 2 for p in out)
    log(f"  sea polygons kept {kept}, points {total_pts}, built in {time.time() - t0:.1f} s")
    with open(path, "wb") as f:
        pickle.dump(out, f, protocol=pickle.HIGHEST_PROTOCOL)
    return out


def _point_in_ring(x, y, ring):
    """Ray-casting test: is (x, y) inside the flat [lon, lat, ...] ring?"""
    inside = False
    n = len(ring) // 2
    j = n - 1
    for i in range(n):
        xi, yi = ring[2 * i], ring[2 * i + 1]
        xj, yj = ring[2 * j], ring[2 * j + 1]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            inside = not inside
        j = i
    return inside


def drop_marine_parks(parks):
    """Drops park polygons that sit in the sea (marine national parks and sanctuaries).

    The park list comes from OSM tags, so it includes protected areas that lie wholly
    or mostly in coastal water; painted green they look like blocks in the bay and
    ocean. Polygons of 20 km2 or more, and any polygon near the coast, are sampled on
    a 16 x 16 grid inside the ring and dropped when at least half of the land-or-sea
    sample points fall on sea cells (elevation below 0 m) of the terrain grid. Small
    parks are dropped when 60% of their vertices and centroid are sea cells.
    """
    meta = json.load(open(os.path.join(DATA_DIR, PREFIX + "elevation.json"), "r", encoding="utf-8"))
    rows, cols, sp = meta["rows"], meta["cols"], meta["spacing"]
    west, south, east, north = meta["bbox"]
    with gzip.open(os.path.join(DATA_DIR, PREFIX + "elevation.bin.gz"), "rb") as f:
        raw = f.read()
    grid = np.frombuffer(raw, dtype="<i2").reshape(rows, cols)

    def is_sea(x, y):
        # The terrain grid ends at -39.2 (Bass Strait); everything south of it is sea.
        if y < south:
            return True
        if x < west or x > east or y > north:
            return False
        c = min(cols - 1, max(0, int((x - west) / sp)))
        r = min(rows - 1, max(0, int((north - y) / sp)))
        return grid[r, c] < 0

    kept = []
    dropped = 0
    for rings, bb in parks:
        outer = rings[0]
        w, s, e, n_ = bb
        area_km2 = (e - w) * 111.0 * (n_ - s) * 88.0
        n = len(outer) // 2
        step = max(1, n // 48)
        xs = [outer[2 * i] for i in range(0, n, step)]
        ys = [outer[2 * i + 1] for i in range(0, n, step)]
        xs.append(sum(xs) / len(xs))
        ys.append(sum(ys) / len(ys))
        sea = sum(1 for x, y in zip(xs, ys) if is_sea(x, y))
        frac = sea / len(xs)
        if area_km2 >= 20.0 and (e - w) >= 0.01 and (n_ - s) >= 0.01:
            N = 16
            tot = inside_sea = 0
            for i in range(N):
                x = w + (e - w) * (i + 0.5) / N
                for j in range(N):
                    y = s + (n_ - s) * (j + 0.5) / N
                    if not _point_in_ring(x, y, outer):
                        continue
                    tot += 1
                    if is_sea(x, y):
                        inside_sea += 1
            if tot >= 6:
                frac = inside_sea / tot
                if frac >= 0.5:
                    dropped += 1
                    continue
                kept.append((rings, bb))
                continue
        if frac >= 0.6:
            dropped += 1
            continue
        kept.append((rings, bb))
    log(f"  parks: dropped {dropped} sea polygons (marine parks and sanctuaries), kept {len(kept)}")
    return kept


# ---------------------------------------------------------------------------
# Tiles
# ---------------------------------------------------------------------------

def build_tiles(roads, polys, rivers, sea, only_zooms=None):
    """Returns {(z, tx, ty): gzip MVT bytes}."""
    layers_data = {
        "water": [(rings, bb) for rings, bb in sea] + polys["water"],
        "parks": polys["parks"],
        "urban": polys["urban"],
    }
    results = {}
    for z in range(MIN_ZOOM, MAX_ZOOM + 1):
        if only_zooms is not None and z not in only_zooms:
            continue
        t0 = time.time()
        span = 360.0 / (1 << z)
        n = 1 << z
        tol_deg = TOL_PX * span / EXTENT
        tiles = {}

        def add(tx, ty, layer, tags, type_, parts):
            key = (tx, ty)
            by_layer = tiles.get(key)
            if by_layer is None:
                by_layer = {}
                tiles[key] = by_layer
            lst = by_layer.get(layer)
            if lst is None:
                lst = []
                by_layer[layer] = lst
            lst.append((tags, type_, parts))

        # --- polygons (base layers only, zooms 0..11)
        if z <= BASE_MAX_ZOOM:
            for layer, min_z in (("water", 0), ("parks", 4), ("urban", 4)):
                if z < min_z:
                    continue
                for rings, bbox in layers_data[layer]:
                    latc = (bbox[1] + bbox[3]) * 0.5
                    m_per_px = 111320.0 * math.cos(math.radians(latc)) * span / EXTENT
                    area = ring_area_m2(rings[0])
                    if area < MIN_KEEP_M2[layer] or area < MIN_PX_AREA[layer] * m_per_px * m_per_px:
                        continue
                    k = 1.0 / math.cos(math.radians(latc))
                    srings = []
                    for ring in rings:
                        r = simplify_ring(ring, POLY_TOL_PX[layer] * span / EXTENT, k)
                        if len(r) >= 8:
                            srings.append(r)
                    if not srings:
                        continue
                    sb = bbox_of_flat(srings[0])
                    x0, x1, y0, y1 = tile_range(sb, span, n)
                    for ty in range(y0, y1 + 1):
                        for tx in range(x0, x1 + 1):
                            parts = []
                            ok = True
                            for idx, ring in enumerate(srings):
                                pts = to_tile_flat(ring, tx, ty, span, n)
                                clipped = clip_polygon_tile(pts)
                                if clipped is None:
                                    if idx == 0:
                                        ok = False
                                        break
                                    continue
                                simp = simplify_ring(clipped, TOL_PX, 1.0)
                                if len(simp) < 6:
                                    if idx == 0:
                                        ok = False
                                        break
                                    continue
                                parts.append(simp)
                            if ok and parts:
                                add(tx, ty, layer, None, 3, parts)

        # --- rivers (river and canal lines, zooms 5..10) and streams (zoom 10)
        for cls, zooms in RIVER_ZOOMS.items():
            if z not in zooms or not rivers.get(cls):
                continue
            for flat, bbox in rivers[cls]:
                k = 1.0 / math.cos(math.radians((bbox[1] + bbox[3]) * 0.5))
                simp = simplify_line(flat, RIVER_TOL_PX * span / EXTENT, k)
                if len(simp) < 4:
                    continue
                sb = bbox_of_flat(simp)
                x0, x1, y0, y1 = tile_range(sb, span, n)
                for ty in range(y0, y1 + 1):
                    for tx in range(x0, x1 + 1):
                        pts = to_tile_flat(simp, tx, ty, span, n)
                        parts = clip_line_tile(pts)
                        if not parts:
                            continue
                        outp = []
                        for part in parts:
                            sp = simplify_line(part, RIVER_TOL_PX, 1.0)
                            if len(sp) >= 4:
                                outp.append(sp)
                        if outp:
                            add(tx, ty, "rivers", {"class": cls}, 2, outp)

        # --- roads: every zoom 4..14
        if z >= 4:
            for cls in ROAD_CLASSES:
                zmin, zmax = ROAD_ZOOMS[cls]
                if z < zmin or z > zmax:
                    continue
                tags = {"class": cls}
                for flat, bbox in roads[cls]:
                    k = 1.0 / math.cos(math.radians((bbox[1] + bbox[3]) * 0.5))
                    simp = simplify_line(flat, tol_deg, k)
                    if len(simp) < 4:
                        continue
                    sb = bbox_of_flat(simp)
                    x0, x1, y0, y1 = tile_range(sb, span, n)
                    for ty in range(y0, y1 + 1):
                        for tx in range(x0, x1 + 1):
                            pts = to_tile_flat(simp, tx, ty, span, n)
                            parts = clip_line_tile(pts)
                            if not parts:
                                continue
                            outp = []
                            for part in parts:
                                sp = simplify_line(part, TOL_PX, 1.0)
                                if len(sp) >= 4:
                                    outp.append(sp)
                            if outp:
                                add(tx, ty, "roads", tags, 2, outp)

        # --- encode tiles for this zoom
        zbytes = 0
        zmax_tile = 0
        layer_feats = defaultdict(int)
        layer_bytes = defaultdict(int)
        for (tx, ty), by_layer in tiles.items():
            raw = encode_tile(by_layer)
            if not raw:
                continue
            gz = gzip.compress(raw, compresslevel=9, mtime=0)
            results[(z, tx, ty)] = gz
            zbytes += len(gz)
            if len(gz) > zmax_tile:
                zmax_tile = len(gz)
            for name, lst in by_layer.items():
                layer_feats[name] += len(lst)
                if name in by_layer:
                    lb = encode_layer(name, lst)
                    if lb:
                        layer_bytes[name] += len(gzip.compress(lb, compresslevel=9, mtime=0))
        log(
            f"z{z}: tiles {len(tiles)} kept {sum(1 for k in results if k[0] == z)}, "
            f"gzip {zbytes / 1024:.0f} KB, max tile {zmax_tile / 1024:.1f} KB, "
            f"features {dict(layer_feats)}, layer bytes { {k: round(v / 1024) for k, v in layer_bytes.items()} } KB, "
            f"{time.time() - t0:.1f} s"
        )
        del tiles
        gc.collect()
    return results


def write_archive(results, out_path):
    items = []
    for (z, tx, ty), data in results.items():
        items.append((zxy_to_tileid(z, tx, ty), data))
    items.sort(key=lambda it: it[0])
    meta = {
        "name": "Koro Maps basemap",
        "attribution": "© OpenStreetMap contributors (ODbL); terrain: Mapzen terrain tiles",
        "vector_layers": [
            {"id": "water"},
            {"id": "parks"},
            {"id": "urban"},
            {"id": "rivers"},
            {"id": "roads"},
        ],
    }
    info = write_pmtiles(out_path, items, meta)
    log(f"wrote {out_path}: {info['size'] / 1048576:.2f} MB ({info['size']} bytes), "
        f"{info['tiles']} tiles, root {info['root_len']} B, leaves {info['leaf_len']} B, meta {info['meta_len']} B")
    per_zoom = defaultdict(lambda: [0, 0])
    for (z, tx, ty), data in results.items():
        per_zoom[z][0] += 1
        per_zoom[z][1] += len(data)
    for z in sorted(per_zoom):
        c, b = per_zoom[z]
        log(f"  zoom {z:2d}: {c:5d} tiles, {b / 1048576:.2f} MB")
    return info


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--state", choices=sorted(STATES), default="vic", help="Australian state or territory (default: vic)")
    ap.add_argument("--stage", choices=["all", "prep", "tiles"], default="all")
    ap.add_argument("--zooms", help="comma separated zoom list for the tiles stage (debug)")
    ap.add_argument("--out", default=None)
    args = ap.parse_args(argv)
    configure(args.state)
    out = args.out if args.out is not None else OUT
    os.makedirs(WORK, exist_ok=True)
    t0 = time.time()
    if args.stage in ("all", "prep"):
        osm = collect_osm(WORK)
        roads = collect_roads(WORK)
        sea = build_sea(WORK)
    else:
        with open(os.path.join(WORK, "osm.pkl"), "rb") as f:
            osm = pickle.load(f)
        with open(os.path.join(WORK, "roads.pkl"), "rb") as f:
            roads = pickle.load(f)
        with open(os.path.join(WORK, "sea.pkl"), "rb") as f:
            sea = pickle.load(f)
    if args.stage in ("all", "tiles"):
        osm["polys"]["parks"] = drop_marine_parks(osm["polys"]["parks"])
        only = None
        if args.zooms:
            only = {int(v) for v in args.zooms.split(",")}
        results = build_tiles(roads, osm["polys"], osm["rivers"], sea, only_zooms=only)
        write_archive(results, out)
    log(f"total {time.time() - t0:.1f} s")


if __name__ == "__main__":
    main()
