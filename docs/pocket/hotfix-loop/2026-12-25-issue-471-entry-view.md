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
| AC1 | Opening a project shows the first of: the view named by a valid `?view=`, the view remembered for this user, workspace and project, the project's shared default, Timeline. | PASS | `useProjectView.test.tsx` order cases, 19 passed @ 7939c213 |
| AC2 | The view a person last had on screen in a project is remembered in local storage per user, workspace and project. It survives a reload, does not apply to another project or another user, and never changes the shared default. An explicit link wins over it and over the shared default. Verified by a browser test with two projects and two accounts. | PASS | `scripts/e2e/serial/entry-view.e2e.mjs` 2 passed @ 2aef84bd; it fails when the user id is dropped from the storage key |
| AC3 | Owners, Admins and the project's managers can change the shared default (any of the four views) in Project settings. Other members see it read-only, and the server answers their change with 403. | PASS | project-settings integration 46 passed (403 and manager cases) @ 7becdcb8; page tests 183 passed @ fe7b17a7 |
| AC4 | A remembered, shared or linked view that is not an available project view (unknown value, unreadable storage) falls through to the next choice. | PASS | `useProjectView.test.tsx` unknown-value and broken-storage cases @ 7939c213 |
| AC5 | Every view has an explicit link: the view on screen is named in the URL (`?view=list` for List), also when it was picked by fallback, so a copied link opens the same view. | PASS | `useProjectView.test.tsx` URL naming and tour cases; page tests 180 passed @ 7939c213 |
| AC6 | The Timeline of a project with no Tasks and no phases offers adding a first Task (every member) and a first phase (those who may manage the project). | PASS | `TrackerTimelinePanel.test.tsx` 15 passed; page tests 184 passed @ 36a795ac |
| AC7 | After the migration, existing projects report List as their shared default with no stored row updated; projects created afterwards report Timeline and open on it; running the migration again on the populated database changes neither. | PASS | project-settings 46 passed, full-migration 5 passed (rerun case) @ 7becdcb8; client default in `useProjectView.test.tsx` @ 7939c213 |

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | Schema column, creation, serialization and settings endpoint for the shared default | — | AC3, AC7 | DONE | 7becdcb8 |
| C2 | Client view resolution, per-user memory, explicit URL; fix e2e links that relied on List | AC1, AC4, AC5, AC7 | AC2 | DONE | 7939c213 |
| C3 | Shared default control in Project settings | AC3 | — | DONE | fe7b17a7 |
| C4 | Empty Timeline offers a first Task or phase | AC6 | — | DONE | 36a795ac |
| C5 | Browser test with two projects and two accounts | AC2 | — | DONE | 2aef84bd |

## Log

- 2026-12-25 advisor approval: independent reviewer (sonnet) returned APPROVE on the AC list and chunk plan, no product decision needed. It accepted: any of the four views as shared default; every view shown is remembered (so a later change to the shared default does not reach a person who already opened the project); all four views are always available, so "unavailable" means unknown value or unreadable storage; the URL names the view on screen. Notes carried into chunk plans: keep location state on the URL rewrite, resolve only after the project loaded, update e2e links including the exact-URL wait in planning-preset, switch accounts inside one browser context.

- 2026-12-25 C1 plan reviewed (APPROVED round 1, no CRITICAL; warnings taken: normalise stored NULL once for compare and history, update the 400 message, show the red run):
  1. `schema.sql`: `ALTER TABLE tracker_projects ADD COLUMN IF NOT EXISTS default_view TEXT CHECK (default_view IN ('board','list','timeline','planning'));` with no default and no UPDATE, so existing rows stay NULL, which means List, and a rerun is a no-op.
  2. `types-tracker.ts`, `tracker-project-serialize.ts`: add the column to `PROJECT_COLUMNS`/`ProjectRow`; serialize `defaultView: row.default_view ?? "list"`.
  3. `tracker-projects.ts` POST (the only app path that inserts a project): write `default_view: "timeline"`.
  4. `tracker-project-settings.ts`: PATCH accepts `defaultView` (zod enum) under the existing `canManage`/403, version lock and activity record; a stored NULL compares and is recorded as `list`, so sending `list` for it is a no-op.
  5. Tests first: settings integration (create gives timeline, legacy row gives list, Owner/Admin/PM change it, member 403, bad value 400, activity from/to) and full-migration (drop the column in the migrated test schema, insert a project, apply the schema, create a timeline one, apply again: NULL and timeline both survive).
