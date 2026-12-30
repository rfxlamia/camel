// server/src/modules/tracker/tracker-epics.integration.test.ts
// Requires PostgreSQL. Gated: RUN_INTEGRATION=1
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-epics.integration.test.ts
// Epics: create, list, edit, database rules and project deletion (#475).
import "dotenv/config";
import cookieParser from "cookie-parser";
import express from "express";
import type { PoolClient } from "pg";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const { currentUser, mockPublishEvent } = vi.hoisted(() => ({
	currentUser: { id: 0, username: "", displayName: "" },
	mockPublishEvent: vi.fn(),
}));

vi.mock("../../db/redis.js", () => ({
	getRedisClient: vi.fn(),
	connectRedis: vi.fn(),
}));

vi.mock("../../realtime.js", () => ({
	publishEvent: mockPublishEvent,
	clearPresence: vi.fn().mockResolvedValue(undefined),
	heartbeat: vi.fn(),
	onlineUsers: vi.fn().mockResolvedValue([]),
	sseHandler: vi.fn(),
	createRealtimeHub: vi.fn(),
	initRealtime: vi.fn(),
	workspaceEventChannel: vi.fn(),
	workspacePresenceKey: vi.fn(),
	workspacePresencePattern: vi.fn(),
}));

vi.mock("../../auth.js", async (importOriginal) => {
	const actual = await importOriginal<typeof import("../../auth.js")>();
	return {
		...actual,
		requireAuth: (req: any, _res: any, next: any) => {
			req.user = { ...currentUser };
			next();
		},
	};
});

import {
	type CollabFixture,
	dropCollabWorkspaces,
	insertCard,
	setupCollabFixture,
} from "../../db/collab-fixture.test-support.js";
import { pool } from "../../db/pool.js";
import { createErrorHandler } from "../../middleware/error-handler.js";
import { api } from "../../routes.js";

const BASE = 2480; // Unused by the other collab-fixture suites.
const app = express();
app.use(express.json());
app.use(cookieParser());
app.use("/api", api);
app.use(createErrorHandler());

const q = async (text: string, params: unknown[] = []) =>
	(await pool.query(text, params)).rows;

let fx: CollabFixture;
let project: number;

const at = (rest: string, ws = fx.workspaceId) =>
	`/api/workspaces/${ws}${rest}`;

async function insertProject(name: string, ws = fx.workspaceId) {
	const [row] = await q(
		`INSERT INTO tracker_projects (workspace_id, name, position)
		 VALUES ($1, $2, 1000) RETURNING id`,
		[ws, name],
	);
	return row.id as number;
}

const createEpic = (body: object, projectId: number | string = project) =>
	request(app)
		.post(at(`/tracker/projects/${projectId}/epics`))
		.send(body);

/** A Task in the project; a board card unless `placed` is false. */
async function task(
	title: string,
	{ placed = true, projectId = project as number | null } = {},
) {
	const id = await insertCard(
		fx.workspaceId,
		placed ? fx.columnId : null,
		title,
	);
	await q("UPDATE cards SET project_id = $2 WHERE id = $1", [id, projectId]);
	return id;
}

async function resetFixture() {
	fx = await setupCollabFixture(BASE);
	await q("DELETE FROM tracker_projects WHERE workspace_id = ANY($1)", [
		[fx.workspaceId, fx.foreignWorkspaceId],
	]);
	Object.assign(currentUser, fx.member);
	project = await insertProject("Launch");
	mockPublishEvent.mockReset().mockResolvedValue(undefined);
}

const epicEvents = () =>
	q(
		`SELECT event_type, card_id, actor_id, payload FROM card_events
		 WHERE workspace_id = $1 AND event_type LIKE 'tracker_epic%'
		 ORDER BY id`,
		[fx.workspaceId],
	);
const patchEpic = (id: number | string, body: object, ws = fx.workspaceId) =>
	request(app)
		.patch(at(`/tracker/epics/${id}`, ws))
		.send(body);
