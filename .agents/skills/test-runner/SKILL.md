---
name: test-runner
description: Run, write and troubleshoot Camel's Vitest suites, select workspace-relative tests, keep new tests fast (environment, imports, mocks, timers), and distinguish DB integration from live LLM integration.
---

# Camel Test Runner

Run commands from the repository root. Check `node --version` against [`.nvmrc`](../../../.nvmrc) before running tests. Use the matching Node major (26) as in CI. Client tests also run on Node 22 in CI while `engines` still allows it.

## Write fast tests

Before you add or restructure a test file, read [`references/writing-fast-tests.md`](references/writing-fast-tests.md). It explains how to choose the environment, keep imports narrow, use mocks and the optimizer, gate integration tests and use fake timers, and how to speed up a suite without weakening it.

## Select the smallest relevant run

Use the commands in [`AGENTS.md`](../../../AGENTS.md). Pass every file path relative to its workspace.

```sh
make test-focused WORKSPACE=server FILE=src/core/position.test.ts
make test-focused WORKSPACE=client FILE=src/features/board/BoardContext.viewMode.test.tsx
make test-focused WORKSPACE=server FILE=src/core/position.test.ts TEST_NAME=base.gap
```

Use a regex without spaces or a leading dash for `TEST_NAME`. The target fails unless exactly the requested file runs and at least one test passes. Check the reported files and tests. A skipped test does not verify the change. For an API routing regression, mount the composed API router in the test so sibling middleware and mount order are exercised.

## Property tests

`*.property.test.ts` files use fast-check for pure logic that has a real invariant, such as ordering, date math or a state machine. Keep example tests for exact outputs and DOM tests for rendering. Pin `// @vitest-environment node` in client property files. Pass `propertyParams({ seed, numRuns })` from `server/src/lib/property-params.test-support.ts` or its client copy `client/src/shared/propertyParams.test-support.ts` to `fc.assert`, with a fixed, unique default seed so the gate and CI are reproducible. Keep the two helper copies in sync.

A failure prints `{ seed, path }`. Replay it with that seed and path, and scope the run to the failing property with a space-free `TEST_NAME`: `FC_PATH` applies to every property in the file, so other properties fail on a path that is not theirs. A `TEST_NAME` that matches nothing exits 2. Explore new inputs with `FC_SEED=random`, and stress one property with `FC_NUM_RUNS`. Do not combine a stress run with a path replay. Date properties only detect DST bugs in a DST zone, and CI (UTC) and a WIB host have none, so run them under `TZ=America/New_York` when you change date math.

```sh
FC_SEED=318002 FC_PATH=0:0:0 make test-focused WORKSPACE=server FILE=src/core/position.property.test.ts TEST_NAME=splits.any.well-spaced
FC_SEED=random make test-focused WORKSPACE=server FILE=src/core/position.property.test.ts
FC_NUM_RUNS=1000 make test-focused WORKSPACE=server FILE=src/core/position.property.test.ts TEST_NAME=splits.any.well-spaced
TZ=America/New_York make test-focused WORKSPACE=client FILE=src/shared/gantt/ganttDates.property.test.ts
```

Verdicts, costs and rollback are in the [#318 report](../../../docs/perf/2026-12-15-issue-318-report.md).

## Integration tests

Read the target suite's gate and service requirements. Verify that the configured database is isolated for this worktree before applying migrations or running tests that write fixtures. See [`server/.env.example`](../../../server/.env.example) for local connection settings.

- DB and route suites commonly use `RUN_INTEGRATION=1`. With a migrated test PostgreSQL database and Redis available, run a focused suite as shown below. `make test-integration` runs the broader server suite with the same gate. [`scripts/list-integration-tests.mjs`](../../../scripts/list-integration-tests.mjs) shows the file selection used by the DB integration CI job.
- The live LLM pipeline uses `RUN_LLM_IT=1` and makes real provider calls. `make test-llm-integration` sets that gate through the server package script and runs the pipeline suite. Use a configured provider key and run it only when live-provider verification is in scope. The default suite and DB route regression below can run without a real provider key.

```sh
RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/workspaces/invite-always-lifecycle.integration.test.ts
```

The default server run excludes every integration file that is fully gated by `RUN_INTEGRATION` or `RUN_LLM_IT` ([`scripts/gated-integration-tests.mjs`](../../../scripts/gated-integration-tests.mjs)). Without the gate, a focused run of such a file reports "No test files found" and exits 1; set the gate instead of editing the exclude list.

## Client environment and dependency optimizer

Client suites run on happy-dom by default. Pin `// @vitest-environment jsdom` on line 1 only when a suite needs jsdom behaviour (CSS colour parsing, `<dialog>`, caret geometry, jsdom storage), and `// @vitest-environment node` for suites that touch no DOM. If a suite fails only under happy-dom, check whether the assertion depends on jsdom-specific behaviour before pinning it.

Vitest pre-bundles the packages in [`client/vitest.optimizer-include.mjs`](../../../client/vitest.optimizer-include.mjs). Never list a package that a test mocks with `vi.mock`: a pre-bundled module ignores the mock factory. [`scripts/client-deps-optimizer.test.mjs`](../../../scripts/client-deps-optimizer.test.mjs) enforces this. The first run after the list changes rebuilds the cache in `client/node_modules/.vite/vitest`, which adds a few seconds once.

## Profile and benchmark

`make test-profile WORKSPACE=server|client` runs one default suite through the gate and writes phase timings, the slowest imports and the test inventory to `.bench/profile-<workspace>-<stamp>.json`. `make bench SCENARIOS=test:server,test:client TRIALS=5` times whole suites; failed and skipped steps keep their logs under `.bench/<run>/logs/`. To judge a change, alternate runs of the change and a control in the same session, keep the machine idle, and compare total duration rather than one phase. See the [#317 profile record](../../../docs/perf/2026-12-14-issue-317-profile.md).

## Check local configuration on unexpected failures

Server tests can load `server/.env` through application imports. Inspect only the setting relevant to a failure and keep secrets out of output. For mocked extended-thinking tests that inherit `ANTHROPIC_THINKING_ENABLED=false` from development, rerun with a command-scoped override.

```sh
ANTHROPIC_THINKING_ENABLED=true make test-focused WORKSPACE=server FILE=src/modules/agent/llm.test.ts
```

After the focused regression passes, run the default server, client, and repository guard suites once, at the closing gate before a PR, with `make test-gate` (the same suites as `make test` with a cross-worktree lock). A branch that changes only Markdown files skips it. Integration tests gated by environment variables are opt-in.
