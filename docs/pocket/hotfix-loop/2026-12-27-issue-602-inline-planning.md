# Hotfix Loop — #602 Planning refinement 1.1
Branch main local. Baseline 5c31fb25. Sync off. Education implement-by-agent. Approved batch 3 chunks (6 max), 14 files including ledger, 12 subagents maximum. Checkpoint without remote publication.
advisor approval: independent intake approved, preserve focus and distinguish filter from empty.

## Acceptance criteria (frozen 2026-12-27)
| AC | Statement | Status | Completes |
|---|---|---|---|
| AC1 | Empty Backlog shows Add unscheduled task, drop hint during drag. Preserve movement and filtered state. | PASS e1f46772 | C1 |
| AC2 | Compact status icon with tooltip, direct status and searchable assignee choices saved via existing APIs. Non-control area opens task. | PASS e18bb752 | C2 |
| AC3 | Inline estimate presets/custom with permissions and existing estimate rules. No drawer from editors. | PASS bfed99fb | C3 |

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
### C2 DONE e18bb752, approved round 1
- In TrackerPlanningPanel provide workspace, members, reload and status options to Planning rows via a small local context.
- In TrackerPlanningRow shrink status column, use standalone TrackerPropertyPicker controls with icon tooltip and searchable assignees next to stretched task link. Preserve move/menu and avoid nested controls.
- Save via updateWorkItemStatus/updateWorkItem versioned, guard pending writes, toast errors and refresh. Respect archived state.
- Test selection, multiple assignees, keyboard escape and link separation in TrackerPlanningGroups.test with make check.
make test-focused WORKSPACE=client FILE=src/features/tracker/<suite>.test.tsx and make check
 ✓ src/features/tracker/TrackerPlanningGroups.test.tsx (52 tests) 3016ms
      Tests  52 passed (52)
 ✓ src/features/tracker/TrackerPlanningPanel.test.tsx (25 tests) 904ms
      Tests  25 passed (25)
 ✓ src/features/tracker/TrackerSprintsPanel.test.tsx (39 tests) 785ms
      Tests  39 passed (39)
Feature module check passed.
Ardia prdemo: status showed Search statuses with 5 options, Escape restored Status PD-5. Assignee showed Search members, title opened ?view=planning&task=PD-5. No write.
### C3 DONE bfed99fb, approved round 1
- Add PlanningEstimate trigger and anchored popover via useAnchoredPopover, replacing #estimate navigation in TrackerPlanningRow for set and unset values.
- Lazy load useItemEstimate. Offer searchable TrackerPropertyPicker presets and custom hours/minutes via existing EstimateTimeFields per editable person, respect manager/self, archived, unassigned and subtask cases.
- Save via existing saveEstimatePart with from and reload, show refusals. Preserve existing task link outside controls.
- Test presets/custom, refusal, permissions, no drawer via TrackerPlanningGroups.test and make check.
make test-focused WORKSPACE=client FILE=src/features/tracker/<suite>.test.tsx and make check
 ✓ src/features/tracker/TrackerPlanningGroups.test.tsx (56 tests) 3004ms
      Tests  56 passed (56)
 ✓ src/features/tracker/TrackerPlanningPanel.test.tsx (25 tests) 620ms
      Tests  25 passed (25)
 ✓ src/features/tracker/TrackerSprintsPanel.test.tsx (39 tests) 713ms
      Tests  39 passed (39)
Feature module check passed.
Scope: three approved chunks. All three ACs passed targeted tests. make typecheck passed.

### C4 DONE 4292a069, H1 approved round 1, advances AC2
Full gate: 11 failed | 4365 passed, missing PlanningFields during isolated dialog tests.
- Wrap the isolated TrackerSprintsPanel harness in TrackerSprintEndDialog.test.tsx in PlanningFields.Provider with its workspace, empty members and existing reload mock.
- Keep all dialog, live update and movement assertions intact, no production changes.
- Run focused dialog tests, make check and full test gate.
make test-focused WORKSPACE=client FILE=src/features/tracker/<suite>.test.tsx and make check
 ✓ src/features/tracker/TrackerSprintEndDialog.test.tsx (11 tests) 429ms
      Tests  11 passed (11)
Feature module check passed.

### C5 DONE d7a29cd0, H2 approved round 1, advances AC3
Audit 1 MET 3/3, review PASS two notes. Proactive Medium reproduced: second editor open after previous save false.
- In PlanningEstimate have close callback capture its rendered popover DOM identity at submit, only close/refocus on success when still the same mounted element, always reload. Add deferred-save regression to TrackerPlanningGroups.test.
- Address audit notes by separating accessible row values and verifying empty backlog click actually calls onAddTask in TrackerPlanningGroups.test.
- Verify probe, focused Planning suites, make check and full gate.
make test-focused WORKSPACE=client FILE=src/features/tracker/<suite>.test.tsx and make check
 ✓ src/features/tracker/TrackerPlanningGroups.test.tsx (58 tests) 3244ms
      Tests  58 passed (58)
 ✓ src/features/tracker/TrackerPlanningPanel.test.tsx (25 tests) 626ms
      Tests  25 passed (25)
 ✓ src/features/tracker/TrackerSprintsPanel.test.tsx (39 tests) 735ms
      Tests  39 passed (39)
 ✓ src/features/tracker/TrackerSprintEndDialog.test.tsx (11 tests) 421ms
      Tests  11 passed (11)
Feature module check passed.
Probe after fix: second editor open after previous save true. Focused regression before fix: 1 failed | 57 skipped. Typecheck passed.

## Final local checkpoint b0549e22 (code d7a29cd0)
Independent audit: AC1 MET, AC2 MET, AC3 MET. Review PASS. Both notes addressed in C5. 13 files, 5 chunks, 11 subagents. No publication.
One earlier server gate returned 404 instead of 400 on vocabulary validation. Existing #321, independent second opinion agreed. Isolated 48/48 passed and subsequent full gates passed without server changes.
make test-gate, make check, make build, make typecheck, make test-focused WORKSPACE=client FILE=src/features/tracker/<suite>.test.tsx
      Tests  2069 passed | 93 skipped (2162)
      Tests  4378 passed (4378)
Feature module check passed.
✓ built in 1.72s
 ✓ src/features/tracker/TrackerPlanningGroups.test.tsx (58 tests) 3619ms
 ✓ src/features/tracker/TrackerPlanningPanel.test.tsx (25 tests) 808ms
 ✓ src/features/tracker/TrackerSprintsPanel.test.tsx (39 tests) 924ms
 ✓ src/features/tracker/TrackerSprintEndDialog.test.tsx (11 tests) 483ms
