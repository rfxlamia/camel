// #564: a project goes to Trash with its Epics, Tasks and Subtasks.
import type { AuthUser } from "../../auth.js";
import type { DBTransaction } from "../../db/kysely.js";
import { setSprintLogActor } from "../../lib/sprint-log-actor.js";
import { lockProjectWork, type Names } from "./tracker-convert-read.js";
import { type Removed, removeCards } from "./tracker-delete-write.js";

const ORDER = { subtask: 0, task: 1, epic: 2 };

/**
 * They join the group of the project, which is already marked as deleted. Links
 * between them stay stored for a restore. The locks are NOWAIT: run it in
 * `retryWhileBusy`.
 */
export async function trashProjectWork(
	trx: DBTransaction,
	input: {
		workspaceId: number;
		actor: AuthUser;
		names: Names;
		projectId: number;
	},
): Promise<Removed[]> {
	const { workspaceId, actor, names, projectId } = input;
	const cards = await lockProjectWork(trx, workspaceId, projectId);
	await setSprintLogActor(trx, actor);
	const removed = await removeCards(trx, {
		workspaceId,
		actor,
		names,
		cards: cards.sort(
			(a, b) => ORDER[a.item_type] - ORDER[b.item_type] || a.id - b.id,
		),
	});
	if (removed.length > 0) {
		// All at once, where the deletion of one card marks its own.
		await trx
			.updateTable("notifications")
			.set({ source_deleted: true })
			.where(
				"card_id",
				"in",
				removed.map(({ id }) => id),
			)
			.execute();
	}
	return removed;
}
