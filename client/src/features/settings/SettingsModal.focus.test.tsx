// Settings modal (#325) with the real invite section: opening Workspace from
// an Invite entry point must leave the username field focused, which the
// modal's own mount focus must not steal.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("../../api", () => ({
	api: { addWorkspaceMember: vi.fn() },
	ApiError: class ApiError extends Error {},
}));
vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({
		user: { id: 1, username: "demo" },
		activeWorkspaceId: 7,
		activeWorkspace: {
			id: 7,
			name: "Beta WS",
			role: "owner",
			isPersonal: false,
			memberCount: 3,
		},
		settings: { boardName: "Board", logoPath: "/logo.png" },
		reloadWorkspaces: vi.fn(),
	}),
}));
vi.mock("../../shared/ToastContext", () => ({ useShowToast: () => vi.fn() }));

function stub() {
	return () => null;
}
vi.mock("./ManageMembersSection", () => ({ default: stub() }));
vi.mock("./LeaveWorkspaceSection", () => ({ default: stub() }));
vi.mock("./TimezoneSection", () => ({ TimezoneSection: () => null }));
vi.mock("./WorkspaceIdentitySection", () => ({
	WorkspaceIdentitySection: stub(),
}));
vi.mock("./WorkloadLimitSection", () => ({ WorkloadLimitSection: stub() }));
vi.mock("./InviteLinkSection", () => ({ InviteLinkSection: stub() }));
vi.mock("./GithubSyncSection", () => ({ GithubSyncSection: stub() }));
vi.mock("./DangerZoneSection", () => ({ DangerZoneSection: stub() }));

import {
	SettingsModalProvider,
	useSettingsModal,
} from "./SettingsModalContext";

function Opener() {
	const { openSettings } = useSettingsModal();
	return (
		<button
			type="button"
			onClick={() => openSettings("workspace", { focusInvite: true })}
		>
			Invite
		</button>
	);
}

afterEach(cleanup);

it("focuses the invite username field when opened for an invite", () => {
	render(
		<SettingsModalProvider>
			<Opener />
		</SettingsModalProvider>,
	);
	fireEvent.click(screen.getByRole("button", { name: "Invite" }));
	const dialog = screen.getByRole("dialog", { name: "Settings" });
	const active = document.activeElement as HTMLElement;
	expect(dialog.contains(active)).toBe(true);
	expect(active.tagName).toBe("INPUT");
	expect(active.id).toContain("invite");
});
