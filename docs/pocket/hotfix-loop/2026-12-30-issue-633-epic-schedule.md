# Hotfix Loop — #633: Replace Project Phases with Epics and automatically migrate existing data

- Issue: https://github.com/rfxlamia/camel/issues/633
- Branch: feat/633-epic-schedule (worktree `epic-schedule`, own DB `camel_kanban_epic_schedule`)
- Baseline SHA: a5e5463b
- Education: implement-by-agent
- Sync: off
- Pacing: batch through increment 1 (authorized 2026-12-30: "berhenti hanya ketika increment 1 selesai")
- Scope: increment 1 only (issue AC 1.1 and 1.2). Increments 2 (migration) and 3 (Epics throughout) need their own go-ahead.
- Effort agreed: 4 chunks, ~14 files, ~9 subagents; worst case 8 chunks, 18 subagents, ~28 files. The plan now has 5 chunks (C3 split into C3a, C3b); C4 may split, worst case still 8.

## Acceptance Criteria (frozen 2026-12-30; advisor approval: independent reviewer round 2 APPROVED, scope = issue 1.1 and 1.2, design choices D1-D5 flagged for the user at handoff)

Source for all: issue body, sections 1.1 and 1.2, plus the 2026-12-30 triage comment ("Epics follow the Phase rule for completion with open tasks").

| AC | Statement | Status | Evidence |
|----|-----------|--------|----------|
| AC1.1 | Epics carry optional start date, target date, manual order within the project, actual completion date and completion reason. See sub-statements below. | FAILING | — |
| AC1.2 | The Phase completion rule applies to Epics. See sub-statements below. | FAILING | — |

### Design choices (not in the issue; flagged for the user at handoff)

- D1 Storage: reuse `cards.start_date` and `cards.end_date` for an Epic's start and target date (API names `startDate`, `targetDate`). Add `cards.completed_on DATE` and `cards.completion_reason TEXT`, set only on Epics (CHECK). `cards.completed_at` stays a Task timestamp.
- D2 Order: store in `cards.position` (Epics are all 0 today, `idx_cards_workspace_position` is non-unique). Order is per project, independent of Planning group order. The backfill orders by key per project, only for Epics at `position = 0`, so a second run changes nothing.
- D3 Completion goes through the existing member-level `PATCH /tracker/epics/:id` with `state: "done"` plus optional `completedOn` and `reason`; no manager-only endpoint, so "permissions as before". Events stay `tracker_epic_updated` with `from`, `to`, `reason` and `completedOn` in the payload.
- D4 The "complete at least one task first" prerequisite is dropped, because the Phase rule has none.
- D5 The Done Epic guard stays for joining, creating or reopening-from-finished cards. Open Tasks already in an Epic when it is completed stay open and may move between open statuses. Only `cards_check_epic` changes (require the OLD status to be finished on UPDATE); `cards_check_subtask` already ignores open-to-open moves and only gets a test. New open Tasks still cannot join a Done Epic.

### AC1.1 sub-statements (server integration tests via `RUN_INTEGRATION=1 make test-focused`, drawer tests via `make test-focused`)

- a. (also: a grep or test shows My Work and other `end_date` readers skip Epics) Given an Epic with no dates, when the project Epic list or the PATCH response is read, then `startDate`, `targetDate`, `completedOn`, `completionReason` are `null`.
- b. Given an Epic, when PATCH sets `startDate` and/or `targetDate` (`YYYY-MM-DD` or `null`), then they persist. Given a start date after the target date (a stored value counts when only one is sent), then the API answers 400 `{ error, fieldErrors }` through `parseWith`/`sendValidationError` and nothing is saved. Equal dates are valid.
- c. Given three Epics in a project, when one is reordered, then `GET .../epics` returns the new order after reload and after a rebalance at `MIN_SPACING`, and a stale `version` answers 409. The `position` backfill gives existing Epics a key order.
- d. Given the Epic drawer, when a member edits start date, target date or order, then the change saves. A drawer test with a rejected save asserts the error text and that a Retry saves; progress and other Epic data are unchanged.
- e. Every write in a-d records `tracker_epic_updated` through `recordActivity` in the same transaction, with the changed fields in the payload.
- f. Given an archived project, when these fields are written, then the write is refused as for other Epic edits (test).
- g. Given the schema files, when `make db-migrate` runs twice on a database that has Epics, then it succeeds and a hash of the Epic and assigned-Task rows is equal before and after the second run.

