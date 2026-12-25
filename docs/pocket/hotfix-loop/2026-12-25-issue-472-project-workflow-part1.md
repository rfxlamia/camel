# Hotfix Loop — #472 part 1: retire columns, protect Backlog and Done, delete with a checklist

- Issue: https://github.com/rfxlamia/camel/issues/472
- Spec (approved 2026-12-25): [project-workflow.md](../spec/2026-12-25-project-workflow/project-workflow.md), R0, R4, R5
- ADR: [Project planning](../adr/2026-12-project-planning.md), "Board and workflow"
- Branch: feat/472-project-workflow
- Baseline SHA: 59f14752
- Education: implement-by-agent
- Sync: off
- Pacing: batch through all chunks (authorized by the team brief, 2026-12-25)
- Scope: spec chunks 1 and 2 only. The PR says `Refs #472`. Spec chunks 3 to 8 remain. Nothing offers "Customize".

## Readers and writers of `columns`

Found by grepping `server/src` for `columns` (tests excluded) at 59f14752.

| Place | Use | Needs `retired_at IS NULL` |
|---|---|---|
| `lib/helpers.ts` `getHumanColumns` | Board, task create, remap, patch, delete | yes |
| `lib/task-create-backlog.ts` | locked Backlog re-read | yes |
| `lib/workspace-mutation-lock.ts` `lockDestinationColumn` | lock only; the caller re-reads | no |
| `lib/workspace-access-deps.ts` | clears a removed member as auto assignee | no (cleanup) |
| `core/allocate-card-identity.ts` | destination and siblings | yes |
| `core/board-card-status-change.ts` | status change, GitHub sync, reopening, My Work | yes for siblings and target |
| `core/my-work-mark-done.ts` | Done target | yes |
| `modules/board/card-move.ts`, `card-move-status.ts` | move target and siblings | yes |
| `modules/board/columns.ts` | position maximum, PATCH | yes |
| `modules/board/columns-batch.ts` | "workspace already has columns" | yes |
| `modules/board/column-is-done-remap.ts` | patch and delete | yes |
| `modules/my-work/my-work-response-hydration.ts` | column data of items | check |
| `modules/github/issue-state.ts` | column of a linked card (live cards only) | no |
| `modules/notifications/scheduler.ts` | due reminders (live cards only) | no |
| `modules/messages/threads-data.ts` | column title of a card with comments | no |
| `modules/workload/active-focus.ts`, `modules/tracker/tracker-task-sprint-*.ts`, `tracker-baseline-store.ts`, `lib/missing-estimates.ts`, `lib/navigation-targets.ts`, `lib/work-item-response.ts`, `lib/project-move-read.ts` | column of a card | no (live cards are never on a retired column) |
| `lib/work-item-events.ts`, `modules/activity/activity.ts` | history names | no (history keeps naming a retired column) |
| `modules/agent/*` | agent boards (`board_id`), never retired here | no |
| `db/seed.ts` | seeds | check |
| `db/schema.sql` | backfills and `columns_status_role_default` | the trigger ignores retired siblings |

## Acceptance Criteria (frozen 2026-12-25)

In this part a "workflow" is the workspace workflow (the live human columns of a workspace). "Backlog column" means a column that is not Done and has the role Backlog.

