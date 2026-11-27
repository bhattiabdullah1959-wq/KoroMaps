# DESIGN.md — Michi

The visual direction every screen is measured against. Screens are wrong if they contradict this file.
Tokens live in `replica/design/tokens.json` and ship as `client/src/styles/tokens.css`.

## Direction

Michi should look like the road at night, not like a software product. Surfaces are near-black
asphalt in three close steps, separated by 1px hairline rules rather than shadows or cards. One
high-visibility colour — lane-paint yellow — is reserved for the single next action on screen, so
the eye always knows where to go without reading. Type is signage, not interface: a semi-condensed
grotesque for anything read at speed, a neutral text face for settings and detail. There are no
gradients, no glass, no glow, no drop shadows on panels, and no decorative motion. The map is the
largest object on every driving screen and the chrome is thin enough to be ignored until it changes.
Depth comes from value, not from effects: a sheet is lighter than the map, an input is lighter than
its panel, a pressed row is lighter again.

## Colour

Roles, not moods. Exact values, no tints derived at runtime.

| role | value | use | why |
| --- | --- | --- | --- |
| `bg` | `#0B0E0F` | page, map surround, letterbox | near-black without being pure black, so OLED smearing and banding stay invisible |
| `surface` | `#121719` | panels, sheets, the ETA bar | one visible step above the map |
| `surface-2` | `#1A2124` | inputs, list rows, report tiles | the thing you can touch |
| `surface-3` | `#232C30` | pressed, selected, active tab | feedback without colour |
| `border` | `#2A3438` | hairlines, dividers, panel edges | 1px only, never a shadow |
| `border-input` | `#5E7076` | form control outlines, focus ring base | ≥3:1 against surface, per WCAG 2.2 |
| `text` | `#EDF3F2` | turn instructions, values, labels | slightly cool white, 16.8:1 on bg |
| `text-muted` | `#A3B2B0` | secondary values, timestamps, units | still AA at any size |
| `text-faint` | `#7A8B89` | non-essential metadata only, never a driving instruction | AA on bg, but the first thing to drop |
| `accent` | `#FFD24A` | the primary action, the active turn, the "you" position dot | lane paint; the only saturated warm colour in the UI |
| `on-accent` | `#0B0E0F` | text and icons on accent fills | 13.1:1 |
| `route` | `#6FD3FF` | route line, selected alternative, map selection | survives protanopia against red alerts |
| `danger` | `#FF6152` | active alert, over-speed, destructive action | not used for decoration |
| `danger-ink` | `#1A0705` | text on a danger fill | 6.4:1 |
| `warning` | `#FFB020` | school zone, camera ahead, degraded state | distinct from accent by hue and by shape |
| `success` | `#5FD08A` | "there" vote, arrival, connected | 9.3:1 |
| `success-ink` | `#052016` | text on a success fill | — |
| `sign-red` | `#D42A1E` | the speed-limit disc ring | the real-world sign convention; not a brand colour |
| `sign-white` | `#FFFFFF` | the speed-limit disc face | — |

Rules:

- Accent appears **once** per screen region. Two yellow objects is a bug.
- Never encode meaning in colour alone: every alert also changes icon shape and text.
- The speed-limit disc is a literal sign: white face, red ring, dark numerals. Over the limit it
  inverts to a red face with white numerals. This is the only place red fills a large area.
- Dark is the default and the only theme shipped in v1. A light theme is a later token swap, not a
  second stylesheet.

Contrast: every pair in `tokens.json` is checked by `replica/design/contrast.py`, AA floor. Fix the
token, never the component.

## Type

Two families, both OFL 1.1, both bundled locally as woff2 in `client/public/fonts/` with their
licence files. No CDN, no network font request at runtime.

- **Barlow Semi Condensed** (500, 600) — turn instructions, the speed numeral, the speed limit,
  distances, the ETA. Designed from road-signage proportions; narrow enough that most instructions
  fit one line at 390px, and any instruction is capped at two lines with ellipsis.
- **IBM Plex Sans** (400, 500, 600) — settings, forms, empty states, the About screen. Tabular
  figures on by default for anything numeric.

