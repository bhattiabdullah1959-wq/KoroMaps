# Michi architecture

Reads `replica/recon.md` and `replica/features.csv`. This is the plan the build follows.
Date: 2026-11-27. Every version below was read from the project's own release page or package
registry in this session; the source URL and the date it was checked are in the version table.

## 0. Constraints that override the default stack

The replica-architect defaults (Next.js, managed Postgres, Stripe, Vercel) do not apply here,
because the brief fixes four things:

1. **Self-hosted on a home server.** Docker Compose, no managed services, no vendor account.
2. **Open data only.** OpenStreetMap, self-hosted tiles, self-hosted routing and geocoding.
3. **Offline first-class.** The PWA must show a map and keep saved places with no network; the
   native app must route with no network. That rules out any architecture where a cloud call is
   on the critical path.
4. **No accounts, MIT licence.** No auth provider, no email, no payments, no analytics, no
   telemetry, no third-party runtime service. GPL components are acceptable only as separate
   self-hosted services we call over HTTP (Nominatim), never linked into our code.

So the stack is small and boring: one database, one API, one static client, three geo services
in front of it. No microservices, no message bus, no queue product.

## 1. Version lock

Everything runs in containers. Pin the tag; record the digest at first deploy.

| component | pinned | licence | source (checked 2026-11-27) |
| --- | --- | --- | --- |
| Python runtime | `python:3.14.10-slim-trixie` | PSF-2.0 | python.org downloads (3.14.10, 2026-10-25); docker-library/official-images `python` |
| FastAPI | 0.162.2 | MIT | api.github.com/repos/fastapi/fastapi/releases/latest (2026-11-07) |
| PostgreSQL + PostGIS | `postgis/postgis:18-3.6` (PG 18.0, PostGIS 3.6.4) | PostgreSQL / GPL-2.0 (PostGIS) | github.com/postgis/docker-postgis README, versions 2026-10-21 |
| Valhalla | 3.9.3 | MIT | api.github.com/repos/valhalla/valhalla/releases/latest (2026-11-17) |
| valhalla-mobile | 0.6.6 | MIT | api.github.com/repos/Rallista/valhalla-mobile (release 2026-11-16) |
| MapLibre GL JS | 6.19.0 | BSD-3-Clause | api.github.com/repos/maplibre/maplibre-gl-js/releases/latest (2026-11-17) |
| pmtiles (JS) | 4.5.0 | BSD-3-Clause | registry.npmjs.org/pmtiles/latest |
| tippecanoe | 2.79.0 | BSD-2-Clause | api.github.com/repos/felt/tippecanoe/releases/latest (2025-07-24) |
| Nominatim | 5.3.3 | GPL-3.0 (service, not linked) | nominatim.org/release-history (2026-10-14) |
| Photon | 1.3.0 | Apache-2.0 | komoot/photon CHANGELOG (2026-08-07); needs OpenSearch 3.x, Java 21+ |
| Vite | 8.3.8 | MIT | registry.npmjs.org/vite/latest |
| React | 19.3.1 | MIT | registry.npmjs.org/react/latest |
| Capacitor | 8.6.2 | MIT | registry.npmjs.org/@capacitor/core/latest |
| SQLite FTS5 | platform SQLite (Android API 26+ ships ≥3.18) | Public domain | Android platform docs |

Evaluated and **not** chosen:

| candidate | verdict | why |
| --- | --- | --- |
| GraphHopper 11.1 | no | Apache-2.0 engine, but the open Android navigation SDK was retired in favour of the commercial Directions API + MapLibre Navigation SDK; the legacy nav example is unmaintained |
| Organic Maps routing core | no | Apache-2.0 code, but the shipped `.mwm` map data is under a separate non-FOSS licence that forbids rebranded redistribution; the engine is also welded to the app, not a library |
| CoMaps routing core | no | Apache-2.0 and cleaner data story, but still an app, not an embeddable router; forking it is a bigger project than wrapping Valhalla |
| OSRM | no | fast, but no dynamic costing, so no live traffic weighting and no alternatives costing |

No GPL conflict with MIT: Nominatim runs as its own container and we only speak HTTP to it.
Valhalla, valhalla-mobile, MapLibre and Photon are all permissive.

Two pins to confirm at build time, not assumed here:

- **Valhalla image.** There is no tagged official image. Michi builds Valhalla from source at tag
  3.9.3 in `deploy/valhalla/Dockerfile` (deterministic, no third-party image trust). Expect a
  20–40 min first build. The gis-ops image is a convenience alternative only if digest-pinned.
