# PIBBOY test report

Only results actually run are listed. Command: `node --test` (Node's built-in runner, no dependencies).

| Date | Scope | Result |
|------|-------|--------|
| 2026-12-09 | Full suite after the review fixes (last night / today, −1 double tap, focus, LOG windows) | 441 pass, 0 fail (also `TZ=America/Toronto`) |
| 2026-12-09 | Chromium 375 px, Montréal time at 1:30: a quest left at 4/5, the question, "Last night", then a tap for today | Day 3 → 4 / 7, one check-in, then 1/5 today; no page errors, no sideways scroll |
| 2026-12-09 | Chromium 375 px: the add form at 5 a day, 3 taps, a real double tap, −1, 5/5, a missed day's note, VITALS' BACKUP line, two fast daily taps, LOG draft and proposal after a reload | as intended, no page errors |
| 2026-12-09 | Full suite after the review fixes (double tap with Reduce Motion, QUESTS ○ test) | 416 pass, 0 fail (also `TZ=America/Toronto`) |
| 2026-12-09 | Chromium: focus after logging, the pop on Done ✓, a real double tap with reduced motion | one daily ticked, no page errors |
| 2026-12-09 | Full suite after the NEXT step change | 414 pass, 0 fail (also `TZ=America/Toronto`) |
| 2026-12-09 | Chromium phone mode: low day, Done ✓, usual day with a ready trial, Go | as intended, no page errors |
| 2026-12-08 | Full suite with max HP (9 new tests) | 412 pass, 0 fail (also `TZ=America/Toronto`, `TZ=Asia/Tokyo`) |
| 2026-12-08 | Chromium at 390 and 320 px: max HP's card (asking, the years' form, the bar), the form filled and saved by taps, then the page reloaded | saved and reloaded data identical, no script errors, no sideways scroll |
| 2026-12-08 | Full suite with the rad level (10 new tests) | 403 pass, 0 fail (also `TZ=America/Toronto`, `TZ=Asia/Tokyo`) |
| 2026-12-08 | Chromium at 390 and 320 px: the rad level's card (set, not set), the header's meter and its tap, + on a counter, a RadAway | no page errors, no sideways scroll |
| 2026-10-23 | Full suite after the books list | 393 pass, 0 fail (also `TZ=America/Toronto`) |
| 2026-10-23 | Chromium, every screen with a year of data at 390/320 px; the bobblehead shelf at 320/375/390/430 px | names break at hyphens; no page errors |
| 2026-10-23 | Chromium: a year of data, Export → fresh profile → Import (comparison 90 ms) → reload → Undo | identical data; fresh phone back; no page errors |
| 2026-10-23 | Chromium, real service worker: Settings version line, a newer one waiting, in after leaving the app | as intended, no page errors |
| 2026-10-23 | Monkey test (scratchpad, not in the repo): 3 × 1,500 random steps, a year of data and an empty phone | 0 problems; 114–124 controls used |
| 2026-10-23 | Long session (Chromium): 8 rounds of tab switches, Settings, urge redraws; heap snapshots compared | no leak (growth is compiled code) |
| 2026-10-23 | Full suite in 10 time zones (UTC to Kiritimati) | 384 pass in each, after 2 test fixes |
| 2026-10-23 | `tests/actions.test.js` with 6 more seeds × 3,000 actions, and 3 seeds on Montréal time | all pass; planted bugs caught |
| 2026-10-23 | `tests/fuzz.test.js` with 4 seeds × 5,000 rounds and 3 × 4,000 with the trials view | all pass |
| 2026-10-23 | Chromium, a year of data at CPU ×4: opening, redraws, per-level timeline | measured (see the optimization log) |
| 2026-10-23 | Full suite with `tests/errors.test.js` | 369 pass, 0 fail |
| 2026-10-23 | Chromium: error log (normal use, thrown error, rejection, copy, clear); a11y names and Tab focus rings | as intended |
| 2026-10-23 | Full suite with `tests/mobile.test.js` | 367 pass, 0 fail |
| 2026-10-23 | Chromium phone mode: every field's text size; layout at 320/390px | all 16px; no clipping, no sideways scroll |
| 2026-10-22 | Full suite after the design fixes | 365 pass, 0 fail |
| 2026-10-22 | Chromium design audit, every screen at 320/390/768/1024 px | contrast, sizes, taps, table fixed; no sideways scroll, no page errors |
| 2026-10-22 | Chromium 320/360/390 px: places quest form with a long country | fits, no errors |
| 2026-10-22 | Full suite with `tests/undo.test.js` | 365 pass, 0 fail |
| 2026-10-22 | Chromium 360 px: Reset → Undo last replace → reload | data back and kept, no page errors |
| 2026-10-22 | Full suite after instant open | 363 pass, 0 fail |
| 2026-10-22 | Chromium, real worker: offline, deploy in use, deploy while away, live v36 → new | all as intended, data kept, no page errors |
| 2026-10-22 | Reopen time at 1.5 s latency, 3 runs | live 4.1–4.5 s; new 79–87 ms |
| 2026-10-22 | Full suite with `tests/placesquest.test.js` | 355 pass, 0 fail |
| 2026-10-22 | Chromium: places quest from the form, places revealed, Complete, reload | bar follows, paid once, kept, no page errors |
| 2026-10-22 | Full suite after notes on earlier urges | 352 pass, 0 fail |
| 2026-10-22 | Chromium 320 px: note added, edited, cleared on an older urge, reload | kept / removed as intended, no page errors |
| 2026-10-22 | Chromium 320 px sweep: every tab + Settings (with urges, a late round, a check-in) | no sideways scroll, no page errors |
| 2026-10-22 | Full suite after urge history paging | 351 pass, 0 fail |
| 2026-10-22 | Chromium: Last urges → more → Hide | 8 → 11 → folded, focus kept, no page errors |
| 2026-10-22 | Full suite with `tests/roundtrip.test.js` | 350 pass, 0 fail |
| 2026-10-22 | Chromium: Export → fresh profile → Import → reload | all data identical, no page errors |
| 2026-10-22 | Full suite after logging urges at their start | 349 pass, 0 fail |
| 2026-10-22 | Chromium: urge confirmed 10 h late, after a reload | logged at its start, card says when, no page errors |
| 2026-10-22 | Full suite after trigger-aware messages and patterns | 348 pass, 0 fail |
| 2026-10-22 | Chromium 360 px: tap a trigger while the timer runs | its step shows at once, focus kept, no page errors |
| 2026-10-22 | Full suite after the stale-weather limit | 346 pass, 0 fail |
| 2026-10-22 | Chromium, weather server blocked: 1 h vs 4 h old reading | shown / hidden as intended |
| 2026-10-22 | Full suite after the 3D context-loss recovery | 345 pass, 0 fail |
| 2026-10-22 | Chromium: ITEMS models through WEBGL_lose_context lose/restore and lose/reopen | hidden then drawn again both ways, no page errors |
| 2026-10-22 | Full suite after the check-in level anchors | 345 pass, 0 fail |
| 2026-10-22 | Chromium 320/360/390 px: check-in anchors | no wrap, no overlap, no page errors |
| 2026-10-22 | Full suite after the review fix (STATUS redraw) | 345 pass, 0 fail |
| 2026-10-22 | Chromium: STATUS "Last 7 days" after "I gave in" and Undo (real clicks) | current both times, no page errors |
| 2026-10-22 | Full suite after YOUR WORDS | 345 pass, 0 fail |
| 2026-10-22 | Chromium 360×800: note after an urge, shown on the next one | pass, no page errors |
| 2026-10-22 | Full suite after the lapse Undo | 344 pass, 0 fail |
| 2026-10-22 | Chromium 360×800: "I gave in" → Undo → reload | urge restored and kept, no page errors |
| 2026-10-22 | Full suite after the Last 7 days summary | 343 pass, 0 fail |
| 2026-10-22 | Chromium 360×800: STATUS "Last 7 days" panel and boot line | rendered, no sideways scroll, no page errors |
| 2026-10-22 | Full suite after the backup import comparison | 341 pass, 0 fail |
| 2026-10-22 | Chromium: Settings → Import an older backup file | comparison + warning shown, nothing replaced |
| 2026-10-22 | Full suite after the urge decoder record | 338 pass, 0 fail |
| 2026-10-22 | Chromium (Playwright, 390×844): urge flow end to end with reload | pass, no page errors |

Not covered by automation: real iPhone behaviour (Safari, Home Screen app), real GPU cost of MAP/ITEMS.
