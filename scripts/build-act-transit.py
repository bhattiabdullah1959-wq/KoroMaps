#!/usr/bin/env python3
"""Build the ACT offline public transport fixture from the Transport Canberra GTFS feed.

Source: Transport Canberra (ACT Government), GTFS static feed, published under Creative
Commons Attribution 4.0. The official download (https://transport.api.act.gov.au/gtfs/data/
gtfs/v2/google_transit.zip) needs a free API key from the ACT Government developer portal.
This script reads the same feed as republished by Transitous, a public transport data
project: https://api.transitous.org/gtfs/au-act_Transport-Canberra.gtfs.zip. The zip is a
flat GTFS feed (routes, stops, trips, stop_times, calendar). Buses are route_type 3, the
light rail is route_type 0; school-only routes (route_type 712) are left out.

Output (same `michi-transit-1` format as build-pt-fixture.py for Victoria):

    client/public/fixtures/au-act/act-transit.json

The fixture keeps one weekday, Saturday and Sunday inside the feed window: every active
trip is grouped by route, direction and stop pattern, its running times become stop
offsets, and its first-stop departure time is stored per day type. Trips that leave after
midnight (24:00 or later in the feed) are filed under the next morning's table. No live
delays are included.

    python3 scripts/build-act-transit.py                       # downloads the feed
    python3 scripts/build-act-transit.py --from-zip /tmp/act-gtfs.zip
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

GTFS_URL = "https://api.transitous.org/gtfs/au-act_Transport-Canberra.gtfs.zip"
OUT = pathlib.Path("client/public/fixtures/au-act/act-transit.json")

# route_type -> mode shown in the app. School buses (712) and anything else are skipped.
MODES = {
    "0": "tram",   # light rail (R1 Gungahlin to City)
    "3": "bus",    # Transport Canberra buses
}

# ACT public holidays inside the possible feed window (same family as VIC_PUBLIC_HOLIDAYS
# in client/src/data/fares.ts): Christmas 2026, Australia Day, Canberra Day, Easter,
# Anzac Day, Reconciliation Day and the King's Birthday 2027. A weekday, Saturday or
# Sunday pick never lands on one of these days, because a holiday runs a Sunday timetable.
HOLIDAYS = {
    (2026, 12, 25), (2026, 12, 26), (2026, 12, 28),
    (2027, 1, 1), (2027, 1, 26), (2027, 3, 8),
    (2027, 3, 26), (2027, 3, 27), (2027, 3, 28), (2027, 3, 29),
    (2027, 4, 25), (2027, 5, 31), (2027, 6, 14),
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


def pick_dates(valid_from: str, valid_to: str, today: datetime.date):
    """One weekday, one Saturday, one Sunday inside the feed's validity window."""
    start = max(today, datetime.date(int(valid_from[:4]), int(valid_from[4:6]), int(valid_from[6:])))
    end = datetime.date(int(valid_to[:4]), int(valid_to[4:6]), int(valid_to[6:]))
    picked: dict[str, str] = {}

    def ok(d: datetime.date) -> bool:
        return start <= d <= end and (d.year, d.month, d.day) not in HOLIDAYS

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
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--from-zip", type=pathlib.Path, help="use an already downloaded GTFS zip")
    parser.add_argument("--out", type=pathlib.Path, default=OUT)
    args = parser.parse_args()

    tmpdir = None
    zip_path = args.from_zip
    if zip_path is None:
        print("downloading the ACT GTFS feed …", file=sys.stderr)
        tmpdir = tempfile.TemporaryDirectory()
        zip_path = pathlib.Path(tmpdir.name) / "act-gtfs.zip"
        req = urllib.request.Request(GTFS_URL, headers={"User-Agent": "KoroMaps-dev-fixture/0.1"})
        with urllib.request.urlopen(req, timeout=600) as r, open(zip_path, "wb") as f:
            while True:
                chunk = r.read(1 << 20)
                if not chunk:
                    break
                f.write(chunk)

    with zipfile.ZipFile(zip_path) as zf:
        names_in_zip = set(zf.namelist())
        cal = read_csv(zf, "calendar.txt") if "calendar.txt" in names_in_zip else []
        cal_dates = read_csv(zf, "calendar_dates.txt") if "calendar_dates.txt" in names_in_zip else []
        info = read_csv(zf, "feed_info.txt") if "feed_info.txt" in names_in_zip else []
        exported = ""
        valid_from = "99999999"
        valid_to = "00000000"
        if info:
            exported = info[0].get("feed_version") or ""
            valid_from = info[0].get("feed_start_date") or valid_from
            valid_to = info[0].get("feed_end_date") or valid_to
        for row in cal:
            valid_from = min(valid_from, row["start_date"])
            valid_to = max(valid_to, row["end_date"])
        for row in cal_dates:
            valid_from = min(valid_from, row["date"])
            valid_to = max(valid_to, row["date"])
        today = datetime.date.today()
        days = pick_dates(valid_from, valid_to, today)
        if len(days) < 3:
            first = datetime.date(int(valid_from[:4]), int(valid_from[4:6]), int(valid_from[6:]))
            days = pick_dates(valid_from, valid_to, first)
        active_by_day = [active_services(cal, cal_dates, date) for date in days.values()] if len(days) == 3 else []
        active_any: set[str] = set().union(*active_by_day) if active_by_day else set()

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
        skipped_school = 0
        for r in read_csv(zf, "routes.txt"):
            mode = MODES.get((r.get("route_type") or "").strip())
            if mode is None:
                skipped_school += 1
                continue
            rid = r["route_id"]
            if rid in route_index:
                continue
            short = (r.get("route_short_name") or "").strip()
            long = (r.get("route_long_name") or "").strip()
            route_index[rid] = len(routes)
            routes.append([short[:24], long[:60], mode, (r.get("route_color") or "").strip().lower()[:6]])

        stops_raw = read_csv(zf, "stops.txt")
        stop_rows: dict[str, tuple[str, float, float]] = {}
        for s in stops_raw:
            if s.get("stop_lon") and s.get("stop_lat"):
                stop_rows[s["stop_id"]] = (
                    (s.get("stop_name") or s["stop_id"]).strip()[:60],
                    float(s["stop_lat"]),
                    float(s["stop_lon"]),
                )

        trips_active: dict[str, tuple[int, int, int]] = {}
        for t in read_csv(zf, "trips.txt"):
            rid = t["route_id"]
            if rid not in route_index:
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
            trips_active[t["trip_id"]] = (route_index[rid], mask, direction)

        groups: dict[tuple, dict] = {}
        cur_trip = None
        rows: list[tuple[str, int, int]] = []
        out_of_order = 0
        finished: set[str] = set()
        kept_stops: dict[str, tuple[str, float, float]] = {}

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
        "source": "Transport Canberra GTFS (ACT Government), via Transitous",
        "licence": "CC-BY-4.0",
        "attribution": "ACT Government / Transport Canberra, GTFS static feed (CC BY 4.0)",
        "sourceUrl": "https://transport.act.gov.au/contact-us/information-for-developers",
        "exported": exported or "",
        "validFrom": valid_from,
        "validTo": valid_to,
        "days": days,
        "note": (
            "One weekday, Saturday and Sunday inside the feed window. routes are [short, long, mode, colour]; "
            "stops are [name, lat, lng]; patterns are [route, direction, [[stop, offsetMin], ...], wdDeps, satDeps, sunDeps]. "
            "Deps are first-stop departure minutes after midnight; trips that leave after midnight in the feed are stored as early-morning departures (00:00 to 04:00) of the next day. No live delays. School-only routes are left out."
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
    print(f"wrote {args.out} — {len(routes)} routes {dict(counts)}, {len(stops_out)} stops, {len(patterns_out)} patterns, {kb:.0f} KB, valid {valid_from}..{valid_to}, days {days}, trips on chosen days {len(trips_active)}, school routes skipped {skipped_school}, out-of-order trips {out_of_order}")
    if tmpdir is not None:
        tmpdir.cleanup()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
