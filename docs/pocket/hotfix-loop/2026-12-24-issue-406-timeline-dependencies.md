# Hotfix Loop — #406: Add task dependencies and connectors to the project timeline

- Issue: https://github.com/rfxlamia/camel/issues/406 (Parent #238)
- ADR: [Project planning in Camel](../adr/2026-12-project-planning.md)
- Branch: feat/406-timeline-dependencies
- Baseline SHA: 9d7450d2
- Education: implement-by-agent (AGENTS.md has no `## Pocket Education` section; guard skipped)
- Sync: off (AGENTS.md default)
- Pacing: batch (AGENTS.md standing authorization)

## Acceptance Criteria (frozen 2026-12-24)

| AC | Statement | Status | Evidence |
|----|-----------|--------|----------|
| AC1 | (issue 1: "Create and remove finish-to-start dependencies") From a task's detail page, a workspace member can add another task of the same project under "Blocked by" (it must finish first) or "Blocks" (it starts after), and can remove either link, by keyboard, pointer and touch. Board cards and unplaced tasks can be linked, to each other too. A task can have several links in both directions. A saved link or removal is still there after a fresh load, and each change writes one activity event. Adding a link that already exists changes nothing and writes no activity event; removing a link that is not there is a 404 with no event. Check: server integration test, client component test. | FAILING | — |
| AC2 | (issue 2: "Render timeline connectors") On the project timeline, every link whose two tasks both have a bar in the visible window is drawn as a curved connector from the end of the predecessor's bar to the start of the successor's bar. No connector is drawn when either task has no bar in the window. Connectors do not block clicking, dragging or resizing bars. Adding or removing a link, also by another member, updates the connectors on an open timeline without a manual page reload. Check: `TrackerTimeline.test.tsx`, and a bar click and drag with connectors present in the browser e2e. | FAILING | — |
| AC3 | (issue 3: "Reject self-links, cycles and cross-project references") The API refuses, with a 4xx and no stored change: a link from a task to itself; a link that would close a cycle of any length, including when two such links are added at the same time; and a link where either task is missing, deleted, in no project, in another project or in another workspace. A linked task cannot be moved to another project, or out of its project, while the link exists, so an accepted link never becomes cross-project. This holds for every write that changes a task's project, from both `PATCH /cards` and `PATCH /work-items`. The exception is deleting the project: it succeeds and removes that project's links in the same transaction. A link to a deleted task blocks neither a move nor a new link. Every surface that adds a link or changes a task's project shows the server's reason; a refused move keeps the old project and is not reported as someone else's edit. Check: integration tests on the worktree's own database, including two opposing links added concurrently and a link added while one of its tasks moves or its project is deleted, and client tests for the detail, list and board paths. | FAILING | — |
| AC4 | (issue 4: "Show schedule conflicts without silently moving dates") When a successor starts on or before the day its predecessor ends, the timeline marks the connector and the successor as a conflict, in text for assistive technology and not by colour alone, and the detail pages of both tasks name the other task as a conflict. Creating a link or changing a date never changes the dates of any other task. The mark goes away when the dates no longer conflict or the link is removed. Start and end are the first and last day of the task's bar as `itemDates` computes it (a board card runs from its start date to its due date; with one date, that day is both). The successor's mark and the detail page warning appear even when the other task is outside the visible window and no connector is drawn; a successor without a bar in the window is marked in its sidebar row. A link where either task is completed or canceled is not marked. Check: client unit tests of the date boundaries (same day, next day, one date, undated, completed) and component tests. | FAILING | — |
| AC5 | (issue Verification: "Link A to B to C, reject C to A and move a date into conflict") In the browser against a running stack: A→B and B→C are created, C→A is refused with a visible reason, the timeline shows two connectors, and after A's end date is moved to B's start day or later the conflict is shown while B and C keep their dates. Check: `scripts/e2e/timeline-dependencies.e2e.mjs`. | FAILING | — |

Assumed defaults:

