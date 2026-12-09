// @vitest-environment jsdom
// client/src/pages/InboxPage.test.tsx — InboxPage renders notification list
// with unread/read distinction, a list + detail pane (mobile: detail replaces
// the list), sourceDeleted handling, empty state, and "Mark all as read". Uses useNotificationsContext (not useNotifications
// directly) — the provider is mounted in AppLayout.

import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AppNotification } from "../types";

// Hoisted mocks
const {
	mockUseNotificationsContext,
	mockNavigate,
	listCardComments,
	createCardComment,
	getWorkspaceMembers,
	boardState,
} = vi.hoisted(() => ({
	mockUseNotificationsContext: vi.fn(),
	mockNavigate: vi.fn(),
	listCardComments: vi.fn(),
	createCardComment: vi.fn(),
	getWorkspaceMembers: vi.fn(),
	boardState: { refreshTick: 0 },
}));

vi.mock("../features/board", async (importOriginal) => ({
	...(await importOriginal<typeof import("../features/board")>()),
	useBoard: () => boardState,
}));

vi.mock("../api", () => ({
	api: {
		listCardComments: (...a: unknown[]) => listCardComments(...a),
		createCardComment: (...a: unknown[]) => createCardComment(...a),
		getWorkspaceMembers: (...a: unknown[]) => getWorkspaceMembers(...a),
	},
}));

vi.mock("../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({ activeWorkspaceId: 3 }),
}));

vi.mock("../features/notifications", async (importOriginal) => ({
	...(await importOriginal<typeof import("../features/notifications")>()),
	useNotificationsContext: () => mockUseNotificationsContext(),
}));

vi.mock("react-router", () => ({
	useNavigate: () => mockNavigate,
	Link: ({ to, children }: { to: string; children: React.ReactNode }) => (
		<a href={to}>{children}</a>
	),
}));

import InboxPage from "./InboxPage";

function makeNotification(
	overrides: Partial<AppNotification> & { id: number },
): AppNotification {
	return {
		type: "card_assigned",
		title: "Bob assigned 'Fix bug' to you",
		body: null,
		cardId: 42,
		boardId: 1,
		actorId: 7,
		readAt: null,
		sourceDeleted: false,
		createdAt: "2026-06-29T10:00:00Z",
		...overrides,
	};
}

const baseCtx = {
	notifications: [] as AppNotification[],
	unreadCount: 0,
	loading: false,
	loadingMore: false,
	loadError: false,
	loadMoreError: false,
	retry: vi.fn(),
	hasMore: false,
	loadMore: vi.fn().mockResolvedValue(undefined),
	markAsRead: vi.fn().mockResolvedValue(undefined),
	markAllAsRead: vi.fn().mockResolvedValue(undefined),
};

beforeEach(() => {
	boardState.refreshTick = 0;
	mockNavigate.mockReset();
	listCardComments.mockReset();
	listCardComments.mockResolvedValue({ comments: [] });
	createCardComment.mockReset();
	getWorkspaceMembers.mockReset();
	getWorkspaceMembers.mockResolvedValue({ members: [] });
	mockUseNotificationsContext.mockReturnValue({
		...baseCtx,
		markAsRead: vi.fn().mockResolvedValue(undefined),
		markAllAsRead: vi.fn().mockResolvedValue(undefined),
	});
});

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

// ---- Empty state ----

describe("InboxPage empty state", () => {
	it("offers a retry when notifications fail to load", () => {
		mockUseNotificationsContext.mockReturnValue({
			...baseCtx,
			loadError: true,
		});
		render(<InboxPage />);
		expect(screen.queryByText("Semua notifikasi sudah dibaca")).toBeNull();
		expect(screen.queryByText("Inbox kamu kosong")).toBeNull();
		fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
		expect(baseCtx.retry).toHaveBeenCalledOnce();
	});

	it("renders empty state when notifications list is empty", () => {
		mockUseNotificationsContext.mockReturnValue({
			...baseCtx,
			notifications: [],
			unreadCount: 0,
		});
		render(<InboxPage />);
		expect(screen.getByText(/Inbox kamu kosong/i)).toBeTruthy();
	});
});

