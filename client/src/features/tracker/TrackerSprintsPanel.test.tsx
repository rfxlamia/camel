import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TrackerProject, TrackerSprint, WorkItem } from "../../types";

vi.mock("../../api", async () =>
	(await import("../../shared/apiMock.test-support")).apiModuleMock(),
);
const showToast = vi.fn();
vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({ user: { id: 3 }, activeWorkspaceId: 7 }),
}));
vi.mock("../../shared/ToastContext", () => ({
	useShowToast: () => showToast,
}));

import { ApiError } from "../../api";
import { apiMock, resetApiMock } from "../../shared/apiMock.test-support";
import {
	backlogStatus,
	makeEpic,
	makeProject,
	makeSprint,
	makeWorkItem,
} from "../../shared/trackerFixtures.test-support";
import { taskBurndown } from "./sprintBurndown.test-support";
import { TrackerPlanningPanel } from "./TrackerPlanningPanel";
import { useProjectEpics } from "./useProjectEpics";
import { useProjectSprints } from "./useProjectSprints";

const managed = makeProject({ id: 1, sprintsEnabled: true, canManage: true });
let stored: TrackerSprint[];
let items: WorkItem[];
const onReload = vi.fn(async () => {});

function Panel({ project }: { project: TrackerProject }) {
	const epics = useProjectEpics(7, project);
	const sprints = useProjectSprints(7, project);
	return (
		<TrackerPlanningPanel
			workspaceId={7}
			project={project}
			projects={[]}
			items={items}
			onMoveTask={vi.fn()}
			onReload={onReload}
			itemsByPhase={new Map()}
			statuses={[]}
			epics={epics}
			projectSprints={sprints}
			onAddTask={() => {}}
		/>
	);
}

async function open(project = managed) {
	const view = render(<Panel project={project} />, { wrapper: MemoryRouter });
	await waitFor(() => expect(screen.queryByText("Loading…")).toBeNull());
	/** What a live event does: the page installs a fresh project object. */
	const reload = async (changes: Partial<TrackerProject> = {}) =>
		act(async () =>
			view.rerender(<Panel project={{ ...project, ...changes }} />),
		);
	return { reload };
}

const button = (name: string) => screen.getByRole("button", { name });
/** What the menu of a sprint offers; it stays open. */
const actions = (sprint: string) => {
	fireEvent.click(button(`More actions for ${sprint}`));
	const menu = within(
		screen.getByRole("menu", { name: `More actions for ${sprint}` }),
	);
	return menu.getAllByRole("menuitem");
};
const pick = (sprint: string, label: string) => {
	const item = actions(sprint).find((el) => el.textContent === label);
	fireEvent.click(item as HTMLElement);
};
const dialog = (name: string) => within(screen.getByRole("dialog", { name }));
const fill = (label: string, value: string) =>
	fireEvent.change(screen.getByLabelText(label), { target: { value } });
const refusal = (status: number, message: string, code?: string) =>
	new ApiError(message, status, code);

beforeEach(() => {
	items = [];
	apiMock.getWorkspaceMembers.mockResolvedValue({ members: [] });
	stored = [
		makeSprint({
			id: 61,
			number: 1,
			goal: "Pay in one step",
			startDate: "2026-12-28",
			endDate: "2027-01-08",
		}),
		makeSprint({ id: 62, number: 2 }),
	];
	apiMock.listTrackerEpics.mockResolvedValue({ epics: [makeEpic({ id: 40 })] });
	apiMock.listTrackerSprints.mockImplementation(async () => ({
		sprints: [...stored],
	}));
	apiMock.createTrackerSprint.mockImplementation(async (_ws, _id, body) => {
		const made = makeSprint({ id: 70, number: 3, ...body });
		stored.push(made);
		return made;
	});
	apiMock.updateTrackerSprint.mockImplementation(
		async (_ws, id, { version, ...changes }) => {
			stored = stored.map((s) =>
				s.id === id ? { ...s, ...changes, version: version + 1 } : s,
			);
			return stored.find((s) => s.id === id);
		},
	);
	apiMock.startTrackerSprint.mockImplementation(async (_ws, id, version) => {
		stored = stored.map((s) =>
			s.id === id ? { ...s, state: "running", version: version + 1 } : s,
		);
		return stored.find((s) => s.id === id);
	});
	apiMock.deleteTrackerSprint.mockImplementation(async (_ws, id) => {
		stored = stored.filter((s) => s.id !== id);
	});
});
afterEach(() => {
	cleanup();
	resetApiMock();
	showToast.mockReset();
	onReload.mockClear();
});

