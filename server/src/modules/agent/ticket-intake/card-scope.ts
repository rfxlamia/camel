import { db } from "../../../db/kysely.js";

const MAX_CARD_ID = 2 ** 31 - 1;

/** Whether the card belongs to the workspace. A deleted card still does. */
export async function ticketCardInWorkspace(
	workspaceId: number,
	cardId: number,
): Promise<boolean> {
	if (cardId < 1 || cardId > MAX_CARD_ID) return false;
	const card = await db
		.selectFrom("cards")
		.select("id")
		.where("id", "=", cardId)
		.where("workspace_id", "=", workspaceId)
		.executeTakeFirst();
	return card !== undefined;
}
