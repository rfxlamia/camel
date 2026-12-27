// Planning a project's Tasks in sprints (#409), against a small fake server.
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
import type { TrackerSprint, WorkItem } from "../../types";

const mockShowToast = vi.hoisted(() => vi.fn());
const onAddTask = vi.fn();

vi.mock("../../api", async () =>
	(await import("../../shared/apiMock.test-support")).apiModuleMock(),
);
vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({ user: { id: 3 }, activeWorkspaceId: 7 }),
}));
vi.mock("../../shared/ToastContext", () => ({
	useShowToast: () => mockShowToast,
}));

import { ApiError } from "../../api";
import { apiMock, resetApiMock } from "../../shared/apiMock.test-support";
import { openTaskKey } from "../../shared/taskLink";
import {
	makeEpic,
	makePhase,
	makeProject,
	makeSprint,
	makeWorkItem,
} from "../../shared/trackerFixtures.test-support";
import { TrackerPlanningPanel } from "./TrackerPlanningPanel";
import { useProjectEpics } from "./useProjectEpics";
import { useProjectSprints } from "./useProjectSprints";
import { useTrackerProjectData } from "./useTrackerProjectData";

const status = (
	id: number,
	name: string,
	category: "backlog" | "completed" | "canceled",
) => ({
	id,
	kind: "status" as const,
	name,
	position: id,
	colour: "oklch(0.7 0.1 200)",
	category,
});
const backlog = status(1, "Backlog", "backlog");
const done = status(3, "Done", "completed");
const task = (id: number, overrides: Partial<WorkItem> = {}) =>
	makeWorkItem({
		id,
		key: `CA-${id}`,
		title: `Task ${id}`,
		status: backlog,
		projectId: 1,
		phaseId: 9,
		sprintId: null,
		sprintPosition: null,
		...overrides,
	});

let items: WorkItem[];
let sprints: TrackerSprint[];
let sprintsEnabled: boolean;
let timeEstimatesEnabled: boolean;
type Handler = (event: { type: string; payload?: object }) => void;
let listeners: { tracker: Handler[]; card: Handler[] };

const subscribe = (kind: "tracker" | "card") => (handler: Handler) => {
	listeners[kind].push(handler);
	return () => {
		listeners[kind] = listeners[kind].filter((h) => h !== handler);
	};
};
const board = {
	subscribeTrackerEvents: subscribe("tracker"),
	subscribeCardEvents: subscribe("card"),
};
const live = (kind: "tracker" | "card", type: string, payload?: object) =>
	act(async () => {
		for (const handler of listeners[kind]) handler({ type, payload });
	});

beforeEach(() => {
	listeners = { tracker: [], card: [] };
	sprintsEnabled = true;
	timeEstimatesEnabled = false;
	sprints = [
		makeSprint({ id: 61, number: 1 }),
		makeSprint({ id: 62, number: 2 }),
	];
	items = [
		task(1, { sprintId: 61, sprintPosition: 1024 }),
		task(2, { sprintId: 61, sprintPosition: 2048, source: "board" }),
		task(3),
	];
	apiMock.listTrackerMilestones.mockResolvedValue({ milestones: [] });
	apiMock.listTrackerDependencies.mockResolvedValue({ dependencies: [] });
	apiMock.listTrackerEpics.mockResolvedValue({ epics: [] });
	apiMock.getWorkspaceMembers.mockResolvedValue({ members: [] });
	apiMock.listTrackerVocabularies.mockImplementation(async (_ws, kind) =>
		kind === "status" ? [backlog, done] : [],
	);
	apiMock.listTrackerProjects.mockImplementation(async () => [
		makeProject({
			id: 1,
			name: "Rilis",
			sprintsEnabled,
			timeEstimatesEnabled,
			phases: [makePhase({ id: 9, name: "Build" })],
		}),
	]);
	apiMock.listTrackerSprints.mockImplementation(async () => ({
		sprints: [...sprints],
	}));
	apiMock.listWorkItems.mockImplementation(async () => [...items]);
	apiMock.getWorkItem.mockImplementation(async (_ws, key) =>
		items.find((it) => it.key === key),
	);
	apiMock.moveTaskInSprint.mockImplementation(
		async (_ws, key, { version, sprintId, beforeKey, afterKey }) => {
			const at = (other: string) =>
				items.find((it) => it.key === other)?.sprintPosition ?? 0;
			const sprintPosition = beforeKey
				? at(beforeKey) + 1
				: afterKey
					? at(afterKey) - 1
					: 9000;
			items = items.map((it) =>
				it.key === key
					? { ...it, sprintId, sprintPosition, version: version + 1 }
					: it,
			);
			return items.find((it) => it.key === key);
		},
	);
});
afterEach(() => {
	cleanup();
	resetApiMock();
	mockShowToast.mockReset();
	onAddTask.mockReset();
});

/** The Planning view as the project page wires it, with its load error. */
function Planning() {
	const data = useTrackerProjectData({
		workspaceId: 7,
		projectId: 1,
		showToast: mockShowToast,
		...board,
	});
	const epics = useProjectEpics(7, data.project);
	const sprints = useProjectSprints(7, data.project);
	if (data.loadError) return <p>Load error</p>;
	if (!data.project) return null;
	return (
		<TrackerPlanningPanel
			workspaceId={7}
			project={data.project}
			projects={[]}
			items={data.projectItems}
			itemsByPhase={data.itemsByPhase}
			statuses={data.statuses}
			epics={epics}
			projectSprints={sprints}
			onAddTask={onAddTask}
			onMoveTask={data.moveTask}
			onReload={data.loadData}
		/>
	);
}

