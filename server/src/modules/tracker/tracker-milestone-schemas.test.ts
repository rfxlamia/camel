// #237 (M1): milestone body validation.
import { describe, expect, it } from "vitest";
import { parseWith } from "../../validators/http.js";
import { milestoneBody } from "./tracker-milestone-schemas.js";

const parse = (input: unknown) =>
	parseWith(milestoneBody, input, { fieldErrors: true });

describe("milestoneBody", () => {
	it("accepts a trimmed name and a calendar date", () => {
		expect(parse({ name: "  Beta ", date: "2026-12-20" })).toEqual({
			ok: true,
			data: { name: "Beta", date: "2026-12-20" },
		});
	});

	it("accepts a 200-character name", () => {
		expect(parse({ name: "x".repeat(200), date: "2026-01-01" }).ok).toBe(true);
	});

	it.each([
		[{ name: "   ", date: "2026-12-20" }, "name"],
		[{ name: "x".repeat(201), date: "2026-12-20" }, "name"],
		[{ date: "2026-12-20" }, "name"],
		[{ name: "Beta", date: "2026-13-01" }, "date"],
		[{ name: "Beta", date: "2026-02-30" }, "date"],
		[{ name: "Beta", date: "12/09/2026" }, "date"],
		[{ name: "Beta" }, "date"],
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
