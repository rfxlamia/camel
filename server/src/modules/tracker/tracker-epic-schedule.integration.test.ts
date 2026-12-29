// server/src/modules/tracker/tracker-epic-schedule.integration.test.ts
// Requires PostgreSQL. Gated: RUN_INTEGRATION=1
// Run: RUN_INTEGRATION=1 make test-focused WORKSPACE=server FILE=src/modules/tracker/tracker-epic-schedule.integration.test.ts
// Epic start and target dates (#633).
import "dotenv/config";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import cookieParser from "cookie-parser";
import express from "express";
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

const BASE = 633100; // Unused by the other collab-fixture suites.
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
async function epic(title = "Checkout", projectId = project) {
	const res = await createEpic({ title }, projectId);
	expect(res.status).toBe(201);
	return res.body.id as number;
}
const linkTask = (taskId: number, epicId: number | null) =>
	q("UPDATE cards SET epic_id = $2 WHERE id = $1", [taskId, epicId]);
const refused = (constraint: string) =>
	expect.objectContaining({ code: "23514", constraint });

const SCHEMA = readFileSync(
	fileURLToPath(new URL("../../db/schema.sql", import.meta.url)),
	"utf8",
);

const NONE = {
	startDate: null,
	targetDate: null,
	completedOn: null,
	completionReason: null,
};

describe.runIf(process.env.RUN_INTEGRATION)("epic dates", () => {
	beforeEach(resetFixture);

	afterAll(async () => {
		await dropCollabWorkspaces(BASE);
		await pool.end();
	});

	it("shows no dates on a new Epic in every read", async () => {
		const created = await createEpic({ title: "Checkout" });
		expect(created.body).toMatchObject(NONE);
		const [listed] = await listEpics();
		expect(listed).toMatchObject(NONE);
		const patched = await patchEpic(created.body.id, {
			version: 1,
			title: "Pay",
		});
		expect(patched.status).toBe(200);
		expect(patched.body).toMatchObject(NONE);
	});

	it("sets, changes and clears the dates", async () => {
		const id = await epic();
		const set = await patchEpic(id, {
			version: 1,
			startDate: "2027-01-10",
			targetDate: "2027-02-01",
		});
		expect(set.status).toBe(200);
		expect(set.body).toMatchObject({
			startDate: "2027-01-10",
			targetDate: "2027-02-01",
			version: 2,
		});
		expect(await listEpics()).toEqual([
			expect.objectContaining({
				startDate: "2027-01-10",
				targetDate: "2027-02-01",
			}),
		]);
		const same = await patchEpic(id, {
			version: 2,
			startDate: "2027-02-01",
			targetDate: "2027-02-01",
		});
		expect(same.status).toBe(200);
		expect(same.body).toMatchObject({
			startDate: "2027-02-01",
			targetDate: "2027-02-01",
		});
		const cleared = await patchEpic(id, {
			version: 3,
			startDate: null,
			targetDate: null,
		});
		expect(cleared.body).toMatchObject({ ...NONE, version: 4 });
	});

	it("refuses a start date after the target date and saves nothing", async () => {
		const id = await epic();
		const both = await patchEpic(id, {
			version: 1,
			title: "Renamed",
			startDate: "2027-03-02",
			targetDate: "2027-03-01",
		});
		expect(both.status).toBe(400);
		expect(both.body.error).toEqual(expect.any(String));
		expect(Object.keys(both.body.fieldErrors).sort()).toEqual([
			"startDate",
			"targetDate",
		]);
		const [row] = await q(
			"SELECT title, version, start_date, end_date FROM cards WHERE id = $1",
			[id],
		);
		expect(row).toMatchObject({
			title: "Checkout",
			version: 1,
			start_date: null,
			end_date: null,
		});

		await patchEpic(id, { version: 1, targetDate: "2027-03-01" });
		const one = await patchEpic(id, { version: 2, startDate: "2027-03-02" });
		expect(one.status).toBe(400);
		expect(one.body.fieldErrors).toHaveProperty("startDate");
		const bad = await patchEpic(id, { version: 2, startDate: "2027-13-40" });
		expect(bad.status).toBe(400);
		expect(bad.body.fieldErrors).toHaveProperty("startDate");
		expect((await listEpics())[0]).toMatchObject({
			startDate: null,
			version: 2,
		});
	});

	it("answers 409 before 400 when the version is stale", async () => {
		const id = await epic();
		const res = await patchEpic(id, {
			version: 9,
			startDate: "2027-03-02",
			targetDate: "2027-03-01",
		});
		expect(res.status).toBe(409);
		expect(res.body.code).toBe("version_conflict");
	});

	it("treats the stored dates as no change: no version bump and no event", async () => {
		const id = await epic();
		await patchEpic(id, { version: 1, startDate: "2027-01-10" });
		await q("DELETE FROM card_events WHERE workspace_id = $1", [
			fx.workspaceId,
		]);
		const res = await patchEpic(id, { version: 2, startDate: "2027-01-10" });
		expect(res.status).toBe(200);
		expect(res.body.version).toBe(2);
		expect(await epicEvents()).toEqual([]);
	});

	it("records the changed dates in the activity event", async () => {
		const id = await epic();
		await q("DELETE FROM card_events WHERE workspace_id = $1", [
			fx.workspaceId,
		]);
		await patchEpic(id, {
			version: 1,
			startDate: "2027-01-10",
			targetDate: "2027-02-01",
		});
		const events = await epicEvents();
		expect(events).toHaveLength(1);
		expect(events[0]).toMatchObject({
			event_type: "tracker_epic_updated",
			card_id: id,
			actor_id: fx.member.id,
		});
		expect(events[0].payload.changed).toEqual(["startDate", "targetDate"]);
	});

	it("refuses a date change in an archived project", async () => {
		const id = await epic();
		await q("UPDATE tracker_projects SET archived_at = now() WHERE id = $1", [
			project,
		]);
		const res = await patchEpic(id, { version: 1, startDate: "2027-01-10" });
		expect(res.status).toBeGreaterThanOrEqual(400);
		expect(res.status).toBeLessThan(500);
		const [row] = await q(
			"SELECT start_date, version FROM cards WHERE id = $1",
			[id],
		);
		expect(row).toMatchObject({ start_date: null, version: 1 });
	});

	it("applies the schema twice without changing Epics or their Tasks", async () => {
		const id = await epic();
		await patchEpic(id, { version: 1, targetDate: "2027-02-01" });
		const made = await request(app)
			.post(at("/work-items"))
			.send({ title: "In the Epic", projectId: project });
		expect(made.status).toBe(201);
		await linkTask(made.body.id, id);
		const snapshot = async () =>
			(
				await q(
					`SELECT md5(string_agg(to_jsonb(c)::text, '|' ORDER BY c.id)) AS hash
					 FROM cards c WHERE c.workspace_id = $1`,
					[fx.workspaceId],
				)
			)[0].hash as string;
		const before = await snapshot();
		await pool.query(SCHEMA);
		await pool.query(SCHEMA);
		expect(await snapshot()).toBe(before);
	});

	it("accepts a schema run over an Epic whose dates are inverted", async () => {
		const id = await epic();
		await q("ALTER TABLE cards DROP CONSTRAINT cards_epic_date_order");
		await q(
			"UPDATE cards SET start_date = '2027-03-02', end_date = '2027-03-01' WHERE id = $1",
			[id],
		);
		await expect(pool.query(SCHEMA)).resolves.toBeDefined();
		await expect(
			q("UPDATE cards SET end_date = '2027-01-01' WHERE id = $1", [id]),
		).rejects.toMatchObject(refused("cards_epic_date_order"));
	});
});
