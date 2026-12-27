import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CapacityReport, WorkspaceWorkload } from "./workloadTypes";

const mocks = vi.hoisted(() => ({
	refreshTick: 0,
	get: vi.fn(),
	listMemberItems: vi.fn(),
	getCapacity: vi.fn(),
	workspaceId: 5 as number | null,
	role: "owner" as "owner" | "admin" | "member",
	userId: 1,
	workspace: {
		id: 5,
		name: "WS",
		role: "owner" as const,
		isPersonal: false,
	} as {
		id: number;
		name: string;
		role: "owner" | "admin" | "member";
		isPersonal: boolean;
	} | null,
	reloadWorkspaces: vi.fn(),
	showToast: vi.fn(),
	getWorkspaceMembers: vi.fn(),
	getInviteLink: vi.fn(),
	addWorkspaceMember: vi.fn(),
	removeWorkspaceMember: vi.fn(),
	updateWorkspaceMemberRole: vi.fn(),
	transferWorkspaceOwnership: vi.fn(),
	cancelWorkspaceInvite: vi.fn(),
	createInviteLink: vi.fn(),
	revokeInviteLink: vi.fn(),
}));

vi.mock("../board", () => ({
	useBoard: () => ({ refreshTick: mocks.refreshTick }),
}));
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
vi.mock("../../api", () => ({
	api: {
		getWorkspaceMembers: (...args: unknown[]) =>
			mocks.getWorkspaceMembers(...args),
		getInviteLink: (...args: unknown[]) => mocks.getInviteLink(...args),
		addWorkspaceMember: (...args: unknown[]) =>
			mocks.addWorkspaceMember(...args),
		removeWorkspaceMember: (...args: unknown[]) =>
			mocks.removeWorkspaceMember(...args),
		updateWorkspaceMemberRole: (...args: unknown[]) =>
			mocks.updateWorkspaceMemberRole(...args),
		transferWorkspaceOwnership: (...args: unknown[]) =>
			mocks.transferWorkspaceOwnership(...args),
		cancelWorkspaceInvite: (...args: unknown[]) =>
			mocks.cancelWorkspaceInvite(...args),
		createInviteLink: (...args: unknown[]) => mocks.createInviteLink(...args),
		revokeInviteLink: (...args: unknown[]) => mocks.revokeInviteLink(...args),
	},
	ApiError: class ApiError extends Error {
		status = 500;
	},
}));
vi.mock("../../shared/ToastContext", () => ({
	useShowToast: () => mocks.showToast,
}));
vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({
		activeWorkspaceId: mocks.workspaceId,
		settings: { workloadInProgressLimit: undefined },
		activeWorkspace:
			mocks.workspaceId === null || mocks.workspace === null
				? null
				: { ...mocks.workspace, role: mocks.role },
		user: { id: mocks.userId },
		reloadWorkspaces: mocks.reloadWorkspaces,
	}),
}));

import { TeamPage } from "./TeamPage";

const WORKLOAD: WorkspaceWorkload = {
	members: [
		{
			userId: 1,
			displayName: "Alice",
			open: 4,
			inProgress: 2,
			projects: [
				{ projectId: 7, name: "Mobile app", open: 2, inProgress: 1 },
				{ projectId: null, name: null, open: 2, inProgress: 1 },
			],
		},
		{ userId: 3, displayName: "Carol", open: 0, inProgress: 0, projects: [] },
	],
	unassigned: 0,
};

function capacityReport(): CapacityReport {
	return {
		week: { from: "2026-12-07", to: "2026-12-13" },
		members: [1, 3].map((userId) => ({
			userId,
			weeklyMinutes: null,
			exceptions: [],
			capacityMinutes: null,
			unavailable: false,
			plannedMinutes: 0,
			unscheduledMinutes: 0,
			overdueMinutes: 0,
			unestimated: 0,
			overloaded: false,
			focus: null,
		})),
	};
}

