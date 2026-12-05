# EXECUTION PLAN — My Work cross-workspace task creation

**Date:** 2026-12-05
**Spec:** docs/pocket/spec/2026-12-05-user-workspace-separation/my-work-cross-workspace-create.md
**Status:** draft
**Total tasks:** 5

---

## Execution Overview

### Recommended Order
```
T1, T2 (parallel) → T3 → T4 → T5
```

> Dependency order above is **recommended**. Pocket enforces the actual
> parallelism and sequencing through its routing logic.

### Parallelizable Groups
| Group | Tasks | Unblocked After |
|-------|-------|-----------------|
| Group A | T1, T2 | start |

### Constraints Reminder
**Architecture:**
- Client-only. No server changes.
- Create calls go through the existing `api.createCard` and `api.createWorkItem`.
- `activeWorkspaceId` is never changed by create. Only the explicit Open action uses the existing guarded navigation.
- Cross-feature imports go through `index.ts` only.
- New `.ts`/`.tsx` files stay at or under 300 lines.
- UI follows `docs/pocket/rule/creative-brief.md`.

**Out-of-scope:**
- Due date and start/end dates on create
- Attachments
- Edits beyond Mark done
- Direction B (first-class projects)
- Server routes, idempotency keys, server authorization
- Workspace switcher changes
- Editing CLAUDE.md
- Modifying `features/tracker/**` or `features/board/**` files

**Assumptions at risk:**
- Spec open question #1 (`hideStatusPicker` prop) is not needed: `TrackerCreateMetadataFields` hides its status picker when `statuses=[]` (TrackerCreateMetadataFields.tsx:106), so no tracker file changes.
- Static "You (always assigned)" note instead of a locked chip.
- Duplicate created on retry after a silent success (accepted).
- Remembered target is stored in `localStorage` under a key that includes the user id.

**Sequencing:** The dependency order is recommended only. Pocket enforces the actual blocking rules.

### File Structure Map
```
Rule: R1/R5/R6/R15 defaults (S1, S6, S15, S20)
  Create: client/src/features/my-work/myWorkNewTaskDefaults.ts        (created by: T1)
  Test:   client/src/features/my-work/myWorkNewTaskDefaults.test.ts   (created by: T1)

Rule: R9 error mapping (S5b, S9, S10, S11, S11b, S12) + R8 visibility (S14)
  Create: client/src/features/my-work/myWorkNewTaskErrors.ts          (created by: T2)
  Create: client/src/features/my-work/myWorkNewTaskVisibility.ts      (created by: T2)
  Test:   client/src/features/my-work/myWorkNewTaskErrors.test.ts     (created by: T2)
  Test:   client/src/features/my-work/myWorkNewTaskVisibility.test.ts (created by: T2)

Rule: R2/R3/R4/R7/R9/R10/R14 form state + submit (S2–S5b, S7, S9–S13, S16, S18)
  Create: client/src/features/my-work/useMyWorkNewTaskColumns.ts      (created by: T3)
  Create: client/src/features/my-work/useMyWorkNewTask.ts             (created by: T3)
  Test:   client/src/features/my-work/useMyWorkNewTask.test.ts        (created by: T3)

Rule: dialog UI (S3, S4, S6, S8, S14 note, S16 inline retry, S18 locks, S19)
  Create: client/src/features/my-work/MyWorkNewTaskDialog.tsx         (created by: T4)
  Create: client/src/features/my-work/MyWorkNewTaskTargetFields.tsx   (created by: T4)
  Create: client/src/features/my-work/MyWorkNewTaskSuccess.tsx        (created by: T4)
  Test:   client/src/features/my-work/MyWorkNewTaskDialog.test.tsx    (created by: T4)

Rule: page wiring + Open link + list refresh (S2 refresh, S3b, S14, S17)
  Modify: client/src/features/my-work/MyWorkHeader.tsx                (36 lines)
  Modify: client/src/features/my-work/MyWorkPageView.tsx              (172 lines)
  Modify: client/src/features/my-work/myWorkSourceNavigation.ts       (159 lines; widen hook input to Pick)
  Modify: client/src/features/my-work/index.ts                        (export dialog if page needs it)
  Modify: client/src/pages/MyWorkPage.tsx                             (95 lines)
  Test:   client/src/pages/MyWorkPage.newTask.test.tsx                (created by: T5)
```

