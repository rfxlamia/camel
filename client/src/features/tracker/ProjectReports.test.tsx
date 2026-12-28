import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api } from "../../api";
import {
	backlogStatus,
	makeProject,
	makeSprint,
	makeWorkItem,
} from "../../shared/trackerFixtures.test-support";
import { workloadApi } from "../workload";
import { ProjectReports } from "./ProjectReports";
import { taskBurndown, timeBurndown } from "./sprintBurndown.test-support";
import { trends } from "./sprintTrends.test-support";

vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({ activeWorkspaceId: 7 }),
}));
vi.mock("../../api", () => ({
	api: {
		listTrackerBaselines: vi.fn(),
		getTrackerBaseline: vi.fn(),
		getSprintHistory: vi.fn(),
		getSprintTrends: vi.fn(),
		getSprintProgress: vi.fn(),
		getSprintBurndown: vi.fn(),
		getMetrics: vi.fn(),
		getMetricsHistory: vi.fn(),
	},
}));
vi.mock("../workload", () => ({
	workloadApi: { get: vi.fn(), listMemberItems: vi.fn() },
}));
const item = makeWorkItem({ id: 4, status: backlogStatus, projectId: 1 });
const view = (
	id = 1,
	sprintsEnabled = false,
	sprints: ReturnType<typeof makeSprint>[] = [],
	items = [item],
) => (
	<MemoryRouter>
		<ProjectReports
			sprints={{ sprints, failed: false, loaded: true, reload: vi.fn() }}
			data={{
				itemsByPhase: new Map(),
				loadData: vi.fn(),
				project: makeProject({ id, sprintsEnabled }),
				projectItems: id === 1 ? items : [],
			}}
		/>
	</MemoryRouter>
);
beforeEach(() => {
	vi.mocked(api.listTrackerBaselines).mockResolvedValue({ baselines: [] });
	vi.mocked(api.getSprintBurndown).mockResolvedValue(taskBurndown);
	vi.mocked(api.getSprintTrends).mockResolvedValue(trends);
	vi.mocked(api.getMetrics).mockResolvedValue({
		wipCount: 3,
		throughput: 99,
		avgLeadTimeMs: null,
		avgCycleTimeMs: null,
	});
	vi.mocked(api.getMetricsHistory).mockResolvedValue({
		weeks: [
			{
				weekStart: "2026-12-13",
				throughput: 1,
				wipCount: 0,
				avgLeadTimeMs: null,
				avgCycleTimeMs: null,
			},
			{
				weekStart: "2026-12-20",
				throughput: 5,
				wipCount: 7,
				avgLeadTimeMs: 172800000,
				avgCycleTimeMs: 10800000,
			},
		],
	});
	vi.mocked(workloadApi.get).mockResolvedValue({
		members: [
			{
				userId: 1,
				displayName: "Kai",
				open: 99,
				inProgress: 7,
				projects: [
					{ projectId: 1, name: "A", open: 4, inProgress: 2 },
					{ projectId: 2, name: "B", open: 95, inProgress: 5 },
				],
			},
		],
		unassigned: 99,
	});
});
afterEach(() => {
	cleanup();
	vi.resetAllMocks();
});
it("keeps the figures while saved work loads new ones (#600)", async () => {
	const { rerender } = render(view());
	await screen.findByText("Tasks completed");
	vi.mocked(workloadApi.get).mockRejectedValue(new Error("offline"));
	const items = [{ ...item }];
	rerender(view(1, false, [], items));
	expect(
		screen.getByText("Tasks completed").nextElementSibling?.textContent,
	).toBe("5");
	await act(async () => {});
	expect(workloadApi.get).toHaveBeenCalledTimes(2);
	expect(
		screen.getByText("Tasks completed").nextElementSibling?.textContent,
	).toBe("5");
});
it("distinguishes zero durations from missing starts and labels live work", async () => {
	vi.mocked(api.getMetricsHistory).mockResolvedValue({
		weeks: [
			{
				weekStart: "2026-12-20",
				throughput: 1,
				wipCount: 7,
				avgLeadTimeMs: 0,
				avgCycleTimeMs: null,
			},
		],
	});
	render(view());
	expect(await screen.findByText("Last 7 days")).toBeTruthy();
	expect(
		screen.getByText("Avg. lead time").nextElementSibling?.textContent,
	).toBe("0m");
	expect(
		screen.getByText("Avg. cycle time").nextElementSibling?.textContent,
	).toBe("—");
	expect(
		screen.getByText("In progress now").nextElementSibling?.textContent,
	).toBe("3");
	const info = screen.getByRole("button", { name: "How metrics work" });
	fireEvent.focus(info);
	expect(screen.getByRole("tooltip").textContent).toContain("waiting time");
	fireEvent.keyDown(info, { key: "Escape" });
	expect(screen.queryByRole("tooltip")).toBeNull();
});
it("uses dashboard week, current WIP and only this project’s workload", async () => {
	render(view());
	expect(
		(await screen.findByText("Tasks completed")).nextElementSibling
			?.textContent,
	).toBe("5");
	expect(screen.getByText("+4 vs prior week")).toBeTruthy();
	expect(screen.getByText("2d")).toBeTruthy();
	expect(screen.getByText("3h")).toBeTruthy();
	expect(screen.getByText("3")).toBeTruthy();
	await showWorkload();
	expect(screen.getByText("4 open")).toBeTruthy();
	expect(screen.queryByText("Project items (1)")).toBeNull();
	fireEvent.click(
		screen.getByRole("button", { name: /View project items.*0 of 1 task/ }),
	);
	const items = screen.getByText("Project items (1)");
	expect(items.closest("details")).toBeNull();
	expect(
		screen.getByRole("link", { name: /Workspace Rename/ }).getAttribute("href"),
	).toBe("/?task=CA-1");
	expect(api.getMetricsHistory).toHaveBeenCalledWith(7, 8, 1);
	expect(api.getMetrics).toHaveBeenCalledWith(7, 1);
});
it("retries a failed request and handles empty buckets", async () => {
	vi.mocked(workloadApi.get).mockRejectedValueOnce(new Error());
	render(view(3));
	fireEvent.click(await screen.findByText("Try again"));
	await showWorkload();
	expect(await screen.findByText("No assigned open items.")).toBeTruthy();
});
it("ignores late results after changing projects", async () => {
	type Result = Awaited<ReturnType<typeof workloadApi.get>>;
	let resolve!: (value: Result) => void;
	const late = new Promise<Result>((done) => {
		resolve = done;
	});
	vi.mocked(workloadApi.get).mockReturnValueOnce(late);
	const page = render(view());
	page.rerender(view(2));
	await showWorkload();
	expect(await screen.findByText("95 open")).toBeTruthy();
	await act(async () => {
		resolve({ members: [], unassigned: 0 });
		await late;
	});
	expect(screen.getByText("95 open")).toBeTruthy();
});
const running = makeSprint({ id: 4, name: "Launch", state: "running" });
it("shows project delivery and schedule without sprint prompts", async () => {
	render(view());
	expect(await screen.findByText("Project progress")).toBeTruthy();
	expect(
		screen
			.getByRole("progressbar", { name: "Project completion" })
			.getAttribute("aria-valuenow"),
	).toBe("0");
	expect(await screen.findByText("No schedule snapshots yet.")).toBeTruthy();
	expect(
		screen.getByRole("button", { name: "Save schedule snapshot" }),
	).toBeTruthy();
	expect(screen.queryByRole("link", { name: "Timeline" })).toBeNull();
	expect(screen.queryByText("Planning")).toBeNull();
	expect(api.getSprintProgress).not.toHaveBeenCalled();
});
it("uses the running report and burndown without workspace capacity", async () => {
	vi.mocked(api.getSprintProgress).mockResolvedValue({
		days: { total: 10, elapsed: 5, remaining: 5, overdueBy: 0 },
		progress: { eligible: 2, completed: 1, percent: 50 },
		commitment: {
			committed: 2,
			completed: 1,
			canceled: 0,
			removed: 0,
			added: 0,
		},
		effort: null,
		capacity: {
			from: "2026-01-01",
			to: "2026-01-02",
			workingDays: 2,
			members: [
				{
					userId: 1,
					displayName: "Kai",
					capacityMinutes: null,
					unavailable: false,
					plannedMinutes: 0,
					unscheduledMinutes: 0,
					overdueMinutes: 0,
					unestimated: 1,
					overloaded: false,
				},
			],
		},
		health: {
			state: "on_track",
			timePercent: 50,
			gap: 0,
			openTasks: 1,
			overloaded: [],
		},
	});
	render(view(1, true, [running]));
	expect(await screen.findByText("On track")).toBeTruthy();
	// The redesigned summary shows "Tasks done" with the count as its caption.
	expect(screen.getByText("1 of 2 tasks")).toBeTruthy();
	expect(screen.getByText("Time elapsed")).toBeTruthy();
	const summary = screen.getByRole("region", { name: "Launch" });
	expect(summary.textContent).toContain("Launch");
	expect(summary.textContent).not.toContain("1 task remaining");
	expect(await screen.findByText("1 task remaining")).toBeTruthy();
	expect(screen.getByText("−2 tasks net")).toBeTruthy();
	expect(await screen.findByText("Remaining work")).toBeTruthy();
	expect(
		await screen.findByRole("img", { name: /Remaining tasks for/ }),
	).toBeTruthy();
	expect(screen.queryByText(/outlined and below zero/)).toBeNull();
	expect(screen.queryByText(/Committed at start/)).toBeNull();
	expect(screen.queryByText(/remaining at the start/)).toBeNull();
	expect(api.getSprintBurndown).toHaveBeenCalledWith(7, 4);
	expect(screen.queryByText("Capacity until the sprint ends")).toBeNull();
});
it("retains ended sprint and baseline records by id with planning off", async () => {
	const saved = {
		id: 1,
		name: "Initial",
		createdAt: "2026-12-15",
		savedBy: "Kai",
	};
	vi.mocked(api.listTrackerBaselines).mockResolvedValue({ baselines: [saved] });
	vi.mocked(api.getTrackerBaseline).mockResolvedValue({
		...saved,
		phases: [],
		tasks: [8, 9].map((id) => ({
			id,
			key: "DW-" + id,
			title: "Deleted item",
			phaseId: null,
			startDate: null,
			endDate: null,
			canceled: false,
		})),
	});
	const recorded = { minutes: 60, missing: 0 };
	vi.mocked(api.getSprintHistory).mockResolvedValue({
		estimate: { start: recorded, end: recorded },
		tasks: [8, 9].map((id) => ({
			id,
			key: null,
			title: "Deleted item",
			outcome: "completed",
			fromStart: true,
			destination: null,
			estimate: null,
		})),
	});
	const ended = trends.sprints.map((s) => ({ ...s, id: s.id + 4 }));
	vi.mocked(api.getSprintTrends).mockResolvedValue({
		...trends,
		sprints: [...ended].reverse(),
	});
	render(
		view(1, false, [
			running,
			...ended.map((s) =>
				makeSprint({
					id: s.id,
					state: "ended",
					name: s.name,
					endedAt: s.endedDay,
				}),
			),
		]),
	);
	expect(
		await screen.findByRole("button", { name: /Sprint 1.*4 tasks done/ }),
	).toBeTruthy();
	fireEvent.click(await screen.findByRole("button", { name: /Sprint 1/ }));
	expect((await screen.findAllByText("Deleted item")).length).toBe(2);
	expect(api.getSprintProgress).not.toHaveBeenCalled();
	expect(screen.getByText("Sprint history")).toBeTruthy();
	expect(await screen.findByText("Tasks done per sprint")).toBeTruthy();
	expect(screen.getByText(/Average over 3 sprints/)).toBeTruthy();
	expect(api.getTrackerBaseline).not.toHaveBeenCalled();
	fireEvent.change(
		await screen.findByRole("combobox", { name: "Compare schedule with" }),
		{ target: { value: "1" } },
	);
	expect(await screen.findByText("DW-8 Deleted item")).toBeTruthy();
	expect(screen.getByText("DW-9 Deleted item")).toBeTruthy();
});

