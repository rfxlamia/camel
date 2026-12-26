# Hotfix Loop — #472 part 3: moves between projects, views across projects, customize and return

- Issue: https://github.com/rfxlamia/camel/issues/472
- Spec (approved 2026-12-25): [project-workflow.md](../spec/2026-12-25-project-workflow/project-workflow.md), R0, R2, R6, R7, R9, R10
- ADR: [Project planning](../adr/2026-12-project-planning.md), "Board and workflow" and "Transfer within a workspace"
- Earlier parts: [part 1](2026-12-25-issue-472-project-workflow-part1.md), [part 2](2026-12-26-issue-472-project-workflow-part2.md)
- Branch: feat/472-workflow-part3
- Baseline SHA: 9be30d0a
- Education: implement-by-agent
- Sync: off
- Pacing: batch through C1 to C8 (part 3a)
- Scope: spec chunks 6, 7 and 8

## Carried over from part 2

The product owner approved the AC2 amendment that the part 2 ledger lists as pending: a conversion may leave a card on a retired column where it already sits. Relayed by the orchestrator on 2026-12-26.

## Acceptance Criteria (frozen 2026-12-26)

Words: the "effective workflow" of a project is its own live columns if it has any, else the live workspace columns; a Subtask uses its Task's project; work without a project uses the workspace columns. A "category" is Done, or the column's role: Backlog, To Do, In Progress. A "customized" project has live columns of its own. The "R0 rules" are the spec's rules for every change that moves many cards: preview with a token over the cards and their versions, their Subtasks, the source columns and the destination columns with role and limit (409 with a new preview and no change when anything of it changed); same category keeps each card's status, another category changes it and the preview names it, a canceled card stays canceled; completing a Task with open Subtasks that the change does not complete is refused; completed ancestors that the change opens are listed and reopened by one confirmation, all or none; the destination's WIP limit holds for the whole group; its automatic assignee is added; one activity entry per card with old and new column and one for the operation, in the same transaction; other members' pages reload through a live event.

