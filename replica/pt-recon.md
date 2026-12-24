# Recon map: public transport planners (Victoria, Australia)

Scope: the journey-planning core loop for public transport in Victoria — pick a destination, get a plan, read the steps, see the live status, see what the ticket costs. Not ride hailing, not real-time vehicle maps, not payments.
For: Michi, a self-hosted, MIT-licensed, open-data map app. The new "public transport mode" turns the app into a public transport planner.
Date: 2026-12-24

Method: public sources only — PTV open data pages, the PTV Timetable API v3 documentation, PTV fare pages, the Apple App Store and Google Play listings of the reviewed apps, and public review threads. No app binary, no private API, no scrape, no account of another person. No code, layout, logo, copy or data of the reviewed apps is used in Michi.

Reviewed apps (for pattern study only): PTV app, Citymapper, Transit, Moovit, Google Maps (transit directions), Rome2rio, TripGo.

## Sources for the PTV data and fares

| # | source | URL | what it gives |
| --- | --- | --- | --- |
| 1 | PTV GTFS Realtime dataset | https://opendata.transport.vic.gov.au/dataset/gtfs-realtime | feeds per mode: metro train, tram, bus, V/Line: trip updates, vehicle positions, service alerts (no bus or V/Line alerts feed) |
| 2 | GTFS-R OpenAPI (metro trip updates) | https://opendata.transport.vic.gov.au/dataset/2d9a7228-5b81-40d3-8075-ae7a3da42198/resource/0010d606-47bf-4abb-a04f-63add63a4d23/download/gtfsr_metro_train_trip_updates.openapi.json | declares header `Ocp-Apim-Subscription-Key`; the dataset text says `KeyID` (not reconciled) |
| 3 | PTV GTFS Schedule dataset | https://opendata.transport.vic.gov.au/dataset/gtfs-schedule | GTFS ZIP, 277.8 MiB, updated weekly or as needed; source of Michi's saved timetable |
| 4 | PTV Timetable API v3 | https://timetableapi.ptv.vic.gov.au/swagger/docs/v3 | `/v3/departures/route_type/{route_type}/stop/{stop_id}`, `/v3/stops/location/{lat},{lng}`, `/v3/routes`, `/v3/disruptions`, `/v3/fare_estimate/min_zone/...` |
| 5 | How to sign v3 requests | https://www.vic.gov.au/public-transport-timetable-api | HMAC-SHA1 of the path and query with the API key; `devid` in the query; hex upper-case signature; route types 0 train, 1 tram, 2 bus, 3 V/Line, 4 night bus |
| 6 | PTV access notice | https://opendata.transport.vic.gov.au/news-and-updates/consolidating-access-to-transport-apis | one free portal account per developer, API key on the profile; old Data Exchange keys ended 30 Sep 2025 |
| 7 | Fares from 1 Jan 2026 | https://transport.vic.gov.au/news-and-resources/news/public-transport-fares-from-1-january-2026 | Zone 1+2 daily cap $11.40 ($5.70 concession); weekend and public holiday $8.00 ($4.00); regional daily cap $11.40 ($5.70) |
| 8 | Half price until 1 Jan 2027 | https://transport.vic.gov.au/news-and-resources/news/public-transport-now-half-price-for-everyone | weekday daily cap $5.70 ($2.85); weekend $4.00 ($2.00), including regional trains, coaches and buses |
| 9 | Myki types and concession | https://transport.vic.gov.au/tickets-and-payments/myki/myki-types/concession | about 50% concession; Youth myki free; seniors free on weekends |
| 10 | V/Line tickets | https://transport.vic.gov.au/tickets-and-payments/vline | paper tickets and eTickets; needed for coaches and seat reservations |
| 11 | Tickets and payments | https://transport.vic.gov.au/tickets-and-payments | current caps and the half-price period |

Limits of the sources: the GTFS-R pages give 24 calls per 60 s per feed on one page and 20–27 calls per minute with a 30 s cache on another. Whether the feeds allow browser cross-origin calls is not documented, so the live check goes through the Michi relay. A PTV key is free but each user must make their own.

## Core loop

Search destination → plan (timetable, or live-checked when online) → journey detail with legs → live status per leg → ticket card. Two clicks: type a destination, pick a result.

## Screen inventory

| ID | screen | how you get there | purpose | key components | states seen in the reviewed apps |
| --- | --- | --- | --- | --- | --- |
| S01 | Search | home, search bar | find a stop, street, address or place | search input, result rows with mode glyph, distance | empty, typing, results, no result |
| S02 | Plan summary | pick a destination | the chosen journey at a glance | leave-now or leave-at time stepper, date, total time and arrival, walking time included in total, live or scheduled badge, legs strip | loading, found, walk only (short trip), none |
| S03 | Journey detail | S02 | each leg in order | walk rows with minutes, ride rows with line colour and number, towards, board and get-off stops and times, stop count, change row | direct, one change, cancellation on a leg |
| S04 | Live status | online + S03 | shows real delay, early run, cancellation | estimated time, delay minutes, "Live" badge, "as scheduled" when no live data | live, scheduled only, feed not connected, feed error |
| S05 | Ticket and fare | S03 | what the trip costs | ticket kind (myki / V/Line paper ticket / Free Tram Zone), cap for the day, half price note, source date, link | metro only, V/Line coach, mixed, free tram zone |
| S06 | Disruption notice | S03 / S04 | tells the rider what is cancelled or changed | alert row with text, affected line | none, cancel, delay |
| S07 | Saved timetable fallback | offline or no relay | keeps the planner usable | the same plan with "Saved timetable" note, day and date of the timetable | offline, outside timetable window |
| S08 | Public transport mode switch | settings | turns the app into a public transport planner | toggle in settings, a mode chip on the map | on, off, stored on the device |
| S09 | Stop and line colours | S02 / S03 | shows the line identity | line number chip in the route colour, mode glyph | train, tram, bus, coach |

