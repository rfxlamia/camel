// @vitest-environment node
import { describe, expect, it } from "vitest";
import { phaseSchedule } from "./trackerPhaseSchedule";
import type { TrackerPhase, WorkItem } from "./trackerTypes";

const phase = (patch: Partial<TrackerPhase> = {}) =>
	({
		id: 1,
		startDate: "2026-12-01",
		endDate: "2026-12-10",
		completedOn: null,
		...patch,
	}) as TrackerPhase;
const task = (patch: Partial<WorkItem> = {}) =>
	({
		id: 1,
		status: { category: "started" },
		startDate: null,
		endDate: null,
		...patch,
	}) as unknown as WorkItem;
const TODAY = "2026-12-05";

describe("phaseSchedule forecast", () => {
	it("is the latest end among scheduled Tasks, finished ones included", () => {
		const items = [
			task({ startDate: "2026-12-02", endDate: "2026-12-08" }),
			task({
				id: 2,
				status: { category: "completed" } as WorkItem["status"],
				startDate: "2026-12-03",
				endDate: "2026-12-14",
			}),
		];
		expect(phaseSchedule(phase(), items, TODAY).forecastEnd).toBe("2026-12-14");
	});

	it("leaves out canceled Tasks, Subtasks and unscheduled Tasks", () => {
		const items = [
			task({ id: 1 }),
			task({
				id: 2,
				status: { category: "canceled" } as WorkItem["status"],
				endDate: "2027-01-01",
			}),
			task({
				id: 3,
				endDate: "2027-02-01",
				parent: { id: 9, key: "T-9", title: "x" },
			}),
			task({ id: 4, startDate: "2026-12-06" }),
		];
		expect(phaseSchedule(phase(), items, TODAY).forecastEnd).toBe("2026-12-06");
		expect(phaseSchedule(phase(), [task()], TODAY).forecastEnd).toBeNull();
	});

	it("is none for a completed phase", () => {
		const items = [task({ startDate: "2026-12-02", endDate: "2026-12-08" })];
		const done = phase({ completedOn: "2026-12-09" });
		expect(phaseSchedule(done, items, TODAY)).toEqual({
			forecastEnd: null,
			provisional: null,
			overdue: false,
		});
	});
});

describe("phaseSchedule provisional span", () => {
	const items = [
		task({ startDate: "2026-12-03", endDate: "2026-12-07" }),
		task({ id: 2, startDate: "2026-12-05", endDate: "2026-12-12" }),
	];
	it("shows the Tasks' span when the phase has no planned dates", () => {
		const bare = phase({ startDate: null, endDate: null });
		expect(phaseSchedule(bare, items, TODAY).provisional).toEqual({
			start: "2026-12-03",
			end: "2026-12-12",
		});
	});
	it("keeps a planned side and fills the other from the Tasks", () => {
		const half = phase({ startDate: "2026-12-01", endDate: null });
		expect(phaseSchedule(half, items, TODAY).provisional).toEqual({
			start: "2026-12-01",
			end: "2026-12-12",
		});
	});
	it("is none with both dates planned or with no scheduled Task", () => {
		expect(phaseSchedule(phase(), items, TODAY).provisional).toBeNull();
		const bare = phase({ startDate: null, endDate: null });
		expect(phaseSchedule(bare, [task()], TODAY).provisional).toBeNull();
	});
});

describe("phaseSchedule overdue", () => {
	it("follows the end date and completion", () => {
		const past = phase({ endDate: "2026-12-04" });
		expect(phaseSchedule(past, [], TODAY).overdue).toBe(true);
		expect(phaseSchedule(phase({ endDate: TODAY }), [], TODAY).overdue).toBe(
			false,
		);
		const done = phase({ endDate: "2026-12-04", completedOn: "2026-12-06" });
		expect(phaseSchedule(done, [], TODAY).overdue).toBe(false);
	});
});
