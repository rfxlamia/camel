# Hotfix Loop — #602 Planning refinement, stage 1

- Issue: #602 (local follow-up only). User approved a collapsible panel over the original sidebar constraint.
- Branch: main local, baseline 120f322e. Education: implement-by-agent. Sync: off.
- Pacing: batch C1–C3 authorized 2026-12-27 then visual checkpoint. 12 files including ledger, 3 chunks (6 worst case), 12 subagents maximum.
- advisor approval: independent intake approved, verify 100 epics, stable list, filters and progress.

## Acceptance Criteria (frozen 2026-12-27)

| AC | Statement | Status | Evidence |
|---|---|---|---|
| AC1 | Wide collapsible Epic panel with bounded list, project progress, shared filters and New epic. Keep searchable picker at narrow widths. | PASS | 25612cab (see log) |
| AC2 | Running first, upcoming then explained Backlog, correct history-only empty message. | PASS | 2cd03439 (see log) |
| AC3 | Initially collapsed counted Planning history when present. Keep full Reports. | PASS | 9cf4391a (see log) |

## Chunks

| Chunk | Advances | Completes | Status |
|---|---|---|---|
| C1 | — | AC1 | DONE 25612cab |
| C2 | — | AC2 | DONE 2cd03439 |
| C3 | — | AC3 | DONE 9cf4391a |

## Log

### C1 approved round 1, test first including keyboard focus
- Add PlanningEpicPanel beside TrackerPlanningPanel content on wide containers only. Keep toolbar picker at every width.
- Bound the scrolling list, collapse to a toggle without remounting tasks, use existing filter.toggle/clear and rollup for project progress.
- Open existing creation dialog via New epic, restore focus to initiator. Keep loading/error paths.
- Test large list, shared filter, collapse and creation with focused tests and make check.
Verified at 25612cab
~~~
test:      Tests  25 passed (25)
check:Feature module check passed.
~~~
make test-focused WORKSPACE=client FILE=src/features/tracker/TrackerPlanningPanel.test.tsx and make check.

### C2 approved round 1, test first and retain Running
- In TrackerSprintsPanel display running before planned preserving planned order and existing lifecycle actions.
- In TrackerPlanningGroupHeading distinguish running, upcoming and Backlog with labels and explain unscheduled tasks.
- With ended history but no open sprints say No active sprint instead of No sprints yet.
- Cover grouping and empty message via focused tests and make check.
Verified at 2cd03439
~~~
test:      Tests  39 passed (39)
test:      Tests  49 passed (49)
check:Feature module check passed.
~~~
make test-focused WORKSPACE=client FILE=src/features/tracker/{TrackerSprintsPanel,TrackerPlanningGroups}.test.tsx (separately) and make check. Scoped sprint permission assertion to New sprint after it matched New epic.

### C3 approved round 1, test first including disabled planning
- Wrap TrackerEndedSprints only inside TrackerPlanningPanel in native details with Sprint history count, initially collapsed.
- Hide disclosure without ended sprints. Preserve complete history and unchanged ProjectReports.
- Test disclosure and reports history via focused tests and make check.

### H1 approved round 1, advances AC2, DONE 3f523279
C3 verification found C2 after commit exceeded FM-RULE-3 (306 lines). C3 paused for H1.
- Extract open sprint ordering to sprintPlanning.ts, return running then planned groups with stable filter passes.
- In TrackerSprintsPanel use the helper when enabled, preserving the disabled path and lifecycle actions, bring file to <=300 lines.
- Run TrackerSprintsPanel and sprintPlanning focused tests, make check and typecheck.
make test-focused WORKSPACE=client FILE=src/features/tracker/TrackerSprintsPanel.test.tsx and sprintPlanning.test.ts separately, make check, make typecheck
      Tests  39 passed (39)
      Tests  1 passed (1)
Feature module check passed.
### C3 resumed
Verified at 9cf4391a
~~~
test:      Tests  10 passed (10)
test:      Tests  8 passed (8)
test:      Tests  25 passed (25)
test:      Tests  39 passed (39)
test:      Tests  49 passed (49)
check:Feature module check passed.
~~~
make test-focused WORKSPACE=client FILE=src/features/tracker/<suite>.test.tsx per TrackerEndedSprints, ProjectReports, TrackerPlanningPanel, TrackerSprintsPanel and TrackerPlanningGroups. make check passed.
Ardia prdemo project, no sprints: collapsed panel, opened New epic, Escape restored focus. At 375px project width panel hidden, filter width 107px, scroll width 375px.

### H2 approved round 1, advances AC1, DONE d31225ee
Full gate: 3 failed | 4366 passed. Multiple buttons named New epic.
- Scope the Planning pick helper to the Filter by epic dialog using within before selecting the requested button.
- Preserve assertions for create, edit and project switching, with no production changes.
- Verify via focused TrackerProjectPage, make check and full gate.
make test-focused WORKSPACE=client FILE=src/pages/TrackerProjectPage.test.tsx and make check
      Tests  196 passed (196)
Feature module check passed.

## Local stage 1 audit at 7c7000fe (last implementation d31225ee)
5 chunks, 10 files, 9 independent agents. AC1 MET, AC2 MET, AC3 MET.
Review PASS, no blocking findings. Notes: grouping by Epic repeated for drawer and panel, collapse test could assert hidden controls directly. Proactive hunt found no confirmed bug.
make test-gate, make build, make check and make test-focused WORKSPACE=client FILE=src/features/tracker/<suite>.test.tsx in order TrackerPlanningPanel, TrackerSprintsPanel, TrackerPlanningGroups, TrackerEndedSprints, ProjectReports
~~~
      Tests  2069 passed | 93 skipped (2162)
      Tests  4369 passed (4369)
      Tests  25 passed (25)
      Tests  39 passed (39)
      Tests  49 passed (49)
      Tests  10 passed (10)
      Tests  8 passed (8)
✓ built in 1.30s
Feature module check passed.
~~~
Local main checkpoint only. No publication. Await visual feedback.
