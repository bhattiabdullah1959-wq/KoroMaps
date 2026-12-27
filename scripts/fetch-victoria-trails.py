#!/usr/bin/env python3
"""Extract the statewide riding and walking network from OpenStreetMap.

The dev map started with Melbourne CBD streets only. Bikes and walkers could
not leave the city because the long-distance fixture had motorways and trunk
roads only, and no trails. This script cuts an active-travel network out of an
OpenStreetMap extract of Victoria and writes one compact fixture:

    client/public/fixtures/victoria-trails.json

What goes in:
  - off-road ways: cycleway, path, steps, bridleway, pedestrian, and footways
    that are named or shared (bicycle/foot yes or designated);
  - tracks that are named, part of the mountain-bike network (mtb:scale,
    bicycle/foot access), private tracks left out;
  - connector roads for getting to and between trails: primary, secondary,
    tertiary (and their link roads) and unclassified roads. Motorways and
    trunk roads already come from `victoria-highways.geojson`.

Tags kept: whether the way is rough (unpaved, steps, mountain-bike or alpine
scale), whether bikes or walkers are barred, and whether it is one-way. Geometry
is simplified to 20 m with every junction kept, rounded to 5 decimals and
encoded as polylines (lng then lat), so the fixture stays about ten megabytes
instead of fifty.

Also writes the named trails as search destinations (name, a point on the trail
nearest to the city origin, kind, length).

Data: © OpenStreetMap contributors, ODbL 1.0 — https://www.openstreetmap.org/copyright
Needs pyosmium (`pip install osmium`).

    python3 scripts/fetch-victoria-trails.py
    python3 scripts/fetch-victoria-trails.py --from-pbf /tmp/victoria.osm.pbf
"""

from __future__ import annotations

import argparse
import collections
import datetime
import json
import math
import pathlib
import sys
import tempfile
import urllib.request

try:
    import osmium
except ImportError:  # pragma: no cover - told to the user below
    osmium = None

BBOX = (-39.2, 140.95, -33.98, 150.1)

PBF_URLS = (
    "https://download.openstreetmap.fr/extracts/oceania/australia/victoria-latest.osm.pbf",
    "https://download.geofabrik.de/australia-oceania/australia/victoria-latest.osm.pbf",
)

OUT = pathlib.Path("client/public/fixtures/victoria-trails.json")
HEADS_OUT = pathlib.Path("client/public/fixtures/victoria-trail-heads.json")
ORIGIN = (144.969, -37.8165)

# Order matters: the index is the kind stored in the fixture.
KINDS = [
    "cycleway", "path", "footway", "steps", "bridleway", "pedestrian", "track",
    "primary", "secondary", "tertiary", "primary_link", "secondary_link", "tertiary_link",
    "unclassified",
]
KIND_INDEX = {k: i for i, k in enumerate(KINDS)}
OFFROAD_SIMPLE = {"cycleway", "path", "steps", "bridleway", "pedestrian"}
ROADS = {"primary", "secondary", "tertiary", "primary_link", "secondary_link", "tertiary_link", "unclassified"}
TRAIL_KINDS = {"cycleway", "path", "footway", "bridleway", "track"}
YES = {"yes", "designated", "permissive"}
PAVED = {
    "asphalt", "concrete", "concrete:lanes", "concrete:plates", "paved", "paving_stones",
    "sealed", "bitumen", "tarmac", "chipseal", "metal", "wood",
}
ROUGH_SURFACES = {
    "dirt", "earth", "ground", "mud", "sand", "clay", "rock", "gravel", "pebblestone",
    "grass", "grass_paver", "woodchips", "unpaved", "compacted:rough", "salt", "snow", "ice",
}
# Douglas-Peucker tolerance in metres.
TOL_M = 20.0
# A named trail must be at least this long to be offered as a destination.
MIN_TRAIL_M = 2000.0


def selected(tags) -> bool:
    """Whether a highway way belongs in the active-travel network."""
    highway = tags.get("highway")
    if not highway or tags.get("area") == "yes":
        return False
    access = tags.get("access")
    bike = tags.get("bicycle")
    foot = tags.get("foot")
    if highway in OFFROAD_SIMPLE:
        if access in ("private", "no") and not (bike in ("yes", "designated") or foot in ("yes", "designated")):
            return False
        return True
    if highway == "footway":
        return bool(tags.get("name") or bike in ("yes", "designated") or foot in ("yes", "designated"))
    if highway == "track":
        if access in ("private", "no") or bike in ("private", "no") and foot not in YES:
            return False
        return bool(tags.get("name") or tags.get("mtb:scale") or bike in ("yes", "designated") or foot in ("yes", "designated"))
    if highway in ROADS:
        if access in ("private", "no") and not (bike in YES or foot in YES):
            return False
        return True
    return False


