#!/usr/bin/env python3
"""Build a Koro Maps region pack from an OpenStreetMap extract.

A pack is a directory the iPhone app imports (Settings -> Region packs):

    <id>/
      pack.json          manifest with bounds and SHA-256 checksums
      tiles.tar          Valhalla routing tiles
      basemap.pmtiles    MapLibre vector basemap
      style.json         MapLibre style with the {{BASEMAP}} token
      places.json        street-name index for search

The work is split between the tools in deploy/pack/Dockerfile: osmium-tool
turns the extract into GeoJSON, tippecanoe builds the basemap, Valhalla
builds and extracts the routing tiles, and this script writes places.json,
style.json and pack.json and hashes every file. Run it through
scripts/build-region-pack.sh so it runs inside that image.

    build_pack.py --pbf extract.osm.pbf --id au-vic --name Victoria --out /out
    build_pack.py --self-test

Standard library only. `--self-test` checks the parts that need no external
tools (bounds parsing, place index, style, manifest, checksums) and exits
non-zero on the first failure.
"""

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path

TILES = "tiles.tar"
BASEMAP = "basemap.pmtiles"
STYLE = "style.json"
PLACES = "places.json"
LAYER = "osm"
ATTRIBUTION = "\u00a9 OpenStreetMap contributors"
LICENCE = "ODbL-1.0"
PACK_ID = re.compile(r"[a-z0-9][a-z0-9-]*")


# --- place index -----------------------------------------------------------

