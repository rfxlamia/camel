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
| AC2 | The drawer has an X and no Back button. X, Escape and the browser's Back button each close it. | FAILING | |
| AC3 | After closing, the page and context it was opened from are shown, including an open Epic drawer; one more browser Back leaves that page instead of doing nothing. | FAILING | |
| AC4 | Opening a Subtask, parent or dependency inside the drawer replaces its content and leaves the page underneath alone. | FAILING | |
| AC5 | The drawer shows checklist, images and comments of a Task that has a column. | FAILING | |
| AC6 | Closing the drawer, or leaving it another way inside the app, with an unsaved draft asks first. "Keep editing" keeps drawer and text; "Discard changes" closes. | FAILING | |
| AC7 | The full-page detail no longer exists. `/tracker/:key` (hash kept) opens that task in the drawer over the Board, an old project or index link still redirects as before, and a refresh or a shared `?task=<key>` link opens the drawer. No product code links to `/tracker/...`. | FAILING | |
| AC8 | Pickers, dialogs, image upload and toasts of the task work inside the drawer, at desktop width and at 375px without horizontal scroll. Escape closes only the topmost layer (picker, popover, dialog), then the drawer. | FAILING | |

Out of scope: the workspace Board's card panel, the My Work sheet, the `/api/.../tracker/...` endpoints, `Tracker*` file names.

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1a | The drawer over any page (`?task=`): shell, URL and history, leave question; opened from Planning and the Epic drawer | AC2, AC3, AC4, AC6 | AC1 | TODO | |
| C1b | What the task needs inside the drawer: checklist, images and comments for column tasks, popovers, toasts, Escape, container layout | AC5, AC8 | | TODO | |
| C2 | Every other link: project views, Board, Workload, Inbox, Search, Starred, Focus, My Work | AC1 | AC7 | TODO | |
| C3 | Remove the page, redirect old links, e2e | AC7 | | TODO | |

## Log

- 2026-12-27 advisor approval: the list matches the issue and what the user was told, with three edits (column tasks from every page but the workspace Board, saves show underneath, Escape by layer). Frozen with them. C1 split into C1a and C1b before any code.

## Amendments
