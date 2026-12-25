// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
	addDays,
	dayDiff,
	mondayOf,
	placeBar,
	weekdayLabel,
	weekSpans,
} from "../../shared/gantt/ganttDates";
import {
	buildTimeline,
	itemDates,
	itemPercent,
	placePhaseMarkers,
} from "./trackerTimelineModel";
import type { TrackerPhase, TrackerProject, WorkItem } from "./trackerTypes";

function item(patch: Partial<WorkItem> & { id: number }): WorkItem {
	return {
		key: `T-${patch.id}`,
		title: `Item ${patch.id}`,
		description: "",
		projectId: 1,
		phaseId: null,
		startDate: null,
		endDate: null,
		status: {
			id: 1,
			kind: "status",
			name: "Todo",
			position: 1,
			colour: "#999",
			category: "backlog",
		} as const,
		priority: null,
		labels: [],
		assignees: [],
		version: 1,
		createdAt: "2026-12-01T00:00:00Z",
		updatedAt: "2026-12-01T00:00:00Z",
		source: "tracker",
		...patch,
	} as WorkItem;
}

function phase(id: number, name: string, position: number): TrackerPhase {
	return {
		id,
		projectId: 1,
		name,
		subtitle: "",
		startDate: null,
		endDate: null,
		position,
		version: 1,
		createdAt: "",
		updatedAt: "",
	};
}

describe("day math", () => {
	it("finds the Monday of a week", () => {
		expect(mondayOf("2026-12-09")).toBe("2026-12-07");
		expect(mondayOf("2026-12-07")).toBe("2026-12-07");
		expect(mondayOf("2026-12-13")).toBe("2026-12-07");
		expect(mondayOf("2027-01-01")).toBe("2026-12-28");
	});
	it("adds days across months and counts days between dates", () => {
		expect(addDays("2026-12-28", 7)).toBe("2027-01-04");
		expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
		expect(dayDiff("2026-12-07", "2026-12-20")).toBe(13);
	});
	it("labels weekdays from the date itself, whatever the time zone", () => {
		expect(weekdayLabel("2026-12-07")).toBe("Mon");
		expect(weekdayLabel("2026-12-13")).toBe("Sun");
	});
});

describe("itemDates", () => {
	it("uses start and end, falling back to whichever date exists", () => {
		expect(
			itemDates(
				item({ id: 1, startDate: "2026-12-08", endDate: "2026-12-10" }),
			),
		).toEqual({ start: "2026-12-08", end: "2026-12-10" });
		expect(itemDates(item({ id: 1, startDate: "2026-12-08" }))).toEqual({
			start: "2026-12-08",
			end: "2026-12-08",
		});
		expect(itemDates(item({ id: 1, endDate: "2026-12-10" }))).toEqual({
			start: "2026-12-10",
			end: "2026-12-10",
		});
		expect(
			itemDates(item({ id: 1, source: "board", dueDate: "2026-12-11" })),
		).toEqual({ start: "2026-12-11", end: "2026-12-11" });
		expect(
			itemDates(
				item({
					id: 1,
					source: "board",
					startDate: "2026-12-01",
					dueDate: "2026-12-11",
				}),
			),
		).toEqual({ start: "2026-12-01", end: "2026-12-11" });
		expect(
			itemDates(
				item({ id: 1, startDate: "2026-12-12", endDate: "2026-12-09" }),
			),
		).toEqual({ start: "2026-12-09", end: "2026-12-12" });
		expect(itemDates(item({ id: 1 }))).toBe(null);
	});
});

describe("itemPercent", () => {
	it("is 100 when done, else the checklist ratio, else 0", () => {
		const done = {
			id: 3,
			kind: "status",
			name: "Done",
			position: 3,
			colour: "#0a0",
			category: "completed",
		} as const;
		expect(
			itemPercent(
				item({ id: 1, status: done, checklist: { done: 0, total: 2 } }),
			),
		).toBe(100);
		expect(itemPercent(item({ id: 1, checklist: { done: 2, total: 3 } }))).toBe(
			67,
		);
		expect(itemPercent(item({ id: 1, checklist: { done: 0, total: 0 } }))).toBe(
			0,
		);
		expect(itemPercent(item({ id: 1 }))).toBe(0);
	});
});

