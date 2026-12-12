import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getGithubConnection = vi.fn();
const connectGithubRepo = vi.fn();
const disconnectGithubRepo = vi.fn();

vi.mock("../../api", () => ({
	api: {
		getGithubConnection: (...a: unknown[]) => getGithubConnection(...a),
		connectGithubRepo: (...a: unknown[]) => connectGithubRepo(...a),
		disconnectGithubRepo: (...a: unknown[]) => disconnectGithubRepo(...a),
	},
	ApiError: class ApiError extends Error {
		status: number;
		constructor(message: string, status: number) {
			super(message);
			this.status = status;
		}
	},
}));

const showToast = vi.fn();
const mockUseWorkspace = vi.fn();
vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => mockUseWorkspace(),
}));
vi.mock("../../shared/ToastContext", () => ({
	useShowToast: () => showToast,
}));

import { ApiError } from "../../api";
import { GithubSyncSection } from "./GithubSyncSection";

const connection = {
	repoFullName: "Acme/App",
	connectedBy: { id: 3, displayName: "Rani" },
	createdAt: "2026-12-12T00:00:00.000Z",
	active: true,
};

function asRole(role: string, workspaceId = 7) {
	mockUseWorkspace.mockReturnValue({
		activeWorkspaceId: workspaceId,
		activeWorkspace: { id: workspaceId, name: "Acme", role, isPersonal: false },
	});
}

const repoInput = () => screen.queryByRole("textbox", { name: /repository/i });
const connectButton = () => screen.queryByRole("button", { name: "Connect" });
const disconnectButton = () =>
	screen.queryByRole("button", { name: "Disconnect" });

describe("GithubSyncSection", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		getGithubConnection.mockResolvedValue({ connection: null });
	});
	afterEach(cleanup);

	it("shows members the connected repo without any controls", async () => {
		asRole("member");
		getGithubConnection.mockResolvedValue({ connection });

		render(<GithubSyncSection />);

		expect(await screen.findByText(/Acme\/App/)).toBeTruthy();
		expect(getGithubConnection).toHaveBeenCalledWith(7);
		expect(repoInput()).toBeNull();
		expect(connectButton()).toBeNull();
		expect(disconnectButton()).toBeNull();
	});

	it("says syncing is paused when the connecting admin lost their role", async () => {
		asRole("member");
		getGithubConnection.mockResolvedValue({
			connection: { ...connection, active: false },
		});

		render(<GithubSyncSection />);

		expect(
			await screen.findByText(/Rani is no longer an admin.*paused/i),
		).toBeTruthy();
	});

	it("lets an admin connect a repo", async () => {
		asRole("admin");
		connectGithubRepo.mockResolvedValue({ connection });
		render(<GithubSyncSection />);

		const input = await screen.findByRole("textbox", { name: /repository/i });
		fireEvent.change(input, { target: { value: "  acme/app " } });
		fireEvent.click(connectButton()!);

		await waitFor(() =>
			expect(connectGithubRepo).toHaveBeenCalledWith(7, "acme/app"),
		);
		expect(await screen.findByText(/Acme\/App/)).toBeTruthy();
		expect(showToast).toHaveBeenCalledWith(
			expect.stringContaining("Acme/App"),
			"success",
		);
		expect(repoInput()).toBeNull();
	});

	it("shows the server's message when the repo can't be connected", async () => {
		asRole("owner");
		connectGithubRepo.mockRejectedValue(
			new ApiError("Install the Camel GitHub App on it.", 422),
		);
		render(<GithubSyncSection />);

		const input = await screen.findByRole("textbox", { name: /repository/i });
		fireEvent.change(input, { target: { value: "acme/secret" } });
		fireEvent.click(connectButton()!);

		await waitFor(() =>
			expect(showToast).toHaveBeenCalledWith(
				"Install the Camel GitHub App on it.",
				"error",
			),
		);
		expect(repoInput()).toBeTruthy();
	});

	it("offers only Disconnect while a repo is connected, and asks first", async () => {
		asRole("admin");
		getGithubConnection.mockResolvedValue({ connection });
		disconnectGithubRepo.mockResolvedValue({ connection: null });
		render(<GithubSyncSection />);

		fireEvent.click(await screen.findByRole("button", { name: "Disconnect" }));
		expect(repoInput()).toBeNull();
		const dialog = screen.getByRole("dialog");
		fireEvent.click(
			within(dialog).getByRole("button", { name: /disconnect acme\/app/i }),
		);

		await waitFor(() => expect(disconnectGithubRepo).toHaveBeenCalledWith(7));
		expect(
			await screen.findByRole("textbox", { name: /repository/i }),
		).toBeTruthy();
	});

	it("keeps a connect that finishes after a workspace switch out of the new workspace", async () => {
		asRole("admin", 7);
		let finishConnect: (value: unknown) => void = () => {};
		connectGithubRepo.mockImplementation(
			() =>
				new Promise((resolve) => {
					finishConnect = resolve;
				}),
		);
		const { rerender } = render(<GithubSyncSection />);
		const input = await screen.findByRole("textbox", { name: /repository/i });
		fireEvent.change(input, { target: { value: "acme/app" } });
		fireEvent.click(connectButton()!);
		await waitFor(() =>
			expect(connectGithubRepo).toHaveBeenCalledWith(7, "acme/app"),
		);

		asRole("admin", 8);
		rerender(<GithubSyncSection />);
		await waitFor(() => expect(getGithubConnection).toHaveBeenCalledWith(8));
		expect(await screen.findByText("No repository connected.")).toBeTruthy();

		finishConnect({ connection });
		await new Promise((r) => setTimeout(r, 0));
		expect(screen.queryByText(/Acme\/App/)).toBeNull();
		expect(screen.getByText("No repository connected.")).toBeTruthy();
		expect(connectButton()).toBeTruthy();
	});
});
