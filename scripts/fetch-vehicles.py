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

Petrol, diesel, LPG and hybrid cars are kept, and so are electric cars and
plug-in hybrids. Pure electric cars get fuel code "EV": their `l100` is the
energy use in kWh per 100 km and they have `energy: "electric"`. Plug-in
hybrids keep their petrol or diesel fuel code and get `energy: "phev"`, plus
`kwh100` (kWh per 100 km on the battery), `batteryKwh` and `electricRangeKm`
when the guide publishes them. There is no electricity price in the fuel feed,
so the app asks the driver for one (default 30 c/kWh) for electric cars and
plug-in hybrids.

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
UA = "Michi/0.1 (self-hosted navigation app; car catalogue fixture)"

# GVG fuel type -> the fuel code the Servo Saver price feed uses. Pure electric gets
# "EV" and its figure is kWh/100 km rather than L/100 km.
FUEL = {
    "Petrol 91RON": "U91",
    "Petrol 95RON": "P95",
    "Petrol 98RON": "P98",
    "Diesel": "DSL",
    "LPG": "LPG",
    "Electric": "EV",
    "Electric/Petrol 91RON": "U91",
    "Electric/Petrol 95RON": "P95",
    "Electric/Petrol 98RON": "P98",
    "Electric/Diesel": "DSL",
}

# The guide's field names for the electric side have changed between exports; try each.
ELECTRIC_FIELDS = (
    "electricityConsumptionCombined", "electricityConsumption",
    "electricConsumptionCombined", "electricConsumption", "kwhPer100km", "kwh100",
)
BATTERY_FIELDS = ("batteryCapacityKwh", "batteryCapacity", "batteryKwh", "usableBatteryKwh")
RANGE_FIELDS = ("electricRangeCombined", "electricRange", "electricOnlyRange", "range")

# Sanity bounds (kWh/100 km). A pure electric car is roughly 10-30; plug-ins less.
KWH100_MIN, KWH100_MAX = 5.0, 60.0
# PHEVs can be quoted with a few litres per 100 km when the battery is full.
PHEV_L100_MIN = 0.5


def first_positive(row: dict, names: tuple[str, ...]):
    """The first field in `names` that holds a positive number, or None."""
    for name in names:
        value = row.get(name)
        if isinstance(value, bool) or value is None:
            continue
        try:
            number = float(value)
        except (TypeError, ValueError):
            continue
        if number > 0:
            return number
    return None


def energy_kind(fuel_type: str) -> str:
    """'electric' for a battery car, 'phev' for a plug-in hybrid, else 'fuel'."""
    if fuel_type.strip() == "Electric":
        return "electric"
    lowered = fuel_type.lower()
    if fuel_type.startswith("Electric/") or "plug-in" in lowered or "plugin" in lowered:
        return "phev"
    return "fuel"


def liquid_code(fuel_type: str) -> str:
    """The liquid fuel code for a fuel type the FUEL table does not name."""
    lowered = fuel_type.lower()
    if "diesel" in lowered:
        return "DSL"
    if "98" in lowered:
        return "P98"
    if "95" in lowered:
        return "P95"
    return "U91"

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
    "EV": "Electric",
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
            fuel_type = str(row.get("fuelType") or "")
            fuel = FUEL.get(fuel_type)
            consumption = row.get("fuelConsumptionCombined")
            # The API's year filter is loose and returns some pre-2004 rows.
            if year is None:
                continue
            if not (GVG_YEARS[0] <= year <= GVG_YEARS[1]):
                continue
            kind = energy_kind(fuel_type)
            energy_range = first_positive(row, RANGE_FIELDS)
            extra: dict = {}
            if kind == "electric":
                # A battery car's figure is kWh per 100 km. Prefer a field that says so;
                # else the combined figure is the guide's kWh figure for an EV row.
                kwh = first_positive(row, ELECTRIC_FIELDS)
                if kwh is None:
                    try:
                        kwh = float(consumption) if consumption is not None else None
                    except (TypeError, ValueError):
                        kwh = None
                if kwh is None or not (KWH100_MIN <= kwh <= KWH100_MAX):
                    continue
                fuel = "EV"
                l100 = round(kwh, 1)
                extra["energy"] = "electric"
            else:
                if kind == "phev" and not fuel:
                    fuel = liquid_code(fuel_type)
                if not fuel or consumption is None:
                    continue
                # Sanity bounds: one 2006 Peugeot row carries 701 L/100 km; plug-ins
                # can be quoted from 0.5 L/100 km on a full battery. Neither is usable.
                l100 = round(float(consumption), 1)
                low = PHEV_L100_MIN if kind == "phev" else 3.0
                if l100 < low or l100 > 30.0:
                    continue
                if kind == "phev":
                    extra["energy"] = "phev"
                    kwh = first_positive(row, ELECTRIC_FIELDS)
                    if kwh is not None and KWH100_MIN <= kwh <= KWH100_MAX:
                        extra["kwh100"] = round(kwh, 1)
                    battery = first_positive(row, BATTERY_FIELDS)
                    if battery is not None and 3.0 <= battery <= 200.0:
                        extra["batteryKwh"] = round(battery, 1)
            if energy_range is not None and 1.0 <= energy_range <= 200.0:
                extra["electricRangeKm"] = round(energy_range, 1)
            make = row.get("make", "").strip()
            model = row.get("model", "").strip()
            variant = (row.get("variant") or "").strip()
            # The guide lists some variants twice under different display ids.
            key = (year, make, model, variant, fuel, l100, extra.get("energy", "fuel"))
            if key in seen:
                continue
            seen.add(key)
            vehicle = {
                "id": str(row["vehicleDisplayId"]),
                "year": year,
                "make": make,
                "model": model,
                "variant": variant,
                "fuel": fuel,
                "l100": l100,
                "hybrid": kind != "fuel",
            }
            vehicle.update(extra)
            vehicles.append(vehicle)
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
                "figures. Petrol rows use Unleaded 91 as the fuel price code. Electric cars use "
                "fuel EV with l100 in kWh/100km and energy 'electric'; plug-in hybrids keep their "
                "liquid fuel code and add energy 'phev' with kwh100, batteryKwh and electricRangeKm "
                "when published. There is no electricity price in the fuel feed; the driver enters "
                "one. Tank capacity and battery size are not in this data; the garage asks for them.",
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