def flags_for(tags) -> int:
    """Bit flags: 1 rough, 2 no bikes, 4 no walkers, 8 one-way, 16 reversed one-way."""
    highway = tags.get("highway")
    surface = (tags.get("surface") or "").lower()
    tracktype = (tags.get("tracktype") or "").lower()
    bike = tags.get("bicycle")
    foot = tags.get("foot")
    access = tags.get("access")
    rough = False
    if highway == "track":
        rough = surface not in PAVED and tracktype != "grade1"
    if surface in ROUGH_SURFACES:
        rough = True
    if tracktype in ("grade2", "grade3", "grade4", "grade5"):
        rough = True
    if highway == "steps" or tags.get("mtb:scale") is not None or tags.get("sac_scale") is not None:
        rough = True
    # A path without a surface tag is treated as rough for road bikes.
    if highway == "path" and not surface:
        rough = True

    no_bike = False
    if bike in ("no", "private"):
        no_bike = True
    if access in ("private", "no") and bike not in YES:
        no_bike = True
    if highway in ("footway", "steps", "pedestrian") and bike not in YES:
        no_bike = True

    no_walk = False
    if foot in ("no", "private"):
        no_walk = True
    if access in ("private", "no") and foot not in YES:
        no_walk = True

    oneway_raw = str(tags.get("oneway") or "").lower()
    oneway = oneway_raw in ("yes", "true", "1", "-1") and highway in ROADS
    reversed_oneway = oneway_raw == "-1"
    flags = 0
    if rough:
        flags |= 1
    if no_bike:
        flags |= 2
    if no_walk:
        flags |= 4
    if oneway:
        flags |= 8
    if reversed_oneway:
        flags |= 16
    return flags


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


def metres(a, b) -> float:
    lng1, lat1, lng2, lat2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    dlng = lng2 - lng1
    dlat = lat2 - lat1
    s = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlng / 2) ** 2
    return 2 * 6371000 * math.asin(min(1.0, math.sqrt(max(0.0, s))))


def simplify(points, pinned, tolerance_m: float):
    """Douglas-Peucker on [lng, lat]; indices in `pinned` are always kept."""
    n = len(points)
    if n < 3:
        return list(range(n))
    keep = [False] * n
    keep[0] = keep[n - 1] = True
    for i in pinned:
        keep[i] = True
    cos = math.cos(math.radians(-37.0))
    # Split at pinned points so a kept junction never hides a corner behind it.
    anchors = sorted({0, n - 1, *[i for i in pinned if 0 <= i < n]})
    stack = [(a, b) for a, b in zip(anchors, anchors[1:])]
    while stack:
        a, b = stack.pop()
        if b <= a + 1:
            continue
        x1, y1 = points[a]
        x2, y2 = points[b]
        dx = (x2 - x1) * 111320.0 * cos
        dy = (y2 - y1) * 110540.0
        length2 = dx * dx + dy * dy
        best = -1.0
        index = -1
        for i in range(a + 1, b):
            px = (points[i][0] - x1) * 111320.0 * cos
            py = (points[i][1] - y1) * 110540.0
            if length2 == 0:
                d = math.hypot(px, py)
            else:
                t = max(0.0, min(1.0, (px * dx + py * dy) / length2))
                d = math.hypot(px - t * dx, py - t * dy)
            if d > best:
                best = d
                index = i
        if best > tolerance_m and index > 0:
            keep[index] = True
            stack.append((a, index))
            stack.append((index, b))
    return [i for i, k in enumerate(keep) if k]


