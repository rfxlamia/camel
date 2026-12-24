# Hotfix Loop — #409: Manage project backlogs and sprint lifecycle

- Issue: https://github.com/rfxlamia/camel/issues/409 (parent #238)
- Spec: [Sprint planning and lifecycle](../spec/2026-12-24-sprint-lifecycle/sprint-lifecycle.md), approved by the user on 2026-12-24, text frozen at `01fec6f3`
- ADR: [Project planning in Camel](../adr/2026-12-project-planning.md)
- Branch: feat/409-sprints, on top of docs/408-phases-only (PR #524) and the spec commits
- Baseline SHA: 01fec6f3
- Education: implement-by-agent (AGENTS.md has no `## Pocket Education` section; guard skipped)
- Sync: off (AGENTS.md default)
- Pacing: batch (AGENTS.md standing authorization)

## Acceptance Criteria (frozen 2026-12-24)

Scenario numbers point to the spec. An AC holds only when every scenario it names holds in full, with the spec's definitions of manager, member and open.

| AC | Statement | Status | Evidence |
|----|-----------|--------|----------|
| AC1 | Plan sprints: S1.1 to S1.9. Check: server integration tests for every rule and refusal, including 403 for create, edit, delete, start and end by a non-manager; client tests for the forms and that a non-manager sees none of those five actions. | PASS | See "C10a result" (6c92263d) |
| AC2 | Plan Tasks: S2.1 to S2.9. Every drag on Planning has an equal menu action for keyboard and touch. Check: server integration tests, as a member who is not a manager, for every rule and refusal (S2.5, S2.6, Subtask and Epic 400; stale version 409; a missing or full Backlog column creates nothing), comparing status, column, Board position and List position before and after each change; client tests for drag, the menu action, adding a Task, and which groups and Tasks show. | PASS | See "C5b result" (186ec655), "C17 result" (4375c405) |
| AC3 | Start and run: S3.1 to S3.6. Check: server integration tests, S3.3 with two concurrent requests; client test for starting and the overdue mark. | PASS | See "C9 result" (b5c3502f) |
| AC4 | Change a running sprint: S3.7, S3.7b, S3.8, S3.9. Check: server integration tests: adding and taking out by a member who is not a manager records actor, time and direction, also for a Task created in the running sprint; taking out a completed Task with a stale version gets 409; completing, reopening and canceling record their time and the Task stays; one test per write path (Board PATCH, move and delete; Tracker PATCH and delete; My Work; column change and column deletion; GitHub; project deletion for planned sprints; reopening a completed Task by creating or reopening a Subtask under it); deleting a workspace that has a running sprint with Tasks succeeds; every departure path (Board PATCH and delete, Tracker PATCH and delete, column deletion, project deletion) clears the sprint of a Task in a planned sprint, and each path a member can trigger on a running sprint records that member as actor. Client tests on Planning: taking out a completed Task asks, canceling the question changes nothing, and a canceled Task does not ask. | PASS | See "C9 result" (b5c3502f), "C17 result" (4375c405) |
| AC5 | End: S4.1 to S4.9. Starting an ended sprint is refused with 409 and changes nothing. Check: server integration tests; S4.3 with a forced failure after the new sprint is created that leaves no change; S4.7 with repeated concurrent completes, adds and moves, asserting after each run no 500, no open Task left in the ended sprint, and a history that matches what each response reported; client test for the summary and choices. | PASS | See "C10a result" (6c92263d) |
| AC6 | History: S5.1, S5.2. Check: server integration test that reads the history, applies every change S5.2 names and reads the same again; client test. | PASS | See "C10b result" (5efc19fa) |
| AC7 | Notify managers: S6.1 to S6.5. Check: server integration tests, S6.2 also with concurrent changes, S6.5 with one test per departure path (Board PATCH and delete, Tracker PATCH and delete, column deletion), each also showing that the actor is not notified; client test for the text and the link. | PASS | See "C11 result" (1d5ccc35) |
| AC8 | Reminders: S6.6. Check: server integration tests with a workspace time zone other than UTC: start-day and end-day reminders, none for a sprint already started on its start day, recipients per S6.4, and one reminder when two runs happen at once; client test that a reminder opens the project's Planning. | PASS | See "C12 result" (4a4c99f0), "C17 result" (4375c405) |
| AC9 | Filter by sprint: S7.1 to S7.3. Check: client tests for the project and workspace views. | PASS | See "C13b result" (66dde6f3), "C18 result" (c60dc9c7) |
| AC10 | Turn off and on, and project deletion: S1.10, S8.1 to S8.4 with S8.1b, S9.1, S9.2. Check: server integration tests, S1.10 with one refusal each for create, edit, delete, start, end, assign, order and take out, S8.1b with concurrent requests; client tests, also that the settings and preset dialogs no longer say sprints are still being built. | PASS | See "C14b result" (76452f21), "C18 result" (c60dc9c7) |
| AC11 | Task page: a Task of a project with sprint planning on has a Sprint field that shows its sprint and changes it under the same rules as Planning, including the question before taking out a completed Task. A Subtask shows its Task's sprint read-only. Check: client tests for changing, the question and the read-only Subtask. | PASS | See "C14a result" (e219bb17) |
| AC12 | Live updates: S10.1 for every change to a sprint (create, edit, delete, start, end) and to the Tasks Planning shows (create in a sprint, assign, order, take out, complete, cancel, reopen, rename, move out of the project, delete). Check: server integration tests that each sprint endpoint and Task-in-sprint write publishes its event after commit; client test that Planning reloads on each; two browser sessions in the walkthrough. | PASS | See "C15b result" (893710e4) |
| AC13 | Walkthrough in the browser on an own-database stack: plan two sprints, start one, change its scope, finish a Task, end it with carry-over, read the history, end the second early, edit and delete finished Tasks and check that both histories are unchanged, then turn sprint planning off and on; a second browser session sees the changes without a reload; a project without sprint planning looks unchanged. Check: `scripts/e2e/serial/sprints.e2e.mjs`, run by `npm run test:e2e:serial`. | PASS | See "C15b result" (893710e4) |

Assumed defaults, from the spec's Assumptions: Owners and Admins are notified when a project has no manager; workspace Tasks filters by running and planned sprints; a sprint may start without Tasks; reminders go out in the first hour of the workspace's day.

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | Server: sprint rows; list, create, edit and delete planned sprints with permissions and activity | — | AC1, AC10, AC12 | DONE | 65e0cd2f |
| C2 | Client: Planning lists planned sprints; managers create, edit and delete them | — | AC1, AC12 | DONE | d2d58581 |
| C3 | SPLIT into C3a and C3b | — | — | SPLIT | — |
| C3a | Server: a Task's sprint and order in the database, reads for Tasks and Subtasks, leaving a project, a deletion or an agent board clears it, deleting a sprint releases its Tasks (S1.6) | — | AC1, AC4, AC10, AC12 | DONE | bc223132 |
| C3b | Server: one endpoint to assign, order and take out a Task; agent-board cards are refused | — | AC2, AC4, AC10, AC12 | DONE | 7c310395 |
| C4 | Server: create a Task in a sprint | — | AC2, AC4, AC10, AC12 | DONE | 81298590 |
| C5 | SPLIT into C5a and C5b | — | — | SPLIT | — |
| C5a | Client: each sprint's Tasks and "No sprint" on Planning, moving and ordering through a menu | — | AC2, AC12 | DONE | 8facff18 |
| C5b | Client: dragging Tasks, and adding a Task in a sprint | AC2 | AC12 | DONE | 186ec655 |
| C6a | Server: start a sprint, one running per project, rules for a running sprint, refusals for turning off and deleting the project | — | AC1, AC3, AC10, AC12 | DONE | e5d1f058 |
| C6b | Server: the append-only sprint log and its triggers, with the actor and a test per write path, also for a Task created in a running sprint; start writes the original scope with key and title | — | AC4 | DONE | 9a6f91cb |
| C7 | Server: end a sprint with carry-over, safe against concurrent changes | — | AC1, AC5, AC10, AC12 | DONE | f19cf770 |
| C8 | Server: history of ended sprints | — | AC6, AC10 | DONE | 367139bb |
| C9 | Client: start, overdue, the question before taking out a completed Task | AC3, AC4 | AC1, AC12 | DONE | b5c3502f |
| C10a | Client: End sprint with summary and choices | AC1, AC5 | AC12 | DONE | 6c92263d |
| C10b | Client: history of ended sprints | AC6 | AC12 | DONE | 5efc19fa |
| C11 | Notifications to managers, server and inbox | AC7 | — | DONE | 1d5ccc35 |
| C12 | Reminders on the planned start and end day | AC8 | AC10 | DONE | 4a4c99f0 |
| C13 | SPLIT into C13a and C13b | — | — | SPLIT | — |
| C13a | Sprint filter in a project's Board, List and Timeline; the board loads again when sprints change | — | AC9, AC10 | DONE | d3404fb3 |
| C13b | Sprint filter in workspace Tasks, with the server list of running and planned sprints it needs | AC9 | AC10 | DONE | 66dde6f3 |
| C14a | Client: Sprint field on the Task page | AC11 | AC10 | DONE | e219bb17 |
| C14b | Client: everything hidden when off, history kept; settings and preset texts | AC10 | — | DONE | 76452f21 |
| C15 | SPLIT into C15a and C15b | — | — | SPLIT | — |
| C15a | A column deletion announces each card it removes | — | AC12 | DONE | 13117601 |
| C15b | Proof of the live updates, and the browser walkthrough | AC12, AC13 | — | DONE | 893710e4 |
| C16 | Hardening: the API surface test lists the sprint methods | — | — | DONE | b3739a90 |
| C17 | Hardening: tests for the gaps of the first audit | — | AC2, AC4, AC8 | DONE | 4375c405 |
| C18 | Subtasks follow their Task under a sprint filter; one missing refusal test | — | AC9, AC10 | DONE | c60dc9c7 |
| C19 | Hardening: a sprint filter test waits for its rows | — | — | DONE | efeae524 |

C1 creates the whole `tracker_sprints` table. Tests of C3 to C5 insert a running sprint directly. Every server chunk publishes the live event of the writes it adds. Start is not offered in the client before C9, and C10a follows it in the same pull request, so no released version can start a sprint it cannot end.

## Log

- 2026-12-24 The chunks exceed the skill's limit of 8. The architecture is settled in the approved spec, and the user chose this loop over `pocket-planning`.
- 2026-12-24 AC review round 1 (independent reviewer; no advisor tool in this session): RETURNED (2 CRITICAL: AC1 was completed by a chunk that relied on later ones; AC4 missed reopening a Task through its Subtasks; 10 WARNING). All applied above. No owner decision found.
- 2026-12-24 One pull request for the issue, as in #475 and #476, unless the user asks for a split.
- 2026-12-24 AC review round 2 (fresh reviewer): APPROVED, 0 CRITICAL, 8 WARNING, all applied above. advisor approval: every scenario S1.1 to S10.1 and every issue checkbox maps to one testable AC, and no item needs a product decision. List frozen.
- 2026-12-24 C1 plan review round 1: BLOCKED (1 CRITICAL: the name and goal limits were missing; 5 WARNING). Plan revised.
- 2026-12-24 C1 plan review round 2: APPROVED, 0 CRITICAL, 0 WARNING.

### C1 reviewed plan

- **Schema.** `tracker_sprints` in `server/src/db/schema.sql`, idempotent: `id`, `project_id` (FK, cascade), `number`, `name`, `goal` (default ''), `start_date`, `end_date`, `started_at`, `ended_at`, `version`, `created_by` (FK, set null), `deleted_at`, `created_at`, `updated_at`. Checks: name 1 to 200 characters; goal at most 1000; end date not before start date; `ended_at` only with `started_at`; a started sprint has both dates; only a never-started sprint may be deleted. Unique (`project_id`, `number`) including deleted rows, so a number is never reused. Partial unique index on `project_id` where running (`started_at` set, `ended_at` null). Types go in `types-tracker.ts`.
- **API.** New `tracker-sprints.ts` (routes), `tracker-sprint-store.ts` (transactions) and `tracker-sprint-schemas.ts` (zod), mounted like `trackerEpicsRouter`: `GET` and `POST /tracker/projects/:projectId/sprints`, `PATCH` and `DELETE /tracker/sprints/:id` (both with a required `version` in the body). A sprint is returned with `id, projectId, number, name, goal, startDate, endDate, startedAt, endedAt, state (planned|running|ended), version`; dates are read as text with `to_char`, as milestones do. `GET` is for every member, running first, then planned by number, then ended by `ended_at DESC, number DESC`; while sprint planning is off it returns only ended sprints. Body fields: name is trimmed, at most 200; missing or blank is allowed on create only and gets 400 on edit; goal is trimmed, at most 1000. Reuse the milestone name limit and `calendarDate` by exporting them, and move the int4-bounded `idParam` of `tracker-epics.ts` to `tracker-schemas.ts` for project, Epic and sprint ids.
- **Writes.** Each takes `shareWorkspaceLock`; edit and delete then read the sprint's `project_id` without a row lock, joined to `tracker_projects` for the workspace; then the live project row through `liveProject(..., { lock: true })` (`FOR NO KEY UPDATE`; it serializes numbering and the settings switch), then the sprint row again `FOR NO KEY UPDATE` with `deleted_at IS NULL`. Refusals in this order: 404 (no live project or sprint in this workspace), 403 (`checkProjectManager`, `manageRefusal("change this project's sprints")`), 409 `sprints_off`, 409 `sprint_ended` or, for delete, `sprint_running`, 409 `version_conflict`, then 400 for dates. 409 bodies are `{ error, code }`. Date rules run on the stored values merged with the body, and the store returns them as `{ kind: "invalid", body }` for `sendValidationError`. Create: number is the highest ever plus one, and an empty or missing name becomes `Sprint <number>`. Edit: planned sprints accept null dates; for a running sprint a changed start date, a cleared end date or an end before the start gets 400, and an end in the past is allowed. A PATCH that changes nothing writes nothing. Delete is soft. C3 extends it to release the sprint's Tasks (S1.6).
- **Activity and events.** `recordActivity` gains `tracker_sprint_created`, `tracker_sprint_updated` and `tracker_sprint_deleted`, written in the same transaction with the sprint id, project id and name. A change publishes `tracker.project.updated`, as Epics do.
- **Tests first.** `tracker-sprints.integration.test.ts`, on the worktree's own database: S1.1 to S1.5, S1.6 without Tasks, S1.7 to S1.9 and the create, edit and delete parts of S1.10, each refusal leaving the row and the activity unchanged; names of 200 and 201 and goals of 1000 and 1001 characters; a blank name on create and on edit; an edit of only `endDate` to before the stored start gets 400; the order of refusals (a non-manager with planning off gets 403; an ended sprint with a stale version gets `sprint_ended`); the list order, and only ended sprints while planning is off; an edit that changes nothing leaves version and activity and publishes nothing; ids above int4 get 400; two concurrent creates get different numbers; running and ended sprints are inserted directly; the database refuses a second running sprint; the migration runs twice. Start, end and Tasks are later chunks. Then `make check` and `make typecheck`.

### C1 result

- 2026-12-24 C1 DONE 65e0cd2f. `RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-sprints.integration.test.ts` → 15 passed. Epics 23, milestones 5 and governance 35 passed. `make db-migrate` twice → "Schema applied." both times. `make check` and `make typecheck` → exit 0. No AC completed: the client part of AC1 follows in C2, C9 and C10a.
- 2026-12-24 C1 deviation from the plan: the store passed 300 lines, so reading and locking live in `tracker-sprint-rows.ts`.

- 2026-12-24 C2 plan review round 1: BLOCKED (1 CRITICAL: focus and double sending after a delete; 7 WARNING). Plan revised.
- 2026-12-24 C2 plan review round 2: APPROVED, 0 CRITICAL, 2 WARNING, both applied while implementing: "New sprint" stays one element in one place, and an edited sprint that disappears for any reason closes the form with a toast and moves focus.

### C2 reviewed plan

- **Transport and types.** `TrackerSprint` in `trackerTypes.ts`, re-exported like `TrackerEpic`, with the fields of the C1 response; new `trackerSprintApi.ts` (list, create, update, delete, the last two with `version`), exported from `features/tracker/api.ts` and spread in `client/src/api.ts`; `makeSprint` in the shared tracker fixtures. `isVersionConflict` and `epicSaveError`, renamed `versionedSaveError`, move to `projectSaveError.ts`, because Epics and sprints both use them.
- **Data.** The loading, stale-answer and "show the saved row" logic of `useProjectEpics` moves into a generic `useProjectRows(workspaceId, project, fetchRows, enabled)`, used by `useProjectEpics` (same public shape) and a new `useProjectSprints`, each with a module-level fetcher. It gains `remove(id, send)`, which takes the row out of the list as soon as the server agrees and then reloads, so a failing reload never leaves a deleted row. Rows, `loaded` and `failed` are derived from `enabled`; turning it off drops the rows and any answer in flight, also the reload after a change. `useProjectSprints` is enabled only while `project.sprintsEnabled` is true, so other projects make no new call (S8.4). It keeps ended sprints in its rows for C10b. Live reload needs nothing new: `tracker.project.updated` replaces the project, which reloads both lists.
- **Planning.** With sprint planning off the panel renders as today. With it on, `TrackerPlanningPanel` shows two labelled sections with an `h2`, "Sprints" (new `TrackerSprintsPanel.tsx`) and "Epics", each with its own loading, error and retry, so one failing load never hides the other; the retry buttons have distinct names. Empty states inside the two sections are compact, one line and a button, and "New sprint" is the only primary button, shown primary while there is no sprint; "New epic" is then secondary. Sprints that have not ended are listed in the server's order through `TrackerSprintSection.tsx`: name, goal, and planned dates through `formatDateRange`, "Starts ..." or "Ends ..." for a single date, or "No dates yet". Managers (`project.canManage`) get "New sprint", Edit, and, for a planned sprint only, Delete, with the sprint name in the accessible names and 44px touch targets, also in `TrackerConfirmDialog`. Tasks, start, end and history are later chunks.
- **Forms.** `TrackerSprintDialog.tsx` creates and edits name (`maxLength` 200), goal (1000), start and end date with the shared `ModalDialog`, `FormField`, `Input` and `Textarea`. Create: the name may stay empty, with a hint that the sprint is then numbered automatically; empty fields are left out of the request. Edit: only changed fields are sent, a cleared date as null; for a running sprint the start date is read-only and the end date required. An empty name on edit and an end before the start are shown on their field, which gets focus, and nothing is sent. After a version conflict untouched fields follow the latest version, as in the Epic dialog; other refusals show the server's reason in the form. When the edited sprint is gone after a refused save (deleted, ended or planning turned off), a toast gives the reason and focus goes to "New sprint". Delete asks through `TrackerConfirmDialog` ("Its tasks move to "No sprint"."); confirming closes the question first, so a second click cannot send again, and sends the version shown when the question opened; success moves focus to "New sprint", a failure shows a toast.
- **Tests first.** `useProjectRows.test.ts`: an older answer never replaces a newer one, off drops rows and an answer in flight, on loads again. `TrackerSprintsPanel.test.tsx`: order, dates and goal; ended sprints left out; create with an empty name, with dates, and with an end before the start; edit sends only changes, clears a date, refuses an empty name, recovers from a 409, and tells why when the sprint is gone; a running sprint has no Delete and a locked start date; delete asks, sends the version from when it opened even after a live reload, sends once on a double click, stays removed when the reload fails, moves focus, and shows a refusal; a non-manager sees the sprints and none of the actions; a load failure with retry while Epics stay. `TrackerProjectPage.test.tsx`: stub `listTrackerSprints`; with sprint planning off no sprint request and no section headings; a `tracker.project.updated` event shows a sprint another member created. Then the existing Epic and Planning tests, `make check` and `make typecheck`.

### C2 result

- 2026-12-24 C2 DONE d2d58581. `make test-focused WORKSPACE=client`: `useProjectRows.test.ts` 4 passed, `TrackerSprintsPanel.test.tsx` 13, `TrackerPlanningPanel.test.tsx` 15, `TrackerProjectPage.test.tsx` 158, `TrackerCreateModal.test.tsx` 38, `TrackerDetailPage.test.tsx` 45. `make check` and `make typecheck` → exit 0. In the browser on the worktree's own stack, a sprint created without a name appeared as "Sprint 2" and focus returned to "New sprint". No AC completed.

- 2026-12-24 C3 plan review round 1: APPROVED, 0 CRITICAL, 9 WARNING. All applied, and the chunk was split as the reviewer suggested. The two plans below hold the reviewed content with the warnings worked in.

### C3a reviewed plan

- **Schema (idempotent), after the `cards_subtask_shape` block.** `cards.sprint_id` (FK to `tracker_sprints`, `ON DELETE SET NULL`, partial index) and `cards.sprint_position` (its order on Planning), each check added only when missing. A card with a sprint is a live Task with a project and has a position; a position without a sprint is allowed on a project's Task and orders "No sprint". A `BEFORE UPDATE OF project_id, deleted_at, column_id` trigger compares old and new values and clears both when the Task leaves its project, is deleted or moves to an agent board. The types live in `types-tracker.ts` as a base of `Cards`, because `types.ts` is at its limit.
- **Deleting a sprint** (S1.6) also releases its Tasks: lock them by id with NOWAIT, clear sprint and position in the same transaction, inside `retryWhileBusy` (409 `TASKS_BUSY` when that gives up); the activity payload gains the number released. Versions stay, because nothing a member edits changed.
- **Reads.** `subtaskSelection` gains the parent's or own sprint, null when the sprint ended, was deleted or its project has sprint planning off (S1.10), and the own position; work items and board cards return `sprintId` and `sprintPosition`.
- **Tests first.** `tracker-sprint-membership.integration.test.ts`, with rows assigned directly: Subtasks report the sprint in the list, detail and Board; hidden while off and back when on (S8.3); each departure path (Board PATCH and delete, Tracker PATCH and delete, a move to an agent board, project deletion) clears it and an unchanged `projectId` keeps it; S1.6 with placed and unplaced Tasks compared before and after; a busy Task retries; deleting the column, the project row and the workspace works; the migration runs again with sprints and assigned Tasks present; the database refuses a sprint on an Epic, a Subtask or a Task without a project.

### C3b reviewed plan

- **One endpoint.** `PATCH /tracker/items/:key/sprint` (also under `/work-items`), for every member and for Tasks with and without a column: `{ version, sprintId: id | null, beforeKey?, afterKey? }`. It returns the work item as the reorder route does. No neighbours means last in the sprint, or unordered in "No sprint", where unordered Tasks come last by id; the same sprint without neighbours changes nothing. Refusals in order: 404 Task (missing, deleted, other workspace or on an agent board), looked up on `cards` directly so an Epic is found; 400 Subtask or Epic; 400 Task without a project; 409 `sprints_off`; 404 sprint (missing, deleted, other workspace); 400 sprint of another project; 409 `sprint_ended` for the new or the current sprint; 409 `version_conflict`; 400 completed or canceled Task joining another sprint (ordering it in its own and taking it out are allowed); 400 neighbours that are not in that group or not adjacent. "No sprint" neighbours are the project's open Tasks without a sprint, not on an agent board.
- **Write.** New `tracker-task-sprint.ts` (route), `tracker-task-sprint-write.ts` and a schema, reusing `targetIndex` and `resolveNeighborKeyNumber` of the reorder files (exported), `positionBetween` and `rebalance`. Order: `shareWorkspaceLock`, the project row (`liveProject` with lock, which serializes "No sprint" too), the current and the new sprint in id order `FOR NO KEY UPDATE`, then the card `FOR NO KEY UPDATE`, re-read. If its sprint is now null it proceeds; if it is yet another one it is a version conflict. Respacing (neighbours too close, or a neighbour before it without a position) first locks the group's cards by id with NOWAIT. All inside `retryWhileBusy`, `TASKS_BUSY` when that gives up. It sets sprint, position and `version + 1`, and `updated_at` only for a Task without a column, because board cards compute theirs. Status, column, `position` and `plan_position` are never written.
- **Activity and events.** In the same transaction `tracker_item_updated` or `update` by placement, with `changed: ["sprint"]` or `["sprint_position"]`, the sprint id and its name. Then `tracker.updated` or `card.updated`, with `rebalanced` when siblings moved. C5 makes Planning listen to both.
- **Tests first.** `tracker-task-sprints.integration.test.ts` as a non-manager: S2.2 to S2.7 and S2.9 for both placements, each comparing status, column, Board and List position before and after; order in a sprint and in "No sprint", including unordered neighbours and respacing; every refusal leaves card, activity and events unchanged; a no-op too; two moves of one Task at once give one 409; two Tasks placed in one gap at once both succeed with distinct positions; assigning while the sprint is deleted leaves no Task in a deleted sprint; events published after each write. Then the reorder and Epic link tests, `make check` and `make typecheck`.

### C3a result

- 2026-12-24 C3a DONE bc223132. With `RUN_INTEGRATION=1`: `tracker-sprint-membership.integration.test.ts` 9 passed, `tracker-sprints` 15, `tracker-epic-links` 17, `tracker-subtasks` 27, `tracker-writes.merged` 13, `tracker-structure.merged` 4, `card-response` 1, `work-item-contract` 18; `work-items.merged` 5 under `TZ=UTC`. Without the zone one date in it shifts by a day on a machine east of UTC, in fields this chunk does not touch. Unit: `board.test.ts` 11, `tracker-projects.test.ts` 28. `make check` and `make typecheck` → exit 0. No AC completed.

### C3b result

- 2026-12-24 C3b DONE 7c310395. With `RUN_INTEGRATION=1`: `tracker-task-sprints.integration.test.ts` 17 passed, three runs in a row. The run before those had one failure, a 404 on creating a Task in the test's setup. It did not come back; the cause was not proven, and it looks like the known loopback port clash (#321). `tracker-sprint-membership` 9, `tracker-sprints` 15, `tracker-epic-links` 17, `tracker-writes.merged` 13. Unit: `tracker-items.reorder.test.ts` 15. `make check` and the server type check → exit 0.
- Added to the plan: the live event carries the Task's `key`, as the other item events do, so lists patch one row instead of reloading. No AC completed.

- 2026-12-24 C4 plan review round 1: APPROVED, 0 CRITICAL, 3 WARNING (order of refusals, the project a phase names, a deterministic deletion test), all applied to the plan below. Note for C6b and C11: a Task inserted into a running sprint fires no update trigger, so `resolveCreateSprint` and the create path must write its log entry.

### C4 reviewed plan

Scope: S2.8, and S2.4 to S2.6 for a new Task. Only `POST /work-items` (and its `/tracker/items` alias), which Planning will use. `POST /cards` and the Subtask route stay as they are.

- **Body.** `POST /work-items` accepts an optional `sprintId` (id or null). Null or absent creates the Task as today, unordered in "No sprint". `sprintIdField` is exported from `tracker-sprint-schemas.ts` and shared with the move endpoint's body.
- **Check, in the create transaction.** After the other metadata is valid, for the project the metadata resolved to (a phase alone also names one), in this order, as the move endpoint does: null or absent skips it; no project, a 400 field error on `sprintId`; planning off, 409; a sprint that is missing, deleted, in another workspace or in another project, a 400 field error; ended, 409. The 409 answers carry the same `code` and text as the move endpoint. The conflict result gains an optional `code`; existing conflicts keep their body.
- **Locks.** Creation already holds the workspace row exclusively, which every project and sprint write needs too. The sprint row is then locked `FOR NO KEY UPDATE`, before the Backlog column and the card. Every sprint write first takes the workspace row in shared mode, so none can hold a sprint while it waits for the creation.
- **Write.** The insert sets `sprint_id` and `sprint_position` = last in that sprint (highest position of its live Tasks + gap). The create activity's payload gains the sprint id and name. A missing, ambiguous or full Backlog column, or any other refusal, rolls everything back, so no Task, activity or event exists. The code goes to a new `tracker-item-create-sprint.ts` so that `tracker-item-create-write.ts` (243 lines) stays below 300.
- **Tests first.** `tracker-item-create-sprint.integration.test.ts`, as a non-manager: a Task created in a planned and in a running sprint is last in it, in the first Backlog column, reported in the response with its sprint, with one `card.created` event and the payload; null and absent; each refusal above leaves cards, activity and events unchanged; a missing and a full Backlog column create nothing; two creations at once get different positions; a creation that waits for a transaction deleting the sprint is refused; planning off with a foreign sprint gives 409 and with null 201; a phase alone with a sprint works; an ended sprint leaves a confirmed Done Epic Done. Then the existing create, Epic link and metadata suites, `make check` and `make typecheck`.

### C4 result

- 2026-12-24 C4 DONE 81298590. With `RUN_INTEGRATION=1`: `tracker-item-create-sprint.integration.test.ts` 9 passed; the existing `tracker-item-create-metadata`, `work-item-create-metadata`, `tracker-task-sprints`, `tracker-epic-links` and `tracker-writes.merged` suites pass. `make check` and `make typecheck` → exit 0. No AC completed.

- 2026-12-24 C5 plan review round 1: C5a BLOCKED, 1 CRITICAL (a refused move stayed on screen, because a reload keeps the local copy at the same version); C5b APPROVED.
- 2026-12-24 C5 plan review round 2: C5a BLOCKED, 2 CRITICAL (a reload while offline replaces the page with its load error; a reload cannot refresh a Task whose sprint was deleted without a new version); C5b APPROVED.
- 2026-12-24 C5 plan review round 3: both APPROVED, 0 CRITICAL, 4 WARNING. Applied on top of the plan below. C5a: a 404 on a move says "That sprint or task is no longer available."; focus also returns after "Move up" and "Move down"; moves queued before a refusal are dropped; a move to the end of a sprint sends no neighbour. C5b: `closestCorners` only for the keyboard, so a drop outside every group moves nothing; the sprint's id and name go to the dialog.

### C5 reviewed plan (round 3)

#### C5a: groups, moving and ordering through a menu

- **Data.** `TrackerItem` and the board `Card` type gain `sprintId` and `sprintPosition`. `trackerSprintApi.ts` gains `moveTaskInSprint(workspaceId, key, { version, sprintId, beforeKey?, afterKey? })`; `workItemMutations.ts` wraps it and keeps `source`, and the board branch of its `updateWorkItem` also takes both fields from the card, so a Task that changes project loses its sprint locally too. A pure `sprintPlanning.ts` builds the groups: the running sprint, the planned ones in list order, then "No sprint"; Subtasks are left out; "No sprint" holds only open Tasks (status category), Tasks with a null position come last by id; a Task whose sprint is not in the loaded list shows in no group until the reload.
- **Move.** `useTaskPlanning.ts` holds the one function `move(key, sprintId, placement)` for menu and drag, so C9 can put its question (S3.7b) in front of both. `placement` is `"up"`, `"down"`, `"end"` or `{ over: key }` (the row a drag was dropped on). The work runs as a task in the item's existing write queue and computes everything there from `itemsRef`: the item, the group, the index, the version. So two quick "Move up" clicks move it twice, each with the current version. It skips a key in `recoveryBlockedItemKeysRef` and a move that ends where it started. It sets the sprint and position at once and sends one neighbour (as `reorderNeighborBody` does, none for an empty group); a move to the end of "No sprint" also names the last Task, because without a neighbour the Task would sort by id. When a Task before the target has no position, the siblings are numbered locally in the shown order, as the server does; its `rebalanced` event then reloads them. On success it installs the answer unless a newer version is there. It resolves to whether the Task moved.
- **Failure.** First it puts back `sprintId` and `sprintPosition` of the Task and of the siblings it numbered, for each unless a newer version arrived. No answer or a 5xx: only the toast "Couldn't move the task. Check your connection and try again.", with no reload, so the page never turns into its load-error notice. A refusal (4xx): still inside the queued task, `api.getWorkItem` reads this one Task and it is installed directly when its version is not older than the local one, past the merge that protects pending keys, so a Task whose sprint was deleted meanwhile (same version, `sprintId` null) appears under "No sprint"; a 404 there takes the row out; any other failure there changes nothing. Then `loadData()` starts for siblings and sprints. The toast is the server's reason, or for a version conflict "Someone else changed this task first. This is the latest version." The two neighbour refusals of the endpoint get the text "This list changed. Try the move again." on the server.
- **Wiring.** `useTrackerProjectData` already owns the queue, `itemsRef`, `updateItems`, `recoveryBlockedItemKeysRef` and `loadData`. Its three inline copies of that context become one `ctx` object, which frees the lines to build `moveTask` with the same queue and return it (278 lines now). The page passes `items={data.projectItems}` and `onMoveTask={data.moveTask}` to the Planning panel, which hands them to `TrackerSprintsPanel`.
- **UI.** `TrackerSprintsPanel.tsx` (198 lines) keeps the sprint forms and passes its sprints to a new `TrackerPlanningGroups.tsx`, which renders the groups, the live region and the focus handling. `TrackerSprintSection` shows its number of Tasks and takes the rows as children; "No sprint" is a section of the same shape. `TrackerPlanningRow`: key, title (links to the Task), phase, status, and a "Move KEY" button that opens `TrackerPlanningMenu` (`role="menu"`, built on `useAnchoredPopover`, with the keys of `MyWorkStatusPicker` and a maximum height with scrolling): "Move up", "Move down", one entry per other sprint, "No sprint". The first and last Task offer no up or down; a completed or canceled Task offers no other sprint. Buttons, menu items and links are at least 44px on touch. The button has `aria-haspopup="menu"` and `aria-expanded`. Whenever the row remounts because of a move, also when a refusal puts it back, focus goes to the Task's button found by its key, or to the heading of the group it went to when its row is gone (a completed Task in "No sprint"), but only if focus was lost, never away from something the person chose meanwhile. After a success a polite live region says where the Task went; after a failure only the toast speaks. When a reload removes the row under an open menu, the menu closes and focus goes to the group's heading or, without the group, `focusPage()`. Without sprint planning, Planning looks as before (S8.4).
- **Live.** The page already hears `tracker.*` and `card.*` events, patches one Task per event and reloads all when siblings moved or a sprint changed (`tracker.project.updated`), so both placements and a deleted sprint are covered. `sprint` and `sprint_position` get words in the Task page's activity.
- **Tests first.** `sprintPlanning.test.ts`: groups, order, what is left out. `useTaskPlanning.test.ts`, with the real `useTrackerProjectItems` and a mocked API: the body for each case; two quick "up" moves send two different neighbours, the second with the new version; the numbering path; a 409 with the same version puts everything back; a 404 followed by a same-version read with `sprintId: null` shows the Task without a sprint; a read that answers 404 removes the row; offline and 5xx put it back without any load; a newer version from a live event survives a late failure. Component and page tests: which groups and Tasks show; each menu entry; up and down; keyboard; focus including a vanished row and a refused move; an offline move keeps Planning on screen; announcement; a completed Task; live events for a board card and a column-less Task; a deleted sprint's Tasks appear under "No sprint"; nothing while planning is off.

#### C5b: dragging, and adding a Task in a sprint

- **Drag.** One `DndContext` in `TrackerPlanningGroups` around the groups, `SortableContext` per group, a droppable group body so an empty one takes a Task, a 44px handle "Reorder KEY" like in the List, pointer and keyboard sensors, a `DragOverlay`, and announcements in words (Task, group, place). Collision: `pointerWithin`, then `closestCorners`; a row wins over its group. Dropping on a row puts the Task at that row's place; on the body of another group, last; on the body of its own group, nothing. It ends in the same `move`. A completed or canceled Task dropped on another sprint does not move and says "Reopen this task before adding it to a sprint." A drop where it started sends nothing.
- **Add a Task.** Each group has "Add task" (44px on touch). It opens the existing create dialog with `defaultSprintId`; "No sprint" passes none. A new `useSprintChoice.ts`, next to `useEpicChoice.ts`, keeps `useTrackerCreateModal.ts` (276 lines) below 300: the dialog names the sprint and sends `sprintId` only while the Task's project is the locked one; when the lock is released the label goes away, and the dialog says the task will not be in the sprint. A `sprintId` field error (new in `TaskCreateFieldErrors` and in the 400 message chain, next to `epicId`) or a 409 shows in the dialog, which stays open.
- **Tests first.** Drag tests with the layout stub of `TrackerProjectPage.test.tsx`: between groups, inside a group, into an empty group, own body, same place, a completed Task. Dialog: the body holds the sprint, "No sprint" sends none, "create more" keeps it, a released project drops it and says so, errors show. Then the browser check on the own-database stack at desktop and phone width.

### C5a result

- 2026-12-24 C5a DONE 8facff18. `sprintPlanning.test.ts` 1 passed, `useTaskPlanning.test.ts` 19, `TrackerPlanningGroups.test.tsx` 10, `TrackerSprintsPanel.test.tsx` 13, `TrackerPlanningPanel.test.tsx` 15, `TrackerProjectPage.test.tsx` 158, `workItemMutations.test.ts` 8, `MyWorkPage.test.tsx` 24, `MyWorkStatusPicker.test.tsx` 21; server `tracker-task-sprints` 17. `make check` and `make typecheck` → exit 0. In the browser on the own-database stack a Task moved to Sprint 1 through the menu, focus stayed on its button and the move was announced.
- The menu keys of `MyWorkStatusPicker` moved to `shared/menuKeyboard.ts`, which both menus use. The page-level tests run the real data hook and Planning panel, because the module guard allows no new file in `pages/` and no page import from a feature. No AC completed.

### C5b result

- 2026-12-24 C5b DONE 186ec655, completes AC2. Client: `TrackerPlanningGroups.test.tsx` 19 passed (drag by pointer and keyboard, menu, which Tasks show, live reload), `TrackerCreateModal.test.tsx` 42, `useTaskPlanning.test.ts` 19, `sprintPlanning.test.ts` 1, `TrackerSprintsPanel.test.tsx` 13, `TrackerPlanningPanel.test.tsx` 15, `TrackerProjectPage.test.tsx` 158. Server with `RUN_INTEGRATION=1`: `tracker-item-create-sprint` 9, `tracker-sprint-membership` 9, `tracker-sprints` 15, `tracker-task-sprints` 17. `make check` and `make typecheck` → exit 0.
- In the browser on the own-database stack: a mouse drag from No sprint to a place in Sprint 1, a keyboard drag to Sprint 2, and "Add task" in Sprint 2 (201, the Task shows there). The place is marked with a line and an outline. At 390px nothing overflows.
- With three copies of the app open in one browser, the sprint and Epic lists stayed on "Loading…" until one tab closed. That fits the browser's limit of six connections per host, which the live-event streams use up; not proven, and not caused by this branch.

- 2026-12-24 C6a plan review round 1: APPROVED, 0 CRITICAL, 2 WARNING. Applied: the time zone is read by a subquery, because the locked select cannot hold an outer join; both new refusals carry the code `sprint_running`. Moved to C9: the client must show these two 409 texts instead of the version conflict and connection texts (`projectSaveError.ts`, `useTrackerProjectActions.ts`).

### C6a reviewed plan

The sprint log (original scope with key and title, triggers, actors) is C6b, ending is C7. The client does not offer Start before C9.

1. **Sprint rows** (`tracker-sprint-rows.ts`): the shared select also reads `past_end`: `end_date` before today in the workspace time zone (`workspace_settings.timezone`, else UTC). Every sprint response gains `overdue`: running and past its end date (S3.6).
2. **`POST /tracker/sprints/:id/start`** with body `{ version }`, in a new `tracker-sprint-start.ts`, run by `retryWhileBusy`. `lockSprint` gives workspace share, project row, manager check (403), planning on (409 `sprints_off`), 404, and the sprint row. Then, in this order: ended → 409 `sprint_ended`; already running → 409 `already_started` "This sprint has already started."; stale version → 409; another running sprint in the project → 409 `another_running` "Another sprint is running. End it first."; a missing start or end date, or `past_end` → 400 with `fieldErrors` that says what to fix.
3. **The change**: lock the sprint's cards in id order (`FOR NO KEY UPDATE NOWAIT`); with a second statement, so that it sees statuses committed before the lock, take completed and canceled Tasks out (S3.4) the way deleting a sprint does: no version bump, nothing else of them changes; set `started_at = now()` and bump the sprint's version. A sprint without Tasks starts (S3.5). Record `tracker_sprint_started` with the number of released Tasks in the same transaction, and publish `tracker.project.updated` after commit. The project lock makes two starts, a start and an assignment, or a start and an edit run one after the other; `uq_tracker_sprints_running` stays as the last guard.
4. **Refusals elsewhere**, both under the exclusive workspace lock those paths already hold, after their permission and version checks: turning sprint planning off with a running sprint → 409 `sprint_running` "End the running sprint first." (S8.1, S8.1b); deleting the project with one → 409 "End the running sprint before deleting this project." (S9.1). Nothing changes in either case. Editing the other setting, or saving `sprintsEnabled: true`, still works.
5. **Tests** in a new `tracker-sprint-start.integration.test.ts` (BASE 2640): S3.1 (started_at apart from dates, Tasks and their status, column and positions unchanged, one activity row, one event), S3.2 with each missing date and a workspace zone other than UTC on both sides of the date line, S3.3 with two sprints started at once repeatedly, S3.4, S3.5, S3.6 overdue in the list, ended (AC5) / running / stale version / 403 / 404 of another workspace / planning off, start against turning off at once (exactly one wins, the other 409) and against a status change that holds a Task (it waits, then decides on the new status), S8.1 also for the unaffected settings, S9.1, a member adding and taking out a Task of a running sprint (S3.7 without the log). Each refusal proves that sprints, cards, activity and events are unchanged.

Files: `tracker-sprint-rows.ts`, `tracker-sprint-start.ts` (new), `tracker-sprint-store.ts` (export its helpers), `tracker-sprints.ts`, `tracker-project-settings.ts`, `tracker-project-delete.ts`, `tracker-projects.ts`, `lib/helpers.ts` (event type), tests.

### C6a result

- 2026-12-24 C6a DONE e5d1f058. With `RUN_INTEGRATION=1`: `tracker-sprint-start` 17 passed, `tracker-sprints` 15, `tracker-sprint-membership` 9, `tracker-project-settings` 34, `tracker-project-governance` 35; `tracker-projects.test.ts` 28. `make check` and the server type check → exit 0. No AC completed.

- 2026-12-24 C6b plan review round 1: APPROVED, 0 CRITICAL, 5 WARNING, all applied on top of the plan below. The trigger reads an empty actor as none and joins the sprint and workspace rows; a change that takes a Task out of its sprint logs only `removed`, also when it completes the Task; the actor is set inside the two shared status functions, so column settings, reopening, My Work and GitHub have one too; C7 must set `ended_at` before it moves Tasks. An index on `(sprint_id, id)` was added.

### C6b reviewed plan

Ending (C7) and reading history (C8) are later chunks; both only read or append to this log.

1. **Table `tracker_sprint_events`** (idempotent, in `schema.sql` after the `cards.sprint_id` block, plus its type): id, `sprint_id` (FK, cascade), `card_id` (no FK), `key_number`, `workspace_name`, `title`, `kind` (`in_scope`, `added`, `removed`, `completed`, `reopened`, `canceled`, `moved_on`, `closed`), `destination_name`, `actor_id` (FK, set null), `created_at` default `clock_timestamp()`. Rows are only inserted; id gives their order. The key is stored as its two sources, so reading formats it with `formatCardKey` and SQL needs no copy of the prefix rules; renaming the workspace later changes nothing. `moved_on` (open Task at the end, with its destination) and `closed` (Task that stayed until the end, with its final title) are written by C7.
2. **One trigger function on `cards`**, `AFTER INSERT`, `AFTER UPDATE OF status_id, sprint_id, project_id, deleted_at, column_id`, `AFTER DELETE`, only when the old or new row has a sprint. For a running sprint (started, not ended) it writes: status category changed into completed or canceled → that kind; out of those → `reopened`; the row left the sprint or was deleted → `removed` with its old title; it joined → `added`. The existing BEFORE trigger clears `sprint_id` on departures, so the AFTER trigger sees every departure as a change of `sprint_id`. This is simpler than the spec's split, where endpoints write adds and removals: one place covers every path, creation included, and nothing is written twice. A planned or ended sprint, or one already gone (workspace deletion), writes nothing.
3. **Actor**: `setSprintLogActor(trx, userId)` in `lib/` runs `set_config('camel.actor_id', …, true)`, which ends with the transaction; the trigger reads it, and stores null without one. Called in the paths of a member: Board PATCH and delete, Tracker PATCH and delete, column deletion, moving a Task in a sprint, creating a Task in one, Board move, status changes from Tracker and My Work, and starting.
4. **Start** writes one `in_scope` row per Task that stays, with key and title, in its transaction after `started_at` is set.
5. **Tests**, new `tracker-sprint-log.integration.test.ts` (BASE 2650): original scope (S3.1); add and take out as a plain member with actor, time and direction, and through creation (S3.7); a completed Task taken out with a stale version gets 409, with the right one it is `removed` (S3.7b); complete, reopen, cancel on Board PATCH/move, Tracker PATCH, My Work, column settings change, column deletion's remap, GitHub, and a Subtask that reopens its Task, each keeping the Task in the sprint (S3.8); Board PATCH and delete, Tracker PATCH and delete, column deletion: `removed` with actor, and nothing logged for a planned sprint (S3.9); a rolled-back change leaves no row; the actor does not leak into the next transaction; deleting the workspace, the project row and the actor's account works; the migration runs twice.

Files: `schema.sql`, `types-tracker.ts`, `lib/sprint-log-actor.ts` (new), the paths of point 3 (one line each), `tracker-sprint-start.ts`, tests.

### C6b result

- 2026-12-24 C6b DONE 9a6f91cb. With `RUN_INTEGRATION=1`: `tracker-sprint-log` 27 passed, `issue-state` 13, `tracker-sprint-start` 17, `tracker-sprint-membership` 9, `tracker-task-sprints` 17, `tracker-item-create-sprint` 9, `tracker-subtasks` 27, `tracker-epic-links` 17, `tracker-ancestor-reopening` 29, `tracker-subtask-completion` 19, `tracker-writes.merged` 13, `cards-mutations` 9, `columns-delete-remap` 2, `columns-is-done-remap` 13, `my-work` 10 and 8. All server unit tests: 1929 passed. `make check`, `make typecheck` → exit 0; the migration ran twice.
- Two deviations from the spec's design, same behaviour: the trigger also writes `added` and `removed` for the sprint endpoints, so one place covers every path; the key is stored as its number and the workspace name, and formatted when read, so SQL holds no copy of the prefix rules. A later change of `derivePrefix` itself would show in old histories.
- Four unit suites with a fake transaction mock `setSprintLogActor`. No AC completed.

- 2026-12-24 C7 plan review round 1: BLOCKED, 1 CRITICAL (card versions do not change when a sprint ends, so a member with an old view could take a Task out of the sprint it was carried to). Fixed with `fromSprintId`.
- 2026-12-24 C7 plan review round 2: APPROVED, 0 CRITICAL, 1 WARNING (client tests that compare the whole body), applied. Destinations are read without a lock, because the project row already covers them.

### C7 reviewed plan (round 2)

Reading the history is C8, the dialog is C10a.

1. **`POST /tracker/sprints/:id/end`**, body `{ version, moveTo, tasks? }`: `moveTo` is `null` (No sprint), a sprint id, or `"new"`, for all open Tasks; `tasks: [{ id, moveTo }]` holds single choices by card id. `moveTo` is required, ids are bounded by `MAX_ID`, and a card id may appear once (400). In a new `tracker-sprint-end.ts`, run by `retryWhileBusy`. `lockSprint` first (workspace share, project row, 403, 404, `sprints_off`, sprint row). Then: ended → 409 `sprint_ended` (S4.6, S1.5); planned → 409 `not_running` "This sprint is not running."; stale version → 409.
2. **Tasks and destinations**: lock the sprint's cards in id order NOWAIT, then read their status with a second statement, so a status change that holds a card is waited for and decided on (S4.4). Completed and canceled Tasks stay as results. Each open Task follows its own choice, else `moveTo`; choices for Tasks that are not open Tasks of this sprint are ignored. A sprint id in `moveTo` is always checked, also when no Task is open; one in `tasks` only for an open Task of this sprint. Each must be a planned, live sprint of this project, else 409 `bad_destination` "That sprint can no longer take tasks. Choose another." and nothing changes (S4.5). All of them are checked before the first write, because a refusal returned from the transaction commits it. `"new"` creates one planned sprint with the next automatic name, once, and only when a Task goes there; `createSprint`'s insert and its activity row move into a shared function.
3. **The change, in this order in one transaction** (S4.3): set `ended_at = clock_timestamp()` and bump the version, so the log trigger stays silent from here; write `closed` for each completed or canceled Task and `moved_on` with the destination's name for each open one, with their current title and key; then clear `sprint_id` of the closed ones and move the open ones behind the last Task of their destination, in their old order (S4.2); without a sprint they get no position, as when a member takes a Task out. Each card is updated once. No status, column, position or card version changes. Record `tracker_sprint_ended` with the counts and publish `tracker.project.updated` after commit. The answer holds the ended sprint, the created one or null, and the numbers completed, canceled and moved.
4. **Stale Planning requests (S4.8)**: because card versions stay, a member who still sees a Task in the ended sprint could take it out of the sprint it was carried to. `PATCH /work-items/:key/sprint` gains the optional `fromSprintId`, the sprint the person saw the Task in, and `lockSprints` reads it with the other two. It answers 409 `sprint_ended` when that one has ended; a deleted one is no conflict, as today. Planning (`useTaskPlanning.ts`, `trackerSprintApi.ts`) always sends it. `tracker-task-sprint-write.ts` is at 299 lines, so its order helpers (`loadSiblings`, `respace`, `positionAt`) move to `tracker-task-sprint-place.ts`.
5. **Shared code**: `tracker-sprint-events.ts` (new) writes log rows for given Tasks and a kind; starting uses it for `in_scope`.
6. **Tests**, new `tracker-sprint-end.integration.test.ts` (BASE 2660): S4.1 numbers and default; S4.2 planned sprint with Tasks, new sprint, single choices, order; S4.3 a forced failure after the new sprint exists (a temporary trigger on `tracker_sprint_events`) leaves no change, and the next sprint does not start; S4.4 with a completion held open during the request, a Task added later, a choice for a Task that left; S4.5 deleted, ended, own and foreign destination, also with no open Task, for a single choice, and next to `"new"` (no sprint is left behind); duplicate ids and a missing `moveTo` get 400; S4.6 in sequence and at once; S4.7 many rounds with concurrent complete, add, take out, reorder and create beside the end: no 500, `tasks_busy` allowed, no open Task in the ended sprint, no row after `closed`/`moved_on`, and the log agrees with every answer; S4.8 assign, order and take out with a stale view (`fromSprintId`), edit, delete and start of an ended sprint get 409, and none of its Tasks still has it; S4.9 a reopened Task shows under No sprint and the log is unchanged; S1.7 403, S1.9 404, S1.10 off.

Bullets 4 and 5 are the review's fix and a move of code; the chunk stays one endpoint.

Files: `tracker-sprint-end.ts`, `tracker-sprint-events.ts` (new), `tracker-sprint-start.ts`, `tracker-sprint-store.ts`, `tracker-sprint-rows.ts` (codes), `tracker-sprint-schemas.ts`, `tracker-sprints.ts`, `lib/helpers.ts`, `tracker-task-sprint-write.ts`, `tracker-task-sprint-place.ts` (new), client `useTaskPlanning.ts` and `trackerSprintApi.ts`, tests.

### C7 result

- 2026-12-24 C7 DONE f19cf770. With `RUN_INTEGRATION=1`: `tracker-sprint-end` 13 passed, `tracker-sprints` 15, `tracker-sprint-start` 17, `tracker-sprint-log` 27, `tracker-task-sprints` 17, `tracker-item-create-sprint` 9, `tracker-sprint-membership` 9. Client: `useTaskPlanning.test.ts` 19, `TrackerPlanningGroups.test.tsx` 19. `make check`, `make typecheck` → exit 0.
- S4.7 ran 12 rounds of an end beside a completion, an addition, a take-out, a reorder and a creation: no 500, no open Task left behind, and the log agreed with every answer. No deadlock surfaced; the spec's open claim rests on these rounds. No AC completed.
- For C8: a `closed` row does not say completed or canceled; the last status row of that Task before it does.

- 2026-12-24 C8 plan review round 1: APPROVED, 0 CRITICAL, 0 WARNING. Its test and typing notes were applied. For C10b/C14b: the client must also load ended sprints while planning is off.

### C8 reviewed plan

The list endpoint already returns ended sprints, latest first, with name, goal, planned dates, actual start and end, also while sprint planning is off. Only the Tasks are missing. The client is C10b.

1. **`GET /tracker/sprints/:id/history`** for any member of the workspace: `{ tasks: [{ id, key, title, fromStart, outcome, destination }] }`, in a new `tracker-sprint-history.ts`. 404 when the sprint is missing, not ended, or its project is deleted or in another workspace. It does not look at `sprints_enabled` (S1.10, S8.2).
2. **One row per Task, from `tracker_sprint_events` only** (never `cards`, so no later change shows, S5.2). Rows are read in id order and folded by `card_id`: `fromStart` is true with an `in_scope` row; the last row gives title, key (`formatCardKey` of its workspace name and number) and outcome: `removed`; `moved_on` with `destination` (null is "No sprint"); `closed` becomes `completed` or `canceled`, by the Task's last status row before it. Added and later removed is `removed`; removed and added again follows its last row.
3. **Order**: Tasks from the start first, in scope order, then added ones in the order they joined.
4. **Tests**, new `tracker-sprint-history.integration.test.ts` (BASE 2670), through the API: all outcomes with both origins, a Task removed and added again, completed then canceled, renamed before the end and before leaving; S5.2: read, then rename, reopen, move to another project and delete Tasks, delete a column with a Task, rename the workspace, rename and delete the destination sprint, and read the same again; readable by a plain member and while planning is off; 404 for planned, running, missing, foreign and deleted-project sprints; a bad id is 400.

Files: `tracker-sprint-history.ts` (new), `tracker-sprints.ts` (route), tests.

### C8 result

- 2026-12-24 C8 DONE 367139bb. With `RUN_INTEGRATION=1`: `tracker-sprint-history` 4 passed. `make check` and the server type check → exit 0. No AC completed; AC6 needs the client.

- 2026-12-24 C9 plan review round 1: APPROVED, 0 CRITICAL, 4 WARNING, all applied: reload the Tasks after a start instead of waiting for the live event, keep the focus on a refused Start, a description and a neutral button in the question, and a defined end for a question that a live change answers.
- 2026-12-24 C9 accepted: sprints and Tasks load separately. If a page still shows a sprint as planned after someone else started it, a Task completed since then can be taken out without the question. The next load closes the gap.

### C9 reviewed plan

1. **Start**: managers get "Start" on each planned sprint in `TrackerSprintSection`, but not while another sprint runs (one at a time; the server refuses it too). It sends `startTrackerSprint(workspaceId, id, version)` at once through `change`, without a question. A refusal shows the server's reason as a toast: the missing or past date (400), another running sprint, a version conflict text, or that the sprint is gone (404). The button is disabled while the request runs, and focus goes to the sprint's heading after success, because the button is gone. Members see no Start.
2. **State in words**: the group heading shows a "Running" tag, and "Overdue" as well when the server's new `overdue` is true. Never colour alone.
3. **The question (S3.7b)** lives in `TrackerPlanningGroups.move`, so the menu and dragging share it: a completed Task leaving a running sprint opens a confirm dialog, "Take CA-1 out of Sprint 1?" / "It is completed, so it will no longer count as a result of this sprint. To add it to a sprint again, reopen it first." with "Take out" and "Cancel". Cancel sends nothing and returns focus. A canceled Task, a planned sprint, or a new order inside the sprint asks nothing. The dialog closes by itself when the Task is no longer completed in that running sprint. The dialog is its own small component, `TrackerTakeOutDialog`, for the Task page (C14a).
4. **No way around it**: a move waits in the Task's queue and then uses the newest version, so a live reload could complete the Task in between. `MoveTask` gains `seenCompleted`; when a Task leaves its sprint for none and its completion differs from what the person saw, nothing is sent and the conflict text shows. A completion the page does not know yet gets the server's 409 as before.
5. **Refusals from C6a**: `refusalReason` also returns the server's text for a 409 with the code `sprint_running`, and `projectSaveError` uses it before its conflict text. Turning planning off (settings and preset dialog) then says "End the running sprint first.", and deleting the project says why instead of blaming the connection.

Tests: `TrackerSprintsPanel.test.tsx` (Start for managers only, hidden while one runs, each refusal, focus, tags), `TrackerPlanningGroups.test.tsx` (question by menu and by drag, cancel changes nothing, confirm sends the version and `fromSprintId`, none for canceled, planned or reorder, closes when reopened live), `useTaskPlanning.test.ts` (completed while queued), settings, preset and page delete tests for the refusal text. Look at it in the browser.

Files: `TrackerSprintSection.tsx`, `TrackerSprintsPanel.tsx`, `TrackerPlanningGroupHeading.tsx`, `TrackerPlanningGroups.tsx`, `TrackerTakeOutDialog.tsx` (new), `useTaskPlanning.ts`, `trackerSprintApi.ts`, `trackerTypes.ts`, `projectSaveError.ts`, tests.

### C9 result

- 2026-12-24 C9 DONE b5c3502f. Client: `TrackerSprintsPanel.test.tsx` 20 passed, `TrackerPlanningGroups.test.tsx` 27, `useTaskPlanning.test.ts` 21, `projectSaveError.test.ts` 2, `TrackerPlanningPanel.test.tsx` 15, `TrackerProjectPresetDialog.test.tsx` 33, `TrackerProjectPage.test.tsx` 159. `make check`, `make typecheck` → exit 0.
- Browser, made-up data: a start without dates was refused and kept the focus, a start with dates showed "Running" and moved the focus to the heading, an old end date showed "Overdue", the question opened with the focus on Cancel, and Escape gave it back to the Task's menu.
- AC3: server part in "C6a result", client part here. AC4: server part in "C6b result", client part here. Both are checked again at the closing gate.

- 2026-12-24 C10a plan review round 1: APPROVED, 0 CRITICAL, 5 WARNING, all applied: the dialog watches the sprint itself and stays while its own save runs, the focus target is set only once the sprint is gone, no destination is sent without open Tasks, `change` gets the sprint out of the answer, and 404 and conflicts have their own texts.

### C10a reviewed plan

1. **Button**: managers get "End sprint" on the running sprint, in the place of Start. It opens `TrackerSprintEndDialog` (new), on `ModalDialog`. Members see no such button.
2. **Summary and choices (S4.1, S4.2)**: the dialog shows how many Tasks are completed, canceled and open, counted from the page's live Tasks. With open Tasks there is one select, "Move open tasks to", with "No sprint" (default), each planned sprint, and "New sprint"; below it each open Task (key, title) with its own select that starts at "Same as above". Without open Tasks it says that nothing needs to move and shows no selects. Texts say that ending cannot be undone.
3. **Live and stale state (S4.4, S4.5)**: numbers and rows follow live changes while the dialog is open; choices are kept by Task id. Only choices of Tasks that are still listed are sent. A chosen sprint that is no longer planned stays chosen as "No longer available", so the server refuses it and its reason shows in the dialog; nothing is replaced silently.
4. **Saving**: `endTrackerSprint(workspaceId, id, { version, moveTo, tasks })` with the sprint's current version, through `change`. While it runs the dialog is busy. A refusal or lost connection shows in the dialog, which stays open with its choices; the lists load again. Success closes it, says "Sprint 1 ended." as a toast, loads the project's Tasks again and moves the focus to "New sprint", because the section is gone. When someone else ended the sprint meanwhile, the existing `lostForm` effect closes the dialog with the reason; the own success must not trigger that message.
5. **Size**: `TrackerSprintsPanel.tsx` has 271 lines, so starting moves to a hook, `useStartSprint.ts`, unchanged.

Tests: new `TrackerSprintEndDialog.test.tsx` through the panel: numbers, default, all to a planned sprint, all to a new one, a single choice, no open Tasks, a Task completed or added while open, a choice of a Task that left, a destination that disappears, each refusal and a retry with the new version, ended by someone else, double click, focus. `TrackerSprintsPanel.test.tsx`: a member sees none of the five actions. Look at it in the browser, also at 390px.

Files: `TrackerSprintEndDialog.tsx` (new), `useStartSprint.ts` (new), `TrackerSprintsPanel.tsx`, `TrackerSprintSection.tsx`, `trackerSprintApi.ts`, tests.

### C10a result

- 2026-12-24 C10a DONE 6c92263d. Client: `TrackerSprintEndDialog.test.tsx` 11 passed, `TrackerSprintsPanel.test.tsx` 20, `TrackerPlanningGroups.test.tsx` 27. `make check`, client type check → exit 0.
- Browser, made-up data: the dialog showed the numbers and choices, Escape gave the focus back to "End sprint", ending moved the open Task to the end of Sprint 2 and the focus to "New sprint". At 390px with 33 open Tasks the dialog scrolled to its buttons without sideways scrolling.
- AC1: server part in the C1 and C2 results, client part in C2, C9 and here. AC5: server part in "C7 result", client part here. Both are checked again at the closing gate.

- 2026-12-24 C10b plan review round 1: APPROVED, 0 CRITICAL, 3 WARNING, all applied: a list from while planning was off never counts as the full one, turning planning off hides open sprints at once, and actual times are shown in the reader's time zone.

### C10b reviewed plan

1. **Data**: `useProjectSprints` loads on Planning also while sprint planning is off, because ended sprints stay readable (S8.2). `TrackerPlanningPanel` calls it and hands the result to `TrackerSprintsPanel`, which until now called it itself. `TrackerSprintsPanel` treats a project with planning off as one without open sprints, as today: it shows nothing and closes its forms with the same text.
2. **Section "Ended sprints"** at the bottom of Planning, below the Epics, in a new `TrackerEndedSprints.tsx`; only when there is an ended sprint, for every member, whether planning is on or off. A project that never used sprints looks as before (S8.4): no section, and no message when that list fails to load while planning is off.
3. **One sprint** is a closed disclosure, latest first in the server's order, as the Epics have it: name and when it really ran. Open, it shows the goal, planned dates, actual start and end, and one row per Task from `getSprintHistory(workspaceId, id)`: key, title, "Added later" when it was not there at the start, and one outcome in words: "Completed", "Canceled", "Removed", "Moved to Sprint 5" or "Moved to No sprint". Rows are plain text, not links, because the Task may be gone or have another key now. No Tasks: "This sprint had no tasks."
4. **Loading**: on the first opening; the answer is kept, since an ended sprint never changes. A failure shows "Couldn't load this sprint's tasks." with "Try again".

Tests: new `TrackerEndedSprints.test.tsx` (order, facts, each outcome and origin, no Tasks, one request for two openings, failure and retry, nothing without ended sprints, shown while planning is off), `TrackerPlanningPanel`/page tests (off: request sent, nothing shown without ended sprints; turning planning off closes an open form as before; an ended sprint appears live). Look at it in the browser, also at 390px.

Files: `TrackerEndedSprints.tsx` (new), `TrackerPlanningPanel.tsx`, `TrackerSprintsPanel.tsx`, `useProjectSprints.ts`, `trackerSprintApi.ts`, tests.

### C10b result

- 2026-12-24 C10b DONE 5efc19fa. Client: `TrackerEndedSprints.test.tsx` 7 passed, `TrackerSprintEndDialog.test.tsx` 11, `TrackerSprintsPanel.test.tsx` 21, `TrackerPlanningGroups.test.tsx` 27 (six runs), `TrackerPlanningPanel.test.tsx` 15, `useProjectRows.test.ts` 4, `TrackerProjectPage.test.tsx` 159. `make check`, client type check → exit 0.
- A drag test from C9 failed in about half of its runs: dnd-kit swallows clicks for 50ms after a drag, and the test clicked sooner. The test now waits; people are slower than that.
- Browser, made-up data: Sprint 1 showed its goal, dates, a completed Task and one that moved to Sprint 2; no sideways scrolling at 390px.
- AC6: server part in "C8 result", client part here. Checked again at the closing gate.

- 2026-12-24 C11 plan review round 1: APPROVED, 0 CRITICAL, 3 WARNING, all applied: the time is taken after the lock, each sprint and actor gets a transaction of its own, and an update is sent without a stream id.
- 2026-12-24 C11 accepted: a notice comes up to 5 seconds after the change. With several server processes, an open page gets it live only from the process that sent it, like the other scheduled notices; the list always has it. An update that a disconnected page misses shows after the next load.

### C11 reviewed plan

1. **From the log, not from the write paths.** The trigger already writes one `added` or `removed` row with its actor for every path (C6b), so nothing is added to those paths. `tracker_sprint_events` gains `noticed_at` (NULL until handled) with a partial index on unhandled `added`/`removed` rows that have an actor. `notifications` gains `sprint_id` and `project_id` (foreign keys, SET NULL) and an index for the lookup below.
2. **`sendSprintChangeNotices()`**, new `modules/notifications/sprint-changes.ts`, started by `background-jobs.ts` every 5 seconds. One transaction: `pg_try_advisory_xact_lock`, so one process works at a time and the others skip; `lock_timeout` 500ms, so it gives way to a workspace deletion instead of deadlocking with it; mark the unhandled rows with `noticed_at = now()` and collect their (sprint, actor) pairs; skip deleted projects. After the commit it pushes to open pages. An error is logged and the rows wait for the next run.
3. **Per pair, recipients** are the project's managers, or the workspace's Owners and Admins when it has none, and then without the actor (S6.3, S6.4). The list is a function of its own for the reminders (C12).
4. **One unread row per recipient, sprint and actor (S6.2)**: update it when it is still unread, checked in the UPDATE itself, otherwise insert. Numbers are counted from the log: rows of that sprint and actor with `noticed_at >=` the notification's `created_at`; both are `now()` of the same transaction, so none is missed or counted twice. Type `sprint_changed`, title "Budi changed Sprint 4: 5 tasks added, 1 removed", or "... : 1 task removed".
5. **Inbox**: the list and stream carry `projectId`. An update goes out as `notification.updated`, which replaces the shown row and leaves the unread number alone; a new row uses `notification.created` as today. The inbox shows the Indonesian text ("Budi mengubah Sprint 4: 5 task ditambahkan, 1 dikeluarkan"), an icon and label, and in the detail a link "Buka perencanaan" to `/projects/<id>?view=planning`, which also closes the bell dialog.

Tests: new `sprint-changes.integration.test.ts` (BASE 2680), through the API and then calling the function: S6.1 to S6.4 with counts, read in between, two actors, two recipients with different read states; concurrent adds and three runs at once give one row with the full number; S6.5: nothing for a planned sprint, status changes, order, start and end; one per departure path (Board PATCH, Board delete, Tracker PATCH, Tracker delete, column deletion) with the actor, who is a manager, not told; deleted project; pushes. Client: `inboxFormatting`, snapshot, detail link, `useNotifications` update event.

Files: `schema.sql`, db types, `sprint-changes.ts` (new), `notifications/{index,service,sse,router}.ts`, `background-jobs.ts`; client `features/notifications/*`; tests.

### C11 result

- 2026-12-24 C11 DONE 1d5ccc35. `tracker-sprint-notices.integration.test.ts` 12 passed (four runs), with an overlap of 12 changes and 4 runs that gave one notice with the full number. Neighbours: `tracker-sprint-log` 27, `tracker-sprint-end` 13, `tracker-sprint-start` 17, `tracker-sprint-history` 4, `comment-notifications` 2, `card-read-data` 2. Server unit suite 1930 passed. Client: `useNotifications` 17, `NotificationBellPopover` 33, `inboxSurface` 9, `notificationSnapshot` 6, `inboxFormatting` 3. `make check`, `make typecheck` → exit 0. The migration ran twice.
- AC7: the integration suite covers S6.1 to S6.5, the client tests the text and the link.

- 2026-12-24 C12 plan review round 1: APPROVED, 0 CRITICAL, 2 WARNING, both applied: a failed query is logged instead of rejecting a run nobody awaits, and the index comes after the columns it uses. Also applied: a day that has no 00:00 is matched by its first moment, and the row stores both the sprint and the project.
- 2026-12-24 C12 deliberate addition: change notices (C11) carry the project's name as body too, because several projects can have a "Sprint 4".

### C12 reviewed plan

1. **`runSprintReminders(now = new Date())`**, new `modules/notifications/sprint-reminders.ts`, called by the existing one-minute timer next to `runDueDateReminders`. Like that one it acts in the first hour of the workspace's day (the spec's assumption), in the workspace's time zone (UTC when unset). `now` is a parameter so that tests use fixed moments.
2. **Which sprints (S6.6, S8.2)**: not deleted, project live and with sprint planning on, and either planned with `start_date` today, or running with `end_date` today.
3. **Who**: `sprintNoticeRecipients` from C11, for each such sprint. Its parameter type widens to a plain database handle.
4. **Once (S6.6)**: type `sprint_reminder`, stored with `created_at = now` and `ON CONFLICT DO NOTHING` on a new partial unique index `(user_id, sprint_id, UTC day of created_at)`. The first hour of a local day never spans two UTC days, as with the due-date index. A one-day sprint that starts within that hour gives one reminder. Only a stored row is pushed to open pages. A failure for one person is logged and does not stop the others.
5. **Inbox**: title "Sprint 4 is planned to start today" or "... to end today", with the project's name as body, shown as "Sprint 4 dijadwalkan mulai hari ini" / "... berakhir hari ini", own icon and label, and the "Buka perencanaan" link from C11. The change notices of C11 get the project's name as body too, because several projects can have a "Sprint 4".

