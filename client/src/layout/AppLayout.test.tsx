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
// Mocked at the context module, not the barrel: the bell inside the feature
// imports the hook from here, and the barrel re-exports the same double.
vi.mock("../features/notifications/NotificationsContext", () => ({
	NotificationsProvider: ({ children }: { children: ReactNode }) => (
		<>{children}</>
	),
	useNotificationsContext: () => mockNotifications(),
}));
const { mockNotifications, mockFocusSession } = vi.hoisted(() => ({
	mockNotifications: vi.fn(),
	mockFocusSession: vi.fn(),
}));
vi.mock("../features/focus", async (importOriginal) => {
	const actual = await importOriginal<typeof import("../features/focus")>();
	return { ...actual, useFocusSession: () => mockFocusSession() };
});
vi.mock("../features/starred", async (importOriginal) => {
	const actual = await importOriginal<typeof import("../features/starred")>();
	return {
		...actual,
		StarButton: ({
			kind,
			targetId,
			label,
		}: {
			kind: string;
			targetId: number;
			label?: string;
		}) => (
			<button
				type="button"
				aria-label={`Star ${label ?? kind}`}
				data-kind={kind}
				data-target-id={targetId}
			/>
		),
	};
});
vi.mock("./sidebar", () => ({
	default: () => <div data-testid="sidebar" />,
	MobileNav: () => null,
	NAV_ITEMS: [
		{
			to: "/my-work",
			label: "My Work",
			icon: () => null,
			tint: "bg-cat-lavender-200 text-cat-lavender-700",
		},
		{
			to: "/board",
			label: "Board",
			icon: () => null,
			tint: "bg-cat-peach-200 text-cat-peach-700",
		},
		{
			to: "/tracker",
			label: "Tracker",
			icon: () => null,
			tint: "bg-cat-mint-200 text-cat-mint-700",
		},
		{
			to: "/inbox",
			label: "Inbox",
			icon: () => null,
			tint: "bg-cat-sky-200 text-cat-sky-700",
		},
		{
			to: "/dashboard",
			label: "Dashboard",
			icon: () => null,
			tint: "bg-cat-butter-200 text-cat-butter-700",
		},
		{ to: "/settings", label: "Settings", icon: () => null },
	],
	WorkspaceOverlays: () => null,
}));
vi.mock("./sidebar/useSidebarMode", () => ({
	useSidebarMode: () => ["kanban", vi.fn()],
}));

import AppLayout from "./AppLayout";
import { PageHeaderPortal } from "./pageHeaderSlot";

