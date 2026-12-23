// @vitest-environment node
import { describe, expect, it } from "vitest";
import { placeConnectors } from "./trackerConnectors";
import { buildTimeline } from "./trackerTimelineModel";
import type { TrackerProject, WorkItem } from "./trackerTypes";

const item = (id: number, startDate: string | null, endDate = startDate) =>
	({
		id,
		key: `T-${id}`,
		title: `Item ${id}`,
		startDate,
		endDate,
		assignees: [],
		status: { category: "backlog" },
	}) as unknown as WorkItem;
const project = {
	phases: [1, 2, 3].map((id) => ({ id, name: `P${id}`, position: id })),
} as unknown as TrackerProject;

function place(
	byPhase: [number | null, WorkItem[]][],
	links: [number, number][],
) {
	const { groups } = buildTimeline(project, new Map(byPhase), "2026-12-07", 14);
	return placeConnectors(
		groups.map((g) => [...g.rows, ...g.unscheduled]),
		links.map(([predecessorId, successorId]) => ({
			predecessorId,
			successorId,
		})),
	);
}

describe("placeConnectors", () => {
	it("counts undated rows and empty phases above a row", () => {
		const [connector] = place(
			[
				[1, [item(1, "2026-12-08"), item(2, null)]],
				[3, [item(3, "2026-12-10")]],
			],
			[[1, 3]],
		);
		expect(connector.from).toMatchObject({ id: "T-1", row: 0, group: 0 });
		expect(connector.to).toMatchObject({
			id: "T-3",
			row: 2,
			group: 2,
			start: "2026-12-10",
			end: "2026-12-10",
		});
		expect(connector.visible).toBe(true);
	});

	it("keeps dated tasks outside the window, marked as not visible", () => {
		const [connector] = place(
			[[1, [item(1, "2026-12-08"), item(2, "2027-02-01")]]],
			[[1, 2]],
		);
		expect(connector.visible).toBe(false);
	});

	it("skips undated tasks and tasks that are not on the timeline", () => {
		expect(
			place(
				[[1, [item(1, "2026-12-08"), item(2, null)]]],
				[
					[1, 2],
					[1, 99],
				],
			),
		).toEqual([]);
	});
});
