# =============================================================================
# Camel Kanban — Makefile
# =============================================================================
# Run `make help` to see all available targets.

.DEFAULT_GOAL := help

NPM            := npm
DOCKER_COMPOSE := docker compose

# ---- Development -----------------------------------------------------------

.PHONY: install dev dev-server dev-client

install: ## Install all dependencies
	@$(NPM) install

dev: ## Start both server and client dev servers
	@$(NPM) run dev

dev-server: ## Start server dev server only
	@$(NPM) run dev:server

dev-client: ## Start client dev server only
	@$(NPM) run dev:client

# ---- Build & Test ----------------------------------------------------------

.PHONY: lint build build-cached build-server-cached build-client-cached build-uncached test test-focused test-profile test-gate test-integration test-llm-integration test-watch start typecheck check

build: ## Build server and client
	@$(NPM) run build

build-uncached: ## Build server and client with npm, no cache (explicit uncached route)
	@$(NPM) run build

# Turbo local cache pilot (#308 server, #315 client). The cache is local-only
# and shared by every worktree under the git common dir. Limit: node_modules
# content is not hashed, only the lockfile-resolved dependencies, so run
# `npm ci` after lockfile changes. --summarize writes about 55 KB (server) or
# 80 KB (client) per run to the gitignored .turbo/runs/ of each worktree
# (never pruned) so scripts/bench/turbo-stats.mjs can report hit rates.
# A client cache entry takes about 1.5 MiB, a server entry about 0.33 MiB.
TURBO_GIT_DIR = $(shell git rev-parse --path-format=absolute --git-common-dir 2>/dev/null)

build-cached: build-server-cached build-client-cached ## Build server and client through the Turbo local cache pilot

build-server-cached: ## Build only the server through the Turbo local cache pilot
build-client-cached: ## Build only the client through the Turbo local cache pilot
# One recipe for both; the workspace is the target name between build- and -cached.
build-server-cached build-client-cached:
	@test -n "$(TURBO_GIT_DIR)" || { echo "build-cached needs a git checkout" >&2; exit 2; }
	@test -x "$(CURDIR)/node_modules/.bin/turbo" || { echo "turbo not found at $(CURDIR)/node_modules/.bin/turbo; run npm ci" >&2; exit 2; }
	@rm -rf "$(CURDIR)/$(patsubst build-%-cached,%,$@)/dist"
	@TURBO_TELEMETRY_DISABLED=1 DO_NOT_TRACK=1 TURBO_NO_UPDATE_NOTIFIER=1 \
		CAMEL_NODE_VERSION="$$(node --version)" \
		"$(CURDIR)/node_modules/.bin/turbo" run build --filter=@camel/$(patsubst build-%-cached,%,$@) \
		--cache=local:rw --cache-dir="$(TURBO_GIT_DIR)/turbo-cache" --summarize

test: ## Run the default server, client, and guard test suites
	@$(NPM) run test

test-integration: ## Run DB/route integration tests (requires running DB + Redis; sets RUN_INTEGRATION=1)
	@$(NPM) run test:integration:routes --workspace=server

test-llm-integration: ## Run live LLM pipeline integration tests (requires ANTHROPIC_API_KEY; slow)
	@$(NPM) run test:integration --workspace=server

test-watch: ## Run server tests in watch mode
	@$(NPM) run test:watch --workspace=server

start: ## Start the built server (requires `make build` first)
	@cd server && node dist/index.js

lint: ## Run repository lint
	@$(NPM) run lint

typecheck: ## Type-check both workspaces
	@$(NPM) run typecheck

# Preserve literal regex anchors and keep input out of the shell recipe.
test-focused: export FOCUSED_WORKSPACE := $(value WORKSPACE)
test-focused: export FOCUSED_FILE := $(value FILE)
test-focused: export FOCUSED_TEST_NAME := $(value TEST_NAME)
test-focused: ## Run one test file with WORKSPACE=server|client FILE=src/...test.ts[x] [TEST_NAME=regex]
	@node scripts/test-focused.mjs

test-profile: export PROFILE_WORKSPACE := $(value WORKSPACE)
test-profile: ## Profile one default suite (phases, imports, inventory) with WORKSPACE=server|client; writes .bench/
	@node scripts/test-profile.mjs

check: ## Lint + architecture guards
	@$(NPM) run lint
	@$(NPM) run check:event-write-routing
	@$(NPM) run check:feature-modules
	@$(NPM) run check:inline-400

test-gate: ## Full test suite behind a cross-worktree lock (use once, right before a PR)
	@./scripts/test-gate.sh

# ---- Parallel worktrees ----------------------------------------------------
# Usage: make wt-new SLUG=fix-123 [BRANCH=fix/123-x] [OWN_DB=1]

.PHONY: wt-new wt-dev wt-stop wt-list wt-rm

wt-new: ## Create .worktree/$(SLUG) with own ports, server/.env, deps (OWN_DB=1 for schema work)
	@test -n "$(SLUG)" || (echo "Set SLUG=<slug>" >&2; exit 2)
	@./scripts/worktree.sh new "$(SLUG)" $(BRANCH) $(if $(filter 1,$(OWN_DB)),--own-db,)

wt-dev: ## Start dev server + client for worktree $(SLUG) in the background
	@test -n "$(SLUG)" || (echo "Set SLUG=<slug>" >&2; exit 2)
	@./scripts/worktree.sh dev "$(SLUG)"

wt-stop: ## Stop dev servers of worktree $(SLUG)
	@test -n "$(SLUG)" || (echo "Set SLUG=<slug>" >&2; exit 2)
	@./scripts/worktree.sh stop "$(SLUG)"