describe("TeamPage", () => {
	beforeEach(() => {
		mocks.get.mockReset().mockResolvedValue(WORKLOAD);
		mocks.listMemberItems.mockReset();
		mocks.getCapacity.mockReset().mockResolvedValue(capacityReport());
		mocks.refreshTick = 0;
		mocks.workspaceId = 5;
		mocks.role = "owner";
		mocks.userId = 1;
		mocks.workspace = {
			id: 5,
			name: "WS",
			role: "owner",
			isPersonal: false,
		};
		mocks.reloadWorkspaces.mockReset();
		mocks.showToast.mockReset();
		mocks.getWorkspaceMembers.mockReset().mockResolvedValue({
			members: [
				{
					userId: 1,
					username: "owner",
					displayName: "Owner User",
					role: "owner",
				},
				{
					userId: 3,
					username: "member",
					displayName: "Member User",
					role: "member",
				},
			],
			invites: [{ id: 11, username: "invited", role: "member" }],
		});
		mocks.getInviteLink.mockReset().mockResolvedValue({ link: null });
		mocks.addWorkspaceMember.mockReset();
		mocks.removeWorkspaceMember.mockReset();
		mocks.updateWorkspaceMemberRole.mockReset();
		mocks.transferWorkspaceOwnership.mockReset();
		mocks.cancelWorkspaceInvite.mockReset();
		mocks.createInviteLink.mockReset();
		mocks.revokeInviteLink.mockReset();
	});
	afterEach(cleanup);

	it("loads the workload again when the Board saw a change (#600)", async () => {
		mocks.get.mockResolvedValue(WORKLOAD);
		const { rerender } = render(<TeamPage />);
		await waitFor(() => expect(mocks.get).toHaveBeenCalledTimes(1));
		mocks.refreshTick = 1;
		rerender(<TeamPage />);
		await waitFor(() => expect(mocks.get).toHaveBeenCalledTimes(2));
	});

	it("lists project buckets, including Board, from the workload response", async () => {
		mocks.get.mockResolvedValue(WORKLOAD);
		render(<TeamPage />);

		expect(screen.getByRole("heading", { name: "Members" })).toBeTruthy();
		expect(screen.getByRole("heading", { name: "Workload" })).toBeTruthy();
		expect(await screen.findByRole("button", { name: "Invite" })).toBeTruthy();
		expect(
			await screen.findByRole("button", { name: "Create invite link" }),
		).toBeTruthy();
		expect(await screen.findByText("Member User")).toBeTruthy();
		expect(await screen.findByRole("button", { name: "Remove" })).toBeTruthy();
		expect(
			await screen.findByRole("combobox", { name: "Role for Member User" }),
		).toBeTruthy();
		expect(
			await screen.findByRole("button", { name: "Make owner" }),
		).toBeTruthy();
		expect(await screen.findByRole("button", { name: "Cancel" })).toBeTruthy();
		expect(
			await screen.findByRole("img", { name: /^Mobile app:/ }),
		).toBeTruthy();
		expect(screen.getByRole("img", { name: /^Board:/ })).toBeTruthy();
		expect(screen.getByRole("heading", { name: "Availability" })).toBeTruthy();
		expect(screen.queryByRole("button", { name: "Capacity" })).toBeNull();
		expect(mocks.getCapacity).toHaveBeenCalledTimes(1);
		expect(mocks.getCapacity).toHaveBeenCalledWith(5, "this");
		expect(mocks.get).toHaveBeenCalledWith(5);
	});

	it("renders nothing when no workspace is selected", () => {
		mocks.workspaceId = null;
		render(<TeamPage />);
		expect(screen.queryByRole("heading", { name: "Workload" })).toBeNull();
		expect(screen.queryByRole("heading", { name: "Members" })).toBeNull();
	});

	it("lets an admin invite and remove, not change roles or transfer", async () => {
		mocks.userId = 2;
		mocks.role = "admin";
		render(<TeamPage />);

		expect(await screen.findByRole("button", { name: "Invite" })).toBeTruthy();
		expect(
			await screen.findByRole("button", { name: "Create invite link" }),
		).toBeTruthy();
		expect(
			await screen.findAllByRole("button", { name: "Remove" }),
		).toHaveLength(1);
		expect(await screen.findByRole("button", { name: "Cancel" })).toBeTruthy();
		expect(
			screen.queryByRole("combobox", { name: "Role for Member User" }),
		).toBeNull();
		expect(screen.queryByRole("button", { name: "Make owner" })).toBeNull();
	});

	it("shows a plain member the list and the other Team regions only", async () => {
		mocks.userId = 3;
		mocks.role = "member";
		render(<TeamPage />);

		expect(screen.getByRole("heading", { name: "Members" })).toBeTruthy();
		expect(await screen.findByText("Member User")).toBeTruthy();
		expect(screen.getByRole("heading", { name: "Workload" })).toBeTruthy();
		expect(
			await screen.findByRole("heading", { name: "Availability" }),
		).toBeTruthy();
		expect(screen.queryByRole("button", { name: "Invite" })).toBeNull();
		expect(
			screen.queryByRole("button", { name: "Create invite link" }),
		).toBeNull();
		expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();
		expect(screen.queryByRole("combobox")).toBeNull();
		expect(screen.queryByRole("button", { name: "Make owner" })).toBeNull();
		expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
		expect(mocks.getInviteLink).not.toHaveBeenCalled();
	});

	it("drops a removed member from workload and availability", async () => {
		const remaining = WORKLOAD.members[0];
		if (!remaining) throw new Error("fixture missing");
		let releaseReload: (value: WorkspaceWorkload) => void = () => {};
		const reloaded = new Promise<WorkspaceWorkload>((resolve) => {
			releaseReload = resolve;
		});
		mocks.get.mockReset();
		mocks.get.mockResolvedValueOnce(WORKLOAD).mockReturnValueOnce(reloaded);
		mocks.removeWorkspaceMember.mockResolvedValue(undefined);
		render(<TeamPage />);

		expect(
			await screen.findByRole("button", { name: "Carol open items" }),
		).toBeTruthy();
		expect(screen.getByRole("heading", { name: "Availability" })).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "Remove" }));
		const dialog = screen.getByRole("dialog", { name: /Remove Member User/ });
		fireEvent.click(
			within(dialog).getByRole("button", { name: "Confirm remove" }),
		);
		await waitFor(() => {
			expect(screen.queryByText("Member User")).toBeNull();
		});
		await waitFor(() => {
			expect(mocks.get).toHaveBeenCalledTimes(2);
		});
		expect(screen.queryByText("Loading workload...")).toBeNull();
		expect(screen.getByRole("heading", { name: "Availability" })).toBeTruthy();

		releaseReload({ members: [remaining], unassigned: 2 });

		await waitFor(() => {
			expect(
				screen.queryByRole("button", { name: "Carol open items" }),
			).toBeNull();
		});
		expect(screen.getByText("2 unassigned")).toBeTruthy();
		expect(mocks.get).toHaveBeenCalledTimes(2);
		expect(mocks.getCapacity).toHaveBeenCalledTimes(2);
	});

	it("keeps Members and Workload visible before the workspace record loads", () => {
		mocks.workspace = null;
		render(<TeamPage />);

		expect(screen.getByRole("heading", { name: "Members" })).toBeTruthy();
		expect(screen.getByRole("heading", { name: "Workload" })).toBeTruthy();
		expect(mocks.getWorkspaceMembers).not.toHaveBeenCalled();
	});
});
