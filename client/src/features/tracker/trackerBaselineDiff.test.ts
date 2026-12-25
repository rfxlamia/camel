import { describe, expect, it } from "vitest";
import type { BaselineDetail, BaselineTask } from "./trackerBaselineApi";
import { compareBaseline } from "./trackerBaselineDiff";
import type { TrackerPhase, WorkItem } from "./trackerTypes";

type Dates = [string | null, string | null];

const phase = (id: number, name: string, [startDate, endDate]: Dates) =>
	({ id, name, startDate, endDate }) as TrackerPhase;

const task = (
	id: number,
	dates: Dates = [null, null],
	more: Partial<WorkItem> & { category?: string } = {},
) => {
	const { category = "started", ...fields } = more;
	return {
		id,
		key: `BL-${id}`,
		title: `Task ${id}`,
		source: "tracker",
		phaseId: null,
		startDate: dates[0],
		endDate: dates[1],
		status: { category },
		...fields,
	} as unknown as WorkItem;
};

const savedTask = (
	id: number,
	[startDate, endDate]: Dates = [null, null],
	more: Partial<BaselineTask> = {},
): BaselineTask => ({
	id,
	key: `BL-${id}`,
	title: `Task ${id}`,
	phaseId: null,
	startDate,
	endDate,
	canceled: false,
	...more,
});

const baseline = (
	tasks: BaselineTask[],
	phases: BaselineDetail["phases"] = [],
) => ({ phases, tasks }) as BaselineDetail;

const dates = (start: string | null, end: string | null) => ({ start, end });
const none = { changed: [], added: [], removed: [] };