function renderLayout(initialEntry: string) {
	return render(
		<MemoryRouter initialEntries={[initialEntry]}>
			<Routes>
				<Route element={<AppLayout />}>
					<Route path="/inbox" element={<h1>Inbox destination</h1>} />
					<Route path="/focus" element={<h1>Focus destination</h1>} />
					<Route path="/settings" element={<SettingsPage />} />
					<Route
						path="/tracker/p1"
						element={
							<PageHeaderPortal
								crumbs={[{ label: "Tracker", to: "/tracker" }]}
								title="Project A1"
								meta={<span>On track</span>}
							/>
						}
					/>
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
		mockNotifications.mockReturnValue({
			notifications: [],
			unreadCount: 0,
			loading: false,
		});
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
			screen.getByRole("button", { name: "Notifikasi" }),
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

	it("keeps the bell on the current page and shows the compact badge", () => {
		mockNotifications.mockReturnValue({
			notifications: [],
			unreadCount: 12,
			loading: false,
		});
		renderLayout("/board");
		const bell = within(screen.getByRole("banner")).getByRole("button", {
			name: "Notifikasi, 12 belum dibaca",
		});
		expect(bell.textContent).toBe("9+");
		expect(bell.getAttribute("aria-current")).toBeNull();
		fireEvent.click(bell);
		expect(screen.getByRole("dialog", { name: "Notifikasi" })).toBeTruthy();
		expect(
			screen.queryByRole("heading", { name: "Inbox destination" }),
		).toBeNull();
	});

	it.each([
		{ unreadCount: 0, loading: false },
		{ unreadCount: 12, loading: true },
	])("keeps the bell reachable without a count for %j", (state) => {
		mockNotifications.mockReturnValue({ notifications: [], ...state });
		renderLayout("/board");
		expect(screen.getByRole("button", { name: "Notifikasi" }).textContent).toBe(
			"",
		);
	});

	it.each([1, 6])("shows %i online avatars in the Board header", (count) => {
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
	});

	it("shows the focus indicator beside Inbox on Board", () => {
		mockFocusSession.mockReturnValue({ session: { id: 1 }, loading: false });
		renderLayout("/board");
		const header = within(screen.getByRole("banner"));
		const focus = header.getByRole("button", { name: "Focus active" });
		expect(focus.nextElementSibling).toBe(
			header.getByRole("button", { name: "Notifikasi" }),
		);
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

describe("AppLayout shared page header", () => {
	afterEach(() => {
		cleanup();
		vi.restoreAllMocks();
	});

	beforeEach(() => {
		vi.spyOn(api, "getGithubConnection").mockResolvedValue({
			connection: null,
		});
		mockNotifications.mockReturnValue({
			notifications: [],
			unreadCount: 0,
			loading: false,
		});
		mockFocusSession.mockReturnValue({ session: null, loading: false });
		mockUseBoard.mockReturnValue({ columns: null });
		mockUseToastState.mockReturnValue(null);
		mockUsePresence.mockReturnValue({ presence: [] });
		mockUseWorkspace.mockReturnValue({
			user: null,
			activeWorkspace: { id: 7, role: "owner", name: "Design Workspace" },
			activeWorkspaceId: 7,
			settings: { boardName: "Camel", logoPath: null },
		});
	});

	it.each([
		["/my-work", "My Work", "bg-cat-lavender-200"],
		["/tracker/CA-1", "Tracker", "bg-cat-mint-200"],
		["/dashboard", "Dashboard", "bg-cat-butter-200"],
	])("gives %s the Board header identity", (pathname, title, tint) => {
		renderLayout(pathname);
		const banner = within(screen.getByRole("banner"));
		const heading = banner.getByRole("heading", { name: title, level: 1 });
		expect(heading.className).toContain("font-bold");
		expect(
			banner.getByRole("navigation", { name: "Breadcrumb" }).textContent,
		).toContain("Design Workspace");
		expect(banner.getByTestId("page-icon-tile").className).toContain(tint);
		expect(banner.getByRole("button", { name: "Notifikasi" })).toBeTruthy();
		expect(
			banner.getByRole("link", { name: "Invite" }).getAttribute("href"),
		).toBe("/settings#invite-member");
		expect(screen.getByRole("banner").className).toContain("min-h-24");
	});

	it("falls back to a neutral tile for a page without a tint", () => {
		renderLayout("/settings");
		const tile = within(screen.getByRole("banner")).getByTestId(
			"page-icon-tile",
		);
		expect(tile.className).toContain("bg-neutral-100");
		expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
	});

	it("hides Invite for members on every page", () => {
		mockUseWorkspace.mockReturnValue({
			user: null,
			activeWorkspace: { id: 7, role: "member", name: "Design Workspace" },
			activeWorkspaceId: 7,
			settings: { boardName: "Camel", logoPath: null },
		});
		renderLayout("/my-work");
		expect(screen.queryByRole("link", { name: "Invite" })).toBeNull();
	});

	it("puts the board star with the header actions for the active workspace", () => {
		renderLayout("/board");
		const banner = within(screen.getByRole("banner"));
		const star = banner.getByRole("button", { name: "Star board" });
		expect(star.parentElement).toBe(
			banner.getByRole("button", { name: "Notifikasi" }).parentElement,
		);
		expect(star.dataset.kind).toBe("board");
		expect(star.dataset.targetId).toBe("7");
	});

	it("keeps the board star off other pages", () => {
		renderLayout("/inbox");
		expect(screen.queryByRole("button", { name: "Star board" })).toBeNull();
	});

	it("shows only the menu on a route outside the navigation", () => {
		renderLayout("/somewhere-else");
		expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
		expect(screen.getByRole("button", { name: "Open menu" })).toBeTruthy();
	});

	it("lets a page take over the header identity with its own crumbs", () => {
		renderLayout("/tracker/p1");
		const bannerEl = screen.getByRole("banner");
		const banner = within(bannerEl);
		expect(screen.getAllByRole("banner")).toHaveLength(1);
		expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
		expect(
			banner.getByRole("heading", { level: 1, name: "Project A1" }),
		).toBeTruthy();
		expect(
			screen.getAllByRole("navigation", { name: "Breadcrumb" }),
		).toHaveLength(1);
		const crumbs = banner.getByRole("navigation", { name: "Breadcrumb" });
		expect(crumbs.textContent).toContain("Design Workspace");
		expect(
			within(crumbs)
				.getByRole("link", { name: "Tracker" })
				.getAttribute("href"),
		).toBe("/tracker");
		expect(banner.getByText("On track")).toBeTruthy();
		expect(banner.getByTestId("page-icon-tile").className).toContain(
			"bg-cat-mint-200",
		);
	});
});