wt-list: ## List managed worktrees with ports and status
	@./scripts/worktree.sh list

wt-rm: ## Stop + remove worktree $(SLUG) (branch kept; DROP_DB=1 drops its own DB)
	@test -n "$(SLUG)" || (echo "Set SLUG=<slug>" >&2; exit 2)
	@./scripts/worktree.sh rm "$(SLUG)" $(if $(filter 1,$(DROP_DB)),--drop-db,)

# ---- Benchmarks (issue #304) ----------------------------------------------
# Usage: make bench [SCENARIOS=lint,prepush] [TRIALS=3] [MODE=warm|cold] [SMOKE=1] [NOISY_LOAD=4.5]
# scripts/bench.mjs exit codes (make prints them as "Error N" and itself exits 2):
# 1 trial failed, 2 bad arguments, 3 environment refused, 75 test gate busy (test:full skipped), 130 interrupted.

# Add PEERS=../dx-perf-b for parallel warm runs, INTERLEAVE=1 for A (peer) then B (local).
# Gated test scenarios (test:server, test:client, test:full) pair only with INTERLEAVE=1.
# PROBE=1 (with PEERS and INTERLEAVE=1) times a focused test in the other worktree while
# each lane runs; probe runs are a responsiveness measure, not wall/CPU/memory trials.
.PHONY: bench bench-env

bench: export BENCH_PEER := $(value PEERS)
bench: ## Benchmark lint/typecheck/build/tests/pre-push (Node per .nvmrc, macOS); results in .bench/
	@case "$$INTERLEAVE" in ""|0|1) ;; *) echo "INTERLEAVE must be 0 or 1" >&2; exit 2 ;; esac
	@case "$$PROBE" in ""|0|1) ;; *) echo "PROBE must be 0 or 1" >&2; exit 2 ;; esac
	@node scripts/bench.mjs $(if $(PEERS),--peers "$$BENCH_PEER") $(if $(filter 1,$(INTERLEAVE)),--interleave) $(if $(filter 1,$(PROBE)),--probe) $(if $(SCENARIOS),--scenarios "$(SCENARIOS)") $(if $(TRIALS),--trials "$(TRIALS)") $(if $(MODE),--mode "$(MODE)") $(if $(filter 1,$(SMOKE)),--smoke) $(if $(NOISY_LOAD),--noisy-load "$(NOISY_LOAD)")

bench-env: ## Print the benchmark environment record and any refusals
	@node scripts/bench.mjs --env-only $(if $(filter 1,$(SMOKE)),--smoke)

# ---- Database & Services ---------------------------------------------------

.PHONY: db-up services-up db-down db-migrate db-seed db-reset db-reset-hard logs

db-up: ## Start PostgreSQL container
	@$(DOCKER_COMPOSE) up -d db

services-up: ## Start all services (PostgreSQL + Redis)
	@$(DOCKER_COMPOSE) up -d

db-down: ## Stop all containers (preserves volumes)
	@$(DOCKER_COMPOSE) stop

db-migrate: ## Run database migrations
	@$(NPM) run db:migrate

db-seed: ## Seed the database
	@$(NPM) run db:seed

db-reset: db-down db-up db-migrate db-seed ## Reset DB (stop → start → migrate → seed)

db-reset-hard: ## ⚠️  DESTRUCTIVE: removes volumes, then up + migrate + seed
	@echo "⚠️  This will DELETE all database data (volumes removed)."
	@read -p "Continue? [y/N] " confirm && [ "$$confirm" = "y" ] || (echo "Aborted." && exit 1)
	$(DOCKER_COMPOSE) down -v
	$(DOCKER_COMPOSE) up -d db
	$(NPM) run db-migrate
	$(NPM) run db-seed

logs: ## Tail docker compose logs
	@$(DOCKER_COMPOSE) logs -f

# ---- Cleanup ---------------------------------------------------------------

.PHONY: clean

clean: ## ⚠️  Remove node_modules, dist, and stop containers (destructive)
	@echo "⚠️  Removing node_modules, dist, and stopping containers..."
	rm -rf node_modules client/node_modules server/node_modules
	rm -rf client/dist server/dist
	@$(DOCKER_COMPOSE) down -v 2>/dev/null || true
	@echo "✓ Cleaned"

# ---- Docs (tracked in the main repository) -------------------------------

.PHONY: docs-commit

export DOCS_COMMIT_MESSAGE
# Example: DOCS_COMMIT_MESSAGE='docs: update architecture notes' make docs-commit
docs-commit: ## Commit Pocket/Superpowers docs (requires DOCS_COMMIT_MESSAGE in environment)
	@case "$$DOCS_COMMIT_MESSAGE" in *[![:space:]]*) ;; *) echo 'Set a non-empty DOCS_COMMIT_MESSAGE' >&2; exit 2;; esac
	@git add docs/pocket/ docs/superpowers/
	@status=0; git diff --cached --quiet -- docs/pocket/ docs/superpowers/ || status=$$?; \
	case "$$status" in \
		0) echo 'No docs changes to commit.' ;; \
		1) printf '%s' "$$DOCS_COMMIT_MESSAGE" | git commit --only --cleanup=verbatim -F - -- docs/pocket/ docs/superpowers/ ;; \
		*) exit "$$status" ;; \
	esac

# ---- Help ------------------------------------------------------------------

.PHONY: help

help: ## Show this help message
	@echo ""
	@echo "Camel Kanban — Available targets:"
	@echo "──────────────────────────────────"
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | \
		awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-20s\033[0m %s\n", $$1, $$2}'
	@echo ""