## Flows

```
F01 Plan a trip in public transport mode
    S08 turn on the mode -> S01 type destination -> pick result -> S02 plan (already on public transport) -> S03 steps -> S05 ticket
    happy path: 3 clicks after typing (pick result, read plan, open ticket is on the same screen: 1 click)
    edges: no stop within 2.5 km, walk only for short trips, outside the saved timetable window, Sunday or holiday services, late night with no service
F02 Check whether the next train or tram is running late
    S02/S03 plan -> live check runs when online -> S04 per-leg badge: On time, Running 4 min late, Cancelled, or Not in the live feed -> S06 notice
    edges: relay has no PTV key, relay down, offline, stop not in live feed
F03 Read the ticket cost before travel
    S03 -> S05: myki cap for today (weekday or weekend), half price until 1 Jan 2027, V/Line coach ticket, Free Tram Zone
    edges: V/Line coach in the plan, tram only inside the Free Tram Zone, date after 1 Jan 2027
F04 Plan with no internet
    S07: saved timetable plan, day and date shown, caption says scheduled and not live
```

## Components

- Line chip: route number or short name in the route colour; text colour chosen for contrast on that colour.
- Mode glyph: train, tram, bus, coach.
- Leg row: icon rail, title, time range, stop names, stop count.
- Status badge: Live (green dot), Scheduled (grey), Late (amber), Cancelled (red).
- Ticket card: kind heading, cap lines, source line with date.
- Time stepper: Leave now, 15 minutes earlier, 15 minutes later, date and time picker.
- Mode switch: settings row with a switch; a map chip that shows the current state.

## Inferred data model

```
Plan        start, arriveMin, totalS, walkM, rideM, rides, dayIndex, dayLabel, dateNote, walkOnly
            evidence: transit.ts TransitPlan; S02, S03
Leg (walk)  metres, minutes, fromName, toName, startMin, endMin
Leg (ride)  route {short, long, mode, colour}, towards, board {name}, alight {name},
            departMin, arriveMin, stops, metres
            evidence: TransitRideLeg; S03
Stop        id, name, lng, lat                    (from GTFS Schedule)
Departure   routeType, routeShort, headsign, scheduled, estimated, delayMin, cancelled, platform
            evidence: PTV v3 /v3/departures; S04
LiveUpdate  legIndex, status (on-time | early | late | cancelled | unmatched), delayMin, estimated
            confidence: medium — derived from matching a v3 departure to a plan leg by stop, line and time
Ticket      kind (myki | vline | free-tram-zone | mixed), lines, source
            evidence: PTV fare pages; S05
```

## Feature matrix summary

| feature | priority | original | why |
| --- | --- | --- | --- |
| Public transport mode switch in settings | must | yes | the planner becomes the default mode |
| Plan by timetable, one change | must | yes | core loop |
| Day and date of the timetable always shown | must | yes | complaint: Sunday query showed Monday buses with no date |
| Live or scheduled badge on each leg | must | yes | complaint: timetable times shown as if live |
| Live check when online (relay with PTV key) | must | yes | delays and cancellations |
| Say plainly when live data is not connected | must | yes | complaint: apps guess and mislead |
| Ticket card: myki cap, V/Line paper ticket, Free Tram Zone | must | yes | "what ticket do I need" |
| No ads, no account, no paywall | must | no (reviewed apps have ads, accounts or paywalls) | top complaints: ads, sign-outs, paywalled basics |
| Works offline from the saved timetable | must | partial in reviewed apps | complaint: offline failure |
| Walking time inside the total | must | no in Google Maps | complaint: total omitted the walk |
| Low battery use: no background tracking or GPS watch | should | no | battery complaints |
| Regional trains, coaches and town buses | should | partial | complaint: missing regional coverage |
| Accessible text, large touch targets, no timer pop-ups | should | no | accessibility complaints |
| Disruption text (from the live feed service alerts or v3 disruptions) | could | yes | needs a PTV key; alerts feed has no bus or V/Line data |

## What cannot be cloned or is out of scope

- **Live PTV data without a PTV key**: PTV GTFS-R and v3 need a free key per developer. Michi ships the scheduled planner; the live check turns on when the relay has `PTV_DEV_ID` and `PTV_API_KEY`.
- **Vehicle positions on the map**: GTFS-R vehicle positions exist but the reviewed complaints about "ghost buses" show the risk of showing them as fact. Out of scope for this pass.
- **Payments (myki top-up, contactless card fare)**: out of scope. The ticket card only explains the fare rules and links to PTV.
- **PTV's own timetable and branding**: not used. Michi shows its own saved GTFS Schedule fixture and the public fare rules.
- **Real-time road closures on replacement buses**: only as good as the alert feed.

## Size

Screens: 8 new or changed states inside one planner sheet plus a settings switch. Flows: 4. Hard parts: live matching of a v3 departure to a plan leg (stop id is not in the saved fixture, so matching uses nearby stops by coordinate, line short name and scheduled time); fare rule changes on 1 Jan 2027; GTFS-R key header not reconciled in the official docs (not used: the live check uses v3 JSON, not protobuf). Size: **M** (a few days), mostly the planner sheet and the relay endpoint.

## Summary

- Core loop: destination → plan → steps → live status → ticket.
- 8 screens/states, 4 flows, 5 entities.
- Hardest parts: mapping saved-fixture legs to live v3 departures, keeping "live" honest when the feed is missing, fares that change on 1 Jan 2027.
- Out of scope: vehicle maps, payments, PTV branding.
- Next: the fix plan from the reviews is in `replica/pt-fixes.md`.
