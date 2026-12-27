#!/usr/bin/env python3
"""Build the searchable address fixture for the dev map from a Victoria OSM extract.

Writes `client/public/fixtures/victoria-addresses.bin.gz`: every unique OpenStreetMap
address in Victoria with both `addr:housenumber` and `addr:street` (about 2.4
million address points after removing duplicates). Two kinds of feature give a
row:
  - address nodes, at the node's own point;
  - closed ways (building polygons, building:part, shops, schools and other
    addressed areas - newer estates and commercial buildings often store the
    house number on the building outline, not on a node), at the polygon's
    area centroid.
Rows that share house number, street, locality and postcode are kept once.
Each row keeps the house number, street, locality, postcode when tagged, and a
point rounded to about 11 m (4 decimals) so the file fits in the offline copy.

Locality: `addr:suburb`, then `addr:city`, then `addr:town`, then the nearest
place from `victoria-towns.geojson`. Postcode is only kept when tagged.

File layout (before gzip):
  4 bytes  little-endian uint32: length of the JSON header
  header   UTF-8 JSON:
           { v, licence, attribution, source, retrieved, count, note,
             streets: [name, ...],
             locs: ["Locality\\tPostcode", ...],
             starts: [byte offset of each street's first row, ..., body length] }
  body     rows grouped by street, one after another:
           u8 house-number length, house number UTF-8,
           varint locality index (LEB128),
           first row of a street: varint zigzag(lat * 1e4), varint zigzag(lng * 1e4)
           later rows of the street: varint zigzag(dlat), varint zigzag(dlng)
           relative to the previous row of the same street.

Data: © OpenStreetMap contributors, ODbL 1.0 — https://www.openstreetmap.org/copyright
Needs pyosmium (`pip install osmium`).

    python3 scripts/fetch-victoria-addresses.py
    python3 scripts/fetch-victoria-addresses.py --from-pbf /tmp/victoria.osm.pbf
"""

from __future__ import annotations

import argparse
import datetime
import gzip
import json
import math
import pathlib
import struct
import sys
import tempfile
import urllib.request

try:
    import osmium
except ImportError:  # pragma: no cover - told to the user below
    osmium = None

# Australian state and territory extracts, each with bounds around the state
# (south, west, north, east), the extract file name and the fixture files. Victoria keeps
# its long-standing files in client/public/fixtures/victoria-*.
STATES = {
    "vic": {"name": "Victoria", "file": "victoria", "bbox": (-39.2, 140.95, -33.98, 150.1),
            "towns": "client/public/fixtures/victoria-towns.geojson", "out": "client/public/fixtures/victoria-addresses.bin.gz"},
    "act": {"name": "the Australian Capital Territory", "file": "australian_capital_territory", "bbox": (-36.05, 148.55, -34.95, 149.65),
            "towns": "client/public/fixtures/au-act/act-towns.geojson", "out": "client/public/fixtures/au-act/act-addresses.bin.gz"},
    "nsw": {"name": "New South Wales", "file": "new_south_wales", "bbox": (-37.6, 140.95, -28.1, 153.7),
            "towns": "client/public/fixtures/au-nsw/nsw-towns.geojson", "out": "client/public/fixtures/au-nsw/nsw-addresses.bin.gz"},
    "qld": {"name": "Queensland", "file": "queensland", "bbox": (-29.2, 138.0, -9.9, 154.0),
            "towns": "client/public/fixtures/au-qld/qld-towns.geojson", "out": "client/public/fixtures/au-qld/qld-addresses.bin.gz"},
    "sa": {"name": "South Australia", "file": "south_australia", "bbox": (-38.1, 129.0, -25.9, 141.05),
            "towns": "client/public/fixtures/au-sa/sa-towns.geojson", "out": "client/public/fixtures/au-sa/sa-addresses.bin.gz"},
    "wa": {"name": "Western Australia", "file": "western_australia", "bbox": (-35.2, 112.9, -13.6, 129.0),
            "towns": "client/public/fixtures/au-wa/wa-towns.geojson", "out": "client/public/fixtures/au-wa/wa-addresses.bin.gz"},
    "tas": {"name": "Tasmania", "file": "tasmania", "bbox": (-43.7, 143.8, -39.2, 148.5),
            "towns": "client/public/fixtures/au-tas/tas-towns.geojson", "out": "client/public/fixtures/au-tas/tas-addresses.bin.gz"},
    "nt": {"name": "the Northern Territory", "file": "northern_territory", "bbox": (-26.1, 128.95, -10.9, 138.1),
            "towns": "client/public/fixtures/au-nt/nt-towns.geojson", "out": "client/public/fixtures/au-nt/nt-addresses.bin.gz"},
}

