// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
	makeSprint,
	makeWorkItem,
} from "../../shared/trackerFixtures.test-support";
import { planningGroups } from "./sprintPlanning";
import type { TrackerStatusCategory, WorkItem } from "./trackerTypes";

const task = (
	id: number,
	category: TrackerStatusCategory,
	overrides: Partial<WorkItem> = {},
) =>
	makeWorkItem({
		id,
		key: `CA-${id}`,
		projectId: 1,
		status: {
			id: 1,
			kind: "status",
			name: category,
			position: 1,
			colour: "x",
			category,
		},
		...overrides,
	});

describe("planningGroups (S2.1)", () => {
	it("lists each sprint in its order, then the open Tasks without one", () => {
		const sprints = [
			makeSprint({ id: 61, number: 1, state: "running" }),
			makeSprint({ id: 62, number: 2 }),
		];
		const groups = planningGroups(
			[
				task(1, "started", { sprintId: 61, sprintPosition: 2048 }),
				task(2, "completed", { sprintId: 61, sprintPosition: 1024 }),
				task(3, "canceled", { sprintId: 61, sprintPosition: 3072 }),
				task(9, "backlog", { sprintId: null, sprintPosition: null }),
				task(8, "started"),
				task(10, "backlog", { sprintPosition: 5 }),
				task(4, "completed"),
				task(5, "canceled"),
				task(6, "backlog", { projectId: 2 }),
				task(7, "backlog", { parent: { id: 1, key: "CA-1", title: "T" } }),
				task(11, "backlog", { sprintId: 99, sprintPosition: 1 }),
			],
			1,
			sprints,
		);
		expect(
			groups.map(({ sprint, items }) => [
				sprint?.id ?? null,
				items.map((item) => item.id),
			]),
		).toEqual([
			[61, [2, 1, 3]],
			[62, []],
			[null, [10, 8, 9]],
		]);
	});
});
