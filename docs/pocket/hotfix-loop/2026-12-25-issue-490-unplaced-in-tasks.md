# Hotfix Loop — #490: Show tasks without a column on the workspace Board and Timeline

- Issue: https://github.com/rfxlamia/camel/issues/490 (part of #469, epic #238)
- Branch: feat/490-unplaced-in-tasks
- Baseline SHA: c7b6fc543c081960e2fa49dea75d0780c83c8f3e
- Education: implement-by-agent
- Sync: off (AGENTS.md default)
- Pacing: batch through the last chunk (AGENTS.md standing authorization)
- Limits from the user: no schema change or migration; tests first, then just enough logic; at least one e2e test. #478 is worked on in parallel, so `server/`, `workItemMutations`, `card-update-*`, `tracker-item-update-*` and `WorkItemPromptHost` stay untouched.

## Acceptance Criteria (frozen 2026-12-25)

| AC | Statement | Status | Evidence |
|----|-----------|--------|----------|
| AC1 | Given a workspace with tasks without a column, workspace Tasks → Board shows them in an "Unplaced" group; with none, there is no such group. | FAILING | — |
| AC2 | Given such tasks, workspace Tasks → Timeline draws each dated one as a bar on the timeline and lists each undated one under "Unscheduled". | FAILING | — |
| AC3 | The project, label, assignee and due filters each keep a matching task without a column and hide a non-matching one, in Board, List and Timeline. | FAILING | — |
| AC4 | Opening any of the three views, or filtering, sends no write and leaves the task without a column. Only an explicit move to a column places a task. | FAILING | — |

Verification: component tests for AC1 to AC3 (AC3 over the four filters times the three views), plus the board-filters e2e for AC1, AC2 and AC4 (request log and stored rows before and after).

Source: the issue's four acceptance criteria, in order. `assumed` defaults:

