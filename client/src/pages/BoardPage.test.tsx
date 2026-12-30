import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockUseBoard, mockUseWorkspace, refresh, showToast, navigate } =
	vi.hoisted(() => ({
		mockUseBoard: vi.fn(),
		mockUseWorkspace: vi.fn(),
		refresh: vi.fn(),
		showToast: vi.fn(),
		navigate: vi.fn(),
	}));

vi.mock("../features/board", async (importOriginal) => {
	const actual = await importOriginal<typeof import("../features/board")>();
	return {
		...actual,
		useBoard: () => mockUseBoard(),
	};
});

vi.mock("../shared/WorkspaceContext", () => ({
	useWorkspace: () => mockUseWorkspace(),
}));

vi.mock("../shared/ToastContext", () => ({
	useShowToast: () => showToast,
}));

vi.mock("react-router", async (importOriginal) => ({
	...(await importOriginal<typeof import("react-router")>()),
	useMatch: () => null,
	useNavigate: () => navigate,
	Outlet: () => null,
}));

vi.mock("../api", async () =>
	(await import("../shared/apiMock.test-support")).apiModuleMock(),
);

vi.mock("../shared/LoadingCamel", () => ({
	default: () => <div data-testid="loading-camel" />,
}));
vi.mock("../shared/SuccessAnimation", () => ({
	default: () => <div data-testid="success-animation" />,
}));

import type { SetStateAction } from "react";
import { MemoryRouter } from "react-router";
import { ApiError } from "../api";
import type { BoardViewMode } from "../features/board";
import { apiMock } from "../shared/apiMock.test-support";
import type {
	Card,
	Column,
	TrackerProject,
	TrackerVocabulary,
	WorkItem,
	WorkspaceMember,
} from "../types";
import BoardPage from "./BoardPage";

const {
	applyTemplate,
	createCard,
	moveCard,
	getWorkspaceMembers: mockGetWorkspaceMembers,
	listTrackerVocabularies: mockListTrackerVocabularies,
	listTrackerProjects: mockListTrackerProjects,
} = apiMock;

function makeListBoardValue(
	columns: Column[],
	setColumns: ReturnType<typeof vi.fn>,
) {
	return {
		columns,
		setColumns,
		loadError: false,
		refresh,
		cancelScheduledRefresh: vi.fn(),
		deleteCard: vi.fn(),
		saveCard: vi.fn(),
	};
}

function makeWorkspaceValue(
	overrides: {
		activeWorkspaceId?: number;
		boardViewMode?: "board" | "list" | "timeline";
		setBoardViewMode?: ReturnType<typeof vi.fn>;
	} = {},
) {
	return {
		activeWorkspaceId: overrides.activeWorkspaceId ?? 7,
		boardViewMode: overrides.boardViewMode ?? ("list" as const),
		setBoardViewMode: overrides.setBoardViewMode ?? vi.fn(),
	};
}

const subscribeEvents = () => () => {};

function stubBoardPageContexts(
	board: Record<string, unknown>,
	workspace: Record<string, unknown> = makeWorkspaceValue(),
) {
	mockUseBoard.mockReturnValue({
		connectionRevision: 0,
		refreshTick: 0,
		subscribeCardEvents: subscribeEvents,
		subscribeTrackerEvents: subscribeEvents,
		...board,
	});
	mockUseWorkspace.mockReturnValue(workspace);
}

function renderListBoard(initialColumns: Column[]) {
	let currentColumns = structuredClone(initialColumns);
	mockUnifiedRows(initialColumns);
	let rerenderBoard = () => {};
	const setColumns = vi.fn((updater: SetStateAction<Column[] | null>) => {
		currentColumns =
			typeof updater === "function"
				? (updater(currentColumns) ?? currentColumns)
				: (updater ?? currentColumns);
		stubBoardPageContexts(makeListBoardValue(currentColumns, setColumns));
		rerenderBoard();
	});
	stubBoardPageContexts(makeListBoardValue(currentColumns, setColumns));
	const view = render(<BoardPage />, { wrapper: MemoryRouter });
	rerenderBoard = () => view.rerender(<BoardPage />);
	return { ...view, setColumns };
}

