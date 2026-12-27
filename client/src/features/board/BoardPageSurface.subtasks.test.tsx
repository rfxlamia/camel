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
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, api } from "../../api";
import Toast from "../../shared/Toast";
import { ToastProvider, useToastState } from "../../shared/ToastContext";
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

const parent = { id: 2, key: "CAM-2", title: "Launch" };
const counts = { done: 1, total: 2, canceled: 1 };
const tasks = [
	card(1, "Loose"),
	card(2, "Launch", { projectId: 5, epicId: 8, subtasks: counts }),
];
const child = card(3, "Copy", {
	projectId: 5,
	projectName: "Web",
	epicId: 8,
	parent,
});

/** The Board as the server sends it: Subtask cards only on request. */
const board = (withSubtasks: boolean): Column[] => [
	column(1, "Backlog", [], { statusRole: "backlog", wipLimit: 3 }),
	column(
		2,
		"Doing",
		withSubtasks ? ([tasks[0], child, tasks[1]] as Card[]) : tasks,
		{ wipLimit: 2, subtaskCount: 1 },
	),
];

const refresh = vi.fn(async () => {});

function Fixture({
	shown,
	project,
	initial = board(shown),
}: {
	shown: boolean;
	project?: { id: number; epic?: number | null; unplaced: WorkItem[] };
	initial?: Column[];
}) {
	const [show, setShow] = useState(shown);
	const [columns, setColumns] = useState<Column[] | null>(initial);
	return (
		<BoardPageSurface
			project={project}
			board={
				{
					columns,
					setColumns,
					showSubtasks: show,
					setShowSubtasks: (next: boolean) => {
						setShow(next);
						setColumns(board(next));
					},
					loadError: false,
					refresh,
					cancelScheduledRefresh: () => {},
					saveCard: async () => "saved",
					deleteCard: async () => {
						throw new ApiError("Has Subtasks.", 409, "task_has_subtasks");
					},
					subscribeTrackerEvents: () => () => {},
					subscribeCardEvents: () => () => {},
				} as never
			}
		/>
	);
}

function Location() {
	const { pathname, search } = useLocation();
	return <output data-testid="location">{pathname + search}</output>;
}

function ToastHost() {
	const toast = useToastState();
	return toast ? <Toast {...toast} /> : null;
}

async function renderBoard(props: Parameters<typeof Fixture>[0]) {
	await act(async () => {
		render(
			<MemoryRouter initialEntries={["/board"]}>
				<ToastProvider>
					<Fixture {...props} />
					<Location />
					<ToastHost />
				</ToastProvider>
			</MemoryRouter>,
		);
	});
}

const doing = () => within(screen.getByRole("region", { name: "Doing" }));
const toggle = () => screen.getByRole("checkbox", { name: "Show subtasks" });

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

beforeEach(() => {
	workspace.viewMode = "board";
	vi.spyOn(api, "listWorkItems").mockResolvedValue([]);
	vi.spyOn(api, "getWorkspaceMembers").mockResolvedValue({ members: [] });
	vi.spyOn(api, "listTrackerVocabularies").mockResolvedValue([]);
	vi.spyOn(api, "listTrackerProjects").mockResolvedValue([]);
	vi.spyOn(api, "listWorkspaceSprints").mockResolvedValue({ sprints: [] });
});

afterEach(() => {
	cleanup();
	dragContext.current = null;
	vi.restoreAllMocks();
	refresh.mockClear();
});

