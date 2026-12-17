# User complaints about map apps — feedback summary

Researched 17 Dec 2026 from public reviews and issue threads. The 49 quotes are saved with
their URLs in `replica/reviews.csv`. Products covered: Google Maps, Apple Maps, Waze,
Organic Maps, OsmAnd, CoMaps and Magic Earth.

These are public complaints, not a representative survey. They show what some users say,
not how many users feel that way. Quotes keep the original spelling. Some App Store reviews
show only day and month, so the year is marked "not shown".

## What people complain about most

| Theme | Quotes | Products with a quote | Example complaint | Michi today |
| --- | ---: | --- | --- | --- |
| Wrong, long or strange routes | 14 | Google Maps, Apple Maps, Waze, Organic Maps | "sometimes it gives you very weird routes through the countryside" | Car routing uses the saved OSM road map. It has no live traffic, temporary closures or lane data. |
| Multi-stop routes | 12 | Waze, Google Maps, Apple Maps, Organic Maps, OsmAnd, CoMaps | "I can only add 1 stop in addition to the destination." / "the order of the stops is changed seemingly at random" | Ordered stops work now: add and remove, up to 20, never reordered. Invite links carry the stops. |
| Search and addresses | 9 | Google Maps, Apple Maps, Organic Maps, CoMaps, OsmAnd, Magic Earth | "search seems incredibly bad… nowhere is there an exact full-name match that is 1.3 miles away" | Search finds Victorian streets, 2.4 million addresses, places and trails. Exact names rank first. No business or category search. |
| Offline maps | 4 | Google Maps, Apple Maps, Waze | "maps is paralyzed and cannot navigate at all" | After one online visit, the saved app works offline for search, routes, garage and fuel stops. Groups and accounts need the internet. |
| Road closures | 2 | Google Maps, Apple Maps | "sent me down a road that's completely closed" | Not solved. Michi uses saved OSM roads and has no live closure feed. |
| Lane guidance | 2 | Google Maps, Apple Maps | "that lane can't turn right, or that lane doesn't exist" | Not solved. Michi has no turn-by-turn lane strip. |
| Ads and promoted places | 2 | Google Maps | "The actual location was hidden under 2 sponsored posts" | No ads and no promoted places. |
| Traffic and travel times | 1 | Waze | "Waze has been COMPLETELY wrong with traffic, and travel times" | Not solved. Route time comes from road speed limits, not live traffic. |
| Speed display | 1 | Apple Maps | "only shows the speed limit, not the actual speed" | Thin evidence in this sample. Michi shows limits on the drive plan, not a live GPS speedometer. |
| Battery use | 1 | Waze | "draining the battery much more than before while using Waze" | Thin evidence. A browser PWA has no background navigation service. |
| Pop-ups and distraction | 1 | Waze | "covers the full screen, forcing a distracted-driving situation" | Thin evidence. The invite sheet does not open by itself while planning. |

## Quotes that shaped this pass

- Waze: "I can only add 1 stop in addition to the destination. If I want to make other stops, I
  have to finish 1 in order to add another." (`r/waze`, 26 May 2025)
- Google Maps: "the number of stops is restricted to only 10. I'm forced to create two or even
  three separate maps for a longer road trip." (Google Support thread, 10 Apr 2025)
- Organic Maps: "the order of the stops is changed seemingly at random. The sequence is not
  adhered to, but automatically 'optimised'." (GitHub issue 7213, 20 Jan 2024)
- Organic Maps: "Organic Maps won't order the stops in the order I need them to be."
  (GitHub discussion 6715, 27 Nov 2023)
- Apple Maps: "the 'Add Stop' disappears when switching to walking directions."
  (Apple Support Community, 28 Dec 2023)
- OsmAnd: "It is needlessly complicated to construct a route from specific addresses"
  (`r/OsmAnd`, 6 May 2022)
- CoMaps: "if you click on one of the options and it's the wrong one you have to repeat the
  search entirely, because there is no 'back to search results' link."
  (Codeberg issue 868, 14 Jul 2025)
- Organic Maps: "completely non-sense (take a route then U-turn)."
  (GitHub issue 13223, 24 Jul 2026)

## Limits of this research

- Review pages and Reddit feeds change. A quote can be edited or removed after this date.
- A few themes had only one quote (speed, traffic, battery, pop-ups). Treat them as leads,
  not as frequency rankings.
- The sample has no strong privacy or data-use quote, so privacy is not ranked here.
- The sample is mostly English-speaking users in Australia, the UK and the US. It is not a
  survey of Victorian drivers.
