import type {
	DndContextProps,
	DragOverEvent,
	DragStartEvent,
} from "@dnd-kit/core";
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/react";
import { type ReactNode, useState } from "react";
import { MemoryRouter, useLocation, useNavigate } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, api } from "../../api";
import Toast from "../../shared/Toast";
import { ToastProvider, useToastState } from "../../shared/ToastContext";
import { makeProject } from "../../shared/trackerFixtures.test-support";
import type { Card, Column, WorkItem } from "../../types";
import { BoardPageSurface } from "./BoardPageSurface";

const workspace = vi.hoisted(() => ({
	viewMode: "board" as "board" | "list" | "timeline",
	setViewMode: vi.fn(),
}));
const dragContext = vi.hoisted(() => ({
	current: null as DndContextProps | null,
}));

vi.mock("@dnd-kit/core", async (importOriginal) => {
	const actual = await importOriginal<typeof import("@dnd-kit/core")>();
	return {
		...actual,
		DndContext: (props: DndContextProps & { children?: ReactNode }) => {
			dragContext.current = props;
			return <actual.DndContext {...props} />;
		},
	};
});

vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({
		activeWorkspaceId: 7,
		activeWorkspace: { id: 7, timezone: "UTC" },
		boardViewMode: workspace.viewMode,
		setBoardViewMode: workspace.setViewMode,
	}),
}));

const PROJECT = 5;
const BUG = {
	id: 20,
	kind: "label" as const,
	name: "Bug",
	position: 1,
	colour: "",
};

function card(id: number, title: string, overrides: Partial<Card> = {}): Card {
	return {
		id,
		key: `CAM-${id}`,
		columnId: 1,
		title,
		description: "",
		position: id,
		version: 3,
		createdAt: "2026-12-01T00:00:00Z",
		updatedAt: "2026-12-01T00:00:00Z",
		startedAt: null,
		doneAt: null,
		dueDate: null,
		assignees: [],
		projectId: null,
		...overrides,
	};
}

function column(
	id: number,
	title: string,
	cards: Card[],
	overrides: Partial<Column> = {},
): Column {
	return {
		id,
		title,
		position: id,
		wipLimit: null,
		policy: "",
		isDone: false,
		statusRole: "backlog" as const,
		isSignable: false,
		signableAssigneeId: null,
		color: null,
		cards: cards.map((c) => ({ ...c, columnId: id })),
		...overrides,
	};
}

const mine = { projectId: PROJECT };
const board = [
	column(1, "Ready", [
		card(1, "Loose task"),
		card(2, "First of mine", { ...mine, labels: [BUG] }),
		card(3, "Other project", { projectId: 6 }),
		card(4, "Second of mine", mine),
	]),
	column(2, "Review", [card(5, "Third of mine", mine), card(6, "Not mine")], {
		wipLimit: 3,
	}),
	column(3, "Hidden", [
		card(7, "Other project two", { projectId: 6 }),
		card(8, "Loose task two"),
	]),
];

const status = {
	id: 1,
	kind: "status" as const,
	name: "Backlog",
	position: 1,
	colour: "",
	category: "backlog" as const,
};
const STATUSES = [
	status,
	{ ...status, id: 2, name: "Done", position: 2, category: "completed" },
	{ ...status, id: 3, name: "Canceled", position: 3, category: "canceled" },
] as (typeof status)[];

/** A task with no column, as `GET /work-items` returns it. */
function loose(
	id: number,
	title: string,
	overrides: Partial<WorkItem> = {},
): WorkItem {
	return {
		id,
		key: `CAM-${id}`,
		source: "tracker",
		title,
		description: "",
		projectId: PROJECT,
		status,
		priority: null,
		labels: [],
		assignees: [],
		version: 1,
		createdAt: "2026-12-01T00:00:00Z",
		updatedAt: "2026-12-01T00:00:00Z",
		...overrides,
	};
}

type FillFirst = (fill: () => void) => void;

