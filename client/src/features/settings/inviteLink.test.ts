import { beforeEach, describe, expect, it, vi } from "vitest";

const getInviteLink = vi.fn();
const createInviteLink = vi.fn();
vi.mock("../../api", () => ({
	api: {
		getInviteLink: (...a: unknown[]) => getInviteLink(...a),
		createInviteLink: (...a: unknown[]) => createInviteLink(...a),
	},
}));

import { ensureInviteLinkUrl } from "./inviteLink";

const link = { token: "A".repeat(43), expiresAt: "2030-01-01T00:00:00.000Z" };

beforeEach(() => vi.clearAllMocks());

describe("ensureInviteLinkUrl", () => {
	it("reuses an active link without creating", async () => {
		getInviteLink.mockResolvedValue({ link });
		const r = await ensureInviteLinkUrl(1);
		expect(r.created).toBe(false);
		expect(r.url).toBe(`${window.location.origin}/invite/${link.token}`);
		expect(createInviteLink).not.toHaveBeenCalled();
	});

	it("creates when there is none, and shares one request between parallel callers", async () => {
		getInviteLink.mockResolvedValue({ link: null });
		createInviteLink.mockResolvedValue({ link });
		const [a, b] = await Promise.all([
			ensureInviteLinkUrl(2),
			ensureInviteLinkUrl(2),
		]);
		expect(a).toBe(b);
		expect(a.created).toBe(true);
		expect(createInviteLink).toHaveBeenCalledTimes(1);
	});

	it("does not cache across calls once settled", async () => {
		getInviteLink.mockResolvedValue({ link });
		await ensureInviteLinkUrl(3);
		await ensureInviteLinkUrl(3);
		expect(getInviteLink).toHaveBeenCalledTimes(2);
	});
});
