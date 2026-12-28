import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TrackerTimeline } from "./TrackerTimeline";
import type {
	TrackerDependency,
	TrackerProject,
	WorkItem,
} from "./trackerTypes";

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

function phase(
	id: number,
	name: string,
	position: number,
	startDate: string | null = null,
	endDate: string | null = startDate,
) {
	return {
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
	};
}

const project = {
	id: 1,
	phases: [phase(10, "Design", 1)],
} as unknown as TrackerProject;

function renderTimeline(
	items: WorkItem[],
	today = "2026-12-09",
	props: Partial<Parameters<typeof TrackerTimeline>[0]> = {},
) {
	render(
		<TrackerTimeline
			project={project}
			itemsByPhase={new Map([[10, items]])}
			windowStart="2026-12-07"
			days={14}
			today={today}
			{...props}
		/>,
	);
	return phaseGroups("Design");
}

/** The sidebar and timeline halves of one phase, both named by its header. */
function phaseGroups(name: string) {
	const [sidebar, timeline] = screen.getAllByRole("group", { name });
	return { sidebar, timeline };
}

describe("TrackerTimeline on the Kibo gantt", () => {
	it("orders phases by position, then No phase, each with dot, caps name and count", () => {
		const twoPhases = {
			id: 1,
			phases: [phase(10, "Build", 2), phase(20, "Discover", 1)],
		} as unknown as TrackerProject;
		render(
			<TrackerTimeline
				project={twoPhases}
				itemsByPhase={
					new Map([
						[10, [item({ id: 1 }), item({ id: 2, startDate: "2026-12-08" })]],
						[null, [item({ id: 3, phaseId: null })]],
					])
				}
				windowStart="2026-12-07"
				days={14}
				today="2026-12-09"
			/>,
		);
		const headers = screen.getAllByTestId("gantt-phase-header");
		expect(headers.map((h) => h.dataset.phase)).toEqual([
			"Discover",
			"Build",
			"No phase",
		]);
		const build = headers[1];
		expect(within(build).getByTestId("gantt-phase-dot")).toBeTruthy();
		expect(
			within(build).getByText("Build").classList.contains("uppercase"),
		).toBe(true);
		expect(within(build).getByTestId("gantt-phase-count").textContent).toBe(
			"2",
		);
		expect(
			within(headers[0]).getByTestId("gantt-phase-count").textContent,
		).toBe("0");
	});

	it("places each bar by day column and keeps its label", () => {
		const { sidebar, timeline } = renderTimeline([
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
				startDate: "2026-12-08",
				dueDate: "2026-12-10",
				checklist: { done: 1, total: 4 },
			}),
		]);
		const bar = within(timeline).getByRole("img", { name: /T-1 Wireframes/ });
		expect(bar.getAttribute("aria-label")).toBe(
			"T-1 Wireframes: Dec 8 to Dec 10, 100% done",
		);
		const copy = within(timeline).getByRole("img", {
			name: "T-2 Copy: Dec 8 to Dec 10, 25% done",
		});
		expect(copy.style.left).toBe("calc(var(--gantt-column-width) * 1)");
		expect(copy.style.width).toBe("calc(var(--gantt-column-width) * 3)");
		expect(within(sidebar).getByText("Wireframes")).toBeTruthy();
		expect(within(sidebar).getByText("Budi")).toBeTruthy();
		expect(within(sidebar).getByText("Unassigned")).toBeTruthy();
		expect(within(sidebar).getByText("50%")).toBeTruthy();
	});

	it("gives every sidebar row exactly one timeline row", () => {
		const { sidebar, timeline } = renderTimeline([
			item({ id: 1, startDate: "2026-12-08" }),
			item({ id: 2, title: "Later", startDate: "2027-02-01" }),
			item({ id: 3, title: "Someday" }),
		]);
		expect(within(sidebar).getAllByRole("listitem")).toHaveLength(3);
		expect(timeline.querySelectorAll("[data-gantt-row]")).toHaveLength(3);
		expect(within(timeline).getByText("Outside this view")).toBeTruthy();
		expect(within(timeline).getByText("No dates")).toBeTruthy();
		expect(within(sidebar).getByText("Someday")).toBeTruthy();
	});

	it("keeps progress in the sidebar only when a task has no visible bar", () => {
		const boardItem = {
			source: "board",
			checklist: { done: 1, total: 4 },
		} as const;
		const { sidebar, timeline } = renderTimeline([
			item({ ...boardItem, id: 1, startDate: "2026-12-08" }),
			item({ ...boardItem, id: 2, startDate: "2027-02-01" }),
			item({ ...boardItem, id: 3 }),
		]);
		const [scheduled, later, unscheduled] =
			within(sidebar).getAllByRole("listitem");
		expect(scheduled.textContent).not.toContain("25%");
		for (const row of [later, unscheduled]) {
			expect(within(row).getByText(/25%/).getAttribute("aria-hidden")).toBe(
				null,
			);
		}
		expect(
			within(timeline).getByRole("img", { name: /25% done/ }),
		).toBeTruthy();
	});

	it("uses the Epic palette even at zero progress", () => {
		renderTimeline([item({ id: 1, epicId: 1, startDate: "2026-12-08" })]);
		const bar = screen.getByRole("img", { name: /T-1 Item 1: .*0% done/ });
		expect(bar.classList.contains("tracker-roadmap-bar")).toBe(true);
		expect(bar.className).toContain("--color-cat-sky-500");
	});

	it("says when a bar runs past the visible window", () => {
		const { timeline } = renderTimeline([
			item({
				id: 1,
				title: "Long",
				startDate: "2026-12-01",
				endDate: "2026-12-09",
			}),
		]);
		const bar = within(timeline).getByRole("img");
		expect(bar.getAttribute("aria-label")).toContain("starts before this view");
		expect(bar.style.left).toBe("calc(var(--gantt-column-width) * 0)");
	});

	it("draws one today line only when today is in view", () => {
		const rows = [
			item({ id: 1, startDate: "2026-12-08" }),
			item({ id: 2, startDate: "2027-03-01" }),
		];
		renderTimeline(rows);
		const lines = screen.getAllByTestId("timeline-today");
		expect(lines).toHaveLength(1);
		expect(lines[0].style.left).toBe("calc(var(--gantt-column-width) * 2.5)");
		cleanup();
		renderTimeline(rows, "2026-12-25");
		expect(screen.queryAllByTestId("timeline-today")).toHaveLength(0);
	});

	it("marks a one-day phase in the window, even without tasks", () => {
		const marked = {
			id: 1,
			phases: [
				phase(10, "Design", 1),
				phase(20, "Freeze", 2, "2026-12-10"),
				phase(30, "Later", 3, "2027-01-20"),
				phase(40, "Build", 4, "2026-12-08", "2026-12-12"),
			],
		} as unknown as TrackerProject;
		render(
			<TrackerTimeline
				project={marked}
				itemsByPhase={
					new Map([[10, [item({ id: 1, startDate: "2026-12-08" })]]])
				}
				windowStart="2026-12-07"
				days={14}
				today="2026-12-09"
			/>,
		);
		const list = screen.getByRole("list", { name: "Phases" });
		expect(list.textContent).toContain("Freeze");
		expect(list.textContent).toContain("Dec 10");
		expect(list.textContent).not.toContain("Later");
		expect(list.textContent).not.toContain("Build");
		// The task-less phase still has its group in the sidebar.
		expect(screen.getAllByRole("group", { name: "Freeze" })).toHaveLength(2);
	});

	it("shows no phase marker list when no one-day phase is in view", () => {
		renderTimeline([]);
		expect(screen.queryByRole("list", { name: "Phases" })).toBe(null);
	});
});

