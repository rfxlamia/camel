import { sql } from "kysely";
import { db } from "../../db/kysely.js";
import { logger } from "../../lib/logger.js";

/**
 * Drops delivery ids older than 30 days. They exist only to skip GitHub
 * redeliveries, which come within days, so older rows are dead weight (#269).
 * Never throws: it runs at startup and on a timer.
 */
export async function pruneWebhookDeliveries(): Promise<number> {
	try {
		const result = await db
			.deleteFrom("github_webhook_deliveries")
			.where("received_at", "<", sql<Date>`now() - interval '30 days'`)
			.executeTakeFirst();
		const count = Number(result.numDeletedRows ?? 0);
		if (count > 0) logger.info({ count }, "github: pruned webhook deliveries");
		return count;
	} catch (err) {
		logger.error({ err }, "github: failed to prune webhook deliveries");
		return 0;
	}
}