---

## Pocket Packets

---

### Task 1: New-task defaults and remembered target [prereq]

## OBJECTIVE
Create pure functions that resolve the default target workspace, the default board column, and the remembered target. Each function has unit tests.

Steps:
1. Write failing test for: S1, default target fallback chain
   Test file: `client/src/features/my-work/myWorkNewTaskDefaults.test.ts`
   Level: unit
   Test intent:
   - Given workspaces [A(id 1, personal), B(2), C(3)], no remembered target and activeWorkspaceId 2, When resolving the default target, Then it is 2.
   - Given remembered {workspaceId 3, destination "tracker"}, Then the target is 3 and the destination is "tracker".
   - Given remembered workspaceId 9, which is not in the list, and activeWorkspaceId null, Then the target is 1 (the first in the list) and the destination is "board".
   - Given an empty list, Then the result is null.
   Exercise through: exported `resolveNewTaskDefaults(workspaces, remembered, activeWorkspaceId)`
   Test doubles: none
   Expected RED: module does not exist
2. Run test — verify FAIL: `npm run test --workspace=client -- src/features/my-work/myWorkNewTaskDefaults.test.ts`
3. Implement `resolveNewTaskDefaults` → verify PASS → refactor → commit `feat(my-work): resolve new-task default target`
4. Write failing test for: R5/S20/S6, default column
   Test file: `client/src/features/my-work/myWorkNewTaskDefaults.test.ts`
   Level: unit
   Test intent:
   - Given columns Done(pos 3072, isDone), Doing(2048, wipLimit 1 with 1 card) and Todo(1024), passed unsorted, When computing the default column, Then it is Todo's id. A WIP-full first column is still chosen.
   - Given only done columns, or an empty array, Then the result is null. This null is the "board unavailable" signal.
   - Given positions that tie, Then the lower id wins.
   Exercise through: exported `defaultBoardColumnId(columns)`
   Test doubles: none
   Expected RED: function not exported
5. Run test — verify FAIL: `npm run test --workspace=client -- src/features/my-work/myWorkNewTaskDefaults.test.ts`
6. Implement → PASS → commit `feat(my-work): pick default board column for new tasks`
7. Write failing test for: S15/S10, remembered target storage
   Test file: `client/src/features/my-work/myWorkNewTaskDefaults.test.ts`
   Level: unit (jsdom localStorage)
   Test intent:
   - Given user 7 saved {workspaceId 3, destination "tracker"}, When user 7 reads, Then the same value is returned.
   - When user 8 reads, Then the result is null.
   - Given corrupt JSON or an unknown destination value, Then the result is null.
   - Given `forgetRememberedWorkspace(7, 3)`, Then the next read for user 7 is null.
   Exercise through: exported `readRememberedNewTaskTarget(userId)`, `writeRememberedNewTaskTarget(userId, value)`, `forgetRememberedWorkspace(userId, workspaceId)`
   Test doubles: none. Clear `localStorage` in `beforeEach`.
   Expected RED: functions not exported
8. Run test — verify FAIL: `npm run test --workspace=client -- src/features/my-work/myWorkNewTaskDefaults.test.ts`
9. Implement using key `camel:my-work:new-task-target:<userId>`, wrapping storage access in try/catch → PASS → commit `feat(my-work): remember last new-task target per user`

> Test **intent** only. The implementer writes the test during the RED step.

## REFERENCES LOADED
docs/pocket/spec/2026-12-05-user-workspace-separation/my-work-cross-workspace-create.md — R1, R5, R6, R15; S1, S6, S15, S20
client/src/features/board/boardTypes.ts:93-108 (`Column`: id, position, isDone, wipLimit)
client/src/features/workspaces/workspaceTypes.ts (membership list item shape from `useWorkspace().workspaces`)
External: Web Storage API, standard. No library involved.

