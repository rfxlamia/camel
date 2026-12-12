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
| AC3 | Dashboard has a **Workload** section: one row per member (avatar, name, bar stacked by project with project colors, label `N open · M in progress`), sorted by open count descending | PASS | `npm run test --workspace=client -- src/features/workload src/features/board/DashboardView.test.tsx` → 14 passed @ 312eec66 (order from server sort, C1 integration test) |
| AC4 | A member whose in-progress count is above the workspace in-progress limit shows a neutral "rebalance?" indicator (not a red alarm) | PASS | `npm run test --workspace=client -- src/features/workload src/features/board/DashboardView.test.tsx` → 16 passed @ 4b5487ef (above-limit pill, equal-to-limit none, unloaded limit none, neutral tokens) |
| AC5 | Clicking a row shows that member's open items (key, title, project, status, priority, due date); each item can be opened | PASS | server: `RUN_INTEGRATION=1 npm run test --workspace=server -- src/modules/workload` → 9 passed @ 6002e70a; client: `npm run test --workspace=client -- src/features/workload src/features/board/DashboardView.test.tsx src/features/my-work` → 278 passed @ 22b27928 |
| AC6 | A solo workspace, or one with no open assigned items, shows a calm empty state | PASS | `npm run test --workspace=client -- src/features/workload src/features/board/DashboardView.test.tsx` → 26 passed @ f257e8c1 (solo per role, solo with open items, idle team) |
| AC7 | Section header shows the number of open items with no assignee (`N unassigned`) | PASS | server `RUN_INTEGRATION=1 npm run test --workspace=server -- src/modules/workload` → 9 passed (unassigned 2, ex-member-only counted, member+ex-member not, other ws 0); client header test → 26 passed @ f257e8c1 |
| AC8 | `features/workload` + `modules/workload` registered in `scripts/feature-modules/map.mjs`; `make check` passes; `DashboardView.tsx` ≤300 lines | PASS | `make check` (staged) exit 0 "Feature module check passed."; `map.mjs:18` "workload"; `wc -l` DashboardView.tsx = 256 @ f257e8c1 |
| AC9 | (amended A1) Workspace setting "In-progress limit per person": default 3, integer from 1 to 999, stored per workspace, viewable and editable in Settings with the same permission as other workspace settings; invalid value → 400 | PASS | server: `RUN_INTEGRATION=1 npm run test --workspace=server -- src/modules/settings` → 76 passed @ 8589ef4f; client: `npm run test --workspace=client -- src/layout/AppLayout.test.tsx src/features/settings` → 146 passed @ ad3716e0. Note: an upper bound of 999 was added (not in the AC text), surfaced to the user |

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | Server `modules/workload`: count query + `GET /api/workspaces/:id/workload` + zod validation + map entry | AC1, AC2 | AC8 | DONE | a44d6baa |
| C2 | Client `features/workload`: section rows + stacked bar + label + sort, mounted in Dashboard | AC3 | AC8 | DONE | 312eec66 |
| C3 | Workspace setting in-progress limit: schema column + API + Settings UI | AC9 | AC4 | SPLIT | — |
| C3a | Server: `workload_in_progress_limit` settings key, default 3, validation, GET/PATCH | — | AC9, AC4 | DONE | 8589ef4f |
| C3b | Client: Settings UI to view/edit the limit (owner/admin), `SettingsMap` field | AC9 | AC4 | DONE | ad3716e0 |
| C4 | "rebalance?" indicator using the limit | AC4 | — | DONE | 4b5487ef |
| C5 | Per-member drill-down list (server + client) | AC5 | — | SPLIT | — |
| C5a | Server: `GET /workspaces/:id/workload/members/:userId/items` (open items of one member) | — | AC5 | DONE | 6002e70a |
| C5b | Client: click a row → that member's open items, each linking to the item | AC5 | — | DONE | 22b27928 |
| C6 | Empty state + unassigned count + final `make check` gate | AC6, AC7, AC8 | — | DONE | f257e8c1 |

## Coverage

| AC | Advanced by | Completed by |
|----|-------------|--------------|
| AC1 | — | C1 |
| AC2 | — | C1 |
| AC3 | — | C2 |
| AC4 | C3a, C3b | C4 |
| AC5 | C5a | C5b |
| AC6 | — | C6 |
| AC7 | — | C6 |
| AC8 | C1, C2 | C6 |
| AC9 | C3a | C3b |

