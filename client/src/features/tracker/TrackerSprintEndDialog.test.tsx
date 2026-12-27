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
vi.mock("../../shared/ToastContext", () => ({
	useShowToast: () => showToast,
}));

import { ApiError } from "../../api";
import { apiMock, resetApiMock } from "../../shared/apiMock.test-support";
import {
	makeProject,
	makeSprint,
	makeWorkItem,
} from "../../shared/trackerFixtures.test-support";
import { PlanningFields } from "./PlanningFields";
import { TrackerSprintsPanel } from "./TrackerSprintsPanel";
import type { PlanningFilter } from "./usePlanningFilter";
import { useProjectSprints } from "./useProjectSprints";

const status = (category: "backlog" | "completed" | "canceled") => ({
	id: 1,
	kind: "status" as const,
	name: category,
	position: 1,
	colour: "x",
	category,
});
const task = (
	id: number,
	category: Parameters<typeof status>[0] = "backlog",
	overrides: Partial<WorkItem> = {},
) =>
	makeWorkItem({
		id,
		key: `CA-${id}`,
		title: `Task ${id}`,
		status: status(category),
		projectId: 1,
		sprintId: 61,
		sprintPosition: id,
		...overrides,
	});

const project = makeProject({ id: 1, sprintsEnabled: true, canManage: true });
let stored: TrackerSprint[];
let items: WorkItem[];
const onReload = vi.fn(async () => {});
const ended = () => {
	stored = stored.map((s) =>
		s.id === 61 ? { ...s, state: "ended", version: s.version + 1 } : s,
	);
	return stored[0];
};

function Panel({ project }: { project: TrackerProject }) {
	return (
		<PlanningFields.Provider value={{ workspaceId: 7, members: [], onReload }}>
			<TrackerSprintsPanel
				workspaceId={7}
				project={project}
				projectSprints={useProjectSprints(7, project)}
				items={items}
				statuses={[]}
				epics={{ epics: [] } as never}
				filter={{ shows: () => true } as unknown as PlanningFilter}
				onMoveTask={vi.fn()}
				onReload={onReload}
				onAddTask={vi.fn()}
			/>
		</PlanningFields.Provider>
	);
}

/** Opens the dialog; `reload` is what a live event does to the page. */
async function open() {
	const panel = () => <Panel project={{ ...project }} />;
	const view = render(panel(), { wrapper: MemoryRouter });
	const button = await screen.findByRole("button", {
		name: "End sprint: Sprint 1",
	});
	button.focus();
	fireEvent.click(button);
	return { reload: () => act(async () => view.rerender(panel())) };
}
const dialog = () => screen.queryByRole("dialog", { name: "End Sprint 1?" });
const inside = () => within(dialog() as HTMLElement);
const select = (name: string | RegExp) =>
	inside().getByRole<HTMLSelectElement>("combobox", { name });
const choose = (name: string | RegExp, option: string) =>
	fireEvent.change(select(name), {
		target: {
			value: within(select(name)).getByRole<HTMLOptionElement>("option", {
				name: option,
			}).value,
		},
	});
const confirm = () =>
	act(async () => {
		fireEvent.click(inside().getByRole("button", { name: "End sprint" }));
	});
const ALL = "Move open tasks to";
const sent = () => apiMock.endTrackerSprint.mock.calls.map((call) => call[2]);

beforeEach(() => {
	stored = [
		makeSprint({ id: 61, number: 1, state: "running", version: 2 }),
		makeSprint({ id: 62, number: 2 }),
	];
	items = [
		task(1, "completed"),
		task(2, "completed"),
		task(3, "canceled"),
		task(4),
		task(5),
		task(6, "backlog", { sprintId: 62 }),
	];
	apiMock.listTrackerSprints.mockImplementation(async () => ({
		sprints: [...stored],
	}));
	apiMock.endTrackerSprint.mockImplementation(async () => ({
		sprint: ended(),
		created: null,
		completed: 2,
		canceled: 1,
		moved: 2,
	}));
});
afterEach(() => {
	cleanup();
	resetApiMock();
	showToast.mockReset();
	onReload.mockClear();
});

