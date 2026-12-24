# What users hate about public transport apps — feedback summary

Researched 24 Dec 2026 by reading public review pages. The 50 quotes are saved verbatim with their URLs in `replica/pt-reviews.csv`. Products covered: PTV app (Public Transport Victoria, the official Victorian app), Citymapper, Transit (Transit App), Moovit, Google Maps transit directions, Rome2rio and TripGo.

Sample: **50 quotes** across **8 source sites**: Google Play (13), Apple App Store AU and US (17), Reddit (9: r/MelbourneTrains 4, and one each in r/london, r/LondonTravel, r/transit, r/TTC, r/Adelaide), Hacker News (5), Trustpilot (3), the PTV community forum (1), MWM (1), AppBrain (1). By product: PTV app 12 (11 in listings, 1 in the PTV forum), Citymapper 9, Transit 8, Moovit 7, Google Maps 5, Rome2rio 5, TripGo 4.

These are public complaints, not a representative survey. They show what some users say, not how many users feel that way. Quotes keep the original spelling. Many Google Play and App Store entries did not show a star rating or a full date; those fields are blank or kept as displayed ("10 Nov (year not shown)", "2y ago"). The Apple customer-review RSS endpoints returned HTTP 200 but could not be read; the "see-all=reviews" pages were used instead. One Reddit thread was behind a "Prove your humanity" page and was not used.

Themes are counted the way the researcher coded the 50 quotes; a quote can sit in more than one theme.

## What people complain about most

| Theme | Quotes | Products with a quote | Example complaint |
| --- | ---: | --- | --- |
| Unreliable live departures, ETAs, tracking; "ghost" buses and trains | 20 | PTV app, Citymapper, Transit, Moovit, Google Maps, Rome2rio | "the app has never been accurate the last few months! there's always trains that are actually running at stations but never updated on the app!" |
| Broken or odd journey planning, missing services | 15 | PTV app, Citymapper, Transit, Moovit, Google Maps, Rome2rio, TripGo | "the app no longer shows all the trains. Sometimes they're not there at all" |
| Outdated timetable or stale advisories | 7 | PTV app, Citymapper, Moovit, TripGo | "the times displayed in the PTV app are out by a few minutes vs the timetables at bus stops" |
| Intrusive ads | 7 | Moovit (6), Rome2rio (1) | "a full screen popup ad every couple minutes is kind of ridiculous" |
| Missing disruption, closure or alert info | 5 | PTV app, Citymapper, Google Maps | "PTV ap said service was 'good', and listed no relevant disruptions…but the PTV website did!" |
| Battery drain | 3 | Citymapper, Transit, Moovit | "50% battery usage since my last charge, almost ALL in the bg" |
| Crashes | 2 | Transit, TripGo | "Every time I open the app, 5 seconds later the app fully crashes." |
| Accessibility | 2 | Citymapper, Moovit | "accessibility and alerts are regarded as very 2nd rate citizens on other apps" |
| Offline failure | 1 | Citymapper | "Citymapper doesn't work well offline." Thin. |
| Paywalled basic features | 1 | Citymapper | "Bus only, Train only and Audio directions have now been put under a paywall." Thin. |
| Missing regional trains and buses | 1 | Transit | "could you possibly look into adding regional trains and buses in Australia please?" Thin. |
| Wrong fares or prices | 1 | Rome2rio | "the bus prices are way off - it was never ever that cheap." Thin. |

## 1. What they hate