Tests: new `tracker-sprint-reminders.integration.test.ts` (BASE 2690, `Asia/Jakarta`, fixed moments): start day and end day; the day before, the day after and the second hour give none; a sprint started on its start day, an ended one, a deleted one, planning off, a deleted project; managers, and Owners and Admins without managers; two runs at once and a later run give one; a second workspace in UTC is judged by its own day. Client: texts, meta, link of a reminder.

Files: `schema.sql`, `sprint-reminders.ts` (new), `sprint-recipients.ts`, `sprint-changes.ts`, `scheduler.ts`, `notifications/index.ts`; client `features/notifications/*`; tests.

### C12 result

- 2026-12-24 C12 DONE 4a4c99f0. `tracker-sprint-reminders.integration.test.ts` 12 passed, `tracker-sprint-notices` 12, `scheduler.test` 2 passed and 1 skipped (it needs the midnight hour, as before), `scheduler.column-less` 1, `background-jobs` 5. Client: `inboxFormatting` 5, `notificationTypeMeta` 2. `make check`, `make typecheck` → exit 0. The migration ran twice.
- AC8: start day, end day, once per day also with two runs at once, other days, no managers, planning off, ended and deleted sprints.

- 2026-12-24 C13 plan review round 1: BLOCKED, 1 CRITICAL (cards keep an old sprint after a sprint ends or is deleted, because the board is not loaded again), 5 WARNING. The plan was corrected and split into C13a (project views) and C13b (workspace Tasks).

