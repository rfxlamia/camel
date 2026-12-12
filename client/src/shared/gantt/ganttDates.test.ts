import { describe, expect, it } from "vitest";
import { rescheduleDates } from "./ganttDates";

describe("rescheduleDates", () => {
	it("moves both dates of a span", () => {
		expect(
			rescheduleDates("2026-12-08", "2026-12-10", "move", 2),
		).toStrictEqual({ start: "2026-12-10", end: "2026-12-12" });
	});

	it("keeps a missing date missing when a one-day bar moves", () => {
		expect(rescheduleDates(null, "2026-12-10", "move", -1)).toStrictEqual({
			end: "2026-12-09",
		});
	});

	it("adds the dragged edge when a one-day bar is stretched", () => {
		expect(rescheduleDates(null, "2026-12-10", "start", -2)).toStrictEqual({
			start: "2026-12-08",
		});
		expect(rescheduleDates("2026-12-10", null, "end", 3)).toStrictEqual({
			end: "2026-12-13",
		});
	});

	it("pins the other date when a one-day bar is stretched by its set edge", () => {
		// Only a due date: stretching right keeps the old day as the start.
		expect(rescheduleDates(null, "2026-12-10", "end", 3)).toStrictEqual({
			start: "2026-12-10",
			end: "2026-12-13",
		});
		// Only a start date: stretching left keeps the old day as the end.
		expect(rescheduleDates("2026-12-10", null, "start", -2)).toStrictEqual({
			start: "2026-12-08",
			end: "2026-12-10",
		});
	});

	it("saves nothing when a one-day bar is squeezed onto itself", () => {
		expect(rescheduleDates(null, "2026-12-10", "start", 2)).toBeNull();
		expect(rescheduleDates("2026-12-10", null, "end", -2)).toBeNull();
	});

	it("never lets an edge cross the other", () => {
		expect(
			rescheduleDates("2026-12-08", "2026-12-10", "start", 5),
		).toStrictEqual({ start: "2026-12-10" });
	});

	it("is null when nothing would change", () => {
		expect(rescheduleDates("2026-12-08", "2026-12-10", "move", 0)).toBeNull();
		expect(rescheduleDates(null, null, "move", 2)).toBeNull();
		expect(rescheduleDates("2026-12-10", "2026-12-10", "start", 3)).toBeNull();
	});
});
