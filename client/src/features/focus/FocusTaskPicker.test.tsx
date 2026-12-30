import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
	mockListMyWork,
	mockUseFocusSession,
	mockUseWorkspace,
	mockShowToast,
	mockUseSearchResults,
} = vi.hoisted(() => ({
	mockListMyWork: vi.fn(),
	mockUseFocusSession: vi.fn(),
	mockUseWorkspace: vi.fn(),
	mockShowToast: vi.fn(),
	mockUseSearchResults: vi.fn(),
}));

vi.mock("../search", () => ({
	useSearchResults: (...a: unknown[]) => mockUseSearchResults(...a),
}));

vi.mock("../../api", async (importOriginal) => {
	const actual = await importOriginal<typeof import("../../api")>();
	return {
		...actual,
		api: { listMyWork: (...a: unknown[]) => mockListMyWork(...a) },
	};
});

vi.mock("./FocusSessionContext", () => ({
	useFocusSession: () => mockUseFocusSession(),
}));

vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => mockUseWorkspace(),
}));

vi.mock("../../shared/ToastContext", () => ({
	useShowToast: () => mockShowToast,
}));

import { ApiError } from "../../api";
import { makeFocusSession } from "../../shared/focusFixtures.test-support";
import FocusTaskPicker from "./FocusTaskPicker";

const WORKSPACE_ID = 7;

const boardItem = {
	id: 481,
	key: "CAM-1",
	title: "Fix the login form",
	columnId: 1,
};
const trackerItem = {
	id: 77,
	key: "OPS-2",
	title: "Write the release notes",
	columnId: null,
};

let focus: ReturnType<typeof vi.fn>;
let start: ReturnType<typeof vi.fn>;

beforeEach(() => {
	mockListMyWork.mockReset();
	mockShowToast.mockReset();
	focus = vi.fn().mockResolvedValue(undefined);
	start = vi.fn();
	mockUseFocusSession.mockReturnValue({
		session: null,
		focus,
		start,
	});
	mockUseWorkspace.mockReturnValue({ activeWorkspaceId: WORKSPACE_ID });
	mockUseSearchResults.mockReset();
	mockUseSearchResults.mockReturnValue({
		rows: [],
		loading: false,
		error: false,
	});
});

afterEach(() => {
	cleanup();
});

describe("FocusTaskPicker (#363)", () => {
	it("lists my unfinished board and tracker tasks in this workspace", async () => {
		mockListMyWork.mockResolvedValue({
			items: [boardItem, trackerItem],
			nextCursor: null,
		});

		render(<FocusTaskPicker />);

		expect(screen.getByText("Loading your tasks…")).toBeTruthy();
		const board = await screen.findByRole("button", {
			name: /Fix the login form/,
		});
		expect(board.textContent).toContain("CAM-1");
		expect(board.textContent).toContain("Board");
		const tracker = screen.getByRole("button", {
			name: /Write the release notes/,
		});
		expect(tracker.textContent).toContain("Tracker");
		expect(mockListMyWork).toHaveBeenCalledWith({
			scope: "active",
			workspaceId: WORKSPACE_ID,
		});
	});

	it("shows an empty state when nothing is assigned", async () => {
		mockListMyWork.mockResolvedValue({ items: [], nextCursor: null });

		render(<FocusTaskPicker />);

		expect(
			await screen.findByText("No open tasks assigned to you."),
		).toBeTruthy();
	});

	it("shows an error with Retry that loads the list again", async () => {
		mockListMyWork
			.mockRejectedValueOnce(new Error("offline"))
			.mockResolvedValueOnce({ items: [boardItem], nextCursor: null });

		render(<FocusTaskPicker />);

		expect(
			await screen.findByText(
				"Couldn't load your tasks. Check your connection and try again.",
			),
		).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "Retry" }));
		expect(
			await screen.findByRole("button", { name: /Fix the login form/ }),
		).toBeTruthy();
		expect(mockListMyWork).toHaveBeenCalledTimes(2);
	});

	it("picking a task opens it ready and never starts the timer", async () => {
		let resolveFocus: () => void = () => {};
		focus.mockImplementation(
			() =>
				new Promise<void>((resolve) => {
					resolveFocus = resolve;
				}),
		);
		mockListMyWork.mockResolvedValue({
			items: [boardItem, trackerItem],
			nextCursor: null,
		});

		render(<FocusTaskPicker />);
		fireEvent.click(
			await screen.findByRole("button", { name: /Write the release notes/ }),
		);

		expect(focus).toHaveBeenCalledWith({ columnId: null, taskId: 77 });
		expect(
			(
				screen.getByRole("button", {
					name: /Fix the login form/,
				}) as HTMLButtonElement
			).disabled,
		).toBe(true);
		resolveFocus();
		await waitFor(() => expect(focus).toHaveBeenCalledTimes(1));
		expect(start).not.toHaveBeenCalled();
	});

	it("toasts when focus can't start", async () => {
		focus.mockRejectedValue(new ApiError("boom", 500));
		mockListMyWork.mockResolvedValue({ items: [boardItem], nextCursor: null });

		render(<FocusTaskPicker />);
		fireEvent.click(
			await screen.findByRole("button", { name: /Fix the login form/ }),
		);

		await waitFor(() =>
			expect(mockShowToast).toHaveBeenCalledWith(
				"Couldn't start focus. Try again.",
				"error",
			),
		);
	});

	it("asks Switch focus? when another task is live, then reports the pick", async () => {
		const live = makeFocusSession({
			id: 9,
			version: 5,
			columnId: null,
			taskId: 77,
		});
		const switchTo = vi.fn().mockResolvedValue(undefined);
		mockUseFocusSession.mockReturnValue({
			session: live,
			focus,
			start,
			switchTo,
		});
		focus.mockRejectedValue(
			new ApiError(
				"Session active",
				409,
				"session_active",
				undefined,
				undefined,
				live,
			),
		);
		mockListMyWork.mockResolvedValue({ items: [boardItem], nextCursor: null });
		const onPicked = vi.fn();

		render(<FocusTaskPicker onPicked={onPicked} />);
		fireEvent.click(
			await screen.findByRole("button", { name: /Fix the login form/ }),
		);
		await screen.findByRole("dialog", { name: "Switch focus" });
		expect(mockShowToast).not.toHaveBeenCalled();
		fireEvent.click(screen.getByRole("button", { name: "Switch focus" }));

		await waitFor(() => expect(onPicked).toHaveBeenCalledTimes(1));
		expect(switchTo).toHaveBeenCalledWith({
			columnId: 1,
			taskId: 481,
			version: 5,
			sessionId: 9,
		});
	});

	it("picking the task already in focus just goes back to it", async () => {
		mockUseFocusSession.mockReturnValue({
			session: makeFocusSession({ columnId: 1, taskId: 481 }),
			focus,
			start,
			switchTo: vi.fn(),
		});
		mockListMyWork.mockResolvedValue({ items: [boardItem], nextCursor: null });
		const onPicked = vi.fn();

		render(<FocusTaskPicker onPicked={onPicked} />);
		fireEvent.click(
			await screen.findByRole("button", { name: /Fix the login form/ }),
		);

		expect(onPicked).toHaveBeenCalledTimes(1);
		expect(focus).not.toHaveBeenCalled();
	});
});

