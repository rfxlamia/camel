// Requires PostgreSQL with the schema applied. Gated behind RUN_INTEGRATION=1.
// Run: RUN_INTEGRATION=1 npm run test --workspace=server -- src/modules/github/webhook-deliveries.integration.test.ts
// #269: delivery ids are kept only as long as GitHub may redeliver them.
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { pool } from "../../db/pool.js";
import { pruneWebhookDeliveries } from "./index.js";

describe.skipIf(!process.env.RUN_INTEGRATION)(
	"pruneWebhookDeliveries (#269)",
	() => {
		const oldId = `prune-old-${randomUUID()}`;
		const newId = `prune-new-${randomUUID()}`;
		afterAll(async () => {
			await pool.query(
				"DELETE FROM github_webhook_deliveries WHERE delivery_id = ANY($1)",
				[[oldId, newId]],
			);
			await pool.end();
		});

		it("deletes deliveries older than 30 days and keeps recent ones", async () => {
			await pool.query(
				"INSERT INTO github_webhook_deliveries (delivery_id, event, received_at) VALUES ($1, 'issues', now() - interval '31 days'), ($2, 'issues', now() - interval '29 days')",
				[oldId, newId],
			);

			await pruneWebhookDeliveries();

			const { rows } = await pool.query<{ delivery_id: string }>(
				"SELECT delivery_id FROM github_webhook_deliveries WHERE delivery_id = ANY($1)",
				[[oldId, newId]],
			);
			expect(rows.map((r) => r.delivery_id)).toEqual([newId]);
		});
	},
);
