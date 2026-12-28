# Koro Maps

Koro Maps is a self-hosted, MIT-licensed, open-data map and route planner for Victoria, Australia.
It is an offline-first web app (PWA): after one online visit a service worker keeps the app,
map data, addresses, fuel prices and timetable on the device, so search and route planning
keep working without a network. Group drives and accounts use a small self-hosted relay.
The **Data** pill on the map opens the saved data panel: fuel price and timetable dates,
**Check for updates**, the size of the saved copy (about 80 MB, mostly the road map and the state basemap) with
**Clear and save a new copy**, and an **Install Koro Maps** button when the browser offers one.

The app was called Michi, then OffGrid, and is now Koro Maps (24 December 2026). Some internal
names keep the old word "Michi" so saved copies and installed phones keep working: the browser's saved data keys (`michi.*`,
`michi-freshness-v1`), the offline cache (`michi-shell-…`), the saved-copy headers
(`X-Michi-Cached`, `X-Michi-Refresh`), the fuel secret `MICHI_FAIR_FUEL_CONSUMER_ID`, the
iPhone bundle id `app.michi.ios`, and the iPhone pack folder `Application Support/Michi/`.

## Hosted copy

`.github/workflows/pages.yml` publishes to GitHub Pages:

- `https://bhattiabdullah1959-wq.github.io/KoroMaps/app/`: the web app. Map, routes, fuel prices,
  public transport, trails and the garage work in the browser, and offline after the first
  visit. Accounts, group drives, push notifications, friends and the SOS relay board need the
  self-hosted relay below, so they are off on the hosted copy. To run the app and the relay on
  a public Node host instead, see "Host it online with accounts (Render)" under "Run it".
  To run it for free on your own computer with no cloud limits, see "Run it at home for free
  (no cloud limits)" under "Run it".
- `https://bhattiabdullah1959-wq.github.io/KoroMaps/`: the iPhone download page with
  `KoroMaps-unsigned.ipa`.

The workflow runs on a push to `main`, when the iOS workflow finishes, every day, and once
a month. The daily run rebuilds only the fuel prices. The monthly run rebuilds the road,
place, address, shop, public transport timetable and fuel fixtures with the scripts in `scripts/`,
runs the web tests on the new data, commits the files when they changed, and publishes the
result. To refresh by hand: Actions → Hosted web app → Run workflow → tick `refresh_data`
(everything) or `refresh_fuel` (fuel only). Set the repository secret `MICHI_FAIR_FUEL_CONSUMER_ID` to use the official
Service Victoria fuel API in that run; without it the script reads the daily public archive
of the same feed.

## What it does

- Search Melbourne CBD streets, 2.4 million Victorian street addresses (with a house number),
  1,188 cities, towns, suburbs and villages, 7,066 named trails, and shops and services from
  OpenStreetMap (supermarkets, department stores, fuel stations, post offices, national and
  regional parks, peaks and more).
  The whole result list is nearest first, whatever the kind of place. Only an exact town name
  (like Bendigo) is kept at the top. A shop search shows the category and locality, lists
  every matching store nearest first, and finds shops by brand or name, so "kmart" shows
  every Kmart in Victoria from the nearest to the farthest. A second word narrows by town
  ("kmart mildura").
- Map names: towns and suburbs, reservoirs, lakes, dams and bays, rivers, creeks,
  waterfalls, mountains (peaks), national parks, parks and reserves, shopping centres,
  campgrounds and visitor places, and roads from motorways down to local streets. Each
  kind appears from a set zoom level; names that would overlap on screen are hidden, and
  names stay clear of the top controls, the floating map controls (compass, zoom, layers,
  record and All Victoria in the right-hand column; the scale bar, attribution and bottom
  buttons, including the All Victoria pill in landscape) and an open sheet. While a drive plan
  is open, the route is fitted into the part of the map above the sheet. When the plan closes,
  the map moves back to the middle of the route area at the same zoom, and the names come
  back. The names are built into the offline copy from `scripts/build-victoria-labels.py`.
- Rest of Australia: pan or zoom out of Victoria and the map still shows the coast, the
  land and the state and territory borders (Natural Earth 1:50m, public domain, in
  `client/public/fixtures/australia-outline.json`, built by
  `scripts/build-australia-outline.py`), with the sea around it. Outside Victoria only the
  major names show: the eight capitals from the whole-continent view, other cities,
  national, state and regional parks, and famous landmarks (attractions, museums, historic
  buildings, bridges, lighthouses, stadiums, beaches, bays, ranges, gorges and similar
  places with a Wikipedia tag or a Wikidata item; natural places need a Wikipedia tag),
  then towns when zoomed in to a region, then petrol pumps when zoomed in to a town. They
  come from `scripts/build-australia-labels.py` (OpenStreetMap, ODbL 1.0) into
  `client/public/fixtures/australia-places.json.gz`, `australia-parks.json.gz`,
  `australia-landmarks.json.gz` and `australia-fuel.json.gz`. Roads, addresses, search,
  routing and the detailed basemap stay Victoria-only. Road and town data for any other
  state or territory at the same detail can be cut with
  `scripts/fetch-victoria-roads.py --state <id>` (vic, act, nsw, qld, sa, wa, tas, nt);
  the Australian Capital Territory files are in `client/public/fixtures/au-act/`. The web app
  loads a region pack on its own: it saves the region of the first position fix (`koro-region`
  in localStorage) and reloads once; when two later fixes in a row land in another state or
  territory, a notice offers to switch the map to that region (`otherRegionFor` in
  `region.ts`). A place in another state or territory shows that state's name on its
  search result, map pin and plan (`placeStateLabel` in `region.ts`): packs are cut by
  rectangles, so the Queensland pack holds towns just over the border, like Tweed Heads.
  A drive whose destination is outside the active region's roads (for example an invite link
  opened in another state) shows a notice with a "Switch map" button for the destination's
  region. `appUrl` in `client/src/data/base.ts` points every
  `/fixtures/victoria-…` path at that pack (`/fixtures/au-act/act-…`). The start point, the
  opening view, the coverage check and the "All …" button follow the region, and the saved
  offline copy for Victoria leaves the `au-*` folders out. Another region's pack files are
  saved by the worker as the page fetches them; on the first visit the page has already
  fetched them before the worker takes control, so once the worker controls the page it
  asks for the active pack's files again (`regionPackFiles` in `offline.ts`, called from
  `main.tsx`) and the worker saves them. Roads, trails and the timetable, which the
  routing worker loads, are added to that list by name (`REGION_WORKER_FIXTURES`) and
  asked for first (`warmOrder`), so the timetable and roads are saved before the large map
  files. The ACT pack holds roads, towns,
  elevation, contours, hillshade, basemap, labels, shops, addresses, trails and 4WD tracks,
  cut with the same scripts and `--state act` (`fetch-victoria-trails.py --origin 149.13,-35.2809`),
  and includes the Transport Canberra bus and light rail timetable (`scripts/build-act-transit.py`,
  from the Transport Canberra GTFS feed as republished by Transitous, CC BY 4.0). The Tasmania
  pack (`--state tas`, trails origin 147.325,-42.8821, files in `client/public/fixtures/au-tas/`) is
  built the same way and is selected when the position is in Tasmania. The New South Wales pack
  (`--state nsw`, trails origin 151.2093,-33.8688, files in `client/public/fixtures/au-nsw/`) is
  built the same way. Victoria's loose rectangle reaches into southern NSW, so inside the
  overlap the app picks between the two by the real border (the Murray River and the line to
  Cape Howe, `VIC_NSW_BORDER` in `region.ts`). The Northern Territory pack (`--state nt`,
  trails origin 130.8418,-12.4634, files in `client/public/fixtures/au-nt/`) and the South
  Australia pack (`--state sa`, trails origin 138.5999,-34.9285, files in
  `client/public/fixtures/au-sa/`, with the 141°E and 26°S straight borders in `regionFor`)
  and the Queensland pack (`--state qld`, trails origin 153.0251,-27.4698, files in
  `client/public/fixtures/au-qld/`, with the 141°E and 138°E lines and the bent QLD–NSW
  border polyline in `client/src/data/qldBorder.ts`) and the Western Australia pack
  (`--state wa`, trails origin 115.8605,-31.9505, files in `client/public/fixtures/au-wa/`,
  with the 129°E border in `regionFor`) are built the same way. Every Australian state and
  the Northern Territory now has a pack, and public transport timetables exist for every
  state and territory. The Tasmania (`tas-transit.json`),
  Northern Territory (`nt-transit.json`, Darwin and Alice Springs buses), South Australia
  (`sa-transit.json`: Adelaide Metro trains, the Glenelg tram, city and regional town
  buses), Western Australia (`wa-transit.json`: Transperth trains and buses),
  Queensland (`qld-transit.json`: 18 Translink feeds — South East Queensland trains, the
  Gold Coast G:link tram and buses, plus 17 regional town bus networks) and New South Wales
  (`nsw-transit.json`: Transport for NSW Timetables Complete GTFS — Sydney Trains,
  Intercity and NSW TrainLink trains, Sydney Metro M1, Sydney and Newcastle light rail,
  NSW TrainLink coaches and Sydney and regional buses; ferries, school buses and trackwork
  replacement services are left out) timetables come from the official GTFS feeds with
  `scripts/build-state-transit.py --state tas|nt|sa|wa|qld|nsw`; live departures and fare
  caps are Victoria only, and every planner outside Victoria shows a fare note card with a
  link to the operator instead (`faresNote` in `region.ts`). Each region with a
  timetable has its own public holiday list
  (`TAS_PUBLIC_HOLIDAYS`, `NT_PUBLIC_HOLIDAYS`, `SA_PUBLIC_HOLIDAYS`, `WA_PUBLIC_HOLIDAYS`,
  `QLD_PUBLIC_HOLIDAYS`, `NSW_PUBLIC_HOLIDAYS` in `fares.ts`, used by `transit.ts`).
