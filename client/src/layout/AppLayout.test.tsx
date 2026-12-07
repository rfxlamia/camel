import { cleanup, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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

vi.mock("../shared/PresenceBar", () => ({
	default: () => null,
}));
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
}));
vi.mock("../features/notifications", async (importOriginal) => {
	const actual =
		await importOriginal<typeof import("../features/notifications")>();
	return {
		...actual,
		NotificationsProvider: ({ children }: { children: ReactNode }) => (
			<>{children}</>
		),
	};
});
vi.mock("./FocusIndicator", () => ({
	default: () => null,
}));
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
					<Route path="*" element={<div data-testid="outlet" />} />
				</Route>
			</Routes>
		</MemoryRouter>,
	);
}

describe("AppLayout My Work detail overlay", () => {
	afterEach(cleanup);

	beforeEach(() => {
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

	it("shows live card counts in the Board header", () => {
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
		expect(stats.textContent?.replace(/\s/g, "")).toContain(
			"3cards1inprogress1done",
		);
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