| AC | Statement | Source | Verification | Status | Evidence |
|----|-----------|--------|--------------|--------|----------|
| AC1 | Deleting the last Backlog or the last Done column answers 409 "A workflow needs at least one Backlog column" (or "... Done column") and changes nothing. | R4 | route integration test | PASS | `columns-required.integration.test.ts` 4/4 and `required-columns.test.ts` 4/4; board and tracker suites that change columns pass @ 2baa8952 |
| AC2 | A column patch that removes the last Backlog or the last Done column answers the same 409 and changes nothing: changing the role of the only Backlog, marking it Done, or unmarking the only Done. Marking another column as Done succeeds, except when that column is the only Backlog. In a workflow that already has a gap, every change that removes neither a last Backlog nor a last Done succeeds, so the gap can be repaired. | R4 | route integration test | PASS | `columns-required.integration.test.ts` 4/4 and `required-columns.test.ts` 4/4; board and tracker suites that change columns pass @ 2baa8952 |
| AC3 | In the column settings, deleting the last Backlog or Done column and the status choices that AC2 refuses are disabled, and the same reason is shown. | R4 | client test, screenshot | FAILING | — |
| AC4 | A workflow that already lacks a Backlog or a Done column shows members (who may edit workspace columns) a warning with a way to fix it. No card changes until a member changes a column. | R4 | client test, screenshot | FAILING | — |
| AC5 | Deleting a column sets `columns.retired_at` and removes no `columns` row and no `card_events` row; the activity of a card still names the retired column. The schema change is additive and `make db-migrate` can run again. | R5, chunk 1 | integration test, migrate twice | PASS | `columns-retire.integration.test.ts` 6/6 (rows, card_events, activity name, schema applied twice); `make db-migrate` applied again @ 3c7124a2 |
| AC6 | A retired column is absent from every view and picker (Board, column pickers, template setup) and from every choice the server makes: task creation, status change, My Work, GitHub sync, reopening, the status remap after a column patch or delete, the default role of a new column, and the "workspace already has columns" check. Every write that names it as a target (move, create, patch, delete) is refused. | R5, R3, chunk 1 | integration tests | PASS | same file 6/6 (board, move, patch, delete, creation, status change, default role, batch); github 46, my-work 31, db 33 integration tests pass @ 3c7124a2 |
| AC7 | Deleting an empty column asks only for one confirmation. Otherwise the dialog lists the column's live cards, Tasks and Subtasks, each with an unchecked checkbox, a "Choose all" control and a dropdown of the other columns. The dropdown is required when at least one card is checked. | R5 | client test, screenshot | FAILING | — |
| AC8 | A last confirmation states the result: how many cards move to which column, how many are deleted, and that the column is deleted. | R5 | client test, screenshot | FAILING | — |
| AC9 | On confirmation, in one transaction: checked cards go to the end of the chosen column in their order, unchecked cards are deleted exactly as a single card is deleted, and the column is retired. | R5 | integration test | PASS | `column-deletion.integration.test.ts` 13/13 (order with Tasks and Subtasks, activity, rollback) @ 3a327344 |
| AC10 | A Task with live Subtasks cannot be left unchecked: the dialog says why, and the server refuses it with 409 and changes nothing. | R5 | integration test, client test | FAILING | — |
| AC11 | The destination's WIP limit counts Tasks and holds for the whole group (409 naming the limit, nothing changes). The destination's automatic assignee is added to the moved cards. | R0, R5 | integration test | PASS | `column-deletion.integration.test.ts` 13/13 (group WIP limit, automatic assignee) @ 3a327344 |
| AC12 | A destination of the same category keeps each card's status; another category changes it, and the dialog names that change before the confirmation. A canceled card stays canceled. | R0 | integration test, client test | FAILING | — |
| AC13 | Completing a Task whose open Subtasks are not completed by the same change is refused with 409 naming the Task. When the change opens work under completed Tasks or Epics, the preview lists all of those ancestors with their versions, and the one confirmation reopens all of them or nothing. | R0 | integration test, client test | FAILING | — |
| AC14 | The preview carries a token over the cards and their versions, their Subtasks, the source column and the destination columns with role and limit. If any of it changed, including a listed ancestor's version or a card arriving in a column that was empty or had nothing checked, or if the destination was retired, the answer is 409 with a new preview, nothing changes, and the dialog shows the new list. A delete request without a token never deletes a column that holds cards. | R0, R5 | integration test, client test | FAILING | — |
| AC15 | Each moved card, deleted card and reopened ancestor gets one activity entry (a moved card with its old and new column), the operation gets one entry, all in the same transaction, and open pages of other members reload through live events. | R0 | integration test | PASS | `column-deletion.integration.test.ts` 13/13 (move and delete entries, live events) and `column-deletion-reopening.integration.test.ts` 6/6 (one entry per reopened Task and Epic) @ 40cbea9d |

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | `retired_at`, retire instead of delete; until C4 the column's live cards are soft-deleted, their attachments removed, and a Task with live Subtasks still refuses the delete; every read excludes retired columns | AC5, AC6 | — | DONE | 3c7124a2 |
| C2 | Server guard for the last Backlog and Done | AC1, AC2 | — | DONE | 2baa8952 |
| C3 | Client: disabled controls with the reason, gap warning | AC3, AC4 | — | DONE | e04ebc65 |
| C4 | Server: deletion preview with token, move or delete, Subtask refusal, WIP limit, automatic assignee, status in a group move, history and live events (C5 merged in) | AC9, AC11 | AC10, AC12, AC14, AC15 | DONE | 3a327344 |
| C5 | Merged into C4: `moveCard` already applies the WIP limit and the automatic assignee | — | — | MERGED | — |
| C6 | Server: completion refusal and reopening of all affected ancestors | AC15 | AC13, AC14 | DONE | 40cbea9d |
| C7 | Client: checklist dialog, last confirmation, Subtask refusal, stale preview | AC7, AC8, AC10, AC14 | — | TODO | — |
| C8 | Client: status change named in the dialog, completion refusal and reopening list | AC12, AC13 | — | TODO | — |

