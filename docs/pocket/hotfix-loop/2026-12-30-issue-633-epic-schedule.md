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
| C1 | Server: `completed_on`, `completion_reason` columns and CHECKs, serialize all four fields, PATCH dates + 400, activity | — | AC1.1 a,b,e,f,g | TODO | — |
| C2 | Server: `position` backfill, ordered list, reorder PATCH with version and rebalance | — | AC1.1 c,e,f | TODO | — |
| C3a | Server: completion rule in PATCH (reason, completedOn, drop prerequisite), reopen clears (PATCH and ancestor reopening) | — | AC1.2 a,b,d,e | TODO | — |
| C3b | Server: D5 exception in `cards_check_epic` (fold into C3a if small) | — | AC1.2 c | TODO | — |
| C4 | Client: drawer dates, order control, completion reason, failure and retry (may split into C4a dates+order and C4b completion) | AC1.1, AC1.2 | AC1.1 d, AC1.2 f | TODO | — |

## Log

- 2026-12-30 Setup: worktree created. Docker was stopped; started OrbStack and `camel-kanban-db`, `camel-kanban-redis` containers (local only).

- 2026-12-30 AC review round 1: RETURNED (product questions on D3-D5, technical on columns, triggers, ancestor reopening). Draft revised with design choices D1-D5.

- 2026-12-30 AC review round 2: APPROVED. Notes applied: D5 touches only `cards_check_epic`; open-task count excludes deleted; My Work `end_date` check added.

## Amendments

(none)
