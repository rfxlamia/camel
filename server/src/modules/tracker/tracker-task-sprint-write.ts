// #409: puts a Task into a sprint or "No sprint" and orders it there. Its
// status, column, Board position and List position never change.
import { sql } from "kysely";
import type { AuthUser } from "../../auth.js";
import {
	neighborsAt,
	positionBetween,
	rebalance,
} from "../../core/position.js";
import { type DBTransaction, db } from "../../db/kysely.js";
import { recordActivity } from "../../lib/helpers.js";
import { retryWhileBusy } from "../../lib/retry-while-busy.js";
import { setSprintLogActor } from "../../lib/sprint-log-actor.js";
import { recordTrackerItemActivity } from "../../lib/tracker-item-activity.js";
import { shareWorkspaceLock } from "../../lib/workspace-mutation-lock.js";
import { targetIndex } from "./tracker-item-reorder-write.js";
import { liveProject } from "./tracker-milestones.js";

export const TASK_SPRINT_REFUSALS = {
	only_tasks: "Only a Task can be in a sprint. A Subtask follows its Task.",
	no_project: "Add this task to a project before planning it.",
	other_project: "Choose a sprint from this task's project.",
	closed_task: "Reopen this task before adding it to a sprint.",
	bad_neighbors: "This list changed. Try the move again.",
	non_adjacent_neighbors: "This list changed. Try the move again.",
} as const;

export type TaskSprintResult =
	| { kind: "not_found" }
	| { kind: "invalid"; reason: keyof typeof TASK_SPRINT_REFUSALS }
	| {
			kind: "refused";
			code: "sprints_off" | "sprint_ended" | "version_conflict";
	  }
	| {
			kind: "ok";
			cardId: number;
			onBoard: boolean;
			changed: boolean;
			/** Other Tasks of the sprint got new positions too. */
			rebalanced: boolean;
	  };

export type TaskSprintInput = {
	workspaceId: number;
	actor: AuthUser;
	keyNumber: number;
	version: number;
	sprintId: number | null;
	/** Neighbor key numbers; without both the Task goes last. */
	beforeKeyNumber: number | undefined;
	afterKeyNumber: number | undefined;
};

type Group = { projectId: number; sprintId: number | null };
type Sibling = { id: number; key_number: number; position: number | null };

/** A live card by key, of any type, unless it is on an agent board. */
const selectCard = (trx: DBTransaction, input: TaskSprintInput) =>
	trx
		.selectFrom("cards as c")
		.leftJoin("columns as col", "col.id", "c.column_id")
		.where("c.workspace_id", "=", input.workspaceId)
		.where("c.key_number", "=", input.keyNumber)
		.where("c.deleted_at", "is", null)
		.where("col.board_id", "is", null);

const isOpen = sql<boolean>`NOT EXISTS (
	SELECT 1 FROM tracker_vocabularies AS st
	WHERE st.id = c.status_id AND st.category IN ('completed', 'canceled'))`;

/** The other Tasks Planning shows in this group, in its order. */
async function loadSiblings(
	trx: DBTransaction,
	{ projectId, sprintId }: Group,
	excludeId: number,
): Promise<Sibling[]> {
	return trx
		.selectFrom("cards as c")
		.leftJoin("columns as col", "col.id", "c.column_id")
		.select([
			"c.id",
			sql<number>`c.key_number`.as("key_number"),
			"c.sprint_position as position",
		])
		.where("c.project_id", "=", projectId)
		.where("c.item_type", "=", "task")
		.where("c.deleted_at", "is", null)
		.where("col.board_id", "is", null)
		.where("c.id", "<>", excludeId)
		.$if(sprintId !== null, (qb) => qb.where("c.sprint_id", "=", sprintId))
		.$if(sprintId === null, (qb) =>
			qb.where("c.sprint_id", "is", null).where(isOpen),
		)
		.orderBy(sql`c.sprint_position NULLS LAST`)
		.orderBy("c.id")
		.execute();
}

/** Spreads the group evenly. The caller holds the project row. */
async function respace(
	trx: DBTransaction,
	{ projectId, sprintId }: Group,
	siblings: Sibling[],
): Promise<number[]> {
	const ids = siblings.map((sibling) => sibling.id);
	const fresh = rebalance(ids.length);
	await trx
		.selectFrom("cards")
		.select("id")
		.where("id", "in", ids)
		.orderBy("id")
		// Another writer may hold one of them and want the next.
		.forNoKeyUpdate()
		.noWait()
		.execute();
	// A Task that left the group in the meantime keeps its place elsewhere.
	await sql`UPDATE cards SET sprint_position = place.position
		FROM unnest(${ids}::int[], ${fresh}::float8[]) AS place(id, position)
		WHERE cards.id = place.id AND cards.deleted_at IS NULL
			AND cards.project_id = ${projectId}
			AND cards.sprint_id IS NOT DISTINCT FROM ${sprintId}::int`.execute(trx);
	return fresh;
}

async function positionAt(
	trx: DBTransaction,
	group: Group,
	siblings: Sibling[],
	index: number,
): Promise<{ position: number; rebalanced: boolean }> {
	const before = siblings[index - 1];
	// Tasks without a position come last, so nothing can follow one of them yet.
	if (before?.position !== null) {
		try {
			const position = positionBetween(
				before?.position ?? null,
				siblings[index]?.position ?? null,
			);
			return { position, rebalanced: false };
		} catch (error) {
			if (!(error instanceof RangeError)) throw error;
		}
	}
	const next = neighborsAt(await respace(trx, group, siblings), index);
	return {
		position: positionBetween(next.before, next.after),
		rebalanced: true,
	};
}

