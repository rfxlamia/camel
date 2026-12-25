import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TrackerEpic, TrackerVocabulary, WorkItem } from "../../types";

vi.mock("../../api", async () =>
	(await import("../../shared/apiMock.test-support")).apiModuleMock(),
);
const showToast = vi.fn();
const onAddTask = vi.fn();
vi.mock("../../shared/ToastContext", () => ({
	useShowToast: () => showToast,
}));

import { ApiError } from "../../api";
import { apiMock, resetApiMock } from "../../shared/apiMock.test-support";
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
			onAddSprintTask={vi.fn()}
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
	render(<Harness items={items} />, { wrapper: MemoryRouter });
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
		expect(onAddTask).toHaveBeenCalledWith(40);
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
		render(<Harness items={[]} />, { wrapper: MemoryRouter });
		expect(screen.getByText("Loading…")).toBeTruthy();
		expect(screen.queryByText("Clean slate")).toBeNull();
		answer({ epics: [] });
		await screen.findByText("Clean slate");
	});

	it("offers another try when the Epics cannot be loaded", async () => {
		apiMock.listTrackerEpics.mockRejectedValueOnce(new Error("offline"));
		render(<Harness items={[]} />, { wrapper: MemoryRouter });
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

describe("TrackerPlanningPanel edit", () => {
	async function edit() {
		const epic = await open();
		fireEvent.click(epic.getByRole("button", { name: /Checkout/ }));
		fireEvent.click(epic.getByRole("button", { name: "Edit CA-40" }));
		return within(await screen.findByRole("dialog", { name: "Edit CA-40" }));
	}
	const field = (dialog: ReturnType<typeof within>, name: string) =>
		dialog.getByLabelText(name) as HTMLInputElement;
	const save = (dialog: ReturnType<typeof within>) =>
		fireEvent.click(dialog.getByRole("button", { name: "Save changes" }));

	it("keeps the draft after a conflict and saves it on the new version", async () => {
		apiMock.updateTrackerEpic.mockImplementationOnce(async () => {
			stored = [
				{ ...stored[0], title: "Theirs", description: "New text", version: 2 },
			];
			throw new ApiError("stale", 409, "version_conflict");
		});
		const dialog = await edit();
		fireEvent.change(field(dialog, "Title"), { target: { value: "Mine" } });
		save(dialog);
		await dialog.findByText(/Someone else changed this Epic first/);
		await waitFor(() =>
			expect(field(dialog, "Description").value).toBe("New text"),
		);
		expect(field(dialog, "Title").value).toBe("Mine");

		apiMock.updateTrackerEpic.mockImplementationOnce(async () => {
			stored = [{ ...stored[0], title: "Mine", version: 3 }];
			return stored[0];
		});
		save(dialog);
		await screen.findByRole("region", { name: "CA-40 Mine" });
		expect(apiMock.updateTrackerEpic).toHaveBeenLastCalledWith(7, 40, {
			version: 2,
			title: "Mine",
		});
	});

	it("asks for a title, and tells the server's reason without closing", async () => {
		const dialog = await edit();
		fireEvent.change(field(dialog, "Title"), { target: { value: " " } });
		save(dialog);
		expect(dialog.getByRole("alert").textContent).toBe(
			"Enter a title for this Epic.",
		);
		expect(apiMock.updateTrackerEpic).not.toHaveBeenCalled();

		apiMock.updateTrackerEpic.mockRejectedValue(
			new ApiError("Title is too long", 400),
		);
		fireEvent.change(field(dialog, "Title"), { target: { value: "Long" } });
		save(dialog);
		await dialog.findByText("Title is too long");
		expect(field(dialog, "Title").value).toBe("Long");
	});

	it("sends nothing when nothing changed", async () => {
		const dialog = await edit();
		save(dialog);
		await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
		expect(apiMock.updateTrackerEpic).not.toHaveBeenCalled();
	});
});
