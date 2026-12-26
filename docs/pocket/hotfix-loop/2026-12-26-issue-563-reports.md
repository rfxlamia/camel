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
| AC1 | **Project → Overview** shows the description, owner, members, dates, activity and progress, with Epic, sprint and phase summaries that link to their detail. A summary without data is left out or shows an empty state. | FAILING | — |
| AC2 | **Project → Reports** shows flow, workload, delivery and schedule of that project together, with links to the underlying items. Its numbers match the local summaries because they use the same calculations. | FAILING | — |
| AC3 | **Workspace → Team** holds Members, Workload and Availability across projects. | FAILING | — |
| AC4 | Parts that depend on sprint planning or time estimates are hidden while the setting is off. Sprint history stays readable whenever it exists. | FAILING | — |
| AC5 | The new project views have their own link and take part in the shared default and the remembered view of #471. Existing links keep working. | FAILING | — |
| AC6 | Permissions stay as they are, enforced by the server. | FAILING | — |

Source for each row is the corresponding #563 checkbox. Exercise Overview details and missing data, Team across projects, Reports parity against Planning, Timeline and Dashboard in continuous and sprint projects, disabled settings with history, URL/default/memory and old links, plain member reads and refused writes.

## Chunks

| ID | Scope | Completes | Advances | Status | SHA |
|---|---|---|---|---|---|
| C1 | Shared Reports default on server | — | AC5, AC6 | DONE | 52746084 |
| C1b | Project flow history | — | AC2, AC6 | DONE | 567f643e |
| C2a | Reports navigation and items | — | AC2, AC5 | DONE | f93fcff8 |
| C2b | Flow and workload | — | AC2, AC6 | TODO | — |
| C3 | Delivery and schedule | — | AC2, AC4, AC6 | TODO | — |
| C4 | Cross-view regression coverage and verification | AC1–AC6 | — | TODO | — |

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
