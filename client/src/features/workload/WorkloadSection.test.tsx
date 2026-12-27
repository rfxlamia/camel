import {
	cleanup,
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SettingsModalProvider } from "../settings";
import type {
	CapacityReport,
	MemberCapacity,
	WorkspaceWorkload,
} from "./workloadTypes";

const mocks = vi.hoisted(() => ({
	get: vi.fn(),
	listMemberItems: vi.fn(),
	getCapacity: vi.fn(),
	limit: undefined as number | undefined,
	role: "owner" as string | null,
}));
vi.mock("../board", () => ({ useBoard: () => ({ refreshTick: 0 }) }));
vi.mock("../settings/SettingsPanels", () => ({
	ProfileSettingsPanel: () => <p>Profile panel</p>,
	WorkspaceSettingsPanel: () => <p>Workspace panel</p>,
}));
vi.mock("./workloadApi", () => ({
	workloadApi: {
		get: mocks.get,
		listMemberItems: mocks.listMemberItems,
		getCapacity: mocks.getCapacity,
	},
}));
vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({
		settings: { workloadInProgressLimit: mocks.limit },
		activeWorkspace: mocks.role === null ? null : { role: mocks.role },
		user: { id: 1 },
	}),
}));

import { WorkloadSection } from "./WorkloadSection";

const WORKLOAD: WorkspaceWorkload = {
	members: [
		{
			userId: 1,
			displayName: "Alice Wonderland With A Very Long Display Name",
			open: 4,
			inProgress: 2,
			projects: [
				{ projectId: 7, name: "Mobile app", open: 2, inProgress: 1 },
				{ projectId: null, name: null, open: 2, inProgress: 1 },
			],
		},
		{
			userId: 2,
			displayName: "Bob",
			open: 1,
			inProgress: 0,
			projects: [{ projectId: null, name: null, open: 1, inProgress: 0 }],
		},
		{ userId: 3, displayName: "Carol", open: 0, inProgress: 0, projects: [] },
	],
	unassigned: 2,
};

/** A week's report; members not named are not configured. */
function capacityReport(
	minutes: Record<number, number>,
	load: Record<number, Partial<MemberCapacity>> = {},
): CapacityReport {
	return {
		week: { from: "2026-12-07", to: "2026-12-13" },
		members: [1, 2, 3].map((userId) => ({
			userId,
			weeklyMinutes: minutes[userId] ?? null,
			exceptions: [],
			capacityMinutes: minutes[userId] ?? null,
			unavailable: minutes[userId] === 0,
			plannedMinutes: 0,
			unscheduledMinutes: 0,
			overdueMinutes: 0,
			unestimated: 0,
			overloaded: false,
			focus: null,
			...load[userId],
		})),
	};
}

function workloadRegion() {
	return screen.getByRole("region", { name: "Workload" });
}

function availabilityRegion() {
	return screen.getByRole("region", { name: "Availability" });
}

function rows() {
	return within(workloadRegion()).getAllByRole("listitem");
}

