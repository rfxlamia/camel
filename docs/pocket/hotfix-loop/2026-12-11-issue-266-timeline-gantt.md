# Hotfix Loop — #266: Project timeline: functional Gantt on Kibo UI, styled after the Kanbo reference

- Issue: https://github.com/rfxlamia/camel/issues/266
- Branch: feat/timeline-gantt
- Baseline SHA: 4703609c
- Education: implement-by-agent (no Pocket Education section in CLAUDE.md)
- Sync: off
- Pacing: checkpoint

## Acceptance Criteria (frozen 2026-12-11; V asked to start with hotfix-in-loop, added drag, picked Kibo UI Gantt)

| AC | Statement | Status | Evidence |
|----|-----------|--------|----------|
| AC1 | Card start date can be set and cleared from its detail; start after due rejected with 400; timeline bar spans start to due | PASSING | TrackerDetailPage.test.tsx set/clear; card-update-parse.test.ts + cards-start-date.integration.test.ts 400; TrackerTimeline.test.tsx board card spans start..due |
| AC2 | Timeline renders with vendored Kibo Gantt (MIT notice kept), grouped by phase in order then No phase; header shows colour dot, CAPS name, item count | PASSING | gantt/NOTICE.md (MIT, license checked upstream); TrackerTimeline.test.tsx phase order, No phase, dot/CAPS/count |
| AC3 | Each bar shows date range, first assignee avatar, % progress, check when done | PASSING | TrackerTimeline.test.tsx bar range, avatar, percent, done check |
| AC4 | Header shows week ranges above day columns, weekends shaded, one continuous Today line with label; 2/4 week zoom and Previous/Today/Next work | PASSING | TrackerTimeline.test.tsx week row, weekend shading, one Today line + label; TrackerProjectPage.test.tsx zoom and Previous/Today/Next |
| AC5 | Milestones show as diamonds with names and a dashed line through rows; add/remove still works | PASSING | TrackerTimeline.test.tsx diamond, name, dashed line; TrackerTimelinePanel.test.tsx add/remove |
| AC6 | Clicking a bar or item title opens the item's detail | PASSING | TrackerTimeline.test.tsx bar and title open; TrackerProjectPage.test.tsx navigates to /tracker/CA-1 |
| AC7 | Playwright e2e sets a start date on a card, sees a multi-day bar, drags it and sees new dates | WRITTEN, CI PENDING | scripts/e2e/timeline.e2e.mjs; browser download blocked here, runs in ui-screenshots.yml (npm run test:e2e) |
| AC8 | Drag moves start+due, edge drag changes one; saved via workItemMutations.ts; persists after reload; 409 reverts bar and shows error | PASSING | timelineReschedule.test.ts move/edge; TrackerTimeline.test.tsx drag; TrackerProjectPage.test.tsx optimistic move, 409 refresh to other person's dates, failure rollback + error; via applyItemPatch -> workItemMutations; reload covered by e2e |

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | Server: board cards read/write startDate | — | AC1 | DONE | 256dd012 |
| C2 | Client: start date field in card detail, bar spans start..due | AC1 | — | DONE | b54389fd |
| C3 | Vendor Kibo Gantt (split ≤300 lines), timeline on it with phase groups | AC2 | — | DONE | 5022c280 |
| C4 | Bar content: range, avatar, %, check | AC3 | — | DONE | 425c689b |
| C5 | Week header, weekends, single Today line, zoom/nav | AC4 | — | DONE | 051eb550 |
| C6 | Milestone diamonds + dashed lines | AC5 | — | DONE | 14141294 |
| C7 | Click opens item; drag move/resize persists, 409 revert | AC6, AC8 | — | DONE | c363a2b3 |
| C8 | Playwright e2e | AC7 | — | DONE | (this commit) |

| AC | Advanced by | Completed by |
|----|-------------|--------------|
| AC1 | C1 | C2 |
| AC2 | — | C3 |
| AC3 | — | C4 |
| AC4 | — | C5 |
| AC5 | — | C6 |
| AC6 | — | C7 |
| AC7 | — | C8 |
| AC8 | — | C7 |

## Log

- 2026-12-11 Issue #266 created from V's request. ACs frozen.

