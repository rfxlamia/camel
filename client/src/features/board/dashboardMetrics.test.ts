import { describe, expect, it } from "vitest";
import type { MetricsHistoryBucket } from "./boardTypes";
import {
	COLORS,
	countDelta,
	durationDelta,
	toChartPoints,
} from "./dashboardMetrics";

const DAY = 24 * 60 * 60 * 1000;

describe("countDelta", () => {
	it("returns null without both weeks", () => {
		expect(countDelta(3, undefined, "up")).toBeNull();
	});
	it("labels flat, good and bad changes", () => {
		expect(countDelta(2, 2, "up")).toEqual({
			direction: "flat",
			tone: "flat",
			text: "same as last week",
		});
		expect(countDelta(5, 3, "up")).toEqual({
			direction: "up",
			tone: "good",
			text: "+2 vs last week",
		});
		expect(countDelta(1, 3, "up")?.tone).toBe("bad");
		expect(countDelta(1, 3, "neutral")).toEqual({
			direction: "down",
			tone: "flat",
			text: "−2 vs last week",
		});
	});
});

describe("durationDelta", () => {
	it("treats sub-minute changes as flat and longer durations as worse", () => {
		expect(durationDelta(DAY + 30_000, DAY)?.direction).toBe("flat");
		expect(durationDelta(3 * DAY, 2 * DAY)).toEqual({
			direction: "up",
			tone: "bad",
			text: "+1d vs last week",
		});
		expect(durationDelta(DAY, 2 * DAY)?.tone).toBe("good");
		expect(durationDelta(null, DAY)).toBeNull();
	});
});

describe("toChartPoints", () => {
	it("converts durations to days and keeps empty weeks at 0", () => {
		const weeks = [
			{
				weekStart: "2026-11-30T12:00:00Z",
				throughput: 0,
				avgLeadTimeMs: null,
				avgCycleTimeMs: 1.5 * DAY,
				wipCount: 0,
			},
		] as MetricsHistoryBucket[];
		const [point] = toChartPoints(weeks);
		expect(point.throughput).toBe(0);
		expect(point.leadDays).toBeNull();
		expect(point.cycleDays).toBe(1.5);
		expect(point.wip).toBe(0);
	});
});

describe("COLORS", () => {
	it("uses the brief palette (sRGB of the brief OKLCH tokens)", () => {
		expect(COLORS).toEqual({
			throughput: "#7359cc", // primary-600
			leadTime: "#b0522f", // accent-600
			cycleTime: "#1777b8", // info-500
			wip: "#1c8742", // success-500
			grid: "#e4e4e8", // neutral-200
			tick: "#686870", // neutral-600
		});
	});
});
