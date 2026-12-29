#!/usr/bin/env python3
"""Build a state or territory offline public transport fixture from official GTFS feeds.

Each state or territory reads its own GTFS Schedule feed (published under Creative
Commons Attribution 4.0) and writes the same `michi-transit-1` format as
build-pt-fixture.py (Victoria) and build-act-transit.py (ACT):

    tas: client/public/fixtures/au-tas/tas-transit.json
         Public Transport Tasmania (Tasmanian Department of State Growth) feed: city
         and town buses (Metro Tasmania, Tassielink, Merseylink and others).
    nt:  client/public/fixtures/au-nt/nt-transit.json
         Two NT Government feeds joined: Darwin buses and Alice Springs buses.
    nsw: client/public/fixtures/au-nsw/nsw-transit.json
         Transport for NSW feed: trains, metro, light rail, coaches and buses.
    sa:  client/public/fixtures/au-sa/sa-transit.json
         Adelaide Metro feed (via the Mobility Database and Transitous): trains, the
         Glenelg tram, city buses and regional town buses.
    wa:  client/public/fixtures/au-wa/wa-transit.json
         Transperth feed (via the Mobility Database and Transitous): trains and buses,
         including the regional town bus networks.
    qld: client/public/fixtures/au-qld/qld-transit.json
         Eighteen Translink feeds joined (South East Queensland and 17 regional feeds):
         trains, the Gold Coast light rail (G:link), Brisbane city buses and regional
         town buses.

The modes kept per state are listed in STATES below; school-only routes and ferries are
left out. The fixture keeps one weekday, Saturday and Sunday inside the feed window:
every active trip is grouped by route, direction and stop pattern, its running times
become stop offsets, and its first-stop departure time is stored per day type. Trips
that leave after midnight (24:00 or later in the feed) are filed under the next
morning's table. No live delays are included.

    python3 scripts/build-state-transit.py --state tas              # downloads the feed
    python3 scripts/build-state-transit.py --state nt
    python3 scripts/build-state-transit.py --state tas --from-zip /tmp/tas_gtfs.zip
    python3 scripts/build-state-transit.py --state nt --from-zip /tmp/darwin.zip --from-zip /tmp/alice.zip
    python3 scripts/build-state-transit.py --state sa --from-zip /tmp/sa.zip
    python3 scripts/build-state-transit.py --state wa --from-zip /tmp/wa.zip
    python3 scripts/build-state-transit.py --state qld  # downloads all 18 Translink feeds
    python3 scripts/build-state-transit.py --state nsw --from-zip /tmp/nsw_complete.zip
"""

from __future__ import annotations

import argparse
import collections
import csv
import datetime
import io
import json
import pathlib
import sys
import tempfile
import urllib.request
import zipfile

# route_type -> mode shown in the app. Anything not listed is skipped.
BUS_ONLY = {"3": "bus"}
# Bus and ferry: route_type 3 buses, 4 ferries (ferries shown as a bus-mode? no: skipped).