### AC1.2 sub-statements

- a. Given an Epic with open Tasks (item type task, `epic_id` = this Epic, `deleted_at` null, status category not completed or canceled), when PATCH sets `state: "done"` without a trimmed `reason`, then 400 with `fieldErrors.reason` and nothing changes. With a reason (at most 500 chars) the Epic is Done, `completedOn` is the given date or today (a date after today+1 is a 400 on `completedOn`), `completionReason` is stored, and the open Tasks stay open and keep their statuses.
- b. Given an Epic with no open Tasks, when set to Done, then no reason is needed and `completionReason` is `null`, including an Epic with zero or only canceled Tasks. The open-Subtasks-under-canceled-Tasks refusal stays as today.
- c. Given a Done Epic that kept open Tasks, then those Tasks can move between open statuses (D5), and a new open Task still cannot join it.
- d. Given a Done Epic, when it is reopened by PATCH (`state` planned or in_progress) or by ancestor reopening (a finished Task under it is opened), then `completedOn` and `completionReason` are cleared and the event records the reopen. Each path has a test.
- e. Progress rollup, member permissions and the archived-project restriction behave as before; the existing Epic suites stay green.
- f. Drawer: choosing Done on an Epic with open Tasks asks for a reason. A test with a rejected save asserts the message, that the typed reason is kept, and that Retry saves.

## Chunks

| # | Scope (plan bullets go in the Log before each chunk) | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | Server: `completed_on`, `completion_reason` columns and CHECKs, serialize all four fields, PATCH dates + 400, activity | — | AC1.1 a,b,e,f,g | DONE | b336332e |
| C2 | Server: `position` backfill, ordered list, reorder PATCH with version and rebalance | — | AC1.1 c,e,f | DONE | 282f70b1 |
| C3a | Server: completion rule in PATCH (reason, completedOn, drop prerequisite), reopen clears (PATCH and ancestor reopening) | — | AC1.2 a,b,d,e | DONE | 3f3e7523 |
| C3b | Server: D5 exception in `cards_check_epic` (folded into C3a) | — | AC1.2 c | DONE | 3f3e7523 |
| C4 | Client: drawer dates, order control, completion reason, failure and retry (may split into C4a dates+order and C4b completion) | AC1.1, AC1.2 | AC1.1 d, AC1.2 f | TODO | — |

## Log

- 2026-12-30 Setup: worktree created. Docker was stopped; started OrbStack and `camel-kanban-db`, `camel-kanban-redis` containers (local only).

- 2026-12-30 AC review round 1: RETURNED (product questions on D3-D5, technical on columns, triggers, ancestor reopening). Draft revised with design choices D1-D5.

- 2026-12-30 AC review round 2: APPROVED. Notes applied: D5 touches only `cards_check_epic`; open-task count excludes deleted; My Work `end_date` check added.

