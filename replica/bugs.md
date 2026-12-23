# Bugs and gaps found in the 17 Dec 2026 deep pass

Each item states the symptom, the cause, the fix and the check. Automated checks are Node tests
in `client/tests/`. Browser checks used the built app through the relay at 390 x 844, with one
layout check at 360 x 740. They are Chromium checks in the cloud browser, not a physical phone.

## 1. No multi-stop routes (feature gap — the main complaint gap)

- **Symptom:** A drive or trip could have only one destination. Waze users complain about a
  one-stop limit, Google Maps users about a 10-point limit, and Organic Maps and CoMaps users
  about missing or reordered stop controls.
- **Fix:** Added ordered stops to `MapScreen`: "Add stop" opens search, the chosen place becomes
  a numbered stop, and each stop has a remove button. `RouteStops` shows the order and the cap.
  Waypoint pins show on the map. `routeVia`, `routeFastVia` and `planTransitVia` chain legs
  through stops. The cap is `MAX_ROUTE_STOPS=20`. Stops are never reordered.
- **Checked:** Node tests: synthetic ordered route includes both legs in order; real Victoria
  5-stop route equals the sum of legs in the chosen order; a 20-stop loop works; duplicate and
  zero-length stops return 0 m; transit multi-stop and midnight rollover pass. Browser:
  Melbourne CBD to Ballarat (113 km) with Geelong as stop 1 gave 160 km, with Geelong then
  Bendigo gave 378 km about 4 h 15 min and markers 1 and 2, and removing Geelong gave Bendigo as
  stop 1 and 269 km. Mountain bike and Public transport also planned with a stop.

## 2. Bike and walk routes could skip a required stop (major)

- **Symptom:** `routeFast(B, D)` returned straight `[B, D]` and skipped `C` when `C` was within
  about 2.5 km of the start or end. That makes a non-car multi-stop route wrong.
- **Cause:** Candidate start and end nodes used a fixed distance margin without making sure the
  two legs joined through a common route node. A straight off-road path looked cheaper than
  going through the required node.
- **Fix:** Added `NONCAR_CANDIDATE_MARGIN_M` / `CANDIDATE_MARGIN_M` = 250 m and `rideNodes` /
  `routeNodesFast` so each leg uses compatible start/end nodes. Normal routing and fast routing
  agree.
- **Checked:** Regression test on the synthetic road and fast graph where the old code skipped
  `C`; the fixed route visits `C` in order. Real Victoria multi-stop tests pass.

## 3. Zero-length route returned a non-zero distance

- **Symptom:** A car route from a point to itself returned 90.99 m and 6.55 s.
- **Cause:** The router found a nearby edge and walked a loop instead of returning immediately.
- **Fix:** Early return in `route()`, `routeFast()`, `combineRoutes()`, `routeVia()` and
  `routeFastVia()` when start and end coordinates are equal: one point, 0 m, 0 s.
  `formatDuration(0)` now returns "0 min".
- **Checked:** Node tests for zero-length and duplicate stops. Zero-length multi-stop route
  returns 0 m and 0 s; `formatDuration(0)` is "0 min".

## 4. Fuel planner could stop early with no failure

- **Symptom:** With a tiny tank and many candidate stations, the planner could return a partial
  list of fuel stops and no failure reason after reaching the loop guard.
- **Cause:** The loop guard was 32 fills, and the code after the loop did not confirm that the
  destination was reached.
- **Fix:** The guard is now `candidates.length + 1`, and the post-loop check sets failure if the
  destination is not reached. Failure gives a plain reason and no invented stop.
- **Checked:** Tests with a tiny tank and a fuel gap. The planner either reaches the destination
  or fails clearly; it does not return a truncated success.

## 5. A slow old plan could overwrite a newer one

- **Symptom:** After choosing a destination, then quickly changing travel mode, a slow road
  calculation could finish later and overwrite the newer plan.
- **Cause:** Each async `plan()` call wrote its result without checking whether a newer plan had
  started.
- **Fix:** Added `planSeqRef` in `MapScreen`. A plan stores its sequence number and discards its
  result if the number is stale. Closing the plan bumps the sequence number.
- **Checked:** Browser test blocked the highways fixture for 2.5 s, selected Ballarat (car
  starts loading), switched to Public transport, then waited 3 s more. The final sheet still
  had Public transport pressed, the same "about 1 h 52 min · arrive 14:40" summary, 5 transit
  legs, no freeway text and no car fuel warning.

## 6. "Add stop" search results opened behind the drive sheet

- **Symptom:** On tapping "Add stop", the results list was in the DOM but the drive sheet sat on
  top of it. Taps hit the sheet, so a stop could not be chosen. The same overlap could block a
  new search while a plan was open.
- **Cause:** `.results` is an absolutely positioned bottom sheet with no `z-index`; `.sheet`
  has `z-index: 20`.
- **Fix:** Added `z-index: 30` to `.results` in `client/src/styles/app.css`.
- **Checked:** After rebuilding, browser test clicked Geelong and Bendigo results while the
  drive sheet was open. Stop rows, numbered markers and summaries updated. At 390 px and 360 px
  the page and sheet had zero horizontal overflow.

## 7. Public transport multi-stop and midnight rollover

- **Symptom:** Transit planning had no way to route through ordered stops, and a leg crossing
  midnight could use the wrong day's timetable.
- **Fix:** Added `addDaysYmd()` and `planTransitVia()` in `transit.ts`. It chains legs in stop
  order, rolls the departure day at midnight, and names the failing waypoint in an error.
  `MapScreen` calls it when stops exist.
- **Checked:** Node tests: multi-stop transit chains stops in order; midnight rollover moves to
  the next day; a no-waypoint plan matches the single-destination plan. Browser: Public
  transport from Melbourne CBD via Bendigo to Ballarat showed 6 h 6 min, arrive 18:52, with a
  walk, train legs and 5 itinerary legs.

## 8. Invite links lost stops (v4)

- **Symptom:** A shared drive carried only one destination, so friends did not see the stops.
- **Fix:** Rewrote `client/src/data/invite.ts` to version 4:
  `[4, name, kind, lng, lat, avoid, klass, room, activity, stops]`. Each stop is
  `[name, kind, lng, lat, klass]`. Encode and decode validate coordinates, lengths, kind and
  klass, and reject more than 20 stops. Legacy v1, v2 and v3 links still decode.
  `relay/server.mjs` accepts v4 links of length 10 and validates the stop list (array, at most
  20, each length 5, name/kind/coords/klass). Link length is limited to 8000 characters and
  payload to 6000.
- **Checked:** Node tests: v4 round trip; 20-stop link is shorter than 4000 characters;
  malformed version, bad stop shape, too many stops and overlong payload are rejected by the
  client and relay; relay push tests accept a valid v4 link with stops and reject a bad one.
  Browser: after removing Geelong, the invite link decoded as version 4 with Ballarat and one
  stop Bendigo. Opening it cold restored "You were invited to this drive.", stop 1 Bendigo,
  289 km, and the route marker.

## 9. Invite sheet ignored Escape and opened with no focus

- **Symptom:** Opening Invite friends left keyboard focus on the page body, and pressing Escape
  did not close the sheet (found in the `w` pass; fixed in the `g` repeat pass).
- **Fix:** `InviteSheet` now focuses its Close invite button on open and closes on Escape from
  anywhere inside the sheet (button or link textarea).
- **Checked:** Browser at 390 x 844: focus is on "Close invite" after opening; Escape from the
  button and from the link textarea closes the sheet and returns to the 378 km Drive plan.
  Focus still falls to the page body after closing.

## 10. Account, Garage and Group sheets ignored Escape and opened with no focus

- **Symptom:** Opening Garage or Group left keyboard focus on the Account button, and Escape
  did not close the sheet. `AccountSheet` also had no Escape handler (found in the `n` pass;
  same gap as item 9).
- **Fix:** `AccountSheet`, `GarageSheet` and `GroupSheet` each focus their Close button on
  open and close on Escape. The Garage search keeps Escape to clear its text, and the Group
  name field keeps Escape to commit the name; both then move focus to the Close button so a
  second Escape closes the sheet.
- **Checked:** Browser at 390 x 844 on the 378 km Ballarat plan: Account opened on "Close
  account" and closed on Escape from the button and from the email field; Garage opened on
  "Close garage" and closed on Escape; search "toyota" + Escape cleared the text, kept the
  sheet and focused "Close garage", and the next Escape closed it; Group opened on "Close
  group drive" and closed on Escape; Escape in the name field kept the sheet and focused
  "Close group drive", and the next Escape closed it. Focus falls to the page body after
  each close.

## 11. Stop picker opened with no focus and ignored Escape

- **Symptom:** Clicking "Request a stop" in the Group sheet showed the picker, but keyboard
  focus fell to the page body and Escape did not cancel it (found in the `x` pass; same gap
  as items 9 and 10).
- **Fix:** `MapScreen` now focuses the pickbar Cancel button when picking starts. A document
  keydown listener cancels picking on Escape from anywhere in the picker, including after a
  map tap moves focus to the canvas. The listener is removed when picking ends.
- **Checked:** Browser at 390 x 844 on the 378 km Ballarat plan with stops Geelong and
  Bendigo: before the fix, focus was on the body and Escape left the pickbar and pickfoot
  open. After rebuild, focus is on the pickbar "Cancel"; Tab goes to Lookout then Fuel
  station; Escape closes the picker and returns to the Drive plan with both stops. A map tap
  placed "Lookout · 215 km along the route · moved 6.0 km to the road" with Send request
  enabled; Escape with focus on the body closed the picker, sent no request (Group sheet:
  "No stop requests yet.", 0 open cards) and kept the stops. No console errors. Focus falls
  to the page body after cancelling.

## 12. A closed tab stayed in the group drive, and a lost relay stream never reconnected

- **Symptom (found in the `a` pass):** In a four-person group drive, one guest declined
  and another had not voted; the last voter closed their tab. The relay still showed that
  person as "Live" and counted them as waiting for more than 40 s (on the hosted preview
  a proxy kept the event stream open), so the vote did not settle; another closed tab was
  dropped about a minute later. Separately, after a relay restart the visible tab
  recovered through the 20-second online probe, but hidden tabs stayed on "Can't reach
  the group relay … Retrying…" for good: a browser does not retry an EventSource that got
  an error page, and the hook had no retry of its own.
- **Fix:** The relay has `POST /api/group/:room/leave { client }`, which drops the member
  at once (ends their stream, settles votes the departure decides, tells the rest). It is
  harmless when called twice or by someone not in the room. `useGroup` sends that leave
  with `navigator.sendBeacon` on `pagehide` and when the tab leaves the room (plan closed,
  offline), but not on a rename. `useGroup` also opens a new stream when the browser gave
  up on one (readyState CLOSED), backing off 2.5 s, 5 s, then 10 s.
- **Checked:** Browser at 390 x 844, final build `michi-shell-e184a6451b07`, 378 km
  Ballarat plan with stops Geelong and Bendigo. Before the fixes, closing Bob's tab left
  him a member for 40+ s and the vote open. After: closing Ann's tab dropped her in
  592 ms and Cat's alert appeared in 576 ms ("1 declined, 1 accepted"). Stopping the relay
  showed the warning on the hidden Group sheet; after the relay started again the hidden
  tab was Live within 1.4 s with 3 members and Request a stop enabled (the visible tab
  recovered through the online probe). Host closing the plan removed Driver from the
  members in 482 ms; a new Invite link made a new room. Old requests do not survive a
  relay restart (in memory, as designed).

## 13. Editing a stop in a live group drive dropped you from the room

- **Symptom (found in the `d` pass):** In a 2-person group drive on the 378 km
  Ballarat plan (stops Geelong and Bendigo), the host removed the Geelong stop. The
  guest's member list showed Driver disappear, the host chip went from "2 in the
  drive" to "1 in the drive", and Driver came back as "Waiting for their position" for
  about 2.5 s. Cause: group membership required a route result; removing or adding a
  stop clears the route while it is replanned, which switched the group off (and now
  also sent the leave call).
- **Fix:** `MapScreen` keeps the group stream on while the drive is open (room,
  destination, online), not only while a route result exists. Replanning no longer
  ends and rejoins the room, so an open vote is not settled as if the person had left.
  Leaving still happens when the plan is closed, the room changes or Michi goes
  offline.
- **Checked:** Browser at 390 x 844, build `michi-shell-58cc89a6fbc5`, fresh 2-person
  room (Driver host, Guest). Before the fix, a 4 s watch after removing Geelong logged
  Driver missing at 1.3 s, back "Waiting for their position" at 2.3 s and Live at
  4.3 s; the host chip went 2 → 1 → 2. After the fix the same watch logged one
  unchanged line (Driver Live, Guest Live) and the chip stayed "Group drive, 2 in the
  drive"; stops became [Bendigo] at 269 km. Adding Geelong back (order Bendigo,
  Geelong) gave 427 km with the group still Live; the host's Group sheet showed Live,
  2 members and Request a stop enabled.

## 14. A 17th person in a full drive saw "Can't reach the group relay"

- **Symptom (found in the `i` pass):** With 16 people in one room, the next tab that
  opened the invite link got HTTP 409 `group full` for its event stream. EventSource
  cannot show that status, so the tab treated it as a relay failure: the drive sheet
  chip said "Group drive, 1 in the drive" (not joined), the Group sheet said "Can't
  reach the group relay — Live positions and stop votes need the Michi relay.
  Retrying…", and it retried forever with the wrong reason.
