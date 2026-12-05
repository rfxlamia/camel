# Task T3 — New-task form state, column loading and submit hook

**Phase:** 1
**Depends:** T1, T2
**Source plan:** ../../execution-plan.md

---

### Pocket Packet

### Task 3: New-task form state, column loading and submit hook [depends: T1, T2] [test-risk]

## OBJECTIVE
Create `useMyWorkNewTaskColumns` (per-workspace board columns with a stale guard and reload) and `useMyWorkNewTask` (target, destination, column/status, metadata draft, submit, pending lock, error outcomes, remembered target).

Steps:
1. Write failing test for: S2/S3/S4, submit payloads
   Test file: `client/src/features/my-work/useMyWorkNewTask.test.ts`
   Level: unit (hook via `renderHook`)
   Test intent:
   - Given user id 7, target 2, destination board, default column 11 and title "Fix login", When submitting, Then `api.createCard` is called once with (2, {columnId 11, title "Fix login", assigneeIds containing 7}). `api.createWorkItem` is not called. The hook returns success {id, source "board", workspaceId 2}. The remembered target is written as {2, board}.
   - Given destination tracker with no status chosen, Then `api.createWorkItem(3, body)` is called and the body has no `statusId` key. assigneeIds = [7].
   - Given the user picked member 9, Then assigneeIds = [7, 9] without duplicates. If 7 was picked as well, it is still [7, 9].
   Exercise through: `useMyWorkNewTask({ onCreated })` public return (state + actions)
   Test doubles: `vi.mock("../../api")` for createCard, createWorkItem and getBoard. Mock `../../shared/WorkspaceContext` `useWorkspace` → {user:{id:7}, workspaces, activeWorkspaceId, reloadWorkspaces}. Do NOT mock myWorkNewTaskDefaults or myWorkNewTaskErrors.
   Expected RED: hook does not exist
