# Hotfix Loop — #472 part 3b: customize columns and return to the workspace columns

- Issue: https://github.com/rfxlamia/camel/issues/472
- Spec (approved 2026-12-25): [project-workflow.md](../spec/2026-12-25-project-workflow/project-workflow.md), R0, R2, R6
- ADR: [Project planning](../adr/2026-12-project-planning.md), "Board and workflow"
- Part 3a and the approval of these criteria: [part 3](2026-12-26-issue-472-project-workflow-part3.md), PR #601
- Branch: feat/472-customize
- Baseline SHA: c1d77769
- Education: implement-by-agent
- Sync: off
- Pacing: batch through the last chunk (user authorization of 2026-12-25)
- Full suites run in CI, not locally (user, 2026-12-26)

## Acceptance Criteria (frozen 2026-12-26, copied unchanged from the part 3 ledger)

Words: as in the [part 3 ledger](2026-12-26-issue-472-project-workflow-part3.md). The "effective workflow" of a project is its own live columns if it has any, else the live workspace columns. The "R0 rules" are the spec's rules for every change that moves many cards.

| AC | Statement | Verification | Status | Evidence |
|----|-----------|--------------|--------|----------|
| AC11 | Owners, Admins and the project's managers can customize a project; others get 403 and nothing changes. The project gets a copy of each workspace column (title, order, role, Done, WIP limit, policy, color, automatic assignee), a Backlog or Done gap and its warning included, and every card of the project on a live workspace column, Subtasks and soft-deleted included, moves to the copy of its column with ID, key, status, order, version, start and done times and history unchanged; cards without a column and deleted cards on retired columns stay. One project activity entry and a live event. A workspace without columns answers 409; a second or concurrent request answers 409 with the current state and one copy exists. With one of two projects customized, a later workspace column edit changes the cards and columns of the inheriting one only. | integration test | PASS | `project-workflow-customize.integration.test.ts` 11/11 @ fdb2c2c5 |
| AC12 | A move from a page opened before the customization to a workspace column answers 409, the card stays, and the page loads the current columns. An open Board and List of another member reload their columns on the live event of a customize or a return. | integration test, client test | FAILING | — |
| AC13 | The people of AC11 can return a customized project to the workspace columns after a preview with one row per project column that holds live cards (name, number of cards, workspace column preselected as in AC1). All live cards move, keeping their order after the cards already there, the project columns are retired, deleted cards on them stay there, the project inherits again, the R0 rules hold, and a later customization starts from a fresh copy. On a customized project's Board those people get "Use workspace columns" with this preview; others do not. | integration test, client test, screenshot | FAILING | — |
| AC14 | On an inheriting project's Board the people of AC11 get "Customize columns", also from the read-only column settings. Others do not see it. | client test, screenshot | FAILING | — |
| AC15 | With customized and inheriting projects stored, `make db-migrate` runs twice and leaves columns and cards unchanged. | integration test | FAILING | — |
| AC16 | A browser test customizes a project, sees its card on workspace Tasks, moves it and returns to the workspace columns, within the CI job's login budget. | `scripts/e2e`, CI | FAILING | — |
| AC17 | Every acceptance criterion of issue #472 is met by parts 1 to 3, checked one by one. | independent audit | FAILING | — |

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C9a | Customize on the server; restore after customize | AC11 | — | DONE | fdb2c2c5 |
| C9b | A stale move and the live reload; the migration check | AC12, AC15 | — | IN_PROGRESS | — |
| C10a | Return to the workspace columns on the server; restore after return | — | AC13 | TODO | — |
| C10b | "Use workspace columns" on a customized project's Board, with its dialog | AC13 | — | TODO | — |
| C11a | "Customize columns" on an inheriting project's Board and in the read-only settings | AC14 | — | TODO | — |
| C11b | Browser test; the table of all criteria of #472 | AC16, AC17 | — | TODO | — |

C9, C10 and C11 of the approved list are split in two each; no criterion changed.

## Log
- 2026-12-26 C9a plan reviewed (APPROVED round 1, no CRITICAL). 3 WARNING, all taken: a role change on a workspace column must reach only the inheriting project's cards; a deterministic test for the lock (a raw client that holds the workspace key share); `TASKS_BUSY` when the retries run out. Plan as reviewed:

  - What/Where: new `server/src/modules/tracker/tracker-project-workflow.ts` with `POST /tracker/projects/:id/workflow` (zod `projectIdParam`, `requireWorkspaceMember`), mounted by `trackerProjectsRouter.use(...)` like `tracker-project-delete-routes.ts`. One transaction inside `retryWhileBusy`: `lockWorkspaceMutation` first; live project of the workspace (404); `checkProjectManager` (403 `manageRefusal("customize its columns")`); project already has live columns → 409 `{error, code: "workflow_customized", columns}` (the current state); select the live workspace columns (`project_id`, `board_id`, `retired_at` all NULL) `FOR UPDATE`, none → 409 `{error, code: "no_workspace_columns"}`.
  - How, copy: one insert per workspace column in position order with `project_id` and the same title, position, status_role, is_done, wip_limit, policy, color, is_signable, signable_assignee_id (so a missing Backlog or Done stays missing). Then per source column one `UPDATE cards SET column_id = <copy>` where workspace, `column_id = source` and the card belongs to the project: `(parent_id IS NULL AND project_id = P) OR parent_id IN (SELECT id FROM cards WHERE workspace_id = W AND project_id = P)`; soft-deleted rows included. Only `column_id` is written: no version, updated_at, position, status, times or card_events. The deferred trigger `cards_check_workflow` checks the live rows at commit; cards without a column, agent-board cards and deleted cards on retired columns are not matched.
  - How, record: `recordProjectActivity(trx, actor, workspaceId, "tracker_project_updated", {payload: {projectId, name, columns: "customized"}})` in the same transaction; after commit `publishEvent(workspaceId, {type: "tracker.project.updated", actor})`, on which other members' Board and List already reload. Answer 201 `{columns: [{id, title}]}`. No schema change, no new dependency.
  - Test: `modules/tracker/project-workflow-customize.integration.test.ts` (harness of `project-delete-columns.integration.test.ts`): the copy of every column field, a Backlog gap included; every card column except column_id equal before and after (Task, Subtask, soft-deleted Task and Subtask, sprint member), card_events unchanged; other projects', unplaced-project and agent-board cards untouched; one activity entry and one event; member 403 with nothing changed, manager 201, unknown project 404; second request and two parallel requests → one copy and one 409 with columns; workspace without columns 409; a card move to a workspace column sent in parallel ends either before the copy (card mapped to the copy) or as 409, never a project card on a workspace column; a later workspace column rename and WIP change reaches the inheriting project only.
  - Test, restore after customize: a card deleted before the customization restores into the copy of its column (`POST /trash/:key/restore`), a card deleted after it restores into its own column, and a Task group deleted before (Task with Subtask) restores into the copies.

- 2026-12-26 C9a DONE fdb2c2c5. `project-workflow-customize` 11/11 (the tests were written after the route, so red first is not claimed), `make check`, `make typecheck`. No schema change. New data writes: an insert per copied column and `UPDATE cards SET column_id` for the project's cards.