# Victoria, south,west,north,east (replaced by --state)
BBOX = STATES["vic"]["bbox"]
PBF_URLS = (
    f"https://download.openstreetmap.fr/extracts/oceania/australia/{STATES['vic']['file']}-latest.osm.pbf",
    f"https://download.geofabrik.de/australia-oceania/australia/{STATES['vic']['file']}-latest.osm.pbf",
)
STATE_NAME = STATES["vic"]["name"]
TOWNS_IN = pathlib.Path(STATES["vic"]["towns"])
OUT = pathlib.Path(STATES["vic"]["out"])


def configure(state_id: str) -> None:
    """Points the module constants at one state's extract, town list and output file."""
    global BBOX, PBF_URLS, STATE_NAME, TOWNS_IN, OUT
    st = STATES[state_id]
    BBOX = st["bbox"]
    PBF_URLS = (
        f"https://download.openstreetmap.fr/extracts/oceania/australia/{st['file']}-latest.osm.pbf",
        f"https://download.geofabrik.de/australia-oceania/australia/{st['file']}-latest.osm.pbf",
    )
    STATE_NAME = st["name"]
    TOWNS_IN = pathlib.Path(st["towns"])
    OUT = pathlib.Path(st["out"])
MAX_HOUSE = 16
COORD_SCALE = 10_000  # 4 decimals: about 11 m


def download_pbf(dest: pathlib.Path) -> None:
    last = None
    for url in PBF_URLS:
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "KoroMaps-dev-fixture/0.1"})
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


def nearest_town_fn(towns_path: pathlib.Path):
    """Nearest place name for an address point, used when OSM has no locality tag."""
    if not towns_path.exists():
        return lambda lng, lat: ""
    doc = json.loads(towns_path.read_text(encoding="utf-8"))
    points = [
        (f["properties"]["name"], f["geometry"]["coordinates"][0], f["geometry"]["coordinates"][1])
        for f in doc["features"]
    ]
    cell = 0.05
    grid: dict[tuple[int, int], list[int]] = {}
    for i, (_, lng, lat) in enumerate(points):
        grid.setdefault((int(lng / cell), int(lat / cell)), []).append(i)

    def nearest(lng: float, lat: float) -> str:
        cx, cy = int(lng / cell), int(lat / cell)
        best = ""
        best_d = 1e18
        for r in range(0, 8):
            for ix in range(cx - r, cx + r + 1):
                for iy in range(cy - r, cy + r + 1):
                    if max(abs(ix - cx), abs(iy - cy)) != r:
                        continue
                    for i in grid.get((ix, iy), ()):
                        _, tlng, tlat = points[i]
                        d = (tlng - lng) ** 2 + (tlat - lat) ** 2
                        if d < best_d:
                            best_d = d
                            best = points[i][0]
            if best and r > 1:
                break
        return best

    return nearest


def clean_house_street(tags) -> tuple[str, str] | None:
    """The house number and street an OSM feature carries, if both are usable."""
    house = (tags.get("addr:housenumber") or "").strip()
    street = (tags.get("addr:street") or "").strip()
    if not house or not street or len(house) > MAX_HOUSE:
        return None
    # A few OSM features carry several streets in one value ("A; B"); not a real street name.
    if len(street) > 60 or ";" in street:
        return None
    return house, street