- Lucky Dip: in the search bar only. Click the empty "Where to?" search box and choose Lucky
  Dip; there is no home-screen chip. It picks one of the trips you have planned on this
  device at random (not weighted by count or age), then picks a random new place near it
  that is not in your past trips: a town near a visited town, a trail near a visited trail,
  a place of the same category near a visited place, or for a visited street or address a
  town, trail or place near it (the kind is chosen at random first). Near means within
  50 km, then 150 km, then anywhere in Victoria. The dialog shows the new place, its kind,
  how far it is from the past trip, and "Spin again" and "Plan trip". The list keeps the 60
  newest places, stays on the device and is not synced to an account. The old iPhone app
  still has the home-screen chip and the old past-trip pick rule (see ios/MAC-CHECKLIST.md).
- Tap a place name on the map (a city, town, suburb, park, lake, river, waterfall, peak,
  shopping centre, place or petrol pump, not a road name) to open the drive sheet and plan a
  route to that place at once, at the place's map point. Tap any other spot (open ground or a
  road name) to drop a pin there only: no route starts. The pin is named after the closest map
  name: within 1.5 km the name itself, within 25 km "Near <name>", else "Pinned location".
  The pin shows the hint "Double-click to go here" ("Double-tap to go here" on a touch
  screen); a double click or double tap on that spot plans a route to the pin. Double-click
  zoom is off on the map so a double click never zooms. While adding a stop, a tap on a place
  name adds that place as a stop, and a tap on open ground drops a pin that a double click
  adds as a stop ("Double-click to add this stop"). Route planning uses the roads in the road file only: Victoria and the strip of
  southern New South Wales inside the road data box (about latitude -33.75 to -39.45 and
  longitude 140.6 to 150.55, which keeps border towns such as Albury, Moama, Yarrawonga and
  Mildura). A pin or start outside that box is refused with a message ("No route to this pin:
  Koro Maps plans routes on Victorian roads only.") instead of snapping to a road far away.
  Petrol pumps (OpenStreetMap
  `amenity=fuel` with a name or brand) show as amber ⛽ names when zoomed in to a town,
  across Australia.
- Plan car routes with speed limits, "Scenic / back roads" and "Prefer main roads" choices, and a
  garage of real Australian cars
  with a fuel-stop planner using published fuel prices. The price list covers Victoria only:
  drives in other states show fuel use and range, with a note that fuel stops cannot be planned
  there. Lock a petrol car to 95 or 98 octane, a
  diesel to premium diesel, or tick the fuel brands you use. Add roof racks, a full load, a
  camper trailer or a caravan to raise the fuel figure. The planner keeps a 15% reserve, warns
  when you arrive below it, and shows a "Point of no return" when the next matching station is
  further than a full tank minus the reserve. Stations with opening hours in OpenStreetMap are
  checked at the planned arrival time: a station that is closed then is left out of the stops
  and named under the plan, and the fuel stops say "Open when you arrive". Stations with no
  tagged hours are flagged more strongly when the drive reaches them between 10 PM and 6 AM,
  with the arrival time, so a late-night driver knows to confirm before relying on them. When one tank is not enough, the
  alert offers "Plan the stops"; after the stop plan is shown, the amber one-tank warning is
  replaced by a line that names how many fuel stops the plan adds. Add your own car when the list has no
  match, edit any garage car (fuel use, tank, name and more), and attach up to 4 photos that
  stay on this device.
- Live turn-by-turn guidance on the web map for a car route: a Start button follows your GPS
  position, rotates the map to your heading, shows the next turn and the distance and time
  left, speaks prompts (with a Voice on/off switch), and plans a new route if you go off it.
  Spoken prompts come at distance bands that scale with your speed, so the warning time is
  about the same on a highway and in town: 800, 300 and 80 m from 80 km/h up (the last one
  is just "Turn left"), 600, 200 and 60 m from 60 km/h, and 500, 150 and 40 m below that.
  When the device gives no speed, the bands follow the posted limit of the road under the
  car; when neither is known, they stay at 500, 150 and 40 m. Each band is spoken once per
  turn, and a change of speed never repeats a band already spoken for that turn.
  When a new route was planned, or you are off the route, the guidance banner shows a
  "Keep my route" button: it puts the planned route back, keeps it and directs you back to it
  (the banner shows how far you are off the route and says "Return to your route."). No new
  route is planned until you are back on the planned route or press the button again; automatic
  rerouting then resumes.
  The bar also shows your current speed in km/h when the device reports it; when the
  device gives no speed, nothing is shown rather than a guessed number. Next to the speed it
  shows the posted speed limit of the road under the car from OpenStreetMap `maxspeed` data
  (for example `limit 40 km/h`); a road with only a road-class speed default shows no limit.
  A reroute uses the posted limits of the new route. Near a turn, the guidance banner shows a
  lane strip from OpenStreetMap `turn:lanes` data: one box per lane of the road under the car,
  left to right, with an arrow for each direction that lane serves (for example left and
  straight, then right), a plain box for a lane with no arrow, and the note "Lanes from map
  data · OpenStreetMap". The strip shows from 500 m before the turn while the car is on the
  tagged road, and only for a turn at the end of that road. A road with no `turn:lanes` tag, an
  untagged stretch, off-route driving and the arrival show no strip; nothing is guessed. Lane
  data comes only from OpenStreetMap tags, so the strip appears only on roads that are tagged.
  On a drive with stops, guidance speaks "You have reached your stop, <name>." when the car
  reaches each stop, and the stop is then dropped from the drive: a later new route goes on to
  the next stop or the destination and does not send the car back to a stop it has passed. A
  detour before the stop keeps the stop: a stop counts as reached only when the car is on the
  route at or past the stop, so an off-route position, even one that projects past the stop,
  never drops it and the new route goes through the stop. When guidance ends after a stop was
  reached (End, Done or Escape), the drive is planned again from where the car is to the
  destination and the stops still to come, so the drive sheet shows the road ahead and not
  the old route through the stop; a chosen start place is dropped then, so the sheet shows
  my location and the route from the car. After arrival the plan stays as it was. When the
  driver accepted a fuel stop plan, the guidance bar names the next planned fuel stop with the
  distance along the route to its turn-off, and the banner also shows it from 2 km before
  that point, with how far the station is off the route. When the car reaches the turn-off
  the text says "at the turn-off", and the stop is dropped once it is passed.
  While guidance runs,
  the app asks the browser for a screen wake lock so the screen stays on and GPS and speech
  keep working. A "Keep screen on" switch in the guidance bar turns this off and on (on by
  default, saved on the device). The lock is released on End, on arrival and when the tab is
  hidden, and asked for again when the tab comes back. A browser without the Screen Wake Lock
  API shows a disabled "No screen lock" button and guidance still works.
- Back to results from the drive plan: when a plan comes from the search results list, the plan
  shows "Back to results" above the activity chips. It closes the results view, puts the same
  search text back in the search box and shows the same result list, while the plan stays as
  it is (destination, travel mode, stops and route are kept). Press Cancel or Escape in the
  list to come back to the same plan, or pick another result to plan that place instead. A
  plan that did not come from the result list (Lucky Dip, Home or Work, an invite link, a map
  pin, "Start from this place instead") shows no "Back to results" button.
- A Data status panel shows how old the saved fuel prices and timetable are, warns when they
  are stale or the timetable is about to end, and checks for newer copies when online. Outside
  Victoria the fuel row says that fuel prices cover Victoria only, and the check does not
  fetch the fuel file.
- Add up to 20 stops in the order you choose, remove stops, and see numbered waypoint pins.
  Stops work for all five activities and travel in invite links. Stops are never reordered.
- Ride (mountain bike, road bike), walk, or take public transport (trains, trams, buses,
  coaches) from the saved PTV timetable, with a date and time picker: pick "Leave at" for a
  departure or "Arrive by" for the latest trip that still arrives in time. A ride or walk
  starts and ends on the nearest path or road that the activity may use, with a short
  straight walk from there to your position or destination, so a bike plan still works when
  you or the destination are in a footway-only place such as a park or station forecourt.
  When a better location fix arrives, an open car, bike, walk or public transport plan is
  worked out again from the new position.
- Public transport mode (Account, Settings, or the Public transport chip on the map): every
  trip becomes a public transport plan. Each step shows the line with its colour, where to
  board, the times, how many stops, and where to get off. A "leave now" plan is worked out
  again from the live clock when the app comes back to the screen; a chosen date and time
  stays as picked. A ticket card shows the myki daily
  cap for the travel day (with a switch for a concession myki at half the adult cap, and
  Victorian public holidays on the weekend cap), the Free Tram Zone rule and the V/Line
  paper-ticket rule. On a Victorian public holiday that falls Monday to Friday, the plan uses
  the Sunday timetable (the Saturday timetable if the Sunday table has no trip) and says so.
  When the app is online
  and the relay has a PTV key, the plan asks the PTV Timetable API for live departures and
  marks each ride "Live" with its delay, or "Cancelled"; a ride with no live match says so and
  keeps the timetable time. No timetable time is ever labelled live. Car and fuel parts are
  hidden in this mode.
- Map layers panel: 4WD tracks and fire trails coloured by OSM grade 1–5 with surface, 4WD-only,
  seasonal and closed marks and gate dots (from zoom 10); 100 m contour lines with 500 m index
  lines; terrain shading; and the elevation under the map centre. On PC all three layers start
  on; on phones all three start off to keep the map smooth, and the Layers panel turns them on.
  A car route shows climb, descent and steepest gradient, and warns before it uses a grade 4–5,
  4WD-only, seasonal, gated, soft-surface or closed track.
- GPS track recording: start, pause and finish a recording (paused time is left out of the track
  time, and the paused tail is left out when a paused track is finished), watch live time, distance,
  climb and points, keep saved tracks on the device, show them on the map, rename or delete them, and
  export GPX 1.1 files. The browser records while the tab stays open (it asks to keep the
  screen awake where supported); the iPhone app records in the background with the screen
  locked.
- The map opens north-up (0° bearing) on the whole of Victoria, drawn from a vector tile
  basemap (`victoria-basemap.pmtiles`, 15 MB, 5,174 tiles, zoom 0–12): Port Phillip Bay and
  the coast, lakes and reservoirs, parks and forests, built-up areas, rivers, and roads
  (motorways and primary roads from zoom 4, secondary from zoom 6, local streets from zoom
  12, overzoomed above). A note at the bottom left says "Loading the map…" until it arrives.
  The 94 MB road GeoJSON is not fetched to draw the map. After the map loads, a background Web
  Worker starts fetching and building the car and trail graphs (and the first long route
  starts it sooner if needed); the worker keeps the graphs so the first long route is a short
  message round trip. If a worker is unavailable, the app is offline, or a scenic route needs
  the elevation callback, the existing main-thread graph builder takes over.
- Map controls: compass (tap to point the map north again and make the tilt flat), zoom
  buttons, layers, GPS track recording, "All Victoria" (returns to the whole-state home
  view, north-up), scale bar, locate (centres and zooms on the device position when it is
  known, placing the blue dot in the clear map area below the chips, and returns to the
  whole-state view north-up when it is not), garage, light/dark theme, and saved Home and
  Work places. On narrow phones (340 px or less) the "All Victoria" button shows only its
  map icon, and on short landscape screens it sits in the bottom row; the "No saved places
  yet" hint is hidden on narrow or short screens so it cannot cover the map tools. A saved Home or Work has a small × beside it that
  removes it from the device (and from the account copy when signed in); it comes back as
  "Add Home" or "Add Work". Pins, the blue dot and the scale bar follow the map while it
  is dragged, pinched or zoomed, not only when the movement stops. Place names stay on
  their roads and places during a drag, pinch, zoom or heading turn: every shown name moves
  with its map anchor on each camera frame, and the same set is kept until the map stops,
  when the app chooses the names for the new zoom and view. Road names turn to match the
  projected road. Names move with CSS transforms and direct page updates, so a camera frame
  does not redraw the app's React screen. On phones the map canvas is capped at 1.5 times
  screen density (instead of the phone's 2x or 3x) to keep touch pan and pinch smoother. A
  name whose box would touch a control or open panel over the map (the top header with
  the search bar, chips and hint; an open drive plan, layers or other sheet; the search
  results list or quick suggestions; the Start button; the right-hand tool column, the
  scale bar, the attribution or a bottom button) after the map settles is left out, so
  nothing covers part of a name. The map also chooses the names again when a sheet, the
  search results or the quick suggestions open, close or change their list. Two names never share screen space either: a name whose
  screen box (from its length, kind and angle) would touch a name already placed is left
  out, even when their anchors are far apart.
- Route start: the web app asks the browser for a location and puts the blue "you are here"
  dot there, measures the distances in search from there, and starts every route from there
  (the plan says "from you"). A fix of any accuracy is used: a laptop or desktop browser
  often gives a Wi-Fi fix 100 m or more wide, and a vague fix is still better than none.
  The dot keeps the tightest fix: a more accurate fix always replaces a vaguer one (so
  the dot snaps from a Wi-Fi fix to GPS), a vaguer fix moves the dot only when the dot
  lies outside the area it describes (the device moved), and fixes of the same accuracy
  move it only after 15 m (half the accuracy radius for a vague fix). The soft halo
  around the dot is drawn as wide as the fix's accuracy on the ground (22 px at least,
  240 px at most) and the dot's label gives the radius ("Your position, within about
  1.5 km"). When the fix is wider than 100 m, a hint under the chips says the location
  is approximate and tells you to turn on Precise Location for the browser or search
  for a place to start from. After the centre-on-my-location button, the map follows
  the dot when a better fix arrives (until you drag the map or press Show all of
  Victoria); an open drive plan planned from the fallback centre or from a vaguer fix
  is planned again from the better position. The browser position becomes the default route start only when it lies
  inside the mapped roads (Victoria); a fix outside them still shows the dot and the
  centre-on-my-location button, while the start says "Melbourne CBD". If the browser
  blocks location, a hint under the chips says so and asks you to allow location and
  reload; the start then says "Melbourne CBD". The "From: …" chip on the map and the "START FROM" row in
  a drive plan let you choose another start: press "Change" to search for a place, press "My
  location" to go back to the device position, or press "Start from this place instead" on a
  place (for example a waterfall) to make it the start and then search where to go. A chosen
  start lasts for that drive and resets to My location when the drive plan closes. The
  iPhone app routes from the current phone position (it waits for a fix instead of using a
  fallback) and has no start chooser yet.
- Safety (the **Safety** chip on the map, the alert button in a drive plan footer, or the red
  SOS button on the guidance banner): emergency SOS with six presets (snake bite, crash or
  injury, stranded or bogged, lost or off-track, medical/heat/water, and general SOS behind a
  3-second cancel countdown) and a pinned Call 000 button. The SOS code is 27 characters
  (`K1.…`, 18 bytes) and carries the category, start time, position, elevation, battery and a
  48-hour expiry. Share it as a message or a `#sos=` link, or paste a code or message from
  someone else to see their position, status and matching guide card. While an SOS is active
  the screen keeps breadcrumbs on the device (every 30 s in the first hour, 5 min to hour 12,
  15 min after that or under 20% battery, and every 25 m of movement) and shows the live
  position, elevation and battery. It asks the browser to warn before closing or reloading
  the tab, keeps the screen awake where supported, and says if tracking paused while Koro
  Maps was in the background. After a reload the map shows "Your <kind> SOS is still
  active. Open it." so the same code can be reopened. Koro Maps does not call 000. When a Koro
  relay is reachable, an active SOS code is uploaded to the relay's SOS board (see below), with
  or without an account. If the uploader is signed in, the relay also sends a high-priority Web
  Push alert to mutual friends marked as emergency contacts who turned notifications on, and
  tapping it opens the SOS. Other phones can pick the code up from the board too. The hosted
  copy has no relay, so there the code stays on the device.
- Offline field guide: 18 cards in four topics (first aid, recovery and the track, bushfire and
  weather, signalling and survival), stored in the app and opened from the Safety sheet, with
  saved cards. The cards are Koro Maps' own short wording of widely taught Australian
  practice, checked in December 2026 against the ANZCOR first aid guidelines and
  Australian emergency advice; they are a guide, not a replacement for training or for
  calling 000.
- Open an invite link to share a drive or run a live group drive with ordered stops and stop
  requests and votes. If the relay cannot be reached, the invite sheet says so: the link
  still carries the drive plan, but live positions and stop votes wait for the relay.
- Send a drive invite notification to a friend's account (Web Push), so it arrives even when
  Koro Maps is closed. An SOS started while signed in sends a high-priority Web Push alert to
  marked emergency contacts who have notifications on; the notification stays on screen until
  acted on, vibrates where supported, and opens the SOS when tapped.
- Optional email/password accounts on the same relay. A signed-in account syncs the garage and
  saved Home and Work to other devices, including after clearing browser data. While the app is
  open and online, it pulls the account copy every 15 seconds (hidden tabs skip the pull), so
  garage edits and Home/Work changes made on another device show up without a reload; friends
  already poll every 15 seconds. When the relay
  cannot be reached, the Account sheet says so and a sign-in or sign-up attempt says to check
  the connection.
- Your data and delete controls in Account: a plain list shows what Koro Maps keeps on
  this device (garage, Home and Work, car photos, planned places, settings, saved tracks, SOS
  code, trail and carried codes, saved guide cards, friend list copy, queued messages, hosted
  group drives and the saved offline copy) and what goes to the Koro Maps relay when it is used
  (account, account sync, friends, group drives, SOS, notifications and live public transport
  times). "Delete all data on this device" asks for one confirmation, then turns off drive
  notifications, signs out first when signed in (so the account copy cannot come back on the
  next load), removes every Koro Maps key in localStorage and sessionStorage, car photos in
  IndexedDB, the `michi-shell-` caches and the service worker, and reloads to a fresh app. It
  leaves other apps' keys on the same site alone. A signed-in account also gets "Delete my
  account": `DELETE /api/auth/me` removes the account, all its sessions, garage and places,
  friend links, friend code and push subscriptions, then this device is cleared too. The saved
  offline copy is saved again by the service worker when the app next opens. Offline, a
  signed-in delete asks for the internet first, so the relay sign-out is not skipped.
- Driver road reports over the relay: during live guidance, "Road closed" and "Hazard"
  buttons send the kind and your current position to the relay (`POST /api/hazards`). A road
  closure lasts 60 minutes and a hazard lasts 30 minutes. A second report of the same kind
  within 150 m and 10 minutes confirms the first: the count goes up and the report lasts
  longer, up to 3 hours after the first report. Reports stay in the relay's memory only and
  carry no name or account; the relay rounds the position to about 11 m and takes 5 reports
  per client and 12 per address per 10 minutes. A relay restart clears them. The drive plan
  lists reports on the route (for example "Road closed 2.4 km ahead · reported 15 min ago ·
  2 reports"), and guidance shows a warning with "Find a new way" when a report lies within
  800 m ahead. "Find a new way" plans a new route from where you are that keeps away from the
  reported spot (150 m for a closure, 100 m for a hazard); when the saved map has no other
  way through, the route stays as it is and the banner says so. The hosted copy has no relay,
  so the buttons are replaced by "Road reports need a Koro Maps relay. This copy has no
  relay." Reports are warnings from other drivers on the same relay, not official closures.
- Friends and live pins (Account → Open Friends, or Safety → Emergency contacts): both people
  need a signed-in account on the same relay. Add a friend with their code or invite link; the
  other person accepts or declines. Each friend row shows their live position with battery,
  last-updated time and the accuracy of their fix when the relay has it (for example
  "(±12 m)") (or "Last known spot" from the copy kept on this device, or "SOS active"),
  the coordinates, and a pin on the map. Sharing starts off for every friend; choose Off, 1 hour,
  or Until I arrive (turned off when live guidance ends, including End, a new destination and
  arrival, and capped at 24 hours by the relay).
  "Pause my location" (ghost mode) stops sharing and forgets the stored position at once.
  "Freeze pin" hides one friend from your map and list. Positions and pings stay in the relay's
  memory only and are never written to its disk; the friend list, codes, share modes, pause and
  freeze settings are saved. An emergency contact marked by a friend sees that friend's live
  position and SOS pin while their SOS is active, even if they paused, stopped sharing or the
  pin is frozen, and gets a Web Push alert when the emergency contact starts an SOS while signed
  in. While a friend's SOS is active, the map shows a banner with their name that opens Friends.
  A message that waits in the outgoing queue (for example a share change made while offline)
  is sent when the connection returns, and its warning clears once the queue is empty and the
  relay answers. Queued friend messages are dropped when you sign out or switch account, so
  they are never sent under another account. Each friend row knows if it is an emergency
  contact; Safety shows how many are set and
  whether the SOS code reached the relay. Because iOS Safari does not expose the Battery Status
  API, the Safety sheet has quick battery presets (Auto, Low under 20%, 20%, 50%, 100%); a picked
  preset is kept on the device and used for friend pings and the SOS display instead of the
  browser reading.
- SOS relay board: an active SOS code is sent to the relay (`POST /api/sos/upload`, in memory
  only, 48-hour expiry, last 500 kept, no account needed). Other Koro Maps phones read the board
  (`GET /api/sos/inbox`), keep the codes on the device and upload them again as a data mule, so
  a code can come back after the relay restarts. A code is uploaded once per SOS. When the
  uploader is signed in, the relay pushes one high-priority alert per SOS code (TTL 48 hours) to
  each mutual friend the uploader marked as an emergency contact; a retry of the same code does
  not buzz them again. Tapping the notification opens `#sos=<code>`. The relay still never calls
  000, SMS or email.
- Relay link and outgoing queue (web): the Friends sheet and SOS screen show relay latency, mark
  the link "weak signal" when answers take longer than 800 ms, and show "offline" when the relay
  cannot be reached. Friend actions, SOS uploads and position pings that fail with a network or
  server error go into a small outgoing queue (up to 100 messages) and are sent again, in order,
  when the relay answers or the app refreshes. A browser cannot change the phone's Wi-Fi or
  mobile data by itself; that switch is the phone's job.

## Run it

Needs Node.js 22 or newer.

```sh
# Web app: install, test, build
cd client
npm ci
npm test
npm run build

# Serve the built app and the relay together (one process, port 3000)
cd ..
PORT=3000 STATIC_DIR=client/dist node relay/server.mjs
```

Open `http://localhost:3000`. For development, run the relay on 8787 (`cd client && npm run relay`)
and Vite on 5173 (`npm run dev`); `/api` is passed through to the relay. The service worker
only runs in a built copy, not in dev.

Optional relay environment variables: `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET`,
`FACEBOOK_CLIENT_ID` + `FACEBOOK_CLIENT_SECRET` (sign-in providers), `PUBLIC_URL` (OAuth redirect
base and public site origin for drive invite notifications; set it when a proxy rewrites Host),
`ACCOUNTS_FILE` (where accounts are stored, default `relay/.data/accounts.json`),
`FRIENDS_FILE` (friend codes, friend lists, share settings, pause and freeze settings,
requests and emergency-contact marks, default `relay/.data/friends.json`, reloaded after a
restart; live positions and the SOS board are kept in memory only and start empty),
`GROUP_FILE` (saved group drives, default `relay/.data/groups.json`, reloaded after a restart),
`PUSH_FILE` (drive notification subscriptions, default `relay/.data/push.json`), `VAPID_FILE`
(the Web Push signing key, generated on first start, default `relay/.data/vapid.json`),
`VAPID_SUBJECT` (contact for push services, such as `mailto:you@example.com`),
`UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` (optional free remote store over the
Upstash Redis REST API; when both are set, the relay restores the five JSON state files from
Upstash on start and copies every save to it, so accounts survive a host without a disk;
`STATE_KEY_PREFIX` changes the key prefix, default `koro-maps:state:`), and for account
emails (verification codes and password reset) `MAIL_WEBHOOK_URL` with optional
`MAIL_WEBHOOK_TOKEN`: the relay posts `{ to, subject, text }` as JSON to that URL. With no
webhook set, the message is printed to the relay's output so the owner can copy the code.

For the live public transport check, set `PTV_DEV_ID` and `PTV_API_KEY` on the relay (free key
from the PTV open data portal, opendata.transport.vic.gov.au). The relay then answers
`GET /api/ptv/live?lat=&lng=&date=DDMMYYYY` with live departures near that point (PTV Timetable
API v3, signed on the server). Without the two variables the route replies
`{ ok: false, reason: "not_configured" }` and the app says live times are not connected and
uses the saved timetable. The hosted copy has no relay, so it always uses the saved timetable.

### Run it at home for free (no cloud limits)

Run the relay on a computer you own. The same Node process serves the app and the API, and all
account, friend, group-drive, push and VAPID files stay on that computer in `relay/.data/`.
Render, Upstash and other cloud services are not used, so there are no cloud quotas, no monthly
fees and no sleep timer.

**The computer must stay on all the time.** The site and accounts work only while the script is
running and the computer is awake and connected to the network. If the computer sleeps, shuts
down or loses its network, nobody can sign in, sync, use friends or join group drives until it
runs again. Set the power settings so the computer does not sleep. Start the script again after
a reboot, or add `node scripts/start-home-relay.mjs` to your login startup. Files in
`relay/.data/` stay on the disk and are there when it starts again. Copy that folder to make a
backup, and keep the copy private: it holds password hashes and the push private key.

**Start it**

Needs Node.js 22 or newer and `npm` (to build the app). From the project root:

```sh
node scripts/start-home-relay.mjs
```

The script checks Node, installs web dependencies on the first run, builds the app, turns
Upstash off, starts `relay/server.mjs` on port 3000, and prints the addresses and data folder.
To use another port, run `PORT=8080 node scripts/start-home-relay.mjs` (PowerShell:
`$env:PORT=8080; node scripts/start-home-relay.mjs`). Press Ctrl+C to stop. The script always
removes `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` from its environment, so home
mode never sends data to a cloud store.

**Use it on home Wi-Fi**

Open the address the script prints on a phone or another computer on the same Wi-Fi, for example
`http://192.168.1.50:3000`. If the first connection fails, allow Node.js through the computer's
firewall on private networks (Windows asks the first time). The router can give the computer a
new address after a reboot; run the script again to see the new address.

- On the computer itself, `http://localhost:3000` is a secure address. The map, accounts,
  offline saved copy, exact location and notifications work there.
- On a phone at `http://192.168...`, the browser treats the page as not secure. The map, search,
  routes, accounts and sync work, but exact GPS location, the offline saved copy and push
  notifications can be blocked. Use the HTTPS Tailscale Funnel address below on phones for those.

**Use it away from home with Tailscale Funnel (free HTTPS)**

Tailscale Funnel gives the relay a public HTTPS address that works from mobile data and other
Wi-Fi. It needs no open router port and no domain or paid server. Tailscale's free Personal plan
needs no payment card and is for non-commercial use; it is limited to 3 users and 100 devices
(people who open the Funnel link do not need a Tailscale account). Funnel is in beta, has
unpublished speed limits and lists no monthly traffic cap.

1. Install Tailscale on the relay computer and sign in at [tailscale.com](https://tailscale.com).
   In the Tailscale admin console, turn on MagicDNS and HTTPS for your tailnet if they are off.
2. In a terminal on the relay computer, run (use your port if it is not 3000):
   ```sh
   tailscale funnel --bg 3000
   ```
   Tailscale prints a public address like `https://<computer>.<your-tailnet>.ts.net`. Keep
   Tailscale running on the computer. Turn Funnel off in the Tailscale admin console when you do
   not want the public address.
3. To make Google/Facebook sign-in callbacks and drive notifications use the public address,
   stop the relay, set `PUBLIC_URL` to that HTTPS address, and start it again:
   ```sh
   PUBLIC_URL=https://<computer>.<your-tailnet>.ts.net node scripts/start-home-relay.mjs
   ```
   In PowerShell: `$env:PUBLIC_URL="https://..."; node scripts/start-home-relay.mjs`. For
   Google sign-in, add `https://<computer>.<your-tailnet>.ts.net/api/auth/oauth/google/callback`
   to the Google OAuth app and set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` before starting.
   For Facebook sign-in, add the same address ending in
   `/api/auth/oauth/facebook/callback` and set `FACEBOOK_CLIENT_ID` and `FACEBOOK_CLIENT_SECRET`.
4. Anyone with the Funnel address can open the app and create an account. Share the address only
   with people you trust.

**What it can do**

- Serve the full Koro Maps web app and relay at one address: map, search, routes, fuel planner,
  garage, public transport, tracks, safety guide and the offline data.
- Email and password accounts, plus optional Google and Facebook sign-in when their keys and
  `PUBLIC_URL` are set. Sync the garage and saved Home/Work between signed-in devices.
- Email verification and password reset codes, printed in the relay terminal. Set
  `MAIL_WEBHOOK_URL` (and optional `MAIL_WEBHOOK_TOKEN`) to send them by a mail bridge.
- Friends and live pins, emergency contacts, pause/freeze, and the SOS relay board.
- Live group drives with positions, ordered stops, stop requests and votes.
- Drive invite push notifications where HTTPS and a supported browser are used.
- Live public transport departures when `PTV_DEV_ID` and `PTV_API_KEY` are set (free PTV key).

Saved on the computer: `relay/.data/accounts.json`, `friends.json`, `groups.json`, `push.json`
and `vapid.json`. Live friend positions and the SOS board stay in memory and clear when the
relay restarts. There are no cloud limits; the real limits are the computer's disk, memory,
upload speed and the power and internet you already have. If the computer is off, the relay is
off.

### Host it online with accounts (Render)

`render.yaml` in the repo root defines one Render web service on the **free** plan that runs
`relay/server.mjs` with `STATIC_DIR=client/dist`, so one Node process serves the built app and
the API at the site root (not under `/KoroMaps/app/`). Render's free service has no persistent
disk, so the relay also saves its five JSON state files (accounts and sessions, friends, saved
group drives, push subscriptions and the VAPID key) to a free Upstash Redis database over its
REST API. The relay restores those files from Upstash on start and copies every save to it, so
accounts keep working after a Render sleep, restart or deploy. The blueprint sets
`PUBLIC_URL` from `RENDER_EXTERNAL_URL`, so OAuth callbacks and drive notifications use the
service address. With neither Upstash variable set the relay still runs, but uses local
files only and loses them when Render restarts it.

Cost: **$0/month, no payment card on either service** (checked 26 December 2026).
- Render free web service: 512 MB RAM, 0.1 CPU, 750 instance hours per workspace per month,
  5 GB outbound bandwidth per month, free HTTPS on the `onrender.com` address. It sleeps
  after 15 minutes with no traffic and wakes in about 1 minute; the first request after a
  sleep waits for that wake. The app's saved copy is about 80 MB per new device, so a few
  new devices a month stay inside the 5 GB bandwidth.
- Upstash Redis free plan: 250 MB data, 500,000 commands per month, 1 database, REST API.
  Free databases are archived after about 30 days with no requests; Upstash emails warnings
  at 15 and 22 days and keeps a backup that can be restored from the console. Open the app at
  least once a month, or use the included keep-awake workflow (step 6), to avoid archiving.

Steps:

1. Create the free Upstash database first: sign in at
   [console.upstash.com](https://console.upstash.com) with GitHub, Google or email (no card),
   choose **Create Database**, pick **Redis**, enter any name (for example `koro-maps`), pick
   the region closest to Victoria (for example Singapore) and the **Free** plan. Open the
   database, go to **REST API** (or **Connect** → **REST**), and copy
   `UPSTASH_REDIS_REST_URL` (the `https://…upstash.io` endpoint) and
   `UPSTASH_REDIS_REST_TOKEN`. Treat the token like a password.
2. Sign in at [render.com](https://dashboard.render.com/register) with the GitHub account
   that owns the repo (`bhattiabdullah1959-wq`). Choose **New → Blueprint**, connect the
   `bhattiabdullah1959-wq/KoroMaps` repository, keep the branch `main`, and press **Apply**.
   Render reads `render.yaml` and creates the free web service `koro-maps-victoria` with no
   disk. When asked for `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`, paste the two
   values from step 1. If you add or change them later under **Environment**, let Render
   redeploy.
3. Wait for the first build and deploy (about 3–6 minutes: it installs the client, builds it
   and starts the relay). Open the service URL shown at the top, for example
   `https://koro-maps-victoria.onrender.com`. A free service may take about a minute to wake
   on the first request.
4. Check `https://<your-service>.onrender.com/api/health` returns `{"ok":true,"rooms":0}`,
   and check **Logs** show `remote store: on`. Open the site, go to **Account**, create an
   account with email and password, sign in, save a car in the garage, add Home or Work, and
   sign out. Wait a few seconds, then force a fresh start (**Manual Deploy → Deploy latest
   commit**, or **Restart service**). After the service wakes, sign in again: the account,
   garage and saved places come back from Upstash even though the Render disk was empty.
   The first start also saves `vapid.json` in Upstash, so drive notifications keep the same
   Web Push key.
5. Optional sign-in providers and email, under the service's **Environment** tab (add the
   keys, then let Render redeploy):
   - Google: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`; allowed redirect URI
     `https://<your-service>.onrender.com/api/auth/oauth/google/callback`.
   - Facebook: `FACEBOOK_CLIENT_ID`, `FACEBOOK_CLIENT_SECRET`; redirect URI
     `https://<your-service>.onrender.com/api/auth/oauth/facebook/callback`.
   - Email verification and password reset: `MAIL_WEBHOOK_URL` and optional
     `MAIL_WEBHOOK_TOKEN` (the relay POSTs `{ to, subject, text }`). Without a webhook the
     code is printed in the service's **Logs** so the owner can copy it.
   - Live public transport: `PTV_DEV_ID`, `PTV_API_KEY`.
6. Optional keep-awake for Upstash: add repository secrets `UPSTASH_REDIS_REST_URL` and
   `UPSTASH_REDIS_REST_TOKEN` under GitHub **Settings → Secrets and variables → Actions**.
   The free `.github/workflows/keep-data-alive.yml` workflow then sends a weekly `PING` to the
   database so the free database is not archived after 30 idle days. Without the secrets the
   workflow does nothing and succeeds.
7. Optional custom domain: **Settings → Custom Domains**, add the domain and the DNS record
   Render shows. Then set `PUBLIC_URL=https://your.domain` instead of the blueprint's
   `RENDER_EXTERNAL_URL` link (in `render.yaml` or the service's **Environment** tab), so
   sign-in callbacks and push notifications use the domain, and redeploy. Use the domain in
   the OAuth redirect URIs. HTTPS is automatic.
8. Backups: the state lives in Upstash under the keys `koro-maps:state:accounts.json`,
   `friends.json`, `groups.json`, `push.json` and `vapid.json`. Open the database's **Data
   Browser** in the Upstash console to view or copy them. Render's local copies in
   `/tmp/koro-maps` are only a cache and are wiped on restart.

Limits to know: one service instance only; live positions and the SOS board are in memory and
clear on restart or wake, by design, while accounts, friends, saved drives and push keys
survive in Upstash; the free Render service sleeps after 15 idle minutes and wakes in about a
minute; Upstash free has 500,000 commands per month (the relay makes about one read and one
write pipeline per start or saved change, well inside that) and archives after 30 idle days
unless kept awake. GitHub Pages stays up as the static copy without accounts. If you later turn
on billing, Render's Starter instance with a disk and `plan: starter` in `render.yaml` avoids
the sleep; the Upstash store can stay off then.

## Checks

```sh
cd client && npm test                       # Node tests (network, addresses, search, fuel, transit, relay...)
cd client && npm run build                  # Vite build + dist/sw.js precache manifest
python3 replica/design/contrast.py replica/design/tokens.json   # colour contrast gate
python3 scripts/make-web-icons.py --check   # PWA icon sizes and files (needs Pillow)
```

GitHub Actions runs the Node tests, the build, the contrast check and both icon checks on every
push (`.github/workflows/web.yml`).

The iOS app in `ios/` is a separate SwiftUI tree with its own workflows and notes; it has not
been compiled in this environment. To make an unsigned sideload IPA on GitHub, push the
repository to a public repo, open **Settings → Pages → Build and deployment** and set
**Source** to **GitHub Actions** once, then run the **iOS unsigned IPA** workflow (or push a
tag `ios-v*`). When it passes, the IPA and a download page are at
`https://<owner>.github.io/<repo>/` (`KoroMaps-unsigned.ipa`), and the run keeps the
`koromaps-unsigned-ipa` artifact. The page source is in `site/`; see `site/README.md` and
`ios/SIDELOADING.md` for sideloading with SideStore, AltStore Classic or Sideloadly.

## Data and licences

All map data is open data, bundled as fixtures in `client/public/fixtures/` so the app works offline:

| Data | Source | Licence |
| --- | --- | --- |
| State basemap: water, parks (2 ha and more), built-up areas, rivers, streams and roads, PMTiles vector tiles (`scripts/build-victoria-basemap.py`) | OpenStreetMap and the elevation grid (sea derived from it) | ODbL 1.0; terrain attribution on screen |
| Melbourne CBD streets | OpenStreetMap | ODbL 1.0 |
| Victorian main roads, places, trails and addresses | OpenStreetMap, extracted with `scripts/fetch-victoria-*.py` | ODbL 1.0 |
| Victorian shops, services, parks and peaks | OpenStreetMap, `scripts/fetch-victoria-pois.py` | ODbL 1.0 |
| Map names: towns, water, rivers, waterfalls, peaks, parks, shopping centres and roads (`scripts/build-victoria-labels.py`) | OpenStreetMap | ODbL 1.0 |
| Major names for the rest of Australia: capitals, cities, towns, landmarks and national, state and regional parks (`scripts/build-australia-labels.py`) | OpenStreetMap | ODbL 1.0 |
| Petrol pumps across Australia: petrol stations with a name, brand or operator (`scripts/build-australia-labels.py`) | OpenStreetMap | ODbL 1.0 |
| Coast, land and state borders outside Victoria (`scripts/build-australia-outline.py`) | Natural Earth 1:50m | Public domain |
| Public transport timetable | Public Transport Victoria GTFS Schedule, built with `scripts/build-pt-fixture.py`; other states and territories from official GTFS feeds with `scripts/build-state-transit.py` (NSW: Transport for NSW, Timetables Complete GTFS) | CC BY 4.0 |
| Fuel prices | Service Victoria Fair Fuel Open Data (snapshot), `scripts/fetch-fuel-prices.py` | CC BY 4.0 |
| Car list | Australian Government Green Vehicle Guide (2004–2026) and Fuel Consumption Guide (1990–2003), `scripts/fetch-vehicles.py` | CC BY 4.0 |
| 4WD tracks, gates and grades | OpenStreetMap, `scripts/fetch-victoria-4wd.py` | ODbL 1.0 |
| Elevation grid, contours and hillshade | Mapzen terrain tiles (SRTM, ASTER GDEM, GMTED2010 and other open sources) via Amazon Open Data, `scripts/build-victoria-elevation.py` | open data, attribution on screen |

Attribution is shown on screen. The address fixture is built from OSM address nodes in Victoria
(`scripts/fetch-victoria-addresses.py`, 2026-12-16): house number, street, locality, postcode
when tagged, and a point rounded to about 11 m.

The shop fixture (`scripts/fetch-victoria-pois.py`, 2026-12-25) holds named places to search
from OSM nodes, ways and relations in Victoria: 75,989 rows of shops and services, plus 2,426
peaks and the protected areas mapped as relations (54 national parks such as Grampians
(Gariwerd) and Wilsons Promontory, 31 marine parks, 35 regional parks such as You Yangs, 24
state parks, 22 wilderness areas and 3,300 other reserves). Each row has the name, brand when
it is not part of the name, category, locality and a point rounded to about 1 m; a park mapped
as a relation takes the average of its member ways' points as its place. Petrol stations with
an `opening_hours` tag carry it as a seventh value, which the fuel-stop planner reads at the
planned arrival time. The file loads on
the first search, about 1.4 MB gzipped, and searches the name and the brand, so a brand search
finds shops whose name differs (for example K Hub stores carry the brand Kmart). Every match
is listed nearest first, by brand ("kmart") or by a word in the name such as a category
("pharmacy", "supermarket") or a park name ("you yangs").

## Status and limits

The web app is feature-complete for a Victoria-only release built on fixtures, but it is not a
full Waze or Google Maps replacement. Limits that matter:

- Safety: SOS codes and the field guide are made on the device; the hosted copy has no relay
  for SOS, friends or the SOS board. Koro Maps does not call 000, send SMS or send email. With a
  relay, an active SOS code goes to the relay's memory board while the phone has some network;
  the board is not saved to disk, so a relay restart clears it unless another phone carrying a
  mule copy uploads it again. The relay sends a Web Push alert for a new SOS only when the
  uploader is signed in and has mutual friends marked as emergency contacts; those contacts
  must have notifications turned on, and real push delivery on a phone was not tested here. A
  contact without notifications sees the SOS when their app next polls or opens. The Call 000
  button opens the phone dialler and needs some signal (an emergency call can use any carrier's
  towers). Satellite SOS is only what the phone offers (for example iPhone 14 or newer, or
  Google Pixel 9 or newer, with a clear view of the sky). Breadcrumbs stay on the device and
  are kept only while the Safety screen is open and the app is in the foreground: a browser
  cannot track position after the tab closes, so the app warns before closing or reloading and
  keeps the screen awake where supported. The iPhone app does not have SOS yet. The field guide
  is general information, not medical advice.
- Victoria only. `victoria-highways.geojson` holds the main roads and the local streets
  (tertiary, unclassified, residential, living streets); the router uses a local street at
  50 km/h when no sign is tagged. The raw file is about 94 MB and its gzip copy
  `victoria-highways.geojson.gz` is about 12 MB. After the map loads, a background Web Worker
  fetches the gzip copy and builds the car and trail graphs off the main thread, so the first
  long route does not freeze the page while it waits. If the worker is unsupported or fails,
  or the app is offline (dedicated-worker fetches bypass the service worker cache), the app
  falls back to the saved main-thread path: it loads the gzip copy when a long route needs the
  road graph, and builds the car graph in chunks (every 500 road ways it pauses for a moment).
  Scenic routes that use the terrain elevation callback stay on the main thread. Worker
  responsiveness, memory use and first-route timing on a real phone were not measured here.
  Roads outside Victoria are not in the file. Times use speed limits, not live traffic.
- The basemap shows water, parks and reserves of 2 ha and more (read from OpenStreetMap
  down to 1 ha), built-up areas, rivers and canals, creeks (waterway=stream, drawn from map
  zoom 12) and roads in four classes. Buildings and house numbers are not drawn: they
  would need street-zoom tiles for the whole state and a much larger file. Marine parks are
  left out of the parks layer. Map data stops at the state bounding box, so land and sea
  beyond it are plain ground. The basemap file is 18.4 MB (it was 14.3 MB before small
  parks and creeks were added).
- Addresses come from OpenStreetMap address points and from closed ways (building outlines and
  other addressed areas) at the polygon's centre, about 2.7 million rows. OSM coverage varies
  by area.
- Public transport plans come from a saved timetable (one weekday, Saturday and Sunday inside
  the PTV GTFS feed's date window; the monthly refresh rebuilds it, so the window follows the
  newest feed, about three months ahead). A direct or one-change trip always wins on
  earliest arrival; a second change is tried only when neither finds a route. "Arrive by"
  plans the latest trip that arrives by the chosen date and time: it looks up to 8 hours
  back and never offers a departure that has already gone. Trips that leave after midnight
  in the PTV feed are kept as early-morning departures (00:00 to 04:00) of the next day, so a
  00:10 service is found when you travel that day. When nothing is left on the chosen day's
  table, the planner also tries the next morning's early departures that arrive before 04:00
  (the walk still starts at the chosen time). If none arrives before 04:00, the message names
  tomorrow's first trip. Walking legs are
  straight-line estimates, not footpaths. The live check needs a relay with `PTV_DEV_ID` and
  `PTV_API_KEY`; it looks at departures within 600 m of the start and marks a ride only when a
  live departure matches its stop, route and time (±12 min). A ride with no match, the hosted
  copy (no relay), an offline device, or a relay without keys all fall back to the saved
  timetable and say so. When no service is left on the chosen day, the message names the
  first trip on the next day. A Victorian public holiday that falls on a weekday uses the
  Sunday timetable, with the Saturday timetable as fallback when the Sunday table has no trip,
  and the plan notes the holiday timetable. Walking legs are still straight-line estimates
  with a 20% detour at 4.8 km/h, not footpaths; the plan warns to allow extra time around
  stations, creeks and rail fences. Footpath-based transit walking legs are not built yet.
- Fares on the ticket card: adult and concession myki daily caps (half price until 31 Dec
  2026; $11.40 weekday / $8.00 weekend from 1 Jan 2027, half for concession), the weekend cap
  on Victorian public holidays (the 2026–27 holiday dates from Business Victoria are built
  in; a weekday after the list ends on 29 Mar 2027 says so on the card), the Free Tram
  Zone, and the V/Line coach paper-ticket rule. V/Line train fares, regional
  town-bus fares and single-trip fares are not worked out; the card links to Transport
  Victoria for the full table.
- Fuel prices are a snapshot for Victoria only, about 24 hours behind the pump. Opening hours come from
  OpenStreetMap (about 330 of the 1,570 named fuel stations in the state are tagged) and
  cover: 24/7, day ranges, times, overnight spans, days off, listed Victorian
  public holidays ("PH off", "PH 10:00-13:00", and "PH,Su 08:00-20:00" which covers those
  weekdays on normal days and every public holiday), month-day dates ("Dec 25 off",
  "Dec 30-Jan 2 off", "Dec 24 08:00-12:00"), sunrise and sunset spans worked out from the
  station's latitude and longitude ("sunrise-sunset", "06:00-sunset+01:00") and two rules
  joined by a comma instead of a semicolon. The holiday list ends on 29 Mar 2027; after
  that, an "off" holiday rule gives "not known" instead of a guess. A station with no
  tagged hours, or hours the app cannot read (for example "by appointment"), counts as
  open. A planned stop with no tagged hours is named under the plan, and any matching
  station reached between 22:00 and 06:00 device local time gets a prominent late-night
  warning with its arrival clock, because it may be closed; the driver is told to confirm
  before relying on it. The arrival time is worked out when the plan
  is made, from the distance along the drive (leave now, no stops, no traffic). The daily
  data refresh
  (03:23 UTC) rebuilds only the fuel prices and commits them when they changed; the monthly
  refresh also rebuilds roads, places, addresses and the public transport timetable. The Data status panel checks the site's
  fixture files when online, so a host must publish newer files for an update to be found; a
  newer copy takes effect after a reload.
- OpenStreetMap takes a few seconds to publish edits into its Victoria extract, and the
  monthly refresh uses the newest extract on the day it runs. The road, place, address,
  timetable and fuel files are only as new as the last refresh run.
- Tracks and terrain come from OpenStreetMap and a 250 m elevation grid. Grades and surface
  types are the OSM `tracktype`/`surface` tags, which are missing or out of date on some
  tracks; gates, closures and seasonal rules are a guide only and must be checked with the land
  manager. The car router's road file has no fire trails (`highway=track`), so car routes stay
  on roads; the route check flags only stretches on local, unclassified or tertiary roads that
  follow a rough, 4WD-only, seasonal or closed track way in the same direction within 20 m. A
  track that crosses a road, or runs beside a main road (motorway, freeway or arterial), is left
  out, so a highway route does not warn about tracks near it. The
  route elevation samples the grid every 50 m and only counts a climb or descent when it
  passes 3 m, so short pinches are smoothed. Contours are 100 m lines drawn from the same
  grid, not surveyed lines.
- Web GPS recording runs only in the foreground: a browser cannot keep the GPS watch alive
  when the phone sleeps, the tab is closed or the browser is in the background. The Koro Maps
  iPhone app has background location enabled and records with the screen locked. Track points
  with accuracy worse than 50 m or less than 3 m from the last point are dropped, and tracks
  stay on the device (they are not synced to the relay).
- The iPhone app (see `ios/README.md`) is a separate, offline SwiftUI client (on-device
  Valhalla routing, PMTiles packs, reports). It does not have the web app's features: no fuel
  planner, no garage, no group drives, no public transport mode or live PTV check, no
  Friends/SOS relay sync, no custom start-point picker, no SOS background tracking or SOS push
  alerts, and no manual battery preset. It has not been compiled or tested here; see
  `ios/MAC-CHECKLIST.md`.
- Car list: 22,732 variants, model years 1990–2026 (petrol, diesel, hybrid and LPG; electric and
  plug-in cars are left out because the fuel feed has no electricity price). Cars from 1990 to
  2003 come from the older Fuel Consumption Guide city/highway test: the combined figure is 55%
  city + 45% highway (city alone where no highway figure is published), and it is not directly
  comparable with 2004 and newer figures; Garage, the Drive plan and the fuel popup mark it
  "older test". The official older list has no 1991 model year. Older
  petrol rows use the Unleaded 91 price code. Tank size is entered by the driver (5–400 L).
  Any car, listed or your own, can be edited in Garage; a changed fuel figure is marked "your
  figure" against the kept official figure, and a driver-added car is marked "Your car". Up to 4
  photos per car (images under 25 MB, shrunk to 1024 px JPEG) are stored on the device in
  IndexedDB, are not in localStorage and do not sync to an account; they are deleted with the car.
- Fuel planner: a station counts only when the feed has a published price for a grade the car
  accepts. Opening hours come from OpenStreetMap where tagged, but most stations have no tagged
  hours and count as open; late-night arrivals at untagged stations get the extra warning
  described above. Petrol
  grades are matched by octane (Unleaded 91 and E10 count as 91, then Premium 95 and Premium 98).
  "Lowest petrol grade it can use" 95 or 98 drops cheaper grades; diesel accepts diesel or
  premium diesel, and "Premium diesel only" accepts premium diesel alone. Brand ticks limit stops
  to 18 common brands (BP, 7-Eleven, Ampol, Reddy Express, EG Ampol, United, Shell, Liberty,
  Metro Petroleum, Caltex, Independent, ASTRON, Riordan Fuels, Apco Service Stations, Mobil,
  Endeavour Energy Fuels, U-Go, BP Bowser Bean); with no tick any brand is allowed. Load adds 10%
  (roof racks), 20% (loaded 4WD or full load), 25% (camper trailer) or 35% (caravan or heavy
  trailer) to L/100 km, and range uses that raised figure. The 15% reserve is a guide only: it
  does not allow for headwinds, air conditioning or cold starts, and a stop plan with a station
  gap warns but still shows the fills it can plan.
- "Scenic / back roads" is a router weighting, not a hand-picked tourist list: it measures how
  winding each OpenStreetMap road is, rewards climbing roads when the height grid is loaded,
  penalises straight roads and motorway stretches, and still shows the real time for the roads
  it picks.
- "Prefer main roads" in the drive plan is a router weighting for car routes: local streets
  (residential, unclassified and living streets) cost twice their time when the route is
  chosen and collectors (tertiary roads) a little more, so the drive keeps to motorways and
  main roads and uses local streets only to reach them. The distance and time shown are the
  real ones for the roads it picks. Turning it on turns "Scenic / back roads" off, and the
  other way round. It is not carried in invite links.
- Group drives need your own relay running. Rooms, positions and stop requests are saved to
  `GROUP_FILE` and reloaded after a restart; members silent for 30 minutes and rooms idle for
  24 hours are dropped.
- Friends and live pins need the self-hosted relay and a signed-in account for both people;
  accounts on another relay or the hosted copy cannot be friends. Live positions and SOS codes
  are kept in relay memory only; the friend list, codes and settings are saved in
  `FRIENDS_FILE`. Positions are dropped after 10 minutes without a fresh ping (a live SOS ping
  keeps the SOS flag on for 10 minutes), so a closed app stops showing as live and friends fall
  back to the last known spot cached on their own device. Battery is shown when the browser
  reports it, or from the manual preset picked in the Safety sheet when the Battery Status API
  is not available (for example iOS Safari). The relay sends a Web Push alert for a new SOS to
  marked emergency contacts who turned notifications on, and a drive invite to a subscribed
  friend; it still sends no SMS or email, and the SOS board alone only answers when a phone
  asks. A browser cannot switch between Wi-Fi and mobile data itself, so the web app detects a
  weak or offline relay, shows it and queues failed messages; the queue sends only while the
  app is open and the relay answers.
- Not built yet: true automatic Wi-Fi/cellular switching and a mesh chat or walkie-talkie are
  not in the web app or the relay. Mesh chat and walkie-talkie are iOS-only plans (Multipeer
  Connectivity, audio clips) and need a Mac and real phones. The iPhone app does not have the
  field guide, SOS relay or friends; its Safety part is still only the local incident report
  queue, and it has not been compiled or tested here. `ios/MAC-CHECKLIST.md` lists the
  Mac-only work, the build and test commands, and how to publish the IPA and update the
  hosted copy and your relay by hand.
- Account sync of the garage and Home/Work pulls on sign-in, page load, reconnect and every
  15 seconds while the app is open, online and signed in; a hidden tab skips the pull until it
  is visible again, so another device's garage or Home/Work edits appear without a reload.
  Friends already poll every 15 seconds. Edits wait until the account copy loads. A rejected
  session stops syncing and signs the browser out. A dirty garage merges with the account copy
  against the last synced copy: local removals apply and cars added on another device stay.
  This also works for edits made after an offline reload; the account signs in again when the
  connection returns. A removed Home or Work is sent the same way (as an empty slot), so the
  other device drops it on its next sync. Without that base (older data), every car from both sides is kept. Lucky Dip's
  past-trip list is not part of account sync: it stays on each device, and Lucky Dip never suggests a place already in it. A dirty Home or Work
  merges slot by slot: local changes stay, and an unchanged slot takes the account's saved
  place. Without a base, the account's place wins when both have one. The relay keeps a
  revision for each account copy; a send based on an older revision is refused (409), and the
  browser pulls, merges against the last synced copy and sends again. A merged garage over 50
  cars stays local until trimmed to 50. Two devices are not tested here.
- Drive invite notifications need HTTPS, a relay account for both people, the host signed in to
  enter the friend's account email, and the friend with "Drive notifications" turned on in
  Account. On iPhone and iPad, add Koro Maps to the Home Screen first (iOS 16.4 or newer). Push
  delivery was not tested on a physical phone.
- Delete all data on the device was tested in Chromium on the hosted copy; "Delete my
  account" was tested against a local relay (account, sessions, sync, friends and push removed),
  not on a third-party relay, and its Account sheet button was checked on the live build with a
  stubbed account reply because the hosted copy has no relay. The iPhone app does not have
  these controls. A cleared copy saves its offline copy again on the next open.
- Spoken prompt bands were checked on the hosted build with a scripted GPS feed and a speech
  stub that records the text (50 km/h and 90 km/h on the same turn, and the posted-limit
  fallback when the device gives no speed); the spoken logic has Node tests. Real audio,
  a real phone, and the iPhone app (which uses its own prompt times) were not checked.
- Lane guidance uses OpenStreetMap `turn:lanes` tags, which cover only some roads (about 8,000
  ways in the Victoria road file) and can be out of date or incomplete. It was checked on the
  hosted build with a scripted GPS feed on one city route (a two-lane and a three-lane approach,
  a left and a right turn, and no strip on untagged roads); the lane parser and the show/hide
  rules have Node tests. Real roads and signs, a real phone, and the iPhone app (which has no
  lane strip) were not checked.
- Road reports need a self-hosted relay: the hosted copy has none, so it shows the "no relay"
  note instead of the report buttons. Reports are in the relay's memory only (a restart
  clears them) and are tested against a local relay and the hosted build with stubbed
  replies; no third-party relay or real phone was tried. "Find a new way" is checked against
  the saved road map only: it cannot know about a closure the map has no other way around.
  There are no official closure feeds, and a driver report can be wrong. Accounts have
  email verification and password reset (single-use codes, hashed at rest, a reset signs out
  other devices), but mail needs `MAIL_WEBHOOK_URL`; without it the code is printed in the
  relay's output. Mail delivery through a real provider was not tested here.
- Live turn-by-turn guidance, speech, the posted speed limit, the screen wake lock, the drive
  plan's "Back to results" control, the "Prefer main roads" choice and the guidance banner's
  "Keep my route" control on the web map were tested in Chromium with simulated GPS; they were
  not tried with real GPS, sound or a real dimming screen on a phone, and a phone browser still
  stops guidance if the screen locks for another reason (for example the battery is low or the
  person locks the phone). The posted speed limit comes from OpenStreetMap data, which can be
  wrong or missing and is not checked against the signs on the road. "Keep my route" was tested
  on one short city route only (no multi-stop route and no long-route worker graph). Stop
  handling in guidance was checked on the hosted build with a scripted GPS feed on one long
  route with one stop (the stop is spoken and dropped when reached, and a detour after it
  plans a new route to the destination instead of back to the stop); two or more stops, real
  GPS and the iPhone app were not checked.
- Map taps were checked on the hosted build in Chromium with a mouse: a tap on a shown place
  name opened the drive sheet and planned a route to that place, a tap on open ground dropped
  a pin with the double-click hint and started no route, and a double click on that spot
  planned a route to the pin. They were not checked with a finger on a real phone, with a
  road name tapped, while adding a stop, or in the iPhone app.
- The iOS app is behind the web client, has not been compiled here, and has not been tested on
  a phone. Real-phone push, two-device live sync, worker graph prewarm timing and footpath-based
  transit walking legs were not verified here.

See [replica/final-plan.md](replica/final-plan.md) for the full comparison, release checklist and
next steps, and [PROGRESS.md](PROGRESS.md) for the change log. Design rules are in
[DESIGN.md](DESIGN.md).

## Licence

MIT — see [LICENSE](LICENSE). Bundled fonts are OFL 1.1; map and government data keep their own
licences listed above.
