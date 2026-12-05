# Task T1 — New-task defaults and remembered target

**Phase:** 1
**Depends:** none
**Source plan:** ../../execution-plan.md

---

### Pocket Packet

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
