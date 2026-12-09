# Hotfix Loop — local: camel-ggf images fail to load (attachments, logos, avatars)

- Issue: none (local-only, user choice 2026-12-09)
- Branch: fix/ggf-image-storage
- Baseline SHA: bd86fbae
- Education: implement-by-agent (no `## Pocket Education` in CLAUDE.md)
- Sync: off
- Pacing: checkpoint

## Root cause summary (investigation 2026-12-09, read-only on camel-ggf)

1. `deploy/docker-compose.ggf.yml` has no volume for `/app/server/private-uploads` (ATTACHMENTS_DIR); every deploy recreates the container and wipes attachment bytes (12 DB rows, 0 files).
2. Host nginx `location ~* \.(png|jpg|...)$` wins over `location /`, so `/uploads/logo-*.png` is served from `/var/www/camel` instead of Express → 404.
3. `GET /api/avatars/:id` 404 carries `Cache-Control: private, max-age=300`; browser caches the 404 and keeps showing initials after the first save.

## Acceptance Criteria (frozen 2026-12-09)

| AC | Statement | Status | Evidence |
|----|-----------|--------|----------|
| AC1 | (amended A1) In local, gitignored `deploy/docker-compose.ggf.yml`, service `server` mounts a named volume at `/app/server/private-uploads` (= ATTACHMENTS_DIR). Verify: `docker compose -f deploy/docker-compose.ggf.yml config` shows the mount; manual prod check after deploy: upload attachment, recreate container, thumbnail still 200. No repo commit. | FAILING | local config verified; prod check pending deploy |
| AC2 | GGF nginx forwards `/uploads/*` to the backend. Verify on host: `curl -H "Host: camel.ggfsystem.com" http://127.0.0.1/uploads/logo-1788938864401-6b8d7c.png` → `200 image/png`; repo `deploy/nginx/camel-ggf.conf` matches host. | PASS | host curl ws14+ws16 logos `200 image/png` (before: 404 text/html); public `https://camel.ggfsystem.com/uploads/logo-1788938864401-6b8d7c.png` → `200 image/png`; `diff` local vs host → IDENTICAL; no SHA (gitignored) |
| AC3 | `GET /api/avatars/:id` for a user with no avatar and no photo → 404 with `Cache-Control: no-store` (no `max-age`). Verify: vitest on avatar-router. | PASS | `npm run test --workspace=server -- src/modules/auth/avatar/avatar-router.test.ts` → 20 passed (red before: 8 failed) @ 88f1ebdd |

## Chunks

| # | Scope | Completes | Advances | Status | Commit |
|---|-------|-----------|----------|--------|--------|
| C1 | GGF compose: private uploads volume | AC1 | — | DONE-LOCAL | none (gitignored file) |
| C2 | GGF nginx: proxy /uploads to backend | AC2 | — | DONE-LOCAL | none (gitignored file; applied to host 2026-12-09 08:35 UTC) |
| C3 | Avatar 404: no-store | AC3 | — | DONE | 88f1ebdd |

## Log

- 2026-12-09 Loop set up. ACs frozen, sync off, pacing checkpoint, local-only (no issue).
- 2026-12-09 C1 plan reviewed (APPROVED round 1, 0 CRITICAL, 5 WARNING). Plan verbatim:
  - What: give service `server` in `deploy/docker-compose.ggf.yml` a named volume `camel_private_uploads` mounted at `${ATTACHMENTS_DIR:-/app/server/private-uploads}` plus env `ATTACHMENTS_DIR: ${ATTACHMENTS_DIR:-/app/server/private-uploads}`, declared in top-level `volumes:` — mirroring `docker-compose.prod.yml`.
  - Where: `deploy/docker-compose.ggf.yml` + new guard test `scripts/deploy-compose-volumes.test.mjs` (runs via `npm run test:guards`).
  - How (TDD): test first — load ggf/prod/school compose with `js-yaml`, assert each `server` service has a named-volume mount whose target equals effective ATTACHMENTS_DIR (default `/app/server/private-uploads`) and source declared top-level; confirm red on ggf, then edit compose.
  - Edge: new host volume starts empty, lost data not recovered; container runs as root; deploy-ggf.sh unchanged.
  - Test: guard red→green; `docker compose -f deploy/docker-compose.ggf.yml config` with dummy env shows mount; full `npm run test`; manual prod check after user-approved deploy (AC1 PASS only then).
  Warnings applied: parse short + long volume syntax (reject bind mounts); resolve `${VAR:-default}` in test; fall back to `/app/server/private-uploads` when env absent (school.yml). Warning NOT applied (out of chunk scope, surfaced to user): CI paths-filter lacks `deploy/**`, so a deploy-only PR skips the guard on PR runs (still runs on push to main).