- `assumed` Dates are whole inclusive days, so a successor may start the day after its predecessor ends. Starting the same day is a conflict.
- `assumed` A task with one date counts as a one-day span, as its bar already does. A link with an undated task has no conflict.
- `assumed` A conflict is not shown when either task is completed or canceled: nothing is left to reschedule.
- `assumed` Any workspace member who can edit tasks can edit links.
- `assumed` Deleting a task hides its links: a link with a deleted task is not listed or drawn, does not count toward cycles or conflicts, and never blocks a move. Nothing else changes.
- `assumed` Refusing to move a linked task is stricter than today and than the ADR's preview; it follows from "reject cross-project references". The user removes the link first, then moves. To be stated in the PR body.

## Deferred ADR rules (not in the issue's criteria)

The ADR's #406 row goes further than the issue's four criteria. Left out to keep the PR reviewable, and reported to the owner:

- Creating a link by dragging a connector on the timeline.
- Flagging unfinished blockers on Board, List and My Work, and recorded confirmation of early starts.
- Previewing and applying a reschedule of conflicting successors.
- Connectors on the workspace Board's own Timeline view (the issue names the project timeline).
- Previewing and removing links as part of a project transfer. This PR refuses the move instead.

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | Server: dependencies table and API to list, add and remove links in a project; refuses self-links, cycles and tasks outside the project | — | AC1, AC3 | DONE | 70e505ea |
| C2 | Server and client: a linked task cannot change project, the reason is shown; deleting a project drops its links | — | AC3 | IN_PROGRESS | — |
| C3 | Client: "Blocked by" and "Blocks" in the task detail, add and remove, server reasons shown | AC1, AC3 | — | TODO | — |
| C4 | Client: connectors on the project timeline, with a browser e2e of bar click and drag under connectors | AC2 | — | TODO | — |
| C5 | Client: schedule conflicts on the timeline and in the task detail | AC4 | — | TODO | — |
| C6 | Extend the e2e with the issue's verification walkthrough | AC5 | — | TODO | — |

C1 touches more than 4 source files (schema, types, queries, route, mount, activity type). They form one thin API slice, so it stays one chunk.

## Log

- 2026-12-24 AC review round 1: RETURNED (1 CRITICAL: links to deleted tasks undefined; 8 WARNING). All applied above.
- 2026-12-24 AC review round 2 (fresh reviewer): APPROVED. advisor approval: the four issue criteria and the walkthrough are covered without softening, one completing chunk each, no owner decision needed. Its 6 warnings (exact date definition, both detail pages, every project-change surface, more race cases, e2e order, live updates) were applied before the freeze. No advisor tool exists in this session, so independent reviewers on `sonnet` stand in.

