# Hotfix Loop — #405: Surface aging and overdue work alongside existing flow metrics

- Issue: https://github.com/rfxlamia/camel/issues/405
- Branch: feat/405-aging-overdue
- Baseline SHA: 80c378f2
- Worktree: `.worktree/405-aging-overdue` (API 3031, client http://localhost:5203)
- Education: implement-by-agent (no `## Pocket Education` heading; hotfix guard skipped)
- Sync: off
- advisor approval: APPROVED on round 2 by an independent reviewer (no advisor tool in this session). Testable, faithful to the issue and the 7-day decision, no product decision open.
- Pacing: batch through the last chunk (authorized 2026-12-24 by the workspace loop rule)

## Acceptance Criteria (frozen 2026-12-24)

| AC | Statement | Status | Evidence |
|----|-----------|--------|----------|
| AC1 | Given a workspace member on the Dashboard, when the data loads, then an "Aging" count and an "Overdue" count for that workspace are shown, 0 included. If only this request fails, an error with a retry replaces these two counts and the rest of the Dashboard still renders. A non-member gets the same 404 as the other metrics routes. (issue AC 1) | PASS | bf0ff44f. AttentionSection 9 passed (both counts, zeros, error and Retry); DashboardView 12 passed (section renders when trends fail); router 10 passed (400, non-member 404). |
| AC2 | An item is aging when it is a live card on the workspace board (agent-board cards excluded) with `started_at` set, `done_at` empty, a status that is neither completed nor canceled, and more than 7 x 24 hours elapsed since `started_at`. Exactly 7 x 24 hours is not aging. Column-less Tracker items are not aging. The existing WIP value is not changed to match. (issue AC 1; threshold from the user, 2026-12-24: "Tetap 7 hari (Recommended)") | PASS | bf0ff44f. Attention integration 3 passed on the throwaway database: 7 days plus 1 ms listed, exactly 7 days not; done, canceled, deleted, agent-board and Tracker items left out. |
| AC3 | An item is overdue when it is a live, keyed Board or Tracker item that is not completed and not canceled, and its due date (Board `due_date`, Tracker `end_date`) is before today in the workspace timezone (UTC when unset). Due today is not overdue. Agent-board cards are excluded. This uses the My Work date and status rule, applied to every item in the workspace regardless of assignee. (issue AC 1, 4) | PASS | afdcc401. `workload-attention.integration.test.ts` on a throwaway database → 2 passed (date columns, statuses, agent board, deleted, unkeyed, UTC fallback, Jakarta and UTC disagreeing at one instant). |
| AC4 | Given a count above 0, when the user activates it by mouse or keyboard, then the Dashboard lists exactly the items behind it, so the number of rows equals the count, and each row links to that item. A count of 0 offers nothing to open. (issue AC 2) | PASS | bf0ff44f. AttentionSection 9 passed (each count opens its own rows, links per source). Browser: Tab and Enter opened Aging 2 with rows to `/board/card/688` and `/board/card/691`. |
| AC5 | Throughput, lead time, cycle time and WIP keep their current values, API responses and Dashboard tiles. (issue AC 3) | PASS | bf0ff44f. No diff in `core/metrics.ts` or `board/metrics.ts`. core/metrics 17, board/metrics 21, column-less-scope integration 3 and DashboardView tile tests passed unchanged. |
| AC6 | Fixed-date tests compare each count with its item list and cover: completed and canceled items (including a board card whose status is completed or canceled while `done_at` is empty), agent-board cards, soft-deleted items, missing `started_at`, missing due date, both sides of the 7-day limit, and one instant at which two workspace timezones disagree on whether the same due date is overdue. (issue AC 4, Verification) | PASS | bf0ff44f. Attention integration 3 passed, 0 skipped, with a fixed `now`; every listed case is a fixture row. AttentionSection asserts count equals rows. |

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | Overdue count and item list end to end: endpoint, Dashboard count, list, loading/error/retry, tests | AC3 | AC1, AC4, AC5, AC6 | DONE | afdcc401 |
| C2 | Aging count and item list on the same endpoint and component, with tests | AC1, AC2, AC4, AC5, AC6 | — | DONE | bf0ff44f |

## Log

- 2026-12-24 Setup at `80c378f2`. No schema change planned; the dev stack uses the shared database. Integration tests run only against an isolated database.
- 2026-12-24 AC review return 1 (independent reviewer): AC2 left "done" and agent-board cards ambiguous, AC6 missed those cases, and the chunks were split by layer. All adopted.
- 2026-12-24 AC review round 2 APPROVED (fresh reviewer). Its optional AC3 wording (agent-board exclusion, workspace-wide) was applied before the freeze. Noted: `started_at` is never cleared, so a card moved back to Backlog still ages, as it does in WIP.
- 2026-12-24 C1 plan reviewed (APPROVED round 1, 0 critical, 4 warnings adopted). Plan as amended by the review:
  - Server query: in `workload-items.ts`, extract the select list and row mapper of `listMemberOpenItems` and reuse them in `listOverdueItems(executor, workspaceId, now = new Date())`, built on `openRows`, joined to `workspaces`, the live project and `workspace_settings`. Keep rows whose due date (Tracker `end_date`, Board `due_date`) is before `(now::timestamptz AT TIME ZONE COALESCE(timezone,'UTC'))::date`. Order: due date, then key.
  - Route: `GET /workspaces/:workspaceId/workload/attention`, same validation and membership check, returns `{ overdue: WorkloadItem[] }`. The count is the list length. `/metrics` stays untouched.
  - Client: `features/workload/AttentionSection.tsx`, exported from the feature index and rendered by `DashboardView` after the KPI tiles, with `refreshTick` passed as a prop. Count above 0 is a disclosure button over `WorkloadItemRow`; 0 is plain text. A failed load or refetch replaces the counts with an error and Retry. A refetch to 0 collapses the list and keeps focus in the section. Creative brief tokens and copy.
  - Tests first, with a recorded red run: integration cases for every AC3 rule plus swapped date columns, other workspace, unkeyed, no settings row and deleted project; router 200/400/404; component; `DashboardView`.
  - Verify: focused tests, integration on a throwaway database, `make check`, `make typecheck`, browser.
  - Accepted limitation: `tracker.*` events do not bump `refreshTick`, so a teammate's Tracker edit shows after the next board refresh or visit, as in the Workload section.
- 2026-12-24 C1 red run: `listOverdueItems is not a function` (2 failed), route 404 (2 failed), missing `AttentionSection` import, no attention section on the Dashboard (1 failed).
- 2026-12-24 C1 DONE afdcc401. Attention integration 2 passed, workload integration 2 passed, router 10 passed, AttentionSection 7 passed, WorkloadMemberItems and WorkloadSection 17 passed, DashboardView 12 passed. `make check` and `make typecheck` exit 0; the module guard passes on the commit. Browser on :5203 with made-up data: count 2, two matching rows linking to `/board/card/<id>`, an item due today not listed, and 0 shown as plain text before the data was added.
- 2026-12-24 C2 plan reviewed (APPROVED round 1, 0 critical, 2 warnings adopted). Plan as amended by the review:
  - Server query: `listAgingItems(executor, workspaceId, now = new Date())`: `openRows` plus `column_id` and `started_at` not null, `done_at` null, `started_at` earlier than `now` minus 7 x 24 h. Order: `started_at`, then key. Joins and select shared with `listOverdueItems` through one private helper.
  - Route: `/workload/attention` returns `{ aging, overdue }` from one `now`. `/metrics` and `core/metrics.ts` untouched.
  - Client: one `AttentionRow` per count (Aging, then Overdue). The open state lives in a child rendered only when the count is above 0, so it resets at 0; each row has its own panel id. Section-level focus restore stays.
  - Tests first, with a red run: both sides of the 7-day limit, tie order, no `started_at`, `done_at` set, completed and canceled status without `done_at`, agent board, deleted, Tracker item, other workspace, a card both aging and overdue; the router shares one `now`; component rows open independently and keep focus when one drops to 0.
  - Verify: integration files run with `RUN_INTEGRATION=1` on the throwaway database with passed counts recorded; existing metrics tests unchanged; `make check`, `make typecheck`, browser with keyboard and at 375 px.
- 2026-12-24 C2 red run: `listAgingItems is not a function` (1 failed), router body without `aging` (1 failed), component (5 failed).
- 2026-12-24 C2 DONE bf0ff44f. Integration on the throwaway database: attention 3, workload 2, column-less-scope 3 passed, 0 skipped. Router 10, core/metrics 17, board/metrics 21, AttentionSection 9, WorkloadMemberItems 4, WorkloadSection 13, DashboardView 12 passed. `make check` and `make typecheck` exit 0. For the browser check, two made-up `PR demo` cards had `started_at` set back 9 days by SQL.
- 2026-12-24 Close-out step 1 on bf0ff44f (HEAD afd00512, ledger only): `make test-gate` exit 0, server 1914 passed and 91 skipped, client 2960 passed. `make lint` and `make build` exit 0. Every criterion re-verified: attention integration 3, workload 2, column-less-scope 3 (throwaway database, none skipped), router 10, core/metrics 17, board/metrics 21, AttentionSection 9, DashboardView 12 passed.
- 2026-12-24 Step 2: independent AC auditor returned MET for AC1 to AC6 and found no closing keyword. AUDIT: PASS.
- 2026-12-24 Step 3 and 4: independent bug hunt found no defect introduced by the branch. One Medium finding predates it (`WorkloadItemRow` from #274 cuts long titles on narrow screens; measured 75 px shown of 180 px) and is filed as #503. Noted, not filed: both lists are uncapped and refetch on each board refresh, as planned.

## Amendments

None.
