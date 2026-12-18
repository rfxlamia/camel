// Brief skin for Settings identity, invite and members (#235): button atoms,
// form-group labels and card/list radius. Behavior is covered by the other
// settings tests.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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
	expect(el.className).toContain("bg-action");
	expect(el.className).toContain("rounded-pill");
	expect(el.className).toContain("inline-flex");
}

function expectSecondary(el: HTMLElement) {
	expect(el.className).toContain("border-line");
	expect(el.className).toContain("bg-secondary");
	expect(el.className).toContain("text-content");
	expect(el.className).toContain("rounded-pill");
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

describe("Members form controls (#362)", () => {
	const here = dirname(fileURLToPath(import.meta.url));
	const source = (name: string) => readFileSync(join(here, name), "utf8");

	const expectSharedSelect = (select: HTMLElement) => {
		expect(select.className).toContain("rounded-field");
		const wrapper = select.parentElement;
		expect(
			wrapper?.querySelectorAll('[data-slot="select-chevron"]'),
		).toHaveLength(1);
	};

	it("puts Invite and member roles on one shared Select", async () => {
		getWorkspaceMembers.mockResolvedValue({
			members: [
				{ userId: 1, username: "own", displayName: "Owner", role: "owner" },
				{ userId: 2, username: "mem", displayName: "Mia", role: "member" },
			],
			invites: [],
		});
		render(
			<>
				<InviteMemberSection />
				<ManageMembersSection
					workspaceId={7}
					currentUserId={1}
					currentUserRole="owner"
					showToast={vi.fn()}
				/>
			</>,
		);
		const inviteRole = screen.getByRole("combobox", { name: "Role" });
		const memberRole = await screen.findByRole("combobox", {
			name: "Role for Mia",
		});
		expectSharedSelect(inviteRole);
		expectSharedSelect(memberRole);
		expect(inviteRole.className).toContain("py-2");
		expect(memberRole.className).toContain("h-9");
		expect(memberRole.className).not.toContain("py-2");
	});

	it("links the Username error to the field", () => {
		render(<InviteMemberSection />);
		const username = screen.getByRole("textbox", { name: "Username" });
		fireEvent.keyDown(username, { key: "Enter" });
		expect(username.getAttribute("aria-invalid")).toBe("true");
		const errorId = username.getAttribute("aria-describedby") ?? "";
		expect(document.getElementById(errorId)?.textContent).toBe(
			"Username is required",
		);
	});

	it("keeps no local chevron or appearance reset", () => {
		for (const name of ["InviteMemberSection.tsx", "MemberRow.tsx"]) {
			const text = source(name);
			expect(text).not.toContain("<svg");
			expect(text).not.toContain("appearance-none");
		}
	});
});
