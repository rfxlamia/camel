import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../api";
import type {
	TrackerProject,
	TrackerStatusCategory,
	WorkItem,
} from "../../types";

const { mockUseWorkspace, notifications } = vi.hoisted(() => ({
	mockUseWorkspace: vi.fn(),
	notifications: { unreadCount: 0 },
}));

const eventHandlers = {
	card: new Set<(event: { type: string }) => void>(),
	tracker: new Set<(event: { type: string }) => void>(),
};

vi.mock("../../features/board", async (importOriginal) => {
	const actual = await importOriginal<typeof import("../../features/board")>();
	return {
		...actual,
		useBoard: () => ({
			subscribeCardEvents,
			subscribeTrackerEvents,
			connectionRevision: 0,
		}),
	};
});

function subscribeCardEvents(handler: (event: { type: string }) => void) {
	eventHandlers.card.add(handler);
	return () => eventHandlers.card.delete(handler);
}

function subscribeTrackerEvents(handler: (event: { type: string }) => void) {
	eventHandlers.tracker.add(handler);
	return () => eventHandlers.tracker.delete(handler);
}

vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => mockUseWorkspace(),
}));
vi.mock("../../features/notifications", async (importOriginal) => {
	const actual =
		await importOriginal<typeof import("../../features/notifications")>();
	return { ...actual, useNotificationsContext: () => notifications };
});
vi.mock("../../features/my-work", async (importOriginal) => ({
	...(await importOriginal<typeof import("../../features/my-work")>()),
	MyWorkNudgeCard: () => <p>Nudge card</p>,
}));
vi.mock("./ModeSwitcher", () => ({
	ModeSwitcher: ({ variant = "segmented" }: { variant?: string }) => (
		<div data-testid={`mode-${variant}`} />
	),
}));
vi.mock("../../features/starred", async (importOriginal) => ({
	...(await importOriginal<typeof import("../../features/starred")>()),
	StarredSidebar: () => <section aria-label="Starred" />,
}));
vi.mock("./WorkspaceSwitcher", () => ({ WorkspaceSwitcher: () => null }));
vi.mock("./SignOutPopover", () => ({ SignOutPopover: () => null }));

vi.mock("../../features/settings/SettingsPanels", () => ({
	ProfileSettingsPanel: () => <p>Profile panel</p>,
	WorkspaceSettingsPanel: () => <p>Workspace panel</p>,
}));

import { MemoryRouter as Router, useLocation } from "react-router";
import { SettingsModalProvider } from "../../features/settings";
import { MobileNav } from "./MobileNav";
import Sidebar from "./Sidebar";

function LocationProbe() {
	return <p data-testid="location">{useLocation().pathname}</p>;
}

function sidebarElement({
	entry = "/",
	collapsed = false,
}: {
	entry?: string;
	collapsed?: boolean;
} = {}) {
	return (
		<MemoryRouter initialEntries={[entry]}>
			<Sidebar
				collapsed={collapsed}
				onToggle={vi.fn()}
				mode="kanban"
				onModeChange={vi.fn()}
			/>
		</MemoryRouter>
	);
}

function renderMobileNav() {
	return render(
		<MemoryRouter>
			<MobileNav open onClose={vi.fn()} mode="kanban" onModeChange={vi.fn()} />
		</MemoryRouter>,
	);
}

