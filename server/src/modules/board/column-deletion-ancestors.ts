// #472 (R0): the completed Tasks and Epics above the cards that a column
// deletion opens, and reopening them with it.
import type { DBTransaction } from "../../db/kysely.js";
import {
	type CompletedAncestor,
	readCompletedAncestors,
} from "../../lib/completed-ancestors.js";
import {
	type ReopenActor,
	type ReopenedAncestor,
	reopenEpic,
	reopenTask,
} from "../../lib/reopen-ancestor.js";

type Found = Awaited<ReturnType<typeof readCompletedAncestors>>[number];

/** Locks them. Epics come first, because a Done Epic refuses an open Task. */
export async function readOpenedAncestors(
	trx: DBTransaction,
	workspaceId: number,
	openingIds: readonly number[],
): Promise<Found[]> {
	const found = new Map<number, Found>();
	for (const cardId of openingIds) {
		const above = await readCompletedAncestors(
			trx,
			workspaceId,
			{ cardId },
			{ lock: true },
		);
		for (const entry of above) {
			// A Task that moves along opens by itself.
			if (!openingIds.includes(entry.ancestor.id)) {
				found.set(entry.ancestor.id, entry);
			}
		}
	}
	return [...found.values()].sort(
		(a, b) =>
			Number(b.ancestor.type === "epic") - Number(a.ancestor.type === "epic") ||
			a.ancestor.id - b.ancestor.id,
	);
}

export function sameAsConfirmed(
	ancestors: readonly CompletedAncestor[],
	confirmed: readonly { id: number; version: number }[],
): boolean {
	return (
		ancestors.length === confirmed.length &&
		ancestors.every(({ id, version }) =>
			confirmed.some((entry) => entry.id === id && entry.version === version),
		)
	);
}

export async function reopenAll(
	trx: DBTransaction,
	actor: ReopenActor,
	found: readonly Found[],
): Promise<ReopenedAncestor[]> {
	const reopened: ReopenedAncestor[] = [];
	for (const { ancestor, row } of found) {
		reopened.push(
			ancestor.type === "epic"
				? await reopenEpic(trx, actor, ancestor, row.project_id!)
				: await reopenTask(trx, actor, ancestor, row.column_id !== null),
		);
	}
	return reopened;
}
