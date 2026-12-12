# Hotfix Loop — #269: Add GitHub issue sync from a repository to a workspace board

- Issue: https://github.com/rfxlamia/camel/issues/269
- Branch: feat/269-github-issue-sync
- Baseline SHA: fbc2f83 (origin/main, 2026-12-12)
- Education: implement-by-agent (no `## Pocket Education` heading in CLAUDE.md)
- Sync: off (no progress comment on #269)
- Pacing: batch (2026-12-12, V: "Lanjut sampai habis" — C2 to C6 without stopping; stop on BLOCKED, surviving CRITICAL, new chunk or AC change; still ask before push and PR)
- Approach (maintainer decision 2026-12-12, V: "GitHub App"): reuse the existing Camel GitHub App (already used for GitHub login). One App-wide webhook, secret in server env `GITHUB_WEBHOOK_SECRET`. No GitHub token stored by this feature; connect checks repo access with the admin's own GitHub login token. Backfill, labels, assignees and Board → GitHub are out of scope.

## Acceptance Criteria (frozen 2026-12-12)

Source: issue #269 "Acceptance Criteria" (AC1–AC4) and the maintainer's standing dev rule "setidaknya ada e2e test" (AC5).

| AC | Statement | Status | Evidence |
|----|-----------|--------|----------|
| AC1 | A workspace owner/admin can connect one GitHub repository (`owner/repo`) to the workspace from workspace settings and disconnect it again. Connect succeeds only when the admin's linked GitHub account can read the repo; a plain member gets 403. After disconnect, webhooks for that repo create or move nothing in the workspace. | PASS (C4+C5) | API: `connection-route.integration.test.ts` (connect needs a readable repo, member 403, disconnect then `opened`/`closed` change nothing); UI: `GithubSyncSection.test.tsx` (owner/admin connect + confirmed disconnect, member sees status only) |
| AC2 | Given a connected repo, a signed `issues` `opened` webhook creates exactly one card in the workspace's first non-done column, with the issue title, the issue body, and a link to the issue URL, recorded through `recordActivity()`. | PASS (C2) | `issue-opened.integration.test.ts` "creates one card in the first open column…" (column, title, body, link line, `card_events` create by connecting user, one `card.created`); link = URL as text in the description (see C2 log) |
| AC3 | A signed `issues` `closed` webhook moves the linked card to the first done column (`is_done`), and `reopened` moves it back to the first non-done column, each recorded through `recordActivity()`. | PASS (C3) | `issue-state.integration.test.ts` "moves the card to the first done column when the issue closes" and "…back to the first open column when the issue reopens" (column, `done_at`, `card_events` `move` by the connecting user, `card.moved`) |
| AC4 | The same delivery (`X-GitHub-Delivery`) sent twice creates one card, and a second `opened` for the same issue never creates a second card. A request with a missing or wrong `X-Hub-Signature-256` gets 401 and changes nothing. | PASS (C2) | `issue-opened.integration.test.ts` "never creates a second card for the same issue" (same delivery → `{duplicate:true}`, new delivery → still one card); 401 cases in `webhook-route.test.ts` (db stub fails if touched) |
| AC5 | At least one e2e test: a signed webhook for a connected repo makes the new card visible on the board in a browser (`scripts/e2e/*.e2e.mjs`, runs in CI `ui-screenshots`). | PASS (C6, CI run 48937410385) | `scripts/e2e/github-sync.e2e.mjs` in CI `ui-screenshots` (signed `opened` → `{ok:true}`, same delivery → `{duplicate:true}`, card title visible on /board, Settings shows the repo); browsers can't download in the thread container, so the first CI run on the PR is the browser evidence. Local smoke without a browser passed (see C6 DONE). |

Assumed defaults (not maintainer-stated): one repo per workspace; connect needs read access only; card actor = admin who connected; no non-done column → skip with log; no done column on close → card stays; deleting the connecting admin's account removes the connection (connected_by CASCADE).

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | Tables + webhook receiver: raw body, HMAC verify, delivery dedup in one transaction | — | AC2, AC4 | DONE | 4f74aa2 |
| C2 | `issues.opened` → card + issue link + activity + realtime | AC2, AC4 | — | DONE | 9c6099c |
| C3 | `issues.closed` / `reopened` → move card | AC3 | — | DONE | 04506f5 |
| C4 | Connect / disconnect API with GitHub access check | — | AC1 | DONE | a00d6ac |
| C5 | Workspace settings UI: connect / disconnect | AC1 | — | DONE | d6022eb |
| C6 | e2e + App setup notes (env, App permissions) | AC5 | — | DONE | fe882d4 |

Coverage: AC1 ← C4 → C5 · AC2 ← C1 → C2 · AC3 → C3 · AC4 ← C1 → C2 · AC5 → C6

## Log

- 2026-12-12 C1 plan reviewed (APPROVED round 1, 0 CRITICAL, 6 WARNING applied). Plan as executed:
  - Schema: append idempotent DDL to `server/src/db/schema.sql` for `github_repo_connections` (workspace_id UNIQUE FK CASCADE, repo_id BIGINT, repo_full_name, connected_by NOT NULL FK users CASCADE, created_at; index repo_id), `github_issue_cards` (PK connection_id+issue_number, card_id FK cards CASCADE), `github_webhook_deliveries` (delivery_id PK, event, received_at); `GithubTables` in new `db/types-github.ts` merged into `DB` (types.ts stays ≤300 lines). Test: `src/db/github-schema.integration.test.ts` on the attachment-schema pattern (applies twice, one connection per workspace, no repeat issue per connection, card/connection delete removes links).
  - Config `GITHUB_WEBHOOK_SECRET` (optional) + `.env.example`; module `server/src/modules/github/` with `index.ts` public API, `webhook-signature.ts` (`sha256=` prefix, Buffer length check, `timingSafeEqual`), `webhook-route.ts` factory `createGithubWebhookHandler({ db, secret, handlers })` and `mountGithubWebhook(app, deps)`; `github` added to FEATURES.
  - Route: `mountGithubWebhook` in `index.ts` before `express.json()` with `express.raw({ type: "application/json", limit: "1mb" })`. Secret unset → 503; body not a Buffer or bad/missing signature → 401; `X-GitHub-Delivery` checked with zod `parseWith`, bad JSON → 400 via `sendValidationError`; event with no handler → 200 `{ ignored: true }` and no write; handled event → one transaction: insert delivery ON CONFLICT DO NOTHING (conflict → 200 `{ duplicate: true }`), run handler; handler error caught locally → log + 500, transaction rolled back.
  - Tests first: `webhook-signature.test.ts`; non-gated `webhook-route.test.ts` (supertest, app mounts route then `express.json()` and CSRF like index.ts, db stub that fails if touched) for 503/401/400/ignored; `webhook-route.integration.test.ts` (RUN_INTEGRATION) for handled → one delivery row, duplicate, throwing handler → 500 + no row.
  - Verify: the three files, full `npm run test`, `npm run typecheck`, `npm run lint`, `make check`.
- 2026-12-12 C1 DONE 4f74aa2. Tests seen failing first (module missing, tables missing). Verify:
  - `npm run test --workspace=server -- src/modules/github/webhook-signature.test.ts src/modules/github/webhook-route.test.ts` → Test Files 2 passed, Tests 13 passed
  - `RUN_INTEGRATION=1 npm run test --workspace=server -- src/db/github-schema.integration.test.ts src/modules/github/webhook-route.integration.test.ts` → Test Files 2 passed, Tests 3 passed
  - `npm run test` → exit 0 (server 1677 passed / 509 skipped, client 2164 passed, guards 41 pass, feature-modules 156 pass; feature list test updated for `github`)
  - `npm run typecheck` exit 0, `npm run lint` clean, `make check` exit 0
  - ACs: 0/5 PASS (C1 is enabling). Next: C2.
- 2026-12-12 C2 plan round 1 BLOCKED (1 CRITICAL: title/description not clamped to `MAX_LENGTHS`). Round 2 APPROVED (0 CRITICAL, 2 WARNING applied). Plan as executed:
  - `modules/github/issue-payload.ts`: `parseIssuesPayload` (zod; invalid → null) and `buildIssueCardText` → `{ title, description }` clamped to `MAX_LENGTHS` (title trimmed and cut, empty → `Issue #<n>`; description = body + blank line + `GitHub issue: <html_url>`, an over-long body is cut and marked `(truncated)` so the link line always survives; null body → the link line alone). Unit test first.
  - `modules/github/issue-opened.ts` `handleIssuesEvent`: action ≠ `opened` or unparsable → no-op. Per connection of `repository.id` (joined to the connecting user and workspace name): existing link row → skip; `firstNonDoneColumnId(getHumanColumns)` none → log + skip; card via `allocateCardIdentity` + board append position; link row; `recordActivity("create", { cardTitle, source: "github", issueNumber })`; `ctx.afterCommit` publishes `card.created` with the key from `derivePrefix`/`formatKey`.
  - Route: `GithubWebhookContext.afterCommit(fn)`; callbacks run after commit, not for duplicates or rollbacks, each wrapped and logged, and the response is sent after them (review W1: same order as the board's create, deterministic tests).
  - Assumed defaults: WIP limit not enforced for synced cards; column's signable signer not auto-assigned; one failing connection rolls back the delivery for all connections of that repo; a concurrent second `opened` hits the link PK → 500, card rolled back; AC2's "link to the issue URL" = the URL as text in the card description, because descriptions render as plain text (review W2, interpretation, not maintainer-stated).
  - Tests: `issue-payload.test.ts`; `issue-opened.integration.test.ts` (isolated workspace, random repo_id, realtime mocked); afterCommit cases in `webhook-route.integration.test.ts`.
- 2026-12-12 C2 DONE. Tests seen failing first (module missing; 0 cards; afterCommit not on context). Verify:
  - `npm run test --workspace=server -- src/modules/github/issue-payload.test.ts src/modules/github/webhook-route.test.ts src/modules/github/webhook-signature.test.ts` → Test Files 3 passed, Tests 20 passed
  - `RUN_INTEGRATION=1 npm run test --workspace=server -- src/modules/github/issue-opened.integration.test.ts src/modules/github/webhook-route.integration.test.ts src/db/github-schema.integration.test.ts` → Test Files 3 passed, Tests 12 passed
  - `npm run test` → exit 0 (server 1684 passed / 518 skipped, client 2164 passed, guards 41 pass, feature-modules 156 pass)
  - `npm run typecheck` exit 0, `npm run lint` exit 0, `make check` exit 0
  - ACs: AC2 PASS, AC4 PASS (2/5). Next: C3.
- 2026-12-12 C3 plan reviewed (APPROVED round 1, 0 CRITICAL, 2 WARNING applied). Plan as executed:
  - `issue-connections.ts` holds `connectionsForRepo` + `Connection` (moved from issue-opened.ts); `issues-event.ts` `handleIssuesEvent` dispatches `opened` → create (C2), `closed` → move to the first done column, `reopened` → move to the first non-done column, anything else → no-op.
  - `issue-state.ts` `moveIssueCard`: linked, not-deleted card (selects `column_id`, `key_number`) → none → skip; guard (W1): `closed` skips when the card already sits in a done column, `reopened` skips when it already sits in an open column, so a hand-placed card is not pulled around and redundant events write nothing; otherwise `applyBoardCardStatusChange` with the status id for slot `done` / `backlog` (moves, sets status, started_at/done_at, signer, version, `move` activity). Ok → afterCommit publishes `card.moved` with `{ key }` and emits `CARD_ASSIGNED` when a signer was added (tracker route precedent). `unmappable` / `not_found` / `invalid_status` → warn + skip.
  - W2: `applyBoardCardStatusChange` gains an optional `enforceWip` (default true); sync moves pass `false`, same stance as C2's create, so a reopen always meets AC3.
  - Assumed defaults: WIP limit not enforced for synced moves (as for create); no done column on close → card stays; closed/reopened ordering is not guaranteed by GitHub, the last delivery to commit wins.
  - Tests: shared `issue-test-fixture.ts` (plain functions taking a workspace id) used by issue-opened and the new `issue-state.integration.test.ts`: close → first done column, `done_at` set, `move` by the connecting user, `card.moved`; reopen → first open column, `done_at` NULL, `move`; second `closed` with a new delivery id → one `move`, no `update`; `reopened` for a card already hand-moved to Doing → stays in Doing; no done column → stays, 200; unlinked issue → nothing; reopen into a WIP-full open column → still moves.
- 2026-12-12 C3 DONE. Tests seen failing first (3 of 7: no move on close/reopen). Verify:
  - `RUN_INTEGRATION=1 npm run test --workspace=server -- src/modules/github/issue-state.integration.test.ts src/modules/github/issue-opened.integration.test.ts src/modules/github/webhook-route.integration.test.ts src/db/github-schema.integration.test.ts src/core/board-card-status-change.test.ts` → Test Files 5 passed, Tests 26 passed
  - `npm run test --workspace=server -- src/modules/github/issue-payload.test.ts src/modules/github/webhook-route.test.ts src/modules/github/webhook-signature.test.ts` → Tests 20 passed
  - `npm run test` → exit 0 (server 1684 passed / 525 skipped, client 2164 passed, guards 41 pass, feature-modules 156 pass)
  - `npm run typecheck` exit 0, `npm run lint` exit 0, `make check` exit 0
  - ACs: AC2, AC3, AC4 PASS (3/5). Next: C4.
- 2026-12-12 C4 plan reviewed (APPROVED round 1, 0 CRITICAL, 5 WARNING applied). Plan as executed:
  - `modules/auth/github-token.ts` `getGithubAccessToken(userId)`: Better Auth `getAccessToken` (provider `github`, refreshes an expiring GitHub App user token) → `{ ok, token }` | `not_linked` (no account / provider off / empty token) | `reauth` (refresh failed). Exported from the auth index; injected into the router (W1).
  - `modules/github/github-repo-access.ts` `fetchGithubRepo(token, fullName, fetchFn = fetch)`: `GET /repos/{owner}/{repo}` with a 10 s timeout (W3); 200 → `{ repoId, fullName }`; 404/403 → `no_access`; 401 → `token_expired`; other → throws.
  - `modules/github/connection-route.ts` at `/workspaces/:workspaceId/github` (`requireWorkspaceMember`): `GET` any member → `{ connection }`; `PUT { repo }` (zod) and `DELETE` need owner/admin via `checkCanEditSettings` (403); not linked → 409 `github_not_linked`; reauth/expired → 409 `github_reauth_required`; no access → 422 `github_repo_unreadable` whose message says to install the Camel GitHub App on the repo (W2). GitHub is called before the transaction. Connect upserts on workspace_id (keeps id; drops issue links when the repo changed) + `github_repo_connected` activity; disconnect deletes (links cascade) + `github_repo_disconnected` activity only when a row existed.
  - `connectionsForRepo` joins `workspace_members` on the connecting user, so a connection whose admin left creates or moves nothing.
  - Assumed defaults: read access is enough; replacing the repo drops the old repo's links; connecting does not check the App installation for public repos (C6 notes); activity labels for the two new events land in C5 (W5: `describeEvent` + `TYPE_META`).
  - Tests: `github-token.test.ts`, `github-repo-access.test.ts` (injected fetch); `connection-route.integration.test.ts` incl. the 409 reauth case (W4), disconnect then `opened` and `closed` change nothing, empty disconnect writes no activity, removed admin → nothing.
- 2026-12-12 C4 DONE. Tests seen failing first (modules missing; `createGithubConnectionRouter is not a function`). Verify:
  - `npm run test --workspace=server -- src/modules/auth/github-token.test.ts src/modules/github/github-repo-access.test.ts src/modules/github/issue-payload.test.ts src/modules/github/webhook-route.test.ts src/modules/github/webhook-signature.test.ts` → Tests 28 passed
  - `RUN_INTEGRATION=1 npm run test --workspace=server -- src/modules/github/connection-route.integration.test.ts src/modules/github/issue-state.integration.test.ts src/modules/github/issue-opened.integration.test.ts src/modules/github/webhook-route.integration.test.ts src/db/github-schema.integration.test.ts` → Test Files 5 passed, Tests 30 passed
  - `npm run test` → exit 0 (server 1692 passed / 536 skipped, client 2164 passed, guards 41 pass, feature-modules 156 pass)
  - `npm run typecheck` exit 0, `npm run lint` exit 0, `make check` exit 0
  - ACs: AC2, AC3, AC4 PASS; AC1 API half done (connect/disconnect, member 403, readable-repo check, nothing after disconnect), UI half in C5. Next: C5.
- 2026-12-12 C5 plan reviewed (APPROVED round 1, 0 CRITICAL, 4 WARNING applied). Plan as executed:
  - `settingsApi.ts`: `getGithubConnection`, `connectGithubRepo`, `disconnectGithubRepo`; `GithubConnection` type in settingsTypes.ts.
  - `GithubSyncSection.tsx` (settings index, mounted in SettingsPage after WorkspaceIdentitySection): loads the connection with an ignore guard on workspace switch and shows nothing until loaded (W2); status line + what syncs + install-the-App hint; owner/admin with no connection get the `owner/repo` input + Connect (trimmed), with a connection only Disconnect behind `ConfirmActionDialog` (W3, no silent replace); members see the status only; shared atom classes; errors toast the server message.
  - Activity: `ActivityEvent.type` gains the two github types, `describeEvent` cases, `TYPE_META` entries.
  - Tests: `GithubSyncSection.test.tsx` (member sees status, no textbox/Connect/Disconnect by name (W4); admin connects trimmed repo; 422 toast; admin with connection sees Disconnect and no input; confirmed disconnect); two describeEvent cases in ActivityPage.test.tsx; AppLayout.test.tsx stubs `getGithubConnection` (W1).
- 2026-12-12 C5 DONE. Tests seen failing first (`GithubSyncSection` missing; describeEvent fell to "changed …"). During verify the section looped when `useShowToast` returned a new function each render (AppLayout's mock), so the load effect depends only on the workspace id and reads the toast through a ref. `api.test.ts` key list gains the three new methods. Verify:
  - `npm run test --workspace=client -- src/features/settings/GithubSyncSection.test.tsx src/pages/ActivityPage.test.tsx src/layout/AppLayout.test.tsx` → Test Files 3 passed, Tests 47 passed
  - `npm run test` → exit 0 (server 1692 passed / 536 skipped, client 2169 passed)
  - `npm run typecheck` exit 0, `npm run lint` exit 0, `make check` exit 0
  - ACs: AC1, AC2, AC3, AC4 PASS (4/5). Next: C6.
- 2026-12-12 C6 plan reviewed (round 1 BLOCKED: issue number from `Date.now()` overflows the INTEGER column → 500; warnings: JSON content-type, fail in CI when the secret is missing, skip must not launch the browser. Round 2 APPROVED, 0 CRITICAL, 0 WARNING). Plan as executed:
  - `issue-payload.ts` caps `issue.number` at 2147483647, so a larger number is ignored (200 no-op) instead of a 500.
  - `scripts/e2e/github-sync.e2e.mjs`: describe skipped when `GITHUB_WEBHOOK_SECRET` is unset outside CI, and `before` fails in CI without it; Node `fetch` sends the exact signed JSON string; random issue number below 2^31 and random title suffix; opened → `{ok:true}`, same delivery → `{duplicate:true}`, card title visible on /board; /settings shows "Connected to camel-e2e/issue-sync by".
  - `ui-screenshots.yml`: job env `GITHUB_WEBHOOK_SECRET` (throwaway) and `GITHUB_E2E_REPO_ID`; new step after the screenshots and before the e2e inserts the demo workspace's connection row with a count check (CI database only).
  - README: `GITHUB_WEBHOOK_SECRET` env row and a "GitHub issue sync (optional)" section (Issues read permission + Issues event, webhook URL and secret, install the App on each repo incl. private ones, owner/admin connects in Settings, redeliver from the App's Advanced tab).
- 2026-12-12 C6 DONE. Test seen failing first (`ignores an issue number too large for the database`). Verify:
  - `npm run test --workspace=server -- src/modules/github/issue-payload.test.ts` → Tests 8 passed
  - `node --check scripts/e2e/github-sync.e2e.mjs` ok; `node --test scripts/e2e/github-sync.e2e.mjs` without the secret and without CI → `# SKIP GITHUB_WEBHOOK_SECRET unset`
  - The workflow's insert SQL run against the local DB → 1 row; local server started with a secret, signed webhooks sent with the e2e's signing code: opened `{ok:true}`, same delivery `{duplicate:true}`, closed `{ok:true}` with the card in Done, issue number 2^31 `{ok:true}` with nothing created; test rows deleted afterwards
  - `npm run test` → exit 0 (server 1693 passed / 536 skipped, client 2169 passed); `npm run typecheck` exit 0, `npm run lint` exit 0, `make check` exit 0; workflow YAML parses
  - ACs: AC1–AC4 PASS, AC5 written and waiting on the first CI run of `ui-screenshots`. Next: closing gate.
- 2026-12-12 Closing gate on HEAD fe882d4. Re-verify: `RUN_INTEGRATION=1 npm run test --workspace=server -- src/modules/github src/db/github-schema.integration.test.ts src/modules/auth/github-token.test.ts src/core/board-card-status-change.test.ts` → Test Files 11 passed, Tests 66 passed; `npm run test --workspace=client -- src/features/settings/GithubSyncSection.test.tsx src/pages/ActivityPage.test.tsx` → Tests 9 passed. Independent AC audit: AC1–AC4 PASS, AC5 PASS by reading (waiting on CI), 0 CRITICAL, 0 WARNING; AUDIT: PASS. Follow-ups noted, not in scope: prune `github_webhook_deliveries`; `issue-opened.ts` repeats the board's card insert.
- 2026-12-12 C7 (PR #273 review fixes). The review bot raised two findings; both were checked against the code and are real. Plan reviewed: APPROVED round 1, 0 CRITICAL, 2 WARNING applied.
  - Settings: a connect or disconnect still in flight when the user switched workspaces wrote its result into the new workspace's section. `GithubSyncSection` now renders the panel with `key={activeWorkspaceId}`, so each workspace gets a fresh panel. The test (connect pending in 7, switch to 8, finish 7's connect → 8 still shows no connection) was seen failing first.
  - Webhook: `connectionsForRepo` read the connection without a lock, so a concurrent repo switch could attach repo A's issue to the connection that now points to repo B. It now takes `FOR SHARE OF c` (only the connection rows, W1) with `ORDER BY c.id`. A repo switch or disconnect waits for the delivery to commit, and a delivery that waited re-reads the row. The test `issue-connections.integration.test.ts` (an UPDATE from a second connection with `SET LOCAL lock_timeout`, W2 → 55P03 while the delivery is open, ok after) was seen failing first.
  - Verify: `RUN_INTEGRATION=1 npm run test --workspace=server -- src/modules/github` → 9 files, 55 passed; `npm run test` exit 0 (server 1693 passed / 537 skipped, client 2170 passed); typecheck, lint, make check exit 0. AC5 PASS in CI run 48937410385 (`GitHub issue sync` ok 1 and ok 2).
- 2026-12-12 C8 and C9 (V's 12 review comments on PR #273). Each was checked against the code. Plan review: REVISE round 1 (warnings: rethrow retryable PG errors, keep deleted cards deleted, gate pre-connection issues, mock the github module in the background-jobs test, URL-aware fetch mock); implementation review: one warning (restart the connection time on a repo switch), applied.
  - C8 (e4e4f6d): per-workspace savepoint (retryable codes 40P01/40001/55P03/57014 still fail the delivery); per-issue advisory lock; a close or reopen with no card creates it first, only for issues created after the connection; connect clears links even with no previous row; daily prune of delivery ids older than 30 days.
  - C9: the connect check also requires the Camel App installed on the repo (422 `github_app_not_installed`); rate-limited GitHub calls → 503 `github_rate_limited`; reauth message says the refresh may be temporary; sync and the settings status require the connecting user to stay owner/admin (`active`, paused line in Settings); README trust model; repo switch restarts `created_at`.
  - Skipped: Settings in-flight guard and ORDER BY (fixed in C7), `not_planned` → canceled and deleted/transferred issues (product choice for V), stale older reopened after a newer close (needs a stored timestamp, a schema change), index on `received_at` (migration; table stays bounded).
  - Verify: new tests seen failing first; `RUN_INTEGRATION=1 npm run test --workspace=server -- src/modules/github src/core/background-jobs` → 75 passed; `npm run test` exit 0 (server 1698 passed / 546 skipped, client 2171 passed); typecheck, lint, make check exit 0.

## Amendments
