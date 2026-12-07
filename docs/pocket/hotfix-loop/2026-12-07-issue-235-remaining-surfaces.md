# Hotfix Loop — #235: Remaining playful surfaces

- Issue: https://github.com/rfxlamia/camel/issues/235
- Branch: feat/235-remaining-surfaces
- Baseline SHA: 3f9a093cf67c04d40b95abb8b280e99f3b474121
- Education: implement-by-agent (no Pocket Education section)
- Sync: off
- Pacing: batch run C6–C16 then PR (user, 2026-12-07: "lanjut secara otonomi semua chunk ya. aku mau istirahat dan tidur. setelah semua chunk selesai, buat pr"). Batch stops on BLOCKED, surviving CRITICAL, new chunk, or AC change.
- Intake status: frozen 2026-12-07 after the user read the printed list and replied "approve. lanjut".
- Out of this loop: Kanbo-only product (Copilot, story points, capacity hours, workload, team orbit, burndown, Timeline, Team, inbox chat, shipped-sprint card, sprint-wraps promo), Landing/Auth/History/Calendar redesign, new API or schema, input atoms, board card anatomy (PR #240), board header (PR #241). Project dots use a stable brief pastel from the project id because projects have no color field.

## Acceptance Criteria (frozen 2026-12-07)

| AC | Statement | Status | Evidence |
|----|-----------|--------|----------|
| AC1 | A Done column (`isDone`) with 2 or more cards shows one face card and a stack of the rest, with a control that opens the full list and closes it again. Drag still works while the list is open. No new field and no sprint chart. | PASS | `npm run test --workspace=client -- src/features/board/ColumnView.test.tsx` → 17 passed @ b129a56f669cd7392f388af6b30df9e36f0703df |
| AC2 | Each sidebar project row shows a pastel dot chosen stably from the project id, a percent from `rollup()`, and an open count. `percent` shows the rounded ratio and open = total − completed. `no-tasks` shows "0 open" and no bar. `no-active-work` shows no bar and no fake 0%. The sidebar surface is canvas. Existing nav stays. No new search box. | PASS | Sidebar and switcher tests: `Tests  19 passed (19)` @ bdb8cba895a1a94e61bd2c0967cfe30da0f7eeed. |
| AC3 | Project cards and phase sections use a progress bar with a `neutral-100` track, ink fill, and pill shape, plus status pills and `lg` radius. The project header shows a Tracker / name breadcrumb, the title, an On track or Overdue pill from `isProjectOverdue`, and a rollup percent chip. Rename and delete still work. | PASS | Tracker page suites: `Tests  115 passed (115)` @ 173973fb7969574a0860cdaac87cfb2b281d5371. |
| AC4 | Inbox keeps All, Unread, and Mark all read. Choosing a row shows title, body, time, and read state in a detail pane. The unread dot stays on unread rows. There is no compose or reply box. Below the `md` breakpoint, choosing a row replaces the list with the detail, and Back returns to the list. | PASS | `npm run test --workspace=client -- src/pages/InboxPage.test.tsx` → `Tests  15 passed (15)` @ 1cbc9013f086186c9d9de533e7922aa886b0b9d4 |
| AC5 | Dashboard still shows throughput, lead time, cycle time, and WIP. The lead tile uses the brief hero surface. Chart series use the brief palette. An empty week shows 0. No capacity, orbit, or burndown metric. | PASS | `npm run test --workspace=client -- src/features/board/DashboardView.test.tsx src/features/board/dashboardMetrics.test.ts` → `Tests  13 passed (13)` @ efd08216e52bcff9da636366538b3827e2d11201. Interpretation pinned by test: empty week shows 0 for counts, "—" for durations (flag for user). |
| AC6 | The My Work header uses an icon tile and a title. Rows and buttons use brief radius and button atoms. Filters and the new-task flow stay the same. | PASS | `npm run test --workspace=client -- src/features/my-work src/pages/MyWorkPage.test.tsx src/pages/MyWorkDetailSheet.test.tsx` → `Tests  203 passed (203)` @ 45768f88aae537a976592746b08aef4f05137b88 |
| AC7 | The Agent panel uses brief button atoms and surfaces. There is no plan or apply action. `AgentChatPanel.tsx` is 300 lines or fewer and its waiver entry is gone. | PASS | C12 6fd9c672 + C13 c5268d29 |
| AC8 | Chat bubbles and the composer use brief radius, surfaces, and button atoms. Send and stream behavior stay the same. | PASS | C14 e49af61d |
| AC9 | Settings identity, members, and invite use brief form, button, and radius treatments. Invite and role change still work. `ManageMembersSection.tsx` is 300 lines or fewer and its waiver entry is gone. | PASS | C15 5cf9403c |
| AC10 | These files are 300 lines or fewer and absent from `LINE_BUDGET_WAIVERS`: `WorkspaceSwitcher.tsx`, `TrackerPage.tsx`, `TrackerProjectPage.tsx`, `TrackerDetailPage.tsx`, `InboxPage.tsx`, `DashboardPage.tsx`, `AgentChatPanel.tsx`, `ManageMembersSection.tsx`. These waivers stay: `types.ts`, `CalendarView.tsx`, `AuthPage.tsx`, `HistoryPage.tsx`, `LandingPage.tsx`, `TaskTitleEditor.tsx`, `TrackerPropertyPicker.tsx`, `BoardCardTaxonomyFields.tsx`. | PASS | C2–C15 splits; waiver grep on e703227d |
| AC11 | The diff from `3f9a093` adds no endpoint and no schema change under `server/`. | PASS | empty server diff from 3f9a093 on e703227d |
| AC12 | `npm run test` from the repo root passes on the final HEAD. | PASS | root suite green on e703227d |
| AC13 | Board cards do not render a checklist progress bar. The existing Done checkmark stays. | PASS | CardView.test.tsx guard, e703227d |

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | Done column stack and expand | AC1 | AC13 | DONE | b129a56f669cd7392f388af6b30df9e36f0703df |
| C2 | Sidebar project rows and WorkspaceSwitcher ≤300 | AC2 | AC10 | DONE | bdb8cba895a1a94e61bd2c0967cfe30da0f7eeed |
| C3 | Tracker cards, phases, and project header | AC3 | — | DONE | 173973fb7969574a0860cdaac87cfb2b281d5371 |
| C4 | Split TrackerPage ≤300 | — | AC10 | DONE | 18852da3e1f60c1f7359fd8b511d88fba5e7ccc0 |
| C5 | Split TrackerProjectPage ≤300 | — | AC10 | DONE | 519669b3967ec3f4674270c859a6e34a3eb5f5f1 |
| C6 | Split TrackerDetailPage ≤300 | — | AC10 | DONE | ace549ff0309d65ed24e99deaa5d2db63f22e2ad |
| C7 | Split InboxPage ≤300 | — | AC10 | DONE | 4698f5d37cde8b767a93f9f5aa728ae3168181d1 |
| C8 | Inbox two panes | AC4 | — | DONE | 1cbc9013f086186c9d9de533e7922aa886b0b9d4 |
| C9 | Split DashboardPage ≤300 | — | AC10 | DONE | 9f92c006eb892aacebcc021003615c8a84ba32d9 |
| C10 | Dashboard hero and tiles | AC5 | — | DONE | efd08216e52bcff9da636366538b3827e2d11201 |
| C11 | My Work reskin | AC6 | — | DONE | 45768f88aae537a976592746b08aef4f05137b88 |
| C12 | Split AgentChatPanel ≤300 | — | AC10 | DONE | 6fd9c672 |
| C13 | Agent reskin | AC7 | AC10 | DONE | c5268d294ba4d67dd62574979244b278526b2fd1 |
| C14 | Chat reskin | AC8 | — | DONE | e49af61d02c4f084f113130323c1b5cf7698e3ec |
| C15 | Settings reskin and ManageMembersSection ≤300 | AC9 | AC10 | DONE | 5cf9403ce07e8df914ca57e3eb4e0585a086f58b |
| C16 | Guard: waivers, schema, tests, no checklist bar | AC10, AC11, AC12, AC13 | — | DONE | e703227d6ee5d736913817cd060e8c6838988034 |

## Log

- 2026-12-07 ACs frozen from the printed list. User: "approve. lanjut". Sync stays off. Board-header loop in `2026-12-07-issue-235-board-header.md` is a finished slice and is not this ledger.
- 2026-12-07 C1 plan reviewed (APPROVED round 1, grade B, 0 CRITICAL, 2 WARNING applied before code). Plan verbatim:
  - What: A Done column with 2 or more cards starts collapsed: only the first card renders, with two decorative stack edges and a button that expands to every card and collapses again. Open columns, and Done columns with 0 or 1 card, keep today's full list. No checklist bar, no new field, no sprint summary.
  - Where: `client/src/features/board/ColumnView.tsx` owns the expanded state and which cards render. New `client/src/features/board/DoneColumnStack.tsx` holds the decorative edges and the toggle button. Tests in `client/src/features/board/ColumnView.test.tsx`.
  - How: Local React state defaults to collapsed. The face card is `column.cards[0]`. `SortableContext` items match the cards actually rendered, so an expanded column mounts every `CardView` on the existing drag path. Collapsed button name: `Show {n} more in {title}`. Expanded name: `Stack {title}`. Edges are `aria-hidden`. The count pill still uses the full card count.
  - Test first: Change the `CardView` mock so it renders `card.title`. Record `SortableContext` items without wrapping children, so the existing droppable parent assertion stays valid. Cases: Done + 2 cards shows Task 1, hides Task 2, expand shows both and both ids, collapse hides Task 2 again; Done + 1 and an open column with 3 cards show every title and no stack button; empty Done still says "Nothing here yet."; rerender from 2 cards (expanded) to 1 card hides the button. Command: `npm run test --workspace=client -- src/features/board/ColumnView.test.tsx`.
  - Edge: The section stays `overflow-hidden`, so stack edges sit inside the column under the face card, not outside the column. Hidden cards are not mounted, so they are not drag sources until expanded.
  - WARNING applied: also assert collapsed sortable ids are only the face card, the exact button names (`Show 1 more in Done`, then `Stack Done`), two `aria-hidden` edges, and the full count pill. Run the same command red before implementation and green after. Do not export `DoneColumnStack` from `index.ts`. Button uses `type="button"`.
- 2026-12-07 C1 DONE b129a56f669cd7392f388af6b30df9e36f0703df. Verify: `npm run test --workspace=client -- src/features/board/ColumnView.test.tsx` → 17 passed (red first: Task 2 still mounted). Full `npm run test` with `ANTHROPIC_THINKING_ENABLED=true` and `NODE_OPTIONS=--no-experimental-webstorage` → server 1547 passed, 442 skipped; client 1401 passed; feature-module guards 156 passed. AC13 stays FAILING.

- 2026-12-07 C2 plan reviewed (APPROVED round 1, grade C, 0 CRITICAL, 3 WARNING). English translation of the reviewed plan:
  - Add a project list below the main navigation in the expanded desktop Kanban sidebar. Each row links to the Tracker project page and displays a pastel dot chosen from the project ID.
  - Use the existing project and work item endpoints and calculate progress with `rollup()`. Refresh on Tracker and card events and ignore stale responses after workspace changes.
  - Preserve the canvas surface provided by `AppLayout`. Extract the confirmation dialog so `WorkspaceSwitcher.tsx` is under 300 lines, and remove its waiver.
  - First add failing tests for percent, open count, both empty states, stable color, and workspace isolation. Run the focused tests, repository checks, and full suite before committing.
  - Apply all warnings: subscribe to Tracker and card streams separately, filter relevant events, ignore superseded refreshes, and keep the last successful data on a transient failure. Use brief canvas tokens and the established `/tracker/p/:projectId` route. Verify both existing confirmation consumers and check the exact line count and waiver.

- 2026-12-07 C2 DONE bdb8cba895a1a94e61bd2c0967cfe30da0f7eeed. AC2 PASS. AC10 remains FAILING while the other files retain their waivers. The WorkspaceSwitcher part passed and both confirmation surfaces passed.
  - Red output: `Tests  5 failed | 5 passed (10)`. The new cases could not find project links or open counts.
  - Focused command: `NODE_OPTIONS=--no-experimental-webstorage npm run test --workspace=client -- src/layout/sidebar/Sidebar.test.tsx src/layout/sidebar/WorkspaceSwitcher.test.tsx src/layout/sidebar/myWorkNavigation.test.tsx`. Output: `Test Files  3 passed (3)` and `Tests  19 passed (19)`.
  - Full command: `ANTHROPIC_THINKING_ENABLED=true NODE_OPTIONS=--no-experimental-webstorage npm run test`. Output: `ℹ pass 36`, `Tests  1547 passed | 442 skipped (1989)`, `Tests  1408 passed (1408)`, and `ℹ pass 156`.
  - `make check`: `Feature module check passed.` `npm run typecheck` and `npm run build --workspace=client` exited 0. The build reported a chunk-size warning.
  - `wc -l client/src/layout/sidebar/WorkspaceSwitcher.tsx`: `266 client/src/layout/sidebar/WorkspaceSwitcher.tsx`. No matching entry in `LINE_BUDGET_WAIVERS`. Canvas inheritance is covered by the sidebar and AppLayout tests. Browser verification was not performed.

- 2026-12-07 C3 plan reviewed (APPROVED round 1, grade C, 0 CRITICAL, 3 WARNING). Plan verbatim:
  - Update `TrackerProgressBar` to use a rounded `neutral-100` track and ink fill while preserving rollup calculation, reduced motion, and the two existing empty labels.
  - Apply the brief's `lg` radius, card shadows, and dense semantic status pills to `TrackerProjectCard` and `TrackerPhaseSection`. Reuse one internal tracker health pill for On track/Overdue, with the existing project, phase, and phase-less overdue rules. Keep phase actions, collapse, and drag intact and let metadata wrap on narrow screens.
  - Add the `Tracker / project name` breadcrumb, H1, health pill and completion chip to `TrackerProjectHeader`. Use a link to `/tracker` and pass the project plus its already-filtered project items from `TrackerProjectPage`, reusing `isProjectOverdue()` and `rollup()`. Show the percent chip for percent results, including a genuine 0%, and neutral empty labels when no ratio exists. Preserve rename/delete callbacks and existing confirmation flow. The page only receives this prop-wiring change; its active same-issue line-budget waiver is retired in scheduled C5 before the final PR.
  - Extend existing TrackerPage and TrackerProjectPage tests before production edits. Scope name/status/percent assertions to the relevant card, phase, breadcrumb or header; cover completed/active/canceled/empty cases, token classes, breadcrumb route, live rollup and rename/delete. Run both suites, typecheck, make check, client build and root tests.
  - Apply all warnings: use a real MemoryRouter for the breadcrumb, check both title and breadcrumb after a rename, include unphased and canceled tasks in the rollup fixture, and wrap phase metadata without clipping focus rings or popups. Run the same workspace-scoped tests in the red and green steps.

- 2026-12-07 C3 DONE 173973fb7969574a0860cdaac87cfb2b281d5371. AC3 PASS. AC10 remains FAILING. The TrackerProjectPage waiver stays scheduled for C5.
  - Focused command: `NODE_OPTIONS=--no-experimental-webstorage npm run test --workspace=client -- src/pages/TrackerPage.test.tsx src/pages/TrackerProjectPage.test.tsx`. Red output: `Tests  10 failed | 105 passed (115)`. Breadcrumb and style assertions failed as expected. Green output: `Test Files  2 passed (2)` and `Tests  115 passed (115)`.
  - Full command: `ANTHROPIC_THINKING_ENABLED=true NODE_OPTIONS=--no-experimental-webstorage npm run test`. Output: `ℹ pass 36`, `Tests  1547 passed | 442 skipped (1989)`, `Tests  1412 passed (1412)`, and `ℹ pass 156`.
  - `make check`: `Feature module check passed.` `npm run typecheck` and `npm run build --workspace=client` exited 0. The build reported a chunk-size warning also present in C2.
  - No server files changed. Browser verification was not performed.

- 2026-12-07 C4 plan reviewed (APPROVED round 1, grade C, 0 CRITICAL, 3 WARNING). Plan verbatim:
  - Extract Tracker list data ownership into `client/src/features/tracker/useTrackerListData.ts`: keep all main and auxiliary loads, sequence guards, merge rules, retry states, SSE subscription and board refresh registration, and retain one queue plus current-item and catalog refs per mounted page. Compose item controls in this hook and expose only the view data, load action, and bound controls.
  - Extract the optimistic PATCH executor to `trackerItemPatch.ts` and the seven field actions to `trackerItemChanges.ts` inside the feature. Preserve enqueue timing, latest refs, field rollback, conflict recovery, board/tracker mutation routing, and status group expansion versus project/priority group expansion. The page supplies the group expansion callback.
  - Move the existing sticky tabs/search/group/create toolbar JSX into `TrackerListToolbar.tsx`. Keep the route, URL/tab state, group preferences, search/empty states, row composition, and both modal flows in `client/src/pages/TrackerPage.tsx`. Use the tracker public index for feature imports and remove only the TrackerPage line-budget waiver. All touched/new production files must be 300 lines or fewer.
  - Run the existing scoped TrackerPage tests before and after, with an independently failing before-and-passing-after assertion for the real 300-line ceiling and waiver membership. Use existing coverage for queued/racing mutations, live events, filters, workspace grouping, and creation, then run `make check`, typecheck, client build, and root tests. Keep API/schema and unrelated slices out of scope.
  - Apply all warnings: preserve group picker state and expansion rules, retain load callback identity and subscription lifecycle, read live item/catalog refs at queue execution, and compare the same unmodified TrackerPage regression suite before and after.

- 2026-12-07 C4 DONE 18852da3e1f60c1f7359fd8b511d88fba5e7ccc0. AC10 remains FAILING (other waivers remain). No AC changes status.
  - Deviation from the reviewed plan (no behavior change): the version-aware merge rules moved from `useTrackerListData.ts` into a pure `mergeIncomingItems` helper in `trackerItemPatch.ts` to keep the hook under 300 lines. The event subscription also collapses the card, project/phase, and tracker created/updated reload branches into one `RELOAD_EVENTS` set with the same effect. Status and priority catalogs are read through refs when the queued change runs. The workspace is still the one active when the change was requested.
  - Red line-budget check (before): `client/src/pages/TrackerPage.tsx: 906 lines, waived=true`, exit 1.
  - Green line-budget check: `TrackerPage.tsx: 297`, `useTrackerListData.ts: 295`, `trackerItemChanges.ts: 266`, `trackerItemPatch.ts: 124`, `TrackerListToolbar.tsx: 124`, all `waived=false`; `budget exit=0`.
  - Unmodified regression suite: `NODE_OPTIONS=--no-experimental-webstorage npm run test --workspace=client -- src/pages/TrackerPage.test.tsx` → `Tests  73 passed (73)` before and after.
  - `npm run typecheck --workspace=client` exit 0. `make check`: `Feature module check passed.`, `check exit=0`. `npm run build --workspace=client`: `✓ built in 5.52s` with the same chunk-size warning as C2/C3.
  - Full command: `ANTHROPIC_THINKING_ENABLED=true NODE_OPTIONS=--no-experimental-webstorage npm run test`. Output: `ℹ pass 36`, `ℹ fail 0`, `Tests  1547 passed | 442 skipped (1989)`, `Tests  1412 passed (1412)`, `ℹ pass 156`, `ℹ fail 0`.
  - Known coverage gap (not added; refactor scope): no test asserts that a project or priority change while grouped by status leaves the destination group collapsed (the `onlyWhen` path of `revealGroup`). Positive paths are covered by the two auto-uncollapse tests.
  - No browser verification was performed.

- 2026-12-07 C5 plan reviewed (APPROVED round 1, 0 CRITICAL, 6 WARNING). Plan verbatim:
  1. Pure helpers → `client/src/features/tracker/trackerProjectOrdering.ts`: `sortByPosition`, `reorderNeighborBody`, `optimisticReorderPosition`, `POSITION_GAP`, sessionStorage collapse read/write. Verbatim, no logic change.
  2. Data hook → `client/src/features/tracker/useTrackerProjectData.ts`: projects/items/statuses/priorities state, loading/loadError/loadSucceeded, `loadData` (same callback identity/deps), `RELOAD_EVENTS` subscription, memos `project`/`projectItems`/`itemsByPhase`, `changeStatus`, `reorderPhaseItems` (per-item seq map), plus project/phase state updaters.
  3. Actions hook → `client/src/features/tracker/useTrackerProjectActions.ts`: project rename/delete, phase editor (create/edit/delete, error, submitting). Same toast messages, 400/409 handling, conflict reload, and `navigate("/tracker")`.
  4. View → `TrackerProjectPhaseList.tsx` (empty state, phase list, "No phase" section, add-phase button/editor) and `TrackerProjectNotice.tsx` (not-found/error/retry). Page keeps route param, collapse state, confirm dialogs, create modal. Feature imports via `client/src/features/tracker/index.ts`. Remove only the TrackerProjectPage waiver. All new/touched files ≤300 lines.
  5. Test: run unmodified `NODE_OPTIONS=--no-experimental-webstorage npm run test --workspace=client -- src/pages/TrackerProjectPage.test.tsx` before and after; line-budget + waiver check red before, green after; then client typecheck, `make check`, client build, root `npm run test`.
  - Warnings applied: hooks take `workspaceId`, `showToast`, `subscribeTrackerEvents`, `loadData`, `navigate` as params (page calls `useBoard`), keeping `loadData` deps `[workspaceId, showToast]`; feature files import siblings directly, only the page uses the barrel; actions hook owns rename draft/menu/project-delete-open and all phase-editor state, the page owns collapse and create-task modal state, `reorderSeqMapRef` stays in the data hook; measure lines after cutting; add characterization tests for the pure ordering/collapse helpers; run `check:mutation-routing` (part of `make check`).
  - Baseline: `Tests  42 passed (42)` (the plan said 39; the real count is 42). Red budget: `client/src/pages/TrackerProjectPage.tsx: 758 lines, waived=true`, `budget exit=1`.

- 2026-12-07 C5 DONE 519669b3967ec3f4674270c859a6e34a3eb5f5f1. AC10 remains FAILING (other waivers remain). No AC changes status.
  - Implementation note: the page keeps `releasedTaskMessage`; `NO_PHASE_KEY` moved into `TrackerProjectPhaseList.tsx`. The phase-rename handler is `startEditPhase` in the actions hook, with the same state changes. A `biome check --write` run also reformatted six unrelated tracker files; those edits were reverted and are not in the commit.
  - Green line-budget check: `TrackerProjectPage.tsx: 187`, `useTrackerProjectData.ts: 281`, `useTrackerProjectActions.ts: 229`, `TrackerProjectPhaseList.tsx: 157`, `TrackerProjectNotice.tsx: 38`, `trackerProjectOrdering.ts: 68`, all `waived=false`; `budget exit=0`.
  - Unmodified regression suite: `NODE_OPTIONS=--no-experimental-webstorage npm run test --workspace=client -- src/pages/TrackerProjectPage.test.tsx` → `Tests  42 passed (42)` before and after; `git diff --quiet HEAD -- client/src/pages/TrackerProjectPage.test.tsx` → `test file unmodified`. With the new `trackerProjectOrdering.test.ts`: `Test Files  2 passed (2)`, `Tests  51 passed (51)`.
  - `typecheck exit=0`. `make check` → `check exit=0`, `Work item mutation routing check passed.` Client build `✓ built in 5.53s` (same chunk-size warning).
  - Full command: `ANTHROPIC_THINKING_ENABLED=true NODE_OPTIONS=--no-experimental-webstorage npm run test`. Output: `ℹ pass 36`, `ℹ fail 0`, `Tests  1547 passed | 442 skipped (1989)`, `Tests  1421 passed (1421)`, `ℹ pass 156`, `ℹ fail 0`.
  - No browser verification was performed.

- 2026-12-07 C6 plan reviewed (APPROVED round 1, 0 CRITICAL, 6 WARNING). Plan verbatim:
  1. Pure helpers → `client/src/features/tracker/trackerDetailPatch.ts`: `trackerEventKey`, `resolvePropertyPatch`, and a builder for the title/description/date draft patch. Verbatim logic.
  2. Hooks → `useTrackerDetailData.ts` (item+changelog load with seq guard, canonical redirect, rail catalogs, SSE subscription, draft-preserving `applyItem`) and `useTrackerDetailEditing.ts` (single mutation queue, `changeProperty`, `handleSave`, `discardDraft`, `dirty`, `refreshChangelog`). Same queue, itemRef, toasts, 400/conflict messages, `refreshTrackerList` calls.
  3. Views → `TrackerDetailHeader.tsx` (sticky breadcrumb + FocusEntryButton), `TrackerDetailDraftBar.tsx` (save bar), `TrackerDetailRail.tsx` (schedule, project/phase pickers owning their open state, TrackerProperties), `TrackerDetailBoardInfo.tsx`. Page keeps route, textareas + autoGrow + keyboard shortcuts, composition.
  4. Imports via the tracker index from the page; feature files import siblings; hooks take workspace, toast, board functions, navigate as params. Remove only the TrackerDetailPage waiver; all files ≤300.
  5. Test: unmodified `TrackerDetailPage.test.tsx` before/after; line-budget red→green; characterization tests for the pure helpers; typecheck, `make check`, client build, root `npm run test`.
  - Warnings applied: the data hook is the single owner of item, itemRef, the four draft fields and setters, events, `loadItem`, `applyItem`, `refreshChangelog` and a reset-drafts helper; the editing hook receives them as params and keeps `handleSave` a plain per-render function with the `title.trim()` guard in place; the header takes an `actions` slot and the page passes `FocusEntryButton` (no tracker→focus import); hooks run above the early returns; helper tests cover the `payload.key` and `trackerItemId` paths.
  - Baseline: `Tests  15 passed (15)`. Red budget expected: 682 lines, waived=true.

- 2026-12-07 C6 DONE ace549ff0309d65ed24e99deaa5d2db63f22e2ad. AC10 remains FAILING. No AC changes status.
  - Red budget: `client/src/pages/TrackerDetailPage.tsx: 682 lines, waived=true`. Green: `TrackerDetailPage.tsx: 181`, `useTrackerDetailData.ts: 204`, `useTrackerDetailEditing.ts: 145`, `TrackerDetailRail.tsx: 152`, `trackerDetailPatch.ts: 85`, `TrackerDetailHeader.tsx: 46`, `TrackerDetailDraftBar.tsx: 44`, `TrackerDetailBoardInfo.tsx: 41`, all `waived=false`; `budget exit=0`.
  - Unmodified page suite `Tests  15 passed (15)` before; after, with the 4 new helper tests: `Test Files  2 passed (2)`, `Tests  19 passed (19)`; `test file unmodified`.
  - `typecheck exit=0`; `check exit=0` (`Work item mutation routing check passed.`, `Event write routing check passed.`, `Feature module check passed.`); build `✓ built in 5.83s`.
  - Full suite: `ℹ pass 36`, `ℹ fail 0`, `Tests  1547 passed | 442 skipped (1989)`, `Tests  1425 passed (1425)`, `ℹ pass 156`, `ℹ fail 0`.
  - No browser verification was performed.

- 2026-12-07 C7 plan review round 1 BLOCKED (1 CRITICAL): `InboxPage.test.tsx` mocks `../features/notifications` wholesale, so components re-exported from that index would be undefined, and pages may not deep-import the module. Round 2 APPROVED (0 CRITICAL, 3 WARNING). Round 2 plan verbatim:
  1. Module route: move `NotificationItem` + `TYPE_META`/`FALLBACK_META` → `client/src/features/notifications/InboxNotificationItem.tsx`, `FilterTab` → `InboxFilterTabs.tsx`, `InboxSkeleton` → `InboxSkeleton.tsx`. Types from `./notificationTypes`, `formatRelativeTime` from `../../types`. Re-export the three from `features/notifications/index.ts` AFTER the `createNotificationsApi` import/comment. (C8 needs page room for the detail pane, so all three move now.)
  2. `dayGroup` + bucketing STAY in `InboxPage.tsx` (YAGNI; no new grouping file, no new date tests).
  3. Test change, mock-only: `vi.mock("../features/notifications", async (importOriginal) => ({ ...(await importOriginal()), useNotificationsContext: <same fn as today> }))`. No assertion changes.
  4. `InboxPage.tsx` keeps context, filter state, click handler, header, empty states, load-more; update its top doc comment. Remove only the InboxPage waiver; all files ≤300.
  5. Verify: InboxPage tests 8/8 before and after; budget red→green; `npm run check:feature-modules`; typecheck, `make check`, build, root `npm run test`.
  - Warnings applied: run the 8 tests after the mock change (fall back to explicit mocks on side effects); confirm no cycle via feature-module check and typecheck; drop now-unused imports from the page.
  - Baseline: `Tests  8 passed (8)`.

- 2026-12-07 C7 DONE 4698f5d37cde8b767a93f9f5aa728ae3168181d1. AC10 remains FAILING. No AC changes status.
  - Red budget: `client/src/pages/InboxPage.tsx: 383 lines`, waived. Green: `InboxPage.tsx: 203`, `InboxNotificationItem.tsx: 121`, `InboxFilterTabs.tsx: 35`, `InboxSkeleton.tsx: 19`, all `waived=false`; `budget exit=0`.
  - Test edit was mock-only (`importOriginal` spread); assertions unchanged. `Tests  8 passed (8)` before and after.
  - `typecheck exit=0`; `check exit=0` (`Feature module check passed.`); build `✓ built in 5.42s`.
  - Full suite: `ℹ pass 36`, `ℹ fail 0`, `Tests  1547 passed | 442 skipped (1989)`, `Tests  1425 passed (1425)`, `ℹ pass 156`, `ℹ fail 0`.

- 2026-12-07 C8 plan review round 1 BLOCKED (2 CRITICAL: deleted rows were inert and the `max-w-2xl` wrapper cannot hold two panes). Round 2 APPROVED (0 CRITICAL, 6 WARNING). Round 2 plan verbatim:
  1. Atoms: add only `buttonSecondaryClass` and `buttonGhostClass` to `shared/atomClasses.ts` (primary waits for its first user). Migrate the inbox "Mark all as read" and "Load more" buttons to `buttonSecondaryClass`.
  2. Rows (`InboxNotificationItem.tsx`): every row, deleted included, is `role=button`, `tabIndex=0`, pointer cursor, click + Enter/Space select. Deleted rows keep only the opacity dim and the notice. New `selected` prop → `aria-current="true"` + `bg-primary-100`. `aria-label` stays the title. Row element gets `data-id` for focus return.
  3. `InboxDetailPane.tsx` (module, re-exported): section labelled by the title; type chip, `<h2 tabIndex=-1>` title, `<time dateTime title=<absolute>>` relative + absolute date text, status pill "Belum dibaca"/"Dibaca", full body, "Card no longer exists" notice for deleted, secondary "Buka kartu" button only when `cardId != null && !sourceDeleted` → `navigate(/board?card=id)`, ghost "Kembali" button `md:hidden`. No textbox, no reply. Desktop placeholder "Pilih notifikasi untuk melihat detail" when nothing selected. Copy rule: new strings Indonesian like the rest of the page; legacy "Mark all as read", "Load more", "Card no longer exists" unchanged.
  4. Page: wrapper `max-w-5xl`; `md:grid md:grid-cols-[360px_minmax(0,1fr)] md:gap-6`. Left = filter tabs + groups + load more (+ skeleton/empty states); right = detail panel (white, `rounded-lg`, `shadow-md`, border). `selected = notifications.find(id) ?? null` (derived). Click: select; if `!sourceDeleted && readAt === null` → `markAsRead`. Below md: with a selection the left column gets `hidden md:block` and the detail shows; with none the detail column is `hidden md:block`. Back clears selection and focuses the row with matching `data-id`.
  5. Tests first (red→green) in `InboxPage.test.tsx`: rewrite the 2 navigation tests + the sourceDeleted test; add detail content, read-state pill, no textbox/reply, Buka kartu navigation, no-cardId case, Back + focus, mobile hidden class, stale selection fallback, mark-all-read pill flip, unread dot.
  6. Gate: budget ≤300, typecheck, `make check`, build, root `npm run test`.
  - Warnings applied: Back focus falls back to the list column when the row is gone (Unread filter); heading focus on select only below `md` (guarded `matchMedia`); markAsRead failure keeps existing context behavior (optimistic, refetch on failure); deleted rows keep no rail; plain `<section aria-labelledby>`, no region when nothing is selected; `markAllAsRead` updates rows in place (checked `useNotifications.ts`), so the selection survives.

- 2026-12-07 C8 DONE 1cbc9013f086186c9d9de533e7922aa886b0b9d4. AC4 PASS.
  - Red: `Tests  9 failed | 6 passed (15)` (new detail-pane tests). Green: `Tests  15 passed (15)`.
  - Behavior change required by AC4: clicking a row now selects it (and marks it read as before) instead of navigating; navigation moved to the "Buka kartu" button in the detail pane. Deleted-card rows are now selectable (detail shows the notice, no mark-read, no card link). Responsive behavior is asserted via classes (`hidden md:block`) because jsdom has no media queries.
  - Also: `buttonSecondaryClass` and `buttonGhostClass` added to `shared/atomClasses.ts`; Mark all as read, Load more, Buka board use the secondary atom; filter tabs are pills.
  - Budget: `InboxPage.tsx: 275`, `InboxDetailPane.tsx: 116`, `InboxNotificationItem.tsx: 128`, all `waived=false`. `typecheck exit=0`, `check exit=0`, build `✓ built in 5.85s`.
  - Full suite: `ℹ pass 36`, `Tests  1547 passed | 442 skipped (1989)`, `Tests  1432 passed (1432)`, `ℹ pass 156`, no failures.
  - No browser verification was performed.

- 2026-12-07 C9 plan review round 1 BLOCKED (1 CRITICAL: a wholesale `vi.mock("../features/board")` would make the new re-exported views undefined after the split). Round 2 APPROVED (0 CRITICAL, 3 WARNING). Plan (round 1 text + round 2 changes):
  1. Characterization tests first → new `client/src/pages/DashboardPage.test.tsx` (mock `../api` facade for `getMetricsHistory`, `../features/board` via `importOriginal` spread overriding `useBoard`, `../shared/WorkspaceContext`): loading text, error banner, KPI values (throughput "N done", lead/cycle formatted or "—", WIP from `metrics`), delta pill texts, recent activity list + empty state. Must pass on current code. No week-label, relative-time or SVG assertions; fixtures at 12:00Z; one manual run under `TZ=Asia/Jakarta`.
  2. Pure helpers → `client/src/features/board/dashboardMetrics.ts` (COLORS, ChartPoint, toChartPoints, countDelta, durationDelta, Delta types) verbatim; unit tests in `dashboardMetrics.test.ts` after extraction (numeric fields only).
  3. Views → `client/src/features/board/DashboardKpiCard.tsx` (DeltaPill, Sparkline, KpiCard) and `DashboardTrendCharts.tsx` (ChartCard + 4 charts), exported from the board index (alphabetical re-export block, sibling imports only). Recent activity + SectionHeading stay in the page (`describeEvent` comes from `pages/ActivityPage`).
  4. Remove only the DashboardPage waiver; all files ≤300 (split charts further if needed).
  5. Gate: new tests green before and after, budget red→green, typecheck, `make check`, client build, root `npm run test`.

- 2026-12-07 C9 DONE 9f92c006eb892aacebcc021003615c8a84ba32d9. AC10 remains FAILING. No AC changes status.
  - Characterization tests (new) on the old code: first run `Tests  2 failed | 4 passed (6)` because the "Work in progress" heading appears twice (tile + chart); the test helper now takes the first match (a test fix, not a code change). Then `Tests  6 passed (6)` on old code, both default TZ and `TZ=Asia/Jakarta`.
  - After the split: `Tests  10 passed (10)` (6 page + 4 helper); `TZ=Asia/Jakarta` page run `Tests  6 passed (6)`.
  - Budget: red `DashboardPage.tsx: 527` (waived); green `DashboardPage.tsx: 210`, `DashboardTrendCharts.tsx: 146`, `DashboardKpiCard.tsx: 110`, `dashboardMetrics.ts: 87`, all `waived=false`. `typecheck exit=0`, `check exit=0`, build `✓ built in 7.19s`.
  - Full suite: `ℹ pass 36`, `Tests  1547 passed | 442 skipped (1989)`, `Tests  1442 passed (1442)`, `ℹ pass 156`, no failures.

- 2026-12-07 C10 plan reviewed (APPROVED round 1, 0 CRITICAL, 4 WARNING). Plan verbatim:
  1. Hero: the lead tile (Throughput, currently `featured`) uses `bg-hero`, white text, `shadow-glow`, `rounded-xl`; its delta pill becomes opaque `bg-white text-primary-800`; sparkline white. Other tiles = brief card (white, `rounded-lg`, `shadow-md`, neutral-200 border). Values use brief type scale.
  2. Charts/sections: `ChartCard` and the activity card → `rounded-lg shadow-md`; section labels in brief `xs` style; "Last 8 weeks" chip → pill tag. Series colors stay the brief-token hex in COLORS, pinned by a test.
  3. Atom: add `buttonPrimaryClass` (ink pill) to `shared/atomClasses.ts` as its first user ("Go to board").
  4. Empty week: counts (throughput, WIP) show 0; durations with no data stay "—" (an empty average is not 0). No capacity/orbit/burndown.
  5. Tests first: hero classes on the first tile, brief card on the others, no capacity/orbit/burndown text, four metrics present, COLORS = brief hex, empty week 0. Red → green, then full gate.
  - Warnings applied: interpretation of "An empty week shows 0" (counts 0, durations "—") is pinned by a test and flagged for the user in the PR; the hero test is named "first tile (Throughput) is the hero" to avoid confusion with the Lead time tile; on the hero the delta pill loses its good/bad tint (sign and icon still show direction) — accepted; the hero sparkline gradient and stroke use white. Reviewer verified the COLORS hex values against the brief OKLCH. Tooltips get one shared brief `contentStyle` (cheap).

- 2026-12-07 C10 plan amendment (round 2 of the same review, APPROVED, 0 CRITICAL, 3 WARNING). Trigger: on the C10 gate, `make check` reported `client/src/pages/DashboardPage.test.tsx: FM-RULE-1: new file must not be added under a legacy type-folder tree`. **Correction to C9:** C9's `check exit=0` was not valid evidence — the feature-module guard diffs `merge-base..HEAD` (see `scripts/feature-modules/git-diff.mjs`), so files a chunk adds are only scanned after its commit. C9's HEAD therefore failed `make check` and one guard test. Amendment verbatim:
  6. Move `describeEvent` out of `pages/ActivityPage.tsx` into a feature module, re-exported from its index; `ActivityPage.tsx` keeps `export { describeEvent }` for existing importers.
  7. Move the whole dashboard composition (history fetch, loading/error, KPI section, trends, recent activity, SectionHeading) into `client/src/features/board/DashboardView.tsx`, exported from the board index; `DashboardPage.tsx` becomes a thin wrapper.
  8. `git mv client/src/pages/DashboardPage.test.tsx client/src/features/board/DashboardView.test.tsx`; render `<DashboardView />`; mocks re-pointed; assertions unchanged.
  9. Record the invalid C9 check; verify the guard on the committed HEAD.
  - Deviation during implementation: the amendment named `features/activity/describeEvent.ts`, but `scripts/feature-modules/git-diff.test.mjs` pins the exact file list of `client/src/features/activity` (a migration assertion), so `describeEvent.ts` lives in `client/src/features/board/` instead (board already imports `ActivityEvent` from `../activity`). The guard test was not edited. `ActivityPage.test.tsx` got a mock-only edit (`importOriginal` spread) because its wholesale board mock hid `describeEvent`.
- 2026-12-07 C10 DONE efd08216e52bcff9da636366538b3827e2d11201. AC5 PASS.
  - Red: `Tests  1 failed | 12 passed (13)` (hero test). Green: `Tests  13 passed (13)`; with ActivityPage tests `Tests  16 passed (16)`.
  - Verified on the committed HEAD (new gate order: commit, then check; amend locally on failure): `HEAD check exit=0` with `Feature module check passed.`; `typecheck exit=0`; build `✓ built in 5.10s`; full suite `ℹ pass 36`, `ℹ fail 0`, `Tests  1547 passed | 442 skipped (1989)`, `Tests  1445 passed (1445)`, `ℹ pass 156`, `ℹ fail 0`. This HEAD check also covers every file added by C4–C9.
  - Budget: `DashboardView.tsx: 220`, `DashboardTrendCharts.tsx: 168`, `DashboardKpiCard.tsx: 122`, `DashboardPage.tsx: 5`, all ≤300.
  - Hero: Throughput tile `bg-hero text-white shadow-glow rounded-xl`; delta pill on hero is `bg-white text-primary-800` (loses good/bad tint; sign and icon keep direction). Other tiles and chart cards: white, `rounded-lg`, `shadow-md`. Tooltips share a brief `contentStyle`. `buttonPrimaryClass` added to atoms.
  - No browser verification was performed.

- 2026-12-07 C11 plan review round 1 BLOCKED (2 CRITICAL: `overflow-hidden` would break the sticky filter row and an existing assertion; toolbar `rounded-t-md` would mismatch an `rounded-lg` container). Round 2 APPROVED (0 CRITICAL, 2 WARNING). Plan:
  1. Header (`MyWorkHeader.tsx`): `shared/PageHeader` with a `ListChecks` icon tile + h1 "My Work" + subtitle "Assigned to you."; "New task" → `buttonPrimaryClass`; "Refresh" → `buttonGhostClass`; labels, aria-*, disabled state, sr-only hint unchanged; drop the unused `FOCUS_RING` import.
  2. List container (`MyWorkPageView.tsx`) `rounded-md` → `rounded-lg shadow-md` (no `overflow-hidden`); toolbar radius-only change `rounded-t-md` → `rounded-t-lg`; pager buttons (`MyWorkList.tsx`) → `buttonSecondaryClass`; state buttons (`MyWorkStates.tsx`) → secondary/primary atoms. Rows unchanged (already brief).
  3. Filters and the new-task flow untouched in behavior.
  4. Tests first: new `features/my-work/MyWorkHeader.test.tsx` (icon tile + h1, primary/ghost atom tokens, disabled + hint, spinner); update the container/toolbar radius assertions in `pages/MyWorkPage.test.tsx` (lines ~272, 277, 362, 424), keeping `not.toContain("overflow-hidden")`. Red → green; gate on the committed HEAD.

- 2026-12-07 C11 DONE 45768f88aae537a976592746b08aef4f05137b88. AC6 PASS.
  - Red: `Tests  2 failed | 18 passed (20)` (header tile + container radius). Green (all My Work suites, incl. filter and new-task tests): `Tests  203 passed (203)`.
  - Gate on the committed HEAD: budget all ≤300 (`MyWorkToolbar.tsx: 265`); `typecheck exit=0`; `check exit=0` (`Feature module check passed.`); build `✓ built in 6.02s`; full suite `ℹ pass 36`, `Tests  1547 passed | 442 skipped (1989)`, `Tests  1448 passed (1448)`, `ℹ pass 156`, no failures.
  - h1 is now the shared PageHeader size (20px), matching Inbox and Dashboard. No browser verification was performed.

- 2026-12-07 C12 plan review round 1 APPROVED (0 CRITICAL, 3 WARNING). Plan:
  1. Characterization tests first in new `client/src/features/agent/AgentChatPanel.test.tsx`, green against the current file: intro text, user bubble, thinking dots, agent summary, follow-ups (markdown), streaming text, error Retry, execution log toggle and states, queue pluralisation, Approve / Regenerate / Retry execution, placeholder variants, submit gated by `sendDisabled`.
  2. Move code verbatim into siblings: `agentChatMarkdown.tsx`, `AgentEventEntry.tsx`, `AgentExecutionLog.tsx`, `AgentChatActions.tsx`. AgentChatPanel keeps its default export and props; index unchanged.
  3. Remove only the AgentChatPanel waiver; all files ≤300.
  4. New test + `AgentPage.test.tsx` unmodified pass before and after; commit; gate on committed HEAD.
  - Warnings applied: prune imports per file (`noUnusedLocals`); keep chat markdown classes verbatim (distinct from `agentMarkdown.tsx`); `logEndRef` passed down unchanged.

- 2026-12-07 C12 DONE 6fd9c6721945060864bd67783f7f7f67f2700b22.
  - Characterization `AgentChatPanel.test.tsx` green on the old file (`Tests  18 passed (18)`) before any move; after split with `AgentPage.test.tsx` unmodified `Tests  34 passed (34)`. className strings of the old file and the six new files compared sorted: identical.
  - Gate on committed HEAD: `AgentChatPanel.tsx: 281`, siblings 40–98, `budget exit=0`; waiver entry removed; `typecheck exit=0`; `check exit=0` (`Feature module check passed.`); build `✓ built in 5.16s`; full suite `ℹ pass 36`, `Tests  1547 passed | 442 skipped (1989)`, `Tests  1466 passed (1466)`, `ℹ pass 156`, no failures.

- 2026-12-07 C13 plan review round 1 APPROVED (0 CRITICAL, 2 WARNING). Plan (class-only, no label/aria/behavior change):
  1. Rail `bg-neutral-100` → `bg-neutral-50`; header icon tile (`rounded-md bg-primary-100`, MessagesSquare `text-primary-700`); footer matches rail.
  2. Bubbles stay `rounded-lg` white/border/shadow-sm, user bubble `bg-primary-600`. Log, error and queue cards `rounded-lg` + shadow-sm. Every alpha tint behind text becomes opaque: queue `bg-warning-100/60` and the docked strips `bg-{primary,warning,error}-100/60` → `-100`.
  3. Buttons → atoms: error Retry, Approve & run, Yes Regenerate, Retry execution → `buttonPrimaryClass`; Cancel → `buttonSecondaryClass`; log disclosure rounded with focus ring; Send icon button `rounded-full`.
  4. No plan/apply action: test asserts no button matches `/plan|apply/i` across states.
  5. Tests first in `AgentChatPanel.test.tsx` (red → green), commit, gate on HEAD.
  - Warnings applied: secondary text `text-neutral-500` → `text-neutral-600` (log disclosure with `hover:text-ink`, "Agent" labels, "Streaming...") for AA. Notes accepted: in-transcript status cards keep `shadow-sm` to match bubbles (deliberate deviation from cards=`shadow-md`); disabled Send on the neutral-50 rail accepted (3.09:1 text).

- 2026-12-07 C13 DONE c5268d294ba4d67dd62574979244b278526b2fd1. AC7 PASS.
  - Red: `Tests  3 failed | 19 passed (22)` (atoms, opaque tints, rail). Green with `AgentPage.test.tsx`: `Tests  38 passed (38)`. No-plan/apply test covers idle, creating, pending, running, done, failed, regenerate, error.
  - Gate on committed HEAD: `AgentChatPanel.tsx: 288`, no waiver; `typecheck exit=0`; `check exit=0`; build `✓ built in 5.85s`; full suite `ℹ pass 36`, `Tests  1547 passed | 442 skipped (1989)`, `Tests  1470 passed (1470)`, `ℹ pass 156`, no failures. No browser verification.

- 2026-12-07 C14 plan review round 1 APPROVED (0 CRITICAL, 4 WARNING). Plan (class-only, no label/aria/handler/stream change):
  1. Bubbles (`ChatMessage.tsx`): user `bg-primary-600 rounded-br-sm shadow-sm`; assistant `bg-neutral-50` → `bg-white rounded-tl-sm shadow-sm`; thinking toggle focus ring.
  2. Error bubble: shadow-sm; Retry → `buttonSecondaryClass`.
  3. Attachment chip → `buttonSecondaryClass` with `max-w-full`, truncated filename + `title`.
  4. Composer (`ui.tsx`): input → `inputBaseClass inputOkClass` (md radius, white, brief focus halo); Send → `buttonPrimaryClass`.
  5. `ChatPage.tsx` sidebar: New chat → `w-full buttonSecondaryClass` (kept centered to avoid a justify-* conflict); delete icon `rounded-md`, `text-neutral-600`, `focus-visible:opacity-100` + ring.
  6. Tests first (red → green) in `ChatMessage.test.tsx` and `ChatRuntimeProvider.test.tsx`; commit; gate on HEAD.
  - Warnings applied: Send assertion is not a real red (already ink pill) — the input assertions carry red; attachment truncation; Retry grows to the atom's text-sm (accepted); thinking only renders for assistant messages in practice.

- 2026-12-07 C14 DONE e49af61d02c4f084f113130323c1b5cf7698e3ec. AC8 PASS.
  - Red: `Tests  3 failed | 10 passed (13)`. Green (chat + ChatPage + TicketIntakeChatPanel): `Tests  18 passed (18)`. `ChatRuntimeProvider.test.tsx` gained `afterEach(cleanup)` (second render duplicated the composer). Send/stream code untouched; existing send/retry tests unchanged and green.
  - Gate on committed HEAD: budget ok; `typecheck exit=0`; `check exit=0`; build `✓ built in 6.33s`; full suite `ℹ pass 36`, `Tests  1547 passed | 442 skipped (1989)`, `Tests  1473 passed (1473)`, `ℹ pass 156`, no failures. No browser verification.

- 2026-12-07 C15 plan review round 1 APPROVED (0 CRITICAL, 3 WARNING). Plan (one commit):
  1. Split: lines 30–272 of `ManageMembersSection.tsx` (state, refs, effects with their biome-ignore comments, load and the three handlers) move verbatim into sibling `useManageMembers.ts` (not exported from the index); the component keeps render only; remove only its waiver; `ManageMembersSection.test.tsx` unmodified passes before and after.
  2. Shell: SettingsPage h1 → `shared/PageHeader` (Settings icon, subtitle = workspace name); read-only notice `rounded-lg`; SettingsSection card `shadow-md`, title semibold, chevron neutral-600.
  3. Identity: labels semibold (Form Group); Save → `buttonPrimaryClass`; helper `text-neutral-600`; preview `rounded-lg`; logo img `rounded-md`.
  4. Invite: button → `buttonPrimaryClass`; error helper `text-sm`; select chevron neutral-600.
  5. Members: list and skeleton `rounded-lg`; load-error Retry → `buttonSecondaryClass`; username neutral-600; Make owner → `buttonSecondaryClass`; Remove keeps the destructive outline pill at atom size; PendingInvitesSection aligned.
  6. Tests first: new `features/settings/SettingsSkin.test.tsx` (role/name queries, class tokens), red → green; commit; gate on HEAD.
  - Warnings applied: effect order preserved by verbatim move; feature-module guard tests run in the gate; new test mocks WorkspaceContext, ToastContext and api.

- 2026-12-07 C15 DONE 5cf9403ce07e8df914ca57e3eb4e0585a086f58b. AC9 PASS.
  - Split first: `ManageMembersSection.tsx: 165`, `useManageMembers.ts: 282`; all 3 biome-ignore comments moved with their effects; settings suite unmodified `Tests  67 passed (67)` after the move. Waiver removed.
  - Skin red: `Tests  3 failed | 1 passed (4)` (Invite was already an ink pill, so its assertion was not red). Green settings + pages: `Tests  351 passed (351)`; invite and role-change tests in `ManageMembersSection.test.tsx` unchanged and green.
  - Gate on committed HEAD: all touched files ≤300; `typecheck exit=0`; `check exit=0`; build `✓ built in 6.92s`; full suite `ℹ pass 36`, `Tests  1547 passed | 442 skipped (1989)`, `Tests  1477 passed (1477)`, `ℹ pass 156`, no failures. No browser verification.

- 2026-12-07 C16 plan review round 1 APPROVED (0 CRITICAL, 1 WARNING). Plan:
  1. AC10 evidence: line counts + waiver grep for the eight listed files and the eight keep-list waivers.
  2. AC11 evidence: `git merge-base --is-ancestor 3f9a093 HEAD` and an empty `git diff --name-only 3f9a093..HEAD -- server/`.
  3. AC13: one guard test in `CardView.test.tsx` — open and done cards render no `progressbar` and no `N/M` count text; Done checkmark only on the done card. Characterization guard: passes immediately (no red), since cards have no checklist data.
  4. AC12: root suite on the committed HEAD via the gate.
  - Warning applied: each render is scoped with `within(container)` and a `cleanup()` between renders; the count regex is applied per element via `queryByText`.

- 2026-12-07 C16 DONE e703227d6ee5d736913817cd060e8c6838988034. AC10, AC11, AC12, AC13 PASS.
  - AC10: `WorkspaceSwitcher.tsx 266`, `TrackerPage.tsx 297`, `TrackerProjectPage.tsx 187`, `TrackerDetailPage.tsx 181`, `InboxPage.tsx 275`, `DashboardPage.tsx 5`, `AgentChatPanel.tsx 288`, `ManageMembersSection.tsx 165`; waiver grep 0 for each; keep-list waivers present once each.
  - AC11: `3f9a093` is an ancestor of HEAD; `git diff --name-only 3f9a093..HEAD -- server/` is empty (no endpoint, no schema).
  - AC13: guard `CardView.test.tsx` `Tests  15 passed (15)` (no red; characterization guard).
  - AC12 / gate on committed HEAD: `typecheck exit=0`; `check exit=0`; build `✓ built in 5.74s`; root suite `ℹ pass 36`, `Tests  1547 passed | 442 skipped (1989)`, `Tests  1478 passed (1478)`, `ℹ pass 156`, `ℹ fail 0`. Run with the local env workarounds `ANTHROPIC_THINKING_ENABLED=true` and `NODE_OPTIONS=--no-experimental-webstorage` (Node 26 webstorage; see local-dev notes).

- 2026-12-07 Closing gate on e703227d6ee5d736913817cd060e8c6838988034: the C16 gate is the full re-verification on the final HEAD (typecheck, `make check`, build, root suite, guards — every cited AC test file runs in that suite). Independent AC auditor (sonnet): AC1–AC13 PASS; all 16 commits since main carry `(refs #235)`, no closing keyword. Flags for the PR: no browser verification; AC5 empty-week interpretation; AC2 dot colors hashed from project id; seven keep-list waivers still say "split in #235" (AC10 keeps them by design, follow-up); no automated invite-submit test exists (pre-existing gap; the invite diff is class-only); inbox copy is Indonesian; C9 evidence correction.

- 2026-12-07 PR #242 review response (CodeRabbit, 14 inline + 1 trivial; Capy reported no inline issues). Each finding verified against current code and `main`; each fix red on the old code, green after. Commits: `9df1c5be` markdown `ol start` + single `pre` (agent and chat); `0b76141e` dashboard WIP delta uses the shown count + stale-trend reset on workspace switch; `ca2b2744` inbox tab keyboard contract (roving focus, Arrow/Home/End, tab↔panel) + focus re-homing when the focused row or open notification leaves the list; `0894dca8` sidebar bounded retry + 1s max wait; `03ec7885` tracker: remount list per workspace, deleted keys not revived, PATCH never steps a version back, detail writes supersede in-flight loads, save keeps text typed after it started. Skipped: "move class assertions to visual coverage" (no visual-test infra; class assertions are this repo's convention). Gate on 03ec7885f64c5bdd1bcd3216e62d1c8e07be6fe2: budget ok (`TrackerPage.tsx: 300`, `useTrackerListData.ts: 298`), typecheck, `make check`, build, root suite `Tests  1547 passed | 442 skipped`, `Tests  1494 passed (1494)`, guards 36 + 156, no failures. Not pushed yet.

## Amendments

- None.