async function open(url = "/") {
	render(
		<MemoryRouter initialEntries={[url]}>
			<Planning />
		</MemoryRouter>,
	);
	await (sprintsEnabled
		? screen.findByRole("region", { name: "No sprint" })
		: screen.findByRole("region", { name: "Open tasks" }));
}
const group = (name: string) => within(screen.getByRole("region", { name }));
const tasksIn = (name: string) =>
	group(name)
		.queryAllByRole("link")
		.map((link) => openTaskKey(link.getAttribute("href")?.split("?")[1] ?? ""));
const mover = (key: string) =>
	screen.getByRole("button", { name: `Move ${key}` });
const choices = async (key: string) => {
	fireEvent.click(mover(key));
	const menu = await screen.findByRole("menu", { name: `Move ${key}` });
	return within(menu).getAllByRole("menuitem");
};
const choose = async (key: string, label: string) => {
	const item = (await choices(key)).find((el) => el.textContent === label);
	expect(item).toBeTruthy();
	await act(async () => fireEvent.click(item!));
};

describe("Tasks in sprints on Planning", () => {
	it("shows each sprint's Tasks and the open ones without a sprint", async () => {
		items.push(
			task(4, { status: done }),
			task(5, { sprintId: 62, sprintPosition: 1, status: done }),
			task(6, { parent: { id: 3, key: "CA-3", title: "Task 3" } }),
		);
		await open();
		expect(tasksIn("Sprint 1")).toEqual(["CA-1", "CA-2"]);
		expect(tasksIn("Sprint 2")).toEqual(["CA-5"]);
		expect(tasksIn("No sprint")).toEqual(["CA-3"]);
		expect(group("Sprint 1").getByText("0/2")).toBeTruthy();
		expect(group("Sprint 2").getByText("1/1")).toBeTruthy();
		expect(group("No sprint").getByText("1 task")).toBeTruthy();
	});

	it("shows the same columns in every group", async () => {
		apiMock.listTrackerEpics.mockResolvedValue({
			epics: [makeEpic({ id: 40, title: "Checkout" })],
		});
		const person = (id: number, displayName: string) => ({
			id,
			username: displayName,
			displayName,
		});
		items = [
			task(1, {
				sprintId: 61,
				epicId: 40,
				assignees: [person(4, "Budi"), person(5, "Sari")],
			}),
			task(2, { epicId: 99 }),
			task(3, { assignees: [] }),
		];
		await open();
		const row = (key: string) =>
			document.querySelector(`a[href$="task=${key}"]`)?.textContent;
		await waitFor(() => expect(row("CA-1")).toContain("Epic: Checkout"));
		expect(row("CA-1")).toMatch(/^Backlog, CA-1, Task 1/);
		expect(row("CA-1")).toMatch(/Assignee:.*Budi, Sari$/);
		// An Epic that is not here is not the same as none.
		expect(row("CA-2")).toContain("Epic: …");
		expect(row("CA-3")).toMatch(/Epic:.*none.*Assignee:.*nobody$/);
		for (const name of ["Sprint 1", "No sprint"])
			expect(group(name).getByText("Status")).toBeTruthy();
		expect(screen.queryByText("Estimate")).toBeNull();
	});

	it("closes and opens a group, and keeps its actions", async () => {
		await open();
		const toggle = group("Sprint 1").getByRole("button", {
			name: "Tasks of Sprint 1",
		});
		fireEvent.click(toggle);
		expect(toggle.getAttribute("aria-expanded")).toBe("false");
		expect(tasksIn("Sprint 1")).toEqual([]);
		expect(group("Sprint 1").getByText("2 tasks")).toBeTruthy();
		expect(group("Sprint 1").getByText("0 of 2 done")).toBeTruthy();
		expect(group("Sprint 1").queryByText(/No tasks yet/)).toBeNull();
		for (const name of ["Start Sprint 1", "More actions for Sprint 1"]) {
			expect(group("Sprint 1").getByRole("button", { name })).toBeTruthy();
		}
		await choose("CA-3", "Move to Sprint 1");
		expect(group("Sprint 1").getByText("3 tasks")).toBeTruthy();
		expect(document.activeElement?.textContent).toBe("Sprint 1");
		fireEvent.click(toggle);
		expect(tasksIn("Sprint 1")).toEqual(["CA-1", "CA-2", "CA-3"]);
	});

	it("shows no sprints and no move buttons while planning is off (S8.4)", async () => {
		sprintsEnabled = false;
		await open();
		expect(screen.queryByRole("region", { name: "No sprint" })).toBeNull();
		expect(
			screen.queryByRole("button", { name: /^(Move|Reorder) CA/ }),
		).toBeNull();
	});

	it("moves a Task through its menu, keeps focus and says so (S2.2)", async () => {
		await open();
		expect((await choices("CA-3")).map((el) => el.textContent)).toEqual([
			"Move to Sprint 1",
			"Move to Sprint 2",
		]);
		fireEvent.click(mover("CA-3"));
		await choose("CA-3", "Move to Sprint 1");
		await waitFor(() =>
			expect(tasksIn("Sprint 1")).toEqual(["CA-1", "CA-2", "CA-3"]),
		);
		expect(tasksIn("No sprint")).toEqual([]);
		expect(
			group("No sprint").getByRole("button", { name: "Add unscheduled task" })
				.textContent,
		).toBe("Add unscheduled task");
		expect(group("No sprint").queryByRole("heading")).toBeNull();
		expect(apiMock.moveTaskInSprint.mock.calls).toEqual([
			[7, "CA-3", { version: 1, sprintId: 61, fromSprintId: null }],
		]);
		expect(document.activeElement).toBe(mover("CA-3"));
		expect(
			screen.getByText(/^$|^CA-\d+ moved/, { selector: "p[role=status]" })
				.textContent,
		).toBe("CA-3 moved to Sprint 1, place 3 of 3.");
		await choose("CA-3", "Move to No sprint");
		await waitFor(() => expect(tasksIn("No sprint")).toEqual(["CA-3"]));
	});

	it("orders Tasks through the menu (S2.3)", async () => {
		await open();
		expect((await choices("CA-2")).map((el) => el.textContent)).toEqual([
			"Move up",
			"Move to Sprint 2",
			"Move to No sprint",
		]);
		fireEvent.click(mover("CA-2"));
		await choose("CA-2", "Move up");
		await waitFor(() => expect(tasksIn("Sprint 1")).toEqual(["CA-2", "CA-1"]));
		expect(document.activeElement).toBe(mover("CA-2"));
		await choose("CA-2", "Move down");
		await waitFor(() => expect(tasksIn("Sprint 1")).toEqual(["CA-1", "CA-2"]));
	});

	it("opens the menu and moves in it with the keyboard", async () => {
		await open();
		const [first, , last] = await choices("CA-1");
		await waitFor(() => expect(document.activeElement).toBe(first));
		fireEvent.keyDown(first, { key: "ArrowUp" });
		expect(document.activeElement).toBe(last);
		fireEvent.keyDown(last, { key: "Home" });
		expect(document.activeElement).toBe(first);
		fireEvent.keyDown(first, { key: "Escape" });
		expect(screen.queryByRole("menu")).toBeNull();
		expect(document.activeElement).toBe(mover("CA-1"));
		const [again] = await choices("CA-1");
		fireEvent.keyDown(again, { key: "Tab" });
		expect(screen.queryByRole("menu")).toBeNull();
		expect(document.activeElement).toBe(mover("CA-1"));
	});

	it("lets a completed Task only leave its sprint, to nowhere on Planning", async () => {
		items[0] = { ...items[0], status: done };
		await open();
		expect((await choices("CA-1")).map((el) => el.textContent)).toEqual([
			"Move down",
			"Move to No sprint",
		]);
		fireEvent.click(mover("CA-1"));
		await choose("CA-1", "Move to No sprint");
		await waitFor(() => expect(tasksIn("Sprint 1")).toEqual(["CA-2"]));
		expect(tasksIn("No sprint")).toEqual(["CA-3"]);
		expect(document.activeElement?.textContent).toBe("Backlog");
		expect(
			screen.getByText(/^$|^CA-\d+ moved/, { selector: "p[role=status]" })
				.textContent,
		).toBe("CA-1 moved to No sprint.");
	});

	it("drops completed Tasks from a sprint that starts, without a live event", async () => {
		sprints[0] = makeSprint({ id: 61, number: 1 });
		items[0] = { ...items[0], status: done };
		apiMock.startTrackerSprint.mockImplementation(async () => {
			items[0] = { ...items[0], sprintId: null, sprintPosition: null };
			sprints[0] = { ...sprints[0], state: "running", version: 2 };
			return sprints[0];
		});
		await open();
		fireEvent.click(screen.getByRole("button", { name: "Start Sprint 1" }));
		await waitFor(() => expect(tasksIn("Sprint 1")).toEqual(["CA-2"]));
	});

	it("puts a refused Task back, with focus and the reason (S2.7)", async () => {
		await open();
		apiMock.moveTaskInSprint.mockRejectedValueOnce(
			new ApiError("This sprint has ended.", 409, "sprint_ended"),
		);
		await choose("CA-3", "Move to Sprint 2");
		await waitFor(() => expect(tasksIn("No sprint")).toEqual(["CA-3"]));
		expect(tasksIn("Sprint 2")).toEqual([]);
		expect(mockShowToast).toHaveBeenCalledWith(
			"This sprint has ended.",
			"error",
		);
		await waitFor(() => expect(document.activeElement).toBe(mover("CA-3")));
		expect(
			screen.getByText(/^$|^CA-\d+ moved/, { selector: "p[role=status]" })
				.textContent,
		).toBe("");
	});

	it("stays on Planning when the connection is lost", async () => {
		await open();
		apiMock.moveTaskInSprint.mockRejectedValueOnce(new TypeError("offline"));
		apiMock.listWorkItems.mockRejectedValue(new TypeError("offline"));
		await choose("CA-3", "Move to Sprint 2");
		await waitFor(() => expect(mockShowToast).toHaveBeenCalledTimes(1));
		expect(tasksIn("No sprint")).toEqual(["CA-3"]);
	});

	it("follows live changes of both kinds of Task (S10.1)", async () => {
		await open();
		items = [
			{ ...items[0], sprintId: 62, version: 2 },
			{ ...items[1], sprintId: null, version: 2 },
			items[2],
		];
		await live("tracker", "tracker.updated", { key: "CA-1" });
		await waitFor(() => expect(tasksIn("Sprint 2")).toEqual(["CA-1"]));
		await live("card", "card.updated", { key: "CA-2" });
		await waitFor(() => expect(tasksIn("Sprint 1")).toEqual([]));
		expect(tasksIn("No sprint")).toContain("CA-2");
	});

	it("shows a deleted sprint's Tasks under No sprint, and moves focus out of a lost menu", async () => {
		await open();
		await choices("CA-1");
		sprints = sprints.slice(1);
		// Deleting a sprint releases its Tasks without a new version.
		items = items.map((it) => ({
			...it,
			sprintId: null,
			sprintPosition: null,
		}));
		await live("tracker", "tracker.project.updated");
		await waitFor(() =>
			expect(tasksIn("No sprint")).toEqual(["CA-1", "CA-2", "CA-3"]),
		);
		expect(screen.queryByRole("region", { name: "Sprint 1" })).toBeNull();
		expect(screen.queryByRole("menu")).toBeNull();
		await waitFor(() => expect(document.activeElement).toBe(mover("CA-1")));
	});
});