const createdBoardCard: Card = {
	id: 99,
	columnId: 1,
	title: "New card",
	description: "",
	position: 1,
	version: 1,
	createdAt: "2026-08-01T00:00:00.000Z",
	updatedAt: "2026-08-01T00:00:00.000Z",
	startedAt: null,
	doneAt: null,
	dueDate: null,
	assignees: [],
};

function mockUnifiedRows(columns: Column[]) {
	apiMock.listWorkItems.mockResolvedValue(
		columns.flatMap((column) =>
			column.cards.map(
				(card) =>
					({
						...card,
						key: card.key ?? `W-${card.id}`,
						columnId: column.id,
						columnName: column.title,
						status: {
							id: 1,
							name: "Todo",
							position: 0,
							kind: "status",
							colour: "",
						},
						labels: card.labels ?? [],
						priority: null,
					}) as WorkItem,
			),
		),
	);
}

beforeEach(() => {
	apiMock.listWorkItems.mockReset();
	mockUnifiedRows(listColumns);
	applyTemplate.mockReset();
	refresh.mockReset().mockResolvedValue(undefined);
	showToast.mockReset();
	moveCard.mockReset().mockResolvedValue({
		id: 1,
		columnId: 2,
		title: "Ship feature",
		description: "",
		position: 1,
		version: 2,
		createdAt: "2026-08-01T00:00:00.000Z",
		updatedAt: "2026-08-01T00:00:00.000Z",
		startedAt: null,
		doneAt: null,
		dueDate: null,
		assignees: [],
	});
	createCard.mockReset().mockResolvedValue(createdBoardCard);
	// Picking a project in Add Card reads the columns it uses (#472).
	apiMock.getBoard.mockReset().mockResolvedValue({ columns: boardColumns });
	mockGetWorkspaceMembers.mockReset().mockResolvedValue({
		members: [
			{ userId: 1, username: "rafi", displayName: "Rafi", role: "member" },
		] satisfies WorkspaceMember[],
	});
	mockListTrackerVocabularies
		.mockReset()
		.mockImplementation((_workspaceId: number, kind: string) => {
			if (kind === "priority") {
				return Promise.resolve([
					{
						id: 10,
						kind: "priority",
						name: "High",
						position: 1,
						colour: "#f00",
					},
				] satisfies TrackerVocabulary[]);
			}
			if (kind === "label") return Promise.resolve([]);
			return Promise.resolve([]);
		});
	mockListTrackerProjects.mockReset().mockResolvedValue([
		{
			id: 1,
			name: "Web",
			startDate: null,
			endDate: null,
			position: 1,
			version: 1,
			phases: [],
		},
	] satisfies TrackerProject[]);
	stubBoardPageContexts(
		{
			columns: [],
			setColumns: vi.fn(),
			loadError: false,
			refresh,
			cancelScheduledRefresh: vi.fn(),
			deleteCard: vi.fn(),
		},
		{
			activeWorkspaceId: 7,
			boardViewMode: "board",
			setBoardViewMode: vi.fn(),
		},
	);
});
afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

describe("BoardPage empty-board template picker", () => {
	it("renders the TemplatePicker on an empty board (not the bare AddColumn empty state)", () => {
		render(<BoardPage />, { wrapper: MemoryRouter });
		expect(screen.getByText("Software Dev")).toBeTruthy();
		expect(screen.queryByRole("button", { name: /^add column$/i })).toBeNull();
	});

	it("on a 409 apply, silently refetches and shows no error toast", async () => {
		applyTemplate.mockRejectedValueOnce(new ApiError("conflict", 409));
		render(<BoardPage />, { wrapper: MemoryRouter });
		fireEvent.click(
			screen.getAllByRole("button", { name: /use this template/i })[0],
		);
		await waitFor(() => expect(refresh).toHaveBeenCalled());
		expect(showToast.mock.calls.every((c) => c[1] !== "error")).toBe(true);
	});

	it("on a non-409 apply error, shows an error toast and keeps the picker", async () => {
		applyTemplate.mockRejectedValueOnce(new ApiError("server boom", 500));
		render(<BoardPage />, { wrapper: MemoryRouter });
		fireEvent.click(
			screen.getAllByRole("button", { name: /use this template/i })[0],
		);
		await waitFor(() =>
			expect(showToast.mock.calls.some((c) => c[1] === "error")).toBe(true),
		);
		expect(screen.getByText("Software Dev")).toBeTruthy();
	});

	it("on 'Start blank instead', shows the manual AddColumn state and never applies", () => {
		render(<BoardPage />, { wrapper: MemoryRouter });
		fireEvent.click(
			screen.getByRole("button", { name: /start blank instead/i }),
		);
		expect(screen.getByRole("button", { name: /^add column$/i })).toBeTruthy();
		expect(applyTemplate).not.toHaveBeenCalled();
	});
});

