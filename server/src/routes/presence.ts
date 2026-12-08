import { Router } from "express";
import { pool } from "../db/pool.js";
import { requireWorkspaceMember } from "../middleware/workspace.js";
import { createCardEditingRouter } from "../realtime/card-editing-router.js";
import {
	cardEditors,
	clearPresence,
	heartbeat,
	onlineUsers,
	setCardEditing,
	sseHandler,
} from "../realtime.js";

export const presenceRouter = Router({ mergeParams: true });
presenceRouter.use(
	createCardEditingRouter({
		query: pool,
		requireMember: requireWorkspaceMember,
		manager: {
			setCardEditing: (...args) => setCardEditing(...args),
			cardEditors: (...args) => cardEditors(...args),
		},
	}),
);

presenceRouter.post(
	"/presence/heartbeat",
	requireWorkspaceMember,
	async (req, res) => {
		const { workspaceId } = req.workspace!;

		await heartbeat(workspaceId, req.user!);
		res.json({ ok: true });
	},
);

presenceRouter.get("/presence", requireWorkspaceMember, async (req, res) => {
	const { workspaceId } = req.workspace!;

	res.json({ users: await onlineUsers(workspaceId, req.user!) });
});

presenceRouter.delete("/presence", requireWorkspaceMember, async (req, res) => {
	const { workspaceId } = req.workspace!;

	await clearPresence(workspaceId, req.user!.id);
	res.status(204).end();
});

presenceRouter.get(
	"/events/stream",
	requireWorkspaceMember,
	async (req, res) => {
		sseHandler(req, res);
	},
);
