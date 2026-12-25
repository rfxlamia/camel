import { describe, expect, it } from "vitest";
import {
	type CardTimestamps,
	completionOf,
	computeFlowMetrics,
	computeMetricsHistory,
	formatDuration,
} from "./metrics.js";

const NOW = new Date("2026-06-10T12:00:00Z");

function card(
	createdDaysAgo: number,
	startedDaysAgo: number | null,
	doneDaysAgo: number | null,
): CardTimestamps {
	const at = (daysAgo: number) =>
		new Date(NOW.getTime() - daysAgo * 24 * 60 * 60 * 1000);
	return {
		createdAt: at(createdDaysAgo),
		startedAt: startedDaysAgo === null ? null : at(startedDaysAgo),
		doneAt: doneDaysAgo === null ? null : at(doneDaysAgo),
	};
}

describe("computeFlowMetrics", () => {
	it("returns empty metrics for no cards", () => {
		expect(computeFlowMetrics([], { now: NOW })).toEqual({
			throughput: 0,
			avgLeadTimeMs: null,
			avgCycleTimeMs: null,
			wipCount: 0,
		});
	});

	it("counts throughput as cards done within the window", () => {
		const cards = [
			card(10, 8, 1), // done 1 day ago — inside 7d window
			card(20, 15, 9), // done 9 days ago — outside
			card(5, 3, null), // not done
		];
		const m = computeFlowMetrics(cards, { now: NOW, windowDays: 7 });
		expect(m.throughput).toBe(1);
	});

	it("counts all done cards when no window is given", () => {
		const cards = [card(10, 8, 1), card(20, 15, 9)];
		const m = computeFlowMetrics(cards, { now: NOW });
		expect(m.throughput).toBe(2);
	});

	it("computes lead time from creation to done", () => {
		// created 10 days ago, done 1 day ago → lead time 9 days
		const m = computeFlowMetrics([card(10, 8, 1)], { now: NOW });
		expect(m.avgLeadTimeMs).toBe(9 * 24 * 60 * 60 * 1000);
	});

	it("computes cycle time from started to done", () => {
		// started 8 days ago, done 1 day ago → cycle time 7 days
		const m = computeFlowMetrics([card(10, 8, 1)], { now: NOW });
		expect(m.avgCycleTimeMs).toBe(7 * 24 * 60 * 60 * 1000);
	});

	it("averages across multiple done cards", () => {
		const m = computeFlowMetrics([card(4, 4, 2), card(6, 6, 2)], { now: NOW });
		// lead times: 2d and 4d → avg 3d
		expect(m.avgLeadTimeMs).toBe(3 * 24 * 60 * 60 * 1000);
	});

	it("excludes cards without startedAt from cycle time only", () => {
		const m = computeFlowMetrics([card(4, null, 2)], { now: NOW });
		expect(m.avgLeadTimeMs).toBe(2 * 24 * 60 * 60 * 1000);
		expect(m.avgCycleTimeMs).toBeNull();
	});

	it("counts wip as started-but-not-done cards", () => {
		const cards = [
			card(5, 3, null), // in progress
			card(5, null, null), // backlog
			card(5, 3, 1), // done
		];
		expect(computeFlowMetrics(cards, { now: NOW }).wipCount).toBe(1);
	});
});

describe("computeMetricsHistory", () => {
	const DAY = 24 * 60 * 60 * 1000;

	it("returns the requested number of buckets, oldest first", () => {
		const history = computeMetricsHistory([], { now: NOW, weeks: 4 });
		expect(history).toHaveLength(4);
		expect(new Date(history[0].weekStart).getTime()).toBe(
			NOW.getTime() - 4 * 7 * DAY,
		);
		expect(new Date(history[3].weekStart).getTime()).toBe(
			NOW.getTime() - 7 * DAY,
		);
	});

	it("defaults to 8 weeks", () => {
		expect(computeMetricsHistory([], { now: NOW })).toHaveLength(8);
	});

	it("buckets throughput by done date", () => {
		const cards = [
			card(20, 15, 1), // done 1d ago → last bucket
			card(20, 15, 8), // done 8d ago → second-to-last bucket
			card(20, 15, 8.5), // done 8.5d ago → second-to-last bucket
			card(5, 3, null), // not done → no bucket
		];
		const history = computeMetricsHistory(cards, { now: NOW, weeks: 3 });
		expect(history.map((b) => b.throughput)).toEqual([0, 2, 1]);
	});

	it("computes lead and cycle averages per bucket", () => {
		// done 1d ago: lead 9d, cycle 7d
		const history = computeMetricsHistory([card(10, 8, 1)], {
			now: NOW,
			weeks: 1,
		});
		expect(history[0].avgLeadTimeMs).toBe(9 * DAY);
		expect(history[0].avgCycleTimeMs).toBe(7 * DAY);
	});

	it("leaves averages null in empty buckets", () => {
		const history = computeMetricsHistory([], { now: NOW, weeks: 1 });
		expect(history[0].avgLeadTimeMs).toBeNull();
		expect(history[0].avgCycleTimeMs).toBeNull();
	});

	it("counts wip as of each bucket end", () => {
		const cards = [
			card(20, 15, 1), // in progress 15d ago → wip until done 1d ago
			card(20, 10, null), // started 10d ago, still in progress
		];
		const history = computeMetricsHistory(cards, { now: NOW, weeks: 3 });
		// bucket ends: 14d ago, 7d ago, now
		expect(history.map((b) => b.wipCount)).toEqual([1, 2, 1]);
	});
});