## WHY THIS APPROACH
Complexity: lightweight
Justification: These are pure functions with no I/O apart from localStorage, and the spec is clear.

## SANDWICH CONTEXT
[CRITICAL: pure module. No React, no api import, no reads or writes of activeWorkspaceId.]
You are implementing the default resolution for the My Work New-task dialog.
Spec: docs/pocket/spec/2026-12-05-user-workspace-separation/my-work-cross-workspace-create.md
Design decision: Option A, a unified New-task dialog in features/my-work.
Files in scope: myWorkNewTaskDefaults.ts and its test.
Available after: none (prereq)
Architecture rule: client bundler imports with no extensions. File stays at or under 300 lines.
[RESTATE: pure module. activeWorkspaceId is an input only and is never changed.]

## DELIVERABLE
Given memberships [1,2,3] with active 2 and nothing remembered, When resolving, Then the target is 2 and the destination is board (S1).
Given remembered {3, tracker} and membership includes 3, Then 3 and tracker are returned (S15).
Given remembered workspace not in memberships, Then the fallback applies (S15/S10).
Given columns with only done columns, Then the default column is null (S6).
Given the first non-done column is WIP-full, Then it is still the default (S20).
[must-not] Given any input, the functions must NOT mutate their input arrays.
Format: DONE | DONE_WITH_CONCERNS | NEEDS_CONTEXT | BLOCKED

## QUALITY BAR
Must-have:
  - Tests written before implementation
  - Deterministic sort that does not mutate input
  - Storage failures never throw
Must-not-have:
  - Server changes, dates, attachments, UI code
Open question risks:
  - Storage key per user id → if a reviewer requires sessionStorage, report NEEDS_CONTEXT
Rollback note:
  - Additive client file. Revert the commit.
Red flags:
  - Work outside listed files → DONE_WITH_CONCERNS

## STOP CONDITIONS
Done when: all three test cycles pass, and `npm run typecheck --workspace=client` and `npm run lint` are clean.
Uncertain when: the membership list item lacks `id`.
Escalate when: a change would require touching activeWorkspaceId.

---

### Task 2: Create-outcome error and visibility classifiers [prereq]

## OBJECTIVE
Create pure classifiers that map create errors to UI outcomes, and that decide whether a created item is hidden by the current My Work view.

Steps:
1. Write failing test for: S9, S11, S11b, S5b, S10, S12, error classification
   Test file: `client/src/features/my-work/myWorkNewTaskErrors.test.ts`
   Level: unit
   Test intent:
   - Given `ApiError(409,"WIP limit reached for this column")`, Then `{kind:"wip", field:"columnId", message}`.
   - Given `ApiError(400)` with fieldErrors {phaseId:"…"}, Then `{kind:"fields", fieldErrors}`. Given fieldErrors {columnId:"column signable assignee must be a member…"}, Then the same kind with columnId.
   - Given `ApiError(404,"column not found")`, Then `{kind:"columnMissing"}`.
   - Given `ApiError(404,"Not found")`, Then `{kind:"notFound"}`.
   - Given a TypeError or `ApiError` status 0/5xx, Then `{kind:"network"}`, which is retryable.
   - Given `ApiError(401)`, Then `{kind:"session"}`.
   Exercise through: exported `classifyNewTaskError(error: unknown)`
   Test doubles: construct a real `ApiError` from `client/src/api` (re-exported from shared/apiRequest)
   Expected RED: module does not exist
2. Run test — verify FAIL: `npm run test --workspace=client -- src/features/my-work/myWorkNewTaskErrors.test.ts`
3. Implement → PASS → commit `feat(my-work): classify new-task create errors`
4. Write failing test for: S14, hidden by current view
   Test file: `client/src/features/my-work/myWorkNewTaskVisibility.test.ts`
   Level: unit
   Test intent:
   - Given view {workspaceId:"", source:"", q:"", scope:"active"} and created {workspaceId 2, source "board", title "Fix login", inDoneColumn false}, Then not hidden.
   - Given view.workspaceId 1, Then hidden.
   - Given view.source "tracker" and a board item, Then hidden.
   - Given q "zzz" not contained case-insensitively in the title, Then hidden. Given q "LOGIN", Then not hidden.
   - Given scope "active" and inDoneColumn true, Then hidden. Given scope "all", Then not hidden.
   Exercise through: exported `isCreatedTaskHiddenByView(view, created)` with the `MyWorkViewState` type from `myWorkUtils.ts`
   Test doubles: none
   Expected RED: module does not exist
