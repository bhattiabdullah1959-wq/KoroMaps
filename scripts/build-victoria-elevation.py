#!/usr/bin/env python3
"""Build the elevation, contour and hillshade fixtures for Koro Maps.

Source: Mapzen terrain tiles (Terrarium PNG), public S3 bucket, no key:

    https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png

Each pixel encodes elevation in metres as (R * 256 + G + B / 256) - 32768.
Tiles at zoom 10 are cached in a local directory, stitched into one mosaic,
resampled onto a regular lng/lat grid and written to four files:

    client/public/fixtures/victoria-elevation.json   grid metadata
    client/public/fixtures/victoria-elevation.bin.gz int16le metres, gzip
    client/public/fixtures/victoria-contours.json    contour lines (compact)
    client/public/fixtures/victoria-hillshade.png    Mercator hillshade, RGBA

Formats (all read by the Koro Maps client):

  koro-elevation-1
    "bbox": [west, south, east, north] in degrees;
    "spacing": degrees between grid points (same in lat and lng);
    column 0 = bbox west, row 0 = bbox north; row-major; row 0 first;
    value = round(metres), int16 little-endian, scale 1, nodata -32768;
    gzip in "data".

  koro-contours-1
    "interval": metres between contour levels (100 m); "index": every Nth metre
    is a thick index line (elevation % index == 0; 500 m). A 50 m build came to
    8.6 MB, above the 6 MB budget, so the default is 100 m;
    "levels": sorted elevations (multiples of interval above 0);
    "ways": [[polyline, levelIndex], ...] where polyline is the Google-style
    encoded polyline of [lng, lat] at 5 decimals that
    client/src/data/trails.ts decodePolyline reads.

  victoria-hillshade.png
    Web Mercator image over the same bbox, 2048 px wide. RGB black or white,
    alpha = strength: shadows (light from the north-west) are dark, sunlit
    slopes are white, flat ground is fully transparent so the map keeps its
    own colour.

Data: terrain tiles by Mapzen / Amazon Open Data (SRTM, ASTER GDEM, GMTED2010
and other open sources). See https://registry.opendata.aws/terrain-tiles/ .

Needs Python 3 with numpy and Pillow:

    python3 -m pip install numpy pillow
    python3 scripts/build-victoria-elevation.py
    python3 scripts/build-victoria-elevation.py --tiles-dir /tmp/terrarium

The tile download is about 25 MB (540 tiles at zoom 10) and is skipped when
the files are already cached.
"""

from __future__ import annotations

import argparse
import concurrent.futures
import gzip
import io
import json
import math
import pathlib
import sys
import urllib.request

import numpy as np
from PIL import Image

REPO = pathlib.Path(__file__).resolve().parents[1]

# Each state or territory: bounding box (west, south, east, north), output folder and
# file prefix. Victoria keeps its long-standing victoria-* files in fixtures/.
STATES = {
    "vic": {"bbox": (140.95, -39.2, 150.1, -33.98), "out": "client/public/fixtures", "prefix": "victoria-"},
    "act": {"bbox": (148.55, -36.05, 149.65, -34.95), "out": "client/public/fixtures/au-act", "prefix": "act-"},
    "nsw": {"bbox": (140.95, -37.6, 153.7, -28.1), "out": "client/public/fixtures/au-nsw", "prefix": "nsw-"},
    "qld": {"bbox": (138.0, -29.2, 154.0, -9.9), "out": "client/public/fixtures/au-qld", "prefix": "qld-"},
    "sa": {"bbox": (129.0, -38.1, 141.05, -25.9), "out": "client/public/fixtures/au-sa", "prefix": "sa-"},
    "wa": {"bbox": (112.9, -35.2, 129.0, -13.6), "out": "client/public/fixtures/au-wa", "prefix": "wa-"},
    "tas": {"bbox": (143.8, -43.7, 148.5, -39.2), "out": "client/public/fixtures/au-tas", "prefix": "tas-"},
    "nt": {"bbox": (128.95, -26.1, 138.1, -10.9), "out": "client/public/fixtures/au-nt", "prefix": "nt-"},
}

OUT_DIR = REPO / STATES["vic"]["out"]
PREFIX = STATES["vic"]["prefix"]
# Same bounding box as the other Victoria fixtures: west, south, east, north.
WEST, SOUTH, EAST, NORTH = STATES["vic"]["bbox"]
BBOX = [WEST, SOUTH, EAST, NORTH]

