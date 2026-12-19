import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { useState } from "react";
import {
	MemoryRouter,
	Navigate,
	Route,
	Routes,
	useNavigate,
} from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MyWorkListResponse } from "../shared/myWorkTypes";
import {
	beginMyWorkMutation,
	resetMyWorkMutationsForTests,
} from "../shared/workItemMutations";
import AuthPage from "./AuthPage";

const { mockUseWorkspace } = vi.hoisted(() => ({
	mockUseWorkspace: vi.fn(),
}));

vi.mock("../api", async () =>
	(await import("../shared/apiMock.test-support")).apiModuleMock(),
);

vi.mock("../shared/WorkspaceContext", () => ({
	useWorkspace: () => mockUseWorkspace(),
}));

import { ApiError } from "../api";
import { apiMock, resetApiMock } from "../shared/apiMock.test-support";
import {
	LocationProbe,
	makeMyWorkItem as makeItem,
	myWorkResponse as response,
	setDocumentHidden,
} from "../shared/myWorkFixtures.test-support";
import MyWorkPage from "./MyWorkPage";

const {
	listMyWork: mockListMyWork,
	listActiveMyWorkCandidates: mockListActiveMyWorkCandidates,
	markMyWorkDone: mockMarkMyWorkDone,
} = apiMock;

const originalLocation = window.location;
let recoveryNavigate: ((to: string) => void) | undefined;
let recoverySignOut: (() => void) | undefined;

function RecoveryNavigationBridge() {
	const navigate = useNavigate();
	recoveryNavigate = (to) => navigate(to);
	return null;
}

function RecoveryRouterBoundary() {
	const [signedIn, setSignedIn] = useState(true);
	recoverySignOut = () => setSignedIn(false);

	return (
		<>
			<RecoveryNavigationBridge />
			{signedIn ? (
				<Routes>
					<Route path="/my-work" element={<MyWorkPage />} />
					<Route path="*" element={<Navigate to="/board" replace />} />
				</Routes>
			) : (
				<Routes>
					<Route
						path="/login"
						element={<AuthPage onAuth={() => setSignedIn(true)} />}
					/>
					<Route path="*" element={<Navigate to="/" replace />} />
				</Routes>
			)}
		</>
	);
}

beforeEach(() => {
	vi.useRealTimers();
	resetMyWorkMutationsForTests();
	setDocumentHidden(false);
	mockUseWorkspace.mockReturnValue({ activeWorkspaceId: 999, logout: vi.fn() });
	resetApiMock();
	// Opening a row's status picker loads the workspace statuses.
	apiMock.listTrackerVocabularies.mockResolvedValue([]);
	recoveryNavigate = undefined;
	recoverySignOut = undefined;
});

afterEach(() => {
	cleanup();
	resetMyWorkMutationsForTests();
	Object.defineProperty(window, "location", {
		configurable: true,
		value: originalLocation,
	});
	vi.clearAllMocks();
	vi.useRealTimers();
});

