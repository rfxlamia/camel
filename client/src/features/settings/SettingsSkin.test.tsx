// @vitest-environment jsdom
// Brief skin for Settings identity, invite and members (#235): button atoms,
// form-group labels and card/list radius. Behavior is covered by the other
// settings tests.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getWorkspaceMembers = vi.fn();

vi.mock("../../api", () => ({
	api: {
		getWorkspaceMembers: (...a: unknown[]) => getWorkspaceMembers(...a),
	},
	ApiError: class ApiError extends Error {
		status = 500;
	},
}));

const mockUseWorkspace = vi.fn();
vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => mockUseWorkspace(),
}));

vi.mock("../../shared/ToastContext", () => ({
	useShowToast: () => vi.fn(),
}));

import { InviteMemberSection } from "./InviteMemberSection";
import ManageMembersSection from "./ManageMembersSection";
import { SettingsSection } from "./SettingsSection";
import { WorkspaceIdentitySection } from "./WorkspaceIdentitySection";

function expectPrimary(el: HTMLElement) {
	expect(el.className).toContain("bg-ink");
	expect(el.className).toContain("rounded-full");
	expect(el.className).toContain("inline-flex");
}

function expectSecondary(el: HTMLElement) {
	expect(el.className).toContain("border-neutral-200");
	expect(el.className).toContain("bg-white");
	expect(el.className).toContain("text-ink");
	expect(el.className).toContain("rounded-full");
}

beforeEach(() => {
	mockUseWorkspace.mockReturnValue({
		activeWorkspace: {
			id: 7,
			name: "Beta WS",
			role: "owner",
			isPersonal: false,
			memberCount: 3,
		},
		activeWorkspaceId: 7,
		settings: { boardName: "Board", logoUrl: null },
		settingsVersion: 1,
		refreshSettings: vi.fn(),
		reloadWorkspaces: vi.fn(),
	});
});

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

describe("Settings brief skin", () => {
	it("gives the section card a brief shadow and semibold title", () => {
		render(
			<SettingsSection title="Identity">
				<p>Body</p>
			</SettingsSection>,
		);
		const toggle = screen.getByRole("button", { name: "Identity" });
		expect(toggle.parentElement?.className).toContain("shadow-md");
		expect(toggle.parentElement?.className).toContain("rounded-lg");
		expect(toggle.className).toContain("font-semibold");
	});

	it("uses the primary atom for Invite", () => {
		render(<InviteMemberSection />);
		expectPrimary(screen.getByRole("button", { name: "Invite" }));
	});

	it("uses form-group labels and primary Save buttons for identity", () => {
		render(<WorkspaceIdentitySection />);
		const label = screen.getByText("Workspace name");
		expect(label.className).toContain("font-semibold");
		expect(label.className).toContain("text-neutral-700");
		const saves = screen.getAllByRole("button", { name: "Save" });
		expect(saves.length).toBeGreaterThan(0);
		for (const save of saves) expectPrimary(save);
	});

	it("uses a rounded-lg member list and secondary Make owner", async () => {
		getWorkspaceMembers.mockResolvedValue({
			members: [
				{ userId: 1, username: "own", displayName: "Owner", role: "owner" },
				{ userId: 2, username: "mem", displayName: "Mia", role: "member" },
			],
			invites: [],
		});
		render(
			<ManageMembersSection
				workspaceId={7}
				currentUserId={1}
				currentUserRole="owner"
				showToast={vi.fn()}
			/>,
		);
		const makeOwner = await screen.findByRole("button", {
			name: "Make owner",
		});
		expectSecondary(makeOwner);
		expect(makeOwner.closest("ul")?.className).toContain("rounded-lg");
		expect(screen.getByText("@mem").className).toContain("text-neutral-600");
	});
});
