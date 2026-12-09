---
name: test-runner
description: Run and troubleshoot Camel's Vitest suites, select workspace-relative tests, and distinguish DB integration from live LLM integration.
---

# Camel Test Runner

Run commands from the repository root. Check `node --version` against [`.nvmrc`](../../../.nvmrc) before running tests. Use the matching Node major as in CI. If a client run reports missing or broken `localStorage` under a newer Node version, retry with the pinned major first.

## Select the smallest relevant run

Use the commands in [`AGENTS.md`](../../../AGENTS.md). Pass every file path relative to its workspace.

```sh
npm run test --workspace=server -- src/core/position.test.ts
npm run test --workspace=client -- src/features/board/BoardContext.viewMode.test.tsx
npm run test --workspace=server -- src/core/position.test.ts -t 'base gap'
```

Check the reported files and tests. A skipped test does not verify the change. For an API routing regression, mount the composed API router in the test so sibling middleware and mount order are exercised.

## Integration tests

Read the target suite's gate and service requirements. Verify that the configured database is local or dedicated to testing before applying migrations or running tests that write fixtures. See [`server/.env.example`](../../../server/.env.example) for local connection settings.

- DB and route suites commonly use `RUN_INTEGRATION=1`. With a migrated test PostgreSQL database and Redis available, run a focused suite as shown below. `make test-integration` runs the broader server suite with the same gate. [`scripts/list-integration-tests.mjs`](../../../scripts/list-integration-tests.mjs) shows the file selection used by the DB integration CI job.
- The live LLM pipeline uses `RUN_LLM_IT=1` and makes real provider calls. `make test-llm-integration` sets that gate through the server package script and runs the pipeline suite. Use a configured provider key and run it only when live-provider verification is in scope. The default suite and DB route regression below can run without a real provider key.

```sh
RUN_INTEGRATION=1 npm run test --workspace=server -- src/modules/workspaces/invite-always-lifecycle.integration.test.ts
```

## Check local configuration on unexpected failures

Server tests can load `server/.env` through application imports. Inspect only the setting relevant to a failure and keep secrets out of output. For mocked extended-thinking tests that inherit `ANTHROPIC_THINKING_ENABLED=false` from development, rerun with a command-scoped override.

```sh
ANTHROPIC_THINKING_ENABLED=true npm run test --workspace=server -- src/modules/agent/llm.test.ts
```

After the focused regression passes, use `npm run test` for the default server, client, and repository guard suites. Integration tests gated by environment variables are opt-in.
