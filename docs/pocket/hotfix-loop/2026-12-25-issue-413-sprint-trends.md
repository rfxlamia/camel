# Hotfix Loop — #413: Add sprint trends and burndown reporting

- Issue: https://github.com/rfxlamia/camel/issues/413
- Branch: feat/413-sprint-trends
- Baseline SHA: 944b206e
- ADR: [Project planning in Camel](../adr/2026-12-project-planning.md)
- Spec: [Sprint trends and burndown](../spec/2026-12-25-sprint-trends/sprint-trends.md)
- Education: implement-by-agent
- Sync: off
- Pacing: batch through all chunks (authorized 2026-12-25)

## Acceptance Criteria (frozen 2026-12-25)

| AC | Statement | Status | Evidence |
|----|-----------|--------|----------|
| AC1 | On Planning, a project with ended sprints shows completed Tasks per past sprint; with time estimates on, completed estimated time is shown separately, with the number of Tasks not fully estimated. A Task average and a time average are shown over the ended sprints that were not ended early (time over those of them that recorded estimates), with an empty state when there is none | PASS | trends integration 5, averages 4, TrackerSprintTrends 6 passed; browser check with made-up data @ 84ebf64c |
| AC2 | A sprint ended before its planned end date, by the day in the sprint's recorded zone, is marked and left out of the averages; ending on the planned end date is not early. A carried-over Task counts only in the sprint that finished it | PASS | trends integration (early left out, carry-over counted where finished, end on planned date not early), averages unit and UI tests passed; browser check @ 84ebf64c |
| AC3 | The running sprint and each ended sprint render a daily burndown of remaining Tasks, or of estimated hours on open Tasks when estimates apply (spec, "Time or Task counts"), with the number of open Tasks not fully estimated; unknown is never read as zero. Readable without colour and by keyboard and screen reader (chart plus table) | PASS | `make test-focused` TrackerBurndown 6 and burndownModel 3 passed; browser check on the worktree stack with made-up data (chart, table, both sprint states) @ 982753fc |
| AC4 | The burndown shows completed work separately from added, removed and canceled work, reopened work and changed estimates, following the spec's transition table and replay rules, and each day's figures reconcile with what remains | PASS | burndown unit 10, property 2, integration 5 passed; UI table lists each movement, the tooltip groups them into completed, added and taken out @ 982753fc |
| AC5 | A sprint ended early has a burndown that stops at its actual end day | PASS | burndown integration (ended sprint stops at its end day) and UI early-end test passed; browser check of an early sprint @ 982753fc |
| AC6 | While time estimates are off, the trends and a running sprint work from Task counts; an ended sprint uses Task counts when it recorded no estimates | PASS | `tracker-sprint-reports.integration` 1 passed (sprint run with estimates off shows Tasks, also after they are on again), burndown and trends integration and UI tests passed @ afb3af50 |
| AC7 | Trends and burndown of ended sprints are unchanged after later Task edits, transfers, reopening, deletion, and changes of the workspace time zone or estimate setting, except that turning estimates off hides time in the trends and turning them on again shows the same values | PASS | `tracker-sprint-reports.integration` 1 passed: identical after rename, reopen, re-estimate, transfer, soft and hard delete, zone change, workspace rename, estimates off and on @ afb3af50 |

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | Server burndown: pure replay, endpoint, time zone recorded at sprint end, spec | — | AC2, AC3, AC4, AC5, AC6, AC7 | DONE | eb3ee217 |
| C2 | Burndown on Planning for running and ended sprints | AC3, AC4, AC5 | AC6 | DONE | 982753fc |
| C3 | Server trends, sharing the history's outcome reading | — | AC1, AC2, AC6, AC7 | DONE | 7a4aea65 |
| C4 | Trends in "Ended sprints" | AC1, AC2 | AC6 | DONE | 84ebf64c |
| C5 | Integration simulation: several sprints, scope changes, re-estimation, carry-over, one early end, then edits and deletion | AC6, AC7 | — | DONE | afb3af50 |
| C6 | Pinned API key list lists the two new methods (test only, found by the gate) | — | — | DONE | 36532961 |
| C7 | Tests that fail when Planning drops or miswires the trends or burndown (code review finding); one chart comment corrected | — | — | DONE | b4ca63b0 |

