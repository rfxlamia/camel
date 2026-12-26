import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TrackerEpic, TrackerVocabulary, WorkItem } from "../../types";

vi.mock("../../api", async () =>
	(await import("../../shared/apiMock.test-support")).apiModuleMock(),
);
const showToast = vi.fn();
const onAddTask = vi.fn();
vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({ user: { id: 3 }, activeWorkspaceId: 7 }),
}));
vi.mock("../../shared/ToastContext", () => ({
	useShowToast: () => showToast,
}));

import { ApiError } from "../../api";
import { apiMock, resetApiMock } from "../../shared/apiMock.test-support";
import { DataRouter } from "../../shared/dataRouter.test-support";
import {
	makeEpic,
	makePhase,
	makeProject,
	makeWorkItem,
} from "../../shared/trackerFixtures.test-support";
import { TrackerPlanningPanel } from "./TrackerPlanningPanel";
import { useProjectEpics } from "./useProjectEpics";
import { useProjectSprints } from "./useProjectSprints";

const status = (
	id: number,
	name: string,
	category: TrackerVocabulary["category"],
): TrackerVocabulary => ({
	id,
	kind: "status",
	name,
	position: id,
	colour: "#888",
	category,
});
const todo = status(1, "Todo", "backlog");
const done = status(2, "Done", "completed");
const canceled = status(3, "Canceled", "canceled");
const statuses = [todo, done, canceled];

const project = makeProject({
	id: 1,
	phases: [makePhase({ id: 9, name: "Design" })],
});

const task = (
	id: number,
	itemStatus: TrackerVocabulary,
	overrides: Partial<WorkItem> = {},
) =>
	makeWorkItem({
		id,
		key: `CA-${id}`,
		title: `Task ${id}`,
		status: itemStatus,
		projectId: 1,
		phaseId: null,
		epicId: 40,
		...overrides,
	});

function Harness({ items }: { items: WorkItem[] }) {
	const epics = useProjectEpics(7, project);
	const sprints = useProjectSprints(7, project);
	return (
		<TrackerPlanningPanel
			workspaceId={7}
			project={project}
			projects={[]}
			items={items}
			onMoveTask={vi.fn()}
			onReload={vi.fn()}
			itemsByPhase={
				new Map(
					[null, 9].map((id) => [id, items.filter((i) => i.phaseId === id)]),
				)
			}
			statuses={statuses}
			epics={epics}
			projectSprints={sprints}
			onAddTask={onAddTask}
		/>
	);
}

let stored: TrackerEpic[];

async function open(items: WorkItem[] = []) {
	render(<Harness items={items} />, { wrapper: DataRouter });
	return within(await screen.findByRole("region", { name: /^CA-40/ }));
}

const stateField = (epic: ReturnType<typeof within>) =>
	epic.getByLabelText("State of CA-40") as HTMLSelectElement;
const doneOption = (epic: ReturnType<typeof within>) =>
	epic.getByRole("option", { name: "Done" }) as HTMLOptionElement;

beforeEach(() => {
	stored = [makeEpic({ id: 40, title: "Checkout", description: "Old text" })];
	apiMock.listTrackerEpics.mockImplementation(async () => ({
		epics: [...stored],
	}));
});
afterEach(() => {
	cleanup();
	resetApiMock();
	showToast.mockReset();
});

describe("TrackerPlanningPanel progress", () => {
	it.each([
		[
			"completed over open",
			[task(1, done), task(2, todo), task(3, todo)],
			"33%",
		],
		[
			"canceled tasks out of the scope",
			[task(1, done), task(2, canceled), task(3, todo)],
			"50%",
		],
		[
			"tasks of other Epics",
			[task(1, done), task(2, todo, { epicId: 41 })],
			"100%",
		],
	])("counts %s", async (_name, items, percent) => {
		const epic = await open(items);
		expect(epic.getByText(percent)).toBeTruthy();
		expect(doneOption(epic).disabled).toBe(false);
	});

	it.each([
		["without tasks", [], "No tasks"],
		[
			"with only canceled tasks",
			[task(1, canceled), task(2, canceled)],
			"No active work",
		],
	])("shows no percentage and offers no completion %s", async (_name, items, label) => {
		const epic = await open(items);
		expect(epic.getByText(label)).toBeTruthy();
		expect(epic.queryByRole("progressbar")).toBeNull();
		expect(epic.queryByText(/%/)).toBeNull();
		expect(doneOption(epic).disabled).toBe(true);
	});
});

