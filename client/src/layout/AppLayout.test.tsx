import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { type ReactNode, useState } from "react";
import { Link, MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../api";
import { useSettingsModal } from "../features/settings";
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
vi.mock("../shared/WorkspaceContext", () => ({
	useWorkspace: () => mockUseWorkspace(),
}));
vi.mock("../shared/PresenceContext", () => ({
	usePresence: () => mockUsePresence(),
}));
vi.mock("../shared/ToastContext", () => ({
	useToastState: () => mockUseToastState(),
	useShowToast: vi.fn().mockReturnValue(vi.fn()),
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
vi.mock("./sidebar", async () => ({
	default: () => <div data-testid="sidebar" />,
	MobileNav: () => null,
	NAV_ITEMS: [
		{
			to: "/my-work",
			label: "My Work",
			icon: () => null,
			tint: "bg-cat-lavender-200 text-cat-lavender-700",
		},
		// The real entry, so the header is checked against the name people see.
		(
			await vi.importActual<typeof import("./sidebar/navItems")>(
				"./sidebar/navItems",
			)
		).NAV_ITEMS.find((item) => item.to === "/board"),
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
		{
			to: "/projects",
			label: "Projects",
			icon: () => null,
			tint: "bg-cat-rose-200 text-cat-rose-700",
		},
		{ to: "/settings", label: "Settings", icon: () => null },
		{ to: "/plain", label: "Plain", icon: () => null },
	],
	WorkspaceOverlays: () => null,
}));
vi.mock("./TaskDrawer", () => ({
	default: ({ taskKey }: { taskKey: string }) => <p>Drawer of {taskKey}</p>,
}));
vi.mock("./sidebar/useSidebarMode", () => ({
	useSidebarMode: () => ["kanban", vi.fn()],
}));

import AppLayout from "./AppLayout";
import { PageHeaderPortal } from "./pageHeaderSlot";

let outletMounts = 0;

/** Catch-all page: counts mounts, shows its path and can open Settings. */
function OutletStub() {
	const { pathname } = useLocation();
	const { openSettings } = useSettingsModal();
	const [mountId] = useState(() => ++outletMounts);
	return (
		<div data-testid="outlet" data-path={pathname} data-mount={mountId}>
			<button type="button" onClick={() => openSettings()}>
				Open settings
			</button>
		</div>
	);
}

function renderLayout(initialEntry: string) {
	return render(layoutTree(initialEntry));
}

function layoutTree(initialEntry: string) {
	return (
		<MemoryRouter initialEntries={[initialEntry]}>
			<Routes>
				<Route element={<AppLayout />}>
					<Route path="/inbox" element={<h1>Inbox destination</h1>} />
					<Route path="/focus" element={<h1>Focus destination</h1>} />
					<Route path="/settings" element={<SettingsPage />} />
					<Route
						path="/projects/p1"
						element={
							<PageHeaderPortal
								crumbs={[{ label: "Projects", to: "/projects" }]}
								title="Project A1"
								meta={<span>On track</span>}
							/>
						}
					/>
					<Route
						path="/projects/p2"
						element={
							<PageHeaderPortal
								crumbs={[{ label: "Projects", to: "/projects" }]}
								title="Project A2"
								leading={<Link to="/my-work">Project A2 icon</Link>}
							/>
						}
					/>
					<Route path="*" element={<OutletStub />} />
				</Route>
			</Routes>
		</MemoryRouter>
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

	it("opens a linked task only when no workspace overlay waits (#600)", async () => {
		const workspace = {
			user: null,
			settings: { boardName: "Camel", logoPath: null },
			activeWorkspaceId: 1,
		};
		const invited = { ...workspace, pendingInvites: [{ id: 5 }] };
		mockUseWorkspace.mockReturnValue(invited);
		mockUseToastState.mockReturnValue({ message: "Saved", type: "info" });
		const { rerender } = renderLayout("/projects/3?task=CA-1");
		expect(screen.queryByText("Drawer of CA-1")).toBeNull();
		expect(screen.getByText("Saved")).toBeTruthy();

		mockUseWorkspace.mockReturnValue(workspace);
		rerender(layoutTree("/projects/3?task=CA-1"));
		expect(await screen.findByText("Drawer of CA-1")).toBeTruthy();
		// The drawer shows them itself.
		expect(screen.queryByText("Saved")).toBeNull();

		// One that is open may hold a draft.
		mockUseWorkspace.mockReturnValue(invited);
		rerender(layoutTree("/projects/3?task=CA-1"));
		expect(screen.getByText("Drawer of CA-1")).toBeTruthy();
	});

	it("starts the shell with a skip link that focuses main (#253)", () => {
		const { container } = renderLayout("/inbox");
		const tabbable = container.querySelector<HTMLElement>(
			'a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])',
		);
		expect(tabbable?.textContent).toBe("Skip to main content");
		const link = screen.getByRole("link", { name: "Skip to main content" });
		expect(link.getAttribute("href")).toBe("#main-content");

		expect(fireEvent.click(link)).toBe(false);
		const main = container.querySelector("main");
		expect(main?.id).toBe("main-content");
		expect(main?.getAttribute("tabindex")).toBe("-1");
		expect(document.activeElement).toBe(main);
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

	it("renders the workspace when browser storage is blocked", () => {
		vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
			throw new DOMException("Denied", "SecurityError");
		});
		renderLayout("/board");
		expect(screen.getByTestId("sidebar")).toBeTruthy();
		expect(screen.getByTestId("outlet")).toBeTruthy();
	});

	it("renders the workspace when saving sidebar preferences fails", () => {
		vi.spyOn(localStorage, "setItem").mockImplementation(() => {
			throw new DOMException("Full", "QuotaExceededError");
		});
		renderLayout("/board");
		expect(screen.getByTestId("outlet")).toBeTruthy();
	});

	it("puts pages on a surface panel framed by the canvas", () => {
		const { container } = renderLayout("/tracker");
		const shell = container.querySelector(".flex.h-dvh");
		const panel = container.querySelector("main")?.parentElement;

		expect(shell?.className).toContain("bg-canvas");
		expect(panel?.className).toContain("bg-surface");
		expect(panel?.className).toContain("md:rounded-xl");
		expect(panel?.className).toContain("md:shadow-md");
		expect(panel?.className).toContain("md:my-3");
		expect(panel?.className).toContain("md:mr-3");
		expect(panel?.querySelector("header")?.className).not.toMatch(
			/\bbg-surface\b/,
		);
	});

	it.each([
		"/board",
		"/board/",
		"/board/card/42",
	])("shows the workspace and Tasks heading on %s", (pathname) => {
		mockUseWorkspace.mockReturnValue({
			user: null,
			activeWorkspace: { name: "Design Workspace" },
			settings: { boardName: "Camel", logoPath: null },
		});
		renderLayout(pathname);

		expect(
			screen.getByRole("heading", { name: "Tasks", level: 1 }),
		).toBeTruthy();
		expect(screen.getByText("Design Workspace")).toBeTruthy();
		expect(screen.getByRole("button", { name: "Open menu" })).toBeTruthy();
	});

	it("keeps the Tasks title when no workspace is active", () => {
		renderLayout("/board");
		expect(
			screen.getByRole("heading", { name: "Tasks", level: 1 }),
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

	it("does not show Tasks identity on a similarly named route", () => {
		renderLayout("/boardwalk");
		expect(screen.queryByRole("heading", { name: "Tasks" })).toBeNull();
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

	it("keeps the header free of a Focus control while a session is live (#363)", () => {
		mockUseWorkspace.mockReturnValue({
			user: null,
			settings: { boardName: "Camel", logoPath: null },
			focusModeEnabled: true,
			hasActiveFocusSession: true,
		});
		mockFocusSession.mockReturnValue({ session: { id: 1 }, loading: false });
		renderLayout("/board");
		const header = within(screen.getByRole("banner"));
		expect(header.queryByRole("button", { name: /focus/i })).toBeNull();
		expect(header.queryByRole("link", { name: /focus/i })).toBeNull();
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
		const invite = screen.queryByRole("button", { name: "Invite" });
		expect(invite?.getAttribute("aria-haspopup") ?? null).toBe(
			role === "owner" || role === "admin" ? "dialog" : null,
		);
	});

	it("opens Invite Link in place and dismisses nested confirmations first", async () => {
		mockUseWorkspace.mockReturnValue({
			user: null,
			activeWorkspace: { id: 7, role: "owner", name: "Team" },
			activeWorkspaceId: 7,
			settings: { boardName: "Camel", logoPath: null },
		});
		const get = vi.spyOn(api, "getInviteLink").mockResolvedValue({
			link: { token: "Z".repeat(43), expiresAt: "2030-01-01T00:00:00.000Z" },
		});
		renderLayout("/my-work");
		const outlet = screen.getByTestId("outlet");
		const invite = screen.getByRole("button", { name: "Invite" });
		expect(screen.queryByText("Copy invite link")).toBeNull();
		expect(get).not.toHaveBeenCalled();
		fireEvent.click(invite);
		const dialog = screen.getByRole("dialog", { name: "Invite Link" });
		expect(screen.queryByRole("dialog", { name: "Settings" })).toBeNull();
		expect(screen.getByTestId("outlet")).toBe(outlet);
		expect(outlet.dataset.path).toBe("/my-work");
		fireEvent.click(
			await within(dialog).findByRole("button", { name: "Revoke" }),
		);
		expect(screen.getByText("Revoke invite link?")).toBeTruthy();
		fireEvent.keyDown(document.activeElement!, { key: "Escape" });
		expect(screen.queryByText("Revoke invite link?")).toBeNull();
		expect(dialog.isConnected).toBe(true);
		fireEvent.keyDown(dialog, { key: "Escape" });
		expect(dialog.isConnected).toBe(false);
		expect(document.activeElement).toBe(invite);
		fireEvent.click(invite);
		fireEvent.pointerDown(document.body);
		expect(screen.queryByRole("dialog", { name: "Invite Link" })).toBeNull();
	});

	it("opens Profile, not the invite field, on a regular visit to Settings", () => {
		mockUseWorkspace.mockReturnValue({
			user: null,
			activeWorkspace: { id: 7, role: "owner", name: "Team" },
			activeWorkspaceId: 7,
			settings: { boardName: "Camel", logoPath: null },
		});
		renderLayout("/settings");
		const dialog = screen.getByRole("dialog", { name: "Settings" });
		expect(
			within(dialog)
				.getByRole("button", { name: "Profile" })
				.getAttribute("aria-current"),
		).toBe("page");
		expect(screen.queryByRole("textbox", { name: "Username" })).toBeNull();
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

	it("hides the global issue FAB on a conversation and keeps it on Messages", () => {
		renderLayout("/messages/7");
		expect(screen.queryByTestId("floating-chat-button")).toBeNull();
		cleanup();
		renderLayout("/messages");
		expect(screen.getByTestId("floating-chat-button")).toBeTruthy();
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
			banner
				.getByRole("button", { name: "Invite" })
				.getAttribute("aria-haspopup"),
		).toBe("dialog");
		expect(screen.getByRole("banner").className).toContain("min-h-24");
	});

	it("falls back to a neutral tile for a page without a tint", () => {
		renderLayout("/plain");
		const tile = within(screen.getByRole("banner")).getByTestId(
			"page-icon-tile",
		);
		expect(tile.className).toContain("bg-subtle");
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
		expect(screen.queryByRole("button", { name: "Invite" })).toBeNull();
	});

	it("hides Copy invite link for members", () => {
		mockUseWorkspace.mockReturnValue({
			user: null,
			activeWorkspace: { id: 7, role: "member", name: "Team" },
			activeWorkspaceId: 7,
			settings: { boardName: "Camel", logoPath: null },
		});
		renderLayout("/my-work");
		expect(
			screen.queryByRole("button", { name: "Copy invite link" }),
		).toBeNull();
	});

	it("Create invite link creates a link once, even on a double click, and copies it", async () => {
		mockUseWorkspace.mockReturnValue({
			user: null,
			activeWorkspace: { id: 7, role: "admin", name: "Team" },
			activeWorkspaceId: 7,
			settings: { boardName: "Camel", logoPath: null },
		});
		const writeText = vi.fn().mockResolvedValue(undefined);
		Object.defineProperty(navigator, "clipboard", {
			value: { writeText },
			configurable: true,
		});
		const token = "Z".repeat(43);
		vi.spyOn(api, "getInviteLink").mockResolvedValue({ link: null });
		const create = vi.spyOn(api, "createInviteLink").mockResolvedValue({
			link: { token, expiresAt: "2030-01-01T00:00:00.000Z" },
			created: true,
		});
		renderLayout("/my-work");
		fireEvent.click(screen.getByRole("button", { name: "Invite" }));
		const button = await screen.findByRole("button", {
			name: "Create invite link",
		});
		expect(create).not.toHaveBeenCalled();
		fireEvent.click(button);
		fireEvent.click(button);
		await waitFor(() =>
			expect(writeText).toHaveBeenCalledWith(
				`${window.location.origin}/invite/${token}`,
			),
		);
		expect(create).toHaveBeenCalledTimes(1);
		expect(create).toHaveBeenCalledWith(7, { ifMissing: true });
	});

	it("puts the Tasks star with the header actions for the active workspace", () => {
		renderLayout("/board");
		const banner = within(screen.getByRole("banner"));
		const star = banner.getByRole("button", { name: "Star Tasks" });
		expect(star.parentElement).toBe(
			banner.getByRole("button", { name: "Notifikasi" }).parentElement,
		);
		expect(star.dataset.kind).toBe("board");
		expect(star.dataset.targetId).toBe("7");
	});

	it("keeps the Tasks star off other pages", () => {
		renderLayout("/inbox");
		expect(screen.queryByRole("button", { name: "Star Tasks" })).toBeNull();
	});

	it("shows only the menu on a route outside the navigation", () => {
		renderLayout("/somewhere-else");
		expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
		expect(screen.getByRole("button", { name: "Open menu" })).toBeTruthy();
	});

	it("lets a page take over the header identity with its own crumbs", () => {
		renderLayout("/projects/p1");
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
				.getByRole("link", { name: "Projects" })
				.getAttribute("href"),
		).toBe("/projects");
		expect(banner.getByText("On track")).toBeTruthy();
		expect(banner.getByTestId("page-icon-tile").className).toContain(
			"bg-cat-rose-200",
		);
	});

	it("swaps the route tile for a page's own leading tile until it leaves", () => {
		renderLayout("/projects/p2");
		const banner = within(screen.getByRole("banner"));
		expect(banner.queryByTestId("page-icon-tile")).toBeNull();
		fireEvent.click(banner.getByRole("link", { name: "Project A2 icon" }));
		expect(
			banner.getByRole("heading", { level: 1, name: "My Work" }),
		).toBeTruthy();
		expect(banner.getByTestId("page-icon-tile").className).toContain(
			"bg-cat-lavender-200",
		);
	});
});

describe("AppLayout Settings modal", () => {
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
			activeWorkspace: { id: 7, role: "owner", name: "Team" },
			activeWorkspaceId: 7,
			settings: { boardName: "Camel", logoPath: null },
		});
	});

	it("opens over the current view and closes back to it", () => {
		renderLayout("/board");
		const outlet = screen.getByTestId("outlet");
		const mountId = outlet.dataset.mount;
		const boardTitle = document.title;
		fireEvent.click(screen.getByRole("button", { name: "Open settings" }));

		expect(screen.getByRole("dialog", { name: "Settings" })).toBeTruthy();
		expect(document.title).toBe("Settings — Camel");
		expect(screen.queryByTestId("floating-chat-button")).toBeNull();
		expect(screen.getByTestId("outlet").dataset.path).toBe("/board");

		fireEvent.click(screen.getByRole("button", { name: "Close settings" }));
		expect(screen.queryByRole("dialog", { name: "Settings" })).toBeNull();
		expect(document.title).toBe(boardTitle);
		expect(screen.getByTestId("outlet")).toBe(outlet);
		expect(outlet.dataset.mount).toBe(mountId);
		expect(outlet.dataset.path).toBe("/board");
		expect(screen.getByTestId("floating-chat-button")).toBeTruthy();
	});

	it("turns /settings into Settings over the board", () => {
		renderLayout("/settings");
		expect(screen.getByRole("dialog", { name: "Settings" })).toBeTruthy();
		expect(screen.getByTestId("outlet").dataset.path).toBe("/board");
	});

	it("opens Workspace with Username focused for /settings#invite-member", () => {
		renderLayout("/settings#invite-member");
		const dialog = screen.getByRole("dialog", { name: "Settings" });
		expect(
			within(dialog)
				.getByRole("button", { name: "Members" })
				.getAttribute("aria-current"),
		).toBe("page");
		expect(document.activeElement).toBe(
			screen.getByRole("textbox", { name: "Username" }),
		);
	});

	it("closes Settings when a workspace invite must be answered", () => {
		const view = renderLayout("/board");
		fireEvent.click(screen.getByRole("button", { name: "Open settings" }));
		expect(screen.getByRole("dialog", { name: "Settings" })).toBeTruthy();
		mockUseWorkspace.mockReturnValue({
			user: null,
			activeWorkspace: { id: 7, role: "owner", name: "Team" },
			activeWorkspaceId: 7,
			settings: { boardName: "Camel", logoPath: null },
			pendingInvites: [{ id: 3 }],
			remindedInviteIds: [],
		});
		view.rerender(layoutTree("/board"));
		expect(screen.queryByRole("dialog", { name: "Settings" })).toBeNull();
	});
});
