# Hotfix Loop — #602 Planning refinement 1.1
Branch main local. Baseline 5c31fb25. Sync off. Education implement-by-agent. Approved batch 3 chunks (6 max), 14 files including ledger, 12 subagents maximum. Checkpoint without remote publication.
advisor approval: independent intake approved, preserve focus and distinguish filter from empty.

## Acceptance criteria (frozen 2026-12-27)
| AC | Statement | Status | Completes |
|---|---|---|---|
| AC1 | Empty Backlog shows Add unscheduled task, drop hint during drag. Preserve movement and filtered state. | PASS e1f46772 | C1 |
| AC2 | Compact status icon with tooltip, direct status and searchable assignee choices saved via existing APIs. Non-control area opens task. | FAILING | C2 |
| AC3 | Inline estimate presets/custom with permissions and existing estimate rules. No drawer from editors. | FAILING | C3 |

## Chunks and log
### C1 DONE e1f46772, approved round 1
- In TrackerPlanningGroups branch on empty unfiltered backlog, render compact Add unscheduled task inside existing drop area with focus target even if formerly collapsed.
- TrackerPlanningDrag provides active drag state styling for empty drop hint. Remove obsolete empty branch from TrackerPlanningTasks, retain filtered message.
- Test compact, filtered and move cases in TrackerPlanningGroups.test and adjust empty expectations in TrackerSprintsPanel.test, run focused tests and check.
make test-focused WORKSPACE=client FILE=src/features/tracker/<suite>.test.tsx and make check
 ✓ src/features/tracker/TrackerPlanningGroups.test.tsx (49 tests) 2706ms
      Tests  49 passed (49)
 ✓ src/features/tracker/TrackerSprintsPanel.test.tsx (39 tests) 741ms
      Tests  39 passed (39)
Feature module check passed.
### C2 IN_PROGRESS, approved round 1
- In TrackerPlanningPanel provide workspace, members, reload and status options to Planning rows via a small local context.
- In TrackerPlanningRow shrink status column, use standalone TrackerPropertyPicker controls with icon tooltip and searchable assignees next to stretched task link. Preserve move/menu and avoid nested controls.
- Save via updateWorkItemStatus/updateWorkItem versioned, guard pending writes, toast errors and refresh. Respect archived state.
- Test selection, multiple assignees, keyboard escape and link separation in TrackerPlanningGroups.test with make check.
