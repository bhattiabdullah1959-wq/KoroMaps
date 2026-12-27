#!/usr/bin/env python3
"""Build the map label names fixture for the Koro Maps web map.

Output:
    client/public/fixtures/victoria-labels.json.gz

The basemap tiles carry shapes only (water, parks, roads, rivers), with no names.
This script gathers the names the web map shows over those shapes into one compact
gzipped JSON file. Each row is a label anchor:

    [type index, name index, longitude, latitude]          places and roads
    [type index, name index, longitude, latitude, angle]   roads only (degrees, 0-180)

Sources (all OpenStreetMap, ODbL 1.0):
  - reservoirs, lakes, dams, bays, rivers, creeks and waterfalls from the OSM
    extract (all named water bodies and waterways);
  - peak names from the OSM extract (natural=peak);
  - towns and suburbs from victoria-towns.geojson;
  - shopping centres, parks, reserves, campgrounds, attractions, sports places
    and other visitor places from victoria-pois.json.gz;
  - road names and angles from melbourne.geojson and victoria-highways.geojson.

The web client (client/src/data/mapLabels.ts) sets the zoom range and text style
of each type, so the same file serves every screen size.

Needs pyosmium (`pip install osmium`), e.g. the venv at /tmp/ogvenv:

    /tmp/ogvenv/bin/python scripts/build-victoria-labels.py
    /tmp/ogvenv/bin/python scripts/build-victoria-labels.py --from-pbf /tmp/victoria.osm.pbf
"""

from __future__ import annotations

import argparse
import collections
import datetime
import gzip
import json
import math
import pathlib
import re
import sys
import time
import unicodedata

try:
    import osmium
except ImportError:  # pragma: no cover - told to the user below
    osmium = None

ROOT = pathlib.Path(__file__).resolve().parent.parent
FIXTURES = ROOT / "client" / "public" / "fixtures"
# Each state or territory: output labels file, its town list, its shops file, the road
# files it takes road names from and its default OSM extract. Victoria keeps its
# long-standing files in fixtures/ named victoria-*.
STATES = {
    "vic": {
        "name": "Victoria",
        "out": FIXTURES / "victoria-labels.json.gz",
        "towns": FIXTURES / "victoria-towns.geojson",
        "pois": FIXTURES / "victoria-pois.json.gz",
        "roads": [FIXTURES / "melbourne.geojson", FIXTURES / "victoria-highways.geojson"],
        "pbf": "/tmp/victoria-4wd.osm.pbf",
    },
    "act": {
        "name": "the Australian Capital Territory",
        "out": FIXTURES / "au-act" / "act-labels.json.gz",
        "towns": FIXTURES / "au-act" / "act-towns.geojson",
        "pois": FIXTURES / "au-act" / "act-pois.json.gz",
        "roads": [FIXTURES / "au-act" / "act-highways.geojson"],
        "pbf": "/tmp/act.osm.pbf",
    },
    "nsw": {
        "name": "New South Wales",
        "out": FIXTURES / "au-nsw" / "nsw-labels.json.gz",
        "towns": FIXTURES / "au-nsw" / "nsw-towns.geojson",
        "pois": FIXTURES / "au-nsw" / "nsw-pois.json.gz",
        "roads": [FIXTURES / "au-nsw" / "nsw-highways.geojson"],
        "pbf": "/tmp/nsw.osm.pbf",
    },
    "qld": {
        "name": "Queensland",
        "out": FIXTURES / "au-qld" / "qld-labels.json.gz",
        "towns": FIXTURES / "au-qld" / "qld-towns.geojson",
        "pois": FIXTURES / "au-qld" / "qld-pois.json.gz",
        "roads": [FIXTURES / "au-qld" / "qld-highways.geojson"],
        "pbf": "/tmp/qld.osm.pbf",
    },
    "sa": {
        "name": "South Australia",
        "out": FIXTURES / "au-sa" / "sa-labels.json.gz",
        "towns": FIXTURES / "au-sa" / "sa-towns.geojson",
        "pois": FIXTURES / "au-sa" / "sa-pois.json.gz",
        "roads": [FIXTURES / "au-sa" / "sa-highways.geojson"],
        "pbf": "/tmp/sa.osm.pbf",
    },
    "wa": {
        "name": "Western Australia",
        "out": FIXTURES / "au-wa" / "wa-labels.json.gz",
        "towns": FIXTURES / "au-wa" / "wa-towns.geojson",
        "pois": FIXTURES / "au-wa" / "wa-pois.json.gz",
        "roads": [FIXTURES / "au-wa" / "wa-highways.geojson"],
        "pbf": "/tmp/wa.osm.pbf",
    },
    "tas": {
        "name": "Tasmania",
        "out": FIXTURES / "au-tas" / "tas-labels.json.gz",
        "towns": FIXTURES / "au-tas" / "tas-towns.geojson",
        "pois": FIXTURES / "au-tas" / "tas-pois.json.gz",
        "roads": [FIXTURES / "au-tas" / "tas-highways.geojson"],
        "pbf": "/tmp/tas.osm.pbf",
    },
    "nt": {
        "name": "the Northern Territory",
        "out": FIXTURES / "au-nt" / "nt-labels.json.gz",
        "towns": FIXTURES / "au-nt" / "nt-towns.geojson",
        "pois": FIXTURES / "au-nt" / "nt-pois.json.gz",
        "roads": [FIXTURES / "au-nt" / "nt-highways.geojson"],
        "pbf": "/tmp/nt.osm.pbf",
    },
}
OUT = STATES["vic"]["out"]
TOWNS = STATES["vic"]["towns"]
POIS = STATES["vic"]["pois"]
ROADS = STATES["vic"]["roads"]
DEFAULT_PBF = STATES["vic"]["pbf"]
STATE_NAME = STATES["vic"]["name"]


