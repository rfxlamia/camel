import type { DBExecutor } from "../../../db/kysely.js";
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