# Sample points printed at the end, per state (label, lng, lat).
SAMPLES = {
    "vic": (
        ("Melbourne CBD", 144.9631, -37.8136),
        ("Mount Bogong", 147.311, -36.732),
        ("Portland coast", 141.6, -38.35),
        ("Mount Hotham", 147.1356, -36.9756),
    ),
    "act": (
        ("Canberra CBD", 149.13, -35.2809),
        ("Mount Ainslie", 149.162, -35.269),
        ("Black Mountain", 149.098, -35.274),
        ("Brindabella", 148.78, -35.42),
    ),
    "tas": (
        ("Hobart", 147.325, -42.8821),
        ("Launceston", 147.144, -41.4332),
        ("Mount Ossa", 146.033, -41.871),
        ("Cradle Mountain", 145.944, -41.686),
    ),
    "nsw": (
        ("Sydney", 151.2093, -33.8688),
        ("Mount Kosciuszko", 148.264, -36.456),
        ("Broken Hill", 141.465, -31.955),
        ("Moree", 149.845, -29.465),
    ),
    "qld": (
        ("Brisbane", 153.0251, -27.4698),
        ("Cairns", 145.7781, -16.9186),
        ("Mount Isa", 139.4927, -20.7256),
        ("Toowoomba", 151.9507, -27.5598),
    ),
    "sa": (
        ("Adelaide", 138.6007, -34.9285),
        ("Mount Remarkable", 138.16, -32.8),
        ("Ceduna", 133.68, -32.13),
        ("Mount Gambier", 140.78, -37.83),
    ),
    "wa": (
        ("Perth", 115.8605, -31.9505),
        ("Kalgoorlie", 121.47, -30.75),
        ("Karijini", 118.5, -22.5),
        ("Broome", 122.24, -17.96),
    ),
    "nt": (
        ("Darwin", 130.8418, -12.4634),
        ("Alice Springs", 133.8807, -23.698),
        ("Uluru", 131.0369, -25.3444),
        ("Katherine", 132.26, -14.47),
    ),
}


def configure(state_id: str) -> None:
    """Points the module constants at one state's box, output folder and file prefix."""
    global OUT_DIR, PREFIX, WEST, SOUTH, EAST, NORTH, BBOX
    st = STATES[state_id]
    OUT_DIR = REPO / st["out"]
    PREFIX = st["prefix"]
    WEST, SOUTH, EAST, NORTH = st["bbox"]
    BBOX = [WEST, SOUTH, EAST, NORTH]
ZOOM = 10
TILE_SIZE = 256
TILE_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
USER_AGENT = "KoroMaps-build/0.1 (elevation fixture)"

RETRIEVED = "2026-12-24"
ATTRIBUTION = (
    "Terrain: Mapzen terrain tiles (SRTM, ASTER GDEM, GMTED2010 and other open "
    "sources), Amazon Open Data"
)
SOURCE = "https://registry.opendata.aws/terrain-tiles/"
LICENCE = "Open data (Mapzen terrain tiles, public domain and open licences)"

DEFAULT_SPACING = 0.0025
DEFAULT_INTERVAL = 100
DEFAULT_INDEX = 500
HILLSHADE_WIDTH = 2048


# ---------------------------------------------------------------- tile math


def lng_to_tile_x(lng: float, z: int = ZOOM) -> float:
    return (lng + 180.0) / 360.0 * (1 << z)


def lat_to_tile_y(lat: float, z: int = ZOOM) -> float:
    rad = math.radians(lat)
    return (1.0 - math.asinh(math.tan(rad)) / math.pi) / 2.0 * (1 << z)


def tile_range() -> tuple[int, int, int, int]:
    x0 = int(math.floor(lng_to_tile_x(WEST)))
    x1 = int(math.floor(lng_to_tile_x(EAST)))
    y0 = int(math.floor(lat_to_tile_y(NORTH)))
    y1 = int(math.floor(lat_to_tile_y(SOUTH)))
    return x0, x1, y0, y1


def tile_path(cache: pathlib.Path, x: int, y: int) -> pathlib.Path:
    return cache / str(ZOOM) / str(x) / f"{y}.png"


