# Deep-pass test plan and result — 17 Dec 2026

Scope: ordered multi-stop routes, the routing and fuel bugs found in this pass, invite v4,
transit stops, and the "Add stop" UI.

## Automated tests (Node)

Run: `cd client && npm test` — **97 tests pass, 0 fail**.

New or extended coverage:

| Area | Test | What it proves |
| --- | --- | --- |
| Ordered car route | `stress.test.ts` synthetic road graph | B → C → D visits C; distance equals B–C + C–D in order |
| Non-car fast route | `stress.test.ts` synthetic fast graph | Straight-path shortcut is rejected; route visits the required stop |
| Real Victoria multi-stop | `stress.test.ts` | 5-stop car route equals the sum of its legs and keeps stop order |
| Many stops | `stress.test.ts` | 20-stop loop routes; duplicate and zero-length stops return 0 m, 0 s |
| Fuel guard | `stress.test.ts` | Tiny tank with more than 32 candidate fills does not return a partial success |
| Fuel failure | `stress.test.ts` | A gap with no station returns a clear failure |
| Multi-stop fuel | `stress.test.ts` | Real multi-stop drive plans fuel stops in order |
| Public transport stops | `stress.test.ts` | Multi-stop transit chains legs; midnight rollover uses the next day; no-waypoint plan equals single-destination plan |
| Invite v4 | `stress.test.ts` | Round trip with stops; 20-stop link short; bad shape, bad version and too many stops rejected |
| Relay invite validation | `push.test.ts` | Valid v4 link with stops accepted; malformed v4 link rejected |
| Address search stress | `addresses.test.ts` | Postcode, punctuation, emoji, empty and 5000-character queries do not crash or hang search |

## Browser checks (built app, Chromium, cloud preview)

Viewport 390 x 844, with a 360 x 740 overflow check.

1. Search Ballarat; open drive sheet: 113 km, about 1 h 10 min.
2. Tap "Add stop"; search Geelong; pick it: stop 1 Geelong, 160 km, about 1 h 52 min, marker 1.
3. Add Bendigo: stops 1 Geelong and 2 Bendigo, 378 km, about 4 h 15 min, markers 1 and 2.
4. Check overflow at 390 px and 360 px: page and sheet horizontal overflow are both 0.
5. Remove Geelong: stop 1 Bendigo, 269 km, about 2 h 56 min, marker 1.
6. Open Invite: link decodes to version 4 with Ballarat and stop Bendigo; link length 236.
7. Open the invite link cold: "You were invited to this drive.", stop 1 Bendigo, 289 km,
   marker 1.
8. Switch to Mountain bike: 289 km, about 18 h 5 min, 93.5 km off-road, stop still shown.
9. Switch to Public transport: about 6 h 6 min, arrive 18:52, 5 itinerary legs, stop still
   shown.
10. Race check: on a fresh page with the service worker blocked, delay the highways fixture
    2.5 s, choose Ballarat, switch to Public transport, wait 3 s more. Public transport stays
    selected with the same summary, 5 legs, and no car/freeway result replaces it.
11. First browser attempt found the results list behind the drive sheet. After the CSS fix and
    rebuild, steps 2–5 passed.

## Extra test pass (17 Dec 2026, user command `w`)

Browser checks at 390 x 844, with a 360 x 740 overflow check:

1. Ballarat plan open; tap "Add stop" then press Escape. Focus returns to destination search
   (`Where to?`), the drive sheet stays open, the plan stays 113 km / 1 h 10 min, and no stop
   is added.
2. Ballarat with stop Geelong: car 160 km / 1 h 52 min; Mountain bike 169 km / 10 h 32 min.
   Add stop Mildura: Mountain bike 1054 km / about 65 h 51 min, stops 1 Geelong and 2 Mildura,
   no error.
3. South Yarra with 20 added stops (Carlton through Reservoir): stop list shows 20 in order,
   summary 78.7 km / 1 h 25 min, "Add stop" is disabled, and the sheet says "This route has
   the most stops it can hold (20)." Page and sheet horizontal overflow are 0 at 360 px.
4. Invite link with those 20 stops: 1414 characters, payload 1324 characters, version 4,
   stop count 20, first stop Carlton, last stop Reservoir.
5. Close Invite with its Close invite button, then remove stop Carlton: 19 stops, first stop
   Fitzroy, summary 77.5 km / 1 h 23 min, "Add stop" is enabled again.
6. Close the plan and choose Ballarat again: stops reset to 0, summary 113 km / 1 h 10 min,
   "Add stop" is enabled.

Observed, not changed: Escape did not close the Invite sheet. The Close invite button works.
The other sheets also have no Escape handler. This is a small keyboard-accessibility gap, not a
blocked flow. No code change was made in this pass.

## Not checked

- Physical phone, touch, or small native browser UI.
- Real OS push notification tap on a device.
- IPA build or Swift tests (no Xcode/Swift/Docker in this VM).
- Live traffic, temporary closures and lane guidance (not in Michi).
- Icon and workflow helper checks (Pillow/PyYAML absent after VM restore; no icon or workflow
  file changed).
