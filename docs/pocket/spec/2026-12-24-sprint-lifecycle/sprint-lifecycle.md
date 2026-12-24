# Sprint planning and lifecycle

**Date:** 2026-12-24
**Status:** approved
**Issue:** [#409](https://github.com/rfxlamia/camel/issues/409), parent [#238](https://github.com/rfxlamia/camel/issues/238)
**ADR:** [Project planning in Camel](../../adr/2026-12-project-planning.md), "Sprint planning and history"

## Summary

A project can plan its Tasks in sprints: prepare them, run one at a time, end it and keep a history that later edits cannot change. Projects without sprint planning work as before.

## Context

- `tracker_projects.sprints_enabled` exists and is saved, but nothing uses it. The project page has Board, List, Timeline and Planning views; Planning shows Epics only.
- Epics, Tasks and Subtasks are `cards` rows. A Task on the Board has a `column_id`; one without is "unplaced". A Subtask stores no project or Epic: it reads them from its Task.
- `cards.plan_position` already orders unplaced Tasks in List, so sprint planning needs an order of its own.
- Card writes use `version` for optimistic locking (409 when stale). Every mutation records activity in the same transaction. A project has managers; workspace Owners and Admins manage every project.
- A Task can leave a project through the board PATCH, the tracker PATCH, deletion on either path, and project deletion. Its status can also change through a Board move, My Work, a column settings change and GitHub sync. Deleting a column deletes the Tasks in it for good (`ON DELETE CASCADE`), so history cannot depend on `cards` rows.
- A scheduler runs every minute and sends due-date reminders in the first hour of the workspace's day. Notifications hold a title, an optional body and a card id. No Task archive or restore exists.

## Decisions by the product owner (2026-12-24)

1. Any workspace member may add or remove Tasks in a running sprint. No confirmation, except as in decision 5, and no reason. Project managers get a notification instead.
2. One "End sprint" action. No separate Cancel.
3. Turning sprint planning off hides planned sprints and their content. Turning it on brings them back. A running sprint must be ended first.
4. Few terms in the UI. Tasks without a sprint appear under "No sprint"; the words "Planning Backlog" are not shown.
5. A completed Task may be taken out of a running sprint, after a confirmation. Everything else moves without one.

## Scope

**In scope**

- Create, edit, delete, start and end sprints
- Order Tasks and assign them to sprints on Planning, and a Sprint field on the Task page
- Filter Board, List and Timeline by sprint, in the workspace and in a project
- Immutable history of ended sprints
- Notifications and reminders to managers
- Turning sprint planning off and on

**Out of scope**

- Estimates, including capturing them at start: #410
- Progress, capacity and health: #411
- Burndown and trends: #413. This work only stores the dated events they need
- Parallel, team and cross-project sprints, and reopening an ended sprint
- Sprint bars on the Timeline
- Previewed project transfer: #478

## Architecture constraints

- Work items stay in `cards`. The sprint code lives in the existing `tracker` feature and module; the database rules live in `server/src/db/schema.sql`.
- Client edits of work items go through `client/src/shared/workItemMutations.ts`.
- Route input is parsed with `parseWith`. Activity is written by `recordActivity` in the transaction of the change.
- Permissions are enforced on the server. New TypeScript files have at most 300 lines.
- UI follows the [creative brief](../../rule/creative-brief.md). Drag and drop needs an equal menu action for keyboard and touch.

## Dependencies

- Existing: `@dnd-kit/core` and `@dnd-kit/sortable` for ordering, `kysely`, `zod`, `server/src/core/position.ts` for positions.
- New: none.

## Acceptance criteria

"Manager" means a manager of the project, or a workspace Owner or Admin. "Member" means any member of the workspace. "Open" means neither completed nor canceled. A sprint is planned, running or ended.

### R1 Plan sprints

- S1.1 Given project Release with sprint planning on and three sprints ever created, When a manager creates a sprint without a name, Then "Sprint 4" is created as planned with no goal and no dates.
- S1.2 Given "Sprint 2" was deleted, When the next sprint is created, Then its number is not reused.
- S1.3 Given a planned sprint, When a manager changes its name, goal or dates, Then the change is saved. A planned sprint may have no dates. Name is 1 to 200 characters after trimming, goal at most 1000. End before start is refused with 400.
- S1.4 Given a running sprint, When a manager changes its name, goal or end date, Then it is saved. Changing the start date, clearing the end date, or an end before the start gets 400. An end in the past is allowed and shows the sprint as overdue.
- S1.5 Given an ended sprint, When anyone edits or deletes it, Then 409 and nothing changes.
- S1.6 Given a planned sprint with 3 Tasks, When a manager deletes it, Then the Tasks move to "No sprint" with the same status, column and Board position. A running sprint cannot be deleted.
- S1.7 Given a member who is not a manager, When they create, edit, delete, start or end a sprint through the API, Then 403. The UI does not offer these actions.
- S1.8 Given two managers edit the same sprint, When the second saves with a stale version, Then 409 and the first change stays.
- S1.9 Given a project of another workspace, or a deleted one, When a sprint request names it, Then 404.
- S1.10 Given sprint planning is off, When any sprint is created, edited, deleted, started or ended, or a Task is assigned, ordered or taken out through the API, Then 409. Reads and filters leave planned sprints out; ended sprints stay readable.

### R2 Plan Tasks

- S2.1 Given Planning is open, Then it shows the running sprint, the planned sprints in creation order, and "No sprint" with the project's open Tasks that have no sprint, including those in progress. Completed and canceled Tasks without a sprint are left out.
- S2.2 Given a Task in "No sprint", When a member drags it into Sprint 4 or picks Sprint 4 from its menu, Then it is in Sprint 4 only, and its status, column, Board position and List position are unchanged.
- S2.3 Given Tasks A, B, C in a sprint, When a member moves C between A and B, Then the order is A, C, B after a reload, and Board and List order are unchanged.
- S2.4 Given a Task with 3 Subtasks, When it joins a sprint, Then the sprint counts one Task, and its Subtasks report the same sprint. Assigning a Subtask or an Epic is refused with 400. Ordering a completed Task inside its running sprint is allowed.
- S2.5 Given a Task without a project or in another project, When it is assigned to the sprint, Then 400.
- S2.6 Given a completed or canceled Task, When it is assigned to a sprint, Then 400.
- S2.7 Given two members move the same Task, When the second request carries a stale version, Then 409 and the first move stays.
- S2.8 Given a member adds a new Task inside a sprint's group on Planning, Then the Task is created in the first Backlog column and in that sprint, in one transaction. When that column is missing or full, nothing is created.
- S2.9 Given an unplaced Task, When it joins a sprint, Then it stays unplaced.

### R3 Run a sprint

- S3.1 Given planned Sprint 4 with dates and 5 open Tasks, When a manager starts it, Then it is running, the actual start time is stored apart from the planned dates, and the 5 Tasks are recorded as its original scope with key and title.
- S3.2 Given a planned sprint without both dates, or with an end date before today in the workspace time zone, When a manager starts it, Then 400 that says what to fix.
- S3.3 Given a running sprint in the project, When a manager starts another, also at the same moment, Then exactly one is running and the other request gets 409.
- S3.4 Given a planned sprint that holds 1 completed and 1 canceled Task, When it starts, Then they leave the sprint and are not in the original scope.
- S3.5 Given a planned sprint without Tasks, When it starts, Then it starts.
- S3.6 Given a running sprint whose end date has passed, Then it stays running and is marked overdue.
- S3.7 Given a running sprint, When a member adds or removes a Task, Then it happens at once, and actor, time and direction are recorded.
- S3.7b Given a completed Task in a running sprint, When a member takes it out, Then the UI asks first: the Task no longer counts as this sprint's result, and it must be reopened to join a sprint again. Canceling the question changes nothing. After confirming, the Task goes to no sprint and history lists it as removed. The request carries the Task's version, so a Task completed after the page loaded gets 409 instead of skipping the question. A canceled Task is taken out without a question.
- S3.8 Given a Task in the running sprint, When it is completed, reopened or canceled on any path, Then the time is recorded in the sprint and the Task stays in it.
- S3.9 Given a Task in any sprint that has not ended, When it moves to another project, loses its project or is deleted, alone or together with its column, Then it leaves the sprint. In a running sprint this is recorded as removed.

### R4 End a sprint

- S4.1 Given a running sprint with 3 completed, 1 canceled and 2 open Tasks, When a manager chooses End sprint, Then a summary shows those numbers and the 2 open Tasks go to "No sprint" by default.
- S4.2 When the manager instead picks a planned sprint, or a new sprint, for all or for single Tasks, Then those Tasks move there, after the Tasks already in it and in their old order. A new sprint gets the next automatic name.
- S4.3 Ending the sprint, moving the Tasks and creating the new sprint succeed or fail together. Status, column and Board position stay. The next sprint does not start.
- S4.4 Given a Task was completed after the summary opened, When the sprint ends, Then it counts as completed and does not move. Given a Task was added after the summary opened, Then it follows the choice for all Tasks. Given a Task with its own choice has left the sprint, Then that choice is ignored.
- S4.5 Given the chosen destination was deleted meanwhile or is not a planned sprint of this project, When the manager confirms, Then 409 and nothing changes.
- S4.6 Given the same sprint is ended twice, Then the second request gets 409.
- S4.7 Given a manager ends the sprint while a member completes, adds or moves one of its Tasks, When both finish, Then no open Task is left in the ended sprint, the history agrees with what happened first, and neither request fails with 500.
- S4.8 Given a sprint ended, Then none of its Tasks has it as current sprint, and assigning to, ordering in or taking out of it gets 409.
- S4.9 Given an ended sprint, When its completed Task is reopened, Then the Task is in "No sprint" and the sprint's history still counts it as completed.

### R5 History

- S5.1 Given ended sprints, Then Planning lists them, latest first, each with name, goal, planned dates, actual start and end, and one row per Task: whether it was there at the start or added later, and one outcome: completed, canceled, removed, or moved on with its destination, which may be "No sprint". A Task that was added and later removed is listed as removed. The dated events behind it are kept for #413.
- S5.2 Given an ended sprint, When its Tasks are renamed, reopened, moved to another project or deleted, their column is deleted, the workspace key prefix changes, or the destination sprint is renamed, Then its history shows the same facts, keys and titles as at the end. A removed Task shows its title from when it left.

### R6 Notify managers

- S6.1 Given a running sprint and managers Dina and Raka, When member Budi adds a Task, Then Dina and Raka each get "Budi changed Sprint 4: 1 task added", which opens the project's Planning.
- S6.2 Given that notification is unread, When Budi adds 4 more and removes 1, Then it is updated to "5 tasks added, 1 removed" instead of a new one. Once read, the next change creates a new one. Numbers count the changes since the notification was created. Changes by Raka make a notification of their own.
- S6.3 Given Dina makes the change, Then only Raka is notified. When she is the only manager, nobody is.
- S6.4 Given a project without managers, Then workspace Owners and Admins are notified.
- S6.5 Changes to a planned sprint, status changes, and starting or ending do not send this notification. A Task that leaves a running sprint because of S3.9 does.
- S6.6 Given a planned sprint whose start date is today and that has not started, or a running sprint whose end date is today, Then each manager, or the people in S6.4, gets one reminder that day in the workspace time zone, also when several server processes run. It opens the project's Planning.

### R7 Filter by sprint

- S7.1 Given the project's Board, List or Timeline, When a member filters by Sprint 4, Then only its Tasks show, with Subtasks following their Task. "No sprint" is a choice too. The filter survives a view change and a reload, and combines with the other filters.
- S7.2 Given workspace Tasks, When a member filters by sprint, Then the choices are running and planned sprints labelled with their project.
- S7.3 Given a filter on a sprint that ended or was deleted, Then the filter is dropped.

### R8 Turn off and on

- S8.1 Given a running sprint, When a manager turns sprint planning off, Then 409 with "End the running sprint first."
- S8.1b Given a planned sprint, When one manager starts it while another turns sprint planning off, Then exactly one succeeds and the other gets 409.
- S8.2 Given planned sprints only, When it is turned off, Then sprints, "No sprint", the Sprint field and the sprint filter disappear, and history of ended sprints stays readable. No reminders are sent.
- S8.3 When it is turned on again, Then planned sprints return with their Tasks.
- S8.4 Given a project that never turned it on, Then it looks and works as before.

### R9 Project deletion

- S9.1 Given a running sprint, When an Admin deletes the project, Then 409 and nothing changes.
- S9.2 Given planned sprints only, When the project is deleted, Then its Tasks have no sprint, with or without a column, and its sprints answer 404.

### R10 Live updates

- S10.1 Given two members have Planning open, When one changes a sprint or its Tasks, Then the other sees it without a reload.

## Design decision

**Chosen: one append-only sprint log, written by the database.**

- `tracker_sprints` holds the project, number, name, goal, planned dates, actual start and end, and `version`. A partial unique index allows one running sprint per project (S3.3).
- `cards.sprint_id` is a Task's current sprint and `cards.sprint_position` its order on Planning. Both are Task-only; Subtasks read them from their Task (S2.3, S2.4).
- `tracker_sprint_events` is append-only: sprint, card id without a foreign key, formatted key, title, kind (in original scope, added, removed, completed, reopened, canceled, moved on), destination name, actor when known, and time. History is computed from it, so no edit of a card can change it (S5.2).
- Triggers on `cards` write status changes and departures of a Task in a running sprint, and clear `sprint_id` when the Task leaves its project or is deleted. This covers every write path, including a column deletion that removes the rows (S3.8, S3.9). Adding, taking out, starting and ending are written by the sprint endpoints.
- Assignment and order use one endpoint of their own, like the Tracker reorder endpoint, for Tasks with and without a column.
- The notification is one row per recipient, sprint and actor while unread. Its numbers are recounted from the log, so concurrent changes do not lose any (S6.2). `notifications` gains a sprint reference.

**Rejected**

- *A helper called from each write path.* About ten paths change a Task's status, project or existence. Forgetting one loses history without an error, and column deletion bypasses them all. Fails S3.8 and S3.9 over time.
- *Computing history from `card_events`.* Its payloads name the changed fields, not a sprint or the key, and it was not meant as a source of truth. Fails S5.2.
- *A sprint planning library.* The logic is Camel's own rules on its own tables; only drag and drop is a commodity, and `@dnd-kit` is already installed.

**Trade-offs accepted**

- Trigger logic is harder to see than application code. `cards_check_epic` and `cards_check_subtask` set the precedent, and each write path gets an integration test.
- A trigger does not know the actor. The five paths that take a Task out of a project or delete it pass the actor in the transaction. Without one the event is still stored.

### Lock order

Many paths lock the card first and reach the workspace row only through the activity insert, so ending a sprint must not hold the workspace row exclusively.

1. Every sprint endpoint takes `shareWorkspaceLock`, then the sprint rows in id order, then the cards in id order.
2. Start and End lock their sprint `FOR NO KEY UPDATE`. A trigger's insert takes only `FOR KEY SHARE` on the sprint through its foreign key, which that lock does not block, so a status write that holds a card never waits for the sprint.
3. Start also locks the project row, which the settings update locks too (S8.1b).
4. The endpoints run inside `retryWhileBusy` as a safety net.

## Validation evidence

| Claim | Evidence | Result |
| --- | --- | --- |
| Sprint planning is stored per project and unused | `tracker-project-settings.ts`, `schema.sql:480` | PASS |
| `plan_position` cannot be reused | `tracker-item-reorder-write.ts` orders column-less Tasks per phase with it | PASS |
| Subtasks can read the sprint from their Task | They store no project or Epic: `cards_subtask_shape`, `work-item-subtasks.ts` | PASS |
| Deleting a column hard-deletes its cards | `cards.column_id ... ON DELETE CASCADE`, `column-is-done-remap.ts` | PASS |
| All writers lock the workspace before the card | `cards-delete.ts:44`, `tracker-item-delete.ts:48`, `card-move.ts:45`, `board-card-status-change.ts:60`, `tracker-item-status-change.ts:80`, `my-work-mark-done.ts:95` lock the card first | FAIL, so the lock order above does not rely on it |
| `FOR NO KEY UPDATE` does not block `FOR KEY SHARE` | [PostgreSQL 16, 13.3.2](https://www.postgresql.org/docs/16/explicit-locking.html), read 2026-12-24; the stack runs `postgres:16-alpine` | PASS |
| The full lock order is free of deadlocks | Read from the code and documentation only | UNVERIFIED until the S4.7 concurrency tests run |
| Notifications cannot link to a project today | `schema.sql:365`: `card_id` and `board_id` only | PASS, column added |
| The daily reminder index cannot be reused | `idx_notifications_reminder_daily` is keyed on `card_id` | PASS, own index added |
| Module boundaries hold | `scripts/feature-modules/map.mjs`: `tracker` exists on both sides | PASS |

**Independent review:** the edge-case reviewer found 7 blocking gaps in the first draft. All are settled above, and the second review was clear.

## Assumptions

| Assumption | Risk if wrong |
| --- | --- |
| A project without managers notifies workspace Owners and Admins | Owners of large workspaces get more notifications |
| Workspace Tasks filters by running and planned sprints only | Looking back needs the project's history |
| A sprint may start without Tasks | A sprint started by mistake can only be ended |
| Reminders follow the due-date reminder and go out in the first hour of the workspace's day | A server that is down for that hour sends none |

## Implementation notes

- Apply the schema change on a worktree with its own database (`OWN_DB=1`).
- Deleting a workspace cascades to sprints and cards together. The delete trigger must skip a sprint that is already gone.
- The migration runs again on every start and must stay idempotent.
- Suggested order: (1) schema, sprint editing and Planning; (2) assigning and ordering; (3) start, the log, turning off and project deletion; (4) end and history; (5) notifications and reminders; (6) filters and the Task page; (7) the browser walkthrough in `scripts/e2e/serial/`.
- Until (4) ships, starting a sprint must not be offered, because it could not be ended.
- The preset and settings texts say sprints are "still being built"; update them when it ships.

## Rollback

The change only adds tables, columns and triggers. Reverting the code leaves them unused. If a trigger misbehaves, dropping it restores card writes at once, and sprints then miss events from that moment on.