const takeOut = "Take CA-1 out of Sprint 1?";
const question = () => screen.queryByRole("dialog", { name: takeOut });
const answer = (name: string) =>
	act(async () => {
		fireEvent.click(
			within(screen.getByRole("dialog", { name: takeOut })).getByRole(
				"button",
				{ name },
			),
		);
	});
const runWithResult = () => {
	sprints[0] = { ...sprints[0], state: "running" };
	items[0] = { ...items[0], status: done };
};

describe("Planning under an Epic filter (#602)", () => {
	beforeEach(() => {
		apiMock.listTrackerEpics.mockResolvedValue({
			epics: [makeEpic({ id: 40 }), makeEpic({ id: 41 })],
		});
		items = [
			task(1, { sprintId: 61, sprintPosition: 1024, epicId: 41 }),
			task(3, { sprintPosition: 1024, epicId: 40 }),
			task(4, { sprintPosition: 2048, epicId: 41 }),
			task(5, { sprintPosition: 3072, epicId: 40 }),
		];
	});

	it("shows the matching Tasks of every group and counts all", async () => {
		await open("/?epic=40");
		expect(tasksIn("No sprint")).toEqual(["CA-3", "CA-5"]);
		expect(tasksIn("Sprint 1")).toEqual([]);
		expect(group("Sprint 1").getByText("No matching tasks")).toBeTruthy();
		expect(group("Sprint 1").getByText("0 of 1 task")).toBeTruthy();
		expect(group("No sprint").getByText("2 of 3 tasks")).toBeTruthy();
		expect(group("Sprint 2").getByText("No tasks yet.")).toBeTruthy();
		expect(screen.queryByText("No tasks match these filters.")).toBeNull();
	});

	it("keeps the hidden Tasks in order when one moves past them (R2.8)", async () => {
		await open("/?epic=40");
		await choose("CA-5", "Move up");
		expect(tasksIn("No sprint")).toEqual(["CA-5", "CA-3"]);
		fireEvent.click(screen.getByRole("button", { name: "Clear epic filter" }));
		expect(tasksIn("No sprint")).toEqual(["CA-5", "CA-3", "CA-4"]);
	});

	it("goes just below the next shown Task on Move down (R2.8)", async () => {
		await open("/?epic=40");
		await choose("CA-3", "Move down");
		expect(tasksIn("No sprint")).toEqual(["CA-5", "CA-3"]);
		fireEvent.click(screen.getByRole("button", { name: "Clear epic filter" }));
		expect(tasksIn("No sprint")).toEqual(["CA-4", "CA-5", "CA-3"]);
	});

	it("says that nothing matches and offers to clear", async () => {
		items = [task(3, { epicId: 41 })];
		await open(`/?epic=40&status=${done.id}&assignee=none`);
		await screen.findByText("No tasks match these filters.");
		const clear = screen.getByRole("button", { name: "Clear filters" });
		clear.focus();
		fireEvent.click(clear);
		expect(tasksIn("No sprint")).toEqual(["CA-3"]);
		expect(document.activeElement?.textContent).toBe("Sprint 1");
	});

	it("tells an empty project apart from a filter without results", async () => {
		items = [];
		await open("/?epic=40");
		expect(screen.queryByText("No tasks match these filters.")).toBeNull();
		expect(group("Sprint 1").getByText("No tasks yet.")).toBeTruthy();
	});

	it("starts a new Task in the one Epic of the filter", async () => {
		await open("/?epic=40");
		fireEvent.click(
			screen.getByRole("button", { name: "Add task to Sprint 2" }),
		);
		expect(onAddTask.mock.lastCall).toEqual([sprints[1], 40]);
	});
});

