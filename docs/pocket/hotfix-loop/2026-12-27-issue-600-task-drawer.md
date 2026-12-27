# Hotfix Loop: #600 Open task details in a drawer and retire the full-page Tracker detail

- Issue: https://github.com/rfxlamia/camel/issues/600
- Branch: feat/600-task-drawer
- Baseline SHA: afc0b6ef63ce051147c66fb7bded5f135aa3e55f
- Education: implement-by-agent
- Sync: off
- Pacing: batch run for one PR (authorized 2026-12-27)
- Effort agreed with the user 2026-12-27: about 55 files (limit 60), 3 chunks (limit 6), 9 subagents (limit 18), one PR

## What the user does differently

They read and edit a task from Planning, a project, Workload, Search or Inbox without leaving that page. Closing the drawer leaves them where they were, so Back is no longer a guess.

## Acceptance Criteria (frozen 2026-12-27)

| AC | Statement | Status | Evidence |
|----|-----------|--------|----------|
| AC1 | Selecting a task on Planning, in an open Epic drawer, on a project's Timeline, List, Board and Reports, in Workload, in Inbox, Search and Starred, among the estimates asked, and a task without a column or a Subtask on the workspace Board, List and Timeline or in the Board's card panel, opens a drawer on the right. The page underneath stays mounted: same path, filters, view and scroll position. A change saved in the drawer shows on that page without a reload. (A column task on the workspace Board, and a card without a key, keep the card panel.) | PASS | client suite 4354 passed @ 3214b685; browser: List, Planning, Board, Timeline, Reports, Dashboard, Team, Inbox, Search, Starred open the drawer and Escape returns to the same address |
| AC2 | The drawer has an X and no Back button. X, Escape and the browser's Back button each close it. | PASS | `npm run test --workspace=client -- src/layout src/features/tracker/EpicDrawer …` 312 passed @ 61cc0293 |
| AC3 | After closing, the page and context it was opened from are shown, including an open Epic drawer; one more browser Back leaves that page instead of doing nothing. | PASS | `npm run test --workspace=client -- src/layout src/features/tracker/EpicDrawer …` 312 passed @ 61cc0293 |
| AC4 | Opening a Subtask, parent or dependency inside the drawer replaces its content and leaves the page underneath alone. | PASS | `npm run test --workspace=client -- src/layout src/features/tracker/EpicDrawer …` 312 passed @ 61cc0293 |
| AC5 | The drawer shows checklist, images and comments of a Task that has a column. | PASS | `TaskDetail.test.tsx` "Sections of 7/42" for a column task; seen in the browser on PD-1 @ d91047a5 |
| AC6 | Closing the drawer, or leaving it another way inside the app, with an unsaved draft asks first. "Keep editing" keeps drawer and text; "Discard changes" closes. | PASS | `npm run test --workspace=client -- src/layout src/features/tracker/EpicDrawer …` 312 passed @ 61cc0293 |
| AC7 | The full-page detail no longer exists. `/tracker/:key` (hash kept) opens that task in the drawer over the Board, an old project or index link still redirects as before, and a refresh or a shared `?task=<key>` link opens the drawer. No product code links to `/tracker/...`. | PASS | e2e 65 passed @ e333351c; `LegacyTaskRedirect.test.tsx`; browser: `/tracker/PD-1` opens the drawer over the Board |
| AC8 | Pickers, dialogs, image upload and toasts of the task work inside the drawer, at desktop width and at 375px without horizontal scroll. Escape closes only the topmost layer (picker, popover, dialog), then the drawer. | PASS | `ModalDialog.layers.test.tsx`; browser at 1477 and 375px: every picker, upload, error toast and Escape inside the drawer, `scrollWidth` = `clientWidth` @ d91047a5 |

Out of scope: the workspace Board's card panel, the My Work sheet, the `/api/.../tracker/...` endpoints, `Tracker*` file names.

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1a | The drawer replaces the page: shell over any page (`?task=`), URL and history, leave question, `/tracker/:key` redirects to it; opened from Planning and the Epic drawer | AC2, AC3, AC4, AC6 | AC1, AC7 | DONE | 61cc0293 |
| C1b | What the task needs inside the drawer: checklist, images and comments for column tasks, popovers, toasts, Escape, container layout | AC5, AC8 | | DONE | d91047a5 |
| C2 | Every other link: project views, Board, Workload, Inbox, Search, Starred, Focus, My Work | AC1 | AC7 | DONE | 3214b685 |
| C3 | Leftovers of the page and e2e | AC7 | | DONE | e333351c |
| H1 | Settings above the drawer, Focus asks first, review notes | — | — | DONE | cd91669a |