// ---- Unread / read visual distinction ----

describe("InboxPage unread/read distinction", () => {
	it("renders unread notification with bold title and blue dot", () => {
		const unread = makeNotification({ id: 1, readAt: null });
		mockUseNotificationsContext.mockReturnValue({
			...baseCtx,
			notifications: [unread],
			unreadCount: 1,
		});
		render(<InboxPage />);

		// Unread item should have a blue dot (aria-hidden span)
		const dot = screen.getByTestId("unread-dot-1");
		expect(dot).toBeTruthy();

		// Title should be bold (font-semibold or font-bold)
		const title = screen.getByText("Bob menugaskan “Fix bug” kepadamu");
		expect(title.className).toMatch(/font-semibold|font-bold/);
	});

	it("renders read notification with muted text", () => {
		const read = makeNotification({
			id: 2,
			readAt: "2026-06-29T11:00:00Z",
		});
		mockUseNotificationsContext.mockReturnValue({
			...baseCtx,
			notifications: [read],
			unreadCount: 0,
		});
		render(<InboxPage />);

		const title = screen.getByText("Bob menugaskan “Fix bug” kepadamu");
		// Read item should not have bold
		expect(title.className).not.toMatch(/font-semibold|font-bold/);
	});
});

// ---- Selection and detail pane ----

function selectRow(title: string) {
	fireEvent.click(screen.getByRole("button", { name: title }));
}