it("refreshes WIP and workload after an item-only deletion", async () => {
	const project = makeProject({ id: 1 });
	const page = (projectItems: (typeof item)[]) => (
		<MemoryRouter>
			<ProjectReports
				sprints={{ sprints: [], failed: false, loaded: true, reload: vi.fn() }}
				data={{
					project,
					projectItems,
					loadData: vi.fn(),
					itemsByPhase: new Map(),
				}}
			/>
		</MemoryRouter>
	);
	const { rerender } = render(page([item]));
	await showWorkload();
	expect(await screen.findByText("4 open")).toBeTruthy();
	vi.mocked(api.getMetrics).mockResolvedValue({
		wipCount: 0,
		throughput: 0,
		avgLeadTimeMs: null,
		avgCycleTimeMs: null,
	});
	vi.mocked(workloadApi.get).mockResolvedValue({ members: [], unassigned: 0 });
	rerender(page([]));
	expect(await screen.findByText("No assigned open items.")).toBeTruthy();
	expect(
		screen.getByText("In progress now").nextElementSibling?.textContent,
	).toBe("0");
});

it("changes the chart period without refetching or changing the seven-day metrics", async () => {
	vi.mocked(api.getMetricsHistory).mockResolvedValue({
		weeks: Array.from({ length: 8 }, (_, i) => ({
			weekStart: new Date(Date.UTC(2026, 10, 1 + i * 7)).toISOString(),
			throughput: i,
			wipCount: 0,
			avgLeadTimeMs: null,
			avgCycleTimeMs: null,
		})),
	});
	render(view());
	const bars = await screen.findByRole("list", {
		name: /Tasks completed by week/,
	});
	expect(bars.children).toHaveLength(4);
	expect(screen.getByText("22 tasks completed in 4 weeks")).toBeTruthy();
	fireEvent.click(screen.getByRole("button", { name: "8 weeks" }));
	expect(bars.children).toHaveLength(8);
	const widths = Array.from(
		bars.querySelectorAll<HTMLElement>("[aria-hidden=true]"),
		(bar) => parseFloat(bar.style.width),
	);
	expect(widths[0]).toBe(0);
	expect(widths[7]).toBeGreaterThan(widths[6]);
	expect(widths[7]).toBe(Math.max(...widths));
	expect(bars.firstElementChild?.textContent).toMatch(/^0/);
	expect(screen.getByText("28 tasks completed in 8 weeks")).toBeTruthy();
	expect(
		screen.getByText("Tasks completed").nextElementSibling?.textContent,
	).toBe("7");
	expect(api.getMetricsHistory).toHaveBeenCalledTimes(1);
});
it("distinguishes quiet weeks from missing history", async () => {
	vi.mocked(api.getMetricsHistory)
		.mockResolvedValueOnce({ weeks: [] })
		.mockResolvedValueOnce({
			weeks: [
				{
					weekStart: "2026-12-20",
					throughput: 0,
					wipCount: 0,
					avgLeadTimeMs: null,
					avgCycleTimeMs: null,
				},
			],
		});
	const { rerender } = render(view());
	expect(
		await screen.findByText("No completion history available."),
	).toBeTruthy();
	rerender(view(2));
	expect(
		await screen.findByText("No tasks completed in the last week."),
	).toBeTruthy();
});