describe("compareBaseline (#412)", () => {
	it("counts whole days later and earlier", () => {
		const diff = compareBaseline(
			baseline([savedTask(1, ["2026-12-10", "2026-12-20"])]),
			[],
			[task(1, ["2026-12-13", "2026-12-19"])],
		);
		expect(diff.changed).toEqual([
			{
				kind: "task",
				id: 1,
				label: "BL-1 Task 1",
				planned: dates("2026-12-10", "2026-12-20"),
				current: dates("2026-12-13", "2026-12-19"),
				startDays: 3,
				endDays: -1,
				notes: [],
			},
		]);
	});

	it.each([
		["over a daylight-saving change", "2026-03-07", "2026-03-09", 2],
		["over a new year", "2026-12-31", "2027-01-02", 2],
		["over a leap day", "2028-02-28", "2028-03-01", 2],
	])("counts days %s", (_what, from, to, days) => {
		const [row] = compareBaseline(
			baseline([savedTask(1, [from, from])]),
			[],
			[task(1, [to, to])],
		).changed;
		expect([row.startDays, row.endDays]).toEqual([days, days]);
	});

	it("gives no number when a side has no date", () => {
		const [row] = compareBaseline(
			baseline([savedTask(1)]),
			[],
			[task(1, ["2026-12-01", null])],
		).changed;
		expect(row.current).toEqual(dates("2026-12-01", "2026-12-01"));
		expect([row.startDays, row.endDays]).toEqual([null, null]);
	});

	it("reads a board Task's dates as the snapshot does", () => {
		const board = {
			source: "board" as const,
			dueDate: "2026-12-12",
		};
		const diff = compareBaseline(
			baseline([
				savedTask(1, ["2026-12-12", "2026-12-15"]),
				savedTask(2, ["2026-12-12", "2026-12-12"]),
			]),
			[],
			[task(1, ["2026-12-15", null], board), task(2, [null, null], board)],
		);
		expect(diff).toEqual(none);
	});

	it("notes a phase move, also out of a phase that is gone", () => {
		const diff = compareBaseline(
			baseline(
				[
					savedTask(1, undefined, { phaseId: 5 }),
					savedTask(2, undefined, { phaseId: 6 }),
					savedTask(3),
				],
				[
					{ id: 5, name: "Build", startDate: null, endDate: null },
					{ id: 6, name: "Launch", startDate: null, endDate: null },
				],
			),
			[phase(5, "Make", [null, null])],
			[
				task(1),
				task(2, undefined, { phaseId: 5 }),
				task(3, undefined, { phaseId: 99 }),
			],
		);
		expect(diff.changed.map((row) => row.notes)).toEqual([
			["Phase: Build → No phase"],
			["Phase: Launch → Make"],
			["Phase: No phase → Unknown phase"],
		]);
		// Renaming Build is not a change; losing Launch is.
		expect(diff.removed.map((row) => row.label)).toEqual(["Launch"]);
	});

	it("notes cancel and uncancel, and nothing for other edits", () => {
		const diff = compareBaseline(
			baseline([
				savedTask(1),
				savedTask(2, undefined, { canceled: true }),
				savedTask(3, undefined, { title: "Old name" }),
				savedTask(4, undefined, { canceled: true }),
			]),
			[],
			[
				task(1, undefined, { category: "canceled" }),
				task(2),
				task(3, undefined, { category: "completed" }),
				task(4, undefined, { category: "canceled" }),
			],
		);
		expect(diff.changed.map((row) => [row.id, row.notes])).toEqual([
			[1, ["Canceled"]],
			[2, ["No longer canceled"]],
		]);
		expect([diff.added, diff.removed]).toEqual([[], []]);
	});

	it("lists added and removed work, keeping phases and Tasks apart", () => {
		const diff = compareBaseline(
			baseline(
				[savedTask(7, ["2026-12-01", "2026-12-02"])],
				[{ id: 8, name: "Gone", startDate: "2026-12-01", endDate: null }],
			),
			[phase(7, "New", ["2026-12-05", "2026-12-06"])],
			[task(8, ["2026-12-03", "2026-12-04"])],
		);
		const bare = { startDays: null, endDays: null, notes: [] };
		expect(diff.added).toEqual([
			{
				...bare,
				kind: "phase",
				id: 7,
				label: "New",
				planned: null,
				current: dates("2026-12-05", "2026-12-06"),
			},
			{
				...bare,
				kind: "task",
				id: 8,
				label: "BL-8 Task 8",
				planned: null,
				current: dates("2026-12-03", "2026-12-04"),
			},
		]);
		expect(diff.removed).toEqual([
			{
				...bare,
				kind: "phase",
				id: 8,
				label: "Gone",
				planned: dates("2026-12-01", null),
				current: null,
			},
			{
				...bare,
				kind: "task",
				id: 7,
				label: "BL-7 Task 7",
				planned: dates("2026-12-01", "2026-12-02"),
				current: null,
			},
		]);
		expect(diff.changed).toEqual([]);
	});

	it("compares phase dates as stored", () => {
		const [row] = compareBaseline(
			baseline(
				[],
				[{ id: 5, name: "Build", startDate: "2026-12-01", endDate: null }],
			),
			[phase(5, "Build", ["2026-12-01", "2026-12-09"])],
			[],
		).changed;
		expect(row).toMatchObject({ startDays: 0, endDays: null });
	});

	it("compares each of two baselines with the same current plan", () => {
		const first = baseline([savedTask(1, ["2026-12-01", "2026-12-05"])]);
		const second = baseline([
			savedTask(1, ["2026-12-04", "2026-12-08"]),
			savedTask(2),
		]);
		const now = [task(1, ["2026-12-06", "2026-12-10"]), task(3)];
		const against = (saved: BaselineDetail) => {
			const { changed, added, removed } = compareBaseline(saved, [], now);
			return [
				changed.map((row) => [row.id, row.startDays, row.endDays]),
				added.map((row) => row.id),
				removed.map((row) => row.id),
			];
		};
		expect(against(first)).toEqual([[[1, 5, 5]], [3], []]);
		expect(against(second)).toEqual([[[1, 2, 2]], [3], [2]]);
	});
});
