# Hotfix Loop — #470: Offer a planning preset when a project is created

- Issue: https://github.com/rfxlamia/camel/issues/470 (Parent #238)
- ADR: [Project planning in Camel](../adr/2026-12-project-planning.md), "Create a project and find work"
- Branch: feat/470-planning-preset
- Baseline SHA: 9d7450d2
- Education: implement-by-agent (AGENTS.md has no `## Pocket Education` section; guard skipped)
- Sync: off (AGENTS.md default)
- Pacing: batch (AGENTS.md standing authorization)

## Acceptance Criteria (frozen 2026-12-24)

| AC | Statement | Status | Evidence |
|----|-----------|--------|----------|
| AC1 | (issue 1) Given the New project form on the Projects page, when only a name is entered and submitted, then the project is saved and the list reloads before any question is answered. Leaving the question open or closing it keeps the project, with sprint planning and time estimates off. Verify: component tests. | PASS | `TrackerProjectPresetDialog.test.tsx` 10 passed, `ProjectsPage.test.tsx` 18 passed, `TrackerProjectCreateModal.test.tsx` 6 passed @ 61066aa5 |
| AC2 | (issue 2) After a project is created on the Projects page, a question asks how the team works, with four answers. Choosing one recommends its preset: "Work arrives continuously" → Kanban, sprint planning off; "We plan in short cycles" → Scrum, on; "We schedule phases" → Waterfall, off; "We combine phases and cycles" → Hybrid, on. The recommendation can be accepted as is, customized (either setting changed before saving) or skipped. Verify: component tests for all four answers, a customized save and a skip. | PASS | `TrackerProjectPresetDialog.test.tsx` 23 passed @ 27cc21f5 |
| AC3 | (issue 3) Skipping (Skip button, Close button or Escape) sends no settings change, so both settings stay off. Accepting any preset without customizing leaves time estimates off. Verify: component tests. | PASS | `TrackerProjectPresetDialog.test.tsx` 10 passed, `ProjectsPage.test.tsx` 18 passed, `TrackerProjectCreateModal.test.tsx` 6 passed @ 61066aa5 |
| AC4 | (issue 4) Accepting a preset saves only the two starting settings. After a successful save the dialog shows the first steps listed under "First steps" below for the chosen answer, also when the settings were customized, with a button that opens the new project; a skip shows none. Board, List and Timeline are available in projects from all four presets, and both settings can still be changed in Project settings. No suggested step names or points to a screen or tool that does not exist (no sprint, backlog planning, estimate or dependency tool); the "still being built" note is not a step. Verify: component tests assert the exact steps per preset and that they name none of the missing tools. | FAILING | — |
| AC5 | (issue 5) A preset is saved with one `PATCH /tracker/projects/:id/settings` for the new project with that project's version, and nothing is written to any other project. A refusal (403), a deleted project (404), a stale version (409) or a failed request is shown in the question, saves nothing, and leaves the person able to try again or skip. After a 409 the project's latest version is loaded and the next attempt uses it. Each attempt sends one PATCH. The server's existing role, version and activity rules are unchanged. Verify: component tests; the existing `tracker-project-settings.integration.test.ts`, run in CI or on an isolated database. | FAILING | `TrackerProjectPresetDialog.test.tsx` 23 passed @ 27cc21f5; integration file still to run on an isolated database or in CI |
| AC6 | (issue 6) An optional tour built on Driver.js (a new client dependency) is offered after a preset is accepted and from Project settings of any project; it never starts by itself. It runs on the project page and has at least these steps: the Board, List and Timeline switch; where phases and milestones are added; the Project settings button. Accepting it with the first steps opens the new project and starts it. A step whose target is missing does not stop the tour. With the keyboard alone it can be started, moved forward and back, and closed with Escape or the Close button at every step; focus then returns to the Project settings button, or to the page's main region if that button is gone. Starting, finishing, closing or declining it sends no write request, so existing projects do not change. Verify: component tests with the real library. | FAILING | — |
| AC7 | (issue Verification) In a browser, one project is created with Scrum and one by skipping. After a page load Scrum has sprint planning on and time estimates off, the skipped one has both off, and a project that existed before has the same settings and version. The tour is started, moved forward and back and closed with the keyboard. Verify: `scripts/e2e` test. | FAILING | — |

Owner decisions (2026-12-24, before the freeze):

- Only the Projects page asks. A project created from a card's project picker is not asked and keeps both settings off (owner chose "Hanya halaman Projects").
- The tour is offered after a preset is accepted and is also available from Project settings, so existing projects can open it or leave it (owner chose "Juga dari Project settings").

