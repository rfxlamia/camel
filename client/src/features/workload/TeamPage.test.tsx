import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CapacityReport, WorkspaceWorkload } from "./workloadTypes";

const mocks = vi.hoisted(() => ({
	get: vi.fn(),
	listMemberItems: vi.fn(),
	getCapacity: vi.fn(),
	workspaceId: 5 as number | null,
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
vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({
		activeWorkspaceId: mocks.workspaceId,
		settings: { workloadInProgressLimit: undefined },
		activeWorkspace: { role: "owner" },
		user: { id: 1 },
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
		mocks.get.mockReset();
		mocks.listMemberItems.mockReset();
		mocks.getCapacity.mockReset().mockResolvedValue(capacityReport());
		mocks.workspaceId = 5;
	});
	afterEach(cleanup);

	it("lists project buckets, including Board, from the workload response", async () => {
		mocks.get.mockResolvedValue(WORKLOAD);
		render(<TeamPage />);

		expect(screen.getByRole("heading", { name: "Workload" })).toBeTruthy();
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
	});
});