## Log

- 2026-12-25 advisor approval: independent reviewer (sonnet) returned the first list once (gap repair blocked by AC2, two oversized chunks, implicit items in AC6, AC14, AC15) and approved the revised 15 criteria and 8 chunks.
- 2026-12-25 C1 plan reviewed (APPROVED round 1, 0 CRITICAL, 3 WARNING, all taken): (a) emit the `CARD_DELETED` domain event for each deleted card so notifications are marked; (b) canceled cards are live and are soft-deleted like the rest, only rows that were already soft-deleted stay untouched; (c) write the test first and see it fail. The single delete and the column delete share one `softDeleteCard` helper. Plan as reviewed:
  1. Schema (server/src/db/schema.sql, idempotent): `ALTER TABLE columns ADD COLUMN IF NOT EXISTS retired_at TIMESTAMPTZ;` next to status_role; `columns_status_role_default` ignores retired siblings; add the field to db/types.ts. No existing row changes.
  2. Exclude `retired_at IS NOT NULL` wherever the server reads or writes human columns: getHumanColumns, task-create-backlog locked re-read, allocate-card-identity (both reads), board-card-status-change (destination, siblings, target), my-work-mark-done, my-work-response-hydration, card-move target and card-move-status siblings, columns.ts (PATCH -> 404; position maximum), columns-batch "already has columns" count, column-is-done-remap writes. History joins and live-card joins keep reading retired rows.
  3. Delete retires (column-is-done-remap.ts, extract the delete into column-retire.ts to stay under 300 lines): under the existing workspace and column locks, keep the `column_has_parent_tasks` refusal; for the column's live cards (Subtasks first) set `deleted_at = now()`, delete their attachment rows (files removed after commit), record one `delete` activity each with from_column_id as the single delete does; set `retired_at`. Keep today's card.deleted and column.deleted events. Soft-deleted and canceled rows stay on the retired column. Attachment files are loaded only for the cards deleted now.
  4. New integration test columns-retire.integration.test.ts: rows and card_events survive; activity still names the column; retired column is absent from GET /board and refused by move, PATCH and DELETE (404); creation and status change skip it (retired first Backlog); batch template is allowed again when all columns are retired; default role ignores a retired sibling; migration applies twice. Update old tests that expect hard deletion. Run with RUN_INTEGRATION=1 on the worktree database only.
- 2026-12-25 C1 DONE 3c7124a2. Red first: 3 of 5 new tests failed before the change. Updated four tests that expected hard deletion. `make typecheck` and `make check` pass.
- 2026-12-25 C2 plan reviewed (APPROVED round 1, 0 CRITICAL, 1 WARNING taken): the only Backlog must stay a Backlog even when the column that stops being Done returns with the role Backlog, so the guard also looks at the changed column. Plan as reviewed:
  1. New pure module server/src/core/required-columns.ts: given the live workflow columns before and after a change, return the message of the requirement that the change removes ("A workflow needs at least one Backlog column" / "... Done column"), else null. Backlog = not is_done and status_role backlog; Done = is_done. A requirement is removed only when the count goes from at least one to zero, so a workflow with a gap can still be repaired. Unit test first (red).
  2. column-is-done-remap.ts, both functions, after the workspace FOR UPDATE lock and the not_found check and before any write: delete -> after = before without the column (checked before the parent-Task refusal); patch -> after = before with the patched is_done/status_role, and with is_done=true clearing is_done on every other column. Return {kind:"required_column", error}.
  3. columns.ts: both routes answer 409 {error, code:"required_column"}; nothing is written, no event published.
  4. Route integration tests (red first) in a new columns-required.integration.test.ts: each case of AC1 and AC2, including marking another column Done (ok), marking the only Backlog Done (409), a gapped workflow repair, and two concurrent deletes of the two Backlog columns (one 204, one 409). Adjust existing tests that delete the last Backlog or Done.
