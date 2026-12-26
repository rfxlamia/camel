import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/react";
import { useState } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../api";
import { ToastProvider } from "../../shared/ToastContext";
import type { Card, Column, WorkItem } from "../../types";
import { BoardPageSurface } from "./BoardPageSurface";

const workspace = vi.hoisted(() => ({
	id: 7,
	loadError: false,
	viewMode: "board" as "board" | "list" | "timeline",
}));

/** The live stream a test drives: tracker events and SSE (re)connects. */
const live = vi.hoisted(() => {
	const handlers = new Set<(event: { type: string }) => void>();
	return {
		connectionRevision: 0,
		handlers,
		subscribe: (handler: (event: { type: string }) => void) => {
			handlers.add(handler);
			return () => void handlers.delete(handler);
		},
	};
});

vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({
		activeWorkspaceId: workspace.id,
		activeWorkspace: { id: workspace.id, timezone: "UTC" },
		boardViewMode: workspace.viewMode,
		setBoardViewMode: vi.fn(),
	}),
}));

const BUG = {
	id: 20,
	kind: "label" as const,
	name: "Bug",
	position: 1,
	colour: "",
};
const DOCS = { ...BUG, id: 21, name: "Docs", position: 2 };

function card(id: number, title: string, overrides: Partial<Card> = {}): Card {
	return {
		id,
		columnId: 1,
		title,
		description: "",
		position: id,
		version: 1,
		createdAt: "2026-12-01T00:00:00Z",
		updatedAt: "2026-12-01T00:00:00Z",
		startedAt: null,
		doneAt: null,
		dueDate: null,
		assignees: [],
		...overrides,
	};
}

function column(
	id: number,
	title: string,
	cards: Card[],
	wipLimit: number | null = null,
): Column {
	return {
		id,
		title,
		position: id,
		wipLimit,
		policy: "",
		isDone: false,
		statusRole: "backlog" as const,
		isSignable: false,
		signableAssigneeId: null,
		color: null,
		cards,
	};
}

function Fixture({
	initial,
	extra,
}: {
	initial: Column[] | null;
	extra?: Partial<Parameters<typeof BoardPageSurface>[0]["board"]>;
}) {
	const [columns, setColumns] = useState<Column[] | null>(initial);
	return (
		<BoardPageSurface
			board={{
				columns,
				setColumns,
				showSubtasks: false,
				setShowSubtasks: vi.fn(),
				metrics: null,
				activity: [],
				loadError: workspace.loadError,
				refreshTick: 0,
				refresh: async () => {},
				cancelScheduledRefresh: () => {},
				saveCard: async () => "saved",
				deleteCard: async () => {},
				agentEvents: [],
				connectionRevision: live.connectionRevision,
				clearAgentEvents: () => {},
				clearFollowUpAgentEvents: () => {},
				ticketIntakeEvents: [],
				subscribeTrackerEvents: live.subscribe,
				subscribeFocusEvents: () => () => {},
				subscribeCardEvents: () => () => {},
				subscribeMembershipEvents: () => () => {},
				refreshTrackerList: () => {},
				registerRefreshTrackerList: () => {},
				...extra,
			}}
		/>
	);
}

const board = [
	column(
		1,
		"Ready",
		[card(1, "Fix login", { labels: [BUG] }), card(2, "Write docs")],
		1,
	),
	column(2, "Doing", [card(3, "Polish header")]),
];

function view(
	initial: Column[] | null = board,
	extra?: Parameters<typeof Fixture>[0]["extra"],
) {
	return (
		<MemoryRouter>
			<ToastProvider>
				<Fixture initial={initial} extra={extra} />
			</ToastProvider>
		</MemoryRouter>
	);
}

async function renderBoard(initial: Column[] | null = board) {
	let result: ReturnType<typeof render> | undefined;
	await act(async () => {
		result = render(view(initial));
	});
	return result!;
}

