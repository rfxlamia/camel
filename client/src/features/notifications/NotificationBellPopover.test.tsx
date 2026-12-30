import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../api";
import AppHeader from "../../layout/AppHeader";
import Toast from "../../shared/Toast";
import { ToastProvider, useToastState } from "../../shared/ToastContext";
import { isOverPage } from "../../shared/taskLink";
import type { AppNotification, CardAttachment } from "../../types";
import { NotificationsProvider } from "./NotificationsContext";

const { mockUseWorkspace } = vi.hoisted(() => ({ mockUseWorkspace: vi.fn() }));

vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => mockUseWorkspace(),
}));
vi.mock("../../shared/PresenceContext", () => ({
	usePresence: () => ({ presence: [] }),
}));
vi.mock("../focus", async (importOriginal) => {
	const actual = await importOriginal<typeof import("../focus")>();
	return {
		...actual,
		useFocusSession: () => ({ session: null, loading: false }),
	};
});
vi.mock("../board", async (importOriginal) => {
	const actual = await importOriginal<typeof import("../board")>();
	return { ...actual, useBoard: () => ({ columns: null, refreshTick: 0 }) };
});
vi.mock("../starred", async (importOriginal) => {
	const actual = await importOriginal<typeof import("../starred")>();
	return { ...actual, StarButton: () => null };
});

class MockEventSource {
	static instances: MockEventSource[] = [];

	close = vi.fn();
	private listeners = new Map<string, Array<(e: MessageEvent) => void>>();

	constructor() {
		MockEventSource.instances.push(this);
	}

	addEventListener(type: string, handler: (e: MessageEvent) => void) {
		const list = this.listeners.get(type) ?? [];
		list.push(handler);
		this.listeners.set(type, list);
	}

	removeEventListener(type: string, handler: (e: MessageEvent) => void) {
		this.listeners.set(
			type,
			(this.listeners.get(type) ?? []).filter((entry) => entry !== handler),
		);
	}

	emit(type: string, data: unknown) {
		const event = { data: JSON.stringify(data) } as MessageEvent;
		for (const handler of this.listeners.get(type) ?? []) {
			handler(event);
		}
	}

	static latest() {
		return MockEventSource.instances[MockEventSource.instances.length - 1];
	}
}

vi.stubGlobal("EventSource", MockEventSource);

function notification(id: number): AppNotification {
	return {
		id,
		type: "card_assigned",
		title: `Assignment ${id}`,
		body: null,
		cardId: id,
		actorId: null,
		readAt: null,
		sourceDeleted: false,
		createdAt: "2026-12-09T10:00:00Z",
	};
}

function mockList(notifications: AppNotification[], unreadCount: number) {
	return vi
		.spyOn(api, "getNotifications")
		.mockResolvedValue({ notifications, unreadCount, nextCursor: null });
}

function LocationProbe() {
	const { pathname, search, state } = useLocation();
	return (
		<div data-testid="pathname" data-over-page={isOverPage(state)}>
			{pathname + search}
		</div>
	);
}

/** Renders the toast like AppLayout does, and marks when there is none. */
function ToastProbe() {
	const toast = useToastState();
	if (!toast) return <span data-testid="no-toast" />;
	return <Toast message={toast.message} type={toast.type} />;
}

function renderHeader(path: string) {
	return render(
		<MemoryRouter initialEntries={[path]}>
			<ToastProvider>
				<NotificationsProvider>
					<AppHeader onOpenMenu={() => undefined} />
					<LocationProbe />
				</NotificationsProvider>
				<ToastProbe />
			</ToastProvider>
		</MemoryRouter>,
	);
}

const bell = () =>
	within(screen.getByRole("banner")).getByRole("button", {
		name: /^(Inbox|Notifikasi)/,
	});
const dialog = () => screen.queryByRole("dialog", { name: "Notifikasi" });
const pathname = () => screen.getByTestId("pathname").textContent;
const openPanel = () => {
	fireEvent.click(bell());
	return screen.getByRole("dialog", { name: "Notifikasi" });
};
/** Waits until the first fetch has settled into the provider. */
const loaded = (unread: number) =>
	waitFor(() => expect(bell().textContent).toBe(String(unread)));

