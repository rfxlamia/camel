// #410: asking people for the parts that are missing, and what they are asked.
import { type RawBuilder, sql } from "kysely";
import { type DBExecutor, type DBTransaction, db } from "../../db/kysely.js";
import { retryWhileBusy } from "../../lib/retry-while-busy.js";
import { shareWorkspaceLock } from "../../lib/workspace-mutation-lock.js";
import { missingParts } from "./tracker-estimate-missing.js";
import type { EstimateReplyRefusal } from "./tracker-estimate-replies.js";
import {
	type EstimateActor,
	findEstimateItem,
} from "./tracker-estimate-store.js";
import { checkProjectManager } from "./tracker-project-managers.js";
import { lockSprint, selectSprints } from "./tracker-sprint-rows.js";

/** What is asked about: one Task or Subtask, or the Tasks of a sprint. */
export type AskScope = { keyNumber: number } | { sprintId: number };

/** Someone who lacks parts, and how many of these they were asked for. */
export type AskedPerson = {
	id: number;
	username: string | null;
	displayName: string;
	missing: number;
	asked: number;
	/** The earliest deadline of what they were asked for. */
	dueDate: string | null;
};

type Scope = {
	/** Picks its rows of `missingParts` (as `m`). */
	where: RawBuilder<boolean>;
	/** The item, or the sprint and its project, that a notification opens. */
	about:
		| { cardId: number; title: string }
		| { sprintId: number; projectId: number; title: string };
};

/** Tells each person apart; `tasks` counts Tasks, not Subtasks. */
export type Ask = {
	userId: number;
	tasks: number;
	about: Scope["about"];
	dueDate: string | null;
};

async function itemScope(
	dbExec: DBExecutor,
	actor: EstimateActor,
	keyNumber: number,
): Promise<EstimateReplyRefusal | { kind: "ok"; scope: Scope }> {
	const found = await findEstimateItem(dbExec, actor, keyNumber);
	if (found.kind !== "ok") return found;
	const { id, title, canManage, parent } = found.item;
	if (!canManage) return { kind: "forbidden" };
	const where = parent
		? sql<boolean>`m.card_id = ${id}`
		: sql<boolean>`m.task_id = ${id}`;
	return { kind: "ok", scope: { where, about: { cardId: id, title } } };
}

async function sprintScope(
	dbExec: DBExecutor,
	{ workspaceId, user, role }: EstimateActor,
	sprintId: number,
): Promise<EstimateReplyRefusal | { kind: "ok"; scope: Scope }> {
	const sprint = await selectSprints(dbExec)
		.innerJoin("tracker_projects as p", "p.id", "s.project_id")
		.select([
			"p.name as project_name",
			"p.sprints_enabled",
			"p.time_estimates_enabled",
		])
		.where("s.id", "=", sprintId)
		.where("p.workspace_id", "=", workspaceId)
		.executeTakeFirst();
	if (!sprint) return { kind: "not_found" };
	const projectId = sprint.project_id;
	const access = await checkProjectManager(
		dbExec,
		workspaceId,
		user.id,
		role,
		projectId,
	);
	if (access !== "ok") return { kind: access };
	if (!sprint.time_estimates_enabled)
		return { kind: "refused", code: "estimates_off" };
	if (!sprint.sprints_enabled) return { kind: "refused", code: "sprints_off" };
	if (sprint.ended_at) return { kind: "refused", code: "sprint_ended" };
	return {
		kind: "ok",
		scope: {
			where: sql<boolean>`m.sprint_id = ${sprintId}`,
			about: {
				sprintId,
				projectId,
				title: `${sprint.name}, ${sprint.project_name}`,
			},
		},
	};
}

const scopeOf = (dbExec: DBExecutor, actor: EstimateActor, ask: AskScope) =>
	"sprintId" in ask
		? sprintScope(dbExec, actor, ask.sprintId)
		: itemScope(dbExec, actor, ask.keyNumber);

async function loadPeople(
	dbExec: DBExecutor,
	{ where }: Scope,
): Promise<AskedPerson[]> {
	const { rows } = await sql<AskedPerson>`
		SELECT u.id, u.username, u.display_name AS "displayName",
			count(*)::int AS missing, count(r.id)::int AS asked,
			to_char(min(r.due_date), 'YYYY-MM-DD') AS "dueDate"
		FROM ${missingParts} AS m
		JOIN users AS u ON u.id = m.user_id
		LEFT JOIN card_estimate_requests AS r ON r.card_id = m.card_id
			AND r.user_id = m.user_id AND r.answered_at IS NULL
		WHERE ${where}
		GROUP BY u.id
		ORDER BY u.display_name, u.id`.execute(dbExec);
	return rows;
}