- 2026-12-24 C13a plan review round 1: BLOCKED with 1 CRITICAL (Subtask rows in the List would keep an old sprint). The main agent did not overrule it: it sent the reviewer the query `listMergedWorkItems`, which returns Tasks only. The reviewer checked it, withdrew the finding as wrong and answered APPROVED. Its notes were applied: a narrow parameter type for the new card, and a test of the refusal from the List.
- 2026-12-24 C13a accepted: every project event now loads the board once more in each open client (debounced), also for Epic, manager and date changes.

### C13a reviewed plan

1. **Fresh cards**: ending or deleting a sprint and turning planning on or off send only `tracker.project.updated`, and `useBoardEventStream` returns on it without loading the board again, so cards keep an old `sprintId`. The stream then also schedules its debounced refresh for that event, as it does for `tracker.updated` and `tracker.deleted`.
2. **The filter** is in the URL as `?sprint=<id>|none`, next to `?epic`. A new hook `useProjectSprintFilter` narrows the Tasks first and feeds `useProjectEpicFilter`, which List and Timeline and the unplaced Tasks of the Board use. The Board's columns come from the board data, so `BoardPageSurface` gets `project.sprint` and applies it in `scope` beside the Epic, "none" included. An id that is no running or planned sprint filters nothing once the sprints are loaded (S7.3); until then, or when the load fails, the id is trusted and named "Selected sprint". With planning off there is no filter. The page loads the sprints; `useProjectSprints` moves up from `TrackerPlanningPanel`, which gets them as a prop.
3. **Toolbar and List**: a "Filter by sprint" select (All sprints, No sprint, the running and planned ones), only with planning on and not on Planning. `TrackerProjectList` and the toolbar take the sprint filter too, for "nothing matches", dragging off and adding. Nothing matches: "No tasks match these filters." when a sprint is chosen, else the Epic text as today; "Show all tasks" removes both from the URL in one change, because two in a row would lose one.
4. **New Tasks** from the List and the toolbar start in the sprint shown, as with the Epic. Planning hides the filter, so its own "Add task" does not take it. A card added on the filtered project Board is created and then put into the sprint through `workItemMutations.moveTaskInSprint`, only when the card is of this project (the test `joinsEpic` uses). If that is refused, for example in a Done column, the card stays, nothing is thrown (the composer would keep its draft and make a second card) and a message says "Card created, but not in Sprint 4." with the server's reason.
5. **Size**: `TrackerProjectPage` (274 lines) and `BoardPageSurface` (270) stay under 300; if one would not, its filter wiring moves to a hook.

