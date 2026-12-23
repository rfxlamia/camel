# Hotfix Loop — #480: Open and move shared cards on a project Board

- Issue: https://github.com/rfxlamia/camel/issues/480 (Part of #469, #238)
- ADR: [Project planning in Camel](../adr/2026-12-project-planning.md), rows "Project → Tasks" and "Board and workflow"
- Branch: feat/480-project-board
- Baseline SHA: b0e6f420
- Education: implement-by-agent (AGENTS.md has no `## Pocket Education` section; guard skipped)
- Sync: off (AGENTS.md default)
- Pacing: batch (AGENTS.md standing authorization)

## Acceptance Criteria (frozen 2026-12-23)

| AC | Statement | Status | Evidence |
|----|-----------|--------|----------|
| AC1 | (issue 1, "Check Board, List and Timeline, old project links") A project page offers Board, List and Timeline. `?view=board` opens Board, `/projects/:id` still opens List, `?view=timeline` still opens Timeline, and the older `/tracker/p/:id` still redirects with its query. Switching keeps the view in the URL. | FAILING | — |
| AC2 | (issue 1, "column order and isolation") The project Board shows the workspace's columns in the workspace's order, and only this project's cards in them, in the same relative order as on the workspace Board. A drop on the project Board sends its place in the whole column, so both Boards keep one order. `assumed`: a column without a WIP limit counts only this project's cards. A column with a limit keeps the workspace-wide count, because the limit is shared and the server enforces it that way. | FAILING | — |
| AC3 | (issue 2, "Move one card and verify key and status in both views"; #469 "A move in either place shows in both") After a move on the project Board, the project Board and the workspace Board show the card with the same key in the new column, and the project List and the API show that key with the status mapped from the new column. A move on the workspace Board shows on the project Board the same way. | FAILING | — |
| AC4 | (#469 verification, "open the same card") Opening a card on the project Board opens the task by its key, the same page the project's List and Timeline open, and browser Back returns to the project Board. | FAILING | — |
| AC5 | (issue 2, "Show Unplaced only when populated") The project's tasks without a column, whatever their status, appear in an "Unplaced" group on the project Board. The group is absent when there are none (`assumed`: also when the active filters hide them all). Its tasks open like any card and cannot be dragged. | FAILING | — |
| AC6 | (issue 2, "Compare rows before and after opening, filtering and planning") Opening the project Board, filtering it and switching views send no request that creates or changes a work item, and each item's column, position, status and version are unchanged. Planning (turning on the project's sprint planning, dating an unplaced task) leaves every item's column and position unchanged and the unplaced task in Unplaced. | FAILING | — |
| AC7 | (`assumed`, ADR "New Tasks enter the first Backlog column in the effective workflow regardless of entry point") A task added from the project Board is created in the workspace's first Backlog column and in this project, so it appears there. | FAILING | — |
| AC8 | (issue 2, "Exclude custom columns, sprint and Epic filters") The project Board offers the Label, Assignee and Due this week filters and no Project, sprint or Epic filter. `assumed`: it has no controls that add, edit or delete columns, because those change every project's Board (per-project columns are #472), and with no workspace columns it points to Tasks to set them up. | FAILING | — |
| AC9 | (owner's rule "at least one e2e") A browser test in `scripts/e2e/` covers AC1 to AC6 and reuses an existing sign-in, so the CI auth budget does not grow. | FAILING | — |

Assumed defaults:

- `assumed` List stays the default project view. #471 owns opening projects in Timeline.
- `assumed` Unplaced tasks cannot be placed from the project Board. The server's move route only accepts cards that already have a column, so placing one needs a new server flow that no criterion asks for.
- `assumed` Dropping a card on the trash area deletes the task, as on the workspace Board.
- `assumed` Unplaced is the first group, left of the columns, so it is not hidden behind a horizontal scroll.

Out of scope: tasks without a column on the workspace Board and Timeline (#490), per-project columns (#472), the filter-aware column count (#462), a stale project filter (#491), and the empty project state (#468, the owner is working on it).

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | Board view on the project page: same columns, only this project's cards, open and move | AC1, AC2 | AC3, AC4, AC6 | DONE | 158844c3 |
| C2 | Shared-column rules on the project Board: filters, new task in the project, no column controls | AC7, AC8 | — | DONE | d05516d2 |
| C3 | Unplaced group | AC5 | AC6 | IN_PROGRESS | — |
| C4 | Browser test on one sign-in | AC3, AC4, AC6, AC9 | — | TODO | — |

## Log

- 2026-12-23 AC review round 1: RETURNED (1 CRITICAL: AC3 covered a move in one direction only). Fixed, with the mapped status, the place in the whole column, the `assumed` marks and the older `/tracker/p/:id` link.
- 2026-12-23 C1 plan review round 1: BLOCKED (1 CRITICAL: `useBoard()` inside conditional JSX). Plan revised.
- 2026-12-23 AC review round 2: APPROVED. advisor approval: both #480 criteria and the #469 lines behind them are covered, and every reading of ours is marked `assumed`. Reviewers run on the session's model because this harness offers no Sonnet.
- 2026-12-23 C1 plan review round 2: APPROVED (0 CRITICAL). Plan verbatim:

C1 plan (revision 2) — goal: `/projects/:id?view=board` shows the workspace's columns with only this project's cards, and cards open and move there (#480 AC1, AC2; advances AC3, AC4, AC6).

1. Tests first (red):
   - new `client/src/features/board/BoardPageSurface.project.test.tsx` (real MemoryRouter, `project={{ id: 5 }}`): columns in the given order; only project 5's cards, in column order; other projects' and project-less cards absent; badge of an unlimited column counts the project's cards; badge of a limited column stays whole-column "n / limit", also for a limited Done column with a completion filter; a column holding only other projects' cards says "Nothing here yet.", and "No matching cards" only once a filter hides a project card; "No cards match these filters." judged on project cards only; no "Tasks view" tablist, also when the remembered workspace view is List; opening a card lands on `/tracker/<key>` and going back returns to `/projects/5?view=board`; mounting and filtering call no `moveCard`/`updateCard`. Drag: a drop on another project card, and a cross-column drop on a column whose cards are all hidden, send the index in the FULL column.
   - `client/src/pages/TrackerProjectPage.test.tsx`: View group offers Board, List, Timeline in that order; `/projects/1` presses List; `?view=board` presses Board, shows a column and no phase list; clicking Board then List toggles and keeps focus on the clicked button; an unknown view falls back to List. The mocked `useBoard` gets a full board value for these. `LegacyProjectRedirect.test.tsx` already covers `/tracker/p/:id`; extend it only if it does not keep `?view=board`.
2. `ColumnView.tsx`: new optional `scope?: (card: Card) => boolean`. `scoped = scope ? column.cards.filter(scope) : column.cards` is used for the shown cards and the "Nothing here yet." check. Header count: base is `column.cards` when the column has a WIP limit, else `scoped`; the completion filter then narrows that base exactly as today. `wipStatus` keeps the full column.
3. `BoardPageSurface.tsx`: optional prop `project?: { id: number }`. With it: view mode is always "board" (the remembered workspace view is neither read nor written); `scope` is memoized on `project?.id` and goes to every ColumnView and into `noMatches` (both its length check and its match check); a card opens `/tracker/<key>` (or `/board/card/<id>` when it has no key). `BoardToolbar`'s `setBoardViewMode` becomes optional: without it, no ViewSwitcher and no divider before the filters. The file is at 290 lines, so the DndContext block first moves unchanged into a new `BoardKanban.tsx`.
4. `TrackerProjectPage.tsx`: `const board = useBoard()` stays at the top level (the existing destructure reads from it). `view` is "board" | "list" | "timeline"; `setView` deletes the param for List and sets it otherwise. Board is first in the SegmentedControl. The phase list renders only for `view === "list"`. In Board view the wrapper is `flex h-full flex-col` (else `min-h-full` as today), and after the List/Timeline block a `min-h-96 flex-1` box holds `<BoardPageSurface key={project.id} board={board} project={{ id: project.id }} />`. `TrackerProjectPhaseList.tsx` is untouched (the owner is working there on #468).
5. Verify: `make test-focused` on both files plus the BoardPageSurface.filters/drag, ColumnView, BoardToolbar and BoardPage tests; `make check`; client typecheck.
Not in this chunk: Unplaced (C3), Project filter, new task's project, column controls and template picker (C2), browser test (C4). Nothing is pushed before C2 lands.


- 2026-12-23 C1 DONE 158844c3. Red first: 8 of 10 new surface tests and 3 of 4 page tests failed. After: project 10, TrackerProjectPage 93, filters 17, drag 5, ColumnView 32, BoardToolbar 2 passed, client typecheck and `make check` pass.
- 2026-12-23 C2 plan review round 1: BLOCKED (1 CRITICAL: seeding the composer's draft with the project opens it with "Title is required."). Revised to fill the project in when the task is sent.
- 2026-12-23 C2 plan review round 2: APPROVED (0 CRITICAL). Warnings applied: a refused project now shows a message, workspace payloads are untouched, column settings need both callbacks. Plan verbatim:

C2 plan (revision 2, simpler) — goal: the project Board follows the rules of shared columns (#480 AC7, AC8). Builds on C1, keeping its `scope` prop.

1. Tests first (red), in `BoardPageSurface.project.test.tsx`: the Filters panel has Due this week, Label and Assignee and no Project group; no "Edit <title> column" button and no "Add column"; with zero columns, "No columns yet" and a "Set up columns in Tasks" button that remembers the Board view and lands on `/board`, no template picker; a task added from the column's Add card and from the toolbar's New task calls `createCard` with `projectId: 5` and the first Backlog column's id, also when the project catalog failed to load; a project picked in the composer wins over the default; after the composer closes with Add card disabled (Backlog full), focus lands on the column heading. `BoardPageSurface.filters.test.tsx` already proves workspace Tasks keeps the Project group.
2. New task's project is filled in when it is sent, not shown as a chip: `BoardKanban` wraps `actions.onAddCard` in a `useCallback` that sends `{ ...payload, projectId: payload.projectId ?? projectId }` on a project Board. `AddCard`'s draft, chips and validation stay as they are (seeding the draft would open the composer with "Title is required.").
3. `ColumnView`: `onUpdateColumn` and `onDeleteColumn` become optional; without them there is no Edit column button and no settings. `AddCard`'s focus fallback then is the column heading (`tabIndex={-1}`, its own ref); `AddCard`'s `menuRef` type widens to `RefObject<HTMLElement | null>`.
4. `BoardKanban` takes `projectId?: number` next to `scope`: no `AddColumn`, no column callbacks, and with zero columns an `EmptyState` with the button above, which calls `onSetUpColumns` from `BoardPageSurface` (`setBoardViewMode("board")`, then `navigate("/board")`). `BoardFilterControls`: optional `hideProject` leaves out the Project group.
5. Verify: `make test-focused` on the project, filters, drag, AddCard, ColumnView, BoardFilterControls and TrackerProjectPage tests; `make check`; client typecheck.
Known and left: if the server refuses the project (deleted a moment ago), the composer stays open without a message, the same as any refused field without a chip today; the page itself switches to "not found" on the delete event.
Not in this chunk: Unplaced (C3), browser test (C4).

- 2026-12-23 C2 DONE d05516d2. Red first: all new tests failed. After: project 17, TrackerProjectPage 93, filters 17, AddCard 27, ColumnView 32, BoardFilterControls 11, useBoardPageActions 11, drag 5 passed, typecheck and `make check` pass. The project is filled in by `useBoardPageActions`, which also shows the message for a refused one.

## Amendments

None.
