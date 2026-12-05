# Task T2 — Create-outcome error and visibility classifiers

**Phase:** 1
**Depends:** none
**Source plan:** ../../execution-plan.md

---

### Pocket Packet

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
