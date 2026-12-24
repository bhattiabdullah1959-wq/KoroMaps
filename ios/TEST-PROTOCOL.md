# The test that cannot be faked

Airplane mode on, GPS on, screen locked, app backgrounded, a real drive. This is the
acceptance test for the whole iOS client: everything else is in service of it.

It cannot be run in the environment that wrote the code — there is no iPhone, no
simulator and no Mac there. Run it on the phone and keep the diagnostics log.

## 0. Before you drive (5 minutes, at a desk)

1. Install the build and **trust the profile** (see `SIDELOADING.md`).
2. iOS Settings → Koro Maps → Location → **Always**, and **Precise Location** on.
3. Open Koro Maps. Allow location when asked.
4. Settings → Region packs → Import a pack folder with `tiles.tar` and `basemap.pmtiles`.
   Confirm the row shows the pack size and no "files are missing" warning.
5. Back on the map: confirm the basemap draws streets, not just asphalt.
6. Save **Home** and **Work** while you have a fix.
7. Settings → This build: note the expiry date. If it is within 2 days, re-sign first —
   do not start a drive on a profile that dies mid-route.

## 1. Plan offline

1. Turn on **Airplane Mode**. Leave **Wi-Fi off**. GPS stays available: airplane mode
   does not disable it, and Core Location keeps working with no network.
2. Force-quit Koro Maps, then reopen it with airplane mode still on. This proves nothing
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
2. Press the home indicator to background Koro Maps, then lock the screen.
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
   plain sentence such as "There is no way back to the route from here. Koro Maps keeps trying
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
11. A failed import explains itself in a sentence ("That folder has no pack.json, so Koro Maps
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

## 7. Search in the pack (5 minutes at a desk)

Search reads the pack's own index and nothing else, so every result is a street this phone
can already route to offline. Nothing in this section has been run: no compiler, no
simulator and no device existed in the environment that wrote it. These four checks are the
first time the code is exercised.

1. Open the magnifier and type **one** letter of a street you can see on the map.
   **Pass:** no results yet, and the hint still asks for two letters — one letter must not
   dump half the pack. Type the second letter: results appear, at most eight, each naming a
   street, the class or address under it, and how far away it is. The field says "Street
   name", and no copy on the screen promises suburbs, businesses or addresses.
2. Fold the query. Type `st kilda`, then `ST KILDA`, then `st. kilda`, then a name whose
   spelling on the map carries an accent, typed without it.
   **Pass:** all four spellings return the same streets: case, punctuation and accents are
   folded. A match at the start of a name ranks above one in the middle of it, and among
   matches that start in the same place the nearer street comes first.
3. Open and close the sheet twice, checking Settings → Diagnostics between the openings.
   **Pass:** `Search: N street names from <pack>` appears **once**. The second opening shows
   results at once and adds no line — the decoded index was kept, not re-read. Then
   re-import the same pack and open the sheet again: a new line appears, because the kept
   copy is keyed by the file's size and modification date and a re-import replaces it.
4. Make a pack with no `places.json` active — remove the file from an installed pack if a
   second pack is not handy — then open search.
   **Pass:** a warning titled "No search in this pack" saying the pack has no place index,
   and naming a long-press on the map as the way to set a destination. Not an empty result
   list for every query. With no pack installed at all, the notice must say there is
   nothing to search rather than showing a field that cannot answer.

**Pass:** the list only ever contains streets from the active pack, a query never returns
something the phone cannot route to, and opening the sheet twice decodes the file once.

## 8. Reporting (5 minutes at a desk, 2 in a car)

The report loop writes to a queue on the phone. There is no server in this build, so nothing
in this section should ever show a report leaving, and the copy must not suggest it does.
None of it has been run: no compiler and no device existed in the environment that wrote it.

1. Open the map, then tap **Report**. **Pass:** six types in a two-column grid, each with a
   name and a line saying what it means ("Traffic — Slow or stopped"), every tile at least
   88 pt tall, and a footer saying the location is rounded to about 100 m.
2. Settings → Reports → turn **Police reports** off, then open the report sheet again.
   **Pass:** five types, and a line saying police reports are hidden and where to show them.
   Turn it back on and the sixth returns.
3. Tap **Traffic**, keep the preselected **Stopped**, tap **Add report**. **Pass:** two taps
   from the sheet opening to saved; a card says "Traffic saved" and "on this phone", never
   "sent"; it closes by itself after about three seconds; Settings → Reports now counts one
   more, and says none has been sent.
4. Kill the app and open it again, then Settings → Reports. **Pass:** the count is unchanged
   — the queue is a file, not memory.
5. Report **Traffic** at the same spot again immediately. **Pass:** the report is refused
   with a sentence saying you already reported traffic there less than a minute ago, and the
   count does not go up. Wait a minute and it is accepted.
6. Report four different types quickly. The fifth. **Pass:** refused, naming the limit of
   four in ten minutes and roughly how long to wait.
7. Add a report and tap **Undo** within the three seconds. **Pass:** the count goes back
   down and `reports.json` no longer holds it.
8. Turn location off (or deny it), then try to report. **Pass:** "Koro Maps does not have a fix,
   so it cannot say where the report is" — not a silent failure and not a report at 0,0.
9. VoiceOver: swipe through the grid. **Pass:** each type is one stop that names the type
   and what it means; the subtype chips announce which one is selected.

**Pass:** every report is two taps, nothing claims to have been sent, the count in Settings
matches the queue after a relaunch, and no report ever carries more than three decimals.

## 7. Record a track, screen locked

1. Open Tracks from the **Track** button on the map. Allow location if asked.
2. Tap **Start recording**, then lock the screen and walk about 1 km.
3. Unlock and open Tracks (or the app if it was reopened).

**Pass:** the live time and distance kept counting while the screen was locked, the blue
status-bar indicator was on for the whole walk, and the point count grew steadily.

4. Tap **Finish**. The track appears under Saved tracks with its distance, time and ascent.
5. Tap **Export GPX**, then open Files → On My iPhone → Koro Maps → Koro Maps Export.
6. Open the `.gpx` file in a text editor or another app (for example OsmAnd).

**Pass:** the file starts with `<?xml version="1.0"` and `<gpx version="1.1" creator="Koro Maps"`,
contains one `<trkpt lat="…" lon="…">` per recorded point with `<ele>` and UTC `<time>`, and
other apps import it.

7. Start another recording, walk a little, then force-quit the app from the app switcher.
   Open it again and open Tracks.

**Pass:** the recording is offered back as **Paused** with the points it had, and it can be
resumed or finished. Rename a track, export it again, and delete one: the list and Files
match the changes.

## Failure diagnosis

| Symptom | Likely cause | Check |
|---|---|---|
| Fixes stop after locking | background mode not active, or permission is "While Using" | iOS Settings → Koro Maps → Location → Always; `UIBackgroundModes` contains `location` |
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