- 2026-12-30 C1 plan (pre-review):
C1 plan (Epic dates, read fields, schema):
  1. schema.sql: `ALTER TABLE cards ADD COLUMN IF NOT EXISTS completed_on DATE, completion_reason TEXT`; idempotent DO-block CHECKs `cards_epic_completion_shape` (completed_on/completion_reason NULL unless item_type='epic'; reason NULL when completed_on NULL) and `cards_epic_date_order` (epics: start_date <= end_date when both set). Add both columns to `Cards` in db/types.ts.
  2. New `tracker-epic-serialize.ts` (EpicRow, serializeEpic) extracted from tracker-epic-store.ts (299 lines, over the cap); serialization adds startDate, targetDate (cards.end_date), completedOn, completionReason via `formatDate`. selectEpics selects the four columns.
  3. tracker-epics.ts: updateBody gains `startDate`, `targetDate` (calendarDate | null, optional); route parses with `fieldErrors: true`.
  4. updateEpic: `updateInTransaction` merges dates with stored values, returns new `bad_dates` result when start > target (route answers via sendValidationError with fieldErrors on the date field, nothing written, no version bump); writes start_date/end_date; `changed` gets "startDate"/"targetDate" so the existing `recordEpicActivity` event carries them; bump version as today.
  5. Tests in new `tracker-epic-schedule.integration.test.ts`: null defaults (list + PATCH response), set/clear, equal OK, inverted -> 400 with fieldErrors (both inputs, and one input vs stored), stale version 409, archived project refusal, activity row in same transaction, plus running the schema twice leaves Epic and assigned-Task rows identical; grep-based check that My Work does not read Epic end_date.
  Files: schema.sql, db/types.ts, tracker-epic-store.ts, tracker-epic-serialize.ts (new), tracker-epics.ts, new test (6; tests exempt from size).
  
- 2026-12-30 C1 plan review round 1: CRITICAL x3, all addressed in the plan: (1) `cards_epic_date_order` is added `NOT VALID` so existing rows cannot break migration (the generic work-item path already excludes epics: `tracker-item-update-write.ts:140,200`); (2) stale version is checked first, so 409 wins over 400, with a test; (3) dates are compared and written as `YYYY-MM-DD` strings (`::date`), an unchanged date is a no-op (no version bump, no event), with a test. Test list also covers POST/GET reads, `changed` payload, archived write with a real change, row hash before and after a second schema run, and My Work with an Epic that has a target date.

- 2026-12-30 C1 DONE b336332e. Verify: `RUN_INTEGRATION=1 make test-focused ... tracker-epic-schedule.integration.test.ts` -> 9 passed; all 8 other tracker-epic*.integration suites pass (tracker-ancestor-reopening had one 5s timeout under load, passes on rerun 29/29); `make check` clean; `tsc --noEmit` clean; `make db-migrate` twice OK on own DB. My Work: Epics cannot be assigned (assignee writes go through the work-item path that excludes `item_type='epic'`, tracker-item-update-write.ts:140,200), so Epic `end_date` never reaches My Work.

- 2026-12-30 C2 plan (pre-review). Deviation from D2: order is stored in a new column `cards.epic_position DOUBLE PRECISION` (NULL = not placed yet), not in `cards.position`, because `position = 0` cannot serve as an "unplaced" sentinel (positionBetween can return 0) and the backfill must be idempotent.
  1. schema.sql: `ADD COLUMN IF NOT EXISTS epic_position`; backfill `UPDATE cards ... SET epic_position = row_number() OVER (PARTITION BY project_id ORDER BY key_number, id) * 1024 WHERE item_type='epic' AND epic_position IS NULL`, wrapped in `set_config('camel.archived_write','on',true)` and reset afterwards so Epics of archived projects do not trip `cards_check_archived`; CHECK (epic_position IS NULL OR item_type='epic') idempotent DO-block. db/types.ts gets the column.
  2. `createEpic` places a new Epic last (max + POSITION_GAP in its project). `selectEpics`/`serializeEpic` add `position`; `listEpics` orders by `epic_position, key_number`.
  3. PATCH body gains `afterEpicId: positive int | null` (null = first). `updateInTransaction` locks the project's Epics (`forNoKeyUpdate`, ordered by position), validates the anchor is another live Epic of the same project (else 400 with `fieldErrors.afterEpicId`), no-ops when the Epic already follows the anchor, computes the slot with `positionBetween` and on RangeError (spacing < MIN_SPACING) respaces all siblings with `rebalance()`. The Epic's own row gets a version bump (so archived projects refuse it). `changed` gets "order".
  4. Tests in the schedule suite: three Epics reorder (first/middle/last) persists across a fresh GET; stale version 409; anchor from another project or itself or deleted -> 400; no-op reorder keeps version/no event; forced tiny spacing triggers a rebalance that keeps the intended order; archived project refuses; event payload `changed` includes "order"; new Epic lands last; backfill gives existing Epics key order and a second schema run changes nothing (row hash).
  Files: schema.sql, db/types.ts, tracker-epic-serialize.ts, tracker-epic-store.ts (+ a new `tracker-epic-order.ts` for the anchor/position logic to keep the store under 300 lines), tracker-epics.ts, schedule test.

