# Deep-pass test plan and result — 17 Dec 2026

Scope: ordered multi-stop routes, the routing and fuel bugs found in this pass, invite v4,
transit stops, and the "Add stop" UI.

## Automated tests (Node)

Run: `cd client && npm test` — **108 tests pass, 0 fail**.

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

## Extra test pass (17 Dec 2026, user command `m`)

Browser checks at 390 x 844:

1. Ballarat plan open (113 km); click the search bar and type Geelong. Results show above the
   open sheet; choose Geelong. Heading becomes Geelong, 73.4 km / about 50 min, stops 0,
   waypoint markers 0.
2. Tap Add stop, type Bendigo, then tap Cancel. The search bar returns to "Search for a
   destination" / "Where to?", stops stay 0 and the 73.4 km plan stays open.
3. Carlton with stops Fitzroy and Collingwood: Walk 6.0 km / about 1 h 12 min; Road bike
   6.1 km / about 17 min. Both keep stops 1 Fitzroy and 2 Collingwood and show no warning.
4. Offline test setup: close the extra app tabs, unregister the worker and delete caches, then
   load the app online until the worker is active with 24 cached files and `/index.html` saved.
   The first offline try failed because an earlier manual cache clear left only 13 runtime files
   and no saved page; that was a test artifact, not an app fault.
5. With the browser offline, reload: the saved app opens, the Offline notice shows, Ballarat
   is found, and adding Geelong gives 160 km / 1 h 52 min, stop 1 Geelong, marker 1, no warning.
   Network is restored after the test.

Observed: Playwright offline mode left `navigator.onLine` true; the app showed its Offline
notice through its own probe. No code change was made in this pass.

## Extra test pass (17 Dec 2026, user command `g`)

Browser checks at 390 x 844:

1. Malformed `#drive=!!!` and wrong-JSON `#drive=eyJhIjoxfQ` links are ignored: no drive sheet,
   no error, search stays ready.
2. Old v1 and v3 invite links open Ballarat at 113 km / about 1 h 10 min with the invited note
   and no page errors.
3. A v4 invite with 21 stops is rejected like a bad link (no sheet, no stops). A v4 invite with
   20 stops opens Clifton Hill cold with 118 km / about 2 h 5 min, stops 1 Melbourne to 20
   Kensington, markers 1 to 20, Add stop disabled, the 20-stop cap message, 0 px overflow and
   no warning.
4. Ballarat with stop Port Campbell on Public transport shows "No public transport route" and
   "Could not plan the stop at Port Campbell. No train, tram, coach or bus stop within 2.5 km of
   Port Campbell on the saved timetable." The destination, stop 1 and marker 1 stay. Switching
   back to Car clears the error and shows 401 km / about 4 h 30 min.
5. Remove Port Campbell goes back to Ballarat alone (113 km / about 1 h 10 min, 0 stops). Add
   Geelong twice: stops 1 and 2 both Geelong, 160 km / about 1 h 52 min, markers 1 and 2, no
   warning. Remove stop 1: one Geelong stop stays at 160 km, about 1 h 52 min, marker 1.
   No page errors in this pass.

## Extra test pass (17 Dec 2026, user command `a`)

Browser checks at 390 x 844:

1. Live group drive with ordered stops: host picks Ballarat, adds Geelong and Bendigo (378 km),
   opens Invite. The link is 293 characters and carries version 4, the room code and both
   stops. A second tab opens the link: invited note, stops 1 Geelong and 2 Bendigo, 2 waypoint
   markers, "Group drive, 2 in the drive", and one friend pin on each map.
2. Guest opens the group sheet: no warning, both members live, "Request a stop" enabled.
   Request a stop: type Food, tap the map near the route, picker shows "Food 315 km along the
   route · moved 540 m to the road"; Send request shows "Your request · 315 km along ·
   0 accepted · 0 declined · 1 waiting".