## Log

- 2026-12-27 advisor approval: the list matches the issue and what the user was told, with three edits (column tasks from every page but the workspace Board, saves show underneath, Escape by layer). Frozen with them. C1 split into C1a and C1b before any code.

- 2026-12-27 C1a plan review round 1: BLOCKED, 3 CRITICAL (unstable callbacks, sticking latch, workspace overlay). Fixed in the plan below.

### C1a plan

1. New `client/src/shared/taskLink.ts` (test first): `taskPath(key, hash?)` gives the address `/board?task=<key>`; `useTaskLink()` returns `(href) => { to, replace, state }`. A task address becomes the current pathname and search with `task` merged in (hash of the address kept); any other href passes through. It pushes with a state marker; when a task is already open it replaces and keeps the current state, so browser Back always closes the drawer.
2. `git mv pages/TrackerDetailPage.tsx layout/TaskDetail.tsx` (props `routeKey`, `actionsSlot`, `onGone`, `onStay` in place of route params, header and Back; split under 300 lines) with its test. `useTrackerDetailData` takes `onGone()` and `onRenamed(key)` instead of `navigate`. `TrackerDetailHeader.tsx` is deleted.
3. New `layout/TaskDrawer.tsx`, lazy in the non-Focus branch of `AppLayout`, shown while `task` is in the URL: one `ModalDialog placement="right"` that stays mounted while `TaskDetail` inside is keyed by task. New ModalDialog prop `wide` (max-w-200, sticky header). Close: `navigate(-1)` with the marker, otherwise a replace that drops `task`; a second close while one runs is ignored.
4. `TaskDetail` mounts a small guard only while the draft is dirty: `useBlocker` for a change of pathname or `task`, unless the task was deleted, asking with the existing `EpicLeaveDialog`. Mounted after an open Epic drawer's blocker, so it is the one the router asks; a test pins a dirty task over an open Epic drawer.
5. `tracker/:key` becomes `LegacyTaskRedirect` (replace, hash kept) to `taskPath`; links in `TrackerPlanningRow` (with `#estimate`), `EpicDrawerTasks` and `TaskDetail` (parent, dependency) and `SubtaskRows` use `useTaskLink`. Tests first: open, X, Escape, Back, refresh link without marker, filters kept, subtask replace, dirty stay/discard, deleted while dirty, old URL.

Amended after review round 1 (BLOCKED: 3 CRITICAL):

- `onGone` and `onRenamed` have stable identities (they read the location through a ref), so neither reloads the task nor subscribes again. A test counts one load per opened task.
- The "a close is running" latch is cleared when the guard answers "stay", when the guard unmounts (a save that lands while it asks), and on every location change. A deleted task goes past both latch and guard. `proceed()` and `reset()` are only called from the mounted guard's own buttons. Tests: save lands while the question is open, then X works; deletion while the question is open closes.
- The drawer renders only when no workspace overlay is required (`!overlayRequired`) and a workspace is active; tested with a shared link.
- A task address is exactly what `taskPath` returns: path `/board` with a `task` parameter. Callers never write `/tracker/...`.
- `LegacyTaskRedirect` lives beside `LegacyProjectRedirect` in `features/tracker`; it and `EpicLeaveDialog` are exported from the index. The lazy drawer gets its own `<Suspense fallback={null}>`.
- Not found, or a failed load: "Task not found." with a "Close" button. Closing without the marker drops `task` and the hash.
- A rename of the key skips the guard, like a deletion.
- Tests that move with the page: `TrackerDetailPage.test.tsx` (onto `DataRouter`), `TrackerDetailPage.archived.test.tsx`, `StarredTaskControls.test.tsx`; changed hrefs in the Epic drawer, Subtask, Planning, ContextPanel and project page tests.

