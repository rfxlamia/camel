import { describe, expect, it } from "vitest";
import { sprintAverages } from "./tracker-sprint-trends.js";

const sprint = (
	completed: number,
	effort: { minutes: number | null; missing: number } | null = null,
	endedEarly = false,
) => ({ completed, effort, endedEarly });

describe("sprintAverages", () => {
	it("has nothing to average without a sprint that ran its time", () => {
		const nothing = {
			sprints: 0,
			tasks: null,
			timeSprints: 0,
			minutes: null,
			missing: 0,
		};
		expect(sprintAverages([])).toEqual(nothing);
		expect(
			sprintAverages([sprint(4, { minutes: 60, missing: 0 }, true)]),
		).toEqual(nothing);
	});

	it("leaves a sprint ended early out, and rounds Tasks to one decimal", () => {
		expect(
			sprintAverages([sprint(2), sprint(2), sprint(1), sprint(9, null, true)]),
		).toMatchObject({ sprints: 3, tasks: 1.7, minutes: null, timeSprints: 0 });
	});

	it("averages the known time of the sprints that recorded estimates", () => {
		expect(
			sprintAverages([
				sprint(2, { minutes: 100, missing: 0 }),
				sprint(0, { minutes: 0, missing: 0 }),
				sprint(2, { minutes: null, missing: 2 }),
				// No estimates recorded: not part of the time average.
				sprint(5),
				sprint(1, { minutes: 999, missing: 1 }, true),
			]),
		).toEqual({
			sprints: 4,
			tasks: 2.3,
			timeSprints: 3,
			minutes: 33,
			missing: 2,
		});
	});

	it("does not read time that is all unknown as none", () => {
		expect(
			sprintAverages([sprint(1, { minutes: null, missing: 1 })]),
		).toMatchObject({ minutes: null, timeSprints: 1, missing: 1 });
	});
});