describe("InboxPage detail pane", () => {
	it("links a previously stored welcome message to the board", () => {
		mockUseNotificationsContext.mockReturnValue({
			...baseCtx,
			notifications: [
				makeNotification({
					id: 42,
					type: "welcome",
					title: "Welcome to IOT TEAM! Start by exploring the board.",
					cardId: null,
				}),
			],
		});
		render(<InboxPage />);
		selectRow("Selamat datang di IOT TEAM!");
		expect(
			screen.getByRole("link", { name: "Buka board" }).getAttribute("href"),
		).toBe("/board");
	});

	it("selecting a row shows title, body, time and read state, and marks it read", async () => {
		const markAsRead = vi.fn().mockResolvedValue(undefined);
		const notification = makeNotification({
			id: 4,
			cardId: 99,
			readAt: null,
			body: "Due Friday",
		});
		mockUseNotificationsContext.mockReturnValue({
			...baseCtx,
			notifications: [notification],
			unreadCount: 1,
			markAsRead,
		});
		render(<InboxPage />);

		selectRow("Bob menugaskan “Fix bug” kepadamu");

		const detail = screen.getByTestId("inbox-detail");
		expect(
			within(detail).getByRole("heading", {
				name: "Bob menugaskan “Fix bug” kepadamu",
			}),
		).toBeTruthy();
		expect(within(detail).getByText("Due Friday")).toBeTruthy();
		const time = detail.querySelector("time");
		expect(time?.getAttribute("dateTime")).toBe("2026-06-29T10:00:00Z");
		expect(within(detail).getByText("Belum dibaca")).toBeTruthy();
		await waitFor(() => {
			expect(markAsRead).toHaveBeenCalledWith(4);
		});
		expect(mockNavigate).not.toHaveBeenCalled();
		expect(within(detail).queryByRole("textbox")).toBeNull();
		expect(
			within(detail).queryByRole("button", { name: /reply|balas/i }),
		).toBeNull();
	});

	it("opens the card from the detail pane", () => {
		const notification = makeNotification({ id: 4, cardId: 99 });
		mockUseNotificationsContext.mockReturnValue({
			...baseCtx,
			notifications: [notification],
			unreadCount: 1,
		});
		render(<InboxPage />);

		selectRow("Bob menugaskan “Fix bug” kepadamu");
		fireEvent.click(screen.getByRole("button", { name: "Buka kartu" }));
		expect(mockNavigate).toHaveBeenCalledWith("/board?card=99");
	});

	it("offers no card link when the notification has no cardId", async () => {
		const markAsRead = vi.fn().mockResolvedValue(undefined);
		const notification = makeNotification({
			id: 5,
			cardId: null,
			type: "welcome",
			title: "Welcome!",
		});
		mockUseNotificationsContext.mockReturnValue({
			...baseCtx,
			notifications: [notification],
			unreadCount: 1,
			markAsRead,
		});
		render(<InboxPage />);

		selectRow("Welcome!");
		await waitFor(() => {
			expect(markAsRead).toHaveBeenCalledWith(5);
		});
		expect(screen.queryByRole("button", { name: "Buka kartu" })).toBeNull();
		expect(mockNavigate).not.toHaveBeenCalled();
	});

	it("shows a read pill once the notification is read", () => {
		const read = makeNotification({ id: 2, readAt: "2026-06-29T11:00:00Z" });
		mockUseNotificationsContext.mockReturnValue({
			...baseCtx,
			notifications: [read],
		});
		render(<InboxPage />);
		selectRow("Bob menugaskan “Fix bug” kepadamu");
		expect(
			within(screen.getByTestId("inbox-detail")).getByText("Dibaca"),
		).toBeTruthy();
	});

	it("lets a deleted-card row open its detail without marking it read", () => {
		const markAsRead = vi.fn().mockResolvedValue(undefined);
		const deleted = makeNotification({
			id: 3,
			sourceDeleted: true,
			readAt: null,
		});
		mockUseNotificationsContext.mockReturnValue({
			...baseCtx,
			notifications: [deleted],
			unreadCount: 1,
			markAsRead,
		});
		render(<InboxPage />);

		expect(screen.getAllByText(/Kartu sudah tidak tersedia/i).length).toBe(1);
		selectRow("Bob menugaskan “Fix bug” kepadamu");

		const detail = screen.getByTestId("inbox-detail");
		expect(
			within(detail).getByText(/Kartu sudah tidak tersedia/i),
		).toBeTruthy();
		expect(within(detail).getByText("Belum dibaca")).toBeTruthy();
		expect(
			within(detail).queryByRole("button", { name: "Buka kartu" }),
		).toBeNull();
		expect(markAsRead).not.toHaveBeenCalled();
		expect(mockNavigate).not.toHaveBeenCalled();
	});

	it("marks the selected row and hides the list below md while selected", () => {
		mockUseNotificationsContext.mockReturnValue({
			...baseCtx,
			notifications: [makeNotification({ id: 1, readAt: null })],
			unreadCount: 1,
		});
		render(<InboxPage />);

		const list = screen.getByTestId("inbox-list");
		expect(list.className).not.toMatch(/(^|\s)hidden(\s|$)/);
		expect(screen.getByTestId("inbox-detail-column").className).toMatch(
			/(^|\s)hidden(\s|$)/,
		);

		selectRow("Bob menugaskan “Fix bug” kepadamu");
		const row = screen.getByRole("button", {
			name: "Bob menugaskan “Fix bug” kepadamu",
		});
		expect(row.tagName).toBe("BUTTON");
		expect(row.parentElement?.tagName).toBe("LI");
		expect(row.getAttribute("aria-current")).toBe("true");
		expect(list.className).toMatch(/(^|\s)hidden(\s|$)/);
		expect(list.className).toMatch(/md:block/);
		expect(screen.getByTestId("inbox-detail-column").className).not.toMatch(
			/(^|\s)hidden(\s|$)/,
		);
		// Unread dot stays on the unread row.
		expect(screen.getByTestId("unread-dot-1")).toBeTruthy();
	});

	it("Back returns to the list and focuses the row", async () => {
		mockUseNotificationsContext.mockReturnValue({
			...baseCtx,
			notifications: [makeNotification({ id: 1, readAt: null })],
			unreadCount: 1,
		});
		render(<InboxPage />);

		selectRow("Bob menugaskan “Fix bug” kepadamu");
		fireEvent.click(screen.getByRole("button", { name: "Kembali" }));

		expect(screen.queryByTestId("inbox-detail")).toBeNull();
		expect(screen.getByTestId("inbox-list").className).not.toMatch(
			/(^|\s)hidden(\s|$)/,
		);
		await waitFor(() => {
			expect(document.activeElement?.getAttribute("data-id")).toBe("1");
		});
	});

	it("falls back to the list when the selected notification disappears", () => {
		const first = makeNotification({ id: 1, readAt: null });
		mockUseNotificationsContext.mockReturnValue({
			...baseCtx,
			notifications: [first, makeNotification({ id: 2, title: "Other" })],
			unreadCount: 2,
		});
		const { rerender } = render(<InboxPage />);
		selectRow("Bob menugaskan “Fix bug” kepadamu");
		expect(screen.getByTestId("inbox-detail")).toBeTruthy();

		mockUseNotificationsContext.mockReturnValue({
			...baseCtx,
			notifications: [makeNotification({ id: 2, title: "Other" })],
			unreadCount: 1,
		});
		rerender(<InboxPage />);
		expect(screen.queryByTestId("inbox-detail")).toBeNull();
		expect(screen.getByTestId("inbox-list").className).not.toMatch(
			/(^|\s)hidden(\s|$)/,
		);
	});

	it("flips the detail pill to read after mark all read", () => {
		const deleted = makeNotification({
			id: 3,
			sourceDeleted: true,
			readAt: null,
		});
		mockUseNotificationsContext.mockReturnValue({
			...baseCtx,
			notifications: [deleted],
			unreadCount: 1,
		});
		const { rerender } = render(<InboxPage />);
		selectRow("Bob menugaskan “Fix bug” kepadamu");
		expect(
			within(screen.getByTestId("inbox-detail")).getByText("Belum dibaca"),
		).toBeTruthy();

		mockUseNotificationsContext.mockReturnValue({
			...baseCtx,
			notifications: [{ ...deleted, readAt: "2026-06-29T12:00:00Z" }],
			unreadCount: 0,
		});
		rerender(<InboxPage />);
		expect(
			within(screen.getByTestId("inbox-detail")).getByText("Dibaca"),
		).toBeTruthy();
	});

	it("shows a placeholder pane before anything is selected", () => {
		mockUseNotificationsContext.mockReturnValue({
			...baseCtx,
			notifications: [makeNotification({ id: 1 })],
			unreadCount: 1,
		});
		render(<InboxPage />);
		expect(
			screen.getByText("Pilih notifikasi untuk melihat detail"),
		).toBeTruthy();
		expect(screen.queryByTestId("inbox-detail")).toBeNull();
	});
});