- Round 2 (APPROVED, 4 WARNING, all taken): the overlay check gates only the opening, so an open draft is never dropped (known limit: an invite that turns up meanwhile waits until the drawer closes); a deletion closes once and answers an open question instead of navigating again; the bypass is a ref set before navigating; a rename keeps the history marker.

- 2026-12-27 C1a DONE 61cc0293. Verify: 312 + 320 focused client tests passed, `make check` passed, `tsc -b` clean; seen in the browser over Planning at 1477px.

### C1b plan

Round 1 BLOCKED: the inline label picker portals to `document.body` too; a cancelled file chooser would close the drawer; Escape with focus on an option of an open picker would close the drawer. All warnings taken as well. Round 2 plan, each step with its test first:

1. **Sections.** `TaskDetail` shows `SubtaskCardSections` for every item with `source === "board"`; the comments that say otherwise are corrected. A comment that was started counts as an unsaved draft (AC6): `CommentComposer` reports whether it holds text or images through an optional `onDraftChange`, passed on by `CommentsSection` and `SubtaskCardSections`; `TaskDetail` mounts `TaskLeaveGuard` for it as for its own fields. Not covered: the one-line "add" inputs of the checklist and Subtasks. Tests: a column task shows the sections; a started comment asks before closing, a posted one does not.
2. **Only the topmost layer closes.** `ModalDialog` ignores a `defaultPrevented` Escape, and a `cancel` whose target is not the dialog itself (it bubbles from a file input). `TrackerPropertyPicker` handles Escape on its root while open, not only in its search box. `FocusSwitchDialog` listens in the capture phase and stops the keys it handles. Tests: one per case, inside a `ModalDialog`.
3. **Portals.** `ImageUploadPopover` and the inline variant of `TrackerPropertyPicker` render into the trigger's closest `dialog`, else `document.body`, as `TrackerPlanningMenu.tsx:88` does. Tests: both are inside the dialog; without one, in the body.
4. **Toasts.** `TaskDrawer` renders `ToastHost` inside its dialog and `AppLayout` leaves its own out while the drawer shows. Test: one toast with the drawer open, one with it closed.
5. **Layout.** The drawer is as wide as the viewport up to 50rem, so the `lg:` classes of `TaskDetail`, `TrackerDetailRail` and `TrackerProperties`, which nothing else uses, become `md:`. No containers. Browser check at 1477px and 375px: every picker opened, upload, toast, focus dialog over the content, no horizontal scroll.

- 2026-12-27 C1b plan round 2 APPROVED (5 warnings, all taken: `md:px-6` dropped, on a phone a property panel opens below its row, `stopPropagation` before the `defaultPrevented` check, draft flag ends on unmount, one guard).
- 2026-12-27 C1b DONE d91047a5. Verify: 806 + 2225 focused client tests, 3 expectations of the old behaviour updated and re-run green; `make check` passed.

- 2026-12-27 Paused before C2: 43 files changed so far; C2 and C3 need about 39 more (19 product, 20 test and e2e files), about 82 in all, which passes the agreed limit of 60. Asked the user. Subagents used: 4 of 18.

- 2026-12-27 The user raised the file limit from 60 to 90 ("Boleh, lanjut"). The other limits stand.

### C2 plan

Round 1 BLOCKED: `subscribeToMyWorkMutations` never fires for a save in the drawer; live notifications come without a task key. Fixed in steps 3 and 4; all warnings taken in steps 2 to 4. Round 2 plan:

Rule: on every page but the workspace Board, List and Timeline, a task with a key opens its drawer (`taskPath(key)` through `useTaskLink` or `useOpenTask`), with or without a column. Tests first: each file below has one that names the old address; it changes to the new one, plus the new tests named here.