describe("timeline bar content (AC3)", () => {
	it.each([14, 28])("shows a date only when it fits at %i days", (days) => {
		const resize: Array<() => void> = [];
		vi.stubGlobal(
			"ResizeObserver",
			class {
				constructor(private callback: ResizeObserverCallback) {}
				observe(target: HTMLElement) {
					if (target.dataset.testid === "gantt-bar-range") {
						resize.push(() =>
							this.callback([], this as unknown as ResizeObserver),
						);
					}
				}
				disconnect() {}
			},
		);
		let available = 27.75;
		const layout = vi
			.spyOn(HTMLElement.prototype, "getBoundingClientRect")
			.mockImplementation(function (this: HTMLElement) {
				const width =
					this.dataset.testid === "gantt-bar-range" ? 28 : available;
				return new DOMRect(0, 0, width, 12);
			});
		try {
			renderTimeline([item({ id: 1, endDate: "2026-12-10" })], undefined, {
				days,
			});
			const date = screen.getByTestId("gantt-bar-range");
			expect(getComputedStyle(date).visibility).toBe("hidden");
			expect(
				screen.getByRole("img", { name: /Dec 10 to Dec 10, 0% done/ }),
			).toBeTruthy();

			available = 28;
			act(() => {
				for (const update of resize) update();
			});
			expect(getComputedStyle(date).visibility).toBe("visible");
			expect(date.textContent).toBe("Dec 10");
		} finally {
			layout.mockRestore();
			vi.unstubAllGlobals();
		}
	});

	it("shows the item's real dates, percent and a done check", () => {
		const { timeline } = renderTimeline([
			item({
				id: 1,
				title: "Wireframes",
				startDate: "2026-12-03",
				endDate: "2026-12-10",
				status: done,
				assignees: [
					{ id: 5, username: "budi", displayName: "Budi Santoso" },
					{ id: 6, username: "ani", displayName: "Ani" },
				],
			}),
		]);
		const bar = within(timeline).getByRole("img", { name: /Wireframes/ });
		expect(within(bar).getByTestId("gantt-bar-range").textContent).toBe(
			"Dec 3 – Dec 10",
		);
		expect(within(bar).queryByTestId("gantt-bar-avatar")).toBeNull();
		expect(within(bar).getByTestId("gantt-bar-percent").textContent).toBe(
			"100%",
		);
		expect(within(bar).getByTestId("gantt-bar-done")).toBeTruthy();
	});

	it("keeps the assignee in the sidebar only for a one-day task", () => {
		const { timeline } = renderTimeline([
			item({
				id: 1,
				startDate: "2026-12-10",
				endDate: "2026-12-10",
				assignees: [{ id: 5, username: "budi", displayName: "Budi" }],
			}),
		]);
		const bar = within(timeline).getByRole("img");
		expect(within(bar).queryByTestId("gantt-bar-avatar")).toBeNull();
		expect(screen.getByText("BU")).toBeTruthy();
		expect(within(bar).queryByTestId("gantt-bar-percent")).toBeNull();
	});

	it("leaves out the avatar and check for an unassigned item in progress", () => {
		const { timeline } = renderTimeline([
			item({
				id: 2,
				source: "board",
				dueDate: "2026-12-10",
				checklist: { done: 1, total: 4 },
			}),
		]);
		const bar = within(timeline).getByRole("img");
		expect(within(bar).getByTestId("gantt-bar-range").textContent).toBe(
			"Dec 10",
		);
		expect(within(bar).getByTestId("gantt-bar-percent").textContent).toBe(
			"25%",
		);
		expect(within(bar).queryByTestId("gantt-bar-avatar")).toBe(null);
		expect(within(bar).queryByTestId("gantt-bar-done")).toBe(null);
	});
});