- 2026-12-11 C1 review round 1 BLOCKED (parseOptionalDate not exported; DATE->JS Date tz day shift). Round 2 APPROVED with 3 warnings, all applied:
  C1 plan (final): (1) Test first: card-update-parse.test.ts (startDate valid/null/bad; cardDateOrderError) + cards-start-date.integration.test.ts (PATCH startDate 200; GET /work-items and /work-items/:key show it; typeof start_date string on selectWorkItemRows/selectBoardWorkItemRows rows; start>due 400 with fieldErrors; due-only before start 400; both valid 200 / bad 400; null clears; stale version + bad dates 409; title-only PATCH on card with bad dates 200; activity changed has startDate). (2) Parse: export parseOptionalDate; card-update-parse accepts startDate, hasStartDate flag, cardDateOrderError(setFields, flags, lockedRow) only when hasStartDate||hasDueDate. (3) Write: requireBoardCard selects start_date::text; check only when version undefined or equals locked version (else existing 409 path); changed += startDate; returning start_date::text. (4) Read: CardResponseRow.start_date required, buildCardResponse startDate; selectFullCard + board.ts selects; selectBoardWorkItemRows start_date::text; selectWorkItemRows start/end ::text; serializeBoardWorkItem startDate. (5) Verify server tests, full suite, typecheck, lint, make check.

- 2026-12-11 C1 implemented and verified. Tests were red before the code (7 of 8 integration cases failed with the code stashed), green after.
  Verify on branch: `npm run test` 164 files passed, 0 failed (server 1653 passed, client 1883 passed); `RUN_INTEGRATION=1 npm run test --workspace=server` 252 files passed, 2 skipped, 0 failed; typecheck clean; lint clean; `make check` exit 0.
  Two existing tests needed updates for the new field: tracker-item-parsers.test.ts export list (+parseOptionalDate), card-response.integration.test.ts expected cards (+startDate: null).
  One earlier full integration run had 2 failures in notifications/sse and agent/retry; those 4 files passed 3 of 3 reruns on this branch and on clean main, so they look flaky and are unrelated to C1.
  AC1 is still FAILING until C2 (client field + bar).

- 2026-12-11 V chose "Lanjut sampai habis" (01:59Z): batch C2 to C8 without checkpoints, report before any push.
- 2026-12-11 C2 review APPROVED with 3 warnings, all applied: add updateCard to the detail page test mock; assert the draft settles after a save and a due-only edit sends dueDate; board saveCard now toasts the server's 400 reason (new BoardContext.saveCard.test.tsx). INFO applied: timeline model case for board start..due.
  "Its detail" for AC1 is the work-item detail page (TrackerDetailRail), which AC6 opens; the board side panel still has no start date field. Overdue stays tracker-only (isTaskOverdue reads endDate).
  Verify: tests red first (10 failing), green after; `npm run test` server 1653 passed, client 1893 passed; typecheck, lint clean; `make check` exit 0.

- 2026-12-11 C3 review APPROVED with warnings, all applied: both halves are role=group named by the phase header; 44px rows with one timeline row per sidebar row; long phase names truncate; Camel tokens only, no shadcn classes; sidebar rows plain li until C7; one today line placed at its column centre; milestones as GanttMarker li in a list labelled Milestones with a visible remove button; ordering and empty-count tests; no lanes or add-feature helper vendored.
  Behaviour changes from the old timeline: undated items are rows saying "No dates" (no separate Unscheduled list); items outside the window say "Outside this view"; one today line instead of one per row; the phase rollup chip stays in the group header; the phase header is a dot, caps name and count rather than a tinted heading. TrackerProjectPage colour test now checks the sidebar dot and the bar.
  Kibo adapted to a fixed window (windowStart, days) with string dates and no new deps; MIT notice in client/src/features/tracker/gantt/NOTICE.md. Drag lands in C7.
  Verify: C3 tests red first (8 failing), green after; `npm run test` server 1653 passed, client 1894 passed; typecheck, lint clean; `make check` passed.

