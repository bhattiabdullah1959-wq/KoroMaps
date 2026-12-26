# Mac checklist: what still needs a Mac and a phone

This file lists the work that could not be done in the Linux workspace. Do these steps on
a Mac with Xcode. The web app and the relay are built and tested; the iOS app is not.

Read `README.md`, `SIDELOADING.md` and `TEST-PROTOCOL.md` in this folder too.

## What works today

- Web app and relay: friends and live pins, share timers (off / 1 hour / until I arrive),
  ghost mode (pause), freeze pin, emergency-contact SOS override, SOS relay board with data
  mules, Web Push SOS alert to marked emergency contacts (relay test with a fake push service),
  weak-link check and outgoing queue. Tested in the browser against a local relay where noted;
  real-phone push was not tested.
- iOS app: offline Valhalla routing, MapLibre basemap, turn-by-turn guidance, region packs,
  GPS tracks with GPX export, Lucky Dip, local incident report queue, diagnostics. It has
  **no** account, no relay, no field guide, no SOS, no friends and no mesh chat.
- The iOS tree has not been compiled or tested here (Linux, no Xcode, no simulator).

## 1. Build and test the iOS app as it is now

Needs macOS 14 or newer, Xcode 16 or newer, and XcodeGen:

```sh
brew install xcodegen
cd ios
xcodegen generate
xcodebuild test -project KoroMaps.xcodeproj -scheme KoroMaps \
  -destination 'platform=iOS Simulator,name=iPhone 16'
```

Fix any Swift compile or test errors first. The tree has not been through a real Xcode build.

Then try it on a phone (Developer Mode on, trust the Apple ID, run from Xcode). Walk through
`TEST-PROTOCOL.md`. A free Apple ID build expires after 7 days and cannot use entitlements
that need a paid team (push notifications, CarPlay, and so on).

## 2. Field guide on iPhone

Not built in iOS.

- Reference copy: `client/src/data/fieldGuide.ts` (18 cards, 4 topics: first aid, recovery
  and the track, bushfire and weather, signalling and survival; bookmarks too).
- Add a Swift card model and a guide screen with the four topics, card text, "Do not" list
  and saved cards kept on the phone. Open it from the map and from the Safety screen.
- Keep the note "A guide only. It does not replace first-aid training. In an emergency,
  call 000." and the Call 000 button.
- Add Swift tests for card count, category grouping and saved-card storage.

## 3. SOS on iPhone

Not built in iOS. The iOS app has only the local incident report queue.

- Reference copy: `client/src/data/sos.ts`, `client/src/data/sosStore.ts` and
  `client/src/screens/SafetySheet.tsx`.
- Port the six categories (snake bite, crash or injury, stranded or bogged, lost or
  off-track, medical/heat/water, general SOS with a 3-second cancel countdown), the compact
  `K1.…` SOS code, the 48-hour expiry, the pinned Call 000 button, and sharing as text or a
  `#sos=` link. The code format must stay compatible with the web app and phone.
- Keep breadcrumbs and live position/elevation/battery on the phone while an SOS is active.
  Background location is already allowed for navigation (`UIBackgroundModes: location`); make
  sure the SOS also keeps the location updates it needs when the app is backgrounded or the
  screen locks. The web build can only warn before closing the tab and ask to keep the screen
  awake; the native app should keep writing breadcrumbs in the background.
- Add the same manual battery preset fallback as the web Safety sheet (Auto, Low under 20%,
  20%, 50%, 100%) so a user can correct or replace the battery reading used in the SOS code.
- Add Swift tests for encoding/decoding and expiry.

## 4. Friends, live pins and the SOS relay on iPhone

Not built in iOS. The relay side is ready (see `relay/friends.mjs`, `relay/sos.mjs` and
`relay/server.mjs`). Web reference: `client/src/data/friends.ts`,
`client/src/data/connectivity.ts`, `client/src/useFriends.ts`, `client/src/useSosRelay.ts`.

- Account sign-in on the relay: today the relay sets an HTTP-only session cookie
  (`/api/auth/login` and `/api/auth/register`). Either keep that cookie with a `URLSession`
  cookie store, or add a token endpoint on the relay if you prefer a bearer token. The relay
  needs HTTPS in front for a real phone (App Transport Security blocks plain HTTP except for
  development exceptions).
- Friends screen: show your code, add a friend by code, accept/decline requests, list friends
  with battery and last-updated time, cached last known spot on the phone, pause location
  (ghost mode), freeze a friend's pin, share timer (off / 1 hour / until I arrive), emergency
  contact mark, remove friend, SOS state and coordinates. Draw live, cached and SOS pins on
  the map (the web uses `fr-` pin ids; red SOS pin style).
- Endpoints: `GET /api/friends`; `POST /api/friends/{request,accept,decline,remove,share,pause,freeze,emergency,location,sos}`;
  `POST /api/sos/upload {code, via}`; `GET /api/sos/inbox?since=`. Read
  `relay/friends.mjs` for the sharing rules: sharing starts off, the relay drops a live
  position after 10 minutes without a fresh ping, `arrive` shares end at 24 hours at most,
  and an emergency contact sees an active SOS even when paused, sharing off or frozen.