- **Fix:** new relay endpoint `GET /api/group/:room/status?client=` returns
  `{ joined, full, members }` (`full` only for someone not in the room when it has 16
  members). When its event stream fails closed, the client asks this endpoint; if
  `full`, it shows the new status `full` instead of `reconnecting` and retries every
  5 s (`FULL_RETRY_MS`), so a free place is taken without a reload. `GroupSheet` shows
  "This drive is full"; the DriveSheet chip shows "Full" (aria-label "Group drive,
  full") until joined. A dead relay still shows "Can't reach the group relay".
- **Checked:** Browser at 390 x 844; host tab plus 15 listeners on the relay's event
  stream (16 members), 17th tab opens the invite link. Before the fix (build
  `michi-shell-58cc89a6fbc5`, room `8y8wxjvg7xrz`): 17th tab chip "Group drive, 1 in the
  drive" after 6 s, Group sheet "Can't reach the group relay … Retrying…", Request a
  stop disabled. After the fix (build `michi-shell-ab6d448a2135`, room `smj1bto7wwjf`):
  chip "Group drive, full" at 1.5 s; sheet "This drive is full" and "This drive has
  as many people as it can hold. Michi tries again every 5 seconds. You join when
  someone leaves.", Request a stop disabled; network log events 0.36 s, status 1.01 s,
  events 6.14 s, status 6.29 s. One listener left (POST leave): the waiting tab joined
  without a reload, warning gone, 16 members, Request a stop enabled, chip "Group
  drive, 16 in the drive", relay status joined true, full false, members 16.

## 15. A member who left the drive still decided an open stop vote

- **Symptom (found in the `t` pass):** In a 4-person drive (Driver host, Ann, Bob,
  Cat), Bob asked for a stop. Ann declined ("0 accepted · 1 declined · 2 waiting"),
  then closed her tab. Ann disappeared from the member list, but the vote card still
  said "1 declined". Driver's accept left the vote open ("1 accepted · 1 declined ·
  1 waiting") because Ann's decline still counted. Cat's decline then gave "2 declined,
  1 accepted" and dropped the stop, though of the people still in the drive Driver
  accepted and Cat declined (a tie, which passes).
- **Cause:** `dropMember` removed the person from `room.members` but left their id in
  the open requests' `votes.accept` / `votes.decline`; `evaluateRequest` counted the
  raw array lengths. The client also counted those arrays, so the card showed the
  departed vote.
- **Fix:** `relay/server.mjs` `dropMember` removes the leaving member from the votes
  of every open request before `settleRoom` (settled history keeps its record);
  `relay/decide.mjs` `evaluateRequest` also counts only votes from current members
  other than the requester.
- **Checked:** Browser at 390 x 844, room `1m6quc67vpls`, Ballarat 113 km. After the
  fix: Ann left and the card showed "0 accepted · 0 declined · 2 waiting"; Driver
  accepted and the request settled at once as accepted ("0 declined, 1 accepted") with
  Bob's "Stop added to the route" alert, Cat's card cleared without a vote, history
  "Bob · 0 declined, 1 accepted", and 1 group stop pin on the drive sheet. Node: new
  unit test for votes from people not in the drive and new relay test 'a member who
  leaves no longer decides an open vote' (102 tests pass, 0 fail).

## 16. Only one popup showed when two of your stop requests settled together

- **Symptom (found in the `x` again pass):** In a 2-person drive (Driver host, guest) on
  the Ballarat 113 km plan, the guest asked for a Lookout and a Food stop. The host
  accepted both. History showed both "Added to the route", but the guest got only one
  popup (the Lookout); after OK there was no second popup, so the Food result was lost.
- **Cause:** `MapScreen` kept one `groupAlert` state. The effect marked every newly settled
  request of this client as seen and called `setGroupAlert` for each in the same loop, so
  each result replaced the one before it.
- **Fix:** New `takeNewResults` in `client/src/data/group.ts` returns every new settled
  result of this client, oldest first and once each (open requests stay unseen until they
  settle). `MapScreen` keeps a queue `groupAlerts`; one `GroupAlert` shows at a time, keyed
  by request id, and OK removes the first so the next result appears. Closing the plan or
  opening another invite clears the queue.
- **Checked:** Browser at 390 x 844, room `bw1bk3zesk8t`, guest tab on build
  `michi-shell-39b39f706887`. After the fix the guest asked for a Fuel station and a Stop;
  the host declined the Fuel and accepted the Stop in one step. The guest saw "Stop
  request declined" ("1 declined, 0 accepted."), pressed OK, then "Stop added to the
  route" ("0 declined, 1 accepted."), pressed OK, then no popup. History showed 4 rows;
  the drive sheet listed 3 group stops (Lookout 47.0 km, Stop 84.0 km, Food 85.1 km) and
  3 pins. Before the fix (build `michi-shell-ab6d448a2135`) the same flow with two accepted
  requests showed only the first popup and lost the Food result. Node: new unit test for
  two results settling together (103 tests pass, 0 fail).

## 17. Escape on a result popup over the stop picker also cancelled the picker

- **Symptom (found in the `r` pass):** In a 2-person drive (Driver host, guest) on the
  Ballarat 113 km plan, the guest asked for a Lookout stop, then opened "Request a stop"
  again and placed a point 84.0 km along the route. While the picker was open, the host
  accepted the first request. The alert "Stop added to the route" appeared over the
  picker. One Escape closed the alert and also cancelled the picker: the pickbar and the
  pickfoot disappeared and the placed point was lost.
- **Cause:** The picker listens for Escape on `document` (`MapScreen`), and `GroupAlert`
  listens for Escape on `window`. Both handlers ran for the same key press.
- **Fix:** `MapScreen` keeps `groupAlertOpenRef` (true while a result popup is on
  screen). The picker's Escape handler returns without cancelling while that ref is true,
  so Escape closes only the popup; the next Escape cancels the picker.
- **Checked:** Browser at 390 x 844, room `96ywvz83u6dm`. After the fix (build
  `michi-shell-aa0a12f7b841`): with the popup over the picker (point 84.0 km along, moved
  23.3 km to the road), the first Escape closed the popup and the picker stayed with its
  point, hint and Send request button; focus fell to the page body. A map click moved
  the point (62.3 km along, moved 10.0 km); the second Escape cancelled the picker and
  returned to the Drive plan. With a new stop requested and the picker open (point
  84.0 km along, moved 18.8 km to the road), Enter on the focused OK button closed the
  popup and kept the picker and its point. The drive sheet listed 2 group stops (39.6 km
  and 68.8 km along) with 2 pins and the route stayed 113 km. Before the fix (build
  `michi-shell-39b39f706887`) the same flow lost the picker on the first Escape.

## 18. A renamed member kept their old name, and a reconnect could drop them and their vote

- **Symptom (found in the `j` pass):** In a 2-person drive (Driver host, guest) on the
  Ballarat 113 km plan (room `p43a94czkqns`), the guest asked for a generic Stop. The host
  saw "Guest asks to stop here". The guest renamed to Jo: the member list showed Jo, but
  the open card still said "Guest asks to stop here". After the host accepted, the
  history row read "Guest · 0 declined, 1 accepted" and the drive sheet row read "Stop |
  47.0 km along · asked by Guest".
- **Cause:** The vote card, decided history and group stop row used `byName`, which the
  relay saves on the request when it is made. Also, `relay/server.mjs` dropped a member at
  once when their event stream closed. A rename closes the old stream and opens a new one;
  if the old close was handled first, the member was removed and their votes were pruned
  from open requests, which could settle those votes as if the member had left.
- **Fix:** New `requesterName` in `client/src/data/group.ts` returns the current member
  name and falls back to `byName` when the member has left; `GroupSheet` and `MapScreen`
  group stops use it. In `relay/server.mjs`, `joinEvents` points the member at the new
  stream before ending the old one, so the old stream's close cannot drop the member
  that just reconnected. A closed stream and `POST /leave` still drop the member at
  once. (A fresh-eyes review cut the 4-second stream-grace timer that an earlier version
  of this fix added: the reorder alone keeps the member and the vote.)
- **Checked:** Browser at 390 x 844. Before the fix (build `michi-shell-aa0a12f7b841`) the
  open card, history and drive sheet group stop kept "Guest" after the rename to Jo. After
  the fix (build `michi-shell-bad83310cf52`, room `v3xl2v5t3d9q`): the open card read "Jo
  asks to stop here · 84.0 km along"; the drive sheet row read "Stop | 47.0 km along ·
  asked by Jo" with 1 pin and route 113 km; history rows read "Jo · 0 declined, 1
  accepted" and "Jo · 1 declined, 0 accepted". Node: new unit test for `requesterName`
  and new relay test 'a renamed member keeps their place and vote; a closed stream drops
  them at once' (105 tests pass, 0 fail).

## 19. The generic stop popup said "Your Stop stop"

- **Symptom (found in the `j` pass):** In the room `p43a94czkqns` the guest asked for a
  Stop (type other) and the host accepted. The guest popup read "Your Stop stop is now on
  the route for everyone in the drive."
- **Cause:** `GroupAlert` added " stop" to `stopLabel(request.type)`, and the label for
  type `other` is "Stop".
- **Fix:** New `stopPhrase` in `client/src/data/group.ts` returns "stop" for type `other`
  and "Lookout stop", "Fuel station stop" or "Food stop" otherwise. `GroupAlert` uses
  it for the accepted and declined text.
- **Checked:** Browser after the fix (build `michi-shell-bad83310cf52`, room
  `v3xl2v5t3d9q`): the accepted popup read "Stop added to the route" with "Your stop is
  now on the route for everyone in the drive." and "0 declined, 1 accepted.", OK focused;
  the declined popup read "Stop request declined" with "More people declined your stop
  than accepted it, so it was dropped from the drive." and "1 declined, 0 accepted.".
  Node: new unit test for `stopPhrase` (105 tests pass, 0 fail).

## 20. A refused stop request blamed the connection

- **Symptom (found in the `e` pass):** In a 1-person drive (Driver host) on the Ballarat
  113 km plan (room `lbvayhc5dn4m`), the drive already had 12 open stop requests. The
  host opened "Request a stop", picked Stop at 47.0 km along and pressed "Send request"
  (13th request). The picker said "The group relay could not take the request. Check the
  connection and try again.", but the connection was fine: the relay answered HTTP 409
  `too many open requests` (cap `MAX_OPEN_REQUESTS = 12`). Retrying could never work
  until an open request was decided.
- **Cause:** `useGroup` `post` returned only `response.ok`, and `sendPick` always used
  the connection message.
- **Fix:** `useGroup` `post` now reads the relay's `error` word on a refused request;
  `requestStop` returns `{ ok, error }` and `vote` still returns a boolean. New
  `requestRefusedText(error)` in `client/src/data/group.ts` says "This drive has too
  many open stop requests. Wait for a vote to finish, then try again." for `too many open
  requests`, and keeps the connection message for a network failure or other refusal.
  `MapScreen` `sendPick` uses it.
- **Checked:** Browser at 390 x 844, room `wlxza99hvu3d`. Before the fix (build
  `michi-shell-bad83310cf52`): 12 open requests (made with the host's client id), 12
  open cards in the group sheet, the 13th request showed the connection message.
  After the fix (build `michi-shell-19a4e47f21dd`): the 13th request showed "This drive
  has too many open stop requests. Wait for a vote to finish, then try again."; the
  picker stayed open with "Stop | 39.6 km along the route · moved 24.6 km to the road".
  A guest joined and declined one old request (history row "Stop · Declined | Jo ·
  1 declined, 0 accepted", where Jo is the host's remembered name); after closing the
  result popup, "Send request" succeeded:
  the picker closed and the group sheet listed 12 open cards (11 old and the new one).
  Node: new unit test for `requestRefusedText` (106 tests pass, 0 fail).

## 21. Result popups let Tab go behind them, and the fuel popup kept focus on one button

- **Symptom (found in the `v` pass):** Two modal popups (`role="alertdialog"`,
  `aria-modal="true"`). (a) 2-person room `wx9r6dila28s`, host Driver (Ballarat 113 km
  plan, Group drive sheet open) requested a Food stop and guest accepted. The popup "Stop
  added to the route" opened with OK focused. Tab took focus out of the popup to the map
  canvas, the search input and page buttons behind the scrim; Shift+Tab also left the
  popup. (b) 1-person room `dd6k8mtkuu4t` was used later; the fuel popup was tested on
  the Ballarat 113 km plan with a test car in the garage (4 L tank, 10.0 L/100 km, about
  40.0 km on a full tank; localStorage `michi.garage.v1`). The popup "One tank is not
  enough" opened with "Plan the stops" focused. Tab and Shift+Tab never moved to "Not
  now": focus stayed on "Plan the stops" on every press.
- **Cause:** Neither popup kept focus inside the dialog; both listened for keys on
  `window` and did nothing for Tab. `FuelAlert` also had `onDismiss` (a new arrow
  function from `MapScreen` on every render) in its effect deps, so each parent render
  ran the effect again and focused "Plan the stops" again.
- **Fix:** New hook `client/src/useDialogKeys` in `client/src/useDialogKeys.ts`: it
  focuses the first action on open, keeps Tab and Shift+Tab inside the dialog (wrapping
  between its buttons), closes on Escape, and attaches its listeners once so a parent
  re-render cannot pull focus back. `GroupAlert` and `FuelAlert` use it.
  `FuelAlert` focuses "Plan the stops" when stops could be planned and its secondary
  button ("Not now" or "Close") when none could be.
- **Checked:** Browser at 390 x 844. Before the fix (build `michi-shell-19a4e47f21dd`):
  GroupAlert Tab sequence left OK for the canvas, the search input and a button
  (`inAlert: false`); FuelAlert Tab and Shift+Tab stayed on "Plan the stops" every
  time. After the fix (build `michi-shell-0d33785e13d7`): room `dd6k8mtkuu4t`, host
  requested a Food stop and guest (Guest) accepted; over the open Group drive sheet the
  popup "Stop added to the route" / "Your Food stop is now on the route for everyone in
  the drive." kept focus on OK through Tab, Tab, Shift+Tab, Shift+Tab and an 0.8 s wait;
  Escape closed the popup and the Group drive sheet stayed open (focus fell to the page
  body, as after other popups). Fuel popup on the same build: start on "Plan the stops",
  Tab to "Not now", Tab back to "Plan the stops", Shift+Tab to "Not now", Shift+Tab
  back to "Plan the stops"; after a 1.2 s wait focus stayed on "Plan the stops"; Escape
  closed the popup and the Drive plan sheet stayed open (focus fell to the page body).
  No new Node test (the hook needs a DOM); 106 tests pass, 0 fail.

## 22. The fuel plan stopped for 0.0 L at a station 200 m after the last fill

- **Symptom (found in the `k` pass):** Ballarat 113 km plan with a test car in the
  garage (5 L tank, 10.0 L/100 km, about 50.0 km on a full tank, Unleaded 91; the tank
  minimum in the Garage form is 5 L). The fuel popup "One tank is not enough" said
  "Michi found 4 stations selling Unleaded 91 along the way...". After "Plan the stops"
  the Drive plan listed 4 fuel stops, two of them 200 m apart: "Burk Kingsville ...
  Unleaded 91 179.3 c/L · 8.4 km along · 1976 m off route — Put in 0.8 L for $1.50" and
  "Unleaded 91 179.5 c/L · 8.6 km along · 601 m off route — Put in 0.0 L for $0.03".
- **Cause:** With no station that could finish the drive, `planFuel` filled to full at
  the cheapest reachable station (8.4 km), then picked the next cheapest reachable
  station (8.6 km). The car was still almost full, so only 0.02 L fitted in the tank.
- **Fix:** `client/src/data/fuel.ts`: when no station can finish, `planFuel` now picks
  the cheapest reachable station that can take at least `MIN_FILL_L` (0.5 L); if none
  can, it falls back to the old choice. The station 200 m after a fill no longer becomes
  a stop.
- **Checked:** Browser at 390 x 844. Before the fix (build `michi-shell-0d33785e13d7`):
  the popup said 4 stations and the list showed the 8.4 km and 8.6 km stops with "Put in
  0.0 L for $0.03". After the fix (build `michi-shell-1b046b5ba2b0`): the popup said
  "Michi found 3 stations selling Unleaded 91 along the way..."; the list showed 3 stops:
  Burk Kingsville 8.4 km, "Put in 0.8 L for $1.50"; 7-Eleven Melton South 43.9 km, "Put
  in 3.5 L for $6.53"; mobil ballan westbound 77.9 km, "Put in 3.4 L for $6.77"; "Fuel
  bought on the way: $14.80. The car starts on a full tank." Node: new test in
  `client/tests/stress.test.ts` with the same 113 km route, tank and four stations
  (107 tests pass, 0 fail).

Also checked in the `k` pass: the fuel failure popup. Ballarat plan with an E85 test car
(5 L tank, about 50 km on a full tank), which has no station in reach in the price list:
the popup read "One tank is not enough" with "No station selling Ethanol 85 with a
published price is within reach of the fuel left (about 50 km), so Michi cannot plan
fuel stops for this drive.", only a "Close" button, focused. Escape closed it and the
Drive plan stayed open (focus fell to the page body); the Drive plan showed the same
reason.

## 23. A cancelled "Add Home" still saved the next destination as Home

- **Symptom (found in the `p` pass):** Fresh browser storage with no saved places
  (chips "Add Home" and "Add Work"). Clicking "Add Home" changed the search placeholder
  to "Search for your home", but focus stayed on the chip button, not the search field.
  Pressing Escape in the search field cleared the search, but the placeholder stayed
  "Search for your home". A later normal search for Ballarat (and picking it) silently
  saved Ballarat as Home: the chip became "Home" and `michi.places.v1` held Ballarat.
- **Cause:** `MapScreen`: `pickSavedPlace` did not move focus to the search input, and the
  search input's Escape handler cleared `addingStop` but not `savingChip`; only the
  results Cancel button cleared `savingChip`.
- **Fix:** `client/src/screens/MapScreen.tsx`: `pickSavedPlace` focuses the search input
  after "Add Home" / "Add Work"; the search input's Escape handler also clears
  `savingChip`, so a cancelled add restores "Where to?" and a later destination is not
  saved.
- **Checked:** Browser at 390 x 844. Before the fix (build `michi-shell-1b046b5ba2b0`):
  after clicking "Add Home" focus was the chip (`BUTTON.chip chip--ghost`); after Escape
  in the search input the placeholder was still "Search for your home"; picking Ballarat
  left `michi.places.v1` with Ballarat as `home` and the chip read "Home". After the fix
  (build `michi-shell-a01d358141d5`): clicking "Add Home" focused the search input
  (`INPUT.searchbar__input`); Escape restored the placeholder "Where to?", focus fell to
  the page body and the chips stayed "Add Home" / "Add Work" with the hint. A later
  Ballarat search planned the drive and left `michi.places.v1` empty; the chips stayed
  "Add Home" / "Add Work". Adding Home for real (typing Carlton, picking it) saved
  Carlton, planned it and changed the chip to "Home"; after a reload the chip was still
  "Home" and tapping it planned Carlton (1.8 km from you). No new Node test (the
  handlers live in the React screen); 107 tests pass, 0 fail.

## 24. The departure calendar opened with focus outside it

- **Symptom (found in the `q` pass):** On the Public transport plan (Ballarat), the
  "Pick a date" button opened the calendar popup (`role="dialog"`, "Choose departure
  date"). Focus stayed outside the dialog (on the map canvas in the test), and Tab moved
  to the search input, Account, compass and zoom buttons behind the sheet, not into the
  calendar.
- **Cause:** `CalendarPopup` in `client/src/components/TravelControls.tsx` never moved
  focus into the popup and had no Tab handling. It is rendered hidden until a layout
  effect measures its position, so focusing on mount alone would not work.
- **Fix:** `CalendarPopup` now uses `useDialogKeys` (focus the chosen day, keep Tab and
  Shift+Tab inside the dialog, Escape closes and returns focus to "Pick a date"). A
  small effect focuses the chosen day once the popup has its position; picking a day
  also returns focus to "Pick a date".
- **Checked:** Browser at 390 x 844, Public transport plan to Ballarat. Before the fix
  (build `michi-shell-a01d358141d5`): calendar open, focus on the map canvas; Tab went
  to the search input, Account, compass, Zoom in, Zoom out. After the fix (build
  `michi-shell-3813e751fc59`): opening the calendar focused "Thu 17 Dec 2026" inside the
  dialog; Tab moved to Fri 18, Sat 19, Sun 20 Dec (all inside the dialog); Shift+Tab
  moved back; a click on "Next month" kept focus on it and showed January 2027, Tab
  moved to "Fri 1 Jan 2027"; Escape closed the calendar and focused "Pick a date".
  Reopening focused the chosen day again; picking "Fri 18 Dec 2026" closed the calendar,
  focused "Pick a date", set the date field to 18/12/2026 and replanned ("Leaves at
  21:44 on Fri 18 Dec 2026..."). No new Node test (needs a DOM); 107 tests pass, 0 fail.

## 25. A member who left still had their open stop request decided

- **Symptom (found in the `z` pass):** In a 3-person drive (Driver host, Ann, Bob) on
  the Ballarat 113 km plan, Ann asked for a Lookout stop (69.2 km along, moved 13.6 km
  to the road) and the host declined ("0 accepted · 1 declined · 1 waiting"). Ann then
  closed her plan and left the drive; the member list became Driver and Bob, yet the
  open card still said "Ann asks to stop here" and kept counting Ann's request. The host
  changed to Accept: the request settled as accepted, history read "Lookout · Added to
  the route | Ann · 0 declined, 1 accepted", and the drive sheet listed "Lookout |
  69.2 km along · asked by Ann" though Ann was no longer in the drive.
- **Cause:** `relay/server.mjs` `dropMember` pruned the leaving member's votes from
  open requests but kept an open request made by the leaving member, so the remaining
  members could still settle it.
- **Fix:** `dropMember` now removes open requests whose requester is the member who
  left. Settled requests stay in the history (byName fallback), and other open requests
  keep their votes minus the leaver's.
- **Checked:** Browser at 390 x 844. Before the fix (build `michi-shell-3813e751fc59`):
  after Ann left, the card stayed and the host's Accept added the stop asked by Ann.
  After the relay restart with the fix: after Ann left there were 0 open cards and 0
  decided rows, members Driver and Bob; Bob then asked for a Food stop (69.0 km along,
  moved 11.2 km to the road), the host accepted, history read "Food · Added to the
  route | Bob · 0 declined, 1 accepted", Bob saw the popup "Stop added to the route" /
  "Your Food stop is now on the route for everyone in the drive." / "0 declined, 1
  accepted." with OK focused, and the drive sheet listed "Food | 69.0 km along · asked
  by Bob". Node: new relay test 'an open request goes when the member who asked leaves
  the drive' (108 tests pass, 0 fail).

## 26. The Drive plan sheet opened with no focus and ignored Escape

- **Symptom (found in the `g` again pass):** Picking Ballarat opened the 113 km Drive
  plan with keyboard focus on the page body, and pressing Escape did not close it. The
  other sheets (Invite, Account, Garage, Group) and the stop picker already focused
  their Close/Cancel button and closed on Escape (items 9, 10, 11).
- **Cause:** `DriveSheet` had no initial focus and no Escape handler, and neither did the
  loading/no-route drive sheet in `MapScreen`.
- **Fix:** `client/src/screens/DriveSheet.tsx` focuses its "Close drive plan" button on
  open and closes the plan on Escape. `MapScreen.tsx` gives the loading/no-route drive
  sheet the same close-button focus and Escape close. In both, Escape pressed inside the
  departure calendar (`role="dialog"`) is left to the calendar, so it closes only the
  calendar and returns focus to "Pick a date".
- **Checked:** Browser at 390 x 844. Before the fix (build `michi-shell-3813e751fc59`):
  focus after opening Ballarat was BODY and Escape left the sheet open. After the fix
  (build `michi-shell-2eca50c0c3e9`): opening Ballarat focused "Close drive plan"; Tab
  went to the first travel-mode chip and Shift+Tab back; Escape closed the plan (0
  sheets, "Where to?", 2 chips). On Public transport, the calendar focused "Thu 17 Dec
  2026"; Escape closed only the calendar and focused "Pick a date"; the next Escape
  closed the plan. On the no-route sheet (Ballarat with stop Port Campbell on Public
  transport), focus was on "Close drive plan"; Escape in the calendar closed only the
  calendar and focused "Pick a date"; the next Escape closed the plan. No new Node test
  (needs a DOM); 108 tests pass, 0 fail.

## 27. A new destination kept the old group drive and room

- **Symptom (found in the `h` pass):** In a 2-person live drive (host Driver on Ballarat,
  113 km; guest joined, "2 in the drive"), the host searched Geelong from the search bar
  and picked it while the Drive plan was open. The host's sheet showed Geelong 73.4 km
  with the group chip still at 2 and the same room code. The guest stayed on Ballarat
  113 km and also showed 2 in the drive, so one room had two different destinations.
- **Cause:** `MapScreen` `chooseDestination` replaced the destination and route but did
  not clear the live group room, so both tabs stayed members of the same room.
- **Fix:** `chooseDestination` now calls `leaveGroup()` for a normal new destination
  (unless choosing a stop or an invite link). This matches closing the plan: the old room
  drops this member and the next Invite starts a new room.
- **Checked:** Browser at 390 x 844. Before the fix (build `michi-shell-2eca50c0c3e9`):
  host on Geelong 73.4 km still showed group chip 2; guest on Ballarat 113 km also showed
  2. After the fix (build `michi-shell-27c1d7861cc9`): host on Geelong 73.4 km had no
  group chip; guest stayed on Ballarat 113 km and dropped to 1 in the drive; the guest's
  Group sheet listed only Driver (YOU), no host; the host's new Invite link had a new room
  code. No new Node test (needs a DOM); 108 tests pass, 0 fail.

## 28. Pasting an invite link left the stop picker open from the old drive

- **Symptom (found in the `i` pass):** In a 2-person drive on Ballarat (113 km), the host
  opened Request a stop and placed a Lookout (70.1 km along, moved 18.7 km to the road).
  A link to another group drive (Geelong) was pasted into the tab. The host moved to the
  new room, but the Drive plan was hidden (0 sheets) and the picker stayed open with the
  old point resnapped to the new route: "Lookout | 26.0 km along the route · moved 53.6 km
  to the road", with Cancel and Send request.
- **Cause:** `MapScreen` `applyInvite` replaced the destination, room and alerts but did not
  clear `picking`, `pickPoint`, `pickError` or `pickSending`.
- **Fix:** `applyInvite` now calls `leaveGroup()` before it sets up the new invite. This
  clears the picker, its chosen point, any in-progress send flag and old group popups.
- **Checked:** Browser at 390 x 844. Before the fix (build `michi-shell-27c1d7861cc9`):
  after the paste, 0 sheets, picker open, pickfoot Lookout 26.0 km along, moved 53.6 km.
  After the fix (build `michi-shell-217e7e9892ed`): after the paste, 1 Drive plan sheet
  (Geelong, 73.4 km, invited note, "Group drive, 2 in the drive", focus on Close drive
  plan), no pickbar or pickfoot; old guest chip 1, new Geelong host chip 2. No new Node
  test (needs a DOM); 108 tests pass, 0 fail.

## 29. The out-of-window timetable note blamed "Today" for a chosen date

- **Symptom (found in the `j` again pass):** On the Public transport plan (Ballarat),
  typing 15/03/2027 in Departure date showed the note "The saved timetable covers 9 Dec
  2026 to 14 Mar 2027. Today is outside that window, so check times before you travel."
  Today was 18 Dec 2026, inside the window; only the chosen date was outside.
- **Cause:** `planTransit` in `client/src/data/transit.ts` used the same "Today" wording
  for the live time and for a typed departure date.
- **Fix:** The note now says "This date is outside that window, so check times before you
  travel." The test in `client/tests/transit.test.ts` matches the new wording.
- **Checked:** Browser at 390 x 844. Before the fix (build `michi-shell-217e7e9892ed`),
  after typing 15/03/2027 the note said "Today is outside that window". After the fix
  (build `michi-shell-f9a4ee02252a`), the note said "This date is outside that window",
  the date field showed 15/03/2027 with no invalid mark, and the plan showed "Leaves at
  13:38 on Mon 15 Mar 2027" and about 1 h 50 min / arrive 15:28. Node: 108 tests pass,
  0 fail (the existing out-of-window test now checks the new wording).

## 30. A pasted invite link kept the search results and "Add Home" state

- **Symptom (found in the `s` pass):** Tapping "Add Home" and typing "Bal" showed 7
  results. Pasting a Ballarat invite link (same-document hash change) opened the 113 km
  Drive plan, but the 7 results stayed on top of it and the placeholder still read
  "Search for your home". With no query typed, closing the invited plan left the
  placeholder "Search for your home" and the Add Home intent active.
- **Cause:** `MapScreen` `applyInvite` did not clear `focused`, `query` or `savingChip`,
  and `closePlan` did not clear `savingChip`.
- **Fix:** `applyInvite` now clears the search query, focus and saved-place intent.
  `closePlan` also clears the saved-place intent.
- **Checked:** Browser at 390 x 844. Before the fix (build `michi-shell-f9a4ee02252a`):
  after the paste, 7 results showed over the Ballarat 113 km plan and placeholder stayed
  "Search for your home"; after closing an empty "Add Home" invite, placeholder stayed
  "Search for your home". After the fix (build `michi-shell-1c839c6100b0`): the pasted
  link showed only the Ballarat 113 km Drive plan (invited note, 0 results, placeholder
  "Where to?", focus Close drive plan); after close, placeholder "Where to?" and chips
  "Add Home" / "Add Work"; a normal Carlton search left `michi.places.v1` unset. No new
  Node test (needs a DOM); 108 tests pass, 0 fail.

## 31. Switching cars kept the old fuel popup key and stop acceptance

- **Symptom (found in the `r` pass):** With a Small car (5 L tank, 8.0 L/100 km) on the
  113 km Ballarat drive, the fuel popup showed "One tank is not enough". After "Not
  now", switching to a Big car (60 L tank, covers the drive) and back to Small did not
  show the popup again; the Drive plan only showed the warning and "Plan the fuel
  stops". The `stopsAccepted` flag also survived a car change, so accepting stops for
  one car could show them for another car without asking.
- **Cause:** `alertKey` became null for the Big car, but the effect did not clear
  `alertedKeyRef`; `updateGarage` did not reset `stopsAccepted`, `alertOpen` or
  `alertedKeyRef` when `activeId` changed.
- **Fix:** The alert effect clears `alertedKeyRef` when there is no alert key.
  `updateGarage` resets `stopsAccepted`, `alertOpen` and `alertedKeyRef` whenever the
  active car changes.
- **Checked:** Browser at 390 x 844 with two seeded garage cars. Before the fix (build
  `michi-shell-1c839c6100b0`): after dismissing Small's alert, switching to Big showed
  "One full tank covers this drive, arriving with about 50.9 L"; switching back to Small
  showed 0 popups and only the warning / "Plan the fuel stops". After the fix (build
  `michi-shell-88642f57fe4c`): switching back to Small in Garage opened "One tank is not
  enough" again; "Not now" stayed in Garage and closing it showed the warning with 0
  stops. "Plan the stops" closed Garage to the Drive plan with 1 stop; switching to Big
  showed the full-tank note and 0 stops; switching back to Small opened the popup again
  and "Plan the stops" showed 1 stop. No new   Node test (React state); 108 tests pass, 0 fail.

## 32. One Escape closed two popups at once

- **Symptom (found in the `e` repeat pass):** In a 3-person drive on the 113 km Ballarat
  plan with the Small car, the fuel popup "One tank is not enough" was open over Garage.
  Ann accepted the host's Lookout stop, so "Stop added to the route" appeared over the
  fuel popup (2 alertdialogs, focus on OK). One Escape press closed both popups and focus
  fell to the page body.
- **Cause:** `useDialogKeys` attached a separate window keydown listener for each open
  dialog, and every listener handled the same Escape event.
- **Fix:** `client/src/useDialogKeys.ts` now checks that its dialog is the top-most
  `[role="alertdialog"], [role="dialog"]` in the page before handling Escape or Tab. When
  a popup closes and another dialog stays open, focus moves to the first control in the
  remaining dialog.
- **Checked:** Browser at 390 x 844. Before the fix (build `michi-shell-88642f57fe4c`):
  one Escape closed both popups (0 alertdialogs, focus on BODY, Garage still open). After
  the fix (build `michi-shell-b48cda4fcc1c`): with both popups open (focus on OK), one
  Escape closed only the group popup, leaving the fuel popup with focus on "Not now"; Tab
  moved to "Plan the stops"; a second Escape closed the fuel popup and left the open
  Garage sheet. No new Node test (needs a DOM); 108 tests pass, 0 fail.

## 33. Search results covered the Account sheet (minor)

- **Symptom:** On the built app, typing "Ball" showed 7 search results. Clicking the
  Account button opened the Account sheet, but the results panel stayed on screen above
  it: the email field and the "Create account" button were covered, and a click at
  their position hit the search results panel instead.
- **Cause:** The Account button did not end the active search, so `focused`/`query`
  stayed set. `.results` has `z-index: 30` and `.sheet` has `z-index: 20`.
- **Fix:** In `client/src/screens/MapScreen.tsx`, the Account button clears the query,
  closes the results, and cancels an armed Add stop or Add Home/Work before it opens
  the Account sheet (same reset as Cancel and Escape in the search field).
- **Checked:** Before the fix (build `michi-shell-b48cda4fcc1c`): with "Ball" typed,
  the Account sheet and `.results` were both present; `elementFromPoint` at the email
  field and at "Create account" returned the results section. After the fix (build
  `michi-shell-47c96bb38cc0`): results count 0, input empty, focus on "Close account";
  the email field and Create account button were top-most and accepted typed text
  (name "Bella", email "bella@example.com"); Escape closed Account with an empty
  "Where to?" search. Also checked by keyboard (Tab from the search field to Account,
  Enter), and with "Add Home" armed: the armed chip cleared, and a later Ballarat plan
  left Home unsaved (`michi.places.v1` null). No new Node test (React state).

## 34. A second tab overwrote Home when it saved Work

- **Symptom (found in the `s` again pass):** With Michi open in two tabs, tab 1 saved Home
  (Richmond). Tab 2, opened before that, still showed "Add Home" and the hint "No saved
  places yet". Tab 2 then saved Work (Geelong) and wrote `{ home: null, work: Geelong }`.
  Home was lost in both tabs after a reload. The garage and theme had the same stale state:
  a car added or a theme chosen in one tab did not show in the other.
- **Cause:** `MapScreen` loaded saved places, the garage and the theme from `localStorage`
  once at mount and did not listen for `storage` events from other tabs.
- **Fix:** `client/src/screens/MapScreen.tsx` now listens for `storage` events and reloads
  saved places, the garage and the theme when another tab changes them (or clears storage).
  A changed active car resets the fuel popup key and stop acceptance, like a car change in
  Garage. `GARAGE_KEY` in `client/src/data/garage.ts` and `THEME_KEY` in
  `client/src/data/theme.ts` are exported for this.
- **Checked:** Browser at 390 x 844. Before the fix (build `michi-shell-47c96bb38cc0`): tab 2
  opened first showed "Add Home"/"Add Work"; after tab 1 saved Home (Richmond), tab 2 still
  showed "Add Home" and saved Work (Geelong) as `{ home: null, work: Geelong }`; tab 1 after
  reload showed "Add Home" and "Work". After the fix (build `michi-shell-93960d341ccf`):
  tab 2 changed to "Home"/"Add Work" with no hint after tab 1 saved Home; tab 2 then saved
  Work and storage held both Richmond and Geelong; tab 1 after reload showed "Home" and
  "Work". With tab 2's Garage open (0 cars), tab 1 wrote two cars to storage: tab 2 showed
  both rows (Big active, Small) without reopening. Tab 1 set the theme to dark: tab 2
  switched to dark. With tab 2 on the Ballarat 113 km plan and Big active ("One full tank
  covers this drive, arriving with about 50.9 L"), tab 1 made Small active: tab 2 opened the
  fuel popup "One tank is not enough"; after "Not now" the plan showed 2020 Test Small and
  the warning. Tab 1 made Big active again: tab 2 showed the full-tank note and no popup.
  No new Node test (React state); 108 tests pass, 0 fail.

## 35. A rename in one tab left the other tab's group name stale

- **Symptom (found in the `p` again pass):** With Michi open in two tabs in one live group
  drive (tab A hosted Ballarat, tab B joined by the invite link), tab B renamed to "Alex"
  in Group drive. `michi-group-name` became "Alex" and tab B's list showed Alex, but tab
  A's open Group drive sheet still showed "Driver" in "Your name" and its own member was
  still "Driver You Host" in the drive. The relay kept the old name for tab A.
- **Cause:** `MapScreen` loaded the group name from `localStorage` once at mount (and on
  host/join). Its `storage` listener followed saved places, the garage and the theme, but
  not `michi-group-name`; `GroupSheet` kept the initial name in a draft that did not follow
  the `myName` prop.
- **Fix:** `client/src/data/group.ts` exports `NAME_KEY`. `client/src/screens/MapScreen.tsx`
  updates `myName` from `loadName()` when another tab changes or clears storage, so the
  room stream reconnects with the new name and the relay updates the member.
  `client/src/screens/GroupSheet.tsx` syncs the "Your name" draft when `myName` changes.
- **Checked:** Browser at 390 x 844. Before the fix (build `michi-shell-93960d341ccf`): tab A
  showed "Driver You Host" and input "Driver" while storage held "Alex" and tab B showed
  "Alex Host", "Alex You". After the fix (build `michi-shell-cdafe855ae59`): tab B renamed to
  Alex; tab A's open sheet input changed to "Alex", its member list became "Alex You Host",
  "Alex", and tab B's list became "Alex Host", "Alex You"; storage was "Alex". Tab A then
  renamed to Sam: tab B's open sheet input and list changed to "Sam" ("Sam Host", "Sam
  You") and storage was "Sam". No new Node test (React state); 108 tests pass, 0 fail.

## 36. Back from a pasted invite link left the drive open and the tab in the group

- **Symptom (found in the `d` again pass):** A second tab pasted an invite link for the
  host's Ballarat drive as a same-document hash change and joined (chip 2). Pressing Back
  removed `#drive=` from the address bar, but the invited Ballarat Drive plan stayed open
  with the invited note and chip 2, and the host's Group drive sheet still listed two
  live members. A reload then showed a fresh home screen, so the browser state and the
  address did not match.
- **Cause:** `MapScreen`'s invite effect returned early when the location hash held no
  valid invite. It did not close the drive that an earlier invite had opened, so the
  plan and the room stayed after the browser went Back to the plain URL.
- **Fix:** `client/src/screens/MapScreen.tsx` adds `invitedRef` (kept in step with the
  `invited` state). On a hash change with no valid invite, the effect calls `closePlan()`
  when the open drive came from an invite, which closes the sheet and leaves the room
  through `leaveGroup()`. Back or Forward between two invite hashes opens the invite in
  that hash and joins its room.
- **Checked:** Browser at 390 x 844, relay on port 3000. Before the fix (build
  `michi-shell-cdafe855ae59`): host Driver on Ballarat (Invite friends link with room
  code); second tab pasted the link and joined (Drive plan, invited note, chip 2); after
  Back the hash was empty but the Drive plan, invited note and chip 2 stayed, and the
  host's Group drive sheet listed "Driver You Host" and "Driver", both Live. After the
  fix (build `michi-shell-8ed27d29e00c`): after Back there were 0 sheets, no invited note,
  placeholder "Where to?", the home screen with "Add Home" / "Add Work", the host chip
  was 1 and the host listed only "Driver You Host". Forward reopened the invited
  Ballarat drive (invited note, chip 2) and the host listed two members again. With two
  pasted invites, Back from the Geelong link opened the invited Ballarat drive (title
  Ballarat, chip 1) and the Geelong host dropped from chip 2 to 1. Close drive plan on an
  invited drive still cleared the hash, closed the sheet and left the room. No new Node
  test (React state); 108 tests pass, 0 fail.

## 37. The host lost the Host badge after leaving and reopening the invite link

- **Symptom (found in the host-leaves pass):** Host and guest were in a live Ballarat
  drive (host rows "Driver You Host", "Driver"; guest rows "Driver Host", "Driver
  You"). The host closed the Drive plan, which left the room (guest chip 1). The host
  then reopened the same invite link in the same tab: the invited drive opened and the
  host rejoined (chip 2), but the host rows were "Driver", "Driver You" and the guest
  rows were "Driver You", "Driver". No member had the Host badge.
- **Cause:** `relay/server.mjs` took the role from the joining tab's `role` query
  (`existing?.role === 'host' ? 'host' : askedRole`), and the client always joins an
  invite link as `member`. Nothing remembered the host of a room after the host left,
  so reopening the host's own link made them an ordinary member. The same rule also let
  any joining tab claim `role=host` while the host was present.
- **Fix:** `relay/server.mjs` keeps `room.hostId`. A joining tab gets the host role
  when it is the remembered host client or was already host. A `role=host` claim is
  granted only when no host is currently in the room, and it becomes the remembered
  host; a claim while a host is present is ignored, so friends stay members.
  `client/src/data/group.ts` adds `loadHostedRooms`, `rememberHostedRoom` and
  `isHostedRoom` (localStorage `michi-hosted-rooms.v1`, last 20 room codes, shared by
  the browser's tabs). `client/src/screens/MapScreen.tsx` remembers the room when
  Invite friends starts a group drive and asks for the host role when that browser
  reopens the link, so a new tab or a fresh room made by the same link keeps the
  badge. Two new Node relay tests: the host keeps the badge after leaving and
  reopening (and a member claim while the host is present is refused), and a host
  claim moves the badge only when no host is in the drive.
- **Checked:** Browser at 390 x 844, relay on port 3000. Before the fix (build
  `michi-shell-8ed27d29e00c`): same-tab reopen showed no Host badge (rows above).
  After the fix (build `michi-shell-c08e91c940ac`): same-tab reopen showed host rows
  "Driver", "Driver You Host" and guest rows "Driver You", "Driver Host"; a new tab
  of the same browser opened while the host was away took the badge (host rows
  "Driver", "Driver You Host"; guest rows "Driver You", "Driver Host"); after the
  guest and that tab left (room empty) the same link made a fresh room and showed
  "Driver You Host" (chip 1). 110 Node tests pass, 0 fail.
- **Limit:** The Host badge is a display role, not a permission. It follows the tab
  that started the room (same client id) or the browser's stored hosted-room list.
  Another person's browser that opens the link stays a member; without a host in the
  room a different browser cannot take the badge through the normal UI.

## 38. An account change in one tab left other open tabs stale

- **Symptom (found in the `t` again pass):** With Michi open in two tabs, tab B signed
  out (Tess): tab A still showed "Account: Tess" in the search bar, its Account sheet
  still showed Tess with a Sign out button, and saving a new name from that sheet failed
  with "not signed in". After tab B renamed the account to "Tess Two", tab B and
  `michi-group-name` changed, but tab A still showed "Account: Tess" and "Tess" in its
  sheet. A tab opened while signed out and then a sign-in in another tab left the first
  tab on the "Create account" form.
- **Cause:** The session is an HttpOnly cookie shared by all tabs, but each tab read the
  account only once at mount (`fetchMe`) and when it changed the account itself. The
  `storage` listener followed saved places, the garage, the theme and the group name,
  not the account.
- **Fix:** `client/src/data/account.ts` keeps `ACCOUNT_SYNC_KEY` (`michi-account-sync`);
  `shareAccountChange(user)` writes `{"user": <AccountUser>}` or `{"user": null}` after
  a sign-out, and `readSharedAccount(raw)` reads it back: `null` for a sign-out,
  `undefined` for a value that is not ours (the caller keeps its state).
  `client/src/screens/MapScreen.tsx` shares after register, sign-in, sign-out and rename
  in the Account sheet, after a group-sheet rename of a signed-in account and after an
  OAuth return; the `storage` listener applies the shared value.
  `client/src/screens/AccountSheet.tsx` also fills the "Name in group drives" field when
  the account name changes in another tab, without clearing the "Name saved." message
  after this tab's own save.
- **Fresh-eyes review (20 Dec 2026):** the first version wrote a timestamp to
  `michi-account-sync` and asked the other tabs to call `/api/auth/me` again. It told a
  signed-out reply from a network error by matching the relay's error text ("not signed
  in"), which tied the client to one message and made every account change wait on the
  network. The shared value replaces that: no second request, no message match, and a
  network error cannot sign another tab out because only an explicit sign-out shares
  `null`. The stored value is the profile the Account sheet already shows (id, name,
  email, provider). A Node test for the shared value was added (111 tests).
- **Checked:** Browser at 390 x 844, relay on port 3000. Before the fixes (build
  `michi-shell-c08e91c940ac`): sign-out, rename and sign-in cases above. After (build
  `michi-shell-c0956dfed453`): tab A's Account sheet open signed out; tab B signed in as
  Tess Four and tab A changed live to "Account: Tess Four" (head and name field "Tess
  Four"); tab B renamed to Tess Five and tab A's open sheet showed "Tess Five" in the
  header and the name field, while tab B kept "Name saved."; tab B signed out and tab
  A's open sheet switched to the signed-out form (button "Account", "Create account")
  with `michi-account-sync` = `{"user":null}`. 111 Node tests pass, 0 fail.

## 39. The garage, Home and Work did not follow an account to a new device

- **Symptom (feature gap):** A signed-in account only kept its name and email. Clearing the
  browser or signing in on a new phone lost the garage, Home and Work.
- **Cause:** `MapScreen` stored the garage (`michi.garage.v1`) and saved places
  (`michi.places.v1`) in `localStorage` only, and the relay had no account data endpoint.
- **Fix:** `relay/auth.mjs` adds signed-in `GET /api/auth/sync` and `PUT /api/auth/sync`
  (`{ garage?, places? }`, partial updates allowed); `relay/sync.mjs` validates cars, saved
  destinations and size limits and refuses a bad request whole. The copy lives on the account
  in `accounts.json` and survives a relay restart. `client/src/data/sync.ts` merges local and
  account copies (`planSync`, `mergeGarage`, `mergePlaces`, dirty/owner keys
  `michi-sync-owner` and `michi-sync-dirty`); `client/src/data/account.ts` adds
  `fetchAccountSync` / `pushAccountSync`; `MapScreen.tsx` syncs on sign-in and reconnect,
  sends changes in order, retries after 10 s, and sends offline edits when online again. Data
  left by another account is replaced with the new account's copy, not uploaded.
- **Checked:** 7 new Node tests in `client/tests/sync.test.ts` and 1 relay test in
  `client/tests/account.test.ts` (119 tests pass, 0 fail). Browser on build
  `michi-shell-daa81d5b568e` at 390 x 844: local Home (Ballarat), Work (Geelong) and car Daily
  uploaded on first account registration; cleared storage while signed in restored them;
  adding car Ute while signed in reached the server; sign-out, clear storage and sign-in on the
  same account restored both places and both cars; a second account on the same browser got an
  empty copy (no leak) and signing back in as the first account restored its data; a car added
  offline stayed dirty in `localStorage` and reached the server after reconnecting.
- **Limit:** Another device that stays open does not update live; it pulls on its next load,
  sign-in or reconnect. First sign-in merges cars by id, prefers the account's Home/Work, and
  keeps the account's active car. Two physical devices were not used.

## 40. A 51st car broke garage sync silently

- **Symptom (found in the `z` again pass):** With 50 cars already in the garage on the signed-in
  account, adding a 51st car saved it in `localStorage` but `PUT /api/auth/sync` returned 400.
  No message appeared, `michi-sync-dirty` garage stayed true, the server kept 50 cars, and
  later garage changes would also fail until a car was removed.
- **Cause:** `GarageSheet.addCar` had no car limit, while `relay/sync.mjs` refuses a garage over
  `MAX_SYNC_CARS = 50`.
- **Fix:** `client/src/data/garage.ts` adds `MAX_GARAGE_CARS = 50` and `garageIsFull(garage)`.
  `GarageSheet.tsx` shows a full-garage note in the list, and `addCar` refuses another car with
  the message "Your garage is full (limit 50 cars). Remove a car before adding another."
  A Node test in `client/tests/sync.test.ts` asserts `MAX_GARAGE_CARS === MAX_SYNC_CARS` and the
  49/50/51 boundary.
- **Checked:** Old build `michi-shell-daa81d5b568e`: seeded 50 cars on account Limit Test, added
  car Overflow: local 51, one PUT 400, no message, dirty garage true, server 50. After the fix
  (build `michi-shell-a57ba9104fa3`): existing 51-car local copy showed the full note; removing
  Overflow left 50 and synced (PUT 200, dirty false, server 50); at 50 cars adding Corolla
  "Extra" showed the error and made no PUT, local and server stayed 50; removing one to 49
  synced, and adding Hilux "Fiftieth" back to 50 synced to the server. 120 Node tests pass,
  0 fail.
- **Limit:** A local garage already over 50 cars from before this fix is not trimmed; the
  full note tells the person to remove cars, and sync resumes once the garage has 50 or fewer.

## 41. Account sync sent or overwrote data before the account copy loaded, and retried rejected sessions

- **Symptom (requested fix; reproduced on build `michi-shell-a57ba9104fa3`):** Signing in as
  Race A while Race B's local copy was present and the sync GET was slow showed Race B's car in
  Garage under Race A; pressing Remove sent a PUT for A while A's copy was still loading. A 401
  or 400 also scheduled a retry every 10 s forever. Fresh-eyes review then found a slow
  `/api/auth/me` could override a newer sign-in, edits during the initial session check could
  dirty a stale copy and overwrite remote cars, a merged garage over 50 cars could not sync and
  showed no useful message, and a non-retryable first load left the spinner up forever.
- **Fix:** `MapScreen.tsx` gates Garage and Home/Work until the signed-in account copy loads and
  shows "Checking your account…" during the initial session check; hides synced data and blocks
  `updateGarage`/Home/Work edits while pending. Pulls and pushes are serialized (`syncPullingRef`,
  waiters, pre-pull `pushChainRef`, plan pushes queued together before yielding); account epoch
  and `AbortController` ignore old replies; stale `/api/auth/me` and rename replies are ignored;
  `AccountSheet.saveName` ignores a reply for an older user. `account.ts` returns `status` and
  `retryable`: only network errors, 408, 425, 429 and 5xx retry; 401/403 stop retry, sign out and
  set a session-ended notice. Other rejected replies stop retry and show a load error.
  `garageOverLimit` keeps a merged garage over 50 local and dirty with an over-limit note until it
  is trimmed to 50.
- **Checked:** 123 Node tests pass, 0 fail (new: retryable status/reply test, `syncCopyPending`,
  `garageOverLimit` with a 30+30 merge). Browser on build `michi-shell-bb0fa9fc3e67`: slow
  sign-in A over B local showed only loading, no PUT, A's server copy intact; old `/me` for A
  ignored after B sign-in; reload with StaleA and slow `/me` showed "Checking your account…", no
  rows/inputs, kept StaleA until load, then applied RemoteA/Home without PUT; remote RemoteB
  survived slow sign-in; edit DuringPull during a held pull pushed after the pull (local/server
  3 cars); GET and PUT 401 each sent one request over 11.5 s, signed out with local data kept,
  and showed the session notice; 30+30 merge made 60 cars, no PUT until trimmed to 50 (then
  server 50, dirty false); first-load 400 showed the error with one GET over 11 s.
- **Limit (fixed in 42):** The same-account dirty garage replaced the account's garage (last
  write wins), so a car added on another device could be lost. Two physical devices were not
  used.

## 42. A same-account dirty garage could delete cars added on another device

- **Symptom (requested fix; the limit noted in bug 41):** A browser changed its garage offline,
  another device added a car to the same account, then the offline browser synced. The dirty
  local garage replaced the account garage, deleting the car added elsewhere.
- **Fix:** `sync.ts` adds `SYNC_GARAGE_BASE_KEY` (`michi-sync-garage-base`) with
  `loadSyncGarageBase`/`saveSyncGarageBase`, and `mergeGarageChanges` for same-account dirty
  garages. The three-way merge against the last synced base keeps cars added on another device,
  applies local removals, keeps local additions and edits, and follows a local active-car switch
  when present. Without a base (older data), both garages merge by id so no car is deleted.
  `planSync` uses this for dirty garages; dirty Home/Work still replaces the saved places.
  `parseGarage` strictly validates the stored base. Sync coordination is extracted from
  `MapScreen.tsx` to `client/src/data/syncEngine.ts` (`SyncEngine`) with injectable storage,
  API, timers and callbacks; the screen keeps account and notice state plus wiring. New
  `client/tests/syncEngine.test.ts` directly tests the pending copy gate, account-switch races,
  pull/push ordering, queued pulls, send order and dirty clearing, 10 s retries, non-retryable
  failures, session expiry, retry cancellation and the over-limit gate. `sync.test.ts` adds the
  garage conflict test and base storage test.
- **Checked:** 133 Node tests pass, 0 fail. Browser build `michi-shell-0077c65bbdaa`: Race A
  had BaseA+RemoveA and the base was saved; offline RemoveA was removed locally (dirty true,
  0 PUT); a direct relay PUT added RemoteAdd from a second device; reconnect sent one GET 200
  and one PUT 200 with BaseA+RemoteAdd; Garage, base and server ended BaseA+RemoteAdd, dirty
  false. Rechecked slow sign-in A over B local (loading only, 1 GET, no PUT, loaded
  BaseA+RemoteAdd, B server LocalB), GET 401 (one request in 11 s, signed out, notice) and GET
  400 (one request in 11 s, load error).
- **Limit:** Two physical devices were not used; the second device was a direct relay PUT. The
  dirty Home/Work limit at this point is fixed in bug 43. An older dirty garage without a base
  keeps cars from both sides once, so a local removal is not applied until a base exists.

## 43. A dirty Home or Work change could delete a change made on another device

- **Symptom (found in the `i` pass):** Browser A loaded Race A's Home Ballarat. Offline, it
  added Work Geelong (`michi-sync-dirty` places true, 0 PUT). A second device changed Home to
  Bendigo. On reconnect A received the account copy with Home Bendigo, applied Ballarat/Geelong
  and pushed that, so the server lost Bendigo.
- **Cause:** `planSync` treated same-account dirty places as one whole object and pushed the
  local places unchanged, replacing remote Home and Work.
- **Fix:** `sync.ts` adds `SYNC_PLACES_BASE_KEY` (`michi-sync-places-base`) with
  `loadSyncPlacesBase`/`saveSyncPlacesBase` and `mergePlacesChanges`, a three-way merge per
  slot. A local change stays; an unchanged slot takes the account's saved place; both changing
  the same slot keeps the local value; a local removal applies when the account slot did not
  change. Without a base, `mergePlaces` keeps the account place when both have one.
  `parsePlacesValue` strictly validates the stored base. `SyncEngine` saves the places base
  after each pull and successful places push, and clears dirty places when the merged copy
  equals the account copy.
- **Checked:** 134 Node tests pass, 0 fail (new test: dirty Work keeps remote Home, remote
  additions/removals, local removal, same-slot local win, no-base fallback and places base
  storage). Browser build `michi-shell-849b6aefd3c4`: baseline Home Ballarat and base Ballarat;
  offline Add Work Geelong (dirty places true, 0 PUT); direct relay PUT set Home Bendigo;
  reconnect sent one GET 200 and one PUT 200 with Bendigo+Geelong; local, base and server ended
  Bendigo+Geelong, dirty false, chips Home and Work.
- **Limit:** Two physical devices were not used; the second device was a direct relay PUT. An
  older dirty places copy without a base keeps the account's place where both have one and
  fills missing slots from local.

## 44. An online edit from an older copy could delete a change made on another device

- **Symptom (found in the `d` pass):** Browser A loaded Race A's garage (RemoteA, base
  RemoteA). A second device added RemoteAdd through the relay API. Browser A was still online
  and had not loaded the new copy; pressing Remove on RemoteA sent an empty garage and the
  server deleted RemoteAdd as well.
- **Cause:** Same-account dirty sections merged against the base only on a pull. An online
  edit sent the whole section directly to `PUT /api/auth/sync`, and the relay replaced the
  stored section without checking whether another device had written since the browser loaded
  it. The same applied to Home and Work.
- **Fix:** `relay/auth.mjs` keeps a revision with each account's sync copy (`rev`, persisted in
  the accounts file; older stored copies start at 0) and returns it on GET and PUT. `PUT`
  accepts an optional `rev` (`relay/sync.mjs` validates it); a different value gets 409 with
  the current `rev` and leaves the stored copy alone. A write without `rev` (older client) is
  still accepted and moves the revision on. `account.ts` reads `rev` and sends it from
  `pushAccountSync(patch, rev)`; `sync.ts` stores the last seen revision in `michi-sync-rev`
  (`loadSyncRev`/`saveSyncRev`; cleared when a relay sends no revision). `SyncEngine` sends the
  stored revision with every push; on 409 it keeps the section dirty and runs a pull, merge and
  push. Two immediate retries are allowed, then it uses the 10 s retry timer; an account change
  or dispose resets the conflict count.
- **Checked:** 139 Node tests pass, 0 fail (new: stale online garage and places sends conflict,
  pull the other device's change, merge and retry; repeated conflicts back off to the timer;
  relay refuses an old revision and keeps the newer copy, accepts a legacy write without `rev`
  and refuses a bad `rev`; client revision wire parsing; revision storage). Browser build
  `michi-shell-54dbee00ac0e`: baseline RemoteA, Home Ballarat, work null loaded at revision 8;
  a direct PUT with rev 8 added RemoteAdd (revision 9); Remove sent PUT 409 rev=8 [garage],
  GET 200, PUT 200 rev=9 [garage]; Garage showed RemoteAdd (Active) and local base and server
  ended with RemoteAdd, dirty false, revision 10. Places: loaded at revision 5 (Home Ballarat);
  a direct PUT with rev 5 set Home Bendigo (revision 6); Add Work Geelong sent PUT 409 rev=5
  [places], GET 200, PUT 200 rev=6 [places]; local places, places base and server ended Home
  Bendigo and Work Geelong, dirty places false, revision 7.
- **Limit:** Two physical devices were not used; the second device was a direct relay PUT.
  Against a relay without revisions, pushes carry none and concurrent online writes are still
  last-write-wins.

## 45. A public transport plan could leave in the past

- **Symptom (found in the `z` pass, 20 Dec 2026):** At 20:22 Melbourne time, Ballarat with
  Public transport showed "Leaves now at 20:22". Pressing "15 minutes earlier" set 20:07 and
  replanned "Leaves at 20:07 on Sun 20 Dec 2026", with a train boarding at 20:13 (already
  gone) and arrive 22:03. Typing 08:00 that day planned a 08:30 train and arrive 10:31, and
  typing 19/12/2026 with 08:00 planned on Saturday 19 Dec (arrive 10:27). No hint appeared.
- **Cause:** `LeavePicker` accepted any valid calendar date and time, the 15-minute minus
  button could step below the current minute, and the calendar left past days enabled.
  `MapScreen` passed the chosen date and minute straight to `planTransitVia` through
  `melbourneTimeOn` without comparing them with the current Melbourne time.
- **Fix:** `client/src/data/transit.ts` adds `isPastDeparture(when, now = melbourneTime())`.
  `TravelControls.tsx` uses it to disable earlier steps into the past, reject a typed past
  date or a past time today with `aria-invalid` and the hint "Choose a date and time from now
  on." (keeping the last plan and resetting the field on blur), start a date change to today
  from the current minute when the picked clock time has passed, and disable calendar days
  before today; `app.css` styles disabled days.
- **Checked:** 142 Node tests pass, 0 fail (new: `isPastDeparture` for earlier today,
  yesterday, the current minute, later today and tomorrow). Browser build
  `michi-shell-98eab850292d` at 20:26-20:27 Melbourne time: minus disabled on leave-now; plus
  15 gave 20:41, minus 15 returned to 20:26 and disabled minus; typed 08:00 and 19/12/2026
  showed the hint and invalid field, kept the 20:26 plan, and reset on blur; tomorrow 08:00
  planned on the weekday timetable with minus enabled; switching the date to today clamped
  the time to the current minute; the calendar disabled Sat 19 Dec, kept Sun 20 Dec and Mon
  21 Dec enabled, and picking today replanned from 20:27.
- **Limit:** A plan already open keeps its times as the clock moves on (same as "leaves
  now"); press Now or pick a new time to replan.

## 46. "Prefer back roads" stayed on for the next drive

- **Symptom (found in the `a` pass, 20 Dec 2026):** Planned Ballarat (113 km, 102 km of
  freeway) and turned on "Prefer back roads" (167 km, 2.4 km of freeway). Closed the plan and
  chose Geelong: it opened at 102 km / about 1 h 19 min with "No freeways on this route." and
  the switch still on (normal: 73.4 km / about 50 min, 59.9 km of freeway). Bendigo opened at
  160 km with the switch still on. An invite link made from such a Geelong plan carried the
  back-roads choice to friends too.
- **Cause:** `closePlan` in `client/src/screens/MapScreen.tsx` reset the travel mode to Car,
  the departure time and the stops, but not `avoidBack`. It stayed true after the switch was
  turned on or after an invite link with `avoidFreeways`.
- **Fix:** `closePlan` now calls `setAvoidBack(false)` next to `setActivity('car')`.
- **Checked:** 142 Node tests pass, 0 fail (no new Node test: the handler is in a React
  screen). Browser build `michi-shell-a05cb279c97f`: Ballarat was 113 km with the switch off;
  turning it on gave 167 km and 2.4 km of freeway; after Close, Geelong opened at 73.4 km /
  about 50 min with 59.9 km of freeway and the switch off, and Bendigo at 152 km / about
  1 h 34 min with 118 km of freeway and the switch off. A Geelong plan with the switch on
  made a 129-character invite link; opened cold it showed 102 km with the switch on; closing
  it (0 sheets, empty hash, "Where to?") and planning Ballarat gave 113 km with the switch
  off.

## 47. An address invite link cut the last digit of the postcode

- **Symptom (found in the `d` pass, 20 Dec 2026):** Searching "1337 Burwood Highway Upper
  Ferntree Gully" showed "Address · Upper Ferntree Gully 3156" and the plan caption showed
  the same. The Invite friends link carried klass "Upper Ferntree Gully 315", and opened
  cold the sheet said "Address, Upper Ferntree Gully 315 · 31.8 km from you". A stop at
  "6 Main Street" (Bridgewater on Loddon 3516) was carried as "Bridgewater on Loddon 35".
  The two longest address locality + postcode strings in the saved address list are
  "Upper Ferntree Gully 3156" (25) and "Bridgewater on Loddon 3516" (26).
- **Cause:** `client/src/data/invite.ts` cut the heading text (`klass`) to 24 characters for
  the destination and for each stop, and refused links with a longer klass. The 24-character
  cap fits street, town and trail labels but not an address locality with a postcode.
- **Fix:** `MAX_KLASS = 40` in `client/src/data/invite.ts` is used for the destination and
  stop encoding and both decode checks. `INVITE_KLASS_MAX = 40` in `relay/server.mjs` is used
  by the invite-link check for notification links. Existing links (klass 24 or less) still
  decode.
- **Checked:** 143 Node tests pass, 0 fail (new: an address in a long-named locality keeps
  its full postcode as destination and as stop; the reject test now uses a 41-character
  klass; the relay push test sends a notification with the 26-character address link).
  Browser build `michi-shell-49ecc4c574ce`: the v3 link carried "Upper Ferntree Gully 3156",
  the v4 link with the stop carried "Bridgewater on Loddon 3516"; the v4 link opened cold
  showed "Address, Upper Ferntree Gully 3156 · 31.8 km from you", stop 1 "6 Main Street" and
  397 km / about 4 h 4 min; the old truncated v3 link still opened its 37.4 km drive.
- **Limit:** links made with the new build (only for these two localities) need a relay with
  the new check for notifications; the relay here was restarted. A browser still running an
  older cached build would refuse a link with a klass longer than 24 characters.
- **Observed, not changed:** the stops list shows an address stop as "6 Main Street" only,
  without the suburb and postcode.

## 48. The account form let the browser hide its own email message

- **Symptom (found in the `x` pass, 20 Dec 2026):** In Account → Create account, after a
  submit with an empty name showed "Enter your name.", filling name "Alice", email
  "not-an-email", password "12345678" and pressing "Create account" with a real mouse click
  changed nothing: the form kept the old error "Enter your name.". The email field was
  `:invalid` with the browser message "Please include an '@' in the email address.
  'not-an-email' is missing an '@'." and the form's submit event never fired. The same
  blocked the Sign in tab for an email with leading or trailing spaces
  (" RACE7269A@Example.com "), though the app trims the email before checking it.
- **Cause:** `client/src/screens/AccountSheet.tsx` had no `noValidate` on its form, so the
  browser's native validation of `<input type="email">` stopped the submit before `submit()`
  and its `validEmail` check ran. The Invite sheet's notification form already used
  `noValidate`.
- **Fix:** Added `noValidate` to the account form, so the app's own check and message
  ("Enter a valid email address.") always run.
- **Checked:** 144 Node tests pass, 0 fail (new: every form with an email field in
  `AccountSheet.tsx` and `InviteSheet.tsx` sets `noValidate`). Browser build
  `michi-shell-df0f94637782`: "not-an-email" showed "Enter a valid email address." on a real
  click; "alice@example" showed the same; short password, existing account, empty password,
  wrong password and sign-in with " RACE7269A@Example.com " each showed their app message,
  and the right password signed in as Race A with the RemoteA garage. Signed out and cleared
  storage at the end.

## 49. An answered fuel popup came back after the connection dropped and returned

- **Symptom (found in the `n` pass, 20 Dec 2026):** With a 5 L car active and a 113 km
  Ballarat plan, "One tank is not enough" showed with "Not now" / "Plan the stops".
  "Plan the stops" closed the popup and the drive sheet showed the stop ("Put in 2.6 L for
  $4.84", "Fuel bought on the way: $4.84."). A short offline → online change then put the
  popup back over the drive sheet and moved focus to "Plan the stops", while the accepted
  stops were still shown. The same happened after "Not now".
- **Cause:** Coming back online makes `MapScreen` check the account again
  (`setAuthChecked(false)`), so `syncPending` is true for a moment and `activeCar` becomes
  null. `fuelPlan` and `alertKey` then go null, and the alert effect cleared
  `alertedKeyRef.current` on a null key; when the check finished the key returned and the
  effect opened the popup as if for a new drive.
- **Fix:** `fuelAlertToOpen(alertedKey, alertKey)` in `client/src/data/fuel.ts` keeps the
  remembered key when the key is null, closes on null, and opens only for a new key.
  `MapScreen.tsx` uses it. A new destination, activity, back-road choice, stop list or car
  still resets the remembered key at its source.
- **Checked:** 145 Node tests pass, 0 fail (new: an answered fuel popup does not come back
  after a reconnect; a different car opens it again). Browser build
  `michi-shell-34525d1d855f` (asset `index-DjlbUZhz.js`): after "Plan the stops", offline →
  online kept the popup closed with the stops shown and focus on the sheet; after "Not now",
  offline → online kept it closed; a new Ballarat plan and a "Prefer back roads" toggle
  opened it again (167 km route).

## 50. An open drive plan re-rendered without end

- **Symptom (found in the `c` pass, 22 Dec 2026):** with any drive plan open (Ballarat by
  car or by public transport), the page kept the main thread fully busy. CDP
  `Performance.getMetrics` over 2 s idle samples: public transport plan 1,016 ms task and
  966 ms script per second (about 1,260 `melbourneTime()` calls per second, one per
  `LeavePicker` render); car plan 1,007 ms task and 971 ms script per second; the home
  screen 1 ms task per second. Nothing changed on screen while it looped. The loop also
  re-rendered the departure picker many times a second, which hid the stale-clock flaw in
  bug 51.
- **Cause:** outside a group drive `useGroup` (`client/src/useGroup.ts`) returned
  `state?.members ?? []` and `state?.requests ?? []`, two new empty arrays on every render
  of `MapScreen`. The `groupStops` memo (which depends on `group.requests` and
  `group.members`) and then the map `overlay` memo rebuilt on every render, and
  `overlay.groupStops` was a new array each time. `useMap`'s effect saw the new overlay
  arrays, called `refresh()`, which sets new label arrays and a new `me` object, so the
  screen re-rendered and the cycle started again.
- **Fix:** `NO_MEMBERS` and `NO_REQUESTS` shared empty lists returned when the tab is not in
  a group drive, so the memos keep their value between renders.
- **Checked:** 148 Node tests pass, 0 fail (new: a screen outside a group drive gets the
  same empty lists on every render, rendered with `react-dom/server`). Browser build
  `michi-shell-a52ea6ba73b5` (asset `index-CIcH9lXA.js`): home 4 ms task and 0 ms script per
  second; car plan just after opening 182 ms task and 4 ms script per second, settled after
  4 s at 2 ms task and 0 ms script; public transport plan 4 ms task and 0 ms script per
  second with 0 `melbourneTime()` calls per second and none during a 1.2 s idle wait. Live
  group drive flows were not re-run in the browser after this change; the change only
  affects the empty lists used when the tab is not in a room.

## 51. An idle departure picker compared with the clock of its last render

- **Symptom (found in the `c` pass, 22 Dec 2026, after the bug 50 fix):** an open public
  transport plan does not re-render by itself, so `LeavePicker` held the clock time of its
  last render. Moved with a page clock offset, the sheet showed 17:09 ("Leaves now at
  17:09") while the live Melbourne time was 17:39. The picker's handlers (`stepTime` and the
  date and time inputs) compared against that old `now`: "+15 minutes later" from "leaving
  now" would set 17:24, a time already in the past, and a typed time between the old and
  the live clock was accepted and planned, with the "Choose a date and time from now on."
  hint appearing only after the re-render. This is the same class as bug 45, reached through
  a stale clock instead of a typed past value.
- **Cause:** `client/src/components/TravelControls.tsx` used the `now` from the render in
  `stepTime`, `onChange` of both inputs and the calendar `onPick`.
- **Fix:** `departureOnDate(ymd, minutes, now)` (yesterday is refused, today with a past
  time starts from the live minute) and `stepDeparture(leaveAt, delta, now)` (leaving now,
  or a chosen time the live clock has passed, steps from the live clock; a step into the
  past returns null) in `client/src/data/transit.ts`. `LeavePicker` calls them, and checks a
  typed time with `isPastDeparture` against a fresh `melbourneTime()`.
- **Checked:** 148 Node tests pass, 0 fail (two new tests: the picked-date helper and the
  15-minute helper against the live clock, including the last step of the day stopping at
  23:59). Browser build `michi-shell-a52ea6ba73b5` (asset `index-CIcH9lXA.js`): after a +30
  minute clock jump with 0 re-renders, "+15 minutes later" set 17:54 (live 17:39 + 15,
  "Leaves at 17:54 on Tue 22 Dec 2026", no hint), a second press set 18:09; after another
  +30 minutes (live 18:09) "15 minutes earlier" changed nothing and "15 minutes later" set
  18:24 (live 18:09 + 15); typed 09:00 today was refused (plan stayed 18:24) with the hint,
  `aria-invalid` and a reset on blur; typed 23:30 planned 23:30; "Now" returned to
  "Leaves now at 18:09". Observed, not changed: the fields keep the plan's clock until the
  next change, and 23:45 + 15 stops at 23:59 without rolling to the next day.

## 52. A failed last public transport leg called the destination a stop

- **Symptom (found in the `s` pass, 22 Dec 2026):** a public transport plan with stops
  whose last leg (the last stop to the destination) has no service showed "No public
  transport route — Could not plan the stop at Ballarat. No public transport route to
  Ballarat at this time on the saved timetable. …". Ballarat is the destination, not a
  stop. Seen on the built app with a v4 invite link (Ballarat, Public transport, stops
  Geelong and Bendigo) at 17:56 Melbourne time on Tue 22 Dec 2026, and directly with
  `planTransitVia` at 17:30 and 18:30. A failed first leg or middle leg correctly said
  "Could not plan the stop at Omeo. …".
- **Cause:**   `planTransitVia` in `client/src/data/transit.ts` prefixed every failed leg
  except a single-leg plan with `Could not plan the stop at ${segDest}`, where `segDest`
  is the destination name on the last leg.
- **Fix:** the last leg now says `Could not plan the trip from ${segOrigin} to ${segDest}.`
  First and middle legs keep the stop wording. The comment on the function says so too.
- **Checked:** 148 Node tests pass, 0 fail (the existing multi-stop transit test in
  `stress.test.ts` now also asserts the last-leg error starts "Could not plan the trip
  from Station to Home. " and does not say "stop at Home"). Browser build
  `michi-shell-b881ceba35b1` (asset `index-BJIWR-Bb.js`): the Ballarat link with stops
  Geelong and Bendigo showed "Could not plan the trip from Bendigo to Ballarat. No public
  transport route to Ballarat at this time on the saved timetable. It covers trains,
  trams, city and town buses, and regional coaches."; the links with Omeo as the only stop
  or as the second stop still showed "Could not plan the stop at Omeo. …".

## 53. Garage search said "No car called" for two characters that are not letters

- **Symptom (found in the `i` pass, 22 Dec 2026):** in the Garage search, "a" and "  -  "
  showed "Type at least two letters to search 14,246 cars.", but "a-", "e-", "!!" and
  "🚗🚗" showed "No car called “a-” in the 2004–2026 list.". These queries fold to fewer
  than two letters ("a-" → "a", "!!" → empty), so the car search never runs on them.
- **Cause:** `GarageSheet.tsx` decided whether a search was running with
  `query.trim().length >= 2`, while `searchVehicles` in `client/src/data/cars.ts` needs
  `fold(query).length >= 2`.
- **Fix:** `isCarSearch(query)` in `cars.ts` returns `fold(query).length >= 2`, and
  `GarageSheet.tsx` uses it for the search state. Such queries now show the "Type at least
  two letters" caption.
- **Checked:** 149 Node tests pass, 0 fail (`cars.test.ts` asserts `isCarSearch` is false
  for "a-", "!!", "🚗🚗", "e-" and " - ", true for "is-" and "2015 corolla", and
  `searchVehicles` returns 0 rows for the short ones). Browser build
  `michi-shell-c710e245729a` (asset `index-C2eQYTJk.js`): "a-", "e-", "!!" and "🚗🚗"
  showed "Type at least two letters to search 14,246 cars."; "zzzz" still showed "No car
  called “zzzz” in the 2004–2026 list.", and "toyota" gave 30 rows with the 30-match
  note.

## 54. Distance text went down from 950 m to 0.9 km

- **Symptom (found in the `i` pass, 22 Dec 2026):** `formatDistance` returned "950 m" for
  945–949 m, "0.9 km" for 950–954 m and "1.0 km" for 955–999 m. A distance just under
  950 m read as 950 m, then a slightly longer distance read as 0.9 km.
- **Cause:** `client/src/data/geo.ts` switched to km at 950 m with one decimal, while
  metres were rounded to 10 m: 945–949 m rounded up to "950 m", 0.95 km formatted as
  "0.9" (binary float) and 0.955 km and up as "1.0".
- **Fix:** under 1000 m the value is rounded to 10 m and shown in metres while that rounded
  value is under 1000 m; from there it is shown in km (995–999 m give "1.0 km"). 945–999 m
  now show "950 m" to "990 m".
- **Checked:** 149 Node tests pass, 0 fail (new `formatDistance` test in `map.test.ts` for
  0 m to 548 km). The browser check confirmed the Garage spec line with the new build (5 L
  tank at 4.0 L/100 km showed "about 125 km on a full tank"). No browser screen in this pass
  showed a distance of 945–999 m, so that range was checked by the Node test only.

## 55. Destination search said "No match" for two characters that are not letters

- **Symptom (found in the `j` pass, 22 Dec 2026):** in the destination search, "a" and
  "  " showed no results panel, and "zzzz" showed "No match" with "Nothing called “zzzz” in
  this map". "a-", "e-", "1-", "!!", "--" and "🚗🚗" showed "No match" and "Nothing
  called “a-” in this map", but these queries fold to fewer than two letters ("a-" → "a",
  "!!" → empty), so `rankDestinations` never searches on them. This is the same fault as
  bug 53 in the Garage search.
- **Cause:** `MapScreen.tsx` opens the results panel when `query.trim().length >= 2`, and
  `SearchResults.tsx` decided "Keep typing" with the same test, while `rankDestinations` in
  `client/src/data/streets.ts` needs `fold(query).length >= 2`. The "Keep typing" state
  could never be shown.
- **Fix:** new helper `isDestinationSearch(query)` in `streets.ts`
  (`fold(query).length >= 2`), used by `rankDestinations` and by `SearchResults.tsx` for
  the "Keep typing" state. Such queries now show "Type two letters", "Keep typing" and
  "Search needs at least two letters."; one character still shows no panel and "zzzz"
  still shows "Nothing called".
- **Checked:** 149 Node tests pass, 0 fail (`cars.test.ts` asserts `isDestinationSearch` is
  false for "a-", "e-", "1-", "!!", "--", "🚗🚗" and " - ", true for "st", "is-",
  "12" and "Ballarat", and that `rankDestinations` returns nothing for the short ones).
  Browser build `michi-shell-9f3036334dec` (asset `index-DtlEesIm.js`): "!!", "a-", "e-",
  "1-", "--" and "🚗🚗" showed "Type two letters | Keep typing | Search needs at least
  two letters."; "a" and "  " showed no panel; "zzzz" still showed "Nothing called “zzzz”
  in this map"; "flinders", "Spring Street" (970 m) and "Fawkner Street" (1.0 km) were
  unchanged. The "Keep typing" panel also showed in Add stop mode.

## 56. A long destination name ran out of the drive sheet, the dialogs and the Invite sheet

- **Symptom (found in the `k` pass, 22 Dec 2026):** an invite link can carry a destination
  name of up to 80 characters (`decodeInvite`). With a name of 80 letters and no spaces
  (crafted link, town at Ballarat's coordinates, a 2020 Test Small car with a 5 L tank,
  390 x 844), the Drive plan title was a single 1,593 px wide line (the title span
  measured 1,593 px and the sheet scrollWidth 1,637 px against 390 px), so the name ran
  past the close button and was cut. The fuel popup "One tank is not enough" got a
  sideways scroll (scrollWidth 1,115 px in a 350 px dialog). At 360 x 740 the Invite sheet
  line "Drive to WWWW… · 114 km" measured 1,190 px (sheet body sideways scroll 888 px),
  and a no-route link with the same kind of name gave an 80-letter heading 1,204 px wide
  in a 416 px column and 376 px of sideways scroll in the sheet body.
- **Cause:** the CSS already wraps long words in several lists (`overflow-wrap: anywhere`
  on `.route-stop__name`, `.car-line__title`, `.stop__sub`, `.garage-row__title`,
  `.carlist__title` and similar), but not in `.t-title` (the drive plan heading and the
  no-route heading), `.dialog` (the popup text), `.invite-to` (the Invite sheet line) or
  `.fuel-warn` (the no-route message, which repeats the name).
- **Fix:** `client/src/styles/tokens.css` adds `overflow-wrap: anywhere` to `.t-title`;
  `client/src/styles/app.css` adds it to `.dialog`, `.invite-to` and `.fuel-warn`. Long
  names now wrap inside the sheet or dialog.
- **Checked:** build passes with service worker cache `michi-shell-4dab5d810355` (CSS
  `index-DxYhmleQ.css`, JS `index-6wcHB2-E.js`); contrast gate 46 pairs, 0 failing AA; no
  Node test (the fix is CSS layout). Browser at 360 x 740 on the new build with the same
  crafted links: the 80-letter title wrapped in a 248 px column (7 lines, 210 px tall,
  sheet and body overflow 0 px), the fuel popup fit its 320 px dialog (overflow 0 px),
  the Invite line wrapped in a 302 px span (6 lines, overflow 0 px), and the no-route
  heading wrapped in a 276 px column (5 lines) with a 328 px warning box and no body
  overflow. A 73-character name with spaces wrapped too (title 4 lines, Invite line 2
  lines), and "Ballarat" stayed on one line (title 30 px tall, "Drive to Ballarat ·
  114 km" 22 px tall). No page errors.

## 57. A saved dark theme flashed the light background on every load

- **Symptom (found in the `j` pass, 22 Dec 2026):** with `michi.theme` = `dark`, a reload of
  the built app showed the light background first. A script run before the page loaded
  recorded the document state at every frame: from `readyState` `interactive` (285 ms)
  through the `load` event (312 ms) the document was still in its default light state
  (no `data-theme` attribute, no inline `color-scheme`, body background
  `rgb(242, 239, 231)`). The first dark sample came at 327 ms, about 42 ms after the first
  paint with a warm cache on the cloud VM. A slower phone or a cold cache shows a longer
  cream flash on every open, and the browser bar colour stayed light until then.
- **Cause:** the theme was applied only by `applyTheme(mapTheme)` inside a React
  `useEffect` in `MapScreen`, after the first paint. `index.html` had no early theme step.
- **Fix:** `client/index.html` now has a small inline script in `<head>` (before the
  app's module script) that reads `michi.theme` (`light`, `dark` or `auto`; any other
  value or blocked storage means Auto), follows `prefers-color-scheme` for Auto, and sets
  `data-theme`, inline `color-scheme` and the `theme-color` meta before the first paint.
  It mirrors `loadThemePref`, `resolveTheme` and `applyTheme` in
  `client/src/data/theme.ts`; a comment in both places says to keep them in step. The
  React effect is unchanged and still handles later switches.
- **Checked:** new Node test in `client/tests/theme.test.ts` reads the inline script from
  `index.html`, checks that it comes before the app bundle and the app root, and runs it
  for saved dark + light device, saved light + dark device, Auto + dark device, no saved
  value + dark device, unknown value `purple` + dark device and blocked storage + dark
  device (150 tests pass, 0 fail). Build passes with service worker cache
  `michi-shell-bf825f8a3b93` (assets unchanged: CSS `index-DxYhmleQ.css`, JS
  `index-6wcHB2-E.js`); contrast gate 46 pairs, 0 failing AA. Browser on the new build
  (1000 x 1592 screenshots): with `michi.theme` = `dark` and the app bundle delayed 1.5 s
  in the proxy, the page painted dark while the bundle was still loading (983,708 dark
  pixels, 0 light pixels), and all 80 samples from document start to after load had
  `data-theme="dark"` and body `rgb(14, 20, 27)`. Saved light with the device emulated
  dark gave light with meta `#F2EFE7`; saved Auto with the device emulated dark gave dark
  with meta `#0E141B` and all samples dark. No page errors. Not checked: a physical phone
  or a cold cache.

## 58. The destination or an existing stop could be added as a stop again

- **Symptom (found in the `'` pass, 22 Dec 2026; fixed on user request):** while adding a
  stop, picking the destination or a stop already in the list added it again. On a
  Ballarat plan with stop 1 Geelong, picking the destination added a second stop row;
  the route did not grow (a 0 m final leg) and no message told the user.
- **Cause:** `chooseDestination` in `client/src/screens/MapScreen.tsx` only checked the
  20-stop cap before appending the picked result to the stop list.
- **Fix:** new helpers `samePlace`, `findOnDrive` and `alreadyOnDriveText` in
  `client/src/data/streets.ts` compare the picked place with the destination and each
  stop by id, or by coordinates less than 1 m apart (so a stop from an invite link with
  another id still matches). `MapScreen` keeps the picker open, adds no stop and shows a
  short status message in the results panel: "Ballarat is already the destination." or
  "Geelong is already stop 1." `SearchResults.tsx` shows the message with
  `role="status"`; CSS `.results .results__notice` gives it a 16 px side margin. The
  message clears when the query changes, a new stop is picked, the picker is cancelled
  or the plan closes. The router still routes repeated points (0 m, 0 s) for invite
  links; only the stop picker refuses them.
- **Checked:** new Node test in `client/tests/addresses.test.ts` covers the destination,
  stop 1 and stop 2, a new place, and copies of the same coordinates with another id
  (151 tests pass, 0 fail). Build passes with service worker cache
  `michi-shell-16b2f38c7beb` (CSS `index-fwEPDvEk.css`, JS `index-CdmOXDxk.js`);
  contrast gate 46 pairs, 0 failing AA. Browser on the new build: Ballarat plan 113 km;
  Geelong as stop 1 gave 160 km; picking Geelong again showed "Geelong is already stop
  1." with 1 stop and 160 km; picking Ballarat showed "Ballarat is already the
  destination." with 1 stop and 160 km; Bendigo was added as stop 2 (378 km), picking
  Bendigo again showed "Bendigo is already stop 2." with 2 stops, 2 markers and 378 km;
  the message had `role="status"` and, after the margin fix, a box at x 16 and 400 px
  wide at 432 px with 0 px sideways overflow (at 360 px, before the margin fix, the
  message filled the 360 px panel with 0 px page overflow); typing another query
  cleared it; Escape cancelled the picker and "Add stop" reopened with no message;
  Warrnambool was added as stop 3 (723 km) and cleared it. No page errors. Not checked:
  a physical phone or an invite drive with duplicate stops.

## 59. The departure date calendar could not show its last week on a short screen

- **Symptom (found in the third `'` pass, 22 Dec 2026):** on a 568 x 320 landscape
  viewport the May 2027 calendar (a 6-week month) was 370 px tall from top 8 px, so it
  ended 58 px below the screen. Its last row (31 May, top 325 px) was below the viewport,
  the popup had `overflow-y: visible` and the page did not scroll, so that date could not
  be tapped. The December 2026 grid (5 weeks) ended 10 px below the viewport.
- **Cause:** `.leave-picker__calendar` had no max-height or overflow rule, and
  `CalendarPopup` only clamps its top edge to 8 px.
- **Fix:** `client/src/styles/app.css` adds `max-height: calc(100vh - 16px); max-height:
  calc(100dvh - 16px); overflow-y: auto; overscroll-behavior: contain;` to
  `.leave-picker__calendar`. In `client/src/components/TravelControls.tsx`, the popup's
  window scroll-close listener ignores scroll events whose target is inside the popup
  (`e.target instanceof Node && popRef.current?.contains(e.target)`), so scrolling the
  calendar's own weeks does not close it; a scroll outside it, a press outside and a
  resize still close it.
- **Checked:** new build cache `michi-shell-f2a1bbef87da` (CSS `index-Lk95AX_X.css`, JS
  `index-Ngqmo1sG.js`); 151 Node tests pass, 0 fail; contrast gate 46 pairs, 0 failing AA.
  Browser on the new build: at 568 x 320 the May 2027 popup sat at top 8, bottom 312
  (max-height 304 px, scrollHeight 368, clientHeight 302); a wheel inside it moved
  scrollTop to 66 and the popup stayed open; 31 May then sat at 259–307, and a click at
  its center hit `BUTTON.leave-picker__day`; picking it closed the popup with date
  `31/05/2027`, time 20:54, caption "Leaves at 20:54 on Mon 31 May 2027..." and the
  timetable-window note. Escape closed the popup and focus returned to "Pick a date".
  With the keyboard, focusing Fri 28 May 2027 and pressing Tab three times reached Mon 31
  May 2027, scrolled the popup to 66 and kept it open; Enter picked `31/05/2027` and
  returned focus to "Pick a date". At 740 x 360 the May 2027 popup sat at top 8, bottom
  352 and scrolled 26 px to show its last row (299–347). At 390 x 844 the popup was
  unchanged (top 249, bottom 571, 322 px, scrollHeight 320 = clientHeight 320); picking
  24 Dec 2026 gave date `24/12/2026` and caption "Leaves at 20:56 on Thu 24 Dec 2026...",
  focus returned to "Pick a date"; a wheel over the sheet body outside an open calendar
  still closed it. No page errors. Not checked: a physical phone or a real touch drag
  inside the calendar.

## 60. The drive plan body shrank to 12 px on a short landscape screen

- **Symptom (found in the third `'` pass, 22 Dec 2026):** at 568 x 320 the public
  transport drive sheet was capped at 60% (192 px); its head took 100 px and its footer
  66 px, leaving a 12 px-tall scroll window for the summary, stops, fuel, departure
  picker and itinerary. At 740 x 360 the body had 100 px.
- **Cause:** `.sheet--drive { max-height: 60%; }` left too little height after the head
  and footer on a short screen.
- **Fix:** `client/src/styles/app.css` adds `@media (max-height: 480px) { .sheet--drive {
  max-height: calc(100% - 80px); } }`. Taller screens keep the 60% cap; a short screen
  leaves 80 px at the top, clear of the search bar (which ends at 68 px).
- **Checked:** same build and checks as bug 59. Browser: at 568 x 320 the sheet was
  240 px tall (top 80, bottom 320), head 100, body 60 (scrollHeight 868), footer 66,
  close button at 94–142; at 740 x 360 the sheet was 280 px (top 80), body 100, footer
  66; 0 px sideways overflow and no page errors. At 390 x 844 the sheet was unchanged:
  top 338, height 506, computed max-height 60%, body 326, footer 66. A 568 x 320
  screenshot showed the open May 2027 calendar scrolled to its last row with the summary
  and date field visible behind it. The "Pick a date" button was still reachable by
  scrolling the 60 px body.

## 61. Search missed names with an apostrophe when the apostrophe was left out

- **Symptom (found in the fifth `'` pass, 22 Dec 2026):** names with an apostrophe
  ("A'Beckett Street", "Ashby's Track", "Flat Track’n") gave "No match" when the
  apostrophe was left out: "abeckett", "ashbys", "flat trackn", "12 abeckett street
  coburg" and "12 oconnor street" found nothing, while "a'beckett", "ashby's", "flat
  track’n" and "12 a'beckett street coburg" found them. Typing a space for the
  apostrophe ("12 a beckett street coburg") did work.
- **Cause:** `fold` in `client/src/data/streets.ts` and `foldText` in
  `client/src/data/addresses.ts` replaced every non-letter (apostrophes included) with a
  space, so "Ashby's Track" folded to "ashby s track" and could not contain "ashbys".
- **Fix:** both folds now drop apostrophes (`'`, `‘`, `’`) before other punctuation
  becomes a space, so "Ashby's Track" folds to "ashbys track". `streets.ts` adds
  `foldedMatch`: when the folded query is not found as typed, it tries both strings with
  their spaces joined, so "o connors" and "abeckett" also match "O'Connors" and
  "A'Beckett"; the address suggestion `exact` flag uses it too. In `addresses.ts`,
  `foldWordVariants` keeps the folded words (apostrophe dropped) and, for a name with an
  apostrophe, also its spaced words ("o", "brien", "road"), so address queries written
  with a space still match; `streetWords` and place `words` use it. New Node tests in
  `client/tests/cars.test.ts` and `client/tests/addresses.test.ts`.
- **Checked:** 153 Node tests pass, 0 fail; build passes with service worker cache
  `michi-shell-87cfcb3d7c81` (CSS `index-Lk95AX_X.css`, JS `index-EHvLwXpK.js`);
  contrast gate 46 pairs, 0 failing AA. Browser on the new build at 390 x 844:
  "abeckett" and "a'beckett" gave "A'Beckett Street | Street · Melbourne | 1.1 km";
  "ashbys" and "ashby's" gave "Ashby's Track | Track · Victoria | 110 km"; "flat trackn"
  and "flat track’n" gave "Flat Track’n | Trail · Victoria | 159 km"; "oconnors",
  "o'connors" and "o connors road" gave "O'Connors Road | Track · Victoria | 37.4 km";
  "12 abeckett street coburg", "12 a'beckett street coburg" and "12 a beckett street
  coburg" each gave "12 A'Beckett Street | Address · Coburg | 9.1 km"; "12 oconnor
  street" gave 5 results starting with "12 O'Connor Street | Address · Brunswick East |
  4.8 km". Unchanged checks: "st kilda" gave 5 results (St Kilda suburb first, then St
  Kilda Road cycleway and main road), "12 collins street melbourne" gave "12 Collins
  Street | Address · Melbourne 3000 | 510 m", "ballarat" gave 5 results, "a-" and "!!"
  showed "Type two letters" / "Keep typing", "zzzz" showed "No match" / "Nothing
  called “zzzz” in this map", and Escape closed the panel and cleared the field.
  Picking "12 A'Beckett Street" opened the drive sheet titled "12 A'Beckett Street",
  "Address, Coburg · 9.1 km from you", 12.5 km / about 12 min, 0 px sideways overflow;
  closing the plan left the clean home screen. No page errors; storage and caches
  cleared. Not checked: a physical phone; group names with an apostrophe (live group
  drives cannot be browser-tested here); the car list has no apostrophe names.

## 62. Escape stopped closing the no-route sheet after adding or removing a stop

- **Symptom (found in the sixth `'` pass, 22 Dec 2026):** on the no-route sheet for
  "Great Dividing Range Track" (Car), focus was on "Close drive plan" when the sheet
  opened. After picking "Ballarat" from "Add stop", focus fell to the page body
  (`BODY`); Escape left the sheet open (1 sheet), and Tab went to "Compass: north is
  up", outside the sheet. After removing the stop, focus was `BODY` again; Escape left
  the sheet open, and Tab went to the first travel-mode chip instead of the sheet's
  close button.
- **Cause:** the loading/no-route sheet's focus effect ran only when the sheet opened,
  the destination changed or `routeResult` changed. Adding or removing a stop kept
  `routeResult` as null, so the effect did not run again. Picking a stop blurs the
  search field and removing a stop unmounts the focused remove button, so focus fell to
  `BODY`. Escape is handled by `onKeyDown` on the sheet, so it did nothing while focus
  was outside the sheet.
- **Fix:** `viaStops` is now in the focus effect's dependencies in
  `client/src/screens/MapScreen.tsx`, so adding or removing a stop puts focus back on
  "Close drive plan".
- **Checked:** 153 Node tests pass, 0 fail (no new Node test: the handler is in the
  React screen); build cache `michi-shell-ef4713763934` (CSS `index-Lk95AX_X.css`, JS
  `index-Br9MoktA.js`); contrast gate 46 pairs, 0 failing AA. Browser at 390 x 844 on
  the new build: after adding Ballarat the sheet showed the error with "through
  Ballarat", stop "Ballarat", and focus "Close drive plan" inside the sheet; Escape
  closed the sheet (0 sheets, "Where to?", chips "Add Home" / "Add Work"). After
  removing the stop the error no longer said "through Ballarat", stops were empty,
  focus was "Close drive plan", and Escape closed the sheet. No page errors; 0 px
  sideways overflow.
- **Not checked:** a physical phone or keyboard; a second stop; adding a stop on the
  public transport error sheet.

## 63. The chosen travel mode chip was off-screen on a newly opened sheet

- **Symptom (found in the sixth `'` pass, 22 Dec 2026):** the travel-mode chips sit in a
  horizontal row (Car, Mountain bike, Road bike, Walk, Public transport). At 390 x 844
  on the no-route sheet the row started at the left. After scrolling it to the right
  end (`scrollLeft` 256) and choosing Walk, the walk sheet opened with its chip row at
  the left edge again. Its selected "Walk" chip sat at x 378–465 while the row spans x
  14–376, so no chip appeared selected (Car, Mountain bike and Road bike were visible,
  none highlighted) even though the plan was a 282 km walk. A route sheet opened in
  another mode has the same starting state.
- **Cause:** the no-route sheet and the route sheet each mount their own
  `ActivityRow`; the new row opened with `scrollLeft` 0 and never moved the selected
  chip into view.
- **Fix:** `ActivityRow` in `client/src/components/TravelControls.tsx` now has a layout
  effect that moves its own row left or right just enough to show the selected chip,
  without scrolling the page or the sheet.
- **Checked:** 153 Node tests pass, 0 fail (no new Node test: the effect needs a laid-out
  browser page); build cache `michi-shell-ef4713763934`; contrast gate 46 pairs, 0
  failing AA. Browser at 390 x 844 on the new build: after scrolling the error chip row
  to its right end (`scrollLeft` 256) and choosing Walk, the walk sheet had
  `scrollLeft` 89 and "Walk" at x 289–376 inside the row (14–376), fully visible
  (screenshot checked). The Public transport error sheet showed its selected "Public
  transport" chip at x 217–376 with the departure picker; switching from there to
  Walk again showed "Walk" at x 289–376. Tab from the Walk chip went Car, Mountain
  bike, Road bike, Walk, Public transport, Add stop, all inside the sheet.
- **Not checked:** a physical phone; an invite link opened in Walk or Public transport
  mode; sheets narrower than 390 px.

## 64. Escape stopped closing Garage after adding, switching or removing a car

- **Symptom (found in the `f` pass, 22 Dec 2026):** Garage opened with focus on
  "Close garage". After "Add to garage", after "Back" from the add form, after "Use"
  on another car, and after removing a car (with two cars or the last car), focus fell
  to the page body (`BODY`). Escape then left Garage open (1 sheet) in all five cases.
- **Cause:** each of those actions unmounts the button or form that had focus (the
  "Add to garage" or "Back" button, the "Use" button, the "Remove" button). The
  Garage sheet focused its close button only on mount, and Escape is handled by
  `onKeyDown` on the sheet, so it did nothing while focus was on `BODY`.
- **Fix:** `focusAfterChange` in `client/src/screens/GarageSheet.tsx` runs after
  `addCar`, `cancelPick`, `setActive` and `removeCar`. It puts focus back on "Close
  garage" when focus was lost to the body, and does nothing when a fuel popup has
  opened over the sheet (the popup keeps focus).
- **Checked:** 153 Node tests pass, 0 fail (no new Node test: the focus handling is in
  the React screen); build cache `michi-shell-7caae6f94887` (CSS `index-Lk95AX_X.css`,
  JS `index-DbR_-r52.js`); contrast gate 46 pairs, 0 failing AA. Browser at 390 x 844
  on the new build: after adding a car ("2025 Toyota Corolla Cross 2.0L Hybrid 2WD",
  50 L), after "Back", after "Use" on the "2026 Toyota HILUX Rugged X", after removing
  the active car and after removing the last car, focus was "Close garage" inside
  Garage, and Escape closed Garage to the home screen (0 sheets, "Where to?", chips
  "Add Home" / "Add Work"). On a 113 km Ballarat drive with no car, "Add your car"
  opened Garage, adding the Corolla put focus on "Close garage", and Escape returned
  to the drive ("One full tank covers this drive, arriving with about 45.2 L.").
  Adding a 5 L "2015 Ford Falcon XR6 Sprint" and pressing "Use" opened "One tank is
  not enough" over Garage with focus on "Plan the stops" (the Garage focus helper did
  not take it); "Plan the stops" closed Garage and showed 3 fuel stops. Removing the
  active Falcon from Garage while the drive was open made the Corolla active again;
  Escape returned to the drive with no fuel stops and "One full tank covers this drive,
  arriving with about 45.2 L.". 0 px sideways overflow; no page errors; storage and
  caches cleared.
- **Not checked:** a physical phone or keyboard; removing a non-active car while a
  different car is active; the fuel list failing while the add form is open; account
  sync while Garage is open.

## 65. Escape stopped closing Account after signing in or signing out

- **Symptom (found in the `g` pass, 22 Dec 2026):** Account opened with focus on
  "Close account". After signing in ("Race A"), focus fell to the page body (`BODY`),
  so Escape left Account open (1 sheet). After signing out, focus fell to `BODY` again
  and Escape left Account open. Tab from `BODY` reached the account name field or the
  "Create account" tab, not the close button.
- **Cause:** signing in replaces the sign-in form with the account view; signing out
  replaces the account view with the form. The focused submit button or "Sign out"
  button is removed, so focus falls to `BODY`. The sheet focused its close button only
  on mount and handles Escape with `onKeyDown` on the sheet.
- **Fix:** `client/src/screens/AccountSheet.tsx` remembers the last user id. When the
  signed-in user changes and focus was lost to the body, it focuses "Close account" on
  the next frame. A change from another tab leaves focus where it is unless it was
  lost, and a popup over the sheet keeps focus.
- **Checked:** 153 Node tests pass, 0 fail (no new Node test: React focus handling);
  build cache `michi-shell-79afdbd91b25` (CSS `index-Lk95AX_X.css`, JS
  `index-BsCh_eko.js`); contrast gate 46 pairs, 0 failing AA. Browser at 390 x 844 on
  the new build, signed in as `race7269a@example.com` ("Race A"): signing in with Enter
  in the password field and again with the submit button each put focus on "Close
  account" inside Account; Escape closed Account to the home screen (0 sheets,
  "Where to?", header button "Account: Race A"). Signing out twice (after each sign-in)
  also put focus on "Close account"; Escape closed Account (0 sheets; header button
  "Account"; chips "Home" / "Add Work" stayed in this browser, as before). 0 px
  sideways overflow; no page errors; storage and caches cleared, and the relay session
  ended signed out.
- **Not checked:** a physical phone or keyboard; a second tab changing the account
  while Account is open; signing in while a fuel or group popup is over Account;
  Google or Facebook sign-in.

## 66. Garage search missed most cars by fuel and the list started at 2004

- **Symptom (found in the car-sheet pass, 22 Dec 2026):** the search description promised
  "make, model, trim, year or fuel", but searching "diesel" matched 116 of 4,312 diesel cars
  (only those with Diesel in the model or variant), "hybrid" matched 76 of 491 hybrids
  (only those with Hybrid in the name), and "petrol" matched no U91/P95/P98 car unless its
  name said Petrol. The car list also stopped at model year 2004, so searches such as
  "1995 falcon" or "1990 vn commodore" returned nothing.
- **Cause:** `searchVehicles` in `client/src/data/cars.ts` built its haystack from year, make,
  model and variant only. The Green Vehicle Guide API rejects years before 2004 (HTTP 400),
  and `scripts/fetch-vehicles.py` read only that API.
- **Fix:** the haystack now includes the fuel words for the car's fuel code (unleaded 91 /
  premium 95 / premium 98 / petrol, diesel, lpg) and "hybrid" for hybrids, so every fuel is
  searchable while a name match still ranks first. `scripts/fetch-vehicles.py` now also reads
  the Australian Government Fuel Consumption Guide 1986–2003 CSV and keeps 1990–2003, with the
  combined figure at 55% city + 45% highway (city alone where no highway figure exists) and
  `fcg-` ids. `GarageSheet.tsx` marks cars from 1990 to 2003 as "older test" in result rows,
  the add form and Garage rows, and updates the captions, no-result line, tank hint and
  footnote to 1990–2026.