- **Test tooling.** pytest, ruff and Playwright versions are not pinned yet; they get pinned in
  `requirements-dev.txt` / `package.json` at M0 and recorded in the lock files.

## 2. Stack, one line each

| layer | choice | why |
| --- | --- | --- |
| client (PWA) | Vite 8 + React 19 + TypeScript + MapLibre GL JS 6 + pmtiles 4 | static build, no SSR, no server runtime, installable, works from a service worker cache |
| styling | plain CSS with custom properties + design tokens from `replica-design` | no Tailwind build step, tokens are the theming mechanism for the accent colour |
| native shell | Capacitor 8 + a small Kotlin plugin | reuses the PWA wholesale; the plugin exposes on-device routing and a foreground service |
| on-device router | valhalla-mobile 0.6.6 (Android AAR from Maven Central) | same engine and same tiles as the server, MIT, actively released (0.6.6, Nov 2026) |
| API | FastAPI 0.162.2 on Python 3.14 | async, typed, WebSocket support, small footprint |
| DB | Postgres 18 + PostGIS 3.6 | one store for reports, cameras, places, and the spatial queries that join them |
| auth | device bearer token, sha256-hashed at rest | no accounts, no email, no password reset, no PII |
| routing service | Valhalla 3.9.3, car costing + live traffic | turn-by-turn, lane guidance, alternatives, dynamic costing |
| geocoding | Photon 1.3.0 for typeahead, Nominatim 5.3.3 for import/reverse | Photon needs a Nominatim DB anyway; Photon is the faster query surface |
| tiles | PMTiles built by tippecanoe, served as static files with Range | no tile server process; the same archive is the offline pack |
| realtime | FastAPI WebSocket + Postgres `LISTEN/NOTIFY` | no Redis, one process at this scale |
| jobs | one worker container (`python -m michi.worker`) | expiry sweep, retention, camera import, pack build |
| tunnel | WireGuard on the host, `wg-quick` config | phone reaches the home server with no public port |
| tests | pytest + httpx, Playwright, a GPX drive simulator | matches the TEST section of the brief |

Client-to-server traffic during navigation: one WebSocket for reports, one POST per route, and
nothing else. Tiles come from the service-worker cache.

## 3. Schema

`replica/schema.sql` is the source of truth and becomes `backend/migrations/0001_init.sql`.
16 tables:

| table | purpose | key constraint |
| --- | --- | --- |
| `regions` | per-region config and legal switches | camera/police/school gates default **false**; operator must turn them on |
| `devices` | the principal; one row per install | `token_hash` unique, never the token |
| `road_segments` | OSM ways we join reports and cameras to | PK is the OSM way id; GiST on geom |
| `reports` | crowd reports | `expires_at > created_at`; GiST partial index on active |
| `report_votes` | confirm/dismiss | PK `(report_id, device_id)` — one vote per device, changeable |
| `cameras` | fixed, red light, average-speed sections, mobile zones | point XOR section geometry; provenance required |
| `school_zones` + `school_zone_windows` | zone polygon + weekly wall-clock windows | windows ordered, ISO weekday |
| `saved_places` | Home/Work/custom | partial unique indexes: one home, one work per device |
| `recent_searches` | 90-day recents | device cascade |
| `trips` | trip stats, optional geometry, share token | geometry null unless history on; share needs expiry |
| `speed_samples` | opt-in traffic input | no device column at all; 15-min bucket, 8 headings |
| `kira_pairings` | optional KIRA link | five separate boolean scopes, all default false; URL must be https or RFC1918 |
| `kira_pairing_codes` | one-time codes | hashed, expiring, single use |
| `kira_shares` | audit log of everything shared | append-only, cascade on pairing delete |
| `data_sources` | attribution shown in About | licence + URL per source |

Decisions worth stating:

- **No RLS.** There is no multi-tenant user model and the API runs as one pooled role, so row
  level security would add a second authorisation system with no threat model behind it. Instead
  every query goes through `michi.repo`, which takes `device_id` as a required argument, and a
  single `require_device()` dependency resolves the bearer token. Two rules: no route builds SQL
  by string concatenation (all statements are parametrised), and every table that is device-owned
  has `on delete cascade` from `devices` so "delete all my data" is one statement.
- **Privacy is in the columns.** Reports store a rounded point (`ST_SnapToGrid` to ~100 m) and no
  address; `speed_samples` has no device column; `trips.route_geom` is nullable and only written
  when the operator enables history; reports are anonymised (`device_id = null`) after 30 days.
- **Time.** `timestamptz` everywhere, stored UTC. School-zone windows are `time` + the region's
  IANA zone, because Victoria's windows are wall-clock and DST moves twice a year.
