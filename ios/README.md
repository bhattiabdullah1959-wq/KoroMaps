# Koro Maps for iOS

Native SwiftUI client for personal sideloading. It routes **on the device**, with
Valhalla over the same tiles the server builds, and draws the map from a PMTiles
basemap in the region pack. No account, no server, no network at runtime.

Read `../replica/ios/routing-report.md` for why this stack, and `SIDELOADING.md` for
getting it onto a phone with a free Apple ID.

## What works, what does not

Working, in this tree:

- On-device routing (`route` through `valhalla-mobile` 0.6.6), offline, from a pack.
- Offline basemap through MapLibre Native 7.1.0 reading `pmtiles://file://`.
- Turn-by-turn with step advancement by shape index, spoken guidance, off-route
  detection (4 fixes beyond 45 m) and rerouting from the current position. The turn card
  shows the maneuver ahead and counts down to it, with the one after it under "Then";
  the voice gives an approach warning at about 400 m and the instruction again at about
  120 m. On the final stretch, when no turn is left, the card reads "Continue to your
  destination" and the distance is to the destination. A reroute
  that fails replaces the turn card with the reason and a retry, so the driver is never
  left reading an instruction that no longer applies.
- Background navigation: `UIBackgroundModes: location`, screen-locked, with the blue
  indicator on. No push, no CarPlay — neither is available to a free team.
- Speed sign, remaining distance and time, arrival detection.
- Search over the street names in the pack's own index (`places.json`), ranked by where in
  the name the match starts and then nearest first — the same order as the web client's
  results. No network and no geocoder, so the list is exactly what the pack can route to
  offline. It searches streets only — not suburbs, businesses or addresses — and the field
  and empty state say so rather than promising a geocoder; a pack without an index says
  that too.
- Lucky Dip: a button beside Home and Work picks a random place from the trips planned on
  this phone and opens its route preview. Each place gets one share per planned trip, plus
  one share when the last trip was within 30 days; the list keeps the 60 newest places in
  `Application Support/Michi/visits.json`. It is local only: no account, no server and no
  group drive. With no past trips the button says so instead of guessing.
- Incident reports: six types — traffic, crash, hazard, closed road, camera, police — in a
  two-tap sheet reachable from the map and from the driving screen, with a subtype and an
  undo window. Each one is written to a queue in Application Support with the location
  rounded to about 100 m, one per type per spot per minute and at most four in ten minutes.
  **Nothing is sent:** there is no server in this build, and the sheet and Settings both say
  so rather than implying a report reached anyone.
- Region packs: import, verify (SHA-256), activate, export to Files, delete behind a
  confirmation. Packs live in Application Support so re-signing keeps them.
- GPS track recording with GPX export: **Track** on the map opens Tracks. Recording runs
  through Core Location with the screen locked or the app in the background, the map chip
  shows the live time, and each finished track stays on the phone until it is exported as
  GPX 1.1 to Files. A recording interrupted by the app being killed comes back paused.
- Build-expiry countdown read from `embedded.mobileprovision`.
- Diagnostics log of every fix, step change and background transition, shareable.
- VoiceOver: every control has a name, decorative symbols are hidden, label/value pairs read
  as one stop, section labels are headings, and errors are plain sentences. Written against
  the API and read back in code, not yet heard on a device — `TEST-PROTOCOL.md` §6 is the
  check.

Not in this tree yet:

- Sending reports. The queue is local until `replica-backend` exists; until then a report
  is a note on this phone. Camera and school-zone alerts, and KIRA, are later phases.
- Restoring an in-progress trip if iOS kills the app while backgrounded.
- Field guide, SOS (with the relay and data mule), friends and live pins, smart
  connectivity checks, and mesh chat or walkie-talkie. See `MAC-CHECKLIST.md` for the
  Mac-only work and steps to build, install and update the app.

## Requirements

