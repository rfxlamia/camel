# Hotfix Loop — #563 Project Reports

- Issue: https://github.com/rfxlamia/camel/issues/563
- Branch: wt/563-reports
- Baseline SHA: c1d777692e6883e4ae4e56e4889cab2041573811
- Education: implement-by-agent (no education heading)
- Sync: off
- Pacing: batch authorized by AGENTS.md, 2026-12-26. Draft CI only for full tests. No merge.
- Independent advisor approval: all six original criteria and browser checks covered. Include Deleted item regression.

## Acceptance Criteria (frozen 2026-12-26)

| AC | Statement | Status | Evidence |
|---|---|---|---|
| AC1 | **Project → Overview** shows the description, owner, members, dates, activity and progress, with Epic, sprint and phase summaries that link to their detail. A summary without data is left out or shows an empty state. | PASS | 3058b254 ProjectOverview 42 passed. Ardia: DW-7 → list&epic=63, Preparation → timeline, Launch week and Pilot → planning. |
| AC2 | **Project → Reports** shows flow, workload, delivery and schedule of that project together, with links to the underlying items. Its numbers match the local summaries because they use the same calculations. | PASS | 63f44e31 Reports 7 passed including item-only deletion. 3058b254 Reports 6 passed. Ardia: Launch 0 of 2 tasks done, 2 tasks today, 0 tasks done per sprint, DW-1 5 days later on both Timeline and Reports. Support 1 done, 4d, 2d on Dashboard and Reports, workspace WIP 1 = Launch 1 and Support 0. Team Launch 3, Support 2. |
| AC3 | **Workspace → Team** holds Members, Workload and Availability across projects. | PASS | 3058b254 TeamPage 6 passed. Ardia: Members, Workload, Launch 3, Support 2, Availability. |
| AC4 | Parts that depend on sprint planning or time estimates are hidden while the setting is off. Sprint history stays readable whenever it exists. | PASS | 3058b254 ProjectReports 6 passed. Support 33%, no sprint or estimate prompts. Pilot history read by member. |
| AC5 | The new project views have their own link and take part in the shared default and the remembered view of #471. Existing links keep working. | PASS | 3058b254 useProjectView 30 passed. Ardia: reopened /projects/134?view=reports. |
| AC6 | Permissions stay as they are, enforced by the server. | PASS | 3058b254 Settings 53 passed. Browser member PATCH /api/workspaces/1/tracker/projects/134/settings → 403. No Save baseline. |

Source for each row is the corresponding #563 checkbox. Exercise Overview details and missing data, Team across projects, Reports parity against Planning, Timeline and Dashboard in continuous and sprint projects, disabled settings with history, URL/default/memory and old links, plain member reads and refused writes.

## Chunks

| ID | Scope | Completes | Advances | Status | SHA |
|---|---|---|---|---|---|
| C1 | Shared Reports default on server | — | AC5, AC6 | DONE | 52746084 |
| C1b | Project flow history | — | AC2, AC6 | DONE | 567f643e |
| C2a | Reports navigation and items | — | AC2, AC5 | DONE | f93fcff8 |
| C2b | Flow and workload | — | AC2, AC6 | DONE | b8f36d45 |
| C3 | Delivery and schedule | — | AC2, AC4, AC6 | DONE | 7287b567 |
| C4 | Cross-view regression coverage and verification | AC1–AC6 | — | DONE | 3058b254 |
| C5 | Refresh after item-only changes | — | AC2 | DONE | 63f44e31 |

## Amendments

None.

## Log

- User approved latest main and atomic CHECK extension only.
- C1 APPROVED round 1. Both warnings applied (five-value migration, red/green integration tests). Reviewed plan (translated from Indonesian):
  - Add settings and migration integration tests for reports, member rejection and preservation of old defaults.
  - Expand tracker_projects.default_view CHECK atomically and idempotently in schema.sql.
  - Add reports to tracker-project-settings.ts validation and errors without changing authorization.
  - Run both focused suites against the isolated database and make check.

