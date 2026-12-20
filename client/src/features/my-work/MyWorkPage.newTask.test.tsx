import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { useMemo } from "react";
import {
	MemoryRouter,
	Route,
	Routes,
	useLocation,
	useSearchParams,
} from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MyWorkItem } from "../../shared/myWorkTypes";

const {
	mockListMyWork,
	mockListActive,
	mockGetBoard,
	mockCreateCard,
	mockCreateWorkItem,
	mockGetMembers,
	mockListVocab,
	mockListProjects,
	mockAttemptSwitch,
	mockUseWorkspace,
} = vi.hoisted(() => ({
	mockListMyWork: vi.fn(),
	mockListActive: vi.fn(),
	mockGetBoard: vi.fn(),
	mockCreateCard: vi.fn(),
	mockCreateWorkItem: vi.fn(),
	mockGetMembers: vi.fn(),
	mockListVocab: vi.fn(),
	mockListProjects: vi.fn(),
	mockAttemptSwitch: vi.fn(),
	mockUseWorkspace: vi.fn(),
}));

vi.mock("../../api", () => ({
	api: {
		listMyWork: (...a: unknown[]) => mockListMyWork(...a),
		listActiveMyWorkCandidates: (...a: unknown[]) => mockListActive(...a),
		getBoard: (...a: unknown[]) => mockGetBoard(...a),
		createCard: (...a: unknown[]) => mockCreateCard(...a),
		createWorkItem: (...a: unknown[]) => mockCreateWorkItem(...a),
		getWorkspaceMembers: (...a: unknown[]) => mockGetMembers(...a),
		listTrackerVocabularies: (...a: unknown[]) => mockListVocab(...a),
		listTrackerProjects: (...a: unknown[]) => mockListProjects(...a),
	},
	ApiError: class ApiError extends Error {},
}));

vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => mockUseWorkspace(),
}));

import { MyWorkPageView, parseMyWorkViewState, useMyWorkData } from "./index";

/**
 * Feature modules may not import pages/, so this mirrors MyWorkPage's wiring of
 * useMyWorkData into MyWorkPageView (onListRefresh = fresh load, no detail).
 */
function MyWorkPage() {
	const [searchParams] = useSearchParams();
	const view = useMemo(
		() => parseMyWorkViewState(searchParams),
		[searchParams],
	);
	const data = useMyWorkData(view);
	return (
		<MyWorkPageView
			view={view}
			detailSelection={null}
			loaded={data.loaded}
			loading={data.loading}
			loadError={data.loadError}
			workspaceOptions={data.workspaceOptions}
			updateView={() => {}}
			handlePageChange={data.handlePageChange}
			onRefresh={() => void data.loadData({ fresh: true, refreshDetail: true })}
			onListRefresh={() =>
				void data.loadData({ fresh: true, refreshDetail: false })
			}
			onRetry={() => void data.loadData({ fresh: true, refreshDetail: true })}
			onSelect={() => {}}
			onCloseDetail={() => {}}
			detailRefreshToken={data.detailRefreshToken}
		/>
	);
}

const A = {
	id: 1,
	name: "Alpha",
	role: "member",
	isPersonal: false,
	memberCount: 2,
};
const B = {
	id: 2,
	name: "Beta",
	role: "member",
	isPersonal: false,
	memberCount: 2,
};

function workspaceValue(overrides: Record<string, unknown> = {}) {
	return {
		user: { id: 7 },
		workspaces: [A, B],
		activeWorkspaceId: 1,
		reloadWorkspaces: vi.fn().mockResolvedValue([]),
		attemptSwitchWorkspace: mockAttemptSwitch,
		switchConfirm: { open: false },
		hasUnsavedCardEdits: false,
		hasActiveFocusSession: false,
		focusSessionHydrated: true,
		...overrides,
	};
}

