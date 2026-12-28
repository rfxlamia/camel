import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../shared/apiRequest";
import { TrackerTimelinePanel } from "./TrackerTimelinePanel";
import type { TrackerProject, WorkItem } from "./trackerTypes";

const createTrackerPhase = vi.fn();
const listTrackerDependencies = vi.fn();
const createTrackerDependency = vi.fn();
const listTrackerBaselines = vi.fn();
const getTrackerBaseline = vi.fn();
vi.mock("../../api", async () => ({
	ApiError: (await import("../../shared/apiRequest")).ApiError,
	api: {
		createTrackerDependency: (...args: unknown[]) =>
			createTrackerDependency(...args),
		listTrackerDependencies: (...a: unknown[]) => listTrackerDependencies(...a),
		createTrackerPhase: (...a: unknown[]) => createTrackerPhase(...a),
		listTrackerBaselines: (...a: unknown[]) => listTrackerBaselines(...a),
		getTrackerBaseline: (...a: unknown[]) => getTrackerBaseline(...a),
	},
}));

const project = {
	id: 3,
	canManage: true,
	phases: [],
} as unknown as TrackerProject;
const onReload = vi.fn();
const onAddTask = vi.fn();

function renderPanel(p = project, userId?: number) {
	return render(
		<TrackerTimelinePanel
			userId={userId}
			workspaceId={7}
			project={p}
			itemsByPhase={new Map()}
			onReload={onReload}
			onAddTask={onAddTask}
		/>,
	);
}

beforeEach(() => {
	vi.setSystemTime(new Date("2026-12-09T12:00:00"));
	vi.clearAllMocks();
	listTrackerDependencies.mockResolvedValue({ dependencies: [] });
	listTrackerBaselines.mockResolvedValue({ baselines: [] });
});
afterEach(() => {
	cleanup();
	vi.useRealTimers();
});

describe("TrackerTimelinePanel add phase (#408)", () => {
	it("keeps Today borderless", () => {
		renderPanel();
		const today = screen.getByRole("button", { name: "Today" });
		expect(today.classList.contains("bg-ink")).toBe(false);
		expect(today.classList.contains("rounded-full")).toBe(false);
	});

	it("adds a phase from the form", async () => {
		createTrackerPhase.mockResolvedValue({ id: 2 });
		renderPanel();
		fireEvent.click(screen.getByRole("button", { name: "Timeline options" }));
		fireEvent.click(screen.getByRole("button", { name: "Add phase" }));
		const form = screen.getByRole("form", { name: "Add phase" });
		const add = within(form).getByRole("button", { name: "Add" });
		fireEvent.change(within(form).getByLabelText("Name"), {
			target: { value: "   " },
		});
		fireEvent.change(within(form).getByLabelText("Start date"), {
			target: { value: "2026-12-18" },
		});
		fireEvent.change(within(form).getByLabelText("End date"), {
			target: { value: "2026-12-18" },
		});
		expect((add as HTMLButtonElement).disabled).toBe(true);
		fireEvent.change(within(form).getByLabelText("Name"), {
			target: { value: "GA" },
		});
		fireEvent.click(add);
		await waitFor(() => expect(onReload).toHaveBeenCalledTimes(1));
		expect(createTrackerPhase).toHaveBeenCalledWith(7, 3, {
			name: "GA",
			startDate: "2026-12-18",
			endDate: "2026-12-18",
		});
		expect(screen.queryByRole("form", { name: "Add phase" })).toBe(null);
		expect(
			screen
				.getByRole("button", { name: "Timeline options" })
				.getAttribute("aria-expanded"),
		).toBe("false");
	});

	it("keeps the form and shows the error when adding fails", async () => {
		createTrackerPhase.mockRejectedValue(
			new ApiError("date must be YYYY-MM-DD", 400),
		);
		renderPanel();
		fireEvent.click(screen.getByRole("button", { name: "Timeline options" }));
		fireEvent.click(screen.getByRole("button", { name: "Add phase" }));
		const form = screen.getByRole("form", { name: "Add phase" });
		fireEvent.change(within(form).getByLabelText("Name"), {
			target: { value: "GA" },
		});
		fireEvent.change(within(form).getByLabelText("Start date"), {
			target: { value: "2026-12-18" },
		});
		fireEvent.change(within(form).getByLabelText("End date"), {
			target: { value: "2026-12-18" },
		});
		fireEvent.click(within(form).getByRole("button", { name: "Add" }));
		expect((await within(form).findByRole("alert")).textContent).toBe(
			"date must be YYYY-MM-DD",
		);
		expect(
			(within(form).getByLabelText("Name") as HTMLInputElement).value,
		).toBe("GA");
	});

	it("brings a newly saved phase outside the current range into view", async () => {
		const launch = {
			name: "Launch",
			startDate: "2027-01-15",
			endDate: "2027-01-15",
		};
		createTrackerPhase.mockResolvedValue({ id: 4 });
		renderPanel();
		fireEvent.click(screen.getByRole("button", { name: "Timeline options" }));
		fireEvent.click(screen.getByRole("button", { name: "Add phase" }));
		const form = within(screen.getByRole("form", { name: "Add phase" }));
		fireEvent.change(form.getByLabelText("Name"), {
			target: { value: launch.name },
		});
		fireEvent.change(form.getByLabelText("Start date"), {
			target: { value: launch.startDate },
		});
		fireEvent.change(form.getByLabelText("End date"), {
			target: { value: launch.endDate },
		});
		fireEvent.click(form.getByRole("button", { name: "Add" }));
		expect(await screen.findByText("Jan 4 to Jan 17")).toBeTruthy();
	});

	it("keeps the phase form inside Timeline options", () => {
		renderPanel();
		fireEvent.click(screen.getByRole("button", { name: "Timeline options" }));
		const options = within(
			screen.getByRole("group", { name: "Timeline options" }),
		);
		fireEvent.click(options.getByRole("button", { name: "Add phase" }));
		expect(options.getByRole("form", { name: "Add phase" })).toBeTruthy();
	});
	it("shows a member no way to add a phase", () => {
		renderPanel({ ...project, canManage: false });
		expect(
			screen.queryByRole("button", { name: "Timeline options" }),
		).toBeNull();
	});

	it("keeps an open form and its text when the role is lost", async () => {
		const view = renderPanel();
		fireEvent.click(screen.getByRole("button", { name: "Timeline options" }));
		fireEvent.click(screen.getByRole("button", { name: "Add phase" }));
		const name = screen.getByLabelText("Name") as HTMLInputElement;
		fireEvent.change(name, { target: { value: "GA" } });
		view.rerender(
			<TrackerTimelinePanel
				workspaceId={7}
				project={{ ...project, canManage: false }}
				itemsByPhase={new Map()}
				onReload={vi.fn()}
				onAddTask={vi.fn()}
			/>,
		);
		expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe(
			"GA",
		);
		fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
		expect(
			screen.queryByRole("button", { name: "Timeline options" }),
		).toBeNull();
		expect(screen.queryByRole("button", { name: "Add phase" })).toBeNull();
		await act(async () => {});
	});
});