- 2026-12-25 C2 DONE 2baa8952. Red first: 3 of 4 route tests failed before the change. Older tests that deleted or re-rolled the only Backlog or Done now add spare columns (`lib/spare-columns.test-support.ts`).
- 2026-12-25 C3 plan reviewed (APPROVED with changes, round 1; 1 CRITICAL fixed before implementing: the old note that clearing the last Done column is allowed is removed with its tests). Also taken: the current status is never disabled, repair patches and eligibility as the server rule, constant lock objects for the memoized column, visible text that Mark as Done completes the cards, pending guard, warning above the scroll area. Plan as reviewed:
  1. New pure client/src/features/board/columnLocks.ts: from the board's columns, per column the refusal reason for delete and for each status choice (backlog, todo, in_progress, done), mirroring server/src/core/required-columns.ts and the server's patched-columns rule; plus which requirement the workflow already lacks. Unit test first.
  2. BoardKanban builds the locks with useMemo and passes a column's lock (undefined when unrestricted) through ColumnView to ColumnSettings. ColumnStatusRoleField disables refused options and shows the reason as visible text; the delete control moves into a new ColumnDeleteSection (ColumnSettings is near 300 lines) and is disabled with the reason, linked with aria-describedby.
  3. New ColumnGapWarning, rendered by BoardPageSurface on the workspace Tasks Board view only (not the read-only project Board, not an empty board): names what is missing, offers a select of eligible columns and one button ("Set as Backlog" / "Mark as Done") that calls the existing onUpdateColumn; with no eligible column it says to add a column. Creative brief: warning-100/900 tint, secondary pill button, shared Select.
  4. Add "required_column" to REFUSAL_CODES in shared/apiRequest.ts so a refused patch toasts the server's reason.
  5. Tests (red first): columnLocks, ColumnSettings disabled states, ColumnGapWarning.
- 2026-12-25 C3 DONE e04ebc65. Tests were written with the code, not seen failing first. Client: columnLocks 3, ColumnGapWarning 3, ColumnSettings 8, ColumnView 31, BoardPageSurface filters 40 and project 28, useBoardPageActions 19 pass; typecheck and check pass. AC3 and AC4 turn PASS with their screenshots.
- 2026-12-25 C4 plan reviewed (round 1 CHANGES REQUIRED: 1 CRITICAL on card order in a trigger-safe move, 3 WARNING on trigger refusals, rollback and duplicate ids; round 2 APPROVED). Plan as reviewed:
  Merges the former C4 and C5: the existing moveCard already applies WIP limit and automatic assignee, so a separate chunk would leave C4 committing moves with wrong rules.

  1. modules/board/column-deletion-preview.ts: read under the delete's locks {column{id,title,status}, cards (live, column order: id,key,title,type,version,canceled,holdsSubtasks), subtasks (id,version of live Subtasks of listed Tasks), destinations (other live human columns: id,title,statusRole,isDone,wipLimit,status)}; token = previewToken(that). GET /columns/:id/deletion returns it.
  2. DELETE /columns/:id (moved with the GET into column-deletion-routes.ts) takes an optional strict body {token, moveCardIds, toColumnId}. Inside one transaction: workspace FOR UPDATE, setSprintLogActor, not_found, required-column guard, column FOR UPDATE, cards FOR UPDATE by id, preview. No body and no live cards -> delete as today. Otherwise a missing or stale token -> 409 {code:"column_deletion_preview", preview}, nothing changes. With a current token: a moveCardIds entry outside the column, or a missing/unknown toColumnId while moveCardIds is non-empty -> 400; an unchecked Task with live Subtasks -> 409 column_has_parent_tasks ("check it to move it").
  3. modules/board/column-deletion-apply.ts, same transaction: set retired_at first (so no later step picks the column), soft-delete the unchecked cards (softDeleteCard), then move the checked ones with moveCard at the end of the destination in column order (Subtasks first when the destination is Done, Tasks first otherwise). moveCard gets keepStatus (same status slot, or canceled card): status, started_at and done_at stay. A WIP refusal aborts the whole transaction: 409 wip_limit_reached naming the column and limit. One "delete" entry for the column; after commit publish card.moved per moved card (CARD_ASSIGNED for an added assignee), card.deleted per deleted card, column.deleted, then CARD_DELETED events and attachment file cleanup.
  4. column-retire.ts shrinks to these pieces; deleteColumnWithStatusRemap leaves column-is-done-remap.ts. No status remap is needed: other columns keep their slot.
  5. Integration tests (red first) column-deletion.integration.test.ts: move 7 of 9 and delete 2 with order and activity, WIP refusal, assignee, same and other category, canceled, Subtask refusal, stale token when a card arrives (also into an empty column), retired destination, bare DELETE on a non-empty column, sprint membership kept for moved cards. A test helper replaces the bare DELETE of older tests that delete columns holding cards.

  ## Changes after review round 1
  - (CRITICAL) Call order stays trigger-safe, but each moveCard index comes from the source order: the destination's card count before the group plus the number of already-moved cards that precede this one in the source; withSubtasks true. Test with interleaved Task, Subtask, Task for a Done and a non-Done destination.
  - Every non-ok moveCard result, and every trigger refusal, rolls back by throwing out of the transaction (sentinel error); trigger refusals are mapped with workItemRefusal (lib/work-item-refusal.ts) to 409 and one is tested. Body checks moveCardIds for duplicates (400).
  - The category comparison uses the source column read before the retire; keepStatus skips status_id, started_at, done_at and both lockParentToOpen calls, and is set only on this path. card.moved carries rebalanced when moveCard reports it.
  - GET runs in a repeatable-read transaction without the exclusive workspace lock and answers the 404 and required-column cases. A DELETE body of {} counts as no body. The race test that deletes a column a card just entered is updated to the preview answer.