const listColumns = [
	{
		id: 1,
		title: "To Do",
		position: 0,
		wipLimit: null,
		policy: "",
		isDone: false,
		statusRole: "backlog" as const,
		isSignable: false,
		signableAssigneeId: null,
		color: null,
		cards: [
			{
				id: 1,
				columnId: 1,
				title: "Ship feature",
				description: "",
				position: 1,
				version: 1,
				createdAt: "2026-08-01T00:00:00.000Z",
				updatedAt: "2026-08-01T00:00:00.000Z",
				startedAt: null,
				doneAt: null,
				dueDate: null,
				assignees: [],
			},
		],
	},
	{
		id: 2,
		title: "In Progress",
		position: 1,
		wipLimit: null,
		policy: "",
		isDone: false,
		statusRole: "backlog" as const,
		isSignable: false,
		signableAssigneeId: null,
		color: null,
		cards: [],
	},
];

describe("BoardPage list view column change", () => {
	function rowInColumn(title: string, column: string) {
		const section = screen.getByText(title).closest("section");
		if (!section || !within(section).queryByRole("heading", { name: column }))
			throw new Error(title + " is not in " + column);
		return section;
	}
	async function openColumnPicker(title: string) {
		const row = (await screen.findByText(title)).closest("li")!;
		fireEvent.click(
			within(row).getByRole("button", { name: /More properties/ }),
		);
		fireEvent.click(
			screen.getByRole("button", { name: "Change column for " + title }),
		);
	}
	it("moves a card via the list properties menu", async () => {
		const setColumns = vi.fn();
		stubBoardPageContexts(
			{
				columns: listColumns,
				setColumns,
				loadError: false,
				refresh,
				cancelScheduledRefresh: vi.fn(),
				deleteCard: vi.fn(),
				saveCard: vi.fn(),
			},
			{
				activeWorkspaceId: 7,
				boardViewMode: "list",
				setBoardViewMode: vi.fn(),
			},
		);
		render(<BoardPage />, { wrapper: MemoryRouter });
		await openColumnPicker("Ship feature");
		fireEvent.click(screen.getByRole("option", { name: /In Progress/ }));

		await waitFor(() =>
			expect(moveCard).toHaveBeenCalledWith(7, 1, {
				toColumnId: 2,
				index: 0,
				version: 1,
			}),
		);
		expect(refresh).toHaveBeenCalled();
	});

	it("rolls back and shows an error toast when moveCard fails", async () => {
		moveCard.mockRejectedValueOnce(new Error("network down"));
		const setColumns = vi.fn();
		stubBoardPageContexts(
			{
				columns: listColumns,
				setColumns,
				loadError: false,
				refresh,
				cancelScheduledRefresh: vi.fn(),
				deleteCard: vi.fn(),
				saveCard: vi.fn(),
			},
			{
				activeWorkspaceId: 7,
				boardViewMode: "list",
				setBoardViewMode: vi.fn(),
			},
		);
		render(<BoardPage />, { wrapper: MemoryRouter });
		await openColumnPicker("Ship feature");
		fireEvent.click(screen.getByRole("option", { name: /In Progress/ }));

		await waitFor(() => expect(showToast).toHaveBeenCalled());
		expect(showToast.mock.calls[0]?.[1]).toBe("error");
		expect(setColumns.mock.calls.length).toBeGreaterThanOrEqual(2);
	});

	it("reverts and refreshes on version conflict, dropping queued picks", async () => {
		moveCard.mockRejectedValueOnce(
			new ApiError("conflict", 409, "version_conflict"),
		);
		renderListBoard(listColumns);
		await waitFor(() => rowInColumn("Ship feature", "To Do"));

		await openColumnPicker("Ship feature");
		fireEvent.click(screen.getByRole("option", { name: /In Progress/ }));
		await waitFor(() =>
			expect(rowInColumn("Ship feature", "In Progress")).toBeTruthy(),
		);

		await waitFor(() => expect(refresh).toHaveBeenCalled());
		expect(showToast.mock.calls[0]?.[1]).toBe("warning");
		expect(rowInColumn("Ship feature", "To Do")).toBeTruthy();
	});

	it("defers a second column pick until the first request settles", async () => {
		const columnsWithDone: Column[] = [
			...listColumns,
			{
				id: 3,
				title: "Done",
				position: 2,
				wipLimit: null,
				policy: "",
				isDone: true,
				statusRole: "in_progress" as const,
				isSignable: false,
				signableAssigneeId: null,
				color: null,
				cards: [],
			},
		];
		let rejectFirst: ((err: Error) => void) | undefined;
		moveCard
			.mockImplementationOnce(
				() =>
					new Promise((_resolve, reject) => {
						rejectFirst = reject;
					}),
			)
			.mockResolvedValueOnce({
				id: 1,
				columnId: 3,
				title: "Ship feature",
				description: "",
				position: 1,
				version: 2,
				createdAt: "2026-08-01T00:00:00.000Z",
				updatedAt: "2026-08-01T00:00:00.000Z",
				startedAt: null,
				doneAt: "2026-08-02T00:00:00.000Z",
				dueDate: null,
				assignees: [],
			});
		renderListBoard(columnsWithDone);
		await waitFor(() => rowInColumn("Ship feature", "To Do"));

		await openColumnPicker("Ship feature");
		fireEvent.click(screen.getByRole("option", { name: /In Progress/ }));
		await waitFor(() =>
			expect(rowInColumn("Ship feature", "In Progress")).toBeTruthy(),
		);

		await openColumnPicker("Ship feature");
		fireEvent.click(screen.getByRole("option", { name: /^Done$/ }));
		expect(moveCard).toHaveBeenCalledTimes(1);

		rejectFirst?.(new Error("network down"));
		await waitFor(() => expect(moveCard).toHaveBeenCalledTimes(2));
		expect(moveCard).toHaveBeenLastCalledWith(7, 1, {
			toColumnId: 3,
			index: 0,
			version: 1,
		});
		await waitFor(() =>
			expect(rowInColumn("Ship feature", "Done")).toBeTruthy(),
		);
	});

	it("rolls back only the failed card when another card moved concurrently", async () => {
		const twoCardColumns: Column[] = [
			{
				...listColumns[0]!,
				cards: [
					listColumns[0]!.cards[0]!,
					{
						...listColumns[0]!.cards[0]!,
						id: 2,
						title: "Other task",
						position: 2,
					},
				],
			},
			listColumns[1]!,
		];
		let rejectFirst: ((err: Error) => void) | undefined;
		moveCard
			.mockImplementationOnce(
				() =>
					new Promise((_resolve, reject) => {
						rejectFirst = reject;
					}),
			)
			.mockResolvedValueOnce({
				id: 2,
				columnId: 2,
				title: "Other task",
				description: "",
				position: 1,
				version: 1,
				createdAt: "2026-08-01T00:00:00.000Z",
				updatedAt: "2026-08-01T00:00:00.000Z",
				startedAt: null,
				doneAt: null,
				dueDate: null,
				assignees: [],
			});
		renderListBoard(twoCardColumns);
		await waitFor(() => rowInColumn("Ship feature", "To Do"));

		await openColumnPicker("Ship feature");
		fireEvent.click(screen.getByRole("option", { name: /In Progress/ }));

		await openColumnPicker("Other task");
		fireEvent.click(screen.getByRole("option", { name: /In Progress/ }));
		await waitFor(() =>
			expect(rowInColumn("Other task", "In Progress")).toBeTruthy(),
		);

		rejectFirst?.(new Error("network down"));
		await waitFor(() => expect(showToast).toHaveBeenCalled());
		expect(rowInColumn("Ship feature", "To Do")).toBeTruthy();
		expect(rowInColumn("Other task", "In Progress")).toBeTruthy();
	});

	it("completes a queued A→B→A move using refreshed card state", async () => {
		let resolveFirst: ((value: unknown) => void) | undefined;
		moveCard
			.mockImplementationOnce(
				() =>
					new Promise((resolve) => {
						resolveFirst = resolve;
					}),
			)
			.mockResolvedValueOnce({
				id: 1,
				columnId: 1,
				title: "Ship feature",
				description: "",
				position: 1,
				version: 3,
				createdAt: "2026-08-01T00:00:00.000Z",
				updatedAt: "2026-08-01T00:00:00.000Z",
				startedAt: null,
				doneAt: null,
				dueDate: null,
				assignees: [],
			});
		renderListBoard(listColumns);
		await waitFor(() => rowInColumn("Ship feature", "To Do"));

		await openColumnPicker("Ship feature");
		fireEvent.click(screen.getByRole("option", { name: /In Progress/ }));
		await waitFor(() =>
			expect(rowInColumn("Ship feature", "In Progress")).toBeTruthy(),
		);

		await openColumnPicker("Ship feature");
		fireEvent.click(screen.getByRole("option", { name: /To Do/ }));
		expect(moveCard).toHaveBeenCalledTimes(1);

		resolveFirst?.({
			id: 1,
			columnId: 2,
			title: "Ship feature",
			description: "",
			position: 1,
			version: 2,
			createdAt: "2026-08-01T00:00:00.000Z",
			startedAt: null,
			doneAt: null,
			dueDate: null,
			assignees: [],
		});

		await waitFor(() => expect(moveCard).toHaveBeenCalledTimes(2));
		expect(moveCard).toHaveBeenLastCalledWith(7, 1, {
			toColumnId: 1,
			index: 0,
			version: 2,
		});
		await waitFor(() =>
			expect(rowInColumn("Ship feature", "To Do")).toBeTruthy(),
		);
	});
});