def polygon_centroid(points: list[tuple[float, float]]) -> tuple[float, float] | None:
    """Area centroid (lon, lat) of a closed ring; None when it is not a polygon.

    A double-precision shoelace over locally flattened coordinates (shifted to
    the first point and with longitude scaled by cos(latitude) so east and north
    metres compare), which is accurate to well under a metre for a building. A
    ring with no area (a shape that doubles back) falls back to the mean of its
    corners. An open line, or fewer than three corners, is not a polygon.
    """
    if len(points) < 4 or points[0] != points[-1]:
        return None
    ring = list(points[:-1])
    lon0, lat0 = ring[0]
    scale = math.cos(math.radians(lat0))
    area2 = cx = cy = 0.0
    for i in range(len(ring)):
        x0, y0 = (ring[i][0] - lon0) * scale, ring[i][1] - lat0
        x1, y1 = (ring[(i + 1) % len(ring)][0] - lon0) * scale, ring[(i + 1) % len(ring)][1] - lat0
        cross = x0 * y1 - x1 * y0
        area2 += cross
        cx += (x0 + x1) * cross
        cy += (y0 + y1) * cross
    if abs(area2) < 1e-20:
        return (sum(p[0] for p in ring) / len(ring), sum(p[1] for p in ring) / len(ring))
    return (lon0 + cx / (3.0 * area2) / scale, lat0 + cy / (3.0 * area2))


def way_address(tags, points: list[tuple[float, float]]) -> tuple[str, str, float, float] | None:
    """One address row for a building or other addressed area: (house, street, lon, lat)."""
    pair = clean_house_street(tags)
    if pair is None or tags.get("area") == "no":
        return None
    centroid = polygon_centroid(points)
    if centroid is None:
        return None
    return pair[0], pair[1], centroid[0], centroid[1]


def varint(n: int, out: bytearray) -> None:
    while n >= 0x80:
        out.append((n & 0x7F) | 0x80)
        n >>= 7
    out.append(n)


def zigzag(n: int) -> int:
    return n << 1 if n >= 0 else ((-n) << 1) - 1


def add_address(tags, house: str, street: str, lon: float, lat: float, nearest_town, seen, rows) -> None:
    """Adds one address row if it is inside Victoria and not already there."""
    south, west, north, east = BBOX
    if not (west <= lon <= east and south <= lat <= north):
        return
    locality = (
        tags.get("addr:suburb") or tags.get("addr:city") or tags.get("addr:town") or ""
    ).strip() or nearest_town(lon, lat)
    postcode = (tags.get("addr:postcode") or "").strip()
    key = (house, street, locality, postcode)
    if key in seen:
        return
    seen.add(key)
    rows.append((
        street, locality, postcode, house,
        int(round(lat * COORD_SCALE)), int(round(lon * COORD_SCALE)),
    ))


def read_addresses(pbf: pathlib.Path, nearest_town) -> list[tuple[str, str, str, str, int, int]]:
    seen: set[tuple[str, str, str, str]] = set()
    rows: list[tuple[str, str, str, str, int, int]] = []

    class Addresses(osmium.SimpleHandler):
        def node(self, n):
            tags = n.tags
            pair = clean_house_street(tags)
            if pair is None or not n.location.valid():
                return
            add_address(tags, pair[0], pair[1], n.location.lon, n.location.lat, nearest_town, seen, rows)

        def way(self, w):
            tags = w.tags
            # Only closed areas carry an address at a point; an open way has no inside.
            if not w.is_closed() or clean_house_street(tags) is None:
                return
            points = []
            for n in w.nodes:
                loc = n.location
                if not loc.valid():
                    return
                points.append((loc.lon, loc.lat))
            row = way_address(tags, points)
            if row is None:
                return
            add_address(tags, row[0], row[1], row[2], row[3], nearest_town, seen, rows)

    # Way node locations need the location index. A state extract has tens of
    # millions of nodes, so this pass wants a few GB of RAM on the build machine.
    Addresses().apply_file(str(pbf), locations=True, idx="flex_mem")
    rows.sort(key=lambda r: (r[0], r[1], r[2], r[3]))
    return rows