5. Run test — verify FAIL: `npm run test --workspace=client -- src/features/my-work/myWorkNewTaskVisibility.test.ts`
6. Implement → PASS → commit `feat(my-work): detect new tasks hidden by current filters`

> Test **intent** only.

## REFERENCES LOADED
Spec — R8, R9; S5b, S9, S10, S11, S11b, S12, S14
server/src/modules/board/card-create.ts:22-26 (404 "column not found", 409 WIP message)
server/src/middleware/workspace.ts:38 (404 {error:"Not found"})
client/src/shared/apiRequest.ts (`ApiError`: status, message, fieldErrors)
client/src/features/my-work/myWorkUtils.ts (`MyWorkViewState`: scope, q, workspaceId, source)
client/src/features/tracker/useTrackerCreateModal.ts:226-240 (existing ApiError 400 handling pattern)

## WHY THIS APPROACH
Complexity: lightweight
Justification: These are pure mappings, and the status codes have been verified against the server code.

## SANDWICH CONTEXT
[CRITICAL: pure module. The classifier must distinguish the 404 "column not found" from the membership 404 by message, and must not decide access loss on its own. Access loss is confirmed by reloadWorkspaces in T3.]
You are implementing outcome classifiers for the My Work New-task dialog.
Spec: docs/pocket/spec/2026-12-05-user-workspace-separation/my-work-cross-workspace-create.md
Design decision: Option A
Files in scope: myWorkNewTaskErrors.ts, myWorkNewTaskVisibility.ts, and their tests.
Available after: none (prereq)
Architecture rule: no React and no api calls. Each file stays at or under 300 lines.
[RESTATE: notFound is not "access lost" until membership is re-checked.]

## DELIVERABLE
Given 409 WIP, Then wip on columnId (S9). Given 400 fieldErrors, Then fields (S11, S5b). Given 404 "column not found", Then columnMissing (S11b). Given 404 "Not found", Then notFound (S10). Given a network error, Then network (S12).
Given view filters that exclude the item, Then hidden is true (S14).
[must-not] Given 404 "Not found", the classifier must NOT return an "access lost" kind.
Format: DONE | DONE_WITH_CONCERNS | NEEDS_CONTEXT | BLOCKED

## QUALITY BAR
Must-have: tests first. Unknown errors map to network/generic, never throw.
Must-not-have: server changes, UI code.
Open question risks: `ApiError` field names differ → report NEEDS_CONTEXT.
Rollback note: additive. Revert.
Red flags: work outside listed files → DONE_WITH_CONCERNS.

## STOP CONDITIONS
Done when: both test files pass, and typecheck and lint are clean.
Uncertain when: `ApiError` does not expose `fieldErrors`.
Escalate when: classification requires server message changes.

---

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

---

### Task 4: New-task dialog UI [depends: T3]

## OBJECTIVE
Build the dialog: a shell with focus trap and bottom sheet on mobile, target fields, the reused metadata fields, and a success panel.

Steps:
1. Write failing test for: S1/S2/S3, form renders and submits per destination
   Test file: `client/src/features/my-work/MyWorkNewTaskDialog.test.tsx`
   Level: component (RTL, jsdom)
   Test intent:
   - Given memberships A, B, C and `getBoard` returning Todo/Doing/Done, When the dialog opens, Then it shows role="dialog" named "New task", a workspace select listing A, B and C, a Board/Tracker toggle with Board pressed, and a column select defaulting to Todo.
   - When the user types "Fix login" and clicks "Create task", Then createCard is called.
   - When Tracker is selected, Then the column select is hidden, a status control shows "Backlog (default)", and the metadata area shows the status picker. For board, the status picker is not rendered because `statuses={[]}` is passed.
   Exercise through: rendered `MyWorkNewTaskDialog` with props {open, onClose, onCreated, view}
   Test doubles: mock `../../api` (getBoard, createCard, createWorkItem, catalog loaders: getWorkspaceMembers, listTrackerVocabularies, listTrackerProjects). Mock `useWorkspace`. Do not mock T3 hooks.
   Expected RED: component does not exist