3. Host opens the group sheet: card "Food · Driver asks to stop here · 315 km along" with
   Decline and Accept. Accept: the card moves to Decided ("Food · Added to the route,
   0 declined, 1 accepted"), the drive sheet lists "Food · 315 km along · asked by Driver"
   and one group stop pin shows. Guest gets the popup "Stop added to the route" and the same
   Decided row. No page errors.
4. Keyboard only on a fresh page: Tab from the search input reaches Account, Cancel and the
   result buttons; Enter on Ballarat opens the 113 km plan and focus falls to the page body.
   Tab reaches Add stop; Enter moves focus to the search input ("Add a stop"); typing Geelong
   and Tab reaches the first result; Enter adds stop 1 Geelong (160 km). Tab reaches "Remove
   stop Geelong"; Enter returns to Ballarat alone (113 km, 0 stops).
5. Stop search with a space: Add stop, type "St Kilda": 5 results (St Kilda, St Kilda Road,
   St Kilda West, St Kilda East, cycleway); Enter on the first adds stop 1 St Kilda and plans
   123 km.
6. Offline invite: close the second tab, set the browser offline, open a cold invite link that
   has a room and stops Geelong and Bendigo. The saved app opens with the invited note, both
   stops, 2 markers, the Offline note, no group chip and a disabled Invite button. Add stop
   Carlton still works: 3 stops, 527 km. No page errors.
7. Back online: after about 12 s the Offline note clears; closing Invite shows "Group drive,
   1 in the drive", the 3 stops and 527 km. The invite link carries version 4, the same room
   code and stops Geelong, Bendigo and Carlton (353 characters).

Observed, not changed: after a stop is picked or removed with the keyboard, focus falls to the
page body. A guest in a second tab of the same browser profile shares the saved name "Driver"
from local storage; the member list shows You and Host badges to tell the two apart.

## Extra test pass (17 Dec 2026, user command `g` again)

Browser checks at 390 x 844, built app, three tabs in one browser profile:

1. Group decline: host (Ballarat, stops Geelong and Bendigo, 378 km) and two guests join the
   same room ("Group drive, 3 in the drive"). Guest A requests a Food stop (200 km along,
   moved 1.1 km to the road). Host declines. All three see no open card and a "Food · Declined"
   history row ("1 declined, 0 accepted"). Guest A gets the alert "Stop request declined" with
   "More people declined your Food stop than accepted it, so it was dropped from the drive."
   and "1 declined, 0 accepted". No new group stop is added; the route stays 378 km.
2. Tie vote: Guest A requests a Stop (144 km along, moved 15.2 km to the road). Host declines:
   card shows "0 accepted · 1 declined · 1 waiting" and "You declined. Waiting for the
   others." with Change. Guest B clicks Accept. The request settles as accepted ("1 declined,
   1 accepted"), Guest A gets "Stop added to the route" with "1 declined, 1 accepted", and all
   three drive sheets list "Stop · 144 km along".
3. Vote change: Guest A requests a Lookout (167 km along, moved 1.4 km to the road). Host
   declines, clicks Change, then Accept. The request settles as accepted without Guest B
   voting ("0 declined, 1 accepted"); Guest A gets "Stop added to the route" with "0 declined,
   1 accepted".
4. Group stops on the map and sheet: all three drive sheets list the group stops in distance
   order (Stop 144 km, Lookout 167 km, Food 315 km); each map shows 3 group stop pins and 2
   friend pins; the route stays 378 km with stops 1 Geelong and 2 Bendigo.
5. Invite sheet keyboard: opening Invite left focus on the page body and Escape did not close
   the sheet. Fixed in `client/src/screens/InviteSheet.tsx`: the Close invite button gets focus
   on open, and Escape closes the sheet from the button or from the link textarea. After a
   rebuild, opening Invite focuses "Close invite"; Escape closes the sheet and returns to the
   378 km Drive plan. Focus falls to the page body after closing (not changed).

Checks: 97 Node tests pass, 0 fail; `npm run build` passes with service worker cache
`michi-shell-1b347a0082f7`; contrast gate 46 pairs, 0 failing AA.

## Extra test pass (17 Dec 2026, user command `n`)

Sheet keyboard handling on the 378 km Ballarat plan with stops Geelong and Bendigo (host tab).

1. Before the fix: opening Garage or Group (DOM click) left focus on the Account button, and
   Escape did not close the sheet. Source check: `AccountSheet` had no Escape handler either.
2. Account: opens focused on "Close account". Escape closes it and returns to the Drive plan,
   from the Close button and from the email field (typed "a").
3. Garage: opens focused on "Close garage". Escape closes it and returns to the Drive plan.
   Typing "toyota" in the search then pressing Escape clears the search, keeps the Garage
   sheet open and moves focus to "Close garage"; the next Escape closes it.
4. Group drive: opens focused on "Close group drive". Escape closes it and returns to the
   Drive plan. Pressing Escape in the Your name field keeps the sheet open (the name draft
   commits on blur) and moves focus to "Close group drive"; the next Escape closes it.
5. After each close, focus falls to the page body (not changed; same as the Invite sheet).
   Console: one 401 from `/api/auth/me`, the signed-out session check.

Checks: 97 Node tests pass, 0 fail; `npm run build` passes with service worker cache
`michi-shell-d7fe477ab15c`; contrast gate 46 pairs, 0 failing AA.

## Extra test pass (17 Dec 2026, user command `x`)

Stop picker keyboard handling on the 378 km Ballarat plan with stops Geelong and Bendigo
(host tab, 390 x 844).

1. Before the fix: clicking "Request a stop" in the Group sheet showed the pickbar and
   pickfoot, but focus fell to the page body and Escape left the picker open.
2. After the fix: the picker opens with focus on the pickbar "Cancel" button. Tab moves to
   "Lookout", then "Fuel station". Escape on "Fuel station" cancels the picker and returns to
   the Drive plan with stops 1 Geelong and 2 Bendigo.
3. A map tap in the upper half placed the stop point: "Lookout · 215 km along the route ·
   moved 6.0 km to the road", Send request enabled, 1 pick pin, focus on the canvas. Escape
   with focus on the page body closed the picker, sent no request and kept the drive plan.
   The Group sheet still showed "No stop requests yet." and 0 open cards.
4. Escape on the Group sheet still closes it. No console errors.

Checks: 97 Node tests pass, 0 fail; `npm run build` passes with service worker cache
`michi-shell-6311acf0f44d`; contrast gate 46 pairs, 0 failing AA.

## Extra test pass (17 Dec 2026, user command `a` again)

Group drive edge cases on the 378 km Ballarat plan with stops Geelong and Bendigo
(390 x 844, built app, tabs for host Driver and guests Ann, Bob and Cat).

1. Four-person vote: Cat requests a Lookout (304 km along, moved 4.8 km to the road).
   Host accepts: "1 accepted · 0 declined · 2 waiting". Ann declines: "1 accepted ·
   1 declined · 1 waiting" and no alert on Cat. Bob accepts: the request settles as
   accepted (2 accepted, 1 declined); Cat gets "Stop added to the route" with "1
   declined, 2 accepted"; every Group sheet shows "Lookout · Added to the route".
2. Closed tab (before the fix): Cat requests a Food stop; host accepts, Ann declines
   ("1 accepted · 1 declined · 1 waiting"), Bob closes his tab without voting. Bob stays
   "Live" on the other tabs for more than 40 s and the vote stays open (Cat gets no
   alert); a second closed tab took about a minute to drop. Cause: on the hosted preview
   the proxy keeps the event stream open after a tab closes; direct connections to the
   relay drop at once.
3. Closed tab (after the fix): in a fresh four-person room the same vote is set up;
   closing Ann's tab drops her from the host's member list in 592 ms and Cat gets "Stop
   added to the route" ("1 declined, 1 accepted") in 576 ms. History: "1 declined,
   1 accepted".
4. Relay restart (before the fix): after the relay is stopped and started again, hidden
   tabs stay on "Can't reach the group relay … Retrying…" with Request a stop disabled
   for good; `/api/health` shows only the visible host's room. The browser does not retry
   an EventSource that got an error page, and the hook had no retry of its own.
5. Relay restart (after the fix): stopping the relay shows the warning on the hidden
   Group sheet and moves the visible tab (Cat) to the Offline note, closing its Group
   sheet by design. After the relay starts again, the host chip is back at once, the
   visible tab leaves the offline state with the chip "Group drive, 3 in the drive" and
   the hidden Group sheet is Live again with 3 members and Request a stop enabled (within
   1.4 s of polling). Old requests are gone (rooms live in memory, as designed).
6. Host closes the plan with a live group: host sees the search screen, no group chip, no
   sheet and an empty hash; Ann sees Driver gone from the member list in 482 ms (members
   Ann and Cat, no Host badge). A new Ballarat drive and Invite makes a new room
   (`4gmumyu6gtzy`, not the old `0mcwde6effao`) with "Group drive, 1 in the drive".

Checks: 99 Node tests pass, 0 fail; `npm run build` passes with service worker cache
`michi-shell-e184a6451b07`; contrast gate 46 pairs, 0 failing AA.

## Extra test pass (17 Dec 2026, user command `d`)

Group drive while the route is edited (390 x 844, built app, 2 tabs: host Driver and
guest Guest in one room, Ballarat plan with stops Geelong and Bendigo, 378 km).

1. Before the fix: the host removes the Geelong stop. A 4 s watch on the guest's
   Group sheet logs Driver present and Live, then missing at 1.3 s (Driver left the
   room), then back at 2.3 s as "Waiting for their position" and Live again at 4.3 s.
   The host's chip goes "Group drive, 2 in the drive" → "1 in the drive" → "2 in the
   drive". Cause: group membership required a route result; removing a stop cleared
   it while replanning.
2. After the fix: the same watch logs one unchanged member list (Driver Live, Guest
   Live) for the whole 4 s; the host chip stays "Group drive, 2 in the drive"; the
   route becomes 269 km with stop Bendigo. Adding Geelong back puts it after Bendigo
   (427 km) and the group is still Live with 2 members; the host's Group sheet shows
   Live, 2 members, Request a stop enabled.

Checks: 99 Node tests pass, 0 fail; `npm run build` passes with service worker cache
`michi-shell-58cc89a6fbc5`; contrast gate 46 pairs, 0 failing AA.

## Extra test pass (17 Dec 2026, user command `i`)

A full group drive (16 people) and the next tab (390 x 844, built app, relay on port
3000; host tab plus 15 curl listeners on the relay's event stream = 16 members; a
17th listener gets HTTP 409 `group full`).

1. Before the fix (build `michi-shell-58cc89a6fbc5`, room `8y8wxjvg7xrz`): host chip
   "Group drive, 16 in the drive". The 17th tab (invite link) showed chip "Group drive,
   1 in the drive" after 6 s, and its Group sheet said "Can't reach the group relay" /
   "Live positions and stop votes need the Michi relay. Retrying…", with Request a stop
   disabled. It requested the event stream again at 2.5 s and would back off to 10 s.
2. After the fix (build `michi-shell-ab6d448a2135`, room `smj1bto7wwjf`): the 17th tab
   showed chip "Group drive, full" at 1.5 s. Group sheet: "This drive is full" / "This
   drive has as many people as it can hold. Michi tries again every 5 seconds. You join
   when someone leaves.", Request a stop disabled, 0 members. Network log: events at
   0.36 s, status at 1.01 s, events at 6.14 s, status at 6.29 s.
3. One curl listener left (POST leave; relay status: 15 members, full false). The waiting
   tab joined without a reload: warning gone, 16 members, Request a stop enabled, chip
   "Group drive, 16 in the drive"; relay status for its client: joined true, full false,
   members 16.

Checks: 100 Node tests pass, 0 fail (new relay test for the full room); `npm run build`
passes with service worker cache `michi-shell-ab6d448a2135`; contrast gate 46 pairs, 0
failing AA.

## Extra test pass (17 Dec 2026, user command `t`)

A member who leaves a group drive while a stop vote is open (390 x 844, built app,
relay on port 3000; host Driver plus guests Ann, Bob and Cat in room `1m6quc67vpls`,
Ballarat 113 km).

1. Bob requests a Lookout (75.9 km along the route, moved 4.1 km to the road). All four
   Group sheets show "0 accepted · 0 declined · 3 waiting".
2. Ann taps Decline: "0 accepted · 1 declined · 2 waiting".
3. Ann closes her tab. Member list becomes Driver, Bob, Cat. Before the fix, the card
   still showed "0 accepted · 1 declined · 2 waiting" (Ann's decline still counted).
   After the fix it shows "0 accepted · 0 declined · 2 waiting".
4. Driver taps Accept. Before the fix the vote stayed open ("1 accepted · 1 declined ·
   1 waiting"); Cat's decline then gave "2 declined, 1 accepted", a declined alert on
   Bob, and no stop. After the fix the request settles at once as accepted: history
   "Lookout · Added to the route" and "Bob · 0 declined, 1 accepted" on every open
   tab, Bob's alert "Stop added to the route" with "0 declined, 1 accepted", and Cat's
   card is gone without her voting. The host's drive sheet lists "Lookout · 75.9 km
   along · asked by Bob" with 1 group stop pin; the route stays 113 km.

Checks: 102 Node tests pass, 0 fail (new unit test for ignored votes of people not in
the drive, and new relay test 'a member who leaves no longer decides an open vote');
`npm run build` passes with service worker cache `michi-shell-ab6d448a2135`; contrast
gate 46 pairs, 0 failing AA.

## Extra test pass (17 Dec 2026, user command `x` again)

Two stop requests by the same person that settle before the first result popup is dismissed
(390 x 844, built app, relay on port 3000; 2-person room `bw1bk3zesk8t`: host Driver and
one guest on the Ballarat 113 km plan).

1. Before the fix (build `michi-shell-ab6d448a2135`): the guest asked for a Lookout (47.0 km
   along the route, moved 9.3 km to the road) and a Food stop (85.1 km along, moved 26.2 km
   to the road). The host accepted both in one step. History on the host and the guest
   showed both "Lookout · Added to the route" and "Food · Added to the route", but the
   guest got only one popup ("Stop added to the route", Lookout); after OK there was no
   second popup, so the Food result was lost.
2. After the fix (build `michi-shell-39b39f706887`, guest tab reloaded into the same room;
   the two old results were seeded as seen and did not pop up again): the guest asked for
   a Fuel station (68.8 km along) and a Stop (84.0 km along). The host declined the Fuel
   station and accepted the Stop in one step. The guest saw "Stop request declined" /
   "More people declined your Fuel station stop than accepted it, so it was dropped from
   the drive." / "1 declined, 0 accepted." with OK focused; OK showed "Stop added to the
   route" / "Your Stop stop is now on the route for everyone in the drive." / "0 declined,
   1 accepted." with OK focused; OK left no popup.
3. After both popups: history showed 4 rows (Stop accepted, Fuel station declined, Lookout
   accepted, Food accepted); the drive sheet "Stops from the group" listed Lookout 47.0
   km, Stop 84.0 km, Food 85.1 km with 3 group stop pins; the route stayed 113 km.

Checks: 103 Node tests pass, 0 fail (new unit test for two results settling together);
`npm run build` passes with service worker cache `michi-shell-39b39f706887`; contrast
gate 46 pairs, 0 failing AA.

## Extra test pass (17 Dec 2026, user command `r`)

Escape on a group result popup that sits over the stop picker (390 x 844, built app, relay
on port 3000; 2-person room `96ywvz83u6dm`: host Driver and one guest on the Ballarat
113 km plan).

1. Before the fix (build `michi-shell-39b39f706887`): the guest asked for a Lookout stop
   (39.6 km along, moved 24.6 km to the road). The guest then opened "Request a stop"
   again and placed a point (Lookout, 84.0 km along, moved 23.3 km to the road). The host
   accepted the first request. The guest saw "Stop added to the route" with OK focused
   over the picker. One Escape closed the popup and also cancelled the picker: the
   pickbar and the pickfoot were gone and the placed point was lost.
2. After the fix (build `michi-shell-aa0a12f7b841`): the guest asked for a Lookout stop
   (39.6 km along), opened the picker again and placed a point (84.0 km along, moved
   23.3 km to the road). The host accepted; the popup appeared over the picker with OK
   focused and the pickbar and pickfoot still shown. One Escape closed the popup only:
   the pickbar stayed, the hint stayed "Tap somewhere else to move it." and the pickfoot
   stayed "Lookout / 84.0 km along the route · moved 23.3 km to the road". Focus fell to
   the page body (accepted after closing a popup).
3. A map click with the picker still open moved the point (Lookout, 62.3 km along, moved
   10.0 km to the road). A second Escape cancelled the picker and returned to the Drive
   plan sheet.
4. OK path: with a new stop requested (68.8 km along) and the picker open with a point
   (84.0 km along), the host accepted. The guest saw the popup with OK focused; Enter on
   OK closed the popup and kept the picker, its hint and its point (84.0 km along, moved
   18.8 km to the road). Escape then cancelled the picker; the drive sheet "Stops from
   the group" listed Lookout 39.6 km and Lookout 68.8 km along with 2 group stop pins and
   the route stayed 113 km.

Checks: 103 Node tests pass, 0 fail (no new unit test: the key handling lives in the
React screen); `npm run build` passes with service worker cache
`michi-shell-aa0a12f7b841`; contrast gate 46 pairs, 0 failing AA.

## Extra test pass (17 Dec 2026, user command `j`)

Renamed member name, generic stop wording, and a rename/reconnect keeping its vote
(390 x 844, built app, relay on port 3000).

1. Before the fix (build `michi-shell-aa0a12f7b841`, 2-person room `p43a94czkqns`:
   host Driver and guest on the Ballarat 113 km plan): the guest asked for a Stop
   (type other) at 47.0 km along. The host saw "Stop | Guest asks to stop here · 47.0 km
   along". The guest renamed to Jo in the group sheet; the member list showed Jo, but
   the open card still said "Guest asks to stop here". The host accepted: the guest
   popup read "Your Stop stop is now on the route for everyone in the drive." ("0
   declined, 1 accepted."). History read "Stop · Added to the route | Guest · 0
   declined, 1 accepted" and the drive sheet row read "Stop | 47.0 km along · asked by
   Guest" with 1 pin and route 113 km.
2. Rename with an open vote (4 people: host, guest, third tab, fourth listening on the
   relay): the guest asked for a Lookout; the host accepted ("1 accepted · 0 declined ·
   2 waiting", "You accepted. Waiting for the others.") and renamed. The host kept the
   member place and the accept in that run. `joinEvents` points the member at the new
   stream before closing the old one, so the old stream's close cannot drop the member
   and prune their votes from open requests; a closed stream and POST /leave still drop
   the member at once. Node relay test 'a renamed member keeps their place and vote; a
   closed stream drops them at once' checks both cases.
3. After the fix (both tabs on build `michi-shell-bad83310cf52`, 2-person room
   `v3xl2v5t3d9q`): the guest asked for a Stop and renamed to Jo. The open card then read
   "Stop | Jo asks to stop here · 84.0 km along". The host accepted; the guest popup
   read "Stop added to the route" with "Your stop is now on the route for everyone in
   the drive." and "0 declined, 1 accepted.", OK focused. The guest asked for another
   Stop; the host declined; the popup read "Stop request declined" with "More people
   declined your stop than accepted it, so it was dropped from the drive." and "1
   declined, 0 accepted.". The host history rows read "Stop · Declined | Jo · 1
   declined, 0 accepted", "Stop · Added to the route | Jo · 0 declined, 1 accepted"
   and "Stop · Added to the route | Jo · 0 declined, 1 accepted"; the drive sheet row
   read "Stop | 47.0 km along · asked by Jo" with 1 pin and route 113 km.

Checks: 105 Node tests pass, 0 fail (new unit test for `stopPhrase` and `requesterName`,
new relay rename test); `npm run build` passes with service worker cache
`michi-shell-bad83310cf52`; contrast gate 46 pairs, 0 failing AA.

Fresh-eyes review of the `j` commit (same day): the 4-second stream-grace timer and its
`streamGraceMs` option were cut as not needed; the stream reorder stays, and a closed
stream drops the member at once. The relay rename test passes with the reorder alone
(105 tests). The relay was not re-checked in the browser after this cut.

## Extra test pass (17 Dec 2026, user command `e`)

A stop request refused because the drive has too many open requests (390 x 844, built
app, relay on port 3000).

1. Before the fix (build `michi-shell-bad83310cf52`, 1-person room `lbvayhc5dn4m`,
   Driver host on the Ballarat 113 km plan): 12 open requests were made with the host's
   client id (HTTP 200 each); the group sheet showed 12 open cards and "Request a stop"
   was enabled. The host picked Stop at 47.0 km along ("moved 9.3 km to the road") and
   pressed "Send request": the relay refused the 13th request (HTTP 409 `too many open
   requests`), and the picker said "The group relay could not take the request. Check
   the connection and try again."
2. After the fix (build `michi-shell-19a4e47f21dd`, 1-person room `wlxza99hvu3d`,
   Driver host; 12 open requests again): the picker showed "This drive has too many open
   stop requests. Wait for a vote to finish, then try again." and stayed open with Stop
   at 39.6 km along ("moved 24.6 km to the road"). A guest joined on the relay stream
   and declined one old request; the host popup read "Stop request declined" with "More
   people declined your stop than accepted it, so it was dropped from the drive."; after
   OK, "Send request" worked: the picker closed, the group sheet showed 12 open cards
   (11 old and the new one), and history read "Stop · Declined | Jo · 1 declined, 0
   accepted" (Jo is the host's remembered name).

Checks: 106 Node tests pass, 0 fail (new unit test for `requestRefusedText`); `npm run
build` passes with service worker cache `michi-shell-19a4e47f21dd`; contrast gate 46
pairs, 0 failing AA.

## Extra test pass (17 Dec 2026, user command `v`)

Keyboard focus in the two modal popups, `GroupAlert` and `FuelAlert` (390 x 844, built
app, relay on port 3000).

1. Before the fix (build `michi-shell-19a4e47f21dd`): 2-person room `wx9r6dila28s`,
   host Driver on the Ballarat 113 km plan with the Group drive sheet open, requested a
   Food stop; guest (Guest) accepted. The popup "Stop added to the route" / "Your Food
   stop is now on the route for everyone in the drive." opened with OK focused. Tab
   moved focus to the map canvas, then the search input, then a button behind the scrim;
   Shift+Tab also went behind the popup. Fuel popup: garage seeded with a test car (4 L
   tank, 10.0 L/100 km, about 40.0 km on a full tank); Ballarat plan showed "One tank is
   not enough" with body "Your 2020 Test Small holds 4 L and uses about 10.0 L/100 km, so
   a full tank goes about 40.0 km. The drive to Ballarat is 113 km and uses 11.3 L of
   Unleaded 91." and buttons "Not now" and "Plan the stops" (focused). Tab and Shift+Tab
   left focus on "Plan the stops" every time.
2. After the fix (build `michi-shell-0d33785e13d7`, room `dd6k8mtkuu4t`): the Group alert
   over the open Group drive sheet kept focus on OK through Tab, Tab, Shift+Tab,
   Shift+Tab and an 0.8 s wait; Escape closed the popup, the Group drive sheet stayed
   open and focus fell to the page body. The fuel popup: start on "Plan the stops", Tab →
   "Not now", Tab → "Plan the stops", Shift+Tab → "Not now", Shift+Tab → "Plan the
   stops"; after a 1.2 s wait focus stayed on "Plan the stops"; Escape closed the popup,
   the Drive plan sheet stayed open and focus fell to the page body.

Checks: 106 Node tests pass, 0 fail (no new Node test: the hook needs a DOM); `npm run
build` passes with service worker cache `michi-shell-0d33785e13d7`; contrast gate 46
pairs, 0 failing AA.

## Extra test pass (17 Dec 2026, user command `k`)

The fuel popup flows: failure with no station in reach, and planning fuel stops on the
Ballarat 113 km plan (390 x 844, built app, test car seeded in the garage).

1. Failure (build `michi-shell-0d33785e13d7`): E85 test car, 5 L tank, 10.0 L/100 km
   (about 50.0 km on a full tank). The popup read "One tank is not enough" with "Your
   2020 Test Flex holds 5 L and uses about 10.0 L/100 km, so a full tank goes about
   50.0 km. The drive to Ballarat is 113 km and uses 11.3 L of Ethanol 85." and "No
   station selling Ethanol 85 with a published price is within reach of the fuel left
   (about 50 km), so Michi cannot plan fuel stops for this drive."; the only button was
   "Close", focused. Escape closed it, the Drive plan stayed open (focus fell to the
   page body) and showed the same reason.
2. Before the fix (same build): Unleaded 91 test car, 5 L tank, 10.0 L/100 km. The popup
   said "Michi found 4 stations selling Unleaded 91 along the way, each within reach on
   the fuel left. It picks the cheapest option at each stop and tops up there." with
   "Plan the stops" focused. Enter accepted; the Drive plan listed 4 fuel stops:
   Burk Kingsville 8.4 km, "Put in 0.8 L for $1.50"; a station at 8.6 km, 601 m off
   route, "Put in 0.0 L for $0.03"; 7-Eleven Melton South 43.9 km, "Put in 3.5 L for
   $6.49"; mobil ballan westbound 77.9 km, "Put in 3.4 L for $6.77"; "Fuel bought on
   the way: $14.80."
3. After the fix (build `michi-shell-1b046b5ba2b0`): the popup said "Michi found 3
   stations selling Unleaded 91 along the way..."; Enter accepted; the Drive plan
   listed 3 fuel stops: Burk Kingsville 8.4 km, "Put in 0.8 L for $1.50"; 7-Eleven
   Melton South 43.9 km, "Put in 3.5 L for $6.53"; mobil ballan westbound 77.9 km,
   "Put in 3.4 L for $6.77"; "Fuel bought on the way: $14.80."

Checks: 107 Node tests pass, 0 fail (new stress test for the 0.0 L stop); `npm run
build` passes with service worker cache `michi-shell-1b046b5ba2b0`; contrast gate 46
pairs, 0 failing AA.

## Extra test pass (17 Dec 2026, user command `p`)

Saved places: "Add Home", cancelling it, and a later normal search (390 x 844, built app).

1. Before the fix (build `michi-shell-1b046b5ba2b0`, fresh storage): chips "Add Home" and
   "Add Work" with the hint. Clicking "Add Home" set the placeholder "Search for your
   home" but focus stayed on the chip. Escape on the chip did nothing; Escape in the
   search input cleared the search, yet the placeholder stayed "Search for your home".
   A normal search for Ballarat, then picking Ballarat, planned the 113 km drive and
   silently saved it: `michi.places.v1` had Ballarat as `home`; closing the plan showed
   the chip "Home" and no hint.
2. After the fix (build `michi-shell-a01d358141d5`, fresh storage): clicking "Add Home"
   focused the search input (`INPUT.searchbar__input`). Escape restored the placeholder
   "Where to?", focus fell to the page body, `michi.places.v1` stayed empty and the
   chips stayed "Add Home" / "Add Work" with the hint. A normal search for Ballarat
   planned the drive; `michi.places.v1` stayed empty and the chips stayed "Add Home" /
   "Add Work".
3. Adding Home for real: "Add Home" focused the input, typing Carlton and picking
   "Carlton" planned it ("Suburb, Victoria · 1.8 km from you"), saved it as `home`, and
   changed the chip to "Home" (hint gone). After a reload the chip was still "Home";
   tapping it planned Carlton.

Checks: 107 Node tests pass, 0 fail (no new Node test: the handlers live in the React
screen); `npm run build` passes with service worker cache `michi-shell-a01d358141d5`;
contrast gate 46 pairs, 0 failing AA.

## Extra test pass (17 Dec 2026, user command `q`)

Invite links for other travel modes and the public transport departure calendar
(390 x 844, built app, relay on port 3000).

1. Walk invite with stops (build `michi-shell-a01d358141d5`): planned Carlton with
   stops Fitzroy and Collingwood, switched to Walk (6.0 km, about 1 h 12 min), opened
   Invite. Payload `[4,"Carlton","t",144.96843,-37.80042,0,"suburb","sse40xiuivbd",
   "walk",[["Fitzroy",...],["Collingwood",...]]]`, link 310 characters. Cold open in a
   new tab: invited note, Walk chip on, stops 1 Fitzroy and 2 Collingwood, 6.0 km, about
   1 h 12 min, walk pace note.
2. Prefer back roads invite: closed the plan, planned Ballarat (113 km, about 1 h 10
   min, 102 km of freeway), turned "Prefer back roads" on (167 km, about 2 h 8 min, 2.4
   km of freeway). Payload avoid slot was 1. Cold open: invited note, "Prefer back
   roads" switch on, 167 km, about 2 h 8 min.
3. Public transport invite: switched Ballarat to Public transport (about 1 h 53 min,
   leaves now, train legs Sunbury and Ballarat). Payload activity `pt`. Cold open in a
   new tab: invited note, Public transport chip on, the same train itinerary.
4. Departure calendar, before the fix (build `michi-shell-a01d358141d5`): opened "Pick
   a date"; the dialog "Choose departure date" appeared (December 2026, Thu 17 Dec
   selected), but focus stayed outside it and Tab moved to the search input, Account,
   compass, Zoom in and Zoom out behind the sheet.
5. Departure calendar, after the fix (build `michi-shell-3813e751fc59`): opening "Pick a
   date" focused "Thu 17 Dec 2026" inside the dialog; Tab moved to Fri 18, Sat 19, Sun
   20 Dec and Shift+Tab moved back, all inside the dialog. Clicking "Next month" kept
   focus on it (January 2027); Tab moved to "Fri 1 Jan 2027". Escape closed the calendar
   and focused "Pick a date". Reopening focused the chosen day; picking "Fri 18 Dec
   2026" closed the calendar, focused "Pick a date", set the date to 18/12/2026 and
   replanned: "Leaves at 21:44 on Fri 18 Dec 2026...".

Checks: 107 Node tests pass, 0 fail (no new Node test: the calendar hook needs a DOM);
`npm run build` passes with service worker cache `michi-shell-3813e751fc59`; contrast
gate 46 pairs, 0 failing AA.

## Extra test pass (17 Dec 2026, user command `z`)

The member who asked for a stop leaves the group drive while the request is open
(390 x 844, built app, relay on port 3000, Ballarat 113 km plan).

1. Before the fix (build `michi-shell-3813e751fc59`, 3-person room: Driver host, Ann,
   Bob): Ann asked for a Lookout stop (69.2 km along the route, moved 13.6 km to the
   road). Host declined: "Lookout | Ann asks to stop here · 69.2 km along | 0 accepted ·
   1 declined · 1 waiting | You declined. Waiting for the others. | Change". Ann closed
   her plan and left the drive; the host member list became Driver and Bob, but the
   open card still read "Ann asks to stop here" with "0 accepted · 1 declined · 1
   waiting". The host clicked Change then Accept: the request settled as accepted,
   history read "Lookout · Added to the route | Ann · 0 declined, 1 accepted", and the
   drive sheet listed "Lookout | 69.2 km along · asked by Ann".
2. After the fix: the same steps left 0 open vote cards and 0 decided rows on the
   host's Group sheet, with members Driver and Bob and no stop added.
3. Bob (still in the drive) asked for a Food stop (69.0 km along, moved 11.2 km to the
   road); the host card read "Food | Bob asks to stop here · 69.0 km along | 0 accepted ·
   0 declined · 1 waiting". The host accepted: history read "Food · Added to the route |
   Bob · 0 declined, 1 accepted"; Bob got "Stop added to the route" / "Your Food stop
   is now on the route for everyone in the drive." / "0 declined, 1 accepted." with OK
   focused, and OK closed the popup. The host's drive sheet listed "Food | 69.0 km along
   · asked by Bob". No page errors.

Checks: 108 Node tests pass, 0 fail (new relay test 'an open request goes when the
member who asked leaves the drive'); `npm run build` passes with service worker cache
`michi-shell-3813e751fc59` (no client code changed); contrast gate 46 pairs, 0 failing AA.

## Extra test pass (17 Dec 2026, user command `g` again)

Keyboard handling on the Drive plan sheet (390 x 844, built app):

1. Before the fix (build `michi-shell-3813e751fc59`): picked Ballarat from a fresh page
   (113 km plan open). Focus fell to the page body (`BODY`), and Escape left the Drive
   plan open (1 sheet). On Public transport the departure calendar still worked: focus
   on "Thu 17 Dec 2026", Escape closed only the calendar and kept the plan.
2. After the fix (build `michi-shell-2eca50c0c3e9`): opening Ballarat focused "Close drive
   plan"; Tab went to the first travel-mode chip ("Car") and Shift+Tab back to "Close
   drive plan". Escape closed the plan: 0 drive sheets, placeholder "Where to?", both
   chips shown.
3. On Public transport, "Pick a date" focused "Thu 17 Dec 2026" inside the calendar;
   Escape closed only the calendar and focused "Pick a date" with the plan still open;
   the next Escape closed the plan (0 sheets, "Where to?").
4. No-route sheet: Ballarat with stop Port Campbell on Public transport showed "No public
   transport route" with focus on "Close drive plan". Opening "Pick a date" focused
   "Thu 17 Dec 2026"; Escape closed only the calendar (plan stayed, focus back on "Pick
   a date"); the next Escape closed the plan (0 sheets, "Where to?").

Checks: 108 Node tests pass, 0 fail (no new Node test: the handlers live in the React
screens); `npm run build` passes with service worker cache `michi-shell-2eca50c0c3e9`;
contrast gate 46 pairs, 0 failing AA.

## Extra test pass (18 Dec 2026, user command `h`)

Changing destination in a live group drive (390 x 844, built app):

1. Before the fix (build `michi-shell-2eca50c0c3e9`): fresh storage; host picked Ballarat
   (113 km) and opened Invite; guest opened the link (invited note, Ballarat 113 km,
   group chip 2). Host closed Invite and searched Geelong from the search bar while the
   Drive plan stayed open; picking Geelong showed Geelong 73.4 km, still with group chip
   2 and the same room code. Guest stayed on Ballarat 113 km with group chip 2.
2. After the fix (build `michi-shell-27c1d7861cc9`): same steps. Host on Geelong 73.4 km
   had no group chip (first buttons: Close drive plan, Car, Mountain bike, Road bike).
   Guest stayed on Ballarat 113 km and the group chip dropped from 2 to 1. Guest's Group
   sheet listed only Driver (YOU): "No stop requests yet." and no host row. Host opened
   Invite again on Geelong: the link carried a different room code.

Checks: 108 Node tests pass, 0 fail (no new Node test: the handler is in a React screen);
`npm run build` passes with service worker cache `michi-shell-27c1d7861cc9`; contrast gate
46 pairs, 0 failing AA.

## Extra test pass (18 Dec 2026, user command `i`)

Pasting an invite link while the stop picker is open in a group drive (390 x 844, built app):

1. Before the fix (build `michi-shell-27c1d7861cc9`): host Driver on the Ballarat 113 km
   drive, guest joined (group chip 2). Host opened Group drive and Request a stop, tapped
   the map (Lookout, 70.1 km along, moved 18.7 km to the road). A link to another Geelong
   group drive was pasted with `location.hash` (same-document hash change; tab stayed
   alive). The host switched room (old guest chip 1, new Geelong host chip 2 after closing
   Invite), but the Drive plan was gone (0 sheets) and the picker stayed: pickbar "Request
   a stop", pickfoot "Lookout | 26.0 km along the route · moved 53.6 km to the road" with
   Cancel and Send request.
2. After the fix (build `michi-shell-217e7e9892ed`): same steps. The host showed 1 sheet
   "Drive plan", title "Geelong", summary "73.4 km", the invited note, group chip "Group
   drive, 2 in the drive", focus on "Close drive plan", and no pickbar or pickfoot. The old
   guest stayed on Ballarat 113 km with chip 1; the new Geelong host showed 2.

Checks: 108 Node tests pass, 0 fail (no new Node test: the handler is in a React screen);
`npm run build` passes with service worker cache `michi-shell-217e7e9892ed`; contrast gate
46 pairs, 0 failing AA.

## Extra test pass (18 Dec 2026, user command `j` again)

Typed departure date and time fields on the Public transport plan (390 x 844, built app,
Ballarat, fresh storage):

1. Before the fix (build `michi-shell-217e7e9892ed`): initial fields 18/12/2026 and 13:36,
   "Leaves now at 13:36", about 1 h 52 min / arrive 15:28. Typing time "9:30" reformatted
   to "09:30" and planned "Leaves at 09:30 on Fri 18 Dec 2026", about 1 h 50 min / arrive
   11:20, with a Now button. Typing "24:00" set `aria-invalid`, showed "Use day/month/year
   and 24-hour time, like 19/12/2026 and 14:30.", kept the 09:30 plan, and blur reset it
   to 09:30 and cleared the hint. Typing date "31/02/2027" set `aria-invalid` and the
   hint, kept the plan, and blur reset it to 18/12/2026. Typing date "1/1/2027" and time
   "9:05" reformatted to 01/01/2027 and 09:05, "Leaves at 09:05 on Fri 1 Jan 2027", about
   2 h 3 min / arrive 11:08. Typing 15/03/2027 planned "Leaves at 09:05 on Mon 15 Mar
   2027" and showed "The saved timetable covers 9 Dec 2026 to 14 Mar 2027. Today is
   outside that window, so check times before you travel." Today (18 Dec 2026) was inside
   the window; only the chosen date was outside.
2. After the fix (build `michi-shell-f9a4ee02252a`): fresh page, Ballarat, Public
   transport, typed 15/03/2027. The date field showed 15/03/2027 with no invalid mark, the
   summary showed about 1 h 50 min / arrive 15:28, "Leaves at 13:38 on Mon 15 Mar 2027",
   and the note read "The saved timetable covers 9 Dec 2026 to 14 Mar 2027. This date is
   outside that window, so check times before you travel."

Checks: 108 Node tests pass, 0 fail (the existing out-of-window transit test now checks
"This date is outside that window"); `npm run build` passes with service worker cache
`michi-shell-f9a4ee02252a`; contrast gate 46 pairs, 0 failing AA.

## Extra test pass (18 Dec 2026, user command `s`)

Pasting an invite link while the search bar is in use (390 x 844, built app, v1 Ballarat
113 km invite link pasted with a same-document hash change):

1. Before the fix (build `michi-shell-f9a4ee02252a`): fresh storage; clicked "Add Home"
   (placeholder "Search for your home"), typed "Bal" (7 results). After the paste the
   Drive plan opened (Ballarat, 113 km) but 7 results stayed over it (results count 7,
   body began "7 RESULTS ..."), placeholder still "Search for your home", focus on
   "Close drive plan". In a fresh page, "Add Home" with no query then paste opened
   Ballarat 113 km with placeholder "Search for your home"; Close drive plan left 0
   sheets, placeholder "Search for your home", chips "Add Home" / "Add Work".
2. After the fix (build `michi-shell-1c839c6100b0`): same typed-query steps: Drive plan
   Ballarat 113 km, invited note, results count 0, placeholder "Where to?", focus on
   "Close drive plan". Empty "Add Home" then paste: Ballarat 113 km, placeholder "Where
   to?"; Close drive plan: 0 sheets, placeholder "Where to?", chips "Add Home" / "Add
   Work". A normal search for Carlton planned the drive and `michi.places.v1` stayed null.

Checks: 108 Node tests pass, 0 fail (no new Node test: handlers are in a React screen);
`npm run build` passes with service worker cache `michi-shell-1c839c6100b0`; contrast gate
46 pairs, 0 failing AA.

## Extra test pass (18 Dec 2026, user command `r`)

Switching the active car in Garage with the fuel popup (390 x 844, built app, 113 km
Ballarat drive, seeded cars: Small 5 L tank / 8.0 L/100 km / Unleaded 91, Big 60 L tank;
Small active first):

1. Before the fix (build `michi-shell-1c839c6100b0`): popup "One tank is not enough"
   (range about 62.5 km; drive uses 9.1 L). Clicked "Not now" (popup 0, Drive warning
   with "Show the fuel stop plan"). Switched to Big in Garage and closed it: "One full
   tank covers this drive, arriving with about 50.9 L", 0 stops. Switched back to Small
   and closed Garage: 0 popups, Drive warning with "Plan the fuel stops", 0 stops.
2. After the fix (build `michi-shell-88642f57fe4c`): switched to Big in Garage (0
   popups) and closed it (full-tank note, 50.9 L, "Invite friends to this drive").
   Switched to Small in Garage: popup "One tank is not enough" opened over the open
   Garage sheet. "Not now" returned to Garage; closing Garage showed the Drive warning
   and 0 stops. On another pass, "Plan the stops" over Garage closed it to the Drive
   plan with 1 fuel stop and "Invite friends to this drive"; switching to Big showed the
   full-tank note and 0 stops; switching back to Small in Garage opened the popup again
   and "Plan the stops" showed 1 stop.

Checks: 108 Node tests pass, 0 fail (no new Node test: React state); `npm run build`
passes with service worker cache `michi-shell-88642f57fe4c`; contrast gate 46 pairs,
0 failing AA.

## Extra test pass (18 Dec 2026, user command `e` again)

A group result popup that opens over the fuel popup (390 x 844, built app, 113 km
Ballarat drive, 3 people: Driver host, Ann, Bob; Small 5 L tank car active):

1. Host planned Ballarat, dismissed the fuel popup with "Not now", opened Invite for the
   room link and closed it. Ann and Bob joined the link, dismissed their own fuel popup,
   and renamed in the Group sheet. Host opened Group drive, requested a Lookout stop
   (75.9 km along) and sent it; the card showed "0 accepted · 0 declined · 2 waiting".
2. Host closed Group drive, opened Garage, clicked Use on Big then Use on Small: the fuel
   popup "One tank is not enough" opened over the open Garage sheet. Ann accepted the
   stop; the host then had 2 alertdialogs: "One tank is not enough" and "Stop added to
   the route" (focus on OK).
3. Before the fix (build `michi-shell-88642f57fe4c`): one Escape left 0 alertdialogs and
   focus on BODY, with the Garage sheet still open.
4. After the fix (build `michi-shell-b48cda4fcc1c`): one Escape closed only "Stop added
   to the route"; the fuel popup stayed open with focus on "Not now". Tab moved to
   "Plan the stops". A second Escape closed the fuel popup and returned to the open
   Garage sheet.

Checks: 108 Node tests pass, 0 fail (no new Node test: needs a DOM); `npm run build`
passes with service worker cache `michi-shell-b48cda4fcc1c`; contrast gate 46 pairs,
0 failing AA.

## Extra test pass (18 Dec 2026, user command `b`)

Search results over the Account sheet (390 x 844, built app):

1. Before the fix (build `michi-shell-b48cda4fcc1c`): typed "Ball" and got 7 results
   (Ballan, Ballark Track, Ballarat East, Ballarat, Ballarat North, Ballarat Central,
   Ballarat - Skipton Rail Trail). Clicked the Account button: the Account sheet opened,
   but `section.results` stayed open. The results box (top 256, bottom 796) covered the
   form; `elementFromPoint` at the email field and at "Create account" returned the
   results section, not the sheet.
2. After the fix (build `michi-shell-47c96bb38cc0`): repeated the steps on a clean
   cache. Results count 0, the search input was empty, focus was on "Close account",
   and the email field and Create account button were top-most. Typed name "Bella" and
   email "bella@example.com" into the form. Escape closed Account; the input showed
   "Where to?" with no results.
3. Keyboard: typed "Bal", Tab moved to the Account button, Enter opened Account with
   no results and focus on "Close account".
4. Armed "Add Home", typed "Ball" (placeholder "Search for your home"), clicked Account:
   results closed, and after Escape the placeholder was "Where to?" with no results.
   Then searched Ballarat, opened the 113 km plan and closed it: the chips still showed
   "Add Home" and "Add Work", and `michi.places.v1` was null (Home not saved).

Checks: 108 Node tests pass, 0 fail (no new Node test: React state); `npm run build`
passes with service worker cache `michi-shell-47c96bb38cc0`; contrast gate 46 pairs,
0 failing AA. No page errors in this pass.

## Extra test pass (18 Dec 2026, user command `s` again)

Saved places and other shared browser storage with two tabs open (390 x 844, built app):

1. Before the fix (build `michi-shell-47c96bb38cc0`): fresh storage. Tab 2 opened first and
   showed "Add Home" / "Add Work" with the hint "No saved places yet". Tab 1 clicked
   "Add Home", searched "Richmond", picked the Richmond suburb (plan opened) and closed the
   plan: tab 1 showed "Home" / "Add Work". Tab 2 still showed "Add Home" / "Add Work" and
   the hint. Tab 2 clicked "Add Work", searched "Geelong", picked Geelong and closed the
   plan: `michi.places.v1` became `{ home: null, work: Geelong }`, so Home was lost. Tab 1
   after a reload showed "Add Home" / "Work".
2. After the fix (build `michi-shell-93960d341ccf`): same steps. When tab 1 saved Home,
   tab 2 changed to "Home" / "Add Work" and the hint went away. Tab 2 then saved Work:
   `michi.places.v1` held both Home (Richmond) and Work (Geelong); tab 1 after a reload
   showed "Home" and "Work".
3. Garage and theme: tab 2 opened Garage (0 cars) while tab 1 wrote two cars (Big 60 L
   active, Small 5 L) to `michi.garage.v1` and set `michi.theme` to dark. Tab 2 showed both
   cars (big row "2021 Test Big" with Active, "2020 Test Small") without reopening, and its
   page theme became dark.
4. Fuel popup with another tab's car change: tab 2 planned Ballarat (113 km) with Big active
   and closed Garage: "One full tank covers this drive, arriving with about 50.9 L", 0
   popups. Tab 1 changed the active car to Small in storage: tab 2 opened "One tank is not
   enough" (1 alertdialog). "Not now" left the plan on "2020 Test Small" with the warning.
   Tab 1 set Big active again: tab 2 showed the full-tank note and 0 popups.

Checks: 108 Node tests pass, 0 fail (no new Node test: React state); `npm run build` passes
with service worker cache `michi-shell-93960d341ccf`; contrast gate 46 pairs, 0 failing AA.

## Extra test pass (18 Dec 2026, user command `p` again)

The group name shared by two tabs in one live drive (390 x 844, built app, relay on port
3000):

1. Before the fix (build `michi-shell-93960d341ccf`): tab A searched Ballarat, opened the
   113 km Drive plan and Invite friends (host, saved name "Driver"). Tab B opened the
   invite link and joined the room (2 in the drive). Tab B opened Group drive and renamed
   to "Alex" (Enter): `michi-group-name` became "Alex"; tab B's sheet showed "Alex"
   and its members were "Driver Host", "Alex You". Tab A opened Group drive: "Your name"
   still showed "Driver" and its own member was "Driver You Host" (the relay still had
   tab A as Driver).
2. After the fix (build `michi-shell-cdafe855ae59`): same steps, with tab A's Group
   drive sheet open while tab B renamed. Tab B's rename to "Alex" changed tab A's
   "Your name" field to "Alex" without closing the sheet, and tab A's member list became
   "Alex You Host", "Alex"; tab B's list became "Alex Host", "Alex You"; storage and
   both inputs held "Alex".
3. The other direction: tab A renamed to "Sam". Tab B's open sheet input changed to
   "Sam" and its list became "Sam Host", "Sam You"; storage held "Sam".

Checks: 108 Node tests pass, 0 fail (no new Node test: React state); `npm run build` passes
with service worker cache `michi-shell-cdafe855ae59`; contrast gate 46 pairs, 0 failing AA.

## Extra test pass (20 Dec 2026, user command `d` again)

Back from a pasted invite link (390 x 844, built app, relay on port 3000; preview host
renamed after the VM restore):

1. Before the fix (build `michi-shell-cdafe855ae59`): fresh storage; tab A (host Driver)
   searched Ballarat, opened the Drive plan and Invite friends (link with room code),
   then closed Invite with Escape (chip 1). Tab B opened the plain app URL and pasted the
   link as a same-document hash change into `location.hash`: invited Ballarat Drive plan,
   "You were invited to this drive.", chip 2. After `history.back()` the address bar had
   no hash, but the invited Drive plan, the invited note and chip 2 stayed open; the
   host's Group drive sheet listed "Driver You Host" and "Driver", both Live.
2. After the fix (build `michi-shell-8ed27d29e00c`): same steps. After Back: 0 sheets, no
   invited note, placeholder "Where to?", the home screen ("Add Home" / "Add Work"), and
   the host chip dropped to 1 with only "Driver You Host" in the Group drive sheet.
   `history.forward()` reopened the invited Ballarat drive (invited note, chip 2) and the
   host chip returned to 2 with two members ("Driver You Host", "Driver").
3. Two pasted invites: tab A closed the Ballarat plan, searched Geelong and opened Invite
   friends (new room code); tab B pasted the Geelong link (title Geelong, chip 2, host
   chip 2). Back opened the invited Ballarat drive (chip 1) and the Geelong host chip
   dropped to 1. Close drive plan on the invited Ballarat drive cleared the hash, closed
   the sheet and left the home screen.

Checks: 108 Node tests pass, 0 fail (no new Node test: React state); `npm run build` passes
with service worker cache `michi-shell-8ed27d29e00c`; contrast gate 46 pairs, 0 failing AA.

## Extra test pass (20 Dec 2026, host leaves and reopens the invite link)

The host leaves a live group drive and reopens the same invite link (390 x 844, built
app, relay on port 3000):

1. Before the fix (build `michi-shell-8ed27d29e00c`): fresh storage; host searched
   Ballarat, opened the Drive plan and Invite friends (link with room code), closed
   Invite with Escape. Guest tab opened the plain URL, pasted the link as a
   same-document hash change and joined. Host Group drive rows: "Driver You Host",
   "Driver"; guest rows: "Driver Host", "Driver You" (chip 2 on both). Host clicked
   Close drive plan (0 sheets), guest dropped to chip 1 with "Driver You". Host pasted
   the same link in the same tab: invited Ballarat drive, chip 2, host rows "Driver",
   "Driver You"; guest rows "Driver You", "Driver". No Host badge anywhere.
2. After the fix (build `michi-shell-c08e91c940ac`): same steps. Same-tab reopen: host
   rows "Driver", "Driver You Host"; guest rows "Driver You", "Driver Host".
3. A new tab of the same browser opened the link while the host was away: that tab
   showed "Driver You Host" and the guest showed "Driver You", "Driver Host".
4. After the guest and that tab closed their plans (room empty), the same link made a
   fresh room and the tab showed "Driver You Host" (chip 1).

Checks: 110 Node tests pass, 0 fail (2 new relay tests); `npm run build` passes with
service worker cache `michi-shell-c08e91c940ac`; contrast gate 46 pairs, 0 failing AA.

## Extra test pass (20 Dec 2026, user command `t` again)

An account change in one tab with a second tab open (390 x 844, built app, relay on
port 3000; account tess7269@example.com, name Tess):

1. Before the fix (build `michi-shell-c08e91c940ac`): tab B signed out; tab A still
   showed "Account: Tess", the Account sheet with "Tess" and Sign out, and Save name
   with "Tess X" returned "not signed in". Tab B renamed the account to "Tess Two":
   tab B showed "Account: Tess Two" and `michi-group-name` was "Tess Two", while tab A
   still showed "Account: Tess" and "Tess" in its open sheet. A tab C opened while
   signed out, then tab A signed in as "Tess Two": tab C stayed on "Account" with
   "Create account".
2. After the fix (build `michi-shell-ad73346cc2b5`): fresh storage; tab A and tab B both
   loaded signed in as "Tess Two". Tab B renamed to "Tess Three": tab B showed "Tess
   Three" and tab A's open Account sheet changed live to button "Account: Tess Three",
   head "Tess Three", name field "Tess Three".
3. Tab B signed out: tab B and tab A both showed button "Account" and the signed-out
   form ("Create account", no Sign out); tab A's open sheet switched without a reload.
4. Tab B signed in again: tab A's open sheet changed live to "Account: Tess Three" with
   head "Tess Three" and Sign out.
5. Fresh-eyes review of the fix (same day): the first version wrote a timestamp to
   `michi-account-sync` and had other tabs call `/api/auth/me` again, telling a signed-out
   reply from a network error by the relay's error text. That was cut: the key now holds
   the shared account (`{"user": ...}` or `{"user": null}`), other tabs read it from the
   storage event, and a network error cannot sign a tab out. `AccountSheet.tsx` was also
   fixed so an open "Name in group drives" field follows a rename from another tab
   without clearing "Name saved." in the tab that saved. On build
   `michi-shell-c0956dfed453`: tab A's Account sheet open signed out; tab B signed in as
   Tess Four and tab A changed to "Account: Tess Four" with head and name field "Tess
   Four"; tab B renamed to Tess Five and tab A's open sheet showed "Tess Five" in the
   header and the name field while tab B kept "Name saved."; tab B signed out and tab A's
   open sheet became the signed-out form ("Create account", button "Account") with
   `michi-account-sync` = `{"user":null}`.

Checks: 111 Node tests pass, 0 fail (new test: the shared account value is written and
read back safely); `npm run build` passes with service worker cache
`michi-shell-c0956dfed453`; contrast gate 46 pairs, 0 failing AA.

## Account sync check (20 Dec 2026)

Garage, Home and Work sync for a signed-in account (390 x 844, built app, relay on
port 3000 with the current build):

1. Fresh browser, signed out: added Home (Ballarat, 113 km plan), Work (Geelong) and car
   Daily (2025 Toyota Corolla Cross, 50 L) through the UI. `michi.garage.v1` and
   `michi.places.v1` held them; garage footnote read "saved in this browser only".
2. Registered account Sync One (`sync7269a@example.com`): the first sync merged the local
   data into the account. `GET /api/auth/sync` returned the car and both places;
   `michi-sync-owner` was the new id and `michi-sync-dirty` was false for both sections.
   The Account sheet caption and Garage footnote both said the data is synced.
3. Added a second car, Ute (2026 Toyota HILUX, 80 L), while signed in: the server garage
   had both cars with Daily still active, and the local dirty flag cleared.
4. Cleared `localStorage` and `sessionStorage` while the signed-in cookie remained, then
   reloaded: the sync pulled Daily back and the chips showed Home and Work.
5. Signed out, cleared storage and reloaded: signed out with "Add Home"/"Add Work" and
   no garage. Signed in as Sync One from the Account sheet: both cars and both places came
   back, chips Home and Work, owner set, dirty false.
6. Registered a second account Sync Two on the same browser without clearing storage:
   its server sync stayed `{garage:null, places:null}`, local garage/places were empty,
   chips were "Add Home"/"Add Work", and Sync One's data was not uploaded. Signing out and
   signing back in as Sync One restored Daily, Ute, Home and Work.
7. With Sync One signed in, set the browser context offline, added car Offline (Mazda,
   45 L): local garage had 3 cars and `michi-sync-dirty` garage was true. Back online, the
   dirty flag cleared and the server garage had all 3 cars within 1 s.
8. API checks in `client/tests/account.test.ts`: signed-out 401; partial updates keep the
   other section; another account is isolated; malformed garages/places/too many cars are
   refused 400 and leave the stored copy unchanged; clearing the garage stores an empty
   garage; logout ends access; the copy survives a relay restart. Merge cases are in
   `client/tests/sync.test.ts`.

Checks: 119 Node tests pass, 0 fail (8 new); `npm run build` passes with service worker
cache `michi-shell-daa81d5b568e`; contrast gate 46 pairs, 0 failing AA.

## Extra test pass (20 Dec 2026, user command `z` again)

Garage limit and account sync at 50 cars (390 x 844, built app, relay on port 3000):

1. Reproduced on build `michi-shell-daa81d5b568e`: account Limit Test had 50 cars on the
   server (ids `limit-car-0` to `limit-car-49`). Opened Ballarat and Garage (50 rows),
   searched Corolla, added nickname "Overflow" with tank 50: local garage had 51 cars,
   `PUT /api/auth/sync` returned 400, no error showed, `michi-sync-dirty` garage was true,
   and the server garage still had 50 cars.
2. After the fix (build `michi-shell-a57ba9104fa3`): the same 51-car local copy opened in
   Garage showed 51 rows and the note "Your garage is full (limit 50 cars). Remove a car
   before adding another." Remove on Overflow synced 50 cars (PUT 200, dirty false, server
   50).
3. At 50 cars, searched Corolla, chose the first result, tank 50, nickname "Extra", pressed
   Add to garage: the same message showed in the add-car form, the form stayed open, local
   and server stayed at 50 cars and no sync PUT was sent.
4. Back, Remove on the last row left 49 cars and synced; searching Hilux, tank 60,
   nickname "Fiftieth" added and synced 50 cars to the server (local and server last car
   "Fiftieth", dirty false).
5. Edges checked with no problem in this pass: pasting the Ballarat invite link while
   Account was open opened Drive plan (invited note, focus "Close drive plan", Account
   closed); doing the same with Garage open closed Garage and opened the invited plan;
   opening `?v=z_oauth&michi_auth=ok#drive=...` while signed in opened Account with "Signed
   in as Sync One." and closing it showed the invited Ballarat plan with group chip 1;
   joining the invite room as Guest then signing in from the Account sheet changed the
   member to "Sync One You" and the saved name to "Sync One"; in Garage, tank 4.9, 400.1
   and empty showed the tank error, and 1e2 was accepted as 100 L.

Checks: 120 Node tests pass, 0 fail (new test: the garage limit matches account sync and
blocks adding past it); `npm run build` passes with service worker cache
`michi-shell-a57ba9104fa3`; contrast gate 46 pairs, 0 failing AA.

## Account sync race and retry check (20 Dec 2026)

The built app was loaded in the cloud browser with its app and relay requests routed to the
local relay on port 3000; slow replies were held after the relay snapshot was read.

1. Before the fix (build `michi-shell-a57ba9104fa3`): local copy of Race B (LocalB,
   Work Geelong), signed out, then signed in as Race A while the GET `/api/auth/sync` reply
   was held. Garage showed LocalB under "Account: Race A"; pressing Remove sent a PUT while
   A's GET was still pending.
2. After the fix (build `michi-shell-bb0fa9fc3e67`), slow sign-in as Race A over Race B:
   chips showed "Loading Home and Work from your account…" with no chip buttons; Garage showed
   "Loading your garage from your account…" with 0 rows, 0 inputs and 0 Remove buttons; only a
   GET was sent. After load: chips Home/Add Work, local and server garage RemoteA, Home
   Ballarat, work null, owner Race A, dirty false.
3. Slow `/api/auth/me` returning Race A after signing in Race B: while waiting, chips showed
   "Checking your account…"; B sign-in loaded LocalB and Work Geelong; the held `/me` reply for
   Race A arrived 1.7 s later and was ignored (Account still Race B, B copy unchanged, A server
   copy still RemoteA and Ballarat).
4. Reload with Race A's cookie, local StaleA (owner A) and `/api/auth/me` held 4.5 s: chips and
   Garage showed "Checking your account…" with no rows or inputs; local stayed StaleA while
   checking; after `/me` and sync GET, local and Garage showed RemoteA, Home Ballarat, dirty
   false, and the server stayed RemoteA/Ballarat (no PUT).
5. Slow sign-in Race B after another device added RemoteB: Garage showed loading only; after
   load local and server had LocalB and RemoteB and dirty was false.
6. Held refresh pull for Race B: the GET snapshot was taken, then a new car DuringPull was
   added while the reply was held. No PUT was sent before the delayed reply; then two PUTs
   sent the 3-car garage and local, Garage and server ended with LocalB, RemoteB, DuringPull,
   dirty false.
7. Expired session (cookies cleared): offline/online event triggered GET `/api/auth/sync` 401;
   the browser signed out to "Account", kept local cars and owner B, and made no further sync
   request in 11.9 s. Signing in again and removing a car with cookies cleared sent one PUT 401,
   signed out, kept local cars and dirty garage true, and made no further request in 11.5 s.
   Opening Account after expiry showed "Your session ended. Sign in again to sync your garage
   and saved places."
8. First sign-in with 30 server cars (ServerC0–29) and 30 local cars (LocalC0–29): Garage
   showed 60 cars with "Your garage has 60 cars, over the 50-car limit. Remove at least 10
   cars so it can sync with your account.", no PUT was sent. Removing 10 cars (to 50) sent one
   PUT with 50 cars; server and local had 50, dirty false, and the note changed to the normal
   full-garage message.
9. First sync GET answered 400: Account stayed Race A, chips and Garage showed "Could not load
   your garage and saved places from your account. Open Account to sign out, or reload to try
   again.", Garage had no rows or inputs, and only one GET was sent in 11 s.

Checks: 123 Node tests pass, 0 fail (new: retryable status and reply flags, pending account
copy helper, over-limit helper and 30+30 merge); `npm run build` passes with service worker
cache `michi-shell-bb0fa9fc3e67`; contrast gate 46 pairs, 0 failing AA.

## Same-account dirty garage merge and sync refactor check (20 Dec 2026)

The built app (build `michi-shell-0077c65bbdaa`) ran in the cloud browser with app and relay
requests routed to the local relay on port 3000; a second device was a direct PUT to the relay
with a separate session for the same account.

1. Race A had BaseA and RemoveA with active BaseA; after sign-in the garage base key held both
   cars, dirty false. Went offline, opened Garage and pressed Remove on RemoveA: local had
   BaseA only, dirty garage true, no PUT was sent. A direct relay PUT added RemoteAdd (server
   BaseA, RemoveA, RemoteAdd). Back online: one GET 200 and one PUT 200 sent BaseA+RemoteAdd
   active BaseA; Garage, local base and server ended BaseA+RemoteAdd, dirty false, RemoveA gone.
2. After the refactor, slow sign-in as Race A while Race B's local copy (LocalB, owner B) was
   present and the sync GET was held 1.6 s: Account Race A, Garage "Loading your garage from
   your account…", 0 rows, 0 inputs; only one GET was sent, no PUT. After load, Garage showed
   BaseA and RemoteAdd, no LocalB, owner A, base BaseA+RemoteAdd, dirty false; Race B's server
   still had LocalB.
3. Session expiry: cleared cookies and fired offline/online; one GET 401 in 11 s, signed out
   to "Account", Account notice "Your session ended. Sign in again to sync your garage and
   saved places."
4. First load 400: Account stayed Race A, chips showed "Could not load your garage and saved
   places from your account. Open Account to sign out, or reload to try again.", one GET 400 in
   11 s, no retry.

Checks: 133 Node tests pass, 0 fail (new: 9 direct `syncEngine` tests for gates, account
switch races, pull/push order, retries, session expiry, retry cancellation and the garage
limit; same-account garage conflict and base storage tests); `npm run build` passes with
service worker cache `michi-shell-0077c65bbdaa`; contrast gate 46 pairs, 0 failing AA.

## Extra test pass (20 Dec 2026, user command `i` again)

Dirty Home/Work conflict with a change from another device (390 x 844, built app, relay on
port 3000, requests routed to the local relay):

1. Before the fix (build `michi-shell-0077c65bbdaa`): Race A had Home Ballarat and Work
   null, garage RemoteA. Signed in and base places held Home Ballarat. Went offline and used
   Add Work to pick Geelong: local places were Ballarat/Geelong, dirty places true, 0 PUT.
   A direct relay PUT from a second session set Home Bendigo (work null). Back online: one
   GET 200 and one PUT 200 carried Ballarat/Geelong; local and server ended Home Ballarat,
   Work Geelong, so Bendigo was deleted.
2. After the fix (build `michi-shell-849b6aefd3c4`): fresh storage and cache; baseline Home
   Ballarat, work null, places base Home Ballarat. Same offline Add Work Geelong (dirty
   places true, 0 PUT), same direct relay PUT Home Bendigo. Back online: one GET 200 and one
   PUT 200 with Home Bendigo and Work Geelong; local places, places base and server ended
   Home Bendigo, Work Geelong, dirty places false, chips "Home" and "Work".

Checks: 134 Node tests pass, 0 fail (new test: dirty Home/Work merge, remote slot changes,
local removal, same-slot local win, no-base fallback and places base storage); `npm run build`
passes with service worker cache `michi-shell-849b6aefd3c4`; contrast gate 46 pairs, 0 failing
AA.

## Extra test pass (20 Dec 2026, user command `d` again)

An online edit from an older copy while a second device changed the same account (390 x 844,
built app, relay on port 3000; the second device was a separate relay session sending direct
PUTs):

1. Before the fix (build `michi-shell-849b6aefd3c4`, old relay): Race A's browser loaded
   RemoteA (base RemoteA, signed in). A direct PUT added RemoteAdd. Garage showed one row,
   RemoteA. Pressing Remove sent PUT 200 with an empty garage; the server garage became empty,
   so RemoteAdd added on the other device was deleted.
2. After the fix (build `michi-shell-54dbee00ac0e`): Race A baseline was RemoteA, Home Ballarat,
   work null; the browser loaded at revision 8. A direct PUT with rev 8 added RemoteAdd and
   made revision 9. Garage showed RemoteA only. Remove sent PUT 409 rev=8 [garage], then
   GET 200, then PUT 200 rev=9 [garage]. Garage showed RemoteAdd (2023 Test Car) Active; local
   garage, garage base and server ended with RemoteAdd, dirty false, revision 10.
3. Home/Work: the tab loaded at revision 5 (Home Ballarat, work null, base Ballarat). A direct
   PUT with rev 5 set Home Bendigo (revision 6). In the stale tab, Add Work searched Geelong
   and picked Geelong City · Victoria (65.0 km). Network: PUT 409 rev=5 [places], GET 200,
   PUT 200 rev=6 [places]. Local places, places base and server ended with Home Bendigo and
   Work Geelong, dirty places false, revision 7.
4. Cleanup: signed out, storage cleared, Race A reset to RemoteA + Home Ballarat and work
   null, relay health ok.

Checks: 139 Node tests pass, 0 fail (new: syncEngine stale garage and places conflict, pull,
merge and retry, and repeated-conflict backoff; relay old revision refused, newer copy kept,
legacy write without `rev` accepted, bad `rev` refused; account revision wire parsing;
revision storage); `npm run build` passes with service worker cache
`michi-shell-54dbee00ac0e`; contrast gate 46 pairs, 0 failing AA.

## Extra test pass (20 Dec 2026, user command `s` again)

Two account-sync edge cases on build `michi-shell-54dbee00ac0e` (390 x 844, relay on port
3000; the service worker was installed through the request proxy with 24 files saved; offline
was simulated by failing relay requests, and the second device was a direct relay PUT):

1. Offline reload while signed in. Race A loaded RemoteA, Home Ballarat and work null at
   revision 14 (`Account: Race A`, controller on). The tab went offline and reloaded from the
   saved copy: Offline note shown, Account label `Account`, chips Home and Add Work and
   RemoteA restored, Garage footnote "saved in this browser only". Adding Corolla Cross
   "OfflineCar" (50 L) saved two cars, `michi-sync-dirty` garage true, revision still 14 and
   0 PUT. A direct PUT with rev 14 added RemoteAdd (revision 15). On reconnect the app sent
   GET config 200, GET me 200, GET sync 200 and PUT sync 200 rev=15 [garage]. Garage, local
   base and server ended with RemoteA, RemoteAdd and OfflineCar (active RemoteA), dirty
   false, revision 16; the account label returned to `Account: Race A` and the footnote to
   "synced to your account".
2. Signed-out edit then sign-in to the same account. Baseline RemoteA at revision 17 loaded.
   Sign out through Account: local garage stayed RemoteA and the owner stayed Race A.
   Removing RemoteA while signed out left an empty garage, dirty garage true, revision 17 and
   0 PUT. A direct PUT with rev 17 added RemoteAdd (revision 18). Signing in through the
   Account sheet signed-in tab sent POST login 200, GET sync 200 and PUT sync 200 rev=18
   [garage]. Local garage, base and server ended with RemoteAdd (active RemoteAdd), dirty
   false, revision 19.
3. No app bug was found and no app code was changed. Observed, not changed: after an
   offline reload the signed-in account is not checked until the connection returns, so the
   Garage footnote says "saved in this browser only" during that time.

Checks: 141 Node tests pass, 0 fail (2 new in `syncEngine.test.ts`: two dirty sections push in
order and the second uses the first push's revision; an edit made while signed out stays
dirty and merges when the same account signs back in); `npm run build` passes with service
worker cache `michi-shell-54dbee00ac0e`; contrast gate 46 pairs, 0 failing AA.

## Extra test pass (20 Dec 2026, user command `z` again, past departures)

A public transport departure in the past (390 x 844, built app, relay on port 3000; clock
20:22-20:27 Melbourne time, Sunday 20 Dec 2026, Ballarat with Public transport):

1. Before the fix (build `michi-shell-54dbee00ac0e`): the plan read "Leaves now at 20:22",
   arrive 22:11. Pressing "15 minutes earlier" set the date and time to 20/12/2026 20:07 and
   replanned "Leaves at 20:07 on Sun 20 Dec 2026" with a train boarding at 20:13 at Town Hall
   Station, arrive 22:03. Typing time 08:00 planned "Leaves at 08:00 on Sun 20 Dec 2026"
   (arrive 10:31). Typing date 19/12/2026 with time 08:00 planned "Leaves at 08:00 on Sat 19 Dec
   2026" (arrive 10:27). No hint or invalid mark appeared and blur did not reset the fields.
2. Cause: `LeavePicker` accepted any real calendar date and time, the 15-minute buttons
   stepped below the current minute, and `MapScreen` planned with `melbourneTimeOn` without
   comparing with the clock. Fix: `isPastDeparture` in `client/src/data/transit.ts`;
   `TravelControls.tsx` disables earlier steps into the past, marks a typed past date or time
   today invalid with "Choose a date and time from now on." while keeping the last plan and
   resetting on blur, starts a change to today from the current minute if the picked clock
   time has passed, and disables calendar days before today; `app.css` styles the disabled
   day.
3. After the fix (build `michi-shell-98eab850292d`, baseline at 20:26): leave-now had the minus
   button disabled. Plus 15 minutes gave 20:41; minus 15 returned to 20:26 and disabled minus
   again. Typed 08:00 set `aria-invalid` and showed the hint, kept "Leaves at 20:26 on Sun 20
   Dec 2026", and blur reset the time to 20:26 and cleared the hint. Typed 19/12/2026 set
   `aria-invalid` on the date and showed the hint, kept the plan, and blur reset the date to
   20/12/2026. Choosing 21/12/2026 at 08:00 planned "Leaves at 08:00 on Mon 21 Dec 2026" with
   minus enabled; typing date 20/12/2026 then clamped the time to 20:26 and planned from
   then. The calendar disabled Sat 19 Dec 2026, left Sun 20 Dec 2026 (selected) and Mon 21 Dec
   2026 enabled; picking today set 20:27 and replanned.
4. No app errors (two 401s from the signed-out `/api/auth/me` check, expected). Browser
   cleanup: storage cleared, home screen with "Add Home"/"Add Work", cache
   `michi-shell-98eab850292d`.

Checks: 142 Node tests pass, 0 fail (new: `isPastDeparture` for earlier today, yesterday, the
current minute, later today and tomorrow); `npm run build` passes with service worker cache
`michi-shell-98eab850292d`; contrast gate 46 pairs, 0 failing AA.

Limit: a plan already open keeps its times as the clock moves on (same as "leaves now");
pick Now or a new time to replan.

## Extra test pass (20 Dec 2026, user command `a`)

"Prefer back roads" after closing a drive plan (390 x 844, built app, Car mode):

1. Before the fix (build `michi-shell-98eab850292d`): planned Ballarat (113 km / about
   1 h 10 min, "Uses 102 km of freeway."), turned "Prefer back roads" on (167 km / about
   2 h 8 min, "Uses 2.4 km of freeway."), closed the plan (0 sheets, "Where to?") and chose
   Geelong. Geelong opened at 102 km / about 1 h 19 min with "No freeways on this route."
   and the switch still on (normal: 73.4 km / about 50 min, 59.9 km of freeway). Bendigo
   opened at 160 km / about 1 h 53 min with the switch still on, and an invite opened from a
   back-roads plan carried the same choice.
2. Cause: `closePlan` reset the activity to Car, the departure time and the stops, but not
   `avoidBack`. Fix: `client/src/screens/MapScreen.tsx` calls `setAvoidBack(false)` in
   `closePlan`.
3. After the fix (build `michi-shell-a05cb279c97f`, storage and old caches cleared):
   Ballarat opened at 113 km with the switch off; turning it on gave 167 km and "Uses 2.4 km
   of freeway."; Close left 0 sheets and "Where to?". Geelong opened at 73.4 km / about
   50 min with "Uses 59.9 km of freeway." and the switch off. Turning the switch on for
   Geelong gave 102 km / about 1 h 19 min and "No freeways on this route.". Closing Geelong
   and choosing Bendigo gave 152 km / about 1 h 34 min, "Uses 118 km of freeway." and the
   switch off.
4. Invite with back roads: the Geelong plan with the switch on made a 129-character invite
   link. Opened cold in the same tab it showed Geelong 102 km with the switch on. Close drive
   plan left 0 sheets, an empty hash and "Where to?". Choosing Ballarat then gave 113 km,
   "Uses 102 km of freeway." and the switch off, so the invite choice did not leak into the
   next drive.

Checks: 142 Node tests pass, 0 fail (no new Node test: the handler is in a React screen);
`npm run build` passes with service worker cache `michi-shell-a05cb279c97f`; contrast gate
46 pairs, 0 failing AA.

Observed, not changed: a new destination chosen from the search bar while a plan stays open
keeps the current travel mode and back-roads switch (both are visible on the sheet); closing
the plan starts the next drive fresh.

## Extra test pass (20 Dec 2026, user command `d` again, address invite links)

An address in a long-named suburb in an invite link (390 x 844, built app, relay on port
3000, viewport 390 x 844):

1. Before the fix (build `michi-shell-a05cb279c97f`, storage and caches cleared): searched
   "1337 Burwood Highway Upper Ferntree Gully"; the result read "1337 Burwood Highway |
   Address · Upper Ferntree Gully 3156 | 31.8 km". Picking it opened the 37.4 km / about
   28 min drive with the caption "Address, Upper Ferntree Gully 3156 · 31.8 km from you" and
   the title "1337 Burwood Highway". Invite friends made a 170-character v3 link with payload
   klass "Upper Ferntree Gully 315". Opened cold, the link showed "Address, Upper Ferntree
   Gully 315 · 31.8 km from you". Add stop searched "6 Main Street Bridgewater on Loddon"
   (result "Address · Bridgewater on Loddon 3516"); the plan became 397 km / about 4 h 4 min
   with stop 1 "6 Main Street"; the v4 invite link carried stop klass "Bridgewater on
   Loddon 35". Both postcodes were cut at 24 characters (the fixture's two longest address
   locality + postcode strings are "Upper Ferntree Gully 3156" at 25 and "Bridgewater on
   Loddon 3516" at 26).
2. Other address checks on the same build: Add Home with "12 Mount View Road Upper Ferntree
   Gully 3156" saved the full klass "Upper Ferntree Gully 3156" in `michi.places.v1` and
   changed the chip to "Home"; Public transport for 1337 Burwood Highway planned about 1 h
   29 min, arrive 22:58; search, pick and an address stop all worked.
3. After the fix (build `michi-shell-49ecc4c574ce`, storage and caches cleared): the same
   search and pick gave "Address, Upper Ferntree Gully 3156 · 31.8 km from you" and 37.4 km /
   about 28 min. The v3 invite link carried klass "Upper Ferntree Gully 3156" (171
   characters). Adding the stop gave stop 1 "6 Main Street" and 397 km / about 4 h 4 min; the
   v4 link carried destination klass "Upper Ferntree Gully 3156" and stop klass "Bridgewater
   on Loddon 3516" (266 characters).
4. Cold open of the new v4 link: title "1337 Burwood Highway", caption "Address, Upper
   Ferntree Gully 3156 · 31.8 km from you", stop 1 "6 Main Street", 397 km / about 4 h 4 min,
   the invited note, and no offline note. The old truncated v3 link still opened and showed
   its 37.4 km drive.
5. Cleanup: storage cleared, home screen with 0 sheets, placeholder "Where to?", chips
   "Add Home" / "Add Work", cache `michi-shell-49ecc4c574ce`; relay restarted with the new
   `relay/server.mjs` (health ok).

Observed, not changed: the stops list shows an address stop as "6 Main Street" only; the
suburb and postcode appear in the search result and on the destination heading, not on the
stop row.

Checks: 143 Node tests pass, 0 fail (new: long-locality address destination and stop round
trip in `invite.test.ts`; the reject test now uses a 41-character klass; `push.test.ts` sends
an invite notification with the 26-character address link); `npm run build` passes with
service worker cache `michi-shell-49ecc4c574ce`; contrast gate 46 pairs, 0 failing AA.

## Extra test pass (20 Dec 2026, user command `x`, Garage and account form)

Garage, theme and account form on the built app (390 x 844, relay on port 3000):

1. Garage through the UI (online, build `michi-shell-49ecc4c574ce`, empty garage): "No car in
   your garage yet." and "Add your car"; Garage opened focused on "Close garage"; searching
   "corolla" listed cars such as "2025 Toyota Corolla Cross 2.0L Hybrid 2WD | Unleaded 91 ·
   4.2 L/100 km"; picking a car focused the tank field; tank empty, 4, 4.9 and 400.5 gave
   "Enter the tank size in litres, from 5 to 400."; 5 was accepted. Added the hybrid with a
   50 L tank and nickname "Daily" (Active, range 1190 km, saved in `michi.garage.v1`); the
   drive sheet then said "One full tank covers this drive, arriving with about 45.2 L."
   Added a second petrol car with a 5 L tank (not active); "Use" opened the fuel alert over
   Garage ("One tank is not enough … holds 5 L", "Plan the stops" focused); "Not now" kept
   Garage open; "Plan the stops" closed Garage and showed 1 stop ("7-Eleven Melton South …
   43.9 km along · 1357 m off route · Put in 2.6 L for $4.84", "Fuel bought on the way:
   $4.84."). Removing the active car made the other car active; removing the last car left
   `{"cars":[],"activeId":null}` and the drive sheet said "No car in your garage yet."; a
   first small-tank petrol car opened the fuel alert immediately over Garage.
2. Garage offline: with preview-origin requests aborted, a reload from the service worker
   cache showed the offline note; a 5 L petrol car made the Ballarat plan need fuel stops;
   Garage showed the saved car, the car list still loaded from the cache (search "corolla
   cross petrol" returned a result), and a 60 L "OfflineHybrid" car added while offline was
   kept with the other car in storage; the footnote read "Your garage is saved in this
   browser only."
3. Theme Auto: fresh storage on a light device gave `data-theme` light, meta theme-color
   `#F2EFE7`, toggle "Switch to dark mode"; switching the device to dark while Auto changed
   `data-theme`, the meta colour, the toggle label and the Account caption ("Auto follows this
   device, which is set to dark right now."); a manual toggle saved `michi.theme` = light and
   stopped following the device; choosing Auto again followed both device changes live.
4. Account form (online, build `michi-shell-49ecc4c574ce`): empty submit gave "Enter your
   name."; name "Alice", email "not-an-email", password "12345678" with a real mouse click
   did NOT show the app's email message — the old error stayed, the form's submit event never
   fired, and the email field showed the browser message "Please include an '@' in the email
   address. 'not-an-email' is missing an '@'." The form had no `noValidate` (the Invite sheet
   notification form already had it). Bug 48, fixed by adding `noValidate`.
5. After the fix (build `michi-shell-df0f94637782`): the same click showed "Enter a valid
   email address."; "alice@example" showed the same; password "short" gave "The password
   needs at least 8 characters."; the existing account gave "An account with that email
   already exists. Sign in instead." On the Sign in tab the error cleared; " RACE7269A@Example.com "
   with an empty password gave "Enter your password."; "wrongpass1" gave "That email and
   password do not match an account."; the right password signed in as Race A and pulled the
   RemoteA garage and the Home chip. Signed out and cleared storage at the end.
6. Reviewed without change: Group sheet, sync merge and equality functions, distance and
   duration formatting, and `speedMps`. Two highway fixture ways carry maxspeed "6080" and
   "60100"; `speedMps` drops any limit of 160 km/h or more and uses the class speed (60
   km/h), so no wrong limit reaches a drive.
7. Cleanup: storage cleared, home screen with 0 sheets, placeholder "Where to?", chips
   "Add Home" / "Add Work", signed out, online, relay health ok.

Checks: 144 Node tests pass, 0 fail (new: forms with an email field in `AccountSheet.tsx` and
`InviteSheet.tsx` set `noValidate`); `npm run build` passes with service worker cache
`michi-shell-df0f94637782`; contrast gate 46 pairs, 0 failing AA.

## Extra test pass (20 Dec 2026, user command `n`, map controls and fuel popup)

Map controls and the fuel popup on the built app (relay on port 3000):

1. Map controls (build `michi-shell-df0f94637782`, fresh load, viewport 500 x 796):
   compass aria-label "Compass: north is up", needle `rotate(0deg)`; scale bar "200 m"
   (70 px). `Shift+=` twice zoomed in (50 m, then 10 m at 56 px); `-` twice zoomed out (20 m,
   then 50 m); the Zoom in / Zoom out buttons changed 50 m → 20 m → 50 m. A mouse drag showed
   "Recentre the map"; it returned the scale to "200 m" and removed the button. `Shift+ArrowRight`
   three times turned the compass to "Reset map to north", needle `rotate(315deg)`; clicking
   it reset to north (0deg). A right-button drag rotated again (288deg) and reset. 26 clicks
   on Zoom in stopped at a 68 px bar; 34 clicks on Zoom out stopped at a 20 px bar; no page
   errors.
2. Fuel popup and reconnect (build `michi-shell-49ecc4c574ce` first): fresh storage; a 5 L
   petrol Corolla Cross (6.0 L/100 km, 83.3 km range) was the active car. Ballarat plan:
   113 km / about 1 h 10 min; "One tank is not enough … The drive to Ballarat is 113 km and
   uses 6.8 L of Unleaded 91." with "Not now" and "Plan the stops". With "Prefer back
   roads" on the plan was 167 km / about 2 h 8 min (2 stations, 1.3 L + 4.3 L, "Fuel bought
   on the way: $10.67."); the alert text matched 167 km and 10.0 L. Toggling back roads off
   reset the accepted stops and opened the alert for the 113 km route again.
3. Repro of bug 49: clicking "Plan the stops" closed the alert and showed the stop ("Put in
   2.6 L for $4.84", "Fuel bought on the way: $4.84."). Dispatching `offline` then `online`
   on the page reopened the "One tank is not enough" alert over the drive sheet with focus on
   "Plan the stops", while the sheet still showed the accepted stops.
4. After the fix (build `michi-shell-34525d1d855f`, loaded asset `index-DjlbUZhz.js`):
   Ballarat plan with the 5 L car opened the alert; "Plan the stops" closed it; `offline`
   (offline note in the sheet) then `online` left the alert closed, the stops shown
   (2.6 L for $4.84) and focus on the sheet. Closing the plan and planning Ballarat again
   opened the alert again. "Not now" closed it; `offline` then `online` left it closed and the
   sheet showed "Show the fuel stop plan" and the "Plan the fuel stops" footer button.
   Toggling "Prefer back roads" on opened the alert again for the 167 km route.
5. Reviewed without change: travel date/time picker (`LeavePicker`), invite name and stop
   lengths against the relay limits, relay email case handling and invite-link validation,
   `syncEngine.ts`, `useGroup.ts`, `useDialogKeys.ts`.
6. Cleanup: storage cleared, home screen with 0 sheets and 0 dialogs, placeholder "Where
   to?", chips "Add Home" / "Add Work", signed out, online, relay health ok. The cloud
   browser's old cache `michi-shell-49ecc4c574ce` was still present while the new service
   worker installed; the page ran the new build's asset.

Checks: 145 Node tests pass, 0 fail (new: `fuelAlertToOpen` keeps the remembered key when the
key is null for a moment, opens for a new key); `npm run build` passes with service worker
cache `michi-shell-34525d1d855f`; contrast gate 46 pairs, 0 failing AA.

## Extra test pass (22 Dec 2026, user command `c`, departure picker and render loop)

Public transport departure picker edge cases and the open plan's render loop on the built
app (relay on port 3000; the VM was restored on 22 Dec 2026, so `npm ci` and `npm run
build` were rerun: cache `michi-shell-34525d1d855f`, asset `index-DjlbUZhz.js`; cloud
browser 500 x 796; storage and caches cleared; Melbourne time 16:53–18:30, Tuesday 22 Dec
2026):

1. Ballarat, Public transport (build `michi-shell-34525d1d855f`): "Leaves now at 16:53",
   about 1 h 39 min / arrive 18:32; fields 22/12/2026 and 16:53. Typed date 21/12/2026:
   `aria-invalid` and "Choose a date and time from now on.", plan kept; blur reset the
   field to 22/12/2026 and cleared the hint. Typed 31/02/2027: "Use day/month/year and
   24-hour time, like 19/12/2026 and 14:30.", blur reset. Typed 25/12/2026: "Leaves at
   16:53 on Fri 25 Dec 2026. Times are from the saved Weekday, 15 Dec 2026 timetable…" and
   a Now button appeared; time 23:30 gave "Leaves at 23:30 on Fri 25 Dec 2026", about
   1 h 50 min / arrive 01:20 (after midnight). Time 25:00 set `aria-invalid` with the
   format hint, kept the 23:30 plan, blur reset. On 25/12 at 23:45 the sheet showed "No
   public transport route — No public transport route to Ballarat at this time on the saved
   timetable. It covers trains, trams, city and town buses, and regional coaches." with the
   picker and mode chips still open; "Now" planned again. From 23:45 on 25/12, "15 minutes
   later" stopped at 23:59 and disabled the plus button (the date does not roll over).
   "Now" gave "Leaves now at 16:54" with minus disabled; "+15" gave 17:09 ("Leaves at
   17:09 on Tue 22 Dec 2026", about 1 h 43 min / arrive 18:52) and enabled minus; "−15"
   returned to 16:54 and disabled minus again. Typed time 09:00 today: `aria-invalid` and
   "Choose a date and time from now on.", plan kept, blur reset to 16:54.
2. Calendar (plan 23/12/2026 10:00, build `michi-shell-34525d1d855f`): "Pick a date" opened
   "December 2026" with focus on "Wed 23 Dec 2026"; 21 days were disabled (to Mon 21 Dec
   2026) and the first enabled day was Tue 22 Dec 2026. Tab twice moved to "Fri 25 Dec
   2026", inside the dialog. "Next month" went to "January 2027" with focus on the button;
   Shift+Tab twice moved to "Sun 31 Jan 2027", still inside. Picking "Sat 9 Jan 2027"
   closed the calendar, focused "Pick a date", set 09/01/2027 and planned "Leaves at 10:00
   on Sat 9 Jan 2027. Times are from the saved Saturday, 19 Dec 2026 timetable…", about
   2 h 10 min / arrive 12:10. Reopening showed January 2027 focused on "Sat 9 Jan 2027".
   Escape closed the calendar only (focus on "Pick a date", sheet stayed open). Sunday
   27/12/2026 10:00 gave "Leaves at 10:00 on Sun 27 Dec 2026. Times are from the saved
   Sunday, 20 Dec 2026 timetable…". 15/03/2027 10:00 gave "Leaves at 10:00 on Mon 15 Mar
   2027", about 2 h / arrive 12:00, with "The saved timetable covers 9 Dec 2026 to 14 Mar
   2027. This date is outside that window, so check times before you travel."
3. Render loop found (same build, idle page): CDP `Performance.getMetrics` over 2 s
   samples gave 1,016 ms task and 966 ms script per second on the public transport plan
   (about 1,260 `melbourneTime()` calls per second: a monkey-patched
   `Intl.DateTimeFormat.prototype.formatToParts` showed one `LeavePicker` render per call),
   1,007 ms task and 971 ms script per second on the car plan, and 1 ms task per second on
   the home screen. The screen did not change while the script ran flat out. Bug 50; fixed
   with shared empty lists in `useGroup.ts`.
4. Idle picker clock (found after the bug 50 fix): an open plan no longer re-renders by
   itself, so the picker keeps the clock time of its last render. With a page clock offset
   of +30 minutes the sheet still showed 17:09 ("Leaves now at 17:09") while the live
   Melbourne time was 17:39, and no re-render happened during the jump. The handlers still
   checked the old `now`, so a press or typed time could land in the past. Bug 51; fixed
   with `departureOnDate` and `stepDeparture` in `transit.ts` and a fresh `melbourneTime()`
   in `LeavePicker`.
5. After the fixes (build `michi-shell-a52ea6ba73b5`, asset `index-CIcH9lXA.js`, storage
   and caches cleared): home 4 ms task and 0 ms script per second; car plan just after
   opening 182 ms task and 4 ms script per second, settled after 4 s at 2 ms task and
   0 ms script; public transport plan 4 ms task and 0 ms script per second, 0
   `melbourneTime()` calls per second and none during a 1.2 s idle wait.
6. Picker on the fixed build (Ballarat, Public transport, Melbourne time 18:11–18:12):
   fresh plan "Leaves now at 18:11", about 2 h 1 min / arrive 20:12. Typed 21/12/2026:
   hint, `aria-invalid`, plan kept, blur reset to 22/12/2026. 25/12/2026: "Leaves at 18:11
   on Fri 25 Dec 2026". 27/12/2026 10:00: "Leaves at 10:00 on Sun 27 Dec 2026", about
   2 h 10 min / arrive 12:10. 15/03/2027: "Leaves at 10:00 on Mon 15 Mar 2027", about 2 h /
   arrive 12:00. Calendar opened on "March 2027" focused on "Mon 15 Mar 2027"; "Next
   month" gave April 2027; picking "Thu 1 Apr 2027" set 01/04/2027, planned "Leaves at
   10:00 on Thu 1 Apr 2027" and focused "Pick a date"; reopening and Escape closed the
   calendar only and kept the sheet. "Now" gave "Leaves now at 18:12"; "+15" gave "Leaves
   at 18:27 on Tue 22 Dec 2026", about 1 h 53 min / arrive 20:20; "−15" gave "Leaves at
   18:12 on Tue 22 Dec 2026", about 2 h / arrive 20:12. Typed 09:00 today was refused (plan
   stayed 18:12) with the hint and `aria-invalid`, and blur reset it to 18:12.
7. Idle-clock checks on the fixed build (page Date offset of +30 minutes, so the live
   clock moves without a re-render): the fields stayed 17:09 ("Leaves now at 17:09", live
   17:39). "+15 minutes later" set 17:54 (17:39 + 15): "Leaves at 17:54 on Tue 22 Dec 2026",
   about 1 h 48 min / arrive 19:42, no hint; a second press set 18:09 (arrive 20:12). After
   another +30 minutes (live 18:09) "15 minutes earlier" changed nothing (plan stayed
   18:09, arrive 20:12) and "15 minutes later" set 18:24 (18:09 + 15), about 1 h 48 min /
   arrive 20:12. Typed 09:00 was refused (plan stayed 18:24) with the hint; blur reset to
   18:24. Typed 23:30 planned "Leaves at 23:30 on Tue 22 Dec 2026", about 1 h 50 min /
   arrive 01:20. "Now" gave "Leaves now at 18:09", about 2 h 3 min / arrive 20:12.
8. Invite sheet (fixed build, Ballarat by car): "Invite friends to this drive" made a
   129-character link; a real mouse click on "Copy link" changed the button to "Link
   copied" with no error, and `navigator.clipboard.readText()` equalled the link. "Share"
   was shown (`navigator.share` exists; not clicked: the cloud browser has no share
   target). Escape closed Invite and returned to the Drive plan focused on "Close drive
   plan".
9. Observed, not changed: an open plan keeps its times and the picker keeps the clock of
   its last render; the fields and the plan update on the next change, and the first press
   of "+15" steps from the live clock. 23:45 + 15 stops at 23:59; there is no date
   rollover. A public transport invite link carries the mode but not a chosen departure
   date and time, so a cold open shows "Leaves now".
10. Cleanup: storage cleared, home screen with 0 sheets and 0 dialogs, placeholder "Where
    to?", chips "Add Home" / "Add Work", signed out, online, relay health ok.

Checks: 148 Node tests pass, 0 fail (new: a screen outside a group drive gets the same
empty lists on every render, rendered with `react-dom/server`; `departureOnDate` and
`stepDeparture` against the live clock, including 23:45 + 15 stopping at 23:59); `npm run
build` passes with service worker cache `michi-shell-a52ea6ba73b5`; contrast gate 46 pairs,
0 failing AA.

## Extra test pass (22 Dec 2026, user command `i`, account rename, invite notification form and public transport stops)

Account sheet while signed in, the Invite notification form, the search result states and
public transport plans with stops on the built app (relay on port 3000; build
`michi-shell-a52ea6ba73b5`, asset `index-CIcH9lXA.js`; cloud browser 1512 x 796, with a CDP
override to 390 x 844 for the long-query check; Melbourne time about 17:20–18:05, Tuesday
22 Dec 2026; test account `race7269a@example.com`; signed out and storage cleared at the
end):

1. Search states: one letter or spaces showed no results panel; `zzzz` showed "No match"
   and "Nothing called “zzzz” in this map"; an HTML-like query was shown as plain text;
   a 300-character query with no spaces showed "No match" with the page `scrollWidth` equal
   to the viewport at 390 px and Cancel still visible (the heading text alone measured
   2592 px against a 358 px panel, with no page scroll bar); `st kilda` gave 5 results,
   `123` no match, `Ballarat` 5 results; Enter did nothing; Escape cleared the search and
   blurred the field.
2. Account signed in (Race A): the header button read "Account: Race A"; the sheet showed
   "Race A", "race7269a@example.com · signed in with email", the name field "Race A",
   "Save name" disabled, "Sign out" enabled, "Turn on notifications" and the theme buttons
   Auto / Light / Dark. Name field `   `, `  Race A  ` and `Race  A` kept "Save name"
   disabled. `Race B` enabled it; Enter in the field saved: head "Race B", button
   "Account: Race B", "Name saved. It is used in every group drive you join.", "Save name"
   disabled again. Renaming back to `Race A` with the Save button restored the head, the
   button and `accounts.json`. Offline (`offline` event): "Save name" and "Sign out" were
   disabled and the notes "Offline. Changing your account needs the internet." and
   "Turning notifications on or off needs the internet." appeared; back online the buttons
   worked again and the notes were gone. "Sign out" returned the "Create account" /
   "Sign in" tabs and the plain "Account" button. (The focused "Save name" button was
   disabled by the offline flip, so focus fell to the page body and Escape did not close
   the sheet: the known focus-to-body behaviour, not a new bug.)
3. Invite notification form (signed in as Race A, Ballarat by Car, Invite): the form was
   shown with "Send notification" disabled while the email field was empty; the link was
   129 characters. `not-an-email` gave "Enter your friend’s email address.";
   `nobody@example.com` gave "No Michi account uses that email address.";
   `race7269a@example.com` gave "That is your own account. Enter your friend's email.";
   `race7269b@example.com` (Race B, no push subscription) gave "That account has no drive
   notifications turned on. Ask them to turn on Drive notifications in Account, or copy
   the link instead." The success message was not checked in the browser (no test account
   has a push subscription).
4. Public transport with stops (Ballarat, Public transport): "about 1 h 44 min / arrive
   19:15", "Leaves now at 17:31. Times are from the saved Weekday, 15 Dec 2026
   timetable…", 5 legs (walk 380 m to Flinders Street Station, Train Werribee to Footscray
   Station, Change at Footscray Station, Train Ballarat to Ballarat Station, walk 500 m),
   walking 930 m, on board 103 km; the picker showed 22/12/2026 17:31. "Add stop" focused
   the input labelled "Search for a stop to add".
5. Stop Geelong added: "about 3 h 49 min / arrive 21:20", 9 legs (the stop is walked to,
   850 m to Geelong, then 850 m back to Geelong Station for the next leg: each stop is
   planned to its own point), walking 2.6 km, on board 214 km; stops Geelong. Stop Omeo
   added: the sheet became the no-route sheet with "No public transport route — Could not
   plan the stop at Omeo. No public transport route to Omeo at this time on the saved
   timetable. It covers trains, trams, city and town buses, and regional coaches."; stops
   Geelong and Omeo stayed listed and the picker stayed at 17:31. On that no-route sheet
   "15 minutes later" set the picker to 17:47 and the same error remained. Removing stop
   Omeo gave "about 4 h 53 min / arrive 22:40", "Leaves at 17:47 on Tue 22 Dec 2026. Times
   are from the saved Weekday, 15 Dec 2026 timetable…", stop Geelong only, 9 legs.
6. Stops Carlton, Fitzroy, Richmond, Footscray, Sunshine, Werribee, Melton and Bendigo
   added in that order: 9 stops listed in the order added, "about 20 h 22 min / arrive
   14:09", 41 legs; "Add stop" stayed enabled (the limit is 20 stops). Removing stop
   Footscray left 8 stops in order, 37 legs, and the same "about 20 h 22 min / arrive
   14:09". A direct Node run of `planTransitVia` (same stops and town points, origin
   `[144.969, -37.8165]`, 17:47 on 22/12/2026) matched the browser: 9 stops 41 legs /
   1221.5 min / arrive 14:09, no Footscray 37 legs / 1221.5 min / arrive 14:09, no Bendigo
   35 legs / 943.2 min / arrive 09:30, and without Geelong the error "Could not plan the
   stop at Bendigo…". The equal time after removing Footscray is the timetable, not a
   stale plan.
7. Source review without change: `AccountSheet.tsx`, `InviteSheet.tsx`, `GroupSheet.tsx`,
   `DriveSheet.tsx`, `GarageSheet.tsx`, `SearchResults.tsx`, `App.tsx`, `useGroup.ts`,
   `useDialogKeys.ts`, `TravelControls.tsx`, `addresses.ts`, `streets.ts`, `activity.ts`,
   `geo.ts`, `savedPlaces.ts`, `garage.ts` and the relay static and notify routes; nothing
   wrong found.
8. Cleanup: signed out, storage and caches cleared, service worker unregistered, reload to
   the home screen with 0 sheets and 0 dialogs, placeholder "Where to?", chips "Add Home" /
   "Add Work", light theme, online, relay health `{"ok":true,"rooms":0}`, and
   `race7269a@example.com` back to the name "Race A".

Checks: no app file changed, so 148 Node tests, the build (`michi-shell-a52ea6ba73b5`) and
the contrast gate (46 pairs, 0 failing AA) are unchanged from the `c` pass and were not
rerun.

## Extra test pass (22 Dec 2026, user command `s`, invite link variants and transport leg errors)

Crafted invite links on the built app (relay on port 3000; cloud browser 1512 x 796;
Melbourne time about 17:55–18:10, Tuesday 22 Dec 2026; build `michi-shell-a52ea6ba73b5`
first, then after the fix `michi-shell-b881ceba35b1`, asset `index-BJIWR-Bb.js`; links made
with `encodeInvite` from `client/src/data/invite.ts` in Node; storage and caches cleared at
the start and end):

1. Invite link variants (before the fix):
   - v1 street invite `Swanston Street` without a class: invited note, "Swanston Street",
     "Street, Melbourne · 840 m from you", Car, 1.1 km / about 2 min, "No freeways on this
     route. Time is worked out from road speed limits. No live traffic.", footer "Invite
     friends to this drive".
   - v3 car invite to Ballarat with `avoidFreeways`: "Prefer back roads" switch on,
     167 km / about 2 h 8 min, "Uses 2.4 km of freeway.".
   - v3 Walk invite to `Main Yarra Trail` (Cycleway) with a room: invited note, Walk chip,
     "Cycleway, Victoria · 4.5 km from you", 4.7 km / about 57 min, footer "Invite friends
     to this walk", group chip "Group drive, 1 in the drive".
   - v4 car invite to Ballarat with 20 stops near Ballarat: 20 stops listed in order,
     "This route has the most stops it can hold (20).", "Add stop" disabled, 492 km /
     about 6 h 27 min, "Uses 182 km of freeway.".
   - v4 Public transport invite to Ballarat with stops Geelong and Bendigo, opened about
     17:56: the no-route sheet showed "No public transport route — Could not plan the stop
     at Ballarat. No public transport route to Ballarat at this time on the saved
     timetable. It covers trains, trams, city and town buses, and regional coaches." —
     bug 52: the destination was called a stop. A v4 Public transport invite with stops
     Geelong and Omeo showed "Could not plan the stop at Omeo. No public transport route
     to Omeo at this time …"; a v4 Public transport invite with the single stop Omeo
     showed the same first-leg message.
2. Direct Node runs of `planTransitVia` (real fixture, origin `[144.969, -37.8165]`, Tue
   22 Dec 2026): Ballarat with stops Geelong and Bendigo failed on the last leg at 17:30
   and 18:30 (the wrong wording above), planned at 19:30 (10 legs, arrive 1938.5 min),
   failed at the Bendigo stop at 20:30 and 21:30 ("Could not plan the stop at Bendigo.
   …"), planned at 22:30 (13 legs). Ballarat with the single stop Bendigo: planned at
   17:30 (9 legs) and 22:30 (8 legs), last-leg failure at 18:30–21:30.
3. After the fix (bug 52): the Ballarat link with stops Geelong and Bendigo showed "No
   public transport route — Could not plan the trip from Bendigo to Ballarat. No public
   transport route to Ballarat at this time on the saved timetable. It covers trains,
   trams, city and town buses, and regional coaches." The Geelong + Omeo link still
   showed "Could not plan the stop at Omeo. …" and the single-stop Omeo link still showed
   the first-leg message.
4. Live group drives could not be re-tested here: through the current preview host every
   browser request goes through the local relay proxy (the preview host answers 401
   `invalid_api_key` to direct requests, and the cloud browser cannot reach
   `127.0.0.1:3000`). The proxy buffers each response, so the relay's event stream
   (`/api/group/:room/events`) never opens: a direct `EventSource` probe closed with
   readyState 2, and a two-tab invite attempt left both tabs on "Group drive, 1 in the
   drive" with no members listed and "Request a stop" disabled. Group screens and actions
   were not checked in this pass; they were last browser-tested on 20 Dec 2026 on the
   earlier preview host.
5. Cleanup: storage and caches cleared, service worker unregistered, home screen with 0
   sheets and 0 dialogs, placeholder "Where to?", chips "Account" / "Add Home" / "Add
   Work", light theme, online, hash empty; relay health ok.

Checks: 148 Node tests pass, 0 fail (the existing multi-stop transit test in
`stress.test.ts` gained the last-leg assertion: "Could not plan the trip from Station to
Home. " and not "stop at Home"); `npm run build` passes with service worker cache
`michi-shell-b881ceba35b1` (asset `index-BJIWR-Bb.js`); contrast gate 46 pairs, 0 failing
AA.

## Extra test pass (22 Dec 2026, user command `i`, saved data, dev states and Garage inputs)

Browser checks at 390 x 844:

1. `?state=` dev screens: `denied` showed "Location is off … Open settings" (the button
   still has no handler; already recorded), `loading` showed "Locating you …", `empty` and
   an unknown value (`?state=bogus`) showed no notice with the position dot, and `offline`
   showed the Offline notice with the position dot. No page errors.
2. `?state=offline` planned Ballarat: 113 km, about 1 h 10 min, no page errors.
3. Corrupted saved data: `michi.garage.v1` = `{bad json`, invalid `michi.places.v1`,
   `michi.theme` = `neon`, `michi-group-name` = spaces, `michi-hosted-rooms.v1` =
   `{"not":"array"}`, `michi-account-sync` = `{"user":{"id":5}}` and session
   `michi-client-id` = `BAD ID!!`. After reload: no page errors, home in the light theme,
   chips "Add Home" / "Add Work", account button "Account", a new client id
   (`xju87nqyuw15`), 0 sheets and no alert.
4. Garage with 51 cars in storage: all 51 rows listed, warning "Your garage has 51 cars,
   over the 50-car limit. Remove at least 1 car.", the active car shown with its "Active"
   badge and spec line. Searching "toyota" gave 30 rows and the 30-match note.
5. Garage search messages: "a" and "  -  " showed "Type at least two letters to search
   14,246 cars."; "a-", "e-", "!!" and "🚗🚗" showed "No car called “a-” in the
   2004–2026 list." (bug 53); "zzzz" showed "No car called “zzzz” …"; "toyota" and
   "is-" gave 30 rows with the 30-match note.
6. Tank field: empty, 4.9 and 400.1 were refused with "Enter the tank size in litres,
   from 5 to 400."; 5 was accepted (2026 Toyota C-HR, "5 L tank · about 125 km on a full
   tank"). Typed "1e2" was accepted as 100 L (a valid number input value, left as is).
   Typed "55,5" became "555" because the number input drops the comma, and was refused as
   over 400.
7. After the fixes (build `michi-shell-c710e245729a`, asset `index-C2eQYTJk.js`): "a-",
   "e-", "!!" and "🚗🚗" showed "Type at least two letters to search 14,246 cars.";
   "zzzz" and "toyota" were unchanged; adding the 2026 Toyota C-HR with 5 L worked and
   the row showed "5 L tank · about 125 km on a full tank". No page errors.
8. Cleanup: storage and caches cleared, service worker unregistered and home reloaded
   (cache `michi-shell-c710e245729a` rebuilt), 0 sheets and 0 dialogs, signed out (account
   button "Account"), light theme, online, hash empty; relay health ok.

Checks: 149 Node tests pass, 0 fail (new assertions in `cars.test.ts` for `isCarSearch`
and folded short queries, and in `map.test.ts` for `formatDistance` from 0 m to 548 km);
`npm run build` passes with service worker cache `michi-shell-c710e245729a` (asset
`index-C2eQYTJk.js`); contrast gate 46 pairs, 0 failing AA.

Observed, not changed: `?state=empty` behaves the same as `?state=ready` (the map always
has data). `formatDistance` for 945–999 m was checked by the Node test only; no browser
screen in this pass showed that range.

## Extra test pass (22 Dec 2026, user command `j`, destination search short queries and short drives)

Search query edge cases, short drives (under 1 km) and a short drive with a car and a
stop on the built app (relay on port 3000; cloud browser 432 x 796, with a CDP override to
360 x 740 for the overflow check; Melbourne time about 18:00, Tuesday 22 Dec 2026; build
`michi-shell-c710e245729a`, asset `index-C2eQYTJk.js` first, then after the fix
`michi-shell-9f3036334dec`, asset `index-DtlEesIm.js`; storage and caches cleared at the
start and end):

1. Before the fix: queries "a" and "  " showed no results panel, and "zzzz" showed "No
   match" and "Nothing called “zzzz” in this map". "!!", "a-", "e-", "1-", "--" and
   "🚗🚗" fold to fewer than two letters, so the search never runs on them, but they showed
   "No match" and "Nothing called “!!” in this map" (bug 55).
2. "flinders" gave 3 results: Flinders (Village · Victoria · 73.2 km), Flinders Lane
   (Street · Melbourne · 80 m) and Flinders Street (Road · Melbourne · 340 m). Picked
   Flinders Lane: "Street, Melbourne · 80 m from you", 90 m / about 1 min, speed limits
   "Not known", 0 px horizontal overflow (page, sheet and sheet body, 432 px wide).
3. "Spring Street" gave one result at 970 m; picked: "Road, Melbourne · 970 m from you",
   1.3 km / about 2 min, speed limit 40 km/h. "Fawkner Street" gave one result at 1.0 km.
   This shows the fixed 945–999 m range in a live screen (970 m in the list and on the
   sheet; 995 m became "1.0 km").
4. Added a 2026 Toyota C-HR with a 50 L tank in Garage from the drive sheet ("Add your
   car"): the short drive showed "Range on a full tank 1250 km", "Fuel this drive uses
   0.1 L", "One full tank covers this drive, arriving with about 49.9 L", and "Cheapest
   Unleaded 91 on this route: 188.7 c/L at METRO PETROLEUM COLLINGWOOD. The fuel this drive
   uses would cost about $0.10 at that price."
5. 360 x 740: the Spring Street sheet had 0 px overflow (page, sheet and sheet body).
   Escape in the "Keep typing" panel cleared "!!" and closed the panel (focus on the page
   body).
6. Add stop: "!!" showed "Type two letters | Keep typing | Search needs at least two
   letters."; "Fawkner Street" gave 1.0 km; "flinders" then picking Flinders Lane gave
   stop 1 Flinders Lane, 1.4 km / about 2 min. No page errors in the pass.
7. After the fix (bug 55, build `michi-shell-9f3036334dec`, asset `index-DtlEesIm.js`):
   "!!", "a-", "e-", "1-", "--" and "🚗🚗" showed "Type two letters | Keep typing |
   Search needs at least two letters."; "a" and "  " still showed no panel; "zzzz" still
   showed "Nothing called “zzzz” in this map"; "flinders" (80 m, 340 m), "Spring Street"
   (970 m) and "Fawkner Street" (1.0 km) were unchanged. Add stop "!!" showed the same
   "Keep typing" panel, and the Spring Street → Flinders Lane plan was 1.4 km / about
   2 min.
8. Cleanup: storage and caches cleared, service worker unregistered and home reloaded
   (cache `michi-shell-9f3036334dec` rebuilt, service worker active), 0 sheets and 0
   dialogs, placeholder "Where to?", chips "Add Home" / "Add Work", signed out (account
   button "Account"), light theme, online, hash empty; relay health ok.

Observed, not changed: a query with a trailing space that matches nothing ("zzzz ") is
quoted as typed, "Nothing called “zzzz ” in this map." (the Garage no-match message trims
its query).

Checks: 149 Node tests pass, 0 fail (new assertions in `cars.test.ts` for
`isDestinationSearch` and `rankDestinations` with "a-", "e-", "1-", "!!", "--", "🚗🚗"
and " - "); `npm run build` passes with service worker cache
`michi-shell-9f3036334dec` (asset `index-DtlEesIm.js`); contrast gate 46 pairs, 0 failing
AA.

## Extra test pass (22 Dec 2026, user command `k`, long destination names in invite links)

Long destination names carried in crafted invite links, on the built app (relay on port
3000; cloud browser at 390 x 844 first and 360 x 740 with a CDP override for the fix
check; Melbourne time about 18:20–18:35, Tuesday 22 Dec 2026; links made with
`encodeInvite` from `client/src/data/invite.ts` in Node; garage seeded with a 2020 Test
Small car, 5 L tank, 8.0 L/100 km; build `michi-shell-9f3036334dec` first, then after the
fix `michi-shell-4dab5d810355`, CSS `index-DxYhmleQ.css`, JS `index-6wcHB2-E.js`; storage
and caches cleared at the start and end):

1. Before the fix, an 80-letter name with no spaces (`W` × 80, a town at Ballarat's
   coordinates): the invited drive opened ("You were invited to this drive.", 114 km /
   about 1 h 11 min) and the fuel popup showed. The title span measured 1,593 px in a
   390 px sheet (sheet scrollWidth 1,637), so the name ran past the close button and was
   cut. The fuel dialog had 765 px of sideways scroll (scrollWidth 1,115 in a 350 px
   dialog).
2. Before the fix at 360 x 740: the Invite sheet line "Drive to WWWW… · 114 km" measured
   1,190 px wide (sheet body sideways scroll 888 px); in this fuel-needed state the
   footer shows "Invite" and "Plan the fuel stops". A no-route link with the same kind
   of name (`N` × 80 at 141.0, -34.0) showed the fallback sheet: 80-letter heading
   1,204 px wide in a 416 px column, 376 px of sideways scroll in the sheet body and an
   844 px wide warning box, with "No route on this map" and "No driving route to NNN…
   on this map. The dev road network has Melbourne's city streets and Victoria's main
   highways and connecting roads only."
3. After the fix (bug 56, build `michi-shell-4dab5d810355`): at 360 x 740 with the
   80-letter link, the drive sheet title wrapped in a 248 px column (7 lines, 210 px
   tall), sheet and body sideways scroll 0 px, and the fuel dialog was 320 px wide with
   no sideways scroll; the Invite line wrapped in a 302 px span (6 lines), sideways
   scroll 0 px; the no-route heading wrapped in a 276 px column (5 lines), warning box
   328 px wide, sideways scroll 0 px. The page itself never scrolled sideways
   (`scrollWidth` equal to the viewport).
4. A 73-character name with spaces ("A very long invited destination name that keeps
   going on and on for fifty") opened the invited drive: title 4 lines (120 px tall),
   Invite line "Drive to … · 114 km" 2 lines (66 px), no sideways scroll. A normal
   "Ballarat" link showed the single-line title (30 px tall) and "Drive to Ballarat ·
   114 km" on one line (22 px); the fuel popup fit (320 px dialog, no sideways scroll).
   No page errors.
5. An 81-character name link was ignored by `decodeInvite`; because the tab was on an
   earlier invite drive, the app closed that drive and cleared the hash, as designed for
   a link that is no longer a valid invite.
6. Cleanup: storage and caches cleared, service worker unregistered and home reloaded
   (cache `michi-shell-4dab5d810355` rebuilt, service worker active), 0 sheets and 0
   dialogs, placeholder "Where to?", chips "Add Home" / "Add Work", signed out (account
   button "Account"), light theme, online, hash empty; relay health ok.

Checks: `npm run build` passes with service worker cache `michi-shell-4dab5d810355`
(CSS `index-DxYhmleQ.css`, JS `index-6wcHB2-E.js`); contrast gate 46 pairs, 0 failing AA;
149 Node tests unchanged from the `j` pass (CSS only; no Node test covers layout).

## Extra test pass (22 Dec 2026, user command `'`, walk-only public transport and drive notifications)

A walk-only public transport plan and the drive notifications flow end to end on the
built app (relay on port 3000; build `michi-shell-4dab5d810355`, CSS `index-DxYhmleQ.css`,
JS `index-6wcHB2-E.js`; cloud browser at 432 x 796; Melbourne time about 19:15, Tuesday
22 Dec 2026; signed in as Race A `race7269a@example.com`, with hosts Race B
`race7269b@example.com` and Race C `race7269c@example.com` each signed in in a separate
browser context; storage and caches cleared at the start and end):

1. Short public transport trip: search "Collins Street" gave 2 results (Collins Street,
   Road · Melbourne, 360 m; Little Collins Street, Street · Melbourne, 350 m). Picked
   Collins Street and chose Public transport: the sheet showed "about 5 min / arrive
   19:20", the caption "Walking is quicker than waiting for a train, tram, bus or coach
   for this short trip. About 5 min at 4.8 km/h; a straight-line estimate, not a footpath
   route.", the Leave picker, "Public transport plan: Walk 440 m to Collins Street /
   19:15–19:20 · about 5 min / Walking 440 m / On board 0 m" and the footer "Invite
   friends to this trip". No page errors. (The plan uses the chosen departure time:
   `startMin` is the selected minute, so the chosen date and time show in the leg and
   arrival times.)
2. Account notification toggle, browser permission `default`: Race A signed in ("Account:
   Race A", "race7269a@example.com · signed in with email"), button "Turn on
   notifications". A click changed the button to "Please wait…" (disabled). After 5 s no
   `/api/push` request had been sent and the permission was still `default`: the headless
   cloud browser never settles `Notification.requestPermission()` because there is no
   prompt to answer. Closing and reopening the Account sheet resets the button.
3. With notification permission granted first (Playwright grant for the origin), the
   button read "Turn on notifications". A click made `GET /api/push/key` 200 and
   `POST /api/push/subscribe` 200, and the sheet changed to "Turn off notifications" with
   "Drive notifications are on for this account. Friends can send you a drive invite even
   when Michi is closed." The relay's `push.json` gained one subscription for Race A
   (`u5a1a6aa4841f`).
4. Invite notification success path: Race B in a second browser context signed in
   ("Account: Race B"), chose Ballarat, opened "Invite friends to this drive" (live group
   room link, 113 km), typed `race7269a@example.com` and pressed "Send notification".
   `POST /api/invites/notify` returned 200; the form showed "Notification sent.", cleared
   the email field and disabled the button. A second send from Race C (Geelong) also
   showed "Notification sent." with 200. The relay kept Race A's subscription after both
   sends.
5. Turn off: reopening Account as Race A with permission granted showed "Turn off
   notifications". A click made `POST /api/push/unsubscribe` 200, the button returned to
   "Turn on notifications" with "Drive notifications are off on this device."; `push.json`
   no longer lists Race A and the browser has no push subscription. "Sign out" returned
   the "Create account" / "Sign in" tabs and the plain "Account" button.
6. Cleanup: storage and caches cleared, service worker unregistered and home reloaded
   (cache `michi-shell-4dab5d810355` rebuilt, service worker active, no push subscription),
   0 sheets and 0 dialogs, placeholder "Where to?", chips "Add Home" / "Add Work",
   signed out (account button "Account"), light theme, online, hash empty; relay health
   `{"ok":true,"rooms":0}`; the test accounts' names, sync data and the older
   subscription were unchanged.

Observed, not verified: the push event and the OS notification itself. An extra `push`
listener added to the first service worker in the cloud browser's worker list saw no
event within 6 s after the Race C send, and a headless browser cannot show an OS
notification. The relay's 200 replies mean the push service accepted both messages. The
browser permission `default` case above is a headless-browser limit, not an app fault:
real browsers show a permission prompt.

Checks: no app file changed, so the 149 Node tests, the build
(`michi-shell-4dab5d810355`) and the contrast gate (46 pairs, 0 failing AA) are unchanged
from the `k` pass and were not rerun.

## Extra test pass (22 Dec 2026, user command `j`, dark theme and the theme on load)

Dark theme, the in-place map repaint, Auto following the device and the theme on a
reload, on the built app (relay on port 3000; cloud browser at 432 x 796, screenshots
1000 x 1592 px; CSS `index-DxYhmleQ.css`, JS `index-6wcHB2-E.js`; storage cleared at the
start and end):

1. Fresh app, light device: `data-theme` = `light`, meta `#F2EFE7`, `michi.theme` empty,
   Account sheet showed Auto pressed and "Auto follows this device, which is set to light
   right now." Home map colours in the screenshot: light ground `#F2EFE7` (82,230 pixels
   within tolerance 18), no dark ground.
2. Picked Dark in Account: `data-theme` = `dark`, meta `#0E141B`, `michi.theme` = `dark`,
   inline `color-scheme` dark, body `rgb(14, 20, 27)`, Dark pressed, caption "Dark mode:
   night map and dark cards." Closed Account: the home map was dark (ground `#0E141B`
   983,710 pixels, dark motorway `#D99A3C` 18,215 pixels, dark roads `#3D4C5E`, no light
   ground). No page errors.
3. Ballarat by car in dark (102 km from you): the drive sheet showed the same plan, and
   the open map drew the night route `#5AA2FF` (9,680 pixels), night motorway 2,590
   pixels and night water `#12314D` (11,261 pixels) on dark ground (431,139 pixels).
4. Picked Light while that drive was open: `data-theme` = `light`, meta `#F2EFE7`,
   `michi.theme` = `light`, Light pressed, caption "Light mode: the daylight map and light
   cards."    Closing Account returned to the same Drive plan sheet. The map repainted in place: light ground (387,387 pixels), route `#1565D8` (its bucket
   101,240 pixels, shared with the filled button), light motorway `#FFC65C` (4,371
   pixels), no dark ground. No page errors.
5. Auto following the device: picked Auto (`michi.theme` = `auto`, caption "Auto follows
   this device, which is set to light right now."). Device emulated dark
   (`prefers-color-scheme: dark`): theme dark, meta `#0E141B`, Auto still pressed, caption
   "Auto follows this device, which is set to dark right now." Device emulated light:
   theme light, meta `#F2EFE7`, caption "...set to light right now." Emulation cleared.
6. Theme on reload (the bug): saved Dark, reloaded with a script that records
   `data-theme`, the inline `color-scheme` and the body background at every frame. From
   `readyState` `interactive` (285 ms) through `load` (312 ms) the document had no
   `data-theme` and body `rgb(242, 239, 231)` (light); the first dark sample was at
   327 ms. The light background was painted before the app applied the saved theme. This
   is bug 57 (fixed below).
7. After the fix (build `michi-shell-bf825f8a3b93`): saved Dark with the app bundle
   delayed 1.5 s in the proxy; while the bundle was still loading the screenshot was
   dark (983,708 dark pixels, 0 light pixels), and all 80 samples from document start to
   after load had `data-theme="dark"` and body `rgb(14, 20, 27)`. Saved Light with the
   device emulated dark gave `light`, meta `#F2EFE7`. Saved Auto with the device emulated
   dark gave `dark`, meta `#0E141B`, all samples dark. The app booted to the home screen
   (0 sheets, "Where to?") in dark and in light. No page errors. Observed, not changed:
   a dark-theme phone or cold cache was not tested.
8. Cleanup: storage and caches cleared, service worker unregistered and home reloaded
   (cache `michi-shell-bf825f8a3b93`, service worker active), 0 sheets and 0 dialogs,
   placeholder "Where to?", chips "Add Home" / "Add Work", signed out, light theme, meta
   `#F2EFE7`, online, hash empty; relay health ok.

Checks: 150 Node tests pass, 0 fail (new: the inline `index.html` theme script, run for
six saved/device combinations, and its place before the bundle and root); `npm run build`
passes with service worker cache `michi-shell-bf825f8a3b93`; contrast gate 46 pairs, 0
failing AA.

## Extra test pass (22 Dec 2026, user command `'` again, address search and a walk-only trip with a chosen departure)

Address search through the UI, address stops, and a walk-only public transport plan with a
chosen future date and time, on the built app (relay on port 3000; build
`michi-shell-bf825f8a3b93`, CSS `index-DxYhmleQ.css`, JS `index-6wcHB2-E.js`; cloud
browser 432 x 796; Melbourne time about 19:37–19:42 on Tue 22 Dec 2026; storage and caches
cleared at the start and end):

1. Typed "265 Union Street Brunswick West": 250 ms after typing the panel showed "1
   result": "265 Union Street | Address · Brunswick West 3055 | 5.6 km". Picked it: the
   Drive plan read "265 Union Street", "Address, Brunswick West 3055 · 5.6 km from you",
   6.3 km, about 6 min, "Uses 1.4 km of freeway. Time is worked out from road speed limits.
   No live traffic." "265 Union Street" alone gave the same single result.
2. Add stop, typed "12 Collins Street": 7 results, nearest first: 12 Collins Street, Address
   · Melbourne 3000, 510 m; then Kew 5.6 km, Williamstown 8.5 km, Preston 8.7 km, Coburg
   8.9 km, Essendon 9.5 km, Brighton 10.7 km. Picked the first: "Stops in order (1) | 1 |
   12 Collins Street"; the drive became 7.1 km, about 7 min.
3. Add stop again, typed "265 Union Street" (the destination itself) and picked it: the
   sheet accepted it, "Stops in order (2)", row 1 "12 Collins Street", row 2 "265 Union
   Street", and the drive stayed 7.1 km, about 7 min. No error. Observed, not changed: the
   app lets the destination, or a stop already in the list, be added again as a stop; the
   extra leg is 0 m and the user can remove it. The map pins for the duplicate stop were
   not checked.
4. Other search queries (all in the panel): "Collins Street 3000" gave "No match | Nothing
   called “Collins Street 3000” in this map | The dev map holds Melbourne CBD street names,
   Victorian addresses, suburbs and towns and named trails. Try a street in the CBD, an
   address with a number like 265 Union Street Brunswick West, …"; "27-31 Melville Road"
   gave 1 result (Address · Brunswick West 3055 · 6.1 km); "!!" gave "Type two letters |
   Keep typing | Search needs at least two letters." A direct Node run against the address
   fixture also matched "265 union st 3055" and "265 Union Street, Brunswick West", and
   returned nothing for the wrong postcode "265 union st 3056", "12A Collins Street" or
   "9999 Union Street Brunswick West".
5. Walk-only public transport trip: searched "Collins Street", picked it, chose Public
   transport. Sheet: "about 5 min | arrive 19:42", caption "Walking is quicker than waiting
   for a train, tram, bus or coach for this short trip. About 5 min at 4.8 km/h; a
   straight-line estimate, not a footpath route.", leg "Walk 440 m to Collins Street |
   19:37–19:42 · about 5 min"; picker 22/12/2026 and 19:37, no Now button, "15 minutes
   earlier" disabled.
6. Chosen departure on the walk-only trip: typed date 27/12/2026 (picker showed 27/12/2026
   and 19:37, Now appeared, minus enabled; clock times stayed 19:37–19:42 because the
   time of day did not change). Typed time 10:00: "about 5 min | arrive 10:05", leg
   "10:00–10:05". "15 minutes later": picker 10:15, arrive 10:20, leg "10:15–10:20".
   Typed 23:58: arrive 00:03, leg "23:58–00:03". "Now": back to 22/12/2026 19:37, arrive
   19:42, Now hidden, minus disabled. Switching to Car (480 m, about 1 min) and back to
   Public transport returned the walk-only trip; typing 10:00 today (a past time) was
   refused and kept 19:37, as designed. Observed, not changed: for a walk-only trip the
   picked date shows only in the picker field (the caption does not say "Leaves at … on
   …" as a ride plan does), and a leg that crosses midnight shows clock times only.
7. Invite on the walk-only trip: "Invite friends | Public transport to Collins Street ·
   440 m"; clicked "Share" (`navigator.share` exists in this browser): the Invite sheet
   stayed open with no message and no page error. No OS share sheet was seen.
8. Cleanup: storage and caches cleared, service worker unregistered and home reloaded
   (cache `michi-shell-bf825f8a3b93`, service worker active), 0 sheets and 0 dialogs,
   placeholder "Where to?", chips "Add Home" / "Add Work", signed out, light theme,
   online, hash empty; relay health ok.

Checks: no app file changed, so the 150 Node tests, the build
(`michi-shell-bf825f8a3b93`) and the contrast gate (46 pairs, 0 failing AA) are unchanged
from the `j` pass and were not rerun. One direct Node query script against the saved
fixtures was run from `/tmp` (not added to the repo).

## Extra test pass (22 Dec 2026, user request: reject a stop that is already on the drive)

The destination or an existing stop added again as a stop, on the built app (relay on
port 3000; build `michi-shell-16b2f38c7beb`, CSS `index-fwEPDvEk.css`, JS
`index-CdmOXDxk.js`; cloud browser 432 x 796 and 360 x 740; storage and caches cleared at
the start and end):

1. Ballarat as destination: 113 km, about 1 h 10 min, 0 stops.
2. Add stop, Geelong: stop 1 Geelong, 160 km, about 1 h 52 min, 1 marker.
3. Add stop, Geelong again: the results list and the picker stayed open; the results
   panel showed "Geelong is already stop 1." with `role="status"`; stops stayed 1
   Geelong, the route stayed 160 km, about 1 h 52 min, 1 marker; no new stop row.
4. Picked Ballarat (the destination) in the same picker: the message changed to
   "Ballarat is already the destination."; stops stayed 1 Geelong and the route stayed
   160 km.
5. Typed "Bend": the message cleared and 7 results showed (Bend of Islands, Bendigo
   Bushland Trail, Bendigo Creek Trail, Bendigo, and so on). Escape closed the results
   and the picker (placeholder "Where to?", stops 1 Geelong, 160 km); "Add stop"
   reopened with an empty field and no message.
6. Add stop, Bendigo: stop 2 Bendigo, 378 km, about 4 h 15 min, 2 markers. Add stop,
   Bendigo again: "Bendigo is already stop 2.", stops stayed 2, route 378 km, 2 markers.
   After the CSS margin fix the message box at 432 px was x 16, 400 px wide, 39 px tall
   (`.results .results__notice` margin 0 16px 8px, background `rgb(255, 243, 214)`).
   Before the margin fix, at 360 x 740, the message filled the panel width and the page
   had 0 px sideways overflow (scrollWidth 360 = window width).
7. Add stop, Warrnambool: stop 3 Warrnambool, 723 km, about 8 h 3 min, 3 markers; no
   message. No page errors.
8. Cleanup: storage and caches cleared, service worker unregistered and home reloaded
   twice (cache `michi-shell-16b2f38c7beb`, CSS `index-fwEPDvEk.css`, JS
   `index-CdmOXDxk.js`, service worker active and controlling), 0 sheets and 0 dialogs,
   placeholder "Where to?", chips "Add Home" / "Add Work", signed out, light theme, meta
   `#F2EFE7`, online, hash empty; relay health ok.

Checks: 151 Node tests pass, 0 fail (new: `findOnDrive` and `alreadyOnDriveText` in
`addresses.test.ts` for the destination, stop 1 and stop 2, a new place and coordinates
with another id); `npm run build` passes with service worker cache
`michi-shell-16b2f38c7beb`; contrast gate 46 pairs, 0 failing AA. Not checked: a physical
phone or an invite drive with duplicate stops.

## Extra test pass (22 Dec 2026, user command `;`, chosen departure with stops, 20 long stop names, back roads fuel stops, LPG failure and duplicate account email)

Public transport chosen departure while editing stops, a 20-stop long-name invite at
360 px, fuel stops with "Prefer back roads", LPG cars that can or cannot plan fuel stops,
and creating an account with an existing email, on the built app (relay on port 3000;
build `michi-shell-16b2f38c7beb`, CSS `index-fwEPDvEk.css`, JS `index-CdmOXDxk.js`; cloud
browser 390 x 844 for the departure and back-road fuel checks, 360 x 740 for the 20-stop
sheet, and the session's default width for the Garage and Account checks; storage and
caches cleared at the start and end):

1. Public transport departure with stops: Ballarat Car 113 km / about 1 h 10 min; Public
   transport left now at 20:26, "about 1 h 46 min | arrive 22:12", picker 22/12/2026
   20:26, no Now, minus disabled. Typed date 24/12/2026: caption "Leaves at 20:26 on Thu
   24 Dec 2026", Now appeared, minus enabled, same arrive 22:12. Typed time 09:15:
   "Leaves at 09:15 on Thu 24 Dec 2026", about 2 h 5 min, arrive 11:20, leg "Walk 250 m
   to Town Hall Station | 09:15–09:18"; "15 minutes later" gave 09:30, about 1 h 50 min,
   arrive 11:20, train "Sunbury towards Sunbury Station" boarded 09:34.
2. Add stop Geelong: stop 1 Geelong, "about 4 h 18 min | arrive 13:48", caption still
   "Leaves at 09:30 on Thu 24 Dec 2026", picker 24/12/2026 09:30, Now present, 9 legs
   starting "Walk 250 m to Town Hall Station | 09:30–09:33". Switch to Car: 160 km /
   about 1 h 52 min, stop kept, "Uses 59.9 km of freeway." and no picker; back to Public
   transport: same "about 4 h 18 min | arrive 13:48", "Leaves at 09:30 on Thu 24 Dec
   2026", stop kept. "15 minutes later": 09:45, "about 4 h 3 min | arrive 13:48", legs
   now start "Walk 380 m to Flinders Street Station | 09:45–09:50". Remove stop: 0
   stops, "about 2 h 3 min | arrive 11:48", caption still "Leaves at 09:45 on Thu 24 Dec
   2026", picker 24/12/2026 09:45. Observed, not changed: on the Geelong stop the
   itinerary walks 850 m "to Geelong" (10:45–10:56) and then 850 m "to Geelong Station"
   (10:56–11:06) before the next train, because the stop is the town point.
3. Add stop Port Campbell: the no-route sheet showed with the picker still 24/12/2026
   09:45 and Now; removing Port Campbell restored the plan "Leaves at 09:45 on Thu 24
   Dec 2026", about 2 h 3 min, arrive 11:48. New destination Geelong picked in the search
   bar: reset to "Leaves now at 20:27", picker 22/12/2026 20:27, no Now, minus disabled,
   about 1 h 56 min, arrive 22:23, 0 stops.
4. 20-stop invite with long names: link of 2,838 characters, 20 stops with 80-character
   names (ten with spaces, ten without), Ballarat destination. Drive 593 km / about 7 h
   47 min, 20 stop rows, 20 waypoint markers, "This route has the most stops it can hold
   (20).", Add stop disabled. Stop names wrapped to 3 lines (218 px wide, 60 px tall),
   page scrollWidth 360 = window width, sheet 360 px wide, footer "Invite friends to
   this drive" at 660–726 px stayed visible while the sheet body scrolled (scrollHeight
   2232, client 264). The travel-mode chips extend past 360 px inside their own
   horizontal scroll row (as designed). No page errors.
5. Fuel stops with "Prefer back roads": seeded small car 5 L tank, 10.0 L/100 km,
   Unleaded 91. Ballarat popup: "One tank is not enough", full tank about 50.0 km, 113
   km uses 11.3 L, "Michi found 3 stations selling Unleaded 91..."; "Not now" left the
   warning and "Show the fuel stop plan", footer "Invite" / "Plan the fuel stops", 0
   markers. Back roads switch on: 167 km / about 2 h 8 min, "Uses 2.4 km of freeway.",
   popup reopened: 167 km uses 16.7 L, "Michi found 6 stations selling Unleaded 91...";
   "Plan the stops" listed 6 stops: 22.1 km 24Xpress Taylors Lakes (2.2 L, $3.97), 28.0
   km United Hillside (0.6 L, $1.08), 40.7 km SHELL REDDY EXPRESS THOROUGHBRED (1.3 L,
   $2.33), 48.4 km Toolernvale General Store (0.8 L, $1.49), 93.0 km Tylden General
   Store (4.5 L, $8.69), 126 km Metro petroleum Daylesford (3.3 L, $6.46); "Fuel bought
   on the way: $24.01"; 6 markers; no Show button. Back roads off: popup reopened with
   3 stations; "Plan the stops" listed the 3 direct stops: 8.4 km Burk Kingsville (0.8
   L, $1.50), 43.9 km 7-Eleven Melton South (3.5 L, $6.53), 77.9 km mobil ballan
   westbound (3.4 L, $6.77), total $14.80, 3 markers; caption "Uses 102 km of freeway."
6. LPG failure and Garage: a seeded 6 L, 12.0 L/100 km LPG car had 3 LPG stops on the
   direct route ($9.29) and failed on back roads with "No station selling Liquefied
   Petroleum Gas with a published price is within reach of the fuel left (about 50 km),
   so Michi cannot plan fuel stops for this drive." in the popup (only "Close") and in
   the drive sheet (no Show button, 0 stops, 0 markers, footer only "Invite friends to
   this drive"). Then a real catalogue car was added through Garage: searched "Falcon",
   picked "2014 Ford Falcon | LPG · 11.7 L/100 km", tank 6 L, "Add to garage"; the row
   read "2014 Ford Falcon Active | LPG · 11.7 L/100 km · 6 L tank · about 51.3 km on a
   full tank" and storage held fuel LPG. Ballarat direct popup: about 51.3 km, 113 km
   uses 13.3 L of Liquefied Petroleum Gas, 3 stations; stops: 13.2 km Astron Brooklyn
   South (1.5 L, $1.52), 56.7 km APCO Bacchus Marsh (5.1 L, $5.09), 77.9 km mobil
   ballan westbound (2.5 L, $2.45), 3 markers. Back roads: 167 km / about 2 h 8 min,
   popup failure "No station selling Liquefied Petroleum Gas with a published price is
   within reach of the fuel left (about 51 km), so Michi cannot plan fuel stops for this
   drive.", only "Close"; after Close the sheet showed the same failure in the warning,
   no Show button, 0 stops, 0 markers. No sideways overflow; no page errors.
7. Service worker update (not checked): with the old worker active and controlling
   (cache `michi-shell-16b2f38c7beb`) and saved state (Home Carlton by Add Home, dark
   theme, a garage car), the built `client/dist/sw.js` cache name was temporarily
   changed to `michi-shell-testnew1` and the page reloaded. The page kept dark theme,
   Home and garage on reload, and a page `fetch('/sw.js')` returned the new file (200),
   but the worker did not update: `registration.update()` rejected with "TypeError:
   Failed to update a ServiceWorker for scope ('https://lkuwu9td5l-3000.agent37.app/')
   with script ('https://lkuwu9td5l-3000.agent37.app/sw.js'): A bad HTTP response code
   (401) was received when fetching the script." Worker update requests bypass the
   local request proxy and reach the preview host directly, which answers 401
   `invalid_api_key` (known preview limit). No controllerchange and no self-reload
   happened; the cache stayed `michi-shell-16b2f38c7beb`. The built sw.js was restored
   from a backup and rebuilt (`michi-shell-16b2f38c7beb`, 24 files). Not checked: the
   new-build worker update path in a browser.
8. Account with an existing email: Account → Create account, name "Dup Tester", email
   `race7269a@example.com`, password `michi-pass-7269`; submit showed the field error
   (role alert) "An account with that email already exists. Sign in instead.", the
   button returned to "Create account" (enabled), the three field values stayed, and
   the Account button still read "Account" (signed out). Switching to Sign in cleared
   the error and kept the email; the name field disappeared. Observed, not changed:
   focus was on the page body after the failed submit. No page errors.
9. Cleanup: storage and caches cleared, service worker unregistered and home reloaded
   (cache `michi-shell-16b2f38c7beb`, SW active and controlling), 0 sheets and 0
   dialogs, placeholder "Where to?", chips "Add Home" / "Add Work", signed out, light
   theme, meta `#F2EFE7`, online, hash empty, localStorage empty; relay health ok.

Checks: no app file changed (the built `client/dist/sw.js` was edited for the update
check, then restored from a backup and rebuilt with the same cache
`michi-shell-16b2f38c7beb`), so the 151 Node tests, the build and the contrast gate
(46 pairs, 0 failing AA) are unchanged from the duplicate-stop pass; the build was rerun
after restoring and gave the same cache. No app bug found.

## Extra test pass (22 Dec 2026, user command `'` again, two-tab account sync and walk-only transit with stops)

Two tabs open at once signing in, signing out and signing in again through the shared
account, and a walk-only public transport trip with a chosen departure and ordered
stops, on the built app (relay on port 3000; build `michi-shell-16b2f38c7beb`, CSS
`index-fwEPDvEk.css`, JS `index-CdmOXDxk.js`; cloud browser with two pages in one browser
context, 390 x 844 for the public transport sheet; storage and caches cleared at the
start and end):

1. Before sign-up: local data was Home Carlton (added through Add Home), a garage car
   (seeded) and no account. Page 1 and a second tab (page 2, opened before the sign-up)
   both showed "Account", chips "Home" / "Add Work", Home Carlton and 1 car.
2. Page 1 created an account in Account → Create account: name "Tab Tester", email
   `twotab7269@example.com`, password `michi-pass-7269`. The reply was 201; page 1's
   Account sheet changed to the signed-in view ("Tab Tester", Save name / Sign out) and
   its Account button read "Account: Tab Tester"; `michi-account-sync` held Tab Tester
   and `michi-group-name` became Tab Tester.
3. Page 2, without a reload, showed "Account: Tab Tester", the shared account name, the
   group name Tab Tester, chips "Home" / "Add Work", Home Carlton and 1 car. The two
   tabs' sync writes raced (PUT `/api/auth/sync` 200, 409, 409, 200); a signed-in GET
   then returned 200, rev 2, Home Carlton and 1 car.
4. Sign-out from page 2: its Account sheet showed the Create account / Sign in tabs and
   its Account button read "Account"; page 1, without a reload, also showed "Account"
   and its open Account sheet (signed-in view) changed to the Create account / Sign in
   form. Home Carlton and the car stayed in both tabs; `michi-group-name` stayed
   "Tab Tester".
5. Sign-in again on page 2 (a new Account form starts on Create account, so the Sign in
   tab was chosen): login 200; page 2 showed the signed-in view "Tab Tester"; page 1,
   with its Account sheet still open, changed from the Create-account form to the
   signed-in view "Tab Tester" and its button read "Account: Tab Tester", without a
   reload.
6. Sign-out on page 1: page 1's Account sheet returned to its tabs (Create account
   selected); page 2, without a reload, returned to its tabs (Sign in selected) and its
   button read "Account"; logout 200; Home Carlton and the car stayed; no page errors.
   Observed, not changed: after sign-out the saved group name stays "Tab Tester".
7. Walk-only public transport with stops (390 x 844): Collins Street on Public
   transport was a walk-only trip: "about 5 min | arrive 20:50", caption "Walking is
   quicker than waiting for a train, tram, bus or coach for this short trip. About
   5 min at 4.8 km/h; a straight-line estimate, not a footpath route.", leg "Walk 440 m
   to Collins Street | 20:45–20:50 · about 5 min", Walking 440 m / On board 0 m, picker
   22/12/2026 20:45. Chosen departure 24/12/2026 09:15: arrive 09:20, leg 09:15–09:20,
   picker 24/12/2026 09:15 (the walk-only caption does not show the date, as already
   recorded).
8. Add stop Flinders Lane (only result "Flinders Lane | Street · Melbourne | 80 m"):
   stop 1 Flinders Lane; "about 7 min | arrive 09:22"; caption walk-only about 7 min;
   legs "Walk 100 m to Flinders Lane | 09:15–09:16 · about 1 min" and "Walk 460 m to
   Collins Street | 09:16–09:22 · about 6 min"; Walking 550 m / On board 0 m; picker
   24/12/2026 09:15.
9. Add stop Spring Street: stops Flinders Lane and Spring Street; "about 25 min |
   arrive 09:40"; caption walk-only about 25 min; legs "Walk 100 m to Flinders Lane |
   09:15–09:16", "Walk 1.1 km to Spring Street | 09:16–09:30 · about 14 min", "Walk
   800 m to Collins Street | 09:30–09:40 · about 10 min"; Walking 2.0 km / On board
   0 m; picker 24/12/2026 09:15.
10. Add stop St Kilda (first result "St Kilda | Suburb · Victoria | 5.4 km"): stops
    Flinders Lane, Spring Street, St Kilda; "about 1 h 32 min | arrive 10:47"; the
    caption switched to "Leaves at 09:15 on Thu 24 Dec 2026. Times are from the saved
    Weekday, 15 Dec 2026 timetable. Walking legs are straight-line estimates at 4.8
    km/h, not footpath routes. No live delays."; itinerary: Walk 100 m Flinders Lane
    09:15–09:16, Walk 1.1 km Spring Street 09:16–09:30, Walk 260 m Parliament
    Station/Nicholson St #10 09:30–09:34, Tram 96 towards Acland St #139 board 09:36
    get off 10:08 Canterbury Rd/Fitzroy St #133, Walk 710 m to St Kilda 10:08–10:17,
    Walk 230 m Waterloo Cres/Barkly St 10:17–10:20, Bus 246 board 10:21 get off 10:34
    Swan St/Punt Rd, Walk 180 m Richmond Station 10:34–10:36, Train Lilydale board
    10:39 get off 10:42 Parliament Station, Walk 440 m to Collins Street 10:42–10:47;
    Walking 3.0 km / On board 13.8 km; picker 24/12/2026 09:15; page width 390 = window
    width. Observed, not changed: each leg's distance is rounded to 10 m on its own, so
    the displayed legs "100 m" + "460 m" total "Walking 550 m". No page errors.
11. Cleanup: storage and caches cleared, service worker unregistered and home reloaded
    (cache `michi-shell-16b2f38c7beb`, SW active and controlling), 0 sheets and 0
    dialogs, placeholder "Where to?", chips "Add Home" / "Add Work", signed out, light
    theme, meta `#F2EFE7`, online, hash empty, localStorage empty; relay health ok.

Checks: no app file changed, so the 151 Node tests, the build
(`michi-shell-16b2f38c7beb`) and the contrast gate (46 pairs, 0 failing AA) are unchanged
from the `;` pass and were not rerun. No app bug found. One test account
`twotab7269@example.com` (name "Tab Tester") was created on the relay for the two-tab
check.

## Extra test pass (22 Dec 2026, user command `'` again, short landscape screens)

Short landscape phone viewports, untried before (earlier passes used 360–432 px widths
and 740–844 px heights). Built app through the relay on port 3000; new build after bug 59
and bug 60 (cache `michi-shell-f2a1bbef87da`, CSS `index-Lk95AX_X.css`, JS
`index-Ngqmo1sG.js`); cloud browser with CDP viewport overrides at 568 x 320, 740 x 360
and 390 x 844; storage empty and cleared at the end. Ballarat on Public transport each
time.

1. Before the fix, at 568 x 320: the drive sheet was 192 px tall (60% cap), head 100,
   body 12 (scrollHeight 868), footer 66. The December 2026 calendar (5 weeks) was at top
   8, bottom 330 (10 px below the viewport; last day 27 Dec 2026 at 277–325). After five
   "Next month" presses, May 2027 (6 weeks) was 370 px tall at top 8, bottom 378 (58 px
   below); its last row (Mon 31 May 2027, top 325, bottom 373, center y 349) was outside
   the 320 px viewport, `elementFromPoint` at its center returned null, `overflow-y` was
   `visible`, the popup scrollTop stayed 0 after a wheel, and the page scrollHeight was
   320 (no page scroll).
2. After the fix, 568 x 320: sheet top 80, height 240 (computed max-height
   `calc(100% - 80px)`), head 100, body 60 (scrollHeight 868), footer 66, close button
   94–142, 0 px sideways overflow. The December 2026 calendar opened at top 8, bottom
   312, height 304 (max-height 304 px, `overflow-y: auto`, scrollHeight 320, clientHeight
   302). Escape closed it and focus returned to "Pick a date".
3. May 2027 at 568 x 320: popup top 8, bottom 312, height 304, scrollHeight 368,
   clientHeight 302; last day again at top 325 below the viewport. A wheel inside the
   popup moved scrollTop to 66 and the popup stayed open; 31 May then sat at 259–307 with
   its center at y 283, `elementFromPoint` hit `BUTTON.leave-picker__day`, and a click
   picked it: the popup closed, the date field read `31/05/2027`, time 20:54, caption
   "Leaves at 20:54 on Mon 31 May 2027. Times are from the saved Weekday, 15 Dec 2026
   timetable..." plus "The saved timetable covers 9 Dec 2026 to 14 Mar 2027. This date is
   outside that window, so check times before you travel." and summary "about 1 h 58 min |
   arrive 22:52".
4. Keyboard at 568 x 320: May 2027 open, focus on Fri 28 May 2027 (focus scrolled the
   popup 14 px), then 3 Tab presses reached Mon 31 May 2027, scrolled the popup to 66
   and kept it open; the last day sat at 259–307. Enter picked `31/05/2027`, closed the
   popup and returned focus to "Pick a date". A 568 x 320 screenshot showed the calendar
   scrolled to its last row (31 circled) with the Ballarat summary and date field behind
   it.
5. 740 x 360: sheet top 80, height 280 (max-height `calc(100% - 80px)`), head 100, body
   100, footer 66. May 2027 calendar (after five "Next month" presses) top 8, bottom 352,
   height 344 (max-height 344 px, scrollHeight 368, clientHeight 342); a wheel inside
   moved scrollTop to 26, the popup stayed open and the last day sat at 299–347 (center
   y 323, inside the viewport).
6. 390 x 844 regression: sheet top 338, height 506, computed max-height 60%, body 326
   (scrollHeight 986), footer 66. December 2026 calendar top 249, bottom 571, height 322
   (max-height 828 px, scrollHeight 320 = clientHeight 320, no internal scroll). A click
   on Thu 24 Dec 2026 picked it: date `24/12/2026`, time 20:56, caption "Leaves at 20:56
   on Thu 24 Dec 2026...", focus returned to "Pick a date", 0 px sideways overflow.
   Opening the calendar again and wheeling over the sheet body closed the calendar (focus
   on BODY, the known popup-close focus behaviour).
7. Cleanup: CDP overrides cleared, storage and caches cleared, worker unregistered and
   home reloaded; cache `michi-shell-f2a1bbef87da` (CSS `index-Lk95AX_X.css`, JS
   `index-Ngqmo1sG.js`), worker active and controlling, 0 sheets/dialogs, placeholder
   "Where to?", chips "Add Home" / "Add Work", signed out, light theme, meta `#F2EFE7`,
   online, hash empty, localStorage empty. No page errors.

Checks: `cd client && npm test` 151 pass, 0 fail; `npm run build` passes with cache
`michi-shell-f2a1bbef87da`; contrast gate 46 pairs, 0 failing AA. Bugs 59 and 60 fixed in
`client/src/components/TravelControls.tsx` and `client/src/styles/app.css`. Not checked:
a physical phone or a real touch drag inside the scrolled calendar; the 6-week month in
a viewport shorter than 320 px; safe-area cutouts in landscape.

## Extra test pass (22 Dec 2026, user command `'` again, fuel stops with an ordered stop and the fuel popup on a short screen)

Fuel planning on a drive with an ordered stop, changing stops, back roads and a long
station gap, plus the fuel popup at 568 x 320. Built app through the relay on port 3000
(cache `michi-shell-f2a1bbef87da`, CSS `index-Lk95AX_X.css`, JS `index-Ngqmo1sG.js`),
390 x 844 then 568 x 320, storage and caches empty at the start and cleared at the end.
Garage: searched "falcon", picked the first row "2015 Ford Falcon XR6 Sprint | Unleaded
91 · 12.8 L/100 km", tank 5 L, no nickname, "Add to garage"; the garage row was Active
"Unleaded 91 · 12.8 L/100 km · 5 L tank · about 39.1 km on a full tank".

1. Ballarat, Car (113 km, about 1 h 10 min, uses 14.5 L of Unleaded 91): the popup read
   "One tank is not enough" / "Your 2015 Ford Falcon XR6 Sprint holds 5 L and uses about
   12.8 L/100 km, so a full tank goes about 39.1 km. The drive to Ballarat is 113 km and
   uses 14.5 L of Unleaded 91." / "Michi found 3 stations selling Unleaded 91 along the
   way, each within reach on the fuel left. It picks the cheapest option at each stop
   and tops up there." with "Not now" and "Plan the stops" (focused). "Plan the stops"
   listed 3 fuel stops: Burk Kingsville, 88-94 Williamstown Road, Kingsville, 3012,
   Unleaded 91 179.3 c/L, 8.4 km along, 1976 m off route, Put in 1.1 L for $1.92;
   7-Eleven Melton South, 10 Coburns Road, Melton South, 3338, 183.9 c/L, 43.9 km along,
   1357 m off route, Put in 4.5 L for $8.35; mobil ballan westbound, 6511 western fwy,
   Ballan, 3342, 198.9 c/L, 77.9 km along, 69 m off route, Put in 4.4 L for $8.66.
   Total "Fuel bought on the way: $18.94."; the sheet warning showed "This drive uses
   14.5 L of Unleaded 91; the tank holds 5 L." and no "Show the fuel stop plan" button.
2. Add stop Geelong (160 km, about 1 h 52 min, 20.5 L): the sheet behind showed the
   warning with "Show the fuel stop plan", and the popup opened again: "...The drive to
   Ballarat is 160 km and uses 20.5 L of Unleaded 91." / "Michi found 6 stations...".
   "Plan the stops" listed 6 stops in order along the 160 km route: 1 Burk Kingsville
   8.4 km (1976 m off route, 1.1 L, $1.92); 2 APCO Hoppers Crossing, 178 Morris Road,
   Hoppers Crossing, 3030, 181.9 c/L, 26.1 km, 1491 m off route, 2.3 L, $4.13;
   3 metro petroleum corio, 446-450 Princes Highway, CORIO, 3214, 181.9 c/L, 62.9 km,
   25 m off route, 4.7 L, $8.55; 4 METRO-AMPOL, 1735 Midland Highway, BANNOCKBURN,
   3331, 182.9 c/L, 93.0 km, 29 m off route, 3.9 L, $7.06; 5 Meredith Roadhouse,
   26 Wallace Street, Meredith, 3333, 183.9 c/L, 119 km, 24 m off route, 3.3 L, $6.06;
   6 APCO Main Rd - Ballarat, 523 Main Road, Ballarat, 3350, 181.3 c/L, 157 km, 28 m
   off route, 0.4 L, $0.67. Total "Fuel bought on the way: $28.40."; stop 1 Geelong
   stayed; summary 160 km / about 1 h 52 min.
3. Remove Geelong: the direct-route popup opened again with the 113 km text and
   "Michi found 3 stations..."; "Plan the stops" restored the same 3 stops and $18.94,
   with 0 stops and 113 km.
4. Add Geelong again and accept: the same 6 stops and $28.40 as step 2.
5. "Prefer back roads" on with Geelong (189 km, about 2 h 22 min, uses 24.2 L): the
   popup opened with only "Close" (focused) and the failure text "No station selling
   Unleaded 91 with a published price is within reach of the fuel left (about 39 km),
   so Michi cannot plan fuel stops for this drive."; the sheet behind showed the same
   failure in the warning, no "Show the fuel stop plan" button, 0 fuel stops, and stop 1
   Geelong stayed. A Node check with the same fixture data gave the route 189.2 km with
   111 U91 stations within 2 km of the route; the planner filled to 5 L at 9.1 km,
   29.0 km and 40.8 km, 7-Eleven Wyndham Vale at 40.79 km was the last station before
   the gap and BP Geelong Ring Road Southbound at 92.07 km the next (a 51.3 km gap),
   longer than the 39.1 km tank, so no plan can cross it and the failure is correct.
6. Back roads off: the 160 km popup opened again ("Michi found 6 stations..."); "Plan
   the stops" restored the same 6 stops, $28.40, stop 1 Geelong and 160 km.
7. Fuel popup at 568 x 320: the sheet was 240 px tall (top 80; head 100, body 60 with
   scrollHeight 1566, footer 66; max-height `calc(100% - 80px)`). Removing Geelong
   opened the direct-route popup: 280 px tall (top 20, bottom 300; max-height 100%,
   overflow-y auto, scrollHeight 359, clientHeight 280); initial focus on "Plan the
   stops" had already scrolled it to scrollTop 79, so the top icon was out of view and
   "Not now" and "Plan the stops" sat at 234–282 inside the viewport, both hit-testing
   as buttons; more wheel scrolling did not move scrollTop. Clicking "Plan the stops"
   closed the popup to the 3-stop direct plan (113 km, about 1 h 10 min, 0 stops, 0 px
   sideways overflow). A 568 x 320 screenshot showed the popup with the title, both
   paragraphs and both buttons.
8. Cleanup: CDP override cleared, storage and caches cleared, worker unregistered and
   home reloaded; cache `michi-shell-f2a1bbef87da` (CSS `index-Lk95AX_X.css`, JS
   `index-Ngqmo1sG.js`), worker active and controlling, 0 sheets/dialogs, placeholder
   "Where to?", chips "Add Home" / "Add Work", signed out, light theme, meta `#F2EFE7`,
   online, hash empty, localStorage empty. No page errors.

Checks: no app file changed, so the 151 Node tests, the build
(`michi-shell-f2a1bbef87da`) and the contrast gate (46 pairs, 0 failing AA) are unchanged
from the short-screen pass and were not rerun. No app bug found. Observed, not changed:
the displayed stop costs add up to 1 cent less than the total (direct $18.93 vs $18.94;
via Geelong $28.39 vs $28.40) because each cost is rounded for display.

## Extra test pass (22 Dec 2026, user command `'` again, apostrophes in search)

Search names with an apostrophe typed without it, with a straight or curly apostrophe,
or with a space for it. Before the fix (cache `michi-shell-f2a1bbef87da`, 390 x 844):
"abeckett", "ashbys", "flat trackn", "12 abeckett street coburg" and "12 oconnor street"
each showed "No match" (for the first: "Nothing called “abeckett” in this map"), while
"a'beckett" gave "A'Beckett Street | Street · Melbourne | 1.1 km", "ashby's" gave
"Ashby's Track | Track · Victoria | 110 km", "flat track’n" gave "Flat Track’n | Trail ·
Victoria | 159 km", "12 a'beckett street coburg" gave "12 A'Beckett Street | Address ·
Coburg | 9.1 km", and "12 a beckett street coburg" (space) also gave 12 A'Beckett
Street.

Bug 61 fixed in `client/src/data/streets.ts` and `client/src/data/addresses.ts`; new
tests in `client/tests/cars.test.ts` and `client/tests/addresses.test.ts`. After the fix
(cache `michi-shell-87cfcb3d7c81`, CSS `index-Lk95AX_X.css`, JS `index-EHvLwXpK.js`,
390 x 844):

1. "abeckett" and "a'beckett" gave 1 result: "A'Beckett Street | Street · Melbourne |
   1.1 km".
2. "ashbys" and "ashby's" gave 1 result: "Ashby's Track | Track · Victoria | 110 km".
3. "flat trackn" and "flat track’n" gave 1 result: "Flat Track’n | Trail · Victoria |
   159 km".
4. "oconnors", "o'connors" and "o connors road" gave 1 result: "O'Connors Road | Track ·
   Victoria | 37.4 km".
5. "12 abeckett street coburg", "12 a'beckett street coburg" and "12 a beckett street
   coburg" each gave 1 result: "12 A'Beckett Street | Address · Coburg | 9.1 km".
6. "12 oconnor street" gave 5 results, starting with "12 O'Connor Street | Address ·
   Brunswick East | 4.8 km", then Reservoir (12.2 km), Horsham (275 km) and Nyah West
   (327 km).
7. Unchanged: "st kilda" gave 5 results ("St Kilda | Suburb · Victoria | 5.4 km" first,
   then "St Kilda Road | Cycleway", "St Kilda Road | Main road", "St Kilda West");
   "12 collins street melbourne" gave "12 Collins Street | Address · Melbourne 3000 |
   510 m"; "ballarat" gave 5 results (Ballarat first); "a-" and "!!" showed "Type two
   letters" / "Keep typing"; "zzzz" showed "No match" / "Nothing called “zzzz” in this
   map"; Escape closed the panel and cleared the field.
8. Picking "12 A'Beckett Street" opened the drive sheet with title "12 A'Beckett
   Street", subtitle "Address, Coburg · 9.1 km from you", summary "12.5 km | about
   12 min", 0 px sideways overflow; closing the plan left the home screen (0 sheets,
   placeholder "Where to?", chips "Add Home" / "Add Work").
9. Cleanup: CDP override cleared, storage and caches cleared, worker unregistered and
   home reloaded; cache `michi-shell-87cfcb3d7c81` (CSS `index-Lk95AX_X.css`, JS
   `index-EHvLwXpK.js`), worker active and controlling, 0 sheets/dialogs, light theme,
   meta `#F2EFE7`, online, hash empty, localStorage empty. No page errors.

Checks: `cd client && npm test` 153 pass, 0 fail (new tests in `cars.test.ts` and
`addresses.test.ts`); `npm run build` passes with cache `michi-shell-87cfcb3d7c81`;
contrast gate 46 pairs, 0 failing AA. Bug 61 fixed in `client/src/data/streets.ts` and
`client/src/data/addresses.ts`. Not checked: a physical phone; group names with an
apostrophe (live group drives cannot be browser-tested here); the car list has no
apostrophe names.

## Extra test pass (22 Dec 2026, user command `'` again, no-route trail sheet)

Test a named trail that has no driving route: search "great dividing range track",
switch travel modes, add and remove a stop on the no-route sheet, and check focus,
Escape and the travel-mode chip row. Before the fixes (build
`michi-shell-87cfcb3d7c81`, 390 x 844):

1. "great dividing range track" gave 1 result: "Great Dividing Range Track | Track ·
   Victoria | 191 km". Picking it opened the drive sheet with focus on "Close drive
   plan" and the Car no-route error: "No driving route to Great Dividing Range Track
   on this map. The dev road network has Melbourne's city streets and Victoria's main
   highways and connecting roads only."
2. Road bike gave "No road bike route to Great Dividing Range Track on the saved map.
   Road bikes stay on roads and sealed paths, and rough tracks, steps and
   motorway-only links are left out." Walk gave a route: "282 km | about 56 h 29 min"
   with "Time assumes a 5 km/h walking pace. Uses footpaths, shared paths, hiking
   tracks and roads, and leaves out motorways. Tracks and paths are preferred to main
   roads." Mountain bike gave "303 km | about 18 h 54 min" with "Time assumes a 16 km/h
   average. Uses cycleways, shared paths, named tracks and trails, and leaves out
   motorways and footways where bikes are not allowed. Trails are preferred to main
   roads." Public transport gave "No train, tram, coach or bus stop within 2.5 km of
   Great Dividing Range Track on the saved timetable."
3. From the Car error sheet, "Add stop" opened the "Add a stop" search over the sheet
   (results panel top 432, sheet top 437); "ballarat" gave 5 results (Ballarat
   first); picking Ballarat added stop "Ballarat" and changed the error to "No
   driving route to Great Dividing Range Track through Ballarat on this map. ...".
   Removing the stop restored the error without "through Ballarat".
4. Bug 62 (before fix): after picking Ballarat, focus was `BODY`; Escape left the sheet
   open (1 sheet); Tab went to "Compass: north is up" outside the sheet. After removing
   the stop, focus was `BODY`; Escape left the sheet open; Tab went to the activity
   chip row (not the close button).
5. Bug 63 (before fix): the chip row (scrollWidth 618, clientWidth 362, viewport x
   14–376) was scrolled to its right end (`scrollLeft` 256) to click Walk. The new walk
   sheet opened with `scrollLeft` 0; its selected "Walk" chip was at x 378–465 (outside
   the row), so no chip appeared selected in the screenshot.

Bugs 62 and 63 fixed in `client/src/screens/MapScreen.tsx` and
`client/src/components/TravelControls.tsx`. After the fixes (cache
`michi-shell-ef4713763934`, CSS `index-Lk95AX_X.css`, JS `index-Br9MoktA.js`, 390 x
844):

1. After adding Ballarat on the no-route sheet: error with "through Ballarat", stop
   "Ballarat", focus "Close drive plan" inside the sheet; Escape closed the sheet (0
   sheets; placeholder "Where to?"; chips "Add Home" / "Add Work").
2. After removing the stop: error without "through Ballarat", stops empty, focus
   "Close drive plan"; Escape closed the sheet.
3. After scrolling the error chip row to the right end and choosing Walk: walk sheet
   "282 km | about 56 h 29 min" with focus "Close drive plan"; chip row `scrollLeft` 89
   and "Walk" at x 289–376 inside the row (14–376), fully visible; screenshot checked.
4. Public transport from the walk sheet gave the "within 2.5 km" error with the
   departure picker and focus "Close drive plan"; chip row `scrollLeft` 256 and
   "Public transport" at x 217–376, fully visible; screenshot checked.
5. Switching from the public transport error sheet to Walk gave the walk route with
   "Walk" at x 289–376, fully visible. Tab from the Walk chip went Car, Mountain bike,
   Road bike, Walk, Public transport, Add stop, all in the sheet. Escape closed the
   sheet (0 sheets).
6. 0 px sideways overflow in each sheet state; no page errors. Cleanup: CDP override
   cleared, storage and caches cleared, worker unregistered and home reloaded; cache
   `michi-shell-ef4713763934` (CSS `index-Lk95AX_X.css`, JS `index-Br9MoktA.js`),
   worker active and controlling, 0 sheets/dialogs, light theme, meta `#F2EFE7`,
   online, hash empty, localStorage empty.
7. Observed, not changed: on the public transport error sheet the caption under the
   title still says "Drive plan".

Checks: `cd client && npm test` 153 pass, 0 fail; `npm run build` passes with cache
`michi-shell-ef4713763934`; contrast gate 46 pairs, 0 failing AA. No new Node tests:
both fixes are React focus and layout behaviour that need a browser page. Not checked:
a physical phone or keyboard; a second stop on the no-route sheet; adding a stop on the
public transport error sheet; an invite link opened in Walk or Public transport mode;
sheets narrower than 390 px.

## Extra test pass (22 Dec 2026, user command `f`, Garage focus after car changes)

Test the Garage sheet through the UI and with an open drive: adding a car, "Back" from
the add form, "Use", removing the active car with two cars, removing the last car, and
opening Garage from the drive sheet. Before the fix (build
`michi-shell-ef4713763934`, 390 x 844):

1. Garage opened focused on "Close garage". After adding "2025 Toyota Corolla Cross
   2.0L Hybrid 2WD" (50 L) with "Add to garage", focus was `BODY`; Escape left Garage
   open (1 sheet); Tab went to the row's "Remove" button.
2. After "Back" from the add form (a Hilux picked, no tank typed), focus was `BODY`;
   Escape left Garage open.
3. After adding "2026 Toyota HILUX Rugged X" (60 L) and pressing "Use" on it, the
   active row moved to the Hilux, focus was `BODY`, and Escape left Garage open.
4. After removing the active car (two cars to one), focus was `BODY`; Escape left
   Garage open. After removing the last car (`{"cars":[],"activeId":null}`), focus
   was `BODY`; Escape left Garage open.

Bug 64 fixed in `client/src/screens/GarageSheet.tsx`. After the fix (cache
`michi-shell-7caae6f94887`, CSS `index-Lk95AX_X.css`, JS `index-DbR_-r52.js`, 390 x
844):

1. After "Add to garage", "Back", "Use", removing the active car (two to one) and
   removing the last car: focus was "Close garage" inside Garage each time, and Escape
   closed Garage to the home screen (0 sheets, placeholder "Where to?", chips "Add
   Home" / "Add Work").
2. Ballarat drive with no car: the drive sheet said "No car in your garage yet." and
   showed "Add your car" (113 km, about 1 h 10 min). "Add your car" opened Garage
   focused on "Close garage"; adding the Corolla (50 L) focused "Close garage";
   Escape returned to the drive with "One full tank covers this drive, arriving with
   about 45.2 L." and 0 fuel stops.
3. Opened Garage from the drive and added "2015 Ford Falcon XR6 Sprint" (5 L, Unleaded
   91 · 12.8 L/100 km); focus was "Close garage" and no popup opened. Pressing "Use"
   on the Falcon opened "One tank is not enough" over Garage ("holds 5 L and uses
   about 12.8 L/100 km, so a full tank goes about 39.1 km...") with focus on "Plan
   the stops". "Plan the stops" closed Garage and showed the drive with the Falcon and
   3 fuel stops: "Burk Kingsville ... 8.4 km along", "7-Eleven Melton South ... 43.9
   km along", "mobil ballan westbound ... 77.9 km along".
4. Opened Garage from the drive and removed the active Falcon: the Corolla became
   active, no popup opened, and focus was "Close garage". Escape closed Garage to the
   drive with the Corolla, no fuel stops, and "One full tank covers this drive,
   arriving with about 45.2 L."; Escape closed the drive (0 sheets).
5. 0 px sideways overflow in each state; no page errors. Cleanup: CDP override cleared,
   storage and caches cleared, worker unregistered and home reloaded; cache
   `michi-shell-7caae6f94887` (CSS `index-Lk95AX_X.css`, JS `index-DbR_-r52.js`),
   worker active and controlling, 0 sheets/dialogs, light theme, meta `#F2EFE7`,
   online, hash empty, localStorage empty.

Checks: `cd client && npm test` 153 pass, 0 fail; `npm run build` passes with cache
`michi-shell-7caae6f94887`; contrast gate 46 pairs, 0 failing AA. No new Node test: the
fix is React focus handling in GarageSheet. Not checked: a physical phone or keyboard;
removing a non-active car while another car is active; the fuel list failing while the
add form is open; account sync while Garage is open.

## Extra test pass (22 Dec 2026, user command `g`, Account focus after sign in and sign out)

Test the Account sheet with the test account `race7269a@example.com` ("Race A",
password `michi-pass-7269`) at 390 x 844. Before the fix (build
`michi-shell-7caae6f94887`):

1. Account opened focused on "Close account". On the "Sign in" tab, with email and
   password filled, clicking "Sign in" showed "Race A" and the header button
   "Account: Race A", but focus was `BODY`. Escape left Account open (1 sheet); Tab then
   moved to the name field inside Account.
2. Clicking "Sign out" returned the "Create account" / "Sign in" tabs and the header
   button "Account", but focus was `BODY`. Escape left Account open; Tab moved to the
   "Create account" tab.

Bug 65 fixed in `client/src/screens/AccountSheet.tsx`. After the fix (cache
`michi-shell-79afdbd91b25`, CSS `index-Lk95AX_X.css`, JS `index-BsCh_eko.js`, 390 x
844):

1. Signing in with Enter in the password field showed "Race A" with focus on "Close
   account" inside Account; Escape closed Account (0 sheets, "Where to?", header button
   "Account: Race A", chips "Home" / "Add Work" from the account copy).
2. Signing out put focus on "Close account"; Escape closed Account (0 sheets, header
   button "Account"; chips "Home" / "Add Work" stayed in this browser, as before).
3. Signing in again with the "Sign in" button put focus on "Close account"; Escape
   closed Account (0 sheets, header "Account: Race A"). A second sign-out put focus on
   "Close account"; Escape closed Account (0 sheets, header "Account", chips "Home" /
   "Add Work").
4. 0 px sideways overflow; no page errors. Cleanup: CDP override cleared, storage and
   caches cleared, worker unregistered and home reloaded; cache
   `michi-shell-79afdbd91b25` (CSS `index-Lk95AX_X.css`, JS `index-BsCh_eko.js`),
   worker active and controlling, 0 sheets/dialogs, placeholder "Where to?", chips
   "Add Home" / "Add Work", account button "Account", light theme, meta `#F2EFE7`,
   online, hash empty, localStorage empty.

Checks: `cd client && npm test` 153 pass, 0 fail; `npm run build` passes with cache
`michi-shell-79afdbd91b25`; contrast gate 46 pairs, 0 failing AA. No new Node test: the
fix is React focus handling in AccountSheet. Not checked: a physical phone or keyboard;
a second tab changing the account while Account is open; signing in while a fuel or
group popup is over Account; Google or Facebook sign-in.

## Car sheet finalize (22 Dec 2026, user command "finalize the car sheet and add every single car from 1990-2026")

Data and code: `scripts/fetch-vehicles.py` now fetches the Green Vehicle Guide API for
2004–2026 (14,250 cars from 18,769 rows) and the Fuel Consumption Guide 1986–2003 CSV
filtered to 1990–2003 (8,482 cars from 8,720 rows; 110 rows had no fuel figure, 128 were
exact duplicates, 1,171 publish only a city figure and use it): 22,732 cars in total.
Older combined figure = 55% city + 45% highway. `client/src/data/cars.ts` now includes
the fuel words and `hybrid` in the search haystack. `client/src/screens/GarageSheet.tsx`
marks 1990–2003 cars "older test" in result rows, the add form and Garage rows, and the
captions, no-result line and footnote cover 1990–2026. `client/tests/cars.test.ts` has
2 new tests (fuel search; 1990s/2000s cars) and the catalogue test now checks the older
cars.

Browser at 390 x 844 on the new build (cache `michi-shell-7b0fcc644f15`, CSS
`index-Lk95AX_X.css`, JS `index-pDjrolqU.js`):

1. Garage opened and showed "Type at least two letters to search 22,732 cars.", the
   caption "model years 1990 to 2026, petrol, diesel, hybrid and LPG cars. Cars from 1990 to
   2003 use the older Fuel Consumption Guide test; compare them with other cars of that
   era.", and the footnote "Car data: Australian Government Green Vehicle Guide (2004–2026)
   and Fuel Consumption Guide (1990–2003) (CC BY 4.0). Your garage is saved in this browser
   only."
2. "toyota": 30 rows, "Showing the 30 closest matches. Add a year or trim to narrow it
   down.", first row "2026 Toyota C-HR" (Unleaded 91 · 4.0 L/100 km). "1995 falcon": 30 rows,
   all "· older test", first "1995 Ford EF Falcon Futura Auto.(C) Sedan 4dr" (10.2).
   "hilux 1998": 4 rows, first "1998 Toyota Hilux 2WD single cab, xtra cab & double cab Auto.
   pickup 2dr & 4dr" (Unleaded 91 · 10.5 L/100 km · older test).
3. "1990 vn commodore berlina": 9 rows; first "1990 Holden VN Commodore Berlina Man. Wagon
   4dr" (10.2). Picked it: the add form showed the title on two lines, "Unleaded 91 · 10.2
   L/100 km combined (older Fuel Consumption Guide test)" and "The government car data does
   not list tank size. Your owner's manual or the compliance plate has it." Added with 60 L
   and name "Old Holden": the Garage row showed "Old Holden (1990 Holden VN Commodore Berlina
   Man. Wagon 4dr)" with "Unleaded 91 · 10.2 L/100 km (older test) · 60 L tank · about 588 km
   on a full tank"; focus was "Close garage" and Escape closed Garage (0 sheets, "Where to?").
4. Fuel searches: "diesel", "hybrid", "petrol" and "lpg" each gave 30 rows (Diesel with
   older test; Premium 95/U91 hybrid rows such as "2025 KGM Actyon Hybrid K50 Actyon Hybrid";
   Unleaded 91/Premium 95 rows; LPG rows with older test). "2003 falcon lpg": 4 rows, all LPG;
   picked the first: add form "LPG · 12.5 L/100 km combined (older Fuel Consumption Guide
   test)"; "Back" focused "Close garage".
5. "hsv manta 1996": 2 rows; picked the 73-character "1996 Holden VS HSV Manta, Clubsport,
   Statesman, Senator & Caprice 185i Auto Sedan 4dr" (13.3): the title wrapped to three lines
   inside 16–374 px, 0 overflow. Added with 70 L: its Garage row wrapped and read "Unleaded 91
   · 13.3 L/100 km (older test) · 70 L tank · about 526 km on a full tank"; focus stayed on
   "Close garage"; Close returned to home (0 sheets).
6. "zzzz": "No car called “zzzz” in the 1990–2026 list." 0 px sideways overflow in every
   list row, add form and Garage row; no page errors.
7. Cleanup: CDP override cleared, storage and caches cleared, worker unregistered and home
   reloaded; cache `michi-shell-7b0fcc644f15` (CSS `index-Lk95AX_X.css`, JS
   `index-pDjrolqU.js`), worker active and controlling, cache includes
   `/fixtures/vehicles.json`, 0 sheets/dialogs, placeholder "Where to?", chips "Add Home" /
   "Add Work", account button "Account", light theme, meta `#F2EFE7`, online, hash empty,
   localStorage empty.

Checks: `cd client && npm test` 155 pass, 0 fail (2 new tests); `npm run build` passes with
cache `michi-shell-7b0fcc644f15`; contrast gate 46 pairs, 0 failing AA. Observed, not
changed: fuel-only queries such as "diesel" list older cars with Diesel in the name first
because a name match ranks above a fuel-only match; "hybrid" also lists mild hybrids
(M-Hybrid, mHEV) that the guide flags as petrol cars. Not checked: a physical phone or
keyboard; fuel search for codes beyond the five in the catalogue; an offline reload after
the fixture grew; the source year gap (the official older CSV has no 1991 model year, so
"1991 falcon" returns no rows).

## Extra test pass (22 Dec 2026, user command `a`, old cars in a drive plan: older-test labels and fuel popup focus)

Built app served by the relay on port 3000; cloud browser at 390 x 844 (360 x 740 for the
popup check); builds `michi-shell-7b0fcc644f15` before the fixes and
`michi-shell-bdc8b6f4659b` after (CSS `index-Lk95AX_X.css`, JS `index-CgR26hes.js`). Garage
seeded with the 1990 Holden VN Commodore Berlina (older test, 10.2 L/100 km, 60 L), the
2003 Ford BA Falcon XT Dedicated LPG (older test, 12.5, 60 L), the 1996 Holden VS HSV Manta,
Clubsport, Statesman, Senator & Caprice 185i (older test, 13.3, 5 L) and the 2018 Toyota
Prado (Diesel, 7.9, 150 L).

Before the fixes:

1. Ballarat with the VN Commodore: 113 km, range 588 km, 11.6 L used, arrives with about
   48.4 L, cheapest Unleaded 91 179.3 c/L at Burk Kingsville. The Drive plan car line read
   "Unleaded 91 · 10.2 L/100 km · 60 L tank" with no older-test label.
2. Mildura with the LPG Falcon: popup "One tank is not enough ... uses about 12.5 L/100 km,
   so a full tank goes about 480 km. The drive to Mildura is 544 km and uses 68.0 L of
   Liquefied Petroleum Gas." with "Not now" and "Plan the stops". "Plan the stops" gave the
   Drive plan with one stop: United Ouyen, LPG 105.9 c/L, 441 km along, 17 m off route, put
   in 12.9 L for $13.71. The older-test label was missing in the Drive plan and the popup.
3. Popup over the Drive plan and over Garage: focus started on "Plan the stops" or
   "Close". Escape closed the popup, then focus was BODY. The second Escape did not close
   the Drive plan (still 1 sheet) or Garage (still open after two Escapes); Tab from BODY
   went to "Map canvas" behind the sheet. The 360 x 740 popup for the 73-character HSV title
   fit (dialog 320 px wide, 0 px sideways scroll).
4. "1991 falcon" in Garage: 0 rows (the official older CSV has no 1991 model year).

Bug 67 fixed in `client/src/useDialogKeys.ts`; bug 68 fixed in `DriveSheet.tsx` and
`FuelAlert.tsx` with `isOlderTest` in `client/src/data/fuel.ts`. After the fixes:

1. Ballarat with the VN Commodore: "Unleaded 91 · 10.2 L/100 km (older test) · 60 L tank";
   the LPG popup says "uses about 12.5 L/100 km (older test), so a full tank goes about
   480 km"; the HSV popup says "uses about 13.3 L/100 km (older test), so a full tank goes
   about 37.6 km".
2. Popup over the Drive plan (Mildura, LPG, 60 L): Escape closed the popup and focused
   "Close drive plan" inside the sheet; the next Escape closed the Drive plan (0 sheets,
   "Where to?"). Planning Mildura again and clicking "Plan the stops" closed the popup
   with focus on "Close drive plan"; the stop was United Ouyen, LPG 105.9 c/L, 441 km along,
   17 m off route, 12.9 L for $13.71.
3. Popup over Garage (Use on the HSV 5 L while Mildura is open): "One tank is not enough ...
   uses about 13.3 L/100 km (older test), so a full tank goes about 37.6 km ... No station
   selling Unleaded 91 with a published price is within reach of the fuel left (about 38 km),
   so Michi cannot plan fuel stops for this drive.", with "Close". Dialog 350 px wide at
   390 x 844 and 320 px wide at 360 x 740, 0 px sideways scroll. Escape focused
   "Close garage"; the second Escape closed Garage to the Drive plan with focus "Close drive
   plan" and the warning for the HSV; the third Escape closed the Drive plan (0 sheets).
4. Modern diesel: searching "prado 2018 diesel" and picking the 2018 Toyota Prado (Diesel ·
   7.9 L/100 km) showed "Diesel · 7.9 L/100 km combined (official figure)" in the add form,
   and Ballarat showed "Diesel · 7.9 L/100 km · 150 L tank" (range 1,899 km, 9.0 L used) with
   no popup and no older-test label; Escape closed the Drive plan.
5. 0 px sideways overflow in every state; no page errors; screenshots of the Drive plan and
   popup checked and deleted. Cleanup: CDP override cleared, storage and caches cleared,
   worker unregistered and home reloaded; cache `michi-shell-bdc8b6f4659b` (CSS
   `index-Lk95AX_X.css`, JS `index-CgR26hes.js`), worker active and controlling, cache
   includes `/fixtures/vehicles.json`, 0 sheets/dialogs, placeholder "Where to?", chips
   "Add Home" / "Add Work", account button "Account", light theme, meta `#F2EFE7`,
   online, hash empty, localStorage empty.

Checks: `cd client && npm test` 156 pass, 0 fail (1 new: `isOlderTest` true for 1990 and
2003, false for 2004 and 2026); `npm run build` passes with cache
`michi-shell-bdc8b6f4659b`; contrast gate 46 pairs, 0 failing AA. Observed, not changed: the
"Not now" and "Close" buttons were not clicked; their dismiss path is the same unmount.
Not checked: a physical phone or keyboard; dismissal with "Not now" or "Close"; a popup
dismissed by clicking the scrim; fuel popups over Group, Invite or Account; an offline reload.

## Own car, photos and edit check (22 Dec 2026)

Build `michi-shell-5c27c32541fa` (CSS `index-CCfA6Noj.css`, JS `index-J4aDJ9hX.js`), 390 x 844
and 360 x 740, fresh storage, caches and `michi-photos` database.

1. No match and own car: searched "porsche boxester"; Garage showed "No car called “porsche
   boxester” in the 1990–2026 list." and "Add your own car" opened the form with model
   "porsche boxester", fuel "Unleaded 91" and no photos. "Add to garage" with empty fields
   showed "Enter a model year from 1900 to 2100.".
2. Filled 2005 / Porsche / Boxster / S 2.7, Premium 95, 9.8 L/100 km, 55 L, name "Boxster".
   Added `icon-192.png` and `icon-512.png` (both kept as JPEG data URLs of 2,959 and 8,783
   characters, dimensions 192 x 192 and 512 x 512); `notes.txt` was refused ("One photo could
   not be read. Use a JPEG or PNG image under 25 MB."); 3 more PNGs with 2 slots left added 2,
   left "Photos full (4)", disabled the input and showed "You can add up to 4 photos per car.
   Only the first 2 photos were added."; removing photos 4 and 3 left 2 and enabled "Add
   photos" again. Saved.
3. Row: "Boxster (2005 Porsche Boxster S 2.7)", badges "Active" and "Your car", "Premium 95 ·
   9.8 L/100 km (your figure) · 55 L tank · about 561 km on a full tank", thumbnail "+1"; focus
   "Close garage". localStorage held `custom: true` and no `officialL100`; IndexedDB held the
   car id with 2 photos. After a reload, reopening Garage showed the row and thumbnail after the
   async photo load.
4. Edit own car: showed "Edit car", "Boxster (2005 Porsche Boxster S 2.7)", "Your own car.
   Change any detail that is wrong.", fields filled (tank "55.0") and both photos. Changed fuel
   use 11.2, tank 50, name "Daily", removed photo 1; Save showed "Daily (2005 Porsche Boxster S
   2.7)" with "Premium 95 · 11.2 L/100 km (your figure) · 50 L tank · about 446 km on a full
   tank" and one thumbnail without a count; the store kept one photo. Ballarat Drive plan:
   "Daily (2005 Porsche Boxster S 2.7)", "Premium 95 · 11.2 L/100 km (your figure) · 50 L
   tank", range 446 km, 12.7 L used, "One full tank covers this drive, arriving with about 37.3
   L.".
5. Fuel popup after an active-car edit: from the open Ballarat plan, the car line "Garage"
   button opened Garage (destination kept); editing the active car's tank to 5 L opened "One
   tank is not enough ... Your Daily (2005 Porsche Boxster S 2.7) holds 5 L and uses about 11.2
   L/100 km (your figure), so a full tank goes about 44.6 km ... Close" with focus in the
   dialog. Escape closed it and focused "Close garage"; Garage stayed open. Restoring 50 L
   closed the popup (no alertdialog); closing Garage returned to the Drive plan (446 km, 12.7
   L).
6. Catalogue car with edits and photo before adding: "2006 holden commodore" returned 21 cars
   (first: "2006 Holden Commodore Acclaim | Unleaded 91 · 11.0 L/100 km"). Picking it showed
   "Unleaded 91 · 11.0 L/100 km combined (official figure)" and a full-width "Edit details or
   add photos"; that opened the full form with "Official combined figure: 11.0 L/100 km. Change
   any detail that is wrong.", fields prefilled and tank empty. "Add to garage" with no tank
   showed "Enter the tank size in litres, from 5 to 400."; filled 75 L, fuel use 12.5, name
   "VE"; a 1600 x 1200 PNG (144 KB) was stored as a 1024 x 768 JPEG data URL of 15,779
   characters. Saved: row "VE (2006 Holden Commodore Acclaim)", no "Your car" badge, "Unleaded
   91 · 12.5 L/100 km (your figure) · 75 L tank · about 600 km on a full tank", thumbnail;
   localStorage `l100: 12.5`, `officialL100: 11`, no `custom`.
7. Editing the catalogue car showed the official caption, fields prefilled (fuel use 12.5, tank
   75.0, name VE) and its photo. Setting fuel use to 11.0 removed "(your figure)" (row
   "Unleaded 91 · 11.0 L/100 km · 75 L tank · about 682 km on a full tank") and kept
   `officialL100: 11`; setting 11.3 showed "(your figure)" again.
8. 360 x 740: both rows (custom and catalogue with "Edit / Use / Remove") and the edit form
   had 0 px sideways overflow; Cancel focused "Close garage". Removing the catalogue car left
   only the custom car and its photo in IndexedDB; removing the custom car emptied IndexedDB
   and the stored car list; focus returned to "Close garage"; Escape closed Garage (0 sheets).
   Screenshots checked and deleted; storage, caches, worker and `michi-photos` cleared; home
   reloaded clean on the cache; 0 page errors.

Checks: `cd client && npm test` 163 pass, 0 fail (7 new: car form validation/prefill/labels,
photo list cleaning, `garageEqual` flags, relay validation and storage of custom/edited cars);
`npm run build` passes (cache `michi-shell-5c27c32541fa`, CSS `index-CCfA6Noj.css`, JS
`index-J4aDJ9hX.js`); contrast gate 46 pairs, 0 failing AA.

Not checked: a physical phone or camera/HEIC upload; a custom or edited car syncing between two
signed-in devices in the browser (relay validation, storage and sync comparison are covered by
Node tests); photos on another device (not synced by design); choosing files in the OS picker
dialog (files were set on the file input).

## Launch page check (22 Dec 2026)

Local static server on 127.0.0.1:8099 served a staging copy of `site/` made by the
`publish-pages` assemble step with a dummy 41-byte IPA and sample `build.json`. This is not a
GitHub Pages deployment; the workflow has not run on GitHub.

1. Workflow: PyYAML parsed `.github/workflows/ios-ipa.yml` (jobs: `asset-check`, `compile`,
   `unsigned-ipa`, `publish-pages`; `publish-pages` needs `asset-check` and `unsigned-ipa`) and
   `.github/workflows/web.yml`; `ios/tools/check-workflow.py` and `--self-test` passed with
   PyYAML 6.0.5 in `/tmp/yamlvenv`. Action versions were checked against the current releases
   through the GitHub API (`checkout v7.0.1`, `setup-node v7.2.0`, `setup-python v7.1.0`,
   `cache v6.1.0`, `upload-artifact v7.0.2`, `download-artifact v8.0.2`, `configure-pages
   v6.0.0`, `upload-pages-artifact v5.0.1`, `deploy-pages v5.0.1`). The workflow's own
   assemble step ran in `/tmp` and produced `_site` with `Michi-unsigned.ipa` (41 bytes),
   `build.json` (date, ref, commit, run URL, repo URL, size, SHA-256) and the page assets;
   `sha256sum` matched `ipaSha256`.
2. Page, published state (dummy IPA and sample `build.json`): Chromium at 1280 x 900,
   390 x 844 and 360 x 740, light and dark. Barlow Semi Condensed + IBM Plex Sans loaded; H1
   "Take Victoria offline."; build fields "main · 19a45f1", "22 Dec 2026",
   "Michi-unsigned.ipa", size, the 64-character SHA-256 and footer; links to
   `ios/SIDELOADING.md`, the iOS region-pack section, the run and the repo filled from
   `build.json`; the three IPA links had `download="Michi-unsigned.ipa"`; clicking Download
   IPA fired a download named `Michi-unsigned.ipa`; 0 px sideways overflow; 0 broken images;
   no external resource requests; no page errors or console errors; FAQ details opened and
   closed; nav visible at 1280 and hidden at 390/360. Hero buttons were 350 px wide and
   stacked at 390, and the download button was 54 px high with the text "Download IPA" at 360.
   Screenshots checked: desktop and mobile light full page, mobile dark full page, missing
   state, and viewport checks after the button tweak.
3. Missing state (`build.json` and the IPA answered 404): the notice "No IPA is published on
   this page yet. Run the iOS unsigned IPA workflow in GitHub Actions, or download the
   michi-unsigned-ipa artifact from the latest run." appeared; build fields showed fallback
   text; the build-log/source row stayed hidden; 0 px overflow; no page errors.
4. Contrast check in Python on the page colour pairs: all text pairs pass AA in light and
   dark (lowest 4.70: light `text-faint` on background, dark `on-primary` on primary); the
   amber destination pin has a dark outline in both themes.
5. Cleanup: local server stopped; staging folder, temporary venv and screenshots removed.

Checks: `ios/tools/check-workflow.py` passes and `--self-test` passes; no web app code changed,
so the 163 Node tests and build from the previous pass are unchanged.

Not checked: the workflow on GitHub, pushing the repo, enabling Pages, a real macOS/Xcode
compile or a real IPA (none available here: no git remote, gh, GitHub token, Swift, Xcode or
Docker); Playwright `download.saveAs` failed with "canceled" in the cloud browser (the staged
file served HTTP 200 with the matching SHA-256); physical iPhone or SideStore install.

## Download page, publish job and Swift review pass (23 Dec 2026)

1. Workflow (`.github/workflows/ios-ipa.yml`): `compile` now excludes manual runs as well as
   tags, because `unsigned-ipa` compiles the same tree on both. `publish-pages` needs only
   `unsigned-ipa` (which waits for `asset-check`), has no duplicate `if`, adds a `pages`
   concurrency group (`cancel-in-progress: false`), finds the IPA with `find ... -print -quit`
   and removes `_site/README.md` before upload. `site/assets/icon-192.png` and `icon-512.png`
   were unused by the page and were deleted; the apple-touch-icon now points to the existing
   180 x 180 `assets/apple-touch-icon.png`.
2. Swift: added explicit `import Combine` to six files that use `ObservableObject`/`@Published`
   (`Settings`, `Diagnostics`, `LocationService`, `NavigationSession`, `PackStore`,
   `RouterStore`), added the `ValhallaConfigModels` package directly to `ios/project.yml`
   (exact 0.6.0) for the existing `import ValhallaConfigModels`, simplified the
   `LocationService` error text to `error.localizedDescription`, matched the MapLibre docs call
   `MLNPolyline(coordinates: coordinates, count:)` in `MapView`, replaced the default `Date()`
   argument in `ReportOutbox` with a closure, and set the installed `places.json` modification
   date in `PackStoreImportTests` so the test does not depend on whether `copyItem` preserves
   dates. None of these was proven to be a current Xcode compile error; they remove reliance
   on transitive imports, warning-prone forms and platform copy behaviour.
3. Checks: PyYAML parsed both workflows; `ios/tools/check-workflow.py` and `--self-test`
   passed; `make-app-icon.py --check` and `--self-test` passed (Pillow and PyYAML in
   `/tmp/yamlvenv`). The `publish-pages` assemble step ran in `/tmp` with a dummy 41-byte IPA:
   `_site` had the page files, `Michi-unsigned.ipa` and `build.json` with matching SHA-256, no
   `README.md`, and every local `href`/`src` and in-page anchor in `index.html` resolved with
   no external references.
4. Swift on Linux (Swift 6.2, stubbed Apple frameworks): a probe with the 16 non-UI app files
   and 3 test files built with `swift build --build-tests` with 0 warnings and 0 errors;
   `swift test` passed all 14 tests (9 `ReportOutboxTests`, 4 `PlaceIndexCacheTests`, 1
   `PackStoreImportTests`). `./ios/tools/linux-probe.sh` passed its 9 `ReportOutboxTests`.
5. Swift API review: the SwiftUI views and the MapLibre, CoreLocation, AVFoundation, CryptoKit
   and Valhalla calls were checked against Apple documentation, the MapLibre 7.1.0 headers and
   valhalla-mobile 0.6.6 sources; `.task` closures inherit the main actor from `View.body`,
   `.topBarTrailing`/`.topBarLeading` are back-deployed before iOS 17, `ShareLink(item:label:)`
   is iOS 16, `toolbarBackground(_:for:)` and `presentationBackground` are iOS 16/16.4, and
   the target is iOS 16.4. No further confirmed compile error was found.

Checks: `ios/tools/check-workflow.py` and `--self-test` pass; `make-app-icon.py --check` and
`--self-test` pass; both workflows parse; the assemble step is checked as above.

Not checked: an Xcode build, SwiftUI/MapLibre compile or simulator/device run (the views were
not compiled, only reviewed); a real IPA; the workflow on GitHub; a physical iPhone. The page
was not rendered again in this pass (only the touch icon path and unused assets changed).

## Not checked

- Physical phone, touch, or small native browser UI.
- Real OS push notification tap on a device.
- Account sync on two physical devices at the same time (one browser profile with cleared
  storage and one offline/online emulation were used; another device was a direct relay PUT).
- Concurrent online sync against a relay that sends no revision (the browser then sends no
  revision and the last write wins).
- Xcode build, simulator run or real IPA (the non-UI Swift files ran on Linux; see the 23 Dec
  pass above).
- Live traffic, temporary closures and lane guidance (not in Michi).
- Live group drives in the browser through the current preview host (it needs an API key on
  every request and the local proxy that carries the app buffers responses, so the relay's
  event stream does not open; last browser-tested on 20 Dec 2026 on the earlier host).
