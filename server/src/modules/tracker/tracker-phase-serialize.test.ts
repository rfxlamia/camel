// @vitest-environment node
import { describe, expect, it } from "vitest";
import { formatDate, serializePhase } from "./tracker-phase-serialize.js";

// node-postgres parses a DATE column into a Date at local midnight. Run this
// file under TZ=Asia/Jakarta to see the old toISOString() answer 2026-12-24.
describe("formatDate", () => {
	it("keeps the calendar day of a DATE read at local midnight", () => {
		expect(formatDate(new Date(2026, 11, 25))).toBe("2026-12-25");
		expect(formatDate(new Date(2027, 0, 1))).toBe("2027-01-01");
	});

	it("passes strings and null through", () => {
		expect(formatDate("2026-12-25T00:00:00.000Z")).toBe("2026-12-25");
		expect(formatDate(null)).toBeNull();
	});

	it("serializes a one-day phase with the same start and end", () => {
		const day = new Date(2026, 11, 25);
		const phase = serializePhase({
			id: 1,
			project_id: 2,
			name: "Freeze",
			subtitle: "",
			start_date: day,
			end_date: day,
			position: 1,
			version: 1,
			created_at: "2026-12-01T00:00:00.000Z",
			updated_at: "2026-12-01T00:00:00.000Z",
		});
		expect([phase.startDate, phase.endDate]).toEqual([
			"2026-12-25",
			"2026-12-25",
		]);
	});
});
