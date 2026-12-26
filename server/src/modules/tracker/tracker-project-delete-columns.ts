// #472 (R0, R10): deleting a customized project keeps its Tasks, so the cards
// on its own columns need workspace columns first.
import { sql } from "kysely";
import type { DBTransaction } from "../../db/kysely.js";
import {
	type ColumnChoices,
	type MappingCard,
	type MappingRead,
	mapCards,
	readColumnMapping,
} from "../../lib/column-mapping.js";
import { previewToken } from "../../lib/project-move-read.js";

/** `columns` is there only when cards sit on the project's own columns. */
export type ProjectDeletion = {
	token: string;
	columns?: NonNullable<MappingRead["preview"]>;
};

/**
 * What the deletion moves; `null` for a project on the workspace's columns.
 * Locks the moving cards, and writes nothing.
 */
export async function readDeletion(
	trx: DBTransaction,
	workspaceId: number,
	projectId: number,
) {
	const own = await trx
		.selectFrom("columns")
		.select("id")
		.where("workspace_id", "=", workspaceId)
		.where("project_id", "=", projectId)
		.where("retired_at", "is", null)
		.executeTakeFirst();
	if (!own) return null;
	const tasks = await trx
		.selectFrom("cards")
		.select("id")
		.where("workspace_id", "=", workspaceId)
		.where("project_id", "=", projectId)
		.where("item_type", "=", "task")
		.where("deleted_at", "is", null)
		.execute();
	const mapping = await readColumnMapping(trx, {
		workspaceId,
		taskIds: tasks.map((task) => task.id),
		toProjectId: null,
	});
	const deletion: ProjectDeletion = {
		token: previewToken(mapping.preview ?? {}),
		...(mapping.preview && { columns: mapping.preview }),
	};
	return { mapping, deletion };
}

export type DeletionChoices = {
	confirm?: string;
	moveColumns?: ColumnChoices;
};

/** The cards to move, or what to answer instead; writes nothing. */
export async function planColumnMoves(
	trx: DBTransaction,
	workspaceId: number,
	projectId: number,
	choices: DeletionChoices,
): Promise<
	| { kind: "preview"; deletion: ProjectDeletion }
	| { kind: "bad_columns"; error: string }
	| { kind: "cards"; cards: MappingCard[]; customized: boolean }
> {
	const read = await readDeletion(trx, workspaceId, projectId);
	if (!read) return { kind: "cards", cards: [], customized: false };
	const { mapping, deletion } = read;
	if (deletion.columns && choices.confirm !== deletion.token) {
		return { kind: "preview", deletion };
	}
	const mapped = mapCards(mapping, choices.moveColumns);
	if ("error" in mapped) return { kind: "bad_columns", error: mapped.error };
	return { kind: "cards", cards: mapped.cards, customized: true };
}

/** Deleted cards stay where they are; restoring one picks another column. */
export async function retireProjectColumns(
	trx: DBTransaction,
	workspaceId: number,
	projectId: number,
) {
	await trx
		.updateTable("columns")
		.set({ retired_at: sql`now()` })
		.where("workspace_id", "=", workspaceId)
		.where("project_id", "=", projectId)
		.where("retired_at", "is", null)
		.execute();
}
