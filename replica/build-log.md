# Build log

One line per screen from `replica/architecture.md`'s order. `recon` is the source of the
states; `DESIGN.md` is the source of the look.

| Screen | Date | State | Missing | What was harder than it looked |
|---|---|---|---|---|
| S01 Map + search (idle) | 2026-11-27 | done | — | Nothing much: the fixture already carried everything the screen draws. |
| S02 Search results | 2026-11-27 | done | Voice search is a button with no speech recogniser behind it. | Deciding to call the list "streets" rather than "places", because the index holds named ways and nothing else. |
| S05 Report menu | 2026-12-04 | partial | School-zone type (needs zone polygons); no photo or comment on a report. | The recon's menu assumes a server that confirms a report. With no backend, every sentence had to be rewritten so six large buttons do not imply delivery. |
| S06 Report confirm | 2026-12-04 | partial | Photo/comment; "no signal" and duplicate-warning states as the original has them, since there is no network path at all. | The countdown: in the original it is a pre-send window; here a report is written locally, so it became a post-save undo window instead of pretending something was in flight. |

iOS only so far: S05 and S06 exist in the phone client, not the web client. They are the
first screens whose backend does not exist, so their copy is the first that had to say
"on this phone" — worth re-reading after `replica-backend` runs.