function Fixture({
	initial,
	onReady,
	unplaced = [],
	sprint,
}: {
	initial: Column[] | null;
	onReady?: FillFirst;
	unplaced?: WorkItem[];
	sprint?: number;
}) {
	const [columns, setColumns] = useState<Column[] | null>(initial);
	// Lets a test fill the first column, as a refresh after a create would.
	onReady?.(() =>
		setColumns(
			(cols) =>
				cols?.map((col, i) =>
					i === 0 ? { ...col, wipLimit: col.cards.length } : col,
				) ?? null,
		),
	);
	return (
		<BoardPageSurface
			project={{ id: PROJECT, unplaced, sprint }}
			board={{
				columns,
				setColumns,
				showSubtasks: false,
				setShowSubtasks: vi.fn(),
				metrics: null,
				activity: [],
				loadError: false,
				refreshTick: 0,
				refresh: async () => {},
				cancelScheduledRefresh: () => {},
				saveCard: async () => "saved",
				deleteCard: async () => {},
				agentEvents: [],
				connectionRevision: 0,
				clearAgentEvents: () => {},
				clearFollowUpAgentEvents: () => {},
				ticketIntakeEvents: [],
				subscribeTrackerEvents: () => () => {},
				subscribeFocusEvents: () => () => {},
				subscribeCardEvents: () => () => {},
				subscribeMembershipEvents: () => () => {},
				refreshTrackerList: () => {},
				registerRefreshTrackerList: () => {},
			}}
		/>
	);
}

function ToastHost() {
	const toast = useToastState();
	return toast ? <Toast {...toast} /> : null;
}

function Location() {
	const { pathname, search } = useLocation();
	const navigate = useNavigate();
	return (
		<>
			<output data-testid="location">{pathname + search}</output>
			<button type="button" onClick={() => navigate(-1)}>
				Go back
			</button>
		</>
	);
}

async function renderBoard(
	initial: Column[] | null = board,
	onReady?: FillFirst,
	unplaced?: WorkItem[],
	sprint?: number,
) {
	await act(async () => {
		render(
			<MemoryRouter initialEntries={[`/projects/${PROJECT}?view=board`]}>
				<ToastProvider>
					<Fixture
						initial={initial}
						onReady={onReady}
						unplaced={unplaced}
						sprint={sprint}
					/>
					<Location />
					<ToastHost />
				</ToastProvider>
			</MemoryRouter>,
		);
	});
}

const region = (name: string) => within(screen.getByRole("region", { name }));
const titles = (name: string) =>
	region(name)
		.queryAllByText(/mine$|task|Other project/)
		.map((node) => node.textContent);

function chooseFilter(group: string, name: string) {
	const trigger = screen.getByRole("button", { name: /^Filters/ });
	if (trigger.getAttribute("aria-expanded") !== "true")
		fireEvent.click(trigger);
	const panel = screen.getByRole("group", { name: "Filter cards" });
	fireEvent.click(
		within(within(panel).getByRole("group", { name: group })).getByRole(
			"button",
			{ name },
		),
	);
}

beforeEach(() => {
	workspace.viewMode = "board";
	vi.spyOn(api, "getWorkspaceMembers").mockResolvedValue({ members: [] });
	vi.spyOn(api, "listTrackerVocabularies").mockImplementation(
		async (_workspaceId, kind) =>
			kind === "label"
				? [BUG, { ...BUG, id: 21, name: "Docs" }]
				: kind === "status"
					? STATUSES
					: [],
	);
	vi.spyOn(api, "listTrackerProjects").mockResolvedValue([]);
});

afterEach(() => {
	cleanup();
	dragContext.current = null;
	vi.restoreAllMocks();
	workspace.setViewMode.mockClear();
});

