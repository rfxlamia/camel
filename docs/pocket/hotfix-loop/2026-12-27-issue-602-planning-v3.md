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
| AC1 | With sprints on, each task shows in exactly one group (running and planned sprints, then Backlog, which replaces "No sprint" there, in move menus, announcements and sprint dialogs). Every group has the columns status, key, title, Epic (colored icon and text), estimate (when on) and assignee. Counts use the whole group and read "n of m tasks" under a filter. Start and End sprint stay visible to managers. Edit, Ask for estimates and Delete are in a keyboard-operable overflow menu. Sprint progress and ended sprints stay available. A sprint load failure shows Try again (R1.1, R1.3, R1.6 to R1.8, R1.10; the Add a task of R1.6 belongs to AC8). | PASS | 2599f8f9; audit of pull request 6 |
| AC2 | Each sprint header shows planned hours and completion as separate figures. The "12 / 24 h" bar shows for planned and running sprints only under R1.5. Zero available time reads "12 h planned, no time available". Other cases, including a failed request, show planned hours without a bar. Unestimated open tasks are counted in the header. A stale bar is not shown as current (R1.4, R1.5, R1.9). | FAILING | — |
| AC3 | All epics opens a picker with All epics, No epic, Recent, all other Epics, New epic and Manage epics. It searches title and key. Several choices match any of them across groups. The trigger shows the name or count, with a clear action. No match and no Epics have different messages (R2.1 to R2.7, R2.9). A multi-value or No epic filter never guesses an Epic in the full create form, and never assigns a Done Epic (R2.5). | PASS | 7fa9fae7, audit round 2 of pull request 2 |
| AC4 | Status and assignee filters combine with the Epic filter in Planning only. Reordering or dropping under a filter keeps the relative order of hidden tasks. A filter without results differs from an empty project (R2.8, R3.1 to R3.3). | PASS | `usePlanningFilter` 31, `TrackerPlanningPanel` 24, `useTaskPlanning` 23, `TrackerPlanningGroups` 47, `TrackerProjectPage` 196 passed at a77d1139 |
| AC5 | A task's Epic cell opens a searchable picker with No epic. Changing the Epic keeps the sprint and place, moving between sprints keeps the Epic, and a task that leaves the filter gives a toast and moves focus (R4.1 to R4.4). A refused or failed change restores the old value and says so. | FAILING | — |
| AC6 | An Epic's overflow button opens a right drawer without changing filters. It has progress, linked tasks, Add task, Show in Planning, Convert, Move and Delete. Escape returns focus and leaves the scroll position (R5.1, R5.2, R5.6 to R5.11). Manage epics opens the drawer with a searchable list of all Epics and a Back button (R5.10). | PASS | 7fa9fae7, audit round 2 of pull request 2 |
| AC7 | Title, description and state are edited in the drawer. Saves run one at a time. Failure and conflict are visible, keep the draft and offer Try again. No exit loses unsaved text silently (R5.3 to R5.5, R5.7). | PASS | 7fa9fae7, audit round 2 of pull request 2 |
| AC8 | Add a task in a group takes its sprint, and an Epic only under R7.2. Enter saves and keeps focus, Escape leaves, failures keep each title, and the full form stays reachable (R7.1 to R7.8). | FAILING | — |
| AC9 | With sprints off, every open task, including those in hidden planned sprints, shows in one group without reordering, and Epics stay reachable. Permissions, task eligibility, Done Epic rules, explicit Epic completion and progress rules are unchanged (R1.2, R5.6, R5.8). | FAILING | — |
| AC10 | Under 768 px the picker, Filter and drawer are sheets, and rows put the title and Epic first, without sideways scrolling at 375 px. Every action works by keyboard and touch without dragging (R8.1 to R8.3). | FAILING | — |
| AC11 | An end-to-end run covers empty, single-Epic and 100-Epic projects: repeated searches, multi-select, clearing, editing and returning to the same scroll position; sprints off and estimates off; a failed save with retry; keyboard-only operation; and a filtered reorder that preserves hidden tasks. The pull requests show desktop and narrow screenshots of made-up data. | FAILING | — |

## Chunks

