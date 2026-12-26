#!/usr/bin/env python3
"""Build the Australia-wide major-name labels fixture for the Koro Maps web map.

Output (three small gzipped JSON files, same layout as the Victorian labels):
    client/public/fixtures/australia-places.json.gz     capitals, cities and towns
    client/public/fixtures/australia-parks.json.gz      national, state and regional parks
    client/public/fixtures/australia-landmarks.json.gz  famous landmarks
    client/public/fixtures/australia-fuel.json.gz       petrol stations (pumps)

The Victorian detail fixture (victoria-labels.json.gz) holds thousands of local
names. Outside Victoria the map shows only the major names, from this file:

    au_capital   the eight state and territory capitals
    au_city      every other place=city in Australia
    au_town      every place=town in Australia (shown only when zoomed in)
    au_landmark  famous landmarks: tourism, historic, man_made and stadium places
                 with a Wikipedia article or a Wikidata item, and natural places
                 with a Wikipedia article
    au_park      national parks, state parks and regional parks
    au_fuel      petrol stations (amenity=fuel) with a name or brand

Format is the same as the Victorian fixture (see build-victoria-labels.py):
    [type index, name index, longitude, latitude]

Source: OpenStreetMap Australia extract, ODbL 1.0, from
    https://download.geofabrik.de/australia-oceania/australia-latest.osm.pbf
The extract (about 985 MB) is downloaded to /tmp/australia.osm.pbf when it is not there.
Needs pyosmium (the venv at /tmp/ogvenv):

    /tmp/ogvenv/bin/python scripts/build-australia-labels.py [--from-pbf FILE]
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
import shutil
import subprocess
import time
import unicodedata
import urllib.request

import osmium

ROOT = pathlib.Path(__file__).resolve().parent.parent
FIXTURES = ROOT / "client" / "public" / "fixtures"
GROUPS = [
    ("australia-places.json.gz", ["au_capital", "au_city", "au_town"]),
    ("australia-parks.json.gz", ["au_park"]),
    ("australia-landmarks.json.gz", ["au_landmark"]),
    ("australia-fuel.json.gz", ["au_fuel"]),
]

# Keep this order in step with client/src/data/mapLabels.ts.
TYPES = ["au_capital", "au_city", "au_town", "au_landmark", "au_park", "au_fuel"]
TYPE_ID = {name: i for i, name in enumerate(TYPES)}
PLACE_KINDS = {"au_capital", "au_city", "au_town"}

CAPITALS = {"sydney", "melbourne", "brisbane", "perth", "adelaide", "hobart", "darwin", "canberra"}

PARK_NAME = re.compile(r"\b(National Park|State Park|Regional Park)\b")

# Tourism, historic, man-made and sports places: a Wikipedia tag or a Wikidata item.
LANDMARK = {
    "tourism": {"attraction", "museum", "zoo", "aquarium", "theme_park", "artwork", "gallery"},
    "historic": {"building", "memorial", "ruins", "yes", "monument", "castle", "fort", "manor", "archaeological_site"},
    "man_made": {"bridge", "lighthouse", "tower"},
    "leisure": {"stadium"},
}
# Natural places with a Wikipedia tag.
NATURAL_ALL = {"peak", "volcano", "bay", "beach", "cape", "reef", "tree", "rock", "arch", "monolith",
               "waterfall", "mountain_range", "gorge", "canyon", "cave", "dune", "hot_spring"}

MAX_NAME = 64
PBF_URL = "https://download.geofabrik.de/australia-oceania/australia-latest.osm.pbf"
# Mirrors of the same extract, tried in order when the main download fails
# (for example when a network has no IPv6 route to Geofabrik).
PBF_URLS = [
    PBF_URL,
    "https://download.openstreetmap.fr/extracts/oceania/australia-latest.osm.pbf",
]


def log(*args) -> None:
    print(*args, flush=True)


def ensure_pbf(path: pathlib.Path) -> None:
    """Downloads the Australia extract once when it is not on disk."""
    if path.exists():
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".part")
    last: Exception | None = None
    for url in PBF_URLS:
        log(f"downloading {url} ...")
        tmp.unlink(missing_ok=True)
        try:
            if shutil.which("curl"):
                # -4 avoids a long wait when the host has no IPv6 route; --fail stops on HTTP errors.
                subprocess.run(
                    ["curl", "-fL", "-4", "--retry", "3", "--retry-delay", "5", "--connect-timeout", "60", "-o", str(tmp), url],
                    check=True,
                )
            else:
                with urllib.request.urlopen(url, timeout=180) as r, open(tmp, "wb") as f:
                    shutil.copyfileobj(r, f, length=1 << 20)
            tmp.rename(path)
            log(f"downloaded {path} ({path.stat().st_size / 1e6:.0f} MB)")
            return
        except Exception as exc:  # noqa: BLE001 - try the next mirror
            last = exc
            log(f"download failed: {exc}")
    raise SystemExit(f"could not download the Australia extract: {last}")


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
        # rank: 0 node, 1 way, 2 relation area (a node position wins for a place name)
        self.rows: list[tuple[int, str, float, float, int]] = []
        self.places: dict[tuple[str, str, int, int], tuple[float, float]] = {}
        self.counts: collections.Counter[str] = collections.Counter()

    def add(self, kind: str, name: str, lng: float, lat: float, rank: int) -> bool:
        name = clean_name(name)
        if not name or not (-90 <= lat <= 90 and -180 <= lng <= 180):
            return False
        folded = fold(name)
        key = (kind, folded, round(lat * 200), round(lng * 200))
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                other = self.places.get((kind, folded, key[2] + dy, key[3] + dx))
                if other and metres_between((lat, lng), other) < 1000:
                    return False
        self.places[key] = (lat, lng)
        self.rows.append((TYPE_ID[kind], name, lng, lat, rank))
        self.counts[kind] += 1
        return True

    def dedupe_places(self) -> list[tuple[int, str, float, float, int]]:
        """One row per place name for capitals, cities and towns (the node position first)."""
        best: dict[tuple[int, str], tuple[int, str, float, float, int]] = {}
        out: list[tuple[int, str, float, float, int]] = []
        for row in self.rows:
            kind_idx, name, lng, lat, rank = row
            kind = TYPES[kind_idx]
            if kind not in PLACE_KINDS:
                out.append(row)
                continue
            key = (kind_idx, fold(name))
            prev = best.get(key)
            if prev is None or rank < prev[4]:
                best[key] = row
        removed = len(self.rows) - len(out) - len(best)
        out.extend(best.values())
        if removed:
            log("place duplicates dropped:", removed)
        return out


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


def centroid_from_nodes(nodes) -> tuple[float, float] | None:
    pts = [(nd.location.lon, nd.location.lat) for nd in nodes if nd.location.valid()]
    if not pts:
        return None
    if len(pts) >= 4 and pts[0] == pts[-1]:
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
        if abs(area2) > 1e-14:
            return cx / (3 * area2), cy / (3 * area2)
    return sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)


def classify(tags) -> tuple[str, str] | None:
    name = clean_name(tags.get("name"))
    if tags.get("amenity") == "fuel":
        # A petrol pump: its name, else its brand or operator. Unnamed pumps are skipped.
        pump = name or clean_name(tags.get("brand")) or clean_name(tags.get("operator"))
        return ("au_fuel", pump) if pump else None
    if not name:
        return None
    place = tags.get("place")
    if place == "city":
        return ("au_capital" if fold(name) in CAPITALS else "au_city"), name
    if place == "town":
        return "au_town", name
    if tags.get("boundary") in ("protected_area", "national_park") or tags.get("leisure") == "nature_reserve":
        if PARK_NAME.search(name) and not tags.get("site"):
            return "au_park", name
    wiki = tags.get("wikipedia", "")
    if wiki and ":" in wiki:
        for key, values in LANDMARK.items():
            if tags.get(key) in values:
                return "au_landmark", name
        if tags.get("natural") in NATURAL_ALL:
            return "au_landmark", name
    elif tags.get("wikidata"):
        for key, values in LANDMARK.items():
            if tags.get(key) in values:
                return "au_landmark", name
    return None


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--from-pbf", default="/tmp/australia.osm.pbf", help="Australia OSM extract")
    ap.add_argument("--out-dir", default=str(FIXTURES))
    args = ap.parse_args()
    pbf = pathlib.Path(args.from_pbf)
    ensure_pbf(pbf)

    t0 = time.time()
    c = Collector()
    pairs = [
        ("boundary", "protected_area"), ("boundary", "national_park"), ("leisure", "nature_reserve"),
        ("place", "city"), ("place", "town"), ("amenity", "fuel"),
    ]
    for key, values in LANDMARK.items():
        pairs += [(key, v) for v in sorted(values)]
    pairs += [("natural", v) for v in sorted(NATURAL_ALL)]

    fp = osmium.FileProcessor(str(pbf), osmium.osm.NODE | osmium.osm.WAY | osmium.osm.RELATION)
    fp = fp.with_locations()
    # Build area shapes only for matched tags, and pass only matched objects to Python,
    # so the loop never walks the millions of untagged nodes across the continent.
    fp = fp.with_areas(osmium.filter.TagFilter(*pairs))
    fp = fp.with_filter(osmium.filter.TagFilter(*pairs))
    for o in fp:
        if o.is_area():
            hit = classify(o.tags)
            if not hit:
                continue
            kind, name = hit
            best = None
            for ring in o.outer_rings():
                info = ring_centroid(ring)
                if info and (best is None or info[2] > best[2]):
                    best = info
            if best:
                c.add(kind, name, best[0], best[1], 2)
        elif o.is_node():
            hit = classify(o.tags)
            if not hit:
                continue
            loc = o.location
            if loc.valid():
                c.add(hit[0], hit[1], loc.lon, loc.lat, 0)
        elif o.is_way():
            hit = classify(o.tags)
            if not hit:
                continue
            mid = centroid_from_nodes(o.nodes)
            if mid:
                c.add(hit[0], hit[1], mid[0], mid[1], 1)

    rows_src = c.dedupe_places()
    out_dir = pathlib.Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    log("counts:", dict(sorted(c.counts.items(), key=lambda kv: -kv[1])))
    for filename, kinds in GROUPS:
        local = {k: i for i, k in enumerate(kinds)}
        picked = [(k, name, lng, lat) for k, name, lng, lat, _rank in rows_src if TYPES[k] in local]
        names = sorted({row[1] for row in picked})
        name_id = {name: i for i, name in enumerate(names)}
        rows = [[local[TYPES[k]], name_id[name], round(lng, 3), round(lat, 3)] for k, name, lng, lat in picked]
        rows.sort(key=lambda r: (r[0], r[3], r[2]))
        doc = {
            "v": 1,
            "licence": "ODbL 1.0",
            "attribution": "© OpenStreetMap contributors",
            "source": "https://www.openstreetmap.org/copyright",
            "retrieved": datetime.date.today().isoformat(),
            "note": (
                "Petrol stations across Australia (OpenStreetMap amenity=fuel with a name or brand). "
                "One station per name within 1 km."
                if kinds == ["au_fuel"] else
                "Major map label anchors for all of Australia: capitals, cities, towns, famous landmarks "
                "(Wikipedia or Wikidata tags) and national, state and regional parks. One name per place within 1 km."
            ),
            "types": kinds,
            "names": names,
            "labels": rows,
        }
        raw = json.dumps(doc, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        out = out_dir / filename
        with open(out, "wb") as f:
            with gzip.GzipFile(filename="", mode="wb", fileobj=f, compresslevel=9, mtime=0) as gz:
                gz.write(raw)
        log(f"{filename}: rows {len(rows)}, names {len(names)}, raw {len(raw) / 1e3:.0f} KB, "
            f"gzip {out.stat().st_size / 1e3:.1f} KB")
    log(f"done in {time.time() - t0:.1f} s -> {out_dir}")


if __name__ == "__main__":
    main()
