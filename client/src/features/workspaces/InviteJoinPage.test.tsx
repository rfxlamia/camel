import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const previewInviteLink = vi.fn();
const joinInviteLink = vi.fn();
const reloadWorkspaces = vi.fn();
const attemptSwitchWorkspace = vi.fn();

const order: string[] = [];

vi.mock("../../api", () => ({
	api: {
		previewInviteLink: (...a: unknown[]) => previewInviteLink(...a),
		joinInviteLink: (...a: unknown[]) => joinInviteLink(...a),
	},
	ApiError: class ApiError extends Error {
		status: number;
		constructor(message: string, status: number) {
			super(message);
			this.status = status;
		}
	},
}));
vi.mock("../../shared/WorkspaceContext", () => ({
	useWorkspace: () => ({ reloadWorkspaces, attemptSwitchWorkspace }),
}));

import { ApiError } from "../../api";
import { ToastProvider } from "../../shared/ToastContext";
import { InviteJoinPage } from "./InviteJoinPage";
import { peekPendingInvite, savePendingInvite } from "./pendingInvite";

const TOKEN = "T".repeat(43);

function Where() {
	return <div data-testid="where">{useLocation().pathname}</div>;
}

function renderPage() {
	return render(
		<ToastProvider>
			<MemoryRouter initialEntries={[`/invite/${TOKEN}`]}>
				<Routes>
					<Route path="/invite/:token" element={<InviteJoinPage />} />
					<Route path="*" element={<Where />} />
				</Routes>
			</MemoryRouter>
		</ToastProvider>,
	);
}

const valid = {
	status: "valid",
	workspace: { id: 9, name: "Acme" },
	alreadyMember: false,
};

beforeEach(() => {
	vi.clearAllMocks();
	order.length = 0;
	reloadWorkspaces.mockImplementation(async () => {
		order.push("reload");
		return [];
	});
	attemptSwitchWorkspace.mockImplementation(() => {
		order.push("switch");
		return true;
	});
});
afterEach(cleanup);