| # | PR | Scope | Completes | Advances | Status | Commit |
|---|----|-------|-----------|----------|--------|--------|
| C1 | 1 | Epic drawer opened from the Epic section: title, description, state, saving, conflict and exit rules | — | AC6, AC7 | DONE | 3bbe72c2 |
| C2 | 1 | Drawer progress, tasks, Add task, Convert, Move, Delete; the Edit dialog and section actions go | — | AC6, AC7 | DONE | b2412ebe |
| C3 | 2 | Epic picker and multi-value filter in Planning, Manage epics, Show in Planning | AC3, AC6, AC7 | AC4 | DONE | 9520cf8e |
| C4 | 3 | Groups with columns: rows, headers, overflow menu, Sprint progress | — | AC1 | DONE | 3bd563ef |
| C11 | 4 | One list only: "Open tasks" with sprints off; Epic sections go | — | AC1, AC9 | DONE | a1f56f3e |
| C13 | 6 | Backlog wording on Planning and in its dialogs, ADR amendment | AC1 | — | DONE | 2599f8f9 |
| C5 | 5 | Status and assignee filter, reordering under a filter | AC4 | — | DONE | a77d1139 |
| C6 | 7 | Sprint capacity route and header bar | AC2 | — | TODO | — |
| C7 | 8 | Epic cell picker and hidden-by-filters feedback | AC5 | AC8 | TODO | — |
| C8 | 8 | Inline add, narrow layout, end-to-end run | AC8, AC9, AC10, AC11 | — | TODO | — |
| C9 | 1 | Hardening: a second navigation while one is held | — | — | DONE | 55f71a1b |
| C10 | 2 | Hardening: filtered Epic for new tasks, arrow keys in Manage epics, focus after Clear filters | AC3 | — | DONE | 7fa9fae7 |
| C12 | 3 | Hardening: focus and drags through live changes, narrow row | — | — | DONE | c2fc82c8 |
| C14 | 4 | Hardening: a race in the sprints end-to-end suite | — | — | DONE | 35891936 |
| C15 | 5 | Hardening: people without a Planning row in the filter; tests under a filter | — | — | DONE | 7392abb4 |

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
- 2026-12-27 Pull request 1 merged as 33134742 (rfxlamia/camel#618). Pull request 2 starts on `feat/602-planning-list`.

### C3 plan: Epic picker, Manage epics, Show in Planning

**What.** Planning gets an "All epics" filter that takes several Epics, a "Manage epics" drawer list, and "Show in Planning" in the Epic drawer. The Epic sections stay until C4 and are not filtered; both chunks ship in pull request 2.

**Where.** All in `client/src/features/tracker/` unless noted.
- New `usePlanningFilter.ts`: chosen values from `epic` in the URL; also the Recent list in local storage.
- New `EpicFilter.tsx`: the trigger, clear button and popover.
- New `EpicManager.tsx`: the searchable list in a right-hand `ModalDialog`.
- New `TrackerEpicPanels.tsx`: extracted from `TrackerPlanningPanel.tsx` (296 lines): create dialog, drawer, manager, the "no longer in this project" toast, update and move.
- New `EpicLeaveDialog.tsx`: the "Leave with unsaved changes?" dialog, moved out of `EpicDrawer.tsx` (275 lines) to make room.
- New `planningChoices.ts`: `choicesFor`, moved out of `TrackerPlanningGroups.tsx` (283 lines). New `EpicList.tsx`: what the picker and the manager share (mark, details button, search, order, messages).
- Changed: `projectFilter.ts`, `useProjectEpicFilter.ts`, `TrackerPlanningPanel.tsx`, `TrackerSprintsPanel.tsx`, `TrackerPlanningGroups.tsx`, `EpicDrawer.tsx`, `EpicDrawerTasks.tsx`, `pages/TrackerProjectPage.tsx` (at 300 lines, must not grow), `features/board/BoardPageSurface.tsx`, `docs/pocket/rule/creative-brief.md` (one line: this filter is the exception to "no new searchable picker", because the property picker is a listbox and cannot hold a second button per option).

**How.**
1. *Filter.* `parseIdFilters("40,none,x,40")` gives unique valid values. Once Epics are loaded, unknown ids drop out; none left means no filter. The hook returns `active`, `shows(item)`, `toggle`, `clear`, `showOnly(id)` (sets `epic`, removes `status` and `assignee`, in one `setParams` call) and `newTaskEpicId` (exactly one value, an Epic, not Done). Board, List and Timeline keep `parseIdFilter`, which already reads a list as "no filter". Their new-task Epic also skips a Done Epic: `useProjectEpicFilter` returns the same `newTaskEpicId`. The page uses it for the create form, and passes it to the Board, whose quick add sends it in place of the filter (`BoardPageSurface.tsx:163`); `epic` there keeps filtering.
2. *Popover.* `TrackerPlanningPanel` renders `EpicFilter` in a row above its content and owns the dialog state (`create`, `manage`, or an Epic id with `back`). A footer or details button closes the popover, focuses the trigger and then sets that state, so every dialog, the create dialog included, returns focus to the trigger. The details button has the overflow icon. Portal, `useAnchoredPopover`, 400 px, at most the viewport. Search is focused on open. Rows are native checkboxes: All epics, No epic, Recent, All others (Done and Canceled last, state as text). A search gives one list. Recent is read once per opening, so rows do not jump while choosing. Each Epic row has a separate "Open details of RW-5" button. One row is in the Tab order at a time, with its checkbox and its details button; Arrow keys, Home and End move between rows, and Arrow up on the first row returns to search. Tab past either end closes the popover and continues from the trigger. Escape closes it and focuses the trigger. If a live update removes the focused row, search gets the focus. Footer: New epic, Manage epics. Own states for loading, failed with Try again, no Epics, and no match, with the texts of Story 2.
3. *Groups.* `TrackerSprintsPanel` and `TrackerPlanningGroups` take the filter. Rows show `shows(item)`; group items, totals and the End sprint dialog keep the whole group. A group with only hidden tasks says "No matching tasks". If every group is like that, "No tasks match these filters." with Clear filters shows above; an empty project keeps its own text. Move up and Move down send `{ over: <nearest visible key> }`, which `targetIndex` already resolves to before or after that row, so hidden tasks keep their order. Its neighbours, `TrackerPlanningDrag` and `TrackerPlanningDropArea` use the visible items only, so a group with only hidden tasks is an empty keyboard target and a drop on it means last. Drag onto a row already keeps hidden order. Removing the unused `up` and `down` placements waits for C5. The "2 of 5 tasks" count comes with the new headers in C4.
4. *Drawer.* `onShowInPlanning` and optional `onBack` go through `leave`, so they save first or ask; `go` closes the drawer and then navigates. Opening an Epic, and choosing one, adds it to Recent (last 5).
5. *Manage epics.* Rows show mark, title, key, state and progress. Choosing one opens its drawer with "Back to all epics", which returns focus to that Epic's row. The overflow button of a row opens the drawer too, as in the picker (R2.9, R5.1). Focus returns to the filter trigger.
6. *New tasks.* The two add-task props of the panel become `onAddTask(sprint, epicId?)`. Add task in a group passes `newTaskEpicId`; the drawer passes its own Epic.

**Test first.** `usePlanningFilter.test.tsx`: parse, unknown ids before and after load, one call for `showOnly`, Done Epic gives no `newTaskEpicId`, Recent order, limit and failing storage. `EpicFilter.test.tsx`: sections, search by title and key, trigger texts, toggle and clear, messages, keys, details button, focus after Escape. `TrackerPlanningGroups.test.tsx`: hidden rows, whole-group totals, no-match text, Move up past a hidden task sends C before A, keyboard drop on a group with only hidden tasks. `TrackerPlanningPanel.test.tsx`: Manage epics, Back, Show in Planning with an unsaved title and after Discard, filtered Epic deleted. `TrackerProjectPage.test.tsx`: a two-value URL shows all tasks in List and returns in Planning; Timeline with a Done Epic starts a task without it. `BoardPageSurface.subtasks.test.tsx`: quick add under a Done Epic sends no Epic.

- 2026-12-27 C3 plan review. Round 1: BLOCKED, because Board quick add sends a filtered Done Epic; drag lists, line caps and focus return were unclear. Round 2 (fresh reviewer): APPROVED with four warnings, all taken: extract `choicesFor`, watch the caps, return focus to the opener, one meaning for the overflow button. Known: a card added on a Board filtered to a Done Epic has no Epic, so the filter hides it at once.
- 2026-12-27 C3 DONE at 9520cf8e. Focused tests: `usePlanningFilter` 19, `EpicFilter` 12, `TrackerPlanningGroups` 42, `TrackerPlanningPanel` 21, `EpicDrawer` 24, `epicMove` 9, `TrackerProjectPage` 193. The Done Epic test fails with the old Board line. `make check` and `make typecheck` clean. Seen in the browser: picker, choosing, Manage epics. AC3, AC6 and AC7 turn PASS after the audit.
- 2026-12-27 Pull requests remapped to five: C3 alone touches about 30 files, a third of them tests. Pull request 2 is C3 and C10, 3 is C4, 4 is C5 and C6, 5 is C7 and C8. The scope is unchanged.
- 2026-12-27 Close-out of pull request 2, first round. Audit: FAIL, arrow keys missing in Manage epics. Code review: FAIL, no test that Board quick add keeps an open Epic. Bug hunt: Medium, a new task lost the filtered Epic while the Epics were not loaded; Low, Clear filters dropped the focus. All proven and fixed in C10. Recorded, not changed: `useEpicDraft.ts` drops a chosen state on any 4xx answer and shows the reason.

### C10 plan: hardening of the Epic filter

**What.** Four proven findings on C3 from the audit, the code review and the bug hunt.

**Where and how.** `client/src/features/tracker/`:
1. *New task loses the filtered Epic until the Epics load (Medium, regression on the Board).* `newTaskEpicId` in `epicState.ts` takes the filter value and the Epics: a numeric value is returned unless that Epic is known to be Done; "none", null and Done give undefined. `useProjectEpicFilter.ts` and `usePlanningFilter.ts` pass their value. A loaded list without that Epic already turns the filter off, so no unknown id gets through.
2. *No arrow keys in Manage epics (AC3, R2.9).* The arrow, Home and End part of the picker's `onKeyDown` moves to `EpicList.tsx` as `moveEpicFocus(event, search, controls)`. The picker passes its checkboxes, `EpicManager.tsx` its name buttons. Behaviour in the picker does not change.
3. *Clear filters drops the focus (Low).* After `filter.clear()`, `TrackerPlanningGroups.tsx` focuses the first group's heading, which already takes focus when a row goes away.
4. *Missing tests (review, BLOCKING).* Board quick add: open Epic sends its id, Done Epic sends none, failed Epic load still sends the id. Timeline "Add task" under a Done Epic starts without it.

**Test first.** Items 1 and 4 in `TrackerProjectPage.test.tsx` and `usePlanningFilter.test.tsx`; item 2 in `TrackerPlanningPanel.test.tsx`; item 3 in `TrackerPlanningGroups.test.tsx`. Items 1, 2 and 3 must fail before the change.

- 2026-12-27 C10 plan round 1: APPROVED, its line-cap warning adopted.
- 2026-12-27 C10 DONE at 7fa9fae7. The new tests failed before the change. Focused tests: `usePlanningFilter` 20, `TrackerPlanningPanel` 22, `TrackerPlanningGroups` 42, `EpicFilter` 12, `EpicDrawer` 24, `TrackerProjectPage` 196. `make check` and `make typecheck` clean.
- 2026-12-27 Pull request 2, second round on ce33a313 (code 7fa9fae7). `./scripts/test-gate.sh` exit 0: client 4298, server 2069, scripts 192. Audit round 2: PASS for AC3, AC6 and AC7. End-to-end: convert-work 2, subtasks 8, planning-epics 7 pass. The first planning-epics run failed 5 of 7, because three suites in a row used up the auth rate limit and `/me` answered 429; alone it passed. Filed as #619.
- 2026-12-27 For AC11: closing the drawer calls `focus()` without `preventScroll`, so an opener that is off screen can scroll the list. Check it end to end.
- 2026-12-27 C4 split into C4 and C11, because one plan would pass five bullets.
- 2026-12-27 Pull request 2 merged as 8bff5aaf.
- 2026-12-27 C4 plan round 1: BLOCKED, the end-to-end suites were missing. Round 2 by a fresh reviewer: APPROVED, warnings adopted.

C4 is split, because one plan would pass five bullets. C4: the groups become tables. C11: one list only (Epic sections go, "Backlog" wording with the ADR amendment, the "Open tasks" group with sprints off). Both ship in pull request 3; C4 only advances AC1; C11 completes it, and the ledger table says so. If pull request 3 passes 20 files, C11 ships as its own pull request.

### C4 plan: groups with columns

**What.** With sprints on, every group on Planning shows the same columns, a whole-group count and a short header (R1.3, R1.6, R1.7, R1.8, R1.10).

**Where and how.** `client/src/features/tracker/`:
1. *Row.* `TrackerPlanningRow.tsx` lays its Link out as a CSS grid: status, key, title, Epic (`EpicMark` plus title, or a muted dash with the text "No Epic" for screen readers), estimate (only when on), assignee (`UserAvatar` plus name on wide screens, or "Unassigned" for screen readers). Phase leaves the row; the design has no phase column. The list stays `ul`/`li`, so drag, focus and menus keep working. The title cell carries `data-task-title` for the end-to-end suites. Epic, estimate and assignee cells start with an `sr-only` label ("Epic:", "Estimate:", "Assignee:"), and the name of an assignee stays `sr-only` where it is not shown. Several assignees show their avatars side by side, as in the List. One exported grid class, with a second template for estimates off, is shared with the column labels, which are `aria-hidden`. The label row has fixed-width spacers for the drag handle and the menu button, and a row without a menu keeps an empty spacer. The grid starts at `@3xl/project`; below it the cells wrap as they do today, and C8 owns the narrow layout.
2. *Header.* `TrackerPlanningGroupHeading.tsx` takes the shown and the whole items: "5 tasks", or "2 of 5 tasks" under a filter, plus "1 of 3 done" for sprints, counted with the shared `rollup`, as the Epic drawer does. The `describeTotal` text stays until C6. Header area on `primary-100`. A chevron button beside the name collapses the group's rows for this visit; the state lives in `TrackerPlanningGroups` by group key, and the chevron sits outside the `h3`. Drag and the drop area get a list in which a collapsed group is empty, so mouse and keyboard can drop at its end; the messages "No matching tasks" and "No tasks match these filters" keep using the filtered list.
3. *Actions.* `TrackerSprintSection.tsx` keeps Start and End as buttons. Edit, Ask for estimates and Delete become `TrackerPlanningMenu` choices behind one "More actions for <sprint>" button. Dialogs give focus back to that button through `document.activeElement`, so the menu focuses its button before it runs a choice, as the row menu does.
4. *Sprint progress.* `TrackerRunningSprintFigures` sits behind a closed disclosure button and mounts only when open.
5. *Size.* `TrackerPlanningGroups.tsx` is at 298 lines: its row list and the "nothing matches" line move to `TrackerPlanningTasks.tsx`. Epics reach the row as a map by id.
6. *End-to-end suites.* `scripts/e2e/serial/sprints.e2e.mjs` and `scripts/e2e/serial/estimates.e2e.mjs` read the title through `data-task-title`, open the menu before Edit, Delete and Ask for estimates, open Sprint progress before the report, and match status and title in the new order. Both run before the chunk is done.

**Test first.** Row cells including no Epic, no assignee and estimates off (`TrackerPlanningGroups.test.tsx`); "2 of 5 tasks" with whole-group totals; collapse keeps actions, shows no false empty message and takes a keyboard drop; menu by keyboard, members see none, focus returns after Edit and Delete dialogs; figures load only after opening Sprint progress; a sprint load failure shows Try again and no Backlog (`TrackerSprintsPanel.test.tsx`).

**Not here.** Capacity bar (C6), changing the Epic in the cell (C7), inline add and narrow layout (C8).

**Adopted from review round 2 (APPROVED).** The Epic cell reads "No Epic" only when the task has none; an Epic that is not loaded shows "…". The sprint heading reaches `TrackerSprintSection` as one prebuilt node, so `TrackerSprintsPanel.tsx` stays under 300 lines. Tests for absent actions open the menu first. The sprints suite opens Sprint progress in both sessions, and again after a sprint ends. All tracks but title and Epic have a fixed width, the breakpoints are `/project` container variants, the status name stays text, "n of m done" is left out when `rollup` has no figure, and group names use `text-md`.
- 2026-12-27 C4 DONE at 3bd563ef. Focused tests: `TrackerPlanningGroups` 45, `TrackerSprintsPanel` 34, `TrackerPlanningPanel` 22, `TrackerProjectPage` 196. End-to-end: sprints 9, estimates 9. `make check` and `make typecheck` clean. Seen in the browser.
- 2026-12-27 Pull request 3, C4 at 3bd563ef: audit PASS on the clauses of AC1 in its scope. Code review: no blocking finding, five notes. Bug hunt: one Medium, two Low, all reproduced with failing tests and fixed in C12.
- 2026-12-27 C12 (hardening) plan: APPROVED in round 1, warnings adopted: the menu follows which choices it has, not how many, and a drop on the Task's own closed group stays no move.
- 2026-12-27 C12 DONE at c2fc82c8. Focused tests: `TrackerSprintsPanel` 36, `TrackerPlanningGroups` 47, `TrackerPlanningPanel` 22. `make check` and `make typecheck` clean. Narrow row seen in the browser at 390 px.
- 2026-12-27 C11 plan round 1: BLOCKED, four end-to-end suites were missing. Round 2 by a fresh reviewer: APPROVED; split into C11 and C13 for the 20-file limit. Six pull requests: C4 and C12; C11; C13, C5 and C6; C7 and C8.
- 2026-12-27 Pull request 3: `make test-gate` exit 0 at 40d4a03e (last code commit c2fc82c8): server 2069, client 4307, scripts 192. End-to-end sprints 9, estimates 9, planning-epics 7, subtasks 8. Independent audit of C4 and C12: PASS on the clauses of AC1 in scope; AC3, AC6 and AC7 not broken. AC1 stays FAILING until C13.
- 2026-12-27 C11 DONE at a1f56f3e. Focused tests: `TrackerPlanningPanel` 17, `TrackerPlanningGroups` 47, `TrackerSprintsPanel` 36, `epicMove` 9, `TrackerProjectPage` 196. End-to-end: planning-epics 7, subtasks 8, convert-work 2. `make check` and `make typecheck` clean. Seen in the browser with sprints on and off. The sprint panel stays mounted while planning is off, so an open sprint form is still closed with a message.
- 2026-12-27 Pull request 4, C11 at a1f56f3e: audit PASS on the clauses of AC1 and AC9 in its scope. Code review: PASS. Bug hunt: one Low, reproduced on `main` too and filed as #622 (focus is lost when sprint planning is switched elsewhere).
- 2026-12-27 End-to-end `sprints` failed at 0dea19a0 in one step, and the next step because of it: after the click on List, Planning is still on screen for a moment and now shows the task title too. The product is right. C14 plan (APPROVED in round 1): the suite waits until the region "Open tasks" is gone. The gate at 0dea19a0 failed to load two client files, because a shared Vitest cache was rewritten by another run; it is repeated on C14.
- 2026-12-27 The filter alone changes about 18 files, so there are seven pull requests: C5 is 5, C13 and C6 are 6, C7 and C8 are 7. The scope is unchanged.
- 2026-12-27 Pull request 4: `make test-gate` exit 0 at bd2a55c0 (last code commit 35891936): server 2069, client 4302, scripts 192. End-to-end sprints 9 and convert-work 2 on that commit; estimates 9, planning-epics 7, subtasks 8 at 0dea19a0, with the same product code. Second audit after C14: PASS.
- 2026-12-27 C5 plan round 1: BLOCKED ("All epics" followed the whole filter). Round 2 by a fresh reviewer: APPROVED, three notes adopted.
- 2026-12-27 C5 DONE at a77d1139. Focused tests as in AC4, and `EpicFilter` 12, `TrackerSprintsPanel` 36, `TrackerEndedSprints` 9, `epicMove` 9, `TrackerSprintEndDialog` 11. `make check` and `make typecheck` clean. Seen in the browser. The people for the filter come from their own `usePlanningPeople.ts`, so that the filter's hook needs no request.
- 2026-12-27 Pull request 5, C5 at a77d1139: audit PASS (AC4 met). Code review: PASS, two missing tests. Bug hunt: one Low, reproduced with a failing test. C15 plan: APPROVED in round 1.
- 2026-12-27 C15 DONE at 7392abb4. Focused tests: `TrackerPlanningPanel` 24, `TrackerPlanningGroups` 49. `make check` and `make typecheck` clean.
- 2026-12-27 Pull request 5: `make test-gate` exit 0 at 6cf5f185 (last code commit 7392abb4): server 2069, client 4324, scripts 192. End-to-end sprints 9, estimates 9, planning-epics 7, subtasks 8. Second audit after C15: PASS, AC4 met.
- 2026-12-27 C13 DONE at 2599f8f9, following item 1 of the reviewed C11 plan. The tests failed first under the new name. Focused tests: `TrackerPlanningGroups` 49, `TrackerSprintsPanel` 36, `TrackerEndedSprints` 9, `TrackerSprintEndDialog` 11, `useTaskPlanning` 23, `TrackerProjectPage` 196, `TrackerDetailPage` 79. `make check` and `make typecheck` clean. C13 changes 17 files and C6 about 15, so they ship apart, as the plan foresaw: C13 is pull request 6, C6 is 7, C7 and C8 are 8. The scope is unchanged.
- 2026-12-27 Pull request 6: `make test-gate` exit 0 at bad7e070 (last code commit 2599f8f9): server 2069, client 4324, scripts 192. End-to-end sprints 9, estimates 9, planning-epics 7, subtasks 8. The later merge of `main` at a380ec61 has the same content. Independent audit: PASS, AC1 met in full. Code review: PASS; two stale comments (`sprintPlanning.ts`, `trackerSprintApi.ts`) are corrected with C6. Bug hunt: one Low, dismissed: a sprint that somebody names "Backlog" looks like the group, as one named "No sprint" did before.

### C12 plan: hardening of the Planning groups

**What.** Findings on C4 from the bug hunt (one Medium, two Low) and the code review (notes).

**Where and how.** `client/src/features/tracker/`:
1. *A sprint goes away under its open menu (Medium).* `TrackerSprintSection.tsx` passes `onLost` to `PlanningMenuButton`: after React has taken it out, and only when the focus is on the body, `focusPage()`.
2. *An open menu loses the focused entry (Low).* The focus effect in `TrackerPlanningMenu.tsx` also runs when the number of choices changes, and focuses the first entry only when the focus is outside the menu.
3. *A drag is dropped without a move when its group closes meanwhile (Low).* `TrackerPlanningDrag.tsx` takes all `items` and finds the dragged Task there instead of in the drop groups.
4. *Narrow row (review).* Below the `/project` breakpoint the title comes first on its own line, as before C4. The assignee cell may wrap.
5. *Tests (review).* The "Estimate" column label shows with estimates on; Start and More actions stay when a group is closed.

**Test first.** 1 and 2 in `TrackerSprintsPanel.test.tsx`: the sprint is deleted, or started, elsewhere under its open menu. 3 in `TrackerPlanningGroups.test.tsx`: close the group during a keyboard drag, drop, one move is sent. All three must fail before the change. 4 is seen in the browser at 390 px.

### C11 plan: one list only

**What.** Planning has one task list and no Epic sections, with sprints on or off, and says "Backlog" (R1.1, R1.2; completes AC1).

**Split after review round 2 (file limit).** C11 keeps items 2 to 5: the Epic sections go and "Open tasks" comes. C13 takes item 1, the wording and the ADR, and ships with the status and assignee filter, so the number of pull requests stays six. AC1 completes with C13.

**Where and how.** `client/src/features/tracker/`:
1. *Wording.* `groupName(null)` gives "Backlog", which covers the heading, move menu, announcements and Add task. "Backlog" also replaces "No sprint" in `TrackerSprintEndDialog.tsx`, `TrackerSprintDeleteDialog.tsx` and the ended sprints' "Moved to". The task page's sprint field and the Subtask sprint line (`TrackerSprintField.tsx`) keep "No sprint" through their own label, because a status is called Backlog there. The sprint filter in `TrackerProjectToolbar.tsx` keeps "No sprint", because it also finds closed tasks. `docs/pocket/adr/2026-12-project-planning.md` gets an amendment of 2026-12-27, and its line 71 the new name. The project tour (`projectTour.ts:38`) says "Planning to plan tasks and filter them by Epic".
2. *Epic sections go.* `TrackerEpicSection.tsx` is deleted. `TrackerPlanningPanel.tsx` loses the Epics heading, its New epic button, the open sections, the state select and the Epics empty state. Creating stays in the filter's New epic, details in the drawer, and a failed Epic load in the picker. `TrackerEpicPanels` calls `filter.remember` for a created Epic, so it is the first Recent one, and a toast says "CA-41 created", in place of opening its section; the `onCreated` prop goes. Every drawer now opens from the filter button, so the panel's lost-opener effect and the `opener` argument go too.
3. *Sprints off.* A new `TrackerOpenTasks.tsx` shows one group, "Open tasks", with every open task of the project in List order (phase, then position), walking the project's phases and then no phase, without Subtasks and closed tasks. It keeps its own closed state. It uses `TrackerPlanningTasks`, the same heading and `NothingMatches`; both take the group's `name` and `emptyText` as props instead of deriving them from the sprint. Its rows have no handle and no menu: `TrackerPlanningRow` splits into the row's link, which both lists use, and the sortable shell around it. The list keeps the spacers for handle and menu, so labels and rows stay aligned. Add task starts one without a sprint, in the filtered Epic. Empty text: "Open tasks of this project show up here."
4. *End-to-end.* All open the drawer through the filter's list and expect the focus back on "Filter by epic":
   - `serial/planning-epics.e2e.mjs`: first screen, creating, progress, state and links, all in the drawer.
   - `serial/subtasks.e2e.mjs`: state (line 290) and the Epic region (460 to 490).
   - `convert/convert-work.e2e.mjs`: opening details (154 to 162).
   - `serial/sprints.e2e.mjs`: `NONE`, and "Open tasks" instead of "New epic" while planning is off (510).
   - `serial/estimates.e2e.mjs`: `NONE`.
5. *Client tests to rewrite.* `TrackerPlanningPanel`, `TrackerProjectPage` (2340 to 2495, 3033 to 3039, 3091, 3249 to 3448; not the toolbar option at 2941), `TrackerSprintsPanel` (435, 445), `epicMove` (140 to 156), `TrackerPlanningGroups` (189), `TrackerEndedSprints` (157), `TrackerSprintEndDialog`, `useTaskPlanning` (129) and the tour test.

**Test first.** Wording in the menu, the announcement and both dialogs; sprints off: List order, tasks of a hidden planned sprint, no closed task or Subtask, no Reorder or Move button, filter with its count and Clear filters, Add task; no Epic section in either mode; a created Epic is first in Recent; the drawer still opens from the picker, and focus returns there after a delete or a move to another project.

**Not here.** Capacity (C6), the Epic cell (C7), inline add and narrow layout (C8).

### C5 plan: status and assignee filter on Planning

**What.** A Filter button beside the Epic filter narrows Planning by status and assignee, both multi-select (R3.1 to R3.3); ordering under a filter keeps hidden Tasks in place (R2.8). Completes AC4.

**Where and how.** `client/src/features/tracker/`:
1. *State.* `usePlanningFilter.ts` also reads `status` and `assignee` from the URL with `parseIdFilters`; "none" counts only for `assignee`. It takes the page's `statuses` and the people that can be chosen: workspace members (`useWorkspaceMembers` of the comments module, if the module rules allow it, else the same API call) and everyone assigned to one of the project's Tasks. An unknown id is ignored once its list has loaded; `useWorkspaceMembers` answers an empty list while loading and after a failure, so people are trusted until it holds somebody, and statuses likewise until the page has some. A Task shows when it matches the Epics, the statuses and the people; values in one field add up.
2. *Parts of the filter.* `filter.active` means any of the three. What concerns only Epics asks `chosen.length` instead: the clear button of `EpicFilter` and the "All epics" box in `EpicFilterPicker.tsx:211`. `clear()` stays Epic-only; a new `clearAll()`, one URL change, serves both users of `NothingMatches`. A new Task's Epic still depends on the Epic filter alone: the scenarios of R7.2 speak of Epic values, and somebody who also narrows to a person still plans that Epic. `showOnly` already clears the other two.
3. *Button.* New `PlanningFilterButton.tsx`: "Filter" with the number of statuses and people chosen, without Epics, named "Filter, 2 chosen"; a panel on `useAnchoredPopover` with two checkbox groups in `fieldset`s, Status (every status, in its order, with its glyph) and Assignee (Unassigned first), and "Clear" while something is chosen, which moves the focus to the first box. A live change that takes the focused box away does the same. Escape gives the focus back; Tab past either end leaves for the button, as in the Epic filter. Other views never read these two parameters.
4. *Order.* A drop already names the row it lands on, `{ over }`, and stays as it is. Move up and Move down (`planningChoices.ts`) name the visible neighbour with its side instead: `{ above: key }` and `{ below: key }`. They replace the unused "up" and "down" in `useTaskPlanning.ts`. A queued move is placed when it runs, so a second one past the same row finds the Task already on that side directly beside it and sends nothing, where `{ over }` would swap back. When the named row has left the group meanwhile, nothing is sent. The tests of "up" and "down" are rewritten with the new placements, none is dropped; the test of two quick moves names two successive neighbours, and the same row twice gets its own.

**Tests that render the panel** stub `getWorkspaceMembers`, also pending and failed.

**Test first.** "All epics" stays ticked under a status filter; `usePlanningFilter` through the panel: each field, both with an Epic, Unassigned, unknown and malformed ids, reload from the URL; the button's name, keyboard, Escape and Clear; "Clear filters" empties all three; the Epic clear button leaves the others; the same with sprints off; two quick moves past one row; Move up, Move down and a drop under a filter over a hidden Task, by what is sent and the resulting order; no Tasks at all shows the group's own text and not "No tasks match". Other views with `?status=` in the URL show every Task.

**Size.** About 18 files, so this is a pull request of its own.

**Not here.** The toast for a Task that a change hides (C7), the sheet on narrow screens (C8).

### C15 plan: hardening of the status and assignee filter

**What.** One Low finding of the bug hunt and the test gaps of the code review and the audit.

1. *People without a row (Low).* `usePlanningPeople.ts` skips Subtasks (`item.parent`), which Planning never lists. Somebody with only closed Tasks outside a sprint stays listed: reopening shows them again, and the rule stays one line.
2. *Tests.* `TrackerPlanningPanel.test.tsx`: a non-member assigned only to a Subtask is not offered; fails before the change. `TrackerPlanningGroups.test.tsx`, with sprints on: "Clear filters" also takes off a status and an assignee; Move down past a hidden Task keeps it in place among the others; a Task dropped on "No sprint" under a filter goes after the hidden ones.

No other change.

## Amendments

- Before the freeze: pins removed from the issue, spec and criteria. User: "Buang pin dan transisi ke hotfix-in-loop karena sudah jauh mengecil".
