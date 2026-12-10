// @vitest-environment jsdom
// Dismiss and the shared inbox snapshot: the real popover and the real
// InboxPage under one NotificationsProvider and one MemoryRouter.
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../api";
import { KANBAN_NAV } from "../../layout/sidebar/navItems";
import InboxPage from "../../pages/InboxPage";
import type { AppNotification } from "../../types";
import NotificationBellPopover from "./NotificationBellPopover";
import { NotificationsProvider } from "./NotificationsContext";

const { workspace } = vi.hoisted(() => ({
	workspace: { activeWorkspaceId: 3 as number | null },
}));

vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({
		user: null,
		activeWorkspace: null,
		activeWorkspaceId: workspace.activeWorkspaceId,
	}),
}));
vi.mock("../board", async (importOriginal) => {
	const actual = await importOriginal<typeof import("../board")>();
	return { ...actual, useBoard: () => ({ refreshTick: 0 }) };
});

class StubEventSource {
	addEventListener() {}
	removeEventListener() {}
	close() {}
}

vi.stubGlobal("EventSource", StubEventSource);

const inboxNav = KANBAN_NAV.filter((item) => item.label === "Inbox");

function notification(
	id: number,
	overrides: Partial<AppNotification> = {},
): AppNotification {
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
		...overrides,
	};
}

function mockList(notifications: AppNotification[]) {
	return vi.spyOn(api, "getNotifications").mockResolvedValue({
		notifications,
		unreadCount: notifications.filter((n) => n.readAt === null).length,
		nextCursor: null,
	});
}

const mention = notification(15, { type: "mentioned", cardId: 4 });

/** Doubles for a mention detail: mark-read, the thread, and one member. */
function mockThread() {
	vi.spyOn(api, "markNotificationAsRead").mockResolvedValue(undefined as never);
	vi.spyOn(api, "listCardComments").mockResolvedValue({ comments: [] });
	return vi.spyOn(api, "getWorkspaceMembers").mockResolvedValue({
		members: [
			{
				userId: 1,
				username: "sinta",
				displayName: "Sinta Dewi",
				role: "member",
			},
		],
	});
}

/** Opens the mention's detail and waits for its composer and members. */
async function openComposer(
	panel: HTMLElement,
	members: ReturnType<typeof mockThread>,
) {
	const opened = await row(panel, 15);
	await act(async () => {
		fireEvent.click(opened);
	});
	const box = await within(panel).findByLabelText("Write a comment");
	await act(async () => {
		await members.mock.results[0]?.value;
	});
	return box as HTMLTextAreaElement;
}

/** Opens detail for notification 42 from the Belum dibaca filter. */
async function openUnreadDetail() {
	await loaded(1);
	const panel = openPanel();
	fireEvent.click(within(panel).getByRole("tab", { name: /^Belum dibaca/ }));
	const unread = await row(panel, 42);
	await act(async () => {
		fireEvent.click(unread);
	});
	expect(within(panel).getByTestId("inbox-detail")).not.toBeNull();
}

function LocationProbe() {
	return <div data-testid="pathname">{useLocation().pathname}</div>;
}

function Harness({ path }: { path: string }) {
	return (
		<MemoryRouter initialEntries={[path]}>
			<NotificationsProvider>
				<NotificationBellPopover />
				{inboxNav.map((item) => (
					<Link key={item.to} to={item.to}>
						{item.label}
					</Link>
				))}
				<Routes>
					<Route path="/inbox" element={<InboxPage />} />
					<Route path="*" element={null} />
				</Routes>
				<LocationProbe />
			</NotificationsProvider>
		</MemoryRouter>
	);
}

const bell = () => screen.getByRole("button", { name: /^Notifikasi/ });
const dialog = () => screen.queryByRole("dialog", { name: "Notifikasi" });
const pathname = () => screen.getByTestId("pathname").textContent;
const openPanel = () => {
	fireEvent.click(bell());
	return screen.getByRole("dialog", { name: "Notifikasi" });
};
/** Waits until the first fetch has settled into the provider. */
const loaded = (unread: number) =>
	waitFor(() => expect(bell().textContent).toBe(String(unread)));