1. **Helper.** `useOpenTask` returns a stable function (it reads the location when called), because the Board passes it to memoized cards. Test: same identity after a navigation.
2. **Board and project views.** `BoardPageSurface.onOpenCard`, `BoardUnplacedGroup`, `TrackerProjectPage` (Timeline), `EstimatesAsked`, `TrackerRowShell`, and `ProjectReports` with `taskPath(item.key)` also for tasks with a column. `UnifiedListRow` opens the drawer; `UnifiedBoardListRow` (workspace List) passes `cardPanel`, which keeps `/board/card/:id` for `source === "board"` without a parent. `useRoutedCard` redirects to `taskPath` (replace), but with a `task` already in the URL it keeps that search and only drops the card: a drawer over the panel stays. "Open on board" in the drawer goes to `/board/card/:id` unless it is a Subtask, so the panel's history and delete stay reachable. Tests also: a Subtask in the workspace List, a column task in Reports, the panel closing under an open drawer.
3. **Workload, Dashboard, My Work.** `WorkloadItemRow` uses `taskPath(item.key)`. `TeamPage` and `WorkloadMemberItems` refetch quietly on the Board's `refreshTick`, as the Inbox and the Dashboard's `AttentionSection` do: it moves after every `card.*` and `tracker.updated` event, so after any save, while the drawer is still open. Test: a new tick refetches the summary and the open list. My Work keeps `workItemSourcePath`, whose task address becomes `taskPath`: it may switch workspace first, so it opens over the Board.
4. **Search, Starred, Inbox, Focus.** Server: `serializeNavigationTarget` returns `/board?task=KEY` for every task with a key, `/board/card/:id` without one; the return path of a Focus session on a task without a column is the same address; `withTaskKeys` adds the key of every notification with a card, and `insertNotification` returns rows with it, so that live ones have it too (reminders and sprint notices have no card). Test on the pushed row. Client: both ways of `GlobalSearch` (link and Enter), `StarredSidebar` and the Inbox link open them over the page. The Inbox shows "Buka task" when there is a key and "Buka kartu" only without one. `closeOnOwnLink` in the bell compares with the address the link really has.
5. **Browser check** on the demo workspace: each listed page opens the drawer with path, filters and scroll kept, and a changed status shows underneath: List, Timeline, Board, Reports, Planning, Epic drawer, Team, Dashboard, Inbox, Search, Starred.

- 2026-12-27 C2 plan round 2 APPROVED (6 warnings, all taken: `useRoutedCard` keeps search, hash and state of an open drawer; the leave guard asks only when the task changes; line caps; Reports keep their figures while they load again; a key that cannot be read does not drop the live notification; "Open on board" is not offered for an archived project already). Messages (`ThreadPane`) keep their card link: the criteria do not list them.
- 2026-12-27 C2 DONE 3214b685. Verify: whole client suite 4354 passed, whole server suite 2069 passed, `make check` and both type checks clean. Integration tests of notifications, search, starred, focus and my-work on a throwaway database: 222 passed, 1 failed only because its first notification had id 1 in an empty database; it passes on a second run. Seen in the browser at 1477px: List, Planning, Board, Timeline, Reports, Dashboard, Search (Enter), Starred and `/tracker/PD-1` each opened the drawer and Escape returned to the same address. Not seen there: Team and Inbox, which are empty for the demo user. Found and fixed on the way: a failed load of the task was an unhandled rejection.

### C3 plan

1. `AppHeader` loses `TRACKER_DETAIL` and its `/tracker/` branch: nothing is rendered there any more. `AppLayout.test.tsx` drops that case. The header of the Board shows after the redirect.
2. e2e: `board-filters.e2e.mjs` (three waits) and `timeline.e2e.mjs` (one wait) expect the page's own address plus `task=KEY` instead of `/tracker/KEY`; Back still returns to the page. Tests that only visit `/tracker/KEY` stay, as cover for old links. Every e2e file that opens a task runs locally against a throwaway database.
3. The comment of `SubtaskRows` no longer names a detail page. The routes `/tracker`, `/tracker/p/:id` and `/tracker/:key` stay as redirects. A search for `/tracker/` in product code finds only those redirects and API paths.
4. Browser: a task on Team and one in the Inbox open the drawer (the rest of AC1).

- 2026-12-27 C3 plan round 1 BLOCKED: `planning-epics.e2e.mjs` expects the Epic drawer to be gone after a task was opened from it; `AppLayout.test.tsx` renders `/tracker/p1` in a second place; the file limit.
- 2026-12-27 e2e on a production build and a throwaway database, before C3. All pass in estimates, sprints, subtasks, convert (3 files), focus-picker, custom-columns, my-work-status, collaboration and card-details-reveal. Only expectations of the old page fail: `board-filters` (2 of 22 tests), `timeline` (1 of 6), `dashboard-item-titles` (4 of 4), `planning-epics` (2 of 7).
- 2026-12-27 Paused before C3 at 87 changed files. C3 needs 5 more (`AppHeader` and those 4 e2e files), 92 in all, and `form-controls-audit.md` still names the old page; this passes the limit of 90. Asked the user. Subagents used: 7 of 18.

