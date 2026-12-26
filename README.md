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
  names stay clear of the top controls and an open sheet. The names are built into the
  offline copy from `scripts/build-victoria-labels.py`.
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
- Plan car routes with speed limits, "Scenic / back roads", and a garage of real Australian cars
  with a fuel-stop planner using published fuel prices. Lock a petrol car to 95 or 98 octane, a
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
- A Data status panel shows how old the saved fuel prices and timetable are, warns when they
  are stale or the timetable is about to end, and checks for newer copies when online.
- Add up to 20 stops in the order you choose, remove stops, and see numbered waypoint pins.
  Stops work for all five activities and travel in invite links. Stops are never reordered.
- Ride (mountain bike, road bike), walk, or take public transport (trains, trams, buses,
  coaches) from the saved PTV timetable, with a date and time picker: pick "Leave at" for a
  departure or "Arrive by" for the latest trip that still arrives in time.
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
  screen density (instead of the phone's 2x or 3x) to keep touch pan and pinch smoother.
- Route start: the web app asks the browser for a precise (high-accuracy) location and puts
  the blue "you are here" dot there, measures the distances in search from there, and starts
  every route from there (the plan says "from you"). A vague network or cell fix (accuracy
  radius over 50 m) is ignored, so the dot and the route start never claim a spot that could
  be on the wrong street or in a river. If location is refused or no precise fix arrives, the
  start says "Melbourne CBD" instead of pretending to be you. The "From: …" chip on the map and the "START FROM" row in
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
- Friends and live pins (Account → Open Friends, or Safety → Emergency contacts): both people
  need a signed-in account on the same relay. Add a friend with their code or invite link; the
  other person accepts or declines. Each friend row shows their live position with battery and
  last-updated time (or "Last known spot" from the copy kept on this device, or "SOS active"),
  the coordinates, and a pin on the map. Sharing starts off for every friend; choose Off, 1 hour,
  or Until I arrive (turned off when live guidance ends and capped at 24 hours by the relay).
  "Pause my location" (ghost mode) stops sharing and forgets the stored position at once.
  "Freeze pin" hides one friend from your map and list. Positions and pings stay in the relay's
  memory only and are never written to its disk; the friend list, codes, share modes, pause and
  freeze settings are saved. An emergency contact marked by a friend sees that friend's live
  position and SOS pin while their SOS is active, even if they paused, stopped sharing or the
  pin is frozen, and gets a Web Push alert when the emergency contact starts an SOS while signed
  in. Each friend row knows if it is an emergency contact; Safety shows how many are set and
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
| Public transport timetable | Public Transport Victoria GTFS Schedule, built with `scripts/build-pt-fixture.py` | CC BY 4.0 |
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
- Fuel prices are a snapshot, about 24 hours behind the pump. Opening hours come from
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
  on roads; the route check flags the road sections that match a rough, 4WD-only, seasonal or
  closed way in the track file, and ignores a short touch where a track crosses a road. The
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
- Reports are not built on the web client; the placeholder button was removed. Accounts have
  email verification and password reset (single-use codes, hashed at rest, a reset signs out
  other devices), but mail needs `MAIL_WEBHOOK_URL`; without it the code is printed in the
  relay's output. Mail delivery through a real provider was not tested here.
- Live turn-by-turn guidance and speech on the web map were tested as logic under Node and
  built, but not opened in a browser or tried with real GPS and sound on a phone.
- The iOS app is behind the web client, has not been compiled here, and has not been tested on
  a phone. Real-phone push, two-device live sync, worker graph prewarm timing and footpath-based
  transit walking legs were not verified here.

See [replica/final-plan.md](replica/final-plan.md) for the full comparison, release checklist and
next steps, and [PROGRESS.md](PROGRESS.md) for the change log. Design rules are in
[DESIGN.md](DESIGN.md).

## Licence

MIT — see [LICENSE](LICENSE). Bundled fonts are OFL 1.1; map and government data keep their own
licences listed above.