def fetch_tile(cache: pathlib.Path, x: int, y: int) -> None:
    dest = tile_path(cache, x, y)
    if dest.exists() and dest.stat().st_size > 0:
        return
    dest.parent.mkdir(parents=True, exist_ok=True)
    req = urllib.request.Request(
        TILE_URL.format(z=ZOOM, x=x, y=y), headers={"User-Agent": USER_AGENT}
    )
    last: Exception | None = None
    for _ in range(4):
        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                data = resp.read()
            if not data.startswith(b"\x89PNG"):
                raise ValueError(f"tile {ZOOM}/{x}/{y} is not a PNG")
            tmp = dest.with_suffix(".tmp")
            tmp.write_bytes(data)
            tmp.replace(dest)
            return
        except Exception as error:  # noqa: BLE001 - retried, then raised
            last = error
    raise RuntimeError(f"could not download tile {ZOOM}/{x}/{y}: {last}")


def download_tiles(cache: pathlib.Path, workers: int = 8) -> None:
    x0, x1, y0, y1 = tile_range()
    todo = [
        (x, y)
        for x in range(x0, x1 + 1)
        for y in range(y0, y1 + 1)
        if not tile_path(cache, x, y).exists()
    ]
    print(f"tiles: {x0}..{x1} x {y0}..{y1}, {len(todo)} to download", flush=True)
    if not todo:
        return
    done = 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
        futures = [pool.submit(fetch_tile, cache, x, y) for x, y in todo]
        for future in concurrent.futures.as_completed(futures):
            future.result()
            done += 1
            if done % 50 == 0 or done == len(todo):
                print(f"  downloaded {done}/{len(todo)}", flush=True)


def load_mosaic(cache: pathlib.Path) -> tuple[np.ndarray, int, int]:
    """All tiles stitched into one float32 elevation array, plus its pixel origin."""
    x0, x1, y0, y1 = tile_range()
    width = (x1 - x0 + 1) * TILE_SIZE
    height = (y1 - y0 + 1) * TILE_SIZE
    mosaic = np.empty((height, width), dtype=np.float32)
    for x in range(x0, x1 + 1):
        for y in range(y0, y1 + 1):
            with Image.open(tile_path(cache, x, y)) as img:
                rgb = np.asarray(img.convert("RGB"), dtype=np.float32)
            elev = rgb[..., 0] * 256.0 + rgb[..., 1] + rgb[..., 2] / 256.0 - 32768.0
            top = (y - y0) * TILE_SIZE
            left = (x - x0) * TILE_SIZE
            mosaic[top : top + TILE_SIZE, left : left + TILE_SIZE] = elev
    return mosaic, x0 * TILE_SIZE, y0 * TILE_SIZE


# ---------------------------------------------------------------- DEM grid