- 2026-12-27 The user raised the file limit from 90 to 100 ("Boleh, lanjut"). The other limits stand.

### C3 plan, round 2

1. **Header.** `AppHeader.tsx` loses `TRACKER_DETAIL`, its `/tracker/` branch and the `ListTodo` import. `AppLayout.test.tsx`: the `/tracker/CA-1` case goes; its two test pages `/tracker/p1` and `/tracker/p2` (own crumbs, own leading tile) move under `/projects/` with the tint of Projects.
2. **e2e, only the expectations that a run on a production build showed to fail.**
   - `board-filters`: line 1042 waits for `task=KEY` on the Timeline's own address; lines 1237 and 1242 wait for `${projectBoard}&task=KEY`. Back returns as before.
   - `timeline`: line 486 waits for `task=KEY` on the project's address.
   - `serial/dashboard-item-titles`: the link of an item is `/dashboard?task=KEY`.
   - `serial/planning-epics`: the status is picked inside the dialog named by the task's key, because the Epic drawer below has a "Done" option too. After it, the Epic drawer is still open and shows "2 of 2 tasks" by itself; the test asserts that instead of opening it again.
3. **Words.** `SubtaskRows` no longer says "detail page"; `form-controls-audit.md` names `layout/TaskDraftFields.tsx`.
4. The routes `/tracker`, `/tracker/p/:id` and `/tracker/:key` stay as redirects; tests that visit `/tracker/KEY` stay as cover for old links.
5. **Verify.** Client suite, `make check`, type check; the four e2e files plus `estimates`, `sprints` and `subtasks` against a production build and a throwaway database; browser: a task on Team and one in the Inbox (rest of AC1).

