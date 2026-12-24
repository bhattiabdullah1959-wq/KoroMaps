# Public transport mode — fix plan (build order)

Based on the 50 quotes in `replica/pt-reviews.csv` and the analysis in `replica/pt-feedback.md`.
Each item: what to build, size, which file area in Michi, and the evidence. The "Status in Michi" lines are left for the developer to fill in and tick; nothing is ticked here.

## Checklist

- [ ] **PT-1. Public transport mode switch (S).**
  A switch in settings: "Public transport mode". Stored on the device. When on, the home screen is a public transport planner: a destination opens the public transport plan as the default mode, car, bike, fuel and garage parts are hidden, and the sheet title reads "Public transport plan". A small chip on the map shows the mode state and lets the user switch back. Where: a small preference module, the settings/account sheet, the activity row and the plan sheet.
  Evidence: the whole sample is about dedicated planners; a car app with a tab for trains does not fill this role.
  Status in Michi: 

- [ ] **PT-2. Live or scheduled badge on every ride leg (S).**
  Each ride leg shows one badge: `Live` when the live check matched a real departure for that leg, `Running N min late`, `Running N min early`, `Cancelled`, `Delayed (as scheduled)` when the live feed gives no estimate, or `Saved timetable`. Walking legs do not need a badge.
  Evidence: 20 of 50 quotes, 6 products ("Even when a train is delayed or cancelled, its rarely updated on the app"; "these markers are merely computer programmed … breach of trust"; "still surfaces it as a primary suggestion").
  Status in Michi: 

- [ ] **PT-3. Day and date next to the departure time (S).**
  The plan header says e.g. "Leave now · Tue 24 Dec 2026" or "Leave at 08:15 on Tue 24 Dec 2026", plus the day type (weekday, Saturday, Sunday). Outside the saved timetable window the existing warning stays.
  Evidence: "If it's Sunday … it will show you buses on Monday, without telling you that they do not run on Sunday, without even showing a date".
  Status in Michi: 

- [ ] **PT-4. Honest live check through the relay (M).**
  Relay endpoint `GET /api/ptv/live` that uses a PTV Timetable API v3 key from the environment (`PTV_DEV_ID`, `PTV_API_KEY`). It finds stops near the plan's boarding stop by coordinate, asks v3 for the next departures (signed with HMAC-SHA1), and returns scheduled and estimated times, cancellation flags and platform. The app matches those departures to its plan legs by stop, line short name and scheduled time. When the relay has no key, when the relay is not reachable, or when the user is offline, the app prints: "Live check not connected: times are the saved timetable, not live." Never a guessed delay.
  Evidence: PTV "service was good" even with disruptions; the feed shapes are public in the PTV docs. Not verifiable here without a key.
  Status in Michi: 

- [ ] **PT-5. Ticket and fare card (S).**
  Shown in the plan: myki Zone 1+2 daily cap for today (weekday $5.70, weekend or public holiday $4.00 until 31 Dec 2026; weekday $11.40, weekend $8.00 from 1 Jan 2027), concession about half, V/Line coach needs a paper ticket or eTicket, Free Tram Zone note when every ride is a tram inside the zone, and a line with the source and date (transport.vic.gov.au). No payment.
  Evidence: wrong-fares quote (Rome2rio), the question the current planner leaves open.
  Status in Michi: 

- [ ] **PT-6. Cancellations and delays on the leg they affect (S).**
  With PT-2 and PT-4: a cancelled leg is marked `Cancelled` above the steps with the line colour kept, so the user can look for the next one; a delay is shown as minutes on that leg and added to "arrive" only when the live check matched it.
  Evidence: "Trains show up as on time when there's works happening and stations are closed"; Transit cancelled-bus quote.
  Status in Michi: 

- [ ] **PT-7. Offline and no-feed fallback (S).**
  The planner works with the saved timetable when offline; the live check never blocks the plan; the caption and badges say the times are scheduled.
  Evidence: "Citymapper doesn't work well offline"; "please try to get internet" loop-update complaint.
  Status in Michi: 

- [ ] **PT-8. Walking time inside the total, stated (S).**
  The total time and arrival time include the walking legs (already true in the planner). Print "includes N min walking".
  Evidence: "Google Maps simply omits the walk time and incorrectly tells you the journey takes 14 minutes".
  Status in Michi: 

