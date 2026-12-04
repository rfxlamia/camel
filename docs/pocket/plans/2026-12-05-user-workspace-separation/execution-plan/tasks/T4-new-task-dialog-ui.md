# Task T4 — New-task dialog UI

**Phase:** 1
**Depends:** T3
**Source plan:** ../../execution-plan.md

---

### Pocket Packet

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