## Log

- 2026-12-25 AC list frozen. advisor approval: independent reviewer (no advisor
  tool) returned it once (averages, early-mark zone, estimates-off wording,
  transition and replay rules, chunk mapping), then APPROVED the amended list.
- 2026-12-25 Data check: the sprint log holds dated in_scope, added, removed,
  completed, reopened, canceled, moved_on, closed and estimated rows, so every
  day of a past sprint can be replayed. Gaps, shown rather than filled: estimates
  before #410 (counted as not estimated) and the workspace time zone at the end of
  a sprint (recorded from this change on; older ended sprints are read in UTC, and
  nothing is backfilled).
- 2026-12-25 C1 plan reviewed (APPROVED round 1, 0 CRITICAL, 5 WARNING folded in):
  - What/test first: pure `tracker-sprint-burndown.ts` replays one sprint's log
    rows (each with its local day) into `{ start, days[] }` following the spec's
    transition table and replay rules; unit tests and a fast-check property first.
  - Where/how: `tracker-sprint-burndown-read.ts` reads a started sprint of a live
    project, its zone and log; no card is read; unit is time by the history's rule.
  - Route: `GET /tracker/sprints/:id/burndown` beside `/history`.
  - Zone: `tracker_sprints.time_zone TEXT` added, set in the existing end update.
  - Verify: focused unit, property and own-database integration tests, `make check`.
  - From the warnings: share the history's outcome and estimate reading instead of
    copying it; start, end and planned end days are read as text in the zone,
    `workspaceToday` gives today, row days are clamped and never go back; the
    property test checks against an independent model; the named edge cases and
    AC7 cases are tested; `zoneRecorded` is true while running; minutes are null
    when the unit is Tasks.
- 2026-12-25 C1 DONE eb3ee217. Verify: burndown unit 10 and property 2 passed;
  burndown integration 5 passed on the worktree database; sprint history 4,
  estimate history 6, sprint end 14 and sprint progress 22 passed;
  `make db-migrate` twice, `make check` and server `tsc` clean.
- 2026-12-25 C2 plan BLOCKED round 1 (missing "no estimates recorded" note),
  APPROVED round 2 (0 CRITICAL):
  - `getSprintBurndown` in `trackerSprintApi.ts`; the report hook becomes a
    fetcher-parameterised `useSprintFigures(load, signals)` used by both.
  - `TrackerBurndown.tsx`: "Burndown" disclosure that loads on open; summary with
    not-estimated counts, early-end, UTC and no-estimates notes; "Show daily
    figures" table with signed re-estimates.
  - Lazy `TrackerBurndownChart.tsx`: remaining line, solid completed bars, hatched
    work added and outlined work taken out (not netted), tooltip with every
    movement, legend that differs by shape and pattern; series mapping is a pure,
    tested function.
  - A small wrapper mounts report and burndown for the running sprint; ended
    sprints mount it in their opened body.
  - Tests first; `make test-focused`, `make typecheck`, `make check`, browser look.
- 2026-12-25 C2 DONE 982753fc. Verify: burndownModel 3, TrackerBurndown 6,
  TrackerEndedSprints 8, TrackerSprintsPanel 32, TrackerSprintReport 10 passed;
  `make typecheck` and `make check` clean; browser check on the worktree stack
  (chart animation turned off so the line draws at once).
- 2026-12-25 C3 plan reviewed (APPROVED round 1, 0 CRITICAL, 6 WARNING folded in):
  - History exports `historyOf` and its log read (for a list of sprints), so
    trends use the same outcomes and estimates.
  - `tracker-sprint-trends.ts`: ended sprints oldest first, ended day in the
    recorded zone, completed count and known completed time; time only while the
    project has estimates on.
  - `sprintAverages`: over sprints not ended early; every sprint that recorded
    estimates is in the time mean with its known time, and the number not fully
    estimated is shown beside it; nulls when there is nothing to average.
  - `GET /tracker/projects/:projectId/sprint-trends`.
  - Tests first: averages unit tests, own-database integration suite, `make check`.
