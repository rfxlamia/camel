// Requires PostgreSQL with the schema applied. Gated behind RUN_INTEGRATION=1.
// Run: RUN_INTEGRATION=1 npm run test --workspace=server -- src/modules/github/issue-state.integration.test.ts
// #269: `closed` moves an issue's card to the first done column, `reopened` back.
import "dotenv/config";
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

vi.mock("../../auth.js", async (importOriginal) => ({
	...(await importOriginal<typeof import("../../auth.js")>()),
	requireAuth: (req: any, _res: any, next: any) => {
		req.user = { id: 72701, username: "owner", displayName: "Owner" };
		next();
	},
}));

import express from "express";
import request from "supertest";
import { db } from "../../db/kysely.js";
import { pool } from "../../db/pool.js";
import { raceAt } from "../../lib/lock-race.test-support.js";
import { logger } from "../../lib/logger.js";
import { publishEvent } from "../../realtime.js";
import { api } from "../../routes.js";
import { connectionsForRepo } from "./issue-connections.js";
import { createIssueCard } from "./issue-opened.js";
import { parseIssuesPayload } from "./issue-payload.js";
import {
	cleanupIssueFixture,
	connectRepo,
	deliver,
	type IssueFixture,
	issueBody,
	setupIssueFixture,
	workspaceCards,
} from "./issue-test-fixture.js";

const WORKSPACE_ID = 7270; // Isolated from every other integration test.
const USER_ID = 72701;
let fx: IssueFixture;
const cards = () => workspaceCards(WORKSPACE_ID);

async function moveEvents() {
	return db
		.selectFrom("card_events")
		.select(["event_type", "from_column_id", "to_column_id", "actor_id"])
		.where("workspace_id", "=", WORKSPACE_ID)
		.where("event_type", "in", ["move", "update"])
		.orderBy("id")
		.execute();
}

async function openIssue(number: number) {
	expect((await deliver(issueBody(fx, number))).status).toBe(200);
}

