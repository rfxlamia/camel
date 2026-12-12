// Shared harness for the BoardContext.*.test.tsx files: the EventSource
// stand-in, the signed-in user and the api stubs BoardProvider needs to mount.
// Each test file still calls `vi.stubGlobal("EventSource", MockEventSource)`
// and `vi.mock("../../api", ...)` with `apiModuleMock()` itself.
import { vi } from "vitest";
import { apiMock } from "../../shared/apiMock.test-support";
import type { User } from "../../types";

export class MockEventSource {
	static instances: MockEventSource[] = [];
	url: string;
	onopen: (() => void) | null = null;
	onmessage: ((event: { data: string }) => void) | null = null;
	close = vi.fn();
	constructor(url: string) {
		this.url = url;
		MockEventSource.instances.push(this);
	}
}

export const testUser: User = {
	id: 1,
	username: "alice",
	displayName: "Alice",
	emailVerified: true,
	needsUsername: false,
};

export type HarnessWorkspace = {
	id: number;
	name: string;
	role: string;
	isPersonal: boolean;
	memberCount: number;
};

export const workspaceA: HarnessWorkspace = {
	id: 7,
	name: "Workspace A",
	role: "member",
	isPersonal: false,
	memberCount: 2,
};

/** Stubs every api call BoardProvider + WorkspaceProvider make on mount. */
export function setupBoardContextApi({
	workspaces = [workspaceA],
	activity = { events: [] },
}: {
	workspaces?: HarnessWorkspace[];
	activity?: unknown;
} = {}): void {
	apiMock.getWorkspaces.mockResolvedValue({ workspaces, invites: [] });
	apiMock.getBoard.mockResolvedValue({ columns: [] });
	apiMock.getMetrics.mockResolvedValue(null);
	apiMock.getActivity.mockResolvedValue(activity);
	apiMock.getSettings.mockResolvedValue({ settings: {} });
	apiMock.heartbeat.mockResolvedValue({ ok: true });
	apiMock.getPresence.mockResolvedValue({ users: [] });
	apiMock.ticketIntake.getConfig.mockResolvedValue({ enabled: false });
	apiMock.focus.getConfig.mockResolvedValue({ enabled: false });
}