- 2026-12-25 C3 DONE 7a4aea65. Verify: averages 4, trends integration 5,
  sprint history 4, estimate history 6, burndown integration 5 passed; server
  `tsc` and `make check` clean.
- 2026-12-25 C4 plan reviewed (APPROVED round 1, 0 CRITICAL, 5 WARNING folded in):
  - `getSprintTrends` in `trackerSprintApi.ts`; `TrackerSprintTrends.tsx` at the
    top of "Ended sprints", reloading on a fixed-length signal of ended sprint ids
    and the estimate setting.
  - Averages sentence with empty, no-estimates and unknown states; a table with
    the recorded end day, Tasks done, known time with "K not fully estimated",
    and an "Ended early" mark.
  - Lazy bar charts for Tasks and hours; early sprints striped and labelled;
    unknown time draws no bar. Chart styles shared with the burndown.
  - Tests first, existing suites stubbed for the new request.
- 2026-12-25 C4 DONE 84ebf64c. Verify: trendModel 2, TrackerSprintTrends 6,
  TrackerEndedSprints 8, TrackerSprintsPanel 32, TrackerPlanningGroups 36,
  TrackerPlanningPanel 15, TrackerProjectPage 184, TrackerDetailPage 79 passed;
  `make typecheck` and `make check` clean; browser check on the worktree stack.
- 2026-12-25 C5 plan reviewed (APPROVED round 1, 0 CRITICAL, 5 WARNING folded
  in: literal expected figures, movements over several days, a zone change that
  would move dates, a running sprint with estimates off, and a sprint whose Tasks
  had estimates while they were off): new own-database simulation suite, test only.
- 2026-12-25 C5 DONE afb3af50. Verify: simulation 1 passed on the worktree
  database; `make check` and server `tsc` clean.
- 2026-12-25 All chunks done. Close-out is handed to a fresh agent.
- 2026-12-25 PR screenshots taken with made-up data (demo account, `prdemo`
  profile): ended sprints before and after, an early sprint's burndown and the
  running sprint's burndown. Not uploaded yet. Keyboard check in the browser:
  the chart takes focus and arrow keys move its tooltip.
- 2026-12-25 Close-out started; `origin/main` was still 944b206e, so there was
  nothing to merge. The first `make test-gate` failed on one test: the pinned API
  key list in `client/src/api.test.ts` lacked `getSprintBurndown` and
  `getSprintTrends`. C6, a hardening chunk (no AC), adds the two keys; plan
  reviewed (APPROVED round 1, 0 CRITICAL). All 16 `tracker-sprint*` and
  item-create sprint integration files passed on the worktree database.
- 2026-12-25 Close-out on 2c863eb5 (after merging `origin/main` 4e764c18):
  `make test-gate` passed on the second run (the first had one 404 in the
  unchanged `tracker-items.reorder.test.ts`, the port-clash flake #321). AC
  audit PASS, all seven MET. Bug hunt: nothing Medium or higher. Code review:
  one BLOCKING, no test failed without the mounted UI (confirmed).
- 2026-12-25 C7 plan reviewed (APPROVED, 0 CRITICAL, 2 WARNING folded in). Nine
  temporary mutations (each mount removed, `ended`, `estimatesOn` and the sprint
  id miswired) each failed a new assertion.
- 2026-12-25 Low findings filed: #575 (`CET` read as a fixed offset, predates
  the branch), #576 (card header and trends can show different end dates).
  Dismissed as not reproduced: an estimate saved while its sprint ends could be
  logged after the closing rows and change only the burndown's unit; no way to
  produce that order was shown.
- 2026-12-25 Code review confirmed the fix diff (PASS). Close-out restarted on
  a0cef1cb (last code commit b4ca63b0): `make test-gate` passed (guards 218,
  server 2045 passed and 92 skipped, client 3943, feature-modules 192), and a
  fresh AC audit returned PASS with all seven criteria MET.

## Amendments
