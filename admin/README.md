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

## Learner growth

The Overview chart reads GET /api/admin/growth?days=30 using an approved Studio session. Choose 7, 14 or 30 days. The daily view compares new accounts with distinct practicing learners. Cumulative shows the number of currently registered accounts created by each day. Utilization is the share of those accounts with recorded practice on each day. The headline counts each learner once across the selected period and divides by the current account count. Today is incomplete. Arrow keys move the date cursor. Expand the table for exact figures.

Registration dates use UTC. Practice uses the date keys saved by the apps in activeDays and lastActiveDay. The report excludes guests and dates before account creation or after the current UTC day. The apps retain up to 30 practice dates. Unsynced activity, reset progress and deleted accounts can change historical totals. No event log, login estimate or time-spent tracking is involved.

## Products

Products manages physical merchandise at /learn/store. The server imports the eight entries in data/shop.json once under the startup transaction and preserves later changes in shop_products. Use Studio for all later edits. An approved editor can see the catalog. The owner identified by ADMIN_EMAIL and approved editors listed in the optional comma-separated SHOP_MANAGERS variable can change it. Writes require a Studio session and allowed origin. Existing products require the current version. Changes appear in Activity.

Choose New product, enter both translations, USD price and display order, then upload a photo or choose an illustration. A new product starts as a draft. Publishing makes it visible to shop visitors. Featured items also appear on the homepage. Uncheck Publish and save to hide an item. Delete moves it to Trash. Restore returns it to drafts. The browser resizes uploaded images to a maximum edge of 1280 pixels and encodes a JPEG. Draft and trash images require Studio authentication.

The public /api/shop response includes only published products. Checkout reads current products and prices again. A changed price or removed product requires the shopper to refresh. Existing Stripe sessions are unchanged. Payment configuration is separate from catalog visibility. See SHOP.md for payment and shipping settings.
