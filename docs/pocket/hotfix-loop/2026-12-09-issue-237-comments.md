# Hotfix Loop — #237 item 1: Card comments + @mentions

- Issue: https://github.com/rfxlamia/camel/issues/237 (Epic Phase 3; the issue asks for one ledger per item)
- Branch: feat/237-collaboration (one branch and one PR for all five #237 ledgers)
- Baseline SHA: 61f4ad354c96c383de5e401087a30a1fe745b9ec
- Education: implement-by-agent (no Pocket Education section)
- Sync: off
- Pacing: batch run through every chunk of all five #237 ledgers, then one PR (V, 2026-12-08: "Lanjut ke epic 3 issue 237. Gunakan hotfix-in-loop secara otonom utk semua fitur yg di propose di epic 3. Setelah selesai semua, buka pr."). Batch stops on BLOCKED, surviving CRITICAL, or an AC change.
- Intake status: frozen 2026-12-09 by the agent under V's autonomous instruction; V was not online to read the list. Defaults the agent chose are marked (assumed) and listed in the PR for V to accept or change.
- Dev rule (V): tests first, then just enough logic to pass; at least one e2e test.
- Order across ledgers: comments → checklist → inbox threads → timeline → milestones → guard/e2e (final guard and e2e chunk lives in the milestones ledger).

## Acceptance Criteria (frozen 2026-12-09)

Cross-cutting ACs X1–X4 from the issue are verified in every ledger's chunks and audited once at the end:
X1 every new route validates with zod via `validators/http.ts` (no inline 400; `check:inline-400` passes); X2 mutations write events only through `recordActivity()` / `recordTrackerActivity()` (`check:event-write-routing` passes); X3 new work-item code targets `cards`, never `tracker_items`, and edits route through `workItemMutations.ts` (`check:mutation-routing` passes); X4 new code lives in `client/src/features/<name>/` and `server/src/modules/<name>/` (`check:feature-modules` passes).

| AC | Statement | Status | Evidence |
|----|-----------|--------|----------|
| A1 | A workspace member can `POST /api/workspaces/:ws/cards/:cardId/comments` with `{ body }` and gets 201 with `{ id, cardId, body, author: { id, username, displayName }, attachments: [], createdAt }`; `GET` on the same path returns that card's comments oldest first. A non-member, or a card in another workspace or deleted, gets 404. An empty or whitespace body, or one over 5000 characters, gets 400 `{ error }` from zod. | PASS | `RUN_INTEGRATION=1 npm run test --workspace=server -- src/modules/comments` → `Tests 14 passed (14)` @ 3356626e |
| A2 | Creating a comment writes exactly one `card_events` row with `event_type = 'comment_added'` (through `recordActivity`) and publishes a `comment.created` board event with the `cardId`. | PASS | `RUN_INTEGRATION=1 npm run test --workspace=server -- src/modules/comments` → `Tests 14 passed (14)` @ 3356626e |
| A3 | The card detail panel has a Comments section that lists comments (author, relative time, body) and a composer. Sending adds the comment to the list without a reload. A `comment.created` event for the open card refetches the list. The card's activity list describes the event as "commented". | PASS | CommentsSection.test (list/empty/post w/o refetch/error keeps text/Ctrl+Enter/refetch on refreshTick) + cardPanel/ActivityPage 'commented'; npm run test 0, typecheck 0, make check 0 @ 386a2882 |
| A4 | Every card in the board response carries `commentCount`. The card face shows a speech-bubble icon and the count when it is above 0, and nothing when it is 0. | PASS | card-response.test + comments.integration board commentCount 2/0 + CardView.test label; npm run test 0, typecheck 0, make check 0 @ 7f5de84a |

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | Server comments module: table, list/create routes, activity, SSE event | A1, A2 | — | DONE | 3356626e165b3aac1a7bb61d7166f7eb23a8f03e |
| C2 | commentCount in card responses and on the card face | A4 | — | DONE | 7f5de84a2d76e5320e3e53cc8de5813bf4b0f228 |
| C3 | Comments section in the card detail panel, live refresh | A3 | — | DONE | 386a288207f4c190c7a0f23312c065065b09938d |

## Log

- 2026-12-09 ACs frozen (agent, under V's autonomous instruction). Off-ramp note: all five #237 items together need 15 chunks; V chose hotfix-in-loop for the whole epic, so each item gets its own ledger of 2–5 chunks instead of pocket-grinding.

- 2026-12-09 C1 plan reviewed (APPROVED round 1, grade B, 0 CRITICAL, 4 WARNING applied: attachment_ids column dropped until B5; type in new db/types-collab.ts; author leftJoin with author null for deleted users; schema in comments-schemas.ts; card locked inside the transaction; requireWorkspaceMember per route). Plan verbatim:
  ## Chunk A-C1 — Server comments module (Ledger: docs/pocket/hotfix-loop/2026-12-09-issue-237-comments.md)
  
  ACs completed:
  - A1: A workspace member can POST /api/workspaces/:ws/cards/:cardId/comments with { body } and gets 201 with { id, cardId, body, author: { id, username, displayName }, attachments: [], createdAt }; GET on the same path returns that card's comments oldest first. A non-member, or a card in another workspace or deleted, gets 404. An empty or whitespace body, or one over 5000 characters, gets 400 { error } from zod.
  - A2: Creating a comment writes exactly one card_events row with event_type 'comment_added' (through recordActivity) and publishes a 'comment.created' board event with the cardId.
  Cross-cutting X1–X4 (zod via validators/http.ts, recordActivity only, cards table only, features/modules placement).
  
  Plan (5 bullets):
  1. Schema: append to server/src/db/schema.sql `CREATE TABLE IF NOT EXISTS card_comments (id SERIAL PK, card_id INTEGER NOT NULL REFERENCES cards(id) ON DELETE CASCADE, workspace_id INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, author_id INTEGER REFERENCES users(id) ON DELETE SET NULL, body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 5000), attachment_ids INTEGER[] NOT NULL DEFAULT '{}', created_at TIMESTAMPTZ NOT NULL DEFAULT now())` + index (card_id, created_at). Add the `CardComments` Kysely type and `card_comments` key in server/src/db/types.ts. (attachment_ids is stored now so item 2's B5 needs no second migration; this chunk always writes '{}' and returns attachments: [].)
  2. New module server/src/modules/comments/: `comments-data.ts` (listComments(db, workspaceId, cardId) joins users for author, ordered created_at, id; createComment(trx, ...) inserts and returns the serialized row) and `index.ts` exporting `commentsRouter` (Router mergeParams, `requireWorkspaceMember`): GET/POST `/cards/:cardId/comments`. cardId parsed with `positiveIdParam`, body with a zod schema `{ body: z.string().trim().min(1).max(5000) }` through `parseWith` / `sendValidationError`. The card must be a live card of the workspace — reuse `requireBoardCard` from modules/board, newly re-exported from modules/board/index.ts (public API) (board cards only; column-less work items → 404, same as other /cards/* routes). POST runs in one `db.transaction()`: insert comment + `recordActivity(trx, req.user, ws, "comment_added", { cardId, payload: { commentId } })`; after commit `publishEvent(ws, { type: "comment.created", actor: req.user, cardId, workspaceId: ws })` (errors logged, not thrown).
  3. Wiring: add `"comment_added"` to recordActivity's eventType union (server/src/lib/helpers.ts), `"comment.created"` to BoardEventType in server/src/realtime/types.ts and client/src/features/board/boardTypes.ts, mount `api.use("/workspaces/:workspaceId", commentsRouter)` in server/src/routes.ts, add "comments" to FEATURES in scripts/feature-modules/map.mjs.
  4. Tests first: server/src/modules/comments/comments.integration.test.ts (RUN_INTEGRATION=1, real DB, supertest over `api`, mocked realtime + requireAuth like modules/board/cards-mutations.integration.test.ts; creates its own users/workspace/column/card rows with RETURNING). Cases: POST 201 shape; GET oldest-first; exactly one comment_added card_events row with payload.commentId; publishEvent called with type comment.created + cardId; 400 for "", "   ", 5001 chars, missing body; 404 for non-member, foreign-workspace card, soft-deleted card, column-less card. Plus a non-integration unit test `comments-schema.test.ts` for the zod body schema so the default suite covers validation. Run red first, then implement.
  5. Verify: `RUN_INTEGRATION=1 npm run test --workspace=server -- src/modules/comments`, `npm run test`, `npm run typecheck`, `make check` (lint, mutation-routing, event-write-routing, feature-modules, inline-400).
- 2026-12-09 C1 DONE 3356626e165b3aac1a7bb61d7166f7eb23a8f03e. Red first: 6 failed (404, missing module). Verify: comments tests 14 passed; `npm run test` exit 0 (server 1596 passed / 468 skipped, client 1565 passed, guards ok); `npm run typecheck` exit 0; `make check` exit 0; `check:inline-400` exit 0. Feature-module test now pins "comments".

- 2026-12-09 C2 plan reviewed (APPROVED B+; WARNINGs applied (board.test, card-response.integration expectations)). Plan verbatim:
  ## Chunk A-C2 — commentCount in card responses and on the card face (Ledger: docs/pocket/hotfix-loop/2026-12-09-issue-237-comments.md)
  
  AC completed:
  - A4: Every card in the board response carries commentCount. The card face shows a speech-bubble icon and the count when it is above 0, and nothing when it is 0.
  
  Plan (5 bullets):
  1. Server row: add a correlated subquery `sql<number>\`(SELECT count(*)::int FROM card_comments cc WHERE cc.card_id = c.id)\`.as("comment_count")` to the board card select in server/src/modules/board/board.ts and to `selectFullCard` in server/src/modules/board/card-read.ts (used by single-card reads and PATCH responses), so every board-card response path carries it. Index idx_card_comments_card_created (card_id, …) serves the count.
  2. Response: `CardResponseRow` gains optional `comment_count?: number | null`; `buildCardResponse` in server/src/lib/card-response.ts adds `commentCount: row.comment_count ?? 0` (new cards from the create path have 0 and need no query).
  3. Client: `Card` in client/src/features/board/boardTypes.ts gains `commentCount?: number`. `CardBody` in client/src/features/board/CardView.tsx renders, in the bottom meta row next to the due date, a `MessageSquare` (lucide) chip with the count and an accessible label "N comments" (singular "1 comment") when commentCount > 0; the bottom row's render condition includes commentCount > 0; nothing when 0 or undefined. The board already refreshes on every non-handled SSE event (useBoardEventStream → scheduleRefresh), so `comment.created` updates the count with no new client wiring.
  4. Tests first: (a) server/src/lib/card-response.test.ts — buildCardResponse maps comment_count 3 → commentCount 3 and missing → 0 (update any exact-shape expectations that now include commentCount); (b) extend server/src/modules/comments/comments.integration.test.ts — GET /api/workspaces/:ws/board returns commentCount 2 for a card with two comments and 0 for a card without; (c) client/src/features/board/CardView.test.tsx — "2 comments" label and the number shown for commentCount 2; no comment chip for 0 and for undefined.
  5. Verify: focused tests red then green, then /tmp verification (npm run test, typecheck, make check, inline-400) and the comments integration tests.
- 2026-12-09 C2 DONE 7f5de84a2d76e5320e3e53cc8de5813bf4b0f228. DONE: commentCount subquery in board + selectFullCard; MessageSquare chip when >0

- 2026-12-09 C3 plan reviewed (APPROVED B; WARNINGs applied (panel test mocks, composer tests, workspace id from useWorkspace)). Plan verbatim:
  ## Chunk A-C3 — Comments section in the card panel (Ledger: docs/pocket/hotfix-loop/2026-12-09-issue-237-comments.md, AC A3)
  - New client module `client/src/features/comments/` (public API via index.ts): `commentTypes.ts` (CardComment = server CommentResponse), `commentsApi.ts` (`createCommentsApi(request)` → `listCardComments(ws, cardId)` GET, `createCardComment(ws, cardId, body)` POST, userInitiated), `CommentComposer.tsx` (textarea + "Comment" button, disabled while empty/sending, Cmd/Ctrl+Enter submits, shows error text on failure, keeps text on failure) and `CommentsSection.tsx` (props `{workspaceId, cardId, refreshTick}`; fetches on open and whenever refreshTick changes, same stale-tick guard as ActivitySection; list oldest-first with author displayName ("Someone" when null), relative time, body with whitespace-pre-wrap; posting appends the returned comment without waiting for a refetch, de-duped by id). Spread createCommentsApi into `client/src/api.ts`; update the api key list in api.test.ts.
  - Mount `<CommentsSection workspaceId cardId refreshTick/>` in ContextPanelSurface above ActivitySection (board's refreshTick is bumped by the existing SSE fallthrough on `comment.created`, so teammates' comments show live).
  - Activity wording: ActivityEvent.type gains "comment_added"; cardPanel.describeCardEvent → "commented on this card"; describeEvent → `commented on “X”`; ActivityPage style map entry "Commented".
  - Tests first: CommentsSection.test.tsx (lists author/body oldest-first; empty state "No comments yet."; typing + Comment posts and shows the new comment without a second GET; refetches when refreshTick changes; send disabled for blank); cardPanel/describeEvent tests for comment_added; api.test key list. All new files ≤300 lines.
  - Verify: focused client tests, then /tmp/verify.sh (test, typecheck, make check, inline-400).
- 2026-12-09 C3 DONE 386a288207f4c190c7a0f23312c065065b09938d. DONE: client features/comments module mounted above Activity

## Amendments

- none