| AC | Statement | Verification | Status | Evidence |
|----|-----------|--------------|--------|----------|
| AC1 | A change that moves a Task out of the project it has (to another project or to none) between two effective workflows that are not the same one answers 409 with a preview and writes nothing. The preview lists the destination's columns and one row per source column of the moving group (the Task and its live Subtasks, also a placed Subtask of an Unplaced Task), with the destination preselected when exactly one column has the same category, else none. | integration test | PASS | `project-move-columns.integration.test.ts` 18/18 @ 7d05e9c3 |
| AC2 | The same request with the preview token and one destination per row moves each placed card to the end of its row's destination, keeping their order; Unplaced work stays Unplaced; a missing choice or a column outside the destination workflow is refused; the R0 rules hold. | integration test | PASS | `project-move-columns.integration.test.ts` 18/18 @ 7d05e9c3 |
| AC3 | When source and destination use the same effective workflow (the same project's columns, or both the workspace's; two projects whose own columns look alike are not the same) the card keeps its column and no column is asked. Giving a project to a Task that has none shows no preview when every row has exactly one match, and asks otherwise; without a preview the other R0 rules still hold. | integration test | PASS | `project-move-columns.integration.test.ts` 18/18 @ 7d05e9c3 |
| AC4 | Moving an Epic with its Tasks follows AC1 to AC3 for every Task and Subtask by the row of its own source column. | integration test | PASS | `epic-move-columns.integration.test.ts` 7/7 @ 44dac4d8 |
| AC5 | The move dialog, for a Task and for an Epic, shows a project dropdown. When the effective workflows differ it also shows one column dropdown per source column; when they are the same it shows none and the card keeps its column; where AC3 needs no choice, giving a project to a Task opens no dialog. Changing the project loads that project's preview; an outdated token shows the new preview in the dialog; the move button is disabled until every row has a column; status changes and ancestors to reopen are named. | client test, screenshot | FAILING | client tests PASS @ 44dac4d8; screenshot at the end of 3a |
| AC6 | Deleting a customized project keeps its Tasks, asks for a workspace column per source column (preselected as in AC1) in the delete dialog, applies the R0 rules and retires the project's columns; deleted cards on those columns stay there. Deleting an inheriting project is unchanged. | integration test, client test | PASS | `project-delete-columns.integration.test.ts` 9/9, `ProjectDeleteDialog.test.tsx` 4/4 @ 3698671a |
| AC7 | The workspace Board shows each card of a customized project, with its real column name, in the first workspace column of its category, after that column's own cards, ordered by project (the project list order), column and position. Such a card is not one of that column's cards: not in its WIP limit or card counts, not in its empty check, delete checklist or other whole-column actions, and a workspace card's position is counted among the column's own cards only. Without a workspace column of the category such cards show in one extra group named after the status, only when present, on which nothing can be dropped. | integration test, client test, screenshot | FAILING | — |
| AC8 | Dropping such a card on a column of another category moves it within its own workflow, asking which column when several fit; when its workflow has no column of that category the move is refused with a message that names the missing status and the card stays; dropping it inside its category changes nothing. | client test, browser check | FAILING | — |
| AC9 | List, Timeline and the card detail panel opened from the workspace Board show such a card's real column name, and the column picker of a row offers the columns of that card's effective workflow. | client test, screenshot | FAILING | — |
| AC10 | The create controls that judge a Backlog (Board composer and New task on workspace Tasks and on a project Board, and My Work) judge the Backlog of the effective workflow, missing or full, also after the project is changed in the form. List, Planning and Tracker creation, which judge none in the client, show the server's refusal. The header's workspace statistics never describe a project's columns (part 2 review note). | client test | FAILING | — |
| AC11 | Owners, Admins and the project's managers can customize a project; others get 403 and nothing changes. The project gets a copy of each workspace column (title, order, role, Done, WIP limit, policy, color, automatic assignee), a Backlog or Done gap and its warning included, and every card of the project on a live workspace column, Subtasks and soft-deleted included, moves to the copy of its column with ID, key, status, order, version, start and done times and history unchanged; cards without a column and deleted cards on retired columns stay. One project activity entry and a live event. A workspace without columns answers 409; a second or concurrent request answers 409 with the current state and one copy exists. With one of two projects customized, a later workspace column edit changes the cards and columns of the inheriting one only. | integration test | FAILING | — |
| AC12 | A move from a page opened before the customization to a workspace column answers 409, the card stays, and the page loads the current columns. An open Board and List of another member reload their columns on the live event of a customize or a return. | integration test, client test | FAILING | — |
| AC13 | The people of AC11 can return a customized project to the workspace columns after a preview with one row per project column that holds live cards (name, number of cards, workspace column preselected as in AC1). All live cards move, keeping their order after the cards already there, the project columns are retired, deleted cards on them stay there, the project inherits again, the R0 rules hold, and a later customization starts from a fresh copy. On a customized project's Board those people get "Use workspace columns" with this preview; others do not. | integration test, client test, screenshot | FAILING | — |
| AC14 | On an inheriting project's Board the people of AC11 get "Customize columns", also from the read-only column settings. Others do not see it. | client test, screenshot | FAILING | — |
| AC15 | With customized and inheriting projects stored, `make db-migrate` runs twice and leaves columns and cards unchanged. | integration test | FAILING | — |
| AC16 | A browser test customizes a project, sees its card on workspace Tasks, moves it and returns to the workspace columns, within the CI job's login budget. | `scripts/e2e`, CI | FAILING | — |
| AC17 | Every acceptance criterion of issue #472 is met by parts 1 to 3, checked one by one. | independent audit | FAILING | — |

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1a | The apply step of column deletion becomes the shared column mapping (no behaviour change) | — | AC2 | DONE | 9839ef94 |
| C1b | Preview, token and Task project changes on the server, card and tracker routes | AC1, AC2, AC3 | — | DONE | 7d05e9c3 |
| C2 | Move dialog with project and column dropdowns | — | AC5 | DONE | 2e7e2c96 |
| C3 | Epic moves, server and dialog rows | AC4, AC5 | — | DONE | 44dac4d8 |
| C4 | Deleting a customized project, server and dialog | AC6 | — | DONE | 3698671a |
| C5 | Workspace Board with cards of customized projects: server and Board display | AC7 | AC8 | TODO | — |
| C6 | Dragging those cards on the workspace Board | AC8 | — | TODO | — |
| C7 | List, Timeline and column picker | AC9 | — | TODO | — |
| C8 | Create controls and header statistics | AC10 | — | TODO | — |
| C9 | Customize on the server, the stale move and reload, migration check | AC11, AC12, AC15 | — | TODO | — |
| C10 | Return to the workspace columns: server, button and dialog | AC13 | — | TODO | — |
| C11 | "Customize columns" button and browser test (the button comes last); AC17 is checked by the close-out audit | AC14, AC16, AC17 | — | TODO | — |