describe("timeline header and grid (AC4)", () => {
	it("labels each week above its days", () => {
		renderTimeline([]);
		expect(
			screen.getAllByTestId("gantt-week").map((w) => w.textContent),
		).toEqual(["Dec 7 – Dec 13", "Dec 14 – Dec 20"]);
	});

	it("marks weekend days in the header and shades their columns", () => {
		renderTimeline([]);
		const weekendDays = screen
			.getAllByTestId("gantt-day")
			.filter((d) => d.dataset.weekend !== undefined);
		const weekendColumns = screen
			.getAllByTestId("gantt-column")
			.filter((c) => c.dataset.weekend !== undefined);
		expect(weekendDays.map((d) => d.textContent)).toEqual([
			"S12",
			"S13",
			"S19",
			"S20",
		]);
		expect(weekendColumns).toHaveLength(4);
		expect(screen.getAllByTestId("gantt-column")).toHaveLength(14);
	});

	it("labels the current date in the header where the today line starts", () => {
		renderTimeline([]);
		const today = screen.getAllByTestId("gantt-day")[2];
		expect(today.classList.contains("bg-ink")).toBe(true);
		expect(today.classList.contains("text-white")).toBe(true);
		expect(within(today).getByText("Today")).toBeTruthy();
		expect(within(today).getByText("9").classList.contains("bg-ink")).toBe(
			false,
		);
		expect(screen.getByTestId("timeline-today").style.top).toBe(
			"var(--gantt-header-height)",
		);
	});
});

describe("timeline risk flags (#408)", () => {
	const dated = {
		id: 1,
		phases: [phase(10, "Design", 1, "2026-12-08", "2026-12-12")],
	} as unknown as TrackerProject;
	function renderDated(items: WorkItem[], links = [] as TrackerDependency[]) {
		render(
			<TrackerTimeline
				project={dated}
				itemsByPhase={new Map([[10, items]])}
				windowStart="2026-12-07"
				days={14}
				today="2026-12-09"
				links={links}
			/>,
		);
		return phaseGroups("Design");
	}

	it("flags a task outside its phase dates", () => {
		const { sidebar } = renderDated([
			item({ id: 1, startDate: "2026-12-10", endDate: "2026-12-16" }),
		]);
		expect(sidebar.textContent).toContain("Ends after the phase (Dec 12)");
	});

	it("flags a task held up by an unfinished predecessor, and not once it is done", () => {
		const links = [{ predecessorId: 1, successorId: 2 }];
		const items = (predecessor: Partial<WorkItem>) => [
			item({
				id: 1,
				startDate: "2026-12-08",
				endDate: "2026-12-08",
				...predecessor,
			}),
			item({ id: 2, startDate: "2026-12-10", endDate: "2026-12-11" }),
		];
		const open = renderDated(items({}), links);
		expect(open.sidebar.textContent).toContain("Waiting for T-1 Item 1");
		cleanup();
		const closed = renderDated(items({ status: done }), links);
		expect(closed.sidebar.textContent).not.toContain("Waiting for");
	});

	it("flags a phase with incomplete dates and not a complete one", () => {
		const { sidebar } = renderDated([]);
		expect(sidebar.textContent).not.toContain("Dates incomplete");
		cleanup();
		render(
			<TrackerTimeline
				project={project}
				itemsByPhase={new Map([[10, []]])}
				windowStart="2026-12-07"
				days={14}
				today="2026-12-09"
			/>,
		);
		expect(phaseGroups("Design").sidebar.textContent).toContain(
			"Dates incomplete",
		);
	});

	it("does not flag closed work", () => {
		const { sidebar } = renderDated([
			item({
				id: 1,
				status: done,
				startDate: "2026-12-10",
				endDate: "2026-12-16",
			}),
		]);
		expect(sidebar.textContent).not.toContain("after the phase");
	});
});

