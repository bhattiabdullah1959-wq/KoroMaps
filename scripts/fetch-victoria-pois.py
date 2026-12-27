#!/usr/bin/env python3
"""Build the searchable shops-and-services fixture for the Victoria map from an OSM extract.

Search up to now knew streets, addresses, towns and trails. This script adds named
shops and services, so a search like "kmart" lists every Kmart store, nearest first.

Writes `client/public/fixtures/victoria-pois.json.gz`: gzip JSON (UTF-8):

    { v, licence, attribution, source, retrieved, note, count,
      cats: [category label, ...],
      pois: [[name, brand, catIndex, locality, lat, lng] or
           [name, brand, catIndex, locality, lat, lng, openingHours], ...] }

Petrol stations (`amenity=fuel`) with an `opening_hours` tag carry it as a seventh value,
so the fuel-stop planner can tell whether a station is open when the driver arrives.

What goes in (named or branded features only, from nodes, ways and relations):
  - every `shop=*` except vacant or closed;
  - useful `amenity` values: food and drink, fuel, health, banks, post offices,
    emergency services, libraries, cinemas, schools, childcare, transport stops;
  - `tourism` places to stay, visit and camp;
  - `leisure` places to go: parks, reserves, pools, gyms, sports centres, courses;
  - `healthcare` clinics, dentists, chemists (when not already tagged as a shop);
  - `office=government` (council, Centrelink and the like);
  - `natural=peak` summits;
  - `boundary=protected_area` and `boundary=national_park` parks and reserves:
    national parks, marine parks, regional parks, state parks, wilderness and other
    reserves. Most of these are mapped as relations, so relations are read too and a
    relation takes the average of its member ways' points as its place.

Closed features (`disused:*`, `abandoned:*`, `was:*`) and private ones are left out.
Two features with the same brand (or name) within 150 m are one place: the one with
more tags wins. Locality is `addr:suburb` / `addr:city` / `addr:town` when tagged,
else the nearest place in `victoria-towns.geojson`. Coordinates are rounded to 5
decimals (about 1 m).

Data: © OpenStreetMap contributors, ODbL 1.0 — https://www.openstreetmap.org/copyright
Needs pyosmium (`pip install osmium`).

    python3 scripts/fetch-victoria-pois.py
    python3 scripts/fetch-victoria-pois.py --from-pbf /tmp/victoria.osm.pbf
"""

from __future__ import annotations

import argparse
import collections
import datetime
import gzip
import json
import math
import pathlib
import re
import sys
import tempfile
import urllib.request

try:
    import osmium
except ImportError:  # pragma: no cover - told to the user below
    osmium = None