- [ ] **PT-9. No ads, no account, no paywall, no timed pop-ups (S — kept that way).**
  The public transport mode works signed out. No ad slot, no subscription, no modal on a timer. Live guidance/voice stays off for public transport.
  Evidence: 7 ads quotes; "Bus only, Train only and Audio directions have now been put under a paywall"; forced sign-outs quote.
  Status in Michi: 

- [ ] **PT-10. Low battery use (S — kept that way).**
  No background location watch, no GPS tracking, no polling loop. One live check per plan or departure-time change, with a relay-side cache of 30 s.
  Evidence: 3 battery quotes (Citymapper, Transit, Moovit).
  Status in Michi: 

- [ ] **PT-11. Accessibility of the planner (S).**
  The step list uses a real list with text labels (no colour-only meaning): the badge text says Live, Late, Cancelled or Saved timetable; line chips carry the line number as text; touch targets at least 44 px.
  Evidence: "accessibility and alerts are regarded as very 2nd rate citizens on other apps".
  Status in Michi: the step list is an `<ol aria-label="Public transport steps">` with text badges (Live, Saved timetable, line chip text); the Leave at / Arrive by switch and the Adult / Concession switch are 44 px high, and the fares link is a 44 px target (measured in the browser at 390 px wide on 24 Dec 2026). Not checked on a real phone.

## Later (not in this pass)

- Service alerts feed (GTFS-R service alerts for metro train and tram; v3 `/v3/disruptions`) shown as a notice row. Needs a PTV key; no bus or V/Line alerts feed exists.
- Vehicle positions on the map. Held back on purpose: the reviews show moving markers are called deceptive when the data lags.
- A departures board for one stop (next 6 departures) outside a plan.
- ~~Timetable refresh in the monthly workflow~~ — done in pass 83: the monthly full rebuild runs `scripts/build-pt-fixture.py` (PTV GTFS ZIP, 277.8 MiB). Run 51504630717 rebuilt it to 1,091 routes and a window of 17 Dec 2026 – 21 Mar 2027.

## Positioning angle

For people in Victoria who cannot tell whether a departure time in a transport app is live or just the timetable, Michi's public transport mode shows every leg as Live or Saved timetable, prints the day, date and source of every time, and gives the ticket answer on the same screen, with no ads, no account and no paywall.
Evidence: 50 quotes, 8 source sites, 7 products; unreliable live departures 20 quotes across 6 products.


## Status in Michi

- [x] Live vs scheduled badge per leg: a ride is marked Live only when the PTV check matched it (relay `GET /api/ptv/live`, `applyLive` in `client/src/data/ptlive.ts`); otherwise it says "Not in the live feed" or the plan says "Saved timetable".
- [x] Day and date on every plan: "Leaves now at 13:42" plus the plan caption names the saved day type, and the date picker holds the chosen date.
- [x] Cancellations and delays shown plainly: a cancelled ride is struck through with a red notice, a late ride shows "Live: N min late, now HH:MM", and the summary carries a note.
- [x] Say when live data is not available: no relay, no PTV key, offline, or a failed check each show their own message instead of guessing.
- [x] Ticket card: myki daily cap for the travel day (half price until 31 Dec 2026, new caps from 1 Jan 2027), Victorian public holidays on the weekend cap (2026–27 dates built in), an Adult / Concession switch at half the adult cap, Free Tram Zone, V/Line paper-ticket rule, link to Transport Victoria (source checked December 2026). Checked in the browser on 25 Dec 2026: adult $4.00, concession $2.00.
- [x] "Arrive by": the date and time can be the latest arrival instead of the departure (`planArriveByTransit` in `client/src/data/transit.ts`, the Leave at / Arrive by switch on the picker). Checked in the browser on 24 Dec 2026: Geelong arrive by 18:00 leaves 16:33 and arrives 17:56; arrive by 16:16 (4 minutes ahead) says nothing arrives in time.
- [x] Timetable rebuilt monthly by the page workflow; the saved window follows the newest PTV GTFS feed (17 Dec 2026 – 21 Mar 2027 after run 51504630717), and a date outside it plans with a note.
- [x] No ads, no account needed, no paywall: public transport mode works signed out.
- [x] Works offline from the saved timetable; the live check is skipped and the plan says so.
- [x] Walking time is part of the total: every leg, including the walk at both ends, is in the summary time.
- [x] Battery: no background tracking or polling; one live request per plan while the planner is open.

Not built from the list: real-time vehicle positions on the map, service-alert text from PTV (the relay returns departures only), and the native iOS app (it has no public transport mode, live check or ticket card). The live check against a real PTV key is still untested: no key is available here.