describe("timeline schedule chips (#408)", () => {
	function renderPhase(
		patch: Record<string, unknown>,
		items: WorkItem[],
		today = "2026-12-09",
	) {
		const p = {
			id: 1,
			phases: [{ ...phase(10, "Design", 1), ...patch }],
		} as unknown as TrackerProject;
		render(
			<TrackerTimeline
				project={p}
				itemsByPhase={new Map([[10, items]])}
				windowStart="2026-12-07"
				days={14}
				today={today}
			/>,
		);
		return phaseGroups("Design").sidebar;
	}

	it("says a phase is overdue after its end date, even with all tasks done", () => {
		const sidebar = renderPhase(
			{ startDate: "2026-12-01", endDate: "2026-12-05" },
			[
				item({
					id: 1,
					status: done,
					startDate: "2026-12-02",
					endDate: "2026-12-04",
				}),
			],
		);
		expect(within(sidebar).getByTestId("phase-overdue").textContent).toBe(
			"Overdue",
		);
	});

	it("does not say overdue for a completed phase or one that ends today", () => {
		const completed = renderPhase(
			{
				startDate: "2026-12-01",
				endDate: "2026-12-05",
				completedOn: "2026-12-06",
			},
			[],
		);
		expect(within(completed).queryByTestId("phase-overdue")).toBeNull();
		cleanup();
		const today = renderPhase(
			{ startDate: "2026-12-01", endDate: "2026-12-09" },
			[],
		);
		expect(within(today).queryByTestId("phase-overdue")).toBeNull();
	});

	it("shows a forecast end later than planned, and nothing when it equals the plan", () => {
		const late = renderPhase(
			{ startDate: "2026-12-01", endDate: "2026-12-10" },
			[item({ id: 1, startDate: "2026-12-08", endDate: "2026-12-15" })],
		);
		expect(within(late).getByTestId("phase-forecast").textContent).toBe(
			"Forecast end Dec 15 (later than planned)",
		);
		cleanup();
		const same = renderPhase(
			{ startDate: "2026-12-01", endDate: "2026-12-10" },
			[item({ id: 1, startDate: "2026-12-08", endDate: "2026-12-10" })],
		);
		expect(within(same).queryByTestId("phase-forecast")).toBeNull();
	});

	it("shows the Tasks' span as provisional when the phase has no planned dates", () => {
		const sidebar = renderPhase({}, [
			item({ id: 1, startDate: "2026-12-08", endDate: "2026-12-12" }),
		]);
		expect(
			within(sidebar).getByTestId("phase-provisional").textContent,
		).toContain("Provisional Dec 8");
		expect(within(sidebar).getByTestId("phase-dates-incomplete")).toBeTruthy();
	});
});

describe("timeline phase chips on screen (#408)", () => {
	it("shows the schedule chips in the timeline band, not only to screen readers", () => {
		const p = {
			id: 1,
			phases: [{ ...phase(10, "Design", 1), startDate: null, endDate: null }],
		} as unknown as TrackerProject;
		render(
			<TrackerTimeline
				project={p}
				itemsByPhase={
					new Map([
						[
							10,
							[item({ id: 1, startDate: "2026-12-08", endDate: "2026-12-12" })],
						],
					])
				}
				windowStart="2026-12-07"
				days={14}
				today="2026-12-09"
			/>,
		);
		const { sidebar, timeline } = phaseGroups("Design");
		const band = within(timeline).getByTestId("gantt-phase-separator");
		expect(
			within(band).getByTestId("phase-band-dates-incomplete").textContent,
		).toBe("Dates incomplete");
		expect(within(band).getByTestId("phase-band-provisional")).toBeTruthy();
		expect(band.closest(".sr-only")).toBeNull();
		expect(band.getAttribute("aria-hidden")).toBe("true");
		// No progress chip in the band; screen readers keep the sidebar copy.
		expect(band.textContent).not.toContain("%");
		expect(
			within(sidebar).getByTestId("phase-dates-incomplete").closest(".sr-only"),
		).toBeTruthy();
	});

	it("shows overdue and a later forecast in the band", () => {
		const p = {
			id: 1,
			phases: [
				{
					...phase(10, "Design", 1),
					startDate: "2026-12-01",
					endDate: "2026-12-05",
				},
			],
		} as unknown as TrackerProject;
		render(
			<TrackerTimeline
				project={p}
				itemsByPhase={
					new Map([
						[
							10,
							[item({ id: 1, startDate: "2026-12-04", endDate: "2026-12-12" })],
						],
					])
				}
				windowStart="2026-12-07"
				days={14}
				today="2026-12-09"
			/>,
		);
		const band = within(phaseGroups("Design").timeline).getByTestId(
			"gantt-phase-separator",
		);
		expect(within(band).getByTestId("phase-band-overdue").textContent).toBe(
			"Overdue",
		);
		expect(within(band).getByTestId("phase-band-forecast").textContent).toBe(
			"Forecast end Dec 12 (later than planned)",
		);
	});
});