describe("MyWorkPage", () => {
	it("renders authorized personal work with grouped rows, filters, and URL state", async () => {
		const activeBoard = makeItem({
			id: 1,
			key: "AT-17",
			title: "Fix Atlas sync",
			source: "board",
			workspaceId: 7,
			workspaceName: "Atlas",
			columnName: "In progress",
			dueDate: "2026-09-10",
		});
		const activeTracker = makeItem({
			id: 2,
			key: "OR-4",
			title: "Orbit deploy",
			workspaceId: 12,
			workspaceName: "Orbit",
		});
		mockListActiveMyWorkCandidates.mockResolvedValue(
			response([activeBoard, activeTracker]),
		);
		mockListMyWork.mockResolvedValue(response([activeBoard, activeTracker]));

		render(
			<MemoryRouter
				initialEntries={["/my-work?workspaceId=7&source=board&page=1"]}
			>
				<MyWorkPage />
				<LocationProbe />
			</MemoryRouter>,
		);

		const row = await screen.findByTestId("my-work-row-7-board-AT-17");
		await waitFor(() =>
			expect(screen.queryByTestId("my-work-loading")).toBeNull(),
		);
		expect(screen.getByText("AT-17")).toBeTruthy();
		expect(screen.getByText("Fix Atlas sync")).toBeTruthy();
		// Two workspaces are listed (Atlas, Orbit), so rows name theirs.
		expect(within(row).getByText("Atlas")).toBeTruthy();
		expect(within(row).queryByText("Board")).toBeNull();
		expect(within(row).queryByText("In progress")).toBeNull();
		expect(
			within(screen.getByTestId("my-work-group-started")).getByRole("heading", {
				name: "In progress",
			}),
		).toBeTruthy();
		const scopeGroup = screen.getByRole("group", { name: "My Work scope" });
		expect(screen.queryByRole("tablist")).toBeNull();
		expect(
			within(scopeGroup)
				.getByRole("button", { name: /Active/ })
				.getAttribute("aria-pressed"),
		).toBe("true");
		expect(
			within(scopeGroup)
				.getByRole("button", { name: /All/ })
				.getAttribute("aria-pressed"),
		).toBe("false");
		expect(screen.queryByText("Personal queue")).toBeNull();
		expect(screen.getByText("Assigned to you.")).toBeTruthy();
		const refresh = screen.getByRole("button", { name: "Refresh My Work" });
		expect(refresh.className).not.toContain("border-neutral-300");
		expect(refresh.className).not.toContain("shadow-sm");
		expect(refresh.className).toContain("hover:bg-selected");
		expect(refresh.className).not.toMatch(/(?:^|\s)bg-subtle(?:\s|$)/);
		const filterRow = screen.getByTestId("my-work-filter-row");
		expect(filterRow.className).toContain("sticky");
		expect(filterRow.className).toContain("top-0");
		expect(filterRow.className).toContain("z-20");
		expect(filterRow.className).toMatch(/(?:^|\s)bg-white(?:\s|$)/);
		expect(filterRow.className).not.toContain("backdrop-blur");
		expect(filterRow.className).not.toContain("border-b");
		const group = screen.getByTestId("my-work-group-started");
		expect(filterRow.parentElement).toBe(group.parentElement);
		const contentWrapper = filterRow.parentElement?.className ?? "";
		expect(contentWrapper).not.toContain("rounded-lg");
		expect(contentWrapper).not.toContain("shadow-md");
		expect(contentWrapper).not.toMatch(/(?:^|\s)border(?:\s|$)/);
		expect(filterRow.closest(".min-h-full")?.className ?? "").not.toContain(
			"bg-neutral-100",
		);
		expect(group.className).toContain("bg-cat-butter-100");
		expect(group.className).toContain("rounded-xl");
		const groupHeader = group.firstElementChild as HTMLElement;
		expect(groupHeader.className).not.toContain("border");
		expect(
			groupHeader.querySelector("svg")?.getAttribute("class") ?? "",
		).toContain("text-cat-butter-700");
		expect(groupHeader.lastElementChild?.className ?? "").toContain("bg-white");
		for (const name of [/Active/, /All/]) {
			expect(
				within(scopeGroup).getByRole("button", { name }).className,
			).toContain("rounded-full");
		}
		const searchInput = screen.getByLabelText("Search My Work");
		expect(searchInput.className).toContain("rounded-toolbar");
		expect(searchInput.className).not.toContain("rounded-full");
		expect(searchInput.className).not.toContain("rounded-md");
		expect(
			within(screen.getByTestId("my-work-group-started")).getByRole("heading", {
				name: "In progress",
			}).className,
		).not.toContain("uppercase");
		expect(mockListActiveMyWorkCandidates).toHaveBeenCalledWith(
			expect.objectContaining({ workspaceId: 7, source: "board" }),
		);
		expect(mockListActiveMyWorkCandidates).toHaveBeenCalledTimes(1);
		expect(mockListActiveMyWorkCandidates.mock.calls[0]?.[0]).not.toEqual(
			expect.objectContaining({ workspaceId: 999 }),
		);

		const summary = screen.getByRole("region", { name: "Summary" });
		const inProgressCount = () =>
			within(screen.getByRole("region", { name: "Summary" })).getByTestId(
				"my-work-summary-in-progress",
			).textContent;
		expect(summary).toBeTruthy();
		expect(inProgressCount()).toBe("2");
		fireEvent.change(searchInput, { target: { value: "Orbit" } });
		await waitFor(() =>
			expect(screen.queryByText("Fix Atlas sync")).toBeNull(),
		);
		expect(inProgressCount()).toBe("2");
		fireEvent.change(searchInput, { target: { value: "" } });

		fireEvent.click(screen.getByRole("button", { name: /All/ }));
		await waitFor(() =>
			expect(mockListMyWork).toHaveBeenCalledWith(
				expect.objectContaining({
					scope: "all",
					workspaceId: 7,
					source: "board",
				}),
			),
		);
		expect(mockListMyWork).toHaveBeenCalledTimes(1);
		expect(screen.getByTestId("location").textContent).toContain(
			"scope=all&workspaceId=7&source=board",
		);
		expect(screen.queryByRole("region", { name: "Summary" })).toBeNull();
	});

	it("reveals an Active board row once a leftover pending overlay is cleared", async () => {
		const item = makeItem({
			id: 1,
			key: "AT-17",
			title: "Fix Atlas sync",
			source: "board",
			workspaceId: 7,
		});
		mockListActiveMyWorkCandidates.mockResolvedValue(response([item]));

		await act(async () => {
			render(
				<MemoryRouter initialEntries={["/my-work?workspaceId=7&source=board"]}>
					<MyWorkPage />
				</MemoryRouter>,
			);
		});

		expect(await screen.findByTestId("my-work-row-7-board-AT-17")).toBeTruthy();

		await act(async () => {
			beginMyWorkMutation(item);
		});
		expect(screen.queryByTestId("my-work-row-7-board-AT-17")).toBeNull();

		await act(async () => {
			resetMyWorkMutationsForTests();
		});
		expect(await screen.findByTestId("my-work-row-7-board-AT-17")).toBeTruthy();
	});

	it("shows the page loading surface while the personal request is pending", async () => {
		let resolveRequest: (value: MyWorkListResponse) => void = () => {};
		const pendingRequest = new Promise<MyWorkListResponse>((resolve) => {
			resolveRequest = resolve;
		});
		mockListActiveMyWorkCandidates.mockReturnValueOnce(pendingRequest);

		render(
			<MemoryRouter initialEntries={["/my-work"]}>
				<MyWorkPage />
			</MemoryRouter>,
		);

		expect(screen.queryByTestId("my-work-loading")).toBeNull();
		expect(await screen.findByTestId("my-work-loading")).toBeTruthy();
		expect(screen.getByTestId("my-work-filter-row").parentElement).toBe(
			screen.getByTestId("my-work-loading").parentElement,
		);
		expect(
			screen.getByTestId("my-work-filter-row").parentElement?.className,
		).not.toContain("rounded-lg");
		const loadingStatus = screen.getByRole("status", {
			name: "Loading your work",
		});
		expect(loadingStatus.getAttribute("aria-live")).toBe("polite");
		expect(loadingStatus.getAttribute("aria-atomic")).toBe("true");
		expect(screen.queryByTestId(/^my-work-row-/)).toBeNull();
		expect(screen.queryByText("Pending work")).toBeNull();

		resolveRequest(
			response([makeItem({ id: 9, key: "AT-9", title: "Pending work" })]),
		);
		await waitFor(() => expect(screen.getByText("Pending work")).toBeTruthy());
	});

	it("fails the whole page and retries the complete personal request", async () => {
		const item = makeItem({ id: 8, key: "OR-8", title: "Retry this work" });
		mockListActiveMyWorkCandidates
			.mockRejectedValueOnce(new Error("timeout"))
			.mockResolvedValueOnce(response([item]));

		render(
			<MemoryRouter initialEntries={["/my-work"]}>
				<MyWorkPage />
			</MemoryRouter>,
		);

		await waitFor(() =>
			expect(screen.getByTestId("my-work-error")).toBeTruthy(),
		);
		expect(screen.queryByText("Retry this work")).toBeNull();
		fireEvent.click(screen.getByRole("button", { name: /try again/i }));
		await waitFor(() =>
			expect(screen.getByText("Retry this work")).toBeTruthy(),
		);
		expect(mockListActiveMyWorkCandidates).toHaveBeenCalledTimes(2);
	});

	it("shows an actionable Active empty state while historical work is available", async () => {
		const historical = makeItem({
			id: 22,
			key: "OR-22",
			title: "Completed handoff",
			statusCategory: "completed",
		});
		mockListActiveMyWorkCandidates.mockResolvedValueOnce(response([]));
		mockListMyWork.mockResolvedValueOnce(response([historical]));

		render(
			<MemoryRouter initialEntries={["/my-work"]}>
				<MyWorkPage />
			</MemoryRouter>,
		);

		await waitFor(() =>
			expect(screen.getByTestId("my-work-empty-active")).toBeTruthy(),
		);
		expect(screen.getByTestId("my-work-filter-row").parentElement).toBe(
			screen.getByTestId("my-work-empty-active").parentElement,
		);
		expect(
			screen.getByTestId("my-work-filter-row").parentElement?.className,
		).not.toContain("rounded-lg");
		expect(screen.getByRole("button", { name: /view all work/i })).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: /view all work/i }));
		await waitFor(() =>
			expect(screen.getByText("Completed handoff")).toBeTruthy(),
		);
		expect(mockListMyWork).toHaveBeenCalledWith(
			expect.objectContaining({ scope: "all" }),
		);
	});

	it("refreshes on visibility and keeps the newest response over stale work", async () => {
		const initial = makeItem({ id: 30, key: "AT-30", title: "Initial work" });
		const older = makeItem({ id: 31, key: "AT-31", title: "Older refresh" });
		const newest = makeItem({ id: 32, key: "AT-32", title: "Newest refresh" });
		let resolveOlder: ((value: MyWorkListResponse) => void) | undefined;
		let resolveNewest: ((value: MyWorkListResponse) => void) | undefined;
		mockListActiveMyWorkCandidates
			.mockResolvedValueOnce(response([initial]))
			.mockImplementationOnce(
				() =>
					new Promise<MyWorkListResponse>((resolve) => {
						resolveOlder = resolve;
					}),
			)
			.mockImplementationOnce(
				() =>
					new Promise<MyWorkListResponse>((resolve) => {
						resolveNewest = resolve;
					}),
			);

		render(
			<MemoryRouter initialEntries={["/my-work"]}>
				<MyWorkPage />
			</MemoryRouter>,
		);
		await waitFor(() => expect(screen.getByText("Initial work")).toBeTruthy());

		setDocumentHidden(true);
		document.dispatchEvent(new Event("visibilitychange"));
		setDocumentHidden(false);
		document.dispatchEvent(new Event("visibilitychange"));
		await waitFor(() =>
			expect(mockListActiveMyWorkCandidates).toHaveBeenCalledTimes(2),
		);

		setDocumentHidden(true);
		document.dispatchEvent(new Event("visibilitychange"));
		setDocumentHidden(false);
		document.dispatchEvent(new Event("visibilitychange"));
		await waitFor(() =>
			expect(mockListActiveMyWorkCandidates).toHaveBeenCalledTimes(3),
		);

		resolveNewest?.(response([newest]));
		await waitFor(() =>
			expect(screen.getByText("Newest refresh")).toBeTruthy(),
		);
		resolveOlder?.(response([older]));
		await waitFor(() => expect(screen.queryByText("Older refresh")).toBeNull());
		expect(screen.getByText("Newest refresh")).toBeTruthy();
	});

	it("distinguishes an expired session from an empty Active result", async () => {
		mockListActiveMyWorkCandidates.mockRejectedValueOnce(
			new ApiError("Not authenticated", 401, "session_expired"),
		);

		render(
			<MemoryRouter initialEntries={["/my-work"]}>
				<MyWorkPage />
			</MemoryRouter>,
		);

		await waitFor(() =>
			expect(screen.getByTestId("my-work-session-error")).toBeTruthy(),
		);
		expect(screen.getByText(/session has expired/i)).toBeTruthy();
		expect(screen.queryByTestId("my-work-empty-active")).toBeNull();
		expect(screen.getByRole("button", { name: /sign in again/i })).toBeTruthy();
	});

	it("clears the session and reaches the sign-in surface from the auth error route", async () => {
		const logout = vi.fn(async () => {
			recoverySignOut?.();
		});
		mockUseWorkspace.mockReturnValue({ activeWorkspaceId: 999, logout });
		mockListActiveMyWorkCandidates.mockRejectedValueOnce(
			new ApiError("Not authenticated", 401, "session_expired"),
		);
		Object.defineProperty(window, "location", {
			configurable: true,
			value: {
				assign: (to: string) => recoveryNavigate?.(to),
			},
		});

		render(
			<MemoryRouter initialEntries={["/my-work"]}>
				<RecoveryRouterBoundary />
				<LocationProbe />
			</MemoryRouter>,
		);

		await waitFor(() =>
			expect(screen.getByTestId("my-work-session-error")).toBeTruthy(),
		);
		const recoveryAction = within(
			screen.getByTestId("my-work-session-error"),
		).getByText("Sign in again", { selector: "a,button" });
		fireEvent.click(recoveryAction);

		await waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
		await waitFor(() =>
			expect(
				screen.getByRole("heading", { name: "Welcome back" }),
			).toBeTruthy(),
		);
		expect(screen.getByTestId("location").textContent).toBe("/login");
	});

	it("refreshes the personal request without changing URL view state", async () => {
		const first = makeItem({ id: 40, key: "AT-40", title: "Before refresh" });
		const second = makeItem({ id: 41, key: "AT-41", title: "After refresh" });
		mockListActiveMyWorkCandidates
			.mockResolvedValueOnce(response([first]))
			.mockResolvedValueOnce(response([second]));

		render(
			<MemoryRouter
				initialEntries={[
					"/my-work?scope=active&workspaceId=7&q=refresh&page=2",
				]}
			>
				<MyWorkPage />
				<LocationProbe />
			</MemoryRouter>,
		);
		await waitFor(() =>
			expect(screen.getByText("Before refresh")).toBeTruthy(),
		);
		const locationBefore = screen.getByTestId("location").textContent;

		fireEvent.click(screen.getByRole("button", { name: /refresh my work/i }));
		await waitFor(() => expect(screen.getByText("After refresh")).toBeTruthy());
		expect(mockListActiveMyWorkCandidates).toHaveBeenCalledTimes(2);
		expect(screen.getByTestId("location").textContent).toBe(locationBefore);
	});

	it.each([
		{
			label: "a version conflict",
			key: "AT-90",
			error: { status: 409, code: "version_conflict", message: "stale" },
		},
		{
			label: "a transient failure",
			key: "AT-91",
			error: { status: 503, message: "Service unavailable" },
		},
		{
			label: "a revoked assignment",
			key: "AT-92",
			error: { status: 404, code: "not_found", message: "Not found" },
		},
	])("refreshes the Active list after Mark done $label and removes stale work", async ({
		key,
		error,
	}) => {
		const item = makeItem({
			id: Number(key.slice(3)),
			key,
			title: `Stale ${key}`,
		});
		mockListActiveMyWorkCandidates
			.mockResolvedValueOnce(response([item]))
			.mockResolvedValueOnce(response([]));
		mockMarkMyWorkDone.mockRejectedValueOnce(error);

		render(
			<MemoryRouter initialEntries={["/my-work"]}>
				<MyWorkPage />
			</MemoryRouter>,
		);

		await waitFor(() => expect(screen.getByText(item.title)).toBeTruthy());
		fireEvent.click(screen.getByTestId("my-work-done-action-7-tracker-" + key));
		fireEvent.click(screen.getByRole("menuitemradio", { name: "Done" }));

		await waitFor(() =>
			expect(mockListActiveMyWorkCandidates).toHaveBeenCalledTimes(2),
		);
		await waitFor(() =>
			expect(screen.getByTestId("my-work-empty-active")).toBeTruthy(),
		);
		expect(screen.queryByText(item.title)).toBeNull();
		expect(screen.queryByTestId(`my-work-row-7-tracker-${key}`)).toBeNull();
		expect(
			screen.queryByTestId("my-work-done-action-7-tracker-" + key),
		).toBeNull();
	});

	it("keeps the row busy after In Progress until the refreshed list arrives", async () => {
		const item = makeItem({
			id: 4,
			key: "OR-4",
			title: "Write release notes",
			statusCategory: "backlog",
		});
		let finishRefresh: (value: MyWorkListResponse) => void = () => {};
		mockListActiveMyWorkCandidates
			.mockResolvedValueOnce(response([item]))
			.mockReturnValueOnce(
				new Promise<MyWorkListResponse>((resolve) => {
					finishRefresh = resolve;
				}),
			);
		apiMock.listTrackerVocabularies.mockResolvedValue([
			{
				id: 12,
				kind: "status",
				name: "In Progress",
				position: 2,
				colour: "#ccc",
				category: "started",
				slot: "in_progress",
			},
		]);
		apiMock.updateWorkItem.mockResolvedValue({ ...item, version: 2 });

		render(
			<MemoryRouter initialEntries={["/my-work"]}>
				<MyWorkPage />
			</MemoryRouter>,
		);
		const statusTrigger = await screen.findByTestId(
			"my-work-done-action-7-tracker-OR-4",
		);
		fireEvent.click(statusTrigger);
		const inProgress = screen.getByRole("menuitemradio", {
			name: "In Progress",
		});
		await waitFor(() =>
			expect(inProgress.getAttribute("aria-disabled")).toBeNull(),
		);
		fireEvent.click(inProgress);

		await waitFor(() =>
			expect(mockListActiveMyWorkCandidates).toHaveBeenCalledTimes(2),
		);
		expect(
			screen
				.getByTestId("my-work-done-action-7-tracker-OR-4")
				.getAttribute("aria-busy"),
		).toBe("true");
		await act(async () => {
			finishRefresh(
				response([{ ...item, version: 2, statusCategory: "started" }]),
			);
		});
		await waitFor(() =>
			expect(
				screen
					.getByTestId("my-work-done-action-7-tracker-OR-4")
					.getAttribute("aria-busy"),
			).toBeNull(),
		);
	});

	it("integrates helper-defined status and due ordering across a large Active set", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date("2026-09-11T12:00:00.000Z"));
		const overdue = makeItem({
			id: 50,
			key: "AT-50",
			title: "Overdue first",
			source: "board",
			dueDate: "2026-09-10",
		});
		const dueSoon = makeItem({
			id: 51,
			key: "AT-51",
			title: "Due soon",
			source: "board",
			dueDate: "2026-09-12",
		});
		const noDue = makeItem({
			id: 52,
			key: "OR-52",
			title: "No due date",
			updatedAt: "2026-09-11T13:00:00.000Z",
		});
		const remaining = Array.from({ length: 70 }, (_, index) =>
			makeItem({ id: 100 + index, key: `CA-${100 + index}` }),
		);
		mockListActiveMyWorkCandidates.mockResolvedValueOnce(
			response([noDue, ...remaining, dueSoon, overdue]),
		);

		await act(async () => {
			render(
				<MemoryRouter initialEntries={["/my-work"]}>
					<MyWorkPage />
				</MemoryRouter>,
			);
		});
		const rows = await waitFor(() => {
			expect(screen.getByText("Overdue first")).toBeTruthy();
			const visibleRows = screen.getAllByTestId(/^my-work-row-/);
			expect(visibleRows).toHaveLength(50);
			return visibleRows;
		});
		expect(rows[0]?.getAttribute("data-work-item-key")).toBe("AT-50");
		expect(rows[1]?.getAttribute("data-work-item-key")).toBe("AT-51");
	});

	it("renders Active work as 50 items then 23 without gaps or duplicates", async () => {
		const items = Array.from({ length: 73 }, (_, index) =>
			makeItem({
				id: 200 + index,
				key: `AT-${200 + index}`,
				title: `Active ${index + 1}`,
			}),
		);
		mockListActiveMyWorkCandidates.mockResolvedValueOnce(response(items));

		await act(async () => {
			render(
				<MemoryRouter initialEntries={["/my-work"]}>
					<MyWorkPage />
					<LocationProbe />
				</MemoryRouter>,
			);
		});
		await waitFor(() => {
			expect(screen.getByText("Active 1")).toBeTruthy();
			const visibleRows = screen.getAllByTestId(/^my-work-row-/);
			expect(visibleRows).toHaveLength(50);
			return visibleRows;
		});
		expect(screen.queryByText("Active 51")).toBeNull();

		await act(async () => {
			fireEvent.click(screen.getByRole("button", { name: /next/i }));
		});
		const pageTwoRows = await waitFor(() => {
			expect(screen.getByText("Active 51")).toBeTruthy();
			const visibleRows = screen.getAllByTestId(/^my-work-row-/);
			expect(visibleRows).toHaveLength(23);
			return visibleRows;
		});
		const pageTwoKeys = pageTwoRows.map((row) =>
			row.getAttribute("data-work-item-key"),
		);
		expect(pageTwoKeys).toEqual(items.slice(50).map((item) => item.key));
		expect(screen.getByTestId("location").textContent).toContain("page=2");
	});

	it("keeps Active search local and applies workspace filters to the personal request", async () => {
		const atlas = makeItem({
			id: 60,
			key: "AT-60",
			title: "Atlas cleanup",
			workspaceId: 7,
			workspaceName: "Atlas",
		});
		const orbit = makeItem({
			id: 61,
			key: "OR-61",
			title: "Orbit deploy",
			workspaceId: 12,
			workspaceName: "Orbit",
		});
		mockListActiveMyWorkCandidates
			.mockResolvedValueOnce(response([atlas, orbit]))
			.mockResolvedValueOnce(response([orbit]));

		render(
			<MemoryRouter initialEntries={["/my-work"]}>
				<MyWorkPage />
				<LocationProbe />
			</MemoryRouter>,
		);
		await waitFor(() => expect(screen.getByText("Atlas cleanup")).toBeTruthy());

		fireEvent.change(screen.getByLabelText("Filter by workspace"), {
			target: { value: "12" },
		});
		await waitFor(() => expect(screen.getByText("Orbit deploy")).toBeTruthy());
		expect(mockListActiveMyWorkCandidates).toHaveBeenLastCalledWith(
			expect.objectContaining({ workspaceId: 12 }),
		);
		expect(mockListActiveMyWorkCandidates.mock.calls.at(-1)?.[0]).not.toEqual(
			expect.objectContaining({ q: expect.any(String) }),
		);

		fireEvent.change(screen.getByLabelText("Search My Work"), {
			target: { value: "orbit" },
		});
		await waitFor(() =>
			expect(screen.getByTestId("location").textContent).toContain("q=orbit"),
		);
		expect(mockListActiveMyWorkCandidates).toHaveBeenCalledTimes(2);
		expect(mockListActiveMyWorkCandidates).toHaveBeenLastCalledWith(
			expect.objectContaining({ workspaceId: 12 }),
		);
		expect(
			mockListActiveMyWorkCandidates.mock.calls.at(-1)?.[0],
		).not.toHaveProperty("q");
	});

	it("keeps All search server-paginated instead of using the Active candidate drain", async () => {
		const historical = makeItem({
			id: 70,
			key: "OR-70",
			title: "Historical retry",
			statusCategory: "completed",
		});
		mockListMyWork.mockResolvedValueOnce(response([historical]));

		render(
			<MemoryRouter initialEntries={["/my-work?scope=all&q=retry"]}>
				<MyWorkPage />
			</MemoryRouter>,
		);
		await waitFor(() =>
			expect(screen.getByText("Historical retry")).toBeTruthy(),
		);
		expect(mockListActiveMyWorkCandidates).not.toHaveBeenCalled();
		expect(mockListMyWork).toHaveBeenCalledWith(
			expect.objectContaining({ scope: "all", q: "retry", limit: 50 }),
		);
	});

	it("loads All pages through server cursors while rendering 50-item pages", async () => {
		const firstPage = makeItem({
			id: 80,
			key: "AT-80",
			title: "First history page",
			statusCategory: "completed",
		});
		const secondPage = makeItem({
			id: 81,
			key: "AT-81",
			title: "Second history page",
			statusCategory: "canceled",
		});
		mockListMyWork
			.mockResolvedValueOnce({ items: [firstPage], nextCursor: "history-1" })
			.mockResolvedValueOnce({ items: [secondPage], nextCursor: null });

		render(
			<MemoryRouter initialEntries={["/my-work?scope=all"]}>
				<MyWorkPage />
			</MemoryRouter>,
		);
		await waitFor(() =>
			expect(screen.getByText("First history page")).toBeTruthy(),
		);
		fireEvent.click(screen.getByRole("button", { name: /next page/i }));
		await waitFor(() =>
			expect(screen.getByText("Second history page")).toBeTruthy(),
		);
		expect(mockListMyWork).toHaveBeenLastCalledWith(
			expect.objectContaining({ scope: "all", cursor: "history-1", limit: 50 }),
		);
	});
});