it("expands avatar rows for this project only and refreshes open tasks", async () => {
	const task = {
		id: 1,
		key: "CA-8",
		source: "tracker" as const,
		title: "Review menu",
		projectId: 1,
		projectName: "A",
		status: { name: "Todo", inProgress: false },
		priority: null,
		dueDate: null,
	};
	vi.mocked(workloadApi.listMemberItems)
		.mockResolvedValueOnce({
			items: [task, { ...task, id: 2, projectId: 2, title: "Other project" }],
		})
		.mockResolvedValueOnce({ items: [] });
	const { rerender } = render(view());
	await showWorkload();
	const button = await screen.findByRole("button", { name: /Kai, 4 open/ });
	expect(button.querySelector("img")?.getAttribute("src")).toBe(
		"/api/avatars/1",
	);
	expect(workloadApi.listMemberItems).not.toHaveBeenCalled();
	fireEvent.click(button);
	expect(
		(await screen.findByRole("link", { name: /Review menu/ })).getAttribute(
			"href",
		),
	).toBe("/?task=CA-8");
	expect(screen.getByRole("dialog", { name: /Kai/ }).closest("li")).toBeNull();
	expect(workloadApi.listMemberItems).toHaveBeenCalledWith(7, 1);
	expect(screen.queryByText("Other project")).toBeNull();
	rerender(view(1, false, [], [{ ...item }]));
	expect(await screen.findByText("No open tasks.")).toBeTruthy();
	fireEvent.keyDown(document, { key: "Escape" });
	expect(screen.queryByRole("dialog")).toBeNull();
	expect(button.getAttribute("aria-expanded")).toBe("false");
});
it("retries a failed member request", async () => {
	vi.mocked(workloadApi.listMemberItems)
		.mockRejectedValueOnce(new Error("offline"))
		.mockResolvedValueOnce({ items: [] });
	render(view());
	await showWorkload();
	fireEvent.click(await screen.findByRole("button", { name: /Kai, 4 open/ }));
	fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
	expect(await screen.findByText("No open tasks.")).toBeTruthy();
});