describe("timeline phase progress (#408)", () => {
	it("counts a Task once and leaves its Subtasks out", () => {
		const parent = { id: 1, key: "T-1", title: "Item 1" };
		renderTimeline([
			item({ id: 1, status: done }),
			item({ id: 2, parent }),
			item({ id: 3, parent }),
			item({ id: 4 }),
		]);
		const { sidebar } = phaseGroups("Design");
		expect(within(sidebar).getByText("50%")).toBeTruthy();
	});
});

describe("timeline phase markers (#408)", () => {
	function renderMarked(dates: string[]) {
		const marked = {
			id: 1,
			phases: [
				phase(10, "Design", 1),
				...dates.map((date, i) => phase(20 + i, `Phase ${i}`, 2 + i, date)),
			],
		} as unknown as TrackerProject;
		render(
			<TrackerTimeline
				project={marked}
				itemsByPhase={
					new Map([[10, [item({ id: 1, startDate: "2026-12-08" })]]])
				}
				windowStart="2026-12-07"
				days={14}
				today="2026-12-18"
			/>,
		);
		return screen.getByRole("list", { name: "Phases" });
	}

	it("draws a one-day phase as a diamond with its name and a dashed line", () => {
		const list = renderMarked(["2026-12-10"]);
		const diamond = within(list).getByTestId("gantt-milestone-diamond");
		expect(diamond.classList.contains("rotate-45")).toBe(true);
		expect(diamond.parentElement?.textContent).toContain("Phase 0");
		const line = within(list).getByTestId("gantt-milestone-line");
		expect(line.classList.contains("border-dashed")).toBe(true);
		expect(within(list).queryByRole("button")).toBe(null);
	});

	it("stacks overlapping marker labels in their own lane", () => {
		const list = renderMarked([
			"2026-12-17",
			"2026-12-18",
			"2026-12-18",
			"2026-12-20",
		]);
		expect(screen.getByText("Phases")).toBeTruthy();
		const markers = within(list).getAllByRole("listitem");
		expect(new Set(markers.map((marker) => marker.style.top)).size).toBe(4);
	});
});

describe("opening and dragging timeline items (AC6, AC8)", () => {
	const wireframes = item({
		id: 1,
		title: "Wireframes",
		startDate: "2026-12-08",
		endDate: "2026-12-10",
	});

	function renderInteractive(items = [wireframes]) {
		const onOpenItem = vi.fn();
		const onReschedule = vi.fn();
		const groups = renderTimeline(items, "2026-12-09", {
			onOpenItem,
			onReschedule,
		});
		return { ...groups, onOpenItem, onReschedule };
	}

	function drag(el: Element, dx: number) {
		fireEvent.mouseDown(el, { button: 0, clientX: 100, clientY: 10 });
		fireEvent.mouseMove(document, { clientX: 100 + dx / 2, clientY: 10 });
		fireEvent.mouseMove(document, { clientX: 100 + dx, clientY: 10 });
		fireEvent.mouseUp(document, { clientX: 100 + dx, clientY: 10 });
	}

	it("opens the item from its bar and from its title", () => {
		const { sidebar, timeline, onOpenItem } = renderInteractive();
		fireEvent.click(
			within(timeline).getByRole("button", { name: /T-1 Wireframes: Dec 8/ }),
		);
		fireEvent.click(
			within(sidebar).getByRole("button", { name: "Wireframes" }),
		);
		expect(onOpenItem).toHaveBeenCalledTimes(2);
		expect(onOpenItem).toHaveBeenCalledWith(wireframes);
	});

	it("opens a bar without exposing resize handles when scheduling is unavailable", () => {
		const onOpenItem = vi.fn();
		const { timeline } = renderTimeline([wireframes], undefined, {
			onOpenItem,
		});
		expect(within(timeline).queryByTestId("gantt-bar-start-handle")).toBe(null);
		expect(within(timeline).queryByTestId("gantt-bar-end-handle")).toBe(null);
		fireEvent.click(
			within(timeline).getByRole("button", { name: /Wireframes/ }),
		);
		expect(onOpenItem).toHaveBeenCalledWith(wireframes);
	});

	it("moves the whole bar by the dragged number of days", () => {
		const { timeline, onReschedule, onOpenItem } = renderInteractive();
		const bar = within(timeline).getByRole("button", { name: /Wireframes/ });
		drag(bar, 96);
		expect(onReschedule).toHaveBeenCalledWith(wireframes, "move", 2);
		fireEvent.click(bar);
		expect(onOpenItem).not.toHaveBeenCalled();
	});

	it("changes one edge from its handle", () => {
		const { timeline, onReschedule } = renderInteractive();
		const end = within(timeline).getByTestId("gantt-bar-end-handle");
		expect(end.classList.contains("cursor-col-resize")).toBe(true);
		expect(end.querySelector("span")).toBe(null);
		drag(end, 48);
		expect(onReschedule).toHaveBeenCalledWith(wireframes, "end", 1);
		drag(within(timeline).getByTestId("gantt-bar-start-handle"), -48);
		expect(onReschedule).toHaveBeenLastCalledWith(wireframes, "start", -1);
	});

	it("ignores a drag shorter than half a day", () => {
		const { timeline, onReschedule } = renderInteractive();
		drag(within(timeline).getByRole("button", { name: /Wireframes/ }), 12);
		expect(onReschedule).not.toHaveBeenCalled();
	});

	it("has no handle on a side cut off by the window", () => {
		const { timeline } = renderInteractive([
			item({ id: 2, startDate: "2026-12-01", endDate: "2026-12-09" }),
		]);
		expect(within(timeline).queryByTestId("gantt-bar-start-handle")).toBe(null);
		expect(within(timeline).getByTestId("gantt-bar-end-handle")).toBeTruthy();
	});
});