- **Checked:** 155 Node tests pass, 0 fail (2 new: fuel search, 1990s/2000s cars); build cache
  `michi-shell-7b0fcc644f15` (CSS `index-Lk95AX_X.css`, JS `index-pDjrolqU.js`); contrast gate
  46 pairs, 0 failing AA. Browser at 390 x 844: the sheet shows "22,732 cars"; "diesel",
  "hybrid", "petrol" and "lpg" return 30 matching cars; "1995 falcon" returns 30 older-test
  rows; "1990 vn commodore berlina" finds 9 cars; "hilux 1998" finds 4; "2003 falcon lpg"
  finds 4; "zzzz" shows "No car called “zzzz” in the 1990–2026 list."; the 1990 VN Commodore
  (60 L) and the 73-character 1996 VS HSV (70 L) add correctly with "(older test)" in their
  Garage rows; 0 px sideways overflow; no page errors; storage and caches cleared.
- **Not checked:** a physical phone or keyboard; fuel search for codes beyond the five in the
  catalogue; an offline reload after the fixture grew. Observed, not changed: the official
  older CSV has no 1991 model year; a fuel-only query such as "diesel" lists older cars with
  Diesel in the name first; "hybrid" also lists mild hybrids flagged as petrol cars.

## 67. Focus fell to the page body after the fuel popup closed over a sheet

