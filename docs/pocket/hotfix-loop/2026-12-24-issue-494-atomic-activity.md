# Hotfix Loop — #494: Activity rows are written outside the mutation's transaction

- Issue: https://github.com/rfxlamia/camel/issues/494
- Branch: fix/494-atomic-activity
- Baseline SHA: 874e5ac3 (fast-forwarded from b886dc73 before the first commit; nothing under `server/` changed)
- Education: implement-by-agent (AGENTS.md has no `## Pocket Education` section; guard skipped)
- Sync: off (AGENTS.md default)
- Pacing: batch (AGENTS.md standing authorization)

## Acceptance Criteria (frozen 2026-12-24)

| AC | Statement | Status | Evidence |
|----|-----------|--------|----------|
| AC1 | Given the `card_events` insert fails, when `POST /columns` or `PATCH /columns/:id` (without `isDone`/`statusRole`) runs, then the response is 500, no column is created or changed, and no realtime event is published. Verify: integration tests on an isolated database. | PASS | `RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/board/columns.activity-atomicity.integration.test.ts`: 4 failed before, 6 passed @ 5358fbdd |
| AC2 | Given the `card_events` insert fails, when `PATCH /tracker/projects/:id` or `PATCH /tracker/phases/:id` runs, then the response is 500, the project name/icon/version or phase name/dates/version is unchanged, and no realtime event is published. Verify: integration tests on an isolated database. | PASS | `RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-activity-atomicity.integration.test.ts`: 4 failed before, 8 passed @ e2c13aaa |
| AC3 | Given the `card_events` insert fails, when `POST /focus-session` (focus or switch), `PATCH /focus-session`, or `GET /focus-session` auto-finishing a missing task runs, then the response is 500, every session row is unchanged (a failed switch leaves the old session active and creates none), and no realtime event is published. Verify: integration tests on an isolated database. | PASS | `RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/focus/focus-session.activity-atomicity.integration.test.ts`: 7 (C3a) and 12 (C3b) failed before, 23 passed @ 737426c0 |
| AC4 | `recordActivity` and every function that forwards an executor to it accept only `Transaction<DB>`, and the transaction runners that supply that executor yield only `Transaction<DB>` to their callbacks. Passing `db` fails `make typecheck`, and production code casts no executor to get around it. Verify: typecheck passes on HEAD, and fails when one direct caller and one forwarder or runner in production files are temporarily changed to pass `db`. | PASS | `make typecheck` exit 0 @ 29d89ac2; with `db` passed in `columns.ts` (direct) TS2345 at 56,24, in `tracker-item-reorder-write.ts` (forwarder) TS2345 at 147,34; the diff adds no cast |
| AC5 | On the success path, the status codes, response bodies, activity event types and payloads, and realtime events of these routes are unchanged, including 404/409 and the focus conflict path. A failed activity write after a Linear ticket was created still reports submit success. Verify: existing tests plus the new ones. | PASS | `make test-gate`: server 1911 passed, client 2950 passed; `submit.test.ts` 9 passed, incl. a rejected `recordActivity` @ 29d89ac2 |

Limit: the type rejects `db`, but cannot detect a transaction that wraps only the audit insert. The rollback tests cover that.

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | Column create and cosmetic patch write their activity in the same transaction | AC1 | AC5 | DONE | 5358fbdd |
| C2 | Tracker project and phase PATCH write their activity in the same transaction | AC2 | AC5 | DONE | e2c13aaa |
| C3a | Focus transaction seam, used by POST focus and switch | — | AC3, AC5 | DONE | bca352f3 |
| C3b | Focus PATCH and GET auto-finish use the seam | AC3 | AC5 | DONE | 737426c0 |
| C4a | The `my-work-mark-done.ts` runner always yields a transaction | — | AC4 | DONE | 17c812da |
| C4b | Type the forwarders of `recordActivity` as `Transaction<DB>` | — | AC4 | DONE | 097fa37a |
| C4c | Narrow `recordActivity`, add the type guard, adapt ticket submit | AC4, AC5 | — | DONE | 29d89ac2 |

## Log

