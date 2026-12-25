import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { propertyParams } from "../../lib/property-params.test-support.js";
import { addDays, weekOf, workingDays } from "./capacity.js";
import { countWorkingDays, shareIn, spreadWindow } from "./effort.js";

// Property tests for effort spreading (#414). Replay a failure with
// FC_SEED=<seed> FC_PATH=<path>.

const offset = fc.integer({ min: 0, max: 800 });
const date = offset.map((n) => addDays("2025-01-01", n));
const maybeDate = fc.option(date, { nil: null });

describe("effort properties", () => {
	it("counts the same working days as listing them", () => {
		fc.assert(
			fc.property(date, fc.integer({ min: -3, max: 60 }), (from, length) => {
				const period = { from, to: addDays(from, length) };
				expect(countWorkingDays(period)).toBe(workingDays(period).length);
			}),
			propertyParams({ seed: 414_003, numRuns: 200 }),
		);
	});

	it("shares over consecutive weeks add up to the whole part", () => {
		fc.assert(
			fc.property(
				maybeDate,
				maybeDate,
				fc.integer({ min: 0, max: 599999 }),
				(startDate, dueDate, minutes) => {
					const window = spreadWindow({
						startDate,
						dueDate,
						sprintStartDate: null,
						sprintEndDate: null,
					});
					if (!window) return;
					let total = 0;
					for (
						let week = weekOf(window.from);
						week.from <= window.to;
						week = weekOf(addDays(week.from, 7))
					) {
						total += shareIn(minutes, window, week);
					}
					expect(total).toBeCloseTo(minutes, 4);
				},
			),
			propertyParams({ seed: 414_004, numRuns: 200 }),
		);
	});
});
