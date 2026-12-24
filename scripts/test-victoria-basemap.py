#!/usr/bin/env python3
"""Self-test reader for client/public/fixtures/victoria-basemap.pmtiles.

Checks the archive the way a PMTiles client reads it: header, columnar
directories (root and leaves), Hilbert tile ids, gzip tiles, MVT layer names and
the geometry command stream of every feature in the sampled tiles. Also walks
every tile in the archive to confirm each one gunzips and parses as an MVT tile.

    /tmp/ogvenv/bin/python scripts/test-victoria-basemap.py [path]
"""
from __future__ import annotations

import gzip
import importlib.util
import math
import os
import struct
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
DEFAULT_PATH = os.path.join(ROOT, "client", "public", "fixtures", "victoria-basemap.pmtiles")

spec = importlib.util.spec_from_file_location("basemap_build", os.path.join(HERE, "build-victoria-basemap.py"))
B = importlib.util.module_from_spec(spec)
spec.loader.exec_module(B)

HEADER_FMT = "<7sB8Q3Q6B4iBii"
HEADER_SIZE = 127
LAYERS = ["water", "parks", "urban", "rivers", "roads"]


# ---------------------------------------------------------------------------
# varints and protobuf
# ---------------------------------------------------------------------------

def read_varint(buf, pos):
    shift = 0
    val = 0
    while True:
        b = buf[pos]
        pos += 1
        val |= (b & 0x7F) << shift
        if b < 0x80:
            return val, pos
        shift += 7
        if shift > 70:
            raise ValueError("varint too long")


def svarint(v):
    return (v >> 1) ^ -(v & 1)


def pb_fields(buf):
    """Yields (field_number, wire_type, value) where value is int or bytes."""
    pos = 0
    end = len(buf)
    while pos < end:
        key, pos = read_varint(buf, pos)
        field = key >> 3
        wire = key & 7
        if wire == 0:
            val, pos = read_varint(buf, pos)
            yield field, wire, val
        elif wire == 2:
            ln, pos = read_varint(buf, pos)
            yield field, wire, buf[pos:pos + ln]
            pos += ln
        else:
            raise ValueError(f"unexpected wire type {wire}")
        if pos > end:
            raise ValueError("field runs past the end")


def read_packed_varints(buf):
    pos = 0
    out = []
    while pos < len(buf):
        v, pos = read_varint(buf, pos)
        out.append(v)
    return out


# ---------------------------------------------------------------------------
# PMTiles reading
# ---------------------------------------------------------------------------

def parse_header(data):
    if len(data) < HEADER_SIZE:
        raise ValueError("file shorter than a PMTiles header")
    vals = struct.unpack(HEADER_FMT, data[:HEADER_SIZE])
    keys = [
        "magic", "version",
        "root_off", "root_len", "meta_off", "meta_len", "leaf_off", "leaf_len", "tile_off", "tile_len",
        "addressed_tiles", "tile_entries", "tile_contents",
        "clustered", "internal_comp", "tile_comp", "tile_type", "min_zoom", "max_zoom",
        "min_lon", "min_lat", "max_lon", "max_lat", "center_zoom", "center_lon", "center_lat",
    ]
    h = dict(zip(keys, vals))
    h["min_lon"] /= 1e7
    h["min_lat"] /= 1e7
    h["max_lon"] /= 1e7
    h["max_lat"] /= 1e7
    h["center_lon"] /= 1e7
    h["center_lat"] /= 1e7
    return h


