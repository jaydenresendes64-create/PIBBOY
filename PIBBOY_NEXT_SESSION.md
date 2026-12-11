# PIBBOY — next session

## State
- **The rad level** (2026-12-08, made in a claude.ai session, not on the Windows working copy): the
  header's RADS follow the day's counters now, not the backups (HANDOFF §3 "Rad level"). Merged
  (PR #44) at the owner's word, and seen by the owner on the iPhone.
- **Max HP** (2026-12-08, same session): the rad level's long memory, from the years the owner enters
  (HANDOFF §3 "Max HP"). Merged (PR #45). Not tried on a real iPhone.
- PRs #39 to #43 were merged by the owner and are live: the urge decoder record, places quests,
  instant open, the data-format guard, Undo last replace, the design recheck, and the iPhone polish
  of PR #43 (16 px fields, keyboards, amber sliders, "more" buttons on long lists, the version in
  Settings → About, random tests, CI on Montréal's clock).
- **The NEXT step** (the daily left longest first with **Done ✓**, no trial on a low day, "ready"):
  merged by the owner (PR #46). HANDOFF §3 (the morning path).
- **Repairs and quests done several times a day, 2026-12-09:** merged by the owner (PR #47, live
  through GitHub Pages; not yet seen on the iPhone): a tap in QUESTS during a check waits its turn; the LOG box and a waiting
  proposal survive iOS closing the app; VITALS' BACKUP line with a one-tap **Back up**; "New run
  today · best N days" after a missed day; a day-streak quest can ask for N taps a day (lights and
  "3/5 today", −1, and between midnight and 4:00 "Last night / Today" so a late tap keeps the run).
  The owner adds their own quest with it (QUESTS → + New main quest). HANDOFF §3 (QUESTS).
- **The Vault Boy plan** (2026-12-10, the owner: "Oui, fais tout", "Oui, un petit rebond"): merged by
  the owner (PR #48, live through GitHub Pages; not yet seen on the iPhone): level 10 walks in drawings
  with his sunglasses; he comes out once the power-on and RobCo screens are gone and waves (levels
  1-19); level 2's face no longer changes in one frame. Only the owner's own pictures, nothing new
  drawn. The bounce, the hop, the weight and the surprise gestures were dropped: no more animating of
  this character (it is Fallout's Vault Boy); offered instead: a mascot of the owner's own design, or
  the bounce on the XP bar or the quest row.
- **Main quests pinned on top and dragged in order** (2026-12-11, the owner's ask): merged by the
  owner (PR #48): a pin and a grip on each main quest card (HANDOFF §3 QUESTS). Not tried on a real iPhone.
- Next, from the 2026-12-08 audit (the owner decides one at a time; ask before building): the urge
  decoder one tap from opening, an alarm at zero with the phone locked (a Shortcut), a welcome back
  after days away, quest steps, a shorter VITALS. (A missed day still starts a new run: only its
  words changed.)
- `node --test`: 462 pass, 0 fail (UTC and Toronto; the 393 before the rad level passed in 10 time zones). Random but repeatable tests:
  `tests/fuzz.test.js` (a backup damaged 400 ways), `tests/actions.test.js` (1,200 actions, the
  numbers add up). Expect 462: a lower total means a test file was lost (it happened once).
- Checked, nothing to fix: landscape, accessible names, focus rings, a long session (no leak), a
  year's backup (575 KB, under the 5 MB import limit), date formatting at opening.
- `sw.js` VERSION is a hash of the app files: after any app file change run `node tools/stamp-sw.js`
  (the tests fail otherwise). `DATA_SCHEMA` (js/state.js) is 4: raise it when a version saves fields
  an older one would drop.
- Details: `PIBBOY_OPTIMIZATION_LOG.md`; status: `PIBBOY_OPTIMIZATION_PLAN.md`.
- Known failures: none.

## Known risks
- Measured in Chromium, not changed (log, "A year of data"): from level 20 (level 10 walks with
  drawings since 2026-12-10) the Vault Boy's walk in
  parts makes the page recompute styles every frame while he walks (the thighs' keyframes). The
  iPhone may behave differently; a fix goes through tools/vaultboy-moves.py and HANDOFF §4.
- Versions deployed before DATA_SCHEMA (before `ae17ebf`) don't check it: one left open in a second
  tab during that deploy could save over new fields once. From then on, older code stops.
- An update shows after the app has been in the background once (or at an untouched open), not on the
  open that downloads it.
- Not tested on a real iPhone: the update hand-off while a Home Screen app is suspended, the new
  urge screen, check-in anchors, places quests, Undo last replace, the PR #43 field and tap changes,
  the share sheet from VITALS' Back up, the LOG draft after iOS closes the app.

## Waiting on the owner
1. Merge PR #43 when happy, then try it on the iPhone (it shows after leaving the app once): tap the
   pulse field, the map search, the journal (no zoom); tap + twice on a RADS counter (no zoom).
2. French caps goals: "not yet". Opt-in plan in HANDOFF §8 step 3, not built.
3. MAP clouds (30 fps) and ITEMS model copies (30 fps): GPU cost vs looks (HANDOFF §4).

## Resume
```
cd PIBBOY && git status && git log --oneline -5 && node --test && node tools/stamp-sw.js --check
```
Pushing this branch is authorized for follow-up commits; never merge or deploy without the owner.