## Log

- 2026-12-12 Setup. Issue #274 created (user approved). ACs frozen after user confirmed
  ("Freeze apa adanya"); AC4 limit = workspace setting per user choice ("Setting workspace"),
  captured as AC9 before freeze. Branch feat/dashboard-workload from fbc2f831.

## Amendments

- A1 2026-12-12 AC9 amended. Original: "default 3, integer ≥1" → new: "default 3, integer from 1 to 999". User chose: "Amend AC9 to 1–999 (Recommended)". Existing evidence on f257e8c1 already meets the new text (999 accepted, 1000 rejected), so AC9 stays PASS.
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
- 2026-12-12 C2 DONE 312eec66. Verify:
  - `NODE_OPTIONS=--no-webstorage npm run test --workspace=client -- src/features/workload src/features/board/DashboardView.test.tsx` → Test Files 2 passed, Tests 14 passed.
  - typecheck 0; lint 0; `make check` (staged) 0, "Feature module check passed."; `test:feature-modules` pass 156 fail 0; build 0. `DashboardView.tsx` 256 lines.
  - Notes: repo has no jest-dom, so tests use plain assertions; the error-state test uses `mockRejectedValueOnce` (a persistent rejecting implementation surfaced as an unhandled rejection under Vitest 4).
- 2026-12-12 C3 SPLIT → C3a (server), C3b (client). One plan would span ~10 files across server and client, over hotfix size. The existing key-value `settings` store (keys `board_name`, `logo_path`) replaces the planned schema column, so no migration is needed.
- 2026-12-12 C3a plan reviewed (APPROVED round 1, 0 CRITICAL). Plan verbatim:
  1. Tests first. `settings.test.ts`: `DEFAULT_SETTINGS.workloadInProgressLimit === 3`; `generateDefaultSettings([])` returns `{ boardName, logoPath, workloadInProgressLimit: 3, version: 0 }`; stored "5" → 5; corrupt stored value falls back to 3; `validateSettingKey("workload_in_progress_limit")` is true. `settings.validation.test.ts`: array form parses; object form parses; invalid values fail with a pinned 400 message; plain member PATCH → 403, non-member → 404.
  2. `settings-validation.ts`: add `"workload_in_progress_limit"` to `VALID_SETTING_KEYS`.
  3. `settings-schemas.ts`: zod fields for the text (array/updates[]) and number (object) forms, one positive-safe-integer rule, canonical string for storage.
  4. `settings-patch.ts`: `parseKeyedValue` handles the new key; `parseObjectBody` accepts `workloadInProgressLimit`.
  5. `settings-repo.ts`: default 3; `SettingsResponse.workloadInProgressLimit: number`; `generateDefaultSettings` parses with the same rule and falls back. Update exact-shape expectations. Verify settings tests, typecheck, lint, `make check`, build.
  Warnings and info applied: (W1) upper bound 999. This adds a constraint the AC9 wording ("integer ≥1") does not state, so it is surfaced to the user in the report. Boundary tests: 999 ok, 1000 rejected, plus "05", " 5", "+5", "1e2". (W2) one `parseInProgressLimit(text)` in `settings-validation.ts`, used by the zod field and by the repo read path. (W3) reset deletes all rows; `generateDefaultSettings([])` → 3 covers it, so no separate route test. (W4) real-DB PATCH test: a limit-only PATCH stores "5", leaves `board_name` untouched, bumps the version, and returns `workloadInProgressLimit: 5`. (INFO) object form dropped (YAGNI): the client sends the array form like `board_name`; `updates[]` `value` goes through the same text rule. Pinned message: "workload_in_progress_limit must be an integer between 1 and 999". Corrupt stored values "3.5", "", null and "1e2" fall back to 3.
- 2026-12-12 C3a DONE 8589ef4f. Verify:
  - `npm run test --workspace=server -- src/modules/settings` → Test Files 2 passed, Tests 69 passed | 7 skipped (before migrating the local DB).
  - `make db-migrate` (local dev DB), then `RUN_INTEGRATION=1 npm run test --workspace=server -- src/modules/settings` → Test Files 2 passed, Tests 76 passed.
  - typecheck 0; lint 0; `make check` (staged) 0, "Feature module check passed."; build 0.