- 2026-12-09 C1 draft implemented (uncommitted): ggf compose edited (volume + env), guard test `scripts/deploy-compose-volumes.test.mjs` red→green locally (3/3). `docker compose config` renders `camel-kanban-prod_camel_private_uploads` at `/app/server/private-uploads`. Full `npm run test`: 4 server LLM tests fail (`run-chat-turn.test.ts`, `agent/llm.test.ts`: expected 16384 to be 24576) — same 4 fail on baseline with changes stashed; pre-existing, local env (`ANTHROPIC_THINKING_ENABLED` set), unrelated.
- 2026-12-09 C1 PAUSED — plan premise wrong: `deploy/docker-compose.ggf.yml` (.gitignore:72), `deploy/*-ggf.sh` (:84), `deploy/nginx/*ggf*` (:85) are gitignored; `docker-compose.school.yml` untracked. Compose fix cannot be committed; guard test would ENOENT in CI. Same applies to C2. Waiting for user decision; draft left in place.
- 2026-12-09 User chose "Tanpa commit" for C1. Guard test removed (untracked draft deleted). Compose edit kept locally. Hard Gates 2/4 (commit per chunk) cannot apply: nothing tracked to commit — recorded as DONE-LOCAL, AC1 stays FAILING until prod check. Prod currently has 0 attachment files in container (checked before deploy) — if any appear before deploy, `docker cp` them out first, since the fixing deploy recreates the container.
- 2026-12-09 C2 plan reviewed (APPROVED round 1, 0 CRITICAL, 2 WARNING). Plan verbatim:
  - What: add `location ^~ /uploads/` to GGF nginx proxying to `http://127.0.0.1:3001`, with the same `$maint` check and proxy headers as `/api/`; `^~` stops regex matching so `\.(png|jpg…)$` no longer catches `/uploads/*.png`.
  - Where: local gitignored `deploy/nginx/camel-ggf.conf` (identical to host) → host `/etc/nginx/sites-available/camel` (symlinked from sites-enabled).
  - How: edit local; on host (user approval): backup to `/etc/nginx/camel.bak-<ts>`, scp to /tmp, `sudo cp` into place, `sudo nginx -t` → reload, else restore backup.
  - Edge: bundled `logo-1781312723060` unreachable but unreferenced in DB (settings.logo_path rows: ws14, ws16 — both in volume); maintenance respected; missing file → Express 404; nosniff from Express.
  - Test: before 404 / after `200 image/png` for ws14+ws16 logos; regression `/` 200 HTML, `/api/health` 200, `/assets/*.js` 200 + `public, immutable`; local vs host diff empty.
  Warnings applied: bare `return 503` (inherits server-level error_page @maintenance), no JSON/API headers, no SSE settings; reload only after `nginx -t`, backup kept until curls pass. Warning NOT applied: live maintenance-mode test (`touch .../ON`) — would put the whole prod site into maintenance for all users; covered by config reading instead (same pattern as existing `/` and regex blocks).
- 2026-12-09 C2 applied to host with user approval ("Ya, terapkan"). Backup `/etc/nginx/camel.bak-20261209083521`. `nginx -t` → syntax ok / test successful → reloaded. Verify after: ws14 + ws16 logos 200 image/png; missing upload 404 (Express); `/` 200 text/html; `/api/health` 200; `/assets/AgentPage-B9acIzA2.js` 200 with `public, immutable`; logo carries `X-Content-Type-Options: nosniff`; public URL via ALB 200 image/png; local conf vs host IDENTICAL. C2 DONE-LOCAL, AC2 PASS. Maintenance-mode branch not exercised live (see plan note).
- 2026-12-09 C3 plan reviewed (APPROVED round 1, 0 CRITICAL, 3 WARNING). Plan verbatim:
  - What: 404 branch of `GET /avatars/:userId` sends `Cache-Control: no-store` instead of `FALLBACK_CACHE` (`private, max-age=300`); 302 keeps `private, max-age=300`.
  - Where: `server/src/modules/auth/avatar/avatar-router.ts` (move `setHeader(FALLBACK_CACHE)` into the redirect branch, set `no-store` before `res.status(404)`); tests in `avatar-router.test.ts`.
  - How (TDD): change "answers 404 for a user who shares no workspace" expectation to `no-store`; add `no-store` assertion to `it.each` "does not redirect to %s"; add case visible user with no config + no image → 404 + `no-store`; red, then change router.
  - Edge: 200/304 and 400 untouched; 302 stays 5 min (out of scope, reported).
  - Test: single file red→green; `npm run typecheck --workspace=server`; biome on 2 files; full `npm run test` (4 pre-existing LLM failures expected).
  Warnings applied: new `{config:null,image:null}` case; `not.toMatch(/max-age/)` check. Notes: (a) 404s already cached in browsers before deploy self-heal within ≤5 min (or hard reload) — not a failed fix; (b) FOLLOW-UP (out of frozen scope): 302 to OAuth photo still `private, max-age=300`, so a user with an OAuth photo who saves an avatar keeps showing the photo to teammates for ≤5 min; real fix `private, no-cache` on 302.
