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
import { openTaskKey } from "../../shared/taskLink";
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

const trigger = () => screen.getByRole("button", { name: /^Filter by epic/ });
const click = (name: string) =>
	fireEvent.click(screen.getByRole("button", { name }));
const open = (items: WorkItem[] = [], url = "/") =>
	render(<Harness items={items} />, {
		wrapper: ({ children }) => (
			<DataRouter initialEntries={[url]}>{children}</DataRouter>
		),
	});
/** Opens the drawer of CA-40 from the filter's list. */
async function details() {
	fireEvent.click(trigger());
	fireEvent.click(
		await screen.findByRole("button", { name: "Open details of CA-40" }),
	);
	return within(await screen.findByRole("dialog", { name: "CA-40" }));
}
const tasks = () =>
	within(screen.getByRole("region", { name: "Open tasks" }))
		.queryAllByRole("link")
		.map((link) => openTaskKey(link.getAttribute("href")?.split("?")[1] ?? ""));

beforeEach(() => {
	stored = [makeEpic({ id: 40, title: "Checkout", description: "Old text" })];
	apiMock.getWorkspaceMembers.mockResolvedValue({
		members: [{ userId: 5, username: "maya", displayName: "Maya" }],
	});
	apiMock.listTrackerEpics.mockImplementation(async () => ({
		epics: [...stored],
	}));
});
afterEach(() => {
	cleanup();
	resetApiMock();
	showToast.mockReset();
	onAddTask.mockReset();
	localStorage.clear();
});

describe("Planning without sprints (#602)", () => {
	const listed = [
		task(1, todo),
		task(2, todo, { phaseId: 9 }),
		task(3, done),
		task(4, canceled),
		task(5, todo, { epicId: null, sprintId: 61 }),
		task(6, todo, { parent: { id: 1, key: "CA-1", title: "Task 1" } }),
	];

	it("lists every open Task in the List's order, also of a hidden sprint", async () => {
		open(listed);
		expect(tasks()).toEqual(["CA-2", "CA-1", "CA-5"]);
		screen.getByText("3 tasks");
		// The task list still contains only the two matching rows.
		await waitFor(() =>
			expect(
				within(screen.getByRole("region", { name: "Open tasks" })).getAllByText(
					"Checkout",
				),
			).toHaveLength(2),
		);
		expect(screen.queryByRole("region", { name: /CA-40/ })).toBeNull();
	});

	it("offers no way to order or move a Task", () => {
		open(listed);
		expect(
			screen.queryByRole("button", { name: /^(Reorder|Move)/ }),
		).toBeNull();
	});

	it("closes and opens", () => {
		open(listed);
		click("Tasks of Open tasks");
		expect(tasks()).toEqual([]);
		screen.getByText("3 tasks");
		click("Tasks of Open tasks");
		expect(tasks()).toHaveLength(3);
	});

	it("follows the filter, and starts a Task in its Epic", async () => {
		open(listed, "/?epic=40");
		await waitFor(() => expect(trigger().textContent).toBe("Checkout"));
		expect(tasks()).toEqual(["CA-2", "CA-1"]);
		screen.getByText("2 of 3 tasks");
		click("Add task to Open tasks");
		expect(onAddTask).toHaveBeenCalledExactlyOnceWith(null, 40);
	});

	it("clears a filter that leaves nothing, and keeps the focus", async () => {
		open([task(1, todo, { epicId: null })], "/?epic=40");
		await waitFor(() => expect(trigger().textContent).toBe("Checkout"));
		screen.getByText("No matching tasks");
		click("Clear filters");
		await waitFor(() => expect(tasks()).toEqual(["CA-1"]));
		expect(document.activeElement?.textContent).toBe("Open tasks");
	});

	it("says what goes here while there is none", () => {
		open();
		screen.getByText("Open tasks of this project show up here.");
	});
});