| Tool | Version | Why |
|---|---|---|
| macOS | 14+ | Xcode needs it |
| Xcode | 16+ | `deploymentTarget` is iOS 16.4 |
| XcodeGen | 2.40+ | the project is generated from `project.yml`, never committed |
| An iPhone | iOS 16.4+ | the Valhalla package declares 16.4 |
| A free Apple ID | — | signs the build for 7 days (see `SIDELOADING.md`) |

```bash
brew install xcodegen
```

## Build locally

```bash
cd ios
xcodegen generate                       # writes KoroMaps.xcodeproj
open KoroMaps.xcodeproj
```

In Xcode: select the **Koro Maps** target → Signing & Capabilities → Team = your personal
team, and change the bundle identifier if `app.michi.ios` is taken on your account
(free teams share a global namespace per Apple ID, so a collision is possible).

Connect the iPhone, enable **Developer Mode** on it (Settings → Privacy & Security →
Developer Mode → on → restart), and run. First launch on the phone: Settings → General →
VPN & Device Management → trust your Apple ID.

Command line, same thing without the IDE:

```bash
cd ios
xcodegen generate
xcodebuild -project KoroMaps.xcodeproj -scheme KoroMaps \
  -destination 'platform=iOS,name=Your iPhone' \
  -allowProvisioningUpdates DEVELOPMENT_TEAM=YOURTEAMID build
```

An unsigned IPA, for the sideload tools, comes from CI (`.github/workflows/ios-ipa.yml`)
or from:

```bash
cd ios && xcodegen generate
xcodebuild -project KoroMaps.xcodeproj -scheme KoroMaps -configuration Release \
  -destination 'generic/platform=iOS' -archivePath build/KoroMaps.xcarchive \
  CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY="" archive
mkdir -p build/Payload && cp -R build/KoroMaps.xcarchive/Products/Applications/KoroMaps.app build/Payload/
(cd build && zip -qry KoroMaps-unsigned.ipa Payload)
```

## Tests

```bash
cd ios && xcodegen generate
xcodebuild test -project KoroMaps.xcodeproj -scheme KoroMaps \
  -destination 'platform=iOS Simulator,name=iPhone 16'
```

`KoroMapsTests` covers the place-index cache: a pack forgotten while its decode is still
running must not be written back by that decode, and a re-import the size-and-date key
cannot tell apart must not serve the old index. The cache takes its loader as a parameter
only so the test can hold a decode open instead of hoping one is slow enough. It also
covers the guidance session (`NavigationSessionTests`): the turn card asks for the
maneuver ahead and counts down to it, the step moves on after the turn, the final stretch
has no step and arrives near the destination, and the spoken line comes from Valhalla's
`verbal_pre_transition_instruction` rather than the post-transition phrase.

The workflow compiles them: its `compile` job runs `xcodebuild build-for-testing` on
`ios/` changes in pull requests and branch pushes, so a test that stops type-checking fails
the pull request that broke it. Nothing runs them in CI yet — that needs a booted
simulator, and no job has done it. The non-UI Swift files and all twelve test files also
compile and pass on Linux with Swift 6.2 against stand-in modules (the Lucky Dip tests
were added on 25 Dec 2026 and have not been run there yet; the 70 tests before them: 10 report
outbox, 9 route geometry (polyline decoding, nearest point, distance along), 8 format
(distance, duration, clock time), 11 navigation session (instruction ahead, arrival,
rerouting), 7 place search, 4 place-index cache, 3 pack style (basemap token, cache,
ground fallback), 4 pack import, replace and export, 4 settings (old file, relaunch,
active-pack fallback), 6 provisioning profile (plist inside the envelope, whole days left,
hours left is not expired), 4 report types (police switch, subtypes, JSON round trip);
23 Dec 2026; see `../replica/test-plan.md`).

Honest status: the `compile` job has not run, because it only exists on a branch. Until it
has a green run, treat this as the check that will happen, not one that has happened.

## Tracks and GPX

