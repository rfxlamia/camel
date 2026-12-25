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
| AC1 | On Planning, a project with ended sprints shows completed Tasks per past sprint; with time estimates on, completed estimated time is shown separately, with the number of Tasks not fully estimated. A Task average and a time average are shown over the ended sprints that were not ended early (time over those of them that recorded estimates), with an empty state when there is none | FAILING | — |
| AC2 | A sprint ended before its planned end date, by the day in the sprint's recorded zone, is marked and left out of the averages; ending on the planned end date is not early. A carried-over Task counts only in the sprint that finished it | FAILING | — |
| AC3 | The running sprint and each ended sprint render a daily burndown of remaining Tasks, or of estimated hours on open Tasks when estimates apply (spec, "Time or Task counts"), with the number of open Tasks not fully estimated; unknown is never read as zero. Readable without colour and by keyboard and screen reader (chart plus table) | FAILING | — |
| AC4 | The burndown shows completed work separately from added, removed and canceled work, reopened work and changed estimates, following the spec's transition table and replay rules, and each day's figures reconcile with what remains | FAILING | — |
| AC5 | A sprint ended early has a burndown that stops at its actual end day | FAILING | — |
| AC6 | While time estimates are off, the trends and a running sprint work from Task counts; an ended sprint uses Task counts when it recorded no estimates | FAILING | — |
| AC7 | Trends and burndown of ended sprints are unchanged after later Task edits, transfers, reopening, deletion, and changes of the workspace time zone or estimate setting, except that turning estimates off hides time in the trends and turning them on again shows the same values | FAILING | — |

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | Server burndown: pure replay, endpoint, time zone recorded at sprint end, spec | — | AC2, AC3, AC4, AC5, AC6, AC7 | DONE | eb3ee217 |
| C2 | Burndown on Planning for running and ended sprints | AC3, AC4, AC5 | AC6 | TODO | — |
| C3 | Server trends, sharing the history's outcome reading | — | AC1, AC2, AC6, AC7 | TODO | — |
| C4 | Trends in "Ended sprints" | AC1, AC2 | AC6 | TODO | — |
| C5 | Integration simulation: several sprints, scope changes, re-estimation, carry-over, one early end, then edits and deletion | AC6, AC7 | — | TODO | — |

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

## Amendments