/** Locks the current and the new sprint, and checks the new one. */
async function lockSprints(
	trx: DBTransaction,
	input: TaskSprintInput,
	projectId: number,
	currentId: number | null,
): Promise<{ name: string | null } | { refusal: TaskSprintResult }> {
	const ids = [currentId, input.sprintId].filter((id) => id !== null);
	const rows = ids.length
		? await trx
				.selectFrom("tracker_sprints as s")
				.innerJoin("tracker_projects as p", "p.id", "s.project_id")
				.select(["s.id", "s.project_id", "s.name", "s.ended_at"])
				.where("s.id", "in", ids)
				.where("s.deleted_at", "is", null)
				.where("p.workspace_id", "=", input.workspaceId)
				.where("p.deleted_at", "is", null)
				.orderBy("s.id")
				.forNoKeyUpdate("s")
				.execute()
		: [];
	const target = rows.find((row) => row.id === input.sprintId);
	if (input.sprintId !== null && !target) {
		return { refusal: { kind: "not_found" } };
	}
	if (target && target.project_id !== projectId) {
		return { refusal: { kind: "invalid", reason: "other_project" } };
	}
	if (rows.some((row) => row.ended_at !== null)) {
		return { refusal: { kind: "refused", code: "sprint_ended" } };
	}
	return { name: target?.name ?? null };
}

async function moveInTransaction(
	trx: DBTransaction,
	input: TaskSprintInput,
): Promise<TaskSprintResult> {
	const { workspaceId, sprintId } = input;
	await shareWorkspaceLock(trx, workspaceId);
	const seen = await selectCard(trx, input)
		.select(["c.id", "c.item_type", "c.project_id", "c.sprint_id"])
		.executeTakeFirst();
	if (!seen) return { kind: "not_found" };
	if (seen.item_type !== "task") {
		return { kind: "invalid", reason: "only_tasks" };
	}
	const projectId = seen.project_id;
	// The project row serializes the order of "No sprint", which has no row.
	if (
		projectId === null ||
		!(await liveProject(trx, workspaceId, projectId, { lock: true }))
	) {
		return { kind: "invalid", reason: "no_project" };
	}
	const { sprints_enabled } = await trx
		.selectFrom("tracker_projects")
		.select("sprints_enabled")
		.where("id", "=", projectId)
		.executeTakeFirstOrThrow();
	if (!sprints_enabled) return { kind: "refused", code: "sprints_off" };
	const sprints = await lockSprints(trx, input, projectId, seen.sprint_id);
	if ("refusal" in sprints) return sprints.refusal;

	const card = await selectCard(trx, input)
		.select([
			"c.id",
			"c.title",
			"c.version",
			"c.project_id",
			"c.sprint_id",
			"c.column_id",
			isOpen.as("open"),
		])
		.forNoKeyUpdate("c")
		.executeTakeFirst();
	if (!card) return { kind: "not_found" };
	// A sprint that was deleted in between released the Task; that is no conflict.
	if (
		card.version !== input.version ||
		card.project_id !== projectId ||
		(card.sprint_id !== null && card.sprint_id !== seen.sprint_id)
	) {
		return { kind: "refused", code: "version_conflict" };
	}
	const joins = sprintId !== card.sprint_id;
	if (joins && sprintId !== null && !card.open) {
		return { kind: "invalid", reason: "closed_task" };
	}
	const ok = {
		kind: "ok" as const,
		cardId: card.id,
		onBoard: card.column_id !== null,
	};
	const { beforeKeyNumber: before, afterKeyNumber: after } = input;
	const hasNeighbor = before !== undefined || after !== undefined;
	if (!joins && !hasNeighbor) {
		return { ...ok, changed: false, rebalanced: false };
	}

	let place = { position: null as number | null, rebalanced: false };
	if (sprintId !== null || hasNeighbor) {
		const group = { projectId, sprintId };
		const siblings = await loadSiblings(trx, group, card.id);
		const index = hasNeighbor
			? targetIndex(siblings, before, after)
			: siblings.length;
		if (typeof index === "string") return { kind: "invalid", reason: index };
		place = await positionAt(trx, group, siblings, index);
	}
	await setSprintLogActor(trx, input.actor);
	await trx
		.updateTable("cards")
		.set({
			sprint_id: sprintId,
			sprint_position: place.position,
			version: sql`version + 1`,
			// A board card computes its own; a stored one would never move again.
			...(!ok.onBoard && { updated_at: sql`now()` }),
		})
		.where("id", "=", card.id)
		.execute();
	const payload = {
		changed: [joins ? "sprint" : "sprint_position"],
		sprintId,
		sprintName: sprints.name,
	};
	if (ok.onBoard) {
		await recordActivity(trx, input.actor, workspaceId, "update", {
			cardId: card.id,
			payload: { cardTitle: card.title, ...payload },
		});
	} else {
		await recordTrackerItemActivity(
			trx,
			input.actor,
			workspaceId,
			"tracker_item_updated",
			{ cardId: card.id, payload: { title: card.title, ...payload } },
		);
	}
	return { ...ok, changed: true, rebalanced: place.rebalanced };
}

export const moveTaskInSprint = (input: TaskSprintInput) =>
	retryWhileBusy(() =>
		db.transaction().execute((trx) => moveInTransaction(trx, input)),
	);
