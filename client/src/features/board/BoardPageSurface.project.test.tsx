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
import { api } from "../../api";
import { ToastProvider } from "../../shared/ToastContext";
import type { Card, Column } from "../../types";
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

function Fixture({ initial }: { initial: Column[] | null }) {
	const [columns, setColumns] = useState<Column[] | null>(initial);
	return (
		<BoardPageSurface
			project={{ id: PROJECT }}
			board={{
				columns,
				setColumns,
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

async function renderBoard(initial: Column[] | null = board) {
	await act(async () => {
		render(
			<MemoryRouter initialEntries={[`/projects/${PROJECT}?view=board`]}>
				<ToastProvider>
					<Fixture initial={initial} />
					<Location />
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
			kind === "label" ? [BUG, { ...BUG, id: 21, name: "Docs" }] : [],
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
		expect(screen.getByTestId("location").textContent).toBe("/tracker/CAM-2");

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
