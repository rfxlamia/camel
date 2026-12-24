// #410: what somebody is asked to estimate, and their own draft of it.
import { sql } from "kysely";
import { formatKey } from "../../core/tracker-key.js";
import { db } from "../../db/kysely.js";
import { missingParts } from "../../lib/missing-estimates.js";
import {
	type EstimateActor,
	findEstimateItem,
	loadOwnRequest,
} from "./tracker-estimate-store.js";
import { workspacePrefix } from "./tracker-item-route-helpers.js";

/** Keeps what the person thinks so far. Only they ever see it. */
export async function saveDraft(
	actor: EstimateActor,
	keyNumber: number,
	minutes: number | null,
) {
	const found = await findEstimateItem(db, actor, keyNumber);
	if (found.kind !== "ok") return found;
	const { id } = found.item;
	const asked = await loadOwnRequest(db, id, actor.user.id);
	const saved =
		asked &&
		(await db
			.updateTable("card_estimate_requests")
			.set({ draft_minutes: minutes })
			.where("card_id", "=", id)
			.where("user_id", "=", actor.user.id)
			.where("answered_at", "is", null)
			.returning("id")
			.executeTakeFirst());
	if (!saved) return { kind: "refused", code: "not_asked" } as const;
	return { kind: "ok", request: { ...asked, draft: minutes } } as const;
}

type OwnRow = {
	id: number;
	key_number: number;
	title: string;
	task_number: number | null;
	task_title: string | null;
	dueDate: string | null;
	draft: number | null;
	askedBy: string | null;
};

/** What this person is asked for in the project, the first deadline first. */
export async function listOwnRequests(
	{ workspaceId, user }: EstimateActor,
	projectId: number,
) {
	const project = await db
		.selectFrom("tracker_projects")
		.select("time_estimates_enabled")
		.where("id", "=", projectId)
		.where("workspace_id", "=", workspaceId)
		.where("deleted_at", "is", null)
		.executeTakeFirst();
	if (!project) return { kind: "not_found" } as const;
	if (!project.time_estimates_enabled)
		return { kind: "refused", code: "estimates_off" } as const;
	const { rows } = await sql<OwnRow>`
		SELECT i.id, i.key_number, i.title,
			t.key_number AS task_number, t.title AS task_title,
			to_char(r.due_date, 'YYYY-MM-DD') AS "dueDate",
			r.draft_minutes AS draft, asker.display_name AS "askedBy"
		FROM card_estimate_requests AS r
		JOIN ${missingParts} AS m
			ON m.card_id = r.card_id AND m.user_id = r.user_id
		JOIN cards AS i ON i.id = r.card_id
		LEFT JOIN cards AS t ON t.id = i.parent_id
		LEFT JOIN users AS asker ON asker.id = r.requested_by
		WHERE r.user_id = ${user.id} AND r.answered_at IS NULL
			AND m.project_id = ${projectId}
		ORDER BY r.due_date NULLS LAST, i.key_number`.execute(db);
	const prefix = (await workspacePrefix(db, workspaceId))!;
	const requests = rows.map(
		({ key_number, task_number, task_title, ...row }) => ({
			...row,
			key: formatKey(prefix, key_number),
			/** The Task of a Subtask. */
			task:
				task_number === null
					? null
					: { key: formatKey(prefix, task_number), title: task_title! },
		}),
	);
	return { kind: "ok", requests } as const;
}
