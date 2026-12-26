import { sql } from "kysely";
import type { DBExecutor, DBTransaction } from "../../../db/kysely.js";
import { eventPayload } from "../../../lib/work-item-events.js";

export type TicketHistoryEntry = {
	title: string;
	issueUrl: string;
	createdAt: Date;
};

export async function getTicketHistory(
	dbExec: DBExecutor,
	workspaceId: number,
	cardId: number,
): Promise<TicketHistoryEntry[]> {
	const rows = await dbExec
		.selectFrom("card_events as e")
		.select([eventPayload.as("payload"), "created_at"])
		.where("workspace_id", "=", workspaceId)
		.where("card_id", "=", cardId)
		.where("event_type", "=", "linear_ticket_created")
		// The purge (#559) takes the title and the URL out of an entry.
		.where(sql<boolean>`e.payload ? 'issueUrl'`)
		.orderBy("created_at", "desc")
		.orderBy("id", "desc")
		.execute();

	return rows.map((row) => {
		const payload = row.payload as { title?: string; issueUrl?: string };
		return {
			title: payload.title ?? "",
			issueUrl: payload.issueUrl ?? "",
			createdAt: row.created_at,
		};
	});
}

/**
 * Whether the card was purged (#559), so that no new copy of its title is
 * stored. The share lock waits for a purge that holds the card.
 */
export async function cardIsPurged(
	trx: DBTransaction,
	cardId: number,
): Promise<boolean> {
	const card = await trx
		.selectFrom("cards")
		.select("purged_at")
		.where("id", "=", cardId)
		.forShare()
		.executeTakeFirst();
	return card?.purged_at != null;
}