STATES = {
    "tas": {
        "feeds": [("", "https://www.transport.tas.gov.au/__data/assets/file/0011/557615/tas_gtfs.zip")],
        "modes": BUS_ONLY,
        # State-wide public holidays in Tasmania inside the feed window (23 Dec 2026 to
        # 4 Apr 2027 and the wider 2027 list), from WorkSafe Tasmania and the Transport
        # Services public holiday timetable page: Christmas Day, the Boxing Day holiday
        # on Mon 28 Dec, New Year's Day, Australia Day, Eight Hours Day, Good Friday,
        # Easter Monday, Anzac Day (Sunday 25 Apr) and the King's Birthday. Regional days
        # (Royal Hobart Regatta, the cup days and show days) are not in this list.
        "holidays": {
            (2026, 12, 25), (2026, 12, 28),
            (2027, 1, 1), (2027, 1, 26), (2027, 3, 8),
            (2027, 3, 26), (2027, 3, 29), (2027, 4, 25), (2027, 6, 14),
        },
        "source": "Public Transport Tasmania GTFS feed (Tasmanian Department of State Growth)",
        "attribution": "Public Transport Tasmania / Tasmanian Department of State Growth, GTFS feed (CC BY 4.0)",
        "source_url": "https://www.transport.tas.gov.au/public_transport/bus_timetables",
        "out": "client/public/fixtures/au-tas/tas-transit.json",
    },
    "nt": {
        "feeds": [
            ("D", "https://dli.nt.gov.au/data-feeds/bus-gtfs/google-transit-darwin.zip"),
            ("A", "https://dipl.nt.gov.au/data-feeds/bus-gtfs/gtfs-alice-new.zip"),
        ],
        "modes": BUS_ONLY,
        # Northern Territory public holidays inside the 2026-27 feed windows, from
        # nt.gov.au/nt-public-holidays: Christmas Day, Boxing Day, the additional
        # Christmas holiday on Mon 28 Dec, New Year's Day, Australia Day, Good Friday,
        # Easter Saturday, Easter Monday, Anzac Day (moved to Mon 26 Apr 2027), May Day,
        # the King's Birthday and Picnic Day. Regional show days are not in this list.
        "holidays": {
            (2026, 12, 25), (2026, 12, 26), (2026, 12, 28),
            (2027, 1, 1), (2027, 1, 26),
            (2027, 3, 26), (2027, 3, 27), (2027, 3, 29),
            (2027, 4, 26), (2027, 5, 3), (2027, 6, 14), (2027, 8, 2),
        },
        "source": "NT Government bus GTFS feeds: Darwin and Alice Springs",
        "attribution": "Northern Territory Government, Darwin and Alice Springs bus GTFS feeds (CC BY 4.0)",
        "source_url": "https://nt.gov.au/driving/public-transport-cycling/public-transport",
        "out": "client/public/fixtures/au-nt/nt-transit.json",
    },
    "sa": {
        "feeds": [("", "https://api.transitous.org/gtfs/au-sa_Adelaide-Metro.gtfs.zip")],
        # 0 tram (Glenelg and event trams), 2 train, 3 city buses, 701 regional town buses;
        # 712 school buses and 4 ferry (Cape Jervis to Kangaroo Island) are left out.
        "modes": {"0": "tram", "2": "train", "3": "bus", "701": "bus"},
        # South Australia public holidays in the 23 Dec 2026 to 9 Apr 2027 window and the
        # wider 2027 list, from WE ARE.SA and SafeWork SA: Christmas Day, Proclamation
        # Day, the additional Proclamation Day holiday on Mon 28 Dec, New Year's Day,
        # Australia Day, Adelaide Cup Day, Good Friday, Easter Saturday, Easter Monday,
        # Anzac Day (Sun 25 Apr 2027) and the King's Birthday.
        "holidays": {
            (2026, 12, 25), (2026, 12, 26), (2026, 12, 28),
            (2027, 1, 1), (2027, 1, 26), (2027, 3, 8),
            (2027, 3, 26), (2027, 3, 27), (2027, 3, 29),
            (2027, 4, 25), (2027, 6, 14),
        },
        "source": "Adelaide Metro GTFS feed (Government of South Australia), via Transitous",
        "attribution": "Adelaide Metro / Government of South Australia, GTFS feed (CC BY 4.0), via Transitous",
        "source_url": "https://www.adelaidemetro.com.au/",
        "out": "client/public/fixtures/au-sa/sa-transit.json",
    },
    "wa": {
        "feeds": [("", "https://api.transitous.org/gtfs/au-wa_Transperth.gtfs.zip")],
        # 2 train (Transperth lines, Australind and AvonLink) and 3 bus (Transperth and
        # regional town buses); 4 ferry is left out.
        "modes": {"2": "train", "3": "bus"},
        # Western Australia public holidays in the 21 Dec 2026 to 21 Mar 2027 window and
        # the wider 2027 list, from wa.gov.au: Christmas Day, Boxing Day, the additional
        # Boxing Day holiday on Mon 28 Dec, New Year's Day, Australia Day, Labour Day,
        # Good Friday, Easter Monday, Anzac Day and its additional day on Mon 26 Apr,
        # and Western Australia Day.
        "holidays": {
            (2026, 12, 25), (2026, 12, 26), (2026, 12, 28),
            (2027, 1, 1), (2027, 1, 26), (2027, 3, 1),
            (2027, 3, 26), (2027, 3, 29),
            (2027, 4, 25), (2027, 4, 26), (2027, 6, 7),
        },
        "source": "Transperth GTFS feed (Public Transport Authority of Western Australia), via Transitous",
        "attribution": "Public Transport Authority of Western Australia / Transperth, GTFS feed (CC BY 4.0), via Transitous",
        "source_url": "https://www.transperth.wa.gov.au/",
        "out": "client/public/fixtures/au-wa/wa-transit.json",
    },
    "qld": {
        # South East Queensland first, then the 17 regional town feeds (the codes are
        # the short names of the Translink regional feeds). Each feed gets a prefix.
        "feeds": [
            ("SEQ", "https://api.transitous.org/gtfs/au-qld_Translink-SEQ.gtfs.zip"),
            ("BOW", "https://api.transitous.org/gtfs/au-qld_Translink-BOW.gtfs.zip"),
            ("BUN", "https://api.transitous.org/gtfs/au-qld_Translink-BUN.gtfs.zip"),
            ("CNS", "https://api.transitous.org/gtfs/au-qld_Translink-CNS.gtfs.zip"),
            ("GLT", "https://api.transitous.org/gtfs/au-qld_Translink-GLT.gtfs.zip"),
            ("GYM", "https://api.transitous.org/gtfs/au-qld_Translink-GYM.gtfs.zip"),
            ("INN", "https://api.transitous.org/gtfs/au-qld_Translink-INN.gtfs.zip"),
            ("KIL", "https://api.transitous.org/gtfs/au-qld_Translink-KIL.gtfs.zip"),
            ("MAG", "https://api.transitous.org/gtfs/au-qld_Translink-MAG.gtfs.zip"),
            ("MAL", "https://api.transitous.org/gtfs/au-qld_Translink-MAL.gtfs.zip"),
            ("MHB", "https://api.transitous.org/gtfs/au-qld_Translink-MHB.gtfs.zip"),
            ("MIF", "https://api.transitous.org/gtfs/au-qld_Translink-MIF.gtfs.zip"),
            ("MKY", "https://api.transitous.org/gtfs/au-qld_Translink-MKY.gtfs.zip"),
            ("NSI", "https://api.transitous.org/gtfs/au-qld_Translink-NSI.gtfs.zip"),
            ("RKY", "https://api.transitous.org/gtfs/au-qld_Translink-RKY.gtfs.zip"),
            ("TWB", "https://api.transitous.org/gtfs/au-qld_Translink-TWB.gtfs.zip"),
            ("WAR", "https://api.transitous.org/gtfs/au-qld_Translink-WAR.gtfs.zip"),
            ("WHT", "https://api.transitous.org/gtfs/au-qld_Translink-WHT.gtfs.zip"),
        ],
        # 0 tram (Gold Coast G:link), 2 train (Queensland Rail city and regional lines),
        # 3 bus (Translink city and regional buses); 4 ferries are left out.
        "modes": {"0": "tram", "2": "train", "3": "bus"},
        # Queensland public holidays inside the 27 Dec 2026 to 25 Feb 2027 window and the
        # wider 2027 list, from qld.gov.au: Christmas Day, Boxing Day, the additional
        # Boxing Day holiday on Mon 28 Dec, New Year's Day, Australia Day, Good Friday,
        # the day after Good Friday, Easter Monday, Anzac Day (moved to Mon 26 Apr 2027),
        # Labour Day and the King's Birthday. The Royal Queensland Show day (Brisbane
        # area only) and other regional show days are not in this list.
        "holidays": {
            (2026, 12, 25), (2026, 12, 26), (2026, 12, 28),
            (2027, 1, 1), (2027, 1, 26),
            (2027, 3, 26), (2027, 3, 27), (2027, 3, 29),
            (2027, 4, 26), (2027, 5, 3), (2027, 10, 4),
        },
        "source": "Translink GTFS feeds (Queensland Department of Transport and Main Roads), via Transitous",
        "attribution": "Translink / Queensland Department of Transport and Main Roads, GTFS feeds (CC BY 4.0), via Transitous",
        "source_url": "https://translink.com.au/",
        "out": "client/public/fixtures/au-qld/qld-transit.json",
    },
    "nsw": {
        # Transport for NSW "Timetables Complete GTFS" (one public zip; the Transport API
        # also serves it at /v1/publictransport/timetables/complete/gtfs with the
        # NSW_Transport key in an "Authorization: apikey <key>" header).
        "feeds": [("", "https://opendata.transport.nsw.gov.au/data/dataset/d1f68d4f-b778-44df-9823-cf2fa922e47f/resource/67974f14-01bf-47b7-bfa5-c7f2f8a950ca/download/full_greater_sydney_gtfs_static_0.zip")],
        # 2 train (Sydney Trains, Intercity, NSW TrainLink), 401 metro (Sydney Metro M1),
        # 900 light rail (L1-L4, Newcastle), 106 and 204 NSW TrainLink coaches, 700 bus
        # (Sydney and regional buses). 4 ferries, 712 school buses, 714 temporary
        # (trackwork) buses and 205 temporary coaches are left out.
        "modes": {"2": "train", "401": "train", "900": "tram", "106": "coach", "204": "coach", "700": "bus"},
        # New South Wales public holidays inside the 28 Dec 2026 to 28 Mar 2027 window and
        # the wider 2027 list, from nsw.gov.au: New Year's Day, Australia Day, Good Friday,
        # Easter Saturday, Easter Sunday, Easter Monday, Anzac Day and its additional day,
        # the King's Birthday, Labour Day, and Christmas Day, Boxing Day and their two
        # additional days. The Bank Holiday (banks only) is not a declared public holiday.
        "holidays": {
            (2026, 12, 25), (2026, 12, 26), (2026, 12, 28),
            (2027, 1, 1), (2027, 1, 26),
            (2027, 3, 26), (2027, 3, 27), (2027, 3, 28), (2027, 3, 29),
            (2027, 4, 25), (2027, 4, 26), (2027, 6, 14), (2027, 10, 4),
            (2027, 12, 25), (2027, 12, 26), (2027, 12, 27), (2027, 12, 28),
        },
        # The weekday sample must not fall between 24 December and 2 January. In that
        # period the states run altered holiday timetables and holiday trackwork, so
        # the feed has few or no trips for routes that run every other weekday (on
        # Tuesday 29 Dec 2026 the NSW feed has no Central Coast and Newcastle line
        # trains towards Newcastle, for example). A weekday outside the period is a
        # normal school-term or school-holiday weekday timetable.
        "quiet_weekday": ((12, 24), (1, 2)),
        "source": "Transport for NSW GTFS timetables (Timetables Complete GTFS)",
        "attribution": "Transport for NSW, GTFS timetables (CC BY 4.0)",
        "source_url": "https://opendata.transport.nsw.gov.au/dataset/timetables-complete-gtfs",
        "out": "client/public/fixtures/au-nsw/nsw-transit.json",
    },
}