Tests: event stream (project event refreshes the board); page tests: Board with a column and unplaced, List, Timeline, a Subtask with its Task, "No sprint", view change and reload, with an Epic filter, ended, deleted, planning off, failed load, nothing matches, reordering off, new Task from the List and from Planning; card creation (in the project, another project, refused).

Out of this chunk: the workspace Tasks filter and its server list (C13b).

### C13a result

- 2026-12-24 C13a DONE d3404fb3. `TrackerProjectPage` 167 passed (8 new), `BoardPageSurface.project` 27 (3 new), `useBoardEventStream` 8 (3 new). Neighbours: `TrackerPlanningGroups` 27, `TrackerSprintsPanel` 21, `TrackerPlanningPanel` 15, `TrackerEndedSprints` 7, `BoardPageSurface.filters` 29, `useBoardPageActions` 19, `BoardPage` 23, `TrackerTimelinePanel` 13. `make check`, `make typecheck` → exit 0. The browser check of both filters follows in C13b.

- 2026-12-24 C13b plan review round 1: APPROVED, 1 WARNING applied: the Sprint group stays while a chosen sprint is dropped, so that focus goes back to the Filters button instead of being lost. Notes applied: an answer is old only when a later one was already applied; the endpoint returns only `id`, `name` and `projectName`.

