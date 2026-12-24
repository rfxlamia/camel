// server/src/modules/tracker/tracker-epic-exclusion.integration.test.ts
// Requires PostgreSQL. Gated: RUN_INTEGRATION=1
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-epic-exclusion.integration.test.ts
// An Epic never appears or counts as a Task (#475).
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
	setupCollabFixture,
} from "../../db/collab-fixture.test-support.js";
import { pool } from "../../db/pool.js";
import { createErrorHandler } from "../../middleware/error-handler.js";
import { api } from "../../routes.js";
import { createFocusSessionRepo } from "../focus/index.js";

const BASE = 2490; // Unused by the other collab-fixture suites.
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

async function resetFixture() {
	fx = await setupCollabFixture(BASE);
	await q("DELETE FROM tracker_projects WHERE workspace_id = ANY($1)", [
		[fx.workspaceId, fx.foreignWorkspaceId],
	]);
	Object.assign(currentUser, fx.member);
	project = await insertProject("Launch");
	mockPublishEvent.mockReset().mockResolvedValue(undefined);
}

/** Task ids and keys anywhere in a response body. */
const mentions = (body: unknown, epic: { id: number; key: string }) => {
	const text = JSON.stringify(body);
	return text.includes(`"${epic.key}"`) || text.includes("Hidden epic");
};

let epic: { id: number; key: string; version: number };
let visible: { id: number; key: string };

describe.runIf(process.env.RUN_INTEGRATION)("epics outside Task reads", () => {
	beforeEach(async () => {
		await resetFixture();
		const created = await createEpic({ title: "Hidden epic" });
		expect(created.status).toBe(201);
		epic = created.body;
		// No route assigns or dates an Epic; a stored one must still stay hidden.
		await q("INSERT INTO card_assignees (card_id, user_id) VALUES ($1, $2)", [
			epic.id,
			fx.member.id,
		]);
		await q(
			"UPDATE cards SET due_date = '2020-01-01', end_date = '2020-01-01', started_at = '2020-01-01' WHERE id = $1",
			[epic.id],
		);
		const task = await request(app)
			.post(at("/work-items"))
			.send({
				title: "Visible task",
				projectId: project,
				assigneeIds: [fx.member.id],
			});
		expect(task.status).toBe(201);
		visible = task.body;
		// An unplaced Task, so both rows differ only in their type.
		await q(
			"UPDATE cards SET column_id = NULL, due_date = '2020-01-01', end_date = '2020-01-01' WHERE id = $1",
			[visible.id],
		);
	});

	afterAll(async () => {
		await dropCollabWorkspaces(BASE);
		await pool.end();
	});

	it.each([
		["/work-items", true],
		["/tracker/items", true],
		["/board", false],
		["/tracker/projects", false],
		["/workload/attention", true],
		["/search?q=e", true],
		["/search?q=Hidden", false],
		["/stars", false],
		["/activity", false],
	])("GET %s leaves the Epic out", async (path, showsTask) => {
		const res = await request(app).get(at(path));
		expect(res.status).toBe(200);
		expect(mentions(res.body, epic)).toBe(false);
		if (showsTask) expect(JSON.stringify(res.body)).toContain("Visible task");
	});

	it("leaves the Epic out of My Work and workload counts", async () => {
		const items = await request(app).get(
			at(`/workload/members/${fx.member.id}/items`),
		);
		expect(items.body.items).toHaveLength(1);
		const workload = await request(app).get(at("/workload"));
		expect(workload.status).toBe(200);
		const total = (body: { members: { userId: number; open: number }[] }) =>
			body.members.find((m) => m.userId === fx.member.id);
		const before = total(workload.body);
		await q("UPDATE cards SET deleted_at = now() WHERE id = $1", [epic.id]);
		expect(total((await request(app).get(at("/workload"))).body)).toEqual(
			before,
		);
		await q("UPDATE cards SET deleted_at = NULL WHERE id = $1", [epic.id]);

		const list = await request(app).get("/api/my-work?scope=active");
		expect(list.status).toBe(200);
		expect(mentions(list.body, epic)).toBe(false);
		expect(JSON.stringify(list.body)).toContain("Visible task");
		expect((await request(app).get("/api/my-work/count")).body.count).toBe(1);
	});

	it("refuses the Epic on every Task route", async () => {
		const { id, key } = epic;
		const before = await q("SELECT * FROM cards WHERE id = $1", [id]);
		const agent = request(app);
		const workItem = at(`/work-items/${key}`);
		const legacy = at(`/tracker/items/${key}`);
		const card = at(`/cards/${id}`);
		const version = before[0].version;
		const responses = {
			get: agent.get(workItem),
			events: agent.get(`${workItem}/events`),
			patch: agent.patch(workItem).send({ version, title: "x" }),
			remove: agent.delete(workItem).send({ version }),
			position: agent
				.patch(`${workItem}/position`)
				.send({ beforeKey: visible.key }),
			legacyGet: agent.get(legacy),
			legacyPatch: agent.patch(legacy).send({ version, title: "x" }),
			cardGet: agent.get(card),
			cardPatch: agent.patch(card).send({ version, title: "x" }),
			cardDelete: agent.delete(card).send({ version }),
			cardMove: agent
				.post(`${card}/move`)
				.send({ version, toColumnId: fx.columnId, index: 0 }),
			cardActivity: agent.get(`${card}/activity`),
			checklist: agent.post(`${card}/checklist`).send({ version, title: "x" }),
			comments: agent.post(`${card}/comments`).send({ body: "x" }),
			star: agent.put(at(`/stars/task/${id}`)),
			myWork: agent.get(`/api/my-work/${fx.workspaceId}/tracker/${key}`),
			myWorkDone: agent
				.post(`/api/my-work/${fx.workspaceId}/tracker/${key}/done`)
				.send({ version }),
		};
		const statuses: Record<string, number> = {};
		for (const [name, pending] of Object.entries(responses)) {
			statuses[name] = (await pending).status;
		}
		expect(statuses).toEqual(
			Object.fromEntries(Object.keys(responses).map((name) => [name, 404])),
		);
		expect(await q("SELECT * FROM cards WHERE id = $1", [id])).toEqual(before);
	});

	it("does not order a Task next to an Epic", async () => {
		const res = await request(app)
			.patch(at(`/work-items/${visible.key}/position`))
			.send({ beforeKey: epic.key });
		expect(res.status).toBe(400);
	});

	it("does not link an Epic as a dependency", async () => {
		for (const [predecessorId, successorId] of [
			[epic.id, visible.id],
			[visible.id, epic.id],
		]) {
			const res = await request(app)
				.post(at(`/tracker/projects/${project}/dependencies`))
				.send({ predecessorId, successorId });
			expect(res.status).toBe(400);
		}
	});

	it("does not offer the Epic to a focus session", async () => {
		const repo = createFocusSessionRepo();
		expect(await repo.findTask("tracker", epic.id, fx.workspaceId)).toBeNull();
		expect(
			await repo.findTask("tracker", visible.id, fx.workspaceId),
		).toMatchObject({ id: visible.id });
	});

	it("reports Epic activity in the unified feed without a link target", async () => {
		const res = await request(app).get(at("/activity/unified"));
		const event = res.body.events.find(
			(e: { eventType: string }) => e.eventType === "tracker_epic_created",
		);
		expect(event.title).toBe("Hidden epic");
		expect(event).not.toHaveProperty("cardId");
		expect(event).not.toHaveProperty("trackerItemId");
	});
});
