# Michi — progress

Self-hosted, MIT, open-data navigation app. Working name "Michi" (rename-friendly).

## Done

- Stage 1 `replica-recon`: sources table, 18 screens, 8 flows, component list, inferred data
  model, 78-row feature matrix, complaint analysis.
  Artifacts: `replica/recon.md`, `replica/features.csv`, `replica/complaints.md`, `replica/skipped.md`.
- Stage 2 `replica-architect`: version lock with sources, stack table, 16-table PostGIS schema,
  41 API routes mapped to recon flows, 7 background jobs, "parts that bite", 9-milestone build
  order, risks, 4 open decisions.
  Artifacts: `replica/architecture.md`, `replica/schema.sql`.

## Next

- Stage 3 `replica-design` (awaiting "continue" and answers to the four decisions in
  `architecture.md` §8): design tokens, type scale, component specs with states, WCAG contrast
  checks, driving-UI layout rules.
- Then `replica-build`, `replica-backend`, `replica-test`, `replica-diff`, `replica-entrepreneur`,
  `replica-brand`. `replica-launch` and `replica-deploy` are skipped, logged in `replica/skipped.md`.

## Broken

- Nothing yet. No runnable code. The schema has not been applied to a live Postgres yet; it will
  be validated at M0.

## Decisions

- Recon used public help pages, store listings and public reviews only. No app binary, no private
  API, no Waze tiles/traffic/branding, no Waze account.
- Scope is the everyday-driving loop. Ads, gamification, fuel prices, social graph, carpool and
  accounts are `skip` by design.
- Feature priorities use must / should / could / skip in `replica/features.csv`; `clone` column
  starts at `no` and is filled in during the build and diff stages.
- Size judged XL as briefed; build order rescoped into four L-sized slices in `replica/recon.md`,
  now expressed as milestones M0–M8.
- No secrets in the repo. `.env` git-ignored, `.env.example` holds variable names only.
- Providers: Valhalla (MIT) for routing on server and phone via valhalla-mobile; Photon over a
  Nominatim DB for geocoding; PMTiles + MapLibre for the map; FastAPI + PostGIS for the API.
  GraphHopper, Organic Maps and CoMaps were evaluated and rejected, with reasons recorded.
- Access control is enforced in the data layer, not with RLS, because there is no multi-tenant
  user model. Every device-owned table cascades from `devices`.
- Privacy is encoded in columns: reports rounded to ~100 m, no device column on speed samples,
  trip geometry null unless history is enabled, reports anonymised after 30 days.
- No accounts, no email, no cookies, no third-party origin at runtime.