describe("placeBar", () => {
	const start = "2026-12-07";
	it("places an inclusive bar inside the window", () => {
		expect(
			placeBar({ start: "2026-12-09", end: "2026-12-09" }, start, 14),
		).toEqual({ startCol: 2, span: 1, clippedStart: false, clippedEnd: false });
		expect(
			placeBar({ start: "2026-12-15", end: "2026-12-20" }, start, 14),
		).toEqual({ startCol: 8, span: 6, clippedStart: false, clippedEnd: false });
	});
	it("clips at the edges and drops bars wholly outside", () => {
		expect(
			placeBar({ start: "2026-12-01", end: "2026-12-30" }, start, 14),
		).toEqual({ startCol: 0, span: 14, clippedStart: true, clippedEnd: true });
		expect(
			placeBar({ start: "2026-11-01", end: "2026-12-06" }, start, 14),
		).toBe(null);
		expect(
			placeBar({ start: "2026-12-21", end: "2026-12-22" }, start, 14),
		).toBe(null);
	});
});

describe("buildTimeline", () => {
	it("groups by phase position, then No phase, with rows and unscheduled items", () => {
		const project = {
			id: 1,
			phases: [phase(20, "Build", 2000), phase(10, "Design", 1000)],
		} as unknown as TrackerProject;
		const byPhase = new Map<number | null, WorkItem[]>([
			[
				10,
				[
					item({
						id: 1,
						phaseId: 10,
						startDate: "2026-12-08",
						assignees: [{ id: 5, username: "budi", displayName: "Budi" }],
					}),
					item({ id: 2, phaseId: 10 }),
				],
			],
			[
				null,
				[
					item({
						id: 3,
						endDate: "2026-12-09",
						assignees: [{ id: 6, username: "ayu", displayName: "" }],
					}),
				],
			],
		]);
		const t = buildTimeline(project, byPhase, "2026-12-07", 14);
		expect(t.days).toHaveLength(14);
		expect(t.days[0]).toBe("2026-12-07");
		expect(t.groups.map((g) => g.name)).toEqual([
			"Design",
			"Build",
			"No phase",
		]);
		const design = t.groups[0];
		expect(
			design.rows.map((r) => [r.item.id, r.assignee, r.bar?.startCol]),
		).toEqual([[1, "Budi", 1]]);
		expect(design.unscheduled.map((r) => r.item.id)).toEqual([2]);
		expect(design.rollup).toEqual({
			kind: "percent",
			completed: 0,
			total: 2,
			ratio: 0,
		});
		expect(t.groups[1].rows).toEqual([]);
		expect(t.groups[2].rows[0].assignee).toBe("ayu");
	});
	it("leaves out an empty No phase group and says Unassigned", () => {
		const project = {
			id: 1,
			phases: [phase(10, "Design", 1)],
		} as unknown as TrackerProject;
		const t = buildTimeline(
			project,
			new Map([[10, [item({ id: 1, phaseId: 10, startDate: "2026-12-08" })]]]),
			"2026-12-07",
			14,
		);
		expect(t.groups.map((g) => g.name)).toEqual(["Design"]);
		expect(t.groups[0].rows[0].assignee).toBe("Unassigned");
	});
});

describe("placePhaseMarkers", () => {
	const ph = (
		id: number,
		name: string,
		startDate: string | null,
		endDate: string | null = startDate,
		position = id,
	): TrackerPhase => ({
		id,
		projectId: 1,
		name,
		subtitle: "",
		startDate,
		endDate,
		position,
		version: 1,
		createdAt: "",
		updatedAt: "",
	});
	it("marks one-day phases in the window, 0-based, in date order", () => {
		expect(
			placePhaseMarkers(
				[
					ph(1, "GA", "2026-12-20"),
					ph(2, "Before", "2026-12-06"),
					ph(3, "Beta", "2026-12-07"),
					ph(4, "After", "2026-12-21"),
				],
				"2026-12-07",
				14,
			).map(({ phase, col }) => [phase.name, col]),
		).toEqual([
			["Beta", 0],
			["GA", 13],
		]);
	});

	it("leaves out spans and phases without a full date", () => {
		expect(
			placePhaseMarkers(
				[
					ph(1, "Span", "2026-12-08", "2026-12-10"),
					ph(2, "No dates", null),
					ph(3, "Start only", "2026-12-08", null),
				],
				"2026-12-07",
				14,
			),
		).toEqual([]);
	});
});

describe("weekSpans", () => {
	it("splits a Monday window into whole weeks", () => {
		expect(weekSpans("2026-12-07", 14)).toEqual([
			{ start: "2026-12-07", end: "2026-12-13", startCol: 0, span: 7 },
			{ start: "2026-12-14", end: "2026-12-20", startCol: 7, span: 7 },
		]);
	});

	it("cuts weeks at the window's edges", () => {
		expect(weekSpans("2026-12-09", 7)).toEqual([
			{ start: "2026-12-09", end: "2026-12-13", startCol: 0, span: 5 },
			{ start: "2026-12-14", end: "2026-12-15", startCol: 5, span: 2 },
		]);
	});
});