First steps (reviewed against the ADR table, only tools that exist):

| Preset | Steps |
| --- | --- |
| Kanban | "Add tasks to the Board and pull the next one when you have room." · "Review the WIP limits on your columns." |
| Scrum | "Add your tasks to the Board and put the most important ones at the top." · "Give the tasks for this cycle an assignee and a due date." |
| Waterfall | "Add your phases in the List and give them dates." · "Add milestones on the Timeline and check the schedule." |
| Hybrid | "Add your phases in the List and check them on the Timeline." · "Move the tasks for this cycle forward on the Board." |

Assumed defaults:

- `assumed` The question opens as a dialog once the create dialog has closed. A question that was closed or lost to a reload is not asked again.
- `assumed` Customizing happens in the same dialog: the two settings show below the chosen answer and start at the preset's values.
- `assumed` The preset name is not stored. The ADR says presets only initialize settings, so no schema or server change is needed. A tour opened from Project settings is therefore the same for every project.
- `assumed` Saving a preset whose values are already in place (Kanban, Waterfall) changes no version and records no activity, as the settings route already works.
- `assumed` Until sprints (#409) and dependencies ship, the steps name only the Board, List, Timeline, WIP limits, phases and milestones, and the dialog says sprints and estimates are still being built, as Project settings does.

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | Question dialog after creation: four answers, recommended preset, accept or skip | AC1, AC3 | AC2, AC5 | DONE | 61066aa5 |
| C2 | Customize the two settings before saving; refused, stale and failed saves | AC2, AC5 | — | DONE | 27cc21f5 |
| C3 | First steps per preset after a save, with a button that opens the new project | AC4 | — | IN_PROGRESS | — |
| C4 | Driver.js tour on the project page, started from Project settings: steps, keyboard, focus | — | AC6 | TODO | — |
| C5 | Offer the tour with the first steps; opening the new project starts it | AC6 | — | TODO | — |
| C6 | Browser test: Scrum, skipped and existing project after a page load, tour by keyboard | AC7 | — | TODO | — |

## Log

- 2026-12-24 AC review round 1 (independent reviewer): RETURNED. 2 CRITICAL: cards also create projects (owner decided, above); browser checks sat in chunks that could not run them (moved to AC7). Warnings applied: dependencies left out of the steps, tour audience decided by the owner, C3 split, first-steps behaviour and focus return made concrete.
- 2026-12-24 AC review round 2 (fresh reviewer): RETURNED. 1 CRITICAL: AC6 did not say what the tour shows or where it runs. Applied, with the warnings: 404 and the version after a 409, a button into the project, exact step texts, C4 split into C4 and C5, where the integration test runs. Two returns, so the owner confirms the list.
- 2026-12-24 AC list frozen: the owner confirmed it ("Bekukan").
- 2026-12-24 C1 plan review round 1: BLOCKED (1 CRITICAL: closing or reopening the create dialog while the request runs was undecided). Plan revised.
- 2026-12-24 C1 plan review round 2: APPROVED (0 CRITICAL). Warnings applied: radios are `aria-disabled` and ignore changes while saving; the submitting guard covers only the person's own dismissals, so success still closes the form; Cancel and Close are `aria-disabled` while creating. Known limit: a create request that never answers keeps the form open until a reload. Plan verbatim:

  1. Tests first. New `TrackerProjectPresetDialog.test.tsx` (shared apiMock): first radio has focus on open; none chosen at first, button "Use preset" natively disabled and the live line asks to choose an answer; each answer names its preset, says whether sprint planning is turned on or left off, and saves `{version, sprintsEnabled, timeEstimatesEnabled: false}` for that project once (double click sends one request); Skip, Close and Escape call onClose and send nothing, and are ignored while a save runs; a failed save shows an alert, keeps the choice and allows a retry. `TrackerProjectCreateModal.test.tsx` with a deferred request: Cancel, X, Escape and backdrop do nothing while creating; onCreated gets the created project; after a failure the form can be closed again. `ProjectsPage.test.tsx` (add `updateTrackerProjectSettings` to its hand-rolled mock): a name-only create shows the question while the list reload is still pending or fails; skipping sends no settings request and returns focus to the toolbar's New project button; a failed create shows no question.
  2. New `trackerProjectPresets.ts`: typed `PROJECT_PRESETS` `{id, answer, name, sprintsEnabled}` with the issue's four rows. Time estimates are not in the table: the dialog always sends false.
  3. New `TrackerProjectPresetDialog.tsx`, props `{workspaceId, project, returnFocusRef, onSaved, onClose}`: heading "How does your team work?", fieldset with sr-only legend, four radio label-cards (min 44px, `has-checked:`/`has-focus-visible:` pattern from AppearancePanel, theme tokens), an always-mounted `aria-live="polite"` recommendation line, the "still being built" note, "Skip" and ink "Use <preset>". While saving the button is `aria-disabled` and guarded by a ref, not natively disabled. Success calls `onSaved()` then `onClose()`. One plain failure message; 403/404/409 wording is C2.
  4. DRY: new small shell component `TrackerModalDialog.tsx` holds what TrackerProjectSettingsDialog has today: showModal/focus/restore effect, refocus-if-body effect, onCancel, Escape with stopPropagation, onClose with the `!open` guard, title and Close button. Props: `title, busy, onClose, initialFocusRef?` (default Close button)`, returnFocusRef?, children`. The settings dialog moves onto it with no behaviour or markup change; its existing tests in TrackerProjectPage.test.tsx must pass unedited. `returnFocusRef` exists because the create dialog is gone when the question opens.
  5. Wiring: the create modal ignores all dismissals while submitting (submitting also guarded by a ref), and calls `onCreated(project)`; ProjectsPage does `void loadData()` and sets the project in the same tick, renders the question with `key={project.id}`; `TrackerListToolbar` takes optional `createButtonRef`. Verify: focused tests for those files, TrackerFormControls.test.tsx and TrackerProjectPage.test.tsx; `make typecheck`; `make check` before and after the commit (the module guard sees only committed files).
- 2026-12-24 C1 DONE 61066aa5. Red first: the new dialog suite could not load, 1 create-form test and 4 page tests failed. Green: preset dialog 10, create form 6, ProjectsPage 18, TrackerFormControls 11, TrackerListToolbar 1, TrackerProjectPage 94 passed; `make typecheck` and `make check` exit 0, `make check` again on the commit.
- 2026-12-24 C2 plan review round 1: APPROVED (0 CRITICAL). Warnings applied: the reload after a 409 has its own error handling and a missing project reads as gone; the conflict text says that saving again applies the settings shown; the settings dialog keeps its own status check and conflict text. Suggested extra tests added. Plan verbatim:

  1. Tests first in `TrackerProjectPresetDialog.test.tsx`: no setting boxes before an answer; choosing one shows "Sprint planning" and "Time estimates" checkboxes at the preset's values; changing either saves exactly what is shown (Scrum with sprints off; Kanban with estimates on) in one PATCH; choosing another answer resets both boxes to that preset; boxes ignore changes while a save runs. Errors, each keeping the choice and the customized values with one PATCH per attempt: 403 shows the server's text; 404 says the project no longer exists; 409 reloads the project and the retry sends the new version; a 409 whose reload fails or no longer lists the project still shows a message and can be retried or skipped; connection failure and 5xx get their own wording; after each, Skip closes without another request. ProjectsPage's list is not reloaded by a failure.
  2. DRY: move the settings rows (label, help, checkbox or On/Off text) out of TrackerProjectSettingsDialog into new `TrackerPlanningSettings.tsx`, props `{values, readOnly?, busy, onChange(name, value)}`, exporting the `SettingName` type. Settings dialog markup and behaviour stay the same; its tests stay unedited.
  3. DRY: move the status-to-message mapping of the settings dialog's `run` into `projectSaveError(err, failure, conflict)` in new `projectSaveError.ts` (0: check your connection; >=500: try again; 409: the caller's conflict text; otherwise the server's message). Both dialogs use it. The question passes "Someone else updated this project first. Check the settings and try again." and handles 404 itself ("This project no longer exists.").
  4. TrackerProjectPresetDialog keeps `settings` state set from the preset on each answer, sends it, and keeps the latest known version in a ref that starts at `project.version`. On 409, still inside the saving state, it calls `api.listTrackerProjects` and takes that project's version; the person's chosen values are kept, not replaced. The button reads "Use <preset>", or "Save settings" when the boxes differ from the preset.
  5. Verify: focused tests (preset dialog, ProjectsPage, TrackerProjectPage), `make typecheck`, `make check` before and after the commit.
- 2026-12-24 C2 DONE 27cc21f5. Red first: 13 new tests failed. Green: preset dialog 23, ProjectsPage 18, TrackerProjectPage 94 passed (settings dialog tests unedited); `make typecheck` and `make check` exit 0, `make check` again on the commit. AC5 waits for the integration file.

## Amendments