| token | size / line | weight | family | used for |
| --- | --- | --- | --- | --- |
| `display` | 56 / 56 | 600 | Barlow Semi Condensed | speed numeral |
| `turn` | 30 / 32 | 600 | Barlow Semi Condensed | next manoeuvre |
| `title` | 22 / 26 | 600 | IBM Plex Sans | screen titles, sheet titles |
| `body` | 16 / 22 | 400 | IBM Plex Sans | everything readable |
| `label` | 14 / 18 | 500 | IBM Plex Sans | list labels, buttons |
| `caption` | 13 / 16 | 400 | IBM Plex Sans | stationary screens only |
| `micro` | 11 / 14 | 600 | IBM Plex Sans, `.06em` tracking, uppercase | badges, never an instruction |

Minimums: **16px** for anything a driver reads while moving. 13px is allowed only on screens that
require the vehicle to be stopped (Settings, Saved places, About). Nothing below 13px, ever.
Numerals use `font-variant-numeric: tabular-nums` so the speedometer does not jitter.

## Spacing

4px base: `4 8 12 16 20 24 32 40 56 72`.
Screen gutter 16. Panel padding 16. Gap between stacked controls 12. Gap between sections 24.
Driving screens use the larger end (16/24) because targets are thumbs, not cursors.

## Radius

Three radii by role, deliberately not one universal value:

- `2px` — inline tags and the hairline speed-limit chip.
- `6px` — buttons, inputs, tiles.
- `10px` — panels, banners, sheets (top corners only on sheets: `16px 16px 0 0`).
- `999px` — report-type pills and the speed disc, which is a circle because signs are circles.

## Icons

24px grid, 1.75px stroke, round caps and joins, no filled icons except the 12% fill on an active
report pin. Base set from Lucide (ISC). Eight report glyphs are drawn for Michi and must be
distinguishable **by silhouette at 20px**, not by colour: crash (two chevrons meeting), hazard
(triangle), police (shield), closure (barrier bars), traffic (three stacked bars), camera
(aperture), school (two figures), pothole (ring with a dot). No emoji anywhere in the product, not
even in Settings.

## Motion

Motion exists to explain a state change, and it stops while the vehicle is moving.

- `--t-fast: 90ms`, `--t-base: 140ms`, `--ease: cubic-bezier(.2, .9, .3, 1)`.
- Allowed while driving: opacity crossfade on the turn banner, the ETA value changing, the speed
  disc inverting on over-speed. Nothing else. No slides, no bounces, no map fly-to.
- Over-speed: the disc inverts instantly and pulses opacity 1 → 0.85 → 1 over 1.2s, twice, then
  holds steady. No flashing, no red screen tint.
- No animated route dashes during navigation: it costs battery and pulls the eye.
- `prefers-reduced-motion: reduce` removes every transition and the pulse, keeping only the
  instant state change.
- Sheets: 140ms translate, and only when the vehicle is stopped or the user opened them.

## Layout rules

- One primary action per screen, bottom-anchored within thumb reach (bottom 25% of the viewport).
- Touch targets ≥ 48×48; report tiles ≥ 88×88; the space between two destructive neighbours ≥ 16.
- The turn banner is top, full-bleed, and never scrolls. The ETA bar is bottom, fixed. The map gets
  everything between them.
- Text entry is blocked above 8 km/h: the search field collapses to a disabled row with the message
  "Search is paused while moving". Voice is the only input.
- No horizontal carousels, no auto-advancing anything, no modal on top of a modal.

## What to avoid

These are the specific failures this design exists to prevent. If a screenshot shows one, the
screen is not done.

1. A gradient button, or any gradient at all. If it needs emphasis, it gets the flat accent.
2. Purple or blue-violet anywhere, and any glow, halo or coloured drop shadow.
3. Six identical rounded cards in a grid with an icon, a number and a label. That is a stat tile
   row pretending to be a dashboard; Michi has no such row.
4. Emoji as icons, or an icon set mixed with emoji.
5. Filler copy: "Welcome to Michi!", "Let's get you started on your journey", "Something went
   wrong". Say what happened: "Can't reach your server. Routes need a connection."
6. Symmetry for its own sake. The turn banner is asymmetric on purpose: manoeuvre left, distance
   right, because the distance is what you check twice.
7. Uniform 12px radius on everything, so a tile, a sheet and a chip all read as the same object.
8. A centred hero, a big logo, or an onboarding carousel before the map.
9. Motion that repeats: breathing buttons, pulsing rings, parallax, animated numbers counting up.
10. Colour-only meaning: a red dot with no icon change and no word.