describe("project Board (#480)", () => {
	it("leaves the repair of the workspace's columns to Tasks (#472)", async () => {
		await renderBoard();
		const warning = within(
			screen.getByRole("region", { name: "Missing columns" }),
		);
		expect(warning.getByRole("button", { name: "Fix in Tasks" })).toBeTruthy();
		expect(warning.queryByRole("combobox")).toBeNull();
	});

	it("shows the workspace's columns in order with only this project's cards", async () => {
		await renderBoard();

		expect(
			screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent),
		).toEqual(["Ready", "Review", "Hidden"]);
		expect(titles("Ready")).toEqual(["First of mine", "Second of mine"]);
		expect(titles("Review")).toEqual(["Third of mine"]);
		expect(titles("Hidden")).toEqual([]);
	});

	it("counts the project's cards, but a WIP limit keeps the whole column", async () => {
		await renderBoard();

		expect(region("Ready").getByText("2")).toBeTruthy();
		expect(region("Review").getByText(/2 \/ 3/)).toBeTruthy();
		expect(region("Hidden").getByText("0")).toBeTruthy();
	});

	it("keeps the whole-column count on a limited Done column narrowed by completion", async () => {
		const today = new Date().toISOString();
		await renderBoard([
			column(
				1,
				"Done",
				[
					card(1, "Done task", { doneAt: today }),
					card(2, "Done by mine", { ...mine, doneAt: today }),
					card(3, "Old task", { doneAt: "2020-01-01T00:00:00Z" }),
				],
				{ isDone: true, wipLimit: 9 },
			),
		]);
		expect(region("Done").getByText(/3 \/ 9/)).toBeTruthy();

		fireEvent.click(
			region("Done").getByRole("button", { name: "Completion date" }),
		);
		fireEvent.click(await screen.findByRole("button", { name: "Hari ini" }));

		expect(region("Done").getByText(/2 \/ 9/)).toBeTruthy();
	});

	it("tells an empty project column apart from one a filter emptied", async () => {
		await renderBoard();
		expect(region("Hidden").getByText("Nothing here yet.")).toBeTruthy();
		expect(screen.queryByText("No matching cards")).toBeNull();

		chooseFilter("Label", "Bug");

		expect(titles("Ready")).toEqual(["First of mine"]);
		expect(region("Review").getByText("No matching cards")).toBeTruthy();
		expect(region("Hidden").getByText("Nothing here yet.")).toBeTruthy();
	});

	it("judges no matches on the project's cards only", async () => {
		await renderBoard([
			column(1, "Ready", [
				card(1, "Loose task", { labels: [BUG] }),
				card(2, "First of mine", mine),
			]),
		]);

		chooseFilter("Label", "Bug");

		expect(screen.getByText("No cards match these filters.")).toBeTruthy();
	});

	it("is a Board whatever view the workspace Tasks remembers", async () => {
		workspace.viewMode = "list";
		await renderBoard();

		expect(screen.queryByRole("tablist", { name: "Tasks view" })).toBeNull();
		expect(titles("Ready")).toEqual(["First of mine", "Second of mine"]);
		expect(workspace.setViewMode).not.toHaveBeenCalled();
	});

	it("opens a card by its key, and Back returns to the project Board", async () => {
		await renderBoard();

		fireEvent.click(
			screen.getByRole("button", { name: "Open details for First of mine" }),
		);
		expect(screen.getByTestId("location").textContent).toBe(
			"/projects/5?view=board&task=CAM-2",
		);

		fireEvent.click(screen.getByRole("button", { name: "Go back" }));
		expect(screen.getByTestId("location").textContent).toBe(
			"/projects/5?view=board",
		);
	});

	it("changes no card when it opens or filters", async () => {
		const move = vi.spyOn(api, "moveCard");
		const update = vi.spyOn(api, "updateCard");
		await renderBoard();
		chooseFilter("Label", "Bug");
		chooseFilter("Label", "Docs");

		expect(move).not.toHaveBeenCalled();
		expect(update).not.toHaveBeenCalled();
	});
});

