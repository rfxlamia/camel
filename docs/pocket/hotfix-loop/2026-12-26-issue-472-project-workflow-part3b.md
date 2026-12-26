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
| AC12 | A move from a page opened before the customization to a workspace column answers 409, the card stays, and the page loads the current columns. An open Board and List of another member reload their columns on the live event of a customize or a return. | integration test, client test | PASS | `project-workflow-stale` 4/4, `useBoardEventStream`, `useBoardDragInteractions`, the return event in `project-workflow-return` @ d8e6a966 |
| AC13 | The people of AC11 can return a customized project to the workspace columns after a preview with one row per project column that holds live cards (name, number of cards, workspace column preselected as in AC1). All live cards move, keeping their order after the cards already there, the project columns are retired, deleted cards on them stay there, the project inherits again, the R0 rules hold, and a later customization starts from a fresh copy. On a customized project's Board those people get "Use workspace columns" with this preview; others do not. | integration test, client test, screenshot | PASS | `project-workflow-return` 13/13, `ProjectWorkflowBar` tests @ 9d4819a5, [board](https://raw.githubusercontent.com/rfxlamia/camel/084e38600e6dec3a056e7f8271bcc0259f0137fd/pr/feat-472-customize/own.png), [dialog](https://raw.githubusercontent.com/rfxlamia/camel/4d7a060a1dc3ee1355e64feae5604cba86a2f0d0/pr/feat-472-customize/dialog.png) |
| AC14 | On an inheriting project's Board the people of AC11 get "Customize columns", also from the read-only column settings. Others do not see it. | client test, screenshot | PASS | `ProjectWorkflowBar` and `projectBoardColumns` tests @ 3f3f2eaf, [board](https://raw.githubusercontent.com/rfxlamia/camel/2799333797e7a203dae1bd988590ff216d482b60/pr/feat-472-customize/inherit.png), [settings](https://raw.githubusercontent.com/rfxlamia/camel/a63d88bf6e93b1616d39098ea93691f76b3309bc/pr/feat-472-customize/settings.png) |
| AC15 | With customized and inheriting projects stored, `make db-migrate` runs twice and leaves columns and cards unchanged. | integration test | PASS | `project-workflow-stale.integration.test.ts` (migration run twice) 4/4 @ fc1613d1 |
| AC16 | A browser test customizes a project, sees its card on workspace Tasks, moves it and returns to the workspace columns, within the CI job's login budget. | `scripts/e2e`, CI | PASS | browser test green in CI: [run 51965415317](https://github.com/rfxlamia/camel/actions/runs/51965415317) @ a6b3b72b |
| AC17 | Every acceptance criterion of issue #472 is met by parts 1 to 3, checked one by one. | independent audit | PASS | independent audit of a6b3b72b: every criterion of #472 MET |

## AC17: the criteria of issue #472, one by one