describe("task links on the timeline (#406)", () => {
	const design = item({
		id: 1,
		title: "Design",
		startDate: "2026-12-08",
		endDate: "2026-12-09",
	});
	const build = item({
		id: 2,
		title: "Build",
		startDate: "2026-12-10",
		endDate: "2026-12-11",
	});
	const later = item({ id: 3, title: "Later", startDate: "2027-02-01" });
	const link = (predecessorId: number, successorId: number) => ({
		predecessorId,
		successorId,
	});
	const connectors = () => screen.queryAllByTestId("gantt-connector");

	it("draws and names each link whose two bars are in view", () => {
		renderTimeline([design, build, later], undefined, {
			links: [link(1, 2), link(2, 3)],
		});
		expect(connectors()).toHaveLength(1);
		const list = screen.getByRole("list", { name: "Task links" });
		expect(
			within(list)
				.getAllByRole("listitem")
				.map((li) => li.textContent),
		).toEqual(["T-1 Design finishes before T-2 Build starts"]);
	});

	it("highlights both halves of the row and only its direct links", () => {
		renderTimeline(
			[design, build, item({ ...later, startDate: "2026-12-13" })],
			undefined,
			{ links: [link(1, 2), link(2, 3)], onOpenItem: vi.fn() },
		);
		const title = screen.getByText("Design", { selector: "button span" });
		const bar = screen.getByRole("button", { name: /T-1 Design: / });
		const highlight = () => document.querySelectorAll("[data-row-highlight]");
		fireEvent.pointerEnter(title);
		expect(highlight()).toHaveLength(2);
		expect(bar.closest("[data-row-highlight]")).toBeTruthy();
		expect(connectors().map((c) => c.hasAttribute("data-highlight"))).toEqual([
			true,
			false,
		]);
		expect(
			connectors().map((c) =>
				c.querySelector("path")?.getAttribute("stroke-width"),
			),
		).toEqual(["1.75", "1"]);
		expect(connectors()[0].classList.contains("text-primary-600")).toBe(true);
		fireEvent.pointerLeave(title);
		expect(highlight()).toHaveLength(0);
		fireEvent.focus(bar);
		expect(highlight()).toHaveLength(2);
		fireEvent.blur(bar);
		expect(highlight()).toHaveLength(0);
	});

	it("draws nothing without a visible link", () => {
		renderTimeline([design, later], undefined, { links: [link(1, 3)] });
		expect(connectors()).toHaveLength(0);
		expect(screen.queryByRole("list", { name: "Task links" })).toBeNull();
	});

	it("follows the row heights set in CSS", () => {
		renderTimeline([design, build], undefined, { links: [link(1, 2)] });
		const { style } = connectors()[0];
		expect(style.top).toContain("var(--gantt-row-height) * 0.5");
		expect(style.top).toContain("var(--gantt-phase-height) * 1");
		expect(style.height).toContain("var(--gantt-row-height) * 1");
	});

	it("stays out of the way of the bars", async () => {
		// dnd-kit swallows clicks for 50 ms after a drag in an earlier test.
		await new Promise((resolve) => setTimeout(resolve, 60));
		const onOpenItem = vi.fn();
		renderTimeline([design, build], undefined, {
			links: [link(1, 2)],
			onOpenItem,
			onReschedule: vi.fn(),
		});
		const layer = connectors()[0].parentElement as HTMLElement;
		expect(layer.getAttribute("aria-hidden")).toBe("true");
		expect(layer.classList.contains("pointer-events-none")).toBe(true);
		expect(layer.classList.contains("overflow-hidden")).toBe(true);
		fireEvent.click(screen.getByRole("button", { name: /T-2 Build: / }));
		expect(onOpenItem).toHaveBeenCalledWith(build);
	});

	it("follows a bar while it is dragged", async () => {
		renderTimeline([design, build], undefined, {
			links: [link(1, 2)],
			onOpenItem: vi.fn(),
			onReschedule: vi.fn(),
		});
		const path = () => connectors()[0].querySelector("path")?.getAttribute("d");
		const idle = path();
		const bar = screen.getByRole("button", { name: /T-2 Build: / });
		await act(async () => {
			fireEvent.mouseDown(bar, { button: 0, clientX: 100, clientY: 10 });
		});
		await act(async () => {
			fireEvent.mouseMove(document, { clientX: 110, clientY: 10 });
		});
		await act(async () => {
			fireEvent.mouseMove(document, { clientX: 196, clientY: 10 });
		});
		expect(path()).not.toBe(idle);
		await act(async () => {
			fireEvent.mouseUp(document);
		});
		expect(path()).toBe(idle);
	});
});

