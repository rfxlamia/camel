// @vitest-environment jsdom
import {
	cleanup,
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TrackerTimeline } from "./TrackerTimeline";
import type { TrackerProject, WorkItem } from "./trackerTypes";

afterEach(cleanup);

const todo = {
	id: 1,
	kind: "status",
	name: "Todo",
	position: 1,
	colour: "#999",
	category: "backlog",
} as const;
const done = {
	id: 2,
	kind: "status",
	name: "Done",
	position: 2,
	colour: "#0a0",
	category: "completed",
} as const;

function item(patch: Partial<WorkItem> & { id: number }): WorkItem {
	return {
		key: `T-${patch.id}`,
		title: `Item ${patch.id}`,
		description: "",
		projectId: 1,
		phaseId: 10,
		startDate: null,
		endDate: null,
		status: todo,
		priority: null,
		labels: [],
		assignees: [],
		version: 1,
		createdAt: "",
		updatedAt: "",
		source: "tracker",
		...patch,
	} as WorkItem;
}

const project = {
	id: 1,
	phases: [
		{
			id: 10,
			projectId: 1,
			name: "Design",
			subtitle: "",
			startDate: null,
			endDate: null,
			position: 1,
			version: 1,
			createdAt: "",
			updatedAt: "",
		},
	],
} as unknown as TrackerProject;

function renderTimeline(items: WorkItem[], today = "2026-12-09") {
	render(
		<TrackerTimeline
			project={project}
			itemsByPhase={new Map([[10, items]])}
			windowStart="2026-12-07"
			days={14}
			today={today}
		/>,
	);
	return screen.getByRole("region", { name: "Design" });
}

describe("TrackerTimeline", () => {
	it("shows each item's bar with its dates and percent, and the phase rollup", () => {
		const design = renderTimeline([
			item({
				id: 1,
				title: "Wireframes",
				startDate: "2026-12-08",
				endDate: "2026-12-10",
				status: done,
				assignees: [{ id: 5, username: "budi", displayName: "Budi" }],
			}),
			item({
				id: 2,
				title: "Copy",
				source: "board",
				dueDate: "2026-12-09",
				checklist: { done: 1, total: 4 },
			}),
		]);
		expect(within(design).getByText("50%")).toBeTruthy();
		const bar = within(design).getByRole("img", { name: /T-1 Wireframes/ });
		expect(bar.getAttribute("aria-label")).toBe(
			"T-1 Wireframes: Dec 8 to Dec 10, 100% done",
		);
		expect(within(design).getByText("Budi")).toBeTruthy();
		expect(
			within(design).getByRole("img", {
				name: "T-2 Copy: Dec 9 to Dec 9, 25% done",
			}),
		).toBeTruthy();
		expect(within(design).getByText("Unassigned")).toBeTruthy();
	});

	it("names the window and says when a bar runs past it", () => {
		const design = renderTimeline([
			item({
				id: 1,
				title: "Long",
				startDate: "2026-12-01",
				endDate: "2026-12-09",
			}),
		]);
		expect(screen.getByText("Dec 7 to Dec 20")).toBeTruthy();
		expect(
			within(design).getByRole("img").getAttribute("aria-label"),
		).toContain("starts before this view");
	});

	it("outlines the scheduled span when an item has zero progress", () => {
		render(
			<TrackerTimeline
				project={project}
				itemsByPhase={
					new Map([
						[null, [item({ id: 1, phaseId: null, startDate: "2026-12-08" })]],
					])
				}
				windowStart="2026-12-07"
				days={14}
				today="2026-12-09"
			/>,
		);
		const bar = screen.getByRole("img", { name: /T-1 Item 1: .*0% done/ });
		expect(bar.classList.contains("outline-1")).toBe(true);
		expect(bar.classList.contains("outline-current")).toBe(true);
		expect(bar.classList.contains("text-neutral-700")).toBe(true);
		expect((bar.firstElementChild as HTMLElement).style.width).toBe("0%");
	});

	it("lists unscheduled items and items outside the window", () => {
		const design = renderTimeline([
			item({ id: 1, title: "Someday" }),
			item({ id: 2, title: "Later", startDate: "2027-02-01" }),
		]);
		const unscheduled = within(design).getByRole("list", {
			name: "Unscheduled",
		});
		expect(unscheduled.textContent).toContain("Someday");
		expect(within(design).getByText("Outside this view")).toBeTruthy();
		expect(within(design).queryByRole("img")).toBe(null);
	});

	it("draws the today line on each row only when today is in view", () => {
		const rows = [
			item({ id: 1, startDate: "2026-12-08" }),
			item({ id: 2, startDate: "2027-03-01" }),
		];
		renderTimeline(rows);
		expect(screen.getAllByTestId("timeline-today")).toHaveLength(2);
		expect(screen.getByText(/today is Dec 9/)).toBeTruthy();
		cleanup();
		renderTimeline(rows, "2026-12-25");
		expect(screen.queryAllByTestId("timeline-today")).toHaveLength(0);
		expect(screen.queryByText(/today is/)).toBe(null);
	});

	it("shows milestones in the window with a remove control", () => {
		const onRemove = vi.fn();
		const beta = {
			id: 1,
			projectId: 1,
			name: "Beta",
			date: "2026-12-10",
			createdAt: "",
		};
		render(
			<TrackerTimeline
				project={project}
				itemsByPhase={new Map([[10, []]])}
				windowStart="2026-12-07"
				days={14}
				today="2026-12-09"
				milestones={[beta, { ...beta, id: 2, name: "GA", date: "2027-01-20" }]}
				onRemoveMilestone={onRemove}
			/>,
		);
		const list = screen.getByRole("list", { name: "Milestones" });
		expect(list.textContent).toContain("Beta");
		expect(list.textContent).toContain("Dec 10");
		expect(list.textContent).not.toContain("GA");
		fireEvent.click(
			within(list).getByRole("button", { name: "Remove milestone Beta" }),
		);
		expect(onRemove).toHaveBeenCalledWith(beta);
	});

	it("shows no milestone row when none is in view", () => {
		renderTimeline([]);
		expect(screen.queryByRole("list", { name: "Milestones" })).toBe(null);
	});
});
