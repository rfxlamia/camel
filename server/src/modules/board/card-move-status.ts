// The status a moved card gets, and whether it leaves a Done column.
import { sql } from "kysely";
import {
	mapColumnSlots,
	statusIdForSlot,
} from "../../core/column-status-map.js";
import { sourceIsDoneForMove } from "../../core/done-at-on-move.js";
import type { DBTransaction } from "../../db/kysely.js";

/** `statusId` is undefined inside one column, where the status stays. */
export async function resolveMoveStatus(
	trx: DBTransaction,
	input: {
		workspaceId: number;
		fromColumnId: number;
		target: {
			id: number;
			board_id: number | null;
			project_id: number | null;
			is_done: boolean;
		};
	},
): Promise<{ statusId: number | undefined; sourceIsDone: boolean }> {
	const { workspaceId, fromColumnId, target } = input;
	if (fromColumnId === target.id) {
		return { statusId: undefined, sourceIsDone: target.is_done };
	}
	const siblingColumns = await trx
		.selectFrom("columns")
		.select(["id", "position", "is_done", "status_role"])
		.where("workspace_id", "=", workspaceId)
		.where(sql<boolean>`board_id IS NOT DISTINCT FROM ${target.board_id}`)
		.where(sql<boolean>`project_id IS NOT DISTINCT FROM ${target.project_id}`)
		.where("retired_at", "is", null)
		.orderBy("position")
		.orderBy("id")
		.execute();
	let sourceIsDone = sourceIsDoneForMove({
		isSameColumn: false,
		targetIsDone: target.is_done,
		sourceColumnId: fromColumnId,
		siblingColumns,
	});
	if (sourceIsDone === "missing") {
		const sourceColumn = await trx
			.selectFrom("columns")
			.select("is_done")
			.where("id", "=", fromColumnId)
			.where("workspace_id", "=", workspaceId)
			.executeTakeFirst();
		if (!sourceColumn) {
			throw new Error("Source column is not in the workspace board geometry");
		}
		sourceIsDone = sourceColumn.is_done;
	}
	const slot = mapColumnSlots(siblingColumns).get(target.id);
	if (!slot) {
		throw new Error(
			"Destination column is not in the workspace board geometry",
		);
	}
	const statusRows = await trx
		.selectFrom("tracker_vocabularies")
		.select(["id", "kind", "slot"])
		.where("workspace_id", "=", workspaceId)
		.where("kind", "=", "status")
		.execute();
	const statusId = statusIdForSlot(statusRows, slot);
	if (statusId === null) {
		throw new Error(`Status vocabulary missing for slot: ${slot}`);
	}
	return { statusId, sourceIsDone };
}