describe("taking a completed Task out of a running sprint (S3.7b)", () => {
	beforeEach(runWithResult);

	it("asks first, and a cancel changes nothing", async () => {
		await open();
		await choose("CA-1", "Move to No sprint");
		expect(document.activeElement?.textContent).toBe("Cancel");
		const described = document.activeElement?.getAttribute("aria-describedby");
		expect(document.getElementById(described ?? "")?.textContent).toMatch(
			/no longer count as a result .* reopen it first/,
		);
		await answer("Cancel");
		expect(question()).toBeNull();
		expect(apiMock.moveTaskInSprint).not.toHaveBeenCalled();
		expect(tasksIn("Sprint 1")).toEqual(["CA-1", "CA-2"]);
		expect(document.activeElement).toBe(mover("CA-1"));
	});

	it("takes it out once that is confirmed", async () => {
		await open();
		await choose("CA-1", "Move to No sprint");
		await answer("Take out");
		expect(question()).toBeNull();
		expect(apiMock.moveTaskInSprint.mock.calls).toEqual([
			[
				7,
				"CA-1",
				{ version: 1, sprintId: null, fromSprintId: 61, beforeKey: "CA-3" },
			],
		]);
		expect(tasksIn("Sprint 1")).toEqual(["CA-2"]);
		expect(document.activeElement?.textContent).toBe("Backlog");
	});

	it("asks nothing for an open or a canceled Task, or a new order", async () => {
		items.push(
			task(4, {
				sprintId: 61,
				sprintPosition: 4096,
				status: status(4, "Canceled", "canceled"),
			}),
		);
		await open();
		await choose("CA-1", "Move down");
		for (const key of ["CA-2", "CA-4"]) {
			await choose(key, "Move to No sprint");
			expect(screen.queryByRole("dialog")).toBeNull();
		}
		await waitFor(() =>
			expect(apiMock.moveTaskInSprint).toHaveBeenCalledTimes(3),
		);
	});

	it("drops the question for good when the Task is reopened meanwhile", async () => {
		await open();
		await choose("CA-1", "Move to No sprint");
		items[0] = { ...items[0], status: backlog, version: 2 };
		await live("tracker", "tracker.project.updated");
		await waitFor(() => expect(question()).toBeNull());
		expect(mockShowToast.mock.calls).toEqual([
			[
				"Someone else changed this task first. This is the latest version.",
				"error",
			],
		]);
		expect(document.activeElement).toBe(mover("CA-1"));
		items[0] = { ...items[0], status: done, version: 3 };
		await live("tracker", "tracker.project.updated");
		expect(question()).toBeNull();
		expect(apiMock.moveTaskInSprint).not.toHaveBeenCalled();
	});

	it("drops the question when the sprint ends meanwhile", async () => {
		await open();
		await choose("CA-1", "Move to No sprint");
		sprints = [{ ...sprints[0], state: "ended" }, sprints[1]];
		items[0] = { ...items[0], sprintId: null, sprintPosition: null };
		await live("tracker", "tracker.project.updated");
		await waitFor(() => expect(question()).toBeNull());
		expect(apiMock.moveTaskInSprint).not.toHaveBeenCalled();
	});
});

