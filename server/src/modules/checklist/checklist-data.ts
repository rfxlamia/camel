import { sql } from "kysely";
import type { DBExecutor } from "../../db/kysely.js";

export type ChecklistItemResponse = {
	id: number;
	cardId: number;
	title: string;
	done: boolean;
	position: number;
	createdAt: string;
};

type ItemRow = {
	id: number;
	card_id: number;
	title: string;
	done: boolean;
	position: number;
	created_at: Date | string;
};

const COLUMNS = [
	"id",
	"card_id",
	"title",
	"done",
	"position",
	"created_at",
] as const;

export function toItemResponse(row: ItemRow): ChecklistItemResponse {
	return {
		id: row.id,
		cardId: row.card_id,
		title: row.title,
		done: row.done,
		position: row.position,
		createdAt: new Date(row.created_at).toISOString(),
	};
}

export async function listChecklistItems(
	dbExec: DBExecutor,
	workspaceId: number,
	cardId: number,
): Promise<ChecklistItemResponse[]> {
	const rows = await dbExec
		.selectFrom("card_checklist_items")
		.select(COLUMNS)
		.where("workspace_id", "=", workspaceId)
		.where("card_id", "=", cardId)
		.orderBy("position")
		.orderBy("id")
		.execute();
	return rows.map(toItemResponse);
}

/** Appends after the last item; call with the card row locked. */
export async function insertChecklistItem(
	dbExec: DBExecutor,
	input: {
		workspaceId: number;
		cardId: number;
		createdBy: number;
		title: string;
	},
): Promise<ChecklistItemResponse> {
	const last = await dbExec
		.selectFrom("card_checklist_items")
		.select((eb) => eb.fn.max("position").as("max"))
		.where("card_id", "=", input.cardId)
		.executeTakeFirst();
	const row = await dbExec
		.insertInto("card_checklist_items")
		.values({
			card_id: input.cardId,
			workspace_id: input.workspaceId,
			created_by: input.createdBy,
			title: input.title,
			position: Number(last?.max ?? 0) + 1000,
		})
		.returning(COLUMNS)
		.executeTakeFirstOrThrow();
	return toItemResponse(row);
}

export async function findChecklistItem(
	dbExec: DBExecutor,
	workspaceId: number,
	cardId: number,
	itemId: number,
) {
	return dbExec
		.selectFrom("card_checklist_items")
		.select(COLUMNS)
		.where("id", "=", itemId)
		.where("card_id", "=", cardId)
		.where("workspace_id", "=", workspaceId)
		.forUpdate()
		.executeTakeFirst();
}

export async function updateChecklistItem(
	dbExec: DBExecutor,
	itemId: number,
	patch: { done?: boolean; title?: string },
): Promise<ChecklistItemResponse> {
	const row = await dbExec
		.updateTable("card_checklist_items")
		.set(patch)
		.where("id", "=", itemId)
		.returning(COLUMNS)
		.executeTakeFirstOrThrow();
	return toItemResponse(row);
}

export async function deleteChecklistItem(dbExec: DBExecutor, itemId: number) {
	await dbExec
		.deleteFrom("card_checklist_items")
		.where("id", "=", itemId)
		.execute();
}

/**
 * Every checklist write counts as a card change: bumps the card's version
 * (optimistic locking) and returns the new one. Call with the card locked.
 */
export async function bumpCardVersion(
	dbExec: DBExecutor,
	cardId: number,
): Promise<number> {
	const row = await dbExec
		.updateTable("cards")
		.set({ version: sql`version + 1` })
		.where("id", "=", cardId)
		.returning("version")
		.executeTakeFirstOrThrow();
	return row.version;
}
