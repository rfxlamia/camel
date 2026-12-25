# Hotfix Loop — #563: Project Overview

- Issue: https://github.com/rfxlamia/camel/issues/563 (epic #238)
- Branch: feat/563-project-overview
- Baseline SHA: b4ecfd57
- Worktree: `.worktree/563-overview` (client http://localhost:5323, API 3151, own database `camel_kanban_563_overview`)
- Education: implement-by-agent (AGENTS.md has no `## Pocket Education` section; guard skipped)
- Sync: off (AGENTS.md default)
- Pacing: batch through all chunks (authorized 2026-12-26 by the standing loop rule)
- Schema: widen `default_view` to include `overview`, and add `description`. No `reports` value in this loop.
- Collision watch: `TrackerProjectPage.tsx` gains only the overview branch. One new export in `client/src/features/tracker/index.ts` (#556 also adds an export there). Do not edit worktrees `556-convert-type` or `472-workflow-part2`.

Out of this loop, still open on #563: Project → Reports, burndown charts, trend charts, baseline comparison, and the `reports` value of the shared default. The PR says `Refs #563`.

## Acceptance Criteria (frozen 2026-12-26)

Advisor round 1 returned the description, members, and activity decisions. The user chose: add a description column; members are the project's assignees; activity is stored events. Advisor round 2 returned only the two locks below. User confirmation after those two returns: "Ya, lanjut".

| AC | Statement | Status | Evidence |
|----|-----------|--------|----------|
| AC1 | Choosing Overview puts `view=overview` in the address bar and remembers it for that user, workspace, and project. An explicit `?view=overview` wins over memory and the shared default. With no query and no memory, `defaultView` overview opens Overview. A remembered overview opens when the shared default is list. An explicit `?view=board` opens Board when memory and the shared default are overview. `?view=list`, `?view=timeline`, and `?view=planning` still open those views. An unknown `?view=` still falls through as #471 does. The settings control lists Overview. On Overview the toolbar does not show the epic filter, the sprint filter, or Add task. | FAILING | — |
| AC2 | An Owner, Admin, or Project Manager can PATCH the shared default to overview and the row stores overview. A plain member's PATCH is 403 and the row is unchanged. A value other than board, list, timeline, planning, or overview is 400. NULL still serializes as list. Creating a project still stores timeline. On a database that already has the old check, applying the schema once makes overview a legal value and leaves every stored `default_view` unchanged. Applying it again changes nothing. | PASS | `RUN_INTEGRATION=1 make test-focused` settings file 49 passed (Overview owner/admin/manager 200, member 403, calendar 400, new project timeline, NULL stays list); full-migration file 6 passed (old check replaced, description `''` then `'Keep'` survives a rerun, constraint oid unchanged) @ 48528bf0 |
| AC3 | `tracker_projects.description` is TEXT NOT NULL DEFAULT ''. Projects that existed before the column read as ''. Applying the schema again does not change a stored description. The project JSON includes `description`. Overview shows that text when it is not empty, and shows an empty state when it is. It does not add any other project column. | FAILING | — |
| AC4 | A manager saves a description on the existing project PATCH together with the current name and version. The stored description is the trimmed value from `validateCardDescription`, including "". The version increments and the update is still recorded with `recordProjectActivity`. A stale version returns 409 and the description stays. A member receives the existing rename 403 and nothing changes. A string longer than 10000 characters is rejected and nothing changes. A PATCH that omits `description` leaves the stored description unchanged. The editor is shown only when `canManage` is true. A member still sees the text or the empty state. | FAILING | — |
| AC5 | Overview shows start and end dates when either is set, and omits that region when both are null. It lists Project Managers by display name, or an empty state when there are none. It lists each assignee of the project's loaded items once, by display name, using the items from before the epic and sprint filters, or an empty state when there are none. Progress is `rollup()` from `client/src/shared/trackerRollup.ts` on those same unfiltered items, drawn with `TrackerProgressBar`. No tasks shows that function's no-tasks result. No second progress formula is added. | FAILING | — |
| AC6 | Each epic summary shows its key, title, and `rollup()` of its items, and links to `?view=list&epic=<id>`. Each phase summary shows its name, its dates when set, and `rollup()` of its items, and links to `?view=timeline`. Items are the unfiltered project items. When there are no epics, that group is absent. When there are no phases, that group is absent. | FAILING | — |
| AC7 | When sprint planning is on and a sprint is running, Overview renders the existing `TrackerSprintReport` for that sprint and does not reimplement its figures. Effort stays hidden when the report's effort is null. When sprint planning is on, each planned sprint is a name linking to `?view=planning`, and no planned sprint renders `TrackerSprintReport`. When sprint planning is off, the running report and the planned names are absent. When ended sprints exist, each name links to `?view=planning`, including while sprint planning is off. When there is no running, planned, or ended sprint to show, the sprint group is absent. Overview does not mount burndown, trend, or baseline comparison components. | FAILING | — |
| AC8 | GET `/workspaces/:workspaceId/tracker/projects/:projectId/activity` returns stored `card_events` for that live project, newest first, limited like the existing activity feed. A row is included when its card's `project_id` is the project, or when its payload `projectId` is the project, or when the card is a subtask whose parent task is in the project (`cards_subtask_shape` forces a subtask's `project_id` to NULL). Rows for any other project are absent. A member who can open the project can read it. An unknown or deleted project in this workspace is 404. Overview lists those events and shows an empty state when there are none. The read computes no health, rollup, burndown, trend, or baseline figure. | FAILING | — |
| AC9 | `TrackerProjectPage` gains only the overview branch. `ProjectOverview` is exported from the tracker barrel and imported from there. The page adds no mutation besides the description save in AC4. Permissions for that save stay the existing project-manager check. | FAILING | — |

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | Schema check includes overview; description column default ''; settings zod accepts overview | AC2 | AC3 | DONE | 48528bf0 |
| C2 | Serialize description; PATCH uses validateCardDescription; omitting description changes nothing | — | AC3, AC4 | TODO | — |
| C3 | Overview view option, remembered view, settings control, toolbar hides filters and Add task | AC1 | — | TODO | — |
| C4 | Overview facts: dates, managers, assignees, description text, rollup progress; page branch and barrel export | AC3, AC5 | AC9 | TODO | — |
| C5 | Description editor only when canManage, through the existing project update | AC4, AC9 | — | TODO | — |
| C6 | Epic and phase summaries and absent groups | AC6 | — | TODO | — |
| C7 | Sprint summary via TrackerSprintReport and name links | AC7 | — | TODO | — |
| C8 | Project activity GET and the Overview list. Split if the plan exceeds 5 bullets | AC8 | — | TODO | — |

## Coverage

| AC | Advanced by | Completed by |
|----|-------------|--------------|
| AC1 | — | C3 |
| AC2 | — | C1 |
| AC3 | C1, C2 | C4 |
| AC4 | C2 | C5 |
| AC5 | — | C4 |
| AC6 | — | C6 |
| AC7 | — | C7 |
| AC8 | — | C8 |
| AC9 | C4 | C5 |

## Log

- 2026-12-26 User: owner is the existing Project Managers. Widen `default_view` so Overview can be the shared default. Description is a new column. Members are assignees of the project's items. Activity is stored events.
- 2026-12-26 Advisor round 2 returned only two locks. User: "Ya, lanjut". A subtask event belongs to the project when its parent task does. A PATCH that omits `description` leaves the stored text unchanged.
- 2026-12-26 Batch run recorded. Sync off. Education guard skipped.
- 2026-12-26 C1 plan reviewed (APPROVED, no CRITICAL). Warnings applied: the migration test drops `description` first, asserts `is_nullable = NO`, and checks the constraint oid is unchanged on the second apply; settings cases expect 200 and `defaultView: overview`; creation still stores timeline and NULL still reads as list. Plan verbatim:
  - What: Let a project's shared default be overview, and add an empty description column. Replace `tracker_projects_default_view_check` only when its definition does not already mention overview. Add `description TEXT NOT NULL DEFAULT ''` with `IF NOT EXISTS`.
  - Where: `server/src/db/schema.sql`, `server/src/modules/tracker/tracker-project-settings.ts`, `server/src/modules/tracker/tracker-project-settings.integration.test.ts`, `server/src/db/full-migration.integration.test.ts`.
  - How: Update the inline `default_view` check to include overview, then a DO block drops `tracker_projects_default_view_check` and adds it again with board, list, timeline, planning, and overview when `pg_get_constraintdef` does not contain overview. The zod enum gains `"overview"`. This chunk does not serialize or PATCH description.
  - Test: Settings `it.each` for Owner, Admin, and a manager PATCHing `defaultView: "overview"`. Full-migration test replaces the check with the old four values, drops description, inserts `board`, applies the schema, expects `''`, sets `'Keep'`, inserts `overview`, applies again, and expects the same constraint oid plus `board`/`Keep` and `overview`/`''`. `make db-migrate` on the own database before the settings test. Then both focused files with `RUN_INTEGRATION=1`, then `make check`.
  - Edge: A second apply must not drop the check again. `SELECT *` equality in the settings suite stays valid. Do not require description on the settings PATCH.
- 2026-12-26 C1 red: settings Overview cases expected 200 and got 400; full-migration failed because `description` did not exist. After the schema and zod change, settings 49 passed and full-migration 6 passed. `make check` passed. C1 DONE 48528bf0.

## Amendments

- A1 2026-12-26 AC4 gained "A PATCH that omits `description` leaves the stored description unchanged." AC8 gained the parent-task rule for subtask events. User: "Ya, lanjut".
