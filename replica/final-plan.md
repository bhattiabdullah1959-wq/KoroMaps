# Michi — comparison, final plan and the 17 Dec 2026 pass

Michi is a self-hosted, MIT, open-data, offline-first map. This file records what the web client
can do today, how that compares with current map apps, which car-enthusiast requests drove the
new features, what was fixed, and the ordered steps left to ship.

## Deep pass — 17 Dec 2026

Researched 49 public complaints about Google Maps, Apple Maps, Waze, Organic Maps, OsmAnd,
CoMaps and Magic Earth. Quotes and URLs are in `replica/reviews.csv`; counts and limits are in
`replica/feedback.md`; priorities and the positioning angle are in `replica/fixes.md`; bugs and
evidence are in `replica/bugs.md`; the test list is in `replica/test-plan.md`.

The main gap was ordered multi-stop routes. The web client now adds and removes stops, shows
numbered stops and waypoint pins, keeps the order the user chose, and allows up to 20 stops for
all five activities. Invite links are version 4 and carry the ordered stops; the relay validates
the shape and size, and old v1–v3 links still decode.

This pass also fixed same-point routes returning a fake distance, a non-car straight-path
shortcut that could skip a required stop, a fuel planner that could silently truncate at 32
fills, and a stale async plan that could overwrite a newer mode or stop. Public transport now
chains ordered stops and rolls over at midnight. A browser test found "Add stop" results behind
the drive sheet; `.results` now sits above the sheet.

Verified: 97 Node tests pass, build passes (`michi-shell-4e9f0e736b2a`), contrast gate 46 pairs
with 0 failing AA, and Chromium browser checks at 390 x 844 (with a 360 x 740 overflow check)
cover adds, removals, invite v4 reopen, Mountain bike, Public transport and the stale-plan race.
Still open: the 20-stop cap, no live traffic or closures, no lane guidance, Victoria only, no
physical-phone notification tap, no IPA here, and the iOS tree lacks the newer web features.
Name ideas are in `replica/names.md`; none are checked for trademark or domain availability.

## 1. Where Michi stands

| Part | State |
| --- | --- |
| Web client (`client/`) | Map with compass, zoom buttons and scale bar; search over Melbourne CBD streets, 2,416,234 Victorian street addresses, 1,188 cities/towns/suburbs/villages and 7,066 named trails (an exact name ranks first), saved Home and Work places, drive plan with distance, time and speed limits, ordered multi-stop routes (up to 20 stops, never reordered), "Prefer back roads", garage of real Australian cars, fuel range and cost, fuel-stop planner with popup, invite links, and live group drives through a self-hosted relay (`relay/server.mjs`): friends who open the invite link join a room, see each other's live position on the map, and vote on stop requests (lookout, fuel, food, stop) that pass or drop by vote; optional accounts (email + password, plus Google/Facebook when keys are set); dark mode; and five travel activities (Car, Mountain bike, Road bike, Walk, Public transport). Mountain bike, Road bike and Walk route over real OSM trails, cycleways, tracks and footpaths across Victoria; Public transport plans trains, trams, city and town buses and regional coaches from the saved timetable. Works fully offline from a saved copy after one online visit (service worker, including the address list); groups and accounts switch off offline. Installable PWA (manifest, 192/512/maskable icons, Apple touch icon). 97 Node tests pass; `npm run build` passes and writes `dist/sw.js`. |
| Data (all open, all bundled as fixtures) | Melbourne CBD OSM extract (ODbL); Victorian main roads (motorway/trunk/primary/secondary + links + numbered connectors, 80,363 ways), 2,416,234 street addresses (OSM address nodes, 16 Dec 2026) and 1,188 cities, towns, suburbs and villages (OSM, ODbL, 15 Dec 2026); Victorian trails, cycleways, tracks and footpaths (OSM, ODbL, 286,719 ways + 7,066 named trail heads, 15 Dec 2026); Victorian public transport timetable (PTV GTFS Schedule, CC BY 4.0, 1,057 routes, 28,271 stops, 7,016 patterns incl. Melbourne and regional town buses, valid 9 Dec 2026 – 14 Mar 2027); fuel prices for 1,741 Victorian stations (State of Victoria via Service Victoria, CC BY 4.0, snapshot 14 Dec 2026, prices updated 13 Dec 2026); 22,732 car variants 1990–2026 (14,250 from the Australian Government Green Vehicle Guide API for 2004–2026 and 8,482 from the Fuel Consumption Guide 1986–2003 CSV filtered to 1990–2003, CC BY 4.0, retrieved 22 Dec 2026). |
| iOS client (`ios/`) | SwiftUI tree written and reviewed; the 16 non-UI Swift files and 3 test files compile and pass 14 tests on Linux with Swift 6.2 against stand-in modules, but it has never been compiled with Xcode (no Mac in this environment). It does not have the garage, fuel stops, invites, group drives, accounts, dark mode, activities, trails or transit yet. A GitHub Pages download page (`site/`) and a `publish-pages` job in `.github/workflows/ios-ipa.yml` are ready to publish the unsigned IPA; the workflow has not run and no IPA was built here. |
| Backend | A self-hosted relay (`relay/`, Node built-ins only): in-memory group rooms and optional accounts saved to `relay/.data/accounts.json` (git-ignored). No database, no third-party runtime request; Google/Facebook sign-in calls their OAuth endpoints only when the owner sets those keys. The full M0 backend (PostGIS, Valhalla, Photon, PMTiles) is not started. |

Verified in the cloud browser at 390 × 844 (Chromium):

- Mildura 561 km, about 5 h 41 min, 127 km of freeway. 2005 Subaru Impreza WRX (Premium 95,
  10.9 L/100 km, 60 L tank, 550 km range): popup "One tank is not enough"; accepted plan stops at
  APCO Kangaroo Flat (Premium 95 188.3 c/L, 153 km along, 21 m off route), put in 16.6 L for
  $31.35.
- 2012 Holden Calais LPG (12.3 L/100 km, 60 L tank, 488 km range): one stop, APCO Kangaroo Flat
  (LPG 99.9 c/L), 18.8 L for $18.77.