2. Run test — verify FAIL: `npm run test --workspace=client -- src/features/my-work/MyWorkNewTaskDialog.test.tsx`
3. Implement `MyWorkNewTaskDialog.tsx`:
   - Wrap in `<TaskMetadataCatalogProvider workspaceId={target}>`.
   - Use `TaskTitleEditor` with its default max 255 for S8/S19.
   - Use `TrackerCreateMetadataFields` from `../tracker`, with statuses `[]` on board.
   - Show the static note "You (always assigned)".
   - Implement `MyWorkNewTaskTargetFields.tsx`.
   - Load `docs/pocket/rule/creative-brief.md` first and use existing my-work/tracker modal classes as the visual reference.
   → PASS → commit `feat(my-work): add new-task dialog`
4. Write failing test for: S6/S16/S8/S18, disabled states
   Test file: `client/src/features/my-work/MyWorkNewTaskDialog.test.tsx`
   Level: component
   Test intent:
   - Given `getBoard` returns only done columns, Then the Board toggle is disabled with the text "This workspace has no open board columns" and Tracker is pressed.
   - Given `getBoard` rejects, Then an inline "Retry" for columns is shown.
   - Given a blank title, Then "Create task" does nothing and no api call is made.
   - Given a pending create, Then the workspace select and toggle are disabled.
   - Given a 256-character title, Then "Create task" sends no request (S19, TaskTitleEditor max 255).
   - Given createCard rejects 409 WIP, Then the column select receives focus and shows the WIP message (S9).
   Exercise through: rendered dialog
   Test doubles: same as step 1
   Expected RED: states not rendered
5. Run test — verify FAIL: `npm run test --workspace=client -- src/features/my-work/MyWorkNewTaskDialog.test.tsx`
6. Implement → PASS → commit `feat(my-work): show new-task unavailable and pending states`
7. Write failing test for: S2/S14/S3b, success panel
   Test file: `client/src/features/my-work/MyWorkNewTaskDialog.test.tsx`
   Level: component
   Test intent:
   - Given createCard resolves {id 55, key "B-12"} in workspace B, Then the success panel says "Created in B" with buttons "Open in Board", "Create another" and "Close". `onCreated` is called once with {id 55, key "B-12", source "board", workspaceId 2, title, inDoneColumn false}.
   - Given the `view` prop filters workspace A, Then the panel shows "Hidden by current filters".
   - Clicking "Open in Board" calls the `onOpen` prop with the created identity.
   - Clicking "Create another" clears the title and keeps the target.
   Exercise through: rendered dialog
   Test doubles: same as step 1, plus `onOpen` and `onCreated` spies
   Expected RED: success panel absent
8. Run test — verify FAIL: `npm run test --workspace=client -- src/features/my-work/MyWorkNewTaskDialog.test.tsx`
9. Implement `MyWorkNewTaskSuccess.tsx` → PASS → commit `feat(my-work): confirm created task with open action`
10. Write failing test for: S7/S11, catalog composition with the real provider
    Test file: `client/src/features/my-work/MyWorkNewTaskDialog.test.tsx`
    Level: component (real `TaskMetadataCatalogProvider`, mocked api)
    Test intent:
    - Given target B's label catalog shows "bug" and the user switches to C, Then C's labels replace B's in the picker. A late `listTrackerVocabularies(B,"label")` resolving after the switch does not reappear.
    - Given labels "bug" and "ui" selected and createCard rejects 400 {labelIds}, When the retried label catalog returns only "ui", Then "bug" is no longer selected, "ui" stays selected, the title is kept, and the labelIds error is shown.
    Exercise through: rendered dialog
    Test doubles: mock `../../api` with deferred promises for the catalog loaders. Do NOT mock `TaskMetadataCatalogProvider` or the T3 hooks.
    Expected RED: no pruning effect on catalog change; the dialog does not own pruning yet
