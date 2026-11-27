# iOS on-device routing — decision report

Phase 3 pre-build gate. Nothing is built until this is approved.

**Answer: Valhalla, through `Rallista/valhalla-mobile` 0.6.6 — MIT, 21.39 MiB compressed
XCFramework, iOS 16.4+, released 2026-11-16, maintained. The Organic Maps / CoMaps core is
rejected: it is an application, not a router you can link.**

## The two candidates

| | `valhalla-mobile` 0.6.6 | Organic Maps / CoMaps core |
|---|---|---|
| What it actually is | `libvalhalla` (C++) built as a static Apple library, wrapped in a SwiftPM `binaryTarget` that exposes a Valhalla actor to Swift | The routing code lives inside a complete navigation app tree (C++ 68%, Swift/ObjC++ the rest) with its UI, download manager and map renderer welded on |
| Licence | **MIT** (wrapper and Valhalla both) | Code **Apache-2.0**, but the binary data files (`.mwm`) are under a separate *Organic Maps Binary Data License*: derived from ODbL OSM, requires a visible "Organic Maps Project" credit with a clickable link in About/Main Menu, and white-labelling needs written permission |
| iOS delivery | SwiftPM binary target, `valhalla-wrapper.xcframework.zip`, **21.39 MiB** zipped, `platforms: [.iOS("16.4")]` | No package, no framework, no public API. Adopting it means vendoring a 2.6k–3.4k-commit app and deleting its UI |
| Data format | `valhalla_tiles.tar` or a `valhalla_tiles/` folder — **the same artefacts our server builds** | `.mwm` per region, a format nothing else in Michi speaks |
| Actions available on iOS | `route`, `trace_route`, `trace_attributes`, `height`, `sources_to_targets` | Routing exists only inside the app; no surface to drive it from our Swift code |
| Maintenance | 46 releases; 349 commits over 2 years; 8 commits since 2026-08-29; last release 2026-11-16; 84★, 60 forks, 3 open issues, not archived; maintainers include a Valhalla core maintainer; already shipping offline routing in Mapeak and IsraelHikingMap | Organic Maps `2026.11.11-39`, CoMaps `2026.09.23` / `2026.10.05` — both very much alive, both as apps |
| Verdict | **adopt** | reject |