beforeEach(() => {
	MockEventSource.instances = [];
	mockUseWorkspace.mockReturnValue({
		user: null,
		activeWorkspace: null,
		activeWorkspaceId: 3,
	});
	mockList([notification(1), notification(2)], 2);
	vi.spyOn(api, "markNotificationAsRead")
		.mockClear()
		.mockResolvedValue(undefined as never);
});

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

describe("NotificationBellPopover", () => {
	it("bell.opens the dialog on Semua without navigating", async () => {
		renderHeader("/my-work");
		await waitFor(() => expect(api.getNotifications).toHaveBeenCalled());

		fireEvent.click(bell());

		expect(pathname()).toBe("/my-work");
		const panel = screen.getByRole("dialog", { name: "Notifikasi" });
		const all = within(panel).getByRole("tab", { name: /^Semua/ });
		expect(all.id).toBe("bell-tab-all");
		expect(all.getAttribute("aria-controls")).toBe("bell-filter-panel");
		expect(
			within(panel).getByRole("tabpanel").getAttribute("aria-labelledby"),
		).toBe("bell-tab-all");
		expect(within(panel).getByRole("tabpanel").id).toBe("bell-filter-panel");
		expect(panel.contains(document.activeElement)).toBe(true);
		expect(bell().getAttribute("aria-expanded")).toBe("true");
		expect(within(panel).getByRole("tablist").className).toContain(
			"flex-nowrap",
		);
	});

	it("bell.closes the dialog and returns focus to the bell", async () => {
		renderHeader("/board");
		await loaded(2);
		fireEvent.click(bell());
		expect(dialog()).not.toBeNull();

		fireEvent.click(bell());

		expect(dialog()).toBeNull();
		expect(pathname()).toBe("/board");
		expect(document.activeElement).toBe(bell());
		expect(bell().getAttribute("aria-expanded")).toBe("false");
	});

	it("bell.escape closes in the bubble phase and returns focus", async () => {
		renderHeader("/board");
		await loaded(2);
		fireEvent.click(bell());
		const tab = screen.getByRole("tab", { name: /^Semua/ });

		// A control inside the panel that consumes Escape keeps the panel open.
		const consume = (event: Event) => event.stopPropagation();
		tab.addEventListener("keydown", consume);
		fireEvent.keyDown(tab, { key: "Escape" });
		expect(dialog()).not.toBeNull();

		tab.removeEventListener("keydown", consume);
		fireEvent.keyDown(tab, { key: "Escape" });
		expect(dialog()).toBeNull();
		expect(pathname()).toBe("/board");
		expect(document.activeElement).toBe(bell());
	});

	it("badge.cap names the unread count and caps the badge at 9+", async () => {
		mockList([notification(1)], 12);
		renderHeader("/board");
		await waitFor(() => expect(bell().textContent).toBe("9+"));
		expect(bell().getAttribute("aria-label")).toBe(
			"Notifikasi, 12 belum dibaca",
		);
		expect(bell().getAttribute("aria-current")).toBeNull();

		cleanup();
		const read = { ...notification(1), readAt: "2026-12-09T11:00:00Z" };
		const fetch = mockList([read], 0);
		fetch.mockClear();
		renderHeader("/board");
		await act(async () => {
			await fetch.mock.results[0]?.value;
		});

		expect(fetch).toHaveBeenCalledTimes(1);
		expect(bell().getAttribute("aria-label")).toBe("Notifikasi");
		expect(bell().textContent).toBe("");
	});

	it("live.create adds the new row to the open list and the count", async () => {
		renderHeader("/my-work");
		await loaded(2);
		fireEvent.click(bell());

		act(() => {
			MockEventSource.latest()?.emit("notification.created", notification(99));
		});

		const panel = screen.getByRole("dialog", { name: "Notifikasi" });
		const rows = [...panel.querySelectorAll("[data-id]")];
		expect(rows.map((row) => row.getAttribute("data-id"))).toEqual([
			"99",
			"1",
			"2",
		]);
		expect(bell().getAttribute("aria-label")).toBe(
			"Notifikasi, 3 belum dibaca",
		);
	});

	it("no.workspace leaves the dialog closed", () => {
		mockUseWorkspace.mockReturnValue({
			user: null,
			activeWorkspace: null,
			activeWorkspaceId: null,
		});
		renderHeader("/my-work");

		fireEvent.click(bell());

		expect(dialog()).toBeNull();
		expect(pathname()).toBe("/my-work");
		expect(bell().getAttribute("aria-expanded")).toBe("false");
		expect(api.getNotifications).not.toHaveBeenCalled();
	});

	it("panel.brand uses the opaque scrolling popover surface", async () => {
		mockList([notification(1)], 1);
		renderHeader("/my-work");
		await loaded(1);
		fireEvent.click(bell());

		const panel = screen.getByRole("dialog", { name: "Notifikasi" });
		const classes = panel.className.split(" ");
		for (const name of [
			"bg-elevated",
			"rounded-xl",
			"shadow-lg",
			"overflow-y-auto",
			"w-fit",
			"max-w-[min(360px,calc(100vw-16px))]",
		]) {
			expect(classes).toContain(name);
		}
		expect(bell().className).toContain("focus-visible:outline-focus");
	});

	it("load.failure shows the alert and retries into the list", async () => {
		const fetch = vi
			.spyOn(api, "getNotifications")
			.mockRejectedValueOnce(new Error("offline"))
			.mockResolvedValueOnce({
				notifications: [notification(5)],
				unreadCount: 1,
				nextCursor: null,
			});
		fetch.mockClear();
		renderHeader("/my-work");
		const panel = openPanel();

		const alert = await within(panel).findByRole("alert");
		expect(alert.textContent).toBe(
			"Notifikasi gagal dimuat. Periksa koneksi dan coba lagi.",
		);

		const retry = within(panel).getByRole("button", { name: "Coba lagi" });
		retry.focus();
		fireEvent.click(retry);

		await within(panel).findByRole("button", { name: "Assignment 5" });
		await waitFor(() =>
			expect(document.activeElement).toBe(within(panel).getByRole("tabpanel")),
		);
		expect(within(panel).queryByRole("alert")).toBeNull();
		expect(fetch).toHaveBeenCalledTimes(2);
	});

	it("first.skeleton shows placeholders while the first load is pending", () => {
		vi.spyOn(api, "getNotifications").mockReturnValue(new Promise(() => {}));
		renderHeader("/my-work");

		const panel = openPanel();

		expect(
			within(panel).getByRole("status", { name: "Loading notifications" }),
		).not.toBeNull();
		expect(within(panel).queryByRole("alert")).toBeNull();
	});

	it("empty.board shows the empty inbox and its action leaves for the board", async () => {
		mockList([], 0);
		renderHeader("/my-work");
		const panel = openPanel();
		await within(panel).findByText("Inbox kamu kosong");

		fireEvent.click(within(panel).getByRole("button", { name: "Buka board" }));

		expect(pathname()).toBe("/board");
		expect(dialog()).toBeNull();
	});

	it("filter.empty shows the unread copy when everything is read", async () => {
		const readAt = "2026-12-09T11:00:00Z";
		mockList(
			[
				{ ...notification(1), readAt },
				{ ...notification(2), readAt },
			],
			0,
		);
		renderHeader("/my-work");
		const panel = openPanel();
		await within(panel).findByRole("button", { name: "Assignment 1" });

		fireEvent.click(within(panel).getByRole("tab", { name: /^Belum dibaca/ }));

		expect(
			within(panel).getByText("Tidak ada yang belum dibaca"),
		).not.toBeNull();
	});

	it("load.more.next asks for the page after the cursor", async () => {
		const fetch = vi
			.spyOn(api, "getNotifications")
			.mockResolvedValueOnce({
				notifications: [notification(11)],
				unreadCount: 2,
				nextCursor: 10,
			})
			.mockResolvedValueOnce({
				notifications: [notification(9)],
				unreadCount: 2,
				nextCursor: null,
			});
		fetch.mockClear();
		renderHeader("/my-work");
		const panel = openPanel();
		await within(panel).findByRole("button", { name: "Assignment 11" });
		expect(within(panel).queryByRole("alert")).toBeNull();

		fireEvent.click(within(panel).getByRole("button", { name: "Muat lagi" }));

		await within(panel).findByRole("button", { name: "Assignment 9" });
		expect(fetch).toHaveBeenLastCalledWith(3, { cursor: 10, limit: 50 });
		expect(
			within(panel).queryByRole("button", { name: "Muat lagi" }),
		).toBeNull();
	});

	it("load.more.error reports the failed older page and offers a retry", async () => {
		const fetch = vi
			.spyOn(api, "getNotifications")
			.mockResolvedValueOnce({
				notifications: [notification(11)],
				unreadCount: 1,
				nextCursor: 10,
			})
			.mockRejectedValueOnce(new Error("offline"));
		fetch.mockClear();
		renderHeader("/my-work");
		const panel = openPanel();
		await within(panel).findByRole("button", { name: "Assignment 11" });
		expect(within(panel).queryByRole("alert")).toBeNull();

		fireEvent.click(within(panel).getByRole("button", { name: "Muat lagi" }));

		const alert = await within(panel).findByRole("alert");
		expect(alert.textContent).toBe("Notifikasi lama gagal dimuat. Coba lagi.");
		fetch.mockResolvedValueOnce({
			notifications: [notification(9)],
			unreadCount: 1,
			nextCursor: null,
		});
		fireEvent.click(within(panel).getByRole("button", { name: "Coba lagi" }));

		await within(panel).findByRole("button", { name: "Assignment 9" });
		expect(fetch).toHaveBeenLastCalledWith(3, { cursor: 10, limit: 50 });
		expect(within(panel).queryByRole("alert")).toBeNull();
	});

	it("day.groups puts rows under their day headings", async () => {
		mockList(
			[
				{ ...notification(1), createdAt: new Date().toISOString() },
				{
					...notification(2),
					createdAt: new Date(Date.now() - 3 * 86_400_000).toISOString(),
				},
			],
			2,
		);
		renderHeader("/my-work");
		const panel = openPanel();
		await within(panel).findByRole("button", { name: "Assignment 1" });

		expect(
			within(panel).getByRole("heading", { name: "Hari ini" }),
		).not.toBeNull();
		expect(
			within(panel).getByRole("heading", { name: "Sebelumnya" }),
		).not.toBeNull();
	});

	it("empty.stay closes the dialog when already on the board", async () => {
		mockList([], 0);
		renderHeader("/board");
		const panel = openPanel();
		await within(panel).findByText("Inbox kamu kosong");

		fireEvent.click(within(panel).getByRole("button", { name: "Buka board" }));

		expect(pathname()).toBe("/board");
		expect(dialog()).toBeNull();
	});

	const mention: AppNotification = {
		...notification(15),
		type: "mentioned",
		cardId: 4,
	};
	const welcome: AppNotification = {
		...notification(30),
		type: "welcome",
		cardId: null,
	};
	const mockThread = (
		body: string,
		attachments: CardAttachment[] = [],
		members: Awaited<
			ReturnType<typeof api.getWorkspaceMembers>
		>["members"] = [],
	) => {
		vi.spyOn(api, "getWorkspaceMembers").mockResolvedValue({ members });
		return vi.spyOn(api, "listCardComments").mockResolvedValue({
			comments: [
				{
					id: 1,
					cardId: 4,
					body,
					author: { id: 8, username: "budi", displayName: "Budi" },
					attachments,
					createdAt: "2026-12-09T10:00:00Z",
				},
			],
		});
	};
	/** Opens detail for notification 42 from the Belum dibaca filter. */
	const openUnreadDetail = async () => {
		mockList([notification(42)], 1);
		renderHeader("/my-work");
		const panel = openPanel();
		await row(panel, 42);
		fireEvent.click(within(panel).getByRole("tab", { name: /^Belum dibaca/ }));
		const unread = await row(panel, 42);
		await act(async () => {
			fireEvent.click(unread);
		});
		return panel;
	};
	const expectFreshPanel = async () => {
		const panel = openPanel();
		expect(
			within(panel)
				.getByRole("tab", { name: /^Semua/ })
				.getAttribute("aria-selected"),
		).toBe("true");
		expect(within(panel).queryByTestId("inbox-detail")).toBeNull();
		expect((await row(panel, 42)).getAttribute("aria-current")).toBeNull();
	};
	const row = (panel: HTMLElement, id: number) =>
		within(panel).findByRole("button", { name: `Assignment ${id}` });

	it("unread.detail replaces the list and marks the row read", async () => {
		mockList([{ ...notification(42), cardId: 7 }], 2);
		renderHeader("/my-work");
		const panel = openPanel();

		fireEvent.click(await row(panel, 42));

		expect(within(panel).queryByRole("tablist")).toBeNull();
		expect(
			within(panel).getByRole("heading", { name: "Assignment 42" }),
		).not.toBeNull();
		expect(
			within(panel).getByRole("button", { name: "Buka kartu" }),
		).not.toBeNull();
		const back = within(panel).getByRole("button", { name: "Kembali" });
		expect(back.className.split(" ")).not.toContain("md:hidden");
		expect(document.activeElement).toBe(
			within(panel).getByRole("heading", { name: "Assignment 42" }),
		);
		expect(api.markNotificationAsRead).toHaveBeenCalledWith(3, 42);
		expect(bell().textContent).toBe("1");
	});

	it("deleted.source shows the gone notice and leaves the row unread", async () => {
		mockList([{ ...notification(9), cardId: 7, sourceDeleted: true }], 2);
		renderHeader("/my-work");
		const panel = openPanel();

		fireEvent.click(await row(panel, 9));

		expect(within(panel).getByTestId("inbox-detail")).not.toBeNull();
		expect(
			within(panel).getByText("Kartu sudah tidak tersedia"),
		).not.toBeNull();
		expect(
			within(panel).queryByRole("button", { name: "Buka kartu" }),
		).toBeNull();
		expect(api.markNotificationAsRead).not.toHaveBeenCalled();
		expect(bell().textContent).toBe("2");
	});

	it("mention.thread shows the card's comments in the dialog", async () => {
		mockList([mention], 1);
		const comments = mockThread("@ayu can you check this?");
		renderHeader("/my-work");
		const panel = openPanel();

		fireEvent.click(await row(panel, 15));

		expect(
			await within(panel).findByText("@ayu can you check this?"),
		).not.toBeNull();
		expect(comments).toHaveBeenCalledWith(3, 4);
	});

	it("markread.fails falls back to the skeleton and then the load alert", async () => {
		let rejectRetry: (reason: Error) => void = () => undefined;
		const fetch = vi
			.spyOn(api, "getNotifications")
			.mockResolvedValueOnce({
				notifications: [notification(42)],
				unreadCount: 1,
				nextCursor: null,
			})
			.mockReturnValueOnce(
				new Promise((_, reject) => {
					rejectRetry = reject;
				}),
			);
		fetch.mockClear();
		vi.mocked(api.markNotificationAsRead).mockRejectedValue(
			new Error("offline"),
		);
		renderHeader("/my-work");
		const panel = openPanel();

		fireEvent.click(await row(panel, 42));

		expect(
			await within(panel).findByRole("status", {
				name: "Loading notifications",
			}),
		).not.toBeNull();
		expect(within(panel).queryByTestId("inbox-detail")).toBeNull();
		expect(fetch).toHaveBeenCalledTimes(2);

		await act(async () => rejectRetry(new Error("offline")));

		expect(within(panel).getByRole("alert").textContent).toBe(
			"Notifikasi gagal dimuat. Periksa koneksi dan coba lagi.",
		);
		expect(screen.getByTestId("no-toast")).not.toBeNull();
	});

	it("back.row returns to the same filter and focuses the opened row", async () => {
		mockList([notification(1), mention], 2);
		mockThread("hello");
		renderHeader("/my-work");
		const panel = openPanel();
		await row(panel, 1);
		fireEvent.click(within(panel).getByRole("tab", { name: /^Sebutan/ }));
		fireEvent.click(await row(panel, 15));

		fireEvent.click(within(panel).getByRole("button", { name: "Kembali" }));

		expect(
			within(panel)
				.getByRole("tab", { name: /^Sebutan/ })
				.getAttribute("aria-selected"),
		).toBe("true");
		expect(document.activeElement?.getAttribute("data-id")).toBe("15");
	});

	it("back.empty focuses the list when the opened row has left the filter", async () => {
		mockList([notification(42)], 1);
		renderHeader("/my-work");
		const panel = openPanel();
		await row(panel, 42);
		fireEvent.click(within(panel).getByRole("tab", { name: /^Belum dibaca/ }));
		const unread = await row(panel, 42);
		await act(async () => {
			fireEvent.click(unread);
		});

		fireEvent.click(within(panel).getByRole("button", { name: "Kembali" }));

		expect(
			within(panel).getByText("Tidak ada yang belum dibaca"),
		).not.toBeNull();
		expect(document.activeElement).toBe(within(panel).getByRole("tabpanel"));
	});

	it("opens the task of a comment over the page (#600)", async () => {
		mockList([{ ...notification(43), cardId: 7, taskKey: "CA-7" }], 1);
		renderHeader("/projects/9?view=planning");
		const panel = openPanel();
		fireEvent.click(await row(panel, 43));
		expect(within(panel).queryByRole("button", { name: "Buka kartu" })).toBe(
			null,
		);
		fireEvent.click(within(panel).getByRole("link", { name: "Buka task" }));
		expect(pathname()).toBe("/projects/9?view=planning&task=CA-7");
		expect(dialog()).toBeNull();
	});

	it("open.card goes to the card route and closes the dialog", async () => {
		mockList([{ ...notification(42), cardId: 7 }], 1);
		renderHeader("/tracker");
		const panel = openPanel();
		fireEvent.click(await row(panel, 42));

		fireEvent.click(within(panel).getByRole("button", { name: "Buka kartu" }));

		expect(pathname()).toBe("/board/card/7");
		expect(dialog()).toBeNull();
	});

	it.each([
		["/board", "true"],
		["/my-work", "false"],
	])("open.card from %s notes whether the Board is below (#630)", async (from, over) => {
		mockList([{ ...notification(42), cardId: 7 }], 1);
		renderHeader(from);
		const panel = openPanel();
		fireEvent.click(await row(panel, 42));
		fireEvent.click(within(panel).getByRole("button", { name: "Buka kartu" }));
		expect(pathname()).toBe("/board/card/7");
		expect(screen.getByTestId("pathname").dataset.overPage).toBe(over);
	});

	it("welcome.board closes the dialog on the way to the board", async () => {
		mockList([welcome], 1);
		renderHeader("/my-work");
		const panel = openPanel();
		await loaded(1);
		fireEvent.click(panel.querySelector('[data-id="30"]') as HTMLElement);

		fireEvent.click(within(panel).getByRole("link", { name: "Buka board" }));

		expect(pathname()).toBe("/board");
		expect(dialog()).toBeNull();
	});

	it("sprint.planning opens the project's Planning and closes the dialog (#409)", async () => {
		mockList(
			[
				{
					...notification(31),
					type: "sprint_changed",
					title: "Budi changed Sprint 4: 1 task added",
					cardId: null,
					projectId: 9,
				},
			],
			1,
		);
		renderHeader("/my-work");
		const panel = openPanel();
		await loaded(1);
		fireEvent.click(panel.querySelector('[data-id="31"]') as HTMLElement);
		expect(
			within(panel).getByRole("heading", {
				name: "Budi mengubah Sprint 4: 1 task ditambahkan",
			}),
		).toBeTruthy();
		const link = within(panel).getByRole("link", { name: "Buka perencanaan" });
		expect(link.getAttribute("href")).toBe("/projects/9?view=planning");
		fireEvent.click(link);
		expect(pathname()).toBe("/projects/9?view=planning");
		expect(dialog()).toBeNull();
	});

	it("a request for an estimate opens its Task and closes the dialog (#410)", async () => {
		mockList(
			[
				{
					...notification(33),
					type: "estimate_request",
					title: "Maya asked for your estimate",
					body: "Copy, by 28 Dec 2026",
					taskKey: "CA-4",
				},
			],
			1,
		);
		renderHeader("/my-work");
		const panel = openPanel();
		await loaded(1);
		const row = panel.querySelector('[data-id="33"]') as HTMLElement;
		expect(row.textContent).toContain("Copy, paling lambat 28 Des 2026");
		fireEvent.click(row);
		within(panel).getByText("Copy, paling lambat 28 Des 2026");
		expect(within(panel).queryByRole("button", { name: /Buka kartu/ })).toBe(
			null,
		);
		// Only the link closes the dialog.
		fireEvent.click(within(panel).getByRole("heading", { level: 2 }));
		expect(dialog()).not.toBeNull();
		const link = within(panel).getByRole("link", { name: "Buka task" });
		expect(link.getAttribute("href")).toBe("/my-work?task=CA-4");
		fireEvent.click(link);
		expect(pathname()).toBe("/my-work?task=CA-4");
		expect(dialog()).toBeNull();
	});

	it("a sprint reminder opens the project's Planning too (#409)", async () => {
		mockList(
			[
				{
					...notification(32),
					type: "sprint_reminder",
					title: "Sprint 4 ends today",
					cardId: null,
					projectId: 9,
				},
			],
			1,
		);
		renderHeader("/my-work");
		const panel = openPanel();
		await loaded(1);
		fireEvent.click(panel.querySelector('[data-id="32"]') as HTMLElement);
		const link = within(panel).getByRole("link", { name: "Buka perencanaan" });
		expect(link.getAttribute("href")).toBe("/projects/9?view=planning");
		fireEvent.click(link);
		expect(pathname()).toBe("/projects/9?view=planning");
		expect(dialog()).toBeNull();
	});

	it("mention.escape closes the mention list first and the dialog second", async () => {
		mockList([mention], 1);
		mockThread(
			"",
			[],
			[
				{
					userId: 1,
					username: "sinta",
					displayName: "Sinta Dewi",
					role: "member",
				},
			],
		).mockResolvedValue({ comments: [] });
		const members = vi.mocked(api.getWorkspaceMembers);
		members.mockClear();
		renderHeader("/my-work");
		const panel = openPanel();
		fireEvent.click(await row(panel, 15));
		const box = (await within(panel).findByLabelText(
			"Write a comment",
		)) as HTMLTextAreaElement;
		await act(async () => {
			await members.mock.results[0]?.value;
		});

		fireEvent.change(box, { target: { value: "@" } });
		expect(
			within(panel).getByRole("listbox", { name: "Mention someone" }),
		).not.toBeNull();

		fireEvent.keyDown(box, { key: "Escape" });

		expect(within(panel).queryByRole("listbox")).toBeNull();
		expect(dialog()).not.toBeNull();
		expect(box.value).toBe("@");

		fireEvent.keyDown(box, { key: "Escape" });

		expect(dialog()).toBeNull();
		expect(pathname()).toBe("/my-work");
	});

	it("detail.stays after the open row is marked read on Belum dibaca", async () => {
		mockList([notification(42)], 1);
		renderHeader("/my-work");
		const panel = openPanel();
		await row(panel, 42);
		fireEvent.click(within(panel).getByRole("tab", { name: /^Belum dibaca/ }));
		const unread = await row(panel, 42);

		await act(async () => {
			fireEvent.click(unread);
		});

		expect(api.markNotificationAsRead).toHaveBeenCalledWith(3, 42);
		expect(within(panel).getByText("Dibaca")).not.toBeNull();
		expect(within(panel).getByTestId("inbox-detail")).not.toBeNull();
	});

	it("snapshot.missing returns to the list when the open id is gone", async () => {
		const fetch = vi
			.spyOn(api, "getNotifications")
			.mockResolvedValueOnce({
				notifications: [notification(42)],
				unreadCount: 1,
				nextCursor: null,
			})
			.mockResolvedValueOnce({
				notifications: [notification(43)],
				unreadCount: 1,
				nextCursor: null,
			});
		fetch.mockClear();
		vi.mocked(api.markNotificationAsRead).mockRejectedValue(
			new Error("offline"),
		);
		renderHeader("/my-work");
		const panel = openPanel();

		fireEvent.click(await row(panel, 42));

		expect(await row(panel, 43)).not.toBeNull();
		expect(within(panel).queryByTestId("inbox-detail")).toBeNull();
		expect(within(panel).queryByText("Assignment 42")).toBeNull();
		expect(within(panel).queryByText("Inbox kamu kosong")).toBeNull();
		expect(fetch).toHaveBeenCalledTimes(2);
	});

	it("reopen.resets the filter and selection after Escape", async () => {
		const panel = await openUnreadDetail();
		expect(within(panel).getByTestId("inbox-detail")).not.toBeNull();

		fireEvent.keyDown(document.activeElement as Element, { key: "Escape" });

		expect(dialog()).toBeNull();
		expect(document.activeElement).toBe(bell());
		await expectFreshPanel();
	});

	it("read.skip opens an already read row without marking it again", async () => {
		mockList([{ ...notification(42), readAt: "2026-12-09T11:00:00Z" }], 0);
		renderHeader("/my-work");
		const panel = openPanel();

		fireEvent.click(await row(panel, 42));

		expect(within(panel).getByTestId("inbox-detail")).not.toBeNull();
		expect(api.markNotificationAsRead).not.toHaveBeenCalled();
	});

	it("welcome.stay closes the dialog when the path does not change", async () => {
		mockList([welcome], 1);
		renderHeader("/board");
		const panel = openPanel();
		await loaded(1);
		fireEvent.click(panel.querySelector('[data-id="30"]') as HTMLElement);

		fireEvent.click(within(panel).getByRole("link", { name: "Buka board" }));

		expect(pathname()).toBe("/board");
		expect(dialog()).toBeNull();
	});

	it("attachment.stay keeps the dialog open on a comment image link", async () => {
		mockList([mention], 1);
		mockThread("see this", [
			{
				id: 5,
				thumbnailUrl: "/thumb.png",
				originalUrl: "/original.png",
				downloadUrl: "/download.png",
				mimeType: "image/png",
				createdAt: "2026-12-09T10:00:00Z",
			},
		]);
		renderHeader("/my-work");
		const panel = openPanel();
		fireEvent.click(await row(panel, 15));
		const link = (
			await within(panel).findByRole("img", { name: "Image 1 from Budi" })
		).closest("a") as HTMLAnchorElement;
		expect(link.getAttribute("target")).toBe("_blank");

		fireEvent.click(link);

		expect(dialog()).not.toBeNull();
	});

	it("reopen.bell resets the filter and selection after a second press", async () => {
		await openUnreadDetail();

		fireEvent.mouseDown(bell());
		fireEvent.click(bell());

		expect(dialog()).toBeNull();
		expect(document.activeElement).toBe(bell());
		await expectFreshPanel();
	});
});

describe("NotificationBellPopover language (#253)", () => {
	it("marks the Indonesian dialog as lang id", async () => {
		renderHeader("/my-work");
		await waitFor(() => expect(api.getNotifications).toHaveBeenCalled());
		expect(openPanel().getAttribute("lang")).toBe("id");
	});
});