11. Run test — verify FAIL: `npm run test --workspace=client -- src/features/my-work/MyWorkNewTaskDialog.test.tsx`
12. Implement a dialog-level effect that, when a catalog becomes ready, dispatches removal of draft selections (labels, assignees, project/phase, priority) no longer present. The dialog owns pruning; the hook does not. → PASS → commit `feat(my-work): prune stale new-task selections after catalog refresh`
13. Write failing test for: dialog accessibility (derived)
    Test file: `client/src/features/my-work/MyWorkNewTaskDialog.test.tsx`
    Level: component
    Test intent: [derived] Given the dialog is open, When Escape is pressed and no submit is pending, Then `onClose` is called. Tab from the last focusable element wraps to the first. Initial focus is on the title editor.
    Exercise through: rendered dialog, keyboard events
    Test doubles: same as step 1
    Expected RED: no focus trap
14. Run test — verify FAIL: `npm run test --workspace=client -- src/features/my-work/MyWorkNewTaskDialog.test.tsx`
15. Implement a file-local focus trap, following the existing pattern in `MyWorkDetailSheet.tsx:27` → PASS → commit `feat(my-work): trap focus in new-task dialog`

> Test **intent** only.

## REFERENCES LOADED
Spec — S2, S3, S3b, S4, S6, S8, S14, S16, S18, S19; Design Decision; Implementation Notes
docs/pocket/rule/creative-brief.md (colors, Work Sans, 6px radius, calm Linear direction)
client/src/features/tracker/TrackerCreateModal.tsx (modal shell pattern, `role="dialog"`, overlay classes)
client/src/features/tracker/TrackerCreateMetadataFields.tsx:41-53,106 (props; status picker rendered only when statuses.length > 0)
client/src/shared/TaskTitleEditor.tsx:31,80 (`TASK_TITLE_MAX_LENGTH` 255, `getSubmitCandidate`)
client/src/shared/TaskMetadataCatalogProvider.tsx (`useTaskMetadataCatalogs`, entry status, `retry`)
client/src/features/my-work/MyWorkDetailSheet.tsx:27-80 (focus trap and bottom-sheet pattern)
T3 hooks.

## WHY THIS APPROACH
Complexity: standard
Justification: composes several existing components, with multiple UI states.

## SANDWICH CONTEXT
[CRITICAL: import tracker pieces only via `../tracker` (index.ts). Do not modify any file under features/tracker or features/board.]
You are implementing the New-task dialog UI for My Work.
Spec: docs/pocket/spec/2026-12-05-user-workspace-separation/my-work-cross-workspace-create.md
Design decision: Option A. The success confirmation lives inside the dialog, because ToastContext has no action support.
Files in scope: MyWorkNewTaskDialog.tsx, MyWorkNewTaskTargetFields.tsx, MyWorkNewTaskSuccess.tsx, MyWorkNewTaskDialog.test.tsx.
Available after: T3
Architecture rule: each new file stays at or under 300 lines. UI tokens follow the creative brief. No date or attachment controls.
[RESTATE: tracker and board feature files are read-only. Import via index.ts.]

## DELIVERABLE
Given memberships and board columns, When opened, Then the workspace, destination and column controls render with defaults (S1, S2).
Given tracker, Then "Backlog (default)" is shown and the status picker appears (S3).
Given no open columns, Then Board is disabled with its reason (S6). Given a column load failure, Then retry is shown (S16).
Given a blank title, Then there is no request (S8). Given pending, Then the pickers are locked (S18).
Given success, Then the panel shows the workspace, an Open action, and the hidden-by-filters note when applicable (S2, S14, S3b).
Given a target switch or a 400 followed by a catalog refresh, Then old-workspace options are discarded and stale selections are pruned while the title is kept (S7, S11).
[derived] Escape closes the dialog and focus is trapped.
[must-not] The dialog must NOT render date or attachment controls.
Format: DONE | DONE_WITH_CONCERNS | NEEDS_CONTEXT | BLOCKED