Parts 1 to 3a are merged (PR #601 and earlier). Paths are under `server/src/modules/` unless they say otherwise; `*` stands for `.integration.test.ts`.

| # | Criterion of #472 (short) | Met by | Shown by |
|---|---------------------------|--------|----------|
| 1 | A project uses the live workspace columns until customized; later workspace edits reach only inheriting projects | parts 1, 3b | `board/project-workflow-create*`, `tracker/project-workflow-customize*` ("lets later workspace edits reach only the inheriting project") |
| 2 | Customizing copies columns and roles; cards keep their place; IDs, keys, status, order, history unchanged | part 3b | `tracker/project-workflow-customize*` ("copies every column with its settings", "moves every card of the project and changes only its column") |
| 3 | Owners, Admins and project managers customize; others get 403 | parts 2, 3b | `tracker/project-workflow-customize*` ("is for Owners, Admins and the project's managers"), `tracker/project-workflow-return*`, `board/project-column-rights*` |
| 4 | At least one Backlog and one Done per workflow; a legacy gap warns and never reclassifies | parts 1, 2 | `board/columns-required*`, `board/project-workflow-writes*`, client `features/board/ColumnGapWarning.test.tsx`, `projectBoardColumns.test.tsx` |
| 5 | New task goes to the project's first Backlog from every entry point; missing, stale or full rejects | parts 1, 3a | `board/project-workflow-create*`; every create path calls `lockTaskBacklog` (`lib/task-create-backlog.ts`); client `AddCard.test.tsx`, `MyWorkNewTaskDialog.test.tsx`, `useMyWorkNewTask.workflow.test.ts` (3b) |
| 6 | Cross-project views group by status category, show the real column, and ask when several destinations fit | parts 2, 3 | `board/board-guests*`, `board/project-workflow-status-choice*`, client `features/board/guestViews.test.tsx`, `shared/columnChoice.test.tsx` |
| 7 | WIP limits and automatic assignees follow the destination column | parts 1, 2, 3a | `board/project-workflow-status-choice*` (WIP), `tracker/project-move-columns*` ("holds the WIP limit", "adds the destination's automatic assignee") |
| 8 | Moving a task to another project never leaves it in a column that project does not use | parts 1, 3a, 3b | `board/column-workflow-constraint*`, `tracker/project-move-columns*`, `tracker/project-delete-columns*`, `tracker/project-workflow-stale*` |

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C9a | Customize on the server; restore after customize | AC11 | — | DONE | fdb2c2c5 |
| C9b | A stale move and the live reload; the migration check | AC15 | AC12 | DONE | fc1613d1 |
| C10a | Return to the workspace columns on the server; restore after return | AC12 | AC13 | DONE | d8e6a966 |
| C10b | "Use workspace columns" on a customized project's Board, with its dialog | AC13 | — | DONE | 9d4819a5 |
| C11a | "Customize columns" on an inheriting project's Board and in the read-only settings | AC14 | — | DONE | 3f3f2eaf |
| C11c | Hardening carried over from part 3a: My Work reads the columns again after a create refused on the column | — | AC12 | DONE | af3c4ab0 |
| C11b | Browser test; the table of all criteria of #472 | AC16, AC17 | — | DONE | e6808906 |
| H2 | Hardening: the return token covers the source and destination columns | — | — | DONE | 7c9b6e13 |
| H1 | Hardening: each destination is locked once when many cards move | — | — | DONE | 4f1c5cd8 |
| H3 | Hardening: focus after the columns change, scrolling confirm dialog, review notes | — | — | DONE | 3bb3df5a |

C9, C10 and C11 of the approved list are split in two each; no criterion changed.

## Log
- 2026-12-26 C9a plan reviewed (APPROVED round 1, no CRITICAL). 3 WARNING, all taken: a role change on a workspace column must reach only the inheriting project's cards; a deterministic test for the lock (a raw client that holds the workspace key share); `TASKS_BUSY` when the retries run out. Plan as reviewed:

  - What/Where: new `server/src/modules/tracker/tracker-project-workflow.ts` with `POST /tracker/projects/:id/workflow` (zod `projectIdParam`, `requireWorkspaceMember`), mounted by `trackerProjectsRouter.use(...)` like `tracker-project-delete-routes.ts`. One transaction inside `retryWhileBusy`: `lockWorkspaceMutation` first; live project of the workspace (404); `checkProjectManager` (403 `manageRefusal("customize its columns")`); project already has live columns → 409 `{error, code: "workflow_customized", columns}` (the current state); select the live workspace columns (`project_id`, `board_id`, `retired_at` all NULL) `FOR UPDATE`, none → 409 `{error, code: "no_workspace_columns"}`.
  - How, copy: one insert per workspace column in position order with `project_id` and the same title, position, status_role, is_done, wip_limit, policy, color, is_signable, signable_assignee_id (so a missing Backlog or Done stays missing). Then per source column one `UPDATE cards SET column_id = <copy>` where workspace, `column_id = source` and the card belongs to the project: `(parent_id IS NULL AND project_id = P) OR parent_id IN (SELECT id FROM cards WHERE workspace_id = W AND project_id = P)`; soft-deleted rows included. Only `column_id` is written: no version, updated_at, position, status, times or card_events. The deferred trigger `cards_check_workflow` checks the live rows at commit; cards without a column, agent-board cards and deleted cards on retired columns are not matched.
  - How, record: `recordProjectActivity(trx, actor, workspaceId, "tracker_project_updated", {payload: {projectId, name, columns: "customized"}})` in the same transaction; after commit `publishEvent(workspaceId, {type: "tracker.project.updated", actor})`, on which other members' Board and List already reload. Answer 201 `{columns: [{id, title}]}`. No schema change, no new dependency.
  - Test: `modules/tracker/project-workflow-customize.integration.test.ts` (harness of `project-delete-columns.integration.test.ts`): the copy of every column field, a Backlog gap included; every card column except column_id equal before and after (Task, Subtask, soft-deleted Task and Subtask, sprint member), card_events unchanged; other projects', unplaced-project and agent-board cards untouched; one activity entry and one event; member 403 with nothing changed, manager 201, unknown project 404; second request and two parallel requests → one copy and one 409 with columns; workspace without columns 409; a card move to a workspace column sent in parallel ends either before the copy (card mapped to the copy) or as 409, never a project card on a workspace column; a later workspace column rename and WIP change reaches the inheriting project only.
  - Test, restore after customize: a card deleted before the customization restores into the copy of its column (`POST /trash/:key/restore`), a card deleted after it restores into its own column, and a Task group deleted before (Task with Subtask) restores into the copies.

- 2026-12-26 C9a DONE fdb2c2c5. `project-workflow-customize` 11/11 (the tests were written after the route, so red first is not claimed), `make check`, `make typecheck`. No schema change. New data writes: an insert per copied column and `UPDATE cards SET column_id` for the project's cards.
- 2026-12-26 C9b plan reviewed (APPROVED round 1, no CRITICAL). 3 WARNING, all taken: assert the exact refusal of each request (`PATCH /work-items` with `statusId` and `columnId`); AC12 stays FAILING until C10a asserts that a return publishes the event, so C10a completes it; the client refusal test covers the drag and the List column picker with stateful columns. Plan as reviewed:

  - What: proof of AC12 and AC15 with tests; no production code is expected to change (part 3a and the database already refuse the stale move, and `tracker.project.updated` already reloads). A failing test is a real gap and gets the smallest fix.
  - Where, server: new `server/src/modules/tracker/project-workflow-stale.integration.test.ts` (harness of `project-workflow-customize.integration.test.ts`). After a real `POST .../workflow`, the requests a page opened before would send: `POST /cards/:id/move` to another workspace column and to the card's own old workspace column (reorder), and `PATCH /work-items/:key` with a workspace `columnId` → each 409 (`column_outside_workflow` or the route's own refusal of a foreign column), card row and card_events unchanged, nothing published.
  - Where, AC15: in the same file, with one customized and one inheriting project (cards on both, one soft-deleted), run `applySchema` from `db/migrate.ts` twice on one pool client (what `make db-migrate` runs; the integration files run one at a time on an isolated database) and compare all `columns` and `cards` rows of the workspace before and after.
  - Where, client: `features/board/useBoardEventStream.test.tsx` (real `BoardProvider`): with `setProjectScope(5)`, a `tracker.project.updated` event after the server starts answering with project 5 in `ownWorkflowProjectIds` shows that project's columns, and the event after a return shows the workspace columns again (List and Board both render these `columns`). `useBoardDragInteractions.test.tsx`: a move refused with 409 `column_outside_workflow` puts the card back, shows the server's sentence and calls `refresh`.
  - Test: `RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=...`, `make test-focused WORKSPACE=client FILE=...`, `make check`, `make typecheck`.