- **Symptom (found in the `a` pass, 22 Dec 2026):** with the 1996 HSV (5 L tank) active and
  a drive to Mildura or Ballarat open, the fuel popup "One tank is not enough" opened over
  the Drive plan or over Garage. Focus started on "Plan the stops" or "Close" as designed.
  Escape closed the popup, but focus was on `BODY`. The second Escape did not close the
  Drive plan (still 1 sheet) or Garage (still open after two Escapes), and Tab from `BODY`
  went to "Map canvas" behind the sheet. Clicking "Plan the stops" from a popup over the
  Drive plan also left focus on `BODY`.
- **Cause:** `useDialogKeys` returns focus to the next open dialog when a popup closes over
  another dialog, but a sheet (`section.sheet`: Garage, Drive plan, Group, Invite, Account)
  has no dialog role. When no dialog remained, the cleanup left focus on the removed button's
  fallback (`BODY`), and a sheet's `onKeyDown` Escape handler only sees keys pressed inside
  the sheet.
- **Fix:** `client/src/useDialogKeys.ts` cleanup now, when focus is lost and no dialog
  remains, focuses the close button of the top open `section.sheet`; the first focusable in
  the top dialog still wins when a dialog remains. It covers every way the popup closes,
  because the cleanup runs when the popup unmounts.