describe("schedule conflicts on the timeline (#406)", () => {
	const design = item({
		id: 1,
		title: "Design",
		startDate: "2026-12-08",
		endDate: "2026-12-10",
	});
	const spec = item({ id: 3, title: "Spec", startDate: "2027-02-01" });
	const build = (startDate: string, endDate = startDate) =>
		item({ id: 2, title: "Build", startDate, endDate });
	const links = [
		{ predecessorId: 1, successorId: 2 },
		{ predecessorId: 3, successorId: 2 },
	];
	const view = (
		items: WorkItem[],
		props: Partial<Parameters<typeof TrackerTimeline>[0]> = {},
	) => (
		<TrackerTimeline
			project={project}
			itemsByPhase={new Map([[10, items]])}
			windowStart="2026-12-07"
			days={14}
			today="2026-12-09"
			links={links.slice(0, 1)}
			onOpenItem={vi.fn()}
			{...props}
		/>
	);
	const one = "Starts on or before the day T-1 Design ends";
	const title = (name: RegExp) =>
		within(phaseGroups("Design").sidebar).getByRole("button", { name });
	const curve = () =>
		screen.getByTestId("gantt-connector").querySelector("path");

	it("marks the connector, the successor's row and its bar in words", () => {
		render(view([design, build("2026-12-10")]));
		const connector = screen.getByTestId("gantt-connector");
		fireEvent.pointerEnter(title(/^Build/));
		expect(curve()?.getAttribute("stroke-width")).toBe("1.75");
		expect(connector.classList.contains("text-error-500")).toBe(true);
		expect(curve()?.getAttribute("stroke-dasharray")).toBeTruthy();
		expect(screen.getByRole("list", { name: "Task links" }).textContent).toBe(
			"Dates conflict: T-2 Build starts on or before the day T-1 Design ends",
		);
		expect(title(/^Build/).textContent).toContain(one);
		expect(
			title(/^Build/).querySelector("svg.lucide-triangle-alert"),
		).toBeTruthy();
		expect(title(/^Design/).textContent).not.toContain("Starts on");
		screen.getByRole("button", {
			name: `T-2 Build: Dec 10 to Dec 10, 0% done, dates conflict: starts on or before the day T-1 Design ends`,
		});
	});

	it("still warns, and reports the whole phase, while a filter hides the predecessor (#475)", () => {
		const finished = item({ id: 9, title: "Finished", status: done });
		const late = build("2026-12-10");
		const { rerender } = render(
			view([late], {
				allItemsByPhase: new Map([[10, [design, finished, late]]]),
			}),
		);
		expect(title(/^Build/).textContent).toContain(one);
		expect(screen.queryByTestId("gantt-connector")).toBeNull();
		expect(phaseGroups("Design").sidebar.textContent).toContain("33%");
		rerender(view([late]));
		expect(title(/^Build/).textContent).not.toContain(one);
		expect(phaseGroups("Design").sidebar.textContent).toContain("0%");
	});

	it("comes and goes with the dates and the link", () => {
		const { rerender } = render(view([design, build("2026-12-11")]));
		expect(title(/^Build/).textContent).not.toContain(one);
		expect(curve()?.getAttribute("stroke-dasharray")).toBeNull();
		rerender(view([design, build("2026-12-09")]));
		expect(title(/^Build/).textContent).toContain(one);
		rerender(view([design, build("2026-12-09")], { links: [] }));
		expect(title(/^Build/).textContent).not.toContain(one);
	});

	it("names every predecessor, also one outside the window", () => {
		render(view([design, build("2026-12-09"), spec], { links }));
		expect(title(/^Build/).textContent).toContain(
			"Starts on or before the day T-1 Design and T-3 Spec end",
		);
	});

	it("marks a successor that has no bar here in its row", () => {
		render(view([design, build("2026-11-01")]));
		expect(screen.queryByTestId("gantt-connector")).toBeNull();
		expect(title(/^Build/).textContent).toContain(one);
	});

	it("reschedules only the dragged task", async () => {
		const onReschedule = vi.fn();
		render(view([design, build("2026-12-11")], { onReschedule }));
		const bar = screen.getByRole("button", { name: /T-1 Design: / });
		await act(async () => {
			fireEvent.mouseDown(bar, { button: 0, clientX: 100, clientY: 10 });
		});
		await act(async () => {
			fireEvent.mouseMove(document, { clientX: 110, clientY: 10 });
		});
		await act(async () => {
			fireEvent.mouseMove(document, { clientX: 148, clientY: 10 });
		});
		await act(async () => {
			fireEvent.mouseUp(document);
		});
		expect(onReschedule.mock.calls).toEqual([[design, "move", 1]]);
	});
});