// ---- Mark all as read ----

describe("InboxPage mark all as read", () => {
	it("calls markAllAsRead and hides badge when clicked", async () => {
		const markAllAsRead = vi.fn().mockResolvedValue(undefined);
		mockUseNotificationsContext.mockReturnValue({
			...baseCtx,
			notifications: [
				makeNotification({ id: 1, readAt: null }),
				makeNotification({ id: 2, readAt: null }),
				makeNotification({ id: 3, readAt: null }),
			],
			unreadCount: 3,
			markAllAsRead,
		});
		render(<InboxPage />);

		fireEvent.click(
			screen.getByRole("button", { name: /Tandai semua sudah dibaca/i }),
		);

		await waitFor(() => {
			expect(markAllAsRead).toHaveBeenCalled();
		});
	});
});

describe("InboxPage load more", () => {
	it("shows Load more button when hasMore and calls loadMore on click", async () => {
		const loadMore = vi.fn().mockResolvedValue(undefined);
		mockUseNotificationsContext.mockReturnValue({
			...baseCtx,
			notifications: [makeNotification({ id: 1, readAt: null })],
			unreadCount: 1,
			hasMore: true,
			loadMore,
		});
		render(<InboxPage />);

		fireEvent.click(screen.getByRole("button", { name: /Muat lagi/i }));

		await waitFor(() => {
			expect(loadMore).toHaveBeenCalled();
		});
	});
});

// ---- Filter tabs keyboard contract and focus re-homing (PR #242 review) ----