# Australian state and territory extracts, each with bounds around the state
# (south, west, north, east), the extract file name and the fixture files. Victoria keeps
# its long-standing files in client/public/fixtures/victoria-*.geojson.
STATES = {
    "vic": {"name": "Victoria", "file": "victoria", "bbox": (-39.2, 140.95, -33.98, 150.1),
            "towns": "client/public/fixtures/victoria-towns.geojson", "out": "client/public/fixtures/victoria-pois.json.gz"},
    "act": {"name": "the Australian Capital Territory", "file": "australian_capital_territory", "bbox": (-36.05, 148.55, -34.95, 149.65),
            "towns": "client/public/fixtures/au-act/act-towns.geojson", "out": "client/public/fixtures/au-act/act-pois.json.gz"},
    "nsw": {"name": "New South Wales", "file": "new_south_wales", "bbox": (-37.6, 140.95, -28.1, 153.7),
            "towns": "client/public/fixtures/au-nsw/nsw-towns.geojson", "out": "client/public/fixtures/au-nsw/nsw-pois.json.gz"},
    "qld": {"name": "Queensland", "file": "queensland", "bbox": (-29.2, 138.0, -9.9, 154.0),
            "towns": "client/public/fixtures/au-qld/qld-towns.geojson", "out": "client/public/fixtures/au-qld/qld-pois.json.gz"},
    "sa": {"name": "South Australia", "file": "south_australia", "bbox": (-38.1, 129.0, -25.9, 141.05),
            "towns": "client/public/fixtures/au-sa/sa-towns.geojson", "out": "client/public/fixtures/au-sa/sa-pois.json.gz"},
    "wa": {"name": "Western Australia", "file": "western_australia", "bbox": (-35.2, 112.9, -13.6, 129.0),
            "towns": "client/public/fixtures/au-wa/wa-towns.geojson", "out": "client/public/fixtures/au-wa/wa-pois.json.gz"},
    "tas": {"name": "Tasmania", "file": "tasmania", "bbox": (-43.7, 143.8, -39.2, 148.5),
            "towns": "client/public/fixtures/au-tas/tas-towns.geojson", "out": "client/public/fixtures/au-tas/tas-pois.json.gz"},
    "nt": {"name": "the Northern Territory", "file": "northern_territory", "bbox": (-26.1, 128.95, -10.9, 138.1),
            "towns": "client/public/fixtures/au-nt/nt-towns.geojson", "out": "client/public/fixtures/au-nt/nt-pois.json.gz"},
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
MAX_NAME = 70
MAX_LOC = 36
MERGE_M = 150

# Plain-English labels by (OSM key, value). First match in TAG_ORDER wins.
LABELS: dict[tuple[str, str], str] = {
    # ---- shops
    ("shop", "supermarket"): "Supermarket",
    ("shop", "convenience"): "Convenience store",
    ("shop", "department_store"): "Department store",
    ("shop", "mall"): "Shopping centre",
    ("shop", "variety_store"): "Variety store",
    ("shop", "general"): "General store",
    ("shop", "wholesale"): "Wholesale store",
    ("shop", "hardware"): "Hardware store",
    ("shop", "doityourself"): "Hardware store",
    ("shop", "trade"): "Trade supplier",
    ("shop", "garden_centre"): "Garden centre",
    ("shop", "paint"): "Paint shop",
    ("shop", "flooring"): "Flooring shop",
    ("shop", "bathroom_furnishing"): "Bathroom shop",
    ("shop", "lighting"): "Lighting shop",
    ("shop", "curtain"): "Curtain shop",
    ("shop", "fabric"): "Fabric shop",
    ("shop", "sewing"): "Sewing shop",
    ("shop", "bakery"): "Bakery",
    ("shop", "butcher"): "Butcher",
    ("shop", "seafood"): "Seafood shop",
    ("shop", "greengrocer"): "Fruit and veg shop",
    ("shop", "deli"): "Deli",
    ("shop", "cheese"): "Cheese shop",
    ("shop", "confectionery"): "Sweet shop",
    ("shop", "pastry"): "Pastry shop",
    ("shop", "alcohol"): "Bottle shop",
    ("shop", "beverages"): "Bottle shop",
    ("shop", "wine"): "Wine shop",
    ("shop", "clothes"): "Clothing store",
    ("shop", "fashion_accessories"): "Fashion accessories",
    ("shop", "shoes"): "Shoe shop",
    ("shop", "jewelry"): "Jewellery shop",
    ("shop", "jewellery"): "Jewellery shop",
    ("shop", "watches"): "Watch shop",
    ("shop", "sports"): "Sports store",
    ("shop", "outdoor"): "Outdoor store",
    ("shop", "bicycle"): "Bicycle shop",
    ("shop", "car"): "Car dealer",
    ("shop", "car_repair"): "Car repair",
    ("shop", "car_parts"): "Car parts",
    ("shop", "tyres"): "Tyre shop",
    ("shop", "motorcycle"): "Motorcycle shop",
    ("shop", "motorcycle_repair"): "Motorcycle repair",
    ("shop", "furniture"): "Furniture store",
    ("shop", "interior_decoration"): "Homeware store",
    ("shop", "houseware"): "Homeware store",
    ("shop", "kitchen"): "Kitchen shop",
    ("shop", "bed"): "Bed shop",
    ("shop", "electrical"): "Electronics store",
    ("shop", "electronics"): "Electronics store",
    ("shop", "mobile_phone"): "Phone shop",
    ("shop", "computer"): "Computer shop",
    ("shop", "games"): "Games shop",
    ("shop", "toys"): "Toy shop",
    ("shop", "books"): "Bookshop",
    ("shop", "stationery"): "Stationery shop",
    ("shop", "newsagent"): "Newsagent",
    ("shop", "gift"): "Gift shop",
    ("shop", "art"): "Art shop",
    ("shop", "craft"): "Craft shop",
    ("shop", "florist"): "Florist",
    ("shop", "pet"): "Pet shop",
    ("shop", "pet_grooming"): "Pet grooming",
    ("shop", "tobacco"): "Tobacconist",
    ("shop", "e-cigarette"): "Vape shop",
    ("shop", "beauty"): "Beauty salon",
    ("shop", "hairdresser"): "Hairdresser",
    ("shop", "barber"): "Barber",
    ("shop", "massage"): "Massage",
    ("shop", "tattoo"): "Tattoo studio",
    ("shop", "nail_salon"): "Nail salon",
    ("shop", "laundry"): "Laundrette",
    ("shop", "dry_cleaning"): "Dry cleaner",
    ("shop", "tailor"): "Tailor",
    ("shop", "travel_agency"): "Travel agency",
    ("shop", "optician"): "Optometrist",
    ("shop", "hearing_aids"): "Hearing aids",
    ("shop", "funeral_directors"): "Funeral home",
    ("shop", "pawnbroker"): "Pawnbroker",
    ("shop", "second_hand"): "Second-hand shop",
    ("shop", "charity"): "Op shop",
    ("shop", "kiosk"): "Kiosk",
    ("shop", "farm"): "Farm shop",
    ("shop", "hunting"): "Hunting shop",
    ("shop", "fishing"): "Fishing shop",
    ("shop", "copyshop"): "Print shop",
    ("shop", "printing"): "Print shop",
    ("shop", "photo"): "Photo shop",
    ("shop", "frame"): "Picture framing",
    ("shop", "locksmith"): "Locksmith",
    ("shop", "security"): "Security shop",
    ("shop", "storage_rental"): "Storage",
    ("shop", "rental"): "Hire shop",
    ("shop", "ticket"): "Ticket office",
    ("shop", "bookmaker"): "Betting shop",
    ("shop", "lottery"): "Lottery shop",
    # ---- food, drink, fuel and everyday services
    ("amenity", "restaurant"): "Restaurant",
    ("amenity", "cafe"): "Café",
    ("amenity", "fast_food"): "Fast food",
    ("amenity", "pub"): "Pub",
    ("amenity", "bar"): "Bar",
    ("amenity", "ice_cream"): "Ice cream shop",
    ("amenity", "food_court"): "Food court",
    ("amenity", "nightclub"): "Nightclub",
    ("amenity", "casino"): "Casino",
    ("amenity", "fuel"): "Petrol station",
    ("amenity", "pharmacy"): "Pharmacy",
    ("amenity", "hospital"): "Hospital",
    ("amenity", "clinic"): "Medical centre",
    ("amenity", "doctors"): "Medical centre",
    ("amenity", "dentist"): "Dentist",
    ("amenity", "veterinary"): "Vet clinic",
    ("amenity", "bank"): "Bank",
    ("amenity", "post_office"): "Post office",
    ("amenity", "police"): "Police station",
    ("amenity", "fire_station"): "Fire station",
    ("amenity", "library"): "Library",
    ("amenity", "cinema"): "Cinema",
    ("amenity", "theatre"): "Theatre",
    ("amenity", "arts_centre"): "Arts centre",
    ("amenity", "community_centre"): "Community centre",
    ("amenity", "place_of_worship"): "Place of worship",
    ("amenity", "school"): "School",
    ("amenity", "college"): "College",
    ("amenity", "university"): "University",
    ("amenity", "kindergarten"): "Kindergarten",
    ("amenity", "childcare"): "Childcare",
    ("amenity", "driving_school"): "Driving school",
    ("amenity", "car_wash"): "Car wash",
    ("amenity", "car_rental"): "Car rental",
    ("amenity", "bus_station"): "Bus station",
    ("amenity", "ferry_terminal"): "Ferry terminal",
    ("amenity", "courthouse"): "Courthouse",
    ("amenity", "townhall"): "Town hall",
    ("amenity", "marketplace"): "Market",
    ("amenity", "animal_shelter"): "Animal shelter",
    ("amenity", "animal_boarding"): "Pet boarding",
    # ---- places to stay, visit and camp
    ("tourism", "hotel"): "Hotel",
    ("tourism", "motel"): "Motel",
    ("tourism", "guest_house"): "Guest house",
    ("tourism", "hostel"): "Hostel",
    ("tourism", "chalet"): "Chalet",
    ("tourism", "caravan_site"): "Caravan park",
    ("tourism", "camp_site"): "Campground",
    ("tourism", "museum"): "Museum",
    ("tourism", "gallery"): "Gallery",
    ("tourism", "attraction"): "Attraction",
    ("tourism", "zoo"): "Zoo",
    ("tourism", "theme_park"): "Theme park",
    ("tourism", "aquarium"): "Aquarium",
    # ---- places to go
    ("leisure", "park"): "Park",
    ("leisure", "garden"): "Garden",
    ("leisure", "nature_reserve"): "Nature reserve",
    ("leisure", "sports_centre"): "Sports centre",
    ("leisure", "fitness_centre"): "Gym",
    ("leisure", "stadium"): "Stadium",
    ("leisure", "swimming_pool"): "Swimming pool",
    ("leisure", "water_park"): "Water park",
    ("leisure", "golf_course"): "Golf course",
    ("leisure", "miniature_golf"): "Mini golf",
    ("leisure", "bowling_alley"): "Bowling alley",
    ("leisure", "ice_rink"): "Ice rink",
    ("leisure", "marina"): "Marina",
    ("leisure", "sauna"): "Sauna",
    ("leisure", "horse_riding"): "Horse riding",
    ("leisure", "amusement_arcade"): "Arcade",
    ("leisure", "trampoline_park"): "Trampoline park",
    ("leisure", "escape_game"): "Escape room",
    # ---- health
    ("healthcare", "hospital"): "Hospital",
    ("healthcare", "clinic"): "Medical centre",
    ("healthcare", "pharmacy"): "Pharmacy",
    ("healthcare", "dentist"): "Dentist",
    ("healthcare", "doctor"): "Medical centre",
    ("healthcare", "doctors"): "Medical centre",
    ("healthcare", "physiotherapist"): "Physiotherapist",
    ("healthcare", "optometrist"): "Optometrist",
    ("healthcare", "psychologist"): "Psychologist",
    ("healthcare", "podiatrist"): "Podiatrist",
    ("healthcare", "chiropractor"): "Chiropractor",
    ("healthcare", "audiologist"): "Audiologist",
    ("healthcare", "nursing_home"): "Aged care",
    ("healthcare", "blood_donation"): "Blood donor centre",
    # ---- government offices
    ("office", "government"): "Government office",
    # ---- summits
    ("natural", "peak"): "Peak",
}
# `boundary` and `natural` sit before `leisure`, so a national park tagged also as a
# nature reserve is called a national park, not a nature reserve.
TAG_ORDER = ("shop", "amenity", "tourism", "boundary", "natural", "leisure", "healthcare", "office")
SKIP_SHOP = {"vacant", "no", "other"}
PRIVATE = {"private", "no"}
# Protected-area zones that are not places to drive to.
SKIP_PROTECTION = ("remote and natural", "reference area", "natural catchment area", "heritage river", "education area")


def warn(msg: str) -> None:
    print(msg, file=sys.stderr)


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
            warn("failed: " + last)
    raise SystemExit("could not download the OpenStreetMap extract\n" + str(last))


def clean_text(value: str, limit: int) -> str:
    text = re.sub(r"\s+", " ", value or "").strip()
    if len(text) > limit:
        text = text[:limit].rstrip()
    return text


def fold(text: str) -> str:
    text = text.lower()
    text = re.sub(r"['\u2018\u2019]", "", text)
    text = re.sub(r"[^a-z0-9]+", " ", text).strip()
    return text


def protected_label(tags, name: str = "") -> str | None:
    """Plain-English kind for a `boundary=protected_area` or `national_park` feature."""
    title = (tags.get("protection_title") or "").strip()
    low = title.lower()
    if any(s in low for s in SKIP_PROTECTION) or low == "other":
        return None
    hay = f"{low} {name.lower()}"
    # "National Parks Act" is part of many titles (regional parks, marine reserves), so
    # test the more specific names first and match "national park" as a whole word.
    if "marine" in hay:
        return "Marine park"
    if "wilderness" in hay:
        return "Wilderness"
    if "regional park" in hay:
        return "Regional park"
    if "state park" in hay:
        return "State park"
    if tags.get("boundary") == "national_park" or re.search(r"national park\b", hay):
        return "National park"
    return "Reserve"


def category(tags, name: str = "") -> str | None:
    for key in ("disused", "abandoned", "was", "demolished", "razed", "removed", "planned", "proposed", "construction"):
        for k in tags.keys():
            if k.startswith(key + ":") or k == key:
                return None
    if tags.get("access") in PRIVATE or tags.get("shop") in SKIP_SHOP:
        return None
    if tags.get("tourism") in ("information", "viewpoint", "artwork", "picnic_site"):
        return None
    for key in TAG_ORDER:
        value = tags.get(key)
        if not value:
            continue
        if key == "boundary":
            if value in ("protected_area", "national_park"):
                return protected_label(tags, name)
            continue
        if key == "natural":
            if value == "peak":
                return "Peak"
            continue
        label = LABELS.get((key, value))
        if label:
            return label
        if key == "shop":
            return "Shop"
    return None


def nearest_town_fn(towns_path: pathlib.Path):
    """Nearest place name, used when OSM has no locality tag for the feature."""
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


def metres(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    p = math.pi / 180
    dlat = (lat2 - lat1) * p
    dlng = (lng2 - lng1) * p
    a = math.sin(dlat / 2) ** 2 + math.cos(lat1 * p) * math.cos(lat2 * p) * math.sin(dlng / 2) ** 2
    return 6371000 * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def protected_relations(pbf: pathlib.Path) -> list[dict]:
    """Named national and regional parks and other protected areas mapped as relations.

    A relation has no centre of its own, so its place is the average of the points of
    its member ways and nodes (two passes over the file, one for the relations, one for
    the coordinates of the members that belong to a wanted relation).
    """
    wanted: dict[int, dict] = {}
    way_refs: set[int] = set()
    node_refs: set[int] = set()

    class RelHandler(osmium.SimpleHandler):
        def relation(self, r) -> None:
            tags = {tag.k: tag.v for tag in r.tags}
            if tags.get("boundary") not in ("protected_area", "national_park"):
                return
            name = clean_text(tags.get("name", ""), MAX_NAME)
            brand = clean_text(tags.get("brand", ""), MAX_NAME)
            if not name and not brand:
                return
            if not name:
                name = brand
            if len(name) < 2 and len(brand) < 2:
                return
            cat = category(tags, name)
            if cat is None:
                return
            wrefs = [m.ref for m in r.members if m.type == "w"]
            nrefs = [m.ref for m in r.members if m.type == "n"]
            if not wrefs and not nrefs:
                return
            way_refs.update(wrefs)
            node_refs.update(nrefs)
            wanted[r.id] = {"tags": tags, "name": name, "brand": brand, "cat": cat, "ways": wrefs, "nodes": nrefs}

    RelHandler().apply_file(str(pbf))
    if not wanted:
        return []

    way_sum: dict[int, list[float]] = {}
    node_sum: dict[int, list[float]] = {}

    class GeoHandler(osmium.SimpleHandler):
        def node(self, n) -> None:
            if n.id in node_refs and n.location.valid():
                node_sum[n.id] = [n.location.lat, n.location.lon, 1.0]

        def way(self, w) -> None:
            if w.id not in way_refs:
                return
            acc = [0.0, 0.0, 0.0]
            for nd in w.nodes:
                if nd.location.valid():
                    acc[0] += nd.location.lat
                    acc[1] += nd.location.lon
                    acc[2] += 1
            if acc[2]:
                way_sum[w.id] = acc

    GeoHandler().apply_file(str(pbf), locations=True)
    out: list[dict] = []
    for info in wanted.values():
        acc = [0.0, 0.0, 0.0]
        for ref in info["ways"] + info["nodes"]:
            s = way_sum.get(ref) or node_sum.get(ref)
            if s:
                acc[0] += s[0]
                acc[1] += s[1]
                acc[2] += s[2]
        if acc[2] == 0:
            continue
        out.append({"tags": info["tags"], "name": info["name"], "brand": info["brand"], "cat": info["cat"],
                    "lat": acc[0] / acc[2], "lng": acc[1] / acc[2]})
    return out


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--from-pbf", type=pathlib.Path, help="use an already downloaded .osm.pbf")
    parser.add_argument("--state", choices=sorted(STATES), default="vic", help="Australian state or territory (default: vic)")
    parser.add_argument("--out", type=pathlib.Path, default=None)
    args = parser.parse_args()
    if osmium is None:
        raise SystemExit("pyosmium is needed: pip install osmium")
    configure(args.state)
    out = args.out if args.out is not None else OUT

    if args.from_pbf is not None:
        pbf = args.from_pbf
        tmp = None
    else:
        tmp = tempfile.TemporaryDirectory()
        pbf = pathlib.Path(tmp.name) / f"{args.state}.osm.pbf"
        warn(f"downloading the {STATE_NAME} extract …")
        download_pbf(pbf)

    nearest_town = nearest_town_fn(TOWNS_IN)
    kept: list[dict] = []
    # grid cell ~ 0.0015 degrees, so a 150 m search looks at the 3x3 cells around.
    CELL = 0.0015
    grid: dict[tuple[int, int], list[int]] = {}
    skipped_no_name = 0
    skipped_outside = 0
    seen_id = 0

    def ingest(name: str, brand: str, cat: str, tags: dict, lat: float, lng: float) -> None:
        nonlocal skipped_outside, seen_id
        south, west, north, east = BBOX
        if not (south <= lat <= north and west <= lng <= east):
            skipped_outside += 1
            return
        lat5, lng5 = round(lat, 5), round(lng, 5)
        loc = ""
        for key in ("addr:suburb", "addr:city", "addr:town", "addr:place", "addr:district"):
            loc = clean_text(tags.get(key, ""), MAX_LOC)
            if loc:
                break
        if not loc:
            loc = clean_text(nearest_town(lng, lat), MAX_LOC)
        key = (fold(brand) or fold(name))[:40]
        score = len(list(tags.keys())) + (2 if brand else 0) + (1 if loc else 0) + (1 if tags.get("addr:housenumber") else 0)
        seen_id += 1
        oh = clean_text(tags.get("opening_hours", ""), 120) if tags.get("amenity") == "fuel" else ""
        cand = {"name": name, "brand": brand if fold(brand) != fold(name) else "", "cat": cat, "loc": loc,
                "lat": lat5, "lng": lng5, "oh": oh, "key": key, "score": score, "order": seen_id}
        cx, cy = int(lng5 / CELL), int(lat5 / CELL)
        merged = False
        for ix in range(cx - 1, cx + 2):
            for iy in range(cy - 1, cy + 2):
                for idx in grid.get((ix, iy), ()):
                    other = kept[idx]
                    if other["key"] != key:
                        continue
                    if metres(other["lat"], other["lng"], lat5, lng5) <= MERGE_M:
                        merged = True
                        if cand["score"] > other["score"] or (cand["score"] == other["score"] and cand["order"] < other["order"]):
                            kept[idx] = cand
                        break
                if merged:
                    break
            if merged:
                break
        if not merged:
            grid.setdefault((cx, cy), []).append(len(kept))
            kept.append(cand)

    for obj in osmium.FileProcessor(str(pbf), osmium.osm.NODE | osmium.osm.WAY).with_locations():
        if not obj.tags:
            continue
        tags = {tag.k: tag.v for tag in obj.tags}
        name = clean_text(tags.get("name", ""), MAX_NAME)
        brand = clean_text(tags.get("brand", ""), MAX_NAME)
        cat = category(tags, name or brand)
        if cat is None:
            continue
        if not name and not brand:
            skipped_no_name += 1
            continue
        if not name:
            name = brand
        if len(name) < 2 and len(brand) < 2:
            continue
        if isinstance(obj, osmium.osm.Node):
            lat, lng = obj.location.lat, obj.location.lon
        else:
            pts = [(n.location.lat, n.location.lon) for n in obj.nodes if n.location.valid()]
            if len(pts) < 3:
                continue
            lat = sum(p[0] for p in pts) / len(pts)
            lng = sum(p[1] for p in pts) / len(pts)
        ingest(name, brand, cat, tags, lat, lng)

    rels = protected_relations(pbf)
    for rel in rels:
        ingest(rel["name"], rel["brand"], rel["cat"], rel["tags"], rel["lat"], rel["lng"])
    print(f"protected-area relations: {len(rels)} candidates")

    cats = sorted({p["cat"] for p in kept})
    cat_index = {c: i for i, c in enumerate(cats)}
    kept.sort(key=lambda p: (fold(p["name"]), p["loc"], p["lat"], p["lng"], p["brand"]))
    rows = [[p["name"], p["brand"], cat_index[p["cat"]], p["loc"], p["lat"], p["lng"]] + ([p["oh"]] if p["oh"] else [])
            for p in kept]
    doc = {
        "v": 1,
        "licence": "ODbL 1.0",
        "attribution": "© OpenStreetMap contributors",
        "source": "https://www.openstreetmap.org/copyright",
        "retrieved": datetime.date.today().isoformat(),
        "note": f"Named shops and services in {STATE_NAME} from OpenStreetMap, one row per place: name, brand (when it differs), category index, locality, latitude, longitude.",
        "count": len(rows),
        "cats": cats,
        "pois": rows,
    }
    raw = json.dumps(doc, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    out.parent.mkdir(parents=True, exist_ok=True)
    with out.open("wb") as fh:
        with gzip.GzipFile(fileobj=fh, mode="wb", mtime=0) as gz:
            gz.write(raw)
    size = out.stat().st_size
    counts = collections.Counter(p["cat"] for p in kept)
    print(f"wrote {out}: {len(rows)} places, {len(raw) / 1e6:.2f} MB raw, {size / 1e6:.2f} MB gzipped")
    print("skipped: no name", skipped_no_name, "outside the state", skipped_outside)
    print("top categories:", ", ".join(f"{k} {v}" for k, v in counts.most_common(12)))
    kms = [p for p in kept if "kmart" in fold(p["name"]) or "kmart" in fold(p["brand"])]
    print(f"Kmart rows: {len(kms)}; by name:", dict(collections.Counter(p["name"] for p in kms)))
    print("petrol stations with opening hours:", sum(1 for p in kept if p["oh"]))
    if tmp is not None:
        tmp.cleanup()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
