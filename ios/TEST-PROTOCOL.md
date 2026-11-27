# The test that cannot be faked

Airplane mode on, GPS on, screen locked, app backgrounded, a real drive. This is the
acceptance test for the whole iOS client: everything else is in service of it.

It cannot be run in the environment that wrote the code — there is no iPhone, no
simulator and no Mac there. Run it on the phone and keep the diagnostics log.

## 0. Before you drive (5 minutes, at a desk)

1. Install the build and **trust the profile** (see `SIDELOADING.md`).
2. iOS Settings → Michi → Location → **Always**, and **Precise Location** on.
3. Open Michi. Allow location when asked.
4. Settings → Region packs → Import a pack folder with `tiles.tar` and `basemap.pmtiles`.
   Confirm the row shows the pack size and no "files are missing" warning.
5. Back on the map: confirm the basemap draws streets, not just asphalt.
6. Save **Home** and **Work** while you have a fix.
7. Settings → This build: note the expiry date. If it is within 2 days, re-sign first —
   do not start a drive on a profile that dies mid-route.

## 1. Plan offline

1. Turn on **Airplane Mode**. Leave **Wi-Fi off**. GPS stays available: airplane mode
   does not disable it, and Core Location keeps working with no network.
2. Force-quit Michi, then reopen it with airplane mode still on. This proves nothing
   was cached from a previous session.
3. Long-press a point about 8-12 minutes away. The route sheet should show distance,
   time, arrival and the first turns.
4. Confirm the route follows real roads on the basemap. If it draws straight lines
   across the river, the tiles and the basemap are from different builds.

**Pass:** a route appears with no network, in under ~3 seconds (first route includes
mapping the tile extract; it is slower than the second).

## 2. Drive, screen locked

1. Tap **Start**. Voice should announce the first instruction.
2. Lock the screen. Put the phone in a mount or a pocket, screen off.
3. Drive the route for at least 5 minutes, including one turn onto a different road.
4. Do not touch the phone.

**Pass criteria**

- Voice gives each instruction at the approach distance, screen off throughout.
- The blue location indicator stays on the status bar (it is visible while locked).
- No instruction is repeated every fix.
- On arrival, "You have arrived" is spoken.
- Battery: note the percentage before and after. A 30-minute drive should cost well
  under 10%.

## 3. Drive, app backgrounded

1. Start a new trip (still airplane mode).
2. Press the home indicator to background Michi, then lock the screen.
3. Drive for 5 minutes.

**Pass:** guidance continues exactly as in step 2. This is the case a WKWebView or a
Capacitor shell fails, and the reason the client is native.

## 4. Leave the route on purpose

1. Mid-trip, take a turn the route did not ask for.
2. Keep going for about 200 m.

**Pass:** within a few seconds the app says it is off route, then announces a new
route from where you are. It must not keep insisting on a U-turn behind you, and it must
not reroute on a single bad fix (drive under a bridge first to check that).

## 5. What to record

Open Settings → Diagnostics before you end the trip.

| Field | Expected |
|---|---|
| Fixes | increasing by roughly 1 per 5 m while moving |
| Background | seconds that match the locked part of the drive |
| Log lines | `App backgrounded` followed by `fix N …` lines at a steady cadence |
| Gaps | no gap longer than ~30 s while the car was moving |

Use the share button to export the log; it is the evidence for any bug report.

## 6. VoiceOver pass (5 minutes at a desk, then 2 minutes of driving)

None of the accessibility work in this tree has been heard on a device: the labels,
traits and groupings were written against the API and checked by reading the code. Turn
VoiceOver on (Settings → Accessibility → VoiceOver, or the Accessibility Shortcut) and
walk this list. Record anything that reads the wrong thing, reads twice, or cannot be
reached at all.

### Driving screen — turn card

1. Start a trip with spoken directions **off** (Settings → Guidance), so you are hearing
   VoiceOver and not the synthesised guidance.
2. Swipe to the turn card. It must be **one stop**, reading like
   "320 metres, Turn left onto St Kilda Road. Then continue straight for 2 kilometres."
   Not "320 m" on its own, and no separate stop for the turn symbol.
3. Stay on it for 30 seconds. It must **not** re-announce as the distance counts down:
   the card is not a live region, and approach announcements come from the voice guide at
   400 m and 120 m. Swipe away and back — the distance must be current.
4. Speed disc reads "Speed 43 kilometres per hour". The end button reads "End trip".
   The Arrive line reads "Arrive at 2:32 pm", not "14:32".

### Driving screen — failed reroute

5. Nothing forces this on demand. If a reroute does fail (off route with no road nearby,
   or the pack removed mid-trip), the card must read "Rerouting failed, heading", then a
   plain sentence such as "There is no way back to the route from here. Michi keeps trying
   while you drive.", then "Try again, button" with the hint "Tries the reroute again from
   your current position." No framework error text and no "chevron" stops.

### Map screen

6. "Centre on me" moves the camera to the blue dot at street zoom. Pan away, then tap it
   again: it must return. With no fix yet it must say so instead of doing nothing.

### Route sheet

7. "Destination" is a heading. The summary reads time and distance as one stop.
8. Each of the first three steps is one stop: the instruction, then how far.
9. The arrival reads as a time — "Arrive at 2:32 pm", not "14:32".

### Region packs

10. With two packs installed, each row reads its name, size, build date and "active", then
   its buttons by name — "Use Victoria for routing", "Export Victoria", "Delete Victoria".
   "ACTIVE" must not be a stop of its own.
11. A failed import explains itself in a sentence ("That folder has no pack.json, so Michi
   cannot tell what is in it."), never file system wording.

### Settings

12. The rotor's Headings list: Region packs, This build, Guidance, Saved places, About.
13. "Expires" and the date read as one stop. The two disclosure chevrons are silent.
14. Saved places read "Remove Home" / "Set Home here" and "Remove Work" / "Set Work
    here" — never two anonymous "Remove" buttons.

### Diagnostics

15. "Share log" (not an unnamed image), "12 fixes", "38 seconds in the background".
16. Each log line is one stop: time, then the line. Not two stops per line.

**Pass:** every control has a name you would recognise out of context, no decorative icon
is a stop, no screen repeats a value that has not changed, and every section label can be
reached from the rotor.

## Failure diagnosis

| Symptom | Likely cause | Check |
|---|---|---|
| Fixes stop after locking | background mode not active, or permission is "While Using" | iOS Settings → Michi → Location → Always; `UIBackgroundModes` contains `location` |
| Fixes continue, voice stops | audio session deactivated or the phone is in silent mode with a non-playback route | Settings → Guidance; diagnostics shows `Voice: audio session unavailable` if it failed |
| Route never appears | pack has no `tiles.tar`, or the point is outside `bounds` | Settings → Region packs, and the pack's `bounds` |
| Map blank, routing works | pack has no `basemap.pmtiles`, or `style.json` has no `{{BASEMAP}}` token | re-import a complete pack |
| Reroute never fires | off-route threshold not met (45 m for 4 fixes) | drive further away, not just a lane change |
| App dies after ~7 days | profile expired | re-sign; see `SIDELOADING.md` |

## Known limitation to confirm, not to fix yet

If iOS terminates a backgrounded app during a long trip, the trip does not resume: the
session is in memory only. On relaunch the app returns to the map. Preventing that needs
persisted trip state, and it is not in this build. Note it if you see it, with the
diagnostics log.
