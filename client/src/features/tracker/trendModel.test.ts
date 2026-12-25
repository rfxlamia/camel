import { describe, expect, it } from "vitest";
import { trends } from "./sprintTrends.test-support";
import { trendPoints } from "./trendModel";

describe("trendPoints", () => {
	it("keeps sprints ended early in a series of their own, and labelled", () => {
		expect(trendPoints(trends, "tasks")).toEqual([
			{ label: "Sprint 1", full: 4, early: null },
			{ label: "Sprint 2 (early)", full: null, early: 1 },
			{ label: "Sprint 3", full: 2, early: null },
			{ label: "Sprint 4", full: 0, early: null },
		]);
	});

	it("draws no bar for time that is not recorded or unknown", () => {
		expect(trendPoints(trends, "time")).toEqual([
			{ label: "Sprint 1", full: 1.5, early: null },
			{ label: "Sprint 2 (early)", full: null, early: null },
			{ label: "Sprint 3", full: null, early: null },
			{ label: "Sprint 4", full: 0, early: null },
		]);
	});
});