function filterPanel() {
	const trigger = screen.getByRole("button", { name: /^Filters/ });
	if (trigger.getAttribute("aria-expanded") !== "true")
		fireEvent.click(trigger);
	return screen.getByRole("group", { name: "Filter cards" });
}

function chooseLabel(name: string) {
	fireEvent.click(
		within(
			within(filterPanel()).getByRole("group", { name: "Label" }),
		).getByRole("button", { name }),
	);
}

beforeEach(() => {
	workspace.id = 7;
	workspace.viewMode = "board";
	live.connectionRevision = 0;
	live.handlers.clear();
	vi.spyOn(api, "listWorkItems").mockResolvedValue(
		board.flatMap(({ id, cards }) =>
			cards.map(
				(row) => ({ ...row, source: "board", columnId: id }) as WorkItem,
			),
		),
	);
	vi.spyOn(api, "getWorkspaceMembers").mockResolvedValue({ members: [] });
	vi.spyOn(api, "listTrackerVocabularies").mockImplementation(
		async (_workspaceId, kind) => (kind === "label" ? [BUG, DOCS] : []),
	);
	vi.spyOn(api, "listTrackerProjects").mockResolvedValue([]);
	vi.spyOn(api, "listWorkspaceSprints").mockResolvedValue({ sprints: [] });
});

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

describe("BoardPageSurface missing columns (#472)", () => {
	it("warns on the workspace Board that has no Done column", async () => {
		await renderBoard();
		expect(
			screen.getByRole("region", { name: "Missing columns" }),
		).toBeTruthy();
	});
});