describe("ending a sprint", () => {
	it("shows the numbers and moves open Tasks to No sprint by default (S4.1)", async () => {
		await open();
		expect(inside().getByText("2 completed, 1 canceled, 2 open.")).toBeTruthy();
		expect(
			[...select(ALL).options].map((option) => option.textContent),
		).toEqual(["No sprint", "Sprint 2", "New sprint"]);
		expect(select(ALL).value).toBe("none");
		expect(select("CA-4 Task 4").selectedOptions[0].textContent).toBe(
			"Same as above",
		);
		expect(inside().getAllByRole("combobox")).toHaveLength(3);
		await confirm();
		expect(apiMock.endTrackerSprint.mock.calls).toEqual([
			[7, 61, { version: 2, moveTo: null, tasks: [] }],
		]);
		expect(dialog()).toBeNull();
		expect(screen.queryByRole("region", { name: "Sprint 1" })).toBeNull();
		expect(showToast.mock.calls).toEqual([["Sprint 1 ended.", "success"]]);
		expect(onReload).toHaveBeenCalledTimes(1);
		expect(document.activeElement).toBe(
			screen.getByRole("button", { name: "New sprint" }),
		);
	});

	it("sends a choice for all and for single Tasks (S4.2)", async () => {
		await open();
		choose(ALL, "Sprint 2");
		choose("CA-4 Task 4", "New sprint");
		choose("CA-5 Task 5", "No sprint");
		choose("CA-5 Task 5", "Same as above");
		await confirm();
		expect(sent()).toEqual([
			{ version: 2, moveTo: 62, tasks: [{ id: 4, moveTo: "new" }] },
		]);
	});

	it("asks for nothing without open Tasks, whatever was chosen before", async () => {
		const { reload } = await open();
		choose(ALL, "Sprint 2");
		choose("CA-4 Task 4", "New sprint");
		items = [task(1, "completed")];
		stored.pop();
		await reload();
		expect(inside().getByText(/No tasks need to move\./)).toBeTruthy();
		expect(inside().queryByRole("combobox")).toBeNull();
		await confirm();
		expect(sent()).toEqual([{ version: 2, moveTo: null, tasks: [] }]);
	});

	it("follows live changes and keeps the choices (S4.4)", async () => {
		const { reload } = await open();
		choose(ALL, "New sprint");
		choose("CA-4 Task 4", "No sprint");
		choose("CA-5 Task 5", "No sprint");
		items = [task(4), task(5, "completed"), task(7)];
		await reload();
		expect(inside().getByText("1 completed, 0 canceled, 2 open.")).toBeTruthy();
		expect(select("CA-7 Task 7").value).toBe("same");
		await confirm();
		expect(sent()).toEqual([
			{ version: 2, moveTo: "new", tasks: [{ id: 4, moveTo: null }] },
		]);
	});

	it("keeps a destination that is gone, and tells the refusal (S4.5)", async () => {
		const { reload } = await open();
		choose(ALL, "Sprint 2");
		stored.pop();
		await reload();
		expect(select(ALL).selectedOptions[0].textContent).toBe(
			"No longer available",
		);
		apiMock.endTrackerSprint.mockRejectedValueOnce(
			new ApiError("Choose another.", 409, "bad_destination"),
		);
		await confirm();
		expect(inside().getByRole("alert").textContent).toBe("Choose another.");
		choose(ALL, "No sprint");
		await confirm();
		expect(sent().map((body) => body.moveTo)).toEqual([62, null]);
		expect(dialog()).toBeNull();
	});

	it("tries again with the latest version after a conflict", async () => {
		await open();
		choose(ALL, "Sprint 2");
		apiMock.endTrackerSprint.mockImplementationOnce(async () => {
			stored[0] = { ...stored[0], version: 3 };
			throw new ApiError("x", 409, "version_conflict");
		});
		await confirm();
		expect(inside().getByRole("alert").textContent).toMatch(/end it again/);
		await confirm();
		expect(sent()).toEqual([
			{ version: 2, moveTo: 62, tasks: [] },
			{ version: 3, moveTo: 62, tasks: [] },
		]);
	});

	it.each([
		[new ApiError("Not found", 404), "This sprint is no longer available."],
		[
			new TypeError("failed"),
			"Couldn't end the sprint. Check your connection and try again.",
		],
	])("stays open after %s", async (error, text) => {
		await open();
		apiMock.endTrackerSprint.mockRejectedValueOnce(error);
		await confirm();
		expect(inside().getByRole("alert").textContent).toBe(text);
		expect(showToast).not.toHaveBeenCalled();
	});

	it("closes when someone else ends the sprint (S4.6)", async () => {
		const { reload } = await open();
		ended();
		await reload();
		await waitFor(() => expect(dialog()).toBeNull());
		expect(showToast.mock.calls).toEqual([["This sprint has ended.", "error"]]);
		expect(document.activeElement).toBe(
			screen.getByRole("button", { name: "New sprint" }),
		);
	});

	it("is not confused by a live event that comes before the answer", async () => {
		const { reload } = await open();
		let answer = (_value: object) => {};
		apiMock.endTrackerSprint.mockReturnValueOnce(
			new Promise((resolve) => {
				answer = resolve;
			}),
		);
		await confirm();
		await confirm();
		const sprint = ended();
		await reload();
		expect(dialog()).toBeTruthy();
		expect(showToast).not.toHaveBeenCalled();
		await act(async () => answer({ sprint }));
		expect(dialog()).toBeNull();
		expect(sent()).toHaveLength(1);
		expect(showToast.mock.calls).toEqual([["Sprint 1 ended.", "success"]]);
	});

	it("gives the focus back when it is canceled", async () => {
		await open();
		expect(document.activeElement).toBe(select(ALL));
		fireEvent.click(inside().getByRole("button", { name: "Cancel" }));
		expect(dialog()).toBeNull();
		expect(document.activeElement).toBe(
			screen.getByRole("button", { name: "End sprint: Sprint 1" }),
		);
		expect(apiMock.endTrackerSprint).not.toHaveBeenCalled();
	});
});
