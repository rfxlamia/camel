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
	settings: {
		boardName: string;
		logoPath: string;
		workloadInProgressLimit?: number;
		version: number;
	};
	settingsVersion: number;
	refreshSettings: () => Promise<void>;
} = {
	activeWorkspaceId: 7,
	activeWorkspace: { role: "owner" },
	settings: { boardName: "Orbit", logoPath: "/logo.png", version: 3 },
	settingsVersion: 3,
	refreshSettings: () => refreshSettings(),
};

vi.mock("../../api", () => ({
	api: {
		updateSettings: (...args: unknown[]) => updateSettings(...args),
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
import { WorkloadLimitSection } from "./WorkloadLimitSection";

const LABEL = "In-progress limit per person";

function input() {
	return screen.getByLabelText(LABEL) as HTMLInputElement;
}

function saveButton() {
	return screen.getByRole("button", { name: "Save" }) as HTMLButtonElement;
}

beforeEach(() => {
	workspace.activeWorkspaceId = 7;
	workspace.activeWorkspace = { role: "owner" };
	workspace.settings = {
		boardName: "Orbit",
		logoPath: "/logo.png",
		workloadInProgressLimit: 3,
		version: 3,
	};
	workspace.settingsVersion = 3;
	updateSettings.mockReset().mockResolvedValue({});
	refreshSettings.mockReset().mockResolvedValue(undefined);
	showToast.mockReset();
});

afterEach(cleanup);

describe("WorkloadLimitSection", () => {
	it("shows the saved limit in a Workload section", () => {
		render(<WorkloadLimitSection />);
		expect(screen.getByRole("button", { name: "Workload" })).toBeTruthy();
		expect(input().value).toBe("3");
		expect(saveButton().disabled).toBe(true);
	});

	it("saves a new limit as a canonical string", async () => {
		render(<WorkloadLimitSection />);
		fireEvent.change(input(), { target: { value: " 5 " } });
		expect(saveButton().disabled).toBe(false);
		fireEvent.click(saveButton());
		await waitFor(() => expect(refreshSettings).toHaveBeenCalled());
		expect(updateSettings).toHaveBeenCalledWith(7, [
			{ key: "workload_in_progress_limit", textValue: "5", version: 3 },
		]);
		expect(showToast).toHaveBeenCalledWith("Settings saved", "success");
	});

	it.each([
		"0",
		"1000",
		"1.5",
		"",
	])("blocks %j with an inline error", (value) => {
		render(<WorkloadLimitSection />);
		fireEvent.change(input(), { target: { value } });
		expect(saveButton().disabled).toBe(true);
		expect(input().getAttribute("aria-invalid")).toBe("true");
		expect(screen.getByRole("alert").textContent).toBe(
			"Enter a whole number from 1 to 999",
		);
		const describedBy = input().getAttribute("aria-describedby") ?? "";
		expect(describedBy).toContain(screen.getByRole("alert").id);
	});

	it("is read-only for a plain member", () => {
		workspace.activeWorkspace = { role: "member" };
		render(<WorkloadLimitSection />);
		expect(input().disabled).toBe(true);
		expect(input().value).toBe("3");
	});

	it("waits for settings before showing a value", () => {
		workspace.settings = {
			boardName: "Orbit",
			logoPath: "/logo.png",
			version: 0,
		};
		render(<WorkloadLimitSection />);
		expect(input().disabled).toBe(true);
		expect(input().value).toBe("");
		expect(screen.queryByRole("alert")).toBeNull();
		expect(input().getAttribute("aria-invalid")).toBe("false");
	});

	it("handles a version conflict and a lost permission", async () => {
		updateSettings.mockRejectedValueOnce(
			new ApiError("stale", 409, "version_conflict"),
		);
		render(<WorkloadLimitSection />);
		fireEvent.change(input(), { target: { value: "4" } });
		fireEvent.click(saveButton());
		await waitFor(() =>
			expect(showToast).toHaveBeenCalledWith(
				"Someone else updated settings first",
				"warning",
			),
		);
		expect(refreshSettings).toHaveBeenCalled();

		updateSettings.mockRejectedValueOnce(new ApiError("no", 403));
		fireEvent.click(saveButton());
		await waitFor(() =>
			expect(showToast).toHaveBeenCalledWith(
				"You don't have permission to edit workspace settings",
				"error",
			),
		);
	});

	it("shows a server validation message inline", async () => {
		updateSettings.mockRejectedValueOnce(
			new ApiError(
				"workload_in_progress_limit must be an integer between 1 and 999",
				400,
			),
		);
		render(<WorkloadLimitSection />);
		fireEvent.change(input(), { target: { value: "4" } });
		fireEvent.click(saveButton());
		expect((await screen.findByRole("alert")).textContent).toBe(
			"workload_in_progress_limit must be an integer between 1 and 999",
		);
	});
});
