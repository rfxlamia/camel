// Requires PostgreSQL with the schema applied. Gated behind RUN_INTEGRATION=1.
// Run: RUN_INTEGRATION=1 npm run test --workspace=server -- src/modules/github/issue-opened.integration.test.ts
// #269: an `issues` `opened` webhook creates one card in the first open column.
import "dotenv/config";
import { randomInt, randomUUID } from "node:crypto";
import request from "supertest";
import {
	afterAll,
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";

vi.mock("../../db/redis.js", () => ({
	getRedisClient: vi.fn(),
	connectRedis: vi.fn(),
}));
vi.mock("../../realtime.js", () => ({
	publishEvent: vi.fn().mockResolvedValue(undefined),
	clearPresence: vi.fn(),
	heartbeat: vi.fn(),
	onlineUsers: vi.fn().mockResolvedValue([]),
	sseHandler: vi.fn(),
	createRealtimeHub: vi.fn(),
	initRealtime: vi.fn(),
	workspaceEventChannel: vi.fn(),
	workspacePresenceKey: vi.fn(),
	workspacePresencePattern: vi.fn(),
}));

import { seedTrackerVocabulary } from "../../core/tracker-vocabulary-seed.js";
import { db } from "../../db/kysely.js";
import { pool } from "../../db/pool.js";
import { publishEvent } from "../../realtime.js";
import { handleIssuesEvent } from "./index.js";
import {
	buildWebhookTestApp,
	signedHeaders,
	TEST_SECRET,
} from "./webhook-test-support.js";

const WORKSPACE_ID = 7269; // Isolated from every other integration test.
const USER_ID = 72691;
const app = buildWebhookTestApp({
	db,
	secret: TEST_SECRET,
	handlers: { issues: handleIssuesEvent },
});

let repoId: number;
let doneColumnId: number;
let todoColumnId: number;

async function cleanup() {
	for (const sql of [
		"DELETE FROM github_repo_connections WHERE workspace_id = $1",
		"DELETE FROM card_events WHERE workspace_id = $1",
		"DELETE FROM cards WHERE workspace_id = $1",
		"DELETE FROM columns WHERE workspace_id = $1",
		"DELETE FROM tracker_vocabularies WHERE workspace_id = $1",
		"DELETE FROM workspace_members WHERE workspace_id = $1",
		"DELETE FROM workspaces WHERE id = $1",
	]) {
		await pool.query(sql, [WORKSPACE_ID]);
	}
}

async function addColumn(title: string, position: number, isDone: boolean) {
	const res = await pool.query<{ id: number }>(
		"INSERT INTO columns (workspace_id, title, position, is_done, wip_limit) VALUES ($1, $2, $3, $4, $5) RETURNING id",
		[WORKSPACE_ID, title, position, isDone, isDone ? null : 1],
	);
	return res.rows[0]!.id;
}

async function connectRepo() {
	await pool.query(
		"INSERT INTO github_repo_connections (workspace_id, repo_id, repo_full_name, connected_by) VALUES ($1, $2, 'acme/app', $3)",
		[WORKSPACE_ID, repoId, USER_ID],
	);
}

function issueBody(number: number, action = "opened", title = "Fix login") {
	return JSON.stringify({
		action,
		issue: {
			number,
			title,
			body: "Steps to reproduce",
			html_url: `https://github.com/acme/app/issues/${number}`,
		},
		repository: { id: repoId },
	});
}

function deliver(body: string, deliveryId: string = randomUUID()) {
	return request(app)
		.post("/api/github/webhook")
		.set(signedHeaders(body, "issues", deliveryId))
		.send(body);
}

async function cards() {
	return db
		.selectFrom("cards")
		.select(["id", "column_id", "title", "description", "key_number"])
		.where("workspace_id", "=", WORKSPACE_ID)
		.orderBy("id")
		.execute();
}

describe.skipIf(!process.env.RUN_INTEGRATION)(
	"GitHub issues opened webhook (#269)",
	() => {
		beforeEach(async () => {
			await cleanup();
			vi.mocked(publishEvent).mockClear();
			repoId = randomInt(100_000_000_000, 999_999_999_999);
			await pool.query(
				"INSERT INTO users (id, username, display_name, password_hash) VALUES ($1, 'gh_sync_owner', 'Sync Owner', 'test') ON CONFLICT (id) DO UPDATE SET username = EXCLUDED.username, display_name = EXCLUDED.display_name",
				[USER_ID],
			);
			await pool.query(
				"INSERT INTO workspaces (id, name, owner_user_id, is_personal) VALUES ($1, 'Acme Sync', $2, false)",
				[WORKSPACE_ID, USER_ID],
			);
			await pool.query(
				"INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'owner')",
				[WORKSPACE_ID, USER_ID],
			);
			await seedTrackerVocabulary(db, WORKSPACE_ID);
			doneColumnId = await addColumn("Done", 512, true);
			todoColumnId = await addColumn("To do", 1024, false);
			await addColumn("Doing", 2048, false);
		});
		afterEach(cleanup);
		afterAll(async () => {
			await cleanup();
			await pool.end();
		});

		it("creates one card in the first open column with the issue link, activity and a realtime event", async () => {
			await connectRepo();
			const res = await deliver(issueBody(7));

			expect(res.status).toBe(200);
			const rows = await cards();
			expect(rows).toHaveLength(1);
			expect(rows[0]).toMatchObject({
				column_id: todoColumnId,
				title: "Fix login",
				description:
					"Steps to reproduce\n\nGitHub issue: https://github.com/acme/app/issues/7",
			});
			const links = await db
				.selectFrom("github_issue_cards")
				.selectAll()
				.where("card_id", "=", rows[0]!.id)
				.execute();
			expect(links).toHaveLength(1);
			expect(links[0]!.issue_number).toBe(7);
			const events = await db
				.selectFrom("card_events")
				.select(["actor_id", "event_type", "to_column_id", "payload"])
				.where("card_id", "=", rows[0]!.id)
				.execute();
			expect(events).toEqual([
				{
					actor_id: USER_ID,
					event_type: "create",
					to_column_id: todoColumnId,
					payload: { cardTitle: "Fix login", source: "github", issueNumber: 7 },
				},
			]);
			expect(publishEvent).toHaveBeenCalledTimes(1);
			expect(publishEvent).toHaveBeenCalledWith(WORKSPACE_ID, {
				type: "card.created",
				actor: expect.objectContaining({ id: USER_ID }),
				cardId: rows[0]!.id,
				payload: { key: expect.stringMatching(/-\d+$/) },
			});
		});

		it("never creates a second card for the same issue", async () => {
			await connectRepo();
			const deliveryId = randomUUID();
			await deliver(issueBody(7), deliveryId);
			const duplicate = await deliver(issueBody(7), deliveryId);
			const again = await deliver(issueBody(7));

			expect(duplicate.body).toEqual({ duplicate: true });
			expect(again.status).toBe(200);
			expect(await cards()).toHaveLength(1);
			expect(publishEvent).toHaveBeenCalledTimes(1);
		});

		it("still creates cards when the open column is at its WIP limit", async () => {
			await connectRepo();
			await deliver(issueBody(7));
			await deliver(issueBody(8));

			const rows = await cards();
			expect(rows.map((row) => row.column_id)).toEqual([
				todoColumnId,
				todoColumnId,
			]);
		});

		it("does nothing for a repo that is not connected", async () => {
			const res = await deliver(issueBody(7));

			expect(res.status).toBe(200);
			expect(await cards()).toHaveLength(0);
			expect(publishEvent).not.toHaveBeenCalled();
		});

		it("does nothing when the workspace has only done columns", async () => {
			await pool.query(
				"DELETE FROM columns WHERE workspace_id = $1 AND id <> $2",
				[WORKSPACE_ID, doneColumnId],
			);
			await connectRepo();
			const res = await deliver(issueBody(7));

			expect(res.status).toBe(200);
			expect(await cards()).toHaveLength(0);
		});

		it("ignores issue actions other than opened", async () => {
			await connectRepo();
			const res = await deliver(issueBody(7, "edited"));

			expect(res.status).toBe(200);
			expect(await cards()).toHaveLength(0);
		});
	},
);
