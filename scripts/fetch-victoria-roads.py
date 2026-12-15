#!/usr/bin/env python3
"""Fetch the long-distance road layer and the place list for the dev map.

`melbourne.geojson` covers a few square kilometres of the CBD. A full tank of fuel
covers several hundred kilometres, so the fuel-stop planner and long drives need
a road network that reaches regional towns. This script cuts two fixtures out of
an OpenStreetMap extract of Victoria:

    client/public/fixtures/victoria-highways.geojson
    client/public/fixtures/victoria-towns.geojson

What goes into the roads:
  - motorways, trunk, primary and secondary roads and their link roads;
  - numbered connector roads: tertiary, unclassified, residential and living
    streets that carry a `ref` (numbered routes that briefly drop to a local
    class in town, such as the last metres of the B110 into Queenscliff).

Geometry is simplified to 25 m while every shared junction node is kept, so
ways stay connected after rounding. Names, route numbers, speed limits and
one-way tags are kept. This is a dev fixture, not the production tile pipeline
(tippecanoe over a Geofabrik extract, Valhalla for routing).

What goes into the place list:
  - OSM `place=city`, `town`, `suburb` and `village` nodes inside Victoria.
  - Places with no car route on the dev road network are left out after
    generation, so every search result can be driven to.

Data: © OpenStreetMap contributors, ODbL 1.0 — https://www.openstreetmap.org/copyright
Needs pyosmium (`pip install osmium`).

    python3 scripts/fetch-victoria-roads.py
    python3 scripts/fetch-victoria-roads.py --from-pbf /tmp/victoria.osm.pbf
"""

from __future__ import annotations

import argparse
import datetime
import json
import pathlib
import sys
import tempfile
import urllib.request

try:
    import osmium
except ImportError:  # pragma: no cover - told to the user below
    osmium = None

# Victoria, south,west,north,east
BBOX = (-39.2, 140.95, -33.98, 150.1)

PBF_URLS = (
    "https://download.openstreetmap.fr/extracts/oceania/australia/victoria-latest.osm.pbf",
    "https://download.geofabrik.de/australia-oceania/australia/victoria-latest.osm.pbf",
)

ROAD_CLASSES = {
    "motorway", "trunk", "primary", "secondary",
    "motorway_link", "trunk_link", "primary_link", "secondary_link",
}
CONNECTOR_CLASSES = {
    "tertiary", "tertiary_link", "unclassified", "residential", "living_street",
}
PLACE_CLASSES = {"city", "town", "suburb", "village"}

# Douglas-Peucker tolerance in metres. The routing graph is built from the same
# geometry, so 25 m keeps junctions exact and still cuts about two thirds of
# the points along long, nearly straight rural roads.
SIMPLIFY_TOLERANCE_M = 25.0

HIGHWAYS_OUT = pathlib.Path("client/public/fixtures/victoria-highways.geojson")
TOWNS_OUT = pathlib.Path("client/public/fixtures/victoria-towns.geojson")


def selected(tags) -> bool:
    """Whether a highway way belongs in the long-distance road fixture."""
    highway = tags.get("highway")
    if not highway or tags.get("area") == "yes":
        return False
    if highway in ROAD_CLASSES:
        return True
    return highway in CONNECTOR_CLASSES and bool(tags.get("ref"))


def road_class(highway: str) -> str:
    """Class used by the map layer: motorways draw as motorways, the rest as main roads."""
    if highway.startswith("motorway"):
        return "motorway"
    if highway.startswith(("trunk", "primary")):
        return "primary"
    return "secondary"


def simplify(points: list, pinned: set[int], tolerance_m: float) -> list:
    """Douglas-Peucker on (lon, lat) points, always keeping pinned junctions."""
    keep = sorted(set(pinned) | {0, len(points) - 1})
    out: list = []
    for start, end in zip(keep, keep[1:]):
        part = dp(points[start:end + 1], tolerance_m)
        if start > 0:
            part = part[1:]
        out.extend(part)
    return out


def dp(points: list, tolerance_m: float) -> list:
    if len(points) < 3:
        return points
    (x1, y1), (x2, y2) = points[0], points[-1]
    dx, dy = x2 - x1, y2 - y1
    den = dx * dx + dy * dy
    best = -1.0
    at = 0
    for i in range(1, len(points) - 1):
        px, py = points[i]
        if den == 0:
            d = ((px - x1) ** 2 + (py - y1) ** 2) ** 0.5
        else:
            t = max(0.0, min(1.0, ((px - x1) * dx + (py - y1) * dy) / den))
            d = ((px - (x1 + t * dx)) ** 2 + (py - (y1 + t * dy)) ** 2) ** 0.5
        if d > best:
            best = d
            at = i
    if best * 111_000 > tolerance_m:
        return dp(points[: at + 1], tolerance_m)[:-1] + dp(points[at:], tolerance_m)
    return [points[0], points[-1]]


def download_pbf(dest: pathlib.Path) -> None:
    last = None
    for url in PBF_URLS:
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Michi-dev-fixture/0.1"})
            with urllib.request.urlopen(req, timeout=600) as r, dest.open("wb") as out:
                while True:
                    chunk = r.read(1 << 20)
                    if not chunk:
                        break
                    out.write(chunk)
            return
        except Exception as exc:  # noqa: BLE001 - try the next mirror
            last = f"{url}: {exc}"
            print("failed:", last, file=sys.stderr)
    raise SystemExit("could not download the OpenStreetMap extract\n" + str(last))


