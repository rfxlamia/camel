# Hotfix Loop — #237 item 5: Checklist / subtasks on cards

- Issue: https://github.com/rfxlamia/camel/issues/237 (Epic Phase 3; one ledger per item)
- Branch: feat/237-collaboration (one branch and one PR for all five #237 ledgers)
- Baseline SHA: 61f4ad354c96c383de5e401087a30a1fe745b9ec
- Education: implement-by-agent
- Sync: off
- Pacing: batch run, see `2026-12-09-issue-237-comments.md` (V's autonomous instruction quoted there).
- Intake status: frozen 2026-12-09 by the agent under V's autonomous instruction. Defaults marked (assumed) are listed in the PR.
- Cross-cutting ACs X1–X4: see the comments ledger; verified per chunk, audited at the end.

## Acceptance Criteria (frozen 2026-12-09)

| AC | Statement | Status | Evidence |
|----|-----------|--------|----------|
| K1 | A member can list (`GET /api/workspaces/:ws/cards/:cardId/checklist`), add (`POST` `{ title }`), check or rename (`PATCH .../checklist/:itemId` `{ done?, title? }`) and remove (`DELETE .../checklist/:itemId`) checklist items. Items list in position order. Invalid input (empty or >500-char title, non-boolean done, empty patch) gets 400 from zod; a non-member, a foreign or deleted card, or an item of another card gets 404. Each add, rename, check, uncheck and remove writes one `card_events` row through `recordActivity` (`checklist_item_added`, `checklist_item_renamed`, `checklist_item_checked`, `checklist_item_unchecked`, `checklist_item_removed`) and publishes `card.updated` for the card. | PASS | checklist.integration (CRUD+order, events incl. rename (added in PR review), card.updated, 400s, 404s) + schemas unit; npm run test 0, typecheck 0, make check 0, feature-module tests 156 pass @ 74963a19 |
| K2 | Board cards and work items (Tracker) carry `checklist: { done, total }`. The card face shows a checkbox icon and `done/total` text when total is above 0, and nothing when it is 0. No progress bar is drawn (keeps #235 AC13). | PASS | checklist.integration board + /tracker/items {1,2}; serializer + card-response unit; CardView '1/3' label, no progressbar; npm run test 0, typecheck 0, make check 0 @ 323fb649 |
| K3 | The card detail panel has a Checklist section with the `done/total` count, one checkbox row per item, an add field, and a remove button per row. Checking, adding and removing update the list without a reload. | PASS | ChecklistSection.test (list+count, check, add via Enter w/o refetch, remove, errors for add/check/remove, refetch on refreshTick); npm run test 0, typecheck 0, make check 0 @ b76aa6f0 |

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | Server checklist module: table, routes, activity, SSE | K1 | — | DONE | 74963a19f12794cd8ff14384224f6c9c00f91aae |
| C2 | checklist counts in card and work-item responses, face text | K2 | — | DONE | 323fb649dc6a57ef927cdcdc3fa59c32578c4a9b |
| C3 | Checklist section in the card detail panel | K3 | — | DONE | b76aa6f005fa9ba655d364660fdabc24a9d43288 |

## Log

- 2026-12-09 ACs frozen (agent).

- 2026-12-09 C1 plan reviewed (APPROVED A-; WARNINGs applied (PATCH title trimmed + test; DOUBLE PRECISION position per CLAUDE.md); NOTE applied (CollabTables keeps types.ts in budget)). Plan verbatim:
  ## Chunk K-C1 — Server checklist module (Ledger: docs/pocket/hotfix-loop/2026-12-09-issue-237-checklist.md, AC K1)
  - Schema: `card_checklist_items (id SERIAL PK, card_id FK cards ON DELETE CASCADE, workspace_id FK workspaces ON DELETE CASCADE, title TEXT CHECK 1..500 chars, done BOOLEAN NOT NULL DEFAULT false, position INTEGER NOT NULL, created_by FK users ON DELETE SET NULL, created_at TIMESTAMPTZ DEFAULT now())` + index (card_id, position, id), idempotent in schema.sql; Kysely type `CardChecklistItems` in db/types-collab.ts and `card_checklist_items` in DB. Move the collab fixture from modules/comments/comments.test-support.ts to `server/src/db/collab-fixture.test-support.ts` (db/ already hosts *.test-support.ts) so both modules share it without a deep import.
  - New module `server/src/modules/checklist/` ("checklist" added to FEATURES in map.mjs and the pinned list in git-diff.test.mjs): `checklist-schemas.ts` (zod: card/item id params; create `{title}` trimmed 1..500; patch `{done?: boolean, title?: string 1..500}` strict, at least one key), `checklist-data.ts` (list by position,id; insert with position = max+1 under the card lock; update; delete; all scoped by workspace_id + card_id), `index.ts` router mounted at `/workspaces/:workspaceId` in routes.ts: GET/POST `/cards/:cardId/checklist`, PATCH/DELETE `/cards/:cardId/checklist/:itemId`. Item response `{id, cardId, title, done, position, createdAt}`; GET → `{items}`; POST 201 item; PATCH 200 item; DELETE 204.
  - Card must be a live board card in the workspace (`requireBoardCard`, locked inside the transaction), and the item must belong to that card; otherwise 404. Non-member → existing requireWorkspaceMember 404/403 behaviour (same as comments).
  - Events via `recordActivity` only (union gains checklist_item_added/_checked/_unchecked/_removed, payload `{itemId, title}`): add → added; PATCH that flips done → checked/unchecked; title change → renamed with `{itemId, title, previousTitle}` (added after PR review: AGENTS.md says every mutation records activity); done unchanged and title unchanged → no event; delete → removed. After commit publish `card.updated` (try/catch + logger) for every successful mutation.
  - Tests first: checklist-schemas.test.ts (unit) and checklist.integration.test.ts (BASE=2380, same mocks as comments): CRUD + order, events per mutation and none for rename, publishEvent card.updated, 400s (empty/501-char title, non-boolean done, empty patch, bad ids), 404s (foreign card, deleted card, column-less card, item of another card). Verify: focused + RUN_INTEGRATION for checklist and comments, then /tmp/verify.sh (incl. check:event-write-routing via make check).
- 2026-12-09 C1 DONE 74963a19f12794cd8ff14384224f6c9c00f91aae. DONE: modules/checklist + shared collab fixture moved to db/

- 2026-12-09 C2 plan reviewed (APPROVED A-; WARNINGs applied (key_number set in test; merged test keys/order updated)). Plan verbatim:
  ## Chunk K-C2 — checklist counts on cards and work items (Ledger: docs/pocket/hotfix-loop/2026-12-09-issue-237-checklist.md, AC K2)
  - Kernel helper `server/src/lib/checklist-counts.ts`: `checklistDoneCount` / `checklistTotalCount` Kysely `sql<number>` fragments `(SELECT count(*)::int FROM card_checklist_items ci WHERE ci.card_id = c.id [AND ci.done])` aliased `checklist_done` / `checklist_total`. Add both to the board GET select (board.ts), `selectFullCard` (card-read.ts, so create/update responses carry it), `selectWorkItemRows` and `selectBoardWorkItemRows` (lib/work-item-response.ts).
  - Responses: `CardResponseRow` gains optional `checklist_done/total`; `buildCardResponse` adds `checklist: { done, total }` (0/0 when absent). Work-item serializers (`serializeTrackerWorkItem`, `serializeBoardWorkItem`) take optional `checklist_done/total` on their row types and add the same `checklist` field. Fix existing exact-shape expectations that break (board.test, card-response.integration, any work-item serializer/integration toEqual) by adding `checklist: { done: 0, total: 0 }`.
  - Client: `Card.checklist?: {done,total}` (boardTypes) and `WorkItem.checklist?: {done,total}` (trackerTypes). CardBody shows, when total > 0, a `ListChecks` icon plus `done/total` text with aria-label "Checklist: N of M done", in the bottom meta row (row condition includes it). No progress bar (keeps #235 tests).
  - Tests first: card-response.test (maps 1/3 → {done:1,total:3}, absent → 0/0); a serializer unit test in lib (tracker and board rows carry checklist); checklist.integration: after adding 2 items and checking 1, GET /board card has `checklist {done:1,total:2}` and GET /tracker/items (work items list) item for that card has the same; CardView.test: "1/3" with label for {1,3}, nothing for {0,0}/undefined, still no progressbar.
  - Verify: focused + RUN_INTEGRATION for checklist, comments, lib work-items/card-response, board; then /tmp/verify.sh.
- 2026-12-09 C2 DONE 323fb649dc6a57ef927cdcdc3fa59c32578c4a9b. DONE: lib/checklist-counts subqueries in board, selectFullCard and work-item selects

- 2026-12-09 C3 plan reviewed (APPROVED A-; WARNINGs applied (dedupe on add, replace by id; error tests for check/remove)). Plan verbatim:
  ## Chunk K-C3 — Checklist section in the card panel (Ledger: docs/pocket/hotfix-loop/2026-12-09-issue-237-checklist.md, AC K3)
  - New client module `client/src/features/checklist/` (index.ts loads the API factory before UI re-exports, like comments): `checklistTypes.ts` (ChecklistItem = server item shape), `checklistApi.ts` (`createChecklistApi(request)` → `listChecklistItems(ws, cardId)` → `{items}`, `addChecklistItem(ws, cardId, title)`, `updateChecklistItem(ws, cardId, itemId, patch)`, `removeChecklistItem(ws, cardId, itemId)`; writes pass `userInitiated: true` + `userAction`), `ChecklistSection.tsx` (props `{cardId, refreshTick}`, workspace from `useWorkspace()`, skips fetch when null; fetch on open and on refreshTick with the stale-tick guard; header "Checklist" with `done/total` when total > 0; one row per item: checkbox labelled with the item title (checked = done, line-through when done) and a remove button "Remove <title>"; an "Add an item" input with Add button (Enter submits, blank disabled); each mutation awaits the server and updates local state from the response; a failed write shows a role=alert message and keeps the typed text). Spread `createChecklistApi` into client/src/api.ts; add the 4 keys to api.test.ts; add the methods to the ../../api mocks in ContextPanel.test.tsx and ContextPanel.attachments.test.tsx.
  - Mount `<ChecklistSection cardId refreshTick/>` in ContextPanelSurface above CommentsSection.
  - No rename UI in this chunk (API supports it; K3 asks only check/add/remove) — YAGNI.
  - Tests first (ChecklistSection.test.tsx with afterEach(cleanup)): renders rows + "1/2"; clicking a checkbox PATCHes `{done:true}` and the row shows checked and the count updates; adding via Enter POSTs the trimmed title and appends without a refetch; remove DELETEs and drops the row; failed add shows alert and keeps text; refetch when refreshTick changes; api.test key list.
  - Verify: focused client tests, then /tmp/verify.sh.
- 2026-12-09 C3 DONE b76aa6f005fa9ba655d364660fdabc24a9d43288. DONE: client features/checklist mounted above Comments

## Amendments

- none
