#!/usr/bin/env python3
"""Fetch the long-distance road layer and the town list for the dev map.

`melbourne.geojson` covers a few square kilometres of the CBD. A full tank of fuel
covers several hundred kilometres, so the fuel-stop planner needs a road network
that reaches regional towns. This script fetches Victoria's motorways and trunk
roads (plus their link roads) from OpenStreetMap and the city/town nodes, and
writes two fixtures the web client loads lazily:

    client/public/fixtures/victoria-highways.geojson
    client/public/fixtures/victoria-towns.geojson

This is a dev fixture, not the production tile pipeline (tippecanoe over a
Geofabrik extract, Valhalla for routing). Motorways and trunk roads alone do not
make a complete router: primary and secondary roads are missing.

Data: © OpenStreetMap contributors, ODbL 1.0 — https://www.openstreetmap.org/copyright

    python3 scripts/fetch-victoria-roads.py
    python3 scripts/fetch-victoria-roads.py --from-dir /tmp/raw  # reuse saved Overpass responses
        (band_0.json .. band_4.json in BANDS order, and towns.json)
"""

import datetime
import json
import pathlib
import sys
import time
import urllib.parse
import urllib.request

FROM_DIR: pathlib.Path | None = None

# Victoria, south,west,north,east
BBOX = (-39.2, 140.95, -33.98, 150.1)

# Overpass returns 504 on a whole-state query on a busy day, so the state is
# asked for in latitude bands. Each band is retried on the next mirror.
BANDS = (
    (-36.6, 140.95, -33.98, 147.0),
    (-36.6, 147.0, -33.98, 150.1),
    (-38.0, 140.95, -36.6, 150.1),
    (-38.6, 140.95, -38.0, 150.1),
    (-39.2, 140.95, -38.6, 150.1),
)

HIGHWAYS = "^(motorway|trunk|motorway_link|trunk_link)$"

ENDPOINTS = (
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass-api.de/api/interpreter",
)

UA = "Michi-dev-fixture/0.1 (self-hosted navigation app; dev map fixture)"

HIGHWAYS_OUT = pathlib.Path("client/public/fixtures/victoria-highways.geojson")
TOWNS_OUT = pathlib.Path("client/public/fixtures/victoria-towns.geojson")

# Douglas-Peucker tolerance in metres. The routing graph is built from the same
# geometry, so 25 m keeps junctions exact and still cuts about two thirds of
# the points along long, nearly straight rural roads.
SIMPLIFY_TOLERANCE_M = 25.0


def overpass(query: str) -> dict:
    body = urllib.parse.urlencode({"data": query}).encode()
    last = None
    for attempt in range(2):
        for url in ENDPOINTS:
            req = urllib.request.Request(
                url, data=body,
                headers={"User-Agent": UA, "Accept": "application/json"},
            )
            try:
                with urllib.request.urlopen(req, timeout=150) as r:
                    raw = r.read()
                if raw[:15].lstrip().startswith(b"<"):
                    raise ValueError("mirror returned HTML")
                return json.loads(raw)
            except Exception as exc:  # noqa: BLE001 - try the next mirror
                last = f"{url}: {exc}"
                print("failed:", last, file=sys.stderr)
        time.sleep(3)
    raise SystemExit("all Overpass endpoints failed\n" + str(last))


def simplify(points: list, tolerance_m: float) -> list:
    """Douglas-Peucker on [lon, lat], endpoints always kept."""
    if len(points) < 3:
        return points
    (x1, y1), (x2, y2) = points[0], points[-1]
    dx, dy = x2 - x1, y2 - y1
    length_sq = dx * dx + dy * dy
    best, index = -1.0, 0
    for i in range(1, len(points) - 1):
        px, py = points[i]
        if length_sq == 0:
            d = ((px - x1) ** 2 + (py - y1) ** 2) ** 0.5
        else:
            t = max(0.0, min(1.0, ((px - x1) * dx + (py - y1) * dy) / length_sq))
            d = ((px - (x1 + t * dx)) ** 2 + (py - (y1 + t * dy)) ** 2) ** 0.5
        if d > best:
            best, index = d, i
    if best * 111_000 > tolerance_m:
        return simplify(points[: index + 1], tolerance_m)[:-1] + simplify(points[index:], tolerance_m)
    return [points[0], points[-1]]


