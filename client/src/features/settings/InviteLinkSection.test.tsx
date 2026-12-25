import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getInviteLink = vi.fn();
const createInviteLink = vi.fn();
const revokeInviteLink = vi.fn();
const showToast = vi.fn();
const writeText = vi.fn();

vi.mock("../../api", () => ({
	api: {
		getInviteLink: (...a: unknown[]) => getInviteLink(...a),
		createInviteLink: (...a: unknown[]) => createInviteLink(...a),
		revokeInviteLink: (...a: unknown[]) => revokeInviteLink(...a),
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
	useShowToast: () => showToast,
}));

import { InviteLinkSection } from "./InviteLinkSection";

const TOKEN = "T".repeat(43);
const LINK = { token: TOKEN, expiresAt: "2030-01-08T00:00:00.000Z" };

function asRole(role: string) {
	mockUseWorkspace.mockReturnValue({
		activeWorkspace: { id: 7, name: "WS", role, isPersonal: false },
		activeWorkspaceId: 7,
	});
}

beforeEach(() => {
	vi.clearAllMocks();
	asRole("owner");
	writeText.mockResolvedValue(undefined);
	Object.defineProperty(navigator, "clipboard", {
		value: { writeText },
		configurable: true,
	});
});
afterEach(cleanup);

describe("InviteLinkSection", () => {
	it("renders nothing for plain members and never calls the API", () => {
		asRole("member");
		const { container } = render(<InviteLinkSection />);
		expect(container.innerHTML).toBe("");
		expect(getInviteLink).not.toHaveBeenCalled();
	});

	it("creates a link and copies it when none exists", async () => {
		getInviteLink.mockResolvedValue({ link: null });
		createInviteLink.mockResolvedValue({ link: LINK, created: true });
		render(<InviteLinkSection />);
		fireEvent.click(
			await screen.findByRole("button", { name: /create invite link/i }),
		);
		await waitFor(() =>
			expect(writeText).toHaveBeenCalledWith(
				`${window.location.origin}/invite/${TOKEN}`,
			),
		);
		expect(createInviteLink).toHaveBeenCalledWith(7, { ifMissing: true });
		expect(
			(screen.getByLabelText("Invite link") as HTMLInputElement).value,
		).toBe(`${window.location.origin}/invite/${TOKEN}`);
	});

	it("shows the existing link and copies it without creating a new one", async () => {
		getInviteLink.mockResolvedValue({ link: LINK });
		render(<InviteLinkSection />);
		fireEvent.click(await screen.findByRole("button", { name: /copy link/i }));
		await waitFor(() => expect(writeText).toHaveBeenCalled());
		expect(createInviteLink).not.toHaveBeenCalled();
	});

	it("regenerates after confirmation and shows the new token", async () => {
		const next = { ...LINK, token: "N".repeat(43) };
		getInviteLink.mockResolvedValue({ link: LINK });
		createInviteLink.mockResolvedValue({ link: next, created: true });
		render(<InviteLinkSection />);
		fireEvent.click(await screen.findByRole("button", { name: /regenerate/i }));
		fireEvent.click(
			await screen.findByRole("button", { name: /regenerate link/i }),
		);
		await waitFor(() =>
			expect(
				(screen.getByLabelText("Invite link") as HTMLInputElement).value,
			).toContain(next.token),
		);
		expect(createInviteLink).toHaveBeenCalledWith(7, { ifMissing: false });
	});

	it("revokes after confirmation and offers to create again", async () => {
		getInviteLink.mockResolvedValue({ link: LINK });
		revokeInviteLink.mockResolvedValue(undefined);
		render(<InviteLinkSection />);
		fireEvent.click(await screen.findByRole("button", { name: /^revoke$/i }));
		fireEvent.click(
			await screen.findByRole("button", { name: /revoke link/i }),
		);
		await screen.findByRole("button", { name: /create invite link/i });
		expect(revokeInviteLink).toHaveBeenCalledWith(7);
	});

	it("updates the other invite link after revoke", async () => {
		getInviteLink.mockResolvedValue({ link: LINK });
		revokeInviteLink.mockImplementation(async () => {
			getInviteLink.mockResolvedValue({ link: null });
		});
		render(
			<>
				<div role="region" aria-label="Header invite">
					<InviteLinkSection />
				</div>
				<div role="region" aria-label="Team invite">
					<InviteLinkSection />
				</div>
			</>,
		);
		const header = screen.getByRole("region", { name: "Header invite" });
		const team = screen.getByRole("region", { name: "Team invite" });
		await within(header).findByRole("button", { name: /^revoke$/i });
		await within(team).findByRole("button", { name: /^revoke$/i });

		fireEvent.click(within(header).getByRole("button", { name: /^revoke$/i }));
		fireEvent.click(
			within(header).getByRole("button", { name: /revoke link/i }),
		);

		await within(header).findByRole("button", { name: /create invite link/i });
		await within(team).findByRole("button", { name: /create invite link/i });
	});

	it("reports a clipboard failure without losing the link", async () => {
		getInviteLink.mockResolvedValue({ link: LINK });
		writeText.mockRejectedValue(new Error("denied"));
		render(<InviteLinkSection />);
		fireEvent.click(await screen.findByRole("button", { name: /copy link/i }));
		await waitFor(() =>
			expect(showToast).toHaveBeenCalledWith(
				expect.stringMatching(/couldn't copy/i),
				"error",
			),
		);
		expect(screen.getByLabelText("Invite link")).toBeTruthy();
	});
});
