import { defineConfig } from "vitest/config";

export default defineConfig({
	test: {
		// Keep test runs light on shared machines; CLI --maxWorkers can override.
		maxWorkers: 1,
		// Browser tests use jsdom by default; audited pure suites opt into Node
		// with a per-file @vitest-environment directive.
		environment: "jsdom",
		setupFiles: ["./src/shared/testSetup.ts"],
		include: ["src/**/*.test.{ts,tsx}"],
		env: {
			NODE_ENV: "test",
		},
		// jsdom integration tests inflate up to ~8x under parallel CPU load; the
		// heaviest reaches 10.9s against the 5s default with no hang to catch.
		testTimeout: 20000,
		// Opt-in via `npm run test:coverage`; informational only, no thresholds
		// until a baseline exists (#109). `include` lists untested files at 0%.
		coverage: {
			provider: "v8",
			include: ["src/**/*.{ts,tsx}"],
			exclude: [
				"src/**/*.test.{ts,tsx}",
				"src/**/*.test-support.{ts,tsx}",
				"src/**/*.d.ts",
				"src/**/*.generated.{ts,tsx}",
				"src/**/generated/**",
				"src/shared/testSetup.ts",
			],
			reporter: ["text-summary", "json-summary", "lcov"],
			reportsDirectory: "./coverage",
			reportOnFailure: true,
		},
	},
});