- 2026-12-24 Finding confirmed by an independent reviewer (no advisor available): AGREE, label `bug`, no missed callers. Issue #494 filed.
- 2026-12-24 AC review round 1: RETURNED (500 response and exact routes named, runner added to AC4, C3 and C4 split). Round 2, fresh reviewer: APPROVED; its wording suggestions for AC2, AC3 and AC4 are applied.
- advisor approval: independent reviewer approved the list on 2026-12-24, no product decision needed.
- 2026-12-24 C1 plan review round 1: BLOCKED (1 CRITICAL: a cosmetic PATCH transaction locks the column, then the workspace through the `card_events` foreign key, while the status remap locks them in the opposite order).
- 2026-12-24 C1 plan review round 2, fresh reviewer: APPROVED (0 CRITICAL; 3 warnings applied: the lock-order test is proven red without the helper, it uses `pg_blocking_pids` and a short `lock_timeout`, and two more integration files are run). Reviewed plan:
  - Test first: `columns.activity-atomicity.integration.test.ts` with workspace 4941 and per-test cleanup of `card_events` and `columns`. For POST and a cosmetic PATCH, `recordActivity` runs and then throws: 500, columns unchanged, no activity row, no event.
  - Same file: the success path of both routes, 404 for an unknown column, and a lock-order test against a second client that holds the workspace FOR UPDATE.
  - `workspace-mutation-lock.ts`: a helper that takes the workspace row FOR KEY SHARE, typed `Transaction<DB>`. Not FOR UPDATE, because `cards-move.ts` locks the column before it reaches the workspace.
  - `columns.ts`: POST and the cosmetic PATCH each run in one transaction and publish after commit. Only PATCH needs the helper.
  - Verify: the new file, the other column integration files, `routes.integration.test.ts`, `board-validation.test.ts`, `make check`, `make typecheck`.
- 2026-12-24 C1 DONE 5358fbdd. Verify: new file 6 passed; the lock-order test failed with "canceling statement due to lock timeout" on the transaction without `shareWorkspaceLock`. Passed: columns.patch 5, columns.batch 8, columns-role-patch 9, columns-is-done-remap 13, columns-delete-remap 2, column-role-status 2, board-validation 50, routes.integration 22. `make check` and `make typecheck` exit 0.
- 2026-12-24 C2 plan review round 1: APPROVED (0 CRITICAL; applied: the lock-order holder always bumps the version and expects 409). Its one warning, an assertion on `mockUpdateTable` that would pass vacuously, does not arise: the transaction mock forwards to that same mock. Reviewed plan:
  - Test first: `tracker-activity-atomicity.integration.test.ts` with workspace 4942, for the project and phase PATCH: rollback, success, 404, 409 and lock order.
  - `tracker-projects.ts` and `tracker-phases.ts` PATCH: `shareWorkspaceLock`, the versioned update and the activity in one transaction. The 404/409 lookup, publish and response loads stay after it.
  - Unit tests: move the PATCH mocks to the transaction, setup only.
- 2026-12-24 C2 DONE e2c13aaa. Verify: new file 8 passed; both lock-order tests failed with "canceling statement due to lock timeout" without `shareWorkspaceLock`. Passed: tracker-projects 27, tracker-phases 15, project-icon 5, project-settings 34, structure.merged 4, phase-concurrency 4, project-concurrency 3, columns atomicity 6. `make check` and `make typecheck` exit 0. No existing assertion changed. Beyond the plan, test code only: the two helpers C1 and C2 share moved to `server/src/lib/activity-atomicity.test-support.ts`.
- 2026-12-24 Found outside scope: outside UTC, phase dates in API responses are one day early (`formatDate` in `tracker-phase-serialize.ts` converts a local-midnight `DATE` to UTC). Second opinion requested.
- 2026-12-24 C3a plan review round 1: APPROVED (0 CRITICAL; 3 warnings applied: `transact` is a required dependency, all three success paths and the stale switch are pinned, the member-removal focus test is run). Reviewed plan:
  - Test first: `focus-session.activity-atomicity.integration.test.ts` with workspace and user 4943, real router, mocked `publishEvent`: rollback for focus, switch without and with an active session, success, concurrent-insert conflict, stale switch, lock order.
  - `focus-session-support.ts`: a `FocusTransaction` seam that opens a transaction, takes `shareWorkspaceLock` first and hands over a repo and a recorder bound to it.
  - `focus-session-post.ts` and `insertFocusSession`: write and record inside the seam, publish after it. The 23505 catch stays outside.
  - `switchSession` reuses its executor when that is already a transaction.
  - Fake-repo unit tests pass a pass-through `transact`, setup only.
