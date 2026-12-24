#!/usr/bin/env python3
"""Build the offline public transport fixture from the official Victorian GTFS feed.

Source: Transport Victoria "GTFS Schedule" (Department of Transport and Planning),
published at https://opendata.transport.vic.gov.au/dataset/gtfs-schedule under
Creative Commons Attribution 4.0. The download is one zip holding one nested zip
per mode:

    1  Regional train (V/Line)       2  Metropolitan train
    3  Metropolitan tram              4  Metropolitan and regional town buses
    5  Regional coach (V/Line)        6  Regional bus
    10 Interstate train               11 SkyBus

This script reads folders 1, 2, 3, 4, 5 and 6 and writes a compact timetable that the
app can plan with offline:

    client/public/fixtures/victoria-transit.json

The feed holds a rolling window of dates (about three months). The fixture keeps
one representative weekday, Saturday and Sunday inside that window: every active
trip is grouped by route, direction and stop pattern, its running times become
stop offsets, and its first-stop departure time is stored per day type. Trips
that leave after midnight (24:00 or later in the feed) are kept as early-morning
trips of the next day: their departure moves back by 24 hours and they go under
the next morning's table (a weekday night feeds weekday and Saturday mornings, a
Saturday night feeds Sunday morning, a Sunday night feeds Monday morning). No live
delays or disruptions are included.

    python3 scripts/build-pt-fixture.py                      # downloads the feed
    python3 scripts/build-pt-fixture.py --from-zip /tmp/gtfs.zip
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

GTFS_URL = (
    "https://opendata.transport.vic.gov.au/dataset/3f4e292e-7f8a-4ffe-831f-1953be0fe448/"
    "resource/8af7737c-5c9e-4022-aa98-911aa04370a7/download/gtfs.zip"
)
OUT = pathlib.Path("client/public/fixtures/victoria-transit.json")

# folder -> mode shown in the app
FOLDERS = {
    "1": "train",   # regional train (V/Line)
    "2": "train",   # metropolitan train
    "3": "tram",    # metropolitan tram
    "4": "bus",     # metropolitan and regional town buses
    "5": "coach",   # regional coach (V/Line)
    "6": "bus",     # regional bus
}
# Victorian public holidays that fall inside the usual feed window (same list as
# VIC_PUBLIC_HOLIDAYS in client/src/data/fares.ts). A weekday, Saturday or Sunday
# pick never lands on one of these days, because PTV runs a Sunday timetable then.
HOLIDAYS = {
    (2026, 12, 25), (2026, 12, 26), (2026, 12, 28),
    (2027, 1, 1), (2027, 1, 26), (2027, 3, 8),
    (2027, 3, 26), (2027, 3, 27), (2027, 3, 28), (2027, 3, 29),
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


def date_key(d: datetime.date) -> int:
    return d.year * 10000 + d.month * 100 + d.day


def pick_dates(valid_from: str, valid_to: str, today: datetime.date):
    """One weekday, one Saturday, one Sunday inside the feed's validity window."""
    start = max(today, datetime.date(int(valid_from[:4]), int(valid_from[4:6]), int(valid_from[6:])))
    end = datetime.date(int(valid_to[:4]), int(valid_to[4:6]), int(valid_to[6:]))
    picked: dict[str, str] = {}

    def ok(d: datetime.date) -> bool:
        return start <= d <= end and (d.year, d.month, d.day) not in HOLIDAYS

    # Weekday: Tuesday is the quietest mid-week day (fewest special timetables).
    d = start
    for _ in range(21):
        if d.weekday() == 1 and ok(d):
            picked["wd"] = d.strftime("%Y%m%d")
            break
        d += datetime.timedelta(days=1)
    d = start
    for _ in range(14):
        if d.weekday() == 5 and ok(d):
            picked["sat"] = d.strftime("%Y%m%d")
            break
        d += datetime.timedelta(days=1)
    d = start
    for _ in range(14):
        if d.weekday() == 6 and ok(d):
            picked["sun"] = d.strftime("%Y%m%d")
            break
        d += datetime.timedelta(days=1)
    return picked