def parse_dir(buf):
    """Columnar PMTiles directory -> [(tile_id, run_length, offset, length)]."""
    pos = 0
    n, pos = read_varint(buf, pos)
    ids = []
    last = 0
    for _ in range(n):
        v, pos = read_varint(buf, pos)
        last += v
        ids.append(last)
    runs = []
    for _ in range(n):
        v, pos = read_varint(buf, pos)
        runs.append(v)
    lens = []
    for _ in range(n):
        v, pos = read_varint(buf, pos)
        lens.append(v)
    offs = []
    for i in range(n):
        v, pos = read_varint(buf, pos)
        if v == 0 and i > 0:
            offs.append(offs[i - 1] + lens[i - 1])
        else:
            offs.append(v - 1)
    # A directory made by this builder uses explicit offsets (never 0), so the
    # implicit "continue after the previous entry" form must not appear.
    return list(zip(ids, runs, offs, lens)), pos


class Archive:
    def __init__(self, data):
        self.data = data
        self.header = parse_header(data)
        h = self.header
        self.root, consumed = parse_dir(data[h["root_off"]:h["root_off"] + h["root_len"]])
        self.root_consumed = consumed
        self.leaf_uses = 0

    def find(self, z, x, y):
        tid = B.zxy_to_tileid(z, x, y)
        entries = self.root
        for _depth in range(4):
            hit = None
            lo, hi = 0, len(entries) - 1
            while lo <= hi:
                mid = (lo + hi) // 2
                if entries[mid][0] <= tid:
                    hit = entries[mid]
                    lo = mid + 1
                else:
                    hi = mid - 1
            if hit is None:
                return None
            e_tid, run, off, ln = hit
            if run > 0:
                if tid < e_tid + run:
                    return off, ln
                return None
            # Leaf directory: offset is in the leaf section.
            h = self.header
            leaf = self.data[h["leaf_off"] + off: h["leaf_off"] + off + ln]
            entries, _ = parse_dir(leaf)
            self.leaf_uses += 1
        raise ValueError("directory nesting too deep")

    def tile_gz(self, z, x, y):
        span = self.find(z, x, y)
        if span is None:
            return None
        off, ln = span
        h = self.header
        start = h["tile_off"] + off
        return self.data[start:start + ln]

    def all_entries(self):
        """Every leaf tile entry, with leaf directories expanded."""
        out = []
        for tid, run, off, ln in self.root:
            if run > 0:
                out.append((tid, run, off, ln))
            else:
                h = self.header
                leaf = self.data[h["leaf_off"] + off: h["leaf_off"] + off + ln]
                entries, _ = parse_dir(leaf)
                out.extend(entries)
        return out


# ---------------------------------------------------------------------------
# MVT decoding
# ---------------------------------------------------------------------------

def decode_mvt(tile):
    """Returns {layer: {'features': [...], 'keys': [...], 'values': [...], 'extent': int}}."""
    layers = {}
    for field, wire, val in pb_fields(tile):
        if field != 3 or wire != 2:
            continue
        name = None
        extent = 4096
        version = None
        keys = []
        values = []
        feats = []
        for f2, w2, v2 in pb_fields(val):
            if f2 == 1 and w2 == 2:
                name = v2.decode("utf-8")
            elif f2 == 2 and w2 == 2:
                feats.append(v2)
            elif f2 == 3 and w2 == 2:
                keys.append(v2.decode("utf-8"))
            elif f2 == 4 and w2 == 2:
                for f3, w3, v3 in pb_fields(v2):
                    if f3 == 1 and w3 == 2:
                        values.append(v3.decode("utf-8"))
            elif f2 == 5 and w2 == 0:
                extent = v2
            elif f2 == 15 and w2 == 0:
                version = v2
        features = []
        for fb in feats:
            ftype = None
            tags = []
            geom = b""
            for f2, w2, v2 in pb_fields(fb):
                if f2 == 2 and w2 == 2:
                    tags = read_packed_varints(v2)
                elif f2 == 3 and w2 == 0:
                    ftype = v2
                elif f2 == 4 and w2 == 2:
                    geom = v2
            props = {}
            for i in range(0, len(tags) - 1, 2):
                props[keys[tags[i]]] = values[tags[i + 1]]
            paths, closes, signed = decode_geometry(geom)
            features.append({"type": ftype, "props": props, "paths": paths, "closes": closes, "areas": signed})
        layers[name] = {"features": features, "keys": keys, "values": values, "extent": extent, "version": version}
    return layers


