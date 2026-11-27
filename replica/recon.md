# Recon map: Waze (Android / iOS / CarPlay / Android Auto)

Scope: the everyday-driving core loop — search, route preview, turn-by-turn, live reroute, crowd reports, cameras, speedometer, settings. Not the social/carpool/fuel network.
For: a self-hosted, MIT-licensed, open-data navigation app ("Michi") for the user's own car and phone.
Date: 2026-11-27

Method: public Waze help centre, waze.com/about, App Store and Google Play listing pages, and public review/forum text (Waze UserVoice, r/waze, Waze community threads, Trustpilot). No app binary, no private API, no scrape, no Waze tiles, traffic or branding. No Waze account was used.

## Sources

| # | source | URL | notes |
| --- | --- | --- | --- |
| 1 | Report road hazards (help) | https://support.google.com/waze/answer/13739290?hl=en | report types: construction, car on shoulder, broken traffic light, pothole, object; "Talk to report" voice flow; auto-send after a few seconds |
| 2 | Customize your alerts (help) | https://support.google.com/waze/answer/13786535?hl=en | settings tree: Settings > Alerts and reports > Reports; per-type Show on map / Alert while driving |
| 3 | Manage camera alerts (help) | https://support.google.com/waze/answer/15758855 | speed, red light, speed+red light, stop-sign cameras; cameras come from partners and map editors |
| 4 | Manage road features alerts (help) | https://support.google.com/waze/answer/14964557 | rail crossings, traffic lights, toll booths, speed bumps, sharp curves, speed-limit changes, school zones, lane endings, narrow bridges |
| 5 | Report road closures (help) | https://support.google.com/waze/answer/13753511 | closure affects own route immediately; removed when drivers use the road again |
| 6 | Report traffic (help) | https://support.google.com/waze/answer/13740207 | heavy / standstill |
| 7 | Average speed enforcement zones (help) | https://support.google.com/waze/answer/14717826 | voice + visual alert on approach, whole-zone behaviour |
| 8 | Share your drive (help) | https://support.google.com/waze/answer/6273627 | ETA bar > Share drive > live link, arrival notification |
| 9 | Search for your destination (help) | https://support.google.com/waze/answer/6262563 | search, Search this area, voice search, saved places, Home/Work, contacts |
| 10 | Add saved places (help) | https://support.google.com/waze/answer/6262577 | +New, rename, remove; no address edit |
| 11 | Know what lane to take (help) | https://support.google.com/waze/answer/10002827 | lanes drawn at top of map, correct lane highlighted |
| 12 | Use Siri shortcuts (help) | https://support.google.com/waze/answer/9245980 | "Take me home", saved-place shortcuts, sound on/off |
| 13 | Record your own voice directions (help) | https://support.google.com/waze/answer/7388769 | per-phrase recording |
| 14 | About Waze (help) | https://support.google.com/waze/answer/6078702?hl=en | crowd-sourced positioning; "Can I use Waze without an internet connection?" is an open question, not a supported offline mode |
| 15 | waze.com/about FAQ | https://www.waze.com/about | speedometer + speed-limit chime thresholds (exact, 5%, 10%, absolute), Share drive, police/camera alert behaviour |
| 16 | Google Play listing | https://play.google.com/store/apps/details?id=com.waze | 4.3 rating, 8.67M reviews, phone/car/tablet surface claims |
| 17 | App Store listing + reviews | https://apps.apple.com/au/app/waze-navigation-live-traffic/id323229106 | review text used for complaints |
| 18 | Reroute complaints (UserVoice) | https://waze.uservoice.com/forums/59223-waze-suggestion-box/suggestions/8842072-lock-the-chosen-route | 100+ vote threads on silent rerouting |
| 19 | Residential cut-through complaint (UserVoice) | https://waze.uservoice.com/forums/59223-waze-suggestion-box/suggestions/11375028-stop-routing-traffic-down-quiet-residential-street | 432 votes |
| 20 | Data usage thread (Waze community) | https://support.google.com/waze/thread/242733680/excessive-data-usage-this-month | 1.03 GB in 17 days, user-reported |
| 21 | Battery drain thread (Waze community) | https://support.google.com/waze/thread/333091478/battery-drain | 2025 thread |
| 22 | Power drain on iOS (r/waze) | https://www.reddit.com/r/waze/comments/16ugvx5/power_drain_on_ios | phone hot, stops charging |
| 23 | Location data / insurance fear (r/waze) | https://www.reddit.com/r/waze/comments/4f7k1t/is_waze_selling_our_data_to_insurance_companies | "we are the product" |
| 24 | Secret route concern (r/privacy) | https://www.reddit.com/r/privacy/comments/1f4ed8s/is_waze_using_my_secret_route | users dislike their driving feeding others' routes |
| 25 | Location-services "always" request (UserVoice) | https://waze.uservoice.com/forums/59223-waze-suggestion-box/suggestions/9464262 | 1,740 votes, shipped 2023 |
| 26 | Trustpilot reviews | https://www.trustpilot.com/review/www.world.waze.com | wrong routing, side-road diversion |