def encode(rows: list[tuple[str, str, str, str, int, int]], today: str) -> tuple[bytes, dict]:
    street_names: list[str] = []
    locs: dict[str, int] = {}
    loc_names: list[str] = []
    body = bytearray()
    starts: list[int] = []
    cur_street: str | None = None
    prev_lat = prev_lng = 0

    for street, locality, postcode, house, lat, lng in rows:
        if street != cur_street:
            starts.append(len(body))
            cur_street = street
            street_names.append(street)
            prev_lat = prev_lng = 0
            first = True
        else:
            first = False
        code = f"{locality}\t{postcode}"
        idx = locs.get(code)
        if idx is None:
            idx = len(loc_names)
            locs[code] = idx
            loc_names.append(code)
        hb = house.encode("utf-8")
        body.append(len(hb))
        body.extend(hb)
        varint(idx, body)
        if first:
            varint(zigzag(lat), body)
            varint(zigzag(lng), body)
        else:
            varint(zigzag(lat - prev_lat), body)
            varint(zigzag(lng - prev_lng), body)
        prev_lat, prev_lng = lat, lng
    starts.append(len(body))

    meta = {
        "v": 1,
        "licence": "ODbL-1.0",
        "attribution": "© OpenStreetMap contributors",
        "source": "https://www.openstreetmap.org/copyright",
        "retrieved": today,
        "count": len(rows),
        "note": f"OSM addresses in {STATE_NAME} (addr:housenumber + addr:street) from nodes and "
                "closed ways (buildings and other addressed areas, at the polygon centroid), "
                "locality from addr:suburb/city/town or the nearest listed place, "
                "point rounded to 4 decimals (about 11 m).",
        "streets": street_names,
        "locs": loc_names,
        "starts": starts,
    }
    header = json.dumps(meta, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    return struct.pack("<I", len(header)) + header + bytes(body), meta


def self_test() -> int:
    """Checks the address filters, the centroid and the deduplication with no extract."""
    failures: list[str] = []

    def check(label: str, condition: bool) -> None:
        if condition:
            print(f"ok: {label}")
        else:
            failures.append(label)
            print(f"FAIL: {label}")

    check("a plain building address is accepted",
          clean_house_street({"addr:housenumber": "12", "addr:street": "Collins Street"}) == ("12", "Collins Street"))
    check("a range house number is accepted",
          clean_house_street({"addr:housenumber": "27-31", "addr:street": "Melville Road"}) == ("27-31", "Melville Road"))
    for tags in (
        {"addr:street": "Collins Street"},
        {"addr:housenumber": "12"},
        {"addr:housenumber": "", "addr:street": "Collins Street"},
        {"addr:housenumber": "1" * (MAX_HOUSE + 1), "addr:street": "Collins Street"},
        {"addr:housenumber": "12", "addr:street": "A" * 61},
        {"addr:housenumber": "12", "addr:street": "Collins; Swanston"},
    ):
        check(f"rejected: {sorted(tags)} is not an address", clean_house_street(tags) is None)

    # A 0.0002 degree square south of the equator-line at -37: centroid is its middle.
    square = [(144.0, -37.0), (144.0002, -37.0), (144.0002, -37.0002), (144.0, -37.0002), (144.0, -37.0)]
    centre = polygon_centroid(square)
    check("a closed square's centroid is its middle",
          centre is not None and abs(centre[0] - 144.0001) < 1e-9 and abs(centre[1] - -37.0001) < 1e-9)
    # An L-shaped building: the middle of the full square lies in the missing quadrant,
    # so the area centroid must be pulled toward the mass (west and north of the middle).
    ell = [(144.0, -37.0), (144.0002, -37.0), (144.0002, -37.0001), (144.0001, -37.0001),
           (144.0001, -37.0002), (144.0, -37.0002), (144.0, -37.0)]
    lcentre = polygon_centroid(ell)
    check("an L-shaped building's centroid is inside its area, not the empty quadrant",
          lcentre is not None and lcentre[0] < 144.0001 and lcentre[1] > -37.0001)
    check("fewer than three points is not a polygon", polygon_centroid([(144.0, -37.0)]) is None)
    check("two points are not a polygon", polygon_centroid([(144.0, -37.0), (144.001, -37.0)]) is None)
    check("a zero-area doubled-back ring falls back to the mean of its points",
          polygon_centroid([(144.0, -37.0), (144.002, -37.0), (144.0, -37.0), (144.002, -37.0), (144.0, -37.0)]) == (144.001, -37.0))

    building = {"building": "yes", "addr:housenumber": "4", "addr:street": "New Estate Way"}
    row = way_address(building, square)
    check("a building way becomes a row at its centroid",
          row is not None and row[0] == "4" and row[1] == "New Estate Way"
          and abs(row[2] - 144.0001) < 1e-9 and abs(row[3] - -37.0001) < 1e-9)
    check("a way tagged area=no is not an address polygon", way_address({**building, "area": "no"}, square) is None)
    check("a way with no address is skipped", way_address({"building": "yes"}, square) is None)
    check("an open way is skipped", way_address(building, [(144.0, -37.0), (144.001, -37.0), (144.002, -37.0)]) is None)

    # The same house number from a node and from its building is one row, not two.
    seen: set = set()
    rows: list = []
    town = lambda lng, lat: "Melbourne"  # noqa: E731 - tiny stand-in for the nearest-place lookup
    add_address({"addr:postcode": "3000"}, "4", "New Estate Way", 144.0001, -37.0001, town, seen, rows)
    add_address({"addr:postcode": "3000"}, "4", "New Estate Way", 144.00012, -37.00008, town, seen, rows)
    check("node and building rows for the same address are one row", len(rows) == 1)
    add_address({}, "4", "New Estate Way", 144.0001, -37.0001, town, seen, rows)
    check("a different locality or postcode is another row", len(rows) == 2)
    add_address({}, "4", "New Estate Way", 10.0, -25.0, town, seen, rows)
    check("a point outside Victoria is skipped", len(rows) == 2)

    raw, meta = encode([("New Estate Way", "Melbourne", "3000", "4", -370001, 1440001)], "2026-12-23")
    check("encode writes one header and one street", meta["count"] == 1 and meta["streets"] == ["New Estate Way"])
    check("encode keeps the licence and attribution", "ODbL" in meta["licence"] and "OpenStreetMap" in meta["attribution"])
    check("the header length prefix matches the header", struct.unpack("<I", raw[:4])[0] == len(json.dumps(meta, ensure_ascii=False, separators=(",", ":")).encode("utf-8")))

    if failures:
        print(f"FAILED: {len(failures)} check(s) failed")
        return 1
    print("ok: all self-test checks passed")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--from-pbf", type=pathlib.Path, help="use an already downloaded .osm.pbf")
    parser.add_argument("--state", choices=sorted(STATES), default="vic", help="Australian state or territory (default: vic)")
    parser.add_argument("--self-test", action="store_true", help="check the parsing rules and exit")
    args = parser.parse_args()
    if args.self_test:
        return self_test()
    if osmium is None:
        raise SystemExit("pyosmium is needed: pip install osmium")
    configure(args.state)
    out = OUT

    tmpdir = None
    pbf = args.from_pbf
    if pbf is None:
        tmpdir = tempfile.TemporaryDirectory()
        pbf = pathlib.Path(tmpdir.name) / f"{args.state}.osm.pbf"
        download_pbf(pbf)

    today = datetime.date.today().isoformat()
    rows = read_addresses(pbf, nearest_town_fn(TOWNS_IN))
    print(f"addresses: {len(rows)} unique rows read", file=sys.stderr)
    raw, meta = encode(rows, today)
    out.parent.mkdir(parents=True, exist_ok=True)
    with gzip.open(out, "wb", compresslevel=9) as g:
        g.write(raw)
    print(
        f"wrote {out} — {meta['count']} addresses, {len(meta['streets'])} streets, "
        f"{len(meta['locs'])} localities, {out.stat().st_size / 1e6:.1f} MB gz"
    )
    if tmpdir is not None:
        tmpdir.cleanup()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
