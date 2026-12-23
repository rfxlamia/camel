# Hotfix Loop — #473: Limit project deletion, phases and milestones to the people who manage the project

- Issue: https://github.com/rfxlamia/camel/issues/473 (Parent #238)
- ADR: [Project planning in Camel](../adr/2026-12-project-planning.md), "Identity, ownership and access"
- Branch: feat/473-project-governance
- Baseline SHA: 9cdb95ed
- Education: implement-by-agent (AGENTS.md has no `## Pocket Education` section; guard skipped)
- Sync: off (AGENTS.md default)
- Pacing: batch through the open PR (authorized 2026-12-24: "lanjut terus sampai pr dibuka")

## Acceptance Criteria (frozen 2026-12-24)

"Manager" is a person in the project's `managers`. "Refused" means the server answers 403 with a message naming who may do it, and changes no row, writes no activity and publishes no event.

| AC | Statement | Status | Evidence |
|----|-----------|--------|----------|
| AC1 | (issue 1) `DELETE /tracker/projects/:id` succeeds for a workspace Owner and Admin. It is refused for the project's manager, another project's manager and a plain member. Verify: integration test. | PASS | `tracker-project-governance.integration.test.ts` 14 passed @ 0de009a1 |
| AC2 | (issue 2) Creating, editing and deleting a phase, and adding and removing a milestone, succeed for an Owner, an Admin and the project's manager. They are refused for another project's manager and a plain member. Verify: integration test per route and role. | PASS | `tracker-project-governance.integration.test.ts` 35 passed @ 6e6f0e01 |
| AC3 | (issue 3) A plain member can still create, edit, move and reschedule tasks in a project they do not manage, including putting a task in one of its phases. Verify: integration test; browser check. | FAILING | — |
| AC4 | (issue 4) A viewer without `canAppoint` sees no Delete project control on the project page. A viewer without `canManage` sees no control to rename the project, change its icon, add, rename or delete a phase, or add or remove a milestone, and the phase picker on board cards (workspace board and project Board view) offers no "Create phase" for that project; choosing an existing phase stays. For that viewer no text invites them to add a phase or milestone: the tour says who adds them, and the empty project says only to add a task. The managers section says what managers can now do. Phases, milestones, the icon and every task control stay visible, and viewers with the flags keep all controls. Verify: component tests; browser check as a plain member. | FAILING | — |
| AC5 | (issue 5) When any of these writes is refused while the page is open (the role was lost after loading), the page shows the server's reason, never the connection message or a bare "try again", and reloads the project (for the card picker, the project catalog) so the controls disappear. An open phase or milestone form, and the card picker, keep the typed text and show the reason inside. Rename, the icon dialog, both delete confirmations and milestone removal show it on the page and close. Verify: component tests for rename, icon, delete project, phase create, edit and delete, milestone add and remove, and create phase from a card. | FAILING | — |
| AC6 | (owner decision 1) `PATCH /tracker/projects/:id` (name and icon) follows the same rule as Project settings: allowed for an Owner, an Admin and the project's manager, refused for another project's manager and a plain member. Verify: integration test. | PASS | `tracker-project-governance.integration.test.ts` 14 passed @ 0de009a1 |
| AC7 | (owner decision 2) When a project has no manager, the project page shows Owners and Admins (`canAppoint`) one line saying that only they can change its phases, with a control that opens Project settings, where a manager is appointed. Nobody else sees it, and it goes away once a manager exists. Verify: component tests; browser check. | FAILING | — |

Owner decisions (2026-12-24, before the freeze):

1. Renaming a project and changing its icon: "Owner, Admin dan manager project, sama seperti Project settings".
2. Hint on projects without a manager: "ya, satu baris petunjuk, karena tanpa manager hanya mereka yang bisa mengubah fase".

Assumed defaults:

