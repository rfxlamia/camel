import { configDefaults, defineConfig } from "vitest/config";
import { gatedIntegrationExcludes } from "../scripts/gated-integration-tests.mjs";

const serverRoot = import.meta.dirname;

export default defineConfig({
	test: {
		// Keep test runs light on shared machines; CLI --maxWorkers can override.
		maxWorkers: 1,
		include: ["src/**/*.test.ts"],
		// Without RUN_INTEGRATION or RUN_LLM_IT, every test in these suites is
		// skipped, so the default run does not import them at all (#317).
		// Setting either variable collects every file again.
		exclude: [
			...configDefaults.exclude,
			...gatedIntegrationExcludes(serverRoot, process.env),
		],
		env: {
			NODE_ENV: "test",
			// Never taken from server/.env: a test must not start the purge.
			TRASH_PURGE: "",
			TRASH_PURGE_ACCEPT_MISSING_FILES: "",
		},
		// Opt-in via `npm run test:coverage` (CI server-unit job). Unit only:
		// env-gated `*.integration.test.ts` suites run in db-integration without
		// coverage and do not count here, so modules used only by them read low
		// (#291 decision).
		coverage: {
			provider: "v8",
			include: ["src/**/*.ts"],
			exclude: [
				"src/**/*.test.ts",
				"src/**/*.test-support.ts",
				"src/**/*.d.ts",
				"src/**/*.generated.ts",
				"src/**/generated/**",
			],
			reporter: ["text-summary", "json-summary", "lcov"],
			reportsDirectory: "./coverage",
			reportOnFailure: true,
			// #291: 80% floor on src/core/** (aggregate over matching files),
			// the bug-prone core (optimistic locking, WIP, positions). Baseline
			// when set (2026-12-15, unit run): lines 93.24, statements 90.61,
			// functions 93.86, branches 84.80. Branches has the smallest margin.
			// The rest of the server (~62% lines) has no floor yet.
			// A coverage run on a subset of test files fails this floor by design.
			thresholds: {
				"src/core/**": {
					lines: 80,
					statements: 80,
					functions: 80,
					branches: 80,
				},
			},
		},
	},
});