## QUALITY BAR
Must-have: tests first. Accessible names. Mobile bottom sheet (`md:` breakpoint) following MyWorkDetailSheet.
Must-not-have: edits to tracker or board files, dates, attachments, a new toast type.
Open question risks: `TrackerCreateMetadataFields` requires props not available from the catalogs → NEEDS_CONTEXT. Do not modify it.
Rollback note: additive. Revert.
Red flags: deep import into features/tracker → STOP.

## STOP CONDITIONS
Done when: five cycles pass, and typecheck, lint and `npm run check:feature-modules` (or `make check`) are clean.
Uncertain when: the visual direction is unclear after reading the brief.
Escalate when: a tracker or board file must change.

---

### Task 5: Wire New task into My Work page with refresh and guarded Open [depends: T4]

## OBJECTIVE
Add the header entry, open/close state, list refresh after create, hidden-by-filter computation, and the guarded Open navigation. Widen the source-navigation hook input.

Steps:
1. Write failing test for: S2 refresh and S17 entry state (cross-unit: page + dialog + data hook)
   Test file: `client/src/pages/MyWorkPage.newTask.test.tsx`
   Level: integration (page-level RTL)
   Test intent:
   - Given memberships [A, B] and listMyWork initially empty, When the user clicks "New task", creates "Fix login" in B, and listMyWork now returns the item, Then the list shows "Fix login" with B's badge without a manual refresh, and `activeWorkspaceId` is not changed (`attemptSwitchWorkspace` is not called).
   - The refresh after create uses a fresh load (listMyWork is called again after createCard resolves, bypassing cached pages).
   - Given the page URL filters workspace A (`?workspaceId=<A id>`, parsed in myWorkUtils.ts:50), When the user creates in B, Then the success panel shows "Hidden by current filters" (S14).
   - Given `workspaces` is empty, Then the "New task" button is disabled with an accessible description.
   Exercise through: `<MyWorkPage />` in a MemoryRouter, following the existing MyWorkPage.test.tsx setup
   Test doubles: mock `../api` (listMyWork, listActiveMyWorkCandidates, getBoard, createCard, catalog loaders) and `../shared/WorkspaceContext`. Use the real `features/my-work` and real `TaskMetadataCatalogProvider`. Keeping the existing `useDelayedLoading` wrapper pattern from MyWorkPage.test.tsx:71 is allowed; do not mock any other my-work export.
   Expected RED: no New task entry
2. Run test — verify FAIL: `npm run test --workspace=client -- src/pages/MyWorkPage.newTask.test.tsx`
3. Implement:
   - Add a "New task" button to `MyWorkHeader.tsx` (props `onNewTask`, `newTaskDisabled`).
   - Add open state in `MyWorkPageView.tsx`.
   - In `MyWorkPage.tsx`, call `loadData({ fresh: true, refreshDetail: false })` from `onCreated`.
   - Export the dialog from `features/my-work/index.ts` if the page needs it.
   → PASS → commit `feat(my-work): open new-task dialog from My Work`
4. Write failing test for: S3b, guarded Open
   Test file: `client/src/pages/MyWorkPage.newTask.test.tsx`
   Level: integration
   Test intent: Given a created board card {id 55, workspaceId 2} while activeWorkspaceId is 1, When the user clicks "Open in Board", Then `attemptSwitchWorkspace(2, …)` is called via the existing guard and navigation targets `/board/card/55`. If the guard requires confirmation, there is no navigation until it is confirmed (follow existing myWorkSourceNavigation tests).
   Exercise through: page UI
   Test doubles: useWorkspace mock exposing `attemptSwitchWorkspace` and `switchConfirm`. Use the real `useNavigate` inside MemoryRouter with a location probe route. The mock must change `activeWorkspaceId` to 2 (rerender) to drive the pending-transition effect. Assert no navigation while `switchConfirm.open` is true, then navigation to `/board/card/55` after confirmation.
   Expected RED: `useMyWorkSourceNavigation` only accepts a full `MyWorkItem`