- **Checked:** 156 Node tests pass, 0 fail (1 new: `isOlderTest`); build cache
  `michi-shell-bdc8b6f4659b` (CSS `index-Lk95AX_X.css`, JS `index-CgR26hes.js`); contrast 46
  pairs, 0 failing AA. Browser at 390 x 844 (360 x 740 for the popup): Escape on the popup
  over the Drive plan focused "Close drive plan" and the next Escape closed the sheet;
  Escape on the popup over Garage focused "Close garage", the next Escape closed Garage to
  the Drive plan with focus "Close drive plan", and the next Escape closed the Drive plan;
  "Plan the stops" focused "Close drive plan"; 0 px overflow; no page errors.
- **Not checked:** a physical phone or keyboard; dismissal with the "Not now" or "Close"
  button (not clicked; the same unmount path); dismissal by clicking the scrim; fuel popups
  over Group, Invite or Account.

## 68. The Drive plan and fuel popup showed an older-test figure without saying so

- **Symptom (found in the `a` pass, 22 Dec 2026):** 1990–2003 cars are now in the list, but
  the Drive plan car line read "Unleaded 91 · 10.2 L/100 km · 60 L tank" for the 1990 VN
  Commodore and the fuel popup read "uses about 13.3 L/100 km" for the 1996 HSV, next to the
  range, fuel use, cost and stops. Garage labelled the same figure "(older test)" and the
  add form said "(older Fuel Consumption Guide test)", so a driver could take the older
  figure as directly comparable with 2004+ cars.