- 2026-12-12 C3b plan reviewed (APPROVED round 1, 0 CRITICAL). Plan verbatim:
  1. Tests first: `WorkloadLimitSection.test.tsx` (mocks like `WorkspaceLogoField.test.tsx`): "Workload" section with number input "In-progress limit per person" showing the saved value (3 when absent); owner saving 5 → `api.updateSettings(7, [{ key: "workload_in_progress_limit", textValue: "5", version: 3 }])`, refresh, success toast; invalid input (0, 1000, 1.5, empty) disables Save and shows a message; plain member sees it disabled; `version_conflict` → warning toast + refresh; 403 → permission toast.
  2. `SettingsMap.workloadInProgressLimit?: number`; `settingsValidation.ts` gains `DEFAULT_IN_PROGRESS_LIMIT = 3`, `MAX_IN_PROGRESS_LIMIT = 999`, `validateInProgressLimit(input)`.
  3. `WorkloadLimitSection.tsx` in `features/settings`, modelled on the board-name field and save flow, in `SettingsSection title="Workload"`.
  4. Export from `features/settings/index.ts`; mount in `SettingsPage.tsx` after `WorkspaceIdentitySection`.
  5. Verify settings tests, typecheck, lint, `make check`, `test:feature-modules`, build.
  Warnings applied: the client rule trims, then applies the server regex `^[1-9][0-9]{0,2}$` and sends the canonical string, with unit tests for "05", "1e2", "1.5", "", "0", "1000", "999" and "  5 ". An undefined field means "not loaded yet": the input is disabled with no value shown (amends plan step 1's "3 when absent"). C4 treats undefined as unknown too. Save is enabled only when the value is valid and differs from the saved one. a11y: label, `aria-invalid`, `aria-describedby` (help + error), error `role="alert"`, `inputMode="numeric"`, text input so the raw string is validated. A server 400 message is shown inline. No beforeunload guard (YAGNI).
- 2026-12-12 C3b DONE ad3716e0. Verify:
  - `NODE_OPTIONS=--no-webstorage npm run test --workspace=client -- src/layout/AppLayout.test.tsx src/features/settings` → Test Files 12 passed, Tests 146 passed.
  - typecheck 0; lint 0; `make check` (staged) 0, "Feature module check passed."; `test:feature-modules` pass 156 fail 0; build 0.
- 2026-12-12 C4 plan reviewed (APPROVED round 1, 0 CRITICAL). Plan verbatim:
  1. Tests first in `WorkloadSection.test.tsx`: mock `useWorkspace` → `{ settings: { workloadInProgressLimit } }`. Limit 1: Alice (2) shows "Rebalance?", Bob (1, equal) does not, Carol (0) does not. Limit undefined: no indicator. Accessible text states the numbers; not `role="alert"`.
  2. `WorkloadSection.tsx`: read `settings.workloadInProgressLimit` and pass `inProgressLimit` to each row.
  3. `WorkloadRow.tsx`: when `inProgressLimit !== undefined && member.inProgress > inProgressLimit`, render a small neutral pill "Rebalance?" next to the label, rounded-full, with the numbers in its accessible text. No red/error tokens.
  4. No other files change.
  5. Verify workload + DashboardView tests, typecheck, lint, `make check`, `test:feature-modules`, build.
  Warnings applied: `bg-neutral-100 text-neutral-600` (validated brief pair, 5.06:1); visible "Rebalance?" plus an `sr-only` span with "{n} in progress, above the limit of {limit}" (no aria-label on a span); hoisted mutable `limit` mock reset per test; rerender test for a limit that arrives after the first render. Accepted risk: on a workspace switch the previous workspace's limit can briefly apply until its settings fetch lands (WorkspaceContext never clears settings; out of C4 scope; the indicator is neutral). Nit noted, not a chunk: `DEFAULT_IN_PROGRESS_LIMIT` (C3b) is exported but unused; report at closing.
- 2026-12-12 C4 DONE 4b5487ef. Verify:
  - `NODE_OPTIONS=--no-webstorage npm run test --workspace=client -- src/features/workload src/features/board/DashboardView.test.tsx` → Test Files 2 passed, Tests 16 passed.
  - typecheck 0; lint 0; `make check` (staged) 0; `test:feature-modules` pass 156 fail 0; build 0.
- 2026-12-12 C5 SPLIT → C5a (server endpoint), C5b (client drill-down): server and client together exceed one hotfix-sized plan.
- 2026-12-12 C5a plan reviewed (APPROVED round 1, 0 CRITICAL). Plan verbatim:
  1. Tests first: integration case for `listMemberOpenItems(executor, ws, alice)` → exactly Alice's 4 open items, each `{ id, key, source, title, projectId, projectName, status: { name, inProgress }, priority, dueDate }`; key = `${derivePrefix("Team")}-n`; `source` board when `column_id` set; dueDate = board `due_date`, tracker `end_date`; order in-progress first, due asc nulls last, then key number; Carol → `[]`. Router tests: bad userId → 400 `fieldErrors.userId`; viewer non-member → 404; target non-member → 404; member → 200 `{ items }`.
  2. Extract `openAssignedRows(executor, workspaceId)` shared by `listBuckets` and the new query.
  3. `workload-items.ts`: `listMemberOpenItems` with the CASE due date and the key prefix via `derivePrefix` + `formatKey`; `isWorkspaceMember`.
  4. Router `GET /workload/members/:userId/items` with params schema (`fieldErrors: true`) → `requireWorkspaceMember` → 404 for a non-member target → `{ items }`. Export the item type.
  5. Verify workload tests with `RUN_INTEGRATION=1`, typecheck, lint, `make check` staged, build.
  Warnings applied: the target check reuses `lookupMembership` (not a new `isWorkspaceMember`) and answers `{ error: "Not found" }`, the same as the viewer 404. Explicit `NULLS LAST`, with a fixture that has null, tied and distinct dates across both board and tracker branches. Key prefix via a `workspaces` join + `derivePrefix` (kernel). `openAssignedRows` returns a cleared-select builder. No item cap (decided: the AC needs the full list; noted).
- 2026-12-12 C5a DONE 6002e70a. Verify:
  - `RUN_INTEGRATION=1 npm run test --workspace=server -- src/modules/workload` → Test Files 2 passed, Tests 9 passed (C1 cases still green after the `openAssignedRows` extraction).
  - typecheck 0; lint 0; `make check` (staged) 0; build 0.
- 2026-12-12 C5b plan reviewed (APPROVED round 1, 0 CRITICAL). Plan verbatim:
  1. Tests first: `WorkloadMemberItems.test.tsx` + `WorkloadSection.test.tsx` additions (MemoryRouter). Member name = disclosure button (`aria-expanded`, `aria-controls`); click → `workloadApi.listMemberItems(5, 1)`; each item shows key, title, project label (`projectName ?? "Board"`), status, priority (when set), due "Dec 15"; title links to `/board/card/:id` or `/tracker/:key`; click again collapses; loading and calm error states; empty → "No open items".
  2. `workloadApi.listMemberItems` + `WorkloadItem` type.
  3. `WorkloadMemberItems.tsx`: fetch on mount (ignore flag), `<ul>` of items with `Link`; path from `getMyWorkSourcePath`, date from `formatDueDate` (`shared/boardViewUtils.ts`), project label `NO_PROJECT_LABEL`.
  4. `WorkloadRow.tsx`: name area → `<button type="button">` with `aria-expanded`/`aria-controls`; expanded panel spans the grid. ≤300 lines.
  5. Verify workload, DashboardView, my-work tests; typecheck; lint; `make check`; `test:feature-modules`; build.
  Warnings applied: `getMyWorkSourcePath` body moves to a pure kernel leaf `client/src/shared/workItemPath.ts` (`workItemSourcePath`); `myWorkSourceNavigation.ts` keeps its export by delegating, so no my-work barrel import from workload. `aria-controls` only while expanded, ids via `useId()`. `any-pointer-coarse:min-h-11` + primary focus ring on the button and item links. Test: collapse before the fetch resolves → nothing renders, no setState after unmount; re-expand refetches (intended, no cache). Tracker key path asserted URI-encoded.
- 2026-12-12 C5b DONE 22b27928. Verify:
  - `NODE_OPTIONS=--no-webstorage npm run test --workspace=client -- src/features/workload src/features/board/DashboardView.test.tsx src/features/my-work` → Test Files 33 passed, Tests 278 passed.
  - typecheck 0; lint 0; `make check` (staged) 0; `test:feature-modules` pass 156 fail 0; build 0.
- 2026-12-12 C6 review round 1 BLOCKED (1 CRITICAL): the solo empty state linked every member to `/settings#invite-member`, but only owner/admin can invite (SettingsPage read-only notice, AppHeader gate), so a plain member hit a dead end.
- 2026-12-12 C6 plan round 2 APPROVED (0 CRITICAL). Plan verbatim:
  1. Tests first. Server: `getWorkspaceWorkload` returns `unassigned` = count(DISTINCT c.id) of open, keyed, non-deleted items with no assignee who is still a member. Fixture: one open item with no assignee + "Former member" (only Dave) → 2. An item assigned to a member and Dave is not counted; done/deleted are not counted. Client: header shows "N unassigned" beside the h2. Solo (`members.length <= 1`, not `isPersonal`) → "Workload needs a team"; owner/admin action "Invite teammates" → `/settings#invite-member`, plain member "Go to board" → `/board`; a test per role; a solo workspace whose member has open items still shows the empty state. Everyone at 0 open → "No open work assigned" + "Go to board". No rows in either empty state; the unassigned count still shows.
  2. Server: `openRows` base; `openAssignedRows` = `openRows` + the same joins (order unchanged); `countUnassigned` = `openRows` + `NOT EXISTS` (assignee who is a member), with a comment on why ex-member-only items count. `unassigned` computed in the same Promise.all.
  3. Client: `unassigned` in the type; fixtures and the router payload updated; shared `EmptyState` inside the card; actions are `Link`s with `buttonPrimaryClass`; extract `WorkloadEmpty.tsx` only near 300 lines.
  4. Copy: solo "Workload needs a team" / "Invite teammates to see who has room and who is stretched."; nobody open "No open work assigned" / "Assign items on the board or in Tracker to see each person's load."
  5. Decision: per AC6 wording, a solo workspace shows the empty state even when its member has open items (this hides the drill-down for that one user). Verify server + client tests, typecheck, lint, `make check` (AC8), `test:feature-modules`, build, `wc -l DashboardView.tsx`.
  Round 2 warnings applied: the solo description depends on role (owner/admin: "Invite teammates to see who has room and who is stretched."; member: "Ask a workspace admin to invite teammates, then you'll see who has room and who is stretched."); a null `activeWorkspace` counts as not allowed to invite; the "nobody open" fixture has `unassigned > 0`.
- 2026-12-12 C6 DONE f257e8c1. Verify:
  - `RUN_INTEGRATION=1 npm run test --workspace=server -- src/modules/workload` → Test Files 2 passed, Tests 9 passed.
  - `NODE_OPTIONS=--no-webstorage npm run test --workspace=client -- src/features/workload src/features/board/DashboardView.test.tsx` → Test Files 3 passed, Tests 26 passed.
  - typecheck 0; lint 0; `make check` (staged) 0; `test:feature-modules` pass 156 fail 0; build 0; DashboardView.tsx 256 lines.
- 2026-12-12 Batch run complete: all chunks DONE. Next: Phase 2 closing gate.
- 2026-12-12 Closing gate, re-verify on HEAD f257e8c1:
  - `NODE_OPTIONS=--no-webstorage npm run test` → server Test Files 166 passed | 91 skipped, Tests 1686 passed | 509 skipped; client Test Files 218 passed, Tests 2200 passed; feature-modules pass 156 fail 0; exit 0.
  - `RUN_INTEGRATION=1 npm run test --workspace=server -- src/modules/workload src/modules/settings src/modules/my-work/my-work-count.integration.test.ts` → Test Files 5 passed, Tests 88 passed.
  - `test:guards` pass 41 fail 0; lint 0; typecheck 0; build 0; `make check` 0, "Feature module check passed."
- 2026-12-12 Independent AC audit (fresh sonnet subagent, read-only) on HEAD f257e8c1: AC1–AC9 MET; commits carry only `(refs #274)`, no closing keyword. AUDIT: PASS. Flag: AC9's 999 upper bound is not in the frozen text; the auditor judged it MET but asks for stakeholder confirmation or an amendment. Open nit: `DEFAULT_IN_PROGRESS_LIMIT` (client settings) exported but unused.
- 2026-12-12 User approved push + PR ("Push and open PR"); amendment A1 recorded.