def decode_geometry(buf):
    """Decodes and validates the command stream. Returns (paths, closes, ring areas)."""
    ints = read_packed_varints(buf)
    i = 0
    x = y = 0
    paths = []
    closes = 0
    areas = []
    cur = None
    while i < len(ints):
        cmd = ints[i] & 7
        count = ints[i] >> 3
        i += 1
        if cmd == 1:  # MoveTo
            if count != 1:
                raise ValueError(f"MoveTo count {count}")
            if i + 1 >= len(ints):
                raise ValueError("MoveTo without parameters")
            x += svarint(ints[i])
            y += svarint(ints[i + 1])
            i += 2
            cur = [(x, y)]
            paths.append(cur)
        elif cmd == 2:  # LineTo
            if cur is None:
                raise ValueError("LineTo before MoveTo")
            if i + 2 * count > len(ints):
                raise ValueError("LineTo runs past geometry")
            for _ in range(count):
                x += svarint(ints[i])
                y += svarint(ints[i + 1])
                i += 2
                cur.append((x, y))
        elif cmd == 7:  # ClosePath
            if count != 1:
                raise ValueError(f"ClosePath count {count}")
            if cur is None or len(cur) < 3:
                raise ValueError("ClosePath on a short ring")
            closes += 1
            area = 0
            p1x, p1y = cur[-1]
            for p2x, p2y in cur:
                area += p1x * p2y - p2x * p1y
                p1x, p1y = p2x, p2y
            areas.append(area)
            cur = None
        else:
            raise ValueError(f"unknown geometry command {cmd}")
    return paths, closes, areas


def tile_xy(lng, lat, z):
    n = 1 << z
    x = int((lng + 180.0) / 360.0 * n)
    r = math.radians(lat)
    y = int((1.0 - math.log(math.tan(r) + 1.0 / math.cos(r)) / math.pi) / 2.0 * n)
    return x, y


