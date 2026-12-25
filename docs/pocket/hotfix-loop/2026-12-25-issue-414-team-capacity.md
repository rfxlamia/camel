# Hotfix Loop — #414: Extend team workload with availability and capacity planning

- Issue: https://github.com/rfxlamia/camel/issues/414
- Contract: [project planning ADR](../adr/2026-12-project-planning.md), "Estimates, capacity and reporting" and "Identity, ownership and access"
- Branch: feat/414-team-capacity
- Baseline SHA: 4a719305
- Education: implement-by-agent
- Sync: off
- Pacing: batch through the last chunk (user authorization, 2026-12-25)

## Acceptance Criteria (frozen 2026-12-25)

| AC | Statement | Status | Evidence |
|----|-----------|--------|----------|
| AC1 | In the Dashboard Workload section, an Owner or Admin can set and clear weekly hours for any member; a member gets 403 for that. Any member, whatever their role, can add and remove availability exceptions for themself only; writing another person's gets 403. The server enforces both, a non-member gets 404, and every member can read weekly hours and availability. These controls are reachable also when the workspace has one member or no open work. | PASS | capacity-router.test.ts 28 passed, capacity.integration.test.ts 3 passed (own DB), CapacityPanel.test.tsx 7 passed, WorkloadSection.test.tsx 16 passed @ 533d2061 |
| AC2 | An availability exception (date range, available hours per working day, 0 = away) sets each covered working day's capacity to the lower of weekly hours / 5 and the exception hours; where exceptions overlap, the lowest wins. Capacity 0 (zero weekly hours, or away on every working day of the period, even without weekly hours) is reported and shown differently from capacity that is not configured. A member without weekly hours is otherwise not configured. | PASS | capacity.test.ts 8 passed, capacity.property.test.ts 2 passed, capacity.integration.test.ts 3 passed, WorkloadSection.test.tsx 16 passed @ 533d2061 |
| AC3 | Every member row keeps the #274 count view (open, in progress, per project, drill-down; Subtasks not counted) and the unassigned count stays. A member without weekly hours and not unavailable shows only that view for capacity and is never labelled overloaded. | PASS | WorkloadSection.test.tsx 19 passed, CapacitySummary.test.tsx 5 passed @ 23862026 |
| AC4 | Planned effort covers open work assigned to the member in every project and without a project; counts cover open Tasks as in AC3. For a Task whose time source is its assignees, each assignee gets their own part and Subtask estimates are not counted. For a Task whose time source is Subtasks, each open Subtask's parts go to the Subtask's assignees (also one not assigned to the Task) and the Task's own parts are not counted. Completed, canceled and deleted Tasks and Subtasks add no effort to any period. | PASS | effort.integration.test.ts 5 passed (own DB), effort.test.ts 15 passed @ a79fb3cd |
| AC5 | A member's part is spread evenly over the Monday–Friday days from start date to due date (`due_date` for Board items, `end_date` for Tracker items). With only one date it is spread over the Monday–Friday days of that date's week. With neither it is spread over the sprint's Monday–Friday days when the Task has a sprint with dates. Otherwise it is unscheduled. A range with no Monday–Friday day, or with start after due, is treated as having only the due date. | PASS | effort.test.ts 15 passed, effort.property.test.ts 2 passed, effort.integration.test.ts 5 passed @ a79fb3cd |
| AC6 | Unscheduled effort, overdue effort (the whole part of open work whose window ended before today, not added to any week) and the number of items without an estimate (per member: no known part for them) are each shown separately from planned effort; an unknown estimate is never counted as 0. | PASS | effort.test.ts 15 passed (a79fb3cd), CapacitySummary.test.tsx 5 passed, WorkloadSection.test.tsx 19 passed @ 23862026 |
| AC7 | The workload shows which members are overloaded (planned effort strictly above configured capacity in the shown week) and unavailable (capacity 0 in that week). In every picker that assigns a member to a Task or Subtask, a member is marked before being chosen when they are unavailable in the item's period, or when their planned effort in that period, plus their known part of this item if not already included, exceeds their capacity. The period is the item's AC5 window, or the current week when it has none or the window is past. The member can still be chosen. | FAILING | — |
| AC8 | The workload shows which members have an active Focus session, as the app's `isActiveFocusSession` defines it, and on which item. No session duration is shown or used as effort. | FAILING | — |

### Assumptions (approved with the list)

- Working days are Monday–Friday and weeks run Monday–Sunday; the product has no working calendar. Weekly hours are split equally over the five days.
- "Today" and the current week use the workspace time zone.
- Only the member changes their own availability (the issue names no one else).
- Tasks without a project, and Tasks of projects with time estimates off, have no live estimate, so they count as items without an estimate.
- Effort of open work whose dates are already past is shown separately as overdue effort, not moved into the current week.
- The team surface is the existing Dashboard Workload section, for this week or next week.
- A Subtask uses its own dates; with neither, the sprint of its Task, not the Task's dates.
- An unknown part adds no projected effort in a picker mark.

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | Weekly hours: table, Owner/Admin write, capacity read, editor in the Workload section, reachable with one member or no open work | — | AC1 | DONE | b02d2a1c |
| C2 | Availability exceptions: table, self-service write, pure capacity calculation, editor, capacity shown per member row (0 differs from not configured) | AC1, AC2 | — | DONE | 533d2061 |
| C3 | Pure effort spreading, effort loader, weekly report endpoint, public export for #411 | AC4, AC5 | AC6 | DONE | a79fb3cd |
| C4 | Workload rows: planned vs capacity, unscheduled, unestimated, overloaded, unavailable, count fallback, this week / next week switch | AC3, AC6 | AC7 | DONE | 23862026 |
| C5 | Projected capacity marks in assignee pickers | — | — | SPLIT | — |
| C5a | Preview endpoint and marks in the pickers of existing items | — | AC7 | DONE | 26600c80 |
| C5b | Marks in the pickers of the create forms | AC7 | — | DONE | ce97026b |
| C6 | Active Focus in the workload | AC8 | — | TODO | — |