describe("compact rail between md and lg (#253)", () => {
	afterEach(cleanup);

	beforeEach(() => {
		mockUseWorkspace.mockReturnValue({
			createWorkspaceOpen: false,
			logout: vi.fn(),
			pendingInvites: [],
			pickerRequired: false,
			remindedInviteIds: [],
			settings: { boardName: "Camel", logoPath: null },
			switchConfirm: { open: false },
		});
	});

	it("keeps a rail mode control below lg and hides Starred there", () => {
		render(sidebarElement());
		const segmented = screen.getByTestId("mode-segmented").parentElement;
		expect(segmented?.classList.contains("hidden")).toBe(true);
		expect(segmented?.classList.contains("lg:block")).toBe(true);
		expect(screen.getByTestId("mode-rail").parentElement?.className).toContain(
			"lg:hidden",
		);
		expect(
			screen.getByRole("region", { name: "Starred" }).parentElement?.className,
		).toContain("hidden lg:block");
	});

	it("shows only the rail mode control when collapsed", () => {
		render(sidebarElement({ collapsed: true }));
		expect(screen.getByTestId("mode-rail")).toBeTruthy();
		expect(screen.queryByTestId("mode-segmented")).toBeNull();
	});
});

describe("sidebar scroll boundaries", () => {
	afterEach(cleanup);

	beforeEach(() => {
		mockUseWorkspace.mockReturnValue({
			createWorkspaceOpen: false,
			logout: vi.fn(),
			pendingInvites: [],
			pickerRequired: false,
			remindedInviteIds: [],
			settings: { boardName: "Camel", logoPath: null },
			switchConfirm: { open: false },
		});
	});

	it("puts the nudge card in the footer of the wide, expanded sidebar only", () => {
		const view = render(sidebarElement());
		const card = screen.getByText("Nudge card");
		expect(card.closest(".shrink-0")).toBe(
			screen.getByRole("button", { name: "Sign out" }).closest(".shrink-0"),
		);
		expect(card.parentElement?.className).toContain("hidden lg:block");
		view.unmount();
		render(
			<MemoryRouter>
				<Sidebar
					collapsed
					onToggle={vi.fn()}
					mode="kanban"
					onModeChange={vi.fn()}
				/>
			</MemoryRouter>,
		);
		expect(screen.queryByText("Nudge card")).toBeNull();
	});

	it("does not show a Messages unread badge", () => {
		notifications.unreadCount = 12;
		try {
			render(sidebarElement());
			expect(screen.queryByLabelText(/unread notifications/)).toBeNull();
		} finally {
			notifications.unreadCount = 0;
		}
	});

	it("eases the width change and drops it under reduced motion", () => {
		const { container } = render(sidebarElement());
		const aside = container.querySelector("aside");
		expect(aside?.className).toContain("transition-[width]");
		expect(aside?.className).toContain("ease-[cubic-bezier(0.23,1,0.32,1)]");
		expect(aside?.className).toContain("motion-reduce:transition-none");
	});

	it("scrolls the desktop navigation without clipping sidebar popovers", () => {
		const { container } = render(sidebarElement());
		const sidebar = container.querySelector("aside");
		const nav = screen.getByRole("navigation", { name: "Main" });

		expect(nav.className).toContain("min-h-0");
		expect(nav.className).toContain("overflow-y-auto");
		expect(sidebar?.className).toContain("min-h-0");
		expect(sidebar?.className).not.toMatch(
			/\boverflow-(?:hidden|auto|y-auto)\b/,
		);
		const footer = screen
			.getByRole("button", { name: "Sign out" })
			.closest(".shrink-0");
		expect(footer).toBeTruthy();
	});

	it("lets the canvas frame show through the desktop sidebar", () => {
		const { container } = render(sidebarElement());
		const sidebar = container.querySelector("aside");

		expect(sidebar?.className).not.toMatch(/\bbg-surface\b/);
		expect(sidebar?.className).not.toMatch(/\bborder-r\b/);
		for (const divider of sidebar?.querySelectorAll("div") ?? []) {
			expect(divider.className).not.toMatch(/\bborder-[bt]\b/);
		}
	});

	it("scrolls the mobile navigation within the fixed menu panel", () => {
		renderMobileNav();
		const nav = screen.getByRole("navigation", { name: "Main" });
		const signOut = screen.getByRole("button", { name: "Sign out" });

		expect(nav.className).toContain("min-h-0");
		expect(nav.className).toContain("overflow-y-auto");
		expect(nav.contains(signOut)).toBe(false);
		expect(signOut.closest(".border-t")?.className).toContain("shrink-0");
	});
});

