import type { DBTransaction } from "../db/kysely.js";

export const LINKED_MOVE_MESSAGE =
	"Remove this task's dependencies before moving it to another project.";

/**
 * Whether the task would end up in another project than a live task it is
 * linked to (#406). Hold the task's row lock first: a link being added keeps
 * that row share-locked, so it is committed and visible here.
 */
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