describe("Subtasks on the Board (#476)", () => {
	it("shows them on request, in their own column, under their Task's key", async () => {
		await renderBoard({ shown: false });
		expect(screen.queryByText("Show subtasks")).toBeNull();
		fireEvent.click(screen.getByRole("button", { name: "Filters" }));
		expect(toggle()).toHaveProperty("checked", false);
		expect(doing().queryByText("Copy")).toBeNull();
		expect(doing().getByText("Subtasks: 1 of 2 done, 1 canceled")).toBeTruthy();

		fireEvent.click(toggle());
		expect(toggle()).toHaveProperty("checked", true);
		expect(screen.getByRole("button", { name: "Filters" })).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "Due this week" }));
		fireEvent.click(screen.getByRole("button", { name: "Clear all" }));
		if (!screen.queryByText("Show subtasks"))
			fireEvent.click(screen.getByRole("button", { name: "Filters" }));
		expect(toggle()).toHaveProperty("checked", true);
		expect(doing().getByText("Copy")).toBeTruthy();
		expect(doing().getByText("Subtask of").textContent).toBe(
			"Subtask of CAM-2",
		);
		expect(doing().getByText("Subtasks: 1 of 2 done, 1 canceled")).toBeTruthy();
	});

	it("never counts them, with a WIP limit or not", async () => {
		await renderBoard({ shown: true });
		expect(doing().getByTitle("WIP limit reached").textContent).toContain(
			"2 / 2",
		);
		expect(screen.queryByText(/WIP over/)).toBeNull();
	});

	it("opens a Subtask in its drawer", async () => {
		await renderBoard({ shown: true });
		fireEvent.click(doing().getByText("Copy"));
		fireEvent.click(
			doing().getByRole("button", { name: "Open details for Copy" }),
		);
		expect(screen.getByTestId("location").textContent).toBe(
			"/board?task=CAM-3",
		);
	});

	it("lets a Subtask's project be read, not changed", async () => {
		await renderBoard({ shown: true });
		expect(doing().getByText("Web")).toBeTruthy();
		expect(doing().queryByRole("button", { name: "Project: Web" })).toBeNull();
	});

	it("keeps a Subtask with its Task's project and Epic", async () => {
		const project = { id: 5, epic: 8, unplaced: [] };
		await renderBoard({ shown: true, project });
		expect(doing().getByText("Copy")).toBeTruthy();
		expect(doing().queryByText("Loose")).toBeNull();
		cleanup();
		await renderBoard({ shown: true, project: { ...project, epic: 9 } });
		expect(doing().queryByText("Copy")).toBeNull();
	});

	it("shows the progress of a Task without a column", async () => {
		const unplaced = {
			...tasks[1],
			id: 30,
			key: "CAM-30",
			source: "tracker",
			status: { id: 1, name: "Backlog" },
		} as unknown as WorkItem;
		await renderBoard({
			shown: false,
			project: { id: 5, unplaced: [unplaced] },
		});
		const card = screen.getByRole("link", { name: /CAM-30/ });
		expect(card.textContent).toContain("Subtasks: 1 of 2 done, 1 canceled");
	});

	it("leaves them out of Timeline", async () => {
		workspace.viewMode = "timeline";
		await renderBoard({ shown: true });
		expect(
			screen.queryByRole("checkbox", { name: "Show subtasks" }),
		).toBeNull();
		expect(screen.getAllByText("Launch").length).toBeGreaterThan(0);
		expect(screen.queryByText("Copy")).toBeNull();
	});

	it.each([
		{ shown: false, expected: { index: 1 } },
		{ shown: true, expected: { index: 2, withSubtasks: true } },
	])("moves a card between the cards the member sees: $shown", async ({
		shown,
		expected,
	}) => {
		const move = vi.spyOn(api, "moveCard").mockResolvedValue(tasks[0] as Card);
		await renderBoard({ shown });
		await drag(1, "card-2");
		expect(move).toHaveBeenCalledExactlyOnceWith(7, 1, {
			toColumnId: 2,
			version: 3,
			...expected,
		});
	});

	it("moves a Subtask to another column", async () => {
		const move = vi.spyOn(api, "moveCard").mockResolvedValue(child);
		await renderBoard({ shown: true });
		await drag(3, "col-1");
		expect(move).toHaveBeenCalledExactlyOnceWith(7, 3, {
			toColumnId: 1,
			index: 0,
			version: 3,
			withSubtasks: true,
		});
	});

	it("reads the index's meaning from the cards, not from the setting", async () => {
		const move = vi.spyOn(api, "moveCard").mockResolvedValue(tasks[0] as Card);
		await renderBoard({ shown: true, initial: board(false) });
		await drag(1, "card-2");
		expect(move.mock.lastCall?.[2]).not.toHaveProperty("withSubtasks");
	});

	it("reloads after a refused move and a refused deletion", async () => {
		vi.spyOn(api, "moveCard").mockRejectedValue(new ApiError("Full", 409));
		await renderBoard({ shown: true });
		await drag(1, "col-1");
		expect(refresh).toHaveBeenCalledOnce();
		await drag(2, "trash");
		expect(refresh).toHaveBeenCalledTimes(2);
		expect(screen.getByText("Has Subtasks.")).toBeTruthy();
	});

	it("lists hidden Subtasks before a column is deleted", async () => {
		const listed = (id: number, title: string, type: "task" | "subtask") => ({
			id,
			key: `CAM-${id}`,
			title,
			type,
			version: 3,
			canceled: false,
			holdsSubtasks: id === 2,
		});
		const load = vi.spyOn(api, "getColumnDeletion").mockResolvedValue({
			token: "t",
			column: { id: 2, title: "Doing", status: "In Progress" },
			cards: [
				listed(1, "Loose", "task"),
				listed(2, "Launch", "task"),
				listed(3, "Copy", "subtask"),
			],
			destinations: [],
		});
		await renderBoard({ shown: false });
		fireEvent.click(doing().getByRole("button", { name: "Edit Doing column" }));
		await act(async () => {
			fireEvent.click(doing().getByRole("button", { name: "Delete column" }));
		});

		expect(load).toHaveBeenCalledWith(7, 2);
		const dialog = within(screen.getByRole("dialog"));
		expect(dialog.getByText("Subtask CAM-3")).toBeTruthy();
		expect(dialog.getByText("Copy", { exact: false })).toBeTruthy();
	});
});