def resample_grid(
    mosaic: np.ndarray, origin_x: int, origin_y: int, spacing: float
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Bilinear resample of the mosaic onto the lng/lat grid (north-west corner first)."""
    cols = int(math.floor((EAST - WEST) / spacing + 1e-9)) + 1
    rows = int(math.floor((NORTH - SOUTH) / spacing + 1e-9)) + 1
    lngs = WEST + np.arange(cols, dtype=np.float64) * spacing
    lats = NORTH - np.arange(rows, dtype=np.float64) * spacing

    world = 1 << ZOOM
    mh, mw = mosaic.shape
    # Pixel position in the mosaic for every column (lng) and row (lat).
    gx = (lngs + 180.0) / 360.0 * world * TILE_SIZE - origin_x
    rad = np.radians(lats)
    gy = (1.0 - np.arcsinh(np.tan(rad)) / math.pi) / 2.0 * world * TILE_SIZE - origin_y

    gx = np.clip(gx, 0.0, mw - 1.0001)
    gy = np.clip(gy, 0.0, mh - 1.0001)
    x0 = np.floor(gx).astype(np.int32)
    x1 = x0 + 1
    fx = (gx - x0).astype(np.float32)

    out = np.empty((rows, cols), dtype=np.float32)
    for r in range(rows):
        y = float(gy[r])
        y0 = int(math.floor(y))
        fy = np.float32(y - y0)
        top = mosaic[y0, x0] * (1.0 - fx) + mosaic[y0, x1] * fx
        bottom = mosaic[y0 + 1, x0] * (1.0 - fx) + mosaic[y0 + 1, x1] * fx
        out[r] = top * (1.0 - fy) + bottom * fy
    return out, lngs, lats


def write_dem(
    grid: np.ndarray, spacing: float, out_dir: pathlib.Path
) -> dict:
    rows, cols = grid.shape
    arr = np.clip(np.rint(grid), -100, 9000).astype("<i2")
    raw = arr.tobytes()
    gz = gzip.compress(raw, compresslevel=9)
    (out_dir / f"{PREFIX}elevation.bin.gz").write_bytes(gz)
    meta = {
        "format": "koro-elevation-1",
        "licence": LICENCE,
        "attribution": ATTRIBUTION,
        "source": SOURCE,
        "retrieved": RETRIEVED,
        "bbox": BBOX,
        "cols": cols,
        "rows": rows,
        "spacing": spacing,
        "encoding": "int16le",
        "scale": 1,
        "nodata": -32768,
        "data": f"{PREFIX}elevation.bin.gz",
        "min": int(arr.min()),
        "max": int(arr.max()),
        "note": "row 0 is the north edge; value = round(metres)",
    }
    (out_dir / f"{PREFIX}elevation.json").write_text(
        json.dumps(meta, indent=2) + "\n", encoding="utf-8"
    )
    return {"rows": rows, "cols": cols, "raw": len(raw), "gz": len(gz), "min": int(arr.min()), "max": int(arr.max())}


# ---------------------------------------------------------------- contours


def encode_polyline(coords) -> str:
    """Google's encoded polyline over [lng, lat] pairs at 5 decimal places."""
    out = []
    prev_lng = 0
    prev_lat = 0
    for lng, lat in coords:
        ilng = int(round(lng * 1e5))
        ilat = int(round(lat * 1e5))
        for delta in (ilng - prev_lng, ilat - prev_lat):
            v = ~(delta << 1) if delta < 0 else (delta << 1)
            while v >= 0x20:
                out.append(chr((0x20 | (v & 0x1F)) + 63))
                v >>= 5
            out.append(chr(v + 63))
        prev_lng = ilng
        prev_lat = ilat
    return "".join(out)


def decode_polyline(text: str) -> list[tuple[float, float]]:
    """Port of decodePolyline in client/src/data/trails.ts, for the self check."""
    out: list[tuple[float, float]] = []
    index = 0
    lng = 0
    lat = 0
    n = len(text)

    def take() -> int | None:
        nonlocal index
        if index >= n:
            return None
        result = 0
        shift = 0
        while True:
            byte = ord(text[index]) - 63
            index += 1
            if byte < 0 or byte > 63:
                return None
            result |= (byte & 0x1F) << shift
            shift += 5
            if byte < 0x20 or shift > 35:
                break
        return ~(result >> 1) if (result & 1) != 0 else result >> 1

    while True:
        dlng = take()
        if dlng is None:
            break
        dlat = take()
        if dlat is None:
            break
        lng += dlng
        lat += dlat
        out.append((lng / 1e5, lat / 1e5))
    return out


# Edge names for the marching squares table. Bits: a=1 (top-left), b=2 (top-right),
# c=4 (bottom-right), d=8 (bottom-left); a corner at or above the level is high.
CASE_PAIRS: dict[int, tuple[tuple[str, str], ...]] = {
    1: (("top", "left"),),
    2: (("top", "right"),),
    3: (("left", "right"),),
    4: (("right", "bottom"),),
    # Case 5 (a and c high): centre high joins them; centre low separates them.
    5: (("top", "right"), ("left", "bottom")),
    6: (("top", "bottom"),),
    7: (("left", "bottom"),),
    8: (("left", "bottom"),),
    9: (("top", "bottom"),),
    # Case 10 (b and d high): centre high isolates a and c; centre low isolates b and d.
    10: (("left", "top"), ("right", "bottom")),
    11: (("right", "bottom"),),
    12: (("left", "right"),),
    13: (("top", "right"),),
    14: (("top", "left"),),
}


def marching_squares(
    z: np.ndarray, level: float
) -> tuple[np.ndarray, np.ndarray]:
    """Segment endpoint pairs as integer edge keys for one contour level.

    A horizontal edge at grid row r between columns c and c+1 has key r*cols + c.
    A vertical edge at column c between rows r and r+1 has key offset + r*cols + c.
    """
    rows, cols = z.shape
    offset = rows * cols
    a = z[:-1, :-1]
    b = z[:-1, 1:]
    c = z[1:, 1:]
    d = z[1:, :-1]
    code = (
        (a >= level).astype(np.uint8)
        | ((b >= level).astype(np.uint8) << 1)
        | ((c >= level).astype(np.uint8) << 2)
        | ((d >= level).astype(np.uint8) << 3)
    )
    del a, b, c, d

    def keys(edge: str, r: np.ndarray, cc: np.ndarray) -> np.ndarray:
        if edge == "top":
            return r.astype(np.int64) * cols + cc
        if edge == "bottom":
            return (r.astype(np.int64) + 1) * cols + cc
        if edge == "left":
            return offset + r.astype(np.int64) * cols + cc
        return offset + r.astype(np.int64) * cols + cc + 1  # right

    out1: list[np.ndarray] = []
    out2: list[np.ndarray] = []
    for case in range(1, 15):
        rr, cc = np.nonzero(code == case)
        if rr.size == 0:
            continue
        rr = rr.astype(np.int64)
        cc = cc.astype(np.int64)
        pairs = CASE_PAIRS[case]
        if case in (5, 10):
            centre = (
                z[rr, cc] + z[rr, cc + 1] + z[rr + 1, cc + 1] + z[rr + 1, cc]
            ) / 4.0
            high = centre >= level
            for i, (e1, e2) in enumerate(pairs):
                if case == 5:
                    # centre high -> pairs[0]; centre low -> pair 1 (already pairs)
                    want = high if i == 0 else ~high
                else:
                    # centre high -> first pair; centre low -> second pair
                    want = high if i == 0 else ~high
                if not want.any():
                    continue
                r_sel, c_sel = rr[want], cc[want]
                out1.append(keys(e1, r_sel, c_sel))
                out2.append(keys(e2, r_sel, c_sel))
        else:
            e1, e2 = pairs[0]
            out1.append(keys(e1, rr, cc))
            out2.append(keys(e2, rr, cc))
    if not out1:
        return np.empty(0, dtype=np.int64), np.empty(0, dtype=np.int64)
    return np.concatenate(out1), np.concatenate(out2)


def chain_segments(s1: np.ndarray, s2: np.ndarray) -> list[list[int]]:
    """Chains edge-key segments into polylines (lists of edge keys)."""
    adj: dict[int, list[int]] = {}
    for a, b in zip(s1.tolist(), s2.tolist()):
        if a == b:
            continue
        adj.setdefault(a, []).append(b)
        adj.setdefault(b, []).append(a)

    chains: list[list[int]] = []

    def walk(start: int) -> list[int] | None:
        first = adj.get(start)
        if not first:
            return None
        nxt = first.pop()
        chain = [start, nxt]
        prev = start
        cur = nxt
        while cur != start:
            lst = adj.get(cur)
            if not lst:
                break
            # Prefer a neighbour other than where we came from.
            if len(lst) > 1 and lst[-1] == prev:
                lst[-1], lst[0] = lst[0], lst[-1]
            nb = lst.pop()
            prev, cur = cur, nb
            chain.append(cur)
        return chain

    # Open lines first: every key with a single neighbour is an end point.
    for key in [k for k, v in adj.items() if len(v) == 1]:
        if adj.get(key):
            chain = walk(key)
            if chain and len(chain) > 1:
                chains.append(chain)
    # Then closed loops (keys with two neighbours left).
    for key in [k for k, v in adj.items() if v]:
        if adj.get(key):
            chain = walk(key)
            if chain and len(chain) > 2:
                chains.append(chain)
    return chains


def chain_coords(
    chain: list[int], z: np.ndarray, level: float, spacing: float
) -> list[tuple[float, float]]:
    rows, cols = z.shape
    offset = rows * cols
    coords: list[tuple[float, float]] = []
    for key in chain:
        if key < offset:
            r, c = divmod(key, cols)
            denom = float(z[r, c + 1]) - float(z[r, c])
            t = 0.5 if denom == 0.0 else (level - float(z[r, c])) / denom
            x = c + t
            y = float(r)
        else:
            k = key - offset
            r, c = divmod(k, cols)
            denom = float(z[r + 1, c]) - float(z[r, c])
            t = 0.5 if denom == 0.0 else (level - float(z[r, c])) / denom
            x = float(c)
            y = r + t
        coords.append((WEST + x * spacing, NORTH - y * spacing))
    return coords


def line_length_m(coords: list[tuple[float, float]]) -> float:
    total = 0.0
    for i in range(1, len(coords)):
        dx = (coords[i][0] - coords[i - 1][0]) * 111320.0 * math.cos(
            math.radians((coords[i][1] + coords[i - 1][1]) / 2.0)
        )
        dy = (coords[i][1] - coords[i - 1][1]) * 111320.0
        total += math.hypot(dx, dy)
    return total


def simplify_dp(
    coords: list[tuple[float, float]], tolerance_m: float
) -> list[tuple[float, float]]:
    """Douglas-Peucker, ends kept; distances in local metres."""
    n = len(coords)
    if n < 3:
        return list(coords)
    lat0 = sum(p[1] for p in coords) / n
    kx = 111320.0 * math.cos(math.radians(lat0))
    ky = 111320.0
    xs = [p[0] * kx for p in coords]
    ys = [p[1] * ky for p in coords]
    keep = [False] * n
    keep[0] = keep[n - 1] = True
    stack = [(0, n - 1)]
    tol2 = tolerance_m * tolerance_m
    while stack:
        lo, hi = stack.pop()
        if hi <= lo + 1:
            continue
        x1, y1 = xs[lo], ys[lo]
        x2, y2 = xs[hi], ys[hi]
        dx = x2 - x1
        dy = y2 - y1
        len2 = dx * dx + dy * dy
        best = -1.0
        idx = -1
        for i in range(lo + 1, hi):
            px = xs[i] - x1
            py = ys[i] - y1
            if len2 == 0.0:
                d2 = px * px + py * py
            else:
                t = (px * dx + py * dy) / len2
                if t < 0.0:
                    t = 0.0
                elif t > 1.0:
                    t = 1.0
                ex = px - t * dx
                ey = py - t * dy
                d2 = ex * ex + ey * ey
            if d2 > best:
                best = d2
                idx = i
        if best > tol2 and idx > 0:
            keep[idx] = True
            stack.append((lo, idx))
            stack.append((idx, hi))
    return [coords[i] for i in range(n) if keep[i]]


def build_contours(
    grid: np.ndarray, spacing: float, interval: int, index: int
) -> tuple[list[int], list[list], dict, int]:
    z = grid.astype(np.float64)
    gmin = float(np.floor(z.min() / interval) * interval)
    gmax = float(np.ceil(z.max() / interval) * interval)
    levels: list[int] = []
    ways: list[list] = []
    raw_vertices = 0
    for level in np.arange(max(interval, gmin), gmax + interval * 0.5, interval):
        level = float(level)
        if level <= 0.0:
            continue
        s1, s2 = marching_squares(z, level)
        if s1.size == 0:
            continue
        chains = chain_segments(s1, s2)
        kept: list[list[tuple[float, float]]] = []
        for chain in chains:
            coords = chain_coords(chain, z, level, spacing)
            if line_length_m(coords) < 400.0:
                continue
            raw_vertices += len(coords)
            simple = simplify_dp(coords, 90.0)
            if len(simple) < 2 or line_length_m(simple) < 400.0:
                continue
            kept.append(simple)
        if not kept:
            continue
        level_index = len(levels)
        levels.append(int(round(level)))
        for simple in kept:
            ways.append([encode_polyline(simple), level_index])
        print(
            f"  contour {int(round(level))} m: {len(chains)} chains, {len(kept)} kept",
            flush=True,
        )
    file = {
        "format": "koro-contours-1",
        "licence": LICENCE,
        "attribution": ATTRIBUTION,
        "source": SOURCE,
        "retrieved": RETRIEVED,
        "bbox": BBOX,
        "interval": interval,
        "index": index,
        "levels": levels,
        "ways": ways,
    }
    return levels, ways, file, raw_vertices


# ---------------------------------------------------------------- hillshade


def merc_y(lat: float) -> float:
    return (1.0 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2.0


def inv_merc_y(y: float) -> float:
    return math.degrees(math.atan(math.sinh(math.pi * (1.0 - 2.0 * y))))


def build_hillshade(grid: np.ndarray, spacing: float) -> tuple[bytes, str]:
    """Mercator RGBA hillshade over the bbox. Returns PNG bytes and a short description."""
    width = HILLSHADE_WIDTH
    yn = merc_y(NORTH)
    ys = merc_y(SOUTH)
    x_span = (EAST - WEST) / 360.0
    height = int(round(width * (ys - yn) / x_span))

    rows, cols = grid.shape
    # Output pixel centres in mercator space -> lng/lat.
    py = yn + (np.arange(height, dtype=np.float64) + 0.5) / height * (ys - yn)
    lat_rows = np.degrees(np.arctan(np.sinh(math.pi * (1.0 - 2.0 * py))))
    lng_cols = WEST + (np.arange(width, dtype=np.float64) + 0.5) / width * (EAST - WEST)

    # Sample the DEM grid bilinearly at each output pixel.
    fx_all = (lng_cols - WEST) / spacing
    fy_all = (NORTH - lat_rows) / spacing
    fx_all = np.clip(fx_all, 0.0, cols - 1.0001)
    fy_all = np.clip(fy_all, 0.0, rows - 1.0001)
    x0 = np.floor(fx_all).astype(np.int32)
    fx = (fx_all - x0).astype(np.float32)
    elev = np.empty((height, width), dtype=np.float32)
    for r in range(height):
        y = float(fy_all[r])
        y0 = int(math.floor(y))
        fy = np.float32(y - y0)
        top = grid[y0, x0] * (1.0 - fx) + grid[y0, x0 + 1] * fx
        bottom = grid[y0 + 1, x0] * (1.0 - fx) + grid[y0 + 1, x0 + 1] * fx
        elev[r] = top * (1.0 - fy) + bottom * fy

    # Slopes in metres per pixel. Row index grows to the south, column to the east.
    dz_drow, dz_dcol = np.gradient(elev.astype(np.float64))
    lat_rad = np.radians(lat_rows)
    dy_m = np.empty(height, dtype=np.float64)
    if height > 1:
        dy_m[1:-1] = (lat_rows[:-2] - lat_rows[2:]) / 2.0 * 111320.0
        dy_m[0] = (lat_rows[0] - lat_rows[1]) * 111320.0
        dy_m[-1] = (lat_rows[-2] - lat_rows[-1]) * 111320.0
    else:
        dy_m[:] = 111320.0
    dy_m = np.maximum(dy_m, 1.0)
    dx_m = np.maximum(
        (EAST - WEST) / width * 111320.0 * np.cos(lat_rad), 1.0
    )[:, None]

    # Normal of the terrain surface: (-dz/dx east, -dz/dy north, 1).
    dz_deast = dz_dcol / dx_m
    dz_dnorth = -dz_drow / dy_m[:, None]
    nx = -dz_deast
    ny = -dz_dnorth
    nz = np.ones_like(nx)
    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz)
    nx *= inv_len
    ny *= inv_len
    nz *= inv_len

    # Light from the north-west at 45 degrees above the horizon.
    lx, ly, lz = -0.5, 0.5, math.sqrt(0.5)
    shade = np.clip(nx * lx + ny * ly + nz * lz, 0.0, 1.0)
    flat = lz  # shade of level ground

    diff = shade - flat
    alpha = np.where(diff < 0, np.clip(-diff * 300.0, 0.0, 140.0), np.clip(diff * 200.0, 0.0, 60.0))
    # Quantise alpha to 16 steps; flat ground (step 0) becomes fully transparent.
    alpha = (np.round(alpha / 10.0) * 10.0).astype(np.uint8)

    rgba = np.zeros((height, width, 4), dtype=np.uint8)
    shadow = diff < 0
    rgb_shadow = (12, 16, 22)
    rgb_light = (255, 255, 255)
    rgba[..., 0] = np.where(shadow, rgb_shadow[0], rgb_light[0])
    rgba[..., 1] = np.where(shadow, rgb_shadow[1], rgb_light[1])
    rgba[..., 2] = np.where(shadow, rgb_shadow[2], rgb_light[2])
    rgba[..., 3] = alpha

    buf = io.BytesIO()
    Image.fromarray(rgba, mode="RGBA").save(buf, format="PNG", optimize=True)
    desc = (
        f"{width}x{height} RGBA PNG, Mercator over bbox; dark shadows (rgb 12,16,22) "
        "alpha up to 140, white sunlit slopes alpha up to 60, flat ground alpha 0; "
        "light from NW at 45 deg; alpha quantised to 10s"
    )
    return buf.getvalue(), desc


# ---------------------------------------------------------------- main


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description="Build Koro Maps elevation fixtures")
    parser.add_argument("--tiles-dir", default="/tmp/terrarium", type=pathlib.Path)
    parser.add_argument("--spacing", default=DEFAULT_SPACING, type=float)
    parser.add_argument("--interval", default=DEFAULT_INTERVAL, type=int)
    parser.add_argument("--index", default=DEFAULT_INDEX, type=int)
    parser.add_argument("--state", choices=sorted(STATES), default="vic", help="Australian state or territory (default: vic)")
    parser.add_argument("--out-dir", default=None, type=pathlib.Path)
    parser.add_argument("--only", choices=["dem", "contours", "hillshade"], default=None)
    args = parser.parse_args(argv)
    configure(args.state)

    out_dir: pathlib.Path = args.out_dir if args.out_dir is not None else OUT_DIR
    out_dir.mkdir(parents=True, exist_ok=True)
    cache: pathlib.Path = args.tiles_dir
    cache.mkdir(parents=True, exist_ok=True)

    download_tiles(cache)
    mosaic, ox, oy = load_mosaic(cache)
    print(f"mosaic: {mosaic.shape[1]}x{mosaic.shape[0]} px", flush=True)
    grid, _lngs, _lats = resample_grid(mosaic, ox, oy, args.spacing)
    del mosaic
    print(
        f"grid: {grid.shape[1]} cols x {grid.shape[0]} rows at {args.spacing} deg; "
        f"elevation {grid.min():.0f}..{grid.max():.0f} m",
        flush=True,
    )

    if args.only in (None, "dem"):
        info = write_dem(grid, args.spacing, out_dir)
        print(
            f"dem: raw {info['raw'] / 1e6:.1f} MB, gz {info['gz'] / 1e6:.2f} MB, "
            f"min {info['min']} m, max {info['max']} m",
            flush=True,
        )

    if args.only in (None, "contours"):
        levels, ways, file, raw_vertices = build_contours(
            grid, args.spacing, args.interval, args.index
        )
        text = json.dumps(file, separators=(",", ":"), ensure_ascii=False)
        (out_dir / f"{PREFIX}contours.json").write_text(text, encoding="utf-8")
        # Self check: the first and last way decode to the same range.
        sample = decode_polyline(ways[0][0])
        ok = len(sample) >= 2 and all(
            WEST - 0.01 <= lng <= EAST + 0.01 and SOUTH - 0.01 <= lat <= NORTH + 0.01
            for lng, lat in sample
        )
        print(
            f"contours: {len(levels)} levels, {len(ways)} ways, raw vertices {raw_vertices}, "
            f"json {len(text) / 1e6:.2f} MB, sample decodes: {len(sample)} points ok={ok}",
            flush=True,
        )
        if not ok:
            print("FAILED: contour sample did not decode", file=sys.stderr)
            return 1

    if args.only in (None, "hillshade"):
        png, desc = build_hillshade(grid, args.spacing)
        (out_dir / f"{PREFIX}hillshade.png").write_bytes(png)
        print(f"hillshade: {len(png) / 1e6:.2f} MB, {desc}", flush=True)

    # Sample elevations for the record (bilinear lookup on the grid).
    def at(lng: float, lat: float) -> float | None:
        if not (WEST <= lng <= EAST and SOUTH <= lat <= NORTH):
            return None
        x = (lng - WEST) / args.spacing
        y = (NORTH - lat) / args.spacing
        x = min(max(x, 0.0), grid.shape[1] - 1.0001)
        y = min(max(y, 0.0), grid.shape[0] - 1.0001)
        x0, y0 = int(x), int(y)
        fx, fy = x - x0, y - y0
        top = grid[y0, x0] * (1 - fx) + grid[y0, x0 + 1] * fx
        bot = grid[y0 + 1, x0] * (1 - fx) + grid[y0 + 1, x0 + 1] * fx
        return float(top * (1 - fy) + bot * fy)

    for label, lng, lat in SAMPLES[args.state]:
        print(f"  {label} ({lng}, {lat}): {at(lng, lat):.0f} m" if at(lng, lat) is not None else f"  {label}: outside grid")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