function makeItem(): MyWorkItem {
	return {
		id: 55,
		key: "B-12",
		title: "Fix login",
		description: "",
		source: "board",
		status: {
			id: 11,
			kind: "status",
			name: "Todo",
			position: 1,
			colour: "#4e759d",
			category: "unstarted",
			slot: null,
		},
		priority: null,
		labels: [],
		assignees: [],
		version: 1,
		createdAt: "2026-09-11T00:00:00.000Z",
		updatedAt: "2026-09-11T00:00:00.000Z",
		workspace: { id: 2, name: "Beta", timezone: "UTC" },
		workspaceId: 2,
		workspaceName: "Beta",
		identity: { workspaceId: 2, source: "board", key: "B-12" },
		statusCategory: "unstarted",
		canMarkDone: true,
		markDoneReason: null,
	} as unknown as MyWorkItem;
}

function LocationProbe() {
	const location = useLocation();
	return (
		<output data-testid="location">
			{location.pathname}
			{location.search}
		</output>
	);
}

function ui(initial: string) {
	return (
		<MemoryRouter initialEntries={[initial]}>
			<Routes>
				<Route path="/my-work" element={<MyWorkPage />} />
				<Route path="*" element={null} />
			</Routes>
			<LocationProbe />
		</MemoryRouter>
	);
}

function column(id: number, title: string) {
	return {
		id,
		title,
		position: id,
		statusRole: "backlog",
		wipLimit: null,
		policy: "",
		isDone: false,
		isSignable: false,
		signableAssigneeId: null,
		color: null,
		cards: [],
	};
}

let listed: MyWorkItem[] = [];

beforeEach(() => {
	localStorage.clear();
	listed = [];
	mockUseWorkspace.mockReturnValue(workspaceValue());
	mockAttemptSwitch.mockReturnValue(true);
	const list = async () => ({ items: listed, nextCursor: null });
	mockListMyWork.mockImplementation(list);
	mockListActive.mockImplementation(list);
	mockGetBoard.mockResolvedValue({ columns: [column(11, "Todo")] });
	mockCreateCard.mockImplementation(async () => {
		listed = [makeItem()];
		return { id: 55, key: "B-12" };
	});
	mockCreateWorkItem.mockResolvedValue({ id: 66, key: "T-3" });
	mockGetMembers.mockResolvedValue({ members: [] });
	mockListVocab.mockResolvedValue([]);
	mockListProjects.mockResolvedValue([]);
});

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

async function createInBeta() {
	fireEvent.click(await screen.findByRole("button", { name: "New task" }));
	const dialog = await screen.findByRole("dialog", { name: "New task" });
	fireEvent.change(
		within(dialog).getByRole("combobox", { name: "Workspace" }),
		{
			target: { value: "2" },
		},
	);
	await waitFor(() => expect(mockGetBoard).toHaveBeenCalledWith(2));
	expect(within(dialog).queryByRole("combobox", { name: "Column" })).toBeNull();
	await within(dialog).findByText("Backlog");
	fireEvent.change(
		within(dialog).getByRole("combobox", { name: /task title/i }),
		{ target: { value: "Fix login" } },
	);
	fireEvent.click(within(dialog).getByRole("button", { name: "Create task" }));
	await waitFor(() => expect(mockCreateCard).toHaveBeenCalledTimes(1));
	expect(mockCreateCard.mock.calls[0].slice(0, 2)).toEqual([
		2,
		expect.objectContaining({ columnId: 11 }),
	]);
	return dialog;
}

const listCalls = () =>
	mockListMyWork.mock.calls.length + mockListActive.mock.calls.length;