- 2026-12-30 C2 plan review round 1: CRITICAL x3, addressed: (1) conversion: `writeCard` clears `epic_position`, `completed_on`, `completion_reason` when a card stops being an Epic and places a new Epic last; the epics-only CHECK on `epic_position` is dropped and C1's date-order CHECK is dropped too (Tasks can hold inverted dates and convert; the API alone enforces order); (2) a project move places the Epic last in the target and `afterEpicId` with `projectId` is a 400; (3) a reorder first locks all live Epics of the project in one statement ordered by id, and the order writes happen after the refusal checks. The archive trigger now also lets an `epic_position`-only write pass (sibling respacing needs no version bump; an anchor is an id, so a stale client cannot be misled), and the backfill sits after that trigger in the file.
- 2026-12-30 C2 DONE 282f70b1. Verify: schedule suite 21 passed (reorder first/middle/last, 409, bad anchors, no-op, respace, archived, refused combined PATCH, move to another project, backfill under an archived project plus second run, conversion both ways); 11 other tracker epic/convert/ancestor suites pass; `make check` clean; `tsc` clean; `make db-migrate` twice OK.

- 2026-12-30 C3 (C3a and C3b merged: the trigger change is ~5 lines) plan, written for the scope after the code draft existed; reviewed with the draft diff attached:
  1. `tracker-epic-state.ts`: `completionRefusal` keeps only the open-Subtasks-under-canceled-Tasks refusal (D4 drops "open Tasks" and "complete at least one"); new `openTaskCount` (task, `epic_id`, not deleted, not completed/canceled) and `planCompletion` (reason trimmed, max 500, required only when open Tasks exist; `completedOn` not after today+1; sets `completed_on` = given or today, `completion_reason` = reason only if open Tasks).
  2. PATCH body gains `reason`, `completedOn`; they are a 400 unless the same PATCH moves the state to done. Completing writes the columns and puts `openTasks`, `reason` in the activity payload; leaving Done by PATCH clears both and records `reopened: true`.
  3. `reopenEpic` (ancestor reopening) clears both columns.
  4. `cards_check_epic`: a status change only counts as "opens a card" when the OLD status was completed or canceled (D5); `cards_check_subtask` needs no change (its `opens` flag already ignores open-to-open).
  5. Tests: rewrite the old refusal tests in tracker-epic-state (no prerequisite, reason rules, no reason when nothing is open, reopen clears, open Task of a Done Epic may start but a new one cannot join), adjust tracker-epic-move (open Subtasks refusal) and the two lock-order tests.

- 2026-12-30 C3 plan review round 1 (with draft diff): CRITICAL x1, fixed: ancestor-reopening path had no test and its event lacked `reopened: true`; both added. Warnings noted: restoring a deleted open Task into a Done Epic is refused (stricter than D5, kept: it is a join); legacy Done Epics have `completedOn` null (client must handle); concurrent test not added (lock analysis: Epic row lock plus trigger FOR SHARE).
- 2026-12-30 C3 DONE 3f3e7523. Verify: tracker-epic-state 24 passed, tracker-epic-reopening 20, tracker-ancestor-reopening 29, tracker-epic-move 11, other epic suites green; `make check` and `tsc` clean.

