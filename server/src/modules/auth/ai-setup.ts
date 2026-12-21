import { createHash, randomBytes, randomInt } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { pool } from "../../db/pool.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { workspaceIdParam } from "../../validators/schemas.js";

export const hash = (s: string) => createHash("sha256").update(s).digest("hex");
export const deviceSetup = Router({ mergeParams: true });
deviceSetup.use((req, res, next) => {
	res.set("Cache-Control", "no-store");
	if (!req.is("application/json")) return res.sendStatus(415);
	const workspace = parseWith(workspaceIdParam, req.params.workspaceId);
	if (!workspace.ok) return sendValidationError(res, workspace.body);
	res.locals.workspace = workspace.data;
	next();
});
deviceSetup.post("/claim", async (req, res) => {
	const input = parseWith(
		z.object({ code: z.string().regex(/^setup_[a-f0-9]{64}$/) }).strict(),
		req.body,
	);
	if (!input.ok) return sendValidationError(res, input.body);
	const device = "device_" + randomBytes(32).toString("hex");
	const match = randomInt(1000000).toString().padStart(6, "0");
	const result = await pool.query(
		`UPDATE ai_setups SET device_digest=$1,match_code=$2
 WHERE workspace_id=$3 AND digest=$4 AND device_digest IS NULL AND expires_at>clock_timestamp()`,
		[hash(device), match, res.locals.workspace, hash(input.data.code)],
	);
	if (!result.rowCount) return res.sendStatus(404);
	res.json({ device, match });
});

deviceSetup.post("/redeem", async (req, res) => {
	const input = parseWith(
		z.object({ device: z.string().regex(/^device_[a-f0-9]{64}$/) }).strict(),
		req.body,
	);
	if (!input.ok) return sendValidationError(res, input.body);
	const keys = [res.locals.workspace, hash(input.data.device)];
	const active =
		"workspace_id=$1 AND device_digest=$2 AND NOT redeemed AND expires_at>clock_timestamp()";
	const state = await pool.query(
		"SELECT approved FROM ai_setups WHERE " + active,
		keys,
	);
	if (!state.rowCount) return res.sendStatus(404);
	if (!state.rows[0].approved) return res.sendStatus(202);
	const token = "camel_" + randomBytes(32).toString("hex");
	const result = await pool.query(
		`WITH issued AS (
UPDATE ai_setups SET redeemed=true WHERE ${active} AND approved
RETURNING user_id,workspace_id,name,days,scopes)
INSERT INTO ai_tokens(user_id,workspace_id,name,scopes,digest,expires_at)
SELECT user_id,workspace_id,name,scopes,$3,now()+days*interval '1 day' FROM issued`,
		[...keys, hash(token)],
	);
	if (!result.rowCount) return res.sendStatus(404);
	res.json({ token });
});

export const ownerSetup = Router({ mergeParams: true });
ownerSetup.route("/:id").all(async (req, res) => {
	const id = parseWith(z.string().regex(/^[1-9]\d*$/), req.params.id);
	if (!id.ok) return sendValidationError(res, id.body);
	const keys = [req.workspace!.workspaceId, req.user!.id, id.data];
	const own = "workspace_id=$1 AND user_id=$2 AND id::text=$3";
	if (req.method === "GET") {
		const { rows } = await pool.query(
			`SELECT CASE WHEN redeemed THEN 'redeemed' WHEN approved THEN 'approved' WHEN device_digest IS NULL THEN 'waiting' ELSE 'claimed' END AS state FROM ai_setups WHERE ${own}
 AND (expires_at>clock_timestamp() OR redeemed)`,
			keys,
		);
		if (!rows.length) return res.sendStatus(404);
		return res.json(rows[0]);
	}
	const active = own + " AND expires_at>clock_timestamp()";
	if (req.method === "DELETE") {
		const result = await pool.query(
			"DELETE FROM ai_setups WHERE " + active + " AND NOT redeemed",
			keys,
		);
		return res.sendStatus(result.rowCount ? 204 : 404);
	}
	if (req.method !== "POST") return res.sendStatus(405);
	const input = parseWith(
		z.object({ match: z.string().regex(/^\d{6}$/) }).strict(),
		req.body,
	);
	if (!input.ok) return sendValidationError(res, input.body);
	const result = await pool.query(
		"UPDATE ai_setups SET approved=true WHERE " +
			active +
			" AND NOT approved AND match_code=$4",
		[...keys, input.data.match],
	);
	if (!result.rowCount) return res.sendStatus(404);
	res.json({ state: "approved" });
});
