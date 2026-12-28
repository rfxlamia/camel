import {
	cleanup,
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/react";
import { MemoryRouter, useLocation, useNavigate } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../api";
import { apiMock } from "../../shared/apiMock.test-support";
import { formatDueRange } from "../../shared/boardViewUtils";
import {
	makeEpic,
	makePhase,
	makeProject,
	makeSprint,
	makeWorkItem,
} from "../../shared/trackerFixtures.test-support";
import { rollup } from "../../shared/trackerRollup";
import { ProjectOverview } from "./ProjectOverview";
import type { SprintReport } from "./trackerSprintApi";
import type {
	TrackerEpic,
	TrackerItemAssignee,
	TrackerProject,
	TrackerSprint,
} from "./trackerTypes";

vi.mock("../../api", async () =>
	(await import("../../shared/apiMock.test-support")).apiModuleMock(),
);

const status = (
	id: number,
	category: "backlog" | "started" | "completed" | "canceled",
) => ({
	id,
	kind: "status" as const,
	name: category,
	position: id,
	colour: "oklch(0.7 0.1 200)",
	category,
});

const person = (id: number, displayName: string): TrackerItemAssignee => ({
	id,
	username: `user-${id}`,
	displayName,
});

const project = (overrides: Partial<TrackerProject> = {}) =>
	makeProject({ id: 1, startDate: null, endDate: null, ...overrides });

const item = (
	id: number,
	category: "backlog" | "started" | "completed" | "canceled",
	assignees: TrackerItemAssignee[] = [],
) => makeWorkItem({ id, status: status(id, category), assignees });

const callbacks = {
	onSaved: vi.fn(),
	onReload: vi.fn(async () => undefined),
	onRefusal: vi.fn(async () => false),
	showToast: vi.fn(),
};

const sprintReport = (effort: SprintReport["effort"] = null): SprintReport => ({
	days: { total: 10, elapsed: 5, remaining: 5, overdueBy: 0 },
	progress: { eligible: 3, completed: 2, percent: 66 },
	commitment: {
		committed: 3,
		completed: 2,
		canceled: 0,
		removed: 0,
		added: 0,
	},
	effort,
	capacity: null,
	health: {
		state: "on_track",
		timePercent: 50,
		gap: -16,
		openTasks: 1,
		overloaded: [],
	},
});

const knownEffort: NonNullable<SprintReport["effort"]> = {
	doneMinutes: 30,
	totalMinutes: 60,
	missing: 0,
	percent: 50,
};

const cycle = [
	makeSprint({ id: 61, name: "Now", state: "running" }),
	makeSprint({ id: 62, name: "Next", state: "planned" }),
	makeSprint({ id: 60, name: "Done", state: "ended" }),
];

function DrawerProbe() {
	const navigate = useNavigate();
	const { search } = useLocation();
	return search.includes("task=") ? (
		<button type="button" onClick={() => navigate(-1)}>
			Close drawer
		</button>
	) : null;
}
function element(
	overrides: Partial<TrackerProject> = {},
	items = [item(1, "started")],
	workspaceId: number | null = 7,
	epics: TrackerEpic[] = [],
	sprints: TrackerSprint[] = [],
) {
	return (
		<MemoryRouter initialEntries={["/projects/1?view=overview"]}>
			<DrawerProbe />
			<ProjectOverview
				statuses={[
					status(0, "backlog"),
					status(1, "started"),
					status(2, "completed"),
				]}
				project={project({ canManage: false, ...overrides })}
				items={items}
				epics={epics}
				sprints={sprints}
				workspaceId={workspaceId}
				onSaved={callbacks.onSaved}
				onReload={callbacks.onReload}
				onRefusal={callbacks.onRefusal}
				showToast={callbacks.showToast}
			/>
		</MemoryRouter>
	);
}

function show(
	overrides: Partial<TrackerProject> = {},
	items = [item(1, "started")],
	workspaceId: number | null = 7,
	epics: TrackerEpic[] = [],
	sprints: TrackerSprint[] = [],
) {
	return render(element(overrides, items, workspaceId, epics, sprints));
}

function editDescription() {
	fireEvent.click(screen.getByRole("button", { name: "Edit description" }));
	return descriptionBox();
}
function descriptionBox() {
	return screen.getByRole("textbox", {
		name: "Description",
	}) as HTMLTextAreaElement;
}

beforeEach(() => {
	apiMock.listTrackerDependencies.mockResolvedValue({ dependencies: [] });
	apiMock.getProjectActivity.mockResolvedValue({ events: [] });
});

afterEach(() => {
	cleanup();
	callbacks.onSaved.mockReset();
	callbacks.onReload.mockReset();
	callbacks.onReload.mockImplementation(async () => undefined);
	callbacks.onRefusal.mockReset();
	callbacks.onRefusal.mockImplementation(async () => false);
	callbacks.showToast.mockReset();
	apiMock.updateTrackerProject.mockReset();
	apiMock.getSprintHistory.mockReset();
	apiMock.getSprintProgress.mockReset();
	apiMock.getSprintBurndown.mockReset();
	apiMock.getSprintTrends.mockReset();
	apiMock.getProjectActivity.mockReset();
});

it("shows activity beside the team with matching avatars", async () => {
	apiMock.getProjectActivity.mockResolvedValue({
		events: [
			{
				id: 1,
				type: "tracker_project_updated",
				cardId: null,
				cardTitle: null,
				actor: { username: "ada", displayName: "Ada" },
				createdAt: "2026-06-03T00:00:00.000Z",
			},
		],
	});
	show({
		managers: [{ userId: 42, username: "ada", displayName: "Ada" }],
		description: "",
	});
	const feed = await screen.findByRole("region", { name: "Activity" });
	expect(feed.closest("aside")).toBeTruthy();
	expect(feed.querySelector("img")?.getAttribute("src")).toBe(
		"/api/avatars/42",
	);
	expect(screen.queryByRole("heading", { name: "Description" })).toBeNull();
});

describe("ProjectOverview", () => {
	it("shows overdue tasks directly in Overview", async () => {
		show({}, [{ ...item(1, "started"), endDate: "2000-01-01" }]);
		const attention = await screen.findByRole("region", {
			name: "Needs attention",
		});
		expect(within(attention).getByText("1 overdue task")).toBeTruthy();
	});
	it("omits dates when both are null", () => {
		show();
		expect(screen.queryByRole("region", { name: "Dates" })).toBeNull();
	});

	it("shows a start date without an empty end", () => {
		show({ startDate: "2026-06-21" });
		const dates = screen.getByRole("region", { name: "Dates" });
		expect(dates.textContent).toBe(formatDueRange("2026-06-21", null));
		expect(dates.textContent).not.toContain("–");
	});

	it("shows an end date without an empty start", () => {
		show({ endDate: "2026-12-08" });
		const dates = screen.getByRole("region", { name: "Dates" });
		expect(dates.textContent).toBe(formatDueRange(null, "2026-12-08"));
		expect(dates.textContent).not.toContain("–");
	});

	it("shows both dates", () => {
		show({ startDate: "2026-12-08", endDate: "2026-12-10" });
		expect(screen.getByRole("region", { name: "Dates" }).textContent).toBe(
			formatDueRange("2026-12-08", "2026-12-10"),
		);
	});

	it("lists project managers by display name", () => {
		show({
			managers: [
				{ userId: 1, username: "ada", displayName: "Ada" },
				{ userId: 2, username: "budi", displayName: "Budi" },
			],
		});
		const managers = within(screen.getByRole("region", { name: "Team" }));
		expect(
			managers.getAllByText(/^(Ada|Budi)$/).map((row) => row.textContent),
		).toEqual(["Ada", "Budi"]);
	});

	it("says when the project has no manager", () => {
		show();
		expect(screen.getByText("No project manager yet.")).toBeTruthy();
		cleanup();
		show({ managers: [] });
		expect(screen.getByText("No project manager yet.")).toBeTruthy();
	});

	it("lists each assignee once, even when two share a display name", () => {
		show({}, [
			item(1, "started", [person(1, "Ada"), person(2, "Ada")]),
			item(2, "started", [person(1, "Ada"), person(3, "Budi")]),
		]);
		const assignees = within(screen.getByRole("region", { name: "Team" }));
		expect(
			assignees.getAllByText(/^(Ada|Budi)$/).map((row) => row.textContent),
		).toEqual(["Ada", "Ada", "Budi"]);
	});

	it("combines both roles for one user", () => {
		show({ managers: [{ userId: 1, username: "ada", displayName: "Ada" }] }, [
			item(1, "started", [person(1, "Ada")]),
		]);
		expect(screen.getAllByText("Ada")).toHaveLength(1);
		expect(screen.getByText("Project manager · Assignee")).toBeTruthy();
	});
	it("cancels to the latest server description", () => {
		const view = show({ canManage: true, description: "Old" });
		fireEvent.change(editDescription(), { target: { value: "Draft" } });
		view.rerender(element({ canManage: true, description: "Updated" }));
		fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
		expect(screen.getByText("Updated")).toBeTruthy();
		expect(apiMock.updateTrackerProject).not.toHaveBeenCalled();
	});
	it("says when nobody is assigned", () => {
		show({}, [item(1, "started", [])]);
		expect(screen.getByText("No one is assigned yet.")).toBeTruthy();
	});

	it("shows a description and keeps its line breaks", () => {
		show({ description: "Ship it\nsoon" });
		const text = screen.getByText(/Ship it/);
		expect(text.textContent).toBe("Ship it\nsoon");
		expect(text.className).toContain("whitespace-pre-wrap");
	});

	it("says when the description is empty or absent", () => {
		show({ description: "" });
		expect(screen.getByText("No description yet.")).toBeTruthy();
		cleanup();
		show();
		expect(screen.getByText("No description yet.")).toBeTruthy();
	});

	it("shows the no-tasks result", () => {
		show({}, []);
		expect(screen.getByText("No tasks")).toBeTruthy();
		expect(screen.queryByRole("progressbar")).toBeNull();
	});

	it("shows the no-active-work result", () => {
		show({}, [item(1, "canceled")]);
		expect(screen.getByText("No active work")).toBeTruthy();
	});

	it("draws rollup progress and does not count a second way", () => {
		const items = [
			item(1, "completed"),
			item(2, "started"),
			item(3, "canceled"),
			{
				...item(4, "started"),
				parent: { id: 2, key: "CA-2", title: "Parent" },
			},
		];
		show({}, items);
		expect(screen.getByText("1 In progress")).toBeTruthy();
		expect(screen.queryByText("0 Not started")).toBeNull();
		expect(screen.getByText("1 of 2 tasks completed")).toBeTruthy();
		const result = rollup(items);
		if (result.kind !== "percent") throw new Error("expected a percent");
		expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe(
			String(Math.round(result.ratio * 100)),
		);
	});

	it("hides the editor from a member and when canManage is absent", () => {
		show({ canManage: false, description: "Ship it" });
		expect(screen.queryByRole("textbox", { name: "Description" })).toBeNull();
		expect(screen.getByText("Ship it")).toBeTruthy();
		cleanup();
		show({ canManage: undefined, description: "" });
		expect(screen.queryByRole("textbox", { name: "Description" })).toBeNull();
		expect(screen.getByText("No description yet.")).toBeTruthy();
	});

	it("exposes the current description and focuses the editor on demand", () => {
		show({ canManage: true, description: "Launch the store" });
		expect(
			screen.getByRole("button", {
				name: "Edit description",
				description: "Launch the store",
			}),
		).toBeTruthy();
		expect(editDescription()).toBe(document.activeElement);
	});
	it("opens an empty editor only on request", () => {
		show({ canManage: true });
		expect(screen.queryByRole("textbox")).toBeNull();
		expect(editDescription().value).toBe("");
		expect(screen.queryByText("No description yet.")).toBeNull();
		expect(screen.queryByText("Ship it")).toBeNull();
	});

	it("saves the description with the current name and version", async () => {
		const saved = project({
			canManage: true,
			description: "hi",
			version: 2,
		});
		apiMock.updateTrackerProject.mockResolvedValue(saved);
		const view = show({ canManage: true, description: "" });
		fireEvent.change(editDescription(), { target: { value: "  hi  " } });
		fireEvent.click(screen.getByRole("button", { name: "Save description" }));
		expect(apiMock.updateTrackerProject).toHaveBeenCalledWith(7, 1, {
			name: "Project",
			version: 1,
			description: "  hi  ",
		});
		await vi.waitFor(() => {
			expect(screen.getByText("hi")).toBeTruthy();
		});
		expect(callbacks.onSaved).toHaveBeenCalledWith(saved);
		view.rerender(
			element({ canManage: true, description: "Later", version: 3 }),
		);
		expect(editDescription().value).toBe("Later");
	});

	it("sends an empty description when the box is cleared", async () => {
		apiMock.updateTrackerProject.mockResolvedValue(
			project({ canManage: true, description: "", version: 2 }),
		);
		show({ canManage: true, description: "Keep" });
		fireEvent.change(editDescription(), { target: { value: "" } });
		fireEvent.click(screen.getByRole("button", { name: "Save description" }));
		expect(apiMock.updateTrackerProject).toHaveBeenCalledWith(7, 1, {
			name: "Project",
			version: 1,
			description: "",
		});
	});

	it("leaves the typed text when the save is rejected", async () => {
		apiMock.updateTrackerProject.mockRejectedValue(new Error("offline"));
		show({ canManage: true, description: "Keep" });
		fireEvent.change(editDescription(), { target: { value: "Mine" } });
		fireEvent.click(screen.getByRole("button", { name: "Save description" }));
		await vi.waitFor(() => {
			expect(callbacks.showToast).toHaveBeenCalledWith(
				"Couldn't save the description. Check your connection and try again.",
				"error",
			);
		});
		expect(callbacks.onSaved).not.toHaveBeenCalled();
		expect(descriptionBox().value).toBe("Mine");
	});

	it("does not save without a workspace", () => {
		show({ canManage: true, description: "Keep" }, [item(1, "started")], null);
		fireEvent.change(editDescription(), { target: { value: "Next" } });
		fireEvent.click(screen.getByRole("button", { name: "Save description" }));
		expect(apiMock.updateTrackerProject).not.toHaveBeenCalled();
	});

	it("keeps a dirty draft when a stale save reloads another description", async () => {
		apiMock.updateTrackerProject.mockRejectedValue(
			new ApiError("conflict", 409, "version_conflict"),
		);
		const view = show({ canManage: true, description: "Hello" });
		fireEvent.change(editDescription(), { target: { value: "Mine" } });
		fireEvent.click(screen.getByRole("button", { name: "Save description" }));
		await vi.waitFor(() => {
			expect(callbacks.showToast).toHaveBeenCalledWith(
				"Someone else updated this project first — refreshed.",
				"warning",
			);
		});
		expect(callbacks.onReload).toHaveBeenCalled();
		expect(callbacks.onSaved).not.toHaveBeenCalled();
		view.rerender(
			element({ canManage: true, description: "Theirs", version: 2 }),
		);
		expect(descriptionBox().value).toBe("Mine");
	});

	it("shows a refusal through onRefusal", async () => {
		callbacks.onRefusal.mockResolvedValue(true);
		apiMock.updateTrackerProject.mockRejectedValue(
			new ApiError("no", 403, "forbidden"),
		);
		show({ canManage: true, description: "Keep" });
		editDescription();
		fireEvent.click(screen.getByRole("button", { name: "Save description" }));
		await vi.waitFor(() => {
			expect(callbacks.onRefusal).toHaveBeenCalled();
		});
		expect(callbacks.showToast).not.toHaveBeenCalled();
		expect(callbacks.onSaved).not.toHaveBeenCalled();
	});

	it("shows the server message when the description is too long", async () => {
		apiMock.updateTrackerProject.mockRejectedValue(
			new ApiError("description must be 10000 characters or less", 400),
		);
		show({ canManage: true, description: "Keep" });
		fireEvent.change(editDescription(), { target: { value: "Way too long" } });
		fireEvent.click(screen.getByRole("button", { name: "Save description" }));
		await vi.waitFor(() => {
			expect(callbacks.showToast).toHaveBeenCalledWith(
				"description must be 10000 characters or less",
				"error",
			);
		});
		expect(descriptionBox().value).toBe("Way too long");
		expect(callbacks.onSaved).not.toHaveBeenCalled();
	});

	it("ignores a second click while the first save is in flight", () => {
		apiMock.updateTrackerProject.mockReturnValue(new Promise(() => {}));
		show({ canManage: true, description: "Keep" });
		editDescription();
		const save = screen.getByRole("button", { name: "Save description" });
		fireEvent.click(save);
		fireEvent.click(save);
		expect(apiMock.updateTrackerProject).toHaveBeenCalledTimes(1);
	});

	it("does not apply a late save onto the project now on screen", async () => {
		let resolveSave: (value: TrackerProject) => void = () => {};
		apiMock.updateTrackerProject.mockImplementation(
			() =>
				new Promise((resolve) => {
					resolveSave = resolve;
				}),
		);
		const view = show({ canManage: true, description: "Old" });
		fireEvent.change(editDescription(), { target: { value: "Typed" } });
		fireEvent.click(screen.getByRole("button", { name: "Save description" }));
		view.rerender(element({ id: 2, canManage: true, description: "Other" }));
		resolveSave(
			project({ id: 1, canManage: true, description: "Typed", version: 2 }),
		);
		await vi.waitFor(() => {
			expect(callbacks.onSaved).toHaveBeenCalled();
		});
		expect(editDescription().value).toBe("Other");
	});

	it("keeps typing that happened while the save was in flight", async () => {
		let resolveSave: (value: TrackerProject) => void = () => {};
		apiMock.updateTrackerProject.mockImplementation(
			() =>
				new Promise((resolve) => {
					resolveSave = resolve;
				}),
		);
		show({ canManage: true, description: "Hello" });
		fireEvent.change(editDescription(), { target: { value: "Hello!" } });
		fireEvent.click(screen.getByRole("button", { name: "Save description" }));
		fireEvent.change(descriptionBox(), { target: { value: "Hello!!" } });
		resolveSave(
			project({ id: 1, canManage: true, description: "Hello!", version: 2 }),
		);
		await vi.waitFor(() => {
			expect(callbacks.onSaved).toHaveBeenCalled();
		});
		expect(descriptionBox().value).toBe("Hello!!");
	});

	it("follows a new description when the box was not edited", () => {
		const view = show({ canManage: true, description: "Hello" });
		editDescription();
		view.rerender(element({ canManage: true, description: "There" }));
		expect(descriptionBox().value).toBe("There");
	});

	it("omits the epic group when there are none", () => {
		show();
		expect(screen.queryByRole("region", { name: "Epics" })).toBeNull();
	});

	it("summarizes an epic from its own items and links to Planning", () => {
		const own = { ...item(1, "completed"), epicId: 4 };
		const other = { ...item(2, "started"), epicId: 9 };
		show({}, [own, other], 7, [
			makeEpic({ id: 4, title: "Checkout", state: "in_progress" }),
		]);
		const region = screen.getByRole("region", { name: "Epics" });
		const toggle = within(region).getByRole("button", {
			name: "CA-4 Checkout",
		});
		fireEvent.click(toggle);
		expect(
			screen
				.getByRole("link", { name: /Workspace Rename/ })
				.getAttribute("href"),
		).toBe("/projects/1?view=overview&task=CA-1");
		const link = within(region).getByRole("link", { name: "Open in Planning" });
		expect(link.getAttribute("href") ?? "").toMatch(/\?view=planning&epic=4$/);
		expect(within(region).getByText("In progress")).toBeTruthy();
		expect(within(region).getByText("1 of 1 task done")).toBeTruthy();
		const result = rollup([own]);
		if (result.kind !== "percent") throw new Error("expected a percent");
		expect(
			within(link.closest("li")!)
				.getByRole("progressbar")
				.getAttribute("aria-valuenow"),
		).toBe(String(Math.round(result.ratio * 100)));
	});

	it("says an empty epic has no tasks inside that group", () => {
		const elsewhere = { ...item(1, "started"), epicId: 9 };
		show({}, [elsewhere], 7, [makeEpic({ id: 4, title: "Checkout" })]);
		const region = screen.getByRole("region", { name: "Epics" });
		expect(within(region).getByText("No tasks")).toBeTruthy();
		expect(
			within(screen.getByRole("region", { name: "Progress" })).queryByText(
				"No tasks",
			),
		).toBeNull();
	});

	it("omits the phase group when there are none", () => {
		show();
		expect(screen.queryByRole("region", { name: "Phases" })).toBeNull();
	});

	it("summarizes a phase from its own items and links to the timeline", () => {
		const build = makePhase({
			id: 3,
			name: "Build",
			startDate: "2026-12-08",
			endDate: "2026-12-10",
		});
		const ship = makePhase({ id: 4, name: "Ship" });
		const done = { ...item(1, "completed"), phaseId: 3 };
		const started = { ...item(2, "started"), phaseId: 4 };
		show({ phases: [build, ship] }, [done, started]);
		const region = screen.getByRole("region", { name: "Phases" });
		const link = within(region).getByRole("link", { name: "Build" });
		expect(link.getAttribute("href") ?? "").toMatch(/\?view=timeline$/);
		expect(link.closest("li")?.textContent).toContain(
			formatDueRange("2026-12-08", "2026-12-10"),
		);
		const result = rollup([done]);
		if (result.kind !== "percent") throw new Error("expected a percent");
		expect(
			within(link.closest("li")!)
				.getByRole("progressbar")
				.getAttribute("aria-valuenow"),
		).toBe(String(Math.round(result.ratio * 100)));
	});

	it("shows a phase start without an empty end", () => {
		show({
			phases: [
				makePhase({
					id: 3,
					name: "Build",
					startDate: "2026-06-21",
					endDate: null,
				}),
			],
		});
		const region = screen.getByRole("region", { name: "Phases" });
		expect(region.textContent).toContain(formatDueRange("2026-06-21", null));
		expect(region.textContent).not.toContain("–");
	});

	it("shows a phase end without an empty start", () => {
		show({
			phases: [
				makePhase({
					id: 3,
					name: "Build",
					startDate: null,
					endDate: "2026-12-08",
				}),
			],
		});
		const region = screen.getByRole("region", { name: "Phases" });
		expect(region.textContent).toContain(formatDueRange(null, "2026-12-08"));
		expect(region.textContent).not.toContain("–");
	});

	it("shows a phase name without dates when both are null", () => {
		show({ phases: [makePhase({ id: 3, name: "Build" })] });
		const region = screen.getByRole("region", { name: "Phases" });
		expect(within(region).getByRole("link", { name: "Build" })).toBeTruthy();
		expect(region.textContent).not.toContain("–");
	});

	it("distinguishes canceled work from an empty running sprint", async () => {
		apiMock.getSprintProgress.mockResolvedValue({
			...sprintReport(),
			progress: { eligible: 0, completed: 0, percent: null },
		});
		show(
			{ sprintsEnabled: true },
			[{ ...item(1, "canceled"), sprintId: 61 }],
			7,
			[],
			[cycle[0]],
		);
		expect(
			await within(screen.getByRole("region", { name: "Sprints" })).findByText(
				"No active work",
			),
		).toBeTruthy();
	});
	it("shows the running sprint report and hides a null effort", async () => {
		const sprint = makeSprint({ id: 61, state: "running", version: 3 });
		apiMock.getSprintProgress.mockResolvedValue(sprintReport());
		show({ sprintsEnabled: true }, [item(1, "started")], 7, [], [sprint]);
		expect(await screen.findByText("5 days left")).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: sprint.name }));
		expect(
			screen
				.getByRole("link", { name: "Open in Planning" })
				.getAttribute("href"),
		).toBe("/projects/1?view=planning");
		expect(screen.getByRole("region", { name: "Sprints" })).toBeTruthy();
		expect(apiMock.getSprintProgress).toHaveBeenCalledWith(7, 61);
		expect(screen.queryByText(/estimated effort/i)).toBeNull();
		expect(apiMock.getSprintBurndown).not.toHaveBeenCalled();
		expect(apiMock.getSprintTrends).not.toHaveBeenCalled();
	});

	it("keeps detailed effort and commitment in Planning", async () => {
		const sprint = makeSprint({ id: 61, state: "running" });
		apiMock.getSprintProgress.mockResolvedValue(sprintReport(knownEffort));
		show({ sprintsEnabled: true }, [item(1, "started")], 7, [], [sprint]);
		expect(await screen.findByText("2 of 3 tasks done")).toBeTruthy();
		expect(
			screen.queryByText(/Estimated effort done|Committed at start/),
		).toBeNull();
		expect(
			within(screen.getByRole("region", { name: "Sprints" }))
				.getByRole("progressbar")
				.getAttribute("aria-valuenow"),
		).toBe("66");
	});

	it("shows the nearest scheduled sprint before undated ones and folds history", async () => {
		apiMock.getSprintProgress.mockResolvedValue(sprintReport());
		show(
			{ sprintsEnabled: true },
			[],
			7,
			[],
			[
				makeSprint({
					id: 98,
					name: "Later",
					state: "planned",
					startDate: "2027-02-01",
				}),
				...cycle.map((s) => ({ ...s, startDate: null })),
				makeSprint({
					id: 99,
					name: "First",
					state: "planned",
					startDate: "2027-01-01",
				}),
			],
		);
		expect(await screen.findByText("5 days left")).toBeTruthy();
		expect(screen.getByText("Active")).toBeTruthy();
		expect(screen.getByText("First").closest("details")).toBeNull();
		expect(screen.getByText("Next").closest("details")?.open).toBe(false);
		expect(screen.getByText("Done").closest("details")?.open).toBe(false);
	});
	it("keeps open epics first and makes the sixth accessible", () => {
		show(
			{},
			[],
			7,
			Array.from({ length: 6 }, (_, i) =>
				makeEpic({
					id: i + 1,
					title: "Epic " + i,
					state: i === 0 ? "done" : "planned",
				}),
			),
		);
		expect(screen.getByText(/Epic 5$/).closest("details")).toBeNull();
		const more = screen.getByText("More epics (1)");
		fireEvent.click(more);
		expect(screen.getByText(/Epic 0$/).closest("details")?.open).toBe(true);
	});
	it("expands only parent tasks and stays on Overview", async () => {
		show(
			{ sprintsEnabled: true },
			[
				{ ...item(1, "started"), sprintId: 62 },
				{
					...item(2, "started"),
					sprintId: 62,
					title: "Nested",
					parent: { id: 1, key: "CA-1", title: "Parent" },
				},
			],
			7,
			[],
			[cycle[1]],
		);
		const toggle = screen.getByRole("button", { name: "Next" });
		expect(screen.queryByText("Workspace Rename")).toBeNull();
		fireEvent.click(toggle);
		expect(screen.queryByText("Nested")).toBeNull();
		const link = screen.getByRole("link", { name: /Workspace Rename/ });
		expect(link.getAttribute("href")).toBe(
			"/projects/1?view=overview&task=CA-1",
		);
		fireEvent.click(link);
		fireEvent.click(
			await screen.findByRole("button", { name: "Close drawer" }),
		);
		await vi.waitFor(() =>
			expect(screen.queryByText("Close drawer")).toBeNull(),
		);
		const reopened = screen.getByRole("button", { name: "Next" });
		expect(reopened.getAttribute("aria-expanded")).toBe("true");
		fireEvent.click(reopened);
		expect(screen.queryByText("Workspace Rename")).toBeNull();
	});
	it("loads history on demand and retries without linking keyless tasks", async () => {
		apiMock.getSprintHistory
			.mockRejectedValueOnce(new Error("offline"))
			.mockResolvedValueOnce({
				tasks: [{ id: 91, title: "Old task", key: null, outcome: "completed" }],
			});
		show({}, [], 7, [], cycle);
		fireEvent.click(screen.getByText("Sprint history (1)"));
		expect(apiMock.getSprintHistory).not.toHaveBeenCalled();
		fireEvent.click(screen.getByRole("button", { name: "Done" }));
		fireEvent.click(await screen.findByText("Try again"));
		expect((await screen.findByText("Old task")).closest("a")).toBeNull();
		expect(apiMock.getSprintHistory).toHaveBeenCalledWith(7, 60);
	});
	it("links a planned sprint to planning without loading a report", () => {
		const sprint = makeSprint({ id: 62, name: "Next", state: "planned" });
		show({ sprintsEnabled: true }, [item(1, "started")], 7, [], [sprint]);
		fireEvent.click(screen.getByRole("button", { name: "Next" }));
		const link = screen.getByRole("link", { name: "Open in Planning" });
		expect(link.getAttribute("href") ?? "").toMatch(/\?view=planning$/);
		expect(link.getAttribute("title")).toBe("Open in Planning");
		expect(link.textContent).toBe("");
		expect(link.querySelector("svg")).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "Next" }));
		expect(screen.queryByRole("link", { name: "Open in Planning" })).toBeNull();
		expect(apiMock.getSprintProgress).not.toHaveBeenCalled();
	});

	it("links an ended sprint to planning while planning is on", () => {
		const sprint = makeSprint({ id: 60, name: "Done", state: "ended" });
		show({ sprintsEnabled: true }, [item(1, "started")], 7, [], [sprint]);
		fireEvent.click(screen.getByText("Sprint history (1)"));
		fireEvent.click(screen.getByRole("button", { name: "Done" }));
		const link = screen.getByRole("link", { name: "Open in Planning" });
		expect(link.getAttribute("href") ?? "").toMatch(/\?view=planning$/);
		expect(apiMock.getSprintProgress).not.toHaveBeenCalled();
	});

	it("keeps ended sprint links when planning is off and hides the rest", () => {
		show({ sprintsEnabled: false }, [item(1, "started")], 7, [], cycle);
		expect(screen.queryByText("5 days left")).toBeNull();
		expect(screen.queryByRole("button", { name: "Next" })).toBeNull();
		expect(screen.queryByRole("button", { name: "Now" })).toBeNull();
		fireEvent.click(screen.getByText("Sprint history (1)"));
		fireEvent.click(screen.getByRole("button", { name: "Done" }));
		const link = screen.getByRole("link", { name: "Open in Planning" });
		expect(link.getAttribute("href") ?? "").toMatch(/\?view=planning$/);
		expect(apiMock.getSprintProgress).not.toHaveBeenCalled();
	});

	it("omits the sprint group when there are none", () => {
		show({ sprintsEnabled: true });
		expect(screen.queryByRole("region", { name: "Sprints" })).toBeNull();
	});

	it("omits the sprint group when planning is off and only a running sprint is passed", () => {
		show(
			{ sprintsEnabled: false },
			[item(1, "started")],
			7,
			[],
			[makeSprint({ id: 61, name: "Now", state: "running" })],
		);
		expect(screen.queryByRole("region", { name: "Sprints" })).toBeNull();
		expect(screen.queryByText("5 days left")).toBeNull();
		expect(apiMock.getSprintProgress).not.toHaveBeenCalled();
	});

	it("treats a missing sprint-planning flag as off", () => {
		show({}, [item(1, "started")], 7, [], cycle);
		expect(screen.queryByText("5 days left")).toBeNull();
		expect(screen.queryByRole("button", { name: "Next" })).toBeNull();
		fireEvent.click(screen.getByText("Sprint history (1)"));
		fireEvent.click(screen.getByRole("button", { name: "Done" }));
		const link = screen.getByRole("link", { name: "Open in Planning" });
		expect(link.getAttribute("href") ?? "").toMatch(/\?view=planning$/);
		expect(apiMock.getSprintProgress).not.toHaveBeenCalled();
	});
});
