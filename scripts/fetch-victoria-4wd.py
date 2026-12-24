#!/usr/bin/env python3
"""Extract Victoria's 4WD tracks, fire trails and rough unsealed tracks from OpenStreetMap.

OsmAnd and CoMaps show track grades, surfaces and gates on the map. This script
builds the data for the same job in Koro Maps: every drivable track in Victoria
with its OpenStreetMap track grade, surface, 4WD-only tag, seasonal closure tag,
public-access restriction and barrier gates, written to one compact fixture:

    client/public/fixtures/victoria-4wd.json

What goes in:
  - ways tagged highway=track (any grade);
  - highway=unclassified or highway=service ways that carry 4wd_only=yes or a
    tracktype tag;
  - `area=yes` ways and tracks under construction/proposed/abandoned are left out.

Each way gets a difficulty grade 1..5 (0 = unrated) from tracktype, else from
4wd_only and surface, raised for a bad smoothness tag; a surface code; flag bits
(1 four-wheel drive only, 2 seasonal closure, 4 closed to public motor vehicles,
8 has a barrier gate); and a name slot. Barrier gates that sit on a selected
way are kept as points with a kind: 1 locked or private, 2 seasonal, 0 other.

Geometry is simplified to 15 m with Douglas-Peucker and encoded as polylines
(lng then lat, 5 decimal places), the same encoding client/src/data/trails.ts
decodes.

Data: © OpenStreetMap contributors, ODbL 1.0 — https://www.openstreetmap.org/copyright
Needs pyosmium (`pip install osmium`).

    python3 scripts/fetch-victoria-4wd.py
    python3 scripts/fetch-victoria-4wd.py --from-pbf /tmp/victoria.osm.pbf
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

OUT = pathlib.Path("client/public/fixtures/victoria-4wd.json")

# Order matters: the index is the surface code stored in the fixture.
SURFACES = ["unknown", "sealed", "gravel", "dirt", "clay", "sand", "rock", "mud", "grass"]
SURFACE_INDEX = {name: i for i, name in enumerate(SURFACES)}

SURFACE_ALIASES = {
    "sealed": ("paved", "asphalt", "concrete", "concrete:lanes", "concrete:plates", "paving_stones", "sealed", "bitumen", "tarmac", "chipseal"),
    "gravel": ("gravel", "compacted", "fine_gravel", "pebblestone", "unhewn_cobblestone", "wood"),
    "dirt": ("dirt", "earth", "ground", "unpaved", "soil"),
    "clay": ("clay",),
    "sand": ("sand",),
    "rock": ("rock", "stone", "bedrock"),
    "mud": ("mud",),
    "grass": ("grass",),
}
SURFACE_OF = {tag: name for name, tags in SURFACE_ALIASES.items() for tag in tags}

TRACKTYPE_GRADE = {"grade1": 1, "grade2": 2, "grade3": 3, "grade4": 4, "grade5": 5}

# Grade from the surface when tracktype is missing and 4wd_only is not set.
SURFACE_GRADE = {
    "sealed": 1,
    "gravel": 2,
    "dirt": 2,
    "clay": 2,
    "grass": 2,
    "sand": 3,
    "rock": 4,
    "mud": 4,
}

GATE_BARRIERS = {"gate", "boom", "chain", "lift_gate", "swing_gate"}
LOCKED_VALUES = {"no", "private", "locked"}
CLOSED_VALUES = {"no", "private", "permit", "agricultural", "forestry", "customers"}
EXCLUDED_HIGHWAYS = {"proposed", "construction", "abandoned", "razed", "planned", "path", "footway", "cycleway"}

# Douglas-Peucker tolerance in metres.
TOL_M = 15.0


def truthy(value: str | None) -> bool:
    return (value or "").strip().lower() in ("yes", "true", "1")


def selected(tags) -> bool:
    """Whether a way belongs in the 4WD and rough-track fixture."""
    highway = (tags.get("highway") or "").strip().lower()
    if not highway or tags.get("area") == "yes":
        return False
    four_wd = truthy(tags.get("4wd_only"))
    if highway in ("unclassified", "service"):
        return four_wd or bool(tags.get("tracktype"))
    if highway in EXCLUDED_HIGHWAYS:
        return four_wd
    return highway == "track"


def surface_code(tags) -> int:
    raw = (tags.get("surface") or "").strip().lower()
    # Some mappers write a multi-value surface ("dirt;gravel"); take the first.
    if ";" in raw:
        raw = raw.split(";", 1)[0].strip()
    return SURFACE_INDEX[SURFACE_OF.get(raw, "unknown")]


def grade_for(tags, surface: int) -> int:
    """Difficulty 1 (easiest) to 5 (hardest); 0 = unrated."""
    tracktype = (tags.get("tracktype") or "").strip().lower()
    grade = TRACKTYPE_GRADE.get(tracktype, 0)
    if grade == 0:
        if truthy(tags.get("4wd_only")):
            grade = 3
        else:
            grade = SURFACE_GRADE.get(SURFACES[surface], 0)
    if grade == 0:
        return 0
    smoothness = (tags.get("smoothness") or "").strip().lower()
    if smoothness in ("bad", "very_bad"):
        grade = max(grade, 3)
    elif smoothness in ("horrible", "very_horrible", "impassable"):
        grade = max(grade, 4)
    return min(5, grade)


def flags_for(tags) -> int:
    """Bit flags: 1 4wd_only, 2 seasonal closure, 4 closed to public vehicles, 8 gated."""
    flags = 0
    if truthy(tags.get("4wd_only")):
        flags |= 1
    if (tags.get("seasonal") or "").strip().lower() not in ("", "no") or tags.get("seasonal:conditional") or tags.get("access:conditional") or tags.get("opening_hours"):
        flags |= 2
    for key in ("access", "vehicle", "motor_vehicle"):
        if (tags.get(key) or "").strip().lower() in CLOSED_VALUES:
            flags |= 4
            break
    return flags


def gate_kind(tags) -> int:
    """1 locked or private, 2 seasonal, 0 any other gate."""
    if (tags.get("locked") or "").strip().lower() in ("yes", "true", "1"):
        return 1
    for key in ("access", "vehicle", "motor_vehicle"):
        if (tags.get(key) or "").strip().lower() in LOCKED_VALUES:
            return 1
    if (tags.get("seasonal") or "").strip().lower() not in ("", "no") or tags.get("opening_hours") or tags.get("access:conditional"):
        return 2
    return 0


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


def simplify(points, tolerance_m: float):
    """Douglas-Peucker on [lng, lat]; the first and last points are always kept."""
    n = len(points)
    if n < 3:
        return list(range(n))
    keep = [False] * n
    keep[0] = keep[n - 1] = True
    cos = math.cos(math.radians(-37.0))
    stack = [(0, n - 1)]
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
            with urllib.request.urlopen(req, timeout=600) as r, open(dest, "wb") as f:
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
    parser.add_argument("--tol", type=float, default=TOL_M, help="Douglas-Peucker tolerance in metres")
    args = parser.parse_args()
    if osmium is None:
        raise SystemExit("pyosmium is needed: pip install osmium")

    tmpdir = None
    pbf = args.from_pbf
    if pbf is None:
        tmpdir = tempfile.TemporaryDirectory()
        pbf = pathlib.Path(tmpdir.name) / "victoria.osm.pbf"
        download_pbf(pbf)

    # Pass 1: barrier gate nodes. Only tags are read here; coordinates come from
    # the member nodes of the selected ways in pass 2.
    gate_tags: dict[int, tuple[int, str]] = {}

    class Gates(osmium.SimpleHandler):
        def node(self, n):
            tags = n.tags
            if (tags.get("barrier") or "").strip().lower() in GATE_BARRIERS:
                gate_tags[n.id] = (gate_kind(tags), (tags.get("name") or "").strip()[:80])

    Gates().apply_file(str(pbf))
    print(f"pass 1: {len(gate_tags)} barrier gate nodes", file=sys.stderr)

    # Pass 2: geometry of the selected ways, and the gate nodes on them.
    ways_out: list[list] = []
    names: list[str] = [""]
    name_index: dict[str, int] = {}
    gates_out: list[list] = []
    seen_gates: set[int] = set()
    grade_count = collections.Counter()
    surface_count = collections.Counter()
    flag_count = collections.Counter()
    selected_count = 0
    skipped_no_location = 0

    def name_id(name: str) -> int:
        if name not in name_index:
            name_index[name] = len(names)
            names.append(name)
        return name_index[name]

    class Ways(osmium.SimpleHandler):
        def way(self, w):
            nonlocal selected_count, skipped_no_location
            tags = w.tags
            if not selected(tags):
                return
            selected_count += 1
            nodes = list(w.nodes)
            if len(nodes) < 2:
                return
            points = []
            for n in nodes:
                loc = n.location
                if not loc.valid():
                    skipped_no_location += 1
                    return
                points.append((loc.lon, loc.lat))
            idx = simplify(points, args.tol)
            coords = [(round(points[i][0], 5), round(points[i][1], 5)) for i in idx]
            clean = [coords[0]]
            for c in coords[1:]:
                if c != clean[-1]:
                    clean.append(c)
            if len(clean) < 2:
                return

            surface = surface_code(tags)
            grade = grade_for(tags, surface)
            flags = flags_for(tags)

            gated = False
            for n in nodes:
                info = gate_tags.get(n.ref)
                if info is None:
                    continue
                gated = True
                if n.ref in seen_gates:
                    continue
                loc = n.location
                if not loc.valid():
                    continue
                seen_gates.add(n.ref)
                gkind, gname = info
                gid = name_id(gname) if gname else 0
                gates_out.append([round(loc.lon, 5), round(loc.lat, 5), gkind, gid])
            if gated:
                flags |= 8

            name = (tags.get("name") or "").strip()[:80]
            nid = name_id(name) if name else 0
            ways_out.append([encode_polyline(clean), grade, surface, flags, nid])
            grade_count[grade] += 1
            surface_count[surface] += 1
            for bit, label in ((1, "4wd_only"), (2, "seasonal"), (4, "closed"), (8, "gated")):
                if flags & bit:
                    flag_count[label] += 1

    Ways().apply_file(str(pbf), locations=True, idx="flex_mem")

    fixture = {
        "format": "koro-4wd-1",
        "licence": "ODbL-1.0",
        "attribution": "© OpenStreetMap contributors",
        "source": "https://www.openstreetmap.org/copyright",
        "retrieved": datetime.date.today().isoformat(),
        "note": (
            "4WD tracks, fire trails and rough unsealed tracks from OpenStreetMap: highway=track, plus "
            "unclassified/service ways tagged 4wd_only or tracktype. Polylines are [lng, lat] at 5 "
            "decimals; ways are [polyline, grade (1 easiest..5 hardest, 0 unrated), surface code, flags, "
            "name slot (0 = none)]; flags: 1 4wd_only, 2 seasonal closure, 4 closed to public motor "
            "vehicles, 8 has a barrier gate. gates are [lng, lat, kind (1 locked/private, 2 seasonal, "
            "0 other), name slot]. Grade comes from tracktype, else 4wd_only and surface, raised for "
            "a bad smoothness tag."
        ),
        "bbox": [BBOX[1], BBOX[0], BBOX[3], BBOX[2]],
        "surfaces": SURFACES,
        "names": names,
        "ways": ways_out,
        "gates": gates_out,
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(fixture, separators=(",", ":"), ensure_ascii=False))

    size = args.out.stat().st_size
    print(f"ways={len(ways_out)} selected={selected_count} skipped_no_location={skipped_no_location}")
    print(f"gates={len(gates_out)} names={len(names) - 1} surfaces={[SURFACES[i] for i in sorted(surface_count)]} size={size}")
    print("by grade:", dict(sorted(grade_count.items())))
    print("by surface:", {SURFACES[i]: n for i, n in sorted(surface_count.items())})
    print("flags:", dict(flag_count), "gate kinds:", dict(collections.Counter(g[2] for g in gates_out)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
