# Hotfix Loop — #401: List creation, inline edits, and live updates

- Issue: https://github.com/rfxlamia/camel/issues/401
- Branch: feat/401-list-actions
- Baseline SHA: bca7bc5e
- Education: implement-by-agent (education guard skipped)
- Sync: off
- Pacing: batch through C4 (authorized by AGENTS.md)

## Acceptance Criteria (frozen 2026-12-20)

Source: issue #401 acceptance criteria and scope.

| AC | Statement | Status | Evidence |
|----|-----------|--------|----------|
| AC1 | Creating from a Project group defaults to that project and the task remains columnless after refetch. Creating a card from Board still works. | PASS | Focused suites and demo server refetch @ 23d16a98 |
| AC2 | Editing project, phase, priority, assignee, labels, or dates from List persists after refetch for Board cards and columnless tasks. Failed saves restore the previous value and display an error. | PASS | List regressions, routing checks, and demo refetch @ 54e83faf |
| AC3 | Changing a Board card's status moves it to the server-mapped destination column. A full destination rejects the edit and leaves the card in its original column. Status edits leave columnless tasks columnless. | PASS | List and server tests, demo PATCH 200 and 409 @ 7ecaab0f |
| AC4 | Editing and deleting each item kind in one tab updates the related row in another tab without a full list fetch for normal single-row events. Reconnecting retains the full refresh fallback. | PASS | Two-tab demo trace and reconnect regression @ 7ecaab0f |

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | Project group creation | AC1 | — | DONE | 23d16a98 |
| C2 | Inline metadata editing and rollback | AC2 | — | DONE | 54e83faf |
| C3 | Status editing through the existing server mapping and WIP enforcement | AC3 | — | DONE | 3f779f87 |
| C4 | Live List row patching and reconnect refresh | — | AC4 | DONE | 032bd3e9 |
| C4b | Sidebar rollups without full refetch after single-row events | AC4 | — | DONE | 7ecaab0f |

## Log

- 2026-12-20 advisor approval: independent Sonnet reviewer approved all four criteria and the chunk order. Verification will cover the Project default and null column after refetch, Board creation, dates for both item kinds, visible rollback including stale-version errors, WIP rejection, and both event streams plus reconnect.
- C1 plan submitted for independent review.

## Amendments

None.

### C1 plan approved in round 2

- Write the UnifiedBoardList Project group regression and run it before adding the action to demonstrate the failure.
- Add a New task action to Project groups with a project ID.
- Reuse TrackerCreateModal with defaultProjectId and the existing status and priority catalogs. Invoke retryRef after a successful save.
- Rerun the List, Tracker modal, and AddCard tests. Refetch in the demo environment to verify the project and absent column.

### C1 verification

- `make test-focused WORKSPACE=client FILE=src/features/board/UnifiedBoardList.test.tsx` before implementation: `Tests 1 failed | 3 passed (4)`.
- Same command after implementation: `Tests 4 passed (4)`.
- `make test-focused WORKSPACE=client FILE=src/features/tracker/TrackerCreateModal.test.tsx`: `Tests 31 passed (31)`.
- `make test-focused WORKSPACE=client FILE=src/features/board/AddCard.test.tsx`: `Tests 26 passed (26)`.
- `make check`: `Checked 1660 files in 811ms. No fixes applied.` and `Feature module check passed.`
- Ardia PR demo: `POST http://localhost:5293/api/workspaces/113/work-items → 201`. Reload and fetch List rows: `{"key":"PD-3","projectId":190,"source":"tracker"}`. The API omits the column ID on tracker rows.

### C2 plan approved

- Write a List regression that demonstrates metadata editing is unavailable before implementation, then cover save rejection and refetch.
- Reuse Tracker controls for project, phase, priority, assignees, labels, and dates in a separate row component.
- Save via workItemMutations with the item's version and source-aware dates. Protect the edited row from stale refetches and show an error when saving fails.
- Run List and mutation-routing checks, then verify persistence and rollback for Board and columnless items.

The reviewer approved the plan and requested coverage for refetches completing after settlement, serialized per-item edits, version conflicts, phase reset on project changes, and retention of the two detail routes.

