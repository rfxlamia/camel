import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api";
import SettingsPage from "../pages/SettingsPage";

const { mockUseWorkspace, mockUsePresence, mockUseToastState, mockUseBoard } =
	vi.hoisted(() => ({
		mockUseWorkspace: vi.fn(),
		mockUsePresence: vi.fn(),
		mockUseToastState: vi.fn(),
		mockUseBoard: vi.fn(),
	}));

vi.mock("../features/board", async (importOriginal) => {
	const actual = await importOriginal<typeof import("../features/board")>();
	return { ...actual, useBoard: () => mockUseBoard() };
});

vi.mock("../shared/AutoErrorListener", () => ({
	AutoErrorListener: () => null,
}));
vi.mock("../shared/FloatingChatButton", () => ({
	FloatingChatButton: () => (
		<button type="button" data-testid="floating-chat-button">
			Report issue
		</button>
	),
}));
vi.mock("../shared/Toast", () => ({
	default: () => null,
}));
vi.mock("../shared/WorkspaceContext", () => ({
	useWorkspace: () => mockUseWorkspace(),
}));
vi.mock("../shared/PresenceContext", () => ({
	usePresence: () => mockUsePresence(),
}));
vi.mock("../shared/ToastContext", () => ({
	useToastState: () => mockUseToastState(),
	useShowToast: () => vi.fn(),
}));
vi.mock("../features/notifications", async (importOriginal) => {
	const actual =
		await importOriginal<typeof import("../features/notifications")>();
	return {
		...actual,
		NotificationsProvider: ({ children }: { children: ReactNode }) => (
			<>{children}</>
		),
		useNotificationsContext: () => mockNotifications(),
	};
});
const { mockNotifications, mockFocusSession } = vi.hoisted(() => ({
	mockNotifications: vi.fn(),
	mockFocusSession: vi.fn(),
}));
vi.mock("../features/focus", async (importOriginal) => {
	const actual = await importOriginal<typeof import("../features/focus")>();
	return { ...actual, useFocusSession: () => mockFocusSession() };
});
vi.mock("./sidebar", () => ({
	default: () => <div data-testid="sidebar" />,
	MobileNav: () => null,
	NAV_ITEMS: [
		{
			to: "/my-work",
			label: "My Work",
			icon: () => null,
		},
	],
	WorkspaceOverlays: () => null,
}));
vi.mock("./sidebar/useSidebarMode", () => ({
	useSidebarMode: () => ["kanban", vi.fn()],
}));

import AppLayout from "./AppLayout";

function renderLayout(initialEntry: string) {
	return render(
		<MemoryRouter initialEntries={[initialEntry]}>
			<Routes>
				<Route element={<AppLayout />}>
					<Route path="/inbox" element={<h1>Inbox destination</h1>} />
					<Route path="/focus" element={<h1>Focus destination</h1>} />
					<Route path="/settings" element={<SettingsPage />} />
					<Route path="*" element={<div data-testid="outlet" />} />
				</Route>
			</Routes>
		</MemoryRouter>,
	);
}

