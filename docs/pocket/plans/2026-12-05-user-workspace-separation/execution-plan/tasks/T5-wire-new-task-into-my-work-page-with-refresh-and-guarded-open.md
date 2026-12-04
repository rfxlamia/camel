# Task T5 — Wire New task into My Work page with refresh and guarded Open

**Phase:** 1
**Depends:** T4
**Source plan:** ../../execution-plan.md

---

### Pocket Packet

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