def active_services(cal: list[dict], cal_dates: list[dict], date: str) -> set[str]:
    """Service ids running on YYYYMMDD, from calendar.txt plus calendar_dates.txt."""
    active: set[str] = set()
    weekday = datetime.date(int(date[:4]), int(date[4:6]), int(date[6:])).weekday()
    day_name = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"][weekday]
    for row in cal:
        if row["start_date"] <= date <= row["end_date"] and row.get(day_name) == "1":
            active.add(row["service_id"])
    for row in cal_dates:
        if row["date"] != date:
            continue
        if row["exception_type"] == "1":
            active.add(row["service_id"])
        elif row["exception_type"] == "2":
            active.discard(row["service_id"])
    return active


def read_csv(zf: zipfile.ZipFile, name: str) -> list[dict]:
    with zf.open(name) as raw:
        text = io.TextIOWrapper(raw, encoding="utf-8-sig", newline="")
        return list(csv.DictReader(text))


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--from-zip", type=pathlib.Path, help="use an already downloaded GTFS zip")
    parser.add_argument("--out", type=pathlib.Path, default=OUT)
    args = parser.parse_args()

    tmpdir = None
    zip_path = args.from_zip
    if zip_path is None:
        print("downloading the GTFS feed (about 300 MB) …", file=sys.stderr)
        tmpdir = tempfile.TemporaryDirectory()
        zip_path = pathlib.Path(tmpdir.name) / "gtfs.zip"
        req = urllib.request.Request(GTFS_URL, headers={"User-Agent": "KoroMaps-dev-fixture/0.1"})
        with urllib.request.urlopen(req, timeout=600) as r, open(zip_path, "wb") as f:
            while True:
                chunk = r.read(1 << 20)
                if not chunk:
                    break
                f.write(chunk)

    # Pass A: calendars and the three representative dates.
    valid_from = "99999999"
    valid_to = "00000000"
    exported = ""
    calendars: dict[str, tuple[list[dict], list[dict]]] = {}
    with zipfile.ZipFile(zip_path) as outer:
        for folder in FOLDERS:
            with zipfile.ZipFile(io.BytesIO(outer.read(f"{folder}/google_transit.zip"))) as zf:
                names = set(zf.namelist())
                if "calendar.txt" not in names:
                    # Feeds without calendar.txt express all dates as exceptions.
                    cal: list[dict] = []
                else:
                    cal = read_csv(zf, "calendar.txt")
                cal_dates = read_csv(zf, "calendar_dates.txt") if "calendar_dates.txt" in names else []
                calendars[folder] = (cal, cal_dates)
                for row in cal:
                    valid_from = min(valid_from, row["start_date"])
                    valid_to = max(valid_to, row["end_date"])
                if "feed_info.txt" in names:
                    info = read_csv(zf, "feed_info.txt")
                    if info and info[0].get("feed_start_date"):
                        exported = info[0].get("feed_version") or exported
    today = datetime.date.today()
    days = pick_dates(valid_from, valid_to, today)
    # Fall back to a fixed set inside the window when today is outside it.
    if len(days) < 3:
        days = pick_dates(valid_from, valid_to, datetime.date(int(valid_from[:4]), int(valid_from[4:6]), int(valid_from[6:])))
    day_keys = ["wd", "sat", "sun"]
    date_to_day = {days[k]: i for i, k in enumerate(day_keys) if k in days}

    names = [""]
    name_id = {"": 0}
    routes: list[list] = []
    route_index: dict[tuple[str, str], int] = {}
    patterns_all: list[dict] = []
    stop_rows: dict[str, tuple[str, float, float]] = {}

    def intern_name(text: str) -> int:
        text = text.strip()[:80]
        if text not in name_id:
            name_id[text] = len(names)
            names.append(text)
        return name_id[text]

    for folder, mode in FOLDERS.items():
        cal, cal_dates = calendars[folder]
        active_by_day = [active_services(cal, cal_dates, date) for date in days.values()] if len(days) == 3 else []
        active_any: set[str] = set().union(*active_by_day) if active_by_day else set()
        with zipfile.ZipFile(io.BytesIO(zip_outer_read(zip_path, folder))) as zf:
            raw_routes = read_csv(zf, "routes.txt")
            folder_routes: dict[str, int] = {}
            for r in raw_routes:
                rid = r["route_id"]
                short = (r.get("route_short_name") or "").strip()
                long = (r.get("route_long_name") or "").strip()
                if "replacement bus" in short.lower() or "replacement bus" in long.lower():
                    continue
                if rid.endswith("-R"):
                    continue
                key = (folder, rid)
                if key not in route_index:
                    route_index[key] = len(routes)
                    routes.append([short[:24], long[:60], mode, (r.get("route_color") or "").strip().lower()[:6]])
                folder_routes[rid] = route_index[key]
            stops_raw = read_csv(zf, "stops.txt")
            stop_xy = {s["stop_id"]: (float(s["stop_lon"]), float(s["stop_lat"])) for s in stops_raw if s.get("stop_lon") and s.get("stop_lat")}
            stop_name = {s["stop_id"]: (s.get("stop_name") or s["stop_id"]).strip()[:60] for s in stops_raw}
            # Trips that run on at least one of the three days: trip_id -> (route idx, day mask, dir)
            trips_active: dict[str, tuple[int, int, int]] = {}
            for t in read_csv(zf, "trips.txt"):
                rid = t["route_id"]
                if rid not in folder_routes:
                    continue
                svc = t.get("service_id") or ""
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
                trips_active[t["trip_id"]] = (folder_routes[rid], mask, direction)

            # Stream stop_times (sorted by trip) and fold each active trip into its pattern group.
            groups: dict[tuple, dict] = {}
            # local to this folder, keyed by (routeIdx, dir, stop sequence)
            cur_trip = None
            rows: list[tuple[str, int, int]] = []
            out_of_order = 0
            finished: set[str] = set()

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
                    # A trip that leaves at 24:00 or later runs in the early morning
                    # after this service day. Move its departure back by 24 hours and
                    # file it under the next morning's table, so a trip at 00:10 is
                    # found when someone travels on that next day.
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
                    if sid not in stop_rows and sid in stop_xy:
                        stop_rows[sid] = (stop_name.get(sid, sid), stop_xy[sid][1], stop_xy[sid][0])

            with zf.open("stop_times.txt") as raw:
                reader = csv.reader(io.TextIOWrapper(raw, encoding="utf-8-sig", newline=""))
                header = next(reader)
                col = {name: i for i, name in enumerate(header)}
                c_trip, c_arr, c_dep, c_stop, c_seq = col["trip_id"], col["arrival_time"], col["departure_time"], col["stop_id"], col["stop_sequence"]
                for row in reader:
                    tid = row[c_trip]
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
                    rows.append((seq, row[c_stop], parse_time(row[c_arr]), parse_time(row[c_dep])))
                if cur_trip is not None:
                    flush(cur_trip, rows)

            added = 0
            for (route_idx, direction, stop_seq), g in groups.items():
                entries = g["entries"]
                if not entries:
                    continue
                n_stops = len(stop_seq)
                # Per-stop spread of offsets over the group.
                max_spread = 0
                for i in range(n_stops):
                    vals = [e[0][i] for e in entries]
                    max_spread = max(max_spread, max(vals) - min(vals))
                subgroups: dict[tuple, list] = collections.defaultdict(list)
                if max_spread <= OFFSET_SPREAD_MIN:
                    subgroups[()] = entries
                else:
                    for e in entries:
                        # 5-minute buckets of the end-to-end running time keep slower
                        # peak trips and quicker off-peak trips apart; raw per-stop
                        # offset buckets would split ordinary trips into hundreds of
                        # near-identical patterns.
                        sig = (int(round(e[0][-1] / 5.0)),)
                        subgroups[sig].append(e)
                for sig, sub in subgroups.items():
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
                    stop_ids = [stop_seq[i] for i in range(n_stops) if stop_seq[i] in stop_rows]
                    if len(stop_ids) < 2:
                        continue
                    # Only keep stops that have coordinates.
                    idxs = [i for i in range(n_stops) if stop_seq[i] in stop_rows]
                    # One list entry per subgroup: two groups can share a stop shape
                    # and a first-stop timing bucket while running at different times
                    # of day, and a dict keyed by shape alone would overwrite one.
                    patterns_all.append({
                        "route": route_idx,
                        "dir": direction,
                        "stops": [[stop_seq[i], avg[i]] for i in idxs],
                        "deps": deps,
                    })
                    added += 1
            print(f"folder {folder} ({mode}): {len(trips_active)} trips on chosen days, {len(groups)} stop patterns, {added} patterns, out-of-order trips {out_of_order}", file=sys.stderr)

    # Compact stops and patterns.
    stop_index: dict[str, int] = {}
    stops_out: list[list] = []

    def sid(s: str) -> int:
        if s not in stop_index:
            name, lat, lng = stop_rows[s]
            stop_index[s] = len(stops_out)
            stops_out.append([intern_name(name), round(lat, 5), round(lng, 5)])
        return stop_index[s]

    patterns_out: list[list] = []
    for p in patterns_all:
        patterns_out.append([
            p["route"],
            p["dir"],
            [[sid(s), off] for s, off in p["stops"] if s in stop_rows],
            p["deps"][0],
            p["deps"][1],
            p["deps"][2],
        ])
    patterns_out = [p for p in patterns_out if len(p[2]) >= 2 and any(p[3:])]
    patterns_out.sort(key=lambda p: (p[0], p[1], p[2][0][0]))

    fixture = {
        "format": "michi-transit-1",
        "source": "Public Transport Victoria GTFS Schedule (Department of Transport and Planning)",
        "licence": "CC-BY-4.0",
        "attribution": "Public Transport Victoria / Department of Transport and Planning, GTFS Schedule (CC BY 4.0)",
        "sourceUrl": "https://opendata.transport.vic.gov.au/dataset/gtfs-schedule",
        "exported": exported or "",
        "validFrom": valid_from,
        "validTo": valid_to,
        "days": days,
        "note": (
            "One weekday, Saturday and Sunday inside the feed window. routes are [short, long, mode, colour]; "
            "stops are [name, lat, lng]; patterns are [route, direction, [[stop, offsetMin], ...], wdDeps, satDeps, sunDeps]. "
            "Deps are first-stop departure minutes after midnight; trips that leave after midnight in the feed are stored as early-morning departures (00:00 to 04:00) of the next day. No live delays."
        ),
        "names": names,
        "routes": routes,
        "stops": stops_out,
        "patterns": patterns_out,
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(fixture, separators=(",", ":"), ensure_ascii=False))
    kb = args.out.stat().st_size / 1024
    counts = collections.Counter(r[2] for r in routes)
    print(f"wrote {args.out} — {len(routes)} routes {dict(counts)}, {len(stops_out)} stops, {len(patterns_out)} patterns, {kb:.0f} KB, valid {valid_from}..{valid_to}, days {days}")
    if tmpdir is not None:
        tmpdir.cleanup()
    return 0


def zip_outer_read(zip_path: pathlib.Path, folder: str) -> bytes:
    with zipfile.ZipFile(zip_path) as outer:
        return outer.read(f"{folder}/google_transit.zip")


if __name__ == "__main__":
    raise SystemExit(main())
