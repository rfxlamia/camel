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

function Fixture({ initial }: { initial: Column[] | null }) {
	const [columns, setColumns] = useState<Column[] | null>(initial);
	return (
		<BoardPageSurface
			board={{
				columns,
				setColumns,
				metrics: null,
				activity: [],
				loadError: workspace.loadError,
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

const board = [
	column(
		1,
		"Ready",
		[card(1, "Fix login", { labels: [BUG] }), card(2, "Write docs")],
		1,
	),
	column(2, "Doing", [card(3, "Polish header")]),
];

function view(initial: Column[] | null = board) {
	return (
		<MemoryRouter>
			<ToastProvider>
				<Fixture initial={initial} />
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
});

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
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
		...card(id, title, { projectId }),
		source: "tracker",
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
			// Items without a column exist in List only, and follow the filter.
			expect(screen.queryAllByText("Launch idea"), mode).toHaveLength(
				mode === "list" ? 1 : 0,
			);
			expect(screen.queryByText("Support idea"), mode).toBeNull();
		}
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