2. Run test — verify FAIL: `npm run test --workspace=client -- src/features/my-work/useMyWorkNewTask.test.ts`
3. Implement both hooks. Columns are fetched via `api.getBoard(workspaceId)` on target change only (R14), with a request-sequence guard. → PASS → commit `feat(my-work): add new-task form state and submit`
4. Write failing test for: S7/R10, target change reset and stale responses
   Test file: `client/src/features/my-work/useMyWorkNewTask.test.ts`
   Level: unit
   Test intent:
   - Given labels, project, phase, priority, extra assignee and column chosen in workspace 2, When the target changes to 3, Then those fields are cleared, and title and description are kept.
   - Given `getBoard(2)` resolves after `getBoard(3)`, Then the columns shown are 3's.
   - Given `getBoard(3)` is still pending right after the switch, Then `columns.status` is "loading", the selected column is null (workspace 2's default column id is not reused), and board submit is disabled.
   Exercise through: hook actions `setTarget`, `dispatchMetadata`, and the columns state
   Test doubles: api mocks with manually controlled deferred promises
   Expected RED: reset/stale guard not implemented
5. Run test — verify FAIL: `npm run test --workspace=client -- src/features/my-work/useMyWorkNewTask.test.ts`
6. Implement → PASS → commit `feat(my-work): reset workspace-scoped new-task fields on target change`
7. Write failing test for: S13/S18, pending lock
   Test file: `client/src/features/my-work/useMyWorkNewTask.test.ts`
   Level: unit
   Test intent:
   - Given a pending createCard, When submit is called twice and setTarget is called, Then createCard is called once, the target is unchanged, and `pending` is true.
   - When the deferred promise rejects, Then `pending` is false, setTarget works again, and a second submit sends a second request.
   - When the deferred promise resolves instead, Then `pending` is false.
   Exercise through: hook `submit`, `setTarget`, `pending`
   Test doubles: deferred api promise
   Expected RED: no lock
8. Run test — verify FAIL: `npm run test --workspace=client -- src/features/my-work/useMyWorkNewTask.test.ts`
9. Implement → PASS → commit `feat(my-work): lock new-task form while submitting`
10. Write failing test for: S6/S16, board availability and column load failure
    Test file: `client/src/features/my-work/useMyWorkNewTask.test.ts`
    Level: unit
    Test intent:
    - Given `getBoard` returns only done columns, Then `boardAvailable` is false and the destination switches to tracker.
    - Given `getBoard` rejects, Then `columns.status` is "failed" and board submit is disabled. `reloadColumns()` retries the request, and when it succeeds, the default column is set.
    Exercise through: hook state `boardAvailable`, `destination`, `canSubmit`, `columns`, `reloadColumns`
    Test doubles: api mocks
    Expected RED: not implemented
11. Run test — verify FAIL: `npm run test --workspace=client -- src/features/my-work/useMyWorkNewTask.test.ts`
12. Implement → PASS → commit `feat(my-work): handle unavailable boards in new-task form`
13. Write failing test for: S9/S11/S11b/S12, error outcomes keep the draft
    Test file: `client/src/features/my-work/useMyWorkNewTask.test.ts`
    Level: unit
    Test intent:
    - Given createCard rejects 409, Then `fieldErrors.columnId` holds the WIP message and the draft is unchanged.
    - Given 400 {phaseId}, Then fieldErrors.phaseId is set and `catalogRetry("project")` is invoked. The retry callback is injected.
    - Given 404 "column not found", Then getBoard is re-called, the column resets to the default, and the message "That column no longer exists" appears.
    - Given 400 {columnId:"column signable assignee must be a member of this workspace"} (S5b), Then fieldErrors.columnId shows that message and the draft is kept.
    - Given 400 {labelIds}, Then `catalogRetry("label")` is invoked, fieldErrors.labelIds is set, and the draft is unchanged. Pruning stale selections is NOT the hook's job; it is proved at dialog level in T4.
    - Given a network error, Then `error.retryable` is true and the draft is kept.
    Exercise through: hook `submit`, `fieldErrors`, `error`, `draft`
    Test doubles: api mocks rejecting with real `ApiError`
    Expected RED: mapping not wired
14. Run test — verify FAIL: `npm run test --workspace=client -- src/features/my-work/useMyWorkNewTask.test.ts`
15. Implement → PASS → commit `feat(my-work): map new-task create failures to field errors`
16. Write failing test for: S10, access lost
    Test file: `client/src/features/my-work/useMyWorkNewTask.test.ts`
    Level: unit
    Test intent:
    - Given createCard rejects 404 "Not found" and the mocked `reloadWorkspaces` resolves to a fresh list without workspace 2 (its real return value, WorkspaceContext.tsx:161-167), Then the error is "You no longer have access to this workspace", the target falls back per T1, and the remembered target for workspace 2 is forgotten.
    - Given `reloadWorkspaces` resolves to a list that still contains 2, Then the error is "Could not create — the target was not found" and the target is kept.
    Exercise through: hook `submit`, `error`, `target`
    Test doubles: useWorkspace mock whose `reloadWorkspaces` resolves to the fresh list. The hook must decide from that returned list, not from the stale `workspaces` in its closure. No rerender needed.
    Expected RED: not implemented
17. Run test — verify FAIL: `npm run test --workspace=client -- src/features/my-work/useMyWorkNewTask.test.ts`
18. Implement → PASS → if either hook file exceeds 300 lines, extract the submit/error logic to `useMyWorkNewTaskSubmit.ts` as a separate `refactor(my-work)` commit → commit `feat(my-work): detect lost workspace access on new-task submit`

> Test **intent** only.

## REFERENCES LOADED
Spec — R2, R3, R4, R7, R9, R10, R14; S2, S3, S4, S5, S6, S7, S9, S10, S11, S11b, S12, S13, S16, S18
client/src/shared/taskMetadataDraft.ts (`taskMetadataReducer`, `createInitialTaskMetadataDraft`, `selectTaskMetadataPayload`)
client/src/shared/taskCreateContracts.ts (`BoardCreatePayload`, `TrackerCreatePayload`)
client/src/features/board/boardApi.ts:78,94 (`getBoard`, `createCard` JSON path), client/src/features/tracker/workItemApi.ts:7 (`createWorkItem`)
client/src/shared/WorkspaceContext.tsx:30,161 (`useWorkspace`, `reloadWorkspaces`)
client/src/shared/TaskMetadataCatalogProvider.tsx (`retry(key)` used for S11)
server/src/modules/board/card-create-persistence.ts:29-43 (signable assignee dedupe, so S5 needs no client logic)
T1: myWorkNewTaskDefaults.ts. T2: myWorkNewTaskErrors.ts.
External: React 18.3 `useReducer`/`useEffect` and RTL 16.3 `renderHook`, both already used in the repo (e.g. AddCard.tsx, existing hook tests).

## WHY THIS APPROACH
Complexity: standard
Justification: async races, error branching and membership recheck. Marked test-risk because of the deferred-promise ordering in S7 and S13.

## SANDWICH CONTEXT
[CRITICAL: never change activeWorkspaceId. Call only api.createCard / api.createWorkItem / api.getBoard. Never call api.updateCard / updateWorkItem / updateTrackerItem.]
You are implementing the state and submit logic for the My Work New-task dialog.
Spec: docs/pocket/spec/2026-12-05-user-workspace-separation/my-work-cross-workspace-create.md
Design decision: Option A. The catalog retry callback is injected by the dialog, which owns `TaskMetadataCatalogProvider`.
Files in scope: useMyWorkNewTaskColumns.ts, useMyWorkNewTask.ts, (optional) useMyWorkNewTaskSubmit.ts, useMyWorkNewTask.test.ts.
Available after: T1 (defaults, remembered target), T2 (error classifier).
Architecture rule: board create sends JSON only (no attachments). The creator id is always in assigneeIds. Tracker sends no statusId unless chosen.
[RESTATE: activeWorkspaceId is read-only here. Only create and getBoard calls are allowed.]

## DELIVERABLE
Given board destination with default column, When submitting, Then createCard is called with creator in assigneeIds and the active workspace is unchanged (S2, S4).
Given tracker with no status, Then createWorkItem is called without statusId (S3).
Given a target change, Then workspace-scoped fields reset and stale columns are ignored (S7).
Given a pending submit, Then no second request is sent and the target is locked (S13, S18).
Given only-done columns, Then board is unavailable and tracker is selected (S6). Given a column load failure, Then retry is available (S16).
Given 409/400/404-column/network, Then field or inline errors are shown and the draft is kept (S9, S11, S11b, S12).
Given 404 "Not found" with membership gone, Then the access-lost message is shown and the remembered target is forgotten (S10).
[must-not] Given any submit, the hook must NOT call any update API or switch workspace.
Format: DONE | DONE_WITH_CONCERNS | NEEDS_CONTEXT | BLOCKED

## QUALITY BAR
Must-have: tests first. Each hook file stays at or under 300 lines. Separate refactor commit if extracted.
Must-not-have: dates, attachments, server changes, edits to features/tracker or features/board files.
Open question risks:
  - Duplicate on retry after silent success is accepted. Do not add idempotency.
  - `reloadWorkspaces()` returns `Promise<Workspace[]>` (workspaceContextTypes.ts:26); use the returned list for the membership recheck.
Rollback note: additive. Revert.
Red flags: an update API call appears → STOP.

## STOP CONDITIONS
Done when: all six cycles pass, and typecheck, lint and `npm run check:mutation-routing` pass.
Uncertain when: `useWorkspace().workspaces` item shape lacks id/name.
Escalate when: the behavior requires a server change.
