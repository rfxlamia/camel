# Hotfix Loop — #602 local Planning follow-up 1.2 (task drawer #600)
Branch main local. Baseline 04dde0f8. Education implement-by-agent. Sync off. User approved batch through stage 1.2, 16 files, 3 chunks (6 maximum), 12 subagents. No publication.
advisor approval: independent reviewer approved, preserve empty link creation and #estimate focus.

## Acceptance criteria (frozen 2026-12-27)
| AC | Statement | Status | Completes |
|---|---|---|---|
| AC1 | Planning, Board, List, Timeline, Overview, Reports. Keep initial selection and saved choices. | PASS 7c16a87b | C1 |
| AC2 | Properties with status, assignee, priority, estimate. Planning with explicit project, epic, sprint, phase. Schedule dates and progress, labels, compact board. Preserve editing, permissions and estimate entry. | PASS 2a23d433 | C2 |
| AC3 | Compact empty description and images, checklist before counted collapsible links, comments before initially folded Activity. | PASS bb6f6343 | C3 |

## Log
### C1 DONE 7c16a87b approved round 1
- Reorder PROJECT_VIEW_OPTIONS in projectViewPrefs.ts to Planning, Board, List, Timeline, Overview, Reports.
- Keep existing view resolution, URLs and saved settings untouched.
- Update TrackerProjectToolbar and TrackerProjectPage order assertions, run focused suites and make check.
make test-focused WORKSPACE=client FILE=<suite> and make check
 ✓ src/features/tracker/TrackerProjectToolbar.test.tsx (5 tests) 34ms
      Tests  5 passed (5)
 ✓ src/pages/TrackerProjectPage.test.tsx (196 tests) 7130ms
      Tests  196 passed (196)
Feature module check passed.
### C2 DONE 2a23d433 approved round 1
- Compose TrackerProperties slots from TrackerDetailRail for Properties (status, assignee, priority, estimate), Planning (label project, epic, sprint, phase), Schedule, labels, compact TrackerDetailBoardInfo then metadata. Preserve subtask inheritance and archived permissions.
- In TaskDetail pass board info and an estimate portal target into rail, use TaskBreakdown to render existing TaskEstimate into it preserving revision, #estimate focus and no-card-lease behavior. Adapt narrow wrapping.
- Assert grouping and order in layout/TaskDetail.test and run focused task/estimate suites, typecheck and check.
make test-focused WORKSPACE=client FILE=<suite> and make check
 ✓ src/layout/TaskDetail.test.tsx (80 tests) 2507ms
      Tests  80 passed (80)
 ✓ src/layout/TaskDrawer.test.tsx (27 tests) 568ms
      Tests  27 passed (27)
 ✓ src/features/tracker/TaskBreakdown.test.tsx (5 tests) 89ms
      Tests  5 passed (5)
 ✓ src/features/tracker/TaskEstimate.test.tsx (20 tests) 182ms
      Tests  20 passed (20)
 ✓ src/features/tracker/assigneeMarks.test.tsx (2 tests) 42ms
      Tests  2 passed (2)
Feature module check passed.
Ardia prdemo PD-5: rail width 263px, no horizontal overflow. Focus test covers #estimate. Typecheck passed.
### C3 DONE bb6f6343 approved round 1
- Shrink empty TaskDraftFields description while keeping autoGrow. In TaskDetail fold Activity initially with native details.
- In TrackerDependencies provide counted disclosure for linked tasks with zero-state Add available when expanded, ensure errors visible.
- In SubtaskCardSections place checklist before linked tasks via slot and compact Images when empty keeping direct upload and comments, preserve Board panel.
- Verify in TaskDetail.test and focused dependency and attachment suites plus make check.
make test-focused WORKSPACE=client FILE=<suite> and make check
 ✓ src/layout/TaskDetail.test.tsx (81 tests) 1849ms
      Tests  81 passed (81)
 ✓ src/features/tracker/TrackerDependencies.test.tsx (24 tests) 202ms
      Tests  24 passed (24)
 ✓ src/features/board/SubtaskCardSections.test.tsx (5 tests) 85ms
      Tests  5 passed (5)
 ✓ src/features/board/CardAttachments.test.tsx (10 tests) 82ms
      Tests  10 passed (10)
 ✓ src/layout/TaskDrawer.test.tsx (27 tests) 535ms
      Tests  27 passed (27)
Feature module check passed.
Ardia prdemo PD-5: description 28px, Linked tasks (0) and Activity closed, click opened only Linked tasks. Status choices inside viewport. Typecheck passed.

### C4 DONE f79fb452, advances AC2 and AC3, approved round 1
User amendment: “Setuju, naikkan jadi 17 file dan lanjut sampai verifikasi selesai”. Limit now 17 files, other limits unchanged.
Focused repro: Unable to find an element with the text: Pick a name. 1 failed | 2 passed (3).
- Update only the SubtaskCardSections mock in TaskDetail.archived.test.tsx to render children alongside the section marker.
- Expand Linked tasks (1) before checking the archived link and keep all read-only assertions.
- Verify with make test-focused for the archive suite, make check, typecheck and full gate.
make test-focused WORKSPACE=client FILE=src/layout/TaskDetail.archived.test.tsx, make check and make typecheck
      Tests  3 passed (3)
