import { type RequestHandler, Router } from "express";
import { z } from "zod";
import { parseWith, sendValidationError } from "../validators/http.js";
import type { CardEditingManager } from "./card-editing.js";
import {
	canEditCard,
	type EditingExecutor,
	filterAuthorizedCardEditors,
} from "./card-editing-access.js";

const payload = z.object({
	cardId: z.number().int().positive().max(2147483647),
	sessionId: z
		.string()
		.min(1)
		.max(80)
		.regex(/^[a-zA-Z0-9_-]+$/, "Invalid editing session"),
	editing: z.boolean(),
});
export function createCardEditingRouter({
	query,
	requireMember,
	manager,
}: {
	query: EditingExecutor;
	requireMember: RequestHandler;
	manager: CardEditingManager;
}) {
	const router = Router({ mergeParams: true });
	router.get("/presence/editing", requireMember, async (req, res) => {
		const { workspaceId } = req.workspace!;
		res.json(
			await filterAuthorizedCardEditors(
				query,
				workspaceId,
				await manager.cardEditors(workspaceId),
			),
		);
	});
	router.post("/presence/editing", requireMember, async (req, res) => {
		const parsed = parseWith(payload, req.body);
		if (!parsed.ok) return sendValidationError(res, parsed.body);
		const { workspaceId } = req.workspace!,
			user = req.user!;
		const { cardId, sessionId, editing } = parsed.data;
		if (!(await canEditCard(query, user.id, workspaceId, cardId)))
			return res.status(404).json({ error: "Not found" });
		await manager.setCardEditing(workspaceId, cardId, user, sessionId, editing);
		res.status(204).end();
	});
	return router;
}
