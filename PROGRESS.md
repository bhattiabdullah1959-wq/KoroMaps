# Michi — progress

Self-hosted, MIT, open-data navigation app. Working name "Michi" (rename-friendly).

## Done

- Stage 1 `replica-recon`: sources table, 18 screens, 8 flows, component list, inferred data model, 79-row feature matrix, complaint analysis.
  Artifacts: `replica/recon.md`, `replica/features.csv`, `replica/complaints.md`, `replica/skipped.md`.

## Next

- Stage 2 `replica-architect` (awaiting "continue"): stack decisions with pinned versions, Postgres/PostGIS schema with indexes and access rules, API routes by flow, build order as a thin vertical slice.

## Broken

- Nothing yet. No code written.

## Decisions

- Recon used public help pages, store listings and public reviews only. No app binary, no private API, no Waze tiles/traffic/branding, no Waze account.
- Scope is the everyday-driving loop. Ads, gamification, fuel prices, social graph, carpool and accounts are `skip` by design.
- Feature priorities use must / should / could / skip in `replica/features.csv`; `clone` column starts at `no` and is filled in during the build and diff stages.
- Size judged XL as briefed; build order rescoped into four L-sized slices in `replica/recon.md`.
- No secrets in the repo. `.env` git-ignored, `.env.example` holds variable names only.