describe("status and assignee filter (#602)", () => {
	const budi = { id: 6, username: "budi", displayName: "Budi" };
	const listed = [
		task(1, todo),
		task(2, todo, { assignees: [budi] }),
		task(3, todo, { epicId: null }),
		task(4, done),
	].map((item) => (item.id === 2 ? item : { ...item, assignees: [] }));
	// A Subtask has no row here, so whoever has only that is not offered.
	listed.push(
		task(5, todo, {
			parent: { id: 1, key: "CA-1", title: "Task 1" },
			assignees: [{ id: 8, username: "zed", displayName: "Zed" }],
		}),
	);
	const button = () => screen.getByRole("button", { name: /^Filter(,|$)/ });
	const box = (name: string) => screen.getByRole("checkbox", { name });
	async function openFilter(url = "/") {
		open(listed, url);
		fireEvent.click(button());
		await waitFor(() => expect(document.activeElement).toBe(box("Todo")));
	}

	it("lists every status, then nobody, members and other assignees", async () => {
		await openFilter();
		await screen.findByRole("checkbox", { name: "Maya" });
		expect(screen.getAllByRole("checkbox")).toEqual(
			["Todo", "Done", "Canceled", "Unassigned", "Budi", "Maya"].map(box),
		);
		screen.getByRole("group", { name: "Status" });
		screen.getByRole("group", { name: "Assignee" });
	});

	it("narrows with the Epic filter and says how many are chosen", async () => {
		await openFilter("/?epic=40");
		fireEvent.click(box("Todo"));
		fireEvent.click(box("Unassigned"));
		expect(tasks()).toEqual(["CA-1"]);
		expect(button().getAttribute("aria-label")).toBe("Filter, 2 chosen");
		screen.getByText("1 of 3 tasks");
	});

	it("leaves the Epic filter alone, and is left alone by it", async () => {
		open(listed, "/?status=1&epic=40");
		await waitFor(() => expect(trigger().textContent).toBe("Checkout"));
		click("Clear epic filter");
		expect(tasks()).toEqual(["CA-1", "CA-2", "CA-3"]);
		expect(button().getAttribute("aria-label")).toBe("Filter, 1 chosen");
		expect(
			screen.queryByRole("button", { name: "Clear epic filter" }),
		).toBeNull();
		fireEvent.click(trigger());
		const all = await screen.findByRole("checkbox", { name: "All epics" });
		expect((all as HTMLInputElement).checked).toBe(true);
	});

	it("clears its own choices and keeps the focus in the panel", async () => {
		await openFilter("/?status=1&assignee=6");
		const clear = screen.getByRole("button", { name: "Clear" });
		clear.focus();
		fireEvent.click(clear);
		expect(button().getAttribute("aria-label")).toBe("Filter");
		expect(tasks()).toEqual(["CA-1", "CA-2", "CA-3"]);
		expect(document.activeElement).toBe(box("Todo"));
	});

	it("gives the focus back on Escape and on Tab past an end", async () => {
		await openFilter();
		fireEvent.keyDown(document.activeElement as Element, { key: "Escape" });
		expect(screen.queryByRole("checkbox")).toBeNull();
		expect(document.activeElement).toBe(button());
		fireEvent.click(button());
		await waitFor(() => expect(document.activeElement).toBe(box("Todo")));
		fireEvent.keyDown(box("Todo"), { key: "Tab" });
		expect(document.activeElement).toBe(box("Todo"));
		fireEvent.keyDown(box("Todo"), { key: "Tab", shiftKey: true });
		expect(screen.queryByRole("checkbox")).toBeNull();
		expect(document.activeElement).toBe(button());
	});

	it("takes all filters off when nothing matches", async () => {
		open(listed, "/?epic=40&status=3&assignee=none");
		await waitFor(() => expect(trigger().textContent).toBe("Checkout"));
		screen.getByText("No tasks match these filters.");
		click("Clear filters");
		expect(tasks()).toEqual(["CA-1", "CA-2", "CA-3"]);
		expect(trigger().textContent).toBe("All epics");
		expect(button().getAttribute("aria-label")).toBe("Filter");
	});

	it("ignores an unknown person, but not while the members are missing", async () => {
		open(listed, "/?assignee=99");
		expect(tasks()).toEqual([]);
		await waitFor(() => expect(tasks()).toHaveLength(3));
		cleanup();
		const warn = vi.spyOn(console, "warn").mockReturnValue();
		apiMock.getWorkspaceMembers.mockRejectedValue(new Error("offline"));
		open(listed, "/?assignee=99");
		await waitFor(() => expect(warn).toHaveBeenCalled());
		expect(tasks()).toEqual([]);
		warn.mockRestore();
	});
});