describe("moving a card on the project Board (#480)", () => {
	const start = (id: number): DragStartEvent => ({
		active: {
			id: `card-${id}`,
			data: { current: {} },
			rect: { current: { initial: null, translated: null } },
		},
		activatorEvent: new Event("pointerdown"),
	});
	const over = (active: number, target: string): DragOverEvent => ({
		...start(active),
		collisions: null,
		delta: { x: 0, y: 0 },
		over: {
			id: target,
			disabled: false,
			data: { current: {} },
			rect: { top: 0, right: 1, bottom: 1, left: 0, width: 1, height: 1 },
		},
	});
	async function drag(active: number, target: string) {
		act(() => dragContext.current?.onDragStart?.(start(active)));
		act(() => dragContext.current?.onDragOver?.(over(active, target)));
		await act(async () => {
			await dragContext.current?.onDragEnd?.(over(active, target));
		});
	}

	it("sends the place in the whole column, past other projects' cards", async () => {
		const move = vi.spyOn(api, "moveCard").mockResolvedValue(card(2, "x"));
		await renderBoard();

		// Second of mine sits at index 3: a loose and another project's card
		// are hidden between them.
		await drag(2, "card-4");

		expect(move).toHaveBeenCalledWith(7, 2, {
			toColumnId: 1,
			index: 3,
			version: 3,
		});
		expect(titles("Ready")).toEqual(["Second of mine", "First of mine"]);
	});

	it("drops after the hidden cards of a column that looks empty", async () => {
		const move = vi.spyOn(api, "moveCard").mockResolvedValue(card(2, "x"));
		await renderBoard();

		await drag(2, "col-3");

		expect(move).toHaveBeenCalledWith(7, 2, {
			toColumnId: 3,
			index: 2,
			version: 3,
		});
		expect(titles("Hidden")).toEqual(["First of mine"]);
	});
});

