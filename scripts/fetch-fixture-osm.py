#!/usr/bin/env python3
"""Fetch a small OpenStreetMap road fixture for local development.

This is *not* the production tile pipeline (that is tippecanoe over a Geofabrik
extract). It exists so `npm run dev` has real OSM geometry to draw before the
Victoria import has run.

Data: © OpenStreetMap contributors, ODbL 1.0 — https://www.openstreetmap.org/copyright

    python3 scripts/fetch-fixture-osm.py

Writes client/public/fixtures/melbourne.geojson
"""

import json
import pathlib
import sys
import urllib.parse
import urllib.request

# Melbourne CBD / St Kilda Rd / Southbank. south,west,north,east
BBOX = (-37.8250, 144.9600, -37.8080, 144.9820)

HIGHWAYS = (
    "motorway|trunk|primary|secondary|tertiary|"
    "motorway_link|trunk_link|primary_link|secondary_link|tertiary_link|"
    "residential|unclassified|living_street"
)

QUERY = f"""
[out:json][timeout:60];
(
  way["highway"~"^({HIGHWAYS})$"]({BBOX[0]},{BBOX[1]},{BBOX[2]},{BBOX[3]});
);
out geom tags;
"""

ENDPOINTS = (
    "https://overpass-api.de/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
)

OUT = pathlib.Path("client/public/fixtures/melbourne.geojson")

# Turn-lane words kept from OpenStreetMap `turn:lanes*` tags; see fetch-victoria-roads.py.
TURN_LANE_WORDS = {
    "left", "slight_left", "sharp_left", "through", "right", "slight_right",
    "sharp_right", "reverse", "merge_to_left", "merge_to_right",
}
MAX_LANES = 8


def clean_turn_lanes(value) -> str | None:
    """A usable `turn:lanes` value, or None when it is not a lane strip."""
    if not value:
        return None
    parts = str(value).split("|")
    if len(parts) < 2 or len(parts) > MAX_LANES:
        return None
    lanes = []
    for part in parts:
        words = []
        for word in part.split(";"):
            w = word.strip().lower()
            if w in TURN_LANE_WORDS and w not in words:
                words.append(w)
        lanes.append(";".join(words))
    if not any(lanes):
        return None
    return "|".join(lanes)


def lane_props(tags: dict) -> dict:
    """turnLanes / turnLanesBackward fixture properties, same rules as fetch-victoria-roads.py."""
    oneway = tags.get("oneway")
    raw = tags.get("turn:lanes")
    fwd = tags.get("turn:lanes:forward")
    bwd = tags.get("turn:lanes:backward")
    out: dict = {}
    if oneway == "yes":
        travel = clean_turn_lanes(raw) or clean_turn_lanes(fwd) or clean_turn_lanes(bwd)
        if travel:
            out["turnLanes"] = travel
    else:
        f = clean_turn_lanes(raw) or clean_turn_lanes(fwd)
        b = clean_turn_lanes(bwd)
        if f:
            out["turnLanes"] = f
        if b:
            out["turnLanesBackward"] = b
    return out

# Width class drives the line width per highway type, so motorways read as
# motorways and residential streets stay thin. Also used for filtering.
CLASS_OF = {
    "motorway": "motorway", "trunk": "motorway", "motorway_link": "motorway", "trunk_link": "motorway",
    "primary": "primary", "primary_link": "primary",
    "secondary": "secondary", "secondary_link": "secondary",
    "tertiary": "tertiary", "tertiary_link": "tertiary",
    "residential": "local", "unclassified": "local", "living_street": "local",
}


def fetch() -> dict:
    body = urllib.parse.urlencode({"data": QUERY}).encode()
    last = None
    for url in ENDPOINTS:
        req = urllib.request.Request(
            url,
            data=body,
            headers={
                "User-Agent": "KoroMaps-dev-fixture/0.1 (self-hosted navigation app; dev map fixture)",
                "Accept": "application/json",
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=90) as r:
                return json.load(r)
        except Exception as exc:  # noqa: BLE001 - report and try the next mirror
            last = f"{url}: {exc}"
            print("failed:", last, file=sys.stderr)
    raise SystemExit("all Overpass endpoints failed\n" + str(last))


def to_geojson(osm: dict) -> dict:
    features = []
    names = 0
    for el in osm.get("elements", []):
        if el.get("type") != "way" or "geometry" not in el:
            continue
        tags = el.get("tags", {})
        highway = tags.get("highway")
        if highway not in CLASS_OF:
            continue
        coords = [[round(p["lon"], 6), round(p["lat"], 6)] for p in el["geometry"]]
        if len(coords) < 2:
            continue
        name = tags.get("name")
        if name:
            names += 1
        features.append({
            "type": "Feature",
            "id": el["id"],
            "geometry": {"type": "LineString", "coordinates": coords},
            "properties": {
                "osm_id": el["id"],
                "highway": highway,
                "class": CLASS_OF[highway],
                "name": name,
                "ref": tags.get("ref"),
                "oneway": tags.get("oneway") == "yes",
                "maxspeed": tags.get("maxspeed"),
                "lanes": tags.get("lanes"),
                "bridge": tags.get("bridge"),
                "tunnel": tags.get("tunnel"),
                **lane_props(tags),
            },
        })
    return {
        "type": "FeatureCollection",
        "licence": "ODbL-1.0",
        "attribution": "© OpenStreetMap contributors",
        "source": "https://www.openstreetmap.org/copyright",
        "bbox": [BBOX[1], BBOX[0], BBOX[3], BBOX[2]],
        "features": features,
        "_stats": {"features": len(features), "named": names},
    }


def main() -> int:
    OUT.parent.mkdir(parents=True, exist_ok=True)
    # --from <file> converts an Overpass response saved earlier, for when every
    # mirror is rate-limited. The file is never committed in place of the script.
    if len(sys.argv) == 3 and sys.argv[1] == "--from":
        osm = json.loads(pathlib.Path(sys.argv[2]).read_text())
        data = to_geojson(osm)
        OUT.write_text(json.dumps(data, separators=(",", ":")))
        print(f"wrote {OUT} from {sys.argv[2]} — {data['_stats']['features']} ways")
        return 0
    data = to_geojson(fetch())
    OUT.write_text(json.dumps(data, separators=(",", ":")))
    kb = OUT.stat().st_size / 1024
    print(f"wrote {OUT} — {data['_stats']['features']} ways, {data['_stats']['named']} named, {kb:.0f} KB")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