describe("TrackerPlanningPanel Epic", () => {
	it("opens to its description and its tasks with phase and status", async () => {
		const epic = await open([
			task(1, todo),
			task(2, done, { phaseId: 9 }),
			task(3, todo, { epicId: null }),
		]);
		expect(epic.queryByText("Old text")).toBeNull();
		fireEvent.click(epic.getByRole("button", { name: /Checkout/ }));
		expect(epic.getByText("Old text")).toBeTruthy();
		const rows = epic.getAllByRole("link");
		expect(rows.map((row) => row.getAttribute("href"))).toEqual([
			"/tracker/CA-2",
			"/tracker/CA-1",
		]);
		expect(rows[0].textContent).toContain("Design");
		expect(rows[0].textContent).toContain("Done");
		expect(rows[1].textContent).toContain("No phase");
		expect(rows[1].textContent).toContain("Todo");
	});

	it("adds a task to an Epic, but not to a Done one", async () => {
		stored = [makeEpic({ id: 40 }), makeEpic({ id: 41, state: "done" })];
		await open();
		for (const name of [/^CA-40/, /^CA-41/])
			fireEvent.click(screen.getByRole("button", { name }));
		fireEvent.click(screen.getByRole("button", { name: "Add task to CA-40" }));
		expect(onAddTask).toHaveBeenCalledWith(null, 40);
		expect(
			screen.queryByRole("button", { name: "Add task to CA-41" }),
		).toBeNull();
	});

	it("says nothing is there only after the first answer", async () => {
		let answer: (value: { epics: TrackerEpic[] }) => void = () => {};
		apiMock.listTrackerEpics.mockReturnValueOnce(
			new Promise((resolve) => {
				answer = resolve;
			}),
		);
		render(<Harness items={[]} />, { wrapper: DataRouter });
		expect(screen.getByText("Loading…")).toBeTruthy();
		expect(screen.queryByText("Clean slate")).toBeNull();
		answer({ epics: [] });
		await screen.findByText("Clean slate");
	});

	it("offers another try when the Epics cannot be loaded", async () => {
		apiMock.listTrackerEpics.mockRejectedValueOnce(new Error("offline"));
		render(<Harness items={[]} />, { wrapper: DataRouter });
		fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
		await screen.findByRole("region", { name: /Checkout/ });
		expect(screen.queryByRole("alert")).toBeNull();
	});
});

describe("TrackerPlanningPanel state", () => {
	it("saves the picked state with the shown version", async () => {
		apiMock.updateTrackerEpic.mockImplementation(async () => {
			stored = [{ ...stored[0], state: "done", version: 2 }];
			return stored[0];
		});
		const epic = await open([task(1, done)]);
		fireEvent.change(stateField(epic), { target: { value: "done" } });
		await waitFor(() => expect(stateField(epic).value).toBe("done"));
		expect(apiMock.updateTrackerEpic).toHaveBeenCalledWith(7, 40, {
			version: 1,
			state: "done",
		});
		expect(showToast).not.toHaveBeenCalled();
	});

	it("shows the server's reason and keeps the state when Done is refused", async () => {
		apiMock.updateTrackerEpic.mockRejectedValue(
			new ApiError(
				"Finish or cancel this Epic's 1 open task first.",
				409,
				"epic_has_open_tasks",
			),
		);
		const epic = await open([task(1, done), task(2, todo)]);
		fireEvent.change(stateField(epic), { target: { value: "done" } });
		await waitFor(() =>
			expect(showToast).toHaveBeenCalledWith(
				"Finish or cancel this Epic's 1 open task first.",
				"error",
			),
		);
		expect(stateField(epic).value).toBe("planned");
	});

	it("shows the latest version after a conflict", async () => {
		apiMock.updateTrackerEpic.mockImplementation(async () => {
			stored = [{ ...stored[0], state: "canceled", version: 2 }];
			throw new ApiError("stale", 409, "version_conflict");
		});
		const epic = await open([task(1, todo)]);
		fireEvent.change(stateField(epic), { target: { value: "in_progress" } });
		await waitFor(() => expect(stateField(epic).value).toBe("canceled"));
		expect(showToast).toHaveBeenCalledWith(
			"Someone else changed this Epic first. This is the latest version.",
			"error",
		);
	});
});

