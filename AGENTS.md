# AGENTS.md

This file provides guidance to agents when working with code in this repository.

## Non-Obvious Patterns

**Module system**: Server uses `NodeNext` (ESM) — MUST use `.js` extensions in imports even for `.ts` files. Client uses bundler resolution (no extensions).

**Fractional positioning**: `MIN_SPACING = 1e-9` triggers rebalance. Don't use integer positions.

**Database migrations**: `make db-migrate` runs the migration entry point in [`server/src/db/migrate.ts`](server/src/db/migrate.ts), which applies the base, work-item, agent, and chat schemas in one transaction.

**Running tests**: Check `node --version` first and select the major version in [`.nvmrc`](.nvmrc), which CI also uses. For the full default suite, run `npm run test` from the repo root. For a single file, run `npm run test --workspace=<server|client> -- <workspace-relative-path>` from the root. The root script cannot forward file filters to the correct workspace. Use the npm scripts instead of invoking Vitest directly. See [`test-runner`](.agents/skills/test-runner/SKILL.md) for integration flags, environment checks, and examples.

**Client typecheck**: `noUnusedLocals` and `noUnusedParameters` enabled — unused imports WILL fail typecheck.

**Biome overrides**: Test files can use `noExplicitAny` and empty blocks. React hooks rules (`useExhaustiveDependencies`, `useHookAtTopLevel`) enforced ONLY in `client/src/`.

**Real-time degradation**: Redis Pub/Sub → SSE. Gracefully degrades to in-process fan-out if Redis unreachable (not an error state).

**Optimistic locking**: Cards have `version` field. Stale writes return HTTP 409 (not 500).

**Activity logging**: Every mutation MUST call `recordActivity()` to write `card_events` (not automatic).

**UI design authority**: `docs/pocket/rule/creative-brief.md` is the source of truth for colors (OKLCH), typography (Work Sans), spacing. Load before making UI decisions.

**Subproject isolation**: `camel-lottie/` excluded from monorepo lint, has own `package.json`. Don't apply root lint rules there.

**Board-tracker dual-table (issue #103)**: `cards` + `tracker_items` is intentional shim debt, not a half-finished migration. Read [`docs/pocket/adr/2026-09-board-tracker-dual-table.md`](docs/pocket/adr/2026-09-board-tracker-dual-table.md) before changing `work-item-response.ts`, `workItemMutations.ts`, or board/tracker routes. Tracker/unified work item edits MUST route through [`client/src/shared/workItemMutations.ts`](client/src/shared/workItemMutations.ts) — never call `api.updateTrackerItem` or `api.updateCard` directly (exception: `BoardContext.tsx` for board-native edits). Overlapping `key_number` across both tables causes silent list drop (tracker-wins dedup). Split writes: board field edits → `PATCH /cards`; status reverse → `PATCH /work-items`. Verify with `make check`, `npm run check:mutation-routing`, and `npm run check:key-collisions --workspace=server` (local, needs DB). Production collision cron: [`deploy/DEBT-CHECKS.md`](deploy/DEBT-CHECKS.md) (public-safe, no secrets). p95 `GET /work-items` > 100ms triggers ADR re-evaluation (Phase E). Do not `closes #103` from detection-only PRs — issue stays open through Phase E/F.

**Feature-module convention (issue #129)**: New product code belongs in `client/src/features/<name>/` and `server/src/modules/<name>/`; kernel shared code in `client/src/shared/` and server platform dirs — not new files in type-folders or legacy trees (`server/src/agent/`, etc.). Read [`docs/pocket/adr/2026-09-16-feature-module-convention.md`](docs/pocket/adr/2026-09-16-feature-module-convention.md). Canonical feature names and shrinking kernel-in-waiting paths: [`scripts/feature-modules/map.mjs`](scripts/feature-modules/map.mjs). CI guard: [`scripts/check-feature-modules.mjs`](scripts/check-feature-modules.mjs). Rules: new `.ts`/`.tsx` ≤300 lines; **300-on-touch** on non-trivial edits to files already >300 (extract in same PR; tests and `*.generated.ts(x)` / `/generated/` excluded); public API via each module’s `index.ts` only from outside; one-way imports (modules → kernel-in-waiting allowlist OK, not deep imports into leftover type-folder feature files). Unmapped features fail against the working-tree map. Missing `origin/main` merge-base fails loud — CI needs full fetch. Hotfix order after the convention PR: kernel extract → tracker `git mv` → later splits (#115/#121/BoardContext on next touch) into modules/features. Work-items merge adapter stays kernel (not a product feature). Do not big-bang move everything in the convention PR.

## Bug Investigation

- Use the current checkout to verify paths and behavior from Graphify, historical plans, and skills. If a graph points to a moved file, find its current location with `rg`. Keep graph regeneration subject to the user's consent.
- For API failures, capture the request method, path, and status. Trace the client call through [`server/src/index.ts`](server/src/index.ts) and [`server/src/routes.ts`](server/src/routes.ts) before drawing conclusions from a handler in isolation. Reproduce middleware or mount-order failures through the composed router.
- Match live investigations to the reported hostname. The `camel-server` runbook covers `camel.web.id` and `api.camel.web.id`. Verify the deployment target before applying its commands to a different host.

<!-- pocket-init:start -->
## Project Guide (generated by pocket-init)

### Stack

- **Monorepo**: npm workspaces (`client/`, `server/`)
- **Frontend**: React 18 + TypeScript + Vite + Tailwind CSS v4
- **Backend**: Express 5 + TypeScript (NodeNext ESM)
- **Database**: PostgreSQL 16 (Docker)
- **Real-time**: Redis 7 (Docker) — presence + Pub/Sub → SSE
- **Lint**: Biome 2.5
- **Tests**: Vitest (server + client)

### Commands

- Build: `npm run build`
- Test: `npm run test`
- Lint: `npm run lint`
- Typecheck: `npm run typecheck`
- Check: `make check` (lint + mutation routing + feature-module guards; key-collision when `DATABASE_URL` set)
- Dev: `make dev` (server + client)
- DB Migrate: `make db-migrate`
- DB Seed: `make db-seed`

### Layout

- `client/` — React frontend (Vite, Tailwind CSS v4, dnd-kit)
- `server/` — Express 5 backend (Kysely, Redis, Anthropic SDK)
- `camel-lottie/` — Standalone Lottie subproject (excluded from root lint)
- `deploy/` — Deployment configs
- `docs/` — Pocket/Superpowers docs tracked here; legacy docs remote archived read-only (per maintainer). Other docs are ignored/local and not backed up by Git; preserve needed local docs in access-controlled backup storage.

### Conventions

- **Biome** for lint + format (not ESLint/Prettier)
- **Husky** git hooks: commit runs `biome check --write --staged` on fully staged files only (rejects partial staging; BSD-safe `xargs`); push rejects a ref whose local SHA is not the checked-out HEAD, then runs `npm run lint`, `npm run typecheck`, and `npm run build` on the working tree, without Vitest or architecture guards. Tests and guards stay in CI. CI does not run `npm run build`.
- **Conventional commits**: feat/fix/refactor/test scopes
- **NodeNext ESM** on server: `.js` extensions required in imports
- **Bundler resolution** on client: no extensions
- **Fractional positioning**: `MIN_SPACING = 1e-9`, never integers
- **Optimistic locking**: `version` field on cards, HTTP 409 on stale writes
<!-- pocket-init:end -->

## Pocket Enterprise

```
enterprise: true
branch_strategy: branch
create_pr: true
```