def main(argv=None):
    path = (argv or sys.argv[1:] or [DEFAULT_PATH])[0]
    data = open(path, "rb").read()
    print(f"file: {path} ({len(data)} bytes, {len(data) / 1048576:.2f} MB)")
    arc = Archive(data)
    h = arc.header
    print("header:", {k: h[k] for k in (
        "magic", "version", "root_len", "leaf_len", "meta_len", "tile_len", "addressed_tiles",
        "tile_entries", "tile_contents", "clustered", "internal_comp", "tile_comp", "tile_type",
        "min_zoom", "max_zoom", "min_lon", "min_lat", "max_lon", "max_lat", "center_zoom", "center_lon", "center_lat")})
    errors = []

    def check(cond, msg):
        if not cond:
            errors.append(msg)
            print("FAIL:", msg)
        return cond

    check(h["magic"] == b"PMTiles", "magic")
    check(h["version"] == 3, "version 3")
    check(h["clustered"] == 1, "clustered flag")
    check(h["internal_comp"] == 1, "internal compression none")
    check(h["tile_comp"] == 2, "tile compression gzip")
    check(h["tile_type"] == 1, "tile type MVT")
    check(h["min_zoom"] == 0 and h["max_zoom"] == 12, "zoom range 0..12")
    check(h["root_len"] <= 16384, f"root dir {h['root_len']} <= 16384")
    check(h["meta_off"] == h["root_off"] + h["root_len"], "metadata follows root")
    check(h["leaf_off"] == h["meta_off"] + h["meta_len"], "leaves follow metadata")
    check(h["tile_off"] == h["leaf_off"] + h["leaf_len"], "tile data follows leaves")
    check(h["tile_off"] + h["tile_len"] == len(data), "tile data ends at EOF")
    print(f"metadata: {data[h['meta_off']:h['meta_off'] + h['meta_len']].decode('utf-8')}")
    # Directory validity: sorted tile ids, run lengths, offsets inside tile data.
    entries = arc.all_entries()
    prev = -1
    sorted_ok = True
    bounds_ok = True
    for tid, run, off, ln in entries:
        if tid <= prev:
            sorted_ok = False
        prev = tid
        if run < 1 or off + ln > h["tile_len"] or ln <= 0:
            bounds_ok = False
    check(sorted_ok, "directory tile ids strictly increasing")
    check(bounds_ok, "directory entries inside tile data")
    check(len(entries) == h["tile_entries"], f"entry count {len(entries)} == header {h['tile_entries']}")
    zcount = {}
    for tid, run, off, ln in entries:
        z, _, _ = B.tileid_to_zxy(tid)
        zcount[z] = zcount.get(z, 0) + 1
        # tile id must round-trip through the forward mapping
        zz, xx, yy = B.tileid_to_zxy(tid)
        if B.zxy_to_tileid(zz, xx, yy) != tid:
            check(False, f"tile id {tid} does not round-trip")
            break
    print("tiles per zoom:", dict(sorted(zcount.items())))

    # Walk every tile: gunzip + MVT parse, count layers and check layer names.
    layer_totals = {name: 0 for name in LAYERS}
    other_layers = set()
    bad_tiles = 0
    max_tile_gz = 0
    for idx, (tid, run, off, ln) in enumerate(entries):
        gz = data[h["tile_off"] + off: h["tile_off"] + off + ln]
        if len(gz) > max_tile_gz:
            max_tile_gz = len(gz)
        try:
            raw = gzip.decompress(gz)
            layers = decode_mvt(raw)
        except Exception as exc:  # noqa: BLE001
            bad_tiles += 1
            if bad_tiles <= 5:
                print("  bad tile", B.tileid_to_zxy(tid), exc)
            continue
        zz, _xx, _yy = B.tileid_to_zxy(tid)
        for name, layer in layers.items():
            if name not in layer_totals:
                other_layers.add(name)
            else:
                layer_totals[name] += len(layer["features"])
            if zz >= 11 and name != "roads":
                if zz >= 11:
                    check(False, f"tile at zoom {zz} carries {name}")
            if name == "roads":
                for f in layer["features"]:
                    if zz < 12 and f["props"].get("class") == "residential":
                        check(False, f"residential road in zoom {zz} tile")
                        break
    check(bad_tiles == 0, f"all {len(entries)} tiles gunzip and decode as MVT ({bad_tiles} bad)")
    check(not other_layers, f"only the five known layers (found {sorted(other_layers)})")
    check(all(v > 0 for v in layer_totals.values()), f"every layer has features: {layer_totals}")
    print(f"all tiles: max gzip tile {max_tile_gz} bytes; feature totals {layer_totals}")

    # Sample tiles.
    samples = [
        ("z6 Melbourne (144.97, -37.82)", 6, 144.97, -37.82),
        ("z10 Port Phillip Bay (144.90, -38.10)", 10, 144.90, -38.10),
        ("z10 Melbourne CBD (144.963, -37.814)", 10, 144.963, -37.814),
        ("z10 Otways forest (143.70, -38.65)", 10, 143.70, -38.65),
        ("z11 Melbourne CBD (144.963, -37.814)", 11, 144.963, -37.814),
        ("z12 Melbourne CBD (144.963, -37.814)", 12, 144.963, -37.814),
        ("z12 Bendigo (144.279, -36.758)", 12, 144.279, -36.758),
        ("z12 Geelong (144.357, -38.149)", 12, 144.357, -38.149),
        ("z12 Mildura (142.162, -34.185)", 12, 142.162, -34.185),
    ]
    print("\nsampled tiles:")
    sample_layers = {}
    for label, z, lng, lat in samples:
        x, y = tile_xy(lng, lat, z)
        gz = arc.tile_gz(z, x, y)
        if gz is None:
            print(f"  {label}: tile {z}/{x}/{y} MISSING")
            check(False, f"{label}: tile missing")
            continue
        try:
            layers = decode_mvt(gzip.decompress(gz))
        except Exception as exc:  # noqa: BLE001
            check(False, f"{label}: decode failed {exc}")
            continue
        sample_layers[label] = layers
        info = {}
        for name, layer in layers.items():
            classes = sorted({f["props"].get("class") for f in layer["features"] if f["type"] == 2 and f["props"].get("class")})
            info[name] = {"features": len(layer["features"]), "classes": classes if classes else None}
            # Geometry checks per feature.
            for f in layer["features"]:
                if f["type"] == 3:
                    if f["closes"] < 1 or any(a == 0 for a in f["areas"]):
                        check(False, f"{label} {name}: degenerate polygon ring")
                    if len(f["areas"]) > 0 and f["areas"][0] <= 0:
                        check(False, f"{label} {name}: exterior ring not positive ({f['areas'][0]})")
                elif f["type"] == 2:
                    if not f["paths"] or any(len(p) < 2 for p in f["paths"]):
                        check(False, f"{label} {name}: bad line path")
                elif f["type"] != 1:
                    check(False, f"{label} {name}: bad feature type {f['type']}")
        print(f"  {label}: {z}/{x}/{y}, gzip {len(gz)} B -> {info}")

    # Layer expectations.
    def has(label, layer):
        return label in sample_layers and layer in sample_layers[label]

    bay = "z10 Port Phillip Bay (144.90, -38.10)"
    check(has(bay, "water"), "bay tile has water")
    if has(bay, "water"):
        big = max(len(f["paths"]) for f in sample_layers[bay]["water"]["features"])
        print(f"  bay water features: {len(sample_layers[bay]['water']['features'])}, paths {big}")
    cbd12 = "z12 Melbourne CBD (144.963, -37.814)"
    if has(cbd12, "roads"):
        classes = {f["props"].get("class") for f in sample_layers[cbd12]["roads"]["features"]}
        print("  CBD z12 road classes:", sorted(classes))
        check("residential" in classes, "CBD z12 roads include residential")
        check(set(sample_layers[cbd12].keys()) == {"roads"}, "z12 tiles contain only the roads layer")
    bendigo = "z12 Bendigo (144.279, -36.758)"
    if has(bendigo, "roads"):
        classes = {f["props"].get("class") for f in sample_layers[bendigo]["roads"]["features"]}
        print("  Bendigo z12 road classes:", sorted(classes))
        check("residential" in classes, "Bendigo z12 roads include residential")
    mel6 = "z6 Melbourne (144.97, -37.82)"
    check(has(mel6, "roads"), "z6 Melbourne tile has roads")
    check(has(mel6, "water"), "z6 Melbourne tile has water (bay / lakes)")
    otways = "z10 Otways forest (143.70, -38.65)"
    check(has(otways, "parks"), "Otways z10 tile has parks")
    mel10 = "z10 Melbourne CBD (144.963, -37.814)"
    check(has(mel10, "urban"), "z10 Melbourne tile has urban")
    check(has(mel10, "roads"), "z10 Melbourne tile has roads")
    # Zoom 11-12 tiles never carry base layers: the page overzooms the base source (maxzoom 10)
    # and fetches a roads source (maxzoom 12) for the local streets.
    for label, z, lng, lat in samples:
        if z >= 11 and label in sample_layers:
            names = set(sample_layers[label].keys())
            check(names == {"roads"}, f"{label} has only roads ({sorted(names)})")
    # Leaf directories must actually be used or the file tiny; report which.
    print(f"\nleaf lookups during samples: {arc.leaf_uses}; leaves bytes: {h['leaf_len']}")
    print("\nRESULT:", "PASS" if not errors else f"FAIL ({len(errors)} errors)")
    return 0 if not errors else 1


if __name__ == "__main__":
    sys.exit(main())