describe("MyWorkPage scope switch", () => {
	function held() {
		let resolve: (value: MyWorkListResponse) => void = () => {};
		const promise = new Promise<MyWorkListResponse>((r) => {
			resolve = r;
		});
		return { promise, resolve };
	}

	function renderPage() {
		render(
			<MemoryRouter initialEntries={["/my-work"]}>
				<MyWorkPage />
			</MemoryRouter>,
		);
	}

	const collapse = () => screen.getByTestId("my-work-summary-collapse");
	const refreshButton = () =>
		screen.getByRole("button", { name: "Refresh My Work" });
	const activeTab = () => screen.getByRole("button", { name: /Active/ });

	it("holds the Active list and summary, inert, while a slow All load starts", async () => {
		const active = makeItem({ id: 1, key: "AT-1", title: "Active one" });
		const done = makeItem({
			id: 2,
			key: "AT-2",
			title: "Finished one",
			statusCategory: "completed",
		});
		mockListActiveMyWorkCandidates.mockResolvedValue(response([active]));
		const allRequest = held();
		mockListMyWork.mockReturnValueOnce(allRequest.promise);
		renderPage();

		const row = await screen.findByTestId("my-work-row-7-tracker-AT-1");
		await waitFor(() => expect(refreshButton().textContent).toBe("Refresh"));
		expect(collapse().getAttribute("data-open")).toBe("true");
		fireEvent.click(screen.getByRole("button", { name: /All/ }));

		// Under the 200ms delay nothing signals loading: no label flip, no
		// collapse, no dim, and the Active count stays.
		expect(collapse().getAttribute("data-open")).toBe("true");
		expect(collapse().hasAttribute("inert")).toBe(true);
		expect(screen.queryByRole("region", { name: "Summary" })).toBeNull();
		expect(refreshButton().textContent).toBe("Refresh");
		expect((refreshButton() as HTMLButtonElement).disabled).toBe(false);
		expect(activeTab().textContent).toContain("1");
		const staleGroup = screen.getByTestId("my-work-group-started");
		expect(staleGroup.getAttribute("aria-hidden")).toBe("true");
		expect(staleGroup.hasAttribute("inert")).toBe(true);
		expect(staleGroup.className).not.toContain("opacity-50");
		expect(screen.getByTestId("my-work-row-7-tracker-AT-1")).toBe(row);

		// Past the delay the loading surfaces take over, once.
		expect(await screen.findByText("Refreshing…")).toBeTruthy();
		expect(collapse().getAttribute("data-open")).toBe("false");
		expect(await screen.findByTestId("my-work-loading")).toBeTruthy();

		await act(async () => {
			allRequest.resolve(response([active, done]));
		});
		await screen.findByText("Finished one");
		const freshGroup = screen.getByTestId("my-work-group-started");
		expect(freshGroup.hasAttribute("inert")).toBe(false);
		expect(freshGroup.getAttribute("aria-hidden")).toBeNull();
		expect(collapse().getAttribute("data-open")).toBe("false");
	});

	it("closes the summary when fast All data lands, without a loading flash", async () => {
		const active = makeItem({ id: 1, key: "AT-1", title: "Active one" });
		mockListActiveMyWorkCandidates.mockResolvedValue(response([active]));
		const allRequest = held();
		mockListMyWork.mockReturnValueOnce(allRequest.promise);
		renderPage();
		const row = await screen.findByTestId("my-work-row-7-tracker-AT-1");
		await waitFor(() => expect(refreshButton().textContent).toBe("Refresh"));

		const opens: string[] = [];
		const observer = new MutationObserver(() => {
			opens.push(collapse().getAttribute("data-open") ?? "");
		});
		observer.observe(collapse(), { attributeFilter: ["data-open"] });
		fireEvent.click(screen.getByRole("button", { name: /All/ }));
		expect(collapse().getAttribute("data-open")).toBe("true");
		await act(async () => {
			allRequest.resolve(response([active]));
		});
		await waitFor(() =>
			expect(collapse().getAttribute("data-open")).toBe("false"),
		);
		observer.disconnect();
		// data-open changes exactly once (true → false); it never flickers.
		expect(opens).toEqual(["false"]);
		expect(screen.queryByText("Refreshing…")).toBeNull();
		expect(screen.getByTestId("my-work-row-7-tracker-AT-1")).toBe(row);
	});

	it("keeps an empty Active state inert while All loads", async () => {
		mockListActiveMyWorkCandidates.mockResolvedValue(response([]));
		const allRequest = held();
		mockListMyWork.mockReturnValueOnce(allRequest.promise);
		renderPage();

		await screen.findByTestId("my-work-empty-active");
		fireEvent.click(screen.getByRole("button", { name: /All/ }));
		const empty = screen.getByTestId("my-work-empty-active");
		expect(empty.hasAttribute("inert")).toBe(true);
		expect(empty.className).not.toContain("opacity-50");
		await act(async () => {
			allRequest.resolve(response([]));
		});
		await waitFor(() =>
			expect(
				document.querySelector("[inert][data-testid^='my-work-empty']"),
			).toBeNull(),
		);
	});

	it("drops the stale list and closes the summary when the All request fails", async () => {
		mockListActiveMyWorkCandidates.mockResolvedValue(
			response([makeItem({ id: 1, key: "AT-1" })]),
		);
		mockListMyWork.mockRejectedValueOnce(new Error("Network down"));
		renderPage();
		await screen.findByTestId("my-work-row-7-tracker-AT-1");
		fireEvent.click(screen.getByRole("button", { name: /All/ }));
		await screen.findByText("Network down");
		expect(screen.queryByTestId("my-work-row-7-tracker-AT-1")).toBeNull();
		expect(collapse().getAttribute("data-open")).toBe("false");
	});

	it("keeps the newest response when Refresh is clicked mid-load", async () => {
		const first = makeItem({ id: 1, key: "AT-1", title: "First answer" });
		const second = makeItem({ id: 2, key: "AT-2", title: "Second answer" });
		const older = held();
		mockListActiveMyWorkCandidates
			.mockReturnValueOnce(older.promise)
			.mockResolvedValueOnce(response([second]));
		renderPage();
		fireEvent.click(refreshButton());
		await screen.findByText("Second answer");
		await act(async () => {
			older.resolve(response([first]));
		});
		expect(screen.getByText("Second answer")).toBeTruthy();
		expect(screen.queryByText("First answer")).toBeNull();
	});

	it("opens the summary once Active items arrive", async () => {
		const activeRequest = held();
		mockListActiveMyWorkCandidates.mockReturnValueOnce(activeRequest.promise);
		renderPage();
		expect(collapse().getAttribute("data-open")).toBe("false");
		await act(async () => {
			activeRequest.resolve(response([makeItem({ id: 1, key: "AT-1" })]));
		});
		await waitFor(() =>
			expect(collapse().getAttribute("data-open")).toBe("true"),
		);
	});
});
