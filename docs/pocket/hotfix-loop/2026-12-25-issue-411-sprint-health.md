# Hotfix Loop — #411: Show sprint progress, capacity and health

- Issue: https://github.com/rfxlamia/camel/issues/411
- Contract: [project planning ADR](../adr/2026-12-project-planning.md), "Sprint planning and history" and "Estimates, capacity and reporting"
- Spec: [sprint health](../spec/2026-12-25-sprint-health/sprint-health.md)
- Branch: feat/411-sprint-health
- Baseline SHA: 6c45ddc3
- Education: implement-by-agent
- Sync: off
- Pacing: batch through all chunks (authorized 2026-12-25)

## Acceptance Criteria (frozen 2026-12-25)

| AC | Statement | Status | Evidence |
|----|-----------|--------|----------|
| AC1 | Given a running sprint of a live project with sprint planning on, When any member opens Planning, Then it shows the sprint goal (when set), the days remaining (from the later of today and the start date, to the end date) and the progress. A running sprint whose end date has passed shows as overdue, with the days past and no days remaining. Planned and ended sprints and projects with sprint planning off show no report. The report follows changes to the sprint, the project and its Tasks without a reload. | PASS | progress unit 9, integration 3, TrackerSprintReport 5, sprint panel/planning suites green; `make check`, `make typecheck` @ d9dc67ec; re-verified @ 3ecb4c25, audit MET |
| AC2 | Progress is completed Tasks divided by eligible Tasks of the sprint. Canceled Tasks are excluded, Subtasks and Epics are not counted, and a running sprint without eligible Tasks shows an empty state instead of a figure. | PASS | progress unit 9, integration 3, TrackerSprintReport 5, sprint panel/planning suites green; `make check`, `make typecheck` @ d9dc67ec; re-verified @ 3ecb4c25, audit MET |
| AC3 | Given a running sprint, Then the current scope is compared with the original commitment (the Tasks recorded at start) separately from the progress figure: how many were committed; of those, how many are completed, canceled or removed; and how many Tasks in the sprint now were added since. | PASS | progress unit 11, integration 4, TrackerSprintReport 7, sprints panel 31; `make check`, `make typecheck` @ f860252d; re-verified @ 3ecb4c25, audit MET |
| AC4 | Given time estimates are on, Then estimated effort completed is shown separately from the Task count, with how many eligible Tasks are not fully estimated. The percentage is left out when the estimated total is zero. With estimates off no estimated-effort-completed figure shows. | PASS | progress unit 14, integration 5, TrackerSprintReport 10, sprint history 4 and estimate history 6 integration; `make check`, `make typecheck` @ 40d4f9e5; re-verified @ 3ecb4c25, audit MET |
| AC5 | Given a running sprint that is not overdue and people with an estimate part on its open Tasks or Subtasks, Then each one's capacity for the rest of the sprint shows against their planned effort in the workspace, with unscheduled effort, overdue effort and the number of items without estimate beside it, also with estimates off. Capacity that is not configured reads differently from zero availability. Overload warns and never blocks any action. An overdue sprint shows no capacity and counts no overload. | PASS | capacity integration 6, TrackerSprintCapacity 2, CapacitySummary/CapacityPanel/WorkloadSection/TrackerProjectPage suites green; `make check`, `make typecheck` @ 8ad2246b; re-verified @ 3ecb4c25, audit MET |
| AC6 | Health is On Track, At Risk, Off Track or Insufficient Data, calculated by the server: gap (percentage of time passed minus percentage of eligible Tasks completed) up to 10 points On Track; over 10 and up to 25, or someone under capacity overloaded, At Risk; over 25, or overdue with open (eligible, not completed) Tasks, Off Track; no eligible Tasks Insufficient Data; the worst state wins. The evidence shows with it: time passed %, completed %, gap, days remaining or overdue, open Task count and who is overloaded. No field or endpoint sets health. | PASS | progress unit 22, progress integration 5, capacity integration 7, TrackerSprintHealth 3, report 10, panel 31; `make check`, `make typecheck`; `scripts/e2e/serial/sprints.e2e.mjs` 9/9 against the worktree stack; browser check of the running sprint @ c4e92c87; re-verified @ 3ecb4c25, audit MET |

Verification cases from the issue:

| Case | AC |
|---|---|
| Empty sprint | AC2, AC6 |
| Active sprint | AC1 |
| Overdue sprint | AC1, AC6 |
| Over capacity | AC5, AC6 |
| Count-only sprint (no estimates): progress, commitment and health still show | AC2, AC3, AC6 |
| Canceled work | AC2, AC3 |
| Estimates that add up to zero | AC4 |

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | Spec; pure progress and days calculation; progress endpoint; report on the running sprint in Planning (server and UI) | AC1, AC2 | — | DONE | d9dc67ec |
| C2 | Original commitment against current scope (endpoint and UI) | AC3 | — | DONE | f860252d |
| C3 | Estimated effort completed (endpoint and UI) | AC4 | — | DONE | 40d4f9e5 |
| C4 | Capacity against planned effort, reusing the workload module (endpoint and UI) | AC5 | — | DONE | 8ad2246b |
| C5 | Health with evidence; browser walkthrough in `scripts/e2e/serial/sprints.e2e.mjs` | AC6 | — | DONE | c4e92c87 |
| C6 | Hardening: list the new method in the api surface test (full suite failure) | — | AC1 | DONE | 38d41eaa |
| C7 | Hardening: say when no working day is left; close review test gaps | — | AC5, AC1 | DONE | 3ecb4c25 |

## Log

- 2026-12-25 Intake: the `needs-decision` label is outdated; the product owner
  decided the health thresholds on 2026-12-25 (copied into AC6 and the spec).