describe("schedule an undated row", () => {
	function setup() {
		const onSchedule = vi.fn();
		const task = item({ id: 7 });
		const { timeline } = renderTimeline(
			[task, item({ id: 8, startDate: "2027-01-12" })],
			undefined,
			{ onSchedule },
		);
		const row = within(timeline).getByRole("button", { name: /Schedule T-7/ });
		expect(
			within(timeline).queryByRole("button", { name: /Schedule T-8/ }),
		).toBeNull();
		const point = (col: number) => ({
			pointerId: 1,
			button: 0,
			clientX: col * 48 + 12,
		});
		const tap = (col: number) => {
			fireEvent.pointerDown(row, point(col));
			fireEvent.pointerUp(row, point(col));
			fireEvent.click(row, { detail: 1 });
		};
		return { row, point, tap, onSchedule, task };
	}
	it("previews a reverse drag and saves an inclusive range once", () => {
		const { row, point, onSchedule, task } = setup();
		fireEvent.pointerDown(row, point(4));
		fireEvent.pointerMove(row, point(1));
		expect(row.textContent).toContain("4 days");
		const bar = within(row)
			.getByTestId("gantt-bar-range")
			.closest<HTMLElement>(".tracker-roadmap-bar");
		expect(bar?.style.width).toContain("* 4");
		expect(bar?.style.left).toContain("* 1");
		expect(within(row).queryByTestId("gantt-bar-percent")).toBeNull();
		fireEvent.pointerUp(row, point(1));
		fireEvent.click(row, { detail: 1 });
		expect(onSchedule).toHaveBeenCalledTimes(1);
		expect(onSchedule).toHaveBeenCalledWith(task, {
			start: "2026-12-08",
			end: "2026-12-11",
		});
	});
	it("leaves swipes to scrolling and accepts separate touch taps", () => {
		const { row, onSchedule, task, point } = setup();
		function touch(from: number, to: number) {
			const pos = (col: number) => ({ ...point(col), pointerType: "touch" });
			fireEvent.pointerDown(row, pos(from));
			fireEvent.pointerMove(row, pos(to));
			fireEvent.pointerUp(row, pos(to));
		}
		touch(4, 1);
		touch(1, 1);
		expect(onSchedule).not.toHaveBeenCalled();
		touch(3, 3);
		expect(onSchedule).toHaveBeenCalledWith(task, {
			start: "2026-12-08",
			end: "2026-12-10",
		});
	});
	it("accepts two taps including a one-day range", () => {
		const { row, tap, onSchedule, task } = setup();
		tap(2);
		expect(
			row.querySelector<HTMLElement>(".tracker-roadmap-bar")?.style.width,
		).toContain("* 1");
		expect(onSchedule).not.toHaveBeenCalled();
		tap(2);
		expect(onSchedule).toHaveBeenCalledWith(task, {
			start: "2026-12-09",
			end: "2026-12-09",
		});
	});
	it("cancels a pending range and supports keyboard selection", () => {
		const { row, tap, onSchedule, task, point } = setup();
		tap(4);
		fireEvent.keyDown(row, { key: "Escape" });
		tap(1);
		fireEvent.pointerCancel(row, point(1));
		expect(onSchedule).not.toHaveBeenCalled();
		for (const key of ["Home", "Enter", "ArrowRight", "Enter"])
			fireEvent.keyDown(row, { key });
		expect(onSchedule).toHaveBeenCalledWith(task, {
			start: "2026-12-07",
			end: "2026-12-08",
		});
	});
});

it("keeps ungrouped task rows aligned without empty phase lanes", () => {
	render(
		<TrackerTimeline
			project={{ ...project, phases: [] }}
			itemsByPhase={
				new Map([
					[
						null,
						[item({ id: 1, phaseId: null, startDate: null, endDate: null })],
					],
				])
			}
			windowStart="2026-12-07"
			days={14}
			today="2026-12-09"
			onSchedule={vi.fn()}
		/>,
	);
	expect(screen.queryByText("No phase")).toBeNull();
	expect(screen.queryByText("Phases")).toBeNull();
	expect(screen.queryByTestId("gantt-phase-separator")).toBeNull();
	expect(screen.queryByText("0%")).toBeNull();
	expect(screen.getByText("Set dates").className).toContain(
		"group-hover:opacity-100",
	);
	expect(screen.getByTestId("timeline-today").className).toContain("w-px");
	const picker = screen.getByRole("button", { name: /^Schedule T-1/ });
	fireEvent.focus(picker);
	expect(within(picker).getByRole("status").textContent).toContain("Set dates");
});
it("resizes the task sidebar without resetting horizontal scroll", () => {
	vi.stubGlobal(
		"ResizeObserver",
		class {
			constructor(private callback: ResizeObserverCallback) {}
			observe() {
				this.callback(
					[{ contentRect: { width: 480 } } as ResizeObserverEntry],
					this as unknown as ResizeObserver,
				);
			}
			disconnect() {}
		},
	);
	try {
		renderTimeline([item({ id: 1 })], undefined, { focusDate: "2026-12-09" });
		const handle = screen.getByRole("slider", { name: "Task column width" });
		const grid = handle.closest<HTMLElement>(".gantt")!;
		grid.scrollLeft = 125;
		fireEvent.keyDown(handle, { key: "ArrowRight" });
		expect(grid.style.getPropertyValue("--gantt-sidebar-width")).toBe("176px");
		expect(grid.scrollLeft).toBe(125);
	} finally {
		vi.unstubAllGlobals();
	}
});