- 2026-12-30 C4a plan (client: dates and order in the Epic drawer, no code yet):
  1. Types and transport: `TrackerEpic` gains `startDate`, `targetDate`, `completedOn`, `completionReason` (string | null) and `position` (number | null); `updateTrackerEpic` patch gains `startDate`, `targetDate`, `afterEpicId`, `reason`, `completedOn`; the `makeEpic` fixture gets the nulls.
  2. `useEpicDraft`: `startDate` and `targetDate` become draft fields saved with the text fields (null clears); comparisons stay string-safe; a 4xx on dates keeps the draft and shows the server message with Try again, like a refused title.
  3. `EpicDrawer`: two `type="date"` inputs "Start date" and "Target date" (clear by emptying), committed on change/blur through the draft.
  4. Order: the drawer shows "Position N of M" with "Move earlier" and "Move later" buttons (disabled at the ends, hidden when the list is not loaded). They call a new prop `onReorder(afterEpicId | null)` that `TrackerEpicPanels` sends as `PATCH {version: latest.version, afterEpicId}` through `epics.change`, so the list reloads in saved order; a failure toasts the server message. `EpicManager` lists in saved order, closed ones no longer pushed last (search still filters). Picker is unchanged.
  5. Tests: drawer test for dates save, rejected-date message with kept draft and Try again that saves; reorder buttons call `onReorder` with the right anchor and disable at the ends; Manager shows saved order. `make test-focused` for the touched client tests, `make typecheck`, `make check`.
  Files: trackerTypes.ts, trackerEpicApi.ts, useEpicDraft.ts, EpicDrawer.tsx (272 lines: the new fields go into a new `EpicSchedule.tsx` component), TrackerEpicPanels.tsx, EpicManager.tsx, fixture, tests. C4b (completion reason UI) follows with its own plan.

- 2026-12-30 C4a plan review round 1: CRITICAL x2, plan revised: (1) reorder never races a draft save: the move buttons are disabled while the draft is saving or unsaved or a move runs, and the move sends `draft.latest().version`; a 409 gets its own toast ("Someone else changed this Epic first. The list shows the latest order.") and the list reloads through `epics.change`; a failure test is added. (2) `findEpics` stays as is (filter picker, overview, planning panel use it); `EpicManager` gets a new `searchEpics` that filters by text and keeps the server's saved order; the drawer gets `siblings` (the project's Epics in saved order) and shows "Position N of M" from it. Also: date inputs map "" to null, null-safe `run()` in the draft, dates travel with the text fields in one PATCH, `reason`/`completedOn` stay out of the patch type until C4b, labelled buttons with the Epic key, a polite live region for the position, 44px targets on coarse pointers.

- 2026-12-30 C4a DONE 6855152c. Verify: EpicDrawer 30 tests, TrackerPlanningPanel 29 (incl. reorder success and 409 toast), EpicFilter, useEpicDraft, epicMove, TrackerPlanningGroups all pass; `make typecheck`, `make check`, `make lint` clean.

- 2026-12-30 C4b plan (client: completion with a reason; no code yet):
  1. `canOfferDone` goes away: Done is always offered (server rule D4). `epicState.ts` keeps `EPIC_STATES` and `newTaskEpicId`.
  2. `useEpicDraft`: new `setReason(text)`; when the state edit being sent is `done` and a trimmed reason exists, the PATCH carries `reason`; a successful save clears it. `EpicChanges` gains `reason?: string`; `trackerEpicApi` patch gains `reason?: string`. A 4xx on the state keeps today's handling (state edit dropped, message shown); the typed reason lives in the drawer, so it survives. A network or 5xx failure keeps the state edit and the reason, and "Try again" resends both.
  3. New `EpicCompletion.tsx`: when the person picks Done and the Epic has open Tasks (count from `items`: no Subtasks, status category not completed or canceled), the drawer shows a panel "N open tasks stay open. Say why this epic is done." with a required Reason textarea (max 500), buttons "Complete epic" (sends state done + reason) and "Cancel". With no open Tasks, Done saves at once, as for other states. Picking another state closes the panel.
  4. A Done Epic shows "Completed on <date>" (nothing when `completedOn` is null, as for Epics completed before this change) and its reason.
  5. Tests: Done is offered without a completed task; Done with open tasks opens the panel and sends nothing until a reason is typed; confirm sends `{state: "done", reason}`; a refused save (400) shows the server message and keeps the typed reason and the panel; a network failure then Try again resends state and reason; Done with no open tasks sends at once; a Done Epic shows its date and reason; update the old "offers Done only with a completed task" test.
  Files: epicState.ts, useEpicDraft.ts, trackerEpicApi.ts, new EpicCompletion.tsx, EpicDrawer.tsx (about 300 lines: extract if over), EpicDrawer.test.tsx, and callers of `canOfferDone`.