- 2026-12-09 C3 DONE 88f1ebdd "fix(avatar): stop caching the no-avatar 404". Verify: avatar-router.test.ts red 8 failed / 12 passed → green 20 passed; `npm run typecheck --workspace=server` clean; biome 2 files clean; client suite 175 files / 1655 passed; test:guards 41/41; test:feature-modules 156/156; `make check` exit 0; server suite 4 failed / 1630 passed — the same 4 pre-existing LLM failures (also fail with ANTHROPIC_THINKING_ENABLED/MODEL unset; proven on baseline via stash). AC3 PASS.
- 2026-12-09 Observed unrelated unstaged changes in working tree NOT made by this loop: `server/src/modules/starred/index.ts`, `server/src/modules/workspaces/invite-always-lifecycle.integration.test.ts`. Left untouched, not committed.
- 2026-12-09 User chose option (a) and asked to commit the foreign working-tree changes too ("itu sekalian benerin bug ga bisa accept invitation"). Committed separately, outside the loop: eddfb164 "fix(workspaces): let invitees accept or decline invitations" — starredRouter's router-level requireWorkspaceMember intercepted /invites/:id/accept|decline. Verify: `RUN_INTEGRATION=1 npm run test --workspace=server -- src/modules/workspaces/invite-always-lifecycle.integration.test.ts` → 3 passed; with the starred fix reverted → 2 failed (expected 404 to be 200 / 204); biome + server typecheck clean.
- 2026-12-09 Deployed to camel-ggf (`bash deploy/deploy-ggf.sh`) from fix/ggf-image-storage @ eddfb164 (BUILD_ID=eddfb164-20261209084655). Pre-deploy attachment files in old container: 0 (nothing lost). Compose created `camel-kanban-prod_camel_private_uploads`; container mounts it at `/app/server/private-uploads`; ATTACHMENTS_DIR=/app/server/private-uploads; `/api/health` 200; logo 200 image/png; `/` 200. AC1 manual check (upload → recreate → thumbnail 200) pending a real upload.
- 2026-12-09 AC1 prod check: user uploaded attachment #23 on card 771 (IT-5) at 08:54:40 UTC; files `34399414-.../original` + `thumbnail` on host volume `camel-kanban-prod_camel_private_uploads`; thumbnail served 200 (log). `docker compose up -d --force-recreate server` → container d48da03bdd48 → efffdf97015e; files still present in new container; health 200. Waiting for a thumbnail GET on the new container (user reload) to complete the "thumbnail still 200" step.
- 2026-12-09 Outside loop, user request ("ya matikan FAB itu utk ggf"): prod `.env.production` backed up to `.env.production.bak-20261209085708`, `LINEAR_TEAM_ID` commented out, server recreated again; in-container `isTicketIntakeConfigured()` → false; health 200; attachment dir still holds `34399414-...` after this second recreate. Rollback: restore backup + `docker compose ... up -d server`.

## Amendments

- A1 2026-12-09 AC1 amended. Original: "In `deploy/docker-compose.ggf.yml`, service `server` mounts a named volume at `/app/server/private-uploads` (= ATTACHMENTS_DIR). Verify: `docker compose -f deploy/docker-compose.ggf.yml config` + guard test; manual prod check after deploy: upload attachment, recreate container, thumbnail still 200." → guard test dropped, no repo commit — user: "Tanpa commit" (option: "C1 = edit lokal saja, verifikasi via docker compose config + cek prod. Tidak ada test/commit; perlu amendment AC1 (hapus 'guard test')").