- 2026-12-11 C4 review APPROVED with 5 warnings. Applied: same-day range shows one date (new shared formatDueRange, also used by the phase header and project card instead of their own copies); the range test uses an item that starts before the window and asserts its real start. Accepted: a one-day bar clips its content from the right (avatar first, then range, percent, check). E2E stays in C8.
  Verify: tests red first (3 failing), green after; `npm run test` server 1653 passed, client 1897 passed; typecheck, lint clean; `make check` passed.

- 2026-12-11 C5 review APPROVED with 2 warnings, both applied: the Today label and milestone labels sit under the header (Today first, milestones 24px lower) so they never cover the week row; a weekend day that is today keeps its red text, and weekends are shaded by background only (no neutral-400 text). INFO applied: separate gantt-day / gantt-column testids, week cells truncate with a title, the page test checks the week row after Next. Zoom and Previous/Today/Next were already working and tested; no change there. Header height 52 -> 64 for the week row.
  Verify: tests red first (6 failing), green after; `npm run test` server 1653 passed, client 1902 passed; typecheck, lint clean; `make check` passed.

- 2026-12-11 C6 review APPROVED with 2 warnings, both applied: the test asserts the diamond's rotate-45 and the line's border-dashed; the name keeps its warning-100 chip for readability. NOTICE.md lists the header and marker changes. Add/remove unchanged and still tested in TrackerTimelinePanel.test.tsx.
  Verify: test red first (1 failing), green after; `npm run test` server 1653 passed, client 1903 passed; typecheck, lint clean; `make check` passed.

- 2026-12-11 C7 review APPROVED with 5 warnings, all applied: the save reuses applyItemPatch (trackerItemPatch.ts; request gains dueDate) instead of a third copy, with itemsRef, a recovery block and a boolean loadData in useTrackerProjectData; only the dragged fields are sent, so a lone date stays alone on a move (rescheduleChange); the bar body is a real button, bar content uses spans, no dnd-kit describedby text; one DndContext for all bars (GanttDragArea) with move/start/end draggables; mouse sensor only (a touch swipe scrolls). INFO applied: preview resets on cancel, no handle on a clipped side, dnd-kit's own post-drop click guard is relied on (the page test waits 60 ms after a drop so the next test's click isn't swallowed).
  useTrackerProjectData kept under 300 lines by moving the project/phase state updaters to trackerProjectState.ts. Without onOpenItem the bar stays role=img (TrackerTimeline alone); the page passes navigate and rescheduleItem.
  Verify: tests red first (7 failing plus a missing module), green after; `npm run test` server 1653 passed, client 1919 passed; typecheck, lint clean; `make check` passed (mutation routing included). Real-browser drag is covered by C8.

- 2026-12-11 C8 review APPROVED with 3 warnings, all applied: the test waits for the card's own PATCH (/cards/:id, not the tracker route) after Save and after the drop, and checks 200 before reloading; the card goes in the first open (not done) column and the bar name is matched on its dates only. The e2e step in ui-screenshots.yml is not part of ci-ok, so AC7 counts only once that job is green on the PR. INFO applied: login, csrf, pickWorkspace and best-effort cleanup copied from collaboration.e2e.mjs; dates use UTC day math and the app's month names; drag from the bar's centre in 10 steps; the URL stays on the project after the drop.
  scripts/e2e/timeline.e2e.mjs sets a start date from the card detail, sees a multi-day bar, drags it two columns, sees the new dates, reloads, and checks the saved dates through GET tracker/items/:key.
  No red phase: the feature already exists from C1 to C7, so this acceptance test was written after it. Verify: `node --check` and biome clean; the API calls it makes were checked against the local dev server with curl. A local browser run isn't possible because this container blocks Playwright browser downloads, so the run happens in CI (`npm run test:e2e` in ui-screenshots.yml).

- 2026-12-11 Closing audit (independent subagent): AC1-AC6 and AC8 PASS, AC7 unverified locally but matches the real UI and API. Applied its warnings: the page test now checks the optimistic move, a 409 that shows the other person's dates after the refresh, and a failed save that puts the bar back with an error toast (mutation check: removing the rollback fails it); the AC table now has evidence. Kibo licence line checked against shadcnblocks/kibo license.md (MIT, "Copyright (c) 2023 — Present shadcnblocks").

## Amendments
