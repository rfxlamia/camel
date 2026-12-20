// Requires PostgreSQL with the schema applied. Gated behind RUN_INTEGRATION=1.
// Run: RUN_INTEGRATION=1 npm run test --workspace=server -- src/modules/github/issue-opened.integration.test.ts
// #269: an `issues` `opened` webhook creates one card in the first Backlog column.
import "dotenv/config";
import { randomUUID } from "node:crypto";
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

import { db } from "../../db/kysely.js";
import { pool } from "../../db/pool.js";
import { logger } from "../../lib/logger.js";
import { publishEvent } from "../../realtime.js";
import {
	cleanupIssueFixture,
	connectRepo,
	deliver,
	type IssueFixture,
	issueBody,
	setupIssueFixture,
	workspaceCards,
} from "./issue-test-fixture.js";

const WORKSPACE_ID = 7269; // Isolated from every other integration test.
const USER_ID = 72691;
let fx: IssueFixture;
const cards = () => workspaceCards(WORKSPACE_ID);

describe.skipIf(!process.env.RUN_INTEGRATION)(
	"GitHub issues opened webhook (#269)",
	() => {
		beforeEach(async () => {
			vi.mocked(publishEvent).mockClear();
			fx = await setupIssueFixture(WORKSPACE_ID, USER_ID);
		});
		afterEach(() => cleanupIssueFixture(WORKSPACE_ID));
		afterAll(async () => {
			await cleanupIssueFixture(WORKSPACE_ID);
			await pool.end();
		});

		it("creates one card in the first Backlog column with the issue link, activity and a realtime event", async () => {
			await connectRepo(fx);
			const res = await deliver(issueBody(fx, 7));

			expect(res.status).toBe(200);
			const rows = await cards();
			expect(rows).toHaveLength(1);
			expect(rows[0]).toMatchObject({
				column_id: fx.todoColumnId,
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
					to_column_id: fx.todoColumnId,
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

		it("lands in the first backlog-role column even when it is not first by position (#284)", async () => {
			await pool.query("UPDATE columns SET status_role = $1 WHERE id = $2", [
				"todo",
				fx.todoColumnId,
			]);
			await pool.query("UPDATE columns SET status_role = $1 WHERE id = $2", [
				"backlog",
				fx.doingColumnId,
			]);
			await connectRepo(fx);
			const res = await deliver(issueBody(fx, 8));

			expect(res.status).toBe(200);
			const rows = await cards();
			expect(rows).toHaveLength(1);
			expect(rows[0]).toMatchObject({ column_id: fx.doingColumnId });
		});

		it("never creates a second card for the same issue", async () => {
			await connectRepo(fx);
			const deliveryId = randomUUID();
			await deliver(issueBody(fx, 7), deliveryId);
			const duplicate = await deliver(issueBody(fx, 7), deliveryId);
			const again = await deliver(issueBody(fx, 7));

			expect(duplicate.body).toEqual({ duplicate: true });
			expect(again.status).toBe(200);
			expect(await cards()).toHaveLength(1);
			expect(publishEvent).toHaveBeenCalledTimes(1);
		});

		it.each([
			"missing",
			"full",
		])("acknowledges and logs a %s Backlog without fallback", async (reason) => {
			await connectRepo(fx);
			if (reason === "full") await deliver(issueBody(fx, 7));
			else
				await pool.query(
					"UPDATE columns SET status_role='todo' WHERE workspace_id=$1",
					[WORKSPACE_ID],
				);
			const before = await cards();
			const warn = vi.spyOn(logger, "warn");
			try {
				vi.mocked(publishEvent).mockClear();
				const res = await deliver(issueBody(fx, 8));
				expect(res.status).toBe(200);
				expect(await cards()).toEqual(before);
				expect(publishEvent).not.toHaveBeenCalled();
				expect(warn).toHaveBeenCalledWith(
					expect.objectContaining({
						workspaceId: WORKSPACE_ID,
						issue: 8,
						reason,
					}),
					expect.any(String),
				);
				const links = await pool.query(
					"SELECT 1 FROM github_issue_cards i JOIN github_repo_connections c ON c.id=i.connection_id WHERE c.workspace_id=$1 AND i.issue_number=8",
					[WORKSPACE_ID],
				);
				expect(links.rows).toHaveLength(0);
			} finally {
				warn.mockRestore();
			}
		});
		it("does nothing for a repo that is not connected", async () => {
			const res = await deliver(issueBody(fx, 7));

			expect(res.status).toBe(200);
			expect(await cards()).toHaveLength(0);
			expect(publishEvent).not.toHaveBeenCalled();
		});

		it("does nothing when the workspace has only done columns", async () => {
			await pool.query(
				"DELETE FROM columns WHERE workspace_id = $1 AND id <> $2",
				[WORKSPACE_ID, fx.doneColumnId],
			);
			await connectRepo(fx);
			const res = await deliver(issueBody(fx, 7));

			expect(res.status).toBe(200);
			expect(await cards()).toHaveLength(0);
		});

		it("ignores issue actions other than opened", async () => {
			await connectRepo(fx);
			const res = await deliver(issueBody(fx, 7, "edited"));

			expect(res.status).toBe(200);
			expect(await cards()).toHaveLength(0);
		});
	},
);