- 2026-12-24 C3a DONE bca352f3. Verify: new file 10 passed, 7 of them failed before. The lock-order test failed on the old code too: a switch could already deadlock with member removal, and the seam closes that. Passed: every focus test file, members.focus-session 2, workspaceAccess 21, column-less-guards 6, my-work.merged 8. `make check` and `make typecheck` exit 0. No existing assertion changed.
- 2026-12-24 The date bug found in C2 was confirmed by an independent reviewer and filed as #495, out of scope here.
- 2026-12-24 C3b plan review round 1: APPROVED (0 CRITICAL; 1 warning applied: my-work.merged is run). Reviewed plan:
  - Test first: extend the focus atomicity file with PATCH start, pause, resume, finish and GET auto-finish: rollback, success, stale version, lock order.
  - `focus-session-patch.ts` and `autoFinishMissingTask`: update and record inside `transact`, null when the version did not match, publish after it.
  - Remove `defaultRecordFocusActivity` and the `recordFocusActivity` router dep; unit tests change setup only.
- 2026-12-24 C3b DONE 737426c0. Verify: 12 failed before, 23 passed after. Passed: every focus test file, my-work.merged 8, members.focus-session 2, workspaceAccess 21. `make check` and `make typecheck` exit 0. No existing assertion changed.
- 2026-12-24 C4a plan review round 1: APPROVED (0 CRITICAL; 2 warnings applied: `markDone` is async so the failure rejects, the gated my-work files are named). Reviewed plan:
  - Test first: an executor without `transaction()` makes `markDone` reject and no status change runs.
  - `my-work-mark-done.ts`: delete `createTransactionRunner`, its cast and the unused `transaction` dep; `markDone` always calls `executor.transaction().execute(...)`.
- 2026-12-24 C4a DONE 17c812da. Verify: the new test resolved "ok" on a bare executor before and rejects now. Passed: my-work-mark-done 18, column-less-guards 6, every my-work test file with RUN_INTEGRATION=1. `make check` and `make typecheck` exit 0. No existing test changed.
- 2026-12-24 C4b plan review round 1: BLOCKED (1 CRITICAL: `routes.test.ts` and `routes.integration.test.ts` of ticket-intake reach `submit` without a `db` mock and would open a real connection). Also applied: the AGENTS.md sentence claims only what the type enforces, the guard is a type-level assertion, the forwarder check passes `db` to `recordTrackerItemActivity`.
- 2026-12-24 C4b plan review round 2: APPROVED (0 CRITICAL, 0 warnings). Reviewed plan:
  - Guard first: `DBTransaction` alias; a type-level assertion in `activity-atomicity.test-support.ts` that `recordActivity` rejects `db`.
  - `recordActivity` takes `DBTransaction`; narrow its forwarders only where the compiler asks, annotations only, no cast.
  - `submit.ts`: `db.transaction()` inside its existing try/catch; three ticket-intake suites get a pass-through `db.transaction` mock, `history.test.ts` a real transaction.
  - AGENTS.md: "`recordActivity` accepts only a transaction; run the mutation in that same transaction."
- 2026-12-24 C4b split after its review into C4b and C4c, same plan, so each stacked PR stays at 20 files or fewer. PR 1 is C1 to C3b, PR 2 is C4a and C4b, PR 3 is C4c.
- 2026-12-24 C4b DONE 097fa37a, C4c DONE 29d89ac2. Verify: the guard failed typecheck before the narrowing; 20 signatures narrowed; the C4b commit typechecks alone. All ticket-intake files passed with RUN_INTEGRATION=1, and submit 9, routes 19, routes.integration 2 also with an unreachable DATABASE_URL. The three atomicity files 6, 8, 23. `make check` and `make typecheck` exit 0. No existing assertion changed.
- 2026-12-24 `make test-gate` on 29d89ac2: the first run failed one test, `activity.unified.test.ts` "caps limit query param at 200" (the handler was never called; the test does not assert the status). The file and its route are not in this diff. It passed 5 of 5 alone and the gate then passed twice. Cause not established; #321 tracks the same kind of supertest flake.
- 2026-12-24 `make test-integration` on 29d89ac2: 2574 passed, 2 files failed, both outside this diff. `work-items.merged.integration.test.ts` compares dates and fails under WIB but passes with TZ=UTC. `invites.notification.test.ts` hit `users_pkey` because the id sequence of a fresh database reached a low fixed id left by another suite; it passes alone.
- 2026-12-24 Closing gate on b261caab (code as of 29d89ac2): the atomicity files passed 6, 8 and 23, `make check` and `make typecheck` exit 0. Independent audit: AC1 to AC5 MET, no closing keyword in commits, AUDIT: PASS.
- 2026-12-24 Bug hunt by a second independent reviewer: nothing introduced by this branch. One older Medium finding, a deadlock between a card move and a column remap or delete, was reproduced in SQL and filed as #497. The `users_pkey` collision seen in the integration run is #396.

## Amendments

None.