describe("TrackerTimelinePanel task links (#406)", () => {
	const task = (id: number, startDate: string) =>
		({
			id,
			key: `T-${id}`,
			title: `Item ${id}`,
			phaseId: null,
			startDate,
			endDate: startDate,
			assignees: [],
			status: { name: "Todo", category: "backlog" },
		}) as unknown as WorkItem;
	const openItem = vi.fn();
	const move = vi.fn();
	const panel = (
		p: TrackerProject,
		tasks = [task(1, "2026-12-08"), task(2, "2026-12-10")],
	) => (
		<TrackerTimelinePanel
			onOpenItem={openItem}
			onReschedule={move}
			workspaceId={7}
			project={p}
			itemsByPhase={new Map([[null, tasks]])}
			onReload={vi.fn()}
			onAddTask={vi.fn()}
		/>
	);
	const list = () => screen.queryByRole("list", { name: "Task links" });

	function handle(task: number, side = "Blocks") {
		return screen.findByRole("button", { name: `${side}: T-${task}` });
	}

	it.each([
		["Blocks", 1, 2],
		["Blocked by", 2, 1],
	] as const)("creates a %s link by dragging onto a bar", async (side, predecessorId, successorId) => {
		render(panel(project));
		const start = await handle(1, side);
		const target = screen.getByRole("button", { name: /T-2 Item 2:/ });
		const hit = vi.spyOn(document, "elementFromPoint").mockReturnValue(target);
		try {
			fireEvent.pointerDown(start, { pointerId: 1, button: 0, clientX: 20 });
			fireEvent.pointerMove(start, { pointerId: 1, clientX: 100 });
			expect(screen.getByTestId("link-preview")).toBeTruthy();
			fireEvent.pointerUp(start, { pointerId: 1, clientX: 100 });
			await waitFor(() =>
				expect(createTrackerDependency).toHaveBeenCalledWith(7, 3, {
					predecessorId,
					successorId,
				}),
			);
			expect(listTrackerDependencies).toHaveBeenCalledTimes(2);
			expect(openItem).not.toHaveBeenCalled();
			expect(move).not.toHaveBeenCalled();
		} finally {
			hit.mockRestore();
		}
	});
	it("cancels a drag and ignores self links and duplicates", async () => {
		listTrackerDependencies.mockResolvedValue({
			dependencies: [{ predecessorId: 1, successorId: 2 }],
		});
		render(panel(project));
		const a = await handle(1);
		fireEvent.pointerDown(a, { pointerId: 1, button: 0 });
		fireEvent.pointerMove(a, { pointerId: 1, clientX: 100 });
		expect(screen.getByTestId("link-preview")).toBeTruthy();
		fireEvent.keyDown(a, { key: "Escape" });
		expect(screen.queryByTestId("link-preview")).toBeNull();
		fireEvent.pointerUp(a, { pointerId: 1 });
		expect(screen.queryByTestId("link-preview")).toBeNull();
		fireEvent.click(a);
		fireEvent.click(a);
		fireEvent.click(a);
		fireEvent.click(await handle(2, "Blocked by"));
		expect(createTrackerDependency).not.toHaveBeenCalled();
	});
	it("forgets the source when its bar disappears", async () => {
		const { rerender } = render(panel(project));
		fireEvent.click(await handle(1));
		rerender(panel(project, [task(2, "2026-12-10")]));
		fireEvent.click(await handle(2));
		expect(createTrackerDependency).not.toHaveBeenCalled();
	});
	it("reports a refused link and lets the user retry", async () => {
		createTrackerDependency.mockRejectedValueOnce(
			new ApiError("This link would create a cycle.", 400),
		);
		render(panel(project));
		fireEvent.click(await handle(1));
		fireEvent.click(await handle(2, "Blocked by"));
		expect((await screen.findByRole("alert")).textContent).toContain("cycle");
		fireEvent.click(await handle(1));
		fireEvent.click(await handle(2, "Blocked by"));
		await waitFor(() =>
			expect(createTrackerDependency).toHaveBeenCalledTimes(2),
		);
	});

	it("loads the project's links and follows a project update", async () => {
		listTrackerDependencies.mockResolvedValue({
			dependencies: [{ predecessorId: 1, successorId: 2 }],
		});
		const { rerender } = render(panel(project));
		await waitFor(() => expect(list()).toBeTruthy());
		expect(listTrackerDependencies).toHaveBeenCalledWith(7, 3);

		listTrackerDependencies.mockResolvedValue({ dependencies: [] });
		rerender(panel({ ...project }));
		await waitFor(() => expect(list()).toBeNull());
	});

	it("says when links can't load and keeps the timeline", async () => {
		listTrackerDependencies.mockRejectedValue(new Error("down"));
		render(panel(project));
		expect((await screen.findByRole("alert")).textContent).toBe(
			"Couldn't load task links.",
		);
		expect(screen.getByRole("button", { name: /T-1 Item 1:/ })).toBeTruthy();
	});
});