describe("dragging Tasks on Planning", () => {
	/** Groups lie 1000px apart; a header of 200px, then rows of 40px. */
	const box = (el: Element) => {
		const areas = [...document.querySelectorAll("[data-drop-area]")];
		const area = el.closest("[data-drop-area]");
		const row = el.closest("[data-sortable-key]");
		if (!area) return { top: 0, height: 40 };
		const top = areas.indexOf(area) * 1000;
		if (!row) return { top, height: 900 };
		const rows = [...area.querySelectorAll("[data-sortable-key]")];
		return { top: top + 200 + rows.indexOf(row) * 40, height: 40 };
	};
	beforeEach(() => {
		vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
			function (this: Element) {
				const { top, height } = box(this);
				return DOMRect.fromRect({ x: 0, y: top, width: 400, height });
			},
		);
	});
	afterEach(() => vi.restoreAllMocks());

	const handle = (key: string) =>
		screen.getByRole("button", { name: `Reorder ${key}` });
	const row = (key: string) => {
		const { top, height } = box(handle(key));
		return { x: 200, y: top + height / 2 };
	};
	/** A point in the header of the nth group. */
	const header = (n: number) => ({ x: 200, y: n * 1000 + 100 });
	const pointer = (el: Element | Document, type: string, at: object) =>
		act(async () => {
			const { x, y } = at as { x: number; y: number };
			fireEvent(
				el,
				new PointerEvent(type, {
					bubbles: true,
					cancelable: true,
					isPrimary: true,
					button: 0,
					clientX: x,
					clientY: y,
				}),
			);
			await new Promise((resolve) => setTimeout(resolve, 20));
		});
	const drag = async (key: string, to: { x: number; y: number }) => {
		await pointer(handle(key), "pointerdown", row(key));
		await pointer(document, "pointermove", { x: to.x, y: to.y - 1 });
		await pointer(document, "pointermove", to);
		await pointer(document, "pointerup", to);
	};
	const sent = () =>
		apiMock.moveTaskInSprint.mock.calls.map(([, key, body]) => [key, body]);

	it("puts a Task dropped on a group after its hidden ones", async () => {
		apiMock.listTrackerEpics.mockResolvedValue({
			epics: [makeEpic({ id: 40 })],
		});
		items = [
			task(1, { sprintId: 62, sprintPosition: 1024, epicId: 40 }),
			task(3, { sprintPosition: 1024, epicId: 40 }),
			task(4, { sprintPosition: 2048 }),
		];
		await open("/?epic=40");
		await drag("CA-1", header(2));
		expect(sent()).toEqual([
			[
				"CA-1",
				{ version: 1, sprintId: null, fromSprintId: 62, beforeKey: "CA-4" },
			],
		]);
	});

	it("puts a Task at the place of the row it is dropped on", async () => {
		await open();
		await drag("CA-3", row("CA-2"));
		expect(sent()).toEqual([
			[
				"CA-3",
				{ version: 1, sprintId: 61, fromSprintId: null, beforeKey: "CA-1" },
			],
		]);
		expect(tasksIn("Sprint 1")).toEqual(["CA-1", "CA-3", "CA-2"]);
	});

	it("orders inside a sprint, down and up", async () => {
		await open();
		await drag("CA-1", row("CA-2"));
		expect(tasksIn("Sprint 1")).toEqual(["CA-2", "CA-1"]);
		await drag("CA-1", row("CA-2"));
		expect(tasksIn("Sprint 1")).toEqual(["CA-1", "CA-2"]);
		expect(sent()).toEqual([
			[
				"CA-1",
				{ version: 1, sprintId: 61, fromSprintId: 61, beforeKey: "CA-2" },
			],
			[
				"CA-1",
				{ version: 2, sprintId: 61, fromSprintId: 61, afterKey: "CA-2" },
			],
		]);
	});

	it("puts a Task last in a group, also in an empty one", async () => {
		await open();
		await drag("CA-1", header(1));
		await drag("CA-3", header(0));
		expect(sent()).toEqual([
			["CA-1", { version: 1, sprintId: 62, fromSprintId: 61 }],
			["CA-3", { version: 1, sprintId: 61, fromSprintId: null }],
		]);
		expect(tasksIn("Sprint 2")).toEqual(["CA-1"]);
	});

	it.each([
		["on itself", () => row("CA-1")],
		["on its own group", () => header(0)],
		["outside every group", () => ({ x: 900, y: 5000 })],
	])("changes nothing when dropped %s", async (_name, to) => {
		await open();
		await drag("CA-1", to());
		expect(sent()).toEqual([]);
		expect(tasksIn("Sprint 1")).toEqual(["CA-1", "CA-2"]);
	});

	it("explains why a completed Task cannot join another sprint", async () => {
		items[0] = { ...items[0], status: done };
		await open();
		await drag("CA-1", header(1));
		expect(sent()).toEqual([]);
		expect(mockShowToast).toHaveBeenCalledWith(
			"Reopen this task before adding it to a sprint.",
			"error",
		);
		await drag("CA-1", header(2));
		expect(sent()).toEqual([
			[
				"CA-1",
				{ version: 1, sprintId: null, fromSprintId: 61, beforeKey: "CA-3" },
			],
		]);
	});

	const press = (el: Element, code: string) =>
		act(async () => {
			fireEvent.keyDown(el, { key: code, code });
			await new Promise((resolve) => setTimeout(resolve, 20));
		});

	it("asks before a completed Task is dragged out of a running sprint", async () => {
		runWithResult();
		await open();
		await drag("CA-1", header(2));
		expect(question()).toBeTruthy();
		expect(sent()).toEqual([]);
		// dnd-kit swallows clicks for 50ms after a drag.
		await act(() => new Promise((resolve) => setTimeout(resolve, 80)));
		await answer("Take out");
		expect(sent()).toEqual([
			["CA-1", expect.objectContaining({ sprintId: null, fromSprintId: 61 })],
		]);
	});

	it("keeps the focus in the question after a keyboard drag", async () => {
		runWithResult();
		sprints.pop();
		items = [items[0], items[2]];
		await open();
		handle("CA-1").focus();
		await press(handle("CA-1"), "Space");
		await press(handle("CA-1"), "ArrowDown");
		await press(handle("CA-1"), "Space");
		expect(question()?.contains(document.activeElement)).toBe(true);
		await answer("Cancel");
		expect(document.activeElement).toBe(handle("CA-1"));
	});

	it("moves with the keyboard into a group that shows no Task", async () => {
		apiMock.listTrackerEpics.mockResolvedValue({
			epics: [makeEpic({ id: 40 })],
		});
		items = [
			task(1, { sprintId: 61, sprintPosition: 1024, epicId: 40 }),
			task(2, { sprintId: 62, sprintPosition: 1024 }),
		];
		await open("/?epic=40");
		await press(handle("CA-1"), "Space");
		await press(handle("CA-1"), "ArrowDown");
		expect(screen.getByText("CA-1 is over Sprint 2.")).toBeTruthy();
		await press(handle("CA-1"), "Space");
		expect(sent()).toEqual([
			["CA-1", { version: 1, sprintId: 62, fromSprintId: 61 }],
		]);
	});

	it("moves with the keyboard into a closed group", async () => {
		items.push(task(4, { sprintId: 62, sprintPosition: 1024 }));
		await open();
		fireEvent.click(screen.getByRole("button", { name: "Tasks of Sprint 2" }));
		await press(handle("CA-2"), "Space");
		await press(handle("CA-2"), "ArrowDown");
		await press(handle("CA-2"), "ArrowDown");
		expect(screen.getByText("CA-2 is over Sprint 2.")).toBeTruthy();
		await press(handle("CA-2"), "Space");
		expect(sent()).toEqual([
			["CA-2", { version: 1, sprintId: 62, fromSprintId: 61 }],
		]);
	});

	it("still moves a Task whose group is closed during the drag", async () => {
		items = [task(1, { sprintId: 61, sprintPosition: 1024 })];
		await open();
		await press(handle("CA-1"), "Space");
		await press(handle("CA-1"), "ArrowDown");
		expect(screen.getByText("CA-1 is over Sprint 2.")).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "Tasks of Sprint 1" }));
		await press(document.body, "Space");
		expect(sent()).toEqual([
			["CA-1", { version: 1, sprintId: 62, fromSprintId: 61 }],
		]);
	});

	it("leaves a Task alone that is dropped on its own closed group", async () => {
		items = [task(1, { sprintId: 61, sprintPosition: 1024 })];
		await open();
		await press(handle("CA-1"), "Space");
		fireEvent.click(screen.getByRole("button", { name: "Tasks of Sprint 1" }));
		await press(document.body, "Space");
		expect(sent()).toEqual([]);
	});

	it("moves with the keyboard and says where it is", async () => {
		await open();
		await press(handle("CA-1"), "Space");
		await press(handle("CA-1"), "ArrowDown");
		expect(screen.getByText("CA-1 is over Sprint 1, place 2.")).toBeTruthy();
		await press(handle("CA-1"), "Space");
		expect(tasksIn("Sprint 1")).toEqual(["CA-2", "CA-1"]);
	});
});