it("orders and scales workload by project open tasks, including work in progress", async () => {
	const members = [2, 4].map((open) => ({
		userId: open,
		displayName: "Member " + open,
		open,
		inProgress: 1,
		projects: [{ projectId: 1, name: "A", open, inProgress: 1 }],
	}));
	vi.mocked(workloadApi.get).mockResolvedValue({ members, unassigned: 0 });
	render(view());
	await showWorkload();
	const rows = await screen.findAllByRole("button", { name: /Member .* open/ });
	expect(
		rows.map((row) =>
			Array.from(
				row.querySelectorAll<HTMLElement>("span[style*='width:'][style*='%']"),
				(part) => part.style.width,
			),
		),
	).toEqual([
		["100%", "25%"],
		["50%", "50%"],
	]);
});
it("keeps daily figures available before a sprint has a trend", async () => {
	vi.mocked(api.getSprintBurndown).mockResolvedValue({
		...taskBurndown,
		days: taskBurndown.days.slice(0, 1),
	});
	render(view(1, true, [running]));
	await screen.findByText("Daily workload changes");
	expect(screen.queryByText("Today")).toBeNull();
	expect(screen.queryByText("Remaining work")).toBeNull();
	expect(screen.getByText("No net change")).toBeTruthy();
});

it("shows a single early sprint without a misleading trend or average", async () => {
	vi.mocked(api.getSprintTrends).mockResolvedValue({
		...trends,
		sprints: [trends.sprints[1]],
		average: {
			sprints: 0,
			tasks: null,
			timeSprints: 0,
			minutes: null,
			missing: 0,
		},
	});
	render(view(1, true, [makeSprint({ id: 2, state: "ended" })]));
	expect(await screen.findByText("Ended early")).toBeTruthy();
	expect(screen.queryByText("Tasks done per sprint")).toBeNull();
	expect(
		screen.getByRole("region", { name: "Sprint history" }).textContent,
	).not.toMatch(/average/i);
});

