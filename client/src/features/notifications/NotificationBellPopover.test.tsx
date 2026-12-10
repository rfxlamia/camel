// @vitest-environment jsdom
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
import type { AppNotification } from "../../types";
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
	return { ...actual, useBoard: () => ({ columns: null }) };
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
	return <div data-testid="pathname">{useLocation().pathname}</div>;
}

function renderHeader(path: string) {
	return render(
		<MemoryRouter initialEntries={[path]}>
			<NotificationsProvider>
				<AppHeader onOpenMenu={() => undefined} />
				<LocationProbe />
			</NotificationsProvider>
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
		expect(all.getAttribute("aria-controls")).toBe("inbox-filter-panel");
		expect(
			within(panel).getByRole("tabpanel").getAttribute("aria-labelledby"),
		).toBe("bell-tab-all");
		expect(within(panel).getByRole("tabpanel").id).toBe("inbox-filter-panel");
		expect(panel.contains(document.activeElement)).toBe(true);
		expect(bell().getAttribute("aria-expanded")).toBe("true");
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
			"bg-white",
			"rounded-xl",
			"shadow-lg",
			"overflow-y-auto",
			"w-[360px]",
		]) {
			expect(classes).toContain(name);
		}
		expect(bell().className).toContain("focus-visible:outline-primary-600");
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

		fireEvent.click(within(panel).getByRole("button", { name: "Coba lagi" }));

		await within(panel).findByRole("button", { name: "Assignment 5" });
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
});
