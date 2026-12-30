// #475: how an Epic row is read and shown. Split from the store (#633).
import { formatKey } from "../../core/tracker-key.js";
import type { DBExecutor } from "../../db/kysely.js";
import { epicState } from "../../lib/epic-state.js";
import { workspacePrefix } from "./tracker-item-create-queries.js";
import { formatDate, formatTimestamp } from "./tracker-phase-serialize.js";

export type EpicRow = {
	id: number;
	key_number: number | null;
	project_id: number | null;
	title: string;
	description: string;
	version: number;
	created_at: Date;
	updated_at: Date | null;
	start_date: Date | string | null;
	end_date: Date | string | null;
	completed_on: Date | string | null;
	completion_reason: string | null;
	epic_position: number | null;
	status_slot: string | null;
};

export type Epic = ReturnType<typeof serializeEpic>;

export function serializeEpic(row: EpicRow, prefix: string) {
	return {
		id: row.id,
		key: formatKey(prefix, row.key_number!),
		projectId: row.project_id!,
		title: row.title,
		description: row.description,
		state: epicState(row.status_slot),
		startDate: formatDate(row.start_date),
		targetDate: formatDate(row.end_date),
		completedOn: formatDate(row.completed_on),
		completionReason: row.completion_reason,
		position: row.epic_position,
		version: row.version,
		createdAt: formatTimestamp(row.created_at),
		updatedAt: formatTimestamp(row.updated_at ?? row.created_at),
	};
}

/** Live Epics of one workspace; every caller narrows it further. */
export function selectEpics(dbExec: DBExecutor, workspaceId: number) {
	return dbExec
		.selectFrom("cards as e")
		.innerJoin("tracker_vocabularies as st", "st.id", "e.status_id")
		.select([
			"e.id",
			"e.key_number",
			"e.project_id",
			"e.title",
			"e.description",
			"e.version",
			"e.created_at",
			"e.updated_at",
			"e.start_date",
			"e.end_date",
			"e.completed_on",
			"e.completion_reason",
			"e.epic_position",
			"st.slot as status_slot",
		])
		.where("e.workspace_id", "=", workspaceId)
		.where("e.item_type", "=", "epic")
		.where("e.deleted_at", "is", null);
}

export async function readEpic(
	trx: DBExecutor,
	workspaceId: number,
	id: number,
) {
	const row = await selectEpics(trx, workspaceId)
		.where("e.id", "=", id)
		.executeTakeFirstOrThrow();
	return serializeEpic(row, (await workspacePrefix(trx, workspaceId))!);
}