describe("shared columns on the project Board (#480)", () => {
	function openFilters() {
		fireEvent.click(screen.getByRole("button", { name: /^Filters/ }));
		return within(screen.getByRole("group", { name: "Filter cards" }));
	}
	/** Types a title into the open composer and sends it. */
	async function submitTask(title: string) {
		fireEvent.change(screen.getByRole("combobox", { name: "Task title" }), {
			target: { value: title },
		});
		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: "Add to board" }));
		});
	}
	const spyCreate = () =>
		vi.spyOn(api, "createCard").mockResolvedValue(card(99, "New", mine));

	it("offers no Project or Sprint filter", async () => {
		const sprints = vi.spyOn(api, "listWorkspaceSprints");
		await renderBoard();
		const panel = openFilters();

		expect(panel.getByRole("button", { name: "Due this week" })).toBeTruthy();
		expect(panel.getByRole("group", { name: "Label" })).toBeTruthy();
		expect(panel.getByText("Assignee")).toBeTruthy();
		expect(panel.queryByText(/project/i)).toBeNull();
		expect(panel.queryByText(/sprint/i)).toBeNull();
		expect(sprints).not.toHaveBeenCalled();
	});

	it("has no controls that change the shared columns", async () => {
		await renderBoard();

		fireEvent.click(screen.getByRole("button", { name: "Edit Ready column" }));
		expect(
			screen.getByDisplayValue("Ready").closest("fieldset"),
		).toHaveProperty("disabled", true);
		expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
		expect(screen.queryByRole("button", { name: /add column/i })).toBeNull();
	});

	it("points to Tasks when the workspace has no columns", async () => {
		await renderBoard([]);
		expect(screen.getByText("No columns yet")).toBeTruthy();
		expect(screen.queryByText("Start your board")).toBeNull();

		fireEvent.click(
			screen.getByRole("button", { name: "Set up columns in Tasks" }),
		);

		expect(workspace.setViewMode).toHaveBeenCalledWith("board");
		expect(screen.getByTestId("location").textContent).toBe("/board");
	});

	it("puts a new task in the first Backlog column and in this project", async () => {
		const create = spyCreate();
		await renderBoard();

		fireEvent.click(region("Review").getByRole("button", { name: "Add card" }));
		await submitTask("From a column");
		fireEvent.click(screen.getByRole("button", { name: "New task" }));
		await submitTask("From the toolbar");

		expect(create.mock.calls.map(([, payload]) => payload)).toEqual([
			{ columnId: 1, title: "From a column", projectId: PROJECT },
			{ columnId: 1, title: "From the toolbar", projectId: PROJECT },
		]);
	});

	it("still names the project when the project list failed to load", async () => {
		vi.spyOn(api, "listTrackerProjects").mockRejectedValue(
			new Error("offline"),
		);
		const create = spyCreate();
		await renderBoard();

		fireEvent.click(screen.getByRole("button", { name: "New task" }));
		await submitTask("Offline list");

		expect(create.mock.calls[0]?.[1]).toMatchObject({ projectId: PROJECT });
	});

	it("says so when the server refuses the project", async () => {
		vi.spyOn(api, "createCard").mockRejectedValue(
			new ApiError("Invalid task", 400, undefined, undefined, {
				projectId: "Project not found",
			}),
		);
		await renderBoard();

		fireEvent.click(screen.getByRole("button", { name: "New task" }));
		await submitTask("Too late");

		expect(
			screen.getByText(
				"Couldn't add the card to this project. Reload the page and try again.",
			),
		).toBeTruthy();
	});

	describe("filtered by a sprint (#409)", () => {
		const inSprint = [
			column(1, "Ready", [
				card(2, "First of mine", { ...mine, sprintId: 61 }),
				card(4, "Second of mine", mine),
			]),
		];
		const add = async () => {
			await renderBoard(inSprint, undefined, undefined, 61);
			fireEvent.click(screen.getByRole("button", { name: "New task" }));
			await submitTask("New");
		};

		it("puts a new card into that sprint", async () => {
			spyCreate();
			const move = vi
				.spyOn(api, "moveTaskInSprint")
				.mockResolvedValue({} as WorkItem);
			await add();
			expect(titles("Ready")).toEqual(["First of mine"]);
			expect(move.mock.calls).toEqual([
				[7, "CAM-99", { version: 3, sprintId: 61, fromSprintId: null }],
			]);
		});

		it("keeps the card and says so when the sprint refuses it", async () => {
			const create = spyCreate();
			vi.spyOn(api, "moveTaskInSprint").mockRejectedValue(
				new ApiError("Reopen this task before adding it to a sprint.", 400),
			);
			await add();
			expect(
				screen.getByText(
					"Card created, but not in the sprint you filter by. Reopen this task before adding it to a sprint.",
				),
			).toBeTruthy();
			expect(create).toHaveBeenCalledTimes(1);
			expect(screen.queryByDisplayValue("New")).toBeNull();
		});

		it("leaves a card of another project alone", async () => {
			vi.spyOn(api, "listTrackerProjects").mockResolvedValue([
				makeProject({ id: 6, name: "Elsewhere" }),
			]);
			const create = spyCreate();
			const move = vi.spyOn(api, "moveTaskInSprint");
			await renderBoard(inSprint, undefined, undefined, 61);
			fireEvent.click(screen.getByRole("button", { name: "New task" }));
			const title = screen.getByRole("combobox", { name: "Task title" });
			fireEvent.change(title, { target: { value: "New " } });
			fireEvent.keyDown(title, { key: "@" });
			const fields = await screen.findAllByRole("option");
			const steps = fields.findIndex((f) => f.textContent?.includes("Project"));
			for (let i = 0; i < steps; i++) {
				fireEvent.keyDown(title, { key: "ArrowDown" });
			}
			fireEvent.keyDown(title, { key: "Enter" });
			await screen.findByRole("listbox", { name: "Project options" });
			fireEvent.keyDown(title, { key: "Enter" });
			await act(async () => {
				fireEvent.click(screen.getByRole("button", { name: "Add to board" }));
			});
			expect(create.mock.calls[0]?.[1]).toMatchObject({ projectId: 6 });
			expect(move).not.toHaveBeenCalled();
		});
	});

	it("moves focus to the column settings when Add card is no longer available", async () => {
		const full = [column(1, "Ready", [card(2, "First of mine", mine)])];
		let release: () => void = () => {};
		vi.spyOn(api, "createCard").mockImplementation(async () => {
			release();
			return card(99, "New", mine);
		});
		await renderBoard(full, (setLimit) => {
			release = setLimit;
		});
		fireEvent.click(region("Ready").getByRole("button", { name: "Add card" }));
		await submitTask("Last one that fits");

		expect(document.activeElement).toBe(
			screen.getByRole("button", { name: "Edit Ready column" }),
		);
	});
});