describe("TrackerPlanningPanel details", () => {
	it("saves in the drawer, shows it in the list and gives the focus back", async () => {
		apiMock.updateTrackerEpic.mockImplementation(
			async (_ws, _id, { version, ...changes }) => {
				stored = [{ ...stored[0], ...changes, version: version + 1 }];
				return stored[0];
			},
		);
		open([task(1, todo)]);
		await details();
		fireEvent.change(screen.getByLabelText("Title"), {
			target: { value: "Fast checkout" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Close" }));
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		within(screen.getByRole("region", { name: "Open tasks" })).getByText(
			"Fast checkout",
		);
		expect(apiMock.updateTrackerEpic).toHaveBeenCalledWith(7, 40, {
			version: 1,
			title: "Fast checkout",
		});
		expect(document.activeElement).toBe(trigger());
	});

	it("moves the Epic in the project's order and shows the new order after the reload", async () => {
		stored = [
			makeEpic({ id: 39, title: "First" }),
			makeEpic({ id: 40, title: "Checkout" }),
		];
		apiMock.updateTrackerEpic.mockImplementation(async (_ws, _id, body) => {
			expect(body).toEqual({ version: 1, afterEpicId: null });
			stored = [
				{ ...stored[1], version: 2 },
				{ ...stored[0], id: 39 },
			];
			return stored[0];
		});
		open();
		await details();
		await screen.findByText("Position 2 of 2");
		fireEvent.click(screen.getByRole("button", { name: "Move CA-40 earlier" }));
		await screen.findByText("Position 1 of 2");
		expect(showToast).not.toHaveBeenCalled();
	});

	it("tells when someone else changed the Epic first while moving it", async () => {
		stored = [
			makeEpic({ id: 39, title: "First" }),
			makeEpic({ id: 40, title: "Checkout" }),
		];
		apiMock.updateTrackerEpic.mockRejectedValue(
			new ApiError("stale", 409, "version_conflict"),
		);
		open();
		await details();
		await screen.findByText("Position 2 of 2");
		fireEvent.click(screen.getByRole("button", { name: "Move CA-40 earlier" }));
		await waitFor(() =>
			expect(showToast).toHaveBeenCalledWith(
				"Someone else changed this Epic first. The list shows the latest order.",
				"error",
			),
		);
		screen.getByText("Position 2 of 2");
	});

	it("opens the drawer from the arrow beside an Epic in the side panel, without filtering, and gives the focus back", async () => {
		open();
		const side = within(
			await screen.findByRole("complementary", { name: "Epics" }),
		);
		const arrow = await side.findByRole("button", {
			name: "Manage epic CA-40",
		});
		fireEvent.click(arrow);
		await screen.findByRole("dialog", { name: "CA-40" });
		expect(
			(
				side.getByRole("button", { name: "Checkout" }) as HTMLElement
			).getAttribute("aria-pressed"),
		).toBe("false");
		fireEvent.click(screen.getByRole("button", { name: "Close" }));
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		await waitFor(() => expect(document.activeElement).toBe(arrow));
	});

	it("still filters by the Epic's own row in the side panel", async () => {
		open();
		const side = within(
			await screen.findByRole("complementary", { name: "Epics" }),
		);
		fireEvent.click(await side.findByRole("button", { name: /^Checkout/ }));
		expect(
			side
				.getByRole("button", { name: /^Checkout/ })
				.getAttribute("aria-pressed"),
		).toBe("true");
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("starts a new task in the Epic of the drawer", async () => {
		open();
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
		open();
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
	const offline = () =>
		apiMock.updateTrackerEpic.mockRejectedValue(new Error("offline"));
	beforeEach(() => {
		stored.push(makeEpic({ id: 41, title: "Dark theme", state: "done" }));
	});

	async function manage() {
		open([task(1, done), task(2, todo)]);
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
		open();
		await details();
		type("Fast checkout");
		click("Show in Planning");
		await waitFor(() => expect(trigger().textContent).toBe("Fast checkout"));
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	it("filters after Discard changes too", async () => {
		open();
		await details();
		offline();
		type("Fast checkout");
		click("Show in Planning");
		await screen.findByRole("dialog", { name: "Leave with unsaved changes?" });
		expect(trigger().textContent).toBe("All epics");
		click("Discard changes");
		await waitFor(() => expect(trigger().textContent).toBe("Checkout"));
		expect(screen.queryByRole("dialog")).toBeNull();
	});

	async function newEpic() {
		open();
		fireEvent.click(trigger());
		const picker = within(
			await screen.findByRole("dialog", { name: "Filter by epic" }),
		);
		fireEvent.click(picker.getByRole("button", { name: "New epic" }));
		await screen.findByRole("dialog", { name: "New epic" });
	}

	it("gives the focus back to the trigger after New epic", async () => {
		await newEpic();
		click("Close");
		expect(document.activeElement).toBe(trigger());
	});

	it("says that an Epic was created and lists it first", async () => {
		apiMock.createTrackerEpic.mockImplementation(async (_ws, _id, body) => {
			const created = makeEpic({ id: 42, ...body });
			stored.push(created);
			return created;
		});
		await newEpic();
		type("Search");
		click("Create epic");
		await waitFor(() =>
			expect(showToast).toHaveBeenCalledWith("CA-42 created", "success"),
		);
		expect(document.activeElement).toBe(trigger());
		fireEvent.click(trigger());
		const [, , first] = await screen.findAllByRole("checkbox");
		expect(first.getAttribute("aria-label")).toContain("Search");
	});
});

it("shares Epic choices with the picker and keeps filters when folded", async () => {
	stored.push(
		...Array.from({ length: 99 }, (_, i) =>
			makeEpic({ id: 100 + i, title: "Epic " + i }),
		),
	);
	open(
		[task(1, todo), task(2, done), task(3, todo, { epicId: null })],
		"/?status=1",
	);
	const panel = within(screen.getByRole("complementary", { name: "Epics" }));
	await panel.findByText("Epic 98");
	panel.getByText("1/2");
	fireEvent.click(panel.getByText("Checkout"));
	expect(trigger().textContent).toBe("Checkout");
	expect(tasks()).toEqual(["CA-1"]);
	click("Collapse epics");
	expect(trigger().textContent).toBe("Checkout");
	click("Expand epics");
	fireEvent.click(panel.getByText("All epics"));
	expect(tasks()).toEqual(["CA-1", "CA-3"]);
	const add = panel.getByRole("button", { name: "New epic" });
	fireEvent.click(add);
	await screen.findByRole("dialog", { name: "New epic" });
	click("Close");
	expect(document.activeElement).toBe(add);
});
