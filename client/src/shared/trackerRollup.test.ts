// @vitest-environment node

import { afterEach, describe, expect, it, vi } from "vitest";
import type {
	TrackerItem,
	TrackerPhase,
	TrackerProject,
	TrackerStatusCategory,
} from "../types";
import {
	isPhaseOverdue,
	isProjectOverdue,
	isTaskOverdue,
	phaseBounds,
	rollup,
	sectionBounds,
} from "./trackerRollup";

let nextId = 1;

function taskItem(
	category: TrackerStatusCategory,
	overrides: Partial<TrackerItem> = {},
): TrackerItem {
	const id = nextId++;
	return {
		id,
		key: `CA-${id}`,
		title: "Task",
		description: "",
		status: {
			id: 1,
			kind: "status",
			name: "Status",
			position: 1024,
			colour: "#ccc",
			category,
		},
		priority: null,
		labels: [],
		assignees: [],
		version: 1,
		createdAt: "2026-08-01T00:00:00.000Z",
		updatedAt: "2026-08-01T00:00:00.000Z",
		projectId: null,
		phaseId: null,
		startDate: null,
		endDate: null,
		completedAt: null,
		position: 1024,
		...overrides,
	};
}

function phase(overrides: Partial<TrackerPhase> = {}): TrackerPhase {
	return {
		id: 9,
		projectId: 1,
		name: "Phase",
		subtitle: "",
		startDate: null,
		endDate: null,
		position: 1024,
		version: 1,
		createdAt: "2026-08-01T00:00:00.000Z",
		updatedAt: "2026-08-01T00:00:00.000Z",
		...overrides,
	};
}

function project(overrides: Partial<TrackerProject> = {}): TrackerProject {
	return {
		id: 1,
		name: "Project",
		startDate: null,
		endDate: null,
		position: 1024,
		version: 1,
		phases: [],
		createdAt: "2026-08-01T00:00:00.000Z",
		updatedAt: "2026-08-01T00:00:00.000Z",
		...overrides,
	};
}

describe("rollup", () => {
	it("reports 63% for 5 completed, 2 canceled and 3 started", () => {
		const items = [
			...Array.from({ length: 5 }, () => taskItem("completed")),
			...Array.from({ length: 2 }, () => taskItem("canceled")),
			...Array.from({ length: 3 }, () => taskItem("started")),
		];
		const result = rollup(items);
		expect(result).toMatchObject({ kind: "percent", completed: 5, total: 8 });
		if (result.kind === "percent") {
			expect(Math.round(result.ratio * 100)).toBe(63);
		}
	});

	it("returns no-active-work when every task is canceled", () => {
		const items = [taskItem("canceled"), taskItem("canceled")];
		expect(rollup(items)).toEqual({ kind: "no-active-work" });
	});

	it("returns no-tasks for an empty list", () => {
		expect(rollup([])).toEqual({ kind: "no-tasks" });
	});

	it("reports 100% when every non-canceled task is completed", () => {
		const items = [
			...Array.from({ length: 8 }, () => taskItem("completed")),
			...Array.from({ length: 2 }, () => taskItem("canceled")),
		];
		const result = rollup(items);
		expect(result).toMatchObject({ kind: "percent", completed: 8, total: 8 });
	});

	it("counts phase-less tasks when the caller scopes items to a project", () => {
		const proj = project({ id: 5 });
		const allItems = [
			taskItem("completed", { projectId: 5, phaseId: null }),
			taskItem("started", { projectId: 5, phaseId: 9 }),
			taskItem("started", { projectId: 99, phaseId: null }),
		];
		const scoped = allItems.filter((i) => i.projectId === proj.id);
		const result = rollup(scoped);
		expect(result).toMatchObject({ kind: "percent", completed: 1, total: 2 });
	});
});

describe("rollup with Subtasks (#408)", () => {
	const subtask = (category: TrackerStatusCategory) =>
		({
			...taskItem(category),
			parent: { id: 1, key: "CA-1", title: "Task" },
		}) as TrackerItem;

	it("counts a Task once, not again for its Subtasks", () => {
		const items = [
			taskItem("completed"),
			subtask("completed"),
			subtask("completed"),
			taskItem("started"),
			subtask("started"),
		];
		expect(rollup(items)).toEqual({
			kind: "percent",
			completed: 1,
			total: 2,
			ratio: 0.5,
		});
	});

	it("shows no tasks when only Subtasks are in view", () => {
		expect(rollup([subtask("completed")])).toEqual({ kind: "no-tasks" });
	});

	it("still leaves canceled Tasks out", () => {
		const items = [
			taskItem("canceled"),
			taskItem("completed"),
			subtask("started"),
		];
		expect(rollup(items)).toMatchObject({ completed: 1, total: 1 });
		expect(rollup([taskItem("canceled"), subtask("completed")])).toEqual({
			kind: "no-active-work",
		});
	});
});