describe("AppLayout My Work detail overlay", () => {
	afterEach(() => {
		cleanup();
		vi.restoreAllMocks();
	});

	beforeEach(() => {
		mockNotifications.mockReturnValue({ unreadCount: 0, loading: false });
		mockFocusSession.mockReturnValue({ session: null, loading: false });
		mockUseBoard.mockReturnValue({ columns: null });
		mockUseToastState.mockReturnValue(null);
		mockUsePresence.mockReturnValue({ presence: [] });
		mockUseWorkspace.mockReturnValue({
			user: null,
			settings: { boardName: "Camel", logoPath: null },
		});
	});

	it("keeps My Work scrolling inside the main viewport", () => {
		const { container } = renderLayout("/my-work");
		const shell = container.querySelector(".flex.h-dvh");
		const contentColumn = shell?.querySelector(".min-h-0.flex-1.flex-col");
		const main = container.querySelector("main");

		expect(shell?.classList.contains("overflow-hidden")).toBe(true);
		expect(contentColumn?.classList.contains("overflow-hidden")).toBe(true);
		expect(main?.classList.contains("overflow-auto")).toBe(true);
		expect(main?.classList.contains("overscroll-y-contain")).toBe(true);
		expect(main?.classList.contains("overscroll-contain")).toBe(false);
	});

	it("puts pages on a white panel framed by the canvas", () => {
		const { container } = renderLayout("/tracker");
		const shell = container.querySelector(".flex.h-dvh");
		const panel = container.querySelector("main")?.parentElement;

		expect(shell?.className).toContain("bg-canvas");
		expect(panel?.className).toContain("bg-white");
		expect(panel?.className).toContain("md:rounded-xl");
		expect(panel?.className).toContain("md:shadow-md");
		expect(panel?.className).toContain("md:my-3");
		expect(panel?.className).toContain("md:mr-3");
		expect(panel?.querySelector("header")?.className).not.toMatch(
			/\bbg-white\b/,
		);
	});

	it.each([
		"/board",
		"/board/",
		"/board/card/42",
	])("shows the workspace and Board heading on %s", (pathname) => {
		mockUseWorkspace.mockReturnValue({
			user: null,
			activeWorkspace: { name: "Design Workspace" },
			settings: { boardName: "Camel", logoPath: null },
		});
		renderLayout(pathname);

		expect(
			screen.getByRole("heading", { name: "Board", level: 1 }),
		).toBeTruthy();
		expect(screen.getByText("Design Workspace")).toBeTruthy();
		expect(screen.getByRole("button", { name: "Open menu" })).toBeTruthy();
	});

	it("keeps the Board title when no workspace is active", () => {
		renderLayout("/board");
		expect(
			screen.getByRole("heading", { name: "Board", level: 1 }),
		).toBeTruthy();
	});

	it("shows completed card progress and the in-progress count in the Board header", () => {
		mockUseBoard.mockReturnValue({
			columns: [
				{
					cards: [
						{ startedAt: null, doneAt: null },
						{ startedAt: "2026-12-06T00:00:00Z", doneAt: null },
						{
							startedAt: "2026-12-05T00:00:00Z",
							doneAt: "2026-12-06T00:00:00Z",
						},
					],
				},
			],
		});
		renderLayout("/board");
		const stats = within(screen.getByRole("banner")).getByRole("group", {
			name: "Board statistics",
		});
		expect(
			within(stats).getByRole("img", { name: "33% complete" }),
		).toBeTruthy();
		expect(within(stats).getByText("1 / 3")).toBeTruthy();
		expect(within(stats).getByText(/1 in progress/)).toBeTruthy();
		expect(stats.nextElementSibling).toBe(
			screen.getByRole("link", { name: "Inbox" }),
		);
	});

	it("shows zero progress when the Board has a column but no cards", () => {
		mockUseBoard.mockReturnValue({ columns: [{ cards: [] }] });
		renderLayout("/board");
		const stats = within(screen.getByRole("banner")).getByRole("group", {
			name: "Board statistics",
		});
		expect(
			within(stats).getByRole("img", { name: "0% complete" }),
		).toBeTruthy();
		expect(within(stats).getByText("0 / 0")).toBeTruthy();
	});

	it.each([
		null,
		[],
	])("omits the statistics when the Board data is %j", (columns) => {
		mockUseBoard.mockReturnValue({ columns });
		renderLayout("/board");
		expect(
			screen.queryByRole("group", { name: "Board statistics" }),
		).toBeNull();
	});

	it("does not show Board identity on a similarly named route", () => {
		renderLayout("/boardwalk");
		expect(screen.queryByRole("heading", { name: "Board" })).toBeNull();
	});

	it("links to Inbox with an accessible count and the compact badge", () => {
		mockNotifications.mockReturnValue({ unreadCount: 12, loading: false });
		renderLayout("/board");
		const inbox = within(screen.getByRole("banner")).getByRole("link", {
			name: "Inbox, 12 unread notifications",
		});
		expect(inbox.textContent).toBe("9+");
		fireEvent.click(inbox);
		expect(
			screen.getByRole("heading", { name: "Inbox destination" }),
		).toBeTruthy();
		expect(screen.queryByRole("link", { name: /inbox/i })).toBeNull();
	});

	it.each([
		{ unreadCount: 0, loading: false },
		{ unreadCount: 12, loading: true },
	])("keeps Inbox reachable without a count for %j", (notifications) => {
		mockNotifications.mockReturnValue(notifications);
		renderLayout("/board");
		expect(screen.getByRole("link", { name: "Inbox" }).textContent).toBe("");
	});

	it.each([
		1, 6,
	])("shows %i online avatars in the Board header without the focus indicator", (count) => {
		mockUseWorkspace.mockReturnValue({
			user: { id: 1 },
			settings: { boardName: "Camel", logoPath: null },
		});
		mockUsePresence.mockReturnValue({
			presence: Array.from({ length: count }, (_, i) => ({
				id: i + 1,
				displayName: `Teammate ${i + 1}`,
			})),
		});
		mockFocusSession.mockReturnValue({ session: { id: 1 }, loading: false });
		renderLayout("/board");
		const header = within(screen.getByRole("banner"));
		expect(header.getByTitle("Teammate 1 (you)")).toBeTruthy();
		expect(header.getAllByTitle(/^Teammate /)).toHaveLength(count);
		expect(
			header.getByText(count === 1 ? "Just you" : "6 online"),
		).toBeTruthy();
		expect(header.queryByRole("button", { name: "Focus active" })).toBeNull();
	});

	it("keeps the focus indicator usable outside Board", () => {
		mockFocusSession.mockReturnValue({ session: { id: 1 }, loading: false });
		renderLayout("/my-work");
		fireEvent.click(screen.getByRole("button", { name: "Focus active" }));
		expect(
			screen.getByRole("heading", { name: "Focus destination" }),
		).toBeTruthy();
	});

	it.each([
		"owner",
		"admin",
		"member",
		null,
	])("exposes the Board invitation link for authorized workspace roles (%s)", (role) => {
		mockUseWorkspace.mockReturnValue({
			user: null,
			activeWorkspace: role ? { id: 7, role, name: "Team" } : null,
			activeWorkspaceId: role ? 7 : null,
			settings: { boardName: "Camel", logoPath: null },
		});
		renderLayout("/board");
		const link = screen.queryByRole("link", { name: "Invite" });
		expect(link?.getAttribute("href") ?? null).toBe(
			role === "owner" || role === "admin" ? "/settings#invite-member" : null,
		);
	});

	it("opens the existing invitation form, focuses Username and invites in the active workspace", async () => {
		const reloadWorkspaces = vi.fn().mockResolvedValue([]);
		mockUseWorkspace.mockReturnValue({
			user: null,
			activeWorkspace: { id: 7, role: "owner", name: "Team" },
			activeWorkspaceId: 7,
			reloadWorkspaces,
			settings: { boardName: "Camel", logoPath: null },
		});
		const addMember = vi.spyOn(api, "addWorkspaceMember").mockResolvedValue({
			id: 3,
			workspaceId: 7,
			username: "iris",
			role: "member",
			pending: true,
		});
		renderLayout("/board");
		fireEvent.click(screen.getByRole("link", { name: "Invite" }));
		const username = screen.getByRole("textbox", { name: "Username" });
		expect(document.activeElement).toBe(username);
		fireEvent.change(username, { target: { value: " iris " } });
		fireEvent.keyDown(username, { key: "Enter" });
		await waitFor(() => expect(reloadWorkspaces).toHaveBeenCalledTimes(1));
		expect(addMember).toHaveBeenCalledWith(7, {
			username: "iris",
			role: "member",
		});
	});

	it("leaves focus alone on a regular visit to Settings", () => {
		mockUseWorkspace.mockReturnValue({
			user: null,
			activeWorkspace: { id: 7, role: "owner", name: "Team" },
			activeWorkspaceId: 7,
			settings: { boardName: "Camel", logoPath: null },
		});
		renderLayout("/settings");
		const username = screen.getByRole("textbox", { name: "Username" });
		expect(document.activeElement).not.toBe(username);
	});

	it("keeps focus mode free of the panel frame", () => {
		const { container } = renderLayout("/focus");
		const focusShell = container.querySelector(".h-dvh.overflow-auto");

		expect(focusShell?.className).not.toContain("bg-canvas");
		expect(focusShell?.className).not.toContain("rounded-xl");
	});

	it("keeps focus mode scrollable within its own viewport", () => {
		const { container } = renderLayout("/focus");
		const focusShell = container.querySelector(".h-dvh.overflow-auto");

		expect(focusShell).toBeTruthy();
		expect(focusShell?.classList.contains("overflow-hidden")).toBe(false);
	});

	it("keeps the global issue FAB on My Work without an open detail", () => {
		renderLayout("/my-work");

		expect(screen.getByTestId("floating-chat-button")).toBeTruthy();
	});

	it("hides the global issue FAB while a My Work detail is open", () => {
		renderLayout(
			"/my-work?detailWorkspaceId=7&detailSource=board&detailKey=AT-17",
		);

		expect(screen.queryByTestId("floating-chat-button")).toBeNull();
	});

	it("keeps the global issue FAB on other routes with unrelated detail params", () => {
		renderLayout(
			"/board?detailWorkspaceId=7&detailSource=board&detailKey=AT-17",
		);

		expect(screen.getByTestId("floating-chat-button")).toBeTruthy();
	});
});
