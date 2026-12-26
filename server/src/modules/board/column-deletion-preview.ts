// #472 (R0, R5): what deleting a column shows before it happens. The token
// changes with anything here, so a stale confirmation changes nothing.
import {
	mapColumnSlots,
	type StatusSlot,
} from "../../core/column-status-map.js";
import { formatCardKey } from "../../core/tracker-key.js";
import type { DBTransaction } from "../../db/kysely.js";
import { isArchivedWork } from "../../lib/archived-projects.js";
import type { HumanColumn } from "../../lib/helpers.js";
import { previewToken } from "../../lib/project-move-read.js";

async function readCards(
	trx: DBTransaction,
	workspaceId: number,
	columnId: number,
) {
	const rows = await trx
		.selectFrom("cards as c")
		.innerJoin("workspaces as w", "w.id", "c.workspace_id")
		.leftJoin("tracker_vocabularies as st", "st.id", "c.status_id")
		.select([
			"c.id",
			"c.title",
			"c.key_number",
			"c.item_type",
			"c.version",
			"w.name as workspace_name",
			"st.category",
			"st.slot",
			isArchivedWork("c").as("archived"),
		])
		.where("c.workspace_id", "=", workspaceId)
		.where("c.column_id", "=", columnId)
		.where("c.deleted_at", "is", null)
		.orderBy("c.position")
		.orderBy("c.id")
		.execute();
	const subtasks = rows.length
		? await trx
				.selectFrom("cards")
				.select(["id", "version", "parent_id"])
				.where(
					"parent_id",
					"in",
					rows.map((row) => row.id),
				)
				.where("deleted_at", "is", null)
				.orderBy("id")
				.execute()
		: [];
	const parents = new Set(subtasks.map((sub) => sub.parent_id));
	return {
		cards: rows.map((row) => ({
			id: row.id,
			key: formatCardKey(row.workspace_name, row.key_number),
			title: row.title,
			type:
				row.item_type === "subtask" ? ("subtask" as const) : ("task" as const),
			version: row.version,
			canceled: row.category === "canceled" || row.slot === "canceled",
			holdsSubtasks: parents.has(row.id),
			/** Work of an archived project (#564), which has to move along. */
			archived: row.archived,
		})),
		subtasks: subtasks.map(({ id, version }) => ({ id, version })),
	};
}

/** `columns` are the live workflow columns, the deleted one among them. */
export async function readDeletionPreview(
	trx: DBTransaction,
	workspaceId: number,
	column: HumanColumn,
	columns: readonly HumanColumn[],
) {
	const statuses = await trx
		.selectFrom("tracker_vocabularies")
		.select(["slot", "name"])
		.where("workspace_id", "=", workspaceId)
		.where("kind", "=", "status")
		.where("slot", "is not", null)
		.execute();
	const slots = mapColumnSlots(columns);
	const statusName = (id: number) => {
		const slot = slots.get(id) as StatusSlot;
		return statuses.find((status) => status.slot === slot)?.name ?? slot;
	};
	const preview = {
		column: {
			id: column.id,
			title: column.title,
			status: statusName(column.id),
		},
		...(await readCards(trx, workspaceId, column.id)),
		destinations: columns
			.filter((other) => other.id !== column.id)
			.map((other) => ({
				id: other.id,
				title: other.title,
				statusRole: other.status_role,
				isDone: other.is_done,
				wipLimit: other.wip_limit,
				status: statusName(other.id),
			})),
	};
	return { token: previewToken(preview), ...preview };
}

export type ColumnDeletionPreview = Awaited<
	ReturnType<typeof readDeletionPreview>
>;
