import { Router } from "express";
import { sql } from "kysely";
import { z } from "zod";
import { db } from "../../db/kysely.js";
import { domainBus, EVENTS } from "../../events.js";
import { parseWith } from "../../validators/http.js";
import { hashInviteLinkToken } from "./invite-link-token.js";

/** Review and join a workspace through a shared invite link (authenticated). */
export const inviteLinkJoinRouter = Router();

// HMAC-SHA256 as base64url is always 43 characters; reject anything else
// before touching the database.
const tokenParam = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

const INVALID_MESSAGE = "This invite link is no longer valid";

function readToken(raw: unknown): string | null {
	const parsed = parseWith(tokenParam, raw);
	return parsed.ok ? parsed.data : null;
}

inviteLinkJoinRouter.get("/:token", async (req, res) => {
	const token = readToken(req.params.token);
	if (!token) return res.json({ status: "invalid" });
	const row = await db
		.selectFrom("workspace_invite_links as l")
		.innerJoin("workspaces as w", "w.id", "l.workspace_id")
		.select(["w.id", "w.name"])
		.where("l.token_hash", "=", hashInviteLinkToken(token))
		.where("l.expires_at", ">", sql<Date>`now()`)
		.executeTakeFirst();
	if (!row) return res.json({ status: "invalid" });
	const member = await db
		.selectFrom("workspace_members")
		.select("user_id")
		.where("workspace_id", "=", row.id)
		.where("user_id", "=", req.user!.id)
		.executeTakeFirst();
	res.json({
		status: "valid",
		workspace: { id: row.id, name: row.name },
		alreadyMember: Boolean(member),
	});
});

type JoinResult =
	| { kind: "invalid" }
	| { kind: "already_member" }
	| {
			kind: "ok";
			ws: { id: number; name: string; is_personal: boolean };
			existingMemberIds: number[];
	  };

inviteLinkJoinRouter.post("/:token/join", async (req, res) => {
	const token = readToken(req.params.token);
	if (!token) return res.status(404).json({ error: INVALID_MESSAGE });

	const result: JoinResult = await db.transaction().execute(async (trx) => {
		// Validity is re-checked here, in the same transaction as the insert, so a
		// page opened before revoke, regenerate or expiry cannot grant membership.
		// FOR SHARE keeps a concurrent revoke or regenerate from landing between
		// this check and the insert.
		const link = await trx
			.selectFrom("workspace_invite_links as l")
			.innerJoin("workspaces as w", "w.id", "l.workspace_id")
			.select(["w.id", "w.name", "w.is_personal"])
			.where("l.token_hash", "=", hashInviteLinkToken(token))
			.where("l.expires_at", ">", sql<Date>`now()`)
			.forShare()
			.executeTakeFirst();
		if (!link) return { kind: "invalid" };

		const existingMemberIds = (
			await trx
				.selectFrom("workspace_members")
				.select("user_id")
				.where("workspace_id", "=", link.id)
				.execute()
		).map((r) => r.user_id);

		const inserted = await trx
			.insertInto("workspace_members")
			.values({ workspace_id: link.id, user_id: req.user!.id, role: "member" })
			.onConflict((oc) => oc.columns(["workspace_id", "user_id"]).doNothing())
			.returning("user_id")
			.executeTakeFirst();
		if (!inserted) return { kind: "already_member" };
		return {
			kind: "ok",
			ws: { id: link.id, name: link.name, is_personal: link.is_personal },
			existingMemberIds,
		};
	});

	if (result.kind === "invalid") {
		return res.status(404).json({ error: INVALID_MESSAGE });
	}
	if (result.kind === "already_member") {
		return res
			.status(409)
			.json({ error: "Already a member of this workspace" });
	}

	domainBus.emit(EVENTS.MEMBER_JOINED, {
		type: EVENTS.MEMBER_JOINED,
		workspaceId: result.ws.id,
		actorId: req.user!.id,
		payload: {
			newMemberId: req.user!.id,
			newMemberDisplayName: req.user!.displayName,
			workspaceName: result.ws.name,
			existingMemberIds: result.existingMemberIds,
		},
	});

	res.json({
		id: result.ws.id,
		name: result.ws.name,
		role: "member",
		isPersonal: result.ws.is_personal,
	});
});