- C1 DONE 52746084. RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/db/full-migration.integration.test.ts → Tests  6 passed (6) (before: 1 failed). Same command FILE=src/modules/tracker/tracker-project-settings.integration.test.ts → Tests  53 passed (53) (before: expected 400 to be 200, expected 400 to be 403). make check → Feature module check passed.
- C1b added for user-authorized project_id capture on new periods only. APPROVED round 1. Apply both warnings (null ownership and route regression cases). Reviewed plan (English translation):
  - Test two projects, soft deletion, purge and legacy periods without a project.
  - Add a nullable card_flow_absences column and capture OLD.project_id in new trigger periods.
  - Scope readFlowTimeline to current ownership or last period after purge. Keep all periods together.
  - Validate optional projectId on /metrics and /metrics/history, preserving membership checks and unfiltered behavior.
  - Run focused metrics and migration tests and make check.
- C1b DONE 567f643e. RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/board/metrics-past.integration.test.ts → Tests  16 passed (16) (before: expected 400, got 200). Same command with src/modules/board/metrics.test.ts → Tests  21 passed (21), src/db/full-migration.integration.test.ts → Tests  6 passed (6). make check → Feature module check passed.
- C2 SPLIT into navigation and data. C2a APPROVED round 1. Apply both warnings on old links and narrow layouts. Reviewed plan (English translation):
  - Test Reports URLs, memory and defaults in useProjectView.
  - Register Reports in projectViewPrefs, hide task filters and allow narrow screens to scroll the choices.
  - Export ProjectReports through tracker and mount a small block in TrackerProjectPage.tsx with unfiltered project item links.
  - Run focused view tests and make check.
- C2a DONE f93fcff8. make test-focused WORKSPACE=client FILE=src/features/tracker/useProjectView.test.tsx → Tests  30 passed (30), before 3 failed. make check → Feature module check passed. ardia browse eval → width 375, doc 375, views 455. Reports pressed, links DW-1 DW-3 DW-5.
- C2b APPROVED round 1. Both warnings applied (scoped URLs and stale/empty/error tests). Reviewed plan (English translation):
  - Test flow figures, isolated workload, item links and failures in ProjectReports.test.tsx.
  - Add optional projectId to both boardApi metrics requests and export workloadApi through workload.
  - Show latest week and WIP as on Dashboard, reuse duration formatting and Team project buckets. Include assignees beside item links.
  - Refresh with project data, ignore stale responses and support retries.
  - Run focused Reports and API tests and make check.
- C2b verification exposed the cumulative 300-on-touch rule on the already oversized project page and TS2550 in the test. Prerequisite plan APPROVED round 1 (draft reviewed). Both warnings applied. User approved a single draft over 20 files and completing the running sprint link on Overview.
  - Extract state, restoration and persistence for collapsed phases to useCollapsedPhases in tracker.
  - Preserve project switches and rapid toggles. Replace Promise.withResolvers with a plain Promise.
  - Run page, Reports and API tests, make typecheck and make check on the cumulative diff.
