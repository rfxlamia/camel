# Hotfix Loop — #274: feat: team workload section on Dashboard

- Issue: https://github.com/rfxlamia/camel/issues/274
- Branch: feat/dashboard-workload
- Baseline SHA: fbc2f831
- Education: implement-by-agent (no `## Pocket Education` heading in CLAUDE.md; guard skipped)
- Sync: off
- Pacing: batch through chunk C6 (authorized 2026-12-12, user: "lanjutkan tanpa berhenti")
- Verification policy: focused tests + fast gates per chunk; full `npm run test` at the closing gate (user feedback 2026-12-11, memory hotfix-loop-focused-tests)
- Pitch: docs/pocket/spec/2026-12-12-team-workload/pitch-exploration.md

Definitions: open = `statusGroupExpression() NOT IN (2, 3)` (My Work `scope=active`);
in progress = group 1; scope = active workspace.

## Acceptance Criteria (frozen 2026-12-12)

| AC | Statement | Status | Evidence |
|----|-----------|--------|----------|
| AC1 | Given a workspace with assigned Board + Tracker items, when `GET /api/workspaces/:id/workload`, then each member gets `open`, `inProgress` and a per-project breakdown (`project_id` null → "Board" bucket); done/canceled/deleted items are excluded; a multi-assignee item counts once per assignee | PASS | `RUN_INTEGRATION=1 npm run test --workspace=server -- src/modules/workload/workload.integration.test.ts` → 1 passed @ a44d6baa |
| AC2 | Non-member → 403/404; invalid `:id` → 400 `{ error, fieldErrors }` via shared zod validators | PASS | `npm run test --workspace=server -- src/modules/workload/workload-router.test.ts` → 3 passed (400 body with fieldErrors, 404 non-member) @ a44d6baa |
| AC3 | Dashboard has a **Workload** section: one row per member (avatar, name, bar stacked by project with project colors, label `N open · M in progress`), sorted by open count descending | FAILING | — |
| AC4 | A member whose in-progress count is above the workspace in-progress limit shows a neutral "rebalance?" indicator (not a red alarm) | FAILING | — |
| AC5 | Clicking a row shows that member's open items (key, title, project, status, priority, due date); each item can be opened | FAILING | — |
| AC6 | A solo workspace, or one with no open assigned items, shows a calm empty state | FAILING | — |
| AC7 | Section header shows the number of open items with no assignee (`N unassigned`) | FAILING | — |
| AC8 | `features/workload` + `modules/workload` registered in `scripts/feature-modules/map.mjs`; `make check` passes; `DashboardView.tsx` ≤300 lines | FAILING | — |
| AC9 | Workspace setting "In-progress limit per person": default 3, integer ≥1, stored per workspace, viewable and editable in Settings with the same permission as other workspace settings; invalid value → 400 | FAILING | — |

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | Server `modules/workload`: count query + `GET /api/workspaces/:id/workload` + zod validation + map entry | AC1, AC2 | AC8 | DONE | a44d6baa |
| C2 | Client `features/workload`: section rows + stacked bar + label + sort, mounted in Dashboard | AC3 | AC8 | IN_PROGRESS | — |
| C3 | Workspace setting in-progress limit: schema column + API + Settings UI | AC9 | AC4 | TODO | — |
| C4 | "rebalance?" indicator using the limit | AC4 | — | TODO | — |
| C5 | Per-member drill-down list (server + client) | AC5 | — | TODO | — |
| C6 | Empty state + unassigned count + final `make check` gate | AC6, AC7, AC8 | — | TODO | — |

## Coverage

| AC | Advanced by | Completed by |
|----|-------------|--------------|
| AC1 | — | C1 |
| AC2 | — | C1 |
| AC3 | — | C2 |
| AC4 | C3 | C4 |
| AC5 | — | C5 |
| AC6 | — | C6 |
| AC7 | — | C6 |
| AC8 | C1, C2 | C6 |
| AC9 | — | C3 |

## Log

- 2026-12-12 Setup. Issue #274 created (user approved). ACs frozen after user confirmed
  ("Freeze apa adanya"); AC4 limit = workspace setting per user choice ("Setting workspace"),
  captured as AC9 before freeze. Branch feat/dashboard-workload from fbc2f831.

## Amendments

