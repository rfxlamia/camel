// @vitest-environment node
process.env.TZ = "America/New_York";

import { describe, expect, it } from "vitest";
import {
	type CompletionSelection,
	completionWindow,
	doneAtInWindow,
} from "./doneCompletionFilter";

const SATURDAY = new Date(2026, 11, 19, 15, 0, 0, 0);
const SUNDAY = new Date(2026, 11, 20, 15, 0, 0, 0);

function matches(
	doneAt: string | null,
	selection: CompletionSelection,
	now: Date,
): boolean {
	return doneAtInWindow(doneAt, completionWindow(selection, now));
}

describe("done completion window", () => {
	it("pins the viewer zone to New York for December", () => {
		expect(new Date(2026, 11, 19).getTimezoneOffset()).toBe(300);
	});

	it("treats Semua as an open window, including a null completion", () => {
		expect(matches(null, { preset: "semua" }, SATURDAY)).toBe(true);
		expect(
			matches("2026-01-01T00:00:00.000Z", { preset: "semua" }, SATURDAY),
		).toBe(true);
	});

	it("keeps Hari ini inside the viewer's local Saturday", () => {
		const selection = { preset: "hari-ini" } as const;
		expect(matches("2026-12-19T04:30:00.000Z", selection, SATURDAY)).toBe(
			false,
		);
		expect(matches("2026-12-19T05:00:00.000Z", selection, SATURDAY)).toBe(true);
		expect(matches("2026-12-20T04:59:59.999Z", selection, SATURDAY)).toBe(true);
		expect(matches("2026-12-20T05:00:00.000Z", selection, SATURDAY)).toBe(
			false,
		);
		expect(matches(null, selection, SATURDAY)).toBe(false);
	});

	it("keeps Kemarin inside the previous local day", () => {
		const selection = { preset: "kemarin" } as const;
		expect(matches("2026-12-18T05:00:00.000Z", selection, SATURDAY)).toBe(true);
		expect(matches("2026-12-19T04:30:00.000Z", selection, SATURDAY)).toBe(true);
		expect(matches("2026-12-19T05:00:00.000Z", selection, SATURDAY)).toBe(
			false,
		);
		expect(matches("2026-12-18T04:30:00.000Z", selection, SATURDAY)).toBe(
			false,
		);
		expect(matches(null, selection, SATURDAY)).toBe(false);
	});

	it("ends Minggu ini at the next local midnight, not on Sunday night", () => {
		const selection = { preset: "minggu-ini" } as const;
		expect(matches("2026-12-19T20:00:00.000Z", selection, SATURDAY)).toBe(true);
		expect(matches("2026-12-20T05:00:00.000Z", selection, SATURDAY)).toBe(
			false,
		);
		expect(matches("2026-12-20T20:00:00.000Z", selection, SATURDAY)).toBe(
			false,
		);
	});

	it("starts Minggu ini on Monday even when today is Sunday", () => {
		const selection = { preset: "minggu-ini" } as const;
		expect(matches("2026-12-14T04:59:59.999Z", selection, SUNDAY)).toBe(false);
		expect(matches("2026-12-14T05:00:00.000Z", selection, SUNDAY)).toBe(true);
		expect(matches("2026-12-20T20:00:00.000Z", selection, SUNDAY)).toBe(true);
		expect(matches("2026-12-21T05:00:00.000Z", selection, SUNDAY)).toBe(false);
		expect(matches(null, selection, SUNDAY)).toBe(false);
	});

	it("includes both ends of a one-day range that is not today", () => {
		const selection = {
			preset: "rentang",
			start: "2026-12-19",
			end: "2026-12-19",
		} as const;
		expect(matches("2026-12-19T04:30:00.000Z", selection, SUNDAY)).toBe(false);
		expect(matches("2026-12-19T05:00:00.000Z", selection, SUNDAY)).toBe(true);
		expect(matches("2026-12-20T04:59:59.999Z", selection, SUNDAY)).toBe(true);
		expect(matches("2026-12-20T05:00:00.000Z", selection, SUNDAY)).toBe(false);
	});

	it("matches a past one-day range to that local day, not to today", () => {
		const selection = {
			preset: "rentang",
			start: "2026-12-18",
			end: "2026-12-18",
		} as const;
		expect(matches("2026-12-18T05:00:00.000Z", selection, SATURDAY)).toBe(true);
		expect(matches("2026-12-19T04:30:00.000Z", selection, SATURDAY)).toBe(true);
		expect(matches("2026-12-19T05:00:00.000Z", selection, SATURDAY)).toBe(
			false,
		);
		expect(matches("2026-12-18T04:30:00.000Z", selection, SATURDAY)).toBe(
			false,
		);
	});

	it("matches nothing when the range is inverted, including a day between the dates", () => {
		const selection = {
			preset: "rentang",
			start: "2026-12-20",
			end: "2026-12-18",
		} as const;
		const noon = new Date(2026, 11, 19, 12, 0, 0, 0).toISOString();
		expect(matches(noon, selection, SATURDAY)).toBe(false);
		expect(matches("2026-12-18T12:00:00.000Z", selection, SATURDAY)).toBe(
			false,
		);
	});

	it("stays open until both range dates are valid", () => {
		const openSelections: CompletionSelection[] = [
			{ preset: "rentang" },
			{ preset: "rentang", start: "2026-12-19", end: "" },
			{ preset: "rentang", start: "", end: "2026-12-19" },
			{ preset: "rentang", start: "2026-02-31", end: "2026-02-31" },
		];
		for (const selection of openSelections) {
			expect(matches(null, selection, SATURDAY)).toBe(true);
			expect(matches("2020-01-01T00:00:00.000Z", selection, SATURDAY)).toBe(
				true,
			);
		}
	});

	it("keeps the short spring-forward day through the real next midnight", () => {
		const now = new Date(2026, 2, 8, 15, 0, 0, 0);
		const selection = { preset: "hari-ini" } as const;
		expect(matches("2026-03-09T03:30:00.000Z", selection, now)).toBe(true);
		expect(matches("2026-03-09T04:30:00.000Z", selection, now)).toBe(false);
		expect(matches("2026-03-09T05:00:00.000Z", selection, now)).toBe(false);
	});

	it("keeps the long fall-back day through the real next midnight", () => {
		const now = new Date(2026, 10, 1, 15, 0, 0, 0);
		const selection = { preset: "hari-ini" } as const;
		expect(matches("2026-11-02T04:30:00.000Z", selection, now)).toBe(true);
		expect(matches("2026-11-02T05:00:00.000Z", selection, now)).toBe(false);
	});

	it("steps Kemarin back one local calendar day across the fall-back", () => {
		const now = new Date(2026, 10, 2, 15, 0, 0, 0);
		expect(
			matches("2026-11-01T04:30:00.000Z", { preset: "kemarin" }, now),
		).toBe(true);
	});
});
