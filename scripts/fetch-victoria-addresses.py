#!/usr/bin/env python3
"""Build the searchable address fixture for the dev map from a Victoria OSM extract.

Writes `client/public/fixtures/victoria-addresses.bin.gz`: every OpenStreetMap
node in Victoria with both `addr:housenumber` and `addr:street` (2.7 million
address points). Each row keeps the house number, street, locality, postcode
when tagged, and a point rounded to about 11 m (4 decimals) so the file fits in
the offline copy.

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
import pathlib
import struct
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
TOWNS_IN = pathlib.Path("client/public/fixtures/victoria-towns.geojson")
OUT = pathlib.Path("client/public/fixtures/victoria-addresses.bin.gz")
MAX_HOUSE = 16
COORD_SCALE = 10_000  # 4 decimals: about 11 m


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


def varint(n: int, out: bytearray) -> None:
    while n >= 0x80:
        out.append((n & 0x7F) | 0x80)
        n >>= 7
    out.append(n)


def zigzag(n: int) -> int:
    return n << 1 if n >= 0 else ((-n) << 1) - 1


def read_addresses(pbf: pathlib.Path, nearest_town) -> list[tuple[str, str, str, str, int, int]]:
    south, west, north, east = BBOX
    seen: set[tuple[str, str, str, str]] = set()
    rows: list[tuple[str, str, str, str, int, int]] = []

    class Addresses(osmium.SimpleHandler):
        def node(self, n):
            tags = n.tags
            house = (tags.get("addr:housenumber") or "").strip()
            street = (tags.get("addr:street") or "").strip()
            if not house or not street or len(house) > MAX_HOUSE:
                return
            # A few OSM nodes carry several streets in one value ("A; B"); not a real street name.
            if len(street) > 60 or ";" in street:
                return
            if not n.location.valid():
                return
            lon, lat = n.location.lon, n.location.lat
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

    Addresses().apply_file(str(pbf))
    rows.sort(key=lambda r: (r[0], r[1], r[2], r[3]))
    return rows


def encode(rows: list[tuple[str, str, str, str, int, int]], today: str) -> tuple[bytes, dict]:
    streets: dict[str, int] = {}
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
            streets[street] = len(street_names)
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
        "note": "OSM node addresses in Victoria (addr:housenumber + addr:street), "
                "locality from addr:suburb/city/town or the nearest listed place, "
                "point rounded to 4 decimals (about 11 m).",
        "streets": street_names,
        "locs": loc_names,
        "starts": starts,
    }
    header = json.dumps(meta, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    return struct.pack("<I", len(header)) + header + bytes(body), meta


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
    rows = read_addresses(pbf, nearest_town_fn(TOWNS_IN))
    print(f"addresses: {len(rows)} unique rows read", file=sys.stderr)
    raw, meta = encode(rows, today)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with gzip.open(OUT, "wb", compresslevel=9) as g:
        g.write(raw)
    print(
        f"wrote {OUT} — {meta['count']} addresses, {len(meta['streets'])} streets, "
        f"{len(meta['locs'])} localities, {OUT.stat().st_size / 1e6:.1f} MB gz"
    )
    if tmpdir is not None:
        tmpdir.cleanup()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
