# Hotfix Loop — #602: Enable inline project planning with searchable Epic filters and an Epic detail drawer

- Issue: https://github.com/rfxlamia/camel/issues/602
- Spec: [planning-v3.md](../spec/2026-12-27-planning-v3/planning-v3.md). Rule numbers (R1.1 and so on) refer to it.
- Branch: feat/602-planning-v3 (PR 1), then one branch per later PR
- Baseline SHA: 56b539bf62ee590cc739fc247625d478d756a404
- Education: implement-by-agent
- Sync: off
- Pacing: batch through C8 (standing authorization in AGENTS.md; the user chose this route on 2026-12-27)

## Acceptance Criteria (frozen 2026-12-27)

| AC | Statement | Status | Evidence |
|----|-----------|--------|----------|
| AC1 | With sprints on, each task shows in exactly one group (running and planned sprints, then Backlog, which replaces "No sprint" there, in move menus, announcements and sprint dialogs). Every group has the columns status, key, title, Epic (colored icon and text), estimate (when on) and assignee. Counts use the whole group and read "n of m tasks" under a filter. Start and End sprint stay visible to managers. Edit, Ask for estimates and Delete are in a keyboard-operable overflow menu. Sprint progress and ended sprints stay available. A sprint load failure shows Try again (R1.1, R1.3, R1.6 to R1.8, R1.10; the Add a task of R1.6 belongs to AC8). | FAILING | — |
| AC2 | Each sprint header shows planned hours and completion as separate figures. The "12 / 24 h" bar shows for planned and running sprints only under R1.5. Zero available time reads "12 h planned, no time available". Other cases, including a failed request, show planned hours without a bar. Unestimated open tasks are counted in the header. A stale bar is not shown as current (R1.4, R1.5, R1.9). | FAILING | — |
| AC3 | All epics opens a picker with All epics, No epic, Recent, all other Epics, New epic and Manage epics. It searches title and key. Several choices match any of them across groups. The trigger shows the name or count, with a clear action. No match and no Epics have different messages (R2.1 to R2.7, R2.9). A multi-value or No epic filter never guesses an Epic in the full create form, and never assigns a Done Epic (R2.5). | FAILING | — |
| AC4 | Status and assignee filters combine with the Epic filter in Planning only. Reordering or dropping under a filter keeps the relative order of hidden tasks. A filter without results differs from an empty project (R2.8, R3.1 to R3.3). | FAILING | — |
| AC5 | A task's Epic cell opens a searchable picker with No epic. Changing the Epic keeps the sprint and place, moving between sprints keeps the Epic, and a task that leaves the filter gives a toast and moves focus (R4.1 to R4.4). A refused or failed change restores the old value and says so. | FAILING | — |
| AC6 | An Epic's overflow button opens a right drawer without changing filters. It has progress, linked tasks, Add task, Show in Planning, Convert, Move and Delete. Escape returns focus and leaves the scroll position (R5.1, R5.2, R5.6 to R5.11). Manage epics opens the drawer with a searchable list of all Epics and a Back button (R5.10). | FAILING | — |
| AC7 | Title, description and state are edited in the drawer. Saves run one at a time. Failure and conflict are visible, keep the draft and offer Try again. No exit loses unsaved text silently (R5.3 to R5.5, R5.7). | FAILING | — |
| AC8 | Add a task in a group takes its sprint, and an Epic only under R7.2. Enter saves and keeps focus, Escape leaves, failures keep each title, and the full form stays reachable (R7.1 to R7.8). | FAILING | — |
| AC9 | With sprints off, every open task, including those in hidden planned sprints, shows in one group without reordering, and Epics stay reachable. Permissions, task eligibility, Done Epic rules, explicit Epic completion and progress rules are unchanged (R1.2, R5.6, R5.8). | FAILING | — |
| AC10 | Under 768 px the picker, Filter and drawer are sheets, and rows put the title and Epic first, without sideways scrolling at 375 px. Every action works by keyboard and touch without dragging (R8.1 to R8.3). | FAILING | — |
| AC11 | An end-to-end run covers empty, single-Epic and 100-Epic projects: repeated searches, multi-select, clearing, editing and returning to the same scroll position; sprints off and estimates off; a failed save with retry; keyboard-only operation; and a filtered reorder that preserves hidden tasks. The pull requests show desktop and narrow screenshots of made-up data. | FAILING | — |

## Chunks

| # | PR | Scope | Completes | Advances | Status | Commit |
|---|----|-------|-----------|----------|--------|--------|
| C1 | 1 | Epic drawer opened from the Epic section: title, description, state, saving, conflict and exit rules | — | AC6, AC7 | DONE | 3bbe72c2 |
| C2 | 1 | Drawer progress, tasks, Add task, Convert, Move, Delete; the Edit dialog and section actions go | — | AC6, AC7 | DONE | b2412ebe |
| C3 | 2 | Epic picker and multi-value filter in Planning, Manage epics, Show in Planning | AC3, AC6, AC7 | AC4 | TODO | — |
| C4 | 2 | One list: columns, headers, overflow, Backlog wording and ADR amendment, sprints-off group; Epic sections go | AC1 | AC9 | TODO | — |
| C5 | 3 | Status and assignee filter, reordering under a filter | AC4 | — | TODO | — |
| C6 | 3 | Sprint capacity route and header bar | AC2 | — | TODO | — |
| C7 | 4 | Epic cell picker and hidden-by-filters feedback | AC5 | AC8 | TODO | — |
| C8 | 4 | Inline add, narrow layout, end-to-end run | AC8, AC9, AC10, AC11 | — | TODO | — |
| C9 | 1 | Hardening: a second navigation while one is held | — | — | DONE | 55f71a1b |

