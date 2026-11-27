# What Waze users complain about — and how Michi fixes it on purpose

Public review text only (App Store, Google Play, Waze UserVoice, Waze community threads, r/waze, Trustpilot). Quotes are short and verbatim; URLs in `recon.md`.

## 1. Silent automatic rerouting

The most consistent complaint, and the one with the most votes on Waze's own suggestion box.

- "Stop rerouting me. I chose the roads I wanted to go on and it kept sending me on different roads." — UserVoice, "Lock the chosen route" (thread has 100+ votes on the sibling entry)
- "This feature also happens automatically, without asking me and giving me the option to accept or reject the re-route (which other apps do)." — App Store review, 2025-02-06
- "Waze will put me back on its preferred route … There is no voice prompt or notification that this happens." — UserVoice, 2026-10-20

**Michi fix.** Routes are sticky. A reroute only happens when the driver deviates, the road ahead is closed, or the new ETA saves more than a configurable margin (default 3 min / 10%). Every automatic change shows a banner and plays a distinct chime. There is an explicit "Lock route" toggle in the route preview and in Settings > Navigation, and a "Rejoin my route" action instead of an instant swap.

## 2. Routing through quiet residential streets

- "our street is now like a mini-highway … Please take Stephens Drive off your cut throughs at once." — UserVoice, 432 votes
- "Algorithm seems to think that a tiny residential cut-through to save maximum 30 seconds versus a major london road is a good idea." — UserVoice comment, 2025-12-09

**Michi fix.** Valhalla costing exposes `use_residential` and `service_penalty`; Michi ships "Avoid residential cut-throughs" (on by default for trips under 30 km), a "Prefer main roads" toggle, and never trades more than 2 minutes for a residential shortcut. OSM `highway=residential` + `maxspeed<=30` drives the penalty.

## 3. Wrong or late turn instructions on unfamiliar roads

- "giving me inaccurate and late turning directions whenever I'm going somewhere I haven't been before … switches to the correct directions at the last minute." — Google Play, 2026-09-15
- "it had improperly recalculated, I had already followed its directions down route 67." — r/waze

**Michi fix.** Announce at fixed distance bands scaled to speed (e.g. 800/300/80 m at 80 km/h), not a fixed timer; pre-turn lane strip appears 500 m out; the GPX drive simulator in the test suite asserts every prompt fires inside its band. Off-route detection uses cross-track distance, not just "next instruction mismatched".

## 4. Battery drain

- "Phone getting so hot it stops charging … it's still reported as using 22%" — r/waze, 2023
- "Waze is known to consume a lot of battery due to continuous GPS tracking" — Waze community, 2025
- The "while using" location request on UserVoice reached 1,740 votes before it shipped in 2023.

**Michi fix.** Location permission is "while using" only; foreground service during navigation; screen-off navigation with voice-only prompts; map render capped at 30 fps and paused when the screen is off; no background sync outside an active trip; a visible battery mode (High accuracy / Balanced / Saver) and a Settings note that saver mode reduces GPS sampling to 1 Hz.

## 5. Privacy and data fear

- "Since we are not paying for the product, we are the product being sold." — r/waze
- "Is it possible that Waze noticed my driving habits and now uses it for other users?" — r/privacy
- A 2026 Waze community thread asks whether the app listens to in-person conversations. Michi cannot prove Waze does or does not; the point is that users do not trust a cloud app with this.

**Michi fix.** No accounts. Location and reports live on the operator's own server. Reports are rounded to ~100 m and 5 min before storage. No long-term history unless the operator turns it on. Speed samples are opt-in, aggregated per segment, and never tied to a device. A Settings > Privacy screen has "Delete all my data" (one tap, immediate, with a receipt), plus a plain-language data-flow page listing every outbound request.

## 6. Mobile data usage

- "In the past 17 days, Waze has used 1.03GB of data on my phone … I use Waze for about 1.5 hours a week." — Waze community, 2023
- Measured ranges elsewhere: 20–30 MB/h typical, up to 40 MB/h with constant rerouting.

**Michi fix.** Vector tiles are PMTiles, cached by the browser/service worker; a downloaded region removes almost all tile traffic. Reports are tiny JSON deltas over one WebSocket. Offline mode is explicit about zero network. Settings > Data shows bytes used this month by category (tiles, routing, reports, KIRA).

## 7. Speed-limit and alert unreliability

- "Some users report that Waze fails to show or alert them about speed limits, which is a crucial feature." — Waze community, 2025
- Camera data is only as good as partner/editor coverage; Waze's own help page admits "if a camera wasn't reported … Waze may not know about it".

**Michi fix.** Speed limits come from OSM `maxspeed` with a visible "limit from map data" vs "limit unknown" state — never a guessed number shown as fact. Camera coverage is per-source with a "last updated" date, and the app states coverage, not safety. A missing limit shows a dash, not 0.

## 8. Ads in the driving UI

Ads and promoted pins appear on the map and in the ETA area in many markets.

**Michi fix.** No ads, no promoted places, no sponsored reroutes. Ever. Stated in the README and in Settings > About.

## 9. Feature removals and dead ends

Reviews also mention removed features, forced account prompts, and settings that move between versions.

**Michi fix.** Settings are stable and documented in `docs/settings.md`; every setting has a stable key in the config file so an upgrade cannot silently drop it.

## What Michi deliberately does not copy

Gamification, points, ranks, car/mood cosmetics, map chat, carpool, fuel prices, ads, and the account/social graph. These are the parts of the original that make the complaints above worse (engagement pressure → more rerouting, more data, more tracking).