## Split

Eleven chunks exceed the limit of eight, so the work is two loops:

- Part 3a: C1 to C8 (AC1 to AC10). Nothing offers Customize, and no API path creates the first column of a project. The PR says `Refs #472`.
- Part 3b: C9 to C11 (AC11 to AC17). The PR says `Closes #472` only if AC17 holds.

## Notes for implementation

- #557 (Trash, PR #596) restores a card through `getHumanColumns(trx, workspaceId)` in `tracker-restore-place.ts`, without a project. After it merges, restoring a card of a customized project would pick a workspace column and be refused by `cards_column_workflow`. Whoever merges it must pass the card's workflow project and test restore after customize, return, project move and project deletion.
- `placeRestored` falls back to a live column of the same status when the card's own column is retired, so deleted cards may stay on retired columns (spec, "Assumptions").

- Until C9 exists, customized projects for checks and screenshots are seeded by SQL in the own-database worktree, never on the shared database.
- If #557 merges before part 3b, C9 and C10 own the restore tests after customize and return.
- C1 is large; split it at its plan review if the plan needs more than five bullets.
- AC7: the spec says "ordered by project" without naming the order; the project list order is assumed.

## Log

- 2026-12-26 AC list, first review by an independent reviewer (sonnet): RETURNED with 8 must-fix findings (AC1 against AC3, "identical" workflows, deleted cards on retired columns, an untestable restore clause, a missing refusal on drop, guest cards in column actions, the issue's verification scenario, live reload). All taken, with the optional ones on C5 and C10.
- 2026-12-26 Second review by a new independent reviewer (sonnet): RETURNED with one must-fix (AC5 showed column dropdowns also when no column is asked). Taken, with the card detail panel in AC9. After two returns the user confirms the list (AGENTS.md, Loop engineering), so it is not frozen. No product decision is open.
- 2026-12-26 The loop stops here: 11 chunks exceed 8. No code changed.
- 2026-12-26 The product owner approved the 17 criteria and the split ("setuju", relayed by the coordinator), with the assumption that cards of customized projects follow the project list order. The list is frozen. Part 3a (C1 to C8, `Refs #472`) starts now in this worktree; part 3b gets a new worktree after 3a is merged. The restore column of #557 is chosen by its own close-out; this part owns restore after a project move and after a project deletion once #557 is on main.
- 2026-12-26 C1 plan reviewed. Round 1 CHANGES REQUIRED (3 CRITICAL: a reopen loop, agent-board cards mapped, contradicting rows; 5 WARNING). Round 2: no CRITICAL, 2 WARNING, both taken: choices are validated before any write, dependency links included; without a token any choice that differs from the suggestion answers with the preview; an unknown or repeated `from` is a 400. Split into C1a and C1b. Plan as reviewed:

  C1a (refactor, no behaviour change; existing column-deletion suites are the check)
  1. New `modules/board/column-mapping-apply.ts`, extracted from `column-deletion-apply.ts`, which then calls it. Input: cards in source order, each with its destination column and `keepStatus` (same category, or canceled). It reopens completed ancestors of the opening cards (not keepStatus, destination not Done), refuses completing a Task with open Subtasks (a Subtask's state after the change is judged from its own destination), and calls `moveCard` per card: Subtasks into Done first, then Tasks, then other Subtasks, index counted per destination column in source order. An ancestor that is itself a moving card but not an opening one is refused (only legacy data could cause it). Refusals are a subclass of `ReopenRefused`; column deletion adds its `preview` to the body as today. Deletion keeps its exact-list confirmation rule; `completed_ancestors` carries the list.

  C1b (AC1, AC2, AC3)
  2. New `lib/column-mapping.ts` (reads only): the moving group is the Task and its live Subtasks, rows locked. Only cards in columns with `board_id IS NULL` (agent boards are left alone). A row per source column that is not among `getHumanColumns(trx, ws, toProjectId)` (also a retired source column); category from that column's own `is_done`/`status_role`; `suggested` = the only destination of the same category, else null. Destinations carry id, title, role, Done, WIP limit, status name. The preview lists id and version of the Task and of every live Subtask, placed or not.
  3. `lib/project-move.ts`: every change of `projectId` reads the mapping; preview gets `columns` (null without rows), `from` nullable (left join, no dependency links for none). The token is checked first: a Task with a project needs a matching `confirmMove` as today; a Task without one needs it only when a row has no suggestion, or when a sent token does not match. Only then `moveColumns` `[{from,to}]` is validated: each row takes the choice, else the suggestion; a row left without one, or a `to` outside the destinations, is a 400. `moveColumns` without the token never stands in for it.
  4. `PATCH /cards/:id` and the column-less path of `PATCH /work-items/:key` pass `moveColumns` and `reopenAncestors` into the write, write the card first, then apply the mapping in the same transaction. For moves the confirmation rule is: every ancestor still completed must be in `reopenAncestors` with its version (none left = proceed, so a reopening `runWithAncestors` already did in the same transaction does not loop). Reopened ancestors of both are published, with `card.moved` and assigned events, after commit. tracker imports only through `board/index.ts`. A `statusId` sent together with a project change that a trigger refuses keeps its trigger 409.
  5. Red first: `modules/tracker/project-move-columns.integration.test.ts`, both routes: preview and suggestions; confirm and order, also two source columns into one destination; Unplaced Task with a placed Subtask; same workflow asks nothing extra; joining from none with and without a choice; agent-board card untouched; retired source column; WIP refusal; status change and canceled; completion refusal; reopening, also together with a Done Epic in the request; stale token; bad choice; statusId with projectId. Column deletion's `completed_ancestors` body keeps `preview`.

  Soft-deleted Subtasks are not written: restore picks a column through the effective workflow by status. No schema change.
- 2026-12-26 C1a DONE 9839ef94: deletion, reopening and retire suites 25/25, `make check`.
- 2026-12-26 C1b DONE 7d05e9c3. The tests were written after the code, so red first is not claimed. `project-move-columns` 18/18, `tracker-project-move` 28/28, safety 17/17 (one `ECONNRESET`, #321, gone on the rerun), Epic move, deletion, ancestor reopening, sprint membership, dependency moves and tracker items pass; `tsc` and `make check` pass. A preview has `columns` only when a column needs a destination, so existing previews are unchanged.
- 2026-12-26 C2 plan reviewed. Round 1 CHANGES REQUIRED (1 CRITICAL: the card panel kept the picked project after the dialog ended in another; 3 WARNING, all taken). Round 2 APPROVE with 1 WARNING (a board row kept its old status), taken. Plan: the preview lists the live projects (not hashed); the Task move dialog has a project select and one column select per row; another project re-sends the change with `phaseId: null`, no `epicId`, no `moveColumns` and a token that never matches; every move answer overwrites `moveColumns`; the panel takes project and phase from the stored card after such a save.
- 2026-12-26 C2 DONE 2e7e2c96: new `apiRequest.moveColumns` 5/5, panel test (red without the fix) and status test, `ContextPanel`, `epicMove`, `columnChoice`, `tracker-project-move` 28/28, safety 17/17, `tsc`, `make check`. CI on the C1 push failed one test in `column-workflow-constraint` (it expected the trigger's refusal where the mapping now moves the card); fixed by asking the move route, 11/11.
- 2026-12-26 C3 plan reviewed: CHANGES REQUIRED, no CRITICAL, 2 WARNING, both taken (the Epic route confirms reopening as "covered", so an earlier yes cannot strand the member; the toast names the project the dialog ended with). Also taken: the mapping is applied before the Epic is read, and `state: done` with a move that opens work is refused with 400. Plan: the group is all moving Tasks and their Subtasks; `columns` and `projects` in the Epic preview; `moveColumns` and an unbounded `reopenAncestors` on `PATCH /tracker/epics/:id`; refusals thrown out of the transaction.
- 2026-12-26 C3 DONE 44dac4d8: `epic-move-columns` 7/7, `tracker-epic-move` 11/11, `tracker-project-move` 28/28, `project-move-columns` 18/18, `tracker-epics` 23/23, `epicMove` 9/9, `tsc`, `make check`.
- 2026-12-26 C4 plan reviewed: CHANGES REQUIRED, no CRITICAL, 2 WARNING, both taken (refusals show the server's reason and keep the dialog open; the delete routes and the types got their own files). Plan: `GET /tracker/projects/:id/deletion` returns a token and the rows; `DELETE` takes `confirm`, `moveColumns`, `reopenAncestors`, answers `project_delete` before any write, releases the Tasks, maps the cards and retires the project's columns. A project without live columns of its own is untouched.
- 2026-12-26 C4 DONE 3698671a: new suites pass, 27 tracker integration files that use projects pass, `TrackerProjectPage` 193/193, `tsc`, `make check`. CI of the C2 push was green (ci-ok, DB integration, client on Node 22 and 26).
