// #410: reads the time estimate of a Task or Subtask, and locks it for a change.
import { createHash } from "node:crypto";
import { sql } from "kysely";
import type { AuthUser } from "../../auth.js";
import { formatKey } from "../../core/tracker-key.js";
import type { DBExecutor, DBTransaction } from "../../db/kysely.js";
import { loadCardAssigneesForCards } from "../../lib/card-assignees.js";
import { missingParts } from "../../lib/missing-estimates.js";
import type { EstimateFigures } from "../../lib/work-item-estimates.js";
import { findWorkItemByKeyNumber } from "../../lib/work-item-response.js";
import { shareWorkspaceLock } from "../../lib/workspace-mutation-lock.js";
import { hasMissingParts } from "./tracker-estimate-missing.js";
import { workspacePrefix } from "./tracker-item-route-helpers.js";
import { loadProjectAccess } from "./tracker-project-managers.js";

export type EstimateActor = {
	user: AuthUser;
	role: string;
	workspaceId: number;
};

export type TimeSource = "assignees" | "subtasks";

export type ItemEstimate = EstimateFigures & {
	source: TimeSource;
	/** What the item would count from each source. */
	sources: Record<TimeSource, EstimateFigures>;
	/** Changes with anything a preview of dividing or switching shows. */
	token: string;
	/** Whether the viewer may change everybody's part. */
	canManage: boolean;
	/** Whether the viewer can ask somebody for a part that is missing here. */
	canAsk: boolean;
	/** The current assignees by name; null minutes are unknown. */
	people: {
		id: number;
		username: string;
		displayName: string;
		minutes: number | null;
	}[];
	/** The Subtasks that count: neither deleted nor canceled. */
	subtasks: (EstimateFigures & { id: number; key: string; title: string })[];
	/** What the viewer is asked for here, with their own draft; else null. */
	request: { dueDate: string | null; draft: number | null } | null;
};

export type EstimateRefusal =
	| { kind: "not_found" }
	| { kind: "refused"; code: "estimates_off" };

/** The item with what decides who may estimate it, and its Task if it has one. */
export type EstimateItem = {
	id: number;
	title: string;
	keyNumber: number;
	column_id: number | null;
	source: TimeSource;
	canManage: boolean;
	/** Whom `canManage` and the estimate's `request` are about. */
	viewerId: number;
	parent: { id: number; keyNumber: number; onBoard: boolean } | null;
};

/**
 * An item whose project has estimates on. A Subtask takes the project of its
 * Task. Epics and agent-board cards are not found.
 */
export async function findEstimateItem(
	dbExec: DBExecutor,
	actor: EstimateActor,
	keyNumber: number,
): Promise<{ kind: "ok"; item: EstimateItem } | EstimateRefusal> {
	const { workspaceId, user, role } = actor;
	const row = await findWorkItemByKeyNumber(dbExec, workspaceId, keyNumber);
	if (!row) return { kind: "not_found" };
	const projectId = row.project_id;
	const project =
		projectId === null
			? undefined
			: await dbExec
					.selectFrom("tracker_projects")
					.select("time_estimates_enabled")
					.where("id", "=", projectId)
					.where("deleted_at", "is", null)
					.executeTakeFirst();
	if (projectId === null || !project?.time_estimates_enabled) {
		return { kind: "refused", code: "estimates_off" };
	}
	const { time_source } = await dbExec
		.selectFrom("cards")
		.select("time_source")
		.where("id", "=", row.id)
		.executeTakeFirstOrThrow();
	const parent =
		row.parent_id === null
			? null
			: await dbExec
					.selectFrom("cards")
					.select(["id", "key_number", "column_id"])
					.where("id", "=", row.parent_id)
					.executeTakeFirstOrThrow();
	const accessTo = await loadProjectAccess(dbExec, user.id, role, [projectId]);
	return {
		kind: "ok",
		item: {
			id: row.id,
			title: row.title,
			keyNumber,
			column_id: row.column_id,
			source: time_source,
			canManage: accessTo(projectId).canManage,
			viewerId: user.id,
			parent: parent && {
				id: parent.id,
				keyNumber: parent.key_number!,
				onBoard: parent.column_id !== null,
			},
		},
	};
}