/** The mock is read on render, so a rerender is what a switch looks like. */
const switchWorkspace = async (
	view: ReturnType<typeof render>,
	id: number | null,
) => {
	workspace.activeWorkspaceId = id;
	await act(async () => {
		view.rerender(<Harness path="/my-work" />);
	});
};
const pageList = () => screen.getByTestId("inbox-list");
const row = (surface: HTMLElement, id: number) =>
	within(surface).findByRole("button", { name: `Assignment ${id}` });
const selectedTab = (surface: HTMLElement) =>
	within(surface).getByRole("tab", { selected: true }).textContent;

beforeEach(() => {
	workspace.activeWorkspaceId = 3;
	mockList([notification(1), notification(2)]);
});

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

describe("NotificationBellPopover with the inbox page", () => {
	it("outside.inbox closes on the press and lets the click navigate", async () => {
		render(<Harness path="/my-work" />);
		await loaded(2);
		openPanel();
		const link = screen.getByRole("link", { name: "Inbox" });
		const reached: boolean[] = [];
		const probe = (event: Event) => reached.push(event.defaultPrevented);
		window.addEventListener("mousedown", probe);

		const notCancelled = fireEvent.mouseDown(link);
		window.removeEventListener("mousedown", probe);

		expect(dialog()).toBeNull();
		expect(notCancelled).toBe(true);
		expect(reached).toEqual([false]);

		fireEvent.click(link);

		expect(pathname()).toBe("/inbox");
		expect(document.activeElement).not.toBe(bell());
	});

	it("workspace.switch closes the dialog when the id changes", async () => {
		const view = render(<Harness path="/my-work" />);
		await loaded(2);
		openPanel();

		await switchWorkspace(view, 8);

		expect(dialog()).toBeNull();
	});

	it("workspace.cleared closes the dialog and the bell opens nothing", async () => {
		const view = render(<Harness path="/my-work" />);
		await loaded(2);
		openPanel();

		await switchWorkspace(view, null);
		expect(dialog()).toBeNull();

		fireEvent.click(bell());

		expect(dialog()).toBeNull();
		expect(screen.queryByRole("tablist")).toBeNull();
	});

	it("markall.sync reads the page rows and hides the badge", async () => {
		const markAll = vi
			.spyOn(api, "markAllNotificationsAsRead")
			.mockResolvedValue(undefined as never);
		render(<Harness path="/inbox" />);
		await loaded(2);
		const unreadDots = () =>
			within(pageList()).queryAllByTestId(/^unread-dot-/);
		expect(unreadDots()).toHaveLength(2);
		const panel = openPanel();

		await act(async () => {
			fireEvent.click(
				within(panel).getByRole("button", {
					name: "Tandai semua sudah dibaca",
				}),
			);
		});

		expect(markAll).toHaveBeenCalledWith(3);
		expect(bell().getAttribute("aria-label")).toBe("Notifikasi");
		expect(bell().textContent).toBe("");
		expect(unreadDots()).toHaveLength(0);
		expect(screen.getByText("Semua notifikasi sudah dibaca")).not.toBeNull();
		expect(
			within(panel).queryByRole("button", {
				name: "Tandai semua sudah dibaca",
			}),
		).toBeNull();
	});

	it("tab.ids stay unique with both surfaces mounted", async () => {
		render(<Harness path="/inbox" />);
		await loaded(2);
		const panel = openPanel();
		const semua = { name: /^Semua/ };
		const own = within(panel).getByRole("tab", semua);
		const page = within(pageList()).getByRole("tab", semua);
		const matches = (id: string | null) =>
			document.querySelectorAll(`[id="${id}"]`);

		expect(own.id).toBe("bell-tab-all");
		expect(matches(own.id)).toHaveLength(1);
		expect(page.id).toBe("inbox-tab-all");
		expect(matches(own.getAttribute("aria-controls"))).toHaveLength(1);
		expect(matches(page.getAttribute("aria-controls"))).toHaveLength(1);

		const ownPanel = matches(own.getAttribute("aria-controls"))[0];
		expect(panel.contains(ownPanel)).toBe(true);
		expect(ownPanel.getAttribute("aria-labelledby")).toBe("bell-tab-all");
		expect(page.getAttribute("aria-controls")).toBe("inbox-filter-panel");
		expect(
			matches("inbox-filter-panel")[0].getAttribute("aria-labelledby"),
		).toBe("inbox-tab-all");
	});

	it("page.filter keeps the page selection when the dialog opens", async () => {
		mockList([notification(1), mention]);
		mockThread();
		render(<Harness path="/inbox" />);
		await loaded(2);
		fireEvent.click(within(pageList()).getByRole("tab", { name: /^Sebutan/ }));
		const opened = await row(pageList(), 15);
		await act(async () => {
			fireEvent.click(opened);
		});
		const detail = screen.getByTestId("inbox-detail-column");
		await within(detail).findByLabelText("Write a comment");

		const panel = openPanel();

		expect(selectedTab(panel)).toMatch(/^Semua/);
		expect(within(panel).queryByTestId("inbox-detail")).toBeNull();
		expect((await row(panel, 15)).getAttribute("aria-current")).toBeNull();
		expect(selectedTab(pageList())).toMatch(/^Sebutan/);
		expect((await row(pageList(), 15)).getAttribute("aria-current")).toBe(
			"true",
		);
		expect(
			within(detail).getByRole("heading", { name: "Assignment 15" }),
		).not.toBeNull();
	});

	it("inside.press keeps the dialog open on a row and on the composer", async () => {
		mockList([mention]);
		const members = mockThread();
		render(<Harness path="/my-work" />);
		await loaded(1);
		const panel = openPanel();

		fireEvent.mouseDown(await row(panel, 15));
		expect(dialog()).not.toBeNull();

		const box = await openComposer(panel, members);
		fireEvent.mouseDown(box);
		expect(dialog()).not.toBeNull();
	});

	it("mention.pick stays open when the pressed option is already gone", async () => {
		mockList([mention]);
		const members = mockThread();
		render(<Harness path="/my-work" />);
		await loaded(1);
		const panel = openPanel();
		const box = await openComposer(panel, members);
		fireEvent.change(box, { target: { value: "@" } });
		const option = within(panel).getByRole("option");
		// React commits only after fireEvent returns, so remove the node by hand.
		option.addEventListener("mousedown", () => option.remove());
		const stillInside: boolean[] = [];
		const probe = () => stillInside.push(panel.contains(option));
		document.addEventListener("mousedown", probe);

		fireEvent.mouseDown(option);
		document.removeEventListener("mousedown", probe);

		expect(stillInside).toEqual([false]);
		expect(dialog()).not.toBeNull();
	});

	it("reopen.outside starts on Semua after an outside press", async () => {
		mockList([notification(42)]);
		vi.spyOn(api, "markNotificationAsRead").mockResolvedValue(
			undefined as never,
		);
		render(<Harness path="/my-work" />);
		await openUnreadDetail();

		fireEvent.mouseDown(screen.getByTestId("pathname"));
		expect(dialog()).toBeNull();
		const panel = openPanel();

		expect(selectedTab(panel)).toMatch(/^Semua/);
		expect(within(panel).queryByTestId("inbox-detail")).toBeNull();
		expect((await row(panel, 42)).getAttribute("aria-current")).toBeNull();
	});

	it("reopen.workspace starts on Semua after a switch", async () => {
		vi.spyOn(api, "getNotifications").mockImplementation(async (id) => ({
			notifications: [notification(id === 3 ? 42 : 80)],
			unreadCount: 1,
			nextCursor: null,
		}));
		vi.spyOn(api, "markNotificationAsRead").mockResolvedValue(
			undefined as never,
		);
		const view = render(<Harness path="/my-work" />);
		await openUnreadDetail();

		await switchWorkspace(view, 8);
		expect(dialog()).toBeNull();
		await loaded(1);
		const panel = openPanel();

		expect(selectedTab(panel)).toMatch(/^Semua/);
		expect(await row(panel, 80)).not.toBeNull();
		expect(within(panel).queryByTestId("inbox-detail")).toBeNull();
		expect(within(panel).queryByText("Assignment 42")).toBeNull();
	});

	it("bell.press closes the open dialog without reopening it", async () => {
		render(<Harness path="/my-work" />);
		await loaded(2);
		openPanel();

		fireEvent.mouseDown(bell());
		fireEvent.click(bell());

		expect(dialog()).toBeNull();
		expect(document.activeElement).toBe(bell());
	});
});