- **Enums over free text** for `report_type`, `camera_kind`, `status`, `vote`.
- **No money columns**, because there is nothing to bill.

## 4. API

Bearer device token on everything except `POST /devices`, `GET /health`, the public share link
and the KIRA server-to-server endpoints (mutual token + pinned key). Prefix `/api/v1`.
"device" = any valid token; "owner" = token that created the row.

| method path | does | who | input | output | flow |
| --- | --- | --- | --- | --- | --- |
| `POST /devices` | register install, mint token | anyone, IP rate-limited | `{region_id, units}` | `{device_id, token, config}` | F01 |
| `GET /health` | liveness of db, valhalla, photon, tiles | anyone | – | `{ok, services{}}` | ops |
| `GET /config` | region switches, units, sources, legal note | device | `?region` | config JSON | F01, F04 |
| `GET /search` | typeahead geocode | device | `?q&lat&lng&limit` | `places[]` | F01, F06 |
| `GET /reverse` | coordinate to address | device | `?lat&lng` | `place` | S17 |
| `POST /route` | route via Valhalla, overlay reports/cameras/zones, apply costing prefs | device | `{from,to,alternatives,avoid_residential,lock_route,depart_at}` | `routes[]` with maneuvers, lanes, limits, alerts, expiry | F01, F08 |
| `GET /reports` | active reports in bbox | device | `?bbox&since&zoom` | `reports[]` | S01, S04 |
| `POST /reports` | file a report | device | `{client_id,type,subtype,lat,lng,bearing,road_segment_id}` | `report` | F02 |
| `POST /reports/{id}/vote` | confirm or dismiss | device | `{vote: 1|-1}` | `{confirm,dismiss,confidence,status}` | F03 |
| `DELETE /reports/{id}` | withdraw own report | owner | – | 204 | F02 |
| `GET /alerts` | cameras and zones along a route | device | `?polyline&at` | `alerts[]` | S04 |
| `GET /cameras` | camera list for bbox (settings screen) | device | `?bbox` | `cameras[]` | S10 |
| `GET /school-zones` | zones active now or later | device | `?bbox&at` | `zones[]` | S04 |
| `WS /stream` | live report events + votes | device | `?bbox&since` | events | S04 |
| `GET /places` | saved places | device | – | `places[]` | F06 |
| `POST /places` | add a saved place | device | `{label,kind,address,lat,lng}` | `place` | F06 |
| `PATCH /places/{id}` | rename or move | owner | `{label,kind}` | `place` | F06 |
| `DELETE /places/{id}` | remove | owner | – | 204 | F06 |
| `GET /recents` | recent searches | device | – | `recents[]` | S01 |
| `POST /trips` | start a trip | device | `{destination_label,started_at}` | `trip` | F05 |
| `PATCH /trips/{id}` | update or end a trip | owner | `{ended_at,distance_m,duration_s,avg_speed_kph,max_speed_kph}` | `trip` | F05 |
| `POST /trips/{id}/share` | mint a read-only share link | owner | `{ttl_min}` | `{url,expires_at}` | F05 |
| `DELETE /trips/{id}/share` | revoke the link | owner | – | 204 | F05 |
| `GET /share/{token}` | public ETA and progress, no history | anyone with token | – | `{eta,progress,status}` | F05 |
| `POST /speed-samples` | opt-in batched samples | device (opt-in only) | `[{segment_id,speed_kph,heading,observed_at}]` | 202 | traffic |
| `GET /settings` | device settings | device | – | `settings` | S09 |
| `PUT /settings` | save settings | device | settings object | `settings` | S09, S10, S11 |
| `GET /privacy/export` | machine-readable export of my data | device | – | JSON | privacy |
| `DELETE /privacy/all` | delete everything, return receipt | device | `{confirm:true}` | `{deleted{}}` | privacy |
| `GET /regions/{id}/pack` | offline pack manifest: size, version, date, files | device | – | manifest | offline |
| `GET /regions/{id}/pack/{file}` | Range-served tiles / search index | device | `Range` | bytes | offline |

KIRA bridge (optional; off unless paired):

| method path | does | who |
| --- | --- | --- |
| `POST /kira/pair/start` | begin pairing, returns code + expiry | device |
| `POST /kira/pair/complete` | exchange one-time code for scoped token | device + KIRA |
| `GET /kira` | status: connected / unreachable / not paired | device |
| `PUT /kira/permissions` | the five toggles, one at a time | device |
| `DELETE /kira` | disconnect and revoke on both sides | device |
| `GET /kira/log` | what was shared, when, with which scope | device |
| `POST /kira/rpc/navigate` | KIRA asks Michi to navigate | KIRA, mutual token |
| `POST /kira/rpc/cancel` | KIRA cancels navigation | KIRA, mutual token |
| `GET /kira/rpc/eta` | KIRA reads ETA/status, only if scope on | KIRA, mutual token |
| `POST {kira}/api/v1/michi/events` | outbound: left / arriving / arrived | Michi to KIRA, retried |