const listEpics = async (projectId = project) => {
	const res = await request(app).get(
		at(`/tracker/projects/${projectId}/epics`),
	);
	expect(res.status).toBe(200);
	return res.body.epics as { id: number; key: string; title: string }[];
};
const keyNumber = (key: string) => Number(key.split("-").at(-1));
async function epic(title = "Checkout", projectId = project) {
	const res = await createEpic({ title }, projectId);
	expect(res.status).toBe(201);
	return res.body.id as number;
}
const linkTask = (taskId: number, epicId: number | null) =>
	q("UPDATE cards SET epic_id = $2 WHERE id = $1", [taskId, epicId]);
const refused = (constraint: string) =>
	expect.objectContaining({ code: "23514", constraint });

describe.runIf(process.env.RUN_INTEGRATION)("epics", () => {
	beforeEach(resetFixture);

	afterAll(async () => {
		await dropCollabWorkspaces(BASE);
		await pool.end();
	});

	describe("creating and listing", () => {
		it.each([
			true,
			false,
		])("creates an Epic with the sprint setting %s", async (sprints) => {
			await q(
				"UPDATE tracker_projects SET sprints_enabled = $2 WHERE id = $1",
				[project, sprints],
			);
			const res = await createEpic({
				title: "  Checkout ",
				description: "Pay faster",
			});
			expect(res.status).toBe(201);
			expect(res.body).toEqual({
				id: expect.any(Number),
				key: expect.stringMatching(/^[A-Z]+-\d+$/),
				projectId: project,
				title: "Checkout",
				description: "Pay faster",
				state: "planned",
				startDate: null,
				targetDate: null,
				completedOn: null,
				completionReason: null,
				position: 1024,
				version: 1,
				createdAt: expect.any(String),
				updatedAt: expect.any(String),
			});
			expect(await listEpics()).toEqual([res.body]);
			const [row] = await q("SELECT * FROM cards WHERE id = $1", [res.body.id]);
			expect(row).toMatchObject({
				item_type: "epic",
				column_id: null,
				phase_id: null,
				epic_id: null,
				project_id: project,
			});
		});

		it("numbers Tasks and Epics from one sequence across projects", async () => {
			const other = await insertProject("Second");
			const makeTask = async () => {
				const res = await request(app)
					.post(at("/work-items"))
					.send({ title: "Task", projectId: project });
				expect(res.status).toBe(201);
				return keyNumber(res.body.key);
			};
			const makeEpic = async (projectId: number) =>
				keyNumber((await createEpic({ title: "Epic" }, projectId)).body.key);

			const first = await makeTask();
			expect(await makeEpic(project)).toBe(first + 1);
			expect(await makeTask()).toBe(first + 2);
			expect(await makeEpic(other)).toBe(first + 3);
			expect(await makeTask()).toBe(first + 4);
			expect(await listEpics()).toHaveLength(1);
			expect(await listEpics(other)).toHaveLength(1);
		});

		it("records and publishes one event", async () => {
			const res = await createEpic({ title: "Checkout" });
			expect(await epicEvents()).toEqual([
				{
					event_type: "tracker_epic_created",
					card_id: res.body.id,
					actor_id: fx.member.id,
					payload: { title: "Checkout", key: res.body.key, projectId: project },
				},
			]);
			expect(mockPublishEvent).toHaveBeenCalledTimes(1);
			expect(mockPublishEvent).toHaveBeenCalledWith(
				fx.workspaceId,
				expect.objectContaining({ type: "tracker.project.updated" }),
			);
		});

		it.each([
			[{}, "title must be a string"],
			[{ title: "   " }, "title is required"],
			[{ title: "x".repeat(256) }, "title must be 255 characters or less"],
			[
				{ title: "A", description: "x".repeat(10001) },
				"description must be 10000 characters or less",
			],
			[{ title: "A", description: null }, "description must be a string"],
			[{ title: "A", phaseId: 1 }, expect.stringContaining("phaseId")],
			[{ title: "A", columnId: 1 }, expect.stringContaining("columnId")],
		])("answers 400 for %j", async (body, error) => {
			const res = await createEpic(body);
			expect(res.status).toBe(400);
			expect(res.body).toEqual({ error });
			expect(await listEpics()).toEqual([]);
			expect(await epicEvents()).toEqual([]);
		});

		it("answers 400 or 404 for an unusable project", async () => {
			const foreign = await insertProject("Foreign", fx.foreignWorkspaceId);
			const gone = await insertProject("Gone");
			await q("UPDATE tracker_projects SET deleted_at = now() WHERE id = $1", [
				gone,
			]);
			for (const [id, status] of [
				["x", 400],
				["99999999999", 400],
				[2147483647, 404],
				[foreign, 404],
				[gone, 404],
			] as const) {
				expect((await createEpic({ title: "A" }, id)).status).toBe(status);
				const list = await request(app).get(
					at(`/tracker/projects/${id}/epics`),
				);
				expect(list.status).toBe(status);
			}
			expect(await epicEvents()).toEqual([]);
		});

		it("keeps non-members out of every route", async () => {
			const id = await epic();
			Object.assign(currentUser, fx.outsider);
			const list = await request(app).get(
				at(`/tracker/projects/${project}/epics`),
			);
			expect(list.status).toBe(404);
			expect((await createEpic({ title: "Mine" })).status).toBe(404);
			expect((await patchEpic(id, { version: 1, title: "Mine" })).status).toBe(
				404,
			);
			// Their own workspace does not open it either.
			expect(
				(
					await patchEpic(
						id,
						{ version: 1, title: "Mine" },
						fx.foreignWorkspaceId,
					)
				).status,
			).toBe(404);
			const [row] = await q("SELECT title, version FROM cards WHERE id = $1", [
				id,
			]);
			expect(row).toEqual({ title: "Checkout", version: 1 });
		});
	});

	describe("editing", () => {
		it("changes title and description with one event each", async () => {
			const id = await epic();
			const first = await patchEpic(id, { version: 1, title: " Payments " });
			expect(first.status).toBe(200);
			expect(first.body).toMatchObject({ title: "Payments", version: 2 });
			const second = await patchEpic(id, { version: 2, description: "Why" });
			expect(second.body).toMatchObject({
				title: "Payments",
				description: "Why",
				version: 3,
			});
			expect(
				(await epicEvents())
					.slice(1)
					.map((e) => [e.event_type, e.payload.changed]),
			).toEqual([
				["tracker_epic_updated", ["title"]],
				["tracker_epic_updated", ["description"]],
			]);
			expect(mockPublishEvent).toHaveBeenCalledTimes(3);
		});

		it("refuses a stale version and ignores a write that changes nothing", async () => {
			const id = await epic();
			await patchEpic(id, { version: 1, title: "Payments" });
			for (const body of [
				{ version: 1, title: "Late" },
				{ version: 1, title: "Payments" },
			]) {
				const stale = await patchEpic(id, body);
				expect(stale.status).toBe(409);
				expect(stale.body.code).toBe("version_conflict");
			}
			const same = await patchEpic(id, { version: 2, title: "Payments" });
			expect(same.status).toBe(200);
			expect(same.body.version).toBe(2);
			expect(await epicEvents()).toHaveLength(2);
			expect(mockPublishEvent).toHaveBeenCalledTimes(2);
		});

		it("answers 400 without a version or with an unknown field", async () => {
			const id = await epic();
			expect((await patchEpic(id, { title: "A" })).status).toBe(400);
			expect((await patchEpic("x", { version: 1 })).status).toBe(400);
			for (const extra of [
				{ projectId: 1 },
				{ epicId: 1 },
				{ itemType: "task" },
				{ columnId: fx.columnId },
			]) {
				const res = await patchEpic(id, { version: 1, ...extra });
				expect(res.status).toBe(400);
			}
			expect(await epicEvents()).toHaveLength(1);
		});

		it("answers 404 for a Task and a deleted Epic", async () => {
			const taskId = await task("Task");
			expect((await patchEpic(taskId, { version: 1 })).status).toBe(404);
			const id = await epic();
			await q("UPDATE cards SET deleted_at = now() WHERE id = $1", [id]);
			expect((await patchEpic(id, { version: 1, title: "A" })).status).toBe(
				404,
			);
			expect(await listEpics()).toEqual([]);
		});
	});

	describe("database rules", () => {
		it("refuses an Epic with a column, a phase, an Epic or no project", async () => {
			const id = await epic();
			const other = await epic("Other");
			const [phase] = await q(
				`INSERT INTO tracker_phases (project_id, name, position)
				 VALUES ($1, 'Build', 1000) RETURNING id`,
				[project],
			);
			for (const [column, value] of [
				["column_id", fx.columnId],
				["phase_id", phase.id],
				["epic_id", other],
			]) {
				await expect(
					q(`UPDATE cards SET ${column} = $2 WHERE id = $1`, [id, value]),
				).rejects.toEqual(refused("cards_epic_shape"));
			}
			await expect(
				q(
					`INSERT INTO cards (title, position, workspace_id, status_id, item_type)
					 VALUES ('Loose', 0, $1, $2, 'epic')`,
					[fx.workspaceId, fx.statusId],
				),
			).rejects.toEqual(refused("cards_epic_shape"));
		});

		it("refuses a link to anything but a live Epic of the Task's project", async () => {
			const taskId = await task("Task");
			const second = await insertProject("Second");
			const foreignProject = await insertProject("F", fx.foreignWorkspaceId);
			const foreignTask = await insertCard(
				fx.foreignWorkspaceId,
				fx.foreignColumnId,
			);
			const [foreignEpic] = await q(
				`INSERT INTO cards (title, position, workspace_id, status_id, item_type, project_id)
				 SELECT 'F', 0, workspace_id, status_id, 'epic', $2 FROM cards WHERE id = $1
				 RETURNING id`,
				[foreignTask, foreignProject],
			);
			const gone = await epic("Gone");
			await q("UPDATE cards SET deleted_at = now() WHERE id = $1", [gone]);
			for (const target of [
				await task("Not an Epic"),
				taskId,
				await epic("Elsewhere", second),
				foreignEpic.id,
				gone,
			]) {
				await expect(linkTask(taskId, target)).rejects.toEqual(
					refused("cards_epic_link"),
				);
			}
			const loose = await task("Loose", { projectId: null });
			await expect(linkTask(loose, await epic())).rejects.toMatchObject({
				code: "23514",
			});
		});

		it("keeps a linked Task and its Epic in the project", async () => {
			const taskId = await task("Task");
			const id = await epic();
			const second = await insertProject("Second");
			await linkTask(taskId, id);
			const move = "UPDATE cards SET project_id = $2 WHERE id = $1";
			await expect(q(move, [taskId, second])).rejects.toEqual(
				refused("cards_epic_link"),
			);
			await expect(q(move, [taskId, null])).rejects.toEqual(
				refused("cards_epic_link"),
			);
			await expect(q(move, [id, second])).rejects.toEqual(
				refused("cards_epic_project_fixed"),
			);
			for (const card of [taskId, id]) {
				await expect(
					q(
						`UPDATE cards SET item_type =
						 CASE item_type WHEN 'epic' THEN 'task' ELSE 'epic' END WHERE id = $1`,
						[card],
					),
				).rejects.toEqual(refused("cards_item_type_fixed"));
			}
			// A write that repeats the stored link does not check the Epic again.
			await q("UPDATE cards SET deleted_at = now() WHERE id = $1", [id]);
			await q(
				"UPDATE cards SET title = 'New', epic_id = epic_id, project_id = project_id WHERE id = $1",
				[taskId],
			);
		});

		it("makes a new link wait for a transaction that deletes the Epic", async () => {
			const taskId = await task("Task");
			const id = await epic();
			const holder = await pool.connect();
			const [{ pid }] = (await holder.query("SELECT pg_backend_pid() AS pid"))
				.rows;
			try {
				await holder.query("BEGIN");
				await holder.query(
					"UPDATE cards SET deleted_at = now() WHERE id = $1",
					[id],
				);
				const link = linkTask(taskId, id).then(
					() => "linked",
					(error) => error,
				);
				await vi.waitFor(async () => {
					const [row] = await q(
						`SELECT count(*)::int AS n FROM pg_stat_activity
						 WHERE $1 = ANY(pg_blocking_pids(pid))`,
						[pid],
					);
					expect(row.n).toBe(1);
				});
				await holder.query("COMMIT");
				expect(await link).toEqual(refused("cards_epic_link"));
			} finally {
				await holder.query("ROLLBACK").catch(() => undefined);
				holder.release();
			}
		});

		it("lets the workspace delete Epics and their Tasks with it", async () => {
			await linkTask(await task("Task"), await epic());
			await q("DELETE FROM card_events WHERE workspace_id = $1", [
				fx.workspaceId,
			]);
			await q("DELETE FROM workspaces WHERE id = $1", [fx.workspaceId]);
			expect(
				await q("SELECT id FROM cards WHERE workspace_id = $1", [
					fx.workspaceId,
				]),
			).toEqual([]);
		});
	});

	describe("deleting the project", () => {
		it("keeps live Tasks, frees deleted ones and removes the Epics", async () => {
			const first = await createEpic({ title: "Checkout" });
			const second = await createEpic({ title: "Empty" });
			const earlier = await epic("Earlier");
			await q("UPDATE cards SET deleted_at = '2026-01-01' WHERE id = $1", [
				earlier,
			]);
			const board = await task("Board");
			const loose = await task("Loose", { placed: false });
			const dead = await task("Dead");
			const deadLoose = await task("Dead loose", { placed: false });
			for (const id of [board, loose, dead, deadLoose]) {
				await linkTask(id, first.body.id);
			}
			await q("UPDATE cards SET deleted_at = now() WHERE id = ANY($1)", [
				[dead, deadLoose],
			]);

			const res = await request(app)
				.delete(at(`/tracker/projects/${project}`))
				.send({});
			expect(res.status).toBe(204);

			const rows = await q(
				`SELECT id, project_id, epic_id, deleted_at IS NOT NULL AS deleted, key_number
				 FROM cards WHERE workspace_id = $1`,
				[fx.workspaceId],
			);
			const byId = new Map(rows.map((row) => [row.id, row]));
			for (const id of [board, loose]) {
				expect(byId.get(id)).toMatchObject({
					project_id: null,
					epic_id: null,
					deleted: false,
				});
			}
			for (const id of [dead, deadLoose]) {
				// As they were, for when the project comes back (#564).
				expect(byId.get(id)).toMatchObject({
					project_id: project,
					epic_id: first.body.id,
					deleted: true,
				});
			}
			for (const { body } of [first, second]) {
				expect(byId.get(body.id)).toMatchObject({
					project_id: project,
					deleted: true,
					key_number: keyNumber(body.key),
				});
			}
			const deletions = (await epicEvents()).filter(
				(e) => e.event_type === "tracker_epic_deleted",
			);
			expect(deletions.map((e) => e.card_id).sort()).toEqual(
				[first.body.id, second.body.id].sort(),
			);
			expect(deletions[0].payload).toEqual({
				title: expect.any(String),
				key: expect.any(String),
				projectId: project,
			});
			const [event] = await q(
				`SELECT payload FROM card_events
				 WHERE workspace_id = $1 AND event_type = 'tracker_project_deleted'`,
				[fx.workspaceId],
			);
			expect(event.payload.released).toEqual([
				{ itemId: loose, projectId: project, phaseId: null },
			]);
			expect(
				(await patchEpic(first.body.id, { version: 2, title: "A" })).status,
			).toBe(404);
		});
	});
});