- C2b corrective plan APPROVED round 1: 1. Verify failing old five-view expectations in TrackerProjectPage.test.tsx and TrackerProjectToolbar.test.tsx (1 failed each already). 2. Include Reports in exact expectations and both planning flag loops, verify Reports hides task filters. 3. Re-run both suites and make check.
- C2b DONE b8f36d45. make test-focused WORKSPACE=client FILE=src/features/tracker/ProjectReports.test.tsx → Tests  3 passed (3) (before: 3 failed). Same command src/api.test.ts → Tests  67 passed (67), src/pages/TrackerProjectPage.test.tsx → Tests  195 passed (195), src/features/tracker/TrackerProjectToolbar.test.tsx → Tests  5 passed (5). make check → Feature module check passed. make typecheck → tsc -p tsconfig.test.json --noEmit --incremental --tsBuildInfoFile typecheck.test.tsbuildinfo (exit 0).
- C3 APPROVED round 1. Apply warnings by excluding workspace capacity in Reports, preserving historical records while hiding live controls.
  - Test Delivery and Schedule for continuous flow, active sprint, planning-off history and Deleted item.
  - Pass the page sprint data to Reports. Use rollup, TrackerRunningSprintFigures and TrackerEndedSprints for progress, health, burndown, trends and history. Respect settings and handle sprint load failures.
  - Use formatDueRange and TrackerBaselines with the same unfiltered inputs as Timeline, plus Planning and Timeline links.
  - Run focused Reports, sprint and baseline tests, make typecheck and make check.
- C3 DONE 7287b567. make test-focused WORKSPACE=client FILE=src/features/tracker/ProjectReports.test.tsx → Tests  6 passed (6), before 3 failed. Same directory TrackerSprintReport 10 passed (10), TrackerSprintHealth 3 passed (3), TrackerSprintTrends 6 passed (6), TrackerBurndown 6 passed (6), TrackerEndedSprints 9 passed (9), TrackerBaselines 16 passed (16), trackerBaselineDiff 11 passed (11). make check → Feature module check passed. make typecheck → tsc -p tsconfig.test.json --noEmit --incremental --tsBuildInfoFile typecheck.test.tsbuildinfo (exit 0).
- C4 APPROVED round 1. Apply warnings: red/green Overview test, compare like scopes and verify server 403.
  - Add the running sprint link test in ProjectOverview.test.tsx, then link its name to Planning in ProjectOverview.tsx.
  - Recheck all six criteria with focused suites, make check, make typecheck and Ardia on Support and Launch, including plain member access.
  - Compare with Dashboard, Team, Planning and Timeline. Capture demo screenshots, open draft with Refs #563 for CI and independent audit.

- C4 DONE 3058b254. Red: Unable to find an accessible element with the role "link" and name "Sprint 1". Browser evidence in rows above. Focused output below. Commands: make test-focused WORKSPACE=client FILE=src/<file>, then RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/<name>.test.ts on own DB. Full suite reserved for draft CI.

