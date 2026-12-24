#!/usr/bin/env python3
"""Fetch Victorian fuel prices into the dev fixture the web client reads.

Source: Service Victoria's Fair Fuel Open Data API, which is the official feed of
prices reported by Victorian fuel retailers. Prices are published about 24 hours
after the retailer reports them, so they are not live pump prices.

Two ways to get the data:

1. With your own Consumer ID (apply through Service Victoria, free):

       MICHI_FAIR_FUEL_CONSUMER_ID=... python3 scripts/fetch-fuel-prices.py

   The script calls https://api.fuel.service.vic.gov.au/open-data/v1/fuel/prices
   with the x-consumer-id header.

2. Without a Consumer ID, from the daily public archive of the same API:

       python3 scripts/fetch-fuel-prices.py

   Set GITHUB_TOKEN too when you have one: the archive listing is a GitHub API call
   with a small anonymous hourly limit, and the token lifts it (the monthly workflow
   passes its own token).

   This downloads the newest snapshot from github.com/nwbort/vic-fuel-archive.
   That repository is a mirror, not an official source; for a real deployment use
   method 1.

Writes client/public/fixtures/fuel-prices.json:

    { source, licence, attribution, snapshot, fetched, delay_note,
      fuelTypes: { code: name }, stations: [ { id, name, brand, address,
      lat, lng, prices: { code: cents_per_litre } } ] }

Attribution: © State of Victoria accessed via the Victorian Government Service
Victoria Platform. Licence: CC BY 4.0 per the API terms.
"""

import datetime
import gzip
import json
import os
import pathlib
import sys
import urllib.request

API = "https://api.fuel.service.vic.gov.au/open-data/v1/fuel/prices"
ARCHIVE = "https://raw.githubusercontent.com/nwbort/vic-fuel-archive/main"
ARCHIVE_API = "https://api.github.com/repos/nwbort/vic-fuel-archive/contents/data/raw/prices"
OUT = pathlib.Path("client/public/fixtures/fuel-prices.json")

UA = "KoroMaps/0.1 (self-hosted navigation app; fuel price fixture)"


def get(url: str, headers: dict | None = None) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": UA, **(headers or {})})
    with urllib.request.urlopen(req, timeout=90) as r:
        return r.read()


def fetch_official(consumer_id: str) -> dict:
    raw = get(API, {"x-consumer-id": consumer_id, "Accept": "application/json"})
    return json.loads(raw)


def archive_headers() -> dict:
    # The listing is a GitHub API call, and anonymous calls share a small hourly limit
    # per IP address (a CI runner often has none left). A token lifts that limit; in
    # GitHub Actions the workflow's own GITHUB_TOKEN is enough for this public repo.
    headers = {"Accept": "application/vnd.github+json"}
    token = os.environ.get("GITHUB_TOKEN", "").strip()
    if token:
        headers["Authorization"] = f"Bearer {token}"
    return headers


def fetch_archive() -> tuple[dict, str]:
    listing = json.loads(get(ARCHIVE_API, archive_headers()))
    files = sorted(
        (f for f in listing if f.get("name", "").startswith("prices-") and f["name"].endswith(".json.gz")),
        key=lambda f: f["name"],
    )
    if not files:
        raise SystemExit("no prices-*.json.gz files in the archive")
    latest = files[-1]
    raw = get(f"{ARCHIVE}/{latest['path']}")
    return json.loads(gzip.decompress(raw)), latest["name"]


def fetch_reference(name: str) -> dict:
    try:
        return json.loads(get(f"{ARCHIVE}/data/reference/{name}.json"))
    except Exception as exc:  # noqa: BLE001 - reference names are optional
        print(f"warning: no {name} reference: {exc}", file=sys.stderr)
        return {}


def compact(prices_response: dict, snapshot: str) -> dict:
    brands = {b["id"]: b["name"] for b in fetch_reference("brands").get("brands", [])}
    types = {t["id"]: t["name"] for t in fetch_reference("types").get("fuelTypes", [])}
    stations = []
    dated = []
    for record in prices_response.get("fuelPriceDetails", []):
        station = record.get("fuelStation") or {}
        location = station.get("location") or {}
        lat, lng = location.get("latitude"), location.get("longitude")
        if lat is None or lng is None:
            continue
        prices = {}
        for price in record.get("fuelPrices", []):
            code, value = price.get("fuelType"), price.get("price")
            if price.get("isAvailable") is False or value is None:
                continue
            prices[code] = value
            if price.get("updatedAt"):
                dated.append(str(price["updatedAt"])[:10])
        if not prices:
            continue
        stations.append({
            "id": station.get("id"),
            "name": station.get("name") or brands.get(station.get("brandId"), "Fuel station"),
            "brand": brands.get(station.get("brandId"), ""),
            "address": station.get("address", ""),
            "lat": round(lat, 5),
            "lng": round(lng, 5),
            "prices": prices,
        })
    stations.sort(key=lambda s: (s["name"], s["address"]))
    return {
        "source": "Service Victoria Fair Fuel Open Data API (https://api.fuel.service.vic.gov.au/open-data/v1)",
        "licence": "CC BY 4.0",
        "attribution": "© State of Victoria accessed via the Victorian Government Service Victoria Platform",
        "snapshot": snapshot,
        "fetched": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d"),
        "prices_updated": (max(dated) if dated else snapshot),
        "delay_note": "Prices are published about 24 hours after retailers report them. They are not live pump prices.",
        "fuelTypes": types,
        "stations": stations,
    }


def main() -> int:
    consumer_id = os.environ.get("MICHI_FAIR_FUEL_CONSUMER_ID", "").strip()
    if consumer_id:
        response, snapshot = fetch_official(consumer_id), "official API"
    else:
        response, snapshot = fetch_archive()
        snapshot = snapshot.removeprefix("prices-").removesuffix(".json.gz")
        print("using the community archive; set MICHI_FAIR_FUEL_CONSUMER_ID for the official API",
              file=sys.stderr)
    data = compact(response, snapshot)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, separators=(",", ":"), ensure_ascii=False))
    codes = sorted({c for s in data["stations"] for c in s["prices"]})
    print(f"wrote {OUT} — {len(data['stations'])} stations, fuel types {codes}, "
          f"prices updated {data['prices_updated']}, {OUT.stat().st_size / 1024:.0f} KB")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