1. **Times that look live but are wrong, or a timetable shown as fact.** 20 of 50 quotes, six products — the largest theme by far. Three sub-problems: (a) an app shows a scheduled time as if it were live; (b) live data is missing (a cancelled service, a late bus, a train that is not on the app at all); (c) the number jumps around (6 min, then 8 min, then missed).
   - PTV app: "Even when a train is delayed or cancelled, its rarely updated on the app" (Google Play, 15 Dec 2026)
   - PTV app: "the app regularly defaults to the time of the next service (in 30 minutes time) when the service I am waiting for is delayed" (App Store)
   - Citymapper: "these markers are merely computer programmed and not actually indicators of where the bus is … I find this feature a bit deceptive and a breach of trust." (App Store, 14 Jan 2025)
   - Transit: "Transit knows the next scheduled bus two minutes away isn't \"live\" (icons are different) but still surfaces it as a primary suggestion" (Hacker News, 16 Mar 2023)
2. **Plans that are wrong, missing services, or change between visits.** 15 of 50, seven products.
   - PTV app: "a simple, direct train trip I do regularly … the app no longer shows all the trains." (App Store, 15 June)
   - Moovit: "it told me to leave at 9:12 am. But as I got ready and left my home at 9:12 am, I went on the app again and it completely showed a different list of routes" (App Store, 14 Dec 2024)
   - Rome2rio: "Shows „direct“ connections that simply do NOT exist" (Trustpilot, 11 Sep 2026)
3. **An outdated timetable or advisories with the wrong date.** 7 of 50.
   - PTV app: "If it's Sunday and you try to get somewhere, it will show you buses on Monday, without telling you that they do not run on Sunday, without even showing a date to the service." (Google Play, 8 Aug 2026)
   - PTV community forum: "the times displayed in the PTV app are out by a few minutes vs the timetables at bus stops" (5 Mar 2026)
4. **Ads.** 7 of 50, Moovit and Rome2rio.
   - Moovit: "the ads are way too frequent, popping in random steps, covering the entire screen, and each ad has a different closing button, some very small." (Google Play, 27 Jan 2025)
   - Moovit: "I've missed stops multiple times during those 2-5 seconds. The X's to close the ads are also never in the same spot." (App Store, 18 Nov 2021)
5. **No clear disruption or closure info.** 5 of 50.
   - PTV app: "No ability to show rail replacement buses." (Google Play, 20 Feb 2025)
   - Citymapper: "a fair few bus stops on the major routes were closed … and Citymapper didn't have this updated info." (Reddit r/LondonTravel, 28 Jul 2026)
6. **Phone cost and reliability: battery, crashes.** 5 of 50 across two small themes.
   - Citymapper: "50% battery usage since my last charge, almost ALL in the bg" (Google Play, 9 Dec 2026)
   - Transit: "Every time I open the app, 5 seconds later the app fully crashes." (Google Play, 21 Apr 2026)

## 2. What is missing

- **A plain label on every time: live or scheduled.** Users ask for it by name: Transit shows different icons but "still surfaces it as a primary suggestion"; Citymapper users call the moving markers deceptive.
- **The day and date that the timetable applies to**, so a Sunday query cannot quietly show Monday buses.
- **A ticket answer**: which ticket, which cap, what a V/Line coach needs. Near-misses in the sample: one wrong-fares quote (Rome2rio), one paywall quote (Citymapper).
- **Disruption and replacement-bus info shown where the plan is**, not on a different website.
- **Walking time inside the total.** Google Maps: "Google Maps simply omits the walk time and incorrectly tells you the journey takes 14 minutes - making you late." (Hacker News, 21 Apr 2024)
- **Real regional coverage** (Transit: "could you possibly look into adding regional trains and buses in Australia please?").
- **Accessible, calm screens**: no ad covering the timetable; text that screen readers can follow.

## 3. What is unsolved

- **Live data that is complete and never pretends.** No app in the sample solved it; some users say the operator's own GPS feed is the weak point. Michi can only be honest about what it has: scheduled times from the saved timetable, live estimates only when the live feed returns a matching departure.
- **Vehicle position maps people can trust.** Out of scope for this pass; showing a bus on a map is exactly the feature users called deceptive when it lags.
- **Replacement buses and planned works.** Only as good as the alert feed.
- **Fares across a changing rule set.** The half-price period ends 1 Jan 2027; a fixed number in an app goes stale silently. Michi dates every fare line and links to PTV.
- **Apps that track in the background.** Michi does not track; battery complaints do not apply, but so does live "where is my bus" tracking.