### C2 verification

- Resume test gate first run: server suite reported `Error: read ECONNRESET` in the playlist configuration test. The same test passed in baseline main (`Tests 12 passed (12)`). The retry passed the server suite (`Tests 1894 passed | 91 skipped`); the client suite picked up the intentional C2 red regression (`Tests 1 failed | 2934 passed`).
- `make test-focused WORKSPACE=client FILE=src/features/board/UnifiedBoardList.test.tsx`: before implementation `Unable to find ... More properties for W-1`; after implementation `Tests 8 passed (8)`, including source-aware routing, rollback, 409 refresh and stale refetch.
- `make check`: `Work item mutation routing check passed.` and `Feature module check passed.`
- `make typecheck`: server and client compilation exited 0.
- Ardia PR demo: `PATCH /api/workspaces/113/cards/662 → 200` and `PATCH /api/workspaces/113/work-items/PD-3 → 200`. A no-cache list read returned PD-1 with priority Medium and `dueDate: "2026-12-28"`, and PD-3 with priority Low and `endDate: "2026-12-27"`.

### C3 plan and verification

- Write and run failing List tests for status selection, server-selected destination, columnless status, and WIP rejection before implementation.
- Add the existing TrackerPropertyPicker to UnifiedListMetadata and call the shared versioned status mutation.
- Use newer server placement over the Board cache and preserve existing placement when versions tie.
- Run List and server status tests plus make check, then verify the demo flows.

Independent review approved. At `3f779f87`, the List suite progressed from `3 failed | 8 passed` to `11 passed`. The server write suite reported `20 passed`, the patch suite `2 passed`, and mutation and feature module checks passed. The List test asserts the mapped destination, original placement after WIP rejection, and continued absence of a column for Tracker rows. Live server WIP verification remains pending.

### C4 plan approved

- Write and run failing subscription regressions for both item kinds, explicit reconnect reload and protection from stale snapshots.
- Reuse useLiveItemSubscription with stable List state, queue, tombstones, and reload callback.
- Filter tombstones from snapshots and retain fallback for reconnect and relevant events that require a full load.
- Run List and live handler tests, make check, and verify in demo tabs.

Independent review approved and requested production-shaped event identities and late-response protection.

### C4 and C4b verification

- The C4 List regression failed before implementation (`1 failed | 11 passed`), then `12 passed`. The live handler suite reported `26 passed`.
- The observing browser tab still made an additional full work-items request. The request stack identified sidebar project rollups. Independent review approved a follow-up slice to add a failing sidebar regression, reuse the established live subscription handler, retain debounced fallbacks and bounded retries, and verify the browser trace.
- `make test-focused WORKSPACE=client FILE=src/layout/sidebar/sidebarProjectRows.live.test.tsx`: `1 failed` before implementation; `1 passed` after.
- `make check` and `make typecheck` passed.
- PR demo on `7ecaab0f`: Board creation returned HTTP 201. Status edit into the full Done column returned HTTP 409 and the row stayed in To do with Backlog status. After restoring the column limit, the same edit returned HTTP 200 and moved the card to Done. Columnless status edit returned HTTP 200 and left the row under Tanpa kolom.
- In the observing tab, each successful edit fetched only `/work-items/<key>` for the List and sidebar. Deleting both temporary tasks removed both rows, with zero work-items requests. The List reconnect regression makes one full fetch and does not resurrect deleted rows.

### Final acceptance audit

- `make test-gate` exited 0 on code commit `7ecaab0f`: server `1894 passed | 91 skipped`, client `2943 passed`, and the final 192 checks passed.
- `make build` exited 0. `git diff --check origin/main...HEAD` exited 0.
- Independent audit: **PASS**. AC1 through AC4 are MET, and all branch commits reference the issue without closing keywords.
- Sidebar workspace-switch concern dismissed: `SidebarProjectsDisclosure` already uses `key={workspaceId}`, so its list subscription, state and timers remount on workspace changes.
- Independent proactive bug hunt: no findings across the branch diff and called code. This was a static review. Runtime evidence is recorded in the acceptance verification above.