```
features/tracker/ProjectOverview.test.tsx
      Tests  42 passed (42)
features/tracker/ProjectReports.test.tsx
      Tests  6 passed (6)
features/tracker/TrackerSprintReport.test.tsx
      Tests  10 passed (10)
features/tracker/TrackerSprintHealth.test.tsx
      Tests  3 passed (3)
features/tracker/TrackerSprintTrends.test.tsx
      Tests  6 passed (6)
features/tracker/TrackerBurndown.test.tsx
      Tests  6 passed (6)
features/tracker/TrackerEndedSprints.test.tsx
      Tests  9 passed (9)
features/tracker/TrackerBaselines.test.tsx
      Tests  16 passed (16)
features/tracker/TrackerProjectToolbar.test.tsx
      Tests  5 passed (5)
features/tracker/useProjectView.test.tsx
      Tests  30 passed (30)
features/tracker/trackerBaselineDiff.test.ts
      Tests  11 passed (11)
features/workload/TeamPage.test.tsx
      Tests  6 passed (6)
pages/TrackerProjectPage.test.tsx
      Tests  195 passed (195)
api.test.ts
      Tests  67 passed (67)
db/full-migration.integration
      Tests  6 passed (6)
modules/tracker/tracker-project-settings.integration
      Tests  53 passed (53)
modules/board/metrics-past.integration
      Tests  16 passed (16)
modules/board/metrics
      Tests  21 passed (21)
make check passed
make typecheck passed

```
- 9ce24076: merged origin/main 52ce04f9 (#559) without conflicts. Repeated the C4 output above plus tracker-purge-copies.integration.test.ts → Tests 10 passed (10). Draft CI 51964220347 ci-ok pass. AC audit 6 MET, code review PASS. Proactive hunt then found stale WIP and workload on item-only changes. Reproduced: node /tmp/563hunt/replay.cjs → 1 open · 1 in progress ... No items in this project yet. (exit 1). Reopened AC2.
- C5 APPROVED round 1, stable project reference per reviewer warning.
  - Test item changes with an unchanged project object, plus two weeks of data and latest durations.
  - Refresh Flow and Workload on projectItems changes in ProjectReports with existing stale response protection.
  - Add a ?view=reports page test and remove unused storage helper re-exports.
  - Repeat the repro, focused tests, type and rule checks, CI and audit.
- C5 DONE 63f44e31. node /tmp/563hunt/replay.cjs → 2 ... 0 in progress ... No assigned open items. (exit 0). make test-focused WORKSPACE=client FILE=src/features/tracker/ProjectReports.test.tsx → Tests  7 passed (7), before 1 failed. FILE=src/pages/TrackerProjectPage.test.tsx → Tests  196 passed (196). make check → Feature module check passed. make typecheck exit 0.

- Final code 63f44e31, verification HEAD 83cf8051. Repeated all C4 commands plus RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-purge-copies.integration.test.ts. All 520 passed. Ardia on the isolated stack, same two fixtures: Support reopened at /projects/134?view=reports with 1 done, 4d, 2d, 0 in progress, 2 open, 33%. Launch: On track, 0 of 2 tasks done, 2 tasks today, Pilot 0, DW-1 5 days later. Matched Dashboard, Planning, Timeline and Team as above. Plain member: Save baseline false, Pilot task Moved to No sprint, PATCH /api/workspaces/1/tracker/projects/134/settings 403. Overview links included /projects/133?view=planning for Launch week. Code reviewer rechecked only the correction: REVIEW: PASS. The three notes (page routing, latest duration assertions, storage exports) are addressed.

```
features/tracker/ProjectOverview.test.tsx
      Tests  42 passed (42)
features/tracker/ProjectReports.test.tsx
      Tests  7 passed (7)
features/tracker/TrackerSprintReport.test.tsx
      Tests  10 passed (10)
features/tracker/TrackerSprintHealth.test.tsx
      Tests  3 passed (3)
features/tracker/TrackerSprintTrends.test.tsx
      Tests  6 passed (6)
features/tracker/TrackerBurndown.test.tsx
      Tests  6 passed (6)
features/tracker/TrackerEndedSprints.test.tsx
      Tests  9 passed (9)
features/tracker/TrackerBaselines.test.tsx
      Tests  16 passed (16)
features/tracker/TrackerProjectToolbar.test.tsx
      Tests  5 passed (5)
features/tracker/useProjectView.test.tsx
      Tests  30 passed (30)
features/tracker/trackerBaselineDiff.test.ts
      Tests  11 passed (11)
features/workload/TeamPage.test.tsx
      Tests  6 passed (6)
pages/TrackerProjectPage.test.tsx
      Tests  196 passed (196)
api.test.ts
      Tests  67 passed (67)
db/full-migration.integration
      Tests  6 passed (6)
modules/tracker/tracker-project-settings.integration
      Tests  53 passed (53)
modules/board/metrics-past.integration
      Tests  16 passed (16)
modules/board/metrics
      Tests  21 passed (21)
make check passed
make typecheck passed
      Tests  10 passed (10)

```
- Final independent audit, 83cf8051 (last code 63f44e31), CI 51965742298 ci-ok pass, UI 51965742343 pass. AC1 MET Overview and links, AC2 MET shared calculations and item-only refresh, AC3 MET cross-project Team, AC4 MET flags and readable sprint history, AC5 MET URLs, memory, shared defaults and compatibility, AC6 MET server authorization. No closing keywords in commits. AUDIT: PASS. Draft only per user.