describe("FocusTaskPicker search (#363)", () => {
	const unassigned = {
		kind: "task",
		targetId: 900,
		workspaceId: WORKSPACE_ID,
		title: "Somebody else's bug",
		href: "/board/card/900",
		columnId: 1,
	};
	const project = {
		kind: "project",
		targetId: 5,
		workspaceId: WORKSPACE_ID,
		title: "Somebody's project",
		href: "/projects/5",
	};

	function searchFor(term: string) {
		fireEvent.change(screen.getByRole("searchbox", { name: "Search tasks" }), {
			target: { value: term },
		});
	}

	beforeEach(() => {
		mockListMyWork.mockResolvedValue({
			items: [boardItem, trackerItem],
			nextCursor: null,
		});
	});

	it("finds any task in the workspace, including unassigned ones, and opens it", async () => {
		mockUseSearchResults.mockImplementation(
			(_open: boolean, _ws: number, query: string) =>
				query.trim()
					? { rows: [project, unassigned], loading: false, error: false }
					: { rows: [], loading: false, error: false },
		);
		render(<FocusTaskPicker />);
		await screen.findByRole("button", { name: /Fix the login form/ });
		const box = screen.getByRole("searchbox", { name: "Search tasks" });
		expect(box.getAttribute("placeholder")).toBe("Search tasks…");
		expect(box.getAttribute("maxlength")).toBe("120");

		searchFor("bug");

		const row = screen.getByRole("button", { name: /Somebody else's bug/ });
		expect(row.textContent).toContain("Board");
		expect(screen.queryByText("Somebody's project")).toBeNull();
		expect(
			screen.queryByRole("button", { name: /Fix the login form/ }),
		).toBeNull();
		expect(mockUseSearchResults).toHaveBeenLastCalledWith(
			true,
			WORKSPACE_ID,
			"bug",
		);
		fireEvent.click(row);
		expect(focus).toHaveBeenCalledWith({ columnId: 1, taskId: 900 });

		searchFor("   ");
		expect(
			screen.getByRole("button", { name: /Fix the login form/ }),
		).toBeTruthy();
	});

	it("announces searching, no results and errors", async () => {
		render(<FocusTaskPicker />);
		await screen.findByRole("button", { name: /Fix the login form/ });

		mockUseSearchResults.mockReturnValue({
			rows: [],
			loading: true,
			error: false,
		});
		searchFor("zz");
		expect(screen.getByRole("status").textContent).toBe("Searching…");

		mockUseSearchResults.mockReturnValue({
			rows: [project],
			loading: false,
			error: false,
		});
		searchFor("zzz");
		expect(screen.getByRole("status").textContent).toBe(
			"No tasks match. Try another search.",
		);

		mockUseSearchResults.mockReturnValue({
			rows: [],
			loading: false,
			error: true,
		});
		searchFor("zzzz");
		expect(screen.getByRole("status").textContent).toBe(
			"Couldn't search tasks. Check your connection and try again.",
		);
	});

	it("can put the cursor in the search box when opened from a live session", async () => {
		render(<FocusTaskPicker autoFocusSearch />);
		await screen.findByRole("button", { name: /Fix the login form/ });
		expect(document.activeElement).toBe(
			screen.getByRole("searchbox", { name: "Search tasks" }),
		);
	});

	it("moves between the box and the rows with the arrow keys", async () => {
		render(<FocusTaskPicker />);
		const first = await screen.findByRole("button", {
			name: /Fix the login form/,
		});
		const second = screen.getByRole("button", {
			name: /Write the release notes/,
		});
		const box = screen.getByRole("searchbox", { name: "Search tasks" });

		box.focus();
		fireEvent.keyDown(box, { key: "ArrowDown" });
		expect(document.activeElement).toBe(first);
		fireEvent.keyDown(first, { key: "ArrowDown" });
		expect(document.activeElement).toBe(second);
		fireEvent.keyDown(second, { key: "ArrowDown" });
		expect(document.activeElement).toBe(second);
		fireEvent.keyDown(second, { key: "ArrowUp" });
		expect(document.activeElement).toBe(first);
		fireEvent.keyDown(first, { key: "ArrowUp" });
		expect(document.activeElement).toBe(box);
	});
});
