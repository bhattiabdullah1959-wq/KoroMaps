# What users hate, what is missing, what is unsolved

Based on the 49 public quotes in `replica/reviews.csv` and the summary in `replica/feedback.md`.
These are user opinions, not measured usage facts. "Michi today" describes the web app in this
repository on 17 Dec 2026.

## 1. What users hate

1. **Routes that feel wrong, long or wasteful.** 14 of 49 quotes. Users report detours,
   U-turns, strange countryside routes, ignored "avoid tolls" settings and routes that change
   without a clear reason.
2. **Apps that limit or reorder stops.** 12 of 49 quotes. Waze allows one stop, Google Maps
   stops at 10 points, Organic Maps reorders stops, Apple Maps drops stops in walking mode,
   OsmAnd makes routes hard to build, and CoMaps gives no easy way back to results.
3. **Search that cannot find the exact name or address.** 9 of 49 quotes. Users report failed
   house-number search, the wrong town with a similar address, missing exact matches, and no
   "back to results" path.
4. **Offline maps that do not really work offline.** 4 of 49 quotes. Search and navigation stop
   when the network is missing, even when maps were saved.
5. **Closures, lanes and traffic data that are wrong or missing.** 5 of 49 quotes across four
   small themes. Examples: closed roads, unsafe lane prompts, wrong travel times.
6. **Ads and promoted places.** 2 of 49 quotes. A searched place can sit below sponsored results.
7. **Distraction and phone cost.** 2 of 49 quotes. One quote is about pop-ups during driving;
   one is about battery drain.

## 2. What is missing on Michi

- **Ordered multi-stop routes were missing.** This was the largest gap between the complaints
  and Michi, because the complaints name a clear, common task.
- **Stops could not be shared in an invite.** An invite link carried only one destination.
- **No guard for an out-of-date route result.** A slow plan could overwrite a newer choice.

## 3. What is unsolved or out of scope

- **Live traffic, temporary closures and roadworks.** Michi uses saved OpenStreetMap roads and
  timetable data. It has no live feed, so route time can be wrong in traffic or when a road is
  closed.
- **Lane guidance and turn-by-turn navigation.** The web app is a route planner. It does not
  show a lane strip or spoken turn prompts. A live GPS speedometer is not present.
- **General business and category search.** Search covers streets, addresses, places and trails.
  It is not a full business directory, so "restaurant near me" or "gas station" search is not
  solved. The fuel planner does find stations with published prices along a drive.
- **Stop limit.** Ordered stops are capped at 20. Some users asked for no limit. Michi now
  allows more than Waze (1) and Google Maps (10), but the cap is still real.
- **Victoria only.** Data and coverage stop at the Victorian border.
- **No live OS notification tap test on a physical phone, and no iOS IPA here.** The web Push
  flow and the unsigned-IPA workflow exist, but this VM cannot compile Swift or observe a real
  phone notification tap. The iOS tree also lacks the newer web features, including multi-stop.

## 4. Top fixes in order

1. **Ordered multi-stop routes (done).** Add stops one at a time, show them numbered, remove a
   stop, keep the order the user chose, draw waypoint pins, and use a 20-stop cap
   (`MAX_ROUTE_STOPS=20`). Works for car, mountain bike, road bike, walk and public transport.
2. **Share stops in invite links (done).** Invite payload version 4 carries ordered stops. The
   relay validates the shape and size (up to 20 stops, URL and payload length limits). Old
   v1, v2 and v3 links still decode. Legacy links without stops still open as one destination.
3. **Stop a slow old plan from overwriting a newer one (done).** A request sequence number
   discards late results after the user changes mode, destination or stops.
4. **Make "Add stop" results clickable (done).** Browser test found the results list opened
   behind the open drive sheet. The results layer now sits above the sheet.
5. **Wrong straight-line shortcuts in bike and walk routes (done).** Candidate nodes could make
   `routeFast(B,D)` skip a nearby required stop `C`. The search now uses a 250 m candidate
   margin plus the same start/end nodes as normal routing. A regression test covers the
   straight-path case.
6. **Zero-distance routes returned a fake distance (done).** A same-point route returned
   90.99 m and 6.55 s. It now returns 0 m and 0 s, and `formatDuration(0)` shows "0 min".
7. **Fuel planner could silently stop after 32 fills (done).** The loop guard was too small.
   The planner now checks the destination after the loop and reports failure instead of
   returning a partial list.
8. **Public transport stops and midnight rollover (done).** Multi-stop transit chains legs
   between stops, names the failing stop in an error, and moves to the next day when a leg
   crosses midnight.
9. **Stress tests (done).** Tests cover ordered synthetic and real routes, 20-stop loops,
   duplicate and zero-length stops, more than 32 fuel fills, fuel gaps, multi-stop transit
   with midnight rollover, v4 invite limits and malformed input, plus long, punctuated and
   empty address queries.

## 5. Positioning angle

> **Keep your stops in your order, offline.**

Michi is a self-hosted, open-data route planner for Victoria. It keeps up to 20 stops in the
order you add them, works offline after one visit, shows no ads, and needs no account. It is
for people who are tired of Waze's one-stop limit, Google Maps' 10-stop limit and promoted
places, and apps that reorder stops for them.

Use this angle with one limit in the same breath: Michi has no live traffic or road-closure
data, and it covers Victoria only. The quote evidence supports the stop-order and no-ads parts.
It does not support a claim that Michi has better live traffic.

## 6. Evidence-to-fix map

| Complaint from users | Evidence in `reviews.csv` | Michi change in this pass |
| --- | --- | --- |
| One-stop or 10-stop caps | Waze 26 May 2025; Google Support 10 Apr 2025 and 26 Jun 2024; Reddit 4 Oct 2025 | Ordered stops up to 20 |
| Stops reordered or lost when editing | Organic Maps GitHub 7213 and discussion 6715; CoMaps Codeberg 584; Apple Support 255373644 | User order kept; add/remove works; walking and transit keep stops |
| Stops missing from a shared route | No direct quote in this sample; follows from the stop-limit complaints | Invite v4 carries stops; relay validates them |
| Wrong or odd routes | 14 routing quotes | 250 m candidate fix for bike/walk; zero-length fix; no live traffic or closures claimed |
| Exact address search fails | Organic Maps App Store 09/08/2025; CoMaps HN post; OsmAnd GitHub 18924 | Already improved in the prior pass; new stress tests for long, punctuated and empty queries |
| Offline maps do not work | Google Support 24 Aug 2026; Apple Support 25 Sep 2023; Waze Play 29 Jun 2026 | Already offline-first; groups and accounts still need the internet |
| Ads take the first tap | Reddit r/GoogleMaps 5 Feb 2025 and 10 May 2025 | No ads or promoted places |