function project(id: number, name: string): TrackerProject {
	return {
		id,
		name,
		startDate: null,
		endDate: null,
		position: id,
		version: 1,
		phases: [],
	};
}

function item(
	id: number,
	projectId: number,
	category: TrackerStatusCategory,
	source: "board" | "tracker" = "tracker",
): WorkItem {
	return {
		id,
		key: `CA-${id}`,
		title: `Task ${id}`,
		description: "",
		projectId,
		columnId: source === "board" ? 1 : null,
		status: {
			id: 1,
			kind: "status",
			name: category,
			position: 1,
			colour: "#000000",
			category,
		},
		priority: null,
		labels: [],
		assignees: [],
		version: 1,
		createdAt: "2026-12-07T00:00:00Z",
		updatedAt: "2026-12-07T00:00:00Z",
	};
}

function selectWorkspace(activeWorkspaceId: number) {
	mockUseWorkspace.mockReturnValue({
		activeWorkspaceId,
		logout: vi.fn(),
		settings: { boardName: "Camel", logoPath: null },
	});
}

function emitEvent(channel: keyof typeof eventHandlers, type: string) {
	for (const handler of eventHandlers[channel]) handler({ type });
}

describe("sidebar project rows", () => {
	beforeEach(() => {
		localStorage.clear();
		vi.stubGlobal("matchMedia", () => ({
			matches: true,
			addEventListener: vi.fn(),
			removeEventListener: vi.fn(),
		}));
		selectWorkspace(1);
	});

	afterEach(() => {
		cleanup();
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
		localStorage.clear();
	});

	it("shows rounded project rollups and distinguishes empty, canceled and unfinished work", async () => {
		vi.spyOn(api, "listTrackerProjects").mockResolvedValue([
			project(7, "Alpha"),
			project(8, "Empty"),
			project(9, "Canceled"),
			project(10, "Unfinished"),
		]);
		vi.spyOn(api, "listWorkItems").mockResolvedValue([
			item(1, 7, "completed", "board"),
			item(2, 7, "started"),
			item(3, 7, "backlog"),
			item(4, 7, "canceled"),
			item(5, 9, "canceled"),
			item(6, 10, "started"),
		]);

		render(sidebarElement());

		const alpha = await screen.findByRole("link", { name: /Alpha/ });
		expect(alpha.getAttribute("href")).toBe("/projects/7");
		expect(within(alpha).queryByText("33%")).toBeNull();
		expect(within(alpha).getByText("2 open")).toBeTruthy();
		const alphaBar = within(alpha).getByRole("progressbar");
		expect(alphaBar.getAttribute("aria-valuenow")).toBe("33");
		expect(alphaBar.className).toContain("h-1");
		// The list lives inside the Projects nav item, not under its own heading.
		expect(screen.queryByRole("heading", { name: "Projects" })).toBeNull();
		const list = screen.getByRole("list", { name: "Projects" });
		expect(within(list).getByRole("link", { name: /Alpha/ })).toBeTruthy();
		expect(screen.queryByRole("link", { name: "Tracker" })).toBeNull();
		expect(screen.queryByRole("searchbox")).toBeNull();

		for (const name of ["Empty", "Canceled"]) {
			const row = within(screen.getByRole("link", { name: new RegExp(name) }));
			expect(row.queryByText("0 open")).toBeNull();
			expect(row.queryByText("0%")).toBeNull();
			expect(row.queryByRole("progressbar")).toBeNull();
		}
		const unfinished = within(screen.getByRole("link", { name: /Unfinished/ }));
		expect(unfinished.queryByText("0%")).toBeNull();
		expect(unfinished.getByText("1 open")).toBeTruthy();
		expect(
			unfinished.getByRole("progressbar").getAttribute("aria-valuenow"),
		).toBe("0");
	});

	it("retains a project's pastel when it is renamed and reordered by a Tracker event", async () => {
		const projects = vi
			.spyOn(api, "listTrackerProjects")
			.mockResolvedValue([project(7, "Alpha"), project(8, "Beta")]);
		vi.spyOn(api, "listWorkItems").mockResolvedValue([]);
		render(sidebarElement());

		const alpha = await screen.findByRole("link", { name: /Alpha/ });
		const dotClass = alpha.querySelector('[aria-hidden="true"]')?.className;
		expect(dotClass).toContain("bg-cat-sky-500");

		projects.mockResolvedValue([project(8, "Beta"), project(7, "Renamed")]);
		act(() => emitEvent("tracker", "tracker.project.updated"));
		const renamed = await screen.findByRole("link", { name: /Renamed/ });

		expect(renamed.querySelector('[aria-hidden="true"]')?.className).toBe(
			dotClass,
		);
	});

	it("shows a project's chosen icon instead of its dot", async () => {
		vi.spyOn(api, "listTrackerProjects").mockResolvedValue([
			{ ...project(7, "Alpha"), icon: "rocket" },
			{ ...project(8, "Beta"), icon: "not-a-lucide-icon" },
			{ ...project(9, "Gamma"), icon: null },
		]);
		vi.spyOn(api, "listWorkItems").mockResolvedValue([]);
		render(sidebarElement());

		const alpha = await screen.findByRole("link", { name: /Alpha/ });
		await waitFor(
			() =>
				expect(
					alpha.querySelector('svg[data-project-icon="rocket"]'),
				).not.toBeNull(),
			{ timeout: 5000 },
		);
		expect(alpha.querySelector(".rounded-pill.size-2")).toBeNull();

		for (const name of ["Beta", "Gamma"]) {
			const row = screen.getByRole("link", { name: new RegExp(name) });
			await waitFor(() =>
				expect(row.querySelector(".rounded-pill.size-2")).not.toBeNull(),
			);
			expect(row.querySelector("[data-project-icon]")).toBeNull();
		}
		// A project without an icon keeps today's bare dot (no icon slot).
		const gamma = screen.getByRole("link", { name: /Gamma/ });
		expect(
			gamma.querySelector(".rounded-pill.size-2")?.parentElement?.tagName,
		).toBe("DIV");
	});

	it("keeps the latest project rows when an earlier workspace response arrives last", async () => {
		let resolveOld!: (projects: TrackerProject[]) => void;
		const oldProjects = new Promise<TrackerProject[]>((resolve) => {
			resolveOld = resolve;
		});
		vi.spyOn(api, "listTrackerProjects").mockImplementation((id) =>
			id === 1 ? oldProjects : Promise.resolve([project(8, "Current project")]),
		);
		vi.spyOn(api, "listWorkItems").mockResolvedValue([]);
		const { rerender } = render(sidebarElement());

		selectWorkspace(2);
		rerender(sidebarElement());
		expect(
			await screen.findByRole("link", { name: /Current project/ }),
		).toBeTruthy();

		await act(async () => resolveOld([project(7, "Previous project")]));
		expect(screen.queryByRole("link", { name: /Previous project/ })).toBeNull();
		expect(screen.getByRole("link", { name: /Current project/ })).toBeTruthy();
	});

	it("refreshes rollup after a board card update", async () => {
		vi.spyOn(api, "listTrackerProjects").mockResolvedValue([
			project(7, "Alpha"),
		]);
		const items = vi
			.spyOn(api, "listWorkItems")
			.mockResolvedValue([item(1, 7, "started", "board")]);
		render(sidebarElement());
		expect(await screen.findByText("1 open")).toBeTruthy();

		items.mockResolvedValue([item(1, 7, "completed", "board")]);
		act(() => emitEvent("card", "card.moved"));

		await waitFor(() =>
			expect(
				screen.getByRole("progressbar").getAttribute("aria-valuenow"),
			).toBe("100"),
		);
		expect(screen.queryByText("0 open")).toBeNull();
	});

	it("keeps a newer rollup when an earlier refresh finishes later", async () => {
		vi.spyOn(api, "listTrackerProjects").mockResolvedValue([
			project(7, "Alpha"),
		]);
		let resolveOlder!: (items: WorkItem[]) => void;
		const olderItems = new Promise<WorkItem[]>((resolve) => {
			resolveOlder = resolve;
		});
		const items = vi
			.spyOn(api, "listWorkItems")
			.mockResolvedValueOnce([item(1, 7, "started")])
			.mockReturnValueOnce(olderItems)
			.mockResolvedValueOnce([item(1, 7, "completed")]);
		render(sidebarElement());
		expect(await screen.findByText("1 open")).toBeTruthy();

		act(() => emitEvent("tracker", "tracker.updated"));
		await waitFor(() => expect(items).toHaveBeenCalledTimes(2));
		act(() => emitEvent("tracker", "tracker.updated"));
		await waitFor(() =>
			expect(
				screen.getByRole("progressbar").getAttribute("aria-valuenow"),
			).toBe("100"),
		);

		await act(async () => resolveOlder([item(1, 7, "started")]));
		expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe(
			"100",
		);
	});

	it("retries a failed initial load without waiting for an event", async () => {
		vi.useFakeTimers();
		try {
			vi.spyOn(api, "listTrackerProjects")
				.mockRejectedValueOnce(new Error("down"))
				.mockResolvedValue([project(7, "Alpha")]);
			vi.spyOn(api, "listWorkItems").mockResolvedValue([item(1, 7, "started")]);
			render(sidebarElement());
			await act(async () => {
				await vi.advanceTimersByTimeAsync(0);
			});
			expect(screen.queryByText("Alpha")).toBeNull();

			await act(async () => {
				await vi.advanceTimersByTimeAsync(2000);
			});
			expect(screen.getByText("Alpha")).toBeTruthy();
		} finally {
			vi.useRealTimers();
		}
	});

	it("refreshes during a sustained stream of events", async () => {
		vi.useFakeTimers();
		try {
			vi.spyOn(api, "listTrackerProjects").mockResolvedValue([
				project(7, "Alpha"),
			]);
			const items = vi
				.spyOn(api, "listWorkItems")
				.mockResolvedValue([item(1, 7, "started")]);
			render(sidebarElement());
			await act(async () => {
				await vi.advanceTimersByTimeAsync(0);
			});
			expect(items).toHaveBeenCalledTimes(1);

			for (let i = 0; i < 15; i++) {
				act(() => emitEvent("tracker", "tracker.updated"));
				await act(async () => {
					await vi.advanceTimersByTimeAsync(100);
				});
			}
			expect(items.mock.calls.length).toBeGreaterThanOrEqual(2);
		} finally {
			vi.useRealTimers();
		}
	});
});

