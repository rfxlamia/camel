import { beforeEach, describe, expect, it, vi } from "vitest";

const createInviteLink = vi.fn();
vi.mock("../../api", () => ({
	api: {
		createInviteLink: (...a: unknown[]) => createInviteLink(...a),
	},
}));

import { ensureInviteLinkUrl } from "./inviteLink";

const link = { token: "A".repeat(43), expiresAt: "2030-01-01T00:00:00.000Z" };

beforeEach(() => vi.clearAllMocks());

describe("ensureInviteLinkUrl", () => {
	it("asks the server to keep an active link and reports whether it made one", async () => {
		createInviteLink.mockResolvedValue({ link, created: false });
		const r = await ensureInviteLinkUrl(1);
		expect(createInviteLink).toHaveBeenCalledWith(1, { ifMissing: true });
		expect(r).toEqual({
			url: `${window.location.origin}/invite/${link.token}`,
			created: false,
		});
	});

	it("shares one request between parallel callers in the same tab", async () => {
		createInviteLink.mockResolvedValue({ link, created: true });
		const [a, b] = await Promise.all([
			ensureInviteLinkUrl(2),
			ensureInviteLinkUrl(2),
		]);
		expect(a).toBe(b);
		expect(a.created).toBe(true);
		expect(createInviteLink).toHaveBeenCalledTimes(1);
	});

	it("does not cache across calls once settled", async () => {
		createInviteLink.mockResolvedValue({ link, created: false });
		await ensureInviteLinkUrl(3);
		await ensureInviteLinkUrl(3);
		expect(createInviteLink).toHaveBeenCalledTimes(2);
	});
});