describe("formatDuration", () => {
	it("formats minutes under an hour", () => {
		expect(formatDuration(5 * 60 * 1000)).toBe("5m");
		expect(formatDuration(1000)).toBe("1m");
	});

	it("formats hours under a day", () => {
		expect(formatDuration(3 * 60 * 60 * 1000)).toBe("3h");
		expect(formatDuration(2.5 * 60 * 60 * 1000)).toBe("2.5h");
	});

	it("formats days", () => {
		expect(formatDuration(36 * 60 * 60 * 1000)).toBe("1.5d");
		expect(formatDuration(9 * 24 * 60 * 60 * 1000)).toBe("9d");
	});
});

describe("cards that stopped counting", () => {
	const DAY = 24 * 60 * 60 * 1000;
	const at = (daysAgo: number) => new Date(NOW.getTime() - daysAgo * DAY);
	const gone = (value: CardTimestamps, fromDaysAgo: number) => ({
		...value,
		absences: [{ from: at(fromDaysAgo), to: null }],
	});
	const wipPerWeek = (cards: CardTimestamps[]) =>
		computeMetricsHistory(cards, { weeks: 3, now: NOW }).map((b) => b.wipCount);

	it("keeps the completion of a card deleted in the newest week", () => {
		const cards = [gone(card(5, 4, 2), 1)];
		expect(computeFlowMetrics(cards, { now: NOW }).throughput).toBe(1);
		expect(
			computeMetricsHistory(cards, { weeks: 2, now: NOW }).at(-1)?.throughput,
		).toBe(1);
	});

	it("drops a deleted unfinished card from current WIP, not from past weeks", () => {
		const cards = [gone(card(30, 20, null), 3)];
		expect(computeFlowMetrics(cards, { now: NOW }).wipCount).toBe(0);
		expect(wipPerWeek(cards)).toEqual([1, 1, 0]);
	});

	it("keeps a later completed card in an earlier week's WIP", () => {
		const cards = [gone(card(30, 20, 2), 1)];
		expect(wipPerWeek(cards)).toEqual([1, 1, 0]);
	});

	it("excludes an open absence that starts just after now", () => {
		const cards = [gone(card(30, 20, null), -0.001)];
		expect(computeFlowMetrics(cards, { now: NOW }).wipCount).toBe(0);
		expect(wipPerWeek(cards).at(-1)).toBe(0);
	});

	it.each([
		["starts at the week end", 7, null, 0],
		["ends at the week end", 9, 7, 1],
		["covers the week end", 9, 6, 0],
	])("judges a past week whose absence %s", (_name, from, to, wip) => {
		const cards = [
			{
				...card(30, 20, null),
				absences: [{ from: at(from), to: to === null ? null : at(to) }],
			},
		];
		expect(wipPerWeek(cards)[1]).toBe(wip);
	});

	it("does not count a completion made inside an absence", () => {
		const cards = [
			{ ...card(30, 20, 8), absences: [{ from: at(10), to: at(5) }] },
		];
		expect(computeFlowMetrics(cards, { now: NOW }).throughput).toBe(0);
		expect(
			computeMetricsHistory(cards, { weeks: 3, now: NOW }).map(
				(b) => b.throughput,
			),
		).toEqual([0, 0, 0]);
		expect(completionOf(cards[0])).toBeNull();
	});
});