- **Cause:** the older-test marker added in the car-sheet pass only went into
  `GarageSheet.tsx`; `DriveSheet.tsx` and `FuelAlert.tsx` printed `car.l100` without it.
- **Fix:** `OLDER_TEST_LAST_YEAR = 2003` and `isOlderTest(year)` in `client/src/data/fuel.ts`;
  GarageSheet, DriveSheet and FuelAlert use it. The Drive plan car line now reads
  "· 10.2 L/100 km (older test) ·" and the popup "uses about 13.3 L/100 km (older test), so
  a full tank goes ...". Cars from 2004 are unchanged ("(official figure)", no label).
- **Checked:** 156 Node tests pass, 0 fail (new test: 1990 and 2003 true, 2004 and 2026
  false); build cache `michi-shell-bdc8b6f4659b` (CSS `index-Lk95AX_X.css`, JS
  `index-CgR26hes.js`); contrast 46 pairs, 0 failing AA. Browser at 390 x 844 and 360 x 740:
  the VN Commodore Drive plan, the LPG Falcon popup (60 L, Mildura) and the HSV popup (5 L,
  Mildura) showed "(older test)"; the 2018 Prado diesel add form showed "(official figure)"
  and its Drive plan "Diesel · 7.9 L/100 km · 150 L tank" with no older-test label; dialog
  350 px wide at 390 and 320 px at 360, 0 px sideways scroll; screenshots checked.