def configure(state_id: str) -> None:
    """Points the module constants at one state's inputs and output file."""
    global OUT, TOWNS, POIS, ROADS, DEFAULT_PBF, STATE_NAME
    st = STATES[state_id]
    STATE_NAME = st["name"]
    OUT = st["out"]
    TOWNS = st["towns"]
    POIS = st["pois"]
    ROADS = st["roads"]
    DEFAULT_PBF = st["pbf"]

# Keep this order in step with client/src/data/mapLabels.ts.
TYPES = [
    "city", "town", "suburb", "village",
    "water", "pond", "river", "stream", "waterfall", "peak",
    "national_park", "park",
    "shopping", "poi",
    "motorway", "primary", "secondary", "local",
]
TYPE_ID = {name: i for i, name in enumerate(TYPES)}
ROAD_TYPES = {"motorway", "primary", "secondary", "local"}

MAX_NAME = 64
MIN_ROAD_LABEL_M = 20.0

# Closed OSM areas that can carry a water name.
AREA_TAGS = [
    ("natural", "water"), ("landuse", "reservoir"), ("landuse", "basin"),
    ("waterway", "riverbank"), ("natural", "bay"),
]

# Categories in victoria-pois.json.gz that belong on the map.
SHOPPING_CATS = {"Shopping centre", "Department store", "Market"}
BIG_PARK_CATS = {"National park", "Regional park", "State park", "Marine park", "Wilderness"}
PARK_CATS = {"Park", "Reserve", "Nature reserve"}
POI_CATS = {
    "Attraction", "Campground", "Caravan park", "Golf course", "Sports centre",
    "Stadium", "Zoo", "Theme park", "Water park", "Museum", "Gallery", "Library",
    "Swimming pool",
}
FALLS_RE = re.compile(r"\b(falls|waterfall|waterfalls)\b", re.IGNORECASE)

# Road classes in the two road fixtures -> label type.
ROAD_CLASS = {
    "motorway": "motorway",
    "trunk": "primary",
    "primary": "primary",
    "secondary": "secondary",
    "tertiary": "secondary",
    "local": "local",
    "residential": "local",
    "unclassified": "local",
}


def log(*args) -> None:
    print(*args, flush=True)


def clean_name(raw: str | None) -> str:
    if not raw:
        return ""
    text = unicodedata.normalize("NFC", raw)
    text = re.sub(r"\s+", " ", text).strip()
    if not text or text.startswith("unnamed"):
        return ""
    if len(text) > MAX_NAME:
        text = text[: MAX_NAME - 1].rstrip() + "…"
    return text