/**
 * Locks the item, after the Task of a Subtask, so that its project, source and
 * assignees stay as read. The Subtasks of a Task may still change, which then
 * counts as after this write. The shared workspace lock keeps out changes of the
 * settings, the managers and the members. Run it in `retryWhileBusy`: a change
 * that reopens the Subtask takes both rows in the other order.
 */
export async function lockEstimateItem(
	trx: DBTransaction,
	actor: EstimateActor,
	keyNumber: number,
): Promise<{ kind: "ok"; item: EstimateItem } | EstimateRefusal> {
	await shareWorkspaceLock(trx, actor.workspaceId);
	const seen = await findWorkItemByKeyNumber(trx, actor.workspaceId, keyNumber);
	if (!seen) return { kind: "not_found" };
	for (const id of [seen.parent_id, seen.id]) {
		if (id === null) continue;
		await trx
			.selectFrom("cards")
			.select("id")
			.where("id", "=", id)
			.forNoKeyUpdate()
			.execute();
	}
	return findEstimateItem(trx, actor, keyNumber);
}

/** Known parts of these people, assigned or not. */
async function loadParts(dbExec: DBExecutor, cardId: number) {
	const rows = await dbExec
		.selectFrom("card_time_estimates")
		.select(["user_id", "minutes"])
		.where("card_id", "=", cardId)
		.execute();
	return new Map(rows.map((row) => [row.user_id, row.minutes]));
}

/** The request that this person has for the item, while it applies. */
export async function loadOwnRequest(
	dbExec: DBExecutor,
	cardId: number,
	userId: number,
): Promise<ItemEstimate["request"]> {
	const { rows } = await sql<{ dueDate: string | null; draft: number | null }>`
		SELECT to_char(r.due_date, 'YYYY-MM-DD') AS "dueDate",
			r.draft_minutes AS draft
		FROM card_estimate_requests AS r
		JOIN ${missingParts} AS m
			ON m.card_id = r.card_id AND m.user_id = r.user_id
		WHERE r.card_id = ${cardId} AND r.user_id = ${userId}
			AND r.answered_at IS NULL`.execute(dbExec);
	return rows[0] ?? null;
}

export async function loadEstimate(
	dbExec: DBExecutor,
	workspaceId: number,
	item: EstimateItem,
): Promise<ItemEstimate> {
	const { id, source, canManage, viewerId } = item;
	const assignees = (await loadCardAssigneesForCards(dbExec, [id])).get(id);
	const parts = await loadParts(dbExec, id);
	const { rows: totals } = await sql<
		EstimateFigures & { sources: ItemEstimate["sources"] }
	>`SELECT total.minutes, total.missing, jsonb_build_object(
			'assignees', to_jsonb(assignees), 'subtasks', to_jsonb(subtasks)
		) AS sources
		FROM card_estimate(${id}) AS total,
			card_parts_estimate(${id}) AS assignees,
			card_subtasks_estimate(${id}) AS subtasks`.execute(dbExec);
	const { rows: subtasks } = await sql<
		EstimateFigures & { id: number; key_number: number; title: string }
	>`SELECT sub.id, sub.key_number, sub.title, part.minutes, part.missing
		FROM cards AS sub
		LEFT JOIN tracker_vocabularies AS st ON st.id = sub.status_id
		CROSS JOIN LATERAL card_parts_estimate(sub.id) AS part
		WHERE sub.parent_id = ${id} AND sub.deleted_at IS NULL
			AND st.category IS DISTINCT FROM 'canceled'
		ORDER BY sub.key_number`.execute(dbExec);
	const prefix = (await workspacePrefix(dbExec, workspaceId))!;
	const shown = {
		source,
		...totals[0],
		people: (assignees ?? []).map((person) => ({
			...person,
			minutes: parts.get(person.id) ?? null,
		})),
		subtasks: subtasks.map(({ key_number, ...subtask }) => ({
			...subtask,
			key: formatKey(prefix, key_number),
		})),
	};
	const token = createHash("sha256").update(JSON.stringify(shown));
	return {
		...shown,
		token: token.digest("hex"),
		// What follows is about the viewer, so no preview depends on it.
		canManage,
		canAsk: canManage && (await hasMissingParts(dbExec, item)),
		request: await loadOwnRequest(dbExec, id, viewerId),
	};
}