- 2026-12-24 C1 plan review round 1: BLOCKED (1 CRITICAL: the POST could hold one card while waiting for another and deadlock with reorder, card move and column remap). Plan revised.
- 2026-12-24 C1 plan review round 2 (fresh reviewer): APPROVED (0 CRITICAL). Warnings applied: the race test waits for an observed retry; one publish per successful change is asserted; the int4 bound also covers `:projectId`; the graph function lives in `modules/tracker/`. The `db-migration` skill named in AGENTS.md is not installed, so the schema follows the idempotent pattern in `schema.sql`. Plan verbatim:

  1. Tests first. New `server/src/modules/tracker/tracker-dependencies.integration.test.ts` (RUN_INTEGRATION-gated, through `routes.ts`, collab fixture with an unused base): POST links two tasks (board card + unplaced, both directions), GET lists them, DELETE removes; several links per task; repeat POST is 200, writes no event and publishes nothing; one event per change on the successor's card; self-link 400; cycles of length 2 and 3 are 409 `dependency_cycle` and store nothing; a diamond is allowed; missing, soft-deleted, project-less, other-project and other-workspace tasks 400; other workspace's or deleted project 404; malformed body, malformed and out-of-range ids 400; DELETE of a missing link, or of a link whose task is deleted, 404 without an event; a link through a soft-deleted task is not listed and does not make a cycle; `cards` rows (dates, version) are identical before and after. Races: a second connection holds the project row FOR UPDATE, two opposing POSTs start, the test polls `pg_stat_activity` until both wait on a lock, then releases: exactly one 201 and one 409. A second connection holds the higher-id card FOR UPDATE, the POST starts, and that connection then locks the lower-id card FOR UPDATE and the workspace FOR KEY SHARE (what reorder and card move do): both succeed at once, and after commit the POST answers 201. Held longer than the retry budget: 409 `tasks_busy`, nothing stored. `tracker-migration.test.ts`: the table is declared after `cards` and `tracker_projects`.
  2. Schema (additive, after the milestones block in `schema.sql`, before the guarded legacy drop): `CREATE TABLE IF NOT EXISTS tracker_dependencies (predecessor_id INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE, successor_id INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE, project_id INTEGER NOT NULL REFERENCES tracker_projects(id) ON DELETE CASCADE, created_by INTEGER REFERENCES users(id) ON DELETE SET NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (predecessor_id, successor_id), CONSTRAINT tracker_dependencies_not_self CHECK (predecessor_id <> successor_id))`, then `CREATE INDEX IF NOT EXISTS` on successor_id and on project_id. Types in `types-tracker.ts`. New `recordActivity` event types `tracker_dependency_added` / `tracker_dependency_removed` in `lib/helpers.ts`.
  3. New `tracker-dependencies.ts` with `trackerDependenciesRouter`, exported from the module index and mounted in `routes.ts` like milestones: `GET /tracker/projects/:projectId/dependencies` → `{ dependencies: [{ predecessorId, successorId }] }`; `POST` same path, zod body `{ predecessorId, successorId }` → 201 (200 when it already exists); `DELETE /tracker/projects/:projectId/dependencies/:predecessorId/:successorId` → 204, 404 unless the link is live by the same predicate as GET. Live means both cards not deleted and both in the project. Body and path ids are positive integers up to 2147483647. Any workspace member, as for milestones. The live-project query reuses `liveProject`, exported from `tracker-milestones.ts`, with an optional lock. Errors: 400 "A task can't depend on itself." and 400 "Both tasks must be in this project." through `sendValidationError`; 409 `{ error: "This link would create a loop: the second task already leads to the first.", code: "dependency_cycle" }`; 409 `{ error: "One of these tasks is being changed. Try again.", code: "tasks_busy" }`; 404 "project not found" / "dependency not found".
  4. POST in one transaction: `shareWorkspaceLock` (KEY SHARE; excludes project delete, which takes it FOR UPDATE), the live project row FOR NO KEY UPDATE (serialises link writes per project, compatible with foreign-key KEY SHARE), then both cards in one query FOR SHARE NOWAIT. FOR SHARE blocks a concurrent project move until commit; NOWAIT means the POST never waits while holding a card lock, because reorder, card move and column remap lock many cards. On 55P03 the whole transaction rolls back and is retried up to 20 times, 50 ms apart, then `tasks_busy`. Next: an existing link is a no-op; a cycle check walks the project's live links in memory from the successor (pure `wouldCreateCycle(links, predecessorId, successorId)` in `core/dependency-graph.ts` with unit and fast-check property tests); insert; `recordActivity` with cardId = successor and payload `{ projectId, predecessorId, successorId, cardTitle, predecessorTitle }`. DELETE takes the same workspace and project locks, no card locks, and reads both titles for the same payload. After commit publish `tracker.project.updated` when something changed.
  5. Verify: `make db-migrate` twice on the worktree's own database, focused integration, unit and migration tests, server typecheck, `make check`.

- 2026-12-24 C1 DONE 70e505ea. `make db-migrate` twice on the worktree's own database: exit 0 both times. `tracker-dependencies.integration.test.ts` 14 passed, `tracker-dependency-graph.test.ts` 6 passed, its property test 1 passed, `tracker-migration.test.ts` 13 passed; server typecheck and `make check` exit 0. The tests were first run after the code, so each guard was proven by removing it: without NOWAIT 2 tests fail, without the project lock 2 fail, without the cycle check 2 fail; restored, 14 pass.

## Amendments
