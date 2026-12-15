#!/usr/bin/env python3
"""Fetch the car catalogue the garage searches, from the Green Vehicle Guide.

Source: the Australian Government's Green Vehicle Guide public search API
(https://greenvehicleguide.gov.au), the official fuel-consumption figures for
light vehicles sold in Australia since 2004. Only vehicles that run on a liquid
fuel are kept.

The catalogue holds official lab fuel consumption (combined L/100km), fuel type
and model year. It does not hold tank capacity; the garage asks the driver for
the litres from their own car, because no open Australian dataset carries it.

Data licence: CC BY 4.0 (Green Vehicle Guide, Department of Infrastructure,
Transport, Regional Development, Communications and the Arts).

    python3 scripts/fetch-vehicles.py

Writes client/public/fixtures/vehicles.json
"""

import datetime
import json
import pathlib
import urllib.request

API = "https://greenvehicleguide.gov.au/api/public/vehicles/search"
OUT = pathlib.Path("client/public/fixtures/vehicles.json")
YEARS = (2004, 2026)
UA = "Michi/0.1 (self-hosted navigation app; car catalogue fixture)"

# GVG fuel type -> the fuel code the Servo Saver price feed uses.
# Plug-in hybrids and pure electrics are left out: the petrol figure for a
# plug-in is the depleted-battery figure, so a range worked out from it would
# promise fuel the car does not use.
FUEL = {
    "Petrol 91RON": "U91",
    "Petrol 95RON": "P95",
    "Petrol 98RON": "P98",
    "Diesel": "DSL",
    "LPG": "LPG",
    "Electric/Petrol 91RON": "U91",
    "Electric/Petrol 95RON": "P95",
    "Electric/Petrol 98RON": "P98",
    "Electric/Diesel": "DSL",
}

FUEL_NAMES = {
    "U91": "Unleaded 91",
    "P95": "Premium 95",
    "P98": "Premium 98",
    "DSL": "Diesel",
    "LPG": "LPG",
}


def post(page: int) -> dict:
    body = json.dumps({
        "startYear": YEARS[0], "endYear": YEARS[1], "showCurrentOnly": False,
        "pageSize": 200, "pageNumber": page, "sortOrder": "emissions",
    }).encode()
    req = urllib.request.Request(API, data=body, headers={
        "User-Agent": UA, "Accept": "application/json", "Content-Type": "application/json",
    })
    with urllib.request.urlopen(req, timeout=90) as r:
        return json.load(r)


def main() -> int:
    vehicles, seen, page, total = [], set(), 1, None
    while True:
        data = post(page)
        total = data["totalCount"]
        rows = data.get("vehicles", [])
        if not rows:
            break
        for row in rows:
            year = row.get("modelReleaseYear")
            fuel = FUEL.get(row.get("fuelType"))
            consumption = row.get("fuelConsumptionCombined")
            # The API's year filter is loose and returns some pre-2004 rows.
            if not fuel or not consumption or year is None:
                continue
            if not (YEARS[0] <= year <= YEARS[1]):
                continue
            # Sanity bounds: a few plug-ins are labelled as ordinary hybrids with a
            # depleted-battery figure (1.8-2.5 L/100 km), and one 2006 Peugeot row
            # carries 701 L/100 km. Neither is a usable range.
            l100 = round(float(consumption), 1)
            if l100 < 3.0 or l100 > 30.0:
                continue
            make = row.get("make", "").strip()
            model = row.get("model", "").strip()
            variant = (row.get("variant") or "").strip()
            # The guide lists some variants twice under different display ids.
            key = (year, make, model, variant, fuel, l100)
            if key in seen:
                continue
            seen.add(key)
            vehicles.append({
                "id": str(row["vehicleDisplayId"]),
                "year": year,
                "make": make,
                "model": model,
                "variant": variant,
                "fuel": fuel,
                "l100": l100,
                "hybrid": str(row.get("fuelType", "")).startswith(("Electric/", "Plug-in")),
            })
        if page * data["pageSize"] >= total:
            break
        page += 1
    vehicles.sort(key=lambda v: (v["make"].lower(), v["model"].lower(), -(v["year"] or 0), v["variant"].lower()))
    out = {
        "source": "Australian Government Green Vehicle Guide public search API (https://greenvehicleguide.gov.au)",
        "licence": "CC BY 4.0",
        "attribution": "Australian Government — Green Vehicle Guide",
        "retrieved": datetime.date.today().isoformat(),
        "note": "Official combined lab fuel consumption (L/100km) for light vehicles sold in Australia, "
                f"model years {YEARS[0]}-{YEARS[1]}. Tank capacity is not in this data; the garage asks for it.",
        "fuelTypes": FUEL_NAMES,
        "vehicles": vehicles,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False))
    print(f"wrote {OUT} — {len(vehicles)} vehicles from {total} rows, "
          f"{OUT.stat().st_size / 1024:.0f} KB")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