- 2026-12-30 C4b plan review round 1: CRITICAL x3, plan revised: (1) a refused `done` (server wants a reason the client did not expect) opens the panel: the draft counts refused-done saves and the drawer opens the panel on each new one; (2) the reason lives in the draft (sent only together with state done, cleared on success or discard, kept after a 4xx so "Complete epic" is the retry, kept after a network or 5xx failure so "Try again" resends both); the panel's open flag is drawer state, closed by Cancel or when the Epic is done; (3) Escape inside the panel is `preventDefault`ed and only cancels the panel; `isUnsaved` and `flush` count a typed reason so Back/Close ask before dropping it. Also: State field moves to a new `EpicStateField.tsx` (EpicDrawer.tsx is at 301 lines), real labels, focus to the textarea on open and back to the select on cancel, `maxLength` 500, open count excludes Subtasks, "Completed on" formats the date without a UTC shift, tests for zero tasks, canceled to done, the refused-done race and the two retry paths (named "Complete epic" retry and "Try again" retry).

- 2026-12-30 C4b DONE 185a8e98. Verify: EpicDrawer 38 tests (reason panel, refused 400 keeps panel and reason and "Complete epic" retries, network failure and "Try again" resends both, unexpected server demand opens the panel, Escape/Cancel, zero tasks and canceled to done, completed date and reason, leave-with-reason question); TrackerPlanningPanel 27, EpicFilter, TrackerPlanningGroups, TrackerCreateModal, useEpicDraft pass; `make typecheck`, `make lint`, `make check` clean.

- 2026-12-30 Close-out: test-gate green on 6855152c+ (HEAD before hardening). AC audit round 1 FAIL (test gaps only: archived completion, My Work, "other data unchanged"); code review PASS with 1 Medium; bug hunt found 2 High and 2 Medium, each proven by a failing test before the fix (failing: Subtask under an open Task blocked completion with a reason; inverted stored dates blocked every PATCH; restoring a trashed open Task into a Done Epic; open Subtask under an open Task of a Done Epic).
- 2026-12-30 H1 hardening plan (written after the fix draft; reviewed with the draft diff):
  1. `completionRefusal`: the open-Subtask refusal counts only Subtasks of canceled Tasks (what its message already says).
  2. `planDates`: the start-before-target check runs only when the request sets a date, so Epics holding inverted dates (converted Tasks) can still be edited, reordered, completed and reopened.
  3. `cards_check_epic`: restoring a Task from the trash no longer counts as opening a card; `cards_check_subtask`: the Done Epic refusal applies only below a canceled Task.
  4. Client: a date input commits at once only for a whole date; an emptied value waits for blur. Event label `reopened` is not set for Done to Canceled.
  5. Tests: the four failing server tests, archived completion/reopen, inverted stored dates, drawer date-blur test with "other data unchanged"; tracker-epic-move expectation back to 400 `fieldErrors.reason`.