## Core loop

Type a destination (or tap Home), see two or three routes with ETA, drive with a large next-turn banner and spoken prompts, and while driving tap one big button to report or confirm hazards, police and cameras so the next driver's route and alerts improve — for free, because the crowd is the traffic sensor.

## Screens

| ID | screen | route / how to reach | purpose | key components | states seen |
| --- | --- | --- | --- | --- | --- |
| S01 | Map + search (idle) | app open | orient, start a search | map, search bar, saved-place chips, mic, report FAB | first-run permission, located, no GPS, offline |
| S02 | Search results | tap search bar, type or speak | pick a destination | query field, result list with distance, category icons, Search this area | empty, no results, loading, recent list |
| S03 | Route preview | pick result > View routes | compare routes, choose, depart now/later | map with route lines, alternative cards (time, distance, via), Go now, Leave later | one route, traffic delay, closure on route |
| S04 | Active navigation | Go now | drive | top turn banner, lane strip, map, ETA bar, speedometer + limit, report button, mute | rerouting, off-route, GPS lost, arrived, backgrounded |
| S05 | Report menu | report button | file a report in ≤2 taps | grid of large type buttons (traffic, police, hazard, camera, closure, crash, …) | scrolled full menu, region-hidden types |
| S06 | Report confirm | tap a report type | pick subtype, send | subtype chips, countdown auto-send, cancel, add photo/comment (where offered) | no signal, duplicate warning, rate-limited |
| S07 | Report on map | tap an existing report icon | validate or reject | icon, type label, age, "There" / "Not there", comment count | own report, expired, many confirmations |
| S08 | Saved places | search bar > Saved / More | manage Home, Work, favourites | list, add, rename, remove, send location | empty, duplicate name |
| S09 | Settings root | menu > Settings | reach all settings | grouped list | — |
| S10 | Alerts and reports | Settings > Alerts and reports > Reports | per-type alert control | list of report types, toggle pair (Show on map, Alert while driving) | type unavailable in region |
| S11 | Speedometer settings | Settings > Speedometer | speed display + over-speed chime | speedometer toggle, unit, chime threshold (limit, +5%, +10%, absolute) | — |
| S12 | Voice and sound | Settings > Voice and sound | voice, volume, shortcuts | voice list, volume, Siri shortcuts, record own voice | TTS missing |
| S13 | Share drive sheet | ETA bar > Share drive | share live trip | contact/app picker, copy link, stop sharing | share active |
| S14 | Arrival | reach destination | end trip, park | arrival card, parking, end nav, trip summary | — |
| S15 | Offline / no network | airplane mode or tunnel | explain degraded state | banner, last-known map, retry | offline cold start |
| S16 | Night map | automatic or manual | low-glare driving | dark basemap, dimmed chrome | dusk auto-switch |
| S17 | Place details | tap POI | act on a place | name, address, hours, Go, save, share | closed, no data |
| S18 | Trip history / stats | menu | see past drives | list, distance, time | empty |

## Flows

```
F01 Navigate somewhere new
    S01 -> S02 (type or speak) -> S03 (compare) -> S04 -> S14
    happy path clicks: 5 (search, result, view routes, route card, Go)
    edge: no result, ambiguous result, no GPS fix, offline, toll/closure on best route

F02 Report a hazard while driving
    S04 -> S05 -> S06 -> back to S04
    happy path clicks: 3 (report, type, send) — or 1 if auto-send countdown is used
    edge: no signal (queued), moving fast (mis-tap), rate limited, duplicate at same spot

F03 Confirm or dismiss another driver's report
    S04 -> S07 -> S04
    happy path clicks: 2
    edge: already voted, report expired while open, report gone

F04 Silence camera alerts for a region
    S01 -> S09 -> S10 -> S10(camera row) -> back
    happy path clicks: 6
    edge: alert type not present in region

F05 Share ETA with someone at home
    S04 -> S13 -> share target -> S04
    happy path clicks: 4
    edge: share link revoked, no messaging app

F06 Set Home and Work
    S01 -> S08 -> add -> search -> pick -> name -> save
    happy path clicks: 7
    edge: address not in search index

F07 Voice-only start ("navigate home")
    S01 (mic or assistant) -> S03 -> S04
    happy path clicks: 2
    edge: mic permission denied, two places named alike

F08 Miss a turn / road closed ahead
    S04 -> reroute banner -> S04
    happy path clicks: 0 (automatic), but user needs a way to accept or reject
    edge: repeated reroute loop, closure behind you, tunnel with no GPS
```

## Components