describe("Unplaced on the project Board (#480)", () => {
	const items = [
		loose(31, "Old idea", { labels: [BUG] }),
		loose(32, "Finished before", { status: STATUSES[1] }),
		loose(33, "Dropped plan", { status: STATUSES[2] }),
	];
	const renderUnplaced = (unplaced: WorkItem[], columns = board) =>
		renderBoard(columns, undefined, unplaced);
	const group = () => screen.queryByRole("region", { name: "Unplaced" });

	it("is absent when every task has a column", async () => {
		await renderUnplaced([]);
		expect(group()).toBeNull();
	});

	it("comes first and lists tasks without a column, whatever their status", async () => {
		await renderUnplaced(items);

		expect(
			screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent),
		).toEqual(["Unplaced", "Ready", "Review", "Hidden"]);
		expect(region("Unplaced").getByText("3")).toBeTruthy();
		expect(
			region("Unplaced")
				.getAllByRole("link")
				.map((link) => link.textContent),
		).toEqual([
			"CAM-31Old ideaBacklog",
			"CAM-32Finished beforeDone",
			"CAM-33Dropped planCanceled",
		]);
	});

	it("opens a task by its key and cannot be dragged", async () => {
		const move = vi.spyOn(api, "moveCard");
		await renderUnplaced(items);
		const link = region("Unplaced").getByRole("link", { name: /Old idea/ });
		expect(link.getAttribute("draggable")).toBe("false");
		expect(link.closest('[aria-roledescription="sortable"]')).toBeNull();

		fireEvent.click(link);

		expect(screen.getByTestId("location").textContent).toBe(
			"/projects/5?view=board&task=CAM-31",
		);
		expect(move).not.toHaveBeenCalled();
	});

	it("follows the filters and goes away when none match", async () => {
		await renderUnplaced(items);
		chooseFilter("Label", "Bug");
		expect(region("Unplaced").getAllByRole("link")).toHaveLength(1);
		expect(region("Unplaced").getByText("1")).toBeTruthy();

		chooseFilter("Label", "Bug");
		chooseFilter("Label", "Docs");
		expect(group()).toBeNull();
		expect(screen.getByText("No cards match these filters.")).toBeTruthy();
	});

	it("counts a matching unplaced task as a match", async () => {
		await renderUnplaced(
			[items[0]],
			[column(1, "Ready", [card(2, "First of mine", mine)])],
		);
		chooseFilter("Label", "Bug");
		expect(screen.queryByText("No cards match these filters.")).toBeNull();
	});

	it("finds a task due this week by its end date", async () => {
		const today = new Date().toISOString().slice(0, 10);
		await renderUnplaced([
			loose(34, "Due now", { endDate: today }),
			loose(35, "Undated"),
		]);
		fireEvent.click(screen.getByRole("button", { name: /^Filters/ }));
		fireEvent.click(screen.getByRole("button", { name: "Due this week" }));

		expect(
			region("Unplaced")
				.getAllByRole("link")
				.map((link) => link.textContent),
		).toEqual(["CAM-34Due nowBacklog"]);
	});

	it("still shows, with its filters, when the workspace has no columns", async () => {
		await renderUnplaced(items, []);
		expect(screen.getByText("No columns yet")).toBeTruthy();
		expect(region("Unplaced").getAllByRole("link")).toHaveLength(3);
		expect(screen.getByRole("button", { name: /^Filters/ })).toBeTruthy();
	});
});