- 2026-12-27 C3 plan round 2 APPROVED (1 warning, taken: the task drawer is closed before the Epic's state is set).
- 2026-12-27 C3 DONE e333351c. Verify: `make check` and type check clean; layout tests 288 passed; e2e on a production build and a throwaway database: board-filters 22, timeline 6, dashboard-item-titles 4, planning-epics 7, estimates 9, sprints 9, subtasks 8, all passed. Seen in the browser there: a task on Team and a live notification ("Buka task") opened the drawer over `/team`; Escape returned to `/team`. No product code links to `/tracker/...`; only the redirects are left. Files: 92 of 100. Subagents: 8 of 18.

- 2026-12-27 Close-out on 6cf6948c: `make test-gate` exit 0 (client 4353, server 2069 passed, scripts 223 and 192); AC audit PASS (8 of 8 MET); code review PASS with 5 notes; bug hunt: 2 Medium, 5 Low or suspected. Subagents: 11 of 18.
- 2026-12-27 Findings. Medium, proven: (1) Search > Settings over a drawer with a draft opens Settings behind the drawer, seen in the browser; (2) "Focus on this task" starts or switches the session before the draft question, so "Keep editing" comes too late. Low: (3) a workspace change under an open drawer keeps the old task, predates; (4) no warning on reload or tab close, predates; (5) after Search > Settings over a clean drawer focus starts on `body`, though Escape and Tab work, gone with (1); (6) a card deleted under a drawer leaves one Back that does nothing; (7) focus return after Inbox or Search.
- 2026-12-27 Hardening chunk H1, plan:
  1. Settings above the drawer: while a task drawer is open (`openTaskKey(search)`), `GlobalSearch` dismisses nothing and passes `openSettings` the topmost open dialog other than its own as `container`; `SettingsModalContext` renders `SettingsModal` there with `createPortal`. Drawer and draft stay, no question is asked. `SettingsModal` also calls `preventDefault()` on the Escape it takes, or the browser would cancel the dialog around it. Without a drawer nothing changes.
  2. Focus asks first: `FocusEntryButton` gets optional `beforeFocus(go)` and `onLeave()`. `TaskDetail` with a draft shows the leave question before `go` runs. "Keep editing" starts nothing; "Discard changes" runs `go`, and only the navigation to `/focus` that follows skips the guard, so a refused session keeps the draft and its guard.
  3. Review notes: `UnifiedListRow` uses `workItemSourcePath`; the unused `replace` of `getMissingCardRedirect` goes; tests for `TeamPage` reloading on `refreshTick` and for a comment draft through the real `SubtaskCardSections`.
  4. Tests first for 1 and 2 (`GlobalSearch.test.tsx`, `TaskDrawer.test.tsx`), seen failing; then browser: Settings over a drawer with a draft, Escape closes Settings only, the draft is there.
  Files: 99 of 100.

- 2026-12-27 H1 review round 1: REVISE (2 critical: Escape in a confirm inside Settings would cancel the drawer; the drawer leaving would take an open Settings with it). Plan revised, round 2. Settings is no longer rendered inside the drawer:
  1. Settings waits for the drawer. New `closeTaskThen(then)` in `shared/taskLink.ts` dispatches the cancelable window event `camel:close-task` with `then` in its detail and returns whether a drawer took it. `TaskDrawer` listens while mounted: it calls `preventDefault()`, keeps `then` in a ref and runs its normal `close()`, so a draft asks first. The ref is cleared in `stay` ("Keep editing"). The drawer's unmount cleanup runs `then`. React runs the cleanup of a removed parent before those of its children, so the guard's own `onStay` cleanup cannot clear it first; a test through the real router pins this. In `GlobalSearch.choose`, Settings runs what it does today (dismiss other dialogs, then `openSettings`) at once when no drawer took the event, else as `then`; search closes itself at once either way. `SettingsModal` and its context do not change.
  2. Focus asks first. `useAskFirst(draft, bypassRef)` in `TaskLeaveGuard.tsx` returns `ask(go)`, `onLeave` and the question. With `editing.dirty || commentDraft` `ask` shows the leave question; without, it runs `go`. "Keep editing" starts nothing; "Discard changes" marks this click as discarded and runs `go`. `onLeave`, called right before the navigation to `/focus`, sets `bypassRef` only when this click was discarded, so a refused session keeps the draft and its guard, and words typed during the request still ask. `FocusEntryButton` takes both as optional props; the card panel passes none.
  3. Review notes: `UnifiedListRow` uses `taskLink(cardPanel ? workItemSourcePath(item) : taskPath(item.key))` (a card address passes `taskLink` unchanged); the unused `replace` of `getMissingCardRedirect` goes; tests for `TeamPage` reloading on `refreshTick` and for a comment draft through the real `SubtaskCardSections`.
  4. Tests first for 1 and 2, seen failing, in `TaskDrawer.test.tsx` (real `GlobalSearch` and real `FocusEntryButton`): Settings over a clean drawer opens after it closed; over a draft it asks, "Keep editing" never opens it, also not after a later close, "Discard changes" opens it; Focus with a draft: "Keep editing" starts nothing, "Discard changes" starts and leaves, a refused start keeps the draft guarded. Then the browser.
  Files: 97 of 100.

- 2026-12-27 H1 review round 2: APPROVED, 4 warnings, all taken (the waiting action is forgotten on any navigation; search restores focus while the drawer asks; logic stays in `TaskLeaveGuard.tsx`; tests for a live task, a refused and a cancelled switch).
- 2026-12-27 H1 DONE cd91669a. New tests seen failing first. Verify: 3023 client tests of the touched areas passed, type check and `make check` clean. Browser: Search > Settings over a clean drawer opens Settings with focus in it; over a draft it asks, "Keep editing" keeps the words and opens nothing, "Discard changes" opens Settings; "Focus on this task" asks before it starts. Finding (7) dismissed: after a drawer opened from Search closes, focus is on `<main>`. Subagents: 13 of 18. Files: 97 of 100.

- 2026-12-27 Close-out on c297547f (last code commit cd91669a): `make test-gate` exit 0 (client 4364, server 2069 passed, scripts 223 and 192); e2e again on a production build: 65 of 65 passed; second audit PASS (8 of 8 MET), fix review PASS. Low findings filed: #628 (workspace switch), #629 (reload or tab close), #630 (dead Back after a deleted card, by reading). Subagents: 14 of 18. Files: 97 of 100.

## Amendments