Background jobs, one worker:

| job | schedule | does |
| --- | --- | --- |
| expiry sweep | 60 s | mark `expired` where `expires_at < now()`, notify WebSocket subscribers |
| confidence decay | 5 min | lower confidence on unconfirmed reports, expire at threshold |
| retention | daily | drop 30-day speed samples, 90-day recents, anonymise old reports |
| camera import | monthly, manual trigger | parse the published Victorian lists + OSM `highway=speed_camera`, upsert with provenance |
| OSM refresh | monthly, manual trigger | re-import the Geofabrik extract, rebuild tiles and Valhalla tiles, bump pack version |
| KIRA outbox | 10 s when a trip is active | deliver trip events, drop after 5 min, never block navigation |

## 5. The parts that bite

- **Daylight saving.** Victoria moves between AEST and AEDT. School-zone windows and camera
  "active" times are wall-clock. Store `time` + IANA zone, resolve with the zone at query time,
  never store a fixed offset. A test must run a window across the October and April changes.
- **Idempotency.** Reports carry a client-generated `client_id`; a unique index on
  `(device_id, client_id)` makes an offline replay a no-op instead of a duplicate pin. Votes are
  an upsert with a 5-minute change window after which the vote is final.
- **Race conditions.** Two drivers reporting the same hazard within 150 m and 10 minutes is
  normal, not abuse: the second becomes a confirm vote on the first. Duplicate detection and the
  vote insert happen in one transaction with the report row locked.
- **Rate limits.** Per device and per IP: 10 reports/hour, 60 votes/hour, 30 route requests/minute,
  5 device registrations/hour/IP. Counters are SQL over an index, not Redis. A device that trips
  the limit three times gets `banned_at` set, and the API returns 403 with no detail.
- **GPS sanity.** Reject reports from a device whose implied speed exceeds 200 km/h between two
  consecutive submissions, and reports whose point is outside the region bbox.
- **Offline replay ordering.** A queued "report" and its later "vote" must replay in creation
  order; the queue carries a monotonic client sequence number and the server rejects out-of-order
  votes for a report it has not seen yet, asking the client to retry later.
- **Offline expiry honesty.** A cached report older than its `expires_at` must render as expired
  the moment the local clock passes it, without a server round trip. Expiry is a client rule as
  well as a server rule.
- **Search ranking divergence.** Photon (online) and SQLite FTS5 (offline) will not rank the same
  way. Accept it, but keep the same normalisation (lowercase, unaccent, expand "St" → "Street")
  on both sides so the result sets are close.
- **Realtime.** WebSocket fan-out is in-process; a second API replica would need Postgres
  `LISTEN/NOTIFY` broadcast. Implement `NOTIFY` from the start, so scaling later is a config
  change. Clients reconnect with `?since=` and backfill over `GET /reports`.
- **Licences.** OSM data is ODbL: attribution visible in the app, and if the operator ever
  publishes the derived tiles or DB to the public, share-alike applies to that database.
  Victorian camera feeds: licence and update cadence must be recorded in `data_sources` at import
  time. **Not yet verified** — that is an M3 task, and the import must fail loudly if the licence
  field is missing.
- **Deletion.** `DELETE /privacy/all` deletes the device row; every device-owned table cascades.
  Reports survive anonymised, because deleting them would break other drivers' maps mid-trip.
  The receipt says exactly that.
- **No email, no analytics, no cookies.** There is nothing to deliver and nothing to track. The
  PWA uses no third-party origin; fonts and glyphs are self-hosted.
- **Battery.** Location is `watchPosition` with `enableHighAccuracy` only while a trip is active;
  the screen wake lock is released when the screen turns off; the map stops rendering on
  `visibilitychange`.

## 6. Build order

Each milestone is independently runnable and committable. M0–M4 is the shippable PWA slice.

**M0 — skeleton that runs.** Compose with `db`, `api`, `worker`, `pwa`, `valhalla`, `photon`,
`nominatim`. `GET /health` green. Migration 0001 applied. One seeded region `au-vic`.
Screens: none. Tables: all. Routes: `/health`, `/devices`, `/config`.

