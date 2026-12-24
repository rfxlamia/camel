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
 * Removes every link of a Task that leaves the project, and records the ones
 * in `listed`; a link to a deleted Task goes unseen. The Task's row must be
 * locked. NOWAIT, because a card or column move may hold a linked Task while it
 * waits for this one: run the transaction in `retryWhileBusy`.
 */
export async function removeTaskLinks(
	trx: DBTransaction,
	change: {
		actor: AuthUser;
		workspaceId: number;
		projectId: number;
		taskId: number;
	},
	listed: readonly LiveLink[],
): Promise<void> {
	const { taskId } = change;
	const locked = await trx
		.selectFrom("tracker_dependencies")
		.select(["predecessor_id", "successor_id"])
		.where((eb) =>
			eb.or([
				eb("predecessor_id", "=", taskId),
				eb("successor_id", "=", taskId),
			]),
		)
		.forUpdate()
		.noWait()
		.execute();
	if (locked.length === 0) return;
	const partners = locked.map((row) =>
		row.predecessor_id === taskId ? row.successor_id : row.predecessor_id,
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
				eb("predecessor_id", "=", taskId),
				eb("successor_id", "=", taskId),
			]),
		)
		.execute();
	for (const link of listed) {
		const removed = locked.some(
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

export const LINKED_MOVE_MESSAGE =
	"Remove this task's dependencies before moving it to another project.";

/** Whether the task would leave the project of a live task it is linked to. */
export async function leavesLinkedTasks(
	trx: DBTransaction,
	cardId: number,
	projectId: number | null,
): Promise<boolean> {
	const linked = await trx
		.selectFrom("tracker_dependencies as d")
		.innerJoin("cards as other", (join) =>
			join.on((eb) =>
				eb.or([
					eb.and([
						eb("d.predecessor_id", "=", cardId),
						eb("other.id", "=", eb.ref("d.successor_id")),
					]),
					eb.and([
						eb("d.successor_id", "=", cardId),
						eb("other.id", "=", eb.ref("d.predecessor_id")),
					]),
				]),
			),
		)
		.select("other.id")
		.where("other.deleted_at", "is", null)
		.where("other.project_id", "is distinct from", projectId)
		.limit(1)
		.executeTakeFirst();
	return linked !== undefined;
}