(none)
- 2026-12-12 C1 plan reviewed (APPROVED round 1, 0 CRITICAL, 6 WARNING applied). Plan verbatim:
  1. Test first (TDD). `server/src/modules/workload/workload.integration.test.ts` (scratch schema, `RUN_INTEGRATION`): 3 members; Board + Tracker items; 1 multi-assignee item; done, canceled, deleted items, and an item in a soft-deleted project; 1 member with no items. Assert `open`/`inProgress` per member, project buckets (`projectId: null` = Board), member with 0 items still present. Then `workload-router.test.ts` (supertest + mocks like `validators/workspace-id.strict.test.ts`): `:id = "abc"` → 400 `{error, fieldErrors}`, non-member (`lookupMembership` → null) → 404.
  2. Query. `workload-query.ts` → `getWorkspaceWorkload(executor, workspaceId)`. Query A: all `workspace_members` + `users.display_name`. Query B: `selectWorkItemRows` + `card_assignees` + `workspace_members` (assignee must still be a member) + left join `tracker_projects` (`deleted_at IS NULL`). Filter: `workspace_id`, `deleted_at IS NULL`, `key_number IS NOT NULL`, `statusGroupExpression() NOT IN (2,3)`. Group by (user, project): `count(distinct c.id)` and count of group = 1. Assemble in TS into `{ members: [{ userId, displayName, open, inProgress, projects: [{ projectId|null, name|null, open, inProgress }] }] }`, sorted by open desc then name.
  3. Reuse open definition: `export { statusGroupExpression } from "./my-work-query.js"` in `modules/my-work/index.ts`.
  4. Route + wiring: `workloadRouter.get("/workload", requireWorkspaceMember, …)`; `index.ts` exports it; mount `api.use("/workspaces/:workspaceId", workloadRouter)`.
  5. Feature map: `"workload"` in `FEATURES` (`map.mjs`) and the expected list in `git-diff.test.mjs`. Verify with both new tests, server suite, `test:guards`, `test:feature-modules`, `make check`, typecheck.
  Warnings applied: (W1) bucket key = joined `tp.id`; project delete already nulls `cards.project_id` (`tracker-project-delete.ts:83`), so a soft-deleted project falls into the null bucket; null bucket = items with no live project (Board cards and unprojected Tracker items); the client labels it in C2. (W2) test asserts `open === sum(projects.open)`. (W3) test: assignee who left the workspace is not listed. (W4) run `test:feature-modules` early. (W5) router happy path mocks `getWorkspaceWorkload`. (W6) `Router({ mergeParams: true })`; tie-break sort by `userId`; assembly in a separate pure function.
- 2026-12-12 C1 deviation (review W-note on AC2): `requireWorkspaceMember` sends `{ error }` without `fieldErrors` for a bad path id. The router now parses `req.params` with `z.object({ workspaceId: workspaceIdParam })` and `fieldErrors: true` before the membership check, so the 400 matches AC2 literally. It still uses the shared `parseWith`/`sendValidationError`.
- 2026-12-12 C1 DONE a44d6baa. Verify:
  - `npm run test --workspace=server -- src/modules/workload/workload-router.test.ts` → Test Files 1 passed, Tests 3 passed.
  - `RUN_INTEGRATION=1 npm run test --workspace=server -- src/modules/workload/workload.integration.test.ts` → Test Files 1 passed, Tests 1 passed.
  - `RUN_INTEGRATION=1 … src/modules/workload src/modules/my-work/my-work-count.integration.test.ts src/validators/workspace-id.strict.test.ts` → Test Files 4 passed, Tests 67 passed.
  - typecheck exit 0; `test:guards` exit 0; `test:feature-modules` pass 156 fail 0; lint exit 0; `make check` (staged) exit 0, "Feature module check passed."; build exit 0.
  - The pitch doc was committed with C1.
- 2026-12-12 Batch run authorized through C6 (user: "lanjutkan tanpa berhenti").
- 2026-12-12 C2 plan reviewed (APPROVED round 1, 0 CRITICAL). Plan verbatim:
  1. Tests first: `client/src/features/workload/WorkloadSection.test.tsx`. Mock `workloadApi.get`. Assert: heading "Workload"; one row per member in API order (server owns the sort, covered by the C1 integration test); label `4 open · 2 in progress`; one segment per project bucket with an accessible label; null bucket labelled "Board"; loading text; on error a calm `role="alert"` message.
  2. `workloadApi.ts`: `get(workspaceId)` via `createApiRequest()` → `/workspaces/${id}/workload`. Client types mirror the server response in `workloadTypes.ts`.
  3. `WorkloadSection.tsx` + `WorkloadRow.tsx`: fetch on `workspaceId` change with the ignore-flag effect pattern from `DashboardView.tsx`. Row = `UserAvatar` (32), name, track with segments sized `bucket.open / maxOpen`, color from `getTrackerPalette(projectId).dot`, label in `text-neutral-700`. Heading and card copy Dashboard styles.
  4. Mount: `features/workload/index.ts` exports `WorkloadSection`; `DashboardView.tsx` renders it between trends and activity when `workspaceId !== null`; `DashboardView.test.tsx` mocks `../workload`.
  5. Verify: client tests (workload + DashboardView), typecheck, lint, `make check` staged, `test:feature-modules`, build.
  Warnings applied: per-row text legend naming each project (dot `-500` on white) plus `title`/`aria-label` per segment and a white gap between segments (WCAG 1.4.1); white track with `border-neutral-200` (brief dot rule); "Board" label in one constant (it also covers Tracker items with no project, per frozen AC1 wording); 4px min segment width; `open` already includes in-progress (groups 0+1); tests for all-zero team (no NaN widths), long-name truncation, and a stale in-flight response after a workspace switch.
