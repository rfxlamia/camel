import { describe, expect, it } from "vitest";
import { burndownPoints, signedFigure } from "./burndownModel";
import { taskBurndown, timeBurndown } from "./sprintBurndown.test-support";

describe("burndownPoints", () => {
	it("starts with the scope and keeps added and taken out apart", () => {
		expect(burndownPoints(taskBurndown)).toEqual([
			{ label: "Start", remaining: 3, completed: 0, added: 0, takenOut: 0 },
			{ label: "2 Mar", remaining: 3, completed: 1, added: 2, takenOut: -1 },
			{ label: "3 Mar", remaining: 1, completed: 1, added: 0, takenOut: -1 },
		]);
	});

	it("plots time in hours, a smaller estimate as work taken out", () => {
		expect(burndownPoints(timeBurndown)).toEqual([
			{ label: "Start", remaining: 3, completed: 0, added: 0, takenOut: 0 },
			{
				label: "2 Mar",
				remaining: 1.5,
				completed: 1,
				added: 0,
				takenOut: -0.5,
			},
		]);
	});
});

describe("signedFigure", () => {
	it("puts one sign before a duration or a count", () => {
		expect(signedFigure(-90, "time")).toBe("-1h 30m");
		expect(signedFigure(30, "time")).toBe("+30m");
		expect(signedFigure(0, "time")).toBe("0m");
		expect(signedFigure(-2, "tasks")).toBe("-2");
	});
});
