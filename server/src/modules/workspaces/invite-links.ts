import { Router } from "express";
import { sql } from "kysely";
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

// Always (re)generates: the single upsert invalidates any previous link.
inviteLinksRouter.post("/invite-link", async (req, res) => {
	const workspaceId = await authorize(req, res);
	if (workspaceId === null) return;
	const nonce = newInviteLinkNonce();
	const token = deriveInviteLinkToken(workspaceId, nonce);
	const expiresAt = new Date(Date.now() + INVITE_LINK_TTL_MS);
	await db
		.insertInto("workspace_invite_links")
		.values({
			workspace_id: workspaceId,
			nonce,
			token_hash: hashInviteLinkToken(token),
			created_by: req.user!.id,
			expires_at: expiresAt,
		})
		.onConflict((oc) =>
			oc.column("workspace_id").doUpdateSet({
				nonce,
				token_hash: hashInviteLinkToken(token),
				created_by: req.user!.id,
				created_at: sql`now()`,
				expires_at: expiresAt,
			}),
		)
		.execute();
	res.status(201).json({ link: { token, expiresAt: expiresAt.toISOString() } });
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