describe("InboxPage filter tabs and focus", () => {
	beforeEach(() => {
		mockUseNotificationsContext.mockReturnValue({
			...baseCtx,
			notifications: [
				makeNotification({ id: 1, readAt: null }),
				makeNotification({
					id: 2,
					title: "Read one",
					readAt: "2026-06-29T11:00:00Z",
				}),
			],
			unreadCount: 1,
		});
	});

	it("uses roving focus with arrow keys, Home and End", () => {
		render(<InboxPage />);
		const all = screen.getByRole("tab", { name: /Semua/ });
		const unread = screen.getByRole("tab", { name: /Belum dibaca/ });
		expect(all.tabIndex).toBe(0);
		expect(unread.tabIndex).toBe(-1);

		all.focus();
		fireEvent.keyDown(all, { key: "ArrowRight" });
		expect(unread.getAttribute("aria-selected")).toBe("true");
		expect(document.activeElement).toBe(unread);
		expect(unread.tabIndex).toBe(0);
		expect(all.tabIndex).toBe(-1);

		fireEvent.keyDown(unread, { key: "Home" });
		expect(all.getAttribute("aria-selected")).toBe("true");
		expect(document.activeElement).toBe(all);
		const mentions = screen.getByRole("tab", { name: /Sebutan/ });
		fireEvent.keyDown(all, { key: "End" });
		expect(document.activeElement).toBe(mentions);
		expect(mentions.getAttribute("aria-selected")).toBe("true");
		fireEvent.keyDown(mentions, { key: "ArrowLeft" });
		expect(document.activeElement).toBe(unread);
		fireEvent.keyDown(unread, { key: "ArrowRight" });
		fireEvent.keyDown(mentions, { key: "ArrowRight" });
		expect(document.activeElement).toBe(all);
	});

	it("links each tab to the list panel both ways", () => {
		render(<InboxPage />);
		const panel = screen.getByRole("tabpanel");
		const all = screen.getByRole("tab", { name: /Semua/ });
		expect(all.getAttribute("aria-controls")).toBe(panel.id);
		expect(panel.getAttribute("aria-labelledby")).toBe(all.id);
		fireEvent.click(screen.getByRole("tab", { name: /Belum dibaca/ }));
		expect(panel.getAttribute("aria-labelledby")).toBe(
			screen.getByRole("tab", { name: /Belum dibaca/ }).id,
		);
	});

	it("moves focus into the detail when the selected row leaves the Unread list", async () => {
		const { rerender } = render(<InboxPage />);
		fireEvent.click(screen.getByRole("tab", { name: /Belum dibaca/ }));
		const row = screen
			.getByText("Bob menugaskan “Fix bug” kepadamu")
			.closest("[data-id]") as HTMLElement;
		row.focus();
		fireEvent.click(row);

		mockUseNotificationsContext.mockReturnValue({
			...baseCtx,
			notifications: [
				makeNotification({ id: 1, readAt: "2026-06-29T12:00:00Z" }),
				makeNotification({
					id: 2,
					title: "Read one",
					readAt: "2026-06-29T11:00:00Z",
				}),
			],
			unreadCount: 0,
		});
		rerender(<InboxPage />);

		const heading = within(screen.getByTestId("inbox-detail")).getByRole(
			"heading",
			{ level: 2 },
		);
		await waitFor(() => expect(document.activeElement).toBe(heading));
	});

	it("moves focus to the list when the open notification disappears", async () => {
		const { rerender } = render(<InboxPage />);
		selectRow("Bob menugaskan “Fix bug” kepadamu");
		within(screen.getByTestId("inbox-detail"))
			.getByRole("heading", { level: 2 })
			.focus();

		mockUseNotificationsContext.mockReturnValue({
			...baseCtx,
			notifications: [
				makeNotification({
					id: 2,
					title: "Read one",
					readAt: "2026-06-29T11:00:00Z",
				}),
			],
			unreadCount: 0,
		});
		rerender(<InboxPage />);

		await waitFor(() =>
			expect(document.activeElement).toBe(screen.getByTestId("inbox-list")),
		);
	});
});

// ---- #237 B2: Mentions tab and comment notification types ----