- Same Unplaced group as the project Board (#480): first, read only, a task opens at `/tracker/<key>`. The issue suggests sharing it; the move route refuses a card without a column, and changing that is server work outside this issue. "Only an explicit move to a column does" is read as a limit on side effects, not as a request for a new way to move.
- On Timeline an Unplaced group comes first, as on the Board, and only when a dated one matches. Its bars open the task. Dragging one to other dates is not offered yet: the issue asks for showing them.
- A workspace with such tasks but no columns shows the group beside the template picker.

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | Workspace Board: load the tasks without a column, show the shared Unplaced group | — | AC1, AC3, AC4 | DONE | cd9d99e |
| C2 | Workspace Timeline: Unplaced group of dated ones, undated ones under Unscheduled | — | AC2, AC3, AC4 | DONE | fb020f2 |
| C3 | Filters: due filter reads the end date of such a task in List too; every filter in every view | AC3 | — | DONE | abd0aa7 |
| C4 | E2E on workspace Tasks: shown in all views, filtered, nothing written | AC1, AC2, AC4 | — | DONE | 3cf02c9 |

## Log

- 2026-12-25 AC list review round 1 (independent reviewer): RETURNED. The e2e was named as evidence for criteria that earlier chunks completed, and AC4 had dropped "only an explicit move". Round 2: advisor approval: all four keep the issue's meaning, are testable and have one completing chunk.
- 2026-12-25 C1 plan review round 1: APPROVED (0 CRITICAL). Applied: stub `listWorkItems` in the drag and subtasks tests, say a failed load once per workspace, load only once the columns are there, one drag test with the group present, keep the centred template picker when nothing is unplaced. Corrected claim: deleting a project sends no board refresh, which changes nothing visible in the group because the project filter is dropped at the same time. Reviewed plan:
  - Test first (new `client/src/features/board/BoardPageSurface.unplaced.test.tsx`, workspace Board): the Unplaced group comes before the first column and lists only `source: "tracker"` rows of `api.listWorkItems`, each linking to `/tracker/<key>` and not draggable; no group when every task has a column; it is shown beside the template picker when the workspace has no columns; a new board refresh (`refreshTick`) loads again, so a task that got a column leaves the group and never shows twice; an older or other-workspace answer is ignored; a failed first load says so in a toast, a failed later one keeps the last answer; the project Board and List make no extra request. Update the #479 test in `BoardPageSurface.filters.test.tsx` that records today's gap for Board (Timeline follows in C2).
  - New hook `client/src/features/board/useUnplacedTasks.ts`, modelled on `useWorkspaceSprints.ts`: `useUnplacedTasks(workspaceId | null, board)` calls `api.listWorkItems(workspaceId)` on mount and on each new `board.refreshTick` (BoardProvider bumps it after every debounced board load, which every card/tracker event and SSE reconnect triggers), keeps `source === "tracker"` rows, drops rows already in `board.columns`, and guards request order and workspace. `null` loads nothing. No optimistic edits or per-item live patching: the group is read only.
  - `BoardPageSurface.tsx`: `const unplaced = project?.unplaced ?? workspaceUnplaced`, passing `null` to the hook on a project Board and in List view (List loads its own rows). Filtering, `noMatches` and `showFilters` already read `unplaced`.
  - `BoardKanban.tsx`: the workspace's no-columns branch (template picker / start blank) also renders `BoardUnplacedGroup`, in the same flex wrapper the project branch uses. Update the comments that call the group project-only (`BoardUnplacedGroup.tsx`, `boardPageUtils.ts`, `boardCollisionDetection.ts`).
  - Verify: `make test-focused` on the new file and the other BoardPageSurface.* and BoardPage* test files, `make check`, `make typecheck`. Not in scope: Timeline (C2), due filter in List (C3), e2e (C4), `server/`.
- 2026-12-25 C1 DONE cd9d99e. Verify: 8 of the new tests failed before; after, `BoardPageSurface.unplaced` 9 passed, board and BoardPage files passed, `make check` and `make typecheck` exit 0. The planned drag test was dropped: `boardCollisionDetection.test.ts` already covers a drop on the group.
- 2026-12-25 C2 plan review round 1: APPROVED (0 CRITICAL). Applied: the drag map holds only cards of columns, so a task without a column cannot be saved by a drag; missing completion maps to null; no `columnId` on the mapped task; colours from `getTrackerPalette(null)`; a no-columns case. Simplified while implementing: column groups keep their shape and `timelineRows` serves both, so no existing test needed a type change. Reviewed plan:
  - Test first: `boardTimelineModel.test.ts` (unplaced group first, only with a dated one; its dates come from `startDate`/`endDate`, completion from `completedAt`; undated ones first in `unscheduledCards`), `BoardTimelineView.test.tsx` (group "Unplaced" with a bar that opens the task, has no resize handles and does not report a reschedule when dragged, while card bars still do), `BoardPageSurface.unplaced.test.tsx` (Timeline: dated one on the timeline, undated under Unscheduled, both open `/tracker/<key>`; absent when none), and flip the Timeline line of the #479 test in `BoardPageSurface.filters.test.tsx`.
  - `boardTimelineModel.ts`: `TimelineTask`, the few `Card` fields the timeline reads (`Pick<Card, "id" | "key" | "title" | "startDate" | "dueDate" | "doneAt" | "checklist" | "assignees" | "parent">` plus `columnId?: number`); `unplacedTimelineTasks(items)` maps a `WorkItem` (`dueDate: endDate`, `doneAt: completedAt`); `buildBoardTimeline` and `unscheduledCards` take an optional `unplaced` list; a group's `column` is `null` for it.
  - `BoardTimelineView.tsx`: draw the null-column group as "Unplaced" in neutral colours (a tone constant beside `columnTimelineTone`), and pass its bars `locked`. `GanttFeatureItem` gets an optional `locked` prop: no drag, no edge handles, pointer cursor (shared/gantt/GanttFeatures.tsx; default unchanged for the tracker timeline).
  - `BoardTimelinePanel.tsx` takes `unplaced` and passes it on; `BoardPageSurface.tsx` passes `visibleUnplaced`, and `onOpenCard` opens a task without `columnId` by key, as it already does for Subtasks and on a project Board.
  - Verify: focused tests of the files above, `src/shared/gantt`, the tracker timeline tests, `make check`, `make typecheck`. Not in scope: dragging such a task to other dates, filters (C3), e2e (C4), Tracker* timeline files.
- 2026-12-25 C2 DONE fb020f2. Verify: 8 tests failed before; after, `src/features/board`, `src/shared/gantt`, `BoardPage` and `TrackerTimeline` files passed (981 with one test fixed for dnd-kit's 50 ms click guard), `make check` and `make typecheck` exit 0.
- 2026-12-25 C3 plan review round 1: APPROVED (0 CRITICAL). Applied: dates that hold on any day, real filter options in the fixtures. Reviewed plan:
  - Test first: `boardCardFilters.test.ts` (Due this week reads `endDate` when there is no `dueDate`; a `dueDate` still wins) and `BoardPageSurface.unplaced.test.tsx` (each of label, assignee, project and due, in each of Board, List and Timeline: the matching task without a column stays, the other goes; and "No cards match" when only a filter hides them). Expected red: the due filter in List, because List passes the raw row and such a row has its date in `endDate`.
  - `boardCardFilters.ts`: `cardMatchesBoardFilters` takes an optional `endDate` and uses `card.dueDate ?? card.endDate`. The server sends `endDate: null` on every row that has a column, so cards are unaffected.
  - `BoardPageSurface.tsx`: drop the local `{ ...item, dueDate: item.endDate }` mapping, which this replaces for Board and Timeline.
  - Verify: focused tests of both files, all `BoardPageSurface.*` and `UnifiedBoardList` tests, `make check`, `make typecheck`. Not in scope: the sprint filter, the List group name "Tanpa kolom", e2e (C4).
- 2026-12-25 C3 DONE abd0aa7. Verify: of four filters in three views only due in List failed before, plus the unit test; after, 1093 tests in board, BoardPage and TrackerProjectPage passed.
- 2026-12-25 C4 plan review round 1: APPROVED (0 CRITICAL). Applied: both columns cleared before the dating PATCH that refreshes the board, the id leaves `cardIds` only after the UPDATE, the bar itself is asserted, "group gone" is asserted after `finally`. Reviewed plan:
  - Test only, no product code: a new test in `scripts/e2e/board-filters.e2e.mjs`, right before the #480 one, named for #490. It reuses the file's signed-in page and moves inside the app only (no login, no page load: the CI login budget is nearly used up).
  - Extract what it shares with the #480 test to module level: `region`, `inColumn`, `json`, and `createUnplaced(data)` (creates a card, clears its `column_id` through `DATABASE_URL`, returns its key); the #480 test then uses them with the same assertions.
  - Data: two tasks without a column, one with the test's label and project and due today (`PATCH /work-items` `endDate`, before the write log starts), one with nothing. In a `try`: Board has both in Unplaced, first, with nothing draggable in it; Timeline has the dated one in the Unplaced group and the other under Unscheduled; List has both. With the label, then the project, then the due filter on, every view keeps the first and hides the other.
  - Then: the logged writes to cards or work items are empty and the stored rows (key, column, position, version, status) of both tasks equal those from before; the dated task opens from Timeline at `/tracker/<key>` and Back returns to it. `finally` removes the tasks and filters and returns to Board; after that the Unplaced group is gone.
  - Verify: run the file against a local stack (own Postgres, Redis, headless Chromium outside the repo) on this branch (green) and on `origin/main`'s client (the new test red); then the CI ui-screenshots job on the PR.
- 2026-12-25 C4 DONE 3cf02c9. Verify on a local stack (own Postgres 16 and Redis, headless Chromium outside the repo): the whole file 21 passed; with `origin/main`'s client the new test fails waiting for the Unplaced group on the Board.
