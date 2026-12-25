# Hotfix Loop — #472 part 2: project columns, column rights, ask for the column

- Issue: https://github.com/rfxlamia/camel/issues/472
- Spec (approved 2026-12-25): [project-workflow.md](../spec/2026-12-25-project-workflow/project-workflow.md), "Shape", R1, R3, R4, R7 (server), R8
- ADR: [Project planning](../adr/2026-12-project-planning.md), "Board and workflow"
- Part 1 ledger: [readers of `columns`](2026-12-25-issue-472-project-workflow-part1.md#readers-and-writers-of-columns)
- Branch: feat/472-workflow-part2
- Baseline SHA: d49d272c
- Education: implement-by-agent
- Sync: off
- Pacing: batch through all chunks (authorized by the team brief)
- Scope: spec chunks 3, 4 and 5. The PR says `Refs #472`. Spec chunks 6 to 8 remain. Nothing offers "Customize", so project columns exist only in tests.

## Acceptance Criteria (frozen 2026-12-26)

Words: the "owner" of a column is its project, else the workspace. A project is "customized" when it has live columns of its own. The "effective workflow" of a project is its own live columns if customized, else the live workspace columns; a Subtask uses its Task's project.

| AC | Statement | Verification | Status | Evidence |
|----|-----------|--------------|--------|----------|
| AC1 | The schema adds `columns.project_id` referencing `tracker_projects`, an index on it and a check that a column has at most one of `project_id` and `board_id`; `make db-migrate` applies twice and changes no stored row. A column inserted without a role gets the default role judged within its own workflow. | integration test, migrate twice | PASS | `column-workflow-constraint.integration.test.ts` 11/11, `make db-migrate` twice @ 447145b5 |
| AC2 | A write that would leave a live, placed card (outside agent boards) in a column that is not in its effective workflow is refused at commit: insert, column change, project change, undelete, and a Task's project change that would leave a live Subtask outside. Soft-deleted cards and agent boards are not checked. The API answers 409 with a reason. No card stored before this change is refused on a write by this rule. | integration test, query on a populated database | PASS | `column-workflow-constraint.integration.test.ts` 11/11, `make db-migrate` twice @ 447145b5; populated own database: 24006 live placed cards (4000 Subtasks), 0 would be refused, all rewritten without refusal |
| AC3 | Creating a Task or Subtask from every server entry point places it in the first Backlog column of its effective workflow; work without a project, GitHub issues included, uses the workspace Backlog; a missing or full Backlog rejects the creation as today. | integration test | PASS | `project-workflow-create.integration.test.ts` 5/5 (POST cards, tracker item, Subtask; no project uses the workspace Backlog, as GitHub issues do through `lockTaskBacklog`; full and missing Backlog) @ 2e158bbd |
| AC4 | A status change, My Work "Mark done", reopening and GitHub sync choose only among the columns of the card's effective workflow. A move to a column outside it answers 409 and changes nothing. | integration test | PASS | `project-workflow-writes.integration.test.ts` 7/7 (status change and the function GitHub sync and reopening share, My Work mark done, move refused 409); my-work, github and reopening suites pass @ 637c8f21 |
| AC5 | Workspace columns and project columns never mix in a write or choice: batch template setup, the position of a new column, clearing the other Done column, the status remap after a column patch, the destinations of a column deletion and the last-Backlog/Done guard each look at one owner only. A workspace column edit reaches inheriting projects and no customized one. | integration test | PASS | same suite (role and Done patch, last-Backlog guard, deletion destinations, position and template count per owner; a workspace edit changes the loose and inheriting cards and not the customized project's) @ 637c8f21 |
| AC6 | `GET /board` returns the workspace columns as before. With `projectId` it returns that project's effective columns. The board read issues no more queries than before. | integration test, EXPLAIN | PASS | same suite (board with and without `projectId`, equal statement count); EXPLAIN ANALYZE on the populated database: workspace columns 0.055 ms, project columns 0.079 ms @ 2e158bbd |
| AC7 | Every column route follows the column's owner: creating, patching, previewing and deleting a project column needs an Owner, Admin or manager of the project (others get 403 and nothing changes); a workspace column needs any member. Creating a column for a project that inherits answers 409. A column of a deleted project and a retired column answer 404. | integration test | PASS | `project-column-rights.integration.test.ts` 9/9 (member, Admin, Owner, manager on add, both patch paths, preview, delete; inheriting project 409; retired column and deleted project 404; last column) @ 571ec215 |
| AC8 | On a customized project's Board, the people of AC7 add, rename, recolor, limit, set policy, role, Done and automatic assignee, and delete columns (with the part 1 checklist). Other members see the column settings read-only. On an inheriting project's Board the column settings are read-only for everyone. | client test, screenshot | FAILING | — |
| AC9 | A project Board over a workflow with a gap warns the people who may edit its columns, with a way to fix it: on a customized project its managers fix it there, on an inheriting project any member gets the warning with a link to Tasks. In a project workflow the last Backlog and last Done column cannot be deleted or lose their role, and the last column cannot be deleted even when the workflow has a gap (409 with the reason). The controls are disabled with the same reason. | integration test, client test | FAILING | — |
| AC10 | A status change of a placed card from List, Task page or My Work goes to the column of that category in the effective workflow, for workspace columns too. A card already in one stays. If several fit, the answer is 409 `column_choice` with the candidate columns and nothing changes; the same request with a `columnId` among them applies it, any other `columnId` is refused. Canceled keeps the column. WIP limit and automatic assignee come from the destination. | integration test | FAILING | — |
| AC11 | When no column has the requested status, the change is refused with a message that names the status. | integration test | FAILING | — |
| AC12 | On `column_choice`, from each of List, Task page and My Work, the app asks which column, listing the candidates, and applies the answer; cancelling changes nothing. GitHub sync and reopening a completed ancestor use the first column of the category without asking. | client test, integration test, screenshot | FAILING | — |
| AC13 | Nothing offers "Customize" or creates the first column of a project. Apart from AC8's read-only settings, AC9's warning on an inheriting project's Board and AC10 to AC12, a workspace without customized projects looks and behaves as before. | test, review | FAILING | — |

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | Schema: `project_id`, index, check, default-role trigger, deferred constraint trigger, its 409 answer | AC1, AC2 | — | DONE | 447145b5 |
| C2 | Effective-workflow module; board read (with `projectId`) and every creation path | AC3, AC6 | AC5 | DONE | 2e158bbd |
| C3 | Status change, move, My Work, reopening, GitHub sync and column writes scoped to one workflow | AC4, AC5 | — | DONE | 637c8f21 |
| C4 | Rights per column owner on every column route; project column create; last-column rule | AC7 | AC8, AC9 | DONE | 571ec215 |
| C5 | Client: project Board shows effective columns, settings by rights | AC8, AC9 | AC13 | TODO | — |
| C6 | Server: `column_choice`, `columnId`, missing-status message | AC10, AC11 | AC12 | TODO | — |
| C7 | Client: ask which column | AC12, AC13 | — | TODO | — |

## Log

- 2026-12-26 advisor approval: independent reviewer (sonnet) returned the first list once (foreign key missing from AC1, AC12 not testable on all three screens, no criterion for the gap warning on an inheriting project's Board) and approved the revised 13 criteria and 7 chunks.
- 2026-12-26 C1 plan reviewed (APPROVED round 1, 0 CRITICAL, 3 WARNING): (a) write skew between a Task's project change and a Subtask's column change: the trigger share-locks the parent, only when the workspace has project columns, so nothing changes until one exists; the column row is not locked, because that would invert the column-then-cards lock order, and every path that retires a column already holds it; (b) until spec chunk 6, deleting a customized project or moving a card between different workflows answers 409 — no application path can customize; (c) more AC1 tests, taken. Plan as reviewed:
  1. schema.sql next to `retired_at`: `columns.project_id INTEGER REFERENCES tracker_projects(id)` (no ON DELETE action, a cascade would delete cards) and a partial index; agent-schema.sql after `board_id`: check `columns_one_owner`; db/types.ts; `columns_status_role_default` judges siblings of the same `project_id`.
  2. Near the end of schema.sql: `cards_check_workflow()` with no UPDATE or DELETE. It re-reads the card. A live, placed card in a non-agent column needs a live column whose `project_id` equals the card's workflow owner: the card's project (the parent's for a Subtask) if that project has live columns, else none. Constraint name `cards_column_workflow`.
  3. Two deferred constraint triggers: on a placed, live row (INSERT or UPDATE OF column_id, project_id, parent_id, item_type, deleted_at), and on a Task's project change for its live, placed Subtasks.
  4. `lib/work-item-refusal.ts` maps the constraint to 409 `column_outside_workflow`.
  5. Red first: `db/workflow-constraint.integration.test.ts`, then a query on a populated own database.
- 2026-12-26 C1 DONE 447145b5. Red first: the new suite failed 10/10 before the schema change. Column deletion, retire, required, Subtask write, project move and Epic move suites, typecheck and check pass. One race test in `tracker-project-move` failed once and passed 28/28 alone.
- A row that already breaks the rule (only possible: a live card on a retired column, which no application path creates) is left alone until its column, project, parent, type or `deleted_at` is written; that write is refused unless it moves the card to a column of its workflow.
- 2026-12-26 C2 plan reviewed (APPROVED round 1, 0 CRITICAL, 4 WARNING, all taken): update the unit fakes; a red-first test for a Task that changes project while its Subtask is created; an unknown or foreign `projectId` answers with the workspace columns, which is what it would inherit; `ownWorkflowProjectIds` moves to C5, its first reader; `db/seed.ts` needs no change. Plan as reviewed:
  1. New `lib/effective-workflow.ts`: `getHumanColumns(dbExec, workspaceId, projectId = null)` moves there; one query; without a project, the workspace's columns only.
  2. `GET /board` takes an optional `projectId`.
  3. Card, tracker item and Subtask creation take the first Backlog of the effective workflow (`lockTaskBacklog` gets `projectId`); a Subtask is refused if its Task changed project meanwhile; GitHub issues pass none.
  4. `allocateCardIdentity` reads the sibling columns of the destination's own workflow.
  5. Red first: `project-workflow-create.integration.test.ts`, EXPLAIN on a populated database.
- 2026-12-26 C3 plan reviewed (APPROVED round 1, 0 CRITICAL, 4 WARNING, all taken): the refused move was already true through the C1 constraint, so that test is a characterization, not red evidence; the status-change tests put the workspace columns first in position order; one `getSiblingColumns` helper for the two column writes. Plan as reviewed: sibling columns are those of the card's or column's own workflow in status change, move status, My Work (target and hydration), column patch with its remap and Done clearing, column deletion, template count and new-column position; a move out of the workflow is refused by the database constraint. Red first: `project-workflow-writes.integration.test.ts` (6 of 7 failed).
- 2026-12-26 C4 plan reviewed (APPROVED round 1, 0 CRITICAL, 4 WARNING, all taken): the create path takes the shared workspace lock; the plain patch reads the owner without the board filter, so agent board columns still patch; rights run before the required-column refusal and the preview; the predicted import cycle was real (two tracker suites failed to load with board importing the tracker index), so the permission check moved to `lib/project-manage-access.ts` and tracker re-exports it. Plan as reviewed: `column-rights.ts`; rights on patch, deletion preview and delete; `POST /columns` takes `projectId` (409 `workflow_inherited`); the only column of a project's workflow cannot be deleted. Red first: 5 of 9 failed. Server suite 2065 passed; `make typecheck` and `make check` pass.

## Amendments
