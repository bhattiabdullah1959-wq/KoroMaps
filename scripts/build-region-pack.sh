#!/usr/bin/env bash
# Build a Koro Maps region pack (Valhalla routing tiles, MapLibre basemap, street
# search index) from an OpenStreetMap extract, inside Docker.
#
#   scripts/build-region-pack.sh --pbf data/victoria-latest.osm.pbf \
#       --id au-vic --name Victoria --out out/packs
#
# The pack lands in <out>/<id>/. Import that folder on the phone:
# Settings -> Region packs -> Import a pack folder.
#
# Needs Docker and disk room for the extract, the GeoJSON export and the pack
# (allow roughly 10x the .osm.pbf). Needs network once, for the timezone data
# Valhalla downloads while building. The image is built on first use.
set -euo pipefail

usage() {
  echo "usage: $0 --pbf FILE.osm.pbf --id au-vic --name Victoria --out DIR [--max-zoom 14] [--image TAG]"
}

image="${MICHI_PACK_IMAGE:-michi-pack-builder:3.9.3-2.79.0}"
tippecanoe_version="${TIPPECANOE_VERSION:-2.79.0}"
pbf="" id="" name="" out="" max_zoom=14
while [ $# -gt 0 ]; do
  case "$1" in
    --pbf) pbf="${2:?--pbf needs a file}"; shift 2 ;;
    --id) id="${2:?--id needs a value}"; shift 2 ;;
    --name) name="${2:?--name needs a value}"; shift 2 ;;
    --out) out="${2:?--out needs a directory}"; shift 2 ;;
    --max-zoom) max_zoom="${2:?--max-zoom needs a number}"; shift 2 ;;
    --image) image="${2:?--image needs a tag}"; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "unknown option: $1" >&2; usage >&2; exit 2 ;;
  esac
done
if [ -z "$pbf" ] || [ -z "$id" ] || [ -z "$name" ] || [ -z "$out" ]; then
  usage >&2
  exit 2
fi
[ -f "$pbf" ] || { echo "no such extract: $pbf" >&2; exit 1; }
command -v docker >/dev/null || {
  echo "docker is needed to build a pack; the image is defined in deploy/pack/Dockerfile" >&2
  exit 1
}

root="$(cd "$(dirname "$0")/.." && pwd)"
pbf_abs="$(cd "$(dirname "$pbf")" && pwd)/$(basename "$pbf")"
mkdir -p "$out"
out_abs="$(cd "$out" && pwd)"

docker build -t "$image" --build-arg "TIPPECANOE_VERSION=$tippecanoe_version" "$root/deploy/pack"

docker run --rm \
  -v "$pbf_abs:/input/extract.osm.pbf:ro" \
  -v "$out_abs:/out" \
  "$image" \
  --pbf /input/extract.osm.pbf --id "$id" --name "$name" --out /out --max-zoom "$max_zoom"

echo "pack written to $out_abs/$id"
