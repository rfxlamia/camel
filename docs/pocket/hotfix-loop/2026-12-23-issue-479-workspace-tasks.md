# Hotfix Loop — #479: Find workspace Tasks across three views

- Issue: https://github.com/rfxlamia/camel/issues/479 (Part of #469, #238)
- ADR: [Project planning in Camel](../adr/2026-12-project-planning.md), row "Workspace → Tasks" of "Create a project and find work"
- Branch: feat/479-tasks-navigation
- Baseline SHA: f6ffb33c
- Education: implement-by-agent (AGENTS.md has no `## Pocket Education` section; guard skipped)
- Sync: off (AGENTS.md default)
- Pacing: batch (AGENTS.md standing authorization)

## Acceptance Criteria (frozen 2026-12-23)

| AC | Statement | Status | Evidence |
|----|-----------|--------|----------|
| AC1 | (issue 1, "Resolve ambiguous Board naming in navItems.ts, page header and search") The workspace entry that opens `/board` is called Tasks in the sidebar (main nav expanded, collapsed and mobile, plus the Starred section's own words for it), in the page header (title and star button) and in the search results. No page is called Board there. "Board" stays as the name of the kanban view tab and in the header's "Board progress" (group name "Board statistics"), which counts only cards placed in columns. | PASS | `navItems`, `myWorkNavigation`, `AppLayout`, `GlobalSearch`, `Starred`, `BoardPage.viewMode` tests: red before, 95 passed @ 11f7783c |
| AC2 | (issue 1) Typing "tasks" in search offers the Tasks page. Typing its old name "board" still offers it. | PASS | `GlobalSearch.test.tsx` 12 passed @ 11f7783c |
| AC3 | (issue 1, "Reuse #283's Board filter and verify project filtering in List and Timeline too") With one project picked in the existing filter, Board, List and Timeline each show the tasks of that project that the view holds and hide every other one, and the filter stays on while switching between the three. Board and Timeline hold cards placed in a column. List also holds items without a column. | PASS | Component test green and proven by three mutations @ bb50bf20; CI `ui-screenshots` job on PR #489 at f9236492: "a project filter holds across Board, List and Timeline (#479)" passed |
| AC4 | (issue 2, "Exercise Board switching") Under Tasks, the Board, List and Timeline tabs switch the view, the header keeps saying Tasks, and the chosen view is kept after leaving the page and coming back. | PASS | CI `ui-screenshots` job on PR #489 at f9236492: the same test and "Board view tabs keep the chosen List or Board view across navigation (#433)" passed |
| AC5 | (issue 2, "legacy /board and /board/card/:id routes") A fresh page load of `/board` opens Tasks. A fresh page load of `/board/card/:id` for a card placed in a column opens Tasks with that card's panel, and closing the panel lands on `/board`. | PASS | CI `ui-screenshots` job on PR #489 at f9236492: "an old card link opens Tasks with the card, and closing it lands on Tasks (#479)" passed, and the #425 test loads `/board` fresh |
| AC6 | (owner's rule "at least one e2e") A browser test in `scripts/e2e/` covers AC1's sidebar and header names, AC3, AC4 and AC5. It reuses the existing sign-in and the two existing page loads in `board-filters.e2e.mjs` (the setup load now opens a card link, the #425 test keeps loading `/board`), so the CI auth budget does not grow. | PASS | CI `ui-screenshots` job on PR #489 at f9236492: main e2e run 56 passed, 0 failed, no rate-limit error |

Assumed defaults:

- `assumed` The URLs stay `/board` and `/board/card/:id`. A new `/tasks` URL would need redirects for emails, stars, MCP and server links and no criterion asks for it.
- `assumed` The old name keeps working as a search term, because people have learned it.
- `assumed` The header's "Board progress" stays: it counts only cards placed on the Board, not all Tasks.

Out of scope, reported to the owner:

- Links elsewhere that say "Go to board", "Back to board" or "Open in Board" (Dashboard, Activity, Focus, My Work, notifications). The issue names three places only.
- Items without a column are missing from the workspace Board and Timeline today: both read Board columns, only List reads all work items. That is a gap in #469's "across all accessible work", not in #479's criteria, which ask for filtering and switching. #480 covers the Unplaced group for the project Board only, so the owner decides where the workspace part goes. #469 stays open.
- Project views (#480) and the sprint filter (#409).

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | Rename the entry in navigation, header and search, keep "board" as a search term, update the scripts that look the entry up by name | AC1, AC2 | AC4 | DONE | 11f7783c |
| C2 | Prove project filtering in three views, view switching and the old links, in component tests and one e2e that reuses the `board-filters` sign-in and page load | AC3, AC4, AC5, AC6 | — | DONE | bb50bf20 |

## Log

- 2026-12-23 AC review round 1: RETURNED (1 CRITICAL: AC3 read as if Board and Timeline show items without a column). AC3 now says what each view holds, the gap goes to the owner. Warnings applied: AC1 names the Starred section and the header exception, AC5 says placed card, AC6 names the reused page loads. The reviewers run on Opus because this harness offers no Sonnet.
- 2026-12-23 C1 plan review round 1: BLOCKED (2 CRITICAL, both in the tests: "board" also matches Dashboard in search, and AppLayout's mocked StarButton cannot show the default name). Plan revised.
- 2026-12-23 C2 plan review round 1: APPROVED (0 CRITICAL, 5 warnings on locators, waiting order, cleanup and mutation proof, all applied).
- 2026-12-23 AC review round 2: APPROVED. advisor approval: naming, filtering, switching and old links trace to #479, and leaving items without a column to the owner is an honest reading as long as #469 stays open. The two wording notes were applied before the freeze.
- 2026-12-23 C1 plan review round 2: APPROVED (0 CRITICAL). Plan verbatim:

Goal: the workspace entry at `/board` is called Tasks in the sidebar, page header and search; "Board" is left as the kanban tab (#479 AC1, AC2).

1. Tests first (expected red in each): `navItems.test.ts` — the `/board` item is labelled "Tasks", no item is labelled "Board"; `myWorkNavigation.test.tsx` — main nav link "Tasks" with collapsed `aria-label`, and the agent-mode negatives look for "Tasks"; `GlobalSearch.test.tsx` — "tasks" offers exactly one page option `/^Tasks/`; "board" offers `/^Tasks/` with href `/board` as the first, active option (Dashboard also matches, as today), no option `/^Board/`, and choosing it navigates to `/board`; `AppLayout.test.tsx` — the mocked NAV_ITEMS takes its `/board` entry from the real `sidebar/navItems`, h1 on `/board`, `/board/`, `/board/card/42` is "Tasks", the star is "Star Tasks", and the negatives (`/boardwalk`, star off other pages) use the new names; `Starred.test.tsx` — "Star Tasks"/"Unstar Tasks" without passing a label, and the new hint; `BoardPage.viewMode.test.tsx` — tablist "Tasks view".
2. `client/src/layout/sidebar/navItems.ts`: label "Tasks" on the `/board` item plus an optional `NavItem.searchTerms?: string`, set to "board" on that item only (icon, tint, route, order unchanged). `GlobalSearch.tsx`: a page matches when its label or its `searchTerms` includes the typed term.
3. `AppHeader.tsx` passes `label={activeItem.label}` to the star (and its "resolve to Board" comment is corrected). `StarButton` (`StarredSidebar.tsx`) names kind "board" "Tasks" when no label is given, for the Starred list. Hint copy: "Star Tasks, a project, or a task to pin it here." `ViewSwitcher.tsx` tablist `aria-label` "Tasks view". "Board progress"/"Board statistics" stay.
4. Scripts that find the nav link by name use "Tasks": `scripts/ui-screenshots.mjs:123`, `scripts/e2e/board-filters.e2e.mjs:495,693`; tab lookups named "Board" stay. `ui-screenshots.mjs` PAGES title for `/board` becomes "Tasks: Board". README Pages table row becomes "Tasks" `/board`, describing the three views.
5. Verify: `make test-focused` for each touched test file, `node --check` on both scripts, `make check`, client typecheck. The e2e runs in CI only.
Not in this chunk: route or `boardViewMode` changes, link copy elsewhere ("Go to board"), project pages.

- 2026-12-23 C2 plan (reviewed APPROVED round 1, warnings applied) verbatim:

Goal: prove #479 AC3-AC6 (project filter in Board, List and Timeline; view switching; old `/board` and `/board/card/:id` links). Main already filters all three views from one state in `BoardPageSurface`, so this chunk is expected to be tests only. If a test shows a real defect, the fix is a new chunk.

1. `client/src/features/board/BoardPageSurface.filters.test.tsx`: one test. Two projects in the mocked catalog, dated cards 1 (project A) and 3 (project B), card 2 without a project. Pick A in Filters while in Board, then rerender as List, Timeline and Board; A's card shows, the others do not, trigger says "Filters, 1 active". The List mock also has one item without a column in A (shown) and one in B (hidden). Prove it can fail with three temporary mutations: drop the `projectId` line in `cardMatchesBoardFilters`; pass unfiltered `columns` to Timeline; drop `filter={cardFilter}` from `WorkspaceBoardList`.
2. `scripts/e2e/board-filters.e2e.mjs` `before`: create a project through `POST /tracker/projects` before the labelled card and give that card its `projectId`; in `after`, delete the project after the cards, only when it was created. Replace the existing `page.goto("/board")` with `/board/card/<labelled card id>`, so no page load is added.
3. New first test "an old card link opens Tasks with the card, and closing it lands on Tasks (#479)": h1 "Tasks" (level 1, exact), dialog "Card details: <title>", main nav link "Tasks", no link "Board"; close the panel (also in `finally` when still open) → path `/board`, both cards shown.
4. New test "a project filter holds across Board, List and Timeline (#479)" after the #433 test: both cards shown, pick the project (chip scoped to Filter cards → Project), then per view: click the tab, wait for it to be selected, labelled card shown, then due card gone, h1 still "Tasks"; `finally` returns to Board and removes the badge (scoped to Active filters); due card returns. The #433 test keeps covering "view is kept after leaving" and gains Timeline. The #425 test, which already loads `/board` fresh, asserts h1 "Tasks".
5. Verify locally: the vitest file, `node --check`, `make check`. No browser here, so the e2e result comes from the `ui-screenshots` job on the PR (not part of ci-ok, so its e2e step is read itself); AC4-AC6 stay FAILING until it is green.

- 2026-12-23 C1 DONE 11f7783c. Expected red first: 16 failures across the six test files, all on the old name. After the change all pass, plus `ViewSwitcher.test.tsx`, client typecheck and `make check`.
- 2026-12-23 C2 DONE bb50bf20. No product change was needed: the filter already covered all three views. `BoardPageSurface.filters.test.tsx` 17 passed. The new test goes red with the `projectId` check removed, with Timeline given unfiltered columns, and with List given no filter. `node --check` and `make check` pass. The e2e runs in CI only.
- 2026-12-23 `make test-gate` on bb50bf20 (Node 26): guards 182 passed (1 skipped), server 1910 passed (91 skipped, env-gated), client 2911 passed, feature modules 192 passed, 0 failed.
- 2026-12-23 Independent audit on 0b0b1d44 (code as of bb50bf20): AUDIT PASS. AC1 and AC2 MET. AC3 to AC6 MET, PENDING CI: the e2e was judged by reading and must pass in the `ui-screenshots` job.
- 2026-12-23 Bug hunt on the same HEAD: nothing Critical, High or Medium comes from this branch. Findings, reproduced with probe tests:
  - Medium, predates: the project filter does not notice a project renamed or deleted elsewhere until the page is opened again. The badge keeps the old name, and after a delete every card is hidden. `TaskMetadataCatalogProvider.tsx:178-190` loads the catalogs only on mount or workspace change. Not fixed here, reported to the owner. No existing issue found.
  - Low, dismissed: typing "task" lists the Tasks page above a task with that word. Search has always put pages first, as with "board" before.
  - Low, predates, dismissed: a filter comes back after switching to another workspace and back. The state is kept per workspace on purpose.
  - Low, dismissed: a starred workspace board is listed under the workspace name, beside a button named "Unstar Tasks". The row title comes from the server and is unchanged.
- 2026-12-23 PR #489 opened. All checks green on f9236492, including the e2e step of `ui-screenshots`, so AC3 to AC6 are PASS.

## Amendments

None.
