#!/usr/bin/env python3
"""Fetch the car catalogue the garage searches, from the Australian Government.

Sources (both at https://greenvehicleguide.gov.au, CC BY 4.0, Department of
Infrastructure, Transport, Regional Development, Communications and the Arts):

1. Green Vehicle Guide public search API: model years 2004-2026, official
   combined lab fuel consumption (ADR 81/02 combined L/100km).
2. Fuel Consumption Guide database CSV (1986-2003 models), filtered to model
   years 1990-2003: the older city and highway test. The combined figure is
   55% city + 45% highway, the weighting the Bureau of Infrastructure and
   Transport Economics Research (BITRE) gives for that old US FTP test. Where
   the CSV has a city figure but no highway figure, the city figure is used.
   These older figures are not directly comparable with 2004 and newer ones.

Only vehicles that run on a liquid fuel sold at service stations are kept
(petrol, diesel, LPG). Electric and plug-in hybrids are left out: there is no
electricity price in the fuel feed, and a plug-in's petrol figure assumes a
full battery. Hybrids that run on petrol alone are kept.

The catalogue holds fuel consumption, fuel type and model year. It does not
hold tank capacity; the garage asks the driver for the litres from their own
car, because no open Australian dataset carries it.

    python3 scripts/fetch-vehicles.py

Writes client/public/fixtures/vehicles.json
"""

import csv
import datetime
import io
import json
import pathlib
import urllib.request

API = "https://greenvehicleguide.gov.au/api/public/vehicles/search"
OLD_CSV = "https://greenvehicleguide.gov.au/Content/OlderModels/FuelConsumptionGuide1986-2003.csv"
OUT = pathlib.Path("client/public/fixtures/vehicles.json")
YEARS = (1990, 2026)
GVG_YEARS = (2004, 2026)
OLD_YEARS = (1990, 2003)
UA = "KoroMaps/0.1 (self-hosted navigation app; car catalogue fixture)"

# GVG fuel type -> the fuel code the Servo Saver price feed uses.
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

# Older Fuel Consumption Guide CSV fuel column -> the fuel code.
OLD_FUEL = {
    "petrol": "U91",
    "diesel": "DSL",
    "lpg": "LPG",
    "lpg/petrol": "LPG",
}

FUEL_NAMES = {
    "U91": "Unleaded 91",
    "P95": "Premium 95",
    "P98": "Premium 98",
    "DSL": "Diesel",
    "LPG": "LPG",
}

# Weighting of the old US FTP city and highway tests (55% city, 45% highway).
OLD_CITY_SHARE = 0.55
OLD_HIGHWAY_SHARE = 0.45


def post(page: int) -> dict:
    body = json.dumps({
        "startYear": GVG_YEARS[0], "endYear": GVG_YEARS[1], "showCurrentOnly": False,
        "pageSize": 200, "pageNumber": page, "sortOrder": "emissions",
    }).encode()
    req = urllib.request.Request(API, data=body, headers={
        "User-Agent": UA, "Accept": "application/json", "Content-Type": "application/json",
    })
    with urllib.request.urlopen(req, timeout=90) as r:
        return json.load(r)


def fetch_gvg() -> tuple[list[dict], int]:
    """Model years 2004-2026 from the Green Vehicle Guide API."""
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
            if not (GVG_YEARS[0] <= year <= GVG_YEARS[1]):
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
    return vehicles, total


def fetch_older() -> tuple[list[dict], dict]:
    """Model years 1990-2003 from the Fuel Consumption Guide database CSV."""
    req = urllib.request.Request(OLD_CSV, headers={"User-Agent": UA, "Accept": "text/csv"})
    with urllib.request.urlopen(req, timeout=90) as r:
        text = r.read().decode("utf-8-sig")
    stats = {"rows": 0, "noFigures": 0, "cityOnly": 0, "duplicates": 0, "badFuel": 0}
    vehicles, seen = [], set()
    for row in csv.DictReader(io.StringIO(text)):
        year_text = (row.get("YEAR") or "").strip()
        if not year_text.isdigit():
            continue
        year = int(year_text)
        if not (OLD_YEARS[0] <= year <= OLD_YEARS[1]):
            continue
        stats["rows"] += 1
        fuel = OLD_FUEL.get((row.get("FUEL") or "").strip().lower())
        if not fuel:
            stats["badFuel"] += 1
            continue
        try:
            city = float((row.get("CITY_CYCLE") or "").strip())
        except ValueError:
            stats["noFigures"] += 1
            continue
        try:
            highway = float((row.get("HIGHWAY_CYCLE") or "").strip())
        except ValueError:
            highway = None
            stats["cityOnly"] += 1
        # Older test combined figure: 55% city + 45% highway (city only if no highway).
        l100 = round(OLD_CITY_SHARE * city + OLD_HIGHWAY_SHARE * highway, 1) if highway is not None else round(city, 1)
        if l100 < 3.0 or l100 > 30.0:
            stats["noFigures"] += 1
            continue
        make = (row.get("MANUFACTURER") or "").strip()
        model = (row.get("MODEL") or "").strip()
        if not make or not model:
            stats["noFigures"] += 1
            continue
        # The old CSV's MODEL already names the body, transmission and trim, so the
        # variant stays empty and nothing is repeated in the title.
        key = (year, make, model, "", fuel, l100)
        if key in seen:
            stats["duplicates"] += 1
            continue
        seen.add(key)
        vehicles.append({
            "id": f"fcg-{row['VEHICLE_ID'].strip()}",
            "year": year,
            "make": make,
            "model": model,
            "variant": "",
            "fuel": fuel,
            "l100": l100,
            "hybrid": False,
        })
    return vehicles, stats


def main() -> int:
    newer, total = fetch_gvg()
    older, old_stats = fetch_older()
    # The two sources cover different years, so the same key cannot clash across them.
    vehicles = newer + older
    vehicles.sort(key=lambda v: (v["make"].lower(), v["model"].lower(), -(v["year"] or 0), v["variant"].lower()))
    out = {
        "source": "Australian Government Green Vehicle Guide public search API (2004-2026) and "
                  "Fuel Consumption Guide database 1986-2003 CSV, filtered to 1990-2003 "
                  "(https://greenvehicleguide.gov.au)",
        "licence": "CC BY 4.0",
        "attribution": "Australian Government — Green Vehicle Guide and Fuel Consumption Guide",
        "retrieved": datetime.date.today().isoformat(),
        "note": "Official lab fuel consumption (L/100km). 2004-2026: Green Vehicle Guide combined "
                "figure (ADR 81/02). 1990-2003: Fuel Consumption Guide older city/highway test; "
                "combined is 55% city + 45% highway (the city figure alone where no highway figure "
                "is published). The older test is not directly comparable with 2004 and newer "
                "figures. Petrol rows use Unleaded 91 as the fuel price code. Tank capacity is "
                "not in this data; the garage asks for it.",
        "fuelTypes": FUEL_NAMES,
        "vehicles": vehicles,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False))
    print(f"Green Vehicle Guide 2004-2026: {len(newer)} vehicles from {total} rows")
    print(f"Fuel Consumption Guide 1990-2003: {len(older)} vehicles from {old_stats['rows']} rows "
          f"({old_stats['noFigures']} without figures, {old_stats['cityOnly']} city-only, "
          f"{old_stats['duplicates']} duplicates)")
    print(f"wrote {OUT} — {len(vehicles)} vehicles, {OUT.stat().st_size / 1024:.0f} KB")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
