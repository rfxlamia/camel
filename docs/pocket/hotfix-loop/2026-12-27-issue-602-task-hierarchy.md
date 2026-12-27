# Hotfix Loop — #602 local Planning follow-up 1.2 (task drawer #600)
Branch main local. Baseline 04dde0f8. Education implement-by-agent. Sync off. User approved batch through stage 1.2, 16 files, 3 chunks (6 maximum), 12 subagents. No publication.
advisor approval: independent reviewer approved, preserve empty link creation and #estimate focus.

## Acceptance criteria (frozen 2026-12-27)
| AC | Statement | Status | Completes |
|---|---|---|---|
| AC1 | Planning, Board, List, Timeline, Overview, Reports. Keep initial selection and saved choices. | PASS 7c16a87b | C1 |
| AC2 | Properties with status, assignee, priority, estimate. Planning with explicit project, epic, sprint, phase. Schedule dates and progress, labels, compact board. Preserve editing, permissions and estimate entry. | FAILING | C2 |
| AC3 | Compact empty description and images, checklist before counted collapsible links, comments before initially folded Activity. | FAILING | C3 |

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
### C2 IN_PROGRESS approved round 1
- Compose TrackerProperties slots from TrackerDetailRail for Properties (status, assignee, priority, estimate), Planning (label project, epic, sprint, phase), Schedule, labels, compact TrackerDetailBoardInfo then metadata. Preserve subtask inheritance and archived permissions.
- In TaskDetail pass board info and an estimate portal target into rail, use TaskBreakdown to render existing TaskEstimate into it preserving revision, #estimate focus and no-card-lease behavior. Adapt narrow wrapping.
- Assert grouping and order in layout/TaskDetail.test and run focused task/estimate suites, typecheck and check.