- Battery: set `UIDevice.current.isBatteryMonitoringEnabled = true` and send the battery
  level with each position ping. Positions and SOS codes are RAM-only on the relay; the
  friend list and settings persist in `FRIENDS_FILE`.
- SOS data mule: upload an active SOS code to the relay once, poll the inbox, keep received
  codes for 48 hours on the phone, and upload them again as a mule (`via: "mule"`).
- Turn "Until I arrive" sharing off when guidance ends.
- The relay now sends a high-priority Web Push alert per SOS code to mutual friends the
  signed-in uploader marked as emergency contacts (`kind: "sos"`, `code`, `url: "#sos=..."`,
  48-hour TTL, deduplicated per SOS code). The iOS app should receive an APNs push (needs a paid
  Apple Developer team) or poll in the background and raise a local notification when a
  friend's SOS flag or a new inbox code appears. Tapping it should open the received SOS.
- Manual battery presets for friend pings and SOS display live in
  `client/src/data/battery.ts` (`michi.battery.preset.v1`). Port the same choices and use the
  preset before the device battery reading in Swift.

## 5. Smart connectivity on iPhone

The web app shows relay delay, marks a weak link above 800 ms, and queues failed messages.
A browser cannot switch the phone's Wi-Fi or mobile data. iOS cannot switch them for the
user either, so build the parts iOS allows:

- `NWPathMonitor` to see Wi-Fi, mobile data, or no network.
- Measure relay health (`GET /api/health`); call the link weak when it takes longer than
  800 ms.
- `URLSessionConfiguration.waitsForConnectivity = true` plus a small outgoing queue stored on
  the phone for failed friend actions, pings and SOS uploads. Send queued items in order
  when the network returns.
- Show the link state and queued count in the Friends and SOS screens.
- Do not promise an automatic switch between Wi-Fi and mobile data: iOS does not let an app
  do that safely. Report it honestly.

## 6. Mesh chat and walkie-talkie (iOS only)

Not built anywhere. Needs two real iPhones and a Mac; the simulator cannot test nearby
radio properly.

- Nearby links: Multipeer Connectivity (`MCSession`, `MCNearbyServiceAdvertiser`,
  `MCNearbyServiceBrowser`) with a service type such as `koro-mesh` (lowercase letters,
  numbers and hyphens, at most 15 characters).
- Add Info.plist keys in `ios/project.yml`: `NSLocalNetworkUsageDescription`,
  `NSBonjourServices` (the matching `_koro-mesh._tcp` and `_koro-mesh._udp` entries) and
  `NSMicrophoneUsageDescription`. A free personal team may not have some capabilities; test
  on device.
- Chat: peers join a room without a server, exchange text messages with name and time,
  show peers and messages offline, keep chat on the device, and handle disconnect clearly.
- Walkie-talkie: hold-to-talk audio. Record short clips with `AVAudioRecorder` or stream with
  `AVAudioEngine`, send them over the same session, play with `AVAudioPlayer`, show who is
  talking, ask for microphone permission at first use, and stop when the app goes to the
  background. Respect silent mode and audio session routing (speaker vs earpiece).
- Keep it separate from the relay: mesh works with no signal, relay chat works over the
  network. Make the difference clear on screen.
- Test with two iPhones: send and receive chat, audio clip, peer leaves and rejoins.

## 7. Real-phone checks that need a Mac and a phone

- Build and install on the phone (below), then run `TEST-PROTOCOL.md` in airplane mode
  with GPS on, screen locked, app backgrounded, on a real drive.
- Test background navigation, track recording, SOS background location, VoiceOver labels,
  battery use and relay friends with two signed-in accounts.
- Push notifications and CarPlay need a paid Apple Developer account and entitlements that a
  free Apple ID cannot use (see `project.yml` and `SIDELOADING.md`).

## 8. Build, install and update Koro Maps manually

Build and install on a phone with a free Apple ID:

```sh
cd ios
xcodegen generate
xcodebuild -project KoroMaps.xcodeproj -scheme KoroMaps \
  -destination 'platform=iOS,name=Your iPhone' \
  -allowProvisioningUpdates DEVELOPMENT_TEAM=YOURTEAMID build
```

Or let GitHub make the unsigned IPA, then install with SideStore, AltStore Classic or
Sideloadly (see `SIDELOADING.md`):

1. Commit and push to `main`.
2. To build and publish a new IPA: either push a tag such as
   `git tag ios-v0.2.0 && git push origin ios-v0.2.0`, or open GitHub → Actions →
   "iOS unsigned IPA" → Run workflow.
3. "Hosted web app" runs when "iOS unsigned IPA" finishes and publishes the download page
   and the IPA together (`https://bhattiabdullah1959-wq.github.io/KoroMaps/`).

Update the web app and relay manually after a change:

1. Push to `main`. GitHub Actions runs "Web client checks" and "Hosted web app".
2. Wait for both to pass; the live web app is
   `https://bhattiabdullah1959-wq.github.io/KoroMaps/app/`. Check that
   `https://bhattiabdullah1959-wq.github.io/KoroMaps/build.json` shows the new commit.