- `assumed` Controls the viewer cannot use are hidden, not disabled (the issue allows either).
- `assumed` A phase or milestone form that is already open when the role is lost stays open, so typed text is not lost without explanation; saving it shows the refusal.
- `assumed` Task dependencies are task scheduling, so members keep them. Creating a project stays open to members, who become its manager (#407).

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | Delete, rename and icon: server rule and page header | AC1, AC6 | AC4 | DONE | 0de009a1 |
| C2 | Phases: server rule, List view controls and the card picker; members' task writes proven | AC3 | AC2, AC4 | DONE | 058eb139 |
| C3 | Milestones: server rule, Timeline controls, tour and managers text | AC2, AC4 | — | DONE | 6e6f0e01 |
| C4 | A refused write shows the reason and reloads | AC5 | — | TODO | — |
| C5 | One-line hint to appoint a manager | AC7 | — | TODO | — |

Browser checks for AC3, AC4 and AC7 run on the final HEAD before the audit.

## Log

- 2026-12-24 No advisor tool in this session; independent reviewers (sonnet) stand in, as AGENTS.md allows.
- 2026-12-24 AC review round 1: RETURNED. 1 CRITICAL: the board card phase picker also creates phases (added to AC4, AC5, C2 and C4). 3 WARNING applied: tour and managers text in AC4, open forms defined in AC5, AC7 names the control.
- 2026-12-24 AC review round 2 (fresh reviewer): APPROVED, no CRITICAL or WARNING. advisor approval: covers all issue criteria and both owner decisions; no other UI entry point or caller of these writes. List frozen.
- 2026-12-24 C1 plan reviewed (APPROVED round 1; 3 WARNING applied: fixtures without an impossible viewer, the race test waits until the rename is blocked, the mock answers the project read). Plan:

  > C1 plan (#473, completes AC1 + AC6, advances AC4). Delete, rename and icon.
  > 1. Tests first. New `server/src/modules/tracker/tracker-project-governance.integration.test.ts` (real DB, composed router, same mocks as `tracker-project-settings.integration.test.ts`): owner, admin, the project's manager, another project's manager, plain member. `it.each` over roles: DELETE allowed for owner/admin (204), refused (403) for the other three; PATCH name and icon allowed for owner/admin/manager (200), refused for the other two, also when the version is stale (403 wins over 409); deleted/foreign project stays 404 for a plain member. A refusal leaves the tracker_projects, tracker_phases, tracker_milestones, cards and card_events rows of the workspace identical (snapshot before/after) and publishes nothing. One race test: a rename waiting behind an open transaction that removes the manager (workspace row FOR UPDATE) is refused after it commits.
  > 2. Server. In `tracker-project-managers.ts` add `checkProjectManager(trx, workspaceId, actorId, role, projectId): Promise<"ok" | "not_found" | "forbidden">`: reads the live project (not deleted, in workspace), then `loadProjectAccess(...).canManage`; and `manageRefusal(what)` = `{ error: "Only Owners, Admins and this project's managers can <what>." }`. PATCH `/tracker/projects/:id` calls it inside its transaction right after `shareWorkspaceLock` (key share conflicts with the FOR UPDATE that manager removal, member removal and delete take, so the answer holds until commit); not_found 404, forbidden 403, then the existing versioned update and 409. `deleteProjectTransaction` takes `role` and, after locking the live project, returns `forbidden` unless `checkCanEditSettings(role).allowed`; route answers 403 "Only Owners and Admins can delete a project.". Settings route keeps its code (it needs the row lock and columns) but uses `manageRefusal` for its text, unchanged.
  > 3. Existing mocked unit tests `tracker-projects.test.ts`: workspace role in the mock becomes "owner", and the PATCH trx mock answers a live project; assertions stay.
  > 4. Client. `TrackerProjectHeader`: `canManage`/`canAppoint` read from `project` (absent = false, like the settings dialog). Without canManage: no Rename button, and the icon tile is a plain non-interactive tile (same size, colours, icon; no pencil badge, no hover). Without canAppoint: no Delete button. Project settings stays for everyone. A rename form already open stays (its save is handled in C4).
  > 5. Client tests in `TrackerProjectPage.test.tsx`: member (both false), manager (canManage only) and owner; the icon is still shown for the member. `makeProject` fixture defaults to canManage and canAppoint true so existing owner-view tests keep their meaning.
  > Out of scope here: phases (C2), milestones (C3), 403 messages in the page (C4).
  > Verify: focused server unit + integration (throwaway database), focused client file, make check, make typecheck.
- 2026-12-24 Mistake: `make db-migrate` ran once against the shared `camel_kanban` instead of the throwaway `camel_it_473` (a wrong URL edit). The branch has no schema change against `main` and the migration is idempotent; row counts are intact. Integration tests run on `camel_it_473` only.
- 2026-12-24 C1 DONE 0de009a1. Red first: 6 of 14 governance tests failed. Green: governance 14, project settings 34, project icon 5, project concurrency 3 (integration), `tracker-projects.test.ts` 27, `TrackerProjectPage.test.tsx` 110 passed; `make typecheck` and `make check` clean.
- 2026-12-24 C2 plan reviewed (APPROVED round 1; 1 WARNING applied: the unlisted-project picker test queries the new label. AC3 turns PASS only after its browser check). Plan:

  > C2 plan (#473, completes AC3, advances AC2 and AC4). Phases: server rule, List view controls, card picker; members' task writes.
  > 1. Tests first, in `tracker-project-governance.integration.test.ts`: POST phase, PATCH phase (name and dates), DELETE phase (with a board card and a column-less item in it): allowed for owner/admin/manager, refused for another project's manager and a plain member via `expectRefused` (rows, activity and events unchanged); PATCH with an old version still 403 for a member and 409 for a manager; missing or deleted phase/project 404 for a member; each of the three refused when the manager is removed just before (`whileManagerIsRemoved`). AC3: as a plain member, on the project they do not manage: create a task in the project and its phase, edit its title, move it to another phase and to no phase, reorder it, and change its dates; and set project + phase on a board card. All 2xx with the saved values.
  > 2. Server. POST phase: `shareWorkspaceLock` then `checkProjectManager` replace the plain project lookup inside the transaction (404/403). PATCH phase: after the existing `shareWorkspaceLock`, `checkProjectManager` for `phase.project_id`, before the versioned update; a project deleted meanwhile is 404. `deletePhaseTransaction` takes `role`; after it has locked the project and the phase it returns `forbidden` when `loadProjectAccess(...).canManage` is false (it already holds the workspace FOR UPDATE and the live project row, so no second project read). Refusal text for all three: `manageRefusal("change this project's phases")`. The mocked unit test `tracker-phases.test.ts` gets the role "owner" and a live project in its PATCH mock; assertions stay.
  > 3. List view, `TrackerProjectPhaseList`: when `project.canManage` is not true, pass no `onRename`/`onDelete` to `TrackerPhaseSection` (both already optional) and render no "Add phase" button. "Add task to <phase>" stays. An open phase form stays open: the create form and edit form render conditions do not look at canManage. Empty project: no Add phase button, and the description is "Add your first task and get rolling." for those viewers.
  > 4. Card picker, `CardPhaseChip`: `create` only when the catalog's project has `canManage`; the search label is then "Set phase" instead of "Set phase or create new". Choosing an existing phase is unchanged. Test fixtures in `CardPlacementChips.test.tsx` give the project canManage true, plus new cases for a member.
  > 5. Client tests in `TrackerProjectPage.test.tsx` for owner/manager/member: phase controls, Add task still there, empty project text and button; a phase form that is open when a live reload takes canManage away stays open with its text.
  > Out of scope: milestones, tour and managers text (C3); 403 messages (C4).
- 2026-12-24 C2 DONE 058eb139. Red first: the refused and race cases answered 201/200/204. Green: governance 27, structure 4, phase concurrency 4, tracker writes 13, activity atomicity 8, dependency moves 15 (integration), `tracker-phases.test.ts` 15, `TrackerProjectPage.test.tsx` 117, `CardPlacementChips.test.tsx` 20 passed; `make typecheck` and `make check` clean. AC3 waits for its browser check.
- 2026-12-24 C3 plan reviewed (APPROVED round 1; 3 WARNING applied: two more test files pass the new props, tour text asserted by its opening words, the page stays within 300 lines). Plan:

  > C3 plan (#473, completes AC2 and AC4). Milestones: server rule, Timeline controls, tour and managers text.
  > 1. Tests first, in `tracker-project-governance.integration.test.ts`: POST and DELETE milestone allowed for owner/admin/manager, refused for another project's manager and a plain member (`expectRefused`), 404 for a member on a missing or deleted project or milestone, both refused when the manager was removed just before (`whileManagerIsRemoved`). A member can still GET the list.
  > 2. Server, `tracker-milestones.ts`: POST runs `shareWorkspaceLock` then `checkProjectManager` in its transaction instead of `liveProject` (404 text "project not found" kept). DELETE runs `shareWorkspaceLock` first, reads the milestone as now, then `checkProjectManager` for its project. Refusal text for both: `manageRefusal("change this project's milestones")`. Both transactions return a plain "not_found" | "forbidden" string or the row, as phases do. `liveProject` stays (GET and dependencies use it).
  > 3. `TrackerTimelinePanel`: `onRemoveMilestone` is passed only when `project.canManage` (the prop is optional and hides the control; GanttMarker then shows the milestone without a Remove button). `TrackerMilestoneForm` gets a `canAdd` prop: it renders nothing when `!canAdd && !open`, so a form that is open when the role is lost stays with its text. When it is open and `!canAdd`, closing it unmounts trigger and form.
  > 4. Text. Tour step "Phases and milestones" (`projectTour.ts`) depends on the viewer: `startProjectTour(onEnd, canManage)`; managers keep today's text, others read "Owners, Admins and this project's managers add phases in the List and milestones on the Timeline when the work needs a schedule."; `TrackerProjectTour` takes `canManage` from the page. `TrackerProjectManagersSection`: "Managers can rename this project and change its icon, planning settings, phases and milestones."
  > 5. Client tests: `TrackerTimelinePanel.test.tsx` (member sees the milestone, no Add, no Remove; open form survives losing the role; its project fixture gets canManage true) and `TrackerProjectPage.test.tsx` (tour text per viewer, managers text). No new failure handling: that is C4.
- 2026-12-24 C3 DONE 6e6f0e01. Red first: 4 of 9 milestone cases failed (the refusals). Green: governance 35, milestones 5, dependencies 14 (integration), TrackerProjectPage 118, TrackerTimelinePanel 13, TrackerFormControls 11, TrackerProjectTour 17 passed; `make typecheck` and `make check` clean. AC4 waits for its browser check.
