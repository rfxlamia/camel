// Requires PostgreSQL. Gated behind RUN_INTEGRATION=1.
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pool } from "./pool.js";

const schemaSql = readFileSync(
	new URL("./schema.sql", import.meta.url),
	"utf8",
);
const SCHEMA = "github_schema_test";
type Client = Awaited<ReturnType<typeof pool.connect>>;

async function withSchema<T>(fn: (client: Client) => Promise<T>) {
	const client = await pool.connect();
	try {
		await client.query(`SET search_path TO ${SCHEMA}, public`);
		return await fn(client);
	} finally {
		client.release();
	}
}

async function fixture(client: Client) {
	const user = await client.query<{ id: number }>(
		`INSERT INTO users (username, display_name, password_hash)
		 VALUES ($1, 'GitHub Fixture', 'x') RETURNING id`,
		[`gh-${randomUUID()}`],
	);
	const userId = user.rows[0].id;
	const ws = await client.query<{ id: number }>(
		`INSERT INTO workspaces (name, owner_user_id) VALUES ('GH', $1) RETURNING id`,
		[userId],
	);
	const workspaceId = ws.rows[0].id;
	const column = await client.query<{ id: number }>(
		`INSERT INTO columns (workspace_id, title, position) VALUES ($1, 'Todo', 1) RETURNING id`,
		[workspaceId],
	);
	const status = await client.query<{ id: number }>(
		`INSERT INTO tracker_vocabularies (workspace_id, kind, name, position, colour, slot)
		 VALUES ($1, 'status', 'Todo', 1, '#888888', 'todo') RETURNING id`,
		[workspaceId],
	);
	const newCard = async () =>
		(
			await client.query<{ id: number }>(
				`INSERT INTO cards (workspace_id, column_id, status_id, title, position)
				 VALUES ($1, $2, $3, 'Issue card', 1) RETURNING id`,
				[workspaceId, column.rows[0].id, status.rows[0].id],
			)
		).rows[0].id;
	return { userId, workspaceId, newCard };
}

describe.skipIf(!process.env.RUN_INTEGRATION)(
	"github sync schema (real PostgreSQL)",
	() => {
		beforeAll(async () => {
			await pool.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
			await pool.query(`CREATE SCHEMA ${SCHEMA}`);
		});
		afterAll(async () => {
			await pool.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
			await pool.end();
		});

		it("applies twice and enforces one repo per workspace, one card per issue, and cascades", async () => {
			await withSchema(async (client) => {
				await client.query(schemaSql);
				await client.query(schemaSql);
				const { userId, workspaceId, newCard } = await fixture(client);

				const conn = await client.query<{ id: number }>(
					`INSERT INTO github_repo_connections (workspace_id, repo_id, repo_full_name, connected_by)
					 VALUES ($1, 42, 'acme/app', $2) RETURNING id`,
					[workspaceId, userId],
				);
				const connectionId = conn.rows[0].id;
				await expect(
					client.query(
						`INSERT INTO github_repo_connections (workspace_id, repo_id, repo_full_name, connected_by)
						 VALUES ($1, 43, 'acme/other', $2)`,
						[workspaceId, userId],
					),
				).rejects.toThrow();

				const cardA = await newCard();
				const cardB = await newCard();
				await client.query(
					`INSERT INTO github_issue_cards (connection_id, issue_number, card_id) VALUES ($1, 7, $2)`,
					[connectionId, cardA],
				);
				await expect(
					client.query(
						`INSERT INTO github_issue_cards (connection_id, issue_number, card_id) VALUES ($1, 7, $2)`,
						[connectionId, cardB],
					),
				).rejects.toThrow();

				await client.query(
					`INSERT INTO github_issue_cards (connection_id, issue_number, card_id) VALUES ($1, 8, $2)`,
					[connectionId, cardB],
				);
				await client.query(`DELETE FROM cards WHERE id = $1`, [cardA]);
				const afterCardDelete = await client.query(
					`SELECT issue_number FROM github_issue_cards WHERE connection_id = $1`,
					[connectionId],
				);
				expect(afterCardDelete.rows).toEqual([{ issue_number: 8 }]);

				await client.query(
					`DELETE FROM github_repo_connections WHERE id = $1`,
					[connectionId],
				);
				const afterDisconnect = await client.query(
					`SELECT count(*)::int AS n FROM github_issue_cards`,
				);
				expect(afterDisconnect.rows[0].n).toBe(0);

				await client.query(
					`INSERT INTO github_webhook_deliveries (delivery_id, event) VALUES ('d-1', 'issues')`,
				);
				await expect(
					client.query(
						`INSERT INTO github_webhook_deliveries (delivery_id, event) VALUES ('d-1', 'issues')`,
					),
				).rejects.toThrow();
			});
		});
	},
);
