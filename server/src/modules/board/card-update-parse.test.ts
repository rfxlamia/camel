import { describe, expect, it } from "vitest";
import {
	cardDateOrderError,
	parseCardUpdateBody,
} from "./card-update-parse.js";

const WORKSPACE_ID = 1;

describe("parseCardUpdateBody startDate", () => {
	it("accepts a YYYY-MM-DD start date", async () => {
		const parsed = await parseCardUpdateBody(
			{ startDate: "2026-12-08" },
			WORKSPACE_ID,
		);
		expect(parsed).toMatchObject({
			setFields: { start_date: "2026-12-08" },
			flags: { hasStartDate: true, hasSets: true },
		});
	});

	it("clears the start date with an explicit null", async () => {
		const parsed = await parseCardUpdateBody({ startDate: null }, WORKSPACE_ID);
		expect(parsed).toMatchObject({
			setFields: { start_date: null },
			flags: { hasStartDate: true },
		});
	});

	it("rejects a start date that is not YYYY-MM-DD", async () => {
		const parsed = await parseCardUpdateBody(
			{ startDate: "08/12/2026" },
			WORKSPACE_ID,
		);
		expect(parsed).toEqual({
			error: "startDate must be in YYYY-MM-DD format",
		});
	});

	it("leaves start_date untouched when the key is absent", async () => {
		const parsed = await parseCardUpdateBody({ title: "Rename" }, WORKSPACE_ID);
		expect(parsed).toMatchObject({ flags: { hasStartDate: false } });
		expect("error" in parsed ? {} : parsed.setFields).not.toHaveProperty(
			"start_date",
		);
	});
});

describe("cardDateOrderError", () => {
	const flags = (start: boolean, due: boolean) => ({
		hasStartDate: start,
		hasDueDate: due,
	});
	const locked = { start_date: "2026-12-08", due_date: "2026-12-12" };
	const orderError = {
		error: "start date must not be after due date",
		fieldErrors: {
			startDate: "start date must not be after due date",
			dueDate: "start date must not be after due date",
		},
	};

	it("passes a new start on or before the stored due date", () => {
		expect(
			cardDateOrderError(
				{ start_date: "2026-12-12" },
				flags(true, false),
				locked,
			),
		).toBeNull();
	});

	it("rejects a new start after the stored due date", () => {
		expect(
			cardDateOrderError(
				{ start_date: "2026-12-13" },
				flags(true, false),
				locked,
			),
		).toEqual(orderError);
	});

	it("rejects a new due date before the stored start date", () => {
		expect(
			cardDateOrderError(
				{ due_date: "2026-12-07" },
				flags(false, true),
				locked,
			),
		).toEqual(orderError);
	});

	it("uses both values when one PATCH sends both", () => {
		const bothFlags = flags(true, true);
		expect(
			cardDateOrderError(
				{ start_date: "2026-12-20", due_date: "2026-12-22" },
				bothFlags,
				locked,
			),
		).toBeNull();
		expect(
			cardDateOrderError(
				{ start_date: "2026-12-22", due_date: "2026-12-20" },
				bothFlags,
				locked,
			),
		).toEqual(orderError);
	});

	it("passes when either side is cleared or missing", () => {
		expect(
			cardDateOrderError({ due_date: null }, flags(false, true), locked),
		).toBeNull();
		expect(
			cardDateOrderError({ start_date: "2026-12-30" }, flags(true, false), {
				start_date: null,
				due_date: null,
			}),
		).toBeNull();
	});

	it("does not check when neither date is in the PATCH", () => {
		expect(
			cardDateOrderError({}, flags(false, false), {
				start_date: "2026-12-20",
				due_date: "2026-12-01",
			}),
		).toBeNull();
	});
});