const boardColumns: Column[] = [
	{
		id: 1,
		title: "To do",
		position: 0,
		wipLimit: null,
		policy: "",
		isDone: false,
		statusRole: "backlog" as const,
		isSignable: false,
		signableAssigneeId: null,
		color: null,
		cards: [],
	},
	{
		id: 2,
		title: "In Progress",
		position: 1,
		wipLimit: null,
		policy: "",
		isDone: false,
		statusRole: "backlog" as const,
		isSignable: false,
		signableAssigneeId: null,
		color: null,
		cards: [],
	},
];

function renderBoardView(
	columns: Column[] = boardColumns,
	workspaceId = 7,
	initialMode: BoardViewMode = "board",
) {
	let rerenderBoard = () => {};
	const workspace = {
		activeWorkspaceId: workspaceId,
		boardViewMode: initialMode,
		setBoardViewMode: (mode: BoardViewMode) => {
			workspace.boardViewMode = mode;
			rerenderBoard();
		},
	};
	stubBoardPageContexts(
		{
			columns,
			setColumns: vi.fn(),
			loadError: false,
			refresh,
			cancelScheduledRefresh: vi.fn(),
			deleteCard: vi.fn(),
			saveCard: vi.fn(),
		},
		workspace,
	);
	const view = render(<BoardPage />, { wrapper: MemoryRouter });
	rerenderBoard = () => view.rerender(<BoardPage />);
	return view;
}