# Two trips on the same route and stops are one pattern when every stop offset is
# within this many minutes of the pattern's average.
OFFSET_SPREAD_MIN = 3


def parse_time(text: str) -> int | None:
    """HH:MM:SS to minutes after midnight (may be 24:xx or more)."""
    try:
        h, m, s = text.split(":")
        return int(h) * 60 + int(m) + (1 if int(s) >= 30 else 0)
    except Exception:  # noqa: BLE001 - blank or malformed time
        return None


def to_date(text: str) -> datetime.date:
    return datetime.date(int(text[:4]), int(text[4:6]), int(text[6:]))


def pick_dates(
    valid_from: str,
    valid_to: str,
    today: datetime.date,
    holidays: set[tuple[int, int, int]],
    quiet_weekday: tuple[tuple[int, int], tuple[int, int]] | None = None,
):
    """One weekday, one Saturday, one Sunday inside the common validity window.

    quiet_weekday is an inclusive (month, day) range that the weekday sample must
    stay out of, for example the altered timetables between Christmas and New Year.
    It may wrap around the end of the year. Weekends are not affected.
    """
    start = max(today, to_date(valid_from))
    end = to_date(valid_to)
    picked: dict[str, str] = {}

    def ok(d: datetime.date, key: str = "") -> bool:
        if not (start <= d <= end and (d.year, d.month, d.day) not in holidays):
            return False
        if key == "wd" and quiet_weekday is not None:
            lo, hi = quiet_weekday
            md = (d.month, d.day)
            if (lo <= hi and lo <= md <= hi) or (lo > hi and (md >= lo or md <= hi)):
                return False
        return True

    for key, weekday, span in (("wd", 1, 21), ("sat", 5, 14), ("sun", 6, 14)):
        d = start
        for _ in range(span):
            if d.weekday() == weekday and ok(d, key):
                picked[key] = d.strftime("%Y%m%d")
                break
            d += datetime.timedelta(days=1)
    return picked