- 2026-12-26 C9b DONE fc1613d1: tests only, no production code. `project-workflow-stale` 4/4, `useBoardDragInteractions` 5/5, `useBoardEventStream` 12/12, `make check`, `make typecheck`. The tests passed on their first run.
- 2026-12-26 C10a plan reviewed (APPROVED round 1, no CRITICAL). 2 WARNING, both taken: `planColumnMoves` got an `alwaysConfirm` option, so a return without rows also needs the token; tests for a missing or foreign choice and for `done_at`.
- 2026-12-26 C10a DONE d8e6a966: `GET /tracker/projects/:id/workflow/return` and `DELETE /tracker/projects/:id/workflow`, reusing the mapping of the project deletion (`readDeletion` renamed `readColumnReturn`). `project-workflow-return` 13/13, `project-delete-columns` 9/9, `make check`, `make typecheck`. The tests passed on their first run.
- 2026-12-26 C10b plan reviewed twice: round 1 BLOCKED (1 CRITICAL: the API methods went into `trackerApi.ts`, which is over its line budget; 3 WARNING), round 2 APPROVED (1 WARNING: a reload loop through unstable callbacks, taken). Plan: `trackerWorkflowApi.ts`; `ColumnReturnDialog` shared with the project deletion; `ProjectWorkflowBar` on the project Board for its managers.
- 2026-12-26 C10b DONE 9d4819a5. `ProjectWorkflowBar` 9/9 (written before the component), `ProjectDeleteDialog` 5/5, project Board and page suites pass, `make check`, `make typecheck`. AC13 turns PASS with the screenshot.
- 2026-12-26 C11a plan reviewed: APPROVED (2 WARNING: export through the tracker barrel; two buttons with the settings open. Both taken).
- 2026-12-26 C11a DONE 3f3f2eaf. `ProjectWorkflowBar` 13/13, `projectBoardColumns` 9/9, project Board and page suites pass, `make check`, `make typecheck`. AC14 turns PASS with the screenshot.
- 2026-12-26 C11c plan reviewed twice: round 1 BLOCKED (1 CRITICAL: a `reload` captured by `submit` could leave the columns loading after a project switch), round 2 APPROVED (2 WARNING, both taken: the test must fail against the captured `reload`; a refusal that arrives after a project switch is not shown under the new project).
- 2026-12-26 C11c DONE af3c4ab0. `useMyWorkNewTask.workflow` 3/3 (red first; the switch test also failed against the captured `reload`), `useMyWorkNewTask` 27/27, `MyWorkNewTaskDialog` 27/27 (two read counts raised by the new read), `MyWorkPage.newTask` 6/6, `make check`, `make typecheck`.
- 2026-12-26 C11b plan reviewed: APPROVED (3 WARNING, all taken: the CI wiring guard test, waiting for the move response, `?view=board`).
- 2026-12-26 C11b DONE e6808906. `scripts/ci-workflow.test.mjs` 13/13 (new test red first), `npm run test:e2e:columns` 1/1 locally (chromium, own-DB stack), `make check`. AC16 turns PASS with CI, AC17 with the audit of the table.
- 2026-12-26 Screenshots on the own-DB stack, made-up data, Ardia profile `prdemo`: [before](https://raw.githubusercontent.com/rfxlamia/camel/1ee1aff24bac85498759e19b183215ef6a5ca2ce/pr/feat-472-customize/before.png) (the client of `origin/main` c1d77769 served for that one shot, against this branch's server), [inheriting](https://raw.githubusercontent.com/rfxlamia/camel/2799333797e7a203dae1bd988590ff216d482b60/pr/feat-472-customize/inherit.png), [read-only settings](https://raw.githubusercontent.com/rfxlamia/camel/a63d88bf6e93b1616d39098ea93691f76b3309bc/pr/feat-472-customize/settings.png), [customized](https://raw.githubusercontent.com/rfxlamia/camel/084e38600e6dec3a056e7f8271bcc0259f0137fd/pr/feat-472-customize/own.png), [dialog](https://raw.githubusercontent.com/rfxlamia/camel/4d7a060a1dc3ee1355e64feae5604cba86a2f0d0/pr/feat-472-customize/dialog.png).
- 2026-12-26 Ready for close-out. Not done: merge of `origin/main`, push and PR, CI (the full suites and `test:e2e:columns`, so AC16), the audits (AC17). The change has more than the template's 20 files.

## Close-out (2026-12-26)

- CI on 1f026473: [run 51924366123](https://github.com/rfxlamia/camel/actions/runs/51924366123) passed. The full suites run in CI, so `make test-gate` was not run (user, 2026-12-26).
- AC audit of 1f026473: PASS, AC11 to AC17 and the eight criteria of #472 MET.
- Code review of 1f026473: PASS, no blocking finding. Notes taken: the repeated own-columns query (`ownColumnIds`), a client test for the Board reload, a blocked-writer test for the return, the e2e comment.
- Bug hunt of 1f026473, each proven before a change:
  - Medium: a column mapping locked every destination card once per moved card. Fixed in H1. A return still sends about seven statements per card and holds the exclusive workspace lock for that time: 5,000 cards took 12 to 32 s on a loaded 8 GB Mac (38 to 45 s before). A set-based rewrite is a redesign and was not done.
  - Low: the return token was constant when no card moved. Fixed in H2.
  - Low: focus fell to the page after Customize and after a return. Fixed in H3.
  - Low: the confirm dialog was cut off at 667x375 (panel top at -47 px in the real dialog with seven rows; 16 px with the fix). Fixed in H3.
  - Low, older than this branch: a card delete can deadlock with a move in the same column. Filed as #612.
- `origin/main` 52ce04f9 (#559, purge) merged as fe514cf5 without conflict; no file changed on both sides. A purged card changes only its column on customize and nothing on return (test in `project-workflow-return`).
- Plan reviews of H1, H2, H3: APPROVED (H3 in round 2; round 1 had one CRITICAL, a focus request that could be set too late or left behind). Review of the fix diff fe514cf5..3bb3df5a: PASS, one note: a focus request can stay pending if the Board reload fails or the member leaves before it.
- CI on a6b3b72b (last code commit 3bb3df5a): [run 51965415308](https://github.com/rfxlamia/camel/actions/runs/51965415308) passed all jobs; the browser tests of the columns passed in [run 51965415317](https://github.com/rfxlamia/camel/actions/runs/51965415317).
- Re-audit of a6b3b72b after the merge and the fixes: PASS, AC11 to AC17 and the eight criteria of #472 MET.