- 2026-12-25 C1 DONE 7becdcb8. Red: 12 new tests and the rerun test failed. Green on the migrated own database: project-settings 46 passed, full-migration 5, tracker-projects 28, project-governance 42, activity-atomicity 8; `make check` exit 0; server `tsc --noEmit` clean.
- 2026-12-25 C2 plan round 1 NEEDS_FIX (CRITICAL: with a tour request on a bare URL, the panel's replace runs after the hook's and drops `view`, and an effect keyed on the view does not run again). Superseded plan:
  1. New `client/src/features/tracker/projectViewPrefs.ts`: `parseProjectView(unknown)` (the four views, else null) and read/write of one localStorage map keyed `userId:workspaceId:projectId`, every storage error swallowed.
  2. `useProjectView(project)`: view = valid `?view=` ?? remembered ?? `parseProjectView(project.defaultView)` ?? `timeline`; once the project is loaded, an effect either replaces the URL with `?view=<view>` (keeping other params, hash and location state) or, when the URL already names it, remembers it. `setView` always writes `?view=`, List included. `TrackerProject.defaultView?: string`.
  3. `TrackerProjectPage.tsx` calls the hook after the data hook with `project` (still before `useProjectPanel`, so the tour request survives: its own replace drops the view, and the hook adds it again).
  4. Tests first: unit tests for the prefs and hook (order, per user/workspace/project keys, unknown values, broken storage, URL rewrite keeps params and state, no write before load); update page tests (fixtures get `defaultView: "list"`, storage cleared, List URL is now `?view=list`).
  5. e2e scripts that open a bare `/projects/<id>` and expect List or an exact URL (`timeline`, `collaboration`, `board-filters`, `serial/subtasks`, `serial/planning-preset`) get explicit `?view=` or the new URL.
- 2026-12-25 C2 plan, round 2 reviewed (APPROVED, no CRITICAL; warning taken: page tests mock `useNavigate`, so the tour interplay is tested in the hook test with a real router, and assertions on `mockNavigate` are adjusted):
  1. New `client/src/features/tracker/projectViewPrefs.ts`: `parseProjectView(unknown)` (the four views, else null) and read/write of one localStorage map keyed `userId:workspaceId:projectId`, every storage error swallowed.
  2. `useProjectView(project)`: view = valid `?view=` ?? remembered ?? `parseProjectView(project.defaultView)` ?? `timeline`. One effect with primitive dependencies only (`project?.id`, view, the raw param, `location.key`): with a loaded project it either calls `navigate({pathname, search, hash}, {replace: true, state})` to name the view, or, when the URL already names it, remembers it. `location.key` makes it run again after `useProjectPanel` replaces the URL. `setView` always writes `?view=`, List included. `TrackerProject.defaultView?: string`.
  3. `TrackerProjectPage.tsx` moves the one call after the data hook with `project`, still before `useProjectPanel` (so no `tour` state is left in history).
  4. Tests first: unit tests for prefs and hook (order, per user/workspace/project keys, unknown values, broken storage, rewrite keeps params, hash and state, no write before load); a page test that opens a bare URL with `state: {tour: true}` and ends on the tour with `?view=` in the URL; existing page fixtures get `defaultView: "list"` and a `user`, storage cleared, List URL assertions updated.
  5. e2e: `?view=list` for the bare links in `collaboration.e2e.mjs`, `board-filters.e2e.mjs` and `timeline.e2e.mjs` where List is expected; `serial/planning-epics.e2e.mjs` expects `view=list` in the search; `serial/planning-preset.e2e.mjs` expects the URL with `?view=timeline` for a new project; check `serial/subtasks.e2e.mjs`.
- 2026-12-25 C2 DONE 7939c213. Red: 16 hook tests failed before the hook. Green: hook 19 passed, page 180 passed; removing `key` from the effect dependencies fails the tour test. `make check` exit 0, client `tsc -b` clean. The e2e edits are run in C5.
- 2026-12-25 C3 plan reviewed (APPROVED, no CRITICAL; taken: one `PROJECT_VIEW_OPTIONS` shared with the toolbar, shared `FormField`/`Select` with `aria-disabled`, clearer help line, assert the value returns after a refused save):
  1. New `client/src/features/tracker/TrackerDefaultViewSetting.tsx`: a labelled "Default view" select (Board, List, Timeline, Planning; absent value shows List) for those who can manage, plain text for everyone else, with a line saying it applies to people who have no view of their own yet.
  2. `TrackerProjectSettingsDialog.tsx` renders it under Planning and saves through the existing `run` helper with `updateTrackerProjectSettings({version, defaultView})`, so conflict, refusal and error text behave as for the other settings; the read-only sentence already covers who may change it.
  3. `trackerApi.ts`: the settings patch type accepts `defaultView?: ProjectView`.
  4. Tests first in `TrackerProjectPage.test.tsx`: a manager picks a view and the call carries it with the version; a member sees the value as text with no select; a refused save shows the reason. The server 403 is covered by C1's integration tests.
- 2026-12-25 C3 DONE fe7b17a7. Red: 3 new page tests failed. Green: page tests 183 passed, `make check` exit 0, client `tsc -b` clean.
- 2026-12-25 C4 plan round 1 NEEDS_FIX (CRITICAL: moving the only phase form into the empty state loses its typed text and focus when the state goes away). Superseded plan:
  1. New `client/src/features/tracker/TrackerTimelineEmpty.tsx`: shared `EmptyState` with an "Add task" button for everyone and, for those who can manage, the existing `TrackerPhaseForm` as the second action; the description only mentions phases to managers.
  2. `TrackerTimelinePanel.tsx`: when the project has no phases and no Tasks at all (`allItemsByPhase` is empty, so a filter never triggers it), render that instead of the gantt, and move the single phase form there instead of showing it in the toolbar row too; window controls stay.
  3. `TrackerProjectPage.tsx` passes `onAddTask` to the panel (same call the toolbar uses).
  4. Tests first in `TrackerTimelinePanel.test.tsx`: empty project offers both and one "Add phase" only; a member gets only "Add task"; a project with a phase or a Task shows the timeline; "Add task" calls back.
