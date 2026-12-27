import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
	mockUseBoard,
	mockUseWorkspace,
	mockGetWorkspaceMembers,
	mockListTrackerVocabularies,
	mockListTrackerProjects,
} = vi.hoisted(() => ({
	mockUseBoard: vi.fn(),
	mockUseWorkspace: vi.fn(),
	mockGetWorkspaceMembers: vi.fn(),
	mockListTrackerVocabularies: vi.fn(),
	mockListTrackerProjects: vi.fn(),
}));

vi.mock("react-router", () => ({
	useMatch: () => null,
	useLocation: () => ({ pathname: "/board", search: "", state: null }),
	useNavigate: () => vi.fn(),
	Outlet: () => null,
}));
vi.mock("../api", () => {
	const api = {
		listWorkItems: async () => [],
		getWorkspaceMembers: (...args: unknown[]) =>
			mockGetWorkspaceMembers(...args),
		listTrackerVocabularies: (...args: unknown[]) =>
			mockListTrackerVocabularies(...args),
		listTrackerProjects: (...args: unknown[]) =>
			mockListTrackerProjects(...args),
	};
	return { ApiError: Error, api };
});
vi.mock("../shared/LoadingCamel", () => ({ default: () => null }));
vi.mock("../shared/SuccessAnimation", () => ({ default: () => null }));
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

import BoardPage from "./BoardPage";

const showToast = vi.fn();
const subscribeEvents = () => () => {};

const boardColumns = [
	{
		id: 1,
		title: "Todo",
		position: 0,
		wipLimit: null,
		policy: "",
		isDone: false,
		isSignable: false,
		signableAssigneeId: null,
		color: null,
		cards: [],
	},
];

function stubContexts(
	boardViewMode: "board" | "list" | "timeline",
	columns: typeof boardColumns | [] = boardColumns,
) {
	mockUseBoard.mockReturnValue({
		columns,
		connectionRevision: 0,
		subscribeCardEvents: subscribeEvents,
		subscribeTrackerEvents: subscribeEvents,
		setColumns: vi.fn(),
		loadError: false,
		refresh: vi.fn(),
		cancelScheduledRefresh: vi.fn(),
		deleteCard: vi.fn(),
	});
	mockUseWorkspace.mockReturnValue({
		activeWorkspaceId: 7,
		boardViewMode,
		setBoardViewMode: vi.fn(),
	});
}

describe("BoardPage view mode routing", () => {
	beforeEach(() => {
		mockGetWorkspaceMembers.mockReset().mockResolvedValue({ members: [] });
		mockListTrackerVocabularies.mockReset().mockResolvedValue([]);
		mockListTrackerProjects.mockReset().mockResolvedValue([]);
	});

	afterEach(cleanup);

	it("renders the unified List when boardViewMode is list", async () => {
		stubContexts("list");
		render(<BoardPage />);
		expect(
			await screen.findByRole("combobox", { name: "Group by" }),
		).toBeTruthy();
	});

	it("renders kanban columns when boardViewMode is board", () => {
		stubContexts("board");
		render(<BoardPage />);
		expect(screen.getByRole("heading", { name: "Todo" })).toBeTruthy();
		expect(screen.queryByTestId("list-view")).toBeNull();
	});

	it("renders the Gantt timeline when boardViewMode is timeline", () => {
		const today = new Date();
		const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
		stubContexts("timeline", [
			{
				...boardColumns[0],
				cards: [
					{
						id: 41,
						columnId: 1,
						title: "Dated task",
						dueDate: iso,
						startDate: null,
						doneAt: null,
						assignees: [],
					},
				],
			},
		] as unknown as typeof boardColumns);
		render(<BoardPage />);
		const [sidebar] = screen.getAllByRole("group", { name: "Todo" });
		expect(
			within(sidebar).getByRole("button", { name: "Dated task" }),
		).toBeTruthy();
		expect(screen.getByRole("button", { name: /^Dated task: / })).toBeTruthy();
		expect(screen.queryByTestId("list-view")).toBeNull();
	});

	it("renders ViewSwitcher in the toolbar, not in the board canvas", () => {
		stubContexts("board");
		const { container } = render(<BoardPage />);
		const tablist = screen.getByRole("tablist", { name: "Tasks view" });
		expect(tablist.closest(".board-canvas")).toBeNull();
		expect(container.querySelector(".board-canvas .mb-4")).toBeNull();
	});
});
