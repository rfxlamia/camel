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

vi.mock("../../api", async () =>
	(await import("../../shared/apiMock.test-support")).apiModuleMock(),
);
vi.mock("../../shared/ToastContext", () => ({
	useShowToast: () => mockShowToast,
}));

import { ApiError } from "../../api";
import { apiMock, resetApiMock } from "../../shared/apiMock.test-support";
import {
	makePhase,
	makeProject,
	makeSprint,
	makeWorkItem,
} from "../../shared/trackerFixtures.test-support";
import { TrackerPlanningPanel } from "./TrackerPlanningPanel";
import { useProjectEpics } from "./useProjectEpics";
import { useTrackerProjectData } from "./useTrackerProjectData";

const status = (
	id: number,
	name: string,
	category: "backlog" | "completed",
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
	if (data.loadError) return <p>Load error</p>;
	if (!data.project) return null;
	return (
		<TrackerPlanningPanel
			workspaceId={7}
			project={data.project}
			items={data.projectItems}
			itemsByPhase={data.itemsByPhase}
			statuses={data.statuses}
			epics={epics}
			onAddTask={() => {}}
			onMoveTask={data.moveTask}
		/>
	);
}

async function open() {
	render(<Planning />, { wrapper: MemoryRouter });
	await (sprintsEnabled
		? screen.findByRole("region", { name: "No sprint" })
		: screen.findByText("Clean slate"));
}
const group = (name: string) => within(screen.getByRole("region", { name }));
const tasksIn = (name: string) =>
	group(name)
		.queryAllByRole("link")
		.map((link) => link.getAttribute("href")?.split("/").at(-1));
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
		expect(group("Sprint 1").getByText("2 tasks")).toBeTruthy();
		expect(group("No sprint").getByText("1 task")).toBeTruthy();
		expect(group("No sprint").getByText("Build")).toBeTruthy();
	});

	it("shows no sprints and no move buttons while planning is off (S8.4)", async () => {
		sprintsEnabled = false;
		await open();
		expect(screen.queryByRole("region", { name: "No sprint" })).toBeNull();
		expect(screen.queryByRole("button", { name: /^Move CA/ })).toBeNull();
		expect(apiMock.listTrackerSprints).not.toHaveBeenCalled();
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
		expect(apiMock.moveTaskInSprint.mock.calls).toEqual([
			[7, "CA-3", { version: 1, sprintId: 61 }],
		]);
		expect(document.activeElement).toBe(mover("CA-3"));
		expect(screen.getByRole("status").textContent).toBe(
			"CA-3 moved to Sprint 1, place 3 of 3.",
		);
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
		expect(document.activeElement?.textContent).toBe("No sprint");
		expect(screen.getByRole("status").textContent).toBe(
			"CA-1 moved to No sprint.",
		);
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
		expect(screen.getByRole("status").textContent).toBe("");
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