## Log

- 2026-12-25 AC list review 1: RETURN (independent reviewer, sonnet). Wording for AC1-AC8, two assumptions and C1/C2 scope applied as proposed.
- 2026-12-25 AC list review 2 (fresh reviewer, sonnet): APPROVE. advisor approval: AC1-AC8 cover the issue and the two ADR sections; assumptions included. Frozen.
- 2026-12-25 C1 plan review 1: NEEDS_FIX (CRITICAL: `checkActorCanManage` answers 404, AC1 needs 403). Review 2: APPROVED. Plan: (1) additive `member_capacity` table (no row = not configured, 0 = zero), types in `db/types-capacity.ts`; (2) `capacity-router.ts` and `capacity-store.ts`, GET `/workload/capacity` returns every member, PUT `/workload/members/:userId/capacity` `{weeklyMinutes: 0..10080|null}` (not optional), order: params, membership 404, explicit 403, target 404, body 400, FK 23503 404; (3) `CapacityPanel` behind a "Capacity" button, keyed by workspace, outside the empty states, fetched on open, load and save errors shown, decimal text input (trimmed, comma accepted, invalid or >168 saves nothing); (4) tests first: router, scratch-schema integration, component.
- 2026-12-25 C1 DONE b02d2a1c. Verify: capacity-router.test.ts 13 passed; workload-router.test.ts 10 passed; RUN_INTEGRATION capacity.integration.test.ts 2 passed (own DB); CapacityPanel.test.tsx 5 passed; WorkloadSection.test.tsx 14 passed; make check passed; make typecheck no errors.
- 2026-12-25 C2 plan review: APPROVED round 1 (5 WARNING, all taken: dates read as text and `now` injected; no-working-day periods are not 'unavailable'; reload keeps data and ignores stale responses; load error visible; test mocks updated). Plan: (1) additive `member_availability` table and index; (2) pure `capacity.ts` (Mon-Fri, `capacityFor`), example and property tests; (3) GET `/workload/capacity` returns the current week in the workspace time zone with exceptions and capacity; POST/DELETE `/workload/members/:userId/availability` for the caller only; (4) `useCapacity` shared by rows and panel, `CapacitySummary`, own-row add and remove.
- 2026-12-25 C2 DONE 533d2061. Verify: the tests in the AC1 and AC2 rows; workload-router.test.ts 10 passed; make typecheck, make check and db-migrate (own DB) passed.
- 2026-12-25 C3 plan review 1: NEEDS_FIX (overdue effort could count twice; a 9999-12-31 date would loop forever). Plan revised: each part falls in exactly one bucket (unestimated, unscheduled, overdue, planned); dates outside 1970-2199 are ignored and share days are counted arithmetically; a single or weekend date gives that week's Monday up to the later of its Friday and the date; effective project and sprint come from the existing work item expressions; exceptions still load from the current week. A sprint with one date counts as that date's week.
- 2026-12-25 C3 plan review 2: APPROVED (2 WARNING taken: date shape checked in the pure function; one shared due-date expression). C3 DONE a79fb3cd. Verify: capacity-router 32, workload-router 10, effort 15, capacity 8 unit tests; integration effort 5, capacity 3, workload 2, workload-attention 3 passed; make typecheck and make check passed.
- 2026-12-25 C4 plan review: NEEDS_FIX (idle state ignored unestimated work), NEEDS_FIX (week switch must be the shared SegmentedControl), APPROVED round 3. Reading of AC3 judged faithful by the round 2 reviewer, text unchanged: 'only that view for capacity' means no capacity figure and no overload label; effort figures still show, as AC6 requires. C4 DONE 23862026. Verify: CapacitySummary 5, useCapacity 3, CapacityPanel 7, WorkloadSection 19 passed; make typecheck and make check passed.
- 2026-12-25 C5 SPLIT into C5a and C5b (too many picker surfaces for one hotfix). Surfaces: board card assignee chip, board context panel, tracker detail properties, tracker row, tracker row menu (C5a); tracker create fields and the title field command popover of the board, tracker and My Work create forms (C5b).
- 2026-12-25 C5a plan review: NEEDS_FIX (picker file at the 300-line cap; a Subtask part that never counts), APPROVED round 2 (3 WARNING taken: own tag in the context panel picker, open parent required, capacity counted without walking every day). C5a DONE 26600c80. Verify: assignment-preview integration 5, effort integration 5, capacity integration 3 passed (own DB); capacity 9, capacity-router 41, workload-router 10 unit; useAssignmentMarks 4, board and tracker assigneeMarks 2 + 2; board, tracker, workload, shared, pages client suites 2559 passed; make typecheck and make check passed.
- 2026-12-25 C5b plan review: NEEDS_FIX (My Work creates in its own workspace), APPROVED round 2. Plan as built: preview takes sprintId (ignored unless it counts under effectiveSprintId); hook takes workspaceId and sprintId; marks are built once per form and passed to the metadata picker and the title @ menu. Reading logged: the column auto-assign rule in ColumnSettings is not a picker for an item, so AC7 does not cover it. C5b DONE ce97026b. Verify: AddCard 28, useAssignmentMarks 6, TrackerCreateModal tests, capacity-router 44, assignment-preview integration 6 (own DB); client features, shared, pages 3550 passed; make typecheck and make check passed.
- 2026-12-25 C5b follow-up c938511f: the feature-module guard sees only committed files and rejected a one-line growth of the oversized taskFieldDefinitions.tsx; line removed, make check passed.