**M1 — vertical slice, F01.** Download the Victoria PBF, build PMTiles and Valhalla tiles, import
`road_segments`. Search → route → drive → arrive, with a plain turn banner and a speedometer.
Screens: S01, S02, S03, S04 (no reports yet), S16, S17. Tables: `regions`, `devices`,
`road_segments`. Routes: `/search`, `/reverse`, `/route`, `/settings`.

**M2 — the report loop, F02 + F03.** Big report sheet, one-tap send, confirm/dismiss, WebSocket
push, expiry sweep, rate limits, seed script with sample reports.
Screens: S05, S06, S07. Tables: `reports`, `report_votes`. Routes: `/reports` (GET, POST,
DELETE), `/reports/{id}/vote`, `/stream`.

**M3 — safety and alerts.** Cameras from the published Victorian lists + OSM tags, average-speed
sections with a live average speed, school zones with windows, per-region switches, "slow down"
voice prompt, over-speed chime.
Screens: S10, S11. Tables: `cameras`, `school_zones`, `school_zone_windows`, `data_sources`.
Routes: `/alerts`, `/cameras`, `/school-zones`.

**M4 — places, trips, share, privacy.** Home/Work, recents, trip stats, share link, delete-all,
About with attribution.
Screens: S08, S13, S14, S18. Tables: `saved_places`, `recent_searches`, `trips`. Routes:
`/places*`, `/recents`, `/trips*`, `/share/{token}`, `/privacy/*`.

**M5 — offline PWA.** Region pack manifest and Range download, service-worker tile cache, saved
places and recents offline, queued reports with sync, honest "routing needs the native app",
"live traffic unavailable".
Screens: S15 + offline states on S01, S04, S05. Routes: `/regions/{id}/pack*`.

**M6 — native Android.** Capacitor 8 shell, Kotlin plugin over valhalla-mobile 0.6.6, foreground
navigation service, on-device tiles + SQLite FTS search index, offline turn-by-turn, offline
report queue.
Screens: S04 (native), S15. Routes: none new; the plugin answers the route call locally.

**M7 — KIRA bridge.** Pairing (QR or one-time code), five scopes, audit log, outbound trip events
with a non-blocking outbox, mutual auth, unreachable handling.
Screens: new Settings > Connections > KIRA. Tables: `kira_pairings`, `kira_pairing_codes`,
`kira_shares`. Routes: `/kira*`.

**M8 — test and parity.** GPX drive simulator, voting and expiry tests, camera/average-speed/
school-zone tests, airplane-mode test, KIRA on/off test, Playwright screenshots at phone sizes,
`replica-diff` parity scoring.

## 7. Risks

1. **On-device routing is the biggest unknown.** valhalla-mobile is MIT and current (0.6.6), but
   it exposes the `route` action only. Alternatives and lane guidance come from the same Valhalla
   response, so they should work; that must be proven at M6 on a real device, not assumed. Tile
   size for Victoria is also unmeasured — if it exceeds ~350 MB the pack needs splitting.
2. **Anonymous reporting is abuse-prone by design.** No accounts means no identity to ban beyond
   a device token that can be rotated by reinstalling. Mitigation is duplicate-collapsing,
   confidence decay and short expiry, which makes spam expensive to sustain; it does not make it
   impossible.
3. **Camera data licensing and accuracy.** The Victorian lists must be checked for licence and
   update cadence before import, and the app must never imply coverage. If the licence forbids
   redistribution, the importer ships the URL and the operator fetches at build time.

## 8. Decisions (resolved 2026-11-27)

1. **Valhalla build path** — build from source at tag `3.9.3`, which exists in the official repo at
   commit `5c7f918e61306521d79cc4496d40c19c5305fa4b` (verified via the tags API; the REST
   `/releases/latest` endpoint still answers 3.9.0 from 2026-09-19, so the tag is the authority).
   `VALHALLA_IMAGE` overrides the build for anyone who prefers a prebuilt image. If 3.9.3 ever
   disappears, take the newest stable tag on `valhalla/valhalla` and record the substitution here.
2. **PostGIS** — stay on `postgis/postgis:18-3.6` for v1. Revisit 3.7 only with a planned
   dump/restore, because it drops `address_standardizer` and `postgis_tiger_geocoder`.
3. **Police reports** — on by default for `au-vic`, with a README warning and a per-region switch.
   Regions where camera-warning apps are banned ship with it off.
4. **Camera licence** — cameras import even when the licence is unconfirmed, but they carry
   `licence_status = 'unverified'` and are labelled as unverified in the app. A verified row
   requires both `licence` and `source_url` (CHECK constraint).

Next step: `/replica-design`.