it("starts a new Task in a sprint or in none (S2.8)", async () => {
	await open();
	fireEvent.click(screen.getByRole("button", { name: "Add task to Sprint 2" }));
	fireEvent.click(
		screen.getByRole("button", { name: "Add task to No sprint" }),
	);
	expect(onAddTask.mock.calls).toEqual([
		[sprints[1], undefined],
		[null, undefined],
	]);
});

describe("time estimates on Planning (#410)", () => {
	const text = (name: string) =>
		screen.getByRole("region", { name }).textContent ?? "";
	const row = (key: string) =>
		document.querySelector(`a[href$="task=${key}"]`)?.textContent ?? "";
	beforeEach(() => {
		timeEstimatesEnabled = true;
		items = [
			{ ...items[0], estimate: { minutes: 90, missing: 1 } },
			{ ...items[1], estimate: { minutes: 0, missing: 0 } },
			{ ...items[2], estimate: { minutes: null, missing: 1 } },
		];
	});

	it("shows each Task's estimate and the total of each group", async () => {
		await open();
		expect(screen.getAllByText("Estimate").length).toBeGreaterThan(0);
		expect(row("CA-1")).toContain("1h 30m so far, 1 not estimated");
		expect(row("CA-2")).toContain("0m");
		expect(row("CA-3")).toContain("Not estimated");
		expect(screen.getByRole("button", { name: "Estimate CA-3" })).toBeTruthy();
		expect(text("Sprint 1")).toContain("1h 30m, 1 not fully estimated");
		expect(text("Sprint 2")).toContain("Nothing estimated");
		expect(text("No sprint")).toContain("Nothing estimated");
	});

	it("shows it without sprints too", async () => {
		sprintsEnabled = false;
		await open();
		expect(row("CA-1")).toContain("1h 30m so far, 1 not estimated");
	});

	it("shows nothing while the project has them off, and all when they go on", async () => {
		timeEstimatesEnabled = false;
		items = items.map((it) => ({ ...it, estimate: null }));
		await open();
		expect(document.body.textContent).not.toMatch(/estimated|1h 30m|0m/);
		timeEstimatesEnabled = true;
		items[0] = { ...items[0], estimate: { minutes: 90, missing: 0 } };
		await live("tracker", "tracker.project.updated");
		await waitFor(() => expect(text("Sprint 1")).toContain("1h 30m"));
	});

	it("follows a part, which raises no version", async () => {
		await open();
		items[0] = { ...items[0], estimate: { minutes: 120, missing: 0 } };
		await live("tracker", "tracker.updated", { key: "CA-1" });
		await waitFor(() => expect(row("CA-1")).toContain("2h"));
		expect(text("Sprint 1")).toContain("2h");
	});

	it.each([
		["a Subtask's part", "card", "card.updated", { key: "CA-9" }],
		["a new Subtask", "card", "card.created", { key: "CA-9", parentId: 1 }],
		["a deleted Board Subtask", "card", "card.deleted", { key: "CA-9" }],
		["a deleted Subtask", "tracker", "tracker.deleted", { key: "CA-9" }],
		["someone who left", "tracker", "membership.removed", undefined],
	] as const)("follows %s", async (_name, kind, type, payload) => {
		await open();
		items[0] = { ...items[0], estimate: { minutes: 300, missing: 0 } };
		await live(kind, type, payload);
		await waitFor(() => expect(text("Sprint 1")).toContain("5h"));
	});
});