describe("sprints on Planning", () => {
	it("lists sprints that have not ended, with dates and goal", async () => {
		stored.push(
			makeSprint({ id: 63, number: 3, startDate: "2027-01-11" }),
			makeSprint({ id: 64, number: 4, endDate: "2027-01-22" }),
			makeSprint({ id: 65, number: 5, state: "ended" }),
		);
		await open();
		const list = within(screen.getByRole("region", { name: "Sprints" }));
		expect(
			list
				.getAllByRole("heading", { level: 3 })
				.map((heading) => heading.textContent),
		).toEqual(["Sprint 1", "Sprint 2", "Sprint 3", "Sprint 4"]);
		expect(list.getByText("Pay in one step")).toBeTruthy();
		expect(list.getByText("No dates yet")).toBeTruthy();
		expect(list.getByText(/^Starts .*11/)).toBeTruthy();
		expect(list.getByText(/^Ends .*22/)).toBeTruthy();
	});

	it("creates a sprint without a name", async () => {
		await open();
		fireEvent.click(button("New sprint"));
		fireEvent.click(button("Create sprint"));
		await screen.findByRole("region", { name: "Sprint 3" });
		expect(apiMock.createTrackerSprint).toHaveBeenCalledWith(7, 1, {});
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
	});

	it("refuses an end before the start, then creates with dates", async () => {
		await open();
		fireEvent.click(button("New sprint"));
		fill("Name", " Launch ");
		fill("Start date", "2027-01-11");
		fill("End date", "2027-01-10");
		fireEvent.click(button("Create sprint"));
		expect(
			screen.getByText("The end date must be on or after the start date."),
		).toBeTruthy();
		expect(document.activeElement).toBe(screen.getByLabelText("End date"));
		expect(apiMock.createTrackerSprint).not.toHaveBeenCalled();
		fill("End date", "2027-01-11");
		fireEvent.click(button("Create sprint"));
		await screen.findByRole("region", { name: "Launch" });
		expect(apiMock.createTrackerSprint).toHaveBeenCalledWith(7, 1, {
			name: "Launch",
			startDate: "2027-01-11",
			endDate: "2027-01-11",
		});
	});

	it("saves only what changed and clears a date", async () => {
		await open();
		pick("Sprint 1", "Edit");
		fill("Name", "  ");
		fireEvent.click(button("Save changes"));
		expect(screen.getByText("Enter a name for this sprint.")).toBeTruthy();
		expect(document.activeElement).toBe(screen.getByLabelText("Name"));
		expect(apiMock.updateTrackerSprint).not.toHaveBeenCalled();
		fill("Name", "Sprint 1");
		fill("End date", "");
		fireEvent.click(button("Save changes"));
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		expect(apiMock.updateTrackerSprint).toHaveBeenCalledWith(7, 61, {
			version: 1,
			endDate: null,
		});
	});

	it("keeps a draft after a conflict and saves on the latest version", async () => {
		await open();
		pick("Sprint 1", "Edit");
		fill("Goal", "Mine");
		stored[0] = { ...stored[0], name: "Theirs", version: 2 } as TrackerSprint;
		apiMock.updateTrackerSprint.mockRejectedValueOnce(
			refusal(409, "stale", "version_conflict"),
		);
		fireEvent.click(button("Save changes"));
		await screen.findByText(/Someone else changed this sprint first/);
		await waitFor(() =>
			expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe(
				"Theirs",
			),
		);
		fireEvent.click(button("Save changes"));
		await waitFor(() =>
			expect(apiMock.updateTrackerSprint).toHaveBeenLastCalledWith(7, 61, {
				version: 2,
				goal: "Mine",
			}),
		);
	});

	it("says why when a refused save finds the sprint ended", async () => {
		await open();
		pick("Sprint 1", "Edit");
		fill("Goal", "Mine");
		stored[0] = { ...stored[0], state: "ended" } as TrackerSprint;
		apiMock.updateTrackerSprint.mockRejectedValueOnce(
			refusal(409, "This sprint has ended.", "sprint_ended"),
		);
		fireEvent.click(button("Save changes"));
		await waitFor(() =>
			expect(showToast).toHaveBeenCalledWith("This sprint has ended.", "error"),
		);
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(document.activeElement).toBe(button("New sprint"));
	});

	it("closes the form when someone else removes the sprint", async () => {
		const { reload } = await open();
		pick("Sprint 1", "Edit");
		stored = [];
		await reload();
		expect(showToast).toHaveBeenCalledExactlyOnceWith(
			"This sprint is no longer available.",
			"error",
		);
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("closes an edit when planning is turned off, before the list answers", async () => {
		const { reload } = await open();
		pick("Sprint 1", "Edit");
		apiMock.listTrackerSprints.mockReturnValue(new Promise(() => {}));
		await reload({ sprintsEnabled: false });
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(showToast.mock.calls).toEqual([
			["Sprint planning is off for this project.", "error"],
		]);
	});

	it("closes the form when planning is turned off", async () => {
		const { reload } = await open();
		fireEvent.click(button("New sprint"));
		await reload({ sprintsEnabled: false });
		expect(showToast).toHaveBeenCalledExactlyOnceWith(
			"Sprint planning is off for this project.",
			"error",
		);
		await reload({ sprintsEnabled: true });
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("locks the start date of a running sprint and offers no delete", async () => {
		stored[0] = { ...stored[0], state: "running" } as TrackerSprint;
		await open();
		const offered = actions("Sprint 1");
		expect(offered.map((el) => el.textContent)).toEqual(["Edit"]);
		fireEvent.click(offered[0]);
		const start = screen.getByLabelText("Start date") as HTMLInputElement;
		expect(start.readOnly).toBe(true);
		fill("End date", "");
		fireEvent.click(button("Save changes"));
		expect(
			screen.getByText("A running sprint needs an end date."),
		).toBeTruthy();
		expect(apiMock.updateTrackerSprint).not.toHaveBeenCalled();
	});

	it("starts a sprint at once, says so and loads its Tasks again (S3.1)", async () => {
		await open();
		const start = button("Start Sprint 1");
		start.focus();
		fireEvent.click(start);
		fireEvent.click(start);
		await screen.findByText("Running");
		expect(apiMock.startTrackerSprint.mock.calls).toEqual([[7, 61, 1]]);
		expect(showToast.mock.calls).toEqual([["Sprint 1 started.", "success"]]);
		expect(onReload).toHaveBeenCalledTimes(1);
		expect(document.activeElement?.textContent).toBe("Sprint 1");
		// One at a time.
		expect(screen.queryByRole("button", { name: /^Start/ })).toBeNull();
	});

	it.each([
		[
			"without dates",
			refusal(400, "Set a start and an end date first."),
			"Set a start and an end date first.",
		],
		[
			"while another one runs",
			refusal(409, "Another sprint is running.", "another_running"),
			"Another sprint is running.",
		],
		[
			"after someone changed it",
			refusal(409, "x", "version_conflict"),
			"Someone else changed this sprint first. This is the latest version.",
		],
		[
			"that is gone",
			refusal(404, "Not found"),
			"This sprint is no longer available.",
		],
		[
			"without a connection",
			new TypeError("failed"),
			"Couldn't start the sprint. Check your connection and try again.",
		],
	])("says why it cannot start a sprint %s", async (_name, error, text) => {
		apiMock.startTrackerSprint.mockRejectedValueOnce(error);
		await open();
		button("Start Sprint 1").focus();
		await act(async () => void fireEvent.click(button("Start Sprint 1")));
		expect(showToast.mock.calls).toEqual([[text, "error"]]);
		expect(onReload).not.toHaveBeenCalled();
		const again = button("Start Sprint 1");
		expect(document.activeElement).toBe(again);
		expect(again.getAttribute("aria-disabled")).toBe("false");
	});

	it("opens the actions with the keyboard and gives the focus back", async () => {
		await open();
		const more = button("More actions for Sprint 1");
		const [edit, remove] = actions("Sprint 1");
		await waitFor(() => expect(document.activeElement).toBe(edit));
		fireEvent.keyDown(edit, { key: "ArrowDown" });
		expect(document.activeElement).toBe(remove);
		fireEvent.click(remove);
		fireEvent.click(
			dialog("Delete Sprint 1").getByRole("button", { name: "Cancel" }),
		);
		await waitFor(() => expect(document.activeElement).toBe(more));
	});

	it("keeps the focus when a sprint goes away under its open menu", async () => {
		const main = document.createElement("main");
		main.id = "main-content";
		main.tabIndex = -1;
		document.body.append(main);
		const { reload } = await open();
		const [edit] = actions("Sprint 1");
		await waitFor(() => expect(document.activeElement).toBe(edit));
		stored = stored.filter(({ id }) => id !== 61);
		await reload();
		expect(screen.queryByRole("menu")).toBeNull();
		await waitFor(() => expect(document.activeElement).toBe(main));
		main.remove();
	});

	it("keeps the focus in an open menu that loses the focused entry", async () => {
		const { reload } = await open();
		const [edit, remove] = actions("Sprint 1");
		await waitFor(() => expect(document.activeElement).toBe(edit));
		fireEvent.keyDown(edit, { key: "ArrowDown" });
		expect(document.activeElement).toBe(remove);
		stored[0] = { ...stored[0], state: "running", version: 2 };
		await reload();
		expect(remove.isConnected).toBe(false);
		expect(document.activeElement).toBe(edit);
	});

	it("makes only the next start the main action", async () => {
		await open();
		const primary = (name: string) =>
			button(name).className.includes("bg-action");
		expect(primary("Start Sprint 1")).toBe(true);
		expect(primary("Start Sprint 2")).toBe(false);
	});

	it("names a running sprint past its end as overdue (S9.1)", async () => {
		stored[0] = { ...stored[0], state: "running", overdue: true };
		await open();
		const running = within(screen.getByRole("region", { name: "Sprint 1" }));
		expect(running.getByText("Running")).toBeTruthy();
		expect(running.getByText("Overdue")).toBeTruthy();
		expect(screen.getAllByText(/^(Running|Overdue)$/)).toHaveLength(2);
	});

	it("deletes the only sprint once, even when the reload fails", async () => {
		stored = [makeSprint({ id: 61 })];
		const { reload } = await open();
		pick("Sprint 1", "Delete");
		stored[0] = { ...stored[0], version: 2 } as TrackerSprint;
		await reload();
		const confirm = dialog("Delete Sprint 1").getByRole("button", {
			name: "Delete",
		});
		apiMock.listTrackerSprints.mockRejectedValue(new Error("offline"));
		fireEvent.click(confirm);
		fireEvent.click(confirm);
		await waitFor(() =>
			expect(screen.queryByRole("region", { name: "Sprint 1" })).toBeNull(),
		);
		// The version from when the question opened, not the reloaded one.
		expect(apiMock.deleteTrackerSprint).toHaveBeenCalledExactlyOnceWith(
			7,
			61,
			1,
		);
		expect(document.activeElement).toBe(button("New sprint"));
	});

	it("tells why a delete was refused", async () => {
		await open();
		apiMock.deleteTrackerSprint.mockRejectedValueOnce(
			refusal(409, "A running sprint cannot be deleted.", "sprint_running"),
		);
		pick("Sprint 1", "Delete");
		fireEvent.click(
			dialog("Delete Sprint 1").getByRole("button", { name: "Delete" }),
		);
		await waitFor(() =>
			expect(showToast).toHaveBeenCalledWith(
				"A running sprint cannot be deleted.",
				"error",
			),
		);
		expect(screen.getByRole("region", { name: "Sprint 1" })).toBeTruthy();
	});

	it("shows other members the sprints without the five actions (S1.7)", async () => {
		stored[0] = { ...stored[0], state: "running" };
		await open({ ...managed, canManage: false });
		expect(screen.getByRole("region", { name: "Sprint 1" })).toBeTruthy();
		expect(
			screen
				.getAllByRole("button")
				.map((el) => el.getAttribute("aria-label") ?? el.textContent)
				.filter((name) =>
					/new sprint|edit|delete|start|end|more/i.test(name ?? ""),
				),
		).toEqual([]);
		cleanup();
		stored[0] = { ...stored[0], state: "planned" };
		await open({ ...managed, canManage: false });
		expect(screen.queryByRole("button", { name: /^Start/ })).toBeNull();
	});

	it("keeps the Epic filter when the sprints fail to load, and tries again", async () => {
		apiMock.listTrackerSprints.mockRejectedValueOnce(new Error("offline"));
		await open();
		expect(button("Filter by epic: All epics")).toBeTruthy();
		expect(screen.queryByRole("region", { name: "No sprint" })).toBeNull();
		fireEvent.click(button("Try again to load the sprints"));
		await screen.findByRole("region", { name: "Sprint 1" });
	});
});

describe("sprint planning switched elsewhere (#622)", () => {
	let main: HTMLElement;
	beforeEach(() => {
		main = document.createElement("main");
		main.id = "main-content";
		main.tabIndex = -1;
		document.body.append(main);
		items = [
			makeWorkItem({
				id: 5,
				key: "CA-5",
				projectId: 1,
				status: backlogStatus,
			}),
		];
	});
	afterEach(() => main.remove());

	const off = { ...managed, sprintsEnabled: false };
	const openTasks = () =>
		screen.getByRole("heading", { name: "Open tasks", level: 3 });

	it("moves lost focus to the page when switched on", async () => {
		const { reload } = await open(off);
		const add = button("Add task to Open tasks");
		add.focus();
		await reload({ sprintsEnabled: true });
		expect(add.isConnected).toBe(false);
		expect(document.activeElement).toBe(main);
	});

	it.each([
		["New sprint", () => button("New sprint")],
		["a sprint's menu button", () => button("More actions for Sprint 1")],
		["a task link", () => screen.getByRole("link", { name: /CA-5/ })],
	])("moves focus from %s to the first group when switched off", async (_what, find) => {
		const { reload } = await open();
		const control = find();
		control.focus();
		await reload({ sprintsEnabled: false });
		expect(control.isConnected).toBe(false);
		expect(document.activeElement).toBe(openTasks());
	});

	it("keeps focus on the view when switched off under an open menu", async () => {
		const { reload } = await open();
		const [edit] = actions("Sprint 1");
		await waitFor(() => expect(document.activeElement).toBe(edit));
		await reload({ sprintsEnabled: false });
		expect(document.activeElement).toBe(openTasks());
	});

	it.each([
		["on", off, true],
		["off", managed, false],
	])("leaves other focus alone when switched %s", async (_way, project, sprintsEnabled) => {
		const { reload } = await open(project);
		const stays = button("New epic");
		stays.focus();
		await reload({ sprintsEnabled });
		expect(document.activeElement).toBe(stays);
		stays.blur();
		await reload({ sprintsEnabled: !sprintsEnabled });
		expect(document.activeElement).toBe(document.body);
	});
});

describe("asking for estimates (#410)", () => {
	const estimating = { ...managed, timeEstimatesEnabled: true };
	const task = (id: number, more: Partial<WorkItem> = {}) =>
		makeWorkItem({
			id,
			key: `CA-${id}`,
			projectId: 1,
			sprintId: 61,
			status: backlogStatus,
			estimate: { minutes: null, missing: 1 },
			...more,
		});
	const name = "More actions for Sprint 1";
	/** Opens the menu, which only managers have. */
	const offered = () =>
		screen.queryByRole("button", { name }) !== null &&
		actions("Sprint 1").some((el) => el.textContent === "Ask for estimates");

	beforeEach(() => {
		items = [task(1)];
		apiMock.listAskablePeople.mockResolvedValue({
			people: [{ id: 4, displayName: "Budi", missing: 1, asked: 0 }],
		});
	});

	it("asks for the sprint, also when it ends meanwhile", async () => {
		const { reload } = await open(estimating);
		expect(actions("Sprint 2").map((el) => el.textContent)).toEqual([
			"Edit",
			"Delete",
		]);
		pick("Sprint 1", "Ask for estimates");
		await screen.findByRole("checkbox", { name: "Budi" });
		stored = stored.filter(({ id }) => id !== 61);
		apiMock.askForEstimates.mockRejectedValue(refusal(404, "Not found"));
		await reload({ version: 2 });
		await waitFor(() =>
			expect(screen.queryByRole("button", { name })).toBeNull(),
		);
		fireEvent.click(button("Ask"));
		await screen.findByText("Not found");
		expect(apiMock.askForEstimates).toHaveBeenCalledWith(
			7,
			{ sprintId: 61 },
			{ userIds: [4], dueDate: null },
		);
		fireEvent.click(button("Cancel"));
		await waitFor(() =>
			expect(document.activeElement).toBe(button("New sprint")),
		);
	});

	it.each<[string, Partial<TrackerProject>, () => WorkItem[]]>([
		["members", { canManage: false }, () => [task(1)]],
		[
			"a project without estimates",
			{ timeEstimatesEnabled: false },
			() => [task(1)],
		],
		[
			"a sprint that is estimated",
			{},
			() => [task(1, { estimate: { minutes: 0, missing: 0 } })],
		],
		[
			"closed tasks",
			{},
			() => [task(1, { status: { ...backlogStatus, category: "completed" } })],
		],
	])("is not offered for %s", async (_what, project, make) => {
		items = make();
		await open({ ...estimating, ...project });
		expect(offered()).toBe(false);
	});

	it("closes with sprint planning", async () => {
		const { reload } = await open(estimating);
		pick("Sprint 1", "Ask for estimates");
		await reload({ sprintsEnabled: false });
		expect(screen.queryByRole("dialog")).toBeNull();
		await reload({ sprintsEnabled: true });
		expect(screen.queryByRole("dialog")).toBeNull();
	});
});

describe("starting while estimates are asked for (#410)", () => {
	const estimating = { ...managed, timeEstimatesEnabled: true };
	const people = (...list: [string, number][]) =>
		apiMock.listAskablePeople.mockResolvedValue({
			people: list.map(([displayName, asked], id) => ({
				id,
				displayName,
				missing: 2,
				asked,
			})),
		});
	const start = async () => {
		const opener = button("Start Sprint 1");
		opener.focus();
		await act(async () => {
			fireEvent.click(opener);
			fireEvent.click(opener);
		});
	};

	it("says whose answers are missing, and starts anyway (E5.8)", async () => {
		people(["Budi", 1], ["Citra", 0], ["Maya", 2]);
		await open(estimating);
		await start();
		expect(apiMock.listAskablePeople.mock.calls).toEqual([
			[7, { sprintId: 61 }],
		]);
		dialog("Start Sprint 1?").getByText(/^Budi and Maya were asked/);
		expect(apiMock.startTrackerSprint).not.toHaveBeenCalled();
		fireEvent.click(button("Cancel"));
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(document.activeElement).toBe(button("Start Sprint 1"));

		await start();
		await act(async () => fireEvent.click(button("Start anyway")));
		expect(apiMock.startTrackerSprint).toHaveBeenCalledTimes(1);
		await waitFor(() =>
			expect(document.activeElement).toBe(
				screen.getByRole("heading", { name: "Sprint 1" }),
			),
		);
	});

	it.each<[string, () => void]>([
		["nobody was asked", () => people(["Budi", 0])],
		[
			"the check fails",
			() => apiMock.listAskablePeople.mockRejectedValue(new TypeError("x")),
		],
	])("starts at once when %s", async (_what, prepare) => {
		prepare();
		await open(estimating);
		await start();
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(apiMock.startTrackerSprint).toHaveBeenCalledTimes(1);
	});

	it("does not check without estimates, and forgets with planning", async () => {
		await open(managed);
		await start();
		expect(apiMock.listAskablePeople).not.toHaveBeenCalled();
		cleanup();
		stored = [makeSprint({ id: 61, number: 1 })];
		people(["Budi", 1]);
		const { reload } = await open(estimating);
		await start();
		await reload({ sprintsEnabled: false });
		expect(screen.queryByRole("dialog")).toBeNull();
		await reload({ sprintsEnabled: true });
		expect(screen.queryByRole("dialog")).toBeNull();
		await start();
		dialog("Start Sprint 1?");
	});
});

describe("the report on Planning", () => {
	it("is asked for the running sprint only", async () => {
		stored = [
			makeSprint({
				id: 61,
				state: "running",
				startDate: "2026-12-28",
				endDate: "2027-01-08",
			}),
			makeSprint({ id: 62, number: 2 }),
		];
		apiMock.getSprintBurndown.mockResolvedValue(taskBurndown);
		await open();
		expect(apiMock.getSprintProgress).not.toHaveBeenCalled();
		await act(async () => void fireEvent.click(button("Sprint progress")));
		expect(apiMock.getSprintProgress.mock.calls).toEqual([[7, 61]]);
		expect(
			screen.queryByRole("button", { name: "Burndown of Sprint 2" }),
		).toBeNull();
		await act(async () => void fireEvent.click(button("Burndown of Sprint 1")));
		expect(apiMock.getSprintBurndown.mock.calls).toEqual([[7, 61]]);
		expect(await screen.findByText(/today/)).toBeTruthy();
	});
});

it("puts running first and leaves upcoming sprints in order before Backlog", async () => {
	stored.splice(1, 0, makeSprint({ id: 63, number: 3, state: "running" }));
	await open();
	const list = within(screen.getByRole("region", { name: "Sprints" }));
	expect(
		list.getAllByRole("heading", { level: 3 }).map((h) => h.textContent),
	).toEqual(["Sprint 3", "Sprint 1", "Sprint 2"]);
	expect(list.getAllByText("Upcoming")).toHaveLength(2);
	fireEvent.click(list.getByText("Add unscheduled task"));
	expect(list.queryByText("Backlog")).toBeNull();
});

it("distinguishes a project with only ended sprints", async () => {
	stored = [makeSprint({ id: 61, number: 1, state: "ended" })];
	await open();
	screen.getByText(/No active sprint/);
});

it("introduces the first sprint on a new project", async () => {
	stored = [];
	await open();
	screen.getByText(/No sprints yet/);
});
