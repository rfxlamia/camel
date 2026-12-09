import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const updateSettings = vi.fn();
const refreshSettings = vi.fn();
const showToast = vi.fn();

const workspace: {
	activeWorkspaceId: number | null;
	activeWorkspace: { role: string } | null;
	settings: { boardName: string; logoPath: string; version: number };
	refreshSettings: () => Promise<void>;
} = {
	activeWorkspaceId: 7,
	activeWorkspace: { role: "owner" },
	settings: {
		boardName: "Orbit",
		logoPath: "/uploads/custom.png",
		version: 3,
	},
	refreshSettings: () => refreshSettings(),
};

vi.mock("../../api", () => ({
	api: {
		updateSettings: (...args: unknown[]) => updateSettings(...args),
		uploadLogo: vi.fn(),
	},
	ApiError: class ApiError extends Error {
		status: number;
		code?: string;
		constructor(message: string, status: number, code?: string) {
			super(message);
			this.status = status;
			this.code = code;
		}
	},
}));

vi.mock("../../shared/ToastContext", () => ({
	useShowToast: () => showToast,
}));

vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => workspace,
}));

import { ApiError } from "../../api";
import { WorkspaceLogoField } from "./WorkspaceLogoField";

const resetPayload = [{ key: "logo_path", textValue: "/logo.png", version: 3 }];

function resetWorkspace() {
	workspace.activeWorkspaceId = 7;
	workspace.activeWorkspace = { role: "owner" };
	workspace.settings = {
		boardName: "Orbit",
		logoPath: "/uploads/custom.png",
		version: 3,
	};
}

beforeEach(() => {
	resetWorkspace();
	updateSettings.mockResolvedValue({
		boardName: "Orbit",
		logoPath: "/logo.png",
		version: 4,
	});
	refreshSettings.mockResolvedValue(undefined);
});

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

describe("WorkspaceLogoField reset", () => {
	it("resets only the logo to the default Camel icon", async () => {
		render(<WorkspaceLogoField />);

		fireEvent.click(screen.getByRole("button", { name: "Reset to default" }));

		await waitFor(() =>
			expect(updateSettings).toHaveBeenCalledWith(7, resetPayload),
		);
		expect(updateSettings.mock.calls[0][1]).not.toEqual(
			expect.arrayContaining([expect.objectContaining({ key: "board_name" })]),
		);
		await waitFor(() => expect(refreshSettings).toHaveBeenCalledOnce());
		expect(showToast).toHaveBeenCalledWith("Settings saved", "success");
	});

	it("hides the reset button when the logo is already the default", () => {
		workspace.settings.logoPath = "/logo.png";
		render(<WorkspaceLogoField />);
		expect(
			screen.queryByRole("button", { name: "Reset to default" }),
		).toBeNull();
	});

	it("hides the reset button for a member", () => {
		workspace.activeWorkspace = { role: "member" };
		render(<WorkspaceLogoField />);
		expect(
			screen.queryByRole("button", { name: "Reset to default" }),
		).toBeNull();
	});

	it("shows the reset button for an admin", () => {
		workspace.activeWorkspace = { role: "admin" };
		render(<WorkspaceLogoField />);
		expect(
			screen.getByRole("button", { name: "Reset to default" }),
		).toBeTruthy();
	});

	it("does not call the API when there is no active workspace id", () => {
		workspace.activeWorkspaceId = null;
		render(<WorkspaceLogoField />);
		fireEvent.click(screen.getByRole("button", { name: "Reset to default" }));
		expect(updateSettings).not.toHaveBeenCalled();
	});

	it("ignores a second click while the reset is in flight", async () => {
		let release: (value: unknown) => void = () => {};
		updateSettings.mockImplementation(
			() =>
				new Promise((resolve) => {
					release = resolve;
				}),
		);
		render(<WorkspaceLogoField />);
		const button = screen.getByRole("button", { name: "Reset to default" });

		fireEvent.click(button);
		fireEvent.click(button);

		expect(updateSettings).toHaveBeenCalledTimes(1);
		release({
			boardName: "Orbit",
			logoPath: "/logo.png",
			version: 4,
		});
		await waitFor(() => expect(refreshSettings).toHaveBeenCalledOnce());
	});

	it("warns and refreshes when another edit wins the version", async () => {
		updateSettings.mockRejectedValue(
			new ApiError(
				"Someone else updated settings first.",
				409,
				"version_conflict",
			),
		);
		render(<WorkspaceLogoField />);
		fireEvent.click(screen.getByRole("button", { name: "Reset to default" }));

		await waitFor(() =>
			expect(showToast).toHaveBeenCalledWith(
				"Someone else updated settings first",
				"warning",
			),
		);
		expect(refreshSettings).toHaveBeenCalledOnce();
	});

	it("shows a permission toast without refreshing on 403", async () => {
		updateSettings.mockRejectedValue(new ApiError("forbidden", 403));
		render(<WorkspaceLogoField />);
		fireEvent.click(screen.getByRole("button", { name: "Reset to default" }));

		await waitFor(() =>
			expect(showToast).toHaveBeenCalledWith(
				"You don't have permission to edit workspace settings",
				"error",
			),
		);
		expect(refreshSettings).not.toHaveBeenCalled();
	});

	it("shows a generic save error for other failures", async () => {
		updateSettings.mockRejectedValue(new Error("offline"));
		render(<WorkspaceLogoField />);
		fireEvent.click(screen.getByRole("button", { name: "Reset to default" }));

		await waitFor(() =>
			expect(showToast).toHaveBeenCalledWith(
				"Couldn't save the settings. Check your connection and try again.",
				"error",
			),
		);
		expect(refreshSettings).not.toHaveBeenCalled();
	});
});