- 5 L tank (41 km range): popup with a plain failure reason ("No station selling Liquefied
  Petroleum Gas with a published price is within reach of the fuel left (about 41 km), so Michi
  cannot plan fuel stops for this drive.") and a single Close button; no stop is invented.
- Swanston Street 1.7 km: no popup, "One full tank covers this drive, arriving with about 4.8 L."
- Garage: search "hilux 2024" (5 results), "2005 wrx" (1 result), tank validation (3 L rejected),
  optional nickname, switch active car, remove, survives reload (localStorage).
- Invite: link copied, opened cold in a fresh tab with an empty garage — drive opens with "You
  were invited to this drive.", "Prefer back roads" on, correct destination heading; closing the
  plan clears the hash.
- Follow-up (15 Dec 2026, second pass): reopening my own invite link after a reload shows the saved name
  (Driver, or the name I set, or the account name) instead of Guest; renaming to Mat and reloading keeps Mat.
- Mountain bike on Exhibition Street: 430 m, about 2 min at 16 km/h; speed limits and the back-roads
  switch hidden, card reads "Average pace 16 km/h · Motorways left out". Road bike about 1 min at
  22 km/h; Walk about 5 min at 5 km/h; Car about 1 min with speed limits back. Mountain bike to
  Geelong shows "No mountain bike route to Geelong on this map…" because the saved roads there are
  motorways. The invite line follows the mode ("Walk to Exhibition Street · 430 m").
- Dark mode: the moon/sun button switches the whole app and the map to the night palette (ground
  #0E141B, card #161F29, route #5AA2FF; labels and pins still readable), survives a reload, and the
  Account sheet's Appearance control offers Auto / Light / Dark. Contrast tool: 45 light pairs and
  46 dark pairs, 0 failing AA.
- Account: created on the relay (name, email, 8+ character password); signed out and back in (a wrong
  password shows "That email and password do not match an account."); renamed to Mat Rider and the
  name carried into a group drive and across a reload. Google and Facebook buttons are visible but
  disabled with a note, because this preview relay has no keys for them.
- Offline reload with the relay stopped still opens the saved map, shows the Offline notice, keeps
  the chosen theme, and the Account sheet explains that sign-in needs the internet.
- Trails and public transport (15 Dec 2026, third pass): Mountain bike to Warburton Rail Trail
  40.0 km, about 2 h 30 min, 12.8 km off-road; Walk to Main Yarra Trail 2.2 km, 27 min, 1.4 km
  off-road; search shows "Warburton Rail Trail · Cycleway · Victoria" and "Warburton · Town ·
  Victoria" among the results; trail network lines (green paths, brown rough tracks) are drawn
  on the map. Public transport to Geelong: about 1 h 46 min, arrive 21:38 — walk 250 m to Town
  Hall Station 19:52–19:55, Sunbury train 20:03→20:26 Sunshine, "Change at Sunshine Station",
  Geelong train 20:35→21:27 Geelong Station, walk 850 m; numbered stop pins 1–4 on the map.
  Offline with the relay stopped: the same mountain bike route and Geelong plan come from the
  saved trail and timetable files.

Screenshots: `replica/build/shots/final-*.png`.

## 2. Comparison with current map apps

Only claims from the apps' official pages are listed; anything the research could not confirm is
marked "not verified".

| Feature | Michi (web, today) | Waze | Google Maps | Apple Maps | Organic Maps | OsmAnd | Magic Earth | TomTom GO | CoPilot |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Open data only, no account | Yes (OSM, GVG, Service Victoria) | No | No | No | Yes (OSM) ([site](https://organicmaps.app/)) | Yes (OSM) ([routing](https://docs.osmand.net/docs/user/navigation/routing/osmand-routing/)) | No | No | No |
| Offline maps | Fixtures bundled with the app (covered area only); real offline tiles still to do | Not verified | Downloadable areas ([help](https://support.google.com/maps/answer/6291838?hl=en)) | Downloadable maps ([support](https://support.apple.com/en-us/105084)) | Yes | Yes ([docs](https://docs.osmand.net/docs/user/navigation/setup/route-navigation/)) | Yes ([site](https://www.magicearth.com/offline-maps)) | Yes ([TomTom](https://www.tomtom.com/newsroom/product-focus/go-navigation-app-premium-experience)) | Yes ([compare](https://copilotgps.com/en-us/compare-features)) |
| Share a drive | Invite link with a room code: friends join a live group drive, see each other's live position on the map, and vote on stop requests (lookout, fuel, food, stop); accepted stops are placed along the route. Needs your own relay; no accounts | Share live drive progress and arrival ([help](https://support.google.com/waze/answer/6273627?hl=EN)) | Share trip progress and ETA ([help](https://support.google.com/maps/answer/15437054?co=GENIE.Platform%3DiOS&hl=en)) | Not verified | No | No | No | Not verified | Not verified |
| Fuel prices along the route | Cheapest station for the car's fuel on the route, off-route distance, litres to buy, cost; 24 h behind the pump | Users update prices, sort by price ([help](https://support.google.com/waze/answer/13739802), [help](https://support.google.com/waze/answer/6274027?hl=en)) | Not verified | Not verified | No | Not verified | Not verified | Premium live fuel prices on supported GO services ([TomTom](https://www.tomtom.com/en_gb/navigation/maps-services/premium-services)) | Not verified |
| Plan built around your car | Year/make/model/variant from the official list; fuel type, L/100 km, tank entered by driver, range, litres, cost, stops | No | Eco-friendly routes in some regions ([help](https://support.google.com/maps/answer/11470237?hl=en)) | No | No | Car and truck profiles ([docs](https://docs.osmand.net/docs/user/navigation/routing/osmand-routing/)) | No | Not verified | Car, RV and truck navigation ([compare](https://copilotgps.com/en-us/compare-features)) |
| Avoid freeways | "Prefer back roads": x4 time penalty on motorways; says how much freeway is still used | "Avoid freeways" setting ([help](https://support.google.com/waze/answer/6262566?hl=en)) | Avoid highways ([help](https://support.google.com/maps/answer/144339?hl=en-en&ref_topic=3292869)) | Not verified | Not verified | Not verified | Not verified | Not verified | Not verified |
| Reports | Web: not built; the placeholder button was removed 16 Dec 2026. iOS: local queue only | Hazards and road reports ([help](https://support.google.com/waze/answer/13739290)) | Traffic incidents ([help](https://support.google.com/maps/answer/9770907?hl=en)) | Incidents ([support](https://support.apple.com/en-us/105024)) | No | No | Live traffic and incidents, by region ([site](https://www.magicearth.com/traffic)) | Warnings in AmiGO ([support](https://help.tomtom.com/hc/en-us/articles/360013957659-Warnings-in-the-AmiGO-app)) | Not verified |
| Live traffic | No (time from speed limits; stated in the sheet) | Yes | Yes | Yes | No | No | Yes | Yes | Not verified |
| Scenic routes, road-quality routing, trip log | No (listed in §5) | Not verified | Not verified | Guides ([apple.com](https://www.apple.com/maps)) | No | No | No | No | No |

What this means: Michi is not a full Waze or Google Maps replacement. It is the only one here that
plans the drive around a specific car from a published government list using government fuel
prices, and it is honest about what it does not know (no traffic, delayed prices, no live sharing).
The gaps that matter most for daily use are live traffic, real search/routing beyond the fixtures,
and reports that actually send.

## 3. Car-enthusiast requests found online

| Request | Source | What was done |
| --- | --- | --- |
| Cheapest petrol stations along a route, for the fuel the car takes | [r/drivingUK, 14 Dec 2025](https://www.reddit.com/r/drivingUK/comments/1pm2zf3/apps_that_show_fuel_prices_along_your_route) | Built: garage → popup when one tank is short → cheapest reachable station(s) selling the car's fuel, with litres, cost and off-route detour; marks stops on the map. |
| Avoid highways actually avoids highways | [r/GoogleMaps, 8 Oct 2025](https://www.reddit.com/r/GoogleMaps/comments/1o1ckgy/avoid_highways_still_takes_me_on_highways_any) | Built as "Prefer back roads" (x4 motorway time penalty). A hard ban would disconnect the CBD from every town on this road network, so it is a preference, and the sheet still reports the freeway kilometres left in the route. |
| Fuel use and trip cost while planning | [r/roadtrip, 25 Feb 2025](https://www.reddit.com/r/roadtrip/comments/1iy7q88/app_that_uses_gps_to_record_route_for_display_on) (tracks mileage, time and fuel; not a single-app request) | Built: range on a full tank, litres for the drive, cost at the cheapest station, litres and cost bought on the way. |
| Route suggestions that weigh road quality | [r/GoogleMaps, 19 Aug 2025](https://www.reddit.com/r/GoogleMaps/comments/1mucwvc/new_feature_request) | Deferred: needs road-surface data and reports that reach a server. |
| A general "road defect" hazard type | [r/waze, 30 Jul 2026](https://www.reddit.com/r/waze/comments/1vazfjp/road_defect_option_for_hazard) | Deferred: belongs with the iOS report types and the report backend. |
| Scenic routes | [r/roadtrip, 24 Jul 2024](https://www.reddit.com/r/roadtrip/comments/1eaq0ey/which_gps_apps_are_the_best_for_scenic_routes) | Deferred: needs OSM scenic/landuse data or Valhalla costing options. |

These are the requests that "make sense" inside Michi's rules (open data, no accounts, no invented
figures). Features that would need a live service or tracking were left for later and listed below.

## 4. What changed in this pass

New modules: `client/src/data/geo.ts`, `network.ts` (Dijkstra over the road graph, oneway
handling, speed limits, freeway cost, projection onto the route), `fuel.ts` (range, stations on
route by fuel code, stop planner), `cars.ts` (search over the car list), `invite.ts` (base64url
invite in the URL hash), `garage.ts` (localStorage). New screens: `DriveSheet`, `FuelAlert`,
`GarageSheet`, `InviteSheet`. `MapScreen`, `useMap`, `style`, `SearchResults`, `icons`, `app.css`
updated. Data scripts `scripts/fetch-victoria-roads.py`, `fetch-fuel-prices.py`,
`fetch-vehicles.py`; fixtures in `client/public/fixtures/`. Tests in `client/tests/`
(`npm test`, 22 tests).

Rules the planner follows:

- The car starts on a full tank.
- A stop is only a station on the route (≤ 2 km off) that publishes a price for the car's fuel.
- Reachable means the fuel left gets you there. Among reachable stations Michi prefers the
  cheapest one from which a full tank reaches the destination (so it never adds 4 L at a station
  30 km in when one later stop does the job). If none can finish, it fills up at the cheapest
  reachable one and repeats. It buys just enough when that is less than a full tank.
- No price, no stop. If the plan fails, the popup and sheet say why with a distance, and no
  station is shown.

Issues found and fixed in this pass:

1. Car list: the GVG API's year filter returns 758 pre-2004 rows; the feed also carries 5 plug-ins
   labelled as ordinary hybrids with 1.8–2.5 L/100 km, one 2006 Peugeot row with 701 L/100 km,
   and many entries repeated with different display ids. `fetch-vehicles.py` now keeps 2004–2026
   and 3–30 L/100 km and collapses entries with the same year, make, model, variant, fuel and
   figure: 17,724 rows down to 14,246 cars.
2. Fuel planner stopped 31.6 km into a drive at a station 1.9 km off route to add 3.9 L (saving
   3 cents, adding a detour and a stop). Fixed with the "can finish" preference above; the same
   drive is now one stop.
3. Failure text named a station from the discarded stop list ("reachable from Kuppers Fuel Stop")
   while showing no stops. Rewritten to name only the distance the fuel left covers.
4. The drive sheet grew to 83 % of the screen once a car and stops were shown, hiding the map and
   the stop markers. Capped at 58 % with a scrolling body; the map now fits the route above the
   sheet's measured height (`ResizeObserver` → `bottomPad`).
5. The fuel popup appeared while the garage was open, and accepting it left the garage covering
   the plan. Accepting now always returns to the drive sheet; a failed plan also opens the popup
   (it previously only showed in the sheet), with a single Close action.
6. Invite links lost the road class, so an invited main road would open as "Street, Melbourne".
   The invite now carries `klass` (old 6-field links still open), applies on `hashchange` too, and
   closing the plan removes `#drive=` from the address bar.
7. Three of the four new test suites had wrong expectations (metres vs kilometres, degrees vs
   metres, a synthetic graph where the motorway was not actually faster). The tests were corrected
   against computed values; no assertion was weakened. One test message was updated with the new
   failure wording.
8. Settings applied during this pass: "Prefer back roads" resets an accepted stop plan when
   toggled (the route changed, so the fuel plan is re-checked and the popup can show again).

Design and source rules kept: no gradients, no shadows on panels, accent `#FFD24A` used for the
primary action or active state, no emoji, controls ≥ 48 px, stationary text ≥ 13 px and body
16 px, every warning carries an icon and text, every data source named on screen. Contrast gate:
22 pairs, 0 failing AA. Icon `--check` and workflow check pass.

### Offline mode (follow-up, 15 Dec 2026)

- `npm run build` now runs `scripts/build-sw.mjs`, which reads the built files, hashes them (plus the
  worker template) into a cache name and writes `dist/sw.js` from `scripts/sw-template.js`. The
  worker saves the page, JS, CSS, fonts and every fixture (15 files, about 12 MB) on the device.
  Pages come fresh from the network when it answers with an HTML page; any other answer (dead
  network, proxy 502 JSON) falls back to the saved page. Assets and data are read from the saved
  copy first. `ignoreVary` is set because proxies add `Vary: Origin`, which otherwise hid the saved
  copy from module-script requests. Old caches are deleted on activate.
- `main.tsx` registers `/sw.js` in production builds only. `App.tsx` now has a real network state:
  `online` / `offline` browser events plus a HEAD probe to `/favicon.svg` (left to the network by
  the worker) at start, every 20 s while visible and when the tab becomes visible. That detects a
  dead internet behind working Wi-Fi, where `navigator.onLine` stays true. `?state=offline` stays
  as the dev-only screenshot switch.
- Offline UI and behaviour: top notice (now "Using the map saved on this device. Drives, rides,
  walks, the saved timetable and speed limits work. Group drives need the internet."; the Report
  button was removed on 16 Dec 2026); Invite buttons disabled with an always-visible note above the footer ("Offline drive. It uses the map, fuel
  prices and speed limits saved on this device. Group drives need the internet."); an open invite
  sheet falls back to the drive when the network drops; the fuel note says it is the saved copy.
  Search, route planning, garage, fuel popup, fuel stops and stop markers all keep working from
  the saved copy. An invite link that is already in the address bar still opens its drive (it is
  only text in the link).
- Speed limits: `route()` now carries `speedLimits` (km/h and metres under each limit, lowest
  first, short links under 50 m left out) and the drive sheet shows "Speed limits on this drive: 40,
  50, 60, 80, 90, 100, 110 km/h". This is the guidance offline mode keeps; it comes from the same
  saved map.
- Verified with the preview server process killed: reload boots from the cache, map draws with
  street labels and the position dot, no console errors except the probe's failed request; the
  Mildura drive opened, the fuel popup appeared, APCO Kangaroo Flat showed as stop 1 on the map
  and in the list, the speed limits row read "40, 50, 60, 80, 90, 100, 110 km/h", Invite was
  disabled; garage search for "hilux 2024" returned cars from the cache. After restarting the
  server, an `online` event brought back online state and a working Invite sheet. Screenshots:
  `replica/build/shots/final-offline-*.png`.
- Found and fixed while testing offline: (1) a production build had no MapLibre worker, because
  MapLibre looks for it next to its own module and after bundling that path does not exist, so
  the built app showed a blank map (dev was fine). `useMap.ts` now imports the worker with Vite's
  `?url` and calls `setWorkerUrl` in production; the worker is precached with the other assets.
  (2) The cache miss caused by `Vary: Origin` (see above). (3) Navigation fell back to the saved
  page only on a network error, not on a proxy error response.
- Not offline: creating or opening group-drive invites (the sheet is blocked and the buttons are
  disabled) and anything live. A first-ever visit needs the internet once to save the
  files. The dev server (`npm run dev`) does not register the worker; try offline with
  `npm run build && npx vite preview --port 3000` in the built app.

### Live group drives (follow-up, 15 Dec 2026)

- `relay/server.mjs` is a self-hosted group-drive relay written with Node built-ins only: no
  accounts, no database, no third-party service. Rooms live in memory while people are
  connected. It speaks Server-Sent Events (`GET /api/group/:room/events`) for room state and
  small JSON POSTs for position, stop requests and votes. With `STATIC_DIR` it also serves the
  built client, so one process runs the whole web app: `PORT=3000 STATIC_DIR=client/dist node
  relay/server.mjs`. Dark mode, accounts and activities were checked in the same 390 × 844
  Chromium window; they were not checked on real devices or in other browsers. In dev, `npm run relay` starts it on 8787 and Vite passes `/api` through.
- **Live positions.** The invite link now carries a room code (invite version 2; links without a
  room still open the drive without a group). Opening the Invite sheet creates the room, puts the
  code in the link and joins the host; a friend who opens the link joins the same room. Every
  member sends their position from the browser's location when allowed, otherwise the start of
  the route (the dev map's fixed position), and fetches it at most every few metres. Friends are
  drawn on the map as coloured initials pins with their name; you are the cobalt dot. The group
  sheet lists everyone, with "Live" or "Waiting".
- **Stop requests.** Any member can ask for a Lookout, Fuel station, Food or Stop at a point on
  the map: the picker shows the kind of stop at the top, a dashed amber pin snapped to the route
  and "x km along the route" at the bottom. Sending it opens a vote card in the group sheet with
  the along-route distance, counts and Accept/Decline buttons (the requester does not vote on
  their own request; a voter can change their mind while the vote is open).
- **Vote rule** (`relay/decide.mjs`, tested): the request is accepted when at least as many
  people accept as decline, and declined when more people decline than accept. It settles when
  everyone other than the requester has voted, or earlier when the missing votes cannot change
  the result. So with two people the one other vote decides; with four people one accept and two
  declines drops the stop; a 1-1 split with everyone voted passes.
- **Results.** An accepted stop is placed on the map along the route (a cobalt circle with the
  stop's icon) and listed in the drive sheet under "Stops from the group" with how far along and
  who asked. A declined stop never reaches the map. The requester gets a popup either way:
  "Stop request declined — More people declined your Lookout stop than accepted it, so it was
  dropped from the drive. 2 declined, 1 accepted." or "Stop added to the route". Decided requests
  stay in the group sheet under "Decided".
- The drive sheet header shows a group chip with the number of people in the drive; it opens the
  group sheet, where you can change your name. The Invite sheet now says that friends who open
  the link appear on your map and you on theirs, and that positions and votes go only to your
  Michi relay. The service worker never caches `/api/`; offline the group chip, group sheet and
  picker are hidden, Invite stays disabled, and the offline note still says group drives need
  the internet.
- Verified in the built app (served by the relay) at 390 × 844: host creates a link with room
  `w3z2zw5wtoq5`; three other members joining the same relay appear as pins on the host map and
  the host's position reaches them (member roles, positions in the relay state); picker + request
  (Lookout, 46.2 km along); with one accept and two declines the requester gets the declined
  popup and nothing is added; with two accepts the stop appears on the map and in the drive
  sheet; the host accepts a request from another member and declines another, with the counts in
  the history; opening the invite link itself joins the room as a member and shows the others;
  reloading with the relay stopped falls back to the offline saved copy; starting the relay and
  an `online` event rejoins the group. `client/tests/group.test.ts` covers the vote rules, the
  along-route snapping and the relay end to end (positions, votes, early settle, rejected
  strangers and bad input). Screenshots: `replica/build/shots/final-group-*.png`.

### Accounts, dark mode and travel activities (follow-up, 15 Dec 2026)

- **Remembered names.** `rememberedName()` saves the fallback the first time a person hosts ("Driver")
  or joins by link ("Guest"), so reopening your own invite link after a reload, or hosting again,
  keeps the name you had. A rename is saved too; a signed-in account's name wins and is saved on
  sign-in. (Before this, the fallback was set in memory only, so a reload turned the host into a
  new "Guest".)
- **Accounts (optional).** `relay/auth.mjs` adds email + password accounts (salted scrypt hashes,
  30-day HttpOnly SameSite=Lax session cookie) and Google/Facebook OAuth. Accounts and sessions
  live in `relay/.data/accounts.json` (git-ignored; `ACCOUNTS_FILE` changes the path; delete the
  file to reset). Endpoints: `GET /api/auth/config`, `POST /api/auth/register|login|logout`,
  `GET|PATCH /api/auth/me`, `GET|PUT /api/auth/sync`, `GET /api/auth/oauth/:provider/start|callback`. The Account sheet
  (person button in the search bar, or your initials when signed in) creates an account, signs
  in and out, renames you, and holds the Appearance control. Google sign-in turns on with
  `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET`, Facebook with `FACEBOOK_CLIENT_ID` +
  `FACEBOOK_CLIENT_SECRET`; `PUBLIC_URL` sets the OAuth redirect base when it differs from the
  request host. Without keys the buttons stay visible, disabled, with a note that says what the
  relay owner must add. An account stores your name, email, garage and saved Home/Work
  (added 20 Dec 2026); the theme, group rooms and rides stay on the device. Signing in with
  Google using the email of an email account links the
  two; a password sign-up cannot claim an email that already has an account.
- **Dark mode.** `client/src/styles/tokens.css` gains a `[data-theme="dark"]` block for the same
  roles, and `replica/design/tokens.json` carries `color-dark` and `pairs-dark`; `contrast.py`
  checks both sets (45 light pairs, 46 dark pairs, all AA). `client/src/data/theme.ts` stores
  Auto / Light / Dark in localStorage, follows the device on Auto and updates
  `<meta name="theme-color">`. The map has a night palette (`MAP_PALETTES` in
  `client/src/map/style.ts`); `applyMapTheme` repaints existing layers in place, so switching
  never reloads the style, route or fitted bounds. A moon/sun button on the home screen toggles
  light and dark in one tap; the Account sheet has the full three-way control. Text and icons on
  light surfaces now use `--primary-ink`, and `--primary` is kept for fills, outlines and primary
  buttons, so both themes keep readable contrast.
- **Travel activities.** `client/src/data/activity.ts` defines Car, Mountain bike (16 km/h), Road
  bike (22 km/h) and Walk (5 km/h). The drive sheet has a "Travel by" chip row; switching mode
  keeps the destination and recalculates the route. Non-car modes leave motorway edges out
  (`noMotorways`), minimise distance and take their time from the stated pace (`fixedSpeedKph`),
  so speed limits, the back-roads switch, fuel and the fuel popup are hidden and a pace/motorway
  card is shown instead. Invite version 3 carries the activity (older links still open as a car
  drive). The saved map has roads only — no trails, cycleways or footpaths — so the app says so:
  "The saved map has no dirt trails yet, so this ride keeps to public roads and leaves out
  motorways." In the CBD that gives real rides and walks on the street network (76 of 80 named
  streets have a motorway-free route); towns reached only by motorway show an honest "No mountain
  bike route …" message. Tested in `client/tests/activity.test.ts` with a motorway-versus-street
  graph.
- **Tests.** 49 Node tests pass (13 new: 6 accounts, 4 activities, 2 theme/name, 1 invite v3).
  Relay end-to-end account tests cover register, login, rename, sign-out, persistence across a
  restart, OAuth start/callback with a stubbed provider, state replay refusal, open-redirect
  refusal, unconfigured providers and Facebook. Screenshots:
  `replica/build/shots/final-{account,dark,activity,group}-*.png`.

### Outdoor trails and public transport (15 Dec 2026)

- **Trail fixture.** `scripts/fetch-victoria-trails.py` (pyosmium on a Victoria OSM PBF; Overpass
  is blocked from this VM) writes `victoria-trails.json` (286,719 ways, 7,066 named trails, 10.1
  MB) and `victoria-trail-heads.json` (1.2 MB): cycleways, paths, footways open to bikes or named,
  steps, bridleways, pedestrian streets, usable tracks, and primary–tertiary / unclassified /
  link connector roads. Each way is an encoded polyline (5 decimals) with a kind, flag bits
  (rough, no bikes, no walkers, one-way, reversed) and a name slot. `client/src/data/trails.ts`
  decodes it into road features and off-road map lines; named trails ≥ 2 km appear in search as
  `kind: 'trail'` with a kind label ("Cycleway, Victoria").
- **Compact graph.** `client/src/data/fastgraph.ts` builds a chain graph in the browser: 403,536
  junction/end nodes, 484,286 edges with their shapes, CSR typed-array adjacency, grid lookup
  (1.4 s build, 60–280 ms statewide routes, ~600 MB RSS in Node — versus 3.4 s build, 1–2.8 s
  routes and ~960 MB for the per-point graph). Same rules as `network.route` for non-car modes:
  no motorways; mountain bikes skip no-bike footways and riding against one-way streets; road
  bikes also skip rough tracks and steps; walkers skip barred paths and may go against one-way
  streets. Off-road edges are weighted 0.7 / 0.85 / 0.8 (mountain bike / road bike / walk) so
  trails are chosen over a main road up to ~40% longer; reported metres and time are true
  length, and `offroadM` drives the sheet's "Off-road" stat. Multi-candidate start (12 nodes,
  1 km) and goal (32 nodes, 2.5 km) keep rides and walks connected to the network.
- **Public transport.** `scripts/build-pt-fixture.py` builds `victoria-transit.json` from PTV's
  official GTFS Schedule (regional train, metro train, tram, city and regional town buses,
  regional coach and regional bus), one representative weekday/Saturday/Sunday (15, 19, 20 Dec
  2026). `client/src/data/transit.ts` plans at the current Melbourne time: direct ride or one
  change (same stop or ≤ 200 m walk, 2-minute buffer), walking legs straight-line × 1.2 at
  4.8 km/h, walk-only for trips within 2.5 km when no ride is quicker, every stop within 2.5 km.
  `DriveSheet` shows "about 1 h 46 min · arrive 21:38", each leg with times and stops,
  "Change at …" at the same station, walking / on-board distance and the timetable
  attribution; `MapScreen` draws the line with numbered stop pins. The fifth activity chip is
  "Public transport"; invite v3 carries activity `pt` and trail kind `r`. City and town buses
  were added in a follow-up (see below).
- **Bug fixed during verification.** The GTFS builder keyed patterns by stop shape and a coarse
  timing signature, so groups with the same key overwrote each other and evening trains vanished
  (the 22:45 Geelong train was missing, and a browser check at 19:49 said no route to Geelong).
  Patterns are now appended one per group with a 5-minute end-to-end running-time bucket, and
  trips leaving after midnight are skipped. 1,544 → 1,843 patterns, 601 KB → 776 KB.
- **Checks.** 68 Node tests pass (19 new: 8 trails/fastgraph, 10 transit, 1 invite trail + pt);
  `npm run build` succeeds (18 cached files, `michi-shell-e881ce5f79de`); contrast 46 pairs 0
  failing AA; iOS icon `--check` and workflow check pass. Verified in the cloud browser at
  390 × 844: MTB/Walk/PT sheets above, trail lines on the map, offline reload with the relay
  stopped planning both a ride and a train trip. Screenshots:
  `replica/build/shots/final-{mtb-trail,walk-trail,pt-geelong,offline-pt}.png`.

### City and town buses (15 Dec 2026, follow-up)

- **Feed.** `scripts/build-pt-fixture.py` now reads GTFS folder 4 (metropolitan and regional town
  buses) alongside folders 1, 2, 3, 5 and 6, and keys routes by (folder, route id). Folder 4
  adds 742 routes, 22,602 stops and 27,171 weekday trips (57,487 on the three chosen days), and
  5,173 patterns. Rebuilt fixture: 5.0 MB, 1,057 routes (949 bus, 53 coach, 31 train, 24 tram),
  28,271 stops, 7,016 patterns; the build takes 35 s.
- **Planner.** The 400-stop cap per side is gone: all stops within 2.5 km are considered (510
  around the CBD start), so bus stops do not push out Southern Cross Station or the coach
  terminal. Rules are unchanged; error text and the Public transport note now name city and town
  buses.
- **Error sheet.** `MapScreen` now shows the travel-mode chips when a route fails, so a
  destination with no driving road in the fixture (Torquay, Warburton) can be switched to Public
  transport, Mountain bike or Walk; bike/walk failures read "No route for this mode".
- **Verified.** Node probes: Torquay = Geelong train to Marshall + bus 52; Warburton = Lilydale
  train + bus 683; Healesville = Lilydale train + bus 685; Ocean Grove bus 56, Leopold bus 32,
  Gisborne bus 74, Melton train + bus 456; weekday, Saturday and Sunday use buses where they
  run; plans take 74–190 ms, load+index 143 ms. Cloud browser: Car to Torquay showed "No route
  on this map" with the chips; Public transport then gave "about 2 h 20 min · arrive 22:24":
  walk 1.8 km to Southern Cross, Geelong train 20:35→21:50 Marshall Station, walk 90 m, Bus 52
  21:56→22:20 Letham Lane/Beach Rd, walk 320 m to Torquay, with four numbered pins on the map.
  Service-worker cache `michi-shell-bf35cbd0163c` (18 files) holds the new fixture.
- **Tests.** 69 Node tests pass (1 new: city and town buses — Torquay 52, Warburton 683,
  Healesville 685, Melton 456; the Geelong train test accepts Southern Cross or Footscray and
  checks > 900 routes, > 20,000 stops, > 700 bus routes, route 200). Screenshot:
  `replica/build/shots/final-pt-bus.png`.

### Departure date and time (15 Dec 2026, follow-up)

- **Cut pass on the bus change.** `ActivityRow` is shared from
  `client/src/components/TravelControls.tsx` by the plan sheet and the no-route sheet (one copy
  of the chips instead of two); the no-route heading is back to two cases; the Torquay bus test
  checks route 52 and Beach Rd; the short-trip caption mentions buses; a stale "up to 400" line
  in the earlier notes is fixed. The no-route error now includes the saved-window note for dates
  outside 9 Dec 2026 – 14 Mar 2027.
- **Picker.** `transit.ts` adds `LeaveAt` and helpers (`melbourneTimeOn`, `formatYmdWeekday`,
  `inputDateToYmd`, `ymdToInputDate`, `inputTimeToMinutes`). `TravelControls.tsx` adds
  `LeavePicker` (native date and time inputs, "Leave" label, "Now" button when a later departure
  is set). `MapScreen` keeps `leaveAt` (null = now) and replans on change; a new destination, an
  invite or closing the plan resets it. The picker is in the Public transport plan sheet (under
  the caption) and on the no-route sheet while Public transport is selected. A chosen time
  changes the caption to "Leaves at 10:00 on Sat 19 Dec 2026. Times are from the saved Saturday,
  19 Dec 2026 timetable…"; "Now" returns to "Leaves now at …".
- **Verified.** 71 Node tests pass (helper parsing incl. invalid dates and 24:00; Saturday 10:00
  Torquay train + bus 52 and weekday 20:00 Geelong train; window note on a no-service error;
  tightened Torquay assertions). Build cache `michi-shell-86b3b242cc9d` (18 files). Cloud
  browser: Torquay at 20:16 with Public transport showed "No public transport route" plus the
  Leave picker (2026-12-15, 20:16); set to 2026-12-19 and 10:00 → "about 2 h 33 min · arrive
  12:33", "Leaves at 10:00 on Sat 19 Dec 2026…", walk 1.8 km to Southern Cross, Geelong train
  10:30→11:44 Marshall Station, bus 52 12:02→12:29 Letham Lane/Beach Rd, walk 320 m to Torquay,
  with "Now"; 23:30 → error sheet kept the picker; back to 10:00 → plan returned; "Now" reset to
  the live clock and hid the button. Screenshot: `replica/build/shots/final-pt-leave.png`.
- **Australian format (15 Dec 2026).** Native date/time inputs follow the device language (US
  browser showed 12/19/2026 and 10:00 AM), so `LeavePicker` uses plain text inputs: date
  `dd/mm/yyyy` (`19/12/2026`) and 24-hour time `HH:MM` (`14:05`). Draft text is local state; a
  valid entry commits and replans at once and normalises (`5/3/2026` → `05/03/2026`, `9:30` →
  `09:30`). US/ISO dates and AM/PM are rejected with `aria-invalid`, a hint ("Use day/month/year
  and 24-hour time, like 19/12/2026 and 14:30."), and the old plan kept; on blur the last good
  value returns. `inputDateToYmd`/`ymdToInputDate`/`inputTimeToMinutes` now use the Australian
  forms (calendar checked). Verified in the US-English browser: `15/12/2026` `20:21` shown live;
  `19/12/2026` + `10:00` → "Leaves at 10:00 on Sat 19 Dec 2026…", arrive 12:33, no AM/PM or US
  date in the sheet; `12/19/2026` → hint, plan kept, reset on blur; `9:30` → `09:30`; `14:05`
  → "Leaves at 14:05…"; `Now` reset and hid the button. Build cache
  `michi-shell-daa7ee4f7335`; contrast, icon and workflow checks pass. Updated screenshot:
  `replica/build/shots/final-pt-leave.png`.
- **Calendar popup and time spinner (15 Dec 2026).** The picker has two rows of 48 px controls:
  date field + calendar button ("Pick a date"), and "−" ("15 minutes earlier") + centred time
  field + "+" ("15 minutes later") + "Now". The calendar is a fixed 352 px popup (Monday-first,
  49×48 day buttons, "December 2026" heading, previous/next month) placed under the button or
  above it when the sheet has no room below; it closes on a day press, outside press, or Escape
  (focus back to the button). Selected day uses `--primary-soft`, today a `--border-input` ring.
  Spinner steps 15 minutes, clamps at 00:00/23:59 (disabled at the ends), keeps the chosen date.
  `transit.ts` adds `stepMinutes`, `formatMonthYear`, `shiftMonth`, `calendarCells`; `icons.tsx`
  adds `CalendarIcon`, `ChevronIcon`, `MinusIcon`. Typed dd/mm/yyyy and HH:MM entry is unchanged.
  Verified: 71 Node tests pass (steps/clamps, month names, year-end shifts, calendar grids incl.
  leap February); build cache `michi-shell-53ac2f46b68d`; contrast, icon and workflow checks
  pass. Browser: December 2026 popup 352×322 px inside the 500×796 viewport with 49×48 days,
  today 15 and selected 19; picking 19 Dec closed the popup and planned "Leaves at 10:00 on
  Sat 19 Dec 2026…", arrive 12:33, bus 52; next/previous month gave January 2027 (31 days) and
  back; Escape and an outside press closed it; 10:00 + 15 → 10:15, then − → 10:00 → 09:45;
  typed `20/12/2026` `14:30` and `12/20/2026` hint + blur reset still worked; + gave 14:45 on
  20 Dec; "Now" reset and hid the button. Screenshots: `final-pt-leave.png`,
  `final-pt-calendar.png`.
- **Review pass (15 Dec 2026).** `CalendarPopup` is split out of `LeavePicker` and owns its
  month view, one-time placement and close listeners (outside press, Escape, scroll, resize);
  scroll/resize close it instead of re-placing it. `calendarCells` returns only leading blanks
  plus the days (no trailing pad loop); `stepMinutes` is gone, with the clamped 15-minute step
  inline in `stepTime`; `ChevronIcon` requires `dir`; `.leave-picker` drops its unused
  `position: relative`; test cases trimmed to match. Verified: 71 Node tests pass, build cache
  `michi-shell-f71fed7d33ed`, contrast/icon/workflow checks pass, and the browser run (`?v=19`,
  no page errors) repeated calendar open/pick, month nav, spinner steps and 00:00/23:59
  disabled ends, typed entry, hint/blur reset, Escape focus, outside press, scroll close and
  "Now" reset. Typed entry, calendar popup and spinner look the same as the pass above.
- **360 px and dark check (15 Dec 2026).** At 360×740 in light and dark, the picker fits with no
  horizontal overflow (48 px controls; date input 226 px; time input 97 px with "Now" shown;
  Now 65×48). The calendar is 352 px wide (4 px margins) with 48.9×48.9 px days and fits the
  viewport. Dark contrast measured from rendered styles: input 13.1, placeholder 5.9, icons
  13.1, input border 7.2, hint 8.2, calendar title/days 14.9, weekdays 6.7, selected day 7.6,
  today ring 5.6, arrows 14.9. Fix: the popup is placed once per open, so switching from a
  5-row month (322 px) to a 6-row month (370 px) covered the date row at 360 px; `CalendarPopup`
  now re-places on `view` change, giving top 113 / bottom 483, 6 px above the 489 date row in
  light and dark. Build cache `michi-shell-eefebd0ffe99`; verification screenshots
  `final-pt-360-{light,cal,dark,dark-cal,dark-cal-nov,dark-hint}.png`.
- **Melton car route (15 Dec 2026).** The car profile used one nearest node at each end. The
  nearest node to Melton is on the eastbound M8, so the route sailed past the town, went on to
  Ballarat and came back (250 km, 2 h 24 min). `network.ts` now has `carNodes`: nearest nodes
  within `CAR_CANDIDATE_MARGIN_M = 250 m` of the closest one, used for car starts and ends with
  the straight approach leg in the cost. Bikes and walks keep their 1 km / 2.5 km caps. Result:
  Melton 44.6 km / 31 min (41.5 km freeway), return 44.3 km; Sunbury 153.3 → 46.7 km, Kyneton
  none → 92.8 km, Kilmore 85.5 → 84.0 km, Geelong 75.5 → 74.4 km, Mildura 561.2 → 561.1 km.
  Regression assertions added for Melton in `network.test.ts`. Verified: 71 Node tests pass,
  build cache `michi-shell-a75f1c895e70`, gates pass, browser shows "44.6 km · about 31 min",
  "Uses 41.5 km of freeway", back-roads option 45.4 km / 33 min. Screenshot
  `replica/build/shots/final-car-melton.png`. Ballarat was still 216.6 km via the north at
  that point (gap in the old sparse highways fixture); fixed in the road audit below.
- **Stale open tab (15 Dec 2026).** The preview still showed the old route because the loaded
  document kept the old bundle; the server and preview host already served
  `index-BQ5XVFg2.js` / `michi-shell-b8dbc7aad908`. `main.tsx` now reloads the page once on
  `controllerchange` when a worker was already controlling it (not on first visit) and
  registers with `updateViaCache: 'none'` plus `registration.update()` on load. Verified by
  updating from a temporary build `michi-shell-dd66b38af742` to `michi-shell-b8dbc7aad908` in
  the open preview tab: it reloaded itself into the new bundle, and Melton showed 44.6 km /
  31 min. Tabs opened before this build need one manual reload or reopen first.
- **Road audit and places (15 Dec 2026).** The old fixture (motorways, trunk and their own
  links, simplified without pinning shared junctions) left 18 towns with no car route and 20
  more going the long way round; Ballarat was 216.6 km via the north. `fetch-victoria-roads.py`
  now takes motorways, trunk, primary and secondary roads with all their links plus numbered
  connector roads (local-class ways with a `ref`) from a Victoria OSM PBF, pinning every
  shared junction during the 25 m simplification: 80,363 ways, 20.6 MB. `victoria-towns.geojson`
  now lists 1,188 places (10 cities, 186 towns, 571 suburbs, 421 villages; Mambourin and
  Yaapeet dropped as unreachable on the dev roads). All 1,188 car routes from the city origin
  were checked: 0 null. Ballarat 113.4 km / 70 min (101.9 km freeway), Corryong 429.0 km,
  Mansfield 175.9 km, Daylesford 112.1 km, Trentham 93.1 km, Wallan 46.6 km, Queenscliff
  104.7 km, Melton 43.6 km, Werribee 31.2 km. The only high distance/straight-line ratios are
  real detours around Port Phillip Bay / Western Port and the Alps (Portarlington,
  Indented Head, St Leonards, Ventnor, Cowes, Drysdale, Point Lonsdale, Omeo). Search and the
  drive sheet label suburbs and villages, and the empty-search text mentions suburbs. The
  precache grows from about 28 MB to about 45 MB. Verified in the preview browser: search
  `Werribee` shows "Suburb · Victoria", search `Ballarat` shows "City · Victoria", and the Car
  sheet shows 113 km / about 1 h 10 min / 102 km freeway on the M8; screenshots
  `final-places-search.png` and `final-places-ballarat.png`; build cache
  `michi-shell-4147f3a50679`.

### Addresses, search ranking, map controls and release prep (16 Dec 2026, thirteenth pass)

- **Exact names first.** `rankDestinations` now sorts an exact folded name before longer names
  that start with the query, then earliest match, nearest, alphabetical. `Ballarat` is first
  (was `Ballarat East`), `Werribee` first (was `Werribee River Trail`), `Bendigo` first (was
  trail names); tests cover those, Ballarat East, and every one of the 1,188 places by exact
  name.
- **Every place has a car route.** `carReachability(graph, from)` in `network.ts` runs one
  Dijkstra pass with the same start nodes, end nodes and allowed edges as `route()`, and `canReach`
  checks the car end nodes for a destination. `network.test.ts` asserts 0 unreachable places of
  1,188 from the city origin, plus concrete routes to Ballarat, Melton, Mildura and Queenscliff.
- **Addresses.** `scripts/fetch-victoria-addresses.py` builds `victoria-addresses.bin.gz` from
  the Victoria OSM PBF: every node with `addr:housenumber` + `addr:street` (2,416,234 after
  dropping 13 malformed multi-street values and deduplicating; 77,283 streets, 2,101 localities,
  11.2 MB gzipped). Locality comes from `addr:suburb`/`addr:city`/`addr:town` or the nearest of
  the 1,188 listed places; postcode only when tagged; point rounded to 4 decimals (about 11 m).
  Rows are grouped by street and delta-coded, with a JSON header and byte offsets, so only the
  streets a query matches are decoded. `client/src/data/addresses.ts` loads the file on the
  first query that contains a house number (gunzip about 0.1 s, parse about 0.1 s in Node),
  matches the house number exactly first (ranges such as `27-31` stay one token; `12` also offers
  `12A` but not `120`), expands street abbreviations (`st`, `rd`, `ave`...), and checks any
  remaining words against the locality or postcode. Results show `Address · Suburb Postcode` in
  search and `Address, Suburb Postcode` in the drive sheet and route like places; invite links
  carry kind `a` and older links still open. Examples verified: `265 union street brunswick
  west` → 265 Union Street, Brunswick West 3055 (6.3 km / about 6 min); `12 collins st melbourne
  3000` → 12 Collins Street, Melbourne 3000; `123 swanston street` → Melbourne or South Geelong.
- **Map controls.** Rotation is enabled (`dragRotate: true`, pitch still off). A compass button
  and a zoom pill (+/-) sit top right under the search pill; the needle rotates with the map
  bearing, the button turns `primary-soft` and reads "Reset map to north" when turned, and a tap
  jumps the bearing back to 0. A scale bar sits bottom left above the attribution, computed from
  the map centre at the current zoom with round 1-2-5 steps (`scaleBar()` in `geo.ts`), updating on
  move, zoom and resize. Home and Work chips are real: tapping an unset chip opens search with
  the placeholder "Search for your home/work" and saves the picked result in localStorage
  (`michi.places.v1`); tapping a set chip plans the trip at once. The dead "+" chip and the Report
  placeholder button were removed.
- **Release prep.** Added root `LICENSE` (MIT, 2026 Michi contributors) and `README.md` (run,
  checks, data and licences, limits). Added `client/public/manifest.webmanifest` (standalone,
  ivory theme, 192/512 any and 512 maskable icons), generated PNGs from
  `scripts/make-web-icons.py` (same cobalt/white/amber brand mark; full-bleed; maskable keeps the
  mark inside the safe zone), an Apple touch icon, meta description and app tags in `index.html`,
  and a matching `favicon.svg`; the relay serves `.webmanifest` as `application/manifest+json`
  and `.gz` as `application/gzip`. The service worker install now saves each precache file in
  turn, buffering the whole response before `cache.put` and retrying once: through the preview
  proxy the old parallel `cache.addAll` failed on large streamed fixtures and left no worker.
  Verified install saves all 24 files including the address list, trails and roads.
- **Checks.** 82 Node tests pass (11 new: address fixture and search, exact ranking, every-place
  car route, scale bar, compass angle, saved places, address invite round trip, release manifest
  and licence); contrast 46 pairs 0 failing AA; iOS icon, workflow and web icon checks pass;
  build `michi-shell-0d827d809e4b` (56 MB dist). Preview browser at 390×844: exact search for
  Ballarat/Werribee/Bendigo, address search and drive sheet, compass rotate/reset, zoom changes
  the scale (200 m ↔ 100 m), Home save/reload/plan, dark mode, and offline with the relay
  stopped (cache reload, Offline notice, `123 swanston street` routed 530 m, Werribee first).
  Screenshots `replica/build/shots/final-release-*.png`.
- **Web workflow (16 Dec 2026).** `.github/workflows/web.yml` runs on every push: Node 22 runs
  `npm ci`, `npm test` and `npm run build` in `client/`; Python 3.12 with Pillow runs the contrast
  gate, `scripts/make-web-icons.py --check` and `ios/tools/make-app-icon.py --check`. It has not
  run on GitHub from here; the YAML parses and every command passes locally.
- **Fresh-eyes review (16 Dec 2026).** Cut duplicate fields in address sorting, the unused
  `reachable` set on the car reachability result, dead `.fab--report` styles, an unused list in
  the address builder and unused exports in `savedPlaces.ts`. The offline notice now names group
  drives only. Stale Report-button mentions were corrected in DESIGN.md, PROGRESS.md and this
  plan (README was already right): reports on the web are not built, and the iOS report loop is
  still a local queue. 82 tests pass again.

### Drive invite notifications and iOS IPA (16 Dec 2026, fourteenth pass)

- **Web Push from the relay.** `relay/push.mjs` uses Node built-ins only: VAPID ES256 JWT
  signing, aes128gcm payload encryption (ECDH P-256 + HKDF, RFC 8291), subscription checks and
  404/410 removal with a 10 s fetch timeout. Keys and subscriptions are saved in
  `relay/.data/vapid.json` and `relay/.data/push.json` (git-ignored; `VAPID_FILE`, `PUSH_FILE`,
  `VAPID_SUBJECT` override). `relay/server.mjs` adds `GET /api/push/key`, signed-in
  `POST /api/push/subscribe` and `/api/push/unsubscribe`, and signed-in host
  `POST /api/invites/notify` (friend's account email + same-origin invite link, 10 notices per
  host per 10 minutes; 404 unknown account, 409 target has no notifications, 400 bad link, 502
  push service failure). The public origin comes from `PUBLIC_URL`, else the browser's `Origin`
  header (needed when a preview proxy rewrites Host), else forwarded/host headers.
- **Client.** `client/src/data/notifications.ts`; Account shows a signed-in "Drive notifications"
  section with an on/off button, blocked/unsupported/offline notes and unsubscribe on sign-out;
  the Invite sheet has a "Send a notification" form for signed-in hosts; the service worker
  shows push notifications and opens the invite link on tap.
- **Checks.** 85 Node tests pass (3 new: RFC 8291 round trip, VAPID signature, relay end to end
  with a fake push service, persistence across restart and 410 pruning); build
  `michi-shell-a9b8fc37be14`. Preview: account created, Drive notifications turned on and the
  subscription saved; Invite sheet sent "Notification sent." to the subscribed friend; invalid
  email shows the custom message; Chrome DevTools `ServiceWorker.deliverPushMessage` made the
  real worker show the notification with the right title, body and invite URL. The relay's real
  POST to the cloud browser's subscription endpoint returned success, but the notification did
  not appear in `getNotifications()` within 4 s; no phone was tested and notification click was
  not clicked.
- **IPA.** Not built: no macOS/Xcode/Swift or Docker in this VM, and no git remote or GitHub
  credentials. The existing `.github/workflows/ios-ipa.yml` can build the unsigned IPA on a
  GitHub macOS runner by manual "iOS unsigned IPA" workflow run or a tag `ios-v*` (artifact
  `michi-unsigned-ipa`); it has not run here, and the `ios/` tree is behind the web client
  (no accounts, group invites or notifications).
- **Fresh-eyes review (16 Dec 2026).** `relay/server.mjs` now accepts only absolute same-origin
  `/` or `/index.html` links with a decodable v1/v2/v3 `#drive=` payload and rebuilds the
  canonical link; the `Origin` header is not trusted for the site origin (`PUBLIC_URL`, else
  forwarded/host headers). `relay/push.mjs` rejects off-curve P-256 `p256dh` keys and drops
  unused options/counts; client drops unused `sent`/`expirationTime`/wrapper fields and
  `AccountSheet` uses the shared `validEmail`. 86 Node tests pass, including a VM test of the
  built worker's push and notification-tap paths (focus + navigate, open a new window, foreign
  URL fallback, failed focus fallback) and stricter link validation tests; build
  `michi-shell-616e64c81a98`. In the preview (relay with `PUBLIC_URL`), the Invite sheet sent
  "Notification sent.", CDP push delivery showed the notification, and the real worker's
  `notificationclick` handler (focus stubbed for lack of synthetic user activation) navigated
  the open tab to the invite link and opened the Ballarat drive plan with "You were invited to
  this drive.". A real OS notification tap was not possible in the cloud browser.

### Car list 1990–2026 and Garage finish (22 Dec 2026)

- The car sheet now covers every model year the official Australian data has from 1990 to 2026:
  22,732 variants. The Green Vehicle Guide API only answers for 2004 and newer (it returns
  HTTP 400 for `startYear: 1990`), so 1990–2003 comes from the department's older Fuel
  Consumption Guide CSV (`FuelConsumptionGuide1986-2003.csv`), filtered to 1990–2003.
- `scripts/fetch-vehicles.py` builds both: 14,250 cars for 2004–2026 (the live API now returns
  18,769 rows; the same fuel filter, 3–30 L/100 km bounds and duplicate collapse as before) and
  8,482 cars for 1990–2003 from 8,720 rows (110 with no fuel figure and 128 exact duplicates
  dropped; 1,171 rows publish only a city figure and use it). The older source has no 1991 model
  year, so 1990 is followed by 1992.
- Older combined figure: 55% city + 45% highway, the BITRE weighting for the old US FTP test
  (for example 1990 Holden VN Commodore Berlina wagon, 12 city / 8 highway = 10.2 L/100 km).
  The older test is not directly comparable with the 2004+ combined figure (ADR 81/02), so the
  Garage marks these cars "older test", the add form says "older Fuel Consumption Guide test",
  and the Drive plan car line and the fuel popup mark the figure "(older test)" too; the list
  caption, footnote, README and fixture note say the same. Older petrol rows use
  the Unleaded 91 price code; old dual-fuel LPG/Petrol rows use LPG.
- Fuel search now matches the fuel type, not only words in the car's name, as the search
  description already promised: "diesel" finds all 4,312 diesel cars (before: 116, only those
  with Diesel in the name), "hybrid" finds hybrids whose names do not say Hybrid (before: 76 of
  491), and "petrol", "unleaded", "premium" and "lpg" find cars by fuel. Names that contain the
  word still rank first, then newer model years.
- Garage copy now says model years 1990 to 2026, the no-result line says "in the 1990–2026
  list", the tank hint says "the government car data", and the footnote names both guides with
  their year ranges.
- Checked: 155 Node tests pass (2 new: fuel search and 1990s/2000s cars; the catalogue test now
  checks 22,000+ cars, 8,000+ older cars with `fcg-` ids, the 1990 VN Commodore at 10.2 L/100 km
  and a 1998 city-only Hilux at 10.5); build cache `michi-shell-7b0fcc644f15` (CSS
  `index-Lk95AX_X.css`, JS `index-pDjrolqU.js`); contrast 46 pairs, 0 failing AA. Browser at
  390 x 844 on the new build: the sheet shows "22,732 cars"; "toyota" and "1995 falcon" show 30
  rows with the 30-match note; "1990 vn commodore berlina" finds 9 cars; "hilux 1998" finds 4;
  "diesel", "hybrid", "petrol" and "lpg" return 30 matching cars; "2003 falcon lpg" returns 4
  LPG cars; "zzzz" shows "No car called “zzzz” in the 1990–2026 list."; adding the 1990 VN
  Commodore (60 L) and the 73-character 1996 VS HSV (70 L) shows "(older test)" in their Garage
  rows and "(older Fuel Consumption Guide test)" in the add form, with 0 px sideways overflow
  and both titles wrapping; screenshots checked. Not checked: a physical phone; fuel search for
  every code beyond the five in the catalogue; an offline reload after the fixture grew (the
  worker cache lists `/fixtures/vehicles.json`).
- Follow-up test pass (`a`, 22 Dec 2026): tested the new cars in a drive plan and found two bugs.
  Bug 67: after the fuel popup closed over Garage or the Drive plan, focus fell to the page body,
  so the next Escape did not close the sheet and Tab went to the map canvas; `useDialogKeys` now
  returns focus to the open sheet's close button when no dialog is left. Bug 68: the Drive plan
  car line and the fuel popup showed an older-test figure without the "older test" label; both
  now use `isOlderTest` from `fuel.ts`. Checks: 156 Node tests pass (1 new for `isOlderTest`);
  build cache `michi-shell-bdc8b6f4659b` (CSS `index-Lk95AX_X.css`, JS `index-CgR26hes.js`);
  contrast 46 pairs, 0 failing. Browser at 390 x 844 and 360 x 740: the 1990 VN Commodore on
  Ballarat, the 2003 LPG Falcon on Ballarat and Mildura (one LPG stop at United Ouyen, 12.9 L
  for $13.71) and the 1996 HSV 5 L all showed "(older test)" in the Drive plan and popup;
  Escape closed the popup and put focus on "Close drive plan" or "Close garage", the next
  Escape closed the sheet, and "Plan the stops" put focus on "Close drive plan"; the 2018 Prado
  diesel showed "(official figure)" and no older-test label; 0 px overflow; screenshots checked.
  Not checked: a physical phone; the popup's "Not now" and "Close" buttons; fuel popups over
  Group, Invite or Account; offline.

### Your own car, photos and edits (22 Dec 2026)

- Garage now takes a car that is not in the 1990–2026 list: a search with no match offers "Add
  your own car" (model prefilled from the search), and the same button sits under the list. The
  form collects year, make, model, variant, fuel type, fuel use (L/100 km), tank size (L),
  optional name and the hybrid flag, using the same fields as a catalogue car. `carForm.ts`
  validates and rounds them; `buildCar` returns the new car.
- Every garage car has an Edit button and a full edit form: catalogue cars keep their original
  official figure in `officialL100` (and the official year in the form caption), so the driver
  can correct fuel use, tank, fuel type, name or anything else without losing what the
  government guide said. Custom cars carry `custom: true`; their fuel figure and any changed
  catalogue figure show "(your figure)" in Garage, the Drive plan and the fuel popup, and a
  quiet "Your car" badge marks custom cars. Unchanged cars follow the older-test rule as
  before. Both flags validate in `garage.ts`, `sync.ts` and relay `cleanCar`, so custom cars and
  catalogue edits sync with the account garage.
- Photos: up to 4 per car, added before or after the car is added. Each image is shrunk on the
  device to at most 1024 px on the long edge as a JPEG; non-images and files over 25 MB are
  refused. Photos live in IndexedDB (`michi-photos`) on that device only, never in localStorage
  or the account sync payload, and are deleted when a car is removed or disappears from the
  garage. Garage rows show the first photo with a +N count; it opens Edit.
- `updateGarage` now resets accepted fuel stops and closes the popup whenever the active car,
  or its fuel type, fuel figure or tank size, changes, so a drive plan always uses the current
  numbers.
- Checked: 163 Node tests pass (7 new: car form validation/prefill/labels, photo list cleaning,
  `garageEqual` flags, relay validation and storage of custom/edited cars); build cache
  `michi-shell-5c27c32541fa` (CSS `index-CCfA6Noj.css`, JS `index-J4aDJ9hX.js`); contrast 46
  pairs, 0 failing AA. Browser at 390 x 844 and 360 x 740: "porsche boxester" → own-car form
  → 2005 Porsche Boxster S 2.7 with 2 photos, a refused text file, the 4-photo cap, reload
  persistence, edit to "Daily" 11.2 L/100 km / 50 L (Drive plan 446 km, 12.7 L used), the fuel
  popup after changing the active tank to 5 L and its reset on restoring 50 L (see
  `replica/test-plan.md`). "2006 holden commodore" → 2006 Holden Commodore Acclaim added via
  "Edit details or add photos" with tank 75 L, 12.5 L/100 km, name "VE" and a 1600 x 1200 PNG
  stored as a 1024 x 768 JPEG; the row showed "(your figure)" with no "Your car" badge, and
  setting the figure back to the official 11.0 removed the label. Removing each car deleted
  its photos; 0 px sideways overflow at 360; screenshots checked and deleted; storage, caches
  and the photo database cleared; home clean on the new cache; 0 page errors. Not checked: a
  physical phone; camera/HEIC upload; two-device sync of custom/edited cars through an account
  in the browser (Node tests cover relay validation and sync comparison); photos on another
  device (not synced by design).

### Launch page and IPA download (22 Dec 2026)

- `site/` is a static iPhone download page in the Michi colours and fonts (light and dark,
  local files only, no external requests). It has a direct download link for
  `Michi-unsigned.ipa`, install steps for SideStore, AltStore Classic and Sideloadly, what the
  iPhone build includes, honest limits (a region pack is needed before routing; Garage and
  fuel-stop planning are in the web app), an FAQ and licence notes. `assets/page.js` fills the
  build date, ref, commit, size, SHA-256 and GitHub links from `build.json`; without it the
  page shows fallback text. A note appears when the IPA is missing.
- `.github/workflows/ios-ipa.yml` adds a `publish-pages` job after `asset-check` and
  `unsigned-ipa` on manual runs and tags `ios-v*`. It downloads the `michi-unsigned-ipa`
  artifact, copies `site/`, adds `Michi-unsigned.ipa` and `build.json` (date, ref, commit, run
  URL, repo URL, size, SHA-256), then deploys with `actions/configure-pages@v6`,
  `actions/upload-pages-artifact@v5` and `actions/deploy-pages@v5` to the `github-pages`
  environment. The repository needs Settings → Pages → Build and deployment → Source:
  GitHub Actions once. Action versions in both workflows were moved to the current Node 24
  majors (`checkout@v7`, `setup-node@v7`, `setup-python@v7`, `cache@v6`,
  `upload-artifact@v7`, `download-artifact@v8`, Pages actions v5/v6).
- Checked: PyYAML parses both workflows; `ios/tools/check-workflow.py` passes and
  `--self-test` passes (PyYAML 6.0.5 in a temporary venv). The workflow's own assemble step
  ran in `/tmp` with a dummy 41-byte IPA and sample repo env; it produced
  `_site/Michi-unsigned.ipa`, `build.json` and the page files, and the SHA-256 matched the
  file. Local Chromium at 1280 x 900, 390 x 844 and 360 x 740 (light and dark): fonts loaded,
  title, headings, build fields, SHA-256 and guide links (from sample `build.json`) correct;
  the three IPA links had `download="Michi-unsigned.ipa"`; clicking Download IPA fired a
  download event named `Michi-unsigned.ipa`; 0 px sideways overflow; no page errors, console
  errors or external requests. With `build.json` and the IPA blocked (404) the notice
  "No IPA is published on this page yet..." appeared and the build fields showed fallback
  text. Contrast check of the page's colour pairs: all text pairs pass AA in light and dark
  (lowest 4.70 light `faint` on background, 4.70 dark `on-primary` on primary); the amber
  pin has a dark outline. Screenshots checked and deleted; local test server stopped.
- Not checked: the workflow was not run on GitHub, nothing was pushed, Pages was not
  enabled, and no real IPA exists yet: this VM has no git remote, GitHub login, macOS/Xcode
  or Docker. The `ios/` tree has never been compiled, so its first macOS build may still need
  fixes before `unsigned-ipa` and `publish-pages` succeed. Playwright's `download.saveAs` was
  cancelled by the cloud browser proxy; the staged file was served at HTTP 200 with a
  matching SHA-256.

### Download page, publish job and Swift review (23 Dec 2026)

- `.github/workflows/ios-ipa.yml`: `compile` skips manual runs as well as tags (both use
  `unsigned-ipa`); `publish-pages` needs only `unsigned-ipa` (which waits for `asset-check`),
  has no duplicate `if`, adds a single `pages` concurrency group, uses `find ... -print -quit`
  for the IPA and drops `site/README.md` from the artifact.
- `site/`: the apple-touch-icon points at the existing 180 x 180 PNG; the unused
  `icon-192.png` and `icon-512.png` were deleted.
- Swift: explicit `import Combine` in six files; direct `ValhallaConfigModels` 0.6.0 package
  in `ios/project.yml`; `LocationService` uses `error.localizedDescription`; `MapView` calls
  `MLNPolyline(coordinates:count:)` as the MapLibre docs show; `ReportOutbox` default clock is
  a closure; `PackStoreImportTests` stamps the installed file's modification date. The
  non-UI Swift probe built with 0 warnings and passed 14 tests on Linux (Swift 6.2, stub Apple
  modules); see `replica/test-plan.md`.
- Not checked: Xcode/SwiftUI compile, simulator or device run, real IPA, or the workflow on
  GitHub.

## 5. Final steps, in order

| # | Step | Needs from the user | Why |
| --- | --- | --- | --- |
| 1 | M0 backend: Postgres/PostGIS + FastAPI + Valhalla 3.9.3 + Photon + PMTiles with Docker on a host | A host with Docker (or permission to choose one) | Real search and routing for all of Australia instead of fixtures; the schema and routes already exist in `replica/architecture.md` / `schema.sql`. |
| 2 | Move the web client onto those services behind a runtime switch; keep the fixtures for tests and the no-backend mode | Nothing | Driving uses Melbourne CBD streets plus Victorian main roads (motorway/trunk/primary/secondary + numbered connectors) and 1,188 cities, towns, suburbs and villages; rides and walks use the statewide OSM trail fixture and public transport uses the saved timetable. |
| 3 | Official live fuel prices: approved Consumer ID on the server, refresh job, same CC BY 4.0 attribution | Free application for a Service Victoria Fair Fuel Consumer ID, stored as a server secret (`MICHI_FAIR_FUEL_CONSUMER_ID`) | Replaces the once-fetched community copy; removes the 24 h delay beyond the state's own ~24 h. |
| 4 | Reports on web: reuse the iOS report type list and outbox rules, add "road defect" as a type | Nothing | Adds reports on web (the placeholder button is already gone) and answers the r/waze and r/GoogleMaps requests. Needs step 1 to send anything. |
| 5 | Car-guy features round 2: scenic alternatives (Valhalla costing), road-quality weighting, trip log (opt-in, export GPX/CSV), speed-camera warnings where the data licence allows, EV charging for electric cars | Decisions on which regions and data sources | The deferred items from §3 that need real routing data. |
| 6 | iOS parity for this pass: Garage, car line and fuel block in the plan sheet, fuel-alert sheet, stop badges on the map, invite link via share sheet | A Mac with Xcode, or a CI runner on a tag, to compile and run `ios/TEST-PROTOCOL.md` | The iOS tree has none of these features yet and has never been compiled. |
| 7 | Live group drive round 2: keep rooms in the real backend (Postgres), expire and rotate room codes, rate limits, push notifications for stop requests, and the same group drive on iOS | Hosting decisions and notification credentials | The self-hosted relay (`relay/server.mjs`) already runs live positions and stop votes for one group, but rooms live in memory and vanish when the relay restarts. Drive invite push notifications for the web PWA were added on 16 Dec 2026 (VAPID + aes128gcm); stop-request notifications and iOS parity remain open. |
| 8 | Finish the offline shell: install prompt and a screen to see and clear the saved copy, saved-area packs once real routing lands | Nothing | Started 16 Dec 2026: web app manifest, icons, touch icon and meta tags make the app installable; Home/Work are real and the dead Report button is gone. Done 24 Dec 2026: the Data panel shows the saved copy (files and size), clears and saves a new copy through the service worker, and offers "Install Michi" when the browser fires `beforeinstallprompt`. Still open: saved-area packs once real routing lands. |
| 9 | Release: `replica-launch` (listing copy, screenshots, pricing), then `replica-deploy` when the user wants it public | Store accounts and a deploy decision | Preparation started 16 Dec 2026: MIT LICENSE, README, PWA manifest and icons, release tests, dead placeholders removed. On 22 Dec 2026 a GitHub Pages download page for the unsigned iPhone IPA and its `publish-pages` workflow job were prepared; the workflow has not run on GitHub yet. Public deploy and store listings still need the user's decision. |
| 10 | Accounts and modes round 2: email verification + password reset + login rate limits, move accounts into the real backend, iOS parity for accounts, dark mode, activities, trails and transit; public transport round 2: next-day services, "arrive by" search, walking legs along real footpaths; refresh trail and timetable fixtures as OSM and the feed change | A host, and a decision on how often to refresh fixtures | Rides and walks use the statewide OSM trail fixture (no residential streets; 1 km / 2.5 km straight-line approaches), and transit covers trains, trams, city and town buses and regional coaches for one chosen day from 9 Dec 2026 to 14 Mar 2027. |

Speed is not car-specific by design: the official list has no top speed or acceleration figures,
so drive time comes from road speed limits and the car supplies fuel type, consumption, tank and
range. Nothing is invented to fill that gap.

## 6. Known limits and what was not verified

- iOS: never compiled with Xcode or run here (no macOS/Xcode/simulator); the non-UI Swift
  files compile and pass 14 tests on Linux with stand-in modules. The new features are not in
  it. A GitHub Pages download page (`site/`) and the `publish-pages` job that publishes the
  unsigned IPA with it are in the repo, but they have not run on GitHub here and no IPA has
  been built; GitHub Pages must be set to the GitHub Actions source once.
- Live group drives use the new self-hosted relay (`relay/server.mjs`): rooms, positions and
  votes live in memory on that process and vanish when it restarts or after 30 minutes empty.
  Accounts are optional and separate from group rooms; the room code in the invite link is still
  the key to a room. Positions come from
  the browser's location when allowed, otherwise the start of the route. Each member's name,
  position, stop requests and votes go to whoever runs the relay. Not tested across two real
  devices: verified with one real browser tab (host, then friend via the invite link) plus three
  simulated members hitting the same relay from inside that tab.
- Drive invite notifications (web PWA only): both people need accounts on the same relay; the
  host signs in, opens Invite friends and enters the friend's account email, and the friend must
  turn on Drive notifications in Account on a device that has granted notification permission.
  HTTPS is required, and on iPhone/iPad Michi must be added to the Home Screen (iOS 16.4+).
  VAPID keys and subscriptions are saved in `relay/.data/` (git-ignored). Push encryption and the
  relay send path were tested against a fake push service; the real worker showed a notification
  when a push was injected with Chrome DevTools, and the relay's POST to the cloud browser's
  subscription endpoint returned success, but arrival on a physical phone was not observed, and
  notification tapping/closing was not exercised. The iOS app has no accounts or notifications.
- Accounts (optional, self-hosted relay): name, email, garage and Home/Work are stored per account
  in `relay/.data/accounts.json`; the garage and saved places are sent by `PUT /api/auth/sync`
  (validated in `relay/sync.mjs`, up to 50 cars, 64 KB body) and read by `GET /api/auth/sync`.
  Each sync reply carries a copy revision (`rev`); a PUT with an older `rev` gets 409 and leaves
  the copy alone, and the browser then pulls, merges against its last synced base and retries.
  The garage holds up to 50 cars; Garage shows a full note and blocks another car at 50. A merged
  garage over 50 stays local and dirty until trimmed to 50. A custom car (`custom: true`) and a
  catalogue car's original figure (`officialL100`) sync with the garage; car photos do not sync
  and stay in IndexedDB on the device. Garage and Home/Work edits wait until
  the account's copy has loaded; a rejected or expired session stops retrying and signs the
  browser out with a notice. Sync runs on sign-in, on load and when the connection returns; an
  already-open device does not update live, and first sign-in merges cars by id while preferring
  the account's Home/Work and active car. A dirty garage merges with the account copy against
  the last synced copy (`michi-sync-garage-base`): local removals apply, local additions and
  edits stay, and cars added on another device stay; without a base both sides are kept. A
  dirty Home or Work merges slot by slot against `michi-sync-places-base`: local changes stay,
  and an unchanged slot takes the account's saved place; without a base the account's place
  wins when both have one. If the relay does not send a revision, pushes carry none and
  concurrent online writes are last-write-wins. There is no email verification, password
  reset or login rate limit
  yet, and
  sessions and OAuth states are held by the single relay process. Google/Facebook sign-in was
  tested with a stubbed provider (no real keys are set on this preview), so the live
  Google/Facebook consent screens were not exercised here. The Account sheet needs the internet;
  offline it says so and keeps the theme control working.
- Trails are a fixture from a 15 Dec 2026 Victoria OSM extract (~290,000 ways, 7,066 named trails,
  10.1 MB): cycleways, paths, usable footways, steps, bridleways, pedestrian streets, tracks and
  main connector roads, with no residential streets. Rides and walks start with a straight-line
  approach of up to 1 km and finish within 2.5 km of a trail node; trail heads are a first or
  middle point of the named way, not a surveyed car park or gate; unnamed trails are drawn but not
  searchable; OSM access tags (bicycle/foot/mtb:scale/surface/oneway) decide who may use each
  way. The compact graph is built on first use in the browser (~1.4 s and ~600 MB in Node; slower
  and heavier on a phone) and kept in memory. Times are stated averages (16 / 22 / 5 km/h), not
  slope- or surface-aware.
- Public transport is an offline timetable snapshot (PTV GTFS Schedule, CC BY 4.0), 5.0 MB,
  1,057 routes and 28,271 stops, valid 9 Dec 2026 – 14 Mar 2027 with one representative weekday,
  Saturday and Sunday (15, 19, 20 Dec 2026): trains, trams, Melbourne and regional town buses
  (GTFS folder 4) and regional coaches/buses. No live delays or disruptions, no next-day services
  (the current service day only; a missed one-a-day coach can mean a long wait or "No public
  transport route at this time"), at most one change, and trips departing after midnight are left
  out. Some bus routes have no short name in the feed, so the sheet shows "Bus towards …" with
  no number. Walking legs are straight-line × 1.2 at 4.8 km/h, not footpath routes. Planning uses
  the chosen date and time (default: the device's current Melbourne time); dates outside the
  window show a note and still plan on that weekday's representative timetable. The date and
  time fields are plain text in Australian order (`dd/mm/yyyy`, 24-hour `HH:MM`) with a small
  calendar popup (previous/next month only; closes when the sheet scrolls or the window
  resizes) and 15-minute minus/plus buttons; checked at 360×740 in light and dark but not on a
  real phone; other orders and AM/PM show a hint and are not used. There is no "arrive by" mode
  or next-day search; the timetable, trail and road fixtures together make the precache
  about 45 MB.
- Dark mode is a second token set with its own AA check (45 light + 46 dark pairs); the night map
  palette was looked at in screenshots only, not on a low-brightness phone or in bright sunlight.
- Reports are not built on the web client; the old placeholder button was removed on 16 Dec
  2026. The iOS app queues reports on the phone only and sends nothing. The invite link for a
  group drive needs the relay to be running; without it the group sheet says "Can't reach the
  group relay".
- Fuel prices are a snapshot (prices updated 13 Dec 2026, fetched 14–15 Dec 2026) and about 24 h
  behind the pump. They are a guide, not live pump prices.
- Addresses are OSM address nodes only: a building whose address is tagged only on a way (not a
  node) is not in the list, and OSM coverage varies by area. The list has 2,416,234 addresses in
  11.2 MB gzipped and loads on the first query with a house number. Locality falls back to the
  nearest listed place when OSM has no suburb tag, and postcode is shown only when tagged. A
  house-number query without a match (for example `1 spring street melbourne 3000` when that row
  has no postcode) shows no result rather than ignoring the postcode.
- Routing uses fixtures: Melbourne CBD streets plus Victorian motorways, trunk, primary and
  secondary roads and their links, and numbered connector roads (80,363 ways, 20.6 MB). Local
  streets and driveways are not in the network, so a destination can have a short straight
  approach leg from the nearest main road, and a place with no road in the fixture would show
  "No driving route" (the 1,188 listed places all have a route). Times use speed limits, not
  traffic.
- The Swanston Street route (1.7 km) ends at the destination point but loops past it on the
  one-way carriageways in the fixture; shortest legal path on the supplied OSM geometry.
- A car's tank size is asked in the garage (5–400 L): neither government guide publishes it.
  Any garage car can be edited, and a driver-added car or a changed fuel figure is marked "your
  figure" against the kept official figure. Up to 4 photos per car are shrunk to at most 1024 px
  JPEG and stored in IndexedDB on that device only (not synced, deleted with the car).
  Cars from 1990 to 2003 use the older Fuel Consumption Guide test (combined = 55% city + 45%
  highway, city alone where no highway figure exists) and are not directly comparable with 2004
  and newer figures; the official older list has no 1991 model year. Electric and plug-in cars
  are not in the list because the fuel feed has no electricity price.
- Web offline works only in a production build (`npm run build`, then `vite preview` or a static
  host): the service worker is not registered in `npm run dev`, and a first visit needs the
  internet once. Group drives and anything live are off by design when offline. Tested
  offline by stopping the preview server in the cloud browser; not tested on a real phone or with
  the OS network fully disconnected.
- The old voice-search button in the search bar is the Account button. Home and Work are saved in
  localStorage, sync to a signed-in account, and can only be changed by clearing site data for now
  (no edit or remove control).
- Map rotation is mouse right-drag or two-finger twist only (no device heading, no automatic
  rotate); the compass resets north. The scale bar is straight-line ground length at the map
  centre. The offline precache is about 56 MB after the address fixture.
- Tested only in Chromium in the cloud browser at 390 × 844; not on a physical phone, iOS Safari,
  Firefox or desktop widths. The dev server runs with `npm run dev -- --port 3000` (with the
  relay on 8787); the cloud preview was served by `PORT=3000 STATIC_DIR=client/dist node
  relay/server.mjs`.
- Not run here: Playwright locally in the VM (missing system libraries), Swift tests (no Swift in
  the restored sandbox), `replica-test`/`replica-diff` browser suites.

## 7. Data and licences

- Roads, places, trails and addresses: © OpenStreetMap contributors, ODbL 1.0.
  `scripts/fetch-victoria-roads.py` and `scripts/fetch-victoria-addresses.py` read the Victoria PBF
  from `download.openstreetmap.fr/extracts/oceania/australia/victoria-latest.osm.pbf`
  (16 Dec 2026); `scripts/fetch-fixture-osm.py` cuts the CBD.
- Trails, cycleways, tracks and footpaths: © OpenStreetMap contributors, ODbL 1.0.
  `scripts/fetch-victoria-trails.py` reads the Victoria PBF from
  `download.openstreetmap.fr/extracts/oceania/australia/victoria-latest.osm.pbf` (15 Dec 2026);
  attribution is shown in the sheet beside the ride/walk note and in the footer.
- Public transport: Public Transport Victoria / Department of Transport and Planning, GTFS
  Schedule, CC BY 4.0 (`scripts/build-pt-fixture.py`); attribution, export id, validity window
  and "No live delays" are shown in the plan sheet.
- Fuel prices: © State of Victoria accessed via the Victorian Government Service Victoria Platform,
  CC BY 4.0. `scripts/fetch-fuel-prices.py` reads the official Fair Fuel Open Data API when
  `MICHI_FAIR_FUEL_CONSUMER_ID` is set (approved users only) and otherwise the community archive
  `nwbort/vic-fuel-archive` of the same feed. The 14 Dec 2026 snapshot is committed with the file.
- Cars: Australian Government — Green Vehicle Guide public search API (2004–2026) and Fuel
  Consumption Guide database 1986–2003 CSV (filtered to 1990–2003), CC BY 4.0.
  `scripts/fetch-vehicles.py`.