describe("sidebar projects accordion", () => {
	beforeEach(() => {
		localStorage.clear();
		vi.stubGlobal("matchMedia", () => ({
			matches: true,
			addEventListener: vi.fn(),
			removeEventListener: vi.fn(),
		}));
		selectWorkspace(1);
	});

	afterEach(() => {
		cleanup();
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
		localStorage.clear();
	});

	function mockProjects(count: number) {
		vi.spyOn(api, "listTrackerProjects").mockResolvedValue(
			Array.from({ length: count }, (_, i) => project(i + 1, `P${i + 1}`)),
		);
		vi.spyOn(api, "listWorkItems").mockResolvedValue([]);
	}

	const toggle = () => screen.getByRole("button", { name: /projects$/i });

	it("nests the list under the Projects link and toggles it with the chevron", async () => {
		mockProjects(2);
		render(sidebarElement());
		await screen.findByRole("link", { name: /P1/ });
		expect(
			screen.getByRole("link", { name: "Projects" }).getAttribute("href"),
		).toBe("/projects");
		const button = toggle();
		expect(button.getAttribute("aria-expanded")).toBe("true");
		const listId = button.getAttribute("aria-controls");
		expect(listId).toBeTruthy();
		expect(document.getElementById(listId!)).toBeTruthy();

		fireEvent.click(button);
		expect(toggle().getAttribute("aria-expanded")).toBe("false");
		expect(toggle().hasAttribute("aria-controls")).toBe(false);
		expect(screen.queryByRole("link", { name: /P1/ })).toBeNull();
		// Collapsing the list never hides the nav link itself.
		expect(screen.getByRole("link", { name: "Projects" })).toBeTruthy();

		fireEvent.click(toggle());
		expect(await screen.findByRole("link", { name: /P1/ })).toBeTruthy();
	});

	it("remembers a collapsed list across remounts", async () => {
		mockProjects(2);
		const first = render(sidebarElement());
		await screen.findByRole("link", { name: /P1/ });
		fireEvent.click(toggle());
		first.unmount();

		render(sidebarElement());
		await waitFor(() =>
			expect(toggle().getAttribute("aria-expanded")).toBe("false"),
		);
		expect(screen.queryByRole("link", { name: /P1/ })).toBeNull();
	});

	it("stays collapsed on a non-project route when stored closed", async () => {
		localStorage.setItem("camel.sidebar.projectsExpanded", "false");
		mockProjects(2);
		render(sidebarElement({ entry: "/board" }));
		await waitFor(() =>
			expect(toggle().getAttribute("aria-expanded")).toBe("false"),
		);
	});

	it("opens on a project page even when stored closed, and still lets the user collapse it", async () => {
		localStorage.setItem("camel.sidebar.projectsExpanded", "false");
		mockProjects(2);
		render(sidebarElement({ entry: "/projects/2" }));
		expect(await screen.findByRole("link", { name: /P2/ })).toBeTruthy();
		expect(toggle().getAttribute("aria-expanded")).toBe("true");

		fireEvent.click(toggle());
		expect(toggle().getAttribute("aria-expanded")).toBe("false");
		expect(screen.queryByRole("link", { name: /P2/ })).toBeNull();
	});

	it("shows eight projects and a View all link when there are more", async () => {
		mockProjects(10);
		render(sidebarElement());
		const list = await screen.findByRole("list", { name: "Projects" });
		await waitFor(() =>
			expect(within(list).getAllByRole("listitem")).toHaveLength(8),
		);
		const viewAll = screen.getByRole("link", { name: "View all 10 projects" });
		expect(viewAll.getAttribute("href")).toBe("/projects");
		expect(screen.queryByRole("link", { name: /P9/ })).toBeNull();
	});

	it("keeps the active project visible when it is past the first eight", async () => {
		mockProjects(10);
		render(sidebarElement({ entry: "/projects/10" }));
		expect(await screen.findByRole("link", { name: /P10/ })).toBeTruthy();
		expect(screen.queryByRole("link", { name: /P9/ })).toBeNull();
	});

	it("has no View all link at exactly eight projects", async () => {
		mockProjects(8);
		render(sidebarElement());
		await screen.findByRole("link", { name: /P8/ });
		expect(screen.queryByRole("link", { name: /view all/i })).toBeNull();
	});

	it("shows no chevron without projects or when the sidebar is collapsed", async () => {
		mockProjects(0);
		const view = render(sidebarElement());
		await waitFor(() => expect(api.listTrackerProjects).toHaveBeenCalled());
		expect(screen.queryByRole("button", { name: /projects$/i })).toBeNull();
		expect(screen.getByRole("link", { name: "Projects" })).toBeTruthy();
		view.unmount();

		mockProjects(2);
		render(sidebarElement({ collapsed: true }));
		expect(screen.getByRole("link", { name: "Projects" })).toBeTruthy();
		expect(screen.queryByRole("button", { name: /projects$/i })).toBeNull();
	});
});

