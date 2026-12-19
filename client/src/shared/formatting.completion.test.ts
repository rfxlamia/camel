// @vitest-environment node
process.env.TZ = "America/New_York";

import { describe, expect, it } from "vitest";
import { formatCompletionInstant } from "./formatting";

describe("formatCompletionInstant", () => {
	it("pins the viewer zone to New York for December", () => {
		expect(new Date(2026, 11, 19).getTimezoneOffset()).toBe(300);
	});

	it("formats an afternoon instant in the viewer's local zone", () => {
		expect(formatCompletionInstant("2026-12-19T20:00:00.000Z")).toBe(
			"19 Dec 2026, 15:00",
		);
	});

	it("formats local midnight and truncates seconds instead of rounding", () => {
		expect(formatCompletionInstant("2026-12-19T05:00:00.000Z")).toBe(
			"19 Dec 2026, 00:00",
		);
		expect(formatCompletionInstant("2026-12-19T05:00:59.999Z")).toBe(
			"19 Dec 2026, 00:00",
		);
	});

	it("uses the local date across the spring-forward hour", () => {
		expect(formatCompletionInstant("2026-03-09T03:30:00.000Z")).toBe(
			"8 Mar 2026, 23:30",
		);
	});

	it("returns null for a missing or unparseable instant", () => {
		expect(formatCompletionInstant(null)).toBeNull();
		expect(formatCompletionInstant("")).toBeNull();
		expect(formatCompletionInstant("nope")).toBeNull();
	});
});