it("labels an end-only schedule and hides saving for viewers", async () => {
	render(
		<MemoryRouter>
			<ProjectReports
				sprints={{ sprints: [], loaded: true, failed: false, reload: vi.fn() }}
				data={{
					project: makeProject({
						id: 1,
						endDate: "2027-01-03",
						canManage: false,
					}),
					projectItems: [],
					itemsByPhase: new Map(),
					loadData: vi.fn(),
				}}
			/>
		</MemoryRouter>,
	);
	expect(await screen.findByText("No schedule snapshots yet.")).toBeTruthy();
	expect(screen.getByText("Start date").nextElementSibling?.textContent).toBe(
		"Not set",
	);
	expect(screen.getByText("End date").nextElementSibling?.textContent).toBe(
		"Jan 3, 2027",
	);
	expect(
		screen.queryByRole("button", { name: "Save schedule snapshot" }),
	).toBeNull();
});
it("keeps early endings visible when trends fail", async () => {
	vi.mocked(api.getSprintTrends).mockRejectedValue(new Error());
	vi.mocked(api.getSprintBurndown).mockResolvedValue({
		...taskBurndown,
		endedEarly: true,
	});
	render(view(1, true, [makeSprint({ id: 2, name: "Pilot", state: "ended" })]));
	await screen.findByText(/Couldn't load the sprint trends/);
	fireEvent.click(screen.getByRole("button", { name: /Pilot/ }));
	expect(await screen.findByText(/Ended early, planned/)).toBeTruthy();
});

async function showWorkload() {
	fireEvent.click(await screen.findByRole("tab", { name: "Team workload" }));
}
it("keeps quiet days visible without a spreadsheet", async () => {
	const day = taskBurndown.days[0];
	vi.mocked(api.getSprintBurndown).mockResolvedValue({
		...taskBurndown,
		days: [
			{
				...day,
				tasks: {
					...day.tasks,
					added: 0,
					completed: 0,
					removed: 0,
					reopened: 0,
				},
			},
		],
	});
	render(view(1, true, [running]));
	expect(await screen.findByText("No changes")).toBeTruthy();
	expect(screen.getByText("3 tasks remaining")).toBeTruthy();
	expect(screen.queryByRole("table")).toBeNull();
});
it("distinguishes estimates from task counts", async () => {
	vi.mocked(api.getSprintBurndown).mockResolvedValue(timeBurndown);
	render(view(1, true, [running]));
	expect(await screen.findByText("1h 30m remaining")).toBeTruthy();
	expect(screen.getByText(/re-estimated/)).toBeTruthy();
	expect(screen.getByText(/2 tasks not fully estimated/)).toBeTruthy();
});

it("reconciles workload on one timeline without hiding offsetting changes", async () => {
	render(view(1, true, [running]));
	const timeline = await screen.findByRole("list", {
		name: "Daily workload changes",
	});
	expect(screen.getByText("3 tasks at sprint start")).toBeTruthy();
	expect(timeline.children).toHaveLength(2);
	for (const part of [
		"No net change",
		"+1 added",
		"+1 reopened",
		"−1 completed",
		"−1 removed",
		"3 tasks remaining",
	])
		expect(timeline.children[0].textContent).toContain(part);
	expect(timeline.children[0].textContent).not.toContain("canceled");
	for (const part of [
		"−2 tasks",
		"−1 completed",
		"−1 canceled",
		"1 task remaining",
	])
		expect(timeline.children[1].textContent).toContain(part);
});