- 2026-12-30 H1 plan review round 1: APPROVED. Decisions recorded: restoring a trashed open Task into a Done Epic is now allowed (D5 addendum; reverses the earlier "a join" reading, because a Done Epic may now legitimately hold open Tasks); canceling an open Task that holds open Subtasks inside a Done Epic is checked by no trigger (predates the branch; to be filed as an issue after a second opinion).
- 2026-12-30 H1 DONE 5ac5516c. Verify: tracker-epic-state 29 passed, tracker-epic-schedule 22, tracker-epic-move 11, other epic/convert/subtask suites pass, EpicDrawer 39, `make check`, `make typecheck` clean.

- 2026-12-30 Close-out restart: test-gate green on the H1 HEAD (server 2077 passed, client 4471, scripts 192). AC audit round 2 FAIL on AC1.1a only (My Work claim needed a test, not an argument). Test added at 4834d024: an assigned Task is converted to an Epic and given a target date in the past; `summarizeAssignedActiveTasks` goes from 1 to 0, so it never reaches My Work (the test passed without a code change, so no fix was needed).

- 2026-12-30 U1 (user request after the increment-1 handoff: "the place to manage an epic in the drawer is hidden; show an arrow icon on hover in the Epics side panel that opens the drawer"). Plan:
  1. `PlanningEpicPanel`: each Epic row becomes a wrapper holding the existing filter button plus a sibling icon button (ChevronRight, `aria-label="Open details of <key>"`, no nesting of buttons). The icon is hidden until the row is hovered or has focus inside (`group-hover`, `group-focus-within`) and always visible on coarse pointers; it keeps a 44px target there. New prop `onOpen(id, button)`.
  2. `TrackerPlanningPanel`: `onOpen` remembers the filter choice like the filter popover does (`filter.remember(id)`), opens `{kind: "epic", id}` and returns focus to that row's icon on close (`fromPanel` becomes `"create" | "row" | null`).
  3. Tests in TrackerPlanningPanel.test.tsx: the icon button opens the drawer of that Epic without changing the filter, closing returns focus to it; the filter button still toggles the filter.
  Files: PlanningEpicPanel.tsx, TrackerPlanningPanel.tsx, TrackerPlanningPanel.test.tsx. Outside the frozen ACs (UI affordance asked by the user).

- 2026-12-30 U1 plan review round 1: one CRITICAL (the new button must not share the accessible name "Open details of <key>" with the filter popover's button, which existing tests query); fixed with "Manage epic <key>". Warnings applied: opacity (not display) for the hover reveal so keyboard focus reaches it, focus falls back to the filter button when the row is gone.
- 2026-12-30 U1 DONE 3e6dcd12. Verify: TrackerPlanningPanel 29 passed (arrow opens the drawer without filtering and returns focus; row still filters), TrackerPlanningGroups, EpicFilter, EpicDrawer pass; typecheck, lint, check clean. Not looked at in a browser by the agent.

- 2026-12-30 U1 fix 3ff2008b (user report: the arrow stayed visible after the drawer opened). Cause: `group-focus-within` kept it shown while the arrow held focus, also after the drawer returned focus to it. Now it shows on hover, on its own keyboard focus (`focus-visible`) and always on touch; the white background is gone so it does not patch a highlighted row. CSS-only correction of U1, no separate plan review; TrackerPlanningPanel 29 tests, typecheck, lint pass.

- 2026-12-30 U2 e5cad2aa (user chose option C after the date-unification opinion): CHECK `cards_epic_position_shape` (item_type = epic OR epic_position IS NULL), safe now because conversion clears the column. Opinion of an independent reviewer on unifying Board/Tracker dates: merge due_date into end_date (dual-write), completed_at into done_at, updated_at NOT NULL, positions left alone; filed as a separate issue. Verify: tracker-epic-schedule 24 passed (new test: a Task cannot have epic_position), convert, convert-history, convert-workflow, convert-races, milestone-convert, epic-move, epic-state, subtasks, epics suites pass; db-migrate twice OK; make check clean. 
## Amendments

(none)