def fetch_highways() -> dict:
    ways: dict[int, dict] = {}
    for index, (south, west, north, east) in enumerate(BANDS):
        if FROM_DIR is not None:
            data = json.loads((FROM_DIR / f"band_{index}.json").read_text())
        else:
            data = overpass(
                f'[out:json][timeout:120];'
                f'way["highway"~"{HIGHWAYS}"]({south},{west},{north},{east});'
                f'out geom tags;'
            )
        got = 0
        for el in data.get("elements", []):
            if el.get("type") == "way" and el.get("geometry") and el.get("tags"):
                ways[el["id"]] = el
                got += 1
        print(f"band {south},{west},{north},{east}: {got} ways", file=sys.stderr)
    return ways


def highway_feature(way: dict) -> dict:
    tags = way["tags"]
    highway = tags["highway"]
    klass = "motorway" if highway.startswith("motorway") else "primary"
    oneway = tags.get("oneway")
    coords = simplify(
        [[round(p["lon"], 5), round(p["lat"], 5)] for p in way["geometry"]],
        SIMPLIFY_TOLERANCE_M,
    )
    props = {
        "osm_id": way["id"],
        "highway": highway,
        "class": klass,
        "oneway": oneway in ("yes", "true", "1", "-1"),
    }
    if oneway == "-1":
        props["reversed"] = True
    for key in ("name", "ref", "maxspeed"):
        if tags.get(key):
            props[key] = tags[key]
    return {
        "type": "Feature",
        "id": way["id"],
        "geometry": {"type": "LineString", "coordinates": coords},
        "properties": props,
    }


def fetch_towns() -> list:
    if FROM_DIR is not None:
        data = json.loads((FROM_DIR / "towns.json").read_text())
    else:
        data = overpass(
            '[out:json][timeout:90];'
            'area["ISO3166-2"="AU-VIC"]->.vic;'
            'node(area.vic)["place"~"^(city|town)$"];'
            'out;'
        )
    towns = []
    for el in data.get("elements", []):
        tags = el.get("tags", {})
        name = tags.get("name")
        if el.get("type") != "node" or not name or "lon" not in el or "lat" not in el:
            continue
        props = {"name": name, "place": tags.get("place")}
        if tags.get("population"):
            props["population"] = tags["population"]
        towns.append({
            "type": "Feature",
            "id": el["id"],
            "geometry": {"type": "Point", "coordinates": [round(el["lon"], 5), round(el["lat"], 5)]},
            "properties": props,
        })
    towns.sort(key=lambda f: f["properties"]["name"])
    return towns


def main() -> int:
    global FROM_DIR
    if len(sys.argv) == 3 and sys.argv[1] == "--from-dir":
        FROM_DIR = pathlib.Path(sys.argv[2])
    elif len(sys.argv) != 1:
        raise SystemExit("usage: fetch-victoria-roads.py [--from-dir DIR]")
    today = datetime.date.today().isoformat()
    ways = fetch_highways()
    features = [highway_feature(w) for w in ways.values()]
    features.sort(key=lambda f: f["id"])
    highways = {
        "type": "FeatureCollection",
        "licence": "ODbL-1.0",
        "attribution": "© OpenStreetMap contributors",
        "source": "https://www.openstreetmap.org/copyright",
        "retrieved": today,
        "note": "Motorways and trunk roads with their link roads, simplified to 25 m. "
                "Dev fixture for long drives; the production router uses Valhalla.",
        "bbox": [BBOX[1], BBOX[0], BBOX[3], BBOX[2]],
        "features": features,
        "_stats": {"features": len(features)},
    }
    HIGHWAYS_OUT.parent.mkdir(parents=True, exist_ok=True)
    HIGHWAYS_OUT.write_text(json.dumps(highways, separators=(",", ":")))
    kb = HIGHWAYS_OUT.stat().st_size / 1024
    print(f"wrote {HIGHWAYS_OUT} — {len(features)} ways, {kb:.0f} KB")

    towns = fetch_towns()
    town_file = {
        "type": "FeatureCollection",
        "licence": "ODbL-1.0",
        "attribution": "© OpenStreetMap contributors",
        "source": "https://www.openstreetmap.org/copyright",
        "retrieved": today,
        "note": "OSM place=city/town nodes in Victoria (ISO3166-2 AU-VIC). Used as long-drive destinations.",
        "features": towns,
        "_stats": {"features": len(towns)},
    }
    TOWNS_OUT.write_text(json.dumps(town_file, separators=(",", ":")))
    print(f"wrote {TOWNS_OUT} — {len(towns)} towns, {TOWNS_OUT.stat().st_size / 1024:.0f} KB")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