def fetch_roads(pbf: pathlib.Path) -> list[dict]:
    # Pass 1: which ways are in, and which nodes do they share (junctions)?
    selected_ids: set[int] = set()
    uses: dict[int, int] = {}

    class First(osmium.SimpleHandler):
        def way(self, w):
            if selected(w.tags):
                selected_ids.add(w.id)
                for n in w.nodes:
                    uses[n.ref] = uses.get(n.ref, 0) + 1

    First().apply_file(str(pbf))
    print(f"roads pass 1: {len(selected_ids)} ways, {len(uses)} nodes used", file=sys.stderr)

    features: list[dict] = []

    class Second(osmium.SimpleHandler):
        def way(self, w):
            if w.id not in selected_ids:
                return
            tags = w.tags
            highway = tags.get("highway")
            nodes = list(w.nodes)
            if len(nodes) < 2:
                return
            points = []
            refs = []
            for n in nodes:
                loc = n.location
                if not loc.valid():
                    return
                points.append((loc.lon, loc.lat))
                refs.append(n.ref)
            pinned = {
                i for i, ref in enumerate(refs)
                if uses.get(ref, 0) > 1 and 0 < i < len(refs) - 1
            }
            coords = []
            for kept in simplify(points, pinned, SIMPLIFY_TOLERANCE_M):
                point = [round(kept[0], 5), round(kept[1], 5)]
                if not coords or coords[-1] != point:
                    coords.append(point)
            if len(coords) < 2:
                return
            oneway = tags.get("oneway")
            props: dict = {
                "osm_id": w.id,
                "highway": highway,
                "class": road_class(highway),
            }
            if oneway in ("yes", "true", "1", "-1"):
                props["oneway"] = True
            if oneway == "-1":
                props["reversed"] = True
            for key in ("name", "ref", "maxspeed"):
                if tags.get(key):
                    props[key] = tags[key]
            features.append({
                "type": "Feature",
                "id": w.id,
                "geometry": {"type": "LineString", "coordinates": coords},
                "properties": props,
            })

    Second().apply_file(str(pbf), locations=True, idx="flex_mem")
    features.sort(key=lambda f: f["id"])
    return features


def fetch_places(pbf: pathlib.Path) -> list[dict]:
    places: list[dict] = []
    south, west, north, east = BBOX

    class Places(osmium.SimpleHandler):
        def node(self, n):
            tags = n.tags
            place = tags.get("place")
            name = (tags.get("name") or "").strip()
            if place not in PLACE_CLASSES or not name or not n.location.valid():
                return
            lon, lat = n.location.lon, n.location.lat
            if not (west <= lon <= east and south <= lat <= north):
                return
            props = {"name": name, "place": place}
            if tags.get("population"):
                props["population"] = tags["population"]
            places.append({
                "type": "Feature",
                "id": n.id,
                "geometry": {"type": "Point", "coordinates": [round(lon, 5), round(lat, 5)]},
                "properties": props,
            })

    Places().apply_file(str(pbf))
    places.sort(key=lambda f: (f["properties"]["name"].lower(), f["id"]))
    return places


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--from-pbf", type=pathlib.Path, help="use an already downloaded .osm.pbf")
    args = parser.parse_args()
    if osmium is None:
        raise SystemExit("pyosmium is needed: pip install osmium")

    tmpdir = None
    pbf = args.from_pbf
    if pbf is None:
        tmpdir = tempfile.TemporaryDirectory()
        pbf = pathlib.Path(tmpdir.name) / "victoria.osm.pbf"
        download_pbf(pbf)

    today = datetime.date.today().isoformat()
    features = fetch_roads(pbf)
    highways = {
        "type": "FeatureCollection",
        "licence": "ODbL-1.0",
        "attribution": "© OpenStreetMap contributors",
        "source": "https://www.openstreetmap.org/copyright",
        "retrieved": today,
        "note": "Motorways, trunk, primary and secondary roads with their link roads, plus numbered "
                "connector roads (tertiary, unclassified, residential and living streets with a ref), "
                "simplified to 25 m with every shared junction kept. Dev fixture for long drives; the "
                "production router uses Valhalla.",
        "bbox": [BBOX[1], BBOX[0], BBOX[3], BBOX[2]],
        "features": features,
        "_stats": {"features": len(features)},
    }
    HIGHWAYS_OUT.parent.mkdir(parents=True, exist_ok=True)
    HIGHWAYS_OUT.write_text(json.dumps(highways, separators=(",", ":")))
    kb = HIGHWAYS_OUT.stat().st_size / 1024
    print(f"wrote {HIGHWAYS_OUT} — {len(features)} ways, {kb:.0f} KB")

    places = fetch_places(pbf)
    town_file = {
        "type": "FeatureCollection",
        "licence": "ODbL-1.0",
        "attribution": "© OpenStreetMap contributors",
        "source": "https://www.openstreetmap.org/copyright",
        "retrieved": today,
        "note": "OSM place=city/town/suburb/village nodes in Victoria (ISO3166-2 AU-VIC) that have a "
                "car route on the dev road network. Used as search and long-drive destinations.",
        "features": places,
        "_stats": {"features": len(places)},
    }
    TOWNS_OUT.write_text(json.dumps(town_file, separators=(",", ":"), ensure_ascii=False))
    print(f"wrote {TOWNS_OUT} — {len(places)} places, {TOWNS_OUT.stat().st_size / 1024:.0f} KB")
    if tmpdir is not None:
        tmpdir.cleanup()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