def places_from_geojsonseq(lines, attribution=ATTRIBUTION, licence=LICENCE):
    """Street rows from an osmium-exported GeoJSON Sequence, one per name.

    The same rule as scripts/make-place-index.py: named ways only, taken at
    the midpoint (where the map labels them), one row per name, sorted by
    name. Only LineStrings with a `highway` tag count as a street, so parks
    and rivers with a name do not turn up in search.
    """
    seen = {}
    for line in lines:
        line = line.strip()
        if not line:
            continue
        try:
            feature = json.loads(line)
        except ValueError:
            continue
        props = feature.get("properties") or {}
        name = props.get("name")
        highway = props.get("highway")
        if not name or not isinstance(name, str) or not highway or not isinstance(highway, str):
            continue
        if name in seen:
            continue
        geometry = feature.get("geometry") or {}
        if geometry.get("type") != "LineString":
            continue
        coordinates = geometry.get("coordinates") or []
        if not coordinates:
            continue
        midpoint = coordinates[len(coordinates) // 2]
        if not isinstance(midpoint, list) or len(midpoint) < 2:
            continue
        seen[name] = {
            "id": str(feature.get("id") or props.get("id") or name),
            "name": name,
            "kind": highway,
            "latitude": round(float(midpoint[1]), 7),
            "longitude": round(float(midpoint[0]), 7),
        }
    return {
        "places": [seen[name] for name in sorted(seen)],
        "attribution": attribution,
        "licence": licence,
    }


def places_document(path):
    with open(path, "r", encoding="utf-8") as handle:
        return places_from_geojsonseq(handle)


# --- map style -------------------------------------------------------------

def _any(prop, values):
    return ["match", ["get", prop], values, True, False]


def _road_filter(values):
    return ["match", ["get", "highway"], values, True, False]


def _width(base, casing=0.0):
    return ["interpolate", ["linear"], ["zoom"], 10, round(base * 0.45 + casing, 2), 16, round(base + casing, 2)]


# id, highway values, fill colour, casing colour (None = no casing), line
# width at zoom 16. Colours are the daylight palette of the web client
# (client/src/map/style.ts), so the two maps read the same.
ROAD_CLASSES = [
    ("path", ["footway", "path", "cycleway", "steps", "bridleway", "track", "pedestrian"],
     "#2E8B57", None, 1.2),
    ("local", ["residential", "unclassified", "living_street", "service", "road"],
     "#FFFFFF", "#D2CAB9", 2.6),
    ("secondary", ["secondary", "secondary_link", "tertiary", "tertiary_link"],
     "#FFFFFF", "#D2CAB9", 4.0),
    ("primary", ["trunk", "trunk_link", "primary", "primary_link"],
     "#FFE08A", "#DDBB62", 5.5),
    ("motorway", ["motorway", "motorway_link"],
     "#FFC65C", "#DFA23C", 7.0),
]


def style_document():
    """The MapLibre style MapLibre Native loads from the pack.

    The basemap URL is the literal token `{{BASEMAP}}`; the app replaces it
    with the file URL on the phone (PackStyle.swift). No text layers: labels
    would need font glyph files, and a pack has none yet.
    """
    layers = [
        {"id": "background", "type": "background", "paint": {"background-color": "#F2EFE7"}},
        {
            "id": "park", "type": "fill", "source": "basemap", "source-layer": LAYER,
            "filter": ["any",
                       _any("leisure", ["park", "garden", "nature_reserve", "pitch"]),
                       _any("landuse", ["forest", "grass", "meadow", "recreation_ground"]),
                       ["==", ["get", "natural"], "wood"]],
            "paint": {"fill-color": "#CFE3C2"},
        },
        {
            "id": "water", "type": "fill", "source": "basemap", "source-layer": LAYER,
            "filter": ["any",
                       _any("natural", ["water", "wetland"]),
                       _any("landuse", ["reservoir", "basin"]),
                       ["==", ["get", "waterway"], "riverbank"]],
            "paint": {"fill-color": "#BBD9F2"},
        },
        {
            "id": "waterway", "type": "line", "source": "basemap", "source-layer": LAYER,
            "filter": _any("waterway", ["river", "canal", "stream", "drain"]),
            "paint": {"line-color": "#BBD9F2",
                      "line-width": ["interpolate", ["linear"], ["zoom"], 10, 0.6, 16, 3.0]},
        },
        {
            "id": "building", "type": "fill", "source": "basemap", "source-layer": LAYER,
            "minzoom": 14, "filter": ["has", "building"],
            "paint": {"fill-color": "#E4DFD3"},
        },
    ]
    for name, values, fill, casing, width in ROAD_CLASSES:
        layout = {"line-cap": "round", "line-join": "round"}
        if name == "path":
            minimum = {"minzoom": 13}
        else:
            minimum = {}
        if casing:
            layers.append({
                "id": f"road-{name}-casing", "type": "line", "source": "basemap",
                "source-layer": LAYER, "filter": _road_filter(values), **minimum,
                "layout": layout,
                "paint": {"line-color": casing, "line-width": _width(width, 1.6)},
            })
        layers.append({
            "id": f"road-{name}", "type": "line", "source": "basemap",
            "source-layer": LAYER, "filter": _road_filter(values), **minimum,
            "layout": layout,
            "paint": {"line-color": fill, "line-width": _width(width)},
        })
    return {
        "version": 8,
        "name": "michi-basemap",
        "sources": {
            "basemap": {
                "type": "vector",
                "url": "{{BASEMAP}}",
                "attribution": ATTRIBUTION,
            }
        },
        "layers": layers,
    }


# --- manifest and checksums ------------------------------------------------

def sha256_hex(path):
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        while True:
            chunk = handle.read(1 << 20)
            if not chunk:
                break
            digest.update(chunk)
    return digest.hexdigest()


def manifest_document(pack_id, name, bounds, built_at, checksums):
    return {
        "id": pack_id,
        "name": name,
        "builtAt": built_at,
        "bounds": bounds,
        "tiles": TILES,
        "basemap": BASEMAP,
        "style": STYLE,
        "places": PLACES,
        "sha256": checksums,
    }


def write_json(path, document):
    path.write_text(json.dumps(document, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def bounds_from_fileinfo(text):
    """[west, south, east, north] from `osmium fileinfo -e -g data.bbox`."""
    match = re.search(r"data\.bbox\s*\(([^)]+)\)", text)
    if not match:
        raise ValueError("osmium fileinfo printed no data.bbox")
    parts = [float(part.strip()) for part in match.group(1).split(",")]
    if len(parts) != 4:
        raise ValueError(f"data.bbox has {len(parts)} numbers, expected 4")
    west, south, east, north = parts
    if not (-180 <= west < east <= 180 and -90 <= south < north <= 90):
        raise ValueError(f"data.bbox is not a valid box: {parts}")
    return [round(west, 6), round(south, 6), round(east, 6), round(north, 6)]


# --- running the tools -----------------------------------------------------

def run(command, cwd=None, stdout=None):
    print("+ " + " ".join(str(part) for part in command), flush=True)
    try:
        subprocess.run(
            [str(part) for part in command],
            cwd=None if cwd is None else str(cwd),
            stdout=stdout,
            check=True,
        )
    except subprocess.CalledProcessError as error:
        raise SystemExit(f"FAILED: {command[0]} exited with status {error.returncode}")


def need_tools(names):
    missing = [name for name in names if shutil.which(name) is None]
    if missing:
        raise SystemExit(
            "FAILED: missing tools: " + ", ".join(missing) + "\n"
            "Run the builder through scripts/build-region-pack.sh so it runs inside "
            "the image in deploy/pack/Dockerfile."
        )


def human(nbytes):
    value = float(nbytes)
    for unit in ("B", "KB", "MB", "GB"):
        if value < 1024 or unit == "GB":
            return f"{value:.1f} {unit}" if unit != "B" else f"{int(value)} B"
        value /= 1024
    return f"{value:.1f} GB"


def build(args):
    pack_id = args.id
    if not PACK_ID.fullmatch(pack_id):
        raise SystemExit("FAILED: --id must be lower-case letters, digits and hyphens, e.g. au-vic")
    name = args.name.strip()
    if not name:
        raise SystemExit("FAILED: --name must not be empty")
    if not 0 <= args.max_zoom <= 16:
        raise SystemExit("FAILED: --max-zoom must be between 0 and 16")
    pbf = Path(args.pbf)
    if not pbf.is_file():
        raise SystemExit(f"FAILED: no such extract: {pbf}")

    out = Path(args.out) / pack_id
    out.mkdir(parents=True, exist_ok=True)
    # An old manifest must not vouch for files this run is about to replace.
    (out / "pack.json").unlink(missing_ok=True)

    need_tools([
        "osmium", "tippecanoe",
        "valhalla_build_config", "valhalla_build_timezones", "valhalla_build_admins",
        "valhalla_build_tiles", "valhalla_build_extract",
    ])

    with tempfile.TemporaryDirectory(prefix=f"michi-pack-{pack_id}-") as tmp:
        work = Path(tmp)

        # 1. Bounds for pack.json: the extract's own data bounding box.
        print("== bounds", flush=True)
        info = subprocess.run(
            ["osmium", "fileinfo", "-e", "-g", "data.bbox", str(pbf)],
            check=True, capture_output=True, text=True,
        )
        bounds = bounds_from_fileinfo(info.stdout)
        print(f"bounds: {bounds}", flush=True)

        # 2. One GeoJSON pass feeds both the basemap and the place index.
        #    Points are left out: the style has no POI or label layers.
        print("== export OSM to GeoJSON", flush=True)
        features = work / "features.geojsonseq"
        run([
            "osmium", "export", "-f", "geojsonseq", "--add-unique-id=type_id",
            "--geometry-types=linestring,polygon", "-o", features, pbf,
        ])

        # 3. Search index: named streets with a highway tag.
        print("== places.json", flush=True)
        places = places_document(features)
        if not places["places"]:
            raise SystemExit("FAILED: the extract has no named streets with a highway tag, so search would be empty")
        write_json(out / PLACES, places)
        print(f"places: {len(places['places'])} street names", flush=True)

        # 4. Style and basemap.
        print("== style.json", flush=True)
        write_json(out / STYLE, style_document())
        print("== basemap.pmtiles", flush=True)
        run([
            "tippecanoe", "-o", out / BASEMAP, "-l", LAYER,
            "-Z0", f"-z{args.max_zoom}", "--no-tile-compression",
            "--drop-densest-as-needed", "--force", features,
        ])

        # 5. Valhalla routing tiles. Timezone data is downloaded from
        #    timezone-boundary-builder by valhalla_build_timezones itself, so
        #    the build host needs network once; the pack never does.
        print("== Valhalla routing tiles", flush=True)
        tiles = work / "tiles"
        tiles.mkdir()
        admins = tiles / "admins.sqlite"
        timezones = tiles / "timezones.sqlite"
        config = work / "valhalla.json"
        with open(config, "w", encoding="utf-8") as handle:
            run([
                "valhalla_build_config",
                "--mjolnir-tile-dir", tiles,
                "--mjolnir-tile-extract", out / TILES,
                "--mjolnir-admin", admins,
                "--mjolnir-timezone", timezones,
                "--mjolnir-concurrency", str(os.cpu_count() or 2),
            ], stdout=handle)

        tzwork = work / "tz"
        tzwork.mkdir()
        with open(timezones, "wb") as handle:
            run(["valhalla_build_timezones"], cwd=tzwork, stdout=handle)

        run(["valhalla_build_admins", "-c", config, pbf], cwd=work)
        run(["valhalla_build_tiles", "-c", config, pbf], cwd=work)
        run(["valhalla_build_extract", "-c", config, "-v"], cwd=work)

        # 6. Manifest last: a directory without pack.json is ignored by the
        #    app, so a failed build never looks like an installed pack.
        print("== pack.json", flush=True)
        for filename in (TILES, BASEMAP, STYLE, PLACES):
            path = out / filename
            if not path.is_file() or path.stat().st_size == 0:
                raise SystemExit(f"FAILED: {filename} was not written")
        checksums = {filename: sha256_hex(out / filename) for filename in (TILES, BASEMAP, STYLE, PLACES)}
        built_at = args.built_at or datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        write_json(out / "pack.json", manifest_document(pack_id, name, bounds, built_at, checksums))

    sizes = {filename: (out / filename).stat().st_size for filename in (TILES, BASEMAP, STYLE, PLACES)}
    print(f"ok: pack written to {out}", flush=True)
    for filename, size in sizes.items():
        print(f"  {filename}: {human(size)}", flush=True)
    print(f"  places: {len(places['places'])} street names", flush=True)


# --- self-test -------------------------------------------------------------

def self_test():
    failures = []

    def check(label, condition):
        if condition:
            print(f"ok: {label}")
        else:
            failures.append(label)
            print(f"FAIL: {label}")

    # Bounds parsing, including a newline between the key and the box.
    text = "header.boxes\n\ndata.bbox\n  (144.93,-37.98,145.18,-37.74)\n\ndata.count.nodes\n  1\n"
    check("bounds parse to west, south, east, north", bounds_from_fileinfo(text) == [144.93, -37.98, 145.18, -37.74])
    for bad in ("nothing here", "data.bbox (145,-37,144,-38)", "data.bbox (144,-38,145)"):
        try:
            bounds_from_fileinfo(bad)
            check(f"bad bounds rejected: {bad!r}", False)
        except ValueError:
            check(f"bad bounds rejected: {bad!r}", True)

    # Place index: named streets only, midpoint, one per name, sorted.
    street_a = {"id": "way/1", "properties": {"name": "Zebra Street", "highway": "residential"},
                "geometry": {"type": "LineString", "coordinates": [[144.0, -37.0], [145.0, -38.0], [146.0, -37.5]]}}
    street_b = {"id": "way/2", "properties": {"name": "Alpha Road", "highway": "primary"},
                "geometry": {"type": "LineString", "coordinates": [[144.5, -37.5], [145.5, -37.6]]}}
    duplicate = {"id": "way/3", "properties": {"name": "Alpha Road", "highway": "primary"},
                 "geometry": {"type": "LineString", "coordinates": [[144.1, -37.1], [144.2, -37.2]]}}
    park = {"id": "way/4", "properties": {"name": "Alpha Road Reserve", "leisure": "park"},
            "geometry": {"type": "Polygon", "coordinates": [[[144.0, -37.0], [144.1, -37.0], [144.1, -37.1], [144.0, -37.0]]]}}
    unnamed = {"id": "way/5", "properties": {"highway": "service"},
               "geometry": {"type": "LineString", "coordinates": [[144.0, -37.0], [144.1, -37.1]]}}
    lines = [json.dumps(item) for item in (street_a, street_b, duplicate, park, unnamed)] + ["", "not json"]
    document = places_from_geojsonseq(lines)
    rows = document["places"]
    check("places: one row per named street", [row["name"] for row in rows] == ["Alpha Road", "Zebra Street"])
    check("places: midpoint of the way", rows[1]["latitude"] == -38.0 and rows[1]["longitude"] == 145.0)
    check("places: highway tag becomes kind", rows[1]["kind"] == "residential" and rows[0]["kind"] == "primary")
    check("places: id kept from the feature", rows[0]["id"] == "way/2")
    check("places: attribution and licence present", document["licence"] == "ODbL-1.0" and "OpenStreetMap" in document["attribution"])

    # Style: the token, the layer name, and every layer tied to the source.
    style = style_document()
    check("style: version 8", style["version"] == 8)
    check("style: basemap source uses the token", style["sources"]["basemap"]["url"] == "{{BASEMAP}}")
    check("style: basemap is a vector source", style["sources"]["basemap"]["type"] == "vector")
    check("style: layers exist", len(style["layers"]) > 5)
    layered = [layer for layer in style["layers"] if layer["type"] != "background"]
    check(
        "style: every non-background layer reads the osm layer of basemap",
        all(layer["source"] == "basemap" and layer["source-layer"] == LAYER for layer in layered),
    )
    check("style: no layer needs glyphs", not any("glyphs" in layer or "text-field" in layer for layer in style["layers"]))
    check("style: round-trips as JSON", json.loads(json.dumps(style)) == style)
    local = next(layer for layer in style["layers"] if layer["id"] == "road-local")
    check(
        "style: suburban streets, including residential, are drawn as local roads",
        {"residential", "unclassified", "living_street"} <= set(local["filter"][2]),
    )

    # Manifest shape: the keys ios/KoroMaps/Packs/PackStore.swift decodes.
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        for filename in (TILES, BASEMAP, STYLE, PLACES):
            (root / filename).write_bytes(b"test " + filename.encode())
        checksums = {filename: sha256_hex(root / filename) for filename in (TILES, BASEMAP, STYLE, PLACES)}
        expected = hashlib.sha256(b"test tiles.tar").hexdigest()
        check("checksums: SHA-256 matches hashlib", checksums[TILES] == expected)
        manifest = manifest_document("au-vic", "Victoria", [140.96, -39.16, 149.98, -33.98],
                                     "2026-12-23T00:00:00Z", checksums)
        required = {"id", "name", "builtAt", "bounds", "tiles", "basemap", "style", "places", "sha256"}
        check("manifest: all fields the app requires", required <= set(manifest))
        check("manifest: bounds are west, south, east, north", len(manifest["bounds"]) == 4)
        check("manifest: sha256 covers every file", set(manifest["sha256"]) == {TILES, BASEMAP, STYLE, PLACES})
        check("manifest: files are the bare names listed in the manifest",
              manifest["tiles"] == TILES and manifest["basemap"] == BASEMAP
              and manifest["style"] == STYLE and manifest["places"] == PLACES)
        check("manifest: pack id is filesystem safe", PACK_ID.fullmatch("au-vic") is not None
              and PACK_ID.fullmatch("au-vic/../x") is None and PACK_ID.fullmatch("Au Vic") is None)

    if failures:
        print(f"FAILED: {len(failures)} check(s) failed")
        return 1
    print("ok: all self-test checks passed")
    return 0


# --- entry point -----------------------------------------------------------

def main(argv):
    parser = argparse.ArgumentParser(description="Build a Koro Maps region pack from an OSM extract.")
    parser.add_argument("--pbf", help="OpenStreetMap .osm.pbf extract")
    parser.add_argument("--id", help="pack id, lower-case letters, digits and hyphens (e.g. au-vic)")
    parser.add_argument("--name", help="pack name shown in the app (e.g. Victoria)")
    parser.add_argument("--out", help="directory the pack folder <id> is written into")
    parser.add_argument("--max-zoom", type=int, default=14, help="highest zoom of the basemap (default 14)")
    parser.add_argument("--built-at", help="build time to record, ISO-8601 UTC (default now)")
    parser.add_argument("--self-test", action="store_true", help="check the built-in rules and exit")
    args = parser.parse_args(argv)

    if args.self_test:
        return self_test()
    if not (args.pbf and args.id and args.name and args.out):
        parser.error("--pbf, --id, --name and --out are required")
    try:
        build(args)
    except SystemExit as error:
        if isinstance(error.code, str):
            print(error.code, file=sys.stderr)
            return 1
        raise
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