def download_pbf(dest: pathlib.Path) -> None:
    last = None
    for url in PBF_URLS:
        try:
            print(f"downloading {url} …", file=sys.stderr)
            req = urllib.request.Request(url, headers={"User-Agent": "KoroMaps-dev-fixture/0.1"})
            with urllib.request.urlopen(req, timeout=300) as r, open(dest, "wb") as f:
                while True:
                    chunk = r.read(1 << 20)
                    if not chunk:
                        break
                    f.write(chunk)
            if dest.stat().st_size > 1_000_000:
                return
        except Exception as exc:  # noqa: BLE001 - try the next mirror
            last = f"{url}: {exc}"
            print("failed:", last, file=sys.stderr)
    raise SystemExit("could not download the OpenStreetMap extract\n" + str(last))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--from-pbf", type=pathlib.Path, help="use an already downloaded .osm.pbf")
    parser.add_argument("--out", type=pathlib.Path, default=OUT)
    parser.add_argument("--origin", default=None,
                        help="lng,lat the trailhead points are measured from (default Melbourne CBD; use 149.13,-35.2809 for the ACT)")
    args = parser.parse_args()
    if osmium is None:
        raise SystemExit("pyosmium is needed: pip install osmium")
    if args.origin:
        _lng, _lat = args.origin.split(",")
        ORIGIN = (float(_lng), float(_lat))

    tmpdir = None
    pbf = args.from_pbf
    if pbf is None:
        tmpdir = tempfile.TemporaryDirectory()
        pbf = pathlib.Path(tmpdir.name) / "victoria.osm.pbf"
        download_pbf(pbf)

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
    print(f"pass 1: {len(selected_ids)} ways, {len(uses)} nodes used", file=sys.stderr)

    # Pass 2: geometry of the selected ways.
    ways_out: list[list] = []
    names: list[str] = [""]
    name_index: dict[str, int] = {}
    trail_stats: dict[str, dict] = {}
    kind_count = collections.Counter()

    def name_id(name: str) -> int:
        if name not in name_index:
            name_index[name] = len(names)
            names.append(name)
        return name_index[name]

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
            pinned = [i for i, r in enumerate(refs) if uses.get(r, 0) > 1 and 0 < i < len(refs) - 1]
            idx = simplify(points, pinned, TOL_M)
            coords = [(round(points[i][0], 5), round(points[i][1], 5)) for i in idx]
            # Drop consecutive duplicate points after rounding.
            clean = [coords[0]]
            for c in coords[1:]:
                if c != clean[-1]:
                    clean.append(c)
            if len(clean) < 2:
                return
            flags = flags_for(tags)
            name = (tags.get("name") or "").strip()
            nid = name_id(name[:80]) if name else 0
            ways_out.append([encode_polyline(clean), KIND_INDEX[highway], flags, nid])
            kind_count[highway] += 1

            if name and highway in TRAIL_KINDS:
                length = 0.0
                best = None
                best_d = float("inf")
                for a, b in zip(clean, clean[1:]):
                    length += metres(a, b)
                for c in clean:
                    d = metres(c, ORIGIN)
                    if d < best_d:
                        best_d = d
                        best = c
                st = trail_stats.get(name)
                if st is None:
                    trail_stats[name] = {"length": length, "point": best, "kind": highway, "bestD": best_d}
                else:
                    st["length"] += length
                    if best_d < st["bestD"]:
                        st["bestD"] = best_d
                        st["point"] = best

    Second().apply_file(str(pbf), locations=True, idx="flex_mem")

    trails_dest = []
    for name, st in trail_stats.items():
        if st["length"] < MIN_TRAIL_M or len(name) > 60:
            continue
        trails_dest.append([name_id(name), round(st["point"][0], 5), round(st["point"][1], 5), KIND_INDEX[st["kind"]], int(round(st["length"]))])
    trails_dest.sort(key=lambda t: names[t[0]].lower())

    fixture = {
        "format": "michi-trails-1",
        "licence": "ODbL-1.0",
        "attribution": "© OpenStreetMap contributors",
        "source": "https://www.openstreetmap.org/copyright",
        "retrieved": datetime.date.today().isoformat(),
        "note": (
            "Active-travel network from OpenStreetMap: cycleways, paths, steps, bridleways, shared "
            "footways, named/access-tagged tracks and primary/secondary/tertiary/unclassified roads "
            "for reaching them. Polylines are [lng, lat] at 5 decimals; ways are [polyline, kind, "
            "flags, name slot (0 = none)]; flags: 1 rough, 2 no bikes, 4 no walkers, 8 one-way, "
            "16 reversed one-way. trails are named off-road trails for search: [name slot, lng, lat, kind, metres]."
        ),
        "bbox": [BBOX[1], BBOX[0], BBOX[3], BBOX[2]],
        "kinds": KINDS,
        "names": names,
        "ways": ways_out,
        "trails": trails_dest,
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(fixture, separators=(",", ":"), ensure_ascii=False))

    # Small companion file for search: named trails without the geometry, so the
    # search index loads at start-up without pulling in the ten-megabyte network.
    heads = {
        "type": "FeatureCollection",
        "licence": "ODbL-1.0",
        "attribution": "© OpenStreetMap contributors",
        "source": "https://www.openstreetmap.org/copyright",
        "retrieved": fixture["retrieved"],
        "note": (
            "Named off-road trails and tracks at least 2 km long. Each point is the spot on the trail "
            "nearest to the city origin (a trailhead for a ride from the city), with its kind and length."
        ),
        "features": [
            {
                "type": "Feature",
                "id": f"trail-{i}",
                "geometry": {"type": "Point", "coordinates": [lng, lat]},
                "properties": {"name": names[ni], "kind": KINDS[k], "lengthM": length},
            }
            for i, (ni, lng, lat, k, length) in enumerate(trails_dest)
        ],
    }
    heads_out = args.out.with_name(args.out.name.replace("trails.json", "trail-heads.json"))
    heads_out.write_text(json.dumps(heads, separators=(",", ":"), ensure_ascii=False))
    print(f"wrote {heads_out} — {len(trails_dest)} trails, {heads_out.stat().st_size / 1024:.0f} KB")
    kb = args.out.stat().st_size / 1024
    print(f"wrote {args.out} — {len(ways_out)} ways, {len(trails_dest)} named trails, {kb / 1024:.1f} MB")
    for k, v in kind_count.most_common():
        print(f"  {k:16s} {v}")
    if tmpdir is not None:
        tmpdir.cleanup()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