describe("MyWorkPage New task entry", () => {
	it("refreshes the list after create without switching workspace (S2)", async () => {
		render(ui("/my-work?scope=all"));
		await waitFor(() => expect(listCalls()).toBeGreaterThan(0));
		expect(screen.queryByText("Fix login")).toBeNull();
		const before = listCalls();
		await createInBeta();
		await waitFor(() =>
			expect(screen.getAllByText("Fix login").length).toBeGreaterThan(0),
		);
		expect(listCalls()).toBeGreaterThan(before);
		const createOrder = mockCreateCard.mock.invocationCallOrder[0];
		const lastList = Math.max(
			...mockListMyWork.mock.invocationCallOrder,
			...mockListActive.mock.invocationCallOrder,
		);
		expect(lastList).toBeGreaterThan(createOrder);
		expect(mockAttemptSwitch).not.toHaveBeenCalled();
		expect(screen.getAllByText("Beta").length).toBeGreaterThan(0);
	});

	it("notes hidden-by-filters when the view filters another workspace (S14)", async () => {
		render(ui("/my-work?scope=all&workspaceId=1"));
		const dialog = await createInBeta();
		await within(dialog).findByText("Hidden by current filters");
		expect(mockAttemptSwitch).not.toHaveBeenCalled();
	});

	it("disables New task with a description when there are no workspaces (S17)", async () => {
		mockUseWorkspace.mockReturnValue(workspaceValue({ workspaces: [] }));
		render(ui("/my-work"));
		const button = (await screen.findByRole("button", {
			name: "New task",
		})) as HTMLButtonElement;
		expect(button.disabled).toBe(true);
		const describedBy = button.getAttribute("aria-describedby");
		expect(describedBy).not.toBeNull();
		expect(document.getElementById(describedBy as string)?.textContent).toBe(
			"Join or create a workspace to add tasks",
		);
	});
});

describe("MyWorkPage New task guarded Open", () => {
	const location = () => screen.getByTestId("location").textContent;

	it("switches through the guard, then opens the created card (S3b)", async () => {
		const view = render(ui("/my-work?scope=all"));
		await createInBeta();
		expect(mockAttemptSwitch).not.toHaveBeenCalled();
		fireEvent.click(
			await screen.findByRole("button", { name: "Open in Board" }),
		);
		expect(mockAttemptSwitch).toHaveBeenCalledTimes(1);
		expect(mockAttemptSwitch).toHaveBeenCalledWith(2);
		expect(location()).toContain("/my-work");
		mockUseWorkspace.mockReturnValue(workspaceValue({ activeWorkspaceId: 2 }));
		view.rerender(ui("/my-work?scope=all"));
		await waitFor(() => expect(location()).toBe("/board/card/55"));
	});

	it("waits for confirmation before navigating (S3b)", async () => {
		mockUseWorkspace.mockReturnValue(
			workspaceValue({ hasUnsavedCardEdits: true }),
		);
		const view = render(ui("/my-work?scope=all"));
		await createInBeta();
		fireEvent.click(
			await screen.findByRole("button", { name: "Open in Board" }),
		);
		expect(mockAttemptSwitch).toHaveBeenCalledWith(2);
		mockUseWorkspace.mockReturnValue(
			workspaceValue({
				hasUnsavedCardEdits: true,
				switchConfirm: { open: true },
			}),
		);
		view.rerender(ui("/my-work?scope=all"));
		expect(location()).toContain("/my-work");
		mockUseWorkspace.mockReturnValue(
			workspaceValue({
				hasUnsavedCardEdits: true,
				activeWorkspaceId: 2,
				switchConfirm: { open: false },
			}),
		);
		view.rerender(ui("/my-work?scope=all"));
		await waitFor(() => expect(location()).toBe("/board/card/55"));
	});

	it("keeps the success dialog open when Focus blocks the switch (#430)", async () => {
		mockUseWorkspace.mockReturnValue(
			workspaceValue({ hasActiveFocusSession: true }),
		);
		mockAttemptSwitch.mockReturnValue(false);
		render(ui("/my-work?scope=all"));
		const dialog = await createInBeta();
		fireEvent.click(
			await within(dialog).findByRole("button", { name: "Open in Board" }),
		);
		expect(mockAttemptSwitch).toHaveBeenCalledWith(2);
		expect(screen.getByRole("dialog", { name: "New task" })).toBeTruthy();
		expect(screen.getByRole("button", { name: "Open in Board" })).toBeTruthy();
		expect(location()).toContain("/my-work");
	});
});
