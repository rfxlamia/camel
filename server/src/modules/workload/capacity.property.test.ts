import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { propertyParams } from "../../lib/property-params.test-support.js";
import { addDays, capacityFor, weekOf, workingDays } from "./capacity.js";

// Property tests for capacity (#414). Replay a failure with
// FC_SEED=<seed> FC_PATH=<path>.

const date = fc
	.integer({ min: 0, max: 2000 })
	.map((offset) => addDays("2025-01-01", offset));
const exception = fc
	.tuple(
		date,
		fc.integer({ min: 0, max: 30 }),
		fc.integer({ min: 0, max: 1440 }),
	)
	.map(([startDate, days, dailyMinutes]) => ({
		startDate,
		endDate: addDays(startDate, days),
		dailyMinutes,
	}));
const weekly = fc.integer({ min: 0, max: 10080 });

describe("capacity properties", () => {
	it("gives every week seven days and five working days", () => {
		fc.assert(
			fc.property(date, (day) => {
				const week = weekOf(day);
				expect(addDays(week.from, 6)).toBe(week.to);
				expect(week.from <= day && day <= week.to).toBe(true);
				expect(workingDays(week)).toHaveLength(5);
			}),
			propertyParams({ seed: 414_001, numRuns: 100 }),
		);
	});

	it("never grows with another exception", () => {
		fc.assert(
			fc.property(
				weekly,
				fc.array(exception, { maxLength: 6 }),
				exception,
				date,
				(minutes, exceptions, extra, day) => {
					const week = weekOf(day);
					const before = capacityFor(minutes, exceptions, week);
					const after = capacityFor(minutes, [...exceptions, extra], week);
					expect(after.capacityMinutes!).toBeLessThanOrEqual(
						before.capacityMinutes!,
					);
					expect(before.capacityMinutes!).toBeLessThanOrEqual(minutes);
				},
			),
			propertyParams({ seed: 414_002, numRuns: 200 }),
		);
	});
});
