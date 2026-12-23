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
| AC1 | (issue 1, "Check Board, List and Timeline, old project links") A project page offers Board, List and Timeline. `?view=board` opens Board, `/projects/:id` still opens List, `?view=timeline` still opens Timeline, and the older `/tracker/p/:id` still redirects with its query. Switching keeps the view in the URL. | PASS | `TrackerProjectPage.test.tsx` 94 passed @ 5ca32fb9, `LegacyProjectRedirect.test.tsx` keeps the query |
| AC2 | (issue 1, "column order and isolation") The project Board shows the workspace's columns in the workspace's order, and only this project's cards in them, in the same relative order as on the workspace Board. A drop on the project Board sends its place in the whole column, so both Boards keep one order. `assumed`: a column without a WIP limit counts only this project's cards. A column with a limit keeps the workspace-wide count, because the limit is shared and the server enforces it that way. | PASS | `BoardPageSurface.project.test.tsx` 24 passed @ 5ca32fb9: order, isolation, counts, whole-column index past hidden cards |
| AC3 | (issue 2, "Move one card and verify key and status in both views"; #469 "A move in either place shows in both") After a move on the project Board, the project Board and the workspace Board show the card with the same key in the new column, and the project List and the API show that key with the status mapped from the new column. A move on the workspace Board shows on the project Board the same way. | PASS | CI `ui-screenshots` job on PR #493 at 099419f9: "a project Board shares columns and moves with Tasks, and places nothing by itself (#480)" passed |
| AC4 | (#469 verification, "open the same card") Opening a card on the project Board opens the task by its key, the same page the project's Timeline opens, and browser Back returns to the project Board. (amended A1) | PASS | CI `ui-screenshots` job on PR #493 at 099419f9: "a project Board shares columns and moves with Tasks, and places nothing by itself (#480)" passed |
| AC5 | (issue 2, "Show Unplaced only when populated") The project's tasks without a column, whatever their status, appear in an "Unplaced" group on the project Board. The group is absent when there are none (`assumed`: also when the active filters hide them all). Its tasks open like any card and cannot be dragged. | PASS | `BoardPageSurface.project.test.tsx` 24 passed @ 5ca32fb9, `boardCollisionDetection.test.ts` 13 passed |
| AC6 | (issue 2, "Compare rows before and after opening, filtering and planning") Opening the project Board, filtering it and switching views send no request that creates or changes a work item, and each item's column, position, status and version are unchanged. Planning (turning on the project's sprint planning, dating an unplaced task) leaves every item's column and position unchanged and the unplaced task in Unplaced. | PASS | CI `ui-screenshots` job on PR #493 at 099419f9: "a project Board shares columns and moves with Tasks, and places nothing by itself (#480)" passed |
| AC7 | (`assumed`, ADR "New Tasks enter the first Backlog column in the effective workflow regardless of entry point") A task added from the project Board is created in the workspace's first Backlog column and in this project, so it appears there. | PASS | `BoardPageSurface.project.test.tsx` 24 passed @ 5ca32fb9, `useBoardPageActions.test.tsx` 14 passed |
| AC8 | (issue 2, "Exclude custom columns, sprint and Epic filters") The project Board offers the Label, Assignee and Due this week filters and no Project, sprint or Epic filter. `assumed`: it has no controls that add, edit or delete columns, because those change every project's Board (per-project columns are #472), and with no workspace columns it points to Tasks to set them up. | PASS | `BoardPageSurface.project.test.tsx` 24 passed @ 5ca32fb9 |
| AC9 | (owner's rule "at least one e2e") A browser test in `scripts/e2e/` covers AC1 to AC6 and reuses an existing sign-in, so the CI auth budget does not grow. | PASS | CI `ui-screenshots` job on PR #493 at 099419f9: "a project Board shares columns and moves with Tasks, and places nothing by itself (#480)" passed, main e2e run 57 passed, 0 failed |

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
| C3 | Unplaced group | AC5 | AC6 | DONE | b21f1b3c |
| C4 | Browser test on one sign-in | AC3, AC4, AC6, AC9 | — | DONE | 52f374cc |
| C5 | Hardening from the bug hunt: a drop left of Unplaced, the phone layout without columns | — | — | DONE | 5ca32fb9 |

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

- 2026-12-23 C3 plan review round 1: APPROVED (0 CRITICAL, 5 warnings, all applied: the group scrolls on its own, a card dropped over it goes back, status shown as text from the catalog, done and canceled tasks tested, filters offered without columns). Plan verbatim:

C3 plan — goal: a project's tasks without a column show in an "Unplaced" group on its Board, only when there are any (#480 AC5; advances AC6).

1. Tests first (red). `BoardPageSurface.project.test.tsx`, with `project={{ id: 5, unplaced }}`: a region "Unplaced" before the first column with its count, each task's title, key and status; no region with an empty list; opening one lands on `/tracker/<key>`; it is no drag handle (no `aria-roledescription="sortable"`) and mounting sends no `moveCard`; a label filter keeps only matching ones, drops the region when none match, and "No cards match these filters." counts unplaced tasks as cards; Due this week matches a task by its end date (tasks without a column store their due date there); with zero columns the group still shows beside "No columns yet". `TrackerProjectPage.test.tsx`: from `listWorkItems`, only this project's `source: "tracker"` items reach the group, a placed (`source: "board"`) one and another project's do not.
2. New `client/src/features/board/BoardUnplacedGroup.tsx`: a `w-72` section styled as a neutral dashed column, heading "Unplaced" with a count, a one-line hint "Not on the Board yet.", and a list of `Link`s to `/tracker/<key>` with key, title and the shared status glyph. Read-only: no drag, no menu.
3. `BoardPageSurface`: `project` gains `unplaced: readonly WorkItem[]`. Visible ones are filtered with the same `cardFilter`, reading `dueDate ?? endDate` as the due date, and `noMatches` counts them. `BoardKanban` gets them as `unplaced` and renders the group first in the row, also when there are no columns.
4. `TrackerProjectPage`: passes `data.projectItems.filter((item) => item.source === "tracker")`; it stays under 300 lines. The page's live events already keep `projectItems` fresh.
5. Verify: `make test-focused` on both files plus filters, drag and BoardPage tests; `make check`; client typecheck.
Not in this chunk: placing an unplaced task from the Board (the server's move route rejects a card without a column), the workspace Board and Timeline (#490), browser test (C4).

- 2026-12-23 C3 DONE b21f1b3c. Red first: 9 new tests failed. After: project 24, boardCollisionDetection 13, TrackerProjectPage 94, filters 17, drag 5, BoardPage 23 passed, typecheck passes.
- 2026-12-23 C4 plan review round 1: BLOCKED (2 CRITICAL: the project List has no "Board: <column>" badge, and AC4 wrongly said List opens the same page). Revised, with amendment A1.
- 2026-12-23 C4 plan review round 2: APPROVED (0 CRITICAL). Warnings applied: held reads never reach the server early, both drags use one helper, the date is the workspace's today, filters are cleared at the end. `TrackerProjectPage.tsx` `onOpenItem` shows Timeline opens `/tracker/<key>`. Plan verbatim:

C4 plan (revision 2) — goal: one browser test proves #480 AC1 to AC6 on an existing sign-in (AC9), and the PR gets project Board screenshots.

1. `scripts/e2e/board-filters.e2e.mjs`, new test after "a project filter holds across ..." (#479). It uses the file's sign-in, project and labelled card, and moves only inside the app (`history.pushState` + `popstate`, as `timeline.e2e.mjs` does), so it adds no page load to the auth budget.
2. Setup in the test: a card in the project through the API, then `UPDATE cards SET column_id = NULL WHERE id = $1 AND title = $2` with `pg` on `DATABASE_URL` (asserted to be set, `rowCount` asserted to be 1), as `invite-link.e2e.mjs` already does, because every API that creates tasks now gives them a column. Then a second project card, whose event refreshes the board. `finally` deletes the unplaced task through `/work-items/<key>`, releases routes and the request log, and returns to Tasks → Board.
3. Flow:
   a. In-app `/tracker/p/:id?view=board` lands on `/projects/:id?view=board` with Board pressed; `/projects/:id` has List pressed; click Board → URL has `view=board`.
   b. Headings are "Unplaced" plus the workspace's column titles in `/board` order; both project cards shown in the first column's region, the due card (no project) absent, the unplaced task inside Unplaced and without a sortable role.
   c. Filter by label (second card and Unplaced go), clear it, go through Timeline, List and Board.
   d. No POST/PATCH/PUT/DELETE to `/cards`, `/work-items` or `/tracker/items` so far, and `{key, columnId, position, version, status}` of the project's rows from `GET /work-items` equal the snapshot from before opening. The log is proven to record by (f).
   e. Reveal and click "Open details" of the labelled card: path `/tracker/<key>`; `page.goBack()` returns to `?view=board` with Board pressed. The unplaced task's link also opens `/tracker/<key>`; back again.
   f. Drag the labelled card by its title (hover first, so the entry animation has settled; Filters popover closed) to the next column. While dragging, browser GETs of `/board` are held with `page.route`, so another file's event cannot reset the drag; the mouse is released once the card is inside the target region, `/cards/:id/move` answers 200, then the route is released. The card with its key is in that region, the request log now has the move, the API has the same key, the new column and a different status name, and the project List shows the row's `Status for <key>: <that status>` button.
   g. Workspace Tasks shows it with the same key in the same column. With the label filter on, drag it back there; the project Board then shows it in the first column.
   h. Planning: turn sprint planning on for the project and date the unplaced task today through the API. With Due this week on, the project Board keeps it in Unplaced while the undated cards go; every project row keeps its column and position.
4. `scripts/ui-screenshots-collab.mjs`: after the project timeline shot, click Board on the same page and shoot "Project: Board" at the desktop size and at 375px, restoring the viewport in `finally`.
5. Verify: `node --check`, `make lint`, the scripts' own unit tests, and the API half (create, NULL, work-items, move, settings, dates, delete) against a local server with its own Postgres and Redis. The browser half runs only in the PR's `ui-screenshots` job, so AC3, AC4, AC6 and AC9 stay FAILING until that job's e2e step is green.

Proposed amendment A1 to AC4 (wording): "opens the task by its key, the same page the project's List and Timeline open" → "opens the task by its key, the same page the project's Timeline opens". Reason: a List row of a card with a column opens `/board/card/<id>` (workspace Tasks), today and unchanged. The project Board already behaves as the amended text says.

- 2026-12-23 C4 DONE 52f374cc. `node --check`, biome and the scripts' unit tests pass. The API half ran against a local server: a card in the project lost its column, the move answered 200 (Backlog to Todo), moving the task without a column answered 404, sprint settings and dates left every place unchanged. The browser half runs in CI only.
- 2026-12-23 `make test-gate` on cf097273 (Node 26): guards 182, server 1910 (91 skipped, env-gated), client 2947, feature modules 192, 0 failed.
- 2026-12-23 Independent audit of cf097273: AUDIT PASS (AC3, AC4, AC6 and AC9 pending the browser test in CI).
- 2026-12-23 Bug hunt on the same HEAD, no Critical or High. The hunter drove the client in a headless Chromium it installed in its scratch folder, with a mocked API.
  - Medium, from this branch, fixed in C5: a drop left of the Unplaced group moved the card into the first column.
  - Low, from this branch, fixed in C5: with no columns, Unplaced was cut off on a phone.
  - Medium, predates, not fixed: a cancelled drag puts back the board from before the drag and drops live updates that arrived during it (`useBoardDragInteractions.ts` `revert`). Also on workspace Tasks with Escape. Reported to the owner.
  - Low, not fixed: switching workspace on a project Board shows the new workspace's columns under the old project until the load ends (the server refuses a task sent then); changing a card's project from its chip drops keyboard focus when the card leaves the Board; switching view during a keyboard drag shows an unsaved move until the next refresh; a failed background reload replaces the project page with the load error.
- 2026-12-23 C5 plan review round 1: APPROVED (0 CRITICAL). Warnings applied: the groups stack on a phone, the comment is updated. Known limit: with the Board scrolled right, a drop on the sidebar still goes to the nearest column, as on workspace Tasks. Plan verbatim:

C5 plan (hardening, from the bug hunt) — goal: fix the two findings that come from this branch, and add the one test C2 promised and lacks.

1. Tests first: `boardCollisionDetection.test.ts`: a pointer left of the Unplaced group (page padding, sidebar) hits nothing, like a pointer over it (red today: it hits column 1, proven by the hunt with a real `/move`). `BoardPageSurface.project.test.tsx`: a project picked in the composer wins over the Board's own project (expected green, the code already does it).
2. `boardCollisionDetection.ts`: Unplaced is always the first group, so cancel for any pointer up to its right edge: `x <= unplaced.right`, dropping the left bound. Trash stays checked first.
3. `BoardKanban.tsx`, zero columns on a project Board: today one centred flex row holds Unplaced and the empty state, which overflows to the unreachable left on a phone. Split the project case out: `flex h-full items-start gap-5` with Unplaced, then the empty state in `m-auto w-72 shrink-0`, so a narrow screen scrolls sideways to it and a wide one still centres it. The workspace first-run branch goes back to exactly its markup on main.
4. Verify: `make test-focused` on both files plus drag and filters tests, `make check`, client typecheck, then the full gate again.
Not fixed here, reported: a cancelled drag drops live updates that arrived during it (predates, also on Tasks), and the Low findings.

- 2026-12-23 C5 DONE 5ca32fb9. Red first: the collision test failed. After: collision 13, project 24, useBoardPageActions 14, drag 5 passed, `make check` and typecheck pass.
- 2026-12-23 Second audit, of 5ca32fb9: AUDIT PASS, same criteria pending CI.
- 2026-12-23 PR #493 opened. All checks green on 099419f9, including the e2e step of `ui-screenshots` (57, 2, 4 and 3 tests passed, 0 failed), so AC3, AC4, AC6 and AC9 are PASS. The project Board screenshots at 1280px and 375px show columns scrolling inside the page.
- 2026-12-23 Merged main with PR #492 (#468) into the branch. Conflict in `TrackerProjectPage.tsx` only: the List keeps #468's centring as merged, and in the Board view the box around the view switch does not grow, so the Board keeps the free height. The project Board browser test now checks that the Board starts right below the switch. Local gate on Node 26: guards 182, server 1910 passed; client 2949 of 2950 on the first run and 2950 on the second. The one failure is the `MyWorkDetailSheet` focus test that also failed on main in run 51306602038; alone it passed 8 of 8.

## Amendments

- A1 2026-12-23 AC4 wording. Original: "opens the task by its key, the same page the project's List and Timeline open". New: "opens the task by its key, the same page the project's Timeline opens". A List row of a card with a column opens `/board/card/<id>` today and still does. advisor approval: wording only, it removes a false comparison and changes no behaviour or scope.