The **Track** button on the map opens Tracks. Recording uses `CLLocationManager` at best
accuracy with `allowsBackgroundLocationUpdates` (the same `location` background mode the
navigation screen uses), a 5 m distance filter, `activityType = .fitness`, no automatic
pause, and the blue status-bar indicator while it runs. Fixes with an accuracy worse than
50 m are dropped, as are fixes closer than 3 m to the last kept point; a fix without an
altitude is kept without `<ele>`.

Pausing stops location updates and excludes the paused time; **Finish** writes the track to
`Application Support/Michi/tracks/` as `<id>.gpx` plus an entry in `tracks.json`. While a
track records, `active.json` is rewritten at most every 3 seconds, so a force-quit or a
flat battery loses only the last few seconds and the next launch offers the recording back
paused. **Export GPX** copies the file into `Documents/Koro Maps Export`
(Files → On My iPhone → Koro Maps → Koro Maps Export). Tracks can be renamed and deleted
from the same list.

The haversine distance, height gain and loss (1 m noise gate) and the GPX writer are pure
functions, covered by `KoroMapsTests/TrackTests.swift`. The compile job checks the Core
Location and SwiftUI code; `TEST-PROTOCOL.md` §7 is the test on a phone that matters.

## The region pack

A pack is a directory. Nothing in it is iOS-specific — the same directory is what the
server consumes, which is the point.

```
au-vic/
  pack.json          manifest, required
  tiles.tar          Valhalla tiles, required
  basemap.pmtiles    vector basemap, optional but the map is blank without it
  style.json         MapLibre style, optional, should reference {{BASEMAP}}
  places.json        place index, optional — search is empty without it
```

`pack.json`:

```json
{
  "id": "au-vic",
  "name": "Victoria",
  "builtAt": "2026-11-27T00:00:00Z",
  "bounds": [140.96, -39.16, 149.98, -33.98],
  "tiles": "tiles.tar",
  "basemap": "basemap.pmtiles",
  "style": "style.json",
  "places": "places.json",
  "sha256": {
    "tiles.tar": "…",
    "basemap.pmtiles": "…",
    "style.json": "…"
  }
}
```

`style.json` must write the basemap as the literal token `{{BASEMAP}}` — the app
replaces it with a `pmtiles://file://` URL at load time, because only the device knows
where it put the file:

```json
{ "sources": { "basemap": { "type": "vector", "url": "{{BASEMAP}}" } } }
```

The pack on disk is never rewritten; the resolved copy goes to
`Application Support/Michi/engine/`, so the pack's checksum keeps meaning something.

### places.json

The index search reads: one row per named street, at the point the map labels it. That is
all it holds — a pack with no address or business data gets a search that finds streets.

```json
{
  "places": [
    { "id": "246394338", "name": "Swanston Street", "kind": "primary",
      "latitude": -37.8114, "longitude": 144.9632 }
  ]
}
```

`id`, `name`, `latitude` and `longitude` are required. `kind` is optional and is the OSM
highway class (`primary`, `residential`, …); `address` is optional too and takes precedence
when a builder has one. Either becomes the row's second line, which is how two streets with
one name stay distinguishable. Unknown keys are ignored, so a pack may carry extra columns.
The app decodes the file once per pack, off the main thread, and keeps it between openings of
the sheet; names are folded for case, accents and punctuation — "st kilda" finds
"St. Kilda Rd". The kept copy is keyed by the file's size and modification date, so a
re-imported pack is never answered from a stale decode.

`scripts/make-place-index.py` writes this shape from an OSM extract's named ways — street
names only — which is how the fixture was made:

```bash
python3 scripts/make-place-index.py client/public/fixtures/melbourne.geojson places.json
```

### Building a pack (on a host with Docker)