- 2026-12-25 C4 DONE 3a327344. Tests were written with the code. New `column-deletion.integration.test.ts` 13/13. Older tests that deleted a column with cards now confirm with `lib/delete-column.test-support.ts`; the move race now ends in the preview answer. Column, tracker and route suites that touch columns pass; `make typecheck` and `make check` pass. Until C7 the client's delete of a column with cards is refused (409).
- 2026-12-25 C6 plan reviewed (APPROVED round 1, 0 CRITICAL, 3 WARNING, all taken). Plan as reviewed:
  1. Move reopenTask/reopenEpic and their refusals from lib/ancestor-reopening.ts into lib/reopen-ancestor.ts; they throw ReopenRefused(body), which runWithAncestors turns into the same answer as today. No behaviour change (existing suite covers it).
  2. modules/board/column-deletion-ancestors.ts: the "opening" cards are checked, not canceled, moving to another category that is not Done (read from the preview, before the retire). Required ancestors = readCompletedAncestors({cardId}, lock) over them, deduplicated, minus Tasks that are themselves opening cards, Epics first. The optional body field reopenAncestors [{id, version}] (unique ids) must equal the required set exactly; otherwise (missing, extra or a changed version) 409 {code:"completed_ancestors", ancestors, preview} and everything rolls back.
  3. In applyColumnDeletion, after retire and the soft deletes and before the moves: reopen them (Epics, then Tasks; a Task uses In Progress else Backlog; unmappable or WIP refusal rolls everything back), then, when the destination is Done, refuse a checked non-canceled Task that still has an open Subtask outside the column: 409 {code:"open_subtasks"} naming its key.
  4. Routes publish publishReopenedAncestors after commit.
  5. Red-first tests in column-deletion-reopening.integration.test.ts: moving out of a Done column with a Done Epic and a Done Task elsewhere lists all, none reopened without confirmation, one confirmation reopens all with one activity entry each; a stale ancestor version answers 409 again; a Task moved together with its Subtask is not listed; a WIP refusal of a reopened Task rolls back; completing a Task with an open Subtask elsewhere answers 409 naming it.
  Reading of AC13 and R0, noted on the reviewer's warning and not yet confirmed by the user: the list of ancestors depends on the checked cards and the destination, so it is not part of the first preview. The confirmed deletion answers 409 `completed_ancestors` with the list and the preview, and the member's one confirmation of that list reopens all of them or nothing. A list that no longer matches, also an empty one, is asked again.
- 2026-12-25 C6 DONE 40cbea9d. Tests were written with the code. `column-deletion-reopening.integration.test.ts` 6/6, `tracker-ancestor-reopening.integration.test.ts` 29/29 twice after one run with an ECONNRESET (#321), typecheck and check pass.

## Amendments