describe("Planning quick edits", () => {
	it("opens status separately from the task and saves a versioned change", async () => {
		apiMock.updateWorkItem.mockImplementation(async () => {
			items[0] = { ...items[0], status: done, version: 2 };
			return items[0];
		});
		await open();
		const trigger = screen.getByRole("button", {
			name: "Status CA-1: Backlog",
		});
		expect(trigger.closest("a")).toBeNull();
		expect(trigger.title).toBe("Backlog");
		fireEvent.click(trigger);
		fireEvent.keyDown(screen.getByRole("combobox"), { key: "Escape" });
		expect(document.activeElement).toBe(trigger);
		fireEvent.click(trigger);
		fireEvent.click(screen.getByRole("option", { name: /Done/ }));
		await screen.findByRole("button", { name: "Status CA-1: Done" });
		expect(apiMock.updateWorkItem).toHaveBeenCalledWith(7, "CA-1", {
			statusId: 3,
			version: 1,
		});
	});
	it("adds a searched member without replacing current assignees", async () => {
		apiMock.getWorkspaceMembers.mockResolvedValue({
			members: [
				{ userId: 5, displayName: "Maya", username: "maya" },
				{ userId: 7, displayName: "Alice", username: "alice" },
			],
		});
		apiMock.updateWorkItem.mockResolvedValue(items[0]);
		await open();
		fireEvent.click(
			screen.getByRole("button", { name: "Assignee CA-1: Alice" }),
		);
		fireEvent.change(screen.getByRole("combobox"), {
			target: { value: "may" },
		});
		expect(screen.queryByRole("option", { name: /Alice/ })).toBeNull();
		fireEvent.click(await screen.findByRole("option", { name: /Maya/ }));
		await waitFor(() =>
			expect(apiMock.updateWorkItem).toHaveBeenCalledWith(7, "CA-1", {
				assigneeIds: [7, 5],
				version: 1,
			}),
		);
	});
	it("reports a stale edit and reloads the task", async () => {
		apiMock.updateWorkItem.mockRejectedValue(
			new ApiError("stale", 409, "version_conflict"),
		);
		await open();
		fireEvent.click(
			screen.getByRole("button", { name: "Status CA-1: Backlog" }),
		);
		fireEvent.click(screen.getByRole("option", { name: /Done/ }));
		await waitFor(() =>
			expect(mockShowToast).toHaveBeenCalledWith(
				expect.stringMatching(/changed/),
				"error",
			),
		);
		expect(apiMock.listWorkItems.mock.calls.length).toBeGreaterThan(1);
	});
});

