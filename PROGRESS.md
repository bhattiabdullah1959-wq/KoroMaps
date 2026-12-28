# OffGrid — progress

Self-hosted, MIT, open-data navigation app. Renamed from Michi to OffGrid on 24 December 2026 (pass 94),
then from OffGrid to Koro Maps on 24 December 2026 (pass 100).
Earlier entries, and the notes in `replica/`, keep the old names.

## Done

- Complaint research, audit and ordered multi-stop routes (17 Dec 2026).
  - Researched 49 public complaints about Google Maps, Apple Maps, Waze, Organic Maps, OsmAnd,
    CoMaps and Magic Earth; saved verbatim quotes and URLs in `replica/reviews.csv`, with
    counts and limits in `replica/feedback.md`, priorities and positioning in
    `replica/fixes.md`, and bug evidence in `replica/bugs.md`.
  - Added ordered multi-stop routes to the web client: add/remove stops, numbered stop rows,
    waypoint pins, and a 20-stop cap (`MAX_ROUTE_STOPS=20`). Stops are never reordered and
    work for car, mountain bike, road bike, walk and public transport. Invite links use v4 and
    carry stops; relay validation checks shape, count, coordinates and length limits. Old v1–v3
    links still open.
  - Fixed real bugs found in the audit: same-point routes returned 90.99 m / 6.55 s; tiny-tank
    fuel planning could silently stop after 32 fills; bike and walk routing could skip a
    required stop with a straight off-road path; a slow old async plan could overwrite a newer
    mode or stop; transit had no ordered stops or midnight rollover. A browser check also found
    "Add stop" results opened behind the open drive sheet; fixed with `z-index: 30`.
  - Tests: 97 Node tests pass (0 fail). New stress tests cover ordered synthetic and real
    multi-stop routes, non-car shortcut regression, 20-stop loops, zero-length and duplicate
    stops, >32 fuel fills, fuel gaps, multi-stop transit with midnight rollover, v4 invite
    round-trip/limits/rejections, and long/punctuated/empty address queries. `npm run build`
    passes; service worker cache `michi-shell-4e9f0e736b2a`. Contrast gate: 46 pairs, 0 failing.
  - Browser (390 x 844, 360 x 740 overflow check): Melbourne to Ballarat 113 km; add Geelong
    160 km; add Bendigo 378 km with stops 1 Geelong and 2 Bendigo and markers 1 and 2; remove
    Geelong 269 km with stop 1 Bendigo; zero horizontal overflow; invite link carries Bendigo
    and reopens cold with "You were invited to this drive."; Mountain bike 289 km / 18 h 5 min
    and Public transport 6 h 6 min / arrive 18:52 keep the stop. Race test with the highways
    fixture delayed 2.5 s kept the Public transport plan after switching modes.
  - Follow-up test pass (`w`, 17 Dec 2026): Escape in "Add stop" returns to destination search
    and keeps the 113 km plan; Mountain bike with stop Geelong (169 km, 10 h 32 min) and stop 2
    Mildura (1054 km, about 65 h 51 min) plans; the UI accepts 20 stops then disables Add stop
    with the cap message (South Yarra to Reservoir 78.7 km, 1 h 25 min); the 20-stop invite
    link is 1414 characters, version 4 with 20 stops; removing stop 1 re-enables Add stop
    (19 stops, 77.5 km); closing and reopening Ballarat resets stops to 0. Escape did not close
    the Invite sheet; its Close invite button works. No code change in this pass.
  - Follow-up test pass (`m`, 17 Dec 2026): searching again while a plan is open works and
    replaces Ballarat (113 km) with Geelong (73.4 km, about 50 min, stops reset to 0); Cancel
    while adding a stop keeps the plan and resets search; Carlton via Fitzroy and Collingwood
    gives Walk 6.0 km / 1 h 12 min and Road bike 6.1 km / 17 min with both stops kept. After a
    clean worker reinstall (24 cached files including `/index.html`), an offline reload opens
    the saved app with the Offline notice, and Ballarat with stop Geelong plans 160 km /
    1 h 52 min with marker 1 and no warning. No code change in this pass.
  - Follow-up test pass (`g`, 17 Dec 2026): malformed and wrong-JSON invite links are ignored
    cleanly; old v1 and v3 Ballarat links open at 113 km / 1 h 10 min; a 21-stop v4 link is
    rejected and a 20-stop v4 link opens cold at 118 km / 2 h 5 min with 20 ordered stops,
    markers 1-20, Add stop disabled, cap message and 0 px overflow. Ballarat via Port Campbell
    on Public transport shows the stop-specific error naming Port Campbell, keeps the stop and
    marker, and Car restores 401 km / 4 h 30 min. Duplicate Geelong stops give 160 km /
    1 h 52 min with markers 1 and 2; removing either keeps one stop at 160 km. No code change.
  - Follow-up test pass (`a`, 17 Dec 2026): live group drive with ordered stops works. Host
    Ballarat with stops Geelong and Bendigo creates a v4 link (293 characters, room code); a
    second tab that opens it shows the invited note, both stops, 2 markers, "Group drive, 2 in
    the drive" and the friend pin on both maps. Guest requests a Food stop near the route
    (315 km along, moved 540 m to the road); host votes Accept; the stop is added for both,
    with the group stop pin, "Stops from the group" row and the guest's "Stop added to the
    route" alert. Keyboard only: Tab from search reaches Account, Cancel and results; Enter
    picks Ballarat, then Add stop, type Geelong, Enter on the result adds stop 1 (160 km) and
    Enter on Remove stop Geelong returns to 113 km. Stop search with a space ("St Kilda") adds
    stop 1 St Kilda and plans 123 km. An offline reload of an invite link with a room and two
    stops opens the saved app with the invited note, both stops, the Offline note, no group
    chip and a disabled Invite button; adding Carlton still plans 527 km. After the network
    returns, the app shows online again within 12 s, the group chip returns and the invite
    link carries all three stops with the same room code. Observed, not changed: after a stop
    is picked or removed with the keyboard, focus falls to the page body; a guest in a second
    tab of the same browser profile shares the saved name "Driver" (the member list shows You
    and Host badges). No code change in this pass.
  - Follow-up test pass (`g` repeat, 17 Dec 2026): group stop votes and the Invite sheet key
    handling. A host and two guests ("3 in the drive") voted on three stop requests. A Food
    request declined by the host (1 declined, 0 accepted) was dropped for all three; the
    requester saw "Stop request declined" with "1 declined, 0 accepted" and the route stayed
    378 km. A Stop request with one decline and one accept (tie) was accepted for all three
    ("1 declined, 1 accepted"), with the requester alert "Stop added to the route"; all three
    drive sheets listed the group stops sorted by distance (Stop 144 km, Lookout 167 km, Food
    315 km) and showed 3 group pins and 2 friend pins. A Lookout request where the host changed
    their vote from Decline to Accept settled as accepted without the third member voting
    ("0 declined, 1 accepted"). Opening Invite left focus on the page body and Escape did not
    close the sheet; fixed in `client/src/screens/InviteSheet.tsx` (focus the Close invite
    button on open, close on Escape from the sheet). Browser check after rebuild: focus on
    "Close invite", Escape from the button and from the link textarea closes the sheet and
    returns to the 378 km Drive plan. Focus still falls to the page body after closing.
    Tests: 97 pass; build cache `michi-shell-1b347a0082f7`; contrast 46 pairs, 0 failing.
  - Follow-up test pass (`n`, 17 Dec 2026): keyboard handling in the Account, Garage and Group
    sheets. Before the fix, Garage and Group opened with focus on the Account button and
    ignored Escape; Account had no Escape handler either. Fixed in `AccountSheet.tsx`,
    `GarageSheet.tsx` and `GroupSheet.tsx`: each sheet focuses its Close button on open and
    closes on Escape. Garage search and the Group name field keep Escape for themselves
    (clear or commit) and move focus to the Close button, so a second Escape closes the
    sheet. Browser check after rebuild (390 x 844, 378 km Ballarat plan with 2 stops): Account
    opened on "Close account"; Escape closed it from the button and from the email field.
    Garage opened on "Close garage"; Escape closed it; Escape in the search cleared "toyota",
    kept the sheet and focused "Close garage"; the next Escape closed it. Group opened on
    "Close group drive"; Escape closed it; Escape in the Your name field kept the sheet and
    focused "Close group drive"; the next Escape closed it. Focus falls to the page body
    after each close. One console error: 401 from `/api/auth/me` (signed out check, expected).
    Tests: 97 pass; build cache `michi-shell-d7fe477ab15c`; contrast 46 pairs, 0 failing.
  - Follow-up test pass (`x`, 17 Dec 2026): stop picker keyboard handling. Opening
    "Request a stop" left focus on the page body and Escape did not cancel the picker
    (pickbar and pickfoot stayed). Fixed in `MapScreen.tsx`: the picker focuses its Cancel
    button on open and Escape cancels picking from anywhere, including after a map tap moves
    focus to the canvas. Browser check after rebuild (390 x 844, 378 km Ballarat plan with
    stops Geelong and Bendigo): focus on the pickbar "Cancel"; Tab goes to Lookout then Fuel
    station; Escape there closes the picker and returns to the Drive plan with both stops.
    A map tap placed a Lookout 215 km along (moved 6.0 km to the road) with Send request
    enabled; Escape from the page body closed the picker and sent nothing (Group sheet still
    "No stop requests yet."). Group sheet Escape still closes the sheet. No console errors.
    Tests: 97 pass; build cache `michi-shell-6311acf0f44d`; contrast 46 pairs, 0 failing.
  - Follow-up test pass (`a` again, 17 Dec 2026): group drive edge cases. A four-person
    vote stays open at 1 accepted / 1 declined / 1 waiting and settles 2–1 when the last
    guest accepts. Found two group-drive bugs: a closed tab stayed in the room as "Live"
    and counted as waiting for 40+ seconds (a proxy kept the event stream open), so a
    vote did not settle; and after a relay restart hidden tabs stayed on "Can't reach
    the group relay … Retrying…" for good because the browser does not retry an
    EventSource that got an error page. Fixed with `POST /api/group/:room/leave` (sent
    on `pagehide` and when leaving the room) and a client stream retry (2.5 s, 5 s,
    10 s). After the fixes, closing a tab dropped the member in 592 ms and settled the
    vote; after a relay restart the hidden tab was Live again within 1.4 s with members
    restored (requests live in memory and do not survive a restart). Closing the host's
    plan removed the host from members in 482 ms and a new Invite link made a new room.
    Tests: 99 pass; build cache `michi-shell-e184a6451b07`; contrast 46 pairs, 0 failing.
  - Follow-up test pass (`d`, 17 Dec 2026): editing a stop in a live group drive.
    Removing the Geelong stop on a 2-person 378 km Ballarat plan made the host leave
    and rejoin the room (the guest saw Driver vanish at 1.3 s and return "Waiting for
    their position" at 2.3 s; the host chip went 2 → 1 → 2) because membership
    required a route result, which replanning clears. Fixed in `MapScreen.tsx`: the
    group stream stays on while the drive is open (room, destination, online). After
    the fix, a 4 s watch during remove and add showed one unchanged Live member list
    and the chip stayed "2 in the drive". Tests: 99 pass; build cache
    `michi-shell-58cc89a6fbc5`; contrast 46 pairs, 0 failing.
  - Follow-up test pass (`i`, 17 Dec 2026): a 17th person in a full drive. The relay
    refuses the event stream with 409 "group full"; EventSource cannot show that, so the
    tab said "Can't reach the group relay … Retrying…" and its chip said "1 in the
    drive". Fixed: relay `GET /api/group/:room/status?client=` reports `full`; the client
    asks it when its stream fails closed and shows "This drive is full" (chip: "Full"),
    retrying every 5 s. Checked at 390 x 844: before, the 17th tab showed the relay
    error; after, chip "Group drive, full" at 1.5 s, sheet "This drive is full … tries
    again every 5 seconds", stream retries at 0.4 s and 6.1 s; after one listener left,
    the waiting tab joined without reload (16 members, Request a stop enabled, relay
    status joined). New relay test added; 100 tests pass; build cache
    `michi-shell-ab6d448a2135`; contrast 46 pairs, 0 failing.
  - Follow-up test pass (`t`, 17 Dec 2026): a member who leaves still decided an open stop
    vote. In a 4-person drive (Driver host, Ann, Bob, Cat) Bob asked for a stop, Ann
    declined ("0 accepted · 1 declined · 2 waiting"), then Ann closed her tab. The card
    still said "1 declined" and Driver's accept left the vote open ("1 accepted ·
    1 declined · 1 waiting"); Cat's decline then dropped the stop ("2 declined, 1
    accepted"). Fixed in `relay/server.mjs` (`dropMember` removes the leaving member's
    vote from open requests before `settleRoom`) and `relay/decide.mjs` (`evaluateRequest`
    counts only votes from current voters). After the fix: when Ann left the card showed
    "0 accepted · 0 declined · 2 waiting"; Driver's accept settled it at once as accepted
    ("0 declined, 1 accepted"), Bob got "Stop added to the route", Cat's card cleared
    without her voting, and the drive sheet listed the group stop (1 pin, route 113 km).
    New unit and relay tests added; 102 tests pass; build cache
    `michi-shell-ab6d448a2135`; contrast 46 pairs, 0 failing.
  - Follow-up test pass (`x` again, 17 Dec 2026): two stop requests from one person that
    settle together. In a 2-person drive (Driver host, guest on the Ballarat 113 km plan)
    the guest asked for a Lookout and a Food stop; the host accepted both. History showed
    both "Added to the route", but the guest got only one popup (the Lookout); after OK
    there was no second popup and the Food result was lost. Cause: `MapScreen` kept a
    single `groupAlert` and marked every settled request as seen in one loop, so each new
    result overwrote the one before it. Fixed: new helper `takeNewResults` in
    `client/src/data/group.ts` returns every new settled result for this client, oldest
    first and once each; `MapScreen` keeps a queue of popups (one `GroupAlert` at a time,
    keyed by request id, next one after OK). After the fix (guest tab on build
    `michi-shell-39b39f706887`, room `bw1bk3zesk8t`): the guest asked for a Fuel station
    and a Stop; the host declined the Fuel and accepted the Stop in one step. The guest
    got "Stop request declined" ("1 declined, 0 accepted."), pressed OK, then "Stop
    added to the route" ("0 declined, 1 accepted."), pressed OK, then no popup. History
    showed 4 rows; the drive sheet listed 3 group stops (Lookout 47.0 km, Stop 84.0 km,
    Food 85.1 km) and 3 pins; the route stayed 113 km. New unit test added; 103 tests
    pass; build cache `michi-shell-39b39f706887`; contrast 46 pairs, 0 failing.
  - Follow-up test pass (`r`, 17 Dec 2026): Escape on a group result popup that sat over the
    stop picker also cancelled the picker. In a 2-person drive (Driver host, guest on the
    Ballarat 113 km plan, room `96ywvz83u6dm`) the guest asked for a Lookout stop, opened
    the picker again and placed a point 84.0 km along the route; the host accepted the
    first stop. The alert showed over the picker; one Escape closed the alert and the
    picker, and the placed point was lost. Cause: the picker's document keydown listener
    and `GroupAlert`'s window keydown listener both ran for the same key. Fixed:
    `MapScreen` now skips cancelling the picker while a result popup is on screen
    (`groupAlertOpenRef`), so Escape closes only the popup. After the fix (both tabs on
    build `michi-shell-aa0a12f7b841`): Escape closed the alert and the picker stayed with
    its point (84.0 km along, moved 23.3 km to the road); clicking the map moved the point
    (62.3 km along, moved 10.0 km); a second Escape cancelled the picker. With an alert
    over the picker, Enter on OK closed the alert and kept the picker and its point. The
    drive sheet then listed both group stops (39.6 km and 68.8 km along) with 2 pins; the
    route stayed 113 km. No new unit test (the key handling lives in the React screen);
    103 tests pass; build cache `michi-shell-aa0a12f7b841`; contrast 46 pairs, 0 failing.
  - Follow-up test pass (`j`, 17 Dec 2026): a renamed member kept their old name in the
    group vote UI, and a generic stop popup said "Your Stop stop". In the 2-person room
    `p43a94czkqns` (Ballarat 113 km plan), the guest asked for a Stop; the host saw
    "Guest asks to stop here". The guest renamed to Jo: the member list showed Jo, but the
    open card still said "Guest asks to stop here", and after the host accepted, the
    history row and the drive sheet group stop still said "Guest" ("asked by Guest").
    The popup read "Your Stop stop is now on the route for everyone in the drive." Cause:
    cards, history and group stops read `byName` saved at request time, and the popup
    added " stop" to the label "Stop". Fixed: new helpers `requesterName` and
    `stopPhrase` in `client/src/data/group.ts`; `GroupSheet`, `MapScreen` group stops and
    `GroupAlert` use them. Also in `relay/server.mjs`, `joinEvents` now points the member
    at the new stream before closing the old one, so the old stream's close cannot drop
    a renamed or reconnected member and prune their votes from open stop requests; a
    closed stream and `POST /leave` still drop the member at once. After the fix (both tabs on build
    `michi-shell-bad83310cf52`, room `v3xl2v5t3d9q`): the open card showed "Jo asks to
    stop here" after the rename; the accepted popup read "Your stop is now on the route
    for everyone in the drive." and the declined popup read "More people declined your
    stop than accepted it, so it was dropped from the drive."; history rows read "Jo ·
    0 declined, 1 accepted" and "Jo · 1 declined, 0 accepted"; the drive sheet listed
    "Stop | 47.0 km along · asked by Jo" with 1 pin and the route stayed 113 km. New unit
    and relay tests added; 105 tests pass; build cache `michi-shell-bad83310cf52`;
    contrast 46 pairs, 0 failing.
  - Fresh-eyes review of that commit (17 Dec 2026): cut the 4-second stream-grace timer
    and the `streamGraceMs` option. The reorder above alone keeps the renamed member and
    their vote; a closed stream drops the member at once again, as before. The name and
    stop-wording fixes stay. Node tests 105 pass; the relay was not re-checked in the
    browser.
  - Follow-up test pass (`e`, 17 Dec 2026): a refused stop request blamed the connection.
    With 12 open requests in the drive (the relay cap, `MAX_OPEN_REQUESTS = 12`), the
    13th request got HTTP 409 `too many open requests`, but the picker said "The group
    relay could not take the request. Check the connection and try again." Fixed:
    `useGroup` `post` reads the relay's `error` word; new `requestRefusedText` in
    `client/src/data/group.ts` gives the real reason ("This drive has too many open stop
    requests. Wait for a vote to finish, then try again.") and keeps the connection
    message for a network failure or another refusal. Browser at 390 x 844: before, the
    wrong message appeared in room `lbvayhc5dn4m`; after (build
    `michi-shell-19a4e47f21dd`, room `wlxza99hvu3d`), the new message appeared and the
    picker kept its point; a guest declined one old request, then Send request worked
    and the group sheet listed 12 open cards. New unit test; 106 tests pass; contrast 46
    pairs, 0 failing.
  - Follow-up test pass (`v`, 17 Dec 2026): the modal result popups did not keep keyboard
    focus. Tab left the Group alert popup (over an open Group drive sheet) for the map
    canvas, search input and buttons behind the scrim. In the fuel popup ("One tank is
    not enough", test car with a 4 L tank on the Ballarat plan), Tab and Shift+Tab stayed
    on "Plan the stops" and never reached "Not now": the effect focused that button
    again on every parent render. Fixed: new hook `client/src/useDialogKeys.ts` focuses
    the first action, keeps Tab and Shift+Tab inside the dialog, closes on Escape and
    attaches its listener once; `GroupAlert` and `FuelAlert` use it. Browser after
    (build `michi-shell-0d33785e13d7`): the Group alert kept focus on OK and Escape
    closed only the popup; the fuel popup cycled "Plan the stops" ↔ "Not now" and
    Escape closed it. Focus still falls to the page body after closing a popup. No new
    Node test (needs a DOM); 106 tests pass; contrast 46 pairs, 0 failing.
  - Follow-up test pass (`k`, 17 Dec 2026): the fuel plan stopped for 0.0 L at a station
    just past the last fill. Ballarat 113 km plan with a 5 L, 10.0 L/100 km car (about
    50 km range, Unleaded 91): the fuel popup said 4 stations, and accepting listed a
    stop at 8.4 km (0.8 L, $1.50) and another at 8.6 km ("Put in 0.0 L for $0.03").
    Cause: after filling to full at the cheapest reachable station, `planFuel` picked
    the next cheapest reachable station 200 m later, where only 0.02 L fitted. Fixed in
    `client/src/data/fuel.ts`: when no station can finish, it picks the cheapest
    reachable station that can take at least 0.5 L (`MIN_FILL_L`), else falls back. After
    (build `michi-shell-1b046b5ba2b0`): popup said 3 stations; list showed 8.4 km (0.8 L),
    43.9 km (3.5 L) and 77.9 km (3.4 L); total $14.80. Also checked the fuel failure
    popup (E85 car, no station in reach): clear reason, only Close, focused, Escape
    closed it. New stress test; 107 tests pass; contrast 46 pairs, 0 failing.
  - Follow-up test pass (`p`, 17 Dec 2026): a cancelled "Add Home" still saved the next
    destination as Home. Clicking "Add Home" left focus on the chip instead of the
    search field, and Escape in the search field cleared the search but not the save
    mode: a later normal Ballarat search silently saved Ballarat as Home. Fixed in
    `MapScreen`: "Add Home" / "Add Work" focus the search input, and Escape there also
    cancels the save mode. Browser after (build `michi-shell-a01d358141d5`): Add Home
    focuses the input; Escape restores "Where to?" and the chips stay "Add Home"/"Add
    Work"; a later Ballarat plan saves nothing; adding Home with Carlton saves it, the
    chip reads "Home", and Home survives a reload and plans Carlton. No new Node test;
    107 tests pass; contrast 46 pairs, 0 failing.
  - Follow-up test pass (`q`, 17 Dec 2026): invite links with a non-car activity, stops
    and back roads, plus the public transport departure calendar. Cold-opening the
    invites worked: Walk with stops Fitzroy and Collingwood (payload activity `walk`, 2
    stops; guest showed Walk selected, 6.0 km, about 1 h 12 min); Prefer back roads
    (payload avoid 1; guest switch on, 167 km, about 2 h 8 min); Public transport to
    Ballarat (payload activity `pt`; guest showed the same train itinerary). Bug found:
    the departure calendar opened with focus outside it, and Tab went to the search
    input, Account, compass and zoom buttons behind the sheet. Fixed in
    `CalendarPopup` (`TravelControls.tsx`): it uses `useDialogKeys` (focus the chosen
    day, Tab stays inside, Escape closes and returns focus to "Pick a date"), focuses
    the chosen day after the popup is positioned, and picking a day returns focus to
    "Pick a date". Browser after (build `michi-shell-3813e751fc59`): focus on Thu 17 Dec,
    Tab/Shift+Tab inside the days, Next month stays in the dialog, Escape and picking
    18 Dec return to "Pick a date" (date 18/12/2026, replanned for Fri 18 Dec). No new
    Node test; 107 tests pass; contrast 46 pairs, 0 failing.
  - Follow-up test pass (`z`, 17 Dec 2026): the member who asked for a stop leaves the
    group drive while the request is open. On the old relay (build
    `michi-shell-3813e751fc59`), in a 3-person room on the Ballarat 113 km plan (Driver
    host, Ann, Bob), Ann asked for a Lookout (69.2 km along, moved 13.6 km to the road)
    and the host declined ("0 accepted · 1 declined · 1 waiting"). Ann then closed her
    plan and left the room (members became Driver and Bob), but the open card still
    said "Ann asks to stop here" and the host could change to Accept: the request
    settled as accepted with history "Ann · 0 declined, 1 accepted" and the drive sheet
    showed "Lookout · 69.2 km along · asked by Ann". Fixed in `relay/server.mjs`
    `dropMember`: an open request goes with the member who asked for it; settled
    requests stay in the history and other open requests keep their votes minus the
    leaver's. Browser after: Ann left, 0 open cards, 0 decided rows, members Driver and
    Bob; Bob then asked for a Food stop (69.0 km along), the host accepted, history
    "Bob · 0 declined, 1 accepted", Bob's popup "Stop added to the route", and the
    drive sheet listed "Food · 69.0 km along · asked by Bob". New relay test; 108 tests
    pass; build cache `michi-shell-3813e751fc59`; contrast 46 pairs, 0 failing.
  - Follow-up test pass (`g`, 17 Dec 2026): the Drive plan sheet opens with focus on the
    page body and ignores Escape, unlike the other sheets. On the old build (cache
    `michi-shell-3813e751fc59`) a Ballarat 113 km plan left focus on BODY and Escape left
    the sheet open (the departure calendar inside it still closed on Escape). Fixed in
    `DriveSheet.tsx`: the Close button gets focus on open and Escape closes the plan;
    Escape inside the departure calendar closes only the calendar. The loading/no-route
    drive sheet in `MapScreen.tsx` (e.g. Public transport to Port Campbell) got the same
    rules. Browser after (build `michi-shell-2eca50c0c3e9`): Ballarat plan opened on
    "Close drive plan"; Tab went to the first travel-mode chip and Shift+Tab back; Escape
    closed the plan (0 sheets, "Where to?", 2 chips). On Public transport, opening "Pick a
    date" focused Thu 17 Dec 2026, Escape closed only the calendar and focused "Pick a
    date", and the next Escape closed the plan. On the no-route sheet (Port Campbell on
    Public transport), focus was on "Close drive plan"; Escape in its calendar closed only
    the calendar, and the next Escape closed the plan. No new Node test (needs a DOM);
    108 tests pass; contrast 46 pairs, 0 failing.
  - Follow-up test pass (`h`, 18 Dec 2026): a new destination while a live group drive is
    open. On the old build (cache `michi-shell-2eca50c0c3e9`), host Driver on Ballarat
    (113 km) shared the drive and a guest joined (2 in the drive, both on Ballarat). Host
    searched Geelong from the search bar and picked it: host showed Geelong 73.4 km but
    still had group chip "2" and the same room code, while the guest stayed on Ballarat
    113 km with 2 in the drive. Fixed in `MapScreen.tsx` `chooseDestination`: a normal new
    destination calls `leaveGroup()`, like closing the plan. Browser after (build
    `michi-shell-27c1d7861cc9`): host on Geelong 73.4 km with no group chip, guest stayed on
    Ballarat 113 km and dropped to 1 in the drive; guest's Group sheet listed only Driver
    (YOU) and no host; the host's Invite link for Geelong had a new room code. No new Node
    test (the handler is in a React screen); 108 tests pass; contrast 46 pairs, 0 failing.
  - Follow-up test pass (`i`, 18 Dec 2026): pasting an invite link while the stop picker is
    open in a group drive. On the old build (cache `michi-shell-27c1d7861cc9`), host Driver
    was on the Ballarat 113 km drive with a guest ("2 in the drive"), opened Group drive
    and Request a stop, and placed a Lookout (70.1 km along, moved 18.7 km to the road). A
    link to another Geelong group drive was pasted with a same-document hash change (tab
    stayed alive): the host switched room (old guest dropped to 1, new Geelong host showed
    2) but the Drive plan was hidden and the old picker stayed open, with the old point
    resnapped to the new route ("Lookout | 26.0 km along the route · moved 53.6 km to the
    road", Cancel and Send request). Fixed in `MapScreen.tsx` `applyInvite`: it calls
    `leaveGroup()` first, so the picker, chosen point and old popups are cleared. Browser
    after (build `michi-shell-217e7e9892ed`): pasting the Geelong link opened the Geelong
    drive plan (73.4 km, invited note, "Group drive, 2 in the drive", focus on "Close
    drive plan"), no picker or pickfoot; old guest 1, new Geelong host 2. No new Node test
    (the handler is in a React screen); 108 tests pass; contrast 46 pairs, 0 failing.
  - Follow-up test pass (`j` again, 18 Dec 2026): typed departure date and time fields on
    the Public transport plan (Ballarat). Valid single-digit input was accepted and
    reformatted: time "9:30" became "09:30" ("Leaves at 09:30 on Fri 18 Dec 2026", about
    1 h 50 min, arrive 11:20); date "1/1/2027" and time "9:05" became "01/01/2027" and
    "09:05" ("Leaves at 09:05 on Fri 1 Jan 2027", about 2 h 3 min, arrive 11:08). Invalid
    time "24:00" and date "31/02/2027" set aria-invalid and showed the hint, kept the old
    plan, and reset to the last valid value on blur. Typing 15/03/2027 (outside the
    9 Dec 2026 - 14 Mar 2027 window) planned on the weekday timetable, but the note said
    "Today is outside that window" while today, 18 Dec 2026, was inside it. Fixed in
    `client/src/data/transit.ts`: the note now says "This date is outside that window,
    so check times before you travel."; the transit test matches the new wording. Browser
    after (build `michi-shell-f9a4ee02252a`): the 15/03/2027 note read "The saved timetable
    covers 9 Dec 2026 to 14 Mar 2027. This date is outside that window, so check times
    before you travel." with "Leaves at 13:38 on Mon 15 Mar 2027" and no invalid mark.
    108 tests pass; contrast 46 pairs, 0 failing.
  - Follow-up test pass (`s`, 18 Dec 2026): pasting an invite link while the search bar is
    in use. On the old build (cache `michi-shell-f9a4ee02252a`), tapping "Add Home" and
    typing "Bal" showed 7 results with placeholder "Search for your home"; pasting a
    Ballarat v1 invite link (same-document hash change) opened the 113 km Drive plan but
    the 7 results stayed on top of it and the placeholder still said "Search for your
    home". With an empty "Add Home" query, the plan opened with the same placeholder;
    closing the plan left placeholder "Search for your home" and chips "Add Home" /
    "Add Work" with the Add Home intent still active. Fixed in `MapScreen.tsx`:
    `applyInvite` clears the search query, focus and saved-place intent, and `closePlan`
    clears the saved-place intent. Browser after (build `michi-shell-1c839c6100b0`):
    with the typed query the pasted link showed only the Ballarat 113 km Drive plan with
    the invited note, 0 results, placeholder "Where to?" and focus on "Close drive
    plan"; with empty "Add Home", the plan and its close both showed "Where to?",
    chips "Add Home" / "Add Work", and a normal Carlton search left `michi.places.v1`
    unset (no silent Home save). No new Node test (React screen); 108 tests pass;
    contrast 46 pairs, 0 failing.
  - Follow-up test pass (`r`, 18 Dec 2026): switching the active car in Garage with
    the fuel popup. Seeded two cars: Small (5 L tank, 8.0 L/100 km, Unleaded 91) and
    Big (60 L tank), active Small, on the 113 km Ballarat drive. On the old build
    (cache `michi-shell-1c839c6100b0`), the popup showed "One tank is not enough"
    (range about 62.5 km, drive uses 9.1 L). After "Not now", switching to Big showed
    "One full tank covers this drive, arriving with about 50.9 L". Switching back to
    Small showed 0 popups; the Drive plan had only the warning and "Plan the fuel
    stops". Fixed in `MapScreen.tsx`: the alert effect clears `alertedKeyRef` when
    there is no alert key, and `updateGarage` resets `stopsAccepted`, `alertOpen` and
    `alertedKeyRef` when the active car changes. Browser after (build
    `michi-shell-88642f57fe4c`): switching from Big to Small in Garage opened "One tank
    is not enough" again on top of Garage; "Not now" stayed in Garage, and closing it
    showed the warning with 0 stops. "Plan the stops" closed Garage to the Drive plan
    with 1 stop; switching to Big showed the full-tank note and 0 stops; switching back
    to Small opened the popup again and "Plan the stops" showed 1 stop. No new Node
    test (React state); 108 tests pass; contrast 46 pairs, 0 failing.
  - Follow-up test pass (`e` again, 18 Dec 2026): a group result popup over an open fuel
    popup. In a 3-person drive (Driver host, Ann, Bob) on the 113 km Ballarat plan with the
    Small car (5 L tank), the host asked for a Lookout stop, then opened Garage and switched
    Big → Small so the fuel popup "One tank is not enough" opened over Garage. Ann accepted
    the stop, so the group popup "Stop added to the route" appeared over the fuel popup
    (2 alertdialogs, focus on OK). On the old build (cache `michi-shell-88642f57fe4c`), one
    Escape closed both popups and focus fell to the page body. Fixed in
    `client/src/useDialogKeys.ts`: only the top dialog handles Escape and Tab, and when a
    popup closes while another dialog stays open, focus goes to the first control in the
    remaining dialog. Browser after (build `michi-shell-b48cda4fcc1c`): one Escape closed
    only "Stop added to the route" and focused "Not now" in the fuel popup; Tab moved to
    "Plan the stops"; a second Escape closed the fuel popup and returned to the open Garage
    sheet. No new Node test (needs a DOM); 108 tests pass; contrast 46 pairs, 0 failing.
  - Follow-up test pass (`b`, 18 Dec 2026): the Account button opened the Account sheet
    while the search results were still showing. The results panel (z-index 30) sat over
    the Account sheet (z-index 20): the email field and "Create account" button were
    covered and a mouse click on them hit the results panel. Confirmed on the old build
    (`michi-shell-b48cda4fcc1c`) with query "Ball" and 7 results. Fixed in
    `client/src/screens/MapScreen.tsx`: opening Account now clears the search query,
    closes the results, and cancels an armed Add stop or Add Home/Work. Browser after
    (build `michi-shell-47c96bb38cc0`): after clicking Account with "Ball" typed, results
    were 0, the input was empty and focus was on "Close account"; the email field and
    Create account button were top-most and took typed text (name "Bella", email
    "bella@example.com"); Escape closed Account with an empty "Where to?" search. The same
    by keyboard (Tab from the search field to Account, Enter). With "Add Home" armed and
    "Ball" typed, Account cleared the search and the armed chip (placeholder back to
    "Where to?"); a later Ballarat plan worked and Home stayed saved as null. No new Node
    test (React state); 108 tests pass; contrast 46 pairs, 0 failing.
  - Follow-up test pass (`s` again, 18 Dec 2026): two tabs open at once (shared
    localStorage). On the old build (cache `michi-shell-47c96bb38cc0`), tab 2 opened first
    and showed "Add Home" / "Add Work" with the empty hint. Tab 1 saved Home (Richmond);
    tab 2 still showed "Add Home" and saved Work (Geelong), which wrote `{ home: null, work:
    Geelong }` and lost Home; tab 1 after a reload showed "Add Home" / "Work". Fixed in
    `MapScreen.tsx`: a `storage` listener reloads saved places, the garage and the theme
    when another tab changes or clears them, and resets the fuel popup key and stop
    acceptance when the active car changes. `GARAGE_KEY` and `THEME_KEY` are exported for
    this. Browser after (build `michi-shell-93960d341ccf`): tab 2 changed to "Home" /
    "Add Work" (no hint) after tab 1 saved Home; tab 2 then saved Work and storage kept both
    Richmond and Geelong; tab 1 after reload showed "Home" and "Work". With tab 2's Garage
    open, tab 1 wrote two cars to storage and tab 2 showed both rows (Big active, Small)
    without reopening; tab 1 set the theme to dark and tab 2 switched to dark. With tab 2 on
    the Ballarat 113 km plan and Big active, tab 1 made Small active: tab 2 opened "One
    tank is not enough"; after "Not now" the plan showed 2020 Test Small and the warning;
    switching back to Big in tab 1 showed the full-tank note and no popup. No new Node test
    (React state); 108 tests pass; contrast 46 pairs, 0 failing.
  - Follow-up test pass (`p` again, 18 Dec 2026): the group name shared by two tabs in one
    live drive. On the old build (cache `michi-shell-93960d341ccf`), tab A hosted Ballarat
    and tab B joined by the invite link (both named Driver). Tab B renamed to Alex in
    Group drive: `michi-group-name` became Alex and tab B's list showed Alex, but tab A's
    open Group drive sheet still showed "Driver" in "Your name" and its own member was
    "Driver You Host". Fixed in `MapScreen.tsx`: the `storage` listener also follows
    `michi-group-name` (exported as `NAME_KEY` from `client/src/data/group.ts`), so
    `myName` changes and the room stream reconnects with the new name; `GroupSheet.tsx`
    syncs the "Your name" draft when the name prop changes. Browser after (build
    `michi-shell-cdafe855ae59`): tab B renamed to Alex; tab A's open sheet input changed
    to "Alex" without reopening, its member list became "Alex You Host", "Alex", and tab
    B's list became "Alex Host", "Alex You"; storage was Alex. Tab A then renamed to
    Sam: tab B's open sheet input and list changed to "Sam" ("Sam Host", "Sam You") and
    storage was Sam. No new Node test (React state); 108 tests pass; contrast 46 pairs, 0
    failing.
  - Follow-up test pass (`d` again, 20 Dec 2026): Back from a pasted invite link. On the
    old build (cache `michi-shell-cdafe855ae59`), the host opened Ballarat and Invite
    friends (room code in the link), and a second tab pasted the link as a same-document
    hash change and joined (group chip 2). Then the second tab went Back: the address bar
    lost `#drive=`, but the invited Ballarat Drive plan stayed open with the chip 2 and
    the host still listed two live members in the room. Fixed in `MapScreen.tsx`: the
    invite effect now closes the drive (`closePlan`) when the hash no longer holds an
    invite and the open drive came from an invite (`invitedRef`). Browser after (build
    `michi-shell-8ed27d29e00c`): Back closed the plan (0 sheets, home screen, no invited
    note) and the host dropped to one member ("Driver You Host", chip 1); Forward
    reopened the invited Ballarat drive, rejoined (chip 2) and the host listed two members
    again. With two pasted invites (Ballarat A, then Geelong B), Back from B opened the
    invited Ballarat drive and joined its room (chip 1) while the Geelong host dropped
    from 2 to 1; the Close drive plan button still clears the hash and leaves the room.
    No new Node test (React state); 108 tests pass; contrast 46 pairs, 0 failing.
  - Follow-up test pass (host leaves and reopens the invite link, 20 Dec 2026): on the
    old build (cache `michi-shell-8ed27d29e00c`), the host opened Ballarat and Invite
    friends, a second tab joined by the link (host rows "Driver You Host", "Driver";
    guest rows "Driver Host", "Driver You"), then the host closed the Drive plan (left
    the live room; guest chip 1, "Driver You") and reopened the same link in the same
    tab: chip 2, rows "Driver", "Driver You" and on the guest "Driver You", "Driver" —
    no Host badge anywhere. Fixed in `relay/server.mjs`: the room remembers `hostId`; the
    same tab (client id) gets the host role back on rejoin, and a `role=host` claim is
    granted only when no host is in the room, becoming the remembered host (a claim
    while a host is present is ignored). `client/src/data/group.ts` adds
    `rememberHostedRoom`, `isHostedRoom` and `loadHostedRooms` (localStorage
    `michi-hosted-rooms.v1`, last 20 rooms); `MapScreen.tsx` remembers the room when
    Invite friends starts a group drive and asks for the host role when that browser
    reopens the link. Browser after (build `michi-shell-c08e91c940ac`): same-tab reopen
    showed "Driver You Host" on the host and "Driver Host" on the guest; a new tab of
    the same browser while the host was away took the Host badge (guest: "Driver You",
    "Driver Host"); when the room became empty and the same link made a fresh room, the
    host still showed "Driver You Host" (chip 1). Two new Node relay tests (110 tests
    pass); contrast 46 pairs, 0 failing. Limit: the Host badge is a display role, not a
    permission; another person's browser that opens the link stays a member.
  - Follow-up test pass (`t` again, 20 Dec 2026): an account change in one tab left other
    open tabs stale. On the old build (cache `michi-shell-c08e91c940ac`): after tab B
    signed out (Tess), tab A still showed "Account: Tess", the Account sheet with Tess
    and Sign out, and saving a new name from it failed with "not signed in". After tab B
    renamed the account to "Tess Two", tab A still showed "Account: Tess" and the sheet
    name "Tess" (while `michi-group-name` was "Tess Two"). A tab opened while signed out
    stayed on "Create account" after another tab signed in. Fixed in
    `client/src/data/account.ts` (`ACCOUNT_SYNC_KEY`, `announceAccountChange`,
    `checkMe`) and `MapScreen.tsx`: account changes (register, sign-in, sign-out,
    rename, group-sheet rename, OAuth return) wrote `michi-account-sync` and other tabs
    re-read `/api/auth/me`. Verified on build `michi-shell-ad73346cc2b5`. Fresh-eyes
    review (20 Dec 2026): the re-read told a signed-out reply from a network error by
    the relay's error text ("not signed in"); it was cut. `michi-account-sync` now
    holds the shared account itself (`shareAccountChange` writes `{"user": ...}` or
    `{"user": null}`; `readSharedAccount` returns `null` for a sign-out and `undefined`
    for a value that is not ours), so there is no second request and a network error
    cannot sign another tab out. `AccountSheet.tsx` now also follows a rename made in
    another tab in its "Name in group drives" field without clearing "Name saved." in
    the tab that saved. New Node test for the shared value. Browser after (build
    `michi-shell-c0956dfed453`): tab A's Account sheet open signed out; tab B signed in
    as Tess Four and tab A changed live to "Account: Tess Four" (head and name field);
    tab B renamed to Tess Five and tab A's open sheet showed "Tess Five" in the header
    and the field while tab B kept "Name saved."; tab B signed out and tab A's sheet
    switched to the signed-out form with `{"user":null}`. 111 tests pass; contrast 46
    pairs, 0 failing.
  - Account sync for the garage, Home and Work (20 Dec 2026): a signed-in account now keeps its
    garage and saved places on the relay, so a new phone or a cleared browser gets them back.
    `relay/auth.mjs` adds signed-in `GET /api/auth/sync` and `PUT /api/auth/sync` (one or both
    sections `{ garage?, places? }`); `relay/sync.mjs` validates the shapes (up to 50 cars, real
    Destination fields, body cap 64 KB, whole request refused on any bad section). The copy is
    stored on the account in `accounts.json` and survives a relay restart; another account sees
    its own copy. `client/src/data/sync.ts` holds the merge plan: first sign-in on a browser with
    local-only data merges cars by id and fills missing Home/Work (the account's place wins),
    local ownership is tracked in `michi-sync-owner`, offline changes in `michi-sync-dirty`,
    and data left by another account is replaced with the new account's copy rather than
    uploaded. `client/src/data/account.ts` adds `fetchAccountSync`/`pushAccountSync`;
    `MapScreen.tsx` syncs on sign-in and reconnect, queues sends in order, retries after 10 s,
    and marks the garage/places dirty after local edits; the Garage footnote and Account sheet
    say the data is synced. Seven new Node tests in `client/tests/sync.test.ts` and one relay
    test in `client/tests/account.test.ts` (119 tests pass, 0 fail). Browser after (build
    `michi-shell-daa81d5b568e`, 390 x 844): fresh browser with local Home (Ballarat), Work
    (Geelong) and car Daily registered as Sync One and uploaded all three to `/api/auth/sync`
    (owner set, dirty cleared); clearing `localStorage`/`sessionStorage` and reloading restored
    both places and the car; adding car Ute while signed in reached the server; sign out,
    clear storage and sign in on the same account restored Daily and Ute plus Home and Work;
    registering a second account on the same browser left its server copy null and the local
    chips "Add Home"/"Add Work" (no data leak), and signing back in as Sync One restored its
    two cars and both places; one car added while offline stayed in `localStorage` with
    `michi-sync-dirty` garage true and reached the server when the connection returned. Limit:
    another already-open device gets changes on its next load, sign-in or reconnect, not live;
    garage conflicts merge cars but account vs local active car follows the account on first
    sign-in; no two physical devices were used.
  - Follow-up test pass (`z` again, 20 Dec 2026): a 51st car was added in Garage, saved in
    `localStorage`, then account sync refused it. On the old build (cache
    `michi-shell-daa81d5b568e`), with 50 cars on account Limit Test and car "Overflow" added as
    the 51st: local garage had 51 cars, `PUT /api/auth/sync` returned 400, no message appeared,
    `michi-sync-dirty` garage stayed true and the server kept 50 cars; every later garage
    change would fail the same way until a car was removed. Fixed in `client/src/data/garage.ts`
    (`MAX_GARAGE_CARS = 50`, `garageIsFull`) and `GarageSheet.tsx` (a full-garage note in the
    list and an error from Add to garage using the same limit); `client/tests/sync.test.ts`
    checks that `MAX_GARAGE_CARS === MAX_SYNC_CARS` and the 49/50/51 boundary. Browser after
    (build `michi-shell-a57ba9104fa3`): the existing 51-car local copy showed the full note;
    removing Overflow left 50 cars and synced (PUT 200, dirty false, server 50); at 50 cars
    trying to add Corolla "Extra" showed "Your garage is full (limit 50 cars). Remove a car
    before adding another.", stayed at 50 cars with no PUT and server 50; removing one car to 49
    synced, then adding Hilux "Fiftieth" back to 50 synced with the server. Also checked with no
    problem in this pass: pasting an invite link while Account or Garage is open opened the
    invited drive with Close drive plan focused; an OAuth-style return
    (`?michi_auth=ok#drive=...`) opened Account with "Signed in as Sync One." and closing it
    showed the invited Ballarat plan (group chip 1); signing in while in an invited room joined
    as Guest changed the member name to Sync One; tank values 4.9, 400.1 and empty showed the
    tank error, and 1e2 was accepted as 100 L. 120 tests pass; contrast 46 pairs, 0 failing.
  - Account sync race, retry loop and fresh-eyes review (20 Dec 2026): on the build before this
    fix, signing in as Race A while Race B's local copy was present and the `GET /api/auth/sync`
    reply was held back showed Race B's LocalB in Garage under Race A; pressing Remove sent a
    PUT while A's copy was still loading. `MapScreen.tsx` now gates Garage and Home/Work: no
    local edit is saved as dirty, sent, or shown as synced data until the account's copy loads
    (`syncCopyPending`, `syncLoadedRef`/`syncLoadedId`); during the initial online session check
    the chips and Garage say "Checking your account…". Pulls and pushes are serialized: a pull
    lets edits already sent finish first, waits for an edit made during the pull, queues both
    plan pushes before yielding, and aborts/ignores old work through an account epoch. The
    waiting list is released when a pull ends. `account.ts` keeps the HTTP status and marks only
    network errors, 408, 425, 429 and 5xx as retryable; 401/403 stop the timer, sign the browser
    out and show "Your session ended. Sign in again to sync your garage and saved places." in
    Account. A rejected 400 or bad reply stops retrying and shows a load error instead of an
    endless spinner. A merged garage over 50 cars stays local and dirty with "Your garage has
    N cars, over the 50-car limit…" until trimmed to 50 (`garageOverLimit`). Slow `/api/auth/me`
    replies and slow rename replies cannot replace or rename a newer account, and the initial
    session check locks local edits so a reload cannot dirty a stale copy. Three new Node tests
    (123 tests pass, 0 fail): retryable statuses and reply flags, pending account copy helper,
    over-limit helper and 30+30 merge. Browser after (build `michi-shell-bb0fa9fc3e67`, local
    relay routed to the built app): slow sign-in as A over B local showed only loading text,
    sent no PUT, kept A's server copy and loaded RemoteA/Home; slow `/api/auth/me` for A
    arriving after signing in B was ignored (B stayed, A's server copy intact); reload with
    local StaleA and a slow `/api/auth/me` showed "Checking your account…", no Garage rows or
    inputs, kept StaleA locally while checking, then applied RemoteA/Home without a PUT; slow
    sign-in B with remote RemoteB added elsewhere kept both cars; a held refresh pull let a new
    car DuringPull stay local (dirty) and pushed it after the pull (local and server both 3
    cars); GET and PUT 401 each sent one request, signed out with local data kept, and showed
    the session notice; 30 server + 30 local cars merged to 60 with an over-limit note, no PUT
    until trimmed to 50 (then one PUT 200, server 50, dirty false); a 400 on first sync load
    showed the load error and sent only one GET over 11 s. Fresh-eyes review also confirmed the
    remaining limit: when the same account has a dirty garage, the local garage replaces the
    account's garage (last write wins), so a car added on another device can be lost.
  - Same-account dirty garage merge and sync refactor (20 Dec 2026): a same-account dirty
    garage now uses a three-way merge (`mergeGarageChanges` in `sync.ts`) against the last
    synced account copy, stored in `michi-sync-garage-base` and saved after each pull and each
    successful garage push. Local removals apply, local additions and edits stay, cars added
    on another device stay, and the active car follows a local switch when present. Without a
    base (older data), every car from both sides is kept. `planSync` uses this for dirty
    garages; dirty Home/Work still replaces the saved places. Sync coordination moved from
    `MapScreen.tsx` to `client/src/data/syncEngine.ts` (`SyncEngine`) with injected storage,
    API, timers and callbacks; the screen keeps account and notice state plus wiring. Direct
    Node tests (`client/tests/syncEngine.test.ts`, 9 tests) cover the pending copy gate, old
    sign-in load and send ignored after an account switch, pull waits for send, edit during a
    held pull kept, a second pull runs once after the first, send order and dirty clearing,
    10 s retry after temporary load/push failures, 400 load error and 401/403/400 push no retry,
    account change and offline cancel a retry, and an over-limit garage not sent.
    `sync.test.ts` adds the same-account garage conflict test and base storage test. 133 Node
    tests pass, 0 fail. Browser after (build `michi-shell-0077c65bbdaa`): Race A baseline
    BaseA+RemoveA loaded; offline RemoveA was removed locally (dirty true, 0 PUT); another
    device added RemoteAdd through the relay API; reconnect sent one GET 200 and one PUT 200
    with BaseA+RemoteAdd, Garage, local base and server ended BaseA+RemoteAdd, dirty false.
    Rechecked after the refactor: slow sign-in as A over B's local copy showed loading only
    (0 rows/inputs, 1 GET, no PUT), then loaded BaseA+RemoteAdd with B's server still LocalB;
    GET 401 sent one request over 11 s, signed out and showed the session notice; GET 400 sent
    one request over 11 s and showed the load error. Two physical devices were not used; the
    second device was a direct relay PUT. A dirty Home/Work still replaces the account places.
  - Extra test pass (20 Dec 2026, user command `i`): dirty Home/Work conflict. Repro on build
    `michi-shell-0077c65bbdaa`: Race A loaded Home Ballarat; offline Add Work picked Geelong
    (`michi-sync-dirty` places true, 0 PUT); a direct relay PUT set Home Bendigo from a second
    device; reconnect sent GET 200 then PUT 200 with Ballarat/Geelong, deleting Bendigo on the
    server. `sync.ts` now stores the last synced places in `michi-sync-places-base` and merges a
    dirty places section per slot (`mergePlacesChanges`): local changes stay, an unchanged slot
    takes the account's place, both changing one slot keeps the local value, and a local
    removal applies when the account slot did not change. Without a base, the account's place
    wins when both have one. `parsePlacesValue` validates the stored base. `SyncEngine` saves
    the places base after each pull and successful places push, and clears dirty places when
    the merged copy equals the account copy. New test in `sync.test.ts` (134 Node tests pass,
    0 fail): dirty Work keeps remote Home, remote slot additions/removals, local removal,
    same-slot local win, no-base fallback and places base storage. Browser after (build
    `michi-shell-849b6aefd3c4`): same steps ended with local, base and server Home Bendigo and
    Work Geelong, one GET 200 and one PUT 200, dirty places false, chips Home and Work.
  - Extra test pass (20 Dec 2026, user command `d` again): an online edit from an older copy.
    Repro on build `michi-shell-849b6aefd3c4` (old relay): Race A's browser loaded RemoteA
    (base RemoteA); a second device added RemoteAdd through the relay API; the browser was
    still online and had not pulled, opened Garage (one row RemoteA) and pressed Remove. One
    PUT 200 sent an empty garage and the server's RemoteAdd was deleted. Cause: same-account
    dirty sections merged against the base only on a pull; an online edit sent the whole
    section straight to the relay, which replaced the stored section without checking for a
    newer write. Fixed: `relay/auth.mjs` keeps a revision with each account's sync copy
    (`rev`, persisted; older stored copies start at 0) and returns it on GET and PUT; `PUT`
    accepts optional `rev` in the body (`relay/sync.mjs` validates it), returns 409 with the
    current `rev` and leaves the copy alone when it differs, and still accepts a write without
    `rev` (older client) while moving the revision on. `account.ts` reads `rev` and
    `pushAccountSync(patch, rev)` sends it; `sync.ts` stores it in `michi-sync-rev`
    (`loadSyncRev`/`saveSyncRev`, cleared when a relay sends none). `SyncEngine` sends the
    saved revision with each push; on 409 it keeps the section dirty and runs a pull, merge
    and push, at most two immediate times, then waits for the 10 s retry timer; account change
    or dispose resets the conflict count. New tests (139 Node tests pass, 0 fail): stale online
    garage and places sends conflict, pull the other device's change, merge and retry;
    repeated conflicts back off to the timer; relay refuses an old revision, keeps the newer
    copy, accepts a legacy write without `rev` and refuses a bad `rev`; client revision wire
    parsing; revision storage. Browser after (build `michi-shell-54dbee00ac0e`): baseline
    RemoteA, Home Ballarat, work null loaded at revision 8; a direct PUT with rev 8 added
    RemoteAdd (revision 9); Remove sent PUT 409 rev=8 [garage], then GET 200, then PUT 200
    rev=9 [garage]; Garage, local base and server ended with RemoteAdd (Active), dirty false,
    revision 10. Places: loaded at revision 5 (Home Ballarat); a direct PUT with rev 5 set Home
    Bendigo (revision 6); Add Work Geelong sent PUT 409 rev=5 [places], GET 200, PUT 200 rev=6
    [places]; local places, places base and server ended Home Bendigo and Work Geelong, dirty
    false, revision 7. Limit: two physical devices were not used (second device was a direct
    relay PUT); against a relay without revisions, pushes carry none and concurrent online
    writes are still last-write-wins.
  - Extra test pass (20 Dec 2026, user command `s` again): two untried account-sync edge
    cases, with no app bug found and no app code changed. Browser on build
    `michi-shell-54dbee00ac0e` (390 x 844, relay on port 3000; service worker installed through
    the request proxy so the saved copy had 24 files; offline simulated by failing relay
    requests):
    1. Offline reload while signed in. Race A loaded RemoteA, Home Ballarat, work null at
    revision 14 (`Account: Race A`, controller on). The tab went offline and reloaded from
    the saved copy: Offline note shown, Account label `Account`, chips Home and Add Work and
    RemoteA restored; Garage footnote said "saved in this browser only". Adding Corolla Cross
    "OfflineCar" (50 L) saved two cars, `michi-sync-dirty` garage true, revision still 14, no
    PUT. A direct relay PUT with rev 14 added RemoteAdd (revision 15). On reconnect the app
    sent GET config 200, GET me 200, GET sync 200 and PUT sync 200 rev=15 [garage]. Garage,
    local base and server ended with RemoteA, RemoteAdd and OfflineCar (active RemoteA), dirty
    false, revision 16; the account label returned to `Account: Race A` and the footnote to
    "synced to your account".
    2. Signed-out edit then sign-in to the same account. Fresh baseline RemoteA at revision
    17 loaded. Sign out through Account: local garage stayed RemoteA, owner stayed Race A.
    Removing RemoteA while signed out left an empty garage, dirty garage true, revision 17,
    0 PUT. A direct PUT with rev 17 added RemoteAdd (revision 18). Signing in through the
    Account sheet (Sign in tab) sent POST login 200, GET sync 200 and PUT sync 200 rev=18
    [garage]; local garage, base and server ended with RemoteAdd (active RemoteAdd), dirty
    false, revision 19.
    Two new direct tests in `client/tests/syncEngine.test.ts` cover both paths: two dirty
    sections push in order and the second uses the revision from the first push reply (revs 4
    then 5); an edit made while signed out stays dirty and merges when the same account signs
    back in. 141 Node tests pass, 0 fail. Observed, not changed: after an offline reload the
    signed-in account is not checked until the connection returns, so the sheet footnote says
    "saved in this browser only" in that time. Limit: the offline reload and the second
    device were simulated in one browser profile with request routing and a direct relay PUT.
  - Extra test pass (20 Dec 2026, user command `z` again, past departures): a public transport
    plan could leave in the past. Reproduced on build `michi-shell-54dbee00ac0e` at 20:22
    Melbourne time, Sunday 20 Dec 2026, Ballarat with Public transport (leaves now at 20:22,
    arrive 22:11): pressing "15 minutes earlier" set 20:07 and replanned "Leaves at 20:07 on
    Sun 20 Dec 2026" with a train boarding at 20:13, arrive 22:03. Typing 08:00 the same day
    planned "Leaves at 08:00 on Sun 20 Dec 2026" (arrive 10:31) and typing 19/12/2026 with
    08:00 planned "Leaves at 08:00 on Sat 19 Dec 2026" (arrive 10:27); neither showed a hint
    or invalid mark. Cause: `LeavePicker` accepted any real calendar date and time, the
    15-minute buttons stepped back below the current minute, and `MapScreen` planned with
    `melbourneTimeOn` without comparing with the clock. Fixed: `client/src/data/transit.ts`
    adds `isPastDeparture(when, now = melbourneTime())`; `TravelControls.tsx` blocks earlier
    steps into the past, marks a typed past date or time today invalid with "Choose a date and
    time from now on." (keeps the last plan and resets on blur), starts a date change to today
    from the current minute when the picked clock time has already gone, and disables calendar
    days before today (`.leave-picker__day:disabled` in `app.css`). One new Node test (142
    tests pass, 0 fail). Browser after (build `michi-shell-98eab850292d`, 20:26-20:27
    Melbourne time): leave-now showed minus disabled; plus 15 gave 20:41, minus 15 returned to
    20:26 with minus disabled again; typed 08:00 showed the hint and invalid time, kept
    "Leaves at 20:26 on Sun 20 Dec 2026", and blur reset the field to 20:26; typed 19/12/2026
    showed the hint and invalid date, kept the plan, and blur reset it to 20/12/2026; tomorrow
    (21/12/2026) at 08:00 planned "Leaves at 08:00 on Mon 21 Dec 2026" with minus enabled;
    typing date 20/12/2026 then clamped the time to 20:26; the calendar disabled Sat 19 Dec
    2026, left Sun 20 Dec and Mon 21 Dec enabled, and picking today set 20:27 and replanned.
    Limit: a plan already open stays as planned as the clock moves on (same as "leaves now");
    press Now or pick a new time to replan.
  - Extra test pass (20 Dec 2026, user command `a`, back roads across plans): "Prefer back
    roads" stayed on after closing a drive plan. Reproduced on build `michi-shell-98eab850292d`:
    Ballarat (113 km, 102 km of freeway) with the switch on (167 km, 2.4 km of freeway), Close,
    then Geelong opened at 102 km / about 1 h 19 min with "No freeways on this route." and the
    switch still on (normal 73.4 km / about 50 min, 59.9 km of freeway); Bendigo opened at
    160 km with the switch still on. Cause: `closePlan` reset the activity to Car, the
    departure time and the stops, but not `avoidBack`. Fixed in `client/src/screens/MapScreen.tsx`:
    `closePlan` now calls `setAvoidBack(false)`. No new Node test (handler in a React screen;
    142 tests pass). Browser after (build `michi-shell-a05cb279c97f`): Ballarat 113 km with the
    switch off; on 167 km and 2.4 km of freeway; Close gave 0 sheets and "Where to?"; Geelong
    73.4 km / about 50 min with 59.9 km of freeway and the switch off; switch on gave 102 km /
    about 1 h 19 min and no freeways; Bendigo 152 km / about 1 h 34 min with 118 km of freeway
    and the switch off. A back-roads Geelong invite link (129 characters) opened cold at
    102 km with the switch on; closing it (0 sheets, empty hash, "Where to?") and planning
    Ballarat gave 113 km with the switch off. Observed, not changed: a new destination chosen
    from the search bar while a plan stays open keeps the travel mode and switch (both
    visible on the sheet).
  - Extra test pass (20 Dec 2026, user command `d` again, address invite links): an address in
    a long-named suburb lost the last digit of its postcode in an invite link. Reproduced on
    build `michi-shell-a05cb279c97f`: searching "1337 Burwood Highway Upper Ferntree Gully"
    showed "1337 Burwood Highway | Address · Upper Ferntree Gully 3156"; picking it gave
    37.4 km / about 28 min and the caption "Address, Upper Ferntree Gully 3156 · 31.8 km from
    you"; Invite made a link with klass "Upper Ferntree Gully 315", and opened cold the sheet
    said "Address, Upper Ferntree Gully 315 · 31.8 km from you". A stop at "6 Main Street"
    (Bridgewater on Loddon 3516) was encoded as "Bridgewater on Loddon 35". Cause:
    `client/src/data/invite.ts` cut klass (the sheet's heading text) to 24 characters; the two
    longest address locality + postcode strings in the fixture are "Upper Ferntree Gully
    3156" (25) and "Bridgewater on Loddon 3516" (26). Fixed: `MAX_KLASS = 40` in `invite.ts`
    (destination and stop encoding, decode checks) and `INVITE_KLASS_MAX = 40` in
    `relay/server.mjs` invite link validation for notifications. New Node test: a long-locality
    address round-trips as destination and as a stop; the reject test now uses a 41-character
    klass; the relay push test sends a notification with the 26-character address link (143
    tests pass, 0 fail). Browser after (build `michi-shell-49ecc4c574ce`): the link carried
    "Upper Ferntree Gully 3156" and stop "Bridgewater on Loddon 3516"; cold open showed
    "Address, Upper Ferntree Gully 3156 · 31.8 km from you", stop "6 Main Street", 397 km /
    about 4 h 4 min; the old truncated v3 link still opened (37.4 km). The relay was restarted
    with the new code. Also checked on build `michi-shell-a05cb279c97f`: address search, an
    address as a stop, Add Home with an address (saved full klass "Upper Ferntree Gully
    3156", chip "Home"), and a Public transport plan to the address (about 1 h 29 min, arrive
    22:58). Observed, not changed: the stops list shows an address stop as "6 Main Street"
    only, without the suburb and postcode.
  - Extra test pass (20 Dec 2026, user command `x`, Garage and account form): Garage was
    tested through the UI for the first time (add cars online and offline, tank 5–400 L
    validation, the first-car fuel popup, switching and removing cars, offline reload with
    the cached Garage), and theme Auto was followed live as the device colour scheme changed:
    all correct. The account form had a real bug. In Account → Create account, after a submit
    with an empty name showed "Enter your name.", filling name "Alice", email "not-an-email",
    password "12345678" and pressing "Create account" (real mouse click) changed nothing: the
    old error stayed and the email field showed the browser's own message "Please include an
    '@' in the email address…". Cause: `client/src/screens/AccountSheet.tsx` had no
    `noValidate`, so the browser's native validation of `<input type="email">` blocked the
    submit before the app's `validEmail` check ran (the Invite sheet's notification form
    already had `noValidate`). Fixed: added `noValidate` to the account form. New Node test:
    every form with an email field in `AccountSheet.tsx` and `InviteSheet.tsx` sets
    `noValidate` (144 tests pass, 0 fail). Browser after (build
    `michi-shell-df0f94637782`): "not-an-email" showed "Enter a valid email address." on a real
    click, then "alice@example", short password, duplicate email, "Enter your password.",
    wrong password and sign-in with " RACE7269A@Example.com " all showed their messages and
    signed in as Race A. Signed out and cleared storage at the end.
  - Extra test pass (20 Dec 2026, user command `n`, map controls and fuel popup): map
    controls worked (compass needle and "Reset map to north" after keyboard and right-drag
    rotation, reset, "Recentre the map" after a drag, zoom keys and buttons, scale bar
    200 m / 50 m / 10 m and clamped at both zoom ends, no errors). The fuel popup had a real
    bug. With a 5 L car and a 113 km Ballarat plan, "Plan the stops" closed the popup and
    showed the stop (2.6 L for $4.84, "Fuel bought on the way: $4.84."); after a brief
    offline → online change the "One tank is not enough" popup came back over the drive
    sheet and took focus to "Plan the stops" (same after "Not now"). Cause: on reconnect the
    account check sets `syncPending`, which hides the active car for a moment, so `alertKey`
    went null; the alert effect cleared `alertedKeyRef` on null and opened the popup again
    when the key returned. Fixed: `fuelAlertToOpen(alertedKey, alertKey)` in
    `client/src/data/fuel.ts` keeps the remembered key when the key is null for a moment;
    `MapScreen.tsx` uses it. Plan, activity, back-road, stop-list and car changes still
    reset the key where they happen. New Node test (145 tests pass, 0 fail). Browser after
    (build `michi-shell-34525d1d855f`, asset `index-DjlbUZhz.js`): accepting the popup and
    then offline → online kept it closed with the stops shown and focus not taken; "Not now"
    then offline → online kept it closed; a new Ballarat plan and a back-roads toggle opened
    it again (167 km route). Storage cleared at the end.
  - Extra test pass (22 Dec 2026, user command `c`, departure picker and render loop): the
    public transport departure picker was tested in the browser (typed dates and times,
    invalid and past values, the 15-minute buttons, Now, the calendar popup, Saturday and
    Sunday timetables, a time with no service left, a date outside the timetable window):
    all correct. Measuring the page showed a serious bug: with any drive plan open the app
    re-rendered without end (about 1,000 ms of main-thread task time per second, about
    1,260 `melbourneTime()` calls per second, against 1 ms per second on the home screen).
    Cause: outside a group drive `useGroup` returned a new empty `members` and `requests`
    array on every render, so the `groupStops` memo and the map `overlay` memo rebuilt every
    render; the map effect refreshed its labels and set state, which re-rendered the screen
    and looped. Fixed: shared empty lists (`NO_MEMBERS`, `NO_REQUESTS`) in
    `client/src/useGroup.ts`. The loop had also hidden a second flaw: after the fix an idle
    departure picker keeps the clock from its last render, and its handlers still compared
    against that old clock, so a press or a typed time could land in the past. Fixed:
    `departureOnDate` and `stepDeparture` in `client/src/data/transit.ts` check the live
    clock; `LeavePicker` in `TravelControls.tsx` uses them. New Node tests: the same empty
    lists between renders, plus the two helpers (148 tests pass, 0 fail). Browser after
    (build `michi-shell-a52ea6ba73b5`, asset `index-CIcH9lXA.js`): home 4 ms/s task, car plan
    settled 2 ms/s and PT plan 4 ms/s with 0 script and 0 picker renders while idle; a live
    clock jump of 30 minutes followed by "+15 minutes later" set the live time + 15 minutes
    (not a past time); typed 09:00 today was refused with the hint and reset on blur; the
    calendar, typed dates, Now and the buttons all still worked; "Copy link" copied the
    129-character invite link. Storage cleared at the end.
  - Extra test pass (22 Dec 2026, user command `i`, account, invite notifications and public
    transport stops): the browser checks covered the search result states (one letter,
    spaces, a 300-character query, HTML-like text, Enter and Escape), the signed-in Account
    sheet (name saved with Enter and with the button, empty and unchanged names disabled,
    offline locks on name and sign out, sign out), the Invite notification form error
    messages (bad email, unknown email, own email, an account with notifications off) and
    public transport plans with ordered stops (Geelong added, Omeo with no service on the
    no-route sheet, the departure picker still stepping there, stop removal, 9 stops,
    41 legs): all correct. No app bug found and no app file changed: 148 Node tests, build
    `michi-shell-a52ea6ba73b5` and the contrast gate are unchanged. A direct Node run of
    `planTransitVia` matched the browser plan after a stop was removed (the same 20 h 22 min
    arrival was the timetable, not a stale plan). The notification success message was not
    checked in the browser because no test account has a push subscription. Account Race A
    was renamed and renamed back; storage cleared at the end.
  - Extra test pass (22 Dec 2026, user command `s`, invite link variants and transport leg
    errors): crafted invite links were opened on the built app (v1 street without a class,
    back roads, Walk with a room, 20 stops with "Add stop" disabled, and Public transport
    with stops). The Public transport link with stops Geelong and Bendigo showed a wording
    bug: when the last leg (the last stop to the destination) has no service, the error said
    "Could not plan the stop at Ballarat." and called the destination a stop (bug 52). Fixed
    in `planTransitVia` (`client/src/data/transit.ts`): the last leg now says "Could not
    plan the trip from Bendigo to Ballarat."; first and middle legs keep the stop wording.
    The existing `stress.test.ts` transit test gained an assertion for it (148 tests pass,
    0 fail). Browser after (build `michi-shell-b881ceba35b1`, asset `index-BJIWR-Bb.js`):
    the same link showed the new message and the Omeo links kept "Could not plan the stop at
    Omeo."; storage and caches cleared at the end. Live group drives could not be re-tested:
    the current preview host returns 401 to direct requests and the local relay proxy
    buffers responses, so the relay's event stream does not open in the cloud browser.
  - Extra test pass (22 Dec 2026, user command `i`, saved data, dev states and Garage
    inputs): the browser checks covered the `?state=denied|loading|empty|offline|bogus` dev
    screens (no page errors; offline planned Ballarat at 113 km), corrupted `michi.*`
    localStorage and sessionStorage values (clean home, new client id, no errors), a 51-car
    over-limit garage (51 rows, "over the 50-car limit. Remove at least 1 car.", active car
    badge), Garage search messages and the tank field. Two bugs found and fixed: bug 53
    (Garage search said "No car called “a-”" for two characters that fold to fewer than
    two letters; `isCarSearch` in `client/src/data/cars.ts` now decides, used by
    `GarageSheet.tsx`) and bug 54 (distances 945–949 m read "950 m" while 950–954 m read
    "0.9 km"; `formatDistance` in `client/src/data/geo.ts` now shows metres up to 990 m
    and km from 995 m). New Node assertions in `cars.test.ts` and `map.test.ts` (149 tests
    pass, 0 fail). Browser after (build `michi-shell-c710e245729a`, asset
    `index-C2eQYTJk.js`): "a-", "e-", "!!" and "🚗🚗" show "Type at least two letters
    to search 14,246 cars.", "zzzz" and "toyota" unchanged, adding a 2026 Toyota C-HR
    with a 5 L tank works ("about 125 km on a full tank"). The 945–999 m range was checked
    by the Node test only. Observed, not changed: the tank field accepts `1e2` (100 L) and
    Chromium drops a typed comma so `55,5` becomes `555` (refused as over 400). Storage
    and caches cleared at the end.
  - Extra test pass (22 Dec 2026, user command `j`, destination search short queries and
    short drives): on the built app the search queries "!!", "a-", "e-", "1-", "--" and
    "🚗🚗" fold to fewer than two letters, so the search never runs, but the results panel
    said "No match — Nothing called “a-” in this map" (bug 55, the same fault as bug 53 in
    the Garage search). Fixed: new `isDestinationSearch(query)` in
    `client/src/data/streets.ts` is used by `rankDestinations` and by `SearchResults.tsx`;
    these queries now show "Type two letters — Keep typing — Search needs at least two
    letters.", one character still shows no panel and "zzzz" still shows "Nothing
    called". New assertions in `cars.test.ts` (149 tests pass, 0 fail). Browser after
    (build `michi-shell-9f3036334dec`, asset `index-DtlEesIm.js`): the new panel showed for
    those queries, also in Add stop mode; "flinders" gave 80 m and 340 m results, "Spring
    Street" 970 m and "Fawkner Street" 1.0 km, so the 945–999 m range from bug 54 is now
    seen in a live screen. Short drives: Flinders Lane "80 m from you", 90 m / about
    1 min; Spring Street 970 m from you, 1.3 km / about 2 min, 40 km/h; with a 2026 Toyota
    C-HR (50 L tank) it showed "Fuel this drive uses 0.1 L … arriving with about 49.9 L"
    and cheapest Unleaded 91 188.7 c/L; adding Flinders Lane as a stop gave 1.4 km / about
    2 min; 360 x 740 overflow 0 px. Observed, not changed: "zzzz " (with a trailing space)
    is quoted as typed in "Nothing called “zzzz ” in this map". Storage and caches cleared
    at the end.
  - Extra test pass (22 Dec 2026, user command `k`, long destination names in invite
    links): a crafted invite link can carry a destination name of up to 80 characters.
    With 80 letters and no spaces the drive sheet title, the fuel popup, the Invite sheet
    line and the no-route sheet did not wrap the name (bug 56): the title span measured
    1,593 px in a 390 px sheet, the fuel dialog had 765 px of sideways scroll, and at
    360 px the Invite line measured 1,190 px and the no-route body scrolled 376 px
    sideways. Fixed in CSS only: `overflow-wrap: anywhere` on `.t-title` in
    `client/src/styles/tokens.css` and on `.dialog`, `.invite-to` and `.fuel-warn` in
    `client/src/styles/app.css`. Browser after (build `michi-shell-4dab5d810355`, CSS
    `index-DxYhmleQ.css`, JS `index-6wcHB2-E.js`, 360 x 740): the 80-letter title wrapped
    in a 248 px column (7 lines), all sideways scroll 0 px, the no-route heading wrapped
    in 276 px; a 73-character name with spaces wrapped (title 4 lines, Invite line 2
    lines) and "Ballarat" stayed on one line. No Node test (layout); 46 contrast pairs,
    0 failing AA. An 81-character name link is ignored by `decodeInvite` (open invited
    drive closes and the hash clears, as designed). Storage and caches cleared at the
    end.
  - Extra test pass (22 Dec 2026, user command `'`, walk-only public transport and drive
    notifications): a short Public transport trip (Collins Street, 360 m from you) gave
    the walk-only plan: "about 5 min / arrive 19:20", "Walking is quicker than waiting
    for a train, tram, bus or coach for this short trip…", one leg "Walk 440 m to Collins
    Street / 19:15–19:20", Walking 440 m, On board 0 m, no page errors. The drive
    notifications flow was tested end to end in the cloud browser (build
    `michi-shell-4dab5d810355`): signed in as Race A, "Turn on notifications" with
    browser permission granted made `GET /api/push/key` 200 and `POST /api/push/subscribe`
    200, the button changed to "Turn off notifications" with "Drive notifications are on
    for this account…", and `push.json` gained one subscription for Race A. Host Race B
    (Ballarat) and host Race C (Geelong) each sent a notification to Race A in a separate
    browser context: `POST /api/invites/notify` 200 and the form showed "Notification
    sent." with the email field cleared. "Turn off notifications" made
    `POST /api/push/unsubscribe` 200, showed "Drive notifications are off on this
    device." and removed the subscription from `push.json` and the browser; sign out
    worked. Observed: with permission `default` the headless browser never settles
    `Notification.requestPermission()` so the button stays "Please wait…" (real browsers
    show a prompt); the OS notification and the service worker's push event were not seen
    in the headless browser (the push service accepted both messages). No app bug found,
    no app file changed. Storage and caches cleared at the end.
  - Extra test pass (22 Dec 2026, user command `j`, dark theme and the theme on load):
    the dark theme applied its tokens (meta `#0E141B`, body `rgb(14, 20, 27)`, caption
    "Dark mode: night map and dark cards.") and the map repainted in place: home ground
    went from light `#F2EFE7` to dark `#0E141B`, and the open Ballarat drive drew the
    night route `#5AA2FF`, night motorway and night water, then back to the light
    colours with the same Drive plan sheet still open. Auto followed the device both
    ways with the right caption. Bug found and fixed (bug 57): with `michi.theme` =
    `dark`, the first paint after a reload showed the light background (no `data-theme`,
    body `rgb(242, 239, 231)`) until the React effect ran at 327 ms, about 42 ms after
    the first paint with a warm cache; a new inline script in `client/index.html` now
    sets `data-theme`, `color-scheme` and the `theme-color` meta before first paint
    (mirrors `theme.ts`). New Node test runs that script for six saved/device
    combinations; 150 tests pass. Browser on build `michi-shell-bf825f8a3b93`: with the
    app bundle delayed 1.5 s, saved Dark painted dark while the bundle loaded (0 light
    pixels, all 80 samples dark); saved Light with the device dark stayed light; saved
    Auto with the device dark was dark. Not checked: a physical phone or a cold cache.
    Storage and caches cleared at the end.
  - Extra test pass (22 Dec 2026, user command `'` again, address search and a walk-only
    trip with a chosen departure): "265 Union Street Brunswick West" showed 1 address
    result (Brunswick West 3055, 5.6 km); picked, the sheet read "Address, Brunswick West
    3055 · 5.6 km from you", 6.3 km, about 6 min. Adding "12 Collins Street" as a stop
    listed 7 addresses nearest first (Melbourne 3000 510 m, then Kew, Williamstown and so
    on) and gave 7.1 km, about 7 min. Adding the destination itself as a stop was accepted
    (2 stops, same 7.1 km, no error) - observed, not changed. "Collins Street 3000" gave
    the "No match" panel, "27-31 Melville Road" gave 1 result, "!!" gave "Keep typing". A
    walk-only Public transport trip to Collins Street (pick 22/12/2026 19:37) showed
    "about 5 min | arrive 19:42" and the walk caption; typed 27/12/2026 and 10:00, "+15"
    gave 10:15 / arrive 10:20, 23:58 gave "arrive 00:03" and "23:58–00:03", "Now"
    returned to 22/12/2026 19:37. Switching to Car and back kept the trip. "Share" was
    clicked in the Invite sheet: no message and no error (no OS share sheet seen). No app
    bug found, no app file changed. Storage and caches cleared at the end.
  - User request (22 Dec 2026, duplicate stops): the destination or a stop already in the
    list could be picked again in "Add stop" and added with a 0 m leg. Fixed (bug 58):
    new `samePlace`, `findOnDrive` and `alreadyOnDriveText` in `client/src/data/streets.ts`
    check the destination and stops by id or by points less than 1 m apart; `MapScreen`
    adds no stop, keeps the picker open and passes a short message to `SearchResults`
    ("Ballarat is already the destination." / "Geelong is already stop 1."), shown in the
    results panel with `role="status"`. New Node test in `addresses.test.ts` (151 tests
    pass, 0 fail); build `michi-shell-16b2f38c7beb` (CSS `index-fwEPDvEk.css`, JS
    `index-CdmOXDxk.js`); contrast 46 pairs, 0 failing AA. Browser: Ballarat 113 km,
    Geelong stop 1 160 km, picking Geelong again showed "Geelong is already stop 1." with
    1 stop and 160 km; picking Ballarat showed "Ballarat is already the destination.";
    Bendigo stop 2 378 km and again showed "Bendigo is already stop 2." with 2 stops and
    2 markers; typing cleared the message; Escape cancelled and reopened "Add stop" with
    no message; Warrnambool stop 3 723 km; message box x 16 width 400 at 432 px; no page
    errors. Storage and caches cleared at the end.
  - Extra test pass (22 Dec 2026, user command `;`, chosen departure with stops, 20 long
    stop names, back roads fuel stops, LPG failure and duplicate account email):
    public transport with a chosen departure kept it while editing stops. Ballarat
    Public transport left now at 20:26 (about 1 h 46 min, arrive 22:12); typing date
    24/12/2026 and time 09:15 gave "Leaves at 09:15 on Thu 24 Dec 2026", arrive 11:20,
    about 2 h 5 min; "+15" gave 09:30 and arrive 11:20. Adding Geelong as stop 1 (about
    4 h 18 min, arrive 13:48), switching to Car (160 km, 1 h 52 min) and back to Public
    transport kept leaves 09:30 on Thu 24 Dec 2026 and the stop; "+15" gave 09:45 with
    the stop; removing the stop kept 09:45 (about 2 h 3 min, arrive 11:48); adding Port
    Campbell showed the no-route sheet with the picker still 24/12/2026 09:45, and
    removing it restored the 09:45 plan; a new destination Geelong reset the departure to
    "Leaves now at 20:27" with the picker at 22/12/2026 20:27. Observed, not changed:
    the Geelong town stop walks 850 m from Geelong Station to the town point and 850 m
    back to the station between trains. A crafted invite link with 20 stops and
    80-character names (2,838 characters) at 360 x 740 gave 593 km / about 7 h 47 min,
    20 stop rows wrapped to 3 lines, 20 markers, Add stop disabled with the cap message,
    0 px sideways overflow and the footer stayed visible while the sheet body scrolled.
    Fuel with "Prefer back roads": a 5 L U91 car on Ballarat gave the popup (3 stations)
    and 113 km; back roads on gave 167 km / about 2 h 8 min, popup 6 stations, "Plan the
    stops" listed 6 stops (22.1–126 km, $24.01) with 6 markers; back roads off reopened
    the popup and listed the 3 direct stops ($14.80) with 3 markers. A 6 L LPG car (2012
    Test LPG Wagon seeded, and a 2014 Ford Falcon 11.7 L/100 km with a 6 L tank added
    through Garage) succeeded direct (LPG stops at 13.2, 56.7 and 77.9 km) and failed
    on back roads with "No station selling Liquefied Petroleum Gas with a published
    price is within reach of the fuel left (about 51 km), so Michi cannot plan fuel
    stops for this drive." in the popup (Close only) and in the drive sheet (no Show
    button, 0 stops, 0 markers). Creating an account with the existing email
    race7269a@example.com showed "An account with that email already exists. Sign in
    instead." (role alert), kept the fields, stayed signed out; the Sign in tab cleared
    the error and kept the email. Not checked: the service worker update path, because
    worker update fetches bypass the local proxy and the preview host answers them with
    401 (with a temporary bump of the built sw.js cache name, a page fetch of /sw.js gave
    the new file but registration.update() rejected with 401; the built sw.js was
    restored and rebuilt). No app bug found and no app file changed: 151 Node tests,
    build `michi-shell-16b2f38c7beb` and the contrast gate are unchanged. No page errors.
    Storage and caches cleared at the end.
  - Extra test pass (22 Dec 2026, user command `'` again, two-tab account sync and
    walk-only transit with stops): two tabs in one browser context shared the signed-in
    account without reloads. Page 1 created "Tab Tester" (`twotab7269@example.com`) with
    Home Carlton and a garage car saved locally; page 2, open before the sign-up, changed
    to "Account: Tab Tester" and the group name "Tab Tester"; the relay sync raced with
    two 409s and ended at rev 2 with Home Carlton and 1 car. Sign-out on page 2 made both
    tabs show "Account" and turned page 1's open signed-in Account sheet into the sign-in
    form; sign-in again on page 2 turned page 1's open Account sheet back to the signed-in
    view "Tab Tester" without a reload; sign-out on page 1 signed out page 2 as well.
    Home Carlton and the car stayed in both tabs; the saved group name stayed "Tab
    Tester" (observed, not changed). A walk-only Collins Street public transport trip
    with chosen departure 24/12/2026 09:15 kept the time and added ordered walk-only
    stops: Flinders Lane gave 2 walk legs ("about 7 min", arrive 09:22, Walking 550 m /
    On board 0 m, picker 09:15); Spring Street gave 3 walk legs ("about 25 min", arrive
    09:40, Walking 2.0 km); St Kilda changed the plan to tram, bus and train between
    walks ("about 1 h 32 min", arrive 10:47, "Leaves at 09:15 on Thu 24 Dec 2026",
    Walking 3.0 km / On board 13.8 km, picker 09:15), 0 px sideways overflow. Observed,
    not changed: each leg's rounded distance can add up to 10 m more than the rounded
    Walking total (legs 100 m + 460 m, total 550 m). No app bug found, no app file
    changed; 151 Node tests, build `michi-shell-16b2f38c7beb` and the contrast gate are
    unchanged from the `;` pass. No page errors. Storage and caches cleared at the end.
  - Extra test pass (22 Dec 2026, user command `'` again, short landscape screens): at
    568 x 320 a Ballarat public transport plan showed two layout bugs. The May 2027
    departure calendar (6 weeks) was 370 px tall from top 8 and ended at 378, 58 px below
    the 320 px viewport; the last row (31 May, top 325) could not be tapped, the popup had
    no scroll and the page did not scroll. The drive sheet was capped at 60% (192 px);
    head 100 + footer 66 + padding left a 12 px scroll window for the body. Fixes: bug 59
    (`overflow-y: auto` and max-height in `app.css`; the popup's scroll-close listener in
    `TravelControls.tsx` ignores scrolls inside the popup) and bug 60 (a
    `max-height: 480px` rule gives `.sheet--drive` `calc(100% - 80px)`). After the fix,
    151 Node tests pass, 0 fail; build cache `michi-shell-f2a1bbef87da` (CSS
    `index-Lk95AX_X.css`, JS `index-Ngqmo1sG.js`); contrast gate 46 pairs, 0 failing AA.
    Browser on the new build: at 568 x 320 the sheet was 240 px (body 60) and the May 2027
    calendar stayed at top 8, bottom 312 (max-height 304 px, scrollHeight 368,
    clientHeight 302); a wheel inside scrolled it to 66 while it stayed open, 31 May came
    to 259–307 and a click picked 31/05/2027 (caption "Leaves at 20:54 on Mon 31 May
    2027..." plus the timetable-window note); Escape and Enter returned focus to "Pick a
    date"; 3 Tabs from Fri 28 May reached Mon 31 May and scrolled it into view with the
    popup open. At 740 x 360 the sheet was 280 px (body 100) and the popup bottom was 352
    and scrolled 26 px to its last row. At 390 x 844 the sheet was unchanged (top 338,
    506 px, 60% cap, body 326) and the calendar was unchanged (top 249, bottom 571, no
    internal scroll); picking 24 Dec 2026 gave `24/12/2026` and "Leaves at 20:56 on Thu
    24 Dec 2026...", and a wheel outside an open calendar still closed it. A 568 x 320
    screenshot showed the scrolled calendar with the sheet behind it. No page errors;
    storage and caches cleared; clean home on `michi-shell-f2a1bbef87da` with the worker
    active and controlling.
  - Extra test pass (22 Dec 2026, user command `'` again, fuel stops with an ordered stop):
    Garage, 390 x 844, clean storage. Added "2015 Ford Falcon XR6 Sprint", Unleaded 91,
    12.8 L/100 km, 5 L tank (about 39.1 km on a full tank; first row in the Garage search
    for "falcon"). Ballarat (113 km, 14.5 L): the fuel popup said "One tank is not enough"
    and "Michi found 3 stations selling Unleaded 91 along the way..."; "Plan the stops"
    listed 3 fuel stops (Burk Kingsville 8.4 km along / 1976 m off route / 1.1 L $1.92;
    7-Eleven Melton South 43.9 km / 1357 m / 4.5 L $8.35; mobil ballan westbound 77.9 km
    / 69 m / 4.4 L $8.66) and "Fuel bought on the way: $18.94." With stop Geelong (160 km,
    about 1 h 52 min, 20.5 L) the popup returned with "Michi found 6 stations..." and the
    plan listed 6 stops along the 160 km route (Burk Kingsville 8.4 km; APCO Hoppers
    Crossing 26.1 km / 1491 m / 2.3 L $4.13; metro petroleum corio 62.9 km / 25 m / 4.7 L
    $8.55; METRO-AMPOL Bannockburn 93.0 km / 29 m / 3.9 L $7.06; Meredith Roadhouse
    119 km / 24 m / 3.3 L $6.06; APCO Main Rd - Ballarat 157 km / 28 m / 0.4 L $0.67),
    total $28.40, stop 1 Geelong kept. Removing Geelong reopened the direct popup and
    restored the same 3 stops and $18.94 (113 km, 0 stops). "Prefer back roads" with
    Geelong (189 km, about 2 h 22 min, 24.2 L) gave the popup with only "Close": "No
    station selling Unleaded 91 with a published price is within reach of the fuel left
    (about 39 km), so Michi cannot plan fuel stops for this drive."; the sheet showed the
    same warning and no "Show the fuel stop plan" button. A Node check showed the
    back-road route has a 51.3 km station gap (7-Eleven Wyndham Vale at 40.79 km, next BP
    Geelong Ring Road Southbound at 92.07 km), longer than the 39.1 km tank, so the
    failure is correct. Back roads off reopened the 160 km popup and restored the same 6
    stops. At 568 x 320 the sheet was 240 px (body 60) and the direct-route fuel popup
    was 280 px tall (top 20, bottom 300, scrollHeight 359, scrollTop 79 from initial
    focus), with both buttons at 234–282 and hit-testable after wheel scrolling; clicking
    "Plan the stops" closed it to the 3-stop plan with 0 px sideways overflow and a clear
    568 x 320 screenshot. Observed, not changed: summed displayed stop costs are 1 cent
    below the total (direct $18.93 vs $18.94; via Geelong $28.39 vs $28.40) because each
    cost is rounded for display. No app bug found and no app file changed; 151 Node tests,
    build `michi-shell-f2a1bbef87da` and the contrast gate are unchanged from the
    short-screen pass and were not rerun. No page errors. Storage and caches cleared.
  - Extra test pass (22 Dec 2026, user command `'` again, apostrophes in search): found bug
    61. Names with an apostrophe gave "No match" when the apostrophe was left out:
    "abeckett", "ashbys", "flat trackn", "12 abeckett street coburg" and "12 oconnor
    street" found nothing, while "a'beckett", "ashby's", "flat track’n" and "12
    a'beckett street coburg" found A'Beckett Street, Ashby's Track, Flat Track’n and 12
    A'Beckett Street (Coburg); a space for the apostrophe ("12 a beckett street coburg")
    worked. Fix: `fold` in `streets.ts` and `foldText` in `addresses.ts` drop
    apostrophes; `foldedMatch` in `streets.ts` also tries the spaces joined so "o connors"
    still finds "O'Connors"; `foldWordVariants` in `addresses.ts` keeps both "obrien" and
    "o brien" words for an address name. New tests in `cars.test.ts` and
    `addresses.test.ts`. Checks: 153 Node tests pass, 0 fail; build cache
    `michi-shell-87cfcb3d7c81` (CSS `index-Lk95AX_X.css`, JS `index-EHvLwXpK.js`);
    contrast gate 46 pairs, 0 failing AA. Browser on the new build (390 x 844):
    "abeckett"/"a'beckett" gave A'Beckett Street (1.1 km); "ashbys"/"ashby's" gave
    Ashby's Track (110 km); "flat trackn"/"flat track’n" gave Flat Track’n (159 km);
    "oconnors"/"o'connors"/"o connors road" gave O'Connors Road (37.4 km); "12 abeckett
    street coburg"/"12 a'beckett street coburg"/"12 a beckett street coburg" gave "12
    A'Beckett Street | Address · Coburg | 9.1 km"; "12 oconnor street" gave 5 results
    starting with 12 O'Connor Street, Brunswick East (4.8 km). Unchanged: "st kilda" 5
    results, "12 collins street melbourne" 12 Collins Street (510 m), "ballarat" 5
    results, "a-"/"!!" "Type two letters" / "Keep typing", "zzzz" "No match", Escape
    closed and cleared. Picking 12 A'Beckett Street opened the drive sheet with title "12
    A'Beckett Street", "Address, Coburg · 9.1 km from you", 12.5 km / about 12 min, 0 px
    sideways overflow; closing left the clean home screen. No page errors; storage and
    caches cleared; home clean on `michi-shell-87cfcb3d7c81` with the worker active and
    controlling.
  - Extra test pass (22 Dec 2026, user command `'` again, no-route trail sheet): tested
    "Great Dividing Range Track" (a named trail with no driving route). Search found it
    ("Track · Victoria | 191 km"); Car gave "No driving route to Great Dividing Range
    Track on this map. The dev road network has Melbourne's city streets and Victoria's
    main highways and connecting roads only."; Road bike gave "No road bike route ...";
    Public transport gave "No train, tram, coach or bus stop within 2.5 km of Great
    Dividing Range Track on the saved timetable."; Walk gave "282 km | about 56 h
    29 min"; Mountain bike gave "303 km | about 18 h 54 min". "Add stop" on the error
    sheet opened the "Add a stop" search over the sheet; picking Ballarat added stop
    "Ballarat" and changed the error to "... through Ballarat ..."; removing the stop
    restored the error without "through Ballarat". Found and fixed bug 62: after adding
    or removing a stop on the no-route sheet, focus fell to BODY, Escape left the sheet
    open and Tab went to page controls outside the sheet. Fix: `viaStops` added to the
    focus effect in `MapScreen.tsx`. Found and fixed bug 63: after scrolling the mode
    chips to Walk and choosing Walk on the error sheet, the new walk sheet's chip row
    started at the left and the selected "Walk" chip was off-screen (x 378–465, row
    14–376), so no chip looked selected. Fix: `ActivityRow` in `TravelControls.tsx`
    scrolls its own row to show the selected chip. Checks: 153 Node tests pass, 0 fail
    (no new Node tests: React focus and layout behaviour); build cache
    `michi-shell-ef4713763934` (CSS `index-Lk95AX_X.css`, JS `index-Br9MoktA.js`);
    contrast gate 46 pairs, 0 failing AA. Browser on the new build (390 x 844): after
    adding Ballarat, focus was "Close drive plan" inside the sheet and Escape closed it
    (0 sheets, "Where to?", chips "Add Home" / "Add Work"); after removing the stop,
    focus was "Close drive plan" and Escape closed it; Walk sheet showed "Walk" at x
    289–376 inside the row (14–376), `scrollLeft` 89, fully visible (screenshot
    checked); Public transport error sheet showed "Public transport" at x 217–376 with
    the departure picker and focus "Close drive plan" (screenshot checked); switching
    from there to Walk again showed "Walk" fully visible; Tab from the Walk chip went
    Car, Mountain bike, Road bike, Walk, Public transport, Add stop (all in the sheet);
    0 px sideways overflow; no page errors. Storage and caches cleared; home clean on
    `michi-shell-ef4713763934` with the worker active and controlling. Observed, not
    changed: the caption under the title of the PT error sheet still says "Drive plan".
  - Extra test pass (22 Dec 2026, user command `f`, Garage focus after car changes):
    tested Garage through the UI. Before the fix, after "Add to garage", after "Back"
    from the add form, after "Use" on another car, after removing the active car (two
    cars to one) and after removing the last car, focus fell to BODY and Escape left
    Garage open. Found and fixed bug 64: `focusAfterChange` in `GarageSheet.tsx` puts
    focus back on "Close garage" after those actions, unless a fuel popup has opened
    over the sheet. Checks: 153 Node tests pass, 0 fail (no new Node test: React focus
    handling); build cache `michi-shell-7caae6f94887` (CSS `index-Lk95AX_X.css`, JS
    `index-DbR_-r52.js`); contrast gate 46 pairs, 0 failing AA. Browser on the new build
    (390 x 844): after add, Back, Use, removing the active car and removing the last
    car, focus was "Close garage" inside Garage and Escape closed it to the home screen
    (0 sheets, "Where to?", chips "Add Home" / "Add Work"). Ballarat drive with no car
    showed "No car in your garage yet."; "Add your car" opened Garage focused on
    "Close garage"; adding the 50 L Corolla focused "Close garage"; Escape returned to
    the drive with "One full tank covers this drive, arriving with about 45.2 L." and 0
    fuel stops. Adding the 5 L "2015 Ford Falcon XR6 Sprint" from the drive's Garage
    focused "Close garage"; "Use" opened "One tank is not enough" over Garage with
    focus on "Plan the stops"; "Plan the stops" closed Garage and showed 3 fuel stops
    (Burk Kingsville 8.4 km, 7-Eleven Melton South 43.9 km, mobil ballan westbound 77.9
    km). Removing the active Falcon from Garage while the drive was open made the
    Corolla active with no popup and focus "Close garage"; Escape returned to the drive
    with the Corolla, no fuel stops and "One full tank covers this drive, arriving with
    about 45.2 L.". 0 px sideways overflow; no page errors; storage and caches cleared;
    home clean on `michi-shell-7caae6f94887` with the worker active and controlling.
  - Extra test pass (22 Dec 2026, user command `g`, Account focus after sign in and sign
    out): tested the Account sheet with `race7269a@example.com` ("Race A"). Before the
    fix, after "Sign in" focus fell to BODY and Escape left Account open; after "Sign
    out" focus fell to BODY and Escape left Account open. Found and fixed bug 65: in
    `AccountSheet.tsx`, when the signed-in user changes and focus was lost to the body,
    the next frame focuses "Close account" (other-tab changes leave focus alone unless
    lost; a popup over the sheet keeps focus). Checks: 153 Node tests pass, 0 fail (no
    new Node test: React focus handling); build cache `michi-shell-79afdbd91b25` (CSS
    `index-Lk95AX_X.css`, JS `index-BsCh_eko.js`); contrast gate 46 pairs, 0 failing AA.
    Browser on the new build (390 x 844): signing in with Enter in the password field
    showed "Race A" and focus "Close account"; Escape closed Account (0 sheets, "Where
    to?", header "Account: Race A", chips "Home" / "Add Work" from the account copy).
    Signing out put focus on "Close account"; Escape closed Account (0 sheets, header
    "Account"). Signing in again with the button put focus on "Close account"; Escape
    closed Account ("Account: Race A"); the second sign-out put focus on "Close
    account" and Escape closed Account (header "Account"). 0 px sideways overflow; no
    page errors; storage and caches cleared; home clean on
    `michi-shell-79afdbd91b25` with the worker active and controlling, signed out.
  - Car sheet to 1990–2026 (22 Dec 2026, user command "finalize the car sheet and add every
    single car from 1990-2026"): the catalogue now holds 22,732 variants, model years 1990–2026.
    The Green Vehicle Guide API only answers for 2004 and newer (HTTP 400 for `startYear: 1990`),
    so `scripts/fetch-vehicles.py` now also reads the department's older Fuel Consumption Guide
    CSV (`FuelConsumptionGuide1986-2003.csv`) and keeps 1990–2003: 14,250 cars for 2004–2026
    from 18,769 live API rows and 8,482 cars for 1990–2003 from 8,720 rows (110 with no fuel
    figure and 128 exact duplicates dropped; 1,171 rows publish only a city figure and use it).
    The older source has no 1991 model year. Older combined figure = 55% city + 45% highway (the
    BITRE weighting for the old US FTP test; 1990 Holden VN Commodore Berlina wagon, 12 city /
    8 highway = 10.2 L/100 km); it is not comparable with the 2004+ ADR 81/02 figure, so old
    cars are marked "older test" in the result rows and Garage rows, and the add form says
    "older Fuel Consumption Guide test". Older petrol rows use the Unleaded 91 price code; old
    LPG/Petrol dual-fuel rows use LPG. Found and fixed bug 66: `searchVehicles` in `cars.ts`
    matched fuel only through the car's name, so "diesel" found 116 of 4,312 diesel cars,
    "hybrid" missed 415 of 491 hybrids and "petrol" matched no U91/P95/P98 car unless its name
    said Petrol; the haystack now includes the fuel words and `hybrid`, so every fuel is
    searchable while name matches still rank first. Garage copy updated: model years 1990 to
    2026, the older-test caption, "in the 1990–2026 list" for no result, the tank hint says
    "the government car data", and the footnote names both guides. Checks: 155 Node tests pass,
    0 fail (2 new: fuel search, 1990s/2000s cars; catalogue test now 22,000+ cars, 8,000+ older
    cars with `fcg-` ids, 1990 VN Commodore 10.2 and a 1998 city-only Hilux at 10.5); build
    cache `michi-shell-7b0fcc644f15` (CSS `index-Lk95AX_X.css`, JS `index-pDjrolqU.js`);
    contrast gate 46 pairs, 0 failing AA. Browser on the new build (390 x 844): the sheet said
    "Type at least two letters to search 22,732 cars."; "toyota" and "1995 falcon" gave 30 rows
    and "Showing the 30 closest matches."; "1990 vn commodore berlina" gave 9 cars, "hilux 1998"
    4, "2003 falcon lpg" 4 LPG cars; "diesel", "hybrid", "petrol" and "lpg" each gave 30
    matching cars (Diesel/older test, hybrids, Unleaded 91 or Premium, LPG); "zzzz" showed "No
    car called “zzzz” in the 1990–2026 list."; the 1990 VN Commodore (60 L, "Old Holden") and
    the 73-character 1996 VS HSV Manta/Clubsport/Statesman/Senator & Caprice 185i (70 L) were
    added; their rows showed "(older test)" and the add form "(older Fuel Consumption Guide
    test)"; Back and Add returned focus to "Close garage"; Escape closed Garage (0 sheets,
    placeholder "Where to?"); 0 px sideways overflow in list rows, add forms and Garage rows
    with the long titles wrapping; screenshots checked. Cache listed
    `/fixtures/vehicles.json`; storage and caches cleared at the end. Observed, not changed: a
    fuel-only query such as "diesel" lists older cars whose names say Diesel first, because a
    name match still ranks above a fuel-only match; "hybrid" also lists mild hybrids (M-Hybrid,
    mHEV) flagged as petrol cars by the guide. Not checked: a physical phone; fuel search for
    codes beyond the five in the catalogue; an offline reload after the fixture grew.
  - Extra test pass (22 Dec 2026, user command `a`, old cars in a drive plan): tested the new
    1990–2026 cars in a Drive plan and fuel popup at 390 x 844 and 360 x 740. Found and fixed
    bug 67: after the fuel popup closed over Garage or the Drive plan, focus fell to the page
    body; the next Escape did not close the sheet and Tab went to the map canvas behind it.
    `useDialogKeys` cleanup now puts focus on the close button of the top open sheet when no
    dialog is left. Found and fixed bug 68: the Drive plan car line and the fuel popup showed
    an older-test figure without the label ("Unleaded 91 · 10.2 L/100 km · 60 L tank", "uses
    about 13.3 L/100 km"); `isOlderTest` and `OLDER_TEST_LAST_YEAR = 2003` now live in
    `fuel.ts`, and Garage, the Drive plan and the fuel popup all use them. Checks: 156 Node tests
    pass, 0 fail (1 new: `isOlderTest` for 1990, 2003, 2004 and 2026); build cache
    `michi-shell-bdc8b6f4659b` (CSS `index-Lk95AX_X.css`, JS `index-CgR26hes.js`); contrast gate
    46 pairs, 0 failing AA. Browser on the new build: the 1990 VN Commodore on Ballarat showed
    "Unleaded 91 · 10.2 L/100 km (older test) · 60 L tank" (113 km, range 588 km, 11.6 L used);
    the 2003 LPG Falcon on Ballarat showed 480 km range and 14.2 L used; on Mildura (544 km,
    68.0 L of LPG) the popup read "uses about 12.5 L/100 km (older test), so a full tank goes
    about 480 km", Escape focused "Close drive plan" and the next Escape closed the sheet, and
    "Plan the stops" focused "Close drive plan" and listed United Ouyen (LPG 105.9 c/L, 441 km
    along, 17 m off route, 12.9 L for $13.71). With the 5 L 1996 HSV on Mildura, the popup over
    Garage read "uses about 13.3 L/100 km (older test)" and the failure message; dialog 350 px
    wide at 390 and 320 px at 360, 0 px sideways scroll; Escape focused "Close garage", the next
    Escape closed Garage to the Drive plan and focused "Close drive plan", and a third Escape
    closed the Drive plan (0 sheets, "Where to?"). The 2018 Prado diesel, found with "prado
    2018 diesel", showed "Diesel · 7.9 L/100 km combined (official figure)" in the add form and
    "Diesel · 7.9 L/100 km · 150 L tank" in the Drive plan (range 1,899 km, 9.0 L used), with no
    older-test label. Observed, not changed: "1991 falcon" returns 0 cars in Garage (the
    official older CSV has no 1991 model year); at 360 the old-car popup fits. 0 px sideways
    overflow in every state; no page errors; screenshots checked and deleted; storage and
    caches cleared; home clean on `michi-shell-bdc8b6f4659b` with the worker active and
    controlling. Not checked: a physical phone; the popup's "Not now" and "Close" buttons
    (Escape and "Plan the stops" were checked); fuel popups over Group, Invite or Account;
    offline reload.
  - Own car, photos and edit pass (22 Dec 2026, user request): Garage can add a car that is not
    in the list ("Add your own car", also offered after a search with no match) and edit any
    garage car. New `carForm.ts` validates year 1900–2100, make (80), model (80), variant (120),
    fuel (U91/P95/P98/DSL/LPG), fuel use 0.1–200 L/100 km, tank 5–400 L, nickname (24) and
    hybrid, accepting commas and rounding to 1 decimal. Custom cars carry `custom: true`;
    catalogue adds and edits keep `officialL100`; both validate in `garage.ts`, sync
    `canonCar`/`garageEqual` and relay `cleanCar`. `l100IsUser`/`carFigureNote` show "(your
    figure)" for a custom car or changed figure and "(older test)" for unchanged cars up to
    2003, in Garage, the Drive plan and the fuel popup; a quiet "Your car" badge marks custom
    cars. New `photos.ts` stores up to 4 photos per car (images under 25 MB, shrunk to a 1024 px
    JPEG) in IndexedDB `michi-photos`, never in localStorage or account sync; rows show a
    thumbnail with a +N count that opens Edit, Edit adds and removes photos, and photos are
    deleted with the car or when it leaves the garage. `updateGarage` also resets the accepted
    stops and popup when the active car's fuel, figure or tank changes. Checks: 163 Node tests
    pass, 0 fail (7 new: car form validation/prefill/labels, photo list cleaning, `garageEqual`
    flags, relay validation and storage of custom/edited cars); build cache
    `michi-shell-5c27c32541fa` (CSS `index-CCfA6Noj.css`, JS `index-J4aDJ9hX.js`); contrast 46
    pairs, 0 failing AA. Browser at 390 x 844 and 360 x 740 on the new build: "porsche
    boxester" showed "No car called “porsche boxester” in the 1990–2026 list." and "Add your
    own car" opened the form with model prefilled; empty save showed "Enter a model year from
    1900 to 2100."; the 2005 Porsche Boxster S 2.7 (P95, 9.8 L/100 km, 55 L, "Boxster") was
    added with 2 photos (a text file was refused with "One photo could not be read. Use a JPEG
    or PNG image under 25 MB."; 3 more files with 2 slots left capped at 4 with "You can add up
    to 4 photos per car. Only the first 2 photos were added." and "Photos full (4)"); its row
    showed "Boxster (2005 Porsche Boxster S 2.7)", badges "Active" and "Your car", "Premium
    95 · 9.8 L/100 km (your figure) · 55 L tank · about 561 km on a full tank" and a thumbnail
    "+1"; the car and both photos survived a reload (IndexedDB held the two JPEG data URLs;
    localStorage held only the car fields and `custom: true`). Edit changed it to "Daily", 11.2
    L/100 km, 50 L and removed one photo (row and store updated; Ballarat Drive plan showed
    "Daily (2005 Porsche Boxster S 2.7)" with 446 km range and 12.7 L used). From the open
    drive, the car line "Garage" opened Garage; changing the active car's tank to 5 L opened
    "One tank is not enough" with "uses about 11.2 L/100 km (your figure), so a full tank goes
    about 44.6 km"; Escape closed it and focused "Close garage"; restoring 50 L kept the popup
    closed and closing Garage returned to the drive plan (446 km, 12.7 L). "2006 holden
    commodore" found 21 cars; the 2006 Holden Commodore Acclaim add form showed "Unleaded 91 ·
    11.0 L/100 km combined (official figure)" and "Edit details or add photos" opened the full
    form with "Official combined figure: 11.0 L/100 km. Change any detail that is wrong.";
    empty tank showed "Enter the tank size in litres, from 5 to 400."; it was added with tank
    75 L, 12.5 L/100 km, name "VE" and a 1600 x 1200 PNG stored as a 1024 x 768 JPEG (15,779
    characters); row showed "VE (2006 Holden Commodore Acclaim)", no "Your car" badge,
    "Unleaded 91 · 12.5 L/100 km (your figure) · 75 L tank · about 600 km on a full tank", and
    localStorage kept `officialL100: 11`. Editing the figure back to 11.0 removed "(your
    figure)"; 11.3 brought it back while `officialL100` stayed 11. At 360 both rows and the
    edit form had 0 px sideways overflow; removing each car deleted its stored photos
    (IndexedDB empty after the last); Escape closed Garage; screenshots checked and deleted;
    storage, caches and photo database cleared; home clean on `michi-shell-5c27c32541fa`, 0
    page errors. Not checked: a physical phone; photo upload from a camera or HEIC file; a
    custom or edited car syncing between two signed-in devices in the browser (relay
    validation, storage and `garageEqual` are in the Node tests); photos on another device
    (not synced by design).
  - Download page, publish job and Swift review pass (23 Dec 2026, user request): simplified
    `.github/workflows/ios-ipa.yml` — `compile` skips manual runs as well as tags (both use
    `unsigned-ipa`); `publish-pages` needs only `unsigned-ipa` (which waits for `asset-check`),
    has no duplicate `if`, adds a `pages` concurrency group with `cancel-in-progress: false`,
    finds the IPA with `find ... -print -quit`, and drops `_site/README.md` from the artifact.
    Page: the apple-touch-icon now points at the existing 180 x 180 `assets/apple-touch-icon.png`;
    deleted unused `site/assets/icon-192.png` and `icon-512.png`. Swift: added explicit
    `import Combine` to six files that use `ObservableObject`/`@Published` (`Settings`,
    `Diagnostics`, `LocationService`, `NavigationSession`, `PackStore`, `RouterStore`); added
    `ValhallaConfigModels` exact 0.6.0 as a direct package and target dependency in
    `ios/project.yml` for the existing `import ValhallaConfigModels`; `LocationService` error
    message now uses `error.localizedDescription`; `MapView` uses the documented
    `MLNPolyline(coordinates: coordinates, count:)` call; `ReportOutbox` default clock is a
    closure; `PackStoreImportTests` stamps the installed `places.json` modification date so the
    test does not depend on `copyItem` preserving dates. None of these was proven to be a
    current Xcode compile error; they remove reliance on transitive imports, warning-prone
    forms and platform copy behaviour. Checks: Swift 6.2 Linux probe (16 non-UI app files and
    3 test files with stub Apple modules) built with 0 warnings and passed 14 tests (9
    `ReportOutboxTests`, 4 `PlaceIndexCacheTests`, 1 `PackStoreImportTests`);
    `ios/tools/linux-probe.sh` passed its 9 `ReportOutboxTests`; PyYAML parsed both workflows;
    `check-workflow.py` and `--self-test` passed; `make-app-icon.py --check` and `--self-test`
    passed (Pillow/PyYAML in `/tmp/yamlvenv`). The workflow's assemble step ran in `/tmp` with a
    dummy 41-byte IPA: `_site` had `Michi-unsigned.ipa`, `build.json` with matching SHA-256, no
    `README.md`, every local `href`/`src` and anchor resolved, and no external references. Swift
    API review against Apple docs, MapLibre 7.1.0 headers and valhalla-mobile 0.6.6 found no
    further confirmed compile error. Not done: Xcode/SwiftUI compile or simulator/device run
    (the views were reviewed only), real IPA, workflow run on GitHub; the page was not rendered
    again (only the touch icon path changed).
  - Launch page and IPA download pass (22 Dec 2026, user request): added `site/`, a static
    iPhone download page in the Michi colours and local fonts (light and dark, no external
    requests). It has a direct download link for `Michi-unsigned.ipa`, install steps for
    SideStore/AltStore Classic/Sideloadly, feature cards, honest limits (region pack needed;
    Garage and fuel stops are in the web app), FAQ and licence notes. `site/assets/page.js`
    fills the build date, ref, commit, size, SHA-256 and GitHub links from `build.json` and
    shows a note when the IPA is missing; without `build.json` the page shows fallback text.
    Added the `publish-pages` job to `.github/workflows/ios-ipa.yml`: on manual runs and tags
    `ios-v*`, after `asset-check` and `unsigned-ipa`, it downloads the `michi-unsigned-ipa`
    artifact, copies `site/`, adds `Michi-unsigned.ipa` and `build.json` (date, ref, commit,
    run URL, repo URL, size, SHA-256), then deploys with `actions/configure-pages@v6`,
    `actions/upload-pages-artifact@v5` and `actions/deploy-pages@v5` to the `github-pages`
    environment. Moved action versions in both workflows to the current Node 24 majors
    (`checkout@v7`, `setup-node@v7`, `setup-python@v7`, `cache@v6`, `upload-artifact@v7`,
    `download-artifact@v8`); checked against the GitHub API latest releases. Added
    `site/README.md` and updated README, `ios/README.md` and `ios/SIDELOADING.md`. Checks:
    PyYAML parses both workflows; `ios/tools/check-workflow.py` and `--self-test` pass
    (PyYAML 6.0.5 in `/tmp/yamlvenv`); the workflow's own assemble step ran in `/tmp` with a
    dummy 41-byte IPA and sample repo env and produced `_site` with a matching SHA-256; local
    Chromium at 1280 x 900, 390 x 844 and 360 x 740 (light and dark) showed fonts loaded,
    headings, build fields, 64-character SHA-256, guide/source/run links, three IPA links with
    `download="Michi-unsigned.ipa"`; clicking Download IPA fired a download event named
    `Michi-unsigned.ipa`; 0 px sideways overflow, 0 broken images, no page errors or external
    requests; with `build.json` and the IPA blocked (404) the note "No IPA is published on
    this page yet..." appeared with fallback fields and 0 px overflow; page colour pairs pass
    AA in light and dark (lowest 4.70); screenshots checked and deleted; local server stopped.
    Not done: workflow not run on GitHub (no git remote, GitHub login, macOS/Xcode or Docker
    here), nothing pushed, Pages not enabled, no IPA built; the `ios/` tree has never been
    compiled, so the first macOS run may still need fixes; Playwright `download.saveAs` was
    cancelled by the cloud browser proxy (the staged IPA was served HTTP 200). Web app code
    and tests are unchanged from the previous pass.
  - Not checked: physical phone or real OS push tap; Swift tests or IPA; live traffic,
    closures and lane guidance (not implemented); icon/workflow checks (Pillow/PyYAML absent
    after VM restore; no icon or workflow file changed). Name ideas are in `replica/names.md`
    and are not checked for trademark or domain availability.

- Fresh-eyes review of drive notifications (16 Dec 2026).
  - Invite link validation in `relay/server.mjs` is strict now: only an absolute same-origin
    `/` or `/index.html` link with a decodable v1/v2/v3 `#drive=` payload is accepted, and the
    server rebuilds the canonical `origin/#drive=payload` link. The `Origin` header no longer
    decides the site origin; it comes from `PUBLIC_URL`, else forwarded/host headers. The
    preview relay runs with `PUBLIC_URL` set.
  - Web Push cleanup: reject off-curve P-256 `p256dh` keys at subscribe and encrypt; removed
    the unused `ecdh`/`salt` options from `encryptPushPayload`, the unused `failed` count from
    `notify`, the client's `sent` parsing, `expirationTime` field and `{subscription}` wrapper.
    `AccountSheet` now uses the shared `validEmail`, and the client error text mentions browser
    settings.
  - Tests: 86 Node tests pass. New service-worker test runs the built worker in a VM: push shows
    the invite; tap focuses an open window and navigates to the invite; tap opens a new window
    when none exists; foreign URLs fall back to the site root; a failed focus still opens the
    invite. Push tests cover strict link rejection, `/index.html` canonicalization, spoofed
    `Origin` refusal and off-curve keys. Build `michi-shell-616e64c81a98`.
  - Browser (preview with `PUBLIC_URL`): Invite sheet sent "Notification sent." with the
    canonical link; CDP push delivery showed the notification; executing the real service
    worker's `notificationclick` handler (focus stubbed because a synthetic event has no user
    activation) navigated the open tab to the invite link and showed the Ballarat drive plan
    with "You were invited to this drive.". A real OS notification tap cannot be made in the
    cloud browser, so the activation path was not observed on a device.

- Drive invite notifications and iOS IPA status (16 Dec 2026, fourteenth).
  - Web Push from the relay, built on Node built-ins only (`relay/push.mjs`): VAPID ES256 JWT
    (`vapidAuthorization`), aes128gcm payload encryption with ECDH P-256 and HKDF (RFC 8291),
    subscription validation (https endpoint, 65-byte `p256dh`, 16-byte `auth`) and 404/410
    pruning. VAPID keys and subscriptions persist in `relay/.data/vapid.json` and
    `relay/.data/push.json` (git-ignored; `VAPID_FILE`, `PUSH_FILE`, `VAPID_SUBJECT` override).
  - Relay endpoints (`relay/server.mjs`): `GET /api/push/key`; signed-in `POST /api/push/subscribe`
    and `POST /api/push/unsubscribe`; signed-in host `POST /api/invites/notify` with the friend's
    account email and same-origin invite link, 10 notices per host per 10 minutes. Errors name
    the cause: unknown account (404), notifications off or expired (409), bad link (400), push
    service failure (502). `relay/auth.mjs` now exposes `currentAccount` and `findByEmail`.
  - Client: `client/src/data/notifications.ts`; Account gets a signed-in "Drive notifications"
    section (turn on/off, unsupported/blocked/offline notes, unsubscribe on sign-out); Invite
    sheet has a signed-in form "Friend's account email" / "Send notification"; MapScreen passes
    `signedIn`. Service worker (`sw-template.js`) shows a push notification (title, body, icon,
    badge, invite URL data) and opens or focuses the invite link on tap.
  - Tests: 85 Node tests pass (3 new in `client/tests/push.test.ts`: encrypt/decrypt round trip
    against an independent RFC 8291 receiver, VAPID signature check, and relay end to end with a
    fake push service, restart persistence and 410 pruning). Build `michi-shell-a9b8fc37be14`.
  - Browser (preview, 390x844): created an account, turned Drive notifications on (browser push
    subscription saved under the account), sent a notification from the signed-in Invite sheet
    ("Notification sent."), and checked custom invalid-email error. The service worker showed the
    notification with the expected title, body and invite link when a push was delivered through
    Chrome DevTools. The relay's real POST to the cloud browser's subscription endpoint returned
    success, but that external push did not appear in `getNotifications()` within 4 s, and no
    physical phone was tested; a notification tap was not clicked.
  - IPA: not built here. This VM is Linux without Xcode/Swift/Docker and has no git remote or
    GitHub credentials, so an IPA cannot be compiled. `.github/workflows/ios-ipa.yml` builds an
    unsigned IPA on a GitHub macOS runner (manual "iOS unsigned IPA" workflow or tag `ios-v*`,
    artifact `michi-unsigned-ipa`); it has not run, and the `ios/` Swift tree still lacks the web
    accounts and group invites.

- Search exact names first, addresses, map controls and release prep (16 Dec 2026, thirteenth).
  - Search ranking: an exact folded name now comes before longer names that start with the
    query (`streets.ts`). `Ballarat` is first (was `Ballarat East`), `Werribee` first (was
    `Werribee River Trail`) and `Bendigo` first (was trails); a test checks Ballarat, Werribee,
    Bendigo, Melton and every one of the 1,188 places searched by its exact name.
  - Every-place car route test: `carReachability()` in `network.ts` gives one-pass reachability
    with the same start/end nodes and allowed edges as `route()`; `network.test.ts` asserts every
    place in the fixture can be reached by car from the city origin (0 unreachable).
  - Addresses: new fixture `victoria-addresses.bin.gz` (2,416,234 OSM address nodes in Victoria,
    77,283 streets, 2,101 localities, 11.2 MB gzipped) built by `scripts/fetch-victoria-addresses.py`
    from the Victoria OSM PBF: house number, street, locality (tagged or nearest listed place),
    postcode when tagged, point rounded to 4 decimals (about 11 m). `addresses.ts` decodes the
    columnar rows, loads the file on the first query with a house number, and matches house
    number and street words with abbreviations (st/rd/ave...), hyphenated ranges (27-31) and
    postcode. Results show as `Address · Suburb Postcode` and route like any destination; invite
    links carry kind `a`. Fixture gunzip + parse about 0.2 s and a query 50-150 ms in Node.
  - Map chrome: compass and zoom pill top right (rotation enabled with right-drag or two-finger
    twist, tap resets north, label changes when turned), scale bar bottom left above attribution
    (`scaleBar()` in `geo.ts`, updates on move/zoom/resize), and saved Home/Work chips: an unset
    chip opens search with "Search for your home/work" and saves the picked destination to
    localStorage (`savedPlaces.ts`); a set chip plans the trip at once. The dead `+` chip and the
    Report placeholder button are removed.
  - Release prep: root `LICENSE` (MIT) and `README.md`; web app manifest with 192/512/maskable
    icons and a 180 px Apple touch icon from `scripts/make-web-icons.py` (Pillow), wired into
    `index.html` with description and app meta tags; favicon matches the brand mark; relay
    serves `.webmanifest` and `.gz`; the service worker now saves precache files one at a time,
    buffering each response before `cache.put`, because large proxy-streamed files failed in
    `cache.addAll`; the offline cache now holds all 24 files including the addresses.
  - Tests: 82 Node tests pass (11 new: addresses, exact ranking, every-place car routes, scale,
    compass, saved places, address invite, release manifest and licence). Gates pass: contrast
    46 pairs 0 failing AA, iOS icon check, workflow check, web icon `--check`; `npm run build`
    cache `michi-shell-0d827d809e4b`, dist 56 MB.
  - Browser (preview, 390×844): search `Ballarat` gives `Ballarat` first (Ballarat East second),
    `Werribee` first, `Bendigo` first; `12 collins st melbourne 3000` gives `12 Collins Street`,
    Melbourne 3000; `265 union street brunswick west` gives a 6.3 km / about 6 min drive.
    Compass turns on right-drag (rotate 248°, label "Reset map to north") and resets on tap; zoom
    +/- changes the scale 200 m <-> 100 m; Home is saved, survives a reload and plans Ballarat on
    tap; dark mode shows the controls; with the relay stopped the page reloads from the cache,
    shows the Offline notice, finds `123 swanston street` and plans 530 m, and `Werribee` stays
    first. Screenshots `final-release-*.png`.
  - Limits: OSM addresses are node addresses only (an address tagged only on a building way is
    not in the list) and coverage varies by area; address search needs a house number; the
    address fixture adds 11.2 MB to the 56 MB offline copy; rotation is mouse right-drag or
    two-finger twist, not device heading; the scale bar is straight-line ground length at the
    map centre; this is release-ready for self-hosting as a PWA, not a store listing.

- GitHub Actions for the web client (16 Dec 2026): new `.github/workflows/web.yml` runs on every
  push on Node 22 and Python 3.12: `npm ci`, `npm test`, `npm run build`, the contrast gate,
  `scripts/make-web-icons.py --check` and `ios/tools/make-app-icon.py --check`. Not run on GitHub
  from here; the YAML parses and the same commands pass locally.

- Fresh-eyes review of the release pass (16 Dec 2026): removed unused code (duplicate fields in
  address sorting, the unused `reachable` set on the car reachability result, dead `.fab--report`
  styles, unused exports in `savedPlaces.ts`, an unused dict in the address builder and the
  stale "2.7 million" comments, now "about 2.4 million unique rows"); the offline notice now
  names group drives only; stale Report-button mentions are corrected in `DESIGN.md`,
  `PROGRESS.md` and `replica/final-plan.md` (README was already right). 82 tests pass; build
  cache `michi-shell-a3f5215a2d7c`.

- Car routes checked for every place and the search list widened to suburbs and villages
  (15 Dec 2026, twelfth).
  - Cause of the long routes: the old road fixture held only motorways, trunk roads and their
    own links, and each way was simplified without pinning shared junctions. 18 towns had no
    car route (Wallan, Woodend, Healesville, Broadford, ...), 20 more went the long way round
    (Ballarat 216.6 km via the north, Corryong 1015.6 km, Mansfield 265.7 km, Daylesford
    171.5 km), and search held only 187 city/town nodes.
  - `scripts/fetch-victoria-roads.py` now cuts roads from a Victoria OSM PBF (or downloads
    one, like the trails script): motorways, trunk, primary, secondary and all their link
    roads, plus numbered connector roads (tertiary, unclassified, residential and living
    streets carrying a `ref`, which adds the 50 m B110 link into Queenscliff). Every shared
    junction node is pinned during the 25 m simplification so ways stay connected. Fixture:
    80,363 ways, 20.6 MB (was 29,092 ways, 7.4 MB); properties kept as before (name, ref,
    speed limit, one-way).
  - `victoria-towns.geojson` now holds 1,188 places: 10 cities, 186 towns, 571 suburbs and
    421 villages (was 187 cities/towns), 184 KB. Mambourin and Yaapeet were dropped because
    no car route reaches them on the dev roads; every remaining place has a route.
  - Checked all 1,188 places with `route(graph, cityOrigin, place)`: 0 null routes. Previously
    long or missing towns now: Ballarat 216.6 -> 113.4 km / 70 min (101.9 km freeway),
    Corryong 1015.6 -> 429.0 km / 258 min, Mansfield 265.7 -> 175.9 km, Daylesford 171.5 ->
    112.1 km, Trentham 184.4 -> 93.1 km, Alexandra 201.1 -> 129.8 km, Penshurst 453 ->
    272.8 km, Mount Beauty 437.9 -> 341.6 km, Creswick 198.8 -> 120.0 km, Wallan none ->
    46.6 km, Woodend none -> 72.3 km, Healesville none -> 64.2 km, Queenscliff none ->
    104.7 km; Melton 43.6 km, Melton South 44.0 km, Werribee 31.2 km, Frankston 46.0 km.
    The only places with a distance/straight-line ratio above 1.9 are around Port Phillip
    Bay and Western Port (Indented Head, Portarlington, St Leonards, Ventnor) plus Omeo in
    the Alps; those are real driving detours around the water and mountains, not gaps. No
    route has a time-equivalent distance ratio above 1.6 at 50 km/h.
  - UI: `placeKindLabel` shows `Suburb · Victoria`, `Village · Victoria` and `Town · Victoria`
    in search and the drive sheet; empty-search copy now mentions suburbs and Werribee.
    `network.test.ts` checks the wider place fixture, Ballarat and six routes; `cars.test.ts`
    checks Werribee's suburb label and `placeKindLabel`. 71 Node tests pass.
  - Verified: build cache `michi-shell-4147f3a50679`, script `/assets/index-B3KFLmKh.js`, dist
    45 MB, gates pass (contrast 46 pairs 0 failing, icon, workflow). Preview browser at plain
    URL shows search `Werribee` -> "Suburb · Victoria" and `Ballarat` -> "City · Victoria";
    the Car sheet shows "113 km · about 1 h 10 min", "Uses 102 km of freeway", with the route
    line running down the M8. Screenshots `final-places-search.png` and
    `final-places-ballarat.png`.
  - Limit: still Victoria only, and the road fixture has no local streets or driveways, so a
    destination can have a short straight approach leg from the nearest main road, and roads
    without an OSM speed limit use the class default.
- Open tabs pick up a new build by themselves (15 Dec 2026, eleventh).
  After the Melton fix the user's preview still showed the old 250 km route. The server and
  the preview host were already serving the new page (`/`, `/index.html` and `/sw.js` all
  carried `index-BQ5XVFg2.js` / `michi-shell-b8dbc7aad908` unchanged through `fetch(...,
  { cache: 'no-store' })`, and loading the plain preview URL in a fresh tab gave 44.6 km /
  31 min), so the old page was still the loaded document: its in-memory bundle had not been
  replaced.
  - `client/src/main.tsx`: when a service worker was already controlling the page and a new
    worker takes over (`controllerchange`, after the worker's `skipWaiting` + `clients.claim`),
    the page reloads itself once. First visits do not reload (no earlier controller).
    Registration uses `updateViaCache: 'none'` and calls `registration.update()` on load so the
    worker file is rechecked.
  - Verified in the preview browser: plain preview URL served the new shell; a temporary build
    (`michi-shell-dd66b38af742`) followed by the final build (`michi-shell-b8dbc7aad908`) with
    `registration.update()` caused the open page to reload itself into the final build (cache
    key and script `/assets/index-BQ5XVFg2.js` changed without a manual second reload), and
    Melton by Car then showed 44.6 km / about 31 min / 41.5 km freeway. 71 Node tests pass,
    contrast/icon/workflow checks pass.
  - Limit: a tab opened before this build has no reload handler yet, so it needs one manual
    reload (or close/reopen) to load this build; every later build reloads open tabs by itself.
- Melton car route no longer drives past the town and back (15 Dec 2026, tenth).
  - Cause: the car profile snapped start and end to the single nearest graph node. Melton's
    town point [144.58284, -37.68357] is 1 km south of the highway fixture, and its nearest
    node (144.57765, -37.69157, 1000 m) sits on the eastbound M8 carriageway. Driving west
    from the city, the router had to pass Melton, continue almost to Ballarat, turn at an
    interchange and come back east: 250.4 km and 2 h 24 min (239 km freeway) for a town 37 km
    away.
  - Fix in `client/src/data/network.ts`: `carNodes` takes the nearest nodes within
    `CAR_CANDIDATE_MARGIN_M` (250 m) of the closest one, so both carriageways of a divided
    road and the town's junction ramps are weighed. Cars use these candidates at start and
    end together with the straight approach leg time (the same weighted-candidate search bikes
    and walks already use, with no distance cap for cars so remote towns still route, and no
    far off-road shortcut because candidates stay within 250 m of the closest node). Bikes and
    walks keep their 1 km / 2.5 km caps. The single-nearest car branch and its doc comment are
    replaced.
  - Results (city origin, 15 Dec 2026): Melton 44.6 km / 31 min / 41.5 km freeway (was 250.4
    km / 144 min / 239 km); Melton → city 44.3 km; Sunbury 153.3 → 46.7 km; Kyneton none →
    92.8 km; Kilmore 85.5 → 84.0 km; Gisborne 60.6 → 59.8 km; Geelong 75.5 → 74.4 km;
    Bacchus Marsh 59.0 → 58.6 km; Mildura 561.2 → 561.1 km; Torquay 99.2 km; Ocean Grove
    97.7 km; Melbourne 0.9 km.
  - Test: the real-fixtures test in `client/tests/network.test.ts` now checks Melton 35–60 km,
    under 50 min, over 20 km of freeway, and the return trip under 60 km.
  - Verified: 71 Node tests pass; build cache `michi-shell-a75f1c895e70`; contrast 46 pairs 0
    failing, icon and workflow checks pass. Browser: Melton by Car shows "44.6 km · about
    31 min", "Uses 41.5 km of freeway", speed limits 40–110 km/h and a direct M8 line to
    Melton; "Prefer back roads" gives 45.4 km / about 33 min. Screenshot
    `replica/build/shots/final-car-melton.png`.
  - Limit: Ballarat still plans 216.6 km via the north (217.0 km before this change). That is
    a separate gap in the dev highways fixture between Ballan and Ballarat, not fixed here.
- Picker at 360 px phone width, light and dark (15 Dec 2026, ninth).
  Checked Torquay → Public transport at 360×740 in both themes. The picker itself fits: no
  horizontal overflow in the sheet body, picker or page; controls are 48 px tall; the date row
  is 226 px input + 48 px calendar button; the time row is 48 px minus + input + 48 px plus, and
  with "Now" visible the time input narrows to 97 px and still fits `10:00` (Now is 65×48). The
  calendar at 360 px is 352 px wide (4 px side margins) with 48.9×48.9 px day buttons and fits
  the viewport. Dark mode text contrast measured in the browser: input text 13.1, placeholder
  5.9, icon-button icon 13.1, input border 7.2 (invalid border same), hint 8.2, calendar title
  and day numbers 14.9, weekday labels 6.7, selected day 7.6, today ring 5.6, month arrows 14.9
  – all above 4.5:1.
  - **Fix.** The calendar is placed once on open, sized by the month shown; moving from
    December 2026 (5 rows, 322 px) to November 2026 (6 rows, 370 px) made the taller popup
    cover the date row at 360 px. `CalendarPopup` now re-runs its layout effect when `view`
    changes, so November moves up (top 113, bottom 483, 6 px above the 489 date row) in both
    themes, and picking a day from it works.
  - Verified: light/dark screenshots (`final-pt-360-light.png`, `final-pt-360-cal.png`,
    `final-pt-360-dark.png`, `final-pt-360-dark-cal.png`, `final-pt-360-dark-cal-nov.png`,
    `final-pt-360-dark-hint.png`); build cache `michi-shell-eefebd0ffe99`; 71 Node tests,
    contrast, icon and workflow checks pass.
- Pickers review and cut pass (15 Dec 2026, eighth).
  - `CalendarPopup` is now its own component inside `TravelControls.tsx`; it owns the viewed
    month, placement and close listeners, so `LeavePicker` only holds the open flag and the two
    text drafts.
  - Placement is measured once when the popup opens. A scroll or resize now closes the popup
    instead of re-measuring it on every scroll/resize event.
  - `calendarCells` no longer pads blank cells after the last day; the CSS grid ends on the
    last day and only blanks before the 1st are kept. Trimming the trailing blanks removed the
    `while` padding loop and the need to check grid lengths.
  - Removed `stepMinutes` from `transit.ts`; the 15-minute step with 00:00/23:59 limits is one
    inline expression in `LeavePicker.stepTime`. Removed the extra `setTimeText` call there
    (the sync effect already updates the field when the committed time changes).
  - `ChevronIcon` now requires `dir` (no default), and `.leave-picker` no longer sets
    `position: relative` (nothing is absolutely positioned inside it).
  - Tests trimmed with the cuts: `stepMinutes` cases removed, calendar grid checks now expect
    32 cells for December 2026 (1 blank + 31 days), 34 for February 2026 and 28 for February
    2027, keeping the leap-February and year-end month-shift checks.
  - Verified: 71 Node tests pass; build cache `michi-shell-f71fed7d33ed`; contrast 46 pairs 0
    failing, icon and workflow checks pass. Browser (`?v=19`): no page errors; Torquay →
    Public transport, typed `10:00`, calendar opened 352×322 px with 31 days and 1 blank inside
    the 500×796 viewport; Next month "January 2027" (31 days), Previous back; picking
    "Sat 19 Dec 2026" closed the popup and planned "Leaves at 10:00 on Sat 19 Dec 2026…",
    arrive 12:33, bus 52; `+` → 10:15, `−` → 09:45; at `00:00` earlier is disabled, at `23:59`
    later is disabled; typed `20/12/2026` `14:30` planned, `12/20/2026` showed the hint and
    reset on blur; Escape closed and focused "Pick a date"; a press on the map closed it;
    scrolling the sheet body closed it; "Now" reset to the live clock and hid the button.
- Calendar popup and time spinner in the departure picker (15 Dec 2026, seventh).
  The picker now has three parts under the date and time fields, all 48 px tall: a date row
  with the `dd/mm/yyyy` text field and a calendar button ("Pick a date"), and a time row with
  a minus button ("15 minutes earlier"), the centred `HH:MM` text field, a plus button ("15
  minutes later"), and "Now" when a later departure is set. The calendar opens a small fixed
  popup (352 px wide, Monday-first, 49×48 px day buttons, month heading like "December 2026",
  previous/next month chevrons). It opens under the calendar button, or above it when the
  sheet leaves no room below; it re-places on scroll/resize, closes on a day press, on a press
  outside, and on Escape (focus returns to the calendar button). The selected day uses
  `--primary-soft`, today has a `--border-input` ring, and each day button has the full date
  as its label ("Sat 19 Dec 2026"). The minus/plus buttons step the departure by 15 minutes,
  clamp at 00:00 and 23:59 (disabled at the ends), keep the chosen date, and work with a typed
  date too. Typed entry is unchanged: dd/mm/yyyy and 24-hour HH:MM still replan on commit, and
  bad input still shows the hint and resets on blur.
  - Code: `TravelControls.tsx` adds the popup state, placement (`useLayoutEffect`, fixed
    position), outside-press/Escape handlers and spinner buttons; `transit.ts` adds
    `stepMinutes`, `formatMonthYear`, `shiftMonth`, `calendarCells`; `icons.tsx` adds
    `CalendarIcon`, `ChevronIcon`, `MinusIcon`; `app.css` reworks `.leave-picker` into a
    two-column grid with the calendar styles.
  - Verified: 71 Node tests pass (helper test now also covers 15-minute steps and clamps,
    month names, month shifts over year ends, and December 2026 / February 2026 / leap
    February 2028 / February 2027 calendar grids). Build cache `michi-shell-53ac2f46b68d`
    (18 files); contrast 46 pairs 0 failing, icon and workflow checks pass. Cloud browser:
    Torquay at Public transport showed `15/12/2026` and `21:33`; typed time `10:00` still
    worked; "Pick a date" opened a 352×322 px "December 2026" popup inside the 500×796
    viewport with 49×48 px day buttons, selected "Tue 15 Dec 2026" and today marked; pressing
    "Sat 19 Dec 2026" closed the popup and planned "Leaves at 10:00 on Sat 19 Dec 2026…",
    arrive 12:33, bus 52; "Next month" showed "January 2027" (31 days), "Previous month"
    went back; Escape closed it and returned focus to "Pick a date"; a press on the map
    closed it; "+" moved 10:00 → 10:15, "−" moved 10:00 → 09:45; typing `20/12/2026` and
    `14:30` planned "Leaves at 14:30 on Sun 20 Dec 2026…", `12/20/2026` showed the hint and
    reset to `20/12/2026` on blur, "+" then gave 14:45 on that date; "Now" reset to
    `15/12/2026` `21:35` and hid the button. Screenshots: `final-pt-leave.png` and new
    `final-pt-calendar.png`.
  - Limits: the calendar cannot jump straight to a month or year (only previous/next month);
    time steps are 15 minutes only; the popup was checked at 500×796 and 360×740 in light and
    dark, not on a real phone. It closes when the sheet scrolls or the window resizes.
- Australian date and time format in the departure picker (15 Dec 2026, sixth).
  The browser's native date and time inputs always follow the device language, so they showed
  12/19/2026 and 10:00 AM on a US-English browser. `LeavePicker` now uses plain text inputs:
  date in day/month/year order (`19/12/2026`, placeholder `dd/mm/yyyy`) and 24-hour time
  (`HH:MM`, placeholder `HH:MM`, `font-variant-numeric: tabular-nums`). Inputs keep local draft
  text so typing is not overwritten; a valid date or time commits and replans at once, then the
  text is normalised (one-digit day/month/hour accepted, e.g. `5/3/2026` → `05/03/2026`,
  `9:30` → `09:30`). US or ISO dates and AM/PM times are rejected: the field gets
  `aria-invalid`, a hint says "Use day/month/year and 24-hour time, like 19/12/2026 and 14:30.",
  the old plan stays, and leaving the field restores the last good value. `Now` and new
  destinations still reset the fields. `transit.ts` helpers changed with it: `inputDateToYmd`
  reads dd/mm/yyyy (calendar checked, 29/02/2026 rejected, 29/02/2028 accepted),
  `ymdToInputDate` writes dd/mm/yyyy, `inputTimeToMinutes` reads 24-hour H:MM or HH:MM (00:00 to
  23:59). CSS adds wider date field, placeholder colour `--text-faint`, invalid border and hint
  in `--danger`.
  Verified: 71 Node tests pass (helper test extended to 26 checks); build cache
  `michi-shell-daa7ee4f7335`; contrast 46 pairs 0 failing, icon and workflow checks pass. In the
  cloud browser (US-English): Torquay at Public transport showed `15/12/2026` and `20:21`;
  typing `19/12/2026` and `10:00` gave "Leaves at 10:00 on Sat 19 Dec 2026…", arrive 12:33, and
  no "AM", "PM" or `12/19/2026` anywhere in the sheet; `12/19/2026` showed the hint, kept the
  plan and reset to `19/12/2026` on blur; `9:30` normalised to `09:30`, `14:05` planned
  "Leaves at 14:05 on Sat 19 Dec 2026…"; `Now` reset to `15/12/2026` `20:22` and hid the
  button. Screenshot `replica/build/shots/final-pt-leave.png` updated.
  Limits: there is no calendar or clock popup; dates must be typed with slashes and times with a
  colon.
- Departure date and time, and a cut pass on the bus change (15 Dec 2026, fifth).
  - **Cut pass.** `ActivityRow` moved out of `DriveSheet` into
    `client/src/components/TravelControls.tsx` and is used by both the plan sheet and the
    no-route sheet, removing the duplicated chip markup added with the bus change. The no-route
    heading is back to two cases ("No route on this map" for every mode except public transport).
    The Torquay bus test now checks route 52 and the Beach Rd stop instead of a loose regex. The
    short-trip caption says "train, tram, bus or coach". A stale "(up to 400 each side)" line in
    the earlier pass notes is corrected. Everything else in the bus change is used and stays
    (folder→mode table, (folder, route id) key, no stop cap, error text). The no-route error now
    also carries the saved-timetable window note when the chosen date is outside it.
  - **Picker.** `client/src/data/transit.ts` adds `LeaveAt` ({ ymd, minutes }) and small helpers:
    `melbourneTimeOn` (date + minutes → day type and weekday), `formatYmdWeekday`,
    `inputDateToYmd`/`ymdToInputDate`, `inputTimeToMinutes`. `TravelControls.tsx` adds
    `LeavePicker`: native date and time inputs with a "Leave" label and a "Now" button shown only
    when a later departure is chosen. `MapScreen` keeps `leaveAt` (null = leave now) and a ref so
    `plan()` uses `melbourneTimeOn(ymd, minutes)` when set; changing it replans in place, and a
    new destination, an invite or closing the plan resets it to now. The picker sits under the
    caption in the Public transport plan sheet and also on the no-route sheet when Public
    transport is selected, so a time with no service can be changed without closing. With a
    chosen time the caption reads "Leaves at 10:00 on Sat 19 Dec 2026. Times are from the saved
    Saturday, 19 Dec 2026 timetable…", and "Now" returns to "Leaves now at …".
  - **Verified.** 71 Node tests pass (2 new groups: date/time helper parsing including 30 February
    and 24:00; planning for a chosen date and time — Saturday 10:00 Torquay train + bus 52 and
    weekday 20:00 Geelong train — plus the window note on a no-service error; Torquay bus
    assertions tightened). `npm run build` writes cache `michi-shell-86b3b242cc9d` (18 files). In
    the cloud browser: Torquay with Public transport at 20:16 showed "No public transport route"
    with the Leave picker (date 2026-12-15, time 20:16); set date to 2026-12-19 and time to
    10:00 → "about 2 h 33 min · arrive 12:33", caption "Leaves at 10:00 on Sat 19 Dec 2026.
    Times are from the saved Saturday, 19 Dec 2026 timetable.", walk 1.8 km to Southern Cross
    Station, Geelong train 10:30→11:44 Marshall Station, bus 52 12:02→12:29 Letham Lane/Beach Rd,
    walk 320 m to Torquay, with the Now button; time 23:30 → error sheet kept the picker; back
    to 10:00 → plan returned; "Now" reset to the live clock and hid the button.
  - Artifacts: `client/src/components/TravelControls.tsx`,
    `client/src/data/transit.ts`, `client/src/screens/{DriveSheet,MapScreen}.tsx`,
    `client/src/styles/app.css`, `client/tests/transit.test.ts`,
    `replica/build/shots/final-pt-leave.png`.
- City and town buses (15 Dec 2026, fourth): GTFS folder 4 (metropolitan and regional town buses)
  is now in the timetable fixture and the planner.
  - `scripts/build-pt-fixture.py` reads folders 1, 2, 3, 4, 5 and 6; routes are keyed by
    (folder, route id) so folder 4 and folder 6 bus routes cannot collide. Folder 4 adds 742
    routes, 22,602 stops in the feed and 27,171 weekday trips (57,487 trips on the three chosen
    days) → 5,173 patterns. Build takes 35 s; the fixture is now `victoria-transit.json` 1,057
    routes (949 bus, 53 coach, 31 train, 24 tram), 28,271 stops, 7,016 patterns, 5.0 MB (was 315
    routes, 5,910 stops, 1,843 patterns, 776 KB).
  - `client/src/data/transit.ts` no longer caps access/egress stops at 400: all stops within
    2.5 km are used (510 around the CBD start, up from 335 before buses), so the coach terminal
    and railway stations are reached alongside bus stops. Error text and the Public transport
    activity note now say trains, trams, city and town buses, and regional coaches. Header text
    updated. No other planner rule changed: one ride or one change, 2-minute buffer, walking legs
    straight-line × 1.2 at 4.8 km/h, walk-only short trips.
  - `MapScreen` error sheet now shows the travel-mode chips (it previously hid them when the
    car route failed), so a destination with no driving road in the fixture (Torquay, Warburton)
    can be switched to Public transport, Mountain bike or Walk from that sheet. Heading reads
    "No route for this mode" for bike/walk failures.
  - **Verified** in Node probes: from the CBD, Torquay by Geelong train to Marshall Station then
    bus 52 (154 min, arrives 11:34); Warburton by Lilydale train then bus 683 to Warburton Post
    Office (172 min); Healesville by Lilydale train then bus 685 (110 min); Ocean Grove bus 56,
    Leopold bus 32, Gisborne bus 74, Melton train to Sunshine/Albion then bus 456 (97 min),
    Kilmore train to Kilmore East then bus; weekday, Saturday and Sunday plans all use buses
    where they run. Planner load+index 143 ms, plans 74–190 ms. In the cloud browser: searched
    Torquay, the Car sheet said "No route on this map" with the mode chips, switched to Public
    transport → "about 2 h 20 min · arrive 22:24": walk 1.8 km to Southern Cross, Geelong train
    20:35→21:50 Marshall Station, walk 90 m, Bus 52 21:56→22:20 Letham Lane/Beach Rd, walk 320 m
    to Torquay; map showed the train line and four numbered pins. New service-worker cache
    `michi-shell-bf35cbd0163c` (18 files) holds the 5.0 MB timetable.
  - **Tests:** 69 Node tests pass (1 new: city and town buses reach places beyond the rail lines —
    Torquay bus 52, Warburton bus 683, Healesville bus 685, Melton bus 456; the Geelong train test
    now accepts boarding at Southern Cross or Footscray and checks > 900 routes, > 20,000 stops,
    > 700 bus routes and route 200 present).
  - Artifacts: `scripts/build-pt-fixture.py`, `client/public/fixtures/victoria-transit.json`,
    `client/src/data/{transit,activity}.ts`, `client/src/screens/MapScreen.tsx`,
    `client/tests/transit.test.ts`, `replica/build/shots/final-pt-bus.png`.
- Outdoor trails and public transport (15 Dec 2026, third): real bike trails, cycleways, tracks and
  footpaths from OpenStreetMap, plus an offline public transport planner.
  - **Trail data.** `scripts/fetch-victoria-trails.py` reads a Victoria OpenStreetMap PBF
    (pyosmium; Overpass is blocked from this VM) and writes `victoria-trails.json` (286,719 ways,
    7,066 named trails, 10.1 MB: encoded polylines, kind index, flag bits for rough / no bikes /
    no walkers / one-way / reversed, names table) and `victoria-trail-heads.json` (1.2 MB search
    index of named trails ≥ 2 km). It keeps cycleways, paths, footways (when named or open to
    bikes), steps, bridleways, pedestrian streets, usable tracks, and primary–tertiary and
    unclassified connector roads; no motorways, no residential streets. Both files are precached
    by the service worker. `client/src/data/trails.ts` decodes them into road features (for
    routing) and off-road lines (for the map layer), and named trails become search results with
    kind `trail` ("Warburton Rail Trail · Cycleway, Victoria").
  - **Riding and walking.** `client/src/data/fastgraph.ts` builds a compact numeric graph
    (403,536 nodes, 484,286 chain edges; ~1.4 s and ~600 MB RSS in Node) with only junctions and
    way ends as nodes and typed-array adjacency, so statewide routes take 60–280 ms instead of
    seconds. Rules: no motorways for any active mode; mountain bikes skip footways that are not
    shared and one-way streets against the flow; road bikes also skip rough tracks and steps;
    walkers skip barred paths and may walk against one-way streets; off-road edges are weighted
    0.7 / 0.85 / 0.8 so rides and walks prefer trails up to ~40% longer than a main-road line
    (metres and time reported are true length). `RouteResult.offroadM` feeds the sheet's
    "Off-road" stat. Automatic 16 / 22 / 5 km/h paces unchanged; activity notes now say trails are
    preferred to main roads. `MapScreen` uses the compact graph for non-car routes outside the
    CBD, the existing CBD graph for street destinations, and draws trail lines once loaded.
  - **Public transport.** `scripts/build-pt-fixture.py` builds `victoria-transit.json` (776 KB;
    315 routes, 5,910 stops, 1,843 patterns) from the official PTV GTFS Schedule feed (folders 1
    regional train, 2 metro train, 3 tram, 5 regional coach, 6 regional bus; CC BY 4.0) with one
    representative weekday, Saturday and Sunday (Tue 15, Sat 19, Sun 20 Dec 2026; feed valid
    9 Dec 2026 – 14 Mar 2027). `client/src/data/transit.ts` plans at the current Melbourne time:
    direct ride or one change (same stop or ≤ 200 m walk, 2-minute buffer), walking legs
    straight-line × 1.2 at 4.8 km/h, walk-only plans when the destination is within 2.5 km and no
    ride is quicker, all stops within 2.5 km (the 400-stop cap was removed when buses were
    added; see the fourth-pass notes above). New "Public transport" activity chip;
    `DriveSheet` shows arrive time, each leg (mode, line, towards, board/alight times and stops,
    "Change at …" when a change is at the same station), walking and on-board distance, timetable
    date label, and attribution; `MapScreen` draws the line and numbered stop pins.
  - **Verified** in the Node tests and in the cloud browser (built app on the relay): Mountain
    bike to Warburton Rail Trail 40.0 km / 2 h 30 min / 12.8 km off-road (was 37.6 km with 0.6 km
    off-road before trail preference); Walk to Main Yarra Trail 2.2 km / 27 min / 1.4 km off-road;
    to towns: mountain bike Geelong 82.2 km (38.1 km off-road), Ballarat 118.8 km (28.9), Bendigo
    169.3 km (71.2), Warburton 73.7 km (46.9), Bright 292.6 km (124.5); road bike Geelong 81.5 km
    (24.7 km sealed path); walk Geelong 82.0 km (37.9 km paths). Public transport from the CBD:
    Geelong about 1 h 46 min (walk 250 m, Sunbury train to Sunshine, change, Geelong train to
    Geelong Station, walk 850 m); Bright via Seymour train to Wangaratta then coach; Mildura via
    Bendigo train then coach; Mansfield and Torquay by coach; Exhibition Street walk-only 4 min.
    Offline reload with the relay stopped showed the Offline notice and planned both a mountain
    bike ride to Warburton Rail Trail (12.8 km off-road) and the Geelong train plan from the
    saved trail and timetable files. Fixed a builder bug found in the browser check: pattern
    groups with the same stop shape overwrote each other and dropped evening trains (e.g. the
    22:45 Geelong train); each group is now kept, and trips leaving after midnight are skipped.
  - **Tests and checks.** 68 Node tests pass (19 new: 8 trails/fastgraph in `tests/trails.test.ts`,
    10 transit in `tests/transit.test.ts`, 1 invite round-trip for trail kind `r` and activity
    `pt`); contrast 46 pairs 0 failing AA, iOS icon `--check` and workflow check pass; `npm run
    build` writes `sw.js` with 18 cached files (new cache `michi-shell-e881ce5f79de`). Invite
    links now carry trail destinations (kind `r`) and the `pt` activity.
  - Artifacts: `scripts/fetch-victoria-trails.py`, `scripts/build-pt-fixture.py`,
    `client/public/fixtures/victoria-{trails,trail-heads,transit}.json`,
    `client/src/data/{trails,fastgraph,transit}.ts`, `client/src/data/{network,activity,streets,
    invite}.ts`, `client/src/map/{style,useMap}.ts`, `client/src/screens/{MapScreen,DriveSheet,
    SearchResults}.tsx`, `client/src/components/icons.tsx`, `client/src/styles/app.css`,
    `client/tests/{trails,transit,activity,invite}.test.ts`,
    `replica/build/shots/final-{mtb-trail,walk-trail,pt-geelong,offline-pt}.png`.
- Follow-up pass (15 Dec 2026, second): remembered names, optional accounts, dark mode and travel
  activities.
  - **Name memory.** `rememberedName()` in `client/src/data/group.ts` saves the fallback name the
    first time a person hosts ("Driver") or joins by invite link ("Guest"); `MapScreen` uses it in
    `openInvite`/`applyInvite`, renames save, and a signed-in account's name wins and is saved.
    Reopening your own invite link after a reload now shows "Driver"/your name instead of "Guest".
    Verified in the cloud browser: host name saved on opening Invite, own link reopened after a
    reload showed "Driver YOU HOST", renamed to Mat, reloaded again and still "Mat".
  - **Accounts (optional, self-hosted).** `relay/auth.mjs` (Node built-ins only) adds email +
    password accounts (scrypt hashes, 30-day HttpOnly SameSite=Lax cookie) and Google/Facebook
    OAuth; accounts and sessions persist in `relay/.data/accounts.json` (git-ignored,
    `ACCOUNTS_FILE` overrides). Endpoints: `GET /api/auth/config`, `POST
    /api/auth/register|login|logout`, `GET|PATCH /api/auth/me`, `GET
    /api/auth/oauth/:provider/start|callback`. Google turns on with `GOOGLE_CLIENT_ID` +
    `GOOGLE_CLIENT_SECRET`, Facebook with `FACEBOOK_CLIENT_ID` + `FACEBOOK_CLIENT_SECRET`;
    `PUBLIC_URL` sets the OAuth redirect base. New `AccountSheet` (opened from the person button
    in the search bar; initials when signed in) creates an account, signs in/out, renames you and
    holds the Appearance control. Without provider keys the Google/Facebook buttons show disabled
    with a note naming the env vars. An account stores name + email only; garage and settings stay
    on the device. Verified: create, rename, sign out, wrong password message, sign in, session
    kept across reload, name "Mat Rider" carried into a reopened group invite link.
  - **Dark mode.** `tokens.css` `[data-theme="dark"]` block, `tokens.json` `color-dark` /
    `pairs-dark`, `contrast.py` checks both themes (45 light + 46 dark pairs, 0 failing AA),
    `client/src/data/theme.ts` (Auto / Light / Dark in localStorage, follows the device on Auto,
    updates `meta theme-color`), night map palette + `applyMapTheme` in-place repaint in
    `client/src/map/style.ts`/`useMap.ts`, a sun/moon FAB and the Account sheet's Appearance
    control. Text/icons on light surfaces moved to `--primary-ink`, fills stay `--primary`; new
    roles `--danger-fill`, `--on-sign`. Verified: toggle + reload persistence, dark map and
    sheets, Auto/Light/Dark control.
  - **Travel activities.** `client/src/data/activity.ts` (Car, Mountain bike 16 km/h, Road bike
    22 km/h, Walk 5 km/h); `network.route` options `noMotorways` + `fixedSpeedKph`; `DriveSheet`
    "Travel by" chips, non-car hides speed limits/back-roads/fuel and shows pace + "Motorways
    left out"; `MapScreen` replans on change, fuel/popup only for Car; invite v3 carries the
    activity (v1/v2 still open). Verified on Exhibition Street: Car 1 min, Mountain bike 2 min,
    Road bike 1 min, Walk 5 min; Geelong by Mountain bike shows the honest no-route message
    because the saved roads there are motorways. 49 Node tests pass (13 new: 6 accounts, 4
    activities, 2 theme/name, 1 invite v3).
  - Artifacts: `relay/auth.mjs`, `relay/server.mjs`, `.gitignore`, `client/src/data/{account,
    activity,theme,group,invite,network}.ts`, `client/src/screens/{AccountSheet,DriveSheet,
    InviteSheet,MapScreen}.tsx`, `client/src/map/{style,useMap}.ts`, `client/src/components/icons.tsx`,
    `client/src/styles/{tokens,app}.css`, `client/index.html`, `client/tests/{account,activity,
    theme,invite}.test.ts`, `replica/design/{tokens.json,contrast.py}`, `replica/final-plan.md`
    section "Accounts, dark mode and travel activities", `replica/build/shots/final-*`.
- Live group drives (15 Dec 2026): friends who open an invite link now join a live group drive
  through a new self-hosted relay, `relay/server.mjs` (Node built-ins only, no accounts, no
  database, no third-party service; rooms in memory). Invite version 2 carries a room code; the
  first share creates the room and joins the host. `client/src/useGroup.ts` streams room state
  over Server-Sent Events and sends your position (browser location when allowed, otherwise the
  route start), stop requests and votes. Friends appear on the map as coloured initials pins with
  names; the drive sheet header shows a group chip with the member count; the new `GroupSheet`
  lists who is live, lets you change your name, shows open stop requests with Accept/Decline
  buttons and vote counts, and keeps a short decided history. `MapScreen` has a stop picker on
  the map (Lookout, Fuel station, Food, Stop; the pin snaps to the route and shows the distance
  along it), sends requests (`POST /api/group/:room/request`) and votes (`.../vote`). Accepted
  stops are drawn on the map and listed in the drive sheet under "Stops from the group". The
  requester gets a popup with the result, including "Stop request declined — More people
  declined your … stop than accepted it" with the tally. Vote rule (`relay/decide.mjs`):
  accepted when accepts ≥ declines, declined when declines > accepts; settles when everyone
  other than the requester has voted or earlier when the missing votes cannot change the
  result. The service worker skips `/api/`; online only. `client/vite.config.ts` proxies `/api`
  in dev/preview; `npm run relay` starts the relay. Verified in the built app served by the
  relay: host + three other members (one injected per-member client, three as simulated members
  using the real endpoints), live positions both ways, stop request declare/accept/decline
  paths including requester popups, votes on another member's request, joining by invite link,
  offline fallback with the relay stopped and rejoin when it returns. 36 Node tests pass (12 new:
  vote rules, snapping, relay end to end, invite v2). Artifacts: `relay/decide.mjs`,
  `relay/server.mjs`, `client/src/data/group.ts`, `client/src/useGroup.ts`,
  `client/src/screens/{GroupSheet,GroupAlert,MapScreen,DriveSheet,InviteSheet}.tsx`,
  `client/src/data/invite.ts`, `client/src/map/useMap.ts`, `client/src/components/icons.tsx`,
  `client/tests/{group,invite}.test.ts`, `client/scripts/sw-template.js`, `client/vite.config.ts`,
  `client/package.json`, `client/src/styles/{tokens,app}.css`, `replica/design/tokens.json`,
  `replica/build/shots/final-group-*.png`, `replica/final-plan.md` §4 "Live group drives".
- New visual direction "Michi Daylight" (15 Dec 2026, after the user asked for a distinct
  look, not a dark dashboard): the web app is now a sunlit paper map. Warm off-white map with
  white streets, pale-yellow through-roads and orange motorways; cobalt route with a red
  destination pin; cobalt "you" dot; white floating search pill (with a new winding-road brand
  mark), white chips and round white map buttons (the amber Report pill was removed on
  16 Dec 2026); white bottom sheets
  with a drag handle, 24px top corners, condensed 26px titles, tinted fact cards (speed limits,
  switch row, fuel card with two number tiles, stop cards with amber numbered signs), amber
  warning cards, green "tank covers it" card, blue pill primary buttons and tonal-blue secondary
  buttons. Redesigned garage (active car card, blue Add links) and invite sheet. Tokens, contrast
  pairs (36 pairs, 0 failing AA), DESIGN.md, the design specimen and the page `theme-color` are
  updated. The offline notice now hides while a sheet is open, because the sheet carries its own
  offline note; this stops it covering the destination pin and the route. Verified in the built
  app at 390×844: home, search results, fuel popup, drive sheet (top and scrolled), invite,
  garage and car search; then with the preview server killed: boot, map, notice, Mildura drive
  with fuel stop, speed limits and disabled Invite, and garage search from cache. 24 tests pass.
  Files: `client/src/styles/tokens.css`, `client/src/styles/app.css`, `client/src/map/style.ts`,
  `client/src/map/useMap.ts`, `client/src/components/icons.tsx`, `client/src/screens/*`,
  `replica/design/tokens.json`, `DESIGN.md`, `client/public/design/index.html`,
  `client/index.html`, screenshots `replica/build/shots/final-look-*.png`.
- Offline mode for the web client (15 Dec 2026 follow-up): the production build writes a service
  worker (`client/scripts/build-sw.mjs` + `sw-template.js`, run by `npm run build`) that saves the
  page, JS, CSS, fonts and all five fixtures (15 files) under a content-hash cache name. Pages are
  network-first with the saved page as fallback (also on proxy error answers); assets and data are
  cache-first with `ignoreVary` so `Vary: Origin` from a proxy cannot hide the saved copy.
  `App.tsx` tracks real network state (online/offline events + a HEAD probe every 20 s and on tab
  visible, so dead internet behind live Wi-Fi is detected). Offline the app shows a notice,
  disables the Invite buttons with a note above the footer and closes an open invite
  sheet; search, drive planning, garage, fuel popup and fuel stops keep working from the saved
  copy. The drive sheet now shows the speed limits the route uses (`speedLimits` on the route
  result, "Speed limits on this drive: 40, 50, … km/h"). Verified in the built app with the
  preview server killed: reload boots from cache, the map renders, Mildura plans with its popup
  and fuel stop, garage search works; after the server returns, an online event restores online
  state and invites. Fixed on the way: the production build had no MapLibre worker (blank map;
  now `?url` import + `setWorkerUrl` and the worker is precached). 24 Node tests pass; build,
  contrast (22 pairs, 0 failing), icon `--check` and workflow check pass.
  Artifacts: `client/scripts/build-sw.mjs`, `client/scripts/sw-template.js`,
  `client/src/App.tsx`, `client/src/main.tsx`, `client/src/map/useMap.ts`,
  `client/src/data/network.ts`, `client/src/data/geo.ts`, `client/src/screens/{DriveSheet,MapScreen}.tsx`,
  `client/tests/service-worker.test.ts`, `replica/build/shots/final-offline-*.png`,
  `replica/final-plan.md` §4 "Offline mode".
- Final pass on the web client (15 Dec 2026), after the user asked for a plan, a comparison with
  current map apps, car-enthusiast features from real posts, and a clean-up: garage of real
  Australian cars (Green Vehicle Guide, 14,246 variants 2004–2026), drive plan built around the
  active car (fuel type, official L/100 km, driver-entered tank, range, litres, cost), popup when
  one tank cannot cover the drive, fuel-stop planner with real Victorian prices (cheapest
  reachable station selling the car's fuel, fills to full or just enough, failure reason when
  none is reachable), station badges on the map, invite links (`#drive=` in the hash, same drive
  for whoever opens it), Victorian motorway/trunk network and 187 towns for long drives,
  "Prefer back roads", drive sheet capped at 58 % with the route fitted above it. 22 Node tests
  pass; contrast (22 pairs, 0 failing), icon `--check` and workflow check pass.
  Artifacts: `replica/final-plan.md` (comparison, sources, final steps, limits),
  `client/src/data/{geo,network,fuel,cars,invite,garage,streets}.ts`,
  `client/src/screens/{DriveSheet,FuelAlert,GarageSheet,InviteSheet,MapScreen}.tsx`,
  `client/tests/`, `scripts/fetch-{victoria-roads,fuel-prices,vehicles}.py`,
  `client/public/fixtures/{victoria-highways.geojson,victoria-towns.geojson,fuel-prices.json,vehicles.json}`,
  `replica/build/shots/final-*.png`.
- Stage 1 `replica-recon`: sources table, 18 screens, 8 flows, component list, inferred data
  model, 78-row feature matrix, complaint analysis.
  Artifacts: `replica/recon.md`, `replica/features.csv`, `replica/complaints.md`, `replica/skipped.md`.
- Stage 2 `replica-architect`: version lock with sources, stack table, 16-table PostGIS schema,
  41 API routes mapped to recon flows, 7 background jobs, "parts that bite", M0–M8 build order,
  risks, decisions resolved.
  Artifacts: `replica/architecture.md`, `replica/schema.sql`.
- Stage 4 `replica-build` (in progress): client scaffolded on pinned versions (Vite 8.3.8, React
  19.3.1, MapLibre GL JS 6.19.0, pmtiles 4.5.0, `npm install` done, `npm run build` passes).
  M1 vertical slice started: S01 map and S02 search, both reviewed in the cloud browser at 390 px
  against `DESIGN.md`. The map draws a real OSM extract of Melbourne CBD/Southbank (1013 ways,
  ODbL, 2026-11-27) fetched by `scripts/fetch-fixture-osm.py`.
  Artifacts: `client/`, `client/public/fixtures/melbourne.geojson`, `replica/build/shots/`.
- Phase 3 iOS client, written and awaiting a Mac: native SwiftUI + MapLibre Native 7.1.0 + the
  approved valhalla-mobile 0.6.6, routing offline from a region pack, background navigation with
  the screen locked, spoken guidance, off-route rerouting, speed sign, pack import/verify/export/
  delete, build-expiry countdown, diagnostics log. Plus the macOS unsigned-IPA workflow and the
  sideloading and airplane-mode test guides.
  Artifacts: `ios/` (24 Swift files, `project.yml`, docs), `.github/workflows/ios-ipa.yml`.
- Phase 3 iOS review pass. The driving screen draws the active pack's basemap: it was asking
  MapLibre for a nil style, which is its networked demo style, so guidance ran over server tiles
  or nothing. `RouterStore` builds one Valhalla engine per pack, off the main thread, shared by the
  preview sheet and the session instead of mapping the tiles twice. `MapView` keeps the last route
  and camera intent and reapplies both when a style finishes loading, reuses an existing source and
  layer instead of adding duplicates, and no longer resets zoom on every redraw. Two force-unwraps
  removed, step index clamped. A failed reroute or a lost engine now replaces the turn card
  with the reason, a retry button when retrying can work, and no claim of "finding a way back".
  RouterStore and the map coordinator were cut back afterwards (no weak-self dance, no cached
  source, one layer table instead of two copies). Still uncompiled — see Broken.
- Phase 3 pre-build gate: iOS on-device routing report, written for approval before any iOS code.
  Decision: Valhalla via `Rallista/valhalla-mobile` 0.6.6 (MIT, 21.39 MiB XCFramework, iOS 16.4+),
  with MapLibre Native iOS; the Organic Maps/CoMaps core is rejected as an app, not a library.
  Artifacts: `replica/ios/routing-report.md`. No iOS code until the user approves.
- Stage 3 `replica-design`: `DESIGN.md` (direction, palette, type, spacing, radius, icons, motion,
  ten anti-patterns), tokens as JSON + CSS, component specs, and a rendered primitives specimen
  reviewed twice in the cloud browser at 390 and 430 px.
  Artifacts: `DESIGN.md`, `replica/design/tokens.json`, `replica/design/contrast.py`,
  `replica/design/components.md`, `replica/design/shots/`, `client/src/styles/tokens.css`,
  `client/public/design/index.html`.
- Phase 3 iOS VoiceOver pass. The turn card speaks once per fix and deliberately does not poll
  (`.updatesFrequently` would re-read a full sentence every second against the spoken instruction);
  the failure card speaks one plain sentence, never the engine's own message; the map has one
  "Centre on me" stop that says where it moved to or that there is no fix yet; the route sheet
  speaks the arrival time ("Arrive 14:32") and the driving bar shows it; pack rows describe
  themselves as one stop with the pack named in every button; each diagnostics log line is one
  stop. 16 checks, in order, in `ios/TEST-PROTOCOL.md` §6.
- Phase 3 iOS pre-build call review, one call at a time against upstream headers and sources:
  `SHA256.hex(of:)` — a type that does not exist, in pack import and pack verify — became
  `Digest.sha256Hex(of:)`; the engine now gets a config file per pack instead of the library's
  default name, which every instance shares while `RouterStore` can hold two engines; the generated
  `Info.plist` exclusion was added, then removed on review: XcodeGen never adds an `Info.plist` to a
  build phase, so it was dead config; `import UIKit` added to `MapView` for `UIColor`. The fonts and
  the launch colour are now declared rather than inferred: `Michi/Fonts` is pinned to the resources
  phase, `Assets.xcassets` carries `LaunchBackground` (#0B0E0F, the ground colour), and
  `UIStatusBarStyle` moved out of the inert `INFOPLIST_KEY_` build setting into the plist, where it
  lights the status bar over that launch colour. `AppIcon.appiconset` holds one 1024 icon, drawn with
  the theme tokens by `ios/tools/make-app-icon.py` rather than rendered as a picture: an
  axis-aligned Z route in amber from a green origin dot to an amber destination dot, stroke about a
  tenth of the canvas, round caps and joins, nothing in the corners iOS masks. The destination dot
  is larger than the stroke and overhangs the end of the top bar, because at 20 px a dot of the
  route's own weight read as a thickening of the bar rather than a destination. The tool writes the
  PNG, exits non-zero from `--check` unless the committed PNG is what it draws, writes 20/29/40/60
  proofs with `--proof`, and warns when geometry drifts past the mask's corner radius. The iOS
  workflow runs `--check` before it generates the project, so a hand-edited or stale icon fails
  the build instead of shipping quietly; `--check` also fails when `Contents.json` points at
  another file, when the target stops naming `ASSETCATALOG_COMPILER_APPICON_NAME: AppIcon`, or when
  the PNG gains an alpha channel — the three ways a correct-looking icon still ships blank. A cheap
  `ubuntu-latest` job runs that same check on pull requests and on pushes to `main` touching `ios/`
  — the macOS archive job stays on tags and manual runs — so a hand-edit that skips a pull request
  still fails fast, and that job also runs the tool's `--self-test`, so the opacity and palette rules
  are enforced on every run rather than demonstrated by hand. `ios/tools/check-workflow.py` reads
  the job graph and fails the build if `unsigned-ipa` stops declaring `needs: asset-check`,
  re-runs the tool, or loses its tags-or-manual guard.
  The launch colour is checked the same way: the `LaunchBackground` colourset must
  still equal `Theme.bg` and the plist must still name it, because a colourset nothing points at
  launches in the wrong colour as quietly as a stale icon ships blank. The
  switchback it replaces was checked at those sizes and failed at 20 px — two bends and two dots
  collapsed into one smear and 29 px was marginal — which is why the mark lost a bend and gained
  weight. The target names `ASSETCATALOG_COMPILER_APPICON_NAME: AppIcon` explicitly so actool cannot
  skip it. Confirmed against valhalla-mobile 0.6.6 sources:
  `ValhallaConfig(tileExtractTar:)`, `Valhalla(_:configName:)`, `route(rawRequest:)`; against
  MapLibre 7 headers: `attributionButtonPosition`, `logoView`, `setCenter(_:zoomLevel:animated:)`.
- Phase 3 iOS search. The pack's `places.json` is read at last: `PlaceIndex` folds each name
  once at load (case, accents, punctuation), ranks matches by where in the name they start,
  then nearest, then alphabetical — the order the web client uses — and shows at most eight.
  `SearchScreen` replaces the old "there is no search field" note with a real field: it says
  when the pack has no index or the file will not read, only searches from two letters, and
  hands the picked place to the existing route preview, which now shows the place's name
  instead of a coordinate. `scripts/make-place-index.py` writes the format from an OSM
  extract (80 street names from the committed Melbourne fixture), so search has something
  real to read before the pack builder exists. The decoded index is kept per pack by
  `PlaceIndexCache`, keyed by the file's size and modification date so a re-import is never
  served stale, and the copy says street names because that is all the index holds.
  `ios/TEST-PROTOCOL.md` §7 is the check for what this environment cannot run: two letters
  before any result, a pack with no `places.json`, folding of case, accents and punctuation,
  and a second opening of the sheet decoding the file only once.
  Artifacts: `ios/Michi/Packs/PlaceIndex.swift`, `ios/Michi/UI/SearchScreen.swift`,
  `scripts/make-place-index.py`.
- Phase 3 iOS search review, reading for what a compiler would catch. The result list moved
  out of a computed property into `@State` recomputed on query change only, because deriving
  it in `body` re-scanned the whole index on every location publish; the refresh hangs off
  `task(id:)` because `onChange(of:perform:)` is deprecated in the iOS 17 SDK and its
  replacement needs iOS 17. `PlaceIndex` lost an unused `packID`.
- Phase 3 iOS strict-concurrency pass on the search files. `SearchScreen` is `@MainActor` for
  the whole type, not just `body`: a global-actor-isolated type is implicitly Sendable, which
  is what lets the `@Sendable` `.task` closures capture the view, and it keeps every `@State`
  write on the main actor. `PlaceIndexCache` is an `actor` rather than a lock-guarded
  `@unchecked Sendable` class — no unchecked conformance to justify, and no lock held across
  the decode — and it gained `forget(packID:)`, called from `PackStore.delete`, because a
  decoded index is tens of megabytes that a deleted pack would otherwise keep until the next
  search. `forget` bumps a per-pack generation rather than only clearing the slot: the actor
  is free while a decode runs, so clearing alone let the decode that was already in flight
  write the deleted pack straight back. Written for complete concurrency checking; not
  compiled with it.
- Phase 3 iOS cache review with fresh eyes, prompted by the generation guard. The guard itself
  held, but the replacement path did not use it: `PackStore.importPack` overwrites a pack's
  files and never dropped the kept decode, and the size-and-date key cannot see a re-import
  that lands in the same second at the same byte count — so the old index could be served with
  nothing to notice. Importing now forgets, as deleting does. `PlaceIndexCache` takes its
  loader as a parameter so the race can be scheduled; `MichiTests/PlaceIndexCacheTests.swift`
  holds a decode open, forgets the pack mid-decode, and asserts the finished decode was not
  kept, plus the same-key re-import case and the two eviction rules. A unit-test target and a
  scheme that runs it are in `project.yml`. None of it has run: no simulator here.
- Phase 3 iOS cache invalidation made awaitable. The forget after an import or delete was a
  spawned `Task`, so a search read the cache first and the invalidation landed afterwards;
  the stale index could still be served. `PackStore.importPack` and `delete` are `async` and
  `await` the forget before reporting success, `PacksScreen` is `@MainActor` because its
  button closures are `@Sendable` tasks that capture the view, and both call sites go through
  a task that awaits the whole operation. Reviewing the test and the loader seam alongside it:
  the seam stays internal, `shared` is still the only production instance, and the re-import
  test asserts the key collision first so the reason `forget` is needed stays visible. That
  test stamps both versions with one fixed date rather than restoring the original one: a
  sub-second round-trip through FileManager would have made it fail for the wrong reason.
- `PackStoreImportTests` drives the real `PackStore` and not just the cache: a throwaway
  pack is imported, its index searched, replaced by a pack with the same index size and
  date, and searched again the moment the import returns. `PackStore` takes its pack
  directory as an argument (default `AppPaths.packs`) so that import happens in a temp
  folder, and only the default path runs `AppPaths.ensure()`.
- Phase 3 iOS report loop, the M2 step in `Next`. Six report types (traffic, crash, hazard,
  closed road, camera, police) in a two-tap sheet reachable from the map and from the
  driving screen: tap a type, keep or change the preselected subtype, tap Add, with a
  three-second undo. `ReportOutbox` is an actor over `reports.json` in Application Support,
  so a report survives a re-sign, and it applies the three rules that keep a queue useful:
  one per type per spot per minute, four per ten minutes, two hundred kept. Coordinates are
  rounded to three decimals — about 100 m — before they are written, per the architecture's
  privacy rule. Nothing is sent, because there is no server in this build: the saved card
  and Settings → Reports both say the report is on this phone, and Settings carries the
  count. Police reports are the one type a region can hide, via a switch in Settings.
  `ReportOutboxTests` covers persistence across instances, the rounding, both refusals, undo
  and the cap, and what a damaged `reports.json` adds: a queue that cannot be read is never
  reported as none, and an add over one refuses rather than saving an empty queue over it.
  The unreadable file is moved to `reports.unreadable-<epoch>.json` beside the queue, so the
  only thing lost is the name `reports.json`; the sheet reads the queue as it opens and names
  the file it kept before the type menu, so the news does not cost a tap, and the next report
  starts a new queue. The reads throw for the same reason a read would otherwise be the
  overwrite one step later: a `count()` returning 0 over a file it could not parse.
  TEST-PROTOCOL §8 is the on-device check. Not compiled: see Broken.
  The sheet and the Settings section take the outbox as a parameter defaulting to `.shared`,
  the same seam as `PackStore`'s cache, so a test never reaches into the app's queue. Review
  cut what the loop did not use: `clear()`, two initialiser parameters no caller passed, the
  `Equatable` and `Hashable` and `Identifiable` conformances nothing compared or iterated, a
  submitting flag the duplicate rule already covers, and two notice states collapsed into
  one so the sheet cannot show a stale one.
- The report-queue tests run without a Mac. `ios/tools/linux-probe.sh` builds a throwaway
  Swift package from the four app files the tests read plus a two-type `CoreLocation` stub,
  copies the test file, and runs `swift test`; `ios/tools/README.md` has the Swift 6.2 install
  steps. The copies are the real sources, so the probe cannot pass on a copy that has drifted.
  Run under Swift 6.2 on Ubuntu 24.04: 9 tests, 0 failures, and `--filter` is passed through.
  First real run of these tests — but not in a simulator, and SwiftUI still needs a Mac.
- A `compile` job in `.github/workflows/ios-ipa.yml`: on `ios/` changes in pull requests and
  branch pushes it generates the project and runs `xcodebuild build-for-testing` on `macos-15`
  for the app and `MichiTests`, unsigned, against a generic simulator destination that needs no
  booted device. Tags and manual runs are excluded because `unsigned-ipa` builds the same tree
  on both; it needs `asset-check`, so a stale icon still fails before a Mac is booked. This is what stops the uncompiled tree
  growing unnoticed — once it has run. It has not (see Broken), so today it is a check that
  will happen rather than one that has happened.

- iOS guidance pass (23 Dec 2026), after the `995d07c` IPA was published. Testing
  `NavigationSession` on Linux with synthetic fixes showed the turn card counting from the
  start of the stretch the car was already on: the distance to the maneuver stayed 0 for the
  whole trip, the card named the road behind the driver, and no approach announcement ever
  fired. Fixed in `NavigationSession.swift`: the step is now the first maneuver whose
  `beginShapeIndex` lies ahead of the car's projected position (the action Valhalla attaches
  to that index), the distance is measured to that index and counts down, and the final
  arrival maneuver is not shown as a step — on the last stretch the card reads "Continue to
  your destination" with the distance to the destination, and arrival fires within 40 m
  there (25 m while a turn is still ahead). Voice: the first instruction is spoken at Start,
  and approach announcements use the step's own phrase (they used the next maneuver's
  phrase). `RouteModels.swift` now decodes `verbal_pre_transition_instruction` for the spoken
  line instead of `verbal_post_transition_instruction` ("Continue on… for 2 km" describes the
  road after the turn, not the turn). `NavigationScreen.swift`: "Then" clauses lower only the
  first letter, so street names keep their capitals. `SettingsScreen.swift`: "Set Home/Work
  here" without a fix now says so instead of doing nothing. `MapScreen.swift`: a "No location
  yet" notice clears when the first fix arrives. `PackStore.swift`: a pack id is checked to be
  a plain folder name before it is used as one (and unsafe ids are skipped on reload).
  New `MichiTests/NavigationSessionTests.swift` (4 tests) and one pack-id test in
  `PackStoreImportTests.swift`. Checks: Swift 6.2 Linux probe (16 non-UI app files, 4 test
  files, stub Apple modules) built and passed 19 tests, 0 failures; the voice announcements were observed with a recording `AVSpeechSynthesizer`
  stub (first instruction at Start, approach phrase at 80 m in the synthetic route, arrival
  phrase at 20 m). The SwiftUI screen edits were not compiled here: the push `compile` job
  and the next `unsigned-ipa` run are the check. `ios/README.md` honest status updated for
  the 23 Dec Xcode build and published IPA.

- iOS pass 2 (23 Dec 2026): guidance and route-line tests on the Linux probe. New
  `MichiTests/RouteGeometryTests.swift` (9 tests) pins Valhalla's six-digit polyline decoding
  against an independent encoder (plus the five-digit reference sample) and the geometry the
  session asks on every fix: nearest vertex index, distance along the line, distance off it,
  the projection of a point beyond the destination, the single-point line, and the
  look-ahead interpolation. All passed with the real `Polyline` and `RouteGeometry`, no bug
  found there. One UI bug fixed in `RoutePreviewSheet.swift`: opening the route sheet before
  the first GPS fix showed "Michi does not have a location fix yet" and stayed on it even
  after a fix arrived, because `.task { plan() }` runs once. It now remembers that it is
  waiting for a fix and plans again when the first fix arrives. Probe: 16 non-UI app files
  and 5 test files, 28 tests, 0 failures. The sheet change was not compiled here (no Mac);
  the push `compile` job and the manual `unsigned-ipa` run are the check.

- iOS pass 3 (23 Dec 2026): place search tests and a builder/site check from upstream
  sources. New `MichiTests/PlaceIndexTests.swift` (7 tests) pins what `SearchScreen` promises:
  one letter or blank/punctuation queries return nothing, case/punctuation/accents fold
  ("st kilda", "ST KILDA", "st. kilda", "eglise"), a match at the start of a name beats a
  nearer one in the middle, nearer wins ties, alphabetical without a fix, at most 8 rows,
  and the subtitle picks address over kind over "Street". All passed against the real
  `PlaceIndex`; no bug found. Probe: 16 non-UI app files and 6 test files, 35 tests, 0
  failures. Checked without Docker against upstream sources: `ghcr.io/valhalla/valhalla:3.9.3`
  exists (amd64/arm64), is Ubuntu 24.04 and already carries python3, curl, spatialite-bin and
  unzip (so `valhalla_build_timezones` has what it needs); `valhalla_build_config` has the
  `mjolnir.concurrency`, `tile_dir`, `tile_extract`, `admin` and `timezone` keys the builder
  passes; `valhalla_build_extract` reads `mjolnir.tile_extract` and takes `-c` and `-v`;
  tippecanoe 2.79.0 supports `.pmtiles` output, `--force` and `--no-tile-compression`, and its
  build needs only g++/make/libsqlite3-dev/zlib1g-dev, as the Dockerfile installs.
  `scripts/make-place-index.py` and the web client's `toStreets` still agree on the dev
  fixture (all 1013 features are LineStrings, 997 named). `site/assets/page.js` and
  `site/index.html` read cleanly against the published `build.json`; the page's guide links
  point at headings that exist. No app code change in this pass.

- iOS pass 4 (23 Dec 2026): distance/duration wording and style resolution. Probing
  `Format` found two small wording bugs: 995–999 m read as "1000 m" (and "1000 metres")
  instead of "1.0 km", and whole hours read as "1 h 0 min" / "2 h 0 min" instead of "1 h" /
  "2 h". Fixed in `RouteModels.swift` (`Format.distance`, `spokenDistance`, `duration`) and
  pinned by new `MichiTests/FormatTests.swift` (8 tests), including the 9.949 km → "9.9 km"
  and 9.95 km → "10 km" boundary. New `MichiTests/PackStyleTests.swift` (3 tests) pins the
  pack style resolution: `{{BASEMAP}}` becomes `pmtiles://file://<pack>/basemap.pmtiles`, the
  resolved copy goes to `engine/style-<id>.json`, the pack's own style.json is not changed,
  `forget` re-reads a changed style, and a pack without a basemap or style yields the plain
  `#0B0E0F` ground style with no sources. All passed against the real `PackStyle`; no bug
  there. Probe: 16 non-UI app files and 8 test files, 46 tests, 0 failures. Also: the push
  `compile` job for `6ad25b4` passed (all the SwiftUI edits from passes 1–3 compiled), the
  watcher dispatched manual run 51332398108, and an old watcher that was still watching the
  cancelled `3e200ac` run was stopped so only one watcher and one dispatch remain.

- iOS pass 5 (23 Dec 2026): a late reroute answer, and export off the main thread.
  Probing `NavigationSession` with a real `ValhallaRouter` and a canned engine reply
  (`/tmp/michi-probe` only) found two bugs in the reroute completion: (1) ending a trip
  while a reroute was in flight — the late success called `start(route:)` and brought the
  trip back to `.running` with `route` set and the audio session active; (2) arriving
  while a reroute was in flight — the late success restarted guidance after "You have
  arrived". Fixed: `stop()` bumps `rerouteGeneration`, the completion acts only while
  `status == .rerouting`, and the router is reached through a `requestReroute` closure
  with a test seam (`configure(reroute:voiceEnabled:)`) so navigation tests answer a
  reroute on demand. 7 new tests in `NavigationSessionTests.swift` (11 in that file).
  Also: `PackStore.export` was called on the main actor from `PacksScreen`; it now has
  `exportAsync` (the copy runs on a detached task under `Michi Export/<id>`) and the
  screen shows "Exporting…" with Export and Delete disabled until it ends. New export
  test in `PackStoreImportTests.swift` (3 in that file). Probe: 16 non-UI app files,
  8 test files, 54 tests, 0 failures. `PacksScreen` is SwiftUI: compiled only by the CI
  compile job.

- Pass 6 (23 Dec 2026): tested the untested pieces on the Linux probe — settings file,
  active-pack fallback, pack replace, report order. Three fixes. (1) `PackStore.importPack`
  deleted the installed pack before copying the new one, so a copy that failed half way
  (full phone, folder pulled from Files) left no pack at all. It now copies into a hidden
  `.import-<id>-<token>` folder beside the pack, moves the old pack to `.replace-…`, moves
  the copy in, then removes the backup; a failure restores the old pack. (2) `AppSettings`
  decoded with the synthesised decoder, which throws on any missing key, so a file from an
  older build or hand-edited one reset Home, Work and the active pack to defaults. It now
  has a hand-written `init(from:)` with `decodeIfPresent` for every key, and `SettingsStore`
  takes an injectable file URL for tests. (3) `ReportOutbox.pending()` sorted by date only,
  so two reports added in the same second could list the older one first; ties now keep the
  later-added report on top. New tests: 4 in `SettingsTests.swift` (new file), 1 in
  `PackStoreImportTests.swift` (4 in that file), 1 in `ReportOutboxTests.swift` (10 in that
  file). Probe: 16 non-UI app files, 9 test files, 60 tests, 0 failures.
- Phase 3 iOS pass 7: provisioning profile and report types. New tests for two pieces that
  had none: `ProvisioningProfile` (the expiry plist inside the CMS envelope, and whole days
  left) and `ReportKind` (the police switch, subtypes and default, JSON round trip). One
  fix. `ProvisioningProfile.daysRemaining()` truncated toward zero, and the Settings screen
  read `days <= 0` as "This build has expired", so a profile with 11 hours left showed
  as expired. Days are now floored (0 = less than a day, below 0 = expired), the parser is
  split into `expirationDate(in:)` so it can be tested without a signed build, and the
  Settings text has a separate line for the last day. New tests: 6 in
  `ProvisioningProfileTests.swift` (new file), 4 in `ReportKindTests.swift` (new file).
  Probe: 16 non-UI app files, 11 test files, 70 tests, 0 failures. The Settings text change
  is SwiftUI: compiled only by the GitHub `compile` job.
- Web/relay pass 8, the user's ten-item issue list. (1) Residential street routing:
  `scripts/fetch-victoria-roads.py` now keeps tertiary, unclassified, residential and living
  streets (private/no-access skipped, residential simplified at 50 m) with class `residential`,
  and `network.ts` gives a class-only residential street 50 km/h (a signed limit still wins).
  Tests cover a suburban house reached along residential streets, one-way, and back-roads.
  (2) Live turn-by-turn and voice on the web map: new `navigation.ts` (pure: step advance,
  spoken bands once each, off-route after 4 bad fixes, reroute with cooldown, heading wrap) and
  `voice.ts` (speechSynthesis, en-AU, mute), wired into `MapScreen` (Start button, watchPosition,
  turn banner, remaining distance/time, reroute, End, permission and no-fix messages) and
  `useMap.follow` (centre and rotate the map to heading). 19 new tests. (3) OSM building-way
  addresses: `fetch-victoria-addresses.py` reads closed ways with housenumber + street at the
  area centroid (shoelace, degenerate rings use the mean), same filters, deduped with nodes;
  `--self-test` added. (4) iOS hardware and (5) two-phone push/sync tests: not possible here; no
  iOS code changed. (6) EV/PHEV: removed again on the user's instruction ("no electric cars"):
  the car catalogue, garage form and fuel plan are back to petrol, diesel, hybrid and LPG only;
  the relay and client sync no longer carry energy fields. (7) Freshness: new `freshness.ts`, `DataStatus.tsx` panel in `App` (age of fuel and
  timetable, stale and timetable-end warnings, online check, update button), service worker
  makes fuel prices network-first and allows a timetable refresh, 17 new tests. (8) Email
  verification and password reset on the relay: single-use hashed codes, expiry, resend
  cooldown and try cap, reset signs out all sessions, forgot always gives the same reply;
  mail by `MAIL_WEBHOOK_URL` or relay output; UI in `AccountSheet`; account and client `sync.ts`
  keep EV fields. (9) Group drive persistence: rooms saved to `GROUP_FILE` on every change,
  reloaded at start, stale members and rooms pruned. All self-tests pass (`fetch-victoria-*`,
  `build_pack.py`); web tests 223 pass, 0 fail, `npm run build` passes. Not done: the bundled
  road, address and vehicle fixtures were not rebuilt (no pyosmium, PBF too large, government
  site refused), so shipped routing/address/car data keeps the old content until those scripts
  are run; no browser, GPS, audio or phone test ran.
- Web/relay pass 9, retesting the freshness check. One bug fixed: `Freshness.runCheck` saved
  `lastAttemptAt` before it looked at the network, so a check made offline (or one that
  failed on a dead network) started the six-hour automatic-check cooldown. The app then
  never checked by itself when the phone got its network back, even though it listened for
  the `online` event. Offline checks now return before touching the cooldown, and a failed
  check restores the previous attempt time. Freshness tests: 18 pass, 0 fail; build passes.
- Web pass 10, live guidance tested in a real browser (the preview app at 320 px). Found a crash:
  tapping Start threw `ReferenceError: formatDuration is not defined` because `MapScreen.tsx`
  used it in the guidance bar without importing it, and the whole page went blank. `vite build`
  did not see it (it only strips types) and no Node test loads the screens. Fixed by importing
  it from `data/geo`. Rechecked in the browser: Start shows the turn banner (glyph, distance,
  instruction) and the bar (73.4 km · about 50 min, Following your position, Voice on, End) with
  no errors; a refused location permission ends guidance with the plain message and the page
  stays up. Off-route reroute could not be tried in this browser (geolocation changes were
  refused); it stays covered by the Node tests. New `client/tests/imports.test.ts`: collects
  every function the app modules export and fails if a source file calls one without importing
  or declaring it; it fails when the import is taken out again. Web tests 212 pass, 0 fail;
  build passes.
- Web pass 11, retested in a real browser with the network cut (the preview app, service worker
  active with 24 cached files): after going offline and reloading, the app opened from the
  saved copy, search for Geelong still returned results from the cached towns, and the route
  still planned (73.4 km, about 50 min) from the cached roads. The Data panel showed the
  saved ages; "Check for updates" with the network dead answered "Could not check for updates.
  Try again when you have internet." and kept the saved data. Here the browser still reported
  `navigator.onLine` as true, so the check ran the dead-network path, not the offline one;
  both paths are covered. The four console errors were the blocked network requests; no page
  error. No code change from this pass.
- Web pass 12, account sync retested in a real browser against the real relay: signed in as
  the test account, added a custom car (2006 Porsche Boxster, named SyncTest) in the Garage,
  and the relay's account file showed the car with `rev 1`. Cleared all browser storage and
  reloaded: the session cookie kept the account signed in, the Garage again showed the
  SyncTest car, so the car came down from the account. Saved Home as Swanston Street; the
  relay file then had one car, Home = Swanston Street, `rev 2`. Cleared storage and reloaded
  again: the chip bar showed "Home" (saved) and "Add Work". A second browser (fresh context)
  could not be used because the preview host answers 403 outside the Browser panel. No code
  change from this pass.
- Web pass 13, voice checked in a real browser with a stand-in speech engine (a fake
  `speechSynthesis` that records what would be spoken; the cloud browser has no sound).
  Planned a route to Flinders Street, tapped Start, and fed positions through a stand-in
  GPS watch: off-route positions stayed silent, the fourth off-route fix found a new route
  (1.2 km), and the next on-route fix 290 m before the turn spoke "In 300 metres, turn left."
  (lang en-AU, rate 1.05). "Voice on" changed to "Voice off", saved `michi.voice.muted` = 1
  and cancelled speech; after End and Start again the same fix stayed silent. "Voice off"
  changed back to "Voice on", saved 0, and the same fix spoke the line again. Real audio
  output was not heard and still needs a check on a phone or computer with sound.
- Web pass 14, group drive tested in a real browser with two tabs against the real relay (a
  second tab in the same browser gets its own client id). Tab 1 planned a route to Flinders
  Street and pressed Invite: the link carried room code `7z2ndw1jdzrz`. Tab 2 opened the link:
  the drive plan showed "You were invited to this drive." and the group button showed
  "Group drive, 2 in the drive". Both tabs' Group drive sheet listed two live members
  (Test Driver as host and as you) with no warning. Tab 2 pressed Request a stop, picked the
  map on the route and sent a Lookout request: tab 1 showed "Test Driver asks to stop here ·
  170 m along · 0 accepted · 0 declined · 1 waiting" with Decline and Accept. Tab 1 pressed
  Accept: both tabs showed "Lookout · Added to the route · 0 declined, 1 accepted", and tab 1's
  drive plan gained "STOPS FROM THE GROUP · Lookout · 170 m along · asked by Test Driver".
  The relay's group file held the accepted request (1 accept, 0 decline). Pressing on a
  background tab needs `bringToFront` first, or the click waits; that was a test-setup issue,
  not an app fault. No code change from this pass.
- Pass 15, the manual IPA run `51356107182` on `694ac87` succeeded on attempt 3 (the first
  two attempts were cancelled with no runner): `unsigned-ipa` passed in 14 steps and
  `publish-pages` passed in 9. The download page now serves that build: `build.json` shows
  builtAt 2026-12-23T15:13:05Z, sha 694ac87, ipaSize 6640061, sha256 0274e5ca…69f. I
  downloaded `Michi-unsigned.ipa` from the page: 6,640,061 bytes, the same sha256, 89 entries
  under `Payload/Michi.app/` including the 9.5 MB Mach-O `Michi` binary, `Assets.car` and
  `Info.plist`. `git diff 694ac87..origin/main` touches only `PROGRESS.md`, so the IPA holds
  the current app code. The IPA is unsigned and was not installed or run on a phone.
- Web pass 16, search and travel modes checked in a real browser against the built app:
  searching "265 Swanston Street" returned one address, "265-267 Swanston Street · Address ·
  Melbourne 3000", so numbered addresses work in the search. To that address: Car 930 m,
  about 1 min; Walk 780 m, about 9 min (5 km/h); Road bike 780 m, about 2 min (22 km/h);
  Mountain bike 780 m, about 3 min (16 km/h); Public transport about 9 min with the note
  "Walking is quicker than waiting for a train, tram, bus or coach for this short trip."
  To Geelong by Public transport: about 3 h 37 min, arrive 06:02, walk 1.8 km to Southern
  Cross Station, train towards Waurn Ponds Station boarding 04:46 and off 05:51 at Geelong
  Station (12 stops, 65 min, 74.1 km), walk 850 m to Geelong, with the saved Weekday,
  15 Dec 2026 timetable named. Car to Geelong with the stop Flinders Street added: 74.0 km,
  about 51 min (74.0 km with 59.9 km of freeway); removing the stop went back to 73.4 km,
  about 50 min. "Prefer back roads" switched on: 103 km, about 1 h 20 min, "No freeways on
  this route"; off: 74.0 km, about 51 min. No errors on the page. No code change from this
  pass.
- Web pass 17, arrival and the offline data answer checked in a real browser with a stand-in
  GPS watch and speech engine. Route to Flinders Street, Start, four off-route fixes made a
  new 1.2 km route; a fix at the destination turned the banner to "Arrived · You have arrived
  at your destination.", the bar to "Arrived · Trip complete" with a Done button, spoke "You
  have arrived at your destination." (en-AU, rate 1.05) and cleared the position watch once.
  Done closed guidance and showed the drive plan again. With the browser reporting itself
  offline (`navigator.onLine` = false), the Data panel showed "Offline. Using the saved
  copy." and Check for updates answered "You are offline. Using the saved copy." The real
  network-dead case was checked in pass 11. No code change from this pass.
- Web pass 18, screenshots of the app at 375 x 720 px showed a real layout bug: the floating
  "Data" pill (fixed, z-index 6) was painted above the bottom sheets, because `.screen` is
  `position: fixed` and so made its own stacking context. The pill covered the first search
  result's place line, the drive plan's "City, Victoria · 65.0 km from you" line, and the
  Account sheet's name field. Fix: `<DataStatus />` moved from `App.tsx` into the MapScreen
  `<main className="screen">`, so it shares that stacking context and sits over the map
  (z-index 6) but under result lists, sheets, guidance bar and scrims (z-index 20 and up).
  Tests 212 pass, 0 fail; build passes. New screenshots at 375 x 720 px: the pill shows on
  the map, the result list, drive plan and Account sheet are clean, and the open Data panel
  still shows above the map. No other visual fault seen in the five screenshots.
- Web pass 19, four more screenshots at 375 x 720 px with the fixed build: live guidance
  (turn banner "290 m Turn left", bottom bar "1.2 km · about 2 min / Following your position /
  Voice on / End", the Data pill clear of the bar), the Invite friends sheet (drive line, note,
  wrapped invite link, Copy link and Share, notification form), the Garage sheet (SyncTest car
  with ACTIVE and YOUR CAR badges, Edit and Remove, search field, Add your own car) and the
  home map in dark mode (dark map, sun toggle, Data pill with a red dot because fuel prices
  are 8 days old). No overlap, cut text or missing control seen in these four. No code change
  from this pass.
- Web pass 20, more screenshots and a check of the stop-result dialog, two tabs, real relay.
  The guest tab, after the host accepted its Lookout request, showed a dimmed overlay with the
  dialog "Stop added to the route · Your Lookout stop is now on the route for everyone in the
  drive. · 0 declined, 1 accepted. · OK", centred and fully readable; OK closed it. The host's
  Group drive sheet showed both live members (Test Driver YOU HOST and Test Driver), the name
  field, "DECIDED · Lookout · Added to the route · Test Driver · 0 declined, 1 accepted" and
  Request a stop, with no overlap. Two more screenshots of the fixed build (the preview set
  the page to 500 x 796 px, not the requested 320 x 640): the home map with Home and Add Work
  chips, compass, zoom, Data pill, attribution (wraps to two lines) and the bottom buttons,
  and the drive plan for Flinders Street with the activity chips row scrolling sideways (Walk
  partly cut at the edge is the scroller), the Start button and the Invite button. No page
  had horizontal overflow. The drive plan's close button showed its blue keyboard focus
  ring, which is the normal focus style after Escape. No fault seen; no code change.
- Web pass 21, account error messages checked in a real browser against the real relay:
  signing in with a wrong password showed "That email and password do not match an account.";
  creating an account with an email that already exists showed "An account with that email
  already exists. Sign in instead."; a 5-character password showed "The password needs at
  least 8 characters."; Forgot password with an email that has no account showed the same
  generic line as a real account, "If an account uses that email address, a reset code is on
  its way. It works for 15 minutes.", so the form does not reveal which emails have accounts.
  Signing in again with the right password opened the account (Account: Test Driver). None of
  the messages showed a raw code or error number. No code change from this pass.
- Web pass 22, reopening the host's own invite link in a real browser found a small wording
  bug: the drive plan said "You were invited to this drive." to the host as well, even though
  the group sheet showed the host badge. Fix: `MapScreen` passes the invited note only when
  the reader is not the host of this room (`invited && !(groupRoom && groupRole === 'host')`).
  Tests 212 pass, 0 fail; build passes. Checked in the browser: the host reopening its own
  link shows no note; a tab with the hosted-room list hidden (standing in for a friend's
  browser) still shows "You were invited to this drive.", joins as a member (YOU, no HOST)
  beside the host, and shows Live for the host. Also seen while rejoining: the member first
  says "Waiting for their position" and turns Live about 4 s later, when the route start is
  sent.
- Web pass 23, theme and the Garage retested in a real browser against the real relay.
  Theme: Switch to dark saved `michi.theme` = dark, set `data-theme=dark` and page colour
  rgb(14, 20, 27); a reload kept dark mode; Switch to light saved light again. Garage:
  search "Porsche" listed 30 cars from the official list (first: 2025 Porsche 911 Carrera,
  Premium 98, 10.6 L/100 km). Adding that car with the tank size empty showed "Enter the tank
  size in litres, from 5 to 400."; with 64 L and the name Germany it was added without
  becoming active (the custom SyncTest car stayed ACTIVE). Use made it ACTIVE and SyncTest
  lost the badge. Edit opened EDIT CAR with Year 2025, Make Porsche, Model 911, Variant
  Carrera, fuel Premium 98 (P98), 10.6 L/100 km, tank 64.0 L and the name; saving the name as
  TestEdit updated the row. Remove deleted the car and SyncTest became ACTIVE again. The
  footer said the garage is synced to the account; the relay's account file ended with one
  car (SyncTest, active) at rev 6. No code change from this pass.
- Web pass 24, invite link round trip in a real browser with two tabs against the real relay.
  Host tab: route to Geelong, switched to Walk (81.6 km, about 16 h 19 min), added the stop
  Flinders Street (82.3 km, about 16 h 28 min, walking pace note), pressed Invite. A tab with
  the hosted-room list hidden (standing in for a friend's browser) opened the link and got
  the same plan: Geelong, Walk selected, STOPS IN ORDER (1) with Flinders Street, 82.3 km,
  about 16 h 28 min, "You were invited to this drive." and "Group drive, 2 in the drive".
  So the link carries the destination, the walk activity, the via stop and the room code.
  No code change from this pass.
- Web pass 25, saved places and the invite notification form retested in a real browser
  against the real relay. Tapping the Home chip planned a route to Swanston Street (350 m,
  about 1 min). Tapping Add Work put the search bar in "Search for your work" mode; choosing
  Flinders Street opened its drive plan and the chip bar then showed Home and Work. Tapping
  the Work chip planned the Flinders Street route again (350 m, about 1 min). The relay's
  account file showed Home = Swanston Street, Work = Flinders Street at rev 7. In the Invite
  friends sheet, Send notification with an email that has no account said "No Michi account
  uses that email address."; with the signed-in account's own email it said "That is your own
  account. Enter your friend's email." A real send to another account with notifications on
  was not tested. No code change from this pass.
- Web pass 26, email verification and password reset retested end to end in a real browser
  against the real relay (the relay prints account mail to its log). Signed out, then created
  a new account (Reset Tester, reset-flow@example.com). The Account sheet showed VERIFY EMAIL
  with "Send verification code". Pressing it showed "A 6-digit code is on its way to
  reset-flow@example.com. It works for 10 minutes.", the button changed to "Send a new code",
  the mail printed in the relay log, and the code field appeared with "Verify email" disabled
  while it was empty or held 5 digits. Code 000000 showed "That code is not right. Check the
  email and try again."; the code from the log showed "Email verified. You can reset your
  password by email if you forget it.", the VERIFY EMAIL section went away, and the relay
  file then had emailVerified true. Signed out, chose Sign in and Forgot password?, typed
  reset-flow@example.com and Send reset code: "If an account uses that email address, a reset
  code is on its way. It works for 15 minutes.", and the reset mail printed in the relay log.
  The code with password "short" showed "The password needs at least 8 characters."; the code
  with a new password showed "Password changed. Sign in with your new password." and the Sign
  in tab was selected. Signing in with the old password failed ("That email and password do
  not match an account."); the new password signed in as Reset Tester. The relay file then
  had the reset code removed. The claim that a reset signs every device out was not seen with
  a second live session, because this browser had signed out before the reset; it stays
  covered by the relay tests. Signed back in as Test Driver and closed the Account sheet; no
  console errors. No code change from this pass.
- Web pass 27, live turn-by-turn guidance retested in a real browser on a long multi-turn
  drive (Melbourne CBD to Geelong, Car, 73.4 km, about 50 min) with a stand-in GPS watch and
  speech engine. The route had 10 steps: turn right at 60 m, turn left at 2.0 km, bear left,
  bear right, turn right at 2.4 km, then bear right at 68.8 km and 71.7 km, turn left at
  72.8 km, and arrival at 73.4 km. Before the first fix the bar read "73.4 km · about 50 min"
  with "Waiting for a GPS fix…"; after the first fix it said "Following your position".
  73 fixes along the route kept the car on the line (0 m off route): the banner moved to
  each next step with its distance counting down (for example "60 m Turn right", then
  "1.9 km Turn left", "410 m Turn left", "70 m Turn left", "80 m Bear left", "190 m Bear
  right", "140 m Turn right", "66.3 km Bear right", "160 m Turn left", and "630 m to go
  Arrive at your destination"), and the bar fell from "73.4 km · about 50 min" to "690 m ·
  about 1 min". The speech engine received 17 lines, each once and in order: "In 60 metres,
  turn right.", "Turn right.", "In 400 metres, turn left.", "In 70 metres, turn left.", "In 80
  metres, bear left.", "Bear left.", "In 200 metres, bear right.", "In 150 metres, bear
  right.", "Bear right.", "In 150 metres, turn right.", "In 150 metres, bear right.", "In 50
  metres, bear right.", "In 150 metres, bear right.", "In 50 metres, bear right.", "In 150
  metres, turn left.", "In 50 metres, turn left." and "You have arrived at your
  destination." A Node run of the same guidance session over the same fixes gave the same
  lines. At the end the banner read "Arrived" and "You have arrived at your destination.",
  the bar read "Arrived · Trip complete" with a Done button, the position watch was cleared,
  and Done closed guidance and showed the Geelong drive plan again. No off-route notice
  appeared and no console errors. No code change from this pass.
- Web pass 28, the Data panel's update check retested in a real browser on the built app served
  by the relay, online this time (earlier passes only checked it with the network dead). The
  panel read "Fuel prices are 8 days old.", "Prices may be out of date. Check for updates when
  you have internet.", "Timetable is valid to 14 Mar 2027." and "Checked 2 h ago.". Pressing
  "Check for updates" changed the button to "Checking…", sent GET /fixtures/fuel-prices.json
  and HEAD /fixtures/victoria-transit.json, then said "You have the latest saved data." and
  "Checked just now."; the saved record kept its dates and held no timetable tag. That showed
  a real bug: the relay's own static server (`serveStatic` in `relay/server.mjs`) sent no
  ETag and no Last-Modified (only Content-Type, Content-Length and Cache-Control), while the
  freshness check learns the timetable's file tag from that HEAD. Served by the relay, the tag
  stayed null, so a newer timetable put on the server could never be noticed (a host such as
  nginx or GitHub Pages sends a tag; the Node tests had faked one). Fix: `serveStatic` now
  sends `ETag` (file size and modification time) and `Last-Modified` on every static file.
  New test in `client/tests/freshness.test.ts` starts the real relay with a temporary static
  folder, runs `Freshness` against it, replaces the timetable with new bytes and time, and
  checks that the second manual check reports "A newer timetable is saved. Reload Michi to
  use it." and the new dates. Web tests 213 pass, 0 fail; build passes (24 files,
  `michi-shell-36e0946dab2e`). Checked in the browser with the relay restarted on the fix:
  curl showed ETag `"4e438a-1a2a3ba1190"` and Last-Modified for the timetable; after a reload
  "Check for updates" saved that tag, and touching the served timetable file (new time, same
  bytes) and pressing the button made the check send GET with `X-Michi-Refresh: 1`, save the
  new tag, put the new copy in the service worker cache, and show "A newer timetable is
  saved. Reload Michi to use it." No console errors. The relay was restarted with the same
  test data; the browser session is still signed in as Test Driver. No real newer fuel or
  timetable content existed here, so updated dates after a real timetable refresh were
  checked only in the Node test.
- Web pass 29, live guidance error and fallback states checked in a real browser on the built
  app with a stand-in GPS watch (the cloud browser has no GPS or sound). The Home chip gave
  the Swanston Street drive plan (350 m, about 1 min) and Start showed the banner "60 m Turn
  right" with the bar "350 m · about 1 min / Waiting for a GPS fix…". A GPS error code 2 put
  "Michi cannot get a GPS fix right now. Move somewhere with a view of the sky." in the banner
  as an alert while the bar stayed "Waiting for a GPS fix…"; the next good fix cleared the
  notice and the bar said "Following your position". An error code 3 showed "Still waiting for
  a GPS fix. Keep the screen on and stay where the sky is visible."; the next fix cleared it
  and moved the banner to "30 m Turn right" and the bar to "320 m · about 1 min". With
  `navigator.geolocation` removed, Start left the drive plan open and showed the top notice
  "Live guidance needs your location / This browser cannot share your location, so live
  guidance is not available." with Close, and no guidance started; with it back, Start worked
  and cleared the notice. A permission refusal (error code 1) ended guidance, cleared the
  watch, brought the Home and Work chips back and showed "Location permission was refused, so
  live guidance stopped. Allow location for this site in your browser, then start again.";
  Close removed it, and tapping Home opened the same drive plan with Start again. With
  `speechSynthesis` removed the button read "No voice" and was disabled while guidance ran;
  with it back the button read "Voice on". End and Escape both ended guidance and returned to
  the drive plan (focus on "Close drive plan" after Escape); End called clearWatch with the
  watch id. No console errors. No code change from this pass.
- Web pass 30, a short landscape screen (568 x 320, a phone on its side) checked in a real
  browser with a viewport override: the open Data panel and the signed-in Account sheet. The
  Data pill sat at the bottom left above the bottom bar (top 208, bottom 244 of 320). Its
  panel opened upward: top 12, bottom 200, 300 px wide, max height 188 px, overflow-y auto.
  With its longer message the content was 258 px tall, so the last line and the "Check for
  updates" button started below the visible part; a mouse wheel inside the panel scrolled it
  (scrollTop 72) and brought the whole button into view (143–187), the panel stayed open, and
  pressing the button ran the check. A screenshot before and after the scroll showed the panel
  text, Data pill, scale bar, attribution, car and moon buttons and the compass and zoom pill
  with no overlap or cut text (the last line is clipped at the panel's scroll edge until
  scrolled). The signed-in Account sheet opened at top 120, 200 px tall (head 68 px, body
  118 px with 527 px of content, overflow-y auto, 0 px sideways overflow); a mouse wheel
  scrolled the body to the end (scrollTop 409). The screenshot showed the title, the Close
  button with its focus ring, the avatar, name and email line, the account note and the "Name
  in group drives" label. No page errors. Screenshots checked and deleted. No code change from
  this pass.
- Web pass 31, the same short landscape screen (568 x 320) for three more things not yet
  checked at this size: the search results list, the Garage sheet and the Invite friends
  sheet. Search for "Geelong": the results sheet took the bottom 230 px (top 90, below the
  search pill), the list scrolled inside itself (388 px of content in 142 px, scrolled to
  its end), the first result was on top and hit its own row, 6 results, 0 px sideways
  overflow, and Escape closed the list and cleared the search.
- Bug found and fixed: on a 320 px tall screen the map sheets could only grow to 200 px
  (`max-height: calc(100% - 120px)`), and only the drive plan had the short-screen rule
  (`calc(100% - 80px)`). The Garage sheet's fixed source note (51 px) and its 68 px head
  left the scrolling body only 55 px tall, less than one 101 px car card, so the card was
  cut through its badges and Edit and Remove buttons and hid the search field and the "Add
  your own car" button. The Invite and Account sheet bodies were 118 px. The fix in
  `client/src/styles/app.css` gives every sheet the same short-screen cap as the drive plan
  (`@media (max-height: 480px) { .sheet, .sheet--drive { max-height: calc(100% - 80px); } }`).
  Checked after the rebuild: at 568 x 320 the Garage sheet now starts at 80 (search pill
  still fully visible above it), its body is 148 to 243 (95 px), the whole car card content
  shows (badges, name, fuel line, Edit and Remove at 177 to 225, Edit hit-tested), with only
  the card's bottom 8 px padding below the edge; the source note stays at 255 to 306. The
  Invite body is 158 px (was 118), the Account body 158 px (was 118), and the drive plan is
  unchanged (top 80, head 100, body 60, foot 66). At 740 x 360 the Garage body is 152 px
  (was 107), at 390 x 844 nothing changed (sheet 245 to 844, body 437). Screenshots checked
  and deleted. Not checked: the group drive sheet body at 568 x 320 (needs a live group
  drive), a real phone turned on its side, and touch scrolling.
- Web pass 32, the Garage sheet's "Add your own car" form and the car list at 568 x 320, and
  the same add and remove at 500 x 796. Opening the form: a wheel scrolled the body (363 px
  of content in the 95 px window) and "Add your own car" at 195 to 243 hit-tested; the form
  body is 738 px, the Year and Make inputs sit fully in view (170 to 222) with focus on Year,
  and Model and Variant are below the edge. "Add to garage" with empty fields showed the
  error "Enter a model year from 1900 to 2100." at 195 to 214, in view; the action buttons
  moved down to 226 to 274, so their labels were below the body edge until a small scroll
  (31 px more of range). Filling the form (2015, Holden, Commodore, 9.5 L/100 km, 70 L,
  "Test car") and pressing "Add to garage" (195 to 243, hit-tested) added the row "Test car
  (2015 Holden Commodore)", "Unleaded 91 · 9.5 L/100 km (your figure) · 70 L tank · about 737 km
  on a full tank", buttons Edit, Use, Remove; SyncTest stayed active and focus returned to
  "Close garage".
- Bug found and fixed: after the add, the scrolling body stayed at its old bottom offset
  (scrollTop 379), so on the short screen the view showed the end of the garage (the search
  caption and "Add your own car" button) instead of the car list, and after a remove the
  remaining car was also above the visible window. Fix in `client/src/screens/GarageSheet.tsx`:
  a ref on `.sheet__body`, and `focusAfterChange` (runs after a car is added, removed or
  switched with Use, and when the add form goes back) scrolls the body to the top.
- Checked after the rebuild at 568 x 320: after the add scrollTop is 0 and the list starts at
  the top (SyncTest 150 to 251, Test car 261 to 362); after a 112 px wheel the Test car
  Remove button sat at 192 to 240 and hit-tested, and a real mouse click at (498, 216)
  removed the car; after the remove scrollTop is 0 with the single car at 150 to 251 and
  focus on "Close garage". A reload showed one car again, and the relay account file holds
  no "Test car" (rev 15 after the test adds and removes). Screenshots checked and deleted.
  Not checked: the Edit car form at 568 x 320, the photo picker on a real phone, and the
  phone keyboard covering the lower fields.
- Web pass 33, live guidance on a short landscape screen (568 x 320): the Home route (350 m)
  with a fake GPS fix at the map origin, so the first fix reached the guidance watch. The
  drive plan sat at top 80, height 240, with Start at 14 to 66. After Start the guidance
  banner sat at 80 to 160 ("→ 60 m Turn right") and the guidance bar at 216 to 320 ("350 m ·
  about 1 min", "Following your position", "Voice on" and "End" at 228 to 276, "©
  OpenStreetMap contributors" on its own line under them), leaving a 56 px strip of map with
  the route line and the position dot. The search pill stayed at the top, 0 px sideways
  overflow, and the map tools and bottom bar were hidden.
- Bug found and fixed: the Saved data pill was still rendered during guidance. On a short
  screen its position is 208 to 244, so its top 8 px showed above the guidance bar (top 216)
  as a cut-off pill behind the bar, where it takes no taps. The map tools and the bottom bar
  already hide during guidance; the pill did not. Fix in `client/src/screens/MapScreen.tsx`:
  `<DataStatus />` renders only when guidance is not active.
- Checked after the rebuild at 568 x 320: in guidance no `.data-status` exists in the page;
  the banner and bar are the same as before; End at (522, 252) hit-tested and a real mouse
  click ended guidance, which showed the drive plan at once with focus on "Close drive plan".
  The pill came back, and after closing the plan it sat at 208 to 244 (left 16 to 84). In
  map mode at 568 x 320 the pill was at 208 to 244 as before, and at 500 x 796 it stayed at
  380 to 416 (mid-left). No console errors. Screenshots checked and deleted.
- Not checked: the arrival bar ("Trip complete") on a short screen, a real phone, real GPS.
  Seen and left as is: in the guidance bar the "© OpenStreetMap contributors" line sits on
  its own line under the controls at 568 x 320.
- Web pass 34, the arrival state on a short landscape screen (568 x 320): the Home route
  (Swanston Street, -37.818551, 144.967831) was started with a fake GPS fix at the map
  origin, then the fix jumped to the saved Home point. The first fix gave the guidance banner
  at 80 to 160 ("60 m Turn right") and the bar at 216 to 320 with the Saved data pill absent.
  The fix at Home, sent once, gave the arrival state: banner at 80 to 160 ("Arrived", "You
  have arrived at your destination."), bar at 216 to 320 ("Arrived", "Trip complete", "Voice
  on" at 382 to 474, "Done" at 482 to 552, "© OpenStreetMap contributors" on its own line
  below), the Saved data pill still absent, 0 px sideways overflow and no console errors. A
  real mouse click on Done at (517, 252) hit-tested on the Done button, ended guidance, and
  showed the drive plan at once with focus on "Close drive plan"; the pill came back and,
  after the plan closed, sat at 208 to 244. Screenshots checked and deleted. No code change
  from this pass. Not checked: the arrival bar with the voice muted or unavailable at this
  size, arrival on a route with more than one turn, a real phone, real GPS.
- Web pass 35, the group drive at 568 x 320 with two tabs: the first tab made an invite link
  from the Home drive plan, the second tab (the same account) opened the link and joined the
  drive as member 2. The first tab's drive plan then showed "Group drive, 2 in the drive".
  The Group drive sheet sat at 80 to 320 (head 80 to 148, body 148 to 240, 92 px with 379 px
  of content, scrolled to its end, foot 240 to 306 with "Request a stop" at 252 to 306
  hit-tested and enabled), 0 px sideways overflow; the members list showed both tabs as
  "Test Driver" (the same account twice).
- Two bugs found in the stop picker that "Request a stop" opens, both fixed:
  1. The Saved data pill (208 to 244) stayed in place behind the pick foot (top 234), so its
     bottom 10 px were hidden and its top part looked stuck on the pick foot. Fix in
     `client/src/screens/MapScreen.tsx`: the pill now also steps aside while a stop is picked
     on the map (`!navActive && !picking`).
  2. A friend's map marker (the projected labels layer, z-index 6) drew over the top
     "Request a stop" panel (inside `.top`, no z-index): the "TD" dot and name covered the
     "Food" chip. Fix in `client/src/styles/app.css`: `.top` gets `z-index: 7`, above the
     map labels (friends 6, group stops 5, waypoints 4) and below results, sheets and
     guidance.
- Checked after the rebuild at 568 x 320: in the picker no `.data-status` exists, the panel
  spans 12 to 159 and the pick foot 234 to 320 (86 px, hint and Cancel, focus on Cancel), the
  friend pin at (307, 96) is under the panel, a hit test on the middle of the "Food" chip
  returns its span inside the panel, `.top` computes to z-index 7, 0 px sideways overflow.
  Cancel went back to the drive plan with the pill back (absent while the plan was open,
  then 208 to 244 after closing it); closing the second tab's plan left the relay with 0
  rooms. No console errors. Screenshots checked and deleted.
- Not checked: a friend marker over the search bar in plain group driving (same layer order,
  same fix), sending a stop request and voting from this picker at 568 x 320, a real phone.
- Web pass 36, sending a group stop request and voting on it at 568 x 320 with two tabs (the
  same account in both). Tab 1 opened the picker from its Group drive sheet and tapped the
  map strip at (284, 196): the top panel stayed at 12 to 159 and the pick foot grew to 179
  to 320 (141 px: "Lookout · 340 m along the route", Cancel 16 to 279 and "Send request" 289
  to 552 at 256 to 304), leaving a 20 px strip of map; the Saved data pill was absent and
  there was no sideways overflow. A real click on "Send request" at (421, 280) opened the
  Group drive sheet at 80 to 320 with "Lookout · Your request · 340 m along · 0 accepted ·
  0 declined · 1 waiting · Waiting for the others to vote." and focus on "Close group drive".
  Tab 2's Group drive sheet: body 148 to 240 (92 px) holding 510 px; at scrollTop 0 the vote
  card (218 to 365) showed only its top 22 px below the caption. At scrollTop 130 the card's
  Decline and Accept buttons sat at 174 to 222 inside the body, Accept hit-tested on the
  button, and a real click at (414, 198) accepted: the open card went away and the decided
  list showed "Lookout · Added to the route · Test Driver · 0 declined, 1 accepted" (both
  tabs carry the name Test Driver). Tab 1's sheet showed the same decided row and no open
  request; its Drive plan then had one group stop pin on the map. No console errors in
  either tab. Seen and left as is: the 147 px vote card is taller than the 92 px body, so on
  this size the card's title is above the fold while its buttons are in view; the buttons
  are fully visible at scrollTop 112 to 156. A first try closed tab 1's plan before the
  vote; that left the drive and removed the request, so the vote was repeated with the plan
  open (closing the plan leaves the group drive). After both tabs closed their plans and
  reloaded, the relay still listed 1 room: the relay keeps a room that has a decided stop
  request in its history until its idle sweep (30 min with no members, every 5 min).
  Screenshots checked and deleted. No code change from this pass. Not
  checked: the Decline path and a changed vote at 568 x 320, a real phone and touch.
- Web pass 37, the Edit car form at 568 x 320. The Garage list's Edit button (400 to 453,
  177 to 225) hit-tested and a real click opened the form: "Edit car · SyncTest (2006
  Porsche Boxster)", caption "Your own car. Change any detail that is wrong.", fields
  prefilled 2006, Porsche, Boxster, blank variant, U91, 9.8, 55.0 and SyncTest, focus on
  Year, body 148 to 243 (95 px) holding 722 px, scrolled to 129. A wheel scrolled to the
  end (scrollTop 627) and the actions sat at 195 to 243, in view; "Save changes" hit-tested.
  Clearing Year and pressing "Save changes" showed "Enter a model year from 1900 to 2100."
  at 195 to 214, in view; the buttons moved to 226 to 274, so their labels were below the
  body edge until a small scroll (31 px more of range), the same as the add form in pass 32.
  Year back to 2006 and the name to "SyncTest 2": a real click on "Save changes" (421, 219,
  hit-tested) saved it, the list showed "SyncTest 2 (2006 Porsche Boxster) · Active · Your
  car" with scrollTop 0 and focus on "Close garage", and Edit reopened with the title
  "SyncTest 2 (2006 Porsche Boxster)" and the name prefilled. The name was then set back to
  "SyncTest" the same way: the list shows "SyncTest (2006 Porsche Boxster)" with scrollTop 0,
  and the relay account file has no "SyncTest 2" (rev 17). No console errors. Screenshots
  checked and deleted. No code change from this pass. Seen and left as is: the relay still
  lists 1 room from pass 36, the decided-request room waiting for its idle sweep. Not
  checked: the Edit form's photo buttons at 568 x 320, a real phone and the phone keyboard.
- Web pass 38, the photos in the Edit car form at 568 x 320. Edit for SyncTest, wheel to the
  Photos section: "Photos" label at 178 to 196 and "Add photos" at 204 to 252 in the 95 px
  body window (content 722 px). A 96 x 64 PNG picked through the real file input
  (#car-photo-input) was added after about 2.5 s: one photo item (204 to 451, stored as a
  JPEG data URL, "Remove photo 1" at 403 to 451), "Add photos" moved to 459 to 507, body
  977 px, no error. Wheel to the end and a real click on "Save changes" (421, 219, hit-tested)
  saved it: the Garage row showed the photo thumbnail at the left (29 to 93, 176 to 224), the
  title, badges and Edit / Remove stayed in view in the 101 px row, list back at scrollTop 0.
- Bug found and fixed: after that save the keyboard focus was lost to the body instead of
  going back to "Close garage", and so Escape no longer closed the Garage sheet. A save
  with photos waits for the photo store, so the form was still on screen when the single
  frame in `focusAfterChange` ran and its check saw the "Save changes" button, not the body.
  Fix in `client/src/screens/GarageSheet.tsx`: `focusAfterChange` looks again on each
  following frame (up to 60) while the active element is still inside the form, then puts
  focus on "Close garage" and scrolls the body to the top.
- Checked after the rebuild at 568 x 320: after saving a photo the active element is the
  "Close garage" button, scrollTop is 0, and Escape closed the sheet. Edit reopened with the
  photo (item 584 to 831, "Remove photo 1" at 783 to 831, body 977 px); scrolled to the
  button (191 to 239, hit-tested "Remove") and a real click removed the photo (list empty,
  body 722 px); wheel to the end and a real click on "Save changes" gave the row without a
  photo (plain car icon), focus on "Close garage", scrollTop 0, and Escape closed the sheet.
  No console errors; the test photo was deleted from the device and the account is unchanged.
  Screenshots checked and deleted. Not checked: the phone photo picker and other formats
  such as HEIC, the four-photo limit at this size, a device where the photo store takes
  longer than one second.
- Web pass 39, the "Add stop" search flow in the drive plan at 568 x 320. The Home plan's
  body is 60 px tall (180 to 240, content 797 px); "Add stop" sat at 244 to 292, a 60 px
  wheel brought it to 184 to 232, it hit-tested and a real click set the search bar to "Add a
  stop" with focus (placeholder "Add a stop"). Typing "Flinders Street" showed "1 RESULT ·
  © OpenStreetMap contributors · Cancel" with the result list at 164 to 320 and the row
  "Flinders Street · Road · Melbourne · 340 m" (68 px list, no scroll). A real click on the
  row picked it; the plan came back with "STOPS IN ORDER (1) · Add stop · 1 Flinders
  Street" and the summary "970 m · about 1 min". The remove button ("Remove stop Flinders
  Street", 500 to 548, 302 to 350) was below the body edge at scrollTop 0; a wheel to
  scrollTop 116 brought it to 186 to 234 in the 60 px body, and a real click at (524, 210)
  on the close icon inside it removed the stop: the plan then read "Stops stay in the order
  you add them." and "350 m · about 1 min", focus went back to "Close drive plan", no
  console errors.
- Bug found and fixed: with the drive plan open at 568 x 320 the floating Start button
  (`.nav-start`, placed `bottom: sheetH + 14` = 254 px) landed at 14 to 66, on top of the
  search bar (12 to 68): the Start pill (226 to 342) covered the middle of the search input
  (66 to 492), and a pointer test at (284, 40) and (330, 40) returned the Start button, so a
  tap on the middle of the search bar started guidance. Fix: on screens up to 480 px tall
  the floating Start is hidden, and Start is a button in the drive sheet head instead
  (`.sheet__start`, rendered by `DriveSheet` through a new optional `onStart` prop that
  `MapScreen` passes only for the car with a route and no active guidance). Taller screens
  are unchanged.
- Checked after the rebuild at 568 x 320: the plan head shows the title (16 to 401), Start
  (413 to 500, 94 to 134, 87 x 40, hit test "Start"), then the group button when present and
  Close (512 to 560); the search input receives the pointer at x 100, 284, 330 and 400 (y 40),
  and no `.nav-start` is shown. A real click on Start at (457, 114) with a fake GPS fix
  started guidance (banner and bar: "350 m · about 1 min · Following your position · Voice
  on · End"), and a real click on End at (522, 252) went back to the plan with Start in the
  head again and the search bar clear. At 500 x 796 the floating Start is back at 252 to 304
  (117 x 52) above the sheet (top 318) and the sheet-head Start is display none, as before.
  No console errors. Screenshots checked and deleted. Not checked: the head Start next to
  the group button at 568 x 320 (solo plan in this run), a long destination name in the head,
  a real phone and touch.
- Web pass 40, the drive plan head with Start and the group button at 568 x 320, with a
  second tab joined to the drive. Solo head: title and sub line 16 to 401, Start 413 to 500
  (87 x 40), Close 512 to 560, gaps of 12 px. With the second tab in the drive: titles 16 to
  329 (313 px; "Swanston Street" and "Road, Melbourne · 250 m from you" each on one line),
  Start 341 to 428 (hit test "Start"), group button 440 to 500 (60 x 48, "2", hit on its
  icon inside the button), Close 512 to 560, body 180 to 240 (60 px) and no sideways
  overflow; a pointer test at (284, 40) on the search bar returned the search input. A real
  click on Start at (384, 114) with a fake GPS fix started guidance (banner and bar, "350 m ·
  about 1 min · Following your position · Voice on · End"); a real click on End at (522, 252,
  hit test "End") went back to the plan with the same head. Closing the second tab's plan left
  the group button at "1"; closing the first plan left the relay with 0 rooms. No console
  errors in either tab. Screenshot checked and deleted. No code change from this pass. Not
  checked: a long destination name in the head with the group button at 568 x 320, the head
  at a narrow width below 568 px, a real phone and touch.
- Web pass 41, a narrow portrait phone (320 x 568, the width of an iPhone SE 1st gen): map,
  Home drive plan, Garage and Invite friends. Map: search bar 16 to 308 (292 px), chips Home
  16 to 112 and Work 120 to 212 at 78 to 126, compass 252 to 304 (78 to 130, clear of the
  chips) with the zoom pill below, Saved data pill 266 to 302, bottom bar 486 to 568 with the
  scale, "© OpenStreetMap contributors" on two lines, car 190 to 242 and moon 252 to 304
  buttons 500 to 552; no sideways overflow. Drive plan: the sheet took 60% (227 to 568, 341
  px); head 100 px (title "Swanston Street" and the sub line each fit one line in 16 to 252,
  Close 264 to 312); the floating Start sat at 102 to 218, 161 to 213, above the sheet and
  below the search bar; the head Start was display none (screen 568 tall). Body 327 to 488
  (161 px, content 998 px), scrolled to its end; the activity row scrolls sideways by design
  (618 px of chips in 292 px) and the sheet body itself has scrollWidth = clientWidth = 320,
  so the body does not move sideways; foot 488 to 554 with "Invite friends to this drive" 288
  px wide, no wrap, no overflow. Garage: sheet 120 to 568 (448 px); the car row is 176 px
  tall (title over two lines, Active and Your car badges, spec line three lines) with Edit
  (305 to 353) and Remove fully in view inside the body (188 to 474); source note 68 px. Invite
  friends: body 366 px (content 644 px); the link textarea (288 px) wraps the link and has no
  sideways scroll; Copy link and Share sat at 535 to 583 (cut at the body edge at scrollTop
  0); after a wheel to scrollTop 278, "Send notification" sat at 506 to 554 and hit-tested.
  No console errors. Screenshots checked and deleted. No code change from this pass. Seen and
  left as is: at 320 px the activity chips and the Invite buttons start below the fold of
  their scroll areas. Not checked: widths between 320 and 568 px, a real phone and touch.
- Web pass 42, a narrow and short screen (320 x 480) with the short-screen rules active
  (height 480 px or less). Map: the bottom bar is 82 px tall here (398 to 480) because the
  map credit wraps to two lines at 320 px wide, but the Saved data pill used the fixed 64 px
  short-screen offset: pill 368 to 404, bottom bar top 398, so the bottom 6 px of the pill
  sat behind the scale and credit block. Bug fixed in client/src/styles/freshness.css: for
  screens up to 480 px tall and up to 400 px wide the pill sits 82 px above the bottom edge
  (panel max-height calc(100vh - 150px)). After the rebuild at 320 x 480: pill 350 to 386,
  bottom bar top 398, gap 12 px, hit test "Data"; the opened panel 126 to 342 (216 px, all in
  view, no inner scroll). At 360 x 480 and 400 x 480 the credit is one line again: bottom bar
  412 to 480, pill 350 to 386, gap 26 px. At 568 x 320 unchanged: pill 208 to 244, bottom bar
  top 252, gap 8 px. At 500 x 796 unchanged: pill centred at 380 to 416. The drive plan at
  320 x 480 before the fix: sheet 80 to 480 (400 px), head 146 px (title "Swanston Street" on
  two lines, sub line two lines, 16 to 153), Start in the head 165 to 252, 94 to 134 (hit
  test "Start"), Close 264 to 312, all clear of each other, the floating Start is display
  none; search bar probes at (100, 40), (160, 40), (240, 40) all returned the search input;
  body 226 to 400 (174 px, content 998 px), foot 400 to 466, invite button 16 to 304 hit
  tested. A real click on the head Start at (209, 114) with a fake GPS fix started guidance:
  banner 12 to 308, 80 to 160 ("60 m Turn right"), bar 326 to 480 ("350 m · about 1 min ·
  Following your position"), buttons "Voice on" 16 to 108 and "End" 116 to 177 at 388 to 436
  ("End" hit tested), no Saved data pill; a real click on End at (147, 412) went back to the
  plan. No console errors. Screenshots checked and deleted. Build ok (index-CKYeIkqr.js,
  index-D36mRIkd.css, SW michi-shell-26664d3da85f). Not checked: widths between 320 and 360
  px, real phone and touch.
- Web pass 43, the group stop vote: Decline, the settle popup, Change vote and the history
  row, with three tabs (tab 1 host, tab 2 requester, tab 3 joined later; client ids
  x16c52bh0cok, i4jwss8n6pu5, nyg3y02puioh; group button "3"). Tab 2: Request a stop ->
  picker ("Tap the map near the route to choose where the lookout goes.") -> click at
  (284, 180) -> "Lookout | 310 m along the route | Cancel | Send request" -> Send request ->
  its card read "Your request · 310 m along | 0 accepted · 0 declined · 1 waiting | Waiting
  for the others to vote." Tab 1 at 568 x 320: vote card 16 to 552, 218 to 365 (536 x 147) in
  the Group drive body 148 to 240 (92 px), so the Decline and Accept buttons (304 to 352)
  were below the body edge; after a wheel to scrollTop 92 the card sat at 126 to 273 with
  Decline 29 to 280 and Accept 288 to 539 at 212 to 260 (hit test "Decline"). Left as is
  (the known vote-card papercut): at scrollTop 92 the buttons show 28 of 48 px and their
  centre takes the tap; at scrollTop 120 they fit fully. A real click on Decline at (155,
  236) with two members decided the request at once as declined: tab 2 (requester) got the
  popup "Stop request declined | More people declined your Lookout stop than accepted it,
  so it was dropped from the drive. | 1 declined, 0 accepted." (dialog 400 x 275 at 84 to
  484, 23 to 298, OK 104 to 464, 232 to 280, focus "OK"); tab 1 got no popup and its card
  went away; both showed the history row "Lookout · Declined | Test Driver · 1 declined, 0
  accepted" (536 x 52, at 630 to 682 in a body with 442 px of scroll). Tab 3 joined after
  the decline: no popup, history row shown. Change vote (needs 3 members) ran at the
  default 500 x 796 because the size override lasts one call: card 468 x 147 in the body
  188 to 716; wheel to scrollTop 63: Decline 29 to 246, Accept 254 to 471, at 298 to 346
  (both hit tested). A real click on Decline at (138, 322) gave "0 accepted · 1 declined ·
  1 waiting", "You declined. Waiting for the others." (200 x 38) and Change (234 x 48, hit
  "BUTTON:Change"). A real click on Change brought the Decline and Accept buttons back with
  the counts unchanged. A real click on Accept settled the request as accepted: card gone,
  "No stop requests yet.", history "Lookout · Added to the route | Test Driver · 0 declined,
  1 accepted". The requester also got the popup "Stop added to the route | Your Lookout stop
  is now on the route for everyone in the drive. | 0 declined, 1 accepted." (dialog 400 x
  275 at 23 to 298 at 568 x 320), and only the requester gets a popup. No console errors.
  Screenshots checked and deleted. No code change from this pass. The relay kept 2 rooms
  with decided requests until their idle sweep. Not checked: the voted state ("You declined."
  plus Change) at 568 x 320, a decline with 3 members, real phone and touch.
- Web pass 44, the group stop vote with three members in one call at 568 x 320, to close the
  pass 43 leftover. Tab 2 requested a Lookout stop (Send request at (421, 280), hit
  "BUTTON:Send request"); tab 3 joined (client id xl5uak8x8ttr) and its group sheet read "0
  accepted · 0 declined · 2 waiting · Decline | Accept"; tab 1 showed group button "3". Tab 1
  at 568 x 320: card 218 to 365 (536 x 147), body 148 to 240 (92 px); wheel to scrollTop 92
  put the card at 126 to 273 with Decline 29 to 280 and Accept 288 to 539 at 212 to 260 (hit
  tests "Decline" and "Accept"). In the screenshot the lower 20 px of the buttons were cut
  by the foot at scrollTop 92; scrollTop 112 to 156 shows them fully (the known vote-card
  papercut). A real click on Decline at (155, 236): counts became "0 accepted · 1 declined ·
  1 waiting" and the request stayed open; the card showed "You declined. Waiting for the
  others." (234 x 19, at 227 to 246) and Change (268 x 48, at 271 to 539, 212 to 260), both
  cut at the bottom by the foot at that scroll; hit test at (405, 236) returned
  "BUTTON:Change". A real click on Change at (405, 236) brought Decline and Accept back with
  the counts unchanged. A real click on Accept at (414, 236) settled the request as accepted:
  card gone, history row "Lookout · Added to the route | Test Driver · 0 declined, 1
  accepted" (536 x 52, at 538 to 590 in a body with 442 px of scroll). Tab 2 (requester) got
  the popup "Stop added to the route | Your Lookout stop is now on the route for everyone in
  the drive. | 0 declined, 1 accepted."; tab 3 got no popup and saw the same history row. No
  console errors. Screenshots checked and deleted. No code change from this pass. The relay
  kept 3 rooms with decided requests until their idle sweep. Not checked: the voted row at a
  scroll where it is fully in view, real phone and touch.
- Web pass 45, a long destination name in the drive plan head at 568 x 320, solo and with a
  second tab in the drive. Search: "Hospital", "University", "Gardens", "College", "Museum"
  and 20 more words returned trails only (the dev map holds Melbourne data); the longest
  names found were "Amaroo Road Shared Use Path" (27 characters, picked from "Roads", 27.2 km
  · about 26 min) and "Haileybury College Trail" (picked from "College", 45.6 km · about 30
  min). Solo with "Haileybury College Trail": head 80 to 180 (100 px), title on one line in
  16 to 401, Start 413 to 500, Close 512 to 560 (hit test "Start"), body 180 to 240 (60 px,
  content 797 px), foot 240 to 306, invite button 536 x 54 hit tested, search bar at (284,
  40) took the pointer, no sideways overflow. Solo with "Amaroo Road Shared Use Path": the
  same head (title on one line). With a second tab joined (group button "2") and "Amaroo Road
  Shared Use Path": the title wrapped to two lines (60 px, lines at 102 and 132) in 16 to
  329, the sub line stayed on one line, the head grew to 130 px (80 to 210); Start 341 to
  428, group 440 to 500 (60 x 48), Close 512 to 560, 12 px gaps, no overlap; hit tests on
  three points of each button landed inside Start (icon path, "Start", "Start"), inside the
  group button ("2", icon, "2") and inside Close. The body shrank to 30 px (210 to 240,
  content 797 px) so only the top of the activity chips showed and their labels were cut at
  the foot edge; the foot (240 to 306) and its invite button stayed whole. Seen and left as
  is: with a long name and the group button on a 568 x 320 screen the body is a 30 px
  scroller (it still scrolls). No console errors. Screenshots checked and deleted. No code
  change from this pass. The relay kept 3 rooms with decided requests until their idle
  sweep. Not checked: names longer than 27 characters (none found in the dev map), a real
  phone and touch.
- Web pass 46, the "Prefer back roads" switch on a 27 km car drive ("Amaroo Road Shared Use
  Path", 27.2 km · about 26 min) at 568 x 320. Toggle row 16 to 552, 511 to 572 (61 px):
  label "Prefer back roads" on one line, sub "Avoids motorways where the map has another way
  through." on one line (both 448 px wide), switch 52 x 32 at 488 to 540, 526 to 558 (12 px
  gap from the text). Speed line "40, 50, 60, 70, 80 km/h". The body is 60 px tall (content
  797 px); the row is 1 px taller than the body. Scrolled so the switch sat fully in view
  (scrollTop 331: switch 195 to 227, hit test "BUTTON:switch:toggle"). A real click on the
  switch at (514, 211): aria-checked false to true, focus stayed on the switch, scrollTop
  stayed 331, no replan notice or error; the summary stayed "27.2 km | about 26 min" and the
  speed limits stayed the same (this route did not change; the map line was not compared). A
  real click again: aria-checked back to false, the same summary. No console errors.
  Screenshots checked and deleted. No code change from this pass. (A test click on (514, 117)
  hit the sheet Close button when the row was scrolled out of view; that was a test slip, not
  a bug.) The relay kept 3 rooms with decided requests until their idle sweep. Not checked: a
  route where the switch changes the drive (one with motorway segments), the public
  transport departure picker at 568 x 320, a real phone and touch.
- Web pass 47, public transport and the departure picker (Leave) at 568 x 320 on a 27 km
  trip ("Amaroo Road Shared Use Path"). A real click on the Public transport chip at (474,
  206) showed "about 1 h 24 min | arrive 08:49 | Leaves now at 07:25. Times are from the saved
  Weekday, 15 Dec 2026 timetable…" and the itinerary "Walk 350 m to Flinders Street Station |
  07:25–07:29 …". The Leave picker is 536 x 104 at 16 to 552: label "Leave" 16 to 52, date
  input 62 to 496 (434 x 48, "24/12/2026"), calendar button 504 to 552; second row: minus 62
  to 110 (disabled while leaving now), time input 118 to 496 (378 x 48, "07:25"), plus 504 to
  552 (48 x 48). The body is 60 px tall (content 691 px) and one picker row is 48 px, so one
  row shows at a time: with the picker top at 188 the date row sat 188 to 236 and the time
  row at 244 to 292 behind the foot. Real clicks at the centre of each button once scrolled
  10 px below the body top: "+" at (528, 214) replanned to "Leaves at 07:44 on Thu 24 Dec
  2026.", summary "about 1 h 26 min | arrive 09:10", time input 07:44, minus enabled, a Now
  button appeared in the row (65 x 48 at 487 to 552), focus stayed on "15 minutes later".
  "Pick a date" at (528, 214) opened the calendar: 352 x 304 at 212 to 564, 8 to 312 (all on
  screen), "December 2026", 31 days, selected and today "Thu 24 Dec 2026", focus on that
  day, scrolls 18 px inside (content 320, box 302); the last week row "28 29 30 31" sits at
  the bottom edge. A real click on "Fri 25 Dec 2026" at (437, 253) replanned to "Leaves at
  07:44 on Fri 25 Dec 2026.", date input 25/12/2026, calendar closed and focus went back to
  "Pick a date". A real click on Now at (519, 214) (hit test "BUTTON:Now") went back to
  "Leaves now at 07:30.", summary "about 1 h 25 min | arrive 08:55", Now gone. The foot
  button said "Invite friends to this trip" on this activity. No console errors. Screenshots
  checked and deleted. No code change from this pass. Seen and left as is: the two picker
  rows need a scroll each in the 60 px body, and the calendar's last week row sits at the
  bottom edge of the popup. Not checked: typing a date or time by hand and the bad-input
  hints, Escape with the calendar open, a real phone and touch.
- Web pass 48, typed date and time in the Leave picker and Escape with the calendar open, at
  568 x 320 on the same 27 km public transport trip (Melbourne time on the test day was
  Thu 24 Dec 2026, about 07:35). Bad time "25:99": aria-invalid true, red field border,
  hint "Use day/month/year and 24-hour time, like 19/12/2026 and 14:30.", plan unchanged
  ("Leaves now at 07:35"); on blur the field went back to "07:35" and the hint went away.
  Past time "00:10": aria-invalid true, hint "Choose a date and time from now on.", no
  replan; blur put back 07:35. Time "09:15": replanned to "Leaves at 09:15 on Thu 24 Dec
  2026.", "about 1 h 26 min | arrive 10:41". Bad date "31/02/2027": aria-invalid true, the
  first hint; blur put back 24/12/2026. Past date "01/12/2026": the second hint; blur put
  back 24/12/2026. Date "31/12/2026": replanned to "Leaves at 09:15 on Thu 31 Dec 2026." Then
  a real click on the calendar button opened the calendar (focus "Thu 31 Dec 2026"); Escape
  closed only the calendar: plan still open, focus back on "Pick a date". No console errors.
  Screenshots checked and deleted. No code change from this pass. Seen and left as is: the
  hint line (16 px) sits just below the 60 px body (at 246 to 262 for the time row, 302 to
  318 for the date row) behind the foot, so after a bad entry the red field shows at once
  and the hint needs a short scroll; the body content grows by 24 px to make room. Not
  checked: typing a date with the calendar open, a real phone keyboard and touch.
- Web pass 49, dark mode at 568 x 320: map, Home plan and live guidance. Light start:
  data-theme light, tokens --surface #fff, --text #14212e, --bg #f2efe7, body background
  rgb(242, 239, 231), white search bar. A real click on the theme button at (526, 278) (hit
  "Switch to dark mode") switched to data-theme dark, color-scheme dark, theme-color
  #0E141B, tokens --surface #161f29, --text #eef3f8, --bg #0e141b, body background rgb(14,
  20, 27), search bar rgb(22, 31, 41); the button label became "Switch to light mode" and kept
  focus; no sideways overflow. Home plan in dark: sheet rgb(22, 31, 41), title rgb(238, 243,
  248), sub line rgb(182, 194, 206), selected activity chip rgb(26, 46, 77). A real click on
  the head Start at (457, 114) started guidance in dark (banner "60 m Turn right", bar "350
  m · about 1 min | Following your position" with Voice on and End); a real click on End at
  (522, 252) went back to the plan. After closing the plan a real click on the button at
  (526, 278) ("Switch to light mode") went back to data-theme light and body background
  rgb(242, 239, 231). Screenshots of the dark map, plan bar and light map checked: text,
  buttons, chips and attribution all readable; the Saved data dot was red (stale data) in
  both themes, which is the data state, not the theme. No console errors. Screenshots
  deleted. No code change from this pass. Not checked: dark mode after a reload (whether the
  choice is remembered), dark mode on the other sheets, contrast measured to a standard, a
  real phone and touch.
- Web pass 50, theme memory and the auto theme at 568 x 320 (no code change). Start: saved
  value michi.theme = light, data-theme light, theme-color #F2EFE7, body rgb(242, 239, 231).
  A real click on the theme button at (526, 278): saved dark, data-theme dark, theme-color
  #0E141B, body rgb(14, 20, 27). Reload: at DOMContentLoaded the page already had
  data-theme dark and body rgb(14, 20, 27) (the inline head script used the saved choice
  before first paint); after the reload the button read "Switch to light mode". A real click
  back to light saved light; reload gave light again. With no saved value (auto) and the
  device emulated as dark: the open light page stayed light (it does not switch live), and a
  reload gave data-theme dark, theme-color #0E141B, body rgb(14, 20, 27), button "Switch to
  light mode". Emulating the device as light gave light on reload. Seen and left as is: in
  auto the theme follows the device at load, not live while the page is open; the toggle
  only switches between light and dark (a tap saves a fixed choice; auto is the default
  until the first tap). No console errors; no screenshots needed (colours read from the DOM).
  Not checked: a real device switching its colour setting, contrast to a standard, a real
  phone and touch.
- Web pass 51, "Prefer back roads" on a drive where it changes the route, at 568 x 320.
  "Haileybury College Trail" (45.6 km · about 30 min): the plan read "Uses 42.2 km of
  freeway. Time is worked out from road speed limits. No live traffic.", speed limits "40,
  50, 60, 80, 100 km/h", switch off. After a wheel, a real click on the switch at (514, 211)
  (hit "BUTTON:switch:toggle") turned it on and replanned within 300 ms: summary "45.1 km
  | about 37 min", speed limits "40, 50, 60, 70, 80, 90 km/h", caption "No freeways on
  this route. Time is worked out from road speed limits. No live traffic.", no notice,
  scrollTop stayed 331, focus stayed on the switch. A real click again went back to "45.6
  km | about 30 min" and "40, 50, 60, 80, 100 km/h". "Amaroo Road Shared Use Path" (27.2
  km · about 26 min): caption "No freeways on this route." before and after; the switch
  saved on and off with the same summary, the same speed limits and no notice, as its route
  has no freeway. No console errors. Screenshots of the switch on checked and deleted. No
  code change from this pass. Not checked: the map route line itself before and after the
  switch, a real phone and touch.
- Web pass 52, the Walk, Road bike and Mountain bike plans at 568 x 320, on Home (350 m) and
  on "Amaroo Road Shared Use Path" (27 km). Home, Car: "350 m | about 1 min", head Start
  present, foot "Invite friends to this drive". Real clicks on the activity chips (row
  scrolled sideways to bring each chip into view): Walk -> "350 m | about 4 min", note "Time
  assumes a 5 km/h walking pace…", block "WALK | Average pace 5 km/h | Off-road 0 m", foot
  "Invite friends to this walk"; Road bike -> "about 1 min", "ROAD BIKE | Average pace 22
  km/h | Off-road 0 m", foot "Invite friends to this ride"; Mountain bike -> "about 1 min",
  "MOUNTAIN BIKE | Average pace 16 km/h | Off-road 0 m", same foot; Car again -> the car plan
  back with head Start and its own foot. For the three non-car activities the head Start and
  the floating Start were both absent (Start is a car feature), focus stayed on the chip,
  no warning or status line, no console error. On the 27 km destination: Car "27.2 km |
  about 26 min"; Walk "27.6 km | about 5 h 31 min" with "Off-road 5.9 km"; Road bike "27.7
  km | about 1 h 16 min" with "Off-road 8.2 km"; Mountain bike "28.1 km | about 1 h 45 min"
  with "Off-road 10.0 km". Each time matches its profile pace. Screenshots of the walk and
  road bike plans checked (selected chip outlined, the row scrolls sideways, foot label
  changes per activity) and deleted. No code change from this pass. Seen and left as is:
  switching activity scrolls the chip row so Car is partly or fully off to the left. Not
  checked: a destination with no walk or ride route (the "No … route" message), a real
  phone and touch.
- Web pass 53, an invite link opened by a signed-out visitor at 568 x 320. A new browser
  context held only the preview gate cookies (no michi_session cookie, empty storage). It
  opened the invite link and, after 11 s, the app showed the Drive plan to Swanston Street
  on the real data: head 80 to 180 with Start and the group button "2", notice "You were
  invited to this drive.", body 180 to 240 (60 px, the notice fills the first row and the
  activity chips show below the fold), "350 m | about 1 min", "YOUR CAR | No car in your
  garage yet. Add one…" with the "Add your car" button, foot "Invite friends to this
  drive". The search bar showed the sign-in outline icon (not an avatar); the Account
  button was present; no sign-in wall and no dialog; focus on "Close drive plan"; no sideways
  overflow. The host tab saw the group button go to "2", so the visitor joined the drive
  without an account. One console error: a 401 response (the account check with no session,
  expected when signed out). Screenshot checked and deleted. No code change from this pass.
  (Notes for a next run: the sandbox browser blocks http://127.0.0.1:3000 and
  http://localhost:3000 with ERR_BLOCKED_BY_ADMINISTRATOR, and the preview host answers 403
  without the preview cookies, so a signed-out context needs the two
  __Host-freebuff-cloud-preview cookies only.) Not checked: the group sheet and a stop
  request from a signed-out member, the name shown for the visitor, signing in from the
  invite screen, a real phone and touch.
- Web pass 54, a signed-out guest in the group drive at 568 x 320: group sheet, stop request,
  vote and popup. The guest context again held only the preview gate cookies. Host: Home
  plan, Invite link, invite sheet closed. Guest opened the link (11 s), then a real click on
  the group button "2" at (470, 118) opened the Group drive sheet (80 to 320; head 68 px,
  body 92 px, content 287 px; foot "Request a stop"). The sheet read "No stop requests yet."
  and "IN THIS DRIVE | TD Test Driver HOST | GU Guest YOU", both "Shown on everyone's map |
  Live"; the name field held "Guest" (the default name for a signed-out visitor, no Host
  badge). A real click on "Request a stop" at (284, 279) (hit "BUTTON:Request a stop") opened
  the picker; a click on the map at (284, 180) gave "Lookout | 310 m along the route |
  Cancel | Send request"; Send request gave the guest card "Your request · 310 m along | 0
  accepted · 0 declined · 1 waiting | Waiting for the others to vote." The host tab showed
  group button "2" and its group sheet card "Lookout | Guest asks to stop here · 310 m along
  | 0 accepted · 0 declined · 1 waiting | Decline | Accept". After a wheel, a real click on
  Accept at (414, 236) (hit button "Accept"; the button sat at 212 to 260 in the body 148 to
  240) settled the request as accepted: host history row "Lookout · Added to the route |
  Guest · 0 declined, 1 accepted". The guest got the popup "Stop added to the route | Your
  Lookout stop is now on the route for everyone in the drive. | 0 declined, 1 accepted. |
  OK" (400 x 275 at 84 to 484, 23 to 298; OK 232 to 280; focus "OK") and the same history
  row. One console error in the guest context: a 401 response (the account check, expected
  when signed out). Screenshots checked and deleted. No code change from this pass. (In a
  first try the Accept click did not fire because my test gate rejected the button whose
  bottom 20 px sit behind the foot at that scroll; it is the known vote-card papercut.) The
  relay kept 1 room with a decided request until its idle sweep. Not checked: the guest
  renaming themselves, the guest voting on someone else's request, signing in from the
  invite screen, a real phone and touch.
- Web pass 55, a signed-out guest renames themselves and votes on the host's stop request at
  568 x 320. Guest (fresh context with only the preview gate cookies) joined by the invite
  link: members "TD Test Driver HOST" and "GU Guest YOU", name field "Guest". Typed "Sam"
  into the name field and left the field: the guest's member row became "SA Sam YOU", the
  name field held "Sam", and the host's group sheet member list showed "TD Test Driver YOU
  HOST" and "SA Sam" (the rename reached the host). The host requested a Lookout stop (real
  click "Request a stop" at (284, 279), map click at (284, 180), Send request): host card
  "Your request · 310 m along | 0 accepted · 0 declined · 1 waiting | Waiting for the others
  to vote." The guest's card read "Lookout | Test Driver asks to stop here · 310 m along | 0
  accepted · 0 declined · 1 waiting | Decline | Accept". A wheel moved the guest body to
  scrollTop 92 (Accept 288 to 539, 212 to 260); a real click on Accept at (414, 236) (hit
  button "Accept") settled the request at once (two members): the card went away and the
  guest saw history "Lookout · Added to the route | Test Driver · 0 declined, 1 accepted"
  and no popup. The host (requester) got the popup "Stop added to the route | Your Lookout
  stop is now on the route for everyone in the drive. | 0 declined, 1 accepted. | OK" (400 x
  275 at 84 to 484, 23 to 298; focus "OK") and the same history row. After leaving the name
  field, focus sat on the sheet (not on a control). One console error in the guest context:
  a 401 response (the account check, expected when signed out). Screenshots checked and
  deleted. No code change from this pass. The relay kept 2 rooms with decided requests
  until their idle sweep. Not checked: signing in from the invite screen, a guest voting
  with three or more members (the "You accepted. Waiting for the others." state), a real
  phone and touch.
- Web pass 56, a signed-out guest signs in from inside a group drive at 568 x 320. The
  guest (fresh context, preview gate cookies only) joined by invite link, then a real click
  on the Account button at (524, 40) (hit "circle:Account") opened the Account sheet (80 to
  320; head 68 px, body 148 to 306 = 158 px, content 652 px, no foot; the sheet overlays the
  drive). Signed out it opened on the "Create account" tab: intro line "An account keeps
  your garage, Home and Work, and your name in group drives…", tabs "Create account" (20 to
  282) and "Sign in" (286 to 548) at 196 to 244, fields Your name, Email, Password, submit
  "Create account", "or continue with": Google ("not set up on this relay") and Facebook.
  A real click on the "Sign in" tab at (417, 220) selected it: Email, Password, submit "Sign
  in" at 436 to 490, "Forgot password?". Typed reset-flow@example.com and its password,
  scrolled the submit to 163 to 217 and clicked it at (284, 190) (hit "Sign in"): after 6 s
  the sheet showed the signed-in view "RT | Reset Tester | reset-flow@example.com · signed in
  with email | Your garage, Home and Work are saved to this account… | Name in group drives
  | Save name | Sign out | DRIVE NOTIFICATIONS… | APPEARANCE", focus "Close account", and
  the top bar button read "Account: Reset Tester" with initials RT. A real click on Close
  account at (536, 118) went back to the Drive plan: the invited drive was still open (group
  button "2", notice "You were invited to this drive."), avatar RT. The guest's group sheet
  then listed "TD Test Driver HOST" and "RT Reset Tester YOU"; the host's group sheet listed
  "TD Test Driver YOU HOST" and "RT Reset Tester" (the guest's name in the drive became the
  account name instead of "Guest"). One console error in the guest context: a 401 response
  (the account check, expected when signed out). Screenshots checked and deleted. No code
  change from this pass. (The Reset Tester account was used for the sign-in so the Test
  Driver account of the host was not touched.) The relay kept 3 rooms with decided requests
  until their idle sweep. Seen and left as is: when signed out the Account sheet opens on
  "Create account", not "Sign in". Not checked: a wrong password message in this screen,
  creating an account from inside a drive, signing out while in a drive, a real phone and
  touch.
- Web pass 57, wrong password and sign-out from inside a group drive at 568 x 320. Guest
  context (preview gate cookies only) joined by invite link, opened Account (real click at
  (524, 40)) and the "Sign in" tab. Typed reset-flow@example.com with a wrong password,
  scrolled the submit to 163 to 217 and clicked it at (284, 190) (hit "Sign in"): the form
  showed "That email and password do not match an account." (role alert, 19 px tall at 163
  to 182, above the Sign in button, in view in the body 148 to 306) and the top bar stayed
  "Account" (signed out). Then signed in with the right password (submit real click at (284,
  187)): view "Reset Tester | reset-flow@example.com · signed in with email … Sign out …",
  top bar "Account: Reset Tester" RT. Scrolled and clicked "Sign out" at (421, 184) (hit
  "Sign out"): after 4.5 s the Account sheet was the signed-out form again (Create account |
  Sign in tab, Sign in selected, Email kept the typed address), top bar back to "Account"
  with no initials, no "signed out" message. Closed with a real click on Close account at
  (536, 118): the Drive plan was still open (group button "2", "You were invited to this
  drive."). In the drive the guest kept the name "RT Reset Tester" after sign-out: the
  guest's group sheet listed "TD Test Driver HOST" and "RT Reset Tester YOU", the host's
  listed "TD Test Driver YOU HOST" and "RT Reset Tester" (the name does not go back to
  "Guest"). One console error in the guest context: a 401 response (the account check,
  expected when signed out). Screenshots checked and deleted. No code change from this
  pass. Seen and left as is: after sign-out the name in the drive stays the account name,
  the form keeps the email, and there is no "signed out" line; the error text stays above
  the Sign in button and focus goes to the sheet, not to a control. (In a first try my test
  clicked the "Sign in" tab instead of the submit button, so the form only cleared the
  error; the submit was then targeted by selector.) The relay kept 3 rooms with decided
  requests until their idle sweep. Not checked: creating an account from inside a drive, a
  guest voting with three or more members, a real phone and touch.
- Web pass 58, four members in a drive at 568 x 320: host (Test Driver) plus three
  signed-out guests in three separate contexts (Guest, Alex, Kim, each by invite link).
  Host group sheet: TD Test Driver HOST, GU Guest, AL Alex, KI Kim. Host asked for a
  Lookout stop (real clicks: Request a stop at (284, 279), map at (284, 180), Send
  request): card "Your request · 310 m along | 0 accepted · 0 declined · 3 waiting |
  Waiting for the others to vote." Guest: scrolled, real click on Accept at (414, 184)
  (hit "Accept") gave the waiting card "Test Driver asks to stop here · 310 m along | 1
  accepted · 0 declined · 2 waiting | You accepted. Waiting for the others. | Change"
  (card 74 to 221, 147 px; Change 160 to 208, 271 to 539, hit "Change"; same after 2.5 s);
  host then read "1 accepted · 0 declined · 2 waiting". Alex: real click on Decline at (155,
  184) gave "1 accepted · 1 declined · 1 waiting | You declined. Waiting for the others. |
  Change"; host read "1 accepted · 1 declined · 1 waiting". Kim: real click on Accept at
  (414, 184) settled the request (all voted, 2 accepted, 1 declined): Kim, Guest and host
  each got history "Lookout · Added to the route | Test Driver · 1 declined, 2 accepted";
  the host (requester) got the popup "Stop added to the route | … | 1 declined, 2 accepted.
  | OK"; no voter got a popup. One 401 per guest context (the account check, expected).
  Screenshots checked and deleted. No code change from this pass. (First, a three-member
  try with two tabs in one context showed that the name in the group drive is one setting
  per browser: renaming in the second tab renamed the first tab too, so the roster showed
  two members named Alex with the same initials, each with its own client id. With three
  members (two voters) the first Accept already settles the request, because accept ≥
  decline + waiting (1 ≥ 0 + 1). Both are the designed behaviour, not bugs.) The relay
  kept 3 rooms with decided requests until their idle sweep. Seen and left as is: in the
  waiting card (147 px in the 92 px body) the summary line is cut at the top of the body
  after the scroll; the Change button and the text are fully in view. Not checked: the
  Change button itself, a request that is declined by most voters, a real phone and touch.
- Web pass 59, the Change button and a declined request at 568 x 320, four members (host
  Test Driver plus three signed-out guests: Guest, Alex, Kim). Host asked for a Lookout
  stop: "0 accepted · 0 declined · 3 waiting". Guest: real click Accept at (414, 184) (hit
  "Accept") gave "You accepted. Waiting for the others. | Change"; a real click on Change at
  (405, 184) (hit "Change") brought back "… 1 accepted · 0 declined · 2 waiting | Decline |
  Accept" (both buttons at 160 to 208, hits Decline and Accept). The summary kept "1
  accepted" until the new vote arrived. Guest then clicked Decline at (155, 184) (hit
  "Decline"): the card read "0 accepted · 1 declined · 2 waiting | You declined. Waiting for
  the others. | Change" (the accept was replaced, not added) and the host read "0 accepted ·
  1 declined · 2 waiting". Alex clicked Decline at (155, 184) (hit "Decline"): with 2
  declined against 0 accepted and 1 waiting the request was settled as declined before Kim
  voted: history "Lookout · Declined | Test Driver · 2 declined, 0 accepted" on Alex, on the
  host and (after a fresh real click on the group button "4") on Kim's group sheet, which
  still listed the 4 members. The host (requester) got the popup "Stop request declined |
  More people declined your Lookout stop than accepted it, so it was dropped from the
  drive. | 2 declined, 0 accepted. | OK". No voter got a popup; Kim stayed in the drive
  with group button "4". One 401 per guest context (the account check, expected).
  Screenshots checked and deleted. No code change from this pass. Seen and left as is: after
  Change the summary still counts the old vote until the new one; in the voted card the
  summary line is cut at the body top after the scroll. (In the first run my test closed
  Kim's sheet with the wrong close button and read the Drive plan body; the second run
  closed it with a real click on "Close group drive" and opened it again with a real click
  on the group button.) The relay kept 4 rooms with decided requests until their idle
  sweep. Not checked: a request declined while the requester is offline, a real phone and
  touch.
- Web pass 60, narrow portrait 320 x 568 with a long destination name. Search "Amaroo"
  gave one result ("Amaroo Road Shared Use Path | Cycleway · Victoria | 26.0 km"; the name is
  cut with an ellipsis in the 320 px result row); a real click on the result at (160, 520)
  opened the Drive plan (sheet 227 to 568). The head was 130 px tall: the title wrapped to
  two lines ("Amaroo Road / Shared Use Path", 236 px wide, 249 to 309, no cut), the close X
  at the right did not overlap it, and the line under read "Cycleway, Victoria · 26.0 km
  from you". The floating Start button (117 x 52 at 102 to 218, 161 to 213) was above the
  sheet and a hit test hit "Start". Body 357 to 488 (131 px, content 851 px, no sideways
  scroll): activity row with Car selected, then Mountain bike and the start of Road bike
  (sideways row), "STOPS IN ORDER + Add stop", route "27.2 km | about 26 min | No freeways
  on this route."; foot "Invite friends to this drive". No sideways page scroll (0).
  Screenshots checked and deleted. No code change from this pass. (My activity chip click
  did not find the chip at this width, so the route was the default Car route.) The relay
  kept 4 rooms with decided requests until their idle sweep. Not checked: a walk or cycle
  route to this destination, the group button next to this long name, the result row with
  a longer name, a real phone and touch.
- Web pass 61, the group button next to the long destination name at 320 x 568. Tab: search
  "Amaroo", real click on the result, Drive plan opened (head 130 px, body 131 px, title
  236 px wide in 2 lines). Real click on "Invite friends to this drive" at (160, 527),
  invite link copied, invite sheet closed by a real click at (288, 158) (hit "Close
  invite"). A signed-out guest joined by the link. The host's plan head grew to 176 px (227
  to 403): title 164 px wide in 3 lines ("Amaroo / Road Shared / Use Path", 249 to 339),
  group pill "2" (60 x 48 at 192 to 252, 241 to 289, hit "Group drive, 2 in the drive"),
  close X (48 x 48 at 264 to 312, hit "Close drive plan"); no pair of title, group pill and
  close overlapped. Subtitle "Cycleway, Victoria · 26.0 km from you" wrapped to 2 lines. Body
  403 to 488 = 85 px (content 897 px, no sideways scroll), so the activity row is visible
  and the rest scrolls; foot "Invite friends to this drive". Floating Start button (117 x 52
  at 102 to 218, 161 to 213) hit "Start"; no sideways page scroll. Screenshot checked and
  deleted. No code change from this pass. The relay kept 5 rooms with decided requests
  until their idle sweep. Not checked: the group pill with 3 or more members at this
  width, a directory name longer than 27 characters, a real phone and touch.
- Web pass 62, the group drive vote card on a narrow portrait screen, 320 x 568, three
  members (host Test Driver plus two signed-out guests). Host on the Home plan: real click
  "Invite friends to this drive" at (160, 527), invite link, real click on "Close invite" at
  (288, 158). Guests joined; real click on the group pill at (222, 265) (hit "Group drive, 3
  in the drive") opened the Group drive sheet (120 to 568: head 68 px, body 188 to 488 = 300
  px, foot "Request a stop"; no sideways scroll). Real click on "Request a stop" at (160,
  527): the picker covered the map with a top bar (12 to 215: "Request a stop | Cancel |
  Lookout | Fuel station | Food | Stop | Tap the map near the route to place the stop.") and
  a bottom Cancel; a real click on the map at (24, 214) selected a stop 230 m along
  ("Lookout | 230 m along the route | Cancel | Send request") and Send request sent it. Host
  card "Your request · 230 m along | 0 accepted · 0 declined · 2 waiting | Waiting for the
  others to vote." (288 px wide, 116 px tall, no overflow). Guest A opened the sheet with a
  real click and saw "Test Driver asks to stop here · 230 m along | 0 accepted · 0 declined ·
  2 waiting | Decline | Accept": Decline (127 x 48 at 29 to 156) and Accept (127 x 48 at 164
  to 291) sat side by side, both hit tests landed on the buttons. Real click on Decline at
  (93, 224) (hit "Decline") gave "0 accepted · 1 declined · 1 waiting | You declined.
  Waiting for the others. | Change": the text wrapped to 3 lines (110 px wide) beside Change
  (144 x 48 at 147 to 291), no overlap and no card overflow. Host then read "0 accepted · 1
  declined · 1 waiting"; Guest B saw Decline and Accept. No sideways scroll. One 401 per guest
  context (the account check, expected). Screenshots checked and deleted. No code change
  from this pass. Seen and left as is: when the voted card is scrolled into the body, its
  summary line is cut at the body top (the known vote-card papercut); the picker at this
  width keeps a strip of map between the top bar and the bottom bar to tap on. (My first
  two tries could not click the Home chip because a stop picker from the first try was still
  open over the map; I cancelled it and ran the flow again.) The relay kept 1 room with a
  decided request until its idle sweep. Not checked: the group pill with 3 members next to a
  long destination name, a real phone and touch.
- Web pass 63, the group pill with 3 members next to the longest destination name found in
  the map search at 320 x 568. The searches Trail, Path and Shared gave 21 cycleways and
  tracks; the longest name was "Traralgon to Morwell Shared Path" (32 characters). Search
  "Traralgon" gave 5 results; a real click on the shared path result at (160, 331) opened
  the Drive plan (head 130 px, body 131 px; title 236 px wide in 2 lines). Real click on
  "Invite friends to this drive" at (160, 527); two signed-out guests joined in two separate
  contexts; the invite sheet was closed with a real click at (288, 158) (hit "Close
  invite"). With the drive the host plan head was 176 px (227 to 403): title 164 px wide in
  3 lines ("Traralgon to / Morwell / Shared Path", 249 to 339), group pill "3" (60 x 48 at
  192 to 252, hit "Group drive, 3 in the drive"), close X (48 x 48 at 264 to 312, hit "Close
  drive plan"); no pair of title, pill and close overlapped; subtitle "Cycleway, Victoria ·
  136 km from you" wrapped to 2 lines. Body 403 to 488 = 85 px (content 929 px, no sideways
  scroll); foot "Invite friends to this drive"; floating Start button hit "Start"; no
  sideways page scroll. Screenshot checked and deleted. No code change from this pass. The
  relay kept 1 room with a decided request until its idle sweep. Not checked: a pill with
  10 or more members at this width, a destination name longer than 32 characters, a real
  phone and touch.
- Web pass 64, the Saved data panel on a narrow portrait screen, 320 x 568. The pill
  (stale, red dot) sat at 16 to 84, 266 to 302; a real click at (50, 284) opened the panel
  at 16 to 304, 310 to 526 (288 x 216, no scroll): "Saved data | Fuel prices are 8 days
  old. | Prices may be out of date. Check for updates when you have internet. | Timetable
  is valid to 14 Mar 2027. | Checked 5 h ago. | Check for updates". The panel is drawn over
  the bottom bar; the button (150 x 44 at 31 to 181, 469 to 513) hit at its centre (106,
  491) and the rest state fit the screen. A real click on it showed "Checking…" for about
  1.2 s, then "Checked just now." and the message "A newer timetable is saved. Reload Michi
  to use it." (fuel row still stale). BUG: that message made the panel 260 px tall (310 to
  570), so its bottom 2 px (padding and rounded corners) were cut off at the bottom of the
  568 px screen; the button stayed in view. Fix in client/src/styles/freshness.css:
  @media (max-width: 400px) and (min-height: 481px) { .data-status__panel { max-height:
  calc(50vh - 34px); overflow-y: auto; } } (short screens keep their own rule). After the
  build (sw.js michi-shell-4a1fe7dbf154) and reload: opened panel 310 to 526, max-height
  250 px, overflow auto; a check then returned "You have the latest saved data." and the
  panel 310 to 552 fit the screen. With the old two-line message added again as test text
  in the page (not from the app), the panel was capped at 250 px (310 to 560, inside the
  screen), scrolled 36 px inside, and after the scroll the button (503 to 547) hit at its
  centre and ran the check. Test text removed, panel closed. Screenshots checked and
  deleted.   Not checked: a narrow screen with the panel open and the keyboard up, a real
  phone and touch.
- Web pass 65, live guidance on a narrow portrait screen, 320 x 568. Real click on the
  Home place button at (64, 102) (96 x 48 at 16 to 112, 78 to 126, hit "Home") opened the
  Drive plan with the floating Start (117 x 52 at 102 to 218, 161 to 213, hit "Start").
  Real click on Start at (160, 187) closed the plan and started guidance: banner at 12 to
  308, 80 to 160 (296 x 80) reading "60 m | Turn right"; bottom bar at 0 to 320, 414 to 568
  (154 px) reading "350 m · about 1 min | Waiting for a GPS fix… | Voice on | End | ©
  OpenStreetMap contributors", with Voice on (92 x 48 at 16 to 108, hit "Voice on") and End
  (61 x 48 at 116 to 177, hit "End") on one row. Banner and bar both fit the screen; no
  sideways page scroll. After 8 s the same waiting state (this fresh page had no simulated
  position; live tracking was checked at 568 x 320 in earlier passes). Real click on End at
  (146, 500) ended guidance and went back to the map with the Drive plan open (Start
  visible, nav bar gone). Screenshots checked and deleted. No code change from this pass.
  Not checked: guidance at this width with a moving position (next turn, off route, arrived,
  voice on), a real phone and touch.
- Web pass 66, live guidance at 320 x 568 with a moving position. The page geolocation was
  patched live; fixes were fed by hand from the origin [144.969, -37.8165] toward Home
  [-37.818551, 144.967831]. Real click on Start at (160, 187) (plan was open): banner "60 m
  | Turn right", bar "350 m · about 1 min | Waiting for a GPS fix… | Voice on | End". After
  the first fixes the bar read "Following your position", banner still "60 m | Turn
  right". About half way (-37.8175255, 144.9684155): banner "70 m | Turn left", bar "190 m ·
  about 1 min". About 200 m west of the route (-37.8175, 144.9660): banner "70 m | Bear
  left", bar "270 m · about 1 min"; no off-route notice appeared (no claim about that
  state). Back on the route: banner "80 m to go | Arrive at your destination", bar "80 m ·
  about 1 min". At Home: banner 96 px tall (12 to 308, 80 to 176) "Arrived | You have
  arrived at your destination."; bar 104 px tall (0 to 320, 464 to 568) "Arrived | Trip
  complete | Voice on | Done | © OpenStreetMap contributors", Voice on (92 x 48 at 134 to
  226) and Done (70 x 48 at 234 to 304, hit "Done") side by side at the right. Banner and
  bar fit the screen at every step; no sideways page scroll; no notice overflow. Real click
  on Done at (269, 500) ended guidance and went back to the map with the Drive plan open.
  Screenshots checked and deleted. No code change from this pass. Not checked: the
  off-route notice, voice audio, a real phone and touch.
- Web pass 67, automatic reroute off the route at 320 x 568. Page geolocation patched (reused
  from pass 66); real click on Start at (160, 187). With fixes half way along the Home route
  the banner read "80 m to go | Arrive at your destination", bar "80 m · about 1 min".
  Then fixes about 210 m west of the route (-37.8175, 144.9660), 5 to 6 in a row half a
  second apart: the banner changed to "70 m | Bear left", bar "270 m · about 1 min"; a
  MutationObserver on the whole page saw no further change and no off-route notice, so
  nothing visible happened at that offset. Then fixes about 440 m west (-37.8175,
  144.9640), 6 in a row: the bar changed to "780 m · about 1 min" and the banner to "50 m |
  Turn left", with the route line redrawn from the new position (a new 780 m route replaced
  the 350 m route: the automatic reroute works). The notice "You are off the route. Finding
  a new way…" did not appear in the DOM at any point: the local recalculation is fast, so
  the notice is set and cleared before a paint. No console errors; banner (80 to 160) and
  bar fit the screen; no sideways scroll. Real click on End went back to the map with the
  Drive plan open. Screenshot checked and deleted. No code change from this pass. Seen and
  left as is: the off-route notice is not visible when the reroute resolves at once. The
  relay had no open rooms. Not checked: the notice when the map data cannot be loaded (the
  offline message), voice audio, a real phone and touch.
- Web pass 68, a far destination (Traralgon to Morwell Shared Path, 136 km away) at 568 x
  320 in Car, Walk and Road bike. Search "Traralgon", real click on the shared path result
  at (284, 237): Drive plan opened (80 to 320; head 100 px with "Start" in it, body 60 px).
  Car: "155 km | about 1 h 35 min | Uses 121 km of freeway…", foot "Invite friends to this
  drive". Real click on the Walk chip at (422, 206) (hit "Walk"): a 161 km walk route was
  found, "about 32 h 14 min | Time assumes a 5 km/h walking pace. Uses footpaths, shared
  paths, hiking tracks and roads, and leaves out motorways… | WALK | Average pace | 5 km/h
  | Off-road | 49.0 km", foot "Invite friends to this walk"; the head had no Start button
  (guidance is for Car only). Real click on the Road bike chip at (311, 206) (hit "Road
  bike"): a 160 km ride route, "about 7 h 17 min | Time assumes a 22 km/h average… | ROAD
  BIKE | Average pace | 22 km/h | Off-road | 34.4 km", foot "Invite friends to this ride".
  No "No route on this map" state appeared for any of the three modes (routing covered the
  whole 136 km), so that error block is still unchecked. No sideways scroll; the activity
  row is the whole visible body at first (route summary below the fold). Screenshots checked
  and deleted. No code change from this pass. The relay had no open rooms. Not checked: the
  "No route on this map" block, the far-route map view (map is at the origin end), a real
  phone and touch.
- Web pass 69, Public transport to the far destination (Traralgon to Morwell Shared Path,
  136 km) at 568 x 320. Plan opened (Car active). The Public transport chip sat at 473 to
  632 (the right part cut at the edge of the 568 px screen); a real click on its visible
  centre at (552, 206) hit "Public transport", selected it, and the row scrolled it into
  view (395 to 554). The plan then showed a public transport trip: "about 3 h 21 min |
  arrive 14:27 | Leaves now at 11:06. Times are from the saved Weekday, 15 Dec 2026
  timetable. Walking legs are straight-line estimates at 4.8 km/h, not footpath routes. No
  live delays. | LEAVE | PUBLIC TRANSPORT PLAN | Walk 2.4 km to Richmond Station |
  11:06–11:37 · about 31 min | Train Traralgon towards Traralgo…"; foot "Invite friends to
  this trip". No "No public transport route" error appeared. The LEAVE row (16 to 552, 454
  to 558, 104 px: date field 24/12/2026 and calendar button) sat below the 60 px body;
  after a scroll the date row showed in the body (188 to 292, its lower part behind the
  foot, as known for this screen) and the time row further down. No sideways scroll. No
  warning block or overflow. Screenshots checked and deleted. No code change from this
  pass. The relay had no open rooms. Not checked: the "No public transport route" and "No
  route on this map" error blocks, a real phone and touch.
- Web pass 70, the "No public transport route" error at 568 x 320. Public transport to the
  far path (Traralgon to Morwell Shared Path): weekday plan "about 3 h 15 min | arrive 14:30
  | Leaves now at 11:15"; the LEAVE fields are text inputs "Departure date" (dd/mm/yyyy) and
  "Departure time" (HH:MM). Date 26/12/2026: "about 3 h 7 min | arrive 14:22 | Leaves at
  11:15 on Sat 26 Dec 2026. Times are from the saved Saturday, 19 Dec 2026 timetable…".
  Date 26/12/2026 with time 03:00: a trip was found, "about 6 h 7 min | arrive 09:07 |
  Leaves at 03:00 on Sat 26 Dec 2026…". Date 01/01/2027 with time 23:55: the plan showed
  the warning block "No public transport route | No public transport route to Traralgon to
  Morwell Shared Path at this time on the saved timetable. It covers trains, trams, city and
  town buses, and regional coaches." (536 x 102 at 16 to 552; no overflow). In this state the
  head read "Drive plan", the body had no Start and no foot, and the body grew to 126 px
  (180 to 306, content 264 px): scrolled to the end the whole warning sat at 204 to 306 in
  view. No sideways scroll. Screenshot checked and deleted. No code change from this pass.
  The relay had no open rooms. Not checked: the "No route on this map" block for a car,
  walk or ride trip, a real phone and touch.
- Web pass 71, looking for the "No route on this map" block at 568 x 320. Car routes were
  found for nine cycleways and tracks from the map search (real click on the result each
  time): Wattle Path Spur Road (61.5 km away), Old Traralgon Road (153 km), House Creek
  Pathway (252 km), K Road Cliffs Path (27.3 km), Eildon Shared Trail (101 km), Guy Road
  Shared Pathway (77.7 km), Upfield Shared Path (4.2 km), Green Spine Shared Path (29.1
  km), Merri Cutting Shared Path (228 km); no warning block appeared for any of them. On
  the farthest, House Creek Pathway: Car "308 km | about 3 h 3 min"; real click on the Walk
  chip at (344, 206) (hit "Walk", after the row was scrolled sideways to it) gave "307 km |
  about 61 h 24 min", foot "Invite friends to this walk"; real click on the Road bike chip
  at (271, 206) (hit "Road bike") gave "336 km | about 15 h 16 min", foot "Invite friends to
  this ride". No warning block in any mode; no sideways scroll. So the "No route on this map"
  block (car, walk or ride) is still unchecked: the bundled map gives a route to every
  destination tried. No code change from this pass. No screenshot kept. The relay had no
  open rooms. Not checked: the "No route on this map" block, the "map data could not load"
  message, a real phone and touch.
- Web pass 72, the "No route on this map" block and the "map data could not load" message at
  568 x 320. In a fresh signed-out context (no service worker) the trail data request
  (victoria-trails.json) was aborted once, then Road bike was planned to the Amaroo Road
  Shared Use Path (26.0 km away; Car first gave "27.2 km | about 26 min"). Road bike showed
  the warning block "No route on this map | The map data could not load. Check your
  connection and try again." (536 x 64 at 16 to 552; no overflow). In this state the head
  read "Drive plan", the plan had no foot, the body grew to 126 px (180 to 306, content
  110 px): scrolled to the end the whole warning sat at 242 to 306 in view. No sideways
  scroll. Then the block was lifted and a real click on Walk gave a route again: "27.6 km |
  about 5 h 31 min", foot "Invite friends to this walk", body back to 60 px. The console
  showed the expected failed request and one 401 for the signed-out account call. Screenshot
  checked and deleted. No code change from this pass. The relay had no open rooms. Not
  checked: a real phone and touch.
- Web pass 73, public transport to a far trail with no nearby stop at 568 x 320: House Creek
  Pathway (252 km away). Car planned first; a real click on the Public transport chip at (474,
  206) (hit "Public transport") showed the warning "No public transport route | No public
  transport route to House Creek Pathway at this time on the saved timetable. It covers
  trains, trams, city and town buses, and regional coaches." (536 x 83 at 16 to 552; no
  overflow). The plan had no foot; the body grew to 126 px (180 to 306, content 245 px);
  scrolled to the end the whole warning sat at 223 to 306 in view, above it the LEAVE time
  stepper (11:45). No sideways scroll. Screenshot checked and deleted. No code change from
  this pass. The relay had no open rooms. Not checked: the "no stop within 2.5 km" message,
  a real phone and touch.
- Web pass 74, the "no stop within 2.5 km" message at 568 x 320. Public transport stayed
  selected from the last pass. A real click on the result Wattle Path Spur Road (Track,
  61.5 km away) showed the warning "No public transport route | No train, tram, coach or bus
  stop within 2.5 km of Wattle Path Spur Road on the saved timetable." (536 x 83 at 16 to
  552; no overflow). The plan had no foot; the body grew to 126 px (180 to 306, content 245
  px); scrolled to the end the whole warning sat at 223 to 306 in view, above it the LEAVE
  time stepper (11:55). No sideways scroll. Screenshot checked and deleted. No code change
  from this pass. The relay had no open rooms. Not checked: distance errors from the start
  point (home or work more than 2.5 km from a stop), a real phone and touch.
- Web pass 75, public transport with a date outside the saved timetable at 568 x 320. The
  saved timetable covers 9 Dec 2026 to 14 Mar 2027. Public transport to Traralgon to
  Morwell Shared Path with date 15/03/2027 and time 12:05 found a trip ("about 2 h 38 min
  | arrive 14:43", foot "Invite friends to this trip"). With date 15/03/2027 and time
  23:55 the plan showed the warning "No public transport route | No public transport
  route to Traralgon to Morwell Shared Path at this time on the saved timetable. It covers
  trains, trams, city and town buses, and regional coaches. The saved timetable covers 9
  Dec 2026 to 14 Mar 2027. This date is outside that window, so check times before you
  travel." (536 x 121 at 16 to 552; no overflow in width or height). The plan had no foot;
  the body grew to 126 px (180 to 306, content 283 px); scrolled to the end the whole
  warning sat at 185 to 306 in view. The LEAVE fields kept 15/03/2027 and 23:55. No
  sideways scroll. Screenshot checked and deleted. No code change from this pass. The
  relay had no open rooms. Not checked: the "stop within 2.5 km of your start point"
  message (the web app starts every trip at the fixed city start point, which is near
  stops), a real phone and touch.
- Web pass 76, the "Prefer back roads" switch at 568 x 320: Car to Traralgon to Morwell
  Shared Path. The switch row was 536 x 61 at 16 to 552; the switch was 52 x 32 at 488 to
  540, role switch, checked false. Label "Prefer back roads | Avoids motorways where the
  map has another way through." Base route "155 km | about 1 h 35 min | Uses 121 km of
  freeway". A real click on the switch at (514, 210) (hit "toggle") re-planned in about
  0.8 s: "191 km | about 2 h 12 min | No freeways on this route.", checked true, scroll
  place kept, no overflow. A second real click on the switch gave the first route back
  (155 km, 1 h 35 min, 121 km of freeway, checked false). Foot stayed "Invite friends to
  this drive". Screenshot checked and deleted. No code change from this pass. The relay had
  no open rooms. Not checked: the switch with a trip that has no faster motorway way, a
  real phone and touch.
- Web pass 77, the Saved data panel on a short screen (568 x 320), BUG: the pill sat at
  208 to 244 and the panel opened upward at 12 to 200 x 16 to 316 (300 x 188, content
  214 px, scrolls inside). Because the panel had z-index 6 and the top bar has z-index 7,
  the search bar and the Home and Work buttons covered the top of the panel: the heading
  "Saved data" and the red "Fuel prices are 8 days old." line were hidden. FIX:
  `client/src/styles/freshness.css`, inside the `max-height: 480px` block,
  `.data-status[open] { z-index: 8; }` so the open panel sits above the top bar and still
  below sheets (20 and up). Rebuild ok (service worker `michi-shell-425f518517c6`).
  Recheck at 568 x 320: open panel z-index 8; five points down the panel (40, 68, 97,
  125, 162) all hit the panel, none hit the search bar, map or chips; the whole text showed
  and the panel covered the left of the search bar and the place buttons while open; the
  closed pill went back to z-index 6. The button sat at 171 to 215 at scroll 0 (cut at the
  panel bottom, scrolls 28 px) and at 143 to 187 fully in view at the end; a real click at
  (106, 165) worked. At 320 x 480 the panel was 288 x 260 at 82 to 342 below the search
  bar, all in view, no scroll needed. At 320 x 568 (regression) the panel was unchanged:
  z-index 6, 310 to 560, button in view at the end. No sideways scroll. Screenshots
  checked and deleted. Seen on the way: the first check after my rebuild said "A newer
  timetable is saved. Reload Michi to use it." because the build copied the unchanged
  timetable file (same md5) into dist with a new time, and the relay ETag is size plus
  time; no code change for that. The relay had no open rooms. Not checked: a real phone
  and touch.
- Web pass 78, the user asked for three things: a monthly data refresh, one rebuild now, and
  the web app hosted on GitHub Pages.
  - Client folder support: `client/src/data/base.ts` (APP_BASE, appUrl) resolves fixture
    and API paths against the folder the page was loaded from; Vite `base: './'`; the
    service worker template and the manifest use the worker scope (`SCOPE`); push links
    follow the scope. Unit tests: 213 pass. Local check under `/app/index.html`: search and
    a 350 m Car route worked, worker scope `/app/`, 24 files cached.
  - New `.github/workflows/pages.yml` (Hosted web app): deploys the download page at the
    root with `Michi-unsigned.ipa` and the web app at `app/`; runs on a push to main
    (client, site, scripts or the workflow), when "iOS unsigned IPA" finishes, monthly,
    and from the Actions tab. Its `data` job rebuilds roads and places, addresses and fuel,
    runs the web tests, commits the fixtures and pushes. `ios-ipa.yml` no longer deploys
    Pages itself. `scripts/fetch-fuel-prices.py` sends `GITHUB_TOKEN` for the archive
    listing (an anonymous API call from the first run failed with 403 rate limit).
  - Live check: `https://bhattiabdullah1959-wq.github.io/Michi/` 200 with three links to
    `./app/`; `/app/` 200; `Michi-unsigned.ipa` 200, 6,640,061 bytes, same SHA-256 as
    before. Hosted app in the browser: page loaded, search found Swanston Street, Car route
    350 m about 1 min, worker active with scope `/Michi/app/`, 24 cached files. The only
    console errors were 404s for `/Michi/app/api/...`: no relay on the hosted copy.
  - Data refresh run 51486808938: `data` and `deploy` succeeded. Commit `ae0bb9b`
    "Refresh the road, address and fuel data": `victoria-highways.geojson` 376,344 ways,
    98,172,674 bytes (12,919,519 compressed); `victoria-towns.geojson` 1,190 places;
    `victoria-addresses.bin.gz` 2,701,432 addresses, 12,411,104 bytes; fuel 1,749 stations,
    prices updated 22 Dec 2026. The web tests passed on the new data inside the job. After
    the deploy, a fresh browser session installed the worker in about 4.8 s (cache
    `michi-shell-2e3bc34e218f`, 24 files, highways file included) and a far Car route
    (Traralgon to Morwell Shared Path) planned in about 6.4 s: 154 km, about 1 h 36 min.
  - Not checked: the scheduled cron firing by itself (the same code path ran through
    workflow_dispatch), the deploy started by a successful iOS run (the one workflow_run
    this session followed a cancelled compile and was skipped as designed), the hosted app
    on a real phone, offline use after the first visit on the hosted copy. The iOS run
    51485334804 was triggered only by the ios-ipa.yml edit; its compile step was cancelled
    (runner shortage), and the IPA was not rebuilt: iOS code did not change.
- Web pass 79, user asked for four things: fuel prices checked every 24 hours, a live PTV
  check when online, a public transport mode switched on from the settings, and research
  into public transport apps (replica skill) to fix what their users hate.
  - Research (`replica/pt-recon.md`, `replica/pt-reviews.csv`, `replica/pt-feedback.md`,
    `replica/pt-fixes.md`): 50 verbatim, linked user reviews of the PTV app, Citymapper,
    Transit, Moovit, Google Maps, Rome2rio and TripGo (Apple, Google Play, Reddit, Hacker
    News, Trustpilot, PTV forum, MWM, AppBrain). Top themes: live times that are wrong or
    pretend to be live (20 quotes), broken or odd route plans (15), outdated timetable
    and stale notices (7), ads (7), missing disruption info (5). Fix plan mapped to this
    build: a step says Live only when the PTV check matched it; every plan names its day
    and date; cancellations and delays are shown as warnings; no relay or no key says so;
    ticket card with the myki cap and the V/Line rule; no ads, no account, works offline.
  - Fuel every 24 hours: `pages.yml` now has a daily 03:23 UTC schedule that rebuilds only
    the fuel prices (no pyosmium, no roads or addresses), and a `refresh_fuel` manual
    input. The commit step reports `changed`; the deploy job is skipped when nothing
    changed. The monthly run on the 2nd still rebuilds all data.
  - Live PTV check: new relay route `GET /api/ptv/live` (`relay/ptv.mjs`, PTV Timetable API
    v3 signed with HMAC-SHA1, `PTV_DEV_ID` + `PTV_API_KEY`, stops within 600 m, 30 s
    cache; answers `not_configured` without keys). Client: `client/src/data/ptlive.ts`
    (fetch, 8 s timeout, never throws; `applyLive` matches stop name, route number and
    time within 12 min; a date in the app's YYYYMMDD form is sent as DDMMYYYY).
    `relay/ptv.test.mjs` 8 pass, `client/tests/ptlive.test.ts` 8 pass, all offline with a
    fake feed. The relay started without keys and answered `not_configured`; the app
    showed "Saved timetable" and the message. Not checked: a real PTV key (none
    available), so the live-mapping against real PTV replies is untested.
  - Public transport mode: Settings switch in Account (also a "Public transport" chip
    on the map), saved in `client/src/data/ptMode.ts`. When on: the plan is always public
    transport, the activity tabs, stops-in-order, invite footer, group button and garage
    button are hidden; the sheet is the planner (`PtPlan` in DriveSheet.tsx): route-colour
    line chip, board/alight times and stops, live badge per ride, ticket card from
    `client/src/data/fares.ts` (myki cap $5.70 weekday / $4.00 weekend until 31 Dec
    2026, $11.40 / $8.00 from 1 Jan 2027, Free Tram Zone, V/Line paper ticket; 8 tests).
  - Browser check (local relay, 500 x 796, 320 x 568): Account shows the switch; turning
    it on, closing and searching Brunswick planned 46 min (arrive 14:28): walk 270 m,
    Tram 5, change, Tram 6 with the line colours, walk 1.2 km; ticket "myki card, up to
    $5.70 today"; the garage button is gone; the chip reads "Public transport on"; no
    sideways overflow at 320 px. Turning it off brought the car chip and garage back.
    Screenshots checked and deleted.
- Web pass 79 (continued, same day):
  - After the push: Web client checks 51495047737 passed (230 tests); the push deploy
    51495047633 published `bbba648` (the live `/app/` bundle has the planner; the IPA
    is still 6,640,061 bytes). Fuel-only dispatch 51495054878: pyosmium, roads and
    addresses skipped; fuel step, tests and commit step passed; the fixtures did not
    change, so the deploy was skipped as designed. The daily cron itself has not fired
    yet; its code path is the same one this dispatch ran with `refresh_fuel`.
  - Hosted copy check found a real bug: the app's online probe asked for `/favicon.svg`
    at the site root, which is not there under `/Michi/app/`, so the hosted copy thought
    it was offline and the planner said "Offline: saved timetable". `App.tsx` now asks
    `appUrl('/favicon.svg')` (inside the app folder).
  - Not checked: a real PTV key (live matching against real PTV replies), the planner
    on a real phone, list of iOS default (web only).
- Web pass 80, retest of public transport mode:
  - Checked: the mode survives a reload (chip "Public transport on", garage button
    hidden); a far regional trip (Geelong, 65 km) planned walk, Alamein train, change
    at Southern Cross, Geelong train, walk (about 1 h 33 min) with the myki ticket;
    the dark theme planner is readable (route chips pick white or dark ink from the
    line colour); no sideways overflow. Screenshots checked and deleted.
  - BUG: with public transport mode on and a place that has no stop within 2.5 km
    (Wattle Path Spur Road), the "No public transport route" sheet still showed the
    old tabs (Car, Mountain bike, Road bike, Walk) and "Stops in order / Add stop".
    A tap on Car would plan a car route inside public transport mode. Fixed in
    MapScreen: the fallback sheet now shows the planner bar and "Turn off" instead of
    the tabs, and no stop list. Recheck: the sheet shows only the planner bar, the
    leave picker and the error text; no mode buttons.
- Web pass 81, public transport mode, departure date and turning the mode off:
  - Checked: choosing 25/12/2026 09:00 replanned Brunswick for that day ("Leaves at
    09:00 on Fri 25 Dec 2026", 5 legs, arrive 09:46); "15 minutes later" moved it to
    09:15 (arrive 10:00); "Turn off" in the planner bar reset the same trip to a car
    plan (6.3 km, about 7 min) with the old tabs back; after closing, the chip read
    "Public transport" and the garage button was back.
  - Small bug fixed: the ticket cap said "Up to $5.70 today" even when the plan was for
    another day. It now says "Up to $5.70 on 25 Dec 2026" for another day and keeps
    "today" for today (DriveSheet PtPlan, checked in the browser). Note: 25 Dec is a
    public holiday and the ticket still uses the weekday cap; the card says it does not
    read the public holiday calendar.
- Web pass 82, public transport mode, short trips and an address destination:
  - Checked: Swanston Street (250 m) in public transport mode gives a walking plan
    ("about 4 min", one walk step 300 m, ticket "No ticket needed - Walking only"),
    no live badge (no ride to check) and no invite footer.
  - Checked: 100 Springvale Road, Glen Waverley 3150 plans walk 340 m to Flinders
    Street Station, the Glen Waverley train 14:40 to 15:25 (19 stops, 45 min), then
    walk 1.9 km to the address: about 1 h 19 min, myki ticket ($5.70 cap). The
    address list showed one Glen Waverley row (the duplicate from pass 79 is gone).
    No code change from this pass.
- Web pass 83, the gaps named in pass 82: the timetable is rebuilt monthly, fares read the
  public holiday calendar, and the ticket has an Adult / Concession switch:
  - Timetable: `scripts/build-pt-fixture.py` is now a step of the monthly full rebuild in
    `pages.yml`, before the web tests. Run 51502836110 (dispatch `refresh_data=true`) rebuilt
    it: 1,091 routes (31 train, 24 tram, 984 bus, 52 coach), 28,216 stops, 6,874 patterns,
    5.0 MB, valid 17 Dec 2026 – 21 Mar 2027 (was 9 Dec 2026 – 14 Mar 2027). That run failed
    one test: the real-timetable test hard-coded 15 and 19 Dec 2026, outside the new
    window. It now takes its Saturday and weekday from the fixture (`meta.days`), so it
    passes on the old and the new fixture. Run 51504630717 then passed all 232 tests and
    deployed; its data commit is `61bc9fa` "Refresh the road, address and fuel data" (roads
    372,555 ways 94.9 MB after rebuild on the runner; addresses 2,699,658, 12.4 MB gz; fuel
    1,749 stations, prices updated 22 Dec 2026). The full-run commit title is now "Refresh
    the road, address, timetable and fuel data".
  - Live site: build.json sha ff19bff5… from run 51504630717; `/app/fixtures/victoria-transit.json`
    valid 17 Dec 2026 – 21 Mar 2027 with days wd 29 Dec 2026, Sat 2 Jan 2027, Sun 27 Dec 2026.
    A fresh hosted tab (shell `michi-shell-e210005d9a59`) plans Brunswick on the saved
    timetable with the relay note.
  - Fares, checked in the browser (local build): Brunswick on 24 Dec 2026, Adult "myki card /
    Up to $5.70 today"; Concession "Concession myki card / Up to $2.85 today"; 25/12/2026
    09:00 Adult "Up to $4.00 on 25 Dec 2026" with "myki daily cap: $4.00 (public holiday)"
    and "A Victorian public holiday: the weekend cap applies all day."; Concession "Up to
    $2.00 on 25 Dec 2026". The switch is saved in localStorage (`michi.concession`).
  - Past dates: the date picker refuses them (15/12/2026 stayed on today). 15/04/2027 09:00
    plans with "The saved timetable covers 9 Dec 2026 to 14 Mar 2027. This date is outside
    that window, so check times before you travel." on the old local fixture, ticket "Up to
    $11.40 on 15 Apr 2027".
  - Unit tests: 232 in the web suite (fares 10, transit 16 of them); `tests/fares.test.ts` and
    `tests/transit.test.ts` pass on the new fixture locally.
  - Not fixed in this pass: iOS app parity (the native SwiftUI app has no transit, fuel,
    garage, group drives or accounts), the live PTV check against a real key, real-phone and
    Safari/Firefox tests, the one-change limit, walking legs along real footpaths, vehicle
    positions and service-alert text, and the daily fuel cron has still not fired on its
    timer (only dispatch and push runs so far).
- Web pass 84, night-time plans and holiday timetables in public transport mode:
  - No service left today: the "No public transport route" message now looks at the next
    day once and adds tomorrow's first trip. Checked in the browser (local build,
    Geelong, 29/12/2026 23:30): "No service is left today. Tomorrow (Wed 30 Dec 2026) the
    first trip leaves Southern Cross Station at 04:46 and arrives at 06:02." A day with no
    service on either day keeps the old message (unit test).
  - Bug found and fixed while checking that message: typing a time with no service made
    the plan sheet swap to the no-route sheet and moved focus to its Close button, so the
    next Enter closed the whole plan (focus moved to Close as soon as the last digit was
    typed). In public transport mode the swap now keeps focus in the departure time
    field, and the sheet caption reads "Public transport plan" instead of "Drive plan".
    Checked in the browser: after typing 23:30 and pressing Enter the sheet stayed open
    with focus in the time field and the message above.
  - Public holidays on a weekday: the plan note now says PTV usually runs a Saturday or
    Sunday timetable then and the weekday times may not run. Checked in the browser:
    Geelong 28/12/2026 09:00 shows "28 Dec 2026 is a Victorian public holiday: trains,
    trams and buses usually run a Saturday or Sunday timetable, so the weekday times here
    may not run." and the ticket "Up to $4.00 on 28 Dec 2026"; 29/12/2026 09:00 has no
    note and "Up to $5.70 on 29 Dec 2026". Saturday 26 Dec carries no such note (unit test).
  - `scripts/build-pt-fixture.py` now skips the same Victorian public holiday dates as
    `VIC_PUBLIC_HOLIDAYS` in `fares.ts` when it picks the saved weekday, Saturday and
    Sunday (was four month/day pairs); `pick_dates` checked with four sample windows.
  - Tests: `tests/transit.test.ts` 18 tests (2 new: next-trip hint, holiday note), fares
    10 and ptlive 8 pass (36 together; 234 in the web suite).
- Web pass 85, fare card after the built-in holiday list:
  - `fares.ts` `HOLIDAY_CALENDAR_LAST` = 29 Mar 2027. A weekday after that date now adds
    "The built-in holiday list ends on 29 Mar 2027. If this day is a Victorian public
    holiday, the weekend cap applies, not the weekday cap shown here." Before, a later
    holiday such as the King's Birthday in June 2027 showed the weekday cap with no hint.
    Weekends after the list need no line (the weekend cap already applies).
  - Checked in the browser (local build, Geelong 14/06/2027 09:00): cap "Up to $11.40 on
    14 Jun 2027" with the new line and the out-of-window note; 29/12/2026 09:00 has no
    such line and "Up to $5.70 on 29 Dec 2026".
  - Tests: `tests/fares.test.ts` 11 (1 new); transit 18 and ptlive 8 still pass.
- Web pass 86, a second change when nothing simpler reaches the destination:
  - `planTransit` in `client/src/data/transit.ts`: the one-change step is now an
    `explore(labels, record)` helper. It runs from the one-ride stops as before; while no
    route is known it keeps the best two-ride arrival at each stop, dropping any that is
    no earlier than the one-ride arrival there, and when the first pass found nothing it
    runs once more from those two-ride stops (three rides, two changes). A direct or
    one-change route is never replaced, so every earlier result is unchanged.
  - Real fixture, weekday 09:00: from ORIGIN (the app's fixed start point) 257 towns in
    the greater Melbourne area all plan with 0 or 1 change (none needed 2), 0 errors, the
    slowest 408 ms. From Brunswick West, trips that failed before now plan: Warburton =
    tram 59, train Lilydale, bus 683 (arrives 12:52); Torquay = bus 472, train Geelong,
    bus 53; Mildura = bus 472, train Bendigo, coach. Those fallback plans took about
    1.1–2.1 s on this 2-core VM.
  - Tests: `tests/transit.test.ts` 20 (2 new: a three-ride chain with two changes is
    used when nothing simpler works; a faster three-ride chain does not replace a direct
    ride). `tests/stress.test.ts` 11 still pass (29 together).
  - Not changed: the app plans from one fixed start point in the Melbourne CBD, so from
    that start no destination needed two changes before or after this pass.
- Web pass 87, a "leave now" public transport plan refreshes when the app comes back:
  - Reviews in `replica/pt-feedback.md` name stale times ("it told me to leave at 9:12 am…
    I went on the app again and it completely showed a different list of routes"). A plan
    made for "leave now" kept its first "Leaves now at HH:MM" while the app sat in the
    background, so a bus could already have gone.
  - `MapScreen.tsx`: when `visibilitychange` fires and the page is visible again, and the
    open trip is a public transport plan with no chosen departure (`leaveAt` null), the
    trip is planned again from the live clock. A chosen date and time is left alone.
  - Checked in the browser (local build, `michi-shell-c1412a734706`, Geelong): plan opened
    at 15:58 said "Leaves now at 15:58."; at 15:59:02 with the page made visible again it
    said "Leaves now at 15:59.". With 20:00 chosen it said "Leaves at 20:00 on Thu 24 Dec
    2026." and stayed the same after the same event.
  - Note: the daily 03:23 UTC fuel schedule (on `main` since 02:50 UTC) had not produced a
    `schedule` run by 04:55 UTC; GitHub can delay scheduled runs. Only manual and push
    runs have been seen so far.
- Web pass 88, an "Arrive by" search in public transport mode:
  - `planArriveByTransit(net, from, via, to, arrive, destName, originName, viaNames, notBefore)`
    in `client/src/data/transit.ts`: uses the normal planner as the oracle inside a window
    of 8 hours before the arrival time and binary-searches the minutes for the latest
    departure that still arrives by the target (arrival only moves later as departure
    moves later). `notBefore` (the live clock from MapScreen) stops it offering a departure
    that has already gone. Error: "No public transport route arrives by 16:16 on Thu 24 Dec
    2026 on the saved timetable, leaving after 16:12. Try a later arrival time."
  - `LeavePicker` (TravelControls) has a "Leave at / Arrive by" switch (`seg seg--sm`), the
    label and input names change, "Now" hides in arrive mode. `DriveSheet` caption:
    "Arrives by 17:45 on Thu 24 Dec 2026. Leaves at 16:18. Times are from the saved …".
    `MapScreen` keeps `arriveBy`, plans with `planArriveByTransit`, seeds an arrival target
    90 minutes ahead (rounded up to 5 minutes) when none is chosen, and returns to "leave
    now" when switching back to "Leave at" with a time that has gone. Reset on a new
    destination, close and leaving public transport mode.
  - Bug found while checking: the first version searched departures 8 hours back without
    looking at the clock, so "arrive by 17:10" at 16:08 gave a trip leaving at 15:49 (in the
    past). Fixed with `notBefore`; unit test and browser check.
  - Checked in the browser (local build, `michi-shell-218b451f5b87`, Geelong): Leave now at
    16:11 arrives 17:36; Arrive by seeds 17:45 and leaves 16:18, arrives 17:44; arrival
    18:00 leaves 16:33, arrives 17:56; arrival 16:16 shows the error sheet with "Public
    transport plan"; "Leave at" with 16:16 leaves at 16:16.
  - Tests: `tests/transit.test.ts` 23 (3 new: last trip that arrives in time, nothing in
    time, never a past departure).
- Web pass 89, touch targets in the public transport plan:
  - Measured every button, input and link in the plan sheet in the browser (390 x 1100,
    Geelong, local build `michi-shell-e2ed59124321`): 12 controls; two were under 44 px:
    the Leave at / Arrive by switch (34 px high, `.seg--sm .seg__btn`) and the
    "Fares: Transport Victoria" link (17 px high).
  - `client/src/styles/app.css`: `.seg--sm .seg__btn` min-height 34 -> 44 px (this also
    covers the Adult / Concession switch on the ticket card); `.pt-ticket__src` is an
    inline-flex link with min-height 44 px.
  - Re-measured after the rebuild (`michi-shell-661ffb4651c2`): all 12 controls are at least
    44 px (Leave at 175x44, Arrive by 175x44, Adult 57x44, Concession 93x44, fares link
    324x44). Viewed the ticket area in a screenshot: the taller switch and link look
    right.
  - Not checked: the no-route / error sheet, other sheets, and a real phone.
  - CI: `Web client checks` passed on 89ae210. `Hosted web app` run 51516755152 failed at
    `actions/deploy-pages@v5` ("Found 0 artifact(s)... Fetching artifact metadata failed")
    after its build steps passed; a rerun of the same run deployed and live `build.json` shows
    sha 89ae210.
- Web pass 90, saved-copy screen and install button in the Data panel:
  - `client/src/data/offline.ts` (new): `formatBytes`, `savedCopyLabel`,
    `readSavedCopy()` (counts the files and bytes of the `michi-shell-` caches, skipping a
    `-new` holding cache), `refreshSavedCopy()` (asks the service worker to save a fresh
    copy and waits up to 5 minutes; offline or without a worker it explains why) and the
    install offer (`watchInstallPrompt`, `installAvailable`, `promptInstall`).
  - `client/scripts/sw-template.js`: `saveFile` and `saveAll` moved to the top level; a
    `message` listener handles `{ type: 'recache' }`. It downloads every file into
    `michi-shell-<v>-new` first, and only when all files are in deletes the old cache,
    copies the files over, removes the holding cache, and replies `{ type: 'recached', ok,
    files }`. A failed download removes the holding cache and keeps the old copy.
  - `DataStatus.tsx`: when the panel is opened it reads the saved copy and shows "24 files,
    126.6 MB" (the dist files total 133 MB; `victoria-highways.geojson` is 92.7 MB), a
    "Clear and save a new copy" button (disabled offline, with a note), and "Install Michi"
    when the browser fires `beforeinstallprompt`. `main.tsx` calls `watchInstallPrompt()`.
  - Checked in the browser (local relay, 390 x 1100, shell `michi-shell-2544b75f9825`):
    the panel showed "Saved copy 24 files, 126.6 MB" and "Install Michi"; pressing "Clear
    and save a new copy" showed "Saving a new copy..." (button disabled), a holding cache
    grew while the old copy stayed, and after about two minutes (slow through the preview
    proxy) the panel said "Saved a new copy: 24 files, 126.6 MB." with one shell cache of
    24 files (index.html and the road map in it). After a reload the app started, the page
    was controlled by the worker and the cache held index.html and the timetable.
  - Tests: `tests/offline.test.ts` 3 pass (new); `tests/service-worker.test.ts` 4 pass
    (one new: recache swaps the copy, a failed download keeps the old one, other messages
    are ignored).
  - After the browser check the wait in `refreshSavedCopy` was raised from 2 to 5 minutes
    (the save took about 2 minutes through the preview proxy; the copy is 127 MB), which
    changed the build hash to `michi-shell-cfc4b545c2a5`; that value was not checked in the
    browser.
  - Not checked: the timeout and offline messages in the panel (unit-tested logic only),
    an installed app from "Install Michi", and a real phone.
- Web pass 91, after-midnight services in the public transport timetable ("next-day services"):
  - The PTV GTFS feed writes a 00:10 trip as 24:10 on the service day before. Probed the
    feed (`/tmp/gtfs.zip`, window 20261217..20270321): trips leaving at 24:00 or later on
    the picked day types: trains 2 wd / 3 sat / 1 sun (V/Line); metropolitan trains 27 /
    122 / 26; trams 111 / 252 / 56; buses 29 / 335 / 4; coaches 1 / 2 / 0; regional buses
    0. Early trips at 00:00 to 01:59 in the feed: 10 in total. `build-pt-fixture.py` left
    every trip with a first departure of 24:00 or later out.
  - `scripts/build-pt-fixture.py`: a trip leaving at 24:00 or later (below 28:00) is kept:
    its first departure moves back 24 hours and it is filed under the next morning's table.
    Weekday nights feed the weekday and Saturday tables (Tuesday to Friday mornings, and
    Saturday morning after Friday night), Saturday night feeds Sunday, Sunday night feeds
    Monday (weekday). No client change was needed: departures stay inside 00:00 to 23:59.
  - Rebuilt the fixture from the same feed (`--from-zip /tmp/gtfs.zip`): window, routes
    (1091) and days (wd 20261229, sat 20270102, sun 20261227) are the same; patterns
    6874 -> 7171, stops 28216 -> 28268, file 5.0 -> 5135 KB. Departures before 04:00:
    wd 4 -> 249 (4 -> 126 patterns), sat 102 -> 272 (59 -> 162), sun 105 -> 727 (62 -> 307).
    Departures at or past 24:00: 0 in both. The old fixture is saved at
    `/tmp/victoria-transit.json.bak`.
  - Probes on the new fixture (start ORIGIN [144.969, -37.8165], 00:05): Footscray by train
    00:13 -> 00:33 on all three day tables; Brunswick by tram 00:11 -> 00:46; St Kilda
    00:10-00:11 -> 00:38-00:40. Before this, Saturday 00:05 to Footscray had no early trip.
  - Tests: `tests/transit.test.ts` 25 pass (2 new real-timetable tests: every day table has
    more than 100 departures between 00:00 and 04:00 and no departure at or past 24:00;
    Footscray at 00:05 on each day table gets a ride leaving in the first hour and arriving
    before 03:00 with a leading zero). With the rebuilt fixture: transit 25, stress 11,
    ptlive 8, fares 11 all pass.
  - Known limit kept: a plan that starts at 23:50 looks at that day's table only; it does
    not reach into the next day's early-morning table, and its message names tomorrow's
    first trip instead. Friday-only night services are represented by the weekday table
    picked on a Tuesday (the feed's three representative days).
  - Checked in the browser (local relay, shell `michi-shell-6fb63615bf05`, Footscray):
    plan for Sat 2 Jan 2027 at 00:05 leaves at 00:05, train 00:13 Town Hall to Footscray,
    arrives 00:33; the same trip at 16:48 arrives 17:14.
  - Not checked: the live PTV feed (no key), iOS app (no transit mode), real phone.
- Web pass 92, a plan late at night rolls into the next morning's early table:
  - `client/src/data/transit.ts`: the search inside `planTransit` is now a closure
    `search(day, startTable)`. When it finds nothing on the chosen day's table, the planner
    tries the next day's table starting `startMin - 1440` (the walk still starts at the
    chosen time, so waiting at the stop can cross midnight). A next-morning trip is used
    only when it arrives before `ROLLOVER_ARRIVE_BEFORE_MIN` (240 minutes, 04:00). Its
    minutes carry an offset of 1440 (ride `departMin`/`arriveMin`, transfer and final
    walks, `plan.arriveMin`, `totalS`); `dayIndex`, `dayLabel` and the holiday/outside
    notes describe the service day the rides come from. Arrive-by and via plans needed no
    change: they already work from `arriveMin - startMin`, so an arrive-by target after
    midnight now works too.
  - Checked in the browser (local relay, shell `michi-shell-071febaa0401`, Geelong):
    Tue 29 Dec 2026 at 23:20 leaves 23:20, walk to Southern Cross 23:20–23:42, train
    00:10 to Geelong, arrives 01:26 ("about 2 h 6 min arrive 01:26"); Sat 2 Jan 2027 at
    23:50 leaves 23:50, Mernda train 00:00–00:03, change at Southern Cross, Geelong train
    00:10, arrives 01:26.
  - Tests: `tests/transit.test.ts` 28 pass (3 new or changed): a synthetic 23:50 plan
    catches the next morning's 00:10 (walk ends before midnight, arrives about 00:23) and
    a 05:00 next-morning trip is not offered as part of tonight (the error names it);
    Geelong at 23:20 rolls into the 00:10 train arriving before 04:00; Torquay at 23:20
    (buses only, nothing before 04:00) keeps the "No service is left today. Tomorrow …"
    message; arrive by 00:40 on the Saturday table finds the 00:13 train, arriving 00:33.
    With the fixture: stress 11, ptlive 8, fares 11 pass.
  - Not checked: live PTV times (no key), iOS app (no transit mode), real phone.
- Web pass 93, touch targets on the map screen and in the drive plan:
  - Measured every shown button, link, summary, switch and input in the browser at
    390 x 844 (local build `michi-shell-05b8245ea190`). Home screen: one control was under
    44 px, the "Data" pill (`summary.data-status__toggle`, 68 x 36). Drive plan (car,
    Geelong): one element rect under 44 px, the "Prefer back roads" switch (52 x 32), but
    its hit area is larger: `.toggle::before` in `tokens.css` extends it by 9 px above and
    below and 4 px each side (about 60 x 48; the CSS comment says 60 x 48), so it was left
    as is.
  - `client/src/styles/freshness.css`: the Data pill has `min-height: 44px` and 14 px side
    padding. The panel moved down to match the taller pill (`top: 52px`; short-screen
    offsets 44 -> 52 px, max-height caps 34 -> 42, 132 -> 140, 150 -> 158).
  - Re-measured after the rebuild: home screen has no control under 44 px; the pill is
    72 x 44; the open panel starts 8 px below the pill, ends at 832 px of an 844 px screen,
    and scrolls inside (378 px visible of 428 px).
  - Not checked: the 320 x 568 size, other sheets (account, garage, invite), a real phone.
  - Also checked for the record: GitHub has run the hosted workflow on `schedule` zero times
    (`actions/runs?event=schedule` total_count 0; the workflow is active). The live fuel
    file shows `prices_updated` 2026-12-22 and `fetched` 2026-12-24.
- Web pass 94, the app is renamed from Michi to OffGrid:
  - Display name changed everywhere a person sees it: web page title, description and
    apple-mobile-web-app-title, PWA manifest name and short name, every string and comment in
    `client/src`, `client/scripts`, the relay's emails and errors, the download page
    (`site/`), the iOS app (target, scheme, `@testable import OffGrid`, display name, error
    strings, icon script, probe script, docs) and the repo docs (README, DESIGN, iOS docs,
    deploy and tools). Files moved: `ios/Michi` -> `ios/OffGrid`, `ios/MichiTests` ->
    `ios/OffGridTests`, `MichiApp.swift` -> `OffGridApp.swift`; `MichiButtonStyle` ->
    `OffGridButtonStyle`; generated project is `OffGrid.xcodeproj`, scheme `OffGrid`, IPA
    artifact `offgrid-unsigned-ipa`, page file `OffGrid-unsigned.ipa`.
  - Kept on purpose so saved data and installed phones keep working: browser storage keys
    (`michi.*`, `michi-freshness-v1`, `michi-sync-*`), cache prefix `michi-shell-`, headers
    `X-Michi-Cached` / `X-Michi-Refresh`, event `michi-install-available`, fixture format ids
    `michi-transit-1` / `michi-trails-1`, relay cookie `michi_session` and auth query keys,
    secret name `MICHI_FAIR_FUEL_CONSUMER_ID`, iPhone bundle id `app.michi.ios` and its
    Application Support folder `Michi` (packs and places); the iPhone export folder is now
    `OffGrid Export`. `PROGRESS.md` history and `replica/` keep the old name.
  - `pages.yml`: the "keep the IPA already on the site" step tries `OffGrid-unsigned.ipa`
    first and falls back to `Michi-unsigned.ipa` for the first deploy after the rename; the
    data-commit committer is now `OffGrid Builder <builder@offgrid.local>`.
  - The GitHub repo is renamed `Michi` -> `OffGrid`; Pages URL is now
    `https://bhattiabdullah1959-wq.github.io/OffGrid/` (`/app/` for the web app).
  - Checks here: `release`, `freshness`, `service-worker` tests 25 pass; client build OK;
    relay files pass `node --check`; no capital "Michi" left outside history docs and the
    kept names above. No Swift toolchain in this VM: the iOS rename is checked by the
    workflow's macOS compile job (asset-check + build-for-testing) on this push.
  - Not checked: installing the renamed iPhone app on a real phone; the old Pages URL now
    gives 404 (GitHub Pages does not redirect a renamed repo's old path).
- Pass 95, iOS compile after the rename: the macOS compile job failed once because the
  `actions/cache` entry for `ios/build/spm` had been written under `/work/Michi/Michi` and
  `workspace-state.json` in it holds absolute XCFramework paths. The cache key prefix is now
  `spm-v2` in both macOS jobs (compile and unsigned-ipa). Re-run: `asset-check` and `compile`
  (app plus `OffGridTests`, project `OffGrid.xcodeproj`, scheme `OffGrid`) both pass on
  `a82955d`; `Web client checks` pass.
- Pass 96, Pages deploy after a green compile-only iOS run: `pages.yml` failed at
  `download-artifact` because a push-to-main iOS run compiles but makes no IPA
  (`offgrid-unsigned-ipa` not found). The download step now fails softly
  (`continue-on-error`) and the fallback step (`steps.take_ipa.outcome != 'success'`) keeps
  the IPA already on the site. On `035fee8` `Web client checks` and `Hosted web app` pass;
  live `build.json` sha `035fee8`, `ipaFile` `OffGrid-unsigned.ipa` (6,640,061 bytes).
- Pass 97, fresh unsigned IPA for OffGrid: ran `iOS unsigned IPA` by hand
  (`workflow_dispatch`, run 51537942958) on `3746e58`. `asset-check` and `unsigned-ipa` pass;
  the run holds artifact `offgrid-unsigned-ipa` (6,605,680 bytes zipped). The workflow_run
  deploy (run 51538425346) took it and `Hosted web app` passes. Live `build.json` sha
  `3746e58`, `ipaFile` `OffGrid-unsigned.ipa`, `ipaSize` 6,640,108, `ipaSha256`
  `f8456f4a…6866cc`; the file downloaded from the page has the same size and sha256, contains
  `Payload/OffGrid.app`, `CFBundleDisplayName` `OffGrid`, bundle id `app.michi.ios`, no
  `_CodeSignature`. Not checked: installing it on an iPhone.
- Pass 98, checks after the rename and a correction to `PROGRESS.md` "Broken":
  - Download page (`https://bhattiabdullah1959-wq.github.io/OffGrid/`) at 390x844 in the
    browser: title "OffGrid for iPhone — download the unsigned IPA", no console errors, no
    failed requests, no sideways scroll; all IPA links point at `./OffGrid-unsigned.ipa`;
    the page shows 6.3 MB and sha256 `f8456f4a…6866cc` from `build.json`; 0 uses of "Michi".
  - Hosted web app (`/OffGrid/app/`) in the browser: title `OffGrid`, manifest
    `OffGrid — open map and route planner` loads with 200, service worker active at scope
    `/OffGrid/app/` with cache `michi-shell-bfb60c31a26b`, no sideways scroll. The only
    failed requests are `/api/auth/config` and `/api/auth/me` (404), as designed on the
    hosted copy where there is no relay.
  - The "Broken" bullet said the iOS client "has never been compiled with Xcode" and listed
    only old commits; it now says this VM has no Swift toolchain, that CI compiles and
    builds the IPA (latest `a82955d` compile, `3746e58` IPA), and what is still unverified.
  - GitHub repo description set to "OffGrid — self-hosted, open-data map and route planner
    for Victoria, Australia: web app, relay and iOS app." (the homepage field already
    pointed at the new Pages URL).
- Pass 99, `PROGRESS.md` "Broken" public transport bullet brought up to date: it still said the
  timetable was valid 9 Dec 2026 – 14 Mar 2027, gave 1,057 routes / 28,271 stops / 7,016
  patterns / 5.0 MB, said there is no next-day service and that after-midnight trips are left
  out. The fixture built in pass 91 holds 1,091 routes, 28,268 stops, 7,171 patterns, 5.26 MB,
  valid 17 Dec 2026 – 21 Mar 2027 with Tue 29 Dec 2026, Sat 2 Jan 2027 and Sun 27 Dec 2026, and
  pass 92 looks at the next service day (arrival before 04:00). Checked the numbers against
  `client/public/fixtures/victoria-transit.json`.

- Pass 100, the app is renamed from OffGrid to Koro Maps:
  - Display name changed everywhere a person sees it: web page title, description and
    apple-mobile-web-app-title, PWA manifest name and short name, every string and comment in
    `client/src`, `client/scripts`, the relay's emails and errors, the download page
    (`site/`), the iOS app (target, scheme, `@testable import KoroMaps`, display name, error
    strings, icon script, probe script, docs) and the repo docs (README, DESIGN, iOS docs,
    deploy and tools). Files moved: `ios/OffGrid` -> `ios/KoroMaps`, `ios/OffGridTests` ->
    `ios/KoroMapsTests`, `OffGridApp.swift` -> `KoroMapsApp.swift`; `OffGridButtonStyle` ->
    `KoroMapsButtonStyle`; generated project is `KoroMaps.xcodeproj`, scheme `KoroMaps`, IPA
    artifact `koromaps-unsigned-ipa`, page file `KoroMaps-unsigned.ipa`.
  - Kept on purpose so saved data and installed phones keep working: every internal name
    from pass 94 (`michi.*` browser keys, `michi-shell-` cache prefix, `X-Michi-*` headers,
    `michi-install-available` event, fixture ids, cookie, `MICHI_FAIR_FUEL_CONSUMER_ID`,
    bundle id `app.michi.ios`, Application Support folder `Michi`); the iPhone export folder
    is now `Koro Maps Export`. `PROGRESS.md` history and `replica/` keep the old names.
  - `pages.yml`: the "keep the IPA already on the site" step tries `KoroMaps-unsigned.ipa`,
    then `OffGrid-unsigned.ipa`, then `Michi-unsigned.ipa`; the data-commit committer is now
    `Koro Maps Builder <builder@michi.local>`.
  - The GitHub repo is renamed `OffGrid` -> `KoroMaps`; Pages URL is now
    `https://bhattiabdullah1959-wq.github.io/KoroMaps/` (`/app/` for the web app).
  - Comment-only fix that came with the rename: three iOS source comments and `ios/README.md`
    said the app keeps data in `Application Support/OffGrid/`; the code keeps `Michi` (see
    `AppPaths.swift`), so the comments now say `Michi` too.

- Pass 101, the Koro Maps build and live check:
  - Two follow-up fixes were needed. `-scheme Koro Maps` (with a space) stayed in
    `ios-ipa.yml` and the iOS docs, but the scheme is `KoroMaps`, so xcodebuild read "Maps"
    as an action and run 51569388082 failed at Resolve packages; fixed in `abcd22d`. Then the
    compile job failed on `abcd22d` (run 51570264199) with "There is no XCFramework found"
    because the cached `ios/build/spm` workspace-state.json holds paths under
    `/Users/runner/work/OffGrid/OffGrid`; cache prefix `spm-v2` -> `spm-v3` in `7a8d937`.
    Two macOS runs queued from 11:11 UTC were cancelled around 15 minutes (11:26); the rerun
    of the manual run passed, and the rerun of the push compile run passed at 11:44 UTC.
  - On `7a8d937`: `Web client checks` pass; `iOS unsigned IPA` push run 51572674076 passes
    `asset-check` and `compile` (app plus `KoroMapsTests`); manual run 51572693951 passes
    `asset-check` and `unsigned-ipa` (artifact `koromaps-unsigned-ipa`), and the deploy it
    called (run 51576258101) passes.
  - Live `https://bhattiabdullah1959-wq.github.io/KoroMaps/` at 390x844 in the browser:
    title "Koro Maps for iPhone — download the unsigned IPA", all IPA links point at
    `./KoroMaps-unsigned.ipa`, the page shows 6.3 MB and sha256 `08c5c7cb…b712` from
    `build.json`, no console errors, no sideways scroll, 0 uses of "OffGrid".
  - Hosted web app (`/KoroMaps/app/`): title `Koro Maps`, manifest
    `Koro Maps — open map and route planner` (short name `Koro Maps`), service worker active
    at scope `/KoroMaps/app/` with cache `michi-shell-31d638b5ddbe`, no sideways scroll, no
    "OffGrid"; the only failed requests are `/api/auth/config` and `/api/auth/me` (404), by
    design on the hosted copy.
  - Live `build.json`: sha `7a8d937`, `ipaFile` `KoroMaps-unsigned.ipa`, `ipaSize` 6,640,876,
    `ipaSha256` `08c5c7cb0a92ddc894faf3a70b84825de67f16a9cd497b29451b75c8a1b9b712`; the file
    downloaded from the page has the same size and sha256, contains `Payload/KoroMaps.app`,
    `CFBundleDisplayName` `Koro Maps`, `CFBundleName`/`CFBundleExecutable` `KoroMaps`,
    bundle id `app.michi.ios`, version 0.1.0, minimum iOS 16.4, no `_CodeSignature`.
  - The old Pages paths (`/OffGrid/`, `/OffGrid/app/`) now give 404, as before after a
    rename. Not checked: installing the renamed IPA on a real iPhone.

- Pass 102, 4WD track grades, terrain and GPS track recording (24 Dec 2026):
  - 4WD tracks: `scripts/fetch-victoria-4wd.py` builds `victoria-4wd.json` (3.3 MB, 68,321
    ways, 2,896 gates; grades 0: 31,328, 1: 1,148, 2: 22,923, 3: 7,671, 4: 3,627, 5: 1,624;
    flags 4WD-only 1,716, seasonal 120, closed 7,775, gated 2,734; surfaces). Drawn from zoom
    10: colour by grade, dashed overlay for 4WD-only, amber dotted for seasonal, grey dashed
    for closed, gate dots (locked red, seasonal amber, other pale). Layer switches are saved
    in `michi-layers-v1`.
  - Car route check (`client/src/data/tracks4wd.ts`): 25 m substeps, 20 m tolerance;
    unsuitable when 25 m or more lies on a closed, grade 4-5 or 4WD-only way; caution for
    grade 3, unrated, seasonal, gated or soft surface (mud, sand, rock). The roads fixture has
    no `highway=track`, so car routes stay on roads; the check flags unclassified and local
    roads that match a flagged way in the track file (3,042 grade 3+ or 4WD-only ways share a
    name with a road in the roads fixture). Live hosted app: Dargo 316 km unsuitable (95 m
    closed, 126 m grade 4, 317 m 4WD-only, 683 m grade 3); Walhalla 179 km (333 m grade 5,
    506 m grade 3, 580 m unrated, gated 173 m); Woods Point 176 km (293 m closed, 432 m
    4WD-only, 782 m grade 3, 1.1 km unrated).
  - Terrain: `scripts/build-victoria-elevation.py` builds the 250 m grid (3,661 x 2,089,
    int16le, 6.7 MB gzip; sea clamped to 0, max 2,208 m), contours (4.1 MB, 37,756 ways, 100 m
    interval, 500 m index) and hillshade (1.0 MB, 2048 x 1456) from Mapzen terrain tiles via
    Amazon Open Data. New Map layers panel: 4WD, contour and shading switches, grade legend,
    and "Elevation at the map centre" (23 m in Melbourne). Drive plan adds Climb, Descent,
    Steepest %, High point and m climbed per km (50 m samples, 3 m gate): Walhalla 179 km
    showed climb 1,796 m, descent 1,438 m, steepest 32.3 %, high point 460 m.
  - GPS recording: browser recorder (`watchPosition`; accuracy over 50 m and moves under 3 m
    are dropped; Screen Wake Lock when available) with live stats, saved tracks
    (`michi-tracks-v1`), show on map, rename, delete and GPX 1.1 export. Live hosted check
    with simulated positions: 3 points, 370 m, saved as "Track 24 Dec 2026, 23:22", GPX
    download event for "Track 24 Dec 2026, 23-22.gpx", line drawn on the map, rec pill
    "Recording · 0:29 · 370 m". iPhone: `Track`, `GpxWriter`, `TrackStore`, `TrackRecorder`,
    `TracksScreen`, `TrackTests` (17 tests); the compile job compiles `TrackTests` on push.
  - Bug found live and fixed (`dc51a03`): both new loader effects listed the status state
    they set in their dependency array, so setting "loading" ran the cleanup (`alive =
    false`), the effect re-ran with a non-idle status and returned; the fetch finished but the
    result was dropped, and the panel stayed on "Loading..." for 80 s. The effects now depend
    only on map load and a retry counter; the panel shows "Try again" after an error. After
    the fix: no loading line, no error, elevation shown.
  - IPA: manual `iOS unsigned IPA` run 51586231539 (`e12c2b0`) passed `asset-check` and
    `unsigned-ipa`. Its pages run 51586587803 failed at `deploy-pages` (first try: the
    `github-pages` artifact was not listed yet 0.6 s after upload; a failed-job rerun then saw
    two artifacts with that name). Rerunning the iOS run started pages run 51587561153, which
    passed. Live `build.json`: sha `e12c2b0`, `ipaSize` 6,709,057, `ipaSha256`
    `904ab1cc0ca266660137f6c11eed6578247b04171ce80a5f87fb0bf20bc0936a`; the downloaded
    `KoroMaps-unsigned.ipa` has the same size and sha256 and its binary holds the GPX and
    track strings (the previous IPA was 6,640,876 bytes, sha256 `08c5c7cb…b712`).
  - Checks: 24 new Node tests pass (tracks4wd 9, elevation 8, tracker 7); CI `Web client
    checks` runs 51583557874 (273 tests) and 51584730220 pass; `iOS unsigned IPA` run
    51583557981 compile passes; hosted deploys 51583557868, 51584055709 and 51584730217 pass.
    Live hosted app at 390 x 844: panels open, switches toggle, legend and sources show, no
    console errors except the two by-design 404s (`/api/auth/config`, `/api/auth/me`), no
    sideways scroll. Not checked: a real iPhone run of the recorder with the screen locked,
    background GPS, and installing the IPA.

- Pass 103, first open shows the whole map and the compass returns home (24 Dec 2026):
  - Problem: the map opened on the Melbourne CBD fixture only; the rest of the screen was
    empty ground (black in dark theme) until a long route loaded `victoria-highways.geojson`.
  - The state road layer now loads just after the first map paint (`ensureHighways` on
    `loaded`, 300 ms delay) and draws all four classes in `highwayLayers`: local streets
    (merged local class, filtered on `class = 'residential'`) from zoom 12, secondary roads
    from zoom 6, primary roads and motorways at every zoom. 8 layers, all repainted by
    `LAYER_PAINTS` on a theme change. The map source and the routing graph share the same
    fetch and feature array.
  - Home view: the map opens fitted to `HOME_BOUNDS` [140.6, -39.35] to [150.45, -33.8] with
    24 px padding, so phone and desktop both show the whole of Victoria. CBD street labels
    are hidden under zoom 10.5 (`LABEL_MIN_ZOOM`). The compass button and the "Recentre the
    map" button both reset north and fit the home bounds.
  - Bug found live: `.chips-wrap` was a full-width grid item with pointer events on (from
    `.top > *`), so it covered the compass and the top of the zoom pill at the right edge and
    a click on the compass was intercepted by `div.chips` (Playwright click timed out).
    Fixed in `9a6aca9`: `justify-items: start`, `pointer-events: none` on the wrapper, chips
    and hints back to auto.
  - A "Loading the road map…" note shows bottom left until the state roads arrive (hidden on
    error; the CBD map still works).
  - Checks: 2 new Node tests (`client/tests/mapview.test.ts`: layer ids, classes, minzooms,
    theme repaint) pass; `npm run build` passes. CI `Web client checks` pass on `b1c996b`
    (51589040608), `9a6aca9` (51589747448) and `311aa17` (51592595856). Hosted deploys
    51589040616 (`b1c996b`), 51589747446 (`9a6aca9`) and 51592595911 (`311aa17`) pass.
  - Live hosted app on `311aa17`, 1600 x 900 dark (the reported case): first paint fits the
    whole state (scale bar 50 km); the loading note is present at 0.6 s (x 16, y 806) and gone
    by 6.1 s, with the full state road web drawn (orange motorways and primary roads, blue-grey
    secondary and local network, hillshade relief). Light theme: same on a paper ground. Drag
    shows "Recentre the map"; tapping the compass returns home (scale 50 km, recentre hidden).
    Right-drag turns the compass needle to 200 deg; tapping the compass resets to 0 deg and
    refits the state. Wheel zoom at Melbourne to 1 km shows local streets, 100 m contours,
    hillshade, 4WD gates and the CBD street labels ("Lansdowne Street", "Flinders Street").
    Mobile 390 x 844: whole state fitted, scale 200 km, no sideways scroll, drag then compass
    returns home. Console errors: only the two by-design 404s (`/api/auth/config`, `/api/auth/me`).
  - Performance note: in the cloud browser (software WebGL, no GPU) a drag with the full state
    roads source took about 7 s of main-thread work (about 1.7 s with the state roads
    suppressed, 3.7 s with only motorway and primary kept); the service worker precaches the
    92.7 MB roads file before first use. Not measured on a real GPU desktop or phone.

## Next

- Follow `replica/final-plan.md` §5 in order: M0 backend on a Docker host → web client onto
  Valhalla/Photon/PMTiles behind a switch → live Fair Fuel API with an approved Consumer ID →
  web reports (incl. a "road defect" type) → scenic/road-quality/trip-log features → iOS parity
  for garage, fuel stops, invites, live group drives, accounts, dark mode and activities, then
  the first real compile on a Mac or tag CI → harden the live group relay (rooms in the real
  backend, code expiry, rate limits, notifications) → accounts round 2 (email verification,
  password reset, rate limits, real backend) → public transport round 2 (walking legs along
  real footpaths, school/event services if wanted) and
  iOS parity for trails, activities and transit → the offline shell (manifest, icons,
  saved-copy screen and install button are done; saved-area packs wait for real routing) and
  start release preparation → `replica-launch`;
  `replica-deploy` only when the user asks.
- Remaining replica stages not yet run: `replica-backend`, `replica-test`, `replica-diff`,
  `replica-entrepreneur`, `replica-brand`. `replica-launch` and `replica-deploy` are skipped so
  far, logged in `replica/skipped.md`.

## Broken

- Playwright's local Chromium cannot run in this VM: `libglib-2.0.so.0` and 18 other shared
  libraries are missing and there is no root (`no new privileges`). Screenshots use the chat's
  cloud browser instead. On the user's machine, `npx playwright install --with-deps chromium` fixes it.
- No Docker or compose in this VM, so the PostGIS/Valhalla/Photon stack is authored but cannot be
  run here. The client runs against a static OSM fixture until M0 is on a host with Docker.
- This VM has no macOS, no Xcode and no simulator, so nothing here compiles Swift. The 16
  non-UI Swift files and 11 test files compile and pass 70 tests on Linux with Swift 6.2
  against stand-in Apple modules (23 Dec 2026). GitHub's macOS runners build the tree:
  `compile` (build-for-testing, app plus tests) passes, latest on `7a8d937` (run 51572674076,
  after the rename to Koro Maps), and `unsigned-ipa` archives, packages and publishes the IPA,
  latest on `7a8d937` (run 51572693951; live `KoroMaps-unsigned.ipa`, sha256
  `08c5c7cb…b712`). Still unverified: no simulator or phone has run the app, the layout has
  not been seen, MapLibre rendering, Core Location, spoken audio and the Valhalla engine have
  only been compiled, and the airplane-mode test in `ios/TEST-PROTOCOL.md` has not run.
- The iOS report loop has never run in a simulator: `ReportOutbox`'s rules pass under
  `ios/tools/linux-probe.sh` on Linux, with a stubbed CoreLocation, but the report sheet has
  never been rendered, so both the 390 pt layout and the two-tap flow are written rather than
  observed. Nothing sends a report anywhere — the queue is local until `replica-backend` exists.
- iOS search has never run. `PlaceIndex`'s folding and ranking and `SearchScreen`'s load path
  are written and reviewed only; the producer script does run, and its output matches the
  shape `IndexedPlace` decodes.
- The schema has not been applied to a live Postgres; that happens at M0.
- iOS: `import ValhallaConfigModels` is the library's own documented usage. The 23 Dec 2026
  pass added `valhalla-openapi-models-swift` (exact 0.6.0) and its `ValhallaConfigModels`
  product to `ios/project.yml` directly, so the import does not rely on a transitive module;
  that change has not been resolved with Xcode yet.
- The 15 Dec 2026 web features have never run on iOS: the SwiftUI tree has no garage, fuel-stop
  planner or invite sheet, and it still cannot be compiled here.
- Live group drives use a new self-hosted relay (`relay/server.mjs`) with rooms in memory: no
  database; rooms and their votes vanish when the relay restarts or after 30 minutes empty.
  Positions come from the browser location when allowed, otherwise the start of the route.
  Verified with one real browser tab (host, then friend via the invite link) and three simulated
  members posting to the same relay from inside that tab; not across two real devices, phones or
  networks. Reports still send nothing (iOS queues them on the phone; the web client has no
  Report button).
- Accounts (optional, self-hosted relay) store only name and email in `relay/.data/accounts.json`.
  There is no email verification, password reset or login rate limit yet; sessions and OAuth
  states live in the single relay process. Google/Facebook sign-in was tested end to end against
  a stubbed provider (real keys are not set on this preview), so the live Google/Facebook
  consent screens were not exercised. Accounts need the internet; offline the Account sheet says
  so and the theme control still works.
- Outdoor trails are a fixture from a Victoria OSM extract (`victoria-trails.json`, 10.1 MB,
  ~290,000 ways, 7,066 named trails): cycleways, paths, usable footways, steps, bridleways,
  pedestrian streets, tracks, plus primary–tertiary, unclassified and link connector roads. No
  residential streets or service roads, so a ride or walk starts and ends with a straight-line
  approach of up to 1 km (start) / 2.5 km (destination) to the nearest trail or connector node.
  Unnamed trails are on the map as lines but are not search destinations; trail heads are the
  named way's first point or a mid-trail point, not a surveyed car park or gate. The graph is
  built in the browser on first use (~1.5 s in Node, more on a phone) and kept in memory;
  times use stated averages (16 / 22 / 5 km/h), not slope or surface. Trail kinds and flags come
  from OSM tagging (foot=yes/no, bicycle=yes/no, mtb:scale, surface, oneway); closed or
  seasonally gated tracks are not modelled.
- Public transport is an offline timetable snapshot from the official PTV GTFS Schedule feed
  (CC BY 4.0), valid 17 Dec 2026 – 21 Mar 2027, with one representative weekday, Saturday and
  Sunday (Tue 29 Dec 2026, Sat 2 Jan 2027, Sun 27 Dec 2026): trains (regional and metro), trams,
  city and regional town buses (GTFS folder 4) and regional coaches/buses (folder 6) — 1,091
  routes, 28,268 stops, 7,171 patterns, 5.26 MB. No live delays or disruptions. When no service
  is left on the chosen day, the planner looks at the next service day and offers a trip only if
  it arrives before 04:00; a missed one-a-day coach can still mean a long wait or "No public
  transport route at this time". At most one change. Walking legs are straight-line × 1.2 at
  4.8 km/h (not footpath routes). Trips that depart after midnight in the feed are stored as
  00:00–04:00 departures of the next day (pass 91). Planning uses the device's current
  Melbourne time; dates outside the window show a note. The planner picks earliest arrival, then fewer rides, then less walking; it may walk to a
  station and change there (e.g. Flinders Street → Footscray → Geelong) when the timetable makes
  that quicker than boarding at Southern Cross. Some bus routes have no short name in the feed
  (the sheet shows "Bus towards …" without a number).
- The departure date and time picker has plain text inputs in Australian order: day/month/year
  (`dd/mm/yyyy`) and 24-hour time (`HH:MM`), plus a small calendar popup (previous/next month
  only; no month or year jump) and 15-minute minus/plus buttons. Other orders (US or ISO) and
  AM/PM times show a hint and are not used. Any date can be chosen; dates outside 9 Dec 2026 –
  14 Mar 2027 show the window note and still plan on that weekday's representative timetable (or
  the Saturday/Sunday one). There is no "arrive by" mode and no next-day search: a chosen
  late-night time where the day's last service has gone says "No public transport route at this
  time" and keeps the picker open.
- Dark mode has its own AA-checked tokens (45 light + 46 dark pairs) and a night map palette;
  looked at in Chromium screenshots only, not on a real phone or in bright sunlight.
- Fuel prices are a committed snapshot (updated 13 Dec 2026, fetched 14–15 Dec 2026) about 24 h
  behind the pump. Live fetching needs an approved Service Victoria Fair Fuel Consumer ID
  (`MICHI_FAIR_FUEL_CONSUMER_ID`).
- Routing is a dev fixture: Melbourne CBD streets plus Victorian motorways/trunk roads and towns.
  A town off that network reports "No driving route"; time comes from speed limits, not traffic.
  The Swanston Street route ends at the destination point but loops on the one-way carriageways.
- The old voice-search button in the search bar is now the Account button; Home and Work save
  real places and the Report button was removed on 16 Dec 2026. Tested only in Chromium at
  390 × 844; not on a real phone or other browsers.
- Web offline only works in a production build (`npm run build`, then `vite preview` or a static
  host); `npm run dev` does not register the service worker. The first visit needs the internet
  once to save the files. Offline was tested by stopping the preview server in the cloud browser,
  not with the OS network disconnected and not on a phone. Group drives do not work offline by
  design.
- The raw Green Vehicle Guide feed's out-of-range rows, duplicate variants, plug-in artefacts
  (1.8–2.5 L/100 km) and one 701 L/100 km row are filtered out by `scripts/fetch-vehicles.py`;
  1990–2003 cars come from the older Fuel Consumption Guide CSV, with combined = 55% city + 45%
  highway (city alone where no highway figure exists). Tank size is not published by either
  guide and is asked in the garage.

## Decisions

- **Name memory (15 Dec 2026):** save the fallback name (host "Driver", join "Guest") the first
  time it is used, not only when the person types a name. That keeps the name across reloads and
  when reopening your own invite link; an account name overrides it and is saved on sign-in.
- **Accounts (15 Dec 2026):** the service catalogue offered no auth provider, and Michi keeps its
  self-hosted, no-third-party-runtime promise, so accounts are built into the relay with Node
  built-ins: scrypt password hashes, an HttpOnly SameSite=Lax cookie session, and an accounts
  JSON file. Email + password works out of the box; Google and Facebook OAuth are real code paths
  that switch on only when the owner sets client id/secret env vars, so no keys are ever needed
  to run Michi and the buttons explain themselves when unconfigured. Sessions are cookies
  (not localStorage) so scripts cannot read them; OAuth state is single-use, expires in 10
  minutes and only allows same-site `next` paths. Accounts carry only the name; the garage and
  settings stay local.
- **Dark mode (15 Dec 2026):** a second value set for the same roles (`[data-theme="dark"]` and
  `color-dark`/`pairs-dark`), both checked by `contrast.py`; the map repaints its existing layers
  in place instead of rebuilding the style, so the route and fitted bounds never jump. `--primary-ink`
  is the text/icon blue, `--primary` is the fill; this was needed because one blue cannot be
  readable both as white-button background and as text on a dark surface.
- **Activities (15 Dec 2026):** Car keeps speed limits and fuel; Mountain bike (16 km/h), Road
  bike (22 km/h) and Walk (5 km/h) leave motorways out, minimise distance and use the stated
  pace. The saved map has no trails or footpaths, so the app says that plainly and never invents
  a trail; CBD streets work, motorway-only towns show a no-route message. Invite v3 carries the
  activity so a friend joins with the same mode.

- Recon used public help pages, store listings and public reviews only. No app binary, no private
  API, no Waze tiles/traffic/branding, no Waze account.
- Scope was the everyday-driving loop. Ads, gamification, accounts, live traffic, social graph
  and carpool stay `skip` by design. On 15 Dec 2026 the user asked for fuel prices, a personal
  garage and drive invites, so those three are now in scope **on-device**: government fuel prices
  and the official car list as open-data snapshots, a localStorage garage, and static invite
  links. Those three stay on-device. On 15 Dec 2026 (follow-up) the user asked for remembered
  names, optional accounts, dark mode, mountain biking and other modes: accounts now live on the
  self-hosted relay (email + password by default; Google/Facebook only when the owner sets keys)
  and nothing in Michi requires an account or a third-party runtime service.
- Feature priorities use must / should / could / skip in `replica/features.csv`; `clone` column
  starts at `no` and is filled in during the build and diff stages.
- Size judged XL; build order rescoped into milestones M0–M8 in `replica/architecture.md`.
- No secrets in the repo. `.env` git-ignored, `.env.example` holds variable names only.
- Providers: Valhalla 3.9.3 (MIT) server and phone (valhalla-mobile 0.6.6); Photon 1.3.0 over a
  Nominatim 5.3.3 database; PMTiles + MapLibre GL JS 6.19.0; FastAPI 0.162.2 + PostGIS 3.6 on
  PostgreSQL 18. GraphHopper, Organic Maps and CoMaps evaluated and rejected, reasons recorded.
- Valhalla is built from source at tag 3.9.3, commit `5c7f918e61306521d79cc4496d40c19c5305fa4b`,
  with a `VALHALLA_IMAGE` override.
- PostGIS stays at 3.6 for v1.
- Victoria: police reports on by default, README warning, per-region switch.
- Cameras import with `licence_status = 'unverified'` until the licence is confirmed; verified rows
  require licence and source URL.
- Access control in the data layer, not RLS; every device-owned table cascades from `devices`.
- Privacy in columns: reports rounded to ~100 m, no device column on speed samples, trip geometry
  null unless history is enabled, reports anonymised after 30 days.
- No accounts, no email, no cookies, no third-party origin at runtime.
- Visual: dark-only, near-black asphalt surfaces, lane-paint yellow as the single accent, Barlow
  Semi Condensed for driving text, IBM Plex Sans for everything else. Both OFL, bundled locally
  in `client/public/fonts/`. No gradients, no glow, no shadows on panels, no emoji, no motion
  while the vehicle is moving.
- MapLibre GL JS must be excluded from Vite dependency pre-bundling (`optimizeDeps.exclude`). If it
  is pre-bundled, its parser worker never starts: the style loads, no source ever resolves, the map
  is blank and no error is logged. Symptom to remember, not a workaround.
- The fixture is handed to MapLibre as an inline FeatureCollection because the app already fetches
  it for search; one download, one snapshot, map and index always agree.
- iOS is native SwiftUI, not Capacitor: WKWebView is suspended when the screen locks, which is
  exactly when guidance has to keep running, and valhalla-mobile is a native framework anyway.
  The PWA stays as the web client.
- iOS region packs live in `Application Support/Michi/packs/`, never the app bundle, and can be
  exported to Files, so a weekly re-sign or an update keeps them; deleting the app is the only
  action that loses them and it is behind a confirmation that names the pack and its size.
- iOS requests no paid-only capability: no push, no CarPlay, no App Groups, no iCloud. Background
  location (`UIBackgroundModes: location`) is what keeps navigation alive, and it is available to a
  free personal team.
- One Valhalla engine per process: built lazily per pack on a serial background queue, shared by
  route planning and mid-trip rerouting, and dropped when the pack is deleted or replaced.
- Reports are queued on the phone and never claimed as sent. There is no server in this
  build, so copy in the sheet and in Settings says the report is on this phone; the
  alternative — a button that says "sending" with nothing to send to — is the kind of
  invented feedback the design rules ban. Coordinates are rounded to three decimals before
  they are written, not when they would be uploaded.
- Contrast is a token gate: `python3 replica/design/contrast.py replica/design/tokens.json` must
  exit 0. Currently 22 pairs, 0 failing AA.
- Fuel planner (15 Dec 2026): the car starts full; a stop is only a station ≤ 2 km off the route
  with a published price for the car's fuel, reachable on the fuel left. It prefers the cheapest
  reachable station from which a full tank finishes the drive (avoids tiny early top-ups), fills
  to full when none can finish, buys just enough when that is less, and never picks a station
  without a price. A failed plan shows the reason and no stop.
- "Avoid freeways" is a x4 motorway time penalty ("Prefer back roads"), not a hard ban: a hard
  ban disconnects the CBD from every town on this road network. The sheet still reports freeway
  kilometres left in the route.
- Fuel data: Service Victoria Fair Fuel Open Data API (CC BY 4.0, attribution on screen); live
  fetch needs an approved Consumer ID, otherwise the community archive snapshot is used and
  committed. Cars: Australian Government Green Vehicle Guide API (CC BY 4.0), 2004–2026, only
  3–30 L/100 km, plus the Fuel Consumption Guide 1986–2003 CSV for 1990–2003 (older test,
  combined 55% city + 45% highway, city alone where no highway figure exists; not comparable
  with 2004+); tank size entered by the driver (5–400 L). Garage search matches the fuel type
  as well as the car's name.
- Invite links carry `[1, name, kind, lng, lat, avoidFreeways, klass?]` as base64url JSON in the
  hash (later versions add klass, room and activity; kind `s` street, `t` town, `r` trail); no
  secrets, no server, no live position, and the link text says so.
- Trails and rides (15 Dec 2026): the trail graph is built from the OSM fixture in the browser
  with a compact chain graph (junctions and way ends as nodes, typed-array adjacency) rather
  than one node per shape point; car routing keeps `buildGraph`/`route`. Off-road edges are
  weighted 0.7 (mountain bike), 0.85 (road bike) and 0.8 (walk) when choosing a path so trails
  win over a main road up to ~40% longer, while reported metres and time stay true length.
  Mountain bike and walk may start within 1 km of a node and finish within 2.5 km; bikes must
  not ride against one-way streets, walkers may. Public transport uses earliest arrival, then
  fewer rides, then less walking; a 2-minute buffer at changes; a walk-only plan is returned
  when the destination is within 2.5 km and walking is no slower than the best ride. The GTFS
  builder keeps one pattern per (route, direction, stop list, 5-minute running-time bucket) in a
  list rather than a dict so evening departures are not overwritten. Every stop within 2.5 km of
  the start or destination is considered for a trip (no cap), so bus stops cannot crowd out a
  station or coach terminal; GTFS folder 4 buses are part of the same fixture, keyed by (folder,
  route id). When a destination has no route for the chosen mode, the sheet still shows the mode
  chips so another mode can be tried (e.g. Public transport where the saved road map has no
  driving road).
- Offline (15 Dec 2026): the built web app is a saved copy. A service worker precaches the shell,
  assets, fonts and fixtures; pages are network-first with the cached shell as fallback, assets
  cache-first. Offline means saved information only: drives, search, garage, fuel stops and the
  speed-limit summary work; group drives are switched off. Network state comes from
  browser online/offline events plus a HEAD probe that bypasses the cache.
- MapLibre's parser worker is loaded through Vite `?url` + `setWorkerUrl` in production builds;
  without that the built app shows a blank map because the worker is not next to the bundle.
- Look (15 Dec 2026): "Michi Daylight" — a light, map-led theme in the family of Google Maps and
  Waze, replacing the dark v1. `primary` cobalt marks route, position, drive time and the one
  filled button; `accent` amber marks stops and warnings; `danger` red is the destination
  pin and speed ring; `success` green confirms fuel coverage. Map terrain colours stay in
  `client/src/map/style.ts`; UI roles live in `replica/design/tokens.json`. The destination pin is
  a projected DOM element, like the position dot and stop badges.

- Pass 104, PMTiles vector basemap and north-up boot (24 Dec 2026):
  - Problem: the web map fetched a 94 MB road GeoJSON after first paint, so the rest of
    Victoria (and the sea) stayed blank for seconds, and the map did not state its bearing.
  - New data: `client/public/fixtures/victoria-basemap.pmtiles` (15,004,376 bytes, PMTiles v3,
    5,174 tiles, zoom 0-12, MVT, tile compression gzip 2, internal compression none 1;
    root 23 B, leaves 41,185 B, meta 206 B), built by `scripts/build-victoria-basemap.py`
    from the OSM PBF and the elevation grid. Layers: water (sea from the terrain grid plus
    OSM lakes and reservoirs), rivers and canals, parks and forests (5 ha and more), built-up
    areas, and roads in four classes. Zoom 0-10 tiles hold the base layers; zoom 11-12 tiles
    hold roads only (motorways and primary roads from z4, secondary from z7, local streets in
    the z12 tiles). `scripts/test-victoria-basemap.py` walks every tile and parses it: PASS.
  - Marine parks: OSM `boundary=protected_area` includes marine national parks and
    sanctuaries, which painted 2,100 km2 and smaller green blocks in Port Phillip Bay and
    the ocean. `drop_marine_parks` samples each park polygon on a 16 x 16 grid (or its
    vertices for small ones) against the terrain grid and drops it when half or more of the
    samples are sea cells: 41 polygons removed, none on land. The first live check on 0decc39
    showed the biggest block (bbox 143.5 to 144.0, -39.35 to -38.91). It survived the first
    vertex filter and the 16 x 16 filter because the terrain grid ends at -39.2 while the
    block runs to -39.35; points south of the grid are now sea, which drops it.
  - Reader: `client/src/map/pmtiles.ts` (no new dependency): header, root and leaf
    directories, Hilbert tile ids, gzip tiles via `DecompressionStream`, whole archive in
    memory. 12 Node tests in `client/tests/pmtiles.test.ts` pass, including the real
    fixture (z6 Melbourne tile has roads and water, z12 CBD tile has roads).
  - Map: `useMap.ts` registers the `koro-pmtiles://` protocol once with `addProtocol`, loads
    the archive once, and `showBasemap` adds two vector sources on the same URL (`basemap`
    maxzoom 10, `basemap-roads` maxzoom 12) and `basemapLayers`: water, parks, urban, rivers,
    then casing and fill for local (from z11), secondary (from z6), primary and motorway
    (from z4). All 12 layers repaint with the theme through `LAYER_PAINTS` (new palette
    entries `urban` and `river` for light and dark). Layers go under the hillshade, contours,
    CBD streets, 4WD tracks and route. `MapScreen.tsx` no longer fetches the road GeoJSON on
    open; the route-view `highwayLayers` is back to primary and motorway only (4 layers), and
    the map source is filtered to those two classes. The loading note now reads
    "Loading the map…" until the archive is open.
  - North-up boot: `Map` is created with `bearing: 0, pitch: 0` and the home `fitBounds`
    states `bearing: 0`; the compass needle is at `rotate(0deg)` on first load.
  - Checks: `npm run build` passes (sw.js caches 30 files incl. the archive, cache
    `michi-shell-0fb372b7977b`, dist about 161 MB); `mapview.test.ts` rewritten (3 tests:
    highway layers, basemap layer ids and filters, theme repaint of basemap and highway
    layers) and passes with `pmtiles.test.ts`, `map`, `release`, `imports` and
    `service-worker` tests: 26 pass, 0 fail.
  - Live hosted app, 1600 x 900: first open fetches `victoria-basemap.pmtiles` (200) and no
    `victoria-highways.geojson`; from the service worker cache the archive read takes 392 ms
    and the loading note is gone at 2.5 s. Whole Victoria draws at once: Port Phillip Bay,
    Western Port, the coast, rivers, parks, urban areas, orange motorways and primary roads,
    secondary roads and local streets at 5 km scale. Dark and light themes both repaint the
    basemap; compass returns home north-up after drags and zooms; deep zoom over the bay
    (1 km scale, no z11-12 tiles there) gives no console error. Mobile 390 x 844: whole state
    fitted, scale 200 km, compass needle 0 deg. No page errors; only the by-design auth 404s.
  - Performance note: in the cloud browser (software WebGL, no GPU) a 15-step drag at the
    home view still reports 32 long tasks, about 10.2 s in total, and at zoom 6 about 18.6 s;
    these are software-rendering numbers and were not measured on a real GPU. The startup
    cost of the 94 MB GeoJSON fetch is gone.
- Pass 105, Touring fuel tools and scenic routing (24 Dec 2026):
  - Car fields (optional, kept through Garage, car form, `isCar`, sync `canonCar` and relay
    `cleanCar`): `minOctane` 95 or 98 for petrol, `premiumDiesel` for diesel, `brands` (subset of
    18 brands in `FUEL_BRANDS`), `load` (`roof` +10%, `loaded` +20%, `camper` +25%, `caravan`
    +35%). `effectiveL100` applies the load; the Drive plan, the car line, the fuel alert and the
    garage all show the raised figure.
  - `acceptedFuelCodes(car)`: petrol accepts U91/E10/P95/P98 at or above its own grade and
    `minOctane`; diesel accepts DSL and PDSL, or PDSL only; LPG and E85 accept their own code.
    `stationsOnRoute` now takes one or more codes plus the brand list and picks the cheapest
    accepted grade at each station (`fuelCode` on the stop). Failure text names the requirement
    and the selected brands.
  - `planFuel`: reserve is 15% of the tank (`reserveL`). A one-tank drive arrives on what is left
    and sets `belowReserve` when that is under the reserve. Stop plans fill so the tank reaches
    the finish with the reserve left. New `gaps` (stretches between the start, matching stations
    and the finish longer than the safe range `(tank - reserve) / perMetre`) and `noReturn` (first
    gap: distance where the next matching station goes out of reach). Shown in the Drive plan
    panel, the fuel alert dialog and the fuel popup.
  - Routing (`network.ts`): `RouteOptions.scenic` and `RouteOptions.elevation`. Each road feature
    gets `winding` from its sinuosity (`len / endToEnd - 1.03`, clamped 0..1). Scenic weight =
    time x 1.5 for freeways, x 1.5 more when straight (winding < 0.08), x (1 - 0.7 x winding), x
    (1 - 0.3 x climb per km / 35) when heights are given. MapScreen loads the height grid on
    demand for car scenic routes and passes it to `plan()` and `recalcFrom()`. Toggle text is
    now "Scenic / back roads"; times shown are real times for the chosen roads.
  - Tests: `fuel.test.ts` 18 pass (octane lock, premium diesel, brands, load, reserve, gaps,
    point of no return), `carForm.test.ts` 5 pass, `sync.test.ts` 13 pass (relay cleanGarage
    round-trip with the new fields), `network.test.ts` two scenic tests pass (winding road beats
    straight faster road; climbing road wins with heights) and the full file passes locally
    (small tests plus the real-fixture state route, 206 s on this VM). Quick suite (fuel, carForm,
    sync, map, imports, release, service-worker) 47 pass. `stress.test.ts` multi-stop real-fuel
    test assumed every stop sold P95; fixed to check the stop price against the grade it chose
    and that the car accepts it.
  - CI: Web client checks on `fd0c376` failed that one stress assertion (297/298 pass); fixed in
    `19ff0a4`, where Web client checks passed and Hosted web app deployed (`build.json` sha
    `19ff0a4`).
  - Live hosted app (1600 x 900, dark; 390 x 844 mobile), after `fd0c376`:
    - Garage: edit form for a diesel shows "Premium diesel only", "Load or towing" with five
      choices, "Fuel brands to use (optional)" with 18 chips; petrol shows "Lowest petrol grade
      it can use". Changed load from camper trailer to caravan in the UI and saved: row changed
      from "about 10.6 L/100 km ... about 565 km" to "with caravan about 11.5 L/100 km ... about
      523 km". P98 car with caravan and BP + Ampol shows "Premium 98 (98 only) ... BP, Ampol only".
    - Fuel plan, 2020 Ford Ranger diesel (8.5 L/100 km, 60 L, camper) to Mildura (542 km): "with
      camper trailer about 10.6 L/100 km", range 565 km, fuel 57.6 L, "arriving with about 2.4 L.
      That is below your 9.0 L reserve (15% of the tank). Fill up before you leave."
    - Fuel plan, 2019 Toyota 86 (9.5 L/100 km, 30 L, P98, camper) to Mildura: "Fuel stops must
      sell Premium 98", "with camper trailer about 11.9 L/100 km", range 253 km, fuel 64.4 L,
      alert "One tank is not enough ... found 7 stations selling Premium Unleaded 98". To Omeo
      (398 km): one stop at Endeavour Stratford (Premium 98 225.9 c/L, 227 km along), put in
      24.9 L. No gap warning on those two routes.
    - Point of no return, 2015 Holden Commodore E85 (12 L/100 km, 50 L, camper) to Mildura: "with
      camper trailer about 15.0 L/100 km", range 333 km, fuel 81.3 L, alert and sheet both show
      "Point of no return: No station selling Ethanol 85 with a published price for 542 km
      between the start and the finish. A full tank with the 7.5 L reserve covers about 283 km.
      From about 283 km along, the next matching station is out of reach without dipping into the
      reserve. ... next one is the finish at 542 km." (An E85 car was used only to force a gap;
      no electric cars.)
    - Scenic toggle, 2020 Mazda CX-5 to Marysville: off 96.5 km / about 1 h 15 min; on (checked)
      101 km / about 1 h 28 min. Healesville (51.4 km) opened with the toggle off; the header text
      did not change with the toggle, so route distance/time for Healesville was not compared.
    - Mobile 390 x 844: Garage edit form fits (document 390 wide, sheet 390, no horizontal
      overflow); octane select and caravan select visible; brand chips wrap. No page errors;
      only the by-design auth 404s.
  - Limits: fuel prices are a snapshot of published prices and the feed has no opening hours;
    gaps and point of no return only look at stations with a matching published price; the 15%
    reserve ignores headwinds, air conditioning and cold starts. Scenic routing is a winding and
    climb weighting on OSM roads, not a curated list of named drives (Black Spur, Great Ocean
    Road), and on some short routes it picks the same way. Height data is 250 m grid samples at
    the start, middle and end of each road. No real-device drive test was done: turn-by-turn
    GPS, map rotation and voice prompts still need a phone in a car (PMTiles basemap shipped in
    pass 104, unchanged here).
- Pass 106, Phone layout fixes after a full retest (24 Dec 2026):
  - Retest: full Node suite run locally before any change, 298 tests, 298 pass, 0 fail
    (225 s). `npm run build` passes. Live hosted app checked in the cloud browser at
    360 x 740, 390 x 844 and 320 x 568 (portrait) with the dark and light themes.
  - Found on a phone: (1) the five travel mode chips were one scrolling row, so "Road bike"
    was cut at the right edge and "Walk" and "Public transport" were off-screen (Walk at
    x378-465, Public transport at x473-632 on 360 px); (2) the map tool column (y78-368) sat
    behind the drive sheet (top 296 on 360 x 740), so the Layers button was cut and the
    Record track button was covered; the same happened behind the Layers sheet and the
    full-height sheets on desktop; (3) the Data details panel opened at mid-screen with no
    close button inside it (only the pill behind it) and its last lines looked cut off;
    (4) on the smallest phones a wrapped row that is a grid item needs an explicit height.
  - Fixes in `client/src/styles/app.css`: below 600 px the travel chips wrap over two rows
    (44 px tall, 13.5 px text, 6 px gaps) with `height: max-content` so the row keeps its
    two lines; below 350 px the chip icons are hidden so all five modes still fit in two
    rows; the drive sheet takes 64% of a tall phone screen so the distance and time stay in
    view; `.map-tools--sheet` hides the map tools while any sheet is open (`MapScreen.tsx`
    adds the class when `panel !== 'none'`) and they return when the sheet closes.
  - Data panel (`DataStatus.tsx`, `freshness.css`): new Close button (44 x 50 hit area, 40 px
    icon button) in the panel corner; a tap outside the panel also closes it; on screens up
    to 600 px wide the panel is capped to the space above the bottom bar with `dvh` (with a
    `vh` fallback) and scrolls inside; short-screen rules also use `dvh`.
  - Live check after deploy (`c877c5a`): 360 x 740: chips in two rows, all inside x14-345;
    Stops in order starts at y476 (below the row, no overlap); summary 96.5 km / 1 h 15 min
    visible at y584-630 inside the body 366-660; Data panel 400-718 with Close at 40 x 40,
    closes by button and by tapping the map; map tools hidden while the drive sheet and the
    garage sheet are open and back (grid) after closing; no page errors, only the by-design
    auth 404s. 390 x 844: same two rows, summary visible. 320 x 568: icons hidden, two rows
    inside x14-276; the summary needs a scroll at that size. 360 x 740 garage edit form: no
    horizontal overflow (document 360 wide).
  - Tests: `imports`, `mapview`, `release`, `service-worker`, `freshness`: 29 pass, 0 fail;
    Web client checks passed on `858295a` and `c877c5a`.
  - Deploy note: the first Hosted web app run for `c877c5a` built and uploaded the artifact
    but the Pages deploy step failed ("No artifacts named github-pages were found"); a
    rerun failed the same way. A fresh `workflow_dispatch` run (51620353971) succeeded and
    `build.json` now reports `c877c5a`.
  - Limits: checked in a desktop browser at phone sizes, not on a real iPhone. Landscape
    phone (740 x 360) was checked before the fix only: the drive sheet body there is about
    100 px tall, so it stays tight; the map tools are now hidden while a sheet is open. The
    iOS app was not changed.
- Pass 107, Phone landscape pass (24 Dec 2026):
  - Rechecked the live app at 740 x 360 and 667 x 375 (phone on its side) after pass 106.
    Found: (1) the map tool column (y78-316) overlapped the bottom Garage and theme buttons
    (top 292) by 24 px; (2) the drive sheet spanned y80-360 with only 100 px of visible body,
    so the distance and time (y352-398) were below the fold; (3) the garage edit form opened
    scrolled down: the list scroll was kept and focusing the Year field scrolled further, so
    the "Edit car" heading and the car title were cut off.
  - Fixes, short screens (`max-height: 480px`) in `client/src/styles/app.css`: the zoom pill
    is horizontal (two 44 px buttons side by side) so the tool column is 636-724 x 78-272,
    clear of the bottom actions (top 292). The drive sheet now starts at 72 px, has tighter
    head padding, no destination subline, 8 px body gaps, 40 px chips, a 44 px stops row and
    Add stop button, no stops hint (new `route-stops__hint` class in `DriveSheet.tsx`) and a
    compact footer (4 px top padding, 44 px buttons, 8 px bottom padding).
  - Live check, 740 x 360: drive sheet y72-360, head 72-128, chips 128-180, Stops in order
    188-232, body 128-304, summary 96.5 km / about 1 h 15 min at 240-286 (visible), footer
    304-352. At 667 x 375: body 128-319, summary 240-286 visible. Portrait 360 x 740 is
    unchanged: sheet 266-740, chips in two rows, summary 584-630 visible.
  - Garage (`GarageSheet.tsx`): each screen (list, add form, edit form) scrolls the sheet body
    to its top when it opens; the Year field is focused with `preventScroll` so opening the
    form on a short screen does not scroll the heading away. Live check, 740 x 360: list
    scrolled to 80, Edit -> body scrollTop 0, "Edit car" label 161-175 and title 186-208
    inside the body 148-300; Year field still focused. Portrait 360 x 740: scrollTop 0,
    label 201-215, title 226-248 inside the body 188-646.
  - Tests: `imports`, `release`, `service-worker`: 7 pass, 0 fail (and `mapview`,
    `freshness` passed on the first commit of this pass: 29 pass). Web client checks passed on
    `445dfcf` and `37adaaf`; Hosted web app deployed `37adaaf` (`build.json` sha `37adaaf`).
    The first browser check after the deploy hit a blocked page while Pages was switching
    over; the retry worked.
  - Limits: checked in a desktop browser at landscape phone sizes, not on a real iPhone.
    The hidden destination subline and stops hint on short screens are deliberate; the
    information is still in the sheet text. No other screens changed.
- Pass 108, Phone flow checks and the "Plan the stops" scroll fix (24 Dec 2026):
  - Checked the live app at 360 x 740 (dark and light): saving Home, the Home chip, adding a
    stop, switching to Walk and Public transport, the Tracks panel, the fuel alert and its
    "Plan the stops" button, and the Invite sheet.
  - Save Home: Add Home -> searched Ballarat -> picked the result. Home saved (SAVED_PLACES)
    and, as designed, the app also planned the route to it (113 km, about 1 h 10 min).
    After a reload the chips read "Home | Add Work | Public transport"; the Home chip plans
    113 km, about 1 h 10 min, and the "No saved places yet" hint is gone. Not a bug.
  - Add stop: Geelong 73.4 km / about 50 min; Add stop -> Ballarat -> 199 km / about
    2 h 12 min with "Stops in order (1)" and a Ballarat row with a remove button.
  - Modes on the phone: Walk -> 202 km / about 40 h 23 min; Public transport -> about
    5 h 23 min, arrive 08:46. No horizontal overflow (document 360 wide).
  - Tracks panel opens ("Tracks & GPS ... Start recording"). Invite sheet opens for the
    Mildura drive ("Invite friends | Drive to Mildura - 542 km | ... Invite link"). No page
    errors; only the by-design auth 404s.
  - Bug found: with a car that needs a fuel stop (2019 Toyota 86, P98, 9.5 L/100 km, 30 L,
    Mildura 542 km; one stop at BP Wycheproof, 276 km along), tapping "Plan the stops" in
    the fuel alert accepted the plan and drew the stop on the map, but the drive sheet body
    stayed at scrollTop 0. The stops list was at y2076-2197 while the body shows y366-660, so
    the user had to scroll through the whole plan to find it.
  - Fix (`DriveSheet.tsx`, commit `5c1e8a1`): a ref on the fuel stops list and an effect when
    the stop plan is accepted (from the alert's "Plan the stops" or the sheet's "Show the
    fuel stop plan") that scrolls `.sheet__body` so the list sits 12 px below the top of the
    body. Smooth scrolling, or instant with reduced motion.
  - Live check after deploy (`5c1e8a1`): "Plan the stops" -> body scrollTop 1698, stops list
    at y378-499 inside the body 366-660 (visible). "Not now" then "Show the fuel stop plan"
    -> the same scroll (1698) and the stop is visible. No page errors.
  - Tests: `imports`, `release`, `service-worker`, `fuel`: 25 pass, 0 fail. Web client checks
    and Hosted web app passed on `5c1e8a1`; `build.json` reports `5c1e8a1`.
  - Limits: checked in a desktop browser at phone size, not on a real iPhone. The scroll is
    to the first stop; the "Fuel bought on the way" total and the price note are right below
    it in the same view.
- Pass 109, safety features: emergency SOS and the offline field guide (24 Dec 2026):
  - Added a **Safety** chip to the home chips row (after Public transport; still two rows at
    320 and 360 wide) and a Safety sheet with a pinned red Call 000 bar (`tel:000`) under the
    header on every view.
  - Emergency SOS: six preset tiles (snake bite, crash or injury, stranded or bogged, lost or
    off-track, medical/heat/water, general SOS). Five start at once; General SOS waits behind
    a 3-second "General SOS starts in 3…" countdown with a focused Cancel button (Escape also
    cancels).
  - Active SOS screen: category, "Nothing has been sent yet" notice, started time, elapsed,
    48-hour expiry, position with accuracy, elevation from the terrain grid, phone battery
    (where the browser offers it), the preset's first actions, a button to the matching guide
    card, the SOS code, Share SOS message (Web Share, else copy), Copy message, breadcrumb
    count with the current update cadence, and End SOS behind a confirm.
  - SOS code: `K1.` + base64url of 18 bytes (27 characters): version, category, start time in
    seconds, lat and lng times 1e6, elevation (int16, -32768 unknown), battery (255 unknown),
    TTL hours (48). Decoder reads a bare code, a pasted message or a `#sos=` link, and
    rejects bad versions, categories, lengths and out-of-range coordinates.
  - Breadcrumbs: kept in localStorage (newest 2,400 points, pruned after 48 hours) when the
    first fix arrives, when the person moves 25 m or more, or when the timed interval has
    passed: 30 s in the first hour, 5 min for hours 1-12, 15 min for hours 12-48 or as soon as
    the battery is under 20%. Nothing is uploaded.
  - Received SOS: paste a code or message in "Got an SOS code?" or open a `#sos=…` link (the
    app opens the sheet on the received view and clears the hash). The view shows category,
    sent time, status (active with time left, or expired after 48 h), position, elevation,
    battery, a Copy coordinates button and the matching guide card.
  - Offline field guide: 18 original cards in four topics (first aid 6, recovery and the track
    5, bushfire and weather 3, signalling and survival 4), each with a summary, numbered
    steps, "Do not" list where useful and a Call 000 flag; save-card bookmarks; every SOS
    preset maps to a card (`guideForSos`).
  - Files: `client/src/data/sos.ts`, `sosStore.ts`, `fieldGuide.ts`,
    `client/src/screens/SafetySheet.tsx`, `client/src/styles/safety.css`, MapScreen wiring
    (panel `'safety'`, Safety chip, `#sos=` effect), tests `sos.test.ts` (12) and
    `fieldGuide.test.ts` (5).
  - Bugs found during live checks and fixed: (1) an active SOS first read "(in 48 h 1 min)"
    because the remaining time was rounded up from a stale clock; clamped to the 48-hour life,
    now "48 h 0 min" (`1e5badb`). (2) Opening another view kept the old body scroll, hiding the
    "Sent" row on the received screen; the body now scrolls to the top on every view change
    and when the countdown opens (`1e5badb`). (3) Closing and reopening an active SOS dropped
    the breadcrumb trail, because the code stores seconds and the trail stored milliseconds;
    a new SOS now records whole seconds and the resume check allows one second (`1eb2988`).
  - Checks on the live app (`1eb2988`): `imports`, `release`, `service-worker`, `sos`,
    `fieldGuide`: 25 pass, 0 fail. Live: active SOS showed code
    `K1.AQRrLU8a_b8CoAij9hwAIVUw` (27 chars), `-37.81360, 144.96310 (±12 m)`, elevation about
    33 m, battery 85%, breadcrumbs 1; close and reopen kept the same code and the same trail
    (same createdAt and first point); End SOS cleared `michi.sos.active.v1` and
    `michi.sos.trail.v1`. General SOS countdown cancelled and ran; received code from a pasted
    message and from a `#sos=` link showed the Sent row first (scrollTop 0, was 372). Field
    guide card opened with the browser offline (`context.setOffline(true)`). Layouts: 360 x
    740 (light and dark), 320 x 568 (tiles one column, chips two rows, sheet 120-568, no side
    overflow), 740 x 360 (sheet 80-360, call bar 172-220, body 226-346, chips one row).
  - Limits: the cloud browser leaves the location prompt pending (state "prompt", get
    position timed out), so the active SOS was checked with a fake `navigator.geolocation`
    injected by Playwright at a fixed Melbourne point; real GPS, a real share sheet and a real
    000 call were not tested. Not tested on a real iPhone. The hosted copy has no relay for
    SOS: nothing is sent automatically, and there is no SMS/relay alert; the person shares
    the message, code or link. Breadcrumbs are kept only while the SOS screen is open in the
    tab. The field guide was written for this pass from widely taught Australian practice and
    has not been reviewed by a clinician.
- Pass 110, Safety reachable while planning and driving (24 Dec 2026):
  - Gap found: the Safety chip is hidden whenever a sheet is open (`sheetOpen`) or live
    guidance is running (`navActive`), and the map tools hide too, so SOS and the field guide
    could not be opened from a drive plan or while following a route.
  - Drive plan footer (`0798416`): a 48 px secondary button with the alert icon
    (`aria-label="Safety and SOS"`, `.safety-foot`) next to the invite / fuel buttons. It
    opens the Safety sheet; closing it returns to the drive plan.
  - Public transport plans (`3c298a7`): the footer used to be hidden in `ptMode`, which hid
    the new button too. The footer now always renders; in `ptMode` the invite and fuel
    buttons are left out and the Safety button sits at the right (`margin-left: auto`).
  - Live guidance (`0798416`): a red 48 px SOS button (`.nav-banner__sos`) on the right of
    the guidance banner. It opens the Safety sheet; closing it leaves guidance running
    (nav banner and nav bar stay, the route keeps its state), and an active SOS resumes with
    the same code when the sheet is opened again from the banner.
  - MapScreen: `openSafety(back)` and `safetyReturn` ('auto' | 'drive' | 'none') decide where
    closing the Safety sheet goes: the drive plan, the map, or (for the chip and `#sos=`
    links) the drive plan when a destination is set, else the map.
  - `readActiveSos` now removes the breadcrumb trail as well as the code when the stored SOS
    has expired; `sos.test.ts` checks that both keys are gone.
  - Live checks at 360 x 740 (light theme), with the same fixed fake position for GPS:
    - Drive plan to Geelong: footer buttons "Invite friends to this drive" x16-286 and
      "Safety and SOS" x296-344, both y672-726 inside the 360 wide sheet; the Safety button
      opened "Safety" and closing returned to the Geelong plan.
    - Guidance: banner 12-348 x 80-160; SOS button x284-332, y96-144 inside it; instruction
      text ended at x153 (131 px gap). SOS from the banner opened "Safety"; "Lost or
      off-track" started SOS `K1.AQRrLVGc_b8CoAij9hwAIVUw` (27 chars). Closing the sheet kept
      the guidance banner and bar and the stored SOS; reopening from the banner showed
      "SOS active" with the same code; ending the SOS cleared storage; End on the nav bar
      returned to the Geelong drive plan.
    - Public transport plan (PT chip on, Geelong): footer had only "Safety and SOS"
      x296-344, y672-726; sheet 266-740, body 366-660; it opened "Safety" and closing
      returned to the PT plan. PT mode was turned off again afterwards.
    - No page errors in either run. Checks on the live app: `sos`, `imports`, `release`,
      `service-worker`, `fieldGuide`: 25 pass, 0 fail on `0798416`; `sos`, `imports`,
      `release`: 16 pass on `3c298a7`. Web client checks and Hosted web app passed on
      `0798416`; `build.json` reported `3c298a7`.
  - Limits: same as pass 109 (fake position, desktop browser at phone size, not a real
    iPhone, no real 000 call or real share sheet). The guidance check used a fixed position
    at Melbourne with a route to Geelong; a moving drive was not simulated.
- Pass 111, Safety follow-up sweep (24 Dec 2026, live `622424d`):
  - Fuel-stop plan footer at 360 x 740 (Toyota 86 P98 30 L to Mildura, "Not now" on
    the fuel alert): three buttons "Invite" x16-146, "Plan the fuel stops" x156-286
    (two lines) and "Safety and SOS" x296-344, all y672-726, no text overflow. Safety
    opened and closing returned to the Mildura plan with the same three buttons.
  - Received SOS codes made for the test with the app's own encoder: a 50-hour-old
    Snake bite code showed "Snake bite · expired", the 48-hour warning, Sent, Status
    "Expired (older than 48 hours)", position, elevation 120 m, battery 40%,
    "Copy coordinates", the guide button and "Close this SOS". A 47.5-hour-old
    Medical code showed "Active for 29 min more".
  - Field guide card "Snake or funnel-web bite" has "Start Snake bite SOS" (and the
    saved state "Saved" from earlier); it started "SOS active · Snake bite" with a
    27-character code and the usual facts.
  - Bug found: Escape stopped working in the Safety sheet after a back step. The Save
    button on the card was removed when the view changed, focus fell to the page
    body, and the sheet's key handler only listens inside the sheet section. Fixed
    (`622424d`): a document-level Escape listener does cancel / back / close while the
    sheet is open; an Escape from inside the sheet is still handled once (the section
    stops propagation). Live check with focus on BODY: Escape went First aid -> Field
    guide -> Safety -> sheet closed; in the General SOS countdown Escape cancelled and
    kept the sheet open on Safety.
  - Improvement (`622424d`): the Safety home view shows "Your Snake bite SOS is still
    active. Open it." when an SOS is stored but another view was opened first. Live:
    with a Snake bite SOS (code `K1.AQFrLVRu_b8CoAij9hwAIVUw`) stored, opening a
    received `#sos=` link showed "SOS received · Medical, heat or water"; "Close this
    SOS" showed the resume button at x16-344, y290-338, and tapping it opened the
    Snake bite SOS active view with the same code. End SOS cleared storage.
  - Landscape 740 x 360: home chips one row (Safety ends x521); Geelong drive sheet
    72-360, footer buttons "Invite friends to this drive" x12-670 and "Safety and
    SOS" x680-728 at y308-352 (44 high, no overflow); guidance banner 12-728 x
    80-160 with the SOS button x664-712, y96-144 inside; Safety sheet 80-360, Call
    000 bar 172-220, body 226-346, no side overflow; closing kept guidance running
    and End returned to the drive plan. No page errors in any run.
  - Checks: `sos`, `fieldGuide`, `imports`, `release`, `service-worker`: 25 pass,
    0 fail. Web client checks and Hosted web app passed on `622424d`; `build.json`
    reports `622424d`.
  - Limits: same as pass 110 (fake fixed position, desktop browser at phone sizes, not
    a real iPhone, no real 000 call or share sheet).
- Pass 112, core flow sweep after the Safety work (24 Dec 2026, live `622424d`; no app change
  needed):
  - Home chip: Ballarat, 113 km / about 1 h 10 min, footer "Invite friends to this drive" +
    "Safety and SOS".
  - Search Geelong: 73.4 km / about 50 min. Add stop (input placeholder "Add a stop") ->
    Ballarat: 199 km / about 2 h 12 min, "STOPS IN ORDER (1) | 1 | Ballarat". Remove stop
    ("Remove stop Ballarat") -> back to 73.4 km / about 50 min and the "Stops stay in the
    order you add them." hint. Footer kept both buttons throughout.
  - Garage opens (1 car) and closes back to the map. Map layers opens ("Map layers", 4WD
    tracks and grades text) and closes. Data panel opens (fuel prices from today, timetable
    valid to 21 Mar 2027, "Check for updates", saved copy, close button) and closes.
  - Dark theme: `data-theme` becomes dark, the toggle switches to "Switch to dark mode"'s
    pair "Switch to light mode", and light restores it.
  - Tracks: a recording left from the earlier fake-GPS test was restored as paused (1 point,
    "The last recording was not finished. Tap Resume to keep going, or Finish to save it.",
    Finish disabled because a track needs 2 points - by design). "Discard recording" asked
    for confirm and cleared it. A new recording with moving fake fixes (a fix every 600 ms)
    reached Time 0:02, Distance 180 m, Points 5, "GPS fix"; Finish saved "Track 25 Dec
    2026, 04:31" (saved tracks 2); Delete asked for confirm, removed the test track (saved
    tracks 1) and the recording pill was gone after closing the sheet.
  - Offline: the "Offline - Using the map saved on this device..." notice shows and the
    chips stay; the field guide card (snake bite, 5 steps) opened offline; a Lost or
    off-track SOS made a code offline (`K1.AQRrLVYR_b8CoAij9hwAIVUw`) with position,
    elevation about 33 m and battery 85%, and ended cleanly. After going back online the
    'online' event fired and the offline notice cleared within about 1.2 s (the probe is a
    HEAD request to `app/favicon.svg`, which answers 200 on the hosted copy).
  - `#sos=` while a Geelong drive plan is open: the navigation changed the hash without a
    reload; the app opened the Safety sheet on "SOS received - Snake bite", cleared the hash
    and showed only the Safety sheet. Closing it returned to the Geelong plan with both
    footer buttons.
  - No page errors in any run (only the expected failed request while the browser was
    offline). Limits: fake geolocation, desktop browser at phone sizes.
- Pass 113, field guide and offline reload check; two fixes (25 Dec 2026, live `3f93cc6`):
  - Walked all 18 cards in 4 topics at 360x740: every card opens (5-6 steps, 1-4 "Do not"
    items); 3 cards have a "more" note; no horizontal overflow.
  - Fix: opening a card kept the sheet heading "Field guide" and showed only the topic
    under it, so the card name was not on screen. The heading is now the card title (for
    example "Snake or funnel-web bite") and the caption stays the topic ("First aid"). The
    longest title, "Suspected broken bone or dislocation", wraps to 2 lines at 360 and 3 at
    320 with no overlap with the back or close button.
  - Fix: the general preset was labelled "General SOS", so the card button read "Start
    General SOS SOS" and the shared message began "SOS - General SOS.". The label is now
    "General": the home list shows "General - Starts after a 3-second countdown", the
    countdown text stays "General SOS starts in 3...", the active view reads "SOS active -
    General", and the card button reads "Start General SOS". Tests: `sos.test.ts` asserts
    the label "General"; `fieldGuide.test.ts` asserts no SOS label ends with "SOS".
    Focused tests 25 pass; build ok.
  - Offline reload (the bush case): with the saved copy installed and the browser online,
    the browser went offline and the page was reloaded. The app loaded from the saved copy,
    showed "Offline" and the chips. The field guide opened (4 topics) and the "Snake or
    funnel-web bite" card showed 5 steps; a General SOS made and ended with no signal.
  - Bookmark toggle: "Saved" -> "Save card" removed the snake-bite bookmark, "Save card"
    added it back; the saved row shows under the topic list and "Saved cards (0)" is hidden.
  - 320x568: the card view, the SOS active view (code, 6 facts, Share / Copy / End), the
    SOS received view ("Medical, heat or water", "Active for 6 min more", Copy coordinates,
    guide button, Close this SOS) and the drive plan sheet had no horizontal overflow or
    clipped text. The Mildura footer with three buttons (Invite 112 px, "Plan the fuel
    stops" 108 px, Safety 48 px) fits inside 320 px; after "Plan the stops" it shows
    "Invite friends to this drive" (230 px) and the Safety button (48 px).
  - No page errors. Limits: fake geolocation, desktop browser at phone sizes; real iPhone
    not tested.
- Pass 114, SOS message link and moving-position check (25 Dec 2026, live `3f93cc6`; no app
  change needed):
  - Read all 18 field guide cards again: the wording matches common Australian first-aid
    and bush-safety advice; no text change needed.
  - "Copy message" on an active General SOS put this text on the clipboard (the notice
    read "Copied the SOS message."): "SOS - General. I need help. / Position: -37.81360,
    144.96310 / Time: Fri 25 Dec 2026 at 04:45 (Melbourne time). / Elevation: about 33 m. /
    Phone battery: 85%. / Koro Maps SOS code: K1.AQZrLVo7_b8CoAij9hwAIVUw / Open on a map:
    https://bhattiabdullah1959-wq.github.io/KoroMaps/app/#sos=K1.AQZrLVo7_b8CoAij9hwAIVUw /
    Please call 000 and give them my position."
  - The link points at the `/app/` folder with no query string and carries the same code.
    Opened in a fresh page (cold load, not a hash change on an open app): the app opened the
    Safety sheet on "SOS received - General", cleared the hash and showed Sent, Status
    "Active for 48 h 0 min more", Position, Elevation and Battery, with "Copy coordinates",
    "Open the Calling 000 with weak signal guide" and "Close this SOS". Closing it showed
    the map home with the chips and no notice. No page errors.
  - Active SOS with a moving fake position (a fix every 600 ms): over 8 s the position went
    from -37.81410 to -37.82110, the code changed on every fix (K1.AQRrLVpU_b8Ar… ->
    …_b7zA… -> …_b7lV…), "Breadcrumbs kept on this device" went 1 -> 8 -> 15 and the stored
    trail matched (1 -> 15 points). End SOS -> confirm removed both the stored code and the
    trail. No page errors.
  - The active SOS is saved as the code string in `michi.sos.active.v1` and the trail as
    JSON in `michi.sos.trail.v1`.
  - Limits: fake geolocation, desktop browser at phone sizes; a real share sheet, real
    iPhone and real 000 call were not tested.
- Pass 115, public transport plan, Safety button and day timetables (25 Dec 2026, live
  `3f93cc6`; no app change needed):
  - Public transport chip: "Public transport" with aria-pressed false -> "Public transport
    on" with aria-pressed true; turning it off again restored "Public transport".
  - Geelong public transport plan at 360x740: badge "Public transport planner" and "Turn
    off"; "about 1 h 47 min, arrive 06:36, Leaves now at 04:49"; the "Public transport
    steps" list had four legs (Walk 1.8 km to Southern Cross Station 04:49-05:11; Ballarat
    train 05:13 Southern Cross -> 05:26 Sunshine; Geelong train 05:33 Sunshine -> 06:25
    Geelong Station; Walk 850 m to Geelong 06:25-06:36). Caption: "Times are from the
    saved Weekday, 29 Dec 2026 timetable, not a live feed..."; the live block said "Live
    times are not connected on this relay, so this plan uses the saved timetable only."
    No horizontal overflow.
  - Footer in public transport mode: only the 48x54 "Safety and SOS" button. It opened the
    Safety sheet; closing it returned to the Geelong public transport plan.
  - "Turn off" showed the activity row (Car, Mountain bike, Road bike, Walk, Public
    transport) and the car footer ("Invite friends to this drive" + Safety and SOS).
  - Departure date field: 25/12/2026 (Fri, Christmas Day) -> Weekday, 29 Dec 2026
    timetable plus the holiday note; 26/12/2026 (Sat) -> Saturday, 2 Jan 2027 timetable,
    walking leg from Town Hall Station, no holiday note; 27/12/2026 (Sun) -> Sunday,
    27 Dec 2026 timetable, walking leg from Flinders Street Station; 28/12/2026 (Mon) ->
    Weekday timetable plus the holiday note (Boxing Day holiday); 29/12/2026 (Tue) ->
    Weekday timetable, no note.
  - No page errors. Limits: desktop browser at phone size; live PTV departures are not
    connected on the hosted copy and were not tested.
- Pass 116, SOS expiry while open and a map banner for a stored SOS (25 Dec 2026, live
  `7a71a86`):
  - Expiry while the active SOS screen is open (code made with 58 s left, fake position):
    before expiry the view showed "Lost or off-track", "Code expires ... (in 1 min)", Share
    SOS message, Copy message and the breadcrumbs line. At 63 s the alert "This SOS code has
    expired (48 hours). End it and make a new one if you still need help." appeared, the
    facts read "(expired)" and "Elapsed 48 h 0 min", Share / Copy message and the breadcrumbs
    line were hidden, the code and its copy button stayed, and End SOS -> confirm cleared
    the stored code and trail and returned to the Safety home with six presets.
  - Gap found: after a page reload, a stored active SOS was not visible on the map at all;
    the Safety chip had to be opened to find it.
  - Fix (`7a71a86`): `MapScreen` reads the stored SOS (`readActiveSos`) and shows the same
    "Your <kind> SOS is still active. Open it." button (`.sos-resume--map`) under the chips.
    It is hidden while the Safety sheet, a search or live guidance is up; the stored SOS is
    read again when the sheet closes and when the app returns to the screen. `safety.css`
    gives the map button the chips' float shadow.
  - Live check at 360x740: banner "Your Stranded or bogged SOS is still active. Open it."
    x16-344, y192-252, chips above, no overflow. Hidden while typing a search, back after
    Escape. Tapping it opened "SOS active - Stranded or bogged" with the stored code and
    facts; the banner was not in the page while the sheet was open. End SOS -> confirm ->
    close: banner gone and `michi.sos.active.v1` empty; a reload kept it gone.
  - Live check at 320x568: banner "Your Snake bite SOS is still active. Open it." x16-308,
    60 px tall, no overflow; tapping it opened "SOS active - Snake bite"; End SOS -> close
    removed the banner and kept the four chips.
  - Focused tests 25 pass; build ok. No page errors. Limits: fake geolocation, desktop
    browser at phone sizes; real iPhone not tested.
- Pass 117, live guidance and its SOS button (25 Dec 2026, live `7a71a86`; no app change
  needed):
  - Ballarat drive plan at 360x740 (fake position in Melbourne, moving 4 m every 800 ms):
    the floating Start button (.nav-start, x122-239, y200-252) started guidance. Banner
    "60 m / Turn right" with the 48x48 SOS button (aria-label "Open Safety and SOS",
    right edge 332); nav bar "113 km · about 1 h 10 min | Following your position | Voice on
    | End | © OpenStreetMap contributors". No chips, no sheet, no map resume banner, no
    Start button, no horizontal overflow.
  - SOS button -> Safety sheet on "Safety" with six presets. Closing it left guidance
    running with the same banner (40 m / Turn right) and nav bar.
  - Started "Lost or off-track" from that button (code `K1.AQRrLV6p_b8AwAij9hwAIlUw`) and
    closed the sheet: guidance kept running and the map resume banner stayed hidden while
    guidance was on.
  - Opening Safety again from the banner resumed "SOS active - Lost or off-track"; the code
    read `K1.AQRrLV6p_b7_0Aij9hwAIlUw` because the position had moved to a new fix (the code
    carries the current position). End SOS -> confirm -> close: guidance still running
    (440 m / Turn left), no map banner.
  - "End" on the nav bar ended guidance and returned to the Ballarat drive plan sheet with
    the Start button; chips and map banner were not shown with the sheet open, and
    `michi.sos.active.v1` was empty.
  - No page errors. Limits: fake geolocation, desktop browser at phone size.
- Pass 118, offline driving and guidance; one fix (25 Dec 2026, live `7470d90`):
  - Bug found: offline and in live guidance, the offline notice in the top header (z-index
    7) sat on top of the turn banner (z-index 6). The notice's text covered the banner and
    its red SOS button: a real click on `.nav-banner__sos` timed out because the notice
    paragraph "Using the map saved on this device..." took the pointer events. The same
    overlap could happen with the "Location is off" and "Locating you" notices.
  - Fix (`7470d90`, `MapScreen.tsx`): the three header notices (offline, location off,
    locating) are hidden while guidance is running. Guidance problems already show inside
    the banner (`navNotice`), so nothing is lost. The guidance bar's sub-line now says
    when the map is offline: "Following your position · Offline" (or "Offline · Waiting
    for a GPS fix…").
  - Live check at 360x740 (new build loaded online, then offline, page reloaded from the
    saved copy): the offline home showed the "Offline" notice and the chips. The Home chip
    planned Ballarat with no signal: 113 km, about 1 h 10 min, "102 km from you", Start
    shown. Start gave the banner "60 m / Turn right" at x12-348, y80-160; the header held
    only the search bar (no notice). `document.elementFromPoint` at the SOS button centre
    returned the SOS button itself; the guidance bar read "113 km · about 1 h 10 min |
    Following your position · Offline | Voice on | End". The SOS button opened the Safety
    sheet with six presets; closing it left guidance running (50 m / Turn right) with the
    SOS button still reachable. End -> the map home showed the "Offline" notice and the
    four chips again. No horizontal overflow; the screenshot showed the banner clear.
  - Live check at 320x568 while offline: banner x12-308, y80-160 (SOS button reachable),
    guidance bar sub-line "Following your position · Offline", no overflow; the SOS button
    opened the Safety sheet on "Safety".
  - Focused tests (imports, release, service-worker, sos) 20 pass; build ok. No page
    errors. Limits: fake geolocation, desktop browser at phone sizes; real iPhone not
    tested.
- Pass 119, Garage flow at 360x740 and a 320-wide form check (25 Dec 2026, live
  `7470d90`; no app change needed):
  - Garage opened on the list: "2019 Toyota 86 GTS" marked ACTIVE, "Premium 98 (98 only)
    · 9.5 L/100 km · 30 L tank · about 316 km on a full tank", buttons Edit and Remove,
    and "Add your own car". Source line: Australian Government Green Vehicle Guide
    (2004-2026) and Fuel Consumption Guide (1990-2003) (CC BY 4.0).
  - "Add your own car" opened the form. An empty submit showed "Enter a model year from
    1900 to 2100." inside the form and nothing was added. Filled as 2006 Ford Ranger XD,
    diesel, 10.5 L/100 km, 80 L tank, name "Test ute"; the form showed the diesel checkbox
    ("Premium diesel only"), a "Load or towing" field and a list of fuel brands.
  - Submitted: the list showed a second row "Test ute (2006 Ford Ranger XD) YOUR CAR" with
    "Diesel · 10.5 L/100 km (your figure) · 80 L tank · about 762 km on a full tank" and
    Edit / Use / Remove. The Toyota stayed the active car (an added car has a "Use"
    button and does not become active by itself). Stored in `michi.garage.v1` with id
    `own-my1vun8l-ph5p`.
  - With two cars in the garage, the Home chip still planned Ballarat, 113 km, about 1 h
    10 min, no fuel alert, footer "Invite friends to this drive" + "Safety and SOS".
  - Official list search "hilux" gave 30 results (for example "2026 Toyota HILUX Rugged X
    Diesel · 7.6 L/100 km"); picking one opened the add screen with "Edit details or add
    photos", "Back" and "Add to garage"; Back returned to the list without adding.
  - Removed the test car (no confirm prompt) and the list returned to the single Toyota
    row; the stored garage matched the original (carP active, same fields).
  - 320x568: the garage list and the add-your-own-car form had no horizontal overflow
    (form rows 16-155 and 165-304) and no element off screen; Cancel returned to the
    single-car list.
  - No page errors. Limits: desktop browser at phone sizes; photos and account sync were
    not tested.
- Pass 120, map header cards covering the tool column; fixes (25 Dec 2026, live `f084056`):
  - Bug found: the header cards span the full width of the top area, which sits over the
    right-hand map tool column (x292-344 at 360 wide). `elementFromPoint` at the centre of
    "Zoom out" hit the SOS resume banner, and at the centre of "Zoom out" and "Map layers"
    it hit the offline notice, so those buttons could not be tapped while a card showed.
    At 320 wide the Safety chip (second chip row) also covered the centre of "Zoom in".
  - Fix (`f8067ca`): in `safety.css`, `header.top > .notice` and `header.top > .sos-resume`
    stop 64 px short of the right edge, and the map copy of `.sos-resume--map` gets
    `width: auto` (the sheet style's `width: 100%` had kept it full width). In `app.css`
    the chip row gets `max-width: calc(100vw - 86px)` (first tried 92 px, which wrapped
    the Safety chip onto a third line at 360, fixed in `f084056`).
  - Live check at 360x740 with a stored SOS: chips in two rows (Home 16-112, Add Work
    120-241, Public transport 16-181, Safety 189-288), banner "Your Stranded or bogged
    SOS is still active. Open it." x16-280, y192-252 (two lines). All five tool buttons
    (compass, zoom in, zoom out, layers, record) had their own centre hit; all four chips
    too. With the offline notice also shown: notice x16-280, y262-403, tools still clear.
    Offline alone after ending the SOS: notice x16-280, y192-333, tools clear. No
    horizontal overflow. The screenshot showed the banner left of the tool column.
  - Live check at 320x568 with a stored SOS: chips in three rows (Home, Add Work / Public
    transport / Safety 16-116), banner x16-244, y248-308, all five tools clear and all
    chips tappable. `?state=denied` at 360: "Location is off" notice x16-280, "Open
    settings" button 141-271, all five tools clear.
  - The first `Hosted web app` run for `f8067ca` failed on the known transient "No
    artifacts named github-pages" error; a rerun deployed. Focused tests (imports,
    release, service-worker) pass; build ok. No page errors. Limits: desktop browser at
    phone sizes; real iPhone not tested.
- Pass 121, track rename, GPX export and show-on-map (25 Dec 2026, live `f084056`; no app
  change needed):
  - Saved tracks live in `michi-tracks-v1` and an unfinished recording in
    `michi-track-active-v1`. The list started with one older test track ("Track 24 Dec
    2026, 23:22 · 370 m · about 1 min · 0 m climb").
  - Recorded with a moving fake position (a fix every 600 ms, elevation 210 m): 0:03,
    220 m, Climb 0 m, Elevation 210 m, Points 6, "GPS fix", "210 m high". Finish saved
    "Track 25 Dec 2026, 05:35" with notice `Saved "Track 25 Dec 2026, 05:35".`; the list
    read "SAVED TRACKS (2)".
  - Rename: saving a name of spaces kept the old name; "Boggy Creek test walk" changed
    the row name and the stored track name.
  - Export GPX: the browser started a download named "Boggy Creek test walk.gpx" and the
    sheet notice read "Saved Boggy Creek test walk.gpx to your downloads. Open it in any
    app that reads GPX." The downloaded file could not be read back in this sandbox
    (`saveAs` path error), so the GPX content relies on `tracker.test.ts`, which checks
    the GPX 1.1 header, escaped names, `<trkpt>` with `<ele>` only when known, `<time>`
    without milliseconds and the closing tags.
  - Show on map: the button changed to "Hide on map" and stayed so after closing and
    reopening the sheet; the map home shows no label for the track (the drawn line is the
    only sign). "Hide on map" switched back to "Show on map".
  - Delete asked `Delete "Boggy Creek test walk"? This cannot be undone.` and removed
    only that track: list "SAVED TRACKS (1)" with notice `Deleted "Boggy Creek test
    walk".`, the older track untouched.
  - No page errors. Limits: fake geolocation, desktop browser at phone size; the export
    file content was not read in the browser; real iPhone not tested.
- Pass 122, invite sheet when the group relay cannot be reached (25 Dec 2026, live `c76bba0`):
  - Checked first (no change needed): Map layers: the three switches (4WD tracks and grades,
    Contour lines, Terrain shading) each flipped off and back on, the sheet had no
    horizontal overflow. Data panel: fuel "Fuel prices are from today." (snapshot about a
    day behind the pump), timetable "Timetable is valid to 21 Mar 2027.", saved copy
    "30 files, 156.1 MB". "Check for updates" showed "Checking…" (disabled), then saved a
    newer timetable and said "A newer timetable is saved. Reload Koro Maps to use it."
    with "Checked just now."; after a reload the newer message was gone and a second check
    said "You have the latest saved data." Invite: the link was 146 characters
    (`#drive=…` with the room code), "Copy link" changed to "Link copied" and the
    clipboard held the link, "Share" was shown, no copy error.
  - Gap found: on the hosted copy (no relay) the group requests `/api/group/<room>/events`
    and `/status` return 404 (one POST returned 405). The drive header showed "Group
    drive, 1 in the drive" and the Group sheet said "Can't reach the group relay … Retrying…",
    but the Invite sheet still only said "friends who open this link appear on your map".
    The host could send a link that cannot work, with no warning.
  - Fix (`c76bba0`): `InviteSheet` takes `relayDown` and, when true, shows the same amber
    warning block (`role="alert"`): "Can't reach the group relay — Friends can open this
    link and get this drive. Live positions and stop votes work only when the relay is
    back. Retrying…". `MapScreen` passes `relayDown={group.status === 'reconnecting'}`.
  - Live check at 360x740 (drive to Geelong): the warning was at [16,292,344,394], in view
    above the link box, no horizontal overflow; "Copy link" changed to "Link copied" and
    the clipboard held the 146-character link; the Group sheet from the drive header still
    showed its relay warning. At 320x568 the warning was at [16,228,304,349], in view, no
    horizontal overflow. The 360 screenshot showed the warning card between the blue note
    and "Invite link".
  - Build ok; focused tests pass (25 pass, 0 fail). No page errors.
  - Limits: the hosted copy has no relay, so the live case (relay reachable, warning
    hidden) was not tested in a browser; it depends only on `status === 'reconnecting'`.
    The sandbox's 320 screenshot came out tiled, so the 320 result rests on the measured
    boxes. Real relay group drives are unchanged and not re-tested here.
- Pass 123, phone-sideways sweep (25 Dec 2026, live `58ba401`):
  - Checked cold, no change needed: `#drive=abc` was ignored (normal map, chips, no alert,
    no error); a valid `#drive=…` invite link opened cold at 360 in the drive sheet
    "Geelong" with "You were invited to this drive.", head buttons "Start", "Group drive,
    1 in the drive", "Close drive plan", footer Invite/Safety, no notices or alerts, no
    horizontal overflow. Escape closed the Safety sheet and the drive sheet.
  - Bug found at 740x360 with a stored SOS: at 480 px tall or less the zoom buttons sit side
    by side (`grid-auto-flow: column`) in an 88 px pill from x = width - 104. Header cards
    kept 64 px clear (right edge 676), so the SOS banner [16,136,660,184] covered the Zoom
    in button [636,128,680,172]: `elementFromPoint` at its centre hit the banner. The
    offline and home notices [16,136,660,220] covered it too. Chips (one row, right 521) and
    the corner buttons (Garage 610-662, theme 672-724, y292-344, record ends 272) were clear.
  - Fix (`58ba401`): in `safety.css`,
    `@media (max-height: 480px) { header.top > .sos-resume, header.top > .notice { margin-right: 112px; } }`.
  - Live check at 740x360: banner [16,136,612,184], offline notice [16,194,612,278], home
    notice [16,136,612,220]; Zoom in [636,128,680,172]. All five tools, four chips and both
    corner buttons hit themselves; no card touches a tool; banner and notice do not
    overlap; no horizontal overflow. At 568x320: chips two rows (right 414), banner
    [16,192,440,240], offline notice [16,250,440,353], Zoom in [464,128,508,172]; all hit
    themselves. The 740x360 and 568x320 screenshots showed the banner clear of the zoom pill.
  - Portrait sanity at 360x740 after the deploy: chips two rows (right 288 < 292), banner
    [16,192,280,252], all five tools and chips hit themselves.
  - Limits: at 568x320 the offline notice bottom (353) lies below the 320 px screen, and the
    Garage box touches the Record box by 4 px at the rounded corners (centres work); both
    come from the compact landscape layout and were not changed. Desktop browser at phone
    sizes; real iPhone and real rotation not tested.
- Pass 124, Account sheet on a copy without a relay; search edge cases (25 Dec 2026, live `66f0bd3`):
  - Checked first: search with one letter ("a") showed nothing until two letters; "zzzzqqqx"
    gave "NO MATCH … Nothing called “zzzzqqqx” in this map" with the dev-map hint;
    `<b>&"'` gave "TYPE TWO LETTERS … Search needs at least two letters." ("Keep typing");
    three spaces showed nothing; a 120-letter query at 320 wide showed the no-match message
    with no sideways scroll; "Melbourne" gave 7 results; Escape closed the results and
    cleared the box.
  - Account (logged out), hosted copy: the sheet showed "Create account" / "Sign in" tabs
    with name, email and password fields, Google and Facebook buttons disabled with the
    "not set up on this relay" notes. Empty submit: "Enter your name."; bad email: "Enter a
    valid email address."; short password: "The password needs at least 8 characters."
    With all fields valid, `POST /api/auth/register` and `POST /api/auth/login` returned
    405 (GitHub Pages, HTML body) and the form showed only "Something went wrong. Try
    again." — the relay was never reachable, so a retry could not work.
  - Fix (`66f0bd3`): `AuthConfig` gets `reachable?`; `fetchAuthConfig` sets it false when the
    config call fails; non-JSON error bodies now give "Cannot reach the Koro Maps relay.
    Check the connection and try again." (instead of "Something went wrong. Try again.").
    The logged-out Account form shows an amber alert "Can't reach the account relay —
    Accounts need a Koro Maps relay. This copy cannot reach one, so creating an account or
    signing in will not work here. Everything else works without an account." when
    `config.reachable === false` and the app is online. `MapScreen` refreshes the config
    each time the Account sheet opens, so a relay that comes back clears the warning
    without a reload.
  - Live check at 360x740: the warning was [16,248,344,369], above the tabs, body no
    horizontal overflow; valid "Create account" and "Sign in" attempts showed "Cannot reach
    the Koro Maps relay. Check the connection and try again." and the button was enabled
    again. At 320x568 the warning was [16,248,304,388], above the tabs, no overflow. With
    `?state=offline`: no relay warning, the offline note "Offline. Creating an account or
    signing in needs the internet." showed and the submit button was disabled. Screenshots
    viewed at 360 (warning card between the intro text and the tabs). No page errors.
  - Build ok; focused tests 25 pass; `tests/account.test.ts` 16 pass against the local relay.
  - Limits: hosted copy has no relay, so the reachable case (no warning, sign-up works) was
    not tested in a browser here; account.test.ts covers the relay API. Real iPhone not
    tested.
- Pass 125, long destination names and the Add Work flow (25 Dec 2026, live `66f0bd3`; no app
  change needed):
  - Long destination at 320x568: search "Lonsdale" gave Lonsdale Street (road, 740 m), Point
    Lonsdale (town, 59.5 km) and Little Lonsdale Street (street, 780 m). Picking "Little
    Lonsdale Street": the drive head title was two lines [16,226,252,286], not clipped, the
    Close button [264,218,312,266] did not touch it, the Start pill sat on the map above the
    sheet, the sheet was 364 px tall with a 154 px scrolling body, no horizontal overflow.
    Screenshot viewed; the title and Close button looked right.
  - Add Work: tapping the chip cleared the search box, focused it and changed its placeholder
    to "Search for your work". Escape put the placeholder back to "Where to?", blurred the
    box and cancelled the pick: a later search for "Geelong" opened its drive plan and the
    stored places were unchanged (`work` stayed null).
  - Tapping Add Work and picking Geelong saved Work as Geelong (town) next to Home
    (Ballarat) in `michi.places.v1`, and the plan opened for Geelong. After closing, the
    chips were Home (16-112) and Work (120-212) on row 1, Public transport (16-181) on row
    2 and Safety (16-116) on row 3 at 320 wide: three rows, clear of the tool column.
    Tapping Work opened the drive plan to Geelong. Screenshot viewed.
  - There is no button in the app to remove a saved Home or Work. Work was set back to none
    in storage and after a reload the chips read Home, Add Work, Public transport, Safety
    again. (An earlier aborted test run had left Work saved; it was cleared the same way.)
  - No page errors. Limits: fake geolocation; desktop browser at phone size; real iPhone
    not tested.
- Pass 126, SOS code input, field guide saved card, Data panel at 320 (25 Dec 2026, live
  `66f0bd3`; no app change):
  - Safety sheet "Got an SOS code?": spaces only left "Open" disabled; "hello" gave "That is
    not a Koro Maps SOS code. Check the code and try again."; typing again cleared the
    error; "K1.abc" gave the same error. Pasting the whole shared message text
    ("SOS - Snake bite. I need help. Open on a map: …#sos=K1.…") opened "SOS received":
    "Snake bite · sent 1 h 0 min ago", facts Sent / Fri 25 Dec 2026 at 05:10, Status
    "Active for 47 h 0 min more", Position -36.50000, 146.20000, Elevation about 310 m,
    Battery 70%, buttons Copy coordinates, "Open the Snake or funnel-web bite…" and
    "Close this SOS". Back returned to Safety home. Screenshot viewed.
  - Observation: an SOS code has no checksum. With one character of a valid code changed
    (position 12) the sheet still opened "SOS received", with the wrong position
    -66.90870, 146.20000 and the same category, and no warning. A mistyped or damaged code
    can show a wrong place. Not changed here: the code format is shared with the iPhone
    app, so adding a checksum is a protocol change.
  - Field guide saved card: the Field guide showed "Saved cards (1)" and 5 rows (4 topics
    plus "Snake or funnel-web bite"). The card's button read "Saved" (pressed). Tapping it
    gave "Save card" (not pressed) and `michi.guide.bookmarks.v1` `[]`; back in the guide
    the Saved cards section was gone (4 rows). From First aid (6 cards) the card's button
    read "Save card"; tapping it gave "Saved" and `["snake-bite"]`; back through First aid
    the guide showed "Saved cards (1)" again. Bookmark list ended as `["snake-bite"]`.
  - Data panel at 320x568: panel [16,314,304,546] (288 wide, 232 tall), no sideways scroll;
    `overflow-y: auto`, content 428 px in a 230 px box. At the top, Close and "Check for
    updates" hit themselves; scrolled to the end (198 px) "Clear and save a new copy"
    [31,437,236,481] and "Install Koro Maps" [31,489,179,533] were inside the panel and
    hit themselves. "Close saved data" closed the panel. Screenshot viewed (scrolled).
  - No page errors. Limits: desktop browser at phone size; fake location; "Install Koro
    Maps" was not pressed; real iPhone not tested.
- Pass 127, drive plan options: back roads and the public transport time picker (25 Dec 2026,
  live `66f0bd3`; no app change):
  - Scenic / back roads (car, Geelong, 360x740): off: 73.4 km, about 50 min, "Uses 59.9 km
    of freeway."; switch on: 87.3 km, about 1 h 12 min, "No freeways on this route."; off
    again: 73.4 km, about 50 min, 59.9 km of freeway, text the same as at the start.
  - PT time picker (Public transport on, Geelong; Melbourne clock about 06:19-06:21 on
    25 Dec 2026). Default: group "Departure date and time", "Leave at" pressed, date
    25/12/2026, time 06:19, "15 minutes earlier" disabled, caption "Leaves now at 06:19.
    Times are from the saved Weekday, 29 Dec 2026 timetable, not a live feed…", about
    1 h 36 min, arrive 07:55, with the note "25 Dec 2026 is a Victorian public holiday:
    trains, trams and buses usually run a Saturday or Sunday timetable, so the weekday
    times here may not run."
  - "Arrive by": group "Arrival date and time", label ARRIVE BY, inputs 25/12/2026 07:55,
    caption "Arrives by 07:55 on Fri 25 Dec 2026. Leaves at 06:25…", about 1 h 30 min,
    arrive 07:55. At 07:50 the sheet said "No public transport route arrives by 07:50 on
    Fri 25 Dec 2026 on the saved timetable, leaving after 06:19. Try a later arrival time."
  - Calendar: "Pick a date" opened a December 2026 popup over the sheet; "Sat 26 Dec 2026"
    set the date to 26/12/2026 and replanned: "Arrives by 07:55 on Sat 26 Dec 2026. Leaves
    at 00:52. Times are from the saved Saturday, 2 Jan 2027 timetable…", about 1 h 39 min,
    arrive 02:31.
  - Typed "99/99/9999": aria-invalid and hint "Use day/month/year and 24-hour time, like
    19/12/2026 and 14:30."; typed past date "24/12/2026": aria-invalid and "Choose a date
    and time from now on."; blur restored 26/12/2026 and cleared the hint.
  - "Leave at" with 26/12/2026 07:55 showed the "Now" button and "Leaves at 07:55 on Sat
    26 Dec 2026…", about 1 h 29 min, arrive 09:24. "Now" reset to 25/12/2026 06:21,
    "Leaves now at 06:21…", about 1 h 34 min, arrive 07:55, "Now" hidden.
  - Screenshots viewed (calendar popup; sheet after Now). Turning the PT chip off gave the
    usual four chips. No page errors. (A first calendar attempt clicked the 25th because the
    test pattern matched "2026"; the rerun used the exact "Sat 26 Dec 2026" button.)
  - Limits: desktop browser at phone size; fake location; saved timetable only (no live PTV
    times on the hosted copy); real iPhone not tested.
- Pass 128, activity switch and route stops (25 Dec 2026, live `66f0bd3`; no app change):
  - Geelong drive, 360x740: Car: 73.4 km, about 50 min, "Uses 59.9 km of freeway.", 3 track
    warnings, climb 139 m. Mountain bike: 82.8 km, about 5 h 10 min ("Time assumes a 16 km/h
    average. Uses cycleways, shared paths, …"), climb 163 m, no car warnings. Walk: 82.1 km,
    about 16 h 26 min ("Time assumes a 5 km/h walking pace. Uses footpaths, …"), footer
    "Invite friends to this walk". Back to Car: 73.4 km, about 50 min, same warnings, climb
    139 m. Screenshot viewed (Walk).
  - Add stop: "Add stop" focused the search box and set placeholder "Add a stop" (label
    "Search for a stop to add"); "Ballarat" gave 5 results (Ballarat city 102 km, Ballarat
    East 100 km, …). Picking Ballarat gave "STOPS IN ORDER (1)", "1 Ballarat", remove button
    "Remove stop Ballarat", plan 199 km, about 2 h 12 min, "Uses 102 km of freeway.", updated
    warnings.
  - Duplicate stop: picking Ballarat again kept the search open with the amber notice
    "Ballarat is already stop 1."; Escape closed it and the plan was still 199 km with one
    stop. Screenshot viewed.
  - "Remove stop Ballarat": plan returned to 73.4 km, about 50 min, 59.9 km of freeway, the
    stop list went back to the hint "Stops stay in the order you add them.", climb 139 m.
    No horizontal overflow at any step. No page errors.
  - Limits: desktop browser at phone size; fake location; real iPhone not tested.
- Pass 129, long-drive fuel alert and General SOS countdown (25 Dec 2026, live `66f0bd3`; no
  app change):
  - Fuel alert: search "Mildura" gave one result (Mildura, city, 476 km). The dialog
    `role="alertdialog"` (labelled by `fuel-alert-title`) read "One tank is not enough":
    "Your 2019 Toyota 86 GTS holds 30 L and uses about 9.5 L/100 km, so a full tank goes
    about 316 km. The drive to Mildura is 542 km and uses 51.5 L of Premium Unleaded 98.
    Koro Maps found a station selling Premium Unleaded 98 on the way that is within reach
    on the fuel left, and plans one fill-up there." Buttons "Not now" [40,505,175,553] and
    "Plan the stops" [185,505,320,553], both hit themselves; dialog [20,170,340,571]; no
    sideways scroll. Screenshot viewed.
  - "Plan the stops" closed the dialog and the sheet showed 542 km, about 5 h 24 min and:
    "Premium 98 · 9.5 L/100 km · 30 L tank", "Range on a full tank 316 km", "Fuel this
    drive uses 51.5 L", "One tank is not enough — This drive uses 51.5 L of Premium
    Unleaded 98; the tank holds 30 L.", "Cheapest Premium Unleaded 98 on this route:
    209.9 c/L at Shell Ascot Vale…", a planned fill-up "Premium 98 232.9 c/L · 276 km
    along · 38 m off route", "Put in 26.2 L for $61.03", "Fuel bought on the way: $61.03.
    The car starts on a full tank." Route stops stayed empty (the fill-up is in the fuel
    block). Screenshot of the sheet before the alert was not retaken after accepting; the
    text was read from the page.
  - General SOS: button 6 "General | Starts after a 3-second countdown" (at [16,710,344,778],
    below the fold at 740 tall; the sheet scrolls). Tapping it showed the red block
    `role="alert"` "General SOS starts in 3… | Cancel", Cancel [32,654,328,706]. Cancel
    returned to the Safety home with no countdown and no stored code. Starting again: after
    the countdown the sheet read "SOS active / General" with a 27-character code
    `K1.…`, facts Started Fri 25 Dec 2026 at 06:31, Elapsed under 1 minute, Code expires
    Sun 27 Dec 2026 at 06:31 (in 48 h 0 min), Position -37.81360, 144.96310 (±10 m),
    Elevation about 33 m, Battery 85%, and "Nothing has been sent yet." The code was saved
    in `michi.sos.active.v1`. End SOS asked "End this SOS? The code stops working and the
    breadcrumbs on this device are deleted." with Keep SOS active / End SOS; ending
    cleared the stored code, returned to Safety home, and after closing there was no map
    banner. Screenshots viewed (alert, countdown, active view). No page errors.
  - Limits: desktop browser at phone size; fake location and battery; real iPhone not
    tested.
- Pass 130, guidance arrival (25 Dec 2026, live `66f0bd3`; no app change):
  - Search "Melbourne" gave 7 results (suburb 400 m, city 570 m, airport 19.4 km, water track
    41.6 km, road trail 62.8 km, East Melbourne, West Melbourne). Picking "Melbourne | City"
    gave the drive plan "Melbourne": 910 m, about 1 min, Start visible.
  - Start showed the guidance banner [12,80,348,160] "70 m to go | Arrive at your
    destination" with the SOS button, and the bar "70 m · about 1 min | Following your
    position | Voice on | End". Chips were hidden and no sheet was open.
  - Moving the fake position toward the town point (144.96317, -37.81425): at 40 m the
    banner read "40 m to go"; at the destination (within 25 m) it read "Arrived | You have
    arrived at your destination." [12,80,348,176] and the bar "Arrived | Trip complete |
    Voice on | Done". Screenshot viewed.
  - "Done" closed the guidance (no banner, no bar) and the Melbourne drive sheet was open
    again with Start and "City, Victoria · 570 m from you". No page errors.
  - Limits: fake moving geolocation in a desktop browser at phone size; real GPS and a
    real iPhone not tested.
- Pass 131, guidance off-route reroute and the voice toggle (25 Dec 2026, live `66f0bd3`; no
  app change):
  - Geelong drive started from the CBD (fake position -37.8136, 144.9631): banner
    "→ | 80 m | Turn right", bar "73.5 km · about 50 min | Following your position |
    Voice on | End".
  - Voice toggle: "Voice on" (aria-pressed false) → click → "Voice off" (pressed true) →
    click → "Voice on" (pressed false).
  - Jumped the fake position about 2.2 km west of the route (-37.8015, 144.9000). The
    off-route threshold is 45 m for 4 fixes (about 1.6 s) and the recalculation finished
    before a reading at 2 s, so the transient "You are off the route. Finding a new way…"
    notice was not captured. At 2 s: banner "↗ | 60.8 km | Bear right", bar "65.4 km ·
    about 44 min". At 4.5 s and 8.5 s: banner "↖ | 120 m | Bear left", bar "67.2 km ·
    about 45 min" — a second recalculation from the off-road point (it is not on a
    street, so the router snaps to the nearest road and may run again after the 5 s
    cooldown). Moving the position east (-37.8030, 144.9060): banner "↗ | 80 m | Bear
    right", bar "67.7 km · about 46 min".
  - End closed guidance and the Geelong drive sheet was open again. Screenshots viewed
    (60.8 km / 65.4 km; 120 m / 67.2 km with the new route line). No page errors.
  - Limits: fake moving geolocation in a desktop browser at phone size; the off-route
    notice was too brief to observe; real GPS, spoken voice and a real iPhone not tested.
- Pass 132, guide-card SOS, account appearance and password reset step (25 Dec 2026, live
  `66f0bd3`; no app change):
  - Safety → First aid → "Snake or funnel-web bite": card buttons "Start Snake bite SOS"
    and "Saved" (pressed). Start went straight to the "SOS active · Snake bite" view
    (no countdown) with Call 000, the amber "Nothing has been sent yet…" notice, Started,
    Elapsed "under 1 minute", expiry, position -37.81360, 144.96310, elevation, battery,
    the "What to do first" steps and code `K1.AQFrLXfY_b8CoAij9hwAIVUw` (27 chars,
    category Snake bite). Screenshot viewed. End SOS closed it: back to the Safety home,
    stored SOS empty, no map banner, chips Home / Add Work / Public transport / Safety.
  - Account → Appearance group (Auto / Light / Dark): Dark set the page to dark (root
    `data-theme` dark, dark background) and changed the map button to "Switch to light
    mode"; Auto gave light here (the system is light); Light gave light. Screenshot of
    the dark sheet viewed.
  - Account → Sign in → "Forgot password?": reset view with one email input and "Send
    reset code". Empty submit: "Enter a valid email address." Valid email: red "Cannot
    reach the Koro Maps relay. Check the connection and try again." (the pass 124
    fallback) and the amber "Can't reach the account relay" banner stayed. "Back to sign
    in" present. Screenshot viewed. Closing the sheet left 0 sheets and the 4 chips.
  - No page errors.
  - Limits: hosted copy has no relay, so a real reset email was not tested; desktop
    browser at phone size.
- Pass 133, map controls (zoom, rotate, locate, compass) and layer switches (25 Dec 2026, live
  `66f0bd3`; no app change):
  - Map at 360×740 light: scale "200 km", compass `map-compass` needle 0deg, no locate
    button, tools Compass / Zoom in / Zoom out / Map layers / Record a GPS track, zoom
    pill at [292,140,344,244].
  - Zoom in ×3 changed the scale 200 km → 100 km → 50 km → 20 km; zoom out ×2 gave
    50 km → 100 km.
  - Right-drag rotated the map: compass gained `map-compass--turned`, needle
    rotate(292.8deg). Left-drag panned: the "Recentre the map" button appeared. Tapping
    the compass reset to 200 km, north up (needle 0deg) and removed the recentre button.
    Screenshots of the zoomed and rotated map viewed.
  - Map layers: three switches (4WD tracks and grades, Contour lines, Terrain shading),
    all on, stored `{"tracks4wd":true,"contours":true,"hillshade":true}`. Contour lines
    off → stored contours false; after a reload the switch was still off; back on →
    stored contours true. Sheet text and legend viewed in a screenshot. Restored to all on.
  - Console 404s were only `/api/auth/config` and `/api/auth/me` (the hosted copy has no
    relay); no other failed requests, no page errors.
  - Limits: mouse drag and a desktop browser at phone size; touch gestures, real GPS and a
    real iPhone not tested.
- Pass 134, live GPS track recording (25 Dec 2026, live `66f0bd3`; no app change):
  - Before: 1 saved track ("Track 24 Dec 2026, 23:22"). Track button "Record a GPS
    track" opened "Tracks & GPS" with "● Start recording".
  - Start: sheet showed Time 0:00, Distance 0 m, Climb 0 m, Elevation 30 m, Points 1,
    GPS fix "30 m high", Pause, Finish (disabled), Discard recording; the map button
    label became "Recording a track: open tracks" and the map read "Recording · 0:00 ·
    0 m".
  - Walked the fake position north in 8 steps (about 250 m): Time 0:06, Distance 250 m,
    Points 9, Finish enabled, map "Recording · 0:06 · 250 m". Screenshot viewed.
  - Pause showed "Paused. Tap Resume to keep recording.", button Resume, map "Paused ·
    0:06 · 250 m"; Resume went back to "GPS fix"/Pause and "Recording".
  - Finish saved with the notice `Saved "Track 25 Dec 2026, 07:11".`; list "SAVED
    TRACKS (2)" with "25 Dec 2026, 07:11 · 250 m · about 1 min · 0 m climb"; stored
    list held 2 tracks and the active recording key was cleared. Screenshot viewed.
  - Delete asked `Delete "Track 25 Dec 2026, 07:11"? This cannot be undone.`; after
    confirm the list and storage were back to the one old track; sheet closed, 4 chips
    back. No page errors.
  - Limits: fake moving geolocation in a desktop browser at phone size; screen-awake
    lock, background recording on the iPhone app and a real GPS walk not tested.
- Pass 135, search edge cases and discarding a track recording (25 Dec 2026, live
  `66f0bd3`; no app change):
  - One letter "z" or "B": no results panel, the four chips stay, the letter stays in
    the box (searches start at two letters).
  - "zz": "4 RESULTS", first "Mezzinas Road | Track · Victoria | 112 km" (also Sizzling
    Spur Track, Pedrazzies Road, De Piazzas Lane). Screenshot viewed.
  - "zzzz": "NO MATCH", "Nothing called “zzzz” in this map" with the hint paragraph.
  - "!!": "TYPE TWO LETTERS", "Keep typing", "Search needs at least two letters."
  - "Ballarat": "5 RESULTS", first "Ballarat | City · Victoria | 102 km". Cancel cleared
    the box, removed the results, dropped focus and brought the chips back.
  - "Bendigo": "6 RESULTS", first "Bendigo | City · Victoria | 132 km". Escape did the
    same as Cancel.
  - Track discard: Start recording set the active recording and the button "Recording a
    track: open tracks". "Discard recording" asked "Discard this recording? It will not
    be saved."; dismiss kept recording; accept showed "Recording discarded.", button
    "● Start recording", active key cleared, saved tracks still 1. Sheet closed, chips
    back, old track intact. No page errors.
  - Limits: desktop browser at phone size; real GPS and a real iPhone not tested.
- Pass 136, Garage car edit validation and the Create account form (25 Dec 2026, live
  `66f0bd3`; no app change):
  - Garage opened from the bottom bar: "2019 Toyota 86 GTS ACTIVE", "Premium 98 (98
    only) · 9.5 L/100 km · 30 L tank · about 316 km on a full tank", buttons Edit 2019
    Toyota 86 GTS / Remove / Add your own car, "Find your car" box, the official car
    list note and the data credit. Stored `michi.garage.v1` held the one car (l100 9.5,
    tankL 30, fuel P98).
  - "Edit car" form: Year 2019, Make Toyota, Model 86, Variant GTS, Fuel type Premium
    98, Fuel use 9.5, Tank size 30.0, Name it, lowest petrol grade 98, Load or towing
    none, Hybrid checkbox, 18 fuel brand checkboxes, photo file input; buttons Cancel
    and Save changes. Screenshot viewed.
  - Fuel use set to 0 and Save changes: "Enter the fuel consumption in L/100 km, from
    0.1 to 200." Cancel closed the form and the stored garage was unchanged (9.5).
  - Account, Create account tab (Your name, Email, Password, the amber "Can't reach the
    account relay" banner): empty submit gave "Enter your name."; name + bad email +
    short password gave "Enter a valid email address." (one error at a time); a valid
    email and 8+ character password gave the red "Cannot reach the Koro Maps relay.
    Check the connection and try again." and the button returned to "Create account"
    with the inputs kept. Screenshot viewed.
  - Closing left 0 sheets and the 4 chips. No page errors. Garage and tracks unchanged.
  - Limits: hosted copy has no relay, so a real account was not created; the password
    length error was not reached (the email error came first); desktop browser at phone
    size.
- Pass 137, 320×568 and 740×360 layouts for Account, Garage and Tracks, plus the
  password length error (25 Dec 2026, live `66f0bd3`; no app change):
  - Map at 320×568: page width 320 (no side scroll). Chips in three rows: Home [16,78,
    112,126], Add Work [120,78,241,126], Public transport [16,134,181,182], Safety
    [16,190,116,238]. Map tools at x 252–304 (compass, zoom in, zoom out, layers, record);
    Garage [190,500,242,552] and theme [252,500,304,552].
  - Account at 320: sheet [0,120,320,568], scrollWidth 320, no element outside the
    screen. Sheet body is 188–554 with 815 px of scroll: the "Create account" button
    sits at 544 px and shows with Email/Password above the Google/Facebook buttons;
    the bottom holds the Google/Facebook notes, SETTINGS with the Public transport mode
    switch (off) and APPEARANCE Auto / Light / Dark with the caption. Screenshots
    viewed.
  - Create account with a valid email and password "short": "The password needs at
    least 8 characters." (with the amber relay banner).
  - Garage at 320: no overflow; Edit form: no field outside 320, Cancel [17..] and Save
    changes [165,426,304,474] above the credit when scrolled to the bottom. Screenshot
    viewed.
  - Tracks at 320: sheet [0,148,320,568], no overflow; recording state shows the six
    stats in two columns, Pause and Finish. Discard cleared the active recording and
    saved tracks stayed 1. Screenshot viewed.
  - Landscape 740×360: Account and Garage sheets [0,80,740,360], close button [684,94,
    732,142], page width 740; Garage shows the car card, Edit/Remove and Find your car.
    Screenshots viewed.
  - No page errors; closing left 0 sheets and the 4 chips.
  - Limits: desktop browser at phone sizes; real iPhone, rotation and real GPS not tested.
- Pass 138, self-hosted relay smoke test with curl (25 Dec 2026, live `66f0bd3`; no app
  change):
  - Started `PORT=8791 HOST=127.0.0.1 STATIC_DIR=client/dist node relay/server.mjs` with
    the data files in a temp folder. Health `{"ok":true,"rooms":0}`. The built app was
    served: `/` 200 2170 B with title "Koro Maps", the hashed JS asset 200,
    `/fixtures/victoria-towns.geojson` 200 185,735 B, `/manifest.webmanifest` 200,
    `/sw.js` 200. Data files accounts.json, groups.json and vapid.json were written to
    the temp folder (the repo's relay/.data was not touched).
  - Auth: `/api/auth/config` gave `{"ok":true,"local":true,"google":false,
    "facebook":false}`. `/api/auth/me` without a cookie: 401 "not signed in". Register
    with padded name and mixed-case email: 201, name "Test User", email
    "test.user@example.com", emailVerified false, cookie HttpOnly, SameSite=Lax, 30
    days. `/api/auth/me` with the cookie worked; PATCH name gave "Test Rider". A second
    register with the same email in upper case: 409 "An account with that email already
    exists. Sign in instead." Wrong password: 401 "That email and password do not match
    an account."; right password with an upper-case email: 200.
  - Account sync: GET `/api/auth/sync` gave rev 0 and null garage/places; PUT gave
    rev 1; a second PUT with rev 0 gave 409 "the account copy changed on another
    device".
  - Password reset: `forgot` gave the generic 200 message and the relay printed a
    6-digit code (15 minutes) to its output; `reset` with the code gave 200; the old
    password then gave 401, the new one 200; the old session cookie gave 401 and the
    new cookie worked.
  - Group drive: with 6+ character client ids, a host and a member opened the events
    stream and each got `state` events with the members and their positions. Status
    `joined:true, members:2`; location 200; request 200; vote gave
    `{"ok":true,"status":"accepted"}`; after both left, status `joined:false,
    members:0`. A 4-character client id gave 400 "bad client" and an unknown room gave
    404 "no such group drive".
  - Stopped the relay; temp files removed. No repo files changed by this test.
  - Limits: curl only, no browser session against the local relay (the cloud browser
    cannot reach the VM's localhost); no Google/Facebook sign-in (no keys); no PTV key;
    push notifications not tested.
- Pass 139, address, trail and street search results and their drive plans (25 Dec 2026,
  live `66f0bd3`; no app change):
  - "265 Union Street Brunswick West": 1 RESULT "265 Union Street | Address · Brunswick
    West 3055 | 5.6 km". Plan head "265 Union Street", "Address, Brunswick West 3055 ·
    5.6 km from you", activities Car / Mountain bike / Road bike / Walk / Public
    transport, "STOPS IN ORDER" with Add stop, "6.3 km about 6 min", "Uses 1.4 km of
    freeway.", Start visible. Screenshot viewed.
  - "Main Yarra Trail": 2 RESULTS ("Main Yarra Trail | Cycleway · Victoria | 1.8 km",
    "Main Yarra Trail Capital City Trail | Cycleway · Victoria | 29 km"). Plan:
    "Cycleway, Victoria · 1.8 km from you", 2.5 km, about 3 min, "No freeways on this
    route."
  - "Collins Street": 2 RESULTS ("Collins Street | Road · Melbourne | 360 m", "Little
    Collins Street | Street · Melbourne | 350 m"). Plan: "Road, Melbourne · 360 m from
    you", 480 m, about 1 min, "No freeways on this route."
  - After each close the drive plan left 0 sheets, the 4 chips and an empty search box.
    No page errors.
  - Limits: desktop browser at phone size; the address fixture only, not a live geocoder.
- Pass 140, "Add your own car" and removing a car (25 Dec 2026, live `66f0bd3`; no
  app change):
  - Before: `michi.garage.v1` held the one car (2019 Toyota 86 GTS, 9.5 L/100 km, 30 L
    tank, P98, active `carP`).
  - Garage → "Add your own car" opened "Your own car / ADD TO GARAGE": Year, Make,
    Model, Variant, Fuel type (default Unleaded 91; U91, P95, P98, DSL, LPG), Fuel use,
    Tank size, Name it, Lowest petrol grade (91/95/98), Load or towing
    (none/roof/loaded/camper/caravan); Cancel and Add to garage.
  - Empty save: "Enter a model year from 1900 to 2100." The message stayed visible
    while the fields were filled and cleared on the next save (a minor point, not
    changed).
  - 2015 Holden Commodore, Unleaded 91, 11.5 L/100 km, 70 L: saved. Rows then showed
    "2015 Holden Commodore YOUR CAR | Unleaded 91 · 11.5 L/100 km (your figure) · 70 L
    tank · about 609 km on a full tank" with Edit / Use / Remove; the Toyota stayed
    ACTIVE and `activeId` stayed `carP`; the store held 2 cars (the second with
    custom true). Screenshot viewed.
  - Remove on the Commodore row removed it at once (no confirm dialog): back to 1 car,
    Toyota still active, store matched the start.
  - Closed the sheet: 0 sheets, 4 chips, no page errors.
  - Limits: desktop browser at phone size; the custom car's fuel estimates in a drive
    plan were not run this pass; real iPhone and real GPS not tested.
- Pass 141, Public transport mode from the Account settings, a Geelong PT plan, and the
  SOS Call 000 / share controls (25 Dec 2026, live `66f0bd3`; no app change):
  - Account → SETTINGS → "Public transport mode" switch (`michi.ptmode` "0"): the
    caption reads "Plan every trip with trains, trams, buses and coaches. The plan shows
    each ride, live delays when online, and the ticket. Car and fuel parts are hidden."
    Switching it on gave aria-checked true and `michi.ptmode` "1". Screenshot viewed.
  - Map with PT on: the chip became "Public transport on" (aria-pressed true,
    `chip--on`) and the Garage button left the bottom bar (only the theme button).
    Screenshot viewed.
  - "Geelong" gave 3 results; the PT plan head "Geelong | City, Victoria · 65.0 km from
    you" with "Public transport planner / Turn off", "about 1 h 34 min / arrive 09:56",
    "Leaves now at 08:22. Times are from the saved Weekday, 29 Dec 2026 timetable, not a
    live feed. Walking legs are straight-line estimates at 4.8 km/h, not footpath
    routes.", the holiday note for 25 Dec, Leave at / Arrive by, Pick a date, 15 minutes
    earlier/later, Adult / Concession and "Saved timetable". No Start button. Screenshot
    viewed.
  - Switching the setting off restored `michi.ptmode` "0", the "Public transport" chip
    (pressed false) and the Garage button; the stored keys matched the start.
  - SOS active (from the Snake bite card): Call 000 is a link `tel:000` with
    aria-label "Call 000 for emergency help"; buttons Copy SOS code, Share SOS message,
    Copy message, Open the guide, End SOS; code 27 chars. End SOS cleared the stored
    SOS. Closed the Safety sheet: 0 sheets, 4 chips. No page errors.
  - Limits: saved timetable only (no live PTV or relay on the hosted copy); the copy and
    share actions were not clicked in headless; the Call 000 link was checked by its
    href, not dialled; desktop browser at phone size.
- Pass 142, "Find your car" official list flow and "Turn off" inside a PT plan (25 Dec 2026,
  live `66f0bd3`; no app change):
  - Find your car "Hilux": 30 matches, first "2026 Toyota HILUX Rugged X | Diesel · 7.6
    L/100 km | Add" (also SR, Rogue). Picking it opened "ADD TO GARAGE / 2026 Toyota HILUX
    Rugged X / Diesel · 7.6 L/100 km combined (official figure)" with Tank size in litres
    and the hint that the government data has no tank size, Name it, "Edit details or
    add photos", Back, Add to garage.
  - Empty tank: "Enter the tank size in litres, from 5 to 400." With 80 L it saved: row
    "2026 Toyota HILUX Rugged X | Diesel · 7.6 L/100 km · 80 L tank · about 1053 km on a
    full tank" with Edit / Use / Remove; the Toyota 86 stayed ACTIVE; the store held 2
    cars (DSL, 80 L, official). Screenshot viewed. Remove took it back to 1 car.
  - PT chip on the map: "Public transport on" (pressed true), Garage button hidden,
    `michi.ptmode` "1". Geelong PT plan: "about 1 h 32 min", "arrive 10:04".
  - "Turn off" in the plan: `michi.ptmode` "0" and the same sheet became the car plan
    for Geelong ("73.4 km | about 50 min | Uses 59.9 km of freeway."). Closing it
    restored the 4 chips ("Public transport" pressed false) and the Garage button; the
    stored garage matched the start. No page errors.
  - Limits: desktop browser at phone size; the new car's fuel plans were not run; real
    iPhone and real GPS not tested.
- Pass 143, Geelong plan details, invite sheet, saved-data panel (25 Dec 2026, live
  `66f0bd3`; no app change):
  - Geelong car plan (73.4 km, about 50 min, "Uses 59.9 km of freeway.") lower half:
    "ELEVATION ON THIS ROUTE | Climb 139 m | Descent 132 m | Steepest 8% | High point
    39 m | 2 m climbed per km. From a 250 m terrain grid; rises under 3 m are ignored."
    Scrolled to the end: "One full tank covers this drive, arriving with about 23.0 L.",
    "Cheapest Premium Unleaded 98 on this route: 205.3 c/L at Burk Kingsville. The fuel
    this drive uses would cost about $14.32 at that price.", the Service Victoria fuel
    price credit (updated 2026-12-22, about 24 hours behind the pump), Invite button and
    the red SOS button. Screenshot viewed.
  - Invite from the plan: sheet "Invite friends", "Drive to Geelong · 73.4 km", live
    group drive note, the amber "Can't reach the group relay — … Retrying…" alert, the
    invite link (146 chars, `…/KoroMaps/app/#drive=…`), "Copy link" and "Share" buttons,
    "Send a notification" section. Screenshot viewed. Closing returned to the drive
    plan.
  - Data pill: "Saved data is current." Panel: Fuel prices from today, "Timetable is
    valid to 21 Mar 2027. Checked 3 h ago.", "Check for updates", "Saved copy: 30
    files, 156.1 MB", "Clear and save a new copy", "Install Koro Maps". Screenshot
    viewed.
  - "Check for updates" changed the line to "Checked just now. A newer timetable is
    saved. Reload Koro Maps to use it." (the pill label stayed "Saved data is current."
    until the reload — a minor point, not changed). After a reload the panel read
    "Checked just now." and the message was gone.
  - Closed: 0 sheets, data panel closed, 4 chips, no page errors.
  - Limits: desktop browser at phone size; the copy and share buttons were not clicked;
    the "Clear and save a new copy" step was not run; real iPhone and real GPS not
    tested.
- Pass 144, offline reload and plan on the live app, and the drive plan in landscape
  (25 Dec 2026, live `66f0bd3`; no app change):
  - Online at 360×740 light: no notice, Data pill "Saved data is current.", 4 chips,
    "Where to?".
  - With the browser context set offline: the notice appeared — "Offline. Using the map
    saved on this device. Drives, rides, walks, the saved timetable and speed limits
    work. G…" — chips and the Data pill stayed.
  - Reloaded the page while offline: the service worker served the app (navigation ok,
    chips present, notice still shown).
  - Offline "Geelong": 6 RESULTS ("Geelong | City · Victoria | 65.0 km", "Geelong |
    Suburb · Victoria | 65.0 km", …). Plan: "Geelong | City, Victoria · 65.0 km from
    you", activities, STOPS IN ORDER, "73.4 km | about 50 min", Start enabled; the sheet
    footer said "Offline. It uses the map, trails, saved timetable, fuel prices and
    speed limits on this device. Group drives need the internet." Screenshot viewed.
  - Back online and reloaded: notice gone, Data pill and 4 chips back.
  - Landscape 740×360 car plan: sheet [0,72,740,360], header [0,72,740,128] with
    "Geelong", a blue Start button and the close button [684,74,732,122]; body
    [0,128,740,304] with 1090 px of scroll; footer Invite button [12,308,670,352] and
    the red SOS button; activities, STOPS IN ORDER and "73.4 km about 50 min" visible.
    Page width 740 (no side scroll). Screenshot viewed.
  - Closed: 0 sheets, 4 chips, no page errors.
  - Limits: `context.setOffline` in a desktop browser at phone sizes (navigator.onLine
    stayed true; the app showed the notice from failed requests); map tiles offline were
    not checked pixel by pixel; real iPhone, real rotation and real GPS not tested.
- Pass 145, Garage "Use" to switch the active car, diesel fuel plan, and the Walk
  activity caption (25 Dec 2026, live `66f0bd3`; no app change):
  - Added the 2026 Toyota HILUX Rugged X from "Find your car" (80 L): 2 rows, Toyota 86
    still ACTIVE. "Use" on the Hilux row made it ACTIVE (`activeId` its own id, Toyota
    row plain).
  - Geelong plan with the Hilux active: same "73.4 km | about 50 min"; fuel block "Diesel
    · 7.6 L/100 km · 80 L tank", "One full tank covers this drive, arriving with about
    74.4 L.", "Cheapest diesel or premium diesel on this route: 219.9 c/L at metro
    petroleum corio. The fuel this drive uses would cost about $12.27 at that price.",
    Service Victoria price credit (2026-12-22). Screenshot viewed.
  - Walk activity on the same plan: "82.1 km | about 16 h 26 min" with "Time assumes a
    5 km/h walking pace. Uses footpaths, shared paths, hiking tracks and roads, and
    leaves out motorways. Tracks and paths are preferred to main roads." and "Motorways
    are left out. Cycleways, paths, shared footpaths and tracks come from
    OpenStreetMap." Back to Car worked, plan closed.
  - Garage again: "Use" on the Toyota row made it ACTIVE (`carP`); Remove on the Hilux
    row left the one Toyota 86 GTS, active. Closed: 0 sheets, 4 chips, no page errors.
  - Limits: desktop browser at phone size; real iPhone and real GPS not tested.
- Pass 146, "Open the … guide" from SOS active, and a freshly generated invite link
  opened cold in a new tab (25 Dec 2026, live `66f0bd3`; no app change):
  - SOS active from the Snake bite card: "SOS active / Snake bite", code
    `K1.AQFrLZjI_b8CoAij9hwAIVUw` (27 chars), button "Open the Snake or funnel-web bite
    guide". Tapping it opened the guide card "Snake or funnel-web bite / First aid" with
    the back arrow (aria-label "Back"), the red Call 000 block and steps 1–5; the SOS
    code was not shown there and the stored SOS stayed. Back returned to "SOS active /
    Snake bite" with the same code. End SOS cleared the stored SOS; 0 sheets, 4 chips.
    Screenshot viewed.
  - Invite link from the Geelong plan: 146 chars
    `https://bhattiabdullah1959-wq.github.io/KoroMaps/app/#drive=Wz…p5NTAiLCIiXQ`.
  - Opened that link in a new tab (cold start): the Geelong drive plan opened — header
    "Geelong", people badge 1 ("Group drive, 1 in the room"), "City, Victoria · 65.0 km
    from you", activities, STOPS IN ORDER, "73.4 km about 50 min", "Uses 59.9 km of
    freeway.", Start present, Invite and SOS buttons; the hash stayed `#drive=…`.
    Screenshot viewed. Closing the plan cleared the hash (length 0), left 0 sheets and
    the 4 chips, no notices.
  - No page errors.
  - Limits: desktop browser at phone size; the group relay is not reachable from the
    hosted copy, so live member positions were not tested; real iPhone and real GPS not
    tested.
- Pass 147, "Load or towing" on the active car and a saved track's "Show on map" /
  "Hide on map" (25 Dec 2026, live `66f0bd3`; no app change):
  - Garage → Edit the Toyota 86 → Load or towing "Loaded 4WD or full load (+20%)" →
    Save changes. Card: "Premium 98 (98 only) · 9.5 L/100 km · with a full load about
    11.4 L/100 km · 30 L tank · about 263 km on a full tank"; store held load "loaded".
  - Geelong plan with the load: "73.4 km | about 50 min"; fuel block "Premium 98 · 9.5
    L/100 km · with a full load about 11.4 L/100 km · 30 L tank", "One full tank covers
    this drive, arriving with about 21.6 L.", "Cheapest Premium Unleaded 98 on this
    route: 205.3 c/L at Burk Kingsville. The fuel this drive uses would cost about
    $17.18 at that price." Screenshot viewed. (Checks: 9.5 × 1.2 = 11.4; 30 − 8.37 =
    21.6 L; 8.37 × 2.053 = $17.18.)
  - Restored Load or towing to "No load or towing": card back to 9.5 L/100 km and 316
    km per tank; store had no load. Garage still one car, `carP` active.
  - Tracks: the saved "Track 24 Dec 2026, 23:22" (370 m) button "Show on map" changed
    to "Hide on map"; after closing the sheet the map had 4 chips, the Data pill, the
    track button with the locate badge and no notice. Reopening Tracks still showed
    "Hide on map"; clicking it restored "Show on map". Screenshot viewed (at the 20 km
    map scale the 370 m line is too small to judge the drawn line). Tracks still 1,
    chips 4, no page errors.
  - Limits: desktop browser at phone size; the picked stop flow in the group sheet was
    not reached (its button needs the relay, which the hosted copy cannot reach); real
    iPhone and real GPS not tested.
- Pass 148, download landing page at the repo site root (25 Dec 2026, live `66f0bd3`;
  no app change):
  - Live checks with curl: `/` 200, `/app/` 200, `/KoroMaps-unsigned.ipa` 200
    (application/octet-stream), `assets/page.css` 200, `assets/favicon.svg` 200.
  - Page: title "Koro Maps for iPhone — download the unsigned IPA", description set,
    H1 "Take Victoria offline.", h2s "Download the iPhone build", "Install in three
    steps", "What's inside", "Good to know". Sections #download, #install, #inside,
    #faq all exist.
  - 360×740: docSw 360 (no side scroll), h1 [20,126,340,217] at 48 px, hero copy and
    buttons inside 20–340, no element outside the viewport; top bar shows the brand and
    "Get the IPA". 390: h1 [20,126,370,217]. 430: h1 [20,126,410,224] at 51.6 px, the
    "Planned route 11.4 km · 17 min" card below the buttons. Screenshots of 360 and 430
    viewed. (A first 360 screenshot looked clipped; a second load at 360 and 430 and the
    measurements agree the layout fits — recorded as a capture glitch.)
  - Desktop 1280×800: docSw 1280, top bar "Web app", "Download", "Install", "What's
    inside", "Good to know", "Get the IPA". Hero buttons: Download IPA
    (./KoroMaps-unsigned.ipa), Open the web app (./app/), How to install (#install).
    Build card shows "main · 66f0bd3 · Published 24 Dec 2026". Screenshot viewed.
  - Tapping Download jumped to #download (scrollY 1120, section top 16 px). The
    data-link text links were filled by page.js: build log → GitHub Actions run
    51648317429, source → the repo, iOS guide → ios/README.md, sideloading →
    ios/SIDELOADING.md. FAQ has 4 details, the first ("Why is the IPA unsigned?") open.
  - No page errors, no failed requests.
  - Limits: desktop browser at phone and laptop sizes; the IPA was not downloaded or
    installed and the GitHub links were not followed.
- Pass 149, landing page dark scheme and FAQ, and the app's first run in a fresh
  profile (25 Dec 2026, live `66f0bd3`; no app change):
  - Landing page with `prefers-color-scheme: dark` at 360: body background
    rgb(14,20,27), text rgb(238,243,248), docSw 360, yellow underline on "offline.",
    readable buttons. Screenshot viewed.
  - FAQ: 4 details; the first "Why is the IPA unsigned?" is open at load. Tapping "Is it
    on the App Store?" opened it ("No. This is a personal sideload build. Free Apple ID
    profiles last 7 days, so plan a refresh once a week with SideStore, AltStore or
    Sideloadly."), tapping again closed it. Footer: "Koro Maps | A self-hosted,
    open-data map for Victoria. | Map data © OpenStreetMap contributors (ODbL 1.0).
    Routing by Valhalla; maps by MapLibre. MIT licence. | Built by GitHub Act…".
  - Fresh browser profile (new context, empty storage) opening the app at 360: only
    `michi-freshness-v1` stored; chips "+ Add Home", "+ Add Work", "Public transport",
    "Safety"; hint "No saved places yet. Add Home and Work once and they appear here, on
    every route."; Data pill "Saved data is current."; 200 km scale; no sheets, notices
    or dialogs; theme light (no saved theme). Map tiles were still filling in.
    Screenshot viewed.
  - Data panel in the fresh profile: "Fuel prices are from today.", "Timetable is valid
    to 21 Mar 2027. Checked just now. You have the latest saved data.", "Check for
    updates", "Saved copy: 13 files, 45.9 MB" (the copy was still growing right after
    the first load; the used profile has 30 files, 156.1 MB). Screenshot viewed.
  - No page errors in either part.
  - Limits: `emulateMedia` dark and a fresh context in a desktop browser; no real
    iPhone, dark OS setting or offline clear-and-resave run.
- Pass 150, "+ Add Home" on a fresh profile and Safety / SOS in landscape 740×360
  (25 Dec 2026, live `66f0bd3`; no app change):
  - Fresh profile (new context, 360×740): chips "Add Home / Add Work / Public transport /
    Safety". Tapping "Add Home" focused the box with placeholder "Search for your
    home". "Ballarat" → city result opened the drive plan "Ballarat | City, Victoria ·
    102 km from you" and saved `michi.places.v1` home = Ballarat (town-189820294). After
    closing the plan the chip read "Home"; tapping it opened the Ballarat plan again.
    Screenshot viewed. Context closed (no change to the used profile).
  - Landscape 740×360 Safety: sheet [0,80,740,360], page width 740, heading "Safety",
    Call 000 bar, presets. General SOS showed "General SOS starts in 3… Cancel", then
    "SOS active / General" with the code `K1.AQZrLaI3_b8CoAij9hwAIVUw` (27 chars), the
    Call 000 link [16,172,724,220], the amber "Nothing has been sent yet…" notice and the
    facts list; the sheet body is scrollable (719 px in a 120 px window), no element
    past the screen. Screenshots viewed.
  - End SOS in landscape: the sheet body scrolls to the "End SOS" button (real click);
    the confirm "End this SOS? The code stops working and the breadcrumbs on this
    device are deleted." then sits in the flow — after scrolling, [16,243,724,346] with
    "Keep SOS active" [29,285,365,333] and "End SOS" [375,285,711,333], both on screen.
    Real clicks: "Keep SOS active" closed the confirm and kept the SOS; "End SOS"
    returned to the Safety home and cleared the stored SOS. Screenshot viewed. Closed:
    0 sheets, 4 chips, no page errors.
  - Limits: desktop browser at phone sizes; the confirm needs a scroll in landscape
    (the sheet body is only 120 px tall); real iPhone, real rotation and real GPS not
    tested.
- Pass 151, landing page lower sections at 360 and the app's dark theme on the map
  (25 Dec 2026, live `66f0bd3`; no app change):
  - Landing page at 360×740, full height 5186 px: no element outside the viewport, no
    horizontal scrollers, docSw 360; scrolled to the bottom (y 4447 of 4446 max), still
    no wide elements. Screenshots of "Install in three steps" (three numbered cards),
    "What's inside" (On-device routing, Turn-by-turn guidance, Offline map and packs),
    "Good to know" (first question open, three closed) and the footer viewed: Koro Maps,
    "A self-hosted, open-data map for Victoria.", the OpenStreetMap/Valhalla/MapLibre/MIT
    credits and "Built by GitHub Actions on 24 Dec 2026 from main (66f0bd3)."
  - App dark theme via the map button: `data-theme` dark, `michi.theme` "dark", chips
    rgb(22,31,41) with light text rgb(238,243,248), bottom buttons dark, the button label
    becomes "Switch to light mode", the dark map tiles draw with a dark background; the
    search results panel was rgb(22,31,41) with light text ("6 RESULTS", 360 wide).
    Screenshot viewed. Switching back restored "light", white chips and the light map;
    docSw 360 throughout, no page errors.
  - Limits: desktop browser at phone size; the landing page was measured and
    screenshotted, not read aloud or put through a screen reader; real iPhone and real
    GPS not tested.
- Pass 152, sheets in landscape 740×360: Garage edit, Account form, Tracks recording and
  Invite (25 Dec 2026, live `66f0bd3`; no app change):
  - Garage edit: the form opened; the sheet body scrolls (1132 px in 152 px). After a
    scroll the "Cancel / Save changes" row sits at [375,252,724,300] with the credit
    under it. Real click on "Cancel" closed the form; the car count stayed 1. Screenshot
    viewed.
  - Account: the form body scrolls (1023 px in 198 px, no wide content). Tapping "Create
    account" on the empty form showed "Enter your name." (the button sits mid-form, so
    the user scrolls to it, as in portrait).
  - Tracks recording: header "Tracks & GPS", stats (Time 0:00, Distance 0 m, Climb 0 m,
    Elevation –) at the top of the body (557 px in 152 px); "Pause / Finish" come into
    view when the body scrolls. A real click on "Pause" changed the text to "Paused. Tap
    Resume to keep recording." "Discard recording" showed the confirm "Discard this
    recording? It will not be saved."; accepted, the recording cleared (active null) and
    the saved track count stayed 1. Screenshots viewed.
  - Invite: the drive footer button is "Invite friends to this drive" at
    [12,308,670,352], on screen. The Invite sheet (h2 "Invite friends") body scrolls
    (520 px in 198 px, no wide content); at the top it shows "Drive to Geelong · 73.4 km",
    the blue group note, the amber "Can't reach the group relay" warning and the "Invite
    link" label; "Copy link" [16,504,365,552] and "Share" [375,504,724,552] are reached
    by scrolling the body. Close [684,94,732,142] on screen. Screenshot viewed.
  - Closed all sheets: 0 sheets, 4 chips, page width 740, no page errors.
  - Note: my first script measured raw button rects, which can sit outside a clipped
    scroll body while scrolled away; the real clicks and screenshots above confirm the
    buttons are reachable by scrolling. In landscape the short sheet bodies (about 150 px)
    need a scroll for most actions; this is layout behaviour, not a bug found.
  - Limits: desktop browser at phone size; real touch scrolling, real iPhone and real
    GPS not tested.
- Pass 153, Safety, field guide and SOS at 320×568, and odd tank values in Garage
  (25 Dec 2026, live `66f0bd3`; no app change):
  - 320×568 Safety: sheet [0,120,320,568], page width 320, body scrolls (905 px in
    248 px), no element past the sheet edge. Heading "Safety", subtitle "Emergency SOS
    and the offline field guide", red Call 000 bar, preset rows "1 Snake bite" and
    "2 Crash or injury". Screenshot viewed.
  - Field guide at 320×568: "Field guide / Stored in the app, opens with no signal",
    the Call 000 bar, "18 cards in 4 topics" and the category rows (First aid, Recovery
    and the track, Bushfire and weather, Signalling and survival). "First aid" → "6
    cards"; first card "Snake or funnel-web bite / First aid" with its intro and
    numbered steps. All views: page width 320, body scrolls, no wide elements. Three
    back taps returned to the Safety home. Screenshots viewed.
  - General SOS at 320×568: countdown "General SOS starts in 3… | Cancel", then "SOS
    active / General" with the Call 000 bar, the amber note, and the facts (Started,
    Elapsed "under 1 minute", Code expires in 48 h, Position -37.81360, 144.96310
    (±10 m)); code `K1.AQZrLalJ_b8CoAij9hwAIVUw`. Real clicks on "End SOS" → "End SOS"
    confirm ended it; closed: 0 sheets, 4 chips, no page errors. Screenshot viewed.
  - Garage odd tank values (360×740): searched "Hilux" (4 results), picked the 2026
    HILUX Rugged X Diesel. Tank "-5", "0", "1000" and "400.5" each showed "Enter the
    tank size in litres, from 5 to 400." and added no car; the error stayed visible
    while the field changed (same as the known note). Tank "5" (the minimum) added
    "2026 Toyota HILUX Rugged X Diesel", tank 5 L, and the active car stayed the
    Toyota 86. A real click on that row's "Remove" removed it again; the garage is back
    to one car (Toyota 86, active carP). The active row shows Edit and Remove; another
    car also shows Use.
  - Limits: desktop browser at phone sizes; real iPhone, real GPS and real touch not
    tested. The added test car was removed in the same browser profile.
- Pass 154, fresh-profile Add Work, track rename and guide bookmarks (25 Dec 2026, live
  `66f0bd3`; no app change):
  - Fresh profile (new browser context, 360×740): chips "Add Home / Add Work / Public
    transport / Safety", hint "No saved places yet…". "Add Work" focused the box with
    placeholder "Search for your work"; "Geelong" gave "6 RESULTS" (Geelong City 65.0 km,
    Suburb, Geelong West, East Geelong, North Geelong, South Geelong). Tapping the first
    result opened the drive plan "Geelong / City, Victoria · 65.0 km from you" (73.4 km,
    about 50 min) and saved `michi.places.v1` home=null, work=Geelong (town-36701460,
    144.35982,-38.14932). After closing, chips read "Add Home / Work / Public transport
    / Safety"; tapping "Work" reopened the Geelong plan. Screenshots viewed. Context
    closed (no change to the used profile).
  - Track rename (`michi-tracks-v1`, one track "Track 24 Dec 2026, 23:22"): Rename showed
    the name in the field. "   " + "Save name" closed the editor and kept the old name
    (empty names are ignored, as the unit test says). "  Test track  " + "Save name"
    saved "Test track" (trimmed); it stayed after closing and reopening the Tracks
    sheet. Renamed back to the original name; stored list is back to one track with the
    original name.
  - Field guide bookmarks (`michi.guide.bookmarks.v1` = ["snake-bite"]): Field guide rows
    were the 4 topics plus "Snake or funnel-web bite / First aid" under Saved. "First aid"
    showed 6 cards. "Snake or funnel-web bite" showed the button "Saved" with
    aria-pressed true. "Severe bleeding" showed "Save card" (false); a click changed it
    to "Saved" (true) and the store to ["snake-bite","bleeding"]; the Field guide view
    then showed "Saved cards (2)" with both cards. Reopening "Severe bleeding" showed
    "Saved"; a click returned it to "Save card" and the store to ["snake-bite"]; the
    Saved cards list was gone again (the section shows only in the Field guide view).
    Screenshot viewed. Closed: 0 sheets, 4 chips, bookmarks back to ["snake-bite"],
    track name restored, garage 1 car, no page errors.
  - Limits: desktop browser at phone size; real iPhone and real GPS not tested.
- Pass 155, long drive plan to Mildura with a small tank: fuel alert, "Plan the stops" and
  "Not now" (25 Dec 2026, live `66f0bd3`; no app change):
  - Search "Mildura" gave one result ("Mildura City · Victoria 476 km"). The Car plan
    opened: heading "Mildura / City, Victoria · 476 km from you", "STOPS IN ORDER / Add
    stop", 542 km, about 5 h 24 min, "Uses 118 km of freeway… No live traffic",
    elevation block (climb 1609 m, descent 1574 m, steepest 10.9%, high point 596 m),
    speed limits, scenic option, and the car block "2019 Toyota 86 GTS · Premium 98 ·
    9.5 L/100 km · 30 L tank", "Fuel stops must sell Premium 98.", "Range on a full
    tank 316 km", "Fuel this drive uses 51.5 L".
  - Fuel alert: "One tank is not enough — Your 2019 Toyota 86 GTS holds 30 L and uses
    about 9.5 L/100 km, so a full tank goes about 316 km. The drive to Mildura is 542 km
    and uses 51.5 L of Premium Unleaded 98. Koro Maps found a station selling Premium
    Unleaded 98 on the way that is within reach on the fuel left, and plans one fill-up
    there." with "Not now" and "Plan the stops" [40,505,320,553].
  - "Plan the stops" closed the alert and added one fuel stop: "1 BP Wycheproof · 432
    Broadway, Wycheproof, 3527 · Premium 98 232.9 c/L · 276 km along · 38 m off route ·
    Put in 26.2 L for $61.03", "Fuel bought on the way: $61.03. The car starts on a full
    tank.", the yellow "1" marker appeared on the map, and the footer no longer shows
    "Plan the fuel stops". The fuel source line reads "Updated 2026-12-22; about 24 hours
    behind the pump." Totals stayed 542 km, about 5 h 24 min. Screenshots viewed.
  - "Not now" closed the alert alone: the amber block stayed with "This drive uses
    51.5 L of Premium Unleaded 98; the tank holds 30 L." and the "Show the fuel stop
    plan" button, plus "Cheapest Premium Unleaded 98 on this route: 209.9 c/L at Shell
    Ascot Vale. The fuel this drive uses would cost about $108.14 at that price."; the
    footer kept "Plan the fuel stops" and Invite. Screenshot viewed.
  - Closed the plan: 0 sheets, 4 chips, garage still 1 car, no page errors.
  - Observations (not fixed): after a stop plan is accepted the amber "One tank is not
    enough" text stays above the planned stop; and the default Car route to Mildura
    carries short off-road pieces (265 m of track closed to public vehicles, 123 m of
    grade-4 track, 466 m of grade 3, 2.1 km unrated) from the routing data, which the
    sheet warns about ("Not suitable for a standard SUV", "Check before you drive it").
  - Limits: desktop browser at phone size; prices are the stored timetable copy, not a
    live pump; real iPhone and real GPS not tested.
- Pass 156, drive plan tools: "Add stop", "Scenic / back roads" and "Show the fuel stop
  plan" (25 Dec 2026, live `66f0bd3`; no app change):
  - Geelong Car plan (360×740): "73.4 km about 50 min", "Uses 59.9 km of freeway", the
    activity row Car / Mountain bike / Road bike / Walk / Public transport, "STOPS IN
    ORDER" with "Add stop". A real click on "Add stop" kept the plan open and changed
    the search box to "Add a stop". "Ballarat" gave Ballarat City, Ballarat East and
    Ballarat North; picking the city added "1 Ballarat" to "STOPS IN ORDER (1)" with a
    remove ×, a "1" marker on the map, and the route became 199 km, about 2 h 12 min,
    "Uses 102 km of freeway". A real click on the × removed the stop and the plan went
    back to 73.4 km, about 50 min. Screenshots viewed.
  - "Scenic / back roads" switch: a real click set it on (aria-checked true) and the
    route became 87.3 km, about 1 h 12 min; an extra amber warning "Includes 168 m of
    unrated track" appeared with the speed limits. A second click set it off and the
    route went back to 73.4 km, about 50 min. Screenshot viewed.
  - Mildura plan after "Not now": the amber block with "Show the fuel stop plan" was
    clicked. The prompt closed and the fuel section showed the stop "1 BP Wycheproof ·
    432 Broadway, Wycheproof, 3527 · Premium 98 232.9 c/L · 276 km along · 38 m off
    route · Put in 26.2 L for $61.03" with the "1" marker on the map; the footer went
    back to "Add stop" and "Invite friends to this drive" and no longer showed "Plan the
    fuel stops". Totals stayed 542 km, about 5 h 24 min. Screenshot viewed.
  - Closed both plans: 0 sheets, 4 chips, no page errors.
  - Limits: desktop browser at phone size; real iPhone and real GPS not tested.
- Pass 157, SOS "Got an SOS code?" paste flow and the Mountain bike / Road bike plans
  (25 Dec 2026, live `66f0bd3`; no app change):
  - Sender: a fresh browser context at Ballarat (-37.5623, 143.86056, fake position)
    started General SOS and showed the code `K1.AQZrLbMk_cLYRAiTI1ABp1Uw`. Context closed.
  - Receiver (used profile, 360×740): Safety home → "Got an SOS code?". "K1.abc" + "Open"
    showed "That is not a Koro Maps SOS code. Check the code and try again." and stayed on
    the home view. The real code + "Open" opened "SOS received / General": red Call 000
    bar, "General · sent under 1 minute ago", the amber "Share your position…" note, Sent
    Fri 25 Dec 2026 at 11:04, Status "Active for 48 h 0 min more", Position
    -37.56230, 143.86056, Elevation about 423 m, Battery 85%, a Position box with a copy
    icon and the note that the code was made on the sender's device and Koro Maps cannot
    confirm the sender is still there; "Copy coordinates" and "Close this SOS" buttons.
    Page width 360, no element past the edge, body scrolls (555 px in 436 px). Screenshot
    viewed.
  - "Open the Calling 000 with weak signal guide" opened the card "Calling 000 with weak
    signal / Signalling and survival" with the Call 000 bar, intro and numbered steps;
    back twice returned to Safety home. Screenshot viewed.
  - Bike plans on Geelong (Car first: 73.4 km, about 50 min, warnings "Not suitable for a
    standard SUV", "Includes 94 m of unrated track", "Gated track on this route 50 m"):
    "Mountain bike" → 82.8 km, 5 h 10 min, "Time assumes a 16 km/h average. Uses
    cycleways, shared paths, named tracks and trails, and leaves out motorways and
    footways where bikes are not allowed. Trails are preferred to main roads.", Average
    pace 16 km/h, Off-road 48.2 km. "Road bike" → 81.7 km, 3 h 43 min, "Time assumes a
    22 km/h average. Uses roads and sealed shared paths; rough tracks, steps and rough
    trails are left out, and so are motorways. Sealed paths are preferred to main
    roads.", Average pace 22 km/h, Off-road 34.6 km. Back to "Car": 73.4 km, about
    50 min and the same warnings. The selected chip is outlined in blue. Screenshots
    viewed.
  - Closed: 0 sheets, 4 chips, stored SOS null, bookmarks ["snake-bite"], no page errors.
  - Observation (not fixed): the Road bike block labels 34.6 km of sealed shared paths as
    "Off-road", which can read like dirt.
  - Limits: desktop browser at phone size; the sender and receiver were two contexts in
    the same browser (no real phone-to-phone sharing); the code made on a device was
    decoded locally, no relay used; real iPhone and real GPS not tested.
- Pass 158, offline field guide brought up to date (25 Dec 2026, app change):
  - Checked all 18 cards in `client/src/data/fieldGuide.ts` against sources read on
    25 Dec 2026: ANZCOR/ARC first aid guidelines (9.1.1 bleeding incl. July 2025 note,
    9.1.4 head injury approved Oct 2025, 9.3.3 hypothermia, 9.3.4 heat illness approved
    2020 with cold-water immersion, 9.4.1 snake bite, 9.4.2 spider bite, 9.4.8 pressure
    immobilisation), healthdirect snake bites page, CFA/AFDRS fire danger ratings
    (Moderate, High, Extreme, Catastrophic), Australian Government triplezero.gov.au and
    infrastructure.gov.au advice on 000/112, Apple Emergency SOS via Satellite
    availability, and Telstra/Google pages for Pixel Satellite SOS (Pixel 9 and newer,
    not 9a). Changed cards:
  - Snake or funnel-web bite: bandage width 10–15 cm, second bandage from fingers/toes
    up the limb, sling for an arm, keep limb level, leave bandage and splint on until a
    doctor or paramedic removes them, start CPR if they collapse and are not breathing
    normally (venom does not pass to the rescuer).
  - Severe bleeding: add a second pad and press harder; check the pad is over the
    bleeding point; tourniquet only for life-threatening limb bleeding that pressure
    does not stop, if trained and one is available, about 5 cm above the wound, not
    covered, note the time, do not loosen or remove it.
  - Head knock or concussion: removed "wake them every 2 hours" (old advice); now stay
    with them and check often for 24 hours, let them sleep but make sure they can be
    woken normally. Added drowsiness, poor balance, blurred or double vision and neck
    pain to the 000 red flags. Replaced "no painkillers until a doctor checks" with: no
    aspirin or ibuprofen for 48 hours, no sleeping tablets or strong painkillers,
    paracetamol is OK for a headache. Any head knock needs a doctor or hospital check
    before return to sport, work or driving.
  - Heatstroke: call 000 early; cold water up to the neck for 15 minutes first (lukewarm
    bath for a child 5 or under); ice packs at groin, armpits, cheeks, palms and soles
    (was neck, armpits, groin); cool water or a sports drink in sips only if fully
    awake. SOS category 5 "first" text now says cool water.
  - Hypothermia: lie flat, add a raincoat or plastic sheet over the blankets, active
    warming with heat packs or body contact on chest and armpits, sugary food or drink
    only if fully awake, no alcohol, caffeine or tobacco.
  - Bushfire danger signs: check CFA or the VicEmergency app; Extreme = rethink travel
    and leave early in the day if a fire starts, Catastrophic = do not be in
    bushfire-prone country at all (was "do not travel" on either day).
  - Flash flood: never drive, ride or walk through floodwater; as little as 15 cm of
    water can move a car (was a moving-water speed/knee-depth rule and 30 cm).
  - Calling 000 with weak signal: 112 works on any mobile phone, is the same service as
    000, needs no SIM or passcode but needs coverage; another carrier's towers can take
    the call only if at least one network covers the area; send the SOS text to a friend
    or family member because you cannot text 000; added Google Pixel 9 or newer (not
    9a) satellite SOS beside iPhone 14 or newer; do not count on a phone company
    satellite text service to reach 000.
  - Cards reviewed and left unchanged: suspected broken bone, bogged 4WD, winching, bike
    chain, tubeless plug, compass and contours, caught by fire, phone battery, whistle
    and mirror, stay put or walk out. README notes the December 2026 check and the Pixel
    satellite SOS.
  - Checks: `node --test tests/fieldGuide.test.ts tests/sos.test.ts` 18 pass; `npm run
    build` ok. Pushed `6beac21`; "Hosted web app" and "Web client checks" success; live
    build.json sha 6beac21.
  - Live check (fresh 360×740 profile on the deployed app): opened the 8 changed cards;
    new text shown, step/don't counts right, no element past the right edge, card body
    scrolls. Viewed screenshots of Snake or funnel-web bite, Head knock or concussion and
    Calling 000 with weak signal. Not tested: real phone, real 000/112 call, real
    satellite SOS.
- Pass 159, the other 10 offline field guide cards checked and updated (25 Dec 2026,
  app change):
  - Sources read on 25 Dec 2026: ANZCOR 9.1.1/9.1.4 (as before), St John Ambulance
    Australia fracture/dislocation fact sheet, healthdirect and Better Health Channel
    limb injury and fracture pages, CFA "Sheltering in a house", "Sheltering in a car"
    and last resort/open-ground pages, ACCC Product Safety motor vehicle recovery straps
    guide (June 2024), NT PFES "Operate and recover 4WD vehicles" guide, Australian
    map-reading guides (Mapworld, John Evans navigation notes, Orienteering ACT,
    trailhiking.com.au), Bushwalking Manual "Lost?", Bushwalking Victoria and Victoria
    Police trip intentions form.
  - Compass and contours without signal (was wrong): the card said a V pointing uphill
    is a spur and a V pointing downhill is a gully. It now says a V or U pointing
    uphill is a gully or valley, where water runs, and a V pointing downhill is a spur
    (a ridge); added that contour height numbers read uphill.
  - Caught by fire: shelter in place (now follows CFA): a room on the ground floor with
    a view outside and two ways out (two doors, or a door and a window), close curtains
    or blinds, pure wool/heavy cotton/denim clothing and leather boots (no synthetics),
    dry woollen blanket, turn off air conditioners and evaporative coolers, drink
    water, check roof space for embers, put out small fires; if the building catches
    fire keep low and leave for burnt ground; do not shelter in a bathroom, basement or
    single-exit bedroom; a water tank is not safe; car advice (park clear of trees and
    cars, hazard lights, below window line, dry wool blanket, not wet) moved to `more`.
  - Bogged or stuck 4WD: tyre pressure not below the tyre maker's limit, dig out first
    if the body rests on the ground, push boards hard against the tyres, use low
    range; no tow ball, tie-down point, tow hook or bull bar (rated points only); keep
    everyone 1.5 times the strap length from a snatch pull.
  - Winching safely: one person in charge with agreed hand signals; same banned
    attachment points; side-pull and snatch block wording clarified. 1.5 times the rope
    length confirmed by the NT PFES guide and the ACCC 1.5 times strap rule.
  - Suspected broken bone or dislocation: check circulation every 15 minutes (St John);
    added "if you are not sure if it is a break, a sprain or a dislocation, treat it as
    a break and get it checked".
  - Signal with a whistle and a mirror: short pause between the three signals, stop and
    listen for a reply; added a small smoky fire with green leaves when safe and not a
    Total Fire Ban day (Bushwalking Manual).
  - Broken or dropped bike chain: straighten a bent hanger once; ride in one gear or
    walk out if it feels weak. Tubeless tyre plug: valve at the top so sealant does not
    spray; plug threaded through the eye of the tool. Shop-level wording only.
  - Reviewed and left unchanged: Make the phone battery last, Stay put or walk out
    (consistent with Victoria Police and Bushwalking Victoria advice).
  - Tests: added checks for the contour rule and the two-ways-out shelter step;
    `node --test tests/fieldGuide.test.ts tests/sos.test.ts` 18 pass; `npm run build`
    ok. Pushed `e267633`; "Hosted web app" and "Web client checks" success; live
    build.json sha e267633.
  - Live check (fresh 360×740 profile): opened the 8 changed cards; new text shown, no
    element past the right edge, card body scrolls. Viewed screenshots of Compass and
    contours without signal and Caught by fire: shelter in place. Not tested: real
    phone, real fire, real winch or 4WD recovery, real bike repair.
- Pass 160, hot-weather SOS live and GPX export (25 Dec 2026, live `e267633`; no app
  change):
  - Hot-weather SOS (used profile, 360×740): Safety → "5 Medical, heat or water" ran
    the countdown and opened "SOS active / Medical, heat or water" with the red Call
    000 bar, position -37.81360, 144.96310 (±10 m), elevation about 33 m, battery 85%
    and code expiry in 48 h. "What to do first" showed the pass-158 wording "Give cool
    water in small sips only if they are fully awake." Body scrolls (874 px in 436 px),
    width 360, no element past the edge. Viewed screenshot.
  - "Open the Heatstroke or heat exhaustion guide" opened the updated card (call 000
    early, cold water up to the neck for 15 minutes, lukewarm bath for a child 5 or
    under, ice packs at groin/armpits/cheeks/palms/soles); back returned to the active
    view. Viewed screenshot.
  - "End SOS" showed "Keep SOS active" and "End SOS"; the confirm click returned to the
    Safety home view and `michi.sos.active.v1` was null.
  - Tracks and GPX: the GPS track button opened "Tracks & GPS" with "SAVED TRACKS (1)",
    "Track 24 Dec 2026, 23:22", "24 Dec 2026, 23:22 · 370 m · about 1 min · 0 m climb"
    and Show on map / Export GPX / Rename / Delete. Scroll (489 px in 418 px), width
    360, no element past the edge.
  - "Export GPX" fired a download named "Track 24 Dec 2026, 23-22.gpx" and showed
    "Saved Track 24 Dec 2026, 23-22.gpx to your downloads. Open it in any app that
    reads GPX." Viewed screenshot. The cloud browser would not give the downloaded
    bytes (missing path, then an empty stream), so the GPX was read from the blob the
    app makes: 588 bytes, `application/gpx+xml`, GPX 1.1, creator "Koro Maps", right
    xmlns, metadata name and time 2026-12-24T12:22:48Z, 3 trkpt (first -37.816500,
    144.969000) with UTC times, no `<ele>` (the fake position has no altitude, and the
    caption says elevation only when the phone reports it), closed tags. The existing
    `client/tests/tracker.test.ts` also covers GPX text and file names.
  - Closed: 0 sheets, 4 chips, stored SOS null, track storage unchanged (294 chars), no
    page errors.
  - Limits: desktop browser at phone size with a fake position; a real download was
    started but its bytes were read from the blob, not the saved file; nothing tested on
    a real phone.
- Pass 161, Road bike "Off-road" label fixed (25 Dec 2026, app change):
  - The bike/walk stats block labelled the off-road distance "Off-road" for every
    profile. On Road bike that figure is sealed shared paths (rough tracks and steps
    are already left out), so it read like dirt. `DriveSheet.tsx` now shows
    "Sealed paths" for Road bike; Mountain bike and Walk keep "Off-road".
  - Build ok. Pushed `41e977f`; "Hosted web app" and "Web client checks" success; live
    build.json sha 41e977f.
  - Live check (fresh 360×740 profile, Geelong plan): Road bike 81.7 km, about 3 h
    43 min, "Average pace 22 km/h", "Sealed paths 34.6 km", caption "Motorways are
    left out. Rough tracks, steps and rough trails are left out too."; the label is one
    line and inside its cell (right edge 318 of 330). Mountain bike 82.8 km, 5 h
    10 min, "Off-road 48.2 km"; Walk 82.1 km, 16 h 26 min, "Off-road 44.7 km"; back to
    Car then Road bike again gave the same result; closed with 0 sheets, stored SOS
    null, no page errors. Viewed screenshot of the Road bike block.
  - Limits: desktop browser at phone size with a fake position; not viewed on a real
    phone.
- Pass 162, map layers sheet and map controls (25 Dec 2026, live `41e977f`; no app change):
  - Map layers (used profile, 360×740): the layers button opened "Map layers / Tracks,
    contours and terrain from open data. Saved on this device for offline use." with
    three switches, all on: "4WD tracks and grades" (fire trails and unsealed roads by
    grade 1–5, from zoom 10; dashes, amber dots, dashed grey, gate dots), "Contour
    lines" (a line every 100 m, thicker index lines every 500 m) and "Terrain shading"
    (from a 250 m grid, lit from the north-west). Legend showed Grade 1–5, Unrated
    track, 4WD only (dashed overlay), Seasonal closure, Closed to public vehicles and
    the gate colours. Body scrolls (789 px in 373 px), width 360, no element past the
    edge. Viewed screenshot.
  - Toggling "Contour lines" and "4WD tracks and grades" off updated aria-checked and
    `michi-layers-v1` (contours:false, tracks4wd:false, hillshade:true); after closing
    and reopening the sheet both stayed off. Toggling both back on restored
    {"tracks4wd":true,"contours":true,"hillshade":true}. No page errors.
  - Contour effect seen (fresh profile): zoomed to 5 km over forested hills near
    Melbourne, the map drew contour lines with Contour lines on; turning it off removed
    them; turning it back on restored them. Viewed both screenshots.
  - Map controls: start scale 200 km; "Zoom in" ×2 → 50 km; "Zoom out" ×3 → 500 km;
    compass ("north up and the whole Victoria view") → 200 km. The whole-Victoria view
    paints the state as a band in the middle of the screen on the blank background
    (Victoria-only basemap), expected. Dragging the map made "Recentre the map" appear;
    clicking it hid the button again and returned the scale to 200 km (the button only
    appears after a drag, not after zooming — by design, `panned` is set on dragstart).
    No map tool was past the screen edge. Viewed screenshots.
  - Closed: 0 sheets, layers all true, stored SOS null, chips normal, theme light.
  - Limits: desktop browser at phone size with a fake position; mouse drag used instead
    of touch; no real phone.
- Pass 163, invite link end to end and live guidance (25 Dec 2026, live `41e977f`; no
  app change):
  - Invite sheet (used profile, Geelong plan 73.4 km, about 50 min): "Invite friends to
    this drive" opened "Invite friends". Body: "Drive to Geelong · 73.4 km", the live
    group drive note, "Can't reach the group relay" with "Friends can open this link
    and get this drive. Live positions and stop votes work only when the relay is
    back. Retrying…", "Invite link" (146-character link ending `#drive=WzMsIkdlZWxvbmci…`)
    and the caption that anyone who opens it gets the drive. Scroll 622 px in 538 px,
    width 360, no element past the edge. "Copy link" changed to "Link copied" with no
    error. Closing returned to the Drive plan sheet.
  - Start: the floating "Start" button above the plan (the sheet-head Start is hidden
    on tall screens) opened Live guidance: banner "← 1.6 km Turn left" (rect 12–348 ×
    80–160), controls "73.0 km · about 49 min / Following your position / Voice on /
    End" (rect 0–360 × 586–740), "Voice on" enabled, no overflow. After 3 s the same
    readout (the fake position does not move). Viewed screenshot.
  - The red safety button in the banner opened the Safety sheet while guidance stayed
    active; closing Safety returned to guidance. "End" returned to the Geelong drive
    plan (73.4 km, about 50 min) with Start again. Closed plan: 0 sheets, chips Home /
    Add Work / Public transport / Safety, stored SOS null, theme light, bookmarks
    ["snake-bite"], no page errors.
  - Invite link in a fresh profile (no saved places, 360×740): opening the copied link
    loaded the app and opened the "Geelong" plan with "You were invited to this drive.",
    "City, Victoria · 65.0 km from you", activity chips (Car selected), STOPS IN ORDER +
    Add stop, summary 73.4 km about 50 min, elevation Climb 139 m / Descent 132 m /
    Steepest 8% / High point 39 m; scroll width 360, nothing past the edge. The hash
    stayed `#drive=…` while the invited drive was open (a reload reopens the same
    drive), and closing the plan cleared the hash (closePlan drops it so a later reload
    starts fresh); 0 sheets, stored SOS null. Viewed screenshot.
  - Limits: desktop browser at phone size with a fake position; the hosted copy has no
    relay, so live group positions and stop votes were not tested; no real phone.
- Pass 164, public transport time picker on the Geelong plan (25 Dec 2026, live
  `41e977f`; no app change):
  - Plan with the "Public transport" activity (global PT mode stays off): "about 1 h
    28 min arrive 15:16", picker group "Departure date and time", 25/12/2026, 13:48,
    "Leave at" pressed, no "Now" button while leaving now. Itinerary: walk 250 m to
    Town Hall Station, Sunbury train to Footscray, Geelong train to Geelong Station,
    walk 850 m; Walking 1.1 km, On board 76.3 km. Note shown: "25 Dec 2026 is a
    Victorian public holiday: trains, trams and buses usually run a Saturday or Sunday
    timetable, so the weekday times here may not run." No overflow.
  - "15 minutes later": 13:46 → 14:01, "Now" button appeared, replanned to arrive
    15:36. Typing 14:16 in "Departure time" replanned to arrive 15:44.
  - "Arrive by" with no chosen time: seeded 15:20 (= now 13:50 + 90 min rounded up to
    5), group became "Arrival date and time", label "ARRIVE BY", no "Now" button.
    Result: "about 1 h 26 min arrive 15:16", caption "Arrives by 15:20 on Fri 25 Dec
    2026. Leaves at 13:50. …", same four legs. Replan took about 1.3 s in a second run;
    while it runs the sheet shows the loading fallback with the picker and "Working out
    the route…". Viewed screenshot.
  - Typing 25:99 in "Arrival time": aria-invalid true and hint "Use day/month/year and
    24-hour time, like 19/12/2026 and 14:30."; on blur the value returned to 14:16.
  - Arrive by 14:04 (15 min after now, shorter than the trip): "No public transport
    route — arrives by 14:04 on Fri 25 Dec 2026 on the saved timetable, leaving after
    13:49. Try a later arrival time." shown in the plan sheet with the picker kept.
  - Switched back to "Leave at": the future time 14:04 became the departure, plan
    returned "about 1 h 32 min arrive 15:36". "Now" cleared the chosen time: picker
    13:50, "about 1 h 26 min arrive 15:16", "Now" hidden again.
  - Calendar ("Pick a date"): dialog December 2026, today and selected "Fri 25 Dec
    2026", 24 past days disabled, next days enabled; "Next month" → January 2027 (no
    selected day); "Previous month" back; picked "Sat 26 Dec 2026" → dialog closed,
    focus back on "Pick a date", picker 26/12/2026 14:16, plan "about 1 h 28 min arrive
    15:44" with note "Leaves at 14:16 on Sat 26 Dec 2026. Times are from the saved
    Saturday, 2 Jan 2027 timetable, not a live feed. …". Viewed screenshot.
  - Closed the plan with "Close drive plan": 0 sheets, chips Home / Add Work / Public
    transport / Safety, stored SOS null, theme light, no page errors.
  - Limits: desktop browser at phone size with a fake position; saved timetable only
    (hosted copy has no live PTV feed); no real phone.
- Pass 165, garage end to end in a fresh profile, 360×740 (25 Dec 2026, live
  `41e977f`; no app change):
  - Geelong car plan, "Your car" block with no car: "No car in your garage yet." and
    "Add your car". The button opened the Garage sheet: "Find your car", caption that
    the list covers 1990–2026 petrol, diesel, hybrid and LPG cars, "Type at least two
    letters to search 22,732 cars", "Add your own car", source line ends "Your garage is
    saved in this browser only." No overflow.
  - "zzzz": "No car called “zzzz” in the 1990–2026 list." with "Add your own car".
    "Corolla": 30 rows, first "2025 Toyota Corolla Cross 2.0L Hybrid 2WD — Unleaded 91
    · 4.2 L/100 km", note "Showing the 30 closest matches. Add a year or trim to narrow
    it down." Picked row: "ADD TO GARAGE", "Unleaded 91 · 4.2 L/100 km combined (official
    figure)", tank field with the note that government data does not list tank size,
    name field, "Edit details or add photos", Back / Add to garage.
  - "Add to garage" with empty tank and with 3 L: "Enter the tank size in litres, from
    5 to 400." With 50 L and name "Daily": row "Daily (2025 Toyota Corolla Cross 2.0L
    Hybrid 2WD) ACTIVE — Unleaded 91 · 4.2 L/100 km · 50 L tank · about 1190 km on a
    full tank", Edit / Remove. Stored garage: one car, activeId set, year 2025, Toyota
    Corolla Cross, 2.0L Hybrid 2WD, U91, l100 4.2, tankL 50, nickname Daily. Viewed
    screenshot.
  - Plan "Your car" block with the car: "Range on a full tank 1190 km", "Fuel this
    drive uses 3.1 L", "One full tank covers this drive, arriving with about 46.9 L.",
    "Cheapest unleaded petrol (91, E10, 95 or 98) on this route: 182.3 c/L at Burk
    Kingsville. The fuel this drive uses would cost about $5.62 at that price. Fuel
    prices: © State of Victoria … Updated 2026-12-22; about 24 hours behind the pump."
    No overflow. Viewed screenshot.
  - Edit: form showed Year 2025, Make Toyota, Model Corolla Cross, Variant 2.0L Hybrid
    2WD, Fuel type U91, Fuel use 4.2, Tank 50.0, Name Daily, grade 91, no load. Fuel
    use 999: "Enter the fuel consumption in L/100 km, from 0.1 to 200." Fuel use 7.5
    and tank 45: "Unleaded 91 · 7.5 L/100 km (your figure) · 45 L tank · about 600 km on
    a full tank".
  - Remove: row gone, stored garage has 0 cars and activeId null, plan block back to
    "No car in your garage yet." Closed plan with "Close drive plan": 0 sheets, chips
    Add Home / Add Work / Public transport / Safety, stored SOS null, no page errors.
  - Not checked: the "Fuel stops" list (a full tank covered this 73.4 km drive), car
    photos, the "Add your own car" form, account sync (no relay on the hosted copy).
    Limits: desktop browser at phone size, fresh profile only; no real phone.
- Pass 166, GPS track recording in a fresh profile with a simulated walk (25 Dec 2026,
  360×740):
  - On live `41e977f`: the FAB "Record a GPS track" opened "Tracks & GPS" ("● Start
    recording", caption, "Saved tracks (0)", empty note, source note). Start: "Time 0:00
    / Distance 0 m / Climb 0 m / Elevation 45 m / Points 1 / GPS fix / 45 m high",
    Pause, Finish disabled, Discard recording. After 6 s of moving: 0:06, 180 m, 10
    points. Pause: "Paused. Tap Resume to keep recording.", "Resume", label "Paused";
    after 2.3 s still 0:06, 10 points. Resume: 15 points, 290 m, **Time 0:13** — the
    2.3 s pause was counted as track time. This was a bug (the track clock ran from the
    first to the last point and ignored the pause).
  - Finish: "Saved "Track 25 Dec 2026, 14:03"." and the list row "25 Dec 2026, 14:03 ·
    290 m · about 1 min · 0 m climb" with Show on map / Export GPX / Rename / Delete.
    Show on map → Hide on map (sheet stays open). Rename: field max 80, "Yarra walk"
    saved. Reload while recording: FAB "Recording a track: open tracks", sheet restored
    paused with "The last recording was not finished. Tap Resume to keep going, or
    Finish to save it." Finish saved a second track (80 m). Delete with confirm
    accepted: "Deleted "Track 25 Dec 2026, 14:03".". Discard: confirm cancelled →
    still recording; accepted → "Recording discarded.", stored active null. No page
    errors, no overflow.
  - Fix (`08bf7ee`, live): `SavedTrack` keeps `pausedMs`, `pausedAt` and `resumedAt`.
    `pauseTrack` stops the clock, `resumeTrack` adds the pause and continues from the
    resume, `finishTrack` closes a pause still on hold; `trackStats` takes `pausedMs`
    off the span and never goes below zero. A recording restored after a reload stays
    paused at its last point, so a closed tab adds no time. README note updated; new
    test "paused time is left out of the track time" (tracker tests 8 pass; build ok).
  - On live `08bf7ee`: walked 5 s → 0:04, 7 points. Pause → 0:05, frozen through 4.5 s
    paused. Resume → 0:05 at once (no drop, no jump), then 0:04+... → 0:09 after 4 s
    more walking with `pausedMs` 5316. Finish: stored track `pausedMs` 5316 and
    endedAt − first point − pausedMs = 9 s. Viewed the paused screenshot.
  - Reload while recording on `08bf7ee`: FAB "Recording a track: open tracks", restored
    paused at 0:03 (the ~7 s tab-closed gap not counted), Resume → 0:03 at once, stored
    `pausedMs` grew to 7116 when resumed. Discarded the test recording; stored tracks 1
    (the finished one from this profile), active null, 0 sheets, stored SOS null.
  - Not checked: real GPS drift and accuracy changes, elevation changes (the simulated
    altitude was constant, so climb stayed 0 m), the wake lock, GPX export (pass 160),
    a real phone.
- Pass 167, account sheet in a fresh profile, 360×740 (25 Dec 2026, live `08bf7ee`;
  no app change):
  - Guest Account sheet: "Create account" / "Sign in" tabs (Create account first),
    "Your name / Email / Password" fields, "An account keeps your garage, Home and
    Work, and your name in group drives on every device where you sign in. Koro Maps
    works without one.", warning box "Can't reach the account relay — Accounts need a
    Koro Maps relay. This copy cannot reach one, so creating an account or signing in
    will not work here. Everything else works without an account.", Google and
    Facebook buttons disabled, "Public transport mode" switch off, Appearance Auto
    pressed with caption "Auto follows this device, which is set to light right now."
    Scroll 1145 px in 538 px, nothing past the edge.
  - Appearance: Dark → `data-theme` dark, stored `michi.theme` dark, caption "Dark mode:
    night map and dark cards.", pressed Dark; the sheet and map turned dark and the
    Google/Facebook notes read "… sign-in is not set up on this relay. Its owner adds
    GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET there to turn it on." Light → light,
    stored light, "Light mode: the daylight map and light cards." Auto → stored auto,
    auto caption again. Viewed dark screenshot.
  - Public transport mode switch: on → `aria-checked` true, stored `michi.ptmode` 1;
    closed the sheet: chip "Public transport on" pressed. Off → false, stored 0, chip
    "Public transport" again.
  - Sign in with an empty form: "Enter a valid email address." Bad email: same. Valid
    email and no password: "Enter your password." Forgot password: form becomes
    "Enter the email address of your account. Koro Maps sends it a 6-digit code so you
    can choose a new password." with "Send reset code"; the email carried over, so the
    send tried the relay and showed "Cannot reach the Koro Maps relay. Check the
    connection and try again." (no relay on the hosted copy). Back returned to the
    tabs.
  - Create account: empty → "Enter your name."; name Alex and password empty → "The
    password needs at least 8 characters."; password abc → same; password abcd1234 →
    "Cannot reach the Koro Maps relay. Check the connection and try again." Viewed
    screenshot of the form with the error.
  - Closed the sheet: 0 sheets, chips Add Home / Add Work / Public transport / Safety,
    theme light with stored pref auto, PT mode 0, stored SOS null, no page errors.
  - Not checked: a successful sign-up, sign-in, email verification or password reset
    (needs a relay and a mailbox); the signed-in account view; Google and Facebook
    sign-in. Limits: desktop browser at phone size; no real phone.
- Pass 168, fuel stop planning on a long drive with the shared profile's car
  (25 Dec 2026, live `08bf7ee`; no app change). The page reloaded once by itself
  right after load (service worker update) and settled; no page errors after that.
  - Geelong → Mildura, 542 km, about 5 h 24 min. "Your car": 2019 Toyota 86 GTS,
    Premium 98 · 9.5 L/100 km · 30 L tank, "Fuel stops must sell Premium 98.",
    "Range on a full tank 316 km", "Fuel this drive uses 51.5 L", "One tank is not
    enough — This drive uses 51.5 L of Premium Unleaded 98; the tank holds 30 L." and
    the button "Show the fuel stop plan". "Cheapest Premium Unleaded 98 on this route:
    209.9 c/L at Shell Ascot Vale. The fuel this drive uses would cost about $108.14
    at that price." Fuel prices dated 2026-12-22.
  - The fuel alert opened by itself: "One tank is not enough — Your 2019 Toyota 86 GTS
    holds 30 L and uses about 9.5 L/100 km, so a full tank goes about 316 km. The
    drive to Mildura is 542 km and uses 51.5 L of Premium Unleaded 98. Koro Maps found
    a station selling Premium Unleaded 98 on the way that is within reach on the fuel
    left, and plans one fill-up there." Buttons "Not now" and "Plan the stops", focus
    on "Plan the stops". The footer button behind it read "Plan the fuel stops". No
    overflow. Viewed screenshot.
  - "Plan the stops": alert closed and the block showed the stop: "1 BP Wycheproof,
    432 Broadway, Wycheproof, 3527 — Premium 98 232.9 c/L · 276 km along · 38 m off
    route — Put in 26.2 L for $61.03" and "Fuel bought on the way: $61.03. The car
    starts on a full tank." The map drew the stop pin 1. The numbers agree: 276 km at
    9.5 L/100 km uses 26.2 L, the tank refilled to 30 L, and the last 266 km uses
    25.3 L, arriving with about 4.7 L, above the 4.5 L reserve. Viewed screenshot.
  - Closed and opened the same destination again: the alert came back. "Not now"
    closed it; the block still offered "Show the fuel stop plan", and that button
    showed the same stop and caption. Closed the plan: 0 sheets, chips Home / Add
    Work / Public transport / Safety, stored SOS null, theme light, one car in the
    garage, bookmarks ["snake-bite"], no page errors.
  - Not checked: the "Point of no return" warning (no long station gap on this route),
    a drive that needs two or more stops, the below-reserve note after stops, the
    "Not now" / "Plan the stops" keyboard focus trap, starting navigation with a stop
    plan. Limits: desktop browser at phone size with a fake position; no real phone.
- Pass 169, search box states in a fresh profile, 360×740 (25 Dec 2026, started on
  live `08bf7ee`, fixes live in `8ab14e8`):
  - One letter "k": no results panel; the letter stays in the box. "!!": head "Type two
    letters", "Keep typing", "Search needs at least two letters.", Cancel. "zzzz": head
    "No match", "Nothing called “zzzz” in this map", Cancel.
  - **Bug 1**: the no-match caption began "The dev map holds Melbourne CBD street
    names…" on the live app. Changed to "This map holds …".
  - **Bug 2**: a query with no spaces (140 "a"s) pushed the "Nothing called …" heading
    past the right edge; the results panel scrolled sideways (`scrollWidth` over
    `clientWidth`). Fixed with `overflow-wrap: anywhere` on `.results__empty h2`.
  - HTML in the query (`<img src=x onerror="window.__x=1">`) showed as plain text: no
    image in the panel, no script ran, no dialog. Long query in the fix: heading rect
    16–344 inside 360, five lines, no sideways scroll, nothing past the edge.
  - Results: "Main Yarra Trail" → "2 RESULTS": "Main Yarra Trail · Cycleway · Victoria ·
    1.8 km" and "Main Yarra Trail Capital City Trail · Cycleway · Victoria · 290 m";
    picked the first: plan "Main Yarra Trail", "Cycleway, Victoria · 1.8 km from you",
    "2.5 km about 3 min". "265 Union Street Brunswick West" → "1 RESULT": "265 Union
    Street · Address · Brunswick West 3055 · 5.6 km"; plan "265 Union Street",
    "Address, Brunswick West 3055 · 5.6 km from you", "6.3 km about 6 min". "bendigo"
    → 6 results. Cancel closed the results and cleared the box. Chips and plan close
    normal, no page errors. Viewed the no-match and long-query screenshots (before and
    after the fix).
  - Checks on `8ab14e8`: copy and wrapping confirmed live, the XSS text still escaped,
    the trail and Cancel flows unchanged; build ok, 10 tests pass (map, release,
    service worker).
  - Not checked: the "already on the drive" notice, VoiceOver/screen reader reading
    of the results, a real phone.
- Pass 170, shops and services in search ("kmart" lists every store nearest first), 25 Dec
  2026 (live in `e6625ce`):
  - User request: searching a brand such as "kmart" should show all the Kmarts from nearest
    to farthest. Search knew streets, addresses, places and trails only, so a shop search
    found nothing.
  - New `scripts/fetch-victoria-pois.py` (pyosmium) builds `victoria-pois.json.gz` from the
    OSM Victoria extract: 72,232 named shops and services (name, brand when it differs,
    category, locality, point to about 1 m), 1.30 MB gzipped, ODbL. The Pages workflow
    rebuilds it on the monthly / full-data run. README and the data table updated.
  - New `client/src/data/pois.ts` (strict parser, gzip load on the first real query, name
    and brand match at word starts, plus "kmart mildura" style name + locality). A brand
    that is not in the name is shown in brackets ("K Hub (Kmart)") and is searched too.
  - `rankDestinations` now takes the shop index: exact name or brand matches first, then
    word-start matches, then name + locality; nearest first inside each group. Plain
    places still stop at seven; shops are listed up to 100 with a "Showing the 100 closest
    matches" note (Woolworths: 100, capped; Kmart: 82, all shown).
  - Shop kind carried through invites (`p` code), saved places and relay sync; the plan
    sheet shows "Department store, Woodend · 64.2 km from you".
  - Tests: `client/tests/pois.test.ts` (4), plus map, invite, sync (31 pass in all). Build
    ok, 31 files in the service-worker shell cache.
  - Live in a fresh profile at 360×740 with a fake Melbourne position: "kmart" →
    "82 RESULTS": 66 Kmart, 15 K Hub (Kmart) and Kmart Garden Centre last; first "Kmart ·
    Department store, Melbourne · 470 m", then Richmond 3.7 km, Princes Hill 4.6 km,
    Footscray 6.5 km … Mildura 475 km last of the exact matches. Picked "K Hub (Kmart) ·
    Department store, Woodend · 64.2 km": plan sheet heading "K Hub (Kmart)",
    "Department store, Woodend · 64.2 km from you", car route "70.3 km about 46 min".
    "kmart mildura" → one result, Mildura 475 km. "bendigo" → town Bendigo first, then
    Bendigo Bank branches. "woolworths" → 100 results, note shown. Viewed the top and
    bottom list screenshots, the Woolworths note and the plan sheet.
  - Not checked: all 100 rows of a capped list beyond the first screen, a shop invite link
    opened in a second browser, shop search with the relay sync, a real phone.
- Pass 171, shop search edge cases, shop invite link and shop as Home, fresh profiles at 360×740
  with a fake Melbourne position (25 Dec 2026, live `e6625ce`): no bug.
  - "k hub" → "27 RESULTS": K Hub (Kmart) stores only, Woodend 64.2 km first. "hungry
    jack's" → 100 results (cap note), Melbourne 410 m first. "mcdonalds" (no apostrophe)
    → 107 results: McDonald's stores, Melbourne 220 m first. "7-eleven" → 100 results,
    Melbourne 130 m first. Cancel cleared the box and closed the list.
  - Picked "Kmart · Department store, Melbourne · 470 m": plan "Kmart", "Department
    store, Melbourne · 470 m from you". Invite sheet: "Drive to Kmart · 590 m", link
    encoded with kind "p" and klass "Department store, Melbourne"; relay note "Can't
    reach the group relay" shown as expected on the hosted copy. Viewed the sheet.
  - Opened that link in a second fresh browser: plan sheet "Kmart", "Department store,
    Melbourne · 470 m from you", "You were invited to this drive.", car route "590 m
    about 1 min", one participant.
  - Add Home → searched "kmart" → picked the Melbourne store: plan opened, stored
    `home` as kind "poi" with klass "Department store, Melbourne". No page errors.
  - Not checked: the same link when the relay is up (live group positions), a real phone.
- Pass 172, shop search offline, a shop as a stop, a shop as Home, fresh profiles at 360×740
  with a fake Melbourne position (25 Dec 2026, live `e6625ce`): no bug.
  - Offline (fresh profile, network cut after the saved copy finished: 31 files, including
    `victoria-pois.json.gz`): reload opened the app from the saved page; "kmart" gave
    "82 RESULTS", Melbourne 470 m first, Kmart Garden Centre last; picked the first
    Kmart: plan "Department store, Melbourne · 470 m from you", car route "590 m about
    1 min". While the 31-file saved copy was still downloading (13 files, about 190 MB
    to save), a shop search offline found nothing; once saved, it works. Viewed the
    offline list.
  - Multi-stop: picked "Kmart · Department store, Melbourne", Add stop → "k hub" → picked
    "K Hub (Kmart) · Department store, Woodend": "STOPS IN ORDER (1)" with "1 K Hub
    (Kmart)", route "140 km about 1 h 30 min". Viewed the sheet.
  - Add Home → "k hub" → Woodend: stored `home` as `K Hub (Kmart)`, kind "poi", klass
    "Department store, Woodend".
  - List of 100 results (Woolworths) at 360 wide: no sideways scroll (`scrollWidth` =
    `clientWidth` = 360), note wraps to two lines at the bottom, header "100 RESULTS /
    © OpenStreetMap contributors / Cancel".
  - Not checked: the saved-copy download time on a slow phone, the Home chip sheet after
    closing the plan (the close step in the test did not reach the chips), dark mode look.
- Pass 173, a far shop by car, walk, bike and public transport, dark mode list, saved Home,
  fresh profiles at 360×740 with a fake Melbourne position (25 Dec 2026, live `e6625ce`):
  no bug.
  - "kmart mildura" → one row "Kmart · Department store, Mildura · 475 km". Picked it:
    plan "Kmart", "Department store, Mildura · 475 km from you". Car "540 km about 5 h 22
    min"; Walk "550 km about 110 h 3 min", "Invite friends to this walk"; Road bike "543 km
    about 24 h 42 min", "Invite friends to this ride"; Public transport opened the time
    picker (Leave at, 25/12/2026, 15:37) with heading "Kmart / Public transport plan"
    (the journey answer is below the first screen; the picker itself passed in pass 164).
    Viewed all three route screens.
  - Close drive plan (X), then dark mode: theme dark, list surface rgb(22, 31, 41), text
    rgb(238, 243, 248). "k hub" in dark mode → 27 rows, Woodend 64.2 km first, no sideways
    scroll (360 = 360). Viewed the dark list.
  - Add Home → "kmart" → Melbourne store: Escape closed the plan; chips showed "Home" (not
    "Add Home"). Tapped Home: the Kmart plan opened with "Department store, Melbourne ·
    470 m from you"; the stored place is kind "poi" (same as pass 172).
  - Not checked: the public transport journeys list for a shop in Melbourne, removing a
    saved Home that is a shop (no remove control on the plan), a real phone.
- Pass 174, public transport to a shop and an upper-case shop search, fresh profile at 360×740
  with a fake Melbourne position (25 Dec 2026, live `e6625ce`): no bug.
  - "KMART" (capitals) → 82 results, same order, Melbourne 470 m first.
  - Picked "Kmart · Department store, Footscray · 6.5 km", Public transport: "about 28 min",
    "arrive 16:11", plan "Walk 250 m to Town Hall Station" (15:43–15:46), "Train Sunbury
    towards West Footscray Station" (board 15:53, off 16:05 at Footscray Station, 4 stops,
    12 min, 6.9 km), "Walk 500 m to Kmart" (16:05–16:11), totals "Walking 750 m / On board
    6.9 km", weekday-timetable and 25 December public holiday notes, "Invite friends to this
    trip". Viewed the sheet.
  - Known limit, not new: search distances, the "from you" wording and every route start
    from the app's fixed Melbourne CBD start point (`ORIGIN` in MapScreen), not the phone's
    position. Shops use the same start point as streets, towns, trails, fuel plans and
    routes. A device position is only used for a group drive's own marker and the GPS track.
  - There is no control in the app to remove a saved Home or Work (picking Home when it is
    set plans a drive there); so a shop saved as Home cannot be removed except by clearing
    site data. Pre-existing for streets and towns too.
- Pass 175, a far shop as a fuel-stop drive (shared profile with the 2019 Toyota 86 GTS,
  2019, Premium 98, 9.5 L/100 km, 30 L tank), 25 Dec 2026, live `e6625ce`: no bug.
  - "kmart mildura" → "Kmart · Department store, Mildura · 475 km", picked: plan "Kmart",
    "Department store, Mildura · 475 km from you", car "540 km about 5 h 22 min".
  - Fuel block: "Range on a full tank 316 km", "Fuel this drive uses 51.3 L", "One tank is
    not enough", cheapest "209.9 c/L at Shell Ascot Vale", about "$107.72". Alert sheet
    "One tank is not enough": "…the drive to Kmart is 540 km and uses 51.3 L of Premium
    Unleaded 98", "Plan the stops" and "Not now".
  - "Plan the stops": map pin 1 at Wycheproof, stop "BP Wycheproof, 432 Broadway,
    Wycheproof, 3527, Premium 98 232.9 c/L · 276 km along · 38 m off route, Put in 26.2 L
    for $61.03", "Fuel bought on the way: $61.03. The car starts on a full tank." Numbers
    fit: 316 km range, stop at 276 km, 26.2 L of the 30 L tank. Viewed both sheets.
  - Not checked: arriving below the 15% reserve after the stop, a real phone.
- Pass 176, shop names with apostrophes, long words and two-word searches, fresh profile at
  360×740 with a fake Melbourne position (25 Dec 2026, live `e6625ce`): no bug.
  - "hungry jacks" → 100 results (cap note), Hungry Jack's, Melbourne 410 m first. "aldi" →
    100 results, Aldi Melbourne 1.2 km first. "subway" → 100, Melbourne 190 m first. "kfc"
    → 100, Melbourne 190 m first.
  - "thalia" → 5 results: Thalia's Tarot (Jewellery shop, Melbourne, 480 m), Thalia Track
    (Track, Victoria, 223 km), Thalia Bushland Reserve (Nature reserve, Wycheproof, 257 km),
    Nathalia (Town, 197 km), Seville-Thalia-Taradale-Colignan Reserve (Park, Coolaroo, shows
    with "…"). Viewed the list: long names shorten with an ellipsis, nothing overflows.
  - "occupational therapy" → 2 results, both with the words in the name: D.O.T.S.
    Occupational Therapy for Children (Medical centre, Footscray, 7.1 km) and Active One
    Exercise Physiology and Occupational Therapy (Physiotherapist, Brighton, 12.3 km).
    Viewed the list.
  - "o'brien" → 15 results, O'Brien Icehouse (Ice rink, Docklands, 3 km) first.
    "macca's" → "NO MATCH" (no empty panel errors). No sideways scroll on any query
    (360 = 360), no page errors.
  - Note: shop names match at word starts only in the name and brand, so a nickname that is
    not in OpenStreetMap ("maccas") finds nothing. Multi-word searches work when all words
    are in the name, brand or locality.
- Pass 177, mixed shop and place results, spaces around a query, and places synced between two
  open tabs, fresh profiles at 360×740 with a fake Melbourne position (25 Dec 2026, live
  `e6625ce`): no bug.
  - "yarra" → 107 results (7 plain places + 100 shops): shops inside 2.6 km first ("Yarra
    River Cruises · Ticket office, Melbourne · 270 m", "Yarra Botanica · Bar, Southbank ·
    640 m", …), header wraps to "107 RESULTS / © OpenStreetMap contributors / Cancel" on
    three lines at 360 wide, note "Showing the 107 closest matches. Type more of the name to
    narrow the list." Viewed the list; no overlap or cut-off.
  - "  kmart  " with spaces → 82 results, same order as "kmart".
  - "swanston" → 7 results: Swanston Halal Food Centre (Restaurant, 200 m), Swanston Street
    (Road · Melbourne, 250 m), Swanston Street Reserve (Park, Templestowe Lower, 13 km),
    RMIT Swanston Library (Library, 1 km), Unilodge Swanston (Hotel, 820 m), Arrow on
    Swanston (Hotel, Carlton, 1.3 km), "Biang! Biang! Swanston Street 古城秦味" (Restaurant,
    610 m, non-Latin name shown).
  - Two tabs in one browser: Add Home → "kmart" → Melbourne store in tab A; tab B showed the
    "Home" chip without a reload, and tapping it opened "Kmart", "Department store,
    Melbourne · 470 m from you"; a reload of tab B kept Home as kind "poi".
  - Not checked: two devices through the account sync (no relay on the hosted copy), a real
    phone.
- Pass 178, shop list blocked (load failure) and fixture request count, fresh profiles at
  360×740 with a fake Melbourne position (25 Dec 2026, live `e6625ce`): no bug.
  - Blocked `victoria-pois.json.gz` (request aborted): "kmart" → "NO MATCH" with the usual
    empty caption; "bendigo" → 6 results (town, two trails, …) without the bank shops;
    "265 Union Street Brunswick West" → "265 Union Street · Address · Brunswick West 3055
    · 5.6 km". No page errors. After unblocking the request, the next "kmart" search gave
    the full 82 results (the failed load is not cached).
  - Keystrokes "k", "km", "kma", "kmart", "woolworths", clear, "k hub": 82 then 27 results;
    the browser made one network request for `victoria-pois.json.gz` in total (the
    service-worker precache fetch), so the file is not downloaded per keystroke or per
    search.
  - Not checked: a failed shop load while the network is fully offline after the saved copy
    was complete (then the saved copy answers), a real phone.
- Pass 179, a shop stop added, cancelled and removed, fresh profile at 360×740 with a fake
  Melbourne position (25 Dec 2026, live `e6625ce`): no bug.
  - Picked "Kmart · Department store, Footscray · 6.5 km": car "7.6 km about 8 min", "No
    freeways on this route".
  - Add stop → "k hub" (27 results) → Cancel: back to the same plan, "STOPS IN ORDER", 7.6
    km about 8 min, nothing added.
  - Add stop → "k hub" → Woodend: "STOPS IN ORDER (1)", "1 K Hub (Kmart)", "135 km about
    1 h 29 min", "Uses 98.1 km of freeway". Tapped "Remove stop K Hub (Kmart)": back to
    "STOPS IN ORDER", 7.6 km about 8 min. No page errors.
  - Not checked: the "Scenic / back roads" toggle and the "Data" footer link in this pass
    (the test could not find them by button text; "Scenic / back roads" was checked in
    pass 168 for a town, the Data sheet in earlier passes).
- Pass 180, keyboard use of the shop results, fresh profile at 360×740 with a fake Melbourne
  position (25 Dec 2026, live `e6625ce`): no bug.
  - Typed "k hub" in the search box: the panel has `aria-label="Search results"`, each row
    is a `type="button"` whose text is the full row ("K Hub (Kmart) | Department store,
    Woodend | 64.2 km"). Tab order from the box: Account → Cancel → first row → second row
    (each row is reachable and shows its place text).
  - Enter on the second row ("K Hub (Kmart) · Department store, Seymour · 89.3 km") opened
    the plan sheet with focus on "Close drive plan"; the route read "100 km". Escape closed
    the plan and returned to the map with the chips.
  - Enter inside the search box with results open does nothing (the list stays, 82 rows for
    "kmart"); a row must be chosen. Existing behaviour, not changed.
  - The results panel has no `aria-live` or `role="listbox"` (pre-existing); rows are plain
    buttons with full text. Not checked: a real screen reader, a real phone.
- Pass 181, "Scenic / back roads" on a shop drive and the "Data" sheet, fresh profile at
  360×740 with a fake Melbourne position (25 Dec 2026, live `e6625ce`): no bug.
  - Kmart Footscray plan: "7.6 km", "Scenic / back roads" switch off (`aria-checked=false`).
    Tapped the switch: `aria-checked=true`, route "7.7 km", heading still "Kmart",
    "Department store, Footscray · 6.5 km from you"; toggled off: "7.6 km" again. Viewed
    the sheet (blue switch on, speed limits "40, 50, 60, 70 km/h").
  - "Data" control on the map (`summary` "Saved data is current. Open saved data details."):
    sheet "Saved data / Fuel prices are 1 day old / Timetable is valid to 21 Mar 2027 /
    Checked just now / You have the latest saved data / Check for updates / Saved copy 13
    files, 45.9 MB / …". Close button closed it. Viewed the sheet; the saved copy was still
    filling at that moment (13 of 31 files; the full copy is covered in pass 172).
  - Not checked: the "Clear and save a new copy" button, a real phone.
- Pass 182, a shop saved as Work and the Safety sheet, fresh profile at 360×740 with a fake
  Melbourne position (25 Dec 2026, live `e6625ce`): no bug.
  - Add Work → box placeholder "Search for your work" → "kmart" (82 rows) → picked "Kmart ·
    Department store, Footscray · 6.5 km": plan "Kmart", "Department store, Footscray ·
    6.5 km from you", "7.6 km about 8 min", "No freeways on this route". Escape closed the
    plan; the chip read "Work"; stored `work` as kind "poi", klass "Department store,
    Footscray", `home` stayed null. Tapped "Work": the same Kmart plan opened (7.6 km).
    Viewed the sheet.
  - Safety chip: sheet "Safety / Emergency SOS and the offline field guide", "Call 000",
    "Emergency SOS" with the six choices (Snake bite, Crash or injury, Stranded or bogged,
    Lost or off-track, Medical heat or water, General), "Got an SOS code? Open", "Offline
    field guide — 18 short cards that open with no signal", the guide-only note, "Data".
    Close control is labelled "Close safety". Viewed the sheet.
  - Not checked: tapping "Close safety" or starting an SOS (the test used another close
    label), sending an SOS code, a real phone.
- Pass 183, Safety SOS made, closed, received and the close button, fresh profiles at 360×740
  with a fake Melbourne position (25 Dec 2026, live `e6625ce`): no bug.
  - Safety chip → "Snake bite": active view "SOS active · Snake bite", "Nothing has been
    sent yet…", Started "Fri 25 Dec 2026 at 17:12", Elapsed "under 1 minute", Code expires
    "Sun 27 Dec 2026 at 17:12 (in 48 h 0 min)", Position "-37.81360, 144.96310 (±0 m)",
    Elevation "about 33 m", Battery "85%", "What to do first" (keep still, pressure
    bandage, no tourniquet, call 000), "Open the Snake or funnel-web bite guide", "Your SOS
    code K1.AQFrLgk6_b8CoAij9hwAIVUw" (27 characters), "Share SOS message", "Copy message",
    "End SOS". Viewed the sheet.
  - Second fresh profile: Safety → pasted that code in "Got an SOS code?" → "Open": "SOS
    received / Snake bite", "Snake bite · sent under 1 minute ago", first-aid text, Sent
    time, "Status Active for 48 h 0 min more", Position "-37.81360, 144.96310", Elevation
    "about 33 m", Battery "85%", Position card with "Copy coordinates", the note "This code
    was made on the sender's device…", "Open the Snake or funnel-web bite guide", "Close
    this SOS". Viewed the sheet. The Position value shows twice (facts row and copy card);
    pre-existing layout, not changed.
  - "Close safety" closed the sheet in both profiles and the chips came back. No page
    errors. Not checked: the 3-second countdown on "General", "End SOS" (labelled End, not
    Close), a really expired 48-hour code, the share sheet, a real phone.
- Pass 184, field guide, General SOS countdown, Cancel and End SOS, fresh profile at 360×740
  with a fake Melbourne position (25 Dec 2026, live `e6625ce`): no bug.
  - Safety → "First aid, recovery, bushfire and survival": "18 cards in 4 topics" (First aid,
    Recovery and the track, Bushfire and weather, Signalling and survival). Opened First
    aid → list (Snake or funnel-web bite, Severe bleeding, Head knock or concussion,
    Suspected broken bone or dislocation, …) → first card: "Call 000", steps, "DO NOT" list.
    Back three times returned to the Safety home view. Viewed the list.
  - "General": red countdown panel "General SOS starts in 3… | Cancel". Cancel stopped it
    (no active SOS, no resume button, no stored SOS).
  - "General" again, wait 5 s: "SOS active · General", facts, code. "End SOS" at the bottom
    of the sheet ("End this SOS? The code stops working and the breadcrumbs on this device
    are deleted."), confirm "End SOS": returned to the Safety home view, no "SOS active",
    no resume button, no SOS key left in storage. Viewed the countdown and the end panel.
  - "Close safety" closed the sheet; chips back. No page errors. Not checked: the Cancel
    button of the End SOS confirm (only the confirmed end), a real phone.
- Pass 185, map controls, the Layers sheet and the Garage sheet, fresh profile at 360×740
  with a fake Melbourne position (25 Dec 2026, live `e6625ce`): no bug.
  - Map controls: "Compass: north up and the whole Victoria view", "Zoom in" (twice), "Zoom
    out", "Map layers", "Record a GPS track", "Garage", "Switch to dark mode" all present
    and clickable with no page errors. "Recentre the map" is not in the tool list at rest
    (shown only while a track or drive needs it).
  - Layers sheet: "Tracks, contours and terrain from open data. Saved on this device for
    offline use." with switches "4WD tracks and grades", "Contour lines", "Terrain shading",
    all on (`aria-checked=true`), the grade legend (Grade 1 to Grade 5, Unrated, 4WD only,
    Seasonal closure, Closed to public vehicles, Gate), "Elevation at the map centre: 144
    m", attribution. Toggled the first switch off (`false`) and on (`true`). "Close map
    layers" closed it; chips came back. Viewed the sheet.
  - Garage button: sheet "Garage", "Find your car" box ("Make, model or year"), the Green
    Vehicle Guide note, "22,732 cars", "Add your own car", car-data attribution. Closed;
    no sheet left, chips back. Viewed the sheet.
  - Not checked: whether the layers actually hide or show on the map canvas after a toggle
    (not visible at this zoom on a blank first load), track recording, a real phone.
- Pass 186, GPS track recorded, paused, resumed, saved and exported, fresh profile at 360×740
  with a moving fake position in Melbourne (25 Dec 2026, live `e6625ce`): no bug.
  - "Record a GPS track" → sheet "Tracks & GPS / Record where you go, save it on this device,
    and export GPX." → "● Start recording". Moved the fake position twice: "Time 0:19 |
    Distance 180 m | Climb 0 m | Points 3 | GPS fix".
  - Pause: "Time 0:22 | Distance 180 m | Points 3 | Paused"; 3.6 s later still "0:22". Resume
    and move again: "Time 0:23 | Distance 270 m | Points 4 | GPS fix".
  - Finish: 'Saved "Track 25 Dec 2026, 17:42".', "SAVED TRACKS (1)", row "25 Dec 2026,
    17:42 · 270 m · about 1 min · 0 m climb" with Show on map, Export GPX, Rename, Delete;
    stored under `michi-tracks-v1` (368 characters). Export GPX downloaded "Track 25 Dec
    2026, 17-42.gpx" with the notice "Saved Track 25 Dec 2026, 17-42.gpx to your
    downloads…". Close tracks: the tool reads "Record a GPS track" again, chips back. No
    page errors. Viewed the recording and saved screens.
  - Not checked: Rename, Delete, Show on map, Discard recording, a reload with a paused
    recording (pass 166 covered the paused-time logic and the stored `pausedMs`), a real
    phone.
- Pass 187, saved-track actions: Show on map, Rename, reload, Discard recording, Delete, fresh
  profile at 360×740 with a moving fake position in Melbourne (25 Dec 2026, live `e6625ce`):
  no bug.
  - Recorded 160 m, finished: row "Track 25 Dec 2026, 17:52 · 25 Dec 2026, 17:52 · 160 m ·
    about 1 min · 0 m climb · Show on map | Export GPX | Rename | Delete". "Show on map"
    turned into the blue "Hide on map". Viewed the sheet.
  - Rename → "Morning walk" (meta kept, "Hide on map" kept). Reload → tracks sheet lists
    "Morning walk · 160 m · 0 m climb" with "Show on map" again.
  - Start recording → "Discard recording" → dialog "Discard this recording? It will not be
    saved." → notice "Recording discarded.", back to "Start recording", saved list intact.
  - "Delete" → dialog 'Delete "Morning walk"? This cannot be undone.' → notice 'Deleted
    "Morning walk".', saved list gone, storage `michi-tracks-v1` is `[]`. No page errors.
  - Not checked: if the GPX/lines of several tracks draw together, the map drawing itself
    (only the button state was read), a real phone.
- Pass 188, Public transport mode chip and a public transport trip to a shop, fresh profile
  at 360×740 with a fake Melbourne position (25 Dec 2026, live `e6625ce`): no bug.
  - Chip "Public transport" → "Public transport on". "kmart" → 82 rows → picked Kmart
    Footscray: sheet "Kmart", "Department store, Footscray · 6.5 km from you", "Public
    transport planner", "Turn off", "about 26 min, arrive 18:28", "Leaves now at 18:02",
    "Leave at / Arrive by", "LEAVE", "Saved timetable", "Live times are not connected on
    this relay, so this plan uses the saved timetable only.", holiday note, "Walk 250 m to
    Town Hall Station" (18:02–18:05), "Train Sunbury towards Watergardens Station" (board
    18:10 Town Hall, off 18:22 Footscray, 4 stops, 12 min, 6.9 km), "Walk 500 m to Kmart"
    (18:22–18:28), Ticket Adult/Concession, "Up to $4.00 today", myki daily cap $4.00
    (public holiday), half price until 31 Dec 2026, sources. Viewed the sheet.
  - "Arrive by" tab: "ARRIVE BY", "about 25 min, arrive 19:30", "Arrives by 19:35 on Fri 25
    Dec 2026. Leaves at 19:05.", journeys via Flinders Street Station (19:10 → 19:23
    Footscray) and the walk legs. Viewed the sheet. No page errors.
  - Not checked: "Turn off", the ticket card "Concession" switch, the "Now" button, a real
    phone.
- Pass 189, public transport ticket choice and "Turn off" the planner, fresh profile at
  360×740 with a fake Melbourne position (25 Dec 2026, live `e6625ce`): no bug.
  - Kmart Footscray in Public transport mode: ticket card "TICKET / Adult | Concession /
    myki card / Up to $4.00 today", "myki daily cap: $4.00 (public holiday). Half price
    until 31 Dec 2026; from 1 Jan 2027 it is $11.40 on a weekday and $8.00 on a weekend.",
    "A Victorian public holiday: the weekend cap applies all day." Tapped "Concession":
    "Concession myki card / Up to $2.00 today", cap "$2.00", "$5.70 on a weekday and $4.00
    on a weekend". Back to "Adult": $4.00 again. Viewed the sheet.
  - "Turn off": the sheet switched to the Car tab, "7.6 km about 8 min", "No freeways on
    this route", chips hidden behind the sheet, map line redrawn with the Start button.
    Viewed the sheet. No page errors.
  - "Now" is not on the plan sheet itself (it sits inside the open time picker; picker
    covered in pass 164). Not checked: turning PT mode off from the chip after this, the
    picker "Now" button live, a real phone.
- Pass 190, public transport time picker (+15 minutes, Now) and turning the mode off from
  the chip, fresh profile at 360×740 with a fake Melbourne position (25 Dec 2026, live
  `e6625ce`): no bug.
  - Kmart Footscray in Public transport mode: picker showed date 25/12/2026, time 18:22,
    "Leaves now at 18:22", "about 32 min, arrive 18:54". "15 minutes later": 18:37,
    "about 33 min, arrive 19:10". "Now": 18:22 again, "Leaves now at 18:22, arrive 18:54".
    Viewed the picker.
  - Public transport chip toggled: "Public transport" → "Public transport on" → back to
    "Public transport" (`aria-pressed=false`). No page errors.
  - Note: after the picker, the first Escape did not bring the chips back in that run (the
    picker kept focus); the chip toggle was checked in a second fresh load instead.
- Pass 191, live guidance to a shop, fresh profile at 360×740 with a fake position in
  Melbourne (25 Dec 2026, live `e6625ce`): no bug.
  - Kmart Footscray plan → Start: banner "→ 1.3 km Turn right", bar "7.2 km · about 8 min |
    Following your position | Voice on | End | © OpenStreetMap contributors".
  - Moved the fake position west twice: banner "↖ 90 m Bear left", bar "4.8 km · about 5
    min"; then "↖ 2.8 km Bear left", bar "3.3 km · about 4 min". Viewed both screens.
  - "End": guidance closed, the Start button came back, the plan sheet stayed (Kmart, car
    tab, 7.6 km). No page errors.
  - Not checked: arriving at the Kmart, a route off the planned line (rerouting), voice
    prompts, a real phone.
- Pass 192, guidance arrival and off-route behaviour, fresh profiles at 360×740 with a fake
  position (25 Dec 2026, live `e6625ce`): arrival ok; one pre-existing start-point limit
  noted, not changed.
  - Drove the Kmart Footscray guidance from the Melbourne CBD start to the store
    (-37.8010, 144.89735): banner "● Arrived / You have arrived at your destination.",
    bar "Arrived / Trip complete / Voice on / Done / © OpenStreetMap contributors". Viewed
    the screen. No page errors.
  - Guidance started in the CBD then moved 3 km off the line to Carlton: the banner and bar
    snapped to the nearest point of the same route ("60 m Turn right", "7.6 km · about
    8 min") and did not replan from the new position within 9 s.
  - Limit (pre-existing, not from the shop feature): every route, and every replan, starts
    from the fixed Melbourne CBD start point (`ORIGIN`), while guidance follows the
    device's position. With the device at Footscray and a drive to Kmart Melbourne (a
    590 m CBD route), Start showed "0 m to go / Arrive at your destination" and "0 m · 0
    min" while the phone was about 6.3 km from the shop, because the nearest point of the
    CBD route is its end at the shop. Making routes start from the device position would
    be a separate design change, not done in this pass.
- Pass 193, guidance without a GPS fix, the SOS button in the banner and the Voice switch,
  fresh profiles at 360×740 (25 Dec 2026, live `e6625ce`): no bug.
  - No geolocation permission: Kmart Footscray → Start: banner "→ 60 m Turn right", bar
    "7.6 km · about 8 min | Waiting for a GPS fix… | Voice on | End | © OpenStreetMap
    contributors", route drawn on the map, no error notice. Viewed the screen.
  - Red SOS button in the banner opened the Safety sheet ("Safety / Emergency SOS and the
    offline field guide / Call 000 / …"); "Close safety" returned to the same guidance
    screen (banner and bar still there); "End" closed guidance.
  - "Voice on" → "Voice off" → "Voice on" in the nav bar, remainder "7.2 km · about 8 min"
    unchanged. No page errors.
  - Not checked: if speech is actually spoken (no audio check), the "Waiting for a GPS
    fix…" state turning into a fix on a real phone.
- Pass 194, data check of the shipped shop fixture (node scan of
  `victoria-pois.json.gz`, 25 Dec 2026, live `e6625ce`): no bug, no rebuild needed.
  - 72,235 rows, 168 category labels, retrieved 2026-12-25; none outside the Victoria box;
    no control characters; no one-letter names; no row with brand equal to name; 2,407
    rows with a brand not in the name. 2 names contain a web address ("Motel24seven.com.au
    & Apartments", "www.tyresdeal.com.au") — OSM data as tagged.
  - 57 rows have no locality (the nearest-town lookup found none); they show the category
    alone, e.g. "Restaurant". 10 rows share a name and a point within about 11 m with
    another row (separate OSM features on one site); the in-app "kmart" and "k hub"
    results have no duplicates.
  - The parser keeps 72,232 of 72,235 rows: the 3 left out are names written only in
    Chinese characters (杰瑞电脑, 新旺記, 東方回國). The search folding keeps Latin letters
    and digits, so those names cannot be typed and matched; recorded as a limit, no change
    made.
  - "kmart" matches 82 rows (66 Kmart, 15 K Hub (Kmart), 1 Kmart Garden Centre), the same
    as pass 170. Not checked: how the remaining generic "Shop" (2,216 rows from shop=*
    values without a label) read on screen in every category.
- Pass 195, the iPhone download page at the site root and its links, fresh profile at
  360×740 (25 Dec 2026, live `e6625ce`): no bug.
  - `https://…/KoroMaps/` returned 200, title "Koro Maps for iPhone — download the unsigned
    IPA", "Take Victoria offline.", sections "Download the iPhone build", "Install in three
    steps", "What's inside", "Good to know", "Unsigned IPA · iPhone · iOS 16.4 or newer ·
    6.4 MB · built 25 Dec 2026", footer "BUILD main · e6625ce" (matches the live app sha).
    Links: Web app `./app/`, Download IPA `./KoroMaps-unsigned.ipa`, build log on GitHub.
    No failed requests, no images, no sideways scroll (360 = 360), no page errors. Viewed
    the first screen.
  - HEAD `KoroMaps-unsigned.ipa` → 200 (application/octet-stream); HEAD `app/` → 200
    (text/html). "Open the web app" (`./app/`) loaded the app: title "Koro Maps", search
    box "Where to?", chips present.
  - Not checked: installing the IPA on an iPhone (needs a real phone and sideloading), the
    download of the 6.4 MB file itself.
- Pass 196, the lower sections of the iPhone download page, fresh profile at 360×740
  (25 Dec 2026, live `e6625ce`): no bug.
  - Build card: "main · e6625ce", "PUBLISHED 25 Dec 2026", "FILE KoroMaps-unsigned.ipa",
    "SIZE 6.4 MB", "SHA-256 904ab1cc…936a", links "Build log" and "Source on GitHub",
    minimum "an iPhone on iOS 16.4 or newer, a free Apple ID, a computer for the first
    install, and a Victoria region pack".
  - Install steps: 3 cards (Turn on Developer Mode, Sign with your own Apple ID, Refresh
    every 7 days), "Before the first drive" region pack note, the web-app note, and a
    "Full sideloading guide" link. What's inside: On-device routing, Turn-by-turn guidance,
    Offline map and packs, Local by default, plus the "Also in the build" line.
  - FAQ: 4 cards (Why is the IPA unsigned?, Is it on the App Store?, Does it work without a
    signal?, How do I check the download?). Tapping a card opens and closes its answer (the
    +/- sign flips). Viewed the FAQ and the page bottom.
  - Page height 5,384 px, no sideways scroll (360 = 360), no broken images, no page errors.
    Footer: OpenStreetMap ODbL 1.0 data, Valhalla routing, MapLibre maps, MIT licence,
    "Built by GitHub Actions on 25 Dec 2026 from main (e6625ce)".
- Pass 197, landscape phone window (740×360), kmart search to guidance, fresh profile
  (25 Dec 2026, live `e6625ce`): no bug. Viewed the home, results, plan and guidance
  screens.
  - Home: search bar, chips Add Home, Add Work, Public transport, Safety; no sideways
    scroll (740 = 740).
  - "kmart": 82 results, head "82 RESULTS | © OpenStreetMap contributors | Cancel", the
    list scrolls inside the sheet (171 px tall, 5,252 px of rows); no sideways scroll.
  - Plan sheet for Kmart Footscray: 7.6 km, about 8 min; on short screens the Start button
    sits in the sheet head (`button.sheet__start`, 87×40 at the top right) and the floating
    `button.nav-start` is hidden by design (`max-height: 480px`). Start worked from the
    sheet head.
  - Guidance: banner 716×80 "→ 1.3 km Turn right", bar "7.2 km · about 8 min | Following
    your position | Voice on | End | © OpenStreetMap contributors" with Voice on (92×48)
    and End (61×48) fully in view, no bar overflow. "End" closed guidance and returned to
    the plan sheet with Start still there. No page errors.
- Pass 198, web app manifest, icons and service worker on the live app, fresh profile at
  360×740 (25 Dec 2026, live `e6625ce`): no bug.
  - Head: title "Koro Maps", manifest `./manifest.webmanifest`, icon `./favicon.svg`
    (image/svg+xml), apple-touch-icon `./icons/apple-touch-icon.png` 180×180,
    theme-color #F2EFE7, viewport `width=device-width, initial-scale=1,
    viewport-fit=cover`, mobile-web-app-capable and apple-mobile-web-app-capable yes,
    apple-mobile-web-app-title "Koro Maps".
  - Manifest (200, application/manifest+json, 811 bytes): name "Koro Maps — open map and
    route planner", short_name "Koro Maps", display standalone, start_url and scope `./`,
    theme and background #F2EFE7. Icons: icon-192.png (200, 4,706 bytes, decoded
    192×192), icon-512.png (200, 17,353 bytes, 512×512), icon-maskable-512.png (200,
    12,664 bytes, 512×512, purpose maskable).
  - apple-touch-icon.png 200 image/png 4,215 bytes; favicon.svg 200 image/svg+xml
    354 bytes. Service worker active, scope `…/KoroMaps/app/`, script `sw.js`.
  - Two 404s on load: `app/api/auth/config` and `app/api/auth/me` — the hosted copy has no
    account relay (expected, recorded in pass 174). No page errors.
  - Not checked: installing to the home screen on a phone, the maskable icon's safe zone
    by eye (bytes and decode only).
- Pass 199, generic category words typed into search ("supermarket", "hospital", "pharmacy",
  "post office", "restaurant"), fresh profile at 360×740 with position in Melbourne CBD
  (25 Dec 2026, live `e6625ce`): works, no code change; one ranking note.
  - "supermarket": 93 results, no cap note. First "LH Supermarket, Supermarket, Dandenong
    26.9 km", "A1 Supermarket, Convenience store, Dandenong 28.5 km", "KFL Supermarkets,
    Supermarket, Kensington 4.6 km"; last "Mediterranean Wholesalers Supermarket,
    Brunswick 5.6 km".
  - "hospital": 102 results with the cap note. First "Hospital Lawn, Garden, Abbotsford
    3.4 km", "Hospital Track, Track · Victoria 189 km", "Hospital Hill Bushland Reserve,
    Nature reserve, Ararat 195 km"; last "South Gippsland Hospital, Hospital, Foster
    143 km".
  - "pharmacy": 100 results with the cap note. First "Pharmacy, Pharmacy, Langwarrin
    41.8 km", "Pharmacy, Pharmacy, Coronet Bay 80.2 km", "Pharmacy Neo, Pharmacy,
    Melbourne 1.0 km"; last "Yinnar Pharmacy, Pharmacy, Yinnar 132 km".
  - "post office": 102 results with the cap note. First "Post Office Pizza Bar, Fast food,
    Cremorne 2.3 km", "Post Office Club Hotel, Pub, St Kilda 5.5 km", "Post Office Hotel,
    Pub, Coburg 7.5 km"; last "Tatura Post Office (Australia Post), Post office, Tatura
    155 km".
  - "restaurant": 100 results with the cap note. First "Restaurant 1903, Restaurant, South
    Wharf 1.3 km", "Restaurant 323, Springvale 22.0 km", "Restaurant St. Lawrence,
    Hurstbridge 28.1 km"; last "Crossways Restaurant, Melbourne 370 m", "Red Silks
    Restaurant, Melbourne 450 m".
  - No sideways scroll (360 = 360), no page errors.
  - Ranking note (design, not changed): shops sort by exact name first, then the place of
    the match in the name (offset), then distance. So a shop named just "Pharmacy" 41.8 km
    and 80.2 km away comes before "Pharmacy Neo" 1.0 km away, and place names
    place names share the list. Nearest-first holds inside each match class; brand searches
    like "kmart" are nearest-first because nearly every name starts with the word. If all
    shop results should be purely nearest-first, that is a one-line sort change plus test
    update, to be asked for.
- Pass 200, small phone window (320×568), home to kmart guidance, fresh profile (25 Dec
  2026, live `e6625ce`): no bug. Viewed the home, results, plan, scrolled plan and
  guidance screens.
  - Home: no sideways scroll (320 = 320); chips stack in one column on the left (Add Home
    16,78 125×31; Add Work 16,134; Public transport 16,190 165×31; Safety 16,246), map
    tools on the right, scale bar "200 km", hint "No saved places yet…".
  - "kmart": 82 results. Header wraps on two or three lines ("82 / RESULTS",
    "© OpenStreetMap / contributors", Cancel on the right) without sideways scroll. First
    rows: Kmart, Department store, Melbourne, 470 m; Richmond 3.7 km; Princes Hill 4.6 km;
    Footscray 6.5 km; Moonee Ponds 6.9 km.
  - Plan sheet for Kmart Footscray: floating Start 102,138 117×52 above the sheet; head
    "Kmart / ✕", "Department store, Footscray · 6.5 km from you", mode chips wrap in two
    rows, "STOPS IN ORDER / Add stop", "Invite friends to this drive" and the SOS button in
    view. The sheet body scrolls (1,038 px of content in 168 px): scrolled to show "7.6 km
    about 8 min", the no-freeways note and the elevation block (Climb 23 m, Descent 23 m,
    Steepest 8%, High point 24 m, "3 m climbed per km…").
  - Guidance: banner 12,80 296×80 "→ 1.3 km Turn right"; bar 0,414 320×154 "7.2 km · about
    8 min | Following your position | Voice on | End | © OpenStreetMap contributors"; Voice
    on 16,476 92×48 and End 116,476 61×48 fully in view, no bar overflow. No page errors.
- Pass 201, shop search results are now purely nearest first, also for generic words
  (25 Dec 2026): code change in `rankDestinations`.
  - Before, shops sorted by exact name, then where the word sat in the name, then
    distance, so "pharmacy" put "Pharmacy, Langwarrin 41.8 km" and "Pharmacy, Coronet Bay
    80.2 km" before "Pharmacy Neo, Melbourne 1.0 km" (pass 199).
  - Now shops and services sort by distance alone (name breaks ties) and are capped after
    the nearest `poiLimit` (100). Plain places (streets, towns, trails, addresses) keep
    their exact → offset → distance → name order and their cap of seven. The two lists
    merge with the plain-place rule, so an exact town name ("bendigo") still leads.
  - Tests (`client/tests/pois.test.ts`): the Kmart test now expects the tyre shop by
    distance — Kmart Footscray, Kmart Tyre & Auto Braybrook, Kmart Airport West, Kmart
    Geelong, K Hub Leongatha, Kmart Mildura — with all six distances rising. New test: two
    shops named just "Pharmacy" at 42 km and 80 km come after "Pharmacy Neo" (Melbourne)
    and "Fresh Pharmacy" (Carlton); "KFL Supermarkets" (Kensington) comes before
    "Supermarket" (Dandenong).
  - `node --test tests/pois.test.ts tests/cars.test.ts tests/addresses.test.ts
    tests/map.test.ts tests/invite.test.ts`: 34 pass, 0 fail. `npm run build`: ok, sw.js
    caches 31 files. Real fixture check at the CBD point: "kmart" 82 (0 → 475 km),
    "pharmacy" 100 (nearest Priceline Pharmacy Melbourne → Priceline Pharmacy 8 km),
    "supermarket" 93 (→ 409 km), "post office" 100 (→ Elsternwick 9 km), "restaurant" 100
    (→ 8 km), "hospital" 100 (→ Maroondah 26 km): distances rise in every list.
  - README fixture note updated.
  - Deployed: "Hosted web app" and "Web client checks" both success on `5df817c`; live
    `build.json` sha `5df817c`. Live app, fresh profile at 360×740, position in the CBD:
    "pharmacy" 100 capped, distances rise: Flinders Street Station Pharmacy 270 m,
    Elizabeth Pharmacy 400 m, Priceline Pharmacy 410 m … Edgewater Boulevard Pharmacy,
    Footscray 7.6 km; "supermarket" 93, rise: Tan Hung Asian Supermarket 330 m, Mr. Rhino
    880 m, Crown Asian 1.0 km … Tiën Dat Supermarket, Robinvale 410 km; "kmart" 82, rise:
    Melbourne 470 m, Richmond 3.7 km, Princes Hill 4.6 km … Mildura 475 km; "post office"
    102 capped: plain tracks first (Post Office Track 84.3 km, Post Office Road 155 km),
    then the post offices by distance (Flinders Lane 350 m … Preston South 8.5 km);
    "bendigo" 106 capped: town Bendigo first (City · Victoria, 132 km), then Bendigo Bank
    branches 550 m, 1.6 km … Wonthaggi 103 km. No page errors. Viewed the pharmacy list.
    Plain places (tracks, roads, towns) keep their match-quality order; shops alone are
    nearest first.
- Pass 202, brand searches and the first pharmacy result on the new nearest-first order,
  fresh profile at 360×740 with position in the CBD (25 Dec 2026, live `5df817c`): no bug.
  - "hungry jack's": 100 capped, distances rise: Melbourne 410 m, Melbourne 970 m …
    Wangaratta 201 km. "7-eleven": 100 capped, rise: Melbourne 130 m, 190 m … Chadstone
    14.4 km. "woolworths": 100 capped, rise: Woolworths Metro Melbourne 400 m, Woolworths
    Melbourne 670 m … Doncaster East 18.5 km.
  - "mcdonalds": 107 capped, first McDonald's Melbourne 220 m and 410 m; the list also
    holds the plain track "Jim McDonalds Road, Track · Victoria 289 km", the only reason
    the distances do not rise from top to bottom (plain places keep their match order).
  - "k hub": 27, distances rise: "Kensington Compost Hub, Community centre, Kensington
    4.7 km", "Hub, Restaurant, St Kilda West 5.0 km" … last "K Hub (Kmart), Department
    store, Swan Hill 303 km". Under the nearest-first rule the nearer places whose name
    has a word starting with "k" and the word "hub" come before the K Hub stores; the
    multi-word match is the one added in pass 171.
  - First "pharmacy" row (Flinders Street Station Pharmacy, 270 m) opens the plan sheet:
    "Flinders Street Station Pharmacy / Pharmacy, Melbourne · 270 m from you", "360 m /
    about 1 min", no-freeways note and the elevation block. Viewed the screen. No page
    errors.
- Pass 203, the Data panel after the new build and a kmart search, fresh profile at
  360×740 (25 Dec 2026, live `5df817c`): no bug.
  - "kmart" gave 82 results; Cancel closed the list and the chips came back.
  - Data panel: "Fuel prices are 1 day old." / "Prices are a snapshot, about a day behind
    the pump." / "Timetable is valid to 21 Mar 2027." / "Checked just now." / "You have
    the latest saved data." / "Check for updates" / "Saved copy 13 files, 45.9 MB — The
    app, map data and timetable kept on this device, so Koro Maps still opens offline." /
    "Clear and save a new copy".
  - Cache `michi-shell-9d341a034ad8` — the same name the local build wrote for `5df817c` —
    held 13 files: the two app bundles, the map worker, favicon, fuel prices, Melbourne
    streets, vehicles, 4WD tracks, addresses, basemap, contours and elevation. The shop
    file is not in the cache at this point (it loads from the network on the first
    search; the full saved copy of 31 files was checked in pass 172). Viewed the panel. No
    page errors.
- Pass 204, the whole result list is nearest first, only an exact town name stays on top,
  and the multi-word shop match is tighter (25 Dec 2026): code change in
  `rankDestinations` and `poiMatch`.
  - Before, plain places (streets, towns, trails, addresses) ranked by match quality
    before distance and merged with the shop list by that rule, so "post office" showed
    "Post Office Track 84.3 km" and "Post Office Road 155 km" ahead of the post office
    350 m away, and "mcdonalds" placed "Jim McDonalds Road" 288 km inside the list.
  - Now every result — street, town, trail, address, shop or service — sorts by distance
    (name breaks ties) and the caps (7 plain, 100 shops) keep the nearest. Only a town
    whose name is exactly the query ("Bendigo", "Ballarat", "St Kilda") stays at the top.
  - Multi-word shop match: in the fallback where each word starts a word in name, brand
    or locality, a word shorter than three letters must now be a whole word. "k hub" finds
    the 15 K Hub (Kmart) stores only (Woodend 63.6 km … Swan Hill 302 km) and no longer
    "Kensington Compost Hub" or "Hub" the restaurant. "kmart mildura" and "kmart mil"
    (Mill Park, Mildura) and "k hu" still work.
  - Tests (`client/tests/pois.test.ts`): new test for "post office" (two post offices then
    "Post Office Track" 76 km away, all rising), "bendigo" (town first, then banks nearest
    first), "k hub" (two K Hub stores only; `poiMatch` of "Kensington Compost Hub" is
    null); "kmart mil" added to the name-plus-town test. Kmart, category and other tests
    unchanged and passing.
  - `node --test tests/pois.test.ts tests/cars.test.ts tests/addresses.test.ts
    tests/map.test.ts tests/invite.test.ts`: 35 pass, 0 fail. `npm run build`: ok, sw.js
    caches 31 files. Real fixture check at the CBD point: "post office" 102 rising
    (Flinders Lane 380 m … Post Office Road 155 km), "mcdonalds" 107 rising (McDonald's
    149 m … Jim McDonalds Road 288 km), "k hub" 15 all K Hub (Kmart), "bendigo" 106
    (town Bendigo 132 km first, then Bendigo Bank 314 m, 1.26 km …), "kmart" 82 rising,
    "pharmacy" 100 rising. README search note updated.
  - Deployed: "Hosted web app" success on `c21c289`; live `build.json` sha `c21c289`.
    Live app, fresh profile at 360×740, position in the CBD: "post office" 102 capped,
    distances rise from Flinders Lane 350 m, Bourke Street 430 m, GPO 820 m … to Post
    Office Track 84.3 km and Post Office Road 155 km; "k hub" 15, all "K Hub (Kmart)",
    Woodend 64.2 km, Seymour 89.3 km, Castlemaine 107 km … Swan Hill 303 km; "bendigo" 106
    capped, town Bendigo first (City · Victoria, 132 km), then Bendigo Bank 550 m, 1.6 km,
    rising to West Bendigo 134 km and North Bendigo 135 km; "mcdonalds" 107 capped, rising
    from McDonald's 220 m to Jim McDonalds Road 289 km; "kmart" 82, rising from Melbourne
    470 m to Mildura 475 km. No page errors. Viewed the kmart list.
- Pass 205, national and regional parks, other protected areas and peaks added to the
  searchable shop file (25 Dec 2026): data rebuild, script change.
  - Cause: `scripts/fetch-victoria-pois.py` read only nodes and ways and only shop,
    amenity, tourism, leisure, healthcare and office tags. You Yangs Regional Park,
    Grampians (Gariwerd) National Park and Wilsons Promontory National Park are mapped as
    relations with `boundary=protected_area` (+ `leisure=nature_reserve`), and peaks are
    `natural=peak` nodes; none were collected, so "you yangs" found only a medical clinic.
  - Script: `natural=peak` nodes join as "Peak". `boundary=protected_area` and
    `boundary=national_park` (nodes, ways and relations) join with labels Marine park,
    Wilderness, Regional park, State park, National park or Reserve; zones that are not
    places to drive to (remote and natural areas, reference areas, natural catchment
    areas, heritage rivers, education areas, "Other") are left out. Park names are tested
    before "National Parks Act" in the title, so You Yangs is a Regional park, not a
    National park. Relations are read in two extra passes: member way/node points are
    averaged to give the park's place; locality is the nearest town as for the other rows;
    the same 150 m merge, caps and 1 m rounding apply.
  - Rebuilt from `/tmp/victoria-4wd.osm.pbf`: 1,293 protected-area relation candidates;
    75,989 rows (was 72,235), 4.73 MB raw, 1.37 MB gzipped (was 1.30 MB); 175 categories.
    New: Peak 2,426, Reserve 3,300, National park 54, Regional park 35, Marine park 31,
    State park 24, Wilderness 22. Kmart rows still 82 (66 Kmart, 15 K Hub, 1 Kmart Garden
    Centre). "You Yangs" rows: You Yangs Regional Park (Regional park, Lara) at
    -37.9508, 144.39273 and You Yangs Medical Clinic.
  - Data check at the CBD point (streets, towns, trails and shops together): "you yangs"
    2 rows — You Yangs Regional Park (Regional park, Lara) 52.3 km, then You Yangs
    Medical Clinic 54.0 km; "wilsons prom" 6 rows, rising: Wilsons Prom Cafe & Pizza
    155 km, Wilderness Zone 173.6 km, Marine Park 177.1 km, National Park 177.6 km,
    Marine Reserve 181.1 km, Marine National Park 188.1 km; "dandenong ranges" 10 rows
    with Dandenong Ranges National Park (National park, Olinda) 34.8 km and Botanic
    Gardens (Reserve, Olinda) 36.1 km; "grampians" 28 rows with Grampians (Gariwerd)
    National Park and "twelve apostles" gives Twelve Apostles Marine National Park
    188.4 km, then The Twelve Apostles 188.5 km. "hanging rock" unchanged.
  - README fixture note, data table row and the Pages workflow step name updated.
    `node --test tests/pois.test.ts tests/cars.test.ts tests/addresses.test.ts
    tests/map.test.ts tests/invite.test.ts`: 35 pass, 0 fail. `npm run build`: ok, sw.js
    caches 31 files.
  - Deployed: "Hosted web app" success on `3d51d21`; live `build.json` sha `3d51d21`; live
    `app/fixtures/victoria-pois.json.gz` 200, 1,373,078 bytes. Live app, fresh profile at
    360×740 with position in the CBD: "you yangs" 2 results — "You Yangs Regional Park /
    Regional park, Lara / 52.7 km" first, then "You Yangs Medical Clinic / Medical centre,
    Lara / 54.3 km"; the park's plan sheet reads "Regional park, Lara · 52.7 km from you",
    "64.8 km / about 44 min / Uses 44.6 km of freeway…" with the elevation block (Climb
    134 m, Descent 94 m, Steepest 8%, High point 64 m). "wilsons prom" 6 results, rising:
    Wilsons Prom Cafe & Pizza 155 km, Wilderness Zone 173 km, Marine Park 177 km,
    National Park 177 km, Marine Reserve 181 km, Marine National Park 187 km. "grampians"
    28 results, rising: Grampians Way Reserve (Park, Caroline Springs) 22.2 km first,
    Grampians National Park (Mirranatwa Lot 188) 228 km and Grampians (Gariwerd) National
    Park (Halls Gap) 232 km in the list. "kmart" still 82, rising from Melbourne 470 m to
    Mildura 475 km. No page errors. Viewed the results and plan screens.
- Pass 206, petrol stations closed on arrival are left out of the fuel stops and shown as
  closed (25 Dec 2026): design limit "stale fuel prices / no open check" partly fixed.
  - Data: `scripts/fetch-victoria-pois.py` writes `opening_hours` as an optional seventh
    value for rows tagged `amenity=fuel`. Rebuilt fixture: 75,989 rows (same as pass 205),
    304 rows carry hours (of 1,570 named fuel stations in the extract); 287 of the 1,749
    price-list stations match an OSM fuel station within 80 m.
  - New `client/src/data/hours.ts`: reads the simple OSM forms (24/7, 24 hours, day
    ranges, HH:MM-HH:MM, overnight spans, several spans a day, days off); rules it cannot
    read (public holidays, months, sunrise-sunset, appointments) are ignored, and when no
    rule is readable the answer is null (station counts as open).
    `matchStationHours` pairs each price-list station with the nearest OSM place with
    hours within 80 m.
  - `pois.ts`: `Poi.oh` (opening hours) read from the seventh value; rows of 6 or 7 values
    accepted. `fuel.ts`: `planFuel` takes `{ departMs, stationHours }`; arrival time at a
    station is depart + route time × distance along / total; each candidate gets
    `open: true | false | null` and `arriveMs`; stations with `open === false` are kept
    out of the gaps, the cheapest price and the stops, listed in `FuelPlan.closed`, and
    when no open station is left the failure says "Every station … is closed when you
    arrive".
  - UI: `MapScreen` loads the shop list when a car plan exists (it carries the hours) and
    passes the hours to `planFuel`. `DriveSheet`: each planned stop shows "Open when you
    arrive (about HH:MM)" when its hours say open; under the fuel block a line
    "Closed when you arrive, so left out of the stops: name (about HH:MM), …" lists up to
    3 closed stations. Arrival time is worked out when the plan is made (leave now, no
    stops, no traffic).
  - Tests: new `client/tests/hours.test.ts` (3 tests: simple forms incl. overnight and
    days off; unknown text is not guessed; station pairing); new fuel test: a cheaper
    station closed at arrival is skipped, the open one chosen, listed as closed, not
    called cheapest, and the all-closed failure message. `node --test
    tests/hours.test.ts tests/fuel.test.ts tests/pois.test.ts tests/imports.test.ts
    tests/service-worker.test.ts`: 33 pass, 0 fail. `npm run build`: ok, sw.js caches 31
    files. README updated (feature, limits and fixture note). Live app check follows
    after deploy.
  - Deploy note: the first deploy `e1764d8` did not boot. The new hours-loading effect in
    `MapScreen` read `activeCar` before its `useMemo` line, so React threw "Cannot access
    'Er' before initialization" and the page stayed blank. Fixed in `ec2265f` by moving
    the effect below `activeCar`. The tests and build had passed because the build does
    not type-check. All live checks below are on `ec2265f` or `1b0e7d7`.
  - Live check (25 Dec 2026, 21:56–22:03 Melbourne time; fresh browser profile with a
    test car: 30 L tank, 9.5 L/100 km, needs P98; the browser clock set to Melbourne):
    - Kmart Mildura, 540 km: the plan shows "Closed when you arrive, so left out of the
      stops: EG Ampol Niddrie (about 22:05), Ampol Red Cliffs (about 03:11)"; the stop is
      BP Wycheproof (276 km along, 26.2 L, $61.03). BP Wycheproof has no OSM hours, so no
      "Open when you arrive" line is shown for it.
    - K Hub (Kmart) Portland, 300 km: the caption lists United Yarraville (about 22:03),
      Ampol Warrnambool West (about 00:43) and Alexander C Stores Portland (about 01:43);
      the stop is MATTHEWS CAMPERDOWN (189 km along, 18.0 L, $35.66).
    - K Hub (Kmart) Hamilton, 259 km: "One full tank covers this drive" (0.9 L left, below
      the reserve). With `1b0e7d7` the closed caption is now hidden when there is no stop
      and no failure; before that change it listed stations "left out of the stops" on a
      drive with no stops. With a 20 L tank the stop is AMPOL FOODARY BEAUFORT (160 km
      along, 15.2 L, $34.64).
    - "Open when you arrive" line: none of the real stops picked had OSM opening hours, so
      this was checked with a test-only copy of the fixture where the BP Wycheproof site
      carries 24/7 (served by request interception, not deployed): the stop showed "Open
      when you arrive (about 00:47)" under its details, with the closed caption above.
      The deployed fixture is unchanged.
    - No page errors after `ec2265f`. The stop-skip logic (a closed cheaper station not
      used, a closed-only plan giving the "closed when you arrive" failure) is checked by
      the unit test only; no natural drive in these runs needed to skip a chosen stop.
- Pass 207, opening hours read public holidays, dates, sunrise/sunset and comma rules
  (25 Dec 2026): the first design limit I listed as fixable in code.
  - `client/src/data/hours.ts`: `isOpenAt(openingHours, when, place?)` now also reads
    listed Victorian public holidays (from `fares.ts`; `PH off`, `PH 10:00-14:00`, and
    mixed selectors such as `PH,Su 08:00-20:00` / `PH,Mo-Su 07:00-22:00` as three
    stations in the real data write them), month-day dates (`Dec 25 off`,
    `Dec 30-Jan 2 off`, `Dec 24 08:00-12:00`), sunrise/sunset spans with an optional
    offset worked out from the station's latitude and longitude, and rules joined by a
    comma when the part does not read as one rule
    (`Mo-Fr 05:00-22:00, Sa-Su 06:00-21:00`). On a listed public holiday the PH rules
    replace the weekday rules. After the built-in holiday list ends (29 Mar 2027) an
    "off" PH rule gives null (not known) instead of guessing.
  - `fuel.ts` passes each station's coordinates to `isOpenAt` so sunrise/sunset can be
    worked out. 24:00 spans stay the end of the day (a mod-1440 bug that made `24/7`
    closed was fixed by the tests).
  - Real data: of 287 matched stations, the two still unreadable at Mon 28 Dec noon are
    comma-separated rules, now read; 3 stations carry PH rules, all parsed. The 2 that
    were unreadable before (BP Trafalgar, EG Ampol Cobram) now read.
  - UI: under the stops, a note names any planned stop with no tagged hours: "Opening
    hours not tagged for: … These stops count as open." (DriveSheet).
  - Tests: `hours.test.ts` gained the holiday, date and sunrise/sunset cases and the
    comma-rule and mixed-PH-selector cases. `node --test tests/hours.test.ts
    tests/fuel.test.ts tests/pois.test.ts tests/imports.test.ts`: 30 pass.
- Pass 208, Lucky Dip: a random place from past trips, on the web app and the iPhone
  app (25 Dec 2026). Local only: no group drives, no account sync, no shared drives,
  no stop voting and no cloud copy of Home/Work.
  - Web data `client/src/data/visits.ts`: a visit is a destination a trip was planned
    to. Kept in localStorage (`michi.visits.v1`), newest first, capped at 60 places;
    planning the same place again counts up and moves it to the front.
    `luckyDip(visits, random, nowMs, excludeId?)` gives each place one share per
    planned trip plus one share when the last trip was within 30 days, and leaves out
    the place just shown when another exists. `recordVisit`, `parseVisits` (strict),
    `visitToDestination`, `VISIT_KIND_LABEL`.
  - Web UI: a "Lucky Dip" chip with a die icon in the map chips opens `LuckyDipDialog`:
    the place name, kind, how many times it was planned and when, with "Close",
    "Spin again" and "Plan trip". "Plan trip" uses the normal
    `chooseDestination` path, so the route, fuel and PT logic are unchanged. With no
    past trips the dialog says to plan a trip first. A destination is recorded when a
    trip plan is opened for it (not when a stop is added).
  - iPhone: new `ios/KoroMaps/Core/LuckyDip.swift` with `PastVisit`, the pure
    `LuckyDip.record/weights/pick` rules and `VisitStore` writing
    `Application Support/Michi/visits.json` (`AppPaths.visits`). `MapScreen` records a
    visit when search, a saved Home/Work chip or a long-press on a saved place opens
    its route preview, adds a "Lucky Dip" chip beside Home and Work, and opens the same
    route preview for the pick; with no past trips it shows a Lucky Dip notice.
    `KoroMapsTests/LuckyDipTests.swift` adds 5 tests (record/count/cap, file round
    trip, damaged file, weights, spin again).
  - Checks: `node --test tests/hours.test.ts tests/visits.test.ts tests/fuel.test.ts
    tests/pois.test.ts tests/imports.test.ts tests/service-worker.test.ts`: 37 pass,
    0 fail. `npm run build`: ok. iOS compile is checked by the `iOS unsigned IPA`
    workflow `compile` job after the push; Swift tests were not run here (no Swift
    toolchain or Mac in this machine).
  - Live check (25 Dec 2026, 22:07–22:20 Melbourne time, live sha `8e8bc55` then `842b1ad`, fresh
    browser profiles, no page errors):
    - With no past trips: the Lucky Dip chip opens the dialog "Lucky Dip picks a random
      place from your past trips. Plan a trip to a place first, then come back and
      spin." with Close focused; Close and Escape both close it.
    - Planning Kmart Mildura wrote one visit to `michi.visits.v1` (`Kmart`, count 1).
      Lucky Dip then showed "Kmart · Shop or service · Department store, Mildura ·
      Planned once, last on 25 Dec 2026." with "Close", "Spin again" and "Plan trip"
      (Plan focused). "Plan trip" opened the Kmart drive sheet and the count became 2.
    - Seeded two visits (Kmart count 3 older than 30 days, K Hub (Kmart) count 1 an hour
      ago): six picks alternated Kmart / K Hub (Kmart) on every "Spin again", so the place
      just shown is left out when another exists.
    - After the label change to "Plan trip" (`842b1ad`) the three buttons fit on one row.
      The CSS-only change (`8589b8a`) gave the row smaller side padding and a 14 px font:
      on the live `8589b8a` the three buttons measured 85 x 48, 90 x 48 and 85 x 48 px at
      360 px wide, so every label sits on one line.
  - iPhone compile: Swift was not compiled on this machine (no toolchain or Mac). The
    `iOS unsigned IPA` workflow ran for `8e8bc55`: asset-check succeeded, the `compile`
    job (`xcodebuild build-for-testing`) was first not given a macOS runner ("The job was
    not acquired by Runner of type hosted even after multiple attempts", GitHub macOS
    capacity), and after a rerun it succeeded on 25 Dec 2026 at 12:30 UTC, so the app and
    `LuckyDipTests` compile. The Swift tests were not run (no simulator job); the Lucky
    Dip chip, the notice and the route preview on a phone were not seen.
- Pass 209, small parks, creeks and a chunked road-graph build (25 Dec 2026): the fixes
  that are possible in code from the "missing map details / freezes" limit list.
  - Basemap (`scripts/build-victoria-basemap.py`, new `victoria-basemap.pmtiles`
    19,237,540 bytes = 18.35 MB, was 15,004,376 bytes): parks are read from 1 ha (was 5 ha)
    and drawn from 2 ha (was 10 ha): 66,156 park polygons in the file (was 34,539; 63,282
    dropped under 1 ha). Creeks (`waterway=stream`) are read: 227,109 stream ways; they
    are in the `rivers` layer with `class = stream` at zoom 10 only, and rivers/canals
    carry `class = river`. `test-victoria-basemap.py /tmp/basemap-new.pmtiles`: PASS
    (water 24,297, parks 181,642, rivers 305,594, roads 656,312 features; max gzip tile
    478 KB; z10 Port Phillip Bay and Otways tiles carry river and stream features).
    Rebuild took 322 s (OSM prep 145 s, tiles 172 s). Buildings and house numbers are
    still not drawn: they would need street-zoom tiles for the whole state and a much
    larger file.
  - Web map (`client/src/map/style.ts`, `tests/mapview.test.ts`): the rivers layer draws
    only `class = river`; a new `basemap-streams` line layer draws `class = stream` from
    map zoom 12 (width 0.4 at 12, 1.2 at 14, 2.2 at 17; 60% opacity; same theme colour as
    rivers, repainted with the theme). Basemap layers 12 → 13.
  - Road graph freeze (`client/src/data/network.ts`): `buildGraph` is now a thin loop
    over a `graphBuilder`; new `buildGraphChunked(features, options, chunk = 500)`
    yields to the browser after every 500 road ways (`scheduler.yield` when the browser
    has it, else a `MessageChannel` message; `setTimeout 0` in Node).
    `MapScreen.ensureFullGraph` (the car graph for long trips) uses it, so the page keeps
    painting and taking taps while the state road graph is built. New test in
    `tests/network.test.ts`: the chunked build gives the same node count, adjacency size,
    distance, duration and route shape as the single-step build on the Melbourne fixture.
    Live measurement (`fd7b101`, Melbourne to Kmart Mildura with a 30 L P98 car, phone
    viewport): 26 main-thread tasks over 50 ms while the plan worked, longest 1.41 s,
    total 8.48 s; the theme toggle answered in 34-110 ms in the 3 samples taken while the
    plan was still working, and the route and fuel plan came out complete with no page
    errors. Stalls remain from reading the 94 MB road file (`response.json()`) and the
    route search; removing them needs a Web Worker, which is not done.
  - Tests: `node --test tests/network.test.ts tests/mapview.test.ts tests/hours.test.ts
    tests/visits.test.ts tests/service-worker.test.ts`: 27 pass, 0 fail before the last
    chunk-size change; after it the chunked-build test and the heavy "real fixtures" test
    (226 s in this VM) pass and `npm run build` is ok. Live check: Edinburgh Gardens
    route on the phone viewport with no page errors; zoomed basemap shows small parks and
    creeks. Old vs new z10 tiles: Melbourne CBD parks 247 -> 965 features, rivers 68 ->
    489 (river and stream); Port Phillip Bay parks 154 -> 427, rivers 14 -> 243; Otways
    parks 111 -> 163, rivers 23 -> 276.
  - Not fixed from the same list (and why): live traffic ETAs need a paid traffic feed;
    4WD track grades, gates and seasonal closures depend on OpenStreetMap tags and land
    manager notices; iPhone push delivery needs a physical phone with HTTPS and a relay
    account (still untested); satellite SOS is an Apple system service with no app API,
    so Koro Maps can only give the person a message to share; the 94 MB road file and the
    per-drive graph stay in memory (chunking removes the freeze, not the size); iOS
    background GPS uses battery while a track records with the screen locked.
- Pass 210, the stale one-tank warning after a stop plan is shown (25 Dec 2026, live
  `57d9837`): fixed the observation left open in pass 155. In `DriveSheet.tsx`, when
  `stopsAccepted` is true and the plan has stops, the amber `.fuel-warn` block ("One tank
  is not enough" with the tank size) is replaced by a `.fuel-ok` line: "One tank is not
  enough, so the plan adds 1 fuel stop on the way." (or "N fuel stops"). The amber block
  and its "Show the fuel stop plan" button still show when no stop plan is shown yet.
  Live check at 360×740, 2019 Toyota 86 (P98, 9.5 L/100 km, 30 L) from Melbourne to Kmart
  Mildura: before accepting, the alert offered "Plan the stops" and the sheet had the
  amber block; after clicking "Plan the stops", `.fuel-block .fuel-warn` was empty,
  `.fuel-ok` read "One tank is not enough, so the plan adds 1 fuel stop on the way.",
  the stop list showed BP Wycheproof, the buy line read "Fuel bought on the way: $61.03.
  The car starts on a full tank.", and the footer returned to "Invite friends to this
  drive". No page errors. `npm run build` ok. The other open observation (road bike
  "Off-road" label) was already changed to "Sealed paths" in an earlier pass.
- Pass 211, remove a saved Home or Work (25 Dec 2026, live `1b8bb9c`): fixed the
  pre-existing limit noted in pass 174 (no control to remove a saved Home or Work).
  - `client/src/screens/MapScreen.tsx`: new `removeSavedPlace(slot)` clears the slot in
    state, saves it with `savePlaces` and pushes the places section to the account with
    `pushSyncSection('places', next)` (same path as saving; blocked while sync is locked,
    like saving). A saved slot now shows as a pill (`.saved-pair`): the chip opens the
    drive, and a 44x48 px × button beside it has `aria-label="Remove Home (<name>)"` (or
    Work) and `title="Remove Home"`. When a slot is empty the chip stays "Add Home" /
    "Add Work".
  - `client/src/styles/app.css`: `.saved-pair` (48 px pill, surface, shadow, pointer
    events on), transparent inner chip without its own shadow, `.saved-pair__remove`
    with a left border, hover, pressed and focus-visible states.
  - Live check at 360x740 (`1b8bb9c`, seeded `michi.places.v1` with Home Edinburgh Gardens
    and Work Kmart): two pills Home (126x48, x16-142) and Work (122x48, x150-272); remove
    buttons 44x48, labels "Remove Home (Edinburgh Gardens)" and "Remove Work (Kmart)", no
    page overflow. Clicked Remove Home: chips "Add Home" + Work pill, `michi.places.v1`
    home null, work kept. Reloaded: Add Home stayed and home stayed null (removal
    persists). Clicked the Work chip: drive plan opened for Kmart. With Work only,
    clicked Add Home: search placeholder "Search for your home"; chose Edinburgh Gardens;
    closed the plan: pills Home and Work both shown (right edge 272), `michi.places.v1`
    home restored (real POI fields). Clicked Remove Home and Remove Work: chips
    "Add Home", "Add Work", hint "No saved places yet. Add Home and Work once and they
    appear here, on every route.", `michi.places.v1` `{home:null,work:null}`, no page
    errors. Screenshots viewed (`saved.png`, `removed.png`, `resaved.png`, `none.png`).
  - Not tested: removal syncing to a second device through a relay account (the live
    copy has no relay); the code sends the empty slot the same way a save is sent.
  - `npm run build` ok. No data logic changed, so the test suite was not rerun.
- Pass 212, map chips read as buttons (25 Dec 2026, live `42cec18`): fixed an
  accessibility problem found while checking pass 211. The map chips were
  `<button role="listitem">` inside `role="list"`, so a screen reader heard "list item",
  not "button", and `getByRole('button', { name: 'Add Home' })` did not find them.
  - `client/src/screens/MapScreen.tsx`: removed `role="list"` from `.chips` and
    `role="listitem"` from every chip and from the `.saved-pair` wrappers; the chips are
    plain buttons again (no other screen used these roles).
  - Live check at 360x740 (`42cec18`, Work saved): buttons found by role and exact name
    — "Add Home" 1, "Work" 1, "Remove Work (Kmart)" 1, "Public transport" 1, "Safety" 1,
    "Lucky Dip" 1; list items 0, lists 0. Clicked by role: Public transport became
    "Public transport on" with aria-pressed true and back to false; Lucky Dip opened its
    dialog ("Lucky Dip picks a random place from your past trips…"); Safety opened the
    Safety sheet; Add Home put "Search for your home" in the search box. No page errors.
  - No visual or CSS change; `npm run build` ok; no data logic changed, so the test
    suite was not rerun.
- Pass 213, Lucky Dip retest on the live app (25 Dec 2026, live `39b3d15`): two bugs
  found and fixed, one flow confirmed clean.
  - Clean: with three seeded past trips (Ballarat x3 10 days ago, Edinburgh Gardens x1
    100 days ago, Kmart x2 5 days ago), the Lucky Dip dialog at 360x740 showed title
    "Lucky Dip", body "A random pick from your past trips.", place "Ballarat", kind
    "Town", meta "Planned 3 times, last on 16 Dec 2026.", aria-modal true, focus on
    "Plan trip"; the three buttons fit one row (Close 40-125, Spin again 135-225, Plan
    trip 235-320, all 48 px high). Seven spins in a row never repeated the place just
    shown: Ballarat, Kmart, Ballarat, Edinburgh Gardens, Kmart, Ballarat, Kmart. "Plan
    trip" closed the dialog, opened the drive plan and counted the visit up (Ballarat
    x3 -> x4, moved to the front of `michi.visits.v1`). Reopening showed the updated
    count.
  - Bug 1, fixed: after "Plan trip" the drive sheet caption read "Park · 0 m from you"
    for a Lucky Dip pick, because `visitToDestination` carries no distance. In
    `MapScreen.planLucky`, the destination now gets
    `distance: metresBetween(ORIGIN, [lng, lat])`; the same fallback is added in
    `pickSavedPlace` for a saved Home or Work stored without a distance. Live after the
    fix (`39b3d15`): Lucky Dip pick Edinburgh Gardens -> "Edinburgh Gardens", "Park ·
    3.4 km from you"; saved Home Ballarat with no stored distance -> "Town, Victoria ·
    103 km from you". Focus after planning moved to "Close drive plan".
  - Bug 2, fixed: closing Lucky Dip with Escape or Close left focus on the page body
    instead of the button that opened it. `closeLucky` now focuses the Lucky Dip chip
    (`luckyChipRef`) on the next frame. Live after the fix: after Escape and after the
    Close button, focus was on BUTTON "Lucky Dip" (`chip chip--lucky`), dialog closed.
  - Live checks had no page errors. `tests/visits.test.ts` (2 tests) pass; `npm run
    build` ok.
- Pass 214, Safety sheet and SOS retest on the live app (25 Dec 2026, live `abeea4c`):
  the SOS flow worked; one focus bug found and fixed.
  - Home view at 360x740: subtitle "Emergency SOS and the offline field guide", the
    "Call 000" link, six presets (Snake bite, Crash or injury, Stranded or bogged, Lost or
    off-track, Medical heat or water, General after a 3-second countdown), the "Got an
    SOS code?" box with placeholder "K1.… or paste the message", focus on "Close safety".
    Screenshot viewed (safety-home.png).
  - Chose preset 4 (Lost or off-track) with position -37.8136, 144.9631: "SOS active ·
    Lost or off-track", warning "Nothing has been sent yet…", Started "Sat 26 Dec 2026
    at 00:43" (Melbourne time), Elapsed "under 1 minute", Code expires "Mon 28 Dec 2026
    at 00:43 (in 48 h 0 min)", Position "-37.81360, 144.96310 (±0 m)", Elevation "about
    33 m", Battery "85%"; code "K1.AQRrLnL4_b8CoAij9hwAIVUw" (27 chars); breadcrumbs 1,
    updates every 30 s; stored keys `michi.sos.active.v1` and `michi.sos.trail.v1`.
    "Copy SOS code" put the same code on the clipboard; "Copy message" put "SOS - Lost or
    off-track. I need help. Position: -37.81360, 144.96310 Time: Sat 26 Dec 2026 at
    00:43 (Melbourne time). Elevation: about 33 m. Phone battery: 85%. Koro Maps SOS
    code: K1.AQRrLnL4_b8CoAij9hwAIVUw Open on a map: https://…/app/#sos=K1…" and flashed
    "Copied the SOS message.". Screenshot viewed (sos-active.png).
  - Reload: map showed "Your Lost or off-track SOS is still active. Open it."; opening
    it showed the same code and facts. "End SOS" asked "End this SOS? …"; "Keep SOS
    active" kept it; confirming "End SOS" returned to "Emergency SOS" and removed both
    storage keys.
  - Bug, fixed: closing the Safety sheet with Escape left focus on the page body. In
    `MapScreen`, `openSafety` now records the focused element, and closing Safety puts
    focus back on it if it is still in the page, else on the Safety chip; when Safety was
    opened from the drive plan footer, the returned drive plan focuses "Close drive plan".
    Live after the fix (`abeea4c`): chip -> Escape and chip -> "Close safety" left focus
    on BUTTON "Safety" (`chip chip--safety`); drive plan -> footer Safety -> Escape
    returned to the drive plan ("Edinburgh Gardens") with focus on BUTTON "Close drive
    plan" inside the sheet. No page errors.
  - `npm run build` ok; no data logic changed, so the test suite was not rerun.
- Pass 215, "Got an SOS code?" receive flow retest on the live app (25 Dec 2026, live
  `abeea4c`): no bug found, no app change.
  - Invalid code "K1.AAAA" in the Safety "Got an SOS code?" box: error "That is not a
    Koro Maps SOS code. Check the code and try again.", stayed on the Safety home view,
    input kept "K1.AAAA", focus stayed in the input.
  - Pasted the whole share message from pass 214 (not just the code): decoded and opened
    "SOS received / Lost or off-track", "Lost or off-track · sent 7 min ago", warning
    "Stop and stay where you are if it is safe. Keep the phone warm and share this SOS
    code. Stay visible in an open spot.", Sent "Sat 26 Dec 2026 at 00:43", Status "Active
    for 47 h 53 min more", Position "-37.81360, 144.96310", Elevation "about 33 m",
    Battery "85%", buttons "Copy coordinates", "Open the Stay put or walk out guide",
    "Close this SOS". "Copy coordinates" put "-37.81360, 144.96310" on the clipboard.
    Screenshot viewed (received-active.png).
  - Opened the "Stay put or walk out" guide from received SOS: back button shown, title
    "Stay put or walk out / Signalling and survival"; Escape stepped back to the
    received SOS (sheet stayed open).
  - Expired code (made here: 3 days old, Snake bite, -37.8, 144.96, 120 m, 55%):
    "Snake bite · expired", warning "This code is older than 48 hours. Treat the
    position as a last known position. …", Sent "Wed 23 Dec 2026 at 00:51", Status
    "Expired (older than 48 hours)", Position "-37.80000, 144.96000", Elevation "about
    120 m", Battery "55%". Screenshot viewed (received-expired.png).
  - Deep link `app/#sos=K1…` in a fresh tab opened the Safety sheet with the received
    SOS (same facts, hash cleared from the address). No page errors in either tab.
- Pass 216, device location as the map position, and routes that start from My location or a
  chosen place (25 Dec 2026, live `1a196ce`): the web app used the fixed Melbourne CBD point
  (`ORIGIN`) for the blue position dot, every search distance and every route start. Now:
  - `MapScreen.tsx`: watches `navigator.geolocation` (throttled to 15 m moves) into `myLoc`;
    `origin` is the chosen start place, else `myLoc`, else `ORIGIN`; `originLabel` is the place
    name, "My location" or "Melbourne CBD". All route calls (car, bike, walk, public transport),
    search ranking (`rankDestinations`), live PTV check, invite/group distances, Lucky Dip and
    saved-place distances use the current start instead of `ORIGIN`. The first real GPS fix
    replans an open drive that started from the default; later fixes do not move the start of
    an open route. New `applyStart(place | null)` sets the start, updates the open
    destination's distance and replans when a drive is open; `startFromHere()` makes the open
    destination the start, clears the destination/stops and focuses the search box for "Where
    to?"; `closePlan` resets the start to My location. Search box placeholder "Search for a
    start point" and Escape/Cancel cancel the start picker.
  - `useMap.ts`: `MapOverlay` gains `me` (free-mode "me" dot at the device position; hidden
    when there is no fix, instead of sitting at the city centre) and `origin` (start pin);
    returns `startPin`. `MapScreen` draws a blue "Start" pin (`.start-pin`) for a chosen start
    or the Melbourne CBD fallback.
  - Map chips: new "From: My location" / "From: <place>" chip (`.chip--from`, aria-label
    "Choose where the route starts. Now: …") opens the start picker. `SearchResults` takes
    `onUseMyLocation` and shows a "Use my location" button while picking a start when a fix
    is known.
  - `DriveSheet.tsx`: header caption reads "from you" only when the start is the device
    position, else "from <start name>"; new "START FROM" row (`My location` or place name,
    `My location`/`Melbourne CBD` reset button when a place was chosen, `Change`) and a "Start
    from this place instead" link that calls `startFromHere`. CSS in `app.css` for
    `.from-row`, `.start-pin`, `.results__start`, `.chip--from`.
  - Live checks at 360x740 (`1a196ce`):
    * Device at Ballarat (-37.5622, 143.8503): blue dot drawn at Ballarat (box x127, y407);
      chip "From: My location"; searching "falls" gave Lal Lal Falls 19.1 km, Sailors Falls
      30.5 km, Trentham Falls 47.0 km (nearest first from Ballarat, not the 84 km from CBD).
      Chose Lal Lal Falls Attraction: plan "Lal Lal Falls", "Attraction, Lal Lal · 19.3 km from
      you", START FROM My location, 23.7 km about 22 min, no start pin, dot shown. Screenshot
      viewed (waterfall-plan.png).
    * "Start from this place instead": plan closed, chip "From: Lal Lal Falls", placeholder
      "Where to?", focus in the search box, start pin shown. Typed "daylesford"; results from
      Lal Lal Falls; chose Daylesford: "Daylesford", "Town, Victoria · 36.2 km from Lal Lal
      Falls", START FROM Lal Lal Falls with My location/Change, 45.4 km about 39 min, start pin
      and dot shown. "My location" replanned to "35.9 km from you", 44.1 km about 32 min, start
      pin gone. Screenshot viewed (from-waterfall.png).
    * "Change" on that plan: placeholder "Search for a start point"; typing "ballarat" showed
      notice "Pick where this route starts." and the "Use my location" button; choosing
      Ballarat replanned "35.2 km from Ballarat", 42.9 km about 30 min, START FROM Ballarat.
      In a second run (destination Lal Lal Falls Hotel, 19.1 km from you, 25.3 km 21 min):
      Change -> Ballarat gave "18.4 km from Ballarat", 20.4 km 20 min, start pin; Change ->
      type daylesford -> "Use my location" -> "19.1 km from you", 25.3 km 21 min, START FROM
      My location, pin gone. Screenshot viewed (start-picker.png: blue "Start" pin on the
      map, notice, "Use my location" button, results with distances).
    * Closing the plan after Ballarat start: chip back to "From: My location", start pin gone,
      dot still shown.
    * Location not granted: no dot, chip "From: Melbourne CBD"; search "lal lal falls" showed
      83.9 km (Lal Lal Falls Scenic Reserve); plan "Reserve, Lal Lal · 83.9 km from Melbourne
      CBD", START FROM Melbourne CBD with only "Change" (no reset button), 105 km about
      1 h 10 min, start pin at Melbourne CBD. "Change" -> type ballarat -> notice, no "Use my
      location" box; Escape cancelled and left the plan as it was. Change -> Ballarat replanned
      "18.3 km from Ballarat", 22.2 km about 20 min, START FROM Ballarat with "Melbourne CBD"
      and "Change". Screenshot viewed (fallback-cbd.png).
    * No page errors in any run. `tests/mapview.test.ts tests/map.test.ts tests/visits.test.ts
      tests/service-worker.test.ts`: 14 pass; `npm run build` ok.
  - Not changed: the iPhone app still starts every route from Melbourne CBD; no Web Worker
    (the first long route still loads the 94 MB road file). The map still opens on the whole
    state view, not centred on the device.
- Pass 217, locate zooms to the device, the compass resets north only, a separate state-view
  button, and Lucky Dip in the empty "Where to?" panel (25 Dec 2026, live `57d00e4`):
  - `useMap.ts`: new `locateMe()` (exposed from `useMap`): when a device position (or live
    guidance position) is known it eases to that position at zoom `max(current, 14.4)`,
    bearing 0 and pitch 0; without a position it falls back to the whole-state view
    north-up. `recentre()` stays as the whole-state view (home bounds, north-up).
    `resetNorth()` now does `jumpTo({ bearing: 0, pitch: 0 })` only.
  - `MapScreen.tsx`: the compass button calls `resetNorth` (aria-label "Compass: point the
    map north") and no longer jumps to the state view. New "All Victoria" pill button
    (`.map-state`, `StateIcon` from `icons.tsx`) under the map tools calls `recentre` with
    aria-label "Show all of Victoria". The locate FAB (`.fab--locate`) is shown whenever
    the device position is known (or the map was panned), calls `locateMe`, and is labelled
    "Centre the map on my location" (or "Show all of Victoria" without a position).
    Clicking the empty "Where to?" box now opens a small bottom panel (`.results--quick`,
    heading "Where to?") with a "Lucky Dip — A random place from your past trips" row that
    opens the Lucky Dip dialog; Cancel/Escape closes it. While that panel is open the chips,
    map tools and bottom controls are hidden; `clearSearch` keeps all the reset logic in
    one place. CSS for `.results--quick`, `.fab--state`; `.map-tools` aligns items to the
    right edge.
  - Live checks at 360x740 (`57d00e4`):
    * Device at Ballarat (-37.5622, 143.8503): initial state view scale "200 km", dot at
      (127, 407), locate button already shown with label "Centre the map on my location".
      Tapping locate eased to scale "200 m" and the dot at (180, 370) (map centre).
      "All Victoria" returned to scale "200 km" and dot (127, 407); locate zoomed in again.
    * Compass: a right-button drag (or Ctrl+drag) starting on open canvas rotated the map
      (needle `rotate(320.24deg)`, `.map-compass--turned` set); tapping the compass
      returned the needle to `rotate(0deg)`, turned class cleared, scale stayed "200 m" and
      the dot stayed at (180, 370). Keyboard rotate (Shift+ArrowLeft x4, 59.9991deg) also
      reset to 0 with the compass. "All Victoria" then returned to "200 km" and dot
      (127, 407). (An earlier drag attempt began on the chips hint card, not the canvas.)
    * "Where to?": clicking the empty search box showed "WHERE TO? Cancel Lucky Dip A
      random place from your past trips", with chips, map tools and bottom controls hidden.
      Cancel restored chips and controls, with the box empty. Clicking the box and then
      "Lucky Dip" opened the Lucky Dip dialog ("Plan a trip to a place first, then come
      back and spin." on a fresh device); closing it restored the map. Typing "lal" after
      that showed the normal results list ("The Peter Lalor Hotel Pub, Ballarat 540 m",
      "Lal Lal Hall Community centre, Lal Lal 19.0 km").
    * No page errors in any run. Viewed screenshots of home, located, quick panel, Lucky
      Dip dialog and rotated map. `npm run build` ok; 14 tests pass (`mapview`, `map`,
      `visits`, `service-worker`).
  - Found while checking screenshots, not fixed yet: at 360x740 the "No saved places yet"
    hint card and chips overlap the centre of the map, so after locate the blue dot at
    (180, 370) sits just under the bottom edge of the hint card. The dot is still drawn;
    plan to offset the locate target below the chips or hide/compact the hint.
- Pass 218, street labels, pins, dot and scale stay in step with the map while it moves
  (25 Dec 2026, live `5ba8681`): the DOM overlays (street labels, route stop labels, friend
  and group pins, draft pin, destination/start pins, the "me" dot and the scale bar) were
  only refreshed on `moveend` in free mode, so while dragging or zooming they stayed at
  their old screen positions and jumped when the movement stopped. `useMap.ts` now
  refreshes them on every `move` event through a requestAnimationFrame throttle (one
  refresh per frame; the frame is cancelled on cleanup). `moveend` still does a final
  refresh. Live checks at 360x740 (`5ba8681`):
  - Device at Melbourne CBD (-37.8136, 144.9631), locate zoomed to "200 m", 4 street
    labels drawn (Russell Street, Queen Street, Lonsdale Street, Flinders Street).
  - With the mouse button still held after a 60 px right and 36 px down drag: the dot moved
    from (180, 370) to (240, 406) (+60, +36), Queen Street from (111, 431) to (171, 467)
    (+60, +36) and Lonsdale Street from (124, 327) to (184, 363) (+60, +36). Russell
    Street left the screen edge (filtered out), and the Flinders Street label that moved
    past the right margin was replaced by its next segment, as designed.
  - After releasing the mouse: the dot and the remaining labels were unchanged from the
    held-drag sample (0, 0 jump).
  - Device at Ballarat: locate from the state view measured mid-ease (dot at (-119, 580)
    while the camera moved, then (180, 370) at rest); a 60 x 36 drag moved the dot by
    (+60, +36) while held, with no change after release. No street labels at Ballarat
    because the DOM labels only use the Melbourne CBD street fixture; Ballarat street names
    come from the basemap tiles.
  - No page errors. Screenshot of the held drag viewed. `npm run build` ok; 14 tests pass
    (`mapview`, `map`, `visits`, `service-worker`).
  - Still open from pass 217: the "No saved places yet" hint card can sit over the centre
    dot after locate at phone size.
  - Docs correction (25 Dec 2026): README said iPhone routes start from Melbourne CBD. The
    iOS code (`RoutePreviewSheet.plan()`) routes from `location.location?.coordinate` and
    waits for a fix when there is none; what it lacks is the start chooser, the chosen
    start, "Start from this place instead" and the start pin. README now says so.
- Pass 219, the located blue dot stays clear of the top chips, the saved-places hint no
  longer covers map tools on small screens, and the All Victoria button fits every size
  (25 Dec 2026, live `7df8816`): started from the open issue in pass 217 (the "No saved
  places yet" hint card covered the blue dot after locate at 360x740).
  - Reproduced on the live app (build `5ba8681`) at 360x740 with the device at Ballarat
    (-37.5622, 143.8503): hint card y302..376, located dot at (180, 370) and
    `elementsFromPoint` at the dot returned `.chips-hint`, not the canvas.
  - Fix (`useMap.ts`, `MapScreen.tsx`, commit `5ae706d`): `locateMe(offsetY)` takes a
    vertical pixel offset and passes `offset: [0, offsetY]` to `easeTo`. `MapScreen`
    computes `locateOffset()` from `.top` bottom + 8 and `.bottom` top - 8 (the middle of
    the clear map band). At 360x740 after locate the dot is at (180, 517), hint card
    y302..376, bottom bar top 658; `elementsFromPoint` returns the canvas. Drag still moves
    the dot (+40, +20 for a 40 x 20 drag) and All Victoria returns to the 200 km view.
  - Small screens (320x568) found during the retest: the hint card still covered the map
    tools and the clear band was too small for the 96 px threshold, so the dot stayed at
    the centre under the chips, and the All Victoria pill overlapped the hint card. Fixes:
    * `app.css` (`a6be70a`): `.chips-hint` is hidden at `max-width: 340px` or
      `max-height: 540px`.
    * `MapScreen.tsx` (`309b8a9`): `locateOffset()` uses 8 px margins and accepts a band of
      40 px or more, so the dot goes to (160, 402) at 320x568.
    * `app.css` (`309b8a9`, `0d78f5d`): the All Victoria pill uses `.fab.fab--state`
      (40 px tall; 114 px wide). The JSX had `className="fab map-state"` so none of the
      `.fab--state` styles applied before. At `max-width: 340px` it is a 44 px round map
      icon (text size 0, aria-label and title still "Show all of Victoria").
  - Landscape 740x360 found during the retest: with the state pill in the tool column the
    column ended at y318 while the bottom row starts at y292, so the pill covered the
    garage/theme buttons. Fix (`7df8816`): on `max-height: 480px` the tool-column state
    button is hidden and a second copy (`.fab--state--bottom`, same label) shows in
    `.bottom__actions` at 44 px tall. Checked: tool column ends at y272, bottom row top
    292, All Victoria at x424..538, locate x548..600, garage x610..662, theme x672..724
    all visible; locate dot at (370, 237) on the canvas; the bottom state button returns
    to the 100 km state view.
  - Live checks on `7df8816` (fresh contexts, device at Ballarat, light theme):
    * 360x740: hint shown; state pill 114 x 40 at x230..344, y378..418; located dot at
      (180, 517) on the canvas; All Victoria click returned to 200 km, dot (127, 407).
    * 320x568: hint hidden; state button 44 x 44 at x260..304, y378..422, font-size 0;
      located dot at (160, 402) on the canvas (halo clear too); All Victoria click returned
      to 200 km, dot (114, 316).
    * 740x360: hint hidden; state pill at x424..538 in the bottom row; located dot at
      (370, 237) on the canvas; All Victoria click returned to 100 km, dot (294, 233).
    * No page errors. Screenshots of all three sizes viewed. `npm run build` ok; 14 tests
      pass (`mapview`, `map`, `visits`, `service-worker`).
  - README: locate line now notes the dot is placed in the clear map area; the narrow and
    short screen hint and the landscape bottom-row state button are covered by this entry.
- Pass 220, saved Home/Work, Lucky Dip with a past trip, field guide and a 320x568 drive plan
  retest; short-phone drive plan height fix (25 Dec 2026, live `9494df2`): started from the
  letter `f` and tested four areas on the live app (`7df8816`) at 360x740 unless noted.
  - Saved Home/Work (device at Ballarat -37.5622, 143.8503): "Add Home" put the placeholder
    "Search for your home", focused the box and did not open the Lucky Dip quick panel.
    Searching "lal lal falls" showed "3 RESULTS"; choosing Lal Lal Falls Attraction saved
    Home in `michi.places.v1`, planned "Attraction, Lal Lal · 19.3 km from you", and the
    drive sheet opened with focus on its close button. After closing, the chips were Home,
    Add Work, From: My location, Public transport, Safety, Lucky Dip; the hint card was
    gone; the remove button was labelled "Remove Home (Lal Lal Falls)". The Home chip
    planned the same 19.3 km from you route. Removing Home returned "Add Home", the hint
    card and `{home:null,work:null}`. "Add Work" then saved Daylesford ("town-60303319") in
    the same way. No bug found in this flow (the reload-persistence step was covered by
    the stored value check only; no reload in this run).
  - Lucky Dip with a real past trip: after planning Lal Lal Falls, the empty "Where to?"
    panel showed "WHERE TO? Cancel Lucky Dip A random place from your past trips". Choosing
    Lucky Dip opened the dialog with the place ("Lal Lal Falls", "Planned once, last on
    26 Dec 2026"), focus on "Plan trip", and buttons Close / Spin again / Plan trip. Spin
    again with one visit kept the same place. "Plan trip" closed the dialog and planned
    "Attraction, Lal Lal · 19.3 km from you", 23.7 km about 22 min. The chip then showed
    "Planned 2 times"; closing the dialog from the chip put focus back on the chip. No bug
    found.
  - Field guide (Safety): home showed "Emergency SOS and the offline field guide"; the guide
    row opened "18 cards in 4 topics" (First aid, Recovery and the track, Bushfire and
    weather, Signalling and survival). First aid showed 6 cards. "Snake or funnel-web bite"
    showed 6 steps, 4 "Do not" items, "Start Snake bite SOS" and "Save card". Saving set
    aria-pressed true, wrote `["snake-bite"]`, and back on the guide home showed "Saved
    cards (1)" with that card. After a page reload the saved card was still listed and
    opened; "Start Snake bite SOS" showed "SOS active · Snake bite", the "Nothing has been
    sent yet" warning, "Open the Snake or funnel-web bite guide", Share SOS message, Copy
    message and End SOS. No bug found.
  - 320x568 drive plan (the bug found): planning Lal Lal Falls showed the sheet at y204..568
    (64% high, 364 px) with a 184 px scroll body (y304..488). The new START FROM row sat at
    y414..515 and "Start from this place instead" at y480..505, so only 8 px of the link
    was inside the body and the rest was clipped under the footer (sheet scroll body
    1355 px, would need a small scroll). Fixes `app.css` (`44c0faf`, `9494df2`): for
    `(max-width: 720px) and (min-height: 481px) and (max-height: 640px)` `.sheet--drive`
    max-height is 70% (was 64%). Checked on `9494df2` at 320x568: sheet y170..568 (398 px),
    body y270..488 (218 px), START FROM row y380..481 fully inside the body, link y446..471
    fully visible, footer y488..554, no horizontal overflow. Clicking the link (no scroll)
    closed the sheet, showed the Lucky Dip quick panel ("Where to?", focus in the search
    box) and the blue Start pin on the map; Cancel showed the chip "From: Lal Lal Falls"
    and kept the pin. Screenshot viewed (plan-320-final.png).
  - No page errors in any run. `npm run build` ok; 14 tests pass (`mapview`, `map`, `visits`,
    `service-worker`). No README change for the height tweak.
- Pass 221, custom start with ordered stops, public transport from a custom start, stop
  duplicate/remove notices, and the drive plan in landscape; no bug found, no app change
  (25 Dec 2026, live `9494df2`, letter `a`): fresh contexts at 360x740 unless noted, device
  at Ballarat (-37.5622, 143.8503), light theme, no page errors.
  - Start with no destination: the "From" chip opened "Search for a start point"; picking
    Ballarat gave the chip "From: Ballarat", a blue Start pin on the map, no quick panel and
    the chips Add Home, Add Work, From: Ballarat, Public transport, Safety, Lucky Dip.
  - Custom start and ordered stops: planned Lal Lal Falls (23.7 km about 22 min, "from
    you"), pressed "Start from this place instead" and picked Daylesford: "Town, Victoria ·
    36.2 km from Lal Lal Falls", 45.4 km about 39 min, START FROM Lal Lal Falls. "Add stop"
    changed the placeholder to "Add a stop"; adding Ballarat gave stop "1 Ballarat" and
    65.8 km about 51 min. "Change" start -> Creswick replanned "24.2 km from Creswick",
    60.8 km about 45 min, stop 1 Ballarat kept. "My location" replanned "35.9 km from you",
    43.9 km about 32 min, stop kept. No bug.
  - Stop notices and removal: plan to Lal Lal Falls, add stop Ballarat (23.9 km about 22 min
    from the Ballarat device position, via the town centre). Adding Ballarat again kept one
    stop, kept the results list open and showed "Ballarat is already stop 1."; choosing
    Lal Lal Falls as a stop showed "Lal Lal Falls is already the destination." with one
    stop still listed. The stop's remove button replanned back to 23.7 km about 22 min with
    no stops. No bug.
  - Public transport with a custom start: turned "Public transport on" with start Ballarat,
    searched "melbourne" (Melbourne City 101 km first, exact town name kept on top; The
    University of Melbourne, Creswick Campus 15.9 km below). Plan header: "City, Victoria ·
    101 km from Ballarat"; body: "Melbourne City, Victoria · 101 km from Ballarat", Public
    transport planner, START FROM Ballarat, "about 5 h 22 min", "arrive 07:45", saved
    Saturday 2 Jan 2027 timetable note and the walking-leg note. No bug.
  - Landscape 740x360 drive plan: sheet y72..360 (288 px), body y128..304 (176 px), START
    FROM row y188..288 fully inside the body, "Start from this place instead" link y254..278
    fully visible; header Start button shown; clicking the link closed the sheet, opened the
    Lucky Dip quick panel, focused "Where to?" and showed the blue Start pin. No bug.
- Pass 222, search states, no-match, address search and the one-letter search box;
  chips hidden under a partial search and an in-box clear button (25 Dec 2026, letter `s`,
  live `fc63215` and `239379e`): fresh contexts at 360x740 unless noted, device at Ballarat
  (-37.5622, 143.8503), light theme, no page errors.
  - No match: "zzzzqqq" showed "NO MATCH", the OpenStreetMap credit, Cancel and "Nothing
    called “zzzzqqq” in this map" with the dev-map hint; Cancel cleared the box, closed the
    panel, gave focus back to nothing and brought the chips, the hint and "From: My
    location" back. One letter "k" opened no panel (two letters are needed) and left the
    chips and hint in place.
  - Address search: "1 collins street" loaded the address list in about 1.8 s and showed
    "7 RESULTS", nearest first: 1 Collins Street, Address · Ballarat Central 970 m; then
    Maryborough 58.9 km, Belmont 80.2 km, Taylors Hill 80.8 km, Werribee 81.2 km, St Albans
    Park 83.7 km, St Albans 3021 86.1 km. Picking the first opened the drive sheet with
    "1 Collins Street", "Address, Ballarat Central · 970 m from you", 1.2 km about 1 min,
    no freeways, focus on the close button; closing returned the empty box, the chips and
    the hint. No bug.
  - Bug found (one letter): because the results panel opens only at two letters, a single
    typed letter (for example "k") left the home chips and hint visible and active. Tapping
    Safety then left "k" sitting in the search box above the Safety sheet, and the "k" was
    still there after closing it (screenshot seen). The same path could reach Add Home,
    Add Work, From, Public transport and Lucky Dip with the old letter still in the box.
    There was also no clear button inside the box while the results panel was closed (the
    native search cancel is hidden in CSS), so the only ways to clear were Backspace or
    Escape. Seen again after blurring the box with the letter inside: the chips came back
    under the letter.
  - Fix `fc63215` (MapScreen.tsx, app.css): the chips and hint now show only when the
    search box is empty (`query.trim() === ''` as well as the existing checks). A small
    clear button (36 px, CloseIcon, aria-label "Clear search") shows in the search box when
    it holds text and the results panel is closed (one letter, or a blurred box). It
    empties the box, keeps the current mode (start picker, stop adder, Add Home/Work) and
    focuses the box; in the normal "Where to?" mode that opens the Lucky Dip quick panel.
    The results panel still opens at two letters, keeping the pass 124 rule.
  - Follow-up `239379e` (app.css): with the clear button shown, the 360 px bar widened from
    328 to 338 px and lost its right margin (grid track grew to the input's content width).
    `.top` now uses `grid-template-columns: minmax(0, 1fr)` and `.searchbar` has
    `min-width: 0`, so the bar holds its 16 px side margins.
  - Live checks on `239379e`:
    - 360x740: home bar x16..344 (328 px), input 218 px, chips Add Home, Add Work, From: My
      location, Public transport, Safety, Lucky Dip, hint shown. Typing "k" hid the chips
      and hint, opened no panel, showed the clear button (x248..284) and kept the bar at
      x16..344 with the input at 172 px. Tapping the clear button emptied the box, focused
      it, removed the clear button and opened the Where to? quick panel (WHERE TO? Cancel
      Lucky Dip A random place from your past trips); quick-panel Cancel brought the
      chips, the hint and From: My location back. Screenshot seen.
    - 320x568: home bar x16..304 (288 px), input 178 px; typing "k" hid the chips and hint,
      kept the bar at x16..304, input 132 px, clear button x208..244; the clear button
      opened the quick panel; quick Cancel brought the chips and hint back; no sideways
      scroll; the All Victoria button stayed icon-only. Screenshot seen.
    - On `fc63215` (same search logic, before the margin tweak): clicking the map with "k"
      in the box left the chips hidden and the clear button shown; the clear button cleared
      the box onto the quick panel. Start picker: the From chip showed "Search for a start
      point"; typing "b" hid the chips and showed the clear button; the clear button kept
      the start picker ("Search for a start point", empty, focused); Escape left it and
      returned the home chips. Two letters "ka" showed "107 RESULTS" with Cancel and no
      clear button in the bar; Cancel returned the chips.
  - `npm run build` ok (cache `michi-shell-e26c5ae01a27`); 14 tests pass (`mapview`, `map`,
    `visits`, `service-worker`). No README change.
- Pass 223, live route guidance, the no-location fallback and the guidance layout, with no
  bug found and no app change (25 Dec 2026, letter `r`, live `239379e`): fresh contexts,
  light theme, no page errors.
  - No location permission (360x740, no geolocation permission, device point set but not
    granted): home chips showed "From: Melbourne CBD" and no blue dot. "lal lal falls" gave
    Lal Lal Falls Scenic Reserve 83.9 km first and Lal Lal Falls Attraction 84.0 km second.
    Picking the Attraction captioned it "Attraction, Lal Lal · 84.0 km from Melbourne CBD"
    and planned 106 km about 1 h 11 min. The Start button (x122..238, y200..252) hit itself.
    Pressing Start opened live guidance with "60 m Turn right", "106 km · about 1 h 11 min",
    "Waiting for a GPS fix…", Voice on and End. This headless browser did not refuse the
    watch, so the refusal banner did not appear; the "Waiting for a GPS fix…" state was
    shown at 360, 320 and landscape without overlap or sideways scroll. (A real refused
    permission was not tested here.)
  - Live guidance with the device at Ballarat (-37.5622, 143.8503): planned Lal Lal Falls
    ("19.3 km from you", 23.7 km about 22 min) and pressed Start. After about 3.5 s the
    banner showed "360 m Turn left" (with the red SOS button, hit itself) and the bottom bar
    showed "23.7 km · about 22 min", "Following your position", Voice on (x16..108) and End
    (x116..177); both buttons hit themselves. The blue dot sat on the route line in the clear
    map band between the banner and the bar.
    - 360x740: search bar y12..68, banner x12..348 y80..160 (80 px), bar y586..740 (154 px),
      attribution y706..728; no overlap.
    - 320x568: search bar x16..304, banner x12..308 y80..160 (296 px), bar y414..568
      (154 px), Voice on x16..108, End x116..177, attribution y534..556; no overlap, no
      sideways scroll; screenshot seen.
    - 740x360: search bar x16..724, banner x12..728 y80..160, bar y256..360 (104 px),
      Voice on x563..655, End x663..724, attribution y326..348; no overlap, no sideways
      scroll; screenshot seen.
    - Pressing End closed the guidance and returned to the drive plan for Lal Lal Falls
      (sheet open, Start in the header, START FROM My location, Car/Mountain bike/Road
      bike/Walk/Public transport chips); screenshot seen. No bug.
  - Could not test the offline saved copy this pass: a fresh automated browser context did
    not give the service worker control before the reload, and the offline reload failed
    with ERR_INTERNET_DISCONNECTED. That is a test set-up limit, not an app failure; offline
    was tested in earlier passes.
- Pass 224, zoom buttons after Locate; the blue dot now stays in the clear map band while
  zooming (25 Dec 2026, letter `z`, live `7d04ca5`): fresh contexts at 360x740 and 320x568,
  device at Ballarat (-37.5622, 143.8503), light theme, no page errors.
  - Before the fix (live `239379e`, 360x740): after Locate the dot sat at (180, 517), scale
    200 m, between the chips (bottom 376) and the bottom bar (top 658). Zoom in once moved
    it to (180, 664) — under the bottom bar (top 658) and the scale bar box (y658..680);
    zoom in twice moved it to (180, 958), off screen. Zoom out twice moved it up to
    (180, 407). Double-click on the map moved it to (265, 534) (zooms around the tap, so
    the dot stayed visible). Cause: the zoom buttons jumped the zoom around the screen
    centre, and the located dot is deliberately below that centre, so it moved away from
    the centre by the zoom factor.
  - Fix `7d04ca5` (useMap.ts): Locate now records the dot's latitude, longitude and the
    vertical offset it used. `zoomIn`/`zoomOut` share one `zoomStep`: if the device dot is
    on screen and still sits within 16 px of the located spot (half the screen height plus
    that offset, centred sideways), the zoom is eased around the dot's own position so it
    stays put; otherwise the zoom step still jumps around the screen centre as before.
    Recentre (All Victoria) clears the recorded spot.
  - Live checks on `7d04ca5`:
    - 360x740: Locate put the dot at (180, 517), scale 200 m. Zoom in once, twice, three
      times gave scales 100 m, 50 m, 20 m and the dot stayed at (180, 517) each time.
      Zoom out twice gave 50 m then 100 m, dot still (180, 517); the chips (bottom 376) and
      bottom bar (top 658) did not cover it, no sideways scroll. Screenshot seen at 20 m.
    - After dragging the map (dot at 138, 457), one zoom in moved the dot to (95, 543),
      which is the normal centre zoom (180 + 2*(138-180) = 96, 370 + 2*(457-370) = 544).
      All Victoria put the dot at (127, 407); one zoom in moved it to (74, 444) as expected
      (180 + 2*(127-180) = 74, 370 + 2*(407-370) = 444). Normal zoom is unchanged.
    - 320x568: Locate put the dot at (160, 402), scale 200 m, chips bottom 350, bottom bar
      top 454. Zoom in three times gave 100 m, 50 m, 20 m with the dot still (160, 402);
      zoom out twice gave 50 m then 100 m with the dot still (160, 402); no sideways scroll;
      screenshot seen.
    - Also seen before the fix: eight Zoom out taps from the whole-state view took the
      scale from 200 km to 1000 km (the map allows zooming out past the state view); not
      changed in this pass.
  - `npm run build` ok (cache `michi-shell-486c1ce7ecbc`); 14 tests pass (`mapview`, `map`,
    `visits`, `service-worker`). No README change.
- Pass 225, friends and live pins, SOS relay board and outgoing queue (25–26 Dec 2026, live
  `40b662c`): web client and zero-dep relay. Commits `9f0fa94`, `ba2f778`, `812a425`, `9b1a1c6`,
  `40b662c`. No new npm or pip dependencies.
  - Relay: new `relay/friends.mjs` and `relay/sos.mjs`, wired in `relay/server.mjs`; `relay/auth.mjs`
    gained `findById`. `FRIENDS_FILE` saves friend codes, friend lists, share modes, pause and
    freeze settings, requests and emergency-contact marks; live positions and the SOS board stay
    in RAM only (positions expire after 10 minutes, SOS flag after 10 minutes, SOS board keeps
    48 hours and the newest 500 codes, no account needed). Friends endpoints: `GET /api/friends`
    and `POST /api/friends/{request,accept,decline,remove,share,pause,freeze,emergency,location,sos}`.
    SOS endpoints: `POST /api/sos/upload {code,via}` and `GET /api/sos/inbox?since=`. Sharing is
    off by default; modes `off`, `hour`, `arrive` (relay cap 24 hours). Pause deletes the stored
    position at once and ignores new ones unless an SOS ping arrives. An emergency contact sees a
    friend's SOS position even when that friend is paused, sharing is off or the pin is frozen.
  - Web client: new `client/src/data/friends.ts`, `client/src/data/connectivity.ts`,
    `client/src/useFriends.ts`, `client/src/useSosRelay.ts`, `client/src/screens/FriendsSheet.tsx`;
    wired into `MapScreen.tsx`, `AccountSheet.tsx` (Open Friends), `SafetySheet.tsx` (relay and
    emergency-contact lines, emergency contacts row, SOS start/end signalled while the sheet is
    open), `useMap.ts` (friend pin detail, SOS style, cached style) and `styles/app.css`.
    Friend pins are `fr-` (group pins stay `g-`), with battery, last-updated text and an SOS style.
    Each device keeps a cached last known spot per account (`michi.friends.cache.v1:<uid>`).
    Share "Until I arrive" turns off when live guidance ends (`endNavigation`). Active SOS code is
    uploaded once per SOS and the first fix is retried every 0.7 s while the SOS sheet waits for
    it. Other phones keep received SOS codes (`michi.sos.mule.v1`) and upload them again as a
    mule. Failed friend actions, SOS uploads and pings go to `michi.outbox.v1` and flush in order
    on refresh/reconnect. Friends sheet shows relay time, "weak signal" above 800 ms and queued
    messages. The browser cannot switch networks itself; it only detects, shows and queues.
  - Unit tests: new `client/tests/friends.test.ts` (5 tests: friend flow, timers, pause, freeze,
    SOS override, persistence; decline/arrive cap/bad input; SOS board upload/inbox/dedupe/mule/
    expiry; helpers; weak-link rule and queue/retry). `friends`, `sos`, `account`, `group`:
    60 tests pass. `friends` + `sos`: 18 pass. Build ok (`michi-shell-671232024ed4` then later
    caches).
  - Browser checks of the live hosted build `9f0fa94`/`ba2f778`/`812a425`/`9b1a1c6`/`40b662c`
    at 360x740, Ballarat (-37.5622, 143.8503), light theme, with `/KoroMaps/app/api/*` passed
    through to a local relay on port 8792 (loopback is blocked in the preview browser directly):
    - Two accounts (Alice, Bob): Friend code shown; Bob sent a request; Alice saw "Requests for
      you (1)" and accepted; Alice marked Bob emergency contact and chose 1 hour; Bob's row read
      "Live · battery 85% · updated just now" and his map pin "AL Alice battery 85% · updated
      just now". No page errors.
    - Freeze: "Pin frozen · you have hidden this friend", map pin removed; unfreeze restored live
      text and pin. Pause: Carol's sheet read "Paused. Friends do not see your position…";
      Dave saw "Last known spot · battery 85% · just now" and map pin "CA Carol2 battery 85% ·
      last known just now"; coordinates marked "(cached on this device)".
    - Queue: with relay calls failing, Dave's "1 hour" tap queued one `/api/friends/share`
      message in `michi.outbox.v1`, showed "Cannot reach the relay. Saved and will send when the
      connection returns.", and after the relay answered and Friends reopened, the queue was `[]`,
      the row read "Sharing for 1 h" and the link line "no messages waiting".
    - Weak link at 320x620: a 1000 ms delay on `/api/health` showed "Relay: weak signal
      (1022 ms) · no messages waiting"; no element overflowed 320 px and page width was 320.
    - SOS relay and override: Sam3 marked Tara3 as emergency contact, paused, kept sharing off;
      Tara3 froze Sam3's pin. Sam3 started Snake bite SOS; sheet showed "SOS relay: sent to the
      Koro relay…" and "Emergency contacts: 1 friend marked…". Tara3 saw "SOS active · sharing
      position with you as an emergency contact" and map pin "SA Sam3 SOS · battery 85% ·
      updated just now" (`friend-pin--sos`), despite pause, sharing off and freeze. After Tara3
      reloaded, `michi.sos.mule.v1` held a code with Sam3's SOS prefix. Screenshots seen for the
      SOS sheet, SOS map pin, weak-link Friends sheet and queued Friends sheet.
    - First pass found and fixed: marker relay `sos` flag used the wrong edge; SOS upload waited
      for the 15 s round and MapScreen's stored SOS was stale while the sheet stayed open; timer
      text repeated and rounded 60 min to "1 h 1 min". All fixed in the commits above.
  - Not checked here: iOS app compile/tests (Linux, no Mac/Xcode) — field guide/SOS on iPhone,
    mesh chat and walkie-talkie are not built; true Wi-Fi/cellular automatic switching is not
    possible in a browser; push notifications on a real phone; two real devices; hosted GitHub
    Pages copy has no relay so friend and SOS-relay features need a self-hosted relay.
- Pass 226, quality fixes after pass 225 and Mac checklist (26 Dec 2026):
  - Relay fixes: `relay/friends.mjs` now treats a missing battery or accuracy as unknown
    (`null`), not 0%; a live position is no longer shown after 10 minutes without a fresh
    ping (was 48 hours) and friends fall back to the cached last known spot. `relay/sos.mjs`
    inbox returns up to 500 codes (was 50) so a phone can receive the whole board, and upload
    uses one timestamp.
  - Web fixes: `MapScreen.endNavigation` no longer depends on the whole friends object (it
    changed each render); `useFriends` posts `/api/friends/sos` only when the SOS state
    changes, not on every position update; the Friends sheet refresh effect depends on the
    signed-in state and refresh callback; Safety preamble now says a reachable relay sends
    the SOS code (no sign-in needed).
  - Tests: `friends.test.ts` adds a null battery/accuracy check and a stale-position check.
    `friends`, `sos`, `account`, `group`: 60 tests pass; build ok.
  - New `ios/MAC-CHECKLIST.md`: Mac-only work (compile/test on Xcode, field guide, SOS,
    friends and SOS relay, connectivity, mesh chat/walkie-talkie, real-phone checks) and how
    to build the IPA and update the hosted copy and relay by hand. Linked from `README.md`
    and `ios/README.md`. No iOS code changed; iOS was not compiled.
- Pass 227, new cat-at-the-wheel logo (26 Dec 2026): the old winding-road mark is replaced
  everywhere by a minimalist white cat with two pointed ears, two paws and an amber steering
  wheel on a cobalt tile.
  - Web: `BrandMark` in `client/src/components/icons.tsx`, `client/public/favicon.svg`,
    `client/public/icons/{icon-192,icon-512,icon-maskable-512,apple-touch-icon}.png` drawn by
    `scripts/make-web-icons.py` (Pillow geometry rewritten for the cat and wheel).
  - Download page: `site/index.html` header and footer marks, `site/assets/favicon.svg` and
    `site/assets/apple-touch-icon.png`.
  - iOS: `ios/KoroMaps/Assets.xcassets/AppIcon.appiconset/AppIcon-1024.png` redrawn by
    `ios/tools/make-app-icon.py` (white cat, amber wheel, Theme.bg ground; 0 corner slivers).
    iOS icon only; no Swift code changed.
  - `DESIGN.md` brand note updated. Checks: `make-web-icons.py --check`,
    `make-app-icon.py --check` and `--self-test`, contrast gate 46/0, `release`/`service-worker`/
    `theme` tests pass, `npm run build` ok, icon proof sheet and 1024 icon seen.
- Pass 228, route guidance and Safety retest on live `6035232` (26 Dec 2026): no code change.
  - Route: fresh context 360x740, device at Ballarat, light theme, hosted copy. Searched
    "Melbourne": result "Melbourne City · Victoria 102 km"; plan "115 km about 1 h 10 min".
    Start floated above the drive sheet; live guidance showed "130 m Turn left" and
    "115 km · about 1 h 10 min Following your position Voice on End". End closed guidance and
    returned the drive plan with Start; no page errors. Screenshot seen.
  - Safety: home showed the six SOS categories, "Friends and emergency contacts" row and
    "18 short cards"; header still had the cat mark. Snake bite SOS on the hosted copy (no
    relay): position resolved to -37.56220, 143.85030, the code was saved as `K1.…`, and the
    sheet read "SOS relay: not sent to the relay yet." and "Emergency contacts: none set.".
    Closing the sheet showed "Your Snake bite SOS is still active. Open it." and the banner
    stayed after a reload. A first attempt at 2.2 s had no banner because the first fix had not
    arrived yet; after the fix at 5 s it worked. Screenshots seen; test screenshots deleted.
- Pass 229, public transport planner retest on live `6035232` (26 Dec 2026): no code change.
  - Fresh context 360x740, device at Ballarat, light theme, hosted copy. The map chip
    "Public transport" toggled to "Public transport on" (`aria-pressed="true"`).
  - Planned Melbourne (102 km): sheet showed the "Public transport planner" badge, "Turn off",
    "Saved timetable" and 5 steps: Walk 1.1 km to Ballarat Station 04:28–04:42; Ballarat line
    train 05:58 Ballarat Station → 07:20 Footscray Station (10 stops, 82 min, 96.7 km); change
    at Footscray; Sunbury train 07:26 → 07:39 Town Hall Station (4 stops, 13 min, 7.0 km);
    walk 460 m to Melbourne 07:39–07:45. Summary "about 3 h 17 min arrive 07:45", using the
    saved Saturday, 2 Jan 2027 timetable and labelled not a live feed.
  - Ticket: Adult "Up to $4.00 today", weekend myki daily cap with half price until 31 Dec
    2026; switching the Adult/Concession control changed it to "Concession myki card Up to
    $2.00 today" and the concession notes. Narrow check at 320x568: sheet x0..320, page width
    320, 0 elements past the viewport. No page errors. Screenshots reviewed and deleted.
  - Note: choosing the "Public transport" activity chip without PT mode shows the shorter
    itinerary list (no ticket); the full planner and ticket appear with PT mode on, as the
    README describes.
- Pass 230, map layers and Data panel retest on live `6035232` (26 Dec 2026): no code change.
  - Fresh context 360x740, Ballarat, light theme, hosted copy. Map layers opened with all three
    switches on (4WD tracks, contour lines, terrain shading). Toggled each off one at a time:
    `aria-checked` went true → false for all three, no layer error notes, the elevation line
    read "Elevation at the map centre: 144 m." and the legend showed 10 rows. The sheet and the
    map after closing were seen in screenshots; no page errors.
  - Data panel on the map read: "Fuel prices are 2 days old. Prices are a snapshot, about a
    day behind the pump. Timetable is valid to 21 Mar 2027. Checked just now. You have the
    latest saved data." and "Saved copy 19 files, 156.4 MB". "Check for updates" finished with
    "You have the latest saved data."; no page errors. Screenshot seen; screenshots deleted.
  - Note: the fuel fixture was fetched on 24 Dec; no scheduled workflow run has happened yet,
    so "2 days old" is honest. The next daily run is 03:23 UTC.
- Pass 231, shop and address search retest on live `6035232` (26 Dec 2026): no code change.
  - Fresh context 360x740, Ballarat, light theme, hosted copy. "Kmart Wendouree" gave 1 result
    "Kmart Department store, Wendouree 3.8 km". Tapping it opened the drive plan: heading
    "Kmart", "Department store, Wendouree · 3.8 km from you", car route 4.8 km / about 5 min,
    climb 20 m, descent 6 m, steepest 2.7%, high point 463 m. Screenshot seen.
  - "Woolworths Ballarat" gave "Woolworths Supermarket, Ballarat Central 1.1 km";
    "McDonald's Ballarat" gave "McDonald's Fast food, Ballarat Central 230 m".
  - "265 Union Street Brunswick West" gave "265 Union Street · Address · Brunswick West 3055 ·
    98.6 km" about 0.5 s after the address index was loaded. Screenshot seen; no page errors.
  - No-match checks gave the clear "Nothing called …" message: "Kmart Ballarat" (the OSM
    locality is Wendouree), "Bunnings Ballarat" (no Bunnings row for that locality) and
    "143 Sturt Street Ballarat" (the OSM fixture has no 143 house row on Sturt Street,
    Ballarat; its numbers jump from 14-14A and 15-21 to 133). These are data coverage gaps,
    not search faults. Screenshots deleted.
- Pass 232, saved places, Lucky Dip and place search ranking (26 Dec 2026): code change.
  - Retest on live `6035232`: "Add Home" switched the search box to "Search for your home";
    choosing the first result saved Home (chips read "Home", remove button labelled "Remove Home
    (Fire Station No. 67)", hint gone) and opened its drive plan. Lucky Dip with no trips showed
    the empty explanation; after one trip it showed that place ("Planned once, last on 26 Dec
    2026", Close / Spin again / Plan trip) and "Plan trip" opened its plan. No page errors.
  - Found: searching "Ballarat Station" listed "Fire Station No. 67" (660 m) first and the
    exact "Ballarat Station" (840 m) third, because Fire Station No. 67 matches the query only
    by the name-plus-town fallback ("Station" in its name, "Ballarat" in its locality) and the
    list is otherwise nearest first.
  - Fix in `client/src/data/streets.ts`: direct name or brand matches now rank above
    name-plus-town fallback matches; nearest-first order stays inside each group. Added a test
    in `client/tests/pois.test.ts`. Focused tests (pois, cars, addresses) 22/22 pass and the
    client build passes.
- Pass 233, garage and fuel stop planner retest on live `e03cc20` (26 Dec 2026): no code change.
  - Fresh context 360x740, Ballarat, light theme, hosted copy. With no car, the drive sheet
    showed "No car in your garage yet." and "Add your car". Garage search "Toyota Corolla"
    listed 2022 models (e.g. Unleaded 91, 3.9 L/100 km). Choosing one and entering a 25 L tank
    saved "2022 Toyota Corolla ACTIVE · Unleaded 91 · 3.9 L/100 km · 25 L tank · about 641 km
    on a full tank", "saved in this browser only".
  - Melbourne drive (102 km): uses 4.4 L, arrives with about 20.6 L; cheapest unleaded on the
    route 181.9 c/L at SHELL EXPRESS PLEASANT CORNER; cost about $8.07.
  - With a 15 L tank (range 385 km), the 442 km Mildura drive (17.2 L) showed the "One tank is
    not enough" alert. "Plan the stops" added 1 stop: Shell Ouyen - Unmanned, 87 Hughes
    Street, OUYEN 3490; Unleaded 91 199.9 c/L; 340 km along; 1082 m off route; open when you
    arrive (about 09:16); put in 6.2 L for $12.43. The total fuel bought was $12.43, the
    car starts on a full tank, and the footer changed to "Invite friends to this drive".
    The alert also noted ASTRON BALLARAT CENTRAL was left out because it is closed on arrival
    (about 05:42). No page errors. Screenshots reviewed and deleted.
  - Note: the sheet heading shows straight-line "404 km from you"; the drive itself is 442 km.
- Pass 234, stops in order and changing the start point on live `e03cc20` (26 Dec 2026): no code change.
  - Fresh context 360x740, Ballarat, light theme, hosted copy. Search "Melbourne" listed
    "Melbourne City · Victoria · 102 km" first. Its drive plan: 115 km, about 1 h 10 min,
    102 km of freeway, climb 599 m.
  - "Add stop" changed the search box to "Add a stop". "Geelong" listed "Geelong Suburb"
    and "Geelong City" at 79.1 km first. Choosing it added stop "Geelong": the header read
    "STOPS IN ORDER (1)", the route became 160 km, about 1 h 52 min, 60.2 km of freeway,
    climb 488 m, and the map showed the route through Geelong with stop marker 1.
  - Removing the stop restored 115 km, about 1 h 10 min and the hint "Stops stay in the order
    you add them." No page errors.
  - "Change" under START FROM changed the search box to "Search for a start point".
    "Ballarat Station" listed "Ballarat Station · Bus station, Ballarat · 840 m" first
    (the pass 232 ranking fix holds). Choosing it showed "START FROM Ballarat Station",
    heading "101 km from Ballarat Station", route 114 km / about 1 h 9 min, and a
    "My location" button. Tapping "My location" restored "102 km from you" and 115 km /
    1 h 10 min. Screenshots reviewed and deleted.
- Pass 235, scenic / back roads and dark theme retest on live `e03cc20` (26 Dec 2026): no code change.
  - Fresh context 360x740, Ballarat, light theme, hosted copy. Melbourne City plan: 115 km,
    about 1 h 10 min, 102 km of freeway. Turning on "Scenic / back roads" (`aria-checked`
    false → true) gave 143 km, about 1 h 57 min, "No freeways on this route.", climb 1372 m,
    descent 1784 m, high point 759 m. The sheet showed warnings for the chosen route
    ("Includes 3.1 km of unrated track", "Gated track on this route: 690 m … may be locked").
    Turning the switch off restored 115 km, 1 h 10 min and 102 km of freeway. No page errors.
  - Dark mode: tapping the theme button set `data-theme="dark"`, page background
    rgb(14, 20, 27), and the button label changed to "Switch to light mode". Dark map and
    dark drive sheet were seen in screenshots. At 320x568 the sheet was x0..320, page width
    320, 0 elements past the viewport; the Invite button wraps to two lines but fits.
    Screenshots reviewed and deleted.
- Pass 236, offline mode retest and offline notice layout fix (26 Dec 2026): code change.
  - Retest on live `e03cc20` (360x740, Ballarat, light theme, hosted copy): after planning
    Melbourne online and going offline, the map showed "Offline. Using the map saved on this
    device. Drives, rides, walks, the saved timetable and speed limits work. Group drives
    need the internet." Planning Geelong while offline worked: 86.7 km, about 1 h 2 min, no
    freeways. The drive sheet added "Offline. It uses the map, trails, saved timetable, fuel
    prices and speed limits on this device. Group drives need the internet." and disabled
    "Invite friends to this drive". Going back online removed the banner. No page errors.
  - Found: at 360 px wide the offline notice was 264 px wide (x16..280, margin-right 64 px)
    and overlapped the left 50 px of the "All Victoria" pill (x230..344, y378..418) by
    1599 px². The pill was partly covered and hard to tap.
  - Fix in `client/src/styles/safety.css`: header notices now leave 124 px clear on the right
    (64 px at 340 px wide and below, 112 px on short landscape screens where the state button
    moves to the bottom row). Client build passes.
  - Live verify on `36e42b1`: at 360x740 the notice is x16..220 (204 px wide) and "All
    Victoria" is x230..344, overlap 0; tapping All Victoria works. At 320x568 the notice is
    x16..240 and the 44 px state icon is x260..304, overlap 0. At 360x420 the state button
    moves to the bottom row and no tool overlaps; the taller notice runs to y483, below the
    420 px view, as short screens cannot fit both the chips and the full notice.
- Pass 237, travel modes retest on live `36e42b1` (26 Dec 2026): no code change.
  - Fresh context 360x740, Ballarat, light theme, hosted copy. Melbourne City (102 km):
    Car 115 km, about 1 h 10 min, 102 km of freeway. Mountain bike 119 km, about 7 h 27 min,
    average pace 16 km/h, off-road 29.8 km. Road bike 117 km, about 5 h 19 min, 22 km/h,
    sealed paths 21.4 km, with rough tracks, steps, rough trails and motorways left out.
    Walk 117 km, about 23 h 19 min, 5 km/h, off-road 23.6 km; the footer changed to
    "Invite friends to this walk". Each mode showed its own pace and caption and kept the
    stops row and start controls; no page errors.
  - Ballarat Station (840 m away): Car 1.1 km, about 1 min, speed limits 40, 50 and 60 km/h;
    Walk 1.2 km, about 14 min, off-road 650 m, average pace 5 km/h. Screenshots reviewed and
    deleted.
- Pass 238, GPS track recording retest on live `36e42b1` (26 Dec 2026): no code change.
  - Fresh context 360x740, Ballarat, light theme, hosted copy, simulated geolocation moves.
    Tracks & GPS opened with "No saved tracks yet." Start recording gave Time 0:00, Distance
    0 m, Points 1 and "GPS fix". Five simulated moves gave 0:19, 780 m and 6 points (Elevation
    was "—" because the simulated fixes carry no altitude). Pause froze the stats while a
    further geolocation move arrived (0:21, 780 m, 6 points, "Paused"); Resume and another
    move gave 1.4 km and 8 points.
  - Finish saved "Track 26 Dec 2026, 07:22": Saved tracks (1), item "26 Dec 2026, 07:22 ·
    1.4 km · about 1 min · 0 m climb". "Show on map" changed to "Hide on map". "Export GPX"
    started a download named "Track 26 Dec 2026, 07-22.gpx" and the notice read "Saved Track
    26 Dec 2026, 07-22.gpx to your downloads. Open it in any app that reads GPX." (The
    sandbox does not expose the downloaded file, so its content was not read.) No page errors.
    Screenshots reviewed and deleted.
- Pass 239, offline cold start bug and fix (26 Dec 2026): code change.
  - Retest on live `36e42b1` with a fresh context: the service worker started installing,
    cached 13 files, then the registration vanished after about 5 seconds. The only 404s in
    the console were the expected `/api/auth/me`, `/api/auth/config`, `/api/sos/inbox` and
    `/api/health` calls. Reloading offline then showed the browser's
    ERR_INTERNET_DISCONNECTED page, because no worker was active and the saved copy never
    finished installing.
  - Cause: precache file 14 is `fixtures/victoria-highways.geojson`, 92.7 MB (97,189,334
    bytes). Writing its buffer to Cache Storage failed with `QuotaExceededError` (a direct
    probe saved 8–80 MB entries but 96 MB and 128 MB failed) even though
    `navigator.storage.estimate()` showed 10.4 GB of quota. The partial cache was left behind
    but the install aborted.
  - Fix: `scripts/fetch-victoria-roads.py` now also writes a deterministic gzip copy,
    `victoria-highways.geojson.gz` (11.5 MB, mtime 0, level 9). `MapScreen` loads the gzip
    file and unpacks it with `DecompressionStream`, falling back to the raw file when the
    gzip copy or stream support is missing. `client/scripts/build-sw.mjs` saves the gzip copy
    in the offline copy instead of the raw one when it exists. README and offline.ts text now
    give the saved copy as about 80 MB. Tests added in `offline.test.ts` and
    `service-worker.test.ts`; focused tests 9/9 pass and the client build passes. The built
    precache now has 31 files, 80.3 MB, largest 19.2 MB.
  - Live verify on `464c647`: fresh context loaded the app, the worker installed in about 2
    seconds and took control; cache `michi-shell-9a920e1495d6` held 31 files, with the gzip
    road file and without the raw one. Data panel read "Saved copy 31 files, 80.3 MB".
    After going offline, a reload returned status 200 from the saved copy: title "Koro
    Maps", 6 chips and the Offline banner. Searching "Melbourne" and planning it offline
    worked: 115 km, about 1 h 10 min, 102 km of freeway, climb 599 m. Screenshots reviewed.
    No page errors.
- Pass 240, "Clear and save a new copy" bug and fix (26 Dec 2026): code change.
  - Retest on live `464c647`: the Data panel showed "Saved copy 31 files, 80.3 MB".
    Tapping "Clear and save a new copy" changed the button to "Saving a new copy…", then
    after about 1.2 s showed "Could not save a new copy. Check your connection and try
    again." while the old copy stayed at 31 files.
  - Cause: Cache Storage in this browser holds about 140 MB per origin, even though
    `navigator.storage.estimate()` reports 10.3 GB, and deleted entries stayed charged to
    the cache space. The first fix (a holding copy beside the old one, about 160 MB) failed
    with `QuotaExceededError`. Deleting first and saving again from the worker also failed
    partway (usage 130–145 MB with no cache left). Probes then showed the trigger: opening
    the saved cache and calling `cache.keys()` (even only to list keys or read a 1.8 KB
    file) kept the old 80 MB charged, so new writes failed after about 40–60 MB. Global
    `caches.keys()` and `caches.delete(name)` alone did not cause it.
  - Final fix (landed in `6bee2a7`):
    - `client/scripts/build-sw.mjs` writes the file sizes into the worker
      (`PRECACHE_BYTES`). Without opening any cache, the worker answers `saved-copy-info`
      (current cache name and build-time file sizes) and `recache-list` (cache name, small
      size-list path and scoped file paths).
    - `offline.ts readSavedCopy` asks the worker for sizes and checks only the global
      `caches.keys()` list; it never opens or lists the saved cache while a worker controls
      the page. Without a worker it falls back to reading the files directly.
    - `refreshSavedCopy` now runs in the page: it asks the worker for the list, clears the
      old shell caches, downloads each file (`fetch` with `cache: 'reload'`), saves it into
      one cache with `cache.put`, and writes the small `.saved-copy.json` size list. On a
      failed download or timeout the partial copy is deleted. `DataStatus.tsx` re-reads the
      saved copy after a failed save, so the panel shows "No saved copy on this device yet."
      instead of a stale size.
    - The worker install (`saveAll`) writes the same `.saved-copy.json` size list and keeps
      the file downloads with one retry.
  - Focused tests 12/12 pass (offline and service-worker); build passes. A page probe with
    no prior old-cache listing cleared and saved all 31 files in 1.3–1.4 s, with
    `navigator.storage.estimate()` usage staying at 80.4 MB.
  - Live verify on `6bee2a7`: fresh context loaded, worker installed, Data panel showed
    "Saved copy 31 files, 80.3 MB". Tapping "Clear and save a new copy" showed "Saving a
    new copy…", then "Saved a new copy: 31 files, 80.3 MB." after 1.9 s; the saved-copy
    label stayed "31 files, 80.3 MB", one cache `michi-shell-506af1e667a8` existed, and
    Cache Storage usage was 80.4 MB. After an online reload (app loaded from the saved
    copy), a second refresh also succeeded: "Saved a new copy: 31 files, 80.3 MB." in
    5.6 s, usage 80.4 MB. Offline reload returned status 200, showed the Offline banner,
    and planned Melbourne: 115 km, about 1 h 10 min. Screenshot reviewed; no page errors.
    Note for retests: the test script must not open the old cache or list its keys before
    tapping the button, or the same cache-limit failure appears.
- Pass 241, invite friends and group drive retest on live `6bee2a7` (26 Dec 2026): no code change.
  - Host, Ballarat to Melbourne by car: "Invite friends to this drive" opened the "Invite
    friends" sheet with "Drive to Melbourne · 115 km", the live group drive note, a relay
    warning ("Can't reach the group relay … Retrying…"), the invite link box and Copy
    link / Share buttons. Copy link changed the button to "Link copied" and the clipboard
    held the same 148-character link (`#drive=WzMs…`).
  - At 320×568 the invite sheet had no element past the viewport and no horizontal scroll
    (screen width and content width 320); the body scrolled inside the sheet (676 px of
    content in 366 px). Copy link and Share are 139×48 px each and fit.
  - Opened the copied link in a new tab like a friend: page status 200, the app opened the
    planned drive (Melbourne, 102 km away, 115 km and about 1 h 10 min by car, 102 km of
    freeway) with the same route warnings (142 m closed track, 164 m unrated track, 49 m
    gate). The drive sheet had the group button "1" (“Group drive, 1 in the drive”), the
    same count as the host.
  - Friend's "Group drive" sheet: "Can't reach the group relay — Live positions and stop
    votes need the Koro Maps relay. Retrying…", unchanged after 4 s, empty stop requests,
    "Request a stop" shown greyed, no element past the viewport. No page errors on either
    tab. Screenshots reviewed.
  - Not checked: live positions, stop requests or notifications with a reachable relay (the
    GitHub Pages copy has no relay); signed-in "Send notification" form.
- Pass 242, account and friends screens retest on live `6bee2a7` (26 Dec 2026): no code change.
  - Account (header button): the sheet opened with the account note, the warning "Can't
    reach the account relay … Everything else works without an account.", Create account /
    Sign in tabs, name, email and password fields (password placeholder "At least 8
    characters") and the Google / Facebook buttons greyed out, with notes saying the relay
    owner must add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET (and the Facebook pair) to turn
    them on.
  - Appearance: Dark set `data-theme="dark"` and body background rgb(14, 20, 27); Auto
    returned to light, background rgb(242, 239, 231).
  - Empty Create account press showed "Enter your name.". With test values, the hosted copy
    showed "Cannot reach the Koro Maps relay. Check the connection and try again." (expected:
    GitHub Pages has no relay). Sign in → Forgot password? opened the email step ("Send
    reset code", "Back to sign in"); sending to test@example.com showed "Cannot reach the
    Koro Maps relay.". No page errors.
  - Safety → "Friends and emergency contacts — Sign in, add friends and mark who should see
    your SOS ›" opened the Friends sheet signed out: "Sign in to add friends and share your
    live position.", Open Account button, and the note about accounts and relay memory.
    Open Account showed the Account sheet again. Friends sheet had no element past the
    screen edge; at 320×568 the Account sheet had no sideways scroll (document width 320)
    and no element past the edge. Screenshots reviewed.
  - Not checked: signed-in account views, a real reset email or Google/Facebook sign-in (the
    GitHub Pages copy has no relay).
- Pass 243, garage custom car, edit and photos retest on live `6bee2a7` (26 Dec 2026): no code change.
  - Garage (map button): "Find your car … Type at least two letters … 22,732 cars", "Add your
    own car", "Your garage is saved in this browser only.".
  - Add your own car: the "Your own car" form took Year 2020, Make Koro, Model Wagon,
    Variant Test, default fuel Unleaded 91, 8.2 L/100 km, 50 L tank, name "Test Wagon".
    Two PNG photos became two 120×80 thumbnails (stored as JPEG data URLs). Remove photo 1
    left 1; adding 3 more at once gave 4, the label changed to "Photos full (4)" and the
    file input was disabled, with no error. Saving made the card "Test Wagon (2020 Koro
    Wagon Test) ACTIVE / YOUR CAR / Unleaded 91 · 8.2 L/100 km (your figure) · 50 L tank ·
    about 610 km on a full tank" with Edit and Remove; its photo badge showed "+3" (three
    more photos beyond the first).
  - Second run with a 2019 Test Ute "Work Ute" (9.5 L/100 km, 60 L, 4 photos): card read
    "about 632 km on a full tank"; IndexedDB `michi-photos` / `photos` held 1 key. Edit
    opened "EDIT CAR — Work Ute (2019 Test Ute)" with 4 photos; changing tank to 65 L and
    name to "Work Ute 2" updated the card to "about 684 km on a full tank". After an online
    reload the card was the same and Edit still showed 4 photos at 120×80, tank 65.0 and
    "Work Ute 2". Remove deleted the card and the photo store held 0 keys. No page errors;
    screenshots reviewed.
  - Not checked: syncing the garage to an account (the GitHub Pages copy has no relay;
    photos stay on the device by design) and the active car in a drive plan (fuel planner
    retested in passes 233–234).
- Pass 244, SOS countdown, share link and end retest on live `6bee2a7` (26 Dec 2026): no code change.
  - Safety home: "Call 000 — Emergency: police, fire, ambulance" link (`tel:000`) and six SOS
    buttons (Snake bite, Crash or injury, Stranded or bogged, Lost or off-track, Medical,
    heat or water, General).
  - General showed "General SOS starts in 3…" with Cancel; Cancel returned home with no
    countdown and no active-SOS row.
  - Snake bite started at once. With the test position (Ballarat): Position -37.56220,
    143.85030 (±0 m), Elevation about 448 m, Battery 85%, Elapsed under 1 minute, Code
    expires Mon 28 Dec 2026 at 09:23 (in 48 h 0 min), "SOS relay: not sent to the relay
    yet.", "Emergency contacts: none set.", the first-aid guide button, a 27-character code
    `K1.AQFrLuzF_cLYqAiS-zwBwFUw`, "Breadcrumbs kept on this device: 1", Share SOS message,
    Copy message and End SOS.
  - Copy message showed "Copied the SOS message."; the clipboard held the message with
    category, position, Melbourne time, elevation (about 448 m), battery (85%), the SOS
    code and the link `…/KoroMaps/app/#sos=K1.AQFrLuzF_cLYqAiS-zwBwFUw`.
  - Opening that link in a second tab returned status 200 and showed "SOS received — Snake
    bite · sent under 1 minute ago", the matching guide text, Call 000, Sent Sat 26 Dec 2026
    at 09:23, Status "Active for 48 h 0 min more", Position -37.56220, 143.85030, Elevation
    about 448 m, Battery 85%, the note that the code came from the sender's device, and
    Copy coordinates, guide and Close this SOS. No element past the 360 px screen edge.
  - End SOS asked "End this SOS? The code stops working and the breadcrumbs on this device
    are deleted." with Keep SOS active / End SOS. End SOS returned home; no active-SOS row.
    No page errors on either tab; screenshots reviewed.
  - Not checked: SOS upload to a relay board and emergency contacts (GitHub Pages has no
    relay), pasting a code without a link, and breadcrumb timing beyond the first point.
- Pass 245, public transport date and time picker retest on live `6bee2a7` (26 Dec 2026): no code change.
  - Public transport chip became "Public transport on" (`aria-pressed="true"`). Planning
    Melbourne showed the PT planner: "about 2 h 8 min arrive 11:45 Leaves now at 09:37. Times
    are from the saved Saturday, 2 Jan 2027 timetable, not a live feed." First steps: "Walk
    1.1 km to Ballarat Station 09:37–09:51 · about 14 min", "Ballarat Train Ballarat towards
    Southern Cross…"; the sheet said live times are not connected on this relay.
  - Picker showed Leave at / Arrive by, date 26/12/2026 and time 09:37. Two presses of
    "15 minutes later" made it 10:07 and the caption read "Leaves at 10:07 on Sat 26 Dec
    2026.".
  - Calendar popup: "December 2026", 31 day buttons, selected "Sat 26 Dec 2026". Picking
    "Mon 28 Dec 2026" set 28/12/2026 and the caption "Leaves at 10:07 on Mon 28 Dec 2026.".
  - Arrive by changed the picker to "Arrival date and time" and showed "Arrives by 10:07 on
    Mon 28 Dec 2026."; plan "about 1 h 55 min arrive 09:20 … Leaves at 07:25. Times are from
    the saved Weekday, 29 Dec 2026 timetable…", with the note "28 Dec 2026 is a Victorian
    public holiday: trains, trams and buses usually run a Saturday or Sunday timetable, so
    the weekday times here may not run." (29 Dec is the saved weekday sample; the warning
    shows for the Monday holiday).
  - Typing 99/99/9999 as the date and leaving the field put 28/12/2026 back. Typing 00:01 on
    today's date in Leave at mode put 10:07 back. "Now" returned to today 26/12/2026 at the
    live clock time (09:39) with "Leaves now" in the plan.
  - At 320×568 the calendar sat at x 4–316 (312 px wide) with document width 320. No page
    errors; screenshots reviewed.
  - Not checked: live PTV departures (GitHub Pages has no relay or PTV key), dates outside
    the timetable window, and the picker with ordered stops or a custom start.
- Pass 246, GPS track recording, rename, export, delete and discard retest on live `6bee2a7` (26 Dec 2026): no code change.
  - The "Record a GPS track" button opened "Tracks & GPS" with "Saved tracks (0)" and
    "No saved tracks yet…". Start recording created a track; simulated Ballarat fixes
    (moving about 78 m per step) gave: after 1 point Time 0:00, Distance 0 m, Points 1;
    after 4 points Time 0:07, Distance 230 m, Climb 0 m, Elevation —, Points 4, "GPS fix".
    Finish was enabled at 2 or more points.
  - Pause showed "Paused" and Resume; a 122 m move during a 2.2 s pause added no point
    (Points 4, Distance 230 m stayed). After Resume the watcher delivered the current fix
    and one more move: Points 6, Distance 380 m, Time 0:08.
  - Finish showed "Saved "Track 26 Dec 2026, 09:54"." and one saved item with meta
    "26 Dec 2026, 09:54 · 380 m · about 1 min · 0 m climb". localStorage had 1 track with
    6 points and no active track.
  - Show on map changed the button to Hide on map, and Hide on map changed it back.
  - Export GPX fired a browser download named "Track 26 Dec 2026, 09-54.gpx" and showed
    "Saved Track 26 Dec 2026, 09-54.gpx to your downloads. Open it in any app that reads
    GPX.". The sandbox could not read the downloaded file, so the GPX text was not checked.
  - Rename opened the field with the old name. Saving only spaces kept the old name. Saving
    "Ballarat walk" renamed it, and after an online reload it was still the one saved track
    with the same meta.
  - Delete asked `Delete "Ballarat walk"? This cannot be undone.`, showed
    `Deleted "Ballarat walk".`, left 0 items with "No saved tracks yet…" and stored `[]`.
  - A second recording with 2 points, then Discard recording, asked "Discard this
    recording? It will not be saved.", showed "Recording discarded.", returned the Start
    recording button, left no saved track and no active track in localStorage.
  - No page errors; screenshots reviewed.
  - Not checked: elevation and climb (the test geolocation delivered no altitude, so
    Elevation stayed —), the GPX file text, whether the line drew on the map after Show on
    map, wake lock, and background recording.
- Pass 247, Home and Work saved places retest on live `6bee2a7` (26 Dec 2026): no code change.
  - First load: chips showed Add Home, Add Work, From: My location, Public transport, Safety
    and Lucky Dip, with "No saved places yet. Add Home and Work once and they appear here,
    on every route." and no `michi.places.v1` value.
  - Add Home put "Search for your home" in the search box. "Bakery Hill" gave 17 results
    with first "Bakery Hill Suburb · Victoria 1.4 km". Picking it saved Home and opened the
    drive sheet "Bakery Hill Suburb, Victoria · 1.4 km from you" (Car, Mountain bike, Road
    bike, Walk, Public transport). After closing, chips showed Home with a × labelled
    "Remove Home (Bakery Hill)" and Add Work; the hint was gone. Stored home: id
    `town-2580334197`, name Bakery Hill, kind town, lng 143.86575, lat -37.56353, klass
    suburb.
  - Add Work put "Search for your work" in the search box. "Melbourne" gave 107 results
    with first "Melbourne City · Victoria 102 km"; the plan was "Melbourne City, Victoria
    · 102 km from you". Chips then showed Home, Work (× "Remove Work (Melbourne)"),
    From: My location, Public transport, Safety, Lucky Dip. Work stored as
    `town-21579127`, Melbourne, city, lng 144.96317, lat -37.81425.
  - After an online reload both chips and the stored home and work values were still there.
  - Tapping Home planned "Bakery Hill Suburb, Victoria · 1.4 km from you". Tapping Work
    planned "Melbourne City, Victoria · 102 km from you", with the travel modes, start
    My location, stops in order and the Invite friends button.
  - The Work × removed only Work: the chip became Add Work and stored work became null
    while home stayed. Add Work, typing "Ararat" (40 results shown) and pressing Escape
    cleared the box, set the placeholder back to "Where to?", closed the results and left
    work null. The Home × left Add Home and Add Work, both stored as null, and the hint
    came back.
  - With Home saved at 320×568 the document width was 320 (no side scroll); chips wrapped
    onto more rows. No page errors; screenshots reviewed.
  - Not checked: account sync of saved places (GitHub Pages has no relay), adding places
    while signed in, and cross-tab updates.
- Pass 248, offline field guide and saved cards retest on live `6bee2a7` (26 Dec 2026): no code change.
  - Safety home had the guide row "First aid, recovery, bushfire and survival · 18 short cards
    that open with no signal". The guide head read "Field guide — Stored in the app, opens
    with no signal" and the note said "18 cards in 4 topics"; the four topic rows were First
    aid, Recovery and the track, Bushfire and weather, Signalling and survival. There was no
    Saved cards section at first. The footer note was "A guide only. It does not replace
    first-aid training. In an emergency, call 000.".
  - First aid showed "6 cards" (Snake or funnel-web bite, Severe bleeding, Head knock or
    concussion, Suspected broken bone or dislocation, Heatstroke or heat exhaustion, Cold
    and hypothermia). Snake or funnel-web bite opened with its summary, 6 steps, 4 do-not
    items, the "Start Snake bite SOS" and "Save card" buttons, and the footer note.
  - Save card changed the button to "Saved" (`aria-pressed="true"`) and stored
    `["snake-bite"]`. Back twice showed "Saved cards (1)" with "Snake or funnel-web bite ·
    First aid ›". Opening that row showed "Saved" pressed; tapping it changed to "Save card"
    (`aria-pressed="false"`), stored `[]`, and the guide had no Saved cards section.
  - Recovery and the track showed "5 cards"; saving Bogged or stuck 4WD stored `["bogged"]`.
    Bushfire and weather showed "3 cards"; saving Flash flood stored `["bogged",
    "flash-flood"]`. The guide showed "Saved cards (2)": "Bogged or stuck 4WD · Recovery and
    the track ›" and "Flash flood · Bushfire and weather ›"; both stayed after a reload.
  - Un-saving Bogged or stuck 4WD from its saved row left "Saved cards (1)" and stored
    `["flash-flood"]`; after another reload it was still 1. In a second run, saving Flash
    flood, reloading, opening the saved row and un-saving it left no Saved cards section
    and stored `[]`, also after a reload.
  - Signalling and survival showed "4 cards" (6 + 5 + 3 + 4 = 18). At 320×568 the card "Stay
    put or walk out — Signalling and survival" showed 5 steps and the "Start Lost or
    off-track SOS" and "Save card" buttons; the document width was 320 and no element sat
    outside the screen. Back returned to "Signalling and survival · 4 cards".
  - No page errors; screenshots reviewed.
  - Not checked: starting an SOS from a card button (visible, not pressed), the guide after
    cutting the network, and keyboard or screen-reader focus handling.
- Pass 249, public transport "leave now" refresh and a picked time staying fixed on live `6bee2a7` (26 Dec 2026): no code change.
  - At Melbourne clock 10:53 the Ballarat to Melbourne plan showed "Leaves now at 10:53",
    picker time 10:53 and "Walk 1.1 km to Ballarat Station 10:53–11:07 · about 14 min".
    The clock reached 10:54:02 while the plan was still showing 10:53; a `visibilitychange`
    event on the visible page then replanned it to "Leaves now at 10:54", picker 10:54 and
    "Walk 1.1 km to Ballarat Station 10:54–11:08 · about 14 min".
  - Pressing "15 minutes later" set 11:09: "Leaves at 11:09 on Sat 26 Dec 2026" and
    "Walk 1.1 km to Ballarat Station 11:09–11:23 · about 14 min". A visibility event kept
    the same caption, picker time and first step.
  - In a second run at 10:54:35, choosing Arrive by with no picked time seed the picker to
    12:25 (90 minutes ahead, rounded up to five minutes). Switching back to Leave at gave
    "Leaves at 12:25 on Sat 26 Dec 2026" and "Walk 1.1 km to Ballarat Station 12:25–12:39
    · about 14 min". After the real clock passed to 10:55:02, a visibility event left the
    caption, picker time 12:25 and first step 12:25–12:39 unchanged.
  - No page errors.
  - Not checked: the Arrive-by result text in the second run was captured while the plan
    was still being worked out (pass 245 checked an Arrive-by plan), real phone background
    behaviour, and a chosen time passing midnight.
- Pass 250, live route guidance, off-route reroute and arrival retest on live `6bee2a7` (26 Dec 2026): no code change.
  - Fresh context 360×740, device at Ballarat, light theme. "lal lal falls" gave "Lal Lal
    Falls Hotel Pub, Lal Lal 19.1 km", "Lal Lal Falls Scenic Reserve Reserve, Lal Lal
    19.1 km" and "Lal Lal Falls Attraction, Lal Lal 19.3 km". Picking the Attraction showed
    "19.3 km from you" and "23.7 km about 22 min No freeways on this route." with climb
    199 m, descent 179 m, steepest 8.1%, high point 549 m and 342 m of unrated track.
  - Pressing the floating Start opened guidance: banner "← 360 m Turn left", bar "23.7 km ·
    about 22 min Following your position Voice on End"; the SOS button had aria-label
    "Open Safety and SOS".
  - Moving to points near -37.60, 143.90 (south-east of the route): remaining went to
    "16.8 km · about 15 min" with "↖ 460 m Bear left", then after the reroute "17.5 km ·
    about 16 min" with "← 430 m Turn left".
  - Moving far west to about -37.5622, 143.70: fixes 1–3 kept the original route ("↗ 790 m
    Bear right", 23.4 km · about 21 min); fix 4 rerouted to "→ 920 m Turn right", "44.8 km
    · about 33 min", and the notice cleared. A note: between simulated fixes a transient
    "Koro Maps cannot get a GPS fix right now. Move somewhere with a view of the sky."
    notice appeared and cleared on the next fix (geolocation emulation); the reroute notice
    "You are off the route. Finding a new way…" was not painted long enough to be seen.
  - Moving to the attraction (-37.65509, 144.03551) showed banner "Arrived — You have arrived
    at your destination." and bar "Arrived — Trip complete — Voice on — Done". Done closed
    guidance and returned the drive plan for Lal Lal Falls Attraction with Start.
  - No page errors; screenshot reviewed.
  - Not checked: spoken audio, map rotation to heading, turn-by-turn prompts while moving
    smoothly along the route, seeing the rerouting notice, and offline guidance.
- Pass 251, Lucky Dip with several past trips; one wording fix (26 Dec 2026, live `6bee2a7`, code `7df15b9`).
  - With no trips, the Lucky Dip chip dialog said "Lucky Dip picks a random place from your
    past trips. Plan a trip to a place first, then come back and spin." with one Close
    button, focused.
  - Planned four trips: Bakery Hill Suburb (1.6 km about 2 min), Lal Lal Falls Attraction
    (23.7 km about 22 min), Bakery Hill again, and Melbourne (115 km about 1 h 10 min).
    `michi.visits.v1` held 3 places: Melbourne count 1, Bakery Hill count 2, Lal Lal Falls
    (poi, klass "Attraction, Lal Lal") count 1.
  - First pick: "Bakery Hill / Town / Planned 2 times, last on 26 Dec 2026." with focus on
    Plan trip and buttons Close, Spin again, Plan trip. Twelve presses of Spin again changed
    the place every time (no repeat in a row) and every pick came from the three places:
    Bakery Hill, Melbourne and Lal Lal Falls. Melbourne showed "Town / Planned once",
    Lal Lal Falls showed "Shop or service · Attraction, Lal Lal / Planned once".
  - Bug: calling a waterfall attraction a "Shop or service" was wrong. `VISIT_KIND_LABEL.poi`
    in `client/src/data/visits.ts` now reads "Place" (commit `7df15b9`). `visits.test.ts`
    3/3 pass, `npm run build` ok; "Hosted web app" deployed `7df15b9` and `build.json` sha is
    `7df15b9`. Retest on live: the dialog read "Lal Lal Falls / Place · Attraction, Lal Lal
    / Planned once, last on 26 Dec 2026." and no longer said "Shop or service".
  - Plan trip on the picked Bakery Hill closed the dialog and opened its plan ("Bakery Hill
    Suburb, Victoria · 1.4 km from you", 1.6 km about 2 min); visits changed Bakery Hill
    count 2 → 3 with a newer lastMs.
  - After a reload the 3 visits and counts 3, 1, 1 were still stored. Clicking the empty
    search box showed "WHERE TO? Cancel Lucky Dip A random place from your past trips";
    choosing it opened the same dialog; Close returned the 6 map chips.
  - No page errors.
  - Not checked: the 60-place cap in the browser (pure logic covered by tests), the random
    weighting over many spins, and trips older than 30 days (would need a changed clock).
- Pass 252, offline saved copy after the `7df15b9` deploy on live `7df15b9` (26 Dec 2026): no code change.
  - Fresh context 360×740, Ballarat, light theme. The Data panel read "Fuel prices are 2
    days old. Prices are a snapshot, about a day behind the pump. Timetable is valid to
    21 Mar 2027. Checked just now. You have the latest saved data." and "Saved copy 31
    files, 80.3 MB".
  - Cache Storage held one cache, `michi-shell-929dc1ca74a1` (the new build's version; the
    old build used `michi-shell-506af1e667a8`), with 32 entries (31 files plus the saved-copy
    manifest). `navigator.storage.estimate()` reported 80.4 MB used.
  - With the context set offline, a reload returned status 200, title "Koro Maps", the 6 map
    chips and the note "Offline — Using the map saved on this device. Drives, rides, walks,
    th…". Offline search for "Melbourne" gave "Melbourne City · Victoria 102 km"; the plan
    was "115 km about 1 h 10 min Uses 102 km of freeway", heading "Melbourne City, Victoria
    · 102 km from you", with the sheet note "Offline. It uses the map, trails, saved
    timetable, fuel prices and speed limits on this device. Group drives need the internet."
    and the Start button. Screenshot reviewed.
  - No page errors.
  - Not checked: "Clear and save a new copy" on this build (button present; pass 240 checked
    it on `6bee2a7`), offline guidance, and a real phone.
- Pass 253, garage load, fuel grade and brand settings with the Mildura fuel stop plan on live `7df15b9` (26 Dec 2026): no code change.
  - Fresh context 360×740, Ballarat, light theme. In Garage, "Add your own car" with Year
    2019, Make Test, Model Fuel Van, name Fuel Van, 10 L/100 km, 30 L tank and the default
    Unleaded 91 (fuel options: Unleaded 91, Premium 95, Premium 98, Diesel, LPG) saved
    "Fuel Van (2019 Test Fuel Van) · ACTIVE · YOUR CAR · Unleaded 91 · 10.0 L/100 km (your
    figure) · 30 L tank · about 300 km on a full tank".
  - Edit car → "Lowest petrol grade": Premium 98 only; "Load or towing": Caravan or heavy
    trailer (+35%); fuel brand BP ticked → Save changes. The card read "Fuel Van (2019 Test
    Fuel Van) · ACTIVE · YOUR CAR · Unleaded 91 (98 only) · 10.0 L/100 km (your figure) ·
    with caravan about 13.5 L/100 km · 30 L tank · about 222 km on a full tank · BP only".
  - Melbourne plan (115 km, about 1 h 10 min): car line "Fuel Van … with caravan about 13.5
    L/100 km · 30 L tank"; "Fuel stops must sell Premium 98 and be BP."; "Cheapest Premium
    Unleaded 98 on this route: 210.9 c/L at BP Energy Fuel. The fuel this drive uses would
    cost about $32.60 at that price."; "One full tank covers this drive, arriving with
    about 14.5 L."
  - Mildura plan (heading 404 km from you; route 442 km, about 4 h 38 min): same car line and
    "Fuel stops must sell Premium 98 and be BP."; "Cheapest Premium Unleaded 98 on this
    route: 219.9 c/L at BP Red Cliffs. The fuel this drive uses would cost about $131.19 at
    that price."
  - The "One tank is not enough" alert said the Fuel Van holds 30 L and uses about 13.5
    L/100 km with caravan, so a full tank goes about 222 km; the 442 km drive uses 59.7 L of
    Premium Unleaded 98; it found 3 stations and picks the cheapest at each stop. Its "Point
    of no return" text: no station selling Premium Unleaded 98 with a published price for
    205 km between BP DONALD and Hattah Outback Roadhouse; a full tank with the 4.5 L
    reserve covers about 189 km; from about 359 km along the next matching station is out of
    reach; fill up at BP DONALD, next is Hattah Outback Roadhouse at 375 km. Not now / Plan
    the stops.
  - Pressing "Plan the stops" gave "One tank is not enough, so the plan adds 3 fuel stops on
    the way." and these stops (all Premium 98, all BP brand — Hattah Outback Roadhouse has
    brand "BP" in the price feed):
    1. BP MITCHELL PARK, 361 Learmonth Road, Mitchell Park 3355 — 222.9 c/L, 8.2 km along,
       937 m off route; put in 1.1 L for $2.46.
    2. BP DONALD, 104 Wood Street, Donald 3480 — 224.9 c/L, 170 km along, 3 m off route; put
       in 21.9 L for $49.17.
    3. Hattah Outback Roadhouse, 3478 Calder Highway, Hattah 3501 — 239.9 c/L, 375 km along,
       47 m off route; put in 13.5 L for $32.44.
    "Fuel bought on the way: $84.07. The car starts on a full tank."; the footer read
    "Invite friends to this drive" and the map showed stop pins 1, 2, 3. Screenshots seen.
  - Observation: the Point of no return sentence does not repeat the BP-only brand choice,
    though the stop list and the gap calculation do use the brand filter.
  - No page errors. Escape closed the drive sheet. One first click on the drive sheet Close
    button timed out in the first run; the same button had normal bounds (304, 280, 48×48)
    and worked in the next run.
  - Not checked: closed-on-arrival stations on this route, removing the load again, other
    brands, and a real departure time.
- Pass 254, blue dot wrong and route crossing a river with no bridge (26 Dec 2026, code `d6051b9`).
  - Report: in dark mode on a live/nearby route, the blue dot sat in the river and the route
    crossed the river on a straight diagonal with no bridge; red destination pin on a street
    north of the water.
  - Cause: the map asked the browser for a low-accuracy position (`enableHighAccuracy: false`,
    cached up to 30 s) and accepted any accuracy. A network or cell fix can be hundreds of
    metres out, so the dot and route start landed in the river; from an off-road point the
    router adds a straight approach line to the nearest road, which was across the water.
  - Fix: `MapScreen.tsx` now asks for a high-accuracy fix (`enableHighAccuracy: true`,
    `maximumAge: 0`, timeout 20 s). `isPreciseLocationFix()` in `geo.ts` rejects fixes whose
    accuracy radius is over 50 m (no dot, no route start from it; start stays "Melbourne CBD"
    until a precise fix arrives). The dot label is now "Your position". README updated.
  - Tests: `map.test.ts` 5/5 pass (new precision test); `npm run build` ok, service worker
    cache `michi-shell-b6a42fc49713`. Live `d6051b9` verified: with a simulated 800 m fix at
    Ballarat the .me dot was absent and the chip said "From: Melbourne CBD"; switching the
    same page to a 10 m fix showed the blue dot and "From: My location".
  - Not checked: a real phone GPS outdoors, a phone with Precise Location turned off, and a
    destination placed off-road on the far side of a river (the straight approach line from
    a chosen place or pin to the nearest road is unchanged).
- Pass 255, map names for reservoirs, roads, waterfalls, mountains and shopping centres (26 Dec 2026, code `7fcf24c`, `a4e928e`, `da285cf`).
  - Report: "make the place show the names of the reservoirs, roads, waterfalls, mountains, and other things like shopping centres". The basemap tiles had shapes only, and the only names were Melbourne CBD street labels from the old fixture.
  - Added one state-wide labels fixture `client/public/fixtures/victoria-labels.json.gz` (2.93 MB gzip, 324,737 anchors, 103,088 names), built by `scripts/build-victoria-labels.py` from the OSM extract, `victoria-towns.geojson`, `victoria-pois.json.gz`, `melbourne.geojson` and `victoria-highways.geojson`.
  - Types and counts: local roads 193,645, secondary 55,057, primary 29,799, motorway 6,206; creeks 14,598; parks and reserves 10,780; visitor places 4,672; rivers 3,233; peaks 2,448; ponds 1,193; shopping centres and department stores 635; reservoirs/lakes/dams 604; suburbs 564; waterfalls 527; villages 421; towns 180; national parks 166; cities 9. A lake and a suburb with the same name (Lake Wendouree) both stay.
  - New `client/src/data/mapLabels.ts` parses the fixture and finds labels in the current view at the current zoom. `useMap` draws them as DOM labels (like the old street names) with priority declutter: cities, water, shopping centres, waterfalls and peaks beat local roads. `MapScreen` measures the top controls and uses the open sheet height so names stay in the clear map area. Separate CSS styles in light and dark themes: blue italic water, green parks, amber peaks with a ▲ mark, bold shopping names, muted road names.
  - Zoom levels (MapLibre): cities from 4.5 (whole-state view is 4.61 on a phone), towns 8.2, national parks 8.5, reservoirs/dams 9.5, motorways 9.5, peaks 10, primary roads 10.5, rivers 10.5, waterfalls 11.5, secondary roads 12, parks/ponds 12.5, shopping 13.5, visitor places 14, local roads 14.2.
  - Tests: `mapLabels.test.ts` 4/4 and `map.test.ts` 5/5 pass; `npm run build` ok, sw cache `michi-shell-e5509f2201cf`. README updated.
  - Live `da285cf` verified on 390 x 844: Lake Wendouree (water), Wendouree Parade and Howitt Street (roads), Central Wendouree Bowling Club (POI) at the lake; Stockland Wendouree and Harvey Norman (shopping), Wendouree (suburb), parks and roads at Wendouree; Lal Lal Falls and Granite Falls (waterfalls) and local roads at Lal Lal Falls; Mount Hotham (peak) and Great Alpine Road at Mount Hotham; whole-state home view showed Traralgon (city) in the clear band below the measured top controls (header bottom 358 px, label top 481 px). Dark theme showed the water label in light blue `rgb(157, 195, 255)`; light and dark screenshots reviewed. No page errors.
  - Observation: labels on a 390 px phone are limited by the tall top chips and "No saved places" hint (header 358 px), so the clear map band is small until places are saved or the sheet opens; roads near the lake fell behind the top controls and were hidden, not moved. At whole-state view only one city name fits after declutter.
  - Not checked: iPhone/Android real devices and label drawing performance while dragging on a slow phone; iOS app map labels are unchanged (Mac-only), Lake Hume on the NSW border is not in the water labels (clipped from the OSM extract), and a destination label chosen off-road still uses the old straight approach line.
- Pass 256, offline saved copy with the new map names on live `da285cf` (26 Dec 2026): no code change.
  - Fresh browser opened `https://bhattiabdullah1959-wq.github.io/KoroMaps/app/`: the service worker saved cache `michi-shell-e5509f2201cf` with 33 entries, including `/fixtures/victoria-labels.json.gz` and `/fixtures/victoria-basemap.pmtiles`; the page was controlled by the worker.
  - Switched the browser offline and reloaded: the page title was Koro Maps, the map canvas loaded, the blue dot showed at the simulated position, and the whole-state view showed the Traralgon city name. Pressing the locate button centred on Lake Wendouree and the water name "Lake Wendouree" appeared. No page errors.
  - Not checked: offline route planning again (pass 252 covered it), Data panel saved-copy size and clear/re-save, and a real phone offline.
- Pass 257, map layers panel on live `da285cf` (26 Dec 2026): no code change.
  - Fresh 390 x 844 browser at Blackwood (simulated -37.47, 144.3): Map layers button opened the sheet "Map layers" with a close button, 10 legend rows and switches 4WD tracks and grades, Contour lines and Terrain shading all on (`aria-checked` true). Map layers `hillshade-layer`, `contour-line`, `contour-index` and all five `tracks4wd-*` layers were visible. No loading or error lines. "Elevation at the map centre: 144 m." The panel showed all three as saved on this device.
  - Turned all three off: switches read false, every one of those eight map layers became hidden (`none`), and `michi-layers-v1` held `{"tracks4wd":false,"contours":false,"hillshade":false}`.
  - Reloaded: the sheet still showed all three off, all eight map layers stayed hidden, and the saved value was unchanged. Turned all three back on: switches true, all eight layers visible, saved value all true.
  - Dark theme reload: sheet and switches showed in dark colours, all three on and all eight layers visible. Light and dark screenshots reviewed. No page errors.
  - Not checked: visual track colours, dashes, seasonal dots and gates at a zoomed-in track, track details popup, and a real phone.
- Pass 258, place search and drive plan with the new map names on live `da285cf` (26 Dec 2026): no code change.
  - Fresh 390 x 844 browser at Ballarat (simulated -37.5622, 143.8503): typing "Lal Lal Falls" showed Lal Lal Falls Hotel (Pub, 19.1 km), Lal Lal Falls Scenic Reserve (Reserve, 19.1 km) and Lal Lal Falls (Attraction, 19.3 km), nearest first. Tapping the first result opened the drive sheet for the hotel: car 25.3 km, about 21 min, climb 283 m, steepest 9%, high point 557 m, plus warnings for 119 m of unrated track and 45 m passing a gate. Escape closed the sheet.
  - Typing "Stockland Wendouree" showed one result: Stockland Wendouree, Shopping centre, Wendouree, 3.8 km. Tapping it opened the drive sheet: car 4.9 km, about 5 min, climb 20 m, high point 463 m, speed limits 40, 50, 60 km/h. The map showed the blue route, destination pin and names Lake Wendouree, Soldiers Hill and Creswick Road.
  - Map names: about 1.5 s after tapping a result, a name from the old whole-state view (Shepparton) still sat under the open sheet while the route fitted to the new view. By 6 s the names were only Lake Wendouree, Soldiers Hill and Creswick Road, all in the clear area between the top bar (bottom 68 px) and the sheet (top 304 px), except the rotated Creswick Road box started at 67 px (1 px at the edge of the top bar). After panning with the sheet open, only Ballarat and Lake Wendouree showed, both in the clear area. No page errors.
  - Not checked: turning on Walk, Mountain bike, Road bike and Public transport for these two destinations, starting the turn-by-turn guidance, and a real phone; visual colours of track warnings on the map.
- Pass 259, hosting the relay with the built app on Render (26 Dec 2026): deploy files and README steps; not deployed live.
  - Added `render.yaml` at the repo root: one Render Node web service `koro-maps-victoria` in Singapore on the `starter` plan ($7/month) with a 1 GB disk at `/var/data` ($0.25/month, about $7.25/month total plus tax). Node 22.22.0, branch `main`, build `cd client && npm ci --include=dev && npm run build`, start `node relay/server.mjs`, health check `/api/health`, `STATIC_DIR=client/dist`, `PUBLIC_URL` from the service's `RENDER_EXTERNAL_URL`, and all five JSON state files on the disk (`accounts.json`, `friends.json`, `groups.json`, `push.json`, `vapid.json`). Checked the YAML against Render's published schema: no unknown keys, plan `starter`, region `singapore` and runtime `node` are valid enum values.
  - README: new section "Host it online with accounts (Render)" with exact dashboard steps, cost, optional Google/Facebook/email/PTV variables and callback URLs, custom domain, backups and limits; the Hosted copy section points to it.
  - Local check of `PORT=3199 STATIC_DIR=client/dist PUBLIC_URL=https://koro-maps-victoria.onrender.com node relay/server.mjs` on the existing `client/dist` build: `/api/health` returned `{"ok":true,"rooms":0}`; `/`, `/sw.js`, the manifest, favicon, icons, JS, CSS and `/fixtures/victoria-labels.json.gz` (HEAD, 2,933,179 bytes, ETag) returned 200; `/api/auth/config` returned local true, google true with test keys; Google start redirected to Google with `redirect_uri=https%3A%2F%2Fkoro-maps-victoria.onrender.com%2Fapi%2Fauth%2Foauth%2Fgoogle%2Fcallback`. Register with `X-Forwarded-Proto: https` returned 201 and a cookie with HttpOnly, SameSite=Lax and Secure; `/api/auth/me` worked; a places sync PUT returned rev 1; after stopping and restarting the relay on the same files, login and sync still worked and the files were written under the test folder. Test data was in a temporary folder and was removed.
  - Not done or not checked: no Render account, billing or API key was available, so the service is not created or live; the app served from the relay root was not opened in a browser, so the Account sheet on Render is untested; Google/Facebook sign-in callbacks, mail webhook delivery, real Web Push, custom domain and the persistent disk on Render were not tested. The free Render plan cannot keep accounts (no disk, sleeps after 15 minutes).
- Pass 260, Lucky Dip in the search bar only with a random new place near a past trip (26 Dec 2026, live `2dea002`, code `2dea002`): code change.
  - Web: removed the Lucky Dip chip from the home map controls; the only entry is the Lucky Dip row in the empty "Where to?" search box (subtitle "A random new place near your past trips"). Closing the dialog now puts focus back on the search box and its quick panel.
  - New rule in `client/src/data/visits.ts`: `luckyDip(visits, candidates, random, excludeId)` picks one past visit at random (uniform, not weighted by count or age), then a random unvisited place near it. Candidates are towns, trail heads (placeholder names like "(dead end)" skipped) and shops/services, with the same ids as search results. A visited town suggests a new town; a visited trail a new trail; a visited place a new place of the same category (falling back to any place, then any kind); a visited street or address suggests a town, trail or place with the kind chosen at random first. Rings are 50 km, then 150 km, then all of Victoria. Places in the visits list are excluded by id and by same folded name within 300 m. Spin again leaves out the place just shown when another exists. `luckyKindLabel` gives "Town · Suburb", "Place · Attraction, Lal Lal", "Trail · Track". The place list loads on demand on the first Lucky Dip, with a "Finding a new place…" dialog state and Close.
  - Dialog (`LuckyDipDialog.tsx`): shows "A random new place near somewhere you have been.", the place name, kind, and "New place, X km from <past trip>, which you planned before.", with Close, Spin again and Plan trip. Plan trip opens the normal drive plan and records the new place as a visit, so it is not picked again. With no visits it says "Lucky Dip finds a new place near one of your past trips. Plan a trip to a place first, then come back and spin."
  - `client/tests/visits.test.ts` rewritten: 9/9 pass (visit storage, pool ids, new town near visited town, uniform anchors, same-category places, Spin again, street/address balanced kinds and ring widening, null cases and labels). `cd client && npm run build` ok, cache `michi-shell-db242a81eace` (32 files). README Lucky Dip bullet and sync note updated. iOS Swift not changed; section 9 added to `ios/MAC-CHECKLIST.md`.
  - Live check on `2dea002` (fresh browser, service workers blocked to skip the 83 MB precache; expected relay 404 console lines on Pages, no page errors):
    - 390 x 844 at Ballarat: home chips were Add Home, Add Work, From: My location, Public transport, Safety; no Lucky Dip chip (`chip--lucky` count 0). Clicking the empty search box showed "WHERE TO? Cancel Lucky Dip A random new place near your past trips". With no visits, the dialog showed the new no-trip text and one Close button; Close closed it, focused `searchbar__input` and reopened the quick panel.
    - Seeded 3 stored visits (Lal Lal Falls place ×2, Bakery Hill town ×3, Ballarat city ×1): first pick "Little Hampton / Town · Village / New place, 44.3 km from Ballarat, which you planned before." took about 3 s while the place list loaded.
    - 10 picks over 9 spins: Golden Spring (Attraction, 40.0 km from Lal Lal Falls), Magpie (Town · Suburb, 8.4 km from Bakery Hill), Mount Pleasant (2.1 km from Ballarat), Wendouree (4.5 km), Warrenheip (5.9 km), Mount Helen (6.7 km from Bakery Hill), Beaufort (45.1 km from Bakery Hill), Little Hampton (44.0 km), Gordon (21.4 km), Rokewood Lagoon (Attraction, 38.6 km from Lal Lal Falls). No immediate repeats, all 10 names different, none of the 3 visited places, anchors from all 3 past trips.
    - Plan trip on Wyuna Spring (Attraction, Daylesford; 39.3 km from Lal Lal Falls): dialog closed, drive sheet showed "Wyuna Spring, Attraction, Daylesford · 38.0 km from you" and "47.6 km about 35 min"; `michi.visits.v1` gained Wyuna Spring with `poi-wyuna-spring--37.3121,144.1438`. After closing the sheet and reopening Lucky Dip, 6 spins (Haddon, Soda Spring, Sawdust Heap, Ballarat East, Carmans Tunnel, Redan) never showed Wyuna Spring.
    - 360 x 740 screenshots reviewed (home with 5 chips, quick panel, dialog "Bunjil / Place · Attraction, Little River / New place, 48.1 km from Lal Lal Falls, which you planned before."): all fit inside the screen, no horizontal overflow (scrollWidth 360).
  - Not checked: the iPhone app still has the old chip and old pick rule; no trail pick appeared in the live sample (logic tested); offline use after the new build; statistical fairness of the random picks.
- Pass 261, zero-cost accounts: free Render web service + free Upstash Redis state store (26 Dec 2026): code, config and docs; not deployed.
  - New `relay/remote.mjs`: zero-dependency Upstash Redis REST client using built-in `fetch`. `upstashConfigFromEnv` reads `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` and optional `STATE_KEY_PREFIX` (default `koro-maps:state:`); it returns null when neither is set and throws when only one is set or the URL is bad. `createUpstashStore` writes queued files in one `/pipeline` SET batch (latest value per file wins), retries failed writes with backoff, and has `flush(ms)` for shutdown/tests. `restoreRemote` does one MGET and restores all five JSON state files (`accounts.json`, `friends.json`, `groups.json`, `push.json`, `vapid.json`) to the local cache before the relay reads them; local files missing remotely are uploaded once (migration step). A failed remote read stops startup so an empty relay cannot overwrite remote data.
  - Relay hooks: `auth.mjs`, `friends.mjs`, `push.mjs` (subscriptions and generated VAPID key) and `server.mjs` group rooms accept an optional `onPersist` callback that receives the same JSON written locally; existing local-only behavior is unchanged when no callback is passed. `server.mjs` isMain restores remote files before creating services, logs `remote store: on` or `off`, mirrors every save, and on SIGTERM/SIGINT flushes queued writes for up to 6 s before exit.
  - `render.yaml`: switched from paid `starter` + 1 GB disk ($7.25/month) to `plan: free`, no disk, local cache files under `/tmp/koro-maps/*.json`, and `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` as `sync: false` blueprint prompts. Kept Node 22.22.0, Singapore, build, start, `/api/health`, `STATIC_DIR=client/dist` and `PUBLIC_URL` from `RENDER_EXTERNAL_URL`.
  - README "Host it online with accounts (Render)" rewritten for $0/month with no card (Render free + Upstash free), exact Upstash database and Render Blueprint steps, restart persistence check, optional providers/PTV, weekly keep-awake, custom domain, backups and limits (15 min sleep, ~1 min wake, 5 GB/month outbound, Upstash 30-day idle archive and 500K commands/month). Relay env vars paragraph documents the Upstash variables. New `.github/workflows/keep-data-alive.yml` sends a weekly Upstash `PING` when repository secrets `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` are set, and exits 0 without them.
  - Tests: new `client/tests/remoteStore.test.ts` uses a local fake Upstash REST server and spawns the real relay. Checks setting validation, pipeline write + retry after a temporary failure, MGET restore + local-to-remote seeding, and a full restart: register `remote-test@example.com`, save Home `Ballarat`, read the Web Push key, wait for Upstash writes, stop the relay, start it with a fresh empty data folder, then login returns 200, synced Home is `Ballarat` and the Web Push key is unchanged; logs show `remote store: on · 2 file(s) restored`. Ran `node --test tests/remoteStore.test.ts tests/account.test.ts tests/friends.test.ts tests/group.test.ts tests/push.test.ts`: 54/54 pass. No client source changed, so no web build was run.
  - Not done or not checked: no Upstash account/token, Render account or API key was available, so neither service was created and nothing was tested against real Upstash or Render. The real Upstash REST replies, Render free sleep/wake, dashboard Blueprint prompts, the keep-awake workflow run and the Account sheet served from Render are not tested. The GitHub Pages copy remains static with no relay, so accounts still need the free Render + Upstash setup to go live. iOS app unchanged.
- Pass 262, map place names stay still while the map moves (26 Dec 2026, live `845e145`, code `845e145`): code change.
  - Report: "when i move the map, all the labels moves, make them stay in one spot without moving". Before, `useMap.ts` projected place names again on every `move` frame and on each `moveend`; during a drag MapLibre can fire `moveend` between frames, so names slid, swapped and decluttered while the map was under the finger.
  - Change in `client/src/map/useMap.ts`: `refresh(updateLabels = true)` skips `setLabels` while `movingRef` is true. `movingRef` is set by `movestart`, any `move` frame, and a canvas `pointerdown`; it clears 140 ms after the last `moveend`/`dragend`/pointer release only when no pointer is down. Active pointers are tracked in a Set on the canvas (`pointerdown`) and window (`pointerup`, `pointercancel`, `blur`), so a held finger or mouse keeps names frozen and post-release inertia does not place them early. `move` frames still call `refresh(false)`, so pins, the blue dot, the scale bar and bearing keep following the map. `dragstart` still sets `panned`.
  - README map controls bullet updated: pins, blue dot and scale follow the map; place names stay at their last screen spot while the map moves, then go to their new spots when it stops. iOS app not changed (Mac-only).
  - Checks: `map.test.ts` + `mapLabels.test.ts` 9/9 pass; `npm run build` ok, cache `michi-shell-9747d22408ef` (asset `index-ItA6OArN.js`). GitHub Actions `Web client checks` and `Hosted web app` both success on `845e145`.
  - Live check on `845e145` after clearing the old service worker and caches, 390 x 844, fresh load. Drag from (195, 500) to (60, 400) while holding: before `Shepparton (150.0, 400.3)`, `Mildura (38.3, 295.8)`; after first move, after second move and after a 500 ms hold mid-drag all three samples were the same `Shepparton (150.0, 400.3)`, `Mildura (38.3, 295.8)`; 1.6 s after mouse up they became `Traralgon (66.4, 389.0)`, the new view. Wheel zoom test: before `Traralgon (87.4, 365.0)`; 60 ms after rolling the wheel still `Traralgon (87.4, 365.0)`; 1.2 s after the wheel stopped `Traralgon (49.9, 302.0)` and `Wodonga (71.7, 149.3)`. Second drag after reload: before and during drag `Shepparton (171.0, 376.3)`, `Mildura (59.3, 271.8)`; 1.5 s after release `Traralgon (127.4, 395.0)`. Tested build loaded `assets/index-ItA6OArN.js`.
  - First tries `84dfe83` and `dd8c89b` did not hold: live drags showed the names updating mid-drag (a pause while the mouse was down refreshed them, and MapLibre fires move-end events during a drag). Fixed by tracking canvas pointer down/up directly and waiting for a quiet spell.
  - Not checked: real touch drag or two-finger pinch on a phone, labels during route fitting or live-guidance ease, and whether a short 140 ms hold after releasing the mouse before inertia starts could ever update names early (inertia normally continues moving the map each frame).
- Pass 263, run the relay at home for free: start script and README guide (26 Dec 2026): code and docs; no cloud changes.
  - New `scripts/start-home-relay.mjs` (zero dependencies, runs on Node 22+ on Linux, macOS and Windows): checks the Node version and paths; runs `npm ci --include=dev` in `client` on first run if `client/node_modules` and `client/dist/index.html` are both missing; rebuilds the web app when dependencies are present (or uses an existing build if dependencies are missing); deletes `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` from the child environment so home mode is local-only; starts `relay/server.mjs` with `PORT` (default 3000), `HOST` (default 0.0.0.0) and `STATIC_DIR=client/dist`; waits for `/api/health`; prints this computer URL, each LAN IPv4 URL, the data folder, the always-on warning, what it can do, HTTPS limits on plain LAN HTTP, and the Tailscale Funnel steps; forwards SIGINT/SIGTERM to the relay and exits with its code.
  - README: new section "Run it at home for free (no cloud limits)" before the Render section, and a pointer from "Hosted copy". It states in bold that the computer must stay on all the time, lists the script command, port override, home Wi-Fi steps and firewall note, and explains that plain `http://192.168...` lets the map, accounts and sync work but can block exact location, offline saving and push notifications; Tailscale Funnel HTTPS fixes those. It gives Tailscale Funnel steps (`tailscale funnel --bg 3000`, MagicDNS/HTTPS, `PUBLIC_URL` for OAuth callbacks and notifications, Google/Facebook callback paths, public-link warning), free Personal plan facts (no card, non-commercial, 3 users/100 devices, beta Funnel with unpublished speed limits and no monthly traffic cap listed), what the relay can do, saved files in `relay/.data/`, backup advice and the limits (computer disk, memory, upload speed, power and internet; relay off when the computer is off).
  - Checks: `node --check scripts/start-home-relay.mjs` passed. Ran `PORT=3188` with temporary data files: script built the web app (`michi-shell-9747d22408ef`), relay answered `/api/health` with `{"ok":true,"rooms":0}`, `/` returned `<title>Koro Maps</title>`, and the banner printed localhost, the LAN URL `http://10.90.3.22:3188`, data folder and Tailscale steps. First shutdown check killed only the shell wrapper (my test command put the whole `&&` chain in the background), leaving test relay PIDs 14156/14220 on port 3188; stopped them by PID, then reran properly on port 3189 (parent PID 14341, relay PID 14408): SIGTERM exited both and closed the port. Ran again on port 3190 with fake `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` in the shell: log showed `remote store: off` and the port closed after SIGTERM. Temporary folders were removed.
  - Not checked: running the script on real Windows or macOS, firewall prompts, a real phone on home Wi-Fi, a real `tailscale funnel` run or Funnel HTTPS URL, and Google/Facebook sign-in or push notifications through Funnel. Tailscale Funnel and plan facts come from Tailscale docs and recent public summaries checked on 26 December 2026. No client source changed.
- Pass 264, SOS push alerts, holiday timetables, late-night fuel warning, live sync, battery presets, graph prewarm and SOS tab warnings (26 Dec 2026): code, tests and docs.
  - SOS push: `relay/sos.mjs` calls an `onUpload` hook for signed-in `via: 'self'` uploads; `relay/friends.mjs` exports `emergencyWatchers(uid)` (mutual friends whose edge marks the uploader as emergency contact); `relay/server.mjs` dedupes per SOS code and calls `pushService.notify` with `kind: 'sos'`, uploader name, `url: '/#sos=<code>'`, `urgency: 'high'`, TTL 48 h. Uploader path derived from same-origin `Referer`, else `/`. `relay/push.mjs` accepts per-call urgency/TTL options. Service worker shows SOS pushes with `requireInteraction`, per-code tag, renotify, vibration and Android-style `data.sos`; invite behaviour unchanged. `client/tests/push.test.ts` checks one alert to the marked contact only, high urgency, 48 h TTL, payload decrypt, no repeat on same code, no push for signed-out upload, new alert for new code. UI text now says emergency contacts with notifications get a Web Push alert.
  - SOS tab close: `SafetySheet.tsx` tracking now runs for any view inside the open sheet while SOS is active, asks the browser to confirm unload, requests a screen wake lock where supported, warns that breadcrumbs pause in the background, and shows a notice after a hidden-tab gap. `MapScreen.tsx` also keeps SOS active after closing the sheet (reads stored SOS), keeps beforeunload warning while SOS is active, and `SafetySheet` battery preset updates SOS display. Browser cannot track after tab close; native background tracking is in `ios/MAC-CHECKLIST.md`.
  - PTV holidays: `transit.ts` adds exported `transitServiceDay`/`serviceDaysFor`: weekday Victorian public holidays try Sunday table then Saturday, for current and next-day rollover; `dateNote` names the holiday timetable; `planTransitVia` reports first leg day and collects note. Tests cover Sunday choice, Saturday fallback, normal weekday and multi-leg summary.
  - Fuel late night: `fuel.ts` exports `LATE_NIGHT_START_HOUR=22`, `LATE_NIGHT_END_HOUR=6`, `isLateNightArrival`, `FuelPlan.lateUntagged`; matching stations with untagged hours arriving 22:00–06:00 device local time are listed. `DriveSheet.tsx` shows a prominent late-night `.fuel-warn` with arrival clocks, marks such stops in the list, and keeps the small caption only outside that warning. Tests cover 23:00, 05:30, 14:00, 06:00 and tagged open/closed stations.
  - Live sync: `SyncEngine` exports `SYNC_POLL_MS=15_000`, schedules one pull timer while signed in and online, skips hidden-tab ticks, keeps retry/conflict logic, clears on signout/offline/dispose. Tests cover remote change via poll, lifecycle, hidden tab, in-flight pull queuing and duplicate timer prevention.
  - Battery fallback: new `client/src/data/battery.ts` (`michi.battery.preset.v1`; Auto, Low <20%=10%, 20%, 50%, 100%; read/write/resolve/label, change event); `useFriends.ts` uses preset over browser reading for friend pings; `SafetySheet.tsx` shows preset buttons in home and active SOS views and updates display; tests cover storage, clamping, precedence.
  - Graph prewarm: new `client/src/data/graphPrewarm.ts` `GraphWorkerClient` and `client/src/workers/graphPrewarm.ts` module worker; starts 1.2 s after map load (or on first long route), fetches/decompresses gzip, builds car `Graph` and active `FastGraph` off main thread, returns major roads for the map layer, routes long car and walk/bike trips in the worker; falls back to existing main-thread builders when Worker unsupported, offline, failed, or scenic route uses elevation callback. Trail lines still load on main thread after worker route. Build emits `graphPrewarm-*.js` (14.5 kB); agent ran a Node worker smoke test with local fixture server (prewarm, 73.3 km car route, 1,653 m walk route, no errors); not measured in a real browser or phone.
  - Transit walking legs: still straight-line estimates; added an explicit caveat under the non-live map transit plan footer (non-Pt mode) and README notes it is not footpath routing. Actual footpath routing remains unbuilt.
  - Tests: focused runs 140 passed, 0 failed (`push`, `friends`, `service-worker`, `battery`, `fuel`, `hours`, `transit`, `fares`, `syncEngine`, `sync`, `network`, `sos`); `npm run build` passed (`michi-shell-247d509b1a0d`, worker chunk emitted); `git diff --check` clean. Real phone push, iOS build/compile, two-device live sync, worker UI timing, actual footpath routing, and SOS background tracking after tab close were not tested.
- Pass 265, keep map names on their roads while zooming and panning (26 Dec 2026, live `68a215b`): code, tests and docs.
  - Cause: pass 262 froze labels at their old screen coordinates while the camera moved and only refreshed 140 ms after it stopped, so names stayed behind their roads during zoom and pan.
  - New `client/src/map/labels.ts`: each `StreetLabel` now keeps its geographic anchor (`lng`, `lat`) and, for roads, a second point along the road (`lng2`, `lat2`). `roadDirectionEnd`/`roadLabelEnd` make that point from the fixture angle; `projectLabel` projects anchor and road end to the screen and keeps the text angle upright; `repositionLabels` moves the shown names without changing the set and returns the same list when nothing moved.
  - `useMap.ts`: the CBD fallback and the state-wide `collectMapLabels` store anchors and road ends. During camera movement `refresh(false)` repositions the shown labels on every animation frame instead of skipping them; the same set is kept until the 140 ms quiet spell, then names are chosen again for the new zoom/view. Road text angle now comes from the projected road direction, so it follows map heading too. README updated.
  - New `client/tests/labelProjection.test.ts` covers road directions (east, north, north-east, north-west, west), heading rotation, zoom/pan anchors, stable order and the no-change case. `node --test tests/labelProjection.test.ts tests/mapLabels.test.ts tests/mapview.test.ts tests/map.test.ts`: 16 pass, 0 fail. `npm run build` passed (`michi-shell-4f137882e765`); `git diff --check` clean.
  - Live check (`68a215b`, 390 x 844 browser): planned to Federation Square, closed the plan, then wheel-zoomed over Melbourne. 15 names were shown before the zoom; all 15 moved to new screen spots within 60 ms while keeping the same names through the zoom, then the set re-decluttered to 11 names after the map settled. Road names had road-following angles (Flinders Street -20°, St Kilda Road 69°, Swanston Street 70°). Not checked: real touch pinch/drag on a phone, heading rotation with real GPS, and frame-by-frame alignment against the canvas.
- Pass 266, phone-width touch check for map names (26 Dec 2026, live `ef8e7c8`): code fix and browser test.
  - Checked the live app in a fresh 390 x 844 touch browser with two-finger pinch and one-finger drag, after planning to Federation Square and closing the plan sheet.
  - Gap found: after settling, the chooser could show two segments of the same road with the same name close enough to overlap (for example two "Alexandra Avenue" and two "St Kilda Road" labels after a drag). `collectMapLabels` now shows each road name once and each place name once, keyed by kind group and lower-case name.
  - Drag on `ef8e7c8` (16 touch moves over 120 x 110 px): the first move was touch slop with no map move; every move from step 2 to 16 moved all 8 shown names, the set stayed the same during the gesture, and road angles did not change. After 800 ms settle there were 8 names, no duplicate names, and positions were unchanged 500 ms later.
  - Pinch out on `ef8e7c8` (two fingers from 190 px to 22 px apart, 14 moves): the first move was slop; every move from step 2 to 14 moved all 8 shown names, with the same set during the gesture. After settle there were 11 names, no duplicate names, and positions were unchanged 500 ms later.
  - Screenshots at mid-gesture and after settle showed road names on their roads (Alexandra Avenue, St Kilda Road, Linlithgow Avenue, Boathouse Drive, Olympic Boulevard, Queens Road, Commercial Road, Kerferd Road) and place names on their anchors. No page errors. `node --test tests/labelProjection.test.ts tests/mapLabels.test.ts tests/mapview.test.ts tests/map.test.ts`: 16 pass. `npm run build` passed (`michi-shell-6e6000b78e00`).
  - Known limit seen in the drag-after screenshot: when a road anchor ends up behind one of the floating side buttons (Data or All Victoria), that name can be partly covered after the map stops, because the chooser only keeps clear of the top and bottom controls. Not checked: real phone hardware and exact frame-by-frame alignment against the map canvas.
- Pass 267, smoother phone web map (26 Dec 2026, live `e28bcf0`): capped density, cheaper name moves and off-by-default heavy layers.
  - Density cap: new `client/src/map/perf.ts` detects a phone as a touch/coarse-pointer screen with short side at most 600 CSS px. `mapPixelRatio` caps the phone canvas at 1.5x; tablets, touch laptops and PCs keep their native ratio. `useMap` passes `deviceMapPixelRatio()` to MapLibre.
  - Name moves: `labelTransform` places each name with `translate3d(...) translate(-50%,-50%) rotate(...)`; `.street-label` has `left:0; top:0; will-change:transform`, and spans carry `data-label-id`. During a camera frame `useMap` updates the shown label array and writes transforms to the existing `.street-labels` children with `applyLabelPositions`; React `labels` state changes only when the set is chosen again after the map stops. Empty pin arrays now reuse shared constants and the scale bar keeps its old object when unchanged, so a camera frame with no route avoids those state updates.
  - Layer defaults: `PHONE_LAYER_PREFS` is all off; `defaultLayerPrefs`, `parseLayerPrefs` and `loadLayerPrefs` take a phone flag (detected by `isPhoneDisplay`). A saved choice still wins. Layers sheet caption and README updated.
  - Tests: `node --test tests/perf.test.ts tests/labelProjection.test.ts tests/mapLabels.test.ts tests/mapview.test.ts tests/map.test.ts tests/tracker.test.ts`: 27 pass, 0 fail. `npm run build` passed (`michi-shell-2ac7a24038cd`); `git diff --check` clean.
  - Live phone check (`e28bcf0`, fresh 390 x 844 context, 3x device ratio, touch): canvas `width=585, height=1266` for 390 x 844 CSS px (1.5x, not 3x), no page errors. Layers panel showed 4WD, contours and hillshade all `aria-checked=false`, with the phone note. After planning to Federation Square and closing the plan: drag and pinch moved all 8 shown names by `transform` on every step after touch slop, kept the same set during each gesture, and left inline `left`/`top` empty with computed `left: 0px`. After 800 ms settle drag kept 8 names and pinch showed 11; neither had duplicate names, and positions were unchanged 500 ms later. Screenshots showed names on their roads and the heavy layers absent.
  - Live desktop check (`e28bcf0`, fresh 1440 x 900 context, 2x ratio, no touch): canvas stayed 2880 x 1800 (native 2x) and all three layer switches were on, so PC is not capped or changed.
  - Not checked: real phone frame rate, heat or battery behaviour; frame-rate gain was not measured.
- Pass 268, iOS app starts on a simulator without Metal, and simulator tests pass (26 Dec 2026, live `dc6bb12`): code and Xcode check in a macOS Sonoma 14.6 VM (Quickemu, 8 GB RAM, 6 cores, no Metal GPU; Xcode 16.2, XcodeGen 2.49.0).
  - Cause: MapLibre Native on iOS renders with Metal only. On this VM `MTLCreateSystemDefaultDevice()` is nil and `MLNMapView` aborted at launch with `std::bad_alloc` / `SIGABRT` (MapLibre worker threads in the report), so the app and tests could not run in the simulator.
  - Fix `ios/KoroMaps/UI/MapView.swift`: `MapView` is now a SwiftUI wrapper with nested `CentreRequest`; its body shows the existing `UIViewRepresentable` (renamed `private struct MapCanvas`, Coordinator signatures updated to `MapView.CentreRequest`) when Metal exists, and otherwise a dark `Theme.mapGround` placeholder with the text "The map needs a Metal GPU. Run Koro Maps on an iPhone to see the map." Added `import Metal`. `MapScreen.swift` and `NavigationScreen.swift` unchanged; phones still get the real map.
  - Checks in the VM: `git pull` moved `main` from `a376187` to `dc6bb12`; Xcode 16.2 build succeeded; the app started on the iPhone 16 Pro Max simulator (iOS 18.3) with the dark map area, the "No region pack" notice, top buttons and the bottom Track / Report / Set Home / Set Work / Lucky Dip chips, and no crash. Xcode Product → Test on the same simulator: `Test Suite 'All tests' passed at 2026-12-26 19:49:41`, 93 tests, 0 failures (0 unexpected). `xcodebuild test` from Terminal failed only because the booted iOS 18.3 simulator is not in the iOS 18.3.1 destination list; the tests ran from Xcode instead.
  - Also tried iPhone USB passthrough into the VM (udev rule for `05ac`, udev `usb_devices`, then `guest-reset=false` on the `nec-usb-xhci` controller, usbmuxd masked, `gvfs` masked, `apple-mfi-fastcharge` blacklisted): the iPhone reached the macOS USB bus (`ioreg` showed `iPhone@0c000000`) and once showed the Trust prompt, but Xcode Devices stayed empty and the device dropped on replug. No repo change from this; a real Mac is the reliable path for iPhone testing.
  - Not checked: real map rendering (needs Metal), real iPhone build/install/signing, region pack import, routing on a phone, CarPlay and push.
- Pass 269, map names stay clear of the right-hand map controls (26 Dec 2026, live `755a2da`): code, tests and docs.
  - Gap from pass 266 confirmed on the live app (`e28bcf0`, 390 x 844 touch): after planning to Federation Square and closing the drive plan, "Boathouse Drive" touched the "Show all of Victoria" button and "Russell Street" touched the "Map layers" button; after a 10-step drag "Alexandra Gardens" touched "Show all of Victoria"; after one zoom out "Birrarung Marr" touched "Record a GPS track" and "Spring Street" touched "Zoom in" and "Zoom out".
  - Fix: `client/src/map/labels.ts` adds `LabelBox`, `labelHalfExtent` (estimated screen box from name length, kind and angle) and `labelHitsBox`. `client/src/map/useMap.ts` `collectMapLabels` now takes the screen rectangle of the `.map-tools` column (`keepClearBoxes`, skipped while the column is hidden) and drops a name whose box would touch it (4 px air) before the duplicate and gap checks, so another segment of the same road can still be chosen. `MapScreen.tsx` unchanged.
  - Tests: `node --test tests/labelProjection.test.ts tests/mapLabels.test.ts tests/mapview.test.ts tests/map.test.ts tests/perf.test.ts`: 20 pass, 0 fail. `npm run build` passed (`michi-shell-9f4079055f8e`, asset `index-CYwzIehQ.js`); `git diff --check` clean.
  - Live check (`755a2da`, fresh 390 x 844 touch context, asset `index-CYwzIehQ.js`): same flow. Before the drag 6 names, no name touched a tool button; after the drag 7 names, no hits; after zoom out 8 names, no hits; after zoom in 7 names, no hits. No page errors.
  - Not checked: other phone widths (small landscape, 320 px), tablet/desktop, names after live-guidance camera turns, and real phone hardware.
- Pass 270, map names stay clear of the scale bar and bottom map buttons (26 Dec 2026, live `0b31721`): code, tests and docs.
  - Gap from pass 269 check on the live app (`755a2da`): pass 269 only measured the right-hand `.map-tools` column. On a phone on its side (844 x 390) the "All Victoria" pill moves out of that column to `.fab--state--bottom` in the bottom row, and the scale bar and attribution sit bottom left. After planning to Federation Square, closing the sheet, dragging and tapping zoom out, "Spencer Street" (turned -68 degrees) touched the "Map scale: 200 m" box while no control was measured against it.
  - Fix: `client/src/map/useMap.ts` `keepClearBoxes` now takes a list of elements, and `refresh` measures every visible floating control in the map screen: `.map-tools`, `.bottom__left > *` (recording pill, loading note, scale bar, attribution) and `.bottom__actions > *` (All Victoria on short screens, locate, garage, theme). Hidden controls (`.map-tools--sheet`, `.bottom--hidden`) are skipped because their `offsetParent` is null. `collectMapLabels` uses the same `avoid` list, so a name whose box touches any of them is dropped before the duplicate and gap checks. `MapScreen.tsx` unchanged.
  - Tests: `node --test tests/labelProjection.test.ts` 6 pass, 0 fail (new assertions: a turned road name reaching the bottom-left scale bar is a hit; a name above the bottom row is not). `npm run build` passed (`michi-shell-77975c628e3d`, asset `index-V1oStkKS.js`); `git diff --check` clean; the GitHub copy of both files is byte-identical to the local copy.
  - Live check (`0b31721`, asset `index-V1oStkKS.js`, fresh context, each state compared with an exact rotated-text vs control-box test, not only the axis-aligned box):
    - 844 x 390 landscape, Federation Square + close sheet: 5 names, 0 hits on 10 control boxes; after a 70 x 50 drag: 6 names, 0 hits; after zoom out: 9 names, 0 hits on 11 boxes (Spencer Street stays left of the scale bar); after zoom in: 6 names, 0 hits. No page errors. Screenshot `shots223/landscape-after-out.png`.
    - 390 x 844 portrait, same flow: 0 hits after close (6 names), after drag (7), after zoom out (6), after zoom in (7). No page errors.
    - 360 x 640 small phone, same flow: 0 hits after close (4 names), after drag (4), after zoom out (4), after zoom in (4). No page errors.
  - New gap seen (next pass): after zoom out in landscape, two names overlap each other: "Margaret Court Arena" and "Linlithgow Avenue" share their right-hand corner. The declutter test only compares anchor distance (`p.gap`), not the screen box of the names, and it does not use `labelHalfExtent`.
  - Not checked: tablet/desktop, names after live-guidance camera turns, region pack flow, real phone hardware.
- Pass 271, two map names never share screen space (26 Dec 2026, live `13cecdb`): code, tests and docs.
  - Gap from pass 270 check on the live app (`0b31721`): on a landscape phone (844 x 390) after zoom out, "Margaret Court Arena" (straight place name at 591,262) and "Linlithgow Avenue" (road name turned -14 degrees at 477,292) shared their right-hand corner. The declutter step only compared the distance between anchors (`p.gap + gap) / 2`, minimum 80 px), so two wide names whose anchors were 118 px apart could still touch.
  - Fix: `client/src/map/labels.ts` adds `labelsOverlap(a, b, margin = 2)`, which compares the screen boxes of two names using the existing `labelHalfExtent` (length, kind and angle). `client/src/map/useMap.ts` imports it and `collectMapLabels` drops a candidate name when `out.some((other) => labelsOverlap(label, other))`, before the duplicate and anchor-gap checks, so the next lower-priority name in the same spot can still be chosen. `MapScreen.tsx` unchanged.
  - Tests: `node --test tests/labelProjection.test.ts` 7 pass, 0 fail (new test "two names never share screen space": the landscape pair overlaps in both orders, a turned name into a straight one overlaps, two names well apart do not). `npm run build` passed (`michi-shell-cb394d3a26cb`, asset `index-fGs5wB1L.js`); `git diff --check` clean; the GitHub copies of `labels.ts`, `useMap.ts` and the test file are byte-identical to the local copies.
  - Live check (`13cecdb`, asset `index-fGs5wB1L.js`, fresh context, each state tested with exact rotated-text quads against control boxes and against each other):
    - 844 x 390 landscape, Federation Square + close sheet: 5 names, 0 control hits, 0 name pairs overlap; after a 70 x 50 drag: 7 names, 0 hits, 0 overlaps (Batman Avenue now replaces the dropped name); after zoom out: 9 names, 0 hits, 0 overlaps ("Margaret Court Arena" is gone, "Alexandra Avenue" is shown); after zoom in: 7 names, 0 hits, 0 overlaps. No page errors. Screenshot `shots223/landscape-pass271-after-out.png`.
    - 390 x 844 portrait, same flow: 0 hits and 0 overlaps after close (7 names), after drag (8), after zoom out (7), after zoom in (8). No page errors.
    - 360 x 640 small phone, same flow: 0 hits and 0 overlaps after close (4 names), after drag (4), after zoom out (4), after zoom in (4). No page errors.
  - Not checked: tablet/desktop, names after live-guidance camera turns (turning map heading), region pack flow, real phone hardware.
- Pass 272, map names stay clear of the top header (search bar, chips and hint) (26 Dec 2026, live `0cf9f76`): code, tests and docs.
  - Check of other screen shapes first (`13cecdb`, asset `index-fGs5wB1L.js`), same Federation Square flow with the exact rotated-text test: 320 x 568 small phone (3 to 4 names), 768 x 1024 tablet (21 to 23 names), 1280 x 800 desktop (22 to 32 names) had 0 name/control hits against the right-hand tools, scale bar and bottom buttons, and 0 name/name overlaps. Right-button drag (turn the map) on 390 x 844, 844 x 390 and 1280 x 800 turned the compass and kept road names on their roads with 0 hits and 0 overlaps.
  - Gap seen in the turn screenshot on 390 x 844: after closing the drive plan, "ACMI" sat between the "From: Melbourne CBD" and "Public transport" chips, and "Swanston Street" ran behind the "Public transport" chip and the "No saved places yet..." hint (only "REET" showed below the hint).
  - Cause: `collectMapLabels` kept names below `topPad`, which comes from `overlay.topPad` (height of the `.top` header). After the sheet closes the route and destination are cleared, so the overlay is `NO_OVERLAY` and `topPad` falls back to 116 px, while the header is still 302 px tall with its chips and hint. A turned name anchored below the header can also reach up into it.
  - Fix: `client/src/map/useMap.ts` `refresh` now measures `header.top` together with `.map-tools`, `.bottom__left > *` and `.bottom__actions > *` as the `avoid` list, so the whole top header is one clear zone and every name box is tested against it. `MapScreen.tsx` unchanged.
  - Tests: `node --test tests/labelProjection.test.ts` 7 pass, 0 fail (new assertions in the controls test: "ACMI" between the chips and "Swanston Street" behind the hint hit the 390 x 302 header box; the same turned name anchored at y 330 still hits it; "Sunday Market" at y 464 does not). `npm run build` passed (`michi-shell-c9526f925ff7`, asset `index-DE5zfDAo.js`); `git diff --check` clean; the GitHub copies of `useMap.ts` and the test file are byte-identical to the local copies.
  - Live check (`0cf9f76`, asset `index-DE5zfDAo.js`, fresh context, 17 to 18 control boxes now include the search bar, each chip and the hint):
    - 390 x 844 portrait, close sheet: 5 names, 0 hits, 0 overlaps (ACMI and Swanston Street are gone; screenshot `shots223/portrait-pass272-after-close.png`); after a right-button turn: 5 names, 0 hits, 0 overlaps; after the compass reset to north: 5 names, 0 hits, 0 overlaps. No page errors.
    - 844 x 390 landscape, close sheet, drag, zoom out, zoom in: 5, 6, 7, 6 names, 0 hits, 0 overlaps in all four states. No page errors.
    - 320 x 568 small phone, same flow: 2 names in each state, 0 hits, 0 overlaps. No page errors.
    - 1280 x 800 desktop, same flow: 22, 20, 28, 20 names, 0 hits, 0 overlaps in all four states. No page errors.
  - Not checked: 768 x 1024 tablet after this fix (it passed before it), names during live-guidance camera turns, region pack flow, real phone hardware.
- Pass 273, map names stay clear of open sheets, search results and the Start button (26 Dec 2026, live `4ad706d`): code, tests and docs.
  - Checked the drive plan open (not closed) and the search results list on the live app (`0cf9f76`), with the exact rotated-text test.
  - Gaps seen: (1) With the drive plan open, "Queen Street" on a 1280 x 800 desktop reached 6 px into the sheet top (sheet at y 320, anchor cutoff only) and after a drag "Australian Museum of Performing Arts" sat under the floating "Start" button (`.nav-start`) and "Boathouse Drive" touched the sheet; on 390 x 844 after a drag "Boathouse Drive" sat under "Start". (2) With a short search result list ("Federation Square", panel top at y 688 on 390 x 844 and y 644 on 1280 x 800) names straddled the results panel top edge ("Sturt Street" tail cut).
  - Cause: the avoid list held only the top header, the right-hand tools, the scale bar and the bottom buttons. `.nav-start`, `.sheet` and `.results` were not measured, and opening or resizing a search panel changes no overlay value, so `refresh` never ran for it.
  - Fix in `client/src/map/useMap.ts` (no `MapScreen.tsx` change): the `avoid` query is now `header.top, .nav-bar, .pickfoot, .sheet, .results, .nav-start, .map-tools, .bottom__left > *, .bottom__actions > *`; `keepClearBoxes` comment updated. A `MutationObserver` on the map screen (`childList`, `subtree`, recording only changes outside `.street-labels` and `.maplibregl-map`) re-runs `refresh` 80 ms after a panel opens, closes or changes its list, and is disconnected on cleanup. Label sets stay stable when idle (checked: same 7 names on 390 x 844 and same 22 on 1280 x 800 over 3 s).
  - Tests: `node --test tests/labelProjection.test.ts` 7 pass, 0 fail (new assertions: "Queen Street" turned at 184,280 hits the 1280 x 480 sheet box but not the Start button; "Australian Museum of Performing Arts" at 660,285 hits the Start button; "ACMI" at 638,213 hits neither). `npm run build` passed (`michi-shell-2f0fc3dcaed4`, asset `index-ClwSI_iB.js`); `git diff --check` clean; the GitHub copy of `useMap.ts` and the test file is byte-identical to the local copy.
  - Live check (`4ad706d`, asset `index-ClwSI_iB.js`, fresh context, each state tested against the header boxes, `.nav-start`, `.sheet` or `.results` with exact rotated-text quads):
    - 390 x 844: drive plan open: 2 names, 0 hits on sheet and Start; after drag 1: 1 name, 0 hits; after drag 2: 3 names, 0 hits; after close: 7 names, 0 hits; search results open (panel top 688): 7 names above the panel, 0 hits, 0 name pairs overlap, stable. No page errors. Screenshot `shots223/results-pass273-390x844.png`.
    - 1280 x 800: drive plan open: 9 names, 0 hits on sheet and Start; after drag 1: 7 names, 0 hits; after drag 2: 8 names, 0 hits; after close: 19 names, 0 hits; search results open (panel top 644): 22 names above the panel, 0 hits, 0 overlaps, stable. No page errors. Screenshot `shots223/results-pass273-1280x800.png`.
  - Not checked: 844 x 390 landscape and 768 x 1024 tablet with the drive plan open after this fix, layers and other sheets, live guidance bar, region pack flow, real phone hardware.
- Pass 274, check of the remaining shapes and panels for map names (26 Dec 2026, live `4ad706d`, no code change): all clean.
  - Drive plan open (`.sheet` at y 72 on 844 x 390, y 410 on 768 x 1024, y 170 on 320 x 568), tested against header boxes, `.nav-start` and `.sheet` with the exact rotated-text test: 844 x 390 landscape 0 names before and after a drag (no clear band above the sheet), 0 hits; 768 x 1024 tablet 7 names then 5 names after a drag, 0 hits, 0 overlaps; 320 x 568 small phone 0 names, 0 hits. No page errors.
  - Map layers sheet (`button[aria-label="Map layers"]`): 390 x 844 and 1280 x 800, sheet at y 270 and y 256. While open: 0 names, 0 hits on 17 control boxes. After the sheet closes: the same names as before return (1 name on 390 x 844, 5 names on 1280 x 800), 0 hits, 0 overlaps. No page errors. Screenshot `shots223/layers-pass274.png`.
  - Live guidance start (`Start` button on the open drive plan, 390 x 844 and 1280 x 800): the browser has no location, so the app shows the "Live guidance needs your location" notice instead of the guidance bar (`.nav-bar` absent). 0 names shown while the notice is up, 0 hits. Screenshot `shots223/nav-pass274-390x844.png`.
  - Not checked: the live guidance bar with a real location and heading (turning camera), other sheets (Garage, Invite, Account, Group, Safety, Tracks, Friends), region pack flow, real phone hardware.
- Pass 275, the rest of Australia on the map with major names only (26 Dec 2026, live `6aef858`, asset `index-Dkd6Hc0J.js`): code, data, CI, tests and docs.
  - Request: the rest of Australia shows, but only major names: cities, famous landmarks and state parks.
  - Outline: new `scripts/build-australia-outline.py` (Natural Earth 1:50m, public domain) writes `client/public/fixtures/australia-outline.json` (65 KB): `sea` (world rectangle in the water colour), `land` (158 rings of Australia, Tasmania, Kangaroo Island and the neighbours, simplified to about 3 km), `ground` (the Victoria basemap rectangle, land colour) and `border` (7 state and territory border pieces outside the Victoria rectangle, dashed).
  - Names: new `scripts/build-australia-labels.py` (OpenStreetMap Australia extract, ODbL 1.0; pyosmium tag filter and areas) writes `australia-places.json.gz` (8 capitals, 63 cities, 1018 towns; 15 KB), `australia-parks.json.gz` (957 national, state and regional parks; 16 KB) and `australia-landmarks.json.gz` (1614 tourism, historic, man-made, stadium and natural places with a Wikipedia or Wikidata tag; 26 KB). One row per place name for capitals, cities and towns (the node position wins); names within 1 km are dropped.
  - Client: `client/src/data/mapLabels.ts` adds the types `au_capital` (min zoom 2.6, gap 88), `au_city` (4.6, 96), `au_town` (7.8, 112), `au_landmark` (4.8, 96) and `au_park` (4.2, 104), `AUSTRALIA_LABEL_FIXTURES`, `mergeMapLabelIndexes(a, b)` (joins the Victorian and Australia indexes), and `loadMapLabelIndex` loads the three Australia files beside the Victorian one (a failed Australia file is ignored). `client/src/map/style.ts` adds palette `border`, source `australia` (GeoJSON URL), and the layers `australia-sea`, `australia-land`, `australia-ground`, `australia-borders` under `basemap-water`; basemap layer count is 17; all repaint with the theme through `basemapPaints()`. `useMap.ts` is unchanged: the source is declared in the style.
  - CI: `.github/workflows/pages.yml` adds the job `australia` on push: it always rebuilds the outline (a few seconds) and builds the three label files when they are missing, then commits changed fixtures to main with the workflow token; the monthly data job also rebuilds all four. The first run (`5a14598`) failed: Python `urlopen` to Geofabrik gave "Network is unreachable" on the runner (no IPv6 route). Fix (`ca170c4`): the job downloads the extract with `curl -fL -4`, with `download.openstreetmap.fr` as a mirror; the script does the same in `ensure_pbf`. The CI-built fixtures on main (`dafd48e`) were byte-identical to the local ones; the new outline (`53943d9`) was byte-identical to the local copy too.
  - First live check (`19056fd`) showed the bug that the land was invisible: land and background were both the ground colour, so only names and borders showed on a plain beige screen. Fix (`09121eb` sea in the outline, `6aef858` `australia-sea` layer): the sea is painted under the land.
  - Tests: `node --test tests/mapLabels.test.ts tests/mapview.test.ts tests/labelProjection.test.ts` 16 pass, 0 fail. New test "the Australia fixtures name every capital, famous landmarks and major parks": all 8 capitals, Sydney Opera House, Sydney Harbour Bridge, Bondi Beach, Great Barrier Reef, Blue Mountains; Kakadu, Daintree, Kosciuszko and Blue Mountains National Parks; no duplicate names in capitals, cities or towns; more than 3200 labels. mapview test: 17 basemap layers, sea under land under ground under borders under water, theme paint of the sea is the water colour. `npm run build` passed (asset `index-Dkd6Hc0J.js`, service worker `michi-shell-986931b14154`); `git diff --check` clean; `useMap.ts` has no diff against main.
  - Live check (`6aef858`, asset `index-Dkd6Hc0J.js`, 390 x 844, fresh page): `victoria-labels.json.gz` and all four Australia fixtures return 200. No page errors; the only console errors are the four `/api` 404 answers (the hosted copy has no relay).
    - Default Victoria view (whole state): sea around Victoria, Tasmania land with Burnie and Hobart, the basemap edge is no longer visible. Screenshot `shots223/live2-victoria.png`.
    - Zoom out once: Adelaide, Melbourne, Hobart, the coast to the north and west. Screenshot `shots223/live2-au-z36.png`. Zoom out twice: the whole continent coast and Melbourne; no other capital is shown on the narrow phone (the 80 px declutter floor drops them). Screenshot `shots223/live2-au-z26.png`.
    - Drag east: Sydney, Melbourne, Hobart. Screenshot `shots223/live2-nsw.png`.
    - Double-click zoom to New South Wales: Dubbo, Taree, Sydney, Canberra, Cape Howe Marine National Park, Flinders Marine National Park Zone, Mount William National Park (Tasmania). Screenshot `shots223/live2-sydney-z66.png`. One more zoom: Sydney, Gardens of Stone National Park, Old Point Perpendicular Lighthouse, ...obodalla National Park (Morton). Screenshot `shots223/live2-sydney-z76.png`.
  - Not checked: label density with several capitals in one view (the 80 px floor and the 390 px width drop some of them), Sydney Opera House and Bondi Beach names (within 80 px of the Sydney city name, so dropped), towns at zoom 7.8 and closer, dark theme on the live app, routes, roads, addresses and search outside Victoria (still Victoria only), real phone hardware.
- Pass 276, petrol pumps across Australia and tap-to-pin route planning (26 Dec 2026, live `03d8c15`, asset `index-n4SMH2m7.js`): code, tests and docs.
  - Code: new label kind `fuel` with type `au_fuel` (minZoom 11.2, priority 70, gap 96), styled amber with a `⛽` prefix, from the new fixture `client/public/fixtures/australia-fuel.json.gz` built by `scripts/build-australia-labels.py` (OpenStreetMap `amenity=fuel`; name, else brand, else operator; unnamed pumps skipped; 6770 rows, 2351 names, 59 KB). New `client/src/data/mapPin.ts`: `pinDestination()` names a pin from the closest map name (within 1.5 km the name, within 25 km `Near <name>`, else `Pinned location`; road and river names ignored) and `insideRoadCoverage()` is a box around the Victorian roads (west 140.6, south -39.45, east 150.55, north -33.75). `onMapClick` in `MapScreen.tsx` drops a pin and opens the drive sheet (picking a group stop and picking a start keep their old jobs; guidance ignores taps); `plan()` refuses a destination, stop or start outside the box with `No route to this pin: Koro Maps plans routes on Victorian roads only.` (or the place name) instead of snapping to a border road. New destination kind `pin` in `streets.ts`, `savedPlaces.ts`, `visits.ts`, `DriveSheet.tsx` and `SearchResults.tsx`.
  - CI: new one-off `.github/workflows/au-fuel.yml` (runs on every push, skips when the fixture exists) built and committed `australia-fuel.json.gz` in `19dd001`; the CI file is byte-identical to the local build (58992 bytes). `pages.yml` is unchanged: its `australia` job skips the rebuild because the other three label files exist; `au-fuel.yml` covers the fuel file. The GitHub copy of every changed code file matches the local copy.
  - Tests: `node --test tests/australiaFuel.test.ts tests/mapPin.test.ts tests/mapLabels.test.ts` 11 pass, 0 fail (fuel fixture lists pumps in WA, Darwin, QLD, TAS, Dubbo; pin naming and coverage box). `npm run build` passed (asset `index-n4SMH2m7.js`, same as live).
  - Live check (`03d8c15`, asset `index-n4SMH2m7.js`, 390 x 844, fresh page): `australia-fuel.json.gz` 200 (58992 bytes) with the other three Australia fixtures; only the expected `/api` 404s. Tap on the map in Victoria: pin dropped, drive sheet opened and a route planned (34.9 km, about 31 min from Melbourne CBD; another tap 60.5 km, about 42 min, pin `Near Clyde Regional Park (under development)`). Screenshot `shots223/live3-pin-vic.png`. Tap near Geelong coast: pin `Near Point Addis Marine National Park`. Tap at the NSW south coast: pin `Near Kangaroo Valley`, drive sheet shows `No route on this map` and `No route to this pin: Koro Maps plans routes on Victorian roads only.` Screenshots `shots223/live3-pin-nsw.png`, `live3-pin-sydney.png`. Zoomed to Euroa at 1 km scale: label `⛽ Shell` shown at the Hume Freeway. Screenshot `shots223/live3-fuel-euroa.png`.
  - Not checked: pump labels at Euroa at 2 km scale (the 11.2 zoom threshold was not reached there yet), petrol pumps in other states on screen, a pin outside Victoria named from a name within 1.5 km, fuel prices or fuel-stop planning outside Victoria (still Victoria only), dark theme, real phone hardware.
- Pass 277, browser location fix: any browser position fix is used (26 Dec 2026, live `39bc2ce`, asset `index-BQ8Tmqgm.js`).
  - Cause, reproduced on the old live build (`03d8c15`, asset `index-n4SMH2m7.js`): `MapScreen.tsx` kept a fix only when `isPreciseLocationFix(accuracy)` passed and `MAX_ME_ACCURACY_M` was 50 m, so a browser fix with an accuracy radius over 50 m was dropped. A laptop or desktop browser usually gives a Wi-Fi fix 100 m or more wide. With a fix of 1200 m at Melbourne the old build showed `From: Melbourne CBD`, no you-are-here dot and no centre button; the geolocation error callback was empty, so a blocked permission showed nothing either.
  - Fix: `geo.ts` replaces `isPreciseLocationFix` with `isUsableLocationFix(lat, lng, accuracy?)`, which accepts a fix at any accuracy and rejects only missing or out-of-range numbers (NaN, infinity, |lat| > 90, |lng| > 180, 0,0). `MapScreen.tsx`: the watch effect uses it and clears a new `locError`; small moves are ignored under half the accuracy radius (at least 15 m); the watch error callback records `denied` (code 1) or `unavailable`; when no fix has arrived a hint under the chips says `Location is blocked for this site. Allow location in your browser, then reload to start from where you are.` or `Your location is not known yet. Check that location is on in this device, then reload.`; the browser position is the default route start only when it lies inside the road coverage box (`myLocInCoverage`), and `applyStart(null)` uses the same rule, so a fix outside Victoria still shows the dot and the centre button but keeps the start at Melbourne CBD. No change to guidance, tracking, SOS or the iPhone app.
  - Tests: `node --test tests/map.test.ts tests/mapPin.test.ts tests/australiaFuel.test.ts` 9 pass, 0 fail (new test: fixes of 5 m, 1200 m and 9000 m accepted; null and missing accuracy accepted; NaN, infinity, 0,0 and out-of-range rejected). `npm run build` passed (asset `index-BQ8Tmqgm.js`, same as live). The GitHub copies of `geo.ts`, `MapScreen.tsx` and `map.test.ts` match the local files.
  - Live check (`39bc2ce`, asset `index-BQ8Tmqgm.js`, 390 x 844, browser geolocation replaced in the test page to simulate fixes): fix at Melbourne with accuracy 1200 m: `From: My location`, you-are-here dot shown, `Centre the map on my location` button shown (old build with the same fix: `From: Melbourne CBD`, no dot). Permission denied (code 1): `From: Melbourne CBD` and the hint `Location is blocked for this site. Allow location in your browser, then reload to start from where you are.` Fix at Sydney with accuracy 500 m: dot shown and centre button shown, start stays `From: Melbourne CBD`.
  - Not checked: a real laptop or phone location in a normal browser (only simulated fixes in the test browser), routing a trip from My location after the change, a browser that reports code 2 or 3 (same hint as unavailable), the iPhone app.
- Pass 278, map pin distance in the plan header (26 Dec 2026, live `e1225f5`, asset `index-Ocf5IAry.js`).
  - Found by retesting tap-on-map after the location fix. A tap in Victoria planned a route from My location (152 km, about 1 h 48 min, START FROM: My location, elevation and steepness shown) but the plan header read `Pin on the map · 0 m from you`, because `pinDestination()` sets no distance and `DriveSheet.tsx` prints `destination.distance ?? 0`. The same pin at the old build read `0 m` from Melbourne CBD too, so this was not caused by the location fix.
  - Fix: `MapScreen.tsx` `onMapClick` passes `{ ...pin, distance: metresBetween(originRef.current, lngLat) }` to `chooseDestination`, so the header shows the straight-line distance from the current start. Changing the start still recomputes the distance (existing code at the start-change paths). No new test (the change is one call in MapScreen; `pinDestination` is unchanged).
  - Tests: `node --test tests/map.test.ts tests/mapPin.test.ts tests/australiaFuel.test.ts` 9 pass, 0 fail. `npm run build` passed, asset `index-Ocf5IAry.js` (same as live). The GitHub copy of `MapScreen.tsx` matches the tested local file.
  - Live check (`e1225f5`, asset `index-Ocf5IAry.js`, 390 x 844, simulated Wi-Fi fix 1200 m at Melbourne, Show all of Victoria, tap at the same point as before): header `Pin on the map · 128 km from you`, `START FROM | My location`, route `152 km | about 1 h 48 min`.
  - Not checked: the header distance after changing the start on a pin plan, a pin outside Victoria, the iPhone app.
- Pass 279, retest place search and route start with a vague Wi-Fi fix (26 Dec 2026, live `e1225f5`, asset `index-Ocf5IAry.js`; no code change).
  - Setup: simulated browser fix at Melbourne with accuracy 1200 m, 390 x 844 test window (500 x 796 page viewport). Map said `From: My location`.
  - Search `Bendigo`: 106 results, distances from My location (`Bendigo Bank, Melbourne 310 m`, `Bendigo Bank, Carlton 1.3 km`), first result `Bendigo | City · Victoria | 132 km` (matches the straight-line distance from the fix, about 132 km). Picked Bendigo: plan `Bendigo | City, Victoria · 132 km from you`, `START FROM | My location | Change`, route `151 km | about 1 h 32 min | Uses 118 km of freeway`, elevation shown. Correct.
  - Change start: pressed `Change` (search box label became `Search for a start point`), clicked the map clear of the sheet: start became `Near Snake Valley Golf course`, header recomputed to `City, Victoria · 113 km from Near Snake Valley Golf course`, route `147 km | about 1 h 51 min`. Correct; this also covers the "header distance after changing the start" item left open in pass 278.
  - Pressed `My location` in the START FROM row: start back to `My location`, header back to `132 km from you`, route `151 km | about 1 h 32 min`. Correct: `applyStart(null)` uses the vague fix because it is inside the road coverage.
  - Note for testers: on the 390 x 844 screen the drive sheet starts at about y 287 when the plan is open, so map taps must be above it; taps at y 330 or lower hit the sheet. No bug found in this pass.
- Pass 280, locate button and map drag with a vague Wi-Fi fix (26 Dec 2026, live `e1225f5`, asset `index-Ocf5IAry.js`; no code change).
  - Setup: simulated browser fix at Melbourne with accuracy 1200 m, 390 x 844 test window (500 x 796 page viewport). On load the map said `From: My location`, the you-are-here dot was in view (224, 466) and the `Centre the map on my location` button was at (308, 728).
  - Pressed `Show all of Victoria`, then dragged the map away with the mouse: the dot moved off the left edge (x -16), as expected. Pressed the locate button: the dot came back into the map at (250, 515), horizontally centred in the clear map area. The button works with the vague fix.
  - Console after the session: only 404 responses from the hosted copy with no relay (same as earlier passes), no script errors. No bug found in this pass.
  - Not checked: locate in guidance mode (nav active), fuel labels in this session, real browser location, the iPhone app.
- Pass 281, fuel stations retest (26 Dec 2026, live `e1225f5`, asset `index-Ocf5IAry.js`; no code change).
  - Setup: simulated browser fix (accuracy 1200 m at Melbourne for the search test; 10 m at the Euroa BP station for the label test), 390 x 844 test window (500 x 796 page viewport). `australia-fuel.json.gz` loaded: 6770 rows, type `au_fuel`.
  - Search `Shell Euroa`: 1 result `Shell | Petrol station, Euroa | 131 km`. Picked it: plan `Shell | Petrol station, Euroa · 131 km from you`, `START FROM | My location`, route `156 km | about 1 h 35 min | Uses 128 km of freeway`. Correct.
  - Map label: with the fix at Euroa BP (-36.75, 145.577), zoomed to the 200 m scale and centred on the fix, the map shows the fuel label `Euroa BP` (kind `fuel`, red pump icon in the screenshot `shots223/live5-fuel-euroa.png`) next to the you-are-here dot. Correct.
  - At 1 km and 2 km scales around Euroa no fuel label showed while the `Euroa` town label was on screen: the town label (gap 136 px) sits within the fuel gap of the BP station (about 41 px east, 51 px north at 1 km scale) and the Shell station (2.3 km north-east) is near the `Balmattum Hill` peak label. This is the label spacing rule, not a missing fuel layer.
  - Test note: the test browser tab at the 200 m zoom near the motorway stalled once (`connectOverCDP` timeout); closing the stale deferred tabs and navigating to a new URL recovered it. Not an app error.
  - Not checked: tapping a fuel label for its price popup, fuel stop planning with a car in the garage, other towns, a real browser location, the iPhone app.
- Pass 282, travel modes and a far pin retest (26 Dec 2026, live `e1225f5`, asset `index-Ocf5IAry.js`; no code change).
  - Setup: simulated browser fix at Melbourne with accuracy 1200 m, 390 x 844 test window (500 x 796 page viewport). Search `Bendigo`, pick `City · Victoria`: Car plan `151 km | about 1 h 32 min | Uses 118 km of freeway`.
  - Walk: same trip `about 32 h 10 min`, note `Uses footpaths, shared paths, hiking tracks and roads, and leaves out motorways. Tracks and paths are preferred to main roads.` Correct.
  - Public transport: `about 6 h 32 min | arrive 09:17 | Leaves now at 02:45. Times are from the saved Sunday, 27 Dec 2026 timetable, not a live feed. Walking legs are straight-line estimates at 4.8 km/h, not footpath routes.`, then `PUBLIC TRANSPORT PLAN | Walk 1.2 km to Sout...`. Correct.
  - Closed the plan, pressed `Show all of Victoria`, tapped the map at (350, 380): pin `Near Wabba Wilderness Park | Pin on the map · 295 km from you`, `START FROM | My location`, route `420 km | about 4 h 14 min | Uses 280 km of freeway`. Correct; the pin distance from the current start works for a far pin too.
  - Not checked: the `No route to this pin` message for a pin outside Victoria in this session (the tap landed inside Victoria), Mountain bike and Road bike chips, Leave at / Arrive by picker, a real browser location, the iPhone app. No bug found in this pass.
- Pass 283, closing a drive plan left the map over empty sea and removed the map names (26 Dec 2026, live `b08acae`, asset `index-Pe6f7SYy.js`).
  - Found by retesting the map after a route plan. Reproduced on the old live build (`e1225f5`, asset `index-Ocf5IAry.js`) with a simulated 1200 m Wi-Fi fix at Melbourne: search `Bendigo`, pick `City · Victoria` (plan opened at 132 km scale: labels `Hanging Rock`, `Carisbrook stone arrangement`, `Tarrawarra`, `Banongill` in the strip between the header and the sheet), press `Close drive plan`. After the close (50 km scale) the map showed only the sea and King Island with `Sunnymead Beach`, `Cape Wickham Light`, `The Twelve Apostles`; with the browser location known, no name showed at any zoom (50 km, 100 km, after a drag and after zoom in and out).
  - Cause: `MapScreen.tsx` stores the drive sheet height (`sheetH`) and gives it to the map as the bottom padding for the route fit and for keeping map names clear. `closePlan` clears the destination and route but `sheetH` was never set back to 0. So (1) the map names kept the old bottom strip (796 - 509 - 24 = 263 px, above it the top controls at 318 px: no band left) and vanished while the browser location was known, and (2) the camera stayed where the route fit had put it: the route had been fitted above the sheet, so after the route was removed the screen showed the land or sea south of it.
  - Fix: `MapScreen.tsx` adds `useEffect(() => { if (panel !== 'drive') setSheetH(0); }, [panel])`. `useMap.ts` keeps the last fitted route box (`lastRouteBoxRef`): when the route goes away with no destination (the plan closed) and the driver is not being followed, the camera eases (300 ms) to the centre of that box at the same zoom; a new plan in progress (destination set, no route yet) clears the box, so adding a stop or choosing a new destination does not move the camera to an old route.
  - Tests: `node --test tests/map.test.ts tests/mapPin.test.ts tests/australiaFuel.test.ts` 9 pass, 0 fail. `npm run build` passed, asset `index-Pe6f7SYy.js` (same as live). The GitHub copies of `MapScreen.tsx` and `useMap.ts` match the tested local files.
  - Live check (`b08acae`, asset `index-Pe6f7SYy.js`, 390 x 844, simulated 1200 m fix at Melbourne): Bendigo plan opened as before (151 km, 1 h 32 min, labels in the strip). After `Close drive plan`: 50 km scale, labels `Geelong`, `Diamond Valley Railway`, `Hanging Rock`, `Western Port`, `Ballarat Tramway Museum`, `'Leslie Manor'`, `Apollo Bay Beach`, `Mount Avoca`, `Crossover Regional Park`, you-are-here dot shown (screenshot `shots223/live6-after-close-fixed.png`); the view is back on central Victoria, not the sea. Opened the plan again (151 km), added the stop `Ballarat` (route 231 km, about 2 h 32 min, labels `Kyneton Post Office`, `Trawalla`, `Tarrawarra` in the strip), closed again: 8 labels back, dot shown, no sheet.
  - Not checked: closing a plan while guidance is running, closing a plan that failed to find a route, a real browser location, the iPhone app.
- Pass 284, map taps, a border-state pin and dark mode (26 Dec 2026, live `b08acae`, asset `index-Pe6f7SYy.js`; no code change).
  - Setup: simulated browser fix at Melbourne with accuracy 1200 m, 390 x 844 test window (500 x 796 page viewport). No page errors seen in the checks.
  - Tap in Victoria (All Victoria view, 200 km scale, tap at 200, 470): pin `Keast Park | Pin on the map · 33.8 km from you`, `START FROM | My location`, route `35.4 km | about 32 min | No freeways on this route.` Correct. Closed the plan: map at 10 km scale with names back (`Hastings`, `Port Phillip`, `RAAF Museum`, ...); the pass 283 fix also holds for a short route.
  - Two taps at (310, 330) and (330, 360) did nothing: those points lie on the empty part of the `.map-tools` column (x 302 to 416, y 78 to 418 at that moment), not on the map canvas. Test coordinates, not an app fault.
  - Tap in New South Wales (All Victoria view, 200 km scale, tap at 262, 351, about 340 km straight line from the fix): pin `Near BP Coleambally | Pin on the map · 340 km from you`, route planned `370 km | about 4 h 57 min | Uses 135 km of freeway`. This point is in southern NSW but inside `ROAD_COVERAGE` (north -33.75, a box that must reach that far north to hold Mildura) and inside the road file box (`scripts/fetch-victoria-roads.py` BBOX north -33.98), so the road data has those roads and the planner used them. It is existing behaviour, not new; the README sentence "a pin or start outside Victoria is refused" was too broad and is now corrected in the local README (refusal applies outside the data box). Routing rules are not changed.
  - Dark mode: `Switch to dark mode` changed the button to `Switch to light mode`, `data-theme="dark"`, page background from rgb(242, 239, 231) to rgb(14, 20, 27); 7 map names and the you-are-here dot stayed visible. Switched back to light: `data-theme="light"`, background rgb(242, 239, 231).
  - After closing the Coleambally plan: 100 km scale, names back across Victoria (`Melbourne`, `Mount Wycheproof`, `Koroit Post Office`, `Colquhoun Regional Park`, ...), `From: My location`.
  - Not checked: the refusal message on the live build (no tap landed outside the data box this session; the message text is unchanged code), the dark-mode screenshot, a real browser location, the iPhone app.
- Pass 285, saved-data panel, update check and map layers (26 Dec 2026, live `b08acae`, asset `index-Pe6f7SYy.js`; no code change).
  - Setup: simulated browser fix at Melbourne with accuracy 1200 m, 390 x 844 test window (500 x 796 page viewport). `From: My location`.
  - `Data` chip: its label read `Saved data is current. Open saved data details.` Opened: `Saved data | Fuel prices are from today. | Prices are a snapshot, about a day behind the pump. | Timetable is valid to 21 Mar 2027. | Checked 4 h ago. | Check for updates | Saved copy | 38 files, 83.4 MB | The app, map data and timetable kept on this device, so Koro Maps still opens offline. | Clear and save a new copy | Install Koro Maps`. Correct.
  - Pressed `Check for updates`: panel then read `Checked just now. | A newer timetable is saved. Reload Koro Maps to use it.` The update check ran against the live fixtures and found the newer timetable. Correct.
  - `Map layers`: panel shows the three switches (4WD tracks and grades, contour lines, terrain shading), all on by default on this desktop-size window, with the legend. Switched terrain shading off and on: `aria-checked` went true, false, true. Correct.
  - Console after the session: only 404 responses from the hosted copy with no relay and the beforeinstallprompt info line; no script errors. No bug found in this pass.
  - Not checked: the `Clear and save a new copy` and `Install Koro Maps` buttons, the reload after the timetable update, 4WD tracks and contour switches, rendering of the terrain layers in a screenshot, a real browser location, the iPhone app.
- Pass 286, garage and fuel plan (26 Dec 2026, live `b08acae`, asset `index-Pe6f7SYy.js`; no code change).
  - Setup: simulated browser fix at Melbourne with accuracy 1200 m, 390 x 844 test window (500 x 796 page viewport).
  - Garage (`Garage` button): `Find your car | The official Australian car list: model years 1990 to 2026 ... | Type at least two letters to search 22,732 cars. | Add your own car | ... Your garage is saved in this browser only.` Typed `Prado`: list of 17 matches with year, fuel and L/100 km (`2024 Toyota PRADO | Diesel · 7.6 L/100 km | Add`, ...). Picked the 2024 Toyota PRADO: `ADD TO GARAGE | 2024 Toyota PRADO | Diesel · 7.6 L/100 km combined (official figure) | Tank size in litres | ... | Name it (optional)`. Entered tank 87 L and name `Daily`, pressed `Add to garage`: `Daily (2024 Toyota PRADO) ACTIVE | Diesel · 7.6 L/100 km · 87 L tank · about 1145 km on a full tank | Edit | Remove` (87 / 7.6 x 100 = 1145 km, correct).
  - Search `Mildura`, pick `City · Victoria | 475 km`: plan `Mildura | City, Victoria · 475 km from you`, route `541 km | about 5 h 23 min`. Fuel section: `YOUR CAR | Daily (2024 Toyota PRADO) | Diesel · 7.6 L/100 km · 87 L tank | Garage | Range on a full tank | 1145 km | Fuel this drive uses | 41.2 L | One full tank covers this drive, arriving with about 45.8 L. | Cheapest diesel or premium diesel on this route: 227.5 c/L at Mogas Charlton OPT. The fuel this drive uses would cost about $93.62 at that price.` Checks: 541 km x 7.6 / 100 = 41.1 L; 41.1 L x $2.275 = $93.6; 87 - 41.2 = 45.8 L. Correct. Fuel prices fixture loaded live.
  - Test notes: a car list row is one button (`button.carlist__row`) with the text "Add", so a search for a button whose whole text is "Add" finds nothing. No app fault.
  - Not checked: a drive long enough to need a planned fuel stop (the fuel alert and stop plan; this drive was covered by one tank), Edit and Remove in the garage, other cars or fuels, a real browser location, the iPhone app. No bug found in this pass.
- Pass 287, fuel stop plan for a drive longer than one tank (26 Dec 2026, live `b08acae`, asset `index-Pe6f7SYy.js`; no code change).
  - Setup: simulated browser fix at Melbourne with accuracy 1200 m, 390 x 844 test window (500 x 796 page viewport). The garage held `Daily (2024 Toyota PRADO)` from pass 286 (stored in the browser). Added a second car: searched `Prado`, picked `2020 Toyota Prado | Diesel · 7.9 L/100 km`, tank 40 L, name `Small`: `Small (2020 Toyota Prado) | Diesel · 7.9 L/100 km · 40 L tank · about 506 km on a full tank | Edit | Use | Remove` (40 / 7.9 x 100 = 506 km). Pressed `Use`: `Small` became ACTIVE and `Daily` got a `Use` button. Correct.
  - Planned Mildura (541 km, about 5 h 23 min) with Small active: alert dialog `One tank is not enough | Your Small (2020 Toyota Prado) holds 40 L and uses about 7.9 L/100 km, so a full tank goes about 506 km. The drive to Mildura is 541 km and uses 42.8 L of diesel or premium diesel. | Koro Maps found a station selling diesel or premium diesel on the way that is within reach on the fuel left, and plans one fill-up there. | Not now | Plan the stops`. Checks: 541 x 7.9 / 100 = 42.7 L. Correct.
  - Pressed `Plan the stops`: dialog closed. Drive sheet fuel section: `YOUR CAR | Small (2020 Toyota Prado) | Diesel · 7.9 L/100 km · 40 L tank | Garage | Range on a full tank | 506 km | Fuel this drive uses | 42.8 L | One tank is not enough, so the plan adds 1 fuel stop on the way. | Cheapest diesel or premium diesel on this route: 227.5 c/L at Mogas Charlton OPT. The fuel this drive uses would cost about $97.32 at that price. | Opening hours not tagged for: Mogas Charlton OPT. These stops count as open. | 1 | Mogas Charlton OPT | 148-150 High Street, Charlton, 3525 | Diesel 227.5 c/L · 244 km along · 40 m off route | Put in 19.3 L for $43.86 | Fuel bought on the way: $43.86.` Checks: 42.8 L x $2.275 = $97.4; 19.3 L x $2.275 = $43.9; the stop at 244 km leaves about 20.7 L, plus 19.3 L fills the 40 L tank. Correct.
  - Not checked: `Not now` on the alert, the stop marker on the map, arrival time changes with the stop, other cars or fuels (petrol/LPG), a real browser location, the iPhone app. No bug found in this pass.
- Pass 288, "Start from this place instead" flow (26 Dec 2026, live `b08acae`, asset `index-Pe6f7SYy.js`; no code change).
  - Setup: simulated browser fix at Melbourne with accuracy 1200 m, 390 x 844 test window (500 x 796 page viewport). On load `From: My location`, you-are-here dot shown.
  - Searched `Bendigo`, picked `City · Victoria | 132 km`: plan `Bendigo | City, Victoria · 132 km from you`, `START FROM | My location | Change`, route `151 km | about 1 h 32 min`. The button read `Start from this place instead: Bendigo`.
  - Pressed `Start from this place instead: Bendigo`: the plan closed, the search box took focus with `Where to?` and the quick search (`WHERE TO? | Cancel | Lucky Dip`) opened, ready for the destination.
  - Searched `Geelong`, picked `City · Victoria | 155 km` (the list showed `Geelong | Suburb · Victoria | 155 km` first and `Geelong | City · Victoria | 155 km` second; the result distance already counted from Bendigo: 155 km straight line). Plan opened: header `Geelong | City, Victoria · 155 km from Bendigo`, `START FROM | Bendigo | My location | Change`, route `188 km | about 2 h 3 min | Uses 71.3 km of freeway`. Correct: from Melbourne CBD to Geelong the drive is about 75 km, so the route and the header both use the new start, and `My location` is offered to switch back.
  - Pressed `Close drive plan`: 0 sheets, chip `From: My location`, chip label `Choose where the route starts. Now: My location`, dot shown, 50 km scale, names back (`Geelong`, `Warrnambool`, `Mount Alexander`, `Halls Gap Zoo`, `Moondarra State Park`, `Wilsons Promontory` ...). The start reset works.
  - New plan after the reset: searched `Bendigo`, picked `City · Victoria | 132 km`: `Bendigo | City, Victoria · 132 km from you`, `START FROM | My location`, route `151 km | about 1 h 32 min`. Nothing of the old start is kept.
  - Not checked: the `My location` button in the START FROM row while Bendigo is the start (switching back without closing), `Start from this place instead` on a non-town place (waterfall, trail head), a chosen start with `Change` (map tap start; checked in pass 279), a real browser location, the iPhone app. No bug found in this pass.

## Pass 289 — live GPS speed in the guidance bar (live)

- Goal: answer the competitor complaint "only shows the speed limit, not the actual speed" (Apple Maps, `replica/feedback.md`). The app already read `coords.speed` (`NavFix.speedMps`) but dropped it.
- Change (commit `6416e30`, asset `index-Dhiq_sA3.js`): `NavSnapshot.speedKph` in `client/src/data/navigation.ts` is `Math.round(speedMps * 3.6)` when the device gives a finite speed from 0 to 85 m/s, else `null`. A missing, negative or impossible speed shows nothing, never a guessed number. `MapScreen.tsx` shows "<N> km/h · " in front of the guidance sub line (not after arrival).
- Test added in `client/tests/navigation.test.ts` (snapshot shows 40 km/h for 11.1 m/s, 0 km/h when stopped, 36 km/h for 10 m/s, `null` for no fix, null, NaN, -3 and 200 m/s). Navigation + map + fuel tests: 29 pass. Full suite: 386 pass, 0 fail. Build: `sw.js written: 38 files cached as michi-shell-7ceb652a7d41`.
- Live check (simulated geolocation, Melbourne CBD to Flinders Street Station Police Booth): bar `820 m · about 1 min | 40 km/h · Following your position | Voice on | End`. With speed `null`: `Following your position` only. With speed 0: `0 km/h · Following your position`. With 200 m/s: no speed text. With 26.4 m/s: `95 km/h · Following your position`. Screenshot: `shots223/live7-speed.png`.
- Not checked: real phone GPS speed, any speed-limit badge beside the speed (the route data has no per-position limit), speed while offline.

## Pass 290 — live guidance with a simulated moving GPS (live, asset `index-Dhiq_sA3.js`)

- Plan to `Flinders Street Station Police Booth` from a fixed Melbourne CBD point (`-37.8136, 144.9631`, accuracy 8 m): `610 m from you`, route `820 m | about 1 min`.
- Pressed `Start`: sheet closed. Banner `← | 290 m | Turn left`; bar `820 m · about 1 min | Following your position | Voice on | End`. Waited 4 s with small fix jitter: unchanged, no off-route notice.
- Pressed `End`: banner and bar gone, the drive plan sheet came back with `Start`.
- Started again (`300 m | Turn left`), then moved the fix 1.2 km north: after a few fixes the route was recalculated from the new point: banner `→ | 70 m | Sharp right`, bar `2.2 km · about 3 min | Following your position`.
- Moved the fix to the destination from `victoria-pois.json.gz` (`-37.81797, 144.96732`): banner `● | Arrived | You have arrived at your destination.`, bar `Arrived | Trip complete | Voice on | Done`. Pressed `Done`: banner and bar gone, plan sheet back with `Start`, labels on the map.
- Not checked: real GPS in a moving car, voice audio, the off-route notice text itself (only seen after the reroute finished), offline guidance during this test.

## Pass 291 — GPS track recording end to end (live, asset `index-Dhiq_sA3.js`)

- Chip `Record a GPS track` opened `Tracks & GPS ... | ● Start recording | SAVED TRACKS (0) | No saved tracks yet...`.
- Started a recording and fed a simulated walk east 15 m every 0.8 s: `Time 0:07 | Distance 120 m | Climb 0 m | Elevation — | Points 9`. The last stat `GPS fix | —` is the label for highest elevation when the fixes carry no altitude (`TrackSheet.tsx`), not a GPS fault.
- `Pause`: `Time` stayed `0:35` for 2.5 s. `Resume`: `Time` ran on to `0:41`. Five more fixes: `Distance 190 m | Points 14`. `Finish`: notice `Saved "Track 27 Dec 2026, 04:00".`, `SAVED TRACKS (1) | Track 27 Dec 2026, 04:00 | 27 Dec 2026, 04:00 · 190 m · about 1 min · 0 m climb`.
- Row buttons: `Show on map | Export GPX | Rename | Delete`. `Show on map` changed to `Hide on map` and the camera moved to Melbourne CBD; after closing the sheet the track was drawn as an orange-red line with a blue end dot at the 200 m scale (`shots223/live8-track-closed.png`).
- `Rename`: input with the old name, `Save name` / `Cancel`; saved `Yarra walk`, list showed `Yarra walk | 190 m · about 1 min · 0 m climb`. `Export GPX`: notice `Saved Yarra walk.gpx to your downloads. Open it in any app that reads GPX.` `Delete` (confirm accepted): `Deleted "Yarra walk".`, `SAVED TRACKS (0)`.
- Not checked: real GPS track, recording with the screen off or the app closed (a browser cannot), the contents of the downloaded GPX file, climb and elevation with real altitude fixes.

## Pass 292 — desktop window 1280x800 (live, asset `index-Dhiq_sA3.js`)

- Fresh load with a Bendigo fix: viewport 1280x800, `scrollWidth` 1280 (no sideways scroll), `.top` 190 px high, search full width, chips `Add Home | Add Work | From: My location | Public transport | Safety`, hint, right-hand map controls, bottom buttons. Screenshot `shots223/live9-desktop-map.png`.
- Searched `Echuca` (35 results) and picked `Echuca | Town · Victoria | 81.7 km`: no horizontal overflow; plan sheet at x 0, y 320, 1280 wide, 480 high, with title `Echuca | Town, Victoria · 81.7 km from you`, activity chips, `START FROM | My location | Change`, `Start from this place instead`, `STOPS IN ORDER | Add stop`, route line and `Start` on the map above, `Invite friends to this drive` and the SOS button in the footer (`shots223/live9-desktop-plan.png`).
- Not checked: screens wider than 1280, tablet sizes, touch, and the rest of the plan below the fold on desktop.

## Pass 293 — category searches, Home, fuel state (live, asset `index-Dhiq_sA3.js`)

- With a Bendigo fix, searches: `waterfall` gave 9 results (`Waterfall Track | Track · Victoria | 88.0 km`, `Waterfalls Campground | Campground, Percydale | 89.6 km`, ...); `camping` gave 100 results starting with `Notley Picnic and Camping Area | Campground, Eaglehawk | 12.0 km`; `hungry jack` gave 100 results starting with `Hungry Jack's | Fast food, Golden Square | 1.6 km`. Business and category search works. The old line in `replica/feedback.md` that said "No business or category search" was stale and is now corrected.
- `Add Home`: the search box took focus with placeholder `Search for your home`; picked `Bendigo | City · Victoria | 370 m`, which opened the drive plan to Bendigo. After closing: chip `Home` with label `Remove Home (Bendigo)`, the "No saved places yet" hint gone. Pressing `Home` planned `Bendigo | City, Victoria · 370 m from you`. `Remove Home` (confirm accepted) gave `Add Home` and the hint came back. Small gap left as is: the search input's aria-label stays "Search for a destination" while the placeholder says "Search for your home".
- Fuel alert: planned `Bendigo → Mildura` (`344 km from you`) with the garage car `Small` (40 L tank, 7.9 L/100 km) active: no "One tank is not enough" dialog, because that route is inside one tank. The `Not now` button of the fuel dialog and the fuel-stop pin on the map were therefore not exercised in this pass.
- Not checked: `Add Work`, Home and Work in invite links, a real phone browser.


## Pass 294 — garage edit and the one-tank warning (live, asset `index-Dhiq_sA3.js`)

- Garage: `Edit Small (2020 Toyota Prado)` opened the edit form (fields: year 2020, make Toyota, model Prado, fuel type Diesel, fuel use 7.9, tank 40, name Small; `Cancel` / `Save changes`). Set tank to 20 and pressed `Save changes`: list showed `Small (2020 Toyota Prado) ACTIVE | Diesel · 7.9 L/100 km · 20 L tank · about 253 km on a full tank`. Setting it back to 40 and saving restored `40 L tank · about 506 km on a full tank`.
- With the 20 L tank, planned `Bendigo → Mildura`: route `402 km | about 4 h 4 min`, `No freeways on this route. Time is worked out from road speed limits. No live traffic.`, route warnings (`Not suitable for a standard SUV`, `4WD only: 248 m of grade 5 track`, `Includes 538 m of grade 3 track`, `Includes 2.1 km of unrated track`), `SPEED LIMITS ON THIS DRIVE | 40, 50, 60, 80, 90, 100, 110 km/h`, `YOUR CAR | Small ... | Range on a full tank | 253 km | Fuel this drive uses | 31.7 L | One tank is not enough | This drive uses 31.7 L of diesel or premium diesel; the tank holds 20 L. | Show the fuel stop plan | Cheapest diesel or premium diesel on this route: 227.5 c/L at Mogas Charlton OPT. The fuel this drive uses would cost about $72.21 at that price.` and the footer buttons `Invite | Plan the fuel stops`.
- The `One tank is not enough` dialog did not open by itself for this plan (the inline warning and the `Plan the fuel stops` button showed instead); the dialog opened for the same route in pass 287. The alert is keyed by destination and car (`fuelAlertToOpen` in `MapScreen.tsx`), so a repeat for the same plan is not shown again. Left as is: the plan always states the shortfall and offers the stops. Not re-checked this pass: the `Not now` button of the dialog and the fuel-stop pin on the map.
- Not checked: the edit form's other fields (year, make, model, fuel type, photo, towing/roof load options), a car with other fuel types.


## Pass 295 — keep the screen on during live guidance (live, commit `611d3e8`, asset `index-C3OOIkIx.js`)

- Goal: a phone browser stops GPS updates and speech when the screen dims. Live guidance now asks for a Screen Wake Lock while it runs, so the screen stays on and guidance keeps working. No new dependencies.
- Change (commit `611d3e8`, asset `index-C3OOIkIx.js`, sw `michi-shell-1a1e10bb4366`): new `client/src/useWakeLock.ts` hook holds `navigator.wakeLock.request('screen')` while guidance is active, the "Keep screen on" switch is on and the driver has not arrived. It releases the lock on End, on arrival, when the tab is hidden and when the screen unmounts, and asks for it again when the tab becomes visible. New `client/src/data/wake.ts` saves the choice in `michi.nav.wake.v1` (on by default; blocked storage falls back to on) and checks for the API. `MapScreen.tsx` adds the "Keep screen on" button in the guidance bar (before "Voice on"); a browser without the API shows a disabled "No screen lock" button. A refused request is ignored and guidance keeps working.
- Test added: new `client/tests/wake.test.ts` (default on; off and on survive a reload; blocked storage; support detection from `navigator.wakeLock.request`). Tests run: wake, imports, navigation, map, mapPin, australiaFuel = 32 pass, 0 fail. Build: `sw.js written: 38 files cached as michi-shell-1a1e10bb4366`.
- Live check (Chromium, 390 x 844, simulated moving GPS, `navigator.wakeLock.request` wrapped to count requests and releases):
  - Start on the 820 m drive to Flinders Street Station Police Booth: 1 request, lock held, button `Keep screen on` pressed, title `The screen stays on while guidance runs.`; bar `820 m · about 1 min` / `18 km/h · Following your position`; no sideways scroll; bar 154 px tall with three buttons (screenshots `shots223/live10-wake-on.png`, `live10-wake-off.png`).
  - Switch off: release call, 0 held, button `Keep screen on: off`, title `The screen may dim, and guidance stops when it does.`, `michi.nav.wake.v1` = `0`. Switch on: new request, held, stored `1`.
  - Second tab brought to front: first tab hidden, browser released the lock (release event, 0 held). Back to the first tab: new request, held again.
  - Arrival (fix at -37.81797, 144.96732): banner `Arrived` / `You have arrived at your destination.`, bar `Arrived` / `Trip complete`, lock released (`release call`), button still pressed (screenshot `shots223/live10-wake-arrived.png`). `Done` → Drive plan back.
  - Start again from the start point: request 6, held (`820 m · about 1 min`, `18 km/h · Following your position`). `End` → release call, plan back, Start shown.
  - Saved off across a reload: set `michi.nav.wake.v1` = `0`, reload, plan, Start → 0 wake lock calls, button `Keep screen on: off`, title `The screen may dim, and guidance stops when it does.`; switch on during guidance → 1 request, held; `End` → released.
  - Browser without the API (`Navigator.prototype.wakeLock` removed): Start → disabled button `No screen lock`, title `This browser cannot keep the screen on. Keep the screen on yourself while you drive.`, guidance still ran (280 m), no error alerts.
- Not checked: a real phone screen dimming (headless Chromium cannot show a real screen lock), iOS Safari, a lock refused by a low battery, voice audio, the iPhone app.


## Pass 296 — posted speed limit in the live guidance bar (live, commit `84b545c`, asset `index-D7Z4r7jJ.js`)

- Goal (ranked list item 2): show the speed limit of the road under the driver in the guidance bar next to the live speed, and show nothing where the road has no signed limit.
- Change (commit `84b545c`, asset `index-D7Z4r7jJ.js`, sw `michi-shell-e9298da9e6a0`): `network.ts` adds `SpeedLimitSpan {fromM, toM, kph}` on `RouteResult` (`speedLimitSpans`, route metres from the start), marks graph edges with `postedKph` only when OpenStreetMap has a usable `maxspeed` tag, collects a span for each signed edge on the chosen route, and moves each later leg's spans along in `combineRoutes` (multi-stop routes). `navigation.ts` keeps the route's spans, uses the new route's spans after a reroute (`adopt`), and puts `speedLimitKph` (the span at the driver's position, or `null`) in `NavSnapshot`; nothing is guessed from road-class defaults. `fastgraph.ts` and `transit.ts` return empty spans. `MapScreen.tsx` shows `limit N km/h · ` in the guidance sub-line after the speed when a signed limit is known and the trip has not arrived, with title `Speed limit from OpenStreetMap map data.`.
- Tests: two new tests in `client/tests/navigation.test.ts` and `client/tests/network.test.ts` (snapshot shows 50, nothing on an unsigned stretch, 80, nothing without spans, follows a reroute; route keeps signed stretches in order, multi-stop offsets, unsigned road left out while the drive summary still lists its class limit). Run: navigation + network = 35 pass, 0 fail; navigation, network, map, imports, stress, activity, transit = 85 pass, 0 fail. Build: `sw.js written: 38 files cached as michi-shell-e9298da9e6a0`.
- Live check (Chromium, simulated GPS with 5 m/s speed, fresh load on `index-D7Z4r7jJ.js`):
  - Flinders Street Station Police Booth (820 m, `40 km/h` then `30 km/h` signed stretches, unsigned approach and end): start `18 km/h · Following your position` (no limit, no title); at 247 m `18 km/h · limit 40 km/h · Following your position`, title `Speed limit from OpenStreetMap map data.`; at 576 m `18 km/h · limit 30 km/h · Following your position` (screenshot `shots223/live11-limit-30.png`); at 781 m `18 km/h · Following your position` (no limit, no title); arrival `Arrived` / `Trip complete` (no limit, screenshot `shots223/live11-limit-arrived.png`).
  - Ballarat (113 km, 101 km freeway): limit shown as 40, 80, 90, 110, 80, 60 km/h at 1.1 km, 5.7 km, 34 km, 79 km, 108 km and 112 km; title on each. At `limit 110 km/h` no sideways scroll at 432 px (`subW 400/400`, `barW 432/432`), 390 px (`subW 358/358`, `barW 390/390`, screenshot `shots223/live11-limit-110-390.png`) and 500 px (`subW 468/468`, `barW 500/500`).
- Not checked: a real phone and real GPS, signs on the actual roads (OpenStreetMap `maxspeed` can be missing or wrong), reroute while driving (covered by unit test only), the iPhone app, a route through a road with no `maxspeed` tag on the long route beyond the arrival sample.


## Pass 297 — back to results from the drive plan (live, commit `a9ac63e`, asset `index-a0j3rNJe.js`)

- Goal (ranked list item 3): let the driver return to the search results they came from, keeping the plan intact.
- Change (commit `a9ac63e`, asset `index-a0j3rNJe.js`, CSS `index-IVYA4404.css`, sw `michi-shell-c418fc1054df`): `MapScreen.tsx` keeps the search text that produced the open plan (`planSearch`). It is set when a result is picked from the search results list and cleared for every other way a plan opens (Lucky Dip, Home/Work, a map pin, an invite link, Start from here) and when the plan closes. `DriveSheet.tsx` adds the `BackToResultsBar` control ("Back to results" with a left chevron, 48 px tap target, 44 px on short screens): it shows above the activity chips on a plan that came from a search and on the loading/no-route plan sheet. `backToResults` puts the saved search text back in the search box, focuses it and opens the results list; the plan stays mounted behind, so Cancel or Escape in the list brings the same plan back (destination, activity, stops, route). Picking another result plans that place instead. CSS: `.sheet__backbar`, `.sheet__back` in `app.css`.
- Checks: build OK (`sw.js written: 38 files cached as michi-shell-c418fc1054df`); CI `Web client checks` (Node tests, build, contrast, icons) success on `307433d`; `Hosted web app` deploy success on `a9ac63e`.
- Live check (Chromium 390 x 844 and 844 x 390, simulated GPS at Melbourne CBD, fresh load on `index-a0j3rNJe.js`):
  - Search "Flinders Street" → 8 results; picked `Flinders Street Station Police Booth` (610 m from you). Plan sheet shows `Back to results` (135 x 48 px, title `Back to the search results. The plan stays as it is.`) between the header and the activity chips (screenshot `shots223/live12-back-plan.png`); no sideways scroll (390/390).
  - Switched the plan to Walk, pressed `Back to results`: search box held `Flinders Street`, was focused, the results panel showed the same 8 results in the same order (screenshot `shots223/live12-back-results.png`); the plan behind still had Walk selected.
  - Cancel in the results: the same plan came back with Walk still selected and `Back to results` still offered. Pressed `Back to results` again and Escape: the plan came back again.
  - Landscape 844 x 390: `Back to results` visible (135 x 44 px), no sideways scroll (screenshot `shots223/live12-back-plan-landscape.png`).
  - Pressed `Back to results` and picked `Torrens University Flinders Street Campus`: new plan for that place with its own `Back to results`; pressing it again showed the same "Flinders Street" list.
  - Added a stop (search `Kmart`: stop `Kmart`, 1.0 km, about 13 min walk): `Back to results` returned to the "Flinders Street" results (not the Kmart list), the stop stayed on the plan, Cancel showed the plan with the stop.
  - An invite link (`#drive=`) opened the drive: no `Back to results` button (that plan did not come from the result list).
- Not checked: a real phone browser, keyboard-only tab order through the new button, a plan opened from Lucky Dip / Home / Work / a map pin (same clearing code path as the invite link), the iPhone app.


## Pass 298 — "Prefer main roads" route choice in the drive plan (live, commit `5e27857`, asset `index-ObZhHJSf.js`)

- Goal (ranked list item 4): add a "Prefer main roads" route choice to the drive plan.
- Change (commit `5e27857`, asset `index-ObZhHJSf.js`, sw `michi-shell-f9e7a6173b9e`): `network.ts` adds `RouteClass` (`main` = motorway, trunk, primary, secondary and their links; `collector` = tertiary; `minor` = local streets) to each graph edge as `roadClass`, adds `preferMain` to `RouteOptions`, and in `route()` multiplies the route-choice weight of local streets by 2 and collectors by 1.2 for car routes (the reported distance and time stay real). Scenic / back roads wins if both options are set. `client/src/data/graphPrewarm.ts` and `client/src/workers/graphPrewarm.ts` pass `preferMain` to the worker's car route. `DriveSheet.tsx` adds a second switch row, "Prefer main roads", after "Scenic / back roads" (car only). `MapScreen.tsx` keeps the choice in `preferMain`/`preferMainRef`, passes it to `carRouteOptions` for plans and reroutes, makes the two switches exclusive (turning one on turns the other off), clears it on public transport mode, on an invite link and when the plan closes, and adds it to the fuel-alert key so a changed route shows the one-tank alert again.
- Tests: new test in `client/tests/network.test.ts` ("prefer main roads keeps to the arterial when a local street is a little faster": default takes the straight local street, `preferMain: true` takes the longer primary-road detour, the reported time is real time, limits unchanged). Run: navigation + network = 36 pass, 0 fail. Build: `sw.js written: 38 files cached as michi-shell-f9e7a6173b9e`.
- Live check (Chromium 390 x 844, simulated GPS at Melbourne CBD, fresh load on `index-ObZhHJSf.js`):
  - Fitzroy (suburb, long-route worker path): default plan `2.2 km about 3 min`; the switch row shows label `Prefer main roads` and sub `Keeps to motorways and main roads, and uses local streets only to reach them. Turning this on turns off Scenic / back roads.`; pressing the switch: `2.7 km about 4 min`, `aria-checked` true, Scenic false (screenshots `shots223/live13-main-toggle.png`, `live13-main-on.png`; route on the map moved onto the main roads).
  - Turning `Scenic / back roads` on: Scenic true, Prefer main roads false, summary back to `2.2 km about 3 min`. Turning `Prefer main roads` on again: Scenic false, `2.7 km about 4 min`.
  - Gisborne Street (CBD street, main-thread CBD graph path): default `1.3 km about 2 min`; Prefer main roads on: `1.8 km about 2 min`, switch true, Scenic false (screenshot `shots223/live13-main-cbd.png`).
  - No sideways scroll at 390 px in any state.
- Not checked: a real phone browser, a live guidance reroute with Prefer main roads on (the reroute uses the same option), invite links (the choice is not carried in links), Lucky Dip / map pin plans with the switch, the iPhone app.


## Pass 299 — "Keep my route" / rejoin control in live guidance (live, commit `5f3a76c`, asset `index-BAf2PJN0.js`)

- Goal (ranked list item 5): add a "Keep my route" / rejoin control so a driver who leaves the route can return to the planned route.
- Change (commit `5f3a76c`, asset `index-BAf2PJN0.js`, CSS `index-400a-wDC.css`, sw `michi-shell-c3e13bfead29`):
  - `navigation.ts`: exports `OFF_ROUTE_M = 45` (the off-route distance used by `DEFAULTS.offRouteM`), adds `keepRoute` and `setKeepRoute(on)`: while on, `update()` never returns `reroute: true`, so the driver stays on the planned route and is guided back to it.
  - `MapScreen.tsx`: keeps the route guidance started with (`plannedRouteRef`), the last fix given to the session (`navLastFixRef`), and a reroute request counter (`navRerouteSeqRef`) so a late reroute result from before a "Keep my route" press is ignored. New state `keepRoute` and `navDetoured` (a new route is in use), both reset on Start and End. `handleNavPosition` ends the hold as soon as the driver is back within 45 m of the planned route. `toggleKeepRoute` cancels any reroute still loading; when a new route was planned it adopts the planned route with the last fix, redraws it and sets the hold; if the driver is already on the planned route the hold ends at once. Pressing it again while held allows a new route.
  - Guidance banner: when off the route it shows `<N> off your route` / `Return to your route.` with the return glyph instead of the next turn. A new row (`.nav-banner__keep`) appears when the app has planned a new way, when the driver is off the route, or while the route is held: a "Keep my route" button (`aria-pressed`, pale when off, blue when on) with a note: `A new way was planned. Go back to your planned route.`, `Return to your planned route instead of using a new one.` or `Return to your planned route. Press again to allow a new route.` The screen-reader text says `You are off your route. Return to your route.`
  - `app.css`: `.nav-banner__keep`, `.nav-banner__keepbtn`, `.nav-banner__keepnote`.
- Tests: new test in `client/tests/navigation.test.ts` ("\"Keep my route\" stops reroute requests, and adopting the planned route guides the driver back to it"): no reroute while on, reroute asked for with it off, adopting the planned route from an off-route position guides along it with no reroute after four off-route fixes, normal guidance back on the route, and a reroute asked for again once turned off. Navigation tests = 22 pass, 0 fail. Full `npm test` = 392 pass, 0 fail. Build: `sw.js written: 38 files cached as michi-shell-c3e13bfead29`. Contrast: 46 pairs, 0 failing AA. CI `Web client checks` success on `8efd663` and `f50e2a1` (helper and marker commits; the applied commit `5f3a76c` was pushed by the workflow token, so no separate web run is recorded for it; the same checks passed locally). `Hosted web app` deploy success on `5f3a76c`.
- Live check (Chromium 390 x 844, simulated GPS at Melbourne CBD `-37.8165, 144.969` at 29 km/h, fresh load on `index-BAf2PJN0.js`):
  - Planned Gisborne Street (`1.3 km · about 2 min`), pressed Start: guidance `1.3 km · about 2 min`, `70 m` / `Turn left`; no "Keep my route" button on the route; the guidance bar still shows `Keep screen on`, `Voice on`, `End`.
  - Moved the GPS 160 m off the route: at 0.5 s the remaining distance showed the projection on the planned route (`840 m`); at ~2.9 s the app planned a new route: `990 m · about 1 min`, `60 m` / `Turn left`, and the banner row showed `Keep my route` (not pressed, pale) with `A new way was planned. Go back to your planned route.` (screenshot `shots223/live14-detour.png`).
  - Pressed `Keep my route`: route back to the planned one, `840 m · about 1 min`, `250 m` / `Bear left`, button pressed (blue, `aria-pressed="true"`), note `Return to your planned route. Press again to allow a new route.` (screenshot `shots223/live14-keep-pressed.png`). 3.6 s later (four off-route fixes): banner `160 m off your route` / `Return to your route.` with the return glyph, still `840 m`, button still pressed (screenshot `shots223/live14-off-route.png`). 11 s after the press: still `840 m`, no notice, no new route planned.
  - Moved the GPS back onto the planned route (7 m from it): the hold ended, the banner row went away, normal guidance resumed (`800 m · about 1 min`, `210 m` / `Bear left`, screenshot `shots223/live14-rejoined.png`).
  - Left the route again at the same off-route point: a new route was planned after ~3.1 s (`990 m · about 1 min`) and `Keep my route` reappeared with `A new way was planned. Go back to your planned route.` (screenshot `shots223/live14-again.png`).
  - Pressed `Keep my route` while off the route (held, `160 m off your route`, `840 m`), then pressed it again: within 0.3 s the app planned a new route (`990 m · about 1 min`), button not pressed, note `A new way was planned. Go back to your planned route.`
  - No sideways scroll at 390 px in any state (screenshots above).
- Not checked: a real phone and real GPS; a long route through the worker graph (only the CBD street graph route was used); a multi-stop route; the reroute failure messages while the route is held; the iPhone app.

## Pass 300 — Your data list and delete-all-data controls (live, commit `70eebd4`, asset `index-CTScRXW8.js`)

- Goal (ranked list item 6): add a delete-all-data control and a plain list of what data the app stores and where it goes.
- Change (commit `70eebd4`, asset `index-CTScRXW8.js`, CSS `index-ARTk2yNh.css`, sw `michi-shell-1031bc19325a`):
  - `client/src/data/deviceData.ts` (new): `isKoroKey` (only `michi.…` and `michi-…`, so other apps on the same site keep their keys), `clearKoroKeys`, `deleteDeviceData` (turns off drive notifications, deletes every `michi-shell-` cache, deletes the `michi-photos` IndexedDB store, clears Koro Maps keys in localStorage and sessionStorage, unregisters the service worker, then checks that nothing is left and returns a message when a store could not be cleared).
  - `client/src/data/account.ts`: `deleteAccount()` calls `DELETE /api/auth/me`.
  - `client/src/screens/AccountSheet.tsx`: a "Your data" section in both the signed-in and signed-out Account sheet with two plain lists ("Kept on this device", "Sent to the Koro Maps relay", plus the "location is used on the device / no ads and no tracking" note) and a "Delete data" section. "Delete all data on this device" and (signed in only) "Delete my account" each open an inline confirm box with Cancel and a red Delete / Delete account button. Delete device data: signs out first when signed in (so the account copy cannot come back on the next load), then clears the device, shows "All data on this device is deleted. Koro Maps is loading again." and reloads to a fresh app. Delete my account: `DELETE /api/auth/me`, then clears the device and reloads. When signed in and offline, the confirm button is disabled with "Connect to the internet so you are signed out first" / "…to delete your account".
  - `client/src/styles/app.css`: `.data-flow*`, `.data-actions`, `.data-confirm*`.
  - Relay: `relay/auth.mjs` handles `DELETE /api/auth/me` (removes the account and all its sessions, clears the cookie, calls cleanup listeners); `relay/friends.mjs` `removeAccount` (friend code, friend list, share/pause/freeze settings, open requests, links on friends' lists, live position, SOS flag); `relay/push.mjs` `removeAccount` (push subscriptions); `relay/server.mjs` wires both cleanups.
- Tests: new `client/tests/deviceData.test.ts` (3 tests: key scoping, full delete with caches and photos, failure message); new relay test in `client/tests/account.test.ts` ("deleting an account removes it, its sessions, garage, places, friends and push subscriptions") and `deleteAccount` added to the wrapper test. Account + device data + friends + push tests: 29 pass. Full `npm test` = 396 pass, 0 fail. Build: `sw.js written: 38 files cached as michi-shell-1031bc19325a`. Contrast: 46 pairs, 0 failing AA. CI `Web client checks` success on helper commit `ed22eda` (applied commit `70eebd4` was pushed by the workflow token, so no separate web run is recorded for it; the same checks passed locally). `Hosted web app` deploy success on `70eebd4`.
- Live check (Chromium 390 x 844, fresh load on `index-CTScRXW8.js`, hosted copy):
  - Account → data list showed "YOUR DATA", "Kept on this device" (garage, Home and Work, car photos, planned places, settings, saved tracks, SOS data, guide cards, friend list copy, queued messages, hosted group drives, saved offline copy), "Sent to the Koro Maps relay" (account, account sync, friends, group drives, SOS, notifications, live public transport times) and the note that the hosted copy has no relay. Signed out: only "Delete all data on this device" (screenshots `shots223/item6-data-list.png`, `item6-delete-idle.png`). No sideways scroll at 390 px in any state.
  - State before delete: 11 Koro Maps keys in localStorage (garage with 2 cars, 24 planned places, theme dark, tracks, layers, wake, group name, hosted rooms, sync dirty, freshness), `michi-client-id` and `michi.test.session` in sessionStorage, a record in IndexedDB `michi-photos`, cache `michi-shell-1031bc19325a`; probe keys `other-app-test` (localStorage) and `other-session-test` (sessionStorage) from another "app" on the same origin.
  - Pressed "Delete all data on this device": inline confirm box read "Delete all data on this device? Garage, Home and Work, planned places, tracks, photos, SOS and settings are removed, and you are signed out. This cannot be undone." with Cancel and Delete (`shots223/item6-confirm.png`). Cancel returned to the buttons and deleted nothing.
  - Pressed again and Delete: status "All data on this device is deleted. Koro Maps is loading again.", then reload. After reload: every Koro Maps user key was gone (only `michi-freshness-v1`, written by the new load's data check), `michi-photos` was no longer in `indexedDB.databases()`, theme was back to default (toggle reads "Switch to dark mode"), chips read "Add Home | Add Work", `other-app-test` was still "keep-me" and `other-session-test` was still there. The service worker was unregistered and registered again on reload; the saved copy `michi-shell-1031bc19325a` was saved again by the new worker, as the sheet text says.
  - Signed-in controls (on the live build with stubbed `/api/auth/*` and `/api/friends` replies, because the hosted copy has no relay): Account header "Test Driver"; "Delete my account" shown under "Delete all data on this device" (`shots223/item6-signed-in.png`); pressing it showed "Delete your account and all its data? …" with Cancel and Delete account (`shots223/item6-account-confirm.png`); confirming sent `DELETE /api/auth/me` once, showed the same status and reloaded; theme dark was cleared. With the same stub, "Delete all data on this device" while signed in sent `POST /api/auth/logout` first, then cleared and reloaded.
- Not checked: the account delete button against a real relay in a browser (the relay endpoint was tested by the Node test against a local relay: account, sessions, garage, friends and push subscriptions removed and the email can sign up again); the offline signed-in delete message (only read in code and covered by the disabled button rule); a real phone or another browser; the iPhone app (no such controls).

## Pass 301 — Road reports on the route (live, commit `fa7def6` + fix `9b071c7`, asset `index-mi23Qk1O.js`)

- Goal (ranked list item 7): let drivers report a road closure or a hazard to a relay, warn about reports on the route, and offer "Find a new way" around a reported spot.
- Change (commit `fa7def6`, asset `index-qQNkbitr.js`, CSS `index-Ca212lA5.css`, sw `michi-shell-37574f94d89e`; fix commit `9b071c7`, asset `index-mi23Qk1O.js`, sw `michi-shell-e688c12daa25`):
  - `relay/hazards.mjs` (new): `createHazardsRelay`. Kinds `closure` (60 min) and `hazard` (30 min) in relay memory only. `POST /api/hazards {kind, lat, lng, client}`; the relay rounds the position to 4 decimals (about 11 m) and stores no name or account. A second report of the same kind within 150 m and 10 minutes of the last report confirms it: `confirms + 1` and `expiresAt = min(at + 3 h, now + ttl)`. Limits: 5 per client and 12 per IP per 10 minutes (429 "Too many road reports. Wait a few minutes and try again."). Board cap 300 (oldest `lastAt` evicted). `GET /api/hazards?north=&south=&east=&west=` returns up to 200 active reports in the box, newest first; 400 when the box is not inside Victoria.
  - `relay/server.mjs`: wires `createHazardsRelay` (`hazards: { now }` hook for tests) and both routes.
  - `client/src/data/hazards.ts` (new): labels, TTL, box, corridor (60 m), behind margin (25 m), alert distance (800 m), avoid radius (150 m closure, 100 m hazard), poll times (30 s guidance, 60 s open plan), `parseHazards`, `routeBox`, `hazardsAlongRoute`, `routePassesReport`, `hazardAgo`, `hazardRouteLine`, `fetchHazards` (404/405/501/non-JSON → `no-relay`), `postHazard` with plain error text. No device storage and no offline queue.
  - `client/src/data/network.ts`: `RouteOptions.avoid = { points: LngLat[]; radiusM }` (car only): an edge whose segment is within `radiusM` of a point costs ×40 (a penalty, not a ban). Exported `pointToSegmentM`. Passed through `client/src/data/graphPrewarm.ts` (`WorkerCarOptions`) and `client/src/workers/graphPrewarm.ts`.
  - `client/src/screens/MapScreen.tsx`: hazards state and fetch effect; `sendReport`; `findNewWay` calls `recalcFrom(fix, { points: [[lng, lat]], radiusM })`; the route is kept and the banner says "No other way around this road closure on the saved map. Your route is unchanged." when the new route still passes the report (within 60 m); otherwise the new route is adopted with "A new way was planned. Go back to your planned route." (Keep my route). Guidance banner rows: hazard box ("Road closed ahead · 410 m", "Reported 15 min ago · 2 reports by drivers on this relay. Not an official road notice.", "Find a new way") and "Report for other drivers" with "Road closed" / "Hazard" buttons. Buttons show only when online and the relay answers, and stay disabled until the first GPS fix; other states show a plain note (no relay, relay not answering, offline, checking).
  - `client/src/screens/DriveSheet.tsx`: `hazards` prop and `.hazard-notice` block on the drive plan (up to 3 reports, with the "not official" note). `client/src/screens/AccountSheet.tsx`: "Road reports" line in "Sent to the Koro Maps relay". `client/src/styles/app.css`: hazard, report and notice styles.
  - `client/tests/hazards.test.ts` (new, 5 tests): relay report / confirm / expiry, 3-hour confirm cap, limits and 300 cap, client helpers and round trip, router avoid.
  - Fix `9b071c7`: the first live run showed "No other way around this road closure" because `findNewWay` passed the avoid point as `{ lng, lat }` while the router reads `[lng, lat]` pairs, so the penalty never applied. Now `points: [[report.lng, report.lat]]`; the live run then planned the other way.
- Checks: `node --test tests/hazards.test.ts` 5 pass; `npm test` 401 pass, 0 fail (before the fix; the fix is one line in MapScreen); `npm run build` OK (`sw.js written: 38 files cached as michi-shell-37574f94d89e`, then `michi-shell-e688c12daa25`); `python3 replica/design/contrast.py replica/design/tokens.json` 46 pairs, 0 failing AA. Shipped with helper scripts + one-off workflows (helpers `80696f6`, `a921337`, `f92c6e8`, `0b39a58`, `28e1b15`, marker `e90801a`; fix `ca25398`, marker `e15e249`); all uploaded scripts compared with `cmp` against GitHub; `pages.yml` dispatched for both builds.
- Live check (Chromium 390×844, geolocation at Flinders Street Station, hosted copy, no stubs, `?t=301d`): search "Flinders Street Station" → "Flinders Street Station Police Booth"; plan "820 m about 1 min", no hazard notice; Start → banner note "Road reports need a Koro Maps relay. This copy has no relay.", no report buttons, no hazard box, `overflowX` 0; two `404 /KoroMaps/app/api/hazards` requests (`shots224/item7-no-relay.png`).
- Live check with stubbed `/api/hazards` on the live build (`?t=301e`, `?t=301j`):
  - Stub: one closure at the route midpoint, 15 min old, 2 reports; the POST stub records the body and answers `{ ok: true, confirmed: false, hazard }`.
  - Plan: "Driver reports on this route / Road closed 410 m ahead · reported 15 min ago · 2 reports. / Reported by other drivers on this Koro Maps relay. These are not official road closures or warnings, and a report can be wrong." (`shots224/item7-plan.png`).
  - Guidance: "Road closed ahead · 410 m / Reported 15 min ago · 2 reports by drivers on this relay. Not an official road notice. / Find a new way", "Report for other drivers" with "Road closed" and "Hazard". After the first GPS fix ("Following your position") both buttons became enabled. Pressing "Road closed" sent `POST` body `{ kind: "closure", lat: -37.8136, lng: 144.9631, client: "b5bmtq47wqaa" }` once and showed "Thank you. Other drivers on this relay see the road closed for 60 minutes." (`shots224/item7-banner.png`, `shots224/item7-report.png`).
  - Pressing "Find a new way" on the fixed build (`index-mi23Qk1O.js`, cache `michi-shell-e688c12daa25`): the 820 m route became "1.3 km · about 2 min", the hazard box went away, the banner showed "Keep my route / A new way was planned. Go back to your planned route.", and the map line moved two streets over; `overflowX` 0 (`shots224/item7-new-way.png`). On the first build the same press showed "No other way around this road closure on the saved map. Your route is unchanged."; that led to fix `9b071c7`.
- Not checked: a real relay from a browser (the relay was tested in Node only: report, confirm, expiry, limits including 429, 300 cap, box bounds); a third-party relay; a real phone or another browser; the iPhone app (no road reports); the voice warning (no spoken road-report prompt was added); report buttons while offline or when the relay is down (read in code only); an anonymous report with no `michi-client-id` in sessionStorage (the id is made on first use); "Find a new way" when the destination is a street (covers the CBD graph path, same router) or with stops on the route (not exercised).
- Next: item 8, speed-scaled spoken bands.

## Pass 302 — Speed-scaled spoken bands (live, commit `ff2587b`, asset `index-phCXNLL9.js`)

- Goal (ranked list item 8; `complaints.md` §3): stop using fixed 500/150/40 m spoken bands at every speed; scale the bands with the driver's speed (e.g. 800/300/80 m from 80 km/h up, 500/150/40 m in town), keep the once-per-band rule, and test the same route at different speeds.
- Change (commit `ff2587b`, asset `index-phCXNLL9.js`, CSS unchanged `index-Ca212lA5.css`, sw `michi-shell-ed8690e77c03`):
  - `client/src/data/navigation.ts`: new `TOWN_BANDS` [500, 150, 40], `MID_BANDS` [600, 200, 60] and `FAST_BANDS` [800, 300, 80], and `bandsForSpeed(speedKph)` (below 60 km/h, or unknown / NaN / negative → town; 60–79 → mid; 80 and above → fast). `promptText(step, distanceM, band, nearBandM = 40)`: the band at or below the near band of the set in use is the bare instruction ("Turn right"), never "In 80 metres…". `NavigationSession` stores `fixedBands` only when `options.bands` is given; otherwise `bands(snap)` picks `bandsForSpeed(lastSpeedKph ?? snap.speedLimitKph)` — the speed the device reports for this fix, else the posted limit of the road under the driver (item 2), else the town bands. `promptForNext` counts spoken bands by their place in the set (far, middle, near) instead of by metres, so a speed change mid-approach never repeats a band already spoken for that turn, and a late first fix still speaks only the nearest band. Arrival keeps its rule: the near band (bare instruction) is never used for arrival, so at 80 km/h and above the last arrival prompt is at the 300 m band.
  - `client/tests/navigation.test.ts`: 6 new tests (28 total in the file): `bandsForSpeed` and `promptText` near-band table; the same turn (1000 m straight, then left) at 90 km/h → "In 750 metres", "In 250 metres", "Turn right." at 800/300/80 m and nothing at 880 m; at 50 km/h → nothing at 880 and 770 m, "In 500 metres", "In 150 metres", "Turn right." at 500/150/40 m; a speed change from 50 to 90 km/h mid-approach moves the bands without repeating the far band; no device speed → the posted limit (100 km/h) sets the 800 m band, no speed and no limit → town bands; arrival at 90 km/h speaks at 800 and 300 m only.
- Checks: `node --test tests/navigation.test.ts` 28 pass (one test text fixed: 140 m before a turn is spoken as "150 metres" because rounded distances of 100 m and over round to 50 m); full `node --test tests/*.test.ts` 407 pass, 0 fail; `npm run build` OK (`sw.js written: 38 files cached as michi-shell-ed8690e77c03`). Shipped with helper `tools/bands_fix.py` + one-off workflow (commit `f4cfd31`, marker `0123339`); helper and workflow compared with `cmp` against GitHub; workflow applied cleanly (removed helper, marker and workflow); worktree at `ff2587b` compared: `navigation.ts` and `navigation.test.ts` identical to local. `pages.yml` dispatched on main; live shows `index-phCXNLL9.js` and `michi-shell-ed8690e77c03`.
- Live check (hosted build `index-phCXNLL9.js`, cache `michi-shell-ed8690e77c03`, Chromium 390×844, 50/90 km/h; **stubbed GPS feed** on the real route origin → "Royal Melbourne Hospital Post Office", plan `1.9 km about 2 min`, steps depart, slightRight@60 m, right@1725 m, arrive@1861 m; **stubbed `speechSynthesis`** records the utterance text, so nothing was heard as audio):
  - Start fix at the origin (no device speed; posted limit `60 km/h` → mid bands): spoke "In 60 metres, bear right." (bar `90 km/h · limit 60 km/h` after the first fed fix).
  - 90 km/h (25 m/s, far/mid/near bands 800/300/80 m), fixes on the straight before the right turn: 955 m before → nothing; 845 m before → nothing; 770 m before (banner `770 m`) → "In 750 metres, turn right."; 270 m before (banner `270 m`) → "In 250 metres, turn right."; 65 m before (banner `70 m`) → "Turn right." (bare instruction at the 80 m band); 30 m before → nothing; 12 m before → nothing. Bar `90 km/h · limit 50/60/40 km/h · Following your position` (`shots225/item8-fast-770-before.png`, `item8-fast-270-before.png`, `item8-fast-65-before.png`).
  - 50 km/h (14 m/s, town bands 500/150/40 m), same route: 955 m, 845 m, 1245 m before → nothing; 480 m before (banner `480 m`) → "In 500 metres, turn right."; 140 m before (banner `140 m`) → "In 150 metres, turn right."; 65 m before (banner `70 m`) → nothing (the 150 m band was already spoken and the 40 m band is not reached); 30 m before → "Turn right."; 12 m before → nothing. Bar `50 km/h · limit 60 km/h · Following your position` (`shots225/item8-town-480-before.png`, `item8-town-140-before.png`).
  - The same 65 m point before the turn therefore says "Turn right." at 90 km/h and nothing at 50 km/h, and 770 m before says "In 750 metres, turn right." at 90 km/h and nothing at 50 km/h: the bands follow the speed on the live build. No sideways scroll; banner and bar laid out as before.
- Not checked: real speech audio (text only, recorded by a stub); real GPS in a moving car; a real phone or another browser; the iPhone app (its own prompt times are set in Swift and were not changed); the 60 km/h tier's far and middle bands on the live build (the 60 km/h posted-limit tier was seen once at the start fix, "In 60 metres, bear right."); arrivals at speed on the live build (covered by the Node test); the voice-off switch (no change to it).
- Next: item 9, lane guidance from OSM `turn:lanes`.

## Pass 303 — Lane guidance from OSM turn:lanes (live, commit `be647b1`, data `4e5fcf8`, asset `index-CPjlViey.js`, css `index-Czq-JmmP.css`, sw `michi-shell-a95107afb55c`)

- Goal (ranked list item 9; `feedback.md` "Lane guidance"): show a lane strip in the guidance banner, built from OpenStreetMap `turn:lanes` data, and only where a road is tagged.
- Change (commit `be647b1` code/tests/scripts, data commit `4e5fcf8`, asset `index-CPjlViey.js`, CSS `index-Czq-JmmP.css`, sw `michi-shell-a95107afb55c`):
  - `scripts/fetch-victoria-roads.py`: keeps `turn:lanes`, `turn:lanes:forward` and `turn:lanes:backward` as fixture properties `turnLanes` / `turnLanesBackward`. `clean_turn_lanes` keeps 2 to 8 lanes (`|` between lanes, `;` between words), keeps only known turn words (left, slight_left, sharp_left, through, right, slight_right, sharp_right, reverse, merge_to_left, merge_to_right), drops unknown words, treats an empty lane or `none` as a plain lane, and returns nothing when no lane has a known word. `lane_tags` keeps only the travel direction of a one-way road; `oneway=-1` stores its travel lanes as `turnLanesBackward` because the router reverses that way. A lane count (`lanes`) alone is not kept: it gives no arrows. `scripts/fetch-fixture-osm.py` has the same extraction for the CBD fixture (the committed CBD fixture itself was not refetched). Self-test gained 9 checks.
  - `client/src/data/network.ts`: `RoadProps.turnLanes` / `turnLanesBackward`, `TurnLane` (a lane's turn words), `LaneSpan {fromM, toM, lanes}`, `Edge.lanes`, `parseTurnLanes(value)` (same rules as the data script), and `RouteResult.laneSpans`. Graph edges carry the lanes for their direction of travel (a reversed way swaps forward and backward); neighbouring edges of one road with the same lanes merge into one span; `combineRoutes` moves each leg's spans along by the earlier legs. `fastgraph.ts` and `transit.ts` return empty lane spans. Routes built for a fixed pace (walk, bike) get no spans.
  - `client/src/data/navigation.ts`: `LANE_GUIDE_M = 500`, `LANE_JOIN_M = 40`. `NavSnapshot.nextLanes` is set only when the next maneuver is a turn, its distance is above 0 and at most 500 m, a lane span covers the driver's position and that span ends within 40 m of the turn. It is `null` off the route, for departure and arrival, and on untagged roads. `adopt` (reroute / "Keep my route") reloads the lane spans from the new route.
  - `client/src/screens/MapScreen.tsx`, `client/src/styles/app.css`: `LaneStrip` under the turn row shows one box per lane with a small SVG arrow per OpenStreetMap turn word (plain box for an empty lane), screen-reader text "Lane guidance from map data: lane 1 left and straight, lane 2 right", and the note "Lanes from map data · OpenStreetMap".
  - Tests: `client/tests/network.test.ts` 2 new tests (17 total): lanes only on tagged roads, left-to-right order, one span per split road, forward vs `turn:lanes:backward`, `oneway=-1` travel lanes, unknown words dropped, one lane or more than eight is not a strip, multi-stop route offsets. `client/tests/navigation.test.ts` 1 new test (29 total): no strip at 600 m, strip at 450 m and 60 m, none for the arrival, none on an untagged route, none when the span does not end at the turn, none off the route, and the lanes follow a reroute.
  - Data: local run on the Victoria extract: 376,412 ways, 8,161 with turn lanes (378 near the CBD: trunk 2,878, primary 2,554, tertiary 1,017, secondary 967, and smaller counts); `victoria-highways.geojson` 96,169 KB raw (+1.3 MB), gzip 11,964 KB (+195 KB).
- Checks: `python3 scripts/fetch-victoria-roads.py --self-test` all pass; `node --test tests/network.test.ts` 17 pass; `node --test tests/navigation.test.ts` 29 pass; `npm run build` OK. Shipped with 4 helpers (`lanes_router_fix.py`, `lanes_ui_fix.py`, `lanes_tests_fix.py`, `lanes_data_fix.py`) + one-off workflow. The first two helper runs failed in "Commit and push": the helper commit tried to add a new workflow file (rejected), then a stale pathspec broke `git add`; the third run (run 52087184666) succeeded — main `be647b1`, all 12 files compared with `cmp` against GitHub, helpers, marker and workflow removed from main. `pages.yml` dispatched with `refresh_data` (run 52087281955, success): it rebuilt the road fixture from the OSM extract, ran `npm test` on the new data, committed the fixtures (`4e5fcf8`) and deployed. Live: `index-CPjlViey.js`, `index-Czq-JmmP.css`, `michi-shell-a95107afb55c`.
- Live check (hosted build `index-CPjlViey.js`, Chromium 390×844, **stubbed GPS**; route from the origin (Flinders St) to "Southbank Police Station", plan `1.9 km about 3 min`, 1927 m, routed over the long-route graph; steps depart, right@309, left@542, right@777, left@891, left@1579, right@1637, slightLeft@1710, arrive@1927; lane spans on the route: 1538–1554 `left;through|right`, 1568–1606 `left;through|right|right`, 1606–1619 `through|right|right`, 1630–1638 `through|right`):
  - At 1300 m (banner `280 m Turn left`, road under the car not tagged): no lane strip.
  - At 1545 m (banner `30 m Turn left`): 2 lanes, lane 1 left and straight (2 arrows), lane 2 right; aria-label "Lane guidance from map data: lane 1 left and straight, lane 2 right"; note "Lanes from map data · OpenStreetMap" (`shots226/item9-left-2lanes.png`).
  - At 1572 m (banner `10 m Turn left`, on the tagged road): 3 lanes, left and straight, right, right (`shots226/item9-left-3lanes.png`).
  - At 1612 m (banner `30 m Turn right`): 3 lanes, straight, right, right (`shots226/item9-right-3lanes.png`).
  - At 1660 m (banner `50 m Bear left`, after both tagged roads): no lane strip (`shots226/item9-after-turns.png`). No sideways scroll or overlap in the banner.
- Not checked: real GPS in a moving car and a real phone; the signs on the roads (OpenStreetMap `turn:lanes` can be missing, old or wrong, and most roads in Victoria have no tag, so no strip shows there); a lane strip at highway speeds on a multi-lane freeway on the live build (covered by the Node tests only); the iPhone app (no lane strip there).
- Next: ranked list items 1–9 are done. Lower-value items (data-used panel, live PTV departures, group stop push / iOS parity, live traffic) remain listed in the ranked list and were not started.

## Pass 304 — Walk, bike and long-drive retest; 4WD track check fix (live, commit `1102b38`, asset `index-yGD2UHyR.js`, css `index-Czq-JmmP.css`, sw `michi-shell-b7fd67a0b7d5`)

- Goal: retest parts of the live app that lane guidance did not touch (walk and bike routes, public transport, a long drive with stops) and fix any problem found.
- Live retest before the fix (hosted build `index-CPjlViey.js`, Chromium 390×844, **stubbed GPS** at Flinders St; origin → "Federation Square", 760 m away):
  - Car `990 m about 2 min`; Walk `1.1 km about 14 min` (5 km/h, footpaths and shared paths, tracks and paths preferred); Mountain bike `1.2 km about 4 min` (16 km/h, trails preferred); Road bike `1.2 km about 3 min` (22 km/h, roads and sealed shared paths); Public transport `about 10 min arrive 21:18` (Sunday 27 Dec 2026 timetable, walk leg 40 m to Bourke Street Mall). Each chip set `aria-pressed` on itself only, each summary and note matched its mode, no page errors. Screenshot `shots226/retest-walk.png`.
  - Long drive with a stop: origin → "Ballarat" gave `113 km about 1 h 10 min` (101 km freeway); `Add stop` changed the search placeholder to "Add a stop"; first "Werribee" result added stop 1 and the plan became `127 km about 1 h 25 min` (70 km freeway, marker "1" on the map, `STOPS IN ORDER (1)`); `Remove stop Werribee` returned `113 km about 1 h 10 min`. No page errors (`shots226/retest-long-drive-ballarat.png`, `retest-long-drive-with-stop.png`).
- Problem found: the drive sheet for the Ballarat route warned "Not suitable for a standard SUV — This route uses 141 m of track that is closed to public vehicles" and "4WD only: 47 m of grade 4 track". The route is 101 km of freeway; the track check was matching any track within 20 m of any route piece.
  - Local probe on the same route found 5 short hits (47 to 50 m each) where the route crosses or passes a track at 33° to 109° (a 43 m closed grade 4 stub, a 1 km closed gravel track, two closed tracks and a 29 m stub), never following one. Other regional routes had the same fault: Bendigo `closed 240 m`, Shepparton `closed 164 m`, Warrnambool `grade 4 75 m` (Lower Darlington Road beside the Princes Highway), Traralgon, Wonthaggi, Mansfield, Eildon, Alexandra.
- Fix (commit `1102b38`):
  - `client/src/data/tracks4wd.ts`: a route piece counts only when the nearest track runs within 30° of the road direction (crossings and steep pass-bys are left out), and only on local, unclassified or tertiary road stretches (`roadClassSpans`), because a 4WD track way is never the same road as a motorway, freeway or arterial. A track's own way that the car route really drives on (an unclassified road with `tracktype` or `4wd_only`, e.g. Monda Road, Templar Road, Johnstone Track) is still counted.
  - `client/src/data/network.ts`: new `RoadClassSpan {fromM, toM, roadClass}` and `RouteResult.roadClassSpans`, built in `route()` per edge (adjacent spans of the same road group merged) and offset in `combineRoutes`; `client/src/data/fastgraph.ts` and `client/src/data/transit.ts` return `roadClassSpans: []`; `client/src/screens/MapScreen.tsx` passes `routeResult.roadClassSpans` to `assessRouteTracks`.
  - Tests: `client/tests/tracks4wd.test.ts` 3 new tests (11 total: perpendicular and 45° crossings not counted, a track followed through a bend counted, a track beside a main road not counted while the same stretch on a minor road is, approach leg outside spans not counted); `client/tests/network.test.ts` 1 new test (18 total: road groups in route order, spans cover the route, combined legs keep their spans and lengths); `fuel.test.ts`, `navigation.test.ts` and `stress.test.ts` route stubs gained `roadClassSpans: []`.
- Local probe after the fix (same graph and fixtures, 26 towns): Ballarat, Geelong, Bendigo, Shepparton, Warrnambool, Traralgon, Wonthaggi, Mansfield, Eildon, Alexandra, Healesville, Bacchus Marsh, Walhalla, Woods Point, Jamieson, Licola, Omeo, Corryong, Mildura, Bairnsdale, Sale, Horsham all `clear`; left: Dargo `Includes 491 m of unrated track` (caution), Harrietville `closed 48 m / unrated 220 m` (unsuitable), Swan Hill `unrated 199 m` (caution) — all on minor roads.
- Checks: `node --test tests/tracks4wd.test.ts tests/network.test.ts` 30 pass; `npm run build` OK (sw `michi-shell-b7fd67a0b7d5`). Shipped with one-off helper `tracks-fix.yml` (run 52098401009 success), then `pages.yml` dispatch (run 52098490978 success).
- Live check after the fix (hosted build `index-yGD2UHyR.js`, stubbed GPS at Flinders St): "Bendigo" plan `152 km about 1 h 33 min` with no 4WD or track warning (`shots226/retest-bendigo-after-fix.png`); "Ballarat" plan `113 km about 1 h 10 min`; the sheet goes from the elevation block straight to speed limits, with no "Not suitable for a standard SUV", "4WD only", "closed to public" or "Gated track" sentence (`shots226/retest-ballarat-after-fix.png`). No page errors.
- Not checked: real GPS in a moving car; a real phone; starting guidance on a long route with a stop; the iPhone app; GeoJSON fixtures were not rebuilt (the fix is client-only).
- Docs: README limits bullet updated; this entry is local only (not pushed).

## Pass 305 — Stop guidance: a reached stop is spoken and dropped from the drive (live, commit `1f87d9f`, asset `index-BokHW1tj.js`, css `index-Czq-JmmP.css`, sw `michi-shell-ae0d9e960648`)

- Cue "fx": live retest of live guidance on a long drive with a stop, hosted build `index-yGD2UHyR.js`, stubbed GPS at Flinders St, plan Ballarat (`113 km about 1 h 10 min`) with a Werribee stop (`127 km about 1 h 25 min`). Found two problems: (1) guidance never spoke or showed the stop; (2) after the stop, going 420 m off route 9.4 km past Werribee made a new route that went back to Werribee: remaining jumped from `86.1 km` to `104 km about 1 h 9 min` with banner "340 m Turn left" and "A new way was planned. Go back to your planned route." (`shots226/retest-nav-stop-offroute.png`, `retest-nav-stop-offroute-2.png`, not viewed).
- Fix: `NavigationSession.alongMOf(point)` in `client/src/data/navigation.ts` gives the route metres of the point on the current route nearest `point`, with the same scaling as the session position. In `client/src/screens/MapScreen.tsx` (`handleNavPosition`), on a fix that is not off route and not arrived, every stop whose along-route position is at or behind the car's position (1 m tolerance) is taken out of `viaStops`, so the map pin, the drive sheet's stop list and any later `recalcFrom` use only the stops still ahead. The stop is spoken once, before any turn prompt: `You have reached your stop, <name>.` A detour before the stop keeps the stop. The planned route line itself is unchanged until a new route is made.
- Tests: `client/tests/navigation.test.ts` 1 new test (`alongMOf` places the stop at 300 m on a 500 m route; the stop is ahead 50 m before it and behind 50 m after it), 30 pass in the file; `npm run build` OK (sw `michi-shell-ae0d9e960648`).
- Local simulation (`/tmp/vic/run/stopsim.ts`, real graph and the same route via Werribee): fix 1 km past the stop speaks "You have reached your stop, Werribee. In 450 metres, turn right." and drops the stop; a 420 m detour 9.4 km past the stop makes a new route of `87.5 km` with no stops (was 104 km via Werribee); a 420 m detour 12 km in (before the stop) makes a new route of `115.0 km` via Werribee and keeps the stop.
- Live check after the fix (hosted build `index-BokHW1tj.js`, sw `michi-shell-ae0d9e960648`, same plan): 12 km in `115 km · about 1 h 17 min`; 600 m before the stop `96.0 km · about 1 h 4 min`; 300 m past the stop `95.1 km` and speech "You have reached your stop, Werribee. In 550 metres, turn right."; 3 km past `92.4 km`; 6 km past `89.4 km`; 5 fixes 420 m off route 9.4 km past the stop: new route `86.5 km · about 54 min`, banner "350 m Turn right", speech "In 350 metres, turn right." (was 104 km back to Werribee); after End the drive sheet shows no stop, `86.5 km about 54 min` (`shots226/retest-nav-stop-reroute-after-fix.png`, `retest-nav-stop-end-sheet.png`, not viewed). No page errors.
- Not checked: a detour before the stop on the hosted build (simulated only); two or more stops passed in one drive; real GPS; a real phone; the iPhone app; GeoJSON fixtures were not rebuilt (client-only change).
- Docs: README guidance bullet and limits bullet updated; this entry is local only (not pushed).

## Pass 306 — Map taps: a place name plans at once, open ground drops a pin, a double click plans there (live, commit `548ee70`, asset `index-B6h9ufTB.js`, css `index-DsDHwDH9.css`, sw `michi-shell-b8ac0182d104`)

- User request: a single click on the map started a route to the dropped pin every time; it must start a route only on a named place, and an unnamed spot must take a double click to start a route there.
- Fix: `placeDestination(label)` in `client/src/data/mapPin.ts` turns a shown place name into a destination at the place's own map point: city, town and suburb become a town destination (`klass` `city`, `town`, `suburb`); park, water, river, waterfall, peak, shopping centre, place and petrol pump become a place (`poi`) with `klass` like `Park, Victoria`; a road name returns null. `useMap` (`client/src/map/useMap.ts`) now passes the click position in window pixels to `onMapClick`, shows an optional `pendingPin` overlay, and turns off MapLibre double-click zoom (`doubleClickZoom: false`). In `client/src/screens/MapScreen.tsx` (`onMapClick`): a tap inside the on-screen box of a shown place name (`.street-label` of a non-road kind, 4 px margin) opens the drive sheet and plans a route to that place at once; a tap anywhere else only drops a pending pin (named by `pinDestination`) with the hint "Double-click to go here" (`.pending-pin`, "Double-tap to go here" on touch, "to add this stop" while adding a stop) and starts no route; a second tap within 450 ms and 24 px of the first plans a route to that pin. Choosing a destination, closing the plan or making the destination the start clears the pending pin. A second tap on the same place name while its drive is already open does nothing.
- Tests: `client/tests/mapPin.test.ts` 1 new test (`placeDestination` for town, city, suburb, park, water, road name and empty name), 4 pass; `npm run build` OK (sw `michi-shell-b8ac0182d104`).
- Live check after the fix (hosted build `index-B6h9ufTB.js`, sw `michi-shell-b8ac0182d104`, mouse on the state view, stubbed GPS at Flinders St): one click on the shown name "Traralgon" opened the drive sheet "Traralgon City, Victoria · 144 km from you" with the route `164 km about 1 h 42 min` and no pending pin (`shots226/retest-tap-named-place.png`); one click on open ground at (160, 330) showed the pin `.pending-pin` at 160px/330px with hint "Double-click to go here", no sheet and no route (`shots226/retest-tap-unnamed-single.png`); a double click at the same spot planned a route to the pin: sheet "Near River Murray Reserve (non-PV) Pin on the map · 300 km from you", `353 km about 4 h 3 min`, Start button shown, pending pin gone (`shots226/retest-tap-unnamed-double.png`). No page errors. Screenshots not viewed.
- Not checked: a finger (double tap) on a real phone; a tap on a road name label; the hint while adding a stop; two stops; the iPhone app; GeoJSON fixtures were not rebuilt (client-only change).
- Docs: README map tap bullet and limits bullet updated; this entry is local only (not pushed).

## Pass 307 — Retest cue "b": bike, walk, drive options, stops, address search, Back to results (no code change; live build `index-B6h9ufTB.js`, css `index-DsDHwDH9.css`, sw `michi-shell-b8ac0182d104`)

- Live retest on the hosted build in Chromium with stubbed GPS at Flinders St (mouse, no page errors), no code change and no problem found:
  - Bike and walk plans, "Fitzroy Suburb" (2.0 km from you): Car `2.5 km about 4 min`; Road bike `2.5 km about 7 min` (average pace 22 km/h, sealed paths 430 m); Mountain bike `2.5 km about 9 min` (average pace 16 km/h, off-road 430 m); activity chips switch and keep the route in step; no Start button in bike or walk mode (guidance is for a car route, as documented).
  - Bike and walk plans, "St Kilda Suburb" (5.8 km from you): Mountain bike `6.3 km about 24 min` (off-road 3.6 km); Road bike `6.3 km about 17 min` (sealed paths 3.6 km); Walk `6.3 km about 1 h 15 min` (off-road 550 m); each with an elevation block (`shots226/retest-walk-stkilda.png`, viewed: route line, sheet header, chips and bottom bar all drawn correctly).
  - Car plan with "Prefer main roads" and "Scenic / back roads" switches (both have `role="switch"` and `aria-labelledby`): turning one on turns the other off; `6.2 km about 7 min` stayed the same, as expected in the city.
  - Add stop in a car plan (Richmond): `STOPS IN ORDER (1)` shows "1 Richmond", summary goes from `6.2 km about 7 min` to `10.9 km about 12 min`, "No freeways on this route."
  - Address search "123 Collins Street": four results (Melbourne 3000 first, 600 m), plan `123 Collins Street Address, Melbourne 3000 · 600 m from you`, car `820 m about 1 min`.
  - "Back to results" on that plan puts "123 Collins Street" back in the search box and shows the same four results; Escape comes back to the same plan (`820 m about 1 min`).
- Not checked: real GPS and a real phone; the iPhone app; route option switches on a long route where the route would change; public transport again (pass 304 covered it).
- Docs: this entry is local only (not pushed).
- Pass 308, my location accuracy: tighter fixes win, a vague fix cannot pull a tight dot, the halo shows the accuracy, and the map and an open drive follow a better fix (27 Dec 2026, live `4cb12c3`).
  - Problem reported by the user: "my location still isnt accurate". On the old live build (`548ee70`), simulated 390 x 844 browser fixes showed: a first fix 1.2 km off with accuracy 1500 m put the dot there and said only "From: My location"; after pressing centre-on-my-location the map zoomed to the coarse spot, and when an accurate fix (12 m) then arrived the dot jumped ~450 px off screen while the map stayed on the coarse spot; a later 80 m fix 60 m away pulled the tight dot again.
  - Fix `client/src/data/geo.ts`: new `shouldUseLocationFix(prev, prevAcc, next, acc)`. The first fix is used; a tighter fix always replaces a vaguer one; a vaguer fix moves the dot only when the dot is outside its accuracy circle (moved > radius and at least 15 m); the same accuracy moves the dot after 15 m or half the radius when vague.
  - Fix `client/src/screens/MapScreen.tsx`: keeps the accuracy of the current fix (`myAcc`), passes `meAccuracy` to the map overlay, labels the dot "Your position, within about <distance>" (title too), and shows the chips hint "Your location is approximate: within about <distance>. For a closer start, turn on Precise Location for your browser, or search for a place to start from." when the accuracy is over 100 m. The open-drive replan now runs when the route was planned from the fallback centre or from a fix that is at least 25% vaguer than the current one and the origin moved 25 m or more (previous behaviour: only the first fix replanned).
  - Fix `client/src/map/useMap.ts`: the soft halo is sized to the accuracy in metres at the current zoom (radius clamped to 22..240 px); after the centre-on-my-location button, a new device position eases the map to the dot at the same offset; dragging the map ends that follow state.
  - Tests: `client/tests/map.test.ts` adds a test for `shouldUseLocationFix` (10 cases); `node --test tests/map.test.ts` 6 pass, 0 fail. `npm run build` OK, service worker `michi-shell-bfb82fc7f42c`, which matches the live copy.
  - Live check (`4cb12c3`, asset `index-DKUUUwU2.js`, 390 x 844, simulated browser geolocation): coarse fix (-37.8120, 144.9800, 1500 m): dot label "Your position, within about 1.5 km", hint shown. After centre-on-my-location: zoom 14.4, halo 480 px wide (1500 m at this zoom, clamped to 240 px radius), dot at (195, 582). Accurate fix (-37.8183, 144.9671, 12 m): map glided to the new position, dot stayed at (195, 582), halo 44 px, label "Your position, within about 10 m", hint gone (`shots226/locacc-coarse-located.png`, `shots226/locacc-accurate-located.png`, viewed). Vague fix 80 m at ~60 m away: dot, label and halo did not change.
  - Open drive replan: plan made on the coarse fix to "Flinders Street Station Police Booth": "1.3 km from you", route "1.8 km about 2 min", START FROM My location. After the accurate fix: "40 m from you", route "80 m about 1 min", START FROM My location (replanned from the precise spot).
  - Drag check: after locate, drag moved the dot with the map (195, 582 to 145, 602); the accurate fix then moved the dot on screen (-252, 847) without pulling the map; pressing centre-on-my-location again centred it at (195, 532) (the hint had gone, so the clear band was higher).
  - Not checked: a real laptop or phone location in a normal browser (only simulated fixes), the "Precise Location" wording on both iPhone and Android browsers, replanning of bike, walk and public transport plans after a better fix, the iPhone app.
- Docs: this entry and the README location text are pushed to main with the one-off docs push.
- Pass 309, friends retest: five real bugs fixed and verified on a local relay (27 Dec 2026, live `2b4a072`).
  - Request from the user: "can you retest the friends feature and make sure its flawless". Friends need the relay and signed-in accounts, so the retest ran on the local relay (`relay/server.mjs`) serving the built client (`client/dist`, service worker `michi-shell-16be4fafcd79`, then `michi-shell-1e9eff9d7964`), in a 390 x 844 browser with three test accounts (Alice, Bob, Carol) and simulated geolocation.
  - Retest, passed before the fixes: friend code and Copy code ("Copied your friend code."); request by code and "Waiting for a reply (1)"; Accept and Decline; share "1 hour" ("Sharing for 1 h"), the friend row "Live · battery 85% · updated just now", coordinates and a friend pin; Pause ("Paused… Resume sharing"); Freeze pin (pin hidden, no coordinates); Unfreeze; Resume; emergency contact mark; SOS override for the emergency contact ("SOS active · sharing position with you as an emergency contact", `friend-pin--sos`); End SOS; the five error texts (bad code, own code, unknown code, already friends, request sent); Remove; request again and accept again; offline queue ("Relay: offline · 1 message waiting to send"), sent when back online. Relay disk file `friends.json` had no latitude or longitude.
  - Fix 1 `client/src/useFriends.ts` + `MapScreen.tsx`: friend pings never sent the accuracy of the fix (no `acc` in the ping body, so the friend row showed no "±N m"). The ping body now carries `acc: myAccuracy` and the ping restarts when the accuracy changes. Checked: friend row "Live · battery 85% · updated just now (±12 m)".
  - Fix 2 `client/src/useFriends.ts`: after a queued action was sent, the warning "Cannot reach the relay…" stayed until the sheet was closed. A successful refresh now clears the warning when the outgoing queue is empty. Checked: row "Relay: reachable (… ms) · no messages waiting" and "Sharing for 1 h".
  - Fix 3 `client/src/screens/MapScreen.tsx`: "Until I arrive" stayed on when guidance ended by End, arrival, Escape, a refused location or a new destination (only Done stopped it). A new effect stops arrive shares when navigation starts while arrived and in every other way guidance ends. Checked: share mode `arrive` before, `off` at arrival before pressing Done, `off` after Done.
  - Fix 4 `client/src/screens/MapScreen.tsx`: a friend's SOS while they paused or froze their pin had no sign on the map. A map banner now says "<name> has an SOS active. Open Friends." and opens Friends; it goes when the SOS ends. Checked with Alice paused and Bob frozen: the banner and the SOS pin showed for Bob, and the banner went after End SOS.
  - Fix 5 `client/src/data/connectivity.ts` + `client/src/useFriends.ts`: queued friend messages were kept on sign-out and would be sent under the next account that signed in. New `dropOutbox(test)`; friend messages are dropped when the signed-in account changes or signs out. Checked: one queued friend share change went to 0 after Sign out; queued SOS uploads stay.
  - Signed-out check: Safety → "Friends and emergency contacts" shows "Sign in to add friends and share your live position." and Open Account opens the Account sheet.
  - Tests: `client/tests/friends.test.ts` adds the `dropOutbox` case; `node --test tests/friends.test.ts` 5 pass, 0 fail. `npm run build` OK, service worker `michi-shell-1e9eff9d7964`.
  - Not checked: real phones, a hosted relay, Web Push delivery, a relay restart during sharing, the iPhone app, and friends on the live GitHub Pages copy (it has no relay).
  - Docs: this entry and the README friends text are pushed to main with the one-off docs push.
- Pass 310, coarse-then-precise fix retest for bike, walk and public transport: a footway-only start no longer blocks a bike plan (27 Dec 2026, live `7fa2871`).
  - Request from the user: "make a bike, walk and public transport plan on a coarse location fix, then send a precise fix, and check that the plan updates. Fix any problem you find." Ran on the local relay serving the built client (`client/dist`, 390 x 844), one new browser context per activity, geolocation stub: coarse fix (-37.8120, 144.9800, accuracy 1500 m), destination "Flinders Street Station Police Booth", then precise fix (-37.8183, 144.9671, accuracy 12 m).
  - Retest before the fix: Walk replanned 2.0 km about 24 min → 60 m about 1 min; public transport replanned about 17–18 min with a tram → about 1 min with "Walking is quicker…" and "40 m from you". Mountain bike showed "No route on this map … No mountain bike route to Flinders Street Station Police Booth on the saved map. The saved trails and roads do not reach it without a motorway." on the coarse fix (it replanned to 60 m after the precise fix). Road bike failed the same way.
  - Cause: `routeNodesFast` in `client/src/data/fastgraph.ts` took the nearest nodes to a start or goal without checking that the activity can use their ways. At -37.8120, 144.9800 all 12 nearest nodes (11–163 m) sit on footways and rough paths marked no-bike (flags 80 and 88), so every mountain bike or road bike start was a dead end; the nearest usable road was about 200 m away. The same can happen to a destination inside a park, mall or station forecourt.
  - Fix `client/src/data/fastgraph.ts`: `buildFastGraph` now stores `inMask` (per node, the profiles that can arrive along an allowed way); `nearestNodesFast` takes an optional `accept` test; `routeNodesFast` accepts only nodes with an allowed way out for a start and an allowed way in for a goal, and looks past the footway cluster to the nearest usable nodes. Walkers are unchanged.
  - Live retest after the fix (service worker `michi-shell-f04377682ab3`): mountain bike 1.6 km about 6 min → 80 m about 1 min ("40 m from you"); road bike 1.6 km about 4 min → 80 m about 1 min; walk 2.0 km about 24 min → 60 m about 1 min; public transport about 18 min, arrive 00:16 → about 1 min, arrive 00:00, "Walking is quicker…". All four plans updated from the precise fix.
  - Tests: `client/tests/trails.test.ts` adds two cases (a ride starts on the nearest road when the start is in a footway-only cluster; a ride ends at the goal when the goal is in a footway-only cluster, and a walker still uses the footway as a goal); `node --test tests/trails.test.ts` 10 pass, 0 fail. `npm run build` OK, service worker `michi-shell-f04377682ab3`.
  - Not checked: replanning with stops in order or a chosen "Leave at" time, real phones, the iPhone app.
  - Docs: this entry and the README route text are pushed to main with the one-off docs push.
- Pass 311, drive plan with a car in the garage on the live app: a planned fuel stop now shows during live guidance (27 Dec 2026, live `6db7520`).
  - Request from the user: "Retest the drive plan with a car in the garage on the live app: add a car, plan a long drive, accept the fuel stop plan, and check the fuel stops show in the sheet, on the map and in guidance. Fix any problem you find." Ran on the live GitHub Pages copy (`michi-shell-f04377682ab3`, 390 x 844), a new browser context per check, simulated location at Flinders Street.
  - Add a car: drive sheet → Add your car → searched "Nissan Patrol" → 2021 Nissan Patrol Premium 95, 14.4 L/100 km, tank 80 L entered → added to the garage and active; the sheet showed "Range on a full tank 556 km".
  - Long drive: Melbourne → Mildura (543 km) with the Patrol gave "One full tank covers this drive, arriving with about 1.9 L. That is below your 12.0 L reserve (15% of the tank). Fill up before you leave." and no stop plan, so the drive was made longer with one ordered stop: destination Mildura, add stop 1 Warrnambool → 779 km, about 8 h 8 min, 112.1 L of 95 or 98 petrol. The popup "One tank is not enough" appeared and said Koro Maps found a station and plans one fill-up there → "Plan the stops".
  - After accepting: the sheet showed "One tank is not enough, so the plan adds 1 fuel stop on the way", the list "1 Bentleys Fuel Service, 170 Scott Street, Warracknabeal, 3393, Premium 95 212.9 c/L · 532 km along · 695 m off route, Put in 47.4 L for $100.99", "Hours not tagged for: Bentleys Fuel Service. These stops count as open." and "Fuel bought on the way: $100.99. The car starts on a full tank." The map showed the amber stop marker "1" at Warracknabeal.
  - Problem found: during live guidance the marker stayed in the map layer but nothing in the guidance banner or bar named the planned fuel stop, gave its distance or said when to turn off, and the sheet is closed while guidance runs.
  - Fix `client/src/data/fuel.ts`: new `nextFuelStopAhead(stops, alongM)` returns the first planned stop still ahead of the car's route distance, its stop number and metres to go (null when no stop is left).
  - Fix `client/src/screens/MapScreen.tsx` + `client/src/styles/app.css`: during guidance, when the stop plan was accepted, the guidance bar shows "Fuel stop 1: Bentleys Fuel Service · in 532 km" (or "· at the turn-off" within 20 m); from 2 km before the turn-off the banner also shows an amber-bordered row "Fuel stop 1: Bentleys Fuel Service · in 950 m · 695 m off the route". A passed stop is skipped, and the line goes when no stop is left.
  - A first build of the change crashed guidance to a blank screen (the new line read `fuelPlan` before it was defined); the value is now computed after `fuelPlan`, and the retest showed no page errors.
  - Retest on the built client (local relay, `michi-shell-3c6fc764af92`): after Start the bar showed "779 km · about 8 h 8 min", "Following your position" and "Fuel stop 1: Bentleys Fuel Service · in 532 km", and the banner showed only the turn; with the car at the station the banner showed "Fuel stop 1: Bentleys Fuel Service · at the turn-off · 690 m off the route", the bar showed "at the turn-off", and the stop marker "1" was at (200, 425) next to the car. Screenshots `shots228/fuel-nav-start.png` and `shots228/fuel-nav-near.png` viewed.
  - Tests: `client/tests/fuel.test.ts` adds a `nextFuelStopAhead` case; `node --test tests/fuel.test.ts` 21 pass, 0 fail. `npm run build` OK, service worker `michi-shell-3c6fc764af92`.
  - Not checked: passing the stop in the browser (only the unit test covers it; the browser retest used one simulated fix at the station), a reroute after a long time off route with a stop plan, voice prompts for the fuel stop (none added), real phones, the iPhone app.
  - Docs: this entry and the README guidance text are pushed to main with the one-off docs push.
- Pass 312, offline copy retest on the live app, and a phone layout fix for the Data pill (27 Dec 2026, live `5f2769f`).
  - Request from the user: "Retest the offline copy on the live app: let it finish saving, cut the network in the browser, reopen the app and check the map, search and a short route still work. Fix any problem you find." Ran on the live GitHub Pages copy (`michi-shell-3c6fc764af92`, a new browser context per run, 390 x 844, simulated location at Ballarat; the network was cut in the browser with `context.setOffline(true)`).
  - Saved copy: on first load the worker installed and saved cache `michi-shell-3c6fc764af92` in about 3.5 s: 39 keys (38 files plus the saved-copy manifest), 83.5 MB. The Data panel read "Saved copy 38 files, 83.5 MB", "Fuel prices are from today", "Timetable is valid to 28 Mar 2027", "Checked just now. You have the latest saved data."
  - Offline reopen (new tab with the network cut, and a reload): the page came from the worker, title "Koro Maps", map canvas 390 x 844, blue dot at the simulated position, map names (Traralgon, Cape Nelson State Park), notice "Offline — Using the map saved on this device. Drives, rides, walks, the saved timetable and speed limits work. Group drives need the internet." The only failed request was the app's own connectivity probe `favicon.svg?probe=…` (expected while offline); the 404s while online were the relay endpoints on Pages.
  - Search offline: "Melbourne" gave Melbourne City (102 km), Melbourne Suburb (102 km) and The University of Melbourne, Creswick Campus (16.1 km); tapping the first gave "115 km, about 1 h 10 min, Uses 102 km of freeway" with the sheet note "Offline. It uses the map, trails, saved timetable, fuel prices and speed limits on this device. Group drives need the internet." and the Start button. "Stockland Wendouree" gave one result (3.8 km) and the plan "4.9 km, about 5 min, No freeways on this route". The map, POI, highway and fuel files were served from the worker while offline.
  - Problem found: on a phone in portrait the header (chips, saved-places hint and Offline notice) runs down to mid-height and sits above the fixed mid-left "Data" pill. Offline at 390 x 844 the notice (x 16..250, y 312..472) covered the pill (x 16..88, y 400..444): the pill was hidden under it and a tap at its centre went to the notice (`elementFromPoint`), so the Data panel could not be opened offline. At 360 x 740 the notice (y 330..509) covered the pill (y 348..392) too. Online the header ends at y 302 and the pill is clear.
  - Fix `client/src/styles/freshness.css`: in the phone portrait rule (`max-width: 600px` and `min-height: 481px`), `.screen:has(header.top > .notice) .data-status { display: none; }`. While a header notice shows (offline, location off, loading) the pill steps aside, like it does during live guidance, and comes back when the notice goes. On wider screens and in landscape the pill sits clear of the notice (bottom left) and stays.
  - Local retest on the new build (`michi-shell-4b0124d8ed76`, relay at port 3000): online 390 x 844 the pill was [16,400,72,44] and opened the Data panel; offline the pill was `display: none` and the point under the notice was the map canvas; offline "Stockland Wendouree" gave "4.9 km, about 5 min" with Start; offline landscape 844 x 390 the pill was [16,270,72,44], visible and tappable below the notice [16,136,700,84]. Screenshots `shots229/fix-offline-portrait.png`, `fix-offline-short.png` and `fix-offline-landscape.png` viewed. No page errors.
  - Not checked: real Android and iPhone phones, iPhone home-screen (standalone) mode, offline guidance started from the short route (Start was shown; offline guidance was covered in pass 118), cutting the network during the first save, and "Clear and save a new copy" on this build.
  - Docs: this entry is pushed to main with the one-off docs push.
- Pass 313, map tap behaviour while adding a stop, and a fix so the pin hint stays readable (27 Dec 2026, live `1a038e0`).
  - Request from the user: "Check the new map tap behaviour on the live app while adding a stop: a single click on open ground should drop a pin with \"Double-click to add this stop\" and start nothing, and a double click should add it as a stop. Fix it if either case is wrong." Ran on the live GitHub Pages copy (`michi-shell-4b0124d8ed76`, 390 x 844, simulated location at Ballarat; a fresh browser context per run, service workers blocked to skip the 83 MB precache).
  - Flow: planned Stockland Wendouree from the search (sheet "3.8 km from you", route "4.9 km, about 5 min"), pressed "Add stop" in the drive sheet (placeholder became "Add a stop", the sheet stayed open with its top at y 304, no results list), then clicked the map canvas.
  - Right on the old build: one click at (120, 104) dropped the pending pin at (120, 104) with the hint "Double-click to add this stop" and added nothing (stops 0, placeholder still "Add a stop", route unchanged). A double click at the same point added the stop: "STOPS IN ORDER (1) · 1 Kmart · 5.1 km about 6 min" and the placeholder went back to "Where to?". On a touch browser (hasTouch, coarse pointer) a single tap showed "Double-tap to add this stop" and added nothing; a double tap added the stop ("STOPS IN ORDER (1)").
  - Problems found (measured on the old build): the hint pill sits 52 px above the pin tip, centred on it, with no screen checks. Click at (120, 104): hint at x 38..202, y 31..52, but the header (search bar) ends at y 68, so the hint was completely hidden under it (screenshot `shots230/stop-single.png` showed the pin with no hint). Click at (60, 200): hint at x -22..142, 22 px cut off the left edge. Click at (350, 200): hint at x 268..432, 42 px cut off the right edge. The pin still appeared and the double click still worked.
  - Fix `client/src/data/mapPin.ts`: new `pendingHintPlacement(pin, { width, headerBottom })` returns the hint centre offset from the pin (`left`) and whether the hint goes below the pin (`below`). The pill is kept inside the screen edges (100 px half-width plus gap, or half the screen when narrower than 200 px) and moves below the pin tip when its top would fall under the header (pin y - 74 < header bottom + 4).
  - Fix `client/src/screens/MapScreen.tsx` + `client/src/styles/app.css`: the hint gets the computed `left` and the class `pending-pin__hint--below` (CSS `bottom: auto; top: 10px`); the same rule covers the normal "Double-click to go here" pin. Header bottom comes from the measured top controls (`topH`), so it follows the open sheet (68 px header) and the full map header with chips (302 px).
  - Tests: `client/tests/mapPin.test.ts` adds the placement case; `node --test tests/mapPin.test.ts` 5 pass, 0 fail. `npm run build` OK, service worker `michi-shell-dc69fbfa9b8c`.
  - Retest on the local relay with the new build (390 x 844, while adding a stop): click (120, 104) → hint at [38, 114, 202, 135] below the pin, clear of the header (68), text "Double-click to add this stop", stops 0, nothing started; click (60, 200) → hint [18, 127, 182, 148]; click (350, 200) → hint [208, 127, 372, 148]; double click (300, 260) → stop added ("STOPS IN ORDER (1)", "Central Highlands Regional Library Corp. Ballarat branch", 5.7 km), pin and hint gone, placeholder "Where to?". Screenshots `shots230/fix-near-top.png` and `shots230/fix-near-left.png` viewed: the hint pill is fully visible below the top pin and inside the left edge. No page errors.
  - Not checked: Android and iPhone real touch screens, other screen sizes and landscape, and a double click on open ground after a single click at a different spot on the same run beyond the runs above.
  - Docs: this entry is pushed to main with the one-off docs push.
- Pass 314, long drive with a stop in live guidance, and a fix so the drive sheet follows the car after a reached stop (27 Dec 2026, live `3f792bd`).
  - Request from the user: "Retest another part of the live map app that lane guidance did not touch, such as starting guidance on a long route with stops, and fix any problem you find." Ran on the live GitHub Pages copy (`michi-shell-dc69fbfa9b8c`, 390 x 844, simulated location at Ballarat; a fresh browser context, service workers blocked to skip the 83 MB precache; a speech stub recorded what guidance says).
  - Drive: Mildura from the search (404 km from you; route 442 km, about 4 h 38 min). Added stop 1 Warrnambool (151 km from you): sheet "STOPS IN ORDER (1) · 1 Warrnambool · 697 km · about 7 h 20 min · No freeways on this route"; map waypoint marker "1" at (162, 278); Start button above the sheet.
  - Start: banner "→ 360 m Turn right" plus "Road reports need a Koro Maps relay. This copy has no relay."; bar "697 km · about 7 h 20 min · Following your position · Keep screen on · Voice on · End"; speech "In 350 metres, turn right."
  - At the stop (simulated fix at Warrnambool city, -38.38262, 142.48142): bar "523 km · about 5 h 30 min"; speech "You have reached your stop, Warrnambool. In 350 metres, turn left."; the stop was dropped (waypoint marker count 0) and the banner showed the next turn "← 370 m Turn left". Screenshot `shots231/nav-at-stop.png` viewed.
  - At the destination (simulated fix at Mildura city, -34.19527, 142.15031): banner "● Arrived · You have arrived at your destination."; bar "Arrived · Trip complete · Done"; speech added "You have arrived at your destination." Screenshot `shots231/nav-arrived.png` viewed.
  - Problem found: after the stop was reached, pressing End opened the drive sheet for Mildura with "STOPS IN ORDER" empty (the stop was dropped) but the old route still read "697 km · about 7 h 20 min" - the route from Ballarat through Warrnambool, now behind the car. Guidance had said 523 km, so the sheet and guidance disagreed, and starting again from that sheet showed the same old plan.
  - Fix `client/src/screens/MapScreen.tsx`: a new `navStopReachedRef` flag is set when a stop is reached during guidance (cleared on start and stop). In `endNavigation` (End, Done, Escape), when the flag is set, the last fix exists and the car has not arrived, the drive is planned again from the last fix to the destination with the stops still to come (`recalcFrom`, guarded by the plan sequence number); the sheet then shows the new route from the car. Ending a drive where no stop was reached, and Done after arrival, keep the plan as before.
  - Retest on the local relay with the new build (`michi-shell-bb85966066a9`, 390 x 844): after End at Warrnambool the sheet read "STOPS IN ORDER" empty, "523 km · about 5 h 26 min", waypoint markers 0, Start shown (screenshot `shots231/fix-after-end-at-stop.png` viewed: the map route runs from Warrnambool north to Mildura, with the Mildura sheet). Starting again and simulating arrival at Mildura gave "Arrived", and Done returned the same 523 km sheet. No page errors. (On the restart the stub sent the Ballarat start point again as its first fix, so the bar first showed 430 km; that is the test stub, not the app.)
  - Not checked: two or more stops with the first one reached, ending guidance (End or Escape) at a point well past the stop, the replanned leg compared with the remaining leg of the old route, real phones, and the iPhone app.
  - Docs: this entry and the README guidance text are pushed to main with the one-off docs push.
- Pass 315, off-route before a stop in live guidance, and a fix so an off-route position never drops a stop (27 Dec 2026, live `d761d41`).
  - Request from the user: "On the live app, retest guidance with a stop where the car goes off route before the stop, and check that the new route still goes through the stop. Fix any problem you find." Ran on the live GitHub Pages copy (`michi-shell-bb85966066a9`, 390 x 844, simulated location at Ballarat; fresh browser context, service workers blocked, speech stub).
  - Drive: Mildura with stop 1 Warrnambool (697 km, about 7 h 20 min). Start OK (banner "360 m Turn right", bar "697 km · about 7 h 20 min", stop marker "1").
  - Off route before the stop (5 fixes at -37.75, 143.40, 15.5 km off the line): banner "15.5 km off your route · Return to your route · Keep my route"; notice "You are off the route. Finding a new way…"; after about 5 s the new route: banner "1.6 km Turn left · Keep my route · A new way was planned. Go back to your planned route."; bar "653 km · about 6 h 55 min"; stop marker "1" still on the map. With the fix set to Warrnambool: "You have reached your stop, Warrnambool. Make a U-turn.", bar "523 km · about 5 h 30 min". So the new route went through the stop (653 km = 130 km to Warrnambool + 523 km to Mildura).
  - Also OK on the old build: End while on the new route before the stop gave the sheet "STOPS IN ORDER (1) · 1 Warrnambool · 653 km · about 6 h 55 min"; two stops (Warrnambool, Ararat) with a detour kept both markers and spoke both stops in order; "Keep my route" after the detour went back to the planned route through the stop and the stop was still spoken.
  - Problem found on the old build: a second off-route leg before the stop (fixes at -37.60, 142.60, 26 km from the new route, near the road it uses after Warrnambool) made the app say "You have reached your stop, Warrnambool." on the first fix, drop the stop and plan a new route of 438 km straight to Mildura with no stop. Cause (checked with the real routes in node: the off-route point projects onto the new route 223 km along, past the stop at 129 km): the stop-reached check ran on the first three off-route fixes (a fix counts as off route only after 4 in a row) using the projection of the off-route position onto the route.
  - Fix: new `reachedStops(stops, session, snap)` in `client/src/data/navigation.ts` - a stop counts as reached only when `snap.offRouteM <= OFF_ROUTE_M` (the car is on the route) and the route is at or past the stop; `handleNavPosition` in `client/src/screens/MapScreen.tsx` uses it. Off-route fixes are handled by the reroute, which keeps the stop in its plan.
  - Test: new test in `client/tests/navigation.test.ts` ("a stop is reached only from a fix on the route, not from an off-route fix that projects past it"); navigation tests 31 pass, 0 fail. Build `michi-shell-09da9812f39f`.
  - Retest with the fix (local relay, then live `michi-shell-09da9812f39f`, 390 x 844): after the first detour (653 km, marker "1"), the second off-route fixes gave bar "643 km · about 6 h 46 min" (120 km back to Warrnambool + 523 km to Mildura), marker "1" stayed and no "reached" was spoken; at Warrnambool "You have reached your stop, Warrnambool. Make a U-turn." and bar "523 km · about 5 h 30 min"; End: sheet "STOPS IN ORDER" empty, "523 km · about 5 h 26 min", Start. No page errors. Screenshots `shots232/live-fix-r2.png` and `live-fix-after-end.png` viewed.
  - Not checked: real GPS drift, three or more stops, the "Find a new way" road-report reroute with stops, real phones and the iPhone app.
  - Docs: this entry and the README guidance text are pushed to main with the one-off docs push.
- Pass 316, drive sheet edits on the live app (remove a stop, change the start, reverse, guidance from a changed start with a stop), and a fix so the sheet shows my location after guidance ends at a stop when the start was a place (27 Dec 2026, live `aaa596c`).
  - Retest on the live GitHub Pages copy (`michi-shell-09da9812f39f`, 390 x 844, simulated location, speech stub recorded guidance; fresh context, service workers blocked).
  - Remove a stop: Mildura with stop Warrnambool (697 km, marker "1"). Tapping the stop row's X ("Remove stop Warrnambool") gave the sheet with no stops, "442 km · about 4 h 38 min" and no stop marker.
  - Change the start: "Change" opens "Search for a start point"; "Geelong" (first result "Geelong · Suburb") gave "START FROM Geelong", the header "Mildura · City, Victoria · 482 km from Geelong", stop 1 Warrnambool and "705 km · about 7 h 26 min" (Geelong to Warrnambool to Mildura), marker "1". "My location" in that row switched the start back to the device position ("709 km" from the simulated Geelong position).
  - "Start from this place instead" with Mildura: Mildura became the start, the "Where to?" search opened and the stop list cleared (as designed: "asks where to go from there").
  - Guidance with the changed start: started from the Geelong position: banner "4.2 km Bear right", bar "705 km · about 7 h 26 min". At Warrnambool: "You have reached your stop, Warrnambool. In 250 metres, bear right.", bar "523 km · about 5 h 31 min".
  - Problem found: after End at the stop, the sheet showed the route from Warrnambool (523 km) but the start row still said "Geelong" and the header "482 km from Geelong"; the map drew the route from Warrnambool while a Start pin sat at Geelong. Screenshot `shots233/after-end-geelong-start.png`.
  - Fix `client/src/screens/MapScreen.tsx` (`endNavigation`): the replan after a reached stop now drops a chosen start place (`setStartPlace(null)`), sets the destination distance from the last fix and records the car as the planned start. The sheet then reads "START FROM My location", "467 km from you", and the route runs from the car.
  - Retest (local relay, then live `michi-shell-7ff6e3e7c1e3`, 390 x 844, fixes sent to every location watch like a real GPS): Geelong start + stop Warrnambool 705 km; Start 705 km; at Warrnambool stop voice, bar "523 km · about 5 h 31 min"; End: sheet "Mildura · City, Victoria · 467 km from you", "START FROM My location", "STOPS IN ORDER" empty, "523 km · about 5 h 26 min", Start; Start again: banner "370 m Turn left", bar "523 km · about 5 h 26 min"; fix at Mildura: "Arrived". No page errors. Screenshot `shots233/live-fix-my-location-after-end.png` viewed.
  - Not checked: a stop still to come after the reached one with a changed start, the reverse trip driven in guidance, Android and iPhone touch screens, real phones and the iPhone app.
  - Docs: this entry and the README guidance text are pushed to main with the one-off docs push.
- Pass 317, first data for the rest of Australia at Victorian detail: road and town data for the Australian Capital Territory from a state-generic road script (27 Dec 2026).
  - Request from the user: "i was thinking of making the whole australian map wayy more detailed like the victorian map". This entry is the first step: map data for another state at the same detail as Victoria. The web app does not load the ACT files yet (next step).
  - `scripts/fetch-victoria-roads.py`: new `STATES` table (vic, act, nsw, qld, sa, wa, tas, nt) with each state's bounds, extract file name and output folder; `configure(state)` and `--state ID` (default vic, Victoria's outputs unchanged). Other states write `client/public/fixtures/au-<id>/<id>-highways.geojson(.gz)` and `<id>-towns.geojson`, read from the state's OpenStreetMap extract on openstreetmap.fr (Geofabrik as second URL).
  - ACT build (extract `australian_capital_territory-latest.osm.pbf`, 21.4 MB, run in the one-off workflow): 29,007 ways (7.3 MB raw, 857 KB gzip) and 128 places (Canberra, Belconnen, suburbs). Checked in node with the app's own `buildGraph` and `routeVia`: graph builds in 334 ms; Canberra to Belconnen by car is 16.4 km, about 14 minutes, 147 points.
  - Known next work (not done): Australia is about 30 times Victoria, so each state is a pack loaded on demand: app region switch (the `appUrl` seam in `client/src/data/base.ts`), coverage check (Victoria only today), an ACT elevation grid before an ACT basemap (`build-victoria-basemap.py` reads the terrain grid for the sea and marine parks), then addresses, places, labels, trails, 4WD, contours and transit per state. `scripts/build-region-pack.sh` (Docker, Valhalla + MapLibre + search) is the other route for phone packs.
  - Not checked: the ACT data in the live app (not wired), larger states (New South Wales extract 297 MB, Tasmania 56 MB), iPhone region packs.
  - Docs: this entry and the README data text are pushed to main with the one-off workflow.
- Pass 318, region switch in the web app: the ACT pack loads when the device is in the ACT, with Victoria unchanged (27 Dec 2026).
  - New `client/src/data/region.ts`: region table (vic, act) with each region's road coverage box, fixture folder and prefix, default start point and name (Melbourne CBD, Canberra), opening view, state label and "All …" button text; `regionFor(lng, lat)` (the smallest box wins, because the ACT sits inside Victoria's loose rectangle), `activeRegion` (saved choice in localStorage `koro-region`, default Victoria), `saveRegion`, `regionFile`.
  - `appUrl` in `client/src/data/base.ts` rewrites `/fixtures/victoria-…` to the active region's pack (`/fixtures/au-act/act-…`), so every fixture fetch in the app (roads, towns, labels, shops, addresses, trails, 4WD, elevation, contours, hillshade, transit, basemap) follows the region from one place.
  - `MapScreen`: the first position fix after load checks the region; a fix in another region with a pack saves it and reloads once. The coverage check, start fallback, "All …" button and the route messages use the active region. `useMap` (opening view), `DriveSheet`, `SearchResults` and `mapPin` labels use the region's names.
  - `client/scripts/build-sw.mjs`: `au-*` folders are left out of the saved offline copy (still 38 files); the worker caches a pack file when the browser fetches it.
  - Checked locally in the browser (relay, service worker blocked): in the ACT, 18 requests go to `fixtures/au-act/…` and none to Victoria; the button reads "All ACT"; search "Belconnen" shows "Suburb · Australian Capital Territory"; route from My location (Civic) to Belconnen is 8.9 km, about 9 min; no page errors. In Victoria (Bendigo): unchanged, 14 requests to `fixtures/victoria-…`, no ACT requests, "City · Victoria". Auto-switch: no saved region and a Canberra fix saves `act` and reloads once; saved `act` and a Melbourne fix saves `vic` and reloads once. Tests: region and mapPin 8 pass, 0 fail.
  - Not built yet for the ACT: basemap, detailed labels, addresses, shops, trails, 4WD, contours, hillshade, elevation, transit. The ACT map shows the Australia outline and the ACT main roads; town search and routes work there; it does not look like Victoria yet.
  - Not checked: Android and iPhone phones, the saved offline copy with an ACT pack, the live site at the time of writing (deployed after this entry).
  - Docs: this entry and the README region text are pushed to main with the one-off workflow.
- Pass 320, ACT detail: elevation, basemap, labels, shops, addresses, trails and 4WD for the ACT pack, built by the same scripts as Victoria with `--state act` (27 Dec 2026).
  - `scripts/build-victoria-elevation.py`: `STATES` table (vic, act), `configure(state)`, `--state ID`; the four files (elevation json and bin.gz, contours, hillshade) take the state's folder and prefix.
  - `scripts/build-victoria-basemap.py`: `STATES` table (bbox, fixture folder, prefix, default extract, work folder), `configure(state)`, `--state ID`; it reads the state's elevation grid and roads file, and the archive centre comes from the bbox.
  - `scripts/build-victoria-labels.py`: `STATES` (out, towns, shops, road files, default extract), `--state`, `--from-pbf`, `--out`; `--state act` leaves melbourne.geojson out.
  - `scripts/fetch-victoria-pois.py` and `scripts/fetch-victoria-addresses.py`: `STATES` table (name, extract, bounds, towns, out), `configure(state)`, `--state ID`; the bounds check and notes use the state.
  - `scripts/fetch-victoria-trails.py`: `--origin lng,lat` for the trailhead anchor (Canberra CBD for the ACT) and the heads file named after `--out`; `fetch-victoria-4wd.py` already took `--from-pbf` and `--out`.
  - ACT pack in `client/public/fixtures/au-act/` (built from the 21.4 MB `australian_capital_territory-latest.osm.pbf` in the one-off workflow): act-basemap.pmtiles 0.79 MB (zooms 0-12, 88 tiles), act-elevation.json and .bin.gz 0.26 MB, act-contours.json 0.27 MB, act-hillshade.png 1.1 MB, act-labels.json.gz 0.20 MB (23,173 rows), act-pois.json.gz 0.07 MB (4,420 places), act-addresses.bin.gz 0.13 MB (27,762 addresses), act-trails.json 1.71 MB, act-trail-heads.json 34 KB, act-4wd.json 0.23 MB. Local build times: elevation 10.5 s, basemap 30.2 s, shops 42 s, labels 19 s, addresses 15 s, trails 8.7 s, 4WD 11.6 s.
  - Checked locally in the browser (relay, region ACT, Canberra position): the map shows the ACT basemap (parks, rivers, urban areas), hillshade, main roads and labels (Canberra, Tharwa Bridge, Orroral Valley Space Tracking Station, Mount Coree, national parks); search "Kmart" lists the ACT stores (Belconnen 7.5 km, Hawker 8.8 km, Gungahlin 10.7 km, Wanniassa 12.8 km, Greenway 16.1 km); 11 ACT fixture files return 200, only act-transit.json is still absent; no page errors.
  - A first ACT labels run was wrong (it took the town, shop and road names from the Victoria files, so it held Melbourne and Geelong); the fixed script is the one above, and the labels file was rebuilt and checked (rows inside the ACT box, 1 city, 8 towns, 116 suburbs).
  - Still missing for the ACT: the public transport timetable (act-transit.json). Not checked: the ACT data on the live site (deploy after this entry), phones, the saved offline copy with an ACT pack, the trail, 4WD and contour layers drawn on the ACT map.
  - Docs: this entry and the README region text are pushed to main with the one-off workflow.
- Pass 322, Tasmania pack: the state tables in the data scripts now cover every state and territory, and the Tasmania pack is built and wired as a region (27 Dec 2026).
  - `STATES` in `build-victoria-elevation.py`, `build-victoria-basemap.py`, `build-victoria-labels.py`, `fetch-victoria-pois.py` and `fetch-victoria-addresses.py` now lists vic, act, nsw, qld, sa, wa, tas and nt (with sample elevations per state for the elevation script). All eight extracts on openstreetmap.fr answer 200: vic 274 MB, nsw 311 MB, qld 220 MB, sa 75 MB, wa 127 MB, tas 58 MB, nt 20 MB, act 21 MB.
  - `client/src/data/region.ts`: Tasmania region (box 143.7..148.6 / -43.75..-39.15, pack `/fixtures/au-tas/`, `tas-` files, default start Hobart, "All Tasmania"); tests in `client/tests/region.test.ts` (Hobart and King Island pick tas).
  - Tasmania pack in `client/public/fixtures/au-tas/` (from the 58.2 MB `tasmania-latest.osm.pbf`, built in the one-off workflow): tas-highways.geojson 8.5 MB (.gz 1.28 MB, 29,980 ways), tas-towns.geojson (290 places), tas-basemap.pmtiles 6.0 MB (1,731 tiles, zooms 0-12), tas-elevation 2.17 MB, tas-contours.json 1.48 MB, tas-hillshade.png 1.15 MB, tas-labels.json.gz 0.38 MB (34,594 rows: 4 cities, 56 towns, 139 suburbs, 91 villages), tas-pois.json.gz 0.19 MB, tas-addresses.bin.gz 0.47 MB (100,347 addresses), tas-trails.json 1.31 MB (850 named trails), tas-trail-heads.json 0.15 MB, tas-4wd.json 0.87 MB (17,841 ways, 452 gates). Local build times: roads 43 s, elevation 30 s, basemap 201 s, shops 76 s, labels 41 s, addresses 38 s, trails 12 s, 4WD 32 s.
  - Checked locally: elevation samples Hobart 20 m, Launceston 32 m, Mount Ossa 1534 m, Cradle Mountain 1158 m; basemap z10/z12 tiles decode with water, parks, urban, rivers and roads (Hobart, Launceston, Cradle Mountain); labels hold Hobart and Launceston and no Melbourne; region and mapPin tests 8 pass, 0 fail.
  - Live check after the deploy (Hobart position, fresh profile): the app switched to Tasmania by itself (2 page loads), showed "All Tasmania", and loaded every tas-* file with 200 and no page errors.
  - Two faults found in that live check and fixed in a follow-up workflow: (1) `elevation.ts` asked for `/fixtures/tas-elevation.bin.gz` (404) because the elevation header's `data` name already holds the region prefix; it now builds the URL from the active region's folder and prefix, so the elevation grid and climb/steepness data load in the ACT and Tasmania too. (2) the "No match" search hint in `SearchResults.tsx` always spoke of Melbourne and Victoria; `region.ts` now has a `searchHint` per region (ACT example 10 Lonsdale Street Braddon, Tasmania example 1 Salamanca Place Hobart). Region and mapPin tests 8 pass, 0 fail. Street names without a house number still are not searchable outside the Melbourne CBD (the same as Victoria outside the CBD).
  - Not checked: phones, the saved offline copy with a Tasmania pack; NSW, QLD, SA, WA and NT packs are not built (tables ready; NSW and QLD extracts are large, so their roads and basemap sizes are not measured yet). Public transport timetables exist for Victoria only.
  - Docs: this entry and the README region text are pushed to main with the one-off workflows.
- Pass 324, ACT public transport timetable (27 Dec 2026).
  - Source: Transport Canberra GTFS static feed (ACT Government, CC BY 4.0). The official download (`https://transport.api.act.gov.au/gtfs/data/gtfs/v2/google_transit.zip`) asks for a free API key from the ACT Government developer portal (401 without one); the Mobility Database copy is stale (April 2025, services ended 4 Jul 2025); Transitous republishes the current feed at `https://api.transitous.org/gtfs/au-act_Transport-Canberra.gtfs.zip` (last updated 5 Dec 2026, valid 31 Jul 2026 to 29 Jul 2027, 27.6 MB).
  - New `scripts/build-act-transit.py`: reads the flat GTFS zip (buses route_type 3, light rail route_type 0, school-only routes route_type 712 left out), keeps one weekday, Saturday and Sunday inside the window with the ACT public holidays list, and writes the same `michi-transit-1` format as `build-pt-fixture.py` to `client/public/fixtures/au-act/act-transit.json`: 71 routes (5 tram: R1 Gungahlin–City plus 4 event routes; 66 bus), 2,457 stops, 395 patterns, 312 KB, valid 20260731..20270729, days wd 20261229, sat 20270102, sun 20261227; 7,819 trips on the chosen days; 5.7 s.
  - Node check with the app's own planner (`client/src/data/transit.ts`, weekday 08:00): Civic to Belconnen route 4 bus 08:00 to 08:32; Gungahlin to Civic R1 light rail 08:00 to 08:36 (one ride, 729 m walk); Civic to Tuggeranong routes 5 then 4, 08:00 to 08:53; Belconnen to Gungahlin route 8, 08:00 to 08:31; Civic to Woden route 4, 08:00 to 08:40.
  - App changes for regions beyond Victoria: `region.ts` gains `transitCredit` and `faresNote`; `DriveSheet.tsx` shows the region's timetable credit and, outside Victoria, a fare note with a link to Transport Canberra fares instead of the myki ticket card; `MapScreen.tsx` runs the live PTV check only in Victoria, so ACT trips show the saved timetable with no live pill. Region and mapPin tests 8 pass, 0 fail; build ok (`michi-shell-4e67da872510`).
  - Not checked yet: the ACT timetable in the live browser (deploy and live check after this entry), phones, the offline copy, late-night trips after midnight, the service on ACT public holidays other than the Sunday table, school routes (left out on purpose).
  - Live check: ACT auto-switched (2 page loads), `act-transit.json` 200, "Belconnen" search showed Suburb 7.6 km, Town 9.9 km and Belconnen Bikeway 4.4 km; the Public transport plan showed the saved Sunday, 27 Dec 2026 timetable with no live feed, the credit "ACT Government / Transport Canberra, GTFS static feed (CC BY 4.0)" and no PTV or myki text; screenshot viewed.
  - Fault found live and fixed: the holiday note read "28 Dec 2026 is a Victorian public holiday" in the ACT. `fares.ts` gains `ACT_PUBLIC_HOLIDAYS` (same national days plus Anzac Day, Reconciliation Day 31 May 2027 and the King's Birthday 14 Jun 2027); `transit.ts` picks the holiday list and the note wording by region ("a public holiday in the Australian Capital Territory"). Node check: 28 Dec 2026 and 31 May 2027 use the Sunday table with the new note; 1 Jun 2027 is a weekday. Tests: region, mapPin and navigation 39 pass, 0 fail; build `michi-shell-a3dbe68a7707`.
- Pass 327, New South Wales pack and the border rule for the region pick (27 Dec 2026).
  - `client/src/data/region.ts`: new `nsw` region (box 140.95..153.7 / -37.6..-28.1, pack `/fixtures/au-nsw/`, `nsw-` files, default start Sydney, "All NSW", NSW search hint, no timetable credit). The Victoria rectangle reaches into southern NSW, so `regionFor` settles the overlap with the real border: `VIC_NSW_BORDER` (116 points) is the OpenStreetMap state boundary along the Murray River from 141°E (sampled from the NSW boundary ways) and the straight line from the river's headwaters at 148.02°E to Cape Howe at 149.98°E. The ACT and Tasmania boxes still win first.
  - Tests (`client/tests/region.test.ts`): Albury, Deniliquin, Wagga Wagga, Bombala, Sydney, Parramatta and Broken Hill pick nsw; Wodonga, Mildura, Echuca, Swan Hill and Melbourne pick vic; Adelaide and Brisbane pick no pack; `regionFile` covers nsw. Region, mapPin and navigation tests 39 pass, 0 fail; build `michi-shell-4a53955749ac`.
  - NSW pack built by the one-off workflow from the 311 MB `new_south_wales-latest.osm.pbf`; the local roads step gave 375,558 ways, 98.9 MB raw (under GitHub's 100 MB file limit), 12.9 MB gzip and 2,516 places in about 4 minutes.
  - Not checked: the NSW region in the live browser (after deploy), phones, the offline copy, NSW public transport (not built: the Transport for NSW open data feed needs an account), and the border within a few km of the line (Albury and Wodonga checked at town centres only).
- Pass 329, Northern Territory pack (27 Dec 2026).
  - `client/src/data/region.ts`: new `nt` region (box 128.95..138.1 / -26.1..-10.9, pack `/fixtures/au-nt/`, `nt-` files, default start Darwin, "All NT", NT search hint, no timetable credit). The NT box overlaps no other built region. Tests: Darwin, Alice Springs and Uluru pick nt; Adelaide, Brisbane and Cairns still pick no pack. Region, mapPin and navigation tests 39 pass, 0 fail; build `michi-shell-a0d57515d269`.
  - NT pack built by the one-off workflow from the 19.7 MB `northern_territory-latest.osm.pbf` (roads, towns, elevation, contours, hillshade, basemap, labels, shops, addresses, trails and 4WD tracks under `client/public/fixtures/au-nt/`).
  - Not checked: the NT region in the live browser (after deploy), phones, the offline copy; NT public transport is not built.
- Pass 330, South Australia pack (27 Dec 2026).
  - `client/src/data/region.ts`: new `sa` region (box 129..141.05 / -38.1..-25.9, pack `/fixtures/au-sa/`, `sa-` files, default start Adelaide, "All SA", SA search hint, no timetable credit). The SA box crosses the 141°E line (border with Victoria and NSW) and the 26°S line (border with the NT), so `regionFor` now counts Victoria and NSW only east of 141°E and puts the overlap with the NT north of 26°S in NT. Tests: Adelaide, Mount Gambier, Port Augusta, Coober Pedy, Renmark and Bordertown pick sa; 140.98,-37.5 sa and 141.02,-37.5 vic; 140.98,-33.5 sa and 141.02,-33.5 nsw; 130,-26.05 sa and 130,-25.95 nt; 141.02,-27.5 no pack (Queensland). Region, mapPin and navigation tests 39 pass, 0 fail; build `michi-shell-70fea66b4fcd`.
  - SA pack built by the one-off workflow from the 75.3 MB `south_australia-latest.osm.pbf` (roads, towns, elevation, contours, hillshade, basemap, labels, shops, addresses, trails and 4WD tracks under `client/public/fixtures/au-sa/`).
  - Not checked: the SA region in the live browser (after deploy), phones, the offline copy; SA public transport is not built.
- Pass 331, Queensland pack (27 Dec 2026).
  - `client/src/data/qldBorder.ts` (new): `QLD_NSW_BORDER`, the Queensland–New South Wales border from the 141°E corner to Point Danger (842 points, from the OpenStreetMap admin relations of both states, thinned to about 200 m; it runs along the 29°S line at first, then follows the Macintyre, Dumaresq and Severn rivers and the range to the coast), and `northOfQldBorder(lng, lat)`, a ray-crossing test that also works where the border bends back north (near 152°E).
  - `client/src/data/region.ts`: new `qld` region (box 138..154 / -29.2..-9.9, pack `/fixtures/au-qld/`, `qld-` files, default start Brisbane, "All QLD", QLD search hint, no timetable credit). `regionFor` now sends the overlap of the NSW and QLD boxes, and the strip of SA's box east of 141°E, to QLD when the point is north of the border; west of 138°E north of 26°S stays NT. Tests: Brisbane, Cairns, Gold Coast, Stanthorpe, Warwick, Killarney and Goondiwindi pick qld; Tweed Heads, Tenterfield, Lismore, Murwillumbah and Boggabilla pick nsw; 138.12,-19.92 qld and 137.98,-20 nt; 138.5,-25.5 qld, 137.98,-25.95 nt, 137.98,-26.05 sa; 141.02,-27.5 qld and 141.02,-29.1 nsw. Region, mapPin and navigation tests 39 pass, 0 fail; build `michi-shell-73c6bfcc8081`.
  - QLD pack built by the one-off workflow from the 219.8 MB `queensland-latest.osm.pbf` (roads, towns, elevation, contours, hillshade, basemap, labels, shops, addresses, trails and 4WD tracks under `client/public/fixtures/au-qld/`).
  - Not checked: the QLD region in the live browser (after deploy), phones, the offline copy; QLD public transport is not built.
- Pass 332, Western Australia pack (27 Dec 2026).
  - `client/src/data/region.ts`: new `wa` region (box 112.9..129.05 / -35.2..-13.6, pack `/fixtures/au-wa/`, `wa-` files, default start Perth, "All WA", WA search hint, no timetable credit). The WA–SA and WA–NT border is the 129°E line, so `regionFor` now returns `wa` west of 129°E inside the WA box and leaves SA and the NT east of it. Tests: Perth, Fremantle, Kalgoorlie, Broome, Albany and Eucla pick wa; 128.98,-20 wa and 129.02,-20 nt; 128.98,-31.5 wa and 129.02,-31.5 sa. Region, mapPin and navigation tests 39 pass, 0 fail; build `michi-shell-a514fe467da9`.
  - WA pack built by the one-off workflow from the 127.1 MB `western_australia-latest.osm.pbf` (roads, towns, elevation, contours, hillshade, basemap, labels, shops, addresses, trails and 4WD tracks under `client/public/fixtures/au-wa/`).
  - All eight states and territories now have a pack. Not checked: the WA region in the live browser (after deploy), phones, the offline copy; WA public transport is not built.
- Pass 334, Tasmania and Northern Territory timetables (27 Dec 2026).
  - New `scripts/build-state-transit.py`: builds a region's `michi-transit-1` fixture from official GTFS feeds (`--state tas|nt`); buses only (route_type 3), school-only and ferry routes left out, one weekday, Saturday and Sunday inside the common feed window, per-state public holiday list.
  - Tasmania: `client/public/fixtures/au-tas/tas-transit.json` — 473 bus routes, 3,340 stops, 864 patterns, 496 KB, valid 20261216..20270404, days wd 20261229, sat 20270102, sun 20261227; 2 ferry routes skipped. Credit: Public Transport Tasmania / Tasmanian Department of State Growth, GTFS feed (CC BY 4.0).
  - Northern Territory: `client/public/fixtures/au-nt/nt-transit.json` — the Darwin (47 routes) and Alice Springs (8 routes) bus feeds joined: 55 routes, 724 stops, 132 patterns, 76 KB, valid 20261027..20270124, same days. Credit: Northern Territory Government, Darwin and Alice Springs bus GTFS feeds (CC BY 4.0).
  - `fares.ts`: `TAS_PUBLIC_HOLIDAYS` (state-wide days only; regional show and cup days left out) and `NT_PUBLIC_HOLIDAYS` (territory-wide days; regional show days left out). `transit.ts`: `isTransitHoliday` uses the holiday list of the active region (Victoria by default, ACT, TAS, NT).
  - Local planner check with the new fixtures (weekday 29 Dec 2026, 09:00): Hobart Sandy Bay → Glenorchy route 501 09:24–09:51, arrive 09:56; Launceston CBD → Kings Meadows route 110; Darwin CBD → Casuarina route 10; Casuarina → Palmerston route 10 then route 8. Region, mapPin, navigation, fares and transit tests 79 pass, 0 fail; build `michi-shell-b1c880bcc456`.
  - Not checked: TAS and NT plans in the live browser (after deploy), phones, the offline copy. Still without a timetable: NSW, SA, QLD, WA.
- Pass 335, South Australia and Western Australia timetables (27 Dec 2026).
  - `scripts/build-state-transit.py`: now also takes `--state sa` (Adelaide Metro; modes 0 tram, 2 train, 3 bus and 701 regional town buses; 712 school buses and the 4 ferry left out) and `--state wa` (Transperth; modes 2 train and 3 bus; 4 ferry left out).
  - South Australia: `client/public/fixtures/au-sa/sa-transit.json` — 530 routes (516 bus: 361 city + 155 regional, 11 train, 3 tram), 7,866 stops, 1,046 patterns, 1,011 KB, valid 20261223..20270409, days wd 20261229, sat 20270102, sun 20261227; 164 routes skipped (163 school buses + 1 ferry). Credit: Adelaide Metro / Government of South Australia, GTFS feed (CC BY 4.0), via Transitous.
  - Western Australia: `client/public/fixtures/au-wa/wa-transit.json` — 423 routes (410 bus, 13 train: Transperth lines, Australind, AvonLink), 14,135 stops, 3,059 patterns, 2,075 KB, valid 20261221..20270321 (the feed publishes no feed_info), same days; 1 ferry skipped. Credit: Public Transport Authority of Western Australia / Transperth, GTFS feed (CC BY 4.0), via Transitous.
  - `fares.ts`: `SA_PUBLIC_HOLIDAYS` (WE ARE.SA / SafeWork SA) and `WA_PUBLIC_HOLIDAYS` (wa.gov.au). `transit.ts`: `isTransitHoliday` uses them for the sa and wa regions.
  - Local planner check (weekday 29 Dec 2026, 09:00): Adelaide Glenelg → CBD plans bus 263 then 721 (the tram is in the network with 248 weekday departures from Moseley Square; the bus plan arrived a minute or two earlier); Norwood → Adelaide CBD bus 106; Fremantle → Perth train 09:10–09:40; Scarborough → Perth CBD bus then train; Mount Gambier and Broome towns have no bus in these feeds, so the plan is walking only. Region, mapPin, navigation, fares and transit tests 79 pass, 0 fail; build `michi-shell-79b492de15e6`.
  - Not checked: SA and WA plans in the live browser (after deploy), phones, the offline copy. Still without a timetable: NSW and QLD.
- Pass 336, Queensland timetable (27 Dec 2026).
  - `scripts/build-state-transit.py`: now also takes `--state qld`. It downloads and joins 18 Translink feeds (South East Queensland plus 17 regional feeds: BOW, BUN, CNS, GLT, GYM, INN, KIL, MAG, MAL, MHB, MIF, MKY, NSI, RKY, TWB, WAR, WHT). Modes: 0 tram (Gold Coast G:link), 2 train (Queensland Rail), 3 bus; 4 ferries left out.
  - `client/public/fixtures/au-qld/qld-transit.json`: 2,055 routes (1,975 bus, 79 train, 1 tram G:link L1), 16,020 stops, 3,514 patterns, 2,290 KB, valid 20261227..20270225, days wd 20261229, sat 20270102, sun 20261227; 46,711 trips; 10 ferry routes skipped; 0 out-of-order trips; build takes 10.7 s. Credit: Translink / Queensland Department of Transport and Main Roads, GTFS feeds (CC BY 4.0), via Transitous.
  - `fares.ts`: `QLD_PUBLIC_HOLIDAYS` (qld.gov.au): 25-26 Dec 2026, 28 Dec 2026 (extra Boxing Day day), 1 Jan, 26 Jan, 26-27 Mar, 29 Mar, 26 Apr (Anzac Day moved), 3 May (Labour Day), 4 Oct 2027 (King's Birthday). Royal Queensland Show and regional show days left out. `transit.ts`: `isTransitHoliday` uses it for the qld region.
  - Local planner check (weekday 29 Dec 2026, 09:00): Brisbane CBD → Ipswich train NAIP 09:08–10:08; Brisbane CBD → Southport train BDVL to Helensvale then tram L1; Southport → Broadbeach tram L1 09:22–09:49; Toowoomba CBD → USQ bus 907; Rockhampton CBD → hospital bus 401; Cairns CBD → hospital is a walk (no ride needed at 1.7 km).
  - Not checked: the Queensland plan in the live browser (after deploy), phones, the offline copy. Still without a timetable: NSW.
- Pass 337, fare notes for the new regions, and the New South Wales check (27 Dec 2026).
  - New South Wales is not possible from the Transitous republished feed: `au-nsw_Transport-for-New-South-Wales-complete.gtfs.zip` (193 MB, 579 routes) holds only private buses (route types 700 and 712 school), rail-replacement buses (714) and 28 ferry routes. It has no trains, no metro, no light rail and no Sydney buses. The opal feeds (Sydney Trains, NSW TrainLink, metro, ferries, region buses) exist only as Transitous `spec: gtfs` sources that call api.transport.nsw.gov.au with an API key, and Transitous does not publish them as files. A NSW timetable needs a Transport for NSW open data API key; not built.
  - `region.ts` gains `faresNote` cards for TAS, NT, SA, WA and QLD (ACT already had one), shown in the public transport panel instead of the myki ticket card. Sources checked on 27 Dec 2026: Transport Services Tasmania ticketing page and Metro Tasmania (Metro buses free under the Tasmanian Government free travel initiative until 30 June 2027; Greencard or Transportme saves 20% with other operators), nt.gov.au fares page (Darwin, Palmerston, Alice Springs buses free until 24 Jan 2027; from 25 Jan 2027 cashless tap on and off, $1 adult fare, 3 hours), Adelaide Metro fares (metroCARD, Tap and Pay, Buy & Go, paper Singletrip/Daytrip, 2-hour fare), Transperth fares and ticket types (SmartRider, contactless, paper tickets; bus drivers take exact fare only), Translink go card and tickets-and-fares pages (go card or paper ticket in South East Queensland; regional buses set their own). No prices are shown except the NT $1 fare, which the NT Government page states.
  - `region.test.ts`: fare note is present for every region except Victoria and NSW. Tests 79 pass, 0 fail.
- Pass 339, the first-visit saved copy for other regions (27 Dec 2026).
  - Found in a live test: in Queensland (GPS in Brisbane), the first visit fetched the QLD pack files before the service worker took control (the worker needs about 8 s to save Victoria's 83.6 MB first), so an offline reload right after the first visit failed to load `qld-basemap.pmtiles` and `qld-elevation.bin.gz`; only files fetched after the worker took control were saved (qld-pois.json.gz, qld-transit.json). On a second online visit all files were saved (cache grew to 49 entries).
  - Fix: `regionPackFiles` in `offline.ts` picks the same-origin `/fixtures/au-…` files the page has loaded (from `performance.getEntriesByType('resource')`). `main.tsx` on `controllerchange` for a first visit (no earlier controller) re-requests each of them in the background; the now-controlling worker saves the answers. Victoria files are already in the saved copy, so Victoria does nothing.
  - Test added in `offline.test.ts` (dedupe, query strings dropped, other origins and non-pack files ignored). Tests offline, service-worker, region, mapPin, fares and transit pass; build `michi-shell-…` (see the deploy line).
- Pass 340, the worker's region files in the saved copy (27 Dec 2026).
  - Live check of pass 339's fix in Queensland (GPS in Brisbane, fresh profile): the worker took control at 10 s and the warm-up saved the pack files quickly (basemap, elevation, labels, towns, roads, 4WD, contours, hillshade, trail-heads inside the first 12 s). Offline reload then drew the map from the saved copy (basemap, elevation and shop files answered by the worker).
  - Remaining gap found: `qld-highways.geojson.gz`, `qld-trails.json` and the timetable are fetched by the routing Web Worker. A worker created before the service worker takes control is not controlled by it, and its requests are not in the page's resource timing list, so the warm-up missed them; offline, a driving route said "No route on this map. The map data could not load." and the offline public transport planner could not load the Queensland timetable.
  - Fix: `REGION_WORKER_FIXTURES` in `offline.ts` lists the three Victoria-prefixed paths (`victoria-highways.geojson.gz`, `victoria-trails.json`, `victoria-transit.json`); `main.tsx` adds them (through `appUrl`, so they point at the active region's pack) to the warm-up list when the region is not Victoria. Test added in `offline.test.ts`.
- Pass 341, "Clear and save a new copy" in the Data panel (27 Dec 2026).
  - Live test (fresh profile, live build `michi-shell-c3bb0dd23bbf`): the panel first showed "Saved copy: 38 files, 83.6 MB". After "Clear and save a new copy" it said "No saved copy on this device yet." and "Could not save a new copy. Check your connection and try again." within 4 s; the cache list was empty and an offline reload failed. `navigator.storage.estimate()` showed usage 83.6 MB of a 10 GB quota before the click and 133.9 MB after it: deleting the copy freed no space at once, and the new downloads failed with QuotaExceededError (`victoria-basemap.pmtiles`, `victoria-highways.geojson.gz`) while the old copy still counted.
  - `refreshSavedCopy` in `offline.ts` no longer clears the copy first. It downloads each file and replaces it in place in the build's own cache, one at a time; copies from older builds are removed only after the new copy is complete. If a download fails and there was no copy before, the partial copy is removed; an existing copy stays in place, so the device is never left without one.
  - `offline.test.ts`: updated two resave tests and added one for a failed refresh with an existing copy. Offline, service-worker, region, mapPin, fares and transit tests 63 pass, 0 fail. Build `michi-shell-96829fbda2a9`.
- Pass 342, order of the first-visit saved copy (28 Dec 2026).
  - Pass 340 showed the warm-up asks for the region files one at a time in the page's list order, where the 28 MB elevation file came before the routing worker's files; when that download was slow the timetable and roads were saved late or not at all before the person went offline.
  - `warmOrder` in `offline.ts`: the routing worker files (roads, trails, timetable) are asked for first, then the files the page loaded, each once. `main.tsx` uses it. Test added in `offline.test.ts`.
- Pass 344, the public transport planner in New South Wales (28 Dec 2026).
  - Live test (Sydney, fresh profile): the planner asked for `au-nsw/nsw-transit.json` (404) and then said "No public transport route — The map data could not load. Check your connection and try again." That blames the connection when the truth is that there is no New South Wales timetable.
  - `region.ts`: new `hasTimetable` flag (true for vic, act, tas, nt, sa, qld and wa; false for nsw). `MapScreen.tsx`: the public transport planner in a region without a timetable asks for no file and says "Koro Maps does not have a public transport timetable for New South Wales yet." `region.test.ts` checks the flag against the credit line and against the region id.
  - Also seen live: Darwin → Casuarina plan 53 min, saved Sunday 27 Dec 2026 timetable, holiday note for 28 Dec 2026, fare card "Free buses until 24 January 2027" with the NT Government fares link.
- Pass 345, New South Wales data panel and update check (28 Dec 2026).
  - Live test (Sydney, fresh profile): car plan to Bondi Beach worked (about 9 min, 6.3 km) and "Check for updates" finished in 3 s ("Fuel prices are from today… Checked just now. You have the latest saved data.").
  - Two faults seen: the data panel said "Timetable dates are not known yet. Open the timetable once, or check for updates…" in New South Wales, and the update check requested `au-nsw/nsw-transit.json` twice (404).
  - `freshness.ts`: a region without a timetable (`hasTimetable: false`) makes no timetable request and its row says "No public transport timetable for this region yet." New `hasTimetable` dependency on `Freshness` (defaults to the active region) and an optional flag on `timetableRundown`. `freshness.test.ts` checks the row and that only the fuel file is requested.
- Pass 346, "Clear and save a new copy" outside Victoria (28 Dec 2026).
  - Live test (Brisbane, fresh profile, worker allowed): the first visit saved the QLD pack beside the shell (49 entries, 116 MB in the cache), but the Data panel said "38 files, 83.6 MB". Pressing "Clear and save a new copy" then failed in 2 s with "Could not save a new copy. Check your connection and try again." (17 requests, then a failed store; the cache was left at 49 entries, 116 MB).
  - Cause: resave stored each new shell file over the old one in place, and the browser counts both copies while a file is replaced, so with the region pack in the same cache the device ran out of room; the region pack was also left out of the copy count and was not refreshed.
  - `offline.ts`: new `savedRegionFiles` (routing worker files first, then the pack files the page loaded; shell files skipped). `refreshSavedCopy` downloads the region pack with the shell, removes the old copy of each file before storing the new one, keeps `Content-Length` on the stored reply, and reports the full saved copy. `readSavedCopy` adds the region files cached beside the shell (looked up by name, never listed). `offline.test.ts`: three new tests.
- Pass 346, second live check of the saved copy outside Victoria (28 Dec 2026).
  - After the first patch went live, the panel read "49 files, 130.9 MB" in Brisbane, but "Clear and save a new copy" still failed in 2 s with "Could not save a new copy." Two more causes found:
  - The service worker answered the resave requests from the saved copy, so the "new copy" was the old bytes rewritten. Now a request with `X-Michi-Refresh` goes straight to the network in `sw-template.js`, and the page stores the answer.
  - The resave list took every file the page had loaded, including `qld-elevation.bin.gz` (28 MB, read in pieces and not in the copy), which pushed the device over its space. Now only region files the copy already holds are saved again, and the old copy of each file is removed before the new bytes are stored.
  - Tests: `service-worker.test.ts` checks the network refresh and the failed-refresh error.
- Pass 346, third live check of the saved copy (28 Dec 2026).
  - Live probe of the resave steps in Melbourne: `cache.delete` then `cache.put` failed with `QuotaExceededError` at `victoria-elevation.bin.gz`. The browser keeps the space of a deleted entry charged, so deleting the old copy first made the usage grow (84 MB → 134 MB in the cache limit of this test browser) and broke Victoria too, which used to work.
  - `offline.ts`: the new file is stored over the old copy in place again (no delete first). A full storage now says "Not enough free space to save a new copy. Free some space on this device and try again." instead of blaming the connection. Tests updated (88 pass).
- Pass 346, live check after the in-place resave went live (28 Dec 2026).
  - Melbourne: "Saved a new copy: 38 files, 83.6 MB." in 3 s, 38 files fetched with the refresh header. Hobart: 50 files, 8 s, 12 TAS pack files refreshed. Brisbane: 48 files, 5 s, 10 QLD pack files refreshed.
  - The size shown before a resave came from the network `Content-Length` headers, which for compressed files is smaller than the stored body (TAS 96.2 MB before, 98.2 MB after). `regionCopyInfo` now reads the stored body size, so the panel shows the same figure before and after.
- Pass 347, the saved-copy row while the first visit is still saving (28 Dec 2026).
  - Live test (Hobart, fresh profile, opened the Data panel 24 s after opening the app): the row said "19 files, 50.3 MB" because the service worker was still filling the cache; "Clear and save a new copy" then answered "The saved copy is not ready yet. Reload Koro Maps and try again."
  - Two faults: the panel counted the half-filled cache as if it were the copy, and it read the saved copy only once, so a later reopen kept the old number for the whole session.
  - `offline.ts`: `SavedCopyInfo.saving` (true while the worker is installing on a first visit); `savedCopyLabel` says "Saving the saved copy…". `DataStatus.tsx`: the saved copy is read again every time the panel opens, a saving copy is looked at again every 5 s while the panel is open, and the resave button is disabled while the copy is saving. `offline.test.ts`: two new checks (89 pass).
- Pass 348, moving into another state while the app stays open (28 Dec 2026).
  - Live test (profile opened in Melbourne, position then moved to Adelaide, app left open): `koro-region` stayed unset (Victoria), no `au-sa` file was requested, and searching "Glenelg" gave only Victorian places (Coolaroo 18.3 km, Taylors Hill 21.5 km, Hamilton 259 km). Only a reload picks up the new state, because the region was checked on the first position fix alone.
  - `region.ts`: new `otherRegionFor(lng, lat)` (region of a fix when it is not the active one). `MapScreen.tsx`: it runs on every position fix; when two fixes in a row fall in the same other region, a notice says "You are in South Australia — Koro Maps is showing Victoria. Switch the map to South Australia?" with a "Switch map" button that saves the region and reloads. Hidden while a sheet or live guidance is open, and one stray fix near a border does nothing. `region.test.ts`: new check.
- Pass 349, the update check in regions other than Victoria (28 Dec 2026).
  - Live test (Brisbane, fresh profile, worker allowed): "Check for updates" filled the timetable row ("Timetable is valid to 25 Feb 2027.") from `au-qld/qld-transit.json` (GET 200, HEAD 200, ETag saved) and said "You have the latest saved data."
  - Found by reading the code: the service worker's timetable refresh branch (a request with `X-Michi-Refresh`) matched only `fixtures/victoria-transit.json`. In every other region a newer timetable would go to the network but not be saved, so "A newer timetable is saved. Reload Koro Maps to use it." would be false and the app would keep offering it.
  - `sw-template.js`: `isTimetable(path)` matches Victoria's file and any `fixtures/au-<id>/<id>-transit.json`, so the refresh saves the new timetable in every region. `service-worker.test.ts`: new checks for the regional timetable refresh and the next read.
- Pass 350, the compass in live guidance and state names across a border (28 Dec 2026).
  - Live test (Melbourne, fresh profile): car plan to Fitzroy (about 4 min, 2.0 km), Start, then position fixes with heading 40° along the street grid. The map turned to heading-up (screenshot), the banner gave "60 m Bear right", then after off-route fixes "40 m Bear left / Keep my route / A new way was planned…", the bottom bar showed "32 km/h · Following your position". The compass button is hidden during guidance. After End the map returned to north (compass needle `rotate(0deg)`, no `map-compass--turned` class). No page errors.
  - Live test (Brisbane, fresh profile): public transport planner on, search "Tweed Heads" gave "Tweed Heads Suburb · Queensland 93.5 km" and a plan of about 3 h 22 min on the saved Sunday timetable. Tweed Heads is in New South Wales: the Queensland pack is cut by a rectangle that reaches over the border, and every town and trail result, map pin and plan showed the active region's state name.
  - `region.ts`: `placeStateLabel(lng, lat)` uses `regionFor` (which already holds the real QLD–NSW border polyline and the Murray border) and returns the state or territory of the point when it is another region, else the active region's name. `SearchResults.tsx`, `DriveSheet.tsx` and `mapPin.ts` (POI pins) use it. `region.test.ts`: new test for Tweed Heads, Albury, Wodonga, Adelaide and a point outside every pack. README updated.
- Pass 351, invite links (28 Dec 2026).
  - Live test (Melbourne, fresh profile): car plan to Fitzroy (about 4 min), "Invite friends to this drive" opened the sheet with the relay warning ("Can't reach the group relay… Retrying…") on the hosted copy, the invite link text, and "Copy link" → "Link copied" with the clipboard holding the same link. The notification form was replaced by "Sign in to your account to send a notification, or copy the link above."
  - A second fresh profile opened the link: drive plan for Fitzroy loaded (about 3 min, from My location) with "You were invited to this drive." No page errors.
  - Fault found: the link carries no region. A friend in Brisbane opening a Melbourne drive link had the app switch to Queensland on the first fix and the plan stopped with "No route to this finish: Koro Maps plans routes on roads in Queensland only." No way to see the drive.
  - `MapScreen.tsx`: when the destination is outside the active region's roads and lies in another region (`otherRegionFor`), a notice says "This drive is in Victoria / Koro Maps is showing Queensland. Switch the map to Victoria?" with the same "Switch map" button (saves the region and reloads; the `#drive=` hash stays so the drive reopens). The "You are in …" notice is hidden while this one shows. README updated.
  - Second live test of the notice (Brisbane profile opening the Melbourne link): the notice showed ("This drive is in Victoria / Koro Maps is showing Queensland. Switch the map to Victoria?"). After "Switch map" the reload sent the app back to Queensland: the first-fix check saw a Queensland fix and saved Queensland again, so the notice came back. A friend in Queensland could never reach the drive's map.
  - `MapScreen.tsx`: the first-fix region save is skipped when the page was opened from an invite link whose destination lies in the active region. The drive then opens on its own region's map, planned from the region's start point, for a friend in any state.
- Pass 361, the Data panel cut off in a wide, short window (28 Dec 2026).
  - Live test (Melbourne, fresh profile, service worker allowed): the Data pill opened "Saved data" ("Fuel prices are from today…", "Timetable is valid to 28 Mar 2027.", "Check for updates") and "Saved copy" ("38 files, 83.6 MB", "Clear and save a new copy"); the resave said "Saved a new copy: 38 files, 83.6 MB." in 2 s. "Check for updates" is unchanged (pass 349).
  - Fault found: the panel cap and scroll rule applied only to phone widths (600 px or less) and short screens (480 px or less). At 1366 x 768 the panel was 404 px tall below a pill at mid-height, its bottom was at 818 px, `overflow-y` was `visible`, the page does not scroll, and the "Clear and save a new copy" button was off-screen with no way to reach it. Same at 1280 x 800 (bottom 834) and 900 x 700 (bottom 784). A computer window or a tablet on its side lost the bottom of the panel, including "Install Koro Maps" when it shows.
  - `freshness.css`: the panel now caps its height to the space below the pill and scrolls inside at every size (`max-height: calc(50vh - 68px)`, `calc(50dvh - 68px)`, `overflow-y: auto`, `overscroll-behavior: contain` in the base rule). The phone rule keeps its 52 px cap; the short-screen rule that opens upward is unchanged.
- Pass 368, Escape in the Account sheet after a failed request (28 Dec 2026).
  - Live test (Melbourne, fresh profile, service worker blocked, hosted copy with no relay): the Account sheet opened with "Can't reach the account relay", the "Create account" / "Sign in" tabs, the Google and Facebook buttons disabled with their notes, "Public transport mode", "Auto / Light / Dark" and "Delete all data on this device". Empty submit said "Enter your name."; a 5-letter password said "The password needs at least 8 characters."; a valid form sent POST `/KoroMaps/app/api/auth/register` (405) and showed "Cannot reach the Koro Maps relay. Check the connection and try again." with the button back as "Create account". No page errors, no horizontal overflow.
  - Fault found: the submit button is disabled while the request runs, so keyboard focus fell to the page body. After the failure focus stayed on the body, and Escape did nothing because the sheet hears keys only inside it. Escape worked right after opening (focus on "Close account") but not after a failed submit until a control inside the sheet was clicked.
  - `AccountSheet.tsx`: the sheet remembers the control that last had focus (`onFocus` on the section). When a busy request ends and focus is on the body, focus goes back to that control, or to "Close account" when it is gone or still disabled. This covers create, sign in, reset, verify, rename, notifications and delete.
- Pass 370, keyboard focus after closing the search over an open drive plan (28 Dec 2026).
  - Live test (Melbourne, fresh profile, service worker blocked, hosted copy): "Fitzroy" planned 2.5 km, about 4 min, "No freeways on this route". "Add stop" changed the search box to "Add a stop" (search label "Search for a stop to add"). Geelong as stop 1 gave 149 km, about 1 h 43 min, "Uses 119 km of freeways", stop row "1 Geelong" and waypoint pin 1. Ballarat as stop 2 gave 270 km, about 3 h 4 min, rows "1 Geelong" and "2 Ballarat", pins 1 and 2. Picking Geelong again said "Geelong is already stop 1." and kept both stops and the route. Cancel closed the list, kept the stops and changed the box back to "Where to?". Removing stop 1 left Ballarat as stop 1, 224 km, about 2 h 23 min, pin 1 only; removing it gave 2.5 km, about 4 min, no pins and "Stops stay in the order you add them." No page errors.
  - Fault found: `clearSearch` blurs the search box, so keyboard focus fell to the page body after Cancel in the results list and after Escape in the search box (for example to leave "Add stop" or "Back to results"). The drive plan was still open, but Escape did nothing because the plan sheet hears keys only inside it. A second Escape left the plan open.
  - `MapScreen.tsx`: after `clearSearch`, when no dialog is open and focus is on the page body, focus goes back to the close button of an open "Drive plan" sheet. Escape then closes the plan as it does right after the plan opens.
- Pass 371, New South Wales timetable (28 Dec 2026).
  - `scripts/build-state-transit.py`: now also takes `--state nsw`. It reads the Transport for NSW "Timetables Complete GTFS" zip (public download on opendata.transport.nsw.gov.au, CC BY 4.0; the Transport API also serves the complete feed with the `NSW_Transport` key in an `Authorization: apikey ...` header). Modes: 2 train (Sydney Trains, Intercity, NSW TrainLink), 401 train (Sydney Metro M1), 900 tram (Sydney and Newcastle light rail), 106 and 204 coach (NSW TrainLink coaches), 700 bus (Sydney and regional buses); 4 ferries, 712 school buses, 714 trackwork buses and 205 temporary coaches are left out (8,810 routes skipped).
  - `client/public/fixtures/au-nsw/nsw-transit.json`: 1,366 routes (1,152 bus, 190 coach, 18 train, 6 tram), 39,875 stops, 10,063 patterns, 7,095 KB, valid 20261228..20270328, days wd 20261229, sat 20270102, sun 20270103; 79,601 trips; 0 out-of-order trips; build takes 20 s. Credit: Transport for NSW, GTFS timetables (CC BY 4.0).
  - `fares.ts`: `NSW_PUBLIC_HOLIDAYS` (nsw.gov.au): 25-26 Dec 2026, 28 Dec 2026 (extra Boxing Day day), 1 Jan, 26 Jan, 26-29 Mar 2027 (Easter), 25 Apr (Anzac Day) and 26 Apr (extra day), 14 Jun (King's Birthday), 4 Oct (Labour Day), 25-28 Dec 2027. The Bank Holiday (banks only) is left out. `transit.ts`: `isTransitHoliday` uses it for the nsw region.
  - `region.ts`: nsw now has `hasTimetable: true`, credit "Transport for NSW, GTFS timetables (CC BY 4.0)" and a fare note card (Opal card, contactless or single trip ticket; link transportnsw.info/tickets-fares). `region.test.ts`: checks updated (every region has a timetable and a fare note outside Victoria). README and freshness comments updated.
  - Local planner check (weekday 29 Dec 2026, 09:00): Town Hall -> Parramatta: Central Station 09:24 to Parramatta 09:48 on the Blue Mountains Line (53 min with the walks); Circular Quay -> Bondi Beach: bus 333 Circular Quay 09:05 to Bondi Beach 09:45; Central -> Randwick: tram L2 09:10 to 09:29; Chatswood -> Castle Hill: metro M1 09:03 to 09:25; Newcastle Interchange -> Newcastle Beach: tram NLR; Dubbo -> Sydney Central: coach 428 14:17 to 20:50; Wagga Wagga -> Albury: coach 621 20:42 to 21:38. The Sydney -> Parramatta plan is the same on Saturday 2 Jan and Sunday 3 Jan. Region, fares, transit, freshness, service-worker, offline and mapPin tests 91 pass, 0 fail; build `michi-shell-30795453b226`.
  - Live check (28 Dec 2026, hosted copy `michi-shell-30795453b226`, fresh Sydney profile, service worker blocked): the app picked New South Wales (`koro-region` nsw). "Parramatta" planned 46 min, arrive 15:35: walk 140 m to Central Station, Platform 4, train T1 14:56 to Parramatta Station, Platform 2 15:28 (9 stops, 32 min), walk 540 m. The sheet said "Leaves now at 14:49. Times are from the saved Sunday, 3 Jan 2027 timetable, not a live feed.", "28 Dec 2026 is a public holiday in New South Wales: this plan uses the Sunday timetable.", the fare card "Opal card, contactless or single trip ticket" with "Fares: Transport for NSW" and "Timetable: Transport for NSW, GTFS timetables (CC BY 4.0)." "Bondi Beach" from Town Hall planned 38 min: train T4 to Bondi Junction, then bus 387. Data panel after "Check for updates": "Timetable is valid to 28 Mar 2027.", "Checked just now.", "You have the latest saved data."; `nsw-transit.json` GET 200 and HEAD 200; no page errors.
  - Not checked: phones, the offline copy (saved copy), and the monthly refresh (NSW is not in `pages.yml`; like the other states the fixture is rebuilt by a one-off run).
- Pass 372, New South Wales timetable edge cases in the live app (28 Dec 2026).
  - Live test (hosted copy `michi-shell-30795453b226`, fresh Sydney profile at Central Station, service worker blocked). Public transport on, "Parramatta" on the holiday: about 1 h 10 min, Sunday timetable. Departure Tue 26 Jan 2027 (Australia Day) 09:00: "26 Jan 2027 is a public holiday in New South Wales: this plan uses the Sunday timetable." and 1 h 9 min via train T2 to Merrylands then bus 802. Departure Thu 1 Apr 2027 09:00 (outside the window): "The saved timetable covers 28 Dec 2026 to 28 Mar 2027. This date is outside that window, so check times before you travel." with the weekday table plan (BMT train 09:24 to 09:48, 55 min). Tue 29 Dec 2026 09:00: weekday table, BMT train Central Station, Platform 7 09:24 to Parramatta Station, Platform 2 09:48, 55 min. "Arrive by": seeded target 16:35 on the holiday; Tue 29 Dec 2026 18:00 gave "Arrives by 18:00 on Tue 29 Dec 2026. Leaves at 17:22." and a 17:24 BMT train that arrives 17:55. No page errors.
  - Live test (fresh Dubbo profile): "Sydney" at 15:02 said "No public transport route to Sydney at this time on the saved timetable. ... 28 Dec 2026 is a public holiday in New South Wales: this plan uses the Sunday timetable. No service is left today. Tomorrow (Tue 29 Dec 2026) the first trip leaves Dubbo Station, Coach Bay 1 at 06:10 and arrives at 14:19." Tue 29 Dec 2026 08:00 planned about 12 h 40 min, arrive 20:40: walk 2.6 km to Dubbo Base Hospital, bus 556 08:58 to Wellington Station 09:44, coach 428 14:17 to Central Station, Platform 3 20:17 (14 stops, 360 min, 319 km), walk 1.8 km; fare card and timetable credit shown. No page errors.
  - No fault found; no code changed.
- Pass 373, start place, address search and leaving the public transport planner in New South Wales (28 Dec 2026).
  - Live test (hosted copy `michi-shell-30795453b226`, fresh Sydney profile at Central Station, service worker blocked): public transport on, "Parramatta" planned 1 h 1 min. "Change" put the search box on "Search for a start point" (focused) and the results list showed the notice "Pick where this route starts." with a "Use my location" button; picking "Bondi Junction" planned about 1 h 25 min (train T4 to Town Hall, then bus 52 to Smith St After Phillip St), and the header said "24.5 km from Bondi Junction" with the start row "Bondi Junction", "My location" and "Change". "My location" put the start back (20.4 km from you, about 52 min). "Change" then Escape cancelled the pick, focus went back to "Close drive plan", and the plan stayed as it was. "Start from this place instead" made Parramatta the start and opened "Where to?" with focus in the search box; "Sydney" planned 1 h 1 min (bus 601, then 610X to QVB, York St, Stand E). "Turn off" brought back the activity row (Car, Mountain bike, Road bike, Walk, Public transport) and replanned the same trip by car: 23.6 km, about 19 min, "Uses 19.9 km of freeway", elevation (climb 203 m, descent 152 m, steepest 15.1%) and speed limit rows; the "Public transport" chip had `aria-pressed="false"`. No page errors.
  - Live test (address search): "264 George Street Sydney" gave "264 George Street, Address · Sydney 2000" and "264-278 George Street" (2.0 km) and planned 2.3 km, about 3 min by car. "265 George Street Sydney" gave "Nothing called "265 George Street Sydney" in this map"; the NSW address index holds George Street houses 264, 264-278, 275, 280 and 283, but no 265. No page errors.
  - No fault found; no code changed.
- Pass 374, region switch by location in the live app (28 Dec 2026).
  - Live test (hosted copy `michi-shell-30795453b226`, fresh Sydney profile at Central Station, service worker blocked): the app picked New South Wales (`koro-region` nsw) and "Parramatta" gave "Parramatta Town · New South Wales 20.0 km" plus NSW places. Then the simulated position moved to Flinders Street Station, Melbourne, and the page reloaded in the same tab: the app saved Victoria (`koro-region` vic), reloaded into the Victoria map, and "Flinders Street" gave Melbourne places (Torrens University Flinders Street Campus 570 m, Flinders Street Station Pharmacy 670 m); the picked one planned 770 m, about 1 min by car. With the position at Flinders Street Station, "St Kilda" planned about 35 min by public transport: "Leaves now at 15:32. Times are from the saved Sunday, 27 Dec 2026 timetable, not a live feed." (28 Dec 2026 is a public holiday in Victoria, so the Sunday table applies), walk 110 m to Flinders Street Station/Swanston St #13, tram 5 towards Burke Rd/Wattletree Rd #52 15:34 to St Kilda Junction/St Kilda Rd #30 (12 stops, 19 min, 4.3 km), walk 1.1 km. No fare card in Victoria (`faresNote` is null there). No page errors.
  - Live test (Victoria to New South Wales): fresh profile with the saved region Victoria at Flinders Street Station; the simulated position moved to Sydney and the page reloaded: the app saved New South Wales (`koro-region` nsw), reloaded into the NSW map, and "Parramatta" gave NSW results again. No page errors.
  - Not checked: the "This drive is in ..." and "You are in ..." switch notices (they need a destination or invite from another region), phones, the offline copy.
  - No fault found; no code changed.
- Pass 375, New South Wales map layers and a Blue Mountains drive in the live app (28 Dec 2026).
  - Live test (hosted copy `michi-shell-30795453b226`, fresh Sydney profile at Central Station, service worker blocked): "Katoomba" gave "Katoomba Town · New South Wales 84.7 km" plus nearby NSW places; picking the town planned 102 km, about 1 h 13 min, "Uses 57.4 km of freeway. Time is worked out from road speed limits. No live traffic." Elevation rows: "Climb 1527 m", "Descent 587 m", "Steepest 14.7%", "High point 1013 m", "15 m climbed per km." Speed limits: 40, 60, 70, 80, 90, 100, 110 km/h. The Scenic / back roads and Prefer main roads switches showed, and the car section said "No car in your garage yet." All 12 NSW pack files answered 200 (towns, labels, trail-heads, contours, elevation.json and elevation.bin.gz, hillshade, 4wd, basemap, highways.gz, pois, trails). No page errors.
  - Live test (Map layers sheet): the three switches (4WD tracks and grades, Contour lines, Terrain shading) started on (the browser had a desktop pointer, so the "phones start off" default did not apply), turned off with no status or error note, and stayed off after closing and reopening the sheet (`michi-layers-v1`). The sheet showed the track grade legend (Grade 1 to Grade 5, Unrated track, 4WD only dashed overlay). No page errors.
  - Not checked: 4WD track warnings on a route (the Katoomba drive used no tracks), the layer drawing on screen (no visual check), phones, the offline copy.
  - No fault found; no code changed.
- Pass 376, the fuel plan outside Victoria: a NSW drive with a small tank claimed no station was near the route (28 Dec 2026).
  - Fault found (hosted copy `michi-shell-30795453b226`, fresh Sydney profile at Central Station, service worker blocked): added a car in Garage (2024 Toyota PRADO, 20 L tank, name Small) and planned "Dubbo City" (399 km, about 4 h 40 min). The sheet said "No station selling diesel or premium diesel is near this route, so Koro Maps cannot plan a fuel stop.", "Point of no return: No station selling diesel or premium diesel with a published price for 400 km between the start and the finish... Fill up before you leave; the next one is the finish at 400 km." and "Fuel prices: © State of Victoria accessed via the Victorian Government Service Victoria Platform." The NSW drive has stations; the app only has Victorian prices, so these lines were not true.
  - Fix: `region.ts` gains `hasFuelPrices` (true for Victoria, false for the other seven regions); `fuel.ts` `planFuel` takes an optional `noPriceList` note: with it the station list is left out (no cheapest, no gaps, no point of no return) and a drive that needs a stop returns that note as the failure. `MapScreen.tsx` passes the note outside Victoria ("Fuel prices in Koro Maps cover Victoria only, so fuel stops cannot be planned for drives in <state>.") and replaces the Victorian price note with "Fuel prices in Koro Maps cover Victoria only, so this drive shows fuel use with no prices or fuel stops." (left out when the one-tank warning already gives the reason). `region.test.ts` checks `hasFuelPrices` only for Victoria; `fuel.test.ts` adds a no-price-list test (range, fuel use and arrival fuel still worked out; no stops, gaps or return point). README updated. Tests 91 + fuel 22 pass; builds `michi-shell-a8070d971891` and `michi-shell-1637588caa78`.
  - Live check after the fix (`michi-shell-1637588caa78`, fresh Sydney profile): "Dubbo City" with the 20 L car: popup "One tank is not enough ... Fuel prices in Koro Maps cover Victoria only, so fuel stops cannot be planned for drives in New South Wales." with only Close; the sheet showed "One tank is not enough | This drive uses 30.3 L of diesel or premium diesel; the tank holds 20 L. | Fuel prices in Koro Maps cover Victoria only, so fuel stops cannot be planned for drives in New South Wales." once, with no "No station ... near this route", no "Point of no return" and no State of Victoria note. "Parramatta" (20 km): "One full tank covers this drive, arriving with about 18.2 L." and the caption "Fuel prices in Koro Maps cover Victoria only, so this drive shows fuel use with no prices or fuel stops." No page errors.
  - Live check in Victoria (`michi-shell-a8070d971891`, fresh Melbourne profile): after the same car, "Mildura City" (542 km) showed the popup "Koro Maps found 2 stations selling diesel or premium diesel along the way, each within reach on the fuel left...", "Show the fuel stop plan", "Cheapest diesel or premium diesel on this route: 227.5 c/L at Mogas Charlton OPT. The fuel this drive uses would cost about $93.76 at that price." and "Fuel prices: © State of Victoria ...". No page errors.
  - Not checked: the other six regions beyond the shared code path (ACT, Tasmania, NT, SA, QLD and WA use the same flag), the fuel stop plan drawn on the map, phones, the offline copy.
- Pass 377, the Data panel fuel row outside Victoria (28 Dec 2026).
  - Fault found (hosted copy `michi-shell-1637588caa78`, fresh Sydney profile at Central Station, service worker blocked): the Data panel said "Fuel price date is not known." before any check and "Fuel prices are 1 day old. Prices are a snapshot, about a day behind the pump." after "Check for updates". In New South Wales the app has no fuel prices (they cover Victoria only), so the panel and the pill treated the Victorian price list as saved data for NSW.
  - Fix: `freshness.ts` gains `hasFuelPrices` (default `activeRegion.hasFuelPrices`); `fuelRundown(meta, now, false)` returns level fresh with "Fuel prices cover Victoria only." and "Drives here show fuel use without prices or fuel stops."; a check outside Victoria makes no fuel request and does not report newer fuel prices. `freshness.test.ts` adds a no-fuel-list test (summary, detail, level, no fuel request, check up to date). README updated. Tests 92 pass; build `michi-shell-2ef8e45c5560`.
  - Live check after the fix (`michi-shell-2ef8e45c5560`, fresh Sydney profile): Data panel before any check showed "Fuel prices cover Victoria only. Drives here show fuel use without prices or fuel stops." and "Timetable dates are not known yet."; after "Check for updates": the same fuel row, "Timetable is valid to 28 Mar 2027.", "Checked just now.", "You have the latest saved data."; the stored freshness record kept `fuel: null`; pill "Saved data is current. Open saved data details." No page errors.
  - Live check in Victoria (`michi-shell-2ef8e45c5560`, fresh Melbourne profile): after "Check for updates" the panel still showed "Fuel prices are 1 day old. Prices are a snapshot, about a day behind the pump." and "Timetable is valid to 28 Mar 2027."; pill "Saved data is current." No page errors.
  - Not checked: the other six regions beyond the shared flag, an offline check, phones.
- Pass 378, Lucky Dip in New South Wales (28 Dec 2026).
  - Live test (hosted copy `michi-shell-2ef8e45c5560`, fresh Sydney profile at Central Station, service worker blocked): planned "Parramatta Town Hall" (23.6 km, about 19 min). Opened the search box with an empty query: the quick list showed "Lucky Dip | A random new place near your past trips". The dialog spun five times, all in New South Wales near Parramatta Town Hall: Annandale Town Hall (Place · Town hall, 17.1 km), Berkshire Park Hall (25.7 km), Petersham Town Hall (16.7 km), Marrickville Town Hall (17.3 km) and Strathfield Town Hall (10.1 km), each with "New place, X km from Parramatta Town Hall, which you planned before." No pick named Victoria. "Plan trip" closed the dialog and planned Strathfield Town Hall: "Strathfield Town Hall | Town hall, Strathfield · 11.4 km from you", 14.7 km, about 13 min, "Uses 12.3 km of freeway." No page errors.
  - Not checked: the "Plan a trip to a place first" empty state, Lucky Dip after only a plain town was planned, visits from another region on the same device, phones, the offline copy.
  - No fault found; no code changed.
- Pass 379, ordered stops on a New South Wales drive (28 Dec 2026).
  - Live test (hosted copy `michi-shell-2ef8e45c5560`, fresh Sydney profile at Central Station, service worker blocked): "Dubbo City" planned 399 km, about 4 h 39 min, "Uses 57.4 km of freeway."; the stops block said "Stops stay in the order you add them." "Add stop" changed the search box to "Add a stop" ("Search for a stop to add"). "Wellington" results were topped by "Wellington Town · New South Wales 256 km"; picking it planned 399 km, about 4 h 40 min with "Stops in order (1): 1 Wellington". Adding "Orange City · New South Wales 206 km" planned 585 km, about 6 h 44 min with "1 Wellington, 2 Orange". Picking Wellington again while adding showed "Wellington is already stop 1." and the stop search stayed open. Cancel closed the stop search and kept both stops and the 585 km plan. "Remove stop Wellington" left "1 Orange" and planned 400 km, about 4 h 43 min. No page errors.
  - Not checked: the 20-stop limit and its message, stopping via a map tap or double tap, stops on public transport or walk and ride plans in NSW, replanning after a start change with stops present, phones, the offline copy.
  - No fault found; no code changed.
- Pass 380, changing the start and changing the destination with stops on a New South Wales drive (28 Dec 2026).
  - Live test (hosted copy `michi-shell-2ef8e45c5560`, fresh Sydney profile at Central Station, service worker blocked): "Dubbo City" with stop 1 Wellington planned 399 km, about 4 h 40 min; the start row said "START FROM My location". "Change" in the start row opened "Search for a start point" with the notice "Pick where this route starts." and a "Use my location" button. "Bathurst" was topped by "Bathurst City · New South Wales 159 km"; picking it planned 197 km, about 2 h 12 min, "No freeways on this route.", kept stop 1 Wellington, showed "START FROM Bathurst" and a "My location" button. "Change", "Du", "Use my location" put the start back to "My location" (no "My location" button) and planned 399 km, about 4 h 40 min, with the stop kept. Picking a new destination ("Orange City") cleared the stops ("Stops stay in the order you add them.") and planned 257 km, about 3 h 6 min. No page errors.
  - Not checked: the 20-stop limit and its message, stops with walk or public transport plans, "Start from this place instead" with stops present, phones, the offline copy.
  - No fault found; no code changed.
- Pass 381, the 20-stop limit and its message on a New South Wales drive (28 Dec 2026).
  - Live test (hosted copy `michi-shell-2ef8e45c5560`, Sydney profile, service worker blocked): "Dubbo City" was given 20 stops in order from New South Wales results: Wellington, Orange, Bathurst, Mudgee, Parkes, Forbes, Cowra, Lithgow, Katoomba, Penrith, Goulburn, Wagga Wagga, Albury, Tamworth, Armidale, Coffs Harbour, Port Macquarie, Newcastle, Wollongong, Nowra. The route then said 4072 km, about 44 h 2 min. At 20 stops the stops block said "Stops in order (20)", showed "This route has the most stops it can hold (20).", and the "Add stop" button was disabled; a forced click on it did nothing (no stop search opened, the count stayed 20). "Remove stop Nowra" left 19 stops, removed the message, enabled "Add stop", and planned 3982 km, about 43 h 1 min. Adding "Bega Town · New South Wales" brought back 20 stops, the message, the disabled "Add stop", and planned 4488 km, about 48 h 19 min. With 20 stops, changing the start to "Griffith City · New South Wales" kept all 20 stops, the message and the disabled button, showed "START FROM Griffith" and a "My location" button, and planned 4533 km, about 48 h 15 min. No page errors.
  - Not checked: the map double-tap stop path at the limit (not reachable because "Add stop" is disabled at 20), an invite link with 20 stops, stops on public transport or walk plans, phones, the offline copy.
  - No fault found; no code changed.
- Pass 382, activity changes, "Start from this place instead" and the Scenic switch on a New South Wales drive (28 Dec 2026).
  - Fault found (hosted copy `michi-shell-2ef8e45c5560`, Sydney profile, service worker blocked): "Dubbo City" with stops Wellington and Orange planned 592 km, about 6 h 45 min ("Uses 57.4 km of freeway."). "Walk" kept both stops and planned 578 km, about 115 h 35 min; "Mountain bike" kept both stops and planned 584 km, about 36 h 29 min; "Public transport" kept both stops and said "No public transport route to Wellington at this time on the saved timetable." After clicking "Car", the sheet showed "Car" as the activity but still showed the last route (578 km, about 115 h 35 min, "No freeways on this route.") with an enabled "Start" button and no planning note while the new route was worked out; the car route replaced it about a second later. The same stale route and "Start" button showed after clicking the "Scenic / back roads" switch.
  - Fix: `plan()` in `client/src/screens/MapScreen.tsx` now clears the route result and public transport plan at the start of every replan. While any new route is worked out (activity change, Scenic / back roads or Prefer main roads switch, leave time, public transport mode), the sheet shows "Working out the route…" and no "Start" button. Tests 92 + 22 pass; build `michi-shell-dfefb77444b1`.
  - Live test after the fix (hosted copy `michi-shell-dfefb77444b1`, fresh Sydney profile, service worker blocked): "Dubbo City" with stops Wellington and Orange planned 592 km, about 6 h 45 min; "Walk" planned 578 km, about 115 h 35 min with both stops; clicking "Car" showed "Working out the route…" with no route and no "Start" button, then 592 km, about 6 h 45 min, "Uses 57.4 km of freeway.", both stops and "Start" back. On Sydney to Dubbo City with no stops (400 km, about 4 h 40 min), the "Scenic / back roads" switch showed "Working out the route…" with no "Start" button, then 441 km, about 5 h 25 min with the switch on. "Start from this place instead" on the drive with two stops closed the plan, made Dubbo the start, cleared both stops, and "Orange City · New South Wales" planned 149 km, about 1 h 37 min from Dubbo ("START FROM Dubbo", "My location" button, "Stops stay in the order you add them."). No page errors.
  - Not checked: the public transport mode toggle with stops, leave time changes, phones, the offline copy.
- Pass 383, stops on a New South Wales public transport plan and leave or arrive time changes (28 Dec 2026).
  - Live test (hosted copy `michi-shell-dfefb77444b1`, fresh Sydney profile, service worker blocked): "Dubbo City" with stop 1 Wellington, "Public transport" activity, leave now (28 Dec 2026, public holiday, Sunday timetable) said "No public transport route to Wellington at this time on the saved timetable." With leave set to 06:00 on Tue 29 Dec 2026, the plan showed "Stops in order (1)" and planned about 8 h 40 min, arrive 14:40: Coach 427 towards Dubbo Station, Platform 1, board 07:19 at Central Station, Platform 5, get off 13:07 at Wellington Station, Platform 1 (the stop), then on to Dubbo (4 legs). "Remove stop Wellington" replanned in about 2 s to the direct trip: about 7 h 19 min, arrive 13:19, Train T1 to Blacktown, then get off 13:10 at Dubbo Station, Platform 1 (3 legs), "Stops in order" with no count. Adding Wellington again brought back "Stops in order (1)" and the 8 h 40 min, arrive 14:40 plan. On the direct trip, a leave date of Wed 30 Dec 2026 at 06:00 kept about 7 h 19 min, arrive 13:19, with "Leaves at 06:00 on Wed 30 Dec 2026." "Arrive by" with 06:00 showed "No public transport route"; "Arrive by" 15:00 planned about 6 h 50 min, arrive 13:55, leaves 07:05 (3 legs). No page errors.
  - Not checked: the "Public transport on" chip plan, dates after 30 Dec, arrivals before the first service message detail, phones, the offline copy.
  - No fault found; no code changed.
- Pass 384, invite links with stops on a New South Wales drive (28 Dec 2026).
  - Live test (hosted copy `michi-shell-dfefb77444b1`, fresh Sydney profile, service worker blocked): the host planned "Dubbo City" with stops Wellington and Orange (592 km, about 6 h 45 min). "Invite" opened "Invite friends" with "Drive to Dubbo · 592 km", the note "Live group drive: friends who open this link appear on your map, and you on theirs.", the warning "Can't reach the group relay" (the hosted copy has no relay) and a 262-character link with `#drive=`. A second fresh Sydney profile opened that link: "Dubbo", "You were invited to this drive.", "Stops in order (2)" with Wellington and Orange, 592 km, about 6 h 45 min, "Car" on, "START FROM My location". The host then chose "Walk" (578 km, about 115 h 35 min) and opened "Invite" again: "Walk to Dubbo · 578 km", a 267-character link. The second profile opened that link: "Dubbo", the invited note, "Walk" on, "Stops in order (2)", 578 km, about 115 h 35 min. No page errors.
  - Not checked: live group positions and stop votes (no relay on the hosted copy), an invite with public transport or Scenic mode, an invite with 20 stops, phones, the offline copy.
  - No fault found; no code changed.
- Pass 385, adding a stop and going to a place by clicking the map on a New South Wales drive (28 Dec 2026).
  - Live test (hosted copy `michi-shell-dfefb77444b1`, fresh Sydney profile, service worker blocked): Sydney to "Dubbo City" planned 400 km, about 4 h 40 min. "Add stop" opened "Search for a stop to add". A single click on open map dropped a pin with the hint "Double-click to add this stop" (touch text "Double-tap to add this stop"); no stop was added and the route stayed 400 km. A double-click at that spot added the stop "Near Beddies Well": "Stops in order (1)", the stop search closed (search placeholder "Where to?"), the pin cleared, and the route replanned to 568 km, about 6 h 21 min, "Uses 57.4 km of freeway." in about 3.5 s. After closing the plan, a single click on open map dropped a pin with "Double-click to go here" (touch: "Double-tap to go here") and no plan opened; a double-click planned to "Near Priory Tank" at 665 km, about 7 h 34 min, with no stops. Two separate slow clicks (567 ms apart) did not add a stop; the second click must come within 450 ms and within 24 px. No page errors.
  - Not checked: double-tap on a touch screen, a double-click on a shown place name (it plans to that place at once), map-click stops up to 20, phones, the offline copy.
  - No fault found; no code changed.
- Pass 386, Home and Work saved places on a New South Wales profile (28 Dec 2026).
  - Live test (hosted copy `michi-shell-dfefb77444b1`, fresh Sydney profile, service worker blocked): the start panel showed "Add Home", "Add Work" and the hint "No saved places yet. Add Home and Work once and they appear here, on every route." "Add Home" changed the search box placeholder to "Search for your home"; picking "Parramatta Town · New South Wales" saved Home and planned Parramatta at 24.1 km, about 19 min from My location. After closing the plan the chips showed "Home" and "Remove Home (Parramatta)". "Add Work" showed "Search for your work"; picking "Penrith Town · New South Wales" saved Work and planned Penrith at 54.3 km, about 38 min. The saved places were kept in `michi.places.v1` and survived a page reload: the chips still showed Home (Parramatta) and Work (Penrith), and the hint was gone. The "Home" chip planned 24.1 km, about 19 min; the "Work" chip planned 54.3 km, about 38 min; both from "My location", with no stops and no errors. "Remove Work (Penrith)" turned the chip back into "Add Work"; "Remove Home (Parramatta)" turned it back into "Add Home" and the hint returned. No page errors.
  - Not checked: using a saved place as the start point, saved places in a shared invite link, phones, the offline copy.
  - No fault found; no code changed.
- Pass 387, "Back to results" and Cancel on a New South Wales drive plan (28 Dec 2026).
  - Live test (hosted copy `michi-shell-dfefb77444b1`, fresh Sydney profile, service worker blocked): searching "Dubbo" and picking "Dubbo City · New South Wales" opened the plan (400 km, about 4 h 40 min) with the "Back to results" bar. Adding stop Wellington kept the bar and planned 400 km, about 4 h 41 min. "Back to results" put "Dubbo" back in the search box, showed the three results ("Dubbo City · New South Wales", "Dubbo Regional Council - Wellington · Government office, Wellington", "Big Dubbo Trail · Track · Australian Capital Territory"), focused the search box and showed "Cancel"; the plan behind it stayed Dubbo with stop Wellington and 400 km, about 4 h 41 min. "Cancel" cleared the search and brought the same plan back focused on "Close drive plan". "Back to results" again and picking "Dubbo Regional Council - Wellington" planned the new destination at 350 km, about 4 h 5 min, with the stops cleared and the "Back to results" bar present. No page errors.
  - Not checked: "Back to results" after a start change or on a public transport plan, phones, the offline copy.
  - No fault found; no code changed.
- Pass 388, "Back to results" after a start change and on a New South Wales public transport plan (28 Dec 2026).
  - Live test (hosted copy `michi-shell-dfefb77444b1`, fresh Sydney profile, service worker blocked): "Dubbo City" planned 400 km, about 4 h 40 min. Changing the start to "Bathurst City · New South Wales" planned 197 km, about 2 h 12 min from Bathurst and kept the "Back to results" bar. "Back to results" put "Dubbo" back, focused the search box, showed the results and "Cancel"; the plan behind stayed Dubbo from Bathurst at 197 km, about 2 h 12 min, and "Cancel" brought the same plan back. Back to "My location" and "Public transport" with leave 06:00 on Tue 29 Dec 2026 planned about 7 h 19 min, arrive 13:19, and kept the "Back to results" bar. "Back to results" showed the results with "Cancel"; the plan behind stayed the public transport plan (about 7 h 19 min, arrive 13:19, "Leaves at 06:00 on Tue 29 Dec 2026."), and "Cancel" brought it back unchanged. Picking "Dubbo Regional Council - Wellington · Government office, Wellington" from those results started a new destination and, as designed, reset the leave time to now (28/12/2026 21:55): the sheet showed the leave picker at 21:55 and "No public transport route to Dubbo Regional Council - Wellington at this time on the saved timetable... No service is left today. Tomorrow (Tue 29 Dec 2026) the first trip leaves Central Station, Platform 6 at 04:24 and arrives at 10:50." With the "Public transport" chip on and leave 06:00 on Tue 29 Dec 2026, the same office planned about 6 h 40 min, arrive 12:40. No page errors.
  - Not checked: the message detail when no service arrives in time, phones, the offline copy.
  - No fault found; no code changed (the leave-time reset on a new destination is the documented design).
- Pass 389, tapping a shown place name on the map in New South Wales (28 Dec 2026).
  - Live test (hosted copy `michi-shell-dfefb77444b1`, fresh Sydney profile, service worker blocked): at the state-wide view the map showed city, park and place names: Griffith, Orange, Canberra, Albury, Wollongong, Maitland, Mildura, Armidale, Broken Hill, Bendigo, Koonaburra National Park, Coolah Tops National Park, Gundabooka National Park, Mount Tilga, Big Bogan Statue and others. A single click on "Griffith" (city) opened the drive plan at once: title "Griffith", "City, New South Wales · 477 km from you", 567 km, about 5 h 44 min, "START FROM My location", with no pending pin. No page errors.
  - Not checked: a road name at a closer zoom (none shown at this view), a tap on a place name while a drive plan is already open, phones, the offline copy.
  - No fault found; no code changed.
- Pass 390, a road-name tap at a closer zoom and a place-name tap while a drive plan is open (28 Dec 2026).
  - Live test (hosted copy `michi-shell-dfefb77444b1`, fresh Sydney profile, service worker blocked): "Parramatta Town · New South Wales" planned 24.1 km, about 19 min. At this closer zoom the map showed road names "Burnett Street Offramp" and "Smithfield Road". A click on "Burnett Street Offramp" dropped a pin with "Double-click to go here" (touch: "Double-tap to go here") and left the Parramatta plan as it was (24.1 km, about 19 min). With that plan open, a click on the shown place name "Sydney" (city) planned at once to Sydney: "City, New South Wales · 180 m from you", 190 m, about 1 min, "No freeways on this route.", "START FROM My location", with no pending pin. No page errors.
  - Not checked: double-clicking a pin dropped on a road name, phones, the offline copy.
  - No fault found; no code changed.
- Pass 391, GPS track recording in New South Wales (28 Dec 2026).
  - Live test (hosted copy `michi-shell-dfefb77444b1`, fresh Sydney profile at Central Station, service worker blocked, simulated GPS fixes): the "Record a GPS track" chip opened "Tracks & GPS ... Record where you go, save it on this device, and export GPX." with "● Start recording" and "Saved tracks (0)". Start recording showed Time 0:00, Distance 0 m, Climb 0 m, Elevation 15 m, Points 1, "GPS fix", "15 m high". Ten fixes moving north-east, 1 m higher each, gave Distance 170 m, Climb 10 m, Elevation 25 m, Points 11. Pause showed "Paused. Tap Resume to keep recording." and froze the stats ("Paused", Time 0:16, Distance 170 m, Points 11); a fix sent during the pause added nothing. Resume added the new position and the next fix: Distance 240 m, Elevation 28 m, Points 13, "GPS fix", "40 m high", with the pause time not counted (Time 0:17). Finish showed 'Saved "Track 28 Dec 2026, 22:34".', "Saved tracks (1)", the item "Track 28 Dec 2026, 22:34 | 28 Dec 2026, 22:34 · 240 m · about 1 min · 25 m climb", buttons Show on map, Export GPX, Rename, Delete, and the chip label went back to "Record a GPS track". Show on map changed the button to "Hide on map" (map drawing not viewed). Rename saved "Sydney walk". Export GPX showed "Saved Sydney walk.gpx to your downloads. Open it in any app that reads GPX."; the blob text was GPX 1.1, creator "Koro Maps", metadata name and track name "Sydney walk", 4 trkpt with lat, lon, ele and UTC time. Delete (after the confirm box) showed 'Deleted "Sydney walk".' and storage held tracks "[]" and no active track. After 3 fixes (Time 0:03, Distance 50 m, Climb 2 m, Elevation 18 m, Points 4) the page reloaded: the chip read "Recording a track: open tracks", the sheet read "The last recording was not finished. Tap Resume to keep going, or Finish to save it." with "Paused", Time 0:03, Distance 50 m, Points 4. Resume, a fix and Finish saved the track, and the saved track stayed after a second reload. No page errors.
  - Not checked: the drawn track line on the map (no visual check), the GPX file as saved on disk (the browser download file could not be read from the test harness; the blob text was read in the page), phones, the offline copy, Screen Wake Lock.
  - No fault found; no code changed.
- Pass 392, the Safety sheet (SOS, SOS link and field guide) in New South Wales (28 Dec 2026).
  - Live test (hosted copy `michi-shell-dfefb77444b1`, fresh Sydney profile at Central Station, service worker blocked, simulated GPS fix of accuracy 10 m): the "Safety" chip opened "Safety | Emergency SOS and the offline field guide" with "Call 000 | Emergency: police, fire, ambulance", the six SOS buttons (Snake bite ... General, "Starts after a 3-second countdown"), the phone battery presets (Auto (browser), Low (<20%), 20%, 50%, 100%; "Current reading: 85%. Using the browser battery reading when available."), "Got an SOS code?" with Open, "Emergency contacts | Friends and emergency contacts | Sign in, add friends and mark who should see your SOS", "Offline field guide | First aid, recovery, bushfire and survival | 18 short cards that open with no signal", and the footer "A guide only. It does not replace first-aid training or calling 000. SOS codes are made on your device. Koro Maps does not call 000; a relay can push an alert only to the emergency contacts you chose who turned notifications on."
  - Snake bite started SOS at once: "SOS active · Snake bite", "SOS relay: not sent to the relay yet.", "Emergency contacts: none set...", Started Mon 28 Dec 2026 at 22:44, Elapsed under 1 minute, Code expires Wed 30 Dec 2026 at 22:44 (in 48 h 0 min), Position -33.86880, 151.20930 (±10 m), Elevation about 67 m, Battery 85%, "What to do first", "Your SOS code" K1.AQFrMkun_fs0AAkDRVQAQ1Uw, "Breadcrumbs kept on this device: 1...", Share SOS message, Copy message, Copy SOS code, End SOS. Copy message showed "Copied the SOS message."; the clipboard held "SOS - Snake bite. I need help. / Position: -33.86880, 151.20930 / Time: Mon 28 Dec 2026 at 22:44 (Melbourne time). / Elevation: about 67 m. / Phone battery: 85%. / Koro Maps SOS code: K1.AQFrMkun_fs0AAkDRVQAQ1Uw / Open on a map: https://bhattiabdullah1959-wq.github.io/KoroMaps/app/#sos=K1.AQFrMkun_fs0AAkDRVQAQ1Uw / Please call 000 and give them my position."
  - Opening that link in a second tab returned status 200 and showed "SOS received | Snake bite | Call 000... | Snake bite · sent under 1 minute ago", the matching guide sentence, Sent Mon 28 Dec 2026 at 22:44, Status "Active for 48 h 0 min more", Position -33.86880, 151.20930, Elevation about 67 m, Battery 85%, "This code was made on the sender's device and sent to you. Koro Maps did not send it and cannot confirm the sender is still there.", Copy coordinates, Open the Snake or funnel-web bite guide, Close this SOS.
  - End SOS asked "End this SOS? The code stops working and the breadcrumbs on this device are deleted." with Keep SOS active / End SOS. Keep SOS active left the SOS running; End SOS returned the Safety home and no SOS keys stayed in storage.
  - Field guide: "Field guide | Stored in the app, opens with no signal", "Every card is stored in the app and opens with no signal. 18 cards in 4 topics." Topics: First aid, Recovery and the track, Bushfire and weather, Signalling and survival. First aid showed "6 cards"; the "Snake or funnel-web bite" card showed 6 steps, 4 DO NOT items, "A guide only. It does not replace first-aid training. In an emergency, call 000.", and buttons "Start Snake bite SOS" and "Save card". Save card stored `michi.guide.bookmarks.v1=["snake-bite"]` and the button changed from "Save card". No page errors on either tab.
  - Not checked: the text of the other 17 cards, the card's "Start Snake bite SOS" button (the same action was run from the home button), "Open the Snake or funnel-web bite guide" from the SOS view, SOS upload to a relay and emergency contacts (GitHub Pages has no relay), the elevation value against a map source, phones, the offline copy.
  - No fault found; no code changed.
- Pass 393, the offline copy in New South Wales (28 Dec 2026).
  - Live test (hosted copy, fresh Sydney profile at Central Station, service worker allowed): after the first load the service worker was active and controlled the page; the cache `michi-shell-dfefb77444b1` held 48 entries (the app shell, the saved-copy file, and the fixtures, including `au-nsw/nsw-highways.geojson.gz`, `nsw-trails.json`, `nsw-transit.json`, `nsw-trail-heads.json`, and the Victoria basemap, contours, elevation, labels, POIs, transit, trails and fuel files).
  - With the browser offline, a page reload loaded the app (title "Koro Maps", region "nsw", NSW map names, search box, chips). The Safety chip opened, and the field guide "Snake or funnel-web bite" card opened with its steps. A search for "Dubbo" gave 4 results ("Dubbo | City · New South Wales | 302 km", "Big Dubbo Trail | Track · Australian Capital Territory | 293 km", "Dubbo Trail | Track · Australian Capital Territory | 293 km", "Dubbo Creek Road | Track · New South Wales | 407 km"). Picking "Dubbo" planned while offline: title "Dubbo", "City, New South Wales · 302 km from you", 400 km, about 4 h 40 min, "Uses 57.4 km of freeway. Time is worked out from road speed limits. No live traffic.", "ELEVATION ON THIS ROUTE | Climb | 4470 m". No page errors.
  - Back online, the reloaded page loaded again as normal.
  - Not checked: how the map tiles draw offline (no visual check), public transport and other layers offline, phones (the iPhone app), the installed-app (PWA) mode.
  - No fault found; no code changed.
- Pass 394, public transport planning offline in New South Wales (28 Dec 2026).
  - Live test (hosted copy, fresh Sydney profile at Central Station, service worker allowed; the cache `michi-shell-dfefb77444b1` held 48 entries and the page was controlled): with the browser offline, "Dubbo" planned by car 400 km, about 4 h 40 min. Switching to "Public transport" showed the public transport plan and "No public transport route to Dubbo at this time on the saved timetable. It covers trains, trams, city and town buses, and regional coaches. 28 Dec 2026 is a public holiday in New South Wales: this plan uses the Sunday timetable. No service is left today. Tomorrow (Tue 29 Dec 2026) the first trip leaves Central Station, Platform 6 at 04:24 and arrives at 11:29." (leave time 22:53).
  - Setting leave date 29/12/2026 and time 06:00 (typed as dd/mm/yyyy, then Enter) planned offline: title "Dubbo", "City, New South Wales · 302 km from you", about 7 h 19 min, arrive 13:19, "Leaves at 06:00 on Tue 29 Dec 2026. Times are from the saved Weekday, 29 Dec 2026 timetable, not a live feed. Walking legs are straight-line estimates at 4.8 km/h, not footpath routes." Legs: "Walk 2.1 km to Central Station, Platform 18 | 06:00–06:26 · about 26 min"; "Train T1 towards Penrith Station, Platform 1 | Board 06:26 at Central Station, Platform 18 · get off 07:13 at Blacktown Station, Platform 7 | 13 stops · 47 min · 33.5 km"; "Walk 10 m to Blacktown Station, Platform 6 | 07:13–07:13 · about 1 min"; "Coach 427 | Board 07:19 at Blacktown Station, Platform 6 · get off 13:10 at Dubbo Station, Platform 1 | 13 stops · 351 min · 335 km"; "Walk 740 m to Dubbo | 13:10–13:19 · about 9 min". "Walking 2.8 km", "On board 369 km", "Timetable: Transport for NSW, GTFS timetables (CC BY 4.0). No live delays.", "Offline. It uses the map, trails, saved timetable, fuel prices and speed limits on this device. Group drives need the internet." No page errors.
  - Not checked: arrive-by mode offline, Walk, bike and public transport on other dates offline, map drawing offline (no visual check), phones, the installed-app (PWA) mode.
  - No fault found; no code changed.
- Pass 395, pasting an SOS code by hand in the "Got an SOS code?" box in New South Wales (28 Dec 2026).
  - Live test (hosted copy `michi-shell-dfefb77444b1`, fresh Sydney profile at Central Station, service worker blocked, simulated GPS fix of accuracy 10 m): a Snake bite SOS made on the spot gave the code K1.AQFrMk___fs0AAkDRVQAQ1Uw. After "End SOS" the Safety home held the box "SOS code or message" (placeholder "K1.… or paste the message") and the "Open" button.
  - Pasting the bare code and pressing Open showed "SOS received | Snake bite", "Snake bite · sent under 1 minute ago", the guide sentence, Sent Mon 28 Dec 2026 at 23:03, Status "Active for 48 h 1 min more", Position -33.86880, 151.20930, Elevation about 67 m, Battery 85%, "This code was made on the sender's device and sent to you. Koro Maps did not send it and cannot confirm the sender is still there.", Copy coordinates, Open the Snake or funnel-web bite guide, Close this SOS. "Close this SOS" returned the Safety home.
  - Pasting the full SOS message text (with position, time, elevation, battery and the link) showed the same received view.
  - "K1.badcode" and "hello" each showed "That is not a Koro Maps SOS code. Check the code and try again." and kept the typed text. With the box empty the "Open" button was disabled. No page errors.
  - Not checked: codes typed in lower case or with extra spaces, a code whose 48 hours have passed, phones, the offline copy.
  - No fault found; no code changed.
- Pass 396, live guidance on a New South Wales route, and a fix for the road-reports note outside Victoria (28 Dec 2026).
  - Fault found (hosted copy `michi-shell-f1a45d46e50c`, fresh Sydney profile at Central Station, service worker blocked): "Parramatta Town · New South Wales" planned 24.1 km, about 19 min. Start showed the guidance banner "→ | 220 m | Turn right", the bar "24.1 km · about 19 min | Following your position | Keep screen on | Voice on | End | © OpenStreetMap contributors", and voice spoke "In 200 metres, turn right." But the banner's road-report line stayed "Checking for road reports…" for more than 10 seconds and no `/api/hazards` request was sent. Cause: `routeBox()` returns null for a route outside Victoria (the relay box covers Victoria only), and the fetch effect in `MapScreen.tsx` returned before it set the relay state, which stayed 'idle'.
  - Fix: `client/src/data/hazards.ts` adds `HazardRelayState` (adds 'outside') and `hazardRelayNote(offline, relay)`, which returns "Road reports cover Victoria only." for 'outside' and the existing sentences for none, down, idle and offline. `client/src/screens/MapScreen.tsx` sets 'outside' and clears the reports when `routeBox` is null, and the banner uses `hazardRelayNote`. New checks in `client/tests/hazards.test.ts`: a Sydney to Parramatta route has no report box, and every relay note sentence. Tests: hazards and navigation 36 pass; `npm run build` OK (`michi-shell-f64e451493d2`). Shipped with one-off workflow `fix-396.yml` (run 52293220760 success), then `pages.yml` dispatch.
  - Other guidance checks in the same run (before the fix): "Voice on" → "Voice off" → "Voice on"; a fix at -33.8200, 151.0050 planned a new way from there: bar "1.0 km · about 1 min | limit 60 km/h · Following your position", banner "360 m | Turn right", with no "Keep my route" row; a fix at -33.8148, 151.0011 gave bar "140 m · about 1 min | limit 40 km/h · Following your position", banner "20 m | Bear right"; "End" closed guidance and showed the plan sheet "Parramatta | Town, New South Wales · 20.0 km from you".
  - Live check after the fix (`michi-shell-f64e451493d2`, fresh Sydney profile): Parramatta 24.1 km, about 19 min; Start: banner "→ | 220 m | Turn right | Road reports cover Victoria only.", the note read the same after 5 seconds, no report buttons, no `/api/hazards` request. Fresh Melbourne profile: "Fitzroy Suburb · Victoria" 2.7 km, about 4 min; Start: banner note "Road reports need a Koro Maps relay. This copy has no relay." (two `/api/hazards` 404 requests, one from the plan and one from guidance). No page errors.
  - Not checked: arriving ("Arrived" / "Done"), the off-route banner and "Keep my route" row (a new way was planned at once at the off-route fix), lane guidance, road reports against a real relay, phones, the offline copy.
- Pass 397, arriving and "Keep my route" in live guidance in New South Wales, and a fix for arrival at an off-road destination point (28 Dec 2026).
  - Live test (hosted copy `michi-shell-f64e451493d2`, fresh Sydney profile at Central Station, service worker blocked, simulated GPS fixes): "Parramatta · Town · New South Wales" gave 24.1 km, about 19 min. Four off-route fixes near -33.8200, 151.0050 (350 ms apart) planned a new way: banner "→ | 470 m | Turn right | Keep my route | A new way was planned. Go back to your planned route. | Road reports cover Victoria only.", bar "1.1 km · about 1 min | Following your position". Pressing "Keep my route" set it pressed (aria-pressed true) and showed the note "Return to your planned route. Press again to allow a new route."; a fix on the planned route then showed bar "1.0 km · about 1 min | limit 60 km/h · Following your position"; pressing the button again removed the button and the row. A fix at -33.814, 151.0026 (road end) showed banner "● | Arrived | You have arrived at your destination.", bar "Arrived | Trip complete | Keep screen on | Voice on | Done"; "Done" closed guidance and showed the plan sheet "Parramatta | Town, New South Wales · 20.0 km from you".
  - Fault found: arrival counted only within 25 m of the route's last road point (or, during this pass's first attempt, of the searched town point). In the old build, a fix at -33.81404, 151.00302 showed banner "● | 0 m to go | Arrive at your destination" and bar "0 m · 0 min | Following your position" but no arrival, while the road route ended about 37 m west. A destination point that sits farther than 25 m from the road (a map-label point such as Parramatta at 151.003, -33.814, about 38 m from the road route end, or a park) could therefore show "0 m to go" without ever arriving. Computed from `client/public/fixtures/au-nsw/nsw-highways.geojson`: the Cobar town point (145.83444, -31.49833) is 29 m from the nearest road, and the Parramatta town point (151.00267, -33.81398) is about 7 m from the road end.
  - Fix: `client/src/data/navigation.ts` adds `NavOptions.destination` (an optional LngLat); `process()` now arrives when the fix is within `arriveM` of the route's last point or of this destination point. `client/src/screens/MapScreen.tsx` starts the session with `{ destination: [dest.lng, dest.lat] }`. New test in `client/tests/navigation.test.ts`: arrival at a pin 60 m from the road end, still driving 30 m from the pin, and the old rule without the option. Tests: navigation and hazards 37 pass; `npm run build` OK (`michi-shell-5b0875f08621`). Shipped with one-off workflow `fix-397.yml` (run 52296366456 success; the fix commit is 787d148), then `pages.yml` dispatch.
  - Live check after the fix (`michi-shell-5b0875f08621`, fresh Sydney profile): search "Cobar" gave "Cobar | Town · New South Wales · 568 km from you"; Start showed banner "→ | 220 m | Turn right | Road reports need a Koro Maps relay. This copy has no relay.", bar "686 km · about 7 h 19 min | 0 km/h · Following your position". Fixes at the Cobar town point -31.49833, 145.83444 showed banner "● | Arrived | You have arrived at your destination." and bar "Arrived | Trip complete | Keep screen on | Voice on | Done"; "Done" closed guidance (banner gone) and showed the plan sheet "Cobar | Town, New South Wales · 568 km from you". No page errors.
  - Not checked: arriving at a map-label tap, pin or park destination live (the unit test covers the pin rule), arrival in Victoria after the fix, phones, the offline copy, real voice audio.
- Pass 398, a calmer map screen and map names that stay put when the map stops (28 Dec 2026, live `michi-shell-1b69aef5ddc6`, code `ff22948`): code change and tests.
  - Report: "the actual koromaps screen looks too cluttered and the names have started moving again".
  - Names fault seen on the live copy before the fix (`michi-shell-5b0875f08621`, fresh Melbourne profile, 390 x 844 and 1280 x 800, service worker blocked): after a 96 px drag stop the declutter pass chose the names again from scratch. On the phone all 7 names were removed and 6 others came in; after a wheel zoom 5 of 6 were replaced. The desktop showed 35 names at once.
  - Fix `client/src/map/labels.ts`: new `keepShownFirst(ordered, shown)` puts names already on screen first (same id, name and kind) and keeps the rest in priority order. `client/src/map/useMap.ts`: `collectMapLabels` takes the shown names, orders candidates with `keepShownFirst`, and `refresh` passes `shownLabelsRef.current`; `MAX_MAP_LABELS` lowered from 42 to 24. New test in `client/tests/labelProjection.test.ts`.
  - Declutter: the "No saved places yet..." hint box is gone from the map screen. On phones (600 px wide or less) the quick chips are one scrollable row, 44 px tall, with Safety pinned at the end, and the right-hand map tools are 46 px instead of 52 px. Desktop chips wrap as before.
  - Tests: labelProjection, mapLabels, mapview, mapPin, hazards and navigation 59 pass; `npm run build` OK (`michi-shell-1b69aef5ddc6`). Shipped with one-off workflow `fix-clutter.yml` (run 52301354432 success; fix commit `ff22948`), then `pages.yml` dispatch.
  - Live check after the fix (`michi-shell-1b69aef5ddc6`, fresh Melbourne profile): phone 390 x 844: header 122 px (was 302), no hint box, chip row shows Add Home, Add Work and Safety with From and Public transport in the scroll row, 7 names on the state view; after a 96 px drag stop 7 of 10 names stayed (Melbourne, Cathedral Arcade, Southgate, ANZ Banking Museum, Coop's Shot Tower, Immigration Museum, Bourke Street), 3 left and 3 new names filled spots; after two zoom-in steps only Melbourne stayed and 6 new names came in. Desktop 1280 x 800: header 126 px (was 190), 24 names (was 35); after a 96 px drag stop 23 of 24 names stayed, Reed Vessel left and Melbourne Cricket Ground came in. Screenshots of the phone state view, phone city view and desktop city view looked clean. No page errors.
  - Not checked: a real touch swipe of the chip row and two-finger pinch on a phone, live guidance and open sheets with the new name rule, whether every name dropped after the zoom-in was outside the smaller view, the iOS app (Mac-only), the offline copy.
- Pass 399, the web app no longer reloads itself when a new build is published (28 Dec 2026, live `michi-shell-bc263f5d3412`, code `0b28fdf`): code change and tests.
  - Report: "also on the web version onm phone, it keeps refreshingeand same with on pc please fox that issie".
  - Cause: `client/src/main.tsx` reloaded the page on every service worker `controllerchange`. The worker called `skipWaiting()` on install and `clients.claim()` on activate, and `sw.js` bytes change on every deploy (new cache hash). The hosted web app was deployed 25 times in about 15 hours on 27-28 Dec (pushes plus the daily fuel rebuild), so every open phone or PC tab reloaded itself on each deploy. A fresh profile showed no reload while the deployed build did not change (1 load in 24 s, no page errors).
  - Fix `client/scripts/sw-template.js`: a new worker only calls `skipWaiting()` on a first visit (no active worker). On an update it saves its files and waits; it takes over when the user presses Reload (message `skip-waiting`) or after every Koro Maps tab is closed.
  - Fix `client/src/main.tsx` and new `client/src/data/update.ts`: when a waiting worker is found (at load or `updatefound`), the map screen shows a "New version ready" notice with Reload and Not now buttons. Nothing reloads by itself. The page asks for a new build when it returns to the screen and every 15 minutes. A first visit still takes over at once, so the offline copy is saved as before. New test in `client/tests/service-worker.test.ts`: an update install waits (no skipWaiting), the `skip-waiting` message lets it take over, and a first visit takes over at once.
  - Tests: service-worker 6 pass; labelProjection, mapLabels, mapview, mapPin, hazards, navigation and offline also pass in the fix workflows; `npm run build` OK (`michi-shell-8e46fc5e99f2`, then `michi-shell-cefd75ddd171`, then `michi-shell-bc263f5d3412`). Shipped with one-off workflows `fix-calm-update.yml` (run 52306091396 success; fix commit `8c69602`), `fix-update-check.yml` (run 52307220623 success; fix commit `ea87c9e`) and `fix-controller.yml` (run 52309845814 success; fix commit `0b28fdf`), then `pages.yml` dispatches. The first `pages.yml` deploy of `ea87c9e` failed at "Deploy to GitHub Pages"; the next dispatch succeeded.
  - Check of the update flow on the built app served from the chat preview port (390 x 844, real service worker template and page code): first visit took control at once (`michi-shell-bc263f5d3412`, one cache); after a changed `sw.js` the new worker installed and waited (`waiting: true`), the page did not reload (0 navigations, page marker still set), and the notice read "New version ready | Reload to use the new build. Nothing changes until you do. | Reload | Not now". After pressing Reload the page reloaded once (1 navigation), the notice was gone and the app worked. That check found a bug: on a first-visit page Reload did not reload the page because `hadController` was never set after the first claim; fixed in `client/src/main.tsx` and checked again.
  - Live check after the fix (`michi-shell-bc263f5d3412`, fresh Melbourne profile, 390 x 844, service worker allowed): one load, worker took control at once, one cache, no Reload notice, chips shown, no page errors.
  - Not checked: the Reload notice during a real new deploy on the hosted copy (the open test tab on the old build was reset before the new build landed; the update flow was checked on the same built app served on the chat preview port), the notice at a desktop width, two open tabs at once, phones, the iOS app, the offline copy.
- Pass 400, the Garage sheet in Victoria and keyboard focus for map sheets (28 Dec 2026, live `michi-shell-17ca96579923`, code `1004ce8`): code change and tests.
  - Live test before the fix (hosted copy `michi-shell-bc263f5d3412`, fresh Melbourne profile, 390 x 844, service worker blocked, no page errors): the Garage button opened "Garage" with the note "Type at least two letters to search 22,732 cars."; one letter "p" gave 0 results; "prado" gave 16 results, first "2024 Toyota PRADO | Diesel · 7.6 L/100 km"; the pick form showed the tank field and "Name it (optional)", focus on the tank field; tank 150 and name "Prado work" gave "Prado work (2024 Toyota PRADO)ACTIVE | Diesel · 7.6 L/100 km · 150 L tank · about 1974 km on a full tank | Edit | Remove"; "hilux" first "2026 Toyota HILUX Rugged X", tank 80 gave "80 L tank · about 1053 km on a full tank | Edit | Use | Remove"; "Use" made the Hilux ACTIVE and focus stayed on "Close garage"; after a page reload both cars were there with the Hilux active (localStorage `michi.garage.v1`); "Remove" deleted a car; "Add your own car" with an empty form said "Enter a model year from 1900 to 2100.", and 2010 / Testmake / Testmodel / Premium 95 / 8.5 / 50 / "My Ute" gave "My Ute (2010 Testmake Testmodel)YOUR CAR | Premium 95 · 8.5 L/100 km (your figure) · 50 L tank · about 588 km on a full tank | Edit | Use | Remove".
  - Fault found: closing the Garage with Escape or the Close button put keyboard focus on the page body; typing "Melbourne" after that left the search box empty. The Account sheet did the same. The Map layers and Tracks sheets did not take focus when they opened and ignored Escape.
  - Fix `client/src/screens/MapScreen.tsx`: `rememberSheetOpener` records the map button that opens the Garage, Account, Layers, Tracks (button or recording pill) or Friends (SOS row) sheet; when such a sheet closes fully, focus returns to that button if focus fell to the page body. A sheet that closes back to the drive plan leaves focus on the plan's own close button.
  - Fix `client/src/components/LayersSheet.tsx` and `client/src/components/TrackSheet.tsx`: the Close button takes focus when the sheet opens, and Escape closes the sheet.
  - Tests: carForm, navigation, offline, tracker and service-worker 68 pass; `npm run build` OK (`michi-shell-17ca96579923`) locally and in the workflow. Shipped with one-off workflow `p400-focus.yml` (run 52314116501 success; fix commit `1004ce8`); the `pages.yml` dispatch failed once at "Deploy to GitHub Pages" (run 52314284939) and the second dispatch passed (run 52314626719).
  - Check on the built app served from the chat preview port (390 x 844, new build, real service worker): Garage → focus "Close garage" → Escape closes → focus "Garage" → Enter reopens; Account → "Close account" → Escape → focus "Account" → Enter reopens; Map layers → "Close map layers" → Escape → focus "Map layers" → Enter reopens; Tracks → "Close tracks" → Escape → focus "Record a GPS track" → Enter reopens; drive plan → "Add your car" → Garage → Escape returned to the plan with focus on "Close drive plan".
  - Live check after the fix (`michi-shell-17ca96579923`, fresh Melbourne profile, 390 x 844, service worker blocked, 0 page errors): the same keyboard flows passed for Garage, Account, Map layers and Tracks: each opened on its Close button, Escape closed it, focus returned to "Garage", "Account", "Map layers" or "Record a GPS track", and Enter reopened it. After closing the Garage, Tab moved to "Switch to dark mode", so keyboard focus continues into the header.
  - Not checked: the Edit and "Edit details or add photos" flow in the Garage, fuel stops with a custom car, the 50-car limit message, Friends opened from the SOS row (needs a live SOS friend), desktop width, phones, the iOS app, the offline copy.
  - Still open: closing the drive plan itself (Escape or Close) leaves focus on the page body.
- Pass 401, the drive plan sheet in Victoria and keyboard focus when the plan closes (28 Dec 2026, live `michi-shell-8e0b56f270cb`, code `5589145`): code change and tests.
  - Live test before the fix (hosted copy `michi-shell-17ca96579923`, fresh Melbourne profile, 390 x 844, service worker blocked, no page errors): "Fitzroy" opened the plan on "Close drive plan": "Fitzroy | Suburb, Victoria · 2.0 km from you | Back to results | ... | My location, Change, Start from this place instead | STOPS IN ORDER | Add stop | 2.5 km | about 4 min | No freeways on this route. Time is worked out from road speed limits. No live traffic. | ELEVATION ON THIS ROUTE: Climb 27 m, Descent 21 m, Steepest 5.7%, High point 57 m | SPEED LIMITS ON THIS DRIVE: 30, 40, 50, 60 km/h | Scenic / back roads, Prefer main roads | YOUR CAR: No car in your garage yet. ... Add your car | Invite friends to this drive | Safety and SOS".
  - Checked before the fix: Scenic / back roads switched on, then Prefer main roads switched on and Scenic switched off; Walk gave "2.4 km | about 28 min" with "Time assumes a 5 km/h walking pace."; Add stop opened a focused field "Add a stop" (aria-label "Search for a stop to add"); adding "Carlton" gave "STOPS IN ORDER (1) | 1 | Carlton" and "3.5 km | about 5 min", focus back on "Close drive plan"; adding "Fitzroy" again kept one stop; Safety and SOS opened on "Close safety", Escape closed it and focus returned to "Close drive plan"; Invite friends opened "Invite friends | Drive to Fitzroy · 2.5 km | ... Can't reach the group relay ..." on "Close invite", Escape returned to the plan with focus on "Close drive plan".
  - Fault found: closing the drive plan (Escape or its Close button) left keyboard focus on the page body.
  - Fix `client/src/screens/MapScreen.tsx`: the map area now has `role="region"`, `aria-label="Map"` and `tabIndex={-1}`, and `closePlan` puts focus on the map after closing, only when focus fell to the page body. `client/src/styles/app.css`: no focus ring on the map area. Focus does not go to the search box, so the search panel and the phone keyboard stay closed.
  - Tests: carForm, navigation, offline, tracker, theme and service-worker 71 pass; `npm run build` OK (`michi-shell-8e0b56f270cb`) locally and in the workflow. Shipped with one-off workflow `p401-mapfocus.yml` (run 52317332016 success; fix commit `5589145`), then a `pages.yml` dispatch (run 52317626901 success).
  - Check on the built app served from the chat preview port (390 x 844, new build, real service worker): Escape and Close both put focus on "DIV Map" with no results list; Tab moved to the map canvas ("CANVAS Map"); closing the Garage still returned focus to "Garage".
  - Live check after the fix (`michi-shell-8e0b56f270cb`, fresh Melbourne profile, 390 x 844, service worker blocked, 0 page errors): the plan opened on "Close drive plan"; Escape and the Close button both closed it and put focus on "DIV Map" (class `map maplibregl-map`), with no results list and the search box not focused; Tab moved to "CANVAS Map"; "Back to results" showed the results list with focus in "Search for a destination"; "Change" put focus in "Search for a start point", Escape cancelled it and returned focus to "Close drive plan"; closing the Garage returned focus to "Garage".
  - Not checked: Public transport and bike modes in the plan, fuel stops and "YOUR CAR" with a car in the garage, "Start from this place instead", desktop width, phones, the iOS app, the offline copy.
- Pass 402, fuel stops with a car in the garage, and a fix for the fuel stop plan topping up at every cheap station (28 Dec 2026, live `michi-shell-af6d3ca11039`, code `4c0268a`): code change and tests.
  - Live test before the fix (hosted copy `michi-shell-8e0b56f270cb`, fresh Melbourne profile, 390 x 844, service worker blocked, no page errors): Garage "Add your own car" with 2010 / Testmake / Testmodel / Premium 95 / 8.5 L/100 km / 50 L / "My Ute" gave "My Ute (2010 Testmake Testmodel)ACTIVEYOUR CAR | Premium 95 · 8.5 L/100 km (your figure) · 50 L tank · about 588 km on a full tank | Edit | Remove". Plan to "Geelong City · Victoria 64.7 km": 73.5 km, about 50 min; "YOUR CAR | My Ute (2010 Testmake Testmodel) | Premium 95 · 8.5 L/100 km (your figure) · 50 L tank | Garage | Range on a full tank | 588 km | Fuel this drive uses | 6.2 L | One full tank covers this drive, arriving with about 43.8 L. | Cheapest 95 or 98 petrol on this route: 189.5 c/L at APCO Lara. The fuel this drive uses would cost about $11.84 at that price."
  - A second car "Thirsty" (25 L/100 km, 50 L tank, 200 km range) and a plan to "Mildura City · Victoria 475 km": 541 km, about 5 h 23 min; the alert dialog read "One tank is not enough | Your Thirsty (2010 Testmake Testmodel) holds 50 L and uses about 25.0 L/100 km (your figure), so a full tank goes about 200 km. The drive to Mildura is 541 km and uses 135.4 L of 95 or 98 petrol. | Koro Maps found 7 stations ... | Not now | Plan the stops", focus on "Plan the stops", Tab moved between "Plan the stops" and "Not now", Escape closed it and focus went back to "Close drive plan".
  - Fault found: the 7 stops were at 17, 28.1, 36.2, 68.8, 132, 244 and 440 km with tiny top-ups ("Put in 4.2 L", "Put in 2.8 L", "Put in 2.0 L", "Put in 8.2 L" ...). Cause in `client/src/data/fuel.ts` `planFuel`: when no station can finish the drive on one fill, it picked the cheapest station reachable on the fuel left, so a cheap station a few km ahead won, the car topped up to full, and the next cheap station a few km later won again.
  - Fix `client/src/data/fuel.ts`: when no station finishes the drive on one fill, the plan only stops at stations reached with the fuel down to the 15% reserve (the cheapest of those); if none is that far along, it fills to full at the furthest reachable station. New tests in `client/tests/fuel.test.ts` (both fail on the old code).
  - Tests: fuel 24 pass; carForm, navigation and offline also pass in the workflow; `npm run build` OK (`michi-shell-af6d3ca11039`) locally and in the workflow. Shipped with one-off workflow `p402-fuelstops.yml` (run 52321307448 success; fix commit `4c0268a`), then a `pages.yml` dispatch (run 52321478582 success).
  - Live check after the fix (`michi-shell-af6d3ca11039`, fresh Melbourne profile, same car and drive, 0 page errors): the dialog read "Koro Maps found 3 stations ..."; "Plan the stops" gave 3 stops: "1 Mobil Inglewood Roadhouse · Premium 98 222.9 c/L · 186 km along · Put in 46.5 L for $103.58", "2 Ampol Sea Lake · 231.9 c/L · 352 km along · Put in 41.6 L for $96.46", "3 APCO Mildura · 203.5 c/L · 540 km along · Open when you arrive (about 15:27) · Put in 7.8 L"; the car block read "One tank is not enough, so the plan adds 3 fuel stops on the way", route "541 km | about 5 h 23 min", focus on "Close drive plan". The one-tank Geelong case was checked before the fix only; the unit tests cover one-tank drives, where no code changed.
  - Not checked: "Not now" by tap, a changed departure time and opening hours in the stops, NSW drives with no price list live (unit test only), station detours, desktop width, phones, the iOS app, the offline copy.
- Pass 403, the start point controls on the drive plan and a fix for focus after Cancel in the search panel (28 Dec 2026, live `michi-shell-18403a9ff6f4`, code `346176d`): code change and tests.
  - Live test before the fix (hosted copy `michi-shell-af6d3ca11039`, fresh Melbourne profile, 390 x 844, service worker blocked, no page errors): plan to "Fitzroy Suburb · Victoria 2.0 km from you" gave 2.5 km, about 4 min and "START FROM | My location | Change | Start from this place instead". "Change" put focus in "Search for a start point" and left the plan as it was; "Carlton" gave "Carlton Suburb · Victoria 1.5 km", "The Carlton Club Nightclub, Melbourne 400 m" and more; picking Carlton gave "START FROM | Carlton | My location | Change | Start from this place instead" and "1.5 km | about 2 min", focus on "Close drive plan". The "My location" button put the start back to "My location" and the route back to "2.5 km | about 4 min".
  - "Start from this place instead" (by button and by keyboard Enter) closed the plan, showed "WHERE TO? | Cancel | Lucky Dip | A random new place near your past trips" and put focus in "Search for a destination". Searching "Carlton" gave "Carlton Suburb · Victoria 950 m"; the new plan read "Carlton | Suburb, Victoria · 950 m from Fitzroy | Back to results | ... | START FROM | Fitzroy | My location | Change | Start from this place instead | 1.5 km | about 2 min", focus on "Close drive plan".
  - Fault found: Cancel in the "Where to?" panel (and Escape in the empty search box) put keyboard focus on the page body. `clearSearch` put focus on the plan's close button when a plan stayed open, but not when no plan was open.
  - Fix `client/src/screens/MapScreen.tsx`: when `clearSearch` closes the search and no plan is open, it focuses the map area, as closing the plan does; with a plan still open, focus still goes to "Close drive plan".
  - Tests: carForm, fuel, navigation, offline and service-worker 84 pass; `npm run build` OK (`michi-shell-18403a9ff6f4`) locally and in the workflow. Shipped with one-off workflow `p403-searchfocus.yml` (run 52323098843 success; fix commit `346176d`), then a `pages.yml` dispatch (run 52323396687 success).
  - Live check after the fix (`michi-shell-18403a9ff6f4`, fresh Melbourne profile, 390 x 844, service worker blocked, 0 page errors): Escape in the search box and Cancel in the "Where to?" panel both put focus on "DIV Map" with the chips shown; the Fitzroy to Carlton plan read "Carlton | Suburb, Victoria · 950 m from Fitzroy | ... START FROM | Fitzroy | ... | 1.5 km | about 2 min"; "Back to results" then Cancel kept the plan open and moved focus to "Close drive plan".
  - Not checked: "Start from this place instead" with Walk, bike or Public transport selected, Change start by keyboard only, a chosen start across a page reload, desktop width, phones, the iOS app, the offline copy.
- Pass 404, the Public transport activity and the Public transport planner on a Box Hill trip (28 Dec 2026, live `michi-shell-18403a9ff6f4`): no fault found; no code changed.
  - Live test (fresh Melbourne profile, 390 x 844, service worker blocked, 0 page errors, Melbourne time about 02:20; console showed resource 404 responses, not investigated, seen before on the static hosted copy): plan to "Box Hill Suburb · Victoria 14.3 km from you" first with Car (15.8 km, about 17 min), then "Public transport" in the activity row: summary "about 3 h 16 min | arrive 05:35 | Leaves now at 02:19. Times are from the saved Weekday, 29 Dec 2026 timetable, not a live feed. Walking legs are straight-line estimates at 4.8 km/h, not footpath routes."; legs "Walk 710 m to Flinders Street Station | 02:21–02:30 · about 9 min", "Train Lilydale towards Lilydale Station | Board 05:02 at Flinders Street Station · get off 05:28 at Box Hill Station | 11 stops · 26 min · 14.1 km", "Walk 540 m to Box Hill | 05:28–05:35 · about 7 min"; "Walking 1.3 km | On board 14.1 km"; "Timetable: Public Transport Victoria / Department of Transport and Planning, GTFS Schedule (CC BY 4.0). No live delays."; footer "Invite friends to this trip".
  - Public transport planner from the map chip: "Public transport" chip gave "Public transport on" (aria-pressed true) and the chips row read "Add Home | Add Work | From: My location | Public transport on | Safety". Plan: "Public transport planner | Turn off | START FROM | My location | ... | about 3 h 12 min | arrive 05:35 | Leaves now at 02:23 ...", "Saved timetable | Live times are not connected on this relay, so this plan uses the saved timetable only.", and the steps list with the Lilydale chip and the same walk, train and walk legs.
  - Ticket: "TICKET | Adult | Concession | myki card | Up to $5.70 today | myki daily cap: $5.70 (weekday). Half price until 31 Dec 2026; from 1 Jan 2027 it is $11.40 on a weekday and $8.00 on a weekend. | Touch on before you board and touch off after you get off. ... | Fares: Transport Victoria - tickets and payments". "Concession" gave "Concession myki card | Up to $2.85 today | concession myki daily cap: $2.85 (weekday). ...", aria-pressed Adult=false and Concession=true; "Adult" switched it back.
  - Leave picker: "Departure date 29/12/2026", "Departure time 02:23"; "15 minutes earlier" was disabled; "15 minutes later" gave "02:39" and "about 2 h 56 min | arrive 05:35 | Leaves at 02:39 on Tue 29 Dec 2026. ..."; "Now" returned to "Leaves now at 02:24"; "Pick a date" opened the dialog "Choose departure date" (December 2026, focus "Tue 29 Dec 2026"), and Escape closed the calendar only, returning focus to "Pick a date". "Arrive by" switched the picker to "Arrival date and time" and "ARRIVE BY"; with 02:40 it showed "No public transport route arrives by 02:40 on Tue 29 Dec 2026 on the saved timetable, leaving after 02:25. Try a later arrival time."; "Arrival time" 06:00 gave the walk, train and walk plan arriving 05:35. "Turn off" returned the same trip to the Car plan (15.8 km, about 17 min).
  - Not checked: a weekend or public holiday date from the calendar, live relay times and cancelled or late notices (no relay on the hosted copy), the non-Victorian fares note, trams, buses and coaches, desktop width, phones, the iOS app, the offline copy.
- Pass 405, GPS track recording, saved tracks and GPX export in Victoria, and a fix for keyboard focus in the Tracks & GPS sheet (28 Dec 2026, live `michi-shell-c36a03c08a8a`, code `0d16cc1`): code change in `client/src/components/TrackSheet.tsx`; build and focused tests passed (92 tests: tracker, fuel, carForm, navigation, offline, service worker; no new test for the focus effects).
  - Fault found on the earlier live build `michi-shell-18403a9ff6f4`: Start recording, Pause and Resume, Finish, Discard, Rename, Save name and Delete replace the pressed button, so focus fell to the page body. From there Escape did not close the sheet (its Escape handler only runs for keys from inside the sheet), and the next Tab started at the top of the page.
  - Fix: focus follows the button that replaces the pressed one (Start recording gives Pause; Pause and Resume swap focus; Finish or Discard gives Start recording); Rename focuses the name field and Save name or Cancel returns focus to that track's Rename button; Delete returns focus to Start recording (or Close when a recording is running); a document-level Escape listener closes the sheet when focus is on the page body (same pattern as the Safety sheet), while Escape from inside the sheet is still stopped at the sheet.
  - Live test before the fix (fresh Melbourne profile with simulated moving GPS fixes, 390 x 844, service worker blocked, 0 page errors): the map button "Record a GPS track" opened "Tracks & GPS" with focus "Close tracks" and "No saved tracks yet"; recording showed "Time 0:02 Distance 40 m Climb 2 m Elevation 47 m Points 5 GPS fix 47 m high" and the map button became "Recording a track: open tracks"; Pause froze the numbers and said "Paused. Tap Resume to keep recording."; Resume continued to 190 m, 12 m climb, 18 points; Finish said 'Saved "Track 29 Dec 2026, 02:29".' with "Saved tracks (1)" and the row "29 Dec 2026, 02:29 · 190 m · about 1 min · 12 m climb"; Show on map changed to Hide on map and back; Rename to "Carlton test walk" worked; Export GPX downloaded "Carlton test walk.gpx" and said "Saved Carlton test walk.gpx to your downloads."; after reload the saved track was still listed; Delete said 'Deleted "Track 29 Dec 2026, 02:30".' and the list went empty with "No saved tracks yet"; an unfinished recording came back after reload paused with "The last recording was not finished. Tap Resume to keep going, or Finish to save it." and Discard said "Recording discarded."; Escape with focus on the body did not close the sheet.
  - Live test after the fix (same set-up): opening focused "Close tracks"; Start recording focused Pause; Pause focused Resume; Resume focused Pause; Finish focused "● Start recording"; Escape closed the sheet and returned focus to "Record a GPS track"; Rename focused the name field and Save name returned focus to Rename; Delete focused "● Start recording" and Escape closed the sheet, returning focus to the map button; with focus blurred to the page body while recording, Escape closed the sheet, returned focus to the recorder button and the recording pill stayed on the map.
  - Not checked: GPX file contents (the download was seen, not opened), real GPS hardware, screen wake lock, screen-locked background recording (iPhone app only), Delete and Discard with a real confirm dialog (confirm was auto-accepted in the test), phones, desktop width, the iOS app.
- Pass 406, the Safety sheet in Victoria (SOS start, countdown, active SOS, End SOS, code box and field guide) and a fix for keyboard focus when the view changes (28 Dec 2026, live `michi-shell-6b92808b6e51`, code `1fd389b` and `e09fa76`): code change in `client/src/screens/SafetySheet.tsx`; build and focused tests passed (77 tests: sos, fieldGuide, battery, navigation, offline, service worker; no new test for the focus effects).
  - Fault found on the earlier live build `michi-shell-c36a03c08a8a`: every view change removed the button that was pressed (SOS category, Open the guide, field guide rows, Back to home, End SOS, received code), and so did the End SOS confirm swap (End SOS to Keep SOS active and back). Focus fell to the page body, so the next Tab started at the top of the page. Escape still closed the sheet (document-level listener) but focus was lost.
  - Fix: after a view change or the Countdown Cancel, if focus is not inside the sheet, focus the Back button when the view has one, otherwise the sheet title (now `tabIndex={-1}`); on the End SOS confirm swap, focus "Keep SOS active" when the confirm opens and the End SOS button when it closes without ending the SOS. Nothing moves when focus is still inside the sheet, for example on Back.
  - Live test before the fix (fresh Melbourne profile, 390 x 844, service worker blocked, 0 page errors, position fixed at -37.8136, 144.9631 ±20 m): the Safety chip opened "Safety | Emergency SOS and the offline field guide | Call 000 | Emergency: police, fire, ambulance" with focus "Close safety"; SOS buttons "1 Snake bite", "2 Crash or injury", "3 Stranded or bogged", "4 Lost or off-track", "5 Medical, heat or water", "6 General - Starts after a 3-second ..."; battery presets "Auto (browser), Low (<20%), 20%, 50%, 100%"; "Got an SOS code?" with Open; "Friends and emergency contacts"; "Offline field guide".
  - SOS flows before the fix: "Snake bite" gave "SOS active · Snake bite", facts "Started Tue 29 Dec 2026 at 02:42 | Elapsed under 1 minute | Code expires Thu 31 Dec 2026 at 02:42 (in 48 h 0 min) | Position -37.81360, 144.96310 (±20 m) | Elevation about 33 m | Battery 85%", code "K1.AQFrMoNZ_b8CoAij9hwAIVUw"; the 50% preset gave "Battery 50% (preset)" and a new code; "Copy SOS code" said "Copied the SOS code." and the clipboard held the code; "Copy message" said "Copied the SOS message."; "General" counted down "General SOS starts in 3… | Cancel" with focus on Cancel, Cancel returned to home, and waiting started "SOS active · General". Focus was on BODY after each change.
  - Field guide and code box before the fix: "Field guide | Stored in the app, opens with no signal | ... 18 cards in 4 topics" with First aid ("6 cards"), Recovery and the track, Bushfire and weather, Signalling and survival; the "Snake or funnel-web bite" card showed its steps with "Start Snake bite SOS" and "Save card" (which changed to "Saved"); "hello" in "Got an SOS code?" gave "That is not a Koro Maps SOS code. Check the code and try again." (focus stayed on Open); End SOS showed "End this SOS? ... Keep SOS active | End SOS" with focus on BODY.
  - Live test after the fix (final build `michi-shell-6b92808b6e51`, same set-up, `navigator.share` removed in the test browser so the copy fallback runs): opening focused "Close safety"; "Snake bite" focused the heading "SOS active"; "Share SOS message" said "Copied the SOS message. Paste it into a message or email." and the clipboard held "SOS - Snake bite. I need help. ..."; "Open the ... guide" focused Back; Back focused the heading "SOS active"; End SOS focused "Keep SOS active"; "Keep SOS active" focused the End SOS button; confirming End SOS focused the heading "Safety". Pasting the copied code into "Got an SOS code?" gave "SOS received | Snake bite | ... Snake bite · sent under 1 minute ago ... Sent Tue 29 Dec 2026 at 03:01 | Status Active for 48 h 0 m ..." with focus on Back; Back focused the heading "Safety"; Escape closed the sheet and returned focus to the Safety chip. On the intermediate build `michi-shell-488206988802` the field guide, category, card and Back views focused Back, and cancelling the countdown focused the heading "Safety".
  - Not checked: the real relay and push alerts (no relay on the hosted copy), the real system share sheet (the test browser reported `navigator.share` as a function once and the click produced no notice and no clipboard change; with it removed the copy fallback worked), a resumed SOS after closing and reopening the app, the 48-hour expiry, breadcrumb trail updates, emergency contacts when signed in, phones, desktop width, the iOS app.
- Pass 407, the Map layers sheet in Victoria (4WD tracks, contour lines, terrain shading, grade legend, elevation and saved choices) and a fix for keyboard focus after Try again (28 Dec 2026, live `michi-shell-e4105f68da3b`, code `8bf3fed`): code change in `client/src/components/LayersSheet.tsx`; build and focused tests passed (tracks4wd, offline, navigation, perf, service worker; no new test for the focus effects).
  - Fault found on the earlier live build `michi-shell-6b92808b6e51`: when loading the 4WD track data or the terrain data failed and the user pressed "Try again", the button disappeared as the retry started, so keyboard focus fell to the page body. If the retry failed again, the note and Try again button came back above the lost focus.
  - Fix: when a retry starts after an error, if focus is not inside the sheet, move it to that layer's switch (4WD tracks for the track data, Terrain shading for the terrain data). If the retry fails again, the note and Try again button sit directly below that switch.
  - Live test before the fix (fresh Melbourne profile, 390 x 844, service worker blocked, 0 page errors): the "Map layers" button opened "Map layers | Tracks, contours and terrain from open data. Saved on this device for offline use. On phones all three start off to keep panning smooth; turn on what you need." with focus "Close map layers" and switches ON,ON,ON (a narrow desktop window is not treated as a phone); rows for 4WD tracks and grades ("Fire trails and unsealed roads coloured by grade 1–5, from zoom 10. Dashes mark 4WD-only tracks, amber dots seasonal closures, dashed grey closed tracks, and dots are gates."), Contour lines ("A line every 100 m; thicker index lines every 500 m.") and Terrain shading ("Shaded relief from a 250 m elevation grid, lit from the north-west."); legend "4WD TRACK GRADE" with "Grade 1 · easy, 2WD", "Grade 2 · unsealed, 2WD in dry", "Grade 3 · 4WD recommended", "Grade 4 · 4WD only", "Grade 5 · difficult, 4WD only", "Unrated track", "4WD only (dashed overlay)", "Seasonal closure", "Closed to public vehicles", "Gate: red locked or private, amber seasonal, pale other"; "Elevation at the map centre: 144 m."; sources "Tracks: © OpenStreetMap contributors (ODbL). Terrain: Mapzen terrain tiles (SRTM, ASTER GDEM, GMTED2010 and other open sources), Amazon Open Data. ...".
  - Toggles and saved choices before the fix: each toggle kept focus on its switch; toggling 4WD tracks off and reloading kept off,ON,ON; toggling it back on worked. On a touch profile (hasTouch, coarse pointer, 390 x 844) all three switches started off with no saved value; turning all three on saved true/true/true, and after reload they stayed ON,ON,ON.
  - Error state before the fix (fixture requests for victoria-4wd, victoria-contours and victoria-elevation blocked): notes "Could not load the 4WD track data. Check the connection, then try again. Try again" and "Could not load the terrain data. Check the connection, then try again. Try again"; elevation "Elevation at the map centre: not available here."; pressing the first "Try again" cleared the 4WD note after loading but focus fell to BODY; pressing the second cleared the terrain note and focus fell to BODY again.
  - Live test after the fix (same set-up, fixtures blocked at first): the same two notes and "not available here."; pressing "Try again" for the 4WD tracks focused the 4WD tracks switch (`layer-tracks-label`) and cleared that note; pressing "Try again" for the terrain focused the Terrain shading switch (`layer-hillshade-label`) and cleared the remaining note; Escape closed the sheet and returned focus to "Map layers".
  - Note, not a fault: while the sheet stayed open after the terrain retry succeeded, the line still read "Elevation at the map centre: not available here."; closing and reopening the sheet showed "Elevation at the map centre: 144 m." (the elevation is read when the panel opens).
  - Not checked: the map drawing of the 4WD tracks, contour lines and terrain shading on screen (the canvas was not viewed), the offline copy loading the layers, phones, desktop width, the iOS app.
- Pass 408, Home and Work saved places in Victoria and a fix for keyboard focus after removing one (28 Dec 2026, live `michi-shell-28267256d9b4`, code `d5b2348`): code change in `client/src/screens/MapScreen.tsx`; build and focused tests passed (navigation, offline, sync, group, service worker; no new test for the focus change).
  - Fault found on the earlier live build `michi-shell-e4105f68da3b`: pressing the remove button next to Home or Work (`Remove Home (Fitzroy)`, `Remove Work (Docklands)`) unmounted that button, so keyboard focus fell to the page body. The next Tab started at the top of the page.
  - Fix: after a saved place is removed, focus moves to the "Add Home" or "Add Work" chip that takes its place in the chip row.
  - Live test before the fix (fresh Melbourne profile, 390 x 844, service worker blocked, 0 page errors, position fixed at Carlton): the chip row read "Add Home | Add Work | From: My location | Public transport | Safety". "Add Home" focused the search box with placeholder "Search for your home"; "Fitzroy" gave "Fitzroy Suburb · Victoria 2.0 km"; the pick opened the plan "Fitzroy | Suburb, Victoria · 2.0 km from you", and Escape closed it with the chip row "Home | Add Work | ..." and focus on the map. The place was saved as `michi.places.v1` with home Fitzroy (suburb, -37.80104, 144.97926) and work null, and survived a reload. The Home chip opened a plan to Fitzroy. "Add Work" used placeholder "Search for your work"; "Docklands" opened "Docklands | Suburb, Victoria · 2.1 km from you"; after closing, the row read "Home | Work | ..." with buttons "Remove Home (Fitzroy)" and "Remove Work (Docklands)". Escape during "Add Home" before picking a result left the chips unchanged (focus on the map). Removing Home left "Add Home | Work | ..." but focus fell to BODY; removing Work left "Home | Add Work | ..." and focus fell to BODY again. After a reload the remaining saved chip stayed.
  - Live test after the fix (final build `michi-shell-28267256d9b4`, same set-up): with Home and Work saved, removing Home left "Add Home | Work | ..." and focused the "Add Home" chip (still focused 1.2 s later); removing Work left "Add Home | Add Work | ..." and focused the "Add Work" chip. Pressing Enter on that chip opened the search with placeholder "Search for your work" and focus in the search box; Escape closed the search, left the chips unchanged and put focus back on the map.
  - Not checked: syncing saved places to an account (no relay on the hosted copy), signed-in overwrite or merge, invite links or group drives that use saved places, phones, desktop width, the iOS app.
- Pass 409, Lucky Dip in Victoria (28 Dec 2026, live `michi-shell-28267256d9b4`): no fault found; no code changed.
  - Live test (fresh Melbourne profile at Carlton, 390 x 844, service worker blocked, 0 page errors, hosted copy with no relay):
  - Tapping the search box showed one suggestion: "Lucky Dip, A random new place near your past trips".
  - Fresh profile: the dialog title "Lucky Dip" showed "Lucky Dip finds a new place near one of your past trips. Plan a trip to a place first, then come back and spin." with one button, Close, and focus on it. Escape closed the dialog, returned focus to the search box and left the suggestions open.
  - Planned a trip to Ballarat ("Ballarat | City, Victoria · 101 km from you") and closed the plan. The trip was saved in `michi.visits.v1` (Ballarat, town, city, count 1) and focus went back to the map.
  - Opened Lucky Dip again: "Brown Hill, Town · Suburb, New place, 3.7 km from Ballarat, which you planned before." with buttons Close, Spin again and Plan trip, and focus on Plan trip.
  - Spin again gave "Rutherford Park, Town · Village, New place, 27.2 km from Ballarat, which you planned before." and focus stayed on Spin again.
  - Plan trip opened the plan "Rutherford Park | Village, Victoria · 99.5 km from you" with focus on Close drive plan; Escape closed the plan and put focus on the map. The trip list then held Rutherford Park and Ballarat (count 2).
  - Escape from the dialog with a pick showed the search box with focus and the suggestions open.
  - With two saved trips before load (Ballarat and Fitzroy): the first pick was Talbot ("New place, 45.8 km from Ballarat, which you planned before."). Six spins gave Alfredton, Sassafras, Smythesdale, Bayswater North, Dunnstown and Craigieburn. No two picks in a row were the same, no saved trip was offered, and focus stayed on Spin again. A tap on the dark overlay closed the dialog and returned focus to the search box.
  - Not checked: Escape while the first pick is still loading (the pick arrived before the key press), a profile where every nearby place has been visited (no pick to show), a blocked shop list, phones, desktop width, the iOS app.