### C13b reviewed plan

Runs after C13a, which makes `useBoardEventStream` load the board again on `tracker.project.updated`.

1. **Server**: `GET /workspaces/:id/tracker/sprints` answers the running and planned sprints of every live project of the workspace that has sprint planning on: `{ sprints: [{ id, name, state, projectId, projectName }] }`, by project name and id, the running one first, then by number. Members only, like the list per project.
2. **Loading**: a hook `useWorkspaceSprints` in `features/board`, not a shared catalog, which My Work would load for nothing. It loads on the workspace page only (not on a project's own Board), again without a loading state on `tracker.project.*` events (every sprint change sends one) and after a reconnect, ignores an older answer and one of another workspace, and keeps its list when a reload fails.
3. **Filter**: `BoardCardFilters` gets `sprintId: number | null`; ids only, because S7.2 offers running and planned sprints and no "No sprint". The Filters panel shows a "Sprint" group with chips like "Sprint 4 · Launch" when there is any such sprint; without one the panel looks as before (S8.4). It has a removable badge and combines with the other filters on Board, List and Timeline. The sprints reach the panel and the badges as a prop.
4. **Dropped (S7.3)**: `BoardProjectCatalogSync` computes "project gone" and "sprint gone" together and makes one `onChange` for both, so neither undoes the other and the focus rule stays as it is. A sprint is gone only after a successful load that does not list it.
5. **Size**: the filter state and its sync leave `BoardPageSurface` for a hook, so it stays under 300 lines.

Tests: server integration (order, states, planning off, deleted project, other workspace, non-member); filter unit tests; surface tests: chips and labels, badge, combination, each view, no group without sprints and on a project's own Board, dropped on end, on turning planning off, on deleting the project together with its project filter, after a reconnect, not on a failed load, focus.

### C13b result

- 2026-12-24 C13b DONE 66dde6f3. Server `tracker-sprints.integration` 16 passed (1 new). Client `BoardPageSurface.filters` 38 (9 new, three runs), `BoardPageSurface.project` 27, `.drag` 6, `.subtasks` 13, `boardCardFilters` 15 (1 new), `BoardFilterControls` 11, `BoardActiveFilters` 5, `BoardPage` 23, `BoardPage.viewMode` 4, `TrackerProjectPage` 167. `make check`, `make typecheck` → exit 0.
- Browser check on the worktree stack: the project List with `?sprint=58` shows only the three Tasks of Sprint 2; workspace Tasks offers "Sprint 2 · Release 2.0" and shows the same three. At 390 px both pages have no sideways scroll and the filter panel fits.

- 2026-12-24 C14a plan review round 1: BLOCKED with 1 CRITICAL ("No sprint" could be picked before the sprints were loaded, which skipped the question of S3.7b) and 4 WARNINGs. The plan was changed for all of them.
- 2026-12-24 C14a plan review round 2, another reviewer: APPROVED, 2 WARNINGs applied: digits search instead of picking, and the Subtask text also depends on planning being on. Notes applied: a failed reload is caught; after a version conflict the draft counts as seen.

### C14a reviewed plan

1. **Field**: new `TrackerSprintField` in the rail, below Epic, only when the Task's project has sprint planning on; without it the rail stays as it is and no sprint request is sent (S8.2, S8.4). It uses `TrackerPropertyPicker` and `useProjectSprints`, and offers "No sprint" and the running and planned sprints. It offers nothing, "No sprint" included, until the sprints are loaded and the Task's own sprint is among them, because only then it knows whether to ask; opening the picker loads them again. Picking the current value does nothing. Choosing a sprint for a completed or canceled Task sends nothing and says "Reopen this task before adding it to a sprint.", as a drag on Planning does. A Subtask shows its Task's sprint as text ("No sprint" without one, nothing while the name is unknown), and the note then reads "Project, phase, Epic and sprint follow the parent task."
2. **Question (S3.7b)**: taking a completed Task out of the running sprint opens the existing `TrackerTakeOutDialog`. Cancel sends nothing; a canceled Task and a planned sprint do not ask. When a live change answers the question (reopened, moved, sprint ended), the dialog closes with the same message as on Planning.
3. **Write**: `useTrackerDetailEditing` gets `moveToSprint(sprintId, seenCompleted)` in the page's one write queue, through `moveTaskInSprint` in `workItemMutations.ts`, with the Task's version (`writeWithCardVersion`) and `fromSprintId`; the page ends its editing lease after it, as for other properties. When the Task was completed or reopened while the write waited, "No sprint" is refused as on Planning. Only the success step is shared with `changeProperty`. A failure says what Planning says (`moveError`, exported from `useTaskPlanning`), and after any 4xx the Task and the catalogs load again. An unsaved title or description stays.
4. **Live**: ending or deleting a sprint and turning planning off change a Task without an event of its own; they send `tracker.project.*`. The Task page then loads the Task and the project list again, which also reloads the sprints; it does the same after a reconnect. The catalog loading moves out of `useTrackerDetailData` (294 lines) into `useTrackerDetailCatalogs`: the newest answer wins, an answer for another workspace is dropped, and a failed reload keeps the last lists.

Tests in `TrackerDetailPage.test.tsx`: set, change and clear for an unplaced Task and a board card with the exact request; the current value sends nothing; the question: Cancel, confirm, not for a canceled Task or a planned sprint, closed by a live change; nothing to pick while the sprints are pending or failed, and a retry on open; a closed Task cannot join; completed while the write waited; refusal text (409 `sprint_ended`, 404, conflict) and reload with a kept draft; read-only on a Subtask, also after its Task moved and before the name is known; no field and no request with planning off or without a project; planning turned off, a sprint ended and a renamed sprint seen live and after a reconnect; an older catalog answer does not win. Browser check at desktop and phone width.

### C14a result

- 2026-12-24 C14a DONE e219bb17. `TrackerDetailPage` 68 passed (23 new), `TrackerProjectPage` 167, `TrackerPlanningGroups` 27, `TrackerPlanningPanel` 15. `make check`, `make typecheck` → exit 0.
- Browser check on the worktree stack: a Task left Sprint 2 and joined it again, both stored; a completed Task asked first, Cancel changed nothing and gave the focus back to the field. At 390 px there is no sideways scroll and the picker fits.

- 2026-12-24 C14b plan review round 1: APPROVED, 3 WARNINGs applied: the settings text says that ended sprints stay, the first steps follow the saved setting and their test allows sprints, and the "still being built" tests are about sprints only. The note on deleting a sprint of a deleted project was applied too.

### C14b reviewed plan

Behaviour is in place since C2 to C14a; this chunk corrects texts that are now false and closes the test gaps of AC10.

1. **Texts**: the settings dialog says "Estimates are still being built: that setting only saves your team's choice. Turning sprint planning off hides sprints and keeps them." The preset dialog says "Estimates are still being built, so that setting only saves your team's choice. You can change both in Project settings."
2. **First steps**: the presets that turn sprint planning on (Scrum, Hybrid) name Planning for the cycle: "Create your first sprint on Planning and move tasks into it." in place of the step that works around missing sprints. When the person turned sprint planning off in the same dialog, the old step stays, because Planning then has no sprints.
3. **Server tests**: end is refused with `sprints_off` (S1.10); off and on again gives back the planned sprints with the same Tasks in the same order (S8.3); after a project deletion each of its sprints answers 404 to edit, start, end and history (S9.2).
4. **Client tests**: the two dialogs no longer say that sprints are being built; the refusal of S8.1 is shown in the settings dialog and the switch goes back; on one open project page, turning planning off takes sprints, "No sprint" and the filter away while ended sprints stay, and turning it on brings them back with their Tasks (S8.2, S8.3).

### C14b result

- 2026-12-24 C14b DONE 76452f21. Server `tracker-sprint-end.integration` 14 passed (1 new), `tracker-sprint-start.integration` 18 (1 new), `tracker-sprint-membership.integration` 9. Client `TrackerProjectPage` 170 (3 new), `TrackerProjectPresetDialog` 36 (3 new). `make check`, `make typecheck` → exit 0. Settings dialog checked in the browser.
- AC10 evidence by scenario: S1.10 `tracker-sprints` (create, edit, delete), `tracker-sprint-start` (start), `tracker-sprint-end` (end), `tracker-task-sprints` (assign, order, take out); S8.1, S8.1b, S8.3, S9.1 `tracker-sprint-start`; S8.2 `tracker-sprint-history`, `tracker-sprint-reminders`, `TrackerProjectPage`, `TrackerDetailPage`, `BoardPageSurface.filters`; S8.4 the same client suites; S9.2 `tracker-sprint-membership`.

- 2026-12-24 C15 plan review round 1: BLOCKED with 1 CRITICAL that is a real defect: deleting a column removes its Tasks and Planning never hears of it. C15 was SPLIT: C15a fixes that, C15b holds the tests and the walkthrough.
- 2026-12-24 C15a plan review round 1: APPROVED, notes only, all applied. Its first run stopped at a usage limit without a verdict and was continued.
- 2026-12-24 C15b plan review round 1: BLOCKED with 1 CRITICAL (the third sprint would hold no Task when planning comes back) and 4 WARNINGs; the plan was changed for all of them.

### C15a reviewed plan

Found by the plan review of C15. Deleting a column deletes its Tasks through the foreign key, and only `column.deleted` is published, which Planning, the project List and an open Task page ignore.

1. `deleteColumnWithStatusRemap` reads the live cards of the column (id and key) in its transaction, before the delete and under the locks it already holds, and returns one `card.deleted` per card with `cardId` and `payload.key`, in id order, next to the `card.updated` events of the status change.
2. `columns.ts` publishes them after the commit, before `column.deleted`, in its existing loop. No client change: `card.deleted` with a key already takes the Task off Planning and the List, reloads the counts of a Subtask's Task, and leaves an open Task page.
3. Tests first: in `columns-delete-remap.integration.test.ts`, one event per live card, none for a soft-deleted card or a card of another column, `column.deleted` last, and the rows are already gone for another connection when the event is sent; none after a refusal (409, 404). The client side of `card.deleted` is covered by C15b.

### C15a result

- 2026-12-24 C15a DONE 13117601. The new test failed first with `column.deleted` as the only event. After the fix: `columns-delete-remap` 3 passed (1 new), `columns-is-done-remap` 13, `columns.activity-atomicity` 6, `tracker-subtask-writes` 13, `tracker-sprint-log` 27. `make check`, `make typecheck` → exit 0.

- 2026-12-24 C15b plan review round 2: APPROVED with 5 WARNINGs and 3 NOTEs, all applied. The rate limit needed no reset: four runs stayed inside it.

### C15b reviewed plan

Runs after C15a, which makes a column deletion publish `card.deleted` for each card it deletes. No product change is planned here. A bug that a test finds is fixed in a chunk of its own.

1. **Server test** `tracker-sprint-live.integration.test.ts` (BASE 2700): the mocked `publishEvent` records each event together with the rows read through another connection at that moment; the assertions run after the response. For each write it expects an event that Planning acts on, with the key or id that this path really sends, and that the rows read then already had the final value, which proves that the event follows the commit. Writes: sprint create, edit, delete, start, end; Task create in a sprint, assign, order, take out, complete (Board move and status change), cancel, reopen, rename, move out of the project, delete, delete with its column, for a Board card; assign, order, take out, complete, cancel, reopen, rename, move out and delete for an unplaced Task; also finishing in My Work and through a column that becomes the done column.
2. **Client test** in `TrackerProjectPage.test.tsx`, on Planning, with `card.*` sent through the card registry and `tracker.*` through the tracker registry (each keeps all its subscribers), in the shapes the server sends, so `tracker.updated` and `tracker.deleted` with only `trackerItemId`: after each event Planning shows the new state. `tracker.project.updated` for a created, edited, started, ended and deleted sprint; `card.created` for a new Task; `card.updated`, `card.moved` and `tracker.updated` for assign, order, take out, complete, cancel, reopen, rename and moving out of the project; `card.deleted` and `tracker.deleted`.
3. **Walkthrough** `scripts/e2e/serial/sprints.e2e.mjs`, with two browser sessions of the demo account: one sign-in, the second context gets its `storageState`, which holds the session and CSRF cookies. The second session has Planning open, waits for its event stream, and is not reloaded or navigated until the end. The first acts in the UI:
   - plan three sprints (from today for a week); order one Task; create, rename and delete a fourth sprint; put Tasks into the first two through the menu; start the first;
   - add a Task to it and take one out; rename an open Task and delete another on Planning's sprint, both by API because the change itself is not under test here; finish two; end it, with its open Tasks to the second sprint; read its history;
   - start the second, finish one Task, end it early with its open Tasks to the third; read its history;
   - rename one finished Task of each sprint and delete the other one of the first; reload and read both histories, which must equal the earlier ones;
   - on List, see the sprint filter; turn sprint planning off: no planned sprint and no "No sprint" on Planning, no filter on List, histories there; turn it on: the third sprint is back with its Tasks.
   The second session must show each change that Planning displays: every sprint change, joining, leaving, renaming, deleting, finishing, carry-over, off and on. A second project that never had sprint planning shows no sprint and no "No sprint" on Planning, no sprint filter on List, Timeline and Board, and no Sprint field on its Task's page.
4. **Clean-up**, also after a failure: end a running sprint, delete every work item of both projects as `GET /work-items` lists them, a Board card through `/cards/:id`, then delete the projects. The test runs three times on the worktree stack; the other serial tests run once too.

### C15b result

- 2026-12-24 C15b DONE 893710e4. `tracker-sprint-live.integration.test.ts`: 9 passed. `TrackerProjectPage` client test: 179 passed (9 new). Walkthrough `sprints.e2e.mjs`: three runs passed, 8 steps each; all serial tests together: 24 passed, 0 failed, and no project or Task left behind. No product code changed. `make check`, `make typecheck` → exit 0.
- The sign-in first failed because `card-response.integration.test.ts` had renamed user 1, the demo account, in this worktree's own database. The name was restored there; the code was not at fault.

- 2026-12-24 C16 plan review round 1: APPROVED, notes only.

### C16 reviewed plan

Found by `make test-gate` at close-out: `client/src/api.test.ts` lists every method of `api` and lacks the ones #409 added. The test is a guard against losing a method by accident; the new ones are intended.

1. Add exactly the missing method names to the sorted list in `client/src/api.test.ts`, each checked to have a caller in the client. No product code changes.
2. Run that test, then the full gate again.

### C16 result

- 2026-12-24 C16 DONE b3739a90. The gate had failed on this test alone (server 1930 passed; client 1 failed, 3539 passed). Now `api.test.ts`: 67 passed.

- 2026-12-24 Close-out round 1. `make test-gate` at 825c9e11: exit 0, server 1930 passed, client 3540 passed. `make test-integration` on the own database: 3003 passed, 4 failed; three of the four pass alone twice (loopback port clash, #321), and `work-items.merged` passes with `TZ=UTC`.
- 2026-12-24 AC audit round 1: FAIL. AC2, AC4 and AC8 NOT_MET because tests were missing; the auditor found the behaviour right. The other ten were MET, with no closing keyword in the commits.
- 2026-12-24 C17 plan review round 1: APPROVED with 3 WARNINGs and 4 NOTEs, all applied, the two optional ones too.

### C17 reviewed plan

The first audit found the behaviour right but these parts of the "Check:" clauses unproved. Only tests change; a test that finds a defect leads to a chunk of its own.

1. AC2, `tracker-task-sprints.integration.test.ts`: the Subtask, Epic, no-project and other-project refusals of the sprint endpoint run as the plain member; the create path refuses a sprint on a Subtask and on an Epic for that member too, wherever a request can name one.
2. AC4, `tracker-sprint-log.integration.test.ts`: finishing, reopening and canceling record the member as actor and a time between the start and the end of the request; so does reopening a finished Task by creating or reopening a Subtask.
3. AC8, client: in `NotificationBellPopover.test.tsx` a `sprint_reminder` opens the project's Planning, like `sprint_changed`.
4. AC8, server: a test that the notification scheduler's tick calls the sprint reminders, and fails without that call.

### C17 result

- 2026-12-24 C17 DONE 4375c405. `tracker-task-sprints` 17 passed, `tracker-item-create-sprint` 9, `tracker-sprint-log` 28 (1 new), `scheduler-tick` 1 (new; it fails without the call), `NotificationBellPopover` 34 (1 new). No product code changed. `make check`, `make typecheck` → exit 0.

- 2026-12-24 Close-out round 2. `make test-gate` at b998eadd: exit 0, server 1931 passed, client 3541 passed.
- 2026-12-24 AC audit round 2: FAIL. AC9 NOT_MET, a real defect: after a Task's move its Subtasks stayed under the old sprint in List and Timeline. AC10 NOT_MET: no test refused a pure reorder while planning is off; the behaviour was right. The other eleven were MET.
- 2026-12-24 C18 plan review round 1: BLOCKED with 1 CRITICAL (the workspace Board's List has the same fault). Round 2: APPROVED with 1 WARNING (a Subtask is in another phase bucket than its Task) and 4 NOTEs, all applied.
- 2026-12-24 The same staleness for a Task's Epic and project predates the branch; the reviewer agreed that it needs a fix, so it was filed as #525.

### C18 reviewed plan

The second audit found that a project's List and Timeline test each Subtask's own `sprintId`. A move on Planning, and the live event of someone else's move, update only the Task's row, so its Subtasks stay under the old sprint until a reload. The workspace Board's List (`UnifiedBoardList`) has the same fault.

1. One pure helper in `features/tracker`, exported through `index.ts`: `followTaskSprints(items)` gives each Subtask the `sprintId` of its Task, found by `parent.id` among the items; a Subtask whose Task is not there keeps its own, and an item that does not change stays the same object. Unit test with those cases.
2. `useProjectSprintFilter.ts` and `UnifiedBoardList.tsx` filter the items it returns, so no way of changing the Task's row can leave its Subtasks behind. Everything else on the project page (By Epic, Timeline, Unplaced) derives from that filter; Board cards are loaded again by the server's events; Planning leaves Subtasks out.
3. Failing tests first. `TrackerProjectPage.test.tsx`: a Task with a Subtask in Sprint 1; (a) moved to Sprint 2 through the menu on Planning, List and Timeline filtered by Sprint 2 show both, by Sprint 1 neither; (b) with List filtered, a keyed `card.updated` for the Task alone takes both away. `BoardPageSurface.filters.test.tsx`: the same as (b) in the workspace List.
4. AC10, `tracker-task-sprints.integration.test.ts`: while planning is off, a pure reorder (the current sprint, with `beforeKey` of another Task in it) is refused with `sprints_off` too.

The same staleness for a Task's Epic and project predates the branch and gets its own issue.

### C18 result

- 2026-12-24 C18 DONE c60dc9c7. The three new client tests failed first, each with the Subtask left behind. After the fix: `TrackerProjectPage` 181 passed, `BoardPageSurface.filters` 39, `UnifiedBoardList` 15, `followTaskSprints` 2, `tracker-task-sprints` 17. `make check`, `make typecheck` → exit 0.

- 2026-12-24 Close-out round 3 at d69b9120: `make test-gate` exit 0 (server 1931, client 3546 passed); `make test-integration` 3006 passed, 3 failed that pass alone (#321); serial browser tests 24 passed.
- 2026-12-24 AC audit round 3: PASS, 13 of 13 MET, no closing keyword in the commits.
- 2026-12-24 Proactive bug hunt: no Critical, High or Medium finding. One Low, proven by calling `describeEvent`: the activity feed says "changed a card" for sprint events, as for projects, phases and Epics; filed as #526. Not proven, and so not filed: a `notification.updated` sent during a reconnect is lost until the next load; a New task dialog keeps a sprint that ends while it is open, and the server then refuses the save; when the ended sprints fail to load while planning is off, nothing says so.
- 2026-12-24 C19 plan review round 1: APPROVED with 1 WARNING (repeats alone prove little, so the race is forced once) and 3 NOTEs.

### C19 reviewed plan

`TrackerProjectPage.test.tsx`, "goes with sprint planning, and comes back with its sprints (S8.2, S8.3)", failed 2 of 14 runs at line 2800. When planning goes off, `useProjectRows` drops the rows of the old scope and loads the ended sprints; until that answer the page shows no ended sprint, as designed (rows of another scope are never shown). The test expects the ended sprint at once.

1. The test waits for the ended sprint's button (`findByRole`) after planning goes off. No product change.
2. Run the file 15 times.

### C19 result

- 2026-12-24 C19 DONE efeae524. With the answer held back for 40 ms the old test fails each time and the new one passes; the delay was only for this check. `make check` → exit 0.

## Amendments

None.

### Close-out round 4

- 2026-12-24 On 56d78dd7 (last code commit efeae524): `make test-gate` exit 0 (server 1931, client 3546 passed); serial browser tests 24 passed. The integration suite was not run again, because no server file changed after c60dc9c7.
- 2026-12-24 AC audit round 4, by a new reviewer: PASS, 13 of 13 MET, no closing keyword in the commits.
- 2026-12-24 Not filed: deleting a column does not mark its cards' notifications as `source_deleted`, as deleting one card does. It predates the branch. A reviewer found the effect cosmetic: the "no longer available" line is missing, and no link is dead.
