# Project workflow columns (#472)

**Date:** 2026-12-25
**Status:** approved by the product owner on 2026-12-25
**Issue:** [#472](https://github.com/rfxlamia/camel/issues/472) · parent [#238](https://github.com/rfxlamia/camel/issues/238)
**Contract:** [Project planning ADR](../../adr/2026-12-project-planning.md), "Board and workflow" and "Transfer within a workspace"
**Execution:** `pocketto:hotfix-in-loop`, not `pocket-planning` (decided by the product owner on 2026-12-25)

## Summary

A project uses the live workspace columns until someone who manages it customizes them. Customizing copies the columns; from then on the project has its own workflow. Workspace Tasks keeps the workspace columns and shows cards of customized projects in the column with the same status, labelled with their real column.

Terms: a **workflow** is an ordered set of columns. The **workspace workflow** belongs to the workspace, a **project workflow** to one project. A card's **effective workflow** is its project's own workflow if it has one, else the workspace workflow. A Subtask uses the project of its Task. A column's **category** is Done, or its role: Backlog, To Do, In Progress.

## Current state

- `columns` has `workspace_id` and `board_id` (agent boards) and no project. Every human column belongs to the workspace.
- `getHumanColumns` (`server/src/lib/helpers.ts`) and queries on `board_id IS NOT DISTINCT FROM` read "the" workflow in creation, moves, status changes, My Work, GitHub sync, reopening and remaps.
- New Tasks go to the first Backlog column (`server/src/lib/task-create-backlog.ts`). A status change picks the first column of the category without asking (`server/src/core/column-status-reverse.ts`).
- The last Backlog or Done column can be deleted or change role.
- Deleting a column is refused while a Task in it has live Subtasks (`column_has_parent_tasks`). Otherwise it removes its cards for good, through `cards.column_id ... ON DELETE CASCADE`. It also removes every `card_events` row that moved any card **into** it, through `card_events.to_column_id ... ON DELETE CASCADE`. That loses history.
- `PATCH` and `DELETE /columns/:id` allow any member. `GET /board` returns the workspace columns only and drops a card whose column is not among them. The project Board (#480) filters those same columns.
- A Task leaves a project after a preview with a token (`server/src/lib/project-move.ts`, #478). It stays in its column.

## Decisions of the product owner (2026-12-25)

1. Workspace Tasks keeps the workspace columns. A card of a customized project shows in the workspace column with the same category, with its real column name on the card.
2. A project can return to the workspace columns, after a preview in which the destination of each column can be changed.
3. Deleting a column that has cards opens a checklist. Checked cards move to a column picked in a dropdown, unchecked cards are deleted. "Choose all" checks every card. A last modal states the result and asks for confirmation.
4. Moving work to another project shows the destination project and its columns in dropdowns. The column with the same category is preselected. When several fit, or none, the member must choose before confirming.

## Scope

**In:** inheriting, customizing and returning; editing a project's columns; guards for the last Backlog and Done; column deletion with the checklist, for both kinds of workflow; creation, status changes and moves in the effective workflow; the project Board; the workspace Board, List and Timeline; moving, assigning and deleting projects.

**Out:** agent boards; who may edit workspace columns (any member, as today); more than one Done column per workflow (one, as today); sharing one custom workflow between projects; new automation between columns; Trash and restore (#477).

**Constraints:** one `cards` table and one row per card; schema changes additive and idempotent; every write in one transaction with `recordActivity`; card writes check `version`; mutation routing through `client/src/shared/workItemMutations.ts` as in `AGENTS.md`; the lock order of #535 and #537; files up to 300 lines; the creative brief for all UI.

## Rules and scenarios

### R0 Rules for every change that moves many cards

They hold for deleting a column (R5), returning (R6), moving between projects (R10) and deleting a customized project (R10).

- **Preview.** Giving a project to a Task without one has no preview when its column needs no choice; the other rules still hold. In every other case the dialog shows a preview with a token over the cards and their versions, their Subtasks, the source columns and the destination columns with role and limit. If anything of it changed, or a destination was retired, the answer is 409 with a new preview and nothing changes.
- **Status.** A destination of the same category keeps each card's status. A destination of another category changes it, and the preview names that change. A canceled card stays canceled in any column.
- **Completing and reopening.** Completing a Task whose open Subtasks are not completed by the same change is refused with 409 naming the Task. When the change opens work under completed Tasks or Epics, the preview lists all of those ancestors with their versions, and the one confirmation reopens all of them or nothing (ADR "Reopen"). The existing flow handles one subject and two ancestors only, so this is new work.
- **Column rules.** The destination's WIP limit counts Tasks and holds for the whole group (409, nothing changes). Its automatic assignee is added.
- **History.** Each affected card gets one activity entry with its old and new column, and the operation gets one entry, all in the transaction. Open pages of other members reload through a live event.

### R1 Inherit

- A project without its own columns shows and uses the live workspace columns.
- Workspace column edits reach inheriting projects at once and never a customized one.

```gherkin
Scenario: a workspace edit reaches only inheriting projects
  Given Release inherits and Support has its own columns
  When a member renames the workspace column "Review" to "QA"
  Then Release's Board shows "QA"
  And Support's columns are unchanged
```

### R2 Customize

- Owners, Admins and the project's managers may customize. Others see the columns read-only and get 403.
- The project gets a copy of each workspace column: title, order, role, Done, WIP limit, policy, color and automatic assignee.
- Every card of the project moves to the copy of its column, Subtasks and soft-deleted cards included. ID, key, status, order, version, start and done times and history stay. Cards without a column stay without one.
- One project activity entry is recorded, none per card, because nothing about the cards changes for the member. Open pages reload through a live event.
- A workspace without columns has nothing to copy, so the request is refused with 409.

```gherkin
Scenario: customize keeps every card in place
  Given Support has CAM-7 and CAM-9 in "Review", in that order, and CAM-12 without a column
  When its manager customizes the columns
  Then both cards are in Support's own "Review", in the same order, with the same status and history
  And CAM-12 is still Unplaced

Scenario: a member may not customize
  Given Dana is a member who does not manage Support
  When Dana sends the request
  Then the answer is 403 and nothing changes

Scenario: two managers customize at once
  Given Support inherits
  When two managers customize it at the same time
  Then one copy exists, and the second request gets 409 with the current state

Scenario: an old page moves a card
  Given a page opened before the customization still shows the workspace columns
  When it moves CAM-7 to a workspace column
  Then the answer is 409, the card stays, and the page loads the current columns
```

```gherkin
Scenario: the migration runs again
  Given a database with customized and inheriting projects
  When `make db-migrate` runs twice
  Then columns and cards are unchanged
```

### R3 Edit a project's columns

- This happens on the project Board, which shows the project's effective columns. "Customize columns", the column settings, "Use workspace columns" and the warning of R4 live there. On an inheriting project the settings of a column are read-only, and once chunk 8 is in they offer to customize.
- The right to change a column follows its owner on **every** column route, the existing ones included: a project column needs the people of R2, a workspace column any member. A retired column is refused as a target of any write.
- A new column without a role gets the default role judged within its own workflow.
- The people of R2 add, rename, recolor, limit, set policy, role, Done and automatic assignee, and delete, as for workspace columns. Columns cannot be reordered today, and this issue does not add it.
- Setting Done on a column clears it only on the other columns of the same workflow.
- A role or Done change updates the status of the cards in that workflow only.

### R4 Backlog and Done always exist

- The last Backlog and the last Done column of a workflow cannot be deleted or lose their role, in both kinds of workflow. The API answers 409 with the reason, and the control is disabled with the same reason.
- This includes marking the only Backlog column as Done and unmarking the only Done column.
- Moving Done to another column in one request is allowed, unless that column is the only Backlog.
- The last column of a project workflow cannot be deleted, also in a workflow with a gap. Returning (R6) is the only way back.
- A workflow that already lacks one shows a warning with a way to fix it to people who may edit its columns. Its cards are never reclassified. The copy in R2 keeps the gap and the warning.

```gherkin
Scenario: the last Backlog is protected
  Given "Inbox" is the only Backlog column of Support
  When a manager deletes it or sets its role to To Do
  Then the answer is 409 "A workflow needs at least one Backlog column" and nothing changes
```

### R5 Delete a column

- An empty column asks only for the last confirmation.
- Otherwise the dialog lists the column's cards, Tasks and Subtasks, each with a checkbox, all unchecked, plus "Choose all" and a dropdown of the other columns of the workflow. The dropdown is required when at least one card is checked.
- The last modal says what happens: "7 cards move to In Progress. 2 cards are deleted. The column Review is deleted."
- Checked cards go to the end of the chosen column in their order, under the rules of R0. Unchecked cards are deleted as a single card is deleted.
- A Task with live Subtasks cannot be left unchecked. The dialog says why, and the server refuses it.
- The dialog of a workspace column lists only its own cards, not the cards of customized projects shown there (R9).
- The column itself is retired: gone from every view and picker, while history keeps naming it.

```gherkin
Scenario: keep some cards and delete the rest
  Given "Review" holds 9 Tasks and "In Progress" has no limit
  When the member checks 7, picks "In Progress" and confirms the last modal
  Then those 7 are at the end of "In Progress", 2 are deleted, and "Review" is gone
  And the activity of the 7 still says when they entered "Review"

Scenario: the destination is too full
  Given "In Progress" has a WIP limit of 5 and holds 3 Tasks
  When the member moves 4 Tasks there
  Then the answer is 409 naming the limit and nothing changes

Scenario: a card arrives meanwhile
  Given the dialog lists 9 cards
  When another member moves a tenth card into "Review" before the confirmation
  Then nothing changes and the dialog shows the ten cards
```

### R6 Return to the workspace columns

- The people of R2 may do it. The preview has one row per project column that holds cards: name, number of cards, and a dropdown of workspace columns. The first column with the same category is preselected when it is the only one that fits; otherwise the row must be chosen.
- On confirmation all cards move, keep their order within each destination after the cards already there, and the project columns are retired. The project inherits again.
- R0 applies.
- A later customization starts from a fresh copy of the workspace columns.

```gherkin
Scenario: return with a chosen destination
  Given "Waiting for customer" holds 4 Tasks and the workspace has "In Progress" and "Review", both In Progress
  When the manager picks "Review" for it and confirms
  Then the 4 Tasks are at the end of the workspace "Review" and Support inherits again
```

### R7 Create

- A new Task goes to the first Backlog column of its effective workflow from every entry point: Board, List, Planning, My Work, Tracker, the agent and the API. A Subtask uses its Task's workflow. Work without a project, GitHub issues included, uses the workspace Backlog.
- A missing, changed or full Backlog rejects the creation, as today. The create controls judge the Backlog of the effective workflow, also after the project is changed in the form.

### R8 Change status or move within the effective workflow

- A card may only be in a column of its effective workflow. The server refuses any other column with 409.
- A status change from List, Task page or My Work goes to the column of that category in the effective workflow. If the card is already in one, it stays. If several fit, the server answers 409 `column_choice` with the candidate columns and changes nothing; the app asks, and the same request with a `columnId` applies it. This holds for workspace columns too. Canceled keeps the column.
- Automatic changes cannot ask and use the first column of the category: GitHub sync and reopening a completed ancestor.
- WIP limits and automatic assignees come from the destination column.

```gherkin
Scenario: the app asks between two columns
  Given Support has "Working" and "Waiting for customer", both In Progress
  When a member sets a Backlog Task to In Progress in List
  Then the app asks which of the two, and the Task moves there

Scenario: no column has that status
  Given Support has no To Do column
  When a member sets a Task to To Do
  Then the change is refused with a message that names the missing status
```

### R9 Views across projects

- Workspace Board: workspace columns. Cards of customized projects show in the first workspace column of their own column's category, after that column's own cards, ordered by project, column and position, with their real column name.
- They do not count toward the workspace column's WIP limit. The position of a workspace card is counted among the column's own cards only.
- The server gives each card its real column with name and category, so that every view can place it.
- Dropping such a card on a column of another category moves it in its own workflow, asking if several fit. Dropping it inside the same category changes nothing.
- If the workspace has no column for the category, the cards show in one extra group named after the status, only when present. Nothing can be dropped on it.
- List and Timeline show the real column name. The column picker of a row offers the columns of that card's effective workflow.

```gherkin
Scenario: a card of a customized project on the workspace Board
  Given CAM-7 is in Support's "Waiting for customer" (In Progress)
  And the workspace columns are Backlog, To Do, In Progress, Review, Done
  Then the workspace Board shows CAM-7 in "In Progress" with the label "Waiting for customer"
  And the limit of "In Progress" does not count it

Scenario: drag it to Done
  When a member drops CAM-7 on "Done"
  Then CAM-7 is in Support's own Done column
```

### R10 Move between projects

- R0 applies.
- The dialog of #478 also shows a project dropdown and, for each source column in the moving group, a dropdown with the columns of the destination project. An unprojected destination uses the workspace columns.
- When the source and destination share the same effective workflow, the card keeps its column and no column is asked.
- Preselection and required choices follow decision 4. The preview token covers the columns, so an outdated choice gets a new preview.
- Subtasks and the Tasks of an Epic follow the row of their own source column. Unplaced work stays Unplaced, while a placed Subtask of an Unplaced Task still gets its row.
- Giving a project to a Task that has none asks only when the destination column needs a choice.
- Deleting a customized project keeps its Tasks, as today, and asks for the workspace columns with the rows of R6. Its columns are retired.

```gherkin
Scenario: preselected column
  Given CAM-7 belongs to Release, which inherits, and is in the workspace "Review"
  And Support has one In Progress column "Working"
  When a member moves CAM-7 to Support
  Then the dialog shows Project "Support" and Column "Working", and can be confirmed

Scenario: nothing fits
  Given CAM-8 belongs to Release, is in the workspace "To Do", and Support has no To Do column
  When a member moves CAM-8 to Support
  Then the Column dropdown is empty and "Move task" is disabled until a column is chosen
```

## Design

**Option A (chosen): columns get an owner.** `columns.project_id` (NULL = workspace) and `columns.retired_at`. A project is customized when it has live columns of its own. One helper resolves the effective workflow and replaces the scattered sibling queries.

**Option B: overrides per workspace column.** A project stores differences to workspace columns. Rejected: R1 needs edits to stop reaching the project, and added or deleted columns have no base row.

**Option C: a `workflows` table that owns columns.** Cleaner if workflows were shared between projects, which is out of scope. It would rewrite `workspace_id`-based reads and existing rows for no current gain.

### Shape

- **Schema (additive):** `columns.project_id` referencing `tracker_projects`, `columns.retired_at`, an index on `project_id`, a check that a column has at most one of `project_id` and `board_id`, and a deferred constraint trigger that a live, placed card's column belongs to its effective workflow, in the style of `cards_check_epic_move`. The trigger skips agent boards and soft-deleted cards, runs on undelete, and also checks the Subtasks of a Task that changes project, because their rows are not written. The check on `board_id` belongs in or after `agent-schema.sql`, which creates that column after `schema.sql` has run. No existing row changes. Rows and history survive because columns are retired and never deleted here.
- **Server:** one module resolves the effective workflow of a card or project and lists its live columns. Creation, status changes, moves, My Work, reopening, GitHub sync, remaps and the default-role trigger use it instead of their own sibling queries. Agent boards keep `board_id`.
- **Shared piece:** one "column mapping" (source column → destination column, preview, token, apply) serves R5, R6 and R10, and one dialog part shows its rows.
- **Client:** the project Board loads its effective columns; the workspace Board places cards of customized projects by category.

### Suggested chunks for `hotfix-in-loop`

The loop freezes its own list. Order matters: nothing may offer "Customize" before chunks 1 to 7 are in, so the button comes last, and the work ships as two or three pull requests.

1. Retire columns instead of deleting them, and guard the last Backlog and Done (R4). Every read of columns excludes retired ones in this same chunk. Until chunk 2, deleting a column soft-deletes its live cards and removes their attachments, and stays refused while a Task in it has live Subtasks.
2. Deletion with the checklist for workspace columns (R0, R5).
3. `project_id`, the effective-workflow module, and its use in every read and write, with no visible change.
4. Rights per column owner on every column route; edit project columns (R3).
5. Ask for the column on an ambiguous status change (R8).
6. Moves between projects, assigning and deleting projects (R10).
7. Workspace Board, List and Timeline with cards of customized projects (R9); create controls (R7).
8. Customize (R2) and return (R6), then the browser tests.

No library fits: this is domain logic on existing tables. No new dependency.

## Validation evidence

Checked in the code at `6c45ddc3`. Status: **PASS**, with the assumptions below.

| Claim | Evidence | Result |
|---|---|---|
| A nullable owner on `columns` fits the pattern | `board_id` already does this for agent boards (`server/src/db/agent-schema.sql`) | PASS |
| Hard deletion loses history | `card_events.to_column_id ... ON DELETE CASCADE` (`server/src/db/schema.sql:31`) | PASS, so columns are retired |
| Status survives a copy of the columns | a status is a workspace vocabulary row with a slot, not a column (`server/src/core/column-status-map.ts`) | PASS |
| Rights can be reused | `loadProjectAccess(...).canManage` (`server/src/modules/tracker/tracker-project-managers.ts`) | PASS |
| Previews can be reused | `previewToken` and `retryWhileBusy` (#478) | PASS |
| Flow metrics do not depend on columns | `server/src/modules/board/metrics.ts` reads card timestamps | PASS |
| Libraries | none added | N/A |

## Assumptions

| Assumption | Risk if wrong |
|---|---|
| Asking for a column on an ambiguous status change also applies to workspaces that never customize. A workspace with "In Progress" and "Review" is asked where it moved silently before. | One more step in List and My Work |
| Soft-deleted cards may sit on retired columns. Restore (#477) must find them a live column. | #477 has to handle it whichever ships first |
| Deleted cards lose their attachments as today, until #477 changes that. | None beyond today |

## Rollback

Roll back by hiding the controls and keeping the filters on `retired_at` and `project_id`. Going back to code from before chunk 1 is not supported: it does not know `retired_at`, so deleted columns would reappear, and deleting them again would erase history. The same code would show retired and live project columns on the workspace Board. The trigger stays in the database after a code change and must be dropped on purpose if it is the problem.