| component | variants | states | used on |
| --- | --- | --- | --- |
| Map canvas | day, night, following, free-pan | loading tiles, offline tiles, GPS-lost | S01, S03, S04, S16 |
| Search field | idle, focused, voice | empty, typing, results, error | S01, S02 |
| Saved-place chip | home, work, custom | default, pressed | S01 |
| Route card | fastest, alternative, closed | selected, unselected, disabled | S03 |
| Turn banner | next turn, then-next, roundabout, exit | normal, close-manoeuvre, error | S04 |
| Lane strip | 2–6 lanes | highlighted, faded | S04 |
| ETA bar | collapsed, expanded | normal, delayed, share-active | S04 |
| Speedometer + limit | km/h, mph, over-limit | normal, at-limit, over-limit, no-data | S04, S11 |
| Primary action button | filled, tonal, danger | default, pressed, disabled, loading | all |
| Report tile | icon + label, large-target | default, selected, disabled (region) | S05 |
| Report pin | per type, clustered | fresh, confirmed, stale, own | S01, S04, S07 |
| Vote control | There / Not there | idle, voted, outvoted | S07 |
| List row | leading icon, title, trailing toggle/chevron | default, disabled | S08, S09, S10, S12 |
| Toggle | on, off | disabled, pending | S10, S11 |
| Toast / banner | info, warning, error | auto-dismiss, sticky | all |
| Sheet / modal | half, full | dragging, dismissed | S05, S06, S13 |
| Arrival card | with parking, plain | — | S14 |

## Inferred data model

```
Report      id, type (crash|hazard|police|closure|traffic|camera|school_zone|stopped_vehicle|pothole|roadwork),
            subtype, lat, lng, bearing, road_segment_id, created_at, expires_at, confirm_count,
            dismiss_count, confidence, reporter_id (pseudonymous), source (crowd|seed), status
            evidence: S05/S06/S07 report types; help #1, #3, #5, #6; expiry implied by "removed when drivers use the road again"
            confidence: high

Camera      id, kind (fixed|red_light|speed_red_light|average_speed|mobile_zone),
            lat, lng, section_start, section_end, speed_limit, direction, source, licence,
            source_url, updated_at, active
            evidence: help #3, #7; average-speed zones need a start and end, not a point
            confidence: high

SavedPlace  id, label, kind (home|work|custom), address, lat, lng, created_at
            evidence: help #10; S08
            confidence: high

RecentSearch id, query, resolved_place_id, lat, lng, used_at
            evidence: S18 history, help #9 (navigation history)
            confidence: high

Trip        id, started_at, ended_at, distance_m, duration_s, avg_speed, max_speed,
            route_geometry, destination_place_id, shared_token, share_expires_at
            evidence: S13, S14, help #8
            confidence: medium (fields inferred from the UI)

RoadSegment osm_way_id, geometry, highway_class, maxspeed, maxspeed_conditional,
            school_zone_windows, surface, access
            evidence: this is the OSM data Michi will use; Waze has an equivalent internal graph
            confidence: high (for the clone)

Device      device_id (random, rotatable), region_id, settings_json, units, accent,
            ban_status, created_at, last_seen_at
            evidence: no accounts by design; settings exist per S09–S12
            confidence: high

SpeedSample id, segment_id, speed_kph, observed_at (rounded to 15 min), heading_bucket
            evidence: Waze routes from crowd speeds (about page); Michi makes this opt-in
            confidence: medium

KiraPairing id, kira_instance_id, token_hash, scopes, created_at, revoked_at
            evidence: not a Waze feature; required by the Michi brief
            confidence: high
```

Relationships: Device 1-n SavedPlace, Device 1-n RecentSearch, Device 1-n Trip, Device 1-n Report (author), Report n-1 RoadSegment, Camera n-1 RoadSegment (or two segments for average speed), Trip 1-n SpeedSample (if opted in), Device 1-1 KiraPairing (optional).

## Feature matrix

See `features.csv`. Must: 49, should: 13, could: 5, skip: 11 (78 rows).

## Out of scope (cannot or should not be cloned)

- Waze's traffic network and its ~180M monthly users. Michi has no users on day one; crowd reports start empty and traffic is limited to opt-in samples plus official open feeds.
- Waze/Google map tiles, basemap, traffic layer, search index and places database. Michi uses OpenStreetMap + self-hosted tiles and Photon.
- Waze partner camera feeds and its editor-maintained camera database. Michi uses the Victorian published lists, OSM camera tags and crowd reports.
- Waze branding: name, logo, mascot, icons, voices, "Wazer" term, mood/car cosmetics.
- Gamification, points, ranks, map-chat, carpool, fuel prices, ads. Excluded by the brief and by the clone's positioning.
- CarPlay / Android Auto certification: platform-gated, requires vendor approval. Michi ships phone-first; car surfaces are a later, separately approved project.
- Waze account system and its cloud history. Michi has no accounts.

## Size

Screens 18, flows 8, entities 8. Hard parts: offline region packs with on-device routing plus turn-by-turn; anonymous reporting that is abuse-resistant and expires correctly; Valhalla costing and alternatives that do not reroute the user silently; camera/average-speed/school-zone alerting that is legally gated per region; a PWA that behaves like a navigation device (wake lock, foreground accuracy, no network during offline navigation).

Size: **XL** as written. Rescope to ship in order: (1) Victoria PWA vertical slice — search, route, navigate, report, speedometer on a live server; (2) offline PWA region packs (tiles, saved places, queued reports, "routing needs native app"); (3) native Android with on-device routing; (4) KIRA bridge. Each step is L on its own.