describe("isTaskOverdue", () => {
	afterEach(() => vi.useRealTimers());

	it("is true for a past end date with a live status", () => {
		vi.setSystemTime(new Date("2026-10-05T12:00:00"));
		expect(isTaskOverdue(taskItem("started", { endDate: "2026-09-20" }))).toBe(
			true,
		);
	});

	it("is false for completed", () => {
		vi.setSystemTime(new Date("2026-10-05T12:00:00"));
		expect(
			isTaskOverdue(taskItem("completed", { endDate: "2026-09-20" })),
		).toBe(false);
	});

	it("is false for canceled", () => {
		vi.setSystemTime(new Date("2026-10-05T12:00:00"));
		expect(isTaskOverdue(taskItem("canceled", { endDate: "2026-09-20" }))).toBe(
			false,
		);
	});

	it("is false with no end date", () => {
		vi.setSystemTime(new Date("2026-10-05T12:00:00"));
		expect(isTaskOverdue(taskItem("started", { endDate: null }))).toBe(false);
	});

	it("is false when end equals today", () => {
		vi.setSystemTime(new Date("2026-09-20T12:00:00"));
		expect(isTaskOverdue(taskItem("started", { endDate: "2026-09-20" }))).toBe(
			false,
		);
	});
});

describe("phaseBounds", () => {
	it("returns derived MIN/MAX when no explicit date is set", () => {
		const ph = phase({ startDate: null, endDate: null });
		const items = [
			taskItem("started", { startDate: "2026-09-05", endDate: "2026-09-15" }),
			taskItem("started", { startDate: "2026-09-01", endDate: "2026-09-25" }),
		];
		expect(phaseBounds(ph, items)).toEqual({
			startDate: "2026-09-01",
			endDate: "2026-09-25",
		});
	});

	it("honours an explicit start with a derived end (per-field fallback)", () => {
		const ph = phase({ startDate: "2026-09-01", endDate: null });
		const items = [
			taskItem("started", { startDate: "2026-09-10", endDate: "2026-09-25" }),
		];
		expect(phaseBounds(ph, items)).toEqual({
			startDate: "2026-09-01",
			endDate: "2026-09-25",
		});
	});
});

describe("sectionBounds", () => {
	it("returns derived MIN/MAX when phase is null", () => {
		const items = [
			taskItem("started", { startDate: "2026-09-05", endDate: "2026-09-15" }),
			taskItem("started", { startDate: "2026-09-01", endDate: "2026-09-25" }),
		];
		expect(sectionBounds(null, items)).toEqual({
			startDate: "2026-09-01",
			endDate: "2026-09-25",
		});
	});

	it("delegates to phaseBounds and honours explicit-date override when phase is set", () => {
		const ph = phase({ startDate: "2026-09-01", endDate: null });
		const items = [
			taskItem("started", { startDate: "2026-09-10", endDate: "2026-09-25" }),
		];
		expect(sectionBounds(ph, items)).toEqual({
			startDate: "2026-09-01",
			endDate: "2026-09-25",
		});
	});
});

describe("isPhaseOverdue", () => {
	afterEach(() => vi.useRealTimers());

	it("is true when the end has passed, even with every task completed or canceled", () => {
		vi.setSystemTime(new Date("2026-10-05T12:00:00"));
		const ph = phase({ id: 9, endDate: "2026-09-20" });
		const items = [
			taskItem("completed", { phaseId: 9 }),
			taskItem("canceled", { phaseId: 9 }),
		];
		expect(isPhaseOverdue(ph, items)).toBe(true);
	});

	it("is false once the phase is completed, and on its end day", () => {
		vi.setSystemTime(new Date("2026-10-05T12:00:00"));
		const done = phase({
			id: 9,
			endDate: "2026-09-20",
			completedOn: "2026-10-01",
		});
		expect(isPhaseOverdue(done, [])).toBe(false);
		expect(isPhaseOverdue(phase({ id: 9, endDate: "2026-10-05" }), [])).toBe(
			false,
		);
	});

	it("is false without an end date, and a late open task still makes an open phase overdue", () => {
		vi.setSystemTime(new Date("2026-10-05T12:00:00"));
		expect(isPhaseOverdue(phase({ id: 9, endDate: null }), [])).toBe(false);
		const late = taskItem("started", { phaseId: 9, endDate: "2026-09-01" });
		expect(
			isPhaseOverdue(phase({ id: 9, endDate: "2026-12-01" }), [late]),
		).toBe(true);
		const completed = phase({
			id: 9,
			endDate: "2026-12-01",
			completedOn: "2026-10-01",
		});
		expect(isPhaseOverdue(completed, [late])).toBe(false);
	});

	it("is true for a past explicit end with zero tasks", () => {
		vi.setSystemTime(new Date("2026-10-05T12:00:00"));
		const ph = phase({ id: 9, endDate: "2026-09-20" });
		expect(isPhaseOverdue(ph, [])).toBe(true);
	});
});

describe("isProjectOverdue", () => {
	afterEach(() => vi.useRealTimers());

	it("inherits overdue from a date-only overdue phase", () => {
		vi.setSystemTime(new Date("2026-10-05T12:00:00"));
		const overduePhase = phase({ id: 9, projectId: 1, endDate: "2026-09-20" });
		const proj = project({ id: 1, phases: [overduePhase] });
		const items = [
			taskItem("started", { projectId: 1, phaseId: 9, endDate: null }),
			taskItem("started", { projectId: 1, phaseId: null, endDate: null }),
		];
		expect(isProjectOverdue(proj, items)).toBe(true);
	});
});

it("environment contract: node without DOM", () => {
	expect(typeof window).toBe("undefined");
	expect(typeof document).toBe("undefined");
	expect(process.env.NODE_ENV).toBe("test");
});