describe("WorkloadSection", () => {
	beforeEach(() => {
		mocks.get.mockReset();
		mocks.listMemberItems.mockReset();
		mocks.limit = undefined;
		mocks.role = "owner";
		mocks.getCapacity.mockReset().mockResolvedValue(capacityReport({}));
	});
	afterEach(cleanup);

	it("renders one row per member in server order with project segments", async () => {
		mocks.get.mockResolvedValue(WORKLOAD);
		render(<WorkloadSection workspaceId={5} />, { wrapper: MemoryRouter });

		expect(screen.getByRole("heading", { name: "Workload" })).toBeTruthy();
		expect(await screen.findByText("4 open · 2 in progress")).toBeTruthy();
		expect(mocks.get).toHaveBeenCalledWith(5);
		expect(screen.getByText("2 unassigned")).toBeTruthy();

		const [alice, bob, carol] = rows();
		const aliceName = within(alice).getByText(
			"Alice Wonderland With A Very Long Display Name",
		);
		expect(aliceName.className).toContain("truncate");
		const segments = within(alice).getAllByRole("img");
		expect(segments.map((s) => s.getAttribute("aria-label"))).toEqual([
			"Mobile app: 2 open, 1 in progress",
			"Board: 2 open, 1 in progress",
		]);
		// Alice has the most open items, so her bar fills the track.
		expect(segments.map((s) => s.style.width)).toEqual(["50%", "50%"]);
		expect(within(alice).getByText("Mobile app 2")).toBeTruthy();
		// Legend is visual only; the segments above are the screen-reader source.
		expect(
			within(alice).getByText("Mobile app 2").closest("[aria-hidden=true]"),
		).not.toBeNull();
		expect(within(alice).getByText("Board 2")).toBeTruthy();

		expect(within(bob).getByText("1 open · 0 in progress")).toBeTruthy();
		expect(within(bob).getByRole("img").style.width).toBe("25%");
		expect(within(carol).getByText("0 open · 0 in progress")).toBeTruthy();
		expect(within(carol).queryAllByRole("img")).toHaveLength(0);
	});

	it("shows a calm empty state when nobody has open work", async () => {
		mocks.get.mockResolvedValue({
			members: [
				{ userId: 1, displayName: "Ann", open: 0, inProgress: 0, projects: [] },
				{ userId: 2, displayName: "Ben", open: 0, inProgress: 0, projects: [] },
			],
			unassigned: 3,
		});
		render(<WorkloadSection workspaceId={5} />, { wrapper: MemoryRouter });
		expect(await screen.findByText("No open work assigned")).toBeTruthy();
		expect(screen.getByText("3 unassigned")).toBeTruthy();
		expect(
			screen.getByRole("link", { name: /Go to board/ }).getAttribute("href"),
		).toBe("/board");
		expect(within(workloadRegion()).queryByText("Ann")).toBeNull();
		expect(within(availabilityRegion()).getByText("Ann")).toBeTruthy();
	});

	it.each([
		["owner", "Invite teammates", null, "Invite teammates to see"],
		["admin", "Invite teammates", null, "Invite teammates to see"],
		["member", "Go to board", "/board", "Ask a workspace admin"],
		[null, "Go to board", "/board", "Ask a workspace admin"],
	])("a solo workspace (role %s) asks for a team, even with open items", async (role, action, href, description) => {
		mocks.role = role;
		mocks.get.mockResolvedValue({
			members: [
				{
					userId: 1,
					displayName: "Solo",
					open: 2,
					inProgress: 1,
					projects: [{ projectId: null, name: null, open: 2, inProgress: 1 }],
				},
			],
			unassigned: 0,
		});
		render(<WorkloadSection workspaceId={5} />, { wrapper: MemoryRouter });
		expect(await screen.findByText("Workload needs a team")).toBeTruthy();
		expect(screen.getByText(new RegExp(description))).toBeTruthy();
		if (href) {
			expect(
				screen
					.getByRole("link", { name: new RegExp(action) })
					.getAttribute("href"),
			).toBe(href);
		} else {
			expect(
				screen.queryByRole("link", { name: new RegExp(action) }),
			).toBeNull();
			expect(
				screen
					.getByRole("button", { name: new RegExp(action) })
					.getAttribute("aria-haspopup"),
			).toBe("dialog");
		}
		expect(screen.getByText("0 unassigned")).toBeTruthy();
		expect(within(workloadRegion()).queryByText("Solo")).toBeNull();
		expect(within(availabilityRegion()).getByText("Solo")).toBeTruthy();
	});

	it("opens Settings on Workspace from Invite teammates without leaving the page", async () => {
		mocks.role = "owner";
		mocks.get.mockResolvedValue({
			members: [
				{
					userId: 1,
					displayName: "Solo",
					open: 0,
					inProgress: 0,
					projects: [],
				},
			],
			unassigned: 0,
		});
		render(
			<MemoryRouter initialEntries={["/dashboard"]}>
				<SettingsModalProvider>
					<WorkloadSection workspaceId={5} />
				</SettingsModalProvider>
			</MemoryRouter>,
		);
		fireEvent.click(
			await screen.findByRole("button", { name: /Invite teammates/ }),
		);
		const dialog = screen.getByRole("dialog", { name: "Settings" });
		expect(
			within(dialog)
				.getByRole("button", { name: "Members" })
				.getAttribute("aria-current"),
		).toBe("page");
		expect(within(dialog).getByText("Workspace panel")).toBeTruthy();
		expect(screen.getByText("Workload needs a team")).toBeTruthy();
	});

	it("shows loading, then a calm error when the request fails", async () => {
		mocks.get.mockRejectedValueOnce(new Error("offline"));
		render(<WorkloadSection workspaceId={5} />, { wrapper: MemoryRouter });
		expect(screen.getByRole("status").textContent).toContain(
			"Loading workload",
		);
		expect((await screen.findByRole("alert")).textContent).toContain(
			"Couldn't load workload",
		);
	});

	it("ignores a stale response after the workspace changes", async () => {
		let resolveFirst: (value: WorkspaceWorkload) => void = () => {};
		mocks.get
			.mockImplementationOnce(
				() =>
					new Promise<WorkspaceWorkload>((resolve) => {
						resolveFirst = resolve;
					}),
			)
			.mockResolvedValueOnce({
				members: [
					{
						userId: 9,
						displayName: "Zed",
						open: 1,
						inProgress: 0,
						projects: [{ projectId: null, name: null, open: 1, inProgress: 0 }],
					},
					{
						userId: 8,
						displayName: "Yan",
						open: 0,
						inProgress: 0,
						projects: [],
					},
				],
				unassigned: 0,
			});
		const { rerender } = render(<WorkloadSection workspaceId={5} />, {
			wrapper: MemoryRouter,
		});
		rerender(<WorkloadSection workspaceId={6} />);
		expect(await screen.findAllByText("Zed")).toHaveLength(2);
		resolveFirst(WORKLOAD);
		await Promise.resolve();
		expect(screen.queryByText("Bob")).toBeNull();
	});

	it("suggests rebalancing only above the in-progress limit", async () => {
		mocks.limit = 1;
		mocks.get.mockResolvedValue(WORKLOAD);
		render(<WorkloadSection workspaceId={5} />, { wrapper: MemoryRouter });
		await screen.findByText("4 open · 2 in progress");

		const [alice, bob, carol] = rows();
		const pill = within(alice).getByText("Rebalance?");
		expect(pill.textContent).toBe(
			"Rebalance? 2 in progress, above the limit of 1",
		);
		expect(pill.closest("[role=alert]")).toBeNull();
		expect(pill.className).not.toContain("error");
		expect(within(bob).queryByText("Rebalance?")).toBeNull();
		expect(within(carol).queryByText("Rebalance?")).toBeNull();
	});

	it("shows no indicator until the limit loads, then applies it", async () => {
		mocks.get.mockResolvedValue(WORKLOAD);
		const { rerender } = render(<WorkloadSection workspaceId={5} />, {
			wrapper: MemoryRouter,
		});
		await screen.findByText("4 open · 2 in progress");
		expect(screen.queryByText("Rebalance?")).toBeNull();

		mocks.limit = 1;
		rerender(<WorkloadSection workspaceId={5} />);
		expect(screen.getAllByText("Rebalance?")).toHaveLength(1);
	});

	it("expands a member to show their items and collapses again", async () => {
		mocks.get.mockResolvedValue(WORKLOAD);
		mocks.listMemberItems.mockResolvedValue({ items: [] });
		render(
			<MemoryRouter>
				<WorkloadSection workspaceId={5} />
			</MemoryRouter>,
		);
		const toggle = await screen.findByRole("button", { name: /^Bob/ });
		expect(toggle.getAttribute("aria-expanded")).toBe("false");
		expect(screen.getByRole("button", { name: "Bob open items" })).toBe(toggle);
		expect(toggle.hasAttribute("aria-controls")).toBe(false);
		expect(toggle.className).toContain("any-pointer-coarse:min-h-11");

		fireEvent.click(toggle);
		expect(toggle.getAttribute("aria-expanded")).toBe("true");
		const panelId = toggle.getAttribute("aria-controls") ?? "";
		expect(document.getElementById(panelId)).not.toBeNull();
		expect(mocks.listMemberItems).toHaveBeenCalledWith(5, 2);
		expect(await screen.findByText("No open items")).toBeTruthy();

		fireEvent.click(toggle);
		expect(toggle.getAttribute("aria-expanded")).toBe("false");
		expect(screen.queryByText("No open items")).toBeNull();

		// Re-expanding fetches again (no cache).
		fireEvent.click(toggle);
		expect(mocks.listMemberItems).toHaveBeenCalledTimes(2);
	});

	it("drops a response that lands after the panel was collapsed", async () => {
		mocks.get.mockResolvedValue(WORKLOAD);
		let resolveItems: (value: { items: [] }) => void = () => {};
		mocks.listMemberItems.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					resolveItems = resolve;
				}),
		);
		render(
			<MemoryRouter>
				<WorkloadSection workspaceId={5} />
			</MemoryRouter>,
		);
		const toggle = await screen.findByRole("button", { name: /^Bob/ });
		fireEvent.click(toggle);
		fireEvent.click(toggle);
		resolveItems({ items: [] });
		await Promise.resolve();
		expect(screen.queryByText("No open items")).toBeNull();
	});

	it("opens capacity also when the workspace has a single member", async () => {
		mocks.get.mockResolvedValue({
			members: [WORKLOAD.members[1]],
			unassigned: 0,
		});
		render(
			<MemoryRouter>
				<SettingsModalProvider>
					<WorkloadSection workspaceId={1} />
				</SettingsModalProvider>
			</MemoryRouter>,
		);
		expect(await screen.findByLabelText("Weekly hours for Bob")).toBeTruthy();
	});

	it("shows capacity in a row, with 0 apart from not configured", async () => {
		mocks.get.mockResolvedValue(WORKLOAD);
		mocks.getCapacity.mockResolvedValue(capacityReport({ 1: 1920, 2: 0 }));
		render(
			<MemoryRouter>
				<SettingsModalProvider>
					<WorkloadSection workspaceId={1} />
				</SettingsModalProvider>
			</MemoryRouter>,
		);
		expect(
			await screen.findAllByText("0 h planned of 32 h this week"),
		).toHaveLength(2);
		const [, bob, carol] = rows();
		expect(within(bob).getByText("Unavailable this week")).toBeTruthy();
		expect(carol.textContent).not.toMatch(/planned|Unavailable|Overloaded/);
		expect(carol.textContent).toContain("0 open");
	});

	it("keeps the counts when capacity cannot load", async () => {
		mocks.get.mockResolvedValue(WORKLOAD);
		mocks.getCapacity.mockRejectedValue(new Error("down"));
		render(
			<MemoryRouter>
				<SettingsModalProvider>
					<WorkloadSection workspaceId={1} />
				</SettingsModalProvider>
			</MemoryRouter>,
		);
		expect(
			await screen.findByText(
				"Couldn't load capacity. Refresh the page to try again.",
			),
		).toBeTruthy();
		expect(screen.queryByText("Couldn't load capacity.")).toBeNull();
		expect(rows()).toHaveLength(3);
	});

	const renderSection = () =>
		render(
			<MemoryRouter>
				<SettingsModalProvider>
					<WorkloadSection workspaceId={1} />
				</SettingsModalProvider>
			</MemoryRouter>,
		);

	it("switches between this week and the next", async () => {
		mocks.get.mockResolvedValue(WORKLOAD);
		mocks.getCapacity.mockResolvedValue(capacityReport({ 1: 1920 }));
		renderSection();
		expect(
			await screen.findAllByText("0 h planned of 32 h this week"),
		).toHaveLength(2);
		const callsBefore = mocks.getCapacity.mock.calls.length;
		fireEvent.click(await screen.findByRole("button", { name: "Next week" }));
		expect(
			await screen.findAllByText("0 h planned of 32 h next week"),
		).toHaveLength(2);
		expect(mocks.getCapacity.mock.calls.length).toBe(callsBefore + 1);
		expect(mocks.getCapacity).toHaveBeenLastCalledWith(1, "next");
	});

	it("shows rows, not the idle state, for unestimated work only", async () => {
		mocks.get.mockResolvedValue({
			members: WORKLOAD.members.map((m) => ({
				...m,
				open: 0,
				inProgress: 0,
				projects: [],
			})),
			unassigned: 0,
		});
		mocks.getCapacity.mockResolvedValue(
			capacityReport({}, { 2: { unestimated: 2 } }),
		);
		renderSection();
		expect(await screen.findAllByText("2 without estimate")).toHaveLength(2);
		expect(rows()).toHaveLength(3);
	});

	it("shows a solo member's week in the capacity panel", async () => {
		mocks.get.mockResolvedValue({
			members: [WORKLOAD.members[1]],
			unassigned: 0,
		});
		mocks.getCapacity.mockResolvedValue(
			capacityReport({}, { 2: { overdueMinutes: 240 } }),
		);
		renderSection();
		fireEvent.click(await screen.findByRole("button", { name: "Next week" }));
		expect(await screen.findByText("4 h overdue")).toBeTruthy();
		expect(mocks.getCapacity).toHaveBeenLastCalledWith(1, "next");
	});

	it("says what a member is focusing on, also in an otherwise idle team", async () => {
		mocks.get.mockResolvedValue({
			members: WORKLOAD.members.map((m) => ({
				...m,
				open: 0,
				inProgress: 0,
				projects: [],
			})),
			unassigned: 0,
		});
		mocks.getCapacity.mockResolvedValue(
			capacityReport(
				{},
				{ 2: { focus: { key: "CAM-12", title: "Fix login" } } },
			),
		);
		render(<WorkloadSection workspaceId={5} />, { wrapper: MemoryRouter });

		const key = await screen.findByText("CAM-12");

		expect(key.closest("li")?.textContent).toContain("Bob");
		expect(key.closest("p")?.textContent).toBe("Focusing on CAM-12 Fix login");
		expect(screen.getAllByText("CAM-12")).toHaveLength(1);
	});

	it("shows a solo member's focus beside the invite", async () => {
		mocks.get.mockResolvedValue({
			members: [WORKLOAD.members[1]],
			unassigned: 0,
		});
		mocks.getCapacity.mockResolvedValue(
			capacityReport(
				{},
				{ 1: { focus: { key: "CAM-3", title: "Write docs" } } },
			),
		);
		render(<WorkloadSection workspaceId={5} />, { wrapper: MemoryRouter });

		expect(await screen.findByText("CAM-3")).toBeTruthy();
		expect(screen.getByRole("button", { name: /invite/i })).toBeTruthy();
	});
});
