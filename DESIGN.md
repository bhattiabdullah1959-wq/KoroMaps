# DESIGN.md — Koro Maps

The visual direction every screen is measured against. Screens are wrong if they contradict this file.
Tokens live in `replica/design/tokens.json` and ship as `client/src/styles/tokens.css`.

## Direction — "Koro Maps Daylight"

Koro Maps looks like a sunlit road map, not a dark dashboard. The ground is warm paper; streets are
white with warm grey casings, through-roads pale yellow and motorways orange. The chrome floats
over the map in white cards and pills with one soft grey shadow; sheets are white with a drag
handle, large rounded top corners and a big condensed title. One brand colour, cobalt blue
(`primary`), marks the route, the "you" dot, the drive time and the primary action. Signal amber
(`accent`) marks the things you act on in the car: numbered fuel stops, fuel-stop badges and
warning icons. The destination is a red pin on the map and beside its name; sign red stays on the
speed disc; green confirms "one tank is enough".

The reading order on the map screen is always: the map, then the search pill, then the sheet or
the thumb-corner controls. Familiar map-app conventions are kept on purpose: top search pill with
chips under it, round white floating buttons bottom right, a bottom sheet that slides over the
map, blue pill buttons. Koro Maps' own voice comes from the warm paper map, the signage type
(Barlow Semi Condensed for titles, drive numbers and stop numbers; IBM Plex Sans for sentences),
the cat-at-the-wheel brand mark (a white cat holding an amber steering wheel on a cobalt tile)
and the amber roadside signs.

There are no gradients, no glass, no glow, no coloured shadows and no decorative motion.

## Colour

Roles, not moods. Exact values, no tints derived at runtime.

| role | value | use | why |
| --- | --- | --- | --- |
| `bg` | `#F2EFE7` | map ground, page background | warm map paper, not sterile white |
| `surface` | `#FFFFFF` | floating controls, sheets, dialogs, raised cards | the chrome lifts off the paper |
| `surface-2` | `#F1F4F8` | inputs, tinted cards, icon wells, secondary buttons pressed | one cool step below white |
| `surface-3` | `#E4EAF1` | pressed rows, switch track, quiet fills | feedback without colour |
| `border` | `#E1E5EA` | hairlines inside white sheets and cards | 1px, never a shadow |
| `border-input` | `#768696` | form control outlines | ≥3:1 against bg, surface and surface-2, per WCAG 2.2 |
| `text` | `#14212E` | titles, values, labels | deep ink navy; 14.2:1 on bg |
| `text-muted` | `#4B5B6B` | secondary values, captions, street labels | AA at any size on every surface |
| `text-faint` | `#5C6C7C` | non-essential metadata only, never a driving instruction | AA on bg, but the first thing to drop |
| `primary` | `#1565D8` | route, "you" dot, drive time, primary button, links, focus ring, active switch | cobalt lane paint; once as a filled button per screen |
| `primary-pressed` | `#0F52B8` | pressed primary button | |
| `on-primary` | `#FFFFFF` | text and icons on cobalt fills | 5.4:1 |
| `primary-soft` | `#E8F0FE` | secondary buttons, selected garage car, result icon wells | tonal blue, like a map app's second button |
| `primary-ink` | `#0F4FAE` | text on `primary-soft` when blue needs to be text | 6.7:1 |
| `accent` | `#FFC22E` | numbered fuel stops on the map and in lists, fuel-stop badges, warning icon discs | road-sign amber; the only saturated warm fill |
| `accent-pressed` | `#F0B31F` | pressed amber fill | |
| `on-accent` | `#14212E` | text and icons on amber fills | 10.1:1 |
| `route` | `#1565D8` | route line, selected alternative, map selection | survives protanopia against red alerts |
| `danger` | `#C5221F` | destination pin, active alert, over-speed, destructive action | not used for decoration |
| `danger-ink` | `#FFFFFF` | text on a danger fill | 5.8:1 |
| `warning` | `#965A00` | warning icons and text on `warning-bg` | AA on white and on its tint |
| `warning-bg` | `#FFF3D6` | fuel warning card, warning icon discs, popup icon | amber tint that carries dark text |
| `success` | `#146C3A` | "one tank is enough", arrival, connected | 6.5:1 on white |
| `success-bg` | `#E4F3E8` | the "tank covers it" card | |
| `success-ink` | `#FFFFFF` | text on a success fill | 6.5:1 |
| `sign-red` `#D42A1E`, `sign-white` `#FFFFFF` | | the speed-limit disc | the real-world sign convention; not a brand colour |

