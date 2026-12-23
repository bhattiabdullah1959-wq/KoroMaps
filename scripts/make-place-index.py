#!/usr/bin/env python3
"""Write a pack's `places.json` from an OSM extract's named ways.

The app's search reads this file and nothing else: no network, no geocoder. The web
client builds its own list from the same extract (`toStreets` in
`client/src/data/streets.ts`) with the same rule — one entry per name, taken at the way's
midpoint, because that is where MapLibre labels it — so both clients offer the same names.

    python3 scripts/make-place-index.py client/public/fixtures/melbourne.geojson places.json

The pack builder (`deploy/pack/build_pack.py`) applies the same rule to a whole region's
extract; this script stays for the small dev fixture. Standard library only, so it runs
wherever `python3` does.
"""

import json
import sys
from pathlib import Path


def places_from(extract: dict) -> list[dict]:
    """One unique name per named way, at its midpoint, in a stable order."""
    seen: dict[str, dict] = {}
    for feature in extract.get("features", []):
        properties = feature.get("properties") or {}
        name = properties.get("name")
        if not name or name in seen:
            continue
        coordinates = (feature.get("geometry") or {}).get("coordinates") or []
        if not coordinates:
            continue
        midpoint = coordinates[len(coordinates) // 2]
        if len(midpoint) < 2:
            continue
        seen[name] = {
            "id": str(properties.get("osm_id", name)),
            "name": name,
            "kind": str(properties.get("class") or "local"),
            "latitude": round(midpoint[1], 7),
            "longitude": round(midpoint[0], 7),
        }
    return [seen[name] for name in sorted(seen)]


def main(argv: list[str]) -> int:
    if argv[:1] in (["-h"], ["--help"]):
        print(__doc__.strip())
        return 0
    if len(argv) != 2:
        print(__doc__.strip())
        return 2

    source, destination = Path(argv[0]), Path(argv[1])
    extract = json.loads(source.read_text(encoding="utf-8"))
    places = places_from(extract)
    if not places:
        print(f"FAILED: {source} has no named ways, so the index would be empty")
        return 1

    document = {
        "places": places,
        "attribution": extract.get("attribution", "(c) OpenStreetMap contributors"),
        "licence": extract.get("licence", "ODbL-1.0"),
    }
    destination.write_text(json.dumps(document, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"ok: {len(places)} street names written to {destination}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
