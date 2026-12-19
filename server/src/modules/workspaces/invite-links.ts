import { Router } from "express";
import { sql } from "kysely";
import { z } from "zod";
import { db } from "../../db/kysely.js";
import { checkActorCanManage, lookupMembership } from "../../lib/helpers.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { workspaceIdParam } from "../../validators/schemas.js";
import {
	deriveInviteLinkToken,
	hashInviteLinkToken,
	INVITE_LINK_TTL_MS,
	newInviteLinkNonce,
} from "./invite-link-token.js";

export const inviteLinksRouter = Router({ mergeParams: true });

type LinkResponse = { token: string; expiresAt: string } | null;

/** Parses the workspace id and requires an owner/admin; members and non-members get one 404. */
async function authorize(
	req: import("express").Request,
	res: import("express").Response,
): Promise<number | null> {
	const parsedId = parseWith(
		workspaceIdParam,
		(req.params as { workspaceId?: string }).workspaceId,
	);
	if (!parsedId.ok) {
		sendValidationError(res, parsedId.body);
		return null;
	}
	const role = await lookupMembership(req.user!.id, parsedId.data);
	if (!role || !checkActorCanManage(role).allowed) {
		res.status(404).json({ error: "Not found" });
		return null;
	}
	return parsedId.data;
}

inviteLinksRouter.get("/invite-link", async (req, res) => {
	const workspaceId = await authorize(req, res);
	if (workspaceId === null) return;
	const row = await db
		.selectFrom("workspace_invite_links")
		.select(["nonce", "token_hash", "expires_at"])
		.where("workspace_id", "=", workspaceId)
		.where("expires_at", ">", sql<Date>`now()`)
		.executeTakeFirst();
	let link: LinkResponse = null;
	if (row) {
		const token = deriveInviteLinkToken(workspaceId, row.nonce);
		// A rotated server secret derives a different token: treat as no link.
		if (hashInviteLinkToken(token) === row.token_hash) {
			link = { token, expiresAt: new Date(row.expires_at).toISOString() };
		}
	}
	res.json({ link });
});

const createBody = z
	.object({ ifMissing: z.boolean().optional() })
	.loose()
	.optional();

/** Writes a fresh link. `onlyIf` limits the overwrite of an existing row. */
async function writeLink(
	workspaceId: number,
	userId: number,
	onlyIf: "always" | "expired" | { staleHash: string },
): Promise<LinkResponse> {
	const nonce = newInviteLinkNonce();
	const token = deriveInviteLinkToken(workspaceId, nonce);
	const tokenHash = hashInviteLinkToken(token);
	const expiresAt = new Date(Date.now() + INVITE_LINK_TTL_MS);
	const row = await db
		.insertInto("workspace_invite_links")
		.values({
			workspace_id: workspaceId,
			nonce,
			token_hash: tokenHash,
			created_by: userId,
			expires_at: expiresAt,
		})
		.onConflict((oc) => {
			const update = oc.column("workspace_id").doUpdateSet({
				nonce,
				token_hash: tokenHash,
				created_by: userId,
				created_at: sql`now()`,
				expires_at: expiresAt,
			});
			if (onlyIf === "always") return update;
			if (onlyIf === "expired") {
				return update.where(
					"workspace_invite_links.expires_at",
					"<=",
					sql<Date>`now()`,
				);
			}
			return update.where(
				"workspace_invite_links.token_hash",
				"=",
				onlyIf.staleHash,
			);
		})
		.returning("workspace_id")
		.executeTakeFirst();
	return row ? { token, expiresAt: expiresAt.toISOString() } : null;
}

/** The active link, or the stored hash when the secret no longer derives it. */
async function readActive(
	workspaceId: number,
): Promise<{ link: LinkResponse; staleHash: string | null } | null> {
	const row = await db
		.selectFrom("workspace_invite_links")
		.select(["nonce", "token_hash", "expires_at"])
		.where("workspace_id", "=", workspaceId)
		.where("expires_at", ">", sql<Date>`now()`)
		.executeTakeFirst();
	if (!row) return null;
	const token = deriveInviteLinkToken(workspaceId, row.nonce);
	if (hashInviteLinkToken(token) !== row.token_hash) {
		return { link: null, staleHash: row.token_hash };
	}
	return {
		link: { token, expiresAt: new Date(row.expires_at).toISOString() },
		staleHash: null,
	};
}

/**
 * Without `ifMissing` this always regenerates: the single upsert invalidates
 * any previous link. With `ifMissing` an active link is kept and returned, so
 * two people creating at once end up sharing one link.
 */
inviteLinksRouter.post("/invite-link", async (req, res) => {
	const workspaceId = await authorize(req, res);
	if (workspaceId === null) return;
	const parsed = parseWith(createBody, req.body);
	if (!parsed.ok) return sendValidationError(res, parsed.body);
	const userId = req.user!.id;

	if (!parsed.data?.ifMissing) {
		const link = await writeLink(workspaceId, userId, "always");
		return res.status(201).json({ link, created: true });
	}

	// Two rounds cover a concurrent revoke or a rotated secret between steps.
	for (let round = 0; round < 2; round++) {
		const created = await writeLink(workspaceId, userId, "expired");
		if (created) return res.status(201).json({ link: created, created: true });
		const active = await readActive(workspaceId);
		if (active?.link) return res.json({ link: active.link, created: false });
		if (active?.staleHash) {
			const replaced = await writeLink(workspaceId, userId, {
				staleHash: active.staleHash,
			});
			if (replaced) {
				return res.status(201).json({ link: replaced, created: true });
			}
		}
	}
	const link = await readActive(workspaceId);
	if (link?.link) return res.json({ link: link.link, created: false });
	res.status(409).json({ error: "Invite link changed. Try again." });
});

inviteLinksRouter.delete("/invite-link", async (req, res) => {
	const workspaceId = await authorize(req, res);
	if (workspaceId === null) return;
	const result = await db
		.deleteFrom("workspace_invite_links")
		.where("workspace_id", "=", workspaceId)
		.executeTakeFirst();
	if (Number(result.numDeletedRows) === 0) {
		return res.status(404).json({ error: "Not found" });
	}
	res.status(204).end();
});