Feature module check passed.

## Verification at 5f57c584 (test change f79fb452)
AC1 MET, AC2 MET, AC3 MET. Code review PASS. Note: the existing attachment test checks screen-reader text without asserting its visual hiding.
make test-gate, make build, make typecheck, make check and make test-focused WORKSPACE=client FILE=<suite>
~~~
      Tests  2069 passed | 93 skipped (2162)
      Tests  4380 passed (4380)
✓ built in 1.80s
Feature module check passed.
 ✓ src/features/tracker/TrackerProjectToolbar.test.tsx (5 tests) 32ms
 ✓ src/pages/TrackerProjectPage.test.tsx (196 tests) 7560ms
 ✓ src/layout/TaskDetail.test.tsx (81 tests) 1744ms
 ✓ src/layout/TaskDrawer.test.tsx (27 tests) 482ms
 ✓ src/features/tracker/TaskBreakdown.test.tsx (5 tests) 79ms
 ✓ src/features/tracker/TaskEstimate.test.tsx (20 tests) 159ms
 ✓ src/features/tracker/assigneeMarks.test.tsx (2 tests) 37ms
 ✓ src/features/tracker/TrackerDependencies.test.tsx (24 tests) 216ms
 ✓ src/features/board/SubtaskCardSections.test.tsx (5 tests) 86ms
 ✓ src/features/board/CardAttachments.test.tsx (10 tests) 111ms
 ✓ src/layout/TaskDetail.archived.test.tsx (3 tests) 160ms
~~~
BLOCKED at 17 files, 4 chunks, 8 agents. Medium E2E finding: scripts/e2e/timeline.e2e.mjs:507,517-537 calls pickLink after showTask without opening the collapsed section. Ardia prdemo snapshot -i on PD-5 shows only LINKED TASKS (0) expanded=false. After expanding, Add task that blocks this one and Add task this one blocks appear. Full Timeline E2E not run. Updating this script needs approval for file 18. No publication.

### C5 approved round 1 (hardening, completes —, advances —)
User: “Setuju, naikkan jadi 18 file dan lanjut sampai verifikasi selesai”. Previous file limit resolved. Independent timeline12 APPROVED, wait for count and run full Timeline file.
- In scripts/e2e/timeline.e2e.mjs showTask, wait for the requested task then expand its Linked tasks disclosure if closed before accessing link actions.
- Keep link creation, cycle rejection and conflict assertions intact for both tasks. No product changes.
- Run Timeline E2E in isolation, make check, focused dependencies and full gate.

C5 DONE 623c7a23. npm run test:e2e in temporary runner with Timeline only, detached client/server at 5c3904c7, isolated PostgreSQL and Redis. make test-focused WORKSPACE=client FILE=src/features/tracker/TrackerDependencies.test.tsx and make check passed.
~~~
✔ linking A to B to C refuses C to A and shows a date conflict (2494.2455ms)
ℹ pass 6
ℹ fail 0
      Tests  24 passed (24)
Feature module check passed.
~~~

## Final verification 5a0eafba (last code 623c7a23)
Resolved the 17-file stop. 18 files, 5 chunks, 10 reviewers/agents. Local main only.
Independent finalaudit12 PASS. AC1 MET navigation and saved choices, AC2 MET property hierarchy and editing, AC3 MET compact sections and disclosure. C5 Timeline 6/6. Earlier code review and hunt retained as required.
First make test-gate hit the intermittent cards-version.validation DELETE 404 vs 400 (flake tracking #321). make test-focused WORKSPACE=server FILE=src/modules/board/cards-version.validation.test.ts and full retry passed unchanged.
make test-gate, make build, make typecheck, make check, git diff --check and 11 focused client suites passed.
~~~
/tmp/final12server:      Tests  2 passed (2)
/tmp/final12gate:      Tests  2069 passed | 93 skipped (2162)
/tmp/final12gate:      Tests  4380 passed (4380)
✓ built in 1.90s
Feature module check passed.
 ✓ src/features/tracker/TrackerProjectToolbar.test.tsx (5 tests) 33ms
 ✓ src/pages/TrackerProjectPage.test.tsx (196 tests) 7235ms
 ✓ src/layout/TaskDetail.test.tsx (81 tests) 1785ms
 ✓ src/layout/TaskDrawer.test.tsx (27 tests) 479ms
 ✓ src/features/tracker/TaskBreakdown.test.tsx (5 tests) 83ms
 ✓ src/features/tracker/TaskEstimate.test.tsx (20 tests) 163ms
 ✓ src/features/tracker/assigneeMarks.test.tsx (2 tests) 38ms
 ✓ src/features/tracker/TrackerDependencies.test.tsx (24 tests) 297ms
 ✓ src/features/board/SubtaskCardSections.test.tsx (5 tests) 100ms
 ✓ src/features/board/CardAttachments.test.tsx (10 tests) 84ms
 ✓ src/layout/TaskDetail.archived.test.tsx (3 tests) 165ms
~~~
