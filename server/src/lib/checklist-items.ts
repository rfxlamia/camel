import { z } from "zod";
import type { DBExecutor } from "../db/kysely.js";

/**
 * Checklist rules shared by the checklist module and card create (#237).
 * Kernel-owned so board can use them without importing the checklist
 * module, whose router imports board.
 */
export const CHECKLIST_ITEM_TITLE_MAX = 500;
/** Create-time cap only; the per-item checklist route has no card cap. */
export const CREATE_CHECKLIST_MAX_ITEMS = 50;
const CHECKLIST_POSITION_GAP = 1000;

export function checklistItemTitle(messages: {
	type: string;
	blank: string;
	tooLong: string;
}) {
	return z
		.string({ message: messages.type })
		.trim()
		.min(1, messages.blank)
		.max(CHECKLIST_ITEM_TITLE_MAX, messages.tooLong);
}

export const createCardChecklistSchema = z
	.array(
		checklistItemTitle({
			type: "checklist items must be strings",
			blank: "checklist items cannot be blank",
			tooLong: `checklist items must be at most ${CHECKLIST_ITEM_TITLE_MAX} characters`,
		}),
		{ message: "checklist must be an array" },
	)
	.max(
		CREATE_CHECKLIST_MAX_ITEMS,
		`checklist can have at most ${CREATE_CHECKLIST_MAX_ITEMS} items`,
	);

/** Bulk-inserts the first items of a brand-new card, keeping input order. */
export async function insertNewCardChecklist(
	dbExec: DBExecutor,
	input: {
		workspaceId: number;
		cardId: number;
		createdBy: number;
		titles: string[];
	},
): Promise<Array<{ id: number; title: string }>> {
	if (input.titles.length === 0) return [];
	const rows = await dbExec
		.insertInto("card_checklist_items")
		.values(
			input.titles.map((title, index) => ({
				card_id: input.cardId,
				workspace_id: input.workspaceId,
				created_by: input.createdBy,
				title,
				position: (index + 1) * CHECKLIST_POSITION_GAP,
			})),
		)
		.returning(["id", "title", "position"])
		.execute();
	// RETURNING order is not guaranteed; restore the input order explicitly.
	return rows
		.sort((a, b) => a.position - b.position)
		.map(({ id, title }) => ({ id, title }));
}