def active_services(cal: list[dict], cal_dates: list[dict], date: str, prefix: str) -> set[str]:
    """Service ids running on YYYYMMDD, from calendar.txt plus calendar_dates.txt."""
    active: set[str] = set()
    weekday = to_date(date).weekday()
    day_name = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"][weekday]
    for row in cal:
        if row["start_date"] <= date <= row["end_date"] and row.get(day_name) == "1":
            active.add(prefix + row["service_id"])
    for row in cal_dates:
        if row["date"] != date:
            continue
        if row["exception_type"] == "1":
            active.add(prefix + row["service_id"])
        elif row["exception_type"] == "2":
            active.discard(prefix + row["service_id"])
    return active


def read_csv(zf: zipfile.ZipFile, name: str) -> list[dict]:
    if name not in zf.namelist():
        return []
    with zf.open(name) as raw:
        text = io.TextIOWrapper(raw, encoding="utf-8-sig", newline="")
        return list(csv.DictReader(text))


def download(url: str, target: pathlib.Path) -> None:
    req = urllib.request.Request(url, headers={"User-Agent": "KoroMaps-dev-fixture/0.1"})
    with urllib.request.urlopen(req, timeout=600) as r, open(target, "wb") as f:
        while True:
            chunk = r.read(1 << 20)
            if not chunk:
                break
            f.write(chunk)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--state", required=True, choices=sorted(STATES))
    parser.add_argument("--from-zip", type=pathlib.Path, action="append", help="use already downloaded GTFS zip(s), in feed order")
    parser.add_argument("--out", type=pathlib.Path)
    args = parser.parse_args()
    cfg = STATES[args.state]
    out = args.out or pathlib.Path(cfg["out"])
    holidays = cfg["holidays"]
    modes = cfg["modes"]

    tmpdir = None
    zips: list[pathlib.Path] = []
    if args.from_zip:
        if len(args.from_zip) != len(cfg["feeds"]):
            print(f"--state {args.state} takes {len(cfg['feeds'])} --from-zip file(s)", file=sys.stderr)
            return 2
        zips = list(args.from_zip)
    else:
        tmpdir = tempfile.TemporaryDirectory()
        for i, (_prefix, url) in enumerate(cfg["feeds"]):
            target = pathlib.Path(tmpdir.name) / f"{args.state}-{i}-gtfs.zip"
            print(f"downloading {url} …", file=sys.stderr)
            download(url, target)
            zips.append(target)

    valid_from = "99999999"
    valid_to = "00000000"
    exported_parts: list[str] = []
    hands: list[tuple[str, zipfile.ZipFile, list[dict], list[dict]]] = []
    for (prefix, _url), zip_path in zip(cfg["feeds"], zips):
        zf = zipfile.ZipFile(zip_path)
        cal = read_csv(zf, "calendar.txt")
        cal_dates = read_csv(zf, "calendar_dates.txt")
        info = read_csv(zf, "feed_info.txt")
        feed_from = "99999999"
        feed_to = "00000000"
        if info:
            if info[0].get("feed_version"):
                exported_parts.append((prefix + " " if prefix else "") + info[0]["feed_version"])
            feed_from = min(feed_from, info[0].get("feed_start_date") or feed_from)
            feed_to = max(feed_to, info[0].get("feed_end_date") or feed_to)
        for row in cal:
            feed_from = min(feed_from, row["start_date"])
            feed_to = max(feed_to, row["end_date"])
        for row in cal_dates:
            feed_from = min(feed_from, row["date"])
            feed_to = max(feed_to, row["date"])
        # Days must work in every feed, so the window is the overlap of all feeds.
        valid_from = max(valid_from, feed_from) if valid_from != "99999999" else feed_from
        valid_to = min(valid_to, feed_to) if valid_to != "00000000" else feed_to
        hands.append((prefix, zf, cal, cal_dates))
    if valid_from > valid_to:
        print(f"the feeds do not overlap: {valid_from}..{valid_to}", file=sys.stderr)
        return 1

    today = datetime.date.today()
    days = pick_dates(valid_from, valid_to, today, holidays, cfg.get("quiet_weekday"))
    if len(days) < 3:
        days = pick_dates(valid_from, valid_to, to_date(valid_from), holidays, cfg.get("quiet_weekday"))
    active_by_day: list[set[str]] = []
    if len(days) == 3:
        for date in days.values():
            active: set[str] = set()
            for prefix, _zf, cal, cal_dates in hands:
                active |= active_services(cal, cal_dates, date, prefix + ":" if prefix else "")
            active_by_day.append(active)

    names = [""]
    name_id = {"": 0}

    def intern_name(text: str) -> int:
        text = text.strip()[:80]
        if text not in name_id:
            name_id[text] = len(names)
            names.append(text)
        return name_id[text]

    routes: list[list] = []
    route_index: dict[str, int] = {}
    skipped_other = 0
    stop_rows: dict[str, tuple[str, float, float]] = {}
    trips_active: dict[str, tuple[int, int, int]] = {}
    for prefix, zf, _cal, _cal_dates in hands:
        p = prefix + ":" if prefix else ""
        for r in read_csv(zf, "routes.txt"):
            mode = modes.get((r.get("route_type") or "").strip())
            if mode is None:
                skipped_other += 1
                continue
            rid = p + r["route_id"]
            if rid in route_index:
                continue
            short = (r.get("route_short_name") or "").strip()
            long = (r.get("route_long_name") or "").strip()
            route_index[rid] = len(routes)
            routes.append([short[:24], long[:60], mode, (r.get("route_color") or "").strip().lower()[:6]])
        for s in read_csv(zf, "stops.txt"):
            if s.get("stop_lon") and s.get("stop_lat"):
                stop_rows[p + s["stop_id"]] = (
                    (s.get("stop_name") or s["stop_id"]).strip()[:60],
                    float(s["stop_lat"]),
                    float(s["stop_lon"]),
                )
        for t in read_csv(zf, "trips.txt"):
            rid = p + t["route_id"]
            if rid not in route_index:
                continue
            svc = p + (t.get("service_id") or "")
            mask = 0
            for di, svcs in enumerate(active_by_day):
                if svc in svcs:
                    mask |= 1 << di
            if not mask:
                continue
            try:
                direction = int(t.get("direction_id") or "0") & 1
            except ValueError:
                direction = 0
            trips_active[p + t["trip_id"]] = (route_index[rid], mask, direction)

    groups: dict[tuple, dict] = {}
    kept_stops: dict[str, tuple[str, float, float]] = {}
    out_of_order = 0

    def flush(trip_id, trip_rows):
        if trip_id not in trips_active or len(trip_rows) < 2:
            return
        trip_rows.sort(key=lambda r: r[0])
        route_idx, mask, direction = trips_active[trip_id]
        stop_seq = tuple(r[1] for r in trip_rows)
        first_dep = trip_rows[0][3]
        if first_dep is None or first_dep >= 1440 + 240:
            return
        if first_dep >= 1440:
            # A trip that leaves at 24:00 or later runs in the early morning after
            # this service day: move it back 24 hours and file it under the next day.
            first_dep -= 1440
            next_mask = (1 | 2) if (mask & 1) else 0
            if mask & 2:
                next_mask |= 4
            if mask & 4:
                next_mask |= 1
            mask = next_mask
            if mask == 0:
                return
        offsets = []
        for seq, sid, arr, dep in trip_rows:
            t = arr if arr is not None else dep
            if t is None:
                return
            offsets.append(t - first_dep)
        dep_min = first_dep
        key = (route_idx, direction, stop_seq)
        g = groups.get(key)
        if g is None:
            g = groups[key] = {"entries": []}
        g["entries"].append((offsets, dep_min, mask, trip_id))
        for sid in stop_seq:
            if sid not in kept_stops and sid in stop_rows:
                kept_stops[sid] = stop_rows[sid]

    for prefix, zf, _cal, _cal_dates in hands:
        if "stop_times.txt" not in zf.namelist():
            continue
        p = prefix + ":" if prefix else ""
        cur_trip = None
        rows: list[tuple[str, int, int, int | None]] = []
        finished: set[str] = set()
        with zf.open("stop_times.txt") as raw:
            reader = csv.reader(io.TextIOWrapper(raw, encoding="utf-8-sig", newline=""))
            header = next(reader)
            col = {name: i for i, name in enumerate(header)}
            c_trip, c_arr, c_dep, c_stop, c_seq = col["trip_id"], col["arrival_time"], col["departure_time"], col["stop_id"], col["stop_sequence"]
            for row in reader:
                tid = p + row[c_trip]
                if tid != cur_trip:
                    if cur_trip is not None:
                        flush(cur_trip, rows)
                        finished.add(cur_trip)
                    if tid in finished:
                        out_of_order += 1
                    cur_trip = tid
                    rows = []
                if tid not in trips_active:
                    continue
                try:
                    seq = int(row[c_seq])
                except ValueError:
                    continue
                rows.append((seq, p + row[c_stop], parse_time(row[c_arr]), parse_time(row[c_dep])))
            if cur_trip is not None:
                flush(cur_trip, rows)

    # Group each stop shape, then split by running-time bucket when the spread is wide.
    patterns_all: list[dict] = []
    for (route_idx, direction, stop_seq), g in groups.items():
        entries = g["entries"]
        if not entries:
            continue
        n_stops = len(stop_seq)
        max_spread = 0
        for i in range(n_stops):
            vals = [e[0][i] for e in entries]
            max_spread = max(max_spread, max(vals) - min(vals))
        subgroups: dict[tuple, list] = collections.defaultdict(list)
        if max_spread <= OFFSET_SPREAD_MIN:
            subgroups[()] = entries
        else:
            for e in entries:
                sig = (int(round(e[0][-1] / 5.0)),)
                subgroups[sig].append(e)
        for _sig, sub in subgroups.items():
            n = len(sub)
            avg = [int(round(sum(e[0][i] for e in sub) / n)) for i in range(n_stops)]
            deps: list[list[int]] = [[], [], []]
            for offsets, dep_min, mask, _tid in sub:
                for di in range(3):
                    if mask & (1 << di):
                        deps[di].append(dep_min)
            for di in range(3):
                deps[di] = sorted(set(deps[di]))
            if not any(deps):
                continue
            idxs = [i for i in range(n_stops) if stop_seq[i] in kept_stops]
            if len(idxs) < 2:
                continue
            patterns_all.append({
                "route": route_idx,
                "dir": direction,
                "stops": [[stop_seq[i], avg[i]] for i in idxs],
                "deps": deps,
            })

    stop_index: dict[str, int] = {}
    stops_out: list[list] = []

    def sid(s: str) -> int:
        if s not in stop_index:
            name, lat, lng = kept_stops[s]
            stop_index[s] = len(stops_out)
            stops_out.append([intern_name(name), round(lat, 5), round(lng, 5)])
        return stop_index[s]

    patterns_out: list[list] = []
    for p in patterns_all:
        patterns_out.append([
            p["route"],
            p["dir"],
            [[sid(s), off] for s, off in p["stops"]],
            p["deps"][0],
            p["deps"][1],
            p["deps"][2],
        ])
    patterns_out = [p for p in patterns_out if len(p[2]) >= 2 and any(p[3:])]
    patterns_out.sort(key=lambda p: (p[0], p[1], p[2][0][0]))

    fixture = {
        "format": "michi-transit-1",
        "source": cfg["source"],
        "licence": "CC-BY-4.0",
        "attribution": cfg["attribution"],
        "sourceUrl": cfg["source_url"],
        "exported": ", ".join(exported_parts),
        "validFrom": valid_from,
        "validTo": valid_to,
        "days": days,
        "note": (
            "One weekday, Saturday and Sunday inside the feed window. routes are [short, long, mode, colour]; "
            "stops are [name, lat, lng]; patterns are [route, direction, [[stop, offsetMin], ...], wdDeps, satDeps, sunDeps]. "
            "Deps are first-stop departure minutes after midnight; trips that leave after midnight in the feed are stored as early-morning departures (00:00 to 04:00) of the next day. No live delays. Only the modes listed for the state are kept: school-only routes, ferries and temporary trackwork replacement services are left out."
        ),
        "names": names,
        "routes": routes,
        "stops": stops_out,
        "patterns": patterns_out,
    }
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(fixture, separators=(",", ":"), ensure_ascii=False))
    kb = out.stat().st_size / 1024
    counts = collections.Counter(r[2] for r in routes)
    trips_used = sum(1 for _ in trips_active)
    print(f"wrote {out} — {len(routes)} routes {dict(counts)}, {len(stops_out)} stops, {len(patterns_out)} patterns, {kb:.0f} KB, valid {valid_from}..{valid_to}, days {days}, trips in the window {trips_used}, other routes skipped {skipped_other}, out-of-order trips {out_of_order}")
    for _prefix, zf, _cal, _cal_dates in hands:
        zf.close()
    if tmpdir is not None:
        tmpdir.cleanup()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