Sources: github.com/Rallista/valhalla-mobile (releases, `Package.swift`, issues #63),
swiftpackageindex.com/Rallista/valhalla-mobile, github.com/organicmaps/organicmaps
(`DATA_LICENSE.txt`), codeberg.org/comaps/comaps, wiki.openstreetmap.org/wiki/CoMaps.

## Why Valhalla is the right answer here, not just the viable one

It is the **same engine that routes the server**. Same costing profiles, same turn-by-turn
instructions, same `valhalla_tiles` build output. "Reuse the backend, data formats and region
packs" stops being an aspiration: the Victoria pack produced by the server pipeline is copied to
the phone byte for byte, and a route computed offline is the route the server would have
computed. A `.mwm` world would fork our data pipeline in two and put the ODbL-derived data under
a licence that restricts redistribution.

## Stack decision that follows from it

**Native Swift/SwiftUI, not Capacitor.**

- MapLibre Native iOS `ios-v7.1.0` (2026-11-25), MIT, SwiftPM. The published
  `MapLibre.dynamic.xcframework.zip` is 158.81 MiB because it is fat across every Apple platform;
  only the iOS arm64 slice ships — budget 20–30 MB installed and measure it at build.
- Capacitor would reuse the PWA but WKWebView is suspended in the background, so guidance dies
  with the screen locked — the one thing this app exists to do. valhalla-mobile is a native
  framework in any case, so the shell would be native with a web view on top of a native router.
- The PWA stays as the web client. iOS is a second client over the same API.

## Size budget (installed, before region packs)

| Component | Size |
|---|---|
| valhalla-mobile XCFramework | 21.39 MiB zipped; arm64 slice after stripping, measured at first build |
| MapLibre Native iOS arm64 slice | ~20–30 MB, measured at first build |
| App binary, SwiftUI, fonts, icons | under 10 MB |
| **Victoria region pack** | not yet measured. The server build has never run here (no Docker), so I will not invent a number: it is built in M6 and the figure goes in this file |

## What a free Apple ID costs us — the things that will not work

Free personal team per Apple's own account page: **10 App IDs and 3 devices, each expiring after
7 days; 3 apps installed per device**; provisioning profiles expire 168 hours after issue.
Background modes are available to a free team, so `UIBackgroundModes: location` — the mechanism
that keeps navigation alive with the screen locked — **does** work. These do not:

| Capability | Consequence for Michi |
|---|---|
| Push notifications | No server-initiated alerts when the app is suspended. Everything must be detected in-process, which is what offline-first already demands. No "your trip started" pings |
| CarPlay | No in-car screen. Phone mounted on the dash only — the entire navigation UI has to be legible on a phone at arm's length |
| App Groups | No shared container with a widget or extension. No lock-screen widget, no shared pack cache between targets |
| Live Activities (remote updates) | No server-pushed ETA banner on the lock screen |
| iCloud / Sign in with Apple / In-App Purchase | No cloud sync of settings or packs. Settings live in the app container and move by export/import |
| App Store distribution | Sideload only; the app dies every 7 days unless refreshed |

Two of those change the design: guidance must be self-sufficient in-process for the whole drive,
and every alert has to be computable from data already on the device.

## Keeping region packs and settings across updates

- Packs live in `Application Support/packs/`, **never** in the app bundle — a bundle is replaced
  wholesale on every install, the container is not.
- Installing over the top with the **same bundle ID** keeps the container, so a normal weekly
  refresh or an update build preserves packs and settings. Deleting the app does not.
- Belt and braces: `UIFileSharingEnabled` + `LSSupportsOpeningDocumentsInPlace` so packs and
  settings can be exported to Files and re-imported after a full uninstall.
- Any action that would delete packs (remove region, reset app, "clear cache") gets an explicit
  confirmation listing what will be removed and how many MB. Delete is never the default button.
- On first launch after a refresh, the app verifies pack integrity and reports a corrupted pack
  rather than silently routing on half a graph.

## Re-signing every 7 days

| Tool | Refresh needs | Notes |
|---|---|---|
| **SideStore** (recommended for daily use) | Computer only for the first install; after that on-device over LocalDevVPN | Free account: 3 apps including SideStore itself, 10 App IDs/week |
| AltStore Classic | AltServer running on a Mac/PC on the same Wi-Fi | Simplest setup if a computer is always on |
| Sideloadly | A computer every time | Fine for a one-off; has automatic refresh when left running |
| Xcode + a Mac | A Mac every time | The development path; `xcodebuild` + `devicectl` |

If the app expires it simply refuses to open ("Unable to Verify App"); the data is still there.
Re-sign and install over the top with the same bundle ID. If the container was wiped, restore the
pack export from Files.

## Build pipeline (for after approval)

GitHub Actions, `macos-15` (arm64): `xcodebuild archive` with `CODE_SIGNING_ALLOWED=NO` and
`CODE_SIGNING_REQUIRED=NO`, then zip `Payload/Michi.app` as an **unsigned IPA** for the sideload
tool to sign with the user's own Apple ID. No certificates, no secrets, no App Store Connect key.

Cost on a **private** repo: GitHub Free includes $12 of compute a month, and a macOS minute bills
at ~$0.062, so roughly **193 macOS minutes — about 20–24 builds at 8 minutes each**. Fallbacks,
in order: make the repo public (standard runners unmetered), attach a self-hosted Mac runner
(free minutes), or build locally on a Mac. Locally: `xcodebuild -scheme Michi -destination
'generic/platform=iOS' archive` then `-exportArchive` with a development profile from the free
team.

## Risks I am carrying into the build

1. **7-day expiry can land mid-drive.** Mitigation: a visible countdown in Settings, a local
   notification at 24h, and the app refusing to start a trip it cannot finish if the profile is
   inside its last hour — with an explanation, not a crash.
2. valhalla-mobile exposes `route` and map matching, not isochrones or `locate`. Anything that
   needs those moves to on-device costing logic or the server.
3. The Victoria tiles must be built on a host with Docker. This VM has none, so the first real
   pack build happens on the user's machine or CI.
4. iOS 16.4 is the floor (the package's declared platform).
5. The unsigned IPA is not installable by itself; it is a payload for SideStore/AltStore/Sideloadly.

## What I will not be able to verify from here

A real iPhone in airplane mode, with GPS on, screen locked, app backgrounded. I can ship the app
and a written test protocol with an in-app diagnostics screen that logs every location update,
map-match and instruction while backgrounded, but the physical test is yours.
