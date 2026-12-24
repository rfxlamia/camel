// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
	phaseDatesIncomplete,
	taskHeldUp,
	taskOutsidePhase,
	taskRisks,
} from "./trackerPhaseRisk";
import type { TrackerPhase, WorkItem } from "./trackerTypes";

const status = (category: string) => ({ category }) as WorkItem["status"];
const task = (id: number, patch: Partial<WorkItem> = {}) =>
	({
		id,
		key: `T-${id}`,
		title: `Task ${id}`,
		status: status("started"),
		startDate: null,
		endDate: null,
		...patch,
	}) as unknown as WorkItem;
const phase = (start: string | null, end: string | null) =>
	({ id: 1, startDate: start, endDate: end }) as TrackerPhase;

describe("phaseDatesIncomplete", () => {
	it("flags a phase missing either date or both", () => {
		expect(phaseDatesIncomplete(phase("2026-12-01", null))).toMatch(
			/incomplete/,
		);
		expect(phaseDatesIncomplete(phase(null, "2026-12-09"))).toMatch(
			/incomplete/,
		);
		expect(phaseDatesIncomplete(phase(null, null))).toMatch(/incomplete/);
	});
	it("accepts a span and a one-day phase", () => {
		expect(phaseDatesIncomplete(phase("2026-12-01", "2026-12-09"))).toBeNull();
		expect(phaseDatesIncomplete(phase("2026-12-05", "2026-12-05"))).toBeNull();
	});
});

describe("taskOutsidePhase", () => {
	const p = phase("2026-12-07", "2026-12-18");
	it("flags a start before and an end after the phase, start first", () => {
		expect(
			taskOutsidePhase(
				task(1, { startDate: "2026-12-05", endDate: "2026-12-20" }),
				p,
			),
		).toBe("Starts before the phase (Dec 7)");
		expect(
			taskOutsidePhase(
				task(1, { startDate: "2026-12-08", endDate: "2026-12-20" }),
				p,
			),
		).toBe("Ends after the phase (Dec 18)");
	});
	it("does not flag a task inside, undated, closed, a Subtask, or with no phase dates", () => {
		const inside = { startDate: "2026-12-08", endDate: "2026-12-10" };
		expect(taskOutsidePhase(task(1, inside), p)).toBeNull();
		expect(taskOutsidePhase(task(1), p)).toBeNull();
		const late = { startDate: "2026-12-30", endDate: "2026-12-31" };
		expect(
			taskOutsidePhase(task(1, { ...late, status: status("completed") }), p),
		).toBeNull();
		expect(
			taskOutsidePhase(task(1, { ...late, status: status("canceled") }), p),
		).toBeNull();
		expect(
			taskOutsidePhase(
				task(1, { ...late, parent: { id: 9, key: "T-9", title: "x" } }),
				p,
			),
		).toBeNull();
		expect(taskOutsidePhase(task(1, late), phase(null, null))).toBeNull();
		expect(taskOutsidePhase(task(1, late), undefined)).toBeNull();
	});
	it("checks only the side the phase has", () => {
		const early = { startDate: "2026-12-01", endDate: "2026-12-30" };
		expect(taskOutsidePhase(task(1, early), phase("2026-12-07", null))).toMatch(
			/Starts before/,
		);
		expect(taskOutsidePhase(task(1, early), phase(null, "2026-12-18"))).toMatch(
			/Ends after/,
		);
	});
});

describe("taskHeldUp", () => {
	const a = task(1);
	const b = task(2);
	const byId = (...items: WorkItem[]) => new Map(items.map((i) => [i.id, i]));
	const link = { predecessorId: 1, successorId: 2 };

	it("names the unfinished predecessors", () => {
		expect(taskHeldUp(b, byId(a, b), [link])).toBe("Waiting for T-1 Task 1");
	});
	it("lets go once the predecessor is completed or canceled, or the task is closed", () => {
		for (const category of ["completed", "canceled"]) {
			const closed = task(1, { status: status(category) });
			expect(taskHeldUp(b, byId(closed, b), [link])).toBeNull();
		}
		const done = task(2, { status: status("completed") });
		expect(taskHeldUp(done, byId(a, done), [link])).toBeNull();
	});
	it("skips a predecessor that is not loaded and tasks without links", () => {
		expect(taskHeldUp(b, byId(b), [link])).toBeNull();
		expect(taskHeldUp(a, byId(a, b), [link])).toBeNull();
	});
});

describe("taskRisks", () => {
	const items = new Map([
		[1, task(1)],
		[2, task(2, { startDate: "2026-12-01", endDate: "2026-12-02" })],
	]);
	const links = [{ predecessorId: 1, successorId: 2 }];
	const p = phase("2026-12-07", "2026-12-18");
	const t = items.get(2) as WorkItem;

	it("lists outside-phase, then held-up", () => {
		expect(taskRisks(t, p, items, links, false)).toEqual([
			"Starts before the phase (Dec 7)",
			"Waiting for T-1 Task 1",
		]);
	});
	it("leaves held-up to the date conflict when there is one", () => {
		expect(taskRisks(t, p, items, links, true)).toEqual([
			"Starts before the phase (Dec 7)",
		]);
	});
});