describe("InviteJoinPage", () => {
	it("consumes the waiting token when the page opens", async () => {
		savePendingInvite(TOKEN);
		previewInviteLink.mockResolvedValue(valid);
		renderPage();
		await screen.findByRole("heading", { name: /invited to Acme/ });
		expect(peekPendingInvite()).toBeNull();
	});

	it("shows the workspace and does not join on open", async () => {
		previewInviteLink.mockResolvedValue(valid);
		renderPage();
		await screen.findByRole("heading", { name: /invited to Acme/ });
		expect(screen.getByRole("button", { name: "Join Workspace" })).toBeTruthy();
		expect(previewInviteLink).toHaveBeenCalledWith(TOKEN);
		expect(joinInviteLink).not.toHaveBeenCalled();
	});

	it("joins once on a double click, then reloads, switches and goes to the board", async () => {
		previewInviteLink.mockResolvedValue(valid);
		joinInviteLink.mockResolvedValue({ id: 9, name: "Acme" });
		renderPage();
		const button = await screen.findByRole("button", {
			name: "Join Workspace",
		});
		fireEvent.click(button);
		fireEvent.click(button);
		await waitFor(() =>
			expect(screen.getByTestId("where").textContent).toBe("/board"),
		);
		expect(joinInviteLink).toHaveBeenCalledTimes(1);
		expect(order).toEqual(["reload", "switch"]);
		expect(attemptSwitchWorkspace).toHaveBeenCalledWith(9);
	});

	it("shows the invalid state without Join and never joins", async () => {
		previewInviteLink.mockResolvedValue({ status: "invalid" });
		renderPage();
		await screen.findByRole("heading", { name: /no longer valid/ });
		expect(
			screen.queryByRole("button", { name: /join workspace/i }),
		).toBeNull();
		expect(joinInviteLink).not.toHaveBeenCalled();
	});

	it("flips to invalid, with no Join, when the link was revoked after the page opened", async () => {
		previewInviteLink.mockResolvedValue(valid);
		joinInviteLink.mockRejectedValue(new ApiError("gone", 404));
		renderPage();
		fireEvent.click(
			await screen.findByRole("button", { name: "Join Workspace" }),
		);
		await screen.findByRole("heading", { name: /no longer valid/ });
		expect(
			screen.queryByRole("button", { name: /join workspace/i }),
		).toBeNull();
		expect(reloadWorkspaces).not.toHaveBeenCalled();
	});

	it("tells existing members they already belong, with no Join, and opens the workspace", async () => {
		previewInviteLink.mockResolvedValue({ ...valid, alreadyMember: true });
		renderPage();
		await screen.findByRole("heading", { name: /already belong to Acme/ });
		expect(
			screen.queryByRole("button", { name: /join workspace/i }),
		).toBeNull();
		fireEvent.click(screen.getByRole("button", { name: "Open workspace" }));
		await waitFor(() =>
			expect(screen.getByTestId("where").textContent).toBe("/board"),
		);
		expect(attemptSwitchWorkspace).toHaveBeenCalledWith(9);
		expect(joinInviteLink).not.toHaveBeenCalled();
	});

	it("turns a 409 on join into the already-member state", async () => {
		previewInviteLink.mockResolvedValue(valid);
		joinInviteLink.mockRejectedValue(new ApiError("dup", 409));
		renderPage();
		fireEvent.click(
			await screen.findByRole("button", { name: "Join Workspace" }),
		);
		await screen.findByRole("heading", { name: /already belong/ });
	});

	it("keeps Join available after another failure and shows a toast", async () => {
		previewInviteLink.mockResolvedValue(valid);
		joinInviteLink.mockRejectedValue(new Error("network"));
		renderPage();
		fireEvent.click(
			await screen.findByRole("button", { name: "Join Workspace" }),
		);
		await screen.findByRole("status");
		expect(
			(
				screen.getByRole("button", {
					name: "Join Workspace",
				}) as HTMLButtonElement
			).disabled,
		).toBe(false);
	});

	it("offers a retry, not an invalid message, when the preview request fails", async () => {
		previewInviteLink.mockRejectedValueOnce(new Error("offline"));
		previewInviteLink.mockResolvedValueOnce(valid);
		renderPage();
		await screen.findByRole("heading", { name: /couldn't check/i });
		expect(screen.queryByText(/no longer valid/)).toBeNull();
		fireEvent.click(screen.getByRole("button", { name: "Try again" }));
		await screen.findByRole("heading", { name: /invited to Acme/ });
	});

	it("tells the user they joined, and stays on the page, when Focus blocks the switch (#395)", async () => {
		previewInviteLink.mockResolvedValue(valid);
		joinInviteLink.mockResolvedValue({ id: 9, name: "Acme" });
		attemptSwitchWorkspace.mockReturnValue(false);
		renderPage();
		fireEvent.click(
			await screen.findByRole("button", { name: "Join Workspace" }),
		);
		await screen.findByRole("heading", { name: "You joined Acme" });
		expect(screen.getByText(/focus session/i)).toBeTruthy();
		expect(screen.queryByTestId("where")).toBeNull();

		// A failed refresh must preserve the Focus explanation.
		reloadWorkspaces.mockRejectedValueOnce(new Error("offline"));
		fireEvent.click(screen.getByRole("button", { name: "Open workspace" }));
		await screen.findByRole("status");
		expect(screen.getByText(/focus session/i)).toBeTruthy();

		// Still blocked: the page keeps saying they joined.
		fireEvent.click(screen.getByRole("button", { name: "Open workspace" }));
		await waitFor(() =>
			expect(attemptSwitchWorkspace).toHaveBeenCalledTimes(2),
		);
		expect(
			screen.getByRole("heading", { name: "You joined Acme" }),
		).toBeTruthy();
		expect(screen.queryByTestId("where")).toBeNull();

		// Focus ended: Open workspace now goes to the board.
		attemptSwitchWorkspace.mockReturnValue(true);
		fireEvent.click(screen.getByRole("button", { name: "Open workspace" }));
		await waitFor(() =>
			expect(screen.getByTestId("where").textContent).toBe("/board"),
		);
		expect(joinInviteLink).toHaveBeenCalledTimes(1);
	});

	it("keeps saying they joined when the refresh fails first and Focus then blocks the switch (#446)", async () => {
		previewInviteLink.mockResolvedValue(valid);
		joinInviteLink.mockResolvedValue({ id: 9, name: "Acme" });
		reloadWorkspaces.mockRejectedValueOnce(new Error("offline"));
		attemptSwitchWorkspace.mockReturnValue(false);
		renderPage();
		fireEvent.click(
			await screen.findByRole("button", { name: "Join Workspace" }),
		);
		await screen.findByRole("heading", { name: "You joined Acme" });
		expect(screen.queryByText(/nothing to join/)).toBeNull();

		// The refresh works now, but Focus blocks the switch.
		fireEvent.click(screen.getByRole("button", { name: "Open workspace" }));
		await screen.findByText(/focus session/i);
		expect(
			screen.getByRole("heading", { name: "You joined Acme" }),
		).toBeTruthy();
		expect(joinInviteLink).toHaveBeenCalledTimes(1);
	});

	it("repeats that they joined when the refresh fails again (#446)", async () => {
		previewInviteLink.mockResolvedValue(valid);
		joinInviteLink.mockResolvedValue({ id: 9, name: "Acme" });
		reloadWorkspaces.mockRejectedValue(new Error("offline"));
		renderPage();
		fireEvent.click(
			await screen.findByRole("button", { name: "Join Workspace" }),
		);
		const open = await screen.findByRole("button", { name: "Open workspace" });
		// Flush the second failure, so the toast read below is the new one.
		await act(async () => {
			fireEvent.click(open);
		});
		expect(reloadWorkspaces).toHaveBeenCalledTimes(2);
		expect(screen.getByRole("status").textContent).toMatch(/^You joined Acme/);
	});

	it("keeps an existing member on the page with the Focus message when the switch is blocked", async () => {
		previewInviteLink.mockResolvedValue({ ...valid, alreadyMember: true });
		attemptSwitchWorkspace.mockReturnValue(false);
		renderPage();
		fireEvent.click(
			await screen.findByRole("button", { name: "Open workspace" }),
		);
		await screen.findByText(/focus session/i);
		expect(
			screen.getByRole("heading", { name: /already belong to Acme/ }),
		).toBeTruthy();
		expect(screen.queryByTestId("where")).toBeNull();
	});

	it.each([
		true,
		false,
	])("retries a failed workspace refresh without joining again (alreadyMember=%s)", async (alreadyMember) => {
		previewInviteLink.mockResolvedValue({ ...valid, alreadyMember });
		joinInviteLink.mockResolvedValue(valid.workspace);
		reloadWorkspaces.mockRejectedValueOnce(new Error("offline"));
		renderPage();
		fireEvent.click(
			await screen.findByRole("button", {
				name: alreadyMember ? "Open workspace" : "Join Workspace",
			}),
		);
		const toast = await screen.findByRole("status");
		expect(toast.getAttribute("aria-live")).toBe("assertive");
		expect(toast.textContent).toBe(
			alreadyMember
				? "Couldn't refresh the workspace list. Try again."
				: "You joined Acme, but we couldn't refresh the workspace list. Try opening it again.",
		);
		expect(attemptSwitchWorkspace).not.toHaveBeenCalled();
		fireEvent.click(screen.getByRole("button", { name: "Open workspace" }));
		await waitFor(() =>
			expect(screen.getByTestId("where").textContent).toBe("/board"),
		);
		expect(joinInviteLink).toHaveBeenCalledTimes(alreadyMember ? 0 : 1);
	});
});