describe("TrackerTimelinePanel empty project (#471)", () => {
	const addTask = () => screen.queryByRole("button", { name: "Add task" });
	const addPhase = () => screen.queryAllByRole("button", { name: "Add phase" });
	const empty = () =>
		screen.queryByRole("heading", { name: "Nothing on the timeline yet" });
	const tasks = new Map([
		[
			null,
			[
				{
					id: 1,
					key: "T-1",
					title: "Item",
					phaseId: null,
					startDate: null,
					endDate: null,
					assignees: [],
					status: { name: "Todo", category: "backlog" },
				} as unknown as WorkItem,
			],
		],
	]);
	const panel = (
		p: TrackerProject,
		itemsByPhase = new Map<number | null, WorkItem[]>(),
		allItemsByPhase?: Map<number | null, WorkItem[]>,
	) => (
		<TrackerTimelinePanel
			workspaceId={7}
			project={p}
			itemsByPhase={itemsByPhase}
			allItemsByPhase={allItemsByPhase}
			onReload={onReload}
			onAddTask={onAddTask}
		/>
	);

	it("offers a manager a first task and a first phase", () => {
		render(panel(project));
		expect(empty()).toBeTruthy();
		expect(addPhase()).toHaveLength(0);
		fireEvent.click(screen.getByRole("button", { name: "Timeline options" }));
		expect(addPhase()).toHaveLength(1);
		expect(screen.getByText(/Timeline options/)).toBeTruthy();
		fireEvent.click(addTask() as HTMLElement);
		expect(onAddTask).toHaveBeenCalledTimes(1);
	});

	it("offers a member a first task only", () => {
		render(panel({ ...project, canManage: false }));
		expect(addTask()).toBeTruthy();
		expect(addPhase()).toHaveLength(0);
		expect(screen.queryByText(/phase/i)).toBeNull();
	});

	it.each([
		[
			"a phase",
			panel({
				...project,
				phases: [
					{ id: 9, name: "Build", startDate: null, endDate: null },
				] as TrackerProject["phases"],
			}),
		],
		["a Task", panel(project, tasks)],
		["a Task the filter hides", panel(project, new Map(), tasks)],
	])("shows the timeline once there is %s", async (_name, view) => {
		render(view);
		expect(empty()).toBeNull();
		expect(addTask()).toBeNull();
		await act(async () => {});
	});

	it("keeps an open phase form when the first Task arrives", async () => {
		const { rerender } = render(panel(project));
		fireEvent.click(screen.getByRole("button", { name: "Timeline options" }));
		fireEvent.click(addPhase()[0] as HTMLElement);
		fireEvent.change(screen.getByLabelText("Name"), {
			target: { value: "GA" },
		});
		rerender(panel(project, tasks));
		expect(empty()).toBeNull();
		expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe(
			"GA",
		);
		await act(async () => {});
	});
});