function openNewTask() {
	fireEvent.click(screen.getByRole("button", { name: "New task" }));
}

function openFirstAddCard() {
	const addButtons = screen.getAllByRole("button", { name: /add card/i });
	fireEvent.click(addButtons[0]!);
}

function openTodoHeaderAdd() {
	const header = screen
		.getByRole("heading", { name: "To do" })
		.closest("header")!;
	fireEvent.click(within(header).getByRole("button", { name: "Add card" }));
	return within(header);
}

function renderBoardWithCreateRefresh(card: Card) {
	const view = renderBoardView();
	refresh.mockImplementation(async () => {
		const board = mockUseBoard();
		const columns: Column[] = board.columns.map((column: Column) =>
			column.id === card.columnId
				? { ...column, cards: [...column.cards, card] }
				: column,
		);
		stubBoardPageContexts({ ...board, columns }, mockUseWorkspace());
		view.rerender(<BoardPage />);
	});
}

function getTitleTextarea() {
	return screen.getAllByRole("combobox", {
		name: "Task title",
	})[0] as HTMLTextAreaElement;
}

async function pickFieldValue(fieldLabel: string, valueLabel: string) {
	const textarea = getTitleTextarea();
	const currentTitle = textarea.value.replace(/\s+$/, "");
	fireEvent.change(textarea, { target: { value: `${currentTitle} ` } });
	fireEvent.keyDown(textarea, { key: "@" });
	await waitFor(() =>
		expect(screen.getByRole("listbox", { name: "Task fields" })).toBeTruthy(),
	);
	// Scope to the composer listbox: the toolbar filter selects have options too.
	const fieldOptions = within(
		screen.getByRole("listbox", { name: "Task fields" }),
	).getAllByRole("option");
	const fieldIndex = fieldOptions.findIndex((option) =>
		option.textContent?.includes(fieldLabel),
	);
	for (let i = 0; i < fieldIndex; i++) {
		fireEvent.keyDown(textarea, { key: "ArrowDown" });
	}
	fireEvent.keyDown(textarea, { key: "Enter" });
	await waitFor(() =>
		expect(
			screen.getByRole("listbox", { name: `${fieldLabel} options` }),
		).toBeTruthy(),
	);
	const valueOptions = within(
		screen.getByRole("listbox", { name: `${fieldLabel} options` }),
	).getAllByRole("option");
	const valueIndex = valueOptions.findIndex((option) =>
		option.textContent?.includes(valueLabel),
	);
	for (let i = 0; i < valueIndex; i++) {
		fireEvent.keyDown(textarea, { key: "ArrowDown" });
	}
	fireEvent.keyDown(textarea, { key: "Enter" });
}