## Top fixes in order (evidence × cheapness)

1. **Live or scheduled, never blurred** (size S). Every ride leg carries a badge: `Live` (from the live check), `Running N min late`, `Running N min early`, `Cancelled`, or `Saved timetable`. Evidence: 20 quotes, six products.
2. **Day and date of the timetable on the plan, always** (size S, already partly there: "Times are from the saved {day} timetable", `dayLabel` with date, `dateNote` outside the window). Put the day and date next to the departure time, not only in the caption. Evidence: Lachlan Loveberry, Soren Lange.
3. **Say plainly when live data is not there** (size S). When offline, no relay, or the relay has no PTV key: one caption "Live check not connected: times are the saved timetable, not live." Never show a made-up delay. Evidence: Citymapper "breach of trust", PTV "service was good" quote.
4. **Ticket card** (size S). myki Zone 1+2 cap for today (weekday $5.70 / weekend $4.00 until 31 Dec 2026; $11.40 / $8.00 from 1 Jan 2027), concession about half, V/Line coach needs a paper ticket or eTicket, Free Tram Zone note when the plan is tram only inside the zone. Source and date printed. Evidence: 1 wrong-fares quote, 1 paywall quote; it is the question the planner does not answer yet.
5. **A real public transport mode in settings** (size M). One switch turns the app into a public transport planner: destination search leads to the public transport plan by default, car, bike, fuel and garage parts are hidden, the sheet is titled "Public transport plan". Evidence: the whole sample is about dedicated planners; a car app with a small tab does not do the job.
6. **Cancellations and delays shown on the leg they affect** (size S, with the relay live check). `Cancelled` in red on the leg, platform or stop note when the feed gives one. Evidence: PTV "Trains show up as on time when there's works happening", Transit cancelled-bus quote.
7. **No ads, no account, no paywall, no pop-ups on a timer** (size S — it is the starting point of Michi). Evidence: 7 ads quotes, 1 paywall quote, forced sign-outs quote.
8. **Offline plan still works** (size S). The saved timetable and the service worker already work offline; the planner must say "Saved timetable" and keep working with no network, and must not block on the live check. Evidence: "Citymapper doesn't work well offline", "please try to get internet" (TripGo).
9. **Walk time inside the total, and the total shown as "leave by" → "arrive"** (size S). The total already includes walking legs (the plan's arrival time is the end of the last leg). Keep it, and print "walking included". Evidence: Google Maps walk-time quote.
10. **Low battery use** (size S). No background location, no GPS watch, no timed pop-ups; the live check runs only when the plan is open and online. Evidence: 3 quotes (Citymapper, Transit, Moovit).

## Positioning angle

For people in Victoria who cannot tell whether a departure time in a transport app is live or just the timetable,
Michi's public transport mode shows every leg as Live or Saved timetable, prints the day, date and source of every time, and gives the ticket answer on the same screen, with no ads, no account and no paywall.
Evidence: unreliable live departures (20 of 50 quotes, 6 products), ads (7, Moovit and Rome2rio), outdated timetable (7), missing disruption info (5), all in `replica/pt-reviews.csv`.

Alternatives considered: (1) an offline-first planner with no live claims at all — honest but weaker; (2) a live-first planner — not buildable without every user's own PTV key. The recommended angle is the mixed plan above, because the live check can be switched on when a key exists and is honest when it is not.

## Notes

- No app was copied. The reviewed apps were read for patterns and complaints only; no code, layout, logo, colour or copy from them is used.
- These quotes are research, not testimonials. They must not be placed on the Michi site or in its listings.
- Ratings are shown only where the page showed a star value (rows with 1, 2 or "2 (changed from 3 in review)").