Get an extract for the region (for Victoria: `victoria-latest.osm.pbf` from
[Geofabrik](https://download.geofabrik.de/australia-oceania/australia/victoria-latest.osm.pbf)), then:

```bash
scripts/build-region-pack.sh \
  --pbf data/victoria-latest.osm.pbf \
  --id au-vic --name Victoria \
  --out out/packs
```

The builder builds one image (`deploy/pack/Dockerfile`) and runs it. The image pins
Valhalla 3.9.3 (the official `ghcr.io/valhalla/valhalla:3.9.3` image) and tippecanoe
2.79.0 (built from source), and adds osmium-tool. `deploy/pack/build_pack.py` runs the
steps inside it:

1. `osmium export` turns the extract into GeoJSON lines and polygons.
2. `places.json` is written from the named streets with a `highway` tag, same rule as
   `scripts/make-place-index.py`.
3. `style.json` is written with the `{{BASEMAP}}` token and the six road classes.
4. `tippecanoe` writes `basemap.pmtiles` (zoom 0 to 14, uncompressed, layer `osm`).
5. Valhalla builds admin data, timezone data, routing tiles and `tiles.tar`.
6. `pack.json` is written last with the extract's own bounds and the SHA-256 of every
   file.

Allow disk room of roughly 10 times the `.osm.pbf`, and network once: Valhalla downloads
its timezone shapefile during the build. The pack lands in `out/packs/au-vic/`.

Copy the folder to the phone (AirDrop to Files, or `xcrun devicectl device copy`), then
Settings → Region packs → Import a pack folder.

The parts that need no external tools can be checked on any machine:

```bash
python3 deploy/pack/build_pack.py --self-test
```

Not yet tried with Docker: the image has not been built or run, because the machine that
wrote it had no Docker. The first real build is the check.

## GitHub Actions cost

`.github/workflows/ios-ipa.yml` has four jobs: `asset-check` (Linux, the icon and launch
colour, plus the check on this workflow's own shape), `compile` (macOS, `build-for-testing`
for the app and its tests on branch pushes and pull requests under `ios/`; manual runs and
tags are skipped because `unsigned-ipa` builds the same tree), `unsigned-ipa` (macOS, tags
and manual runs, uploads the IPA) and `publish-pages` (Linux, tags and manual runs, needs
`unsigned-ipa` only — which already waits for `asset-check` — copies `site/` and the IPA to
GitHub Pages, writes `build.json` with the date, size and SHA-256, leaves `site/README.md`
out, and queues behind any earlier Pages deployment).
The download page is then at `https://<owner>.github.io/<repo>/`. Set repository Settings →
Pages → Build and deployment → Source to **GitHub Actions** once before the first run; while
Pages is off, the workflow fails at configure-pages and the IPA is still in the
`koromaps-unsigned-ipa` artifact. The page source and publishing notes are in `../site/`
(`../site/README.md`).

On a **private** repo, GitHub Free includes $12 of compute a month and a macOS minute
bills at roughly $0.062, so about **193 macOS minutes — 20-odd builds** of this job at
~8 minutes each. It is an arm64 runner with a warm-ish Swift package cache; the first
run is slower.

Fallbacks, in the order I would take them:

1. **Make the repo public.** Standard runners are unmetered on public repos, and there
   is nothing secret in this workflow — no certificates, no keys.
2. **A self-hosted Mac runner** (`runs-on: [self-hosted, macOS]`). Free minutes, and if
   you already have a Mac it is the fastest path.
3. **Build locally** with the command above. No minutes at all.

What the workflow deliberately does not do: sign. Signing needs a certificate and a
private key for one Apple ID, and the sideload tool has to re-sign every 7 days anyway.

## Source map

| Path | What it holds |
|---|---|
| `Koro Maps/App/` | entry point, the map-or-driving switch |
| `Koro Maps/Design/Theme.swift` | tokens ported from `client/src/styles/tokens.css` |
| `Koro Maps/Routing/` | Valhalla wrapper, one engine per pack, request/response JSON, polyline |
| `Koro Maps/Navigation/` | location, session state machine, route geometry |
| `Koro Maps/Packs/` | pack manifest, store, checksums, style resolution, and the place index search reads |
| `Koro Maps/Reports/` | report types and subtypes, and the on-disk outbox with its rounding, duplicate and rate rules |
| `Koro Maps/Tracks/` | track model and maths, GPX 1.1 writer, on-disk track store, background `TrackRecorder` |
| `Koro Maps/UI/` | map, search, planned route sheet, report sheet, tracks sheet, driving screen, settings, packs, diagnostics |
| `Koro Maps/Fonts/` | Barlow Semi Condensed + IBM Plex Sans, converted from the web WOFF2, OFL |
| `tools/make-app-icon.py` | draws the app icon from `Theme.swift` into `Koro Maps/Assets.xcassets`; `--check` fails CI when the PNG is stale or has alpha, when `Contents.json` does not list it, when the target stops naming `ASSETCATALOG_COMPILER_APPICON_NAME`, or when the `LaunchBackground` colourset drifts from `Theme.bg`; `--proof DIR` writes 20/29/40/60 proofs; `--self-test` proves the check's rules on fixtures, including a lossless palette PNG |
| `KoroMapsTests/` | unit tests for the place-index cache (including a decode held open while its pack is forgotten), the store-level import ordering, the report outbox, and track maths, GPX output and the track store |
| `../deploy/pack/` | region pack builder: `Dockerfile` (Valhalla 3.9.3, tippecanoe 2.79.0, osmium-tool) and `build_pack.py` (places index, style, manifest, checksums; `--self-test` checks the built-in rules) |
| `../scripts/build-region-pack.sh` | host wrapper: builds the pack image and runs it over an `.osm.pbf` extract |
| `../scripts/make-place-index.py` | writes a pack's `places.json` from the dev fixture's named streets; the pack builder applies the same rule to a whole extract |
| `tools/check-workflow.py` | asserts `.github/workflows/ios-ipa.yml` keeps the asset gate in one job and that `unsigned-ipa` declares `needs: asset-check`, so a later edit cannot drop the dependency or quietly re-duplicate the step; `--self-test` proves each of those rules fires |
| `../site/` | static download page published to GitHub Pages with the unsigned IPA by the `publish-pages` job (`../site/README.md`) |

## Honest status

This tree was written and reviewed without a Mac: there is no Xcode, no simulator and
no device in the environment that produced it. **The layout has not been seen rendered and
nothing has run on a phone.** On 23 Dec 2026 GitHub's macOS runners did build it: the
`compile` job ran `xcodebuild build-for-testing` on a simulator SDK with no errors (run
51297493503, commit `995d07c`), and the manual `unsigned-ipa` run 51297527199 archived and
packaged the IPA for `995d07c` and published it with the download page. An earlier manual
run (51288045452) did the same for `bb367fe`. The SwiftUI views and the MapLibre,
CoreLocation, AVFoundation, CryptoKit and Valhalla bindings are compiled by those jobs now;
the first Xcode build did need fixes, recorded in `../PROGRESS.md`.

The tests compile in the `compile` job but have not run in a simulator or on a device. The
non-UI Swift files and the eleven test files compile and pass on Linux with Swift 6.2 against
stand-in Apple modules (70 tests), which covers the report outbox, the route line's polyline
decoding and geometry, distance and duration wording, place search (folding, ranking,
result limit, row subtitle), the place-index cache, style resolution, the pack import
ordering, pack id check, replace and export copy, the settings file and active-pack
fallback, the navigation session's step, distance and rerouting logic, the embedded
provisioning profile's expiry and the report type list. MapLibre
rendering, Core Location, spoken audio and the Valhalla engine have only been compiled,
not exercised; `TEST-PROTOCOL.md` is the test that matters.

Search has not been opened on a phone: `PlaceIndex`'s folding, ranking, result limit and
row subtitle are now pinned by seven Linux tests, but `SearchScreen` itself has only been
compiled, not seen. The report
loop is close behind it: `ReportOutbox`'s rules are tested but never executed, and the sheet
has not been seen rendered, so the layout at 390 pt is a claim rather than an observation.