describe("BoardPage Add Card integration", () => {
	it.each<BoardViewMode>([
		"board",
		"list",
		"timeline",
	])("creates in Backlog without a picker from %s", async (mode) => {
		renderBoardView(
			[{ ...boardColumns[0], statusRole: "todo" }, boardColumns[1]],
			7,
			mode,
		);
		openNewTask();
		expect(screen.queryByLabelText("Column")).toBeNull();
		const title = screen.getByRole("combobox", { name: "Task title" });
		expect(document.activeElement).toBe(title);
		expect(
			screen.getByRole("tab", { name: "Board" }).getAttribute("aria-selected"),
		).toBe("true");
		fireEvent.change(title, { target: { value: "Header task" } });
		fireEvent.keyDown(title, { key: "Enter" });
		await waitFor(() =>
			expect(createCard).toHaveBeenCalledWith(
				7,
				expect.objectContaining({ columnId: 2, title: "Header task" }),
			),
		);
		await waitFor(() =>
			expect(screen.queryByRole("combobox", { name: "Task title" })).toBeNull(),
		);
	});

	it("disables New task with no available column and does not send a create", () => {
		renderBoardView([
			{ ...boardColumns[0], cards: [createdBoardCard], wipLimit: 0 },
		]);
		expect(
			screen.getByRole<HTMLButtonElement>("button", { name: "New task" })
				.disabled,
		).toBe(true);
		expect(createCard).not.toHaveBeenCalled();
	});

	it("refocuses an open Backlog draft without losing it", () => {
		renderBoardView();
		openNewTask();
		fireEvent.change(getTitleTextarea(), { target: { value: "Saved draft" } });
		openNewTask();
		expect(getTitleTextarea().value).toBe("Saved draft");
		fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
		expect(createCard).not.toHaveBeenCalled();
	});
	it("creates from another column plus in the first Backlog", async () => {
		renderBoardView();
		fireEvent.click(screen.getAllByRole("button", { name: "Add card" })[1]);
		const title = getTitleTextarea();
		fireEvent.change(title, { target: { value: "Elsewhere" } });
		fireEvent.keyDown(title, { key: "Enter" });
		await waitFor(() =>
			expect(createCard).toHaveBeenCalledWith(
				7,
				expect.objectContaining({ columnId: 1 }),
			),
		);
	});
	it.each([
		"missing",
		"full",
	])("keeps a draft and blocks submission when Backlog becomes %s", (state) => {
		const view = renderBoardView();
		openNewTask();
		fireEvent.change(getTitleTextarea(), { target: { value: "Draft" } });
		const columns = boardColumns.map((c, i) =>
			state === "missing"
				? { ...c, statusRole: "todo" as const }
				: i === 0
					? { ...c, wipLimit: 1, cards: [createdBoardCard] }
					: c,
		);
		stubBoardPageContexts({ ...mockUseBoard(), columns }, mockUseWorkspace());
		view.rerender(<BoardPage />);
		expect(
			screen.getByRole<HTMLButtonElement>("button", { name: "New task" })
				.disabled,
		).toBe(true);
		fireEvent.keyDown(getTitleTextarea(), { key: "Enter" });
		expect(getTitleTextarea().value).toBe("Draft");
		expect(createCard).not.toHaveBeenCalled();
	});
	it("Recover from a create failure without losing the header composer draft", async () => {
		const title = "Retry the saved draft";
		const card = { ...createdBoardCard, title };
		createCard
			.mockRejectedValueOnce(new ApiError("server boom", 500))
			.mockResolvedValueOnce(card);
		renderBoardWithCreateRefresh(card);

		const header = openTodoHeaderAdd();
		await screen.findByRole("combobox", { name: "Task title" });
		await pickFieldValue("Assignee", "Rafi");
		fireEvent.change(getTitleTextarea(), { target: { value: title } });
		fireEvent.click(screen.getByRole("button", { name: "Add to board" }));

		await waitFor(() =>
			expect(showToast).toHaveBeenCalledWith(
				expect.stringContaining("Couldn't add the card"),
				"error",
			),
		);
		expect(
			(
				await screen.findByRole<HTMLTextAreaElement>("combobox", {
					name: "Task title",
				})
			).value,
		).toBe(title);
		expect(screen.getByRole("button", { name: "Assignee: Rafi" })).toBeTruthy();
		expect(screen.queryByRole("button", { name: title })).toBeNull();
		expect(refresh).not.toHaveBeenCalled();

		fireEvent.click(screen.getByRole("button", { name: "Add to board" }));
		await header.findByRole("button", { name: "Add card" });
		expect(screen.queryByRole("combobox", { name: "Task title" })).toBeNull();
		expect(screen.getAllByText(title)).toHaveLength(1);
		expect(createCard).toHaveBeenCalledTimes(2);
		expect(createCard).toHaveBeenNthCalledWith(
			2,
			7,
			expect.objectContaining({ columnId: 1, title, assigneeIds: [1] }),
		);
		expect(refresh).toHaveBeenCalledTimes(1);
	});

	it("Avoid duplicate creation when only refresh fails", async () => {
		const title = "Sync test";
		const card = { ...createdBoardCard, title };
		createCard.mockResolvedValueOnce(card);
		renderBoardWithCreateRefresh(card);
		refresh.mockRejectedValueOnce(new Error("refresh failed"));

		const header = openTodoHeaderAdd();
		const textarea = await screen.findByRole("combobox", {
			name: "Task title",
		});
		fireEvent.change(textarea, { target: { value: title } });
		fireEvent.click(screen.getByRole("button", { name: "Add to board" }));

		await waitFor(() => expect(refresh).toHaveBeenCalledTimes(2));
		await header.findByRole("button", { name: "Add card" });
		expect(screen.queryByRole("combobox", { name: "Task title" })).toBeNull();
		expect(createCard).toHaveBeenCalledTimes(1);
		expect(screen.getAllByText(title)).toHaveLength(1);
		expect(showToast).toHaveBeenCalledWith(
			expect.stringContaining("retrying in the background"),
			"warning",
		);
	});

	it("mounts one catalog provider per Board workspace", async () => {
		const view = renderBoardView();
		await waitFor(() =>
			expect(mockGetWorkspaceMembers).toHaveBeenCalledTimes(1),
		);
		expect(mockListTrackerProjects).toHaveBeenCalledTimes(1);
		expect(
			mockListTrackerVocabularies.mock.calls.filter(
				([, kind]) => kind === "priority",
			),
		).toHaveLength(1);

		stubBoardPageContexts(
			{
				columns: boardColumns,
				setColumns: vi.fn(),
				loadError: false,
				refresh,
				cancelScheduledRefresh: vi.fn(),
				deleteCard: vi.fn(),
				saveCard: vi.fn(),
			},
			{
				activeWorkspaceId: 9,
				boardViewMode: "board",
				setBoardViewMode: vi.fn(),
			},
		);
		view.rerender(<BoardPage />);

		await waitFor(() =>
			expect(mockGetWorkspaceMembers).toHaveBeenCalledTimes(2),
		);
		expect(mockGetWorkspaceMembers).toHaveBeenNthCalledWith(1, 7);
		expect(mockGetWorkspaceMembers).toHaveBeenNthCalledWith(2, 9);
		expect(mockListTrackerProjects).toHaveBeenCalledTimes(2);
	});

	it("propagates Board create field errors into Add Card", async () => {
		createCard.mockRejectedValueOnce(
			new ApiError("invalid metadata", 400, undefined, undefined, {
				projectId: "Project is no longer available.",
				assigneeIds: "Assignee is no longer a workspace member.",
			}),
		);
		renderBoardView();

		openFirstAddCard();
		await waitFor(() => expect(getTitleTextarea()).toBeTruthy());
		await pickFieldValue("Assignee", "Rafi");
		await pickFieldValue("Project", "Web");

		const textarea = getTitleTextarea();
		fireEvent.change(textarea, { target: { value: "Keep draft" } });
		fireEvent.click(
			screen.getAllByRole("button", { name: /add to board/i })[0]!,
		);

		await waitFor(() => expect(createCard).toHaveBeenCalledTimes(1));
		expect(screen.getByRole("combobox", { name: "Task title" })).toBeTruthy();
		expect(textarea.value).toBe("Keep draft");
		const assigneeChip = screen.getAllByRole("button", {
			name: /^Assignee:\s*Rafi$/i,
		})[0];
		const projectChip = screen.getAllByRole("button", {
			name: /^Project:\s*Web$/i,
		})[0];
		expect(assigneeChip?.getAttribute("aria-invalid")).toBe("true");
		expect(projectChip?.getAttribute("aria-invalid")).toBe("true");
	});

	it("preserves Board draft for WIP network and server failures", async () => {
		const cases = [
			{
				name: "wip",
				error: new ApiError("wip", 409),
				toastKind: "warning",
			},
			{
				name: "network",
				error: new Error("network down"),
				toastKind: "error",
			},
			{
				name: "server",
				error: new ApiError("server boom", 500),
				toastKind: "error",
			},
		] as const;

		for (const testCase of cases) {
			createCard.mockReset().mockRejectedValueOnce(testCase.error);
			cleanup();
			renderBoardView();

			openFirstAddCard();
			await waitFor(() => expect(getTitleTextarea()).toBeTruthy());
			await pickFieldValue("Assignee", "Rafi");

			const textarea = getTitleTextarea();
			fireEvent.change(textarea, { target: { value: "Draft stays" } });
			fireEvent.click(
				screen.getAllByRole("button", { name: /add to board/i })[0]!,
			);

			await waitFor(() => expect(createCard).toHaveBeenCalledTimes(1));
			expect(screen.getByRole("combobox", { name: "Task title" })).toBeTruthy();
			expect(textarea.value).toBe("Draft stays");
			expect(
				screen.getByRole("button", { name: "Assignee: Rafi" }),
			).toBeTruthy();
			expect(
				showToast.mock.calls.some((call) => call[1] === testCase.toastKind),
			).toBe(true);
		}
	});
});