- 2026-12-25 AC list round 1: RETURNED by the independent reviewer (AC4/AC5 conflict on
  estimates off, unscheduled and overdue effort missing, early start, evidence not named).
  All applied. Planned dates and calendar days come from the task text ("whole days in
  the workspace's time zone, planned dates").

- 2026-12-25 AC list round 2: advisor approval: an independent reviewer approved the AC
  list and chunks (two INFO notes: export `workspaceToday`; the issue label is outdated).

- 2026-12-25 C1 plan reviewed (APPROVED round 1, 3 WARNING):
  1. Pure `tracker-sprint-progress.ts` (`sprintDays`, `taskProgress`; rounded down, canceled excluded), unit tests first.
  2. `tracker-sprint-report.ts` (running sprint of a live project with planning on, else null); `workspaceToday` exported from workload; `GET /tracker/sprints/:id/progress`; integration test.
  3. `getSprintProgress`, hook that reloads on project, items and sprint version.
  4. Report in the running sprint's section; component test first.
  5. Focused tests, integration on the worktree database, `make check`, `make typecheck`.
  Warnings applied: report lives in its own container component and the delete dialog moves
  out of the panel (300-line ceiling); the bar gets the server's rounded-down percentage
  (`floor(completed*100/eligible)`); the hook keys its answer by sprint and accepts no sprint.

- 2026-12-25 C1 DONE d9dc67ec. Verify: progress unit 9, integration 3, TrackerSprintReport 5, sprint panel/planning suites green; `make check`, `make typecheck` @ d9dc67ec.

- 2026-12-25 C2 plan reviewed (APPROVED round 1, 2 WARNING): pure `commitment()`; committed
  ids are the sprint log's `in_scope` rows; shown on its own line beside progress; unit,
  integration and component tests. Warnings applied: "done" always shows when something was
  committed, and additions show also when nothing was committed.
- 2026-12-25 C2 DONE f860252d. Verify: progress unit 11, integration 4, TrackerSprintReport 7, sprints panel 31; `make check`, `make typecheck` @ f860252d.

- 2026-12-25 C3 plan reviewed (APPROVED round 1, 3 WARNING): pure `effortProgress()` on
  estimates from `loadEstimatesForItems`; null while estimates are off; shown apart from the
  Task count. Warnings applied: the history's `total()` moved to the pure module and is reused;
  an unread estimate counts as unknown.
- 2026-12-25 C3 DONE 40d4f9e5. Verify: progress unit 14, integration 5, TrackerSprintReport 10, sprint history 4 and estimate history 6 integration; `make check`, `make typecheck` @ 40d4f9e5.

- 2026-12-25 C4 plan reviewed (APPROVED round 1, 2 WARNING): `sprintCapacity()` on
  `loadCapacityInputs`/`summarizeCapacity`; `CapacitySummary` reused with a `when` text;
  integration and component tests. Warnings applied: no user query without members; tests
  for unscheduled and overdue effort, early start, Subtask parts and finished work.
- 2026-12-25 C4 DONE 8ad2246b. Verify: capacity integration 6, TrackerSprintCapacity 2, CapacitySummary/CapacityPanel/WorkloadSection/TrackerProjectPage suites green; `make check`, `make typecheck` @ 8ad2246b.

- 2026-12-25 C5 plan reviewed (APPROVED round 1, 2 WARNING): pure `sprintHealth()` in the
  product owner's order; `health` in the report with overload names from capacity; pill and
  evidence line; unit, integration, component and e2e checks. Warnings applied: the gap reads
  "behind", "ahead" or "On pace"; insufficient data keeps time passed and overload.
- 2026-12-25 C5 DONE c4e92c87. Verify: progress unit 22, progress integration 5, capacity integration 7, TrackerSprintHealth 3, report 10, panel 31; `make check`, `make typecheck`; `scripts/e2e/serial/sprints.e2e.mjs` 9/9 against the worktree stack; browser check of the running sprint @ c4e92c87.

- 2026-12-25 Close-out gate 1 on 9b0ec129: exit 75 once (lock held by the #412 worktree),
  then 1 failure in `client/src/api.test.ts` (new method not listed).
- 2026-12-25 C6 plan reviewed (APPROVED round 1, no findings): add `getSprintProgress` to the
  list. The one-line draft was attached to the review.
- 2026-12-25 C6 DONE 38d41eaa. Verify: `make test-focused WORKSPACE=client FILE=src/api.test.ts` 67/67.

- 2026-12-25 Close-out gate 1 PASS on 38d41eaa: `make test-gate` exit 0 (server 2029
  passed, 92 skipped; client 3893 passed). Re-verified every AC on 38d41eaa: integration
  sprint-progress 5, sprint-capacity 7, sprint-history 4, estimate-history 6, sprint-live 9,
  sprints 16; `make check`; `scripts/e2e/serial/sprints.e2e.mjs` 9/9.

- 2026-12-25 AC audit on 38d41eaa: AUDIT: PASS (AC1-AC6 MET, no closing keywords).
- 2026-12-25 Code review on 38d41eaa: REVIEW: PASS, 5 NOTEs. Fixed here: foreign-workspace
  assertion on `sprintReport`, panel test for running-sprint-only, unused `now`. Left: the
  day-number helper repeats two lines of `capacity.ts`; `days()` repeats `count()`.
- 2026-12-25 Bug hunt on 38d41eaa: (1) Medium, proven by repro and failing tests: with only a
  weekend left, 0 planned of 0 although work is open. (2) Low: figures stale after midnight and
  capacity changes, filed #568. (3) Low, older: no reload after SSE reconnect, filed #569.
  (4) Low: one report load per item event, cost not measured; recorded in #568.
- 2026-12-25 C7 plan reviewed (APPROVED round 1, 2 WARNING): `workingDays` in the capacity
  answer and a note when it is 0; the calculation and health do not change; test gaps.
  Warnings applied: health can go from At risk to On track on such a weekend, reported to
  the product owner and in the PR; all criteria re-verified and audited again.
- 2026-12-25 C7 DONE 3ecb4c25. Verify: the two new tests failed before the change and pass
  after; focused suites green; `make check`, `make typecheck`.

- 2026-12-25 Close-out restarted on 3a07bb5a (code identical to 3ecb4c25): `make test-gate`
  exit 0 (server 2029 passed, 92 skipped; client 3895 passed). Re-verified every AC:
  integration sprint-progress 5, sprint-capacity 8, sprint-history 4, estimate-history 6,
  sprint-live 9, sprints 16; `make check`; `scripts/e2e/serial/sprints.e2e.mjs` 9/9.
- 2026-12-25 Second AC audit on 3a07bb5a: AUDIT: PASS (AC1-AC6 MET; the weekend finding is
  resolved without a calculation change; no closing keywords). Step 3 is not repeated.

- 2026-12-25 Merged origin/main 01a0efa9 (#412) as 61c059e2; one conflict in
  `client/src/api.test.ts`, both names kept. Migrated the worktree database. `make test-gate`
  exit 0 (server 2029 passed, 92 skipped; client 3925 passed). Integration sprint-progress 5,
  sprint-capacity 8, sprint-history 4, sprint-live 9, sprints 16, baselines 17; `make check`;
  sprints e2e 9/9. Audit of the merge: AUDIT: PASS.
- 2026-12-25 Seen once and not reproduced, not filed: one test of
  `tracker-estimate-history.integration.test.ts` ("stays the same after everything that can
  follow") failed, then 6/6 three times; output not kept, the auditor found no path from this
  branch. The first full suite after the merge failed once in `focus-session.switch.test.ts`
  (empty 404, the port clash of #321) and passed on rerun.

## Amendments
