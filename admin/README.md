# CongoLingo Studio

Editors should recognise the family homepage and find a lesson that needs attention in one click.

The Node application serves Studio at `/studio` and `/admin`. The dashboard uses the current editor session and the existing `/api/admin/lessons` response. The learner site's Dela Gothic One gives the greeting and section headings the same shape as the homepage. Figtree keeps lesson titles, translations and counts legible in compact lists. Both fonts and the two Kapi illustrations use the existing `/community/` routes.

## What the counts mean

- **Published** counts lessons with a published snapshot. Visibility also depends on language settings.
- **Needs review** counts drafts and lessons with changes since publication. A lesson can have a published version and a newer edit awaiting review.
- **Word audio** counts vocabulary entries with a recording ID in the current editable lesson, including drafts. It excludes sentence and example audio. It does not verify playback. Choosing a language with gaps opens the affected lessons. The microphone count opens the Words tab at the first missing recording.
- **Recent lessons** opens the five latest edits. A dashboard shortcut resets stale search and filter values. Switching languages in the interface leaves lesson content untouched.

## Colour contrast

Calculated with sRGB relative luminance for the following pairings.

| Foreground | Background | Contrast |
| --- | --- | ---: |
| Ink `#101930` | White `#FFFFFF` | 17.45:1 |
| Ink | Page `#F5F8FC` | 16.38:1 |
| Ink | Sky `#83CDFF` | 10.09:1 |
| Ink | Leaf `#AFF654` | 13.40:1 |
| Ink | Pink `#FFA7DC` | 9.81:1 |
| Ink | Aqua `#62E4CF` | 11.23:1 |
| Secondary `#39465E` | White | 9.50:1 |
| Muted `#505E74` | White | 6.57:1 |
| Muted | Wash `#EDF5FF` | 5.98:1 |
| Focus `#1442BC` | White | 8.28:1 |
| Focus | Sky | 4.79:1 |
| Field outline `#7888A0` | White | 3.60:1 |
| Published `#005543` | `#D5F7EB` | 7.70:1 |
| Changes `#7C205F` | `#FFE7F7` | 8.09:1 |
| Error `#A11A3D` | `#FFE1EB` | 6.31:1 |

## Verification

Run `npm run check` and `npm test` from the Studio repository root. The dashboard regression suite is `tests/studio-dashboard.test.js`. To review the layout, check both interface languages at desktop and phone widths, including large text, long lesson titles, keyboard navigation and the empty catalogue.
