// #406: finish-to-start links between Tasks, for every path that ends one.
import type { AuthUser } from "../auth.js";
import type { DBExecutor, DBTransaction } from "../db/kysely.js";
import { recordActivity } from "./helpers.js";

type LiveLink = {
	predecessorId: number;
	successorId: number;
	predecessorTitle: string;
	successorTitle: string;
};

/** Links whose two tasks are both live and still in the project. */
export function selectLiveLinks(dbExec: DBExecutor, projectId: number) {
	return dbExec
		.selectFrom("tracker_dependencies as d")
		.innerJoin("cards as p", "p.id", "d.predecessor_id")
		.innerJoin("cards as s", "s.id", "d.successor_id")
		.select([
			"d.predecessor_id as predecessorId",
			"d.successor_id as successorId",
			"p.title as predecessorTitle",
			"s.title as successorTitle",
			"p.key_number as predecessorKeyNumber",
			"s.key_number as successorKeyNumber",
		])
		.where("d.project_id", "=", projectId)
		.where("p.project_id", "=", projectId)
		.where("s.project_id", "=", projectId)
		.where("p.deleted_at", "is", null)
		.where("s.deleted_at", "is", null)
		.orderBy("d.predecessor_id")
		.orderBy("d.successor_id");
}

export async function recordDependencyChange(
	trx: DBTransaction,
	eventType: "tracker_dependency_added" | "tracker_dependency_removed",
	change: { actor: AuthUser; workspaceId: number; projectId: number },
	link: LiveLink,
): Promise<void> {
	await recordActivity(trx, change.actor, change.workspaceId, eventType, {
		cardId: link.successorId,
		payload: {
			projectId: change.projectId,
			predecessorId: link.predecessorId,
			successorId: link.successorId,
			cardTitle: link.successorTitle,
			predecessorTitle: link.predecessorTitle,
		},
	});
}

/**
 * Removes every link between a Task that leaves the project and one that does
 * not, and records the ones in `listed`; a link to a deleted Task goes unseen.
 * Links between two of the `taskIds` stay. Their rows must be locked. NOWAIT,
 * because a card or column move may hold a linked Task while it waits for one
 * of them: run the transaction in `retryWhileBusy`.
 */
export async function removeTaskLinks(
	trx: DBTransaction,
	change: {
		actor: AuthUser;
		workspaceId: number;
		projectId: number;
		taskIds: number[];
	},
	listed: readonly LiveLink[],
): Promise<void> {
	const { taskIds } = change;
	if (taskIds.length === 0) return;
	const locked = await trx
		.selectFrom("tracker_dependencies")
		.select(["predecessor_id", "successor_id"])
		.where((eb) =>
			eb.or([
				eb("predecessor_id", "in", taskIds),
				eb("successor_id", "in", taskIds),
			]),
		)
		.forUpdate()
		.noWait()
		.execute();
	const leaving = new Set(taskIds);
	const broken = locked.filter(
		(row) => leaving.has(row.predecessor_id) !== leaving.has(row.successor_id),
	);
	if (broken.length === 0) return;
	const partners = broken.map((row) =>
		leaving.has(row.predecessor_id) ? row.successor_id : row.predecessor_id,
	);
	await trx
		.selectFrom("cards")
		.select("id")
		.where("id", "in", partners)
		.orderBy("id")
		.forKeyShare()
		.noWait()
		.execute();
	await trx
		.deleteFrom("tracker_dependencies")
		.where((eb) =>
			eb.or([
				eb.and([
					eb("predecessor_id", "in", taskIds),
					eb("successor_id", "not in", taskIds),
				]),
				eb.and([
					eb("successor_id", "in", taskIds),
					eb("predecessor_id", "not in", taskIds),
				]),
			]),
		)
		.execute();
	for (const link of listed) {
		const removed = broken.some(
			(row) =>
				row.predecessor_id === link.predecessorId &&
				row.successor_id === link.successorId,
		);
		if (removed) {
			await recordDependencyChange(
				trx,
				"tracker_dependency_removed",
				change,
				link,
			);
		}
	}
}