describe("InboxPage Mentions tab (#237)", () => {
	const mentioned = makeNotification({
		id: 11,
		type: "mentioned",
		title: "Alice menyebutmu di “Launch”",
	});
	const replied = makeNotification({
		id: 12,
		type: "replied",
		title: "Alice membalas di “Launch”",
	});
	const commented = makeNotification({
		id: 13,
		type: "commented",
		title: "Alice mengomentari “Launch”",
		readAt: "2026-06-29T11:00:00Z",
	});

	it("lists only mentions and shows their count", () => {
		mockUseNotificationsContext.mockReturnValue({
			...baseCtx,
			notifications: [mentioned, replied, commented],
			unreadCount: 2,
		});
		render(<InboxPage />);
		const tab = screen.getByRole("tab", { name: /Sebutan/ });
		expect(tab.textContent).toContain("1");
		fireEvent.click(tab);
		const panel = screen.getByRole("tabpanel");
		expect(
			within(panel).getByRole("button", { name: mentioned.title }),
		).toBeTruthy();
		expect(
			within(panel).queryByRole("button", { name: replied.title }),
		).toBeNull();
		expect(
			within(panel).queryByRole("button", { name: commented.title }),
		).toBeNull();
	});

	it("explains an empty Mentions list", () => {
		mockUseNotificationsContext.mockReturnValue({
			...baseCtx,
			notifications: [replied],
			unreadCount: 1,
		});
		render(<InboxPage />);
		fireEvent.click(screen.getByRole("tab", { name: /Sebutan/ }));
		expect(screen.getByText("Belum ada sebutan")).toBeTruthy();
	});

	it("offers Load more on the Mentions tab while older pages remain", () => {
		mockUseNotificationsContext.mockReturnValue({
			...baseCtx,
			notifications: [replied],
			unreadCount: 1,
			hasMore: true,
		});
		render(<InboxPage />);
		fireEvent.click(screen.getByRole("tab", { name: /Sebutan/ }));
		expect(screen.getByRole("button", { name: /Muat lagi/i })).toBeTruthy();
	});

	it("labels each comment notification type", () => {
		mockUseNotificationsContext.mockReturnValue({
			...baseCtx,
			notifications: [mentioned, replied, commented],
			unreadCount: 2,
		});
		render(<InboxPage />);
		const panel = screen.getByRole("tabpanel");
		const label = (title: string) =>
			within(panel)
				.getByRole("button", { name: title })
				.getAttribute("aria-describedby");
		const text = (title: string) =>
			document.getElementById(label(title) ?? "")?.textContent;
		expect(text(mentioned.title)).toBe("Sebutan");
		expect(text(replied.title)).toBe("Balasan");
		expect(text(commented.title)).toBe("Komentar");

		fireEvent.click(within(panel).getByRole("button", { name: replied.title }));
		expect(
			within(screen.getByTestId("inbox-detail")).getByText("Balasan"),
		).toBeTruthy();
	});
});

// ---- Comment thread in the detail pane (#237 B3) ----

