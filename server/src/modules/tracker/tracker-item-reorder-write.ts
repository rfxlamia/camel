import { sql } from "kysely";
import type { AuthUser } from "../../auth.js";
import {
	neighborsAt,
	positionBetween,
	rebalance,
} from "../../core/position.js";
import { type DBExecutor, type DBTransaction } from "../../db/kysely.js";
import { recordTrackerItemActivity } from "../../lib/tracker-item-activity.js";
import { shareWorkspaceLock } from "../../lib/workspace-mutation-lock.js";

type Sibling = { id: number; key_number: number; position: number };

export type ReorderWriteResult =
	| { kind: "not_found" }
	| { kind: "bad_neighbors" }
	| { kind: "non_adjacent_neighbors" }
	/** `rebalanced`: sibling positions were respaced, not just this item. */
	| { kind: "ok"; rebalanced: boolean };

export type ReorderWriteInput = {
	workspaceId: number;
	actor: AuthUser;
	cardId: number;
	/** Neighbor key numbers; `undefined` means that side was not supplied. */
	beforeKeyNumber: number | undefined;
	afterKeyNumber: number | undefined;
};

/** Live column-less siblings in one project/phase bucket, ordered by plan_position. */
async function loadBucketSiblings(
	trx: DBExecutor,
	workspaceId: number,
	projectId: number | null,
	phaseId: number | null,
	excludeId: number,
): Promise<Sibling[]> {
	let query = trx
		.selectFrom("cards")
		.select([
			"id",
			sql<number>`key_number`.as("key_number"),
			sql<number>`COALESCE(plan_position, 1e15)`.as("position"),
		])
		.where("workspace_id", "=", workspaceId)
		.where("column_id", "is", null)
		.where("item_type", "=", "task")
		.where("deleted_at", "is", null)
		.where("id", "<>", excludeId)
		.orderBy(sql`COALESCE(plan_position, 1e15)`)
		.orderBy("id")
		.forUpdate();
	query =
		projectId === null
			? query.where("project_id", "is", null)
			: query.where("project_id", "=", projectId);
	query =
		phaseId === null
			? query.where("phase_id", "is", null)
			: query.where("phase_id", "=", phaseId);
	return query.execute();
}

/**
 * Target index among siblings, or the failure kind for unusable neighbors.
 * Give it at least one neighbor.
 */
export function targetIndex(
	siblings: Pick<Sibling, "key_number">[],
	before: number | undefined,
	after: number | undefined,
): number | "bad_neighbors" | "non_adjacent_neighbors" {
	const indexOf = (keyNumber: number | undefined) =>
		keyNumber === undefined
			? undefined
			: siblings.findIndex((s) => s.key_number === keyNumber);
	const beforeIndex = indexOf(before);
	const afterIndex = indexOf(after);
	if (beforeIndex === -1 || afterIndex === -1) return "bad_neighbors";
	if (beforeIndex !== undefined && afterIndex !== undefined) {
		return afterIndex === beforeIndex + 1
			? afterIndex
			: "non_adjacent_neighbors";
	}
	return beforeIndex !== undefined ? beforeIndex + 1 : (afterIndex as number);
}

/** Midpoint position at `index`; on too-close neighbors respace the bucket first. */
async function positionAt(
	trx: DBExecutor,
	siblings: Sibling[],
	index: number,
): Promise<{ position: number; rebalanced: boolean }> {
	try {
		const { before, after } = neighborsAt(
			siblings.map((s) => Number(s.position)),
			index,
		);
		return { position: positionBetween(before, after), rebalanced: false };
	} catch (error) {
		if (!(error instanceof RangeError)) throw error;
		const fresh = rebalance(siblings.length);
		for (let i = 0; i < siblings.length; i++) {
			await trx
				.updateTable("cards")
				.set({ plan_position: fresh[i] })
				.where("id", "=", siblings[i].id)
				.execute();
		}
		const { before, after } = neighborsAt(fresh, index);
		return { position: positionBetween(before, after), rebalanced: true };
	}
}

/** Move one column-less item between two bucket neighbors (plan_position only). */
export async function reorderInTransaction(
	trx: DBTransaction,
	input: ReorderWriteInput,
): Promise<ReorderWriteResult> {
	const { workspaceId, cardId } = input;
	// Project deletion locks the workspace before its cards.
	await shareWorkspaceLock(trx, workspaceId);
	const locked = await trx
		.selectFrom("cards")
		.select(["id", "title", "project_id", "phase_id"])
		.where("id", "=", cardId)
		.where("workspace_id", "=", workspaceId)
		.where("column_id", "is", null)
		.where("item_type", "=", "task")
		.where("deleted_at", "is", null)
		.forUpdate()
		.executeTakeFirst();
	if (!locked) return { kind: "not_found" };

	const siblings = await loadBucketSiblings(
		trx,
		workspaceId,
		locked.project_id,
		locked.phase_id,
		locked.id,
	);
	const index = targetIndex(
		siblings,
		input.beforeKeyNumber,
		input.afterKeyNumber,
	);
	if (typeof index === "string") return { kind: index };

	const { position, rebalanced } = await positionAt(trx, siblings, index);
	await trx
		.updateTable("cards")
		.set({ plan_position: position })
		.where("id", "=", locked.id)
		.execute();
	await recordTrackerItemActivity(
		trx,
		input.actor,
		workspaceId,
		"tracker_item_updated",
		{
			cardId: locked.id,
			payload: { title: locked.title, changed: ["position"] },
		},
	);
	return { kind: "ok", rebalanced };
}
