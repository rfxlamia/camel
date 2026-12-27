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
| AC1 | Selecting a task on Planning, in an open Epic drawer, on a project's Timeline, List, Board and Reports, in Workload, in Inbox, Search and Starred, among the estimates asked, and a task without a column or a Subtask on the workspace Board, List and Timeline or in the Board's card panel, opens a drawer on the right. The page underneath stays mounted: same path, filters, view and scroll position. A change saved in the drawer shows on that page without a reload. (A column task on the workspace Board, and a card without a key, keep the card panel.) | FAILING | |
| AC2 | The drawer has an X and no Back button. X, Escape and the browser's Back button each close it. | PASS | `npm run test --workspace=client -- src/layout src/shared/taskLink.test.tsx src/features/tracker/EpicDrawer …` 312 passed @ 61cc0293 |
| AC3 | After closing, the page and context it was opened from are shown, including an open Epic drawer; one more browser Back leaves that page instead of doing nothing. | PASS | `npm run test --workspace=client -- src/layout src/shared/taskLink.test.tsx src/features/tracker/EpicDrawer …` 312 passed @ 61cc0293 |
| AC4 | Opening a Subtask, parent or dependency inside the drawer replaces its content and leaves the page underneath alone. | PASS | `npm run test --workspace=client -- src/layout src/shared/taskLink.test.tsx src/features/tracker/EpicDrawer …` 312 passed @ 61cc0293 |
| AC5 | The drawer shows checklist, images and comments of a Task that has a column. | FAILING | |
| AC6 | Closing the drawer, or leaving it another way inside the app, with an unsaved draft asks first. "Keep editing" keeps drawer and text; "Discard changes" closes. | PASS | `npm run test --workspace=client -- src/layout src/shared/taskLink.test.tsx src/features/tracker/EpicDrawer …` 312 passed @ 61cc0293 |
| AC7 | The full-page detail no longer exists. `/tracker/:key` (hash kept) opens that task in the drawer over the Board, an old project or index link still redirects as before, and a refresh or a shared `?task=<key>` link opens the drawer. No product code links to `/tracker/...`. | FAILING | |
| AC8 | Pickers, dialogs, image upload and toasts of the task work inside the drawer, at desktop width and at 375px without horizontal scroll. Escape closes only the topmost layer (picker, popover, dialog), then the drawer. | FAILING | |

Out of scope: the workspace Board's card panel, the My Work sheet, the `/api/.../tracker/...` endpoints, `Tracker*` file names.

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1a | The drawer replaces the page: shell over any page (`?task=`), URL and history, leave question, `/tracker/:key` redirects to it; opened from Planning and the Epic drawer | AC2, AC3, AC4, AC6 | AC1, AC7 | DONE | 61cc0293 |
| C1b | What the task needs inside the drawer: checklist, images and comments for column tasks, popovers, toasts, Escape, container layout | AC5, AC8 | | IN_PROGRESS | |
| C2 | Every other link: project views, Board, Workload, Inbox, Search, Starred, Focus, My Work | AC1 | AC7 | TODO | |
| C3 | Leftovers of the page and e2e | AC7 | | TODO | |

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

1. `TaskDetail` shows `SubtaskCardSections` (checklist, images, comments) for every item with `source === "board"`, not only for Subtasks and archived Tasks; its comment is corrected.
2. `ModalDialog` leaves an Escape alone that a layer inside already took (`event.defaultPrevented`), as `TrackerPropertyPicker` asks of its owners; it still stops the key from reaching a dialog below. Tests: Escape in an open property picker closes only the picker, the next one the drawer.
3. `ImageUploadPopover` renders into the anchor's closest `dialog`, or `document.body` without one: a body portal is inert and hidden under a native modal. `FocusSwitchDialog` and the image preview, which listen on their own, are checked for the same Escape and fixed only if they fail.
4. `TaskDrawer` renders `ToastHost` inside its dialog, because the app's own sits behind the backdrop; `AppLayout` leaves its own out while the drawer is open, so a toast shows and is announced once.
5. The two-column classes of `TaskDetail`, `TrackerDetailRail` and `TrackerProperties` (`lg:`, `md:`) become container variants (`@min-[48rem]/task:`) of the drawer. Browser check at 1477px and 375px: pickers, upload, toast, no horizontal scroll.

## Amendments
