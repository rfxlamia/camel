import { defineConfig } from "vitest/config";

export default defineConfig({
	test: {
		// Keep test runs light on shared machines; CLI --maxWorkers can override.
		maxWorkers: 1,
		include: ["src/**/*.test.ts"],
		env: {
			NODE_ENV: "test",
		},
		// Opt-in via `npm run test:coverage`; informational only, no thresholds
		// until a baseline exists (#109). Env-gated integration suites skip in
		// this run, so modules covered only by them read low.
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
		},
	},
});
