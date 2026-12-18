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
import { PasswordSettings } from "./PasswordSettings";
import { ProfileDetails } from "./ProfileDetails";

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
	});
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