describe("TrackerPlanningPanel details", () => {
	async function details() {
		const epic = await open();
		fireEvent.click(epic.getByRole("button", { name: /Checkout/ }));
		const opener = epic.getByRole("button", { name: "Open details of CA-40" });
		fireEvent.click(opener);
		await screen.findByRole("dialog", { name: "CA-40" });
		return opener;
	}

	it("saves in the drawer, shows it in the list and gives the focus back", async () => {
		apiMock.updateTrackerEpic.mockImplementation(
			async (_ws, _id, { version, ...changes }) => {
				stored = [{ ...stored[0], ...changes, version: version + 1 }];
				return stored[0];
			},
		);
		const opener = await details();
		fireEvent.change(screen.getByLabelText("Title"), {
			target: { value: "Fast checkout" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Close" }));
		await screen.findByRole("region", { name: "CA-40 Fast checkout" });
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		expect(apiMock.updateTrackerEpic).toHaveBeenCalledWith(7, 40, {
			version: 1,
			title: "Fast checkout",
		});
		expect(document.activeElement).toBe(opener);
	});

	it("starts a new task in the Epic of the drawer", async () => {
		await details();
		fireEvent.click(
			within(screen.getByRole("dialog")).getByRole("button", {
				name: "Add task",
			}),
		);
		await waitFor(() => expect(onAddTask).toHaveBeenCalledWith(null, 40));
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("closes and says so when the Epic has left the project", async () => {
		await details();
		stored = [];
		apiMock.updateTrackerEpic.mockRejectedValue(
			new ApiError("Epic not found", 404),
		);
		fireEvent.change(screen.getByLabelText("State"), {
			target: { value: "in_progress" },
		});
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		expect(showToast.mock.calls).toEqual([
			["That epic is no longer in this project."],
		]);
	});
});

describe("TrackerPlanningPanel Epic filter (#602)", () => {
	const trigger = () => screen.getByRole("button", { name: /^Filter by epic/ });
	const click = (name: string) =>
		fireEvent.click(screen.getByRole("button", { name }));
	const offline = () =>
		apiMock.updateTrackerEpic.mockRejectedValue(new Error("offline"));
	beforeEach(() => {
		localStorage.clear();
		stored.push(makeEpic({ id: 41, title: "Dark theme", state: "done" }));
	});

	async function manage() {
		await open([task(1, done), task(2, todo)]);
		fireEvent.click(trigger());
		fireEvent.click(
			await screen.findByRole("button", { name: "Manage epics" }),
		);
		return within(await screen.findByRole("dialog", { name: "Manage epics" }));
	}
	const type = (value: string) =>
		fireEvent.change(screen.getByLabelText("Title"), { target: { value } });

	it("lists all Epics with state and progress, and searches them", async () => {
		const list = await manage();
		expect(list.getAllByRole("listitem").map((row) => row.textContent)).toEqual(
			["CheckoutCA-40Planned1 of 2 tasks", "Dark themeCA-41DoneNo tasks yet"],
		);
		fireEvent.change(list.getByLabelText("Search epics"), {
			target: { value: "ca-41" },
		});
		expect(list.getAllByRole("listitem")).toHaveLength(1);
	});

	it("moves between the Epics of the list with the arrow keys", async () => {
		const list = await manage();
		const search = list.getByLabelText("Search epics");
		const press = (key: string) =>
			fireEvent.keyDown(document.activeElement as Element, { key });
		expect(document.activeElement).toBe(search);
		press("ArrowDown");
		press("ArrowDown");
		expect(document.activeElement?.textContent).toContain("Dark theme");
		press("Home");
		expect(document.activeElement?.textContent).toContain("Checkout");
		press("ArrowUp");
		expect(document.activeElement).toBe(search);
	});

	it("opens an Epic from the list and comes back to it", async () => {
		const list = await manage();
		fireEvent.click(list.getByRole("button", { name: /^Checkout/ }));
		await screen.findByRole("dialog", { name: "CA-40" });
		click("Back to all epics");
		await screen.findByRole("dialog", { name: "Manage epics" });
		expect(document.activeElement?.textContent).toContain("Checkout");
		click("Close");
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(document.activeElement).toBe(trigger());
	});

	it("asks before Back to the list drops a text", async () => {
		const list = await manage();
		fireEvent.click(list.getByRole("button", { name: /^Checkout/ }));
		await screen.findByRole("dialog", { name: "CA-40" });
		offline();
		type("Fast checkout");
		click("Back to all epics");
		await screen.findByRole("dialog", { name: "Leave with unsaved changes?" });
		expect(screen.queryByRole("dialog", { name: "Manage epics" })).toBeNull();
	});

	it("saves, closes and filters on Show in Planning", async () => {
		apiMock.updateTrackerEpic.mockImplementation(
			async (_ws, _id, { version, ...changes }) => {
				stored = [
					{ ...stored[0], ...changes, version: version + 1 },
					stored[1],
				];
				return stored[0];
			},
		);
		const epic = await open();
		fireEvent.click(epic.getByRole("button", { name: /Checkout/ }));
		fireEvent.click(epic.getByRole("button", { name: /^Open details/ }));
		await screen.findByRole("dialog", { name: "CA-40" });
		type("Fast checkout");
		click("Show in Planning");
		await waitFor(() => expect(trigger().textContent).toBe("Fast checkout"));
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("filters after Discard changes too", async () => {
		const epic = await open();
		fireEvent.click(epic.getByRole("button", { name: /Checkout/ }));
		fireEvent.click(epic.getByRole("button", { name: /^Open details/ }));
		await screen.findByRole("dialog", { name: "CA-40" });
		offline();
		type("Fast checkout");
		click("Show in Planning");
		await screen.findByRole("dialog", { name: "Leave with unsaved changes?" });
		expect(trigger().textContent).toBe("All epics");
		click("Discard changes");
		await waitFor(() => expect(trigger().textContent).toBe("Checkout"));
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("gives the focus back to the trigger after New epic from the picker", async () => {
		await open();
		fireEvent.click(trigger());
		const picker = within(
			await screen.findByRole("dialog", { name: "Filter by epic" }),
		);
		fireEvent.click(picker.getByRole("button", { name: "New epic" }));
		await screen.findByRole("dialog", { name: "New epic" });
		click("Close");
		expect(document.activeElement).toBe(trigger());
	});
});
