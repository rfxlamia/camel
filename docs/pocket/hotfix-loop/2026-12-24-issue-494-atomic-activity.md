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
| AC2 | Given the `card_events` insert fails, when `PATCH /tracker/projects/:id` or `PATCH /tracker/phases/:id` runs, then the response is 500, the project name/icon/version or phase name/dates/version is unchanged, and no realtime event is published. Verify: integration tests on an isolated database. | FAILING | — |
| AC3 | Given the `card_events` insert fails, when `POST /focus-session` (focus or switch), `PATCH /focus-session`, or `GET /focus-session` auto-finishing a missing task runs, then the response is 500, every session row is unchanged (a failed switch leaves the old session active and creates none), and no realtime event is published. Verify: integration tests on an isolated database. | FAILING | — |
| AC4 | `recordActivity` and every function that forwards an executor to it accept only `Transaction<DB>`, and the transaction runners that supply that executor yield only `Transaction<DB>` to their callbacks. Passing `db` fails `make typecheck`, and production code casts no executor to get around it. Verify: typecheck passes on HEAD, and fails when one direct caller and one forwarder or runner in production files are temporarily changed to pass `db`. | FAILING | — |
| AC5 | On the success path, the status codes, response bodies, activity event types and payloads, and realtime events of these routes are unchanged, including 404/409 and the focus conflict path. A failed activity write after a Linear ticket was created still reports submit success. Verify: existing tests plus the new ones. | FAILING | — |

Limit: the type rejects `db`, but cannot detect a transaction that wraps only the audit insert. The rollback tests cover that.

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | Column create and cosmetic patch write their activity in the same transaction | AC1 | AC5 | DONE | 5358fbdd |
| C2 | Tracker project and phase PATCH write their activity in the same transaction | AC2 | AC5 | IN_PROGRESS | — |
| C3a | Focus transaction seam, used by POST focus and switch | — | AC3, AC5 | TODO | — |
| C3b | Focus PATCH and GET auto-finish use the seam | AC3 | AC5 | TODO | — |
| C4a | The `my-work-mark-done.ts` runner always yields a transaction | — | AC4 | TODO | — |
| C4b | Narrow `recordActivity` and its forwarders to `Transaction<DB>`, adapt ticket submit | AC4, AC5 | — | TODO | — |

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

## Amendments

None.