describe("Planning estimate picker", () => {
	const person = { id: 3, displayName: "Maya", minutes: 30 };
	beforeEach(() => {
		timeEstimatesEnabled = true;
		apiMock.getItemEstimate.mockResolvedValue({
			source: "assignees",
			people: [person],
			canManage: false,
		});
	});
	async function show() {
		await open();
		const button = screen.getByRole("button", { name: "Estimate CA-1" });
		expect(button.closest("a")).toBeNull();
		fireEvent.click(button);
		return button;
	}
	it("saves a preset directly and returns focus", async () => {
		const button = await show();
		const option = await screen.findByRole("option", { name: "1h" });
		fireEvent.mouseDown(option);
		fireEvent.click(option);
		await waitFor(() =>
			expect(apiMock.saveEstimatePart).toHaveBeenCalledWith(7, "CA-1", 3, {
				minutes: 60,
				from: 30,
			}),
		);
		await waitFor(() => expect(document.activeElement).toBe(button));
	});
	it("validates custom minutes and reports a refused save", async () => {
		apiMock.saveEstimatePart.mockRejectedValue(
			new ApiError("Estimate changed", 409, "estimate_changed"),
		);
		await show();
		fireEvent.click(await screen.findByRole("option", { name: /Custom/ }));
		fireEvent.change(screen.getByLabelText("Minutes"), {
			target: { value: "60" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		expect(apiMock.saveEstimatePart).not.toHaveBeenCalled();
		fireEvent.change(screen.getByLabelText("Minutes"), {
			target: { value: "45" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Save" }));
		await screen.findByText("Estimate changed");
		expect(apiMock.saveEstimatePart).toHaveBeenCalledWith(7, "CA-1", 3, {
			minutes: 45,
			from: 30,
		});
	});
	it("keeps other people's estimates read-only for a non-manager", async () => {
		apiMock.getItemEstimate.mockResolvedValue({
			source: "assignees",
			people: [{ ...person, id: 5 }],
			canManage: false,
		});
		await show();
		await screen.findByText(/Maya/);
		expect(screen.queryByRole("combobox")).toBeNull();
	});
	it("explains a missing assignee", async () => {
		apiMock.getItemEstimate.mockResolvedValue({
			source: "assignees",
			people: [],
			canManage: true,
		});
		await show();
		await screen.findByText("Assign someone to estimate this.");
	});
});

it("adds a task without a sprint from the compact backlog", async () => {
	items = [];
	await open();
	fireEvent.click(screen.getByRole("button", { name: "Add unscheduled task" }));
	expect(onAddTask).toHaveBeenCalledWith(null, undefined);
});
it("does not close a reopened estimate editor when a previous save finishes", async () => {
	timeEstimatesEnabled = true;
	apiMock.getItemEstimate.mockResolvedValue({
		source: "assignees",
		people: [{ id: 3, displayName: "Maya", minutes: null }],
	});
	let finish = () => {};
	apiMock.saveEstimatePart.mockReturnValue(
		new Promise<void>((resolve) => {
			finish = resolve;
		}),
	);
	await open();
	const button = screen.getByRole("button", { name: "Estimate CA-1" });
	fireEvent.click(button);
	fireEvent.click(await screen.findByRole("option", { name: "1h" }));
	fireEvent.mouseDown(document.body);
	fireEvent.click(button);
	const input = await screen.findByRole("combobox", {
		name: "Search durations",
	});
	input.focus();
	await act(async () => finish());
	expect(
		screen.getByRole("dialog", { name: "Estimate for CA-1" }),
	).toBeTruthy();
	expect(document.activeElement).toBe(input);
	expect(apiMock.listWorkItems.mock.calls.length).toBeGreaterThan(1);
});