Map colours live in `client/src/map/style.ts` (`MAP_COLOURS`) because they are terrain, not
chrome: ground `#F2EFE7`, local and secondary streets `#FFFFFF` with casing `#D2CAB9`, primary
roads `#FFE08A` with casing `#DDBB62`, motorways `#FFC65C` with casing `#DFA23C`, route
`#1565D8` with casing `#0E4FB5`. Water and park fills are defined for the day the map has
polygons.

Rules:

- `primary` appears as one filled button per screen region. Other blue actions are text or
  `primary-soft`.
- `accent` is for roadside objects and warnings, never for a second primary button.
- Never encode meaning in colour alone: every alert also changes icon shape and text.
- The speed-limit disc is a literal sign: white face, red ring, ink numerals. Over the limit it
  inverts to a red face with white numerals.
- Light is the only theme shipped in v1. A dark theme is a later token swap, not a second
  stylesheet.

Contrast: every pair in `tokens.json` is checked by `replica/design/contrast.py`, AA floor. Fix the
token, never the component.

## Type

Two families, both OFL 1.1, both bundled locally as woff2 in `client/public/fonts/` with their
licence files. No CDN, no network font request at runtime.

- **Barlow Semi Condensed** (500, 600) — sheet titles, the speed numeral, the speed limit,
  distances, the ETA, stop numbers. Designed from road-signage proportions; narrow enough that
  most titles and numbers fit one line at 390px.
- **IBM Plex Sans** (400, 500, 600) — sentences, forms, buttons, empty states, the About screen.
  Tabular figures on by default for anything numeric.

| token | size / line | weight | family | used for |
| --- | --- | --- | --- | --- |
| `display` | 56 / 56 | 600 | Barlow Semi Condensed | speed numeral |
| `turn` | 30 / 32 | 600 | Barlow Semi Condensed | next manoeuvre |
| `title` | 26 / 30 | 600 | Barlow Semi Condensed | sheet titles, dialog title |
| `body` | 16 / 22 | 400 | IBM Plex Sans | everything readable |
| `label` | 14 / 18 | 500 | IBM Plex Sans | list labels, buttons |
| `caption` | 13 / 16 | 400 | IBM Plex Sans | stationary screens only |
| `micro` | 11 / 14 | 600 | IBM Plex Sans, `.06em` tracking, uppercase | badges, never an instruction |

On the drive sheet the distance is `44/46` and the drive time `24/28` in Barlow Semi Condensed.

Minimums: **16px** for anything a driver reads while moving. 13px is allowed only on screens that
require the vehicle to be stopped (Settings, Saved places, About) and for captions. Nothing below
13px, ever (the only exception is the 11px micro badge label). Numerals use
`font-variant-numeric: tabular-nums` so the speedometer does not jitter.

## Spacing

4px base: `4 8 12 16 20 24 32 40 56 72`.
Screen gutter 16. Sheet padding 16. Gap between stacked controls 12. Gap between sections 24.
Driving screens use the larger end (16/24) because targets are thumbs, not cursors.

## Radius and depth

Four radii by role:

- `4px` — inline tags, attribution chip, field errors.
- `12px` — inputs, tinted cards inside a sheet (speed limits, switch row, stop cards), result icons.
- `18px` — floating notices, garage cards, the fuel card, the dialog on tablet.
- `24px` — the top corners of bottom sheets and the fuel popup (all four corners).
- `999px` — buttons, chips, the search pill, floating round buttons, badges, the speed disc.