def fold(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", text.lower()).strip()


def metres_between(a: tuple[float, float], b: tuple[float, float]) -> float:
    lat1, lng1 = a
    lat2, lng2 = b
    p = math.pi / 180
    dlat = (lat2 - lat1) * p
    dlng = (lng2 - lng1) * p
    h = math.sin(dlat / 2) ** 2 + math.cos(lat1 * p) * math.cos(lat2 * p) * math.sin(dlng / 2) ** 2
    return 6_371_000 * 2 * math.atan2(math.sqrt(h), math.sqrt(max(0.0, 1 - h)))


class Collector:
    def __init__(self) -> None:
        self.rows: list[tuple[int, str, float, float, int | None]] = []
        # One label per named place of each kind within about 500 m, so ways of one
        # lake or park do not repeat. A lake and a suburb with the same name (for
        # example Lake Wendouree) are different kinds and both stay.
        self.places: dict[tuple[str, str, int, int], tuple[float, float]] = {}
        self.exact: set[tuple[int, str, float, float]] = set()
        self.counts: collections.Counter[str] = collections.Counter()

    def add_place(self, kind: str, name: str, lng: float, lat: float) -> bool:
        name = clean_name(name)
        if not name or not (-90 <= lat <= 90 and -180 <= lng <= 180):
            return False
        folded = fold(name)
        key = (kind, folded, round(lat * 200), round(lng * 200))
        # Check the 3x3 cell neighbourhood for the same kind and name.
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                other = self.places.get((kind, folded, key[2] + dy, key[3] + dx))
                if other and metres_between((lat, lng), other) < 500:
                    return False
        self.places[key] = (lat, lng)
        self.rows.append((TYPE_ID[kind], name, lng, lat, None))
        self.counts[kind] += 1
        return True

    def add_road(self, kind: str, name: str, lng: float, lat: float, angle: int) -> bool:
        name = clean_name(name)
        if not name or not (-90 <= lat <= 90 and -180 <= lng <= 180):
            return False
        key = (TYPE_ID[kind], name, round(lat, 4), round(lng, 4))
        if key in self.exact:
            return False
        self.exact.add(key)
        self.rows.append((TYPE_ID[kind], name, lng, lat, angle))
        self.counts[kind] += 1
        return True


def line_midpoint(pts: list[tuple[float, float]], want_angle: bool) -> tuple[float, float, int, float] | None:
    """Point halfway along a line (lng, lat), road angle (degrees 0-180), and line length in metres."""
    if len(pts) < 2:
        return None
    lat0 = sum(p[1] for p in pts) / len(pts)
    kx = math.cos(math.radians(lat0))
    dist = [0.0]
    for i in range(1, len(pts)):
        dx = (pts[i][0] - pts[i - 1][0]) * kx
        dy = pts[i][1] - pts[i - 1][1]
        dist.append(dist[-1] + math.hypot(dx, dy))
    total = dist[-1]
    if total <= 0:
        return None
    half = total / 2
    i = 1
    while i < len(pts) - 1 and dist[i] < half:
        i += 1
    seg = dist[i] - dist[i - 1]
    f = 0 if seg <= 0 else (half - dist[i - 1]) / seg
    lng = pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f
    lat = pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f
    angle = 0
    if want_angle:
        ax = (pts[i][0] - pts[i - 1][0]) * kx
        ay = pts[i][1] - pts[i - 1][1]
        angle = int(round(math.degrees(math.atan2(ay, ax)))) % 180
    return lng, lat, angle, total * 111_320


def add_towns(c: Collector) -> None:
    doc = json.loads(TOWNS.read_text(encoding="utf-8"))
    for f in doc.get("features", []):
        props = f.get("properties") or {}
        place = props.get("place")
        if place not in ("city", "town", "suburb", "village"):
            continue
        coords = (f.get("geometry") or {}).get("coordinates") or []
        if len(coords) < 2:
            continue
        c.add_place(place, props.get("name", ""), float(coords[0]), float(coords[1]))
    log("towns:", {k: c.counts[k] for k in ("city", "town", "suburb", "village")})


def add_pois(c: Collector) -> None:
    with gzip.open(POIS, "rt", encoding="utf-8") as f:
        doc = json.load(f)
    cats = doc.get("cats") or []
    added = collections.Counter()
    for raw in doc.get("pois") or []:
        if not isinstance(raw, list) or len(raw) < 6:
            continue
        name, _brand, cat_idx, _loc, lat, lng = raw[:6]
        cat = cats[cat_idx] if isinstance(cat_idx, int) and 0 <= cat_idx < len(cats) else ""
        if not cat:
            continue
        kind = None
        if cat in SHOPPING_CATS:
            kind = "shopping"
        elif cat in BIG_PARK_CATS:
            kind = "national_park"
        elif cat in PARK_CATS:
            kind = "park"
        elif cat in POI_CATS:
            kind = "waterfall" if FALLS_RE.search(str(name)) and cat == "Attraction" else "poi"
        elif cat == "Peak":
            kind = "peak_fallback"
        if not kind:
            continue
        if kind == "peak_fallback":
            # Peaks from the OSM extract replace these when available (see add_osm).
            kind = "peak"
        if c.add_place(kind, str(name), float(lng), float(lat)):
            added[kind] += 1
    log("pois:", dict(added))


def ring_centroid(ring) -> tuple[float, float, float] | None:
    pts: list[tuple[float, float]] = []
    for nd in ring:
        loc = nd.location
        if loc.valid():
            pts.append((loc.lon, loc.lat))
    if len(pts) < 4:
        return None
    if pts[0] == pts[-1]:
        pts = pts[:-1]
    area2 = 0.0
    cx = 0.0
    cy = 0.0
    for i, (x0, y0) in enumerate(pts):
        x1, y1 = pts[(i + 1) % len(pts)]
        cross = x0 * y1 - x1 * y0
        area2 += cross
        cx += (x0 + x1) * cross
        cy += (y0 + y1) * cross
    if abs(area2) < 1e-14:
        return None
    lng = cx / (3 * area2)
    lat = cy / (3 * area2)
    m2 = abs(area2) / 2 * 111_320 * 111_320 * math.cos(math.radians(lat))
    return lng, lat, m2


def add_osm(c: Collector, pbf: pathlib.Path, loc_cache: str | None) -> None:
    if osmium is None:
        raise SystemExit("pyosmium is not installed (pip install osmium), e.g. /tmp/ogvenv/bin/python")
    if not pbf.exists():
        raise SystemExit(f"OSM extract not found: {pbf} (use --from-pbf)")
    t0 = time.time()
    fp = osmium.FileProcessor(str(pbf))
    if loc_cache:
        fp.with_locations(osmium.index.create_map(f"sparse_file_array,{loc_cache}"))
    else:
        fp.with_locations()
    fp.with_areas(osmium.filter.TagFilter(*AREA_TAGS))
    seen = collections.Counter()
    seen_ways = 0
    for o in fp:
        if o.is_area():
            tags = o.tags
            nat = tags.get("natural")
            lu = tags.get("landuse")
            wat = tags.get("water")
            ww = tags.get("waterway")
            if not (
                nat in ("water", "bay") or lu in ("reservoir", "basin")
                or ww == "riverbank" or wat in ("reservoir", "lake", "pond", "bay")
            ):
                continue
            name = clean_name(tags.get("name"))
            if not name:
                continue
            best = None
            for ring in o.outer_rings():
                info = ring_centroid(ring)
                if info and (best is None or info[2] > best[2]):
                    best = info
            if not best:
                continue
            lng, lat, m2 = best
            big = (
                nat == "bay" or lu == "reservoir" or wat in ("reservoir", "bay")
                or m2 >= 1_000_000
            )
            kind = "water" if big else "pond"
            if c.add_place(kind, name, lng, lat):
                seen[kind] += 1
        elif o.is_way():
            seen_ways += 1
            tags = o.tags
            name = clean_name(tags.get("name"))
            if not name:
                continue
            ww = tags.get("waterway")
            nat = tags.get("natural")
            kind = None
            if ww in ("river", "canal"):
                kind = "river"
            elif ww == "stream":
                kind = "stream"
            elif ww == "dam":
                kind = "water"
            elif nat == "waterfall" or ww == "waterfall":
                kind = "waterfall"
            elif nat == "peak":
                kind = "peak"
            if not kind:
                continue
            pts = [(nd.location.lon, nd.location.lat) for nd in o.nodes if nd.location.valid()]
            mid = line_midpoint(pts, False)
            if not mid:
                continue
            if c.add_place(kind, name, mid[0], mid[1]):
                seen[kind] += 1
        elif o.is_node():
            tags = o.tags
            nat = tags.get("natural")
            ww = tags.get("waterway")
            kind = None
            if nat == "peak":
                kind = "peak"
            elif nat == "waterfall" or ww == "waterfall":
                kind = "waterfall"
            if not kind:
                continue
            name = clean_name(tags.get("name"))
            if not name:
                continue
            loc = o.location
            if not loc.valid():
                continue
            if c.add_place(kind, name, loc.lon, loc.lat):
                seen[kind] += 1
    log("osm:", dict(seen), "ways seen", seen_ways, f"in {time.time() - t0:.1f} s")


def add_roads(c: Collector) -> None:
    t0 = time.time()
    for path in ROADS:
        doc = json.loads(path.read_text(encoding="utf-8"))
        for f in doc.get("features", []):
            props = f.get("properties") or {}
            geom = f.get("geometry") or {}
            if geom.get("type") != "LineString":
                continue
            kind = ROAD_CLASS.get(props.get("class"))
            name = props.get("name")
            if not kind or not name:
                continue
            coords = geom.get("coordinates") or []
            if len(coords) < 2:
                continue
            pts = [(float(p[0]), float(p[1])) for p in coords if len(p) >= 2]
            mid = line_midpoint(pts, True)
            if not mid:
                continue
            lng, lat, angle, length_m = mid
            # Skip very short ways (under about 20 m): they only add label clutter at junctions.
            if length_m < MIN_ROAD_LABEL_M:
                continue
            c.add_road(kind, name, lng, lat, angle)
    log("roads:", {k: c.counts[k] for k in ("motorway", "primary", "secondary", "local")},
        f"in {time.time() - t0:.1f} s")


def merge_fallback_peaks(c: Collector) -> None:
    """Drop POI peaks that sit on an OSM peak name (OSM peaks were added first)."""
    # c.add_place already deduped by name and 500 m, so this is only a safe count report.
    log("peak total:", c.counts["peak"])


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--from-pbf", default=None,
                    help="OSM extract (default /tmp/victoria-4wd.osm.pbf for vic, /tmp/act.osm.pbf for act)")
    ap.add_argument("--state", choices=sorted(STATES), default="vic", help="Australian state or territory (default: vic)")
    ap.add_argument("--out", default=None)
    ap.add_argument("--loc-cache", default=None,
                    help="optional pyosmium sparse_file_array location cache path")
    args = ap.parse_args()
    configure(args.state)
    out = pathlib.Path(args.out) if args.out else OUT
    pbf = pathlib.Path(args.from_pbf) if args.from_pbf else pathlib.Path(DEFAULT_PBF)

    c = Collector()
    add_towns(c)
    # OSM places first, so a waterfall or peak name wins over a POI duplicate at the same spot.
    add_osm(c, pbf, args.loc_cache)
    add_pois(c)
    add_roads(c)
    merge_fallback_peaks(c)

    names = sorted({row[1] for row in c.rows})
    name_id = {name: i for i, name in enumerate(names)}
    rows = []
    for kind_idx, name, lng, lat, angle in c.rows:
        row = [kind_idx, name_id[name], round(lng, 4), round(lat, 4)]
        if angle is not None:
            row.append(angle)
        rows.append(row)
    rows.sort(key=lambda r: (r[0], r[3], r[2]))

    doc = {
        "v": 1,
        "licence": "ODbL 1.0",
        "attribution": "© OpenStreetMap contributors",
        "source": "https://www.openstreetmap.org/copyright",
        "retrieved": datetime.date.today().isoformat(),
        "note": f"Map label anchors in {STATE_NAME}: type index, name index, longitude, latitude, "
                "and (for roads) the label angle in degrees. Names are sorted in `names`.",
        "types": TYPES,
        "names": names,
        "labels": rows,
    }
    raw = json.dumps(doc, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    out.parent.mkdir(parents=True, exist_ok=True)
    with open(out, "wb") as f:
        with gzip.GzipFile(filename="", mode="wb", fileobj=f, compresslevel=9, mtime=0) as gz:
            gz.write(raw)
    log("counts:", dict(sorted(c.counts.items(), key=lambda kv: -kv[1])))
    log(f"rows: {len(rows)}, names: {len(names)}, raw: {len(raw) / 1e6:.2f} MB, "
        f"gzip: {out.stat().st_size / 1e6:.2f} MB -> {out}")


if __name__ == "__main__":
    main()