5. Run test — verify FAIL: `npm run test --workspace=client -- src/pages/MyWorkPage.newTask.test.tsx`
6. Widen the `useMyWorkSourceNavigation` parameter to `Pick<MyWorkItem,"id"|"key"|"source"|"workspaceId"> | null`. This is type-only and existing callers stay valid. Wire `onOpen`. Run existing `src/features/my-work` tests as a regression check. → PASS → commit `feat(my-work): open created task via guarded source navigation`

> Test **intent** only.

## REFERENCES LOADED
Spec — S2 (refresh), S3b, S14, S17; R2
client/src/pages/MyWorkPage.tsx (loadData, view state), client/src/pages/MyWorkPage.test.tsx:20-190 (mock setup pattern)
client/src/features/my-work/MyWorkHeader.tsx, MyWorkPageView.tsx
client/src/features/my-work/myWorkSourceNavigation.ts:18-35,118-135
T4: MyWorkNewTaskDialog.

## WHY THIS APPROACH
Complexity: standard
Justification: cross-unit wiring (page, dialog, data loader, navigation guard). This is the Rule 6 integration verification.

## SANDWICH CONTEXT
[CRITICAL: creating must never call attemptSwitchWorkspace. Only the explicit Open action may, through the existing guard.]
You are wiring the New-task dialog into the My Work page.
Spec: docs/pocket/spec/2026-12-05-user-workspace-separation/my-work-cross-workspace-create.md
Design decision: Option A
Files in scope: MyWorkHeader.tsx, MyWorkPageView.tsx, myWorkSourceNavigation.ts, features/my-work/index.ts, pages/MyWorkPage.tsx, pages/MyWorkPage.newTask.test.tsx.
Available after: T4
Architecture rule: modified files stay at or under 300 lines. The page imports features/my-work via index.ts only.
[RESTATE: workspace switching happens only on explicit Open, via the existing guard.]

## DELIVERABLE
Given a created item, Then the My Work list refreshes and shows it, and the active workspace is unchanged (S2).
Given Open is clicked, Then the guarded switch and navigation happen (S3b).
Given filters exclude the item, Then the dialog receives `view` and shows the note (S14).
Given no memberships, Then New task is disabled (S17).
[must-not] Given create success, the page must NOT call attemptSwitchWorkspace.
Format: DONE | DONE_WITH_CONCERNS | NEEDS_CONTEXT | BLOCKED

## QUALITY BAR
Must-have: tests first. The existing MyWorkPage.test.tsx and my-work tests stay green. The type widening is backward compatible.
Must-not-have: server changes, switcher changes, toast changes.
Open question risks: the guarded-navigation hook cannot accept a Pick without behavior change → NEEDS_CONTEXT.
Rollback note: revert the wiring commit to remove the entry point. The other files are inert.
Red flags: MyWorkPageView exceeds 300 lines → extract the dialog-open state into a small hook in the same task, as a separate refactor commit.

## STOP CONDITIONS
Done when: both cycles pass, and the full client suite, `npm run typecheck`, `make check` and `npm run check:mutation-routing` are clean.
Uncertain when: page tests require mocking `features/my-work` exports beyond the existing `useDelayedLoading` wrapper.
Escalate when: navigation requires changing WorkspaceContext.

---

## Plan Summary

| Task | Name | Depends | Complexity | Key Verification |
|------|------|---------|------------|-----------------|
| T1 | Defaults and remembered target | prereq | lightweight | remembered → active → first; first non-done column |
| T2 | Error and visibility classifiers | prereq | lightweight | 409/400/404-column/404/network kinds; hidden-by-view |
| T3 | Form state and submit hooks | T1, T2 | standard | creator in assigneeIds; no statusId; lock; S10 recheck |
| T4 | New-task dialog UI | T3 | standard | defaults render; disabled states; success panel |
| T5 | Page wiring and guarded Open | T4 | standard | list refresh, no workspace switch; guarded Open |