describe("sidebar Settings button", () => {
	afterEach(cleanup);

	beforeEach(() => {
		mockUseWorkspace.mockReturnValue({
			createWorkspaceOpen: false,
			logout: vi.fn(),
			pendingInvites: [],
			pickerRequired: false,
			remindedInviteIds: [],
			settings: { boardName: "Camel", logoPath: null },
			switchConfirm: { open: false },
		});
	});

	it("opens the Settings dialog without leaving the current page", () => {
		render(
			<Router initialEntries={["/board"]}>
				<SettingsModalProvider>
					<Sidebar
						collapsed={false}
						onToggle={vi.fn()}
						mode="kanban"
						onModeChange={vi.fn()}
					/>
					<LocationProbe />
				</SettingsModalProvider>
			</Router>,
		);
		const button = screen.getByRole("button", { name: "Settings" });
		expect(button.getAttribute("aria-haspopup")).toBe("dialog");
		expect(button.className).toContain("w-full");
		fireEvent.click(button);
		expect(screen.getByRole("dialog", { name: "Settings" })).toBeTruthy();
		expect(screen.getByText("Profile panel")).toBeTruthy();
		expect(screen.getByTestId("location").textContent).toBe("/board");
	});
});

describe("Focus nav item (#363)", () => {
	afterEach(cleanup);

	function mockWorkspace(focus: {
		focusModeEnabled: boolean;
		hasActiveFocusSession?: boolean;
	}) {
		mockUseWorkspace.mockReturnValue({
			createWorkspaceOpen: false,
			logout: vi.fn(),
			pendingInvites: [],
			pickerRequired: false,
			remindedInviteIds: [],
			settings: { boardName: "Camel", logoPath: null },
			switchConfirm: { open: false },
			hasActiveFocusSession: false,
			...focus,
		});
	}

	it.each([
		["expanded sidebar", () => render(sidebarElement())],
		["collapsed sidebar", () => render(sidebarElement({ collapsed: true }))],
		["mobile nav", () => renderMobileNav()],
	])("links to /focus in the %s when focus mode is on", (_name, mount) => {
		mockWorkspace({ focusModeEnabled: true });
		mount();
		expect(
			screen.getByRole("link", { name: "Focus" }).getAttribute("href"),
		).toBe("/focus");
	});

	it.each([
		["expanded sidebar", () => render(sidebarElement())],
		["collapsed sidebar", () => render(sidebarElement({ collapsed: true }))],
		["mobile nav", () => renderMobileNav()],
	])("hides Focus in the %s when focus mode is off", (_name, mount) => {
		mockWorkspace({ focusModeEnabled: false });
		mount();
		expect(screen.queryByRole("link", { name: /^Focus/ })).toBeNull();
	});

	it.each([
		["expanded sidebar", () => render(sidebarElement())],
		["collapsed sidebar", () => render(sidebarElement({ collapsed: true }))],
		["mobile nav", () => renderMobileNav()],
	])("marks Focus as active in the %s while a session is live", (_name, mount) => {
		mockWorkspace({ focusModeEnabled: true, hasActiveFocusSession: true });
		mount();
		const link = screen.getByRole("link", { name: "Focus, session active" });
		expect(link.getAttribute("href")).toBe("/focus");
		expect(link.querySelector("[data-focus-active-dot]")).toBeTruthy();
	});

	it.each([
		["expanded sidebar", () => render(sidebarElement())],
		["collapsed sidebar", () => render(sidebarElement({ collapsed: true }))],
		["mobile nav", () => renderMobileNav()],
	])("keeps the way back to a live session in the %s when focus mode is off", (_name, mount) => {
		mockWorkspace({ focusModeEnabled: false, hasActiveFocusSession: true });
		mount();
		expect(
			screen
				.getByRole("link", { name: "Focus, session active" })
				.getAttribute("href"),
		).toBe("/focus");
	});
});
