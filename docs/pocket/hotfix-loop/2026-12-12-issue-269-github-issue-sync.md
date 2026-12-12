# Hotfix Loop — #269: Add GitHub issue sync from a repository to a workspace board

- Issue: https://github.com/rfxlamia/camel/issues/269
- Branch: feat/269-github-issue-sync
- Baseline SHA: fbc2f83 (origin/main, 2026-12-12)
- Education: implement-by-agent (no `## Pocket Education` heading in CLAUDE.md)
- Sync: off (no progress comment on #269)
- Pacing: checkpoint
- Approach (maintainer decision 2026-12-12, V: "GitHub App"): reuse the existing Camel GitHub App (already used for GitHub login). One App-wide webhook, secret in server env `GITHUB_WEBHOOK_SECRET`. No GitHub token stored by this feature; connect checks repo access with the admin's own GitHub login token. Backfill, labels, assignees and Board → GitHub are out of scope.

## Acceptance Criteria (frozen 2026-12-12)

Source: issue #269 "Acceptance Criteria" (AC1–AC4) and the maintainer's standing dev rule "setidaknya ada e2e test" (AC5).

| AC | Statement | Status | Evidence |
|----|-----------|--------|----------|
| AC1 | A workspace owner/admin can connect one GitHub repository (`owner/repo`) to the workspace from workspace settings and disconnect it again. Connect succeeds only when the admin's linked GitHub account can read the repo; a plain member gets 403. After disconnect, webhooks for that repo create or move nothing in the workspace. | FAILING | — |
| AC2 | Given a connected repo, a signed `issues` `opened` webhook creates exactly one card in the workspace's first non-done column, with the issue title, the issue body, and a link to the issue URL, recorded through `recordActivity()`. | FAILING | — |
| AC3 | A signed `issues` `closed` webhook moves the linked card to the first done column (`is_done`), and `reopened` moves it back to the first non-done column, each recorded through `recordActivity()`. | FAILING | — |
| AC4 | The same delivery (`X-GitHub-Delivery`) sent twice creates one card, and a second `opened` for the same issue never creates a second card. A request with a missing or wrong `X-Hub-Signature-256` gets 401 and changes nothing. | FAILING | — |
| AC5 | At least one e2e test: a signed webhook for a connected repo makes the new card visible on the board in a browser (`scripts/e2e/*.e2e.mjs`, runs in CI `ui-screenshots`). | FAILING | — |

Assumed defaults (not maintainer-stated): one repo per workspace; connect needs read access only; card actor = admin who connected; no non-done column → skip with log; no done column on close → card stays; deleting the connecting admin's account removes the connection (connected_by CASCADE).

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | Tables + webhook receiver: raw body, HMAC verify, delivery dedup in one transaction | — | AC2, AC4 | IN_PROGRESS | — |
| C2 | `issues.opened` → card + issue link + activity + realtime | AC2, AC4 | — | TODO | — |
| C3 | `issues.closed` / `reopened` → move card | AC3 | — | TODO | — |
| C4 | Connect / disconnect API with GitHub access check | — | AC1 | TODO | — |
| C5 | Workspace settings UI: connect / disconnect | AC1 | — | TODO | — |
| C6 | e2e + App setup notes (env, App permissions) | AC5 | — | TODO | — |

Coverage: AC1 ← C4 → C5 · AC2 ← C1 → C2 · AC3 → C3 · AC4 ← C1 → C2 · AC5 → C6

## Log

- 2026-12-12 C1 plan reviewed (APPROVED round 1, 0 CRITICAL, 6 WARNING applied). Plan as executed:
  - Schema: append idempotent DDL to `server/src/db/schema.sql` for `github_repo_connections` (workspace_id UNIQUE FK CASCADE, repo_id BIGINT, repo_full_name, connected_by NOT NULL FK users CASCADE, created_at; index repo_id), `github_issue_cards` (PK connection_id+issue_number, card_id FK cards CASCADE), `github_webhook_deliveries` (delivery_id PK, event, received_at); `GithubTables` in new `db/types-github.ts` merged into `DB` (types.ts stays ≤300 lines). Test: `src/db/github-schema.integration.test.ts` on the attachment-schema pattern (applies twice, one connection per workspace, no repeat issue per connection, card/connection delete removes links).
  - Config `GITHUB_WEBHOOK_SECRET` (optional) + `.env.example`; module `server/src/modules/github/` with `index.ts` public API, `webhook-signature.ts` (`sha256=` prefix, Buffer length check, `timingSafeEqual`), `webhook-route.ts` factory `createGithubWebhookHandler({ db, secret, handlers })` and `mountGithubWebhook(app, deps)`; `github` added to FEATURES.
  - Route: `mountGithubWebhook` in `index.ts` before `express.json()` with `express.raw({ type: "application/json", limit: "1mb" })`. Secret unset → 503; body not a Buffer or bad/missing signature → 401; `X-GitHub-Delivery` checked with zod `parseWith`, bad JSON → 400 via `sendValidationError`; event with no handler → 200 `{ ignored: true }` and no write; handled event → one transaction: insert delivery ON CONFLICT DO NOTHING (conflict → 200 `{ duplicate: true }`), run handler; handler error caught locally → log + 500, transaction rolled back.
  - Tests first: `webhook-signature.test.ts`; non-gated `webhook-route.test.ts` (supertest, app mounts route then `express.json()` and CSRF like index.ts, db stub that fails if touched) for 503/401/400/ignored; `webhook-route.integration.test.ts` (RUN_INTEGRATION) for handled → one delivery row, duplicate, throwing handler → 500 + no row.
  - Verify: the three files, full `npm run test`, `npm run typecheck`, `npm run lint`, `make check`.

## Amendments