describe("BoardPageSurface filters", () => {
	it("hides non-matching cards while WIP warnings keep the full board", async () => {
		await renderBoard();
		expect(screen.getByText("WIP over in 1 column")).toBeTruthy();

		chooseLabel("Bug");

		expect(screen.getByText("Fix login")).toBeTruthy();
		expect(screen.queryByText("Write docs")).toBeNull();
		expect(screen.queryByText("Polish header")).toBeNull();
		expect(screen.getByText("WIP over in 1 column")).toBeTruthy();
	});

	it("starts a switched workspace without the previous filters", async () => {
		const { rerender } = await renderBoard();
		chooseLabel("Bug");
		expect(screen.queryByText("Write docs")).toBeNull();

		workspace.id = 8;
		await act(async () => {
			rerender(view());
		});

		expect(screen.getByText("Write docs")).toBeTruthy();
		const labels = within(filterPanel()).getByRole("group", { name: "Label" });
		expect(
			within(labels)
				.getAllByRole("button")
				.some((chip) => chip.getAttribute("aria-pressed") === "true"),
		).toBe(false);
	});

	it("says no cards match, then Clear all brings every card back", async () => {
		await renderBoard();
		chooseLabel("Docs");

		expect(screen.getByText("No cards match these filters.")).toBeTruthy();
		expect(screen.getByRole("heading", { name: "Ready" })).toBeTruthy();

		fireEvent.click(screen.getByRole("button", { name: "Clear all" }));
		expect(document.activeElement).toBe(
			screen.getByRole("button", { name: "Filters" }),
		);

		expect(screen.queryByText("No cards match these filters.")).toBeNull();
		expect(screen.getByText("Fix login")).toBeTruthy();
		expect(screen.getByText("Write docs")).toBeTruthy();
		expect(screen.getByText("Polish header")).toBeTruthy();
	});

	it("removes one filter from its badge and keeps the others", async () => {
		await renderBoard();
		chooseLabel("Bug");
		fireEvent.click(
			within(filterPanel()).getByRole("button", { name: "Due this week" }),
		);
		expect(screen.queryByText("Fix login")).toBeNull();

		fireEvent.click(
			screen.getByRole("button", { name: "Remove filter Due this week" }),
		);

		expect(screen.getByText("Fix login")).toBeTruthy();
		expect(screen.queryByText("Write docs")).toBeNull();
	});

	it("keeps the empty board message apart from a no-match one", async () => {
		await renderBoard([column(1, "Ready", []), column(2, "Doing", [])]);
		// No column is over its WIP limit, so the toolbar shows no status chip.
		expect(screen.queryByText(/Flow healthy|WIP over/)).toBeNull();
		chooseLabel("Bug");

		expect(screen.queryByText("No cards match these filters.")).toBeNull();
		expect(screen.getAllByText("Nothing here yet.")).toHaveLength(2);
	});

	it("offers filters for List in a workspace with zero Board columns", async () => {
		workspace.viewMode = "list";
		await renderBoard([]);
		expect(screen.getByRole("button", { name: "Filters" })).toBeTruthy();
	});

	it("hides Board filters when columns fail outside List", async () => {
		workspace.loadError = true;
		try {
			await renderBoard();
			expect(screen.queryByRole("button", { name: "Filters" })).toBeNull();
		} finally {
			workspace.loadError = false;
		}
	});

	it("lets users clear a List filter after Board columns fail", async () => {
		workspace.viewMode = "list";
		const { rerender } = await renderBoard();
		chooseLabel("Docs");
		expect(screen.getByText("No cards match these filters.")).toBeTruthy();
		workspace.loadError = true;
		try {
			rerender(view());
			fireEvent.click(screen.getByRole("button", { name: "Clear all" }));
			expect(screen.getByText("Write docs")).toBeTruthy();
		} finally {
			workspace.loadError = false;
		}
	});

	it("renders unified items even when Board columns fail", async () => {
		workspace.viewMode = "list";
		workspace.loadError = true;
		const request = vi.spyOn(api, "listWorkItems").mockResolvedValueOnce([
			{ id: 1, key: "W-1", title: "Board item", source: "board" } as WorkItem,
			{
				id: 2,
				key: "W-2",
				title: "Tracker item",
				source: "tracker",
			} as WorkItem,
		]);
		try {
			await renderBoard([]);
			expect(screen.getAllByText("Board item")).toHaveLength(1);
			expect(screen.getAllByText("Tracker item")).toHaveLength(1);
			expect(screen.queryByText(/Couldn't load the board/)).toBeNull();
			expect(request).toHaveBeenCalledExactlyOnceWith(7);
		} finally {
			workspace.loadError = false;
		}
	});

	it("distinguishes List loading, failure, retry and empty while Board columns are loaded", async () => {
		workspace.viewMode = "list";
		let reject!: (error: Error) => void;
		const request = vi
			.mocked(api.listWorkItems)
			.mockReturnValueOnce(
				new Promise((_resolve, rejectRequest) => {
					reject = rejectRequest;
				}),
			)
			.mockResolvedValueOnce([]);
		await renderBoard();
		expect(screen.getByText("Loading tasks…")).toBeTruthy();
		await act(async () => reject(new Error("Offline")));
		expect(screen.getByRole("alert").textContent).toContain(
			"Couldn't load tasks.",
		);
		expect(screen.queryByText(/Couldn't load the board/)).toBeNull();
		await act(async () =>
			fireEvent.click(screen.getByRole("button", { name: "Retry" })),
		);
		expect(screen.getByText("No tasks yet.")).toBeTruthy();
		expect(request.mock.calls).toEqual([[7], [7]]);
	});

	it.each([
		true,
		false,
	])("isolates workspace switches (older response first: %s)", async (olderFirst) => {
		workspace.viewMode = "list";
		const resolvers: Array<(rows: WorkItem[]) => void> = [];
		vi.mocked(api.listWorkItems).mockImplementation(
			() => new Promise((resolve) => resolvers.push(resolve)),
		);
		const { rerender } = await renderBoard([]);
		const switchTo = (id: number) => {
			workspace.id = id;
			rerender(view([]));
		};
		const resolve = async (index: number, title: string) => {
			await act(async () =>
				resolvers[index]?.([
					{ id: index, key: `W-${index}`, title } as WorkItem,
				]),
			);
		};
		await resolve(0, "Accepted A");
		switchTo(8);
		expect(screen.queryByText("Accepted A")).toBeNull();
		switchTo(7);
		expect(screen.queryByText("Accepted A")).toBeNull();
		if (olderFirst) await resolve(1, "Stale B");
		await resolve(2, "Fresh A");
		if (!olderFirst) await resolve(1, "Stale B");
		expect(screen.getByText("Fresh A")).toBeTruthy();
		expect(screen.queryByText("Stale B")).toBeNull();
	});

	it("keeps the filter when switching to List, and List shows only matches", async () => {
		const { rerender } = await renderBoard();
		chooseLabel("Bug");

		workspace.viewMode = "list";
		await act(async () => {
			rerender(view());
		});

		expect(screen.getByTestId("list-view")).toBeTruthy();
		expect(screen.getByText("Fix login")).toBeTruthy();
		expect(screen.queryByText("Write docs")).toBeNull();
		expect(screen.queryByText("Polish header")).toBeNull();
		expect(
			screen.getByRole("button", { name: "Filters, 1 active" }),
		).toBeTruthy();
		// The catalog still loads here, so the label chips are offered.
		expect(
			within(
				within(filterPanel()).getByRole("group", { name: "Label" }),
			).getByRole("button", { name: "Bug" }),
		).toBeTruthy();

		workspace.viewMode = "board";
		await act(async () => {
			rerender(view());
		});
		expect(screen.queryByText("Write docs")).toBeNull();
	});

	it("says no cards match in List too", async () => {
		workspace.viewMode = "list";
		await renderBoard();
		chooseLabel("Docs");

		expect(screen.getByText("No cards match these filters.")).toBeTruthy();
	});

	it("hides non-matching cards in Timeline", async () => {
		workspace.viewMode = "timeline";
		await renderBoard();
		expect(screen.getByText("Write docs")).toBeTruthy();

		chooseLabel("Bug");

		expect(screen.getByText("Fix login")).toBeTruthy();
		expect(screen.queryByText("Write docs")).toBeNull();
		expect(screen.queryByText("Polish header")).toBeNull();
	});
});

describe("workspace Tasks filtered by project (#479)", () => {
	const project = (id: number, name: string) => ({
		id,
		name,
		phases: [],
		managers: [],
	});
	const today = new Date().toISOString().slice(0, 10);
	const projectBoard = [
		column(1, "Ready", [
			card(1, "Launch page", { projectId: 31, dueDate: today }),
			card(2, "Water plants"),
		]),
		column(2, "Doing", [
			card(3, "Support queue", { projectId: 32, dueDate: today }),
		]),
	];
	const unplaced = (id: number, title: string, projectId: number) => ({
		...card(id, title, { projectId, key: `W-${id}` }),
		source: "tracker",
		status: { ...BUG, id: 1, kind: "status", name: "Backlog" },
		columnId: null,
	});

	it("shows only the picked project's tasks in Board, List and Timeline", async () => {
		vi.mocked(api.listTrackerProjects).mockResolvedValue([
			project(31, "Launch"),
			project(32, "Support"),
		] as unknown as Awaited<ReturnType<typeof api.listTrackerProjects>>);
		vi.mocked(api.listWorkItems).mockResolvedValue([
			...projectBoard.flatMap(({ id, cards }) =>
				cards.map((row) => ({ ...row, source: "board", columnId: id })),
			),
			unplaced(4, "Launch idea", 31),
			unplaced(5, "Support idea", 32),
		] as unknown as WorkItem[]);
		const { rerender } = await renderBoard(projectBoard);
		fireEvent.click(
			within(
				within(filterPanel()).getByRole("group", { name: "Project" }),
			).getByRole("button", { name: "Launch" }),
		);

		for (const mode of ["board", "list", "timeline", "board"] as const) {
			workspace.viewMode = mode;
			await act(async () => {
				rerender(view(projectBoard));
			});
			// Timeline names a dated card twice: in its sidebar and on its bar.
			expect(screen.getAllByText("Launch page").length, mode).toBeGreaterThan(
				0,
			);
			expect(screen.queryByText("Water plants"), mode).toBeNull();
			expect(screen.queryByText("Support queue"), mode).toBeNull();
			expect(
				screen.getByRole("button", { name: "Filters, 1 active" }),
			).toBeTruthy();
			// Tasks without a column are in every view too (#490).
			expect(screen.queryAllByText("Launch idea"), mode).toHaveLength(1);
			expect(screen.queryByText("Support idea"), mode).toBeNull();
		}
	});
});

describe("project filter while projects change elsewhere (#491)", () => {
	type Projects = Awaited<ReturnType<typeof api.listTrackerProjects>>;
	const projects = (...rows: Array<[number, string]>) =>
		rows.map(([id, name]) => ({
			id,
			name,
			phases: [],
			managers: [],
		})) as unknown as Projects;
	const projectBoard = [
		column(1, "Ready", [
			card(1, "Launch page", { projectId: 31, labels: [BUG] }),
			card(2, "Water plants", { labels: [BUG] }),
			card(3, "Sweep floor"),
		]),
	];
	const listProjects = () => vi.mocked(api.listTrackerProjects);
	const send = (type: string) =>
		act(async () => {
			for (const handler of [...live.handlers]) handler({ type });
		});
	const projectChips = () =>
		within(filterPanel()).getByRole("group", { name: "Project" });
	const badge = (name: string) =>
		screen.queryByRole("button", { name: `Remove filter Project: ${name}` });

	async function renderFiltered() {
		listProjects().mockResolvedValue(projects([31, "Launch"], [32, "Support"]));
		const result = await renderBoard(projectBoard);
		fireEvent.click(
			within(projectChips()).getByRole("button", { name: "Launch" }),
		);
		expect(badge("Launch")).toBeTruthy();
		expect(screen.queryByText("Water plants")).toBeNull();
		return result;
	}

	it("follows a rename", async () => {
		await renderFiltered();
		listProjects().mockResolvedValue(
			projects([31, "Liftoff"], [32, "Support"]),
		);
		await send("tracker.project.updated");

		expect(badge("Liftoff")).toBeTruthy();
		expect(badge("Launch")).toBeNull();
		expect(screen.getByText("Launch page")).toBeTruthy();
		expect(screen.queryByText("Water plants")).toBeNull();
	});

	it("drops a deleted project's filter and keeps the others", async () => {
		await renderFiltered();
		chooseLabel("Bug");
		listProjects().mockResolvedValue(projects([32, "Support"]));
		await send("tracker.project.deleted");

		expect(
			screen.queryByRole("button", { name: /^Remove filter Project:/ }),
		).toBeNull();
		expect(
			screen.getByRole("button", { name: "Remove filter Label: Bug" }),
		).toBeTruthy();
		expect(screen.getByText("Launch page")).toBeTruthy();
		expect(screen.getByText("Water plants")).toBeTruthy();
		expect(screen.queryByText("Sweep floor")).toBeNull();
	});

	it.each([
		"board",
		"list",
		"timeline",
	] as const)("brings the tasks back after the last project is deleted (%s)", async (mode) => {
		const dated = [
			column(1, "Ready", [
				card(1, "Launch page", { projectId: 31, dueDate: "2026-12-20" }),
				card(2, "Water plants", { dueDate: "2026-12-21" }),
			]),
		];
		workspace.viewMode = mode;
		listProjects().mockResolvedValue(projects([31, "Launch"]));
		vi.mocked(api.listWorkItems).mockResolvedValue(
			dated[0]!.cards.map(
				(row) => ({ ...row, source: "board", columnId: 1 }) as WorkItem,
			),
		);
		await renderBoard(dated);
		fireEvent.click(
			within(projectChips()).getByRole("button", { name: "Launch" }),
		);
		expect(screen.queryByText("Water plants")).toBeNull();
		listProjects().mockResolvedValue([]);
		await send("tracker.project.deleted");

		expect(
			screen.queryByRole("button", { name: /^Remove filter Project:/ }),
		).toBeNull();
		expect(screen.getAllByText("Water plants").length).toBeGreaterThan(0);
	});

	it("offers a project created elsewhere", async () => {
		await renderFiltered();
		listProjects().mockResolvedValue(
			projects([31, "Launch"], [32, "Support"], [33, "Garden"]),
		);
		await send("tracker.project.created");

		expect(
			within(projectChips()).getByRole("button", { name: "Garden" }),
		).toBeTruthy();
		expect(badge("Launch")).toBeTruthy();
	});

	it("keeps the filter when the reload fails", async () => {
		await renderFiltered();
		listProjects().mockRejectedValue(new Error("Offline"));
		await send("tracker.project.updated");

		expect(listProjects()).toHaveBeenCalledTimes(2);
		expect(badge("Launch")).toBeTruthy();
	});

	it("ignores live events about other things", async () => {
		await renderFiltered();
		await send("tracker.updated");
		expect(listProjects()).toHaveBeenCalledTimes(1);
	});

	it("catches up on a delete missed while disconnected", async () => {
		const { rerender } = await renderFiltered();
		listProjects().mockResolvedValue(projects([32, "Support"]));
		live.connectionRevision = 1;
		await act(async () => rerender(view(projectBoard)));

		expect(
			screen.queryByRole("button", { name: /^Remove filter Project:/ }),
		).toBeNull();
		expect(screen.getByText("Water plants")).toBeTruthy();
	});

	it("keeps the filter across a visit to another workspace", async () => {
		const { rerender } = await renderFiltered();
		const switchTo = async (id: number) => {
			workspace.id = id;
			await act(async () => rerender(view(projectBoard)));
		};
		listProjects().mockResolvedValue(projects([80, "Elsewhere"]));
		await switchTo(8);
		expect(badge("Launch")).toBeNull();
		listProjects().mockResolvedValue(projects([31, "Launch"]));
		await switchTo(7);

		expect(badge("Launch")).toBeTruthy();
	});

	it("moves focus from the dropped badge to the Filters button", async () => {
		await renderFiltered();
		chooseLabel("Bug");
		badge("Launch")?.focus();
		listProjects().mockResolvedValue([]);
		await send("tracker.project.deleted");

		expect(document.activeElement).toBe(
			screen.getByRole("button", { name: /^Filters/ }),
		);
	});

	it("leaves focus alone when it is not on the dropped badge", async () => {
		await renderFiltered();
		const newTask = screen.getByRole("button", { name: "New task" });
		newTask.focus();
		listProjects().mockResolvedValue([]);
		await send("tracker.project.deleted");

		expect(badge("Launch")).toBeNull();
		expect(document.activeElement).toBe(newTask);
	});
});

describe("sprint filter (#409)", () => {
	const S4 = { id: 61, name: "Sprint 4", projectName: "Launch" };
	const S1 = { id: 62, name: "Sprint 1", projectName: "Support" };
	const today = new Date().toISOString().slice(0, 10);
	const cards = [
		card(1, "Launch page", {
			projectId: 31,
			sprintId: 61,
			dueDate: today,
			labels: [BUG],
		}),
		card(2, "Launch docs", { projectId: 31, sprintId: 61, dueDate: today }),
		card(3, "Support queue", { sprintId: 62, dueDate: today }),
		card(4, "Water plants", { dueDate: today }),
	];
	const sprintBoard = [column(1, "Ready", cards)];
	const answer = (...sprints: (typeof S4)[]) =>
		vi.mocked(api.listWorkspaceSprints).mockResolvedValue({ sprints });
	const send = (type = "tracker.project.updated", key?: string) =>
		act(async () => {
			for (const handler of [...live.handlers])
				handler({ type, ...(key && { payload: { key } }) });
		});
	const chips = () =>
		within(filterPanel()).queryByRole("group", { name: "Sprint" });
	const chip = (name: string) =>
		within(chips()!).getByRole("button", { name }) as HTMLButtonElement;
	const badge = () =>
		screen.queryByRole("button", { name: /^Remove filter Sprint: / });
	const trigger = () => screen.getByRole("button", { name: /^Filters/ });
	const isShown = (title: string) => screen.queryAllByText(title).length > 0;
	const shown = () => cards.map(({ title }) => title).filter(isShown);
	const LAUNCH = ["Launch page", "Launch docs"];
	const ALL = cards.map(({ title }) => title);

	async function open() {
		answer(S4, S1);
		vi.mocked(api.listWorkItems).mockResolvedValue(
			cards.map(
				(row) => ({ ...row, source: "board", columnId: 1 }) as WorkItem,
			),
		);
		return renderBoard(sprintBoard);
	}
	async function filtered() {
		const result = await open();
		fireEvent.click(chip("Sprint 4 · Launch"));
		expect(shown()).toEqual(LAUNCH);
		return result;
	}

	it("offers each sprint with its project, and filters every view (S7.2)", async () => {
		const { rerender } = await open();
		expect(
			within(chips()!)
				.getAllByRole("button")
				.map((button) => button.textContent),
		).toEqual(["Sprint 4 · Launch", "Sprint 1 · Support"]);
		fireEvent.click(chip("Sprint 4 · Launch"));
		for (const mode of ["board", "list", "timeline"] as const) {
			workspace.viewMode = mode;
			await act(async () => rerender(view(sprintBoard)));
			expect(shown(), mode).toEqual(LAUNCH);
			expect(trigger().getAttribute("aria-label")).toBe("Filters, 1 active");
			expect(badge()?.textContent).toBe("Sprint: Sprint 4 · Launch");
		}
	});

	it("combines with other filters, and its badge takes it off", async () => {
		await filtered();
		chooseLabel("Bug");
		expect(shown()).toEqual(["Launch page"]);
		chooseLabel("Bug");
		fireEvent.click(badge()!);
		expect(shown()).toEqual(ALL);
	});

	it("takes a Subtask along when its Task leaves the sprint, in List (S7.2)", async () => {
		const [task, , , plants] = cards.map(
			(row) =>
				({
					...row,
					key: `CA-${row.id}`,
					source: "board",
					columnId: 1,
				}) as WorkItem,
		);
		const child = {
			...plants,
			sprintId: 61,
			parent: { id: task.id, key: task.key, title: task.title },
		} as WorkItem;
		workspace.viewMode = "list";
		answer(S4, S1);
		const list = vi.mocked(api.listWorkItems).mockResolvedValue([task, child]);
		await renderBoard(sprintBoard);
		fireEvent.click(chip("Sprint 4 · Launch"));
		expect(shown()).toEqual(["Launch page", "Water plants"]);
		list.mockClear();
		vi.spyOn(api, "getWorkItem").mockResolvedValue({
			...task,
			sprintId: 62,
			version: task.version + 1,
		});
		await send("card.updated", task.key);
		expect(shown()).toEqual([]);
		expect(list).not.toHaveBeenCalled();
	});

	it("has no group without a sprint to offer (S8.4)", async () => {
		await renderBoard();
		expect(chips()).toBeNull();
		answer(S1);
		await send();
		expect(chip("Sprint 1 · Support")).toBeTruthy();
	});

	it("drops a sprint that ended, was deleted or is off (S7.3)", async () => {
		await filtered();
		answer(S1);
		await send();
		expect(badge()).toBeNull();
		expect(shown()).toEqual(ALL);
	});

	it("drops a deleted project's filter together with its sprint's", async () => {
		const projects = (...rows: [number, string][]) =>
			vi.mocked(api.listTrackerProjects).mockResolvedValue(
				rows.map(([id, name]) => ({
					id,
					name,
					phases: [],
					managers: [],
				})) as unknown as Awaited<ReturnType<typeof api.listTrackerProjects>>,
			);
		projects([31, "Launch"]);
		await filtered();
		fireEvent.click(
			within(
				within(filterPanel()).getByRole("group", { name: "Project" }),
			).getByRole("button", { name: "Launch" }),
		);
		expect(trigger().getAttribute("aria-label")).toBe("Filters, 2 active");
		projects();
		answer();
		await send("tracker.project.deleted");
		expect(trigger().getAttribute("aria-label")).toBe("Filters");
		expect(shown()).toEqual(ALL);
	});

	it("keeps focus when the only sprint ends under its chip", async () => {
		answer(S4);
		await renderBoard(sprintBoard);
		fireEvent.click(chip("Sprint 4 · Launch"));
		// The panel takes focus one frame after it opens.
		await act(() => new Promise((next) => requestAnimationFrame(next)));
		chip("Sprint 4 · Launch").focus();
		answer();
		await send();
		expect(chips()).toBeNull();
		expect(document.activeElement).toBe(trigger());
	});

	it("catches up after a reconnect, and keeps the filter when a load fails", async () => {
		const { rerender } = await filtered();
		vi.mocked(api.listWorkspaceSprints).mockRejectedValue(new Error("offline"));
		await send();
		expect(shown()).toEqual(LAUNCH);
		answer(S1);
		live.connectionRevision = 1;
		await act(async () => rerender(view(sprintBoard)));
		expect(shown()).toEqual(ALL);
	});

	it("ignores an older answer, but not because a newer request failed", async () => {
		type Answer = Awaited<ReturnType<typeof api.listWorkspaceSprints>>;
		const replies: ((value: Answer) => void)[] = [];
		vi.mocked(api.listWorkspaceSprints).mockImplementation(
			() => new Promise((resolve) => void replies.push(resolve)),
		);
		await renderBoard(sprintBoard);
		await send();
		await act(async () => replies[1]({ sprints: [S1] }));
		await act(async () => replies[0]({ sprints: [S4] }));
		expect(chip("Sprint 1 · Support")).toBeTruthy();
		expect(within(chips()!).getAllByRole("button")).toHaveLength(1);

		await send();
		vi.mocked(api.listWorkspaceSprints).mockRejectedValue(new Error("offline"));
		await send();
		await act(async () => replies[2]({ sprints: [S4] }));
		expect(chip("Sprint 4 · Launch")).toBeTruthy();
	});

	it("forgets the sprints of another workspace", async () => {
		const { rerender } = await filtered();
		answer();
		workspace.id = 8;
		await act(async () => rerender(view(sprintBoard)));
		expect(badge()).toBeNull();
		expect(chips()).toBeNull();
	});
});

describe("New task while the board loads (#425)", () => {
	it("keeps New task pending and announces no missing Backlog before columns arrive", async () => {
		await renderBoard(null);
		const newTask = screen.getByRole("button", { name: "New task" });
		expect((newTask as HTMLButtonElement).disabled).toBe(true);
		expect(newTask.getAttribute("aria-busy")).toBe("true");
		expect(screen.queryByText("No Backlog column is configured")).toBeNull();
	});
});

describe("BoardPageSurface guest cards (#472)", () => {
	it.each([
		"board",
		"timeline",
	] as const)("hands them to the %s view", async (mode) => {
		workspace.viewMode = mode;
		const guests = {
			guests: [card(30, "Draft the guide", { columnId: 50 })],
			guestColumns: [
				{
					id: 50,
					title: "Drafting",
					position: 1,
					projectId: 9,
					isDone: false,
					statusRole: "backlog" as const,
				},
			],
		};
		await act(async () => {
			render(view(board, guests));
		});

		expect(screen.getAllByText("Draft the guide").length).toBeGreaterThan(0);
	});
});