- 2026-12-25 C4 plan, round 2 reviewed (APPROVED, no CRITICAL; taken: 44px touch target and padding, primary button with a Plus icon, the new prop in every existing test render):
  1. New `client/src/features/tracker/TrackerTimelineEmpty.tsx`: shared `EmptyState` with an "Add task" button for everyone; for those who can manage, the description also says to mark out the schedule with "Add phase" above. No second phase form.
  2. `TrackerTimelinePanel.tsx`: render it instead of the gantt when `project.phases.length === 0 && (allItemsByPhase ?? itemsByPhase).size === 0`; the toolbar row with its single "Add phase" form stays where it is, so the form never remounts. New prop `onAddTask`.
  3. `TrackerProjectPage.tsx` passes `onAddTask={() => openCreateTask(null, epicFilter.epic?.id)}`.
  4. Tests first in `TrackerTimelinePanel.test.tsx`: empty project shows "Add task" and one "Add phase"; a member gets "Add task" and no mention of phases; a phase, or a Task, or a Task hidden by a filter shows the gantt; "Add task" calls back; an open phase form keeps its text when a Task arrives. Page test: the button opens the create dialog. e2e `collaboration` and `planning-preset` run in C5.
  Accepted: after the first Task is created from the empty state its opener is gone, so focus falls to the page, as with the List empty state today.
- 2026-12-25 C4 DONE 36a795ac. Red: 2 panel tests and 1 page test failed. Green: panel 15 passed, page 184 passed, `make check` exit 0, client `tsc -b` clean.
- 2026-12-25 C5 plan reviewed (APPROVED, no CRITICAL; taken: sign in as `demo` again to delete the projects, assert the shared default after each browse, wait for `?view=` before checking a view):
  1. New `scripts/e2e/serial/entry-view.e2e.mjs` (serial step: fresh auth budget, and CI has added the teammate by then): `demo` creates two projects by API and removes them afterwards; one browser context for both accounts, so they share local storage.
  2. `demo`: project A opens on Timeline, switching to Board survives a reload at the bare URL; project B still opens on Timeline; `demo` sets B's shared default to Planning in the settings dialog.
  3. Sign out, sign in as the teammate (`TEAMMATE_USERNAME`, `DEMO_PASSWORD`, as `collaboration.e2e.mjs` does): A opens on Timeline, not on `demo`'s Board; B opens on Planning; the settings show the default view as text and a PATCH of it answers 403; `?view=list` wins over the memory and the shared default.
  4. Run it and the e2e files that C2 touched or that open a project (`collaboration`, `board-filters`, `timeline`, `serial/planning-preset`, `serial/planning-epics`, `serial/subtasks`) against this worktree's stack and own database, after adding the teammate there the way the CI workflow does.
- 2026-12-25 C5 DONE 2aef84bd. Against this worktree's stack and own database (teammate added as the CI workflow does): entry-view 2 passed, collaboration 4, board-filters 21, timeline 6, planning-preset 2, planning-epics 6, subtasks 7. A first run hit the shared local auth rate limit (429); the stack was rerun on its own Redis database index, restored afterwards. `make check` exit 0.
- 2026-12-25 Close-out step 1: `make test-gate` exit 0 @ c4ec65e4 (last code commit 2aef84bd). Server 1934 passed, 92 skipped; client 3831 passed; script tests 218 and 192 passed. Env-gated integration re-run on the same HEAD: project-settings 46, full-migration 5, project-governance 42, activity-atomicity 8.
- 2026-12-25 Close-out step 2: independent AC audit PASS, AC1 to AC7 MET, no closing keyword in any commit.
- 2026-12-25 Close-out step 3: independent code review PASS, notes only (storage helpers resemble `boardSubtaskPrefs`; `ProjectView` is re-exported by `useProjectView`; "NULL means List" is written in two server files; the client control and hook fall back differently for an absent value the server always sends; one assertion in the default-view page test cannot fail). Independent bug hunt: no Critical, High or Medium finding.
- 2026-12-25 Close-out step 4: F1 (Low, reproduced: naming the view in the URL can cancel a pending lazy-route navigation) filed as #547. F2 (Low, from reading: the default-view select saves on every change and ignores changes while saving) not fixed: that is how the settings dialog already behaves for its other controls, and the select shows the stored value afterwards. No code changed, so steps 1 and 2 stand.
- 2026-12-25 Screenshots not taken: Ardia was not running (`ardia tabs` exit 2). The PR is opened as a draft until they are added.
- 2026-12-25 Screenshots added once Ardia was running: before and after of the empty Timeline and Project settings, taken in the `prdemo` profile with made-up data ("before" is the `origin/main` client). Nothing seen against the creative brief. PR #548 marked ready.

## Amendments
