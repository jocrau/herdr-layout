# PR view notes: one guided path through a review

## What's confusing now (pr.js prNotes)
- The order is facts, fix plan, draft, findings, threads, "Where to spend your time", "What it changes". The draft comes before the findings it was written from.
- "Where to spend your time" repeats the findings' places (completion-status.ts:9-11 and routes.ts:413-428 appear twice, with different wording).
- A finding taken into the fix plan leaves the findings list and shows up as a plan item, so F1 seems to disappear.
- The author's own PR description isn't shown at all.
- The bar shows all verbs at the same weight (Post comments, Copy as text, Approve, Shorter, …), and the draft card shows the same ones again.
- Confirmations appear in the header bar, far from the button you clicked.

## Steps for reviewing a colleague's PR, all open
1. Understand: the PR description (from GitHub, in full), then "What it changes"
2. Read: the places to look, with each finding under its place (F1 inside completion-status.ts:9-11), so each fact appears once
3. Decide: each finding with what happens to it (in the draft as comment 2, or left out), plus open threads
4. Send: your draft review and its versions
- A step line at the top of the notes: "Understand · Read · Decide · Send", the current step marked, worked out from pr-flow's move and next_step. A click jumps there.
- Nothing folds by itself. A step folds only when you fold it, and stays the way you left it.

## Your own PR (first pass, kept small)
- No new steps yet. The same notes as today, with two fixes: the description is shown, and a finding taken into the fix plan stays in place with "→ plan: fix" (or skip / ask) instead of disappearing. A plan item shows its finding's id and title.
- Once you've used the review steps for a while, we decide whether your own PR gets steps too (see the questions).

## Verbs: as on pr-board's card
- The bar uses pr-board's actions row (actionsFor, the same labels from pr-flow): the next step's verb as the one accented button, the alternatives that can run now as plain buttons, housekeeping (later, ignore, close) as quiet words on the right.
- Each verb shows its fixed key, the same letters as pr-board (VERB_KEYS: a approve, p post, y copy, b hand back, …).
- In the PR view, plain letters already belong to git-graph (v view, p picker, n findings, f fetch, m viewed), so a verb's key there is ⌥ + its letter (⌥a approve), shown that way on the button.
- Draft-only verbs (shorter, softer, more, reword in its tab) stay on the draft card, not in the bar. Each verb appears once.
- One shared piece (lib/actions-row.js) used by pr-board and the PR view, so the two can't drift apart.

## Confirmations: git-graph's dialog everywhere
- Every action that asks first opens the same popover git-graph uses (openOverlay with the Dialog): title, what goes out, then the buttons.
- Its text names the verb and the target: "Post draft v2 to your review on #239: summary and 3 comments."
- The yes button repeats the verb ("Post ⏎", "Approve ⏎"), next to "Cancel esc". Discard and close are drawn as dangerous, the way git-graph draws branch delete.
- One quiet line for what pr-flow checked first (a merge's checks, a head that moved since the plan).
- Every action that asks has "…" on its label, and one without "…" never asks, in both mods.
- pr-board's confirm strip under the card moves to the same popover. The header bar never turns into a question again.
- The plan's Go asks only when the head has moved since the plan; otherwise ⌘⏎ is your confirmation.

## Layout: notes and diff side by side, the rest one line each
- The git graph shows as one line under the bar: "2 commits · origin/main … 4d057de7". g opens it at a height you drag; g or esc closes it.
- The file list shows as one line at the foot of the notes: "5 files +308 −0 · 0/5 viewed · e". e opens it; it stays open until e or esc.
- The diff header shows the file and "2 of 5". j k still go to the next or previous file.
- Notes drive the diff: going to an item shows its line in the diff, marked the same way. The diff drives the notes: reaching a line with a note marks its item in the notes.
- Each pane stays the way you left it, and the first visit starts with both closed to one line.

## Keyboard (digits stay free)
- The scheme of the file browser and the beads view: j k move, l → in, h ← out, ⏎ ⇥ fold, esc steps back.
- The notes become a focus zone; ⇥ or a click moves the keys into them.
- [ and ] go to the previous or next step; the step line shows them.
- j k move between items: step headers, places, findings, draft comments, plan items. l goes to an item's line in the diff, and esc comes back to the same item in the notes.
- n N walk places and findings in file order, as now. Space runs the accented verb.
- New keys are checked against the ones already in use: e g [ ] and ⌥-letters are free.

## Questions for you
- Verbs in the PR view on ⌥ + pr-board's letter: OK, or plain letters, with git-graph's keys moving instead?
- Your own PR: is the small first pass enough for now, or should it get steps too (Intent · What came in · Fix plan · After the round)?
