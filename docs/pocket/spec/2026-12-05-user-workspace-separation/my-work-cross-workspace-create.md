# My Work: cross-workspace task creation

**Date:** 2026-12-05
**Status:** approved
**Author:** pocket-grinding session
**Spec path:** docs/pocket/spec/2026-12-05-user-workspace-separation/my-work-cross-workspace-create.md
**Input:** [pitch-exploration.md](pitch-exploration.md) (Direction A, "User Home")

---

## Summary

Add a **New task** action to My Work. The user picks any workspace they belong to and a destination: **Board** (the default) or **Tracker**. They fill in the usual task metadata and create the task there. The active workspace never changes. The creator is always an assignee, so the new task shows up in My Work. The feature is client-only: it reuses the existing path-scoped create endpoints, the shared task-metadata kernel, and the per-workspace catalog provider.

---

## Context

### Current State
- My Work (`/my-work`) is a global read surface. Its only mutation is `Mark done`. `workspaceOptions` comes from the loaded *items* (`useMyWorkData.ts:145`), not from memberships.
- `useWorkspace()` (`client/src/shared/WorkspaceContext.tsx`) is mounted around every route (`App.tsx:193`). It exposes `user`, `workspaces` (from `GET /workspaces`), `reloadWorkspaces` (line 161), `activeWorkspaceId`, and `attemptSwitchWorkspace`.
- Board create is `POST /workspaces/:id/cards` (`server/src/modules/board/cards.ts`). It requires `columnId`, returns 409 "WIP limit reached for this column", returns 404 `{error:"column not found"}` when the column is missing (`card-create.ts:22-23`), and adds the signable assignee when the column is signable (`card-create-persistence.ts:29-43`, deduped with `Set` and `onConflict doNothing`).
- Tracker create is `POST /workspaces/:id/work-items`. It aliases `/tracker/items`, writes into `cards` with `column_id = NULL` (single-table merge, PR #204), and uses the backlog status when `statusId` is omitted (`tracker-item-create.ts:126-127`).
- Both routes use `requireWorkspaceMember`, which returns 404 `{error:"Not found"}` for a non-member (`server/src/middleware/workspace.ts:38`). Neither route adds the creator as an assignee. Both record activity.
- `GET /workspaces/:id/board` returns human-board columns only (`board.ts:63` → `getHumanColumns`, `helpers.ts:163` `board_id IS NULL`). `columns.board_id` refers to agent boards.
- Shared kernels already exist: `client/src/shared/taskMetadataDraft.ts` (reducer and payload selector, used by board `AddCard` and `TrackerCreateModal`), `client/src/shared/TaskMetadataCatalogProvider.tsx` (per-`workspaceId` catalogs with a load-sequence stale guard), and `client/src/shared/taskCreateContracts.ts`.
- `TrackerCreateMetadataFields` is exported from `features/tracker/index.ts`. It takes catalogs as props, renders a status picker, and has `hideProjectPickers` but no way to hide the status picker. It is 286 lines.
- `planMyWorkSourceNavigation` (`myWorkSourceNavigation.ts:18`) accepts `Pick<MyWorkItem,"id"|"key"|"source"|"workspaceId">`. The `useMyWorkSourceNavigation` hook takes a full `MyWorkItem`.
- The `check:work-item-mutation-routing` guard forbids only `api.updateWorkItem|updateTrackerItem|updateCard` outside its allowlist, so create calls are not flagged.

### Problem / Motivation
A real team uses one workspace per project and has 11 workspaces. My Work answers "what is mine". It does not answer "create my task for project Z" without switching the active workspace. See the pitch for the root-cause analysis. Direction B, first-class projects, is the follow-up.

### Related Areas
- Client: `client/src/features/my-work/*`, `client/src/pages/MyWorkPage.tsx`, `client/src/features/tracker/TrackerCreateMetadataFields.tsx` (read or reuse), `client/src/shared/{taskMetadataDraft,TaskMetadataCatalogProvider,taskCreateContracts,WorkspaceContext}.tsx?`, `client/src/features/board/boardApi.ts` (`createCard`, `getBoard`), `client/src/features/tracker/workItemApi.ts` (`createWorkItem`).
- Server: no changes.
- Tests: My Work page/component tests, `myWorkSourceNavigation` tests.

---

## Scope

### In-Scope
- A **New task** action in the My Work header or toolbar that opens a dialog (bottom sheet on mobile).
- A target workspace picker listing **all memberships** from `useWorkspace().workspaces`.
- Destination toggle: **Board (default)** or **Tracker**.
- Board: column picker (human-board columns of the target), defaulting to the first non-done column by position.
- Tracker: status picker defaulting to "Backlog (default)", which sends no `statusId`.
- Metadata: title (required), description, priority, labels, extra assignees, project and phase.
- The creator is always included in `assigneeIds`.
- After success: refresh the My Work list, then show a confirmation naming the workspace with an explicit **Open in Board / Open in Tracker** action through the existing guarded navigation.
- Remember the last target workspace and destination per browser.

### Out-of-Scope
- Edits beyond `Mark done` in My Work (status, due date, priority). This is the next phase.
- Due date (board) and start/end dates (tracker) on create. Board `AddCard` has no due-date field today, and new date UI is scope creep.
- Attachments on create. JSON only.
- Direction B (first-class project scope), workspace consolidation, a personal cross-workspace kanban, global realtime, and workspace switcher changes.
- New server routes, idempotency keys, and changes to server authorization.
- Creating from anywhere other than My Work.
- Correcting the stale CLAUDE.md notes (workspace cap, dual table). That is housekeeping and needs maintainer approval.

---

## Architecture Constraints

- **Layers this work may touch:** `client/src/features/my-work/**` (new files), `client/src/pages/MyWorkPage.tsx`, and reuse of `features/tracker` and `features/board` via their `index.ts` only. It may add a minimal prop or export to `TrackerCreateMetadataFields` (see Implementation Notes).
- **Layers this work must NOT touch:** server code, `activeWorkspaceId` or SSE wiring, `WorkspaceContext` semantics, the board/tracker create endpoints' contracts.
- **Patterns that must be followed:**
  - Client bundler imports with no extensions.
  - New `.ts`/`.tsx` files stay at or under 300 lines, and the 300-on-touch rule applies (#129).
  - Feature public API goes through `index.ts`, with no deep cross-feature imports (`scripts/feature-modules/import-wall-rules.mjs`).
  - Biome, `noUnusedLocals`, and `noUnusedParameters`.
  - The OKLCH, Work Sans, and spacing rules in `docs/pocket/rule/creative-brief.md` for the dialog UI.
  - Tests run via `npm run test --workspace=client -- <path>`.

### Validation Evidence

| Check | Result | Evidence / finding |
|---|---|---|
| Respects layer/module boundaries | PASS | Cross-feature imports via `index.ts` are allowed and deep imports are rejected (`import-wall-rules.mjs`, `isIndexImport`). `TrackerCreateMetadataFields` is exported from `features/tracker/index.ts:8`. The shared kernels live in `client/src/shared/`. |
| Fits existing patterns/contracts | PASS | Create payloads match `taskCreateContracts.ts` (`BoardCreatePayload.columnId`, `TrackerCreatePayload.statusId?`). The catalog provider is already keyed by `workspaceId`, with a load-seq stale guard (`TaskMetadataCatalogProvider.tsx:89-110`). Navigation reuses `planMyWorkSourceNavigation`, which accepts a `Pick`. |
| Server authz unchanged and sufficient | PASS | `requireWorkspaceMember` is path-scoped and returns 404 for non-members (`middleware/workspace.ts:38`). Column scope is checked with `workspace_id` (`card-create-validation.ts:74-80`). References are locked via `lockTaskCreateReferences`. The only roles are owner, admin, and member (`schema.sql:115`), so there is no role gating. |
| Agent-board columns excluded | PASS (client) | The picker uses `getBoard` → `getHumanColumns` (`board_id IS NULL`). Note: the server create would also accept an agent column id in the same workspace. That is pre-existing, not reachable from this UI, and not in scope. |
| Mutation-routing guard | PASS | The guard regex only covers update calls (`scripts/check-work-item-mutation-routing.mjs:11`). |
| Dependencies / build-vs-buy | N/A | No external library is involved. The work composes React and the existing kernels, so there are no version-dependent external claims and no Context7 lookup is needed. |
| Rollback / data changes | PASS | Client only, with no migration. Rollback is a revert of the client change. Created items are ordinary tasks. |
| Performance | PASS | Board data and catalogs are fetched only for the selected workspace (R14), not for all memberships. |
| Security | PASS | The server stays authoritative. The client never treats the picker as an authorization boundary. |
| Line budget | UNVERIFIED (planning) | Hiding the status picker for Board may need a prop on the 286-line `TrackerCreateMetadataFields`. If the file passes 300 lines, the status-picker block must be extracted in the same PR (300-on-touch). Planning must measure this. |

---

## Dependencies

### Existing (to leverage)
- `useWorkspace()` for `user`, `workspaces`, `reloadWorkspaces`, `activeWorkspaceId`, and guarded switching.
- `TaskMetadataCatalogProvider` and `useTaskMetadataCatalogs` for per-workspace status, priority, label, assignee, and project data.
- `taskMetadataDraft` (`taskMetadataReducer`, `selectTaskMetadataPayload`).
- `TrackerCreateMetadataFields`, `trackerCreatePickerOptions`.
- `api.getBoard`, `api.createCard`, `api.createWorkItem`.
- `planMyWorkSourceNavigation` / `getMyWorkSourcePath` / `useMyWorkSourceNavigation`.
- `ToastContext` for the confirmation.

### New (proposed)
- None external. New files only, all in `features/my-work`.

---

## Stories + Scenarios

### Story 1: Create for another workspace without switching
As a multi-workspace member, I want to create a task for workspace Z from My Work, so that I don't have to switch workspaces.

**R1: Targets come from memberships.**
- **S1:** Given U is a member of A (personal), B, and C and has assigned items only in B, When U opens New task, Then the picker lists A, B, and C. And the default is the remembered target if U is still a member. Otherwise it is the active workspace. Otherwise it is the first entry of `workspaces`.

**R2: The active workspace never changes.**
- **S2 (Board happy path):** Given B's board has Todo(1024), Doing(2048), and Done(3072, is_done), When U enters "Fix login" and submits with Board and the default column, Then a card is created in B/Todo with U among the assignees. And `activeWorkspaceId` is unchanged. And the My Work list refreshes and shows "Fix login" with the B badge. And a confirmation names B with "Open in Board".
- **S3 (Tracker happy path):** Given U targets C with Tracker, And the status picker shows "Backlog (default)", When U submits "Spec API" without picking a status, Then a column-less item is created in C with the backlog status and U as assignee. The request contains no `statusId`. And the confirmation offers "Open in Tracker".
- **S3b (Open link):** Given a confirmation for an item created in B while the active workspace is A, When U clicks "Open in Board", Then the existing guarded navigation runs: it confirms unsaved edits or a focus session if required, switches to B, and opens `/board/card/:id`.

**R3: The creator is always an assignee.**
- **S4:** Given the form is open for B, Then a static "You (always assigned)" note is shown. And on submit the client sends U's id in `assigneeIds` together with any extra members chosen from B's member list. When U adds M, Then the created item has assignees {U, M}. If U also selects themself, the server's dedupe yields {U, M}.
- **S5:** Given B/Review is signable with assignee S, When U creates into Review, Then the assignees are {U, S}. If S = U, the result is {U}.
- **S5b:** Given Review's signable assignee is no longer a member of B, When U submits, Then the server returns 400 `fieldErrors.columnId` "column signable assignee must be a member of this workspace". The column field shows it and the draft is kept.

### Story 2: Destination choice
As a user who mostly works on boards, I want Board as the default destination with Tracker as an option.

**R4: Board is the default and Tracker is selectable.** (S2, S3)

**R5: The default column is the first non-done human-board column by position. The user can change it.**
- **S20:** Given the first non-done column is at its WIP limit, Then it is still the default, and submit produces S9's message.

**R6: Board is unavailable when there is no open column.**
- **S6:** Given D has zero columns or only done columns, When U selects D, Then Board is disabled with "This workspace has no open board columns", and Tracker is selected.

**R7: The Tracker status defaults to backlog without sending an id.** (S3)

### Story 3: Clear outcomes and failure handling
**R8: On success, refresh and confirm.**
- **S14:** Given My Work is filtered to A, or the search or scope excludes the new item, When U creates in B, Then the confirmation still shows with Open, plus the note "Hidden by current filters".

**R9: Errors map inline and the draft is kept.**
- **S8:** Given the title is "   ", When U submits, Then submit is blocked client-side and no request is sent.
- **S19:** Given a title longer than the server maximum, Then the client blocks it using the same maximum as the server schema, or shows `fieldErrors.title`.
- **S9:** Given B/Doing is at its WIP limit, When U submits to Doing, Then a 409 shows "WIP limit reached for this column" on the column field, the draft is kept, and the column picker is focused.
- **S10:** Given U was removed from B after opening the form, When U submits, Then the server returns 404 `{error:"Not found"}`. The client calls `reloadWorkspaces()`. Only if B is now absent does it show "You no longer have access to this workspace", remove B from the picker, and drop B from the remembered target. Otherwise it falls through to S11b.
- **S11:** Given a 400 with `fieldErrors` for any of columnId, statusId, priorityId, labelIds, projectId, phaseId, assigneeIds, or title, Then each field shows its message. The affected catalog is retried, any selection that no longer exists is cleared, and the rest of the draft is kept. Example: phase not in project → `fieldErrors.phaseId` is shown inline.
- **S11b:** Given the selected column was deleted after load, When U submits, Then a 404 `{error:"column not found"}` reloads the board columns, resets the column to the default, shows "That column no longer exists", and keeps the draft.
- **S12:** Given the network fails or times out, Then an error with Retry is shown and the draft is kept. Accepted risk: if the first request actually succeeded, a retry can create a duplicate. Idempotency is out of scope.
- **S13:** Given a submit is pending, When U clicks submit or presses Enter again, Then no second request is sent.
- **S16:** Given loading B's board or catalogs fails, Then the affected picker shows an inline error with retry. Board submit stays disabled until a column resolves. Tracker can still submit because the server default status applies.

**R10: Workspace-scoped fields reset when the target changes.**
- **S7:** Given U chose labels, project, phase, column or status, priority, and extra assignees in B, When U changes the target to C, Then all of those are cleared, because their ids are per workspace. Title and description are kept. The pickers load C's catalogs, and late responses for B are discarded by the provider's load-seq guard.
- **S18:** Given a submit is pending, Then the workspace and destination pickers are locked until it settles.

**R15: Remember the last target.**
- **S15:** Given U last created in C with Tracker, When U opens New task again in the same browser, Then C and Tracker are preselected if U is still a member of C. Otherwise the S1 fallback applies.

**R16: Disabled entry.**
- **S17:** Given `workspaces` is empty, Then New task is disabled with an explanation.

**Other rules:**
- R11: Every role (owner, admin, member) can create, so there is no gating.
- R12: Activity is recorded by the existing create paths, with no new logging.
- R13: Board create sends JSON only, with no attachments.
- R14: Board columns and catalogs are fetched for the selected workspace on selection only.

---

## Acceptance Criteria

```
ACCEPTANCE CRITERIA — My Work cross-workspace create
Date: 2026-12-05 | Scope confirmed: destination = user choice, default Board (maintainer, 2026-12-05)

Rule: Targets & context
  ✓ Picker lists all memberships, even without assigned items (S1)
  ✓ Default target: remembered → active workspace → first (S1, S15)
  ✓ Creating never changes activeWorkspaceId (S2, S3)
  ✓ Open link uses existing guarded navigation (S3b)

Rule: Destination
  ✓ Board default; first non-done human-board column default (S2, R5, S20)
  ✓ Tracker: no statusId sent unless chosen → backlog (S3)
  ✓ Board disabled when no open columns; Tracker auto-selected (S6)

Rule: Assignment
  ✓ Creator id always in assigneeIds; extra members only from target (S4)
  ✓ Signable assignee added, deduped (S5)
  ✗ Signable assignee not a member → 400 fieldErrors.columnId inline (S5b)

Rule: Failures keep the draft
  ✗ Blank title → no request (S8); too-long title → blocked/field error (S19)
  ✗ WIP full → 409 inline on column (S9)
  ✗ Membership lost → 404 → reloadWorkspaces → access-lost message (S10)
  ✗ 400 fieldErrors → per-field messages, stale options refreshed (S11)
  ✗ Deleted column → 404 "column not found" → columns reload (S11b)
  ✗ Network failure → Retry, draft kept (S12)
  ✓ Double submit sends one request (S13); pickers locked while pending (S18)
  ✓ Catalog load failure → inline retry (S16)

Rule: Outcome
  ✓ List refreshes; confirmation names workspace (S2)
  ✓ Item hidden by filters → confirmation notes it (S14)
  ✓ Target change clears workspace-scoped fields (S7)

OPEN QUESTIONS (risks if unresolved):
  - Status-picker hiding for Board → assumed: minimal prop on TrackerCreateMetadataFields, extract if >300 lines
  - Retry after silent success → assumed: duplicate possible, accepted

OUT-OF-SCOPE (remind pocket-planning):
  - Dates on create, attachments, edits beyond Mark done, Direction B, server changes
```

---

## Design Decision

**Chosen option:** Option A, a unified New-task dialog in `features/my-work`.

**Summary:** One dialog. It wraps a `TaskMetadataCatalogProvider` keyed to the target workspace, drives the `taskMetadataDraft` reducer, and renders a target picker, a destination toggle, a column or status picker, and `TrackerCreateMetadataFields` for the shared metadata. On submit it calls `api.createCard` or `api.createWorkItem` with the creator's id merged into `assigneeIds`. All of S1–S20 are satisfied with no server changes.

**Rejected options:**
- **Option B: reuse `TrackerCreateModal` plus the board `AddCardForm` behind a toggle.** It gives two inconsistent forms. `AddCardForm` is an inline per-column form tied to `BoardContext`, so it fails R2 and S7's reset semantics, and `TrackerCreateModal` has no workspace picker. S7 and S18 would have to be implemented twice.
- **Option C: a new server endpoint `POST /my-work/items` that picks the default column.** It breaks the no-new-routes constraint, duplicates create validation and authorization, and adds nothing the client cannot do with the existing routes.

**Key tradeoffs accepted:**
- Two `api` call paths, board and tracker, are chosen client-side instead of one unified create.
- A retry after a timeout can create a duplicate, because there are no idempotency keys.
- The status-picker prop may force a small extraction in `features/tracker` (300-on-touch).

---

## Open Questions / Assumptions

| # | Item | Assumption | Risk |
|---|---|---|---|
| 1 | Hide the status picker for Board | Add `hideStatusPicker` (or extract the status block) to `TrackerCreateMetadataFields` | Line budget. Planning must measure it. |
| 2 | Locked self chip | Not supported by the existing pickers, so use a static "You (always assigned)" note and inject the id at submit | Low. If the user also picks themself, the server dedupes. |
| 3 | Default target | Remembered → active workspace → first membership | Low. The default is read-only and never changes the active workspace. |
| 4 | Remember storage | `localStorage` key per user id | Low. Shared browsers are separated by user id. |
| 5 | Navigation hook input | Widen `useMyWorkSourceNavigation` to accept `Pick<MyWorkItem,"id"|"key"|"source"|"workspaceId">` | Low. The planner already accepts a `Pick`. |
| 6 | Title max length | Reuse the server max from `server/src/validators/input-length.ts` (`MAX_LENGTHS`), mirrored on the client | Low. |
| 7 | Duplicate on retry | Accepted, with no idempotency | Low frequency. |

---

## Implementation Notes

- Suggested new files in `client/src/features/my-work/`, each at most 300 lines: `MyWorkNewTaskDialog.tsx` (shell, provider, layout), `useMyWorkNewTask.ts` (draft, submit, error mapping, pending lock), `MyWorkNewTaskTargetFields.tsx` (workspace picker, destination toggle, column/status picker), `myWorkNewTaskDefaults.ts` (default column, remembered target, pure functions with unit tests).
- Export the entry from `features/my-work/index.ts` and wire it in `MyWorkHeader` or `MyWorkToolbar`, plus `MyWorkPage` for the refresh callback (`loadData({ fresh: true })`).
- Error mapping follows the existing `ApiError` and `fieldErrors` handling in `useTrackerCreateModal.ts:226-240`.
- The UI follows `docs/pocket/rule/creative-brief.md`, which must be loaded before any UI decision.
- Verify with `make check`, `npm run typecheck`, `npm run test --workspace=client -- src/features/my-work/...`, and `npm run check:mutation-routing`.

---

## Rollback Plan

The change is client-only and additive. Revert the PR to remove it. There is no data migration, and tasks already created remain valid ordinary tasks.
