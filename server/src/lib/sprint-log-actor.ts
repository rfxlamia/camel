import { sql } from "kysely";
import type { DBTransaction } from "../db/kysely.js";

/**
 * Names who changes cards in this transaction. The database writes a running
 * sprint's log itself (`cards_log_sprint` in schema.sql) and stores no actor
 * without this. Call it before the first change of a card.
 */
export async function setSprintLogActor(
	trx: DBTransaction,
	actor: { id: number },
): Promise<void> {
	await sql`SELECT set_config('camel.actor_id', ${String(actor.id)}, true)`.execute(
		trx,
	);
}
