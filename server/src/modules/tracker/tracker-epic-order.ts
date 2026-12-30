// #633: the manual order of a project's Epics, kept in `cards.epic_position`.
import { sql } from "kysely";
import {
	POSITION_GAP,
	positionBetween,
	rebalance,
} from "../../core/position.js";
import type { DBExecutor, DBTransaction } from "../../db/kysely.js";

type Sibling = { id: number; epic_position: number | null };

/** Where a new or moved-in Epic goes: after the last one of the project. */
export async function lastEpicPosition(
	trx: DBExecutor,
	workspaceId: number,
	projectId: number,
): Promise<number> {
	const row = await trx
		.selectFrom("cards")
		.select(sql<number | null>`max(epic_position)`.as("last"))
		.where("workspace_id", "=", workspaceId)
		.where("project_id", "=", projectId)
		.where("item_type", "=", "epic")
		.where("deleted_at", "is", null)
		.executeTakeFirstOrThrow();
	return (row.last ?? 0) + POSITION_GAP;
}

/**
 * Locks every live Epic of the project in one statement, ordered by id, so two
 * reorders of one project queue up instead of deadlocking.
 */
export async function lockEpicsOfProjectOf(
	trx: DBTransaction,
	workspaceId: number,
	epicId: number,
): Promise<void> {
	const row = await trx
		.selectFrom("cards")
		.select("project_id")
		.where("id", "=", epicId)
		.where("workspace_id", "=", workspaceId)
		.where("item_type", "=", "epic")
		.where("deleted_at", "is", null)
		.executeTakeFirst();
	if (!row?.project_id) return;
	await trx
		.selectFrom("cards")
		.select("id")
		.where("workspace_id", "=", workspaceId)
		.where("project_id", "=", row.project_id)
		.where("item_type", "=", "epic")
		.where("deleted_at", "is", null)
		.orderBy("id")
		.forNoKeyUpdate()
		.execute();
}

export type OrderPlan =
	| { kind: "bad_anchor"; error: string }
	| { kind: "same" }
	| {
			kind: "place";
			/** The Epic's own new position. */
			position: number;
			/** Siblings that were respaced, when the gap was used up. */
			siblings: { id: number; position: number }[];
	  };

const ANCHOR_ERROR = "afterEpicId must be another Epic of this project";

/** The order of the project's Epics: placed ones first, then by key. */
async function orderedEpics(
	trx: DBExecutor,
	workspaceId: number,
	projectId: number,
): Promise<Sibling[]> {
	return trx
		.selectFrom("cards")
		.select(["id", "epic_position"])
		.where("workspace_id", "=", workspaceId)
		.where("project_id", "=", projectId)
		.where("item_type", "=", "epic")
		.where("deleted_at", "is", null)
		.orderBy(sql`epic_position NULLS LAST`)
		.orderBy("key_number")
		.orderBy("id")
		.execute();
}

/**
 * Where the Epic goes when it follows `afterEpicId` (`null`: first). Reads
 * only; the caller writes the plan once nothing else refuses the update.
 */
export async function planEpicOrder(
	trx: DBExecutor,
	input: {
		workspaceId: number;
		projectId: number;
		epicId: number;
		afterEpicId: number | null;
	},
): Promise<OrderPlan> {
	const { workspaceId, projectId, epicId, afterEpicId } = input;
	const all = await orderedEpics(trx, workspaceId, projectId);
	const others = all.filter((e) => e.id !== epicId);
	const index =
		afterEpicId === null
			? 0
			: others.findIndex((e) => e.id === afterEpicId) + 1;
	if (afterEpicId !== null && index === 0) {
		return { kind: "bad_anchor", error: ANCHOR_ERROR };
	}
	const before = all.findIndex((e) => e.id === epicId);
	if (before === index) return { kind: "same" };
	const prev = index > 0 ? others[index - 1]! : null;
	const next = index < others.length ? others[index]! : null;
	const settled = others.every((e) => e.epic_position !== null);
	if (settled) {
		try {
			const position = positionBetween(
				prev?.epic_position ?? null,
				next?.epic_position ?? null,
			);
			return { kind: "place", position, siblings: [] };
		} catch (error) {
			if (!(error instanceof RangeError)) throw error;
		}
	}
	const order = [
		...others.slice(0, index),
		{ id: epicId },
		...others.slice(index),
	];
	const fresh = rebalance(order.length);
	const position = fresh[index]!;
	return {
		kind: "place",
		position,
		siblings: others.map((e, i) => ({
			id: e.id,
			position: fresh[i < index ? i : i + 1]!,
		})),
	};
}

export async function respaceSiblings(
	trx: DBTransaction,
	siblings: { id: number; position: number }[],
): Promise<void> {
	for (const { id, position } of siblings) {
		await trx
			.updateTable("cards")
			.set({ epic_position: position })
			.where("id", "=", id)
			.execute();
	}
}
