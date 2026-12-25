# Hotfix Loop — #471: Open new projects on Timeline, with a shared default and a remembered view

- Issue: https://github.com/rfxlamia/camel/issues/471
- ADR: [project planning](../adr/2026-12-project-planning.md), "Entry view"
- Branch: feat/471-entry-view
- Baseline SHA: 4a719305
- Education: implement-by-agent
- Sync: off
- Pacing: batch run through all chunks (authorized 2026-12-25)

## Acceptance Criteria (frozen 2026-12-25)

A "project view" is Board, List, Timeline or Planning, the four views of the project page.

| AC | Statement | Status | Evidence |
|----|-----------|--------|----------|
| AC1 | Opening a project shows the first of: the view named by a valid `?view=`, the view remembered for this user, workspace and project, the project's shared default, Timeline. | FAILING | — |
| AC2 | The view a person last had on screen in a project is remembered in local storage per user, workspace and project. It survives a reload, does not apply to another project or another user, and never changes the shared default. An explicit link wins over it and over the shared default. Verified by a browser test with two projects and two accounts. | FAILING | — |
| AC3 | Owners, Admins and the project's managers can change the shared default (any of the four views) in Project settings. Other members see it read-only, and the server answers their change with 403. | FAILING | — |
| AC4 | A remembered, shared or linked view that is not an available project view (unknown value, unreadable storage) falls through to the next choice. | FAILING | — |
| AC5 | Every view has an explicit link: the view on screen is named in the URL (`?view=list` for List), also when it was picked by fallback, so a copied link opens the same view. | FAILING | — |
| AC6 | The Timeline of a project with no Tasks and no phases offers adding a first Task (every member) and a first phase (those who may manage the project). | FAILING | — |
| AC7 | After the migration, existing projects report List as their shared default with no stored row updated; projects created afterwards report Timeline and open on it; running the migration again on the populated database changes neither. | FAILING | — |

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | Schema column, creation, serialization and settings endpoint for the shared default | — | AC3, AC7 | DONE | 7becdcb8 |
| C2 | Client view resolution, per-user memory, explicit URL; fix e2e links that relied on List | AC1, AC4, AC5, AC7 | AC2 | IN_PROGRESS | — |
| C3 | Shared default control in Project settings | AC3 | — | TODO | — |
| C4 | Empty Timeline offers a first Task or phase | AC6 | — | TODO | — |
| C5 | Browser test with two projects and two accounts | AC2 | — | TODO | — |

## Log

- 2026-12-25 advisor approval: independent reviewer (sonnet) returned APPROVE on the AC list and chunk plan, no product decision needed. It accepted: any of the four views as shared default; every view shown is remembered (so a later change to the shared default does not reach a person who already opened the project); all four views are always available, so "unavailable" means unknown value or unreadable storage; the URL names the view on screen. Notes carried into chunk plans: keep location state on the URL rewrite, resolve only after the project loaded, update e2e links including the exact-URL wait in planning-preset, switch accounts inside one browser context.

- 2026-12-25 C1 plan reviewed (APPROVED round 1, no CRITICAL; warnings taken: normalise stored NULL once for compare and history, update the 400 message, show the red run):
  1. `schema.sql`: `ALTER TABLE tracker_projects ADD COLUMN IF NOT EXISTS default_view TEXT CHECK (default_view IN ('board','list','timeline','planning'));` with no default and no UPDATE, so existing rows stay NULL, which means List, and a rerun is a no-op.
  2. `types-tracker.ts`, `tracker-project-serialize.ts`: add the column to `PROJECT_COLUMNS`/`ProjectRow`; serialize `defaultView: row.default_view ?? "list"`.
  3. `tracker-projects.ts` POST (the only app path that inserts a project): write `default_view: "timeline"`.
  4. `tracker-project-settings.ts`: PATCH accepts `defaultView` (zod enum) under the existing `canManage`/403, version lock and activity record; a stored NULL compares and is recorded as `list`, so sending `list` for it is a no-op.
  5. Tests first: settings integration (create gives timeline, legacy row gives list, Owner/Admin/PM change it, member 403, bad value 400, activity from/to) and full-migration (drop the column in the migrated test schema, insert a project, apply the schema, create a timeline one, apply again: NULL and timeline both survive).
- 2026-12-25 C1 DONE 7becdcb8. Red: 12 new tests and the rerun test failed. Green on the migrated own database: project-settings 46 passed, full-migration 5, tracker-projects 28, project-governance 42, activity-atomicity 8; `make check` exit 0; server `tsc --noEmit` clean.
- 2026-12-25 C2 plan (under review):
  1. New `client/src/features/tracker/projectViewPrefs.ts`: `parseProjectView(unknown)` (the four views, else null) and read/write of one localStorage map keyed `userId:workspaceId:projectId`, every storage error swallowed.
  2. `useProjectView(project)`: view = valid `?view=` ?? remembered ?? `parseProjectView(project.defaultView)` ?? `timeline`; once the project is loaded, an effect either replaces the URL with `?view=<view>` (keeping other params, hash and location state) or, when the URL already names it, remembers it. `setView` always writes `?view=`, List included. `TrackerProject.defaultView?: string`.
  3. `TrackerProjectPage.tsx` calls the hook after the data hook with `project` (still before `useProjectPanel`, so the tour request survives: its own replace drops the view, and the hook adds it again).
  4. Tests first: unit tests for the prefs and hook (order, per user/workspace/project keys, unknown values, broken storage, URL rewrite keeps params and state, no write before load); update page tests (fixtures get `defaultView: "list"`, storage cleared, List URL is now `?view=list`).
  5. e2e scripts that open a bare `/projects/<id>` and expect List or an exact URL (`timeline`, `collaboration`, `board-filters`, `serial/subtasks`, `serial/planning-preset`) get explicit `?view=` or the new URL.

## Amendments