- **Not checked:** a physical phone; an offline reload; older-test labels in any other new
  place.

## Verification summary

The download-page, publish-job and Swift review pass (23 Dec 2026) simplified the workflow
(`compile` skips manual runs and tags; `publish-pages` needs only `unsigned-ipa`, queues in a
`pages` concurrency group and drops `site/README.md`), removed two unused page icons and
fixed the apple-touch-icon path, and made small Swift changes (explicit Combine imports,
direct ValhallaConfigModels 0.6.0 package, simpler LocationService error text, MapLibre
docs polyline call, ReportOutbox default clock, deterministic pack-import test date). The
Linux Swift 6.2 probe built 16 app files and 3 test files with 0 warnings and passed 14
tests; the workflow helpers and assemble step passed. No Xcode/SwiftUI compile, real IPA or
workflow run on GitHub was possible; see `replica/test-plan.md`. The launch-page pass (22 Dec 2026) prepared the GitHub Pages download page (`site/`) and the
`publish-pages` job in `.github/workflows/ios-ipa.yml`, updated the workflow action versions
to current majors, and found no app bug; it has not run on GitHub and no IPA was built here;
see `replica/test-plan.md`. The own-car pass (22 Dec 2026) tested the own-car form, photos, catalogue edits and the fuel
popup after an active-car edit and found no app bug; see `replica/test-plan.md`. The `a` pass (22 Dec 2026) tested the 1990–2026 cars in a drive plan and found and fixed bug
67 (focus fell to the page body after the fuel popup closed over Garage or the Drive plan,
so the next Escape did not close the sheet) and bug 68 (the Drive plan and fuel popup showed
an older-test figure without the label); the old-car drive numbers, the LPG fuel stop and
the diesel car were correct; see `replica/test-plan.md`. The car-sheet pass (22 Dec 2026) tested the Garage sheet with the 1990–2026 car list and
fixed bug 66 (fuel search missed most diesel, hybrid and petrol cars) while adding 8,482 cars
for 1990–2003 (22,732 in total); the old-car captions, wrapping and the fuel searches were
correct; see `replica/test-plan.md`. The `g` pass (22 Dec 2026) tested the Account sheet around signing in and signing out
and found and fixed bug 65 (focus left the sheet, so Escape did not close it); the
sign-in and sign-out flows, the account sync after sign-in and the Home chip carried
from the account were correct; see `replica/test-plan.md`. The `f` pass (22 Dec 2026) tested the Garage sheet (adding, backing out, switching and
removing cars, adding a car from an open drive, the fuel popup over Garage, and
removing the active car from an open drive) and found and fixed bug 64 (focus left
Garage after adding, switching or removing a car, so Escape did not close it); see
`replica/test-plan.md`. The sixth `'` pass (22 Dec 2026) tested a named trail with no driving route ("Great
Dividing Range Track"): mode switching worked (Walk 282 km, Mountain bike 303 km; Car,
Road bike and Public transport gave their reasons), and it found and fixed bug 62
(focus left the no-route sheet after adding or removing a stop, so Escape did not close
it and Tab went to page controls) and bug 63 (the chosen travel mode chip was
off-screen on a newly opened sheet); see `replica/test-plan.md`. The fifth `'` pass (22 Dec 2026) tested search for names with an apostrophe and found and
fixed bug 61 (search missed names with an apostrophe when the apostrophe was left out);
see `replica/test-plan.md`. The fourth `'` pass (22 Dec 2026) found no app bug: it tested fuel stops with an ordered
stop, changing stops, back roads and a long station gap, and the fuel popup at 568 x 320
(see `replica/test-plan.md`). The third `'` pass (22 Dec 2026) tested short landscape screens and found and fixed bug 59
(the departure date calendar could not show its last week on a short screen) and bug 60
(the drive plan body shrank to 12 px on a short landscape screen); see
`replica/test-plan.md`. The second `'` pass (22 Dec 2026) found no app bug: it tested two tabs sharing a
signed-in account (sign-up, sign-out, sign-in again) and a walk-only public transport
trip with a chosen departure and three ordered stops (see `replica/test-plan.md`). The `;` pass (22 Dec 2026) found no app bug: it tested a chosen public transport
departure while adding, removing and switching stops or travel mode, a 20-stop long-name
invite at 360 px, fuel stops with "Prefer back roads", LPG fuel stop failures and
creating an account with an existing email. The service worker update path could not be
re-checked in the browser because worker update requests bypass the local proxy and the
preview host answers them with 401 (see `replica/test-plan.md`). The duplicate-stop request (22 Dec 2026) found and fixed bug 58 (the destination or an
existing stop could be added again as a stop); see `replica/test-plan.md`. A second `'` pass (22 Dec 2026) found no app bug: it tested address search through the UI
(house number with suburb, street plus postcode, range numbers), address stops, and a
walk-only public transport trip with a chosen future date and time. The `j` pass (22 Dec 2026) tested the dark theme (colours, map repaint, Auto following
the device) and found and fixed bug 57 (a saved dark theme flashed the light background
on load). The `'` pass (22 Dec 2026) found no app bug: it tested a walk-only public transport plan
and the drive notifications flow end to end (turn on, invite notification sent by two
hosts, turn off). The `k` pass (22 Dec 2026) tested crafted invite links with long destination names in
the drive sheet, the fuel popup, the Invite sheet and the no-route sheet, and found and
fixed bug 56 (a long destination name did not wrap). The `j` pass (22 Dec 2026) tested destination search queries that fold to fewer than two
letters, short drives under 1 km and a short drive with a car and a stop, and found and
fixed bug 55 ("No match" for two characters that are not letters). The `i` pass (22 Dec 2026) tested the `?state=` dev screens, corrupted saved data, an
over-limit garage and the Garage search and tank inputs, and found and fixed bug 53
("No car called" for two characters that are not letters) and bug 54 (distance text fell
from 950 m to 0.9 km). The `s` pass (22 Dec 2026) tested crafted invite links (v1 street, back roads, walk with a
room, 20 stops, public transport with stops) and found and fixed bug 52 (a failed last
public transport leg called the destination a stop). Live group drives could not be
re-tested through the current preview host (see below). The `i` pass (22 Dec 2026) found no app bug: it tested the search result states, the
signed-in Account sheet (name save, offline locks, sign out), the Invite notification form
messages and public transport plans with ordered stops, including a stop with no service
and stop removal (see `replica/test-plan.md`). The `c` pass (22 Dec 2026) tested the public transport departure picker (all correct) and
found and fixed bug 50 (an open drive plan re-rendered without end) and bug 51 (an idle
departure picker compared with the clock of its last render). The `n` pass (20 Dec 2026) tested the map controls (all correct) and found and fixed bug 49
(an answered fuel popup came back after the connection dropped and returned). The `x` pass
(20 Dec 2026) tested Garage through the UI online and offline and theme Auto (all correct)
and found and fixed bug 48 (the account form let the browser hide its own email message). The `s` pass (20 Dec 2026) found no app bug: an offline reload while signed
in with offline garage edits merged correctly on reconnect, and a signed-out edit merged
when the same account signed back in; two direct tests were added for those paths. The `z`
pass (20 Dec 2026) found and fixed bug 45 (a past public transport departure). The `a` pass
(20 Dec 2026) found and fixed bug 46 ("Prefer back roads" stayed on for the next drive). The
`d` pass (20 Dec 2026) found and fixed bug 47 (an address invite link cut the last digit of
the postcode); see `replica/test-plan.md`.

