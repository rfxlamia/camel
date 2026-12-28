import { Router } from "express";
import { type SqlBool, sql } from "kysely";
import { db } from "../../db/kysely.js";
import { eventPayload } from "../../lib/work-item-events.js";
import { requireWorkspaceMember } from "../../middleware/workspace.js";
import { parseWith, sendValidationError } from "../../validators/http.js";
import { projectActivityDetails } from "./project-activity-details.js";
import { projectIdParam } from "./tracker-schemas.js";

/** Same columns as the board feed. The title join hides a deleted card. */
function activitySelect() {
	return db
		.selectFrom("card_events as e")
		.leftJoin("users as u", "u.id", "e.actor_id")
		.leftJoin("cards as c", (join) =>
			join.onRef("c.id", "=", "e.card_id").on("c.deleted_at", "is", null),
		)
		.leftJoin("columns as fc", "fc.id", "e.from_column_id")
		.leftJoin("columns as tc", "tc.id", "e.to_column_id")
		.select([
			"e.id",
			"e.event_type",
			eventPayload.as("payload"),
			"e.created_at",
			"e.card_id",
			"u.username",
			"u.display_name",
			"c.title as current_card_title",
			"fc.title as from_column_title",
			"tc.title as to_column_title",
		]);
}

function toActivityEvent(e: {
	id: number;
	event_type: string;
	payload: unknown;
	created_at: Date;
	card_id: number | null;
	username: string | null;
	display_name: string | null;
	current_card_title: string | null;
	from_column_title: string | null;
	to_column_title: string | null;
}) {
	const payload = e.payload as { cardTitle?: string } | null;
	return {
		id: e.id,
		type: e.event_type,
		...projectActivityDetails(e.event_type, e.payload),
		cardId: e.card_id,
		cardTitle: e.current_card_title ?? payload?.cardTitle ?? null,
		fromColumn: e.from_column_title,
		toColumn: e.to_column_title,
		actor: e.username
			? { username: e.username, displayName: e.display_name }
			: null,
		createdAt: e.created_at,
	};
}

/**
 * A stored event for this project. Deleted cards and parents still count.
 * Payload text is compared as text so a non-numeric `projectId` cannot throw.
 */
function belongsToProject(projectId: number) {
	const projectText = String(projectId);
	return sql<SqlBool>`(
		EXISTS (
			SELECT 1 FROM cards AS owned
			WHERE owned.id = e.card_id AND owned.project_id = ${projectId}
		)
		OR e.payload->>'projectId' = ${projectText}
		OR EXISTS (
			SELECT 1 FROM cards AS child
			JOIN cards AS parent ON parent.id = child.parent_id
			WHERE child.id = e.card_id AND parent.project_id = ${projectId}
		)
	)`;
}

export const trackerProjectActivityRouter = Router({ mergeParams: true });

trackerProjectActivityRouter.get(
	"/tracker/projects/:projectId/activity",
	requireWorkspaceMember,
	async (req, res) => {
		const { workspaceId } = req.workspace!;
		const parsed = parseWith(projectIdParam, req.params.projectId);
		if (!parsed.ok) return sendValidationError(res, parsed.body);
		const projectId = parsed.data;

		const project = await db
			.selectFrom("tracker_projects")
			.select("id")
			.where("id", "=", projectId)
			.where("workspace_id", "=", workspaceId)
			.where("deleted_at", "is", null)
			.executeTakeFirst();
		if (!project) return res.status(404).json({ error: "Not found" });

		const rows = await activitySelect()
			.where("e.workspace_id", "=", workspaceId)
			.where(belongsToProject(projectId))
			.orderBy("e.created_at", "desc")
			.orderBy("e.id", "desc")
			.limit(50)
			.execute();
		res.json({ events: rows.map(toActivityEvent) });
	},
);