/** Who lacks parts here, for someone who may ask them. */
export async function listPeople(actor: EstimateActor, ask: AskScope) {
	const found = await scopeOf(db, actor, ask);
	if (found.kind !== "ok") return found;
	return { kind: "ok", people: await loadPeople(db, found.scope) } as const;
}

/**
 * Holds the Tasks and then their Subtasks, as saving a part does, so that no
 * part is saved until these are asked for. NOWAIT, because another writer may
 * hold one of the rows and want the next.
 */
async function lockScope(
	trx: DBTransaction,
	actor: EstimateActor,
	ask: AskScope,
): Promise<EstimateReplyRefusal | null> {
	let tasks = sql`SELECT COALESCE(parent_id, id) FROM cards
		WHERE workspace_id = ${actor.workspaceId}
			AND key_number = ${"keyNumber" in ask ? ask.keyNumber : null}`;
	if ("sprintId" in ask) {
		const locked = await lockSprint(trx, actor, ask.sprintId);
		if ("refusal" in locked) {
			const { refusal } = locked;
			// Its other reasons are told by reading the sprint.
			if (refusal.kind === "not_found" || refusal.kind === "forbidden")
				return { kind: refusal.kind };
		}
		tasks = sql`SELECT id FROM cards WHERE sprint_id = ${ask.sprintId}`;
	} else {
		await shareWorkspaceLock(trx, actor.workspaceId);
	}
	for (const column of ["id", "parent_id"]) {
		await sql`SELECT id FROM cards WHERE ${sql.ref(column)} IN (${tasks})
			ORDER BY id FOR NO KEY UPDATE NOWAIT`.execute(trx);
	}
	return null;
}

async function askInTransaction(
	trx: DBTransaction,
	actor: EstimateActor,
	ask: AskScope,
	{ userIds, dueDate }: { userIds: number[]; dueDate: string | null },
): Promise<
	EstimateReplyRefusal | { kind: "ok"; people: AskedPerson[]; asks: Ask[] }
> {
	const refusal = await lockScope(trx, actor, ask);
	if (refusal) return refusal;
	const found = await scopeOf(trx, actor, ask);
	if (found.kind !== "ok") return found;
	const { scope } = found;
	const { rows: days } = await sql<{ today: string }>`
		SELECT to_char(now() AT TIME ZONE COALESCE((
			SELECT timezone FROM workspace_settings
			WHERE workspace_id = ${actor.workspaceId}
		), 'UTC'), 'YYYY-MM-DD') AS today`.execute(trx);
	const { today } = days[0];
	if (dueDate !== null && dueDate < today) {
		return {
			kind: "invalid",
			field: "dueDate",
			error: "The deadline has passed. Choose today or later.",
		};
	}
	const { rows: parts } = await sql<{
		card_id: number;
		user_id: number;
		task_id: number;
	}>`SELECT m.card_id, m.user_id, m.task_id FROM ${missingParts} AS m
		WHERE ${scope.where} AND m.user_id = ANY(${userIds}::int[])
		ORDER BY m.card_id, m.user_id`.execute(trx);
	if (parts.length === 0) {
		return {
			kind: "invalid",
			field: "userIds",
			error: "None of these people has an estimate missing here.",
		};
	}
	await sql`
		INSERT INTO card_estimate_requests
			(card_id, user_id, requested_by, due_date, reminded_on)
		SELECT part.card_id, part.user_id, ${actor.user.id}, ${dueDate}::date,
			${dueDate === today ? today : null}::date
		FROM unnest(${parts.map((part) => part.card_id)}::int[],
			${parts.map((part) => part.user_id)}::int[]) AS part(card_id, user_id)
		ON CONFLICT (card_id, user_id) WHERE answered_at IS NULL
		DO UPDATE SET requested_by = EXCLUDED.requested_by,
			requested_at = EXCLUDED.requested_at, due_date = EXCLUDED.due_date,
			reminded_on = EXCLUDED.reminded_on`.execute(trx);
	const tasksOf = new Map<number, Set<number>>();
	for (const { user_id, task_id } of parts) {
		tasksOf.set(user_id, (tasksOf.get(user_id) ?? new Set()).add(task_id));
	}
	return {
		kind: "ok",
		people: await loadPeople(trx, scope),
		asks: [...tasksOf].map(([userId, tasks]) => ({
			userId,
			tasks: tasks.size,
			about: scope.about,
			dueDate,
		})),
	};
}

export const askPeople = (
	actor: EstimateActor,
	ask: AskScope,
	input: { userIds: number[]; dueDate: string | null },
) =>
	retryWhileBusy(() =>
		db.transaction().execute((trx) => askInTransaction(trx, actor, ask, input)),
	);