3. For your own relay: pull on the relay machine and restart
   `PORT=3000 STATIC_DIR=client/dist node relay/server.mjs` after `cd client && npm ci && npm run build`.
   Set `FRIENDS_FILE` (default `relay/.data/friends.json`) if you want it somewhere else.
   Serve the relay over HTTPS for phones (cookies, geolocation, clipboard and service
   workers need a secure origin; `localhost` is the exception for a desktop test).
4. The hosted GitHub Pages copy has no relay, so friends, accounts, group drives, push and
   the SOS relay board only work on your own relay.

## 9. Lucky Dip on iPhone matches the web app

The web app changed Lucky Dip on 26 Dec 2026; the iPhone app has not been changed here.

- Web version: remove the Lucky Dip chip from the map controls and keep only the row in the
  empty search box. A pick now chooses one past trip at random (plain random, not weighted
  by count or age), then a random new place near it that is not in the past-trip list.
  Places come from towns, trail heads and shops/services; a visited town suggests a new
  town, a visited trail a new trail, a visited place a new place of the same category, and
  a visited street or address a new town, trail or place (choose the kind at random first).
  Search 50 km, then 150 km, then all of Victoria. The dialog shows the new place, its kind,
  the distance from the past trip and its name, plus Spin again and Plan trip. Spin again
  leaves out the place just shown when another exists. Reference: `client/src/data/visits.ts`,
  `client/src/screens/LuckyDipDialog.tsx`, `client/tests/visits.test.ts`.
- Swift: update `ios/KoroMaps/Core/LuckyDip.swift`, the map view chip, the route preview
  dialog and `KoroMapsTests/LuckyDipTests.swift` to the same rules. Keep the stored visit
  file compatible (`count` and `lastMs` stay in each saved visit). Add the town, trail and
  place lists already available in the iOS search index as candidates.

## 10. Latest web hardening not yet on iPhone (26 Dec 2026)

None of these have been compiled, run or tested in Xcode here. They are parity work for the
native app; the web versions are in the files named below.

- **Active SOS push alerts.** Web relay: `relay/sos.mjs`, `relay/server.mjs`, `relay/push.mjs`,
  `relay/friends.mjs` (`emergencyWatchers`), and the service worker in
  `client/scripts/sw-template.js`. Swift needs APNs registration and a paid team, or a
  background refresh + local notification fallback (see section 4). The push payload is
  `{ kind: "sos", title, body, url: "/#sos=<code>", code }`; the foreground web alert stays on
  screen, vibrates where supported, and opens the SOS on tap.
- **SOS background tracking and warnings.** Web: `SafetySheet.tsx` warns before unload,
  requests a screen wake lock where available, keeps breadcrumbs while the Safety screen is
  open in the foreground, and preserves the active SOS when the sheet closes. Native should
  use its `UIBackgroundModes: location` manager to keep breadcrumbs and keep sharing while
  backgrounded or locked (section 3).
- **Public holiday PTV timetables.** Web: `client/src/data/transit.ts` (`transitServiceDay`,
  `serviceDaysFor`) uses the Sunday table on weekday Victorian public holidays, falling back to
  Saturday and noting the holiday timetable. Port the same rule to `ios/KoroMaps/Core/Transit*`
  if the native transit planner exists or is added.
- **Fuel late-night untagged warning.** Web: `client/src/data/fuel.ts` (`lateUntagged`,
  `isLateNightArrival`) and `DriveSheet.tsx` flag matching stations with no OSM opening hours
  reached 22:00–06:00 device local time. Add the same warning to the native fuel planner
  (currently not built in iOS).
- **Walking legs in transit are still straight-line estimates.** Web now shows the caveat on
  every non-walk-only transit plan: walking legs are straight-line at 4.8 km/h, not footpaths.
  Real footpath routing for transit access, egress and station transfers is not built on web
  or iOS yet; do not present it as footpath directions.
- **Road graph prewarm.** Web: `client/src/workers/graphPrewarm.ts` and
  `client/src/data/graphPrewarm.ts` run the car/trail graph fetch and build in a module Web
  Worker after map load, with main-thread fallback. Native uses on-device Valhalla, so this
  worker is web-only; build and test the Swift Valhalla flow separately as in section 1.
- **Live garage / Home / Work sync.** Web: `SyncEngine` now polls every 15 seconds while
  signed in and online (hidden tabs skip), and friends poll every 15 seconds. Native needs a
  timer or push-triggered pull of `/api/auth/sync` with the same revision/merge rules and a
  visible refresh when the app becomes active.
- **iOS Safari battery fallback.** Web: quick presets in `SafetySheet.tsx` backed by
  `client/src/data/battery.ts`; friend pings use the preset when set. On native use
  `UIDevice.current.isBatteryMonitoringEnabled = true`, with the same manual preset override
  if the user wants to correct it.
- **Custom start-point picker.** Web has a From picker (search a place, My location, Start
  from this place instead); iOS still starts from the current phone position (see the Route
  start paragraph in `README.md`). Add a native place picker and keep the chosen start for
  that drive only.
