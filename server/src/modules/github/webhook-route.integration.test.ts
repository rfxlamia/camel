// Requires PostgreSQL with the schema applied. Gated behind RUN_INTEGRATION=1.
import "dotenv/config";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "../../db/kysely.js";
import { pool } from "../../db/pool.js";
import type { GithubWebhookHandler } from "./index.js";
import {
	buildWebhookTestApp,
	signedHeaders,
	TEST_SECRET,
} from "./webhook-test-support.js";

const body = JSON.stringify({ action: "opened" });

async function deliveryRows(deliveryId: string) {
	return db
		.selectFrom("github_webhook_deliveries")
		.selectAll()
		.where("delivery_id", "=", deliveryId)
		.execute();
}

function appWith(handler: GithubWebhookHandler) {
	return buildWebhookTestApp({
		db,
		secret: TEST_SECRET,
		handlers: { issues: handler },
	});
}

describe.skipIf(!process.env.RUN_INTEGRATION)(
	"POST /api/github/webhook (real PostgreSQL)",
	() => {
		afterAll(async () => {
			await pool.end();
		});

		it("records a handled delivery once and reports the redelivery as a duplicate", async () => {
			let calls = 0;
			const app = appWith(async () => {
				calls += 1;
			});
			const deliveryId = randomUUID();

			const first = await request(app)
				.post("/api/github/webhook")
				.set(signedHeaders(body, "issues", deliveryId))
				.send(body);
			const second = await request(app)
				.post("/api/github/webhook")
				.set(signedHeaders(body, "issues", deliveryId))
				.send(body);

			expect(first.status).toBe(200);
			expect(second.status).toBe(200);
			expect(second.body).toEqual({ duplicate: true });
			expect(calls).toBe(1);
			const rows = await deliveryRows(deliveryId);
			expect(rows).toHaveLength(1);
			expect(rows[0].event).toBe("issues");
		});

		it("returns 500 and keeps no delivery row when the handler fails", async () => {
			const app = appWith(async () => {
				throw new Error("card not found");
			});
			const deliveryId = randomUUID();

			const res = await request(app)
				.post("/api/github/webhook")
				.set(signedHeaders(body, "issues", deliveryId))
				.send(body);

			expect(res.status).toBe(500);
			expect(await deliveryRows(deliveryId)).toHaveLength(0);
		});
	},
);