- `cd client && npm test`: **163 tests pass, 0 fail** (Node test runner).
- `cd client && npm run build`: passes, service worker cache
  `michi-shell-5c27c32541fa` (CSS `index-CCfA6Noj.css`, asset `index-J4aDJ9hX.js`).
- `ios/tools/check-workflow.py` and `--self-test`: pass with PyYAML 6.0.5 in a temporary venv.
- iOS IPA / GitHub Pages workflow: prepared only, not run; this VM has no git remote, GitHub
  login, macOS/Xcode or Docker. A local preview of `site/` with a dummy IPA passed at
  1280, 390 and 360 px in light and dark.
- `python3 replica/design/contrast.py replica/design/tokens.json`: 46 pairs, 0 failing AA.
- Browser checks: listed above. The final preview was served by
  `STATIC_DIR=client/dist PORT=3000 PUBLIC_URL=https://lkuwu9td5l-3000.agent37.app node relay/server.mjs`
  (the VM was restored again on 22 Dec 2026: `npm ci` and `npm run build` were rerun and the
  preview hostname changed).
- Not checked here: a physical Android or iOS device; a real OS push-notification tap; Swift
  compilation or an IPA (Linux VM, no Xcode/Swift/Docker); live traffic and road closures
  (not implemented); icon and workflow scripts after this VM restore because Pillow/PyYAML are
  not installed and no icon or workflow file changed. The `/tmp/geovenv` helper from earlier
  passes is gone after the restore; the preview hostname and `/tmp/relay_env.txt` also
  changed after the restore and the relay was restarted with the new `PUBLIC_URL`. The `s`
  pass could not re-check live group drives in the browser: the current preview host answers
  401 `invalid_api_key` to direct requests, the cloud browser cannot reach `127.0.0.1:3000`,
  and the local proxy that carries the app buffers responses, so the relay's event stream
  never opens (`EventSource` closed with readyState 2).
