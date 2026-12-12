// #237 (M1): milestone body validation.
import { describe, expect, it } from "vitest";
import { parseWith } from "../../validators/http.js";
import { milestoneBody } from "./tracker-milestone-schemas.js";

const parse = (input: unknown) =>
	parseWith(milestoneBody, input, { fieldErrors: true });

describe("milestoneBody", () => {
	it("trims dates before it compares the span", () => {
		expect(
			parse({
				name: "Beta",
				startDate: " 2026-12-01 ",
				endDate: " 2026-12-20",
			}),
		).toEqual({
			ok: true,
			data: { name: "Beta", startDate: "2026-12-01", endDate: "2026-12-20" },
		});
		const inverted = parse({
			name: "Beta",
			startDate: " 2026-12-20",
			endDate: "2026-12-01",
		});
		expect(inverted.ok).toBe(false);
		if (!inverted.ok) {
			expect(Object.keys(inverted.body.fieldErrors ?? {})).toContain("endDate");
		}
	});

	it("accepts a trimmed name and an inclusive span", () => {
		expect(
			parse({
				name: "  Beta ",
				startDate: "2026-12-10",
				endDate: "2026-12-20",
			}),
		).toEqual({
			ok: true,
			data: { name: "Beta", startDate: "2026-12-10", endDate: "2026-12-20" },
		});
	});

	it("accepts a 200-character name", () => {
		expect(
			parse({
				name: "x".repeat(200),
				startDate: "2026-01-01",
				endDate: "2026-01-01",
			}).ok,
		).toBe(true);
	});

	it.each([
		[{ name: "   ", startDate: "2026-12-20", endDate: "2026-12-20" }, "name"],
		[
			{ name: "x".repeat(201), startDate: "2026-12-20", endDate: "2026-12-20" },
			"name",
		],
		[{ startDate: "2026-12-20", endDate: "2026-12-20" }, "name"],
		[
			{ name: "Beta", startDate: "2026-13-01", endDate: "2026-12-20" },
			"startDate",
		],
		[
			{ name: "Beta", startDate: "2026-02-30", endDate: "2026-12-20" },
			"startDate",
		],
		[
			{ name: "Beta", startDate: "12/09/2026", endDate: "2026-12-20" },
			"startDate",
		],
		[{ name: "Beta", endDate: "2026-12-20" }, "startDate"],
		[
			{ name: "Beta", startDate: "2026-12-20", endDate: "2026-12-01" },
			"endDate",
		],
	])("rejects %j on %s", (input, field) => {
		const result = parse(input);
		expect(result.ok).toBe(false);
		if (!result.ok) {
			expect(typeof result.body.error).toBe("string");
			expect(Object.keys(result.body.fieldErrors ?? {})).toContain(field);
		}
	});

	it("rejects a non-object body with a message", () => {
		const result = parse(undefined);
		expect(result.ok).toBe(false);
	});
});
