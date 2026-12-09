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

.PHONY: build test test-integration test-llm-integration test-watch start typecheck check

build: ## Build server and client
	@$(NPM) run build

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

typecheck: ## Type-check both workspaces (tsc --noEmit)
	@echo "Checking server..."
	@cd server && npx tsc --noEmit
	@echo "Checking client..."
	@cd client && npx tsc --noEmit
	@echo "✓ All types OK"

check: ## Lint + architecture guards (+ key collision if DATABASE_URL set)
	@$(NPM) run lint
	@$(NPM) run check:mutation-routing
	@$(NPM) run check:event-write-routing
	@$(NPM) run check:feature-modules
	@$(NPM) run check:inline-400
	@if [ -n "$$DATABASE_URL" ]; then $(NPM) run check:key-collisions --workspace=server; fi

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
