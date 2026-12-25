// server/src/modules/tracker/tracker-epic-links.integration.test.ts
// Requires PostgreSQL. Gated: RUN_INTEGRATION=1
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-epic-links.integration.test.ts
// A Task's Epic through the create and PATCH routes (#475).
import "dotenv/config";
import cookieParser from "cookie-parser";
import express from "express";
import type { PoolClient } from "pg";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const { currentUser, mockPublishEvent, retryDelay } = vi.hoisted(() => ({
	currentUser: { id: 0, username: "", displayName: "" },
	mockPublishEvent: vi.fn(),
	retryDelay: vi.fn(),
}));

vi.mock("../../lib/busy-retry-delay.js", () => ({
	busyRetryDelay: retryDelay,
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
import { confirmMove } from "../../lib/project-move.test-support.js";
import { createErrorHandler } from "../../middleware/error-handler.js";
import { api } from "../../routes.js";

const BASE = 2500; // Unused by the other collab-fixture suites.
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
	retryDelay
		.mockReset()
		.mockImplementation(
			() => new Promise((resolve) => setTimeout(resolve, 50)),
		);
}

async function epic(title = "Checkout", projectId = project) {
	const res = await createEpic({ title }, projectId);
	expect(res.status).toBe(201);
	return res.body.id as number;
}
async function phase(name: string, projectId = project) {
	const [row] = await q(
		`INSERT INTO tracker_phases (project_id, name, position)
		 VALUES ($1, $2, 1000) RETURNING id`,
		[projectId, name],
	);
	return row.id as number;
}
const stored = async (id: number) =>
	(await q("SELECT * FROM cards WHERE id = $1", [id]))[0];
const cardEvents = (id: number) =>
	q("SELECT event_type, payload FROM card_events WHERE card_id = $1", [id]);

let nextKey = 9000;
/** A stored Task with a key, so both PATCH routes can reach it. */
async function keyedTask(
	placed: boolean,
	options: { projectId?: number | null } = {},
) {
	const id = await task("Task", { placed, ...options });
	nextKey += 1;
	await q("UPDATE cards SET key_number = $2 WHERE id = $1", [id, nextKey]);
	return id;
}
/** Board cards use PATCH /cards, unplaced Tasks PATCH /work-items. */
async function patchTask(id: number, body: object) {
	const row = await stored(id);
	const url =
		row.column_id === null
			? `/work-items/CW-${row.key_number}`
			: `/cards/${id}`;
	return request(app).patch(at(url)).send(body);
}
const routes = [
	["a board card through PATCH /cards", true],
	["an unplaced Task through PATCH /work-items", false],
] as const;

const CHOICE = "Choose an Epic from this task's project.";
const NO_PROJECT = "Choose a project before an Epic.";
const BAD_ID = "epicId must be an Epic id or null";

describe.runIf(process.env.RUN_INTEGRATION)("a Task's Epic", () => {
	beforeEach(resetFixture);

	afterAll(async () => {
		await dropCollabWorkspaces(BASE);
		await pool.end();
	});

	describe.each(routes)("%s", (_name, placed) => {
		it("sets, changes and clears the Epic and nothing else", async () => {
			const first = await epic();
			const second = await epic("Second");
			const id = await keyedTask(placed);
			await q("UPDATE cards SET phase_id = $2 WHERE id = $1", [
				id,
				await phase("Build"),
			]);
			const before = await stored(id);
			let { version } = before;
			for (const epicId of [first, second, null]) {
				const res = await patchTask(id, { version, epicId });
				expect(res.status).toBe(200);
				expect(res.body.epicId).toBe(epicId);
				version += 1;
				expect(res.body.version).toBe(version);
			}
			const after = await stored(id);
			expect({
				...after,
				version: before.version,
				updated_at: before.updated_at,
			}).toEqual(before);
			const events = await cardEvents(id);
			expect(events.map((e) => e.payload.changed)).toEqual([
				["epic"],
				["epic"],
				["epic"],
			]);
		});

		it("refuses an unusable Epic and stores nothing", async () => {
			const second = await insertProject("Second");
			const gone = await epic("Gone");
			await q("UPDATE cards SET deleted_at = now() WHERE id = $1", [gone]);
			const foreignProject = await insertProject("F", fx.foreignWorkspaceId);
			const [foreign] = await q(
				`INSERT INTO cards (title, position, workspace_id, status_id, item_type, project_id)
				 SELECT 'F', 0, workspace_id, id, 'epic', $2 FROM tracker_vocabularies
				 WHERE workspace_id = $1 AND kind = 'status' AND slot = 'backlog' RETURNING id`,
				[fx.foreignWorkspaceId, foreignProject],
			);
			const id = await keyedTask(placed);
			const before = await stored(id);
			for (const [epicId, error] of [
				[2147483647, CHOICE],
				[gone, CHOICE],
				[id, CHOICE],
				[await task("Other"), CHOICE],
				[await epic("Elsewhere", second), CHOICE],
				[foreign.id, CHOICE],
				[2147483648, BAD_ID],
				[0, BAD_ID],
				[1.5, BAD_ID],
				["1", BAD_ID],
			] as const) {
				const res = await patchTask(id, { version: before.version, epicId });
				expect([epicId, res.status, res.body.error]).toEqual([
					epicId,
					400,
					error,
				]);
			}
			expect(await stored(id)).toEqual(before);

			const loose = await keyedTask(placed, { projectId: null });
			const res = await patchTask(loose, { epicId: await epic() });
			expect([res.status, res.body.error]).toEqual([400, NO_PROJECT]);
			expect(await cardEvents(id)).toEqual([]);
			expect(await cardEvents(loose)).toEqual([]);
		});

		it("leaves its Epic behind with its project, once that is confirmed (#478)", async () => {
			const second = await insertProject("Second");
			const secondPhase = await phase("Ship", second);
			const secondEpic = await epic("There", second);
			const here = await epic();
			const linked = async () => {
				const id = await keyedTask(placed);
				await q("UPDATE cards SET epic_id = $2 WHERE id = $1", [id, here]);
				return id;
			};
			const id = await linked();
			const before = await stored(id);
			for (const [body, error] of [
				[{ projectId: second, epicId: here }, CHOICE],
				[{ projectId: second, epicId: await epic("Also here") }, CHOICE],
				[{ projectId: null, epicId: here }, NO_PROJECT],
			] as const) {
				const res = await patchTask(id, body);
				expect([body, res.status, res.body.error]).toEqual([body, 400, error]);
			}
			expect(await stored(id)).toEqual(before);

			for (const [body, project_id, epic_id] of [
				[{ projectId: second }, second, null],
				[{ projectId: null }, null, null],
				[{ projectId: second, phaseId: secondPhase }, second, null],
				[{ projectId: second, epicId: null }, second, null],
				// Only this route takes the project from the phase.
				...(placed ? [] : [[{ phaseId: secondPhase }, second, null] as const]),
				[
					{ projectId: second, phaseId: secondPhase, epicId: secondEpic },
					second,
					secondEpic,
				],
			] as const) {
				const moved = await linked();
				const res = await confirmMove((sent) => patchTask(moved, sent), body);
				expect(res.status).toBe(200);
				expect(await stored(moved)).toMatchObject({ project_id, epic_id });
			}
			// Same project and other fields stay free.
			const stay = await patchTask(id, { projectId: project, title: "New" });
			expect(stay.status).toBe(200);
			expect((await stored(id)).epic_id).toBe(here);
		});

		it("answers a stale version before any Epic error", async () => {
			const id = await keyedTask(placed);
			const { version } = await stored(id);
			for (const epicId of [await epic(), 2147483647]) {
				const res = await patchTask(id, { version: version + 1, epicId });
				expect(res.status).toBe(409);
				expect(res.body.code).toBe("version_conflict");
			}
			expect((await stored(id)).epic_id).toBeNull();
		});

		/** Runs `race` while another transaction holds `rowId`. */
		async function whileLocked(
			rowId: number,
			race: () => Promise<unknown>,
			table: "cards" | "tracker_vocabularies" = "cards",
		) {
			const holder = await pool.connect();
			try {
				await holder.query("BEGIN");
				await holder.query(`SELECT 1 FROM ${table} WHERE id = $1 FOR UPDATE`, [
					rowId,
				]);
				await race();
				await holder.query("COMMIT");
			} finally {
				await holder.query("ROLLBACK").catch(() => undefined);
				holder.release();
			}
		}
		const waiting = (n: number) =>
			vi.waitFor(async () => {
				const [row] = await q(
					`SELECT count(*)::int AS n FROM pg_stat_activity
					 WHERE datname = current_database() AND wait_event_type = 'Lock'`,
				);
				expect(row.n).toBe(n);
			});
		const start = (pending: PromiseLike<request.Response>) =>
			Promise.resolve(pending.then((res) => res.status));
		const removeProject = () =>
			start(
				request(app)
					.delete(at(`/tracker/projects/${project}`))
					.send({}),
			);

		it("does not deadlock with a project deletion that started first", async () => {
			const here = await epic();
			const id = await keyedTask(placed);
			const statuses: Promise<number>[] = [];
			await whileLocked(id, async () => {
				statuses.push(removeProject());
				await waiting(1);
				statuses.push(patchTask(id, { epicId: here }).then((r) => r.status));
				await waiting(2);
			});
			expect(await Promise.all(statuses)).toEqual([204, 400]);
			expect(await stored(id)).toMatchObject({
				project_id: null,
				epic_id: null,
			});
		});

		it("does not deadlock with a project deletion that starts later", async () => {
			const here = await epic();
			const id = await keyedTask(placed);
			const statuses: Promise<number>[] = [];
			await whileLocked(here, async () => {
				statuses.push(patchTask(id, { epicId: here }).then((r) => r.status));
				await waiting(1);
				statuses.push(removeProject());
				await waiting(2);
			});
			expect(await Promise.all(statuses)).toEqual([200, 204]);
			expect(await stored(id)).toMatchObject({
				project_id: null,
				epic_id: null,
				deleted_at: null,
			});
		});

		// #508: the save holds its card while it waits for the vocabulary row, so
		// without the workspace lock first the deletion closes a lock cycle.
		async function saveDuringProjectDeletion(
			kind: "priority" | "status",
			slot: string | null,
			save: (id: number, vocabularyId: number) => PromiseLike<request.Response>,
		) {
			const id = await keyedTask(placed);
			const [held] = await q(
				`SELECT id FROM tracker_vocabularies
				 WHERE workspace_id = $1 AND kind = $2 AND ($3::text IS NULL OR slot = $3)
				 ORDER BY id LIMIT 1`,
				[fx.workspaceId, kind, slot],
			);
			const statuses: Promise<number>[] = [];
			await whileLocked(
				held.id,
				async () => {
					statuses.push(start(save(id, held.id)));
					await waiting(1);
					statuses.push(removeProject());
					await waiting(2);
				},
				"tracker_vocabularies",
			);
			expect(await Promise.all(statuses)).toEqual([200, 204]);
			// A deadlock that hits the save is retried, so its status hides it.
			expect(retryDelay).not.toHaveBeenCalled();
			return { row: await stored(id), vocabularyId: held.id as number };
		}

		it("saves fields without a deadlock while its project is deleted", async () => {
			const { row, vocabularyId } = await saveDuringProjectDeletion(
				"priority",
				null,
				(id, priorityId) => patchTask(id, { title: "Saved", priorityId }),
			);
			expect(row).toMatchObject({
				title: "Saved",
				priority_id: vocabularyId,
				project_id: null,
				deleted_at: null,
			});
		});

		it("saves a status without a deadlock while its project is deleted", async () => {
			await q(
				`INSERT INTO columns (title, position, status_role, workspace_id)
				 VALUES ('Doing', 2000, 'in_progress', $1)`,
				[fx.workspaceId],
			);
			const { row, vocabularyId } = await saveDuringProjectDeletion(
				"status",
				"in_progress",
				async (id, statusId) =>
					request(app)
						.patch(at(`/work-items/CW-${(await stored(id)).key_number}`))
						.send({ statusId }),
			);
			expect(row).toMatchObject({
				status_id: vocabularyId,
				project_id: null,
				deleted_at: null,
			});
		});
	});

	it("groups Tasks of two phases, board and unplaced", async () => {
		const here = await epic();
		for (const [placed, name] of [
			[true, "Build"],
			[false, "Ship"],
		] as const) {
			const id = await keyedTask(placed);
			const phaseId = await phase(name);
			const res = await patchTask(id, {
				projectId: project,
				phaseId,
				epicId: here,
			});
			expect(res.status).toBe(200);
		}
		const list = await request(app).get(at("/work-items"));
		const members = list.body.filter(
			(item: { epicId: number }) => item.epicId === here,
		);
		expect(members).toHaveLength(2);
		const board = await request(app).get(at("/board"));
		expect(JSON.stringify(board.body)).toContain(`"epicId":${here}`);
	});

	describe.each(["/cards", "/work-items"])("POST %s", (url) => {
		const create = (body: object) =>
			request(app)
				.post(at(url))
				.send({ title: "Task", ...body });

		it("creates a Task in an Epic", async () => {
			const here = await epic();
			const phaseId = await phase("Build");
			const res = await create({ projectId: project, phaseId, epicId: here });
			expect(res.status).toBe(201);
			expect(res.body.epicId).toBe(here);
			expect(await stored(res.body.id)).toMatchObject({
				epic_id: here,
				phase_id: phaseId,
			});
			const viaPhase = await create({ phaseId, epicId: here });
			expect(viaPhase.body).toMatchObject({ projectId: project, epicId: here });
			const none = await create({ projectId: project, epicId: null });
			expect(none.body.epicId).toBeNull();
		});

		it("refuses an unusable Epic and stores nothing", async () => {
			const here = await epic();
			const second = await insertProject("Second");
			const count = async () =>
				(
					await q(
						"SELECT count(*)::int AS n FROM cards WHERE workspace_id = $1",
						[fx.workspaceId],
					)
				)[0].n;
			const before = await count();
			for (const [body, error] of [
				[{ epicId: here }, NO_PROJECT],
				[{ projectId: null, epicId: here }, NO_PROJECT],
				[{ projectId: second, epicId: here }, CHOICE],
				[{ projectId: project, epicId: 2147483647 }, CHOICE],
				[{ projectId: project, epicId: "x" }, BAD_ID],
			] as const) {
				const res = await create(body);
				expect(res.status).toBe(400);
				expect(res.body.fieldErrors).toEqual({ epicId: error });
			}
			expect(await count()).toBe(before);
		});
	});
});
