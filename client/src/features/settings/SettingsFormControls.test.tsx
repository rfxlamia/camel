// #362 wave 2: the Settings forms render the shared field controls
// (shared/ui/formControls) and keep their names, states and validation.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	api: {
		updateProfile: vi.fn(),
		setPassword: vi.fn(),
		changePassword: vi.fn(),
		getGithubConnection: vi.fn(),
		getTimezone: vi.fn(),
		setTimezone: vi.fn(),
		updateBoardSettings: vi.fn(),
	},
}));

vi.mock("../../api", () => ({
	api: mocks.api,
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

import ChangePasswordSection from "./ChangePasswordSection";
import { GithubSyncSection } from "./GithubSyncSection";
import { PasswordSettings } from "./PasswordSettings";
import { ProfileDetails } from "./ProfileDetails";
import { TimezoneSection } from "./TimezoneSection";
import { WorkloadLimitSection } from "./WorkloadLimitSection";
import { WorkspaceIdentitySection } from "./WorkspaceIdentitySection";

const here = dirname(fileURLToPath(import.meta.url));
const source = (name: string) => readFileSync(join(here, name), "utf8");

/** A default-variant shared field: theme radius, 40px, no local radius. */
function expectDefaultField(el: HTMLElement) {
	expect(el.className).toContain("rounded-field");
	expect(el.className).toContain("h-10");
	expect(el.className).not.toContain("rounded-md");
}

beforeEach(() => {
	mockUseWorkspace.mockReturnValue({
		user: {
			id: 1,
			username: "ada",
			displayName: "Ada",
			email: "a@example.org",
			emailVerified: true,
		},
		onDisplayNameChange: vi.fn(),
		activeWorkspace: {
			id: 7,
			name: "Beta WS",
			role: "owner",
			isPersonal: false,
			memberCount: 3,
		},
		activeWorkspaceId: 7,
		settings: { boardName: "Board", logoUrl: null, workloadInProgressLimit: 3 },
		settingsVersion: 1,
		refreshSettings: vi.fn(),
		reloadWorkspaces: vi.fn(),
	});
	mocks.api.getGithubConnection.mockResolvedValue({ connection: null });
	mocks.api.getTimezone.mockResolvedValue({ timezone: "Asia/Jakarta" });
});

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

describe("Profile and security forms (#362 wave 2)", () => {
	it("renders Display name as a shared default field", () => {
		render(<ProfileDetails />);
		const input = screen.getByLabelText("Display name");
		expectDefaultField(input);
		expect(input.className).not.toContain("font-normal");
		expect((input as HTMLInputElement).required).toBe(true);
		expect((input as HTMLInputElement).maxLength).toBe(50);
		// The field stays editable when the name is unchanged (only Save waits).
		expect((input as HTMLInputElement).disabled).toBe(false);
	});

	it("renders the recovery password as a shared field marked invalid on error", () => {
		render(<PasswordSettings />);
		const input = screen.getByPlaceholderText("At least 8 characters");
		expectDefaultField(input);
		expect(input.getAttribute("aria-invalid")).toBeNull();
		fireEvent.change(input, { target: { value: "abc" } });
		fireEvent.keyDown(input, { key: "Enter" });
		expect(
			screen.getByText("Password must be at least 8 characters"),
		).toBeTruthy();
		expect(input.getAttribute("aria-invalid")).toBe("true");
		fireEvent.change(input, { target: { value: "abcd" } });
		expect(input.getAttribute("aria-invalid")).toBeNull();
	});

	it("renders the change-password fields as shared fields; only confirm turns invalid", () => {
		render(<ChangePasswordSection />);
		const current = screen.getByLabelText("Current password");
		const next = screen.getByLabelText("New password");
		const confirm = screen.getByLabelText("Confirm new password");
		for (const el of [current, next, confirm]) expectDefaultField(el);

		fireEvent.change(current, { target: { value: "old-password" } });
		fireEvent.change(next, { target: { value: "new-password-1" } });
		fireEvent.change(confirm, { target: { value: "new-password-2" } });
		fireEvent.click(screen.getByRole("button", { name: "Change Password" }));
		expect(screen.getByText("Passwords don't match")).toBeTruthy();
		expect(confirm.getAttribute("aria-invalid")).toBe("true");
		expect(current.hasAttribute("aria-invalid")).toBe(false);
		expect(next.hasAttribute("aria-invalid")).toBe(false);

		fireEvent.change(next, { target: { value: "new-password-2" } });
		expect(confirm.hasAttribute("aria-invalid")).toBe(false);
	});

	it("drops the old input atoms from the profile and security forms", () => {
		for (const file of [
			"ProfileDetails.tsx",
			"PasswordSettings.tsx",
			"ChangePasswordSection.tsx",
		])
			expect(source(file)).not.toMatch(/input(Base|Ok|Err)Class/);
	});
});

describe("Workspace forms (#362 wave 2)", () => {
	it("renders Workspace name and Board name as shared fields, invalid when empty", () => {
		render(<WorkspaceIdentitySection />);
		for (const name of ["Workspace name", "Board name"]) {
			const input = screen.getByLabelText(name);
			expectDefaultField(input);
			expect(input.className).toContain("text-sm");
			// 14px on fine pointers; only the coarse-pointer variant is base size.
			expect(input.className.split(" ")).not.toContain("text-base");
			expect(input.getAttribute("aria-invalid")).not.toBe("true");
			fireEvent.change(input, { target: { value: "" } });
			expect(input.getAttribute("aria-invalid")).toBe("true");
		}
	});

	it("renders the workload limit as a shared field that keeps its error wiring", () => {
		render(<WorkloadLimitSection />);
		const input = screen.getByLabelText("In-progress limit per person");
		expectDefaultField(input);
		expect(input.className).toContain("w-24");
		expect(input.getAttribute("aria-invalid")).toBe("false");
		fireEvent.change(input, { target: { value: "abc" } });
		expect(input.getAttribute("aria-invalid")).toBe("true");
		expect(input.getAttribute("aria-describedby")).toContain(
			"workloadInProgressLimit-error",
		);
	});

	it("renders the GitHub repository field as a shared field", async () => {
		render(<GithubSyncSection />);
		expectDefaultField(await screen.findByLabelText("GitHub repository"));
	});

	it("renders the timezone picker as the shared select", async () => {
		const { container } = render(
			<TimezoneSection workspaceId={7} canEdit={true} />,
		);
		const select = await screen.findByRole("combobox", {
			name: "Workspace timezone",
		});
		expectDefaultField(select);
		expect(
			container.querySelector('[data-slot="select-chevron"]'),
		).not.toBeNull();
	});

	it("drops the old input atoms from the workspace forms", () => {
		for (const file of [
			"WorkspaceIdentitySection.tsx",
			"WorkloadLimitSection.tsx",
			"GithubSyncSection.tsx",
			"TimezoneSection.tsx",
		])
			expect(source(file)).not.toMatch(/input(Base|Ok|Err)Class/);
	});
});
