import { randomBytes } from "node:crypto";
import { Router } from "express";
import { toUser } from "../../auth.js";
import { config } from "../../config.js";
import { pool } from "../../db/pool.js";
import { requireEmailVerified } from "../../middleware/email-gate.js";
import { requireWorkspaceMember } from "../../middleware/workspace.js";
import { sendValidationError } from "../../validators/http.js";
import { parseGrant, permission } from "./ai-policy.js";

import { deviceSetup, hash, ownerSetup } from "./ai-setup.js";
export const tokens = Router({ mergeParams: true });
tokens.use(requireWorkspaceMember);
tokens.use((_req, res, next) => {
	res.set("Cache-Control", "no-store");
	next();
});
tokens.use("/setup", ownerSetup);
tokens.get("/", async (req, res) => {
	const result = await pool.query(
		"SELECT id,name,scopes,expires_at FROM ai_tokens WHERE user_id=$1 AND workspace_id=$2 AND expires_at>now() ORDER BY id DESC",
		[req.user!.id, req.workspace!.workspaceId],
	);
	res.json(result.rows);
});
tokens.post("/setup", async (req, res) => {
	const input = parseGrant(req.body);
	if (!input.ok) return sendValidationError(res, input.body);
	const { name, days, scopes } = input.data;
	const code = "setup_" + randomBytes(32).toString("hex");
	// Keep completed rows briefly so the final owner poll can observe redemption.
	await pool.query(
		"DELETE FROM ai_setups WHERE expires_at<=now() AND (NOT redeemed OR expires_at<=now()-interval '1 minute')",
	);
	const { rows } = await pool.query(
		"INSERT INTO ai_setups(user_id,workspace_id,name,days,scopes,digest) VALUES($1,$2,$3,$4,$5,$6) RETURNING id, expires_at",
		[req.user!.id, req.workspace!.workspaceId, name, days, scopes, hash(code)],
	);
	res.status(201).json({ ...rows[0], code });
});
tokens.post("/", async (req, res) => {
	const input = parseGrant(req.body);
	if (!input.ok) return sendValidationError(res, input.body);
	const { name, days, scopes } = input.data;
	const token = "camel_" + randomBytes(32).toString("hex");
	const result = await pool.query(
		"INSERT INTO ai_tokens(user_id,workspace_id,name,scopes,digest,expires_at) VALUES ($1,$2,$3,$4,$5,now()+$6::int*interval '1 day') RETURNING id,name,scopes,expires_at",
		[req.user!.id, req.workspace!.workspaceId, name, scopes, hash(token), days],
	);
	res.status(201).json({ token, item: result.rows[0] });
});
tokens.delete("/:id", async (req, res) => {
	const result = await pool.query(
		"DELETE FROM ai_tokens WHERE id::text=$1 AND user_id=$2 AND workspace_id=$3",
		[req.params.id, req.user!.id, req.workspace!.workspaceId],
	);
	res.status(result.rowCount ? 204 : 404).end();
});
export const aiAccess = Router({ mergeParams: true });
aiAccess.use("/setup", deviceSetup);
aiAccess.use(async (req, res, next) => {
	res.set("Cache-Control", "no-store");
	const secret = /^Bearer (camel_[a-f0-9]{64})$/.exec(
		req.headers.authorization ?? "",
	)?.[1];
	if (!secret) return res.sendStatus(401);
	const result = await pool.query(
		"SELECT u.id,u.username,u.display_name,u.email,u.email_verified,t.scopes FROM ai_tokens t JOIN users u ON u.id=t.user_id JOIN workspace_members m ON m.workspace_id=t.workspace_id AND m.user_id=t.user_id WHERE t.digest=$1 AND t.workspace_id::text=$2 AND t.expires_at>now()",
		[hash(secret), req.params.workspaceId],
	);
	const row = result.rows[0];
	if (!row) return res.sendStatus(401);
	const scope = permission(req.method, req.path);
	if (!scope || (req.path !== "/grants" && !row.scopes.includes(scope)))
		return res.sendStatus(403);
	if (req.method !== "GET" && !req.is("application/json"))
		return res.sendStatus(415);
	if (
		["tasks:update", "tasks:move", "tasks:delete"].includes(scope) &&
		!Number.isSafeInteger(req.body?.version)
	)
		return sendValidationError(res, { error: "Card version required" });
	req.user = toUser(row);
	res.locals.scopes = row.scopes;
	next();
});
if (config.EMAIL_GATE_ENABLED === "true") aiAccess.use(requireEmailVerified);
aiAccess.get("/grants", (req, res) => {
	res.json({ userId: req.user!.id, scopes: res.locals.scopes });
});