## Log

- 2026-12-27 Setup. The spec had two independent review rounds before the trim.

- 2026-12-27 AC review round 1: RETURNED with nine wording and mapping points, none a product decision. All adopted, except that three pull requests stay: C3 moves to PR 1, so PR 2 holds C4 to C6. A pull request that would pass 20 files is split.
- 2026-12-27 advisor approval: AC1-AC11 cover all issue criteria and Verification items, match the spec, are testable, and each has one completing chunk. Note for C3: Show in Planning already drops the `status` and `assignee` URL parameters.
- 2026-12-27 C1 plan round 1: BLOCKED (test harnesses without a data router, the server trims text, no rule for a refused state). Plan revised.
- 2026-12-27 C1 plan round 2: BLOCKED (a followed field could count as dirty in a conflict; a refused state was lost on exit). Saving model replaced.
- 2026-12-27 C1 plan round 3: APPROVED, two warnings adopted. Reviewed plan:
  - What: a drawer replaces the Edit dialog for an existing Epic. Title, description and state are edited in place. `TrackerEpicDialog` keeps creation only. The section's own controls stay until C2.
  - Where: `useEpicDraft.ts`, `EpicDrawer.tsx`, `ModalDialog` with `placement`, the panel, section and dialog, `dataRouter.test-support.tsx`, panel and page tests.
  - Saving: `latest` plus `edits` of touched fields with the server value they were typed over. One chain, text before state, conflict is sticky until `retry()`, a refused state is dropped with its reason, `flush()` tells whether all is stored. Equal edits are dropped only right before sending.
  - Leaving: `leave()` flushes, then goes or asks. `useBlocker` covers links and Back, `beforeunload` the tab. A dialog the browser forced shut opens again while it is still rendered, so the draft is never remounted.
  - Test first: hook and drawer tests, then the panel, page, `make check` and `make typecheck`.
  - Accepted: a workspace switch that unmounts the page without navigation drops a failed draft.
- 2026-12-27 C1 DONE at 3bbe72c2. Focused tests: `useEpicDraft` 9 passed, `EpicDrawer` 13 passed, `TrackerPlanningPanel` 14 passed, `TrackerProjectPage` 191 passed. `make typecheck` and `make check` clean. Checked in a browser against the worktree stack: a forced close reopens with the draft, Back asks while the save fails, and saves then leaves when it works.
- 2026-12-27 C2 plan round 1: APPROVED, warnings adopted. Reviewed plan:
  - What: the drawer shows progress, tasks and Add task, and has a menu with Convert, Move to project and Delete. The Epic section loses those three.
  - How: every action goes through `leave()`: save, close, then start the existing action with the newest Epic, so only its own message shows. A failed save asks instead. Focus goes to New epic when the drawer's opener leaves with its Epic.
  - Where: `EpicDrawerTasks.tsx`, `EpicActionsMenu.tsx`, the drawer, the hook, both action contexts, the panel, the section, their tests and two end-to-end suites.
  - Deviation: no new `ActionsMenu`. `TrackerPlanningMenu` is reused and now opens inside a modal dialog, as the spec says.
- 2026-12-27 C2 DONE at b2412ebe. Focused tests: `useEpicDraft` 9, `EpicDrawer` 21, `TrackerPlanningPanel` 14, `epicMove` 9, `convertWork` 7, `trashWork` 6, `TrackerPlanningGroups` 36, `TrackerProjectPage` 191, all passed. End-to-end on the worktree stack: `convert-work` 2, `subtasks` 8, `planning-epics` 7 passed. `make typecheck` and `make check` clean.
- 2026-12-27 Pull requests remapped: C1 and C2 already touch 21 files, two of them documents, so pull request 1 ends there. C3 and C4 ship together, so no filter reaches users before the list it filters. No criterion changed.
- 2026-12-27 Close-out of pull request 1, code review: PASS, three notes. Two fixed in C9 (one way to read the action contexts, a panel test for Add task). Left: `TrackerEpicDialog` passes its failure text as conflict text too, because creating an Epic cannot conflict.
- 2026-12-27 Close-out of pull request 1, bug hunt: two findings.
  - Medium, proven: a second navigation while one was held cancelled itself, and the drawer stayed open with an error. Fixed in C9.
  - Low, dismissed: spaces added at the start or end of a text are dropped. The server trims both texts (`cardText` in `server/src/validators/input-length.ts`), so there is nothing to store.
- 2026-12-27 C9 plan round 1: APPROVED, its warning adopted. Reviewed plan: in `leave`, cancel an earlier held navigation only when the new way out is not a navigation itself, since the router holds one. From the warning: navigations are also held while the drawer is asking.
- 2026-12-27 C9 DONE at 55f71a1b. Two tests failed before the fix and pass after it. Focused tests: `EpicDrawer` 24, `TrackerPlanningPanel` 15, `convertWork` 7, `trashWork` 6, `epicMove` 9, all passed. `make typecheck` and `make check` clean.
- 2026-12-27 Pull request 1: `make test-gate` exit 0 at 1a59a016 (last code commit 55f71a1b). End-to-end `convert-work`, `subtasks` and `planning-epics` passed again on that commit. Audit: PASS for R5.1 to R5.8 and R5.11 as far as this slice reaches. The unchanged scroll position has no test yet and is checked in C8 (AC11). No criterion is completed here; AC6 and AC7 complete in C3.

## Amendments

- Before the freeze: pins removed from the issue, spec and criteria. User: "Buang pin dan transisi ke hotfix-in-loop karena sudah jauh mengecil".
