# Hotfix Loop — #237 item 2: Inbox threads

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
| B1 | When a comment is created, each workspace member named as `@username` in it gets a `mentioned` notification; each earlier commenter on that card who was not mentioned gets `replied`; each card assignee not already notified gets `commented`. The author is never notified, each recipient gets at most one notification per comment, and each notification has the `cardId` and the comment text (up to 200 characters) as its body, and is pushed on the notification stream. | PASS | comment-notifications.integration (mentioned/replied/commented once each, author/outsider/former member excluded, body 200, push per row, teardown) + parseMentions unit + comments POST emits comment:created; npm run test 0, typecheck 0, make check 0 @ 9ca8b259 |
| B2 | Inbox filter tabs are All, Unread and Mentions; Mentions lists only `mentioned` notifications. The three new types have their own icon and label. | PASS | InboxPage.test Mentions tab (only mentioned, count, empty copy, load more, labels in row+detail, roving focus over 3 tabs) + notificationTypeMeta unit; npm run test 0, typecheck 0, make check 0 @ beac9157 |
| B3 | Choosing a `commented`, `mentioned` or `replied` notification whose card still exists shows that card's comment thread in the detail pane with a composer; sending posts a comment to the card and shows it in the thread. | PASS | InboxPage.test 'InboxPage comment thread (#237)' + CommentsSection error test @ 4714199 |
| B4 | In the comment composer, typing `@` and letters lists matching workspace members (username or display name); choosing one inserts `@username ` at the cursor. | PASS | mentionQuery.test + CommentComposer.test + CommentsSection members tests @ c0124fd |
| B5 | The composer can attach images (assumed: PNG/JPEG, the existing card attachment rules). Each file uploads as an attachment of the card, and the comment saves their ids. The server answers 400 for attachment ids that are not live attachments of that card. The thread shows the comment's image thumbnails. | PASS | comments.integration 'image attachments (#237 B5)' + schema test + CommentsSection/CommentComposer image tests @ b8554a4 |

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | Server: comment notifications (mentioned, replied, commented) | B1 | — | DONE | 9ca8b2597581835e6c577303023a4cb9a7496a42 |
| C2 | Inbox Mentions tab and type meta for the new types | B2 | — | DONE | beac9157682ffd6056dc54910f7d87d0908e2dfd |
| C3 | Thread with composer in the Inbox detail pane | B3 | — | DONE | 4714199 |
| C4 | @mention picker in the composer | B4 | — | DONE | c0124fd |
| C5 | Image attachments on comments | B5 | — | DONE | b8554a4 |

## Log

- 2026-12-09 ACs frozen (agent).

- 2026-12-09 C1 plan reviewed (rev1 CHANGES_REQUIRED (mention regex); rev2 APPROVED A-). Plan verbatim:
  ## Chunk B-C1 — Comment notifications: mentioned, replied, commented (Ledger: docs/pocket/hotfix-loop/2026-12-09-issue-237-inbox-threads.md, AC B1) — rev 2
  - `events.ts`: add `EVENTS.COMMENT_CREATED = "comment:created"`. Comments POST (modules/comments/index.ts), after the transaction commits, emits it on `domainBus` with `actorId`, `workspaceId` and payload `{ cardId, cardTitle, commentId, body, actorDisplayName }` (cardTitle from the locked `requireBoardCard` row). Fire-and-forget like the other card events.
  - New `server/src/modules/notifications/comment-notifications.ts`: `parseMentions(body)` = lowercase, de-duplicated names from `/(^|[^\w@])@([A-Za-z0-9_]+)/g` (usernames are `^[a-z0-9_]{3,32}$` and stored lowercase, so trailing `.`/`-` is punctuation; `a@b` email text does not match). `notifyCommentRecipients(event, deps)` returns a Promise; deps `{ insert, push }` come from service.ts, which registers `(e) => void notifyCommentRecipients(e, {...})` in `initNotificationService` and removes it in the teardown. Every recipient set is joined through `workspace_members` for this workspace (former members and outsiders never notified). Recipients in priority order, each user once, the author never:
    1. `mentioned`: members whose `lower(username)` is in the parsed list (query skipped when the list is empty).
    2. `replied`: distinct authors of earlier comments on the card (`id < commentId`).
    3. `commented`: the card's assignees.
    Each step is its own query with its own error handling, so one failure doesn't drop the others. Titles "<Actor> mentioned you on '<card>'", "<Actor> replied on '<card>'", "<Actor> commented on '<card>'"; body = `Array.from(text).slice(0, 200).join("")`; cardId, actorId, boardId = workspaceId. Each inserted row is pushed once.
  - Tests first:
    - `comment-notifications.test.ts` (unit): parseMentions — "Thanks @Bob." → ["bob"], "@bob-" → ["bob"], duplicates collapse, "mail a@b.com" → [], start of string.
    - `comment-notifications.integration.test.ts` (RUN_INTEGRATION, BASE=2390, shared collab fixture + fixed extra users base*10+3..6 with lowercase usernames, ON CONFLICT DO NOTHING; one of them a former member who commented then had their membership removed): through `initNotificationService` + `registerPush(spy)` + `domainBus.emit(EVENTS.COMMENT_CREATED, …)` after inserting real comments/assignees, `vi.waitFor` real `notifications` rows: mention → `mentioned`; earlier commenter → `replied`; assignee → `commented`; a mentioned earlier commenter gets only `mentioned`; author, outsider mention, former member get nothing; body truncated to 200; cardId set; push spy called once per row; after teardown no rows are created.
    - comments integration: POST emits `comment:created` with the payload (domainBus listener spy).
  - Verify: focused + RUN_INTEGRATION for notifications and comments, then /tmp/verify.sh.
- 2026-12-09 C1 DONE 9ca8b2597581835e6c577303023a4cb9a7496a42. DONE: notifications/comment-notifications.ts wired via domainBus COMMENT_CREATED

- 2026-12-09 C2 plan reviewed (APPROVED B+; WARNINGs applied (barrel exports, Load more on every tab, roving test rewritten)). Plan verbatim:
  ## Chunk B-C2 — Inbox Mentions tab and type meta for comment notifications (Ledger: docs/pocket/hotfix-loop/2026-12-09-issue-237-inbox-threads.md, AC B2)
  - `notificationTypes.ts`: AppNotificationType gains "commented" | "mentioned" | "replied".
  - `InboxNotificationItem.tsx` TYPE_META gains a `label` for every type (Indonesian, matching the page: Penugasan, Tenggat diubah, Pengingat tenggat, Sambutan, Anggota baru, Peringatan sistem, Komentar, Mention, Balasan; fallback "Notifikasi") and entries for the new types: commented → MessageSquare (info tint), mentioned → AtSign (primary tint), replied → Reply (accent tint). The row exposes the label (visually as a small tag under the title, so the type is readable without the icon) and the detail pane shows the same label tag beside the read pill.
  - `InboxFilterTabs.tsx`: InboxFilter = "all" | "unread" | "mentions"; ORDER gains "mentions" (roving focus covers 3 tabs); new `mentionCount` prop; tab "Mention" after "Belum dibaca". Export a small `inboxFilterMatches(filter, n)` (all → true, unread → readAt null, mentions → type "mentioned") and `INBOX_EMPTY_COPY` per filter (unread keeps today's text; mentions: "Belum ada mention" / "Saat seseorang menyebut @kamu di komentar, notifikasinya muncul di sini."), so InboxPage (279 lines) stays under 300.
  - `InboxPage.tsx`: `visible` uses `inboxFilterMatches`; passes `mentionCount = notifications.filter(type === "mentioned").length`; filtered empty state uses `INBOX_EMPTY_COPY[filter]`.
  - Tests first (InboxPage.test.tsx and a new InboxNotificationItem/notificationTypeMeta unit test): three tabs, Mentions lists only `mentioned` rows and shows its count, empty Mentions copy, roving focus End lands on Mentions; each new type renders its label ("Komentar", "Mention", "Balasan") and a distinct icon from the fallback (assert via `notificationTypeMeta(t).icon !== fallback` and labels unique). Existing tests that assert two tabs updated. Verify with /tmp/verify.sh.
- 2026-12-09 C2 DONE beac9157682ffd6056dc54910f7d87d0908e2dfd. DONE: Mention tab + per-type labels

- 2026-12-09 C3 plan reviewed (APPROVED B+, no CRITICAL; applied W1 key per notification, W2 default api mock, W3 error reset). Plan verbatim:
  ## Chunk B-C3 — Comment thread with composer in the Inbox detail pane (Ledger: docs/pocket/hotfix-loop/2026-12-09-issue-237-inbox-threads.md, AC B3)
  - `InboxDetailPane.tsx`: when `n.type` is `commented`, `mentioned` or `replied`, `n.cardId != null` and `!n.sourceDeleted`, render `<CommentsSection cardId={n.cardId} refreshTick={0} key={n.cardId} />` (imported from the `../comments` barrel) below the body and above "Buka kartu". Other types stay read-only. Update the component doc comment (it currently says "No compose or reply").
  - `CommentsSection.tsx`: a failed list fetch (e.g. the card is no longer a board card → 404) currently leaves "Loading comments..." forever; show "Couldn't load comments." instead and hide the composer in that state. Behaviour on the card panel is otherwise unchanged.
  - The inbox is workspace-scoped and CommentsSection takes the workspace from `useWorkspace()` (AppLayout provides it on /inbox; confirm), so posting goes to the same `/workspaces/:ws/cards/:cardId/comments` API; the posted comment appears in the thread from the POST reply.
  - Tests first: InboxPage.test.tsx (mock `../api` listCardComments/createCardComment and `../shared/WorkspaceContext`): selecting a `mentioned` notification shows the card's thread (author + body) and a composer; sending posts `(ws, cardId, body)` and the new comment shows in the thread; a `card_assigned` notification shows no thread; a `replied` notification with sourceDeleted shows no thread. CommentsSection.test: failed fetch shows the error text and no composer.
  - Verify: focused client tests, then /tmp/verify.sh.
- 2026-12-09 C3 DONE 4714199. verify.sh all EXIT 0 (server 1615, client 1592)

- 2026-12-09 C4 plan reviewed (APPROVED B+, no CRITICAL; applied W1 Escape stopPropagation with window-listener test, W2 Ctrl+Enter first, IME skip, keys only while open). Plan verbatim:
  # B-C4: @mention picker in the comment composer (issue #237, AC B4)
  
  AC B4: In the comment composer, typing `@` and letters lists matching workspace members (username or display name); choosing one inserts `@username ` at the cursor.
  
  ## Scope (client only, features/comments)
  1. `features/comments/mentionQuery.ts` (pure):
     - `activeMention(text, caret)` -> `{ start, query } | null`. Looks at text before the caret for `(^|[^\w@])@([A-Za-z0-9_]*)$` (same token rule as the server's `parseMentions`). `start` = index of the `@`.
     - `matchMembers(members, query, limit = 5)`: case-insensitive; username startsWith query OR displayName contains query; usernames that start with the query sort first; empty query = first `limit` members.
     - `insertMention(text, mention, caret, username)` -> `{ text, caret }`: replaces `@query` with `@username ` and puts the caret after the space.
  2. `features/comments/MentionPicker.tsx`: `role="listbox"` `aria-label="Mention someone"`, options `role="option"` with `id`, `aria-selected`, display name + `@username`. `onMouseDown` preventDefault then choose (so the textarea keeps focus).
  3. `CommentComposer` gets an optional `members?: MentionCandidate[]` prop (`{userId, username, displayName}`; WorkspaceMember fits). Tracks the caret (onChange / onSelect / onKeyUp via `selectionStart`). While a mention is active and matches exist: show the picker under the textarea; textarea gets `aria-autocomplete="list"`, `aria-controls`, `aria-expanded`, `aria-activedescendant`. Keys while open: ArrowDown/ArrowUp move (wrap), Enter or Tab choose (no send, no newline), Escape closes (stays closed until the token changes). Cmd/Ctrl+Enter still sends. After choosing, set the textarea value and move the caret with `setSelectionRange` in a layout effect / rAF.
  4. `CommentsSection` loads members once per workspace with the existing `api.getWorkspaceMembers(ws)` and passes `members`. Failure -> `[]` (picker just doesn't appear; log a warning). Stale guard on workspace.
  No server change: the server already parses `@username` and notifies members.
  
  ## Tests first
  - `mentionQuery.test.ts`: active token at caret (start of text, after a space, none inside `a@b` emails, none after the caret moves past a space), empty query, matching by username prefix and display name, ordering, limit, insertion mid-text with caret.
  - `CommentComposer.test.tsx` (new): typing `hi @si` (caret at end) shows a listbox with Sinta and not Budi; ArrowDown + Enter (or click) inserts `hi @sinta ` and does not call onSubmit; Escape closes the list; with no members prop nothing shows; Cmd+Enter still sends.
  - `CommentsSection.test.tsx`: members come from `getWorkspaceMembers(7)` and typing `@` lists them; getWorkspaceMembers failure still renders the composer.
  - InboxPage.test api mock: add `getWorkspaceMembers` default `{members: []}`.
  
  ## Defaults
  - Up to 5 suggestions; the current user is not filtered out (server already skips self-notifications).
  - English copy, like the rest of the comments section.
  
  Files stay under 300 lines.
- 2026-12-09 C4 DONE c0124fd. verify.sh all EXIT 0 (server 1615, client 1604)

- 2026-12-09 C5 plan reviewed (APPROVED B, no CRITICAL; applied W1 skip empty in(), W2 409 keeps draft, W3 reuse uploaded ids on retry, W4 limit exported via board index, W5 match id+card). Plan verbatim:
  # B-C5: image attachments on comments (issue #237, AC B5)
  
  AC B5: The composer can attach images (assumed: PNG/JPEG, the existing card attachment rules). Each file uploads as an attachment of the card, and the comment saves their ids. The server answers 400 for attachment ids that are not live attachments of that card. The thread shows the comment's image thumbnails.
  
  ## Server
  1. schema.sql: `ALTER TABLE card_comments ADD COLUMN IF NOT EXISTS attachment_ids INTEGER[] NOT NULL DEFAULT '{}';` (idempotent). `types-collab.ts` CardComments gains `attachment_ids: Generated<number[]>`.
  2. comments-schemas.ts: `attachmentIds` optional array of positive ints, max 3 (MAX_ATTACHMENT_COUNT), unique (refine "attachmentIds must be unique"), default []. Body stays required (DB CHECK 1..5000): image-only comments are out of scope (default, noted in PR).
  3. comments-data.ts:
     - `createComment` takes `attachmentIds`; before insert, selects `attachments` rows with `id in ids and card_id = cardId`; if the count differs, returns `{ invalidAttachments: true }` (route answers 400 via `sendValidationError(res, { error: "attachmentIds must be images on this card" })`). Runs inside the existing transaction with the card locked.
     - `serialize` returns `attachments: CardAttachmentResponse[]`: list/create load the referenced rows in one query (`id in all ids and card_id in card ids`, card in workspace) and map with `mapAttachmentResponse`, keeping the comment's id order and dropping ids whose attachment was deleted since.
     - board/index.ts exports `mapAttachmentResponse` (public API; no deep import).
  4. domain event / notifications unchanged.
  
  ## Client
  5. commentTypes: `attachments: CardAttachment[]` (from `../../types`). commentsApi `createCardComment(ws, cardId, body, attachmentIds: number[] = [])` sends `{ body, attachmentIds }` only adds the key when non-empty.
  6. `features/comments/CommentImagePicker.tsx`: hidden `<input type="file" accept="image/png,image/jpeg" multiple>` behind an "Add image" button (aria-label "Attach image"); prepares each file with `prepareImageAttachment` (shared/imageAttachments); shows pending images as chips with "Remove <name>"; invalid files show their validation message (role=alert); at most 3.
  7. CommentComposer: `onSubmit(body, images: PreparedImagePair[])`; renders the picker; clears images after a successful send, keeps them on failure.
  8. CommentsSection.post: if images, `api.uploadCardAttachments(ws, cardId, images)`, then `createCardComment(ws, cardId, body, response.attachments.map(a => a.id))`. When the upload accepted fewer than requested (card limit is 3 images), the comment still posts with what was accepted and the server's `message` shows under the composer (role=status). Thread items render thumbnails: `<a href={originalUrl} target="_blank" rel="noreferrer"><img src={thumbnailUrl} alt="Image N from <author>" /></a>`.
  
  ## Tests first
  - comments-schemas.test: attachmentIds default [], rejects non-int/zero/duplicates/more than 3.
  - comments.integration.test (RUN_INTEGRATION=1, BASE 2370): insert two attachment rows directly (fake paths) on the card; POST with their ids returns attachments in id order with thumbnail URLs; GET lists them; an id from another card → 400 and no comment saved; after deleting one attachment row, GET drops it.
  - CommentsSection.test: comment with attachments shows `img` with alt and the thumbnail src; posting with images calls uploadCardAttachments then createCardComment with the accepted ids; partial upload shows the message.
  - CommentComposer.test: choosing a file (mock `../../shared/imageAttachments` prepareImageAttachment) shows a chip and Remove clears it; onSubmit receives the pairs; an invalid file shows its error.
  - Existing api.test key list unchanged (no new API key).
  
  ## Known limit (to say in the PR)
  Comment images count toward the card's existing 3-image limit, because they are card attachments, per the AC. Lifting that limit is a separate decision.
- 2026-12-09 C5 DONE b8554a4. verify.sh all EXIT 0 (server 1623, client 1611) + RUN_INTEGRATION comments/attachments pass

## Amendments

- 2026-12-09, PR #250 follow-up ("Tambah shot fitur baru"): the UI screenshots workflow adds a CI-only teammate (`sinta`) to the demo workspace, and `scripts/ui-screenshots-collab.mjs` seeds through the API a card with a checklist and a mention thread plus a project with dated items and two milestones, then shoots the card detail, the inbox mention thread and the timeline. Plan reviewed (CRITICAL: a seeding error must not drop the manifest; fixed with per-unit try/catch). Tests first: `ui-screenshots-collab.test.mjs` keeps every seeded date inside the timeline window for any weekday. The teammate SQL step and every seeding call were run against a scratch copy of a freshly seeded database (all expected statuses, exactly one mention notification for demo). The shots themselves are checked in the PR comment.