describe("InboxPage comment thread (#237)", () => {
	const threadComment = (id: number, body: string) => ({
		id,
		cardId: 42,
		body,
		author: { id: 9, username: "sinta", displayName: "Sinta" },
		attachments: [],
		createdAt: "2026-06-29T10:00:00Z",
	});

	let rerenderPage = () => {};

	function open(notifications: AppNotification[], title: string) {
		mockUseNotificationsContext.mockReturnValue({
			...baseCtx,
			notifications,
			unreadCount: 0,
		});
		const view = render(<InboxPage />);
		rerenderPage = () => view.rerender(<InboxPage />);
		fireEvent.click(
			within(screen.getByRole("tabpanel")).getByRole("button", {
				name: title,
			}),
		);
		return screen.getByTestId("inbox-detail");
	}

	it("shows the card's thread for a mention and posts a reply into it", async () => {
		listCardComments.mockResolvedValue({
			comments: [threadComment(1, "@ayu can you check this?")],
		});
		createCardComment.mockResolvedValue(threadComment(2, "On it"));
		const detail = open(
			[
				makeNotification({
					id: 1,
					type: "mentioned",
					title: "Sinta mentioned you on 'Fix bug'",
					readAt: "2026-06-29T11:00:00Z",
				}),
			],
			"Sinta menyebutmu di “Fix bug”",
		);
		await within(detail).findByText("@ayu can you check this?");
		expect(listCardComments).toHaveBeenCalledWith(3, 42);

		fireEvent.change(within(detail).getByLabelText("Write a comment"), {
			target: { value: "On it" },
		});
		fireEvent.click(within(detail).getByRole("button", { name: "Comment" }));
		await within(detail).findByText("On it");
		expect(createCardComment).toHaveBeenCalledWith(3, 42, "On it");
	});

	it("refetches the thread when another notification on the same card opens", async () => {
		listCardComments
			.mockResolvedValueOnce({ comments: [threadComment(1, "first")] })
			.mockResolvedValueOnce({
				comments: [threadComment(1, "first"), threadComment(2, "second")],
			});
		const older = makeNotification({
			id: 1,
			type: "commented",
			title: "Sinta commented on 'Fix bug'",
			readAt: "2026-06-29T11:00:00Z",
		});
		const newer = makeNotification({
			id: 2,
			type: "replied",
			title: "Sinta replied on 'Fix bug'",
			readAt: "2026-06-29T11:00:00Z",
		});
		const detail = open([newer, older], "Sinta mengomentari “Fix bug”");
		await within(detail).findByText("first");
		fireEvent.click(
			within(screen.getByRole("tabpanel")).getByRole("button", {
				name: "Sinta membalas di “Fix bug”",
			}),
		);
		await within(screen.getByTestId("inbox-detail")).findByText("second");
	});

	it("refetches the open thread when the workspace sees new activity", async () => {
		listCardComments
			.mockResolvedValueOnce({ comments: [threadComment(1, "first")] })
			.mockResolvedValueOnce({
				comments: [threadComment(1, "first"), threadComment(2, "a reply")],
			});
		const n = makeNotification({
			id: 1,
			type: "mentioned",
			title: "Sinta mentioned you on 'Fix bug'",
			readAt: "2026-06-29T11:00:00Z",
		});
		const detail = open([n], "Sinta menyebutmu di “Fix bug”");
		await within(detail).findByText("first");
		boardState.refreshTick = 1;
		mockUseNotificationsContext.mockReturnValue({
			...baseCtx,
			notifications: [{ ...n }],
		});
		rerenderPage();
		await within(screen.getByTestId("inbox-detail")).findByText("a reply");
		expect(listCardComments).toHaveBeenCalledTimes(2);
	});

	it("shows no thread for other notification types", () => {
		const detail = open(
			[makeNotification({ id: 1, readAt: "2026-06-29T11:00:00Z" })],
			"Bob menugaskan “Fix bug” kepadamu",
		);
		expect(within(detail).queryByRole("region", { name: "Comments" })).toBe(
			null,
		);
		expect(listCardComments).not.toHaveBeenCalled();
	});

	it("shows no thread when the card is gone or missing", () => {
		const detail = open(
			[
				makeNotification({
					id: 1,
					type: "replied",
					title: "Sinta replied on 'Old card'",
					sourceDeleted: true,
					readAt: "2026-06-29T11:00:00Z",
				}),
				makeNotification({
					id: 2,
					type: "mentioned",
					title: "Sinta mentioned you",
					cardId: null,
					readAt: "2026-06-29T11:00:00Z",
				}),
			],
			"Sinta membalas di “Old card”",
		);
		expect(within(detail).queryByRole("region", { name: "Comments" })).toBe(
			null,
		);
		fireEvent.click(
			within(screen.getByRole("tabpanel")).getByRole("button", {
				name: "Sinta mentioned you",
			}),
		);
		expect(
			within(screen.getByTestId("inbox-detail")).queryByRole("region", {
				name: "Comments",
			}),
		).toBe(null);
		expect(listCardComments).not.toHaveBeenCalled();
	});
});