Depth:

- `--shadow-float` lifts floating controls off the map (search pill, chips, notices, bottom buttons,
  stop badges).
- `--shadow-sheet` lifts a bottom sheet; `--shadow-dialog` lifts the fuel popup; the destination
  pin has a small drop shadow.
- Shadows are plain grey-blue transparency. Nothing inside a white sheet gets a shadow: it uses a
  hairline `border` instead. Coloured shadows are banned.

## Icons

24px grid, 1.75px stroke, round caps and joins. Base set from Lucide (ISC). Koro Maps' mark is a
winding white road in a cobalt rounded tile that ends at an amber dot (the destination). The
destination pin is a red teardrop with a paper-coloured hole. Eight report glyphs are drawn for
Koro Maps and must be distinguishable **by silhouette at 20px**, not by colour: crash (two chevrons
meeting), hazard (triangle), police (shield), closure (barrier bars), traffic (three stacked bars),
camera (aperture), school (two figures), pothole (ring with a dot). No emoji anywhere in the
product, not even in Settings.

## Motion

Motion exists to explain a state change, and it stops while the vehicle is moving.

- `--t-fast: 90ms`, `--t-base: 140ms`, `--ease: cubic-bezier(.2, .9, .3, 1)`.
- Allowed while driving: opacity crossfade on the turn banner, the ETA value changing, the speed
  disc inverting on over-speed. Nothing else. No slides, no bounces, no map fly-to.
- Over-speed: the disc inverts instantly and pulses opacity 1 → 0.85 → 1 over 1.2s, twice, then
  holds steady. No flashing, no red screen tint.
- No animated route dashes during navigation: it costs battery and pulls the eye.
- `prefers-reduced-motion: reduce` removes every transition, the spinner and the pulse, keeping
  only the instant state change.
- Sheets: 140ms translate, and only when the vehicle is stopped or the user opened them.

## Layout rules

- One filled primary action per screen, bottom-anchored within thumb reach (bottom 25% of the
  viewport) in the sheet footer.
- Touch targets ≥ 48×48 (floating round buttons are 52×52); report tiles ≥ 88×88; the space
  between two destructive neighbours ≥ 16.
- On the map: search pill and chips top; compass and zoom pill top right; scale bar and
  attribution bottom left; round map buttons bottom right; a bottom sheet covers the lower part
  of the map and the route is fitted into the part that stays visible. Every sheet starts with a
  36×4 drag handle.
- Text entry is blocked above 8 km/h: the search field collapses to a disabled row with the message
  "Search is paused while moving". Voice is the only input.
- No horizontal carousels, no auto-advancing anything, no modal on top of a modal.

## What to avoid

These are the specific failures this design exists to prevent. If a screenshot shows one, the
screen is not done.

1. A gradient button, or any gradient at all. Emphasis comes from the flat cobalt pill.
2. Glass, blur, glow, coloured drop shadows, neon on black.
3. The default dark dashboard look: near-black panels with hairline grey borders and one yellow
   accent. That is what "Koro Maps Daylight" replaced.
4. A grid of identical rounded cards with an icon, a number and a label. Two fuel numbers inside
   one car card is data, not a fake dashboard.
5. Emoji as icons, or an icon set mixed with emoji.
6. Filler copy: "Welcome to Koro Maps!", "Let's get you started on your journey", "Something went
   wrong". Say what happened: "Can't reach your server. Routes need a connection."
7. Uniform radius on everything, so a chip, a card and a sheet read as the same object.
8. A centred hero, a big logo, or an onboarding carousel before the map.
9. Motion that repeats: breathing buttons, pulsing rings, parallax, animated numbers counting up.
10. Colour-only meaning: a red dot with no icon change and no word.
11. Decoration on the map that is not data: no invented roads, parks or water.