async function comparison() {
	fireEvent.click(
		await screen.findByRole("button", { name: "Timeline options" }),
	);
	return screen.findByRole("combobox", { name: "Compare with" });
}
describe("TrackerTimelinePanel baselines (#412)", () => {
	it("offers them also when the project has nothing on its Timeline", async () => {
		listTrackerBaselines.mockResolvedValue({
			baselines: [
				{
					id: 1,
					name: "Kickoff",
					createdAt: "2026-12-01T10:00:00.000Z",
					savedBy: "Jane",
				},
			],
		});
		renderPanel({ ...project, canManage: false });
		expect(await comparison()).toBeTruthy();
		expect(screen.queryByRole("button", { name: "Add phase" })).toBeNull();
	});

	it("compares the whole project while a filter hides Tasks", async () => {
		const summary = {
			id: 1,
			name: "Kickoff",
			createdAt: "2026-12-01T10:00:00.000Z",
			savedBy: "Jane",
		};
		listTrackerBaselines.mockResolvedValue({ baselines: [summary] });
		getTrackerBaseline.mockResolvedValue({
			...summary,
			phases: [],
			tasks: [
				{
					id: 4,
					key: "BL-4",
					title: "Hidden",
					phaseId: null,
					startDate: null,
					endDate: null,
					canceled: false,
				},
			],
		});
		const hidden = {
			id: 4,
			key: "BL-4",
			title: "Hidden",
			phaseId: null,
			assignees: [],
			status: { category: "started" },
		} as unknown as WorkItem;
		render(
			<TrackerTimelinePanel
				workspaceId={7}
				project={project}
				itemsByPhase={new Map()}
				allItemsByPhase={new Map([[null, [hidden]]])}
				onReload={onReload}
				onAddTask={onAddTask}
			/>,
		);
		fireEvent.change(await comparison(), { target: { value: "1" } });
		expect(
			await screen.findByText("Nothing has changed since this baseline."),
		).toBeTruthy();
	});
});

it("jumps to a leap month and pages by calendar months", () => {
	renderPanel();
	const zoom = screen.getByRole("combobox", { name: "Zoom" });
	fireEvent.change(zoom, { target: { value: "3" } });
	expect(screen.getByText("Dec 1, 2026 to Feb 28, 2027")).toBeTruthy();
	fireEvent.click(screen.getByRole("button", { name: "Jump to date" }));
	fireEvent.change(screen.getByLabelText("Go to date"), {
		target: { value: "2027-12-30" },
	});
	fireEvent.click(screen.getByRole("button", { name: "Go" }));
	expect(screen.getByText("Dec 1, 2027 to Feb 29, 2028")).toBeTruthy();
	fireEvent.click(screen.getByRole("button", { name: "Next" }));
	expect(screen.getByText("Mar 1, 2028 to May 31, 2028")).toBeTruthy();
	fireEvent.click(screen.getByRole("button", { name: "Today" }));
	expect(screen.getByText("Dec 1, 2026 to Feb 28, 2027")).toBeTruthy();
});

it("remembers project zoom separately for each person", () => {
	const key = "camel:timeline-zoom:678";
	try {
		const panel = renderPanel(project, 678);
		const zoom = () =>
			screen.getByRole("combobox", { name: "Zoom" }) as HTMLSelectElement;
		fireEvent.change(zoom(), { target: { value: "6" } });
		expect(screen.getByText("Dec 1, 2026 to May 31, 2027")).toBeTruthy();
		panel.unmount();
		const other = renderPanel(project, 679);
		expect(zoom().value).toBe("14");
		other.unmount();
		renderPanel(project, 678);
		expect(zoom().value).toBe("6");
		fireEvent.change(zoom(), { target: { value: "7" } });
		expect(screen.getByText("Dec 7 to Dec 13")).toBeTruthy();
	} finally {
		localStorage.removeItem(key);
	}
});
