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
| AC1 | Plan sprints: S1.1 to S1.9. Check: server integration tests for every rule and refusal, including 403 for create, edit, delete, start and end by a non-manager; client tests for the forms and that a non-manager sees none of those five actions. | FAILING | — |
| AC2 | Plan Tasks: S2.1 to S2.9. Every drag on Planning has an equal menu action for keyboard and touch. Check: server integration tests, as a member who is not a manager, for every rule and refusal (S2.5, S2.6, Subtask and Epic 400; stale version 409; a missing or full Backlog column creates nothing), comparing status, column, Board position and List position before and after each change; client tests for drag, the menu action, adding a Task, and which groups and Tasks show. | FAILING | — |
| AC3 | Start and run: S3.1 to S3.6. Check: server integration tests, S3.3 with two concurrent requests; client test for starting and the overdue mark. | FAILING | — |
| AC4 | Change a running sprint: S3.7, S3.7b, S3.8, S3.9. Check: server integration tests: adding and taking out by a member who is not a manager records actor, time and direction, also for a Task created in the running sprint; taking out a completed Task with a stale version gets 409; completing, reopening and canceling record their time and the Task stays; one test per write path (Board PATCH, move and delete; Tracker PATCH and delete; My Work; column change and column deletion; GitHub; project deletion for planned sprints; reopening a completed Task by creating or reopening a Subtask under it); deleting a workspace that has a running sprint with Tasks succeeds; every departure path (Board PATCH and delete, Tracker PATCH and delete, column deletion, project deletion) clears the sprint of a Task in a planned sprint, and each path a member can trigger on a running sprint records that member as actor. Client tests on Planning: taking out a completed Task asks, canceling the question changes nothing, and a canceled Task does not ask. | FAILING | — |
| AC5 | End: S4.1 to S4.9. Starting an ended sprint is refused with 409 and changes nothing. Check: server integration tests; S4.3 with a forced failure after the new sprint is created that leaves no change; S4.7 with repeated concurrent completes, adds and moves, asserting after each run no 500, no open Task left in the ended sprint, and a history that matches what each response reported; client test for the summary and choices. | FAILING | — |
| AC6 | History: S5.1, S5.2. Check: server integration test that reads the history, applies every change S5.2 names and reads the same again; client test. | FAILING | — |
| AC7 | Notify managers: S6.1 to S6.5. Check: server integration tests, S6.2 also with concurrent changes, S6.5 with one test per departure path (Board PATCH and delete, Tracker PATCH and delete, column deletion), each also showing that the actor is not notified; client test for the text and the link. | FAILING | — |
| AC8 | Reminders: S6.6. Check: server integration tests with a workspace time zone other than UTC: start-day and end-day reminders, none for a sprint already started on its start day, recipients per S6.4, and one reminder when two runs happen at once; client test that a reminder opens the project's Planning. | FAILING | — |
| AC9 | Filter by sprint: S7.1 to S7.3. Check: client tests for the project and workspace views. | FAILING | — |
| AC10 | Turn off and on, and project deletion: S1.10, S8.1 to S8.4 with S8.1b, S9.1, S9.2. Check: server integration tests, S1.10 with one refusal each for create, edit, delete, start, end, assign, order and take out, S8.1b with concurrent requests; client tests, also that the settings and preset dialogs no longer say sprints are still being built. | FAILING | — |
| AC11 | Task page: a Task of a project with sprint planning on has a Sprint field that shows its sprint and changes it under the same rules as Planning, including the question before taking out a completed Task. A Subtask shows its Task's sprint read-only. Check: client tests for changing, the question and the read-only Subtask. | FAILING | — |
| AC12 | Live updates: S10.1 for every change to a sprint (create, edit, delete, start, end) and to the Tasks Planning shows (create in a sprint, assign, order, take out, complete, cancel, reopen, rename, move out of the project, delete). Check: server integration tests that each sprint endpoint and Task-in-sprint write publishes its event after commit; client test that Planning reloads on each; two browser sessions in the walkthrough. | FAILING | — |
| AC13 | Walkthrough in the browser on an own-database stack: plan two sprints, start one, change its scope, finish a Task, end it with carry-over, read the history, end the second early, edit and delete finished Tasks and check that both histories are unchanged, then turn sprint planning off and on; a second browser session sees the changes without a reload; a project without sprint planning looks unchanged. Check: `scripts/e2e/serial/sprints.e2e.mjs`, run by `npm run test:e2e:serial`. | FAILING | — |

Assumed defaults, from the spec's Assumptions: Owners and Admins are notified when a project has no manager; workspace Tasks filters by running and planned sprints; a sprint may start without Tasks; reminders go out in the first hour of the workspace's day.

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | Server: sprint rows; list, create, edit and delete planned sprints with permissions and activity | — | AC1, AC10, AC12 | DONE | 65e0cd2f |
| C2 | Client: Planning lists planned sprints; managers create, edit and delete them | — | AC1, AC12 | IN_PROGRESS | — |
| C3 | Server: a Task's sprint and order, one endpoint for both, Subtasks report their Task's sprint, leaving a project or deletion clears it, deleting a sprint releases its Tasks (S1.6); agent-board cards are refused | — | AC2, AC4, AC10, AC12 | TODO | — |
| C4 | Server: create a Task in a sprint | — | AC2, AC4, AC10, AC12 | TODO | — |
| C5 | Client: "No sprint", ordering and assigning by drag and by menu, adding a Task in a sprint | AC2 | AC12 | TODO | — |
| C6a | Server: start a sprint, one running per project, rules for a running sprint, refusals for turning off and deleting the project | — | AC1, AC3, AC10, AC12 | TODO | — |
| C6b | Server: the append-only sprint log and its triggers, with the actor and a test per write path, also for a Task created in a running sprint; start writes the original scope with key and title | — | AC4 | TODO | — |
| C7 | Server: end a sprint with carry-over, safe against concurrent changes | — | AC1, AC5, AC10, AC12 | TODO | — |
| C8 | Server: history of ended sprints | — | AC6, AC10 | TODO | — |
| C9 | Client: start, overdue, the question before taking out a completed Task | AC3, AC4 | AC1, AC12 | TODO | — |
| C10a | Client: End sprint with summary and choices | AC1, AC5 | AC12 | TODO | — |
| C10b | Client: history of ended sprints | AC6 | AC12 | TODO | — |
| C11 | Notifications to managers, server and inbox | AC7 | — | TODO | — |
| C12 | Reminders on the planned start and end day | AC8 | AC10 | TODO | — |
| C13 | Sprint filter in the project and workspace views, with the server list of running and planned sprints it needs | AC9 | AC10 | TODO | — |
| C14a | Client: Sprint field on the Task page | AC11 | AC10 | TODO | — |
| C14b | Client: everything hidden when off, history kept; settings and preset texts | AC10 | — | TODO | — |
| C15 | Browser walkthrough | AC12, AC13 | — | TODO | — |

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

## Amendments

None.