describe.skipIf(!process.env.RUN_INTEGRATION)(
	"GitHub issues closed / reopened webhook (#269)",
	() => {
		beforeEach(async () => {
			fx = await setupIssueFixture(WORKSPACE_ID, USER_ID);
			await connectRepo(fx);
			await openIssue(7);
			vi.mocked(publishEvent).mockClear();
		});
		afterEach(() => cleanupIssueFixture(WORKSPACE_ID));
		afterAll(async () => {
			await cleanupIssueFixture(WORKSPACE_ID);
			await pool.end();
		});

		it("moves the card to the first done column when the issue closes", async () => {
			const res = await deliver(issueBody(fx, 7, "closed"));

			expect(res.status).toBe(200);
			const [card] = await cards();
			expect(card!.column_id).toBe(fx.doneColumnId);
			expect(card!.done_at).not.toBeNull();
			expect(await moveEvents()).toEqual([
				{
					event_type: "move",
					from_column_id: fx.todoColumnId,
					to_column_id: fx.doneColumnId,
					actor_id: USER_ID,
				},
			]);
			expect(publishEvent).toHaveBeenCalledTimes(1);
			expect(publishEvent).toHaveBeenCalledWith(WORKSPACE_ID, {
				type: "card.moved",
				actor: expect.objectContaining({ id: USER_ID }),
				cardId: card!.id,
				payload: { key: expect.stringMatching(/-\d+$/) },
			});
		});

		it("does not deadlock with deleting the card's project (#532)", async () => {
			const { rows } = await pool.query(
				`INSERT INTO tracker_projects (workspace_id, name, position)
				 VALUES ($1, 'Release', 1000) RETURNING id`,
				[WORKSPACE_ID],
			);
			await pool.query(
				"UPDATE cards SET project_id = $2 WHERE workspace_id = $1",
				[WORKSPACE_ID, rows[0].id],
			);
			const [closed, deleted] = await raceAt(
				"card_events",
				() => deliver(issueBody(fx, 7, "closed")),
				() =>
					request(express().use(express.json(), api))
						.delete(
							`/workspaces/${WORKSPACE_ID}/tracker/projects/${rows[0].id}`,
						)
						.send({}),
			);
			expect([closed.status, deleted.status]).toEqual([200, 204]);
			expect((await cards())[0]!.column_id).toBe(fx.doneColumnId);
		});

		it("logs both in the running sprint of the card (#409)", async () => {
			const { rows } = await pool.query(
				`WITH project AS (
					INSERT INTO tracker_projects (workspace_id, name, position)
					VALUES ($1, 'Release', 1000) RETURNING id
				)
				INSERT INTO tracker_sprints
					(project_id, number, name, start_date, end_date, started_at)
				SELECT id, 1, 'Sprint 1', '2026-01-01', '2099-01-01', now()
				FROM project RETURNING id, project_id`,
				[WORKSPACE_ID],
			);
			const [{ id, project_id }] = rows;
			await pool.query(
				"UPDATE cards SET project_id = $2 WHERE workspace_id = $1",
				[WORKSPACE_ID, project_id],
			);
			await pool.query(
				"UPDATE cards SET sprint_id = $2, sprint_position = 1 WHERE workspace_id = $1",
				[WORKSPACE_ID, id],
			);
			await deliver(issueBody(fx, 7, "closed"));
			await deliver(issueBody(fx, 7, "reopened"));
			const log = await pool.query(
				"SELECT kind, actor_id FROM tracker_sprint_events WHERE sprint_id = $1 ORDER BY id",
				[id],
			);
			expect(log.rows).toEqual([
				{ kind: "added", actor_id: null },
				{ kind: "completed", actor_id: USER_ID },
				{ kind: "reopened", actor_id: USER_ID },
			]);
			await pool.query("DELETE FROM cards WHERE workspace_id = $1", [
				WORKSPACE_ID,
			]);
			await pool.query("DELETE FROM tracker_projects WHERE id = $1", [
				project_id,
			]);
		});

		it("moves the card back to the first open column when the issue reopens", async () => {
			await deliver(issueBody(fx, 7, "closed"));
			const res = await deliver(issueBody(fx, 7, "reopened"));

			expect(res.status).toBe(200);
			const [card] = await cards();
			expect(card!.column_id).toBe(fx.todoColumnId);
			expect(card!.done_at).toBeNull();
			expect((await moveEvents()).at(-1)).toEqual({
				event_type: "move",
				from_column_id: fx.doneColumnId,
				to_column_id: fx.todoColumnId,
				actor_id: USER_ID,
			});
		});

		it("writes nothing for a second close of an already closed issue", async () => {
			await deliver(issueBody(fx, 7, "closed"));
			await deliver(issueBody(fx, 7, "closed"));

			expect(await moveEvents()).toHaveLength(1);
			expect(publishEvent).toHaveBeenCalledTimes(1);
		});

		it("leaves a card the user placed in an open column on reopen", async () => {
			const [card] = await cards();
			await pool.query("UPDATE cards SET column_id = $1 WHERE id = $2", [
				fx.doingColumnId,
				card!.id,
			]);

			await deliver(issueBody(fx, 7, "reopened"));

			expect((await cards())[0]!.column_id).toBe(fx.doingColumnId);
			expect(await moveEvents()).toHaveLength(0);
		});

		it("keeps the card where it is when the workspace has no done column", async () => {
			await pool.query("DELETE FROM columns WHERE id = $1", [fx.doneColumnId]);

			const res = await deliver(issueBody(fx, 7, "closed"));

			expect(res.status).toBe(200);
			expect((await cards())[0]!.column_id).toBe(fx.todoColumnId);
			expect(await moveEvents()).toHaveLength(0);
		});

		it("ignores a close for an issue opened before the repo was connected", async () => {
			const res = await deliver(
				issueBody(fx, 99, "closed", "2020-01-01T00:00:00Z"),
			);

			expect(res.status).toBe(200);
			expect(await cards()).toHaveLength(1);
			expect(await moveEvents()).toHaveLength(0);
		});

		it("leaves a card in place on reopen while its Epic is Done", async () => {
			await deliver(issueBody(fx, 7, "closed"));
			await pool.query(
				`WITH project AS (
					INSERT INTO tracker_projects (workspace_id, name, position)
					VALUES ($1::int, 'Launch', 1000) RETURNING id
				)
				INSERT INTO cards (title, position, workspace_id, item_type, project_id, status_id)
				SELECT 'Epic', 0, $1::int, 'epic', project.id, st.id
				FROM project, tracker_vocabularies st
				WHERE st.workspace_id = $1::int AND st.kind = 'status' AND st.slot = 'done'`,
				[WORKSPACE_ID],
			);
			await pool.query(
				`UPDATE cards t SET project_id = e.project_id, epic_id = e.id
				 FROM cards e WHERE e.item_type = 'epic' AND e.workspace_id = $1
				 AND t.workspace_id = $1 AND t.item_type = 'task'`,
				[WORKSPACE_ID],
			);
			const before = await pool.query(
				"SELECT * FROM cards WHERE workspace_id = $1 ORDER BY id",
				[WORKSPACE_ID],
			);
			const events = await moveEvents();
			vi.mocked(publishEvent).mockClear();

			const res = await deliver(issueBody(fx, 7, "reopened"));
			expect(res.status).toBe(200);
			const after = await pool.query(
				"SELECT * FROM cards WHERE workspace_id = $1 ORDER BY id",
				[WORKSPACE_ID],
			);
			expect(after.rows).toEqual(before.rows);
			expect(await moveEvents()).toEqual(events);
			expect(publishEvent).not.toHaveBeenCalled();
		});

		it("leaves a card in place on close while a Subtask is open", async () => {
			await pool.query(
				`INSERT INTO cards (title, position, workspace_id, item_type, parent_id, status_id, column_id)
				 SELECT 'Sub', 9, workspace_id, 'subtask', id, status_id, column_id
				 FROM cards WHERE workspace_id = $1 AND item_type = 'task'`,
				[WORKSPACE_ID],
			);
			const stored = () =>
				pool
					.query("SELECT * FROM cards WHERE workspace_id = $1 ORDER BY id", [
						WORKSPACE_ID,
					])
					.then((result) => result.rows);
			const before = await stored();
			vi.mocked(publishEvent).mockClear();
			const warn = vi.spyOn(logger, "warn");

			const res = await deliver(issueBody(fx, 7, "closed"));
			expect(res.status).toBe(200);
			expect(await stored()).toEqual(before);
			expect(await moveEvents()).toEqual([]);
			expect(publishEvent).not.toHaveBeenCalled();
			expect(warn).toHaveBeenCalledWith(
				{ workspaceId: WORKSPACE_ID, result: "open_subtasks" },
				"github issue move skipped",
			);
			warn.mockRestore();
		});

		it("creates the card in Done when the close arrives before its opened delivery", async () => {
			await pool.query("UPDATE columns SET wip_limit=2 WHERE id=$1", [
				fx.todoColumnId,
			]);
			const res = await deliver(issueBody(fx, 99, "closed"));
			await openIssue(99);

			expect(res.status).toBe(200);
			const all = await cards();
			expect(all).toHaveLength(2);
			expect(all[1]!.column_id).toBe(fx.doneColumnId);
		});

		it("leaves a deleted card deleted when its issue closes", async () => {
			await pool.query(
				"UPDATE cards SET deleted_at = now() WHERE workspace_id = $1",
				[WORKSPACE_ID],
			);

			const res = await deliver(issueBody(fx, 7, "closed"));

			expect(res.status).toBe(200);
			expect(await cards()).toHaveLength(1);
			expect(await moveEvents()).toHaveLength(0);
		});

		it("waits for an opened delivery still in flight before moving its card", async () => {
			await pool.query("UPDATE columns SET wip_limit=2 WHERE id=$1", [
				fx.todoColumnId,
			]);
			let entered!: () => void;
			let release!: () => void;
			const inside = new Promise<void>((r) => {
				entered = r;
			});
			const gate = new Promise<void>((r) => {
				release = r;
			});
			const opening = db.transaction().execute(async (trx) => {
				const [connection] = await connectionsForRepo(trx, fx.repoId);
				const issue = parseIssuesPayload(JSON.parse(issueBody(fx, 50)))!;
				await createIssueCard(trx, connection!, issue.issue, {
					deliveryId: "in-flight",
					event: "issues",
					afterCommit: () => {},
				});
				entered();
				await gate;
			});
			await inside;
			const closing = deliver(issueBody(fx, 50, "closed")).then((r) => r);
			await new Promise((r) => setTimeout(r, 300));
			release();
			await opening;

			expect((await closing).status).toBe(200);
			const all = await cards();
			expect(all).toHaveLength(2);
			expect(all[1]!.column_id).toBe(fx.doneColumnId);
		});

		it("reopens into the first open column even when it is at its WIP limit", async () => {
			await deliver(issueBody(fx, 7, "closed"));
			await openIssue(8);

			await deliver(issueBody(fx, 7, "reopened"));

			expect((await cards()).map((card) => card.column_id)).toEqual([
				fx.todoColumnId,
				fx.todoColumnId,
			]);
		});
	},
);
